import { HasTypedArrayBacking, isArrayExoticObject } from '../abstract-ops/array-objects.mts';
import { isECMAScriptFunctionObject, type ECMAScriptFunctionObject } from '../abstract-ops/function-operations.mts';
import { isOrdinaryObject, OrdinaryObjectCreate, type OrdinaryObject } from '../abstract-ops/objects.mts';
import { EscapeRegExpPattern } from '../abstract-ops/regexp-objects.mts';
import { SameValue } from '../abstract-ops/testing-comparison.mts';
import { Completion, EnsureCompletion, Q, type ThrowCompletion } from '../completion.mts';
import type { StatementEvaluator, ValueEvaluator } from '../evaluator.mts';
import { ResolveInitializedBinding } from '../execution-context/Environment.mts';
import { ResolveThisBinding } from '../execution-context/ExecutionContext.mts';
import { JSStringValue, ObjectValue, Value, type Arguments, type SymbolValue } from '../value.mts';
import { CountTypeConstructionRequest } from './budget.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { GetTypeObject, isTypeObject } from './intern.mts';
import { invalidTupleRest } from './tuple-rests.mts';
import { FirstInvalidAliasCycle } from './layout.mts';
import { comparePropertyKeys, type TypeRecord } from './records.mts';
import { SameArgumentList } from './relations.mts';
import { tieAliasKnot } from './resolving-aliases.mts';
import { currentTypeParameterFrame, FunctionTypeParameterDeclarations, TypeParameterBindingsFor } from './runtime.mts';
import { isRegExpObject, surroundingAgent, Throw } from '#self';

// #sec-deferred-applications. Take the argument snapshot at entry, before
// local mutation. Never perform [[Get]], including on an accessor or Proxy.
// An explicit work list also keeps deeply nested input off the host stack.
type KeyPart = Value | { kind: string, fields: { key: string | SymbolValue, value: KeyPart }[] };

// A function can make progress through local state in an enclosing
// activation. Read only direct data bindings, never a borrowed location.
const captures = new WeakMap<object, string[]>();
function capturedInputs(fn: ECMAScriptFunctionObject): Value[] {
  const declaration = fn.ECMAScriptCode?.parent;
  if (!declaration) return [];
  let names = captures.get(declaration);
  if (!names) {
    const found = new Set<string>();
    for (const ref of LexicalFreeReferences(declaration)) {
      const binding = ResolveBindingDeclaration(ref, ref.name);
      if (binding && ['let', 'var', 'parameter', 'catch', 'const', 'function'].includes(binding.kind)) found.add(ref.name);
    }
    names = [...found];
    captures.set(declaration, names);
  }
  return names.map((name) => ResolveInitializedBinding(fn.Environment, name)?.value ?? Value.undefined);
}

function argumentKey(fn: ECMAScriptFunctionObject, receiver: Value, args: Arguments): KeyPart[] {
  // A captured helper may itself close over a changing local. Visit the
  // function graph once, including mutually recursive helpers.
  const inputs: Value[] = [];
  const functions = new Set([fn]);
  for (const current of functions) {
    for (const value of capturedInputs(current)) {
      inputs.push(value);
      if (isECMAScriptFunctionObject(value)) functions.add(value);
    }
  }
  // Identity distinguishes receivers, while a snapshot of a local data
  // receiver distinguishes progress through this.n on that same object.
  if (receiver !== fn.Realm.GlobalEnv.GlobalThisValue) inputs.push(receiver);
  const seen = new Map<ObjectValue, KeyPart>();
  const work: { input: Value, field: { value: KeyPart } }[] = [];
  const snapshot = (item: Value): KeyPart => {
    if (!(item instanceof ObjectValue) || isTypeObject(item) || BuilderOperand(item)) return item;
    if (isRegExpObject(item)) {
      const source = EscapeRegExpPattern(item.OriginalSource, item.OriginalFlags);
      const flags = Value([...item.OriginalFlags.stringValue()].sort().join(''));
      return { kind: 'pattern', fields: [{ key: 'source', value: source }, { key: 'flags', value: flags }] };
    }
    const array = isArrayExoticObject(item);
    const proto = (item as OrdinaryObject).Prototype;
    if (item.internalSlotsList.length !== 2 || (array ? HasTypedArrayBacking(item) || proto !== surroundingAgent.intrinsic('%Array.prototype%')
      : !isOrdinaryObject(item) || (proto !== Value.null && proto !== surroundingAgent.intrinsic('%Object.prototype%')))) return item;
    const previous = seen.get(item);
    if (previous) return previous;
    const fields: { key: string | SymbolValue, value: KeyPart }[] = [];
    for (const [key, descriptor] of item.properties) {
      if (descriptor.Value === undefined) return item;
      fields.push({ key: key instanceof JSStringValue ? key.stringValue() : key, value: descriptor.Value });
    }
    const result = { kind: array ? 'array' : 'object', fields };
    seen.set(item, result);
    fields.sort((a, b) => comparePropertyKeys(a.key, b.key));
    for (const field of fields) {
      if (field.value instanceof ObjectValue) work.push({ input: field.value, field });
    }
    return result;
  };
  const key = [...inputs, ...args as readonly Value[]].map(snapshot);
  while (work.length) {
    const { input, field } = work.pop()!;
    field.value = snapshot(input);
  }
  return key;
}

function sameArguments(a: KeyPart[], b: KeyPart[]): boolean {
  if (a.length !== b.length) return false;
  const work = a.map((x, i) => [x, b[i]!] as const);
  const checked = new Map<KeyPart, Set<KeyPart>>();
  while (work.length) {
    const [x, y] = work.pop()!;
    if (x === y) continue;
    if (x instanceof Value || y instanceof Value) {
      if (!(x instanceof Value && y instanceof Value && SameValue(x, y))) return false;
      continue;
    }
    if (x.kind !== y.kind || x.fields.length !== y.fields.length) return false;
    if (checked.get(x)?.has(y)) continue;
    if (!checked.has(x)) checked.set(x, new Set());
    checked.get(x)!.add(y);
    for (let i = 0; i < x.fields.length; ++i) {
      const l = x.fields[i]!;
      const r = y.fields[i]!;
      if (l.key !== r.key) return false;
      work.push([l.value, r.value]);
    }
  }
  return true;
}

interface Application {
  fn: ECMAScriptFunctionObject;
  receiver: Value;
  bindings: TypeRecord[];
  argumentResult: boolean;
  args: KeyPart[];
  edge?: Pending;
  aliases?: TypeRecord[];
}
export type BuilderEdges = Set<TypeRecord>;
interface Pending {
  record: TypeRecord;
  edges: BuilderEdges;
  handle: ObjectValue;
}
interface Computation {
  roots: { fn: Value, argumentResult: boolean }[];
  active: Application[];
  pending: WeakMap<ObjectValue, Pending>;
  checks: { operand: Pending, check?: (type: Value) => ValueEvaluator }[];
  closed: WeakSet<TypeRecord>;
  checking?: Map<TypeRecord, Value>;
}

const computations = new WeakMap<object, Computation>();

// The owner checks its result contract once the graph closes. A repeated
// request has no separate concrete result on which to run that contract.
const requests = new WeakSet<object>();
export function IsBuilderReentry(result: object): boolean {
  return requests.has(result);
}

/** #sec-evaluatebuildercall. Nested computed types join the same call tree. */
export function* WithBuilderCalls(callee: Value, argumentResult: boolean, call: ValueEvaluator): ValueEvaluator {
  const agent = surroundingAgent;
  const outer = computations.get(agent);
  const state: Computation = outer ?? {
    roots: [], active: [], pending: new WeakMap(), checks: [], closed: new WeakSet(),
  };
  if (!outer) computations.set(agent, state);
  state.roots.push({ fn: callee, argumentResult });
  try {
    return yield* call;
  } finally {
    state.roots.pop();
    if (!outer) computations.delete(agent);
  }
}

// No [[TypeRecord]] and no Type.prototype. Only the type boundary and
// Reflect.makeType recognise a handle, while all its owners are active.
export function BuilderOperand(value: Value): Pending | undefined {
  if (!(value instanceof ObjectValue)) return undefined;
  const state = computations.get(surroundingAgent);
  if (!state) return undefined;
  const pending = state.pending.get(value);
  if (!pending) return undefined;
  for (const edge of pending.edges) {
    if (!state.active.some((call) => call.edge?.record === edge)) return undefined;
  }
  return pending;
}

// A builder can forward a type or place it in a node. Reading even a
// missing property on it must not reveal a speculative empty object.
// eslint-disable-next-line require-yield
function* unfinished(): Generator<never, ThrowCompletion> {
  return Throw.TypeError('the recursive type is not complete');
}

function pendingType(record: TypeRecord, edges: BuilderEdges): Pending {
  const handle = OrdinaryObjectCreate(Value.null);
  handle.Extensible = Value.false;
  handle.GetPrototypeOf = unfinished;
  handle.SetPrototypeOf = unfinished;
  handle.IsExtensible = unfinished;
  handle.PreventExtensions = unfinished;
  handle.DefineOwnProperty = unfinished;
  handle.GetOwnProperty = unfinished;
  handle.OwnPropertyKeys = unfinished;
  const pending = { handle, record, edges };
  computations.get(surroundingAgent)!.pending.set(handle, pending);
  return pending;
}

// Result clauses keep their original return order. If a helper fails
// before it can return, none of its outstanding checks survive the call.
export function DeferBuilderContract(value: Value, check: (type: Value) => ValueEvaluator): void {
  computations.get(surroundingAgent)!.checks.push({ operand: BuilderOperand(value)!, check });
}

// Inside a deferred predicate a read of a formerly open operand denotes
// the completed type. Never overwrite the parameter or a container slot.
export function CompletedBuilderOperand(value: Value): Value | undefined {
  if (!(value instanceof ObjectValue)) return undefined;
  const state = computations.get(surroundingAgent);
  if (!state?.checking) return undefined;
  const operand = state.pending.get(value);
  if (!operand || !ready(state, operand)) return undefined;
  return completedOperand(state.checking, operand.record);
}

function ready(state: Computation, operand: Pending): boolean {
  for (const edge of operand.edges) {
    if (!state.closed.has(edge)) return false;
  }
  return true;
}

function completedOperand(completed: Map<TypeRecord, Value>, record: TypeRecord): Value {
  let type = completed.get(record);
  if (!type) {
    type = GetTypeObject(record);
    completed.set(record, type);
  }
  return type;
}

function invalidGraph(record: TypeRecord): ThrowCompletion | undefined {
  const invalid = FirstInvalidAliasCycle(record);
  if (invalid?.kind === 'inline') return Throw.TypeError('a recursive type builder requires infinite inline storage through $1', Value(invalid.member));
  if (invalid) return Throw.TypeError('a recursive type builder formed an unproductive cycle');
  if (invalidTupleRest(record)) return Throw.TypeError('a tuple rest operand must be an array or tuple type');
  return undefined;
}

function* checkResults(state: Computation, completed: Map<TypeRecord, Value>): ValueEvaluator {
  // Detach this batch before running user predicates. A nested builder
  // must not run its caller's remaining checks out of order.
  const batch = state.checks.filter(({ operand }) => ready(state, operand));
  state.checks = state.checks.filter(({ operand }) => !ready(state, operand));
  for (const { operand, check } of batch) {
    if (check || completed.has(operand.record)) continue;
    const invalid = invalidGraph(operand.record);
    if (invalid) return invalid;
  }
  const saved = state.checking;
  state.checking = completed;
  try {
    for (const { operand, check } of batch) {
      if (check) Q(yield* check(completedOperand(completed, operand.record)));
    }
    return Value.undefined;
  } finally {
    state.checking = saved;
  }
}

export function PendingBuilderType(record: TypeRecord, edges: BuilderEdges): Value {
  // The request counts even when interning must wait for the outer result.
  CountTypeConstructionRequest();
  // Even a discarded construction must be valid when its inputs close.
  const operand = pendingType(record, edges);
  computations.get(surroundingAgent)!.checks.push({ operand });
  return operand.handle;
}

/** Called after generic selection, argument enforcement and entry contracts.
 * Only the body is skipped on re-entry. Ordinary value helpers still run.
 */
export function EvaluateBuilderBody(fn: ECMAScriptFunctionObject, args: Arguments, declared: TypeRecord | null,
  body: StatementEvaluator): StatementEvaluator {
  const state = computations.get(surroundingAgent);
  if (!state) return body;
  const root = state.roots.findLast((r) => r.fn === fn);
  if ((!root || root.argumentResult) && !(declared?.Kind === 'primitive' && declared.Name === 'type')) return body;
  return evaluateApplication(state, fn, args, root?.argumentResult ?? false, body);
}

function* evaluateApplication(state: Computation, fn: ECMAScriptFunctionObject, args: Arguments, argumentResult: boolean,
  body: StatementEvaluator): StatementEvaluator {
  const receiver = fn.ThisMode === 'lexical' ? Value.undefined : Q(ResolveThisBinding());
  const parameters = FunctionTypeParameterDeclarations(fn);
  const frame = parameters.length ? currentTypeParameterFrame() : undefined;
  const own = TypeParameterBindingsFor(parameters, frame);
  const bindings = parameters.flatMap((p) => {
    const name = p.BindingIdentifier.name;
    return own.get(name) ?? frame?.get(name) ?? [];
  });
  const key = argumentKey(fn, receiver, args);
  const previous = state.active.find((call) => call.fn === fn && call.argumentResult === argumentResult && SameValue(call.receiver, receiver)
    && SameArgumentList(call.bindings, bindings, []) && sameArguments(call.args, key));
  if (previous) {
    if (!previous.edge) {
      const record: TypeRecord = { Kind: 'object', Properties: [], IndexSignatures: [] };
      previous.edge = pendingType(record, new Set([record]));
    }
    const request = new Completion({ Type: 'return', Value: previous.edge.handle, Target: undefined });
    requests.add(request);
    return request;
  }
  const call: Application = { fn, receiver, argumentResult, bindings, args: key };
  state.active.push(call);
  const start = state.checks.length;
  let result;
  let pending: Pending | undefined;
  try {
    result = EnsureCompletion(yield* body);
    if (result.Type === 'return') pending = BuilderOperand(result.Value);
  } finally {
    state.active.pop();
    if (result?.Type !== 'return') state.checks.splice(start);
  }
  if (!call.edge || result.Type !== 'return') return result;
  const edge = call.edge.record;
  let success = false;
  try {
    if (pending?.record === edge) return Throw.TypeError('a recursive type builder returned its own unfinished result');
    const record = pending?.record ?? (isTypeObject(result.Value) ? result.Value.TypeRecord : undefined);
    if (!record) return Throw.TypeError('a recursive type builder requires a type result');
    // A forwarded outer edge still has no fields to copy. Its owner will
    // fill all forwarded edges when the concrete root is known.
    const forwarded = state.active.find((owner) => owner.edge?.record === record);
    const aliases = [edge, ...call.aliases ?? []];
    if (forwarded) {
      (forwarded.aliases ??= []).push(...aliases);
      success = true;
      return result;
    }
    for (const alias of aliases) tieAliasKnot(alias, record);
    const remaining = new Set(pending?.edges);
    remaining.delete(edge);
    if (remaining.size) {
      const owner = state.active.find((candidate) => candidate.edge && remaining.has(candidate.edge.record));
      if (!owner) return Throw.TypeError('a recursive type operand has expired');
      // This root is tied but cannot be published until all its owners
      // close. A check of this intermediate result waits for them too.
      for (const { operand } of state.checks) {
        if (aliases.some((alias) => operand.edges.has(alias))) {
          for (const dependency of remaining) operand.edges.add(dependency);
        }
      }
      for (const alias of aliases) state.closed.add(alias);
      success = true;
      return new Completion({ Type: 'return', Value: pendingType(edge, remaining).handle, Target: undefined });
    }
    const invalid = invalidGraph(edge);
    if (invalid) return invalid;
    const type = pending ? GetTypeObject(edge) : result.Value;
    const completed = new Map<TypeRecord, Value>([[record, type]]);
    for (const alias of aliases) {
      state.closed.add(alias);
      completed.set(alias, type);
    }
    if (state.checks.length) {
      const verified = EnsureCompletion(yield* checkResults(state, completed));
      if (verified.Type === 'throw') return verified;
    }
    success = true;
    if (!pending) return result;
    return new Completion({ Type: 'return', Value: type, Target: undefined });
  } finally {
    if (!success) state.checks.splice(start);
  }
}

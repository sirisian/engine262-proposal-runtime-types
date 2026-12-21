import { Q, X, type NormalCompletion } from '../completion.mts';
import type { CallNumericInputs } from '../type-system/check.mts';
import { type PlainEvaluator, type ValueEvaluator } from '../evaluator.mts';
import { type Arguments, ObjectValue, ReferenceRunValue, ReferenceValue, Value } from '../value.mts';
import { CreateArrayFromList, CreateUnmappedArgumentsObject, surroundingAgent, Throw, ToBoolean } from '#self';
import { CreateRefBinding, DeclarativeEnvironmentRecord } from '../execution-context/Environment.mts';
import { DecayReferenceValue, GetValue } from '../abstract-ops/reference-operations.mts';
import { LexicalFreeReferences } from '../type-system/compile-time-evaluability.mts';
import { ClassTypeContextOf, GenericClassDeclarationOf } from './RuntimeTypesDeclarations.mts';
import { ContractPartsOf } from '../type-system/predicate-implication.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { constructAlternatives, constructResult, displayType, makePrimitive, substituteTypeParameters, type ConstructContract, type FunctionRecord, type SignatureRecord, type TypeRecord } from '../type-system/records.mts';
import { IsOfType, RuntimeTypeOf, currentTypeParameterFrame, instantiateTypeInFrame, bindTypeParameter, copyTypeParameterFrame, InCapturedTypeContext, NewTypeParameterEnvironment, PublishedConstructContract, type CapturedTypeContext, type StructuralValueObservations } from '../type-system/runtime.mts';
import type { ConstructInput, NumericInputs } from '../type-system/overloads.mts';
import { SameArgumentPlacement, type ArgumentItem } from '../type-system/named-arguments.mts';
import { EvaluateContractPredicate, LookupClassType, PopContractReturn, PushContractReturn } from '../abstract-ops/runtime-types.mts';
import { RetainCheckedResult } from '../type-system/result-dependencies.mts';
import { SameType } from '../type-system/relations.mts';
import { BindCallArgumentItems, TrySelectCallView, type ForwardedNumbers } from './ArgumentListEvaluation.mts';

/** The expression that supplied the operand owns its contract. Never attach a
 * view to the constructor, which may have other, independent consumers. */
export function ConstructGroupsInFrame(type: TypeRecord | undefined) {
  const frame = currentTypeParameterFrame();
  return constructAlternatives(type && frame ? instantiateTypeInFrame(type, frame) : type);
}

function closeSignature(signature: SignatureRecord, target: Value, items: readonly ArgumentItem<Value>[]) {
  if (!signature.TypeParameters?.length) return { signature, bindings: undefined };
  const application = target instanceof ObjectValue ? LookupClassType(target) as { TypeRecord?: TypeRecord } | undefined : undefined;
  const applied = application?.TypeRecord;
  const family = GenericClassDeclarationOf(target);
  const classFrame = ClassTypeContextOf(target)?.TypeParameterFrame;
  const bindings = new Map<string, TypeRecord>();
  signature.TypeParameters.forEach((p, i) => {
    const formal = family?.TypeParameters?.TypeParameterList[i];
    const captured = formal && classFrame?.get(formal.BindingIdentifier.name);
    const argument = captured ?? (applied?.Kind === 'nominal' ? applied.Arguments[i] : undefined);
    if (argument !== undefined && typeof argument !== 'number') bindTypeParameter(bindings, p.Name, argument, p.Declaration);
  });
  for (const [i, item] of items.entries()) {
    const slot = item.name === undefined ? signature.Parameters[i] : signature.Parameters.find((p) => p.Name === item.name);
    if (slot?.Type.Kind === 'parameter' && !bindings.has(slot.Type.Name)) {
      const name = slot.Type.Name;
      const parameter = signature.TypeParameters.find((p) => p.Name === name);
      bindTypeParameter(bindings, name, RuntimeTypeOf(item.value), parameter?.Declaration);
    }
  }
  const closed = substituteTypeParameters({ Kind: 'function', Signatures: [signature] }, bindings) as FunctionRecord;
  return { signature: closed.Signatures[0], bindings };
}

interface BoundPredicate {
  contract: ConstructContract;
  context: CapturedTypeContext;
}
type ResultAlternative = { type: TypeRecord, predicates: BoundPredicate[] };
export type ConstructResultContract = readonly ResultAlternative[];

/** Checked fallback views can originate in a published alias or interface.
 * A typed binding or completion normally already carries the closed contract. */
function declarationContext(contract: ConstructContract): CapturedTypeContext {
  if (contract.Context) return contract.Context;
  const running = surroundingAgent.runningExecutionContext;
  const published = PublishedConstructContract(contract, running.LexicalEnvironment);
  if (published?.Context) return published.Context;
  return { Environment: running.LexicalEnvironment, PrivateEnvironment: running.PrivateEnvironment,
    Realm: running.Realm, ScriptOrModule: running.ScriptOrModule, TypeParameterFrame: currentTypeParameterFrame() };
}

function* bindPredicate(contract: ConstructContract, args: Arguments, groups: readonly number[][],
  bindings?: ReadonlyMap<string, TypeRecord>): PlainEvaluator<BoundPredicate> {
  const captured = declarationContext(contract);
  const formals = contract.Declaration.FunctionTypeParameterList.filter((p) => !p.IsThis);
  const outer = bindings && contract.Declaration.TypeParameters
    ? NewTypeParameterEnvironment(captured.Environment, contract.Declaration.TypeParameters.TypeParameterList, bindings) : captured.Environment;
  const scope = new DeclarativeEnvironmentRecord(outer);
  const bind = (name: string, value: Value) => {
    const key = Value(name);
    scope.CreateImmutableBinding(key, Value.true);
    X(scope.InitializeBinding(key, value));
  };
  let offset = 0;
  for (const [i, formal] of formals.entries()) {
    const size = formal.Rest ? groups[i].length : 1;
    const name = formal.BindingIdentifier?.name;
    if (name) {
      const value = args[offset] ?? Value.undefined;
      if (formal.Rest) {
        const values = args.slice(offset, offset + size) as Value[];
        if (formal.Ref) {
          const locations = [];
          for (const ref of values) {
            if (!(ref instanceof ReferenceValue)) return Throw.TypeError('parameter $1 requires a ref argument', Value(name));
            locations.push(ref.Location);
          }
          bind(name, new ReferenceRunValue(locations));
        } else bind(name, CreateArrayFromList(values));
      } else if (formal.Ref && value instanceof ReferenceValue) CreateRefBinding(scope, Value(name), value.Location, false);
      else bind(name, value);
    }
    offset += size;
  }
  if (!scope.bindings.has(Value('arguments')) && contract.Declaration.WhereClauses!.some((clause) =>
    LexicalFreeReferences(clause.RefinementPredicate).some((ref) => ref.name === 'arguments'))) {
    const values: Value[] = [];
    for (const value of args) {
      const argument = Q(yield* DecayReferenceValue(value ?? Value.undefined));
      values.push(argument);
    }
    bind('arguments', CreateUnmappedArgumentsObject(values));
  }
  const frame = captured.TypeParameterFrame ? copyTypeParameterFrame(captured.TypeParameterFrame) : new Map<string, TypeRecord>();
  for (const parameter of contract.Declaration.TypeParameters?.TypeParameterList ?? []) {
    const name = parameter.BindingIdentifier.name;
    const type = bindings?.get(name);
    if (type) bindTypeParameter(frame, name, type, parameter);
  }
  return { contract, context: { ...captured, Environment: scope, TypeParameterFrame: frame } };
}

/** A false predicate may permit another union result. An abrupt evaluation
 * always propagates, including a TypeError thrown by user code. */
function* failedClause(bound: BoundPredicate, phase: 'entries' | 'results', result: Value): PlainEvaluator<ParseNode.WhereClause | undefined> {
  return yield* InCapturedTypeContext(bound.context, function* () {
    PushContractReturn(result);
    try {
      for (const clause of ContractPartsOf(bound.contract.Declaration)[phase]) {
        if (ToBoolean(Q(yield* EvaluateContractPredicate(clause.RefinementPredicate))) === Value.false) return clause;
      }
    } finally { PopContractReturn(); }
    return undefined;
  });
}

function refusedClause(clause: ParseNode.WhereClause) {
  return Throw.TypeError('the construct signature does not satisfy $1', Value(clause.sourceText));
}

type ConstructArm = ReturnType<typeof closeSignature> & {
  groups: readonly number[][];
  inputs: ReadonlyMap<number, ConstructInput>;
};

function sameRoute(first: ConstructArm, next: ConstructArm, compareTypes = false) {
  if (!SameArgumentPlacement(first.groups, next.groups)) return false;
  for (const [index, input] of next.inputs) {
    const other = first.inputs.get(index);
    if (!other || other.byReference !== input.byReference || (compareTypes && !SameType(other.type, input.type))) return false;
  }
  return true;
}

/** Find an input route for every possible target before any selected member
 * Get or entry predicate. Independent families retain their own promises. */
function* selectConstructArms(alternatives: readonly (readonly FunctionRecord[])[], target: Value,
  items: readonly ArgumentItem<Value>[], numericInputs?: CallNumericInputs, evidence?: NumericInputs): PlainEvaluator<ConstructArm[][]> {
  const plan: ConstructArm[][] = [];
  let firstArm: ConstructArm | undefined;
  for (const families of alternatives) {
    const established: ConstructArm[] = [];
    const deferred: ConstructArm[] = [];
    let ambiguous = false;
    for (const family of families) {
      const closed = family.Signatures.map((s) => closeSignature(s, target, items));
      const signatures = closed.map((arm) => arm.signature);
      const match = Q(yield* TrySelectCallView(signatures, items, undefined, numericInputs, true, evidence));
      if (match.Kind === 'ambiguous') {
        if (!match.Deferred) return Throw.TypeError('the call to $1 is ambiguous between overloads', target);
        ambiguous = true;
      } else if (match.Kind === 'resolved') {
        const arm = closed[signatures.indexOf(match.Signature.View!)];
        (match.Deferred ? deferred : established).push({ ...arm, groups: match.Groups!, inputs: match.Inputs! });
      }
    }
    // In an intersection an independently established family already admits
    // this target. A getter cannot be sampled to add a different promise.
    const arms = established.length ? established : deferred;
    if (!established.length && (ambiguous || deferred.some((arm) => !sameRoute(deferred[0], arm, true)))) {
      return Throw.TypeError('the call to $1 is ambiguous between overloads', target);
    }
    if (!arms.length) return Throw.TypeError('no construct signature accepts these arguments');
    for (const arm of arms) {
      if (firstArm && !sameRoute(firstArm, arm)) return Throw.TypeError('construct signatures disagree on argument placement');
      firstArm ??= arm;
    }
    plan.push(arms);
  }
  return plan;
}

export function* BindConstructView(alternatives: readonly (readonly FunctionRecord[])[], target: Value,
  items: readonly ArgumentItem<Value>[], numericInputs?: CallNumericInputs, numbers?: ReturnType<typeof ForwardedNumbers>): PlainEvaluator<{ args: Arguments, result: ConstructResultContract }> {
  const plan = Q(yield* selectConstructArms(alternatives, target, items, numericInputs, numbers?.source));
  const first = plan[0][0];
  const arms = plan.flat();
  // Omission reaches the real constructor, whose default may have effects.
  const parameters = first.signature.Parameters.map((p) => p.Initial === undefined ? p
    : { ...p, Optional: true, Initial: undefined });
  function* receive(index: number, supplied: Value): PlainEvaluator<Value> {
    const byReference = first.inputs.get(index)?.byReference;
    let value = supplied;
    if (byReference) {
      if (!(supplied instanceof ReferenceValue)) return Throw.TypeError('the constructor requires a reference argument');
      value = Q(yield* GetValue(supplied.Location));
    } else if (supplied instanceof ReferenceValue) value = Q(yield* DecayReferenceValue(supplied));
    if (!byReference && !(value instanceof ObjectValue)) return value;
    const observations: StructuralValueObservations = new Map();
    const checked: TypeRecord[] = [];
    for (const arm of arms) {
      const input = arm.inputs.get(index);
      if (!input) continue;
      const required = input.type.Kind === 'reference' ? input.type.Target : input.type;
      if (checked.some((type) => SameType(type, required))) continue;
      if (!Q(yield* IsOfType(value, required, undefined, undefined, undefined, undefined, observations))) {
        return Throw.TypeError('the constructor argument does not satisfy $1', Value(displayType(required)));
      }
      checked.push(required);
    }
    return byReference ? supplied : value;
  }
  const args = Q(yield* BindCallArgumentItems(items, target, { Parameters: parameters }, undefined, first.groups, numericInputs, receive, numbers));
  const results: ResultAlternative[] = [];
  const bound = new Map<ConstructContract, BoundPredicate>();
  const checkedEntries = new Map<BoundPredicate, ParseNode.WhereClause | undefined>();
  for (const families of plan) {
    const promises: TypeRecord[] = [];
    const predicates: BoundPredicate[] = [];
    const entries: BoundPredicate[] = [];
    let unrestricted = false;
    for (const arm of families) {
      const contract = arm.signature.ConstructContract;
      let predicate = contract && bound.get(contract);
      if (contract && !predicate) {
        predicate = Q(yield* bindPredicate(contract, args, arm.groups, arm.bindings));
        bound.set(contract, predicate);
      }
      if (predicate && ContractPartsOf(predicate.contract.Declaration).entries.length) entries.push(predicate);
      else unrestricted = true;
      if (predicate && ContractPartsOf(predicate.contract.Declaration).results.length && !predicates.includes(predicate)) predicates.push(predicate);
      const result = constructResult(arm.signature.Return ?? makePrimitive('object'));
      if (!result) return Throw.TypeError('a construct signature requires an object result');
      if (!promises.some((other) => SameType(other, result))) promises.push(result);
    }
    // Independently applicable families offer alternative entry domains on
    // one target. Every possible union target must admit this invocation.
    if (!unrestricted) {
      let failure: ParseNode.WhereClause | undefined;
      for (const predicate of entries) {
        if (!checkedEntries.has(predicate)) {
          const clause = Q(yield* failedClause(predicate, 'entries', Value.undefined));
          checkedEntries.set(predicate, clause);
        }
        failure = checkedEntries.get(predicate);
        if (!failure) break;
      }
      if (failure) return refusedClause(failure);
    }
    results.push({ type: promises.length === 1 ? promises[0] : { Kind: 'intersection', Members: promises }, predicates });
  }
  return { args, result: results };
}

export function* CheckConstructResult(result: NormalCompletion<Value>, results: ConstructResultContract): ValueEvaluator {
  const value = result.Value;
  const observations = new Map();
  const checked = new Map<BoundPredicate, ParseNode.WhereClause | undefined>();
  let refusal: ParseNode.WhereClause | undefined;
  for (const { type, predicates } of results) {
    if (!Q(yield* IsOfType(value, type, undefined, undefined, undefined, undefined, observations))) continue;
    let failure: ParseNode.WhereClause | undefined;
    for (const predicate of predicates) {
      if (!checked.has(predicate)) {
        const clause = Q(yield* failedClause(predicate, 'results', value));
        checked.set(predicate, clause);
      }
      failure = checked.get(predicate);
      if (failure) break;
    }
    if (!failure) {
      // A later inferred binding or return can require the very same local
      // class. Its identity comes from the admitted view, never the object.
      RetainCheckedResult(result, type);
      return result;
    }
    refusal ??= failure;
  }
  if (refusal) return refusedClause(refusal);
  const type: TypeRecord = results.length === 1 ? results[0].type : { Kind: 'union', Members: results.map((r) => r.type) };
  return Throw.TypeError('the constructed result does not satisfy $1', Value(displayType(type)));
}

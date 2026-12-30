import { loseCoverage } from './coverage.mts';
import { Fact, Graph, publish, Reader } from './graph.mts';
import { surroundingAgent, SameStoredInput, JSStringValue, ObjectValue, Throw, Value, type Agent, type Realm, type BuiltinFunctionObject, type Evaluator } from '#self';

// The agent's stack is purely synchronous. A generator resumption sees its
// caller's collector. Never capture it in a function, a Job or a saved context.
export interface Session {
  graph: Graph;
  owner?: object;
  realm?: Realm;
  facts: WeakMap<object, Inputs>;
  created: WeakMap<object, object>;
}
const sessions = new WeakMap<Agent, Session>();
// Agents in a shared heap can store through aliases without entering this
// agent's job queue. Never admit a dependency in such a domain.
const shared = new WeakSet<Agent>();
export function sharedDomain() {
  return shared.has(surroundingAgent);
}
export function markShared(agent: Agent) {
  shared.add(agent);
}
export function session() {
  let state = sessions.get(surroundingAgent);
  if (!state) {
    state = { graph: new Graph(), facts: new WeakMap(), created: new WeakMap() };
    sessions.set(surroundingAgent, state);
  }
  return state;
}

// A proof belongs to one successful observation. A separate direct read,
// rebind or control change always wins, including after the first enqueue.
export class ValidatingReader extends Reader {
  private changes?: Set<Fact>;
  private proofs?: Map<Fact, () => Evaluator<boolean>>;
  protected checking = false;
  protected validationCycle = false;

  override notified(input: Fact) {
    if (this.proofs) (this.changes ??= new Set()).add(input);
  }

  protected get canValidate() {
    return this.proofs !== undefined;
  }

  protected resetProofs() {
    this.changes = undefined;
    this.proofs = undefined;
    this.validationCycle = false;
  }

  protected remember() {
    for (const fact of this.inputs.keys()) {
      if (!(fact instanceof Reader)) continue;
      const proof = fact.validation();
      if (proof) (this.proofs ??= new Map()).set(fact, proof);
    }
  }

  protected * unchanged(): Evaluator<boolean> {
    if (this.checking || !this.proofs || !this.changes?.size) return false;
    // Inspect all causes before pulling any of them. An independent
    // control can switch away from a failing query without demanding it.
    for (const fact of this.changes) if (!this.proofs.has(fact)) return false;
    const graph = session().graph;
    const outer = graph.enter(this, true);
    this.checking = true;
    try {
      for (const fact of this.changes) {
        if (!(yield* this.proofs.get(fact)!())) return false;
      }
    } finally {
      this.checking = false;
      this.validationCycle = graph.leave(this, outer);
    }
    if (this.validationCycle) return false;
    this.changes.clear();
    this.stale = false;
    return true;
  }
}

export function collecting() {
  return sessions.get(surroundingAgent)?.owner !== undefined;
}

export function begin(reader: Reader) {
  const s = session();
  const saved = { parent: s.graph.enter(reader), owner: s.owner, realm: s.realm };
  s.owner = {};
  s.realm = surroundingAgent.currentRealmRecord;
  return saved;
}

export function end(reader: Reader, saved: ReturnType<typeof begin>) {
  const s = session();
  s.owner = saved.owner;
  s.realm = saved.realm;
  return s.graph.leave(reader, saved.parent);
}

export function allocated(object: object) {
  const s = sessions.get(surroundingAgent);
  if (s?.owner) s.created.set(object, s.owner);
}

export function external(object: object) {
  const s = sessions.get(surroundingAgent);
  return !!s?.owner && s.created.get(object) !== s.owner;
}

export function refused() {
  return Throw.TypeError('$1', Value('Reactive evaluation requires a covered synchronous read or a private write'));
}

// A predicate on a property need not subscribe to its value. Allocate the
// secondary maps only on demand, independently of the number of elements.
export type Access = 'value' | 'presence' | 'enumerable' | 'descriptor' | 'bounds' | 'placement';
type Inputs = Partial<Record<Access, Map<unknown, Fact>>>;

const prototype = Symbol('lookup');
const keys = { all: Symbol(), string: Symbol(), symbol: Symbol(), enumerable: Symbol() };
export type KeyFilter = keyof typeof keys;
export function readKeys(object: object, filter: KeyFilter = 'all') {
  read(object, keys[filter]);
}
export function keysChanged(object: object, key: unknown, presence: boolean, visible: boolean) {
  if (presence) {
    changed(object, keys.all);
    changed(object, typeof key === 'string' ? keys.string : keys.symbol);
  }
  if (visible && typeof key === 'string') changed(object, keys.enumerable);
}
export const generation = Symbol('borrow');
function keyOf(key: unknown) {
  return key instanceof JSStringValue ? key.stringValue() : key;
}

export function read(object: object, key: unknown, access: Access = 'value') {
  const s = sessions.get(surroundingAgent);
  if (!s?.owner || s.created.get(object) === s.owner) return;
  let inputs = s.facts.get(object);
  if (!inputs) {
    inputs = {};
    s.facts.set(object, inputs);
  }
  const facts = inputs[access] ??= new Map();
  const k = keyOf(key);
  let fact = facts.get(k);
  if (!fact) {
    // Retain only the table and the observed key, never the storage owner.
    fact = new Fact(() => facts.delete(k));
    facts.set(k, fact);
  }
  s.graph.read(fact);
}

export function inputsOf(object: object) {
  return sessions.get(surroundingAgent)?.facts.get(object);
}

// Changing storage protocols invalidates even a cached miss. A subsequent
// pull takes the new path and must decline coverage if aliases can bypass it.
export function storageChanged(object: object) {
  loseCoverage(object);
  const inputs = inputsOf(object);
  if (inputs) {
    for (const facts of Object.values(inputs)) {
      for (const fact of facts.values()) publish(fact);
    }
  }
}

export const capacity = Symbol('capacity');
export const lifetime = Symbol('element lifetime');

// A field-equal value-class copy can have a different writable backing.
// Descendants must follow it on the next demand. Keep scalar comparison
// separate from effect delivery, which still compares the selected results.
export function different(before: Value | undefined, after: Value | undefined) {
  return before !== after && (before === undefined || after === undefined
    || !SameStoredInput(before, after));
}
export function addedBrand(object: object, name: object) {
  const fact = inputsOf(object)?.presence?.get(name);
  if (fact) publish(fact);
}
export function changed(object: object, key: unknown, before?: Value, after?: Value) {
  const fact = inputsOf(object)?.value?.get(keyOf(key));
  if (fact && (before === undefined || different(before, after))) publish(fact);
}
export function inherited(object: object) {
  read(object, prototype);
}
export function prototypeChanged(object: object) {
  loseCoverage(object);
  changed(object, prototype);
}
export function borrowed(object: object) {
  read(object, generation);
}

// Record actual intrinsics once, before user code can replace properties.
// A user-supplied native named "get" or "map" receives no privilege.
type Policy = 'read' | 'private' | 'target';
const permitted = new WeakMap<object, Policy>();
export const viewIndices = new WeakMap<ObjectValue, ObjectValue>();
export function allowRead(fn: object) {
  permitted.set(fn, 'read');
}

export function rememberOperations(realm: Realm) {
  const intrinsics = realm.Intrinsics as unknown as Record<string, ObjectValue>;
  for (const name of ['String', 'Number', 'Boolean', 'BigInt', 'Error', 'TypeError', 'RangeError', 'SyntaxError',
    'ReferenceError', 'Object', 'Array', 'Set', 'Map', 'eval', 'parseInt', 'parseFloat', 'isNaN', 'isFinite']) {
    const value = intrinsics['%' + name + '%'];
    if (value) allowRead(value);
  }
  const methods = (group: string, policy: Policy, names?: string[]) => {
    const receiver = intrinsics['%' + group + '%'];
    receiver?.properties.forEach((desc, key) => {
      const name = key instanceof JSStringValue ? key.stringValue() : '';
      if (name === 'constructor' || name === 'random' || (names && !names.includes(name))) return;
      if (desc.Value instanceof ObjectValue) permitted.set(desc.Value, policy);
      if (desc.Getter instanceof ObjectValue) permitted.set(desc.Getter, policy);
    });
  };
  for (const group of ['Math', 'Number', 'Number.prototype', 'String', 'String.prototype', 'Boolean.prototype', 'BigInt.prototype',
    'Error.prototype']) {
    methods(group, 'read');
  }
  // Advancing a previously created iterator mutates an external cursor.
  for (const group of ['ArrayIteratorPrototype', 'StringIteratorPrototype', 'MapIteratorPrototype', 'SetIteratorPrototype']) {
    methods(group, 'private');
  }
  // A freshly constructed regular expression may update its own lastIndex.
  methods('RegExp.prototype', 'private', ['test', 'exec']);
  methods('Range.prototype', 'read', ['']);
  methods('RangeIteratorPrototype', 'private', ['next']);
  methods('Function.prototype', 'read', ['call', 'apply', 'bind']);
  methods('Object', 'read', ['is', 'create', 'hasOwn', 'keys', 'values', 'entries', 'getOwnPropertyNames',
    'getOwnPropertySymbols', 'getPrototypeOf', 'getOwnPropertyDescriptor', 'getOwnPropertyDescriptors']);
  methods('Reflect', 'read', ['get', 'has', 'apply', 'construct', 'getPrototypeOf', 'ownKeys', 'getOwnPropertyDescriptor']);
  methods('Object', 'target', ['defineProperty', 'assign']);
  methods('Reflect', 'target', ['set', 'defineProperty', 'deleteProperty']);
  methods('Object.prototype', 'read', ['hasOwnProperty', 'propertyIsEnumerable', 'isPrototypeOf', 'toString', 'valueOf']);
  methods('Array', 'read', ['isArray', 'from', 'of', '']);
  methods('Array.prototype', 'read', ['map', 'filter', 'some', 'every', 'reduce', 'forEach', 'at', 'join', 'includes',
    'slice', 'find', 'findIndex', 'findLast', 'findLastIndex', 'indexOf', 'lastIndexOf', 'values', 'entries', 'keys',
    'toString', 'toSpliced', 'toSorted', 'toReversed', 'with', 'reduceRight', 'flatMap', 'flat', 'concat', '']);
  for (const group of ['TypedArrayLike.prototype', 'Span.prototype', 'ReadonlySpan.prototype']) {
    methods(group, 'read', ['capacity', 'window', 'subarray']);
  }
  methods('Array.prototype', 'private', ['push', 'pop', 'splice', 'fill', 'shift', 'unshift', 'reverse', 'sort', 'copyWithin']);
  for (const group of ['Set.prototype', 'Map.prototype']) methods(group, 'private');
  methods('GeneratorPrototype', 'private', ['next']);
  methods('GeneratorFunction.prototype.prototype', 'private', ['next']);
}

export function forbiddenNative(fn: BuiltinFunctionObject, receiver: Value | 'uninitialized', args: readonly (Value | undefined)[]) {
  const s = sessions.get(surroundingAgent);
  if (!s?.owner) return false;
  if (fn.Realm !== s.realm) return true;
  const policy = permitted.get(fn);
  if (policy === 'private') return typeof receiver === 'string' || external(receiver);
  // Guard the original built-in even if its property has since been replaced.
  if (policy === 'target') return args[0] instanceof ObjectValue && external(args[0]);
  return policy !== 'read';
}

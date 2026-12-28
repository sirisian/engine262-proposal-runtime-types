import { Fact, Graph, publish, type Reader } from './graph.mts';
import { surroundingAgent, SameValue, JSStringValue, ObjectValue, Throw, Value, type Agent, type Realm, type BuiltinFunctionObject } from '#self';

// The agent's stack is purely synchronous. A generator resumption sees its
// caller's collector. Never capture it in a function, a Job or a saved context.
export interface Session {
  graph: Graph;
  owner?: object;
  realm?: Realm;
  facts: WeakMap<object, Map<unknown, Fact>>;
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

const prototype = Symbol('lookup');
const keys = Symbol('own keys');
export function readKeys(object: object) {
  read(object, keys);
}
export function keysChanged(object: object) {
  changed(object, keys);
}
const generation = Symbol('borrow');
function keyOf(key: unknown) {
  return key instanceof JSStringValue ? key.stringValue() : key;
}

export function read(object: object, key: unknown) {
  const s = sessions.get(surroundingAgent);
  if (!s?.owner || s.created.get(object) === s.owner) return;
  let facts = s.facts.get(object);
  if (!facts) {
    facts = new Map();
    s.facts.set(object, facts);
  }
  const k = keyOf(key);
  let fact = facts.get(k);
  if (!fact) {
    fact = new Fact();
    facts.set(k, fact);
  }
  s.graph.read(fact);
}

export function changed(object: object, key: unknown, before?: Value, after?: Value) {
  const fact = sessions.get(surroundingAgent)?.facts.get(object)?.get(keyOf(key));
  if (fact && (before === undefined || after === undefined || !SameValue(before, after))) publish(fact);
}
export function inherited(object: object) {
  read(object, prototype);
}
export function prototypeChanged(object: object) {
  changed(object, prototype);
}
export function borrowed(object: object) {
  read(object, generation);
}
export function relocated(object: object) {
  changed(object, generation);
}

// Record actual intrinsics once, before user code can replace properties.
// A user-supplied native named "get" or "map" receives no privilege.
type Policy = 'read' | 'private' | 'target';
const permitted = new WeakMap<object, Policy>();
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
  methods('Function.prototype', 'read', ['call', 'apply', 'bind']);
  methods('Object', 'read', ['is', 'create', 'hasOwn']);
  methods('Reflect', 'read', ['get', 'has', 'apply', 'construct']);
  methods('Object', 'target', ['defineProperty', 'assign']);
  methods('Reflect', 'target', ['set', 'defineProperty', 'deleteProperty']);
  methods('Object.prototype', 'read', ['hasOwnProperty', 'toString', 'valueOf']);
  methods('Array', 'read', ['isArray', 'from', 'of', '']);
  methods('Array.prototype', 'read', ['map', 'filter', 'some', 'every', 'reduce', 'forEach', 'at', 'join', 'includes',
    'slice', 'find', 'indexOf', 'values', 'entries', 'keys', 'toString', '']);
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

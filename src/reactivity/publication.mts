import { recording, recordDefinition, finishHistory, historyBarrier } from './history.mts';
import { type OrderedSource, activeSource, pendingEdit, finishEdit, gap, dataSlot, coverageLength } from './cursor.mts';
import { capacity, changed, different, generation, inputsOf, keysChanged } from './collector.mts';
import { publish } from './graph.mts';
import { TupleBackingLength, JSStringValue, NumberValue, R, Value, surroundingAgent, type Descriptor, ObjectValue, supportsOrderedRead, type PropertyKeyValue } from '#self';

// #sec-reactive-array-publication. The scalar graph is always synchronous.
// A structural consumer can also distinguish an insertion from an equal
// overwrite. Keep no per-element history or payload for a scalar reader.
export type Method = 'push' | 'pop' | 'shift' | 'unshift' | 'splice' | 'fill' | 'copyWithin' | 'reverse' | 'sort' | 'set';
interface Origin {
  method: Method;
  start: number;
  removed: number;
  inserted: number;
  outcome: 'active' | 'normal' | 'abrupt';
}
interface Entry {
  kind: 'set' | 'define' | 'delete' | 'length' | 'relocate' | 'place';
  key?: string;
  origin?: Origin;
}
const interests = new WeakMap<ObjectValue, Set<Entry[]>>();
export interface Scope {
  historyLength?: number;
  owner: ObjectValue;
  origin: Origin;
  length: number;
  low: number;
  high: number;
  prefix: number;
  writes: number;
  order?: number[];
  outer?: Scope;
  interfered?: boolean;
  missedCursorPrefix?: boolean;
  missedHistoryPrefix?: boolean;
}
const scopes = new WeakMap<object, Scope>();
// Reader epochs can open and close inside a callback. Only a competing
// write to this backing store invalidates the enclosing move.
const writers = new WeakMap<ObjectValue, Scope>();
let writing = 0;
let count = 0;

// Engine conformance hook only. No callbacks or language-visible objects at
// commit time. Each probe owns exactly its suffix of the publication stream.
export function observeArrayPublications(owner: ObjectValue) {
  const queue: Entry[] = [];
  let listeners = interests.get(owner);
  if (!listeners) {
    listeners = new Set();
    interests.set(owner, listeners);
  }
  listeners.add(queue);
  count += 1;
  return {
    take: () => queue.splice(0),
    close() {
      if (!listeners.delete(queue)) return;
      queue.length = 0;
      count -= 1;
      if (!listeners.size) interests.delete(owner);
    },
  };
}

// Each actual built-in invocation has its own context. A setter, index
// conversion, comparator or nested method cannot impersonate its caller.
export function trackMutation(owner: ObjectValue, method: Method, start: number, removed: number, inserted: number, hasComparator = false) {
  // Keep the geometry through argument preparation. A callback can
  // establish the first journal even when there are no structural readers.
  if (!surroundingAgent.feature('runtime-types') && !interests.has(owner) && !activeSource(owner)) return;
  const origin: Origin = { method, start, removed, inserted, outcome: 'active' };
  const scope: Scope = { owner, origin, length: TupleBackingLength(owner),
    outer: writers.get(owner),
    low: Infinity, high: -1, prefix: 0, writes: 0 };
  scopes.set(surroundingAgent.runningExecutionContext, scope);
  writers.set(owner, scope);
  writing += 1;
  if (method !== 'sort') return;
  // Collecting the items may itself have opened a reader. Comparison can
  // do the same, including a default conversion that calls user code.
  return (items: Value[]) => {
    if (!activeSource(owner) && !recording(owner)
      && !(supportsOrderedRead(owner) && (hasComparator || items.some((item) => item instanceof ObjectValue)))) return;
    scope.order = [];
    return scope.order;
  };
}

export function mutationBarrier(context: object | undefined) {
  const scope = context && scopes.get(context);
  if (scope) historyBarrier(scope);
}

export function endMutation(context: object, normal: boolean) {
  const scope = scopes.get(context);
  if (!scope) return;
  scope.origin.outcome = normal ? 'normal' : 'abrupt';
  scopes.delete(context);
  writing -= 1;
  if (scope.outer) {
    writers.set(scope.owner, scope.outer);
    if (scope.interfered) scope.outer.interfered = true;
  } else writers.delete(scope.owner);
  finishHistory(scope, normal);
  const { owner, length, low, high, origin, prefix, writes, order } = scope;
  if (!writes || !finishEdit(owner, scope)) return;
  // An ordinary pop/shift can delete a tail before a read-only length
  // refuses the final shrink. Only a surviving hole changes eligibility.
  if (!normal || origin.inserted > origin.removed) coverageLength(owner, TupleBackingLength(owner));
  const source = activeSource(owner);
  if (!source) return;
  const { method, start: at, removed, inserted } = origin;
  const size = TupleBackingLength(owner);
  // A successfully committed prefix of an equal-width splice is still
  // provable on throw. Never infer a move from a coincidentally equal row.
  if (scope.interfered || scope.missedCursorPrefix) {
    // A nested store can change placements without changing the count.
    gap(owner);
  } else if (method === 'splice' && removed === inserted && prefix === writes) {
    source.commit({ kind: 'splice', at, removed: prefix, inserted: prefix });
  } else if (method === 'fill' || method === 'copyWithin' || method === 'set') {
    source.commit({ kind: 'replace', at: low, count: high - low + 1 });
  } else if (!normal || size !== length + inserted - removed) {
    gap(owner);
  } else if (method === 'reverse') {
    source.commit({ kind: 'reverse', at, count: removed });
  } else if (method === 'sort') {
    if (order && order.length === removed) source.commit({ kind: 'order', at, order });
    else gap(owner);
  } else {
    source.commit({ kind: 'splice', at, removed, inserted });
  }
}

function record(owner: ObjectValue, kind: Entry['kind'], key?: string) {
  const listeners = interests.get(owner);
  if (!listeners) return;
  const scope = scopes.get(surroundingAgent.runningExecutionContext);
  const origin = scope?.owner === owner ? scope.origin : undefined;
  // An unchanged direct store is silent. A successful insertion gives even
  // the same value a new placement. No proposed suffix is recorded.
  if (kind === 'place' && (!origin || origin.method !== 'splice'
    || !Number.isInteger(Number(key)) || Number(key) < origin.start || Number(key) >= origin.start + origin.inserted)) return;
  for (const queue of listeners) queue.push({ kind, key, origin });
}

export function relocated(owner: ObjectValue) {
  changed(owner, capacity);
  changed(owner, generation);
  if (count) record(owner, 'relocate');
}

// ArraySetLength installs a provisional length before descending deletions.
// No callback can run in that interval. Report only the effective result,
// including a partial shrink stopped at a non-configurable property.
const shrinking = new WeakSet<ObjectValue>();
export function beginShrink(owner: ObjectValue) {
  shrinking.add(owner);
}
export function endShrink(owner: ObjectValue, previous: Descriptor) {
  shrinking.delete(owner);
  const key = Value('length');
  publishDefinition(owner, key, previous, owner.properties.get(key));
}

function moves({ method, start, removed, inserted }: Origin, index: number) {
  return method === 'shift' || method === 'unshift' || method === 'sort' || method === 'reverse'
    || (method === 'splice' && (inserted !== removed || index < start + inserted));
}

function position(owner: ObjectValue, index: number, value: boolean, explicit: boolean, source: OrderedSource<Value>) {
  const scope = scopes.get(surroundingAgent.runningExecutionContext);
  if (scope?.owner !== owner && !explicit && value && index < TupleBackingLength(owner)) {
    gap(owner);
    return;
  }
  if (scope?.owner === owner) {
    const { method, start, inserted } = scope.origin;
    const move = moves(scope.origin, index);
    if (!value && !(move && explicit)) return;
    pendingEdit(owner, scope);
    scope.writes += 1;
    scope.low = Math.min(scope.low, index);
    scope.high = Math.max(scope.high, index);
    if (index === start + scope.prefix && scope.prefix < inserted) scope.prefix += 1;
    if (method === 'fill' || method === 'copyWithin' || method === 'set') source.replaceOccurrence(index);
    if (move) {
      const fact = inputsOf(owner)?.placement?.get(index);
      if (fact) publish(fact);
    }
  } else if (value && index < TupleBackingLength(owner)) {
    source.replaceOccurrence(index);
    source.commit({ kind: 'replace', at: index, count: 1 });
  }
}

function resize(owner: ObjectValue, old: number, size: number) {
  const scope = scopes.get(surroundingAgent.runningExecutionContext);
  // A rightward move can temporarily leave holes between the old suffix
  // and the first moved item. Validate the final extent at completion.
  const extending = scope?.owner === owner && scope.origin.inserted > scope.origin.removed;
  if (!extending) coverageLength(owner, size);
  const source = activeSource(owner);
  if (!source) return;
  if (scope?.owner === owner) {
    pendingEdit(owner, scope);
    scope.writes += 1;
  } else {
    const at = Math.min(old, size);
    source.commit({ kind: 'splice', at, removed: old - at, inserted: size - at });
  }
}

// One call per successful physical definition or removal. The immutable
// descriptors are already in hand. Never Get the property again here.
export function publishDefinition(owner: ObjectValue, property: PropertyKeyValue,
  before?: Descriptor, after?: Descriptor, explicit = false) {
  const inputs = inputsOf(owner);
  const key = property instanceof JSStringValue ? property.stringValue() : property;
  const index = typeof key === 'string' ? Number(key) : NaN;
  const indexed = Number.isInteger(index) && index >= 0 && index < 0xFFFFFFFF && String(index) === key;
  if (indexed && (before?.Value === undefined || after?.Value === undefined)) {
    const scope = !after && activeSource(owner) ? scopes.get(surroundingAgent.runningExecutionContext) : undefined;
    const retiring = scope?.owner === owner && scope.origin.removed > scope.origin.inserted
      && index >= scope.length - scope.origin.removed + scope.origin.inserted;
    dataSlot(owner, index, before, after, retiring);
  }
  const writer = writing && (indexed || key === 'length') ? writers.get(owner) : undefined;
  const history = recording(owner);
  const ordered = activeSource(owner);
  if (!writer && !inputs && !history && !ordered && (!count || !interests.has(owner))) return;
  if (key === 'length' && shrinking.has(owner)) return;
  const presence = !before || !after;
  const enumerable = before?.Enumerable !== after?.Enumerable;
  const value = presence || before.Getter !== after.Getter || different(before.Value, after.Value);
  if (writer) {
    const own = scopes.get(surroundingAgent.runningExecutionContext) === writer;
    if (value || (own && indexed && explicit && moves(writer.origin, index))) {
      const enclosing = own ? writer.outer : writer;
      if (enclosing) enclosing.interfered = true;
      // A reader joining after a prefix cannot apply the whole operation
      // to its baseline, even when no earlier reader existed.
      if (own) {
        if (!ordered) writer.missedCursorPrefix = true;
        if (!history) writer.missedHistoryPrefix = true;
      }
    }
  }
  const descriptor = value || enumerable || before?.Writable !== after?.Writable
    || before?.Configurable !== after?.Configurable || before?.Setter !== after?.Setter || before?.Type !== after?.Type;
  if ((descriptor || explicit) && history) {
    recordDefinition(owner, property, before, after, scopes.get(surroundingAgent.runningExecutionContext), shrinking.has(owner), indexed);
  }
  if (indexed && ordered) position(owner, index, value, explicit, ordered);
  if (key === 'length' && value && before?.Value instanceof NumberValue && after?.Value instanceof NumberValue) {
    resize(owner, R(before.Value), R(after.Value));
  }
  if (inputs && descriptor) {
    const visibility = (before?.Enumerable === Value.true) !== (after?.Enumerable === Value.true);
    if (presence || visibility) keysChanged(owner, key, presence, visibility);
    if (value) changed(owner, key);
    const full = inputs.descriptor?.get(key);
    if (full) publish(full);
    const exists = presence && inputs.presence?.get(key);
    if (exists) publish(exists);
    const visible = visibility && inputs.enumerable?.get(key);
    if (visible) publish(visible);
    if (key === 'length' && inputs.bounds && before?.Value instanceof NumberValue && after?.Value instanceof NumberValue) {
      const old = R(before.Value);
      const size = R(after.Value);
      for (const [index, fact] of inputs.bounds) {
        if ((Number(index) < old) !== (Number(index) < size)) publish(fact);
      }
    }
  }
  if (!count || typeof key !== 'string' || (!descriptor && !explicit)) return;
  if (!after) record(owner, 'delete', key);
  else if (key === 'length' && value) record(owner, 'length', key);
  else if (value && after.Value !== undefined) record(owner, 'set', key);
  else if (descriptor) record(owner, 'define', key);
  else record(owner, 'place', key);
}

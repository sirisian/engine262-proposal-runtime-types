import { capacity, changed, different, generation, inputsOf, keysChanged } from './collector.mts';
import { publish } from './graph.mts';
import { JSStringValue, NumberValue, R, Value, surroundingAgent, type Descriptor, type ObjectValue, type PropertyKeyValue } from '#self';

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
const scopes = new WeakMap<object, { owner: ObjectValue, origin: Origin }>();
let count = 0;
export function hasPublicationInterest() {
  return count > 0;
}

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
export function trackMutation(owner: ObjectValue, method: Method, start: number, removed: number, inserted: number) {
  if (!interests.has(owner)) return;
  const origin: Origin = { method, start, removed, inserted, outcome: 'active' };
  scopes.set(surroundingAgent.runningExecutionContext, { owner, origin });
}

export function endMutation(context: object, normal: boolean) {
  if (!count) return;
  const scope = scopes.get(context);
  if (!scope) return;
  scope.origin.outcome = normal ? 'normal' : 'abrupt';
  scopes.delete(context);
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

// One call per successful physical definition or removal. The immutable
// descriptors are already in hand. Never Get the property again here.
export function publishDefinition(owner: ObjectValue, property: PropertyKeyValue,
  before?: Descriptor, after?: Descriptor, explicit = false) {
  const inputs = inputsOf(owner);
  if (!inputs && (!count || !interests.has(owner))) return;
  const key = property instanceof JSStringValue ? property.stringValue() : property;
  if (key === 'length' && shrinking.has(owner)) return;
  const presence = !before || !after;
  const enumerable = before?.Enumerable !== after?.Enumerable;
  const value = presence || before.Getter !== after.Getter || different(before.Value, after.Value);
  const descriptor = value || enumerable || before?.Writable !== after?.Writable
    || before?.Configurable !== after?.Configurable || before?.Setter !== after?.Setter || before?.Type !== after?.Type;
  if (inputs && descriptor) {
    if (presence) keysChanged(owner);
    if (value) changed(owner, key);
    const full = inputs.descriptor?.get(key);
    if (full) publish(full);
    const exists = presence && inputs.presence?.get(key);
    if (exists) publish(exists);
    const visible = enumerable && inputs.enumerable?.get(key);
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

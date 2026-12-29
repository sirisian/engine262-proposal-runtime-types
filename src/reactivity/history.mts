// #sec-reactive-history. All images here are host records until read or
// delivered. They contain only immutable primitives and local coordinates.
// Keeping an edit alive must never retain the original mutable value.
import type { TypeRecord } from '../type-system/records.mts';
import { attributes, cover, publicStore, uncover, unsupported } from './coverage.mts';
import { collecting, refused, sharedDomain } from './collector.mts';
import { scheduler } from './scheduler.mts';
import type { Scope } from './publication.mts';
import {
  canonicalTypeText, BigIntValue, Call, CreateArrayFromList, CreateBuiltinFunction, DefinePropertyOrThrow, Descriptor, EnsureCompletion,
  HostEnqueuePromiseJob, IsCallable, isArrayExoticObject, isECMAScriptFunctionObject, isOrdinaryObject, JSStringValue, NumberValue, ObjectValue, OrdinaryObjectCreate,
  R, ReferenceRunValue, ReferenceValue, SameStoredInput, surroundingAgent, SymbolValue, Throw, TupleBackingLength, Value, X,
  type Agent, type GCMarker, type NativeSteps, type PlainEvaluator, type PropertyKeyValue,
} from '#self';

type Data = Value | number | boolean | string | undefined | Data[] | { [k: string]: Data };
type RecordData = { [k: string]: Data };
type Slot = RecordData & { key: string, ref?: number, version?: number, placement?: number, value?: Value };
type NodeImage = RecordData & { id: number, version: number, array: boolean, fields: Slot[] };
type Location = { owner: ObjectValue, key: string };
interface Frame {
  nodes: Map<ObjectValue, NodeImage>;
  byId: Map<number, NodeImage>;
  positions: Map<number, Map<string, number>>;
  parents: Map<number, { id: number, index: number }[]>;
  inline: Map<ObjectValue, Location>;
  // Only live frames may hold descriptors. Images can outlive detachment.
  stored: Map<ObjectValue, Map<string, Descriptor>>;
}
function emptyFrame(): Frame {
  return { nodes: new Map(), byId: new Map(), positions: new Map(), parents: new Map(), inline: new Map(), stored: new Map() };
}

// Only the live frame replaces fields and advances versions. Individual
// slots and inline images are immutable after publication.
function snapshot(node: NodeImage): NodeImage {
  return { ...node, fields: node.fields.slice() };
}

interface Options {
  simple: boolean;
  paths: boolean;
  maxGroups: number;
  maxBytes: number;
}
interface Entry {
  payload: RecordData;
  bytes: number;
}
type Identity = SymbolValue;
function identity() {
  return new SymbolValue(Value.undefined);
}

// Account the encoded record, including names, variable width payloads and
// repeated entries. This is a portable budget, not an estimate of VM RSS.
function entryCost(name: string) {
  return 8 + name.length * 2;
}
function charge(item: Data): number {
  if (item instanceof JSStringValue) return 8 + item.stringValue().length * 2;
  if (item instanceof BigIntValue) return 8 + item.value.toString().length;
  if (item instanceof Value) {
    if ('value' in item && typeof item.value === 'bigint') return 8 + item.value.toString().length;
    return 16;
  }
  if (typeof item === 'string') return 8 + item.length * 2;
  if (typeof item !== 'object') return 8;
  let total = 16;
  for (const [key, v] of Object.entries(item)) total += entryCost(key) + charge(v);
  return total;
}

function expose(data: Data): Value {
  if (data instanceof Value) return data;
  if (typeof data !== 'object') return Value(data);
  if (Array.isArray(data)) {
    const result = CreateArrayFromList(data.map(expose));
    for (const [key, desc] of result.properties) {
      result.properties.set(key, Descriptor({ ...desc, Writable: Value.false, Configurable: Value.false }));
    }
    X(result.PreventExtensions());
    return result;
  }
  const result = OrdinaryObjectCreate(Value.null);
  for (const [key, item] of Object.entries(data)) {
    if (item !== undefined) {
      X(DefinePropertyOrThrow(result, Value(key), Descriptor({ Value: expose(item), Enumerable: Value.true,
        Writable: Value.false, Configurable: Value.false })));
    }
  }
  X(result.PreventExtensions());
  return result;
}

function options(value: Value | undefined): Options {
  const result = { simple: false, paths: false, maxGroups: 256, maxBytes: 8 * 1024 * 1024 };
  if (value === undefined || value === Value.undefined) return result;
  if (!isOrdinaryObject(value)) throw unsupported;
  for (const [k, desc] of value.properties) {
    if (!(k instanceof JSStringValue) || !desc.Value) throw unsupported;
    const key = k.stringValue();
    const v = desc.Value;
    if (key === 'profile' && v instanceof JSStringValue && ['descriptors', 'data'].includes(v.stringValue())) {
      result.simple = v.stringValue() === 'data';
    } else if (key === 'paths' && (v === Value.true || v === Value.false)) result.paths = v === Value.true;
    else if ((key === 'maxGroups' || key === 'maxBytes') && v instanceof NumberValue && Number.isSafeInteger(R(v)) && R(v) > 0) {
      result[key] = R(v);
    } else throw unsupported;
  }
  return result;
}

const overflow = Symbol('history payload too large');

// Walk backwards from the owner, never through a node on the current
// prefix. Even a shared subgraph leading back to an ancestor can otherwise
// generate exponentially many dead walks before the first real path.
function paths(frame: Frame, target: number, limit: number) {
  if (target === 1) {
    const result = [[]];
    return { result, bytes: charge(result) };
  }
  const prefix = new Set<number>();
  const path: string[] = [];
  const result: string[][] = [];
  const reachable = (visit?: (id: number, index: number) => void) => {
    const found = new Set([target]);
    for (const id of found) {
      for (const edge of frame.parents.get(id) ?? []) {
        if (edge.id === target) continue;
        visit?.(edge.id, edge.index);
        if (edge.id !== 1 && !prefix.has(edge.id)) found.add(edge.id);
      }
    }
    return found;
  };

  // Index only the incoming cone. Preserve field order even when the
  // reverse search found a shorter path after a longer one.
  const routes = new Map<number, number[]>();
  let mayCycle = false;
  reachable((id, index) => {
    // Strictly increasing discovery IDs prove there is no cycle.
    if (id >= frame.byId.get(id)!.fields[index]!.ref!) mayCycle = true;
    let indices = routes.get(id);
    if (!indices) {
      indices = [];
      routes.set(id, indices);
    }
    indices.push(index);
  });
  for (const indices of routes.values()) indices.sort((a, b) => a - b);

  function enter(id: number, bytes: number) {
    prefix.add(id);
    const fields = frame.byId.get(id)!.fields;
    const indices = routes.get(id) ?? [];
    // A single continuation either reaches the target, stops, or forks.
    // At a fork prune every branch blocked by the current prefix first.
    const allowed = mayCycle && indices.length > 1 && id !== 1 ? reachable() : undefined;
    const choices = allowed ? indices.filter((i) => allowed.has(fields[i]!.ref!)) : indices;
    return { id, fields, choices, next: 0, bytes };
  }

  let remaining = limit - 16;
  const stack = [enter(1, 16)];
  while (stack.length) {
    const top = stack[stack.length - 1]!;
    if (top.next === top.choices.length) {
      prefix.delete(top.id);
      stack.pop();
      path.pop();
      continue;
    }
    const slot = top.fields[top.choices[top.next]!]!;
    top.next += 1;
    if (prefix.has(slot.ref!)) continue;
    const bytes = top.bytes + entryCost(String(path.length)) + charge(slot.key);
    path.push(slot.key);
    if (slot.ref !== target) {
      stack.push(enter(slot.ref!, bytes));
      continue;
    }
    remaining -= entryCost(String(result.length)) + bytes;
    if (remaining < 0) throw overflow;
    result.push(path.slice());
    path.pop();
  }
  return { result, bytes: limit - remaining };
}

function scalar(slot: Slot, value: Value) {
  if (value instanceof ReferenceValue || value instanceof ReferenceRunValue || value instanceof SymbolValue) throw unsupported;
  slot.value = value;
  slot.type = 'TypeRecord' in value ? canonicalTypeText(value.TypeRecord as TypeRecord) : value.type;
  return slot;
}

function same(a: Data, b: Data): boolean {
  if (a === b) return true;
  if (a instanceof Value && b instanceof Value) return SameStoredInput(a, b);
  if (a instanceof Value || b instanceof Value || typeof a !== 'object' || typeof b !== 'object') return false;
  const other = b as RecordData;
  return Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, v]) => same(v, other[key]));
}

const byOwner = new WeakMap<ObjectValue, Set<Journal>>();
const handles = new WeakMap<ObjectValue, Journal>();
const agents = new WeakMap<Agent, Set<Journal>>();
const groups = new WeakMap<Agent, Identity>();
let active = 0;
function watch(object: ObjectValue, journal: Journal) {
  let set = byOwner.get(object);
  if (!set) {
    set = new Set();
    byOwner.set(object, set);
  }
  set.add(journal);
  cover(object, journal);
}
function unwatch(object: ObjectValue, journal: Journal) {
  const set = byOwner.get(object);
  set?.delete(journal);
  if (!set?.size) byOwner.delete(object);
  uncover(object, journal);
}
function contains(frame: Frame, object: ObjectValue) {
  return frame.nodes.has(object) || frame.inline.has(object);
}

class Journal {
  readonly agent = surroundingAgent;
  readonly realm = surroundingAgent.currentRealmRecord;
  private readonly epoch = identity();
  private readonly ids = new WeakMap<ObjectValue, { id: number, version: number }>();
  private nextId = 0;
  private scans = 0;
  private placement = 0;
  private revision = 0;
  private frame = emptyFrame();
  private root?: ObjectValue;
  private readonly queue: Entry[] = [];
  private edits: RecordData[] = [];
  private bytes = 0;
  private pending = 0;
  private wake = false;
  private terminal?: RecordData;
  private stopped = false;
  private sink?: Value;
  baseline?: RecordData;

  constructor(root: ObjectValue, private readonly settings: Options, sink?: Value) {
    this.root = root;
    this.sink = sink;
    const frame = this.capture();
    this.baseline = { root: 1, epoch: this.epoch, revision: 0, definitions: Array.from(frame.nodes.values(), snapshot) };
    if (charge(this.baseline) > settings.maxBytes) throw unsupported;
    this.install(frame);
    let set = agents.get(this.agent);
    if (!set) {
      set = new Set();
      agents.set(this.agent, set);
    }
    set.add(this);
    active += 1;
  }

  private install(next: Frame) {
    const old = this.frame;
    for (const map of [old.nodes, old.inline]) for (const obj of map.keys()) if (!contains(next, obj)) unwatch(obj, this);
    for (const map of [next.nodes, next.inline]) for (const obj of map.keys()) if (!contains(old, obj)) watch(obj, this);
    this.frame = next;
  }

  // A private rebuild of reachable edges also collects disconnected cycles.
  // Versions advance on a node write and on re-entry after disconnection.
  // Reachable references stay distinct from embedded value copies.
  private capture(changed?: ObjectValue, prefix?: Write): Frame {
    this.scans += 1;
    const frame = emptyFrame();
    const { nodes, byId, parents, positions, inline, stored } = frame;
    const pending: ObjectValue[] = [];
    const add = (object: ObjectValue) => {
      const known = nodes.get(object);
      if (known) return known;
      const old = this.frame.nodes.get(object);
      const prior = this.ids.get(object);
      const id = prior?.id ?? ++this.nextId;
      const version = old && changed !== object ? old.version : (prior?.version ?? -1) + 1;
      this.ids.set(object, { id, version });
      const profile = publicStore(object);
      const node: NodeImage = { id, version, ...profile, fields: [] };
      nodes.set(object, node);
      byId.set(id, node);
      pending.push(object);
      return node;
    };
    const fill = (object: ObjectValue, node: NodeImage, at?: Location) => {
      const previous = this.frame.nodes.get(object);
      const raw = new Map<string, Descriptor>();
      const overlay = changed === object && prefix && previous;
      if (overlay) {
        for (const [k, d] of this.frame.stored.get(object)!) raw.set(k, d);
        raw.set(prefix.key, prefix.after!);
      } else {
        for (const [property, desc] of object.properties) {
          if (!(property instanceof JSStringValue) || !desc.Value) throw unsupported;
          raw.set(property.stringValue(), desc);
        }
      }
      if (node.array && !at) stored.set(object, raw);
      const keys = !node.array && !at ? new Map<string, number>() : undefined;
      if (keys) positions.set(node.id, keys);
      const n = node.array ? (overlay ? previous.fields.length : TupleBackingLength(object)) : 0;
      if (node.array && raw.size !== n + 1) throw unsupported;
      for (const [key, desc] of raw) {
        if (node.array && key === 'length') {
          if (this.settings.simple && desc.Writable !== Value.true) throw unsupported;
          node.lengthWritable = desc.Writable === Value.true;
          continue;
        }
        const slot: Slot = { key, present: true, ...attributes(desc, this.settings.simple) };
        if (node.array) {
          const i = Number(key);
          if (!Number.isInteger(i) || i < 0 || i >= n || String(i) !== key) throw unsupported;
          if (!at) slot.placement = previous?.fields[i]?.placement ?? ++this.placement;
          node.fields[i] = slot;
        } else {
          keys?.set(key, node.fields.length);
          node.fields.push(slot);
        }
        const value = desc.Value!;
        if (value instanceof ObjectValue) {
          const profile = publicStore(value);
          if (profile.inline) {
            if (inline.has(value) || nodes.has(value)) throw unsupported;
            const origin = at ?? { owner: object, key };
            inline.set(value, origin);
            const image: NodeImage = { id: 0, version: 0, ...profile, fields: [] };
            fill(value, image, origin);
            slot.inline = image;
          } else {
            if (at) throw unsupported;
            const child = add(value);
            slot.ref = child.id;
            slot.version = child.version;
            if (this.settings.paths && child.id !== 1) {
              let edges = parents.get(child.id);
              if (!edges) {
                edges = [];
                parents.set(child.id, edges);
              }
              edges.push({ id: node.id, index: node.array ? Number(key) : node.fields.length - 1 });
            }
          }
        } else scalar(slot, value);
      }
    };
    add(this.root!);
    for (const object of pending) fill(object, nodes.get(object)!);
    return frame;
  }

  // Replacing an existing scalar by another scalar changes no edge. Use
  // the committed descriptor even when later prefix writes are visible.
  private point(owner: ObjectValue, node: NodeImage, key: string, physical: Identity, group: Identity, copied: boolean, prefix?: Write) {
    const index = node.array ? Number(key) : this.frame.positions.get(node.id)!.get(key);
    if (index === undefined) return false;
    const before = node.fields[index];
    if (!before || before.key !== key || before.value === undefined) return false;
    const desc = prefix ? prefix.after : owner.properties.get(Value(key));
    if (!desc?.Value || desc.Value instanceof ObjectValue) return false;
    const field: Slot = { key, present: true, ...attributes(desc, this.settings.simple) };
    if (node.array) field.placement = before.placement;
    const after = scalar(field, desc.Value);
    if (same(before, after)) return true;
    if (copied && node.array) after.placement = ++this.placement;
    const version = node.version;
    node.version += 1;
    node.fields[index] = after;
    this.ids.set(owner, { id: node.id, version: node.version });
    this.frame.stored.get(owner)?.set(key, desc);
    this.append(group, { kind: 'SetOperation', key, before, after, position: index, isNew: false,
      owner: node.id, version, nextVersion: node.version, physical, definitions: [] }, this.frame);
    return true;
  }

  publish(object: ObjectValue, key: string, physical: Identity, group: Identity, range?: Scope, copied = false, prefix?: Write) {
    if (!this.root) return;
    if (surroundingAgent !== this.agent || sharedDomain()) return this.gap('authority');
    try {
      const location = this.frame.inline.get(object);
      const owner = location?.owner ?? object;
      const name = location?.key ?? key;
      const old = this.frame.nodes.get(owner)!;
      if (!range && !location && this.point(owner, old, name, physical, group, copied, prefix)) return;
      const next = this.capture(owner, location ? undefined : prefix);
      const current = next.nodes.get(owner)!;
      const unchanged = () => {
        // Equal inline copies can have a different backing. Keep the current
        // aliases but never advance the version of an unedited node.
        this.ids.set(owner, { id: old.id, version: old.version });
        this.install({ ...this.frame, inline: next.inline, stored: next.stored });
      };
      // Scalar stores do not rewrite every incoming edge. Resolve the
      // version at this cut without changing any retained field image.
      const before = old.fields.map((slot) => {
        if (slot.ref === undefined) return slot;
        const version = this.frame.byId.get(slot.ref)!.version;
        return version === slot.version ? slot : { ...slot, version };
      });
      const after = current.fields;
      const definitions: NodeImage[] = [];
      for (const [obj, image] of next.nodes) if (!this.frame.nodes.has(obj)) definitions.push(snapshot(image));
      const common = {
        owner: old.id, version: old.version, nextVersion: current.version, physical, definitions,
      };
      let change: RecordData & { owner: number };
      if (!location && current.array && (range || name === 'length')) {
        if (old.lengthWritable !== current.lengthWritable) throw unsupported;
        const start = range?.origin.start ?? Math.min(before.length, after.length);
        const removed = range?.origin.removed ?? before.length - start;
        const inserted = range?.origin.inserted ?? after.length - start;
        if (start < 0 || start + removed > before.length || after.length !== before.length + inserted - removed) throw unsupported;
        const method = range?.origin.method;
        const permutation = method === 'reverse' || method === 'sort';
        for (let i = start; i < after.length; i += 1) {
          let from;
          if (i >= start + inserted) from = i - inserted + removed;
          else if (method === 'reverse') from = start + removed - 1 - (i - start);
          else if (method === 'sort') from = range!.order?.[i - start];
          const prior = from === undefined ? undefined : before[from];
          if (permutation && !prior) throw unsupported;
          if (prior) {
            const expected = { ...prior, key: after[i].key, placement: after[i].placement };
            if (prior.ref === old.id) expected.version = current.version;
            if (!same(expected, after[i])) throw unsupported;
          }
          after[i].placement = prior?.placement ?? ++this.placement;
        }
        if (permutation && before.every((v, i) => after[i].placement === v.placement)) return unchanged();
        if (!removed && !inserted) return unchanged();
        change = { kind: 'SpliceOperation', ...common, start,
          removed: before.slice(start, start + removed), inserted: after.slice(start, start + inserted) };
      } else {
        const index = (fields: Slot[]) => current.array ? Number(name) : fields.findIndex((s) => s.key === name);
        const prior = before[index(before)];
        const value = after[index(after)];
        if (current.array && (!prior || !value || before.length !== after.length)) throw unsupported;
        // A self edge carries the changed owner's next version. Reassigning
        // the same edge alone never counts as a publication.
        if (same(prior, value) || (prior?.ref === old.id && value?.ref === old.id
          && same({ ...prior, version: value.version }, value))) {
          return unchanged();
        }
        if (copied && !location && current.array && value) value.placement = ++this.placement;
        change = { kind: value ? 'SetOperation' : 'UnsetOperation', ...common, key: name, isNew: !prior,
          position: value ? index(after) : index(before), before: prior ?? { present: false }, after: value ?? { present: false } };
      }
      const prior = this.frame;
      this.install(next);
      this.append(group, change, prior);
    } catch (error) {
      if (error === overflow) return this.gap('overflow');
      if (error !== unsupported && !(error instanceof RangeError)) throw error;
      this.gap('coverage');
    }
  }

  private groupRecord(group: Identity) {
    return { kind: 'group', root: 1, epoch: this.epoch, base: this.revision,
      revision: this.revision + 1, group, edits: this.edits };
  }

  private append(group: Identity, change: RecordData & { owner: number }, prior: Frame) {
    // Include the envelope and each decimal index as soon as the suffix
    // exists. An observer can check its baseline before the group exits.
    const ordinal = this.edits.length;
    if (!ordinal) this.pending = charge(this.groupRecord(group));
    this.pending += entryCost(String(ordinal)) + charge({ ...change, ordinal }) + entryCost('paths');
    const remaining = this.settings.maxBytes - this.bytes - this.pending;
    if (remaining < 0) return this.gap('overflow');
    const found = this.settings.paths ? paths(prior, change.owner, remaining) : undefined;
    this.pending += found?.bytes ?? charge(undefined);
    if (this.bytes + this.pending > this.settings.maxBytes) return this.gap('overflow');
    this.edits.push({ ...change, paths: found?.result, ordinal });
    if (!groups.has(this.agent)) this.seal(group);
  }

  seal(group: Identity) {
    if (!this.edits.length) return;
    if (this.queue.length >= this.settings.maxGroups) return this.gap('overflow');
    const payload = this.groupRecord(group);
    const bytes = this.pending;
    this.revision += 1;
    this.queue.push({ payload, bytes });
    this.bytes += bytes;
    this.edits = [];
    this.pending = 0;
    this.request();
  }

  take() {
    if (this.terminal) {
      const payload = this.terminal;
      this.close();
      return expose(payload);
    }
    if (this.stopped) return expose({ kind: 'closed' });
    const item = this.queue.shift();
    if (!item) return Value.undefined;
    this.bytes -= item.bytes;
    return expose(item.payload);
  }

  private request() {
    if (!this.sink || this.wake || this.stopped) return;
    this.wake = true;
    HostEnqueuePromiseJob(() => this.deliver(), this.realm, this.agent);
  }

  private * deliver(): PlainEvaluator {
    // Never include a callback's own writes in its current delivery batch.
    const count = this.queue.length + Number(!!this.terminal);
    for (let i = 0; i < count && this.sink; i += 1) {
      const fn = this.sink;
      const result = EnsureCompletion(yield* Call(fn, Value.undefined, [this.take()]));
      if (result.Type === 'throw') scheduler().report(result.Value);
    }
    this.wake = false;
    if (this.queue.length || this.terminal) this.request();
  }

  private release() {
    if (this.root) {
      active -= 1;
      this.install(emptyFrame());
      this.root = undefined;
    }
    this.baseline = undefined;
    this.queue.length = 0;
    this.edits = [];
    this.bytes = 0;
    this.pending = 0;
  }

  gap(reason: string) {
    if (!this.root) return;
    this.release();
    this.terminal = { kind: 'gap', epoch: this.epoch, reason };
    if (!this.sink) agents.get(this.agent)?.delete(this);
    this.request();
  }

  close() {
    this.stopped = true;
    this.release();
    this.terminal = undefined;
    this.sink = undefined;
    agents.get(this.agent)?.delete(this);
    return Value.undefined;
  }

  mark(m: GCMarker) {
    m(this.root);
    m(this.sink);
  }

  stats() {
    return { groups: this.queue.length, bytes: this.bytes + this.pending, nodes: this.frame.nodes.size,
      inline: this.frame.inline.size, scans: this.scans, active: !!this.root, revision: this.revision };
  }
}

export function historyStats(handle: ObjectValue) {
  return handles.get(handle)?.stats();
}

// The embedding owns the right to withdraw an individual grant. It can
// reject admission for the domain before exposing a root to this agent.
export function revokeHistory(handle: ObjectValue) {
  handles.get(handle)?.gap('authority');
}
export function shareHistory(agent: Agent) {
  agents.get(agent)?.forEach((journal) => journal.gap('authority'));
}
export function markHistory(agent: Agent, m: GCMarker) {
  agents.get(agent)?.forEach((journal) => journal.mark(m));
}
export function beginHistoryGroup() {
  groups.set(surroundingAgent, identity());
}
export function endHistoryGroup() {
  const group = groups.get(surroundingAgent)!;
  groups.delete(surroundingAgent);
  agents.get(surroundingAgent)?.forEach((journal) => journal.seal(group));
}

export function historyMethod(push: boolean): NativeSteps {
  const agent = surroundingAgent;
  const realm = agent.currentRealmRecord;
  // The running built-in already has its own realm. Find the caller
  // through native forwarding frames, including a borrowed Reflect.apply.
  const authorized = () => {
    if (surroundingAgent !== agent || collecting()) return false;
    const stack = agent.executionContextStack;
    for (let i = stack.length - 2; i >= 0; i -= 1) {
      const context = stack[i];
      if (context.Function === Value.null || isECMAScriptFunctionObject(context.Function)) return context.Realm === realm;
    }
    return false;
  };
  return (args) => {
    if (!authorized() || sharedDomain()) return refused();
    const count = push ? 2 : 1;
    const root = args[0];
    if (args.length < count || args.length > count + 1 || !(root instanceof ObjectValue) || (push && !IsCallable(args[1]!))) return refused();
    let journal: Journal;
    try {
      journal = new Journal(root, options(args[count]), push ? args[1] : undefined);
    } catch (error) {
      if (error !== unsupported && !(error instanceof RangeError)) throw error;
      return Throw.TypeError('$1', Value('Unsupported exact history baseline or options'));
    }
    const close = CreateBuiltinFunction(() => (authorized() ? journal.close() : refused()), 0, 'close', []);
    const handle = push ? close : OrdinaryObjectCreate(Value.null);
    const get = CreateBuiltinFunction(() => (authorized() ? expose(journal.baseline) : refused()), 0, 'get baseline', []);
    X(DefinePropertyOrThrow(handle, Value('baseline'), Descriptor({ Getter: get, Configurable: Value.false })));
    if (!push) {
      const next = CreateBuiltinFunction(() => (authorized() ? journal.take() : refused()), 0, 'next', []);
      X(DefinePropertyOrThrow(handle, Value('next'), Descriptor({ Value: next })));
      X(DefinePropertyOrThrow(handle, Value('close'), Descriptor({ Value: close })));
    }
    handles.set(handle, journal);
    return handle;
  };
}

// Compact only an uninterrupted dense interval. The first possible call
// out of the writer flushes the committed prefix before transferring control.
// Definitions of initialized new slots are private until length publication.
interface Write {
  key: string;
  after?: Descriptor;
}
const ranges = new WeakMap<Scope, Write[]>();
const interrupted = new WeakSet<Scope>();
const versions = new WeakMap<ObjectValue, number>();
export function historyVersion(owner: ObjectValue) {
  return versions.get(owner);
}
export function recording(owner: ObjectValue) {
  return active !== 0 && byOwner.has(owner);
}

function send(owner: ObjectValue, key: string, range?: Scope, copied = false) {
  const set = byOwner.get(owner);
  if (!set) return;
  versions.set(owner, (versions.get(owner) ?? 0) + 1);
  const physical = identity();
  const group = groups.get(surroundingAgent) ?? identity();
  for (const journal of [...set]) journal.publish(owner, key, physical, group, range, copied);
}

function expand(scope: Scope, writes: Write[]) {
  const { owner, origin } = scope;
  const list = [...byOwner.get(owner) ?? []];
  // At an interruption any published hole ends this dense profile. A
  // completed truncation can still be represented as one exact tail edit.
  const n = TupleBackingLength(owner);

  const ownGroup = !groups.has(surroundingAgent);
  if (ownGroup) beginHistoryGroup();
  try {
    for (const { key, after } of writes) {
      if (key === 'length' || Number(key) >= Math.min(scope.historyLength ?? scope.length, n)) continue;
      if (!after) {
        for (const journal of list) journal.gap('coverage');
        return;
      }
      const physical = identity();
      for (const journal of list) {
        journal.publish(owner, key, physical, groups.get(surroundingAgent)!, undefined, origin.method === 'copyWithin', { key, after });
      }
    }
    if ((scope.historyLength ?? scope.length) !== n) send(owner, 'length');
    else if (owner.properties.size !== n + 1) for (const journal of list) journal.gap('coverage');
  } finally {
    if (ownGroup) endHistoryGroup();
  }
}

export function historyBarrier(scope: Scope) {
  const writes = ranges.get(scope);
  if (writes) {
    ranges.delete(scope);
    expand(scope, writes);
    interrupted.add(scope);
  }
}

export function finishHistory(scope: Scope, normal: boolean) {
  const writes = ranges.get(scope);
  if (!writes) return;
  ranges.delete(scope);
  const { owner, origin, length, order } = scope;
  const { method, start, removed, inserted } = origin;
  if (normal && scope.historyVersion === historyVersion(owner) && !interrupted.has(scope) && method !== 'copyWithin' && method !== 'fill' && method !== 'set'
    && length + inserted - removed === TupleBackingLength(owner) && start + removed <= length
    && (method !== 'sort' || (order?.length === removed && start === 0))) {
    send(owner, 'length', scope);
  } else expand(scope, writes);
}

export function recordDefinition(object: ObjectValue, property: PropertyKeyValue, before: Descriptor | undefined,
  after: Descriptor | undefined, scope: Scope | undefined, shrinking: boolean, indexed: boolean) {
  if (!recording(object) || shrinking) return;
  if (!(property instanceof JSStringValue) || (after && !after.Value)) {
    byOwner.get(object)?.forEach((journal) => journal.gap('coverage'));
    return;
  }
  const key = property.stringValue();
  if (scope && scope.owner === object && isArrayExoticObject(object) && (indexed || key === 'length')) {
    let writes = ranges.get(scope);
    if (!writes) {
      // A callback can change length, replace the reader, or do both
      // before the next physical write in this same invocation.
      scope.historyLength = key === 'length' && before?.Value instanceof NumberValue
        ? R(before.Value) : TupleBackingLength(object);
      writes = [];
      ranges.set(scope, writes);
    }
    writes.push({ key, after });
    return;
  }
  if (indexed && !before && isArrayExoticObject(object)
    && Number(key) >= TupleBackingLength(object)) return;
  send(object, key);
}

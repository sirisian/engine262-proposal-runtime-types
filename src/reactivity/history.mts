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
interface Incoming {
  count: number;
  indices?: Set<number>;
}
interface Frame {
  nodes: Map<ObjectValue, NodeImage>;
  byId: Map<number, NodeImage>;
  positions: Map<number, Map<string, number>>;
  // Counts include duplicate aliases. Only path readers also need the indices.
  parents: Map<number, Map<number, Incoming>>;
  sources: Map<number, ObjectValue>;
  inline: Map<ObjectValue, Location>;
  embedded: Map<ObjectValue, Map<string, ObjectValue[]>>;
}
function emptyFrame(): Frame {
  return { nodes: new Map(), byId: new Map(), positions: new Map(), parents: new Map(),
    sources: new Map(), inline: new Map(), embedded: new Map() };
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
      for (const [parent, edges] of frame.parents.get(id) ?? []) {
        if (parent === target) continue;
        if (visit) for (const index of edges.indices!) visit(parent, index);
        if (parent !== 1 && !prefix.has(parent)) found.add(parent);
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

// Only the owner's own version can differ in a no-op assignment.
function sameField(before: Slot | undefined, after: Slot | undefined, owner: number) {
  return same(before, after) || (before?.ref === owner && after?.ref === owner
    && same({ ...before, version: after.version }, after));
}

function sameAttributes(a: Slot, b: Slot) {
  return a.writable === b.writable && a.configurable === b.configurable
    && a.enumerable === b.enumerable && a.declared === b.declared;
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

class Journal {
  readonly agent = surroundingAgent;
  readonly realm = surroundingAgent.currentRealmRecord;
  private readonly epoch = identity();
  private readonly ids = new WeakMap<ObjectValue, { id: number, version: number }>();
  private nextId = 0;
  private scans = 0;
  private rangeSlots = 0;
  private discovered = 0;
  private reachabilityChecks = 0;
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
    for (const map of [this.frame.nodes, this.frame.inline]) for (const obj of map.keys()) unwatch(obj, this);
    for (const map of [next.nodes, next.inline]) for (const obj of map.keys()) watch(obj, this);
    this.frame = next;
  }

  private link(frame: Frame, owner: number, index: number, slot: Slot) {
    if (slot.ref === undefined || slot.ref === 1) return;
    let parents = frame.parents.get(slot.ref);
    if (!parents) {
      parents = new Map();
      frame.parents.set(slot.ref, parents);
    }
    let edge = parents.get(owner);
    if (!edge) {
      edge = { count: 0, indices: this.settings.paths ? new Set() : undefined };
      parents.set(owner, edge);
    }
    edge.count += 1;
    edge.indices?.add(index);
  }

  private unlink(owner: number, index: number, slot: Slot) {
    if (slot.ref === undefined || slot.ref === 1) return;
    const parents = this.frame.parents.get(slot.ref)!;
    const edge = parents.get(owner)!;
    edge.indices?.delete(index);
    edge.count -= 1;
    if (!edge.count) parents.delete(owner);
    if (!parents.size) this.frame.parents.delete(slot.ref);
  }

  private forgetInline(owner: ObjectValue, key?: string) {
    const fields = this.frame.embedded.get(owner);
    if (!fields) return;
    const release = (object: ObjectValue) => {
      this.frame.inline.delete(object);
      unwatch(object, this);
    };
    if (key === undefined) {
      for (const values of fields.values()) values.forEach(release);
      this.frame.embedded.delete(owner);
    } else {
      fields.get(key)?.forEach(release);
      fields.delete(key);
      if (!fields.size) this.frame.embedded.delete(owner);
    }
  }

  // Search incoming edges first. A retained pin can prove an entire
  // subtree live without inspecting any of its children. The owner is
  // still reachable because only its outgoing edges changed.
  private retire(owner: number, removed: Slot[]) {
    const { parents, byId, nodes, positions, sources } = this.frame;
    const live = new Set([1, owner]);
    const dead = new Set<number>();
    const pending = new Set<number>();
    const consider = ({ ref }: Slot) => {
      if (ref !== undefined && !live.has(ref)) pending.add(ref);
    };
    removed.forEach(consider);
    for (const target of pending) {
      if (live.has(target) || dead.has(target)) continue;
      // A successful search proves only the chain to the target. Other
      // incoming branches may belong to a disconnected cycle.
      const chain = new Map<number, number | undefined>([[target, undefined]]);
      let anchor: number | undefined;
      for (const id of chain.keys()) {
        this.reachabilityChecks += 1;
        const incoming = parents.get(id);
        if (!incoming) continue;
        if (incoming.has(owner) || incoming.has(1)) {
          anchor = id;
          break;
        }
        for (const from of incoming.keys()) {
          if (live.has(from)) {
            anchor = id;
            break;
          }
          if (!dead.has(from) && !chain.has(from)) chain.set(from, id);
        }
        if (anchor !== undefined) break;
      }
      if (anchor !== undefined) {
        while (anchor !== undefined) {
          live.add(anchor);
          anchor = chain.get(anchor);
        }
        continue;
      }
      // No entry from outside the search. Retire the whole component
      // and check its outgoing edges for further losses.
      for (const id of chain.keys()) {
        dead.add(id);
        byId.get(id)!.fields.forEach(consider);
      }
    }
    for (const id of dead) {
      const object = sources.get(id)!;
      byId.get(id)!.fields.forEach((slot, i) => this.unlink(id, i, slot));
      this.forgetInline(object);
      unwatch(object, this);
      nodes.delete(object);
      positions.delete(id);
      sources.delete(id);
      byId.delete(id);
    }
  }

  // Baselines and newly attached subgraphs share validation,
  // identity assignment and breadth-first discovery. With the live frame,
  // stop at every already-covered edge. No application code can run here.
  private writer(frame: Frame) {
    const { nodes, byId, sources, positions, inline, embedded } = frame;
    const pending: ObjectValue[] = [];
    const add = (object: ObjectValue) => {
      const known = nodes.get(object);
      if (known) return known;
      if (inline.has(object)) throw unsupported;
      const prior = this.ids.get(object);
      const id = prior?.id ?? ++this.nextId;
      const version = (prior?.version ?? -1) + 1;
      this.ids.set(object, { id, version });
      const node: NodeImage = { id, version, ...publicStore(object), fields: [] };
      nodes.set(object, node);
      byId.set(id, node);
      sources.set(id, object);
      if (frame === this.frame) watch(object, this);
      pending.push(object);
      return node;
    };
    const field = (object: ObjectValue, key: string, desc: Descriptor, at?: Location): Slot => {
      const slot: Slot = { key, present: true, ...attributes(desc, this.settings.simple) };
      const value = desc.Value!;
      if (!(value instanceof ObjectValue)) return scalar(slot, value);
      const known = nodes.get(value);
      const profile = known ?? publicStore(value);
      if (profile.inline) {
        if (inline.has(value) || known) throw unsupported;
        const origin = at ?? { owner: object, key };
        inline.set(value, origin);
        if (frame === this.frame) watch(value, this);
        let fields = embedded.get(origin.owner);
        if (!fields) {
          fields = new Map();
          embedded.set(origin.owner, fields);
        }
        const values = fields.get(origin.key) ?? [];
        values.push(value);
        fields.set(origin.key, values);
        const image: NodeImage = { ...profile, id: 0, version: 0, fields: [] };
        fill(value, image, origin);
        slot.inline = image;
      } else {
        if (at) throw unsupported;
        const child = known ?? add(value);
        slot.ref = child.id;
        slot.version = child.version;
      }
      return slot;
    };
    const fill = (object: ObjectValue, node: NodeImage, at?: Location) => {
      this.discovered += 1;
      if (node.array) {
        const length = object.properties.get('length');
        const n = TupleBackingLength(object);
        if (!length?.Value || object.properties.size !== n + 1) throw unsupported;
        node.lengthWritable = length.Writable === Value.true;
        if (this.settings.simple && !node.lengthWritable) throw unsupported;
        for (let i = 0; i < n; i += 1) {
          const key = String(i);
          const desc = object.properties.get(key);
          if (!desc) throw unsupported;
          const slot = field(object, key, desc, at);
          if (!at) slot.placement = ++this.placement;
          node.fields.push(slot);
          this.link(frame, node.id, i, slot);
        }
      } else {
        const keys = new Map<string, number>();
        if (!at) positions.set(node.id, keys);
        for (const [property, desc] of object.properties) {
          if (!(property instanceof JSStringValue)) throw unsupported;
          const key = property.stringValue();
          const slot = field(object, key, desc, at);
          const index = node.fields.length;
          if (!at) keys.set(key, index);
          node.fields.push(slot);
          this.link(frame, node.id, index, slot);
        }
      }
    };
    const finish = () => {
      for (const object of pending) fill(object, nodes.get(object)!);
      return pending;
    };
    return { add, field, finish };
  }

  private capture() {
    this.scans += 1;
    const frame = emptyFrame();
    const writer = this.writer(frame);
    writer.add(this.root!);
    writer.finish();
    return frame;
  }

  private atCut(slot: Slot): Slot {
    if (slot.ref === undefined) return slot;
    const version = this.frame.byId.get(slot.ref)!.version;
    return version === slot.version ? slot : { ...slot, version };
  }

  // Read only the committed interval. A change in width also moves the
  // suffix. Equal-width replacements and span reversals leave it untouched.
  private splice(owner: ObjectValue, node: NodeImage, physical: Identity, group: Identity, range?: Scope) {
    const { fields, id, version } = node;
    const n = fields.length;
    const size = TupleBackingLength(owner);
    const start = range?.origin.start ?? Math.min(n, size);
    const removed = range?.origin.removed ?? n - start;
    const inserted = range?.origin.inserted ?? size - start;
    if (!Number.isInteger(start) || start < 0 || start + removed > n || n + inserted - removed !== size) throw unsupported;
    const length = owner.properties.get('length');
    if (!length?.Value || (length.Writable === Value.true) !== node.lengthWritable || owner.properties.size !== size + 1) throw unsupported;
    if (!removed && !inserted) return;

    const method = range?.origin.method;
    const permutation = method === 'reverse' || method === 'sort';
    const suffix = inserted === removed ? 0 : n - start - removed;
    const before = fields.slice(start, start + removed + suffix).map((slot) => this.atCut(slot));
    this.rangeSlots += before.length;
    // Private frame changes are invisible until publication completes.
    // On validation failure the entire registration is released.
    for (const slot of before) if (slot.inline) this.forgetInline(owner, slot.key);
    node.version += 1;
    const writer = this.writer(this.frame);
    const after: Slot[] = [];
    let carry = 0;
    let moved = false;
    for (let offset = 0; offset < inserted + suffix; offset += 1) {
      const index = start + offset;
      const key = String(index);
      const desc = owner.properties.get(key);
      if (!desc) throw unsupported;
      const slot = writer.field(owner, key, desc);
      this.rangeSlots += 1;
      let from;
      if (offset >= inserted) from = offset - inserted + removed;
      else if (method === 'reverse') from = removed - 1 - offset;
      else if (method === 'sort') from = range!.order?.[offset];
      if (permutation && from === undefined) throw unsupported;
      if (from !== undefined) {
        const prior = before[from];
        if (!prior) throw unsupported;
        // Movement preserves occurrence and stored contents. Attributes
        // belong to the destination. Include a surviving suffix through
        // the last changed descriptor so replay and inverse both work.
        const expected = { ...prior, key, writable: slot.writable, configurable: slot.configurable,
          enumerable: slot.enumerable, declared: slot.declared };
        if (prior.ref === id) expected.version = node.version;
        slot.placement = prior.placement;
        if (!same(expected, slot)) throw unsupported;
        if (offset >= inserted && !sameAttributes(prior, slot)) carry = offset - inserted + 1;
        if (from !== offset) moved = true;
      } else {
        slot.placement = ++this.placement;
      }
      after.push(slot);
    }

    if (permutation && !moved) {
      node.version = version;
      return;
    }
    this.ids.set(owner, { id, version: node.version });
    const definitions = writer.finish().map((object) => snapshot(this.frame.nodes.get(object)!));
    before.forEach((slot, i) => this.unlink(id, start + i, slot));
    fields.length = size;
    after.forEach((slot, i) => {
      fields[start + i] = slot;
      this.link(this.frame, id, start + i, slot);
    });
    before.length = removed + carry;
    after.length = inserted + carry;
    if (!permutation && removed) this.retire(id, before);
    this.append(group, { kind: 'SpliceOperation', owner: id, version, nextVersion: node.version,
      physical, definitions, start, removed: before, inserted: after });
  }

  // Use the committed descriptor, including for the earlier writes of
  // an expanded prefix. A nested inline edit replaces its containing slot.
  private point(owner: ObjectValue, node: NodeImage, key: string, physical: Identity, group: Identity, copied: boolean, prefix?: Write) {
    const { fields, id, version } = node;
    const keys = this.frame.positions.get(id);
    const position = node.array ? Number(key) : keys!.get(key) ?? fields.length;
    const previous = fields[position];
    const desc = prefix ? prefix.after : owner.properties.get(key);
    if (node.array && (!previous || previous.key !== key || !desc)) throw unsupported;
    const before = previous && this.atCut(previous);
    if (before?.inline) this.forgetInline(owner, key);
    let after: Slot | undefined;
    let writer;
    node.version += 1;
    if (desc) {
      if (desc.Value instanceof ObjectValue) {
        writer = this.writer(this.frame);
        after = writer.field(owner, key, desc);
      } else {
        // Scalar stores need neither graph discovery nor incoming updates.
        after = scalar({ key, present: true, ...attributes(desc, this.settings.simple) }, desc.Value!);
      }
      if (node.array) after.placement = before!.placement;
    }
    if (sameField(before, after, id)) {
      // An equal inline copy can have a different live backing.
      node.version = version;
      return;
    }
    this.ids.set(owner, { id, version: node.version });
    const definitions = writer?.finish().map((object) => snapshot(this.frame.nodes.get(object)!)) ?? [];
    if (before?.ref !== undefined) this.unlink(id, position, before);
    if (after) {
      if (copied && node.array) after.placement = ++this.placement;
      fields[position] = after;
      if (!before) keys!.set(key, position);
      this.link(this.frame, id, position, after);
    } else {
      keys!.delete(key);
      fields.splice(position, 1);
      for (let i = position; i < fields.length; i += 1) {
        const slot = fields[i];
        keys!.set(slot.key, i);
        if (this.settings.paths && slot.ref !== undefined && slot.ref !== 1) {
          const indices = this.frame.parents.get(slot.ref)!.get(id)!.indices!;
          indices.delete(i + 1);
          indices.add(i);
        }
      }
    }
    if (before?.ref !== undefined && before.ref !== after?.ref) this.retire(id, [before]);
    this.append(group, { kind: after ? 'SetOperation' : 'UnsetOperation', key, isNew: !before, position,
      owner: id, version, nextVersion: node.version, physical, definitions,
      before: before ?? { present: false }, after: after ?? { present: false } });
  }

  publish(object: ObjectValue, key: string, physical: Identity, group: Identity, range?: Scope, copied = false, prefix?: Write) {
    if (!this.root) return;
    if (surroundingAgent !== this.agent || sharedDomain()) return this.gap('authority');
    try {
      const location = this.frame.inline.get(object);
      const owner = location?.owner ?? object;
      const node = this.frame.nodes.get(owner)!;
      if (location) this.point(owner, node, location.key, physical, group, false);
      else if (node.array && (range || key === 'length')) this.splice(owner, node, physical, group, range);
      else this.point(owner, node, key, physical, group, copied, prefix);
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

  private append(group: Identity, change: RecordData & { owner: number }) {
    // Include the envelope and each decimal index as soon as the suffix
    // exists. An observer can check its baseline before the group exits.
    const ordinal = this.edits.length;
    if (!ordinal) this.pending = charge(this.groupRecord(group));
    this.pending += entryCost(String(ordinal)) + charge({ ...change, ordinal }) + entryCost('paths');
    const remaining = this.settings.maxBytes - this.bytes - this.pending;
    if (remaining < 0) return this.gap('overflow');
    // Changing outgoing edges cannot change any simple path to the
    // owner. A path through a new or retired child would repeat it.
    const found = this.settings.paths ? paths(this.frame, change.owner, remaining) : undefined;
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
      inline: this.frame.inline.size, scans: this.scans, rangeSlots: this.rangeSlots, discovered: this.discovered,
      reachabilityChecks: this.reachabilityChecks, active: !!this.root, revision: this.revision };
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
    && (method !== 'sort' || order?.length === removed)) {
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

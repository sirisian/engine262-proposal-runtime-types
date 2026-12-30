import { Placements } from './placements.mts';
import { Fact, Reader, publish } from './graph.mts';
import { begin, end, external, inputsOf, read, session, sharedDomain } from './collector.mts';
import { supportsOrderedRead, TupleBackingLength, Call, EnsureCompletion, skipDebugger, surroundingAgent, Value, type ObjectValue, type Descriptor } from '#self';

// #sec-reactive-cursors. No journal, value copies or dense position table.
// The delta suffix only transports coordinates. Missing a suffix requires
// a fresh baseline, never a reconstruction from equal values.
export type Delta =
  | { kind: 'splice', at: number, removed: number, inserted: number }
  | { kind: 'replace' | 'reverse', at: number, count: number }
  | { kind: 'order', at?: number, order: readonly number[] };
export interface Version {
  source: object;
  epoch: object;
  revision: bigint;
  count: number;
}
export interface Page<T> extends Version {
  start: number;
  rows: T[];
  placements: bigint[];
}
type Change = { revision: bigint, delta: Delta };
interface Epoch {
  identity: object;
  placements: Placements;
  revision: bigint;
  suffix: Change[];
}

function extent(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid backing range');
  return value;
}

// The identity of an escaped mapping can outlive a cursor epoch. Keep only
// reached occurrences, independent of the cursor's replay suffix. An array
// must not own the projections, their callbacks or the projected objects.
let nextOccurrence = 0n;
export class Occurrence extends Fact {
  readonly path = 's' + nextOccurrence++;
}

class Occurrences {
  readonly slots = new Map<number, WeakRef<Occurrence>>();
  revision = 0n;
  private last = -1;
  // A long-lived source can be read through many short-lived plans. A dead
  // slot must be reclaimable even if no further structural edit occurs.
  private readonly cleanup = new FinalizationRegistry<number>((index) => {
    if (!this.slots.get(index)?.deref()) this.slots.delete(index);
  });

  at(index: number) {
    let item = this.slots.get(index)?.deref();
    if (!item) {
      this.last = Math.max(this.last, index);
      item = new Occurrence();
      this.slots.set(index, new WeakRef(item));
      this.cleanup.register(item, index, item);
    }
    return item;
  }

  clear() {
    for (const ref of this.slots.values()) {
      const item = ref.deref();
      if (item) publish(item);
    }
    this.slots.clear();
  }

  commit(delta: Delta) {
    this.revision += 1n;
    const { at = 0 } = delta;
    // Scalar replacements are published at their actual stores. Edits
    // beyond all reached positions (in particular pushes) require no scan.
    if (delta.kind === 'replace' || at > this.last) return;
    const moved: [number, WeakRef<Occurrence>][] = [];
    const inverse = new Map<number, number>();
    if (delta.kind === 'order') {
      delta.order.forEach((origin, i) => {
        if (this.slots.has(at + origin)) inverse.set(origin, i);
      });
    }
    for (const [index, ref] of this.slots) {
      const item = ref.deref();
      if (!item) {
        this.slots.delete(index);
        continue;
      }
      if (index < at) continue;
      let dest = index;
      if (delta.kind === 'splice') {
        if (index < at + delta.removed) {
          this.slots.delete(index);
          this.cleanup.unregister(item);
          publish(item);
          continue;
        }
        dest += delta.inserted - delta.removed;
      } else if (delta.kind === 'order') {
        if (index < at + delta.order.length) dest = at + inverse.get(index - at)!;
      } else if (index < at + delta.count) dest = at + delta.count - 1 - (index - at);
      if (dest !== index) {
        this.last = Math.max(this.last, dest);
        this.slots.delete(index);
        this.cleanup.unregister(item);
        this.cleanup.register(item, dest, item);
        moved.push([dest, ref]);
      }
    }
    for (const [index, ref] of moved) this.slots.set(index, ref);
  }
}

// The adapter guarantees stable data positions and reports commits
// synchronously. The logical ten-million-row host uses this same protocol.
export class OrderedSource<T> {
  private state?: Epoch;
  private occurrences?: Occurrences;
  private users = 0;
  private reads = 0;
  private tokens = 0;
  private opens = 0;
  private closes = 0;
  private peak = 0;
  private readonly size: () => number;
  private readonly load: (index: number) => T;
  private readonly covered: () => boolean;
  private readonly flush: () => void;

  constructor(size: () => number, load: (index: number) => T,
    covered = () => true, flush = () => {}) {
    this.size = size;
    this.load = load;
    this.covered = covered;
    this.flush = flush;
  }

  // Compare invocation baselines without flushing an in-progress edit.
  get revision() {
    return this.state?.revision ?? this.occurrences?.revision;
  }

  get epoch() {
    return this.state?.identity ?? this.occurrences;
  }

  get active() {
    return this.users !== 0 || !!this.occurrences?.slots.size;
  }

  occurrence(index: number) {
    this.flush();
    const state = this.state;
    if (!state || index >= state.placements.size) return undefined;
    this.tokens += 1;
    this.occurrences ??= new Occurrences();
    return this.occurrences.at(index);
  }

  // A range of writes may include equal stores between changed elements.
  // Only a change to this very placement invalidates its mapped value.
  replaceOccurrence(index: number) {
    const item = this.occurrences?.slots.get(index)?.deref();
    if (item) publish(item);
  }

  visit() {
    this.flush();
    this.reads += 1;
  }

  stats() {
    const runs = this.state?.placements.fragments ?? 0;
    const suffix = this.state?.suffix ?? [];
    const indices = suffix.reduce((n, c) => n + (c.delta.kind === 'order' ? c.delta.order.length : 0), 0);
    // Logical payload accounting in 64-bit words. Excludes object headers,
    // collector and allocator costs, which require production measurements.
    const bytes = this.state ? 8 * (4 + runs * 3 + this.users * 2 + suffix.length * 5 + indices) : 0;
    return { occurrences: this.occurrences?.slots.size ?? 0, runs, peak: this.peak, reads: this.reads, tokens: this.tokens, edges: this.users,
      opens: this.opens, closes: this.closes, retained: suffix.length, bytes };
  }

  gap() {
    this.occurrences?.clear();
    this.occurrences = undefined;
    this.closeEpoch();
  }

  private closeEpoch() {
    if (this.state) {
      this.state.suffix.length = 0;
      this.state.placements = new Placements(0);
      this.state = undefined;
      this.users = 0;
    }
  }

  commit(delta: Delta) {
    const state = this.state;
    if (!state) {
      this.occurrences?.commit(delta);
      return;
    }
    const p = state.placements;
    if (delta.kind === 'splice') {
      if (extent(delta.at) > p.size || extent(delta.removed) > p.size - delta.at
          || extent(delta.inserted) !== this.size() - p.size + delta.removed) return this.gap();
      p.splice(delta.at, delta.removed, delta.inserted);
    } else if (delta.kind === 'order') {
      // Origins are relative to the sorted window. An adapter that
      // supplies no offset still promises a whole-source permutation.
      const at = extent(delta.at ?? 0);
      const count = delta.order.length;
      if (at > p.size || count > p.size - at || (delta.at === undefined && count !== p.size)
          || new Set(delta.order).size !== count || delta.order.some((k) => extent(k) >= count)) return this.gap();
      p.reorder(at, delta.order);
    } else {
      if (extent(delta.at) > p.size || extent(delta.count) > p.size - delta.at) return this.gap();
      if (delta.kind === 'reverse') p.reverse(delta.at, delta.count);
    }
    this.occurrences?.commit(delta);
    state.revision += 1n;
    this.peak = Math.max(this.peak, p.fragments);
    // Bound pending metadata even for a global permutation.
    if (delta.kind === 'order' && delta.order.length > 1024) state.suffix.length = 0;
    else {
      state.suffix.push({ revision: state.revision, delta });
      if (state.suffix.length > 64) state.suffix.shift();
    }
  }

  open() {
    this.flush();
    if (!this.covered()) throw new TypeError('Unsupported ordered source');
    const count = extent(this.size());
    if (this.state?.placements.size !== count) {
      if (this.state) this.gap();
      this.state = { identity: {}, placements: new Placements(count), revision: 0n, suffix: [] };
      this.peak = Math.max(this.peak, this.state.placements.fragments);
    }
    const state = this.state;
    this.users += 1;
    this.opens += 1;
    let active = true;
    let receipt = state.revision;
    const live = () => {
      this.flush();
      return active && this.state === state && this.covered() && state.placements.size === this.size();
    };
    const current = (v: Version) => live() && v.source === this && v.epoch === state.identity
      && v.revision === state.revision && v.count === state.placements.size;
    const version = (): Version => {
      if (!live()) throw new TypeError('Closed cursor or lost coverage');
      return { source: this, epoch: state.identity, revision: state.revision, count: state.placements.size };
    };
    return {
      version, current,
      advance: () => {
        if (!live()) return 'gap' as const;
        const pending = state.suffix.filter((entry) => entry.revision > receipt);
        if (BigInt(pending.length) !== state.revision - receipt) return 'gap' as const;
        receipt = state.revision;
        return pending.map((entry) => entry.delta);
      },
      read: (start: number, width: number): Page<T> => {
        const v = version();
        const at = Math.min(v.count, extent(start));
        const length = Math.min(v.count - at, extent(width));
        const placements = state.placements.extract(at, length);
        this.tokens += length;
        const rows: T[] = [];
        for (let i = 0; i < length; i += 1) {
          this.reads += 1;
          rows.push(this.load(at + i));
          if (!current(v)) throw new TypeError('Invalidated during extraction');
        }
        receipt = v.revision;
        return { ...v, start: at, rows, placements };
      },
      close: () => {
        if (!active) return;
        active = false;
        this.closes += 1;
        if (this.state !== state) return;
        this.users -= 1;
        if (!this.users) this.closeEpoch();
      },
    };
  }
}

// ArrayCreate registers one count. Maintain it on shape transitions only.
// A known dense source never needs a key enumeration or a probing Get.
const slots = new WeakMap<ObjectValue, number>();
const coverage = Symbol('ordered coverage');
const blocked = new WeakSet<ObjectValue>();
export function registerArray(owner: ObjectValue) {
  slots.set(owner, 0);
}
export function dataSlot(owner: ObjectValue, index: number, before?: Descriptor, after?: Descriptor, retiring = false) {
  const size = slots.get(owner);
  if (size === undefined) return;
  const delta = Number(after?.Value !== undefined) - Number(before?.Value !== undefined);
  if (!delta) return;
  const length = TupleBackingLength(owner);
  slots.set(owner, size + delta);
  if (!retiring && index < length && (size === length || size + delta === length)) {
    if (size + delta === length) blocked.delete(owner);
    const fact = inputsOf(owner)?.value?.get(coverage);
    if (fact) publish(fact);
  }
}
function dense(owner: ObjectValue) {
  return supportsOrderedRead(owner)
    && !sharedDomain() && slots.get(owner) === TupleBackingLength(owner);
}

type ArraySource = OrderedSource<Value>;
const sources = new WeakMap<ObjectValue, ArraySource>();
const leases = new WeakMap<ObjectValue, Fact>();
const pending = new WeakMap<ObjectValue, object>();
function arraySource(owner: ObjectValue) {
  let source = sources.get(owner);
  if (!source) {
    source = new OrderedSource(() => TupleBackingLength(owner), (index) => owner.properties.get(String(index))!.Value!,
      () => dense(owner), () => {
        if (pending.has(owner)) gap(owner);
      });
    sources.set(owner, source);
  }
  return source;
}

export function watchSource(owner: ObjectValue) {
  read(owner, coverage);
  if (!dense(owner)) {
    if (external(owner)) blocked.add(owner);
    return false;
  }
  if (external(owner)) {
    let fact = leases.get(owner);
    if (!fact) {
      const cursor = arraySource(owner).open();
      fact = new Fact(() => {
        cursor.close();
        if (leases.get(owner) === fact) leases.delete(owner);
      });
      leases.set(owner, fact);
    }
    session().graph.read(fact);
  }
  return true;
}

export function openArrayCursor(owner: ObjectValue) {
  return arraySource(owner).open();
}

// A language read needs Get and the usual copy semantics, but no
// materialized placement ID. Count only the row actually reached.
export function readPosition(owner: ObjectValue, index: number) {
  read(owner, index, 'placement');
  if (external(owner)) activeSource(owner)?.visit();
}

export function cursorStats(owner: ObjectValue) {
  return arraySource(owner).stats();
}

export function activeSource(owner: ObjectValue) {
  const source = sources.get(owner);
  return source?.active ? source : undefined;
}

export function gap(owner: ObjectValue) {
  pending.delete(owner);
  sources.get(owner)?.gap();
  const lease = leases.get(owner);
  if (lease) {
    leases.delete(owner);
    publish(lease);
  }
}

export function pendingEdit(owner: ObjectValue, edit: object) {
  const other = pending.get(owner);
  if (other && other !== edit) gap(owner);
  pending.set(owner, edit);
}
export function finishEdit(owner: ObjectValue, edit: object) {
  if (pending.get(owner) !== edit) return false;
  pending.delete(owner);
  return true;
}

// A length increase on an ordinary array can introduce a hole anywhere
// outside the current page. Invalidate coverage without enumerating it.
export function coverageLength(owner: ObjectValue, size: number) {
  const count = slots.get(owner);
  if (count !== undefined && (count !== size || blocked.delete(owner))) {
    const fact = inputsOf(owner)?.value?.get(coverage);
    if (fact) publish(fact);
    if (count !== size) gap(owner);
  }
}

// A host projection uses the same collector as a selection. Its receipt
// becomes invalid on the first relevant store, including an ABA edit.
export function prepareDisplay(project: Value, row: Value) {
  const reader = new Reader();
  const agent = surroundingAgent;
  const saved = begin(reader);
  let active = true;
  const receipt = {
    current: () => active && !reader.stale && surroundingAgent === agent && !sharedDomain(),
    release() {
      if (!active) return;
      active = false;
      reader.detach();
    },
  };
  try {
    const result = EnsureCompletion(skipDebugger(Call(project, Value.undefined, [row])));
    if (result.Type !== 'normal' || 'PromiseState' in result.Value) {
      throw new TypeError('Failed display projection');
    }
    return { ...receipt, value: result.Value };
  } catch (error) {
    receipt.release();
    throw error;
  } finally {
    end(reader, saved);
  }
}

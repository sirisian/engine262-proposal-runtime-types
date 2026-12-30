import { sort } from '../host-defined/sort.mts';
import { SameType } from '../type-system/relations.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { begin, end, refused, session } from './collector.mts';
import { interrupted, Reader, type Fact } from './graph.mts';
import { cycle } from './memo.mts';
import {
  BigIntValue, BooleanValue, Call, EnsureCompletion, CanonicalizeKeyedCollectionKey, CopyValueClassInstance, F, IsCallable, JSStringValue,
  LookupClassOperator, NumberValue, ObjectValue, OrderedComparison, Q, R, SameStoredInput, SameValueZero, Throw,
  TypedNumberValue, TypedStringValue, Value, type GCMarker, type PlainEvaluator, type ThrowCompletion, type ValueEvaluator,
} from '#self';

// #sec-reactive-queries. Paths are internal coordinates, never stringified
// application keys. A product records both partners and a sum its branch.
export interface Row {
  path: string;
  origins: readonly Fact[];
  value: Value;
}
export type Rows = readonly Row[];
export type Project = () => PlainEvaluator<Rows>;
export type Operator = 'map' | 'filter' | 'distinctBy' | 'indexBy' | 'sortBy' | 'lookupBy' | 'concat' | 'prepend';
export function badQuery() {
  return Throw.TypeError('$1', Value('Invalid live query, callback result or key domain'));
}

function* invoke(fn: Value, args: Value[]): ValueEvaluator {
  const result = Q(yield* Call(fn, Value.undefined, args));
  if (result instanceof ObjectValue && 'PromiseState' in result) return refused();
  return result;
}

// Projection and key callbacks have separate input sets per occurrence.
// A move carries the cached callback result along with its placement.
class Cell extends Reader {
  input?: Value;
  output?: Value;

  constructor(private readonly forget?: () => void) {
    super(() => {
      // Only an observable identity needs to survive a gap between readers.
      if (this.output?.type !== 'Object' && this.output?.type !== 'Symbol') this.discard();
    });
  }

  private discard() {
    if (!this.forget) return;
    this.forget();
    this.detach();
    this.input = this.output = undefined;
  }

  override invalidate() {
    super.invalidate();
    if (!this.forget) return;
    // A live point and a snapshot can have different query readers of
    // this placement. Keep their common failure boundary until both leave.
    if (!this.readers.size) this.discard();
    else {
      this.detach();
      this.input = this.output = undefined;
    }
  }

  mark(m: GCMarker) {
    m(this.input);
    m(this.output);
    this.inputs.forEach((_, input) => m(input));
  }

  * apply(fn: Value, input: Value, origins?: readonly Fact[]): ValueEvaluator {
    session().graph.read(this);
    if (this.index >= 0 && !this.output) return cycle();
    if (!this.stale && this.input && this.output && SameStoredInput(input, this.input)) return this.output;
    const saved = begin(this);
    this.input = input;
    this.output = undefined;
    try {
      origins?.forEach((origin) => session().graph.read(origin));
      const arg = Q(yield* CopyValueClassInstance(input));
      const result = Q(yield* invoke(fn, [arg]));
      this.output = Q(yield* CopyValueClassInstance(result));
    } finally {
      if (end(this, saved)) this.output = undefined;
      if (!this.output && this.forget) interrupted(this);
    }
    return this.output ?? cycle();
  }
}

// A projection is owned by its plan. Ranges over that plan share cells,
// whereas mapping a concatenation sees the segment-qualified paths.
export class Projection {
  readonly cells = new Map<string, Cell>();
  evaluations = 0;

  constructor(readonly input: Value, private readonly fn: Value) {}

  mark(m: GCMarker) {
    this.cells.forEach(m);
  }

  * apply(row: Row): PlainEvaluator<Row> {
    const { path, value, origins } = row;
    let cell = this.cells.get(path);
    if (!cell) {
      cell = new Cell(() => {
        if (this.cells.get(path) === cell) this.cells.delete(path);
      });
      this.cells.set(path, cell);
    }
    if (cell.stale || !cell.input || !SameStoredInput(value, cell.input) || !cell.output) this.evaluations += 1;
    const result = Q(yield* cell.apply(this.fn, value, origins));
    return { path, value: result, origins };
  }
}

// Keep the same key domain as Map. Bucket by cheap primitive payload,
// then confirm with the interpreter, including for structural value keys.
export class KeyIndex {
  private readonly buckets = new Map<unknown, { key: Value, row: Row }[]>();

  find(key: Value, insert?: Row) {
    const k = CanonicalizeKeyedCollectionKey(key);
    let bucket: unknown = k.type;
    if (k instanceof JSStringValue) bucket = k.stringValue();
    else if (k instanceof NumberValue) bucket = R(k);
    else if (k instanceof TypedNumberValue) {
      // A wide typed integer may use a small Number or a BigInt payload.
      bucket = typeof k.value === 'number' && Number.isSafeInteger(k.value) ? BigInt(k.value) : k.value;
    } else if (k instanceof BigIntValue) bucket = k.bigintValue(); // eslint-disable-line @engine262/mathematical-value -- exact lookup bucket
    const list = this.buckets.get(bucket);
    const hit = list?.find((entry) => SameValueZero(entry.key, k));
    if (hit || !insert) return hit?.row;
    const pair = { key: k, row: insert };
    if (list) list.push(pair);
    else this.buckets.set(bucket, [pair]);
    return undefined;
  }
}

function domain(k: Value): unknown {
  if (k instanceof TypedNumberValue) return k.TypeRecord;
  if (k instanceof TypedStringValue && (k.TypeRecord as { EnumMembers?: unknown }).EnumMembers) return k.TypeRecord;
  if (k instanceof JSStringValue || k instanceof NumberValue || k instanceof BooleanValue || k instanceof BigIntValue) return k.type;
  if (k instanceof ObjectValue) return LookupClassOperator(k, '<');
  return undefined;
}

function* ordered(keys: Value[], rows: Rows, compare?: Value): PlainEvaluator<Rows> {
  if (!compare && keys.length) {
    const first = domain(keys[0]);
    if (!first) return badQuery();
    for (const k of keys) {
      const other = domain(k);
      if (first !== other && !(keys[0] instanceof TypedNumberValue && k instanceof TypedNumberValue
        && SameType(first as TypeRecord, other as TypeRecord))) return badQuery();
    }
  }
  const order: Value[] = rows.map((_, i) => F(i));
  Q(yield* sort(order, function* compareKeys(a, b): PlainEvaluator<number> {
    const left = keys[R(a as NumberValue)];
    const right = keys[R(b as NumberValue)];
    if (compare) {
      const v = Q(yield* invoke(compare, [left, right]));
      if (!(v instanceof NumberValue || v instanceof TypedNumberValue)) return badQuery();
      const n = v instanceof TypedNumberValue ? v.value : R(v);
      if (typeof n === 'number' && Number.isNaN(n)) return badQuery();
      return n < 0 ? -1 : n > 0 ? 1 : 0;
    }
    const result = Q(yield* OrderedComparison(left, right));
    if (result !== undefined) return result;
    if (left instanceof JSStringValue && right instanceof JSStringValue) {
      const x = left.stringValue();
      const y = right.stringValue();
      return x < y ? -1 : x > y ? 1 : 0;
    }
    if (left instanceof NumberValue && right instanceof NumberValue) {
      const x = R(left);
      const y = R(right);
      if (Object.is(x, y)) return 0;
      if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) ? 1 : -1;
      if (x === y) return Object.is(x, -0) ? -1 : 1;
      return x < y ? -1 : 1;
    }
    return badQuery();
  }));
  return order.map((index) => rows[R(index as NumberValue)]);
}

export function sameRow(a: Row, b: Row) {
  return a.path === b.path && SameStoredInput(a.value, b.value);
}

interface Result {
  rows: Rows;
  index?: KeyIndex;
}

export class Query extends Reader {
  private cells = new Map<string, Cell>();
  private result?: Result;
  private active = false;
  private failure?: ThrowCompletion;
  private evaluations = 0;

  constructor(private readonly source: Project, private readonly op: Exclude<Operator, 'concat' | 'prepend' | 'map'> | 'range',
    private readonly fn?: Value, private readonly order?: Value, private readonly right?: Query) {
    super(() => {
      this.detach();
      for (const cell of this.cells.values()) cell.detach();
      this.cells.clear();
      this.result = undefined;
      this.failure = undefined;
      this.stale = true;
    });
  }

  // Follow forward dependencies only. A reverse edge cannot keep a reader alive.
  mark(m: GCMarker) {
    m(this.fn);
    m(this.order);
    m(this.failure?.Value);
    this.inputs.forEach((_, input) => m(input));
    this.result?.rows.forEach((row) => m(row.value));
  }

  get unique() {
    return this.op === 'indexBy';
  }

  override validation() {
    const before = this.result?.rows;
    if (!before || this.failure) return undefined;
    const query = this;
    const version = this.failureVersion;
    return function* validate() {
      if (query.failureVersion !== version || query.active) return false;
      const outcome = EnsureCompletion(yield* query.pull());
      if (outcome.Type === 'throw' || query.failureVersion !== version) return false;
      const { rows } = outcome.Value;
      return rows.length === before.length && before.every((row, i) => sameRow(row, rows[i]));
    };
  }

  stats() {
    return { cells: this.cells.size, readers: this.readers.size, evaluations: this.evaluations,
      rows: this.result?.rows.length ?? 0, indexed: !!this.result?.index };
  }

  * pull(): PlainEvaluator<Result> {
    session().graph.read(this);
    if (this.active) return cycle();
    if (!this.stale && this.failure) return this.failure;
    if (!this.stale && this.result) return this.result;
    this.active = true;
    const saved = begin(this);
    const next = new Map<string, Cell>();
    this.failure = undefined;
    try {
      const candidate = EnsureCompletion(yield* this.evaluate(next));
      if (candidate.Type === 'throw') {
        this.failure = candidate;
        return candidate;
      }
      this.result = candidate.Value;
    } finally {
      for (const [key, cell] of this.cells) if (!next.has(key)) cell.detach();
      this.cells = next;
      const cyclic = end(this, saved);
      if (!this.failure && cyclic) this.failure = cycle();
      if (this.failure) {
        this.result = undefined;
        interrupted(this);
      }
      this.active = false;
    }
    return this.failure ?? this.result!;
  }

  private * evaluate(next: Map<string, Cell>): PlainEvaluator<Result> {
    const rows: Row[] = [];
    const input = Q(yield* this.source());
    if (this.op === 'range') return { rows: input };
    let compare;
    if (this.op === 'sortBy' && this.order) {
      compare = this.order;
      if (compare !== Value.null) compare = Q(yield* invoke(this.order, []));
      if (compare === Value.null) return { rows: input };
      if (!IsCallable(compare)) return badQuery();
    }
    const keys: Value[] = [];
    const index = this.op === 'indexBy' || this.op === 'distinctBy' ? new KeyIndex() : undefined;
    let matches: KeyIndex | undefined;
    if (this.right) matches = Q(yield* this.right.pull()).index!;
    for (const row of input) {
      let key = row.value;
      if (this.fn) {
        const cell = this.cells.get(row.path) ?? new Cell();
        if (cell.stale || !cell.input || !SameStoredInput(row.value, cell.input) || !cell.output) this.evaluations += 1;
        next.set(row.path, cell);
        key = Q(yield* cell.apply(this.fn, row.value));
      }
      if (this.op === 'filter') {
        if (!(key instanceof BooleanValue)) return badQuery();
        if (key === Value.true || key.booleanValue()) rows.push(row);
      } else if (this.op === 'sortBy') keys.push(key);
      else if (this.op === 'lookupBy') {
        const hit = matches!.find(key);
        if (hit) rows.push({ path: `j${row.path.length}:${row.path}${hit.path}`, value: hit.value, origins: [...row.origins, ...hit.origins] });
      } else if (index) {
        const existing = index.find(key, row);
        if (existing && this.op === 'indexBy') return Throw.TypeError('$1', Value('Duplicate live lookup key'));
        if (!existing) rows.push(row);
      }
    }
    if (this.op === 'sortBy') return { rows: Q(yield* ordered(keys, input, compare)) };
    return { rows, index };
  }
}

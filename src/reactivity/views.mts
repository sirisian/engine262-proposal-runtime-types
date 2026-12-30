import { joinTypes } from '../type-system/logical-types.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { publishedReturnTypeOfFunction, SignatureTypeOf } from '../type-system/runtime.mts';
import { ArrayViewBackingOf, StampTypedArray } from '../abstract-ops/array-view.mts';
import { HasTypedArrayBacking, isArrayExoticObject, type ArrayBacking } from '../abstract-ops/array-objects.mts';
import { Projection, Query, badQuery, sameRow, type Operator, type Row, type Rows } from './queries.mts';
import { viewIndices, allowRead, begin, collecting, end, read, refused, sharedDomain } from './collector.mts';
import { Reader } from './graph.mts';
import { activeSource, readPosition, watchSource } from './cursor.mts';
import {
  EnsureCompletion, skipDebugger, TupleBackingLength, Call, CopyValueClassInstance, CreateArrayFromList, CreateBuiltinFunction, CreateIteratorFromClosure,
  CreateIteratorResultObject, DefinePropertyOrThrow, Descriptor, F, GeneratorYield, Get, INDEX_TYPE,
  IsCallable, NumberValue, ObjectValue, OrdinaryObjectCreate, Q, R, Throw, TypedNumberValue, Value, X,
  surroundingAgent, wellKnownSymbols, type NativeSteps, type PlainCompletion, type PlainEvaluator,
  type PropertyKeyValue, type ValueEvaluator, type YieldEvaluator, type Realm,
} from '#self';

// #sec-reactive-cursors. A view is only a plan. No cursor or row is
// retained until a reader asks for a position, count or iteration step.
interface Range {
  offset: Value;
  width: bigint;
}
interface Plan {
  source: ObjectValue;
  query?: Query;
  segments?: Value[];
  projection?: Projection;
  sequence?: Query;
  count?: Query;
  typed?: boolean;
  element?: TypeRecord;
  captures?: Value[];
  ranges: Range[];
  realm: Realm;
  index: ObjectValue;
}
interface Selection {
  source: ObjectValue;
  rows?: Rows;
  parts?: Selection[];
  mapped?: { projection: Projection, input: Selection };
  start: bigint;
  count: bigint;
  limit: bigint;
}
const plans = new WeakMap<Value, Plan>();
const max = (1n << 64n) - 1n;

function invalid() {
  return Throw.TypeError('$1', Value('Invalid live view argument or receiver'));
}
function bounds() {
  return Throw.RangeError('$1', Value('Live view index is outside its range'));
}

// Convert neither a wide integer nor the sum of two exact offsets to Number.
// Reduce against the physical extent first. An unsafe Number has already
// lost enough information that it cannot designate an exact position.
function exact(value: Value, relative = false): PlainCompletion<bigint> {
  const n = value instanceof TypedNumberValue ? value.value : value instanceof NumberValue ? R(value) : undefined;
  if (n === undefined || (typeof n === 'number' && !Number.isSafeInteger(n))) return invalid();
  const k = BigInt(n);
  if (k > max || k < (relative ? -max : 0n)) return bounds();
  return k;
}

function* offset(value: Value): PlainEvaluator<bigint> {
  if (!IsCallable(value)) return exact(value);
  // A direct pull outside a consumer still enforces selector purity. Do
  // not retain a subscription to that one-off request.
  const reader = collecting() ? undefined : new Reader();
  const saved = reader && begin(reader);
  try {
    const result = Q(yield* Call(value, Value.undefined));
    return exact(result);
  } finally {
    if (reader && saved) {
      end(reader, saved);
      reader.detach();
    }
  }
}

// Counts of repeated sources can exceed the largest physical Array. Resolve
// the plan DAG once per demand. No extraction or allocation per logical row.
function* select(receiver: Value, seen = new Map<Plan, Selection>()): PlainEvaluator<Selection> {
  const plan = plans.get(receiver);
  if (!plan || plan.realm !== surroundingAgent.currentRealmRecord || sharedDomain()) return invalid();
  const cached = seen.get(plan);
  if (cached) return cached;
  const { source } = plan;
  let start = 0n;
  let limit = max;
  for (const range of plan.ranges) {
    const requested = Q(yield* offset(range.offset));
    const skip = requested > limit ? limit : requested;
    start += skip;
    limit = limit - skip < range.width ? limit - skip : range.width;
  }
  let rows: Rows | undefined;
  let parts: Selection[] | undefined;
  let size = 0n;
  let mapped;
  if (plan.projection) {
    const input = Q(yield* select(plan.projection.input, seen));
    observeCount(input);
    size = input.count;
    mapped = { projection: plan.projection, input };
  } else if (plan.segments) {
    parts = [];
    const bound = plan.typed ? max : BigInt(Number.MAX_SAFE_INTEGER);
    for (const segment of plan.segments) {
      const page = Q(yield* select(segment, seen));
      observeCount(page);
      if (page.count > bound - size) return bounds();
      size += page.count;
      parts.push(page);
    }
  } else if (plan.query) {
    rows = Q(yield* pull(plan.query)).rows;
    size = BigInt(rows.length);
  } else {
    if (!watchSource(source)) return refused();
    size = BigInt(TupleBackingLength(source));
    if (start > 0xFFFFFFFFn) start = 0xFFFFFFFFn;
  }
  const remaining = size > start ? size - start : 0n;
  const page = { source, rows, parts, mapped, start, limit, count: limit < remaining ? limit : remaining };
  seen.set(plan, page);
  return page;
}

function observeCount({ source, rows, parts, mapped, start, count, limit }: Selection) {
  if (mapped || parts || rows || limit === 0n) return;
  if (!count) read(source, Number(start), 'bounds');
  else if (count === limit) read(source, Number(start + count - 1n), 'bounds');
  else read(source, 'length');
}

function reaches(page: Selection, position: bigint) {
  if (position < 0n || position >= page.limit) return false;
  if (!page.mapped && !page.rows && !page.parts && position <= 0xFFFFFFFFn) read(page.source, Number(page.start + position), 'bounds');
  return position < page.count;
}

// Descend in exact coordinates. A segment qualifies its *output*. A
// projection inside a repeated segment therefore sees the original path.
function* rowAt(page: Selection, index: bigint): PlainEvaluator<Row> {
  let at = page.start + index;
  if (page.mapped) {
    const input = Q(yield* rowAt(page.mapped.input, at));
    return yield* page.mapped.projection.apply(input);
  }
  if (page.parts) {
    for (const [i, part] of page.parts.entries()) {
      if (at < part.count) {
        const row = Q(yield* rowAt(part, at));
        return { ...row, path: `c${i}:${row.path}` };
      }
      at -= part.count;
    }
    return bounds();
  }
  const position = Number(at);
  if (page.rows) return page.rows[position];
  const cursor = activeSource(page.source);
  const occurrence = cursor?.occurrence(position);
  if (cursor && !occurrence) return refused();
  readPosition(page.source, position);
  const value = Q(yield* Get(page.source, Value(String(position))));
  return { path: occurrence?.path ?? `local.${position}`, value, origins: occurrence ? [occurrence] : [] };
}

function derived(plan: Plan) {
  return !!(plan.query || plan.segments || plan.projection);
}

// Each position read has its own demand, including a miss. Keep this
// reader on the consuming edge, never in an unbounded plan-wide index map.
function* positionOf(receiver: Value, index: bigint): PlainEvaluator<Rows> {
  const page = Q(yield* select(receiver));
  let k = index;
  if (k < 0n) {
    observeCount(page);
    k += page.count;
  }
  if (!reaches(page, k)) return [];
  const row = Q(yield* rowAt(page, k));
  return [row];
}

function* element(receiver: Value, index: bigint): PlainEvaluator<Value | undefined> {
  const plan = plans.get(receiver);
  if (!plan || plan.realm !== surroundingAgent.currentRealmRecord || sharedDomain()) return invalid();
  if (derived(plan)) {
    const selection = new Query(() => positionOf(receiver, index), 'range');
    const row = Q(yield* pull(selection)).rows[0];
    return row ? yield* CopyValueClassInstance(row.value) : undefined;
  }
  const page = Q(yield* select(receiver));
  let k = index;
  if (k < 0n) {
    observeCount(page);
    k += page.count;
  }
  if (!reaches(page, k)) return undefined;
  return yield* direct(page, k);
}

function* direct(page: Selection, index: bigint): ValueEvaluator {
  const position = Number(page.start + index);
  readPosition(page.source, position);
  const item = Q(yield* Get(page.source, Value(String(position))));
  return yield* CopyValueClassInstance(item);
}

function lookup(relative: boolean): NativeSteps {
  return function* lookupIndex(args, { thisValue }): ValueEvaluator {
    if (args.length !== 1) return invalid();
    const k = Q(exact(args[0]!, relative));
    const item = Q(yield* element(thisValue, k));
    return item ?? (relative ? Value.undefined : bounds());
  };
}

function native(name: string | PropertyKeyValue, length: number, steps: NativeSteps) {
  const fn = CreateBuiltinFunction(steps, length, name, []);
  allowRead(fn);
  return fn;
}

function make(proto: ObjectValue, plan: Plan) {
  const result = OrdinaryObjectCreate(proto, ['HostCapturedValues', 'Projection']) as ObjectValue & {
    HostCapturedValues?: Value[], Projection?: Projection,
  };
  result.Projection = plan.projection;
  result.HostCapturedValues = [plan.source, ...plan.captures ?? [], ...plan.ranges.map((r) => r.offset), plan.index];
  plans.set(result, plan);
  viewIndices.set(result, plan.index);
  X(result.PreventExtensions());
  return result;
}

function eligible(owner: Value): owner is ObjectValue {
  return owner instanceof ObjectValue && isArrayExoticObject(owner)
    && !ArrayViewBackingOf(owner) && owner.Get === ObjectValue.prototype.Get;
}

function elementType(plan: Plan) {
  return derived(plan) ? plan.element : (plan.source as ArrayBacking).TypedElement;
}

function* pull(query: Query) {
  const reader = collecting() ? undefined : new Reader();
  const saved = reader && begin(reader);
  try {
    return yield* query.pull();
  } finally {
    if (reader && saved) {
      end(reader, saved);
      reader.detach();
    }
  }
}

function* extract(receiver: Value): PlainEvaluator<Rows> {
  const page = Q(yield* select(receiver));
  if (page.count > 0xFFFFFFFFn) return bounds();
  if (page.rows) return page.rows.slice(Number(page.start), Number(page.start + page.count));
  observeCount(page);
  const rows: Row[] = [];
  for (let i = 0n; i < page.count; i += 1n) {
    rows.push(Q(yield* rowAt(page, i)));
  }
  return rows;
}

function* project(receiver: Value): PlainEvaluator<Rows> {
  const plan = plans.get(receiver);
  if (!plan || plan.realm !== surroundingAgent.currentRealmRecord || sharedDomain()) return invalid();
  if (!derived(plan)) return yield* extract(receiver);
  // Only a full demand reaches this path. Never materialize an intermediate
  // map or concatenation just to inspect its count or one of its elements.
  plan.sequence ??= plan.query && !plan.ranges.length ? plan.query : new Query(() => extract(receiver), 'range');
  return Q(yield* pull(plan.sequence)).rows;
}

function* countOf(receiver: Value, plan: Plan): ValueEvaluator {
  const page = Q(yield* select(receiver));
  observeCount(page);
  const typed = derived(plan) ? plan.typed : HasTypedArrayBacking(page.source);
  const count = page.count > BigInt(Number.MAX_SAFE_INTEGER) ? page.count : Number(page.count);
  return typed ? new TypedNumberValue(count, INDEX_TYPE) : F(Number(count));
}

export function queryStats(view: Value) {
  const plan = plans.get(view);
  if (!plan) return undefined;
  if (!plan.projection) return (plan.sequence ?? plan.query)?.stats();
  const stats = plan.sequence?.stats();
  return { cells: plan.projection.cells.size, readers: stats?.readers ?? 0, evaluations: plan.projection.evaluations,
    rows: stats?.rows ?? 0, indexed: false };
}

// Host-only ordered pull. Deltas are sequential in result coordinates.
// Unchanged runs need no delivery. Never mutate the accepted baseline
// until every callback, including the final comparison, has succeeded.
function edits(before: Rows, next: Rows) {
  const changes: { start: number, remove: number, insert: Row[] }[] = [];
  const positions = new Map(next.map((row, i) => [row.path, i]));
  let i = 0;
  let j = 0;
  while (i < before.length || j < next.length) {
    const previous = before[i];
    if (!previous) {
      changes.push({ start: j, remove: 0, insert: next.slice(j) });
      break;
    }
    const at = positions.get(previous.path);
    if (at === undefined || at < j) {
      changes.push({ start: j, remove: 1, insert: [] });
      i += 1;
    } else if (at > j) {
      changes.push({ start: j, remove: 0, insert: next.slice(j, at) });
      j = at;
    } else {
      if (!sameRow(previous, next[j])) changes.push({ start: j, remove: 1, insert: [next[j]] });
      i += 1;
      j += 1;
    }
  }
  return changes;
}

export function openQueryCursor(view: Value) {
  const reader = new Reader();
  const agent = surroundingAgent;
  let closed = false;
  let rows: Rows = [];
  let revision = 0n;
  let failed = false;
  let opened = false;
  return {
    current: () => opened && !closed && !failed && !reader.stale && !sharedDomain() && surroundingAgent === agent,
    read() {
      if (closed || agent !== surroundingAgent || sharedDomain()) throw new TypeError('Unavailable live query');
      const saved = begin(reader);
      try {
        const outcome = EnsureCompletion(skipDebugger(project(view)));
        if (outcome.Type !== 'normal') {
          failed = true;
          rows = [];
          throw new TypeError('Live query rejected the candidate');
        }
        const reset = failed || !opened;
        const changes = edits(rows, outcome.Value);
        if (changes.length || reset) revision += 1n;
        opened = true;
        failed = false;
        rows = outcome.Value;
        return { rows, changes, revision, reset };
      } finally {
        end(reader, saved);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      reader.detach();
      rows = [];
    },
  };
}

export function createView() {
  const realm = surroundingAgent.currentRealmRecord;
  const proto = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
  const index = native('get operator[]', 1, lookup(false));
  function method(name: PropertyKeyValue, length: number, steps: NativeSteps) {
    X(DefinePropertyOrThrow(proto, name, Descriptor({
      Value: native(name, length, steps), Writable: Value.false, Configurable: Value.false,
    })));
  }

  const length = native('get length', 0, function* length(_args, { thisValue }): ValueEvaluator {
    const plan = plans.get(thisValue);
    if (!plan || plan.realm !== realm || sharedDomain()) return invalid();
    if (!derived(plan)) return yield* countOf(thisValue, plan);
    plan.count ??= new Query(function* count(): PlainEvaluator<Rows> {
      return [{ path: 'length', origins: [], value: Q(yield* countOf(thisValue, plan)) }];
    }, 'range');
    return Q(yield* pull(plan.count)).rows[0].value;
  });
  X(DefinePropertyOrThrow(proto, Value('length'), Descriptor({ Getter: length, Configurable: Value.false })));

  method(Value('at'), 1, lookup(true));
  method(Value('snapshot'), 0, function* snapshot(args, { thisValue }): ValueEvaluator {
    if (args.length) return invalid();
    const plan = plans.get(thisValue);
    if (!plan || plan.realm !== realm || sharedDomain()) return invalid();
    const items: Value[] = [];
    if (derived(plan)) {
      const rows = Q(yield* project(thisValue));
      for (const row of rows) {
        items.push(Q(yield* CopyValueClassInstance(row.value)));
      }
    } else {
      const page = Q(yield* select(thisValue));
      observeCount(page);
      for (let k = 0n; k < page.count; k += 1n) {
        items.push(Q(yield* direct(page, k)));
      }
    }
    const result = CreateArrayFromList(items);
    const type = elementType(plan);
    if (type) StampTypedArray(result, type);
    return result;
  });

  method(wellKnownSymbols.iterator, 0, (args, { thisValue }) => {
    if (args.length || !plans.has(thisValue)) return invalid();
    const closure = function* values(): YieldEvaluator {
      let k = 0n;
      while (true) {
        const item = Q(yield* element(thisValue, k));
        if (item === undefined) return Value.undefined;
        k += 1n;
        Q(yield* GeneratorYield(CreateIteratorResultObject(item, Value.false)));
      }
    };
    return CreateIteratorFromClosure(closure, Value('%ArrayIteratorPrototype%'), surroundingAgent.intrinsic('%ArrayIteratorPrototype%'),
      ['HostCapturedValues'], [thisValue]);
  });

  for (const name of ['window', 'take']) {
    const arity = name === 'take' ? 1 : 2;
    method(Value(name), arity, (args, { thisValue }) => {
      const plan = plans.get(thisValue);
      if (!plan || plan.realm !== realm || args.length !== arity || sharedDomain()) return invalid();
      const start = arity === 1 ? F(0) : args[0]!;
      if (!IsCallable(start)) Q(exact(start));
      const width = Q(exact(args[arity - 1]!));
      return make(proto, { ...plan, ranges: [...plan.ranges, { offset: start, width }],
        count: undefined, sequence: undefined });
    });
  }
  // Keep shared indexes by the identity of both the right sequence and
  // its key selector. A differently filtered source has a different index.
  const indexes = new WeakMap<Value, WeakMap<Value, Query>>();
  function indexed(right: Value, key: Value) {
    let group = indexes.get(right);
    if (!group) {
      group = new WeakMap();
      indexes.set(right, group);
    }
    let query = group.get(key);
    if (!query) {
      query = new Query(() => project(right), 'indexBy', key);
      group.set(key, query);
    }
    return query;
  }
  function segment(input: Value) {
    if (plans.get(input)?.realm === realm) return input;
    if (eligible(input)) return make(proto, { source: input, ranges: [], realm, index });
    return undefined;
  }
  function derive(op: Operator, arity: number) {
    method(Value(op), arity, (args, { thisValue }) => {
      const plan = plans.get(thisValue);
      if (!plan || plan.realm !== realm || sharedDomain() || args.some((v) => v === undefined)) return invalid();
      const inputs = [thisValue];
      const captures: Value[] = [thisValue, ...args as Value[]];
      let query;
      let type = elementType(plan);
      let typed = derived(plan) ? plan.typed : HasTypedArrayBacking(plan.source);
      if (op === 'concat' || op === 'prepend') {
        if (op === 'prepend' && args.length !== 1) return invalid();
        for (const input of args) {
          const part = segment(input!);
          if (!part) return invalid();
          const other = plans.get(part)!;
          const element = elementType(other);
          type = type && element ? joinTypes(type, element) : undefined;
          typed = typed || (derived(other) ? other.typed : HasTypedArrayBacking(other.source));
          captures.push(part);
          if (op === 'concat') inputs.push(part);
          else inputs.unshift(part);
        }
        return make(proto, { realm, index, source: plan.source, ranges: [], segments: inputs, typed, element: type, captures });
      } else if (op === 'lookupBy') {
        if ((args.length !== 3 && args.length !== 2) || !IsCallable(args[1]!)) return invalid();
        const right = segment(args[0]!);
        if (!right) return invalid();
        const other = plans.get(right)!;
        let table;
        if (args.length === 3 && IsCallable(args[2]!)) table = indexed(right, args[2]!);
        else if (args.length === 2 && other.query?.unique && !other.ranges.length) table = other.query;
        if (!table) return invalid();
        type = elementType(other);
        typed = typed || (derived(other) ? other.typed : HasTypedArrayBacking(other.source));
        captures.push(right);
        query = new Query(() => project(thisValue), op, args[1], undefined, table);
      } else {
        if (!args.length || !IsCallable(args[0]!)) return invalid();
        if (args.length !== 1 && !(op === 'sortBy' && args.length === 2
          && (args[1] === Value.null || IsCallable(args[1]!)))) return invalid();
        if (op === 'map') {
          const signature = SignatureTypeOf(args[0]! as ObjectValue);
          type = publishedReturnTypeOfFunction(args[0])
            ?? (signature.Kind === 'function' && signature.Signatures.length === 1 ? signature.Signatures[0].Return : undefined) ?? undefined;
          const projection = new Projection(thisValue, args[0]!);
          return make(proto, { realm, index, source: plan.source, ranges: [], typed, element: type, captures, projection });
        }
        query = op === 'indexBy' ? indexed(thisValue, args[0]!)
          : new Query(() => project(thisValue), op, args[0], args[1]);
      }
      return make(proto, { realm, index, source: plan.source, ranges: [], query, typed, element: type, captures });
    });
  }
  for (const op of ['concat', 'prepend', 'map', 'filter', 'sortBy', 'distinctBy', 'indexBy', 'lookupBy'] as const) {
    derive(op, op === 'lookupBy' ? 3 : 1);
  }
  method(Value('has'), 1, function* has(args, { thisValue }): ValueEvaluator {
    const plan = plans.get(thisValue);
    if (!plan?.query?.unique || plan.ranges.length || plan.realm !== realm || sharedDomain() || args.length !== 1) return badQuery();
    const index = plan.query;
    const membership = new Query(function* hasKey(): PlainEvaluator<Rows> {
      const table = Q(yield* index.pull()).index!;
      return [{ path: 'has', origins: [], value: Value(!!table.find(args[0]!)) }];
    }, 'range');
    return Q(yield* pull(membership)).rows[0].value;
  });
  X(proto.PreventExtensions());
  return native('view', 1, (args) => {
    const owner = args[0];
    if (args.length !== 1 || sharedDomain() || !(owner instanceof ObjectValue)) return invalid();
    if (plans.get(owner)?.realm === realm) return owner;
    if (!eligible(owner)) return invalid();
    return make(proto, { source: owner, ranges: [], realm, index });
  });
}

import { joinTypes } from '../type-system/logical-types.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { publishedReturnTypeOfFunction, SignatureTypeOf } from '../type-system/runtime.mts';
import { ArrayViewBackingOf, StampTypedArray } from '../abstract-ops/array-view.mts';
import { HasTypedArrayBacking, isArrayExoticObject, type ArrayBacking } from '../abstract-ops/array-objects.mts';
import { Query, badQuery, placementPath, sameRow, type Operator, type Row, type Rows } from './queries.mts';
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
  projection?: { input: Value, fn: Value };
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
  if (plan.segments) {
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
  const page = { source, rows, parts, start, limit, count: limit < remaining ? limit : remaining };
  seen.set(plan, page);
  return page;
}

function observeCount({ source, rows, parts, start, count, limit }: Selection) {
  if (parts || rows || limit === 0n) return;
  if (!count) read(source, Number(start), 'bounds');
  else if (count === limit) read(source, Number(start + count - 1n), 'bounds');
  else read(source, 'length');
}

function reaches(page: Selection, position: bigint) {
  if (position < 0n || position >= page.limit) return false;
  if (!page.rows && !page.parts && position <= 0xFFFFFFFFn) read(page.source, Number(page.start + position), 'bounds');
  return position < page.count;
}

function locate(page: Selection, index: bigint, prefix = ''): { page: Selection, position: number, prefix: string } {
  let at = page.start + index;
  if (page.parts) {
    for (const [i, part] of page.parts.entries()) {
      if (at < part.count) return locate(part, at, prefix + 'c' + i + ':');
      at -= part.count;
    }
    throw new RangeError('Inconsistent live view count');
  }
  return { page, position: Number(at), prefix };
}

function* element(selection: Selection, index: bigint): ValueEvaluator {
  const { page, position } = locate(selection, index);
  if (page.rows) return yield* CopyValueClassInstance(page.rows[position].value);
  readPosition(page.source, position);
  const item = Q(yield* Get(page.source, Value(String(position))));
  return yield* CopyValueClassInstance(item);
}

function lookup(relative: boolean): NativeSteps {
  return function* lookupIndex(args, { thisValue }): ValueEvaluator {
    if (args.length !== 1) return invalid();
    let k = Q(exact(args[0]!, relative));
    const page = Q(yield* select(thisValue));
    if (k < 0n) {
      observeCount(page);
      k += page.count;
    }
    if (!reaches(page, k)) return relative ? Value.undefined : bounds();
    return yield* element(page, k);
  };
}

function native(name: string | PropertyKeyValue, length: number, steps: NativeSteps) {
  const fn = CreateBuiltinFunction(steps, length, name, []);
  allowRead(fn);
  return fn;
}

function make(proto: ObjectValue, plan: Plan) {
  const result = OrdinaryObjectCreate(proto, ['HostCapturedValues']) as ObjectValue & { HostCapturedValues?: Value[] };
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
  return plan.query || plan.segments ? plan.element : (plan.source as ArrayBacking).TypedElement;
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

function* project(receiver: Value): PlainEvaluator<Rows> {
  const page = Q(yield* select(receiver));
  if (page.count > 0xFFFFFFFFn) return bounds();
  if (page.rows) return page.rows.slice(Number(page.start), Number(page.start + page.count));
  observeCount(page);
  const rows: Row[] = [];
  for (let i = 0n; i < page.count; i += 1n) {
    const { page: part, prefix, position } = locate(page, i);
    if (part.rows) {
      const row = part.rows[position];
      rows.push({ path: prefix + row.path, value: row.value });
      continue;
    }
    const cursor = activeSource(part.source);
    const placement = cursor?.placement(position);
    if (cursor && !placement) return refused();
    const path = prefix + (placement ? placementPath(placement.epoch, placement.ordinal) : `local.${i}`);
    const value = Q(yield* element(page, i));
    rows.push({ path, value });
  }
  return rows;
}

export function queryStats(view: Value) {
  return plans.get(view)?.query?.stats();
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
    const page = Q(yield* select(thisValue));
    observeCount(page);
    const plan = plans.get(thisValue)!;
    const typed = plan.query || plan.segments ? plan.typed : HasTypedArrayBacking(page.source);
    const count = page.count > BigInt(Number.MAX_SAFE_INTEGER) ? page.count : Number(page.count);
    return typed ? new TypedNumberValue(count, INDEX_TYPE) : F(Number(count));
  });
  X(DefinePropertyOrThrow(proto, Value('length'), Descriptor({ Getter: length, Configurable: Value.false })));

  method(Value('at'), 1, lookup(true));
  method(Value('snapshot'), 0, function* snapshot(args, { thisValue }): ValueEvaluator {
    if (args.length) return invalid();
    const page = Q(yield* select(thisValue));
    observeCount(page);
    if (page.count > 0xFFFFFFFFn) return bounds();
    const items: Value[] = [];
    for (let k = 0n; k < page.count; k += 1n) {
      const item = Q(yield* element(page, k));
      items.push(item);
    }
    const result = CreateArrayFromList(items);
    const plan = plans.get(thisValue)!;
    const type = elementType(plan);
    if (type) StampTypedArray(result, type);
    return result;
  });

  method(wellKnownSymbols.iterator, 0, (args, { thisValue }) => {
    if (args.length || !plans.has(thisValue)) return invalid();
    const closure = function* values(): YieldEvaluator {
      let k = 0n;
      while (true) {
        const page = Q(yield* select(thisValue));
        if (!reaches(page, k)) return Value.undefined;
        const item = Q(yield* element(page, k));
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
      return narrow(plan, { offset: start, width });
    });
  }
  function narrow(plan: Plan, range: Range): ObjectValue {
    // A projection preserves cardinality and order, so the callback need
    // only run for the demanded range. A global filter cannot do this.
    if (plan.projection) {
      const { input, fn } = plan.projection;
      const part = narrow(plans.get(input)!, range);
      const query = new Query(() => project(part), 'map', fn);
      return make(proto, { ...plan, query, projection: { input: part, fn }, captures: [part, fn] });
    }
    const ranged = make(proto, { ...plan, ranges: [...plan.ranges, range] });
    if (!plan.query) return ranged;
    // Validate the selected sequence on its own. An edit
    // outside the visible page can change the filter output but no UI input.
    const query = new Query(() => project(ranged), 'range');
    return make(proto, { source: plan.source, index, realm, query, ranges: [],
      captures: [ranged], typed: plan.typed, element: plan.element });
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
      let typed = plan.query || plan.segments ? plan.typed : HasTypedArrayBacking(plan.source);
      if (op === 'concat' || op === 'prepend') {
        if (op === 'prepend' && args.length !== 1) return invalid();
        for (const input of args) {
          const part = segment(input!);
          if (!part) return invalid();
          const other = plans.get(part)!;
          const element = elementType(other);
          type = type && element ? joinTypes(type, element) : undefined;
          typed = typed || (other.query || other.segments ? other.typed : HasTypedArrayBacking(other.source));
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
        typed = typed || (other.query || other.segments ? other.typed : HasTypedArrayBacking(other.source));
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
        }
        query = op === 'indexBy' ? indexed(thisValue, args[0]!)
          : new Query(() => project(thisValue), op, args[0], args[1]);
      }
      const projection = op === 'map' ? { input: thisValue, fn: args[0]! } : undefined;
      return make(proto, { realm, index, source: plan.source, ranges: [], query, typed, element: type, captures, projection });
    });
  }
  for (const op of ['concat', 'prepend', 'map', 'filter', 'sortBy', 'distinctBy', 'indexBy', 'lookupBy'] as const) {
    derive(op, op === 'lookupBy' ? 3 : 1);
  }
  method(Value('has'), 1, function* has(args, { thisValue }): ValueEvaluator {
    const plan = plans.get(thisValue);
    if (!plan?.query?.unique || plan.ranges.length || plan.realm !== realm || sharedDomain() || args.length !== 1) return badQuery();
    const table = Q(yield* pull(plan.query)).index!;
    return table.find(args[0]!) ? Value.true : Value.false;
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

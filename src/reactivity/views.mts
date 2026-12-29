import { ArrayViewBackingOf, StampTypedArray } from '../abstract-ops/array-view.mts';
import { HasTypedArrayBacking, isArrayExoticObject, type ArrayBacking } from '../abstract-ops/array-objects.mts';
import { viewIndices, allowRead, begin, collecting, end, read, refused, sharedDomain } from './collector.mts';
import { Reader } from './graph.mts';
import { readPosition, watchSource } from './cursor.mts';
import {
  TupleBackingLength, Call, CopyValueClassInstance, CreateArrayFromList, CreateBuiltinFunction, CreateIteratorFromClosure,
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
  ranges: Range[];
  realm: Realm;
  index: ObjectValue;
}
interface Selection {
  source: ObjectValue;
  start: number;
  count: number;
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

function* select(receiver: Value): PlainEvaluator<Selection> {
  const plan = plans.get(receiver);
  if (!plan || plan.realm !== surroundingAgent.currentRealmRecord || sharedDomain()) return invalid();
  const { source } = plan;
  let start = 0n;
  let limit = max;
  for (const range of plan.ranges) {
    const requested = Q(yield* offset(range.offset));
    const skip = requested > limit ? limit : requested;
    start += skip;
    limit = limit - skip < range.width ? limit - skip : range.width;
  }
  if (!watchSource(source)) return refused();
  const size = TupleBackingLength(source);
  // Owned Arrays have a smaller physical maximum than the index domain.
  // Use its unreachable boundary as the single empty-range sentinel.
  const at = Number(start > 0xFFFFFFFFn ? 0xFFFFFFFFn : start);
  const remaining = Math.max(0, size - at);
  return { source, start: at, limit, count: limit < BigInt(remaining) ? Number(limit) : remaining };
}

function observeCount({ source, start, count, limit }: Selection) {
  if (limit === 0n) return;
  if (count === 0) read(source, start, 'bounds');
  else if (BigInt(count) === limit) read(source, start + count - 1, 'bounds');
  else read(source, 'length');
}

function reaches(page: Selection, position: bigint) {
  if (position < 0n || position >= page.limit) return false;
  if (position <= 0xFFFFFFFFn) read(page.source, page.start + Number(position), 'bounds');
  return position < BigInt(page.count);
}

function* element(page: Selection, index: number): ValueEvaluator {
  const position = page.start + index;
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
      k += BigInt(page.count);
    }
    if (!reaches(page, k)) return relative ? Value.undefined : bounds();
    return yield* element(page, Number(k));
  };
}

function native(name: string | PropertyKeyValue, length: number, steps: NativeSteps) {
  const fn = CreateBuiltinFunction(steps, length, name, []);
  allowRead(fn);
  return fn;
}

function make(proto: ObjectValue, plan: Plan) {
  const result = OrdinaryObjectCreate(proto, ['HostCapturedValues']) as ObjectValue & { HostCapturedValues?: Value[] };
  result.HostCapturedValues = [plan.source, ...plan.ranges.map((r) => r.offset), plan.index];
  plans.set(result, plan);
  viewIndices.set(result, plan.index);
  X(result.PreventExtensions());
  return result;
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
    return HasTypedArrayBacking(page.source) ? new TypedNumberValue(page.count, INDEX_TYPE) : F(page.count);
  });
  X(DefinePropertyOrThrow(proto, Value('length'), Descriptor({ Getter: length, Configurable: Value.false })));

  method(Value('at'), 1, lookup(true));
  method(Value('snapshot'), 0, function* snapshot(args, { thisValue }): ValueEvaluator {
    if (args.length) return invalid();
    const page = Q(yield* select(thisValue));
    observeCount(page);
    const items: Value[] = [];
    for (let k = 0; k < page.count; k += 1) {
      const item = Q(yield* element(page, k));
      items.push(item);
    }
    const result = CreateArrayFromList(items);
    const type = (page.source as ArrayBacking).TypedElement;
    if (type) StampTypedArray(result, type);
    return result;
  });

  method(wellKnownSymbols.iterator, 0, (args, { thisValue }) => {
    if (args.length || !plans.has(thisValue)) return invalid();
    const closure = function* values(): YieldEvaluator {
      let k = 0;
      while (true) {
        const page = Q(yield* select(thisValue));
        if (!reaches(page, BigInt(k))) return Value.undefined;
        const item = Q(yield* element(page, k));
        k += 1;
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
      return make(proto, { ...plan, ranges: [...plan.ranges, { offset: start, width }] });
    });
  }
  X(proto.PreventExtensions());
  return native('view', 1, (args) => {
    const owner = args[0];
    if (args.length !== 1 || sharedDomain() || !(owner instanceof ObjectValue)) return invalid();
    if (plans.get(owner)?.realm === realm) return owner;
    if (!isArrayExoticObject(owner) || ArrayViewBackingOf(owner) || owner.Get !== ObjectValue.prototype.Get) return invalid();
    return make(proto, { source: owner, ranges: [], realm, index });
  });
}

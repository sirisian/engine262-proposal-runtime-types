import { read, capacity } from '../reactivity/collector.mts';
import { relocated } from '../reactivity/publication.mts';
import { CheckArrayLengthChange, collectArrayBounds, isArrayExoticObject, SetArrayMove, BeginArrayInsertion, SetArrayInsertion, FinishArrayInsertion, BeginArrayRemoval, SetArrayRemoval, DeleteArrayRemoval, FinishArrayRemoval } from '../abstract-ops/array-objects.mts';
import { TupleBackingLength, TupleStorageTypeAt, TupleCopyPositions, type TupleStorageShape } from '../type-system/tuple-storage.mts';
import { beginMutation, ValidateArrayMutation } from '../abstract-ops/array-mutation.mts';
import {
  BooleanValue,
  Descriptor,
  INDEX_TYPE,
  JSStringValue,
  ObjectValue,
  TypedNumberValue,
  UndefinedValue,
  Value,
  wellKnownSymbols,
  type Arguments,
  type FunctionCallContext,
} from '../value.mts';
import {
  Q, X, type ValueCompletion, type ValueEvaluator,
} from '../completion.mts';
import { MaterializeArrayBytes, StampTypedArray, ArrayViewBufferOf, ArrayViewByteOffsetOf, ArrayViewByteLengthOf, ArraySpanBackingOf, MakeArraySpan, ArrayViewBackingOf, MakeArrayView, RequireArrayViewLive, RequireArraySpanLive } from '../abstract-ops/array-view.mts';
import { LayoutOf } from '../type-system/layout.mts';
import { displayType, type TypeRecord } from '../type-system/records.mts';
import { SameType as SameTypeRecord } from '../type-system/relations.mts';
import { __ts_cast__ } from '../utils/language.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { IsOfType } from '../type-system/runtime.mts';
import { assignProps } from './bootstrap.mts';
import { ArrayElementArgument, ArrayStoreArgument, PrepareArrayInsertionArguments, bootstrapArrayPrototypeShared, SortIndexedProperties } from './ArrayPrototypeShared.mts';
import { RequireType, surroundingAgent, ToIndexType } from '#self';
import {
  ArrayCreate,
  ArraySpeciesCreate,
  Assert,
  Call,
  CreateArrayIterator,
  CreateDataProperty,
  CreateDataPropertyOrThrow,
  DeletePropertyOrThrow,
  Get,
  HasProperty,
  IsArray,
  IsCallable,
  IsConcatSpreadable,
  Set,
  CompareArrayElements,
  LengthOfArrayLike,
  OrdinaryObjectCreate,
  ToBoolean,
  ToIntegerOrInfinity,
  ToLength,
  ToObject,
  ToString,
  Throw,
  F,
  R,
  type FunctionObject,
  Realm,
  CopyValueClassInstance,
} from '#self';

/** https://tc39.es/ecma262/#sec-array.prototype.concat */
function* ArrayProto_concat(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const A = Q(yield* ArraySpeciesCreate(O, 0));
  // #sec-span-coercion: "Every method of a window that copies its elements
  // returns an owned array", and a window's `concat` takes its arguments at
  // the window's element type (#sec-value-type-copying), so each element it
  // takes from one is converted to that type and checked, and the copy carries
  // it. An array's copy joins its arguments' element types and stays a plain
  // array, as before.
  const element = windowElementOf(O);
  const borrowed = borrowedElement(O);
  let n = 0;
  const items = [O, ...args];
  let fromReceiver = true;
  while (items.length > 0) {
    const E = items.shift()!;
    const spreadable = Q(yield* IsConcatSpreadable(E));
    __ts_cast__<ObjectValue>(E);
    if (spreadable === Value.true) {
      let k = 0;
      const len = Q(yield* LengthOfArrayLike(E));
      if (n + len > (2 ** 53) - 1) {
        return Throw.TypeError('Cannot make length of array-like object surpass the bounds of an integer index');
      }
      while (k < len) {
        const P = X(ToString(F(k)));
        const exists = Q(yield* HasProperty(E, P));
        if (exists === Value.true) {
          let subElement = Q(yield* Get(E, P));
          if (fromReceiver && borrowed) Q(yield* CheckWindowCopy(borrowed, subElement));
          if (element !== undefined && !fromReceiver) {
            subElement = Q(yield* RequireType(subElement, element));
          }
          const nStr = X(ToString(F(n)));
          Q(yield* CreateDataPropertyOrThrow(A, nStr, subElement));
        }
        n += 1;
        k += 1;
      }
    } else {
      if (n >= (2 ** 53) - 1) {
        return Throw.TypeError('Cannot make length of array-like object surpass the bounds of an integer index');
      }
      const nStr = X(ToString(F(n)));
      const item = element !== undefined && !fromReceiver ? Q(yield* RequireType(E, element)) : E;
      Q(yield* CreateDataPropertyOrThrow(A, nStr, item));
      n += 1;
    }
    fromReceiver = false;
  }
  Q(yield* Set(A, Value('length'), F(n), Value.true));
  // The receiver's elements are stored into the result, so an inline one is copied.
  Q(yield* copyInlineElements(O, A));
  if (element !== undefined && A instanceof ObjectValue) {
    StampTypedArray(A, element);
  }
  return A;
}

/** The element type of a window, which its `concat` builds its copy at; undefined for any other receiver. */
function windowElementOf(O: ObjectValue): TypeRecord | undefined {
  if (!surroundingAgent.feature('runtime-types')) {
    return undefined;
  }
  // A foreign window has a different prototype. A placed array also has
  // a byte backing, but is an Array exotic with its own storage contract.
  if (isArrayExoticObject(O)) return undefined;
  return ArraySpanBackingOf(O)?.Element ?? ArrayViewBackingOf(O)?.Element;
}

/** The exposed element type includes any widening through ReadonlySpan.
 * Never infer a contract from the first observed value or a tuple projection. */
function copyElementType(source: ObjectValue): TypeRecord | undefined {
  if (!surroundingAgent.feature('runtime-types')) return undefined;
  return (source as { TypedElement?: TypeRecord }).TypedElement ?? windowElementOf(source);
}

/** A window can borrow an ordinary array through `any`. Another alias can
 * replace a value after the original window admission. Check only the
 * contribution actually copied, without converting it or reading it again. */
function borrowedElement(source: ObjectValue): TypeRecord | undefined {
  if (!surroundingAgent.feature('runtime-types')) return undefined;
  const span = ArraySpanBackingOf(source);
  if (!span) return undefined;
  const stored = (span.Source as { TypedElement?: TypeRecord }).TypedElement;
  if (stored && SameTypeRecord(stored, span.Element)) return undefined;
  return span.Element;
}

function* CheckWindowCopy(type: TypeRecord, value: Value): PlainEvaluator<void> {
  if (!Q(yield* IsOfType(value, type))) {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(type)));
  }
}

/** https://tc39.es/ecma262/#sec-array.prototype.copywithin */
function* ArrayProto_copyWithin([target = Value.undefined, start = Value.undefined, end = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const relativeTarget = Q(yield* ToIntegerOrInfinity(target));
  let to;
  if (relativeTarget < 0) {
    to = Math.max(len + relativeTarget, 0);
  } else {
    to = Math.min(relativeTarget, len);
  }
  const relativeStart = Q(yield* ToIntegerOrInfinity(start));
  let from;
  if (relativeStart < 0) {
    from = Math.max(len + relativeStart, 0);
  } else {
    from = Math.min(relativeStart, len);
  }
  let relativeEnd;
  if (end === Value.undefined) {
    relativeEnd = len;
  } else {
    relativeEnd = Q(yield* ToIntegerOrInfinity(end));
  }
  let final;
  if (relativeEnd < 0) {
    final = Math.max(len + relativeEnd, 0);
  } else {
    final = Math.min(relativeEnd, len);
  }
  let count = Math.min(final - from, len - to);
  Q(ValidateArrayMutation(O, { length: len, moves: [{ from, to, count }] }));
  beginMutation(O, 'copyWithin', to, Math.max(0, count), Math.max(0, count));
  let direction;
  if (from < to && to < from + count) {
    direction = -1;
    from += count - 1;
    to += count - 1;
  } else {
    direction = 1;
  }
  while (count > 0) {
    const fromKey: JSStringValue = X(ToString(F(from)));
    const toKey: JSStringValue = X(ToString(F(to)));
    const fromPresent = Q(yield* HasProperty(O, fromKey));
    if (fromPresent === Value.true) {
      const fromVal = Q(yield* Get(O, fromKey));
      Q(yield* SetArrayMove(O, toKey, fromVal));
    } else {
      Q(yield* DeletePropertyOrThrow(O, toKey));
    }
    from += direction;
    to += direction;
    count -= 1;
  }
  return O;
}

/** https://tc39.es/ecma262/#sec-array.prototype.entries */
function ArrayProto_entries(_args: Arguments, { thisValue }: FunctionCallContext): ValueCompletion {
  const O = Q(ToObject(thisValue));
  return CreateArrayIterator(O, 'key+value');
}

/** https://tc39.es/ecma262/#sec-array.prototype.fill */
function* ArrayProto_fill(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const [value = Value.undefined, start = Value.undefined, end = Value.undefined] = args;
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const relativeStart = Q(yield* ToIntegerOrInfinity(start));
  let k;
  if (relativeStart < 0) {
    k = Math.max(len + relativeStart, 0);
  } else {
    k = Math.min(relativeStart, len);
  }
  let relativeEnd;
  if (end instanceof UndefinedValue) {
    relativeEnd = len;
  } else {
    relativeEnd = Q(yield* ToIntegerOrInfinity(end));
  }
  let final;
  if (relativeEnd < 0) {
    final = Math.max(len + relativeEnd, 0);
  } else {
    final = Math.min(relativeEnd, len);
  }
  Q(ValidateArrayMutation(O, { length: len, uniform: [{ start: k, count: Math.max(0, final - k) }] }));
  beginMutation(O, 'fill', k, Math.max(0, final - k), Math.max(0, final - k));
  const input = ArrayStoreArgument(args, 0);
  while (k < final) {
    const Pk: JSStringValue = X(ToString(F(k)));
    Q(yield* Set(O, Pk, value, Value.true, undefined, input));
    k += 1;
  }
  return O;
}

/** https://tc39.es/ecma262/#sec-array.prototype.filter */
function* ArrayProto_filter([callbackfn = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const borrowed = borrowedElement(O);
  if (!IsCallable(callbackfn)) {
    return Throw.TypeError('$1 is not a function', callbackfn);
  }
  const A = Q(yield* ArraySpeciesCreate(O, 0));
  const element = copyElementType(O);
  const tuple = tupleShapeOf(O);
  let k = 0;
  let to = 0;
  while (k < len) {
    const Pk = X(ToString(F(k)));
    const kPresent = Q(yield* HasProperty(O, Pk));
    if (kPresent === Value.true) {
      const kValue = Q(yield* Get(O, Pk));
      const selected = ToBoolean(Q(yield* Call(callbackfn, thisArg, [kValue, F(k), O])));
      if (selected === Value.true) {
        if (borrowed) Q(yield* CheckWindowCopy(borrowed, kValue));
        Q(yield* CreateDataPropertyOrThrow(A, X(ToString(F(to))), kValue));
        to += 1;
      }
    }
    k += 1;
  }
  if (element || tuple) Q(yield* copyInlineElements(O, A));
  if (element !== undefined) StampTypedArray(A, element);
  return A;
}

/** https://tc39.es/ecma262/#sec-flattenintoarray */
function* FlattenIntoArray(target: ObjectValue, source: ObjectValue, sourceLen: number, start: number, depth: number, mapperFunction?: FunctionObject, thisArg?: Value): PlainEvaluator<number> {
  Assert(target instanceof ObjectValue);
  Assert(source instanceof ObjectValue);
  Assert(sourceLen >= 0);
  Assert(start >= 0);
  // Assert: _depth_ is an integer Number, *+&infin;*, or *-&infin;*.
  // Assert(mapperFunction === undefined || (X(IsCallable(mapperFunction)) === Value.true && thisArg !== undefined && depth === 1));
  let targetIndex = start;
  let sourceIndex = 0;
  while (sourceIndex < sourceLen) {
    const P = X(ToString(F(sourceIndex)));
    const exists = Q(yield* HasProperty(source, P));
    if (exists === Value.true) {
      let element = Q(yield* Get(source, P));
      if (mapperFunction) {
        Assert(!!thisArg);
        element = Q(yield* Call(mapperFunction, thisArg, [element, F(sourceIndex), source]));
      }
      let shouldFlatten: BooleanValue = Value.false;
      if (depth > 0) {
        shouldFlatten = Q(IsArray(element));
      }
      if (shouldFlatten === Value.true) {
        const elementLen = Q(yield* LengthOfArrayLike(element as ObjectValue));
        targetIndex = Q(yield* FlattenIntoArray(target, element as ObjectValue, elementLen, targetIndex, depth - 1));
      } else {
        if (targetIndex >= (2 ** 53) - 1) {
          return Throw.TypeError('$1 is out of range', targetIndex);
        }
        Q(yield* CreateDataPropertyOrThrow(target, X(ToString(F(targetIndex))), element));
        targetIndex += 1;
      }
    }
    sourceIndex += 1;
  }
  return targetIndex;
}

/** https://tc39.es/ecma262/#sec-array.prototype.flat */
function* ArrayProto_flat([depth = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const sourceLen = Q(yield* LengthOfArrayLike(O));
  let depthNum = 1;
  if (depth !== Value.undefined) {
    depthNum = Q(yield* ToIntegerOrInfinity(depth));
  }
  const A = Q(yield* ArraySpeciesCreate(O, 0));
  Q(yield* FlattenIntoArray(A, O, sourceLen, 0, depthNum));
  Q(yield* copyInlineElements(O, A));
  return A;
}

/** https://tc39.es/ecma262/#sec-array.prototype.flatmap */
function* ArrayProto_flatMap([mapperFunction = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const sourceLen = Q(yield* LengthOfArrayLike(O));
  if (!IsCallable(mapperFunction)) {
    return Throw.TypeError('$1 is not a function', mapperFunction);
  }
  const A = Q(yield* ArraySpeciesCreate(O, 0));
  Q(yield* FlattenIntoArray(A, O, sourceLen, 0, 1, mapperFunction, thisArg));
  return A;
}

/** https://tc39.es/ecma262/#sec-array.prototype.keys */
function ArrayProto_keys(_args: Arguments, { thisValue }: FunctionCallContext): ValueCompletion {
  const O = Q(ToObject(thisValue));
  return CreateArrayIterator(O, 'key');
}

/** https://tc39.es/ecma262/#sec-array.prototype.map */
function* ArrayProto_map([callbackfn = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  if (!IsCallable(callbackfn)) {
    return Throw.TypeError('$1 is not a function', callbackfn);
  }
  const A = Q(yield* ArraySpeciesCreate(O, len));
  let k = 0;
  while (k < len) {
    const Pk = X(ToString(F(k)));
    const kPresent = Q(yield* HasProperty(O, Pk));
    if (kPresent === Value.true) {
      const kValue = Q(yield* Get(O, Pk));
      const mappedValue = Q(yield* Call(callbackfn, thisArg, [kValue, F(k), O]));
      Q(yield* CreateDataPropertyOrThrow(A, Pk, mappedValue));
    }
    k += 1;
  }
  return A;
}

/** https://tc39.es/ecma262/#sec-array.prototype.pop */
function* ArrayProto_pop(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  Q(ValidateArrayMutation(O, { writesLength: true, length: Math.max(0, len - 1) }));
  beginMutation(O, 'pop', Math.max(0, len - 1), Math.min(1, len), 0);
  if (len === 0) {
    Q(yield* Set(O, Value('length'), F(+0), Value.true));
    return Value.undefined;
  } else {
    const newLen = len - 1;
    const index = Q(yield* ToString(F(newLen)));
    const removal = BeginArrayRemoval(O, newLen);
    const element = Q(yield* Get(O, index));
    Q(CheckArrayLengthChange(O, newLen));
    Q(yield* DeleteArrayRemoval(O, index, removal));
    Q(yield* FinishArrayRemoval(O, newLen, removal));
    return element;
  }
}

/**
 * proposal-runtime-types (README "Capacity"): `reserve(n)` grows the backing
 * allocation to hold at least n elements without changing the length, and
 * `capacity()` reports it. Growth RELOCATES the allocation, so it invalidates
 * every borrow into the array (#sec-reference-liveness) - the half of the
 * liveness rules that exists because a reserve changes capacity while leaving
 * length alone, which no length comparison could detect.
 *
 * https://sirisian.github.io/proposal-runtime-types/#sec-reference-liveness
 */
/** https://sirisian.github.io/proposal-runtime-types/#sec-array.prototype.reserve */
function* ArrayProto_reserve([n = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue)) as ObjectValue & { TypedElement?: unknown, TypedExtent?: number, TypedCapacity?: number, TypedGeneration?: number };
  if (O.TypedElement === undefined) {
    return Throw.TypeError('reserve is available on an array with an element type');
  }
  // #sec-toindextype: a COUNT is CHECKED, not coerced. `ToLength` stood
  // here and accepted anything convertible - a String, a negative clamped to 0,
  // a fraction truncated - so `a.reserve("4")` was admitted at run time while
  // the checker refused it, which is the disagreement the clause names.
  const wanted = Q(yield* ToIndexType(n));
  // #sec-array-and-tuple-types: a FIXED extent is part of the type, and
  // references.md states that such an array never moves. There is therefore no
  // allocation to grow: a reserve PAST the extent is the same refusal `push`
  // and `a.length = n` already give, and a reserve WITHIN it is a request for
  // room the array already has, which is a no-op rather than an error.
  //
  // This guard asked only whether the array was TYPED, which is a different
  // question, so `reserve` was the one growth path a fixed extent did not
  // close: a `[4].<uint32>` accepted `reserve(64)` and then reported a capacity
  // of 64 it could never use, its length being pinned at 4.
  const extent = O.TypedExtent;
  if (extent !== undefined) {
    if (wanted > extent) {
      return Throw.TypeError('a fixed-extent array cannot be grown');
    }
    return Value.undefined;
  }
  // A growable array's capacity is at least its length, so the comparison
  // starts THERE and not at zero. Starting at zero made a reserve for room the
  // array already held look like growth, which bumped [[TypedGeneration]] and
  // so invalidated every live borrow into storage that had not moved.
  const lenValue = Q(yield* Get(O, Value('length')));
  const len = R(Q(yield* ToLength(lenValue)));
  const capacity = Math.max(O.TypedCapacity ?? 0, len);
  if (wanted <= capacity) {
    return Value.undefined;
  }
  // The growable case has a ceiling of its own, and it is the SAME defect one
  // level up: a `[` `]` `.` `<` T `>` is an Array, so its length can never pass
  // (2 ** 32) - 1 - `a.length = 2 ** 32` is a *RangeError* and so is a `push`
  // there. A reserve past that ceiling therefore buys room the array can never
  // use, exactly as `reserve(64)` on a `[4]` did before the extent guard above.
  //
  // *RangeError* rather than *TypeError* because this is the Array
  // representational limit that `ArrayCreate` already enforces, not a statement
  // about the element type: nothing here is wrong with the array, the number is
  // simply too large to be a length.
  if (wanted > (2 ** 32) - 1) {
    // proposal-runtime-types #index-type: the ceiling is the range of the INDEX
    // TYPE, and the full range is allocatable - an array type is not bounded by
    // `ArrayCreate`'s limit, because a count type wider than what the container
    // can hold would describe lengths no program could reach.
    //
    // This engine cannot honour that: its arrays are ordinary JavaScript arrays
    // and its counts are doubles. So a count the SPECIFICATION allows and this
    // engine cannot reach is reported as UNIMPLEMENTED rather than as a range
    // violation - a *RangeError* would say the language forbids the value, and
    // a reader would conclude the range does not exist.
    return Throw.TypeError('a count above the maximum array length is specified but not implemented in this engine');
  }
  O.TypedCapacity = wanted;
  O.TypedGeneration = (O.TypedGeneration ?? 0) + 1;
  relocated(O);
  return Value.undefined;
}

/**
 * proposal-runtime-types #sec-capacity-operations: `shrinkToFit()` releases the
 * backing allocation down to the length, which is the only way capacity is
 * given back - nothing else releases it, `a.length = 0` included.
 *
 * It is the mirror of `reserve` and inherits its shape: releasing room the
 * array does not have is a no-op rather than an error, so a caller need not
 * know the capacity to ask. Where it DOES release, the allocation relocates,
 * so it invalidates every live reference into the array - INCLUDING ones to
 * elements that remain, which is what distinguishes it from a length shrink.
 * `pop` invalidates the reference to the element it removed and leaves the
 * rest readable ("a shrink moves nothing"); this moves everything.
 *
 * A FIXED extent needs no case of its own: its capacity is its extent and its
 * length is its extent, so it is always already at fit and the no-op below
 * covers it.
 *
 * https://sirisian.github.io/proposal-runtime-types/#sec-reference-liveness
 */
/** https://sirisian.github.io/proposal-runtime-types/#sec-array.prototype.shrinktofit */
function* ArrayProto_shrinkToFit(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue)) as ObjectValue & { TypedElement?: unknown, TypedExtent?: number, TypedCapacity?: number, TypedGeneration?: number };
  if (O.TypedElement === undefined) {
    return Throw.TypeError('shrinkToFit is available on an array with an element type');
  }
  const lenValue = Q(yield* Get(O, Value('length')));
  const len = R(Q(yield* ToLength(lenValue)));
  const capacity = Math.max(O.TypedCapacity ?? 0, len);
  if (capacity <= len) {
    return Value.undefined;
  }
  O.TypedCapacity = len;
  O.TypedGeneration = (O.TypedGeneration ?? 0) + 1;
  relocated(O);
  return Value.undefined;
}

/**
 * proposal-runtime-types (README "Capacity"): the allocation backing a typed
 * array, counted in elements, which is at least its length.
 *
 * https://sirisian.github.io/proposal-runtime-types/#sec-reference-liveness
 */
/**
 * proposal-runtime-types #sec-array-views: `buffer`, `byteOffset`, and
 * `byteLength` on a window, which is what makes the `%TypedArray%` bridge run
 * BOTH ways. `Span.<T>(u.buffer)` went in and nothing came back before these.
 *
 * A window with no buffer beneath it - one over an owned array, in this engine -
 * reports the limit rather than answering `undefined`. Answering `undefined` is
 * what made the failure silent: `new Uint8Array(v.buffer)` reads it as a length
 * and constructs an empty array.
 */
/** https://sirisian.github.io/proposal-runtime-types/#sec-array-views */
function* ArrayProto_buffer(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const buffer = ArrayViewBufferOf(O as unknown as object);
  if (buffer !== undefined) {
    Q(RequireArrayViewLive(ArrayViewBackingOf(O)!));
    return buffer as unknown as Value;
  }
  // An OWNED array gets its bytes here, once, because something asked. See
  // `MaterializeArrayBytes`: one-way, and never paid by an array nothing views.
  const materialized = Q(yield* MaterializeArrayBytes(O));
  if (materialized !== undefined) {
    return materialized as unknown as Value;
  }
  return Throw.TypeError('the bytes beneath this array are specified but not implemented in this engine');
}

/** https://sirisian.github.io/proposal-runtime-types/#sec-array-views */
function* ArrayProto_byteOffset(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const offset = ArrayViewByteOffsetOf(O as unknown as object);
  if (offset !== undefined) {
    return new TypedNumberValue(offset, INDEX_TYPE);
  }
  if (Q(yield* MaterializeArrayBytes(O)) !== undefined) {
    return new TypedNumberValue(ArrayViewByteOffsetOf(O as unknown as object) ?? 0, INDEX_TYPE);
  }
  return Throw.TypeError('the bytes beneath this array are specified but not implemented in this engine');
}

/** https://sirisian.github.io/proposal-runtime-types/#sec-array-views */
function* ArrayProto_byteLength(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue)) as ObjectValue & { TypedElement?: unknown };
  const byteLength = ArrayViewByteLengthOf(O as unknown as object);
  if (byteLength !== undefined) {
    return new TypedNumberValue(byteLength, INDEX_TYPE);
  }
  // An owned typed array reports its byte length from its LAYOUT. Reading the
  // property back here would re-enter this accessor and recurse without end,
  // so the layout is consulted directly.
  if (O.TypedElement !== undefined) {
    const layout = LayoutOf(O.TypedElement as TypeRecord);
    if (layout) {
      const lenValue = Q(yield* Get(O, Value('length')));
      const len = R(Q(yield* ToLength(lenValue)));
      return new TypedNumberValue(len * layout.byteLength, INDEX_TYPE);
    }
  }
  return Throw.TypeError('the bytes beneath this array are specified but not implemented in this engine');
}

/**
 * proposal-runtime-types #sec-array-views: `set(source, offset)` stores a run of
 * elements in one call.
 *
 * It is a `%TypedArray%` method with no `Array.prototype` equivalent, and a
 * deprecation whose replacement cannot express the original is not one - so it
 * belongs on both an owned typed array and a window. It is LENGTH-PRESERVING,
 * which is why a window may have it: it writes elements and never grows.
 *
 * Each element goes through the ordinary store, so the element-type check is
 * the same one an indexed assignment gets rather than a second implementation.
 */
function* ArrayProto_set(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const [source = Value.undefined, offset0 = Value.undefined] = args;
  const O = Q(ToObject(thisValue));
  const offset = offset0 === Value.undefined ? 0 : R(Q(yield* ToLength(offset0)));
  const src = Q(ToObject(source));
  const srcLen = R(Q(yield* ToLength(Q(yield* Get(src, Value('length'))))));
  const ownLen = R(Q(yield* ToLength(Q(yield* Get(O, Value('length'))))));
  if (offset + srcLen > ownLen) {
    return Throw.RangeError('$1 is out of range', Value(String(offset + srcLen)));
  }
  beginMutation(O, 'set', offset, srcLen, srcLen);
  for (let i = 0; i < srcLen; i += 1) {
    const element = Q(yield* Get(src, Value(String(i))));
    Q(yield* Set(O, Value(String(offset + i)), element, Value.true));
  }
  return Value.undefined;
}

/**
 * proposal-runtime-types #sec-span-type: `subarray(begin, end)` is a WINDOW over
 * part of the same storage, and the distinction from `slice` is the whole point
 * - `slice` copies, this aliases, and a write through it is visible in the
 * source.
 *
 * The result is a `Span.<T>` whatever the receiver was: a window carved out of
 * an owned array does not own that storage either.
 */
function* ArrayProto_subarray(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const [begin0 = Value.undefined, end0 = Value.undefined] = args;
  const O = Q(ToObject(thisValue)) as ObjectValue & { TypedElement?: unknown };
  const len = R(Q(yield* ToLength(Q(yield* Get(O, Value('length'))))));
  const begin = begin0 === Value.undefined ? 0 : Math.min(R(Q(yield* ToLength(begin0))), len);
  const end = end0 === Value.undefined ? len : Math.min(R(Q(yield* ToLength(end0))), len);
  const count = Math.max(0, end - begin);
  const existing = ArraySpanBackingOf(O as unknown as object);
  if (existing !== undefined) {
    // A subarray of a window over an OWNED array is a window over the same
    // source, further along.
    Q(RequireArraySpanLive(existing));
    // A window carved from a read-only window is read-only (#sec-readonly-span-type).
    return MakeArraySpan(existing.Element, existing.Source, count, existing.Offset + begin, existing.TakenAtGeneration, existing.ReadOnly === true);
  }
  const view = ArrayViewBackingOf(O as unknown as object);
  if (view !== undefined) {
    // A subarray of a window over a BUFFER is a view of the same buffer at a
    // later byte offset. The two backings carve differently - one counts
    // elements, one counts bytes - and both must be handled, since a window is
    // one type over two representations.
    Q(RequireArrayViewLive(view));
    return MakeArrayView(view.Element, view.Buffer, view.ByteOffset + begin * view.Stride, view.Stride, count, view);
  }
  if (O.TypedElement === undefined) {
    return Throw.TypeError('subarray is available on an array with an element type');
  }
  return MakeArraySpan(O.TypedElement as TypeRecord, O, count, begin);
}

/**
 * proposal-runtime-types #sec-span-type: `window(start, end)` is a WINDOW over
 * part of this array, aliasing rather than copying.
 *
 * It is `subarray` under the name the design uses for it, and it exists
 * separately because the design's `window.<N>(start)` overload returns a window
 * whose length is IN ITS TYPE - which is what lets an access inside it skip the
 * per-element check. That overload is handled at the call site, since a type
 * argument is not a value and cannot reach a builtin.
 */
function* ArrayProto_window(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  return yield* ArrayProto_subarray(args, { thisValue } as FunctionCallContext);
}

/** https://sirisian.github.io/proposal-runtime-types/#sec-capacity-operations */
function* ArrayProto_capacity(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue)) as ObjectValue & { TypedElement?: unknown, TypedExtent?: number, TypedCapacity?: number };
  if (O.TypedElement === undefined) {
    return Throw.TypeError('capacity is available on an array with an element type');
  }
  // A fixed extent IS the capacity: the storage holds exactly that many
  // elements for the life of the array, so the answer is the type's and not
  // the allocation's. Falling through to the length below returned the right
  // number only while such an array was full.
  if (O.TypedExtent !== undefined) {
    return new TypedNumberValue(O.TypedExtent, INDEX_TYPE);
  }
  let len;
  if (collectArrayBounds(O)) {
    len = TupleBackingLength(O);
  } else {
    const length = Q(yield* Get(O, Value('length')));
    len = R(Q(yield* ToLength(length)));
  }
  read(O, capacity);
  return new TypedNumberValue(Math.max(O.TypedCapacity ?? 0, len), INDEX_TYPE);
}

/** https://tc39.es/ecma262/#sec-array.prototype.push */
function* ArrayProto_push(items: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  let len = Q(yield* LengthOfArrayLike(O));
  const argCount = items.length;
  if (len + argCount > (2 ** 53) - 1) {
    return Throw.TypeError('Cannot make length of array-like object surpass the bounds of an integer index');
  }
  const finalLength = len + argCount;
  Q(ValidateArrayMutation(O, { writesLength: true, length: finalLength }));
  beginMutation(O, 'push', len, 0, argCount);
  const prepared = Q(yield* PrepareArrayInsertionArguments(O, items, 0, len, finalLength));
  for (let i = 0; i < argCount; i += 1) {
    const item = prepared?.[i];
    Q(CheckArrayLengthChange(O, finalLength));
    Q(yield* Set(O, X(ToString(F(len))), item?.value ?? items[i]!, Value.true, undefined, item ?? ArrayStoreArgument(items, i)));
    len += 1;
  }
  // A setter can start another loop without forwarding the element store.
  Q(CheckArrayLengthChange(O, finalLength));
  Q(yield* Set(O, Value('length'), F(len), Value.true));
  return F(len);
}

/** https://tc39.es/ecma262/#sec-array.prototype.shift */
function* ArrayProto_shift(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  Q(ValidateArrayMutation(O, { writesLength: true, length: Math.max(0, len - 1),
    moves: [{ from: 1, to: 0, count: Math.max(0, len - 1) }] }));
  beginMutation(O, 'shift', 0, Math.min(1, len), 0);
  if (len === 0) {
    Q(yield* Set(O, Value('length'), F(+0), Value.true));
    return Value.undefined;
  }
  const removal = BeginArrayRemoval(O, len - 1);
  const first = Q(yield* Get(O, Value('0')));
  let k = 1;
  while (k < len) {
    const from = X(ToString(F(k)));
    const to = X(ToString(F(k - 1)));
    const fromPresent = Q(yield* HasProperty(O, from));
    if (fromPresent === Value.true) {
      const fromVal = Q(yield* Get(O, from));
      Q(CheckArrayLengthChange(O, len - 1));
      Q(yield* SetArrayRemoval(O, to, fromVal, removal, true));
    } else {
      Q(CheckArrayLengthChange(O, len - 1));
      Q(yield* DeletePropertyOrThrow(O, to));
    }
    k += 1;
  }
  Q(CheckArrayLengthChange(O, len - 1));
  Q(yield* DeleteArrayRemoval(O, X(ToString(F(len - 1))), removal));
  Q(yield* FinishArrayRemoval(O, len - 1, removal));
  return first;
}

/** https://tc39.es/ecma262/#sec-array.prototype.slice */
function* ArrayProto_slice([start = Value.undefined, end = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const borrowed = borrowedElement(O);
  const relativeStart = Q(yield* ToIntegerOrInfinity(start));
  let k;
  if (relativeStart < 0) {
    k = Math.max(len + relativeStart, 0);
  } else {
    k = Math.min(relativeStart, len);
  }
  let relativeEnd;
  if (end instanceof UndefinedValue) {
    relativeEnd = len;
  } else {
    relativeEnd = Q(yield* ToIntegerOrInfinity(end));
  }
  let final;
  if (relativeEnd < 0) {
    final = Math.max(len + relativeEnd, 0);
  } else {
    final = Math.min(relativeEnd, len);
  }
  // Captured before the copy loop advances `k`: this is the window's start.
  const windowStart = k;
  const count = Math.max(final - k, 0);
  const A = Q(yield* ArraySpeciesCreate(O, count));
  const element = copyElementType(O);
  const sliceShape = tupleShapeOf(O);
  const window = windowElementOf(O);
  let n = 0;
  while (k < final) {
    const Pk: JSStringValue = X(ToString(F(k)));
    const kPresent = Q(yield* HasProperty(O, Pk));
    // A disappearing window index must fail the access, or the typed
    // result would have a hole at a position counted before coercion.
    if (kPresent === Value.true || window !== undefined) {
      const kValue = Q(yield* Get(O, Pk));
      if (borrowed) Q(yield* CheckWindowCopy(borrowed, kValue));
      const nStr = X(ToString(F(n)));
      Q(yield* CreateDataPropertyOrThrow(A, nStr, kValue));
    }
    k += 1;
    n += 1;
  }
  Q(yield* Set(A, Value('length'), F(n), Value.true));
  if (element || sliceShape) Q(yield* copyInlineElements(O, A));
  if (element !== undefined) StampTypedArray(A, element);
  // A slice is a WINDOW on the positions, and the indices are known here even
  // where they were not known statically, so the window is exact.
  const slicePositions = sliceShape && TupleCopyPositions(sliceShape, len);
  if (slicePositions !== undefined) {
    propagateTupleShape(A, slicePositions.slice(windowStart, final));
  }
  return A;
}

// #sec-ordered-element-types. Select a comparison domain once per call.
// A generic receiver (including a platform TypedArray borrowing this
// method) has no proposal element contract. BigInts alone prove nothing.
function useElementOrder(element: TypeRecord | undefined) {
  return element !== undefined && element.Kind !== 'any' && element.Kind !== 'union';
}

/** https://tc39.es/ecma262/#sec-array.prototype.sort */
function* ArrayProto_sort([comparator = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  if (comparator !== Value.undefined && !IsCallable(comparator)) {
    return Throw.TypeError('comparator ($1) is not a function', comparator);
  }
  const obj = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(obj));
  Q(ValidateArrayMutation(obj, { length: len, uniform: [{ start: 0, count: len }] }));
  const prepareOrder = beginMutation(obj, 'sort', 0, len, len, comparator !== Value.undefined);
  const ordered = useElementOrder(copyElementType(obj));

  const SortCompare = function* SortCompare(x: Value, y: Value) {
    return yield* CompareArrayElements(x, y, comparator, ordered);
  };
  const sortedList = Q(yield* SortIndexedProperties(obj, len, SortCompare, 'skip-holes', prepareOrder));
  const itemCount = sortedList.length;
  let j = 0;
  while (j < itemCount) {
    Q(yield* SetArrayMove(obj, X(ToString(F(j))), sortedList[j]));
    j += 1;
  }
  while (j < len) {
    Q(yield* DeletePropertyOrThrow(obj, X(ToString(F(j)))));
    j += 1;
  }
  return obj;
}

/** https://tc39.es/ecma262/#sec-array.prototype.tosorted */
function* ArrayProto_toSorted([comparator = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  if (comparator !== Value.undefined && !IsCallable(comparator)) {
    return Throw.TypeError('$1 is not a function', comparator);
  }
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const borrowed = borrowedElement(O);
  const element = copyElementType(O);
  const sortedShape = tupleShapeOf(O);
  const A = Q(ArrayCreate(len));
  const ordered = useElementOrder(element);
  const SortCompare = function* SortCompare(x: Value, y: Value) {
    return yield* CompareArrayElements(x, y, comparator, ordered);
  };
  const sortedList = Q(yield* SortIndexedProperties(O, len, SortCompare, 'read-through-holes'));
  let j = 0;
  while (j < len) {
    if (borrowed) Q(yield* CheckWindowCopy(borrowed, sortedList[j]!));
    X(CreateDataPropertyOrThrow(A, X(ToString(F(j))), sortedList[j]));
    j += 1;
  }
  if (element || sortedShape) Q(yield* copyInlineElements(O, A));
  if (element !== undefined) StampTypedArray(A, element);
  propagateFixedExtent(O, A);
  // A sort permutes positions, so the result's shape is knowable only where
  // permuting cannot change it - every position the same type. A heterogeneous
  // tuple sorted by an arbitrary comparator has no position types this
  // operation can state, and stamping the source's would be a lie.
  const sortedPositions = sortedShape && TupleCopyPositions(sortedShape, len);
  if (sortedPositions !== undefined
      && sortedPositions.every((position) => SameTypeRecord(position, sortedPositions[0]!))) {
    propagateTupleShape(A, sortedPositions, sortedShape);
  }
  return A;
}

/** https://tc39.es/ecma262/#sec-array.prototype.splice */
function* ArrayProto_splice(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const [start = Value.undefined, deleteCount = Value.undefined] = args;
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const relativeStart = Q(yield* ToIntegerOrInfinity(start));
  let actualStart;
  if (relativeStart < 0) {
    actualStart = Math.max(len + relativeStart, 0);
  } else {
    actualStart = Math.min(relativeStart, len);
  }
  let insertCount;
  let actualDeleteCount;
  if (args.length === 0) {
    insertCount = 0;
    actualDeleteCount = 0;
  } else if (args.length === 1) {
    insertCount = 0;
    actualDeleteCount = len - actualStart;
  } else {
    insertCount = args.length - 2;
    const dc = Q(yield* ToIntegerOrInfinity(deleteCount));
    actualDeleteCount = Math.min(Math.max(dc, 0), len - actualStart);
  }
  const finalLength = len + insertCount - actualDeleteCount;
  if (finalLength > (2 ** 53) - 1) {
    return Throw.TypeError('Cannot make length of array-like object surpass the bounds of an integer index');
  }
  Q(ValidateArrayMutation(O, { writesLength: true, length: finalLength,
    moves: insertCount === actualDeleteCount ? [] : [{ from: actualStart + actualDeleteCount,
      to: actualStart + insertCount, count: len - actualStart - actualDeleteCount }] }));
  beginMutation(O, 'splice', actualStart, actualDeleteCount, insertCount);
  const prepared = Q(yield* PrepareArrayInsertionArguments(O, args, 2, actualStart, finalLength));
  const insertion = BeginArrayInsertion(O, finalLength);
  const removal = BeginArrayRemoval(O, finalLength);
  Q(CheckArrayLengthChange(O, finalLength));
  const A = Q(yield* ArraySpeciesCreate(O, actualDeleteCount));
  // The result can itself be an alias or run user code on definition.
  Q(CheckArrayLengthChange(O, finalLength));
  let k = 0;
  while (k < actualDeleteCount) {
    const from = X(ToString(F(actualStart + k)));
    const fromPresent = Q(yield* HasProperty(O, from));
    if (fromPresent === Value.true) {
      const fromValue = Q(yield* Get(O, from));
      Q(CheckArrayLengthChange(O, finalLength));
      Q(yield* CreateDataPropertyOrThrow(A, X(ToString(F(k))), fromValue));
    }
    k += 1;
  }
  Q(CheckArrayLengthChange(O, finalLength));
  Q(yield* Set(A, Value('length'), F(actualDeleteCount), Value.true));
  if (insertCount < actualDeleteCount) {
    k = actualStart;
    while (k < len - actualDeleteCount) {
      const from: JSStringValue = X(ToString(F(k + actualDeleteCount)));
      const to = X(ToString(F(k + insertCount)));
      const fromPresent = Q(yield* HasProperty(O, from));
      if (fromPresent === Value.true) {
        const fromValue = Q(yield* Get(O, from));
        Q(CheckArrayLengthChange(O, finalLength));
        Q(yield* SetArrayRemoval(O, to, fromValue, removal, true));
      } else {
        Q(CheckArrayLengthChange(O, finalLength));
        Q(yield* DeletePropertyOrThrow(O, to));
      }
      k += 1;
    }
    k = len;
    while (k > len - actualDeleteCount + insertCount) {
      Q(CheckArrayLengthChange(O, finalLength));
      Q(yield* DeleteArrayRemoval(O, X(ToString(F(k - 1))), removal));
      k -= 1;
    }
  } else if (insertCount > actualDeleteCount) {
    k = len - actualDeleteCount;
    while (k > actualStart) {
      const from: JSStringValue = X(ToString(F(k + actualDeleteCount - 1)));
      const to = X(ToString(F(k + insertCount - 1)));
      const fromPresent = Q(yield* HasProperty(O, from));
      if (fromPresent === Value.true) {
        const fromValue = Q(yield* Get(O, from));
        Q(CheckArrayLengthChange(O, finalLength));
        Q(yield* SetArrayInsertion(O, to, fromValue, insertion, true));
      } else {
        Q(CheckArrayLengthChange(O, finalLength));
        Q(yield* DeletePropertyOrThrow(O, to));
      }
      k -= 1;
    }
  }
  k = actualStart;
  for (let i = 0; i < insertCount; i += 1) {
    const item = prepared?.[i];
    const input = item ?? ArrayStoreArgument(args, i + 2);
    const value = item?.value ?? args[i + 2]!;
    const key = X(ToString(F(k)));
    Q(CheckArrayLengthChange(O, finalLength));
    if (removal) Q(yield* SetArrayRemoval(O, key, value, removal, false, input));
    else Q(yield* SetArrayInsertion(O, key, value, insertion, false, input));
    k += 1;
  }
  if (removal) Q(yield* FinishArrayRemoval(O, finalLength, removal));
  else Q(yield* FinishArrayInsertion(O, finalLength, insertion));
  return A;
}

/** https://tc39.es/ecma262/#sec-array.prototype.tospliced */
function* ArrayProto_toSpliced(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const [start = Value.undefined, skipCount = Value.undefined] = args;
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const borrowed = borrowedElement(O);
  const relativeStart = Q(yield* ToIntegerOrInfinity(start));
  let actualStart;
  if (relativeStart === -Infinity) {
    actualStart = 0;
  } else if (relativeStart < 0) {
    actualStart = Math.max(len + relativeStart, 0);
  } else {
    actualStart = Math.min(relativeStart, len);
  }
  const insertCount = Math.max(0, args.length - 2);
  let actualSkipCount;
  if (args[0] === undefined) {
    actualSkipCount = 0;
  } else if (args[1] === undefined) {
    actualSkipCount = len - actualStart;
  } else {
    const sc = Q(yield* ToIntegerOrInfinity(skipCount));
    actualSkipCount = Math.min(Math.max(sc, 0), len - actualStart);
  }
  const newLen = len - actualSkipCount + insertCount;
  if (newLen > (2 ** 53) - 1) {
    return Throw.TypeError('Cannot make length of array-like object surpass the bounds of an integer index');
  }
  const A = Q(ArrayCreate(newLen));
  // Select the copy contract once after argument coercion, before reading
  // the prefix. A getter can type the source while returning an unrelated
  // value. Never apply a later contract retroactively to that value.
  const element = copyElementType(O);
  const tuple = tupleShapeOf(O);
  let i = 0;
  let r = actualStart + actualSkipCount;
  while (i < actualStart) {
    const Pi = X(ToString(F(i)));
    const iValue = Q(yield* Get(O, Pi));
    if (borrowed) Q(yield* CheckWindowCopy(borrowed, iValue));
    X(CreateDataPropertyOrThrow(A, Pi, iValue));
    i += 1;
  }
  for (let item = 0; item < insertCount; item += 1) {
    const Pi = X(ToString(F(i)));
    const inserted = Q(yield* ArrayElementArgument(args, item + 2, element));
    X(CreateDataPropertyOrThrow(A, Pi, inserted));
    i += 1;
  }
  while (i < newLen) {
    const Pi = X(ToString(F(i)));
    const from = X(ToString(F(r)));
    const fromValue = Q(yield* Get(O, from));
    if (borrowed) Q(yield* CheckWindowCopy(borrowed, fromValue));
    X(CreateDataPropertyOrThrow(A, Pi, fromValue));
    i += 1;
    r += 1;
  }
  if (element || tuple) Q(yield* copyInlineElements(O, A));
  if (element !== undefined) StampTypedArray(A, element);
  return A;
}

/** https://tc39.es/ecma262/#sec-array.prototype.with */
function* ArrayProto_with(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const [index = Value.undefined] = args;
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const borrowed = borrowedElement(O);
  const relativeIndex = Q(yield* ToIntegerOrInfinity(index));
  let actualIndex;
  if (relativeIndex >= 0) {
    actualIndex = relativeIndex;
  } else {
    actualIndex = len + relativeIndex;
  }
  if (actualIndex >= len || actualIndex < 0) {
    return Throw.RangeError('$1 is out of range', index);
  }
  // Keep the selected type across conversion and source reads. The replaced
  // index is never read, even when its old value would fail a check.
  const withShape = tupleShapeOf(O);
  const element = copyElementType(O);
  const target = withShape ? TupleStorageTypeAt(withShape, actualIndex, len) : element;
  const inserted = Q(yield* ArrayElementArgument(args, 1, target));
  const A = Q(ArrayCreate(len));
  let k = 0;
  while (k < len) {
    const Pk = X(ToString(F(k)));
    let fromValue;
    if (k === actualIndex) {
      fromValue = inserted;
    } else {
      fromValue = Q(yield* Get(O, Pk));
      if (borrowed) Q(yield* CheckWindowCopy(borrowed, fromValue));
    }
    X(CreateDataPropertyOrThrow(A, Pk, fromValue));
    k += 1;
  }
  if (element || withShape) Q(yield* copyInlineElements(O, A));
  if (element !== undefined) StampTypedArray(A, element);
  propagateFixedExtent(O, A);
  const withPositions = withShape && TupleCopyPositions(withShape, len);
  if (withPositions !== undefined) {
    propagateTupleShape(A, withPositions, withShape);
  }
  return A;
}

/** https://tc39.es/ecma262/#sec-array.prototype.tostring */
function* ArrayProto_toString(_a: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const array = Q(ToObject(thisValue));
  let func = Q(yield* Get(array, Value('join')));
  if (!IsCallable(func)) {
    func = surroundingAgent.intrinsic('%Object.prototype.toString%');
  }
  return Q(yield* Call(func, array));
}

/** https://tc39.es/ecma262/#sec-array.prototype.unshift */
function* ArrayProto_unshift(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const argCount = args.length;
  let insertion;
  if (argCount > 0) {
    if (len + argCount > (2 ** 53) - 1) {
      return Throw.TypeError('Cannot make length of array-like object surpass the bounds of an integer index');
    }
    Q(ValidateArrayMutation(O, { writesLength: true, length: len + argCount, moves: [{ from: 0, to: argCount, count: len }] }));
    beginMutation(O, 'unshift', 0, 0, argCount);
    const prepared = Q(yield* PrepareArrayInsertionArguments(O, args, 0, 0, len + argCount));
    Q(CheckArrayLengthChange(O, len + argCount));
    insertion = BeginArrayInsertion(O, len + argCount);
    let k = len;
    while (k > 0) {
      const from = X(ToString(F(k - 1)));
      const to = X(ToString(F(k + argCount - 1)));
      const fromPresent = Q(yield* HasProperty(O, from));
      if (fromPresent === Value.true) {
        const fromValue = Q(yield* Get(O, from));
        Q(CheckArrayLengthChange(O, len + argCount));
        Q(yield* SetArrayInsertion(O, to, fromValue, insertion, true));
      } else {
        Q(CheckArrayLengthChange(O, len + argCount));
        Q(yield* DeletePropertyOrThrow(O, to));
      }
      k -= 1;
    }
    let j = 0;
    while (j < argCount) {
      const jStr = X(ToString(F(j)));
      const item = prepared?.[j];
      Q(CheckArrayLengthChange(O, len + argCount));
      Q(yield* SetArrayInsertion(O, jStr, item?.value ?? args[j]!, insertion, false, item ?? ArrayStoreArgument(args, j)));
      j += 1;
    }
  }
  Q(yield* FinishArrayInsertion(O, len + argCount, insertion));
  return F(len + argCount);
}

/** https://tc39.es/ecma262/#sec-array.prototype.values */
function ArrayProto_values(_args: Arguments, { thisValue }: FunctionCallContext): ValueCompletion {
  const O = Q(ToObject(thisValue));
  return CreateArrayIterator(O, 'value');
}

/** https://tc39.es/ecma262/#sec-array.prototype.at */
function* ArrayProto_at([index = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  // 1. Let O be ? ToObject(this value).
  const O = Q(ToObject(thisValue));
  // 2. Let len be ? LengthOfArrayLike(O).
  const direct = collectArrayBounds(O);
  const len = direct ? TupleBackingLength(O) : Q(yield* LengthOfArrayLike(O));
  // 3. Let relativeIndex be ? ToIntegerOrInfinity(index).
  const relativeIndex = Q(yield* ToIntegerOrInfinity(index));
  let k;
  // 4. If relativeIndex ≥ 0, then
  if (direct && Number.isFinite(relativeIndex)) {
    if (relativeIndex >= 0) read(O, relativeIndex, 'bounds');
    else read(O, 'length');
  }
  if (relativeIndex >= 0) {
    // a. Let k be relativeIndex.
    k = relativeIndex;
  } else { // 5. Else,
    // a. Let k be len + relativeIndex.
    k = len + relativeIndex;
  }
  // 6. If k < 0 or k ≥ len, then return undefined.
  if (k < 0 || k >= len) {
    return Value.undefined;
  }
  // 7. Return ? Get(O, ! ToString(k)).
  // #sec-value-type-copying: "returning one" copies. The element stays where it is.
  return Q(yield* CopyValueClassInstance(Q(yield* Get(O, X(ToString(F(k)))))));
}

/**
 * #sec-intrinsic-array-contracts: "`toSorted`, `toReversed` and `with` on an
 * array of fixed length give an array of that length." Each of the three
 * answers as many elements as the receiver holds, and an array of fixed length
 * is a value (#sec-value-type-copying), so the copy is a value of the same
 * type and binds to `[N].<T>` without a spread.
 *
 * Only an array carries a fixed extent. A window does not: the same window is
 * a `Span.<T, N>` and a `Span.<T>`, so its copy has no one length to keep, and
 * it stays a dynamic array.
 */
function propagateFixedExtent(source: Value, copy: Value): void {
  if (!surroundingAgent.feature('runtime-types') || !(copy instanceof ObjectValue)) {
    return;
  }
  const from = source as { TypedElement?: TypeRecord, TypedExtent?: number, TypedTuple?: unknown };
  if (from.TypedElement !== undefined && from.TypedTuple === undefined && typeof from.TypedExtent === 'number'
      && (copy as { TypedElement?: TypeRecord }).TypedElement !== undefined) {
    (copy as { TypedExtent?: number }).TypedExtent = from.TypedExtent;
  }
}

/**
 * #sec-value-type-copying: "storing into a field or an array element of that
 * type" copies a value of a value type. A member that builds an array from a
 * typed receiver's elements stores each one, so the result holds copies, and
 * is the caller's own: writing to an element of `xs.slice()` does not write
 * `xs`. The members moved the element objects themselves, and no boundary
 * runs between a built-in and its result to copy them - "an implementation
 * that copies only where a check runs will alias exactly where a program is
 * most explicit about its types".
 *
 * A plain array is not typed storage: its elements hold references, by the
 * same clause, and a copy of it holds the same references.
 */
export function* copyInlineElements(source: Value, copy: Value): PlainEvaluator<void> {
  if (!surroundingAgent.feature('runtime-types') || !(copy instanceof ObjectValue) || !(source instanceof ObjectValue)) {
    return;
  }
  const typed = (source as { TypedElement?: TypeRecord }).TypedElement !== undefined
    || (source as { TypedTuple?: unknown }).TypedTuple !== undefined
    || ArraySpanBackingOf(source as unknown as object) !== undefined
    || ArrayViewBackingOf(source as unknown as object) !== undefined;
  if (!typed) {
    return;
  }
  const length = Q(yield* LengthOfArrayLike(copy));
  for (let index = 0; index < length; index += 1) {
    const key = X(ToString(F(index)));
    if (Q(yield* HasProperty(copy, key)) !== Value.true) {
      continue;
    }
    const held = Q(yield* Get(copy, key));
    if (!(held instanceof ObjectValue)) {
      continue;
    }
    const duplicate = Q(yield* CopyValueClassInstance(held));
    if (duplicate !== held) {
      Q(yield* CreateDataPropertyOrThrow(copy, key, duplicate));
    }
  }
}

/** The tuple shape an array carries, where it carries one. */
type TupleShape = TupleStorageShape;

function tupleShapeOf(source: Value): TupleShape | undefined {
  if (!surroundingAgent.feature('runtime-types')) {
    return undefined;
  }
  return (source as { TypedTuple?: TupleShape }).TypedTuple;
}

/**
 * The tuple half: give a copy the tuple shape the
 * operation produced.
 *
 * `copyElementType` covers an array, whose copy has the same element type
 * whatever the operation did. A tuple's does not: `toReversed` permutes the
 * positions, `slice` takes a window of them, `with` leaves them alone. So the
 * caller passes the positions its own operation produced. An unchanged domain
 * can also retain its complete length interval, including an empty occupancy.
 *
 * A tuple with a REST is left alone here. Its positions are not a fixed list -
 * the rest collects however many the value happens to hold - so permuting or
 * slicing one does not have an answer in the same sense, and stamping a guess
 * would be worse than stamping nothing.
 */
function propagateTupleShape(copy: Value, positions: readonly TypeRecord[], domain?: TupleShape): void {
  if (!surroundingAgent.feature('runtime-types') || !(copy instanceof ObjectValue)) {
    return;
  }
  (copy as unknown as { TypedTuple?: TupleShape }).TypedTuple = domain ?? { Positions: positions, Rest: undefined };
}

/** https://tc39.es/ecma262/#sec-array.prototype.toreversed */
function* ArrayProto_toReversed(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const O = Q(ToObject(thisValue));
  const len = Q(yield* LengthOfArrayLike(O));
  const borrowed = borrowedElement(O);
  const element = copyElementType(O);
  const reversedShape = tupleShapeOf(O);
  const A = Q(ArrayCreate(len));
  let k = 0;
  while (k < len) {
    const from = X(ToString(F(len - 1 - k)));
    const Pk = X(ToString(F(k)));
    const fromValue = Q(yield* Get(O, from));
    if (borrowed) Q(yield* CheckWindowCopy(borrowed, fromValue));
    X(CreateDataPropertyOrThrow(A, Pk, fromValue));
    k += 1;
  }
  if (element || reversedShape) Q(yield* copyInlineElements(O, A));
  if (element !== undefined) StampTypedArray(A, element);
  propagateFixedExtent(O, A);
  // The reverse of `[uint8, string]` is `[string, uint8]`: the positions are
  // the source's, read backwards.
  const reversedPositions = reversedShape && TupleCopyPositions(reversedShape, len);
  if (reversedPositions !== undefined) {
    propagateTupleShape(A, [...reversedPositions].reverse());
  }
  return A;
}

export function bootstrapArrayPrototype(realmRec: Realm) {
  const proto = X(ArrayCreate(0, realmRec.Intrinsics['%Object.prototype%']));

  assignProps(realmRec, proto, [
    ['concat', ArrayProto_concat, 1],
    ['copyWithin', ArrayProto_copyWithin, 2],
    ['entries', ArrayProto_entries, 0],
    ['fill', ArrayProto_fill, 1],
    ['filter', ArrayProto_filter, 1],
    ['flat', ArrayProto_flat, 0],
    ['flatMap', ArrayProto_flatMap, 1],
    ['at', ArrayProto_at, 1],
    ['keys', ArrayProto_keys, 0],
    ['map', ArrayProto_map, 1],
    ['pop', ArrayProto_pop, 0],
    ['push', ArrayProto_push, 1],
    // A GETTER, not a method: the design writes `out.capacity;` as a read, and it
    // sits beside `length`, which is a property. As a method `a.capacity` yielded
    // the function itself - truthy, so `if (a.capacity > 1000)` misbehaved
    // silently rather than throwing.
    ['shift', ArrayProto_shift, 0],
    ['slice', ArrayProto_slice, 2],
    ['sort', ArrayProto_sort, 1],
    ['toSorted', ArrayProto_toSorted, 1],
    ['splice', ArrayProto_splice, 2],
    ['toSpliced', ArrayProto_toSpliced, 2],
    ['toString', ArrayProto_toString, 0],
    ['unshift', ArrayProto_unshift, 1],
    ['values', ArrayProto_values, 0],
    ['with', ArrayProto_with, 2],
    ['toReversed', ArrayProto_toReversed, 0],
  ]);

  bootstrapArrayPrototypeShared(realmRec, proto, 'Array');

  X(proto.DefineOwnProperty(wellKnownSymbols.iterator, X(proto.GetOwnProperty(Value('values'))) as Descriptor));

  {
    const unscopableList = OrdinaryObjectCreate(Value.null);
    Assert(X(CreateDataProperty(unscopableList, Value('at'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('copyWithin'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('entries'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('fill'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('find'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('findIndex'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('findLast'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('findLastIndex'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('flat'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('flatMap'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('includes'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('keys'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('toReversed'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('toSorted'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('toSpliced'), Value.true)) === Value.true);
    Assert(X(CreateDataProperty(unscopableList, Value('values'), Value.true)) === Value.true);
    X(proto.DefineOwnProperty(wellKnownSymbols.unscopables, Descriptor({
      Value: unscopableList,
      Writable: Value.false,
      Enumerable: Value.false,
      Configurable: Value.true,
    })));
  }

  // Used in `arguments` objects.
  realmRec.Intrinsics['%Array.prototype.values%'] = X(Get(proto, Value('values'))) as FunctionObject;

  realmRec.Intrinsics['%Array.prototype%'] = proto;

  bootstrapSpanPrototype(realmRec, proto);
  bootstrapTypedArrayLikePrototype(realmRec, proto);
}

/**
 * proposal-runtime-types #sec-array-and-tuple-types: the prototype of an array
 * that HAS an element type.
 *
 * It inherits from `%Array.prototype%`, so every method of an ordinary array
 * reaches a typed one unchanged - which is what the clause means by "the
 * methods of `Array.prototype` apply" - and it adds the capacity operations,
 * which therefore reach only an array that has an element type.
 *
 * The alternative was to leave them on `%Array.prototype%`, and that put three
 * members on EVERY array in the language which exist to refuse the receiver
 * they will usually have: `'capacity' in []` answered *true* for an ordinary
 * array and reading it threw. A member that is absent says the same thing
 * without pretending to be there.
 */
function bootstrapTypedArrayLikePrototype(realmRec: Realm, arrayProto: ObjectValue) {
  const proto = OrdinaryObjectCreate(arrayProto);
  assignProps(realmRec, proto, [
    ['reserve', ArrayProto_reserve, 1],
    ['shrinkToFit', ArrayProto_shrinkToFit, 0],
    ['capacity', [ArrayProto_capacity]],
    ['set', ArrayProto_set, 1],
    ['subarray', ArrayProto_subarray, 2],
    ['window', ArrayProto_window, 2],
    ['buffer', [ArrayProto_buffer]],
    ['byteOffset', [ArrayProto_byteOffset]],
    ['byteLength', [ArrayProto_byteLength]],
  ]);
  realmRec.Intrinsics['%TypedArrayLike.prototype%'] = proto;
}

/**
 * proposal-runtime-types #sec-span-type: the prototype of a WINDOW - a
 * `Span.<T>` over an owned array, or a view over a buffer.
 *
 * It is built by copying `%Array.prototype%` and REMOVING what a window does
 * not have, rather than by listing what it does, so that a method added to
 * arrays reaches windows without a second edit. What is removed is the set the
 * checker already refuses on a window receiver: the operations that change a
 * length, and the ones that describe an allocation a window does not own.
 *
 * The copied functions are the same objects `%Array.prototype%` holds. They are
 * generic over an array-LIKE, and a window reports its indices and its length,
 * so they need no window-specific versions - which is the whole reason making
 * the indices visible was the fix and equipping the prototype is only reach.
 */
/**
 * The members of a window, sorted by what each does to the elements beneath
 * (#sec-readonly-span-type). The first three lists are the read-only window's
 * members; the last two are what `Span` has and it does not. A test holds this
 * table against the array's prototype, so a member added there fails the test
 * until someone sorts it.
 */
export const WINDOW_MEMBERS_THAT_READ: readonly string[] = [
  'at', 'includes', 'indexOf', 'lastIndexOf', 'find', 'findIndex', 'findLast', 'findLastIndex', 'every', 'some',
  'forEach', 'reduce', 'reduceRight', 'join', 'toString', 'toLocaleString', 'keys', 'values', 'entries',
  'length', 'byteLength', 'byteOffset',
];
export const WINDOW_MEMBERS_THAT_COPY: readonly string[] = [
  'slice', 'concat', 'filter', 'map', 'flat', 'flatMap', 'toSorted', 'toReversed', 'toSpliced', 'with',
];
export const WINDOW_MEMBERS_THAT_NARROW: readonly string[] = ['subarray', 'window'];
export const WINDOW_MEMBERS_THAT_STORE: readonly string[] = ['sort', 'reverse', 'fill', 'copyWithin', 'set'];
export const WINDOW_MEMBERS_THAT_EXPOSE: readonly string[] = ['buffer'];
// A list and not a Set: `Set` in this file is the abstract operation.
const READONLY_WINDOW_MEMBERS: readonly string[] = [
  ...WINDOW_MEMBERS_THAT_READ, ...WINDOW_MEMBERS_THAT_COPY, ...WINDOW_MEMBERS_THAT_NARROW,
];

function bootstrapSpanPrototype(realmRec: Realm, arrayProto: ObjectValue) {
  // `Set` is the abstract operation in this module's scope, so the collection is
  // named explicitly.
  const withheld: readonly string[] = [
    // change the length
    'push', 'pop', 'shift', 'unshift', 'splice',
    // describe an allocation
    'capacity', 'reserve', 'shrinkToFit',
  ];
  const spanProto = OrdinaryObjectCreate(realmRec.Intrinsics['%Object.prototype%']);
  for (const key of X(arrayProto.OwnPropertyKeys())) {
    if (key instanceof JSStringValue && withheld.includes(key.stringValue())) {
      continue;
    }
    const desc = X(arrayProto.GetOwnProperty(key));
    if (!(desc instanceof UndefinedValue)) {
      X(spanProto.DefineOwnProperty(key, desc));
    }
  }
  // The two prototypes are SIBLINGS - this one copies `%Array.prototype%` while
  // `%TypedArrayLike.prototype%` inherits from it - so a member belonging on
  // both is registered on both. Neither can carry it for the other.
  assignProps(realmRec, spanProto, [
    ['set', ArrayProto_set, 1],
    ['subarray', ArrayProto_subarray, 2],
    ['window', ArrayProto_window, 2],
    ['buffer', [ArrayProto_buffer]],
    ['byteOffset', [ArrayProto_byteOffset]],
    ['byteLength', [ArrayProto_byteLength]],
  ]);
  // A window is not an Array exotic object, so `concat` would otherwise take it
  // as ONE element - `w.concat(a)` on a `Span.<uint8>` tried to store the
  // window itself in a `uint8` slot, and `a.concat(w)` appended it whole. It is
  // a run of elements and joins as one, which is what IsConcatSpreadable asks.
  X(spanProto.DefineOwnProperty(wellKnownSymbols.isConcatSpreadable, Descriptor({
    Value: Value.true, Writable: Value.false, Enumerable: Value.false, Configurable: Value.false,
  })));
  realmRec.Intrinsics['%Span.prototype%'] = spanProto;

  // #sec-readonly-span-type: a read-only window has each member of `Span` that
  // neither stores to an element nor yields a value through which one can be
  // stored. `Span` is built by REMOVAL, so a method added to arrays reaches it
  // unasked; that is tolerable for a window that may write. This one is built
  // from a table that names every member it has, so a member nobody has sorted
  // is not a member - a new in-place method cannot arrive by default.
  const readonlySpanProto = OrdinaryObjectCreate(realmRec.Intrinsics['%Object.prototype%']);
  for (const key of X(spanProto.OwnPropertyKeys())) {
    if (key instanceof JSStringValue && !READONLY_WINDOW_MEMBERS.includes(key.stringValue())) {
      continue;
    }
    const desc = X(spanProto.GetOwnProperty(key));
    if (!(desc instanceof UndefinedValue)) {
      X(readonlySpanProto.DefineOwnProperty(key, desc));
    }
  }
  realmRec.Intrinsics['%ReadonlySpan.prototype%'] = readonlySpanProto;
}

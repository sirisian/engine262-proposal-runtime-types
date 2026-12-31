import { read } from '../reactivity/collector.mts';
import { ArraySpanBackingOf, ArrayViewBackingOf } from '../abstract-ops/array-view.mts';
import { TupleBackingLength, TupleStorageTypeAt, TupleSearchTypes, type TupleStorageShape } from '../type-system/tuple-storage.mts';
import { IndependentScalarRestInputs, ScalarRestOwner } from '../type-system/scalar-rests.mts';
import { CheckArrayLengthChange, collectArrayBounds, isArrayExoticObject, HasTypedArrayBacking, type ArrayBacking } from '../abstract-ops/array-objects.mts';
import { beginMutation, ValidateArrayMutation } from '../abstract-ops/array-mutation.mts';
import {
  NormalCompletion,
  Q, ThrowCompletion, X, type ValueEvaluator,
  type ValueCompletion,
} from '../completion.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import {
  NullValue, NumberValue, ObjectValue, UndefinedValue, Value, type Arguments, type FunctionCallContext,
} from '../value.mts';
import { sort } from '../host-defined/sort.mts';
import { SearchMiss } from '../type-system/searches.mts';
import { CanonicalizeType } from '../type-system/intern.mts';
import type { NumericStoreInput, StoreAdmission } from '../type-system/store-admission.mts';
import { ArgumentResultOf, ConstructionSelectionsOf, ArrayInputOf, EvaluateResultValue, type ConstructionSelections } from '../type-system/result-dependencies.mts';
import { LiteralOperandText } from '../type-system/arithmetic.mts';
import { ArrayStoreTargets, ArrayStoreConstant } from '../type-system/check.mts';
import { LiteralTextValueAt } from '../static-semantics/NumericValue.mts';
import { pushContextualType, popContextualType } from '../type-system/runtime.mts';
import { displayType, type TypeRecord } from '../type-system/records.mts';
import { assignProps } from './bootstrap.mts';
import { ValidateTypedArray } from './TypedArray.mts';
import { RequireType, surroundingAgent } from '#self';
import {
  SetArrayMove,
  Assert,
  Call,
  DeletePropertyOrThrow,
  Get,
  HasProperty,
  Invoke,
  IsCallable,
  SameValueZero,
  IsStrictlyEqual,
  ToBoolean,
  ToIntegerOrInfinity,
  ToObject,
  ToString,
  F, R,
  Realm,
  Throw,
  LengthOfArrayLike, TypedArrayLength,
  CopyValueClassInstance,
} from '#self';

// Algorithms and methods shared between %Array.prototype% and
// %TypedArray.prototype%.

/** https://tc39.es/ecma262/#sec-sortindexedproperties */
export function* SortIndexedProperties(obj: ObjectValue, len: number, SortCompare: (x: Value, y: Value) => ValueEvaluator<NumberValue>,
  holes: 'skip-holes' | 'read-through-holes', prepareOrder?: (items: Value[]) => number[] | undefined): PlainEvaluator<Value[]> {
  const items: Value[] = [];
  let k = 0;
  while (k < len) {
    const Pk = X(ToString(F(k)));
    let kRead;
    if (holes === 'skip-holes') {
      kRead = Q(yield* HasProperty(obj, Pk));
    } else {
      Assert(holes === 'read-through-holes');
      kRead = Value.true;
    }
    if (kRead === Value.true) {
      const kValue = Q(yield* Get(obj, Pk));
      items.push(kValue);
    }
    k += 1;
  }
  let completion: ValueCompletion<NumberValue> = NormalCompletion(Value(0));
  // Carry exact input positions through the same stable sort. This also
  // distinguishes duplicate occurrences of a single reference.
  const order = prepareOrder?.(items);
  function* compare(a: Value, b: Value): PlainEvaluator<number> {
    if (completion instanceof ThrowCompletion) {
      return 0;
    }
    Assert(a && b && true);
    completion = yield* SortCompare(a, b);
    if (completion instanceof ThrowCompletion) {
      return 0;
    }
    return R(X(completion));
  }
  if (order) {
    for (let index = 0; index < items.length; index += 1) order.push(index);
    yield* sort(order, (a, b) => compare(items[a], items[b]));
  } else {
    yield* sort(items, compare);
  }
  if (completion instanceof ThrowCompletion) {
    return completion;
  }
  return order ? order.map((index) => items[index]) : items;
}

// #sec-intrinsic-array-contracts. Carry the evaluated occurrence to the
// receiving operation. Only that boundary knows its actual target,
// especially when several ordered scalar rests can own the position.
export function ArrayStoreArgument(args: Arguments, index: number): NumericStoreInput | undefined {
  const value = args[index];
  const source = ArrayInputOf(args, index)?.source;
  if (!source || !(value instanceof NumberValue)) return undefined;
  return function* (type: TypeRecord): ValueEvaluator {
    const targets = ArrayStoreTargets(source, type, value.value);
    if (!targets) return value;
    for (const target of targets) {
      const exact = Q(ArrayStoreConstant(source, target));
      if (exact === null) continue;
      if (exact === undefined) return LiteralTextValueAt(source, target) ?? value;
      if (exact instanceof Value) return exact;
      pushContextualType(target, exact, () => target);
      try {
        return yield* EvaluateResultValue(exact);
      } finally {
        popContextualType();
      }
    }
    const text = source.type === 'NumericLiteral' || source.type === 'UnaryExpression' ? LiteralOperandText(source) : undefined;
    return Throw.RangeError('$1 is not in the range of $2', text ? Value(text) : value, Value(displayType(type)));
  };
}

// Copies, searches and independent insertions take an item at its receiving type.
// Use the evaluated argument list, including actual spread placement.
export function* ArrayElementArgument(args: Arguments, index: number, target: TypeRecord | undefined,
  choices?: ConstructionSelections): ValueEvaluator {
  let value = args[index] ?? Value.undefined;
  if (target === undefined) return value;
  const input = ArrayStoreArgument(args, index);
  if (input) value = Q(yield* input(target));
  return yield* RequireType(value, target, undefined, choices);
}

// #sec-prepare-array-insertion-arguments. Planning has succeeded, but no
// species lookup, element movement or publication by this call has begun.
// A dependent scalar pattern must see the original occurrences as a group.
export function* PrepareArrayInsertionArguments(object: ObjectValue, args: Arguments, first: number,
  start: number, finalLength: number): PlainEvaluator<StoreAdmission[] | undefined> {
  if (first >= args.length || !surroundingAgent.feature('runtime-types')
      || !isArrayExoticObject(object) || !HasTypedArrayBacking(object)) return undefined;
  const backing = object as ArrayBacking;
  const { TypedElement: element, TypedTuple: tuple, TypedExtent: extent } = backing;
  const guards = ScalarRestOwner(object).ScalarRestGuards;
  if (!IndependentScalarRestInputs(guards, element, tuple !== undefined)) return undefined;
  const length = TupleBackingLength(object);
  const context = surroundingAgent.runningExecutionContext;
  const prepared: StoreAdmission[] = [];
  for (let i = first; i < args.length; i += 1) {
    const index = start + (i - first);
    const type = tuple ? TupleStorageTypeAt(tuple, index, finalLength) : element;
    if (!type) return Throw.TypeError('a tuple store cannot change a surviving position contract');
    const choices = ConstructionSelectionsOf(ArgumentResultOf(args, i));
    const value = Q(yield* ArrayElementArgument(args, i, type, choices));
    Q(CheckArrayLengthChange(object, finalLength));
    if (TupleBackingLength(object) !== length || backing.TypedElement !== element || backing.TypedTuple !== tuple
        || backing.TypedExtent !== extent || ScalarRestOwner(object).ScalarRestGuards !== guards) {
      return Throw.TypeError('array backing changed during insertion');
    }
    // An intervening callback can invalidate an object's membership. Pure
    // arguments and default species creation leave the check usable once.
    let preparedAt;
    if (value instanceof ObjectValue) {
      context.nestedCalls ??= 0;
      preparedAt = context.nestedCalls;
    }
    prepared.push({ receiver: object, key: Value(String(index)), value, type, preparedAt });
  }
  return prepared;
}

export function bootstrapArrayPrototypeShared(realmRec: Realm, proto: ObjectValue, kind: 'Array' | 'TypedArray') {
  const Validate = kind === 'Array' ? undefined : (thisValue: Value) => ValidateTypedArray(thisValue, 'seq-cst');
  const ToLength: (O: ObjectValue) => PlainEvaluator<number> = kind === 'Array'
    ? function* ArrayToLength(O) {
      return yield* LengthOfArrayLike(O);
    }
    : function* TypedArrayToLength(O): PlainEvaluator<number> {
      const rec = Q(ValidateTypedArray(O, 'seq-cst'));
      return TypedArrayLength(rec);
    };
  /** https://tc39.es/ecma262/#sec-array.prototype.every */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.every */
  function* ArrayProto_every([callbackFn = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const direct = kind === 'Array' && collectArrayBounds(O);
    const len = direct ? TupleBackingLength(O) : Q(yield* ToLength(O));
    if (!IsCallable(callbackFn)) {
      return Throw.TypeError('$1 is not a function', callbackFn);
    }
    let k = 0;
    while (k < len) {
      if (direct) read(O, k, 'bounds');
      const Pk = X(ToString(F(k)));
      let kPresent;
      if (kind === 'Array') {
        kPresent = Q(yield* HasProperty(O, Pk));
      } else {
        kPresent = Value.true;
      }
      if (kPresent === Value.true) {
        const kValue = Q(yield* Get(O, Pk));
        const testResult = ToBoolean(Q(yield* Call(callbackFn, thisArg, [kValue, F(k), O])));
        if (testResult === Value.false) {
          return Value.false;
        }
      }
      k += 1;
    }
    if (direct) read(O, len, 'bounds');
    return Value.true;
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.find */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.find */
  function* ArrayProto_find([predicate = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const direct = kind === 'Array' && collectArrayBounds(O);
    const len = direct ? TupleBackingLength(O) : Q(yield* ToLength(O));
    if (!IsCallable(predicate)) {
      return Throw.TypeError('$1 is not a function', predicate);
    }
    let k = 0;
    while (k < len) {
      if (direct) read(O, k, 'bounds');
      const Pk = X(ToString(F(k)));
      const kValue = Q(yield* Get(O, Pk));
      const testResult = ToBoolean(Q(yield* Call(predicate, thisArg, [kValue, F(k), O])));
      if (testResult === Value.true) {
        // #sec-value-type-copying: "returning one" copies.
        return Q(yield* CopyValueClassInstance(kValue));
      }
      k += 1;
    }
    if (direct) read(O, k, 'bounds');
    return Value.undefined;
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.findindex */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.findindex */
  function* ArrayProto_findIndex([predicate = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const direct = kind === 'Array' && collectArrayBounds(O);
    const len = direct ? TupleBackingLength(O) : Q(yield* ToLength(O));
    if (!IsCallable(predicate)) {
      return Throw.TypeError('$1 is not a function', predicate);
    }
    let k = 0;
    while (k < len) {
      if (direct) read(O, k, 'bounds');
      const Pk = X(ToString(F(k)));
      const kValue = Q(yield* Get(O, Pk));
      const testResult = ToBoolean(Q(yield* Call(predicate, thisArg, [kValue, F(k), O])));
      if (testResult === Value.true) {
        return F(k);
      }
      k += 1;
    }
    if (direct) read(O, k, 'bounds');
    return SearchMiss();
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.findlast */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.findlast */
  function* ArrayProto_findLast([predicate = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    // Let O be ? ToObject(this value).
    const O = Q(ToObject(thisValue));
    // 2. Let len be ? LengthOfArrayLike(O).
    const len = Q(yield* ToLength(O));
    // 3. If IsCallable(predicate) is false, throw a TypeError exception.
    if (!IsCallable(predicate)) {
      return Throw.TypeError('$1 is not a function', predicate);
    }
    // 4. Let k be len - 1.
    let k = len - 1;
    // 5. Repeat, while k ≥ 0,
    while (k >= 0) {
      // a. Let Pk be ! ToString(𝔽(k)).
      const Pk = X(ToString(F(k)));
      // b. Let kValue be ? Get(O, Pk).
      const kValue = Q(yield* Get(O, Pk));
      // c. Let testResult be ToBoolean(? Call(predicate, thisArg, « kValue, 𝔽(k), O »)).
      const testResult = ToBoolean(Q(yield* Call(predicate, thisArg, [kValue, F(k), O])));
      // d. If testResult is true, return kValue.
      if (testResult === Value.true) {
        // #sec-value-type-copying: "returning one" copies.
        return Q(yield* CopyValueClassInstance(kValue));
      }
      // e. Set k to k - 1.
      k -= 1;
    }
    // 6. Return undefined.
    return Value.undefined;
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.findlastindex */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.findlastindex */
  function* ArrayProto_findLastIndex([predicate = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    // Let O be ? ToObject(this value).
    const O = Q(ToObject(thisValue));
    // 2. Let len be ? LengthOfArrayLike(O).
    const len = Q(yield* ToLength(O));
    // 3. If IsCallable(predicate) is false, throw a TypeError exception.
    if (!IsCallable(predicate)) {
      return Throw.TypeError('$1 is not a function', predicate);
    }
    // 4. Let k be len - 1.
    let k = len - 1;
    // 5. Repeat, while k ≥ 0,
    while (k >= 0) {
      // a. Let Pk be ! ToString(𝔽(k)).
      const Pk = X(ToString(F(k)));
      // b. Let kValue be ? Get(O, Pk).
      const kValue = Q(yield* Get(O, Pk));
      // c. Let testResult be ToBoolean(? Call(predicate, thisArg, « kValue, 𝔽(k), O »)).
      const testResult = ToBoolean(Q(yield* Call(predicate, thisArg, [kValue, F(k), O])));
      // d. If testResult is true, return 𝔽(k).
      if (testResult === Value.true) {
        return F(k);
      }
      // e. Set k to k - 1.
      k -= 1;
    }
    // 6. Return Return -1𝔽.
    return SearchMiss();
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.foreach */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.foreach */
  function* ArrayProto_forEach([callbackfn = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const len = Q(yield* ToLength(O));
    if (!IsCallable(callbackfn)) {
      return Throw.TypeError('$1 is not a function', callbackfn);
    }
    let k = 0;
    while (k < len) {
      const Pk = X(ToString(F(k)));
      let kPresent;
      if (kind === 'Array') {
        kPresent = Q(yield* HasProperty(O, Pk));
      } else {
        kPresent = Value.true;
      }
      if (kPresent === Value.true) {
        const kValue = Q(yield* Get(O, Pk));
        Q(yield* Call(callbackfn, thisArg, [kValue, F(k), O]));
      }
      k += 1;
    }
    return Value.undefined;
  }

  // #sec-intrinsic-array-contracts. Take the needle after argument effects
  // and ToObject, even for an empty receiver, before length and fromIndex.
  function* searchNeedleAtElementType(O: Value, args: Arguments): ValueEvaluator {
    if (kind !== 'Array' || !surroundingAgent.feature('runtime-types')) return args[0] ?? Value.undefined;
    let element = (O as { TypedElement?: TypeRecord }).TypedElement;
    // A typed tuple searches at the union of its position types (a rest
    // contributing its element), as #sec-array-defaults-and-stores gives a
    // tuple's search methods: `t.includes(2)` on a
    // `[uint16, uint16]` then compares a `uint16` against `uint16`s.
    const tuple = (O as { TypedTuple?: TupleStorageShape }).TypedTuple;
    if (tuple !== undefined) {
      const members = TupleSearchTypes(tuple);
      if (members.length > 0) {
        element = members.length === 1 ? members[0] : CanonicalizeType({ Kind: 'union', Members: members } as TypeRecord);
      }
    }
    // #sec-span-type. Use the exposed element, including any widening
    // of a readonly window, without reading the source or testing liveness.
    if (element === undefined && O instanceof ObjectValue) {
      element = ArraySpanBackingOf(O as unknown as object)?.Element ?? ArrayViewBackingOf(O as unknown as object)?.Element;
    }
    if (element === undefined && isArrayExoticObject(O)) {
      // Only eligible numeric inputs carry a static fallback. An inferred
      // element imposes no storage contract on ordinary forwarded values.
      element = ArrayInputOf(args, 0)?.searchElement;
    }
    return yield* ArrayElementArgument(args, 0, element);
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.includes */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.includes */
  function* ArrayProto_includes(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const searchElement = Q(yield* searchNeedleAtElementType(O, args));
    const [, fromIndex = Value.undefined] = args;
    const direct = kind === 'Array' && collectArrayBounds(O);
    const len = direct ? TupleBackingLength(O) : Q(yield* ToLength(O));
    if (direct) read(O, 0, 'bounds');
    if (len === 0) {
      return Value.false;
    }
    const n = Q(yield* ToIntegerOrInfinity(fromIndex));
    if (direct && n < 0 && Number.isFinite(n)) read(O, 'length');
    if (fromIndex === Value.undefined) {
      Assert(n === 0);
    }
    let k;
    if (n >= 0) {
      k = n;
    } else {
      k = len + n;
      if (k < 0) {
        k = 0;
      }
    }
    while (k < len) {
      if (direct) read(O, k, 'bounds');
      const kStr = X(ToString(F(k)));
      const elementK = Q(yield* Get(O, kStr));
      if (SameValueZero(searchElement, elementK)) {
        return Value.true;
      }
      k += 1;
    }
    if (direct) read(O, k, 'bounds');
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.indexof */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.indexof */
  function* ArrayProto_indexOf(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const searchElement = Q(yield* searchNeedleAtElementType(O, args));
    const [, fromIndex = Value.undefined] = args;
    const direct = kind === 'Array' && collectArrayBounds(O);
    const len = direct ? TupleBackingLength(O) : Q(yield* ToLength(O));
    if (direct) read(O, 0, 'bounds');
    if (len === 0) {
      return SearchMiss();
    }
    const n = Q(yield* ToIntegerOrInfinity(fromIndex));
    if (direct && n < 0 && Number.isFinite(n)) read(O, 'length');
    if (fromIndex === Value.undefined) {
      Assert(n === 0);
    }
    if (n >= len) {
      if (direct) read(O, n, 'bounds');
      return SearchMiss();
    }
    let k;
    if (n >= 0) {
      k = n;
    } else {
      k = len + n;
      if (k < 0) {
        k = 0;
      }
    }
    while (k < len) {
      if (direct) read(O, k, 'bounds');
      const kStr = X(ToString(F(k)));
      const kPresent = Q(yield* HasProperty(O, kStr));
      if (kPresent === Value.true) {
        const elementK = Q(yield* Get(O, kStr));
        const same = IsStrictlyEqual(searchElement, elementK);
        if (same) {
          return F(k);
        }
      }
      k += 1;
    }
    if (direct) read(O, k, 'bounds');
    return SearchMiss();
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.join */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.join */
  function* ArrayProto_join([separator = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const len = Q(yield* ToLength(O));
    let sep;
    if (separator instanceof UndefinedValue) {
      sep = ',';
    } else {
      sep = Q(yield* ToString(separator)).stringValue();
    }
    let R = '';
    let k = 0;
    while (k < len) {
      if (k > 0) {
        R = `${R}${sep}`;
      }
      const kStr = X(ToString(F(k)));
      const element = Q(yield* Get(O, kStr));
      let next;
      if (element instanceof UndefinedValue || element instanceof NullValue) {
        next = '';
      } else {
        next = Q(yield* ToString(element)).stringValue();
      }
      R = `${R}${next}`;
      k += 1;
    }
    return Value(R);
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.lastindexof */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.lastindexof */
  function* ArrayProto_lastIndexOf(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const searchElement = Q(yield* searchNeedleAtElementType(O, args));
    const [, fromIndex] = args;
    const len = Q(yield* ToLength(O));
    if (len === 0) {
      return SearchMiss();
    }
    let n;
    if (fromIndex !== undefined) {
      n = Q(yield* ToIntegerOrInfinity(fromIndex));
    } else {
      n = len - 1;
    }
    let k;
    if (n >= 0) {
      k = Math.min(n, len - 1);
    } else {
      k = len + n;
    }
    while (k >= 0) {
      const kStr = X(ToString(F(k)));
      const kPresent = Q(yield* HasProperty(O, kStr));
      if (kPresent === Value.true) {
        const elementK = Q(yield* Get(O, kStr));
        const same = IsStrictlyEqual(searchElement, elementK);
        if (same) {
          return F(k);
        }
      }
      k -= 1;
    }
    return SearchMiss();
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.reduce */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.reduce */
  function* ArrayProto_reduce([callbackfn = Value.undefined, initialValue]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const len = Q(yield* ToLength(O));
    if (!IsCallable(callbackfn)) {
      return Throw.TypeError('$1 is not a function', callbackfn);
    }
    if (len === 0 && initialValue === undefined) {
      return Throw.TypeError('Cannot reduce an empty array with no initial value');
    }
    let k = 0;
    let accumulator: Value = Value.undefined;
    if (initialValue !== undefined) {
      accumulator = initialValue;
    } else {
      let kPresent = false;
      while (kPresent === false && k < len) {
        const Pk = X(ToString(F(k)));
        if (kind === 'Array') {
          kPresent = Q(yield* HasProperty(O, Pk)) === Value.true;
        } else {
          kPresent = true;
        }
        if (kPresent === true) {
          accumulator = Q(yield* Get(O, Pk));
        }
        k += 1;
      }
      if (kPresent === false) {
        return Throw.TypeError('Cannot reduce an empty array with no initial value');
      }
    }
    while (k < len) {
      const Pk = X(ToString(F(k)));
      let kPresent;
      if (kind === 'Array') {
        kPresent = Q(yield* HasProperty(O, Pk));
      } else {
        kPresent = Value.true;
      }
      if (kPresent === Value.true) {
        const kValue = Q(yield* Get(O, Pk));
        accumulator = Q(yield* Call(callbackfn, Value.undefined, [accumulator, kValue, F(k), O]));
      }
      k += 1;
    }
    return accumulator;
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.reduceright */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.reduceright */
  function* ArrayProto_reduceRight([callbackfn = Value.undefined, initialValue]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const len = Q(yield* ToLength(O));
    if (!IsCallable(callbackfn)) {
      return Throw.TypeError('$1 is not a function', callbackfn);
    }
    if (len === 0 && initialValue === undefined) {
      return Throw.TypeError('Cannot reduce an empty array with no initial value');
    }
    let k = len - 1;
    let accumulator: Value = Value.undefined;
    if (initialValue !== undefined) {
      accumulator = initialValue;
    } else {
      let kPresent = false;
      while (kPresent === false && k >= 0) {
        const Pk = X(ToString(F(k)));
        if (kind === 'Array') {
          kPresent = Q(yield* HasProperty(O, Pk)) === Value.true;
        } else {
          kPresent = true;
        }
        if (kPresent === true) {
          accumulator = Q(yield* Get(O, Pk));
        }
        k -= 1;
      }
      if (kPresent === false) {
        return Throw.TypeError('Cannot reduce an empty array with no initial value');
      }
    }
    while (k >= 0) {
      const Pk = X(ToString(F(k)));
      let kPresent;
      if (kind === 'Array') {
        kPresent = Q(yield* HasProperty(O, Pk));
      } else {
        kPresent = Value.true;
      }
      if (kPresent === Value.true) {
        const kValue = Q(yield* Get(O, Pk));
        accumulator = Q(yield* Call(callbackfn, Value.undefined, [accumulator, kValue, F(k), O]));
      }
      k -= 1;
    }
    return accumulator;
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.reverse */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.reverse */
  function* ArrayProto_reverse(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const len = Q(yield* ToLength(O));
    if (kind === 'Array') Q(ValidateArrayMutation(O, { length: len,
      moves: [{ from: 0, to: len - 1, count: Math.floor(len / 2), reverse: true }] }));
    if (kind === 'Array') beginMutation(O, 'reverse', 0, len, len);
    const middle = Math.floor(len / 2);
    let lower = 0;
    while (lower !== middle) {
      const upper = len - lower - 1;
      const upperP = X(ToString(F(upper)));
      const lowerP = X(ToString(F(lower)));
      const lowerExists = Q(yield* HasProperty(O, lowerP));
      let lowerValue;
      let upperValue;
      if (lowerExists === Value.true) {
        lowerValue = Q(yield* Get(O, lowerP));
      }
      const upperExists = Q(yield* HasProperty(O, upperP));
      if (upperExists === Value.true) {
        upperValue = Q(yield* Get(O, upperP));
      }
      if (lowerExists === Value.true && upperExists === Value.true) {
        Q(yield* SetArrayMove(O, lowerP, upperValue as Value));
        Q(yield* SetArrayMove(O, upperP, lowerValue as Value));
      } else if (lowerExists === Value.false && upperExists === Value.true) {
        Q(yield* SetArrayMove(O, lowerP, upperValue as Value));
        Q(yield* DeletePropertyOrThrow(O, upperP));
      } else if (lowerExists === Value.true && upperExists === Value.false) {
        Q(yield* DeletePropertyOrThrow(O, lowerP));
        Q(yield* SetArrayMove(O, upperP, lowerValue as Value));
      } else {
        // no further action is required
      }
      lower += 1;
    }
    return O;
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.some */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.some */
  function* ArrayProto_some([callbackfn = Value.undefined, thisArg = Value.undefined]: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const O = Q(ToObject(thisValue));
    const direct = kind === 'Array' && collectArrayBounds(O);
    const len = direct ? TupleBackingLength(O) : Q(yield* ToLength(O));
    if (!IsCallable(callbackfn)) {
      return Throw.TypeError('$1 is not a function', callbackfn);
    }
    let k = 0;
    while (k < len) {
      if (direct) read(O, k, 'bounds');
      const Pk = X(ToString(F(k)));
      let kPresent;
      if (kind === 'Array') {
        kPresent = Q(yield* HasProperty(O, Pk));
      } else {
        kPresent = Value.true;
      }
      if (kPresent === Value.true) {
        const kValue = Q(yield* Get(O, Pk));
        const testResult = ToBoolean(Q(yield* Call(callbackfn, thisArg, [kValue, F(k), O])));
        if (testResult === Value.true) {
          return Value.true;
        }
      }
      k += 1;
    }
    if (direct) read(O, len, 'bounds');
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-array.prototype.tolocalestring */
  /** https://tc39.es/ecma262/#sec-%typedarray%.prototype.tolocalestring */
  function* ArrayProto_toLocaleString(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
    Q(Validate?.(thisValue));
    const array = Q(ToObject(thisValue));
    const len = Q(yield* ToLength(array));
    const separator = ',';
    let R = '';
    let k = 0;
    while (k < len) {
      if (k > 0) {
        R = `${R}${separator}`;
      }
      const kStr = X(ToString(F(k)));
      const nextElement = Q(yield* Get(array, kStr));
      if (nextElement !== Value.undefined && nextElement !== Value.null) {
        const S = Q(yield* ToString(Q(yield* Invoke(nextElement, Value('toLocaleString'))))).stringValue();
        R = `${R}${S}`;
      }
      k += 1;
    }
    return Value(R);
  }

  assignProps(realmRec, proto, [
    ['every', ArrayProto_every, 1],
    ['find', ArrayProto_find, 1],
    ['findIndex', ArrayProto_findIndex, 1],
    ['findLast', ArrayProto_findLast, 1],
    ['findLastIndex', ArrayProto_findLastIndex, 1],
    ['forEach', ArrayProto_forEach, 1],
    ['includes', ArrayProto_includes, 1],
    ['indexOf', ArrayProto_indexOf, 1],
    ['join', ArrayProto_join, 1],
    ['lastIndexOf', ArrayProto_lastIndexOf, 1],
    ['reduce', ArrayProto_reduce, 1],
    ['reduceRight', ArrayProto_reduceRight, 1],
    ['reverse', ArrayProto_reverse, 0],
    ['some', ArrayProto_some, 1],
    ['toLocaleString', ArrayProto_toLocaleString, 0],
  ]);
}

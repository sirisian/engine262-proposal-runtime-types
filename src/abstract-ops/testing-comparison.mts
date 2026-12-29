import { read } from '../reactivity/collector.mts';
import {
  BigIntValue,
  BooleanValue, UndefinedValue,
  SymbolValue,
  JSStringValue,
  NumberValue,
  ObjectValue,
  TypedNumberValue,
  Value,
  VectorValue,
  wellKnownSymbols,
  unwrapToNumber,
  Descriptor,
} from '../value.mts';
import { Q, X, type ValueEvaluator } from '../completion.mts';
import { SameType as SameTypeRecord } from '../type-system/relations.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { IsValueType, IsValueTypeClass, ValueFieldsOf } from '../type-system/layout.mts';
import { RuntimeTypeOf } from '../type-system/runtime.mts';
import { RequireSoAReferenceLive } from '../intrinsics/SoA.mts';
import { isRationalObject, rationalEquals, rationalSameWidth, rationalCompare } from '../intrinsics/Rational.mts';
import { isRangeObject } from '../intrinsics/Range.mts';
import { isComplexObject, complexSameValue, complexEquals } from '../intrinsics/Complex.mts';
import { isDecimalObject, decimalEquals, decimalSameValue, decimalCompare } from '../intrinsics/Decimal.mts';
import { isFloat128Object, float128SameValue, Float128ToBinary128 } from '../intrinsics/Float128.mts';
import { compare as float128Compare } from '../intrinsics/Float128Arithmetic.mts';
import { PlacementBackingOf, RequirePlacementLive } from './placement.mts';
import { OrdinaryObjectCreate, OrdinaryGetPrototypeOf } from './all.mts';
import { ReadonlyElementTargetOf, StampTypedArray } from './array-view.mts';
import { InstallValueClassPrivateMethods } from './function-operations.mts';
import {
  Assert,
  surroundingAgent,
  Get,
  ToBoolean,
  ToNumber,
  ToNumeric,
  ToPrimitive,
  StringToBigInt,
  isProxyExoticObject,
  isArrayExoticObject, R,
  SameType,
  type FunctionObject,
  type PropertyKeyValue,
  Throw,
  type PlainEvaluator,
  ArrayCreate, LengthOfArrayLike, CreateDataProperty, OrdinaryDefineOwnProperty,
} from '#self';

// This file covers abstract operations defined in
/** https://tc39.es/ecma262/#sec-testing-and-comparison-operations */

/** https://tc39.es/ecma262/#sec-requireobjectcoercible */
export function RequireObjectCoercible(argument: Value) {
  if (argument === Value.undefined) {
    return Throw.TypeError('Cannot convert $1 to object', 'undefined');
  }
  if (argument === Value.null) {
    return Throw.TypeError('Cannot convert $1 to object', 'null');
  }
  return undefined;
}

/** https://tc39.es/ecma262/#sec-isarray */
export function IsArray(argument: Value) {
  if (!(argument instanceof ObjectValue)) {
    return Value.false;
  }
  if (isArrayExoticObject(argument)) {
    return Value.true;
  }
  // #sec-readonly-span-type: a read-only handle IS the inline value it is
  // onto, read-only, so it is an array where that value is one.
  const viewedArray = surroundingAgent.feature('runtime-types') ? ReadonlyElementTargetOf(argument as unknown as object) : undefined;
  if (viewedArray !== undefined) {
    return IsArray(viewedArray);
  }
  if (isProxyExoticObject(argument)) {
    if (argument.ProxyHandler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'IsArray');
    }
    const target = argument.ProxyTarget;
    return IsArray(target);
  }
  return Value.false;
}

/** https://tc39.es/ecma262/#sec-iscallable */
export function IsCallable(argument: Value): argument is FunctionObject {
  if (!(argument instanceof ObjectValue)) {
    return false;
  }
  if ('Call' in argument) {
    return true;
  }
  return false;
}

/** https://tc39.es/ecma262/#sec-isconstructor */
export function IsConstructor(argument: Value): argument is FunctionObject {
  if (!(argument instanceof ObjectValue)) {
    return false;
  }
  if ('Construct' in argument) {
    return true;
  }
  return false;
}

/** https://tc39.es/ecma262/#sec-isextensible-o */
export function* IsExtensible(O: ObjectValue) {
  Assert(O instanceof ObjectValue);
  return yield* O.IsExtensible();
}

/** https://tc39.es/ecma262/#sec-isinteger */
export function IsIntegralNumber(argument: Value) {
  if (!(argument instanceof NumberValue)) {
    return Value.false;
  }
  if (argument.isNaN() || argument.isInfinity()) {
    return Value.false;
  }
  if (Math.floor(Math.abs(R(argument))) !== Math.abs(R(argument))) {
    return Value.false;
  }
  return Value.true;
}

/** https://tc39.es/ecma262/#sec-ispropertykey */
export function IsPropertyKey(argument: unknown): argument is PropertyKeyValue {
  if (argument instanceof JSStringValue) {
    return true;
  }
  if (argument instanceof SymbolValue) {
    return true;
  }
  return false;
}

/** https://tc39.es/ecma262/#sec-isregexp */
export function* IsRegExp(argument: Value): ValueEvaluator<BooleanValue> {
  if (!(argument instanceof ObjectValue)) {
    return Value.false;
  }
  const matcher = Q(yield* Get(argument, wellKnownSymbols.match));
  if (matcher !== Value.undefined) {
    return ToBoolean(matcher);
  }
  if ('RegExpMatcher' in argument) {
    return Value.true;
  }
  return Value.false;
}

/** https://tc39.es/ecma262/#sec-isstringprefix */
export function IsStringPrefix(p: JSStringValue, q: JSStringValue) {
  Assert(p instanceof JSStringValue);
  Assert(q instanceof JSStringValue);
  return q.stringValue().startsWith(p.stringValue());
}

// #sec-reactive-records. An immutable numeric payload can be represented
// by a distinct interpreter object. Conversely two equal mutable value
// copies can redirect later field reads to different backing locations.
export function SameStoredInput(x: Value, y: Value) {
  if (x === y) return true;
  if (x instanceof ObjectValue || y instanceof ObjectValue) {
    if (!(x instanceof ObjectValue && y instanceof ObjectValue)) return false;
    if (!isRationalObject(x) && !isComplexObject(x) && !isDecimalObject(x)
        && !isFloat128Object(x) && !isRangeObject(x)) return false;
  }
  return SameValue(x, y);
}

/** https://tc39.es/ecma262/#sec-samevalue */
// proposal-runtime-types #sec-value-types: a value type has no identity, so
// two typed numbers are the same value iff their Type Records are the same and
// their payloads match; a typed number is never the same value as a plain
// Number. Returns a verdict when at least one operand is typed, else null so
// the caller falls through to the ordinary Number path.
/**
 * proposal-runtime-types #sec-value-types: typed numbers have value-type identity.
 *
 * `zeroInsensitive` is what parts SameValue from SameValueZero for them. The
 * specification enumerates the SameValueZero equivalence classes with more than
 * one member as "the signed zeros, handled above for the Number type and EACH
 * BINARY FLOAT WIDTH, and the decimal cohorts" - so `float32(-0)` and
 * `float32(+0)` are ONE class, exactly as `-0` and `+0` are for Number, while
 * SameValue keeps them apart.
 *
 * This was one comparison serving both, on the reasoning that "a value type has
 * no separate zero identity ... there is no distinct -0 typed value here".
 * There is: `float32(-0)` is a value and `Object.is` tells it from `float32(0)`.
 * The consequence was that a typed negative zero and a typed positive zero were
 * two Map keys where the specification makes them one - and that is the relation
 * composite interning is defined over, so a composite would have stored a value
 * unequal to the one its own clause says it stores.
 */
function typedNumberIdentity(x: Value, y: Value, zeroInsensitive = false): boolean | null {
  const xt = x instanceof TypedNumberValue;
  const yt = y instanceof TypedNumberValue;
  if (!xt && !yt) {
    return null;
  }
  if (!xt || !yt) {
    return false;
  }
  if (!SameTypeRecord((x as TypedNumberValue).TypeRecord as TypeRecord, (y as TypedNumberValue).TypeRecord as TypeRecord)) {
    return false;
  }
  // A value of a type wider than 53 bits carries its payload exactly, and
  // #sec-integer-types gives such a type "exactly 2**N values" - so comparing
  // through a Number would make adjacent values equal, which is the identity
  // half of what a double backing costs. Both carry the same representation
  // here, since the type records already matched above.
  const xv = (x as TypedNumberValue).value;
  const yv = (y as TypedNumberValue).value;
  if (typeof xv === 'bigint' || typeof yv === 'bigint') {
    return (x as TypedNumberValue).bigintValue() === (y as TypedNumberValue).bigintValue(); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
  }
  // proposal-runtime-types: unwrap both to plain Numbers before the payload
  // comparison. A typed number is no longer a NumberValue, so it lacks the
  // isNaN/isFinite helpers Number::sameValue calls; unwrapToNumber gives a real
  // NumberValue with the same payload.
  const xn = unwrapToNumber(x as TypedNumberValue);
  const yn = unwrapToNumber(y as TypedNumberValue);
  if (zeroInsensitive) {
    return NumberValue.sameValueZero(xn, yn) === Value.true;
  }
  return NumberValue.sameValue(xn, yn) === Value.true;
}

/**
 * Two SIMD vectors, compared lane by lane.
 *
 * #sec-which-operations-each-family-defines gives the vector family `equal`, `sameValue` and
 * `sameValueZero`, "applied lane-wise", and a vector "is a value type ... it has no identity". So
 * two vectors of one type are `===` exactly when each lane is, are the same value to `Object.is`
 * when each lane is the same value, and are one key of a Map likewise. Nothing here asked the lanes:
 * a vector fell through to the comparison of two objects, so `v === w` was *false* for two vectors
 * holding the same lanes, and two instances of a value type class with a vector field were never
 * equal.
 *
 * A vector is never equal to a value that is not one, nor to a vector of another type.
 */
function vectorEquals(x: Value, y: Value, lane: (a: Value, b: Value) => boolean): boolean {
  if (!(x instanceof VectorValue) || !(y instanceof VectorValue)) {
    return false;
  }
  if (!SameTypeRecord(x.TypeRecord as TypeRecord, y.TypeRecord as TypeRecord) || x.lanes.length !== y.lanes.length) {
    return false;
  }
  return x.lanes.every((value, index) => lane(value, y.lanes[index]!));
}

/**
 * Two ranges, compared by what they are made of.
 *
 * #sec-ranges: "A range is a value type class over an ordered element type and a bound at each
 * endpoint it has". So two ranges are `===` exactly when they are of one shape and one element type
 * and each endpoint they carry is equal, as two instances of any value type class are when their
 * fields are. A range was compared as an object, so `0..<3 === 0..<3` was *false* and an equal range
 * was a second key of a Map.
 */
function rangeEquals(x: Value, y: Value, endpoint: (a: Value, b: Value) => boolean): boolean {
  if (!isRangeObject(x) || !isRangeObject(y)) {
    return false;
  }
  if (x.RangeStartBound !== y.RangeStartBound || x.RangeEndBound !== y.RangeEndBound) {
    return false;
  }
  if ((x.RangeStart === undefined) !== (y.RangeStart === undefined) || (x.RangeEnd === undefined) !== (y.RangeEnd === undefined)) {
    return false;
  }
  if ((x.RangeElementType === undefined) !== (y.RangeElementType === undefined)
    || (x.RangeElementType !== undefined && !SameTypeRecord(x.RangeElementType, y.RangeElementType!))) {
    return false;
  }
  return (x.RangeStart === undefined || endpoint(x.RangeStart, y.RangeStart!))
    && (x.RangeEnd === undefined || endpoint(x.RangeEnd, y.RangeEnd!));
}

export function SameValue(x: Value, y: Value): boolean {
  if (x instanceof VectorValue || y instanceof VectorValue) {
    return vectorEquals(x, y, SameValue);
  }
  if (surroundingAgent.feature('runtime-types') && (isRangeObject(x) || isRangeObject(y))) {
    return rangeEquals(x, y, SameValue);
  }
  // A VALUE TYPE CLASS compares by its fields here as it does at
  // `IsStrictlyEqual` and `SameValueZero`. #sec-value-types: "two values
  // of the same value type that are the same value are indistinguishable", and
  // `Object.is` is a way of asking whether two values are the same one.
  //
  // Those two were hooked and this was not, so `_a_ === _b_` answered *true*
  // for two field-equal instances while `Object.is(_a_, _b_)` answered *false*.
  // Nearly unreachable while assignment ALIASES - most comparisons are then of a
  // thing with itself - and reached immediately once assignment COPIES, which
  // #sec-value-type-copying requires and which is the change this accompanies.
  const asValueClass = valueClassEquals(x, y, false);
  if (asValueClass !== undefined) {
    return asValueClass;
  }
  // proposal-runtime-types (rational.md): a rational's identity is its canonical
  // value, so SameValue and SameValueZero compare it structurally, which is what
  // lets it serve as a Map or Set key by value.
  if (surroundingAgent.feature('runtime-types') && (isRationalObject(x) || isRationalObject(y))) {
    return isRationalObject(x) && isRationalObject(y) && rationalEquals(x, y) && rationalSameWidth(x, y);
  }
  // #sec-which-operations-each-family-defines gives the complex family equal,
  // sameValue and sameValueZero - and only those, since "the complex numbers
  // are not ordered". Compared over the PAIR, so two complexes of equal
  // components are one value and can serve as a Map or Set key.
  if (surroundingAgent.feature('runtime-types') && (isComplexObject(x) || isComplexObject(y))) {
    return isComplexObject(x) && isComplexObject(y) && sameComplexComponent(x, y) && complexSameValue(x, y);
  }
  // proposal-runtime-types (decimal.md): a decimal's identity is its COHORT
  // MEMBER. "SameValue distinguishes cohort members, so `Object.is(1.0, 1.00)`
  // is *false* for two `decimal128` values of different exponents, while
  // SameValueZero and `==` compare numerical value and find them equal."
  //
  // IEEE 754 draws the same distinction with `totalOrder` against
  // `compareQuietEqual`, so the two predicates here are the standard's two
  // rather than an invention of this proposal.
  // A float128 is the same value as another exactly when the stored pairs agree,
  // signed zeroes and NaN included - float128SameValue.
  if (surroundingAgent.feature('runtime-types') && (isFloat128Object(x) || isFloat128Object(y))) {
    return isFloat128Object(x) && isFloat128Object(y) && float128SameValue(x, y);
  }
  if (surroundingAgent.feature('runtime-types') && (isDecimalObject(x) || isDecimalObject(y))) {
    return isDecimalObject(x) && isDecimalObject(y) && x.DecimalWidth === y.DecimalWidth && decimalSameValue(x, y);
  }
  // proposal-runtime-types #sec-value-types: typed numbers have value-type identity.
  const typed = typedNumberIdentity(x, y);
  if (typed !== null) {
    return typed;
  }
  // If SameType(x, y) is false, return false.
  if (!SameType(x, y)) {
    return false;
  }
  // If x is a Number, then
  if (x instanceof NumberValue) {
    // a. Return Number::sameValue(x, y).
    return NumberValue.sameValue(x, y as NumberValue) === Value.true;
  }
  // 3. Return SameValueNonNumber(x, y).
  return SameValueNonNumber(x, y);
}

/** https://tc39.es/ecma262/#sec-samevaluezero */
/**
 * proposal-runtime-types #sec-equality-and-comparison and #value-type-class: the
 * identity of a value type is its VALUE, so two instances of a value type class
 * are equal exactly when their fields are, compared field by field.
 *
 * "That `===` compares a value type class field by field rather than by
 * reference is what makes a value type a value: two `Vector2` instances holding
 * the same coordinates are the same value, AND A `Map` KEYED ON THEM HAS ONE
 * ENTRY. This is the existing rule for a `uint8` and a String applied to an
 * aggregate, not a new one."
 *
 * Before this, both instances fell through to SameValueNonNumber - reference
 * identity - so `new Vector2() === new Vector2()` was *false* and a Map keyed on
 * them had two entries. The scalar and built-in aggregate value types (rational,
 * complex, decimal, and the typed numbers) each had a branch already; the
 * user-declared aggregate had none.
 *
 * WHICH CLASSES. A class is a value type class exactly where it has a layout,
 * which is the condition #sec-layout-finiteness states and the predicate
 * `IsSharableValueType` already computes for `shared`. A class with a String, an
 * object, or a dynamic-array field has no layout and keeps reference identity,
 * which is what makes this rule apply to the aggregates that are values and to
 * nothing else.
 *
 * FIELD BY FIELD RATHER THAN BYTE BY BYTE, though #sec-default-values observes
 * that two instances equal field by field "are also equal byte for byte". The
 * derivation runs one way only: a byte comparison would report `-0` and `+0` as
 * different when `===` says they are the same, and would report two NaNs with
 * differing bit patterns as the same when `===` says neither is. Padding being
 * zero-filled makes the two agree on the instances an engine allocates; the
 * float rules make them disagree on the values a program writes.
 *
 * SAME CLASS REQUIRED. Distinct classes are distinct types even when
 * structurally identical, so two layouts that happen to match are not one type
 * and their instances are not one value.
 *
 * _zero_ selects SameValueZero at the leaves rather than `===`, which is what a
 * `Map` key needs: a `Vector2` holding a NaN is findable, and one holding `-0`
 * pairs with one holding `+0`, exactly as a bare NaN or `-0` key does.
 */
/**
 * The `readonly` record a COPY of a value carries, given its source's.
 *
 * #sec-value-type-copying preserves the fields the class declares `readonly`,
 * each with the constructor that may assign it.
 *
 * It does not preserve a FREEZE. Freezing is an act on one object
 * (#sec-typed-classes: "makes every field of the instance `readonly` at run
 * time"), and a copy is another value, the reader's own: `const c = frozen;
 * c.n = 4` is a store to the copy. Carried over, the marker left a copy that
 * `Object.isFrozen` called unfrozen and that refused every store. So a frozen
 * field is copied as what its class declared it: `readonly` with its
 * constructor, or writable.
 *
 * One operation for both copies - the one a read or a bind takes
 * (CopyValueClassInstance) and the one a typed boundary takes
 * (CopyValueTypeInstance) - so the two cannot disagree about a frozen source.
 */
export function DeclaredReadonlyFieldsOf(recorded: Map<unknown, unknown> | undefined): Map<unknown, unknown> | undefined {
  if (recorded === undefined) {
    return undefined;
  }
  const kept = new Map<unknown, unknown>();
  for (const [key, by] of recorded) {
    const marker = by as { frozenReadonlyField?: boolean, declaredBy?: unknown };
    if (marker.frozenReadonlyField !== true) {
      kept.set(key, by);
    } else if (marker.declaredBy !== undefined) {
      kept.set(key, marker.declaredBy);
    }
  }
  return kept.size > 0 ? kept : undefined;
}

/**
 * A copy of _v_ where _v_ is an instance of a VALUE TYPE CLASS, or _v_ itself.
 *
 * #sec-typed-classes: "A typed class is a value type class when every one of its
 * fields has a type that is a value type. Instances ... are values in the sense
 * of #sec-value-types ... and ASSIGNING ONE COPIES IT."
 *
 * WHAT A COPY MUST CARRY, enumerated from an instance rather than assumed - four
 * attempts failed here, each losing a different thing:
 *
 *   - the FIELDS, taken from the LAYOUT so the copy holds what the storage holds
 *     rather than what a type record describes;
 *   - [[ConstructedBy]], the constructor list, which is what
 *     `OrdinaryPreventExtensions` and the sealing rules read;
 *   - [[TypedProperties]], the per-property type marks that make a store to a
 *     field check the field's declared type;
 *   - the PROTOTYPE, and the sealed state that #sec-typed-storage requires.
 *
 * Losing [[ConstructedBy]] and [[TypedProperties]] is what made an earlier copy
 * report the wrong `Reflect.typeOf`: an instance's nominal type is not derived
 * from its shape.
 *
 * The CALLER decides whether a copy is wanted. This operation cannot tell a
 * construction from a read, and #sec-value-type-copying makes that difference
 * decisive - construction builds in place and must NOT copy.
 */
export function* CopyValueClassInstance(v: Value): ValueEvaluator {
  if (!surroundingAgent.feature('runtime-types') || !(v instanceof ObjectValue)) {
    return v;
  }
  // #sec-readonly-span-type: a read-only handle is onto an inline element, and
  // a copy of it is a copy of that element - a value of its own, which the
  // reader may write.
  const viewed = ReadonlyElementTargetOf(v as unknown as object);
  if (viewed !== undefined) {
    // Only where a copy is made. A value this operation does not copy keeps its
    // handle: handing back the element itself would hand back the right to
    // write it.
    const copied = Q(yield* CopyValueClassInstance(viewed));
    return copied === viewed ? v : copied;
  }
  // A storage-backed source can be stale even when its layout has no fields.
  // Copying consumes the original borrow; it does not refresh its generation.
  Q(RequireSoAReferenceLive(v));
  const placed = PlacementBackingOf(v);
  if (placed !== undefined) {
    Q(RequirePlacementLive(placed));
  }
  // A fixed-length array of a value type, and a tuple of value types, are
  // value types (#sec-value-type-copying): the copy is of every element.
  const aggregate = Q(yield* copyValueAggregate(v));
  if (aggregate !== undefined) {
    return aggregate;
  }
  const t = RuntimeTypeOf(v);
  if (t.Kind !== 'nominal' || t.EnumMembers !== undefined || !IsValueTypeClass(t)) {
    return v;
  }
  // Its fields, by the layout where it has one and as declared where it has none
  // (ValueFieldsOf): a class with a `string` field is a value with no layout.
  const valueFields = ValueFieldsOf(t);
  if (valueFields === null) {
    return v;
  }
  const layout = { fields: valueFields };
  const source = v as unknown as {
    ConstructedBy?: unknown[],
    TypedProperties?: Map<unknown, object>,
    ReadonlyFields?: Map<unknown, unknown>,
    BrandTypeRecord?: TypeRecord,
  };
  // `OrdinaryGetPrototypeOf`, NOT `v.GetPrototypeOf()`: the slot is a GENERATOR
  // method (`* GetPrototypeOf()`), so calling it directly yields a generator
  // object rather than the prototype - and `RuntimeTypeOf` finds a class
  // instance's nominal type "by walking the prototype chain to a constructor
  // with an associated class Type Object", so a junk prototype loses the type
  // silently. `Get` is a generator for the same reason and is called through its
  // abstract operation just below.
  const copy = OrdinaryObjectCreate(OrdinaryGetPrototypeOf(v as never) as ObjectValue, []);
  const target = copy as unknown as {
    ConstructedBy?: unknown[],
    TypedProperties?: Map<unknown, object>,
    ReadonlyFields?: Map<unknown, unknown>,
  };
  if (source.ConstructedBy !== undefined) {
    target.ConstructedBy = [...source.ConstructedBy];
  }
  if (source.TypedProperties !== undefined) {
    target.TypedProperties = new Map(source.TypedProperties);
  }
  // #sec-value-type-copying preserves the declaring constructor's readonly
  // fields, and not a freeze: see DeclaredReadonlyFieldsOf.
  const kept = DeclaredReadonlyFieldsOf(source.ReadonlyFields);
  if (kept !== undefined) {
    target.ReadonlyFields = kept;
  }
  if (source.BrandTypeRecord !== undefined) {
    Object.defineProperty(copy, 'BrandTypeRecord', {
      value: source.BrandTypeRecord, enumerable: false, configurable: true,
    });
  }
  // PRIVATE state, which is not reachable through Get and lives in
  // [[PrivateElements]] instead. A private FIELD holds its own value and is
  // copied; a private METHOD or ACCESSOR belongs to the class and is shared by
  // every instance, so the record is carried across as it stands rather than
  // duplicated - copying a method would give the copy a second function object
  // for one declaration.
  //
  // This bailed out entirely before, leaving a value type class with any private
  // field aliasing. Bailing was the right conservative answer while the private
  // path was unwritten - a copy missing half its state is worse than none - and
  // it is written now.
  const sourcePrivate = (v as unknown as { PrivateElements?: { Key: unknown, Kind: string, Value?: Value }[] }).PrivateElements;
  if (sourcePrivate !== undefined && sourcePrivate.length > 0) {
    const targetPrivate = (copy as unknown as { PrivateElements: unknown[] }).PrivateElements;
    for (const element of sourcePrivate) {
      if (element.Kind === 'field') {
        const field = Object.assign(Object.create(Object.getPrototypeOf(element) as object), element);
        if (element.Value !== undefined) {
          read(v, element.Key);
          field.Value = Q(yield* CopyValueClassInstance(element.Value));
        }
        targetPrivate.push(field);
      } else {
        targetPrivate.push(element);
      }
    }
  }
  for (const field of layout.fields) {
    // A private field's storage was copied above; it has no property to read.
    // A field with a computed SYMBOL key is a property like any other, and is
    // copied with the rest: `class B { [Symbol.dispose]: uint8; }` lost it at
    // every copy, since a key that is not a string was taken for a private one.
    const fieldKey = field.key as unknown;
    if (typeof fieldKey !== 'string' && !(fieldKey instanceof SymbolValue)) {
      continue;
    }
    const key = typeof fieldKey === 'string' ? Value(fieldKey) : fieldKey;
    X(copy.DefineOwnProperty(key, Descriptor({
      Value: Q(yield* CopyValueClassInstance(Q(yield* Get(v, key)))),
      Writable: Value.true,
      Enumerable: Value.true,
      Configurable: Value.false,
    })));
  }
  X(copy.PreventExtensions());
  return copy;
}

/**
 * A value AGGREGATE: a fixed-length array whose element is a value type, or a
 * tuple each of whose positions is one. Such an array is a value type - "a
 * fixed-length array of a value type" is named where the specification lists
 * the value types, and the design says "a tuple of value types is itself a
 * value type laid out contiguously" - so it is copied where a value type is
 * copied, compared as one is, and cannot be held weakly.
 *
 * ~undefined~ for every other object: a dynamic array, which owns storage
 * reached by reference, and an array or tuple with a position that is a
 * reference.
 */
type AggregateStorage = {
  TypedElement?: TypeRecord,
  TypedExtent?: number,
  TypedTuple?: {
    Positions: readonly TypeRecord[], Rest: TypeRecord | undefined, Suffix?: readonly TypeRecord[], Conjuncts?: readonly unknown[],
  },
};

/** What a value aggregate is made of: a tuple's positions, or a fixed array's element and extent. */
export type ValueAggregate = { readonly Positions: readonly TypeRecord[] } | { readonly Element: TypeRecord, readonly Extent: number };

export function ValueAggregateOf(v: Value): ValueAggregate | undefined {
  if (!surroundingAgent.feature('runtime-types') || !(v instanceof ObjectValue)) {
    return undefined;
  }
  const slots = v as unknown as AggregateStorage;
  // Read from the storage the array carries, and not from its reported type:
  // a tuple's positions are in [[TypedTuple]].
  const shape = slots.TypedTuple;
  if (shape !== undefined) {
    if (shape.Rest !== undefined || shape.Conjuncts !== undefined || (shape.Suffix?.length ?? 0) > 0 || shape.Positions.length === 0) {
      return undefined;
    }
    return shape.Positions.every((position) => IsValueType(position)) ? { Positions: shape.Positions } : undefined;
  }
  if (slots.TypedElement !== undefined && typeof slots.TypedExtent === 'number') {
    return IsValueType(slots.TypedElement) ? { Element: slots.TypedElement, Extent: slots.TypedExtent } : undefined;
  }
  return undefined;
}

function* copyValueAggregate(v: ObjectValue): PlainEvaluator<ObjectValue | undefined> {
  if (ValueAggregateOf(v) === undefined) {
    return undefined;
  }
  const slots = v as unknown as AggregateStorage;
  const length = Q(yield* LengthOfArrayLike(v));
  const copy = X(ArrayCreate(length, OrdinaryGetPrototypeOf(v as never) as ObjectValue));
  // The array holds the elements. Its value class and its bases supply the
  // private methods, with the private names of these particular class evaluations.
  for (const constructor of v.ConstructedBy) {
    if ((constructor as { ValueArrayBase?: TypeRecord | null }).ValueArrayBase) {
      copy.ConstructedBy.push(constructor);
    }
  }
  InstallValueClassPrivateMethods(copy);
  for (let index = 0; index < length; index += 1) {
    const key = Value(String(index));
    // "The copy is of the value's layout ...; it runs no constructor and no
    // field initializer" - and no accessor. An element is read from its own
    // data property, so copying runs no code of the program's. A position
    // that is not a data property is storage already damaged from outside the
    // language; it is carried over as it stands and not read.
    const own = Q(yield* v.GetOwnProperty(key));
    if (own instanceof UndefinedValue) {
      continue;
    }
    if (own.Value === undefined) {
      X(OrdinaryDefineOwnProperty(copy as never, key, own));
      continue;
    }
    X(CreateDataProperty(copy, key, Q(yield* CopyValueClassInstance(own.Value))));
  }
  // The copy is storage of the same type: it keeps the element type, the
  // extent and the positions, and is the holder's own.
  const target = copy as unknown as AggregateStorage;
  if (slots.TypedTuple !== undefined) {
    target.TypedTuple = slots.TypedTuple;
  }
  if (slots.TypedElement !== undefined) {
    StampTypedArray(copy, slots.TypedElement);
  }
  if (slots.TypedExtent !== undefined) {
    target.TypedExtent = slots.TypedExtent;
  }
  return copy;
}

/** Two value aggregates are the same value when they are one type and their elements are, position by position. */
function valueAggregateEquals(x: ObjectValue, y: ObjectValue, zero: boolean): boolean | undefined {
  const xa = ValueAggregateOf(x);
  if (xa === undefined) {
    return undefined;
  }
  const ya = ValueAggregateOf(y);
  if (ya === undefined) {
    return undefined;
  }
  // Distinct types are distinct values: a `[2].<uint8>` is not a `[uint8, uint8]`.
  if ('Positions' in xa) {
    if (!('Positions' in ya) || xa.Positions.length !== ya.Positions.length
        || !xa.Positions.every((position, index) => SameTypeRecord(position, ya.Positions[index]))) {
      return false;
    }
  } else if ('Positions' in ya || xa.Extent !== ya.Extent || !SameTypeRecord(xa.Element, ya.Element)) {
    return false;
  }
  const length = 'Positions' in xa ? xa.Positions.length : xa.Extent;
  for (let index = 0; index < length; index += 1) {
    const key = Value(String(index));
    const element = 'Positions' in xa ? xa.Positions[index] : xa.Element;
    if (!fieldEquals(X(Get(x, key)), X(Get(y, key)), element, zero)) {
      return false;
    }
  }
  return true;
}

function valueClassEquals(x: Value, y: Value, zero: boolean): boolean | undefined {
  if (!surroundingAgent.feature('runtime-types')
      || !(x instanceof ObjectValue) || !(y instanceof ObjectValue)) {
    return undefined;
  }
  // #sec-value-types: "the identity of a value type is its value". A fixed
  // array or tuple of value types is compared as a value type class is.
  const asAggregate = valueAggregateEquals(x, y, zero);
  if (asAggregate !== undefined) {
    return asAggregate;
  }
  // A callable is never a value-class instance, and RuntimeTypeOf of one now
  // derives its signature - not a cost to pay on every
  // `===` between two functions, nor one that can be paid at all while the
  // realm is still being built and no execution context exists.
  if (IsCallable(x) || IsCallable(y)) {
    return undefined;
  }
  const xt = RuntimeTypeOf(x);
  const yt = RuntimeTypeOf(y);
  if (xt.Kind !== 'nominal' || yt.Kind !== 'nominal' || xt.EnumMembers !== undefined) {
    return undefined;
  }
  // Value-ness is asked of IsValueTypeClass, not inferred from having a layout.
  // A reference field has a WIDTH, so its holder has a layout while being no
  // value type: `class R { o: object | null; }` was compared field by field and
  // two fresh instances came out equal, where a type with identity must not.
  if (!IsValueTypeClass(xt)) {
    return undefined;
  }
  const valueFields = ValueFieldsOf(xt);
  if (valueFields === null) {
    return undefined;
  }
  const layout = { fields: valueFields };
  // Distinct classes are distinct types: two matching layouts are not one type.
  if (!SameTypeRecord(xt, yt)) {
    return false;
  }
  for (const field of layout.fields) {
    // A symbol-keyed field is a field of the value, and is compared.
    const fieldKey = field.key as unknown;
    if (typeof fieldKey !== 'string' && !(fieldKey instanceof SymbolValue)) {
      continue;
    }
    const key = typeof fieldKey === 'string' ? Value(fieldKey) : fieldKey;
    const xv = X(Get(x, key));
    const yv = X(Get(y, key));
    if (!fieldEquals(xv, yv, field.type, zero)) {
      return false;
    }
  }
  return true;
}

/**
 * Compare one field, by its DECLARED type rather than by what the values happen
 * to be.
 *
 * "a value type field recursively and structurally, a fixed-length array field
 * element by element, since it's inline storage, and a reference field by
 * identity."
 *
 * The fixed-extent array is the case that needs saying. Its field holds an Array
 * object, and comparing two of those the ordinary way is reference identity - so
 * a class with a `[4].<uint32>` field was unequal to a copy of itself, which is
 * the one shape where "field by field" alone gives the wrong answer. The array
 * is INLINE STORAGE in the layout, not a reference the class points at, so its
 * elements are as much part of the value as a scalar field is.
 *
 * A DYNAMIC array field does not arise: it has no layout, so a class holding one
 * is not a value type class and never reaches here.
 */
function fieldEquals(xv: Value, yv: Value, t: TypeRecord, zero: boolean): boolean {
  if (t.Kind === 'array' && typeof (t as { Extent?: unknown }).Extent === 'number') {
    const extent = (t as { Extent: number }).Extent;
    const element = (t as { Element: TypeRecord }).Element;
    if (!(xv instanceof ObjectValue) || !(yv instanceof ObjectValue)) {
      return zero ? SameValueZero(xv, yv) : IsStrictlyEqual(xv, yv);
    }
    for (let i = 0; i < extent; i += 1) {
      const k = Value(String(i));
      if (!fieldEquals(X(Get(xv, k)), X(Get(yv, k)), element, zero)) {
        return false;
      }
    }
    return true;
  }
  if (t.Kind === 'tuple' && xv instanceof ObjectValue && yv instanceof ObjectValue) {
    const elements = (t as unknown as { Elements: readonly { Type: TypeRecord }[] }).Elements;
    for (let i = 0; i < elements.length; i += 1) {
      const k = Value(String(i));
      if (!fieldEquals(X(Get(xv, k)), X(Get(yv, k)), elements[i].Type, zero)) {
        return false;
      }
    }
    return true;
  }
  return zero ? SameValueZero(xv, yv) : IsStrictlyEqual(xv, yv);
}

export function SameValueZero(x: Value, y: Value): boolean {
  if (x instanceof VectorValue || y instanceof VectorValue) {
    return vectorEquals(x, y, SameValueZero);
  }
  if (surroundingAgent.feature('runtime-types') && (isRangeObject(x) || isRangeObject(y))) {
    return rangeEquals(x, y, SameValueZero);
  }
  const asValueClass = valueClassEquals(x, y, true);
  if (asValueClass !== undefined) {
    return asValueClass;
  }
  // proposal-runtime-types (rational.md): a rational's identity is its canonical
  // value, so SameValue and SameValueZero compare it structurally, which is what
  // lets it serve as a Map or Set key by value.
  if (surroundingAgent.feature('runtime-types') && (isRationalObject(x) || isRationalObject(y))) {
    return isRationalObject(x) && isRationalObject(y) && rationalEquals(x, y) && rationalSameWidth(x, y);
  }
  // #sec-which-operations-each-family-defines gives the complex family equal,
  // sameValue and sameValueZero - and only those, since "the complex numbers
  // are not ordered". Compared over the PAIR, so two complexes of equal
  // components are one value and can serve as a Map or Set key.
  if (surroundingAgent.feature('runtime-types') && (isComplexObject(x) || isComplexObject(y))) {
    return isComplexObject(x) && isComplexObject(y) && sameComplexComponent(x, y) && complexSameValue(x, y);
  }
  // proposal-runtime-types (decimal.md): SameValueZero compares a decimal's
  // NUMERICAL VALUE, so `1.0` and `1.00` are ONE Map key where `Object.is`
  // tells them apart. This is the split Java's `BigDecimal` famously does NOT
  // make - its `equals` compares scale while `compareTo` does not, so a HashSet
  // and a TreeSet disagree about how many elements it holds - and avoiding that
  // is the reason the two predicates differ here.
  // SameValueZero for a float128: the zeroes are one value, and so is NaN.
  if (surroundingAgent.feature('runtime-types') && (isFloat128Object(x) || isFloat128Object(y))) {
    if (!isFloat128Object(x) || !isFloat128Object(y)) return false;
    if (x.Float128Class === 'nan' || y.Float128Class === 'nan') return x.Float128Class === y.Float128Class;
    return float128Compare(Float128ToBinary128(x), Float128ToBinary128(y)) === 0;
  }
  if (surroundingAgent.feature('runtime-types') && (isDecimalObject(x) || isDecimalObject(y))) {
    // SameValueZero keeps a NaN as one key, as it does a Number's.
    return isDecimalObject(x) && isDecimalObject(y) && x.DecimalWidth === y.DecimalWidth
      && (decimalEquals(x, y) || (x.DecimalSpecial === 'NaN' && y.DecimalSpecial === 'NaN'));
  }
  // proposal-runtime-types #sec-value-types: typed numbers have value-type identity, and
  // SameValueZero compares NUMERICAL VALUE within a type where SameValue
  // distinguishes representations - so a typed signed zero pairs with its
  // opposite here and not there.
  const typed = typedNumberIdentity(x, y, true);
  if (typed !== null) {
    return typed;
  }
  // 1. If SameType(x, y) is false, return false.
  if (!SameType(x, y)) {
    return false;
  }
  // 2. If x is a Number, then
  if (x instanceof NumberValue) {
    // a. Return Number::sameValueZero(x, y).
    return NumberValue.sameValueZero(x, y as NumberValue) === Value.true;
  }
  // 3. Return SameValueNonNumber(x, y).
  return SameValueNonNumber(x, y);
}

/** https://tc39.es/ecma262/#sec-samevaluenonnumber */
export function SameValueNonNumber(x: Value, y: Value): boolean {
  Assert(SameType(x, y));

  if (x === Value.undefined || x === Value.null) {
    return true;
  }

  if (x instanceof BigIntValue) {
    return BigIntValue.equal(x, y as BigIntValue) === Value.true;
  }

  if (x instanceof JSStringValue) {
    return x.stringValue() === (y as JSStringValue).stringValue();
  }

  if (x instanceof BooleanValue) {
    // Compare the VALUE, not the object: a Boolean
    // carrying a Type Record is not one of the two singletons, and comparing by
    // identity made `B(true) === true` answer false.
    return x.booleanValue() === (y as BooleanValue).booleanValue();
    return false;
  }
  return x === y;
}

/** https://tc39.es/ecma262/#sec-islessthan */
export function* IsLessThan(x: Value, y: Value, LeftFirst = true): ValueEvaluator<BooleanValue | UndefinedValue> {
  // proposal-runtime-types #sec-which-operations-each-family-defines: the
  // complex family does NOT define lessThan, "since the complex numbers are not
  // ordered", and the operator table says its comparison is "equality only". So
  // every relational operator is a type error rather than an answer - without
  // this `complex(3,4) < complex(1,2)` reported *false*, which is an ordering
  // claim the type has no basis for.
  if (surroundingAgent.feature('runtime-types') && (isComplexObject(x) || isComplexObject(y))) {
    return Throw.TypeError('the complex numbers are not ordered, so this operator is not defined for a complex');
  }
  // proposal-runtime-types (rational.md): rationals have an exact total order by
  // cross-multiplication with positive denominators, so the comparison never
  // rounds and never converts the operands.
  if (surroundingAgent.feature('runtime-types') && isRationalObject(x) && isRationalObject(y)) {
    return rationalCompare(x, y) < 0 ? Value.true : Value.false;
  }
  // proposal-runtime-types (decimal.md): a decimal comparison is over NUMERICAL
  // VALUE, so `1.0 < 1.00` is false as `1.0 == 1.00` is true - the cohort is
  // invisible to the order, which is IEEE's `compareQuietLess` against its
  // `totalOrder`.
  // lessThan for two float128 values; undefined where either is NaN, as for Numbers.
  if (surroundingAgent.feature('runtime-types') && isFloat128Object(x) && isFloat128Object(y)) {
    const c = float128Compare(Float128ToBinary128(x), Float128ToBinary128(y));
    return c === undefined ? Value.undefined : (c < 0 ? Value.true : Value.false);
  }
  if (surroundingAgent.feature('runtime-types') && isDecimalObject(x) && isDecimalObject(y)) {
    const order = decimalCompare(x, y);
    // A decimal NaN is unordered, as a Number's is.
    if (order === undefined) {
      return Value.undefined;
    }
    return order < 0 ? Value.true : Value.false;
  }
  let px;
  let py;
  // 1. If the LeftFirst flag is true, then
  if (LeftFirst === true) {
    // a. Let px be ? ToPrimitive(x, number).
    px = Q(yield* ToPrimitive(x, 'number'));
    // b. Let py be ? ToPrimitive(y, number).
    py = Q(yield* ToPrimitive(y, 'number'));
  } else {
    // a. NOTE: The order of evaluation needs to be reversed to preserve left to right evaluation.
    // b. Let py be ? ToPrimitive(y, number).
    py = Q(yield* ToPrimitive(y, 'number'));
    // c. Let px be ? ToPrimitive(x, number).
    px = Q(yield* ToPrimitive(x, 'number'));
  }
  // 3. If Type(px) is String and Type(py) is String, then
  if (px instanceof JSStringValue && py instanceof JSStringValue) {
    // a. If IsStringPrefix(py, px) is true, return false.
    if (IsStringPrefix(py, px)) {
      return Value.false;
    }
    // b. If IsStringPrefix(px, py) is true, return true.
    if (IsStringPrefix(px, py)) {
      return Value.true;
    }
    // c. Let k be the smallest nonnegative integer such that the code unit at index k within px
    //    is different from the code unit at index k within py. (There must be such a k, for
    //    neither String is a prefix of the other.)
    let k = 0;
    while (true) {
      if (px.stringValue()[k] !== py.stringValue()[k]) {
        break;
      }
      k += 1;
    }
    // d. Let m be the integer that is the numeric value of the code unit at index k within px.
    const m = px.stringValue().charCodeAt(k);
    // e. Let n be the integer that is the numeric value of the code unit at index k within py.
    const n = py.stringValue().charCodeAt(k);
    // f. If m < n, return true. Otherwise, return false.
    if (m < n) {
      return Value.true;
    } else {
      return Value.false;
    }
  } else {
    // a. If Type(px) is BigInt and Type(py) is String, then
    if (px instanceof BigIntValue && py instanceof JSStringValue) {
      // i. Let ny be StringToBigInt(py).
      const ny = StringToBigInt(py);
      // ii. If ny is undefined, return undefined.
      if (ny === undefined) {
        return Value.undefined;
      }
      // iii. Return BigInt::lessThan(px, ny).
      return BigIntValue.lessThan(px, ny);
    }
    // b. If Type(px) is String and Type(py) is BigInt, then
    if (px instanceof JSStringValue && py instanceof BigIntValue) {
      // i. Let ny be StringToBigInt(py).
      const nx = StringToBigInt(px);
      // ii. If ny is undefined, return undefined.
      if (nx === undefined) {
        return Value.undefined;
      }
      // iii. Return BigInt::lessThan(px, ny).
      return BigIntValue.lessThan(nx, py);
    }
    // proposal-runtime-types: a WIDE integer type's payload is exact, and the
    // ordering must be too. `ToNumeric` below turns a typed number into a
    // Number, which for a wide type collapses `2^53 + 1` onto `2^53`, so
    // `uint64(2^53) < uint64(2^53 + 1)` answered *false* while `===` between
    // the same two values correctly answered *false* and `+` between them was
    // exact. The same exact read `IsLooselyEqual` uses, and a mathematical
    // comparison that is exact across a Number and a BigInt; a NaN orders
    // against nothing, which is `undefined` here as it is in step e.
    if (surroundingAgent.feature('runtime-types')
        && (px instanceof TypedNumberValue || py instanceof TypedNumberValue)) {
      const xm = mathematicalValueForLooseEquality(px);
      const ym = mathematicalValueForLooseEquality(py);
      if (xm !== undefined && ym !== undefined) {
        const ordered = lessThanMathematical(xm, ym);
        return ordered === undefined ? Value.undefined : (ordered ? Value.true : Value.false);
      }
    }
    // c. Let nx be ? ToNumeric(px). NOTE: Because px and py are primitive values evaluation order is not important.
    const nx = Q(yield* ToNumeric(px));
    // d. Let ny be ? ToNumeric(py).
    const ny = Q(yield* ToNumeric(py));
    // e. If Type(nx) is the same as Type(ny), return Type(nx)::lessThan(nx, ny).
    if (SameType(nx, ny)) {
      if (nx instanceof NumberValue) {
        return NumberValue.lessThan(nx, ny as NumberValue);
      } else {
        Assert(nx instanceof BigIntValue);
        return BigIntValue.lessThan(nx, ny as BigIntValue);
      }
    }
    // f. Assert: Type(nx) is BigInt and Type(ny) is Number, or Type(nx) is Number and Type(ny) is BigInt.
    Assert((nx instanceof BigIntValue && ny instanceof NumberValue) || (nx instanceof NumberValue && ny instanceof BigIntValue));
    // g. If nx or ny is NaN, return undefined.
    if ((nx.isNaN && nx.isNaN()) || (ny.isNaN && ny.isNaN())) {
      return Value.undefined;
    }
    // h. If nx is -∞ or ny is +∞, return true.
    if ((nx instanceof NumberValue && R(nx) === -Infinity) || (ny instanceof NumberValue && R(ny) === +Infinity)) {
      return Value.true;
    }
    // i. If nx is +∞ or ny is -∞, return false.
    if ((nx instanceof NumberValue && R(nx) === +Infinity) || (ny instanceof NumberValue && R(ny) === -Infinity)) {
      return Value.false;
    }
    // j. If the mathematical value of nx is less than the mathematical value of ny, return true; otherwise return false.
    const a = R(nx);
    const b = R(ny);
    return a < b ? Value.true : Value.false;
  }
}

/** https://tc39.es/ecma262/#sec-islooselyequal */
/**
 * proposal-runtime-types: the mathematical value of a numeric operand for the
 * loose equality above, or undefined when the operand is not numeric (a String,
 * Boolean, or Object keeps the ordinary algorithm's coercion steps).
 *
 * A WIDE integer type carries its payload as a BigInt, and that payload is read
 * EXACTLY. This used to read every typed number through `numberValue()`, on the
 * assumption - recorded in the comment that stood here - that "a typed number
 * always carries a Number payload, wide integer types included". It does not,
 * and had not for some time: `IsStrictlyEqual` compares wide payloads as
 * BigInts, and the arithmetic reads them through `payloadExact`. So `===`,
 * `+` and `String()` all saw `2^53 + 1` exactly while `==` collapsed it to a
 * double and answered `uint64(2^53) == uint64(2^53 + 1)` with *true*.
 * `sameMathematicalValue` below already compares a Number against a BigInt
 * exactly, so returning the BigInt is the whole fix for `==`, `!=`, and the
 * mixed comparisons against a plain Number or BigInt.
 */
/** Two complex values of one component type - `complex64`, `complex128`, `complex`. */
function sameComplexComponent(x: { ComplexComponent: unknown }, y: { ComplexComponent: unknown }): boolean {
  const name = (c: unknown) => (c && typeof c === 'object' ? (c as { Name?: string }).Name : undefined) ?? 'number';
  return name(x.ComplexComponent) === name(y.ComplexComponent);
}

/** A value of one of the proposal's numeric types, beside the host's Number and BigInt. */
function isProposalNumeric(v: Value): boolean {
  return v instanceof TypedNumberValue || isDecimalObject(v) || isRationalObject(v) || isFloat128Object(v) || isComplexObject(v);
}

/** A numeric value's exact mathematical value: a fraction, NaN, an infinity, or a complex pair of them. */
export type ExactNumeric =
  | { kind: 'finite', n: bigint, d: bigint }
  | { kind: 'nan' }
  | { kind: 'infinity', sign: 1 | -1 }
  | { kind: 'complex', re: ExactNumeric, im: ExactNumeric };

function exactOfDouble(x: number): ExactNumeric {
  if (Number.isNaN(x)) return { kind: 'nan' };
  if (!Number.isFinite(x)) return { kind: 'infinity', sign: x > 0 ? 1 : -1 };
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const biased = Number((bits >> 52n) & 0x7ffn);
  const m = (biased === 0 ? 0n : 1n << 52n) | (bits & ((1n << 52n) - 1n));
  const e = (biased === 0 ? 1 : biased) - 1075;
  const sign = (bits >> 63n) === 1n ? -1n : 1n;
  return e >= 0 ? { kind: 'finite', n: sign * (m << BigInt(e)), d: 1n } : { kind: 'finite', n: sign * m, d: 1n << BigInt(-e) };
}

export function exactNumericValue(v: Value): ExactNumeric | undefined {
  if (v instanceof TypedNumberValue) {
    return typeof (v as TypedNumberValue).value === 'bigint'
      ? { kind: 'finite', n: (v as TypedNumberValue).bigintValue(), d: 1n } // eslint-disable-line @engine262/mathematical-value -- a typed integer's exact value
      : exactOfDouble((v as TypedNumberValue).numberValue()); // eslint-disable-line @engine262/mathematical-value -- the exact binary value is what is compared
  }
  if (v instanceof BigIntValue) {
    return { kind: 'finite', n: R(v as BigIntValue), d: 1n };
  }
  if (v instanceof NumberValue) {
    return exactOfDouble(R(v));
  }
  if (isDecimalObject(v)) {
    if (v.DecimalSpecial !== undefined) {
      return v.DecimalSpecial === 'NaN' ? { kind: 'nan' } : { kind: 'infinity', sign: v.DecimalSpecial === 'Infinity' ? 1 : -1 };
    }
    const e = v.DecimalExponent;
    return e >= 0
      ? { kind: 'finite', n: v.DecimalSignificand * 10n ** BigInt(e), d: 1n }
      : { kind: 'finite', n: v.DecimalSignificand, d: 10n ** BigInt(-e) };
  }
  if (isRationalObject(v)) {
    return { kind: 'finite', n: v.RationalNumerator, d: v.RationalDenominator };
  }
  if (isFloat128Object(v)) {
    const b = Float128ToBinary128(v);
    if (b.cls === 'nan') return { kind: 'nan' };
    if (b.cls === 'infinity') return { kind: 'infinity', sign: b.sign };
    return b.exp >= 0 ? { kind: 'finite', n: b.sig << BigInt(b.exp), d: 1n } : { kind: 'finite', n: b.sig, d: 1n << BigInt(-b.exp) };
  }
  if (isComplexObject(v)) {
    return { kind: 'complex', re: exactOfDouble(v.ComplexReal), im: exactOfDouble(v.ComplexImaginary) };
  }
  return undefined;
}

const exactZero: ExactNumeric = { kind: 'finite', n: 0n, d: 1n };
export function exactNumericEquals(a: ExactNumeric, b: ExactNumeric): boolean {
  if (a.kind === 'complex' || b.kind === 'complex') {
    const [ar, ai] = a.kind === 'complex' ? [a.re, a.im] : [a, exactZero];
    const [br, bi] = b.kind === 'complex' ? [b.re, b.im] : [b, exactZero];
    return exactNumericEquals(ar, br) && exactNumericEquals(ai, bi);
  }
  if (a.kind === 'nan' || b.kind === 'nan') return false;
  if (a.kind === 'infinity' || b.kind === 'infinity') return a.kind === b.kind && (a as { sign: number }).sign === (b as { sign: number }).sign;
  return a.n * b.d === b.n * a.d;
}

function mathematicalValueForLooseEquality(v: Value): number | bigint | undefined {
  if (v instanceof TypedNumberValue) {
    if (typeof (v as TypedNumberValue).value === 'bigint') {
      return (v as TypedNumberValue).bigintValue(); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
    }
    return (v as TypedNumberValue).numberValue(); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
  }
  if (v instanceof NumberValue) {
    return R(v as NumberValue);
  }
  if (v instanceof BigIntValue) {
    return R(v as BigIntValue);
  }
  return undefined;
}

/**
 * Exact mathematical ordering, including across a Number and a BigInt.
 * `undefined` where either side is NaN, matching what IsLessThan returns for
 * an unordered pair.
 */
function lessThanMathematical(a: number | bigint, b: number | bigint): boolean | undefined {
  if (typeof a === 'number' && Number.isNaN(a)) {
    return undefined;
  }
  if (typeof b === 'number' && Number.isNaN(b)) {
    return undefined;
  }
  if (typeof a === typeof b) {
    return a < b;
  }
  // One of each. An infinite Number orders past every BigInt; a finite one is
  // compared exactly by taking its integer part to a BigInt and, where it had a
  // fraction, breaking the tie the way the fraction does.
  const n = typeof a === 'number' ? a : (b as number);
  const big = typeof a === 'bigint' ? a : (b as bigint);
  const nIsLeft = typeof a === 'number';
  if (!Number.isFinite(n)) {
    return nIsLeft ? n < 0 : n > 0;
  }
  const whole = BigInt(Math.trunc(n));
  const frac = n - Math.trunc(n);
  if (nIsLeft) {
    return whole < big || (whole === big && frac < 0);
  }
  return big < whole || (big === whole && frac > 0);
}

export function* IsLooselyEqual(x: Value, y: Value): PlainEvaluator<boolean> {
  // proposal-runtime-types (spec, the equality operators): `==` and `!=` between
  // typed values, and between a typed value and a plain Number or BigInt, compare
  // MATHEMATICAL values, so `uint8(1) == uint16(1)` is true even though
  // `uint8(1) === uint16(1)` is false. `===` keeps identity semantics and the
  // values of distinct value types are distinct, while equality asks a question
  // and produces a Boolean whatever its operands' types, so it has no result type
  // to fix and no information to lose by answering. Arithmetic across two value
  // types remains an error; the two are deliberately not aligned. This runs ahead
  // of the SameType step below, which would otherwise route two typed numbers of
  // different types into the strict comparison and answer false.
  // Two rationals of different widths, by the same rule: `==` compares their
  // values, while `===` sees each width as its own type (#sec-rational-types).
  // Without this they reached the strict comparison below and `==` answered
  // false where `uint8(1) == uint16(1)` answers true.
  // The same rule for EVERY numeric family (#sec-equality-and-comparison):
  // `==` compares exact mathematical values, as
  // `1 == 1n` does, whenever either side is a value of the proposal's numeric
  // types. It compared them only among the typed integers and floats, so a
  // decimal or rational was not `==` to an equal integer, and against a plain
  // Number or BigInt it reached ToPrimitive, whose refusing valueOf threw.
  if (surroundingAgent.feature('runtime-types') && (isProposalNumeric(x) || isProposalNumeric(y))) {
    // A String or Boolean beside one is converted as it is beside a Number,
    // or, beside a wide integer, read as a BigInt is: exactly, an unparsable
    // String being equal to nothing.
    const converted = (peer: Value, v: Value): Value | undefined => {
      if (!(v instanceof BooleanValue) && !(v instanceof JSStringValue)) return v;
      if (v instanceof JSStringValue && peer instanceof TypedNumberValue && typeof (peer as TypedNumberValue).value === 'bigint') {
        return StringToBigInt(v);
      }
      const number = X(ToNumber(v));
      return number;
    };
    const xc = isProposalNumeric(y) ? converted(y, x) : x;
    const yc = isProposalNumeric(x) ? converted(x, y) : y;
    if (xc === undefined || yc === undefined) return false;
    const xm = exactNumericValue(xc);
    const ym = exactNumericValue(yc);
    if (xm !== undefined && ym !== undefined) {
      return exactNumericEquals(xm, ym);
    }
    // An Object beside one is the primitive its ToPrimitive gives, and the
    // comparison is made again, as beside a Number (steps 10 and 11 below,
    // which do not see these values): `uint8(3) == { valueOf() { return 3; }
    // }` and `decimal64(3) == new Number(3)` were *false*, with `valueOf`
    // never called (Question AX).
    const ordinaryObject = (v: Value) => v instanceof ObjectValue && !isProposalNumeric(v) && !(v instanceof VectorValue);
    if (isProposalNumeric(x) && ordinaryObject(yc)) {
      return X(yield* IsLooselyEqual(x, Q(yield* ToPrimitive(yc))));
    }
    if (ordinaryObject(xc) && isProposalNumeric(y)) {
      return X(yield* IsLooselyEqual(Q(yield* ToPrimitive(xc)), y));
    }
  }
  // 1. If SameType(x, y) is true, then
  if (SameType(x, y)) {
    // a. Return the result of performing Strict Equality Comparison x === y.
    return IsStrictlyEqual(x, y);
  }
  // 2. If x is null and y is undefined, return true.
  if (x === Value.null && y === Value.undefined) {
    return true;
  }
  // 3. If x is undefined and y is null, return true.
  if (x === Value.undefined && y === Value.null) {
    return true;
  }
  // 4. If Type(x) is Number and Type(y) is String, return the result of the comparison x == ! ToNumber(y).
  if (x instanceof NumberValue && y instanceof JSStringValue) {
    return X(yield* IsLooselyEqual(x, X(ToNumber(y))));
  }
  // 5. If Type(x) is String and Type(y) is Number, return the result of the comparison ! ToNumber(x) == y.
  if (x instanceof JSStringValue && y instanceof NumberValue) {
    return X(yield* IsLooselyEqual(X(ToNumber(x)), y));
  }
  // 6. If Type(x) is BigInt and Type(y) is String, then
  if (x instanceof BigIntValue && y instanceof JSStringValue) {
    // a. Let n be StringToBigInt(y).
    const n = StringToBigInt(y);
    // b. If n is undefined, return false.
    if (n === undefined) {
      return false;
    }
    // c. Return the result of the comparison x == n.
    return X(yield* IsLooselyEqual(x, n));
  }
  // 7. If Type(x) is String and Type(y) is BigInt, return the result of the comparison y == x.
  if (x instanceof JSStringValue && y instanceof BigIntValue) {
    return X(yield* IsLooselyEqual(y, x));
  }
  // 8. If Type(x) is Boolean, return the result of the comparison ! ToNumber(x) == y.
  if (x instanceof BooleanValue) {
    return X(yield* IsLooselyEqual(X(ToNumber(x)), y));
  }
  // 9. If Type(y) is Boolean, return the result of the comparison x == ! ToNumber(y).
  if (y instanceof BooleanValue) {
    return X(yield* IsLooselyEqual(x, X(ToNumber(y))));
  }
  // 10. If Type(x) is either String, Number, BigInt, or Symbol and Type(y) is Object, return the result of the comparison x == ToPrimitive(y).
  if ((x instanceof JSStringValue || x instanceof NumberValue || x instanceof BigIntValue || x instanceof SymbolValue) && y instanceof ObjectValue) {
    return X(yield* IsLooselyEqual(x, Q(yield* ToPrimitive(y))));
  }
  // 11. If Type(x) is Object and Type(y) is either String, Number, BigInt, or Symbol, return the result of the comparison ToPrimitive(x) == y.
  if (x instanceof ObjectValue && (y instanceof JSStringValue || y instanceof NumberValue || y instanceof BigIntValue || y instanceof SymbolValue)) {
    return X(yield* IsLooselyEqual(Q(yield* ToPrimitive(x)), y));
  }
  // 12. If Type(x) is BigInt and Type(y) is Number, or if Type(x) is Number and Type(y) is BigInt, then
  if ((x instanceof BigIntValue && y instanceof NumberValue) || (x instanceof NumberValue && y instanceof BigIntValue)) {
    // a. If x or y are any of NaN, +∞, or -∞, return false.
    if ((x.isNaN && (x.isNaN() || !x.isFinite())) || (y.isNaN && (y.isNaN() || !y.isFinite()))) {
      return false;
    }
    // b. If the mathematical value of x is equal to the mathematical value of y, return true; otherwise return false.
    const a = R(x);
    const b = R(y);
    return a == b; // eslint-disable-line eqeqeq
  }
  // 13. Return false.
  return false;
}

/** https://tc39.es/ecma262/#sec-isstrictlyequal */
export function IsStrictlyEqual(x: Value, y: Value): boolean {
  if (x instanceof VectorValue || y instanceof VectorValue) {
    return vectorEquals(x, y, IsStrictlyEqual);
  }
  if (surroundingAgent.feature('runtime-types') && (isRangeObject(x) || isRangeObject(y))) {
    return rangeEquals(x, y, IsStrictlyEqual);
  }
  const asValueClass = valueClassEquals(x, y, false);
  if (asValueClass !== undefined) {
    return asValueClass;
  }
  // proposal-runtime-types (rational.md): two rationals are strictly equal iff
  // they are the same canonical value, which is byte equality of the reduced
  // numerator and denominator; a rational is never strictly equal to anything
  // else. This is what makes a rational usable as a Map or Set key by value.
  if (surroundingAgent.feature('runtime-types') && (isRationalObject(x) || isRationalObject(y))) {
    return isRationalObject(x) && isRationalObject(y) && rationalEquals(x, y) && rationalSameWidth(x, y);
  }
  // #sec-which-operations-each-family-defines gives the complex family equal,
  // sameValue and sameValueZero - and only those, since "the complex numbers
  // are not ordered". Compared over the PAIR, so two complexes of equal
  // components are one value and can serve as a Map or Set key.
  if (surroundingAgent.feature('runtime-types') && (isComplexObject(x) || isComplexObject(y))) {
    // `===` asks NUMERICAL equality, where the two zeroes of a component are
    // equal and a NaN component is equal to nothing - the same split every
    // other numeric type has between this and SameValue above.
    return isComplexObject(x) && isComplexObject(y) && sameComplexComponent(x, y) && complexEquals(x, y);
  }
  // proposal-runtime-types (decimal.md): "`==` compares numerical value, so
  // `1.0 == 1.00` is `true`". This is the half of the split that SameValue does
  // NOT make, and the pair is IEEE's `compareQuietEqual` against `totalOrder`.
  // === for a float128: numeric equality - the zeroes equal, NaN equal to nothing.
  if (surroundingAgent.feature('runtime-types') && (isFloat128Object(x) || isFloat128Object(y))) {
    return isFloat128Object(x) && isFloat128Object(y)
      && float128Compare(Float128ToBinary128(x), Float128ToBinary128(y)) === 0;
  }
  if (surroundingAgent.feature('runtime-types') && (isDecimalObject(x) || isDecimalObject(y))) {
    return isDecimalObject(x) && isDecimalObject(y) && x.DecimalWidth === y.DecimalWidth && decimalEquals(x, y);
  }
  // proposal-runtime-types #sec-value-types: === distinguishes value types. Two typed numbers
  // are strictly equal iff same type and same payload; a typed number is never
  // strictly equal to a plain Number.
  const xt = x instanceof TypedNumberValue;
  const yt = y instanceof TypedNumberValue;
  if (xt || yt) {
    if (!xt || !yt) {
      return false;
    }
    if (!SameTypeRecord((x as TypedNumberValue).TypeRecord as TypeRecord, (y as TypedNumberValue).TypeRecord as TypeRecord)) {
      return false;
    }
    // A wide type's values are exact, so the comparison is too - through a
    // Number, `int64.parse("1152921504606846976")` and its successor would be
    // equal, which is the identity half of what a double backing costs. The
    // type records already matched, so both carry the same representation.
    const xv = (x as TypedNumberValue).value;
    const yv = (y as TypedNumberValue).value;
    if (typeof xv === 'bigint' || typeof yv === 'bigint') {
      return (x as TypedNumberValue).bigintValue() === (y as TypedNumberValue).bigintValue(); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
    }
    // proposal-runtime-types: unwrap both to plain Numbers; a typed number
    // lacks the helpers Number::equal relies on.
    return NumberValue.equal(unwrapToNumber(x as TypedNumberValue), unwrapToNumber(y as TypedNumberValue)) === Value.true;
  }
// 1. If SameType(x, y) is false, return false.
  if (!SameType(x, y)) {
    return false;
  }
  // 2. If x is a Number, then
  if (x instanceof NumberValue) {
    // a. Return Number::equal(x, y).
    return NumberValue.equal(x, y as unknown as NumberValue) === Value.true;
  }
  // 3. Return SameValueNonNumber(x, y).
  return SameValueNonNumber(x, y);
}

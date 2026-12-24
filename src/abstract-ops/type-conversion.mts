import { isRangeObject } from '../intrinsics/Range.mts';
import {
  UndefinedValue, JSStringValue, SymbolValue,
  ObjectValue,
  Value,
  NumberValue,
  BigIntValue,
  wellKnownSymbols,
  NullValue,
  BooleanValue,
  PrimitiveValue,
  type PropertyKeyValue,
  unwrapToNumber,
  isTypedNumber, ReferenceValue,
  ReferenceRunValue,
} from '../value.mts';
import { VectorValue } from '../value.mts';
import { VectorWrapperCreate } from '../type-system/vector-ops.mts';
import {
  Q, X,
  type ValueCompletion,
} from '../completion.mts';
import { OutOfRange, type Mutable } from '../utils/language.mts';
import { MV_StringNumericLiteral } from '../runtime-semantics/all.mts';
import type { BooleanObject } from '../intrinsics/Boolean.mts';
import type { NumberObject } from '../intrinsics/Number.mts';
import type { SymbolObject } from '../intrinsics/Symbol.mts';
import type { BigIntObject } from '../intrinsics/BigInt.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import { isComplexObject } from '../intrinsics/Complex.mts';
import { isDecimalObject } from '../intrinsics/Decimal.mts';
import { isFloat128Object } from '../intrinsics/Float128.mts';
import { isRationalObject } from '../intrinsics/Rational.mts';
import {
  Assert,
  Call,
  Get,
  GetMethod,
  IsCallable,
  OrdinaryObjectCreate,
  SameValue,
  StringCreate,
  Z,
  F, R,
} from './all.mts';
import { modulo, truncate } from './math.mts';
import { exactNumericValue } from './testing-comparison.mts';
import {
  surroundingAgent,
  Throw,
  GetValue,
} from '#self';

/** https://tc39.es/ecma262/#sec-toprimitive */
export function* ToPrimitive(input: Value, preferredType?: 'string' | 'number'): ValueEvaluator<PrimitiveValue> {
  // 1. Assert: input is an ECMAScript language value.
  Assert(input instanceof Value);
  // 2. If Type(input) is Object, then
  if (input instanceof ObjectValue) {
    // a. Let exoticToPrim be ? GetMethod(input, @@toPrimitive).
    const exoticToPrim = Q(yield* GetMethod(input, wellKnownSymbols.toPrimitive));
    // b. If exoticToPrim is not undefined, then
    if (exoticToPrim !== Value.undefined) {
      let hint;
      // i. If preferredType is not present, let hint be "default".
      if (preferredType === undefined) {
        hint = Value('default');
      } else if (preferredType === 'string') { // ii. Else if preferredType is string, let hint be "string".
        hint = Value('string');
      } else { // iii. Else,
        // 1. Assert: preferredType is number.
        Assert(preferredType === 'number');
        // 2. Let hint be "number".
        hint = Value('number');
      }
      // iv. Let result be ? Call(exoticToPrim, input, « hint »).
      const result = Q(yield* Call(exoticToPrim, input, [hint]));
      // v. If Type(result) is not Object, return result.
      if (!(result instanceof ObjectValue)) {
        return result;
      }
      // vi. Throw a TypeError exception.
      return Throw.TypeError('Cannot convert object to primitive value');
    }
    // c. If preferredType is not present, let preferredType be number.
    if (preferredType === undefined) {
      preferredType = 'number';
    }
    // d. Return ? OrdinaryToPrimitive(input, preferredType).
    return Q(yield* OrdinaryToPrimitive(input, preferredType));
  }
  // 3. Return input.
  return input;
}

/** https://tc39.es/ecma262/#sec-ordinarytoprimitive */
export function* OrdinaryToPrimitive(O: ObjectValue, hint: 'string' | 'number'): ValueEvaluator<PrimitiveValue> {
  // 1. Assert: Type(O) is Object.
  Assert(O instanceof ObjectValue);
  // 2. Assert: hint is either string or number.
  Assert(hint === 'string' || hint === 'number');
  let methodNames;
  // 3. If hint is string, then
  if (hint === 'string') {
    // a. Let methodNames be « "toString", "valueOf" ».
    methodNames = [Value('toString'), Value('valueOf')];
  } else { // 4. Else,
    // a. Let methodNames be « "valueOf", "toString" ».
    methodNames = [Value('valueOf'), Value('toString')];
  }
  // 5. For each element name of methodNames, do
  for (const name of methodNames) {
    // a. Let method be ? Get(O, name).
    const method = Q(yield* Get(O, name));
    // b. If IsCallable(method) is true, then
    if (IsCallable(method)) {
      // i. Let result be ? Call(method, O).
      const result = Q(yield* Call(method, O));
      // ii. If Type(result) is not Object, return result.
      if (!(result instanceof ObjectValue)) {
        return result;
      }
    }
  }
  // 6. Throw a TypeError exception.
  return Throw.TypeError('Cannot convert object to primitive value');
}

/** https://tc39.es/ecma262/#sec-toboolean */
export function ToBoolean(argument: Value): BooleanValue {
  if (argument instanceof UndefinedValue) {
    // Return false.
    return Value.false;
  } else if (argument instanceof NullValue) {
    // Return false.
    return Value.false;
  } else if (argument instanceof BooleanValue) {
    // Return argument.
    // NORMALIZE to the singleton rather than
    // returning the argument.
    //
    // Observably identical for a plain Boolean - it IS the singleton - and it is
    // what lets a BRANDED boolean be truthy. `Value.true` and `Value.false` are
    // singletons and twelve sites test a ToBoolean result with `=== Value.true`,
    // so a carrier, being a different object, failed every one and a branded
    // `true` came out falsy.
    //
    // ToBoolean produces a Boolean, not a branded boolean, so shedding the
    // carrier here is also the right reading: the brand is a property of the
    // value's type, and this operation asks only for its truth.
    return argument.booleanValue() ? Value.true : Value.false;
  } else if (isTypedNumber(argument)) {
    // proposal-runtime-types #sec-existing-abstract-conversion-operations: a typed number is falsy when its value is +0,
    // -0, or NaN, matching a plain Number.
    const n = unwrapToNumber(argument);
    if (n.numberValue() === 0 || n.isNaN()) { // eslint-disable-line @engine262/mathematical-value -- n is a fresh unwrapped NumberValue
      return Value.false;
    }
  } else if (isComplexObject(argument)) {
    // proposal-runtime-types complex.md: "`complex(0, 0)` is falsy on the same
    // zero-is-falsy rule the other numeric types follow; every other complex
    // value is truthy."
    //
    // A complex is carried as an object, and ToBoolean over an object is
    // otherwise always true - which made the origin truthy where every other
    // numeric zero is falsy. This is the same exception the typed-number branch
    // above makes, for the same reason: the value is numeric even though its
    // representation is not a Number.
    if (argument.ComplexReal === 0 && argument.ComplexImaginary === 0) {
      return Value.false;
    }
  } else if (isDecimalObject(argument) || isRationalObject(argument) || isFloat128Object(argument)) {
    // proposal-runtime-types #sec-existing-abstract-conversion-operations: a
    // value of one of these is no Object, so it too is falsy where it is a zero
    // or a NaN of its type.
    const value = exactNumericValue(argument);
    if (value?.kind === 'nan' || (value?.kind === 'finite' && value.n === 0n)) {
      return Value.false;
    }
  } else if (argument instanceof NumberValue) {
    // If argument is +0𝔽, -0𝔽, or NaN, return false; otherwise return true.
    if (R(argument) === 0 || argument.isNaN()) {
      return Value.false;
    }
  } else if (argument instanceof JSStringValue) {
    // If argument is the empty String, return false; otherwise return true.
    if (argument.stringValue().length === 0) {
      return Value.false;
    }
  } else if (argument instanceof BigIntValue) {
    // If argument is 0ℤ, return false; otherwise return true.
    if (R(argument) === 0n) {
      return Value.false;
    }
  }
  return Value.true;
}

/** https://tc39.es/ecma262/#sec-tonumeric */
export function* ToNumeric(value: Value): ValueEvaluator<NumberValue | BigIntValue> {
  // 1. Let primValue be ? ToPrimitive(value, number).
  const primValue = Q(yield* ToPrimitive(value, 'number'));
  // 2. If Type(primValue) is BigInt, return primValue.
  if (primValue instanceof BigIntValue) {
    return primValue;
  }
  // 3. Return ? ToNumber(primValue).
  return Q(yield* ToNumber(primValue));
}

/** https://tc39.es/ecma262/#sec-tonumber */
export function* ToNumber(argument: Value): ValueEvaluator<NumberValue> {
  if (argument instanceof UndefinedValue) {
    // Return NaN.
    return F(NaN);
  } else if (argument instanceof NullValue) {
    // Return +0𝔽.
    return F(+0);
  } else if (argument instanceof BooleanValue) {
    // If argument is true, return 1𝔽.
    if (argument.booleanValue()) {
      return F(1);
    }
    // If argument is false, return +0𝔽.
    return F(+0);
  } else if (isTypedNumber(argument)) {
    // proposal-runtime-types #sec-existing-abstract-conversion-operations: ToNumber's contract is to produce a Number, so
    // a typed number unwraps to its underlying plain Number, matching how
    // Number(5n) yields 5. Value-type identity and arithmetic do not route
    // through this path for their type decision, so unwrapping here is safe.
    return unwrapToNumber(argument);
  } else if (argument instanceof NumberValue) {
    // Return argument (no conversion).
    return argument;
  } else if (argument instanceof JSStringValue) {
    return MV_StringNumericLiteral(argument.stringValue());
  } else if (argument instanceof BigIntValue) {
    // Throw a TypeError exception.
    return Throw.TypeError('Cannot mix BigInt and other types, use explicit conversions');
  } else if (argument instanceof SymbolValue) {
    // Throw a TypeError exception.
    return Throw.TypeError('Cannot convert a symbol value $1 to a number', argument);
  } else if (argument instanceof ObjectValue) {
    // 1. Let primValue be ? ToPrimitive(argument, number).
    const primValue = Q(yield* ToPrimitive(argument, 'number'));
    // 2. Return ? ToNumber(primValue).
    return Q(yield* ToNumber(primValue));
  }
  if (argument instanceof ReferenceValue) {
    // proposal-runtime-types (references extension): a reference value has no
    // observable identity; a conversion applies to the referent.
    const referent = Q(yield* GetValue(argument.Location));
    return Q(yield* ToNumber(referent));
  }
  if (argument instanceof ReferenceRunValue) {
    // proposal-runtime-types #sec-function-types: a `ref` rest binds no array;
    // converting the run is the escape a reference never survives. ToString
    // below says the same. `Number(refs)` reached the exhaustive check at the
    // end of this function instead, which is a host error and not a TypeError.
    return Throw.TypeError('$1', Value('a ref rest binds no array: forward it with `...`, or index it with a constant'));
  }
  if (argument instanceof VectorValue) {
    // proposal-runtime-types #sec-vector-types: a vector is N lanes, and no
    // rule says which one a number conversion would take. The conversion a
    // vector HAS is the bit-vector one of #sec-vector-lanes, which is a
    // conversion to an integer TYPE rather than to a Number, so it is not
    // reached from here.
    return Throw.TypeError('$1 is not assignable to $2', argument, Value('number'));
  }
  throw OutOfRange.exhaustive(argument);
}

/** https://tc39.es/ecma262/#sec-stringtonumber */
export function StringToNumber(str: string) {
  // Note: this function should parse strings like 1_000 or 0x111, but we currently not using them.
  return parseFloat(str);
}

/** https://tc39.es/ecma262/#sec-tointegerorinfinity */
export function* ToIntegerOrInfinity(argument: Value | number): PlainEvaluator<number> {
  const number = typeof argument === 'number' ? Value(argument) : Q(yield* ToNumber(argument));
  if (number.isNaN() || Object.is(number.value, -0) || number.value === 0) return +0;
  // 3. If number is +∞𝔽, return +∞.
  // 4. If number is -∞𝔽, return -∞.
  if (!number.isFinite()) return number.value;
  return truncate(R(number));
}

/** https://tc39.es/ecma262/#sec-tofixedsizeinteger */
export function ToFixedSizeInteger(int: number, signed: 'signed' | 'unsigned', bitWidth: number): number;
export function ToFixedSizeInteger(int: bigint, signed: 'signed' | 'unsigned', bitWidth: bigint): bigint;
export function ToFixedSizeInteger(
  int: number | bigint,
  signed: 'signed' | 'unsigned',
  bitWidth: number | bigint,
): number | bigint {
  const one = (typeof int === 'number' ? 1 : 1n) as bigint;
  const two = (typeof int === 'number' ? 2 : 2n) as bigint;
  if (int === Infinity || int === -Infinity) {
    return 0;
  }
  const modulus = two ** (bitWidth as bigint);
  let fixedInt = modulo(int as bigint, modulus);
  if (signed === 'signed') {
    const signBit = two ** (bitWidth as bigint - one);
    if (fixedInt >= signBit) {
      fixedInt -= modulus;
    }
  }
  return fixedInt;
}

/** https://tc39.es/ecma262/#sec-toint32 */
export function* ToInt32(argument: Value): ValueEvaluator<NumberValue> {
  const int = Q(yield* ToIntegerOrInfinity(argument));
  return F(ToFixedSizeInteger(int, 'signed', 32));
}

/** https://tc39.es/ecma262/#sec-touint32 */
export function* ToUint32(argument: Value): ValueEvaluator<NumberValue> {
  const int = Q(yield* ToIntegerOrInfinity(argument));
  return F(ToFixedSizeInteger(int, 'unsigned', 32));
}

/** https://tc39.es/ecma262/#sec-toint16 */
export function* ToInt16(argument: Value): ValueEvaluator<NumberValue> {
  const int = Q(yield* ToIntegerOrInfinity(argument));
  return F(ToFixedSizeInteger(int, 'signed', 16));
}

/** https://tc39.es/ecma262/#sec-touint16 */
export function* ToUint16(argument: Value): ValueEvaluator<NumberValue> {
  const int = Q(yield* ToIntegerOrInfinity(argument));
  return F(ToFixedSizeInteger(int, 'unsigned', 16));
}

/** https://tc39.es/ecma262/#sec-toint8 */
export function* ToInt8(argument: Value): ValueEvaluator<NumberValue> {
  const int = Q(yield* ToIntegerOrInfinity(argument));
  return F(ToFixedSizeInteger(int, 'signed', 8));
}

/** https://tc39.es/ecma262/#sec-touint8 */
export function* ToUint8(argument: Value): ValueEvaluator<NumberValue> {
  const int = Q(yield* ToIntegerOrInfinity(argument));
  return F(ToFixedSizeInteger(int, 'unsigned', 8));
}

/** https://tc39.es/ecma262/#sec-touint8clamp */
export function* ToUint8Clamp(argument: Value): ValueEvaluator<NumberValue> {
  // 1. Let number be ? ToNumber(argument).
  const number = R(Q(yield* ToNumber(argument)));
  // 2. If number is NaN, return +0𝔽.
  if (Number.isNaN(number)) {
    return F(+0);
  }
  // 3. If ℝ(number) ≤ 0, return +0𝔽.
  if (number <= 0) {
    return F(+0);
  }
  // 4. If ℝ(number) ≥ 255, return 255𝔽.
  if (number >= 255) {
    return F(255);
  }
  // 5. Let f be floor(ℝ(number)).
  const f = Math.floor(number);
  // 6. If f + 0.5 < ℝ(number), return 𝔽(f + 1).
  if (f + 0.5 < number) {
    return F(f + 1);
  }
  // 7. If ℝ(number) < f + 0.5, return 𝔽(f).
  if (number < f + 0.5) {
    return F(f);
  }
  // 8. If f is odd, return 𝔽(f + 1).
  if (f % 2 === 1) {
    return F(f + 1);
  }
  // 9. Return 𝔽(f).
  return F(f);
}

/** https://tc39.es/ecma262/#sec-tobigint */
export function* ToBigInt(argument: Value): ValueEvaluator<BigIntValue> {
  // 1. Let prim be ? ToPrimitive(argument, number).
  const prim = Q(yield* ToPrimitive(argument, 'number'));
  // 2. Return the value that prim corresponds to in Table 12 (#table-tobigint).
  if (prim instanceof UndefinedValue) {
    // Throw a TypeError exception.
    return Throw.TypeError('Cannot convert $1 to a BigInt', prim);
  } else if (prim instanceof NullValue) {
    // Throw a TypeError exception.
    return Throw.TypeError('Cannot convert $1 to a BigInt', prim);
  } else if (prim instanceof BooleanValue) {
    // Return 1ℤ if prim is true and 0ℤ if prim is false.
    if (prim === Value.true) {
      return Z(1n);
    }
    return Z(0n);
  } else if (prim instanceof BigIntValue) {
    // Return prim.
    return prim;
  } else if (prim instanceof NumberValue || isTypedNumber(prim)) {
    // Throw a TypeError exception.
    //
    // proposal-runtime-types: a value of a numeric type of this proposal took
    // NO branch here and fell through to the non-exhaustive throw at the end,
    // which is a HOST CRASH rather than a language-level error - `BigInt(3 :=
    // uint32)` killed the host. The rule it should take is the one already
    // written on the line above: a Number cannot implicitly become a BigInt,
    // and neither can a uint32, for the stronger reason that this proposal has
    // no conversion between them at all (`bigint(t)` refuses today, pending the
    // exact wide-integer prerequisite). So the answer is the Number's answer,
    // read onto the new type rather than invented for it.
    //
    // The asymmetry this leaves is deliberate and worth stating: `BigInt(3)`
    // answers 3n, because the BigInt CONSTRUCTOR has its own Number step, while
    // `BigInt(3 := uint32)` throws. If that is ever to converge, the lever is
    // the cast `bigint(t)` - the conversion the type system would have to admit
    // first - and not this operation, which must not be more permissive than
    // the type system it serves.
    return Throw.TypeError('Cannot convert $1 to a BigInt', prim);
  } else if (prim instanceof JSStringValue) {
    // 1. Let n be StringToBigInt(prim).
    const n = StringToBigInt(prim);
    // 2. If n is NaN, throw a SyntaxError exception.
    if (n === undefined) {
      return Throw.SyntaxError('Cannot convert $1 to a BigInt', prim);
    }
    // 3. Return n.
    return n;
  } else if (prim instanceof SymbolValue) {
    // Throw a TypeError exception.
    return Throw.TypeError('Cannot convert a Symbol value to a $1', 'bigint');
  }
  throw OutOfRange.nonExhaustive(argument);
}

/** https://tc39.es/ecma262/#sec-stringtobigint */
export function StringToBigInt(argument: JSStringValue) {
  try {
    return Z(BigInt(argument.stringValue()));
  } catch {
    return undefined;
  }
}

/** https://tc39.es/ecma262/#sec-tobigint64 */
export function* ToBigInt64(argument: Value): ValueEvaluator<BigIntValue> {
  const int = R(Q(yield* ToBigInt(argument)));
  return Z(ToFixedSizeInteger(int, 'signed', 64n));
}

/** https://tc39.es/ecma262/#sec-tobiguint64 */
export function* ToBigUint64(argument: Value): ValueEvaluator<BigIntValue> {
  const int = R(Q(yield* ToBigInt(argument)));
  return Z(ToFixedSizeInteger(int, 'unsigned', 64n));
}

/** https://tc39.es/ecma262/#sec-tostring */
export function* ToString(argument: Value): ValueEvaluator<JSStringValue> {
  if (argument instanceof UndefinedValue) {
    // Return "undefined".
    return Value('undefined');
  } else if (argument instanceof NullValue) {
    // Return "null".
    return Value('null');
  } else if (argument instanceof BooleanValue) {
    // If argument is true, return "true".
    // If argument is false, return "false".
    return Value(argument.booleanValue() ? 'true' : 'false');
  } else if (isTypedNumber(argument)) {
    // proposal-runtime-types #sec-existing-abstract-conversion-operations: a typed number stringifies as its underlying
    // decimal, with no type tag (String(5 := uint8) is "5").
    //
    // A value of a type wider than 53 bits carries a BigInt, and routing it
    // through a Number here would undo the exactness the value has: the whole
    // point of #sec-integer-types' "each has exactly 2**N values" is that
    // `uint64.parse("18446744073709551615")` reads back as itself rather than
    // as the nearest double.
    if (typeof (argument as { value: number | bigint }).value === 'bigint') {
      return Value(((argument as { value: bigint }).value).toString(10));
    }
    return X(NumberValue.toString(unwrapToNumber(argument), 10));
  } else if (argument instanceof NumberValue) {
    // Return ! Number::toString(argument).
    return X(NumberValue.toString(argument, 10));
  } else if (argument instanceof JSStringValue) {
    // Return argument.
    return argument;
  } else if (argument instanceof SymbolValue) {
    // Throw a TypeError exception.
    return Throw.TypeError('Cannot convert a Symbol value to a $1', 'string');
  } else if (argument instanceof BigIntValue) {
    // Return ! BigInt::toString(argument).
    return X(BigIntValue.toString(argument, 10));
  } else if (argument instanceof ObjectValue) {
    // 1. Let primValue be ? ToPrimitive(argument, string).
    const primValue = Q(yield* ToPrimitive(argument, 'string'));
    // 2. Return ? ToString(primValue).
    return Q(yield* ToString(primValue));
  }
  if (argument instanceof ReferenceValue) {
    // proposal-runtime-types (references extension): a reference value has no
    // observable identity; a conversion applies to the referent.
    const referent = Q(yield* GetValue(argument.Location));
    return Q(yield* ToString(referent));
  }
  if (argument instanceof ReferenceRunValue) {
    // proposal-runtime-types #sec-function-types: a `ref` rest binds no array;
    // converting the run is the escape a reference never survives.
    return Throw.TypeError('$1', Value('a ref rest binds no array: forward it with `...`, or index it with a constant'));
  }
  if (argument instanceof VectorValue) {
    // The lanes, comma-separated, in the manner an array of them prints.
    const parts = [];
    for (const lane of argument.lanes) {
      parts.push((Q(yield* ToString(lane)) as JSStringValue).stringValue());
    }
    return Value(`(${parts.join(', ')})`);
  }
  throw OutOfRange.exhaustive(argument);
}

/** https://tc39.es/ecma262/#sec-toobject */
export function ToObject(argument: Value): ValueCompletion<ObjectValue> {
  if (argument === Value.undefined) {
    // Throw a TypeError exception.
    return Throw.TypeError('Cannot convert $1 to object', 'undefined');
  } else if (argument === Value.null) {
    // Throw a TypeError exception.
    return Throw.TypeError('Cannot convert $1 to object', 'null');
  } else if (argument instanceof BooleanValue) {
    // Return a new Boolean object whose [[BooleanData]] internal slot is set to argument.
    const obj = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Boolean.prototype%'), ['BooleanData']) as Mutable<BooleanObject>;
    obj.BooleanData = argument;
    return obj;
  } else if (argument.type === 'Vector') {
    // proposal-runtime-types #sec-vector-component-accessors: a vector boxes to
    // an exotic object that COMPUTES its component accessors from the
    // receiver's lane count. That is what makes the clause's four observable
    // consequences hold - `'xyz' in v`, `Reflect.get`, an empty `Object.keys`,
    // and the accessor names among the own property names - and it is why the
    // accessors are properties rather than syntax.
    //
    // Before this, ToObject asserted on a vector, so `Object.keys(v)` crashed
    // the host and `in` and `Reflect.get` reported a type error.
    return VectorWrapperCreate(argument as VectorValue, surroundingAgent.intrinsic('%Object.prototype%'));
  } else if (isTypedNumber(argument)) {
    // proposal-runtime-types #sec-existing-abstract-conversion-operations: a typed number boxes to a Number object with
    // its underlying value, so property access reaches %Number.prototype%.
    const obj = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Number.prototype%'), ['NumberData']) as Mutable<NumberObject>;
    obj.NumberData = unwrapToNumber(argument);
    return obj;
  } else if (argument instanceof NumberValue) {
    // Return a new Number object whose [[NumberData]] internal slot is set to argument.
    const obj = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Number.prototype%'), ['NumberData']) as Mutable<NumberObject>;
    obj.NumberData = argument;
    return obj;
  } else if (argument instanceof JSStringValue) {
    // Return a new String object whose [[StringData]] internal slot is set to argument.
    return StringCreate(argument, surroundingAgent.intrinsic('%String.prototype%'));
  } else if (argument instanceof SymbolValue) {
    // Return a new Symbol object whose [[SymbolData]] internal slot is set to argument.
    const obj = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Symbol.prototype%'), ['SymbolData']) as Mutable<SymbolObject>;
    obj.SymbolData = argument;
    return obj;
  } else if (argument instanceof BigIntValue) {
    // Return a new BigInt object whose [[BigIntData]] internal slot is set to argument.
    const obj = OrdinaryObjectCreate(surroundingAgent.intrinsic('%BigInt.prototype%'), ['BigIntData']) as Mutable<BigIntObject>;
    obj.BigIntData = argument;
    return obj;
  }
  Assert(argument instanceof ObjectValue);
  return argument;
}

/** https://tc39.es/ecma262/#sec-topropertykey */
export function* ToPropertyKey(argument: Value): ValueEvaluator<PropertyKeyValue> {
  // proposal-runtime-types (ranges.md): `a[start..<end]` is the RANGE INDEX
  // operator - "`array[a..<b]` and `array.window(a, b)` are the same operation,
  // and the range form should be the one people write" - and it produces a
  // VIEW, which is the whole of why it is an operator rather than a method.
  //
  // The view substrate does not exist yet, so the operator cannot. What must
  // not happen meanwhile is what did: a range coerced to a property key is a
  // string no object has, so `a[1..<3]` answered *undefined* - a quiet
  // non-answer to a question the language is going to give a real answer to.
  // Refusing says the same thing without the silence.
  if (surroundingAgent.feature('runtime-types') && isRangeObject(argument)) {
    return Throw.TypeError('a range index needs the view substrate, which is not implemented');
  }
  // 1. Let key be ? ToPrimitive(argument, string).
  const key = Q(yield* ToPrimitive(argument, 'string'));
  // 2. If Type(key) is Symbol, then
  if (key instanceof SymbolValue) {
    // a. Return key.
    return key;
  }
  // 3. Return ! ToString(key).
  return X(ToString(key));
}

/** https://tc39.es/ecma262/#sec-tolength */
export function* ToLength(argument: Value): ValueEvaluator<NumberValue> {
  // 1. Let len be ? ToIntegerOrInfinity(argument).
  const len = Q(yield* ToIntegerOrInfinity(argument));
  // 2. If len ≤ 0, return +0𝔽.
  if (len <= 0) {
    return F(+0);
  }
  // 3. Return 𝔽(min(len, 253 - 1)).
  return F(Math.min(len, (2 ** 53) - 1));
}

/** https://tc39.es/ecma262/#sec-canonicalnumericindexstring */
export function CanonicalNumericIndexString(argument: Value) {
  // 1. Assert: Type(argument) is String.
  Assert(argument instanceof JSStringValue);
  // 2. If argument is "-0", return -0𝔽.
  if (argument.stringValue() === '-0') {
    return F(-0);
  }
  // 3. Let n be ! ToNumber(argument).
  const n = X(ToNumber(argument));
  // 4. If SameValue(! ToString(n), argument) is false, return undefined.
  if (!SameValue(X(ToString(n)), argument)) {
    return Value.undefined;
  }
  // 4. Return n.
  return n;
}

/** https://tc39.es/ecma262/#sec-toindex */
export function* ToIndex(value: Value) {
  const integer = Q(yield* ToIntegerOrInfinity(value));
  if (Object.is(integer, -0) || integer < 0) {
    return Throw.RangeError('$1 cannot be used as an index', value);
  }
  if (integer > (2 ** 53 - 1)) {
    return Throw.RangeError('Index $1 is too big', value);
  }
  return integer;
}

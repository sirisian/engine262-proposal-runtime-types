import { BooleanValue, NumberValue, TypedNumberValue, Value, BigIntValue, ObjectValue, isTypedNumber } from '../value.mts';
import { decodeFloat16, encodeFloat16 } from '../host-defined/ieee754.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { CreateDecimalValue, DecimalPartsRepresentable, DecimalValueRepresentable, isDecimalObject } from '../intrinsics/Decimal.mts';
import { CreateRationalValue, isRationalObject } from '../intrinsics/Rational.mts';
import { CreateComplexValue, isComplexObject } from '../intrinsics/Complex.mts';
import { Binary128ToFloat128, isFloat128Object } from '../intrinsics/Float128.mts';
import { fromDecimal as Float128FromDecimal, fromRational as Float128FromRational } from '../intrinsics/Float128Arithmetic.mts';
import { roundRationalToBinaryFloat } from '../intrinsics/BinaryFloatRounding.mts';
import type { TypeRecord } from './records.mts';
import { SameType } from './relations.mts';
import { displayType, UnderlyingOf } from './records.mts';
import { fitsNumericType, RuntimeTypeOf } from './runtime.mts';
import { exactOfLiteralText, integerFromDigits, largeIntegerCount } from './exact-real.mts';
import { BigIntComparisonOperandValue, ExactConstantOperandValue, integerContextOperands, IntegerContextOperandValue, ProducingOperand } from './numeric-constants.mts';
import { AbruptCompletion, Throw, MetadataMismatchDescription, surroundingAgent, R, Z, type ThrowCompletion } from '#self';

/**
 * proposal-runtime-types #sec-numeric-types-of-this-proposal: arithmetic over numeric value
 * types. Each operation computes in the mathematical (JavaScript-number) domain
 * and then applies the target type's wrap/round rule, returning a value of that
 * type. This mirrors the specification's per-type operator methods
 * (T::add, T::multiply, and the rest) and its conversion rule: "the
 * mathematical value of the source modulo 2**M, interpreted as a value of the
 * target; signed targets wrap in two's complement; float targets round to
 * nearest, ties to even".
 */

function widthOf(t: TypeRecord): number | null {
  if (t.Kind !== 'primitive') {
    return null;
  }
  if (t.Name === 'uint' || t.Name === 'int') {
    return typeof t.Arguments[0] === 'number' ? t.Arguments[0] : null;
  }
  return null;
}

/** Applies the target numeric type's representation rule to a mathematical value. */
/**
 * proposal-runtime-types: round to the nearest value the binary16 format holds.
 * float16 previously borrowed float32's rounding, which is a coarser grid, so a
 * float16 kept more precision than its own format allows and a value could differ
 * from the one a binary16 store and load would give. The host's Math.f16round is
 * used where it exists, and the format round trip otherwise, matching how the
 * Math.f16round built-in itself is implemented. NaN, the zeroes, and the
 * infinities are returned as they are, so a signed zero keeps its sign.
 */
function roundToFloat16(math: number): number {
  if (Number.isNaN(math) || math === 0 || !Number.isFinite(math)) {
    return math;
  }
  if ('f16round' in Math) {
    return (Math as unknown as { f16round(x: number): number }).f16round(math);
  }
  return decodeFloat16(encodeFloat16(math));
}

export function wrapToType(math: number | bigint, t: TypeRecord): number | bigint {
  if (typeof math === 'bigint') {
    // The exact path. A wide type keeps the BigInt, which is the whole point:
    // #sec-integer-operations wraps modulo 2**N, and asIntN/asUintN ARE that
    // reduction at the type's width.
    if (t.Kind !== 'primitive') {
      return math;
    }
    const wideBits = widthOf(t);
    if (wideBits === null) {
      return math;
    }
    const wrapped = t.Name === 'int' ? BigInt.asIntN(wideBits, math) : BigInt.asUintN(wideBits, math);
    // A type a double still holds exactly keeps its Number representation, so
    // only the wide types carry a BigInt and nothing narrower changes shape.
    return wideBits > 53 ? wrapped : Number(wrapped);
  }
  if (t.Kind !== 'primitive') {
    return math;
  }
  if (t.Name === 'float16' || t.Name === 'float32') {
    // Round to the nearest float the width can represent: float32 through the
    // host's Math.fround, float16 through the rounder below.
    return t.Name === 'float32' ? Math.fround(math) : roundToFloat16(math);
  }
  if (t.Name === 'float64' || t.Name === 'number') {
    return math;
  }
  const bits = widthOf(t);
  if (bits === null || bits <= 0) {
    return math;
  }
  // Integer target: take the mathematical value modulo 2**bits. For a
  // non-finite or non-integer source, truncate toward zero first (the
  // float-to-integer rule); arithmetic here is already integer-domain.
  if (!Number.isFinite(math)) {
    return 0;
  }
  // A modulus of 2**bits is not exactly representable as a Number once bits
  // exceeds 53, and the reduction below then loses the value entirely: for
  // `int64`, `-5 + 2**64` rounds to exactly 2**64, the signed step subtracts
  // 2**64, and the result is 0. Every negative value of an `int64` or `int128`
  // became zero this way, as did `-v` and `Math.abs` over one.
  //
  // Above 53 bits the reduction is done in BigInt, which is exact, and the
  // two's-complement step is what BigInt.asIntN and asUintN already are.
  if (bits > 53) {
    // Reached where the operands were Numbers but the TYPE is wide - a literal
    // adopted into a wide type, say. The reduction was already exact; what was
    // lost was returning it as a Number, which put the answer back into the
    // representation that cannot hold it.
    const truncated = BigInt(Math.trunc(math));
    return t.Name === 'int'
      ? BigInt.asIntN(bits, truncated)
      : BigInt.asUintN(bits, truncated);
  }
  const modulus = 2 ** bits;
  // Truncate toward zero, then reduce modulo 2**bits into [0, modulus).
  let reduced = Math.trunc(math) % modulus;
  if (reduced < 0) {
    reduced += modulus;
  }
  // An integer type has no signed zero, so a negative zero reaching one becomes
  // positive zero rather than carrying a sign the type cannot represent.
  if (reduced === 0) {
    return 0;
  }
  if (t.Name === 'int') {
    // Signed: values at or above 2**(bits-1) wrap to their two's-complement
    // negative counterpart.
    const half = 2 ** (bits - 1);
    if (reduced >= half) {
      reduced -= modulus;
    }
  }
  return reduced;
}

/** The Type Record a binary operation on two numeric-typed operands produces. */
type BinOp = '+' | '-' | '*' | '/' | '%' | '**' | '<<' | '>>' | '>>>' | '&' | '^' | '|';

function mathOp(op: BinOp, x: number, y: number): number {
  switch (op) {
    case '+': return x + y;
    case '-': return x - y;
    case '*': return x * y;
    case '/': return x / y;
    case '%': return x % y;
    case '**': return x ** y;
    case '<<': return x << y;
    case '>>': return x >> y;
    case '>>>': return x >>> y;
    case '&': return x & y;
    case '^': return x ^ y;
    case '|': return x | y;
    default: return NaN;
  }
}

/**
 * proposal-runtime-types #sec-integer-types: an integer type's values are the
 * integers of its width, and a double distinguishes those only to 53 bits. A
 * type wider than that computes in BigInt, which is what makes the operation
 * answer the type's own values rather than the nearest doubles to them.
 */
export function isWideIntegerType(t: TypeRecord): boolean {
  if (t.Kind !== 'primitive' || (t.Name !== 'int' && t.Name !== 'uint')) {
    return false;
  }
  const bits = widthOf(t);
  return bits !== null && bits > 53;
}

/** mathOp over the exact integers, for a type a double cannot hold. */
function mathOpExact(op: BinOp, x: bigint, y: bigint, bits: number, signed: boolean): bigint | undefined {
  switch (op) {
    case '+': return x + y;
    case '-': return x - y;
    case '*': return x * y;
    // Integer division truncates toward zero, which is what BigInt division
    // already does; `/` on an integer type is the truncating one and divFloor
    // is the other (#sec-floored-division).
    case '/': return y === 0n ? undefined : x / y;
    case '%': return y === 0n ? undefined : x % y;
    case '**': return y < 0n ? undefined : x ** y;
    // The shifts are performed at the TYPE'S width rather than at 32, and the
    // distance is taken modulo that width. The Number path has a known
    // divergence here; the exact path gets it right from the start rather than
    // inheriting the same defect.
    case '<<': return x << (((y % BigInt(bits)) + BigInt(bits)) % BigInt(bits));
    case '>>': return x >> (((y % BigInt(bits)) + BigInt(bits)) % BigInt(bits));
    case '>>>': {
      const distance = ((y % BigInt(bits)) + BigInt(bits)) % BigInt(bits);
      // An unsigned shift reads the operand as its two's-complement bit pattern
      // at the width, which is what BigInt.asUintN gives.
      return BigInt.asUintN(bits, x) >> distance;
    }
    case '&': return x & y;
    case '^': return x ^ y;
    case '|': return x | y;
    default: return undefined;
  }
  void signed;
}

function payload(v: Value): number {
  // proposal-runtime-types: read the numeric payload directly. Both
  // NumberValue and TypedNumberValue expose numberValue(); R would assert
  // instanceof NumberValue, which a typed number no longer satisfies.
  return (v as NumberValue | TypedNumberValue).numberValue(); // eslint-disable-line @engine262/mathematical-value
}

/** The payload as an exact integer, for the wide path. */
function payloadExact(v: Value): bigint {
  if (v instanceof TypedNumberValue) {
    return (v as TypedNumberValue).bigintValue(); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
  }
  return BigInt(Math.trunc(payload(v)));
}

/** True when at least one operand is a typed number. */
/**
 * True when the operation is typed-number arithmetic: at least one operand is a
 * typed number and neither is a BigInt. A typed number mixed with a BigInt is
 * not typed arithmetic; it falls through to the standard numeric path, which
 * raises the same "cannot mix BigInt" TypeError as Number + BigInt.
 */
export function isTypedArithmetic(x: Value, y: Value): boolean {
  if (x instanceof BigIntValue || y instanceof BigIntValue) {
    return false;
  }
  // proposal-runtime-types: typed-number arithmetic reads each operand's numeric
  // payload directly, so it only applies when both operands are numeric values.
  // A typed number combined with an Object (a plain object, or a typed-class
  // instance with an operator) must fall through to the standard path, which
  // performs ToPrimitive / class-operator dispatch; taking the typed path here
  // would read a numeric payload the object does not have.
  if (x instanceof ObjectValue || y instanceof ObjectValue) {
    return false;
  }
  return x instanceof TypedNumberValue || y instanceof TypedNumberValue;
}

/**
 * #sec-arithmetic-never-promotes: "Two operands of the same value type produce a
 * result of that type. Two operands of different value types are a type error,
 * since neither is assignable to the other. WHERE ONE OPERAND IS A LITERAL IT
 * TAKES THE TYPE OF THE OTHER, so a literal never forces a conversion." And
 * #sec-operator-dispatch: the TypeError for operands of different numeric types
 * "applies to every numeric type", so `uint8(1) + uint16(1)` throws for exactly
 * the reason `1n + 1` does.
 *
 * The engine promoted instead: it wrapped the other operand into the typed
 * operand's type, so `uint8(1) + uint16(1)` was 2 and `uint8(1) + any(300)` was
 * 45 - a silent conversion across value types at every arithmetic operator,
 * which is the one thing this proposal's arithmetic is most emphatic about.
 * LITERALNESS IS SYNTACTIC, so the operand nodes decide it: the caller
 * passes which side was written as a numeric literal, and a literal adopts the
 * other's type while any other untyped operand is a mix and throws.
 */
export function typedBinary(op: BinOp, x: Value, y: Value, literals?: { left: boolean, right: boolean, leftLetConst?: boolean, rightLetConst?: boolean, leftComputed?: ComputedConstant, rightComputed?: ComputedConstant, leftString?: boolean, rightString?: boolean, rightNode?: ParseNode }): TypedNumberValue | ThrowCompletion {
  // #sec-integer-operations: a shift takes its distance as
  // written - its exact value, read below - so the distance is a count, not a
  // value mixed into the left operand: any integer type may give it, and the
  // result has the LEFT operand's type (Rust's `Shl<u32> for u64`; C, Java and
  // Go type the count independently). Forcing it into the left type could
  // change it: `uint8 << 256` would shift by 0.
  // #sec-arithmetic-never-promotes: "Integer exponent and shift-count rules
  // retain their own contexts", so a plain Number or BigInt that holds an
  // integer is a distance or an exponent as written, not a literal to adopt.
  const countOperator = op === '<<' || op === '>>' || op === '>>>' || op === '**';
  // A Boolean, *null* and *undefined* reach the operator as the Number
  // ToNumeric makes of them (#sec-tonumeric-revised), and a Number holding an
  // integer is a count, so `z << true` shifts by 1 as `z << 1` does and
  // `z ** null` is `z ** 0`. Each is refused beside a typed number everywhere
  // else, as its Number is; *undefined* is NaN, which is no count either.
  let count = y;
  const countNode = countOperator && literals?.right && y instanceof NumberValue && IsIntegerCount(op, x)
    ? literals.rightNode : undefined;
  const written = countNode ? integerContextOperand(countNode, 'count') : undefined;
  if (written === null && countNode) {
    return Throw.RangeError(op === '**' ? 'the exponent $1 is not an integer' : 'the shift distance $1 is not an integer',
      Value(LiteralOperandText(countNode))) as ThrowCompletion;
  }
  if (countOperator && x instanceof TypedNumberValue
      && (y instanceof BooleanValue || y === Value.null || y === Value.undefined)) {
    count = Value(y === Value.true ? 1 : y === Value.undefined ? NaN : 0);
  }
  // A count of an integer type is a value whose Number is an integer, so one
  // that holds none - 2.5, NaN or an infinity, whether written as a Number or
  // reached as the Number ToNumeric makes of a String or *undefined* - is a
  // value of the count's kind outside the operation's domain, and a
  // *RangeError*, as a negative count is. RequireType states the rule: a
  // value that survives no conversion is a question of range, one of another
  // type a question of type (Question AY). It was the TypeError of two types
  // that do not mix, which a Number holding an integer does as a count.
  if (countOperator && x instanceof TypedNumberValue && count instanceof NumberValue && !(count instanceof TypedNumberValue)
      && written === undefined && !Number.isInteger(payload(count))) {
    const xt = arithmeticUnderlyingOf(x.TypeRecord as TypeRecord);
    if (xt.Kind === 'primitive' && (xt.Name === 'int' || xt.Name === 'uint')) {
      return Throw.RangeError(op === '**' ? 'the exponent $1 is not an integer' : 'the shift distance $1 is not an integer', count) as ThrowCompletion;
    }
  }
  const shiftTarget = countOperator && x instanceof TypedNumberValue
    ? (count instanceof TypedNumberValue ? ShiftDistanceExemptTarget(x as TypedNumberValue, count as TypedNumberValue) : CountOperandTarget(x as TypedNumberValue, count, written))
    : undefined;
  const target = shiftTarget ?? TypedOperandType(x, y, literals);
  if (target instanceof AbruptCompletion) {
    return target as ThrowCompletion;
  }
  y = count;
  // proposal-runtime-types #table-family-operations: a binary floating-point type
  // "does not define bitwiseNOT, the shifts, and the bitwise operations, since
  // each would require converting the operand to an integer type". The decimal
  // family already refuses them; the binary one fell through to Number
  // semantics, so `(4 := float32) << (1 := float32)` answered 8 for an operation
  // the table says the type does not have.
  if ((target.Kind === 'primitive' && /^float(16|32|64|128)$/.test(target.Name))
      && (op === '<<' || op === '>>' || op === '>>>' || op === '&' || op === '|' || op === '^')) {
    return Throw.TypeError('this operator is not defined for a binary floating-point type') as ThrowCompletion;
  }
  // proposal-runtime-types #sec-integer-operations: "_T_::divide returns the
  // exact quotient truncated toward zero. _T_::remainder returns the remainder
  // whose sign follows the dividend ... If the divisor is zero, both throw a
  // *RangeError* exception."
  //
  // `mathOpExact` answers ~undefined~ for a zero divisor, which the wide path
  // reads as "fall through to the Number path"; there the quotient is an
  // Infinity or a NaN and `wrapToType` maps every non-finite to 0. So
  // `uint8(7) / uint8(0)` answered 0 - a value, silently wrong, for an
  // operation that has no result at all. The check is placed before either path
  // so that both widths answer alike, and it is the divisor's ZERO that is
  // tested rather than the quotient's finiteness: a zero divisor produces no
  // result to inspect.
  if ((op === '/' || op === '%')
      && target.Kind === 'primitive' && (target.Name === 'int' || target.Name === 'uint')
      && payload(y) === 0) {
    return Throw.RangeError('the divisor is zero') as ThrowCompletion;
  }
  // AN INTEGER POWER, computed exactly and then reduced, as #sec-integer-operations
  // says of every operation. The Number path raised a double to the power and
  // wrapped the rounded result, so a power past 2**53 lost the low bits the
  // reduction keeps: `uint8(3) ** 300` answered 0, though an odd number to
  // any power is odd, and `uint32(3) ** 40` answered 689956864 for 3**40
  // modulo 2**32. The wide path computed the whole power before reducing it,
  // which for a large exponent is a number of unbounded size. Reducing at each
  // step of the square-and-multiply is exact, since the reduction is modulo
  // 2**N and a product's residue is the product of the residues.
  //
  // A negative exponent names no integer result, so it throws, for the reason
  // a negative shift distance does and as BigInt's `2n ** -1n` does. It
  // truncated before: `uint8(3) ** -1` was 0, and so was `uint8(0) ** -1`, an
  // operation that divides by zero.
  if (op === '**' && target.Kind === 'primitive' && (target.Name === 'int' || target.Name === 'uint')) {
    const bits = widthOf(target);
    const exponent = written ?? payloadExact(y);
    if (exponent < 0n) {
      return Throw.RangeError('$1 with a negative exponent is not defined for an integer type', Value('**')) as ThrowCompletion;
    }
    if (bits !== null) {
      return new TypedNumberValue(wrapToType(PowerAtWidth(payloadExact(x), exponent, bits), target), target);
    }
  }
  // A SHIFT DISTANCE AT OR ABOVE THE WIDTH, answered here so that the three
  // carriers below cannot disagree about it - and they did: `1 << 8` at `uint8`
  // was 0, `1 << 32` at `uint32` was 1, `1 << 40` at `uint.<40>` was 1, and
  // `1 << 64` at `uint64` was 1. Three regimes: JS `<<` masks the count by 32
  // for the widths it backs, and the other two paths mask by the width.
  //
  // #sec-integer-operations states ONE rule for every operation: "each
  // operation computes the exact mathematical result and then reduces it to a
  // value of _T_ ... modulo 2**_N_". A shift is an operation and its exact
  // result is `x * 2**k`, so a `k` at or above the width shifts every bit out
  // and the answer is 0 - or, for an arithmetic `>>` of a negative value, -1,
  // since flooring a negative quotient never reaches zero.
  //
  // Masking the count by the width instead - what Java, C# and Wasm do, and
  // what the two paths below chose - would make `x << N` answer `x`, and would
  // break the identity the exact rule otherwise guarantees: `x << k` and
  // `x * 2**k` are the same computation, and under masking they part company at
  // exactly this boundary. Masking is also only cheap when the width is a power
  // of two, and this proposal has `uint.<24>` and `uint.<40>`.
  const width = widthOf(target);
  if (width !== null && (op === '<<' || op === '>>' || op === '>>>')) {
    // The count is read EXACTLY. A width above 53 carries its values as
    // BigInts, so reading the count as a Number missed the guard entirely and
    // left `1 << 64` at `uint64` answering 1 while `1 << 40` at `uint.<40>`
    // answered 0 - the same divergence one carrier along.
    const count = written ?? payloadExact(y);
    // A NEGATIVE distance names no result, so it throws as a zero divisor does.
    // #sec-integer-operations: "If the distance is negative, the operators throw
    // a *RangeError* exception."
    //
    // Reading it as an exact power would make the answer depend on the operand -
    // 2**-1 times an even value is an integer and times an odd one is not - and
    // the reduction step has nothing to say about a non-integer. What the three
    // carriers did instead was each its own thing: `1 << -1` answered 0 at
    // `int8` (JS masks -1 to 31, then the wrap), -(2**31) at `int32`, and
    // -(2**39), -(2**63), -(2**127) at `int.<40>`, `int64` and `int128`, each
    // the width's own mask. Five types, three answers, none of them meaningful.
    //
    // Reachable only for a signed type, since an unsigned count cannot hold a
    // negative value - which is the same reason Go had to add this check when it
    // let shift counts be signed.
    if (count < 0n) {
      return Throw.RangeError('the shift distance is negative') as ThrowCompletion;
    }
    if (count >= BigInt(width)) {
      const negative = op === '>>' && payloadExact(x) < 0n;
      return new TypedNumberValue(wrapToType(negative ? -1 : 0, target), target);
    }
  }
  if (isWideIntegerType(target)) {
    const bits = widthOf(target) as number;
    const exact = mathOpExact(op, payloadExact(x), payloadExact(y), bits, (target as { Name: string }).Name === 'int');
    if (exact !== undefined) {
      return new TypedNumberValue(wrapToType(exact, target), target);
    }
    // A division by zero has no integer answer; fall through to the Number
    // path, which reports it the way it always has.
  }
  // proposal-runtime-types #sec-integer-operations gives each type the
  // operations of its family AT ITS OWN WIDTH. JavaScript's shift operators are
  // defined to truncate their operand to 32 bits, so `mathOp`'s `x << y`
  // answers a 32-bit shift whatever the type says - which was invisible above
  // 53, where the exact path already computes the shifts at the width, and
  // wrong for every width from 33 to 53.
  //
  // Those widths are NUMBER-BACKED because a double holds them exactly, so the
  // fix is not to widen the carrier - that would cost every operation in the
  // band for no exactness gain. It is to compute the shift arithmetically:
  // `<<` multiplies by 2**distance, `>>` divides the SIGNED value, and `>>>`
  // divides the value read as unsigned at the width. Each is exact in a double,
  // because `m * 2**d` needs no more significand than `m` does - the
  // multiplication only moves the exponent - and `wrapToType` below already
  // reduces the result through asIntN/asUintN at the width.
  const shiftBits = widthOf(target);
  if (shiftBits !== null && shiftBits > 32 && shiftBits <= 53
    && (op === '<<' || op === '>>' || op === '>>>')) {
    const left = payload(x) as number;
    const distance = (((payload(y) as number) % shiftBits) + shiftBits) % shiftBits;
    const scale = 2 ** distance;
    let shifted;
    if (op === '<<') {
      shifted = left * scale;
    } else if (op === '>>') {
      shifted = Math.floor(left / scale);
    } else {
      // An unsigned shift reads the operand as its two's-complement bit pattern
      // at the width, which for a Number-backed type is the value plus 2**N
      // where it is negative.
      shifted = Math.floor((left < 0 ? left + 2 ** shiftBits : left) / scale);
    }
    return new TypedNumberValue(wrapToType(shifted, target), target);
  }
  const math = mathOp(op, payload(x), payload(y));
  return new TypedNumberValue(wrapToType(math, target), target);
}

/**
 * proposal-runtime-types #sec-enums at an equality or `case` position.
 *
 * The clause's subtype rule reads an enum operand at its UNDERLYING type
 * "wherever the underlying type is required". A comparison requires nothing of
 * its operands - #sec-arithmetic-never-promotes says it "answers rather than
 * computing" - so what licenses the reading here is the OTHER operand
 * establishing that the position is an underlying-typed one: a literal, or a
 * value of a type that is not an enum. Where both operands are of enum types
 * nothing establishes it, so two distinct enums stay distinct and compare
 * unequal, as two distinct value types do, and two values of ONE enum compare
 * by value without needing this at all.
 *
 * This is the equality half of the rule; the arithmetic half is unconditional
 * and lives in TypedOperandType, because there a numeric operand IS required.
 *
 * Returns the operand pair to use, or undefined where neither side changes.
 */
export function DecayEnumOperands(x: Value, y: Value): { left: Value, right: Value } | undefined {
  const xt = x instanceof TypedNumberValue ? ((x as TypedNumberValue).TypeRecord as TypeRecord) : null;
  const yt = y instanceof TypedNumberValue ? ((y as TypedNumberValue).TypeRecord as TypeRecord) : null;
  const xIsEnum = xt !== null && UnderlyingOf(xt) !== xt;
  const yIsEnum = yt !== null && UnderlyingOf(yt) !== yt;
  if (xIsEnum === yIsEnum) {
    return undefined;
  }
  if (xIsEnum) {
    return { left: new TypedNumberValue((x as TypedNumberValue).value, UnderlyingOf(xt!)), right: y };
  }
  return { left: x, right: new TypedNumberValue((y as TypedNumberValue).value, UnderlyingOf(yt!)) };
}

/**
 * The literal rule alone, for the operators that ADOPT but do not otherwise
 * constrain their operands: equality compares rather than computes, so a
 * literal takes the other operand's type and a mismatch is an ordinary
 * *false* rather than a type error. Returns the operand pair to use, or
 * undefined where neither side needs adopting.
 */
/**
 * The value a constant operand has beside an integer, under its parentheses
 * and sign, as the last of a comma expression, and as the operand a selecting
 * expression produced: `-(c ? 7 / 2 : 1)` is the negation of the value
 * recorded for the arm that ran.
 */
function integerContextOperand(node: ParseNode, context?: 'bigint' | 'count'): bigint | null | undefined {
  let n = node;
  let negative = false;
  for (let depth = 0; depth < 1024; depth += 1) {
    if (n.type === 'ParenthesizedExpression') {
      n = n.Expression;
    } else if (n.type === 'CommaOperator') {
      n = n.ExpressionList.at(-1)!;
    } else if (n.type === 'UnaryExpression' && (n.operator === '-' || n.operator === '+')) {
      if (n.operator === '-') negative = !negative;
      n = n.UnaryExpression;
    } else {
      const produced = ProducingOperand(n);
      if (produced === n) break;
      n = produced;
    }
  }
  // BigInt comparisons opt in only where the checker established a
  // BigInt peer. Ordinary JavaScript retains its own equality rules.
  let exact = context === 'bigint' ? BigIntComparisonOperandValue(n) : IntegerContextOperandValue(n);
  if (context !== 'bigint' && exact === undefined && n.type === 'NumericLiteral' && typeof n.value === 'number' && !n.Imaginary) {
    const digits = exactOfLiteralText(n);
    if (digits && digits.special === undefined) {
      exact = integerFromDigits(digits);
      // Cache the unsigned source value. Its use supplies the sign and width.
      integerContextOperands.set(n, exact);
    }
  }
  if (exact === null && context === 'count') {
    const d = ExactConstantOperandValue(n)?.decimal;
    const digits = d ? { significand: d.sig, exponent: d.exp } : exactOfLiteralText(n);
    exact = largeIntegerCount(digits) ?? null;
  }
  return exact === undefined || exact === null || !negative ? exact : -exact;
}

/**
 * A literal or a constant operand of an arithmetic operator beside an integer
 * whose type the checker did not know, as the integer it writes
 * (`IntegerContextOperandValue`, and a literal's own digits): the operand pair
 * to use, or undefined where neither side is one or the integer is not a value
 * of the type. Past 2**53 the Number the operand evaluated to is not that
 * integer, and `x * 9007199254740993` multiplied by ...992. The comparisons
 * read the same record through `AdoptLiteralOperand`.
 */
export function AdoptIntegerContextOperand(x: Value, y: Value, literals: { left: boolean, right: boolean, leftNode?: ParseNode, rightNode?: ParseNode }): { left: Value, right: Value } | undefined {
  const xt = x instanceof TypedNumberValue ? ((x as TypedNumberValue).TypeRecord as TypeRecord) : null;
  const yt = y instanceof TypedNumberValue ? ((y as TypedNumberValue).TypeRecord as TypeRecord) : null;
  if ((xt && yt) || (!xt && !yt)) return undefined;
  const literalIsRight = !!xt;
  const node = literalIsRight ? literals.rightNode : literals.leftNode;
  if (!(literalIsRight ? literals.right : literals.left) || !node || !((literalIsRight ? y : x) instanceof NumberValue)) return undefined;
  const peer = UnderlyingOf((xt ?? yt)!);
  const target = peer.Kind === 'parameterized' ? peer.Base : peer;
  if (target.Kind !== 'primitive' || (target.Name !== 'int' && target.Name !== 'uint')) return undefined;
  const integer = integerContextOperand(node);
  if (integer === undefined || integer === null || !fitsNumericType(integer, target.Name, target.Arguments)) return undefined;
  const adopted = new TypedNumberValue(isWideIntegerType(target) ? integer : Number(integer), target);
  return literalIsRight ? { left: x, right: adopted } : { left: adopted, right: y };
}

/** The width of a binary float type, a `number` being a binary64; undefined for any other type. */
export function BinaryFloatWidthOf(t: TypeRecord | undefined): 16 | 32 | 64 | 128 | undefined {
  const base = t?.Kind === 'parameterized' ? t.Base : t;
  if (base?.Kind !== 'primitive') return undefined;
  return ({ float16: 16, float32: 32, float64: 64, number: 64, float128: 128 } as Record<string, 16 | 32 | 64 | 128 | undefined>)[base.Name];
}

/**
 * #sec-literalvalueintype: "If _v_ is an infinity and _mv_ is finite, return
 * ~unrepresentable~". Whether the numeric literal `node`, under its
 * parentheses and sign, whose value is always finite, rounds to an infinity in
 * the binary float of `width` bits; undefined where it is no numeric literal.
 * Its Number shows this at a `float16` or a `float32`, and not at a binary64,
 * where the Number is already the infinity, nor at a binary128.
 */
export function LiteralOverflowsBinaryFloat(node: ParseNode, width: 16 | 32 | 64 | 128): boolean | undefined {
  const exact = exactOfLiteralText(node);
  if (!exact || exact.special !== undefined) return undefined;
  const magnitude = exact.significand < 0n ? -exact.significand : exact.significand;
  if (magnitude === 0n) return false;
  // At each width 10**L is below the largest finite value and 10**(L + 1) is
  // above the point at which rounding reaches the infinity, and the literal
  // lies in [10**(m - 1), 10**m) for m its digits and its exponent together.
  const L = ({ 16: 4, 32: 38, 64: 308, 128: 4932 } as const)[width];
  const m = magnitude.toString().length + exact.exponent;
  if (m <= L) return false;
  if (m >= L + 2) return true;
  if (width === 128) return Float128FromDecimal(magnitude, exact.exponent).cls === 'infinity';
  const [num, den] = exact.exponent >= 0 ? [magnitude * 10n ** BigInt(exact.exponent), 1n] : [magnitude, 10n ** BigInt(-exact.exponent)];
  return !Number.isFinite(roundRationalToBinaryFloat(num, den, width));
}

/** A numeric literal operand as the program wrote it, with its sign: for a message. */
/**
 * What a run-time range refusal of a literal operand names: the operand as it
 * is written, or, for a named constant, `K` or `Math.PI`, the value it holds.
 */
export function RangeOperandText(node: ParseNode | undefined, value: number | bigint): string {
  let core = node;
  while (core?.type === 'ParenthesizedExpression') core = (core as unknown as { Expression: ParseNode }).Expression;
  if (!core || core.type === 'IdentifierReference' || core.type === 'MemberExpression') return String(value);
  return LiteralOperandText(node!);
}

export function LiteralOperandText(node: ParseNode, outerNegative = false): string {
  let n = node;
  let negative = outerNegative;
  for (;;) {
    if (n.type === 'ParenthesizedExpression') n = n.Expression;
    else if (n.type === 'CommaOperator') n = n.ExpressionList.at(-1)!;
    else if (n.type === 'UnaryExpression' && (n.operator === '-' || n.operator === '+')) {
      if (n.operator === '-') negative = !negative;
      n = n.UnaryExpression;
    } else break;
  }
  const written = (n as { sourceText?: string }).sourceText ?? (n as { SourceText?: string }).SourceText ?? String((n as { value?: unknown }).value);
  // An expression under a sign keeps its parentheses: `-(1e308 * 10)`.
  if (negative && n.type !== 'NumericLiteral' && n.type !== 'IdentifierReference') return `-(${written})`;
  return `${negative ? '-' : ''}${written}`;
}

/** The binary float width of the component of a complex value. */
function complexComponentWidth(peer: Value): 16 | 32 | 64 | 128 | undefined {
  return BinaryFloatWidthOf(((peer as { ComplexComponent?: TypeRecord }).ComplexComponent) ?? { Kind: 'primitive', Name: 'number', Arguments: [] } as unknown as TypeRecord);
}

/**
 * Question BN: what a literal or a constant operand writes, exactly: a literal
 * its digits, and a named constant or arithmetic over constants the decimal
 * and the fraction the checker folded it to (`ExactConstantOperandValue`),
 * under the operand's parentheses and sign. Undefined for any other operand.
 */
type OperandExact =
  | { readonly kind: 'literal', readonly significand: bigint, readonly exponent: number }
  | { readonly kind: 'constant', readonly decimal: { sig: bigint, exp: number } | null, readonly rational: { num: bigint, den: bigint } | null };

function operandExact(node: ParseNode): OperandExact | undefined {
  const exact = exactOfLiteralText(node);
  if (exact) return exact.special === undefined ? { kind: 'literal', significand: exact.significand, exponent: exact.exponent } : undefined;
  let n = node;
  let negative = false;
  for (let depth = 0; depth < 1024; depth += 1) {
    if (n.type === 'ParenthesizedExpression') {
      n = n.Expression;
    } else if (n.type === 'CommaOperator') {
      n = n.ExpressionList.at(-1)!;
    } else if (n.type === 'UnaryExpression' && (n.operator === '-' || n.operator === '+')) {
      if (n.operator === '-') negative = !negative;
      n = n.UnaryExpression;
    } else {
      const produced = ProducingOperand(n);
      if (produced === n) break;
      n = produced;
    }
  }
  const record = ExactConstantOperandValue(n);
  if (!record) return undefined;
  return {
    kind: 'constant',
    decimal: record.decimal && (negative ? { sig: -record.decimal.sig, exp: record.decimal.exp } : record.decimal),
    rational: record.rational && (negative ? { num: -record.rational.num, den: record.rational.den } : record.rational),
  };
}

/**
 * Whether a decimal of _width_ holds the decimal an operand writes: a literal
 * as its digits write it, its quantum included (#sec-literalvalueintype), and
 * a constant's value as any member of its cohort.
 */
function operandDecimalHeld(exact: OperandExact, decimal: { significand: bigint, exponent: number }, width: 32 | 64 | 128): boolean {
  return exact.kind === 'literal' ? DecimalPartsRepresentable(decimal, width) : DecimalValueRepresentable(decimal, width);
}

/** The decimal an operand writes, or null where it writes none, as a third. */
function operandDecimal(exact: OperandExact): { significand: bigint, exponent: number } | null {
  if (exact.kind === 'literal') return { significand: exact.significand, exponent: exact.exponent };
  if (exact.decimal) return { significand: exact.decimal.sig, exponent: exact.decimal.exp };
  if (!exact.rational) return null;
  // A fraction is a decimal where its denominator divides a power of ten.
  let { num, den } = exact.rational;
  let exponent = 0;
  while (den % 10n === 0n) {
    den /= 10n;
    exponent -= 1;
  }
  while (den % 2n === 0n) {
    den /= 2n;
    num *= 5n;
    exponent -= 1;
  }
  while (den % 5n === 0n) {
    den /= 5n;
    num *= 2n;
    exponent -= 1;
  }
  return den === 1n ? { significand: num, exponent } : null;
}

/** The fraction an operand writes, null where its digits pass every width a fraction is built at. */
function operandFraction(exact: OperandExact): { num: bigint, den: bigint } | null {
  if (exact.kind === 'constant') {
    if (exact.rational) return exact.rational;
    if (!exact.decimal || Math.abs(exact.decimal.exp) > 4096) return null;
    return exact.decimal.exp >= 0 ? { num: exact.decimal.sig * 10n ** BigInt(exact.decimal.exp), den: 1n } : { num: exact.decimal.sig, den: 10n ** BigInt(-exact.decimal.exp) };
  }
  if (Math.abs(exact.exponent) > 4096) return null;
  return exact.exponent >= 0 ? { num: exact.significand * 10n ** BigInt(exact.exponent), den: 1n } : { num: exact.significand, den: 10n ** BigInt(-exact.exponent) };
}

/** Whether an operand rounds to an infinity in the binary float of `width` bits; undefined where that is not known. */
function operandOverflows(node: ParseNode, exact: OperandExact, width: 16 | 32 | 64 | 128): boolean | undefined {
  if (exact.kind === 'literal') return LiteralOverflowsBinaryFloat(node, width);
  const fraction = exact.rational;
  if (!fraction) return undefined;
  return width === 128 ? Float128FromRational(fraction.num < 0n ? -fraction.num : fraction.num, fraction.den).cls === 'infinity'
    : !Number.isFinite(roundRationalToBinaryFloat(fraction.num, fraction.den, width));
}

/**
 * #sec-arithmetic-never-promotes: where the other operand's type is known only
 * when the expression runs, a literal's "value takes the type then, as a
 * literal's does, or a RangeError is thrown where the type has no such value".
 * Report the written operand and its peer type when Number rounding
 * would conceal a range failure, including a fraction rounded to zero.
 */
export function UnheldLiteralOperand(x: Value, y: Value, literals: { left: boolean, right: boolean, leftNode?: ParseNode, rightNode?: ParseNode }): { text: string, type: TypeRecord } | undefined {
  for (const [peer, other, written, node] of [[x, y, literals.right, literals.rightNode], [y, x, literals.left, literals.leftNode]] as const) {
    if (!written || !node || !(other instanceof NumberValue) || isTypedNumber(other)) continue;
    const target = peer instanceof TypedNumberValue ? UnderlyingOf(peer.TypeRecord as TypeRecord) : undefined;
    const base = target?.Kind === 'parameterized' ? target.Base : target;
    if (base?.Kind === 'primitive' && (base.Name === 'int' || base.Name === 'uint')) {
      const integer = integerContextOperand(node);
      if (integer === null || (integer !== undefined && !fitsNumericType(integer, base.Name, base.Arguments))) {
        // Leave ordinary range failures to TypedOperandType, which also
        // explains how an uncontextualized constant was computed.
        if (fitsNumericType(R(other), base.Name, base.Arguments) || !Number.isFinite(R(other))) {
          return { text: LiteralOperandText(node), type: base };
        }
      }
      continue;
    }
    const floatWidth = BinaryFloatWidthOf(target);
    // A `float16` and a `float32` refuse a value their Number shows they
    // cannot hold where it is converted (TypedOperandType), which a Number past
    // a binary64 does not show.
    const narrowUnshown = (floatWidth === 16 || floatWidth === 32) && !Number.isFinite(other.numberValue()); // eslint-disable-line @engine262/mathematical-value -- the Number is read only to tell whether it is an infinity
    if (!(isDecimalObject(peer) || isRationalObject(peer) || isFloat128Object(peer) || isComplexObject(peer) || floatWidth === 64 || narrowUnshown)) continue;
    const exact = operandExact(node);
    if (!exact) continue;
    let held: boolean | undefined;
    if (isDecimalObject(peer)) {
      const decimal = operandDecimal(exact);
      held = !!decimal && operandDecimalHeld(exact, decimal, peer.DecimalWidth);
    } else if (isRationalObject(peer)) {
      const record = peer.TypeRecord as TypeRecord | undefined;
      const parts = record?.Kind === 'primitive' ? record.Arguments : [];
      // `rational.<bigint>` holds every value a literal writes.
      if (parts.length > 0 && typeof parts[0] === 'object' && (parts[0] as { Name?: string }).Name === 'bigint') continue;
      const fraction = operandFraction(exact);
      held = !!fraction && isRationalObject(CreateRationalValue(fraction.num, fraction.den, surroundingAgent.currentRealmRecord, peer.TypeRecord) as Value);
    } else {
      const width = isFloat128Object(peer) ? 128 : isComplexObject(peer) ? complexComponentWidth(peer) : floatWidth;
      const overflows = width === undefined ? undefined : operandOverflows(node, exact, width);
      held = overflows === undefined ? undefined : !overflows;
    }
    if (held !== false) continue;
    return { text: LiteralOperandText(node).replace(/\s+/g, ' '), type: RuntimeTypeOf(peer) };
  }
  return undefined;
}

export function AdoptLiteralOperand(x: Value, y: Value, literals: { left: boolean, right: boolean, leftNode?: ParseNode, rightNode?: ParseNode }): { left: Value, right: Value } | undefined {
  // Question AN, AN1: beside a BigInt the checker knew to be of the `bigint`
  // type, a literal or a constant that writes an integer is that integer, as it
  // is in arithmetic (`BigIntComparisonOperandValue`). The record exists only
  // where the type was known, so `3n === 3` in code that names no type keeps
  // JavaScript's answer.
  for (const [peer, literalOnRight] of [[x, true], [y, false]] as const) {
    if (!(peer instanceof BigIntValue)) continue;
    const node = literalOnRight ? literals.rightNode : literals.leftNode;
    const other = literalOnRight ? y : x;
    if (!node || !(other instanceof NumberValue) || isTypedNumber(other)) return undefined;
    const integer = integerContextOperand(node, 'bigint');
    if (integer === undefined || integer === null) return undefined;
    return literalOnRight ? { left: x, right: Z(integer) } : { left: Z(integer), right: y };
  }
  // A decimal peer takes the literal at the exact value its source text
  // denotes, its exponent included (#sec-literalvalueintype): `0.2` beside a
  // `decimal128` is the decimal 0.2, not the double nearest it. A literal the
  // decimal cannot represent is not equal to any value of it, so adoption
  // declines, as it does for the other numeric types.
  for (const [peer, literalOnRight] of [[x, true], [y, false]] as const) {
    const node = literalOnRight ? literals.rightNode : literals.leftNode;
    if (!isDecimalObject(peer) || !(literalOnRight ? literals.right : literals.left) || !node) continue;
    const other = literalOnRight ? y : x;
    if (!(other instanceof NumberValue)) return undefined;
    // Question BN: and a named constant or arithmetic over constants at the
    // decimal it folds to, as where the checker knew the decimal.
    // Its coefficient and its exponent both, as #sec-literalvalueintype reads
    // a literal: `12345679` has eight digits, which no `decimal32` holds, and
    // was rounded to 12345680 beside one.
    const exact = operandExact(node);
    const decimal = exact ? operandDecimal(exact) : null;
    if (!exact || !decimal || !operandDecimalHeld(exact, decimal, peer.DecimalWidth)) return undefined;
    const adopted = CreateDecimalValue(decimal.significand, decimal.exponent, peer.DecimalWidth, surroundingAgent.currentRealmRecord, (peer as { TypeRecord?: unknown }).TypeRecord);
    return literalOnRight ? { left: x, right: adopted } : { left: adopted, right: y };
  }
  // Question BA: a rational, a `float128` and a complex peer take the literal
  // as a decimal one does, at the value its source text denotes in the peer's
  // type (#sec-literalvalueintype): the exact fraction, the binary128 nearest
  // it, and the real axis. They were not peers at all, so `case 1` in a
  // `switch` over a `rational64` took no case, and `a === 1` for an untyped
  // `a` holding one was *false* where a decimal's was *true*. A literal the
  // type cannot represent is equal to none of its values, so adoption declines.
  for (const [peer, literalOnRight] of [[x, true], [y, false]] as const) {
    const node = literalOnRight ? literals.rightNode : literals.leftNode;
    if (!(isRationalObject(peer) || isFloat128Object(peer) || isComplexObject(peer)) || !(literalOnRight ? literals.right : literals.left) || !node) continue;
    const other = literalOnRight ? y : x;
    if (!(other instanceof NumberValue) || isTypedNumber(other)) return undefined;
    const realm = surroundingAgent.currentRealmRecord;
    let adopted: Value;
    if (isComplexObject(peer)) {
      // A literal the component rounds to an infinity is no value of it
      // (#sec-literalvalueintype), and equal to none.
      const width = complexComponentWidth(peer);
      if (width !== undefined && LiteralOverflowsBinaryFloat(node, width)) return undefined;
      adopted = CreateComplexValue(other.numberValue(), 0, peer.ComplexComponent, realm, (peer as { ComplexTypeRecord?: unknown }).ComplexTypeRecord); // eslint-disable-line @engine262/mathematical-value -- the stored payload is the Number, as a complex literal's real part is
    } else {
      // Question BN: a named constant or arithmetic over constants too, at the
      // fraction it folds to.
      const exact = operandExact(node);
      if (!exact) return undefined;
      if (isFloat128Object(peer)) {
        // Over the whole binary128 range, whose exponents pass 4096: a literal
        // past its largest value is equal to none of its values.
        if (operandOverflows(node, exact, 128) !== false) return undefined;
        if (exact.kind === 'literal') {
          adopted = Binary128ToFloat128(Float128FromDecimal(exact.significand, exact.exponent), realm);
        } else {
          const fraction = operandFraction(exact)!;
          const magnitude = Float128FromRational(fraction.num < 0n ? -fraction.num : fraction.num, fraction.den);
          adopted = Binary128ToFloat128(fraction.num < 0n ? { ...magnitude, sign: -1 } : magnitude, realm);
        }
      } else {
        const fraction = operandFraction(exact);
        const built = fraction ? CreateRationalValue(fraction.num, fraction.den, realm, peer.TypeRecord) : undefined;
        if (!built || !isRationalObject(built as Value)) return undefined;
        adopted = built as Value;
      }
    }
    return literalOnRight ? { left: x, right: adopted } : { left: adopted, right: y };
  }
  const xt = x instanceof TypedNumberValue ? ((x as TypedNumberValue).TypeRecord as TypeRecord) : null;
  const yt = y instanceof TypedNumberValue ? ((y as TypedNumberValue).TypeRecord as TypeRecord) : null;
  if ((xt && yt) || (!xt && !yt)) {
    return undefined;
  }
  const peer = (xt ?? yt)!;
  const target = peer.Kind === 'parameterized' ? peer.Base : peer;
  const literalIsRight = !!xt;
  if (literalIsRight ? !literals.right : !literals.left) {
    return undefined;
  }
  const untyped = literalIsRight ? y : x;
  // A BIGINT literal is written `5n` and is a NumericLiteral node like any
  // other, but it is not a Number and must not adopt a Number-family type: a
  // BigInt is a numeric type of its own, so `(5 := uint8) === 5n` stays false
  // rather than becoming a uint8 comparison. Reading its payload as a Number
  // was a host crash rather than a wrong answer, which is how it was found.
  if (!(untyped instanceof NumberValue)) {
    return undefined;
  }
  const prim = target as TypeRecord & { Kind: 'primitive' };
  // A named constant or a constant expression beside an integer is the integer
  // the checker recorded for it (`IntegerContextOperandValue`): the value its
  // context gives it where the checker saw the integer, and the integer it
  // writes otherwise. The Number it evaluates to is another value past 2**53,
  // and where its `/` does not divide.
  if (prim.Name === 'int' || prim.Name === 'uint') {
    const node = literalIsRight ? literals.rightNode : literals.leftNode;
    const integer = node ? integerContextOperand(node) : undefined;
    if (integer !== undefined) {
      if (integer === null || !fitsNumericType(integer, prim.Name, prim.Arguments)) return undefined;
      const adopted = new TypedNumberValue(isWideIntegerType(target) ? integer : Number(integer), target);
      return literalIsRight ? { left: x, right: adopted } : { left: adopted, right: y };
    }
  }
  const literalValue = payload(untyped);
  // A literal a `float64` rounds to an infinity is no value of it either,
  // though its Number, already that infinity, fits (#sec-literalvalueintype):
  // `x === 1e309` for a `float64` infinity is *false*, as `x === 1e39` is for
  // a `float32` one.
  const literalNode = literalIsRight ? literals.rightNode : literals.leftNode;
  if (BinaryFloatWidthOf(target) === 64 && literalNode && LiteralOverflowsBinaryFloat(literalNode, 64)) return undefined;
  if (!fitsNumericType(literalValue, prim.Name, prim.Arguments)) {
    // A literal the type cannot represent is simply not equal to any value of
    // it, which is the answer a comparison wants. Adoption declines and the
    // ordinary comparison reports *false*.
    return undefined;
  }
  const adopted = new TypedNumberValue(wrapToType(literalValue, target), target);
  return literalIsRight ? { left: x, right: adopted } : { left: adopted, right: y };
}

/**
 * The operand rule of #sec-arithmetic-never-promotes, shared by every operator
 * the clause names: "an arithmetic, bitwise, shift, or RELATIONAL operator".
 * Returns the type the operation is in, or the completion that says why the
 * operands do not mix. Relational operators reach it through the same door as
 * arithmetic ones, because it is the same rule and a second copy would drift.
 */
/** Where has no numeric operator block. Ordinary arithmetic sheds its
 * predicate, as it sheds any meta portion whose operator defaults to empty. */
function arithmeticUnderlyingOf(t: TypeRecord): TypeRecord {
  t = UnderlyingOf(t);
  if (t.Kind !== 'parameterized' || !Object.hasOwn(t.Metadata, 'where')) return t;
  const metadata = { ...t.Metadata };
  delete (metadata as { where?: unknown }).where;
  const base = arithmeticUnderlyingOf(t.Base);
  return Reflect.ownKeys(metadata).length === 0 ? base : { ...t, Base: base, Metadata: metadata };
}

/**
 * How a literal operand's value was arrived at, where it was computed from
 * constants rather than written (`IsComputedConstantOperand`): for the
 * diagnostic only. Where no type is declared in reach of a constant, its
 * operators are a Number's, and a declared type would have given another
 * value - `7 / 2` is 3 at an integer and 3.5 here, `~0xFF` is 0xFFFFFF00 at a
 * `uint32` and -256 here - so the message says which reading it had.
 */
export type ComputedConstant = 'arithmetic' | 'bitwise';

export function TypedOperandType(x: Value, y: Value, literals?: { left: boolean, right: boolean, leftLetConst?: boolean, rightLetConst?: boolean, leftComputed?: ComputedConstant, rightComputed?: ComputedConstant, leftString?: boolean, rightString?: boolean, leftNode?: ParseNode, rightNode?: ParseNode }): TypeRecord | ThrowCompletion {
  // proposal-runtime-types #sec-enums: an operand of an enum type is read at its
  // UNDERLYING type here, which is what the clause means by "an enum can be used
  // for arithmetic, indexing, and comparison without a cast" and by `comp / 32`
  // reading directly. It is also what keeps the RESULT sound: the operands of
  // `C.One + C.Two` are both of type `C`, and the rule of the enclosing clause
  // would give the result that type - but an enum's values are exactly its
  // enumerators, and the sum need not be one of them.
  const xt = x instanceof TypedNumberValue ? arithmeticUnderlyingOf((x as TypedNumberValue).TypeRecord as TypeRecord) : null;
  const yt = y instanceof TypedNumberValue ? arithmeticUnderlyingOf((y as TypedNumberValue).TypeRecord as TypeRecord) : null;
  // `bigint` is a numeric type like any other here, so a typed value does not
  // mix with one. The arithmetic operators reach the same verdict by a
  // different road - they fall through to the standard path, which raises the
  // existing "cannot mix BigInt" TypeError - but the comparison path has BigInt
  // cases of its own that would otherwise compare the payloads and answer.
  if ((xt && y instanceof BigIntValue) || (yt && x instanceof BigIntValue)) {
    return Throw.TypeError('$1 and $2 are different numeric types and do not mix; convert one of them', Value(displayType((xt ?? yt)!)), Value('bigint'));
  }
  if (xt && yt && !SameType(xt, yt) && (literals?.left || literals?.right)) {
    // A value generic reads as the literal its value is, so against an
    // operand of another type it takes that type, as a literal does, where
    // the value fits.
    const literalTarget = literals?.right ? xt : yt;
    const literalValue = payload(literals?.right ? y : x);
    // A literal does not reach a numeric type that carries metadata
    // (#sec-literal-propagation): it stays a value of the base, whose metadata
    // is the default, so against an operand whose metadata differs this is the
    // mismatch two typed operands have, and is described as one. The fit test
    // below is of a primitive record and refused every such literal as out of
    // range - `a + 3` for a `float32.<{ m: 1 }>` was "3 is not in the range of"
    // its type, which names neither the meta type nor the reason.
    if (literalTarget.Kind === 'parameterized') {
      const metadata = MetadataMismatchDescription(xt, yt);
      if (metadata !== undefined) return Throw.TypeError('$1', metadata);
    }
    if (!fitsNumericType(literalValue, (literalTarget as TypeRecord & { Kind: 'primitive' }).Name, (literalTarget as TypeRecord & { Kind: 'primitive' }).Arguments)) {
      return Throw.RangeError('$1 is not in the range of $2', Value(literalValue), Value(displayType(literalTarget)));
    }
    return literalTarget;
  }
  if (xt && yt && !SameType(xt, yt)) {
    const metadata = MetadataMismatchDescription(xt, yt);
    if (metadata !== undefined) return Throw.TypeError('$1', metadata);
    return Throw.TypeError('$1 and $2 are different numeric types and do not mix; convert one of them', Value(displayType(xt)), Value(displayType(yt)));
  }
  const target = (xt ?? yt)!;
  // The untyped side, if there is one, must be a literal to take the type.
  if (!xt || !yt) {
    const untypedIsLiteral = xt ? literals?.right : literals?.left;
    if (!untypedIsLiteral) {
      // A `let` bound to a numeric constant is the one failure here with a
      // one-word fix, so say it rather than reporting an unexplained mismatch.
      // The binding does not adopt because a mutable one's type must be fixed -
      // a reassignment would otherwise have nothing to check against - and
      // `const` is the better spelling anyway for something never reassigned.
      const untypedIsLetConst = xt ? literals?.rightLetConst : literals?.leftLetConst;
      if (untypedIsLetConst) {
        return Throw.TypeError('a $1 holds a $2 rather than taking this position\'s $3; declare it $4 if it is never reassigned, or annotate it', Value('let'), Value('number'), Value(displayType(target)), Value('const'));
      }
      // The value it is: a Boolean, *null*, *undefined* and a String reach
      // the operator as the Number ToNumeric makes of them, and the message
      // names what the program wrote, `z * (c && 2)` with `c` *false* being a
      // Boolean. A String arrives here already converted.
      const untyped = xt ? y : x;
      const written = xt ? literals?.rightString : literals?.leftString;
      const shown = written ? 'string' : untyped instanceof BooleanValue ? 'boolean' : untyped === Value.null ? 'null' : untyped === Value.undefined ? 'undefined' : 'number';
      return Throw.TypeError('a value of the $1 type and a $2 are different numeric types and do not mix; convert one of them', Value(shown), Value(displayType(target)));
    }
    const literalValue = payload(xt ? y : x);
    // The same of a literal that arrives with no type at all: it is a value
    // of the base.
    if (target.Kind === 'parameterized') {
      const metadata = xt ? MetadataMismatchDescription(target, target.Base) : MetadataMismatchDescription(target.Base, target);
      if (metadata !== undefined) return Throw.TypeError('$1', metadata);
    }
    if (!fitsNumericType(literalValue, (target as TypeRecord & { Kind: 'primitive' }).Name, (target as TypeRecord & { Kind: 'primitive' }).Arguments)) {
      // "A literal that does not fit its type" is an Early Error where the
      // checker sees it; this is the run-time backstop, the same RangeError a
      // parameter boundary raises.
      //
      // A constant computed where no type is declared - `x * (7 / 2)` in a
      // function whose `x` has no annotation - is the Number its operators
      // give, 3.5, where under a declared integer type it is 3. The bare
      // message names 3.5 and not why, and a reader who has the typed reading
      // in mind looks for a 3.5 nobody wrote; so the message says it.
      const computed = xt ? literals?.rightComputed : literals?.leftComputed;
      if (computed === 'bitwise' || (computed === 'arithmetic' && !(typeof literalValue === 'number' && Number.isInteger(literalValue)))) {
        return Throw.RangeError('$1 is not in the range of $2; no type is declared where this constant is written, so it was computed as a number', Value(literalValue), Value(displayType(target)));
      }
      // The literal as it is written, as the checker names it and as a literal
      // beside a decimal, a rational or a `float128` is named when it runs: the
      // Number printed `1e39` as `1e+39`, unquoted. A named constant is named by
      // its value, which its name does not show.
      const written = xt ? literals?.rightNode : literals?.leftNode;
      return Throw.RangeError('$1 is not in the range of $2', Value(RangeOperandText(written, literalValue)), Value(displayType(target)));
    }
  }
  return target;
}

/** Unary minus and bitwise NOT over a typed number. */
export function typedUnary(op: '-', x: TypedNumberValue): TypedNumberValue;
export function typedUnary(op: '~', x: TypedNumberValue): TypedNumberValue | ThrowCompletion;
export function typedUnary(op: '-' | '~', x: TypedNumberValue): TypedNumberValue | ThrowCompletion {
  // The enum rule of TypedOperandType, at the unary operators: `-C.One` computes
  // in the underlying type and is a value of it.
  const t = arithmeticUnderlyingOf(x.TypeRecord as TypeRecord);
  // proposal-runtime-types #table-family-operations: a binary floating-point type
  // "does not define bitwiseNOT, the shifts, and the bitwise operations, since
  // each would require converting the operand to an integer type". `typedBinary`
  // refuses the binary forms for the same reason; the unary one fell through to
  // Number semantics, so `~(1.5 := float32)` answered -2 for an operation the
  // table says the type does not have. Negation is unaffected: the table gives
  // every numeric family negation.
  if (op === '~' && t.Kind === 'primitive' && /^float(16|32|64|128)$/.test(t.Name)) {
    return Throw.TypeError('this operator is not defined for a binary floating-point type') as ThrowCompletion;
  }
  // A WIDE integer type is read exactly, as `typedBinary` reads it. This read
  // the payload through `payload()`, which is a double, so a `uint64` holding
  // `2^53 + 1` was negated as `2^53`: `-(-b)` came back one short, and `-b` on
  // an unsigned wrapped the collapsed value rather than the real one. The
  // modular rule for an unsigned is `wrapToType`'s and is unchanged; only the
  // operand it is applied to is now the value the type actually holds.
  if (isWideIntegerType(t)) {
    const exact = payloadExact(x);
    const math = op === '-' ? -exact : ~exact;
    return new TypedNumberValue(wrapToType(math, t), t);
  }
  const math = op === '-' ? -payload(x) : ~payload(x);
  return new TypedNumberValue(wrapToType(math, t), t);
}

/** Whether the right operand is a count in its own integer context. */
export function IsIntegerCount(op: string, base: Value): boolean {
  if (!(base instanceof TypedNumberValue) || !['**', '<<', '>>', '>>>'].includes(op)) return false;
  const type = arithmeticUnderlyingOf(base.TypeRecord as TypeRecord);
  return type.Kind === 'primitive' && (type.Name === 'uint' || type.Name === 'int');
}

/** An integral literal can be a count even if it overflows Number. */
function CountOperandTarget(x: TypedNumberValue, y: Value, literal: bigint | null | undefined): TypeRecord | undefined {
  const xt = arithmeticUnderlyingOf(x.TypeRecord as TypeRecord);
  if (!(xt.Kind === 'primitive' && (xt.Name === 'int' || xt.Name === 'uint'))) return undefined;
  if (typeof literal === 'bigint' || y instanceof BigIntValue) return xt;
  if (y instanceof NumberValue && !(y instanceof TypedNumberValue) && Number.isInteger(payload(y))) return xt;
  return undefined;
}

/** _base_ to the power _exponent_, modulo 2**_bits_, for a non-negative _exponent_. */
function PowerAtWidth(base: bigint, exponent: bigint, bits: number): bigint {
  let result = 1n;
  let square = BigInt.asUintN(bits, base);
  // Above the width an even base already yields zero. An odd base has
  // period dividing 2**bits, so no higher bits of the exponent matter.
  if (exponent >= BigInt(bits) && (square & 1n) === 0n) return 0n;
  for (let e = BigInt.asUintN(bits, exponent); e > 0n; e >>= 1n) {
    if (e & 1n) {
      result = BigInt.asUintN(bits, result * square);
    }
    square = BigInt.asUintN(bits, square * square);
  }
  return BigInt.asUintN(bits, result);
}

/**
 * The left operand's type, where a shift's two operands are both of integer
 * types that differ; *undefined* otherwise, leaving the ordinary rule.
 */
function ShiftDistanceExemptTarget(x: TypedNumberValue, y: TypedNumberValue): TypeRecord | undefined {
  const xt = arithmeticUnderlyingOf(x.TypeRecord as TypeRecord);
  const yt = arithmeticUnderlyingOf(y.TypeRecord as TypeRecord);
  const integer = (t: TypeRecord) => t.Kind === 'primitive' && (t.Name === 'int' || t.Name === 'uint');
  return integer(xt) && integer(yt) && !SameType(xt, yt) ? xt : undefined;
}

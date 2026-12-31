import { test, expect } from 'vitest';
import { evaluated, expectThrown, expectThrownKind } from '../harness.mts';

/**
 * Spec: #sec-decimal-floating-point-types (Decimal Floating-Point Types) -
 * the representation, and the equality split that is the whole reason it has
 * to be a PAIR.
 *
 * A decimal value is a SIGNIFICAND and an EXPONENT. `1.0`, `1.00` and `1.000`
 * are three values of `decimal128` with one numerical value - IEEE 754 calls
 * such a set a COHORT - and a JS number cannot hold that distinction, since all
 * three are the same double, so the value is a significand-exponent pair
 * rather than a wrapped double.
 */

test('SameValue DISTINGUISHES cohort members', () => {
  // spec: "SameValue distinguishes cohort members, so `Object.is(1.0, 1.00)` is
  // *false* for two `decimal128` values of different exponents".
  expect(evaluated('String(Object.is(decimal128.parse("1.0"), decimal128.parse("1.00")));')).toBe('false');
  // The same member twice IS the same value, which is what says the answer
  // above is about the EXPONENT and not about two objects being two objects.
  expect(evaluated('String(Object.is(decimal128.parse("1.00"), decimal128.parse("1.00")));')).toBe('true');
  expect(evaluated('String(Object.is(decimal128.parse("19.99"), decimal128.parse("19.99")));')).toBe('true');
});

test('SameValueZero compares NUMERICAL VALUE, so a cohort is one key', () => {
  // "while SameValueZero and `==` compare numerical value and find them equal."
  expect(evaluated('const m = new Map(); m.set(decimal128.parse("1.0"), "a"); String(m.get(decimal128.parse("1.00")));')).toBe('a');
  expect(evaluated('String(new Set([decimal128.parse("1.0"), decimal128.parse("1.00"), decimal128.parse("1.000")]).size);')).toBe('1');
  // Different VALUES remain different keys - the guarantee is about
  // significance, not about collapsing everything.
  expect(evaluated('String(new Set([decimal128.parse("1.0"), decimal128.parse("2.0")]).size);')).toBe('2');
});

test('THE JAVA DEFECT, as an explicit negative test', () => {
  // Java's `BigDecimal.equals` compares value AND scale while `compareTo` does
  // not, so a HashSet treats `1.0` and `1.00` as two elements where a TreeSet
  // treats them as one - the class violating its own documented consistency
  // recommendation. **Every structure that keys by SameValueZero must agree
  // here**, and that is the assertion Java fails.
  expect(evaluated('const s = new Set([decimal128.parse("1.0"), decimal128.parse("1.00")]); '
    + 'const m = new Map([[decimal128.parse("1.0"), 1], [decimal128.parse("1.00"), 2]]); '
    + 'String(s.size) + "," + String(m.size);')).toBe('1,1');
  // And the later write wins on one key, rather than adding a second.
  expect(evaluated('const m = new Map(); m.set(decimal128.parse("1.0"), 1); m.set(decimal128.parse("1.00"), 2); '
    + 'String(m.get(decimal128.parse("1.000")));')).toBe('2');
});

test('a decimal reads its cohort member from the DIGITS', () => {
  // "a decimal type reads its cohort member from the source text rather than
  // from the mathematical value, since `1.0` and `1.00` have the same
  // mathematical value" - so the places written are the places kept, which is
  // what a printed price wants.
  expect(evaluated('decimal128.parse("1.0").toString();')).toBe('1.0');
  expect(evaluated('decimal128.parse("1.00").toString();')).toBe('1.00');
  expect(evaluated('decimal128.parse("19.99").toString();')).toBe('19.99');
  expect(evaluated('decimal128.parse("-0.50").toString();')).toBe('-0.50');
  expect(evaluated('decimal128.parse("100").toString();')).toBe('100');
  // 34 significant digits, exactly - the width `decimal128` carries, and the
  // value a double cannot hold at all.
  expect(evaluated('decimal128.parse("9.999999999999999999999999999999999").toString();'))
    .toBe('9.999999999999999999999999999999999');
  // The three widths are distinct types over one representation.
  expect(evaluated('decimal32.parse("1.0").toString();')).toBe('1.0');
  expect(evaluated('decimal64.parse("1.0").toString();')).toBe('1.0');
});

test('a NUMBER converts by CARRYING WHAT THE FLOAT HOLDS', () => {
  // The conversion from a binary float is the hard one: "the difficulty is not arithmetic but which cohort member
  // results" (#table-numeric-conversions). `decimal128(f)` CARRIES WHATEVER `f` ALREADY HOLDS, so a binary `0.1`
  // stays slightly off, rounded to 34 digits. So this is the exact binary expansion rounded to the width, NOT the
  // shortest round-tripping digits. Every binary float IS a terminating decimal - a double is m x 2^e, and m / 2^k
  // is m x 5^k / 10^k - so the expansion is exact before the rounding; `0.1` needs 55 digits.
  //
  // The float has to reach the conversion as a VALUE. A LITERAL operand is read in the target's context -
  // #sec-literalvalueintype, "the mathematical value denoted by the literal ... BEFORE ANY ROUNDING" - so
  // `decimal128(0.1)` is the decimal one tenth, not the float; that is asserted below.
  const f = 'let f = 0.1;';
  expect(evaluated(`${f} decimal128(f).toString();`)).toBe('0.1000000000000000055511151231257827');
  // **THE ASSERTION THAT SAYS WHY**: the converted float is NOT one tenth.
  // Making these equal would launder a binary approximation into an
  // exact-looking decimal and hide the whole reason these types exist.
  expect(evaluated(`${f} String(decimal128(f) == decimal128.parse("0.1"));`)).toBe('false');
  // A value the double holds EXACTLY converts exactly, and arrives REDUCED
  // rather than padded to the width - `0.5` is `0.5`, not `0.5000...0`.
  expect(evaluated('decimal128(0.5).toString();')).toBe('0.5');
  expect(evaluated('decimal128(0.25).toString();')).toBe('0.25');
  expect(evaluated('decimal128(1).toString();')).toBe('1');
  expect(evaluated('decimal128(100).toString();')).toBe('100');
  expect(evaluated('decimal128(-2.5).toString();')).toBe('-2.5');
  expect(evaluated('decimal128(0).toString();')).toBe('0');
  expect(evaluated('String(decimal128(0.5) == decimal128.parse("0.5"));')).toBe('true');
  // A narrower width rounds to its own precision.
  expect(evaluated(`${f} decimal32(f).toString();`)).toBe('0.1000000');
  // And the LITERAL, read in the target's context, IS one tenth.
  expect(evaluated('decimal128(0.1).toString();')).toBe('0.1');
  expect(evaluated('String(decimal128(0.1) == decimal128.parse("0.1"));')).toBe('true');
});

test('a decimal OUT to a float is the ordinary direction of loss', () => {
  // The asymmetry is the point. Binary to decimal had to CHOOSE a cohort member
  // and the choice is visible; decimal to binary has ONE answer and rounds to
  // it, as every narrowing conversion does.
  expect(evaluated('String(float64(decimal128.parse("1.5")));')).toBe('1.5');
  expect(evaluated('String(float32(decimal128.parse("1.5")));')).toBe('1.5');
  // Both round trips land where they should: a float through a decimal and back
  // is the same float, and one tenth through a float is the nearest double.
  expect(evaluated('String(float64(decimal128(0.1)) === 0.1);')).toBe('true');
  expect(evaluated('String(float64(decimal128.parse("0.1")) === 0.1);')).toBe('true');
});

test('a decimal converts across WIDTHS', () => {
  // Re-rounding to the target's precision, keeping the cohort member where it
  // fits.
  expect(evaluated('decimal32(decimal128.parse("1.2345678901234")).toString();')).toBe('1.234568');
  expect(evaluated('decimal128(decimal32.parse("1.25")).toString();')).toBe('1.25');
});
test('IEEE 754 clause 5.1 decides WHICH COHORT MEMBER results', () => {
  const D = (x: string) => `decimal128.parse("${x}")`;
  // ADDITION's preferred exponent is min(Q(x), Q(y)) - so `1.5 + 1.50` is
  // `3.00`, not `3.0`. **The rule is the standard's**, and taking it from there
  // is what stops a result's significance being invented per operation.
  expect(evaluated(`(${D('1.5')} + ${D('1.50')}).toString();`)).toBe('3.00');
  expect(evaluated(`(${D('1.0')} + ${D('2.0')}).toString();`)).toBe('3.0');
  expect(evaluated(`(${D('1.30')} - ${D('1.07')}).toString();`)).toBe('0.23');
  // MULTIPLICATION's is Q(x) + Q(y): -2 and -1 give -3.
  expect(evaluated(`(${D('1.20')} * ${D('1.2')}).toString();`)).toBe('1.440');
  // Unary minus changes the sign and NOTHING about the significance.
  expect(evaluated(`(-${D('1.50')}).toString();`)).toBe('-1.50');
});

test('the arithmetic is EXACT where binary floats are not', () => {
  const D = (x: string) => `decimal128.parse("${x}")`;
  // The reason the type exists. `0.1 + 0.2` is `0.30000000000000004` in binary
  // and `0.3` here.
  expect(evaluated(`(${D('0.1')} + ${D('0.2')}).toString();`)).toBe('0.3');
  expect(evaluated('String(0.1 + 0.2);')).toBe('0.30000000000000004');
  // A price times a quantity, which is what money arithmetic asks for.
  expect(evaluated(`(${D('19.99')} * ${D('3')}).toString();`)).toBe('59.97');
  expect(evaluated(`(${D('7')} % ${D('2')}).toString();`)).toBe('1');
});

test('DIVISION is where exactness runs out, and rounds half-even', () => {
  const D = (x: string) => `decimal128.parse("${x}")`;
  // An exact quotient stays exact.
  expect(evaluated(`(${D('1')} / ${D('8')}).toString();`)).toBe('0.125');
  // `1/3` has no finite decimal expansion, so it is computed to the type's
  // PRECISION - 34 significant digits for `decimal128`, IEEE 754-2008 Table
  // 3.1 - and rounded.
  expect(evaluated(`(${D('1')} / ${D('3')}).toString();`)).toBe('0.3333333333333333333333333333333333');
  // Division by zero is a RangeError (#sec-decimal-floating-point-types): an operation that would make an
  // infinity from finite operands throws, since a decimal's range is a property of the type rather than of the
  // format.
  expect(evaluated(`try { ${D('1')} / ${D('0')}; "OK"; } catch (e) { e.constructor.name; }`)).toBe('RangeError');
  expect(evaluated(`try { ${D('1')} % ${D('0')}; "OK"; } catch (e) { e.constructor.name; }`)).toBe('RangeError');
});

test('`==` and `<` compare NUMERICAL VALUE, Object.is does not', () => {
  const D = (x: string) => `decimal128.parse("${x}")`;
  // The split, now complete across all three predicates: "`==` compares
  // numerical value, so `1.0 == 1.00` is `true`", while SameValue distinguishes
  // the cohort members. IEEE provides both as `compareQuietEqual` and
  // `totalOrder`.
  expect(evaluated(`String(${D('1.0')} == ${D('1.00')});`)).toBe('true');
  expect(evaluated(`String(Object.is(${D('1.0')}, ${D('1.00')}));`)).toBe('false');
  // The ORDER is over numerical value too, so a cohort is invisible to it.
  expect(evaluated(`String(${D('1.0')} < ${D('2.0')});`)).toBe('true');
  expect(evaluated(`String(${D('1.0')} < ${D('1.00')});`)).toBe('false');
  expect(evaluated(`String(${D('2.5')} >= ${D('2.50')});`)).toBe('true');
});

test('a decimal mixes with no other TYPE, but a literal is not another type', () => {
  const D = (x: string) => `decimal128.parse("${x}")`;
  // A LITERAL operand adapts, because it needs no conversion to begin with:
  // #sec-literal-types makes a literal's mathematical value exact, and the
  // contextual-type rule reads an operand at the type its partner carries, so
  // the `1` here IS the decimal one rather than a float64 awaiting a
  // cohort-member rule.
  expect(evaluated(`(${D('1.0')} + 1).toString();`)).toBe('2.0');
  // A value of ANOTHER numeric type is the case that would need the
  // conversion the specification flags as hard - "the difficulty is not
  // arithmetic but WHICH COHORT MEMBER RESULTS" - so the mix is refused, and
  // refused EARLY: both operand types are written down, so #sec-type-errors
  // makes it determinable and the script never runs. Outside checked code the
  // operator refuses it when it runs (#sec-checked-code).
  expectThrown(`const product: decimal128 = ${D('1.0')} * uint8(2); "ok";`, 'do not mix');
  expectThrownKind(`${D('1.0')} * uint8(2);`, 'TypeError');
  // A power takes an integer exponent (Question AS), which a decimal holding
  // one gives, and is refused where the exponent is no integer, a RangeError,
  // as for a Number exponent holding none (Question AY). This one is the RUN
  // TIME's: both operands are decimals, so nothing about the types is wrong
  // and there is no determinable error to raise early.
  expect(evaluated(`(${D('1.0')} ** ${D('2.0')}).toString();`)).toBe('1.00');
  expectThrownKind(`${D('1.0')} ** ${D('0.5')};`, 'RangeError');
});
test('a literal at a decimal type is read from its SOURCE TEXT', () => {
  // "In a decimal context the literal `0.1` is the decimal one tenth, where in a
  // `float64` context the same `0.1` is the nearest binary float."
  //
  // The mechanism is the one bigint literals already use: the checker
  // marks the node, the run time consults the mark. The reason is sharper here
  // than for bigint - a double is not merely imprecise for `1.00`, it CANNOT
  // REPRESENT THE ANSWER, since `1.0` and `1.00` are one double and two
  // decimals.
  expect(evaluated('let d: decimal128 = 1.0; d.toString();')).toBe('1.0');
  expect(evaluated('let d: decimal128 = 1.00; d.toString();')).toBe('1.00');
  expect(evaluated('let p: decimal128 = 19.99; p.toString();')).toBe('19.99');
  expect(evaluated('let d: decimal64 = 2.50; d.toString();')).toBe('2.50');
  // The cohort survives the literal path, which is the whole point of taking it.
  expect(evaluated('let a: decimal128 = 1.0; let b: decimal128 = 1.00; String(Object.is(a, b));')).toBe('false');
  expect(evaluated('let a: decimal128 = 1.0; let b: decimal128 = 1.00; '
    + 'const m = new Map(); m.set(a, "x"); String(m.get(b));')).toBe('x');
  // A FIELD initializer is a typed position too.
  expect(evaluated('value class C { d: decimal128 = 1.50; } new C().d.toString();')).toBe('1.50');
});

test('a decimal belongs to the type of its own WIDTH', () => {
  expect(evaluated('let d: decimal128 = 1.0; String(d is decimal128);')).toBe('true');
  expect(evaluated('let d: decimal128 = 1.0; String(d is decimal32);')).toBe('false');
  expect(evaluated('let d: decimal32 = 1.0; String(d is decimal32);')).toBe('true');
});

test('every other literal is UNAFFECTED', () => {
  // The mark is consulted only where the checker set it, so a float context
  // still gives the nearest binary float and an untyped literal is a Number.
  expect(evaluated('let f: float64 = 0.1; String(f);')).toBe('0.1');
  expect(evaluated('String(0.1 + 0.2);')).toBe('0.30000000000000004');
  expect(evaluated('let b: bigint = 9007199254740993; String(b);')).toBe('9007199254740993');
  expect(evaluated('let u: uint8 = 3; String(u);')).toBe('3');
});

test('a composite stores the REDUCED cohort member', () => {
  const D = (x: string) => `decimal128.parse("${x}")`;
  // Where the type declares no scale, the REDUCED member is stored (#sec-canonicalizecompositevalue): trailing
  // zeros are stripped, THE ONE MEMBER COMPUTABLE FROM THE NUMERICAL VALUE ALONE, independent of the width.
  expect(evaluated(`Composite({ v: ${D('1.00')} }).v.toString();`)).toBe('1');
  expect(evaluated(`Composite({ v: ${D('19.90')} }).v.toString();`)).toBe('19.9');
  expect(evaluated(`Composite({ v: ${D('0.00')} }).v.toString();`)).toBe('0');
  // A value with no trailing zeros is already its own reduced member.
  expect(evaluated(`Composite({ v: ${D('19.99')} }).v.toString();`)).toBe('19.99');
});

test('the reduction is what makes the composite ORDER-FREE', () => {
  const D = (x: string) => `decimal128.parse("${x}")`;
  // The argument for reducing rather than keeping what arrived. A composite is
  // interned by structure, so its contents are OBSERVABLE - and any other rule
  // makes them depend on which member reached the creation FIRST.
  //
  // Python's `Decimal` hashes a dict key by value and keeps whichever
  // representation was inserted first. That is fine for a dict and wrong here.
  expect(evaluated(`const a = Composite({ v: ${D('1.00')} }); const b = Composite({ v: ${D('1.0')} }); `
    + 'a.v.toString() + "," + b.v.toString();')).toBe('1,1');
  expect(evaluated(`const b = Composite({ v: ${D('1.0')} }); const a = Composite({ v: ${D('1.00')} }); `
    + 'a.v.toString() + "," + b.v.toString();')).toBe('1,1');
  // And the two ARE one composite, which is the property the reduction exists
  // to give: SameValueZero equates the members, so the registry must too.
  expect(evaluated(`String(Object.is(Composite({ v: ${D('1.0')} }), Composite({ v: ${D('1.00')} })));`)).toBe('true');
  // Distinct VALUES stay distinct, and so do distinct WIDTHS - `decimal64` and
  // `decimal128` are different types, and SameValueZero tells them apart.
  expect(evaluated(`String(Object.is(Composite({ v: ${D('1.0')} }), Composite({ v: ${D('2.0')} })));`)).toBe('false');
  expect(evaluated(`String(Object.is(Composite({ v: ${D('1.0')} }), Composite({ v: decimal64.parse("1.0") })));`)).toBe('false');
});

test('the SCALE half of the rule has no metadata to read', () => {
  // "Where the field's type declares a scale, the value arrives at that scale -
  // quantization at an assignment boundary is the decimal rule, and a
  // composite's field is such a boundary - so the cohort has collapsed before
  // interning sees it."
  //
  // `DecimalContext` is the primitive-metadata extension's, and does not exist
  // here - so the quantization never happens and the reduction above is the
  // only half in force. A money type would keep its two places through this
  // step once it can be written.
  expect(evaluated('try { eval("type Cents = decimal128.<{ scale: 2 }>;"); "ACCEPTED"; } catch (e) { e.constructor.name; }')).not.toBe('ACCEPTED');
});

test('a decimal field has the IEEE 754 width and alignment', () => {
  // The placement is reached through Reflect.ClassFieldLayout since the two
  // views were split; Reflect.ClassField answers what a field was DECLARED as.
  const R = (f: string, p: string) => `String(Reflect.getReflection.<Reflect.ClassFieldLayout, C>("${f}").${p})`;
  // IEEE 754-2008's interchange formats: decimal32 is 4 bytes, decimal64 is 8,
  // decimal128 is 16. **The width is a property of the TYPE, not of the
  // representation** - the interpreter holds a BigInt significand and an
  // exponent, and a laid-out field still occupies the format's bytes.
  expect(evaluated(`value class C { d: decimal32 = 1.0; } ${R('d', 'byteLength')} + "/" + ${R('d', 'alignment')};`)).toBe('4/4');
  expect(evaluated(`value class C { d: decimal64 = 1.0; } ${R('d', 'byteLength')} + "/" + ${R('d', 'alignment')};`)).toBe('8/8');
  expect(evaluated(`value class C { d: decimal128 = 1.0; } ${R('d', 'byteLength')} + "/" + ${R('d', 'alignment')};`)).toBe('16/16');
  expect(evaluated(`value class C { d: decimal128 = 1.0; } ${R('d', 'bitLength')};`)).toBe('128');
  // And it PARTICIPATES in the layout: a decimal64 after a uint32 aligns to 8.
  expect(evaluated(`value class C { x: uint32 = 0; d: decimal64 = 1.0; } ${R('d', 'offset')};`)).toBe('8');
});

test('a decimal field stores and reads, cohort intact', () => {
  // The property that matters for a field: the significance survives storage,
  // which a double-backed field could not have given.
  expect(evaluated('value class C { d: decimal128 = 1.50; } new C().d.toString();')).toBe('1.50');
  expect(evaluated('value class C { d: decimal128 = 1.0; } const c = new C(); c.d = decimal128.parse("2.50"); c.d.toString();')).toBe('2.50');
  expect(evaluated('value class C { d: decimal128 = 1.0; } const c = new C(); c.d = decimal128.parse("2.50"); '
    + 'String(Object.is(c.d, decimal128.parse("2.50")));')).toBe('true');
  // A wrong-width value is refused, as any typed field refuses one - and
  // refused EARLY, since #sec-type-errors makes a determinable type error an
  // Early Error and both the field's type and the value's are written down.
  // The script does not run, so there is nothing for a `try` to catch.
  expectThrown('value class C { d: decimal32 = 1.0; } const c = new C(); c.d = decimal128.parse("2.5"); "ok";',
    'is not assignable to');
});

test('the buffer round-trip claim was measuring a DEFAULT', () => {
  // This test asserted that a placement view does not read another view's write,
  // and recorded it as a pre-existing limitation of placement rather than
  // something decimals lack. It was measuring neither: there was no placement
  // view and no round trip.
  //
  // `new C.<placement>(b, 0)` is not placement syntax - the parser spells that
  // `new (b, 0) C` - so it was a class construction with a TYPE ARGUMENT named
  // `placement`, which is not a type. The argument was discarded, `C` declares no
  // constructor so `b` and `0` were discarded too, and what came back was a fresh
  // instance holding the field's default. `new C(b, 0)` and `new C()` answer the
  // same, which is what shows the reading was of a default.
  const C = 'value class C { f: float64 = 1; } const b = new ArrayBuffer(64); ';
  //
  // The two arguments are refused now: a typed class that declares no
  // constructor takes none (#sec-typed-classes). That is the report this test
  // went without while it read a default and took it for a round trip.
  expectThrown(`${C}const c1 = new C(b, 0); c1.f = 7.25;`
    + ' const c2 = new C(b, 0); String(c2.f);', 'declares no constructor, so it takes no arguments');
  expect(evaluated(`${C}String(new C().f);`)).toBe('1');

  // The type argument was DISCARDED, including one naming nothing - which is how
  // a form doing no placement could look as though it did. Both are refused now
  // that a class name is its own Type Object and an argument on it resolves like
  // any other.
  // (Written without the two arguments, which are refused first and for
  // their own reason.)
  expectThrown(`${C}const c = new C.<placement>(); String(c.f);`, 'is not defined');
  expectThrown(`${C}const c = new C.<garbage>(); String(c.f);`, 'is not defined');
  expectThrown('type P = placement;', 'is not defined');
});

test('`parse` reads the DIGITS, like the constructor call', () => {
  // An exact decimal comes from a literal or a string, NEVER FROM A ROUND TRIP THROUGH BINARY
  // (#table-numeric-conversions). So this must not go through `Number` first, which would lose the
  // significance this form exists to keep.
  expect(evaluated('decimal128.parse("19.99").toString();')).toBe('19.99');
  expect(evaluated('decimal128.parse("1.00").toString();')).toBe('1.00');
  expect(evaluated('decimal32.parse("1.0").toString();')).toBe('1.0');
  // It agrees with the constructor about the COHORT MEMBER, which is what says
  // the two forms are one facility rather than two that happen to coincide.
  expect(evaluated('String(Object.is(decimal128.parse("1.00"), decimal128.parse("1.00")));')).toBe('true');
  expect(evaluated('String(Object.is(decimal128.parse("1.00"), decimal128.parse("1.0")));')).toBe('false');
  // A malformed string is a SyntaxError, "like a malformed literal" - the same
  // answer the integer and float paths give.
  expect(evaluated('try { decimal128.parse("abc"); "OK"; } catch (e) { e.constructor.name; }')).toBe('SyntaxError');
  // And the other numeric families are unaffected.
  expect(evaluated('String(float64.parse("1.5"));')).toBe('1.5');
  expect(evaluated('String(uint8.parse("3"));')).toBe('3');
});

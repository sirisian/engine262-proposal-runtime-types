import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/**
 * Spec: #sec-which-operations-each-family-defines lists unaryMinus for the rational family, and "Unary `-`
 * applies T::unaryMinus for the numeric type T of its operand." Unary `-` negates the numerator. The
 * dispatch must reach negation for a rational as it does for typed numbers, vectors, complex, decimal and
 * ranges: falling through to ToNumeric, where a rational has no Number value, would make
 * `-rational64(3, 4)` a TypeError though the checker, reading the same table, accepts it.
 */

test('unary minus negates a rational', () => {
  expect(evaluated('String(-rational64(3, 4));')).toBe('-3/4');
  expect(evaluated('String(-rational64(-3, 4));')).toBe('3/4');
  expect(evaluated('String(-(-rational64(5, 7)));')).toBe('5/7');
  expect(evaluated('let r: rational64 = rational64(3, 4); String(-r);')).toBe('-3/4');
  expect(evaluated('String((-rational64(2, 9)) + rational64(2, 9));')).toBe('0');
  // The result keeps its type.
  expect(evaluated('String(Reflect.typeOf(-rational64(3, 4)));')).toBe('rational64');
});

test('a rational has no negative zero', () => {
  // #sec-rational-types: "A rational type has no negative zero."
  expect(evaluated('String(-rational64(0, 1));')).toBe('0');
  expect(evaluated('String(Object.is(-rational64(0, 1), rational64(0, 1)));')).toBe('true');
});

test('negation respects the 64-bit bound', () => {
  expect(evaluated("String(-rational64(BigInt('9223372036854775807') := int64, 1));"))
    .toBe('-9223372036854775807');
  // -2**63 is an int64, but its negation, 2**63, is not.
  expectThrownKind('-rational64(-(2**63), 1);', 'RangeError');
});

test('operators the table does not list for rationals stay refused', () => {
  // The same table lists neither bitwiseNOT nor remainder for the family.
  // Refused before the program runs, and outside checked code when the operator does (#sec-checked-code).
  for (const operation of ['~rational64(3, 4)', 'rational64(3, 4) % rational64(1, 2)']) {
    expectStaticTypeError(`const r: rational64 = ${operation};`);
    expectThrownKind(`${operation};`, 'TypeError');
  }
});

test('the other families are unchanged', () => {
  // A decimal keeps its cohort member through negation.
  expect(evaluated("String(-decimal64.parse('1.50'));")).toBe('-1.50');
  expect(evaluated('String(-(5 := int64));')).toBe('-5');
  // Unsigned negation wraps, per #sec-unary-operators-for-typed-values.
  expect(evaluated('String(-(5 := uint8));')).toBe('251');
  expect(evaluated('String(-5n);')).toBe('-5');
});

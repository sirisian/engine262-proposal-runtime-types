import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/**
 * #sec-narrowfrom: an ordered comparison with a compile-time constant is
 * decided by the values that the operand's type has, each compared as it would
 * be when the program runs: a Boolean by its order, `null` as 0 and `undefined`
 * as NaN beside a Boolean, a Number or a String, and neither of the two beside
 * a value of another numeric type, where the comparison throws. A constant has
 * its exact value, and NaN stands in no order to any.
 */
const E = 'enum E { a = 1, b = 5 } ';
const Wide = 'enum Wide: int64 { a = 9007199254740992, b = 9007199254740993 } ';

test.each([
  'function f(x: boolean) { if (x < false) {} }',
  'function f(x: boolean) { if (true >= x) {} }',
  'function f(x: true) { if (x > false) {} }',
  'const top = true; function f(x: boolean) { if (x > top) {} }',
  'function f(x: boolean | null) { if (x < false) {} }',
  'function f(x: boolean | null) { if (x >= false) {} }',
  'function f(x: uint8 | null) { if (x >= 0) {} }',
  'function f(x: null | undefined) { if (x > 0) {} }',
  `${E}function f(x: E | null) { if (x > E.b) {} }`,
  `${E}function f(x: E | undefined) { if (x < E.a) {} }`,
  `${Wide}function f(x: Wide) { if (x > Wide.b) {} }`,
  'function f(x: uint64) { if (x > 18446744073709551615) {} }',
  'function f(x: int64) { if (x >= -9223372036854775808) {} }',
  'function f(x: float32) { if (x > Infinity) {} }',
  'function f(x: uint8 | null) { if (x >= Infinity) {} }',
])('a comparison that every value of the type answers alike is refused: %s', expectStaticTypeError);

test.each([
  ['function f(x: boolean) { return x < true ? 1 : 2; } [f(false), f(true)].join();', '1,2'],
  ['function f(x: boolean | null) { return x <= false ? 1 : 2; } [f(null), f(false), f(true)].join();', '1,1,2'],
  ['function f(x: boolean | undefined) { return x >= false ? 1 : 2; } [f(undefined), f(false)].join();', '2,1'],
  ['function f(x: null | undefined) { return x <= 0 ? 1 : 2; } [f(null), f(undefined)].join();', '1,2'],
  [`${Wide}function f(x: Wide) { return x < Wide.b ? 1 : 2; } [f(Wide.a), f(Wide.b)].join();`, '1,2'],
  ['function f(x: uint64) { return x >= 18446744073709551615 ? 1 : 2; } [f(18446744073709551614), f(18446744073709551615)].join();', '2,1'],
  ['function f(x: uint64) { return x > 18446744073709551614 ? 1 : 2; } [f(18446744073709551614), f(18446744073709551615)].join();', '2,1'],
  // `null` throws beside an enumerator, so the test is not one that never fails.
  [`${E}function f(x: E | null) { return x >= E.a ? 1 : 2; } [f(E.a), f(E.b)].join();`, '1,1'],
])('a comparison that the values answer differently is accepted: %s', (source, answer) => expect(evaluated(source)).toBe(answer));

test('no value is ordered with NaN', () => {
  for (const type of ['number', 'float32', 'float128', 'decimal64', 'rational64', 'uint8', 'bigint', 'string', 'boolean', 'uint8 | null']) {
    for (const comparison of ['x < NaN', 'NaN <= x', 'x > Number.NaN', 'x >= NaN']) {
      expectStaticTypeError(`function f(x: ${type}) { if (${comparison}) {} }`);
    }
    expectStaticTypeError(`function f(x: ${type}) where !(x < NaN) {}`);
  }
  // A declared operator answers for itself, and an operand of no known type gains no error.
  expect(evaluated("class C { v: uint8 = 1; operator<(other: number): boolean { return true; } } function f(x: C) { return x < NaN ? 'less' : 'not'; } f(new C());")).toBe('less');
  expect(evaluated("function f(x: any) { return x < NaN ? 'less' : 'not'; } f(1);")).toBe('not');
});

import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrown, observeScript } from '../harness.mts';

/**
 * The exact folds stopped at an exponent of 4096 and left a larger power to the
 * type's arithmetic. They compute up to 2**16 bits now, which holds every value
 * of every bounded numeric type, so a constant that overflows one is computed
 * exactly and refused. `2 ** 20000` at a `float128` was Infinity, where
 * `2 ** 1024` at a `float64` is refused; beside a rational known only at run
 * time `2 ** 5000` was computed as a Number and refused as "a rational has no
 * Number value"; and a refusal printed all 1,506 digits of 2**5000.
 */

test('a power that overflows a float128 is refused before running', () => {
  expectThrown('const q: float128 = 2 ** 20000;', '"2 ** 20000" is not in the range of "float128"');
  expectStaticTypeError('function f(q: float128) { return q * 2 ** 16384; }');
  expect(evaluated('const q: float128 = 2 ** 16383; String(q > float128(0));')).toBe('true');
});

test('beside a rational known only at run time, the power is the rational\'s', () => {
  const U = (value: string, constant: string) => `function f(x) { return String(x * (${constant})); } f(${value});`;
  expectThrown(U('rational64(1)', '2 ** 5000'), '"2 ** 5000" is not in the range of "rational64"');
  expect(evaluated(U('rational.<bigint>(1)', '2 ** 5000'))).toBe((2n ** 5000n).toString());
  expect(evaluated(U('rational.<bigint>(1)', '(1 / 2) ** 5000'))).toBe(`1/${(2n ** 5000n).toString()}`);
});

test('at a rational and an integer type, the refusal is named as written where its digits run long', () => {
  expectThrown('const q: rational64 = 2 ** 5000;', '"2 ** 5000" is not in the range of "rational64"');
  expectThrown('const q: int64 = 2 ** 5000;', '"2 ** 5000" is not in the range of "int.<64>"');
  // A short value is named by its value, as `200 + 100` at a `uint8` is.
  expectThrown('const k: uint8 = 200 + 100;', '"300" is not in the range of "uint.<8>"');
  expectThrown('const q: rational64 = 2 ** 100;', '"1267650600228229401496703205376" is not in the range of "rational64"');
});

test('a power past the budget still declines, and nothing hangs', () => {
  // 10 ** 100000 has some 330,000 bits: it is left to the type's arithmetic.
  expect(evaluated('const b: bigint = 10n ** 100000n; String(b.toString().length);')).toBe('100001');
});

test('a power past the fold budget is refused when its magnitude proves binary float overflow', () => {
  for (const type of ['float16', 'float32', 'float64', 'float128']) {
    for (const expression of ['2 ** 70000', '(-2) ** 70001']) {
      const source = `function f(): ${type} { return ${expression}; }`;
      expect(observeScript(source), source).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-numeric-range' } });
    }
  }
  expectStaticTypeError('const k = 2 ** 70000; function f(x: float64) { return x * k; }');
  expectStaticTypeError('const b = 0x2, n = 70_000; const q: float128 = b ** n;');
  expectStaticTypeError('const q: float64 = 2.0 ** 7e4;');
});

test('the overflow proof respects finite powers, underflow, and explicit conversion', () => {
  for (const [power, expected] of [['0 ** 70000', '0'], ['1 ** 70000', '1'], ['(-1) ** 70001', '-1'], ['2 ** -70000', '0']]) {
    expect(evaluated(`const q: float64 = ${power}; String(q);`)).toBe(expected);
  }
  expect(evaluated('const q: float64 = (-0) ** 70001; String(1 / q);')).toBe('-Infinity');
  expect(evaluated('const q: float128 = 2 ** 2000; String(q > float128(0));')).toBe('true');
  expect(evaluated('String((2 ** 70000) := float64);')).toBe('Infinity');
  expect(evaluated('const q: float64 = ((1e40 + 2.0) - 1e40) ** 70000; String(q);')).toBe('0');
  expect(evaluated('const q: float64 = 2 ** ((1e40 + 70000.0) - 1e40); String(q);')).toBe('1');
});

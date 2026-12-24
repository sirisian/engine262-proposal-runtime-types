import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing: `1.5` and `1.50` are two values of a decimal type and equal
 * ones, so an equality with the one leaves both, and settles an equality with
 * the other.
 */
const impossible = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-impossible-test' } });
};

test('an equality holds for every value of the cohort that an earlier one has left', () => {
  expect(evaluated("function f(x: decimal64) { if (x === 1.50 || x === 2) { return x === 1.5 ? 'one and a half' : 'two'; } return 'other'; } [f(1.5), f(1.50), f(2), f(1)].join();"))
    .toBe('one and a half,one and a half,two,other');
  expect(evaluated("function f(x: decimal128 | null) { if (x === 1.50 || x === null) { return x === 1.5 ? 'one and a half' : 'null'; } return 'other'; } [f(1.5), f(null), f(1)].join();"))
    .toBe('one and a half,null,other');
  expect(evaluated('function f(x: decimal32) where (x === 1.50 || x === 2) where x === 1.5 { return x; } String(f(1.5));')).toBe('1.5');
  expect(evaluated('function f(x: decimal32) where (x === 1.50 || x === 2) where x !== 1.5 { return x; } String(f(2));')).toBe('2');
});

test('an equality with another spelling is settled', () => {
  impossible('function f(x: decimal64) { if (x === 1.50) { if (x === 1.5) { return 1; } } return 2; }');
  impossible('function f(x: decimal64) where x === 1.50 where x == 1.5 {}');
  impossible('function f(x: decimal64) where x == 1.50 where x !== 1.5 {}');
  impossible('function f(x: decimal64) where x === 1.50 where x < 1.5 {}');
  impossible('function f(x: decimal64) { if (x === 1.50) { if (x === 2.5) { return 1; } } return 2; }');
});

test('a pattern tells the two apart', () => {
  expect(evaluated("function f(x: decimal64) { if (x === 1.50) { return x is 1.5 ? 'short' : 'long'; } return 'other'; } [f(1.5), f(1.50)].join();")).toBe('short,long');
});

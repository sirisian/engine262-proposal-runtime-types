import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-existing-abstract-conversion-operations: ToBoolean of a numeric value is
 * false exactly where the value is a zero or a NaN of its type, whichever
 * numeric type that is. #sec-falsy-and-truthy-parts: a literal type and an
 * enumerator contribute to the part that their value belongs to.
 */
const truth = (expression: string): string => evaluated(`const x = ${expression}; [x ? 'truthy' : 'falsy', String(!!x), String(Boolean(x))].join(' ');`) as string;
const falsy = 'falsy false false';
const truthy = 'truthy true true';

test('a zero of every numeric type is falsy, and so is a NaN', () => {
  for (const type of ['uint8', 'int64', 'uint128', 'float16', 'float32', 'float128', 'decimal32', 'decimal64', 'decimal128', 'rational64', 'rational.<bigint>']) {
    expect(truth(`0 := ${type}`), type).toBe(falsy);
    expect(truth(`1 := ${type}`), type).toBe(truthy);
  }
  for (const type of ['float16', 'float32', 'float128', 'decimal32', 'decimal64', 'decimal128']) {
    expect(truth(`NaN := ${type}`), type).toBe(falsy);
    expect(truth(`-0 := ${type}`), type).toBe(falsy);
    expect(truth(`Infinity := ${type}`), type).toBe(truthy);
    expect(truth(`0.1 := ${type}`), type).toBe(truthy);
  }
  expect(truth('0.00 := decimal64')).toBe(falsy);
  expect(truth('rational64(0, 7)')).toBe(falsy);
  expect(truth('rational64(1, 7)')).toBe(truthy);
});

test('the truth of a value narrowed to literals is that of its values', () => {
  for (const type of ['float32', 'float128', 'decimal64', 'rational64', 'uint64']) {
    expect(evaluated(`function f(x: ${type}) { if (x is 2 or 0) { if (x) return 'truthy'; return 'falsy'; } return 'neither'; } String([f(0), f(2), f(1)]);`), type).toBe('falsy,truthy,neither');
  }
  expect(observeScript('function f(x: float128) { if (x is 2 or 3) { if (x) return 1; } return 0; }')).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-constant-condition' } });
});

test('a falsy enumerator is left where its enum is falsy', () => {
  for (const [enumerators, falsyOne] of [['enum E { a = 0, b = 3 }', 'a'], ['enum E: number { a = 3, b = 0 }', 'b'], ["enum E: string { a = 'x', b = '' }", 'b'], ['enum E: float32 { a = 0, b = 0.5 }', 'a']] as const) {
    expect(evaluated(`${enumerators} function f(x: E | null) { if (!x) { if (x !== null) return 'enumerator'; return 'null'; } return 'truthy'; }
      String([f(E.a), f(E.b), f(null)]);`), enumerators).toBe(falsyOne === 'a' ? 'enumerator,truthy,null' : 'truthy,enumerator,null');
  }
});

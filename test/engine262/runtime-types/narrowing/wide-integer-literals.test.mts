import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-literal-propagation: a literal beside a value of an integer type is that
 * integer, whatever Number its digits round to, so tests of two integers that
 * one Number stands for are different tests, in a comparison, an equality, a
 * pattern and a value parameter alike.
 */
const impossible = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-impossible-test' } });
};
const [A, B, C] = ['9007199254740992', '9007199254740993', '9007199254740994'];
const GREATEST = '340282366920938463463374607431768211455';

test('a comparison reads the integer that is written', () => {
  expect(evaluated(`function f(x: uint64) { if (x < ${B}) return 'below'; if (x === ${B}) return 'at'; return 'above'; } String([f(${A}), f(${B}), f(${C})]);`)).toBe('below,at,above');
  expect(evaluated(`function f(x: uint128) { if (x < ${GREATEST}) return 'below'; return 'greatest'; } String([f(${GREATEST}), f(${C})]);`)).toBe('greatest,below');
  impossible(`function f(x: uint128) { if (x <= ${GREATEST}) return 1; return 2; }`);
});

test('a clause sequence tells neighbours apart', () => {
  for (const type of ['int64', 'uint64', 'uint128', 'bigint']) {
    const n = type === 'bigint' ? 'n' : '';
    impossible(`function f(x: ${type}) where x <= ${A}${n} where x >= ${B}${n} { return x; }`);
    impossible(`function f(x: ${type}) where x > ${A}${n} where x < ${C}${n} where x !== ${B}${n} { return x; }`);
    expect(evaluated(`function f(x: ${type}) where x !== ${A}${n} where x < ${C}${n} where x >= ${A}${n} { return x; } String(f(${B}${n}));`), type).toBe(B);
  }
  impossible(`function f<N: uint64>() where N <= ${A} where N >= ${B} {}`);
  impossible(`enum E: uint64 { a = ${A}, b = ${B}, c = ${C} } function f(x: E) where x > E.a where x < E.c where x !== E.b { return x; }`);
});

test('patterns of two neighbours are two patterns', () => {
  expect(evaluated(`function f(x: uint64) { return match (x) { when ${A}: 'a'; when ${B}: 'b'; when ${C}: 'c'; default: 'other'; }; } String([f(${A}), f(${B}), f(${C}), f(5)]);`)).toBe('a,b,c,other');
  expect(evaluated(`function f(x: uint64) { if (x is ${A} or ${B}) { return match (x) { when ${A}: 'a'; when ${B}: 'b'; }; } return 'other'; } String([f(${A}), f(${B}), f(${C})]);`)).toBe('a,b,other');
  expect(evaluated(`function f(x: uint64) { if (x === ${A} || x === ${B}) { if (x === ${A}) return 'a'; return 'b'; } return 'other'; } String([f(${A}), f(${B}), f(${C})]);`)).toBe('a,b,other');
  impossible(`function f(x: uint64) { if (x === ${B}) { if (x is ${B}) return 1; } return 0; }`);
});

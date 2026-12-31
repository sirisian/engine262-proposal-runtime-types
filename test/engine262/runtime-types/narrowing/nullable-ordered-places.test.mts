import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow, #sec-missing-operands: a place that may be `null` or
 * `undefined` is ordered as its other member, and whether it may hold each of
 * the two is kept beside its intervals. An equality and a pattern read the two
 * as themselves. An ordered comparison waits until a clause has ruled them out.
 */
const refused = (source: string, rule: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const neverSucceeds = (source: string): void => refused(source, 'rt-impossible-test');
const missing = (source: string): void => refused(source, 'rt-missing-operand');
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
const tried = (declaration: string, argument: string): string => evaluated(`${declaration}
  function g(v: uint8 | null) { try { return String(f(v)); } catch (e) { return e.constructor.name; } } g(${argument});`) as string;

test('a nullable place carries an interval through a clause sequence once it is known to be there', () => {
  neverSucceeds('function f(x: uint8 | null) where x !== null where x > 5 where x < 3 { return x; }');
  neverSucceeds('function f(x: uint8 | null) where x !== null && x < 3 where x > 5 { return x; }');
  neverSucceeds('function f(x: int8 | null) where x is -128..=127 where x > -3 where x < -5 { return x; }');
  accepted('function f(x: uint8 | null) where x !== null where x < 5 where x > 2 { return x; }');
});

test('a comparison before that is refused, whatever null would answer', () => {
  for (const clauses of ['where x < 3', 'where x > 5', 'where x >= 0', 'where x > 5 where x < 3', 'where x < 1 where x === null', 'where x !== 0 where x <= 0']) {
    missing(`function f(x: uint8 | null) ${clauses} { return x; }`);
    missing(`function f(x: uint8 | undefined) ${clauses.replace('null', 'undefined')} { return x; }`);
  }
  const LIMIT = 'const limit: uint8 = 5; ';
  missing(`${LIMIT}function f(x: uint8 | null) where x >= limit { return x; }`);
  missing('enum E { a = 1, b = 5 } function f(x: E | null) where x < E.b { return x; }');
  missing('function f(x: uint8 | null, y: uint8) where x < y { return x; }');
  missing("function f(x: string | null) where x < 'b' { return x; }");
  missing('function f(x?: uint8) where !(x >= 0) { return x; }');
});

test('the comparison never meets null when the clauses run', () => {
  const below = 'function f(x: uint8 | null) where x === null || x < 3 { return x; }';
  expect(tried(below, 'null')).toBe('null');
  expect(tried(below, '2')).toBe('2');
  expect(tried(below, '9')).toBe('TypeError');
  const above = 'function f(x: uint8 | null) where x !== null where x > 5 { return x; }';
  expect(tried(above, 'null')).toBe('TypeError');
  expect(tried(above, '9')).toBe('9');
});

test('a test of what a clause has ruled out can never succeed', () => {
  neverSucceeds('function f(x: uint8 | null) where x !== null where x > 5 where x === null { return x; }');
  neverSucceeds('function f(x: uint8 | null) where x is 0..=9 where x === null { return x; }');
  neverSucceeds('function f(x: uint8 | undefined) where x !== undefined where x >= 0 where x === undefined { return x; }');
  neverSucceeds('function f(x: uint8 | null | undefined) where x != null where x > 5 where x == null { return x; }');
});

test('null and 0 are told apart', () => {
  accepted('function f(x: uint8 | null) where !x where x !== 0 { return x; }');
  expect(tried('function f(x: uint8 | null) where !x where x !== 0 { return x; }', 'null')).toBe('null');
  neverSucceeds('function f(x: uint8 | null) where !x where x !== 0 where x !== null { return x; }');
  accepted('function f(x: uint8 | null) where !x where x !== null { return x; }');
  neverSucceeds('function f(x: uint8 | null) where !x where x !== null where x != 0 { return x; }');
  neverSucceeds('function f(x: uint8 | null) where x !== null where x < 1 where x !== 0 { return x; }');
});

test('a nullable refinement speaks of its own values and not of null', () => {
  const SMALL = 'type Small = uint8 where this < 10; ';
  missing(`${SMALL}function f(x: Small | null) where x > 5 { return x; }`);
  neverSucceeds(`${SMALL}function f(x: Small | null) where x !== null where x > 100 { return x; }`);
  accepted(`${SMALL}function f(x: Small | null) where x !== null where x > 5 { return x; }`);
  // A refinement that excludes 0 says nothing of null, which is falsy too.
  const BIG = 'type Big = uint8 where this > 5; ';
  accepted(`${BIG}function f(x: Big | null) where !x { return x; }`);
  neverSucceeds(`${BIG}function f(x: Big | null) where x !== null where x < 3 { return x; }`);
  neverSucceeds(`${BIG}function f(x: Big | undefined) where x !== undefined where x < 3 { return x; }`);
});

test('a member of another order leaves the place without a set', () => {
  accepted('function f(x: uint8 | string) where x > 5 where x < 3 { return x; }');
});

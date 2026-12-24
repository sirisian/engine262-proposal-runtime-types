import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: a place that may be `null` or `undefined` is ordered as
 * its other member, and whether it may hold each of the two is kept beside its
 * intervals. A comparison reads `null` as 0 and `undefined` as NaN, or throws
 * beside a value of a typed numeric type, so a clause sequence over the place
 * is judged as it would evaluate.
 */
const neverSucceeds = (source: string): void => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-impossible-test' } });
};
const accepted = (source: string): void => {
  expect(observeScript(source)).toMatchObject({ completion: { Type: 'normal' } });
};
const tried = (declaration: string, argument: string): string => evaluated(`${declaration}
  function g(v: uint8 | null) { try { return String(f(v)); } catch (e) { return e.constructor.name; } } g(${argument});`) as string;

test('a nullable place carries an interval through a clause sequence', () => {
  neverSucceeds('function f(x: uint8 | null) where x > 5 where x < 3 { return x; }');
  neverSucceeds('function f(x: uint8 | null) where x < 3 where x > 5 { return x; }');
  neverSucceeds('function f(x: int8 | null) where x > -3 where x < -5 { return x; }');
  accepted('function f(x: uint8 | null) where x < 5 where x > 2 { return x; }');
});

test('null is read as the 0 the comparison converts it to', () => {
  const below = 'function f(x: uint8 | null) where x < 3 { return x; }';
  expect(tried(below, 'null')).toBe('null');
  expect(tried(below, '9')).toBe('TypeError');
  const above = 'function f(x: uint8 | null) where x > 5 { return x; }';
  expect(tried(above, 'null')).toBe('TypeError');
  expect(tried(above, '9')).toBe('9');
});

test('a clause null satisfies does not exclude null, and one it fails does', () => {
  accepted('function f(x: uint8 | null) where x < 1 where x === null { return x; }');
  expect(tried('function f(x: uint8 | null) where x < 1 where x === null { return x; }', 'null')).toBe('null');
  neverSucceeds('function f(x: uint8 | null) where x > 5 where x === null { return x; }');
});

test('null and 0 are told apart, though a comparison reads them alike', () => {
  accepted('function f(x: uint8 | null) where x < 1 where x !== 0 { return x; }');
  accepted('function f(x: uint8 | null) where x !== 0 where x <= 0 { return x; }');
  expect(tried('function f(x: uint8 | null) where x !== 0 where x <= 0 { return x; }', 'null')).toBe('null');
  neverSucceeds('function f(x: uint8 | null) where x < 1 where x !== 0 where x !== null { return x; }');
  neverSucceeds('function f(x: uint8 | null) where x < 1 where x !== null where !(x === 0) { return x; }');
  neverSucceeds('function f(x: uint8 | null) where x !== 0 where x <= 0 where x !== null { return x; }');
  accepted('function f(x: uint8 | null) where !x where x !== null { return x; }');
  neverSucceeds('function f(x: uint8 | null) where !x where x !== null where x != 0 { return x; }');
});

test('a comparison with a value of a typed numeric type throws for null, which neither edge then holds', () => {
  const LIMIT = 'const limit: uint8 = 5; ';
  const above = `${LIMIT}function f(x: uint8 | null) where x >= limit { return x; }`;
  expect(tried(above, 'null')).toBe('TypeError');
  neverSucceeds(`${LIMIT}function f(x: uint8 | null) where x < limit where x === null { return x; }`);
  neverSucceeds(`${LIMIT}function f(x: uint8 | null) where !(x < limit) where x === null { return x; }`);
  neverSucceeds('enum E { a = 1, b = 5 } function f(x: E | null) where x < E.b where x === null { return x; }');
  // A clause that throws for some value is not one that can never fail.
  accepted('enum E { a = 1, b = 5 } function f(x: E | null) where x <= E.b { return x; }');
  neverSucceeds('function f(x: uint8 | null, y: uint8) where x < y where x === null { return x; }');
});

test('beside a String null is read as 0 and the String as its Number value', () => {
  neverSucceeds("function f(x: string | null) where x < 'b' where x === null { return x; }");
  accepted("function f(x: string | null) where x < '5' where x === null { return x; }");
  neverSucceeds("function f(x: string | null) where x < 'b' where x > 'c' { return x; }");
});

test('a nullable refinement speaks of its own values and not of null', () => {
  const SMALL = 'type Small = uint8 where this < 10; ';
  neverSucceeds(`${SMALL}function f(x: Small | null) where x > 100 { return x; }`);
  accepted(`${SMALL}function f(x: Small | null) where x > 5 { return x; }`);
  // A refinement that excludes 0 would say of null what is false of it.
  const BIG = 'type Big = uint8 where this > 5; ';
  accepted(`${BIG}function f(x: Big | null) where x < 3 { return x; }`);
  accepted(`${BIG}function f(x: Big | null) where x > 3 { return x; }`);
  neverSucceeds(`${BIG}function f(x: Big | null) where x < 3 where x !== null { return x; }`);
  neverSucceeds(`${BIG}function f(x: Big | undefined) where x < 3 { return x; }`);
});

test('undefined fails every ordered comparison, as NaN does', () => {
  neverSucceeds('function f(x: uint8 | undefined) where x > 5 where x < 3 { return x; }');
  neverSucceeds('function f(x: uint8 | undefined) where x >= 0 where x === undefined { return x; }');
  neverSucceeds('function f(x?: uint8) where !(x >= 0) where x !== undefined { return x; }');
  accepted('function f(x: uint8 | undefined) where !(x > 5) where !(x <= 5) { return x; }');
  accepted('function f(x: uint8 | null | undefined) where !(x > 5) where x == null { return x; }');
  neverSucceeds('function f(x: uint8 | null | undefined) where x > 5 where x == null { return x; }');
});

test('a member of another order leaves the place without a set', () => {
  accepted('function f(x: uint8 | string) where x > 5 where x < 3 { return x; }');
});

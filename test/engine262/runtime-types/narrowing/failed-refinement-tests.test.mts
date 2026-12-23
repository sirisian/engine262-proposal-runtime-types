import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowfrom, #sec-refinement-narrowing: a test of a value for a refinement
 * evaluates the clauses of the refinement, so its failure rules out nothing of
 * the type that is refined: a value of that type can be one the clauses do not
 * hold of. It rules out the values whose own type says that the clauses hold.
 */
const refused = (source: string, rule = 'rt-impossible-test'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
/** Each kind of type a refinement can refine, with a value the clauses hold of and one they do not. */
const kinds = [
  ['an object type', 'type S = { n: uint8 };', '{ n: 3 }', '{ n: 200 }'],
  ['an interface', 'interface S { n: uint8; }', '{ n: 3 }', '{ n: 200 }'],
  ['a class', 'class S { n: uint8; constructor(n: uint8) { this.n = n; } }', 'new S(3)', 'new S(200)'],
  ['a tuple type', 'type S = [uint8, string];', "[3, 'a']", "[200, 'a']"],
  ['a number', 'type S = uint8;', '3', '200'],
] as const;
const clause = (name: string): string => (name === 'a tuple type' ? 'this[0] < 9' : name === 'a number' ? 'this < 9' : 'this.n < 9');

test.each(kinds)('a value of the refined type can fail the test: %s', (name, declared, low, high) => {
  const types = `${declared} type T = S where ${clause(name)}; const low: S = ${low}; const high: S = ${high}; `;
  const each = (type: string, body: string): string => `${types}function f(a: ${type}): string { ${body} } f(low) + f(high)${type.includes('null') ? ' + f(null)' : ''};`;
  expect(evaluated(each('S', "if (a is T) { return 'low '; } return 'high ';"))).toBe('low high ');
  expect(evaluated(each('S | null', "if (a is T) { return 'low '; } if (a !== null) { return 'high '; } return 'none ';"))).toBe('low high none ');
  expect(evaluated(each('S | null', "return a is T ? 'low ' : a === null ? 'none ' : 'high ';"))).toBe('low high none ');
  expect(evaluated(each('S | null', "if (!(a is T) && a !== null) { return 'high '; } return 'other ';"))).toBe('other high other ');
  expect(evaluated(each('S', "return match (a) { when T: 'low '; when _: 'high '; };"))).toBe('low high ');
  expect(evaluated(`${types}function f(a: S | null) where !(a is T) where a !== null { return 'high'; } f(high);`)).toBe('high');
  expect(evaluated(`${types}function f(a: S | null) where a !== null where !(a is T) { return 'high'; } f(high);`)).toBe('high');
});

test.each(kinds)('a value of the refinement cannot fail it: %s', (name, declared) => {
  const types = `${declared} type T = S where ${clause(name)}; type U = T where ${clause(name).replace('< 9', '!== 2')}; `;
  // The clauses are evaluated again by every test, so the test itself may be written.
  accepted(`${types}function f(a: T): boolean { return a is T; }`);
  refused(`${types}function f(a: T | null) { if (!(a is T)) { if (a !== null) { } } }`);
  refused(`${types}function f(a: U | null) { if (!(a is T)) { if (a !== null) { } } }`);
  accepted(`${types}function f(a: T | null) { if (!(a is U)) { if (a !== null) { } } }`);
  refused(`${types}function f(a: T) where !(a is T) {}`);
  refused(`${types}function f(a: { p: T }) where !(a.p is T) {}`);
  refused(`${types}function f(): T where !(return is T) { throw 0; }`);
  refused(`${types}type V = T where !(this is T);`);
  refused(`${types}function f(a: T | null) where !(a is T) where a !== null {}`);
  accepted(`${types}function f(a: T | null) where !(a is U) where a !== null {}`);
});

test('a match over the refined type is not covered by the refinement', () => {
  const types = 'type S = { n: uint8 }; type T = S where this.n < 9; type U = T where this.n > 2; ';
  refused(`${types}function f(a: S): string { return match (a) { when T: 'low'; }; }`, 'rt-nonexhaustive-match');
  accepted(`${types}function f(a: T): string { return match (a) { when T: 'low'; }; }`);
  accepted(`${types}function f(a: U): string { return match (a) { when T: 'low'; }; }`);
  refused(`${types}function f(a: T): string { return match (a) { when U: 'low'; }; }`, 'rt-nonexhaustive-match');
  // Nor is one alternative of a union by a refinement of it, and the arm that takes the rest is reached.
  const union = "type A = { k: 'a', n: uint8 }; type B = { k: 'b', n: uint8 }; type T = A where this.n < 9; ";
  refused(`${union}function f(a: A | B): string { return match (a) { when T: 'low'; when B: 'b'; }; }`, 'rt-nonexhaustive-match');
  expect(evaluated(`${union}function f(a: A | B): string { return match (a) { when T: 'low'; when B: 'b'; when A: 'high'; }; } f({ k: 'a', n: 200 });`)).toBe('high');
  accepted(`${union}function f(a: T | B): string { return match (a) { when T: 'low'; when B: 'b'; }; }`);
});

test('two refinements of one type can both fail', () => {
  const types = 'type S = { n: uint8 }; type T = S where this.n < 9; type U = S where this.n > 100; ';
  expect(evaluated(`${types}function f(a: S | null): string { if (!(a is T) && !(a is U)) { if (a !== null) { return 'between'; } } return 'other'; } f({ n: 50 }) + ' ' + f({ n: 3 });`)).toBe('between other');
  accepted(`${types}function f(a: S) where !(a is T) where !(a is U) {}`);
  // The clauses of the two hold of no value together.
  refused(`${types}function f(a: S) where (a is T) where (a is U) {}`);
});

test('a member, an element and an alternative count as the value does', () => {
  const types = 'type S = { n: uint8 }; type T = S where this.n < 9; ';
  expect(evaluated(`${types}function f(a: { p: S } | null): string { return a is { p: T } ? 'low' : a === null ? 'none' : 'high'; } f({ p: { n: 200 } });`)).toBe('high');
  expect(evaluated(`${types}function f(a: [S, uint8] | null): string { return a is [T, uint8] ? 'low' : a === null ? 'none' : 'high'; } f([{ n: 200 }, 3]);`)).toBe('high');
  expect(evaluated(`${types}function f(a: S | uint8): string { return a is T ? 'low' : a is uint8 ? 'number' : 'high'; } f({ n: 200 });`)).toBe('high');
  refused(`${types}function f(a: { p: T } | null): string { return a is { p: T } ? 'low' : a === null ? 'none' : 'high'; }`);
});

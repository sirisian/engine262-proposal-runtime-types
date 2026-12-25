import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-where-clauses, #sec-inferred-return-types: a type that names a
 * refinement is inferred as that type. What a constant holds and what a
 * function returns has the inferred type when the program runs, and the
 * clauses of the refinement are those of its declaration.
 */
const refused = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-assignability' } });
};
const refusedAtRuntime = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};
const runs = (source: string, result = 'ran'): void => {
  expect(evaluated(source), source).toBe(result);
};
const SMALL = 'type Small = uint8 where this < 10; ';
const BELOW = 'type Below<N: uint8> = uint8 where this < N; ';

test('a constant holds a function that takes or returns a refinement', () => {
  runs(`${SMALL}const f = (x: Small): string => 'ran'; f(7);`);
  runs(`${SMALL}const f = (x: uint8): Small => 7; String(f(1));`, '7');
  runs(`${SMALL}function g(x: Small): string { return 'ran'; } const f = g; f(7);`);
  runs(`${SMALL}const o = { m(x: Small): string { return 'ran'; } }; o.m(7);`);
  runs(`${SMALL}const [f] = [(x: Small): string => 'ran']; f(7);`);
  runs(`${SMALL}const { f } = { f: (x: Small): string => 'ran' }; f(7);`);
  runs(`${SMALL}class A { m(x: Small): string { return 'ran'; } } const m = new A().m; 'ran';`);
});

test('and one that applies a generic refinement', () => {
  runs(`${BELOW}const f = (x: Below.<9>, y: Below.<20>): string => 'ran'; f(7, 11);`);
  runs(`${BELOW}function make() { return (x: Below.<9>): string => 'ran'; } make()(7);`);
  runs(`${BELOW}function g<M: uint8>() { const f = (x: Below.<M>): string => 'ran'; return f(3); } g.<9>();`);
  runs('type Below<T: type, N: uint8> = { v: T, n: uint8 } where this.n < N; const f = (x: Below.<string, 9>): string => x.v; f({ v: \'ran\', n: 1 });');
});

test('a generic class applied to a refinement is constructed as that application', () => {
  runs(`${SMALL}const m = new Map.<string, Small>(); m.set('a', 7); String(m.size);`, '1');
  runs(`${SMALL}const s = new Set.<Small>([5]); String(s.has(5));`, 'true');
  runs(`${SMALL}class B<T: type> {} const b = new B.<Small>(); 'ran';`);
});

test('the function keeps the clauses for what it is called with', () => {
  refused(`${SMALL}const f = (x: Small): string => 'ran'; f(20);`);
  refusedAtRuntime(`${SMALL}const f = (x: Small): string => 'ran'; function g(a: any): string { return f(a); } g(20);`);
  refusedAtRuntime(`${BELOW}const f = (x: Below.<9>): string => 'ran'; function g(a: any): string { return f(a); } g(9);`);
  runs(`${BELOW}const f = (x: Below.<9>): string => 'ran'; function g(a: any): string { return f(a); } g(8);`);
});

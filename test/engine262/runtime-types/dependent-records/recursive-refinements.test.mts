import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-type-alias-declarations: an alias may refer to itself through a
 * position that holds a reference. Where the alias refines a type, the
 * reference is to the refinement (#sec-where-clauses), so its clauses hold of
 * every value within a value, where a constant is written and at a boundary.
 */
const refused = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-assignability' } });
};
const refusedAtRuntime = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};
const runs = (source: string, result: string): void => {
  expect(evaluated(source), source).toBe(result);
};
const LIST = 'type List = { n: uint8, next: List | null } where this.n < 10; ';
const BELOW = 'type Below<N: uint8> = { n: uint8, next: Below.<N> | null } where this.n < N; ';

test('a literal is a value of a recursive refinement', () => {
  runs(`${LIST}const a: List = { n: 1, next: null }; String(a.n);`, '1');
  runs(`${LIST}const a: List = { n: 1, next: { n: 2, next: null } }; String(a.next?.n);`, '2');
  runs(`${LIST}function f(x: List): string { return 'ran'; } f({ n: 1, next: { n: 2, next: null } });`, 'ran');
  runs(`${BELOW}const a: Below.<9> = { n: 1, next: { n: 2, next: null } }; String(a.next?.n);`, '2');
  runs('type Tree = { n: uint8, kids: [].<Tree> } where this.n < 10; const t: Tree = { n: 3, kids: [{ n: 4, kids: [] }] }; String(t.kids.length);', '1');
  runs('type Pair = [uint8, Pair | null] where this[0] < 10; const p: Pair = [1, [2, null]]; String(p[0]);', '1');
});

test('a constant at any depth is judged by the clauses there', () => {
  refused(`${LIST}const a: List = { n: 20, next: null };`);
  refused(`${LIST}const a: List = { n: 1, next: { n: 20, next: null } };`);
  refused(`${LIST}function f(x: List): void {} f({ n: 1, next: { n: 2, next: { n: 20, next: null } } });`);
  refused(`${BELOW}const a: Below.<9> = { n: 1, next: { n: 9, next: null } };`);
  refused('type Tree = { n: uint8, kids: [].<Tree> } where this.n < 10; const t: Tree = { n: 3, kids: [{ n: 40, kids: [] }] };');
  refused('type Pair = [uint8, Pair | null] where this[0] < 10; const p: Pair = [1, [20, null]];');
  refused("type Json = string | null | [].<Json> where this !== 'a'; const j: Json = ['b', 'a'];");
});

test('a clause reads the values within', () => {
  const SORTED = 'type Sorted = { n: uint8, next: Sorted | null } where this.next === null || this.n < this.next.n; ';
  runs(`${SORTED}const a: Sorted = { n: 3, next: { n: 4, next: null } }; 'ran';`, 'ran');
  refused(`${SORTED}const a: Sorted = { n: 3, next: { n: 2, next: null } };`);
  runs("type Node<T: type> = { v: T, next: Node.<T> | null } where this.next !== this; const a: Node.<string> = { v: 'x', next: { v: 'y', next: null } }; a.next?.v;", 'y');
});

test('the check of a value reaches the clauses at every depth', () => {
  refusedAtRuntime(`${LIST}const u: any = { n: 1, next: { n: 20, next: null } }; const a: List = u;`);
  refusedAtRuntime(`${BELOW}const u: any = { n: 1, next: { n: 9, next: null } }; const a: Below.<9> = u;`);
  runs(`${LIST}const u: any = { n: 1, next: { n: 2, next: null } }; const a: List = u; String(a.n);`, '1');
});

test('a store to a member is one of the refinement', () => {
  runs(`${LIST}function f(a: List, b: List): void { a.next = b; } 'ran';`, 'ran');
  refused(`${LIST}function f(a: List): void { a.next = { n: 20, next: null }; }`);
});

test('a type is itself wherever it is written', () => {
  runs(`${BELOW}let a: Below.<9> = { n: 1, next: null }; let b: Below.<9> = a; String(b.n);`, '1');
  runs(`${BELOW}function f(): [].<Below.<9>> { return []; } const a: [].<Below.<9>> = f(); String(a.length);`, '0');
  runs(`${BELOW}const f: (x: Below.<9>) => string = (x: Below.<9>): string => 'ran'; f({ n: 1, next: null });`, 'ran');
  runs(`${BELOW}interface I { r: Below.<9>; } class C implements I { r: Below.<9> = { n: 1, next: null }; } const i: I = new C(); String(i.r.n);`, '1');
  runs(`${BELOW}type B9 = Below.<9>; const a: B9 = { n: 1, next: null }; const b: Below.<9> = a; String(b.n);`, '1');
  refused(`${BELOW}function f(a: Below.<9>): void { const b: Below.<8> = a; }`);
});

test('two refinements that name each other hold at every depth', () => {
  const AB = 'type A = { n: uint8, b: B | null } where this.n < 10; type B = { m: uint8, a: A | null } where this.m > 10; ';
  runs(`${AB}const x: A = { n: 1, b: { m: 11, a: { n: 2, b: null } } }; String(x.b?.m);`, '11');
  refused(`${AB}const x: A = { n: 1, b: { m: 1, a: null } };`);
  refused(`${AB}const x: A = { n: 1, b: { m: 11, a: { n: 20, b: null } } };`);
});

test('a refinement that is its own base, or an alternative of it, denotes no type', () => {
  for (const source of [
    'type N<T: type> = N.<T> where this !== null; type A = N.<uint8>;',
    'type N<T: type> = N.<T> | null where this !== null; type A = N.<uint8>;',
    'type N<T: type> = N.<T> & { a: uint8 } where this !== null; type A = N.<uint8>;',
    'type M = N where this !== null; type N = M where this !== null; let a: N = 5;',
  ]) expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
});

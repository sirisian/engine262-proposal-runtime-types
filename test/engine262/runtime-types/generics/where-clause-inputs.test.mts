import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: a clause reads only its declaration's own inputs and
 * never suspends. It may not read new.target or contain await or yield, and
 * it reads `this` and `super` only as a refinement's subject or a method's
 * receiver, judged at the declaration against the instance type.
 */

const refused = (source: string, rule = 'rt-compile-time-evaluability'): void => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};

test('a clause may not read new.target, or suspend', () => {
  refused('function h(i: uint8) where new.target === undefined { return i; }');
  refused('async function a(p: Promise.<uint8>) where (await p) > 0 { return 1; }');
  refused('function* g(i: uint8) where (yield i) > 0 { yield 7; }');
});

test('a declaration without a receiver may not read this', () => {
  refused('function f(i: uint8) where this.x > 0 { return i; }');
  refused('class V<N: uint32> where this.x > 0 { }');
});

test('a method\'s clause reads its receiver, judged at the declaration and checked at each call', () => {
  refused('value class C { x: uint8 = 1; m() where this.x > 300 { return 1; } }', 'rt-numeric-range');
  expect(evaluated('value class C { x: uint8 = 6; m() where this.x > 5 { return 1; } } String(new C().m());')).toBe('1');
  expect(observeScript('value class C { x: uint8 = 1; m() where this.x > 5 { return 1; } } new C().m();')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(evaluated('class B { get y(): uint8 { return (1 := uint8); } } class D extends B { m() where super.y > 0 { return 1; } } String(new D().m());')).toBe('1');
});

test('a refinement still reads this as its subject', () => {
  expect(evaluated("type P = { a: uint8 } where this.a > 0; 'ok';")).toBe('ok');
});

test('a parameter that has the name of a constant is not that constant', () => {
  const accepted = (source: string): void => expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
  for (const [form, place] of [
    [(clauses: string) => `function f<M: uint8>(v: uint8) ${clauses} { return v; }`, 'v'],
    [(clauses: string) => `class C<M: uint8> { m(v: uint8): uint8 ${clauses} { return v; } }`, 'return'],
    [(clauses: string) => `interface I<M: uint8> { m(v: uint8): uint8 ${clauses}; }`, 'return'],
    [(clauses: string) => `type A<M: uint8> = uint8 ${clauses};`, 'this'],
    [(clauses: string) => `function f(M: uint8, v: uint8) ${clauses} { return v; }`, 'v'],
  ] as const) {
    accepted(`const M = 5; ${form(`where ${place} > M where ${place} < 4`)}`);
    refused(`const M = 5; ${form(`where ${place} > M where ${place} < M`)}`, 'rt-impossible-test');
    refused(`const K = 5; ${form(`where ${place} > K where ${place} < 4`)}`, 'rt-impossible-test');
  }
  accepted("const M = 'a'; function f<M: string>(v: string) where v === M where v !== 'a' {}");
  // An applied refinement and a statement read it as the parameter too.
  refused('const N = 3; type A<N: uint8> = uint8 where this > N; function f(x: A.<10>) where x > 5 {}', 'rt-impossible-test');
  accepted('const N = 3; type A<N: uint8> = uint8 where this > N; function f(x: A.<1>) where x > 2 {}');
  expect(evaluated('const M = 5; function f<M: uint8>(v: uint8) { if (v === M) { if (v === 4) { return 1; } } return 2; } String(f.<4>(4));')).toBe('1');
  // A nearer declaration without one of its own still reads the constant.
  refused('const M = 5; function f<K: uint8>(v: uint8) where v > M { function g(w: uint8) where w > M where w < 4 {} }', 'rt-impossible-test');
});

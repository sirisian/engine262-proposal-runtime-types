import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: a clause is checked at each specialization once its
 * parameters are bound, and the arguments that a call or a construction infers
 * bind them as written ones do. What the header of the declaration applies is
 * owed for them as well.
 */
const refused = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
};
const refusedAtRuntime = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};
const runs = (source: string, result = 'ran'): void => {
  expect(evaluated(source), source).toBe(result);
};

test('a function is held to its clauses for the arguments that a call infers', () => {
  const F = "function f<N: uint8>(x: N): string where N > 100 { return 'ran'; } ";
  refused(`${F}f(5);`);
  runs(`${F}f(105);`);
  const G = "function f<T: type>(x: T): string where T !== string { return 'ran'; } ";
  refused(`${G}f('a');`);
  runs(`${G}f(5);`);
  refusedAtRuntime(`${G}const a: any = 'a'; f(a);`);
  refused("function f<T: type>(x: [].<T>): string where T !== string { return 'ran'; } f(['a']);");
  refused("function f<...I: [].<uint8>>(...x: I): string where I.length > 1 { return 'ran'; } f(1);");
  runs("function f<...I: [].<uint8>>(...x: I): string where I.length > 1 { return 'ran'; } f(1, 2);");
});

test('a parameter that the call leaves to its default is bound to it', () => {
  const F = "function f<N: uint8, M: uint8 = 5>(x: N): string where N > M { return 'ran'; } ";
  refused(`${F}f(4);`);
  runs(`${F}f(9);`);
  runs(`${F}f.<4, 3>(4);`);
});

test('a method is, with the arguments of its class', () => {
  const K = "class K<N: uint8> { m<M: uint8>(x: M): string where M > N { return 'ran'; } static s<M: uint8>(x: M): string where M > 9 { return 'ran'; } } ";
  refused(`${K}new K.<9>().m(5);`);
  runs(`${K}new K.<9>().m(15);`);
  refused(`${K}K.s(5);`);
  refused("interface I { m<N: uint8>(x: N): string where N > 9; } class C implements I { m<N: uint8>(x: N): string { return 'ran'; } } const i: I = new C(); i.m(5);");
});

test('a class is held to its clauses for the arguments that a construction infers', () => {
  const C = 'class C<N: uint8> where N > 100 { constructor(x: N) {} } ';
  refused(`${C}new C(5);`);
  refused(`${C}new C.<5>(5);`);
  runs(`${C}new C(105); 'ran';`);
  runs(`${C}const c: C.<105> = new C(105); 'ran';`);
  refusedAtRuntime(`${C}const a: any = 5; new C(a);`);
  runs(`${C}const a: any = 105; new C(a); 'ran';`);
  refusedAtRuntime(`${C}Reflect.construct(C, [5]);`);
  refused("const C = class<N: uint8> where N > 100 { constructor(x: N) {} }; new C(5);");
  refused("class C<N: uint8, M: uint8> where N < M { constructor(x: N, y: M) {} } new C(5, 4);");
  runs("class C<N: uint8, M: uint8> where N < M { constructor(x: N, y: M) {} } new C(4, 5); 'ran';");
  refused("class C<N: uint8, M: uint8 = 5> where N > M { constructor(x: N) {} } new C(4);");
  refused("class C<T: type> where T !== string { constructor(x: T) {} } new C('a');");
});

/**
 * #sec-constructing-a-generic-class: a construction infers its arguments from
 * the types that its own arguments have, as a call does. What the value is
 * counts only where its type isn't known.
 */
test('a class infers from the type of the argument, and from the value where it has none', () => {
  const C = (type: string) => `class C<T: type> where T !== string { constructor(x: T) {} } function make(x: ${type}): string { new C(x); return 'ran'; } `;
  runs(`${C('string | uint8')}make(5);`);
  runs(`${C('string | uint8')}make('a');`);
  runs(`${C('any')}make(5);`);
  refusedAtRuntime(`${C('any')}make('a');`);
  refused(`${C('string')}make('a');`);
  const P = 'class P<...I: [].<uint8>> where I.length > 1 { constructor(...x: I) {} } ';
  runs(`${P}new P(1, 2); 'ran';`);
  refusedAtRuntime(`${P}new P(1);`);
});

test('an inferred application owes what the header of the declaration applies', () => {
  const A = 'class A<N: uint8> where N > 100 { constructor(x: N) {} } ';
  refused(`${A}function f<N: uint8>(x: N): A.<N> | null { return null; } f(5);`);
  runs(`${A}function f<N: uint8>(x: N): A.<N> | null { return null; } f(105); 'ran';`);
  refused(`${A}class B<N: uint8> { a: A.<N> | null = null; constructor(x: N) {} } new B(5);`);
  runs(`${A}class B<N: uint8> { a: A.<N> | null = null; constructor(x: N) {} } new B(105); 'ran';`);
  refused(`${A}class B<N: uint8> extends A.<N> { constructor(x: N) { super(x); } } new B(5);`);
  runs(`${A}class B<N: uint8> extends A.<N> { constructor(x: N) { super(x); } } new B(105); 'ran';`);
  refused(`${A}const o = { f<N: uint8>(x: N): A.<N> | null { return null; } }; o.f(5);`);
});

/**
 * #sec-generic-where: a specialization clause that its bindings close is
 * checked in an unreachable statement as well, where a call's own arguments
 * reach no boundary.
 */
test('an application in an unreachable statement is judged as a written one is', () => {
  const F = "function f<N: uint8>(x: N): string where N > 100 { return 'f'; } ";
  refused(`${F}function g(): string { return 'left'; f.<5>(5); } g();`);
  refused(`${F}function g(): string { return 'left'; f(5); } g();`);
  runs(`${F}function g(): string { return 'left'; f(105); } g();`, 'left');
  const C = 'class C<N: uint8> where N > 100 { constructor(x: N) {} } ';
  refused(`${C}function g(): string { return 'left'; new C.<5>(5); } g();`);
  refused(`${C}function g(): string { return 'left'; new C(5); } g();`);
  runs(`${C}function g(): string { return 'left'; new C(105); } g();`, 'left');
  runs("function f<N: uint8>(x: N, y: uint8): string where y > 10 { return 'f'; } function g(): string { return 'left'; f(5, 5); } g();", 'left');
});

/** #sec-bindtypearguments: the value that a parameter admits is what its argument is, written or defaulted. */
test('a default is the application that writes it', () => {
  runs("type Small<N: uint8 = 9> = uint8 where this < N; let a: Small = 5; let b: Small.<9> = a; String(b);", '5');
  runs("interface I<N: uint8 = 9> { x: uint8 } function f(a: I, c: (x: I.<9>) => string): string { return c(a); } f({ x: 1 }, (x: I.<9>): string => 'ran');");
});

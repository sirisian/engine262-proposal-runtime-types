import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: an argument that names a value parameter of a
 * declaration around its application reads as that parameter, whatever the
 * declaration is and wherever in it the application is written. The clauses of
 * what is applied are judged under the parameter's domain and the clauses
 * around it, and an application that they rule out can hold in no
 * specialization.
 */
const refused = (source: string, rule = 'rt-where-unsatisfied'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
const A = 'class A<N: uint8> where N > 100 { static s() {} }';
const G = 'function g<N: uint8>() where N > 100 { return 1; }';
const L = 'type L<N: uint8> = [N].<uint8> | null where N > 100;';

/** The places of a class where an expression is evaluated. */
const values: readonly ((expression: string) => string)[] = [
  (e) => `m(): void { ${e}; }`,
  (e) => `static m(): void { ${e}; }`,
  (e) => `#m(): void { ${e}; }`,
  (e) => `constructor() { ${e}; }`,
  (e) => `get a(): any { return ${e}; }`,
  (e) => `a: any = ${e};`,
  (e) => `static a: any = ${e};`,
  (e) => `static { ${e}; }`,
  (e) => `m(x: any = ${e}): void {}`,
  (e) => `m(): void { const inner = () => { ${e}; }; }`,
  (e) => `operator +(o: any): any { return ${e}; }`,
];
/** The places of a class where a type is written. */
const types: readonly ((type: string) => string)[] = [
  (t) => `a: ${t} | null = null;`,
  (t) => `static a: ${t} | null = null;`,
  (t) => `accessor a: ${t} | null = null;`,
  (t) => `get a(): ${t} | null { return null; }`,
  (t) => `m(a: ${t}): void {}`,
  (t) => `m(): ${t} | null { return null; }`,
  (t) => `static m(a: ${t}): void {}`,
  (t) => `constructor(a: ${t}) {}`,
  (t) => `m(): void { let a: ${t} | null = null; }`,
  (t) => `m(v: any): any { return v is ${t}; }`,
  (t) => `m(): void { type Local = ${t}; }`,
  (t) => `m(): void { class Local { a: ${t} | null = null; } }`,
  (t) => `m(): void { const inner = (a: ${t}): void => {}; }`,
];

test('an application in a value of a class is judged under the clauses of the class', () => {
  for (const expression of ['g.<M>()', 'new A.<M>()', 'A.<M>.s()']) {
    for (const place of values) {
      refused(`${A} ${G} class B<M: uint8> where M < 50 { ${place(expression)} }`);
    }
    accepted(`${A} ${G} class B<M: uint8> where M < 150 { ${values.slice(0, 1).map((place) => place(expression)).join(' ')} }`);
  }
  for (const place of values) accepted(`${G} class B<M: uint8> where M < 150 { ${place('g.<M>()')} }`);
});

test('an application in a type of a class is judged under the clauses of the class', () => {
  for (const type of ['A.<M>', 'L.<M>']) {
    for (const place of types) {
      refused(`${A} ${L} class B<M: uint8> where M < 50 { ${place(type)} }`);
      accepted(`${A} ${L} class B<M: uint8> where M < 150 { ${place(type)} }`);
    }
  }
});

test('the domain of the parameter rules an application out as a clause does', () => {
  refused('class A<N: uint32> where N > 1000 {} class B<M: uint8> { a: A.<M> | null = null; }');
  refused('type Small = uint8 where this < 10; class A<N: uint8> where N > 20 {} class B<M: Small> { m(a: A.<M>): void {} }');
  accepted('type Small = uint8 where this < 10; class A<N: uint8> where N > 5 {} class B<M: Small> { m(a: A.<M>): void {} }');
});

test('an alias and an interface are declarations around an application', () => {
  refused(`${A} type T<M: uint8> = A.<M> where M < 50;`);
  refused(`${A} type T<M: uint8> = { a: A.<M> | null } where M < 50;`);
  refused(`${L} type T<M: uint8> = L.<M> where M < 50;`);
  refused('class A<N: uint32> where N > 1000 {} type T<M: uint8> = A.<M> | null;');
  refused('class A<N: uint32> where N > 1000 {} interface J<M: uint8> { a: A.<M> | null; }');
  refused('class A<N: uint32> where N > 1000 {} interface J<M: uint8> { m(a: A.<M>): void; }');
  accepted(`${A} type T<M: uint8> = { a: A.<M> | null } where M < 150;`);
  accepted(`${A} interface J<M: uint8> { a: A.<M> | null; }`);
});

test('each application within a type is judged, whatever stands before it', () => {
  const B = 'class Any<N: uint8> {}';
  for (const type of ['[Any.<M>, A.<M>]', '{ a: Any.<M>, b: A.<M> }', '(a: Any.<M>) => A.<M>', '[].<[Any.<M>, A.<M>]>', 'Any.<M> | A.<M>']) {
    for (const place of types) refused(`${A} ${B} class B<M: uint8> where M < 50 { ${place(`(${type})`)} }`);
    refused(`${A} ${B} type T<M: uint8> = ${type} where M < 50;`);
    accepted(`${A} ${B} class B<M: uint8> where M < 150 { a: (${type}) | null = null; }`);
    accepted(`${A} ${B} type T<M: uint8> = ${type} where M < 150;`);
  }
  refused(`${A} ${B} type T<M: uint8> = { a: Any.<M>, b: A.<1> };`);
});

test('a function that a constant holds, an async one and a generator are judged as any callable', () => {
  const inside = (declaration: string, call: string): string => `${declaration} class B<M: uint8> where M < 50 { m(): void { ${call}; } }`;
  refused(inside('const h = function <N: uint8>(): void where N > 100 {};', 'h.<M>()'));
  refused(inside('async function h<N: uint8>(): Promise.<void> where N > 100 {}', 'h.<M>()'));
  refused(inside('function* h<N: uint8>(): Generator.<uint8, void, void> where N > 100 {}', 'h.<M>()'));
  refused(inside('class X { h<N: uint8>(): void where N > 100 {} } const x: X = new X();', 'x.h.<M>()'));
  refused(inside('const o = { h<N: uint8>(): void where N > 100 {} };', 'o.h.<M>()'));
  accepted(inside('const h = function <N: uint8>(): void where N > 10 {};', 'h.<M>()'));
});

test('a clause is decided by the arguments that it reads, whatever the others are', () => {
  const P = 'class P<N: uint8, K: uint8> where K > 5 {}';
  for (const place of types) refused(`${P} class B<M: uint8> { ${place('P.<M, 1>')} }`);
  refused(`${P} class B<M: uint8> extends P.<M, 1> {}`);
  refused(`${P} function f<M: uint8>(a: P.<M, 1>): void {}`);
  refused(`${P} type T<M: uint8> = P.<M, 1> | null;`);
  refused('function g<N: uint8, K: uint8>(): void where K > 5 {} function f<M: uint8>(): void { g.<M, 1>(); }');
  accepted(`${P} class B<M: uint8> { a: P.<M, 6> | null = null; }`);
  refused('function g<N: uint8>(): void where false {} function f<M: uint8>(): void { g.<M>(); }');
});

test('a parameter that is bound to a constant is not taken for one of its name around the application', () => {
  accepted('function g<N: uint8, K: uint8>(): void where N !== K {} function f<N: uint8>(): void { g.<0, N>(); }');
  accepted('class P<N: uint8, K: uint8> where N < K {} function f<N: uint8>(a: P.<0, N>): void {}');
  refused('class P<N: uint8, K: uint8> where N === K {} function f<N: uint8>(a: P.<0, N>): void where N > 0 {}');
  accepted('class P<N: uint8, K: uint8> where N === K {} function f<N: uint8>(a: P.<0, N>): void where N < 5 {}');
});

test('an argument that is not known is no other that is not known', () => {
  const next = 'function next(n: uint8): uint8 { return n + 1; }';
  const P = 'class P<N: uint8, K: uint8> where N > 5 && K > 5 {}';
  const Q = 'class Q<N: uint8, K: uint8> where N > 5 && K < 3 {}';
  accepted(`${next} ${P} ${Q} class C<M: uint8> { a: P.<M, next(M)> | null = null; b: Q.<M, next(next(M))> | null = null; }`);
  accepted(`${next} ${P} function f<K: uint8>(a: P.<K, next(K)>): void where K > 7 {}`);
  accepted(`${next} class R<N: uint8, K: uint8> where N > 5 && K < 5 {} function f<K: uint8>(a: R.<K, next(K)>): void where K > 5 {}`);
  for (const place of types) refused(`${next} ${P} class B<M: uint8> where M < 3 { ${place('P.<M, next(M)>')} }`);
  refused(`${next} ${P} function f<M: uint8>(): void where M < 3 { new P.<M, next(M)>(); }`);
  refused(`${next} function g<N: uint8, K: uint8>(): void where N > 5 && K > 5 {} function f<M: uint8>(): void where M < 3 { g.<M, next(M)>(); }`);
});

test('an argument that is not known is not left to the default, and no clause that reads it is decided', () => {
  const next = 'function next(n: uint8): uint8 { return n + 1; }';
  for (const [declaration, apply] of [
    ['class P<N: uint8, K: uint8 = 3> where N < K {}', (list: string) => `let a: P.<${list}> | null = null;`],
    ['class P<N: uint8, K: uint8 = 3> where N < K {}', (list: string) => `new P.<${list}>();`],
    ['type P<N: uint8, K: uint8 = 3> = [N] where N < K;', (list: string) => `let a: P.<${list}> | null = null;`],
    ['function P<N: uint8, K: uint8 = 3>(): void where N < K {}', (list: string) => `P.<${list}>();`],
  ] as const) {
    accepted(`${next} ${declaration} ${apply('10, next(20)')}`);
    accepted(`${next} ${declaration} function f<M: uint8>(): void { ${apply('10, next(M)')} } f.<20>();`);
    accepted(`${next} ${declaration} function f<M: uint8>(): void { ${apply('M, next(M)')} } f.<20>();`);
    refused(`${next} ${declaration} function f<M: uint8>(): void where M > 3 { ${apply('M')} }`);
    // What the known arguments decide is decided.
    refused(`${next} ${declaration.replace('N < K', 'N < 9')} ${apply('10, next(20)')}`);
    refused(`${next} ${declaration.replace('N < K', 'N < 9')} function f<M: uint8>(): void where M > 20 { ${apply('M, next(M)')} }`);
  }
});

/** #sec-bindtypearguments: an argument is converted to the domain of the parameter that receives it. */
test('an argument is read at the domain of the parameter that receives it', () => {
  // Two arguments of two types are of one once they are bound.
  accepted('function g<N: uint8, K: uint8>(): void where N === K {} function f<M: uint16, J: uint8>(): void { g.<M, J>(); }');
  refused('function g<N: uint8, K: uint8>(): void where N === K {} function f<M: uint16, J: uint8>(): void where J > 5 && M < 3 { g.<M, J>(); }');
  // Arithmetic is that of the parameter's domain.
  accepted('function g<N: uint16>(): void where N + 1 > 255 {} function f<M: uint8>(): void { g.<M>(); }');
  // What the enclosing clauses hold of the argument, its order included, holds of the parameter.
  refused('function g<N: number>(): void where N > 5 {} function f<M: uint8>(): void where M < 3 { g.<M>(); }');
  refused('function g<N: number>(): void where N === 2.5 {} function f<M: uint8>(): void { g.<M>(); }');
  refused('function g<N: uint16, K: uint16>(): void where N < K {} function f<M: uint8, J: uint8>(): void where M > J { g.<M, J>(); }');
  accepted('function g<N: uint16, K: uint16>(): void where N < K {} function f<M: uint8, J: uint8>(): void where M !== J { g.<M, J>(); }');
  // A conversion that rounds can make equal what was not.
  accepted('function g<N: float32, K: float32>(): void where N === K {} function f<M: uint32, J: uint32>(): void where M > J { g.<M, J>(); }');
});

test('an argument that several declarations pass on is converted by each', () => {
  const chain = 'type A<N: uint8> = [N] where N > 3; type B<N: uint16> = { a: A.<N> } | null; type C<N: uint32> = { b: B.<N> | null };';
  accepted(`${chain} let c: C.<4> | null = null;`);
  refused(`${chain} let c: C.<2> | null = null;`);
  refused(`${chain} let c: C.<300> | null = null;`, 'rt-assignability');
  accepted('type A<N: number> = [N]; type B<N: uint16> = { a: A.<N> } | null; type C<N: uint32> = { b: B.<N> | null }; let c: C.<4> | null = null;');
  accepted('type A<...I: [].<uint8>> = I; type B<...I: [].<uint16>> = { a: A.<...I> } | null; type C<...I: [].<uint32>> = { b: B.<...I> | null }; let c: C.<4, 5> | null = null;');
});

test('an argument that has no value of the domain is refused, and one that has some is left to the specialization', () => {
  const N = 'class A<N: uint8> {}';
  refused(`${N} function f<M: uint16>(a: A.<M>): void where M > 300 {}`, 'rt-assignability');
  refused(`${N} class B<M: uint16> where M > 300 { a: A.<M> | null = null; }`, 'rt-assignability');
  refused('type Small = uint8 where this < 10; class A<N: Small> {} function f<M: uint8>(a: A.<M>): void where M > 20 {}', 'rt-assignability');
  accepted(`${N} function f<M: uint16>(a: A.<M>): void where M > 200 {}`);
  accepted('type Small = uint8 where this < 10; class A<N: Small> {} function f<M: uint8>(a: A.<M>): void where M > 5 {}');
});

test('a pack that is bound to known and unknown elements has its length and each of them', () => {
  const pack = (clause: string): string => `class P<...I: [].<uint8>> where ${clause} {}`;
  refused(`${pack('I.length > 2')} function f<M: uint8>(a: P.<M, 1>): void {}`);
  accepted(`${pack('I.length > 1')} function f<M: uint8>(a: P.<M, 1>): void {}`);
  refused(`${pack('I[1] > 5')} function f<M: uint8>(a: P.<M, 1>): void {}`);
  refused(`${pack('I[0] > 5')} function f<M: uint8>(a: P.<M, 1>): void where M < 5 {}`);
  accepted(`${pack('I[0] > 5')} function f<M: uint8>(a: P.<M, 1>): void where M < 9 {}`);
  refused(`${pack('I[0] < I[1]')} function f<M: uint8, K: uint8>(a: P.<M, K>): void where M > K {}`);
  refused(`${pack('I.every(i => i < 5)')} function f<M: uint8>(a: P.<M, 7>): void {}`);
  refused(`${pack('I.every(i => i < 5)')} function f<M: uint8>(a: P.<M, 3>): void where M > 5 {}`);
  accepted(`${pack('I.every(i => i < 5)')} function f<M: uint8>(a: P.<M, 3>): void where M > 2 {}`);
  refused(`${pack('I.some(i => i > 5)')} function f<M: uint8>(a: P.<M, 3>): void where M < 5 {}`);
  accepted(`${pack('I.some(i => i > 5)')} function f<M: uint8>(a: P.<M, 9>): void where M < 5 {}`);
});

test('a pack that is passed on whole is the pack around the application', () => {
  const P = 'class P<...I: [].<uint8>> where I.length > 2 {}';
  refused(`${P} function f<...J: [].<uint8>>(a: P.<...J>): void where J.length < 2 {}`);
  accepted(`${P} function f<...J: [].<uint8>>(a: P.<...J>): void where J.length < 5 {}`);
  refused('class Q<N: uint8, ...I: [].<uint8>> where N < 2 {} function f<...J: [].<uint8>>(a: Q.<5, ...J>): void {}');
  accepted('class Q<N: uint8, ...I: [].<uint8>> where N < 2 {} function f<...J: [].<uint8>>(a: Q.<1, ...J>): void {}');
});

test('an application that the clauses around it admit is judged by the specialization', () => {
  const B = `${A} class B<M: uint8> where M < 150 { m(): any { return new A.<M>(); } }`;
  expect(evaluated(`${B} String(new B.<120>().m() instanceof A);`)).toBe('true');
  expect(observeScript(`${B} new B.<20>().m();`)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

/** The refusal of an application is right exactly where no value of the parameter satisfies both clauses. */
test('an application is refused where the two clauses have no value in common, and nowhere else', () => {
  const clauses: readonly (readonly [string, (n: number) => boolean])[] = [
    ['# > 3', (n) => n > 3], ['# < 3', (n) => n < 3], ['# >= 3', (n) => n >= 3], ['# === 3', (n) => n === 3], ['# !== 3', (n) => n !== 3],
    ['(# > 2 && # < 5)', (n) => n > 2 && n < 5], ['(# < 2 || # > 4)', (n) => n < 2 || n > 4],
  ];
  const domain = Array.from({ length: 256 }, (_, n) => n);
  for (const [applied, holds] of clauses) {
    for (const [around, admits] of clauses) {
      const source = `class A<N: uint8> where ${applied.replaceAll('#', 'N')} {} class B<M: uint8> where ${around.replaceAll('#', 'M')} { a: A.<M> | null = null; }`;
      (domain.some((n) => holds(n) && admits(n)) ? accepted : refused)(source);
    }
  }
});

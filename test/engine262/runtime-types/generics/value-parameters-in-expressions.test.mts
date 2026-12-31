import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

/**
 * #sec-generic-parameters-as-values: an expression that names a value parameter
 * has the domain of the parameter as its Static Type, in every body that the
 * declaration contains.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;

test('every member of a class reads a value parameter at its domain', () => {
  for (const member of [
    'm(): any { const s: string = N; return s; }',
    'm(): string { return N; }',
    'get n(): string { return N; }',
    'static m(): any { const s: string = N; return s; }',
    'static { const s: string = N; }',
    'x: string = N;',
    '#x: string = N;',
    'm(): any { return () => { const s: string = N; return s; }; }',
    'm(): any { return class { x: string = N; }; }',
  ]) expect(rule(`{ class C<N: uint32> { ${member} } }`), member).toBe('rt-assignability');
  expect(evaluated('{ class C<N: uint32> { x: uint32 = N; static s(): uint32 { return N; } get n(): uint32 { return N; } m(): uint32 { return N * 2; } } const c = new C.<4>(); String([c.x, C.<3>.s(), c.n, c.m()]); }')).toBe('4,3,4,8');
  // What a member returns without an annotation has the type as well.
  expectStaticTypeError('{ class C<N: uint32> { m() { return N; } } const s: string = new C.<4>().m(); }');
  expect(evaluated('{ class C<N: uint32> { m() { return N; } } const n: uint32 = new C.<4>().m(); String(n); }')).toBe('4');
});

test('a value parameter does not mix with a number in a class either', () => {
  expect(rule('{ class C<N: uint32> { a: [N].<uint8>; full(): boolean { return this.a.length === N; } } }')).toBe('rt-disjoint-comparison');
  expect(rule('{ class C<N: uint32> { a: [N].<uint8>; room(n: number): boolean { return n < N; } } }')).toBe('rt-numeric-operator');
  expect(rule('{ class C<N: uint32> { twice(n: uint8): any { return n * N; } } }')).toBe('rt-numeric-operator');
  expect(evaluated('{ class C<N: uint32> { a: [N].<uint8>; full(): boolean { return this.a.length === number(N); } } String(new C.<4>().full()); }')).toBe('true');
  expect(evaluated('{ class C<N: number> { a: [N].<uint8>; full(): boolean { return this.a.length === N; } } String(new C.<4>().full()); }')).toBe('true');
});

test('the tests of a value parameter are judged in a class', () => {
  expect(rule("{ class C<N: 'a' | 'b'> { m(): any { if (N === 'c') return 1; return 2; } } }")).toBe('rt-impossible-test');
  expect(rule('{ enum E { A, B } class C<N: E> { m(): any { switch (N) { case E.A: return 1; } } } }')).toBe('rt-enum-case');
  expect(evaluated("{ enum E { A, B } class C<N: E> { m(): string { switch (N) { case E.A: return 'a'; case E.B: return 'b'; } } } new C.<E.B>().m(); }")).toBe('b');
});

test('a binding that a value parameter initializes has the domain', () => {
  for (const [head, tail] of [['function f<N: uint32>(): any {', '}'], ['class C<N: uint32> { m(): any {', '} }']]) {
    expectStaticTypeError(`{ ${head} const n = N; const s: string = n; return s; ${tail} }`);
    expectStaticTypeError(`{ ${head} let n := N; n = 'a'; return n; ${tail} }`);
  }
  expect(evaluated('{ function f<N: uint32>(xs: [N].<uint8>): number { const n = N; let sum = 0; for (let i = 0; i < n; ++i) sum += number(xs[i]); return sum; } String(f([1, 2, 3])); }')).toBe('6');
});

test('a nearer binding of the same name hides a value parameter', () => {
  for (const body of ["{ const N = 'a'; const s: string = N; return s; }", "const f = (N) => { const s: string = N; return s; }; return f('a');", "for (const N of ['a']) { const s: string = N; return s; }",
    "try { throw 'a'; } catch (N) { const s: string = N; return s; }"]) {
    expect(evaluated(`{ function f<N: uint32>(): any { ${body} } f.<4>(); }`), body).toBe('a');
    expect(evaluated(`{ class C<N: uint32> { m(): any { ${body} } } new C.<4>().m(); }`), body).toBe('a');
  }
  expect(evaluated("{ class C<N: uint32> { static m<N: string>(): string { return N; } } C.<4>.m.<'q'>(); }")).toBe('q');
});

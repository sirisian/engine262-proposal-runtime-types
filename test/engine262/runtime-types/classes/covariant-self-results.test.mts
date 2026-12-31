import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-interfaces-semantics, #sec-typed-classes: a member may give the class
 * itself where its interface or its base gives theirs, since the class extends
 * and implements what it writes while its members are judged.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;

test('a method of a class gives the class where its interface gives itself', () => {
  expect(evaluated('interface Copied { copy(): Copied; } class P implements Copied { x: uint8 = 1; copy(): P { const p = new P(); p.x = this.x; return p; } } String(new P().copy().x);')).toBe('1');
  expect(evaluated('interface Chain { next(): Chain | null; } class C implements Chain { next(): C | null { return null; } } String(new C().next());')).toBe('null');
  expect(evaluated('interface Chain<T: type> { v: T; next(): Chain.<T> | null; } class C<T: type> implements Chain.<T> { v: T; constructor(v: T) { this.v = v; } next(): C.<T> | null { return null; } } const c: Chain.<uint8> = new C.<uint8>(1); String([c.v, c.next()]);')).toBe('1,');
  // The class's bare name in its body is the class over its own parameters.
  expect(evaluated('interface Self<T: type> { me(): Self.<T>; } class C<T: type> implements Self.<T> { v: T; constructor(v: T) { this.v = v; } me(): C { return this; } } String(new C.<uint8>(1).me().v);')).toBe('1');
  expect(rule('interface Chain { next(): Chain | null; } class C implements Chain { next(): C | string { return "a"; } }')).toBe('rt-implements-contract');
  expect(rule('interface Chain<T: type> { v: T; next(): Chain.<T> | null; } class C<T: type> implements Chain.<T> { v: T; constructor(v: T) { this.v = v; } next(): C.<string> | null { return null; } }')).toBe('rt-implements-contract');
  // An instance of a class that doesn't say so is taken for its members.
  expect(evaluated('interface Chain { next(): Chain | null; } class C { next(): C | null { return null; } } class D extends C implements Chain {} const c: Chain = new D(); String(c.next());')).toBe('null');
  expect(rule('interface Chain { size: uint8; next(): Chain | null; } class C { next(): C | null { return null; } } class D extends C implements Chain { size: uint8 = 1; }')).toBe('rt-implements-contract');
});

test('an override gives the class where the base gives itself', () => {
  expect(evaluated('class A { next(): A | null { return null; } } class B extends A { next(): B | null { return null; } } String(new B().next());')).toBe('null');
  expect(evaluated('class A { get next(): A | null { return null; } } class B extends A { get next(): B | null { return null; } } String(new B().next);')).toBe('null');
  const Shape = 'abstract class Shape { abstract scaled(by: float32): Shape; abstract next(): Shape | null; } class Circle extends Shape { r: float32 = 1; scaled(by: float32): Circle { const c = new Circle(); c.r = this.r * by; return c; } next(): Circle | null { return null; } } ';
  expect(evaluated(`${Shape} String(new Circle().scaled(2).r);`)).toBe('2');
  expect(evaluated(`${Shape} function twice(s: Shape): Shape { return s.scaled(2); } String([twice(new Circle()) instanceof Circle, new Circle().next()]);`)).toBe('true,');
  expect(rule('class A { next(): A | null { return null; } } class B extends A { next(): string | null { return null; } }')).toBe('rt-inherited-contract');
  expect(rule('class A { all(): [].<A> { return [this]; } } class B extends A { all(): [].<B> { return [this]; } }')).toBe('rt-inherited-contract');
});

test('two classes that give each other keep the interfaces of both', () => {
  const both = 'interface I { make(): J | null; } interface J { make(): I | null; } class A implements I { make(): B | null { return new B(); } } ';
  expect(evaluated(`${both} class B implements J { make(): A | null { return null; } } String(new A().make() instanceof B);`)).toBe('true');
  expect(evaluated(`${both} class B { make(): A | null { return null; } } String(new A().make() instanceof B);`)).toBe('true');
  expect(rule(`${both} class B { make(): string { return ''; } }`)).toBe('rt-implements-contract');
});

test('what a method of a generic class gives is of what the class declares', () => {
  const Box = 'interface Holds<T: type> { v: T; } class Box<T: type> implements Holds.<T> { v: T; constructor(v: T) { this.v = v; } me(): Box.<T> { return this; } } ';
  expect(evaluated(`${Box} const h: Holds.<uint8> = new Box.<uint8>(1).me(); String(h.v);`)).toBe('1');
  expect(rule(`${Box} const h: Holds.<string> = new Box.<uint8>(1).me();`)).toBe('rt-assignability');
});

test('a partial names the class that it adds to', () => {
  // The class's own type has its members and its heritage when the partial is read.
  const E = '{ class E<T: type> { a: T | null = null; } partial class E { take(x: E): E { return x; } } ';
  expect(evaluated(`${E} const e = new E.<uint8>(); e.a = 5; String(e.take(e).a); }`)).toBe('5');
  expect(rule(`${E} new E.<uint8>().take(new E.<string>()); }`)).toBe('rt-assignability');
  const Self = '{ interface Self<T: type> { a: T | null; me(): Self.<T>; } class E<T: type> implements Self.<T> { a: T | null = null; me(): E { return this.take(this); } } partial class E { take(x: E): E { return x; } } ';
  expect(evaluated(`${Self} const e = new E.<uint8>(); e.me().take(e).me().a = 5; const s: Self.<uint8> = e; String(e.a); }`)).toBe('5');
  expect(rule(`${Self} const s: Self.<string> = new E.<uint8>().me(); }`)).toBe('rt-assignability');
});

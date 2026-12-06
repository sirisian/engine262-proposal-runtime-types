import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

const property = 'type Maker = { "new"(s: string): string };';
const classWithProperty = `
  class C {
    n: uint8;
    constructor(n: uint8) { this.n = n; }
    static new(s: string): string { return s; }
  }
`;

test('a method named new has its own receiver, parameters and result', () => {
  expect(evaluated(property + classWithProperty + `
    function use(k: Maker) { return k.new("p") + new k(7).n; }
    const saved: Maker = C;
    use(saved);
  `)).toBe('p7');
  expect(evaluated(property + 'type Quoted = { "new"(s: string): string };'
    + 'String(Reflect.isAssignable(Maker, Quoted) && Reflect.isAssignable(Quoted, Maker));')).toBe('true');
});

test('an open structural parameter can hold a plain object or an actual constructor', () => {
  expect(evaluated(property + classWithProperty + `
    let calls = 0;
    function use(k: Maker) {
      try { return String(new k(++calls).n); } catch (e) { return e.name; }
    }
    const plain = { new(s: string): string { return s; } };
    use(C) + "," + use(plain) + "," + calls;
  `)).toBe('1,TypeError,2');
  expect(observeScript(property + 'const k: Maker = { new(s: string): string { return s; } }; new k();'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-constructor-required' } });
});

test('a Function subclass can produce a constructible nominal instance', () => {
  expect(evaluated('class Base extends Function {} function use(k: Base) { return new k(); }'
    + 'const k = new Base("this.n=7"); String(use(k).n);')).toBe('7');
});

test('a reified value-class base forwards the actual constructor', () => {
  const mixin = 'function M<Base: type extends value>() { return value class extends Base {}; }';
  expect(evaluated(mixin + 'value class P { n: uint8; constructor(n: uint8) { this.n = n; } }'
    + 'const D = M.<P>(); String(new D(7).n);')).toBe('7');
  expect(evaluated(mixin + 'const D = M.<[2].<uint8>>(); const v = new D();'
    + 'v[1] = 3; String(v.length) + "," + v[1];')).toBe('2,3');
  expect(observeScript(mixin + 'M.<uint8>();')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('a type alias supplies the same specialized superclass and constructor', () => {
  expect(evaluated(`
    let count = 0;
    class Box<T: type> { static { count++; } x: T; constructor(x: T) { this.x = x; } }
    type B = Box.<uint8>;
    const applied = Box.<uint8>, before = count;
    class Child extends B {}
    const item = Reflect.construct(B, [8]);
    String(Object.getPrototypeOf(Child) === applied) + "," + String(Reflect.typeOf(item) === (type Box.<uint8>))
      + "," + new Child(7).x + "," + item.x + "," + (count - before);
  `)).toBe('true,true,7,8,0');
});

test('aliases preserve the distinct constructor identities selected for target and newTarget', () => {
  expect(evaluated(`
    class C { constructor() { this.actual = new.target; } }
    class Other {}
    type A = C; type O = Other;
    const x = Reflect.construct(A, [], O);
    String(x.actual === Other) + "," + String(x instanceof Other) + "," + String(x instanceof C);
  `)).toBe('true,true,false');
  expect(evaluated('type A = [2].<uint8>; const C = [2].<uint8>; value class V extends A {}'
    + 'function F() { this.actual = new.target; } const v = Reflect.construct(F, [], A);'
    + 'String(Object.getPrototypeOf(V) === C) + "," + String(v.actual === C);')).toBe('true,true');
});

test('opaque constructors keep ordinary effects and conversion-only types still fail', () => {
  expect(evaluated(`
    let log = "";
    class B { constructor() { log += "B"; } }
    const p = new Proxy(B, {
      get(t, k, r) { if (k === "prototype") log += "P"; return Reflect.get(t, k, r); },
      construct(t, a, n) { log += "C"; return Reflect.construct(t, a, n); }
    });
    function base() { log += "F"; return p; }
    class Child extends base() {} new Child(); log;
  `)).toBe('FPCB');
  expect(evaluated('let reads = 0; const args = { get length() { reads++; return 0; } };'
    + 'function use(x) { try { Reflect.construct(class {}, args, x); } catch (e) { return e.name; } }'
    + 'use(uint8) + "," + reads;')).toBe('TypeError,0');
});

test('the reflection type-input domain admits a class through a parameter', () => {
  expect(evaluated('class B { x: uint8 = 7; } function f(k: Reflect.TypeObject) { return new k().x; }'
    + 'String(f(B));')).toBe('7');
});

test('replacement and prototype changes can produce a constructor behind a nominal view', () => {
  expect(evaluated('class B {} class D extends B {} Object.setPrototypeOf(D, Function);'
    + 'const k: D = new D("this.n=7"); String(new k().n);')).toBe('7');
  expect(evaluated('class Brand {} function K() { this.n = 3; } Object.setPrototypeOf(K, Brand.prototype);'
    + 'const opaque: any = K; function use(k: Brand) { return new k().n; } String(use(opaque));')).toBe('3');
});

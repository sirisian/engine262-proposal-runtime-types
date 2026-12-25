import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: a signature that an interface, an object type or an
 * abstract method writes states the contract of a call by itself. The clauses
 * of a concrete function reject a call before evaluation only where the call
 * is known to reach that function. Where the program can have put another in
 * its place, the function actually obtained is asked when the call runs.
 */
const refused = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
};
const runs = (source: string, result = 'other'): void => {
  expect(evaluated(source), source).toBe(result);
};
const F = "function f(x: uint8): string where x > 10 { return 'own'; } ";
const OTHER = "function (x: uint8): string { return 'other'; }";
const M = "m(x: uint8): string where x > 10 { return 'own'; }";

test('a function whose binding the program writes is asked when the call runs', () => {
  runs(`${F}function g(): void { f = ${OTHER}; } g(); f(5);`);
  runs(`${F}globalThis.f = ${OTHER}; f(5);`);
  runs(`${F}eval("f = function () { return 'other'; }"); f(5);`);
  runs(`function d(target: any, context: any): any { return ${OTHER}; } @d ${F}f(5);`);
  runs(`let f = function (x: uint8): string where x > 10 { return 'own'; }; f = ${OTHER}; f(5);`);
});

test('another function of the same name keeps its own contract', () => {
  runs(`${F}let r = ''; { let f = ${OTHER}; r = f(5); } r;`);
  runs(`${F}function g(f: (x: uint8) => string): string { return f(5); } g(${OTHER});`);
  runs(`${F}function f(x: string): string { return 'other'; } f('a');`);
});

test('a property that the program writes is, whatever the store goes through', () => {
  runs(`${F}const o = { f }; o.f = ${OTHER}; o.f(5);`);
  runs(`const o = { ${M} }; o.m = ${OTHER}; o.m(5);`);
  runs(`const o = { ${M} }; const p: any = o; p.m = ${OTHER}; o.m(5);`);
  runs(`const o = { ${M} }; Object.defineProperty(o, 'm', { value: ${OTHER} }); o.m(5);`);
  runs(`const o = { ${M} }; function put(p: any, k: string): void { p[k] = ${OTHER}; } put(o, 'm'); o.m(5);`);
  refused(`const o = { ${M} }; o.m(5);`);
  refused(`const o = { ${M} }; const p = { m: 1 }; p.m = 2; o.m(5);`);
});

test('a clause of a function that a call runs can write it too', () => {
  runs(`const o = { ${M} }; function put(p: any): void where (p.m = ${OTHER}, true) {} put(o); o.m(5);`);
  runs(`const o = { ${M} }; class C { set a(p: any) where Reflect.set(p, 'm', ${OTHER}) {} } new C().a = o; o.m(5);`);
  runs(`${F}function put(p: any): void where (p.f = ${OTHER}, true) {} put(globalThis); f(5);`);
  refused(`const o = { ${M} }; function read(p: { n: uint8 }): void where p.n > 3 {} read({ n: 5 }); o.m(5);`);
});

test('a method of a class is, on the instance, the class or the prototype', () => {
  runs(`class C { ${M} } const c = new C(); const p: any = c; p.m = ${OTHER}; c.m(5);`);
  runs(`class C { ${M} } const p: any = C.prototype; p.m = ${OTHER}; new C().m(5);`);
  runs(`class C { static ${M} } const p: any = C; p.m = ${OTHER}; C.m(5);`);
  runs(`class C { ${M} } class D extends C { t(): string { return super.m(5); } } const p: any = C.prototype; p.m = ${OTHER}; new D().t();`);
  refused(`class C { ${M} } const c = new C(); c.m(5);`);
  refused(`class C { #${M} t(): string { return this.#m(5); } } const p: any = C.prototype; p.m = ${OTHER};`);
});

test('a class that the program writes, or a base that it links to another, is', () => {
  runs("let C = class { r: string = 'own'; constructor(x: uint8) where x > 10 {} }; C = class { r: string = 'other'; constructor(x: uint8) {} }; new C(5).r;");
  runs("class A { constructor(x: uint8) where x > 10 {} } class B { constructor(x: uint8) {} } class D extends A { r: string = 'other'; } Object.setPrototypeOf(D, B); new D(5).r;");
});

test('a setter is, as the store that calls it reaches it', () => {
  const S = 'set a(x: uint8) where x > 10 {}';
  runs(`let r = 'none'; const o = { ${S} }; Object.defineProperty(o, 'a', { set: () => { r = 'other'; } }); o.a = 5; r;`);
  runs(`let r = 'none'; class C { ${S} } const p: any = C.prototype; Object.defineProperty(p, 'a', { set: () => { r = 'other'; } }); new C().a = 5; r;`);
  refused(`const o = { ${S} }; o.a = 5;`);
});

test('a signature states the contract itself, whatever function is behind it', () => {
  refused(`interface I { m(x: uint8): string where x > 10; } class C implements I { m(x: uint8): string { return 'other'; } } const c = new C(); const p: any = c; p.m = ${OTHER}; const i: I = c; i.m(5);`);
  refused(`abstract class A { abstract m(x: uint8): string where x > 10; } class C extends A { m(x: uint8): string { return 'other'; } } const c = new C(); const p: any = c; p.m = ${OTHER}; const a: A = c; a.m(5);`);
  refused(`type O = { m(x: uint8): string where x > 10 }; const o: O = { m: ${OTHER} }; const p: any = o; p.m = ${OTHER}; o.m(5);`);
});

test('an override that weakens a clause is judged by its own', () => {
  const D = "class C { m(x: uint8): string where x > 10 { return 'own'; } } class D extends C { m(x: uint8): string where x > 2 { return 'other'; } } ";
  runs(`${D}new D().m(5);`);
  refused(`${D}new D().m(1);`);
});

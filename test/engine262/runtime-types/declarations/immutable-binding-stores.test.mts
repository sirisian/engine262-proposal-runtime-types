import { describe, expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, expectThrown, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * Spec: #sec-immutable-binding-stores and #sec-reference-alias-write-permission. A store to a binding that name
 * resolution proves immutable throws whenever it runs, so checked code refuses it where it is written.
 */

const refused = (source: string, rule = 'rt-immutable-binding') => expect(observeScript(source), source)
  .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });

describe('a store to an immutable binding', () => {
  test.each([
    ['assignment', 'a = 2;'],
    ['parenthesized assignment', '(a) = 2;'],
    ['logical or', 'a ||= 2;'],
    ['logical and', 'a &&= 2;'],
    ['postfix update', 'a++;'],
    ['prefix update', '--a;'],
    ['array target', '[a] = [2];'],
    ['array target with a default', '[a = 1] = [2];'],
    ['array rest target', '[...a] = [2];'],
    ['object target', '({ a } = { a: 2 });'],
    ['named object target with a default', '({ b: a = 3 } = { b: 2 });'],
    ['object rest target', '({ ...a } = { b: 2 });'],
    ['nested target', '[{ b: [a] }] = [{ b: [2] }];'],
    ['for-of head', 'for (a of [1, 2]) {}'],
    ['for-of head with a pattern', 'for ([a] of [[1]]) {}'],
    ['for-in head', 'for (a in { b: 1 }) {}'],
    ['a closure', 'const g = () => { a = 2; };'],
  ])('is refused for a const: %s', (_, store) => refused(`function f(v: any): void { const a: any = v; ${store} }`));

  test.each([
    ['a const without an annotation', 'function f(): void { const a = 1; a = 2; }'],
    ['a const, by a compound assignment', 'function f(): void { const a: uint8 = 1; a += 1; }'],
    ['a const of the program, from a function', 'const limit: uint8 = 1; function f(): void { limit = 2; }'],
    ['the counter of a loop', 'function f(): void { for (const i: uint8 = 0; i < 5; i++) {} }'],
    ['the binding of a for-of loop', 'function f(): void { for (const a of [1]) { a = 2; } }'],
    ['the binding of a for-in loop', 'function f(): void { for (const k in { b: 1 }) { k = "c"; } }'],
    ['a destructured const', 'const [p, q]: [uint8, uint8] = [1, 2]; p = 3;'],
    ['the rest of an object pattern', 'function f(): void { const { a, ...b }: any = { a: 1 }; b = {}; }'],
    ['a using binding', 'function f(): void { using r = null; r = null; }'],
    ['a const ref', 'function f(): void { let x: uint8 = 1; const ref r = x; r = 2; }'],
    ['the const ref of a loop', 'function f(xs: [].<uint8>): void { for (const ref x of xs) { x = 1; } }'],
    ['a type alias', 'type T = uint8; function f(): void { T = 1; }'],
    ['a class name in a method', 'class C { x: uint8 = 1; m(): void { C = null; } }'],
    ['a class name in a field initializer', 'class C { x: any = (C = null); }'],
    ['a class name in a static block', 'class C { x: uint8 = 1; static { C = null; } }'],
    ['the name of a class expression', 'const K = class N { x: uint8 = 1; m(): void { N = null; } };'],
    ['the name of a function expression', 'const g = function h(a: uint8): void { h = null; };'],
    ['the name of a generator expression', 'const g = function* h(a: uint8): Generator.<uint8> { h = null; yield a; };'],
    ['a const in the function a sloppy eval runs in', 'function outer() { const a = 1; eval("1"); (function (): void { a = 3; })(); }'],
    ['a const, with a sloppy eval in another function', 'const a = 1; function other() { eval("var a = 2"); } function f(): void { a = 3; }'],
  ])('is refused: %s', (_, source) => refused(source));

  test.each([
    ['a const of a match pattern', 'function f(v: uint8): any { return match (v) { when const a: { a = 2; a; } }; }'],
    ['a const of a nested match pattern', 'function f(v: any): any { return match (v) { when { x: const a }: { a = 2; a; } default: 0; }; }'],
    ['a const of a match pattern, in its guard', 'function f(v: uint8): any { return match (v) { when const a if (a++ > 1): 1; default: 0; }; }'],
    ['a name of an is pattern', 'function f(v: any): void { if (v is let a: uint8) { a = 2; } }'],
    ['a name of an is pattern over a const', 'const a = 1; function f(v: any): void { if (v is let a: uint8) { a = 2; } }'],
    ['a name of an is pattern over the let of its loop', 'function f(v: any): void { for (let a: uint8 = 0; v is let a: uint8; ) { a = 1; } }'],
  ])('is refused: %s', (_, source) => refused(source, 'rt-immutable-pattern-binding'));

  test('is refused for an import, before a module body runs', async () => {
    const producer = 'export let x: uint8 = 1; export class C { v: uint8 = 1; } export default 5;';
    for (const main of [
      'import { x } from "producer"; function f(): void { x = 2; }',
      'import { x as y } from "producer"; function f(): void { y++; }',
      'import { x } from "producer"; function f(): void { x += 1; }',
      'import d from "producer"; function f(): void { [d] = [2]; }',
      'import { C } from "producer"; function f(): void { C = null; }',
      'import * as ns from "producer"; function f(): void { ns = null; }',
      'import { x } from "producer"; function f(): void { let ref r = x; r = 2; }',
    ]) {
      expect(await observeModuleGraph({ producer, main }), main)
        .toMatchObject({ status: 'rejected', errorClass: 'StaticTypeError', bodyEntries: [], diagnostic: { rule: 'rt-immutable-binding' } });
    }
  });

  test('names the binding and what to write', () => {
    expectThrown('const limit: uint8 = 1; function f(): void { limit = 2; }', '"limit" is declared `const` and cannot be assigned; declare it `let` to assign it');
    expectThrown('function f(): void { let x: uint8 = 1; const ref r = x; r = 2; }', '"r" is a `const ref`, which reads its referent and stores nothing to it; declare it `let ref` to store through it');
    expectThrown('function f(v: any): void { if (v is let a: uint8) { a = 2; } }', '"a" is an immutable pattern binding, as every name an `is` pattern binds is; copy it to a `let` to assign it');
    expectThrown('function f(): void { const x: uint8 = 1; let ref r = x; r = 2; }', '"r" refers to "x", an immutable binding, so nothing can be stored through it');
  });
});

describe('a compound assignment that may call a declared operator', () => {
  const Vec = 'class Vec { v: uint8 = 1; operator+=(o: uint8): void { this.v += o; } } ';
  test.each([
    ['of the target\'s class', `${Vec} function f(): uint8 { const a = new Vec(); a += 2; return a.v; } String(f());`],
    ['of a class the checker does not know', `${Vec} function f(v: any): uint8 { const a: any = v; a += 2; return a.v; } String(f(new Vec()));`],
    ['of a subclass', 'class A { v: uint8 = 1; operator+(o: uint8): A { return this; } } class B extends A { operator+=(o: uint8): void { this.v += o; } } function f(v: A): uint8 { const a: A = v; a += 2; return a.v; } String(f(new B()));'],
    ['of a subclass of Function', 'class F extends Function { v: uint8 = 1; operator+=(o: uint8): void { this.v += o; } } function f(v: any): uint8 { const a: () => any = v; a += 2; return v.v; } String(f(new F()));'],
    ['of a value behind an is pattern', `${Vec} function f(v: any): uint8 { if (v is let a) { a += 2; return a.v; } return 0; } String(f(new Vec()));`],
    ['through an alias', `${Vec} function f(): uint8 { const a: Vec = new Vec(); let ref r = a; r += 2; return a.v; } String(f());`],
  ])('is left to the run time: %s', (_, source) => expect(evaluated(source)).toBe('3'));

  test('is refused where no value can declare one', () => {
    for (const [type, value, operand] of [
      ['uint8', '1', '1'], ['string', '"a"', '"b"'], ['bigint', '1n', '1n'], ['uint8 | null', '1', '1'],
      ['complex128', '1 + 2i', '1'], ['float32x4', 'float32x4(1, 2, 3, 4)', 'a'],
    ]) refused(`function f(): void { const a: ${type} = ${value}; a += ${operand}; }`);
  });

  test('is always a store as an update, whose operator gives the new value', () => {
    refused('class V { x: uint8 = 1; operator++(): V { this.x += 1; return this; } } function f(): void { const a = new V(); a++; }');
  });
});

describe('a logical assignment', () => {
  test('is left alone where it keeps the value it finds', () => {
    expect(evaluated('type R = uint8; function f(): any { return (R ??= undefined); } String(f() === R);')).toBe('true');
    expect(evaluated('type R = uint8; function f(): any { return (R ||= undefined); } String(f() === R);')).toBe('true');
    expect(evaluated('class C { x: uint8 = 1; static m(): any { return (C ??= null); } } String(C.m() === C);')).toBe('true');
  });

  test('is refused where it may store', () => {
    refused('function f(v: uint8): void { const a: uint8 = v; a ||= 2; }');
    refused('function f(v: uint8): void { const a: uint8 = v; a &&= 2; }');
    refused('function f(v: uint8 | null): void { const a: uint8 | null = v; a ??= 2; }');
    refused('type R = uint8; function f(): void { R &&= undefined; }');
  });
});

describe('a store through an alias of an immutable binding', () => {
  test.each([
    ['of a const', 'function f(): void { const x: uint8 = 1; let ref r = x; r = 2; }'],
    ['of a const, by an update', 'function f(): void { const x: uint8 = 1; let ref r = x; r++; }'],
    ['of a const, by a compound assignment', 'function f(): void { const x: uint8 = 1; let ref r = x; r += 2; }'],
    ['of a const, by a pattern', 'function f(): void { const x: uint8 = 1; let ref r = x; [r] = [2]; }'],
    ['of an alias of a const', 'function f(): void { const x: uint8 = 1; let ref r = x; let ref q = r; q = 2; }'],
    ['of a const ref to a let', 'function f(): void { let x: uint8 = 1; const ref r = x; let ref q = r; q = 2; }'],
    ['of a const of the program', 'const x: uint8 = 1; function f(): void { let ref r = x; r = 2; }'],
    ['of a name an is pattern binds', 'function f(v: any): void { if (v is let a: uint8) { let ref r = a; r = 2; } }'],
    ['of a const on one path', 'function f(c: boolean): void { const x: uint8 = 1; let y: uint8 = 3; let ref r = x; if (c) { ref r = y; } r = 2; }'],
    ['of a const, after a loop', 'function f(): void { const x: uint8 = 1; let ref r = x; for (let i: uint8 = 0; i < 3; ) { i++; } r = 2; }'],
  ])('is refused: %s', (_, source) => refused(source));

  test('is accepted where the alias is only read, or refers to something else by then', () => {
    expect(evaluated('function f(): uint8 { const x: uint8 = 1; let ref r = x; return r; } String(f());')).toBe('1');
    expect(evaluated('function f(): uint8 { const x: uint8 = 1; let y: uint8 = 3; let ref r = x; ref r = y; r = 2; return y; } String(f());')).toBe('2');
    // The update of a loop runs after its body, which has moved the alias by then.
    expect(evaluated('function f(): uint8 { const x: uint8 = 1; let y: uint8 = 3; let ref r = x; for (let i: uint8 = 0; i < 1; i++, r = 2) { ref r = y; } return y; } String(f());')).toBe('2');
    expect(evaluated('function f(): uint8 { let x: uint8 = 1; let ref r = x; let ref q = r; q = 2; return x; } String(f());')).toBe('2');
    expect(evaluated('class P { v: uint8 = 1; } function f(): uint8 { const a: P = new P(); let ref r = a; r.v = 5; return a.v; } String(f());')).toBe('5');
    expect(evaluated('function f(): uint8 { const a: [].<uint8> = [1]; let ref r = a[0]; r = 5; return a[0]; } String(f());')).toBe('5');
  });

  test('is left to the run time where a function writes its ref parameter', () => {
    expect(evaluated('function w(ref p: uint8): void { p = 9; } function f(): string { const x: uint8 = 1; try { w(ref x); return "stored"; } catch (e) { return e.name; } } f();')).toBe('TypeError');
  });
});

describe('a store to something else', () => {
  test.each([
    ['a parameter over a const', 'const x: uint8 = 1; function f(x: uint8): uint8 { x = 2; return x; } String(f(1));', '2'],
    ['a parameter with a default over a const', 'const x: uint8 = 1; function f(x: uint8 = 3): uint8 { x = 2; return x; } String(f());', '2'],
    ['a var over a const', 'const x: uint8 = 1; function f(): uint8 { var x: uint8 = 1; x = 2; return x; } String(f());', '2'],
    ['a let over a const', 'function f(): uint8 { const x: uint8 = 1; { let x: uint8 = 1; x = 2; return x; } } String(f());', '2'],
    ['a let after a const of an inner block', 'function f(): uint8 { { const x: uint8 = 1; } let x: uint8 = 1; x = 2; return x; } String(f());', '2'],
    ['a catch parameter over a const', 'function f(): any { const e: uint8 = 1; try { throw 1; } catch (e) { e = 2; return e; } } String(f());', '2'],
    ['a let of a match pattern over a const', 'const a: uint8 = 9; function f(v: uint8): any { return match (v) { when let a: { a = 2; a; } }; } String(f(1));', '2'],
    ['a let in a match arm over a const of its pattern', 'function f(v: uint8): any { return match (v) { when const a: { let a = 1; a = 2; a; } }; } String(f(1));', '2'],
    ['a let over the name of an is pattern', 'function f(v: any): any { if (v is let a: uint8) { let a: uint8 = 1; a = 2; return a; } return 0; } String(f(uint8(1)));', '2'],
    ['a var of the name of its function expression', 'const f = function g(): any { { var g: any = 1; } g = 2; return g; }; String(f());', '2'],
    ['a member of a const', 'function f(): uint8 { const o: { a: uint8 } = { a: 1 }; o.a = 2; return o.a; } String(f());', '2'],
    ['an element of a const', 'function f(): uint8 { const o: [].<uint8> = [1]; [o[0]] = [2]; return o[0]; } String(f());', '2'],
    ['a member through a const ref', 'function f(): uint8 { const o: { a: uint8 } = { a: 1 }; const ref r = o; r.a = 2; return o.a; } String(f());', '2'],
    ['the name a class declaration declares around it', 'class C { x: uint8 = 1; } const D: any = C; function f(): void { C = D; } f(); String(C === D ? 2 : 0);', '2'],
    ['the name of an enum', 'enum E { A, B } function f(): void { E = null; } f(); String(E === null ? 2 : 0);', '2'],
  ])('is accepted: %s', (_, source, wanted) => expect(evaluated(source)).toBe(wanted));

  test.each([
    ['the object of a with statement', 'const x = 1; function f(o) { const t = match (o) { default: 1; }; with (o) { x = 2; } return o.x; } String(f({ x: 1 }));'],
    ['a var a sloppy eval adds around the store', 'const a = 1; function f(o) { const t = match (o) { default: 1; }; eval("var a = 5"); a = 2; return a; } String(f({}));'],
    ['a var a sloppy eval adds around a strict function', 'const a = 1; function f() { eval("var a = 5"); (function (): void { a = 2; })(); return a; } String(f());'],
    ['a var a sloppy eval adds over the name of a function expression', 'const f = function g() { eval("var g = 5"); (function (): void { g = 2; })(); return g; }; String(f());'],
  ])('is left to the run time: %s', (_, source) => expect(evaluated(source)).toBe('2'));

  test('does nothing for the name of a function expression in sloppy code', () => {
    expect(evaluated('const f = function g(x) { g = null; return match (x) { when 1: typeof g; default: "other"; }; }; f(1);')).toBe('function');
    refused('"use strict"; const f = function g(x) { g = null; return match (x) { when 1: "one"; default: "other"; }; };');
  });
});

test('code without types keeps the exception', async () => {
  for (const source of [
    'const x = 1; function f() { x = 2; } let r = "stored"; try { f(); } catch (e) { r = e.name; } r;',
    'class C { static m() { C = null; } } let r = "stored"; try { C.m(); } catch (e) { r = e.name; } r;',
  ]) {
    expect(evaluated(source), source).toBe('TypeError');
    expect(evaluatedFlagOff(source), source).toBe('TypeError');
  }
  expect(await observeModuleGraph({ producer: 'export let x = 1;', main: 'import { x } from "producer"; let r = "stored"; try { x = 2; } catch (e) { r = e.name; } if (r !== "TypeError") throw Error(r);' }))
    .toMatchObject({ status: 'fulfilled' });
});

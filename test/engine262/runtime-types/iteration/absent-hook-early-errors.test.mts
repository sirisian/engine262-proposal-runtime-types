import { describe, expect, test } from 'vitest';
import { evaluated, expectThrown, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * Spec: #sec-iteration-types, #sec-typed-resource-management and #sec-collection-construction with #sec-typed-storage.
 * An instance of a typed class is sealed, so a protocol hook that no class of its chain declares is absent and not only
 * unknown. A consumer that needs the hook, and has no other way to read the value, cannot run.
 */

const V = 'value class V { x: float32 = 1; y: float32 = 2; } ';
const refused = (source: string, rule: string) => expect(observeScript(source), source)
  .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });

describe('a consumer of a hook no class declares', () => {
  test.each([
    ['for-of', `${V} function f(v: V): void { for (const e of v) {} }`],
    ['an array spread', `${V} function f(v: V): any { return [...v]; }`],
    ['yield*', `${V} function* f(v: V): Generator.<any> { yield* v; }`],
    ['a binding pattern', `${V} function f(v: V): void { const [x, y] = v; }`],
    ['an empty pattern', `${V} function f(v: V): void { const [] = v; }`],
    ['an assignment pattern', `${V} function f(v: V): void { let a: any; [a] = v; }`],
    ['a parameter pattern', `${V} function f([a]: V): void {}`],
    ['a nested pattern', `${V} function f(o: { v: V }): void { const { v: [a] } = o; }`],
    ['for await', `${V} async function f(v: V): Promise.<void> { for await (const e of v) {} }`],
    ['an asynchronous yield*', `${V} async function* f(v: V): AsyncGenerator.<any> { yield* v; }`],
    ['a union of two such classes', `${V} class W { x: uint8 = 1; } function f(v: V | W): any { return [...v]; }`],
    ['a class held by reference', 'class W { x: uint8 = 1; } function f(w: W): any { return [...w]; }'],
    ['a class whose base has none either', 'class W { x: uint8 = 1; } class X extends W { y: uint8 = 1; } function f(x: X): void { for (const e of x) {} }'],
    ['a sealed hierarchy', 'sealed abstract class S { x: uint8 = 1; } class A extends S {} function f(s: S): void { for (const e of s) {} }'],
    ['a generic class', 'class G<T: type> { x: T; constructor(x: T) { this.x = x; } } function f(g: G.<uint8>): void { for (const e of g) {} }'],
    ['`this` of a generic class', 'class G<T: type> { x: T; constructor(x: T) { this.x = x; } m(): any { return [...this]; } }'],
    ['a class with a static hook only', 'class W { x: uint8 = 1; static *[Symbol.iterator]() {} } function f(w: W): any { return [...w]; }'],
    ['a class that converts to an array', 'class W { x: uint8 = 1; operator [].<uint8>() { return [this.x]; } } function f(w: W): void { const [a] = w; }'],
  ])('is refused: %s', (_, source) => refused(source, 'rt-iterable-required'));

  test.each([
    ['Set', `${V} function f(v: V): any { return new Set.<uint8>(v); }`],
    ['Map', `${V} function f(v: V): any { return new Map.<uint8, uint8>(v); }`],
    ['WeakSet', 'class C { x: uint8 = 1; } function f(c: C): any { return new WeakSet.<C>(c); }'],
    ['an annotated Set', `${V} function f(v: V): void { const s: Set.<uint8> = new Set(v); }`],
  ])('is refused as the source of a collection: %s', (_, source) => refused(source, 'rt-builtin-argument'));

  test('is refused as the source of an array', () => {
    refused(`${V} function f(v: V): any { return new [].<uint8>(v); }`, 'rt-call-argument');
    refused(`${V} function f(v: V): any { return new [2].<uint8>(v); }`, 'rt-call-argument');
  });

  test('is refused as a resource', () => {
    refused(`${V} function f(v: V): void { using r = v; }`, 'rt-disposal-contract');
    refused(`${V} class W { x: uint8 = 1; } function f(v: V | W): void { using r = v; }`, 'rt-disposal-contract');
    refused('class W { x: uint8 = 1; *[Symbol.iterator](): Generator.<uint8> { yield 1; } } function f(w: W): void { using r = w; }', 'rt-disposal-contract');
  });

  test('names the hook, and the pattern that reads the members', () => {
    expectThrown(`${V} function f(v: V): void { for (const e of v) {} }`, 'a value of "V" is not iterable, since it declares no [Symbol.iterator]');
    expectThrown(`${V} function f(v: V): void { const [x, y] = v; }`, 'a value of "V" is not iterable, since it declares no [Symbol.iterator]; "{ x, y }" reads its members by name');
    expectThrown(`${V} async function f(v: V): Promise.<void> { for await (const e of v) {} }`, 'since it declares neither [Symbol.asyncIterator] nor [Symbol.iterator]');
    expectThrown(`${V} function f(v: V): void { using r = v; }`, 'a using resource of type "V" declares no [Symbol.dispose] method');
  });

  test('is refused for a class of another module', async () => {
    expect(await observeModuleGraph({ producer: 'export value class V { x: float32 = 0; }', main: 'import { V } from "producer"; function f(v: V): void { const [x] = v; }' }))
      .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-iterable-required' } });
  });
});

describe('an array pattern over a class that converts to a tuple', () => {
  const pair = 'x: float32 = 1; y: float32 = 2; operator [float32, float32]() { return [this.x, this.y]; } ';
  test.each([
    ['a declaration', `value class P { ${pair} } function f(p: P): float32 { const [x, y] = p; return y; } String(f(new P()));`, '2'],
    ['an assignment', `class P { ${pair} } function f(p: P): float32 { let y: float32; [, y] = p; return y; } String(f(new P()));`, '2'],
    ['a parameter', `class P { ${pair} } function f([x, y]: P): float32 { return y; } String(f(new P()));`, '2'],
    ['an inherited conversion', `class P { ${pair} } class Q extends P { z: float32 = 3; } function f(q: Q): float32 { const [x, y] = q; return y; } String(f(new Q()));`, '2'],
    ['a conversion of a partial class', 'class P { x: float32 = 1; } partial class P { operator [float32, float32]() { return [this.x, 5]; } } function f(p: P): float32 { const [x, y] = p; return y; } String(f(new P()));', '5'],
  ])('is read through the conversion: %s', (_, source, expected) => {
    expect(evaluated(source)).toBe(expected);
  });

  test('and no other consumer uses the conversion', () => {
    refused(`class P { ${pair} } function f(p: P): any { return [...p]; }`, 'rt-iterable-required');
    refused(`class P { ${pair} } function f(p: P): void { for (const e of p) {} }`, 'rt-iterable-required');
  });
});

describe('a hook that is declared, or that may be there', () => {
  const yields = '*[Symbol.iterator](): Generator.<uint8> { yield 9; }';
  test.each([
    ['a method', `class C { x: uint8 = 1; ${yields} } function f(c: C): uint8 { const [a] = c; return a; } String(f(new C()));`, '9'],
    ['a method of a partial class', `class C { x: uint8 = 1; } partial class C { ${yields} } function f(c: C): uint8 { const [a] = c; return a; } String(f(new C()));`, '9'],
    ['a key held by a constant', 'const k = Symbol.iterator; class C { x: uint8 = 1; *[k](): Generator.<uint8> { yield 9; } } function f(c: C): uint8 { const [a] = c; return a; } String(f(new C()));', '9'],
    ['a key that is not established', 'function key(): any { return Symbol.iterator; } class C { x: uint8 = 1; *[key()](): Generator.<uint8> { yield 9; } } function f(c: C): any { const [a] = c; return a; } String(f(new C()));', '9'],
    ['a getter', 'class C { x: uint8 = 1; get [Symbol.iterator](): () => Generator.<uint8> { return function* (): Generator.<uint8> { yield 9; }; } } function f(c: C): uint8 { const [a] = c; return a; } String(f(new C()));', '9'],
    ['a field', 'class C { x: uint8 = 1; [Symbol.iterator] = [][Symbol.iterator].bind([9]); } function f(c: C): any { const [a] = c; return a; } String(f(new C()));', '9'],
    ['an implemented interface', `class C implements Iterable.<uint8> { x: uint8 = 1; ${yields} } function f(c: C): uint8 { const [a] = c; return a; } String(f(new C()));`, '9'],
    ['a subclass, once narrowed to it', `class C { x: uint8 = 1; } class D extends C { ${yields} } function f(c: C): uint8 { if (c is D) { const [a] = c; return a; } return 0; } String(f(new D()));`, '9'],
    ['a subclass, received as an iterable', `class C { x: uint8 = 1; } class D extends C { ${yields} } function f(c: Iterable.<uint8>): uint8 { const [a] = c; return a; } String(f(new D()));`, '9'],
    ['a base of the library', 'class C extends Array { x: uint8 = 1; } function f(c: C): any { const [a] = c; return a; } String(f(new C()));', 'undefined'],
    ['a base reached through a call', `const M = (B: any): any => class extends B { ${yields} }; class C extends M(Object) { x: uint8 = 1; } function f(c: C): any { const [a] = c; return a; } String(f(new C()));`, '9'],
    ['one alternative of a union', 'class C { x: uint8 = 1; } function f(c: C | [].<uint8>): uint8 { for (const e of c) return e; return 0; } String(f([9]));', '9'],
    ['the synchronous hook of an asynchronous consumer', `class C { x: uint8 = 1; ${yields} } async function f(c: C): Promise.<void> { for await (const e of c) {} } typeof f;`, 'function'],
    ['the source of a collection', `class C { x: uint8 = 1; ${yields} } function f(c: C | null): any { return new Set.<uint8>(c); } String(f(new C()).size) + String(f(null).size);`, '10'],
    ['a disposal method', 'let log = ""; class C { x: uint8 = 1; [Symbol.dispose](): void { log += "d"; } } function f(c: C): void { using r = c; } f(new C()); log;', 'd'],
    ['a resource that may be null', 'class C { x: uint8 = 1; } function f(c: C | null): void { using r = c; } f(null); "ran";', 'ran'],
  ])('is left alone: %s', (_, source, expected) => {
    expect(evaluated(source)).toBe(expected);
  });

  test.each([
    ['a dynamic class', 'dynamic class C { x: uint8 = 1; } function f(c: C): void { for (const e of c) {} }'],
    ['a class without types', 'class C {} function f(c: C): void { for (const e of c) {} }'],
    ['an interface', 'interface I { x: uint8; } function f(c: I): void { for (const e of c) {} }'],
    ['an object type', 'function f(c: { x: uint8 }): void { for (const e of c) {} }'],
    ['a type parameter', 'function f<T: type>(c: T): void { for (const e of c) {} }'],
  ])('is left to the run time: %s', (_, source) => {
    expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
  });

  test('a form that does not need the hook still runs', () => {
    const C = 'class C { x: uint8 = 3; } ';
    expect(evaluated(`${C} function g(x: uint8): uint8 { return x; } function f(c: C): uint8 { return g(...c); } String(f(new C()));`)).toBe('3');
    expect(evaluated(`${C} function f(c: C): any { return match (c) { when [let a]: a; default: 0; }; } String(f(new C()));`)).toBe('0');
    expect(evaluated(`${C} function f(c: C): any { const { x } = c; return x; } String(f(new C()));`)).toBe('3');
  });
});

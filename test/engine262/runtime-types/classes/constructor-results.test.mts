import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

// What `new C()` gives (#sec-specialization-lists). A constructor of a class
// without typed fields can return an object other than the one that it was called
// for, and the construction gives that object, whatever holds it afterwards.

const W = 'class Wrapper { constructor(o) { return o; } m(): uint8 { return 1; } } ';
test.each([
  ['a constant', `${W}const w = new Wrapper({ v: 1 }); String(w.v);`],
  ['a variable', `${W}let w = new Wrapper({ v: 1 }); String(w.v);`],
  ['a member of an object', `${W}const o = { w: new Wrapper({ v: 1 }) }; String(o.w.v);`],
  ['an element of an array', `${W}const list = [new Wrapper({ v: 1 })]; String(list[0].v);`],
  ['a nested member', `${W}const o = { a: [{ w: new Wrapper({ v: 1 }) }] }; String(o.a[0].w.v);`],
  ['the result of a function', `${W}function make(x: uint8) { return new Wrapper({ v: x }); } String(make(1).v);`],
  ['a class expression', 'const o = { w: new (class { constructor() { return { v: 1 }; } })() }; String(o.w.v);'],
  ['an instance of a class that extends it', 'class Wrapper { constructor(o) { return o; } } class Two extends Wrapper { } const w = new Two({ v: 1 }); String(w.v);'],
])('%s holds the object that the constructor returned', (_, source) => expect(evaluated(source)).toBe('1'));

test('a boundary at the class refuses that object', () => {
  expectThrownKind(`${W}const w: Wrapper = new Wrapper({ v: 1 });`, 'TypeError');
});

const T = 'class Wrapper { constructor(o: { v: uint8 }) { return o; } m(): uint8 { return 1; } } const w = new Wrapper({ v: 1 }); ';
test('the object that is returned types the construction', () => {
  expect(evaluated(`${T}const n: uint8 = w.v; String(n);`)).toBe('1');
  expectStaticTypeError(`${T}const s: string = w.v;`);
});

const some = (body: string) => `class Wrapper { constructor(o: { v: uint8 } | null) { if (o !== null) { return o; } } m(): uint8 { return 1; } } const w = new Wrapper(null); ${body}`;
test('and so does the class, where a path of the constructor returns none', () => {
  expect(evaluated(some('w instanceof Wrapper ? String(w.m()) : "no";'))).toBe('1');
  expect(evaluated(some("'v' in w ? 'v' : 'none';"))).toBe('none');
  expectStaticTypeError(some('const n: uint8 = w.m();'));
});

// -- instances all the same --------------------------------------------------------------------
const wrong = ' const s = new S(); const q: string = s.m();';
test.each([
  ['this', 'class S { constructor() { return this; } m(): uint8 { return 1; } }'],
  ['a primitive', 'class S { constructor() { return 1; } m(): uint8 { return 1; } }'],
  ['a proxy of this', 'class S { constructor() { return new Proxy(this, {}); } m(): uint8 { return 1; } }'],
  ['a proxy that a base class returns', 'class B { constructor() { return new Proxy(this, {}); } } class S extends B { m(): uint8 { return 1; } }'],
  ['the one instance, of a private field', 'class S { static #one = null; constructor() { if (S.#one) { return S.#one; } S.#one = this; } m(): uint8 { return 1; } }'],
  ['the one instance, of a typed field', 'class S { static one: S | null = null; constructor() { if (S.one !== null) { return S.one; } S.one = this; } m(): uint8 { return 1; } }'],
  ['the one instance, of a private field stored first', 'class S { static #one = null; constructor() { S.#one ??= this; return S.#one; } m(): uint8 { return 1; } }'],
  ['the one instance, of a variable of a function', 'function make(x: uint8) { let one = null; class S { constructor() { if (one) { return one; } one = this; } m(): uint8 { return 1; } } const s = new S(); const q: string = s.m(); }', true],
  ['the one instance, of a base that is given it', 'class S { static #one = null; constructor() { return S.#one || (S.#one = this); } m(): uint8 { return 1; } }'],
] as [string, string, true?][])('a constructor that returns %s gives an instance', (_, source, whole) => {
  expectStaticTypeError(whole ? source : source + wrong);
  if (!whole) expect(evaluated(`${source} const s = new S(); const t: S = s; String(t.m());`)).toBe('1');
});

test('the one instance is one', () => {
  expect(evaluated('class S { static #one = null; constructor() { if (S.#one) { return S.#one; } S.#one = this; } m(): uint8 { return 1; } } String(new S() === new S());')).toBe('true');
});

test.each([
  ['a private field that something else is stored to', 'class S { static #one = null; static set(v): void { S.#one = v; } constructor() { if (S.#one) { return S.#one; } } m(): uint8 { return 1; } } S.set({ v: 1 });'],
  ['a variable that something else is stored to', 'let one = null; class S { constructor() { if (one) { return one; } } m(): uint8 { return 1; } } one = { v: 1 };'],
])('%s can be another object', (_, source) => expect(evaluated(`${source} const s = new S(); String(s.v);`)).toBe('1'));

// -- a base class ------------------------------------------------------------------------------
test('a base class whose constructor returns an object gives it to the class that extends it', () => {
  expect(evaluated('class B { constructor(o) { return o; } } class D extends B { #x = 1; static has(o) { return #x in o; } } const o = {}; const d = new D(o); [d === o, D.has(o)].join();')).toBe('true,true');
  // The one instance of the base is none of the class that extends it.
  expect(ok("class B { static #one = null; constructor() { if (B.#one) { return B.#one; } B.#one = this; } } class D extends B { m(): uint8 { return 1; } } const d = new D(); d.m?.(); 'loads';")).toBe(true);
});
test('a base class that is not known can return anything', () => {
  expect(evaluated('function mix(x) { return x; } class B { } class D extends mix(B) { } const d = new D(); String(d instanceof B);')).toBe('true');
});
test('a base class of the language gives an instance', () => {
  expectStaticTypeError('class S extends Array { m(): uint8 { return 1; } } const s = new S(); const q: string = s.m();');
});
test('a class with typed fields gives an instance', () => {
  expectStaticTypeError('class S { x: uint8 = 1; } const s = new S(); const q: string = s.x;');
});

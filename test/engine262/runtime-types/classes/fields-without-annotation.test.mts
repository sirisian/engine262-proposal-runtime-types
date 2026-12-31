import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

// A field without an annotation (#sec-typed-classes). A read has the type of the
// initializer, until a test or a store says more. A store can put any value
// there, so that type proves nothing: no test of the field is dead, and what
// takes its value takes the value as it is.

test.each([
  ['a private field', "class S { #one = null; get(): any { if (this.#one) { return this.#one; } this.#one = {}; return this.#one; } } const s = new S(); String(s.get() === s.get());"],
  ['a public field', "class S { one = null; get(): any { if (this.one !== null) { return this.one; } this.one = {}; return this.one; } } const s = new S(); String(s.get() === s.get());"],
  ['a static field', "class S { static one = null; static get(): any { if (S.one) { return S.one; } S.one = {}; return S.one; } } String(S.get() === S.get());"],
  ['a private static field', "class S { static #one = null; static get(): any { if (S.#one) { return S.#one; } S.#one = {}; return S.#one; } } String(S.get() === S.get());"],
  ['a field that starts as undefined', "class S { one = undefined; get(): any { this.one ??= {}; return this.one; } } const s = new S(); String(s.get() === s.get());"],
  ['a field without an initializer', "class S { one; get(): any { if (!this.one) { this.one = {}; } return this.one; } } const s = new S(); String(s.get() === s.get());"],
])('%s is filled on its first use', (_, source) => expect(evaluated(source)).toBe('true'));

const stored = (initial: string, value: string, body: string) => `class S { a = ${initial}; } function f(s: S): any { ${body} } const s = new S(); s.a = ${value}; String(f(s));`;

test.each([
  ['typeof', stored('1', "'k'", "return typeof s.a === 'string' ? s.a.length : 0;"), '1'],
  ['typeof the other way round', stored('1', "'k'", "if (typeof s.a !== 'string') { return 0; } const q: string = s.a; return q;"), 'k'],
  ['a switch over typeof', stored('1', "'k'", "switch (typeof s.a) { case 'string': { const q: string = s.a; return q; } default: return 0; }"), 'k'],
  ['an equality', stored('1', "'k'", "if (s.a === 'k') { const q: string = s.a; return q; } return 0;"), 'k'],
  ['a switch', stored('1', "'k'", "switch (s.a) { case 'k': return 'found'; default: return 0; }"), 'found'],
  ['null', stored('1', 'null', 's.a === null ? 1 : 0; if (s.a == null) { return 1; } return 0;'), '1'],
  ['a truthy test', stored('false', "'k'", 'return s.a ? 1 : 0;'), '1'],
  ['a falsy test', stored('{}', 'null', 'return !s.a ? 1 : 0;'), '1'],
  ['is', stored('1', "'k'", 'if (s.a is string) { const q: string = s.a; return q; } return 0;'), 'k'],
  ['instanceof', stored('1', 'new Map()', 'if (s.a instanceof Map) { const m: Map = s.a; return m.size; } return -1;'), '0'],
  ['Array.isArray', stored('1', '[1, 2]', 'return Array.isArray(s.a) ? s.a.length : 0;'), '2'],
  ['a pattern', stored('1', "'k'", "return s is { a: 'k' } ? 1 : 0;"), '1'],
  ['match', stored('1', "'k'", 'return match (s.a) { when string: s.a.length; default: 0; };'), '1'],
  ['??', stored("'k'", 'null', 'return s.a ?? 1;'), '1'],
  ['a test of a member of its value', stored('{ b: 1 }', "{ b: 'k' }", "return s.a.b === 'k' ? 1 : 0;"), '1'],
  ['a test of an element of its value', stored('[1]', "['k']", "return s.a[0] === 'k' ? 1 : 0;"), '1'],
  ['a test within a subclass', "class S { a = 1; } class T extends S { m(): any { return this.a === 'k' ? 1 : 0; } } const t = new T(); t.a = 'k'; String(t.m());", '1'],
  ['a test within a typed class', "class S { a = 1; n: uint8 = 1; m(): any { return this.a === 'k' ? 1 : 0; } } const s = new S(); s.a = 'k'; String(s.m());", '1'],
])('%s finds what a store put there', (_, source, expected) => expect(evaluated(source)).toBe(expected));

test('a test that fits the initializer types the branches too', () => {
  expect(evaluated(stored('1', '2', "if (typeof s.a === 'number') { const n: number = s.a; return n; } return 0;"))).toBe('2');
  expect(evaluated(stored('1', "'k'", "if (typeof s.a === 'number') { return 0; } const q: string = s.a; return q;"))).toBe('k');
  expectStaticTypeError(stored('1', "'k'", "if (typeof s.a === 'string') { const n: uint8 = s.a; return n; } return 0;"));
});

test.each([
  ['a declared result', "class S { a = 1; m(): string { return this.a; } }"],
  ['an annotated variable', "class S { a = 1; } function f(s: S): void { const q: string = s.a; }"],
  ['an argument', "class S { a = 1; } function use(q: string): void { } function f(s: S): void { use(s.a); }"],
  ['a call', 'class S { a = 1; } function f(s: S): void { s.a(); }'],
  ['a typed initializer', "class S { a = (1 := uint8); m(): string { return this.a; } }"],
])('a read has the type of the initializer: %s', (_, source) => expectStaticTypeError(source));

test('and is refused at run time where the program shows no mistake', () => {
  expect(evaluated('class S { a = (1 := uint8); m(): uint8 { return this.a; } } String(new S().m());')).toBe('1');
  expectThrownKind("class S { a = 1; set(v: any): void { this.a = v; } get(): number { return this.a; } } const s = new S(); s.set({}); s.get();", 'TypeError');
});

test.each([
  ['a public field', (body: string) => `class S { a = 1; } function f(s: S): any { ${body.replaceAll('$', 's.a')} } String(f(new S()));`],
  ['a private field', (body: string) => `class S { #a = 1; f(): any { ${body.replaceAll('$', 'this.#a')} } } String(new S().f());`],
  ['a static field', (body: string) => `class S { static a = 1; } function f(): any { ${body.replaceAll('$', 'S.a')} } String(f());`],
])('a store types %s', (_, make) => {
  expect(evaluated(make("$ = 'k'; const q: string = $; return q;"))).toBe('k');
  expect(evaluated(make("$ = 'k'; $ = 2; const n: number = $; return n;"))).toBe('2');
  expectStaticTypeError(make("$ = 'k'; const n: number = $; return n;"));
});

// The value is taken as it is, with no conversion to the type of the initializer.
const taken = (take: string) => `class S { a = 'k'; list = ['k']; g() { return this.a; } h(x: uint8) { return this.a; } get v() { return this.a; } *all(x: uint8) { yield this.a; } } ${take.includes('function') ? take : `function f(s: S): any { ${take} }`} const s = new S(); s.a = 1; s.list = [1]; typeof f(s);`;
test.each([
  ['a constant', 'const a = s.a; return a;'], ['a variable', 'let a = s.a; return a;'], ['a constant from a computed key', "const a = s['a']; return a;"],
  ['an object pattern', 'const { a } = s; return a;'], ['a variable of a pattern', 'let { a } = s; return a;'], ['a renamed member', 'const { a: b } = s; return b;'],
  ['a pattern with an annotation', 'const { a }: S = s; return a;'], ['a pattern of a parameter', 'function f({ a }: S): any { return a; }'],
  ['a loop', 'for (const x of s.list) { return x; }'], ['a pattern in a loop', 'for (const { a } of [s]) { return a; }'], ['an element', 'const x = s.list[0]; return x;'],
  ['an array pattern', 'const [x] = s.list; return x;'], ['a callback', 'return s.list.map((x) => x)[0];'],
  ['a member of an object', 'const o = { a: s.a }; return o.a;'], ['an element of an array', 'const l = [s.a]; return l[0];'],
  ['the result of a function', 'function f(s: S) { return s.a; }'], ['the result of a function with a pattern', 'function f({ a }: S) { return a; }'],
  ['the result of an arrow function', 'const g = (o: S) => o.a; return g(s);'], ['the result of a loop', "function f(s: S) { for (const x of s.list) { return x; } return 1; }"],
  ['the result of a method', 'return s.g();'], ['the result of a typed method', 'return s.h(1);'], ['a getter', 'return s.v;'], ['a yielded value', 'return s.all(1).next().value;'],
])('%s takes the value as it is', (_, take) => expect(evaluated(taken(take))).toBe('number'));

test.each([
  ['a constant', "const a = s.a; return a === 1 ? 'one' : 'other';"], ['a pattern', "const { a } = s; return a === 1 ? 'one' : 'other';"],
  ['a pattern of a parameter', "function f({ a }: S): any { return a === 1 ? 'one' : 'other'; }"], ['a loop', "for (const x of s.list) { return x === 1 ? 'one' : 'other'; }"],
  ['the result of a method', "return s.g() === 1 ? 'one' : 'other';"], ['a getter', "return s.v === 1 ? 'one' : 'other';"],
])('and no test of what %s took is dead', (_, take) => expect(evaluated(taken(take).replace('typeof f(s)', 'f(s)'))).toBe('one'));

test('a constant that took the value has the type of the initializer where it is used', () => {
  expectStaticTypeError('class S { a = 1; } function f(s: S): void { const a = s.a; const q: string = a; }');
  expectStaticTypeError('class S { a = 1; } function f({ a }: S): void { const q: string = a; }');
});

// -- the type of the class --------------------------------------------------------------------
test.each([
  ['the type of the initializer', 'interface I { x: string; } class S implements I { x = "a"; }'],
  ['a wider type', 'interface I { x: string | null; } class S implements I { x = "a"; }'],
  ['null, of a type with null', 'interface I { x: uint8 | null; } class S implements I { x = null; }'],
  ['a wider type of an object type', 'class S { x = "a"; } const o: { x: string | null } = new S();'],
])('the field satisfies %s', (_, source) => expect(ok(`${source} 'loads';`)).toBe(true));
test.each([
  ['another type', 'interface I { x: string; } class S implements I { x = 1; }'],
  ['null, of a type without null', 'interface I { x: uint8; } class S implements I { x = null; }'],
  ['another type of an object type', 'class S { x = "a"; } const o: { x: uint8 | null } = new S();'],
])('and does not satisfy %s', (_, source) => expectStaticTypeError(source));

test('a store through the wider type is read back', () => {
  expect(evaluated('interface I { x: string | null; } class S { x = "a"; } function f(s: S): any { const i: I = s; i.x = null; return s.x; } String(f(new S()));')).toBe('null');
});

test('a boundary checks the value that the field holds', () => {
  expectThrownKind('interface I { x: string; } class S { x = "a"; } function f(i: I): void { } const s = new S(); s.x = {}; f(s);', 'TypeError');
});

// -- readonly ---------------------------------------------------------------------------------
test('a readonly field that no constructor stores to keeps its first value', () => {
  expectStaticTypeError('class S { readonly x = null; } function f(s: S): void { if (s.x) { } }');
  expectStaticTypeError("class S { readonly x = 1; } function f(s: S): void { if (s.x === 'a') { } }");
});
test('one that a constructor stores to can hold another value', () => {
  expect(evaluated("class S { readonly x = 1; constructor() { this.x = 'a'; } } function f(s: S): any { return s.x === 'a' ? 1 : 2; } String(f(new S()));")).toBe('1');
  expect(evaluated('class S { readonly x = null; constructor(v: any) { this.x = v; } } function f(s: S): any { return s.x ? 1 : 2; } String(f(new S(5)));')).toBe('1');
});

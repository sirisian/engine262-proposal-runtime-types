import { expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, evaluatedSequence, expectStaticTypeError, observeScript, ok } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// Code outside checked code (#sec-checked-code, #sec-type-rule-applicability). A
// program without any of the proposal's syntax runs as it does without the
// proposal. One that uses typed code is refused early for what is declared there,
// and for nothing that is only found out from the plain code.

// Each program answers a String.
const programs: [name: string, source: string][] = [
  ['a call with more arguments than parameters', '(function f() { })(30); "ran";'],
  ['a spread of null', 'let r = "none"; try { [...null]; } catch (e) { r = e.name; } r;'],
  ['a loop over null', 'let r = "none"; try { for (const x of null) { } } catch (e) { r = e.name; } r;'],
  ['a store to a function declaration', 'function f() { return 1; } f = null; String(f);'],
  ['a tested yield', 'function* g() { return (yield) ? 1 : 2; } const it = g(); it.next(); String(it.next(true).value);'],
  ['a value sent to a generator', 'function* g() { const r = yield 1; return r; } const it = g(); it.next(); String(it.next("a").value);'],
  ['a member of what may be undefined', 'function last() { const xs = ["a", "b"]; return xs.at(-1).length; } String(last());'],
  ['a store to a getter', 'class C { get x() { return 1; } } const c = new C(); c.x = 2; String(c.x);'],
  ['an object as a default', 'class C { n(a = {}) { return typeof a; } } new C().n();'],
  ['stores of several kinds', 'let v = 1; v = "a"; v = null; v = [v]; String(v.length);'],
  ['members added and deleted', 'const o = { a: 1 }; o.a = "x"; o.b = 2; delete o.a; JSON.stringify(o);'],
  ['fields of several kinds', 'class P { x = 1; } const p = new P(); p.x = "a"; p.y = 2; p.x + p.y;'],
  ['a call of what is not a function', 'let r = "none"; const n = 5; try { n(); } catch (e) { r = e.name; } r;'],
  ['a construction of what is no constructor', 'let r = "none"; try { new 5(); } catch (e) { r = e.name; } r;'],
  ['a test that cannot succeed', 'let r = "no"; if (typeof 1 === "string") { r = "yes"; } r;'],
  ['a label that cannot match', 'let r = ""; switch (1) { case "a": r = "a"; break; default: r = "other"; } r;'],
  ['a condition that never changes', 'let r = "a"; while (false) { r = "b"; } if (1) { r += "c"; } r;'],
  ['an unordered comparison', 'String(NaN === NaN) + String([1, 2] == "1,2") + String(null == undefined);'],
  ['a division by zero', 'let r = String(1 / 0); try { 1n / 0n; } catch (e) { r += e.name; } r;'],
  ['a mix of number and BigInt', 'let r = "none"; try { 1n + 1; } catch (e) { r = e.name; } r;'],
  ['a shift past the width', 'String(1 << 40);'],
  ['a store to a string', 'const s = "abc"; s[0] = "x"; s.length = 1; s;'],
  ['a weak collection of numbers', 'let r = "none"; try { new WeakMap().set(1, 2); } catch (e) { r = e.name; } r + String(new WeakMap().size);'],
  ['a frozen object', 'const o = Object.freeze({ a: 1 }); o.a = 2; String(o.a);'],
  ['functions that call each other for ever', 'function a() { return [b()]; } function b() { return a(); } "ran";'],
  ['a function that returns a deeper value', 'function box(x) { return { v: x, next: () => box(x) }; } String(box(1).next().next().v);'],
  ['a class and its prototype', 'function A(n) { this.n = n; } A.prototype.get = function () { return this.n; }; String(new A(4).get());'],
  ['a class that extends a built-in one', 'class L extends Array { first() { return this[0]; } } String(L.of(7, 8).first());'],
  ['a tag', 'function tag(s, ...v) { return String(s.length + v.length); } tag`a${1}b${2}`;'],
  ['a hidden built-in', 'const Math = { max: () => "mine" }; Math.max(1, 2);'],
  ['two functions of one name', 'function f(a) { return "one"; } function f(a, b) { return "two"; } f(1);'],
];
test.each(programs)('a plain program runs as without the proposal: %s', (_, source) => {
  const without = evaluatedFlagOff(source);
  expect(evaluated(source)).toBe(without);
  // In a function, where names are not global ones.
  const inside = `(() => { ${source.replace(/;?\s*([^;{}]+);?$/, '; return $1;')} })();`;
  expect(evaluated(inside), inside).toBe(evaluatedFlagOff(inside));
});

// -- nothing is enforced that plain code never wrote -------------------------------------------
const counter = 'function makeCounter() { class Counter { constructor() { this.n = 1; } } return () => new Counter(); } const create = makeCounter(); ';
test.each([
  ['an instance of a local class', `${counter} function fresh() { let c = create(); return c; } String(fresh().n);`, '1'],
  ['one that a constant holds', `${counter} function fresh() { const c = create(); return c; } String(fresh().n);`, '1'],
  ['one in a pattern', `${counter} function fresh() { const { c } = { c: create() }; return c; } String(fresh().n);`, '1'],
  ['one in a spread', `${counter} function fresh() { const { c } = { ...{ c: create() } }; return c; } String(fresh().n);`, '1'],
  ['one in an array', `${counter} function fresh() { const [c] = [...[create()]]; return c; } String(fresh().n);`, '1'],
  ['one of a loop', `${counter} function fresh() { for (const c of [create()]) { return c; } } String(fresh().n);`, '1'],
  ['one of a Map', `${counter} function fresh() { return new Map([[1, create()]]).get(1); } String(fresh().n);`, '1'],
  ['one of a callback', `${counter} function fresh() { return [create()].map((c) => c)[0]; } String(fresh().n);`, '1'],
  ['one of a method', `${counter} class H { constructor() { this.c = create(); } get() { return this.c; } } String(new H().get().n);`, '1'],
  ['one of a getter', `${counter} const h = { get c() { return create(); } }; String(h.c.n);`, '1'],
  ['one of a generator', `${counter} function* all() { yield create(); } String([...all()][0].n);`, '1'],
  ['one that a callee returns', `${counter} const same = (x) => x; function fresh() { return same(create()); } String(fresh().n);`, '1'],
  ['a function of a local class', 'function pool() { class Item { } return () => [new Item()]; } String(pool()().length);', '1'],
  ['a replaced built-in', 'const clock = (() => { const now = () => Date.now(); return { now }; })(); Date.now = () => "noon"; clock.now();', 'noon'],
  ['a replaced function', 'const f = { g: () => 1 }; const call = () => f.g(); f.g = () => "other"; call();', 'other'],
  ['an instance with another prototype', 'class A { } function f() { const x = new A(); Object.setPrototypeOf(x, null); return x; } typeof f();', 'object'],
])('and its values pass unchecked: %s', (_, source, expected) => expect(evaluated(source)).toBe(expected));

// -- what typed code declares ------------------------------------------------------------------
const U = 'function use(x: uint8): void { } ';
const P = 'class P { x: uint8 = 1; readonly r: uint8 = 1; m(x: uint8): void { } } const p = new P(); ';
test.each([
  ['an argument', `${U} use('a');`], ['too many arguments', `${U} use(1, 2);`], ['a missing argument', `${U} use();`],
  ['an argument in a plain function', `${U} function run() { use('a'); }`], ['one in a callback', `${U} [1].forEach(() => use('a'));`],
  ['a call through a constant', `${U} const u = use; u('a');`], ['a call through a member', `${U} const o = { u: use }; o.u('a');`],
  ['a call through a conditional', `${U} (p ? use : use)('a'); var p;`], ['an object argument', "function use(x: { a: uint8 }): void { } use({ a: 'x' });"],
  ['an argument with too much in it', 'function use(x: { a: uint8 }): void { } use({ a: 1, z: 2 });'],
  ['what a callback returns', "function use(f: (x: uint8) => uint8): void { } use(() => 'x');"],
  ['a store to a field', `${P} p.x = 'a';`], ['a store to a readonly field', `${P} p.r = 2;`], ['a store to a member it lacks', `${P} p.y = 1;`],
  ['a call of a member it lacks', `${P} p.nope();`], ['an argument of a method', `${P} p.m('a');`], ['a delete', `${P} delete p.x;`],
  ['an argument of a constructor', "class P { constructor(x: uint8) { } } new P('a');"], ['one that a plain class passes on', "class P { constructor(x: uint8) { } } class Q extends P { constructor() { super('a'); } }"],
  ['a construction of an abstract class', 'abstract class P { abstract m(): void; } new P();'], ['a name of the proposal', "uint8('x');"],
  ['a method taken from its object', `${P} const m = p.m; m(1);`],
  ['two declarations that cannot be told apart', 'function f(x: uint8): void { } function f(x: uint8): void { }'],
  ['the result of a plain function that passes one on', 'function first(): uint8 { return 1; } function wrap() { return first(); } class C { s: string = wrap(); }'],
])('plain code that breaks what typed code declares is refused: %s', (_, source) => expectStaticTypeError(source));

test('also where another Script or a module declares it', async () => {
  expect(evaluatedSequence([`const use = (x: uint8): void => { };`, `let r = 'ran'; r;`])).toBe('ran');
  expect(() => evaluatedSequence([`const use = (x: uint8): void => { };`, `use('a');`])).toThrow();
  const lib = 'export function use(x: uint8): void { } export const o = { use }; export default use;';
  for (const main of ["import { use } from 'lib'; use('a');", "import * as lib from 'lib'; lib.use('a');", "import use from 'lib'; use('a');", "import { use as u } from 'lib'; const v = u; v('a');"]) {
    expect(await observeModuleGraph({ main, lib }), main).toMatchObject({ status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError' });
  }
  expect(await observeModuleGraph({ main: "import { f } from 'lib'; f(1, 2);", lib: 'export function f() { }' })).toMatchObject({ status: 'fulfilled' });
  expect(await observeModuleGraph({ main: "import * as lib from 'lib'; lib.f(1, 2);", lib: 'export function f() { } export function use(x: uint8): void { }' })).toMatchObject({ status: 'fulfilled' });
});

const F = 'function first(): uint8 { return 1; } ';
test.each([
  ['a loop over its result', `${F} let r = 'none'; try { for (const x of first()) { } } catch (e) { r = e.name; } r;`, 'TypeError'],
  ['a spread of it', `${F} let r = 'none'; try { [...first()]; } catch (e) { r = e.name; } r;`, 'TypeError'],
  ['arithmetic with it', `${F} let r = 'none'; try { first() + 300; } catch (e) { r = e.name; } r;`, 'RangeError'],
  ['a built-in function that is given it', `${F} let r = 'none'; try { Math.max(first(), 1.5); } catch (e) { r = e.name; } r;`, 'TypeError'],
  ['a membership test in it', `${F} let r = 'none'; try { 'a' in first(); } catch (e) { r = e.name; } r;`, 'TypeError'],
  ['a call of it', `${F} let r = 'none'; try { first()(); } catch (e) { r = e.name; } r;`, 'TypeError'],
  ['a comparison with it', `${F} first() === 'a' ? 'same' : 'other';`, 'other'],
  ['a switch over it', `${F} let r = ''; switch (first()) { case 'a': r = 'a'; break; default: r = 'other'; } r;`, 'other'],
  ['a function that has no result', "function log(): void { } const r = log(); log() ? 'yes' : String(r);", 'undefined'],
  ['a read of a member that a class lacks', `${P} String(p.nope);`, 'undefined'],
  ['a pattern that takes such a member', `${P} const { nope } = p; String(nope);`, 'undefined'],
  ['a plain function that is given it', `${F} function plain(x) { return x; } String(plain(first(), 2, 3));`, '1'],
  ['a plain function that takes nothing', `${F} (function () { })(first()); 'ran';`, 'ran'],
  ['a store of it in place of a plain function', `${F} function f() { return 1; } f = first(); String(f);`, '1'],
  ['a store of it through a plain getter', `${F} class C { get x() { return 1; } } const c = new C(); c.x = first(); String(c.x);`, '1'],
])('what plain code does with a typed value waits until it runs: %s', (_, source, expected) => expect(evaluated(source)).toBe(expected));

test('the same is refused in checked code', () => {
  const inChecked = (body: string) => observeScript(`${F} function f(p: uint8): void { ${body} }`);
  for (const body of ['for (const x of first()) { }', '[...first()];', 'first() + 300;', 'Math.max(first(), 1.5);', '(function () { })(first());', "if (first() === 'a') { }"]) {
    expect(inChecked(body), body).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  }
});

// -- what a result or a constant is given a type by, in checked code ----------------------------
const mocked = (body: string) => `const start: uint8 = 1; ${body}`;
test.each([
  ['a function', mocked("function now() { return Date.now(); } Date.now = () => 'noon'; now();"), 'noon'],
  ['an arrow function', mocked("const now = () => Date.now(); Date.now = () => 'noon'; now();"), 'noon'],
  ['a constant', mocked("Date.now = () => 'noon'; const t = Date.now(); String(t);"), 'noon'],
  ['a pattern', mocked("String.prototype.split = () => [1, 2]; const [a] = 'x,y'.split(','); typeof a;"), 'number'],
  ['a constant of parseInt', mocked("const real = parseInt; globalThis.parseInt = () => 'none'; const n = parseInt('1'); n;"), 'none'],
  ['a function of a constructor', mocked("globalThis.Date = class { }; function today() { return new Date(); } typeof today();"), 'object'],
])('what a built-in function returns is enforced nowhere: %s', (_, source, expected) => expect(evaluated(source)).toBe(expected));

test('and still types the constant', () => {
  expectStaticTypeError(mocked('const t = Date.now(); const s: string = t;'));
  expectStaticTypeError(mocked('const [t] = [Date.now()]; const s: string = t;'));
});

test('a construction of a class of the program and a typed value give a function its result', () => {
  expectStaticTypeError(mocked('{ class Dog { name: string = ""; } function make() { return new Dog(); } const n: uint8 = make().name; }'));
  expectStaticTypeError(mocked('{ const twice = (x: uint8) => x + x; const s: string = twice(1); }'));
  expect(ok(mocked("{ const now = () => Date.now(); const s: string = now(); } 'loads';"))).toBe(true);
});

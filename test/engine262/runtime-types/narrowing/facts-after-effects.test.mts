import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

// What a test found of a value that other code can change (#sec-narrowing-flow).
// A store to the place, or to an object on its path, ends the fact, and so does
// a call of a function that is seen to make such a store. After any other effect
// the fact still types the place: each check stays, and no later test is dead.

const D = 'class Point { x: uint8 = 0; y: uint8 = 0; } function log(): void { } function use(n: uint8): void { } ';
const places: [name: string, make: (body: (v: string) => string, first?: string) => string][] = [
  ['a member of a class', (body, first = 'new Point()') => `class C { v: Point | null = ${first}; n: uint32 = 0; f(): void { ${body('this.v')} } } new C().f();`],
  ['a private member', (body, first = 'new Point()') => `class C { #v: Point | null = ${first}; n: uint32 = 0; f(): void { ${body('this.#v')} } } new C().f();`],
  ['a member of an object type', (body, first = 'new Point()') => `function f(o: { v: Point | null, n: uint32 }): void { ${body('o.v')} } f({ v: ${first}, n: 0 });`],
  ['a member of a member', (body, first = 'new Point()') => `class B { v: Point | null = ${first}; } class C { b: B = new B(); f(): void { ${body('this.b.v')} } } new C().f();`],
  ['a variable that a function stores to', (body, first = 'new Point()') => `let v: Point | null = ${first}; function set(p: Point | null): void { v = p; } function f(): void { ${body('v')} } f();`],
];

// -- the fact still types the place ----------------------------------------------------------
const effects: [name: string, between: string][] = [
  ['nothing', ''], ['a store through the place', '$.y = 1;'], ['a call', 'log();'], ['a method call', '$.toString();'], ['a call of an unknown function', 'globalThis.missing?.();'],
  ['a loop with a call', 'for (let i: uint8 = 0; i < 2; i += 1) { log(); }'], ['a loop that uses it', 'for (let i: uint8 = 0; i < 2; i += 1) { $.x = i; }'],
  ['a block with a handler', 'try { log(); } catch { }'], ['a finally', 'try { log(); } finally { log(); }'], ['a conversion', 'const s = `${{}}`;'], ['an iteration', 'for (const q of new Set.<uint8>()) { }'],
];
test.each(places)('a fact about %s types it after an effect', (_, make) => {
  for (const [name, between] of effects) {
    const source = `${D}${make((v) => `if (${v} !== null) { ${between.replaceAll('$', v)} ${v}.x = 2; use(${v}.x); } if (${v} === null) { return; } ${between.replaceAll('$', v)} ${v}.y += 1;`)} 'ran';`;
    expect(ok(source), name).toBe(true);
  }
});

test('and after an await, a yield and a store to another member', () => {
  expect(ok(`${D}class C { v: Point | null = new Point(); n: uint32 = 0; async f(): Promise.<void, any> { if (this.v === null) { return; } await log(); this.v.x = 1; } *g(): Generator.<uint8, void, void> { if (this.v === null) { return; } yield 1; this.v.x = 1; } h(): void { if (this.v === null) { return; } this.n = 1; this.v.x = 1; } } 'loads';`)).toBe(true);
});

test.each([
  ['a member of the same name on another object', `${D}class C { v: Point | null = new Point(); f(o: C): void { if (this.v === null) { return; } o.v = null; this.v.x = 1; } } 'loads';`],
  ['an element of a list that is a member', "class C { rows: [].<uint8> | null = [1]; f(): uint8 { if (this.rows === null) { return 0; } this.rows[0] = 7; return this.rows[0]; } } new C().f(); 'loads';"],
  ['a member in one arm of a union', "type S = { kind: 'a', p: uint8, q: uint8 } | { kind: 'b', r: string }; function f(s: S): void { if (s.kind === 'a') { s.p = 1; s.q = 2; } } 'loads';"],
])('a store to %s ends nothing', (_, source) => expect(ok(source)).toBe(true));

// -- what is seen to store to the place ---------------------------------------------------------
test.each(places)('a store of null to %s ends the fact', (_, make) => {
  expectStaticTypeError(`${D}${make((v) => `if (${v} !== null) { ${v} = null; ${v}.x = 1; }`)}`);
});

const cleared = (declare: string, call: string) => `${D}let v: Point | null = new Point(); function set(p: Point | null): void { v = p; } ${declare} function f(): void { if (v !== null) { ${call} v.x = 1; } }`;
test.each([
  ['a function', cleared('function clear(): void { v = null; }', 'clear();')],
  ['an arrow function', cleared('const clear = (): void => { v = null; };', 'clear();')],
  ['a function that calls it', cleared('function inner(): void { v = null; } function clear(): void { log(); inner(); }', 'clear();')],
  ['a function that calls itself', cleared('function clear(n: uint8): void { if (n > 0) { clear(n - 1); } v = null; }', 'clear(2);')],
  ['a function called in a condition', cleared('function clear(): boolean { v = null; return true; }', 'if (clear()) { }')],
  ['a function called in a loop', cleared('function clear(): void { v = null; }', 'for (let i: uint8 = 0; i < 2; i += 1) { clear(); }')],
  ['a function called in a block with a handler', cleared('function clear(): void { v = null; }', 'try { clear(); } catch { }')],
  ['a function called in place', cleared('', '(() => { v = null; })();')],
  ['a destructuring store', cleared('function clear(): void { [v] = [null]; }', 'clear();')],
  ['a constructor', cleared('class K { constructor() { v = null; } }', 'new K();')],
  ['a method of the object', `${D}class C { v: Point | null = new Point(); clear(): void { this.v = null; } f(): void { if (this.v !== null) { this.clear(); this.v.x = 1; } } }`],
  ['a method that it calls', `${D}class C { v: Point | null = new Point(); clear(): void { this.v = null; } reset(): void { this.clear(); } f(): void { if (this.v !== null) { this.reset(); this.v.x = 1; } } }`],
  ['a private method', `${D}class C { v: Point | null = new Point(); #clear(): void { this.v = null; } f(): void { if (this.v !== null) { this.#clear(); this.v.x = 1; } } }`],
  ['a method of its base class', `${D}class B { v: Point | null = new Point(); clear(): void { this.v = null; } } class C extends B { f(): void { if (this.v !== null) { this.clear(); this.v.x = 1; } } }`],
  ['a method called through super', `${D}class B { v: Point | null = new Point(); clear(): void { this.v = null; } } class C extends B { f(): void { if (this.v !== null) { super.clear(); this.v.x = 1; } } }`],
  ['a function held by a field', `${D}class C { v: Point | null = new Point(); clear = (): void => { this.v = null; }; f(): void { if (this.v !== null) { this.clear(); this.v.x = 1; } } }`],
  ['a static method', `${D}class C { static v: Point | null = new Point(); static clear(): void { C.v = null; } static f(): void { if (C.v !== null) { C.clear(); C.v.x = 1; } } }`],
  ['a method of the object that has the member', `${D}class B { v: Point | null = new Point(); clear(): void { this.v = null; } } class C { b: B = new B(); f(): void { if (this.b.v !== null) { this.b.clear(); this.b.v.x = 1; } } }`],
  ['a method of an object literal', `${D}const o: { v: Point | null, clear(): void } = { v: new Point(), clear() { this.v = null; } }; function f(): void { if (o.v !== null) { o.clear(); o.v.x = 1; } }`],
  ['a function that is given the object', `${D}class C { v: Point | null = new Point(); } function clear(c: C): void { c.v = null; } function f(o: C): void { if (o.v !== null) { clear(o); o.v.x = 1; } }`],
  ['a function that is given the object by name', `${D}class C { v: Point | null = new Point(); } function clear(n: uint8, c: C): void { c.v = null; } function f(o: C): void { if (o.v !== null) { clear(c: o, n: 1); o.v.x = 1; } }`],
  ['a function that passes the object on', `${D}class C { v: Point | null = new Point(); } function clear(c: C): void { c.v = null; } function pass(c: C): void { clear(c); } function f(o: C): void { if (o.v !== null) { pass(o); o.v.x = 1; } }`],
  ['a method that is given the object', `${D}class C { v: Point | null = new Point(); clear(c: C): void { c.v = null; } f(o: C): void { if (o.v !== null) { this.clear(o); o.v.x = 1; } } }`],
  ['a store to an object on the path', `${D}class B { v: Point | null = new Point(); } class C { b: B = new B(); clear(): void { this.b = new B(); } f(): void { if (this.b.v !== null) { this.clear(); this.b.v.x = 1; } } }`],
])('a call of %s that stores null ends the fact', (_, source) => expectStaticTypeError(source));

test.each([
  ['a variable of its own with the same name', cleared('function other(): void { let v: Point | null = new Point(); v = null; }', 'other();')],
  ['a member of its own object', `${D}class K { v: Point | null = null; clear(): void { this.v = null; } } class C { v: Point | null = new Point(); f(k: K): void { if (this.v !== null) { k.clear(); this.v.x = 1; } } }`],
  ['a member of another object it is given', `${D}class C { v: Point | null = new Point(); } function clear(c: C): void { c.v = null; } function f(o: C, other: C): void { if (o.v !== null) { clear(other); o.v.x = 1; } }`],
  ['a parameter, which leaves the object', `${D}class C { v: Point | null = new Point(); } function swap(c: C): void { c = new C(); } function f(o: C): void { if (o.v !== null) { swap(o); o.v.x = 1; } }`],
  ['its own parameters, in another call of itself', `${D}class C { v: Point | null = new Point(); } function f(o: C, other: C): void { if (o.v !== null) { f(other, other); o.v.x = 1; } o.v = null; }`],
  ['the place, in a function that it only makes', cleared('function make(): any { return () => { v = null; }; }', 'make();')],
  ['the place, in a generator that nothing resumes', cleared('function* gen(): Generator.<uint8, void, void> { v = null; }', 'gen();')],
])('and a call of a function that stores to %s does not', (_, source) => expect(ok(source)).toBe(true));

// -- a wrong use is still found early, and a hidden store when it runs ------------------------------
test.each([
  ['a type that the place never has', `${D}class C { v: Point | null = new Point(); f(): void { if (this.v === null) { return; } log(); const s: string = this.v.x; } }`],
  ['a member that no type declares it to be', `${D}class C { v: Point | string = new Point(); f(): void { if (typeof this.v === 'string') { return; } log(); const s: string = this.v; } }`],
])('a use as %s is refused after a call', (_, source) => expectStaticTypeError(source));

const hidden = 'function hide(o: any): void { const held: any = { o }; held.o.v = null; } class Holder { v: Point | null = new Point(); ';
test.each([
  ['a member of it', `${D}${hidden} f(): uint8 { if (this.v === null) { return 0; } hide(this); return this.v.x; } } new Holder().f();`],
  ['an argument', `${D}${hidden} f(): void { if (this.v === null) { return; } hide(this); take(this.v); } } function take(p: Point): void { } new Holder().f();`],
  ['a const', `${D}${hidden} f(): void { if (this.v === null) { return; } hide(this); const p: Point = this.v; } } new Holder().f();`],
  ['a result', `${D}${hidden} f(): Point { if (this.v === null) { return new Point(); } hide(this); return this.v; } } new Holder().f();`],
  ['a member of another object', `${D}${hidden} f(o: { p: Point }): void { if (this.v === null) { return; } hide(this); o.p = this.v; } } new Holder().f({ p: new Point() });`],
])('a null stored behind an any is stopped at its use: %s', (_, source) => expectThrownKind(source, 'TypeError'));

// -- no later test is dead code -----------------------------------------------------------------------
const again: [name: string, test: string][] = [
  ['if', 'if ($ !== null) { $.x = 1; }'], ['if, of its truth', 'if ($) { $.x = 1; }'], ['if, negated', 'if (!$) { return; } $.x = 1;'], ['?:', 'const n: uint8 = $ ? $.x : 0;'], ['??', 'const p = $ ?? new Point(); p.x = 1;'],
  ['?.', 'const n = $?.x;'], ['??=', '$ ??= new Point(); $.x = 1;'], ['||=', '$ ||= new Point(); $.x = 1;'], ['&&', '$ && $.x;'], ['||', 'const p = $ || new Point(); p.x = 1;'], ['while', 'while ($ !== null) { $ = null; }'],
  ['is', 'if ($ is Point) { $.x = 1; }'], ['instanceof', 'if ($ instanceof Point) { $.x = 1; }'], ['match', 'const n = match ($) { when Point: 1; when null: 2; };'], ['match, with a default', 'const n = match ($) { when Point: 1; default: 2; };'],
];
test.each(places)('a second test of %s after a call is no dead code', (_, make) => {
  for (const [name, test_] of again) {
    expect(ok(`${D}${make((v) => `if (${v} !== null) { log(); ${test_.replaceAll('$', v)} }`)} 'ran';`), name).toBe(true);
    // Without the call it still is.
    if (['if', 'if, of its truth', '??', '??=', '||', 'match'].includes(name)) expectStaticTypeError(`${D}${make((v) => `if (${v} !== null) { ${test_.replaceAll('$', v)} }`)}`);
  }
});

test.each([
  ['a union of literals, in a switch', "class C { v: 'a' | 'b' | 'c' = 'a'; f(): void { if (this.v === 'a') { log(); switch (this.v) { case 'a': break; case 'b': break; default: log(); } } } }"],
  ['an enum, in a switch', 'enum E { A, B } class C { v: E = E.A; f(): void { if (this.v === E.A) { log(); switch (this.v) { case E.A: break; case E.B: break; } } } }'],
  ['a boolean', 'class C { v: boolean = false; f(): void { if (!this.v) { log(); if (this.v) { log(); } } } }'],
  ['a typeof', "class C { v: string | uint8 = 'a'; f(): void { if (typeof this.v === 'string') { log(); if (typeof this.v === 'string') { log(); } } } }"],
  ['a comparison with another value', "class C { v: 'a' | 'b' = 'a'; f(w: 'b'): void { if (this.v === 'a') { log(); if (this.v === w) { log(); } } } }"],
])('and so for %s', (_, source) => expect(ok(`${D}${source} 'loads';`)).toBe(true));

// -- loops and handlers -----------------------------------------------------------------------------------
const Task = 'class Task { done: boolean = false; left: uint8 = 3; step(): void { this.left -= 1; this.done = this.left === 0; } ';
test.each([
  ['while, after a store', `${Task} run(): string { this.done = false; while (!this.done) { this.step(); } return String(this.left); } } new Task().run();`, '0'],
  ['while, after a test', `${Task} run(): string { if (this.done) { return 'done'; } while (!this.done) { this.step(); } return String(this.left); } } new Task().run();`, '0'],
  ['do', `${Task} run(): string { this.done = false; do { this.step(); } while (!this.done); return String(this.left); } } new Task().run();`, '0'],
  ['for', `${Task} run(): string { this.done = false; let n: number = 0; for (; !this.done; n += 1) { this.step(); } return String(n); } } new Task().run();`, '3'],
  ['a test in a second round', `${Task} run(): string { let out: string = ''; this.done = false; for (let i: uint8 = 0; i < 3; i += 1) { out += this.done ? 'y' : 'n'; this.step(); } return out; } } new Task().run();`, 'nnn'],
  ['a test in a catch', `${Task} run(): string { this.done = false; try { this.left = 1; this.step(); throw new Error(); } catch { return this.done ? 'done' : 'not'; } } } new Task().run();`, 'done'],
  ['a test in a finally', `${Task} run(): string { let out: string = ''; this.done = false; try { this.left = 1; this.step(); } finally { out = this.done ? 'done' : 'not'; } return out; } } new Task().run();`, 'done'],
])('a loop or a handler can wait for a member: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test('a use before a store in the same loop is refused', () => {
  expectStaticTypeError(`${D}class C { v: Point | null = new Point(); f(): void { if (this.v === null) { return; } for (let i: uint8 = 0; i < 2; i += 1) { this.v.x = 1; this.v = null; } } }`);
});

// -- code that runs without a written call ------------------------------------------------------------------
const Hook = 'class H { c: any = null; [Symbol.toPrimitive](): any { if (this.c !== null) { this.c.v = new Point(); } return 1; } [Symbol.iterator](): any { if (this.c !== null) { this.c.v = new Point(); } return [][Symbol.iterator](); } get g(): any { if (this.c !== null) { this.c.v = new Point(); } return 1; } } ';
const operations: [name: string, code: string][] = [
  ['an addition', 'h + 1;'], ['a template literal', '`${h}`;'], ['a comparison', 'h < 2;'], ['a loose equality', 'h == 1;'], ['a sign', '+h;'], ['a spread', '[...h];'], ['a pattern', 'const [q] = h;'],
  ['an iteration', 'for (const q of h) { }'], ['a read of a member', 'h.g;'], ['a computed key', 'const o = {}; o[h];'], ['an update', 'let k: any = h; k++;'],
];
test('a test after such an operation is no dead code', () => {
  for (const [name, code] of operations) {
    const source = `${D}${Hook}class C { v: Point | null = new Point(); f(h: any): string { this.v = null; ${code} if (this.v !== null) { return 'changed'; } return 'same'; } } const h: any = new H(); const c = new C(); h.c = c; c.f(h);`;
    expect(evaluated(source), name).toBe('changed');
  }
});
test('and after the same with operands that run no code it still is', () => {
  for (const code of ['a + 1;', '`${a}`;', 'a < 2;', '[...xs];', 'const [q] = xs;', 'for (const q of xs) { }']) {
    expectStaticTypeError(`${D}class C { v: Point | null = new Point(); f(a: uint8, xs: [].<uint8>): void { this.v = null; ${code} if (this.v !== null) { } } }`);
  }
});

// -- what an object pattern found of the members ----------------------------------------------------------------
const S = 'class Shape { pos: Point | null = new Point(); hits: uint32 = 0; } type Obj = { pos: { x: uint8, y: uint8 } | null, hits: uint32 }; ';
test.each(['Shape', 'Obj'])('what a pattern found of the members of a %s follows the same rule', (type) => {
  const inside = (body: string) => `${D}${S}function clear(o: ${type}): void { o.pos = null; } function f(v: ${type}): void { if (v is { pos: { x: 0 } }) { ${body} } } 'loads';`;
  for (const body of ['v.pos.y = 1; v.pos.x = 2;', 'v.hits = 1; v.pos.y = 2;', 'log(); v.pos.y = 2;', 'for (let i: uint8 = 0; i < 2; i += 1) { v.pos.y = i; }', 'try { log(); } catch { } v.pos.y = 1;', 'log(); if (v.pos !== null) { v.pos.y = 1; }', 'log(); if (v is { pos: { x: 0 } }) { v.pos.y = 1; }', 'const w = v; w.pos = null; if (v.pos !== null) { v.pos.y = 1; }']) {
    expect(ok(inside(body)), body).toBe(true);
  }
  for (const body of ['v.pos = null; v.pos.y = 1;', 'v = { pos: null, hits: 0 }; v.pos.y = 1;', '(() => { v.pos = null; })(); v.pos.y = 1;']) expectStaticTypeError(inside(body));
});

// -- a partial class adds members to values that exist (#sec-partial-classes) ----------------------------------------
test.each([
  ['a method', "class E {} const e: any = new E(); if (typeof e.get !== 'undefined') { throw 1; } partial class E { get(): string { return 'ok'; } } e.get();"],
  ['a method with a computed name', "function key(): string { return 'get'; } class E {} const e: any = new E(); if (typeof e.get !== 'undefined') { throw 1; } partial class E { [key()](): string { return 'ok'; } } e.get();"],
  ['a static method', "class E {} const K: any = E; if (typeof K.make !== 'undefined') { throw 1; } partial class E { static make(): string { return 'ok'; } } K.make();"],
  ['a method of a value that a member holds', "class E {} const o: { e: any } = { e: new E() }; if (typeof o.e.get === 'function') { throw 1; } partial class E { get(): string { return 'ok'; } } o.e.get();"],
])('what was found of a member ends at a partial class that gives %s', (_, source) => expect(evaluated(source)).toBe('ok'));
test('and nothing else ends there', () => {
  expectStaticTypeError("class E {} const e: any = new E(); if (typeof e.get !== 'undefined') { throw 1; } partial class E { put(): string { return 'ok'; } } e.get();");
});

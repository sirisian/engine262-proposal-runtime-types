import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, ok } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// The body of a function runs after the code around it, and may run again. What
// an earlier line has stored in a variable, or found of it, holds in the body
// only if nothing can store to the variable after the function is made
// (#sec-narrowing-flow). Otherwise the variable has its declared type there.

const P = 'class P { x: uint8 = 1; } ';

// -- state that functions share ----------------------------------------------------
const states: [kind: string, declaration: string, store: string, tests: string[]][] = [
  ['a boolean', 'let v: boolean = false;', 'v = !v;', ['if (v) { r = 1; }', 'if (!v) { r = 1; }', 'r = v ? 1 : 2;', 'if (v === true) { r = 1; }', 'while (v) { v = false; }', 'v && later();', 'v || later();', 'switch (v) { case true: r = 1; break; case false: r = 2; }']],
  ['a value or null', 'class N { x: number = 1; } let v: N | null = null;', 'v = new N();', ['if (v !== null) { r = v.x; }', 'if (v === null) { r = 1; }', 'if (v) { r = v.x; }', 'r = v?.x ?? 0;', 'const q = v ?? new N(); r = q.x;', 'v ??= new N(); r = v.x;', 'if (v is N) { r = v.x; }', 'if (v instanceof N) { r = v.x; }', 'r = match (v) { when null: 0; when N: 1; };', 'while (v !== null) { v = null; }']],
  ['a value or undefined', 'let v: string | undefined;', "v = 'a';", ['if (v !== undefined) { r = v.length; }', 'if (v) { r = v.length; }', "r = (v ?? '').length;", "if (typeof v === 'string') { r = v.length; }"]],
  ['one of some literals', "let v: 'a' | 'b' | 'c' = 'a';", "v = 'b';", ["if (v === 'b') { r = 1; }", "switch (v) { case 'b': r = 1; break; default: r = 2; }", "r = match (v) { when 'a': 1; when 'b': 2; when 'c': 3; };"]],
  ['an enumerator', 'enum E { A, B } let v: E = E.A;', 'v = E.B;', ['if (v === E.B) { r = 1; }', 'switch (v) { case E.A: r = 1; break; case E.B: r = 2; }']],
  ['a string', "let v: string = '';", "v = 'a';", ["if (v !== '') { r = 1; }", 'if (v) { r = 1; }']],
  ['a Number', 'let v: number = 0;', 'v = 1;', ['if (v === 1) { r = 1; }', 'if (v) { r = 1; }']],
];
const shapes: [name: string, wrap: (body: string) => string][] = [
  ['a function', (body) => `function read(): void { ${body} } read();`],
  ['an arrow function', (body) => `const read = (): void => { ${body} }; read();`],
  ['a method', (body) => `class M { read(): void { ${body} } } new M().read();`],
  ['a getter', (body) => `class M { get read(): uint8 { ${body} return 1; } } new M().read;`],
  ['an async function', (body) => `async function read(): Promise.<void, any> { ${body} } read();`],
  ['a generator', (body) => `function* read(): Generator.<uint8, void, void> { ${body} yield 1; } read().next();`],
];
test.each(states)('a function tests %s that another one stores to', (_, declaration, store, tests) => {
  for (const [name, wrap] of shapes) {
    for (const body of tests) {
      const source = `${P}let r: number = 0; function later(): void { } ${declaration} function write(): void { ${store} } ${wrap(body)} write(); 'ran';`;
      expect(ok(source), `${name}: ${body}`).toBe(true);
    }
  }
});

test.each([
  ['in a Script', `${P}let v: P | null = null; function set(p: P): void { v = p; } function read(): uint8 { if (v !== null) { return v.x; } return 0; } const before = read(); set(new P()); String(before) + read();`, '01'],
  ['between two closures of one function', `${P}function make() { let open: boolean = false; return { toggle(): void { open = !open; }, label(): string { return open ? 'open' : 'closed'; } }; } const door = make(); const before = door.label(); door.toggle(); before + '/' + door.label();`, 'closed/open'],
  ['after a later line has stored to it', "let v: string | null = null; function read(): string { return v === null ? 'none' : v; } v = 'late'; read();", 'late'],
  ['after a loop around the function has', "let out: string = ''; let last: string | null = null; for (const s of ['a', 'b']) { const show = (): string => (last === null ? '-' : last); out += show(); last = s; } out;", '-a'],
])('and gets what was stored: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test('and in a module, with and without an export', async () => {
  for (const exported of ['', 'export ']) {
    const main = `${exported}let open: boolean = false; ${exported}function toggle(): void { open = !open; } ${exported}function label(): string { return open ? 'open' : 'closed'; } toggle(); globalThis.out = label();`;
    expect(await observeModuleGraph({ main })).toMatchObject({ status: 'fulfilled' });
  }
});

// -- a use that fits only the first value ---------------------------------------------
test.each([
  ['a member of what may be null by then', "let s: string | null = 'x'; function clear(): void { s = null; } function f(): number { return s.length; }"],
  ['the same, where a later line stores', "let s: string | null = 'x'; function f(): number { return s.length; } s = null;"],
  ['the same, in a closure', "function f(): any { let s: string | null = 'x'; const g = (): number => s.length; s = null; return g; }"],
  ['an argument', `${P}let p: P | null = new P(); function clear(): void { p = null; } function take(q: P): void { } function f(): void { take(p); }`],
])('is refused early: %s', (_, source) => expectStaticTypeError(source));

// -- a variable that nothing stores to any more ----------------------------------------
test.each([
  ['a const', `${P}function f(u: P | null) { const v = u; if (v === null) { return 0; } const g = (): uint8 => v.x; return g(); } String(f(new P()));`, '1'],
  ['a parameter', `${P}function f(u: P | null) { if (u === null) { return 0; } const g = (): uint8 => u.x; return g(); } String(f(new P()));`, '1'],
  ['a parameter that got its last value before', `${P}function f(u: P | null): uint8 { u ??= new P(); const g = (): uint8 => u.x; return g(); } String(f(null));`, '1'],
  ['a let that got its last value before', `${P}function f(u: P | null): uint8 { let v: P | null = u; if (v === null) { v = new P(); } const g = (): uint8 => v.x; return g(); } String(f(null));`, '1'],
  ['in the branch of the test', `${P}function f(u: P | null): uint8 { if (u !== null) { const g = (): uint8 => u.x; return g(); } return 0; } String(f(new P()));`, '1'],
])('keeps what a test found of it: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test.each([
  ['a variable to which nothing stores', 'let v: boolean = false; function f(): void { if (v) { } }'],
  ['a const', 'const v: boolean = false; function f(): void { if (v) { } }'],
  ['a parameter tested before the function', `${P}function f(u: P | null): any { if (u === null) { return 0; } return () => { if (u === null) { return 1; } return 2; }; }`],
])('and a test that it decides is still refused: %s', (_, source) => expectStaticTypeError(source));

test.each([
  ['a parameter that gets another value after it', `${P}function f(u: P | null): any { if (u === null) { return 0; } const g = (): uint8 => u.x; u = null; return g; }`],
  // A function declaration can run before the lines above it.
  ['a function declaration after the test', `${P}function f(u: P | null): any { if (u === null) { return 0; } return g(); function g(): uint8 { return u.x; } }`],
])('and one that something can change does not: %s', (_, source) => {
  if (source.includes('u = null')) expectStaticTypeError(source);
  else expect(ok(source)).toBe(true);
});

// -- members ------------------------------------------------------------------------------
const later = 'function later(f: any): void { } ';
test.each([
  ['a second test in a callback that runs later', `${later}class Poller { timer: uint32 | null = null; start(): void { if (this.timer === null) { later(() => { if (this.timer !== null) { this.timer = null; } }); } } } new Poller().start(); 'ran';`],
  ['a private member', `${later}class Poller { #timer: uint32 | null = null; start(): void { if (this.#timer === null) { later(() => { if (this.#timer !== null) { this.#timer = null; } }); } } } new Poller().start(); 'ran';`],
  ['a readonly field, whose test holds', `${P}${later}class C { readonly p: P | null; constructor(p: P | null) { this.p = p; } f(): void { if (this.p === null) { return; } later(() => this.p.x); } } new C(new P()).f(); 'ran';`],
])('a member has its declared type in a function that runs later: %s', (_, source) => expect(evaluated(source)).toBe('ran'));

test.each([
  ['a use', `${P}${later}class C { p: P | null = null; f(): void { if (this.p === null) { return; } later(() => this.p.x); } }`],
  ['a use, with a member of a parameter', `${P}${later}function f(o: { p: P | null }): void { if (o.p === null) { return; } later(() => o.p.x); }`],
  // The constructor may still store to a readonly field.
  ['a use of a readonly field in the constructor', `${P}${later}class C { readonly p: P | null; constructor(p: P | null) { this.p = p; if (this.p === null) { return; } later(() => this.p.x); this.p = null; } }`],
])('and so %s there is refused', (_, source) => expectStaticTypeError(source));

// -- a callback that a built-in runs during the call ---------------------------------------
const Log = "class Log { out: string = ''; write(s: string): void { this.out += s; } } ";
test.each([
  ['forEach', `${Log}class C { log: Log | null = new Log(); f(lines: [].<string>): string { if (this.log === null) { return ''; } lines.forEach((l) => this.log.write(l)); return this.log.out; } } new C().f(['a', 'b']);`, 'ab'],
  ['map', `${Log}class C { log: Log | null = new Log(); f(lines: [].<string>): string { if (this.log === null) { return ''; } return lines.map((l) => this.log.out + l).join('/'); } } new C().f(['a', 'b']);`, 'a/b'],
  ['a variable that a function stores to', `${Log}let log: Log | null = new Log(); function clear(): void { log = null; } function f(lines: [].<string>): string { if (log === null) { return ''; } lines.forEach((l) => log.write(l)); return log.out; } f(['a', 'b']);`, 'ab'],
  ['reduce', `${P}class C { p: P | null = new P(); f(xs: [].<uint8>): any { if (this.p === null) { return 0; } return xs.reduce((a, x) => a + this.p.x, (0 := uint8)); } } String(new C().f([1, 2]));`, '2'],
])('has what the lines before the call found: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test.each([
  ['a store in the callback, before the use', `${P}class C { p: P | null = new P(); f(xs: [].<uint8>): void { if (this.p === null) { return; } xs.forEach((x) => { this.p = null; this.p.x; }); } }`],
  // The callback runs once for each element, as the body of a loop does.
  ['a store in the callback, after the use', `${P}class C { p: P | null = new P(); f(xs: [].<uint8>): void { if (this.p === null) { return; } xs.forEach((x) => { this.p.x; this.p = null; }); } }`],
  ['a store in the callback, and a use after the call', `${P}class C { p: P | null = new P(); f(xs: [].<uint8>): void { if (this.p === null) { return; } xs.forEach((x) => { this.p = null; }); this.p.x; } }`],
  ['an async callback, whose rest runs later', `${P}class C { p: P | null = new P(); f(xs: [].<uint8>): void { if (this.p === null) { return; } xs.forEach(async (x) => { await 1; this.p.x; }); } }`],
  ['a method of another object', `${P}class C { p: P | null = new P(); f(o: any): void { if (this.p === null) { return; } o.forEach((x) => this.p.x); } }`],
])('but not after %s', (_, source) => expectStaticTypeError(source));

test('a test in such a callback is no dead code', () => {
  expect(ok(`${P}class C { p: P | null = new P(); f(xs: [].<uint8>): void { if (this.p === null) { return; } xs.forEach((x) => { if (this.p !== null) { this.p.x; } }); } }`)).toBe(true);
});

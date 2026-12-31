import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/**
 * #sec-computed-constraints: a call binds the type parameters of its callee
 * from what belongs to this call, by declaration. The callers' parameters have
 * no part in it, whatever they are called, and its arguments see the callers'.
 */
type Callee = (P: string) => [declaration: string, call: (argument: string) => string];
const seen = (P: string) => `seen = String(type ${P});`;
const callees: [name: string, make: Callee][] = [
  ['a function', (P) => [`function id<${P}: type>(x: ${P}): any { ${seen(P)} return 1; }`, (a) => `id(${a})`]],
  ['a function of two parameters', (P) => [`function id<K: type, ${P}: type>(k: K, x: ${P}): any { ${seen(P)} return 1; }`, (a) => `id("a", ${a})`]],
  ['a static method', (P) => [`class M { static id<${P}: type>(x: ${P}): any { ${seen(P)} return 1; } }`, (a) => `M.id(${a})`]],
  ['a method', (P) => [`class M { id<${P}: type>(x: ${P}): any { ${seen(P)} return 1; } } const made = new M();`, (a) => `made.id(${a})`]],
  ['a constructor', (P) => [`class Box<${P}: type> { v: ${P}; constructor(v: ${P}) { this.v = v; ${seen(P)} } }`, (a) => `new Box(${a}).v`]],
  ['a function with a default', (P) => [`function id<${P}: type>(x: ${P}, y: ${P} = x): any { ${seen(P)} return 1; }`, (a) => `id(${a})`]],
  ['a function with a rest parameter', (P) => [`function id<${P}: type>(...xs: [].<${P}>): any { ${seen(P)} return 1; }`, (a) => `id(${a})`]],
  ['a generator', (P) => [`function* id<${P}: type>(x: ${P}): Generator.<${P}, void, void> { ${seen(P)} yield x; }`, (a) => `id(${a}).next().value`]],
  ['an async function', (P) => [`async function id<${P}: type>(x: ${P}): Promise.<${P}> { ${seen(P)} return x; }`, (a) => `id(${a})`]],
  ['a function of an array', (P) => [`function id<${P}: type>(xs: [].<${P}>): any { ${seen(P)} return 1; }`, (a) => `id([${a}])`]],
];
// `T` stands for `uint8` here, so the same code with that type written out says what each call has to do.
const callers: [name: string, make: (body: string, generic: boolean) => string][] = [
  ['a generic function', (body, generic) => `function g${generic ? '<T: type>' : ''}(x: T): any { ${body} } g((1 := uint8));`],
  ['a method of a generic class', (body, generic) => `class Q${generic ? '<T: type>' : ''} { x: T; constructor(x: T) { this.x = x; } go(): any { const x: T = this.x; ${body} } } new Q((1 := uint8)).go();`],
  ['an arrow function in a generic function', (body, generic) => `function g${generic ? '<T: type>' : ''}(x: T): any { const h = (): any => { ${body} }; return h(); } g((1 := uint8));`],
];
const args = ['x', 'xs', '[x]', '{ v: x }', 'm', 'u', 'f'];
const cases = callers.flatMap(([caller, wrap]) => callees.map(([callee, make]) => [callee, caller, make, wrap] as const));
test.each(cases)('%s that %s calls binds what the call gives it', (_, _caller, make, wrap) => {
  for (const P of ['T', 'U']) {
    const [declaration, call] = make(P);
    for (const argument of args) {
      const body = 'const xs: [].<T> = [x]; const m: Map.<string, T> = new Map(); m.set("a", x); let u: T | undefined = x; if (gone) { u = undefined; } '
        + `const f = (y: T): T => y; const r: any = ${call(argument)}; return 1;`;
      const source = (text: string) => `let seen: any = "none"; const gone: any = false; ${declaration} ${text} seen;`;
      const written = evaluated(source(wrap(body, false).replace(/\bT\b/g, 'uint8')));
      expect(evaluated(source(wrap(body, true))), `${P}, ${argument}`).toBe(written);
    }
  }
});

test('a function that calls itself with another type binds that type', () => {
  const nest = (call: string) => `function nest<T: type>(n: uint8, x: T): string { if (n === 0) { return JSON.stringify(x); } return ${call}; } `;
  expect(evaluated(`${nest('nest(n - 1, [x])')} nest(2, "a");`)).toBe('[["a"]]');
  expect(evaluated(`${nest('nest(n - 1, [x])')} nest.<uint8>(2, 1);`)).toBe('[[1]]');
  expect(evaluated(`${nest('nest.<[].<T>>(n - 1, [x])')} nest.<uint8>(2, 1);`)).toBe('[[1]]');
  expect(evaluated(`${nest('nest(n - 1, [x])')} const untyped: any = nest; untyped(2, 1);`)).toBe('[[1]]');
});

test.each([
  ['a callback', 'function call<T: type>(f: () => string): string { return f(); } function g<T: type>(x: T): string { return call.<string>(() => String(type T)); } g((1 := uint8));'],
  ['an argument', 'function call<T: type>(v: any): string { return String(v); } function g<T: type>(x: T): string { return call.<string>(type T); } g((1 := uint8));'],
  ['a callback, beside a type that the call found', 'function call<T: type>(v: T, f: () => string): string { return f(); } function g<T: type>(x: T): string { return call("a", () => String(type T)); } g((1 := uint8));'],
  ['an annotation in a callback', 'function each<T: type>(v: T, f: (v: T) => void): void { f(v); } function g<T: type>(x: T): string { let r: string = ""; each("a", (v) => { const y: T = x; r = String(type T); }); return r; } g((1 := uint8));'],
])('%s reads the type parameter of the function around the call', (_, source) => expect(evaluated(source)).toBe('uint.<8>'));

test('an argument that holds a type of the caller is taken as its type', () => {
  expect(evaluated('function id<T: type>(x: T): T { return x; } function pair<T: type>(x: T): [].<T> { return id([x, x]); } String(pair.<uint8>(1).length);')).toBe('2');
  expect(evaluated('function id<T: type>(x: T): T { return x; } function copy<T: type>(xs: [].<T>): [].<T> { return id(xs); } String(copy.<uint8>([1, 2]).length);')).toBe('2');
  const Box = 'class Box<P: type> { v: P; constructor(v: P) { this.v = v; } } function box<Q: type>(x: Q): Box.<Q> { return new Box.<Q>(x); } ';
  // The type that the variable is declared with, and not that of the value it holds.
  expect(evaluated(`${Box}function g<T: type>(x: T, no: boolean): any { let u: T | undefined = x; if (no) { u = undefined; } const b = box(u); b.v = undefined; return b; } const b: any = g((1 := uint8), false); String(b.v);`)).toBe('undefined');
});

const settled = 'then((v) => { r = String(v?.value ?? v); }, (e) => { r = e.name; });';
const kinds: [name: string, declaration: string, read: (call: string) => string][] = [
  ['a generator', 'function* a<U: type>(x: U): Generator.<U, void, void> { const y: U = x; yield y; }', (call) => `r = String(${call}.next().value);`],
  ['an async function', 'async function a<U: type>(x: U): Promise.<U> { const y: U = x; return y; }', (call) => `${call}.${settled}`],
  ['an async function expression', 'const a = async function <U: type>(x: U): Promise.<U> { const y: U = x; return y; };', (call) => `${call}.${settled}`],
  ['an async generator', 'async function* a<U: type>(x: U): AsyncGenerator.<U, void, void> { const y: U = x; yield y; }', (call) => `${call}.next().${settled}`],
];
test.each(kinds)('%s binds its type parameter wherever it is called from', (_, declaration, read) => {
  const run = (source: string) => evaluatedSequence([`var r = "none"; ${declaration} ${source}`, 'r;']);
  expect(run(read('a((1 := uint8))'))).toBe('1');
  expect(run(`function plain(v) { return a(v); } ${read('plain(1)')}`)).toBe('1');
  expect(run(`const untyped: any = a; ${read('untyped((1 := uint8))')}`)).toBe('1');
  expect(run(`function g<T: type>(x: T): any { return a(x); } ${read('g((1 := uint8))')}`)).toBe('1');
  expect(run(`function g<U: type>(x: U): any { return a([x]); } ${read('g((1 := uint8))')}`)).toBe('1');
  expect(run(`const all: any = [1].map(a); ${read('all[0]')}`)).toBe('1');
});

test('a failure to bind rejects the promise of an async function, and throws elsewhere', () => {
  const late = '(x: any): any { return 1; }';
  expect(evaluatedSequence([`var r = "none"; async function a<U: type extends string>(x: U): Promise.<any> { return 1; } const untyped: any = a; untyped(1).then((v) => { r = "fulfilled"; }, (e) => { r = e.name; });`, 'r;'])).toBe('TypeError');
  expectThrownKind('function* a<U: type extends string>(x: U): any { yield 1; } const untyped: any = a; untyped(1);', 'TypeError');
  // Nothing determines this one.
  expectStaticTypeError(`function a<U: type>${late} a(1);`);
});

test('a generator with a reference parameter binds its other type parameters', () => {
  const a = '(ref x: T, y: U): Generator.<string, void, void> { yield String(type T) + " " + String(type U); } const untyped: any = a; ';
  expect(evaluated(`function* a<T: type, U: type>${a} let n: uint8 = 1; untyped(ref n, "s").next().value;`)).toBe('uint.<8> string');
  expectThrownKind(`function* a<T: type extends uint8, U: type>${a} let n: uint16 = 1; untyped(ref n, "s");`, 'TypeError');
});

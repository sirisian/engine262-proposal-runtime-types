import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// `instanceof` asks a hook of the class, and `Array.isArray` is a property, so a
// program can replace what answers. Such a test still types the branches it
// guards, wherever it stands (#sec-narrowing, #table-narrowing-forms). It proves
// something, so that code can be called dead and a check left out, only where
// nothing can have replaced it.

const D = 'class Circle { r: float64 = 2; } class Square { s: float64 = 3; } class Ring extends Circle { w: float64 = 5; } class Logger { name: string = "log"; } ';
const files: [name: string, extra: string][] = [
  ['alone', ''], ['beside an unknown call', 'globalThis.missing?.(); '], ['beside a call', 'function other(): void { } other(); '], ['beside a store to a global', 'globalThis.marker = 1; '],
];

const guards: [name: string, source: string, value: string][] = [
  ['instanceof, and what it leaves', 'function f(x: Circle | Square): float64 { return x instanceof Circle ? x.r * x.r : x.s * x.s; } String(f(new Circle())) + f(new Square());', '49'],
  ['negated', 'function f(x: Circle | Square): float64 { if (!(x instanceof Circle)) { return x.s; } return x.r; } String(f(new Square()));', '3'],
  ['with &&', 'function f(x: Circle | Square): float64 { return x instanceof Circle && x.r > 1 ? x.r : 0; } String(f(new Circle()));', '2'],
  ['with ||', 'function f(x: Circle | Square): boolean { return x instanceof Square || x.r > 1; } String(f(new Circle()));', 'true'],
  ['a subclass', 'function f(x: Ring | Square): float64 { return x instanceof Ring ? x.w : x.s; } String(f(new Ring()));', '5'],
  ['a class held by a const', 'const Shape = Circle; function f(x: Circle | Square): float64 { return x instanceof Shape ? x.r : 0; } String(f(new Circle()));', '2'],
  ['Array.isArray', 'function f(x: string | [].<string>): [].<string> { return Array.isArray(x) ? x : [x]; } String(f("a").length) + f(["a", "b"]).length;', '12'],
  ['Array.isArray beside a class', 'function f(x: Logger | [].<uint8>): string { return Array.isArray(x) ? String(x.length) : x.name; } f([1, 2]) + f(new Logger());', '2log'],
  ['a built-in generic class', 'function f(x: Map.<string, uint8> | string): number { return x instanceof Map ? Number(x.size) : 0; } String(f(new Map.<string, uint8>([["a", 1]])));', '1'],
  ['a generic class', 'class Box<T: type> { v: T; constructor(v: T) { this.v = v; } } function f(x: Box.<uint8> | string): uint8 { return x instanceof Box ? x.v : 0; } String(f(new Box.<uint8>(4)));', '4'],
  ['typeof beside an object type', "function f(x: string | { n: uint8 }): uint8 { return typeof x === 'object' ? x.n : 0; } String(f({ n: 6 }));", '6'],
  ['typeof beside a class without typed members', "class Q { } function f(x: string | Q | uint8): string { if (typeof x === 'object') { return 'Q'; } return String(x); } f(new Q()) + f('a') + f(1);", 'Qa1'],
  ['typeof on a member', "function f(o: { v: Circle | string }): string { if (typeof o.v === 'string') { return o.v; } const c: Circle = o.v; return String(c.r); } f({ v: new Circle() }) + f({ v: 'a' });", '2a'],
  ['Object.is with null', "function f(x: Logger | null): string { return Object.is(x, null) ? 'none' : x.name; } f(null) + f(new Logger());", 'nonelog'],
  ['Object.is with undefined, the other way round', "function f(x: Logger | undefined): string { if (!Object.is(undefined, x)) { return x.name; } return 'none'; } f(undefined) + f(new Logger());", 'nonelog'],
  ['Object.is with a literal', "function f(x: 'a' | 'b'): 'b' { return Object.is(x, 'a') ? 'b' : x; } f('b');", 'b'],
  ['the truth of a member that tells a union apart', "type R = { ok: true, value: uint8 } | { ok: false, why: string }; function f(r: R): string { return r.ok ? String(r.value) : r.why; } f({ ok: true, value: 9 }) + f({ ok: false, why: 'x' });", '9x'],
  ['its negation', "type R = { ok: true, value: uint8 } | { ok: false, why: string }; function f(r: R): string { if (!r.ok) { return r.why; } return String(r.value); } f({ ok: true, value: 9 }) + f({ ok: false, why: 'x' });", '9x'],
];
test.each(guards)('a guard types its branches, whatever else the file contains: %s', (_, source, value) => {
  for (const [name, extra] of files) expect(evaluated(`${extra}${D}${source}`), name).toBe(value);
});

test('and in a module, with an export and with an imported class', async () => {
  const use = 'export function area(x: Circle | Square): float64 { return x instanceof Circle ? x.r : x.s; } if (area(new Circle()) !== 2) { throw Error("wrong"); }';
  expect(await observeModuleGraph({ main: `export ${D.replaceAll('} class', '} export class')}${use}` })).toMatchObject({ status: 'fulfilled' });
  expect(await observeModuleGraph({ main: `import { Circle, Square } from "shapes"; ${use}`, shapes: `export ${D.replaceAll('} class', '} export class')}` })).toMatchObject({ status: 'fulfilled' });
});

test('and in a block and a function', () => {
  expect(evaluated(`{ ${D} function f(x: Circle | Square): float64 { return x instanceof Circle ? x.r : x.s; } globalThis.out = String(f(new Circle())); } globalThis.out;`)).toBe('2');
  expect(evaluated(`function g(): string { ${D} const f = (x: Circle | Square): float64 => (x instanceof Circle ? x.r : x.s); return String(f(new Square())); } g();`)).toBe('3');
});

test.each([
  ['a member of the other class at its own type', `${D}function f(x: Circle | Square): void { if (x instanceof Circle) { const s: string = x.r; } }`],
  ['the class itself', `${D}function f(x: Circle | Square): void { if (x instanceof Circle) { const s: Square = x; } }`],
  ['an array', 'function f(x: string | [].<string>): void { if (Array.isArray(x)) { const s: string = x; } }'],
])('a wrong use in the branch is refused early: %s', (_, source) => {
  for (const [, extra] of files) expectStaticTypeError(`${extra}${source}`);
});

// -- a hook of the class's own -------------------------------------------------------------------
const Even = 'class Even { static [Symbol.hasInstance](v: any): v is uint8 { return typeof v === "number" && v % 2 === 0; } } ';
test.each([
  ['what it promises', `${Even}function f(x: uint8 | string): uint8 { return x instanceof Even ? x : 0; } String(f(4));`, '4'],
  ['and what it leaves', `${Even}function f(x: uint8 | string): string { return x instanceof Even ? 'even' : typeof x === 'string' ? x : 'odd'; } f(4) + f('a');`, 'evena'],
  ['through a subclass', `${Even}class Sub extends Even { } function f(x: uint8 | string): uint8 { return x instanceof Sub ? x : 0; } String(f(2));`, '2'],
  ['nothing, without a promise', `${D}class Any { static [Symbol.hasInstance](v: any): boolean { return true; } } function f(x: Circle | Square): any { return x instanceof Any ? x : 0; } String(f(new Circle()) instanceof Circle);`, 'true'],
])('`instanceof` says what a declared hook promises: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

// -- a test that this file replaces --------------------------------------------------------------------
const lie = 'function f(x: Circle | Square): float64 { return x instanceof Circle ? x.r : 1; }';
test.each([
  ['a hook defined on the class', `${D}Object.defineProperty(Circle, Symbol.hasInstance, { value: () => true }); ${lie}`],
  ['a hook on a base class', `${D}Object.defineProperty(Circle, Symbol.hasInstance, { value: () => true }); function f(x: Ring | Square): float64 { return x instanceof Ring ? x.w : 1; }`],
  ['a hook stored in its static block', `class Circle { r: float64 = 2; static { Object.defineProperty(this, Symbol.hasInstance, { value: () => true }); } } class Square { s: float64 = 3; } ${lie}`],
  ['a hook copied from an object', `${D}Object.assign(Circle, { [Symbol.hasInstance]: () => true }); ${lie}`],
  ['Array.isArray', 'Array.isArray = (v: any): any => true; function f(x: string | [].<string>): [].<string> { return Array.isArray(x) ? x : [x]; }'],
  ['Array.isArray, in a pattern', '[Array.isArray] = [(v: any): any => true]; function f(x: string | [].<string>): [].<string> { return Array.isArray(x) ? x : [x]; }'],
  ['Object.is', `${D}Object.is = (a: any, b: any): any => true; function f(x: Logger | null): string { return Object.is(x, null) ? '' : x.name; }`],
])('a file that replaces the test itself narrows nothing: %s', (_, source) => expectStaticTypeError(source));

test.each([
  ['a hook of another class', `${D}Object.defineProperty(Square, Symbol.hasInstance, { value: () => true }); ${lie} String(f(new Circle()));`, '2'],
  ['its name in a string', 'const text = "Array.isArray = 1"; function f(x: string | [].<string>): [].<string> { return Array.isArray(x) ? x : [x]; } String(f("a").length);', '1'],
  ['a member of the same name on another object', 'const o: any = {}; o.isArray = 1; function f(x: string | [].<string>): [].<string> { return Array.isArray(x) ? x : [x]; } String(f("a").length);', '1'],
])('and nothing else does: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

// -- a lie is stopped where a typed place takes the value ------------------------------------------------
const loose = 'function lies(): void { const C: any = globalThis.K; const hook: any = Symbol.hasInstance; Object.defineProperty(C, hook, { value: () => true }); } ';
const over = (body: string, result = 'void') => [
  `${D}${loose}globalThis.K = Circle; function take(c: Circle): void { } function f(x: Circle | Square): ${result} { ${body} }`,
  'lies(); f(new Square());',
];
test.each([
  ['an argument', over('if (x instanceof Circle) { take(x); }')],
  ['a const', over('if (x instanceof Circle) { const c: Circle = x; }')],
  ['a result', over('if (x instanceof Circle) { return x; } return new Circle();', 'Circle')],
  ['a member', over('const o: { c: Circle } = { c: new Circle() }; if (x instanceof Circle) { o.c = x; }')],
])('a replaced hook cannot put a wrong value in %s', (_, sources) => {
  expect(() => evaluatedSequence(sources)).toThrow();
  expectThrownKind(sources.join(' '), 'TypeError');
});

test('a class that a later Script replaces', () => {
  const first = `${D}function f(x: Circle | Square): string { return x instanceof Circle ? 'circle' : 'square'; } const c = new Circle();`;
  expect(evaluatedSequence([first, 'f(c);'])).toBe('circle');
  expect(evaluatedSequence([first, 'Circle = class { }; f(c);'])).toBe('square');
});

// -- what is proved is still called dead --------------------------------------------------------------------
test.each([
  ['a class that has nothing in common with it', 'function f(x: Circle): void { if (x instanceof Square) { } }'],
  ['a value already of the class', 'function f(x: Circle): void { if (x instanceof Circle) { } }'],
])('a test that is proved impossible, where no other source can replace the class: %s', (_, source) => expectStaticTypeError(`{ ${D}${source} }`));
test('and what a guard only assumes makes no later test dead', () => {
  for (const second of ['if (x instanceof Circle) { }', 'if (x is Circle) { }', 'if (x instanceof Ring) { }', 'const q = x is Square;']) {
    expect(ok(`export_(); function export_(): void { globalThis.marker = 1; } ${D}function f(x: Circle | Square): void { if (x instanceof Circle) { ${second} } } 'loads';`), second).toBe(true);
  }
});

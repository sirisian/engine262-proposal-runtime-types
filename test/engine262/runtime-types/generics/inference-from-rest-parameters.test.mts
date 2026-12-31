import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

/**
 * #sec-type-parameters: an argument that a rest parameter collects in an
 * array or a tuple is received at the type of an element, so it supplies what
 * it would at a parameter of that type.
 */
const reported = (source: string): string | undefined => observeScript(source).diagnostic?.arguments.slice(0, 2).join(' -> ');
const All = 'function all<T: type>(...xs: [].<T>): T { return xs[0]; } ';
const Named = 'function named<T: type>(...xs: [].<T>): string { return String(T); } ';

test('the result of a call has the type of what is passed', () => {
  expect(evaluated(`${All}function f(a: [].<uint8>): any { const r = all(a); return String(r.length); } f([1, 2]);`)).toBe('2');
  expect(evaluated(`${All}function f(a: uint8): any { const n: uint8 = all(a, a); return Reflect.typeOf(n).toString(); } f(1);`)).toBe('uint.<8>');
  expect(reported(`{ ${All}function f(a: uint8): void { const s: string = all(a); } }`)).toBe('"uint.<8>" -> "string"');
  expect(reported(`{ ${All}function f(a: [].<uint8>): void { const n: uint8 = all(a); } }`)).toBe('"[].<uint.<8>>" -> "uint.<8>"');
  expect(reported(`{ ${All}function f(a: uint8, b: string): void { const s: string = all(a, b); } }`)).toBe('"string | uint.<8>" -> "string"');
  expect(reported(`{ function last<T: type>(...xs: [].<T>, k: string): T { return xs[0]; } function f(a: uint8, s: string): void { const r: string = last(a, a, s); } }`)).toBe('"uint.<8>" -> "string"');
  // Neither the number nor the types of the elements of a spread are what the call writes.
  expect(evaluated(`${All}function f(a: [].<uint8>): any { return all(...a); } String(f([5]));`)).toBe('5');
});

test('the arguments are joined, and literals are widened', () => {
  expect(evaluated(`${Named}[named(1, 2), named(1, 'a'), named('a'), named(2 + 1, true)].join(';');`)).toBe('number;number | string;string;boolean | number');
  expect(evaluated(`${Named}function f(a: uint8, b: string | null): any { return [named(a, b), named(a, 5), named(b, 'x')].join(';'); } f(1, null);`)).toBe('null | string | uint.<8>;uint.<8>;null | string');
  expect(evaluated('function list<T: type>(...xs: [].<T>): [].<T> { return xs; } const l = list(1, 2); l.push(3); String(l);')).toBe('1,2,3');
  // As they are with a parameter of the same type before the rest.
  expect(evaluated('function first<T: type>(x: T, ...xs: [].<T>): string { return String(T); } function f(a: uint8, s: string): any { return [first(a, s), first(a, 1, 2), first(1, a), first(a)].join(";"); } f(1, "a");'))
    .toBe('string | uint.<8>;uint.<8>;uint.<8>;uint.<8>');
});

test('a container beside them has its own type', () => {
  const push = 'function push<T: type>(xs: [].<T>, ...ys: [].<T>): string { xs.push(...ys); return String(T) + xs.length; } ';
  expect(evaluated(`${push}function f(a: [].<float32>, b: [].<string | null>): any { return [push(a, 1, 2), push(b, 'a', null), push(a)].join(';'); } f([], []);`)).toBe('float322;null | string2;float322');
  expect(evaluated(`{ interface P { a: uint8; } ${push}function f(ps: [].<P>): any { return push(ps, { a: 1 }, { a: 2 }); } f([]); }`)).toBe('P2');
  expect(reported(`${push}function f(a: [].<float32>, s: string): void { push(a, 1, s); }`)).toBe('"string" -> "float32"');
  expect(reported(`${push}function f(a: [].<uint8>): void { push(a, 1, 256); }`)).toBe('"256" -> "uint.<8>"');
});

test('callbacks take their types from the element type', () => {
  const pipe = 'function pipe<T: type>(x: T, ...fs: [].<(x: T) => T>): T { for (const f of fs) x = f(x); return x; } ';
  expect(evaluated(`${pipe}function f(n: uint8): any { const r = pipe(n, (x) => x + 1, (x) => x * 2); return Reflect.typeOf(r).toString() + r; } f(2);`)).toBe('uint.<8>6');
  expectStaticTypeError(`{ ${pipe}class A { a: uint8 = 1; } function f(x: A): any { return pipe(x, (y) => y.b()); } }`);
  expectStaticTypeError(`${pipe}function f(n: uint8): any { return pipe(n, (x) => 'a'); }`);
});

test('a tuple gives each position its own type', () => {
  expect(evaluated('function both<T: type, U: type>(...xs: [T, U]): string { return String(T) + ";" + String(U); } function f(n: uint8): any { return both(n, "a"); } f(1);')).toBe('uint.<8>;string');
  expect(evaluated('function head<T: type, U: type>(...xs: [T, ...[].<U>]): string { return String(T) + ";" + String(U); } function f(n: uint8): any { return head("a", n, 5); } f(1);')).toBe('string;uint.<8>');
});

test('a constraint is checked for each argument', () => {
  const sum = 'function sum<T: type extends uint8>(...xs: [].<T>): string { return String(T); } ';
  expect(evaluated(`${sum}function f(n: uint8): any { return [sum(1, 2), sum(1), sum(n, 3), sum(n, n)].join(';'); } f(5);`)).toBe('1 | 2;1;3 | 5;5');
  expectStaticTypeError(`${sum}sum(1, 300);`);
  expectStaticTypeError(`${sum}function f(s: string): any { return sum(1, s); }`);
});

test('constructions and overloaded functions do the same', () => {
  const List = 'class List<T: type> { items: [].<T>; constructor(first: T, ...more: [].<T>) { this.items = [first, ...more]; } } ';
  expect(evaluated(`${List}function f(n: uint8, s: string | null): any { return [new List(n, 1), new List('a', s), new List(1, 2)].map((l) => Reflect.typeOf(l).toString()).join(';'); } f(1, null);`))
    .toBe('List.<uint.<8>>;List.<string | null>;List.<number>');
  expect(reported(`{ ${List}function f(n: uint8): void { const s: string = new List(n, n).items[0]; } }`)).toBe('"uint.<8>" -> "string"');
  const g = "function g<T: type>(xs: [].<T>, ...ys: [].<T>): string { return String(T); } function g(a: string, b: uint8): string { return 'its own'; } ";
  expect(evaluated(`${g}function f(a: [].<uint8>, b: [].<string | null>): any { return [g(a, 1, 2), g(a), g(b, 'a', null), g('a', 1)].join(';'); } f([], []);`)).toBe('uint.<8>;uint.<8>;null | string;its own');
  expectStaticTypeError(`${g}function f(a: [].<uint8>): any { return g(a, 1, 'a'); }`);
});

test('a caller without types has the same', () => {
  const plain = 'function plain(f, a, b) { return f(a, b); } ';
  expect(evaluated(`${plain}${Named}const n: uint8 = 1; [plain(named, n, 'a'), plain(named, 1, 2), plain(named, n, n)].join(';');`)).toBe('string | uint.<8>;number;uint.<8>');
  expect(evaluated(`${plain}function first<T: type>(x: T, ...xs: [].<T>): string { return String(T); } const n: uint8 = 1; plain(first, n, 'a');`)).toBe('string | uint.<8>');
  expect(evaluated(`${plain}function push<T: type>(xs: [].<T>, ...ys: [].<T>): string { return String(T); } const l: [].<string | null> = []; plain(push, l, 'a');`)).toBe('null | string');
});

test('a constructor takes its named arguments by their names', () => {
  const Entry = 'class Entry<K: type, V: type> { key: K; value: V; constructor(key: K, value: V) { this.key = key; this.value = value; } } ';
  expect(evaluated(`${Entry}function f(s: string, n: uint8): any { const e = new Entry(value: n, key: s); const k: string = e.key; return Reflect.typeOf(e).toString() + k; } f('a', 1);`)).toBe('Entry.<string, uint.<8>>a');
  expect(reported(`{ ${Entry}function f(s: string, n: uint8): void { const k: uint8 = new Entry(value: n, key: s).key; } }`)).toBe('"string" -> "uint.<8>"');
  expect(evaluated('class Rows<T: type> { all: [].<T>; first: T; constructor(all: [].<T>, first: T) { this.all = all; this.first = first; } } function f(xs: [].<float32>): any { return Reflect.typeOf(new Rows(first: 1, all: xs)).toString(); } f([]);')).toBe('Rows.<float32>');
});

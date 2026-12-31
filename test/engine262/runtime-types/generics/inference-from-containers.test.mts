import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

/**
 * #sec-type-parameters: a value passed for a type parameter itself binds it.
 * Where an argument with the parameter within its type doesn't fit that, and
 * what it supplies fits every argument, that binds the parameter.
 */
const reported = (source: string): string | undefined => observeScript(source).diagnostic?.arguments.slice(0, 2).join(' -> ');
const both = (formal: string): string => `function both<T: type>(c: ${formal}, v: T): any { return String(T); } function swapped<T: type>(v: T, c: ${formal}): any { return String(T); } `;
/** What binds the parameter for a container of a type and a value, in either order. A caller without types has what the container knows of itself. */
const binds = (formal: string, type: string, container: string, value: string, { before = '', valueType = '', plain = true } = {}): string => {
  const own = valueType ? `, v: ${valueType}` : '';
  const passed = valueType ? 'v' : value;
  const answers = evaluated(`${before}${both(formal)} function f(c: ${type}${own}): any { return both(c, ${passed}) + ';' + swapped(${passed}, c); }`
    + ` function plain(c, v) { return both(c, v) + ';' + swapped(v, c); } const c: ${type} = ${container}; [f(c${valueType ? `, ${value}` : ''})${plain ? `, plain(c, ${value})` : ''}].join(';');`).split(';');
  return [...new Set(answers)].join(' or ');
};

test('a value takes the element type of an array, a map or a set', () => {
  expect(binds('[].<T>', '[].<string | uint8>', "['a']", "'b'")).toBe('string | uint.<8>');
  expect(binds('[].<T>', '[].<float32>', '[1]', '2')).toBe('float32');
  expect(binds('[].<T>', '[].<string | null>', "['a']", 'null')).toBe('null | string');
  expect(binds('[].<T>', '[].<string | null>', "['a']", "'b'", { valueType: 'string' })).toBe('null | string');
  expect(binds('Map.<string, T>', 'Map.<string, uint8 | null>', 'new Map()', '5')).toBe('null | uint.<8>');
  expect(binds('Set.<T>', 'Set.<string | uint8>', 'new Set()', "'a'")).toBe('string | uint.<8>');
  expect(binds('[T, T]', '[uint8 | null, uint8 | null]', '[1, 2]', 'null', { plain: false })).toBe('null | uint.<8>');
  expect(binds('[].<[].<T>>', '[].<[].<uint16>>', '[[1]]', '2')).toBe('uint.<16>');
});

test('and the type of a member', () => {
  const before = 'class Box<T: type> { v: T; constructor(v: T) { this.v = v; } } ';
  expect(binds('Box.<T>', 'Box.<string | null>', "new Box.<string | null>('a')", 'null', { before })).toBe('null | string');
  expect(binds('{ v: T }', 'Box.<uint16>', 'new Box.<uint16>(1)', '2', { before })).toBe('uint.<16>');
  expect(binds('{ v: T }', '{ v: string | uint8 }', '{ v: 1 }', "'a'", { plain: false })).toBe('string | uint.<8>');
});

test('so does one that is only read', () => {
  expect(binds('Iterable.<T>', '[].<string | null>', "['a']", "'b'")).toBe('null | string');
  expect(binds('ReadonlySpan.<T>', '[].<uint8 | null>', '[1]', '5')).toBe('null | uint.<8>');
  expect(binds('Promise.<T>', 'Promise.<string | null>', "Promise.resolve('a')", "'b'", { plain: false })).toBe('null | string');
  expect(binds('{ readonly v: T }', '{ readonly v: string | null }', '{ v: null }', "'a'", { plain: false })).toBe('null | string');
});

test('the value of a class goes with a container of a type that it has', () => {
  const Classes = 'interface Named { name: string; } class User implements Named { name: string = "ann"; age: uint8 = 41; } ';
  expect(binds('[].<T>', '[].<Named>', '[]', 'new User()', { before: Classes })).toBe('Named');
  expect(evaluated(`${Classes}function add<T: type>(xs: [].<T>, x: T): T { xs.push(x); return x; } function f(xs: [].<Named>): any { return add(xs, { name: 'bo' }).name + add(xs, new User()).name; } f([]);`)).toBe('boann');
  expect(evaluated('function add<T: type>(xs: [].<T>, x: T): any { xs.push(x); return Reflect.typeOf(xs[0]).toString(); } function f(xs: [].<[].<uint8>>): any { return add(xs, [1, 2]); } f([]);')).toBe('[].<uint.<8>>');
});

test('each parameter of a map has its own', () => {
  const getOr = 'function getOr<K: type, V: type>(m: Map.<K, V>, k: K, other: V): V { return m.get(k) ?? other; } ';
  expect(evaluated(`${getOr}function f(m: Map.<string, uint8>): any { const n: uint8 = getOr(m, 'a', 0); return Reflect.typeOf(n).toString(); } f(new Map());`)).toBe('uint.<8>');
  expect(evaluated(`${getOr}function f(m: Map.<string | uint8, string | null>): any { return getOr(m, 'a', null); } String(f(new Map()));`)).toBe('null');
});

test('a constrained parameter too', () => {
  const add = 'function add<T: type extends uint8>(xs: [].<T>, x: T): any { xs.push(x); return String(T); } ';
  expect(evaluated(`${add}function f(xs: [].<uint8>, x: uint8): any { return add(xs, 5) + add(xs, x); } f([1], 3);`)).toBe('uint.<8>uint.<8>');
  expectStaticTypeError(`${add}function f(xs: [].<uint8>): any { return add(xs, 256); }`);
});

test('a value that doesn\'t fit is what is wrong', () => {
  const add = 'function add<T: type>(xs: [].<T>, x: T): void { xs.push(x); } ';
  expect(reported(`${add}function f(xs: [].<string | null>): void { add(xs, 5); }`)).toBe('"5" -> "string | null"');
  expect(reported(`${add}function f(xs: [].<string>, x: string | null): void { add(xs, x); }`)).toBe('"string | null" -> "string"');
  expect(reported('function put<K: type, V: type>(m: Map.<K, V>, k: K, v: V): void { m.set(k, v); } function f(m: Map.<string, uint8>): void { put(m, "a", 300); }')).toBe('"300" -> "uint.<8>"');
  expectStaticTypeError('function same<T: type>(a: [].<T>, b: [].<T>, x: T): void { } function f(a: [].<string>, b: [].<uint8>): void { same(a, b, "a"); }');
});

test('where the value fits everything, it binds the parameter', () => {
  expect(evaluated("function tap<T: type>(x: T, f: (x: T) => void): T { f(x); return x; } const s: string = tap('a', (x: string | null) => { }); s;")).toBe('a');
  expect(binds('Iterable.<T>', '[].<string>', "['a']", "'b'", { valueType: 'string | null', plain: false })).toBe('null | string');
  expect(evaluated(`${both('[].<T>')} function f(x: uint8): any { const a = [1, 2]; return [both(a, x), both([1, 2], x), both([x], x)].join(); } f(3);`)).toBe('uint.<8>,uint.<8>,uint.<8>');
});

test('the parameters that a callback declares, and what it is declared to return', () => {
  const fold = 'function fold<T: type, U: type>(xs: [].<T>, f: (acc: U, x: T) => U, first: U): U { let acc = first; for (const x of xs) acc = f(acc, x); return acc; } ';
  expect(evaluated(`${fold}function f(xs: [].<uint32>): any { return Reflect.typeOf(fold(xs, (acc: uint32, x) => acc + x, 0)).toString(); } f([1, 2]);`)).toBe('uint.<32>');
  expect(evaluated(`${fold}function f(xs: [].<uint32>): any { return Reflect.typeOf(fold(xs, (acc, x): uint32 => acc + x, 0)).toString(); } f([1, 2]);`)).toBe('uint.<32>');
  expect(evaluated(`${fold}function f(xs: [].<uint32>): any { return fold(xs, (acc: uint32 | null, x): uint32 | null => acc === null || x > acc ? x : acc, null); } String(f([1, 3, 2]));`)).toBe('3');
  expect(evaluated('function on<T: type>(x: T, f: (x: T) => void): any { f(x); return String(T); } on(5, (x: uint8) => { });')).toBe('uint.<8>');
});

test('a missing value leaves the parameter to a type that has it among others', () => {
  const fold = 'function fold<T: type, U: type>(xs: [].<T>, f: (acc: U, x: T) => U, first: U): U { let acc = first; for (const x of xs) acc = f(acc, x); return acc; } ';
  const most = '(acc: uint32 | null, x) => (acc === null || x > acc ? x : acc)';
  expect(evaluated(`${fold}function f(xs: [].<uint32>): any { return fold(xs, ${most}, null); } String([f([1, 3, 2]), f([])]);`)).toBe('3,');
  expect(reported(`${fold}function f(xs: [].<uint32>): uint32 { const r = fold(xs, ${most}, null); return r; }`)).toBe('"null | uint.<32>" -> "uint.<32>"');
  expect(reported(`${fold}function f(xs: [].<uint32>): any { return fold(xs, (acc: uint32 | null, x) => 'a', null); }`)).toBe('"\'a\'" -> "uint.<32> | null"');
  const on = 'function on<T: type>(x: T, f: (x: T) => void): string { f(x); return String(T); } ';
  expect(evaluated(`${on}[on(null, (x: string | null) => { }), on(undefined, (x: string | undefined) => { }), on(null, (x: any) => { }), on('a', (x: string | null) => { })].join(';');`)).toBe('null | string;string | undefined;any;string');
});

test('what the body of a callback returns is judged by what the others supply', () => {
  const getOr = 'function getOr<K: type, V: type>(m: Map.<K, V>, k: K, make: (k: K) => V): V { return m.get(k) ?? make(k); } ';
  for (const make of ['() => 0', '(k) => 0', '(k: string) => k.length', '(k) => { return 0; }', 'function (k) { return 0; }']) {
    const n = make.includes('length') ? 'number' : 'uint8';
    expect(evaluated(`${getOr}function f(m: Map.<string, ${n}>): any { return Reflect.typeOf(getOr(m, '', ${make})).toString(); } f(new Map());`), make).toBe(n === 'uint8' ? 'uint.<8>' : n);
  }
  expect(reported(`${getOr}function f(m: Map.<string, uint8>): any { return getOr(m, 'a', () => 'x'); }`)).toBe('"\'x\'" -> "uint.<8>"');
  expect(evaluated(`${getOr}function f(m: Map.<string, string | null>): any { return getOr(m, 'a', () => null); } String(f(new Map()));`)).toBe('null');
  // It is what binds a parameter that nothing else supplies.
  expect(evaluated("function pair<T: type>(f: () => T, g: () => T): any { return String(T); } pair(() => 1, () => 'a');")).toBe('number | string');
  expect(evaluated('function or<T: type>(x: T | null, make: () => T): any { return String(T); } or(null, () => 5);')).toBe('number');
});

test('methods, constructions and rest parameters take their arguments so', () => {
  const add = 'add<T: type>(xs: [].<T>, x: T): any { return String(T); }';
  expect(evaluated(`class Rows { ${add} } function f(r: Rows, xs: [].<string | null>): any { return r.add(xs, 'a') + ';' + r.add(xs, null); } f(new Rows(), []);`)).toBe('null | string;null | string');
  expect(evaluated(`class Rows { static ${add} } const o = { ${add} }; function f(xs: [].<float32>): any { return Rows.add(xs, 1) + ';' + o.add(xs, 1); } f([]);`)).toBe('float32;float32');
  expect(evaluated('function add<T: type>(xs: [].<T>, ...ys: [].<T>): any { return String(T); } function f(xs: [].<string | null>): any { return add(xs, "a", null); } f([]);')).toBe('null | string');
  const Pair = 'interface P { a: uint8; } class Pair<T: type> { all: [].<T>; first: T; constructor(all: [].<T>, first: T) { this.all = all; this.first = first; } } ';
  const made = (type: string, first: string): string => `{ ${Pair}function f(xs: ${type}): any { return Reflect.typeOf(new Pair(xs, ${first})).toString(); } f([]); }`;
  expect(evaluated(made('[].<string | null>', "'a'"))).toBe('Pair.<string | null>');
  expect(evaluated(made('[].<float32>', '1'))).toBe('Pair.<float32>');
  expect(evaluated(made('[].<P>', '{ a: 1 }'))).toBe('Pair.<P>');
  expect(reported(made('[].<P>', '{ a: 256 }'))).toBe('"256" -> "uint.<8>"');
  expect(reported(made('[].<string>', '5'))).toBe('"5" -> "string"');
  expect(evaluated('class Lazy<K: type, V: type> { m: Map.<K, V>; make: () => V; constructor(m: Map.<K, V>, make: () => V) { this.m = m; this.make = make; } }'
    + ' function f(m: Map.<string, uint8>): any { return Reflect.typeOf(new Lazy(m, () => 0)).toString(); } f(new Map());')).toBe('Lazy.<string, uint.<8>>');
});

test('and so does a candidate of an overloaded function', () => {
  const add = "function add<T: type>(xs: [].<T>, x: T): string { return String(T); } function add(xs: [].<uint8>, x: string): string { return 'its own'; } ";
  const calls = (type: string, x: string): string => evaluated(`${add}function f(xs: ${type}): any { return add(xs, ${x}); } function plain(xs, x) { return add(xs, x); } const xs: ${type} = []; f(xs) + ';' + plain(xs, ${x});`);
  expect(calls('[].<string | null>', "'a'")).toBe('null | string;null | string');
  expect(calls('[].<float32>', '1')).toBe('float32;float32');
  expect(calls('[].<uint8>', '1')).toBe('uint.<8>;uint.<8>');
  expect(calls('[].<uint8>', "'a'")).toBe('its own;its own');
  expectStaticTypeError(`${add}function f(xs: [].<uint8>): any { return add(xs, 256); }`);
  expectStaticTypeError(`${add}function f(xs: [].<uint8>): any { return add(xs, null); }`);
});

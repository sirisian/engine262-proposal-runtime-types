import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/**
 * #sec-numbers-beside-values: a number that is written where a value of a
 * type parameter goes has the type of the values that the call passes for the
 * same parameter, where that type can hold it. So has the literal of an array
 * or an object.
 */
const both = 'function both<T: type>(a: T, b: T): string { return String(T); } ';

test('a written number has the type of the value beside it', () => {
  expect(evaluated('function same<T: type>(a: T, b: T): boolean { return a === b; } function f(level: uint8): any { return String([same(level, 3), same(3, level), same(level, 4)]); } f(3);')).toBe('true,true,false');
  expect(evaluated(`${both}function f(x: float32, y: uint8 | null, z: bigint): any { return [both(x, 1), both(1, x), both(y, 0), both(z, 5)].join(';'); } f(1, null, 1n);`)).toBe('float32;float32;null | uint.<8>;bigint');
  expect(evaluated('function clamp<T: type>(x: T, low: T, high: T): T { return x < low ? low : x > high ? high : x; } function f(x: float32): any { const y = clamp(x, 0, 1); return Reflect.typeOf(y).toString() + y; } f(5);')).toBe('float321');
  expect(evaluated('function max<T: type extends uint8 | uint16 | float32>(a: T, b: T): T { return a > b ? a : b; } function f(x: uint16): any { return Reflect.typeOf(max(x, 300)).toString(); } f(1);')).toBe('uint.<16>');
});

test('so has a constant, arithmetic over constants, and a choice of numbers', () => {
  expect(evaluated(`${both}const k = 3; function f(x: uint8, c: boolean): any { return [both(x, k), both(2 * k + 1, x), both(x, c ? 1 : 2), both(-1, int8(x))].join(';'); } f(1, true);`)).toBe('uint.<8>;uint.<8>;uint.<8>;int.<8>');
});

test('a number that the type can\'t hold stays a Number, and so does one beside a value of another kind', () => {
  expect(evaluated(`${both}function f(x: uint8): any { return [both(x, 300), both(-1, x), both(x, 0.5)].join(';'); } f(1);`)).toBe('number | uint.<8>;number | uint.<8>;number | uint.<8>');
  expect(evaluated(`${both}const k = 3; [both(1, 'a'), both(k, 'a'), both('a', 2 + 1), both(1, 2), both(k, k)].join(';');`)).toBe('number | string;number | string;number | string;number;number');
  // A value of type number has a type.
  expect(evaluated(`${both}function f(x: uint8, n: number): any { return both(x, n); } f(1, 2);`)).toBe('number | uint.<8>');
});

test('the literal of an array or an object is of the type beside it', () => {
  const P = 'interface P { a: uint8; } ';
  expect(evaluated(`{ ${P}${both}function f(p: P, xs: [].<uint8>): any { return [both(p, { a: 1 }), both({ a: 1 }, p), both(xs, [1, 2]), both([], xs)].join(';'); } f({ a: 1 }, []); }`)).toBe('P;P;[].<uint.<8>>;[].<uint.<8>>');
  expect(evaluated(`{ ${P}function pick<T: type>(c: boolean, a: T, b: T): T { return c ? a : b; } function f(p: P): any { return Reflect.typeOf(pick(false, p, { a: 7 }).a).toString(); } f({ a: 1 }); }`)).toBe('uint.<8>');
  expect(evaluated(`{ ${P}${both}function f(p: P): any { return both(p, { b: 1 }); } f({ a: 1 }); }`)).toBe('P | { b: number }');
});

test('constructions, methods and overloaded functions do the same', () => {
  expect(evaluated('class Range<T: type> { low: T; high: T; constructor(low: T, high: T) { this.low = low; this.high = high; } } function f(x: float32): any { return [new Range(0, x), new Range(x, 1)].map((r) => Reflect.typeOf(r).toString()).join(";"); } f(1);')).toBe('Range.<float32>;Range.<float32>');
  expect(evaluated('class M { static same<T: type>(a: T, b: T): boolean { return a === b; } } function f(x: uint8): any { return String(M.same(x, 3)); } f(3);')).toBe('true');
  const g = "function g<T: type>(a: T, b: T): string { return String(T); } function g(a: string, b: uint8): string { return 'its own'; } ";
  expect(evaluated(`${g}function f(x: uint8): any { return [g(x, 1), g(1, x), g(x, 300), g(1, 2), g('a', 1)].join(';'); } f(1);`)).toBe('uint.<8>;uint.<8>;number | uint.<8>;number;its own');
});

test('a type that the call asks for or writes comes first', () => {
  expect(evaluated('function first<T: type>(a: T, b: T): T { return a; } const n: uint16 = first(1, 2); Reflect.typeOf(n).toString();')).toBe('uint.<16>');
  expect(evaluated(`${both}function f(x: uint8): any { return both.<number | uint8>(x, 1); } f(1);`)).toBe('number | uint.<8>');
  expectStaticTypeError(`${both}function f(x: uint8): any { return both.<uint8>(x, 300); }`);
});

test('a caller without types writes the same numbers', () => {
  const same = 'function same<T: type>(a: T, b: T): boolean { return a === b; } function plain(x) { return String([same(x, 3), same(3, x), same(b: 3, a: x), same(x, 4)]); } ';
  for (const type of ['uint8', 'float32', 'uint64', 'bigint', 'rational64', 'float128']) expect(evaluated(`${same}const n: ${type} = 3; plain(n);`), type).toBe('true,true,true,false');
  expect(evaluated(`${both}function plain(x) { return [both(x, 1), both(x, 300), both(x, x === 2 ? 1 : 2), both.call(null, 1, x)].join(';'); } const n: uint8 = 2; plain(n);`)).toBe('uint.<8>;number | uint.<8>;uint.<8>;uint.<8>');
  expect(evaluated('function plain(x) { return [new Range(0, x), new Range(x, 1)].map((r) => Reflect.typeOf(r).toString()).join(";"); } class Range<T: type> { low: T; high: T; constructor(low: T, high: T) { this.low = low; this.high = high; } } const n: float32 = 3; plain(n);')).toBe('Range.<float32>;Range.<float32>');
  expect(evaluated("function g<T: type>(a: T, b: T): string { return String(T); } function g(a: string, b: uint8): string { return 'its own'; } function plain(x) { return [g(x, 1), g(x, 300), g('a', 1)].join(';'); } const n: uint8 = 3; plain(n);")).toBe('uint.<8>;number | uint.<8>;its own');
  // Two variables hold values of two types, and a Number tells no digits past the integers that it has.
  expect(evaluated(`${both}function plain(x, y) { return both(x, y) + ';' + both(x, 9007199254740993); } const n: uint64 = 3; plain(n, 3);`)).toBe('number | uint.<64>;number | uint.<64>');
});

test('beside a value whose type is not known, a literal leaves the parameter to the call', () => {
  const pick = 'function pick<T: type>(a: T, b: T): T { return a; } ';
  for (const written of ["'b'", '5', 'null', 'true', '{ a: 1 }', '[1]']) {
    for (const value of ["'a'", '7', 'null', '{ b: 1 }', '[true]']) {
      expect(evaluated(`${pick}function plain(v) { return pick(v, ${written}); } const v = ${value}; String(plain(v) === v);`), `${value}, ${written}`).toBe('true');
      expect(evaluated(`${pick}function f(v: any) { return pick(v, ${written}); } const v = ${value}; String(f(v) === v);`), `${value}, ${written}`).toBe('true');
    }
  }
  expect(evaluated("function add<T: type>(xs: [].<T>, x: T): string { return String(T); } function plain(xs) { return add(xs, 1); } const xs: [].<float32> = [1]; plain(xs);")).toBe('float32');
  // A value that has a type gives it to the parameter, and the other is taken for one.
  expectStaticTypeError(`${pick}function f(v: any, n: uint8): string { return pick(v, n); }`);
});

test('so does the literal of a container, and a container with a type gives its own', () => {
  const wrap = 'function wrap<T: type>(a: T, more: [].<T>): string { return String(T); } function swapped<T: type>(more: [].<T>, a: T): string { return String(T); } ';
  for (const [value, type] of [['uint8(5)', 'uint.<8>'], ['5', 'number']]) {
    expect(evaluated(`${wrap}function f(v: any): any { return wrap(v, [1, 2]) + ';' + swapped([1, 2], v); } f(${value});`), value).toBe(`${type};${type}`);
    expect(evaluated(`${wrap}const k: uint8 = 1; function f(v) { return wrap(v, [1, 2]) + ';' + swapped([1, 2], v); } f(${value});`), value).toBe(`${type};${type}`);
  }
  const add = 'function add<T: type>(xs: [].<T>, x: T): T { xs.push(x); return x; } ';
  expectStaticTypeError(`${add}function f(xs: [].<uint8>, v: any): string { return add(xs, v); }`);
  expect(evaluated(`${add}function f(xs: [].<uint8>, v: any): uint8 { return add(xs, v); } String(f([], 5));`)).toBe('5');
  // A constant of a literal has no type that it was declared with.
  expect(evaluated(`${wrap}function f(v: any): any { const xs = [1, 2]; return wrap(v, xs); } f(uint8(5));`)).toBe('uint.<8>');
});

test('what is worked out from a type that is not known is worked out by the call', () => {
  const kit = "function keysOf(T) { return Reflect.makeType({ kind: 'union', members: Reflect.getReflection(T).properties.map((p) => Reflect.makeType({ kind: 'literal', value: p.name, base: string })) }); } ";
  const pluck = `${kit}function pluck<T: type, K: type extends keysOf(T)>(o: T, key: K): any { return o[key]; } `;
  expect(evaluated(`${pluck}function f(o: any): any { return pluck(o, 'name'); } f({ name: 'ann', age: 5 });`)).toBe('ann');
  expect(evaluated(`${pluck}function f(o: any): any { try { return pluck(o, 'size'); } catch (e) { return e.name; } } f({ name: 'ann', age: 5 });`)).toBe('TypeError');
  expectStaticTypeError(`${pluck}function f(o: { name: string, age: uint8 }): any { return pluck(o, 'size'); }`);
});

test('a constraint that is a choice of types takes a number at the one that can hold it', () => {
  const show = 'function show<T: type extends uint8 | uint16 | string>(a: T, b: T): string { return String(T) + " " + Reflect.typeOf(a).toString(); } ';
  expect(evaluated(`${show}[show(1, 2), show(300, 300), show(1, 'a')].join(';');`)).toBe("1 | 2 uint.<8>;300 uint.<16>;'a' | 1 uint.<8>");
  expect(evaluated(`${show}function f(x: uint16): any { return show(x, 1); } f(5);`)).toBe('uint.<16> uint.<16>');
  expect(evaluated(`${show}function plain(x) { return show(x, x); } [plain(1), plain(300)].join(';');`)).toBe('1 uint.<8>;300 uint.<16>');
  expectStaticTypeError(`${show}show(70000, 1);`);
  expect(evaluated('type Num = uint8 | uint16 | float32; function max<T: type extends Num>(a: T, b: T): T { return a > b ? a : b; } String([max(1, 2), max(0.5, 0.25)]);')).toBe('2,0.5');
  expect(evaluated("function g<T: type extends uint8 | uint16>(a: T): string { return String(T); } function g(a: string): string { return 'its own'; } [g(1), g(300), g('a')].join(';');")).toBe('1;300;its own');
});

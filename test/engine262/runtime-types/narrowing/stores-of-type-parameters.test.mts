import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: a store tells what its place holds, in generic code as
 * well. A value of a type parameter is kept by the member of a union that is
 * the parameter, and one of a collection by the member that is its type.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;

test('a value of a type parameter', () => {
  expect(evaluated('function or<T: type>(x: T | null, d: T): T { if (x === null) x = d; return x; } String([or.<string>(null, "d"), or.<string>("x", "d")]);')).toBe('d,x');
  expect(evaluated('function or<T: type>(x: T | undefined, d: T): T { x ??= d; return x; } String([or.<uint8>(undefined, 5), or.<uint8>(6, 5)]);')).toBe('5,6');
  expect(evaluated('function last<T: type>(xs: [].<T>, d: T): T { let r: T | undefined; for (const x of xs) r = x; if (r === undefined) r = d; return r; } String([last([1, 2], 0), last.<uint8>([], 7)]);')).toBe('2,7');
  expect(evaluated('function f<T: type, U: type>(x: T | U | null, d: T): T { x = d; return x; } f.<string, uint8>(1, "a");')).toBe('a');
});

test('what a member of a generic class is set to', () => {
  const Lazy = 'class Lazy<T: type> { make: () => T; v: T | null = null; constructor(make: () => T) { this.make = make; } get(): T { if (this.v === null) this.v = this.make(); return this.v; } } ';
  expect(evaluated(`${Lazy} let made = 0; const l = new Lazy(() => { made += 1; return "abc"; }); String([l.get(), l.get(), made]);`)).toBe('abc,abc,1');
});

test('a type over the parameter, and a collection', () => {
  expect(evaluated('function f<T: type>(x: [].<T> | null, d: [].<T>): [].<T> { x = d; return x; } String(f.<string>(null, ["a"]));')).toBe('a');
  expect(evaluated('function f<T: type>(x: Map.<string, T> | null, d: Map.<string, T>): Map.<string, T> { x = d; return x; } String(f.<uint8>(null, new Map([["a", 1]])).get("a"));')).toBe('1');
  expect(evaluated('function make(): Map.<string, uint8> { return new Map([["a", 1]]); } let cache: Map.<string, uint8> | null = null; function get(): Map.<string, uint8> { if (cache === null) cache = make(); return cache; } String(get().get("a"));')).toBe('1');
});

test('the member that the value is not stays out of reach', () => {
  expect(rule('function f<T: type, U: type>(x: T | U, d: U): T { x = d; return x; }')).toBe('rt-assignability');
  expect(rule('function f<T: type>(x: T | null): T { x = null; return x; }')).toBe('rt-assignability');
  // What T is decides which of the two holds a Number, so the store says nothing.
  expect(rule('function f<T: type>(x: T | uint8): uint8 { x = 5; return x; }')).toBe('rt-assignability');
});

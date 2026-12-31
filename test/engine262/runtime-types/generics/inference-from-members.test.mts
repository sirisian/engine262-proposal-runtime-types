import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-computed-constraints: a type parameter in a member of a formal is matched
 * with the member that the argument's type has, whatever kind of type it is.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;
/** What a call binds T to where the formal and the argument are declared as given. */
const binds = (declarations: string, formal: string, argument: string, expected: string) => {
  const f = `${declarations} function f<T: type>(x: ${formal}): T { throw 1; }`;
  expect(evaluated(`${f} function h(x: ${argument}): any { const r: [].<${expected}> = [f(x)]; return r; } 'ok';`), `${formal} from ${argument}`).toBe('ok');
  expect(rule(`${f} function h(x: ${argument}): any { const r: [].<boolean> = [f(x)]; }`), `${formal} from ${argument}`).toBe('rt-assignability');
};

test('an object type is matched with the members of a class or an interface', () => {
  binds('class Box<U: type> { v: U; constructor(v: U) { this.v = v; } }', '{ v: T }', 'Box.<string>', 'string');
  binds('class Box { v: string = "a"; }', '{ v: T }', 'Box', 'string');
  binds('interface Has<U: type> { v: U; }', '{ v: T }', 'Has.<string>', 'string');
  // The class has another number of parameters, and in another order.
  binds('interface Has<U: type> { v: U; } class Pair<A: type, B: type> { a: A; v: B; constructor(a: A, v: B) { this.a = a; this.v = v; } }', 'Has.<T>', 'Pair.<uint8, string>', 'string');
});

test('an interface that the argument does not declare is met by its members', () => {
  const Has = 'interface Has<U: type> { v: U; }';
  binds(Has, 'Has.<T>', '{ v: string }', 'string');
  binds(`${Has} class C { v: string = "a"; }`, 'Has.<T>', 'C', 'string');
  binds('interface Get<U: type> { get(): U; } class Box<U: type> { v: U; constructor(v: U) { this.v = v; } get(): U { return this.v; } }', 'Get.<T>', 'Box.<string>', 'string');
  binds('interface Fn<U: type> { (x: U): U; }', 'Fn.<T>', '(x: string) => string', 'string');
  binds('interface A<U: type> { a: U; } interface B<U: type> { b: U; }', 'A.<any> & B.<T>', '{ a: uint8, b: string }', 'string');
  expect(evaluated(`${Has} function f<T: type>(x: Has.<T>): string { return String(T); } f({ v: 'a' });`)).toBe('string');
  // One that is met at each step by itself ends.
  expect(evaluated('interface Chain<U: type> { v: U; next(): Chain.<U> | null; } class C implements Chain.<uint8> { v: uint8 = 1; next(): C | null { return null; } } function f<T: type>(x: Chain.<T>): string { return String(T); } f(new C());')).toBe('uint.<8>');
});

test('an index signature is matched with one, and with the properties that it covers', () => {
  binds('', '{ [k: string]: T }', '{ [k: string]: string }', 'string');
  binds('', '{ [k: string]: T }', '{ a: string, b: string }', 'string');
  binds('', '{ n: uint8, [k: string]: T }', '{ n: uint8, a: string }', 'string');
  binds('interface Dict<U: type> { [k: string]: U; }', 'Dict.<T>', '{ [k: string]: string }', 'string');
  expect(evaluated('function f<T: type>(x: { [k: string]: T }): string { return String(T); } f({ a: 1, b: "b" });')).toBe('number | string');
});

test('the element of an iterable is what it iterates', () => {
  binds('', 'Iterable.<T>', 'Map.<string, uint8>', '[string, uint8]');
  binds('class S extends Set.<string> {}', 'Iterable.<T>', 'S', 'string');
  binds('class Pairs<K: type, V: type> implements Iterable.<[K, V]> { [Symbol.iterator](): Iterator.<[K, V]> { throw 1; } }', 'Iterable.<T>', 'Pairs.<string, uint8>', '[string, uint8]');
  expect(evaluated('function first<T: type>(x: Iterable.<T>): T { for (const v of x) return v; throw 1; } function h(m: Map.<string, uint8>): any { return first(m); } String(h(new Map([["a", 1]])));')).toBe('a,1');
  expect(evaluated('function toMap<K: type, V: type>(x: Iterable.<[K, V]>): Map.<K, V> { return new Map(x); } function h(m: Map.<string, uint8>): any { const c: Map.<string, uint8> = toMap(m); return c.size; } String(h(new Map([["a", 1]])));')).toBe('1');
  expect(rule('function h(m: Map.<string, uint8>): any { const a: [].<string> = Array.from(m); }')).toBe('rt-assignability');
  // A Map that is made without type arguments holds anything, in pairs.
  expect(evaluated('function first<T: type>(x: Iterable.<T>): T { for (const v of x) return v; throw 1; } const m = new Map([["a", 1]]); String([first(m), first(new Set([5]))]);')).toBe('a,1,5');
});

test('an instance of a generic class is of an object type that its members fit', () => {
  const Box = 'class Box<T: type> { v: T; constructor(v: T) { this.v = v; } }';
  expect(evaluated(`${Box} function f(x: { v: string }): string { return x.v; } f(new Box.<string>('a'));`)).toBe('a');
  expect(rule(`${Box} function f(x: { v: string }): string { return x.v; } f(new Box.<uint8>(1));`)).toBe('rt-assignability');
  expect(evaluated(`${Box} String(Reflect.isAssignable(type Box.<uint8>, type { v: uint8 }));`)).toBe('true');
});

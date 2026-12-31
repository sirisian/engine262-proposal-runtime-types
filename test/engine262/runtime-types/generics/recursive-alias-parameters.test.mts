import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-type-alias-declarations: a member of a generic alias that applies it to
 * the same arguments is of the type being formed, also where they are type
 * parameters.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;
const List = 'type List<T: type> = { v: T, next: List.<T> | null }; ';

test('a function over a recursive alias is checked', () => {
  const last = `${List} function last<T: type>(l: List.<T>): T { while (l.next !== null) l = l.next; return l.v; } `;
  expect(evaluated(`${last} const l: List.<string> = { v: 'a', next: { v: 'b', next: null } }; last(l);`)).toBe('b');
  expect(evaluated(`${last} last({ v: 'a', next: { v: 'b', next: null } });`)).toBe('b');
  expect(rule(`${last} function h(l: List.<string>): any { const n: boolean = last(l); }`)).toBe('rt-assignability');
  expect(rule(`${last} last(5);`)).toBe('rt-assignability');
  expect(rule(`${last} function h(l: List.<string>): any { last.<boolean>(l); }`)).toBe('rt-assignability');
  expect(rule(`${List} function f<T: type>(l: List.<T>): T { return l.next; }`)).toBe('rt-assignability');
});

test('so are the members of a class, two aliases that name each other and a union', () => {
  expect(rule(`${List} class C<T: type> { l: List.<T> | null = null; } function h(c: C.<string>): any { const n: boolean = c.l; }`)).toBe('rt-assignability');
  expect(rule('type A<T: type> = { b: B.<T> | null, v: T }; type B<T: type> = { a: A.<T> | null, w: T }; function f<T: type>(x: B.<T>): T { return x.w; } function h(b: B.<string>): any { const n: boolean = f(b); }')).toBe('rt-assignability');
  expect(evaluated('type A<T: type> = { b: B.<T> | null, v: T }; type B<T: type> = { a: A.<T> | null, w: T }; function f<T: type>(x: B.<T>): T { return x.a !== null && x.a.b !== null ? x.a.b.w : x.w; } f({ w: "a", a: { v: "b", b: { w: "c", a: null } } });')).toBe('c');
  expect(evaluated('type List<T: type> = null | { v: T, next: List.<T> }; function length<T: type>(l: List.<T>): uint32 { let n: uint32 = 0; while (l !== null) { n += 1; l = l.next; } return n; } const l: List.<string> = { v: "a", next: { v: "b", next: null } }; String(length(l));')).toBe('2');
});

test('one that no member is reached through denotes no type', () => {
  for (const type of ['X.<T>', 'null | X.<T>', 'T | Y.<T>']) {
    expect(rule(`type X<T: type> = ${type}; type Y<T: type> = null | X.<T>; function f<T: type>(x: X.<T>): any { return 1; }`), type).toBe('rt-unproductive-type');
  }
  expect(rule('type L<T: type> = { v: T, next: L.<T> }; function f<T: type>(x: L.<T>): any { return 1; }')).toBe('rt-layout');
});

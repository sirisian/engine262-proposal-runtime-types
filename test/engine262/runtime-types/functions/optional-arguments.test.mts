import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/** #sec-bindarguments: an optional parameter reads undefined as an argument that was left out, so a value that may be undefined fits it. */
const sizes = 'const sizes: Map.<string, uint8> = new Map(); sizes.set("a", 7); ';

test.each([
  ['a function', 'function show(n?: uint8): string { return String(n); }', 'show(X)'],
  ['a function with a default', 'function show(n: uint8 = 1): string { return String(n); }', 'show(X)'],
  ['a constant with a function type', 'const show: (n?: uint8) => string = (n) => String(n);', 'show(X)'],
  ['a method', 'class C { show(n?: uint8): string { return String(n); } }', 'new C().show(X)'],
  ['a constructor', 'class C { text: string; constructor(n?: uint8) { this.text = String(n); } }', 'new C(X).text'],
  ['an overloaded function', "function show(n?: uint8): string { return String(n); } function show(s: string): string { return 'text'; }", 'show(X)'],
  ['a middle parameter', 'function show(a: string, n?: uint8, more?: string): string { return String(n); }', "show('', X, 'more')"],
])('%s takes a value that may be undefined', (name, declaration, call) => {
  expect(evaluated(`${sizes}${declaration} ${call.replace('X', "sizes.get('a')")};`)).toBe('7');
  expect(evaluated(`${sizes}${declaration} ${call.replace('X', "sizes.get('b')")};`)).toBe(name.endsWith('default') ? '1' : 'undefined');
  expectStaticTypeError(`const names: Map.<string, boolean> = new Map(); ${declaration} ${call.replace('X', "names.get('a')")};`);
});

test('a function passes its own optional parameter on', () => {
  expect(evaluated('function inner(n?: uint8): string { return String(n); } function outer(n?: uint8): string { return inner(n); } outer() + outer(3);')).toBe('undefined3');
});

test('a required parameter does not take it, and null is no omission', () => {
  expectStaticTypeError(`${sizes}function show(n: uint8): string { return String(n); } show(sizes.get('a'));`);
  expectStaticTypeError(`${sizes}function show(n?: uint8): string { return String(n); } show(sizes.get('a') ?? null);`);
});

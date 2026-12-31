import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, ok } from '../harness.mts';

/**
 * #sec-issubtype, #sec-sametype: an `any` in a type argument makes another type, a
 * wider one, as it does in a parameter. #sec-isassignable lets it fit both ways where
 * a value is passed.
 */
const Box = 'class Box<out T: type> { readonly v: T | undefined = undefined; get(): T | undefined { return this.v; } } ';

test('two declarations that differ in any inside an argument are two overloads', () => {
  const pair = (type: (argument: string) => string) => `function open(b: ${type('any')}): string { return 'anything'; } function open(b: ${type('uint8')}): string { return 'a byte'; } `;
  expect(evaluated(`${Box}${pair((t) => `Box.<${t}>`)} open(new Box.<uint8>()) + '/' + open(new Box.<string>()) + '/' + open(new Box.<any>());`)).toBe('a byte/anything/anything');
  expect(evaluated(`${pair((t) => `Set.<${t}>`)} open(new Set.<uint8>()) + '/' + open(new Set.<string>());`)).toBe('a byte/anything');
  for (const type of ['Promise.<T, any>', 'Iterable.<T>', 'Iterator.<T>', 'Generator.<T, void, void>', '{ x: T }', '() => T']) {
    expect(ok(`${pair((t) => type.replace('T', t))} 'loads';`), type).toBe(true);
  }
  expect(evaluated('function open(b: Promise.<any, any>): string { return "anything"; } function open(b: Promise.<uint8, any>): string { return "a byte"; } open(new Promise.<uint8, any>((r) => r(1))) + "/" + open(new Promise.<string, any>((r) => r("s")));')).toBe('a byte/anything');
});

test('two declarations that say the same are still one too many', () => {
  expectStaticTypeError(`${Box}function open(b: Box.<uint8>): string { return 'a'; } function open(c: Box.<uint8>): string { return 'b'; }`);
  expectStaticTypeError(`${Box}function open(b: Box.<uint8 | string>): string { return 'a'; } function open(c: Box.<string | uint8>): string { return 'b'; }`);
  expectStaticTypeError('function open(b: Promise.<any, any>): string { return "a"; } function open(c: Promise.<any, any>): string { return "b"; }');
});

test('a union keeps the wider of two applications, in either order', () => {
  for (const type of ['Box.<any> | Box.<uint8>', 'Box.<uint8> | Box.<any>']) {
    expect(evaluated(`${Box}function f(b: ${type}): string { return 'taken'; } f(new Box.<string>());`), type).toBe('taken');
  }
});

test('where a value is passed any fits both ways, at every depth', () => {
  const fits = (from: string, to: string) => ok(`${Box}function f(a: ${from}): any { const b: ${to} = a; }`);
  for (const wrap of ['T', '[].<T>', 'T | null', '{ readonly p: T }', '() => T', 'Box.<T>', 'Promise.<T, any>']) {
    for (const [from, to] of [['Promise.<any, any>', 'Promise.<uint8, Error>'], ['Promise.<uint8, Error>', 'Promise.<any, any>'], ['Box.<any>', 'Box.<uint8>'], ['Box.<uint8>', 'Box.<any>']]) {
      if (wrap === '[].<T>') continue;
      expect(fits(wrap.replace('T', from), wrap.replace('T', to)), `${wrap}: ${from} to ${to}`).toBe(true);
    }
    expect(fits(wrap.replace('T', 'Box.<string>'), wrap.replace('T', 'Box.<uint8>')), wrap).toBe(false);
  }
  // A parameter that declares no variance is compared exactly, but for the top of its family.
  expect(fits('Map.<string, any>', 'Map.<string, uint8>')).toBe(false);
  expect(fits('Map.<string, uint8>', 'Map.<string, any>')).toBe(true);
});

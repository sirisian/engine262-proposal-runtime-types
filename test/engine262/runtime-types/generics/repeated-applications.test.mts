import { describe, expect, test } from 'vitest';
import { observeScript } from '../harness.mts';

/**
 * #sec-type-references: an application of a declaration to its arguments is one
 * type wherever it is written. Each of the declarations here names the one
 * before it twice, so that checking every mention for itself would double the
 * work with each of them.
 */

const accepted = (source: string): void => {
  expect(observeScript(source).completion.Type).toBe('normal');
};
const chain = (length: number, declaration: (name: string, inner: string) => string): string => Array.from({ length }, (_, i) => declaration(`L${i + 1}`, `L${i}`)).join(' ');

describe('a declaration that names the one before it twice', () => {
  test.each([
    ['a class over a type', 'class L0<T: type> { v: T | null = null; }', chain(24, (name, inner) => `class ${name}<T: type> { a: ${inner}.<T> | null = null; b: ${inner}.<T> | null = null; }`), 'L24.<string>'],
    ['a class over a value', 'class L0<N: uint8> where N > 9 {}', chain(24, (name, inner) => `class ${name}<N: uint8> { a: ${inner}.<N> | null = null; b: ${inner}.<N> | null = null; }`), 'L24.<10>'],
    ['an interface', 'interface L0<T: type> { v: T; }', chain(24, (name, inner) => `interface ${name}<T: type> { a: ${inner}.<T> | null; b: ${inner}.<T> | null; }`), 'L24.<string>'],
    ['an alias', 'type L0 = { v: string };', chain(13, (name, inner) => `type ${name} = { a: ${inner} | null, b: ${inner} | null };`), 'L13'],
    ['a generic alias', 'type L0<T: type> = { v: T };', chain(9, (name, inner) => `type ${name}<T: type> = { a: ${inner}.<T> | null, b: ${inner}.<T> | null };`), 'L9.<string>'],
  ])('%s', (_, first, rest, type) => {
    accepted(`${first} ${rest} let l: ${type} | null = null;`);
  }, 20000);
});

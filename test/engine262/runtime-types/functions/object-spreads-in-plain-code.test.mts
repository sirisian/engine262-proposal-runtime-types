import { describe, expect, test } from 'vitest';
import { evaluated, expectThrownKind } from '../harness.mts';

/**
 * An object without an iterator supplies arguments by name to a call that
 * checked code makes or receives. Any other call keeps the TypeError of
 * ECMA-262 (#sec-named-arguments, #sec-checked-code).
 */

const typed = 'function area(w: uint32, h: uint32) { return w * h; }';
const plain = 'function area(w, h) { return w * h; }';
const size = '{ h: 2, w: 3 }';

describe('a plain call of plain code keeps the argument lists of ECMA-262', () => {
  test.each([
    [`${plain} area(...${size});`],
    [`${plain} const size = ${size}; area(...size);`],
    [`${plain} area?.(...${size});`],
    [`class Rect { constructor(w, h) { this.area = w * h; } } new Rect(...${size});`],
    [`class Rect { constructor(w, h) { this.area = w * h; } } class Box extends Rect { constructor(o) { super(...o); } } new Box(${size});`],
    ['class Rect { } new Rect(...{});'],
    ['const o = { m(a) { return a; } }; o.m(...{ a: 1 });'],
    ['((a) => a)(...{ a: 1 });'],
    ['Math.max(...{});'],
    ['new Date(...{});'],
    ['[].push(...{});'],
    ['function f() { return arguments.length; } f(0, ...{ [Symbol.iterator]: null });'],
    // The Script has no syntax of the proposal; a class with types stands beside it.
    ['class Point { x: uint8 = 1; } Math.max(...new Point());'],
  ])('%s', (src) => {
    expectThrownKind(src, 'TypeError');
  });

  test('the iterator is looked up once, and nothing after it is evaluated', () => {
    expect(evaluated(`let log = '';
      const o = { get [Symbol.iterator]() { log += 'i'; return undefined; }, get a() { log += 'a'; return 1; } };
      try { Math.max(...o, (log += 'x')); } catch (e) { log += ' ' + e.name; } log;`)).toBe('i TypeError');
  });

  test('an iterable spreads as before', () => {
    expect(evaluated(`${plain} area(...[3, 2]) + area(...new Set([4, 5]));`)).toBe('26');
  });

  test('eval and a dynamic function classify their own source', () => {
    expectThrownKind(`globalThis.area = function (w, h) { return w * h; }; (0, eval)("area(...${size})");`, 'TypeError');
    expectThrownKind('let q: uint8 = 1; (0, eval)("Math.max(...{})");', 'TypeError');
    expect(evaluated(`let q: uint8 = 1; ${plain} eval("area(...${size})");`)).toBe('6');
  });
});

describe('typed code on either side binds the names', () => {
  test.each([
    // The called function or class is checked code.
    [`${typed} area(...${size});`, '6'],
    [`${typed} const size = ${size}; area?.(...size);`, '6'],
    [`class Rect { area: any; constructor(w, h) { this.area = w * h; } } new Rect(...${size}).area;`, '6'],
    [`class Rect { area: any; constructor(w, h) { this.area = w * h; } }
      class Box extends Rect { constructor(o) { super(...o); } } new Box(${size}).area;`, '6'],
    ['const o = { m(a: any, b) { return a - b; } }; o.m(...{ b: 1, a: 3 });', '2'],
    ["function f(a: uint8) { return 'n'; } function f(a: string) { return 's'; } f(...{ a: 'x' });", 's'],
    // The call goes through a declared type.
    [`${plain} class Holder { call: (w: number, h: number) => any = area; } const holder = new Holder(); holder.call(...${size});`, '6'],
    // The call is checked code.
    [`${plain} function use(o: any) { return area(...o); } use(${size});`, '6'],
    [`let q: uint8 = 1; ${plain} area(...${size});`, '6'],
  ])('%s', (src, answer) => {
    expect(evaluated(src)).toBe(answer);
  });
});

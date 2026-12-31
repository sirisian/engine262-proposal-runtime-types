import { describe, expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/**
 * "A generic signature is viable when its type parameters bind"
 * (#sec-overload-resolution), and a candidate binds them as a sole signature
 * does (#sec-computed-constraints).
 */

const beside = "function f(a: string): string { return 'text'; } ";
const box = 'class Box<T: type> { item: T; } ';
const named = 'class Named { n: uint8 = 1; } class Other { o: uint8 = 1; } ';

describe('a generic candidate beside a plain one', () => {
  const cases: readonly (readonly [string, string, string, string])[] = [
    ['the extent of an array', "function f<N: uint32>(a: [N].<uint8>): string { return 'n' + N; }", 'const a: [3].<uint8> = [1, 2, 3];', 'n3'],
    ['an extent and an element', "function f<T: type, N: uint32>(a: [N].<T>): string { return 'n' + N + (uint8 === T); }", 'const a: [3].<uint8> = [1, 2, 3];', 'n3true'],
    ['the argument of a class', "function f<T: type>(a: Box.<T>): string { return 'box ' + (uint8 === T); }", 'const a = new Box.<uint8>();', 'box true'],
    ['a value argument of a class', "class V<N: uint32> { a: [N].<uint8>; } function f<N: uint32>(a: V.<N>): string { return 'v' + N; }", 'const a = new V.<4>();', 'v4'],
    ['the arguments of a Map', "function f<K: type, V: type>(a: Map.<K, V>): string { return 'map ' + (string === K) + (uint8 === V); }", 'const a = new Map.<string, uint8>();', 'map truetrue'],
    ['the class that an argument extends', "class Sub extends Box.<uint8> {} function f<T: type>(a: Box.<T>): string { return 'box ' + (uint8 === T); }", 'const a = new Sub();', 'box true'],
    ['a member of an object type', "function f<T: type>(a: { x: Box.<T> }): string { return 'object ' + (uint8 === T); }", 'const a = { x: new Box.<uint8>() };', 'object true'],
    ['the parameter of a function', "function f<T: type>(a: (x: T) => void): string { return 'function ' + (uint8 === T); }", 'const a = (x: uint8): void => {};', 'function true'],
    ['a bound', "function f<T: type extends Named>(a: [].<T>): string { return 'named'; }", 'const a: [].<Named> = [new Named()];', 'named'],
  ];
  test.each(cases)('%s', (_, generic, argument, answer) => {
    const source = `${box}${named}${generic} ${beside}${argument}`;
    expect(evaluated(`${source} f(a);`)).toBe(answer);
    expect(evaluated(`${source} f('x');`)).toBe('text');
    // Where the argument is not known while checking, its value decides.
    expect(evaluated(`${source} function g(v) { return f(v); } g(a);`)).toBe(answer);
  });

  test('a method and a static method', () => {
    expect(evaluated(`${box}class K { static f<T: type>(a: Box.<T>): string { return 'box'; } static f(a: string): string { return 'text'; } } K.f(new Box.<uint8>()) + K.f('x');`)).toBe('boxtext');
    expect(evaluated(`${box}class K { f<T: type>(a: Box.<T>): string { return 'box'; } f(a: string): string { return 'text'; } } const k = new K(); k.f(new Box.<uint8>()) + k.f('x');`)).toBe('boxtext');
  });

  test('a binding that breaks its bound leaves the candidate out', () => {
    const source = `${named}function f<T: type extends Named>(a: [].<T>): string { return 'named'; } ${beside}`;
    expectStaticTypeError(`${source}const a: [].<Other> = [new Other()]; f(a);`);
    expectThrownKind(`${source}const a: [].<Other> = [new Other()]; function g(v) { return f(v); } g(a);`, 'TypeError');
    expectStaticTypeError(`function f<N: uint8>(a: [N].<uint8>): string { return 'n'; } ${beside}const a: [300].<uint8> = []; f(a);`);
  });

  // #sec-overload-resolution: a type that is written says more than a parameter that binds to it, at any depth.
  test.each([
    ['the argument of a class', "function f<T: type>(a: Box.<T>): string { return 'open'; } function f(a: Box.<uint8>): string { return 'closed'; }", 'new Box.<uint8>()', 'new Box.<string>()'],
    ['the element of an array', "function f<T: type>(a: [].<T>): string { return 'open'; } function f(a: [].<uint8>): string { return 'closed'; }", 'new [].<uint8>()', 'new [].<string>()'],
    ['an extent', "function f<N: uint32>(a: [N].<uint8>): string { return 'open'; } function f(a: [3].<uint8>): string { return 'closed'; }", 'new [3].<uint8>()', 'new [2].<uint8>()'],
    ['one of two arguments', "function f<K: type, V: type>(a: Map.<K, V>): string { return 'open'; } function f<V: type>(a: Map.<string, V>): string { return 'closed'; }", 'new Map.<string, uint8>()', 'new Map.<uint8, uint8>()'],
    ['a member', "function f<T: type>(a: { x: Box.<T> }): string { return 'open'; } function f(a: { x: Box.<uint8> }): string { return 'closed'; }", '{ x: new Box.<uint8>() }', '{ x: new Box.<string>() }'],
  ])('the candidate that writes more is chosen: %s', (_, candidates, closed, open) => {
    expect(evaluated(`${box}${candidates} f(${closed}) + ' ' + f(${open});`)).toBe('closed open');
    expect(evaluated(`${box}${candidates} function g(v) { return f(v); } g(${closed}) + ' ' + g(${open});`)).toBe('closed open');
  });

  test('candidates that each write a part of their own are ambiguous', () => {
    const source = "function f<K: type>(a: Map.<K, uint8>): string { return 'left'; } function f<V: type>(a: Map.<string, V>): string { return 'right'; } ";
    expectStaticTypeError(`${source}f(new Map.<string, uint8>());`);
    expect(evaluated(`${source}f(new Map.<uint8, uint8>()) + f(new Map.<string, string>());`)).toBe('leftright');
  });

  test('the result is that of the candidate at its bindings', () => {
    const source = `${box}function f<T: type>(a: Box.<T>): T { return a.item; } function f(a: string): string { return a; } `;
    expect(evaluated(`${source}const n: uint8 = f(new Box.<uint8>()); String(n);`)).toBe('0');
    expectStaticTypeError(`${source}const n: string = f(new Box.<uint8>());`);
  });
});

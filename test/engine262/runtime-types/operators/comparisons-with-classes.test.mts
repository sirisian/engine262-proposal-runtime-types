import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrown } from '../harness.mts';

/** #sec-narrowfrom: a class is a value of its own. An instance of it, or of another class, is never equal to it. */
const pets = 'class Cat { n: uint8 = 1; } class Dog { n: uint8 = 2; } ';

test.each([
  ['x: Cat', 'x === Cat'], ['x: Cat', 'Cat !== x'], ['x: Cat | Dog', 'x === Dog'], ['x: Cat | null', 'x === Cat'], ['x: uint8', 'x === uint8'], ['x: string', 'x === string'],
  ['x: Cat', 'x === uint8'], ['x: Cat, t: type', 'x === t'], ['x: [].<uint8>', 'x === Cat'], ['x: Failure', 'x === Failure'],
])('for `%s`, `%s` has one answer', (parameters, comparison) => {
  expectStaticTypeError(`{ ${pets} class Failure extends Error { } function f(${parameters}): boolean { return ${comparison}; } }`);
});

test('a label that is a class matches no instance, except over a sealed class', () => {
  expectThrown(`{ ${pets} function f(x: Cat | Dog): string { switch (x) { case Cat: return 'cat'; case Dog: return 'dog'; } return ''; } }`, 'a value of type "Cat | Dog" is never "Cat" itself, so this case can never succeed');
  expectStaticTypeError('function f(x: uint8 | string): string { switch (x) { case uint8: return "a number"; } return ""; }');
  expectStaticTypeError(`{ ${pets} function f(x: Cat, y: Dog): boolean { switch (x) { case y: return true; } return false; } }`);
  expect(evaluated(`{ ${pets} function f(x: Cat | Dog): string { return match (x) { when Cat: 'cat'; when Dog: 'dog'; }; } f(new Dog()); }`)).toBe('dog');
});

test.each([
  ['a value of unknown type', 'x: any', 'Cat', 'Cat'],
  ['a value of `type`', 'x: type', 'Cat', 'Cat'],
  ['an interface that a class satisfies by its static members', 'x: Counted', 'Cat', 'Counter'],
  ['a class that extends `Function`', 'x: Fn', 'Fn', 'Object.setPrototypeOf(Fn, Fn.prototype)'],
])('%s may be a class', (_name, parameter, name, value) => {
  const setup = `${pets} interface Counted { n: uint8 } class Counter { static n: uint8 = 1; } class Fn extends Function { } `;
  expect(evaluated(`{ ${setup} function f(${parameter}): boolean { return x === ${name === 'Cat' && value === 'Counter' ? 'Counter' : name}; } String(f(${value})); }`)).toBe('true');
});

test('a constant that holds `undefined` is no type', () => {
  expect(evaluated('const none = undefined; function f(x: string | undefined): boolean { return x === none; } String(f(undefined));')).toBe('true');
  expectThrown('const none = undefined; let x := none;', 'has no static type');
});

test.each([
  ['x: Cat', 'x.constructor === Cat', 'new Cat()'],
  ['x: Cat', 'Object.getPrototypeOf(x) === Cat.prototype', 'new Cat()'],
  ['x: any', 'Reflect.typeOf(x) === Cat', 'new Cat()'],
  ['x: Cat | type', 'x === Cat', 'Cat'],
  ['x: object', 'x === Cat', 'Cat'],
])('for `%s`, `%s` asks something that can be so', (parameter, comparison, value) => {
  expect(evaluated(`{ ${pets} function f(${parameter}): boolean { return ${comparison}; } String(f(${value})); }`)).toBe('true');
});

test('`new.target` and `this.constructor` are compared with the class', () => {
  expect(evaluated("{ class Shape { n: uint8 = 1; constructor() { if (new.target === Shape) { throw new TypeError('abstract'); } } name(): string { return this.constructor === Square ? 'square' : 'other'; } } class Square extends Shape { } new Square().name(); }")).toBe('square');
});

test('a type parameter can stand for a value, which is no type', () => {
  expect(evaluated('function f<N: uint8>(x: uint8): boolean { const K = N; return x === K && x === N; } String(f.<4>(4));')).toBe('true');
  expect(evaluated('class B { m<const N: uint8>(x: any): any { return N === (4 := uint8); } } const b: any = new B(); String(b.m.<4>(0));')).toBe('true');
  expect(evaluated("function f<T: type>(): string { let t := T; return t === uint8 ? 'a byte' : 'something else'; } f.<uint8>() + ', ' + f.<string>();")).toBe('a byte, something else');
  expect(evaluated('function f<N: uint8>(): any { let n := N; return n; } String(f.<4>() === (4 := uint8));')).toBe('true');
});

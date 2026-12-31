import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/**
 * #sec-layout-properties: a class that uses the proposal, or extends one that
 * does, answers for its type. A plain class is left as it was, and a static
 * member that the program declares keeps its name, except over a layout.
 */
const names = ['family', 'hasLayout', 'isPlainData', 'byteLength', 'bitLength', 'alignment'];

test.each(names)('a plain class keeps a static member named %s', (name) => {
  expect(evaluated(`class Cat { static ${name} = 'own'; } Cat.${name};`)).toBe('own');
  expect(evaluated(`class Cat { static ${name}() { return 'own'; } } Cat.${name}();`)).toBe('own');
  expect(evaluated(`class Cat { static get ${name}() { return 'own'; } } Cat.${name};`)).toBe('own');
  expect(evaluated(`class Cat { static { this.${name} = 'own'; } } Cat.${name};`)).toBe('own');
  expect(evaluated(`class Cat { } Cat.${name} = 'own'; Cat.${name};`)).toBe('own');
  expect(evaluated(`class Cat { static ${name} = 'own'; } class Lion extends Cat { } Lion.${name};`)).toBe('own');
  expect(evaluated(`const Cat = class { static ${name} = 'own'; }; Cat.${name};`)).toBe('own');
});

test('a plain class shows no name that it did not declare', () => {
  expect(evaluated('class Cat { static sound = "meow"; } Object.getOwnPropertyNames(Cat).sort().join();')).toBe('length,name,prototype,sound');
  expect(evaluated(`class Cat { } String([${names.map((name) => `'${name}'`)}].some((name) => name in Cat));`)).toBe('false');
  expect(evaluated('class Cat { static sound = "meow"; } const copy = {}; for (const key of Object.getOwnPropertyNames(Cat)) { copy[key] = Cat[key]; } copy.sound;')).toBe('meow');
});

test('a class that uses the proposal answers for its type', () => {
  expect(evaluated('value class Vec2 { x: float32 = 0; y: float32 = 0; } [Vec2.family, Vec2.hasLayout, Vec2.isPlainData, String(Vec2.byteLength), String(Vec2.alignment)].join();')).toBe('class,true,true,8,4');
  expect(evaluated('class Counter { count: uint32 = 0; } [Counter.family, Counter.hasLayout].join();')).toBe('class,false');
  expectThrownKind('class Counter { count: uint32 = 0; } Counter.byteLength;', 'TypeError');
  // One that extends such a class does not answer for its base.
  expect(evaluated('value class Vec2 { x: float32 = 0; } value class Named extends Vec2 { name: string = ""; } [Vec2.hasLayout, Named.hasLayout].join();')).toBe('true,false');
  // So does each application of a generic class.
  expect(evaluated('value class Pair<T: type> { a: T; b: T; } const P = Pair.<uint8>; [P.family, P.hasLayout, String(P.byteLength)].join();')).toBe('class,true,2');
  expect(evaluated('class Box<T: type> { v: T; constructor(v: T) { this.v = v; } } const B = Box.<uint8>; [B.family, B.hasLayout].join();')).toBe('class,false');
});

test.each(['family', 'hasLayout', 'isPlainData'])('and its own static member named %s wins', (name) => {
  expect(evaluated(`class Cat { legs: uint8 = 4; static ${name}: string = 'own'; } Cat.${name};`)).toBe('own');
  expect(evaluated(`class Cat { legs: uint8 = 4; static ${name}(): string { return 'own'; } } Cat.${name}();`)).toBe('own');
  expect(evaluated(`class Cat { legs: uint8 = 4; static { this.${name} = 'own'; } } Cat.${name};`)).toBe('own');
  // So does one that it inherits.
  expect(evaluated(`class Cat { static ${name} = 'own'; } class Lion extends Cat { mane: uint8 = 1; } Lion.${name};`)).toBe('own');
  expect(evaluated(`class Cat { legs: uint8 = 4; static ${name}: string = 'own'; } class Lion extends Cat { mane: uint8 = 1; } Lion.${name};`)).toBe('own');
  expect(evaluated(`function Cat() { } Cat.${name} = 'own'; class Lion extends Cat { mane: uint8 = 1; } Lion.${name};`)).toBe('own');
});

test('a layout cannot be replaced', () => {
  expectThrownKind('value class Vec2 { x: float32 = 0; static byteLength = 1; }', 'TypeError');
  expectStaticTypeError('value class Vec2 { x: float32 = 0; } function f(): void { Vec2.byteLength = 1; }');
});

test('a value typed `type` answers for its type, whatever static members the class has', () => {
  const Cat = "class Cat { static family = 'felidae'; static hasLayout = 'own'; } ";
  expect(evaluated(`${Cat}function describe(T: type): string { return T.family + String(T.hasLayout) + String(T.isPlainData); } describe(Cat);`)).toBe('classfalsefalse');
  expect(evaluated(`${Cat}function describe<T: type>(v: T): string { return T.family; } describe(new Cat());`)).toBe('class');
  expect(evaluated(`${Cat}[Cat.family, Reflect.typeOf(new Cat()).family, String(Reflect.typeOf(new Cat()).hasLayout)].join();`)).toBe('felidae,class,false');
  expect(evaluatedSequence([Cat, 'String(Reflect.typeOf(new Cat()).hasLayout);'])).toBe('false');
  // A store is still to the class.
  expect(evaluated('class Cat { } function name(T: any): void { T.family = "x"; } name(Cat); Cat.family;')).toBe('x');
});

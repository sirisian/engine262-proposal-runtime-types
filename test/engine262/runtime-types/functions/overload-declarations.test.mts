import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, ok } from '../harness.mts';

test.each([
  'function f(x: uint8) { return x; } function f(x: uint8) { return "s"; }',
  'function f(x: uint8): void {} function f(x: uint8, y: string = "s"): void {}',
  'function f(x: uint8): void {} function f(x: uint8, y?: string): void {}',
  'class C { m(x: uint8): void {} m(x: uint8): void {} }',
  'class C { static m(x: uint8): void {} static m(x: uint8): void {} }',
  'class C { m<T: type>(x: T): T { return x; } m<U: type>(x: U): U { return x; } }',
  'class C { m(x: uint8): void {} m(x: uint8, y: string = "s"): void {} }',
  'const c = { m(x: uint8): void {}, m(x: uint8): void {} };',
  'const c = { m<T: type>(x: T): T { return x; }, m<U: type>(x: U): U { return x; } };',
  'const c = { *m(x: uint8): uint8 { yield x; }, *m(x: uint8): uint8 { yield x; } };',
  'const c = { async m(x: uint8): Promise.<uint8> { return x; }, async m(x: uint8): Promise.<uint8> { return x; } };',
])('overlapping declared signatures reject without a call: %s', (source) => {
  expectStaticTypeError(source);
  expectStaticTypeError(`function unused() { ${source} }`);
});

test('declared returns, constraints, and legacy overrides remain distinct', () => {
  expect(evaluated('class C { m(x: uint8): uint8 { return x; } m(x: uint8): string { return "s"; } } const n: uint8 = new C().m(1); String(n);')).toBe('1');
  expect(ok('class C { m<T: type extends string>(x: T): T { return x; } m<U: type extends uint8>(x: U): U { return x; } }')).toBe(true);
  expect(evaluated('class C { m() { return 1; } m() { return 2; } } String(new C().m());')).toBe('2');
  expect(evaluated('const c = { m() { return 1; }, m() { return 2; } }; String(c.m());')).toBe('2');
  expect(ok('class B { m(x: uint8): uint8 { return x; } } class C extends B { m(x: uint8): uint8 { return x; } }')).toBe(true);
});

test.each([false, true])('fixed positions break a rest tie independently of declaration order: %s', (reverse) => {
  const fixed = 'function f(x: float32, ...tail: [].<float32>): string { return "fixed"; }';
  const rest = 'function f(...xs: [].<float32>): string { return "rest"; }';
  const declarations = reverse ? rest + fixed : fixed + rest;
  expect(evaluated(`${declarations} let x: float32 = 1; f(x, x);`)).toBe('fixed');
});

test('literal ranking precedes fixed-position specificity', () => {
  expect(evaluated('function f(x: uint8): string { return "fixed"; } function f(...xs: [].<float32>): string { return "rest"; } f(1);')).toBe('rest');
});

const hierarchy = 'class Animal {} class Dog extends Animal {} class Cat extends Animal {} ';
const broad = 'function pick(x: Animal): string { return "animal"; } ';
const narrow = 'function pick(x: Dog): number { return 7; } ';

test.each([broad + narrow, narrow + broad,
  'class C { pick(x: Animal): string { return "a"; } pick(x: Dog): number { return 7; } }',
  'const c = { pick(x: Animal): string { return "a"; }, pick(x: Dog): number { return 7; } };',
])('incompatible declared results reject a nominal refinement before the call: %s', (group) => {
  expectStaticTypeError(hierarchy + group);
});

test('nominal refinement preserves covariant, return-only and disjoint signatures', () => {
  expect(evaluated(hierarchy + 'function pick(x: Animal): Animal { return x; } function pick(x: Dog): Dog { return x; } '
    + 'String(pick(new Dog()) instanceof Dog);')).toBe('true');
  expect(evaluated(hierarchy + narrow + 'function pick(x: Dog): string { return "dog"; } const s: string = pick(new Dog()); s;')).toBe('dog');
  expect(evaluated(hierarchy + narrow + 'function pick(x: Cat): string { return "cat"; } String(pick(new Dog()));')).toBe('7');
});

test('a nominal argument can select a narrower result through optional and rest positions', () => {
  for (const [wide, narrow] of [
    ['x: Animal, y?: string', 'x: Dog, y: string'],
    ['...a: [].<string>, x: Animal, ...b: [].<boolean>', '...a: [].<string>, x: Dog, ...b: [].<boolean>'],
    ['...a: [].<Animal>', '...a: [].<Dog>'],
    ['x: Animal, ...a: [].<string>', 'x: Dog, ...a: [].<boolean>'],
  ]) {
    const a = 'function pick(' + wide + '): string {return "a";} ';
    const b = 'function pick(' + narrow + '): number {return 7;} ';
    expectStaticTypeError(hierarchy + a + b);
    expectStaticTypeError(hierarchy + b + a);
  }
  expect(evaluated(hierarchy + 'function pick(x: Animal, ...t: [].<string>): Animal {return x;} '
    + 'function pick(x: Dog, ...t: [].<string>): Dog {return x;} const x: Animal = new Dog(); String(pick(x, "s") instanceof Dog);')).toBe('true');
});

import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/** #sec-incomplete-nominal-ancestry: a superclass that is not known proves nothing, so a test between two classes on either side of it can go either way. */
const shapes: readonly (readonly [string, string])[] = [
  ['a mixin', 'const Named = (Base) => class extends Base { }; class Shape { x: uint8 = 1; } class Circle extends Named(Shape) { r: uint8 = 2; }'],
  ['two mixins', 'const A = (Base) => class extends Base { }; const B = (Base) => class extends Base { }; class Shape { x: uint8 = 1; } class Circle extends A(B(Shape)) { r: uint8 = 2; }'],
  ['a subclass of a mixin', 'const Named = (Base) => class extends Base { }; class Shape { x: uint8 = 1; } class Round extends Named(Shape) { } class Circle extends Round { r: uint8 = 2; }'],
  ['a base picked by a condition', 'class Shape { x: uint8 = 1; } class Flat { } const pick: any = true; class Circle extends (pick ? Shape : Flat) { r: uint8 = 2; }'],
  ['a base from an array', 'class Shape { x: uint8 = 1; } const bases = [Shape]; class Circle extends bases[0] { r: uint8 = 2; }'],
  ['a base from a call', 'class Shape { x: uint8 = 1; } function base(): any { return Shape; } class Circle extends base() { r: uint8 = 2; }'],
  ['a call between the two classes', 'class Shape { x: uint8 = 1; } function setup() { } setup(); class Circle extends Shape { r: uint8 = 2; }'],
  ['class expressions', 'const Named = (Base) => class extends Base { }; const Shape = class { x: uint8 = 1; }; const Circle = class extends Named(Shape) { r: uint8 = 2; };'],
];

const tests: readonly (readonly [string, (subject: string, type: string, yes: string, no: string) => string])[] = [
  ['is', (subject, type, yes, no) => `if (${subject} is ${type}) { return ${yes}; } return ${no};`],
  ['a negated is', (subject, type, yes, no) => `if (!(${subject} is ${type})) { return ${no}; } return ${yes};`],
  ['instanceof', (subject, type, yes, no) => `return ${subject} instanceof ${type} ? ${yes} : ${no};`],
  ['match', (subject, type, yes, no) => `return match (${subject}) { when ${type}: ${yes}; default: ${no}; };`],
  ['switch', (subject, type, yes, no) => `switch (true) { case ${subject} is ${type}: return ${yes}; } return ${no};`],
];

for (const [name, classes] of shapes) {
  test.each(tests)(`${name}: %s tests one class for the other`, (_test, body) => {
    // The branch knows the members of both, and passes the value on as either.
    const parts = 'function r(c: Circle): uint8 { return c.r; } function x(s: Shape): uint8 { return s.x; } ';
    expect(evaluated(`${classes} ${parts} function f(s: Shape): uint8 { ${body('s', 'Circle', 's.r + s.x + r(s) + x(s)', '0')} } String(f(new Circle())) + f(new Shape());`)).toBe('60');
    expect(evaluated(`${classes} ${parts} function f(c: Circle): uint8 { ${body('c', 'Shape', 'c.r + c.x + r(c) + x(c)', '0')} } String(f(new Circle()));`)).toBe('6');
    expect(evaluated(`${classes} function f(s: Shape | null): uint8 { ${body('s', 'Circle', 's.r + s.x', '0')} } String(f(new Circle())) + f(new Shape()) + f(null);`)).toBe('300');
  });

  test(`${name}: a wrong use in the branch is refused`, () => {
    for (const use of ['const t: string = s.r;', 'const t: string = s.x;', "s.r = 'a';", "s.x = 'a';", 's.x = 500;']) {
      expectStaticTypeError(`${classes} function f(s: Shape) { if (s is Circle) { ${use} } }`);
    }
  });

  test(`${name}: a type can be written as both`, () => {
    expect(evaluated(`${classes} const both: Shape & Circle = new Circle(); String(both.r + both.x);`)).toBe('3');
  });
}

test('classes whose superclasses are known are told apart as before', () => {
  const known = 'class Shape { x: uint8 = 1; } class A extends Shape { } class B extends Shape { } class Other { } const C = class { }; ';
  for (const [subject, type] of [['Shape', 'Other'], ['A', 'B'], ['A', 'Other'], ['Shape', 'C'], ['C', 'Other']]) {
    expectStaticTypeError(`${known} function f(s: ${subject}): boolean { if (s is ${type}) { return true; } return false; }`);
    expectStaticTypeError(`${known} function f(s: ${subject}, t: ${type}): boolean { return s === t; }`);
    expectStaticTypeError(`${known} const one: uint8 = 1; type T = ${subject} & ${type};`);
    expectStaticTypeError(`${known} function f(s: ${subject}): string { return match (s) { when ${type}: 'a'; default: 'b'; }; }`);
  }
  // An application that is known keeps its arguments, whatever comes after it.
  const applied = 'const Named = (Base) => class extends Base { }; class Any { } class Box<T: type> extends Named(Any) { value: T; constructor(v: T) { super(); this.value = v; } } ';
  expectStaticTypeError(`${applied} function f(b: Box.<uint8>): boolean { if (b is Box.<string>) { return true; } return false; }`);
});

test('a member of an intersection is stored as the member of each of its types', () => {
  const types = 'interface Named { name: string; readonly id: uint8; } class Shape { x: uint8 = 1; } class Label extends Shape implements Named { name: string = "a"; readonly id: uint8 = 1; } ';
  expect(evaluated(`${types} function f(s: Named & Shape): string { s.name = 'b'; s.x = 7; return s.name + s.x; } f(new Label());`)).toBe('b7');
  for (const use of ["s.x = 'a';", 's.name = 5;', 's.x = 500;', 's.id = 2;', 's.x += "a";']) {
    expectStaticTypeError(`${types} function f(s: Named & Shape) { ${use} }`);
  }
});

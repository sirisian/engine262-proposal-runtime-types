import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrown } from '../harness.mts';

/** #sec-sealed-classes: which labels of a `switch` test for instances, and which cases there have to be. */
const shapes = 'sealed abstract class Shape { visible: boolean = true; } class Circle extends Shape { r: uint8 = 3; } class Square extends Shape { w: uint8 = 4; } class Line extends Shape { } ';

test('without a default, each subclass needs a label', () => {
  for (const program of [
    'function f(s: Shape): void { switch (s) { case Circle: break; case Line: break; } }',
    'function f(s: Shape): any { switch (s) { case Circle: return 1; case Line: return 2; } }',
    'const s: Shape = new Circle(); switch (s) { case Circle: break; case Line: break; }',
    'for (const s of [new Circle()] := [].<Shape>) { switch (s) { case Circle: break; case Line: break; } }',
    'class Box { s: Shape = new Circle(); f(): void { switch (this.s) { case Circle: case Line: } } }',
  ]) expectThrown(`${shapes}${program}`, 'switch over "Shape" is missing "Square" and has no default');
  expectThrown(`${shapes}function f(s: Shape): void { switch (s) { } }`, 'missing "Circle, Square, Line"');
  expect(evaluated(`${shapes}function f(s: Shape): string { let r = 'other'; switch (s) { case Circle: r = 'circle'; break; default: } return r; } f(new Circle()) + f(new Line());`)).toBe('circleother');
  expect(evaluated(`${shapes}function f(s: Shape): string { switch (s) { case Circle: return 'circle'; case Shape: return 'other'; } } f(new Circle()) + f(new Line());`)).toBe('circleother');
  // A class that can be instantiated is a case itself.
  expectThrown('sealed class Node { } class Leaf extends Node { } function f(n: Node): void { switch (n) { case Leaf: break; } }', 'missing "Node"');
});

test('a label that nobody can follow covers nothing', () => {
  expectThrown(`${shapes}function f(s: Shape, k: any): void { switch (s) { case k: break; case Circle: break; case Line: break; } }`, 'the label "k" is not known to be a class');
  expect(evaluated(`${shapes}function f(s: Shape, k: any): string { switch (s) { case k: return 'k'; default: return ''; } } f(new Circle(), Circle) + f(new Line(), Circle);`)).toBe('k');
});

test.each(['s instanceof Line', 's is Line', '!(s is not Line)'])('after `if (%s) return`, the labels mean what they did and the other subclasses are left', (condition) => {
  const body = (cases: string): string => `${shapes}let out = ''; function draw(s: Shape): void { if (${condition}) { return; } switch (s) { ${cases} } } draw(new Circle()); draw(new Line()); draw(new Square()); out;`;
  expect(evaluated(body("case Circle: out += `c${s.r}`; break; case Square: out += `s${s.w}`; break;"))).toBe('c3s4');
  expect(evaluated(body("case Circle: out += 'c'; break; default: out += 'd';"))).toBe('cd');
  expectThrown(body('case Circle: break;'), 'missing "Square"');
  expect(evaluated(`${shapes}function f(s: Shape): uint8 { if (${condition}) return 0; switch (s) { case Circle: return s.r; case Square: return s.w; } } [f(new Circle()), f(new Line()), f(new Square())].join();`)).toBe('3,0,4');
});

test('one subclass that is left is a case too', () => {
  expect(evaluated(`${shapes}function f(s: Shape): uint8 { if (s is Line || s is Circle) return 0; switch (s) { case Square: return s.w; } } [f(new Circle()), f(new Square())].join();`)).toBe('0,4');
  expect(evaluated(`${shapes}class Small extends Square { } function f(s: Square): string { switch (s) { case Small: return 'small'; case Square: return 'square'; } } f(new Square()) + f(new Small());`)).toBe('squaresmall');
  expectThrown(`${shapes}class Small extends Square { } function f(s: Square): void { switch (s) { case Small: break; } }`, 'missing "Square"');
});

test('`null` and `undefined` are cases beside the subclasses', () => {
  const all = 'case Circle: return s.r; case Square: return s.w; case Line: return 1;';
  expect(evaluated(`${shapes}function f(s: Shape | null): uint8 { switch (s) { case null: return 0; ${all} } } [f(null), f(new Circle()), f(new Square())].join();`)).toBe('0,3,4');
  expect(evaluated(`${shapes}function f(s?: Shape): uint8 { switch (s) { ${all} case undefined: return 0; } } [f(), f(new Circle()), f(new Square())].join();`)).toBe('0,3,4');
  expect(evaluated(`${shapes}function f(s: Shape | null | undefined): uint8 { switch (s) { case null: case undefined: return 0; ${all} } } [f(null), f(undefined), f(new Line())].join();`)).toBe('0,0,1');
  expect(evaluated(`${shapes}const m: Map.<string, Shape> = new Map(); m.set('a', new Square()); function f(k: string): uint8 { const s = m.get(k); switch (s) { ${all} case undefined: return 0; } } [f('a'), f('b')].join();`)).toBe('4,0');
  expectThrown(`${shapes}function f(s: Shape | null): any { switch (s) { ${all} } }`, 'switch over "Shape | null" is missing "null" and has no default');
  expectStaticTypeError(`${shapes}function f(s: Shape | null): uint8 { switch (s) { case null: return 0; ${all} default: return 9; } }`);
  expectStaticTypeError(`${shapes}function f(s: Shape | null): any { switch (s) { case null: return 0; case null: return 1; default: return 2; } }`);
  expectStaticTypeError(`${shapes}function f(s: Shape): any { switch (s) { case null: return 0; default: return 2; } }`);
  expect(evaluated(`${shapes}function f(s: Shape | null): string { switch (s) { case null: return 'none'; default: const some: Shape = s; return some is Circle ? 'circle' : 'other'; } } f(null) + f(new Circle());`)).toBe('nonecircle');
  expect(evaluated(`${shapes}function f(s: Shape | null): string { if (s === null) return 'none'; switch (s) { case Circle: return 'c'; case Square: return 's'; case Line: return 'l'; } } f(null) + f(new Line());`)).toBe('nonel');
});

test.each([
  ['a union of the subclasses', 'Circle | Square', '', 'new Square()', 's'],
  ['an alias', 'Maybe', 'type Maybe = Circle | Square; ', 'new Circle()', 'c'],
  ['an intersection', 'Shape & Named', 'interface Named { visible: boolean } ', 'new Square()', 's'],
  ['a type parameter', 'T', '', 'new Square()', 's'],
])('%s', (_name, type, setup, value, result) => {
  const rest = type === 'T' || type.includes('Named') ? "case Line: return 'l';" : '';
  const f = type === 'T' ? 'f<T: type extends Shape>' : 'f';
  expect(evaluated(`${shapes}${setup}function ${f}(s: ${type}): string { switch (s) { case Circle: return 'c'; case Square: return 's'; ${rest} } } f(${value});`)).toBe(result);
  if (type !== 'T') expectThrown(`${shapes}${setup}function f(s: ${type}): string { switch (s) { case Circle: return 'c'; ${rest} } return ''; }`, 'missing "Square"');
  // Which subclasses a type argument has is known where it is written.
  else expect(evaluated(`${shapes}function ${f}(s: T): string { switch (s) { case Circle: return 'c'; } return 'other'; } f(new Circle()) + f(${value});`)).toBe('cother');
});

test('after a test of a member, and for a refinement, the class is still the one that is tested', () => {
  expect(evaluated(`${shapes}function f(s: Shape): string { if (s.visible === true) { switch (s) { case Circle: return 'c'; case Square: return 's'; case Line: return 'l'; } } return 'hidden'; } f(new Square());`)).toBe('s');
  expect(evaluated(`${shapes}type Shown = Shape where this.visible; function f(s: Shown): string { switch (s) { case Circle: return 'c'; case Square: return 's'; case Line: return 'l'; } } const q: Shape = new Square(); q is Shown ? f(q) : '';`)).toBe('s');
});

test('a class beside other values is tested for its instances, and the others are compared', () => {
  expect(evaluated(`${shapes}function f(s: Shape | uint8): string { switch (s) { case Circle: return \`c\${s.r}\`; case 5: return 'five'; } return 'other'; } [f(new Circle()), f(5), f(6), f(new Line())].join();`)).toBe('c3,five,other,other');
  expect(evaluated(`${shapes}sealed abstract class Pet { } class Dog extends Pet { } function f(s: Shape | Pet): string { switch (s) { case Shape: return 'shape'; case Dog: return 'dog'; } } f(new Dog()) + f(new Line());`)).toBe('dogshape');
  expectThrown(`${shapes}sealed abstract class Pet { } class Dog extends Pet { } function f(s: Shape | Pet): string { switch (s) { case Shape: return 'shape'; } return ''; }`, 'missing "Dog"');
});

test('what a label tests for does not follow from a fact that other code can end', () => {
  const box = (last: string): string => `${shapes}class Box { s: Shape | null = null; f(k: any): string { this.s = null; k(this); switch (this.s) { case Circle: return 'c'; case Square: return 's'; case Line: return 'l'; ${last} } } } new Box().f((b) => { b.s = new Square(); }) + new Box().f(() => { });`;
  expect(evaluated(box("case null: return 'n';"))).toBe('sn');
  expect(evaluated(box("default: return 'n';"))).toBe('sn');
});

test('`instanceof` leaves the other subclasses of an application', () => {
  const result = 'sealed abstract class Result<T: type> { } class Ok<T: type> extends Result.<T> { v: T; constructor(v: T) { super(); this.v = v; } } class Err<T: type> extends Result.<T> { } ';
  expect(evaluated(`${result}function f(r: Result.<uint8>): uint8 { if (r instanceof Err) { return 0; } switch (r) { case Ok: return r.v; } } f(new Ok.<uint8>(5));`)).toBe('5');
  expect(evaluated(`${result}function f(r: Result.<uint8>): uint8 { if (r instanceof Err) { return 0; } return match (r) { when Ok.<uint8>: r.v; }; } f(new Ok.<uint8>(5));`)).toBe('5');
  expect(evaluated(`${result}function f(r: Result.<uint8> | null): string { switch (r) { case Ok: return \`\${r.v}\`; case Err: return 'err'; case null: return 'none'; } } [f(new Ok.<uint8>(5)), f(new Err.<uint8>()), f(null)].join();`)).toBe('5,err,none');
  // The arguments of the subclass follow from those of its base.
  expectStaticTypeError(`${result}function f(r: Result.<uint8>): string { if (r instanceof Ok) { return r.v; } return ''; }`);
  expect(evaluated(`${result}function f(r: Result.<string>): string { return r instanceof Ok ? r.v : 'err'; } f(new Ok.<string>('ok')) + f(new Err.<string>());`)).toBe('okerr');
});

test("JavaScript's own ways to tell classes apart are as they were", () => {
  expect(evaluated(`${shapes}function f(s: Shape): string { switch (s.constructor) { case Circle: return 'c'; case Square: return 's'; } return 'other'; } f(new Square()) + f(new Line());`)).toBe('sother');
  expect(evaluated(`${shapes}function f(s: Shape): string { switch (true) { case s instanceof Circle: return 'c'; case s instanceof Square: return 's'; } return 'other'; } f(new Square()) + f(new Line());`)).toBe('sother');
  expect(evaluated(`${shapes}function f(t: any): string { switch (t) { case Circle: return 'the class'; } return 'other'; } f(Circle) + ', ' + f(new Circle());`)).toBe('the class, other');
});

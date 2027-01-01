import { expect, test } from 'vitest';
import {
  evaluated, expectEarlyError, expectStaticTypeError, expectThrown,
} from '../harness.mts';

/** #sec-enums and #sec-narrowing: an enum beside other types, in unions, tests, `switch` and `match`. */
const Color = 'enum Color { Red, Blue, Green } ';
const Kind = 'enum Kind { Circle, Square, Blob } type Shape = { kind: Kind.Circle, r: uint8 } | { kind: Kind.Square, side: uint8 }; ';

test.each(['c === Color.Red', 'Color.Red === c', 'c is Color.Red', '!(c !== Color.Red)', 'c !== null && c is not Color.Blue && c !== Color.Green'])('`%s` tells an enumerator from null', (condition) => {
  expect(evaluated(`${Color}function f(c: Color | null): boolean { if (${condition}) { const k: Color = c; return k === Color.Red; } return false; } String([f(null), f(Color.Red), f(Color.Blue)]);`)).toBe('false,true,false');
});

test('beside a value of no enum that can be equal to an enumerator, a comparison proves nothing', () => {
  expectStaticTypeError(`${Color}function f(c: Color | int32) { if (c === Color.Red) { const k: Color = c; } }`);
  expect(evaluated(`${Color}function f(c: Color | int32): string { return c is Color ? 'a color' : 'a number'; } f(0 := int32) + ', ' + f(Color.Red);`)).toBe('a number, a color');
});

test('an enum and a class have no value in common', () => {
  const Dot = 'class Dot { n: uint8 = 7; } ';
  expect(evaluated(`${Color}${Dot}function f(c: Color | Dot): uint8 { if (c is Color) { const k: Color = c; return 1; } const d: Dot = c; return d.n; } String(f(Color.Red)) + f(new Dot());`)).toBe('17');
  expect(evaluated(`${Color}${Dot}function f(c: Color | Dot): uint8 { if (c is Dot) return c.n; const k: Color = c; return 1; } String(f(Color.Red)) + f(new Dot());`)).toBe('17');
  expectStaticTypeError(`${Color}${Dot}function f(c: Color) { if (c is Dot) { } }`);
  expectStaticTypeError(`${Color}${Dot}type Both = Color & Dot;`);
});

test('what is left of a union names an enum that is whole by its name', () => {
  expectStaticTypeError(`${Color}function f(c: Color | null) { if (c === null) return; const s: string = c; }`);
  expect(evaluated(`${Color}function f(c?: Color): string { if (c === undefined) return 'none'; switch (c) { case Color.Red: return 'red'; case Color.Blue: return 'blue'; case Color.Green: return 'green'; } } f() + f(Color.Blue);`)).toBe('noneblue');
});

test('a switch has to cover the enumerators that a test before it has left', () => {
  const body = (cases: string): string => `${Color}function f(c: Color): uint8 { if (c === Color.Red) return 1; switch (c) { ${cases} } }`;
  expect(evaluated(`${body('case Color.Blue: return 2; case Color.Green: return 3;')} String(f(Color.Red)) + f(Color.Green);`)).toBe('13');
  expectStaticTypeError(body('case Color.Blue: return 2;'));
  expectStaticTypeError(body('case Color.Blue: return 2; case Color.Green: return 3; default: return 4;'));
});

test('a switch over the member that tells a union apart has to cover the kinds of the union', () => {
  expect(evaluated(`${Kind}function f(s: Shape): uint8 { switch (s.kind) { case Kind.Circle: return s.r; case Kind.Square: return s.side; } } String(f({ kind: Kind.Square, side: 5 }));`)).toBe('5');
  expect(evaluated(`${Kind}function f(s: Shape): uint8 { const { kind } = s; switch (kind) { case Kind.Circle: return 1; case Kind.Square: return 2; } } String(f({ kind: Kind.Square, side: 5 }));`)).toBe('2');
  expectStaticTypeError(`${Kind}function f(s: Shape): uint8 { switch (s.kind) { case Kind.Circle: return s.r; } return 0; }`);
  expectStaticTypeError(`${Kind}function f(s: Shape): uint8 { switch (s.kind) { case Kind.Circle: return s.r; case Kind.Square: return s.side; case Kind.Blob: return 0; } }`);
  // A complete literal switch closes the return path, but a partial
  // switch with a separate return remains legal.
  const tagged = "type Tagged = { k: 'a' } | { k: 'b' }; ";
  expect(evaluated(tagged + "function f(t: Tagged): uint8 { switch (t.k) { case 'a': return 1; case 'b': return 2; } } String(f({k: 'b'}));")).toBe('2');
  expectEarlyError(tagged + "function f(t: Tagged): uint8 { switch (t.k) { case 'a': return 1; } }", 'SyntaxError');
  expect(evaluated(tagged + "function f(t: Tagged): uint8 { switch (t.k) { case 'a': return 1; } return 0; } String(f({k: 'b'}));")).toBe('0');
});

test('`null` and `undefined` beside an enum are cases of a `switch`', () => {
  const all = "case Color.Red: return 'r'; case Color.Blue: return 'b'; case Color.Green: return 'g';";
  expect(evaluated(`${Color}function f(c: Color | null): string { switch (c) { ${all} case null: return 'n'; } } f(null) + f(Color.Blue);`)).toBe('nb');
  expect(evaluated(`${Color}function f(c?: Color): string { switch (c) { case undefined: return 'u'; ${all} } } f() + f(Color.Blue);`)).toBe('ub');
  expect(evaluated(`${Color}const m: Map.<string, Color> = new Map(); m.set('a', Color.Green); function f(k: string): string { switch (m.get(k)) { ${all} case undefined: return 'u'; } } f('a') + f('b');`)).toBe('gu');
  expect(evaluated(`${Color}const none = undefined; function f(c?: Color): string { switch (c) { ${all} case none: return 'u'; } } f() + f(Color.Red);`)).toBe('ur');
  expect(evaluated(`${Color}interface Car { color?: Color } function f(c: Car): string { switch (c.color) { ${all} default: return 'none'; } } f({ }) + f({ color: Color.Red });`)).toBe('noner');
  expectThrown(`${Color}function f(c: Color | null): string { switch (c) { ${all} } return ''; }`, 'missing "null"');
  expectThrown(`${Color}function f(c?: Color): void { switch (c) { case Color.Red: break; case Color.Green: break; } }`, 'missing "Blue, undefined"');
  expectStaticTypeError(`${Color}function f(c: Color | null): string { switch (c) { ${all} case null: return 'n'; default: return 'x'; } }`);
  expectStaticTypeError(`${Color}function f(c: Color | null): string { switch (c) { ${all} case null: return 'n'; case null: return 'x'; } }`);
  expectThrown(`${Color}function f(c: Color): string { switch (c) { ${all} case null: return 'n'; } }`, '"null" is not a case of enum "Color"');
  // Something else in the union leaves the set open.
  expect(evaluated(`${Color}function f(c: Color | string): string { switch (c) { case Color.Red: return 'r'; case 'x': return 'x'; } return 'other'; } f(Color.Red) + f('x') + f(Color.Blue);`)).toBe('rxother');
});

test('an enum that constrains a type parameter', () => {
  expect(evaluated(`${Color}function f<T: type extends Color>(c: T): string { switch (c) { case Color.Red: return 'r'; case Color.Blue: return 'b'; case Color.Green: return 'g'; } } f(Color.Blue);`)).toBe('b');
  // Which enumerators a type argument has is known where it is written.
  expect(evaluated(`${Color}function f<T: type extends Color>(c: T): string { switch (c) { case Color.Red: return 'r'; } return 'other'; } f(Color.Blue) + f(Color.Red);`)).toBe('otherr');
});

test('a default is dead only by proof', () => {
  const box = `${Color}class Box { c: Color = Color.Green; } function f(b: Box, k: any): string { if (b.c === Color.Red) return 'before'; `;
  const rest = "switch (b.c) { case Color.Green: return 'green'; case Color.Blue: return 'blue'; default: return 'changed'; } }";
  expect(evaluated(`${box}k(); ${rest} const b = new Box(); f(b, () => { b.c = Color.Red; }) + f(new Box(), () => { });`)).toBe('changedgreen');
  expectStaticTypeError(`${box}${rest}`);
});

test.each([
  ['Color | null', 'when Color.Red: 1; when Color.Blue or Color.Green: 2; when null: 3;', 'null', '3'],
  ['Color | null', 'when null: 3; when Color: 1;', 'Color.Blue', '1'],
  ['Color | undefined', 'when Color.Red: 1; when Color.Blue: 2; when Color.Green: 4; when undefined: 3;', 'undefined', '3'],
  ['Color | uint8', 'when Color.Red: 1; when Color.Blue: 2; when Color.Green: 4; when uint8: 3;', '9 := uint8', '3'],
  ["Color | 'none'", "when Color.Red: 1; when Color.Blue: 2; when Color.Green: 4; when 'none': 3;", "'none'", '3'],
  ['Color | Size', 'when Color: 1; when Size.S: 3; when Size.L: 4;', 'Size.S', '3'],
  ['Color | Node | null', 'when Leaf: 1; when Pair: 2; when Color.Red: 3; when Color.Blue: 4; when Color.Green: 5; when null: 6;', 'new Pair()', '2'],
])('a match over %s is covered by the enumerators and the rest', (type, clauses, value, result) => {
  const others = 'enum Size { S, L } sealed abstract class Node { } class Leaf extends Node { } class Pair extends Node { } ';
  const program = (arms: string): string => `${Color}${others}function f(c: ${type}): uint8 { return match (c) { ${arms} }; } String(f(${value}));`;
  expect(evaluated(program(clauses))).toBe(result);
  const arms = clauses.split('; ').map((arm) => `${arm.replace(/;$/, '')};`);
  for (const left of arms.keys()) expectStaticTypeError(program(arms.filter((_, i) => i !== left).join(' ')));
  expectStaticTypeError(program(`${clauses} default: 0;`));
});

test('an arm for an enumerator that an earlier arm has taken is dead', () => {
  expectStaticTypeError(`${Color}function f(c: Color): uint8 { return match (c) { when Color.Red: 1; when Color.Red: 2; when Color.Blue or Color.Green: 3; }; }`);
});

test('an object holds an enumerator where its member may be of the enum or something else', () => {
  for (const type of ['Color | null', 'Color | string', '{ c: Color } | Color', 'Color | undefined']) {
    expect(evaluated(`${Color}const o: { c: ${type} } = { c: Color.Blue }; String(o.c === Color.Blue);`)).toBe('true');
    expect(evaluated(`${Color}const o: any = { c: Color.Blue }; String([o is { c: ${type} }, o.c is ${type.includes('{') ? 'Color' : type}, [Color.Blue] is [].<any>]);`)).toBe('true,true,true');
  }
  expect(evaluated(`${Color}interface Car { color: Color | null; } function paint(car: Car): string { return car.color === Color.Red ? 'red' : 'other'; } paint({ color: Color.Red }) + paint({ color: null });`)).toBe('redother');
});

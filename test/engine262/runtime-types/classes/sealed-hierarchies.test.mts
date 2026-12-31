import { expect, test } from 'vitest';
import { nativeErrorClass } from '../error-observer.mts';
import {
  evaluated, evaluatedSequence, expectStaticTypeError, expectThrown, expectThrownKind,
} from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';
import {
  Agent, EnsureCompletion, ManagedRealm, setSurroundingAgent,
} from '#self';

/** #sec-sealed-classes: the source text that declares a sealed class holds every class that extends it directly, and closes the set. */
const shapes = 'export sealed abstract class Shape { } export class Circle extends Shape { r: uint8 = 1; } export class Square extends Shape { w: uint8 = 2; } ';

/** Each way to import the classes: the declarations, and the names of the three. */
const imports: readonly (readonly [string, string, string, string, string])[] = [
  ['a named import', "import { Shape, Circle, Square } from 'shapes';", 'Shape', 'Circle', 'Square'],
  ['a renamed import', "import { Shape as S, Circle as C, Square as Q } from 'shapes';", 'S', 'C', 'Q'],
  ['a namespace', "import * as shapes from 'shapes';", 'shapes.Shape', 'shapes.Circle', 'shapes.Square'],
  ['a re-export', "import { S, C, Q } from 'mid';", 'S', 'C', 'Q'],
  ['a copy', "import { Shape, Circle, Square } from 'shapes'; const C = Circle; const Q = Square;", 'Shape', 'C', 'Q'],
];
test.each(imports)('an importer knows the subclasses through %s', async (_name, setup, S, C, Q) => {
  const run = async (main: string) => (await observeModuleGraph({ shapes, mid: "export { Shape as S, Circle as C, Square as Q } from 'shapes';", main: `${setup} ${main}` }, 'main'));
  const made = `const c: ${S} = new ${C}(); const q: ${S} = new ${Q}();`;
  expect((await run(`function sides(s: ${S}): uint8 { switch (s) { case ${C}: return 1; case ${Q}: return 4; } } ${made} if (sides(c) !== uint8(1) || sides(q) !== uint8(4)) throw 1;`)).status).toBe('fulfilled');
  expect((await run(`function size(s: ${S}): uint8 { switch (s) { case ${C}: return s.r; case ${Q}: return s.w; } } ${made} if (size(c) !== uint8(1) || size(q) !== uint8(2)) throw 1;`)).status).toBe('fulfilled');
  expect((await run(`function sides(s: ${S}): uint8 { return match (s) { when ${C}: 1; when ${Q}: 4; }; } ${made} if (sides(c) !== uint8(1) || sides(q) !== uint8(4)) throw 1;`)).status).toBe('fulfilled');
  // What is missing is refused before anything runs, and so is a `default` that nothing is left for.
  expect((await run(`function sides(s: ${S}): uint8 { switch (s) { case ${C}: return 1; } }`)).status).toBe('rejected');
  expect((await run(`function sides(s: ${S}): uint8 { return match (s) { when ${C}: 1; }; }`)).errorClass).toBe('StaticTypeError');
  expect((await run(`function sides(s: ${S}): uint8 { switch (s) { case ${C}: return 1; case ${Q}: return 4; default: return 0; } }`)).errorClass).toBe('StaticTypeError');
  expect((await run(`function wrong(s: ${S}): string { switch (s) { case ${C}: return s.r; case ${Q}: return ''; } }`)).errorClass).toBe('StaticTypeError');
  expect((await run(`class Own extends ${S} { }`)).errorClass).toBe('StaticTypeError');
});

test('an import before the class is declared, and a cycle, have the same answer', async () => {
  const a = "import { sides } from 'b'; export sealed abstract class Shape { } export class Circle extends Shape { } export const run = () => sides(new Circle());";
  const b = "import { Shape, Circle } from 'a'; export function sides(s: Shape): uint8 { switch (s) { case Circle: return 1; } }";
  expect((await observeModuleGraph({ a, b, main: "import { run } from 'a'; if (run() !== uint8(1)) throw 1;" }, 'main')).status).toBe('fulfilled');
});

const base = 'sealed abstract class Shape { } class Circle extends Shape { r: uint8 = 1; } ';
const sides = (labels: string) => `function sides(s: Shape): uint8 { switch (s) { ${labels} } } `;
const area = (clauses: string) => `function area(s: Shape): uint8 { return match (s) { ${clauses} }; } `;

/** Each way to declare another subclass, and a name that a label can use, if any. */
const further: readonly (readonly [string, string, string | null])[] = [
  ['a class expression', 'const Hidden = class extends Shape { };', 'Hidden'],
  ['a class expression with a name of its own', 'const Hidden = class Inner extends Shape { };', 'Hidden'],
  ['an alias of the base', 'const Base = Shape; class Hidden extends Base { }', 'Hidden'],
  ['a parenthesized base', 'class Hidden extends (Shape) { }', 'Hidden'],
  ['a static member', 'class Shapes { static readonly Hidden = class extends Shape { }; }', 'Shapes.Hidden'],
  ['a factory', 'const make = () => class extends Shape { };', null],
  ['a class in a function', 'function make() { class Hidden extends Shape { } return new Hidden(); }', null],
  ['an array of classes', 'const all = [class extends Shape { }];', null],
];
test.each(further)('%s counts as a subclass', (_name, setup, name) => {
  expectStaticTypeError(`${base}${setup} ${sides('case Circle: return 1;')}`);
  expectStaticTypeError(`${base}${setup} ${area('when Circle: 1;')}`);
  expect(evaluated(`${base}${setup} ${sides('case Circle: return 1; default: return 0;')} String(sides(new Circle()));`)).toBe('1');
  expect(evaluated(`${base}${setup} ${area('when Circle: 1; default: 0;')} String(area(new Circle()));`)).toBe('1');
  if (name === null) return;
  expect(evaluated(`${base}${setup} ${sides(`case Circle: return 1; case ${name}: return 2;`)} String(sides(new ${name}())) + sides(new Circle());`)).toBe('21');
  expect(evaluated(`${base}${setup} ${area(`when Circle: 1; when ${name}: 2;`)} String(area(new ${name}())) + area(new Circle());`)).toBe('21');
  expectStaticTypeError(`${base}${setup} ${sides(`case Circle: return 1; case ${name}: return 2; default: return 0;`)}`);
});

test('a subclass counts wherever it is declared, also after the use', () => {
  expectStaticTypeError(`${base}${sides('case Circle: return 1;')} class Square extends Shape { }`);
  expect(evaluated(`${base}${sides('case Circle: return 1; case Square: return 4;')} class Square extends Shape { } String(sides(new Square()));`)).toBe('4');
});

test('the message names what is missing', () => {
  for (const program of [area('when Circle: 1;'), sides('case Circle: return 1;')]) {
    expectThrown(`${base}class Square extends Shape { } ${program}`, 'missing "Square"');
    expectThrown(`${base}const make = () => class extends Shape { }; ${program}`, 'a class without a name');
  }
});

test('a label for the class itself takes every subclass', () => {
  expect(evaluated(`${base}class Square extends Shape { } ${sides('case Circle: return 1; case Shape: return 9;')} String(sides(new Circle())) + sides(new Square());`)).toBe('19');
  // One that can be instantiated is a case of its own.
  const open = 'sealed class Node { } class Leaf extends Node { } ';
  expect(evaluated(`${open}function f(n: Node): uint8 { switch (n) { case Leaf: return 1; case Node: return 2; } } String(f(new Leaf())) + f(new Node());`)).toBe('12');
  expectStaticTypeError(`${open}function f(n: Node): uint8 { switch (n) { case Leaf: return 1; } }`);
});

test('an arm for the class itself takes every subclass that is left', () => {
  const nodes = 'class Leaf extends Node { } class Pair extends Node { } ';
  expect(evaluated(`sealed class Node { } ${nodes}function f(n: Node): uint8 { return match (n) { when Leaf: 1; when Node: 2; }; } [f(new Leaf()), f(new Pair()), f(new Node())].join();`)).toBe('1,2,2');
  expect(evaluated(`sealed abstract class Node { } ${nodes}function f(n: Node): uint8 { return match (n) { when Node: 2; }; } [f(new Leaf()), f(new Pair())].join();`)).toBe('2,2');
  expectStaticTypeError(`sealed abstract class Node { } ${nodes}function f(n: Node): uint8 { return match (n) { when Leaf: 1; when Node: 2; default: 3; }; }`);
  expectStaticTypeError(`sealed abstract class Node { } ${nodes}function f(n: Node): uint8 { return match (n) { when Node: 2; when Leaf: 1; }; }`);
});

test('of a generic class, the subclasses of the application count', () => {
  const generic = 'sealed abstract class Result<T: type> { } class Num extends Result.<uint8> { v: uint8 = 1; } class Text extends Result.<string> { t: string = "x"; } class Any2<T: type> extends Result.<T> { a: T | null = null; } ';
  expect(evaluated(`${generic}function f(r: Result.<uint8>): string { switch (r) { case Num: return String(r.v); case Any2: return 'any'; } } f(new Num()) + f(new Any2.<uint8>());`)).toBe('1any');
  expect(evaluated(`${generic}function f(r: Result.<string>): string { switch (r) { case Text: return r.t; case Any2: return 'any'; } } f(new Text()) + f(new Any2.<string>());`)).toBe('xany');
  expect(evaluated(`${generic}function f(r: Result.<uint8>): string { return match (r) { when Num: String(r.v); when Any2.<uint8>: 'any'; }; } f(new Num()) + f(new Any2.<uint8>());`)).toBe('1any');
  expectStaticTypeError(`${generic}function f(r: Result.<uint8>): string { switch (r) { case Num: return ''; } }`);
  expectStaticTypeError(`${generic}function f(r: Result.<uint8>): string { return match (r) { when Num: ''; }; }`);
  expectStaticTypeError(`${generic}function f<T: type>(r: Result.<T>): string { switch (r) { case Any2: return ''; } }`);
});

/** Subclasses that the text doesn't show. */
const unseen: readonly (readonly [string, string])[] = [
  ['an object with the prototype', 'Object.create(Shape.prototype)'],
  ['a mixin', 'new (mix(Shape))()'],
];
test.each(unseen)('a covering `switch` throws for %s, as a `match` does', (_name, value) => {
  const setup = `${base}const mix = (Base) => class extends Base { }; const other: any = ${value}; `;
  expect(evaluated(`${setup}String(other instanceof Shape);`)).toBe('true');
  expectThrownKind(`${setup}${sides('case Circle: return 1;')} sides(other);`, 'TypeError');
  expectThrownKind(`${setup}function f(s: Shape): void { switch (s) { case Circle: break; } } f(other);`, 'TypeError');
  expectThrownKind(`${setup}${area('when Circle: 1;')} area(other);`, 'TypeError');
  // The case after a nested `switch` does not run by accident.
  expectThrownKind(`${setup}function f(n: uint8, s: Shape): string { switch (n) { case 1: switch (s) { case Circle: return 'circle'; } case 2: return 'two'; } return ''; } f(1, other);`, 'TypeError');
  // One that has a `default` asks nothing of the value.
  expect(evaluated(`${setup}class Square extends Shape { } function f(s: Shape): string { switch (s) { case Circle: return 'circle'; default: return 'rest'; } } f(other);`)).toBe('rest');
});

test('a Script closes its sealed classes where its source text ends', async () => {
  const first = `${base}${sides('case Circle: return 1;')}`;
  for (const later of ['class Square extends Shape { }', 'const S: any = Shape; class Square extends S { }', "eval('class Square extends Shape { }');", "new Function('return class extends Shape { }')();"]) {
    setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
    const realm = new ManagedRealm();
    const [one, two] = [first, later].map((source) => EnsureCompletion(realm.evaluateScriptSkipDebugger(source)));
    expect([later, one!.Type, two!.Type, ['TypeError', 'StaticTypeError'].includes(nativeErrorClass(two!.Value, realm)!)]).toEqual([later, 'normal', 'throw', true]);
  }
  // In the Script itself, code that `eval` runs is another source text.
  expectThrownKind(`${base}eval('class Square extends Shape { }');`, 'TypeError');
  expect(evaluatedSequence([first, 'String(sides(new Circle()));'])).toBe('1');
  expect(evaluatedSequence([`${base}const more = () => class extends Shape { };`, "typeof more();"])).toBe('function');
  const { status } = await observeModuleGraph({ main: 'class Square extends Shape { }' }, 'main', { script: first });
  expect(status).toBe('rejected');
});

test('a module closes them as it did', async () => {
  expect((await observeModuleGraph({ shapes, main: "import { Shape } from 'shapes'; const S: any = Shape; class Own extends S { }" }, 'main')).status).toBe('rejected');
  expect((await observeModuleGraph({ shapes: `${shapes} export const make = () => class extends Shape { };`, main: "import { make } from 'shapes'; new (make())();" }, 'main')).status).toBe('fulfilled');
});

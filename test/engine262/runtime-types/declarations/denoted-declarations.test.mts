import { expect, test } from 'vitest';
import {
  evaluated, expectStaticTypeError, expectThrown, expectThrownKind,
} from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-denoted-declarations: an expression denotes a declaration where no step from the one to the other can change. So a
 * copy of an enum, a class or an alias in a `const` is judged as the name of the declaration is.
 */
const Color = 'enum Color { Red, Green } ';

/** Each way to the enum: what comes before, and the expression. */
const routes: readonly (readonly [string, string, string])[] = [
  ['its name', '', 'Color'],
  ['a const', 'const K = Color;', 'K'],
  ['a parenthesized const', 'const K = (Color);', '(K)'],
  ['a const of a const', 'const J = Color; const K = J;', 'K'],
  ['a const with the annotation type', 'const K: type = Color;', 'K'],
  ['a const declared with :=', 'const K := Color;', 'K'],
  ['a type alias', 'type K = Color;', 'K'],
  ['an alias of an alias', 'type J = Color; type K = J;', 'K'],
  ['a const that holds an alias', 'type J = Color; const K = J;', 'K'],
  ['a readonly static member', 'class Car { static readonly Paint = Color; }', 'Car.Paint'],
  ['an inherited readonly static member', 'class Base { static readonly Paint = Color; } class Car extends Base { }', 'Car.Paint'],
  ['a member of a copied class', 'class Base { static readonly Paint = Color; } const Car = Base;', 'Car.Paint'],
  ['a name that a pattern takes', 'class Car { static readonly Paint = Color; } const { Paint: K } = Car;', 'K'],
];
test.each(routes)('an enum is the same enum through %s', (_name, setup, K) => {
  const f = (body: string, call = `f(${K}.Green)`) => `${Color}${setup} function f(c: Color): uint8 { ${body} } String(${call});`;
  expect(evaluated(f(`switch (c) { case ${K}.Red: return 1; case ${K}.Green: return 2; }`))).toBe('2');
  expect(evaluated(f(`switch (c) { case ${K}['Red']: return 1; case ${K}[1]: return 2; }`))).toBe('2');
  expect(evaluated(f(`switch (c) { case ${K}.Red: return 1; default: return 2; }`))).toBe('2');
  expect(evaluated(`${Color}${setup} const { Red, Green: G } = ${K}; function f(c: Color): uint8 { switch (c) { case Red: return 1; case G: return 2; } } String(f(G));`)).toBe('2');
  expect(evaluated(`${Color}${setup} const R = ${K}.Red; function f(c: Color): uint8 { switch (c) { case R: return 1; case Color.Green: return 2; } } String(f(R));`)).toBe('1');
  // Coverage is judged as well: a label that is missing, a label written twice, and a `default` that nothing reaches.
  expectStaticTypeError(f(`switch (c) { case ${K}.Red: return 1; }`));
  expectStaticTypeError(f(`switch (c) { case Color.Red: return 1; case ${K}.Red: return 2; default: return 3; }`));
  expectStaticTypeError(f(`switch (c) { case ${K}.Red: return 1; case ${K}.Green: return 2; default: return 3; }`));
  // What an enum does not have, or does not allow.
  expectStaticTypeError(`${Color}${setup} ${K}.Gren;`);
  expectStaticTypeError(`${Color}${setup} ${K}['Gren'];`);
  expectStaticTypeError(`${Color}${setup} ${K}[2];`);
  expectStaticTypeError(`${Color}${setup} ${K}?.Gren;`);
  expectStaticTypeError(`${Color}${setup} const { Gren } = ${K};`);
  expectStaticTypeError(`${Color}${setup} let Gren; ({ Gren } = ${K});`);
  expectStaticTypeError(`${Color}${setup} ${K}.Red = 5;`);
  expectStaticTypeError(`${Color}${setup} delete ${K}.Red;`);
  expectStaticTypeError(`${Color}${setup} ${K}(7);`);
  expect(evaluated(`${Color}${setup} String(${K}(1) === Color.Green);`)).toBe('true');
});

test.each(routes.filter(([, , K]) => !K.startsWith('(')))('and so are its enumerators in a match and as types, through %s', (_name, setup, K) => {
  const f = (body: string) => `${Color}${setup} function f(c: Color): uint8 { ${body} } String(f(${K}.Green));`;
  expect(evaluated(f(`return match (c) { when ${K}.Red: 1; when ${K}.Green: 2; };`))).toBe('2');
  expect(evaluated(f(`return match (c) { when ${K}.Red or ${K}.Green: 1; };`))).toBe('1');
  expect(evaluated(f(`return match (c) { when Color.Red: 1; when ${K}.Green: 2; };`))).toBe('2');
  expect(evaluated(f(`return c is ${K}.Red ? 1 : 2;`))).toBe('2');
  expectStaticTypeError(f(`return match (c) { when ${K}.Red: 1; };`));
  expectStaticTypeError(f(`return match (c) { when ${K}.Red: 1; when ${K}.Green: 2; default: 3; };`));
  expectStaticTypeError(f(`return match (c) { when ${K}.Gren: 1; default: 3; };`));
  expect(evaluated(`${Color}${setup} let x: ${K}.Green = ${K}.Green; String(x);`)).toBe('1');
  expect(evaluated(`${Color}${setup} function g(c: ${K}): string { return String(c); } g(Color.Green);`)).toBe('1');
  expectStaticTypeError(`${Color}${setup} let x: ${K}.Gren = Color.Red;`);
  expectStaticTypeError(`${Color}${setup} let x: ${K} = 5;`);
  expectStaticTypeError(`${Color}${setup} let x: boolean = ${K}.Red;`);
});

test('a step that can change ends the search, and nothing is said of what is read through it', () => {
  const open: readonly (readonly [string, string])[] = [
    ['let K = Color;', 'K'],
    ['var K = Color;', 'K'],
    ['const o = { K: Color };', 'o.K'],
    ['class Car { static Paint = Color; }', 'Car.Paint'],
    ['class Car { static get Paint() { return Color; } }', 'Car.Paint'],
    ['class Car { static readonly [String("Paint")] = Color; }', 'Car.Paint'],
    ['const K = globalThis.none ? null : Color;', 'K'],
    ['const [K] = [Color];', 'K'],
    ['const { K = Color } = {};', 'K'],
    ['const read = () => Color; const K = read();', 'K'],
  ];
  for (const [setup, K] of open) {
    expect(evaluated(`${Color}${setup} String(${K}.Gren) + String(${K}.Green);`)).toBe('undefined1');
    expect(evaluated(`${Color}${setup} function f(c: Color): uint8 { switch (c) { case ${K}.Red: return 1; default: return 2; } } String(f(Color.Red)) + f(Color.Green);`)).toBe('12');
    // Its labels cover nothing, so the rest needs a `default`.
    expectStaticTypeError(`${Color}${setup} function f(c: Color): uint8 { switch (c) { case ${K}.Red: return 1; case ${K}.Green: return 2; } }`);
  }
  expect(evaluated(`${Color}function f(E: any): string { return String(E.Gren); } f(Color);`)).toBe('undefined');
  expectThrownKind(`${Color}let K = Color; K(7);`, 'TypeError');
});

test('a label is an enumerator, or known to be something else, or unknown', () => {
  const f = (label: string, parameter = '', rest = 'default: return 3;') => `${Color}enum Tone { A, B } const T = Tone; const limits = { top: Color.Green }; function f(c: Color${parameter}): uint8 { switch (c) { case ${label}: return 1; ${rest} } } `;
  for (const label of ['0', "'Red'", 'null', 'undefined', 'true', 'Color', 'Tone.A', 'T.A', 'T', '[]', '{ }', '() => 1', 'uint8(0)']) expectStaticTypeError(f(label.startsWith('{') ? `(${label})` : label));
  expectStaticTypeError(f('top', ', top: uint8'));
  expectStaticTypeError(f('top', ', top: Tone'));
  expectStaticTypeError(f('top', ', top: string | null'));
  // A label that may hold an enumerator is compared when it runs.
  expect(evaluated(`${f('top', ', top: any')}String(f(Color.Green, Color.Green)) + f(Color.Red, Color.Green) + f(Color.Red, 'x');`)).toBe('133');
  expect(evaluated(`${f('top', ', top: Color')}String(f(Color.Green, Color.Green)) + f(Color.Red, Color.Green);`)).toBe('13');
  expect(evaluated(`${f('top', ', top: Color | null')}String(f(Color.Green, Color.Green)) + f(Color.Red, null);`)).toBe('13');
  expect(evaluated(`${f('limits.top')}String(f(Color.Green)) + f(Color.Red);`)).toBe('13');
  expect(evaluated(`${f('Color(1)')}String(f(Color.Green)) + f(Color.Red);`)).toBe('13');
  expect(evaluated(`${f('top()', ', top: () => Color')}String(f(Color.Green, () => Color.Green));`)).toBe('1');
  // It covers nothing, and the message names it.
  for (const [label, parameter] of [['top', ', top: any'], ['top', ', top: Color'], ['limits.top', '']] as const) {
    expectStaticTypeError(f(label, parameter, 'case Color.Red: return 2;'));
    expectThrown(f(label, parameter, 'case Color.Red: return 2;'), `the label "${label}" is not known to be one of its enumerators`);
  }
});

/** Each way to a class. */
const classRoutes: readonly (readonly [string, string, string])[] = [
  ['its name', '', 'S'],
  ['a const', 'const K = S;', 'K'],
  ['a const with the annotation type', 'const K: type = S;', 'K'],
  ['a const declared with :=', 'const K := S;', 'K'],
  ['a let that nothing assigns', 'let K = S;', 'K'],
  ['a type alias', 'type K = S;', 'K'],
  ['a readonly static member', 'class C { static readonly T = S; }', 'C.T'],
  ['a name that a pattern takes', 'class C { static readonly T = S; } const { T: K } = C;', 'K'],
];
test.each(classRoutes)('a class is the same class through %s', (_name, setup, K) => {
  const S = 'class S { v: uint8 = 1; static n: uint8 = 3; constructor(v: uint8 = 1) { this.v = v; } } ';
  expect(evaluated(`${S}${setup} const s = new ${K}(2); String(s.v) + String(s instanceof S);`)).toBe('2true');
  expectStaticTypeError(`${S}${setup} new ${K}('x');`);
  expectStaticTypeError(`${S}${setup} const s: string = new ${K}().v;`);
  expectStaticTypeError(`${S}${setup} new ${K}().v = 300;`);
});

test.each(classRoutes.filter(([, setup]) => !setup.startsWith('let')))('and the same type through %s', (_name, setup, K) => {
  const S = 'class S { v: uint8 = 1; } ';
  expect(evaluated(`${S}${setup} const s: ${K} = new S(); String(s.v);`)).toBe('1');
  expectStaticTypeError(`${S}${setup} const s: ${K} = 5;`);
  expectStaticTypeError(`${S}${setup} function f(s: ${K}): string { return s.v; }`);
});

test('interfaces and aliases are followed as classes are', () => {
  for (const [setup, K] of [['const K = I;', 'K'], ['const K: type = I;', 'K'], ['const K := I;', 'K'], ['type K = I;', 'K'], ['class C { static readonly T = I; }', 'C.T']] as const) {
    expect(evaluated(`interface I { a: uint8; } ${setup} const x: ${K} = { a: 3 }; String(x.a);`)).toBe('3');
    expectStaticTypeError(`interface I { a: uint8; } ${setup} const x: ${K} = { a: 300 };`);
    expect(evaluated(`type I = uint8; ${setup} const x: ${K} = 3; String(x);`)).toBe('3');
    expectStaticTypeError(`type I = uint8; ${setup} const x: ${K} = 300;`);
  }
  for (const [setup, K] of [['const K = P;', 'K'], ['const K: type = P;', 'K'], ['const K := P;', 'K'], ['class C { static readonly T = P; }', 'C.T']] as const) {
    expect(evaluated(`type P<T: type> = [T, T]; ${setup} const x: ${K}.<uint8> = [1, 2]; String(x[1]);`)).toBe('2');
    expectStaticTypeError(`type P<T: type> = [T, T]; ${setup} const x: ${K}.<uint8> = [1, 300];`);
    expectStaticTypeError(`interface P<T: type> { a: T; } ${setup} const x: ${K}.<uint8> = { a: 300 };`);
  }
});

test('`:=` gives a binding the type of what its initializer denotes', () => {
  expect(evaluated(`${Color}let c := Color.Green; c = Color.Red; String(c);`)).toBe('0');
  expectStaticTypeError(`${Color}let c := Color.Green; c = 5;`);
  expectStaticTypeError(`${Color}const K = Color; let c := K.Green; const s: string = c;`);
  expectThrownKind(`${Color}let c := Color.Green; const x: any = 5; c = x;`, 'TypeError');
  for (const [declaration, name] of [['class S { }', 'S'], ['interface I { a: uint8; }', 'I'], ['type U = uint8;', 'U'], ['type P<T: type> = [T, T];', 'P'], [Color, 'Color'], ['', 'uint8'], ['', '[4].<uint8>']]) {
    expect(evaluated(`${declaration} let K := ${name}; String(K === ${name});`)).toBe('true');
    expectStaticTypeError(`${declaration} let K := ${name}; K = 5;`);
  }
});

test('an array type is a type as a value too, with an extent or without', () => {
  for (const type of ['[4].<uint8>', '[].<uint8>', '[0].<string>', '([4].<uint8>)']) {
    expect(evaluated(`function f(T: type): string { return String(T === ${type}); } f(${type});`)).toBe('true');
    expect(evaluated(`const T: type = ${type}; String(T === ${type});`)).toBe('true');
    expect(evaluated(`const o: { T: type | string } = { T: ${type} }; String(o.T === ${type});`)).toBe('true');
    expectStaticTypeError(`const T: string = ${type};`);
    expectStaticTypeError(`const T: [].<uint8> = ${type};`);
  }
});

const enumModule = 'export enum Color { Red, Green } export type Alias = Color; export const Copy = Color; export const { Red, Green } = Color; export class Car { static readonly Paint = Color; } export default Color;';
/** Each way to the enum of another module. */
const moduleRoutes: readonly (readonly [string, string])[] = [
  ["import { Color as K } from 'lib';", 'K'],
  ["import K from 'lib';", 'K'],
  ["import { Alias as K } from 'lib';", 'K'],
  ["import { Copy as K } from 'lib';", 'K'],
  ["import { Color } from 'lib'; const K = Color;", 'K'],
  ["import * as lib from 'lib';", 'lib.Color'],
  ["import * as lib from 'lib'; const K = lib.Color;", 'K'],
  ["import * as lib from 'lib'; const { Color: K } = lib;", 'K'],
  ["import * as lib from 'lib'; const n = lib;", 'n.Copy'],
  ["import { Car } from 'lib';", 'Car.Paint'],
  ["import { K } from 'mid';", 'K'],
];
test.each(moduleRoutes)('the enum of another module: %s', async (setup, K) => {
  const run = async (body: string) => observeModuleGraph({ lib: enumModule, mid: "export { Copy as K } from 'lib';", main: `import { Color as Declared } from 'lib'; ${setup} ${body}` }, 'main');
  const f = `function f(c: Declared): uint8 { switch (c) { case ${K}.Red: return 1; case ${K}.Green: return 2; } } if (f(${K}.Green) !== uint8(2)) throw new Error('wrong');`;
  expect((await run(f)).status).toBe('fulfilled');
  const m = `function f(c: Declared): uint8 { return match (c) { when ${K}.Red: 1; when ${K}.Green: 2; }; } if (f(${K}.Green) !== uint8(2)) throw new Error('wrong');`;
  expect((await run(m)).status).toBe('fulfilled');
  for (const wrong of [`${K}.Gren;`, `const { Gren } = ${K};`, `${K}.Red = 5;`, `delete ${K}.Red;`, `let x: ${K}.Gren = Declared.Red;`,
    `function f(c: Declared): uint8 { switch (c) { case ${K}.Red: return 1; } }`]) {
    const { status, errorClass } = await run(wrong);
    expect([wrong, status, errorClass]).toEqual([wrong, 'rejected', 'StaticTypeError']);
  }
});

test('the enumerators that another module exports, and what a namespace pattern takes', async () => {
  const run = async (main: string) => (await observeModuleGraph({ lib: enumModule, main }, 'main'));
  expect((await run("import { Color, Red, Green } from 'lib'; function f(c: Color): uint8 { switch (c) { case Red: return 1; case Green: return 2; } } if (f(Green) !== uint8(2)) throw 1;")).status).toBe('fulfilled');
  expect((await run("import * as lib from 'lib'; const { Color: { Gren } } = lib;")).errorClass).toBe('StaticTypeError');
  expect((await run("import * as lib from 'lib'; const { Color: { Gren } = {} } = lib;")).status).toBe('fulfilled');
  expect((await run("import { Color } from 'lib'; let c := Color.Green; c = Color.Red;")).status).toBe('fulfilled');
  expect((await run("import { Color } from 'lib'; let c := Color.Green; c = 5;")).errorClass).toBe('StaticTypeError');
});

test('classes and aliases of another module', async () => {
  const run = async (lib: string, main: string) => (await observeModuleGraph({ lib, main }, 'main')).errorClass;
  const S = 'export class S { v: uint8 = 1; constructor(v: uint8 = 1) { } } export class C { static readonly T = S; }';
  for (const [setup, K] of [["import { S } from 'lib'; const K = S;", 'K'], ["import * as lib from 'lib'; const { S: K } = lib;", 'K'], ["import { C } from 'lib';", 'C.T'], ["import { S } from 'lib'; class D { static readonly T = S; }", 'D.T']] as const) {
    expect(await run(S, `${setup} new ${K}(3);`)).toBe(undefined);
    expect(await run(S, `${setup} new ${K}('x');`)).toBe('StaticTypeError');
    expect(await run(S, `${setup} const s: string = new ${K}().v;`)).toBe('StaticTypeError');
    expect(await run(S, `${setup} const s: ${K} = 'x';`)).toBe('StaticTypeError');
  }
  for (const [lib, setup, K] of [['export default uint8;', "import K from 'lib';", 'K'], ['type U = uint8; export default U;', "import K from 'lib';", 'K'], ['export type U = uint8;', "import * as lib from 'lib'; const { U: K } = lib;", 'K'],
    ['type P<T: type> = T; export const Q = P;', "import { Q } from 'lib';", 'Q.<uint8>'], ['export type P<T: type> = T;', "import { P } from 'lib'; const Q = P;", 'Q.<uint8>']] as const) {
    expect(await run(lib, `${setup} let v: ${K} = 3;`)).toBe(undefined);
    expect(await run(lib, `${setup} let v: ${K} = 300;`)).toBe('StaticTypeError');
  }
});

test('a missing qualified type member is distinct from an unknown member or a singleton', () => {
  expectStaticTypeError('function f(b: Reflect.ClassFeild) {}');
  expectStaticTypeError('class Box {} const shapes = {Box}; function f(b: shapes.Bix) {}');
  expect(evaluated('function f(b: Reflect.ClassField) {} "ok";')).toBe('ok');
  expect(evaluated('class Box {} const shapes={Box}; function f(b:shapes.Box){} f(new Box());"ok";')).toBe('ok');
  expect(evaluated('const limits={top:42}; function f(n:limits.top){} f(42);"ok";')).toBe('ok');
  expect(evaluated('const shapes={}; function f(b:shapes.Bix){} shapes.Bix=class Box{}; f(new shapes.Bix());"ok";')).toBe('ok');
  expect(evaluated('Reflect.ClassFeild=class Box{}; function f(t:Reflect.ClassFeild){} f(new Reflect.ClassFeild());"ok";')).toBe('ok');
  expect(evaluated('const shapes={get Bix(){throw 42;}}; function f(t:shapes.Bix){} "ok";')).toBe('ok');
});

test('qualified module type names fail at a missing or ambiguous export', async () => {
  const source = {
    dep: 'export class Box{} export const n=3;',
    mid: 'export * as shapes from "dep";',
    ext: 'export class Box{}',
    both: 'export * from "dep";export * from "ext";',
  };
  for (const [module, path] of [['dep', 'Bix'], ['mid', 'shapes.Bix'], ['mid', 'wrong.Box'], ['both', 'Box']]) {
    const main = `import * as ns from "${module}"; function f(v: ns.${path}) {}`;
    const result = await observeModuleGraph({ ...source, main });
    expect(result, path).toMatchObject({ status: 'rejected', errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-type-required' } });
    expect(result.bodyEntries).not.toContain('main');
  }
  const main = 'import * as ns from "mid"; function f(v:ns.shapes.Box){} f(new ns.shapes.Box());';
  expect(await observeModuleGraph({ ...source, main })).toMatchObject({ status: 'fulfilled' });
});

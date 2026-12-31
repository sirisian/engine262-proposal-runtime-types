import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/** #sec-the-type-type: a class is a value of `type`, whatever static members it has, and its members stay readable. */
const classes: readonly (readonly [string, string])[] = [
  ['no static member', 'class S { v: uint8 = 1; }'],
  ['a static field', 'class S { static count = 0; }'],
  ['a static field with a type', 'class S { static count: uint8 = 0; }'],
  ['a static method', 'class S { static make(): S { return new S(); } }'],
  ['a static accessor', 'class S { static get count(): uint8 { return 1; } }'],
  ['a static member that a type has too', "class S { static family = 'own'; }"],
  ['an inherited static member', 'class Base { static count = 0; } class S extends Base { }'],
  ['a type parameter', 'class S<T: type> { static count = 0; v: T | null = null; }'],
  ['an application of a generic class', 'class G<T: type> { static count = 0; v: T | null = null; } const S = G.<uint8>;'],
  ['a class expression', 'const S = class { static count = 0; };'],
  ['a class expression that names itself', 'const S = class Named { static count = 0; };'],
  ['a copy', 'class Base { static count = 0; } const S = Base;'],
  ['a variable', 'class Base { static count = 0; } let S = Base;'],
  ['a value class', 'value class S { static count = 0; v: uint8 = 1; }'],
  ['an abstract class', 'abstract class S { static count = 0; }'],
];

test.each(classes)('a class with %s is stored where a `type` is wanted', (_name, declaration) => {
  // What comes before, and a test of it that is true.
  const uses = [
    ['const T: type = S;', 'T === S'],
    ['let T: type = uint8; T = S;', 'T === S'],
    ['const T: type | string = S;', 'T === S'],
    ['const T: any = S;', 'T === S'],
    ['function f(T: type) { return T; }', 'f(S) === S'],
    ['function f(T: type = S) { return T; }', 'f() === S'],
    ['function f(...Ts: [].<type>) { return Ts[1]; }', 'f(uint8, S) === S'],
    ['function f(): type { return S; }', 'f() === S'],
    ['const f = (): type => S;', 'f() === S'],
    ['class C { T: type = S; }', 'new C().T === S'],
    ['class C { static T: type = S; }', 'C.T === S'],
    ['const o: { T: type } = { T: S };', 'o.T === S'],
    ['const a: [].<type> = [S];', 'a[0] === S'],
    ['const t: [type, uint8] = [S, 1];', 't[0] === S'],
    ["const m = new Map.<type, string>(); m.set(S, 'x');", "m.get(S) === 'x'"],
    ['const T: type = globalThis.none ? uint8 : S;', 'T === S'],
    ['const T := S; const U: type = T;', 'U === S'],
  ];
  for (const [setup, check] of uses) expect([setup, evaluated(`${declaration} ${setup} String(${check});`)]).toEqual([setup, 'true']);
});

test('a static member has the class for `this`, which is a value of `type`', () => {
  expect(evaluated('class S { static count = 0; static me(): type { return this; } } String(S.me() === S);')).toBe('true');
  expect(evaluated('class S { static count = 0; static me(): type { return (() => this)(); } } String(S.me() === S);')).toBe('true');
  expect(evaluated('class S { static count: uint8 = 3; static read(): uint8 { return this.count; } } String(S.read());')).toBe('3');
  expectStaticTypeError('class S { static count: uint8 = 3; static read(): string { return this.count; } }');
  // An instance is not one.
  expectStaticTypeError('class S { count = 0; me(): type { return this; } }');
});

test('the members stay readable, with their types', () => {
  expect(evaluated('class S { static count: uint8 = 3; static twice(n: uint8): uint8 { return n * 2; } } String(S.count) + S.twice(4);')).toBe('38');
  expect(evaluated('class S { static count: uint8 = 3; } const T := S; T.count = 4; String(S.count);')).toBe('4');
  expect(evaluated('interface Counts { count: number; } class S { static count: number = 3; } const c: Counts = S; const both: Counts & type = S; String(c.count) + both.count;')).toBe('33');
  expectStaticTypeError("class S { static count: uint8 = 3; } S.count = 'x';");
  expectStaticTypeError("class S { static count: uint8 = 3; } const T := S; T.count = 'x';");
  expectStaticTypeError("class S { static twice(n: uint8): uint8 { return n; } } S.twice('x');");
  expectStaticTypeError('class S { static count: uint8 = 3; } const s: string = S.count;');
});

test('a class is still no value of another type', () => {
  expectStaticTypeError('class S { static count = 0; } const x: S = S;');
  expectStaticTypeError('class S { static count = 0; } const x: uint8 = S;');
  expectStaticTypeError('class S { static count = 0; } const x: { count: string } = S;');
});

test('an object that only looks like a class is not a type', () => {
  expectStaticTypeError('const S: { count: number } = { count: 0 }; const T: type = S;');
  expectStaticTypeError('const T: type = { count: 0 };');
  expectThrownKind('const S = { count: 0 }; const T: type = S;', 'TypeError');
  expectStaticTypeError('function S() { } S.count = 0; const T: type = S;');
});

test('a class of another module', async () => {
  const lib = 'export class S { static count = 0; } export default class { static count = 0; } export const f = (T: type): type => T;';
  const run = async (main: string) => (await observeModuleGraph({ lib, main }, 'main')).status;
  expect(await run("import { S } from 'lib'; const T: type = S; if (T !== S) throw 1;")).toBe('fulfilled');
  expect(await run("import S from 'lib'; const T: type = S; if (T !== S) throw 1;")).toBe('fulfilled');
  expect(await run("import * as lib from 'lib'; const T: type = lib.S; if (T !== lib.S) throw 1;")).toBe('fulfilled');
  expect(await run("import { S, f } from 'lib'; if (f(S) !== S) throw 1;")).toBe('fulfilled');
  expect(await run("import { f } from 'lib'; class S { static count = 0; } if (f(S) !== S) throw 1;")).toBe('fulfilled');
});

test('what the language calls on a class is what its static members declare', () => {
  const counting = 'class Counting { static *[Symbol.iterator](): Generator.<uint8, void, void> { yield 1; yield 2; } }';
  expect(evaluated(`${counting} let sum: number = 0; for (const n of Counting) sum += Number(n); String(sum);`)).toBe('3');
  expectStaticTypeError(`${counting} for (const n of Counting) { const text: string = n; }`);
  expectStaticTypeError('class Fixed { static [Symbol.iterator]: uint8 = 1; } let sum: number = 0; for (const n of Fixed) sum += 1;');
  expect(evaluated('class Even { static [Symbol.customMatcher](n: any): [uint8] { return [7]; } } const half: uint8 = match (4) { when Even(let h): h; default: 0; }; String(half);')).toBe('7');
  expectStaticTypeError('class Even { static [Symbol.customMatcher](n: any): [uint8] { return [7]; } } const half: string = match (4) { when Even(let h): h; default: "none"; };');
});

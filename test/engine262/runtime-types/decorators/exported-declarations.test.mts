import { expect, test } from 'vitest';
import { expectEarlyError } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-decorators: an exported declaration means what it means without `export`.
// Each form of declaration can be exported, its decorators can stand on either
// side of the keyword, and each of them runs once.

const LOG = "export const log = []; export function d(c) { log.push(c.kind + ' ' + String(c.name)); }";
/** Run a module that declares things decorated with `d`, and one that imports it. */
const observed = async (api: string, main: string) => {
  const result = await observeModuleGraph({ log: LOG, api: `import { d, log } from "log"; ${api}`, main });
  return { status: result.status, error: result.errorClass, diagnostic: result.diagnostic };
};
const fine = { status: 'fulfilled', error: undefined, diagnostic: undefined };
const check = (expression: string) => `if (!(${expression})) { throw new Error('unexpected'); }`;

test.each([
  ['a function', 'function f(): string { return "f"; }', 'Function f', 'f() === "f"'],
  ['a generator', 'function* f(): Generator.<string, void, void> { yield "f"; }', 'Function f', '[...f()][0] === "f"'],
  ['an async function', 'async function f(): Promise.<string, any> { return "f"; }', 'Function f', 'f() instanceof Promise'],
  ['an async generator', 'async function* f(): AsyncGenerator.<string, void, void> { yield "f"; }', 'Function f', 'typeof f().next === "function"'],
  ['a class', 'class f { m(): string { return "f"; } }', 'Class f', 'new f().m() === "f"'],
  ['a value class', 'value class f { x: uint8 = 1; }', 'Class f', 'new f().x === 1'],
  ['an enum', 'enum f: uint8 { A, B }', 'Enum f', 'f.B !== f.A'],
  ['a constant', 'const f: uint8 = 3;', 'Const f', 'f === 3'],
  ['a variable', 'let f: uint8 = 3;', 'Let f', 'f === 3'],
])('the decorator of %s runs once wherever it stands', async (_, declaration, entry, uses) => {
  const ran = check(`log.join() === ${JSON.stringify(entry)}`);
  expect(await observed(`@d ${declaration} ${ran}`, 'import "api";'), 'not exported').toMatchObject(fine);
  for (const api of [`@d export ${declaration}`, `export @d ${declaration}`]) {
    expect(await observed(`${api} ${ran}`, `import { f } from "api"; import { log } from "log"; ${ran} ${check(uses)}`), api).toMatchObject(fine);
  }
  expect(await observed(`export ${declaration}`, `import { f } from "api"; import { log } from "log"; ${check('log.length === 0')} ${check(uses)}`)).toMatchObject(fine);
});

test('an exported enum has its type and its values in an importer', async () => {
  const api = 'export enum Color: uint8 { Red, Green, Blue }';
  expect(await observed(api, `import { Color } from "api"; const c: Color = Color.Green; ${check('uint8(c) === 1')} ${check('[...Color.keys()].length === 3')}`)).toMatchObject(fine);
  expect((await observed(api, 'import { Color } from "api"; const c: Color = "Green";')).diagnostic).toBeDefined();
  expect((await observed(api, 'import { Color } from "api"; Color.Purple;')).diagnostic).toBeDefined();
});

test.each([
  ['a function', 'function f() { return "f"; }', '() === "f"'],
  ['a function without a name', 'function () { return "f"; }', '() === "f"'],
  ['a generator without a name', 'function* () { yield "f"; }', '().next().value === "f"'],
  ['an async function without a name', 'async function () { return "f"; }', '() instanceof Promise'],
  ['a class', 'class f { static m() { return "f"; } }', '.m() === "f"'],
  ['a class without a name', 'class { static m() { return "f"; } }', '.m() === "f"'],
])('and so does the decorator of a default export: %s', async (_, declaration, uses) => {
  for (const api of [`@d export default ${declaration}`, `export default @d ${declaration}`]) {
    expect(await observed(api, `import f from "api"; import { log } from "log"; ${check('log.length === 1')} ${check(`f${uses}`)}`), api).toMatchObject(fine);
  }
});

test('what a decorator returns replaces the exported function', async () => {
  const api = "function twice(c) { const { type: run } = c; return () => run() + run(); } ";
  for (const declaration of ['@twice export function f() { return "f"; }', 'export @twice function f() { return "f"; }']) {
    expect(await observed(api + declaration, `import { f } from "api"; ${check('f() === "ff"')}`)).toMatchObject(fine);
  }
  expect(await observed(`${api}@twice export default function () { return "f"; }`, `import f from "api"; ${check('f() === "ff"')}`)).toMatchObject(fine);
});

test.each([
  '@d export var v = 1;', '@d export type T = uint8;', '@d export interface I { x: uint8; }', 'const v = 1; @d export { v };', '@d export * from "log";', '@d export default 1 + 1;',
  'export @d var v = 1;', 'export @d type T = uint8;', 'export @d interface I { x: uint8; }',
])('nothing is there to decorate in `%s`', async (api) => {
  expect(await observed(api, 'import "api";')).toMatchObject({ status: 'rejected', error: 'SyntaxError' });
});

test.each(['class C { }', 'function f() { }', 'const v = 1;', 'let v = 1;', 'enum E: uint8 { A }', 'async function f() { }', 'function* f() { }'])('a list on both sides of `export` is a Syntax Error: %s', async (declaration) => {
  expect(await observed(`@d export @d ${declaration}`, 'import "api";')).toMatchObject({ status: 'rejected', error: 'SyntaxError' });
});
test('and so is one around `default`', async () => {
  for (const declaration of ['class { }', 'function () { }', 'function f() { }']) {
    expect(await observed(`@d export default @d ${declaration}`, 'import "api";')).toMatchObject({ status: 'rejected', error: 'SyntaxError' });
  }
});

test('an enum has no default export and no export in a script', async () => {
  expect(await observed('export default enum E: uint8 { A }', 'import "api";')).toMatchObject({ status: 'rejected', error: 'SyntaxError' });
  expectEarlyError('export enum E: uint8 { A }', 'SyntaxError');
});

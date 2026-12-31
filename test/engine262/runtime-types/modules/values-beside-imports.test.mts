import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/** What a module exports has in the module that imports it the contract that it was declared with. */
const run = async (dep: string, main: string, beside = ''): Promise<{ errorClass?: string, status?: string }> => observeModuleGraph({
  dep, main: `${main.replace('from dep', 'from "dep"')} const zero: uint8 = 0; function same(a: any, b: any): void { if (String(a) !== b) throw new Error(String(a)); } ${beside}`,
});

test('a literal beside an imported bigint is one', async () => {
  const dep = `export const b: bigint = 3n; export default b; export function get(): bigint { return 3n; } export const copy = b; export const made = bigint(3); export const fn = (): bigint => 3n;
    export const { d }: { d: bigint } = { d: 3n }; export let v: bigint = 3n; export const o: { x: bigint } = { x: 3n }; export const plain = 3n; export function un() { return 3n; }`;
  const imports = 'import standard, { b, get, copy, made, fn, d, v, o, plain, un } from dep; import * as all from "dep";';
  for (const value of ['b', 'standard', 'get()', 'copy', 'made', 'fn()', 'd', 'v', 'o.x', 'all.b', 'all.get()', 'all.copy', 'all.o.x', 'all.default']) {
    expect(await run(dep, imports, `same(${value} * 2, "6"); same(2 + ${value}, "5"); same(${value} === 3, "true");`), value).toMatchObject({ status: 'fulfilled' });
    expect((await run(dep, imports, `${value} * 2.5;`)).errorClass, value).toBe('StaticTypeError');
  }
  // As in one source text, a value whose type nothing states stays with JavaScript.
  for (const value of ['plain', 'un()', 'all.plain']) expect((await run(dep, imports, `${value} * 2;`)).errorClass, value).toBe('TypeError');
});

test('a symbol key of a type that an imported function takes', async () => {
  const dep = `export const key = Symbol(); export type T = { [key]: number }; export function f(x: { [key]: number }): number { return x[key]; }
    export function g(x: T): number { return x[key]; } export const h = (x: { [key]: number }): number => x[key]; export function make(): { [key]: number } { return { [key]: 1 }; }`;
  for (const call of ['f({ [key]: 1 })', 'g({ [key]: 1 })', 'h({ [key]: 1 })', 'f(make())', 'make()[key]']) {
    expect(await run(dep, 'import { key, f, g, h, make } from dep;', `same(${call}, "1");`), call).toMatchObject({ status: 'fulfilled' });
  }
  for (const call of ['f({ [key]: "s" })', 'g({ [key]: "s" })', 'h({ [Symbol.iterator]: 1 })']) {
    expect((await run(dep, 'import { key, f, g, h, make } from dep;', `${call};`)).errorClass, call).toBe('StaticTypeError');
  }
});

test('what an import expects of an expression selects its result', async () => {
  const dep = `export type Mask = boolean32x4; export function take(m: boolean32x4): string { return 'taken'; } export class C { m: boolean32x4; constructor(m: boolean32x4) { this.m = m; } take(m: boolean32x4): string { return 'taken'; } }
    export interface Holds { m: boolean32x4 } export function byte(n: uint8): uint8 { return n; } export type Byte = uint8;`;
  const imports = 'import { Mask, take, C, Holds, byte, Byte } from dep;';
  const lanes = `const a: float32x4 = float32x4(1, 2, 3, 4); const b: float32x4 = float32x4(4, 3, 2, 1); const wide: boolean32x4 = a < b;
    function either(): uint8 { return 1; } function either(): string { return 's'; } `;
  for (const use of ['same(take(a < b), "taken");', 'const m: Mask = a < b; same(m === wide, "true");', 'function f(): Mask { return a < b; } same(f() === wide, "true");', 'same(new C(a < b).take(a < b), "taken");',
    'const h: Holds = { m: a < b }; same(h.m === wide, "true");', 'same(byte(either()), "1");', 'const n: Byte = either(); same(n, "1");']) {
    expect(await run(dep, imports, lanes + use), use).toMatchObject({ status: 'fulfilled' });
  }
  for (const use of ['const m = a < b;', 'const r = either();']) expect((await run(dep, imports, lanes + use)).errorClass, use).toBe('StaticTypeError');
});

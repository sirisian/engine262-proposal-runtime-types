import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-explicit-conversion, #sec-type-object-opacity: a type alias that a module imports
 * names the same Type Object as in the module that declares it. A call converts to its type,
 * and a library function that takes a function can take it.
 */
const dep = `export type U = uint8; export type Brand = uint32.<{ brand: 'id' }>; export type G<T: type> = T; export type Lanes = vector.<float32, 3>;
  export type Runs = Composite.<[...[].<1>, ...[].<2>]>; export type Small = uint8 where this < 10;
  export class V { x: uint8 = 0; } export type W = V; export class P { x = 0; } export type Q = P; export class Box<T: type> { v: T; } export type B = Box.<uint8>;`;
const head = `import { U, Brand, G, Lanes, Runs, Small, V, W, P, Q, B } from "dep"; import * as all from "dep"; const zero: uint8 = 0;
  function same(a: any, b: any): void { if (String(a) !== b) throw new Error(String(a)); } `;
const gives = async (expression: string, value: string): Promise<void> => {
  expect(await observeModuleGraph({ dep, main: `${head}same(${expression}, ${JSON.stringify(value)});` }), expression).toMatchObject({ status: 'fulfilled' });
};
const refused = async (body: string, rule: string): Promise<void> => {
  const result = await observeModuleGraph({ dep, main: head + body });
  expect(result, body).toMatchObject({ errorClass: 'StaticTypeError', diagnostic: { rule } });
  expect(result.bodyEntries).not.toContain('main');
};

test('a call of an imported alias converts', async () => {
  for (const [call, value] of [['U(300)', '44'], ['all.U(300)', '44'], ['U?.(300)', '44'], ['Brand(7)', '7'], ['G.<uint8>(300)', '44'], ['Lanes(1, 2, 3)', '(1, 2, 3)'],
    ['Runs([1, 1, 2]) === Composite([1, 1, 2])', 'true'], ['Small(5)', '5'], ['W({ x: 30 }).x', '30'], ['W?.({ x: 30 }).x', '30'], ['V?.({ x: 30 }).x', '30'], ['B({ v: 3 }).v', '3'],
    ['new W().x', '0'], ['Reflect.typeOf(Brand((7 := uint32)) + Brand((1 := uint32))) === Brand', 'true']]) await gives(call!, value!);
  await refused('const s: string = U(300);', 'rt-assignability');
  await refused('const s: string = U?.(300);', 'rt-assignability');
  await refused('W({ x: "s" });', 'rt-explicit-conversion');
  await refused('W?.({ x: "s" });', 'rt-explicit-conversion');
  await refused('Q?.({ x: 3 });', 'rt-not-callable');
});

test('a library function takes an imported alias for the conversion', async () => {
  for (const [call, value] of [['[300, 1].map(U)', '44,1'], ['[300, 1].map(all.U)', '44,1'], ['[300, 1].map(uint8)', '44,1'], ['Array.from([300], U)', '44'], ['Iterator.from([300]).map(U).toArray()', '44'],
    ['[0, 256, 3].filter(U)', '3']]) await gives(call!, value!);
  await gives('(() => { const T = U; return [300].map(T); })()', '44');
  await gives('(() => { Promise.resolve(300).then(U); new Set.<number>([300]).forEach(U); return "taken"; })()', 'taken');
  // It isn't a value of a function type, and what a variable of `type` holds isn't known to convert.
  await refused('function take(f: (x: number) => uint8): void { } take(U);', 'rt-assignability');
  await refused('const f: (x: number) => uint8 = U;', 'rt-assignability');
  await refused('const s: string = U;', 'rt-assignability');
  await refused('function f(t: type) { return t(300); }', 'rt-not-callable');
});

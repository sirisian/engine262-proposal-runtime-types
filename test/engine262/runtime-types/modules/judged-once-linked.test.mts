import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-module-type-checking-order: a type error is reported before linking only where no
 * import can decide it. An item that depends on an import is judged once the module is linked.
 */
const dep = `export function fail(message: string): never { throw new RangeError(message); } export function make(): uint8 { return 5; } export function maybe(): uint8 | null { return 5; }
  export class Store { items: [].<uint8> = []; get tag(): uint8 | string { return ''; } } export const five: uint8 = 5; export function table(): Map.<string, uint8> { return new Map([['a', 1]]); }
  export class Box<out T: type> { readonly x: T; } export class Sink<in T: type> { m(x: T): void { } } export class Cell<T: type> { x: T; }
  export interface Source<out T: type> { readonly value: T; } export type Boxed<out T: type> = { readonly value: T }; export class Kinds<F<_>: type> { get() { return F.<64>; } }`;
const observed = (main: string) => observeModuleGraph({ dep, main });
const runs = async (main: string): Promise<void> => {
  expect(await observed(main), main).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'main'] });
};
/** Refused before anything runs, and before _dep_ is loaded where no import can decide it. */
const refused = async (main: string, rule: string, loaded = ['main', 'dep']): Promise<void> => {
  expect(await observed(main), main).toMatchObject({ errorClass: 'StaticTypeError', diagnostic: { rule }, bodyEntries: [], loaded });
};

test('a call of an imported function that never returns', async () => {
  const f = (test: string) => `import { fail } from "dep"; function f(c: any, s: string | null): string { c(); ${test} return s; } if (f(() => 1, "a") !== "a") throw new Error();`;
  for (const test of ['if (s === null) fail("no s");', 'if (s === null) { fail("no s"); }', 's ?? fail("no s");', 'if (!(s is string)) fail("no s");']) await runs(f(test));
  await runs('import * as ns from "dep"; function f(s: string | null): string { if (s === null) ns.fail("no s"); return s; } f("a");');
  await runs('import { fail } from "dep"; class C { s: string | null = "a"; get(): string { if (this.s === null) fail("no s"); return this.s; } } new C().get();');
  // Here no import is mentioned, so that this is known at once.
  await refused(f('if (s === null) c("no s");'), 'rt-assignability', ['main']);
});

test('a store of what an imported function gives', async () => {
  for (const [names, value] of [['make', 'make()'], ['five', 'five'], ['Store', 'new Store().items.length := uint8']]) {
    await runs(`import { ${names} } from "dep"; let n: uint8 | null = null; function get(): uint8 { if (n === null) n = (${value}); return n; } get();`);
    await runs(`import { ${names} } from "dep"; class C { n: uint8 | null = null; get(): uint8 { if (this.n === null) this.n = (${value}); return this.n; } } new C().get();`);
  }
  await runs('import { table } from "dep"; let cache: Map.<string, uint8> | null = null; function get(): Map.<string, uint8> { if (cache === null) { cache = table(); } return cache; } get().get("a");');
  await runs('import { table } from "dep"; function open() { return table(); } let cache: Map.<string, uint8> | null = null; function get(): Map.<string, uint8> { cache ??= open(); return cache; } get().get("a");');
  await refused('import { maybe } from "dep"; let n: uint8 | null = null; function get(): uint8 { if (n === null) n = maybe(); return n; }', 'rt-assignability');
});

test('what an imported class or type declares', async () => {
  await runs('import { Store } from "dep"; function f(x: Store): void { if (x is { tag: uint8 }) { if (x.tag is string) { } } }');
  for (const type of ['Box.<T>', 'all.Box.<T>', 'Source.<T>', 'Boxed.<T>', 'Box.<Box.<T>>', '(x: Sink.<T>) => void']) {
    await runs(`import { Box, Source, Boxed, Sink } from "dep"; import * as all from "dep"; class C<out T: type> { readonly x: ${type}; } interface I<out T: type> { readonly x: ${type}; }`);
  }
  for (const type of ['Cell.<T>', 'Sink.<T>', '(x: Box.<T>) => void']) {
    const result = await observed(`import { Box, Cell, Sink } from "dep"; class C<out T: type> { readonly x: ${type}; }`);
    expect(result, type).toMatchObject({ errorClass: 'SyntaxError', bodyEntries: [] });
  }
  await runs('import { Kinds } from "dep"; if (new Kinds.<rational>().get() !== rational64) throw new Error();');
});

test('an item that no import reaches is judged at once', async () => {
  const wrong = 'function g(): uint8 { return "s"; }';
  for (const item of ['', 'const n = five;', 'function f(): uint8 { return five; }', 'class C { five: string = ""; }']) await refused(`import { five } from "dep"; ${wrong} ${item}`, 'rt-assignability', ['main']);
  await refused('import { five } from "dep"; function f(five: string): uint8 { return five; } const n = five;', 'rt-assignability', ['main']);
  // An item reaches an import through the declarations that it names, and through a variable that it shares.
  for (const main of ['import { five } from "dep"; const n = five; function g(): string { return n; }', 'import { five } from "dep"; function f() { return five; } function g(): string { return f(); }',
    'import { five } from "dep"; let n: uint8 | string = 1; function f(): void { n = five; } function g(): symbol { return n; }', 'import { Box } from "dep"; class D { b: Box.<uint8> | null = null; } function g(d: D): string { return d; }']) {
    expect(await observed(main), main).toMatchObject({ errorClass: 'StaticTypeError', bodyEntries: [], loaded: ['main', 'dep'] });
  }
});

test('an imported constant that names a class or another type', async () => {
  const more = 'export class Pair<T: type> { a: T; } export const Bytes = Pair.<uint8>; export type Two = [2].<uint8>; export class V { x: uint8 = 3; } export type W = V;';
  const run = (main: string) => observeModuleGraph({ dep: more, main: `import { Bytes, Two, V, W } from "dep"; import * as all from "dep"; ${main}` });
  for (const use of ['Bytes({ a: 3 }).a', 'all.Bytes({ a: 3 }).a', 'new Bytes().a + 3', 'make(W).x', 'make(V).x', 'pair(Two).length + 1']) {
    expect(await run(`function make(k: new () => V): V { return new k(); } function pair(k: new () => Two): Two { return new k(); } const r: any = ${use}; if (String(r) !== "3") throw new Error(String(r));`), use)
      .toMatchObject({ status: 'fulfilled' });
  }
  expect(await run('Bytes({ a: "s" });')).toMatchObject({ errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-explicit-conversion' } });
  expect(await run('Bytes();')).toMatchObject({ errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-declared-call' } });
});

import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-constant-arguments: a call of an imported function is judged as a call
 * of a local one is, by the declaration that the import resolves to
 * (#sec-iscompiletimeevaluable). A module that can assign another function to
 * the binding leaves the clause to the run time.
 */
const observed = (main: string, library: string, relay?: string) => observeModuleGraph({ main, library, ...(relay ? { relay } : {}) });
const refused = async (main: string, library: string, relay?: string, rule = 'rt-where-unsatisfied'): Promise<void> => {
  expect(await observed(main, library, relay), main).toMatchObject({ status: 'rejected', errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const runs = async (main: string, library: string, relay?: string): Promise<void> => {
  const result = await observed(main, library, relay);
  expect(result, main).toMatchObject({ status: 'fulfilled' });
  expect(result.bodyEntries.at(-1)).toBe('main');
};
const refusedAtRuntime = async (main: string, library: string): Promise<void> => {
  const result = await observed(main, library);
  expect(result, main).toMatchObject({ status: 'rejected', errorClass: 'TypeError' });
  expect(result.bodyEntries).toContain('main');
};
const f = 'export function f(x: uint8): string where x > 10 { return "f"; }';
const C = 'export class C { constructor(x: uint8) where x > 10 {} static s(x: uint8): string where x > 10 { return "s"; } }';

test('a call of an imported function is judged by the clause of its declaration', async () => {
  for (const [form, library, relay] of [
    [(x: string) => `import { f } from "library"; f(${x});`, f],
    [(x: string) => `import { f as g } from "library"; g(${x});`, f],
    [(x: string) => `import * as library from "library"; library.f(${x});`, f],
    [(x: string) => `import { f } from "library"; const g = f; g(${x});`, f],
    [(x: string) => `import f from "library"; f(${x});`, 'export default function f(x: uint8): string where x > 10 { return "f"; }'],
    [(x: string) => `import { g } from "relay"; g(${x});`, f, 'export { f as g } from "library";'],
    [(x: string) => `import { library } from "relay"; library.f(${x});`, f, 'export * as library from "library";'],
    [(x: string) => `import { f } from "library"; f(${x});`, 'export const f = function (x: uint8): string where x > 10 { return "f"; };'],
    [(x: string) => `import { f } from "library"; f("a"); f(${x});`, `${f.replace('export ', '')} function f(x: string): string { return x; } export { f };`],
  ] as const) {
    await refused(form('5'), library, relay);
    await runs(form('15'), library, relay);
  }
});

test('and so is every other use of a class that is imported', async () => {
  for (const form of [
    (x: string) => `new C(${x});`,
    (x: string) => `C.s(${x});`,
    (x: string) => `const c: C = ${x};`,
    (x: string) => `class D extends C { constructor() { super(${x}); } } new D();`,
    (x: string) => `class D extends C {} new D(${x});`,
  ]) {
    await refused(`import { C } from "library"; ${form('5')}`, C);
    await runs(`import { C } from "library"; ${form('15')}`, C);
  }
  await refused('import * as library from "library"; new library.C(5);', C);
  await refused('import { M } from "library"; new M().m(5);', 'export class M { m(x: uint8): string where x > 10 { return "m"; } }');
});

test('a module that can replace the function leaves its clause to the run time', async () => {
  const main = 'import { f } from "library"; f(5);';
  await runs(main, `${f} f = (x: uint8): string => "other";`);
  await runs('import { f, swap } from "library"; swap(); f(5);', `${f} export function swap(): void { f = (x: uint8): string => "other"; }`);
  await runs(main, `function other(target: any, context: any): any { return (x: uint8): string => "other"; } @other ${f}`);
  await runs('import { C } from "library"; new C(5);', `${C} C = class { constructor(x: uint8) {} };`);
  // A local function of the name is the one that is called.
  await runs('import { f } from "library"; { const f = (x: uint8): string => "own"; f(5); }', f);
  // A parameter that shares the name of its function says nothing of the binding.
  await runs(main, 'export function f(f: uint8): string where f > 10 { return "f"; } f = (x: uint8): string => "other";');
  await refused(main, 'export function f(f: uint8): string where f > 10 { return "f"; }');
});

test('each constant is read in the module that writes it', async () => {
  const E = (a: number): string => `enum E: uint8 { a = ${a} } `;
  // The argument is an enumerator of the caller's enumeration, the clause and a default read the callee's.
  await runs(`import { f } from "library"; ${E(1)} f(E.a);`, `${E(2)} export function f(x: uint8): string where x !== E.a { return "f"; }`);
  await refused(`import { f } from "library"; ${E(2)} f(E.a);`, 'export function f(x: uint8): string where x !== 2 { return "f"; }');
  await runs(`import { f } from "library"; ${E(1)} f();`, `${E(2)} export function f(x: uint8 = E.a): string where x !== 1 { return "f"; }`);
  await runs('import { f } from "library"; const K = 20; f(K); f(...[K]);', `const K = 5; ${f}`);
  await refused('import { f } from "library"; const K = 5; f(K);', `const K = 20; ${f}`);
  await runs('import { f } from "library"; const K = 20; f([K]);', 'const K = 5; export function f(x: [].<uint8>): string where x[0] > 10 { return "f"; }');
  await refused('import { f } from "library"; const K = 5; f([K]);', 'const K = 20; export function f(x: [].<uint8>): string where x[0] > 10 { return "f"; }');
  await runs('import { f } from "library"; f();', 'const K: uint8 = 250; export function f(x: uint8 = K): string where x + 10 === 4 { return "f"; }');
  // A numeric constant that is imported is exact, as it is where it is declared.
  await refused('import { f, K } from "library"; f(K);', `export const K = 5; ${f}`);
  await runs('import { K } from "library"; function g(x: uint64): string where x % 2 === 1 { return "g"; } g(K);', 'export const K = 9007199254740993;');
});

test('an object that a module exports can be changed by any other', async () => {
  const R = 'type R = { n: uint8 } where this.n > 6; ';
  const main = (declaration: string): string => `import { change } from "library"; ${R} ${declaration} change(); const r: R = o;`;
  await runs(main('export const o = { n: 5 };'), 'import { o } from "main"; export function change(): void { o.n = 7; }');
  await runs(main('const o = { n: 5 }; export { o as p };'), 'import { p } from "main"; export function change(): void { p.n = 7; }');
  await refused(main('const o = { n: 5 };'), 'export function change(): void {}', undefined, 'rt-assignability');
});

test('a clause that reaches an object of its module is evaluated when the call runs', async () => {
  const limit = 'const o: { limit: uint8 } = { limit: 10 }; export function lower(): void { o.limit = 3; } ';
  const main = 'import { f, lower } from "library"; lower(); f(5);';
  await runs(main, `${limit} export function f(x: uint8): string where x > o.limit { return "f"; }`);
  await runs(main, `${limit} function above(x: uint8): boolean { return x > o.limit; } export function f(x: uint8): string where above(x) { return "f"; }`);
  await runs('import { C, lower } from "library"; lower(); new C(5);', `${limit} export class C { constructor(x: uint8) where x > o.limit {} }`);
  await runs('import { I, make, lower } from "library"; const i: I = make(); lower(); i.m(5);',
    `${limit} export interface I { m(x: uint8): string where x > o.limit; } class K implements I { m(x: uint8): string { return "m"; } } export function make(): I { return new K(); }`);
  await runs('import { f, lower } from "library"; lower(); f(5);', 'let limit: uint8 = 10; export function lower(): void { limit = 3; } export function f(x: uint8): string where x > limit { return "f"; }');
  // Judging the call does not run what the clause does.
  await runs('import { f, log } from "library"; f(15); if (log.length !== 1) throw new Error("run twice");',
    'export const log: [].<uint8> = []; export function f(x: uint8): string where (log.push(x), x > 10) { return "f"; }');
  // What cannot change is read in the module.
  await refused('import { f } from "library"; f(5);', 'const limit: uint8 = 10; export function f(x: uint8): string where x > limit { return "f"; }');
  await refused('import { f } from "library"; f(5);', 'const limit: uint8 = 10; function above(x: uint8): boolean { return x > limit; } export function f(x: uint8): string where above(x) { return "f"; }');
  await refused('import { f } from "library"; f(5);', 'enum E: uint8 { limit = 10 } export function f(x: uint8): string where x > E.limit { return "f"; }');
});

test('a clause that the program can only evaluate at the call is left to it', async () => {
  await refusedAtRuntime('import { f } from "library"; const x: any = 5; f(x);', f);
  await refusedAtRuntime('import { o } from "library"; o.f(5);', 'export const o = { f(x: uint8): string where x > 10 { return "f"; } };');
  await runs('import { o } from "library"; o.f(5);', 'export const o = { f(x: uint8): string where x > 10 { return "f"; } }; o.f = (x: uint8): string => "other";');
});

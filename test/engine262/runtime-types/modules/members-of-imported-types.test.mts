import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-object-types, #sec-type-errors: a member of an interface or a class is
 * declared before the module is linked. Where its type is one that the module
 * imports, that is known later, and nothing is judged by it until then.
 */
const dep = `export class A { name: string = 'a'; } export default A;
  export interface I { y: uint8; } export interface G<X: type> { g: X; }
  export type T = { x: uint8 }; export type U = uint8 | string; export type N = uint8; export enum E { P, Q }
  export class Box<X: type> { v: X; constructor(v: X) { this.v = v; } }`;
const observed = (main: string, more: Record<string, string> = {}) => observeModuleGraph({ dep, ...more, main });
const runs = async (main: string, more?: Record<string, string>): Promise<void> => {
  expect(await observed(main, more), main).toMatchObject({ status: 'fulfilled' });
};
const refused = async (main: string, rule: string, more?: Record<string, string>): Promise<void> => {
  const result = await observed(main, more);
  expect(result, main).toMatchObject({ errorClass: 'StaticTypeError', diagnostic: { rule } });
  expect(result.bodyEntries).not.toContain('main');
};

test.each([
  ['a class', '{ A }', 'A', 'new A()'], ['a default class', 'D', 'D', 'new D()'], ['a renamed class', '{ A as Z }', 'Z', 'new Z()'],
  ['a member of a namespace', '* as all', 'all.A', 'new all.A()'], ['an interface', '{ I }', 'I', '{ y: 1 }'], ['an alias', '{ T }', 'T', '{ x: 1 }'],
  ['a union', '{ U }', 'U', '1'], ['an enum', '{ E }', 'E', 'E.P'], ['a generic class', '{ Box }', 'Box.<uint8>', 'new Box.<uint8>(1)'],
  ['a type or null', '{ A }', 'A | null', 'null'], ['an array', '{ A }', '[].<A>', '[new A()]'],
])('an interface with a member of %s', async (_, imported, type, value) => {
  const head = `import ${imported} from "dep"; interface B { m: ${type}; k: string; } `;
  await runs(`${head}const b: B = { m: ${value}, k: "x" }; function f(b: B): string { return b.k; } f({ m: ${value}, k: "x" }); function g(): B { return { m: ${value}, k: "x" }; } g();`);
  await refused(`${head}function g(): B { return { m: true, k: "x" }; }`, 'rt-assignability');
  await refused(`${head}function g(): B { return { k: "x" }; }`, 'rt-required-member');
  await refused(`${head}function f(b: B): void { const s: symbol = b.m; }`, 'rt-assignability');
});

test('an interface that extends one, and a class that implements one', async () => {
  await runs('import { I } from "dep"; interface D extends I { k: string; } function f(): D { return { y: 1, k: "" }; } f();');
  await refused('import { I } from "dep"; interface D extends I { k: string; } function f(): D { return { k: "" }; }', 'rt-required-member');
  await runs('import { G } from "dep"; interface D extends G.<uint8> { k: string; } function f(): D { return { g: 1, k: "" }; } f();');
  await runs('import { A } from "dep"; interface B { m: A; } interface D extends B { k: string; } function f(): D { return { m: new A(), k: "" }; } f();');
  await runs('import { A } from "dep"; interface B { m: A; } class C implements B { m: A = new A(); } const b: B = new C();');
  await refused('import { A } from "dep"; interface B { m: A; } class C implements B { m: uint8 = 1; }', 'rt-implements-contract');
  await runs('import { A } from "dep"; interface B { k: string; } partial interface B { m: A; } function f(): B { return { m: new A(), k: "" }; } f();');
});

test('and one that others name', async () => {
  await runs('import { A } from "dep"; interface P { q: Q | null; at: A; } interface Q { p: P; } function f(): Q { return { p: { q: null, at: new A() } }; } f();');
  await refused('import { A } from "dep"; interface P { q: Q | null; at: A; } interface Q { p: P; } function f(): Q { return { p: { q: null, at: 5 } }; }', 'rt-assignability');
  await runs('import { A } from "dep"; interface M { [k: string]: A; } function f(): M { return { x: new A() }; } f();');
  await refused('import { A } from "dep"; interface M { [k: string]: A; } function f(): M { return { x: 5 }; }', 'rt-assignability');
  const b = { b: 'import { A } from "dep"; export interface B { m: A; k: string; } export function make(): B { return { m: new A(), k: "x" }; }' };
  await runs('import { B, make } from "b"; import { A } from "dep"; function f(): B { return { m: new A(), k: "" }; } const x: B = make(); f();', b);
  await refused('import { B } from "b"; function f(): B { return { m: 5, k: "" }; }', 'rt-assignability', b);
});

test('a class with a field of an imported type', async () => {
  await runs('import { A } from "dep"; interface B { m: any; } class C implements B { m: A = new A(); } const b: B = new C();');
  await runs('import { N } from "dep"; interface B { m: uint8; } class C implements B { m: N = 1; } const b: B = new C(); const o: { m: uint8 } = new C();');
  await runs('import { N } from "dep"; interface B { m: uint8; } class C { m: N = 1; } function f(b: B): uint8 { return b.m; } f(new C());');
  await runs('import { A } from "dep"; interface B { readonly m: { name: string }; } class C implements B { m: A = new A(); } const b: B = new C(); const s: string = b.m.name;');
  await runs('import { E } from "dep"; interface B { m: any; k: string; } class C implements B { m: E = E.Q; k: string = "x"; } const b: B = new C();');
  await refused('import { N } from "dep"; interface B { m: string; } class C implements B { m: N = 1; }', 'rt-implements-contract');
  await refused('import { N } from "dep"; interface B { m: uint8; k: string; } class C implements B { m: N = 1; }', 'rt-implements-contract');
  await refused('import { N } from "dep"; interface B { m: string; } class C { m: N = 1; } const b: B = new C();', 'rt-assignability');
  await refused('import { E } from "dep"; interface B { m: string; } class C implements B { m: E = E.Q; }', 'rt-implements-contract');
});

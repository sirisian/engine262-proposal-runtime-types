import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-narrowing-flow: a test of a variable that a module imports, or of a member of a
 * module namespace, holds as a test of any other place does. The module that exports it
 * can store to it in any call, so a call ends what was proved, and it can be tested again.
 */
const dep = `export class A { name: string = 'a'; } export let current: A | null = null; export function set(a: A | null): void { current = a; }
  export const fixed: A | null = new A(); export const text: string | null = 'text'; export const count: uint8 | undefined = 5;
  export const o: { p: A | null, q: { r: string | null } } = { p: new A(), q: { r: 'inner' } };
  export type K = { k: 'a', x: uint8 } | { k: 'b', y: string }; export let kind: K = { k: 'a', x: 1 }; export function other(): void { kind = { k: 'b', y: 'z' }; }`;
const head = `import { A, current, set, fixed, text, count, o, kind, other } from "dep"; import * as all from "dep"; const zero: uint8 = 0;
  function same(a: any, b: any): void { if (a !== b) throw new Error(String(a)); } set(new A()); `;
const gives = async (body: string, value: string): Promise<void> => {
  expect(await observeModuleGraph({ dep, main: `${head}${body} same(f(), ${value});` }), body).toMatchObject({ status: 'fulfilled' });
};
const refused = async (body: string, rule: string): Promise<void> => {
  expect(await observeModuleGraph({ dep, main: head + body }), body).toMatchObject({ errorClass: 'StaticTypeError', diagnostic: { rule } });
};

test.each([['a variable', 'current'], ['a constant', 'fixed'], ['a member', 'o.p'], ['a variable of a namespace', 'all.current'], ['a constant of a namespace', 'all.fixed'], ['a member in a namespace', 'all.o.p']])(
  'a test of %s', async (_, place) => {
    await gives(`function f(): string { return ${place} === null ? "none" : ${place}.name; }`, '"a"');
    await gives(`function f(): string { return ${place} ? ${place}.name : "none"; }`, '"a"');
    await gives(`function f(): string { if (${place} === null) return "none"; return ${place}.name; }`, '"a"');
    await gives(`function f(): any { return ${place} !== null && ${place}.name; }`, '"a"');
    await gives(`const f = (): string => (${place} instanceof A ? ${place}.name : "none");`, '"a"');
    await gives(`function f(): string { return ${place}?.name ?? "none"; }`, '"a"');
    await gives(`function f(): string { let n: uint8 = 0; while (${place} !== null && n < 3) { n += 1; if (${place}.name === "x") break; } return String(n); }`, '"3"');
    await refused(`function f(): string { return ${place}.name; }`, 'rt-undeclared-member-use');
    await refused(`function f(): number { return ${place} === null ? 0 : ${place}.name; }`, 'rt-assignability');
  });

test('a test of a value that is no object, and of the member that tells objects apart', async () => {
  await gives('function f(): number { return text === null ? 0 : text.length; }', '4');
  await gives('function f(): number { return all.o.q.r === null ? 0 : all.o.q.r.length; }', '5');
  await gives('function f(): string { const n: uint8 = count === undefined ? 0 : count + 1; return String(n); }', '"6"');
  for (const place of ['kind', 'all.kind']) {
    await gives(`function f(): string { return ${place}.k === "a" ? String(${place}.x) : ${place}.y; }`, '"1"');
    await gives(`function f(): string { switch (${place}.k) { case "a": return String(${place}.x); default: return ${place}.y; } }`, '"1"');
  }
});

test('a call ends what a test proved, and the place can be tested again', async () => {
  await gives('function f(): string { if (current === null) return "none"; set(null); if (current === null) return "gone"; return current.name; }', '"gone"');
  await gives('function f(): string { if (all.current === null) return "none"; all.set(null); if (all.current === null) return "gone"; return all.current.name; }', '"gone"');
  await gives('function f(): string { if (kind.k !== "a") return "other"; other(); return kind.k === "a" ? "still" : "changed"; }', '"changed"');
  // What only a fact without proof says is checked when it runs.
  await gives('function f(): string { if (current === null) return "none"; set(null); let r = ""; try { r = current.name; } catch (e) { r = e.name; } return r; }', '"TypeError"');
  await gives('function f(): string { if (kind.k !== "a") return "other"; other(); let r = ""; try { const n: uint8 = kind.x; } catch (e) { r = e.name; } return r; }', '"TypeError"');
});

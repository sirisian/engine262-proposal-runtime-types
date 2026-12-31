import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

// An import binding belongs to its module and hides every outer binding of its
// name, so what a Script declared under the name says nothing about the import.

const loads = { status: 'fulfilled' };
const refused = { status: 'rejected', errorClass: 'StaticTypeError', bodyEntries: [] };
const unknown = 'const k: any = "a"; export const q = k; export let r = k;';

test.each([
  ['a const', 'const q: uint8 = 1;', 'import { q } from "m"; const s: string = q;'],
  ['a const, under another name', 'const q: uint8 = 1;', 'import { r as q } from "m"; const s: string = q;'],
  ['a const, through a copy', 'const q: uint8 = 1;', 'import { q } from "m"; const c = q; function f(): string { return c; } f();'],
  ['a let', 'let q: uint8 = 1;', 'import { q } from "m"; const s: string = q;'],
  ['a function', 'function q(): uint8 { return 1; }', 'import { q } from "m"; const s: string = q;'],
  ['a const, by a namespace', 'const q: uint8 = 1;', 'import * as q from "m"; const s: string = q.q;'],
])('an import hides %s of an earlier Script', async (_, script, main) => {
  expect(await observeModuleGraph({ main, m: unknown }, 'main', { script })).toMatchObject(loads);
});

test('and brings what its own module declares', async () => {
  const main = 'import { q } from "m"; const s: string = q;';
  expect(await observeModuleGraph({ main, m: 'export const q: uint8 = 1;' }, 'main', { script: 'const q: string = "a";' })).toMatchObject(refused);
  expect(await observeModuleGraph({ main, m: 'export const q: string = "b";' }, 'main', { script: 'const q: uint8 = 1;' })).toMatchObject(loads);
});

test('a name that is not imported is still the one of the Script', async () => {
  expect(await observeModuleGraph({ main: 'const s: string = q;' }, 'main', { script: 'const q: uint8 = 1;' })).toMatchObject(refused);
});

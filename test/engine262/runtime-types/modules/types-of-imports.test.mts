import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-denoted-declarations: an import names what the constant of the other
 * module holds. The module has run by the time that this one is judged, so a
 * type that is written with the import is known before the program runs.
 */
const run = (lib: string, main: string) => observeModuleGraph({ lib, main });
const early = { status: 'rejected', bodyEntries: ['lib'], errorClass: 'StaticTypeError' };
const C = 'class C { a: uint8 = 1; } export const Copy = C;';

test.each([
  ['a class', C, 'const x: Copy = new Copy();', 'const x: Copy = 5;'],
  ['a class expression', 'export const Copy = class { a: uint8 = 1; };', 'const x: Copy = new Copy();', 'const x: Copy = 5;'],
  ['an enum', 'enum Color { Red, Green } export const Copy = Color;', 'const x: Copy = Copy.Red;', "const x: Copy = 'x';"],
  ['an alias', 'type P = [uint8, uint8]; export const Copy = P;', 'const x: Copy = [1, 2];', 'const x: Copy = [1, 300];'],
  ['a generic alias', 'type P<T: type> = [T, T]; export const Copy = P;', 'const x: Copy.<uint8> = [1, 2];', 'const x: Copy.<uint8> = [1, 300];'],
  ['an interface', 'interface I { a: uint8; } export const Copy = I;', 'const x: Copy = { a: 1 };', 'const x: Copy = { a: 300 };'],
  ['a type', 'export const Copy = type uint8 | string;', "const x: Copy = 'a';", 'const x: Copy = true;'],
  ['a type that is computed', 'function pick() { return uint8; } export const Copy = pick();', 'const x: Copy = 5;', 'const x: Copy = 300;'],
])('a constant of another module that holds %s', async (_, lib, right, wrong) => {
  expect(await run(lib, `import { Copy } from 'lib'; ${right}`)).toMatchObject({ status: 'fulfilled' });
  expect(await run(lib, `import { Copy } from 'lib'; ${wrong}`)).toMatchObject(early);
  expect(await run(lib, `import { Copy as Name } from 'lib'; ${wrong.replaceAll('Copy', 'Name')}`)).toMatchObject(early);
});

test('it is so wherever the type is written', async () => {
  for (const use of ['function f(x: Copy) {} f(5);', 'const x: [].<Copy> = [5];', 'const x: Copy | null = 5;', "const m: Map.<string, Copy> = new Map(); m.set('a', 5);", 'type D = Copy; const x: D = 5;',
    'class D { c: Copy = 5; }', 'function f(x: string) { if (x is Copy) {} }', 'function f(): Copy { return 5; }']) {
    expect(await run(C, `import { Copy } from 'lib'; ${use}`), use).toMatchObject(early);
  }
  expect(await run('interface I { a: uint8; } export const Copy = I;', "import { Copy } from 'lib'; class D implements Copy { b: string = ''; }")).toMatchObject(early);
});

test('what is no type is refused as one', async () => {
  expect(await run("export const K = 'a';", "import { K } from 'lib'; const x: K = 'b';")).toMatchObject(early);
});

import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

// `export default` with an expression binds its value as a `const` does
// (#sec-static-type-of-an-expression), and an import has the type of its binding.

const refused = { status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError' };

test.each([
  ['a constant', 'const n: uint8 = 1; export default n;'],
  ['a variable, whose value it takes', 'let n: uint8 = 1; export default n;'],
  ['a conversion', 'export default (1 := uint8);'],
  ['a call', 'function f(): uint8 { return 1; } export default f();'],
  ['an operator', 'const n: uint8 = 1; export default n + n;'],
  ['a member', 'const o = { n: (1 := uint8) }; export default o.n;'],
  ['a conditional', 'const n: uint8 = 1; const m: uint8 = 2; export default n < m ? n : m;'],
])('an import of %s has its type', async (_, lib) => {
  expect(await observeModuleGraph({ main: "import n from 'lib'; const s: string = n;", lib })).toMatchObject(refused);
  expect(await observeModuleGraph({ main: "import n from 'lib'; const x: uint8 = n;", lib })).toMatchObject({ status: 'fulfilled' });
});

test('under each name that an importer can take it by', async () => {
  const lib = 'const n: uint8 = 1; export default n;';
  for (const main of ["import { default as n } from 'lib'; const s: string = n;", "import * as lib from 'lib'; const s: string = lib.default;", "import n from 'mid'; const s: string = n;", "import { m } from 'mid'; const s: string = m;"]) {
    expect(await observeModuleGraph({ main, lib, mid: "export { default, default as m } from 'lib';" }), main).toMatchObject(refused);
  }
  expect(await observeModuleGraph({ main: "import n from 'mid'; const s: string = n;", mid: "import n from 'lib'; export default n;", lib })).toMatchObject(refused);
});

test.each([
  ['a function', 'function use(x: uint8): void { } export default use;'],
  ['an arrow function', 'export default (x: uint8): void => { };'],
  ['an async one', 'export default async (x: uint8): Promise.<void> => { };'],
  ['a constant that holds one', 'const use = (x: uint8): void => { }; export default use;'],
  ['a method of an object literal', 'export default { use(x: uint8): void { } }.use;'],
])('%s keeps its parameters', async (_, lib) => {
  expect(await observeModuleGraph({ main: "import use from 'lib'; use('a');", lib })).toMatchObject(refused);
  expect(await observeModuleGraph({ main: "import use from 'lib'; use(1);", lib })).toMatchObject({ status: 'fulfilled' });
});

test('a value of plain code has no type', async () => {
  for (const lib of ['export default 1;', "export default Date.now() > 0 ? 1 : 'a';", 'function f() { return 1; } export default f();', 'export default Date.now();']) {
    expect(await observeModuleGraph({ main: "import n from 'lib'; const s: any = n; let t: string = 'a'; t = s === 1 ? 'one' : t;", lib }), lib).toMatchObject({ status: 'fulfilled' });
  }
});

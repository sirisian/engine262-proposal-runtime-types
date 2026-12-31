import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/** The decorators of a `let` or a `const` at the top level of a module, whose scope is one of strict mode code. */
const seen = "const seen = []; function log(c) { seen.push(c.kind + ' ' + c.name + ' ' + c.initial); } ";
test.each([
  ['a `let`', '@log let count = 0;', 'Let count 0'],
  ['a `const` with a type', '@log const count: uint8 = 5;', 'Const count 5'],
  ['an exported `let`', '@log export let count = 0;', 'Let count 0'],
  ['an exported `const`', 'export @log const count = 1;', 'Const count 1'],
  ['two names', '@log const a = 1, b = 2;', 'Const a 1,Const b 2'],
])('%s', async (_name, declaration, expected) => {
  const { status } = await observeModuleGraph({ main: `${seen}${declaration} if (seen.join() !== '${expected}') throw new Error(seen.join());` }, 'main');
  expect(status).toBe('fulfilled');
});

import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';
import { TestHost } from './driver.mts';

test('live ref exports through named, namespace and default aliases preserve the exporter’s authority', () => {
  const h = new TestHost().load(`import { memo as lazy } from "bridge";
    import snap, { current, edit, redirect } from "state";
    import live, * as ns from "bridge";
    @lazy const row = [snap, current, ns.current, live];
    globalThis.out = [row]; edit(2); out.push(row); redirect(); out.push(row); edit(4); out.push(row);`,
  { state: `let first = 1, second = 3;
      export let ref current = first;
      export function redirect() { ref current = second; }
      export function edit(x) { current = x; }
      export default current;`,
    bridge: 'export { memo } from "std:reactivity"; export { current, current as default } from "state";' });
  expect(h.sample()).toEqual([[1, 1, 1, 1], [1, 2, 2, 2], [1, 3, 3, 3], [1, 4, 4, 4]]);
});

test('a cycle can observe a TDZ and recover after the exporter initializes', () => {
  const h = new TestHost().load(`import { read, initial } from "other";
    export let value = 19; globalThis.out = [initial, read()];`,
  { other: `import { memo } from "std:reactivity"; import { value } from "main";
      function get() { try { return value; } catch { return 0; } }
      @memo const current = get();
      export const initial = current;
      export function read() { return current; }` });
  expect(h.sample()).toEqual([0, 19]);
});

test('the standard module is shared per realm and remains separate from std:types', () => {
  const h = new TestHost().load('import * as a from "std:reactivity"; globalThis.saved = a;');
  h.load(`import * as b from "std:reactivity"; import * as kit from "std:types";
    globalThis.out = [b === saved, b.memo === saved.memo, "memo" in kit, Object.keys(b)];`, {}, 'again');
  expect(h.sample()).toEqual([true, true, false, ['Changes', 'effect', 'isCycle', 'memo', 'view']]);
  const other = new TestHost().load('import * as b from "std:reactivity"; globalThis.saved = b;');
  expect(h.evaluate('saved.memo').Value === other.evaluate('saved.memo').Value).toBe(false);
});

test('an import cannot rebind or assign the exporter’s location', async () => {
  for (const store of ['current = 2;', 'ref current = y;']) {
    const result = await observeModuleGraph({ main: 'import { current } from "s"; let y = 3;' + store,
      s: 'let x = 1; export let ref current = x;' });
    expect(result.status).toBe('rejected');
  }
});

test('disabled resolution is left entirely to the host', async () => {
  const result = await observeModuleGraph({ "main": 'import { memo } from "std:reactivity"; if (memo !== 1) throw 0;',
    'std:reactivity': 'export const memo = 1;' }, 'main', { runtimeTypes: false });
  expect(result).toMatchObject({ status: 'fulfilled', loaded: ['main', 'std:reactivity'] });
});

import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';
import { compare, corpus, fixture, observe } from './driver.mts';

const manifest = JSON.parse(fixture('cases.json')) as {
  version: number;
  jsx: Record<string, string>;
  cases: Array<{
    id: string; input: string; sha256: string; group: string; status: string;
    clause: string; mode: string; fields: string[]; steps: Array<{ expected: unknown[] }>;
    variants?: Array<{ after: number; expected: unknown[] }>;
  }>;
};

test('isolated fixture inventory and observation requirements', () => {
  expect(manifest.version).toBe(1);
  expect(corpus.version).toBe(1);
  expect(new Set(corpus.cases.map((c) => c.id)).size).toBe(corpus.cases.length);
  expect(corpus.cases).toHaveLength(40);
  for (const c of corpus.cases) {
    expect(c.clause).toMatch(/^sec-/u);
    expect(c.modes).toContain('automatic');
    expect(c.comparison).toMatch(/^(script|module)$/u);
  }
  const files = new Map([['macro.js.txt', manifest.jsx.macro], ['demo.js.txt', manifest.jsx.demo]]);
  const counts: Record<string, number> = {};
  const branches: string[] = [];
  for (const c of manifest.cases) {
    expect(c.input).toBe('src/' + c.id + '.rt.js');
    expect(c.status).toBe(['addresses', 'autosave', 'bindings', 'bulk', 'cart', 'clock', 'cycle', 'dispatch', 'editor', 'feed', 'ledger', 'picker', 'search', 'todo'].includes(c.id) ? 'executable' : 'deferred');
    expect(c.clause).toMatch(/^sec-/u);
    expect(c.mode).toMatch(/^typed(?:\+jsx)?$/u);
    expect(c.steps.length).toBeGreaterThan(0);
    for (const step of c.steps) expect(step.expected).toHaveLength(c.fields.length);
    for (const variant of c.variants ?? []) {
      branches.push(c.id);
      expect(variant.after).toBeGreaterThanOrEqual(0);
      expect(variant.after).toBeLessThanOrEqual(c.steps.length);
      expect(variant.expected).toHaveLength(c.fields.length);
    }
    counts[c.group] = (counts[c.group] ?? 0) + c.steps.length;
    const file = c.id + '.rt.js.txt';
    expect(files.has(file)).toBe(false);
    files.set(file, c.sha256);
  }
  expect(branches.sort()).toEqual(['bindings', 'playlist']);
  expect(counts).toEqual({ smoke: 18, pattern: 87, application: 40 });
  expect(fixture('reactivity.js.txt')).toBe('export { memo, effect, Changes, isCycle, view } from "std:reactivity";\n');
  expect(readdirSync(new URL('./fixtures/', import.meta.url)).sort()).toEqual(['cases.json', 'reactivity.js.txt', 'sampler-core.rt.js.txt', 'studio-core.rt.js.txt', 'layout.js.txt', 'view-types.rt.js.txt', 'render-trace.js.txt', ...files.keys()].sort());
  for (const [file, hash] of files) {
    expect(createHash('sha256').update(fixture(file)).digest('hex'), file).toBe(hash);
  }
});

for (const c of corpus.cases) {
  for (const mode of c.modes) {
    test(`${c.id} / ${mode} / #${c.clause}`, async () => {
      compare(await observe(c, mode), c.expected);
    });
  }
}

test('the inventory demo loads its own preprocessor and evaluates captured inputs', async () => {
  const result = await observeModuleGraph({
    "main": `import "setup"; import "demo";
      const checks = lines.filter(parts => parts.length === 2).map(parts => parts[1]);
      if (JSON.stringify(checks) !== '[true,true,true,"red","amber"]') throw new Error("demo output");`,
    "setup": fixture('layout.js.txt') + '\n' + 'Object.assign(globalThis,{jsxTemplate,jsxCreate,jsxAttr,jsxEscape,panelFrame,mountPanel});globalThis.lines = []; globalThis.console = { log(...parts) { lines.push(parts); } };',
    "demo": fixture('demo.js.txt'),
    './jsx.js': fixture('macro.js.txt'),
  }, 'main', { timeoutMs: 60000 });
  expect(result).toMatchObject({ status: 'fulfilled', bodyEntries: expect.arrayContaining(['setup', 'demo', 'main']) });
  expect(result.loaded).toContain('./jsx.js');
}, 75000);

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const tool = fileURLToPath(new URL('../../scripts/quote-legacy-new-methods.mjs', import.meta.url));
function rewrite(input: string | Buffer, goal: '--script' | '--module') {
  return spawnSync(process.execPath, [tool, goal, '-'], { input, encoding: 'utf8' });
}

test('quotes only the legacy type member, including nested and generic declarations', () => {
  const source = [
    'const marker = "\u{1F408}";',
    'class C { new() {} } const o = { new() {} }; o.new();',
    'interface M { new /*trivia*/ <T: type>(x: T): T; "new"(): object; new?(): object }',
    'type N = { ["new"](): object; nested: { new() }; n\\u0065w(): object; new: object };',
    'type P = { new(this: C): object };',
  ].join('\n');
  const expected = source.replace('new /*trivia*/', '"new" /*trivia*/')
    .replace('nested: { new()', 'nested: { "new"()')
    .replace('{ new(this:', '{ "new"(this:');
  expect(rewrite(source, '--script')).toMatchObject({ status: 0, stdout: expected, stderr: '' });
  expect(rewrite(expected, '--script')).toMatchObject({ status: 0, stdout: expected, stderr: '' });
});

test('accepts modules and preserves their line endings, byte order mark and trailing trivia', () => {
  const source = '\uFEFFexport interface Old {\r\n  new(): object\r\n}\r\n// \u00fc';
  expect(rewrite(source, '--module')).toMatchObject({ status: 0, stdout: source.replace('new()', '"new"()'), stderr: '' });
  expect(rewrite(source, '--script')).toMatchObject({ status: 1, stdout: '' });
});

test('keeps ordinary new expressions and property expressions intact', () => {
  const source = '#!/usr/bin/env node\nconst k = new (Factory)(7); k.new();\n';
  expect(rewrite(source, '--script')).toMatchObject({ status: 0, stdout: source, stderr: '' });
});

test('refuses malformed source and invalid UTF-8 before emitting any source', () => {
  for (const input of ['interface M { new(): object } /', Buffer.from([0xFF])]) {
    const result = rewrite(input, '--script');
    expect(result).toMatchObject({ status: 1, stdout: '' });
    expect(result.stderr).toBeTruthy();
  }
});

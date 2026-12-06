// For sources written against the proposal grammar where bare new() is a method.
// Run from a built checkout: node scripts/quote-legacy-new-methods.mjs --module input.js
// The rewritten source goes to stdout. Use --script for Script source text.
import { readFileSync } from 'node:fs';
import { Agent, ManagedRealm, Parser, setSurroundingAgent } from '#self';

function quoteLegacyMethods(source, goal, filename) {
  const parser = new Parser({ source, specifier: filename, legacyNewMethods: true });
  const tree = goal === '--module' ? parser.parseModule() : parser.parseScript();
  if (parser.earlyErrors.size) {
    const [error] = parser.earlyErrors;
    throw error.realize();
  }

  const names = [];
  const seen = new WeakSet();
  const pending = [tree];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object' || seen.has(node)) {
      continue;
    }
    seen.add(node);
    // Use the original token spelling. Quoted, escaped, computed and optional
    // property names retain their property interpretation in both grammars.
    if (node.type === 'TypeMember' && node.MethodSignature && node.PropertyName && !node.Optional) {
      const { startIndex, endIndex } = node.PropertyName.location;
      if (source.slice(startIndex, endIndex) === 'new') {
        names.push(startIndex);
      }
    }
    for (const key of Object.keys(node)) {
      if (key !== 'parent' && key !== 'location' && key !== 'tokenLog' && key !== 'sourceText') {
        pending.push(node[key]);
      }
    }
  }

  const parts = [];
  let cursor = 0;
  for (const start of names.sort((a, b) => a - b)) {
    parts.push(source.slice(cursor, start), '"new"');
    cursor = start + 3;
  }
  parts.push(source.slice(cursor));
  return parts.join('');
}

const [goal, filename, ...extra] = process.argv.slice(2);
if (!['--module', '--script'].includes(goal) || !filename || extra.length) {
  process.stderr.write('Usage: node scripts/quote-legacy-new-methods.mjs (--module|--script) FILE|-\n');
  process.exitCode = 2;
} else {
  try {
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(filename === '-' ? 0 : filename));
    setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
    const realm = new ManagedRealm();
    const leave = realm.pushTopContext();
    try {
      const sample = 'type M = { new(): object }';
      if (quoteLegacyMethods(sample, '--script', '<dialect>') !== 'type M = { "new"(): object }') {
        throw new Error('Use a build with the legacy method grammar');
      }
      process.stdout.write(quoteLegacyMethods(source, goal, filename));
    } finally {
      leave?.();
    }
  } catch (error) {
    const message = error?.Value?.HostDefinedMessageString ?? error?.HostDefinedMessageString ?? error?.message;
    process.stderr.write(`${filename}: ${message ?? String(error)}\n`);
    process.exitCode = 1;
  }
}

// Optional host GC probe. After building, run
// node --expose-gc scripts/check-reference-loop-gc.mjs
// Keep GC timing out of the conformance suite.
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { Agent, EnsureCompletion, ManagedRealm, setSurroundingAgent } from '../lib/engine262.mjs';

assert.equal(typeof globalThis.gc, 'function', 'Run with node --expose-gc');
setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
const realm = new ManagedRealm();
function evaluate(source) {
  const result = EnsureCompletion(realm.evaluateScriptSkipDebugger(source));
  assert.equal(result.Type, 'normal', source);
  return result.Value;
}

async function collect() {
  // A host WeakRef keeps its referent alive through the current job.
  await setImmediate();
  globalThis.gc();
  await setImmediate();
}

const cursor = new WeakRef(evaluate(`
  const rows = [1];
  function* walk() { for (const ref row of rows) yield row; }
  function resize() {
    try { rows.push(2); return String(rows); } catch (e) { return e.name; }
  }
  let it = walk();
  it.next();
  it;
`));
await collect();
assert.ok(cursor.deref());
assert.equal(evaluate('resize();').stringValue(), 'TypeError');

// Use a separate Script. Its checker must not retain the old global binding
// value after the assignment, even when a type resolver survives that Script.
evaluate('it = undefined;');
for (let i = 0; i < 12 && cursor.deref(); i += 1) {
  await collect();
}
assert.equal(cursor.deref(), undefined, 'Generator still reachable or host collection inconclusive');
assert.equal(evaluate('resize();').stringValue(), '1,2');

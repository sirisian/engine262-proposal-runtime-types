import { test, expect } from 'vitest';
import {
  Agent, EnsureCompletion, ManagedRealm, runSingleJobInQueue, setSurroundingAgent, ThreadCluster,
} from '#self';

/**
 * Spec: #sec-threading-agent-cluster, #sec-threading-scheduling,
 * #sec-threading-callthread (with #sec-classifythreadarguments and
 * #sec-createthread) and #sec-thread-cancellation.
 *
 * Threads are agents of one agent cluster that share a heap. These tests run a
 * simulated cluster whose agents share one realm and take turns a job at a time.
 *
 * The point of a simulation is that it can answer WHERE something ran, which is
 * exactly what these clauses constrain. It cannot answer anything whose content is
 * a race - nothing interleaves below a job boundary here, so a torn value-type
 * copy never happens and is not tested (#sec-threading-memory-model).
 *
 * AbortSignal is WHATWG rather than 262, so #sec-thread-cancellation refers to it
 * instead of defining it. src/intrinsics/AbortController.mts supplies the minimum
 * a host needs for these rules to run: aborted state, a reason, and wakers. It is
 * not the DOM object - no EventTarget, no addEventListener, no throwIfAborted.
 *
 * Cancellation checkpoints exercised here: thread start, taking a job from the
 * thread's queue (which subsumes the resumption of an `await`, a resumption being
 * a job of the thread's own queue), and `Atomics.waitAsync`. The Lock and
 * Condition waits are exercised in synchronization.test.mts.
 */

interface Harness {
  cluster: ThreadCluster;
  main: Agent;
  realm: ManagedRealm;
  evaluate(source: string): string;
  /** Run the cluster to idle, attributing each new log entry to the agent that produced it. */
  runAttributed(): string[];
}

function makeCluster(setup: string, trace = true): Harness {
  const main = new Agent({ features: ['runtime-types'], eventLoopRunType: 'manual' });
  const cluster = new ThreadCluster(main, { trace });
  main.hostDefinedOptions.threadCluster = cluster;
  setSurroundingAgent(main);
  const realm = new ManagedRealm();

  const evaluate = (source: string) => {
    setSurroundingAgent(main);
    const completion = realm.evaluateScriptSkipDebugger(source) as unknown as { Type: string, Value: unknown };
    if (completion.Type === 'throw') {
      throw new Error(`evaluation threw: ${String(completion.Value)}`);
    }
    return (completion.Value as { stringValue?(): string }).stringValue?.() ?? '';
  };

  const readLog = () => {
    const joined = evaluate('log.join("\\u0001")');
    return joined === '' ? [] : joined.split('\u0001');
  };

  evaluate(`globalThis.log = [];\n${setup}`);

  const runAttributed = () => {
    const attribution: string[] = [];
    let seen = readLog().length;
    let guard = 0;
    while (cluster.hasWork) {
      guard += 1;
      expect(guard).toBeLessThan(1000);
      const before = cluster.executionOrder.length;
      cluster.runOneJob();
      const agent = cluster.executionOrder[before];
      const now = readLog();
      for (let i = seen; i < now.length; i += 1) {
        attribution.push(`${now[i]} @ ${agent === main ? 'MAIN' : 'THREAD'}`);
      }
      seen = now.length;
    }
    return attribution;
  };

  return {
    cluster, main, realm, evaluate, runAttributed,
  };
}

// Deterministic interleaving is a property of the simulator. The language
// constrains queue ownership and publication, without fixing a global order.
for (const driver of ['runOneJob', 'runOneThreadJob'] as const) {
  test(`${driver} continues past an agent that parks on every turn`, () => {
    const h = makeCluster(`
      let wake;
      function busy() {
        let i = 0;
        function again() {
          log.push("A");
          if (wake) wake();
          if (++i < 12) Promise.resolve().then(again);
        }
        again();
      }
      async function parking() {
        for (let i = 0; i < 12; i++) {
          log.push("B");
          if (i < 11) await new Promise(r => { wake = r; });
        }
      }
      function ready() { log.push("C"); }
      busy.callThread(); parking.callThread(); ready.callThread();
    `);
    const workers = h.cluster.agents.slice(1);
    for (let i = 0; i < 3; i += 1) expect(h.cluster[driver]()).toBe(true);
    expect(h.cluster.executionOrder.map((a) => workers.indexOf(a))).toEqual([0, 1, 2]);
    expect(h.evaluate('log.join("")')).toBe('ABC');
    h.cluster.runUntilIdle();
    expect(h.evaluate('String(log.length)')).toBe('25');
    expect(h.cluster.agents.length).toBe(1);
  });

  test(`${driver} finishes a pass while workers exit and append successors`, () => {
    const h = makeCluster(`
      function busy() {
        log.push("A");
        Promise.resolve().then(() => log.push("again"));
      }
      function chain(n) {
        log.push("B");
        if (n > 0) chain.callThread(n - 1);
      }
      function ready() { log.push("C"); }
      busy.callThread(); chain.callThread(16); ready.callThread();
    `);
    for (let i = 0; i < 3; i += 1) expect(h.cluster[driver]()).toBe(true);
    expect(h.evaluate('log.join("")')).toBe('ABC');
    // At most one main-agent turn precedes A in the next pass.
    for (let i = 0; i < 2; i += 1) expect(h.cluster[driver]()).toBe(true);
    expect(h.evaluate('log[3]')).toBe('again');
    h.cluster.runUntilIdle();
    expect(h.evaluate('String(log.length)')).toBe('20');
    expect(h.cluster.agents.length).toBe(1);
  });

  test(`${driver} cannot extend the current pass indefinitely by spawning`, () => {
    const h = makeCluster(`
      function busy() {
        log.push("start");
        Promise.resolve().then(() => log.push("again"));
      }
      function chain(n) {
        log.push("child");
        if (n > 0) chain.callThread(n - 1);
        return Promise.resolve();
      }
      busy.callThread(); chain.callThread(12);
    `);
    for (let i = 0; i < 3; i += 1) expect(h.cluster[driver]()).toBe(true);
    expect(h.evaluate('log.join(",")')).toBe('start,child,again');
    h.cluster.runUntilIdle();
    expect(h.evaluate('String(log.length)')).toBe('15');
    expect(h.cluster.agents.length).toBe(1);
  });
}

test('retaining a scheduler trace is opt-in and independent of worker progress', () => {
  const run = (trace: boolean) => {
    const h = makeCluster(`
      function short() { log.push("done"); }
      function producer() {
        let count = 0;
        function turn() {
          short.callThread();
          if (++count < 32) Promise.resolve().then(turn);
        }
        turn();
      }
      function observer() { log.push("ready"); }
      producer.callThread(); short.callThread(); observer.callThread();
    `, trace);
    h.cluster.runUntilIdle();
    expect(h.cluster.agents.length).toBe(1);
    expect(h.cluster.hasWork).toBe(false);
    expect(h.cluster.executionOrder.length > 0).toBe(trace);
    return h.evaluate('log.join(",")');
  };
  const plain = run(false);
  expect(run(true)).toBe(plain);
  expect(plain.split(',')).toHaveLength(34);
  expect(plain.split(',')[1]).toBe('ready');
});

// -- The cluster ---------------------------------------------------------------
test('agent cluster: a spawned thread is a new agent of the cluster sharing one heap', () => {
  const h = makeCluster(`
    globalThis.shared = { count: 0 };
    function body() { shared.count += 1; return shared.count; }
    globalThis.handle = body.callThread();
  `);
  expect(h.cluster.agents.length).toBe(2);
  h.cluster.runUntilIdle();
  // The object the thread mutated is the SAME object on the main thread. Nothing
  // was copied, which is what a shared heap means.
  expect(h.evaluate('String(shared.count)')).toBe('1');
});

test('callThread: the handle resolves with the function result', () => {
  const h = makeCluster(`
    function body() { return 7; }
    body.callThread().then(v => { log.push('resolved ' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('resolved 7');
});

test('callThread: a throwing thread rejects the handle', () => {
  const h = makeCluster(`
    function body() { throw new TypeError('boom'); }
    body.callThread().catch(e => { log.push('rejected ' + e.message); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('rejected boom');
});

test('callThread: arguments are forwarded', () => {
  const h = makeCluster(`
    function body(a, b) { return a + b; }
    body.callThread(2, 3).then(v => { log.push('sum ' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('sum 5');
});

// -- The intern table and the Composite Registry are shared ----------------------

// #sec-types-across-agents: the threads of a cluster share a heap, and the intern
// table of #sec-canonicalizetype is a property of that heap, as the Composite
// Registry is. "A type constructed on one thread is the same Type Object on every
// other", so `===` answers on any thread what it answers on the thread that built
// the type.
test('a type built on a thread is the same Type Object on the main thread', () => {
  const h = makeCluster(`
    globalThis.mainSide = (type [].<uint8>);
    function build() { return (type [].<uint8>); }
    build.callThread().then((t) => { log.push('identical: ' + String(t === mainSide)); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(" | ")')).toBe('identical: true');
});

test('a composite built on a thread is the same object as the one built on the main thread', () => {
  const h = makeCluster(`
    globalThis.mainSide = Composite([1, 2]);
    function build() { return Composite([1, 2]); }
    build.callThread().then((c) => { log.push('identical: ' + String(c === mainSide)); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(" | ")')).toBe('identical: true');
});

test('two sibling threads share the first published type and composite', () => {
  const h = makeCluster(`
    function build() { return [(type [].<uint16>), Composite({x: 19})]; }
    Promise.all([build.callThread(), build.callThread()]).then(([a, b]) => {
      log.push(String(a[0] === b[0]) + "/" + String(a[1] === b[1]));
    });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join()')).toBe('true/true');
});

test('registry symbols and enum claims on shared values agree across threads', () => {
  const h = makeCluster(`
    const key = Symbol.for("shared");
    enum Tag: symbol { A = Symbol("a") }
    function check() {
      return String(Symbol.for("shared") === key) + "/" + Symbol.keyFor(key)
        + "/" + String(Reflect.typeOf(Tag.A) === Tag) + "/" + String(Symbol("a") === Tag.A);
    }
    check.callThread().then(v => log.push(v));
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join()')).toBe('true/shared/true/false');
});

test('independent heaps do not intern their types or composites together', () => {
  const create = () => {
    const { realm } = makeCluster('');
    return ['(type [].<uint8>)', 'Composite([1, 2])'].map((source) => {
      const result = EnsureCompletion(realm.evaluateScriptSkipDebugger(source));
      expect(result.Type).toBe('normal');
      return result.Value;
    });
  };
  const a = create();
  const b = create();
  expect(a[0]).not.toBe(b[0]);
  expect(a[1]).not.toBe(b[1]);
});

test('a type is the same Type Object wherever on one thread it is built', () => {
  // The control for the two tests above: within one thread the table already
  // answers as the clause says.
  const h = makeCluster(`
    function inThread() { return (type [].<uint8>) === (type [].<uint8>); }
    inThread.callThread().then((same) => { log.push('identical: ' + String(same)); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(" | ")')).toBe('identical: true');
});

// -- A reaction runs on the thread that created it -------------------------------
test('scheduling: a reaction created on main runs on main, though a thread settles it', () => {
  // This is the decision the whole scheduling clause turns on. The spawned thread
  // settles both promises; neither reaction may run there.
  const h = makeCluster(`
    globalThis.res = null;
    globalThis.p = new Promise(r => { globalThis.res = r; });
    p.then(() => { log.push('bare-then reaction'); });
    function body() { log.push('thread body'); res(1); return 'done'; }
    body.callThread().then(() => { log.push('handle reaction'); });
  `);
  expect(h.runAttributed()).toEqual([
    'thread body @ THREAD',
    'bare-then reaction @ MAIN',
    'handle reaction @ MAIN',
  ]);
});

test('scheduling: a handle reaction runs on the agent that attached it', () => {
  const h = makeCluster(`
    function body() { return 1; }
    globalThis.handle = body.callThread();
    handle.then(() => { log.push('attached on main'); });
  `);
  const attributed = h.runAttributed();
  expect(attributed).toContain('attached on main @ MAIN');
});

// -- Lifetime --------------------------------------------------------------------
// A missing event has index -1. Assert presence, order and agent together.
const tail = `
  function tail() {
    Promise.resolve().then(() => {
      log.push('first');
      Promise.resolve().then(() => log.push('second'));
    });
  }
`;

for (const [label, body, expected] of [
  ['synchronous return', 'function f() { tail(); return "done"; }', 'done'],
  ['throw', 'function f() { tail(); throw "bad"; }', 'caught bad'],
  ['async return', 'async function f() { await 0; tail(); return "done"; }', 'done'],
  ['async throw', 'async function f() { await 0; tail(); throw "bad"; }', 'caught bad'],
  ['fulfilled promise', 'function f() { tail(); return Promise.resolve("done"); }', 'done'],
  ['rejected promise', 'function f() { tail(); return Promise.reject("bad"); }', 'caught bad'],
  ['thenable', 'function f() { return { then(resolve) { resolve("done"); tail(); } }; }', 'done'],
  ['throwing then', 'function f() { return { then() { tail(); throw "bad"; } }; }', 'caught bad'],
  ['throwing getter', 'function f() { return { get then() { tail(); throw "bad"; } }; }', 'caught bad'],
  ['throwing constructor', `function f() {
    const result = Promise.resolve(0);
    Object.defineProperty(result, "constructor", { get() { tail(); throw "bad"; } });
    return result;
  }`, 'caught bad'],
]) {
  test(`lifetime: recursive worker jobs finish before the caller observes the result (${label})`, () => {
    const h = makeCluster(`
      ${tail}
      ${body}
      f.callThread().then(v => log.push(v), e => log.push('caught ' + e));
    `);
    const worker = h.cluster.agents[1];
    expect(h.runAttributed()).toEqual(['first @ THREAD', 'second @ THREAD', `${expected} @ MAIN`]);
    expect(worker.jobQueue.length).toBe(0);
    expect(h.cluster.agents).toEqual([h.main]);
  });
}

test('lifetime: each tail job has a turn and the handle is posted only after the last one', () => {
  const h = makeCluster(`
    ${tail}
    function f() { tail(); return "done"; }
    f.callThread().then(v => log.push(v));
  `);
  for (const expected of ['', 'first']) {
    expect(h.cluster.runOneThreadJob()).toBe(true);
    expect(h.evaluate('log.join()')).toBe(expected);
    expect(h.cluster.agents).toHaveLength(2);
    expect(h.main.jobQueue.length).toBe(0);
  }
  expect(h.cluster.runOneThreadJob()).toBe(true);
  expect(h.evaluate('log.join()')).toBe('first,second');
  expect(h.cluster.agents).toHaveLength(1);
  expect(h.runAttributed()).toEqual(['done @ MAIN']);
});

test('lifetime: a job admitted from another agent before close participates in the drain', () => {
  const h = makeCluster(`
    globalThis.gate = new Promise(r => { globalThis.open = r; });
    function f() {
      gate.then(() => log.push('in time'));
      Promise.resolve().then(() => log.push('local'));
    }
    f.callThread().then(() => log.push('done'));
  `);
  expect(h.cluster.runOneThreadJob()).toBe(true);
  h.evaluate('open();');
  expect(h.runAttributed()).toEqual(['local @ THREAD', 'in time @ THREAD', 'done @ MAIN']);
});

test('lifetime: an unrelated pending promise cannot keep or revive a worker', () => {
  const h = makeCluster(`
    globalThis.gate = new Promise(r => { globalThis.open = r; });
    function f() { gate.then(() => log.push('too late')); return 'done'; }
    f.callThread().then(v => log.push(v));
    gate.then(() => log.push('main'));
  `);
  const worker = h.cluster.agents[1];
  expect(h.runAttributed()).toEqual(['done @ MAIN']);
  expect(h.cluster.agents).toHaveLength(1);
  h.evaluate('open();');
  expect(h.runAttributed()).toEqual(['main @ MAIN']);
  expect(worker.jobQueue.length).toBe(0);
});

test('lifetime: the worker stays alive while its returned thenable is pending', () => {
  const h = makeCluster(`
    function f() {
      return { get then() {
        log.push('lookup');
        return resolve => { globalThis.finish = () => resolve("done"); };
      } };
    }
    f.callThread().then(v => log.push(v));
  `);
  expect(h.runAttributed()).toEqual(['lookup @ THREAD']);
  expect(h.cluster.agents).toHaveLength(2);
  h.evaluate('finish();');
  expect(h.runAttributed()).toEqual(['done @ MAIN']);
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: publishing an adopted object does not read then again on the caller', () => {
  const h = makeCluster(`
    const result = { get then() { log.push("lookup"); return undefined; } };
    function f() { return result; }
    f.callThread().then(v => log.push(v === result));
  `);
  expect(h.runAttributed()).toEqual(['lookup @ THREAD', 'true @ MAIN']);
});

test('lifetime: a worker cannot adopt its own handle', () => {
  const h = makeCluster(`
    ${tail}
    function f() { tail(); return handle; }
    const handle = f.callThread();
    handle.catch(e => log.push(e instanceof TypeError));
  `);
  expect(h.runAttributed()).toEqual(['first @ THREAD', 'second @ THREAD', 'true @ MAIN']);
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: a separate rejection during drain cannot replace the function result', () => {
  const h = makeCluster(`
    function f() {
      Promise.resolve().then(() => { throw 'local'; }).catch(e => log.push(e));
      return 'done';
    }
    f.callThread().then(v => log.push(v));
  `);
  expect(h.runAttributed()).toEqual(['local @ THREAD', 'done @ MAIN']);
});

test('lifetime: cancellation cleanup drains its own jobs before publishing the reason', () => {
  const h = makeCluster(`
    ${tail}
    globalThis.c = new AbortController();
    globalThis.lock = new Lock();
    async function f() {
      const release = await lock.asyncHold();
      try { await new Promise(() => {}); }
      finally { release(); tail(); }
    }
    f.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  h.cluster.runUntilIdle();
  h.evaluate('c.abort("stop");');
  expect(h.runAttributed()).toEqual(['first @ THREAD', 'second @ THREAD', 'stop @ MAIN']);
  expect(h.evaluate('lock.hold(() => "free")')).toBe('free');
});

test('lifetime: abort after return cannot erase queued work or replace the recorded outcome', () => {
  const h = makeCluster(`
    ${tail}
    globalThis.c = new AbortController();
    function f() { tail(); return 'done'; }
    f.callThread({ signal: c.signal }).then(v => log.push(v), e => log.push(e));
  `);
  expect(h.cluster.runOneThreadJob()).toBe(true);
  h.evaluate('c.abort("late");');
  expect(h.runAttributed()).toEqual(['first @ THREAD', 'second @ THREAD', 'done @ MAIN']);
});

// A combinator has its own reaction timing. Once cancellation has reached
// a suspended body, closing its queue cannot cut short that body's cleanup.
for (const operation of ['all', 'race', 'any', 'allSettled', 'detached']) {
  test(`lifetime: an interrupted lock owner can finish cleanup (${operation})`, () => {
    const h = makeCluster(`
      const lock = new Lock();
      const c = new AbortController();
      const pending = new Promise(() => {});
      const cleanup = new Promise(r => { globalThis.finish = r; });
      async function branch() {
        const release = await lock.asyncHold();
        try { log.push('active'); await pending; }
        finally {
          log.push('cleanup');
          await cleanup;
          await 0;
          release();
          Promise.resolve().then(() => log.push('released'));
        }
      }
      async function outer() {
        try {
          ${operation === 'detached' ? 'branch().catch(() => {}); await pending;' : `await Promise.${operation}([branch()]);`}
        } catch (e) { return 'caught ' + e; }
      }
      outer.callThread({ signal: c.signal }).then(v => log.push(v));
    `);
    expect(h.runAttributed()).toEqual(['active @ THREAD']);
    h.evaluate('c.abort("stop");');
    expect(h.runAttributed()).toEqual(['cleanup @ THREAD']);
    expect(h.cluster.agents).toHaveLength(2);
    h.evaluate('finish();');
    expect(h.runAttributed()).toEqual(['released @ THREAD', 'caught stop @ MAIN']);
    expect(h.evaluate('lock.hold(() => "free")')).toBe('free');
    expect(h.cluster.agents).toHaveLength(1);
  });
}

test('lifetime: interrupted branches finish separately even after the outcome is recorded', () => {
  const h = makeCluster(`
    const c = new AbortController();
    const pending = new Promise(() => {});
    const a = new Promise(r => { globalThis.openA = r; });
    const b = new Promise(r => { globalThis.openB = r; });
    async function side(gate, label) {
      try { await pending; }
      catch (e) {
        await gate;
        log.push(label);
        // This new task and the returned promise are both unjoined.
        (async () => { await pending; })();
        return pending;
      }
    }
    function f() {
      side(a, 'a');
      side(b, 'b');
      Promise.resolve().then(() => c.abort('stop'));
      return 'done';
    }
    f.callThread({ signal: c.signal }).then(v => log.push(v));
  `);
  expect(h.runAttributed()).toEqual([]);
  h.evaluate('openB();');
  expect(h.runAttributed()).toEqual(['b @ THREAD']);
  expect(h.cluster.agents).toHaveLength(2);
  h.evaluate('openA();');
  expect(h.runAttributed()).toEqual(['a @ THREAD', 'done @ MAIN']);
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: interrupting a generator keeps only the current request alive', () => {
  const h = makeCluster(`
    const c = new AbortController();
    const pending = new Promise(() => {});
    const gate = new Promise(r => { globalThis.open = r; });
    async function* values() {
      try { await pending; }
      catch (e) { await gate; yield 'recovered'; }
      await pending;
    }
    async function f() {
      const it = values();
      it.next().then(r => log.push(r.value));
      it.next();
      await pending;
    }
    f.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  h.cluster.runUntilIdle();
  h.evaluate('c.abort("stop");');
  expect(h.runAttributed()).toEqual([]);
  expect(h.cluster.agents).toHaveLength(2);
  h.evaluate('open();');
  expect(h.runAttributed()).toEqual(['recovered @ THREAD', 'stop @ MAIN']);
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: cancellation through a condition still waits for an independent owner to reacquire', () => {
  const h = makeCluster(`
    const c = new AbortController();
    const lock = new Lock();
    const condition = new Condition();
    async function branch() {
      const release = await lock.asyncHold();
      try { await condition.asyncWait(lock); }
      finally { release(); log.push('released'); }
    }
    async function outer() { await Promise.race([branch()]); }
    outer.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  h.cluster.runUntilIdle();
  h.evaluate('globalThis.guard = lock.acquire(); c.abort("stop");');
  expect(h.runAttributed()).toEqual([]);
  expect(h.cluster.agents).toHaveLength(2);
  h.evaluate('guard[Symbol.dispose]();');
  expect(h.runAttributed()).toEqual(['released @ THREAD', 'stop @ MAIN']);
  expect(h.evaluate('lock.hold(() => "free")')).toBe('free');
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: without an abort an unjoined await does not delay close', () => {
  const h = makeCluster(`
    const c = new AbortController();
    const gate = new Promise(r => { globalThis.open = r; });
    async function side() { try { await gate; } finally { log.push('late'); } }
    function f() { side(); return 'done'; }
    f.callThread({ signal: c.signal }).then(v => log.push(v));
  `);
  expect(h.runAttributed()).toEqual(['done @ MAIN']);
  expect(h.cluster.agents).toHaveLength(1);
  h.evaluate('c.abort("late"); open();');
  expect(h.runAttributed()).toEqual([]);
});

test('lifetime: nested worker results remain observable after their spawning agent exits', () => {
  const h = makeCluster(`
    ${tail}
    globalThis.childHandle = undefined;
    function child() { tail(); return 'child'; }
    function parent() { childHandle = child.callThread(); return 'parent'; }
    parent.callThread().then(v => log.push(v));
  `);
  const parent = h.cluster.agents[1];
  expect(h.cluster.runOneThreadJob()).toBe(true);
  h.evaluate('childHandle.then(v => log.push(v));');
  const events = h.runAttributed();
  expect(events).toContain('parent @ MAIN');
  expect(events.filter((e) => e !== 'parent @ MAIN')).toEqual(['first @ THREAD', 'second @ THREAD', 'child @ MAIN']);
  expect(parent.jobQueue.length).toBe(0);
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: an unjoined atomic wait withdraws at close before a live waiter is notified', () => {
  const h = makeCluster(`
    let x: shared int32 = 0;
    globalThis.pending = null;
    function f() { pending = Atomics.waitAsync(ref x, 0); }
    f.callThread();
  `);
  h.cluster.runUntilIdle();
  h.evaluate(`
    pending.catch(e => log.push(e instanceof TypeError));
    Atomics.waitAsync(ref x, 0).then(v => log.push(v));
    log.push(Atomics.notify(ref x, 1));
    log.push(Atomics.notify(ref x, 1));
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join()')).toBe('1,0,true,ok');
});

for (const result of ['pending', 'wait']) {
  test(`lifetime: abort after notify preserves a selected wait for live observers (return ${result})`, () => {
    const h = makeCluster(`
      const c = new AbortController();
      let x: shared int32 = 0;
      const pending = new Promise(() => {});
      function f() {
        globalThis.wait = Atomics.waitAsync(ref x, 0);
        wait.then(() => log.push('closed worker'));
        return ${result};
      }
      f.callThread({ signal: c.signal }).catch(e => log.push(e));
    `);
    expect(h.cluster.runOneThreadJob()).toBe(true);
    h.evaluate(`
      wait.then(v => log.push(v), e => log.push('unexpected ' + e));
      log.push(Atomics.notify(ref x, 1));
      c.abort('stop');
      log.push(Atomics.notify(ref x, 1));
    `);
    expect(h.evaluate('log.join()')).toBe('1,0');
    expect(h.runAttributed().sort()).toEqual(['ok @ MAIN', 'stop @ MAIN']);
    expect(h.cluster.agents).toHaveLength(1);
  });
}

test('lifetime: aborting the middle atomic waiter preserves the order of the others', () => {
  const h = makeCluster(`
    let x: shared int32 = 0;
    const c = new AbortController();
    function park(label) {
      return Atomics.waitAsync(ref x, 0).then(v => label + ' ' + v);
    }
    park.callThread('a').then(v => log.push(v));
    park.callThread({ signal: c.signal }, 'b').catch(e => log.push(e));
    park.callThread('c').then(v => log.push(v));
  `);
  h.cluster.runUntilIdle();
  h.evaluate('c.abort("cancel b");');
  expect(h.runAttributed()).toEqual(['cancel b @ MAIN']);
  for (const label of ['a', 'c']) {
    expect(h.evaluate('String(Atomics.notify(ref x, 1))')).toBe('1');
    expect(h.runAttributed()).toEqual([`${label} ok @ MAIN`]);
  }
  expect(h.evaluate('String(Atomics.notify(ref x, 1))')).toBe('0');
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: cancellation cannot discard an already queued child handle settlement', () => {
  const h = makeCluster(`
    globalThis.c = new AbortController();
    globalThis.childHandle = undefined;
    function child() { return 'child'; }
    function parent() {
      childHandle = child.callThread();
      childHandle.then(() => log.push('closed parent'));
      return new Promise(() => {});
    }
    parent.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  expect(h.cluster.runOneThreadJob()).toBe(true);
  h.evaluate('childHandle.then(v => log.push(v));');
  expect(h.cluster.runOneThreadJob()).toBe(true);
  h.evaluate('c.abort("stop");');
  expect(h.runAttributed().sort()).toEqual(['child @ MAIN', 'stop @ MAIN']);
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: an awaited child publishes on the live parent and both queues drain', () => {
  const h = makeCluster(`
    function child() { Promise.resolve().then(() => log.push('child job')); return 4; }
    async function parent() {
      const value = await child.callThread();
      log.push('parent');
      Promise.resolve().then(() => log.push('parent job'));
      return value + 1;
    }
    parent.callThread().then(v => log.push(v));
  `);
  expect(h.runAttributed()).toEqual(['child job @ THREAD', 'parent @ THREAD', 'parent job @ THREAD', '5 @ MAIN']);
  expect(h.cluster.agents).toHaveLength(1);
});

test('lifetime: draining workers share turns without one consuming the entire queue', () => {
  const h = makeCluster(`
    function f(label) {
      log.push(label);
      Promise.resolve().then(() => {
        log.push(label);
        Promise.resolve().then(() => log.push(label));
      });
    }
    f.callThread("a");
    f.callThread("b");
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join()')).toBe('a,b,a,b,a,b');
});

test('lifetime: a rejected worker retains the exact reason through the final drain', () => {
  const h = makeCluster(`
    globalThis.reason = {};
    globalThis.c = new AbortController();
    function f() {
      Promise.resolve().then(() => {
        c.abort("late");
        Promise.resolve().then(() => log.push("cleanup"));
      });
      throw reason;
    }
    f.callThread({signal: c.signal}).catch(e => log.push(e === reason));
  `);
  expect(h.runAttributed()).toEqual(['cleanup @ THREAD', 'true @ MAIN']);
});

test('lifetime: further jobs do not revive an invalidated reference', () => {
  const h = makeCluster(`
    value class Row { n: uint8; }
    const rows = SoA.withCapacity.<Row>(1);
    rows.push({ n: 2 });
    function f() {
      const ref row = rows[0];
      Promise.resolve().then(() => {
        try { row.n = 4; } catch (e) { log.push(e instanceof TypeError); }
      });
      rows.reserve(64);
    }
    f.callThread().then(() => log.push(rows[0].n));
  `);
  expect(h.runAttributed()).toEqual(['true @ THREAD', '2 @ MAIN']);
});

test('lifetime: the self-driven cluster drains recursively without a second launch', () => {
  const main = new Agent({ features: ['runtime-types'], eventLoopRunType: 'manual' });
  setSurroundingAgent(main);
  const realm = new ManagedRealm();
  const setup = EnsureCompletion(realm.evaluateScriptSkipDebugger(`
    globalThis.log = [];
    ${tail}
    function f() { tail(); return "done"; }
    f.callThread().then(v => log.push(v));
  `));
  expect(setup.Type).toBe('normal');
  for (let n = 0; n < 20 && main.jobQueue.length; n += 1) {
    runSingleJobInQueue(main.jobQueue.shift()!, () => {
      throw new Error('driver failed');
    }, () => {});
  }
  expect(main.jobQueue.length).toBe(0);
  const result = realm.evaluateScriptSkipDebugger('log.join()') as unknown as { Value: { stringValue(): string } };
  expect(result.Value.stringValue()).toBe('first,second,done');
  expect(main.hostDefinedOptions.threadCluster!.agents).toHaveLength(1);
});

test('lifetime: the thread is removed from the cluster when it ends', () => {
  const h = makeCluster(`
    function body() { return 1; }
    body.callThread();
  `);
  expect(h.cluster.agents.length).toBe(2);
  h.cluster.runUntilIdle();
  expect(h.cluster.agents.length).toBe(1);
});

// -- An async thread function ----------------------------------------------------
test('lifetime: an async thread function runs past its first await', () => {
  // #sec-createthread adopts a thenable result. Without the adoption the handle
  // settles with the PROMISE the async function returned the moment it suspended,
  // and the thread is removed while still holding work - so the body past the
  // await never runs and the handle resolves with a promise rather than a result.
  const h = makeCluster(`
    async function body() { log.push('before await'); await null; log.push('after await'); return 42; }
    body.callThread().then(v => { log.push('handle ' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('before await,after await,handle 42');
});

test('lifetime: an async thread function that throws after an await rejects the handle', () => {
  const h = makeCluster(`
    async function body() { await null; throw new TypeError('boom'); }
    body.callThread().catch(e => { log.push('rejected ' + e.message); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('rejected boom');
});

test('lifetime: a plain thenable result is adopted too', () => {
  // Not only async functions: the clause says a thenable, and a hand-rolled one
  // is a thenable.
  const h = makeCluster(`
    function body() { return { then(resolve) { resolve('adopted'); } }; }
    body.callThread().then(v => { log.push('got ' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('got adopted');
});

test('lifetime: the thread is still removed once an adopted result settles', () => {
  const h = makeCluster(`
    async function body() { await null; return 1; }
    body.callThread();
  `);
  expect(h.cluster.agents.length).toBe(2);
  h.cluster.runUntilIdle();
  expect(h.cluster.agents.length).toBe(1);
});

test('cancellation: an abort wakes a wait parked inside an async thread', () => {
  // A wait is a cancellation checkpoint (#sec-thread-cancellation): an abort
  // delivered while the thread is parked in `Atomics.waitAsync` wakes it, and the
  // wait completes abruptly with the abort reason, thrown FROM the wait so the
  // thread's own `catch` runs. That needs the thread to still be alive when the
  // abort arrives, which is why an async thread function is adopted rather than
  // ended when it first suspends (#sec-createthread).
  const h = makeCluster(`
    globalThis.c = new AbortController();
    let a: shared int32 = 0;
    async function park() {
      log.push('parking');
      try { await Atomics.waitAsync(ref a, 0); log.push('woke normally'); }
      catch (e) { log.push('woken by abort: ' + e); }
    }
    park.callThread({ signal: c.signal });
  `);
  // Let the thread reach the park, then abort.
  h.cluster.runOneJob();
  h.evaluate('c.abort("cancelled");');
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(" | ")')).toBe('parking | woken by abort: cancelled');
});

test('callThread works in a host that configured no cluster', () => {
  // The devtools case. Every agent is an agent of a cluster, possibly of one, so
  // a host that has configured none is not a host without threads - it is one
  // that has not been asked yet. A cluster created on demand drives itself from
  // the main agent's job queue, one job per pump, so the threads are
  // interleaved by the host's existing event loop and callThread works in an
  // embedder that has done nothing to enable it.
  const agent = new Agent({ features: ['runtime-types'], eventLoopRunType: 'manual' });
  setSurroundingAgent(agent);
  const realm = new ManagedRealm();
  const evaluate = (source: string) => {
    setSurroundingAgent(agent);
    const c = realm.evaluateScriptSkipDebugger(source) as unknown as { Value: unknown };
    return (c.Value as { stringValue?(): string }).stringValue?.() ?? '';
  };
  evaluate(`
    globalThis.out = 'pending';
    const before = (type [].<uint8>);
    const tuple = Composite([1, 2]);
    function body() { return before === (type [].<uint8>) && tuple === Composite([1, 2]) ? 7 : 0; }
    body.callThread().then((v) => { out = 'resolved ' + v; });
    "";
  `);
  // Drive only the HOST's queue, as an embedder does.
  let guard = 0;
  while (agent.jobQueue.length > 0) {
    guard += 1;
    expect(guard).toBeLessThan(500);
    setSurroundingAgent(agent);
    runSingleJobInQueue(agent.jobQueue.shift()!, () => {}, () => {});
  }
  expect(evaluate('String(out)')).toBe('resolved 7');
});

// -- The options bag -------------------------------------------------------------
test('options: an ordinary first argument is forwarded, not read as a bag', () => {
  const h = makeCluster(`
    function body(o) { return o.value; }
    body.callThread({ value: 9 }).then(v => { log.push('got ' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('got 9');
});

test('options: an empty object is taken as an explicit bag', () => {
  const h = makeCluster(`
    function body(...args) { return args.length; }
    body.callThread({}).then(v => { log.push('args ' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('args 0');
});

test('options: a declared first parameter that admits the object wins over the bag rule', () => {
  // #sec-classifythreadarguments step 4, and the distinctive step of the whole
  // rule: the ambiguity untyped JavaScript cannot resolve, a signature resolves.
  const h = makeCluster(`
    function body(o: { value: uint8 }) { return o.value; }
    body.callThread({ value: 3 }).then(v => { log.push('got ' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('got 3');
});

test('options: the signature overrides even the empty-object bag', () => {
  // Step 4 precedes step 5, so a callee that asks for an object gets the empty
  // object as its argument rather than losing it to an explicit empty bag.
  const h = makeCluster(`
    function body(o: object) { return 'received-object'; }
    body.callThread({}).then(v => { log.push(v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('received-object');
});

test('options: a declared first parameter that refuses the object leaves it a bag', () => {
  const h = makeCluster(`
    function body(n: uint8 = 0) { return n; }
    body.callThread({}).then(v => { log.push('n=' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('n=0');
});

test('options: any signature of an overloaded callee suffices', () => {
  // "a signature whose first parameter admits first" - one is enough. An
  // overloaded callee that can receive the object in at least one of its shapes
  // is a callee the program meant to hand it to; picking among the shapes is
  // overload resolution's job at the call, not this operation's.
  const h = makeCluster(`
    function body(n: uint8): string { return 'num'; }
    function body(x: any): string { return x === undefined ? 'no-arg' : 'got-object'; }
    body.callThread({}).then(v => { log.push(v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('got-object');
});

// -- Cancellation ----------------------------------------------------------------
test('cancellation: an already-aborted signal rejects without spawning a thread', () => {
  const h = makeCluster(`
    globalThis.c = new AbortController();
    c.abort('too late');
    function body() { log.push('body ran'); }
    body.callThread({ signal: c.signal }).catch(e => { log.push('rejected: ' + e); });
  `);
  // No thread was created at all - the cluster is just the main agent.
  expect(h.cluster.agents.length).toBe(1);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('rejected: too late');
});

test('cancellation: aborting before the thread runs abandons its work and rejects', () => {
  const h = makeCluster(`
    globalThis.c = new AbortController();
    function body() { log.push('body ran'); }
    body.callThread({ signal: c.signal }).catch(e => { log.push('rejected: ' + e); });
    c.abort('stop');
  `);
  h.cluster.runUntilIdle();
  // Taking a job from the queue is a checkpoint, so the body never runs.
  expect(h.evaluate('log.join(",")')).toBe('rejected: stop');
});

test('cancellation: a signal that is never aborted changes nothing', () => {
  const h = makeCluster(`
    globalThis.c = new AbortController();
    function body() { log.push('body ran'); return 1; }
    body.callThread({ signal: c.signal }).then(v => { log.push('resolved ' + v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('body ran,resolved 1');
});

test('cancellation: aborted state is readable from another thread', () => {
  // "A computation with no suspension point is cancelled cooperatively, by reading
  // the signal's aborted state, which crosses threads because the signal is an
  // object of the shared heap." The thread reads the same object main aborted.
  const h = makeCluster(`
    globalThis.c = new AbortController();
    function body() { log.push('sees aborted=' + c.signal.aborted); return 1; }
    body.callThread().then(v => { log.push('resolved ' + v); });
    c.abort('x');
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('sees aborted=true,resolved 1');
});

test('an object whose `signal` is not an AbortSignal is an argument, not a bag', () => {
  // Step 6 of #sec-classifythreadarguments tests the BRAND, so an object carrying
  // something else under `signal` is not a bag at all. It is forwarded.
  const h = makeCluster(`
    function body(o) { return 'arg:' + typeof o; }
    body.callThread({ signal: {} }).then(v => { log.push(v); });
  `);
  h.cluster.runUntilIdle();
  expect(h.evaluate('log.join(",")')).toBe('arg:object');
});

test('cancellation: an inherited non-AbortSignal `signal` is a TypeError', () => {
  // The one path that reaches callThread's validation step. Classification counts
  // OWN keys, so an object with none is an explicit empty bag; extraction then
  // uses Get, which walks the prototype chain and finds the inherited value. An
  // inherited REAL signal is used; an inherited non-signal throws here rather
  // than being silently ignored.
  const h = makeCluster('globalThis.body = function () { return 1; };');
  expect(() => h.evaluate('body.callThread(Object.create({ signal: 5 }))')).toThrow();
});

// -- Determinism ----------------------------------------------------------------
test('the interleaving is deterministic across runs', () => {
  const script = `
    globalThis.res = null;
    globalThis.p = new Promise(r => { globalThis.res = r; });
    p.then(() => { log.push('B'); });
    function body() { log.push('A'); res(1); return 1; }
    body.callThread().then(() => { log.push('C'); });
  `;
  const first = makeCluster(script).runAttributed();
  const second = makeCluster(script).runAttributed();
  expect(second).toEqual(first);
});

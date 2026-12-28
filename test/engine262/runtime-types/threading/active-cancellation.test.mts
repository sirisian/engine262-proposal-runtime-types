import { test, expect } from 'vitest';
import {
  Agent, ManagedRealm, runSingleJobInQueue, setSurroundingAgent, ThreadCluster,
} from '#self';

function makeCluster(setup: string) {
  const main = new Agent({ features: ['runtime-types'], eventLoopRunType: 'manual' });
  const cluster = new ThreadCluster(main);
  main.hostDefinedOptions.threadCluster = cluster;
  setSurroundingAgent(main);
  const realm = new ManagedRealm();
  const evaluate = (source: string) => {
    setSurroundingAgent(main);
    const completion = realm.evaluateScriptSkipDebugger(source) as unknown as { Type: string, Value: unknown };
    if (completion.Type === 'throw') {
      throw new Error('evaluation threw');
    }
    return (completion.Value as { stringValue?(): string }).stringValue?.() ?? '';
  };
  evaluate(`globalThis.log = [];\n${setup}`);
  return {
    cluster, main, realm, evaluate, log: () => evaluate('log.join(" | ")'),
  };
}

// Cancellation is checked at the suspended operation. The driver advances
// individual jobs when ordering relative to promise delivery matters.
function startOwner(body: string, setup = '') {
  const h = makeCluster(`
    globalThis.c = new AbortController();
    globalThis.lock = new Lock();
    globalThis.reason = { kind: 'stop' };
    globalThis.gate = new Promise((r, j) => { globalThis.open = r; globalThis.fail = j; });
    globalThis.state = 'initial';
    ${setup}
    async function owner() {
      const release = await lock.asyncHold();
      log.push('in');
      state = 'partial';
      try {
        ${body}
        log.push('normal');
      } finally {
        state = 'repaired';
        release();
        log.push('out');
      }
    }
    owner.callThread({ signal: c.signal }).then(
      v => log.push('ok ' + v), e => log.push(e === reason ? 'aborted' : 'error ' + e)
    );
    globalThis.next = async function () {
      const release = await lock.asyncHold();
      log.push('next ' + state);
      release();
    };
  `);
  // Enter the body, grant the acquisition, then run the owner continuation.
  for (let i = 0; i < 3; i += 1) expect(h.cluster.runOneThreadJob()).toBe(true);
  return h;
}

function checkReleased(h: ReturnType<typeof makeCluster>, prefix: string, result = 'aborted') {
  h.cluster.runUntilIdle();
  const events = h.log().split(' | ');
  const expected = prefix.split(' | ');
  expect(events.slice(0, expected.length)).toEqual(expected);
  expect(events.slice(expected.length).sort()).toEqual(['next repaired', result].sort());
  expect(h.evaluate('lock.hold(() => "free");')).toBe('free');
  expect(h.cluster.agents).toHaveLength(1);
}

test('a pending await unwinds on its owner before the next waiter can observe protected state', () => {
  const h = startOwner('await gate;');
  expect(h.log()).toBe('in');
  h.evaluate('next(); c.abort(reason); log.push("caller");');
  expect(h.log()).toBe('in | caller');
  expect(h.evaluate('state;')).toBe('partial');
  checkReleased(h, 'in | caller | out');
});

for (const [order, action] of [
  ['already fulfilled', 'open(1); c.abort(reason);'],
  ['already rejected', 'fail("earlier"); c.abort(reason);'],
  ['late resolution', 'c.abort(reason); open(1);'],
  ['late rejection', 'c.abort(reason); fail("later");'],
]) {
  test(`await resumes exactly once with the abort reason, ${order}`, () => {
    const h = startOwner(`
      try { await gate; }
      catch (e) { log.push(e === reason ? 'caught' : 'wrong'); await 0; return 'recovered'; }
    `);
    h.evaluate('next(); ' + action);
    checkReleased(h, 'in | caught | out', 'ok recovered');
  });
}

test('cancellation can interrupt an await of an immediate value before its reaction runs', () => {
  const h = startOwner('await 0;');
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | out');
});

test('an asynchronous finally retains the lock and the handle until cleanup finishes', () => {
  const h = startOwner(`
    try { await gate; }
    finally { log.push('repair'); await cleanup; log.push('finished'); }
  `, 'globalThis.cleanup = new Promise(r => { globalThis.finish = r; });');
  h.evaluate('next(); c.abort(reason);');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('in | repair');
  expect(h.cluster.agents).toHaveLength(2);
  h.evaluate('open(10); c.abort("again");');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('in | repair');
  h.evaluate('finish();');
  checkReleased(h, 'in | repair | finished | out');
});

test('a cleanup throw replaces the reason through normal finally semantics', () => {
  const h = startOwner('try { await gate; } finally { throw "repair failed"; }');
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | out', 'error repair failed');
});

test('a helper unwinds before its caller can release the holding', () => {
  const h = startOwner('await middle();', `
    async function child() {
      try { await gate; } finally { log.push('child'); await 0; log.push('child done'); }
    }
    async function middle() { try { await child(); } finally { log.push('middle'); } }
  `);
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | child | child done | middle | out');
});

test('a direct async helper can handle cancellation and supply its ordinary result', () => {
  const h = startOwner('return await child();', `
    async function child() {
      try { await gate; }
      catch (e) { log.push('recovered ' + (e === reason)); await 0; return 'value'; }
    }
  `);
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | recovered true | out', 'ok value');
});

test('another agent awaiting the same promise retains its own reaction', () => {
  const h = startOwner('await gate;', `
    gate.then(v => log.push('main ' + v));
    async function watch() { const v = await gate; log.push('peer ' + v); }
  `);
  h.evaluate('watch.callThread();');
  h.cluster.runUntilIdle();
  h.evaluate('c.abort(reason);');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('in | out | aborted');
  h.evaluate('open("value");');
  h.cluster.runUntilIdle();
  expect(h.log().split(' | ').slice(3).sort()).toEqual(['main value', 'peer value']);
  expect(h.cluster.agents).toHaveLength(1);
});

test('abort from the owner itself waits for a checkpoint and preserves ordinary cleanup', () => {
  const h = startOwner('c.abort(reason); log.push("sync"); await gate;');
  expect(h.log()).toBe('in | sync');
  h.evaluate('next();');
  checkReleased(h, 'in | sync | out');
});

test('abort unwinds using declarations in the active section', () => {
  const h = startOwner('using other = second.acquire(); await gate;', 'globalThis.second = new Lock();');
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | out');
  expect(h.evaluate('second.hold(() => "disposed");')).toBe('disposed');
});

test('a scoped guard can be the original holding across await', () => {
  const h = makeCluster(`
    globalThis.lock = new Lock();
    globalThis.c = new AbortController();
    async function own() {
      using guard = lock.acquire();
      try { await new Promise(() => {}); } finally { log.push('finally'); }
    }
    own.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  h.cluster.runUntilIdle();
  h.evaluate('c.abort("reason");');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('finally | reason');
  expect(h.evaluate('lock.hold(() => "free");')).toBe('free');
});

test('forgetting to release a delivered holding does not publish an incomplete update on abort', () => {
  const h = makeCluster(`
    globalThis.lock = new Lock();
    globalThis.c = new AbortController();
    async function own() {
      const release = await lock.asyncHold();
      log.push(typeof release);
      try { await new Promise(() => {}); } finally { log.push('no release'); }
    }
    own.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  h.cluster.runUntilIdle();
  h.evaluate('c.abort("stop");');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('function | no release | stop');
  expect(() => h.evaluate('lock.acquire();')).toThrow();
});

test('an unrelated owner job between fulfillment and the awaiting reaction cannot consume the grant', () => {
  const h = makeCluster(`
    globalThis.c = new AbortController();
    globalThis.lock = new Lock();
    async function own() {
      const p = lock.asyncHold();
      Promise.resolve().then(() => log.push('unrelated'));
      const release = await p;
      try { log.push('body'); } finally { release(); }
    }
    own.callThread({signal: c.signal}).catch(e => log.push(e));
  `);
  for (let i = 0; i < 3; i += 1) expect(h.cluster.runOneThreadJob()).toBe(true);
  expect(h.log()).toBe('unrelated');
  h.evaluate('c.abort("stop");');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('unrelated | stop');
  expect(h.evaluate('lock.hold(() => "free");')).toBe('free');
});

// The four checkpoints follow the grant, adoption job, internal forwarding
// reaction and normal Await delivery, in that order.
for (const turns of [2, 3, 4, 5]) {
  test(`a forwarded grant belongs to the owner only on delivery (abort after job ${turns})`, () => {
    const h = makeCluster(`
      globalThis.c = new AbortController();
      globalThis.lock = new Lock();
      async function take() { return lock.asyncHold(); }
      async function own() {
        const release = await take();
        log.push('body');
        try { await new Promise(() => {}); }
        finally { log.push('cleanup'); release(); }
      }
      own.callThread({signal: c.signal}).catch(e => log.push(e));
    `);
    for (let i = 0; i < turns; i += 1) expect(h.cluster.runOneThreadJob()).toBe(true);
    expect(h.log()).toBe(turns === 5 ? 'body' : '');
    h.evaluate('c.abort("stop");');
    h.cluster.runUntilIdle();
    expect(h.log()).toBe(turns === 5 ? 'body | cleanup | stop' : 'stop');
    expect(h.evaluate('lock.hold(() => "free");')).toBe('free');
    expect(h.cluster.agents).toHaveLength(1);
  });
}

test('a second fulfilled grant cannot overwrite the first unobserved one', () => {
  const h = makeCluster(`
    globalThis.a = new Lock();
    globalThis.b = new Lock();
    globalThis.c = new AbortController();
    async function own() {
      const pa = a.asyncHold();
      const pb = b.asyncHold();
      const ra = await pa;
      const rb = await pb;
      log.push('body'); rb(); ra();
    }
    own.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  for (let i = 0; i < 3; i += 1) expect(h.cluster.runOneThreadJob()).toBe(true);
  h.evaluate('c.abort("stop");');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('stop');
  expect(h.evaluate('a.hold(() => b.hold(() => "free"));')).toBe('free');
});

test('condition reacquisition cannot be bypassed by cancellation of a caller awaiting a helper', () => {
  const h = startOwner('await helper();', `
    globalThis.cond = new Condition();
    async function helper() {
      try { await cond.asyncWait(lock); } finally { log.push('helper'); }
    }
  `);
  h.cluster.runUntilIdle();
  h.evaluate('globalThis.guard = lock.acquire(); c.abort(reason); next();');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('in');
  h.evaluate('guard[Symbol.dispose]();');
  checkReleased(h, 'in | helper | out');
});

test('independent awaits are interrupted without cancelling the input they share', () => {
  const h = startOwner(`
    async function side() { try { await gate; } finally { log.push('side'); } }
    side().catch(() => {});
    await gate;
  `);
  h.evaluate('c.abort(reason);');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('in | side | out | aborted');
  expect(h.cluster.agents).toHaveLength(1);
});

test('a pending second acquisition does not hide the ordinary suspension of the active owner', () => {
  const h = startOwner(`
    lock.asyncHold().catch(e => log.push('queued ' + (e === reason)));
    await gate;
  `);
  h.evaluate('next(); c.abort(reason);');
  h.cluster.runUntilIdle();
  const events = h.log().split(' | ');
  expect(events).toContain('out');
  expect(events).toContain('queued true');
  expect(events).toContain('aborted');
  expect(events).toContain('next repaired');
  expect(events.indexOf('out')).toBeLessThan(events.indexOf('next repaired'));
  expect(h.evaluate('lock.hold(() => "free");')).toBe('free');
});

test('a signal shared by two owners wakes both without changing the common promise', () => {
  const h = makeCluster(`
    globalThis.c = new AbortController();
    globalThis.a = new Lock();
    globalThis.b = new Lock();
    globalThis.gate = new Promise(r => { globalThis.go = r; });
    async function own(which, name) {
      const release = await which.asyncHold();
      try { await gate; } finally { log.push(name); release(); }
    }
    own.callThread({signal:c.signal}, a, 'a').catch(e => log.push('a ' + e));
    own.callThread({signal:c.signal}, b, 'b').catch(e => log.push('b ' + e));
    gate.then(v => log.push(v));
  `);
  h.cluster.runUntilIdle();
  h.evaluate('c.abort("stop");');
  h.cluster.runUntilIdle();
  expect(h.log().split(' | ').sort()).toEqual(['a', 'a stop', 'b', 'b stop']);
  expect(h.evaluate('a.hold(() => b.hold(() => "free"));')).toBe('free');
  h.evaluate('go("still live");');
  h.cluster.runUntilIdle();
  expect(h.log().endsWith(' | still live')).toBe(true);
});

test('a foreign handler cannot mark an owner grant as observed', () => {
  const h = makeCluster(`
    globalThis.lock = new Lock();
    globalThis.c = new AbortController();
    async function own() {
      globalThis.ticket = lock.asyncHold();
      const release = await ticket;
      try { log.push('entered'); } finally { release(); }
    }
    own.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  expect(h.cluster.runOneThreadJob()).toBe(true);
  h.evaluate(`
    ticket.then(release => {
      try { release(); } catch (e) { log.push(e instanceof TypeError); }
      c.abort('stop');
    });
  `);
  expect(h.cluster.runOneThreadJob()).toBe(true);
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('true | stop');
  expect(h.evaluate('lock.hold(() => "free");')).toBe('free');
});

test('an owner handler receiving the release prevents automatic release on later abort', () => {
  const h = makeCluster(`
    globalThis.lock = new Lock();
    globalThis.c = new AbortController();
    async function own() {
      const ticket = lock.asyncHold();
      ticket.then(release => { log.push(typeof release); });
      await new Promise(() => {});
    }
    own.callThread({ signal: c.signal }).catch(e => log.push(e));
  `);
  h.cluster.runUntilIdle();
  h.evaluate('c.abort("stop");');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('function | stop');
  expect(() => h.evaluate('lock.acquire();')).toThrow();
});

test('cancellation of a pending thenable neither reads then twice nor adopts its late result', () => {
  const h = startOwner('await thenable;', `
    globalThis.thenable = { get then() {
      log.push('get');
      return r => { globalThis.accept = r; };
    } };
  `);
  h.cluster.runUntilIdle();
  h.evaluate('c.abort(reason); next(); accept(12);');
  checkReleased(h, 'in | get | out');
});

test('an aborted suspension detaches both of its reactions and leaves other observers registered', () => {
  const h = startOwner('await gate;', 'gate.then(null, () => {});');
  setSurroundingAgent(h.main);
  const mainRealm = h.realm;
  const gate = (mainRealm.evaluateScriptSkipDebugger('gate;') as unknown as {
    Value: { PromiseFulfillReactions: unknown[], PromiseRejectReactions: unknown[] },
  }).Value;
  expect(gate.PromiseFulfillReactions).toHaveLength(2);
  h.evaluate('c.abort(reason);');
  h.cluster.runUntilIdle();
  expect(gate.PromiseFulfillReactions).toHaveLength(1);
  expect(gate.PromiseRejectReactions).toHaveLength(1);
});

test('the default cluster restarts when an idle owner is cancelled and again for late cleanup', () => {
  const main = new Agent({ features: ['runtime-types'], eventLoopRunType: 'manual' });
  setSurroundingAgent(main);
  const realm = new ManagedRealm();
  const evaluate = (source: string) => {
    const result = realm.evaluateScriptSkipDebugger(source) as unknown as { Type: string, Value: unknown };
    expect(result.Type).toBe('normal');
    return (result.Value as { stringValue?(): string }).stringValue?.() ?? '';
  };
  function drainMain() {
    let steps = 0;
    while (main.jobQueue.length) {
      steps += 1;
      expect(steps).toBeLessThan(100);
      runSingleJobInQueue(main.jobQueue.shift()!, () => {
        throw new Error('job failed');
      }, () => {});
    }
  }
  evaluate(`
    globalThis.c = new AbortController();
    globalThis.lock = new Lock();
    globalThis.log = [];
    globalThis.cleanup = new Promise(r => { globalThis.finish = r; });
    async function f() {
      const release = await lock.asyncHold();
      log.push('in');
      try { await new Promise(() => {}); }
      finally { log.push('finally'); await cleanup; release(); }
    }
    f.callThread({signal:c.signal}).catch(e => log.push(e));
  `);
  drainMain();
  expect(evaluate('log.join();')).toBe('in');
  evaluate('c.abort("stop");');
  drainMain();
  expect(evaluate('log.join();')).toBe('in,finally');
  evaluate('finish();');
  drainMain();
  expect(evaluate('log.join();')).toBe('in,finally,stop');
  expect(evaluate('lock.hold(() => "free");')).toBe('free');
});

for (const state of ['before adoption job', 'after adoption job']) {
  test(`an intrinsic promise forwarding a helper preserves cleanup ${state}`, () => {
    const h = startOwner('await forward();', `
      async function child() {
        try { await gate; } finally { log.push('inner'); await 0; log.push('inner done'); }
      }
      async function pass() { return child(); }
      async function forward() { return pass(); }
    `);
    if (state === 'after adoption job') h.cluster.runUntilIdle();
    h.evaluate('next(); c.abort(reason);');
    checkReleased(h, 'in | inner | inner done | out');
  });
}

test('a replacement then remains opaque and is not read again on abort', () => {
  const h = startOwner('await forward();', `
    const replacement = new Promise(() => {});
    Object.defineProperty(replacement, 'then', {
      get() { log.push('get'); return function () { log.push('called'); }; }
    });
    async function forward() { return replacement; }
  `);
  h.cluster.runUntilIdle();
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | get | called | out');
});

test('a suspended async generator request completes cleanup before the caller releases', () => {
  const h = startOwner('await values().next();', `
    async function* values() {
      try { await gate; yield 1; }
      finally { log.push('generator'); await 0; log.push('generator done'); }
    }
  `);
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | generator | generator done | out');
});

test('reacquisition through a returned condition promise still precedes owner unwinding', () => {
  const h = startOwner('await wait();', `
    globalThis.cond = new Condition();
    async function wait() { return cond.asyncWait(lock); }
  `);
  h.cluster.runUntilIdle();
  h.evaluate('globalThis.guard = lock.acquire(); c.abort(reason); next();');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('in');
  h.evaluate('guard[Symbol.dispose]();');
  checkReleased(h, 'in | out');
});

test('abort between condition settlement and resumption keeps the restored holding for cleanup', () => {
  const h = startOwner('await cond.asyncWait(lock);', 'globalThis.cond = new Condition();');
  h.cluster.runUntilIdle();
  h.evaluate('cond.notify();');
  expect(h.cluster.runOneThreadJob()).toBe(true);
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | out');
});

test('a parked atomic wait is interrupted through the wait, including a retry during cleanup', () => {
  const h = startOwner(`
    try { await Atomics.waitAsync(ref x, 0); }
    finally {
      try { await Atomics.waitAsync(ref x, 0); }
      catch (e) { log.push('retry ' + (e === reason)); }
    }
  `, 'let x: shared int32 = 0;');
  h.cluster.runUntilIdle();
  h.evaluate('next(); c.abort(reason);');
  checkReleased(h, 'in | retry true | out');
  expect(h.evaluate('String(Atomics.notify(ref x, 1));')).toBe('0');
});

test('an invalidated reference stays invalid while the owner unwinds', () => {
  const h = startOwner(`
    const ref element = records[0];
    try { await gate; }
    finally {
      try { element.a = 7; } catch (e) { log.push(e instanceof TypeError); }
    }
  `, `
    value class Row { a: uint8; }
    const records = SoA.withCapacity.<Row>(2);
    records.push({ a: 1 });
  `);
  h.evaluate('records.reserve(64); next(); c.abort(reason);');
  checkReleased(h, 'in | true | out');
  expect(h.evaluate('String(records[0].a);')).toBe('1');
});

test('a cycle of suspended functions unwinds once rather than recursing or waiting forever', () => {
  const h = startOwner(`
    let a, b;
    async function first() { await 0; try { await b; } finally { log.push('first'); } }
    async function second() { await 0; try { await a; } finally { log.push('second'); } }
    a = first();
    b = second();
    await a;
  `);
  h.cluster.runUntilIdle();
  h.evaluate('next(); c.abort(reason);');
  h.cluster.runUntilIdle();
  const events = h.log().split(' | ');
  expect(events[0]).toBe('in');
  expect(events.slice(1, 3).sort()).toEqual(['first', 'second']);
  expect(events[3]).toBe('out');
  expect(events.slice(4).sort()).toEqual(['aborted', 'next repaired']);
});

test('a reference loop stays pinned across await and async cancellation cleanup', () => {
  const h = startOwner(`
    try {
      for (let ref p of rows) {
        try { await gate; }
        finally {
          try { rows.pop(); } catch (e) { log.push(e.name); }
          await cleanup;
          p = 9;
        }
      }
    } finally { log.push(rows.push(3)); }
  `, `
    const rows:[].<uint8> = [1, 2];
    globalThis.cleanup = new Promise(r => { globalThis.finish = r; });
  `);
  const resize = 'let result = ""; try { rows.shift(); } catch(e) { result = e.name; } String([result,rows]);';
  expect(h.evaluate(`{ ${resize} }`)).toBe('TypeError,1,2');
  h.evaluate('next(); c.abort(reason);');
  h.cluster.runUntilIdle();
  expect(h.log()).toBe('in | TypeError');
  expect(h.evaluate(`{ ${resize} }`)).toBe('TypeError,1,2');
  h.evaluate('finish();');
  checkReleased(h, 'in | TypeError | 3 | out');
  expect(h.evaluate('String([rows.pop(), rows]);')).toBe('3,9,2');
});

test('worker exit releases abandoned awaits but preserves an exported generator loop', () => {
  const h = makeCluster(`
    const a = [1], b = [2];
    async function pending(){for(const ref x of a) await new Promise(() => {});}
    function* walk(){for(const ref y of b) yield y;}
    function worker(){pending(); globalThis.it = walk(); it.next();}
    worker.callThread();
  `);
  h.cluster.runUntilIdle();
  expect(h.cluster.agents).toHaveLength(1);
  expect(h.evaluate(`
    a.push(3); let result = "";
    try { b.push(4); } catch(e) { result=e.name; }
    it.return(); b.push(5); String([result,a,b]);
  `)).toBe('TypeError,1,3,2,5');
});

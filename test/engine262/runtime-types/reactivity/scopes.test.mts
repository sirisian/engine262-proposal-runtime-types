import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('dispose during acquisition, late registration and reentrant queued callbacks', () => {
  const h = mount(`let channel = "news", current = "", count = 0, released = 0;
    const pending = [];
    function choose(name) { current = ""; channel = name; }
    function listen(name, f) {
      count++; pending.push(f);
      if (name === "closing") stop();
      return function () { count--; released++; out.push(arguments.length); };
    }
    const stop = effect.scoped(() => channel, (target, run) => {
      run.defer(listen(target, text => {
        if (!run.closed && channel === target) current = text;
      }));
    });
    globalThis.ui = { choose, stop, send: (i, text) => pending[i](text),
      state: () => [current, count, released] };`);
  const steps = [
    ['', ['', 1, 0]],
    ['ui.send(0, "First")', ['First', 1, 0]],
    ['ui.choose("sport");ui.send(0, "before cleanup")', ['', 1, 1]],
    ['ui.send(0, "old")', ['', 1, 1]],
    ['ui.send(1, "Score")', ['Score', 1, 1]],
    ['ui.choose("closing")', ['', 0, 3]],
    ['ui.stop();ui.send(2, "queued")', ['', 0, 3]],
  ] as const;
  for (const [action, state] of steps) {
    if (action) h.command(action);
    h.drain();
    expect(h.sample('ui.state()')).toEqual(state);
  }
  expect(h.sample()).toEqual([0, 0, 0]);
  expect(h.errors).toEqual([]);
});

test('cleanup reverses B to A, forcing fresh acquisition, then an equal selection keeps A', () => {
  const h = mount(`let target = "A", revision = 0, noise = 0;
    const stop = effect.scoped(() => { revision; return target; }, function (value, run) {
      out.push(arguments.length, "open" + value, noise);
      run.defer(() => {
        out.push("close" + value, run.closed, noise);
        if (target === "B") target = "A";
      });
    });
    globalThis.ui = { stop, bump: () => revision++, noise: () => noise++, next: () => target = "B" };`);
  h.drain();
  h.command('ui.noise()');
  expect(h.step()).toBe(false);
  h.command('ui.next()');
  h.drain();
  h.command('ui.bump()');
  h.drain();
  expect(h.sample()).toEqual([2, 'openA', 0, 'closeA', true, 1, 2, 'openA', 1]);
  h.command('ui.stop()');
  expect(h.sample('out.slice(-3)')).toEqual(['closeA', true, 1]);
});

test('partial setup unwinds in reverse, independent release errors drain on explicit stop', () => {
  const h = mount(`let input = 0;
    const stop = effect.scoped(() => { input; return "same"; }, (value, run) => {
      out.push(value);
      run.defer(() => { out.push(1); throw "first"; });
      run.defer(() => { out.push(2); if (input) stop(); throw "second"; });
      if (!input) throw "setup";
      globalThis.saved = run;
    });
    globalThis.ui = { stop, retry: () => input++ };`);
  const errors = () => h.errors.map((e) => (e as { stringValue(): string }).stringValue());
  h.drain();
  expect(h.sample()).toEqual(['same', 2, 1]);
  expect(errors()).toEqual(['setup', 'second', 'first']);
  h.command('ui.retry()');
  h.drain();
  h.command('ui.stop(); ui.stop(); saved.defer(() => out.push(saved.closed))');
  expect(h.sample()).toEqual(['same', 2, 1, 'same', 2, 1, true]);
  h.drain();
  expect(errors()).toEqual(['setup', 'second', 'first', 'second', 'first']);
});

test('a failed selection retires a run and recovers an equal value', () => {
  const h = mount(`let failed = false;
    effect.scoped(() => { if (failed) throw "bad"; return 4; }, (n, run) => {
      out.push(n); run.defer(() => out.push(run.closed));
    });
    globalThis.flip = () => failed = !failed;`);
  h.drain();
  h.command('flip()');
  h.drain();
  h.command('flip()');
  h.drain();
  expect(h.sample()).toEqual([4, true, 4]);
  expect(h.errors).toHaveLength(1);
});

test('a host failing before it returns a handle unwinds its own acquisition', () => {
  const h = mount(`let live = 0;
    function acquire() {
      live++;
      try { throw "registration"; } catch (e) { live--; throw e; }
    }
    effect.scoped(() => 1, (_, run) => {
      run.defer(() => out.push(live, run.closed));
      run.defer(acquire());
    });`);
  h.drain();
  expect(h.sample()).toEqual([0, true]);
  expect(h.errors).toHaveLength(1);
});

test('a request rechecks ownership after reentry and retires its ticket before publishing', () => {
  const h = mount(`let current, reply;
    function request(run) {
      const ticket = {};
      current = ticket;
      return (text, hook) => {
        if (run.closed || current !== ticket) return;
        if (hook) hook();
        if (run.closed || current !== ticket) return;
        current = undefined;
        out.push(text);
      };
    }
    const stop = effect.scoped(() => 1, (_, run) => {
      reply = request(run);
      globalThis.next = () => { reply = request(run); };
      run.defer(() => { current = undefined; });
    });
    globalThis.send = (text, hook) => reply(text, hook);
    globalThis.stop = stop;`);
  h.drain();
  h.command('send("stale", next); send("fresh"); send("twice"); next(); send("closed", stop);');
  expect(h.sample()).toEqual(['fresh']);
});

test('duplicate releases drain once per registration and closed is read-only', () => {
  const h = mount(`const stop = effect.scoped(() => 1, (_, run) => {
      const f = () => out.push(run.closed);
      run.defer(f); run.defer(f);
      try { run.closed = true; } catch (e) { out.push(e.name); }
    });
    globalThis.stop = stop;`);
  h.drain();
  h.command('stop(); stop()');
  expect(h.sample()).toEqual(['TypeError', true, true]);
});

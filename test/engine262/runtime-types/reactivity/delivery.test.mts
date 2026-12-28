import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('all candidates precede delivery, a write supersedes staged zero and a stop cancels a sibling', () => {
  const h = mount(`globalThis.start = () => { let x = 0;
    effect(() => 42, n => { out.push(n); x = 1; cancel(); });
    effect(() => x, n => out.push(n));
    const cancel = effect(() => x, () => out.push("cancelled"));
    const pending = effect(() => { throw "selected"; }, () => out.push(99));
    pending(); pending(); };`);
  h.command('start()');
  expect(h.sample()).toEqual([]);
  expect(h.step()).toBe(true);
  expect(h.sample()).toEqual([42]);
  h.drain();
  expect(h.sample()).toEqual([42, 1]);
  expect(h.errors).toEqual([]);
});

test('groups return values, retain successful stores on throw, and close at a returned promise', () => {
  const h = mount(`let x = 0;
    @memo const double = x * 2;
    effect(() => double, v => out.push("sink" + v));
    globalThis.reverse = () => Changes.group(() => {
      x = 1; out.push(double); Changes.group(() => { x = 0; }); return 7;
    });
    globalThis.fail = () => { try {
      Changes.group(() => { x = 2; throw 8; });
    } catch (e) { out.push(e, double); } };
    globalThis.later = () => {
      const p = Promise.resolve();
      const returned = Changes.group(() => { x = 3; return p; });
      out.push(returned === p); returned.then(() => { x = 4; });
    };`);
  h.drain();
  h.command('out.push(reverse())');
  h.drain();
  h.command('fail()');
  expect(h.sample()).toEqual(['sink0', 2, 7, 8, 4]);
  h.drain();
  h.command('later()');
  h.drain();
  expect(h.sample()).toEqual(['sink0', 2, 7, 8, 4, 'sink4', true, 'sink6', 'sink8']);
});

test('typed callbacks use exact arity and sinks never collect incidental reads', () => {
  const h = mount(`let x: uint8 = 7, noise = 0;
    function select(): uint8 { return x; }
    function sink(v: uint8) { out.push(arguments.length, v, noise); }
    const stop = effect(select, sink);
    globalThis.change = () => { x = 8; };
    globalThis.noise = () => { noise++; };
    globalThis.stop = stop;`);
  h.drain();
  h.command('noise()');
  expect(h.step()).toBe(false);
  h.command('change()');
  h.drain();
  h.command('stop(); stop()');
  expect(h.sample()).toEqual([1, 7, 0, 1, 8, 1]);
  expect(h.errors).toEqual([]);
});

test('selection and sink failures do not block the clock, errors are reported after delivery', () => {
  const h = mount(`let fail = true, time = 0;
    globalThis.listen = () => {
    effect(() => { if (fail) throw "selector"; return 1; }, v => out.push(v));
    effect(() => time, () => { throw "sink"; });
    effect(() => time, n => out.push("clock" + n));
    };
    globalThis.repair = () => { fail = false; time++; };`);
  const reports: unknown[] = [];
  h.agent.hostDefinedOptions.uncaughtExceptionTrackers!.add(() => reports.push(h.sample('out.length')));
  h.command('listen()');
  h.drain();
  expect(reports).toEqual([1, 1]);
  h.command('repair()');
  h.drain();
  expect(h.sample()).toEqual(['clock0', 1, 'clock1']);
  expect(h.errors.map((e) => (e as { stringValue(): string }).stringValue())).toEqual(['selector', 'sink', 'sink']);
});

test('SameValue comparison keeps NaN stable and distinguishes signed zero', () => {
  const h = mount(`let i = 0;
    const values = [NaN, NaN, 0, -0];
    effect(() => values[i], n => out.push(Object.is(n, -0) ? "-" : String(n)));
    globalThis.advance = () => i++;`);
  h.drain();
  for (let i = 0; i < 3; i += 1) {
    h.command('advance()');
    h.drain();
  }
  expect(h.sample()).toEqual(['NaN', '0', '-']);
});

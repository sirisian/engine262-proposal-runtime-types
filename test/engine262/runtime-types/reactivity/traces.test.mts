import { expect, test } from 'vitest';
import { fixture, TestHost } from './driver.mts';

const cases = JSON.parse(fixture('cases.json')).cases as {
  id: string; steps: { expected: unknown[] }[]; variants: { expected: unknown[] }[];
}[];

// Use the pinned modules verbatim. The manifest is data, never source code.
function trace(id: string, setup: string, expose: string, actions: string[], expression: string, before = '') {
  const scenario = cases.find((c) => c.id === id)!;
  const h = new TestHost();
  h.command('globalThis.out = []; globalThis.host = {};' + setup);
  h.load(fixture(id + '.rt.js.txt') + '\n' + expose);
  expect(h.sample()).toEqual([]);
  expect(actions).toHaveLength(scenario.steps.length);
  for (const [i, action] of actions.entries()) {
    if (action) h.command(action);
    if (before) h.command(before);
    h.drain();
    expect(h.sample(expression), action).toEqual(scenario.steps[i].expected);
    expect(h.errors).toEqual([]);
  }
  return h;
}

test('open, switch equal edges, edit, close twice, pull a retained memo', () => {
  trace('bindings', 'host.record = n => out.push(n);',
    'globalThis.ui = { pull, switchToRight, editLeft, editRight, closeAndEdit };',
    ['', 'ui.switchToRight()', 'ui.editLeft()', 'ui.editRight()', 'ui.closeAndEdit()'],
    '[preview, out]', 'globalThis.preview = ui.pull()');
  const h = new TestHost();
  h.command('globalThis.out = []; globalThis.host = {record: n => out.push(n)}');
  h.load(fixture('bindings.rt.js.txt') + '\nclose(); globalThis.getValue = pull;');
  h.drain();
  expect(h.sample('[getValue(), out]')).toEqual(cases.find((c) => c.id === 'bindings')!.variants[0].expected);
});

test('nested cart preview, same receipt and net-zero reversal', () => {
  trace('cart', 'host.showTotal = n => out.push(n); host.preview = n => host.last = n; host.last = "—";',
    `globalThis.ui = {bundle, set: () => { unit = 500; },
       reverse: () => Changes.group(() => { unit = 900; host.preview(due); unit = 450; })};`,
    ['', 'ui.bundle(3, 400)', 'ui.bundle(4, 300)', 'ui.set()', 'ui.bundle(1, 450)', 'ui.reverse()'],
    '[host.last, out.join(" ? ")]');
});

test('cyclic components recover even with catches inside the graph', () => {
  trace('cycle', '', `import { isCycle } from "./reactivity.js";
    host.isCycle = isCycle;
    globalThis.ui = { read: () => [left, right, extra], link: b => linked = b,
      base: n => base = n, expand: () => expanded = true };`,
  ['', '', 'ui.link(false)', 'ui.base(30)', 'ui.link(true)', 'ui.base(9)', 'ui.link(false)',
    'ui.expand()', 'ui.link(true)', 'ui.link(false)', 'ui.base(20)'], 'ui.read()');
});

test('the host samples its clock only at wake and ignores a queued wake after close', () => {
  const h = trace('clock', `host.time = 0; host.clock = () => host.time; host.countdown = n => out.push(n);
    host.onWake = f => { host.wake = host.lateWake = f; return () => { host.wake = null; }; };
    host.tick = n => host.time += n;`, 'globalThis.ui = { extend, close, time: () => now };',
  ['', 'host.tick(1000);host.wake()', 'host.tick(3200)', 'host.wake()', 'host.wake()',
    'host.tick(1300);ui.extend(2000)', 'host.tick(2000);host.wake()', 'ui.close();host.tick(1000);host.lateWake()'],
  '[host.time, out[out.length-1], out.length, ui.time()]');
  expect(h.sample('host.wake')).toBeNull();
});

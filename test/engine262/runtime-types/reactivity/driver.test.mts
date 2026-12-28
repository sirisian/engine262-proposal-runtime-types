import { expect, test } from 'vitest';
import { observeScript } from '../harness.mts';
import { compare, corpus, observe, TestHost } from './driver.mts';

test('wrong exception site fails even with the same TypeError and final storage', async () => {
  const input = corpus.cases.find((c) => c.id === 'splice-locked')!;
  const actual = await observe(input, 'automatic');
  compare(actual, input.expected);
  const changed = structuredClone(input.expected);
  (changed.result as { site: string }).site = 'admission';
  expect(() => compare(actual, changed)).toThrow();
});

test('removing a real edit from a net-zero group fails comparison', async () => {
  const input = corpus.cases.find((c) => c.id === 'history-prefix')!;
  const actual = await observe(input, 'automatic');
  compare(actual, input.expected);
  const dropped = structuredClone(actual) as { result: { events: string[][] } };
  dropped.result.events.shift();
  expect(() => compare(dropped, input.expected)).toThrow();
});

test('jobs are manual, bounded and local to the owner agent', () => {
  const a = new TestHost();
  const b = new TestHost();
  const read = (host: TestHost) => (host.evaluate('globalThis.log;').Value as { stringValue(): string }).stringValue();
  for (const host of [a, b]) {
    expect(host.evaluate(`globalThis.log = ""; Promise.resolve().then(() => { log += "a"; })
      .then(() => { log += "b"; });`).Type).toBe('normal');
    expect(read(host)).toBe('');
  }
  expect(a.step()).toBe(true);
  expect(read(a)).toBe('a');
  expect(read(b)).toBe('');
  expect(() => b.drain(1)).toThrow(/limit/u);
  b.drain();
  a.drain();
  expect(read(a)).toBe('ab');
  expect(read(b)).toBe('ab');
  expect(a.step()).toBe(false);
});

test('clock, cancellation, reentrant setup and isolated failed callbacks', () => {
  const host = new TestHost();
  const failure = new Error('setup');
  const cancel = host.after(5, () => host.events.push('cancelled'));
  cancel();
  host.after(10, () => host.events.push('later'));
  host.after(2, () => {
    throw failure;
  });
  host.after(2, () => host.events.push('first'));
  host.tick(10);
  expect(host.clock()).toBe(10);
  expect(() => host.tick(-1)).toThrow(RangeError);
  expect(host.errors).toEqual([failure]);
  let closed = false;
  const release = host.listen('room', (text) => host.events.push(text), () => {
    closed = true;
  });
  if (closed) release();
  release();
  host.message('room', 'obsolete');
  expect(host.counters).toMatchObject({ edges: 0, disposals: 1 });
  compare(host.events, ['first', 'later']);
});

test('duplicate callbacks are observable separately from edge and disposal counts', () => {
  const host = new TestHost();
  const receive = (text: string) => host.events.push(text);
  const left = host.listen('room', receive);
  const right = host.listen('room', receive);
  host.message('room', 'a');
  expect(() => compare(host.events, ['a'])).toThrow();
  left();
  host.message('room', 'b');
  right();
  compare(host.events, ['a', 'a', 'b']);
  expect(host.counters).toMatchObject({ edges: 0, disposals: 2 });
});

test('stale frames, out-of-order replies, revocation and one-shot reentry', () => {
  const host = new TestHost();
  const stale = host.request();
  const fresh = host.request();
  const commit = () => host.events.push('B');
  host.enqueue(() => stale(() => host.events.push('A')));
  let reentered = true;
  host.enqueue(() => fresh(() => {
    commit();
    reentered = fresh(commit);
  }));
  host.reply(1);
  expect(() => host.reply(1)).toThrow(RangeError);
  host.reply();
  expect(reentered).toBe(false);
  compare(host.events, ['B']);
  expect(() => compare([...host.events, 'A'], ['B'])).toThrow();
  const followUp = host.enqueue(() => host.events.push('reply'));
  expect(followUp).toBe(2);
  host.reply(followUp);
  const revoked = host.request();
  host.permit(false);
  expect(() => host.request()).toThrow(/Permission/u);
  host.permit(true);
  expect(revoked(commit)).toBe(false);
  expect(host.counters).toMatchObject({ requests: 3, retained: 0 });
  compare(host.events, ['B', 'reply']);
});

// Characterize the current checker separately from the consumer-free control.
// A later direct assignment and a call to switchToRight have different
// checking outcomes at this revision. Revisit before delayed memo checking.
test('direct-assignment variant currently rejects the captured condition before entry', () => {
  const result = observeScript(`let useLeft: boolean = true;
    function pull() { return useLeft ? 7 : 9; }
    pull(); useLeft = false; pull();`);
  expect(result).toMatchObject({
    bodyEntered: false,
    errorClass: 'StaticTypeError',
    diagnostic: { code: 'RT_CONSTANT_CONDITION', phase: 'static', rule: 'rt-constant-condition' },
  });
});

test('a bounded host page extracts only its range and retires a staged frame on close', () => {
  const host = new TestHost();
  const offsets: number[] = [];
  const frame = host.request();
  const page = host.page(10000000, 2, 4, (i) => {
    offsets.push(i);
    return (9007199254740992n + BigInt(i)).toString();
  });
  expect(offsets).toEqual([2, 3, 4, 5]);
  expect(page).toEqual(['9007199254740994', '9007199254740995', '9007199254740996', '9007199254740997']);
  host.enqueue(() => frame(() => host.events.push(page.join(','))));
  expect(host.counters).toMatchObject({ reads: 4, rows: 4, requests: 1, retained: 1 });
  host.retire();
  host.reply();
  expect(host.events).toEqual([]);
  expect(host.counters.retained).toBe(0);
  expect(host.page(3, 2, 4, (i) => i)).toEqual([2]);
  expect(host.counters).toMatchObject({ reads: 5, rows: 5 });
});

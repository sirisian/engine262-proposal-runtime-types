import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('a caught failure is an input and a new failure replaces its old reasons', () => {
  const h = mount(`let owner = false, data = false, why = "owner";
    function lookup() {
      if (!owner) throw new Error("Waiting for " + why);
      if (!data) throw new Error("Waiting for data");
      return "Ready";
    }
    @memo const result = lookup();
    function present() { try { return {text: result}; } catch (e) { return {text: e.message, error: e}; } }
    @memo const message = present();
    out.push(message.text);
    try { result; } catch (e) { out.push(message.error === e); }
    owner = true; const pending = message; out.push(pending.text);
    why = "obsolete"; out.push(message === pending);
    data = true; out.push(message.text);
    @memo const a = message;
    @memo const b = message;
    out.push(a === b);`);
  expect(h.sample()).toEqual(['Waiting for owner', true, 'Waiting for data', true, 'Ready', true]);
});

test('self catches, finally returns and overlapping cycles cannot hide recursion', () => {
  const h = mount(`let linked = true;
    function safe(f) { try { return f(); } catch { return 0; } }
    function caught() { try { return self; } catch { return 2; } }
    function returns() { try { return second; } finally { return 3; } }
    function distinct() { try { return third; } finally { throw "other"; } }
    @memo const self = caught();
    @memo const second = returns();
    @memo const third = distinct();
    @memo const a = linked ? safe(() => b) + safe(() => c) : 10;
    @memo const b = safe(() => a);
    @memo const c = safe(() => b);
    const errors = [];
    for (const read of [() => self, () => second, () => third, () => a, () => b, () => c]) {
      try { out.push(read()); } catch (e) { errors.push(e); out.push(isCycle(e) || e); }
    }
    try { b; } catch (e) { out.push(e === errors[4]); }
    linked = false; out.push(a, b, c, isCycle({name: "ReactiveCycleError"}));`);
  expect(h.sample()).toEqual([true, true, 'other', true, true, true, true, 10, 10, 10, false]);
});

test('repairing a cycle cannot restore a stale borrow and a new location recovers', () => {
  const h = mount(`const bank: [].<uint8> = [16];
    let ref first = bank[0];
    let loop = false;
    @memo const current = loop ? next : first;
    @memo const next = current;
    function read() {
      try { return Number(current); } catch (e) { return isCycle(e) ? "cycle" : e.name; }
    }
    out.push(read()); loop = true; out.push(read());
    bank.reserve(bank.capacity + 1); loop = false; out.push(read());
    ref first = bank[0]; out.push(read());`);
  expect(h.sample()).toEqual([16, 'cycle', 'TypeError', 16]);
});

test('a cold reachable memo validates a generation after the last owner stops', () => {
  const h = mount(`const bank: [].<uint8> = [8];
    let ref first = bank[0];
    @memo const current = first;
    const stop = effect(() => current, v => out.push(v));
    globalThis.retire = () => {
      stop(); bank.reserve(bank.capacity + 1);
      try { out.push(current); } catch (e) { out.push(e.name); }
      ref first = bank[0]; out.push(current);
    };`);
  h.drain();
  h.command('retire()');
  h.drain();
  expect(h.sample()).toEqual([8, 'TypeError', 8]);
});

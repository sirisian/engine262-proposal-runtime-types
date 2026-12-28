import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('a warm helper, callback and fresh generator step inherit the current collector', () => {
  const h = mount(`let n = 1;
    function shared() { return n; }
    for (let i = 0; i < 6; i++) shared();
    function* step() { yield shared(); yield shared(); }
    @memo const inner = [0].map(shared)[0];
    @memo const outer = inner + step().next().value;
    out.push(outer); shared(); n = 4; out.push(outer);
    const g = step(); out.push(g.next().value);
    Promise.resolve().then(() => { n = 6; out.push(g.next().value, outer); });`);
  h.drain();
  expect(h.sample()).toEqual([2, 8, 4, 6, 12]);
});

test('private work is allowed until return, nested evaluations have separate scratch rights', () => {
  const h = mount(`function build() {
      const a = []; a.push(2);
      const s = new Set(); s.add(3);
      const m = new Map(); m.set("n", s.size);
      a.push(m.get("n"));
      @memo const inner = a.push(4);
      try { inner; } catch { a.push(5); }
      return a;
    }
    @memo const result = build();
    @memo const write = result.push(9);
    try { write; } catch (e) { out.push(e instanceof TypeError); }
    out.push(result);`);
  expect(h.sample()).toEqual([true, [2, 1, 5]]);
});

test('external writes, setter entry, eval, registrations, async work and opaque calls fail before effects', () => {
  const h = mount(`let x = 1;
    const obj = {set key(v) { out.push("setter"); }}, old = [];
    const alias = old, push = Array.prototype.push;
    function change() { x++; }
    async function later() { out.push("entered"); }
    const actions = [change, () => obj.key = 4, () => push.call(alias, 1),
      () => eval("x++"), () => (0, eval)("var injected = 1"),
      () => effect(() => x, () => out.push(0)), () => Changes.group(change), later,
      () => Promise.resolve(1), () => Math.random(), () => new Date(),
      () => import("missing"), () => new Proxy({}, {})];
    for (const action of actions) {
      @memo const result = action();
      try { result; out.push("accepted"); } catch (e) { out.push(e instanceof TypeError); }
    }
    out.push(x, old.length, typeof injected);
    change(); out.push(x);`);
  h.drain();
  expect(h.sample()).toEqual([...Array(13).fill(true), 1, 0, 'undefined', 2]);
  expect(h.errors).toEqual([]);
});

test('old cursors, buffer-backed storage and opaque forwarding do not enter a dependency graph', () => {
  const h = mount(`const cursor = [1, 2].values();
    const buf = new Uint8Array(2);
    const p = new Proxy({ key: 1 }, { get() { out.push("trap"); return 1; } });
    for (const read of [() => cursor.next(), () => buf[0], () => Reflect.get(buf, "0"), () => p.key,
      () => "key" in p, () => Reflect.get(p, "key")]) {
      @memo const result = read();
      try { result; out.push(false); } catch (e) { out.push(e instanceof TypeError); }
    }
    out.push(cursor.next().value);`);
  expect(h.sample()).toEqual([true, true, true, true, true, true, 1]);
});

test('delete and key enumeration decline uncovered storage before invoking traps or caching absence', () => {
  const h = mount(`const proxy = new Proxy({key: 1}, {
      deleteProperty() { throw "trap"; }
    });
    const bytes = new Uint8Array(0);
    @memo const deletion = delete proxy.key;
    @memo const absent = delete bytes[3];
    @memo const copy = { ...bytes };
    for (const read of [() => deletion, () => absent, () => copy]) {
      try { out.push(read()); } catch (e) { out.push(e instanceof TypeError); }
    }
    out.push(proxy.key);`);
  expect(h.sample()).toEqual([true, true, true, 1]);
});

test('enumeration tracks the key set and a rejected write does not publish', () => {
  const h = mount(`const obj = { first: 1 };
    @memo const snapshot = { ...obj };
    const previous = snapshot;
    obj.second = 2; out.push(snapshot, previous);
    delete obj.first; out.push(snapshot);`);
  expect(h.sample()).toEqual([{ first: 1, second: 2 }, { first: 1 }, { second: 2 }]);
});

test('sharing the heap retires armed scopes and denies cached pulls before a worker can bypass tracking', () => {
  const h = mount(`let count = 0;
    @memo const cached = count;
    effect.scoped(() => cached, (n, run) => {
      out.push(n); run.defer(() => out.push(run.closed));
    });
    function task() { return 1; }
    globalThis.share = () => { task.callThread(); };
    globalThis.pull = () => cached;`);
  h.drain();
  h.command('share(); try { pull(); } catch (e) { out.push(e.name); }');
  h.drain();
  expect(h.sample()).toEqual([0, 'TypeError', true]);
  expect(h.errors).toHaveLength(1);
});

test('suspended expressions cannot leave an active collector in the caller', () => {
  const h = mount(`function* make() {
      @memo const invalid = yield 1;
      try { invalid; } catch (e) { out.push(e.name); }
      yield 2;
    }
    const gen = make(); out.push(gen.next().value);
    const promise = Promise.resolve(3);
    @memo const alsoInvalid = promise;
    try { alsoInvalid; } catch (e) { out.push(e.name); }
    promise.then(v => out.push(v));`);
  h.drain();
  expect(h.sample()).toEqual(['TypeError', 2, 'TypeError', 3]);
});

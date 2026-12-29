import { expect, test } from 'vitest';
import { fixture } from './driver.mts';
import { Regions } from './host.mts';
import { OrderedSource } from '#self';

const base = { A: 9007199254740992n, B: 9007199254741992n };
type Row = Readonly<{ id: bigint, amount: number }>;

function ledger(account: 'A' | 'B') {
  let extra = 0;
  const changed = new Map<number, number>();
  const source = new OrderedSource(() => 10_000_000 + extra, (index): Row => {
    const i = index - extra;
    return Object.freeze({ id: base[account] + BigInt(i), amount: changed.get(i) ?? (i < 0 ? 7 : 10 + i % 70) });
  });
  const cursor = source.open();
  return { cursor, source, input: { cursor, start: 0, width: 4 },
    replace(i: number, value: number) {
      changed.set(i, value);
      source.commit({ kind: 'replace', at: i + extra, count: 1 });
    },
    prepend() {
      extra += 1;
      source.commit({ kind: 'splice', at: 0, removed: 0, inserted: 1 });
    } };
}

test('ten million logical entries, eight bounded checkpoints, exact selection and replacement account', () => {
  const steps = JSON.parse(fixture('cases.json')).cases.find((c: { id: string }) => c.id === 'ledger').steps;
  const region = new Regions<Row>();
  const a = ledger('A');
  const b = ledger('B');
  const selected = base.A + 1n;
  region.mount('page', selected);
  const stage = (book: typeof a) => region.prepare('page', [book.input], (row) => row);
  let mounts = 0;
  let reads = 0;
  const accept = () => {
    mounts += 1;
  };
  function check(n: number, account: 'A' | 'B') {
    const frame = region.frame('page');
    const positions = frame?.rows.map((r) => Number(r.id - base[account])) ?? [];
    const next = a.source.stats().reads + b.source.stats().reads;
    expect([account, positions, next - reads]).toEqual(steps[n].expected.slice(0, 3));
    reads = next;
    if (account === 'A') expect(frame?.rows.findIndex((r) => r.id === frame.selected)).toBe(positions.indexOf(1));
    else expect(frame?.selected).toBeUndefined();
  }
  expect(a.source.stats()).toMatchObject({ tokens: 0, reads: 0, runs: 1, edges: 1 });
  expect(stage(a)(accept)).toBe(true);
  check(0, 'A');
  expect(a.source.stats()).toMatchObject({ tokens: 4, reads: 4, runs: 1, bytes: 72 });
  const first = region.frame('page')!;
  expect(first.rows.map((r) => r.amount)).toEqual([10, 11, 12, 13]);
  expect(first.rows[0].id).not.toBe(first.rows[1].id);
  a.replace(9999999, 99);
  expect(a.cursor.advance()).toEqual([{ kind: 'replace', at: 9999999, count: 1 }]);
  check(1, 'A');
  const paused = stage(a);
  check(2, 'A');
  a.replace(1, 91);
  expect(paused(accept)).toBe(false);
  expect(region.frame('page')).toBe(first);
  stage(a)(accept);
  expect(region.frame('page')!.rows[1].amount).toBe(91);
  check(3, 'A');
  a.prepend();
  stage(a)(accept);
  check(4, 'A');
  expect(region.frame('page')!.placements.slice(1)).toEqual(first.placements.slice(0, 3));
  a.input.start = 2;
  region.intent('page', selected);
  stage(a)(accept);
  check(5, 'A');
  const earlier = stage(a);
  region.mount('page');
  stage(b)(accept);
  expect(earlier(accept)).toBe(false);
  check(6, 'B');
  const pending = stage(b);
  region.dispose('page');
  expect(pending(accept)).toBe(false);
  check(7, 'B');
  expect(mounts).toBe(5);
  expect(a.source.stats()).toMatchObject({ peak: 2, runs: 2, tokens: 24 });
  a.cursor.close();
  b.cursor.close();
  for (const book of [a, b]) expect(book.source.stats()).toMatchObject({ bytes: 0, edges: 0, retained: 0 });
});

test('seeded placement replay follows duplicates, split/rejoin, replacement, moves and zero-width reads', () => {
  const data = Array.from({ length: 12 }, (_, i) => i % 3);
  const source = new OrderedSource(() => data.length, (i) => data[i]);
  const cursor = source.open();
  const model = cursor.read(0, data.length).placements;
  let next = BigInt(model.length);
  let seed = 329104;
  function choose(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  }
  for (let step = 0; step < 256; step += 1) {
    const at = choose(data.length + 1);
    const count = choose(data.length - at + 1);
    const op = choose(4);
    if (op <= 1) {
      const inserted = choose(5);
      data.splice(at, count, ...Array.from({ length: inserted }, () => choose(3)));
      model.splice(at, count, ...Array.from({ length: inserted }, () => {
        next += 1n;
        return next - 1n;
      }));
      source.commit({ kind: 'splice', at, removed: count, inserted });
    } else if (op === 2) {
      data.splice(at, count, ...data.slice(at, at + count).reverse());
      model.splice(at, count, ...model.slice(at, at + count).reverse());
      source.commit({ kind: 'reverse', at, count });
    } else {
      data.fill(7, at, at + count);
      source.commit({ kind: 'replace', at, count });
    }
    expect(cursor.advance()).toHaveLength(1);
    const start = choose(data.length + 1);
    const width = choose(7);
    const page = cursor.read(start, width);
    expect(page.placements, 'step ' + step).toEqual(model.slice(start, start + width));
    expect(page.rows).toEqual(data.slice(start, start + width));
  }
  cursor.close();
});

test('a tiny ordered interval in a large source keeps adjacent occurrences and rejects incomplete origin proofs', () => {
  const n = 10_000_000;
  const at = 4_999_998;
  const source = new OrderedSource(() => n, (i) => i);
  const cursor = source.open();
  const before = cursor.read(at - 1, 6);
  source.commit({ kind: 'order', at, order: [1, 2, 3, 0] });
  expect(cursor.advance()).toEqual([{ kind: 'order', at, order: [1, 2, 3, 0] }]);
  const after = cursor.read(at - 1, 6);
  expect(after.epoch).toBe(before.epoch);
  expect(after.placements).toEqual([0, 2, 3, 4, 1, 5].map((i) => before.placements[i]));
  expect(source.stats()).toMatchObject({ reads: 12, tokens: 12, runs: 4, retained: 1 });
  cursor.close();
  for (const delta of [{ at, order: [0, 0] }, { at, order: [1, 2] }, { at: n - 1, order: [1, 0] }, { order: [1, 0] }]) {
    const invalid = source.open();
    source.commit({ kind: 'order', ...delta });
    expect(invalid.advance()).toBe('gap');
    invalid.close();
    expect(source.stats()).toMatchObject({ edges: 0, runs: 0, bytes: 0 });
  }
});

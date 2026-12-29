import { expect, test } from 'vitest';
import { Regions, type Receipt } from './host.mts';
import { OrderedSource } from '#self';

function board() {
  const rows = [{ amount: 10 }, { amount: 11 }];
  const source = new OrderedSource(() => rows.length, (i) => rows[i]);
  const cursor = source.open();
  const region = new Regions<number>();
  region.mount('main', 1n);
  const inputs = [{ cursor, start: 0, width: 2 }];
  let version = 0;
  let released = 0;
  const stage = (id = 'main') => region.prepare(id, inputs, (row, keep) => {
    const read = version;
    keep({ current: () => read === version, release: () => {
      released += 1;
    } });
    return row.amount;
  });
  return { rows, source, cursor, region, inputs, stage, released: () => released, change() {
    version += 1;
  } };
}

test('replacement, fields, authority, selection and scroll revoke the exact staged request', () => {
  const b = board();
  const accepted: number[][] = [];
  const log = (frame: { rows: readonly number[] }) => accepted.push([...frame.rows]);
  b.stage()(log);
  const first = b.region.frame('main');
  expect(first?.act(() => {})).toBe(true);
  const late = b.stage();
  b.rows[1] = { amount: 91 };
  b.source.commit({ kind: 'replace', at: 1, count: 1 });
  expect(late(log)).toBe(false);
  expect(first?.act(() => {
    throw new Error();
  })).toBe(false);
  expect(b.region.frame('main')).toBe(first);
  const field = b.stage();
  b.change();
  expect(field(log)).toBe(false);
  const pending = b.stage();
  b.region.intent('main', 0n);
  b.region.intent('main', 1n);
  expect(pending(log)).toBe(false);
  const move = b.stage();
  b.inputs[0].start = 1;
  b.region.intent('main', 1n);
  b.inputs[0].start = 0;
  b.region.intent('main', 1n);
  expect(move(log)).toBe(false);
  const deny = b.stage();
  b.region.intent('main', 1n, false);
  expect(deny(log)).toBe(false);
  expect(() => b.stage()).toThrow(TypeError);
  b.region.intent('main', 1n);
  expect(b.stage()(log)).toBe(true);
  expect(accepted).toEqual([[10, 11], [10, 91]]);
  b.region.dispose('main');
  b.cursor.close();
  expect(b.released()).toBe(14);
});

test('one use per region, install before callbacks, recycle and recursive mount', () => {
  const b = board();
  b.region.mount('other');
  const stale = b.stage();
  const independent = b.stage('other');
  const old = b.stage();
  const hits: string[] = [];
  const hit = () => hits.push('commit');
  expect(stale(hit)).toBe(false);
  expect(old((frame) => {
    expect(b.region.frame('main')).toBe(frame);
    expect(old(hit)).toBe(false);
    hit();
    const latest = b.stage();
    expect(stale(hit)).toBe(false);
    expect(latest(hit)).toBe(true);
  })).toBe(true);
  expect(old(hit)).toBe(false);
  const recycled = b.stage();
  b.region.mount('main');
  const fresh = b.stage();
  expect(recycled(hit)).toBe(false);
  expect(independent(hit)).toBe(true);
  expect(fresh(hit)).toBe(true);
  expect(hits).toHaveLength(4);
  b.region.dispose('other');
  b.region.dispose('main');
  b.cursor.close();
  expect(b.released()).toBe(12);
});

test('dispose during projection, late resource registration, failed setup and borrowed validity', () => {
  const b = board();
  let releases = 0;
  let live = true;
  const resource: Receipt = { current: () => live, release() {
    releases += 1;
  } };
  const late = b.region.prepare('main', b.inputs, (row, keep) => {
    b.region.dispose('main');
    keep(resource);
    return row.amount;
  });
  expect(late(() => {})).toBe(false);
  b.region.mount('main');
  expect(() => b.region.prepare('main', b.inputs, (_, keep) => {
    keep(resource);
    throw new Error('extraction failed');
  })).toThrow('extraction failed');
  const stage = b.region.prepare('main', b.inputs, (row, keep) => {
    keep(resource);
    return row.amount;
  });
  live = false;
  expect(stage(() => {})).toBe(false);
  expect(releases).toBe(4);
  b.region.dispose('main');
  b.cursor.close();
});

test('two sources validate as one baseline including changes during the other projection', () => {
  const a = board();
  const b = board();
  const both = [...a.inputs, ...b.inputs];
  const mixed = a.region.prepare('main', both, (row) => {
    if (row === b.rows[0]) a.source.commit({ kind: 'replace', at: 0, count: 1 });
    return row.amount;
  });
  expect(mixed(() => {})).toBe(false);
  const valid = a.region.prepare('main', both, (row) => row.amount);
  expect(valid((frame) => {
    expect(frame.rows).toEqual([10, 11, 10, 11]);
    expect(frame.placements[0].ordinal).toBe(frame.placements[2].ordinal);
    expect(frame.placements[0].source).not.toBe(frame.placements[2].source);
    expect(frame.placements[0].epoch).not.toBe(frame.placements[2].epoch);
  })).toBe(true);
  b.source.gap();
  expect(a.region.frame('main')?.act(() => {})).toBe(false);
  a.region.dispose('main');
  a.cursor.close();
  b.cursor.close();
});

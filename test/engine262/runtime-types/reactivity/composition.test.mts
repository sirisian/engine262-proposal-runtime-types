import { expect, test } from 'vitest';
import { mount } from './driver.mts';
import { openQueryCursor, type JSStringValue, type Value } from '#self';

function sampleQuery(body: string) {
  const h = mount(body);
  const cursor = openQueryCursor(h.evaluate('q').Value as Value);
  const read = () => {
    const pop = h.realm.pushTopContext();
    try {
      const result = cursor.read();
      return { ...result, labels: result.rows.map((row) => (row.value as JSStringValue).stringValue()).join('') };
    } finally {
      pop?.();
    }
  };
  return { h, cursor, read };
}

test('edits use updated preceding lengths, including repeated and empty segments', () => {
  for (const [rhs, expected, before, after] of [['b', [0, 4], 'ABCD', 'XABCZ'], ['a', [0, 3], 'ABAB', 'XABXAB']] as const) {
    const { h, cursor, read } = sampleQuery(`globalThis.a=["A","B"];globalThis.b=["C","D"];
      globalThis.q=view(a).concat([],${rhs});`);
    const base = read();
    expect(base.labels).toBe(before);
    expect(new Set(base.rows.map((r) => r.path)).size).toBe(4);
    h.command('a.unshift("X");b[1]="Z"');
    const next = read();
    expect(next.labels).toBe(after);
    expect(next.changes.map((edit) => edit.start)).toEqual(expected);
    cursor.close();
  }
});

test('prefix membership, callable data and typed result unions', () => {
  const h = mount(`
    const a=["A","C"],b=["B","D"],fn=()=>42;
    const live=view(b).prepend(a), fixed=view(b).prepend(a.slice());
    out.push(live.snapshot().join(""));a.push("E");
    out.push(live.snapshot().join(""),fixed.snapshot().join(""),view(a).concat([fn]).at(3)===fn);
    const x:[].<uint8>=[3],y:[].<string>=["four"];
    const mixed=view(x).concat(y).snapshot();
    out.push(mixed.slice());try { mixed.push(Symbol()); }catch(e){out.push(e.name)}
    out.push(mixed.length);
  `);
  expect(h.sample()).toEqual(['ACBD', 'ACEBD', 'ACBD', true, [3, 'four'], 'TypeError', 2]);
});

test('independent seeded replay checks sequence, winners and their exact placements after every group', () => {
  const { h, cursor, read } = sampleQuery(`globalThis.a=[];
    globalThis.q=view(a).concat(a).filter(x=>x.visible).distinctBy(x=>x.k).sortBy(x=>x.rank).map(x=>x.id);`);
  let seed = 0x417;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  type Item = { id: string; visible: boolean; k: number; rank: number };
  const model: Item[] = [];
  const paths = new Map<string, string>();
  const replay = [...read().rows];
  for (let step = 0; step < 48; step += 1) {
    const at = random(model.length || 1);
    const row = model[at];
    const action = random(6);
    if (!row || action < 2) {
      const item = { id: String(step), visible: true, k: random(5), rank: random(3) };
      model.splice(at, 0, item);
      h.command(`a.splice(${at},0,${JSON.stringify(item)})`);
    } else if (action === 2) {
      model.splice(at, 1);
      h.command(`a.splice(${at},1)`);
    } else if (action === 3) {
      row.visible = !row.visible;
      h.command(`a[${at}].visible=${row.visible}`);
    } else {
      row.rank = random(3);
      row.k = random(5);
      h.command(`a[${at}].rank=${row.rank};a[${at}].k=${row.k}`);
    }
    const winners = model.filter((x) => x.visible).filter((x, i, all) => all.findIndex((y) => y.k === x.k) === i)
      .sort((x, y) => x.rank - y.rank);
    const result = read();
    for (const change of result.changes) replay.splice(change.start, change.remove, ...change.insert);
    expect(replay.map((x) => x.path)).toEqual(result.rows.map((x) => x.path));
    expect(replay.map((x) => (x.value as JSStringValue).stringValue()), 'group ' + step).toEqual(winners.map((x) => x.id));
    for (const [i, item] of winners.entries()) {
      const path = result.rows[i].path;
      expect(path).toMatch(/^c0:/u);
      if (paths.has(item.id)) expect(path).toBe(paths.get(item.id));
      paths.set(item.id, path);
    }
    expect(new Set(paths.values()).size).toBe(paths.size);
  }
  cursor.close();
});

test('losing contenders do not deliver, but a promotion or equal replacement changes origin', () => {
  const { h, cursor, read } = sampleQuery(`globalThis.a=[{k:"A"},{k:"B"},{k:"A"}];
    globalThis.q=view(a).distinctBy(x=>x.k).map(x=>x.k);`);
  const first = read();
  h.command('a.pop()');
  expect(read()).toMatchObject({ changes: [], revision: first.revision });
  h.command('a.push({k:"A"});a[2].k="C"');
  expect(read().labels).toBe('ABC');
  h.command('a[2].k="A";a.shift()');
  const promoted = read();
  expect(promoted.labels).toBe('BA');
  expect(promoted.rows[1].path).not.toBe(first.rows[0].path);
  h.command('a.splice(1,1,{k:"A"})');
  expect(read().rows[1].path).not.toBe(promoted.rows[1].path);
  cursor.close();
});

test('virtual repetition checks count domains before realization and reads only the selected leaf', () => {
  const h = mount(`const a:[].<uint8>=[7];globalThis.bank=a;
    let plain=view([2]),typed=view(a);
    function twice(v){return v.concat(v)}
    for(let i=0;i<53;i++)plain=twice(plain);
    for(let i=0;i<63;i++)typed=twice(typed);
    function attempt(fn){try{return fn()}catch(e){return e.name}}
    out.push(attempt(()=>plain.length),String(typed.length),typed.at(-1),
      attempt(()=>twice(typed).length),attempt(()=>typed.snapshot()),String(typed.take(uint64(9223372036854775808)).length),
      typed.window(uint64(9223372036854775807),1).snapshot());`);
  expect(h.sample()).toEqual(['RangeError', '9223372036854775808', 7, 'RangeError', 'RangeError', '9223372036854775808', [7]]);
});

test('slicing a projection reads only its page, filtering still needs offscreen decisions', () => {
  const h = mount(`const a=[0,1,2,3];
    function project(x){if(x===3)throw "offscreen";return 2*x}
    out.push(view(a).map(project).window(1,2).snapshot());
    try{view(a).map(project).filter(x=>x>1).take(1).snapshot()}catch(e){out.push(e)}
  `);
  expect(h.sample()).toEqual([[2, 4], 'offscreen']);
});

import { expect, test } from 'vitest';
import { mount } from './driver.mts';
import { cursorStats, openQueryCursor, queryStats, type ObjectValue, type Value } from '#self';

test('misses wake, left multiplicity is preserved and both keys participate in repair', () => {
  const h = mount(`
    const left=[{k:1},{k:1},{k:2}],right=[{k:2,id:"B"}];
    const found=view(left).lookupBy(right,x=>x.k,y=>y.k);
    @memo const ids=found.map(x=>x.id).snapshot().join("");
    out.push(ids);
    right.push({k:1,id:"A"});out.push(ids);
    right[1].k=2;try{out.push(ids)}catch(e){out.push(e.name)}
    right[0].k=1;out.push(ids);left[1].k=0;out.push(ids);
    right[1].id="Z";out.push(ids);
  `);
  expect(h.sample()).toEqual(['B', 'AAB', 'TypeError', 'BBA', 'BA', 'BZ']);
});

test('index equality follows keyed collections for wide IDs, NaN, signed zero and object identity', () => {
  const h = mount(`
    const ids:[].<uint64>=[9007199254740992,9007199254740993];
    const index=view(ids).indexBy(x=>x);
    out.push(index.has(ids[1]), view(ids).lookupBy(index,x=>x).map(x=>String(x)).snapshot());
    const a={},b={};
    const keys=view([a, NaN, -0]).indexBy(x=>x);
    out.push(keys.has(a),keys.has(b),keys.has(NaN),keys.has(0));
  `);
  expect(h.sample()).toEqual([true, ['9007199254740992', '9007199254740993'], true, false, true, true]);
});

test('value keys use the same equality as Map, including a fresh equal copy', () => {
  const h = mount(`value class Key {
      readonly n:uint8;
      constructor(n:uint8){this.n=n;}
    }
    const rows:[].<Key>=[new Key(1),new Key(2)];
    const keys=view(rows).indexBy(x=>x);
    const same=new Key(1);
    out.push(keys.has(same),new Map([[rows[0],true]]).has(same),
      view(rows).lookupBy(keys,x=>new Key(x.n)).length);
  `);
  expect(h.sample()).toEqual([true, true, 2]);
});

test('two projections retain one right table and release it after the last stop', () => {
  const h = mount(`
    globalThis.right=[{id:"B"}];globalThis.left=["B","B"];
    const index=view(right).indexBy(x=>x.id);globalThis.idx=index;
    const q=view(left).lookupBy(index,x=>x);globalThis.q=q;
    globalThis.first=effect(()=>q.length,x=>out.push(x));
    globalThis.second=effect(()=>view(left).lookupBy(index,x=>x).length,x=>out.push(x));`);
  h.drain();
  const idx = h.evaluate('idx').Value as Value;
  const q = h.evaluate('q').Value as Value;
  const right = h.evaluate('right').Value as ObjectValue;
  expect(queryStats(idx)).toMatchObject({ indexed: true, readers: 2, evaluations: 1 });
  const c = openQueryCursor(q);
  function paths() {
    const pop = h.realm.pushTopContext();
    try {
      return c.read().rows.map((row) => row.path);
    } finally {
      pop?.();
    }
  }
  const start = paths();
  expect(start[0]).not.toBe(start[1]);
  h.command('right.splice(0,1,right[0])');
  const next = paths();
  expect(next[0]).not.toBe(start[0]);
  expect(next[1]).not.toBe(start[1]);
  h.command('left.splice(0,1,"B")');
  const changed = paths();
  expect(changed[0]).not.toBe(next[0]);
  expect(changed[1]).toBe(next[1]);
  c.close();
  h.command('first()');
  expect(queryStats(idx)?.readers).toBe(1);
  h.command('second()');
  h.drain();
  expect(queryStats(idx)).toMatchObject({ readers: 0, cells: 0, indexed: false });
  expect(cursorStats(right).edges).toBe(0);
});

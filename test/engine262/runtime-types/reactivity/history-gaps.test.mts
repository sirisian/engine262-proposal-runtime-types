import { expect, test } from 'vitest';
import { mount } from './driver.mts';
import { historyStats, revokeHistory, type ObjectValue } from '#self';

test('ineligible openings run no getters, traps or option conversions', () => {
  const h = mount(`let reads=0;const obj={get secret(){reads++;return 1}};
    const proxy=new Proxy({},{ownKeys(){reads++;return []}});
    for(const root of [obj,{x:proxy},[1,,2],new Uint8Array(1),new Map(),{[Symbol()]:2},{f(){}}]){
      try{Changes.open(root);out.push(false)}catch(e){out.push(e.name)}
    }
    try{Changes.open({},{get maxBytes(){reads++;return 1}})}catch(e){out.push(e.name)}
    out.push(reads);`);
  expect(h.sample()).toEqual([...Array(8).fill('TypeError'), 0]);
});

test('overflow invalidates the entire interval and a fresh baseline cannot certify an old group', () => {
  const h = mount(`const a={v:1};const slow=Changes.open(a,{maxGroups:1});const ok=Changes.open(a);
    a.v=2;a.v=3;const gap=slow.next();const next=Changes.open(a,{maxBytes:1600});
    out.push(gap.kind,gap.reason,slow.next().kind,gap.epoch!==next.baseline.epoch,
      next.baseline.definitions[0].fields[0].value,ok.next().revision,ok.next().revision);
    Changes.group(()=>{a.v=4;a.v="a".repeat(1500);a.v=6});
    out.push(next.next().kind,next.next().kind,ok.next().edits.length,a.v);`);
  expect(h.sample()).toEqual(['gap', 'overflow', 'closed', true, 3, 1, 2, 'gap', 'closed', 3, 6]);
});

test('an authority loss suppresses queued data for exactly one observer, even before its push job', () => {
  const h = mount(`const row={v:0};globalThis.stop=Changes.observe(row,g=>out.push(g));
    globalThis.log=Changes.open(row);globalThis.row=row;`);
  const stop = h.evaluate('stop').Value as ObjectValue;
  h.command('row.v="secret"');
  revokeHistory(stop);
  h.command('row.v=2');
  h.drain();
  expect(h.sample('[out,log.next().revision,log.next().revision,stop.baseline]')).toEqual([[{ kind: 'gap', reason: 'authority' }], 1, 2, null]);
  expect(historyStats(stop)).toMatchObject({ groups: 0, nodes: 0, active: false, bytes: 0 });
});

test('losing one descriptor profile, a prototype, a hole or an accessor keeps the legal source effect', () => {
  const h = mount(`const row={v:1},j=Changes.open(row),k=Changes.open(row,{profile:"data"});
    Object.defineProperty(row,"v",{writable:false});
    out.push(j.next().edits[0].after.writable,k.next().kind);
    Object.setPrototypeOf(row,null);out.push(j.next().kind,Object.getPrototypeOf(row)===null);
    const a=[1,2];const q=Changes.open(a);delete a[0];out.push(q.next().kind,0 in a);
    a[0]=5;const r=Changes.open(a);let reads=0;
    Object.defineProperty(a,"0",{get(){reads++;return 7}});out.push(r.next().kind,reads,a[0]);`);
  expect(h.sample()).toEqual([false, 'gap', 'gap', true, 'gap', false, 'gap', 0, 7]);
});

test('a slow pull stream loses no UI subscription and a failing sink leaves its peer active', () => {
  const h = mount(`globalThis.row={v:0};effect(()=>row.v,x=>out.push(x));
    globalThis.log=Changes.open(row,{maxGroups:1});
    Changes.observe(row,g=>{throw g.revision});
    Changes.observe(row,g=>out.push("g"+g.revision));`);
  h.drain();
  h.command('row.v=1;row.v=2');
  h.drain();
  expect(h.sample('log.next().kind')).toBe('gap');
  expect(h.sample('out.filter(x=>typeof x==="number")')).toEqual([0, 2]);
  expect(h.sample('out.filter(x=>typeof x==="string")')).toEqual(['g1', 'g2']);
  expect(h.errors).toHaveLength(2);
});

test('the unfinished group costs exactly its sealed size, including the envelope and each requested path', () => {
  const h = mount(`const row={v:0},root={first:row,second:row};
    globalThis.reference=Changes.open(root,{paths:true});
    Changes.group(()=>{for(let i=1;i<=12;i++)row.v=i});
    globalThis.repeat=limit=>{
      row.v=0;
      const exact=Changes.open(root,{paths:true,maxBytes:limit});
      const small=Changes.open(root,{paths:true,maxBytes:limit-1});
      Changes.group(()=>{
        for(let i=1;i<=11;i++)row.v=i;
        out.push(small.baseline!==undefined);
        row.v=12;
        out.push(small.baseline===undefined,small.next()?.reason,exact.next()===undefined);
      });
      out.push(small.next().kind,exact.next().edits.length,row.v);
      exact.close();
    };`);
  const log = h.evaluate('reference').Value as ObjectValue;
  const bytes = historyStats(log)!.bytes;
  // The encoded envelope costs 232 bytes, each edit 1098 bytes and
  // the 12 decimal indices 124 bytes in total. Include absent metadata.
  expect(bytes).toBe(13_532);
  h.command('reference.close();repeat(' + bytes + ')');
  expect(h.sample()).toEqual([true, true, 'overflow', true, 'closed', 12, 12]);
});

test('a failed attachment releases provisional cycles and ends only readers that traverse them', () => {
  const h = mount(`const rows=[],stable={n:0},child={stable},other={child};
    child.other=other;let reads=0;
    const bad={get v(){reads++;return 9}};
    const j=Changes.open({rows,stable}),peer=Changes.open(stable);
    globalThis.log=j;
    Changes.group(()=>{stable.n=1;rows.push(child,bad);stable.n=2});
    const gap=j.next();
    out.push(gap.kind,gap.reason,j.next().kind,j.baseline===undefined,rows[0]===child,reads,
      peer.next().edits.map(x=>x.after.value));peer.close();
    rows.pop();const k=Changes.open(rows);stable.n=3;out.push(k.next().edits[0].version);k.close();`);
  const j = h.evaluate('log').Value as ObjectValue;
  expect(h.sample()).toEqual(['gap', 'coverage', 'closed', true, true, 0, [1, 2], 0]);
  expect(historyStats(j)).toMatchObject({ active: false, groups: 0, bytes: 0, nodes: 0, inline: 0 });
});

test('expanding a descriptor boundary counts the retained suffix against the byte limit', () => {
  const h = mount(`globalThis.run=limit=>{
    const a=[1,2,3,4];Object.defineProperty(a,"2",{enumerable:false});
    globalThis.log=Changes.open(a,{maxBytes:limit});
    a.shift();out.push(a);
    }`);
  h.command('run(100000)');
  const bytes = historyStats(h.evaluate('log').Value as ObjectValue)!.bytes;
  h.command(`log.close();run(${bytes});const e=log.next().edits[0];
    out.push(e.removed.length,e.inserted.length);log.close();
    run(${bytes - 1});out.push(log.next().reason,log.next().kind)`);
  expect(h.sample()).toEqual([[2, 3, 4], [2, 3, 4], 4, 3, [2, 3, 4], 'overflow', 'closed']);
});

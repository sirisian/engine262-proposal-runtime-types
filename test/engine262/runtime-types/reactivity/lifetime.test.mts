import { expect, test } from 'vitest';
import { mount, type TestHost } from './driver.mts';
import { ClearKeptObjects, gc, OrderedSource, historyStats, cursorStats, type ObjectValue } from '#self';

function collect(h: TestHost) {
  const pop = h.realm.pushTopContext();
  try {
    ClearKeptObjects();
    gc();
  } finally {
    pop?.();
  }
}

test('repeated reorder, failure, cancellation and remount leave no owners, pending frames or retained edits', () => {
  const h = mount(`const a=[{v:1},{v:2}];globalThis.a=a;
    const q=view(a).map(r=>{if(r.v<0)throw "bad";return r.v});
    globalThis.open=()=>{globalThis.j=Changes.open(a);
      globalThis.stop=effect(()=>q.at(0),v=>out.push(v));};
    globalThis.shut=()=>{j.close();stop();stop();j.close()};`);
  const array = h.evaluate('a').Value as ObjectValue;
  for (let i = 0; i < 12; i += 1) {
    h.command('open()');
    h.drain();
    const j = h.evaluate('j').Value as ObjectValue;
    h.command('a.reverse();a[0].v=-1');
    h.drain();
    expect(historyStats(j)).toMatchObject({ active: true, groups: 2, nodes: 3 });
    h.command('a[0].v=7;shut();a[0].v=3');
    h.drain();
    expect(h.agent.jobQueue.length).toBe(0);
    expect(cursorStats(array).edges).toBe(0);
    expect(historyStats(j)).toMatchObject({ active: false, bytes: 0, groups: 0, nodes: 0 });
  }
  expect(h.errors).toHaveLength(12);
  expect(h.sample('out.length')).toBe(12);
});

test('a retained before-image never keeps its detached mutable source alive', () => {
  const h = mount(`globalThis.doc={a:[{v:1}]};
    globalThis.weak=new WeakRef(doc.a[0]);
    globalThis.log=Changes.open(doc);globalThis.base=log.baseline;
    globalThis.source=new WeakRef(doc);`);
  collect(h);
  expect(h.sample('weak.deref()===doc.a[0]')).toBe(true);
  h.command('doc.a.pop();globalThis.doc=null');
  collect(h);
  expect(h.sample('[weak.deref()===undefined,source.deref()!==undefined,base.definitions[2].fields[0].value]')).toEqual([true, true, 1]);
  h.command('log.close()');
  collect(h);
  expect(h.sample('source.deref()===undefined')).toBe(true);
});

test('a stopped push job retains no closed-over command or abandoned failure', () => {
  const h = mount(`globalThis.row={v:1};
    (function(){
      const token={};const failure={};const consume=g=>out.push([g,token]);
      globalThis.cmd=new WeakRef(consume);globalThis.err=new WeakRef(failure);
      globalThis.stop=Changes.observe(row,consume);
      globalThis.retire=effect(()=>{if(row.v===1)throw failure;return row.v},x=>out.push(x));
    })();`);
  h.drain();
  h.errors.length = 0;
  h.command('row.v=2;stop();retire()');
  h.drain();
  collect(h);
  expect(h.sample('[out.length,cmd.deref()===undefined,err.deref()===undefined]')).toEqual([0, true, true]);
});

test.each([20, 100_000, 1_000_000, 10_000_000])('four-row extraction and final disposal at length %i', (length) => {
  const source = new OrderedSource(() => length, (index) => index);
  const cursor = source.open();
  expect(source.stats()).toMatchObject({ runs: 1, reads: 0, tokens: 0, edges: 1, bytes: 72 });
  expect(cursor.read(length - 4, 4).rows).toEqual([length - 4, length - 3, length - 2, length - 1]);
  expect(source.stats()).toMatchObject({ runs: 1, reads: 4, tokens: 4, edges: 1, bytes: 72 });
  cursor.close();
  expect(source.stats()).toMatchObject({ runs: 0, edges: 0, bytes: 0, closes: 1 });
});

test('point writes preserve the baseline and earlier edits without rescanning a flat scalar array', () => {
  const h = mount(`const a:[].<uint8>=[0,1,2,3];globalThis.j=Changes.open(a,{paths:true});
    globalThis.cached=j.baseline;
    for(let i=1;i<=40;i++)a[1]=i+1;
    const first=j.next().edits[0];out.push(first.before.value,first.after.value,first.paths,first.version,
      j.baseline.definitions[0].version,cached.definitions[0].fields[1].value);
    globalThis.extend=()=>{a.push(9);a[1]=7};`);
  const j = h.evaluate('j').Value as ObjectValue;
  expect(h.sample()).toEqual([1, 2, [[]], 0, 0, 1]);
  expect(historyStats(j)).toMatchObject({ groups: 39, revision: 40, scans: 1 });
  h.command('extend()');
  expect(historyStats(j)).toMatchObject({ groups: 41, revision: 42, scans: 1 });
  expect(h.sample('j.next().edits[0].before.value')).toBe(2);
  h.command('j.close()');
  expect(historyStats(j)).toMatchObject({ groups: 0, bytes: 0, active: false });
});

test.each([16, 256, 1024])('forty scalar edits in %i rows need only the admission scan', (size) => {
  const h = mount(`const rows=Array.from({length:${size}},(_,v)=>({v}));
    globalThis.j=Changes.open(rows);
    for(let i=1;i<=40;i++)rows[0].v=i;
    globalThis.remove=()=>rows.shift();`);
  const j = h.evaluate('j').Value as ObjectValue;
  expect(historyStats(j)).toMatchObject({ groups: 40, revision: 40, nodes: size + 1, scans: 1 });
  h.command('remove()');
  expect(historyStats(j)).toMatchObject({ groups: 41, nodes: size, scans: 1 });
  h.command('for(let i=1;i<=40;i++){const e=j.next().edits[0];if(e.before.value!==i-1||e.after.value!==i)throw i}');
  expect(h.sample('j.next().edits[0].removed[0].version')).toBe(40);
  h.command('j.close()');
  expect(historyStats(j)).toMatchObject({ active: false, groups: 0, bytes: 0, nodes: 0 });
});

test.each([16, 256, 1024])('clean array edits and a pin beside %i descendants bound the work to the affected rows', (size) => {
  const h = mount(`const tree=Array.from({length:${size}},(_,v)=>({v}));
    const shared={tree},rows=tree.slice(),root={pins:[shared],rows};
    globalThis.j=Changes.open(root,{paths:true,maxBytes:32*1024*1024});
    for(let i=0;i<8;i++){rows.push(shared);rows.pop();rows.splice(1,1,{v:i})}
    globalThis.reorder=()=>{rows.reverse();rows.sort((a,b)=>a.v-b.v)};
    globalThis.edit=()=>{tree[0].v++;for(let i=0;i<26;i++)j.next();out.push(j.next().edits[0].paths)};`);
  const j = h.evaluate('j').Value as ObjectValue;
  // Each push and pop touches one slot, each replacement two. Discovery
  // stops at the pin. The original second row remains shared via tree.
  expect(historyStats(j)).toMatchObject({ scans: 1, rangeSlots: 32, discovered: size + 13, nodes: size + 6,
    groups: 24, reachabilityChecks: 8 * 2 + 4 + 7 });
  h.command('reorder()');
  expect(historyStats(j)).toMatchObject({ scans: 1, rangeSlots: 32 + 4 * size, discovered: size + 13,
    groups: 26, reachabilityChecks: 8 * 2 + 4 + 7 });
  h.command('edit()');
  expect(h.sample()).toEqual([[['pins', '0', 'tree', '0'], ['rows', '0']]]);
  h.command('j.close()');
  expect(historyStats(j)).toMatchObject({ nodes: 0, inline: 0, bytes: 0 });
});

test('removing a cycle releases its inline backings while a kept sibling survives through a different parent', () => {
  const h = mount(`value class Tag { v:uint8=1 }
    class Row { tag:Tag=new Tag() }
    globalThis.rows=[];globalThis.sibling={v:0};
    globalThis.j=Changes.open({rows,pins:[sibling]},{paths:true});
    (function(){
      const row=new Row(),a={row},b={a,sibling};a.b=b;
      globalThis.first=new WeakRef(a);globalThis.last=new WeakRef(b);
      rows.push(a,b);rows.pop();row.tag.v=2;sibling.v=1;rows.pop();row.tag.v=3;sibling.v=2;
    })();`);
  const j = h.evaluate('j').Value as ObjectValue;
  expect(historyStats(j)).toMatchObject({ scans: 1, groups: 6, nodes: 4, inline: 0 });
  collect(h);
  expect(h.sample('[first.deref()===undefined,last.deref()===undefined]')).toEqual([true, true]);
  h.command(`const push=j.next().edits[0];j.next();
    const tag=j.next().edits[0],both=j.next().edits[0];j.next();
    const kept=j.next().edits[0];
    out.push(push.definitions.length,tag.after.inline.fields[0].value,both.paths,kept.paths,j.next()===undefined);j.close()`);
  expect(h.sample()).toEqual([3, 2, [['rows', '0', 'b', 'sibling'], ['pins', '0']], [['pins', '0']], true]);
});

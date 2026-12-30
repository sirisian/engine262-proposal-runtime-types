import { expect, test } from 'vitest';
import { fixture, mount, TestHost } from './driver.mts';
import { cursorStats, openArrayCursor, type ObjectValue } from '#self';

const attempt = 'function attempt(f){try{return f();}catch(e){return e.name;}}';

test('live pages select now, while a memo can follow a replaceable binding', () => {
  const h = mount(`const original=[1,2,3,4]; let a=original;
    let start=0; const base=view(a); const page=base.window(()=>start,2);
    @memo const current=view(a);
    @memo const picked=current[0];
    @memo const rows=page.snapshot();
    @memo const tail=page.at(-1);
    const copy=rows; out.push(page.length,typeof page.length,tail,picked,copy);
    a=[8,9,10,11]; original[3]=5; out.push(copy===rows,picked,base[0],current[0]);
    start=1; out.push(rows,tail,[...page],page.take(1).snapshot());
    original.unshift(0);out.push(rows,tail,copy);
    start=4;out.push(rows,tail); start=5;out.push(rows,tail===undefined);
    start=6;out.push(page.length,base.take(0).length,view([]).snapshot(),base.take(100).snapshot());
    original.push(6,7);out.push(rows,tail);`);
  expect(h.sample()).toEqual([2, 'number', 2, 1, [1, 2], true, 8, 1, 8, [2, 3], 3, [2, 3], [2],
    [1, 2], 2, [1, 2], [5], 5, [], true, 0, 0, [], [0, 1, 2, 3, 5], [7], 7]);
});

test('exact typed offsets clamp against the backing before conversion or addition', () => {
  const h = mount(attempt + `const data:[].<uint8>=[9,8,7];
    const last:uint64=18446744073709551615; const far:uint64=9007199254740993;
    const page=view(data).window(1,last);const n:uint64=page.length;
    out.push(n,page[uint64(1)],page.at(-2),page.at(last)===undefined,page.take(last).snapshot(),
      page.window(last,last).window(last,2).length,view(data).window(()=>far,last).length,
      attempt(()=>page[last]),attempt(()=>page[-1]),attempt(()=>page[1.5]),
      attempt(()=>page.take(-1)),attempt(()=>page.at(9007199254740992)),attempt(()=>page.window("1",1)));
    const saved=page.snapshot(); data[1]=6; saved[0]=3;
    out.push(page[0],saved[0],attempt(()=>saved[0]=999));`);
  expect(h.sample()).toEqual([2, 7, 8, true, [8, 7], 0, 0, 'RangeError', 'RangeError', 'TypeError',
    'RangeError', 'TypeError', 'TypeError', 6, 3, 'RangeError']);
});

test('query construction is lazy, read-only, branded and never invokes an unsupported trap', () => {
  const h = mount(attempt + `const a=[1,2];const v=view(a);
    const delayed=v.window(()=>{throw new RangeError();},1);
    const impure=v.window(()=>{a[0]=3;return 0;},1);
    const proxy=new Proxy(a,{get(){out.push("trap");},getPrototypeOf(){out.push("proto");}});
    out.push(attempt(()=>delayed.length),attempt(()=>impure[0]),attempt(()=>v[0]=3),
      attempt(()=>v.length=3),Reflect.set(v,"0",7),Reflect.defineProperty(v,"0",{value:4}),
      attempt(()=>Array.prototype.push.call(v,3)), attempt(()=>Array.prototype.reverse.call(v)),
      attempt(()=>v.at.call({},0)),attempt(()=>view(proxy)),attempt(()=>view(new Uint8Array(2))),
      attempt(()=>view({length:1})),a);
    const raw=[1,,3]; const holes=view(raw);
    @memo const safe=attempt(()=>holes.snapshot());
    out.push(safe);raw[1]=2;out.push(safe);delete raw[0];out.push(safe);raw[0]=5;out.push(safe);
    Object.defineProperty(raw,"2",{get(){out.push("getter");return 1;}});
    out.push(safe);raw.length=2;out.push(safe,attempt(()=>delayed[0]=2));`);
  expect(h.sample()).toEqual(['RangeError', 'TypeError', 'TypeError', 'TypeError', false, false,
    'TypeError', 'TypeError', 'TypeError', 'TypeError', 'TypeError', 'TypeError', [1, 2],
    'TypeError', [1, 2, 3], 'TypeError', [5, 2, 3], 'TypeError', [5, 2], 'TypeError']);
});

test('the last effect releases structural interest without closing a surviving handle', () => {
  const h = mount(`const a=[1,2,3,4];globalThis.bank=a;
    const v=view(a).take(2);globalThis.page=v;
    globalThis.one=effect(()=>v.snapshot(),v=>out.push(v));
    globalThis.two=effect(()=>v[1],v=>out.push(v));`);
  const bank = h.evaluate('bank').Value as ObjectValue;
  expect(cursorStats(bank).edges).toBe(0);
  h.drain();
  expect(cursorStats(bank)).toMatchObject({ edges: 1, runs: 1, reads: 3, tokens: 0 });
  h.command('bank.push(5);bank[3]=8;bank.pop();');
  h.drain();
  expect(h.sample()).toEqual([[1, 2], 2]);
  expect(cursorStats(bank).reads).toBe(3);
  h.command('two();bank.splice(0,1,1);');
  h.drain();
  expect(h.sample()).toEqual([[1, 2], 2, [1, 2]]);
  expect(cursorStats(bank).edges).toBe(1);
  h.command('one();one();');
  expect(cursorStats(bank)).toMatchObject({ edges: 0, bytes: 0, runs: 0 });
  h.command('bank.unshift(0);out.push(page.snapshot())');
  expect(h.sample()).toEqual([[1, 2], 2, [1, 2], [0, 1]]);
  expect(cursorStats(bank).edges).toBe(0);
});

test('overlapping readers retain distinct placements through prefix edits, reverse and stable sort', () => {
  for (const first of [0, 1]) {
    const h = mount('const a:[].<uint8>=[3,1,1,2]; globalThis.bank=a;');
    const a = h.evaluate('bank').Value as ObjectValue;
    const left = openArrayCursor(a);
    const original = left.read(0, 8);
    const [x, y, z, t] = original.placements;
    expect(new Set(original.placements).size).toBe(4);
    h.command('bank.unshift(9)');
    const right = openArrayCursor(a);
    expect(right.version().epoch).toBe(original.epoch);
    expect(right.advance()).toEqual([]);
    expect(left.advance()).toEqual([{ kind: 'splice', at: 0, removed: 0, inserted: 1 }]);
    expect(right.read(1, 4).placements).toEqual([x, y, z, t]);
    h.command('bank.shift();bank.reverse();');
    expect(right.read(0, 4).placements).toEqual([t, z, y, x]);
    h.command('bank.sort((a,b)=>Number(a)-Number(b))');
    expect(left.read(0, 4).placements).toEqual([z, y, t, x]);
    const cursors = [left, right];
    cursors[first].close();
    const other = cursors[1 - first];
    h.command('bank.splice(1,1,1)');
    const current = other.read(0, 5);
    expect(current.placements[1]).not.toBe(y);
    expect(current.placements.slice(2)).toEqual([t, x]);
    expect(cursorStats(a).edges).toBe(1);
    h.command('bank.unshift(6,7,8);');
    expect(other.read(3, 5).placements).toEqual(current.placements);
    other.close();
    expect(cursorStats(a)).toMatchObject({ edges: 0, runs: 0, retained: 0 });
    const fresh = openArrayCursor(a);
    expect(fresh.version().epoch).not.toBe(current.epoch);
    expect(fresh.read(10, 0).rows).toEqual([]);
    fresh.close();
  }
});

test('lost coverage and slow readers get a gap, never fabricated edits', () => {
  const h = mount('globalThis.bank=[3,4,5]');
  const owner = h.evaluate('bank').Value as ObjectValue;
  const slow = openArrayCursor(owner);
  const fast = openArrayCursor(owner);
  h.command('for(let i=0;i<65;i++)bank[0]=i;');
  expect(slow.advance()).toBe('gap');
  const latest = fast.read(0, 2);
  expect(fast.advance()).toEqual([]);
  h.command('delete bank[2];bank[2]=8;');
  expect(fast.current(latest)).toBe(false);
  expect(fast.advance()).toBe('gap');
  const next = openArrayCursor(owner);
  expect(next.version().epoch).not.toBe(latest.epoch);
  slow.close();
  fast.close();
  next.close();
});

test('sample editor strip follows the nine logical checkpoints even after allocation loss', () => {
  const h = new TestHost().load(fixture('sampler-core.rt.js.txt') + `
    import { view } from "./reactivity.js";
    const strip=view(bank).window(()=>0,5);
    @memo const waveform=strip.snapshot();
    globalThis.app=editor;globalThis.read=()=>[waveform,second];
    globalThis.attempt=f=>{try{f();}catch{}};`);
  const steps = JSON.parse(fixture('cases.json')).cases.find((c: { id: string }) => c.id === 'sampler').steps;
  for (const [n, action] of ['', 'app.edit()', 'attempt(app.paste)', 'attempt(app.replace)', 'app.repeat()',
    'app.pause();attempt(()=>app.append(999))', 'app.nudge()', 'app.close();app.append(48)', 'app.grow()'].entries()) {
    if (action) h.command(action);
    const expected = steps[n].expected[0];
    expect(h.sample('read()'), action).toEqual([expected, expected[1]]);
  }
});

test('partial shrink, aborted replacement and overlapping bulk writes keep only committed changes', () => {
  const h = mount(`const a:[].<uint8>=[1,2,3,4];a.reserve(12);globalThis.bank=a;
    Object.defineProperty(a,1,{configurable:false,writable:false});
    @memo const rows=view(a).snapshot();globalThis.pull=()=>rows;`);
  const bank = h.evaluate('bank').Value as ObjectValue;
  const cursor = openArrayCursor(bank);
  try {
    const before = cursor.read(0, 4);
    h.command('out.push(pull());try{bank.splice(0,2,9,8);}catch(e){out.push(e.name);}out.push(pull());');
    expect(h.sample()).toEqual([[1, 2, 3, 4], 'TypeError', [9, 2, 3, 4]]);
    const next = cursor.read(0, 4);
    expect(next.placements[0]).not.toBe(before.placements[0]);
    expect(next.placements.slice(1)).toEqual(before.placements.slice(1));
    h.command('bank.copyWithin(2,0,2);bank.fill(5,2,3);out.push(pull());');
    expect(cursor.read(0, 4).placements).toEqual(next.placements);
    h.command('out.push(Reflect.defineProperty(bank,"length",{value:0}),pull());');
    expect(h.sample('out.slice(-3)')).toEqual([[9, 2, 5, 2], false, [9, 2]]);
    expect(cursor.read(0, 4).placements).toEqual(next.placements.slice(0, 2));
  } finally {
    cursor.close();
  }
});

test('a throwing comparison preserves its own write, interfering growth requires a new baseline', () => {
  const h = mount(`globalThis.bank=[3,1,2];@memo const rows=view(bank).snapshot();globalThis.pull=()=>rows;`);
  const bank = h.evaluate('bank').Value as ObjectValue;
  const cursor = openArrayCursor(bank);
  try {
    h.command('out.push(pull());try{bank.sort(()=>{bank[1]=7;throw new Error();});}catch{}out.push(pull());');
    expect(cursor.advance()).toEqual([{ kind: 'replace', at: 1, count: 1 }]);
    h.command('let once=true;bank.sort((a,b)=>{if(once){once=false;bank.push(8);out.push(pull());}return a-b;});out.push(pull());');
    expect(cursor.advance()).toBe('gap');
    expect(h.sample()).toEqual([[3, 1, 2], [3, 7, 2], [3, 7, 2, 8], [2, 3, 7, 8]]);
  } finally {
    cursor.close();
  }
});

test('a same-length nested move breaks the outer sort proof, with stale and current closes independent', () => {
  const h = mount('globalThis.bank=[2,1,2]');
  const bank = h.evaluate('bank').Value as ObjectValue;
  const old = openArrayCursor(bank);
  h.command('let once=true;bank.sort((a,b)=>{if(once){once=false;bank.splice(0,1,2);}return a-b;});');
  expect(old.advance()).toBe('gap');
  const next = openArrayCursor(bank);
  old.close();
  expect(cursorStats(bank)).toMatchObject({ edges: 1, runs: 1 });
  expect(next.read(0, 1).rows).toHaveLength(1);
  next.close();
  expect(cursorStats(bank)).toMatchObject({ edges: 0, bytes: 0 });
});

test('a failed length write exposes the surviving hole even for an earlier page', () => {
  const h = mount(attempt + `const a=[1,2,3];Object.defineProperty(a,"length",{writable:false});
    @memo const n=attempt(()=>view(a).take(1)[0]);
    out.push(n,attempt(()=>a.pop()),n);a[2]=7;out.push(n);`);
  expect(h.sample()).toEqual([1, 'TypeError', 'TypeError', 1]);
});

test('ordinary multi-item moves preserve the old suffix and a closed middle cursor cannot affect either neighbor', () => {
  const h = mount('globalThis.bank=[2,3,4];');
  const a = h.evaluate('bank').Value as ObjectValue;
  const first = openArrayCursor(a);
  const original = first.read(0, 3);
  const middle = openArrayCursor(a);
  const last = openArrayCursor(a);
  middle.close();
  h.command('bank.unshift(5,6,7);');
  expect(first.advance()).toEqual([{ kind: 'splice', at: 0, removed: 0, inserted: 3 }]);
  expect(last.read(3, 3).placements).toEqual(original.placements);
  expect(middle.advance()).toBe('gap');
  first.close();
  last.close();
  expect(cursorStats(a)).toMatchObject({ opens: 3, closes: 3, bytes: 0, edges: 0 });
});

test('a structural cursor grants no pin or revival to a reference or derived window', () => {
  const h = mount(attempt + `const a:[].<uint8>=[1,2,3];a.reserve(12);globalThis.bank=a;
    const pair=a.window.<2>(1);let ref first=a[0];let ref last=a[2];
    @memo const row=view(a).take(1)[0];
    @memo const front=first;@memo const tail=last;@memo const borrowed=pair[0];
    globalThis.pull=()=>[row,attempt(()=>front),attempt(()=>tail),attempt(()=>borrowed)];`);
  const a = h.evaluate('bank').Value as ObjectValue;
  const cursor = openArrayCursor(a);
  try {
    const original = cursor.read(0, 3);
    expect(h.sample('pull()')).toEqual([1, 1, 3, 2]);
    h.command('bank.shift();bank.push(3);');
    expect(h.sample('pull()')).toEqual([2, 2, 'TypeError', 3]);
    const moved = cursor.read(0, 3);
    expect(moved.placements.slice(0, 2)).toEqual(original.placements.slice(1));
    expect(moved.placements[2]).not.toBe(original.placements[2]);
    h.command('bank.reserve(64);');
    expect(h.sample('pull()')).toEqual([2, 'TypeError', 'TypeError', 'TypeError']);
    expect(cursor.read(0, 3).placements).toEqual(moved.placements);
  } finally {
    cursor.close();
  }
});

test.each([false, true])('a stable sort inside an offset window permutes only that range, history %s', (record) => {
  const h = mount(`const a:[].<uint8>=[9,3,1,1,2,8];a.reserve(10);
    globalThis.bank=a;const w=a.window.<4>(1);
    const j=${record ? 'Changes.open(a)' : 'undefined'};
    globalThis.sortWindow=()=>w.sort((x,y)=>Number(x)-Number(y));
    globalThis.check=()=>{
      if(!j)return;
      const b=j.baseline.definitions[0].fields;
      const e=j.next().edits[0];
      out.push(e.kind,e.start,e.inserted.map(s=>b.findIndex(x=>x.placement===s.placement)),
        e.inserted.map(s=>s.key),j.next()===undefined);j.close();
    };`);
  const a = h.evaluate('bank').Value as ObjectValue;
  const cursor = openArrayCursor(a);
  const base = cursor.read(0, 6);
  h.command('sortWindow();sortWindow();check()');
  expect(h.sample('bank')).toEqual([9, 1, 1, 2, 3, 8]);
  expect(h.sample()).toEqual(record ? ['SpliceOperation', 1, [2, 3, 4, 1], ['1', '2', '3', '4'], true] : []);
  expect(cursor.advance()).toEqual([
    { kind: 'order', at: 1, order: [1, 2, 3, 0] },
    { kind: 'order', at: 1, order: [0, 1, 2, 3] },
  ]);
  const page = cursor.read(0, 6);
  expect(page.epoch).toBe(base.epoch);
  expect(page.placements).toEqual([0, 2, 3, 4, 1, 5].map((i) => base.placements[i]));
  cursor.close();
  expect(cursorStats(a)).toMatchObject({ edges: 0, runs: 0, bytes: 0 });
});

test('the first projection and journal can join during a stable sort of a typed window', () => {
  const h = mount(`const a:[].<uint8>=[8,3,1,3,2,9];const w=a.window.<4>(1);
    const q=view(a).map(n=>({n}));let before;let j;
    w.sort((x,y)=>{
      if(!before){before=q.snapshot();j=Changes.open(a);}
      return Number(x)-Number(y);
    });
    const fields=j.baseline.definitions[0].fields;
    const edits=j.next().edits;
    out.push(q.snapshot().map(row=>before.indexOf(row)),edits.length,edits[0].kind,edits[0].start,
      edits[0].inserted.map(slot=>fields.findIndex(s=>s.placement===slot.placement)),j.next()===undefined);
    j.close();`);
  expect(h.sample()).toEqual([[0, 2, 4, 1, 3, 5], 1, 'SpliceOperation', 1, [2, 4, 1, 3], true]);
});

test('a default comparison or species lookup can observe a row before the first write', () => {
  const h = mount(`let key;const a=[{toString(){key=q[0];return "z";}},{toString(){return "a";}}];
    const q=view(a).map(n=>({n}));a.sort();out.push(q[1]===key);
    const b=[3,1,3,2];const rows=view(b).map(n=>({n}));let row;
    b.constructor={get [Symbol.species](){row=rows[2];return Array;}};
    b.splice(0,1);out.push(rows[1]===row,rows[1].n);`);
  expect(h.sample()).toEqual([true, true, 3]);
});

test('opening and closing a persistent reader during comparison leaves earlier projections intact', () => {
  const h = mount(`const a=[3,1,2];const q=view(a).map(n=>({n}));const row=q[0];
    @memo const count=q.length;
    a.sort((x,y)=>{const n=count;return x-y;});out.push(row===q[2]);
    const b=[3,1,2];const r=view(b).map(n=>({n}));const other=r[0];
    const off=effect(()=>r.length,()=>{});
    globalThis.run=()=>{b.sort((x,y)=>{off();return x-y;});out.push(other===r[2]);};`);
  h.drain();
  h.command('run()');
  expect(h.sample()).toEqual([true, true]);
});

test('a nested reinsertion before the first read still interrupts the outer sort', () => {
  const h = mount(`const a=[3,1,3,2];const q=view(a).map(n=>({n}));let row;
    a.sort((x,y)=>{if(!row){a.splice(0,1,3);row=q[0];}return x-y;});
    out.push(q[2]===row,q[2].n);`);
  expect(h.sample()).toEqual([false, 3]);
});

test('late observation across merged sort runs keeps duplicate positions without replaying comparisons', () => {
  const h = mount(`const a=Array.from({length:65},(_,i)=>(i*37)%11);
    const expected=[];const actual=[];
    a.toSorted((x,y)=>{expected.push([x,y]);return x-y;});
    const q=view(a).map(n=>({n}));let rows;
    a.sort((x,y)=>{
      actual.push([x,y]);
      if(actual.length===40)rows=q.snapshot();
      return x-y;
    });
    out.push(expected,actual,q.snapshot().map(row=>rows.indexOf(row)));`);
  const [expected, actual, positions] = h.sample() as [number[][], number[][], number[]];
  expect(actual).toEqual(expected);
  const indices = Array.from({ length: 65 }, (_, i) => i);
  expect(positions).toEqual(indices.sort((x, y) => (x * 37) % 11 - (y * 37) % 11));
});

import { expect, test } from 'vitest';
import { mount } from './driver.mts';
import { ClearKeptObjects, cursorStats, gc, openQueryCursor, queryStats, type JSStringValue, type ObjectValue, type Value } from '#self';

test('a rejected row can enter a page without an array edit and a source switch releases the old dependency', () => {
  const h = mount(`
    const left = [{n:1},{n:2},{n:3}];
    const right = [{n:4},{n:5},{n:6}];
    let active = left, min = 2;
    @memo const shown = view(active).filter(x=>x.n>=min).map(x=>x.n).take(2).snapshot();
    out.push(shown);
    left[0].n = 2; out.push(shown);
    min = 3; out.push(shown);
    active = right; const current = shown; left[0].n=11; out.push(current,shown===current);
    const q=view(right).map(x=>x.n);
    Changes.group(()=>{right[0].n=7;out.push(q[0]);right[0].n=9;out.push(q.at(0));});
    try { q[0] = 0; } catch(e) { out.push(e.name); }
    out.push(q.snapshot(),right.map(x=>x.n));
  `);
  expect(h.sample()).toEqual([[2, 3], [2, 2], [3], [4, 5], true, 7, 9, 'TypeError', [9, 5, 6], [9, 5, 6]]);
});

test('two open readers share row projections and retain only live recovery inputs', () => {
  const h = mount(`
    const a=[{n:1},{n:2}];globalThis.a=a;
    globalThis.q=view(a).map(x=>{ if(x.n<0)throw "negative";return String(x.n) });
  `);
  const v = h.evaluate('q').Value as Value;
  const x = openQueryCursor(v);
  const y = openQueryCursor(v);
  const read = (cursor = x) => {
    const pop = h.realm.pushTopContext();
    try {
      return cursor.read().rows.map((r) => (r.value as JSStringValue).stringValue());
    } finally {
      pop?.();
    }
  };
  expect(read()).toEqual(['1', '2']);
  expect(read(y)).toEqual(['1', '2']);
  expect(queryStats(v)).toMatchObject({ readers: 2, evaluations: 2 });
  h.command('a[0].n=4');
  expect(read()).toEqual(['4', '2']);
  expect(read(y)).toEqual(['4', '2']);
  expect(queryStats(v)?.evaluations).toBe(3);
  y.close();
  h.command('a[1].n=-1');
  expect(() => read()).toThrow();
  expect(x.current()).toBe(false);
  h.command('a[1].n=9');
  expect(read()).toEqual(['4', '9']);
  x.close();
  expect(queryStats(v)).toMatchObject({ rows: 0, readers: 0, cells: 0 });
});

test('pure selectors cannot edit their inputs or silently coerce predicates', () => {
  const h = mount(`const a=[1];
    for(const f of [()=>view(a).filter(x=>1).length,()=>view(a).map(x=>a.push(2))[0],
      ()=>view(a).map(async x=>x)[0],()=>view(a).sortBy(x=>x,()=>false).length]){
      try{ f(); }catch(e){ out.push(e.name); }
    }
    out.push(a);`);
  expect(h.sample()).toEqual(['TypeError', 'TypeError', 'TypeError', 'TypeError', [1]]);
});

test('a losing edit does not deliver a fresh snapshot, concurrent non-query inputs still win', () => {
  const h = mount(`
    globalThis.a=[{id:"A"},{id:"B"},{id:"A"}];globalThis.tick=0;
    const rows=view(a).distinctBy(x=>x.id).map(x=>x.id);
    globalThis.close=effect(()=>[tick,rows.snapshot().join("")],v=>{out.push(v);if(v[0]===2)tick=3});`);
  h.drain();
  h.command('a.pop()');
  h.drain();
  expect(h.sample()).toEqual([[0, 'AB']]);
  h.command('a.push({id:"A"});tick=2');
  h.drain();
  expect(h.sample()).toEqual([[0, 'AB'], [2, 'AB'], [3, 'AB']]);
  h.command('a.splice(0,1,{id:"A"})');
  h.drain();
  expect(h.sample('out.length')).toBe(4);
  h.command('close()');
});

test('typed map results keep their declared storage contract', () => {
  const h = mount(`const bytes:[].<uint8>=[3];
    function convert(n:uint8):string{return String(n)}
    const labels=view(bytes).map(convert).snapshot();
    try{labels.push(Symbol())}catch(e){out.push(e.name)}
    out.push(labels);`);
  expect(h.sample()).toEqual(['TypeError', ['3']]);
});

test('offscreen filter changes do not refresh a visible page or mask a later row edit', () => {
  const h = mount(`globalThis.a=[{ok:true,n:1},{ok:false,n:2}];
    const visible=view(a).filter(x=>x.ok).take(1);
    globalThis.stop=effect(()=>visible.snapshot().map(x=>x.n),x=>out.push(x));`);
  h.drain();
  h.command('a[1].ok=true');
  h.drain();
  expect(h.sample()).toEqual([[1]]);
  h.command('a[0].n=3');
  h.drain();
  h.command('a[0].ok=false');
  h.drain();
  expect(h.sample()).toEqual([[1], [3], [2]]);
  h.command('stop()');
});

test('recursive projection cannot manufacture a cached success and can recover', () => {
  const h = mount(`let recurse=true;
    function project(x){if(!recurse)return x;try{return rows[0]}catch(e){return 0}}
    const rows=view([7]).map(project);
    try{out.push(rows[0])}catch(e){out.push(isCycle(e))}
    recurse=false;out.push(rows[0]);`);
  expect(h.sample()).toEqual([true, 7]);
});

test('a hole loses coverage, reentry gets fresh provenance and a closed consumer rejects pulls', () => {
  const h = mount(`globalThis.bank=["a","b"];globalThis.page=view(bank).filter(x=>true).take(1);`);
  const c = openQueryCursor(h.evaluate('page').Value as Value);
  function read() {
    const pop = h.realm.pushTopContext();
    try {
      return c.read().rows[0].path;
    } finally {
      pop?.();
    }
  }
  const path = read();
  h.command('delete bank[1]');
  expect(() => read()).toThrow();
  expect(c.current()).toBe(false);
  h.command('bank[1]="b"');
  expect(read()).not.toBe(path);
  c.close();
  expect(() => read()).toThrow();
});

test('a cold projection retains observable objects, independent of counting, until retirement', () => {
  const h = mount(`
    globalThis.a=[1,2];
    globalThis.q=view(a).map(n=>({n}));
    globalThis.stop=effect(()=>q.length,n=>out.push(n));`);
  const a = h.evaluate('a').Value as ObjectValue;
  const q = h.evaluate('q').Value as Value;
  h.drain();
  expect(queryStats(q)).toMatchObject({ evaluations: 0, cells: 0 });
  function collect() {
    const pop = h.realm.pushTopContext();
    try {
      ClearKeptObjects();
      gc();
    } finally {
      pop?.();
    }
  }
  h.command('globalThis.weak=new WeakRef(q[0]);q.at(0).n=55;stop()');
  expect(cursorStats(a)).toMatchObject({ edges: 0, retained: 0, runs: 0 });
  collect();
  expect(h.sample('[weak.deref()===q[0],q[0].n]')).toEqual([true, 55]);
  h.command('a.reverse();a.unshift(0);a.sort((x,y)=>x-y)');
  expect(h.sample('weak.deref()===q[1]')).toBe(true);
  h.command('a.splice(1,1,a[1])');
  collect();
  expect(h.sample('[weak.deref()===undefined,q[1].n]')).toEqual([true, 1]);
  h.command('globalThis.another=new WeakRef(q[1]);q=null');
  collect();
  expect(h.sample('another.deref()===undefined')).toBe(true);
});

test('overlapping pages share projected references but repeated input occurrences remain distinct', () => {
  const h = mount(`
    const a=[{n:1},{n:2}];
    const q=view(a).map(row=>({n:row.n}));
    const p=q[0];
    const repeated=q.concat(q);
    const separate=view(a).concat(a).map(row=>({n:row.n}));
    out.push(p===q.at(0),p===q.window(0,1)[0],p===q.take(1).snapshot()[0],
      p===[...q][0],repeated[0]===repeated[2],separate[0]!==separate[2]);
    a[1].n=4;out.push(p===q[0]);
    a[0].n=8;out.push(p!==q[0],q[0].n);
    const before=q[0];a[0]={n:8};out.push(before!==q[0]);
    const byObject=q.indexBy(x=>x);
    globalThis.check=()=>out.push(byObject.has(byObject[0]));
    globalThis.listen=()=>{globalThis.stop=effect(()=>q.length,()=>{})};
  `);
  h.command('check();listen()');
  h.drain();
  h.command('check();stop();check()');
  expect(h.sample()).toEqual([true, true, true, true, true, true, true, true, 8, true, true, true, true]);
});

test('map bounds, iteration and admission depend only on reached inputs', () => {
  const h = mount(`
    const a=[1,2,3];
    function project(x){if(x===2)throw "hidden";return x}
    const q=view(a).map(project);
    out.push(q.length,q[0],q.at(-1),q.at(3)===undefined);
    for(const x of q){out.push(x);break}
    try{q.snapshot()}catch(e){out.push(e)}
    const mixed=view([1,"bad"]).map((n:number)=>n);
    out.push(mixed.length,mixed.at(0));
    try{mixed.at(1)}catch(e){out.push(e.name)}
    const byId=view([1,1]).indexBy(n=>n).map(n=>n);
    try{byId.take(1).length}catch(e){out.push(e.name)}
    const tail=view([2]).map(project);
    out.push(view([3]).concat(tail).take(1).snapshot());
  `);
  expect(h.sample()).toEqual([3, 1, 3, true, 1, 'hidden', 2, 1, 'TypeError', 'TypeError', [3]]);
});

test('cold point and count reads allocate no offscreen mapped cells or array-sized temporary', () => {
  const h = mount(`
    globalThis.a=Array.from({length:128},(_,i)=>i);
    globalThis.q=view(a).map(x=>({x}));
    globalThis.stop=effect(()=>q.length,n=>out.push(n));`);
  const a = h.evaluate('a').Value as ObjectValue;
  const q = h.evaluate('q').Value as Value;
  h.drain();
  expect(cursorStats(a)).toMatchObject({ reads: 0, occurrences: 0 });
  h.command('out.push(q.at(0).x)');
  expect(cursorStats(a)).toMatchObject({ reads: 1, occurrences: 1 });
  expect(queryStats(q)).toMatchObject({ evaluations: 1, cells: 1 });
  h.command('out.push(q.window(17,4).snapshot().map(row=>row.x));stop()');
  expect(cursorStats(a)).toMatchObject({ edges: 0, reads: 5, retained: 0, occurrences: 5 });
  expect(queryStats(q)).toMatchObject({ evaluations: 5, cells: 5 });
  expect(h.sample()).toEqual([128, 0, [17, 18, 19, 20]]);
  h.command('a.length=0');
  expect(cursorStats(a).occurrences).toBe(0);
  expect(queryStats(q)?.cells).toBe(0);
});

test('typed and ordinary mapped positions across the Array materialization limit', () => {
  const h = mount(`
    function double(v){return v.concat(v)}
    let xs=view([7]);
    const a:[].<uint8>=[7];
    let ys=view(a);
    for(let i=0;i<33;i++)xs=double(xs);
    for(let i=0;i<63;i++)ys=double(ys);
    for(const seq of [xs,ys]){
      const q=seq.map(x=>Number(x)+1);
      out.push(String(q.length),q[0],q.at(-1),q.take(1)[0]);
      try{q.snapshot()}catch(e){out.push(e.name)}
    }
    out.push(ys.map(x=>x).window(uint64(9223372036854775807),1).snapshot());
  `);
  expect(h.sample()).toEqual(['8589934592', 8, 8, 8, 'RangeError', '9223372036854775808', 8, 8, 8, 'RangeError', [7]]);
});

test('bulk replacement retires changed inputs and keeps an equal interior placement', () => {
  const h = mount(`
    const a=[1,2,3],q=view(a).map(n=>({n}));
    const first=q.snapshot();
    a.fill(2);out.push(first.map((p,i)=>p===q[i]));
    const b=[1,2,3,4,2,5],copy=view(b).map(n=>({n}));
    const original=copy.snapshot();
    b.copyWithin(0,3);out.push(original.map((p,i)=>p===copy[i]));
    const bytes:[].<uint8>=[1,2,3],typed=view(bytes).map(n=>({n}));
    const prior=typed.snapshot();
    bytes.fill(2);out.push(prior.map((p,i)=>p===typed[i]));
  `);
  expect(h.sample()).toEqual([[false, true, false], [false, true, false, true, true, true], [false, true, false]]);
});

test('mapped value classes keep copy semantics and cold references recheck a borrowed input', () => {
  const h = mount(`
    value class Box { n:uint8;constructor(n:uint8){this.n=n} }
    const a:[].<Box>=[new Box(1),new Box(2)];
    const q=view(a).map((x:Box):Box=>x);
    let b=q[0];b.n=8;
    const snapshot=q.snapshot();snapshot[0].n=9;
    out.push(Number(a[0].n),Number(q[0].n),Number(b.n),Number(snapshot[0].n));
    const wrapper=view(a).map(box=>({n:Number(box.n)}));
    const w=wrapper[0];out.push(wrapper[0]===w);
    a[0].n=4;out.push(wrapper[0]===w,wrapper[0].n,Number(q[0].n));
    const bytes:[].<uint8>=[5];let ref data=bytes[0];
    const scaled=view([1]).map(x=>({n:x*Number(data)}));
    const prior=scaled[0];bytes.reserve(bytes.capacity+1);
    try{out.push(scaled[0].n)}catch(e){out.push(e.name)}
    ref data=bytes[0];out.push(prior===scaled[0],scaled[0].n);
  `);
  expect(h.sample()).toEqual([1, 1, 8, 9, true, false, 4, 4, 'TypeError', false, 5]);
});

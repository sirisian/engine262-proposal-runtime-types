import { expect, test } from 'vitest';
import { mount } from './driver.mts';
import { ClearKeptObjects, gc, openQueryCursor, queryStats, type JSStringValue, type Value } from '#self';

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

test('cached projection objects survive a collection only while retained by a reader', () => {
  const h = mount(`
    const q=view([1]).map(n=>({n}));
    globalThis.keep=effect(()=>q.length,n=>out.push(n));
    globalThis.get=()=>q[0];`);
  h.drain();
  function collect() {
    const pop = h.realm.pushTopContext();
    try {
      ClearKeptObjects();
      gc();
    } finally {
      pop?.();
    }
  }
  h.command('globalThis.weak=new WeakRef(get())');
  collect();
  expect(h.sample('weak.deref()===get()')).toBe(true);
  h.command('keep()');
  collect();
  expect(h.sample('weak.deref()===undefined')).toBe(true);
});

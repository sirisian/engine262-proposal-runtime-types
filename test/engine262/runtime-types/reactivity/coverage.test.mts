import { expect, test } from 'vitest';
import { mount } from './driver.mts';

const attempt = 'function attempt(fn){try{fn();return "ok"}catch(e){return e.name}}';

test('byte exposure ends active claims and keeps aliases usable outside collection', () => {
  const h = mount(attempt + `const a:[2].<uint8>=[1,2];const w=a.window.<2>(0);
    const j=Changes.open(a);
    @memo const x=a[0];@memo const y=w[1];out.push(x,y);
    const bytes=new Uint8Array(a.buffer);bytes[0]=8;bytes[1]=9;
    out.push(j.next().kind,j.next().kind,attempt(()=>x),attempt(()=>y),a[0],w[1],attempt(()=>Changes.open(a)),
      attempt(()=>Changes.open(w)),attempt(()=>Changes.open(bytes)));`);
  expect(h.sample()).toEqual([1, 2, 'gap', 'closed', 'TypeError', 'TypeError', 8, 9, 'TypeError', 'TypeError', 'TypeError']);
});

test('platform bytes, placement, SoA columns and exotic receivers decline direct observation', () => {
  const h = mount(attempt + `value class P{x:uint8=1;}
    const raw=new ArrayBuffer(8);
    const data=new Uint8Array(raw);const other=new Uint16Array(raw);
    const p=new (raw) P();const a=new SoA.<P>(2);
    const c=a.fields.x;
    let n=0;const proxy=new Proxy({x:1},{get(t,k){n++;return t[k]}});
    @memo const u=data[0];@memo const v=other[0];@memo const q=p.x;
    @memo const z=c[0];@memo const y=proxy.x;
    for(const f of [()=>u,()=>v,()=>q,()=>z,()=>y])out.push(attempt(f));
    out.push(attempt(()=>Changes.open(p)));
    for(const o of [a,c,proxy,new DataView(raw),new Date()])out.push(attempt(()=>Changes.open(o)));
    out.push(n,proxy.x,n);data[0]=6;out.push(p.x);`);
  expect(h.sample()).toEqual([...Array(11).fill('TypeError'), 0, 1, 1, 6]);
});

test('activation neither changes identity or descriptors nor imposes a write permission', () => {
  const h = mount(attempt + `const a:[].<uint8>=[1,2];a.reserve(10);
    const map=new Map([[a,1]]),weak=new WeakMap([[a,2]]),alias=a;
    const frozen=Object.freeze({v:1});
    const before=Reflect.ownKeys(a).join();let ref x=a[0];
    const j=Changes.open(a),f=Changes.open(frozen);
    const check=()=>out.push(alias===a,map.get(a),weak.get(a),before===Reflect.ownKeys(a).join(),
      a.capacity,Object.isFrozen(frozen),Object.getOwnPropertyDescriptor(frozen,"v").writable);
    check();x=7;out.push(j.next().edits[0].after.value,attempt(()=>{frozen.v=2}),f.next()===undefined);
    j.close();f.close();check();const raw:any=a;const bad:any=999;
    out.push(attempt(()=>{raw[0]=bad}),x);`);
  expect(h.sample()).toEqual([true, 1, 2, true, 10, true, false, 7, 'TypeError', true, true, 1, 2, true, 10, true, false, 'RangeError', 7]);
});

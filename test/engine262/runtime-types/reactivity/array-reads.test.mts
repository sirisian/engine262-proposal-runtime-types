import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('binding, count, capacity, absolute and relative positions have different inputs', () => {
  const h = mount(`const a:[].<uint8> = [1,2,3]; a.reserve(8);
    let selected = a;
    const old = selected, copy = old[1];
    @memo const identity = {a:selected};
    @memo const count = {n:selected.length};
    @memo const room = {n:selected.capacity};
    @memo const first = {n:selected["0"]};
    @memo const last = {n:selected.at(-1)};
    @memo const head = {n:selected.at(0)};
    @memo const prefix = {found:selected.some(x=>x===1)};
    const before = [identity,count,room,first,last,head,prefix];
    function check() {
      out.push([identity,count,room,first,last,head,prefix].map((x,i)=>x===before[i]));
    }
    old[2]=7; check(); out.push(last.n);
    old.push(9); check(); out.push(last.n);
    old.reserve(20); check(); out.push(room.n);
    const b:[].<uint8> = [5,6]; selected=b; check();
    const next=identity; old[1]=8; out.push(copy,first.n,next===identity);`);
  expect(h.sample()).toEqual([
    [true, true, true, true, false, true, true], 7,
    [true, false, true, true, false, true, true], 9,
    [true, false, false, true, false, true, true], 20,
    [false, false, false, false, false, false, false], 2, 5, true,
  ]);
});

test('holes, inherited values, own descriptors, enumeration and key order', () => {
  const h = mount(`const a = [0,,2], p = Object.create(Array.prototype);
    Object.setPrototypeOf(a,p);
    @memo const own = {v:Object.hasOwn(a,"1")};
    @memo const has = {v:Reflect.has(a,1)};
    @memo const value = {v:Reflect.get(a,"1")};
    @memo const desc = Object.getOwnPropertyDescriptor(a,1);
    @memo const keys = Object.keys(a);
    @memo const all = Reflect.ownKeys(a);
    function report() { out.push([own.v, has.v, value.v, keys.join(), all.join()]); }
    report(); p[1]=4; report();
    Object.defineProperty(a,"1",{value:undefined,writable:true,configurable:true,enumerable:true});
    report();
    const old=[own,has,keys,all,desc];
    Reflect.set(a,"1",3); report();
    out.push([own,has,keys,all,desc].map((x,i)=>x===old[i]),desc.value);
    const current=value;
    Object.defineProperty(a,"1",{enumerable:false}); report();
    out.push(all===old[3],current===value,desc.enumerable);
    delete a[1]; report(); Object.setPrototypeOf(a,null); report();`);
  expect(h.sample()).toEqual([
    [false, false, null, '0,2', '0,2,length'], [false, true, 4, '0,2', '0,2,length'],
    [true, true, null, '0,1,2', '0,1,2,length'], [true, true, 3, '0,1,2', '0,1,2,length'],
    [true, true, true, true, false], 3, [true, true, 3, '0,2', '0,1,2,length'],
    true, true, false, [false, true, 4, '0,2', '0,2,length'], [false, false, null, '0,2', '0,2,length'],
  ]);
});

test('positive at, sparse termination, visited prefix and caught dense bounds', () => {
  const h = mount(`const a = [3,,5];
    @memo const end = {v:a.at(4)};
    @memo const prefix = {v:a.every(v=>v<2)};
    @memo const all = {v:a.some(v=>v===8)};
    const saved = [end,prefix,all]; a.length=4;
    out.push(saved[0]===end,saved[1]===prefix,saved[2]===all);
    a.length=5; out.push(saved[0]===end,end.v);
    a[4]=8; out.push(end.v,all.v);
    a[0]=1; out.push(prefix.v); delete a[4]; delete a[2]; out.push(prefix.v);
    const b:[].<uint8>=[1]; const raw:any=b;
    function read(){try{return raw[2];}catch(e){return e.name;}}
    @memo const slot={v:read()};
    const start=slot; b.length=2; out.push(start===slot,slot.v);
    b.length=3; out.push(slot.v,2 in b); b.length=1; out.push(slot.v);`);
  expect(h.sample()).toEqual([true, true, false, false, null, 8, true, false, true, true, 'RangeError', 0, true, 'RangeError']);
});

test('spread, for-of and a derived Set follow actual iteration and termination', () => {
  const h = mount(`const a=[1,1,2];
    @memo const spread=[...a];
    function loop(){const b=[];for(const x of a)b.push(x);return b;}
    @memo const iter=loop();
    @memo const unique=[...new Set(a)];
    function show(){out.push([spread,iter,unique]);}
    show(); a[0]=3; show(); a.push(4); show(); a.length=1; show();
    const source={n:1};
    a[Symbol.iterator]=function*(){yield source.n;};
    show(); source.n=5; show();`);
  const both = (values: number[], unique = values) => [values, values, unique];
  expect(h.sample()).toEqual([both([1, 1, 2], [1, 2]), both([3, 1, 2]), both([3, 1, 2, 4]), both([3]), both([1]), both([5])]);
});

test('a late subscriber sees only the suffix and a derived copy owns its storage', () => {
  const h = mount(`const a=[1,2,3];let n=0, pull;
    const start={valueOf(){n++; a[0]=4; @memo const now=a[0]; out.push(now);pull=()=>now;return 0;}};
    const removed=a.splice(start,1,5);out.push(pull(),n,removed);
    @memo const copy=a.toSpliced(1,1,8);
    out.push(copy,a.join());a[2]=6;out.push(copy,a.join());`);
  expect(h.sample()).toEqual([4, 5, 1, [4], [5, 8, 3], '5,2,3', [5, 8, 6], '5,2,6']);
});

test('an early iterator exit observes its reached bounds without subscribing to the tail', () => {
  const h = mount(`const a=[3,4]; function first(){for(const x of a)return x;}
    @memo const seen={v:first()}; const old=seen;
    a.push(5); out.push(seen===old);
    a.length=1; out.push(seen===old);a.pop();out.push(seen===old,seen.v);
    a.push(8); out.push(seen.v);`);
  expect(h.sample()).toEqual([true, true, false, null, 8]);
});

test('a field-equal inline replacement redirects subsequent field dependencies', () => {
  const h = mount(`value class P { x:uint8=1; }
    const a:[].<P>=[new P()]; @memo const v=a[0].x;
    out.push(v);a[0]=new P();out.push(v);a[0].x=5;out.push(v);`);
  expect(h.sample()).toEqual([1, 1, 5]);
});

test('a first backing contract changes future reads via the original reference', () => {
  const h = mount(`const a:any=[uint8(1)];
    function past(){try{return a[2];}catch(e){return e.name;}}
    @memo const next=past(); @memo const capacity="capacity" in a;
    out.push(next,capacity);const b:[].<uint8>=a;
    out.push(b===a,next,capacity);b.length=3;out.push(next);`);
  expect(h.sample()).toEqual([null, false, true, 'RangeError', true, 0]);
});

test('checked comparisons across direct writes, reference rebinds and alias calls', () => {
  const h = mount(`const a:[].<uint8>=[1,2];const alias=a;let ref p=a[0];
    @memo const first=p;if(first!==1)throw "start";
    alias[0]=3;if(first!==3)throw "write";
    ref p=a[1];if(first!==2)throw "rebind";
    a.reverse();if(first!==3)throw "call";
    out.push(first);`);
  expect(h.sample()).toEqual([3]);
});

test('forward searches follow the visited prefix, terminal miss and relative start', () => {
  const h = mount(`const a=[3,1];
    @memo const hit=[a.find(x=>x===3),a.findIndex(x=>x===3),a.includes(3),a.indexOf(3)];
    @memo const later={v:a.includes(3,4)};
    @memo const relative=a.indexOf(3,-1);
    const first=hit, start=later; out.push(relative,later.v);
    a.push(3); out.push(hit===first,start===later,relative);
    a[0]=0; out.push(hit); a.pop(); out.push(hit);
    a.push(2,2,3); out.push(hit,later.v,relative);`);
  expect(h.sample()).toEqual([null, false, true, true, 2, [3, 2, true, 2], [null, null, false, null], [3, 4, true, 4], true, 4]);
});

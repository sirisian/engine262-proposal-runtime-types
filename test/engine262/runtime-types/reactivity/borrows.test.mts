import { expect, test } from 'vitest';
import { mount } from './driver.mts';

const bytes = 'const a:[].<uint8>=[1,2,3];a.reserve(12);const raw:any=a;';
const attempt = 'function attempt(f){ try{return f();}catch(e){return e.name;} }';

test('a shift keeps surviving locations and a lost tail cannot be revived through an offset alias', () => {
  const h = mount(bytes + attempt + `
    const pair=a.window.<2>(1);
    let ref first=a[0]; let ref last=a[2]; let ref offset=pair[1];
    @memo const front=first;
    @memo const tail=last;
    @memo const indirect=offset;
    @memo const second=pair[0];
    out.push(front,second,tail,indirect);
    const removed=a.shift(); out.push(removed,front,second,attempt(()=>tail),attempt(()=>indirect));
    a.push(3); out.push(attempt(()=>tail),attempt(()=>indirect),attempt(()=>offset=8),a[2]);
    first=6; out.push(front,a[0],a.capacity);`);
  expect(h.sample()).toEqual([1, 2, 3, 3, 1, 2, 3, 'TypeError', 'TypeError', 'TypeError', 'TypeError', 'TypeError', 3, 6, 6, 12]);
});

test('a rebind with equal data switches inputs and a const ref grants no write authority', () => {
  const h = mount(bytes + attempt + `
    const other:[].<uint8>=[1]; let ref p=a[0];
    @memo const selected={v:p}; const original=selected;
    ref p=other[0]; const replacement=selected;
    a.reserve(80); out.push(original===selected,selected===replacement,selected.v);
    other[0]=5; out.push(selected.v);p=6;out.push(other[0]);
    const ref fixed=other[0];
    @memo const borrowed=fixed;
    out.push(borrowed,attempt(()=>eval("fixed=9")),borrowed,other[0]);`);
  expect(h.sample()).toEqual([false, true, 1, 5, 6, 6, 'TypeError', 6, 6]);
});

test('cold and cached readers across allocation changes, including a derived read-only window', () => {
  for (const move of ['a.shrinkToFit()', 'a.reserve(64)', 'a.length=14']) {
    const h = mount(bytes + attempt + `
      function narrow(x:ReadonlySpan.<uint8>){return x.subarray(1,3);}
      const pair=narrow(a); const one=pair.window.<1>(1); const alias:any=one;
      let ref first=a[0];
      @memo const slot={v:a[0]};
      @memo const borrow=first;
      @memo const cold=pair[0];
      @memo const warm=one[0];
      @memo const has=0 in pair;
      const initial=slot; a.reserve(10);
      out.push(warm,borrow,has,attempt(()=>alias[0]=9));
      a[2]=4; out.push(warm);
      ${move};
      out.push(attempt(()=>warm),attempt(()=>cold),attempt(()=>borrow),attempt(()=>has),slot===initial,slot.v);`);
    expect(h.sample(), move).toEqual([3, 1, true, 'TypeError', 4, 'TypeError', 'TypeError', 'TypeError', 'TypeError', true, 1]);
  }
});

test('overlapping window writes reach the original owner once, and private windows cannot launder external writes', () => {
  const h = mount(bytes + attempt + `
    const pair=a.window.<2>(1); const one=pair.subarray(1);
    @memo const value=one[0];
    @memo const selected=a.window.<2>(1)[1];
    @memo const forbidden=(a.subarray(1)[0]=6);
    out.push(value,selected); pair[1]=7;out.push(value,selected);
    Reflect.set(one,"0",9);out.push(value,selected,a[2],attempt(()=>forbidden),a[1]);`);
  expect(h.sample()).toEqual([3, 3, 7, 7, 9, 9, 9, 'TypeError', 2]);
});

test('byte materialization retires cached reads before a writer can escape coverage', () => {
  const h = mount(attempt + `const a:[2].<uint8>=[1,2];const old=a.window.<2>(0);
    @memo const n=a[0]; @memo const fromWindow=old[1];
    out.push(n,fromWindow);
    const bytes=new Uint8Array(a.buffer);bytes[0]=7;bytes[1]=8;
    out.push(attempt(()=>n),attempt(()=>fromWindow),a[0],old[1]);`);
  expect(h.sample()).toEqual([1, 2, 'TypeError', 'TypeError', 7, 8]);
});

test('a reservation permits in-place updates but never a resize under an active pin', () => {
  const h = mount(`const a:[].<uint8>=[1,2];a.reserve(10);
    @memo const state=[a.length,a.capacity,...a];
    let inner=false,outer=false;
    try {for(let ref p of a) {
      const saved=state;
      try {a.push(3);}catch(e){inner=e instanceof TypeError && state===saved;}
      p=7;break;
    }}catch{outer=true;}
    out.push(inner,outer,...state);`);
  expect(h.sample()).toEqual([true, false, 2, 10, 7, 2]);
});

test('independent suspended loops keep their pins through cleanup and unrelated observer disposal', () => {
  const h = mount(bytes + attempt + `
    @memo const state=a.join();
    function* walk(){for(const ref x of a){try{yield x;}finally{out.push(attempt(()=>a.pop()),state);}}}
    const stop=effect(()=>state,()=>{});
    const first=walk(),second=walk(); first.next();second.next();stop();
    out.push(state,attempt(()=>a.shift()));first.return();
    a[1]=7;out.push(state,attempt(()=>a.push(4)));
    try{second.throw(42);}catch(e){out.push(e);}
    a.push(4);out.push(state);`);
  expect(h.sample()).toEqual(['1,2,3', 'TypeError', 'TypeError', '1,2,3', '1,7,3', 'TypeError', 'TypeError', '1,7,3', 42, '1,7,3,4']);
});

test('a new pin in item conversion or species creation stops incompatible writes', () => {
  const h = mount(bytes + attempt + `
    @memo const state=a.join();
    function* walk(){for(const ref x of a)yield x;}
    const g=walk(); const before=state;
    raw.constructor={[Symbol.species]:function(){g.next();return [];}};
    out.push(attempt(()=>raw.splice(0,1)),state,before);g.return();
    class C{v;constructor(v:any){this.v=v;if(v===3)cursor.next();}}
    const b:[].<C>=[new C(1),new C(2)];const plain:any=b;
    function* pin(){for(const ref v of b)yield v;}
    const cursor=pin();@memo const length={n:b.length};const prior=length;
    out.push(attempt(()=>plain.push(3,4)),length===prior,length.n);cursor.return();
    plain.push(4);out.push(length.n);`);
  expect(h.sample()).toEqual(['TypeError', '1,2,3', '1,2,3', 'TypeError', true, 2, 3]);
});

test('a conversion relocating a window stops the checked store at the final definition', () => {
  const h = mount(attempt + `
    class C{v;constructor(v:any){this.v=v;if(v===9)a.reserve(64);}}
    const a:[].<C>=[new C(1),new C(2)];
    const w:any=a.subarray(1);const x:any=9;
    @memo const n=w[0].v;out.push(n,attempt(()=>w[0]=x),attempt(()=>n),a[1].v,a.capacity);`);
  expect(h.sample()).toEqual([2, 'TypeError', 'TypeError', 2, 64]);
});

test('a checked write through an offset ref cannot commit to a regrown location', () => {
  const h = mount(attempt + `const a:[].<uint8>=[1,2];a.reserve(8);
    const w=a.window.<1>(1); let ref p=w[0];
    class C{operator uint8(){a.pop();a.push(7);return (4 := uint8);}}
    const item:any=new C(); @memo const saved=p;out.push(saved);
    out.push(attempt(()=>{p=item;}),a[1],attempt(()=>saved));`);
  expect(h.sample()).toEqual([2, 'TypeError', 7, 'TypeError']);
});

test('the initial implicit capacity survives contraction and regrowth', () => {
  const h = mount(bytes.replace('a.reserve(12);', 'a.shrinkToFit();') + `
    let ref front=a[0];@memo const room={v:a.capacity};const before=room;
    a.pop();out.push(room===before,a.capacity);a.push(4);out.push(room===before,a.capacity,front);`);
  expect(h.sample()).toEqual([true, 3, true, 3, 1]);
});

test('a memo deriving a window captures the allocation even without loading an element', () => {
  const h = mount(bytes + attempt + `
    @memo const current=a.subarray(1);
    const old=current;
    @memo const second=current[0];
    out.push(second); a.reserve(100);
    out.push(current===old,second,attempt(()=>old[0]));`);
  expect(h.sample()).toEqual([2, false, 2, 'TypeError']);
});

import { expect, test } from 'vitest';
import { mount } from './driver.mts';
import { observeArrayPublications, type ObjectValue } from '#self';

const bytes = 'const a:[].<uint8>=[1,2,3];const raw:any=a;';
const attempt = 'function attempt(f){try{return f();}catch(e){return e.name;}}';
function trace(setup: string, command: string) {
  const h = mount(attempt + setup + `
    globalThis.source=a;globalThis.run=()=>{${command}};`);
  const stream = observeArrayPublications(h.evaluate('source').Value as ObjectValue);
  try {
    h.command('run()');
    const entries = stream.take();
    const order = entries.map(({ kind, key, origin }) => [origin?.method, kind, key].filter(Boolean).join(' '));
    return { result: h.sample(), entries, order };
  } finally {
    stream.close();
  }
}

test('bad spread stops before species or movement, keeping only preceding iterator effects', () => {
  const { result, order } = trace(bytes + `
    a.shrinkToFit();let ref last=a[2];let species=0;
    raw.constructor={get [Symbol.species](){species++;return Array;}};
    @memo const snap=[...a,a.capacity,last];const saved=snap;
    function* items(){yield "bad";a[0]=5;throw new RangeError();}
    const input:any=[4,"bad"];`, `
    out.push(attempt(()=>a.splice(1,1,...input)),saved===snap,snap);
    out.push(attempt(()=>raw.splice(1,1,...items())),snap,species);`);
  expect(result).toEqual(['TypeError', true, [1, 2, 3, 3, 3], 'RangeError', [5, 2, 3, 3, 3], 0]);
  expect(order).toEqual(['set 0']);
});

test('selected identity, bound and extracted intrinsics, direct overrides and optional short circuit', () => {
  const { result, order } = trace(bytes + `
    const bound=raw.splice.bind(a),fn=Array.prototype.splice;let n=0;
    @memo const s=[...a];const before=s;const bad:any="bad";`, `
    raw.missing?.(n++);
    out.push(attempt(()=>bound(0,0,4,bad)),attempt(()=>fn.call(a,0,0,4,bad)),
      attempt(()=>fn.apply(a,[0,0,4,bad])),attempt(()=>Reflect.apply(fn,a,[0,0,4,bad])),n,s===before);
    raw.splice=function(){this[0]=8;return 7;};out.push(raw.splice(1,0,bad),s);
    out.push(fn.call(raw,1,undefined,6),s);out.push(Reflect.apply(fn,a,[2]),s);`);
  expect(result).toEqual(['TypeError', 'TypeError', 'TypeError', 'TypeError', 0, true, 7, [8, 2, 3], [], [8, 6, 2, 3], [2, 3], [8, 6]]);
  expect(order.slice(0, 2)).toEqual(['set splice', 'set 0']);
  expect(order.slice(2).every((op) => op.startsWith('splice '))).toBe(true);
});

test('borrowed intrinsic on a plain receiver publishes delegated writes once and uses captured geometry', () => {
  const { result, order, entries } = trace(`const a={0:1,1:2,length:2};
    const splice=Array.prototype.splice;
    @memo const state=[a[0],a[1],a.length]; out.push(state);`, `
    const index={valueOf(){a.length=3;out.push(state);return -1;}};
    out.push(splice.call(a,index,1,8),state);
    out.push(Reflect.set(a,"0",5),state);`);
  expect(result).toEqual([[1, 2, 2], [1, 2, 3], [2], [1, 8, 2], true, [5, 8, 2]]);
  expect(order).toEqual(['length length', 'splice set 1', 'splice length length', 'set 0']);
  expect(entries[1]!.origin).toEqual({ method: 'splice', start: 1, removed: 1, inserted: 1, outcome: 'normal' });
});

test('a callback sees the prefix before refusal and nested operations own their edits', () => {
  const { result, order, entries } = trace(`const a=[1,2,3];
    @memo const first=a[0];
    Object.defineProperty(a,1,{get(){return 2;},set(){out.push(first);a.fill(9,2);throw new RangeError();}});
    out.push(first);`, `out.push(attempt(()=>a.splice(0,2,4,5)),first,[...a]);`);
  expect(result).toEqual([1, 4, 'RangeError', 4, [4, 2, 9]]);
  expect(order).toEqual(['splice set 0', 'fill set 2']);
  expect(entries.map((e) => e.origin?.outcome)).toEqual(['abrupt', 'normal']);
});

test('growth initializes dense slots, typed deletion refuses and a partial shrink publishes its effective length once', () => {
  const { result, order } = trace(bytes + `
    a.reserve(9);Object.defineProperty(a,2,{configurable:false});
    @memo const state=[...a]; @memo const size={n:a.length};out.push(state);`, `
    a.length=6;out.push(state,attempt(()=>{delete raw[1];}),Object.keys(a));
    out.push(Reflect.defineProperty(a,"length",{value:1}),state,size.n);
    const before=size;out.push(Reflect.defineProperty(a,"length",{value:0}),before===size,a.capacity);`);
  expect(result).toEqual([[1, 2, 3], [1, 2, 3, 0, 0, 0], 'TypeError', ['0', '1', '2', '3', '4', '5'], false, [1, 2, 3], 3, false, true, 9]);
  expect(order).toEqual(['set 3', 'set 4', 'set 5', 'length length', 'delete 5', 'delete 4', 'delete 3', 'length length']);
});

test('locked destinations keep a private insertion tail and removal preflight unpublished', () => {
  const { result, order } = trace(bytes + `
    a.reserve(9);Object.defineProperty(a,2,{writable:false,configurable:false});
    let ref tail=a[2]; @memo const state=[...a,tail,a.capacity];const before=state;`, `
    out.push(attempt(()=>a.unshift(4)),state===before,attempt(()=>a.pop()),state===before,state);`);
  expect(result).toEqual(['TypeError', true, 'TypeError', true, [1, 2, 3, 3, 9]]);
  expect(order).toEqual([]);
});

test('empty ranges, sparse moves, fill and copyWithin publish in actual store order', () => {
  const { result, order } = trace(`const a=[1,,3,4];@memo const s=[...a];const saved=s;`, `
    a.fill(9,2,2);a.copyWithin(1,0,0);out.push(a.splice(3,0),saved===s);
    a.copyWithin(1,0,3);out.push(s,2 in a);
    a.fill(5,1,3);out.push(s);a.reverse();out.push(s);`);
  expect(result).toEqual([[], true, [1, 1, null, 3], false, [1, 5, 5, 3], [3, 5, 5, 1]]);
  expect(order).toEqual(['copyWithin set 3', 'copyWithin delete 2', 'copyWithin set 1', 'fill set 1', 'fill set 2',
    'reverse set 0', 'reverse set 3']);
});

test('set interleaves source reads and checked stores including overlap through a span', () => {
  const { result, order } = trace(`const a:[].<uint8>=[1,2,3,4];
    @memo const s=[...a];out.push(s);
    const input:any={length:3,get 0(){out.push(s);return 7;},get 1(){out.push(s);return 8;},
      get 2(){out.push(s);throw new RangeError();}};`, `
    out.push(attempt(()=>a.set(input,1)),s);
    a.set(a.subarray(0,3),1);out.push(s);`);
  expect(result).toEqual([[1, 2, 3, 4], [1, 2, 3, 4], [1, 7, 3, 4], [1, 7, 8, 4], 'RangeError', [1, 7, 8, 4], [1, 1, 1, 1]]);
  expect(order).toEqual(['set set 1', 'set set 2', 'set set 1', 'set set 2', 'set set 3']);
});

test('reentrant sort, thrown comparisons and copying methods preserve every independent edit', () => {
  const { result, order } = trace(`const a=[3,1,2];@memo const s=[...a];const saved=s;let first=true;`, `
    out.push(a.toSpliced(1,1,5),s===saved);
    out.push(attempt(()=>a.sort(()=>{a[1]=7;throw new Error();})),s);
    a.sort((x,y)=>{if(first){first=false;a.push(8);out.push(s);}return x-y;});out.push(s);`);
  expect(result).toEqual([[3, 5, 2], true, 'Error', [3, 7, 2], [3, 7, 2, 8], [2, 3, 7, 8]]);
  expect(order).toEqual(['set 1', 'push set 3', 'push length length', 'sort set 0', 'sort set 1', 'sort set 2']);
});

test('a conversion may append, move or throw before a prepared store', () => {
  for (const [body, error] of [
    ['a.push(new C(6));', 'TypeError'], ['a.push(new C(6));throw new RangeError();', 'RangeError'],
  ]) {
    const { result, order } = trace(`let active=false;
      class C{v;constructor(v:any){this.v=v;if(active&&v===4){${body}}}}
      const a:[].<C>=[new C(1),new C(2),new C(3)];a.reserve(12);const raw:any=a;active=true;
      @memo const s=a.map(x=>x.v);out.push(s);`, `out.push(attempt(()=>raw.splice(0,1,4)),s);`);
    expect(result).toEqual([[1, 2, 3], error, [1, 2, 3, 6]]);
    expect(order).toEqual(['push set 3', 'push length length']);
  }
  const { result, order } = trace(bytes + `let ref r=a[0]; @memo const borrowed=r;
    @memo const s=[...a];const saved=s;out.push(borrowed);
    const i={valueOf(){a.reserve(64);return 0;}};const bad:any="bad";`, `
    out.push(attempt(()=>raw.splice(i,1,bad)),s===saved,attempt(()=>borrowed));`);
  expect(result).toEqual([1, 'TypeError', true, 'TypeError']);
  expect(order).toEqual(['relocate']);
});

test('a new rest guard during conversion invalidates the pending plan', () => {
  const { result, order } = trace(bytes + `type T=[...[].<uint8>,...[].<string>];
    class S{operator uint8(){const t:T=raw;return (4 := uint8);}} const item:any=new S();
    @memo const s=[...a];const old=s;`, `out.push(attempt(()=>raw.push(item)),old===s,s);`);
  expect(result).toEqual(['TypeError', true, [1, 2, 3]]);
  expect(order).toEqual([]);
});

test('ordered scalar rest admission differs from complete byte preparation', () => {
  for (const element of ['uint8', 'uint8|boolean']) {
    const { result, order } = trace(`type Guard=[...[].<uint8>,...[].<boolean>];
      const a:[].<${element}>=[1];a.reserve(4);const raw:any=a;const g:Guard=raw;
      @memo const s=[...a];out.push(s);const bad:any="bad";`, `out.push(attempt(()=>raw.push(2,bad)),s);`);
    const prepared = element === 'uint8';
    expect(result).toEqual([[1], 'TypeError', prepared ? [1] : [1, 2]]);
    expect(order).toEqual(prepared ? [] : ['push set 1', 'push length length']);
  }
});

test('fixed extent and tuple checks precede conversion and use the final parameter types', () => {
  const h = mount(attempt + `const a:[2].<uint8>=[1,2];const raw:any=a;
    const t:[uint8,uint16]=[1,4];const copy:any=t;const x:any=2;const y:any=500;const bad:any=70000;
    @memo const s=[...a,...t];const saved=s;
    out.push(attempt(()=>raw.push(999)),attempt(()=>t.splice(0,2,x,bad)),s===saved);
    t.splice(0,2,x,y);out.push(s,copy===t,[...copy]);`);
  expect(h.sample()).toEqual(['TypeError', 'RangeError', true, [1, 2, 2, 500], false, [1, 4]]);
});

test('admission evidence, parameter copying, growable identity and generic specialization', () => {
  const h = mount(attempt + `const a:[].<{x:number}>=[];const raw:any=a;let reads=0;
    const item:any={get x(){reads++;return 1;}};@memo const count=a.length;
    out.push(count);raw.push(item);out.push(count,reads);
    const mutable:any={x:1};raw.constructor={[Symbol.species]:function(){mutable.x="bad";return [];}};
    out.push(attempt(()=>raw.splice(0,0,mutable)),count);
    value class P{x:uint8=1;}const b:[].<P>=[];const plain:any=b;const p:any=new P();
    @memo const field=b.length?b[0].x:0;out.push(field);
    plain.constructor={[Symbol.species]:function(){p.x=8;return [];}};
    plain.splice(0,0,p);out.push(field,p.x);
    const rows:[].<[].<uint8>>=[];const x:[].<uint8>=[1];@memo const row=rows[0];
    rows.push(x);out.push(row===x);
    function id<T:type>(v:T):T{return v;}const f:[].<(v:string)=>string>=[];
    const dyn:any=f;@memo const call=f[0];dyn.push(id);out.push(call===id.<string>);`);
  expect(h.sample()).toEqual([0, 1, 1, 'TypeError', 1, 0, 1, 8, true, true]);
});

test('separate probes own their start and stop and receive absolute window coordinates', () => {
  const h = mount(`const a:[].<uint8>=[1,2,3];globalThis.a=a;globalThis.w=a.subarray(1);`);
  const a = h.evaluate('a').Value as ObjectValue;
  const early = observeArrayPublications(a);
  h.command('a[0]=7');
  const late = observeArrayPublications(a);
  try {
    h.command('w.fill(4,1)');
    expect(early.take().map((e) => e.key)).toEqual(['0', '2']);
    early.close();
    early.close();
    h.command('a[1]=5');
    expect(early.take()).toEqual([]);
    expect(late.take()).toEqual([
      { kind: 'set', key: '2', origin: { method: 'fill', start: 2, removed: 1, inserted: 1, outcome: 'normal' } },
      { kind: 'set', key: '1', origin: undefined },
    ]);
  } finally {
    early.close();
    late.close();
  }
});

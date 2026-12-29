import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';
import { mount } from './driver.mts';

test('generated accessor uses the original private slot and a bound setter still checks admission', () => {
  const h = mount(`class Job {
      readonly id:string;
      accessor rank:uint8;
      accessor title:string;
      accessor done:boolean=false;
      constructor(id:string){this.id=id;this.rank=2;this.title="Draft";}
    }
    const row=new Job("A");const other=new Job("B"); const alias:any=row;
    const d=Object.getOwnPropertyDescriptor(Job.prototype,"rank");
    const set=d.set.bind(row);const forged=Object.create(Job.prototype);
    const keys=Reflect.ownKeys(row);const sealed=Object.isSealed(row);
    @memo const visible={v:row.rank,t:row.title,d:row.done};
    @memo const id={v:row.id};
    @memo const bad=d.get.call(forged);
    const first=visible;const fixed=id;other.rank=7;set(2);
    out.push(first===visible,visible.v);set(3);row.title="Main";alias.done=true;
    out.push(visible.v,visible.t,visible.d,id===fixed,Reflect.ownKeys(row).join()===keys.join(),
      sealed&&Object.isSealed(row),d.enumerable,d.get.call(row));
    for(const fn of [()=>bad,()=>d.set.call(forged,1),()=>set(999),()=>alias.id="C"]){
      try{fn();out.push("accepted");}catch(e){out.push(e.name);}
    }
    out.push(row.rank,id.v);`);
  expect(h.sample()).toEqual([true, 2, 3, 'Main', true, true, true, true, false, 3, 'TypeError', 'TypeError',
    'RangeError', 'TypeError', 3, 'A']);
});

test('private names are scoped to declarations, super sees the actual receiver and static slots stay separate', () => {
  const h = mount(`class Base {
      #x:uint8=1; protected count:uint8=2;
      static accessor total:uint8=3;
      get n(){return this.#x+this.count;}
      setBase(v:uint8){this.#x=v;}
      static has(o){return #x in o;}
    }
    class Derived extends Base {
      #x:uint8=4;
      get local(){return this.#x;}
      get score(){return super.n+this.local;}
      edit(){this.count=5;this.#x=6;}
    }
    const obj=new Derived();const next=new Derived();
    @memo const base={v:obj.n}; @memo const score=obj.score;
    @memo const local={v:obj.local}; @memo const total={v:Base.total};
    @memo const brand={v:Base.has(obj)};
    const a=local,b=base,c=total,d=brand;
    out.push(score,d.v);next.edit();obj.setBase(1);out.push(base===b);
    obj.setBase(3);out.push(local===a,score);obj.edit();out.push(score,base.v,total===c,brand===d);
    Base.total=8;out.push(total.v);`);
  expect(h.sample()).toEqual([7, true, true, true, 9, 14, 8, true, true, 8]);
});

test('a generic subclass inherits a specialized slot, a readonly pair and its checks', () => {
  const h = mount(`class Box<T:type>{accessor item:T;readonly accessor mark:uint8=5;
      constructor(item:T){this.item=item;}}
    class Bytes extends Box.<uint8>{}
    const box=new Bytes(4);const old:any=box;
    @memo const item=box.item;@memo const mark=box.mark;
    out.push(item,mark);old.item=9;out.push(item);
    const n:any=999;
    try{old.item=n;}catch(e){out.push(e.name);}
    out.push(item,Reflect.set(old,"mark",8),mark);`);
  expect(h.sample()).toEqual([4, 5, 9, 'RangeError', 9, false, 5]);
});

test('protected names remain checked before module body entry', async () => {
  const result = await observeModuleGraph({ main: `import { memo } from "std:reactivity";
    class Base { protected score:uint8=3; } const b:Base=new Base();
    @memo const missing=b.score; missing;` });
  expect(result.status).toBe('rejected');
  expect(result.bodyEntries).toEqual([]);
});

test('value and reference fields, short-circuiting and typed auto-accessor conversion run once per accepted write', () => {
  const h = mount(`let count=0;
    class Convert {operator uint8(){count++; return (8 := uint8);}}
    class Panel {accessor score:uint8=3; shown=true; child={v:5};
      get text(){return this.shown?this.score:this.child.v;}}
    const p=new Panel();const raw:any=p; const item:any=new Convert();
    @memo const text={v:p.text};out.push(text.v);raw.score=item;out.push(text.v,count);
    p.shown=false;const saved=text;p.score=4;out.push(text===saved);p.child.v=9;out.push(text.v);`);
  expect(h.sample()).toEqual([3, 8, 1, true, 9]);
});

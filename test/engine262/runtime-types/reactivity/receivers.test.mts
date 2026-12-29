import { expect, test } from 'vitest';
import { mount } from './driver.mts';
import { observeArrayPublications, type ObjectValue } from '#self';

test('pre-existing forwarding writers reach only the actual receiver and a successful empty trap is silent', () => {
  const h = mount(`const proto={v:1},receiver=Object.create(proto);
    const old=receiver;const forwarding=new Proxy(old,{});let calls=0;
    const declared=new Proxy(old,{set(t,k,v,r){calls++;return Reflect.set(t,k,v,r);}});
    const fake=new Proxy(old,{set(){calls++;return true;}});
    const captured=Reflect.set.bind(null,proto,"v");
    @memo const child={v:receiver.v}; @memo const parent={v:proto.v};
    const p=parent; out.push(child.v);
    globalThis.target=receiver;globalThis.run=()=>{
      captured(2,receiver);out.push(child.v,p===parent);
      forwarding.v=3;out.push(child.v);
      const saved=child;fake.v=4;out.push(saved===child);
      declared.v=5;out.push(child.v,p===parent,calls);
      proto.v=7;out.push(child.v,parent.v);
    };`);
  const probe = observeArrayPublications(h.evaluate('target').Value as ObjectValue);
  try {
    h.command('run()');
    expect(h.sample()).toEqual([1, 2, true, 3, true, 5, true, 2, 5, 7]);
    expect(probe.take().map(({ kind, key }) => [kind, key])).toEqual(Array(3).fill(['set', 'v']));
  } finally {
    probe.close();
  }
});

test('setters publish zero, one, two and abruptly terminated stores, with no getter replay', () => {
  const h = mount(`let calls=0,gets=0,conversions=0;
    const proto={get sum(){return this.x+this.y;},
      get write(){gets++;return this.x;},
      set write(v){calls++;if(!v)return;this.x=v;out.push(sum);if(v===3)throw 3;if(v===2)this.y=4;}};
    const row=Object.create(proto);row.x=0;row.y=0;
    const old=Object.getOwnPropertyDescriptor(proto,"write").set.bind(row);
    @memo const sum=row.sum;
    @memo const value={v:row.sum};
    const saved=value;old(0);out.push(saved===value);old(1);
    Reflect.set(proto,"write",2,row);out.push(sum);
    try{row.write=3;}catch(e){out.push(sum);}
    const key={[Symbol.toPrimitive](){conversions++;return "x";}};
    Reflect.set(row,key,7);out.push(sum,gets,calls,conversions,row.write,gets);`);
  expect(h.sample()).toEqual([true, 1, 2, 6, 7, 7, 11, 0, 4, 1, 7, 1]);
});

test('an opaque reader is refused before traps, writes by the same alias are still covered', () => {
  const h = mount(`let traps=0;const t={x:1};
    const p=new Proxy(t,{get(t,k){traps++;return t[k];},getPrototypeOf(){traps++;return null;},
      ownKeys(){traps++;return ["x"];},getOwnPropertyDescriptor(t,k){traps++;return Reflect.getOwnPropertyDescriptor(t,k);}});
    @memo const v=t.x;out.push(v);
    for(const fn of [()=>p.x,()=>Reflect.get(p,"x"),()=>Object.getPrototypeOf(p),
      ()=>Object.keys(p),()=>Object.hasOwn(p,"x"),()=>view(p)]){
      @memo const attempted=fn();try{attempted;}catch(e){out.push(e.name);}
    }
    out.push(traps);p.x=9;out.push(v,traps);`);
  expect(h.sample()).toEqual([1, ...Array(6).fill('TypeError'), 0, 9, 1]);
});

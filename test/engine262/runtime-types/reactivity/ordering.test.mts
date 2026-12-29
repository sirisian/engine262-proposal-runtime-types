import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('ties follow input order and a disabled sort drops key interest', () => {
  const h = mount(`
    const rows=["A","B","C","D"].map(id=>({id,rank:1}));
    const asc=(a,b)=>a-b, desc=(a,b)=>b-a;
    let order=asc;
    const ordered=view(rows).sortBy(x=>x.rank,()=>order);
    const labels=ordered.map(x=>x.id);
    @memo const shown=labels.snapshot();
    out.push(shown.join(""));
    rows.reverse();out.push(shown.join(""));
    rows[1].rank=2;out.push(shown.join(""));
    order=desc;out.push(shown.join(""));
    order=null;const disabled=shown;out.push(shown.join(""));
    rows[0].rank=0;out.push(disabled===shown);
    order=asc;out.push(shown.join(""),rows.map(x=>x.id).join(""));
  `);
  expect(h.sample()).toEqual(['ABCD', 'DCBA', 'DBAC', 'CDBA', 'DCBA', true, 'DBAC', 'DCBA']);
});

test('ascending uses typed order with no Number conversion and rejects ambiguous domains', () => {
  const h = mount(`
    const ids:[].<uint64>=[9007199254740993,9007199254740992];
    out.push(view(ids).sortBy(x=>x).map(x=>String(x)).snapshot());
    const mixed=view([2,"10"]);
    try{mixed.sortBy(x=>x).snapshot();}catch(e){out.push(e.name)}
    out.push(mixed.sortBy(x=>x,()=>((a,b)=>Number(a)-Number(b))).snapshot());
    for(const f of [()=>NaN,()=>true]){try{mixed.sortBy(x=>x,()=>f).snapshot();}catch(e){out.push(e.name)}}
  `);
  expect(h.sample()).toEqual([['9007199254740992', '9007199254740993'], 'TypeError', [2, '10'], 'TypeError', 'TypeError']);
});

test('ordering reads captured direction and comparator inputs and can repair a throw', () => {
  const h = mount(`
    const a=["A","B","C"];
    let flip=false,locale="base",broken=false;
    function order(){
      const direction=flip?-1:1;
      return (l,r)=>{
        if(broken)throw "order";
        const alphabet=locale==="base"?"ABC":"CAB";
        return direction*(alphabet.indexOf(l)-alphabet.indexOf(r));
      };
    }
    const sorted=view(a).sortBy(x=>x,order);
    @memo const text=sorted.snapshot().join("");
    out.push(text);flip=true;out.push(text);
    locale="other";out.push(text);
    broken=true;try{out.push(text)}catch(e){out.push(e)}
    broken=false;flip=false;out.push(text,a.join(""));
  `);
  expect(h.sample()).toEqual(['ABC', 'CBA', 'BAC', 'order', 'CAB', 'ABC']);
});

test('default ordering follows string enum positions and class comparison operators', () => {
  const h = mount(`
    enum Severity:string { Low="z", High="a" }
    const a:[].<Severity>=[Severity.High,Severity.Low];
    out.push(view(a).sortBy(x=>x).snapshot().join(""));
    class Weight {
      accessor n:number;
      constructor(n:number){this.n=n}
      operator <(other:Weight){return this.n<other.n}
    }
    const w:[].<Weight>=[new Weight(10),new Weight(2),new Weight(1)];
    @memo const ordered=view(w).sortBy(x=>x).map(row=>row.n).snapshot();
    out.push(ordered);w[0].n=0;out.push(ordered);
  `);
  expect(h.sample()).toEqual(['za', [1, 2, 10], [0, 1, 2]]);
});

import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('a nested field, method, bit field and earlier alias each replace exactly their live inline owner', () => {
  const h = mount(`value class Pixel {tone:uint.<4> =3; brighten(){this.tone=6}}
    value class Pair {p:Pixel=new Pixel();}
    const a:[].<Pair>=[new Pair()];a.reserve(4);
    let ref live=a[0];const old=a[0];const j=Changes.open(a);
    @memo const v=a[0].p.tone;
    function tone(s){return s.inline.fields[0].inline.fields[0].value}
    function read(){const e=j.next().edits;out.push(e.length,e[0].kind,e[0].key,tone(e[0].before),tone(e[0].after),v)}
    out.push(v);live.p.tone=5;read();a[0].p.brighten();read();
    old.p.tone=9;out.push(v,old.p.tone,j.next()===undefined);
    a[0]=new Pair();read();j.close();a[0].p.tone=8;out.push(v,j.next().kind);`);
  expect(h.sample()).toEqual([3, 1, 'SetOperation', '0', 3, 5, 5, 1, 'SetOperation', '0', 5, 6, 6, 6, 9, true,
    1, 'SetOperation', '0', 6, 3, 3, 8, 'closed']);
});

test('tuple and fixed value children report the outer key with detached before-images', () => {
  const h = mount(`class Holder { pair:[uint8,uint16]=[1,2]; bytes:[2].<uint8>=[4,5]; }
    const h=new Holder();const j=Changes.open(h);
    h.pair[1]=9;h.bytes[0]=7;
    for(const e of [j.next().edits[0],j.next().edits[0]])out.push(e.key,e.before.inline.fields.map(x=>x.value),e.after.inline.fields.map(x=>x.value));
    const copy=h.bytes;copy[0]=1;out.push(h.bytes[0],j.next()===undefined);`);
  expect(h.sample()).toEqual(['pair', [1, 2], [1, 9], 'bytes', [4, 5], [7, 5], 7, true]);
});

test('a reference child owns its edit and private writes stay private', () => {
  const h = mount(`class Child {n:uint8=5;#secret=1;change(){this.#secret=9}}
    class Owner {c:Child=new Child()}
    const a=new Owner();const child=a.c;const j=Changes.open(a,{paths:true});child.change();
    out.push(j.baseline.definitions.map(d=>d.fields.map(f=>f.key)),j.next()===undefined);
    child.n=6;const e=j.next().edits[0];out.push(e.owner,e.paths,e.key,e.before.value,e.after.value);`);
  expect(h.sample()).toEqual([[['c'], ['n']], true, 2, [['c']], 'n', 5, 6]);
});

test('real slots retain the admitted scalar, width, own undefined and signed zero', () => {
  const h = mount(`const a:any={n:uint64(9007199254740992)};const j=Changes.open(a);
    a.n=uint64(9007199254740993);const e=j.next().edits[0];
    out.push(String(e.before.value),String(e.after.value),Object.is(e.after.value,a.n));
    a.n=-0;a.x=undefined;const b=j.next().edits[0],x=j.next().edits[0];out.push(Object.is(b.after.value,-0),
      x.isNew,x.before.present,x.after.present,Object.hasOwn(x.after,"value"),x.after.value===undefined);`);
  expect(h.sample()).toEqual(['9007199254740992', '9007199254740993', true, true, true, false, true, true, true]);
});

test('inline array moves rebind the destination and detached copies lose their path', () => {
  const h = mount(`value class Swatch { v:uint8=1 }
    const a:[].<Swatch>=[new Swatch(),new Swatch()];a.reserve(6);a[1].v=2;
    const j=Changes.open(a,{paths:true}),old=a[0];
    a.reverse();const e=j.next().edits[0];
    old.v=9;a[0].v=3;const x=j.next().edits[0];
    const retired=a.shift();retired.v=7;a[0].v=4;
    const drop=j.next().edits[0],last=j.next().edits[0];
    out.push(e.inserted.map(v=>v.inline.fields[0].value),x.key,x.before.inline.fields[0].value,
      x.after.inline.fields[0].value,x.before.placement===e.inserted[0].placement,
      drop.removed[0].inline.fields[0].value,last.key,last.before.inline.fields[0].value,
      last.before.placement===e.inserted[1].placement,last.after.inline.fields[0].value,j.next()===undefined);
    j.close();`);
  expect(h.sample()).toEqual([[2, 1], '0', 2, 3, true, 3, '0', 1, true, 4, true]);
});

import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('distinct reference rows with equal fields redirect dependencies, same-reference stores stay quiet', () => {
  const h = mount(`const x={n:2},y={n:2},box={row:x};
    @memo const current={v:box.row.n};
    const a=current;box.row=x;out.push(a===current);box.row=y;out.push(a===current);
    const b=current;x.n=4;out.push(b===current);y.n=6;out.push(current.v);`);
  expect(h.sample()).toEqual([true, false, true, 6]);
});

test('a repeated NaN stays quiet, signed zeros and admitted numeric types stay distinct', () => {
  const h = mount(`const record:any={v:NaN};
    @memo const answer={v:record.v};
    const a=answer;record.v=NaN;out.push(a===answer);
    record.v=0;const b=answer;record.v=-0;out.push(b===answer,Object.is(answer.v,-0));
    record.v=uint8(7);const c=answer;record.v=uint8(7);out.push(c===answer);
    record.v=uint16(7);out.push(c===answer,Object.is(c.v,answer.v));
    record.v=7;out.push(Object.is(answer.v,uint16(7)));`);
  expect(h.sample()).toEqual([true, false, true, true, false, false, false]);
});

test('immutable decimals retain cohorts and do not publish a new representation on an equal parse', () => {
  const h = mount(`let price:any=decimal64.parse("1.0");const box:any={price};
    @memo const binding={v:price}; @memo const field={v:box.price};
    const a=binding,b=field;price=decimal64.parse("1.0");box.price=price;
    out.push(a===binding,b===field);
    price=decimal64.parse("1.00");box.price=price;
    out.push(a===binding,b===field,Object.is(a.v,binding.v),a.v==binding.v);
    const c=field;box.price=decimal128.parse("1.00");out.push(c===field);`);
  expect(h.sample()).toEqual([true, true, false, false, false, true, false]);
});

test('an inline copy captures a generated private slot, loading a reference preserves identity', () => {
  const h = mount(`value class Pixel {accessor x:uint8=3;}
    const a:[].<Pixel>=[new Pixel()];
    const page=view(a);
    @memo const copied=page.snapshot();
    const old=copied;out.push(old[0].x);
    a[0].x=9;out.push(old[0].x,copied[0].x);
    const own=page[0];own.x=6;out.push(a[0].x,own.x);
    a[0]=new Pixel();out.push(copied[0].x);`);
  expect(h.sample()).toEqual([3, 3, 9, 9, 6, 3]);
});

test('delivery compares the selected outcome separately from invalidation of the public input', () => {
  const h = mount(`const o={n:0};globalThis.slot=o;
    effect(()=>o.n,x=>out.push(Object.is(x,-0)?"-":Number.isNaN(x)?"nan":"+"));
    effect(()=>o.n===0,x=>out.push(x));`);
  h.drain();
  for (const x of ['-0', 'NaN', 'NaN', '0']) {
    h.command('slot.n=' + x);
    h.drain();
  }
  expect(h.sample()).toEqual(['+', true, '-', 'nan', false, '+', true]);
});

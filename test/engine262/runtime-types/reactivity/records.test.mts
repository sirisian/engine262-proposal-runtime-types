import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('presence, value, lookup path, own keys and the selected descriptor are independent', () => {
  const h = mount(`const proto={};const child=Object.create(proto);
    @memo const value={v:child.x};
    @memo const own={v:Object.hasOwn(child,"x")};
    @memo const has={v:"x" in child};
    @memo const enumerable={v:child.propertyIsEnumerable("x")};
    @memo const keys=Object.keys(child); @memo const names=Reflect.ownKeys(child);
    @memo const desc=Object.getOwnPropertyDescriptor(child,"x");
    @memo const parent={v:Object.getPrototypeOf(child)};
    function all(){return [value,own,has,enumerable,keys,names,desc,parent];}
    function log(){out.push([value.v,own.v,has.v,enumerable.v,keys.join(),names.join()]);}
    log();child.x=undefined;log();const first=all();child.x=1;
    out.push(all().map((v,i)=>v===first[i]));log();
    const second=all();Object.defineProperty(child,"x",{enumerable:false});
    out.push(all().map((v,i)=>v===second[i]));log();
    proto.x=4;log();delete child.x;log();
    const old=value;const oldParent=parent;
    Object.setPrototypeOf(child,{x:4});out.push(old===value,oldParent===parent);
    const now=value;proto.x=5;out.push(now===value);log();
    Reflect.getPrototypeOf(child).x=6;log();
    Object.setPrototypeOf(child,null);out.push(value.v,has.v);`);
  expect(h.sample()).toEqual([
    [null, false, false, false, '', ''], [null, true, true, true, 'x', 'x'],
    [false, true, true, true, true, true, false, true], [1, true, true, true, 'x', 'x'],
    [true, true, true, false, false, true, false, true], [1, true, true, false, '', 'x'],
    [1, true, true, false, '', 'x'], [4, false, true, false, '', ''], false, false, true,
    [4, false, true, false, '', ''], [6, false, true, false, '', ''], null, false,
  ]);
});

test('symbols use identity, enumeration follows key order and hidden values do not wake a spread', () => {
  const h = mount(`const a=Symbol("k"),b=Symbol("k");const row={z:0,[a]:2,y:1,[b]:3};
    Object.defineProperty(row,"secret",{value:5,writable:true});
    @memo const order=Reflect.ownKeys(row);
    @memo const keys=Object.keys(row);
    @memo const copy={...row};
    @memo const left={v:row[a]};
    const first=copy;const one=left;const saved=order;const visible=keys;
    row.secret=10;out.push(copy===first);row[b]=9;
    out.push(order===saved,keys===visible,left===one,copy[b],copy.secret);
    delete row.z;row.z=0;delete row[a];row[a]=10;row[2]="two";row[0]="zero";
    out.push(keys.join(),order[5]===b,order[6]===a,left.v);
    delete row[a];out.push(left.v,order.length);`);
  expect(h.sample()).toEqual([true, true, true, true, 9, null, '0,2,y,z', true, true, 10, null, 6]);
});

test('ordinary parent identity is independent of fields reached through a frozen owner', () => {
  const h = mount(`const node={n:1};const parent=Object.freeze({child:node});
    @memo const identity={v:parent.child}; @memo const n=parent.child.n;
    const saved=identity;out.push(n);node.n=2;out.push(n,saved===identity,Reflect.set(parent,"child",{}));`);
  expect(h.sample()).toEqual([1, 2, true, false]);
});

test('adding a hidden key or symbol leaves unrelated enumerations alone', () => {
  const h = mount(`const a={v:2};const s=Symbol();
    @memo const keys=Object.keys(a);
    @memo const names=Object.getOwnPropertyNames(a);
    @memo const symbols=Object.getOwnPropertySymbols(a);
    function read(){return [keys,names,symbols];}
    function diff(before){out.push(read().map((r,i)=>before[i]===r));}
    let prev=read();a[s]=4;diff(prev);prev=read();
    Object.defineProperty(a,"q",{value:1,configurable:true});diff(prev);prev=read();
    delete a.q;diff(prev);prev=read();delete a[s];diff(prev);`);
  expect(h.sample()).toEqual([[true, true, false], [true, false, true], [true, false, true], [true, true, false]]);
});

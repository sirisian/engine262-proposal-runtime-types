import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const early = { bodyEntered: false, diagnostic: { rule: 'rt-assignability' } };
const family = 'class Packet<T: type, U: type = string> {}';

test('a case-only method exposes its declared result on a constructed, annotated or saved receiver', () => {
  for (const selector of ['boolean', 'boolean, string']) {
    const group = `${family} class Packet<${selector}> { read(): "case" { return "case"; } }`;
    for (const [setup, call] of [
      ['', 'new Packet.<boolean, string>().read()'],
      ['const p: Packet.<boolean, string> = new Packet.<boolean>();', 'p["read"]()'],
      ['const K = Packet.<U: string, T: boolean>; const p = new K();', 'p.read()'],
    ]) {
      expect(evaluated(`${group} ${setup} const tag: "case" = ${call}; tag;`)).toBe('case');
      expect(observeScript(`${group} ${setup} const n: number = ${call};`)).toMatchObject(early);
    }
  }
});

test('a replacement refines a promised result and its sibling keeps the primary return type', () => {
  const group = `class C<T: type> { read(): string { return "primary"; } }
    class C<boolean> { read(): "case" { return "case"; } }`;
  expect(evaluated(`${group} const x: "case" = new C.<boolean>().read(); x;`)).toBe('case');
  expect(observeScript(`${group} const x: "case" = new C.<number>().read();`)).toMatchObject(early);
});

test('fields and accessors keep separate readable and writable contracts', () => {
  const group = `${family} class Packet<boolean> {
    field: string = "field"; get value(): "ok" { return "ok"; } set value(x: string | boolean) {}
  } const p = new Packet.<boolean>();`;
  expect(evaluated(`${group} p.value = true; const x: "ok" = p.value; x + p.field;`)).toBe('okfield');
  for (const use of ['const n: number = p.field;', 'const n: number = p.value;', 'p.value = 23;', 'p.field = 12;']) {
    expect(observeScript(group + use)).toMatchObject(early);
  }
});

test('captured annotations close over the selected arguments and a method binder keeps its identity', () => {
  const group = `class C<T:type,U:type=T>{} class C<[].<const E>> {
    accept(x:E):E{return x;} identity<E:type>(x:E):E{return x;}
  } const v = new C.<[].<boolean>,[].<boolean>>();`;
  expect(evaluated(`${group} const x: string = v.identity.<string>("ok"); x;`)).toBe('ok');
  expect(observeScript(`${group} v.accept(123);`)).toMatchObject(early);
  expect(observeScript(`${group} const n: number = v.accept(true);`)).toMatchObject(early);
});

test('a generic method cannot rebind a wildcard position of its class self type', () => {
  const group = `class C<A:type,B:type>{}
    class C<_,_>{identity<A:type>(x:A):C {return this;}} const v = new C.<boolean,number>();`;
  expect(evaluated(`${group} const y:C.<boolean,number> = v.identity.<string>("x"); String(y === v);`)).toBe('true');
  expect(observeScript(`${group} const y:C.<string,number> = v.identity.<string>("x");`)).toMatchObject(early);
});

test('case statics and matching partials belong to the selected constructor', () => {
  const group = `class C<T:type>{} class C<string>{static tag():string{return "s";}}
    partial class C<_>{static n():number{return 2;}} const K = C.<string>;`;
  expect(evaluated(`${group} K.tag() + String(K.n());`)).toBe('s2');
  expect(observeScript(`${group} const n:number = K.tag();`)).toMatchObject(early);
});

test('an unresolved filter supplies no static member promise from either constructor', () => {
  const group = `function yes(t:type):boolean{return true;}
    class C<T:type>{static tag():string{return "p";}}
    class C<const E> where yes(E){static tag():number{return 5;}}`;
  expect(evaluated(`${group} const n:number = C.<boolean>.tag(); String(n);`)).toBe('5');
});

test('a replacement object from the selected constructor or its base retains its actual method', () => {
  for (const group of [
    'class C<T:type>{}class C<boolean>{constructor(){return {m:()=>12};}m():string{return "s";}}',
    'class B{constructor(){return {m:()=>12};}}class C<T:type>{}class C<boolean> extends B{m():string{return "s";}}',
  ]) {
    expect(evaluated(`${group} const n:number = new C.<boolean>().m(); String(n);`)).toBe('12');
    expect(evaluated(`${group} const K = C.<boolean>; const v = new K(); const n:number = v.m(); String(n);`)).toBe('12');
  }
  expect(observeScript('class C<T:type>{}class C<boolean>{constructor(){return this;}m():string{return "s";}}const n:number = new C.<boolean>().m();'))
    .toMatchObject(early);
});

test('a saved method keeps its receiver requirement and an erased Proxy can supply its own result', () => {
  const group = 'class C<T:type>{}class C<boolean>{m():string{return "s";}}';
  expect(observeScript(`${group} const f = new C.<boolean>().m; f();`))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-this-required' } });
  expect(evaluated(`${group} let gets = 0;
    const p:any = new Proxy(new C.<boolean>(),{get(t,k){ gets++; return () => 7; }});
    const n:number = p.m(); String(n) + "," + gets;`)).toBe('7,1');
});

test('producer aliases and metered defaults give a re-exported receiver its case-specific result', async () => {
  for (const computed of [false, true]) {
    const lib = `type Result = "ok"; function Same(t:type):type{return t;}
      export class C<T:type,U:type=${computed ? 'Same(T)' : 'T'}>{}
      class C<const E>{read():Result{return "ok";}}`;
    const bridge = 'export {C as Alias} from "lib";';
    const head = 'import {Alias as C} from "bridge"; type Result = number; const K = C.<boolean,boolean>; const v = new K();';
    expect(await observeModuleGraph({ lib, bridge, main: `${head} const x:"ok" = v.read();` }))
      .toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'bridge', 'main'] });
    expect(await observeModuleGraph({ lib, bridge, main: `${head} const x:number = v.read();` }))
      .toMatchObject({ status: 'rejected', bodyEntries: computed ? ['lib', 'bridge'] : [], diagnostic: { rule: 'rt-assignability' } });
  }
});

test('a computed selector default is demanded by a static member contract', () => {
  const familyWithDefault = `function Same(t:type):type{return t;}
    class D<T:type,U:type=Same(T)>{}class D<const E>{static m():string{return "s";}}`;
  for (const [setup, call] of [['', 'D.<boolean,boolean>.m()'], ['const K=D.<boolean,boolean>;', 'K.m()']]) {
    expect(observeScript(`${familyWithDefault} ${setup} const n:number = ${call};`)).toMatchObject(early);
  }
});

test('a constructed Promise executor uses the object the selected constructor returns', () => {
  expect(evaluated(`class C<T:type>{} class C<boolean>{constructor(){return (resolve)=>resolve(3);}}
    let trace=""; new Promise(new C.<boolean>()); trace+="created"; trace;`)).toBe('created');
});

test('a captured typed integer supplies the same fixed extent as the written integer', () => {
  const source = `class C<N:uint8>{}class C<const L>{get(v:[L].<uint8>):[L].<uint8>{return v;}}
    const K=C.<2>;const receiver=new K();`;
  expect(evaluated(`${source} const x:[2].<uint8>=receiver.get(new [2].<uint8>());String(x.length);`)).toBe('2');
  expect(observeScript(`${source} const x:[3].<uint8>=receiver.get(new [2].<uint8>());`)).toMatchObject(early);
});

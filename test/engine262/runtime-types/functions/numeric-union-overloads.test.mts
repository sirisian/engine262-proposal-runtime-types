import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const kind = 'function tag(x:any):string{return String(Reflect.typeOf(x))+"/"+String(x);}';
const base = 'class A { f(x:uint8|undefined):string{return tag(x);} }';
const child = 'class B extends A { f(x?:string):string{return "child";} }';
const rows = 'function f(x:uint8|undefined):string{return tag(x);} function f(x?:string):string{return "child";}';
const early = (rule: string) => ({ bodyEntered: false, diagnostic: { rule } });

test('a contextually constructed argument reaches the inherited overload in each caller view', () => {
  const defs = kind + base + child;
  for (const view of ['A', 'B']) {
    expect(evaluated(defs + `function call(a:${view}){return a.f(1);} call(new B());`)).toBe('uint.<8>/1');
  }
  expect(evaluated(defs + 'function call(a:A){return a.f(...[1]);} call(new B());')).toBe('uint.<8>/1');
  expect(evaluated(defs + 'new B().f(...{x:1});')).toBe('uint.<8>/1');
  expect(evaluated(defs + 'new B().f();')).toBe('child');
});

test('known signatures try the source expression and evaluate only the winning argument', () => {
  const defs = kind + rows + 'const K=2;let ticks=0;function tick(){ticks++;}';
  expect(evaluated(defs + 'f(x:(tick(), K))+"/"+f(1+2)+"/"+ticks;')).toBe('uint.<8>/2/uint.<8>/3/1');
  expect(evaluated(defs + 'f("s");')).toBe('child');
  for (const value of ['-1', '256', '1.5', '1:=number', '1:=int8']) {
    expect(observeScript(defs + `f(${value});`)).toMatchObject(early('rt-call-argument'));
  }
  expect(observeScript(defs + 'let n:number=1; f(n);')).toMatchObject(early('rt-call-argument'));
  expect(observeScript('function f(x:uint8|undefined):string{return "u";} function f(x:int8|null):string{return "i";} f(1);'))
    .toMatchObject(early('rt-ambiguous-call'));
});

test('dispatch ranks the established domain and a more specific compatible overload can win', () => {
  for (const [other, expected] of [['int8', 'uint.<8>/1'], ['number', 'uint.<8>/1'], ['uint8', 'exact']]) {
    const derived = `class B extends A { f(x:${other}):string{return "exact";} }`;
    const defs = kind + base + derived;
    expect(evaluated(defs + 'function call(a:A){return a.f(1);} call(new B());')).toBe(expected);
    expect(evaluated(defs + 'const x:uint8=1; new B().f(x);')).toBe(expected);
  }
  const scalar = 'class A{f(x:uint8):string{return "base";}}class B extends A{f(x:number):string{return "number";}}';
  expect(evaluated(scalar + 'function call(a:A){return a.f(1)+"/"+a.f(+1);} call(new B());')).toBe('base/base');
  const range = 'function f(x:uint16|null):string{return "union";}function f(x:uint8):string{return "byte";}';
  expect(evaluated(range + 'f(300)+"/"+f(1);')).toBe('union/byte');
  const number = kind + 'function f(x:uint8|null):string{return "union";}function f(x:number):string{return tag(x);}';
  expect(evaluated(number + 'f(1);')).toBe('number/1');
});

test('a numeric union retains the member, its precision, and Number literal membership', () => {
  for (const [domain, value, expected] of [
    ['uint16|uint8', '1', 'uint.<8>/1'],
    ['uint8|uint16', '300', 'uint.<16>/300'],
    ['float32|undefined', '16777217.0000000001', 'float32/16777218'],
    ['uint64|9007199254740992', '9007199254740993', 'uint.<64>/9007199254740993'],
    ['uint8|number', '1', 'number/1'],
    ['uint8|1', '+1', 'number/1'],
    ['uint8|0.1', '0.1', 'number/0.1'],
    ['uint8|2', '1', 'uint.<8>/1'],
  ]) {
    const defs = `function f(x:${domain}):string{return tag(x);} function f(x:object):string{return "object";}`;
    expect(evaluated(kind + defs + `f(${value});`)).toBe(expected);
  }
});

test('a separately evaluated base-typed caller supplies the numeric member to a foreign overload', async () => {
  const observed = await observeModuleSequence({
    base: kind + 'export ' + base + 'export function call(a:A){return a.f(1);}',
    main: 'import {A as Parent,call} from "base"; class B extends Parent{f(x:string):string{return x;}}'
      + 'if(call(new B())!=="uint.<8>/1")throw new Error("wrong receiving type");',
  }, ['base', 'main']);
  expect(observed.map(({ status, bodyEntries }) => ({ status, bodyEntries }))).toEqual([
    { status: 'fulfilled', bodyEntries: ['base'] },
    { status: 'fulfilled', bodyEntries: ['main'] },
  ]);
});

test('dynamic overloads preserve a checked Number singleton per argument occurrence', () => {
  const family = 'class A { f(x: uint8 | 1): string { return "base/" + String(Reflect.typeOf(x)); } } '
    + 'class B extends A { f(x: float32): string { return "derived"; } } ';
  expect(evaluated(family + 'function run(a: A, b: any) { return a.f(1) + "/" + b.f(1) + "/" + a.f(2); } run(new B(), new B());'))
    .toBe('base/number/derived/base/uint.<8>');
  expect(evaluated(family + 'new B().f(1);')).toBe('derived');
  expect(evaluated(family + 'let reads = 0; function one(): number { reads++; return 1; } '
    + 'function run(a: A) { return a.f(x: one()) + "/" + String(reads); } run(new B());')).toBe('base/number/1');
  expect(evaluated(family + 'function run(a: A) { return a.f(...[1]) + "/" + a.f(...{ x: 1 }); } run(new B());'))
    .toBe('base/number/base/number');
  expect(evaluated(family + 'function run(a: A) { const xs: any = [1]; xs[Symbol.iterator] = function* () { yield (2 := float32); }; '
    + 'return a.f(...xs); } run(new B());')).toBe('derived');
});

test('an erased or spread Number can enter a numeric union at its evaluated value', () => {
  const defs = kind + base + 'class B extends A{f(x:object):string{return "object";}} const b:any=new B(); ';
  expect(evaluated(defs + 'let n:number=1;const xs=[n];b.f(n)+"/"+b.f(...xs);')).toBe('uint.<8>/1/uint.<8>/1');
  expect(evaluated(defs + 'let reads=0;const src={get x(){reads++;return 256;}};b.f(...src,...{x:4})+"/"+String(reads);')).toBe('uint.<8>/4/1');
  expect(observeScript(defs + 'b.f(256);')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  const wide = kind + 'class A{f(x:uint64|undefined):string{return tag(x);}}class B extends A{f(x:object):string{return "object";}}';
  expect(evaluated(wide + 'function run(a:A){return a.f(9007199254740993);}const b:any=new B();run(new B())+"/"+b.f(...[9007199254740993]);'))
    .toBe('uint.<64>/9007199254740993/uint.<64>/9007199254740992');
  expect(evaluated('let hits=0;class C{constructor(x:number){hits++;}}function f(x:C|uint8):string{return "chosen";}'
    + 'function f(x:boolean):string{return "boolean";}const erased:any=f;let tag=erased(1);try{erased(256);}catch(e){tag+="/"+e.name;}tag+"/"+String(hits);'))
    .toBe('chosen/TypeError/0');
});

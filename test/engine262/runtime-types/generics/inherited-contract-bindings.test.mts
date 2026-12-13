import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript, settledAfterJobs } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const base = 'abstract class P { abstract m(x:uint8):string where x>100; }';
const child = 'class C extends P { m(y:uint8):string { entries++; return "body"; } }';

test('concrete constants and erased arguments enforce the same renamed precondition', () => {
  const captured = 'let entries=0;' + base + child + 'const Saved=C;';
  for (const prefix of ['', 'x:', 'y:']) {
    expect(observeScript(captured + `function never(){new Saved().m(${prefix}20);}`))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-where-unsatisfied', phase: 'pre-evaluation' } });
    expect(evaluated(captured + `function never(){new Saved().m(${prefix}201);} "ok";`)).toBe('ok');
  }
  const source = 'let entries=0;' + base + child + 'function call(n:any){try{return new C().m(n);}catch(e){return e.name;}}';
  expect(evaluated(source + 'String(call(20))+"/"+String(call(201))+"/"+String(entries);')).toBe('TypeError/body/1');
});

test('the receiver view places named parameters and the original predicate reads the resulting positions', () => {
  const source = 'interface I{m(x:uint8,y:uint8):string where x<y;}'
    + 'class C implements I{m(y:uint8,x:uint8):string{return String(y)+"/"+String(x);}}'
    + 'function call(p:I,a:any,b:any){return p.m(y:b,x:a);}';
  expect(evaluated(source + 'call(new C(),1,2);')).toBe('1/2');
  expect(evaluated(source + 'let out;try{out=call(new C(),2,1);}catch(e){out=e.name;}out;')).toBe('TypeError');
});

test('distinct inherited declarations supply alternatives at entry and cumulative result guarantees', () => {
  const source = 'interface L{m(x:uint8):uint8 where x<10 where return>x;}'
    + 'interface H{m(z:uint8):uint8 where z>90 where return<200;}'
    + 'let n:uint8=5;class C implements L,H{m(y:uint8):uint8{return n;}}'
    + 'function call(a:any){try{return new C().m(a);}catch(e){return e.name;}}';
  expect(evaluated(source + 'let a=call(3);n=101;let b=call(100);n=201;String(a)+"/"+String(b)+"/"+call(50)+"/"+call(3);'))
    .toBe('5/101/TypeError/TypeError');
});

test('a renamed method generic is bound at specialization and a stored value predicate waits for invocation', () => {
  const source = 'interface I{m<N:uint8>(x:uint8):string where N>10 where x>N;}'
    + 'class C implements I{m<M:uint8>(y:uint8):string{return "body";}}const c:any=new C();';
  expect(observeScript(source.replace('c:any', 'c') + 'function unused(){c.m.<1>;}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-where-unsatisfied' } });
  expect(evaluated(source + 'let r;try{r=typeof(c.m.<1>);}catch(e){r=e.name;}r;')).toBe('TypeError');
  expect(evaluated(source + 'const f=c.m.<20>;const a:any=21;f.call(c,a);')).toBe('body');
  expect(evaluated(source + 'const f=c.m.<20>;const a:any=19;let r;try{r=f.call(c,a);}catch(e){r=e.name;}r;')).toBe('TypeError');
});

test('a variadic body supplies the separate fixed inputs of its inherited clause', () => {
  const source = 'interface I{m(x:uint8,y:uint8):string where x<y;}class C implements I{m(...zs:[].<uint8>):string{return "body";}}const c:any=new C();';
  expect(evaluated(source + 'c.m(2,3);')).toBe('body');
  expect(evaluated(source + 'let r;try{r=c.m(3,2);}catch(e){r=e.name;}r;')).toBe('TypeError');
});

test('a repeated predicate distinguishes formal positions, literal contents and member names', () => {
  const positions = 'interface I{m(x:uint8,y:uint8):string where x<y;} class C implements I{m(y:uint8,x:uint8):string where ';
  expect(evaluated(positions + 'y<x{return "body";}} "ok";')).toBe('ok');
  expect(observeScript(positions + 'x<y{return "body";}}')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-implements-contract' } });
  const literal = 'interface I{m(x:string):string where x==="a b";} class C implements I{m(y:string):string where ';
  expect(observeScript(literal + 'y==="ab"{return y;}}')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-implements-contract' } });
});

test('inherited result clauses read the completing invocation after a yield or await', () => {
  const generator = 'class P{*m(x:uint8):Generator.<uint8,uint8,void> where return>x{yield x;return x+1;}}'
    + 'class C extends P{*m(y:uint8):Generator.<uint8,uint8,void>{yield y;return y;}}const v:any=20;const it=new C().m(v);it.next();';
  expect(evaluated(generator + 'let r;try{r=it.next().value;}catch(e){r=e.name;}r;')).toBe('TypeError');
  const asyncMethod = 'class P{async m(x:uint8):Promise.<uint8> where return>x{return x+1;}}'
    + 'class C extends P{async m(y:uint8):Promise.<uint8>{return y;}}const v:any=20;';
  expect(settledAfterJobs(asyncMethod + 'new C().m(v).then(()=>{globalThis.settled="ok";},e=>{globalThis.settled=e.name;});')).toBe('TypeError');
});

test('a consumer checks its constant in the declaring module and an erased call keeps that scope', async () => {
  const sources = { limits: 'export const limit:uint8=100;', contract: 'import {limit} from "limits";export interface I{m(x:uint8):string where x>limit;}',
    impl: 'import {I} from "contract";const limit:uint8=0;export class C implements I{m(y:uint8):string{return "body";}}' };
  const prefix = 'import {C} from "impl"; const limit:uint8=250;';
  expect(await observeModuleGraph({ ...sources, main: prefix + 'function unused(){new C().m(20);}' }))
    .toMatchObject({ status: 'rejected', bodyEntries: ['limits', 'contract', 'impl'], diagnostic: { rule: 'rt-where-unsatisfied' } });
  expect(await observeModuleGraph({ ...sources, main: prefix + 'const a:any=201;if(new C().m(a)!=="body") throw Error();' }))
    .toMatchObject({ status: 'fulfilled' });
});

test('a borrowed method keeps the declaring factory activation with a different receiver', () => {
  const source = 'function create(limit:uint8){interface I{m(x:uint8):string where x>limit;}'
    + 'class C implements I{m(y:uint8):string{return "body";}}return new C();}'
    + 'const a:any=create(10),b:any=create(50),v:any=20;';
  expect(evaluated(source + 'a.m.call(b,v);')).toBe('body');
  expect(evaluated(source + 'let r;try{r=b.m.call(a,v);}catch(e){r=e.name;}r;')).toBe('TypeError');
});

test('an uncalled body can read a replacement global before its first invocation', () => {
  for (const prefix of ['', 'x:', 'y:']) {
    expect(evaluated('let entries=0;' + base + child + `function never(){new C().m(${prefix}20);} "ok";`)).toBe('ok');
  }
  expect(evaluatedSequence(['let entries=0;' + base + child + 'function later(){return new C().m(20);} "ready";',
    'C=class{m(z){return "other";}}; later()+"/"+String(entries);'])).toBe('other/0');
});

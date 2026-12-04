import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const base = 'class B{m(next:boolean):boolean{return next;}}function choose(){return B;}';
const own = 'm(local:uint8):number{return 7;}';
const open = base + 'class D extends choose(){' + own + '}';
const closed = base + 'class D extends B{' + own + '}';
const statics = open.replaceAll('{m(', '{static m(');
const early = (rule: string) => ({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
const runtime = { bodyEntered: true, errorClass: 'TypeError' };

test.each(['new D().m', 'new D()["m"]', 'new D()?.m', 'new D().m?.'])('the actual group admits an inherited label through %s', (method) => {
  expect(evaluated(open + 'const v:boolean=' + method + '(next:true);String(v);')).toBe('true');
});

test('withdrawing the group proof defers only dependent errors', () => {
  expect(observeScript(open + 'new D().m(missing:true);')).toMatchObject(runtime);
  expect(observeScript(closed + 'new D().m(missing:true);')).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(observeScript(open + 'const v:string=new D().m(next:true);')).toMatchObject(runtime);
  expect(observeScript(open + 'function take(x:boolean){return x;}new D().m(next:take("wrong"));'))
    .toMatchObject(early('rt-assignability'));
});

test.each([['', 'new D()'], ['static ', 'D']])('a local match does not establish the winning result on %s methods', (modifier, receiver) => {
  const program = 'class Animal{}class Dog extends Animal{}class B{' + modifier + 'm(x:Dog):string{return "base";}}'
    + 'function choose(){return B;}class D extends choose(){' + modifier + 'm(x:Animal):number{return 7;}}';
  expect(evaluated(program + 'const v:string=' + receiver + '.m(new Dog());v;')).toBe('base');
  expect(evaluated(program + 'const v:number=' + receiver + '.m(new Dog());String(v);')).toBe('7');
});

test('a superclass constructor can install data or a receiver-free function on the instance', () => {
  const program = (value: string) => 'class B{constructor(){Object.defineProperty(this,"m",{value:' + value + '});}}'
    + 'function choose(){return B;}class D extends choose(){' + own + '}';
  expect(evaluated(program('function(){return "field";}') + 'const {m}=new D();const s:string=m();s;')).toBe('field');
  expect(evaluated(program('"data"') + 'const s:string=new D().m;s;')).toBe('data');
  expect(observeScript(program('"data"') + 'new D().m(1);')).toMatchObject(runtime);
});

test('a static or resolved super method keeps its receiver obligation', () => {
  expect(observeScript(statics + 'const f=D.m;f(true);')).toMatchObject(early('rt-this-required'));
  expect(observeScript(statics + 'const {m}=D;m(true);')).toMatchObject(early('rt-this-required'));
  expect(observeScript(open + 'class C extends D{read(){const f=super.m;return f(true);}}')).toMatchObject(early('rt-this-required'));
  expect(evaluated(open + 'class C extends D{read(){return super.m(next:true);}}String(new C().read());')).toBe('true');
  expect(evaluated(statics + 'const f=D.m;String(f.call(D,true));')).toBe('true');
});

test('an explicit callable view checks its receiver independently of its ordinary arguments', () => {
  const saved = statics + 'const f:(this:any,next:boolean)=>boolean=D.m;';
  expect(evaluated(saved + 'String(f.call(D,true));')).toBe('true');
  expect(observeScript(saved + 'f(true);')).toMatchObject(early('rt-this-required'));
  expect(observeScript(statics + 'const f:(this:any,word:string)=>string=D.m;')).toMatchObject(runtime);
  expect(observeScript(statics + 'const f:(next:boolean)=>boolean=D.m;')).toMatchObject(early('rt-assignability'));
});

test('an established override, method body and protected access still have contracts', () => {
  expect(observeScript(open + 'class Leaf extends D{m(local:uint8):string{return "bad";}}')).toMatchObject(early('rt-inherited-contract'));
  expect(observeScript(base + 'class D extends choose(){m(x:uint8):number{return "bad";}}')).toMatchObject(early('rt-assignability'));
  expect(observeScript(base + 'class D extends choose(){protected m(x:uint8){return 7;}}new D().m(1);'))
    .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
});

test('a replaced global constructor cannot establish intrinsic heritage', () => {
  expect(evaluated(base + 'Map=B;class D extends Map{' + own + '}String(new D().m(next:true));')).toBe('true');
  expect(observeScript('class D extends Array{' + own + '}new D().m(missing:true);')).toMatchObject(early('rt-named-argument'));
});

test('a static field closes the inherited lookup for its name', () => {
  expect(observeScript('class B{}function base(){return B;}class M extends base(){static m=1;}'
    + 'class D extends M{static m(x:uint8):number{return 7;}}D.m(missing:true);')).toMatchObject(early('rt-named-argument'));
});

test('a dynamically selected specialization retains the actual superclass for each subclass', () => {
  const program = 'class P<N:uint8>{m(text:string){return text;}}class O<N:uint8>{m(next:boolean){return "other";}}let Current=P;'
    + 'class P<9>{static{Current=O;}m(text:string){return text;}}class One extends Current.<9>{' + own + '}class Two extends Current.<9>{' + own + '}';
  expect(evaluated(program + 'new One().m(text:"first")+"/"+new Two().m(next:true);')).toBe('first/other');
});

test('dispatch does not repeat the receiver or arguments and does not enter a body on failure', () => {
  const setup = 'let got=0,arg=0,entered=0;class B{m(next:boolean):boolean{entered++;return next;}}function choose(){return B;}'
    + 'class D extends choose(){' + own + '}const d=new D(),box={get v(){got++;return d;}};function mark(){arg++;return true;}';
  expect(evaluated(setup + 'box.v.m(next:mark());try{box.v.m(missing:mark());}catch(e){}[got,arg,entered].join("/");')).toBe('2/2/1');
});

test('a re-export carries open lookup and preserves the runtime failure phase', async () => {
  const deps = { dep: base + 'export class D extends choose(){' + own + '}', relay: 'export {D} from "dep";' };
  const start = 'import {D} from "relay";class Leaf extends D{m(word:string):number{return 4;}}';
  expect(await observeModuleGraph({ ...deps, main: start + 'const v:boolean=new Leaf().m(next:true);if(v!==true)throw "wrong";' }))
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'relay', 'main'] });
  expect(await observeModuleGraph({ ...deps, main: start + 'new Leaf().m(missing:1);' }))
    .toMatchObject({ status: 'rejected', bodyEntries: ['dep', 'relay', 'main'], errorClass: 'TypeError' });
});

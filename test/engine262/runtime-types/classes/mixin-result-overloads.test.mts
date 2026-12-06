import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const text = 'interface Text{f(x:string):string;}';
const base = 'class B{f(x:string):string{return "B";}}';
const mixin = 'function M(Base){return class extends Base{};}';
const local = 'f(x:uint8):string{return "E";}';
const start = text + base + mixin;
const inspect = 'function read(fn){try{return String(fn());}catch(e){if(!(e instanceof TypeError))throw e;return "T";}}';
const early = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-implements-contract' } };
const runtime = { bodyEntered: true, errorClass: 'TypeError' };

test('a mixin call, an erased call and a checked interface use the actual method family', () => {
  expect(evaluated(start + 'class E extends M(B) implements Text{' + local + '}const e=new E(),a:any=e,i:Text=e;'
    + '[e.f("s"),a.f("s"),i.f("s"),e.f(1)].join("/");')).toBe('B/B/B/E');
  expect(evaluated(start + 'function checked(P){return class extends P implements Text{};}const C=checked(B);'
    + 'const i:Text=new C();i.f("s");')).toBe('B');
});

test('an interface-only method view leaves the actual class overload set open', () => {
  const setup = text + mixin + 'class B{f(x:string):string{return "s";}f(x:boolean):boolean{return x;}}'
    + 'class E extends M(B) implements Text{}class Leaf extends E{}';
  expect(evaluated(setup + 'const e=new E(),a:any=e;[e.f(true),a.f(true),new Leaf().f(true)].join("/");')).toBe('true/true/true');
  expect(observeScript(setup + 'const i:Text=new E();i.f(true);')).toMatchObject({
    bodyEntered: false, diagnostic: { rule: 'rt-assignability' },
  });
});

test('checking does not execute a factory, witness call, getter or constructor', () => {
  expect(evaluated(start + 'function never(){class E extends M(B) implements Text{' + local + '}}"idle";')).toBe('idle');
  expect(evaluated(text + inspect + 'let trace="";class Empty{get f():number{trace+="g";return 1;}}'
    + 'function choose(){trace+="m";return Empty;}const result=read(()=>{class E extends choose() implements Text{'
    + 'static{trace+="s";}constructor(){super();trace+="c";}}return 1;});result+"/"+trace;')).toBe('T/ms');
  expect(observeScript(text + mixin + 'class B{constructor(){Object.defineProperty(this,"f",{value:x=>"own"});}}'
    + 'class E extends M(B) implements Text{}')).toMatchObject(runtime);
});

test('closed heritage and a definite own field retain early errors', () => {
  for (const declaration of ['class E implements Text{}', 'class E extends Array implements Text{}',
    'class E extends M(B) implements Text{f:uint8=1;}']) {
    expect(observeScript(start + declaration)).toMatchObject(early);
  }
  expect(observeScript(start + 'class E extends B implements Text{f:uint8=1;}')).toMatchObject({
    bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' },
  });
  expect(observeScript(start + 'class Empty{}class E extends M(Empty) implements Text{' + local + '}')).toMatchObject(runtime);
  expect(observeScript(start + 'class E extends M(B){f(x:uint8):string{return false;}}')).toMatchObject({
    bodyEntered: false, diagnostic: { rule: 'rt-assignability' },
  });
});

test('an interface cannot publish a protected-only inherited name as public', () => {
  const protectedBase = text + mixin + 'class Hidden{protected f(x:string):string{return x;}}';
  expect(observeScript(protectedBase + 'class E extends Hidden implements Text{}')).toMatchObject(early);
  expect(observeScript(protectedBase + 'class E extends M(Hidden) implements Text{}')).toMatchObject(runtime);
  expect(evaluated(protectedBase + 'class E extends M(Hidden){}const e:any=new E();e.f("s");')).toBe('s');
  expect(observeScript(text + mixin + 'function key(){return "f";}class Hidden{protected [key()](x:string):string{return x;}}'
    + 'class E extends M(Hidden) implements Text{}')).toMatchObject(runtime);
});

test('one factory activation or failed specialization cannot answer for another', () => {
  expect(evaluated(start + inspect + 'class Empty{}function make(P){return class extends M(P) implements Text{' + local + '};}'
    + 'const A=make(B),failure=read(()=>make(Empty)),C=make(B);const i:Text=new A();'
    + '[i.f("s"),failure,A===C].join("/");')).toBe('B/T/false');
  expect(evaluated(start + inspect + 'class Empty{}class E<T:type> extends M(Empty) implements Text{' + local + '}'
    + 'class Valid<T:type> extends M(B) implements Text{' + local + '}const failure=read(()=>E.<uint8>);'
    + 'const i:Text=new Valid.<uint8>();failure+"/"+i.f("s");')).toBe('T/B');
});

const promise = 'interface I{f(z:number):number where return>z;}';
const numeric = 'class N{f(x:number):number{return 3;}}';
const word = 'f(x:string):string{return x;}';

test('a result promise follows the claiming receiver, including a saved method and a descendant override', () => {
  expect(evaluated(inspect + promise + numeric + mixin + 'class E extends M(N) implements I{' + word + '}'
    + 'class S extends N{}class Leaf extends E{f(x:number):number{return 2;}}const f=N.prototype.f;'
    + '[...([new N(),new E(),new S(),{}].map(o=>read(()=>f.call(o,4)))),read(()=>new Leaf().f(4)),new E().f("x")].join("/");'))
    .toBe('3/T/3/3/T/x');
});

test('interface entry conditions use the supplying method and the bound interface arguments', () => {
  expect(evaluated(inspect + mixin + 'interface I<N:uint8>{f(x:uint8):uint8 where x<N;}'
    + 'class B{f(x:uint8):uint8 where x<5{return x;}}function make<N:uint8>(){return class extends M(B) implements I.<N>{};}'
    + 'const A=make.<3>();[read(()=>new A().f(4)),read(()=>make.<8>())].join("/");')).toBe('4/T');
  expect(evaluated(inspect + numeric + mixin + 'interface I{f(z:number):number where z>0;}class E extends M(N) implements I{}'
    + 'const f=N.prototype.f;[read(()=>f.call(new E(),-1)),read(()=>f.call(new N(),-1))].join("/");')).toBe('T/3');
});

test('an unrestricted interface supplies another entry alternative on its own receiver', () => {
  expect(evaluated(inspect + mixin + 'interface I{f(x:number):number;}class R{f(x:number):number where x>0{return x;}}'
    + 'class B extends R{f(x:number):number{return 3;}}class E extends M(B) implements I{}const f=B.prototype.f;'
    + '[read(()=>f.call(new E(),-1)),read(()=>f.call(new B(),-1))].join("/");')).toBe('3/T');
});

test('computed keys and registered partials contribute their actual declaring bodies', () => {
  for (const declaration of ['function make(k){return class{[k](x:number):number{return 3;}};}const B=make("f");',
    'class B{}partial class B{f(x:number):number{return 3;}}']) {
    expect(evaluated(inspect + promise + mixin + declaration + 'class E extends M(B) implements I{' + word + '}'
      + 'read(()=>new E().f(4));')).toBe('T');
  }
});

test('relinking the constructor does not invent a superclass instance declaration', () => {
  expect(evaluated(inspect + start + 'class Empty{}const fake=read(()=>{class E extends M(Empty) implements Text{'
    + 'static{Object.setPrototypeOf(this,B);}}return 1;});fake;')).toBe('T');
});

test('re-exported mixins verify each returned class at its normal module evaluation', async () => {
  const sources = {
    factory: 'export ' + text + 'export ' + mixin,
    relay: 'export {Text,M} from "factory";',
    bad: 'import {M,Text} from "relay";class Empty{}export class E extends M(Empty) implements Text{' + local + '}',
    good: 'import {M,Text} from "relay";' + base + 'export class E extends M(B) implements Text{' + local + '}'
      + 'const i:Text=new E();if(i.f("s")!=="B")throw "wrong";',
  };
  const [bad, good] = await observeModuleSequence(sources, ['bad', 'good']);
  expect(bad).toMatchObject({ status: 'rejected', errorClass: 'TypeError', bodyEntries: ['factory', 'relay', 'bad'] });
  expect(good).toMatchObject({ status: 'fulfilled', bodyEntries: ['good'] });
});

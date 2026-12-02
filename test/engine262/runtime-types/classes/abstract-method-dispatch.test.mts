import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const root = 'abstract class Root { m(a: boolean, b: boolean): string { return "root"; } } ';
const api = 'abstract class Api extends Root { m(first: uint8, second: uint8): string; } ';
const impl = `class Impl extends Api {
  m(local: uint8): string { return this.tag()+"/"+local+"/"+arguments.length+"/"+arguments[1]; }
  tag() { return "impl"; }
} `;
const pair = 'function pair(v: Api) { return v.m(3, 9); } ';
const classes = root + api + impl;

test('a checked abstract call forwards both values to the shorter body with the original receiver', () => {
  const call = 'class Child extends Impl { tag(){return "child";} } pair(new Child());';
  expect(evaluated(classes + pair + call)).toBe('child/3/2/9');
  expect(evaluated(api.replace(' extends Root', '') + impl + pair + call)).toBe('child/3/2/9');
  expect(evaluated(classes + 'String(Object.hasOwn(Api.prototype, "m"))+"/"+new Impl().m.length;')).toBe('false/1');
});

test('abstract names bind once in source order even when the concrete parameter has another name', () => {
  const source = `let events="";
    const first=():uint8=>{events+="F";return 3;}, second=():uint8=>{events+="S";return 9;};
    function named(v:Api){return v.m(second:second(),first:first());}
    named(new Impl())+"/"+events;`;
  expect(evaluated(classes + source)).toBe('impl/3/2/9/SF');
  expect(evaluated(api.replace(' extends Root', '') + impl + source)).toBe('impl/3/2/9/SF');
  expect(evaluated(classes + source.replace('events+="S";return 9;', 'events+="S";throw Error("stop");')
    .replace('named(new Impl())+"/"+events;', 'try{named(new Impl());}catch(e){events+="/"+e.message;}events;'))).toBe('S/stop');
});

test('normal full-argument dispatch wins before a compatible shorter implementation', () => {
  expect(evaluated(classes + pair + 'class Full extends Impl { m(x:uint8,y:uint8):string{return "full";} } pair(new Full());')).toBe('full');
  expect(evaluated(classes + pair + 'class Broad extends Impl { m(x:uint8,y:any):string{return "broad";} } pair(new Broad());')).toBe('broad');
  expect(evaluated(classes + 'function flags(v:Api){return v.m(true,false);} flags(new Impl());')).toBe('root');
  const competing = 'abstract class M{m(x:uint8,y:uint8):any;} class D extends M{m(x:uint8):number{return 7;} '
    + 'm(x:uint8,y:any):string{return "s";} m(x:any,y:uint8):boolean{return true;}} function g(v:M){return v.m(1,2);} g(new D());';
  expect(observeScript(competing)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError',
    completion: { Value: { HostDefinedMessageString: expect.stringContaining('ambiguous') } } });
});

test('a default on the selected body runs at parameter entry and the surplus remains observable', () => {
  expect(evaluated('abstract class R{m(s:string):string{return s;}} abstract class M extends R{m(x:uint8|undefined,y:string):string;} '
    + 'class D extends M{m(x:uint8|undefined=7):string{return String(x)+"/"+arguments.length+"/"+arguments[1];}} '
    + 'function use(v:M){return v.m(undefined,"tail");} use(new D());')).toBe('7/2/tail');
});

test('actual values, the property key and the declaring hierarchy must satisfy the checked call', () => {
  const dynamic = 'function g(v:Api,tail:any){return v.m(3,tail);} ';
  expect(evaluated(classes + dynamic + 'g(new Impl(),9:=uint8);')).toBe('impl/3/2/9');
  for (const suffix of [
    dynamic + 'g(new Impl(),"bad");',
    'function g(v:any){return v.m(3:=uint8,9:=uint8);} g(new Impl());',
    'Reflect.apply(new Impl().m,new Impl(),[3:=uint8,9:=uint8]);',
    'abstract class Twin extends Root{m(first:uint8,second:uint8):string;} class Other extends Twin{m(x:uint8):string{return "other";}} '
      + 'Object.defineProperty(Impl.prototype,"m",{value:Other.prototype.m});' + pair + 'pair(new Impl());',
  ]) {
    expect(observeScript(classes + suffix)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  }
  expect(observeScript(classes + 'function bad(v:Api){return v.m(3,"bad");} bad(new Impl());'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-call-argument' } });
  expect(evaluated(classes + 'let reads=0;const original=Impl.prototype.m; '
    + 'Object.defineProperty(Impl.prototype,"m",{get(){++reads;return original;}});' + pair + 'pair(new Impl())+"/"+reads;')).toBe('impl/3/2/9/1');
});

test('super lookup can reach a shorter implementation only when it starts on the implementing side', () => {
  expect(evaluated(classes + 'class Child extends Impl{go(){return super.m(second:9,first:3);}} new Child().go();')).toBe('impl/3/2/9');
  expect(observeScript(root + api + 'class Child extends Api{m(x:uint8):string{return "child";}go(){return super.m(3,9);}} new Child().go();'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('competing implementations use the concrete prefix and the declared return context', () => {
  expect(evaluated('class Animal{} class Dog extends Animal{} abstract class M{m(x:Dog,y:uint8):string;} '
    + 'class D extends M{m(x:Animal):string{return "animal";} m(x:Dog):string{return "dog/"+arguments.length+"/"+arguments[1];}} '
    + 'function g(x:M){return x.m(new Dog(),2);} g(new D());')).toBe('dog/2/2');
  const returns = 'abstract class M{m(x:uint8,y:uint8):any;} class D extends M{m(x:uint8):string{return "s";} m():boolean{return true;}} ';
  expect(evaluated(returns + 'function g(v:M):string{return v.m(1,2);} g(new D());')).toBe('s');
  const ambiguous = observeScript(returns + 'function g(v:M){return v.m(1,2);} g(new D());');
  expect(ambiguous).toMatchObject({ bodyEntered: true, errorClass: 'TypeError', completion: { Value: { HostDefinedMessageString: expect.stringContaining('ambiguous') } } });
});

test('computed Symbol members with the same description have independent obligations', () => {
  const source = 'const k=Symbol("m"),l=Symbol("m"); abstract class R{[k](x:boolean,y:boolean):string{return "rk";}[l](x:boolean,y:boolean):string{return "rl";}} '
    + 'abstract class M extends R{[k](x:uint8,y:uint8):string;[l](x:uint8,y:uint8):string;} '
    + 'class D extends M{[k](x:uint8):string{return "left";}[l](x:uint8):string{return "right";}} '
    + 'function run(v:M){return v[k](1,2)+"/"+v[l](1,2);} run(new D());';
  expect(evaluated(source)).toBe('left/right');
});

test('an earlier module can call a shorter body introduced through a re-export', async () => {
  const results = await observeModuleSequence({
    base: root + 'export ' + api + 'export function named(v:Api){return v.m(second:9,first:3);}',
    alias: 'export {Api as Parent,named} from "base";',
    main: 'import {Parent,named} from "alias";' + impl.replace('extends Api', 'extends Parent')
      + 'if(named(new Impl())!=="impl/3/2/9")throw Error("incorrect arguments");',
  }, ['base', 'main']);
  expect(results.map(({ status, bodyEntries }) => [status, bodyEntries])).toEqual([['fulfilled', ['base']], ['fulfilled', ['alias', 'main']]]);
});

const observeArguments = 'return arguments.length+"/"+String(arguments[0])+"/"+String(arguments[1])+"/"+Object.hasOwn(arguments,"1");';
const optional = root + 'abstract class Api extends Root{m(first:uint8,tail?:uint8):string;} ';
const shorter = 'class Impl extends Api{m(local:uint8):string{' + observeArguments + '}} ';

test('extracting the method retains its ordinary receiver boundary and rest declarations keep their separate rules', () => {
  expect(observeScript(classes + 'function f(v:Api){const m=v.m;return m(3,9);}f(new Impl());'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(observeScript(root + 'abstract class Api extends Root{m(first:uint8,...tail:[].<uint8>):string;}' + shorter))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
});

test('the shorter body retains both public call shapes across a concrete receiver and its descendants', () => {
  expect(evaluated(optional + shorter + 'class Child extends Impl{} const v=new Child(); '
    + 'v.m(local:3)+"|"+v.m(first:3)+"|"+v.m(tail:9,first:3)+"|"+v.m(3,undefined);'))
    .toBe('1/3/undefined/false|1/3/undefined/false|2/3/9/true|2/3/undefined/true');
  expect(observeScript('class A{m(first:uint8,tail?:uint8):string{return "a";}}class D extends A{m(x:uint8):string{return "d";}}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
});

test('omission takes the selected abstract default and explicit undefined reaches the concrete initializer', () => {
  const apiDefault = optional.replace('tail?:uint8', 'tail:uint8=9');
  const full = 'class Impl extends Api{m(local:uint8,own:uint8=7):string{return arguments.length+"/"+String(arguments[1])+"/"+own;}}';
  expect(evaluated(apiDefault + full + 'function f(v:Api){return v.m(3)+"|"+v.m(first:3)+"|"+v.m(3,undefined);}'
    + 'const v=new Impl(); f(v)+"|"+v.m(local:3)+"|"+v.m(first:3);'))
    .toBe('2/9/9|2/9/9|2/undefined/7|1/undefined/7|2/9/9');
  expect(evaluated(apiDefault + full + 'class E extends Impl{m(a:uint8,b:uint8=5):string{return arguments.length+"/"+b;}}'
    + 'function f(v:Impl){return v.m(local:3);}f(new E());')).toBe('1/5');
});

test('an abstract default belongs to its evaluated class even when the receiver is a proxy', () => {
  const closures = 'function make(n:uint8){const k=n;abstract class A{m(x:uint8,y:uint8=k):string;}'
    + 'class D extends A{m(x:uint8,y:uint8=7):string{return String(y);}}'
    + 'return ()=>{function f(v:A){return v.m(1);}return f(new Proxy(new D(),{}));};}'
    + 'const a=make(9),b=make(11);a()+"/"+b()+"/"+a();';
  expect(evaluated(closures)).toBe('9/11/9');
});

test('deferred contributions run once in source order and invalid surplus values never enter a shorter body', () => {
  for (const defs of [optional, optional.replace(' extends Root', '')]) {
    const source = defs + shorter.replace('return arguments.length', '++entries;return arguments.length')
      + 'let entries=0,log="";function first():any{log+="F";return 3:=uint8;}function tail(x:any):any{log+="T";return x;}'
      + 'function run(v:Api,x:any){return v.m(tail:tail(x),first:first());}const v=new Impl();let seen="";'
      + 'for(const x of [9:=uint8,"bad",300,3.5]){try{seen+=run(v,x)+"|";}catch(e){seen+=e.name+"|";}}seen+entries+"/"+log;';
    expect(evaluated(source)).toBe('2/3/9/true|TypeError|TypeError|TypeError|1/TFTFTFTF');
  }
});

test('generic abstract classes bind optional arguments and evaluate value-parameter defaults at specialization', () => {
  expect(evaluated('abstract class A<T:type>{m(x:T,y?:T):string;}class D extends A.<uint8>{m(x:uint8):string{return arguments.length+"/"+arguments[1];}}'
    + 'function f(v:A.<uint8>,t:any){return v.m(y:t,x:3);}f(new D(),9:=uint8);')).toBe('2/9');
  expect(evaluated('abstract class A<N:uint8>{m(x:uint8,y:uint8=N):string;}class D extends A.<9>{m(local:uint8):string{return arguments.length+"/"+arguments[1];}}'
    + 'new D().m(x:3);')).toBe('2/9');
});

test('deferred abstract overloads retain every declaration and report genuine ties before body entry', () => {
  expect(evaluated('abstract class A{m(x:uint8):string;m(x:string):boolean;}class D extends A{'
    + 'm(x:uint8):string{return "byte";}m(x:string):boolean{return true;}}'
    + 'function f(v:A,x:any){return v.m(x);}const v=new D();String(f(v,"text"))+"/"+f(v,1:=uint8);')).toBe('true/byte');
  expect(evaluated('let entries=0;abstract class A{m(x:uint8,y?:string):string;m(x:uint8,y?:boolean):string;}'
    + 'class D extends A{m(x:uint8):string{++entries;return "body";}}function f(v:A,x:any){return v.m(x);}'
    + 'let result;try{result=f(new D(),1:=uint8);}catch(e){result=e.name;}result+"/"+entries;')).toBe('TypeError/0');
});

test('fresh numeric source keeps its exact value through deferred selection and an erased Number keeps its own value', () => {
  const defs = root + 'abstract class Api extends Root{m(first:uint64,tail:uint8):string;}class D extends Api{m(x:uint64):string{return String(x);}} ';
  expect(evaluated(defs + 'function run(v:Api,t:any,n:any){return v.m(tail:t,first:9007199254740993)+"/"+v.m(2**64-1,t)+"/"+v.m(n,t);}'
    + 'run(new D(),2:=uint8,9007199254740993);')).toBe('9007199254740993/18446744073709551615/9007199254740992');
  expect(evaluated(defs + 'function run(v:Api,t:any){return v.m(...{tail:t,first:9007199254740993})+"/"+v.m(...[9007199254740993,t]);}run(new D(),2:=uint8);'))
    .toBe('9007199254740993/9007199254740993');
  expect(evaluated(defs.replaceAll('uint64', 'uint64|null') + 'function run(v:Api,t:any){return v.m(9007199254740993,t);}run(new D(),2:=uint8);'))
    .toBe('9007199254740993');
});

test('a separately evaluated client binds deferred abstract names and declaration defaults through a re-export', async () => {
  const results = await observeModuleSequence({
    base: root + 'const level:uint8=9;export abstract class Api extends Root{m(first:uint8,tail:uint8=level):string;}'
      + 'export function run(v:Api,x:any,y:any){return v.m(tail:y,first:x)+"|"+v.m(first:x);}',
    alias: 'export {Api as Parent,run} from "base";',
    main: 'import {Parent,run} from "alias";' + shorter.replace('extends Api', 'extends Parent')
      + 'if(run(new Impl(),3:=uint8,11:=uint8)!=="2/3/11/true|2/3/9/true")throw Error("wrong arguments");',
  }, ['base', 'main']);
  expect(results.map(({ status, bodyEntries }) => [status, bodyEntries])).toEqual([['fulfilled', ['base']], ['fulfilled', ['alias', 'main']]]);
});

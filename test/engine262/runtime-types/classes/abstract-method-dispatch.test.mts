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

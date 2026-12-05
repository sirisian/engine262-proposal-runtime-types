import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const getter = 'const o = { get v(): uint8 { log += "G"; return n; } };';
const calls = 'function call(...xs) { try { return f.call(d, ...xs); } catch (e) { return e.name; } }';

function program(base: string, child: string, use: string, baseFirst = false, members = ''): string {
  const form = 'const D = derive(B), d: any = new D(), f = d.m;';
  return `let log = "", n = 4;
    class B { ${members} }
    function install(P) { partial class P { ${base} } }
    function derive(P) { return class extends P { ${child} }; }
    ${baseFirst ? 'install(B);' + form : form + 'install(B);'}
    ${calls} ${use}`;
}

for (const first of [true, false]) {
  const order = first ? 'base first' : 'child first';
  test(order + ' snapshots the property before body mutation and checks the next invocation afresh', () => {
    const source = program('m({v}:any):uint8 where return>v {return 9;}',
      'm(s:any):uint8 where return>0 {log+="D"; n=10; return 9;}',
      getter + '[call(o),call(o),log,f===d.m].join("/");', first);
    expect(evaluated(source)).toBe('9/TypeError/GDGD/true');
  });

  test(order + ' shares the entry and result subject and skips the body on entry refusal', () => {
    const source = program('m({v}:any):uint8 where v>3 where return>v {return 9;}',
      'm(s:any):uint8 {log+="D"; n=10; return 9;}',
      getter + 'n=2; const a=call(o); n=4; [a,call(o),log].join("/");', first);
    expect(evaluated(source)).toBe('TypeError/9/GGD');
  });

  test(order + ' preserves a renamed local and a restated receiver predicate', () => {
    const base = 'm({v}:any):uint8 where return>v+this.floor {return 9;}';
    const child = 'm({v:floor}:any):uint8 where return>floor+this.floor {log+="D"; return 9;}';
    const member = 'get floor():uint8 {log+="F"; return 1;}';
    expect(evaluated(program(base, child, getter + '[call(o),log].join("/");', first, member))).toBe('9/GDF');
    const change = 'm({v:floor}:any):uint8 where return>0 {log+="D"; floor=uint8(10); return 9;}';
    expect(evaluated(program(base, change, getter + '[call(o),log].join("/");', first, member))).toBe('TypeError/GDF');
  });

  test(order + ' admits the same projected entry under a new local name', () => {
    const base = 'm({v}:any):uint8 where v>3 {return 9;}';
    const child = 'm({v:w}:any):uint8 where w>3 {log+="D"; return 9;}';
    expect(evaluated(program(base, child, getter + 'const a=call(o); n=2; [a,call(o),log].join("/");', first))).toBe('9/TypeError/GDG');
  });
}

test('selected nested prefixes are reused and only referenced missing properties are fetched', () => {
  const base = 'm({p:{v},unused}:any):uint8 where return>v {return 9;}';
  const child = 'm({p:{x}}:any):uint8 where return>0 {log+="D";return 9;}';
  const use = 'const o={get p():any{log+="P";return {get x():uint8{log+="X";return 1;},get v():uint8{log+="V";return 4;}};},'
    + 'get unused(){throw Error("unused");}};[call(o),log].join("/");';
  expect(evaluated(program(base, child, use))).toBe('9/PXVD');
});

test('positions and repeated occurrences keep distinct observations', () => {
  const pair = 'm({v:a}:any,{v:b}:any):uint8 where return>a && return>b {return 9;}';
  const child = 'm(x:any,y:any):uint8 where return>0 {log+="D";return 9;}';
  const o = 'let reads=0; const o={get v():uint8{log+="V";return ++reads===1?4:10;}};';
  expect(evaluated(program(pair, child, o + '[call(o,o),log].join("/");'))).toBe('TypeError/VVD');
  const twice = 'm({v:a,v:b}:any):uint8 where return>b {return 9;}';
  const one = 'm(x:any):uint8 where return>0 {log+="D";return 9;}';
  expect(evaluated(program(twice, one, o + '[call(o),log].join("/");'))).toBe('TypeError/VVD');
});

test('a failed entry skips a result projection and a throwing getter precedes the body', () => {
  const base = 'm({v}:any,k:uint8):uint8 where k>3 where return>v {return 9;}';
  const child = 'm(s:any,k:uint8):uint8 {log+="D";return 9;}';
  const use = 'let once=true;const o={get v():uint8{log+="V";if(once){once=false;throw RangeError();}return 4;}};'
    + '[call(o,2),call(o,5),call(o,5),log].join("/");';
  expect(evaluated(program(base, child, use))).toBe('TypeError/RangeError/9/VVD');
});

test('method specialization defers projected value checks until a call with an argument', () => {
  const base = 'm<N:uint8>({v}:any):uint8 where v>N where return>v {return 9;}';
  const child = 'm<M:uint8>(s:any):uint8 where return>0 {log+="D";return 9;}';
  const use = 'const g=f.<3>;function run(n){try{return g.call(d,{get v():uint8{log+="G";return n;}});}catch(e){return e.name;}}'
    + '[run(2),run(4),run(10),log].join("/");';
  expect(evaluated(program(base, child, use))).toBe('TypeError/9/TypeError/GGDGD');
});

test('a source-visible abstract promise has the same binding and bad projected replacements remain early errors', () => {
  const show = 'abstract class A { abstract m({v}:any):uint8 where return>v; }'
    + 'class D extends A {m(s:any):uint8 {return 9;}} const d:any=new D();let a;'
    + 'try{a=d.m({v:uint8(10)});}catch(e){a=e.name;}[a,d.m({v:uint8(4)})].join("/");';
  expect(evaluated(show)).toBe('TypeError/9');
  const bad = 'class B{m({v}:any):uint8 where v>3{return 9;}}class D extends B{m({other:v}:any):uint8 where v>3{return 9;}}';
  expect(observeScript(bad)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
});

test('factory activations retain their own captures when the same method syntax is evaluated twice', () => {
  const src = 'let log="";class Maker{mk({limit}:any){return P=>class extends P{m({v}:any):uint8 where return>v+limit.floor{log+="D";return 9;}};}}'
    + 'class Root{} const m=new Maker(),a={get floor():uint8{log+="A";return 7;}},b={get floor():uint8{log+="B";return 1;}};'
    + 'const B=m.mk({limit:a})(Root),D=m.mk({limit:b})(B),d:any=new D();let r;'
    + 'try{r=d.m({get v():uint8{log+="G";return 4;}});}catch(e){r=e.name;}[r,log].join("/");';
  expect(evaluated(src)).toBe('TypeError/GDBA');
});

test('async completion and final generator return use the original call snapshot across modules', async () => {
  for (const generator of [false, true]) {
    const kind = generator ? 'async *' : 'async ';
    const type = generator ? 'AsyncGenerator.<uint8,uint8,void>' : 'Promise.<uint8>';
    const pause = generator ? 'yield 1;' : 'await 0;';
    const finish = generator ? 'if((await p.next()).value!==1)throw Error("yield"); const a=(await p.next()).value;' : 'const a=await p;';
    const modules = {
      lib: 'export class B{} export const log={s:""};',
      child: `import {B,log} from "lib";function derive(P){return class extends P{
        ${kind}m(s:any):${type} where return>0 {log.s+="D";${pause}return 9;}};}
        const D=derive(B);export const d:any=new D(),f=d.m;`,
      plugin: `import {B} from "lib";function install(P){partial class P{
        ${kind}m({v}:any):${type} where return>v {${pause}return 9;}}}install(B);`,
      use: `import {d,f} from "child";import {log} from "lib";let n=4;
        const p=f.call(d,{get v():uint8{log.s+="G";return n;}});n=10;${finish}
        if([a,log.s,f===d.m].join("/")!=="9/GD/true")throw Error("wrong snapshot");`,
    };
    const steps = await observeModuleSequence(modules, ['child', 'plugin', 'use']);
    expect(steps.map(({status,bodyEntries}) => [status,bodyEntries])).toEqual([
      ['fulfilled', ['lib', 'child']], ['fulfilled', ['plugin']], ['fulfilled', ['use']],
    ]);
  }
});

test('a throwing projected getter rejects an async call and throws while forming an async generator', async () => {
  for (const iterator of [false, true]) {
    const kind = iterator ? 'async *' : 'async ';
    const result = iterator ? 'AsyncGenerator.<uint8,uint8,void>' : 'Promise.<uint8>';
    const main = `let log=""; class B{} function install(P){partial class P{
      ${kind}m({v}:any):${result} where return>v {return 9;}}} function derive(P){return class extends P{
      ${kind}m(s:any):${result} where return>0 {log+="D";return 9;}};}
      const D=derive(B),d:any=new D();install(B);let p,channel;
      try{p=d.m({get v():uint8{log+="G";throw RangeError();}});}catch(e){channel="sync/"+e.name;}
      if(p){try{${iterator ? 'await p.next()' : 'await p'};channel="ok";}catch(e){channel="promise/"+e.name;}}
      if(channel!=="${iterator ? 'sync' : 'promise'}/RangeError"||log!=="G")throw Error("setup "+channel+"/"+log);`;
    expect((await observeModuleSequence({ main }, ['main']))[0]).toMatchObject({status:'fulfilled',bodyEntries:['main']});
  }
});

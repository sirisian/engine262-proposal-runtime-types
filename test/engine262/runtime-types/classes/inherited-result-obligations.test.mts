import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const call = 'function call(f,d,x){try{return String(f.call(d,x));}catch(e){return e.name;}}';

for (const baseFirst of [true, false]) {
  const order = baseFirst ? 'base first' : 'child first';
  function methods(base: string, child: string, inputs: readonly number[], root = 'class B{}'): string {
    const install = 'add(B);', form = 'const D=derive(B),d:any=new D(),f=d.n;';
    return evaluated(`let log = ""; ${root} ${call}
      function add(P) { partial class P { n(y:uint8):uint8 ${base} { return y; } } }
      function derive(P) { return class extends P { n(x:uint8):uint8 ${child} { log+="D";return x; } }; }
      ${baseFirst ? install + form : form + install}
      [${inputs.map((n) => 'call(f,d,' + n + ')').join(',')},log,f === d.n].join("/");`);
  }

  test(order + ' keeps an inherited result on the original and the widened entry domain', () => {
    expect(methods('where y>3 where return>y', 'where x>=3', [5, 3, 2])).toBe('TypeError/TypeError/TypeError/DD/true');
    expect(methods('where y>3 where if(y>3){return>y}', 'where x>=3', [5, 3, 2])).toBe('TypeError/3/TypeError/DD/true');
  });

  test(order + ' adding just a result preserves entry and gives both results force', () => {
    expect(methods('where y>3 where return>4', 'where return<9', [2, 4, 5, 9])).toBe('TypeError/TypeError/5/TypeError/DDD/true');
    expect(methods('where return>4', 'where return>0', [1, 5])).toBe('TypeError/5/DD/true');
  });

  test(order + ' checks distinct result clauses in order and stops at the first failure', () => {
    const cls = 'class B{get floor():uint8{log+="A";return 2;}get ceiling():uint8{log+="B";return 10;}}';
    expect(methods('where return>this.floor', 'where return<this.ceiling', [5, 1, 12], cls))
      .toBe('5/TypeError/TypeError/DBADBADB/true');
  });

  test(order + ' shares a repeated result and retains explicit repetitions in one declaration', () => {
    const cls = 'class B{get floor():uint8{log+="G";return 2;}}';
    expect(methods('where return>this.floor', 'where return>this.floor', [5, 1], cls)).toBe('5/TypeError/DGDG/true');
    expect(methods('where return>this.floor where return>this.floor', 'where return>this.floor', [5], cls)).toBe('5/DGG/true');
  });

  test(order + ' recognizes a shared live import and checks independent captures separately', async () => {
    for (const same of [true, false]) {
      const sources = {
        lib: 'export class B{} export const log={s:""};',
        values: `import {log} from "lib"; export const a={get floor():uint8{log.s+="A";return 2;}},b={get floor():uint8{log.s+="B";return 7;}};`,
        child: `import {B,log} from "lib";import {${same ? 'a' : 'b'} as bound} from "values";
          function derive(P){return class extends P{n(x:uint8):uint8 where return>bound.floor{log.s+="D";return x;}};}
          const D=derive(B);export const d:any=new D(),f=d.n;`,
        plugin: `import {B} from "lib";import {a as base} from "values";function add(P){
          partial class P{n(y:uint8):uint8 where return>base.floor{return y;}}}add(B);`,
        use: `import {d,f} from "child";import {log} from "lib";${call}
          if([call(f,d,9),log.s,f===d.n].join("/")!=="${same ? '9/DA/true' : '9/DBA/true'}") throw Error("result reads");`,
      };
      const [first, second] = baseFirst ? ['plugin', 'child'] : ['child', 'plugin'];
      expect((await observeModuleSequence(sources, [first, second, 'use'])).map(({ status, bodyEntries }) => [status, bodyEntries]))
        .toEqual([['fulfilled', ['lib', 'values', first]], ['fulfilled', [second]], ['fulfilled', ['use']]]);
    }
  });
}

test('interface replacement keeps every inherited result and a result-only method keeps its generic entry', () => {
  const source = 'interface L{n(y:uint8):uint8 where return>2;}interface R{n(z:uint8):uint8 where return<9;}'
    + 'interface Both extends L,R{n(w:uint8):uint8 where return>0;}class C implements Both{n(x:uint8):uint8{return x;}}'
    + 'const d:any=new C();' + call + '[call(d.n,d,1),call(d.n,d,5),call(d.n,d,9)].join("/");';
  expect(evaluated(source)).toBe('TypeError/5/TypeError');
  const types = 'class B{}function add(P){partial class P{n<N:uint8>(y:uint8):uint8 where N>3 where return>N{return y;}}}'
    + 'function derive(P){return class extends P{n<M:uint8>(x:uint8):uint8 where return>0{return x;}};}'
    + 'const D=derive(B),d:any=new D(),f=d.n;add(B);let small="ok";try{f.<2>;}catch(e){small=e.name;}const good=f.<5>;';
  expect(evaluated(types + call + '[small,call(good,d,5),call(good,d,6)].join("/");')).toBe('TypeError/TypeError/6');
});

test('an unconditional entry needs no base getter at completion', () => {
  expect(evaluated('let log="";class B{get floor():uint8{log+="G";return 3;}}'
    + 'function add(P){partial class P{n(y:uint8):uint8 where y>this.floor where return>y{return y;}}}'
    + 'function derive(P){return class extends P{n(x:uint8):uint8 where true{log+="D";return x;}};}'
    + 'const D=derive(B),d:any=new D();add(B);' + call + '[call(d.n,d,5),call(d.n,d,2),log].join("/");')).toBe('TypeError/TypeError/DD');
});

test('a completed partial changes the next invocation of a saved function', () => {
  expect(evaluated('let log="",once=true;class B{}'
    + 'function add(P){partial class P{n(y:uint8):uint8 where return>y{return y;}}}'
    + 'function derive(P){return class extends P{n(x:uint8):uint8 where return>0{log+="D";if(once){once=false;add(B);}return x;}};}'
    + 'const D=derive(B),d:any=new D(),f=d.n;' + call + '[call(f,d,5),call(f,d,5),log].join("/");')).toBe('5/TypeError/DD');
});

test('normal async and async-generator completion use the results retained at invocation', async () => {
  for (const iterator of [false, true]) {
    const kind = iterator ? 'async *' : 'async ', result = iterator ? 'AsyncGenerator.<uint8,uint8,void>' : 'Promise.<uint8>';
    const first = iterator ? 'if((await old.next()).value!==5||(await fresh.next()).value!==5)throw Error("yield");' : '';
    const finish = (name: string) => iterator ? '(await ' + name + '.next()).value' : 'await ' + name;
    const main = `let log=""; class B {} function add(P){partial class P{
      ${kind}n(y:uint8):${result} where return>y{${iterator ? 'yield y;' : ''}return y;}}}
      function derive(P){return class extends P{${kind}n(x:uint8):${result} where return>0{
        log+="D";${iterator ? 'yield x;' : 'await 0;'}return x;}};}
      const D=derive(B),d:any=new D(),f=d.n,old=f.call(d,5);add(B);const fresh=f.call(d,5);${first}
      const a=${finish('old')};let b;try{b=${finish('fresh')};}catch(e){b=e.name;}
      if([a,b,log].join("/")!=="5/TypeError/DD")throw Error("completion");`;
    expect((await observeModuleSequence({ main }, ['main']))[0]).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
  }
});

test('known single-body results and inherited entries keep their diagnostic phases', () => {
  const parent = 'class B{n(y:uint8):uint8 where y>3 where return>4{return y;}}';
  const child = 'class D extends B{n(x:uint8):uint8 where return>0{';
  expect(observeScript(parent + child + 'return 1;}}')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-return-contract' } });
  expect(observeScript(parent + child + 'return x;}}const Saved=D;function never(){new Saved().n(2);}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-where-unsatisfied', phase: 'pre-evaluation' } });
});

test('a suspended method owns its returns inside a function with a different promise', () => {
  const outer = 'function outer():uint8 where return>4{class Inner{async own():Promise.<uint8>{return 1;}}return 9;}"formed";';
  expect(evaluated(outer)).toBe('formed');
  const direct = 'class B{async n(y:uint8):Promise.<uint8> where return>4{return y;}}'
    + 'class D extends B{async n(x:uint8):Promise.<uint8> where return>0{return 1;}}';
  expect(observeScript(direct)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-return-contract' } });
});

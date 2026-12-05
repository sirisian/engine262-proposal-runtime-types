import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const animals = 'class Animal {} class Dog extends Animal { get ok():boolean { log += "g"; return false; } }';
function family(first: boolean, prelude: string, added: string, own: string, use: string, catchRegistration = false): string {
  const add = 'function add(P) { partial class P {' + added + '} }';
  const child = 'function child(P) { return class extends P {' + own + '}; }';
  const form = 'D = child(B); d = new D(); f = d.n;';
  const declarations = first ? 'add(B);' + form : form + 'add(B);';
  return 'let log = "";' + prelude + 'class B {}' + add + child + 'let D, d:any, f, failure;'
    + (catchRegistration ? 'try {' + declarations + '} catch (e) { failure=e.name; }' : declarations) + use;
}

for (const first of [true, false]) {
  const order = first ? 'base first' : 'subclass first';
  test(order + ' checks an entry predicate on the selected arm exactly once', () => {
    expect(evaluated(family(first, animals,
      'n(x:Dog):number where x.ok { log += "B"; return 8; }',
      'n(x:Animal):number { log += "D"; return 7; }',
      'let why; const before = log; try { f.call(d,new Dog()); } catch(e) { why=e.name; }'
      + '[before,why,log,f.call(d,new Animal()),log].join("/");'))).toBe('/TypeError/g/7/gD');
  });

  test(order + ' checks the result after the selected body and does not retry', () => {
    expect(evaluated(family(first, 'let output:any=0;',
      'n(x:string):number where return>0 { log+="B"; return output; }', 'n(x:boolean):number { log+="D"; return 2; }',
      'let why; try { f.call(d,"v"); } catch(e) { why=e.name; } output=4;'
      + '[why,f.call(d,"v"),f.call(d,true),log].join("/");'))).toBe('TypeError/4/2/BBD');
  });

  test(order + ' binds an explicit application to its owner while recursive ordinary calls redispatch', () => {
    expect(evaluated(family(first, '', 'n(x:string):string { log+="B"; return "base"; }',
      'n<T:type>(x:T):string { log+="G"; const r:any=this; return r.n("inside"); }',
      'const specialized=f.<boolean>; [d.n.<boolean>(true),specialized.call(d,true),specialized===f.<boolean>,log].join("/");')))
      .toBe('base/base/true/GBGB');
  });

  test(order + ' checks a known contradictory result during source checking', () => {
    for (const [prelude, added, own] of [
      [animals, 'n(x:Dog):string where x.ok { return "bad"; }', 'n(a:Animal):number { return 7; }'],
      ['', 'n(x:string):string { return x; }', 'n<T:type>(x:T):number { return 7; }'],
      ['', 'n<T:type>(x:T):number { return 7; }', 'n(x:string):string { return x; }'],
    ]) {
      const plugin = 'partial class B {' + added + '}', child = 'class D extends B {' + own + '}';
      expect(observeScript('let log="";' + prelude + 'class B {}' + (first ? plugin + child : child + plugin)))
        .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-inherited-contract' } });
    }
  });

  test(order + ' validates registered conversion forms without running their code', () => {
    for (const [definitions, form] of [
      ['class Input {} class Target { constructor(v:Input) { log+="C"; } }', 'C'],
      ['class Target {} class Input { operator Target() { log+="O"; return new Target(); } }', 'O'],
      ['class Input {} class Target { operator Target(v:Input) { log+="I"; return new Target(); } }', 'I'],
    ]) {
      expect(evaluated(family(first, animals + definitions,
        'n(d:Dog,v:Input):string { log+="N"; return "bad"; }', 'n(a:Animal,v:Target):number { log+="W"; return 7; }',
        'const before=log; if(f) f.call(d,new Dog(),new Input()); [failure,before,log,Object.hasOwn(B.prototype,"n")].join("/");', true)))
        .toBe(first ? 'TypeError///true' : 'TypeError//' + form + 'W/false');
    }
  });

  test(order + ' converts the winning argument once, before its entry predicate', () => {
    const inputs = 'class Path {v:boolean; constructor(x:boolean){this.v=x;}}'
      + 'class Input {operator Path(){log+="c";return new Path(false);}}';
    expect(evaluated(family(first, inputs, 'n(x:Path):number where x.v {log+="B";return 9;}',
      'n(b:boolean):number {log+="D";return 7;}',
      'const before=log;let why;try{f.call(d,new Input());}catch(e){why=e.name;} [before,why,log,f.call(d,true)].join("/");')))
      .toBe('/TypeError/c/7');
  });

  test(order + ' preserves the owner, receiver and saved function across module evaluations', async () => {
    const sources = {
      lib: 'export class B{} export const log={s:""};',
      child: 'import {B,log} from "lib"; export class D extends B{n<T:type>(x:T):T {log.s+="G";return x;}}'
        + 'export const d:any=new D(),f=d.n,s=f.<string>;',
      plugin: 'import {B,log} from "lib"; partial class B{n(x:string):string {log.s+="B";return "base";}}',
      use: 'import {d,f,s} from "child";import {log} from "lib";'
        + 'if(d.n.<string>("ok")!=="ok"||s.call(d,"ok")!=="ok"||s!==f.<string>||f.call(d,"ok")!=="base"||log.s!=="GGB")throw new Error("wrong method");',
    };
    const entries = first ? ['plugin', 'child', 'use'] : ['child', 'plugin', 'use'];
    const observed = await observeModuleSequence(sources, entries);
    expect(observed.map((r) => [r.status, r.bodyEntries])).toEqual([
      ['fulfilled', ['lib', entries[0]]], ['fulfilled', [entries[1]]], ['fulfilled', ['use']],
    ]);
  });
}

test('explicit owner selection preserves named evaluation order and rejects an ambiguous stored application', () => {
  expect(evaluated('let log=""; function arg(x){log+=x;return x;}'
    + 'class B{n<T:type>(a:T,b:string):string{log+="B";return b;}} class D extends B{n<S:type>(v:S):string{return "D";}}'
    + 'const d:any=new D(),f=d.n;let why;try{const v=f.<string>;}catch(e){why=e.name;}'
    + '[d.n.<string>(b:arg("b"),a:arg("a")),log,f.<S:boolean>.call(d,true),why].join("/");')).toBe('b/baB/D/TypeError');
  expect(evaluated('class B{n(x:string):string{return "B";}} class D extends B{n<T:type>(a:T,b:T):T{return b;}}'
    + 'const d:any=new D();d.n.<string>(b:"right",a:"left");')).toBe('right');
});

test('explicit application captures the callable and its receiver at one property read', () => {
  expect(evaluated('let reads=0;class B{n(s:string):string{return "base";}}class D extends B{n<T:type>(x:T):string{return this.tag;}}'
    + 'const f:any=D.prototype.n,obj:any={tag:"receiver",get n(){reads++;return reads===1?f:undefined;}};'
    + '[obj.n.<boolean>(true),reads].join("/");')).toBe('receiver/1');
});

test('a direct type binding witnesses a result obligation only when its specialization filter admits it', () => {
  for (const [predicate, actual] of [['T===string', 'TypeError/7'], ['T!==string', 'ok/base'],
    ['true', 'TypeError/7'], ['false', 'ok/base']]) {
    expect(evaluated(family(false, '', 'n(v:string):string { return "base"; }',
      'n<T:type>(x:T):number where ' + predicate + ' { return 7; }',
      '[failure??"ok",f.call(d,"s")].join("/");', true))).toBe(actual);
  }
});

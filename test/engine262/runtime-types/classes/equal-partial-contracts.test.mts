import { expect, test } from 'vitest';
import { evaluated } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const attempt = 'function call(f,d,x){try{return String(f.call(d,x));}catch(e){return e.name;}}';
const child = 'function child(P){return class extends P{n(value:uint8):uint8{log+="D";return value;}};}';
const makePair = 'const D=child(B),d:any=new D(),f=d.n;';
const resultPart = 'function add(P){partial class P{n(y:uint8):uint8 where return>y{return 9;}}}';

for (const first of [true, false]) {
  const order = first ? 'base first' : 'child first';
  const publish = (add: string, form: string) => (first ? [add, form] : [form, add]).join('');

  test(order + ' keeps the declaring factory on a borrowed saved method', () => {
    const setup = 'let log="";class B{}class C{}' + attempt + child
      + 'function add(P,limit:uint8){partial class P{n(y:uint8):uint8 where return>limit{return y;}}}';
    const form = makePair + 'const E=child(C),e:any=new E(),g=e.n;';
    expect(evaluated(setup + publish('add(B,2);add(C,7);', form)
      + '[call(f,e,5),call(g,d,5),call(g,d,10),log,f===d.n].join("/");')).toBe('5/TypeError/10/DDD/true');
  });

  test(order + ' checks the renamed formal and actual receiver before the body', () => {
    const setup = 'let log="";class B{}' + attempt + child
      + 'function add(P){partial class P{n(y:uint8):uint8 where y>this.floor{return y;}}}';
    expect(evaluated(setup + publish('add(B);', makePair) + 'const r:any={get floor():uint8{log+="g";return 3;}};'
      + '[call(f,r,2),call(f,r,4),log].join("/");')).toBe('TypeError/4/ggD');
  });

  test(order + ' forwards through an intermediate override and targets the matching static symbol arm', () => {
    const setup = 'let log="";class B{}const k=Symbol("method");' + attempt
      + 'function child(P){return class extends P{static [k](x:uint8):uint8{log+="D";return x;}static [k](s:string):string{log+="S";return s;}};}'
      + 'function add(P){partial class P{static [k](y:uint8):uint8 where return>y{return 9;}}}';
    const form = 'class Empty extends B{}const Mid=child(Empty),D=child(Mid),f=D[k];';
    expect(evaluated(setup + publish('add(B);', form)
      + '[call(f,D,2),call(f,D,"ok"),log].join("/");')).toBe('TypeError/ok/DS');
  });

  test(order + ' combines an actual base with independent interface obligations', () => {
    const setup = 'let log="";class B{}' + attempt
      + 'interface I{n(z:uint8):uint8 where z<3 where return<8;}'
      + 'function child(P){return class extends P implements I{n(x:uint8):uint8{log+="D";return x;}};}'
      + 'function add(P){partial class P{n(y:uint8):uint8 where y>4 where return>0{return y;}}}';
    expect(evaluated(setup + publish('add(B);', makePair)
      + '[call(f,d,1),call(f,d,3),call(f,d,5),call(f,d,9),call(f,d,0),log].join("/");'))
      .toBe('1/TypeError/5/TypeError/TypeError/DDDD');
  });

  test(order + ' binds a saved generic application and tests its result at the call', () => {
    const setup = 'let log="";class B{}' + attempt
      + 'function child(P){return class extends P{n<M:uint8>(x:uint8):uint8{log+="D";return x;}};}'
      + 'function add(P){partial class P{n<N:uint8>(y:uint8):uint8 where N>3 where return>N{return 8;}}}';
    expect(evaluated(setup + publish('add(B);', makePair) + 'let small;try{small=typeof f.<2>;}catch(e){small=e.name;}'
      + 'const ok=f.<5>;[small,call(ok,d,5),call(ok,d,6),log].join("/");')).toBe('TypeError/TypeError/6/DD');
  });

  test(order + ' across independent Module evaluations preserves method identity and the plugin binding', async () => {
    const sources = {
      lib: 'export class B{}export const log={s:""};',
      child: 'import {B,log} from "lib";export class D extends B{n(x:uint8):uint8{log.s+="D";return x;}}export const d:any=new D(),f=d.n;',
      plugin: 'import {B} from "lib";function add(P,limit:uint8){partial class P{n(y:uint8):uint8 where return>limit{return y;}}}add(B,3);',
      use: 'import {d,f} from "child";import {log} from "lib";const limit:uint8=0;let a;try{a=f.call(d,3);}catch(e){a=e.name;}'
        + 'if([a,d.n(4),log.s,f===d.n].join("/")!=="TypeError/4/DD/true")throw Error("contract or effects");',
    };
    const entries = first ? ['plugin', 'child', 'use'] : ['child', 'plugin', 'use'];
    expect((await observeModuleSequence(sources, entries)).map(({ status, bodyEntries }) => [status, bodyEntries]))
      .toEqual([['fulfilled', ['lib', entries[0]]], ['fulfilled', [entries[1]]], ['fulfilled', ['use']]]);
  });
}

test('a publication in the body changes the next call of the same function', () => {
  expect(evaluated('let log="",once=true;class B{}' + attempt + resultPart
    + 'function child(P){return class extends P{n(x:uint8):uint8{log+="D";if(once){once=false;add(B);}return x;}};}' + makePair
    + '[call(f,d,2),call(f,d,2),log].join("/");')).toBe('2/TypeError/DD');
});

test('a suspended generator retains its invocation even before the first next', () => {
  expect(evaluated('let log="";class B{}function child(P){return class extends P{*n(x:uint8):Generator.<uint8,uint8,void>{log+="D";yield x;return x;}};}'
    + 'function add(P){partial class P{*n(y:uint8):Generator.<uint8,uint8,void> where return>y{yield y;return 9;}}}'
    + makePair + 'const old=f.call(d,3);add(B);const fresh=f.call(d,3);function next(it){try{return it.next().value;}catch(e){return e.name;}}'
    + '[next(old),next(fresh),next(old),next(fresh),log].join("/");')).toBe('3/3/3/TypeError/DD');
});

test('an async function and async generator retain their contracts through suspension', async () => {
  for (const iterator of [false, true]) {
    const kind = iterator ? 'async *' : 'async ';
    const result = iterator ? 'AsyncGenerator.<uint8,uint8,void>' : 'Promise.<uint8>';
    const suspend = iterator ? 'yield x;' : 'await 0;';
    const finish = iterator ? '(await old.next()).value' : 'await old';
    const main = 'let log="";class B{}function child(P){return class extends P{' + kind + 'n(x:uint8):' + result
      + '{log+="D";' + suspend + 'return x;}};}function add(P){partial class P{' + kind + 'n(y:uint8):' + result
      + ' where return>y{return y;}}}' + makePair + 'const old=f.call(d,3);add(B);const fresh=f.call(d,3);'
      + (iterator ? 'if((await old.next()).value!==3||(await fresh.next()).value!==3)throw Error("yield");' : '')
      + 'let a=' + finish + ',b;try{b=' + finish.replace('old', 'fresh') + ';}catch(e){b=e.name;}'
      + 'if([a,b,log].join("/")!=="3/TypeError/DD")throw Error("completion");';
    expect((await observeModuleSequence({ main }, ['main']))[0]).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
  }
});

test('a failed publication and a method escaped from failed class initialization preserve the prior contract', () => {
  const base = 'let log="";class B{}' + attempt + child + resultPart;
  expect(evaluated(base + makePair + 'function fail(){throw Error("stop");}function bad(P){partial class P{n(y:uint8):uint8 where return>y{return 8;}[fail()](){}}}'
    + 'let why;try{bad(B);}catch(e){why=e.name;}[why,Object.hasOwn(B.prototype,"n"),call(f,d,3)].join("/");')).toBe('Error/false/3');
  expect(evaluated(base + 'let f,d:any;function bad(P){return class extends P{n(x:uint8):uint8{return x;}static{d=new this();f=d.n;throw Error();}};}'
    + 'try{bad(B);}catch(e){}add(B);call(f,d,3);')).toBe('3');
});

test('a partial result clause retains its home for super and its lexical private names', () => {
  const home = 'let log="";class Root{get floor():uint8{log+="R";return 4;}}class B extends Root{get floor():uint8{log+="B";return 0;}}'
    + attempt + child + 'function add(P){partial class P{n(y:uint8):uint8 where return>super.floor{return y;}}}' + makePair;
  expect(evaluated(home + 'add(B);[call(f,d,3),call(f,d,5),log].join("/");')).toBe('TypeError/5/DRDR');
  const privateName = 'let log="";class B{}' + attempt + child + 'class Owner{#n:uint8=4;add(P){const self=this;'
    + 'partial class P{n(y:uint8):uint8 where return>self.#n{return y;}}}}' + makePair;
  expect(evaluated(privateName + 'new Owner().add(B);[call(f,d,3),call(f,d,5),log].join("/");')).toBe('TypeError/5/DD');
});

test('reusing a specialization rechecks a newly inherited filter and preserves an admitted callable', () => {
  const source = 'let log="";class B{}' + attempt
    + 'function child(P){return class extends P{n<M:uint8>(x:uint8):uint8{log+="D";return x;}};}'
    + 'function add(P){partial class P{n<N:uint8>(y:uint8):uint8 where N>3 where return>N{return y;}}}'
    + makePair + 'const small=f.<2>,good=f.<5>,before=call(small,d,1);add(B);let again;try{again=typeof f.<2>;}catch(e){again=e.name;}'
    + '[before,call(small,d,6),call(good,d,5),call(good,d,6),again,f.<5>===good,log].join("/");';
  expect(evaluated(source)).toBe('1/TypeError/TypeError/6/TypeError/true/DDD');
});

test('a registration during parameter destructuring applies to the next invocation', () => {
  const source = 'let log="",once=true;class B{}function add(P){partial class P{n(original:{v:uint8}):uint8 where return>1{return original.v;}}}'
    + 'function child(P){return class extends P{n({v}:{v:uint8}):uint8{log+="D";return v;}};}' + makePair
    + 'const r:any={get v():uint8{if(once){once=false;add(B);}return 1;}};'
    + 'function use(){try{return f.call(d,r);}catch(e){return e.name;}}[use(),use(),log].join("/");';
  expect(evaluated(source)).toBe('1/TypeError/DD');
});

test('a descendant created during static initialization joins its inherited contract once its ancestor completes', () => {
  for (const middle of ['', 'n(z:uint8):uint8{return z;}']) for (const complete of [true, false]) {
    const source = 'class B{}let f,d:any,log="",before,during;' + attempt + child + resultPart
      + 'function make(P){return class extends P{' + middle + 'static{const E=child(this);d=new E();f=d.n;before=call(f,d,2);add(P);during=call(f,d,2);'
      + (complete ? '' : 'throw Error();') + '}};}try{make(B);}catch(e){}[before,during,call(f,d,2),log].join("/");';
    expect(evaluated(source)).toBe(complete ? '2/2/TypeError/DDD' : '2/2/2/DDD');
  }
});

test('a pending ancestor checks descendants created inside its initializer before connecting their branch', () => {
  const source = 'class B{}let f,d:any,log="",registered=false,formation="ok";' + child
    + 'function add(P){partial class P{n(y:uint8):string{return "base";}}}function make(P){return class extends P{'
    + 'static{const E=child(this);d=new E();f=d.n;add(P);registered=true;}};}try{make(B);}catch(e){formation=e.name;}'
    + '[registered,formation,Object.hasOwn(B.prototype,"n"),f.call(d,2),log].join("/");';
  expect(evaluated(source)).toBe('true/TypeError/true/2/D');
});

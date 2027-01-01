import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

function run(base: string, child: string, childFirst: boolean, use: string, middle = '') {
  return evaluated(`let log="",v=9;class B{}
    function install(P){partial class P{marker(){return 1;}${base}}}
    function make(P){return class extends P{${child}};}
    ${middle ? 'function layer(P){return class extends P{' + middle + '};}' : ''}
    let d,status="ok";try{
      ${childFirst ? '' : 'install(B);'}
      const D=make(${middle ? 'layer(B)' : 'B'});d=new D();
      ${childFirst ? 'install(B);' : ''}
    }catch(e){status=e.name;}
    ${use}`);
}

const limit = 'm<const N:number>(x:any):number where return>N{return v;}';
const wildcard = 'm<_>(x:any):number{log+="D";return v;}';
const highAndLow = `let high;try{high=d.m.<10>(0);}catch(e){high=e.name;}
  [status,high,d.m.<4>(0),log].join("/");`;
const registration = '[status,"marker" in B.prototype].join("/");';

for (const childFirst of [true, false]) {
  const order = childFirst ? 'child first' : 'partial first';

  test(order + ' checks the source capture on the selected child body', () => {
    expect(run(limit, wildcard, childFirst, highAndLow)).toBe('ok/TypeError/9/DD');
    expect(run(limit, wildcard, childFirst, highAndLow, wildcard)).toBe('ok/TypeError/9/DD');
  });

  test(order + ' separates a missing intersection from an incompatible override', () => {
    const bad = 'm<string>(x:any):string where x>2{return "s";}';
    expect(run('m<uint8>(x:any):number where x>1{return v;}', bad, childFirst, registration)).toBe('ok/true');
    expect(run('m<_,_>(x:any):number where x>1{return v;}', bad, childFirst, registration)).toBe('ok/true');
    expect(run('m<_>(x:any):number where x>1{return v;}', bad, childFirst, registration))
      .toBe('TypeError/' + String(!childFirst));
  });

  test(order + ' respects the entry and result domains of every intervening selector', () => {
    const read = `let a,b;try{a=d.m.<uint8>(0);}catch(e){a=e.name;}
      try{b=d.m.<string>(0);}catch(e){b=e.name;}[a,b,log].join("/");`;
    const middle = 'm<string>(x:any):number{return v;}';
    expect(run('m<_>(x:any):number where return<x{return v;}', wildcard, childFirst, read, middle))
      .toBe('9/TypeError/DD');
    expect(run('m<uint8>(x:any):number where return<x{return v;}', wildcard, childFirst, read, middle))
      .toBe('9/9/DD');
    expect(run('m<uint8>(x:any):number where x>1{return v;}',
      'm<string>(x:any):number where x>1{return v;}', childFirst, registration, wildcard))
      .toBe('TypeError/' + String(!childFirst));
  });

  test(order + ' forwards a nested capture only on the declaring structural domain', () => {
    const base = 'm<Map.<uint8,const T>>(x:any):number where return===9 && T===string{return v;}';
    const read = `const good=d.m.<Map.<uint8,string>>(0),other=d.m.<Map.<string,uint8>>(0);let bad;
      try{bad=d.m.<Map.<uint8,boolean>>(0);}catch(e){bad=e.name;}[good,bad,other,log].join("/");`;
    expect(run(base, wildcard, childFirst, read)).toBe('9/TypeError/9/DDD');
  });
}

test('a saved case keeps its identity and admits each new call under the current contracts', () => {
  const program = `let log="";class B{}
    function make(P){return class extends P{m<_>(x:any):number{log+="D";return 9;}};}
    function install(P){partial class P{m<const N:number>(x:any):number where N<8{return 9;}}}
    const D=make(B),d:any=new D(),lo=d.m.<4>,hi=d.m.<10>;install(B);let old,fresh;
    try{old=hi.call({},0);}catch(e){old=e.name;}try{fresh=typeof d.m.<10>;}catch(e){fresh=e.name;}
    [old,fresh,lo===d.m.<0x4>,lo.call({},0),log].join("/");`;
  expect(evaluated(program)).toBe('TypeError/TypeError/true/9/D');
});

test('publication failure leaves every affected application available for a later declaration', () => {
  const program = `class B<T:type>{}
    function make(P){return class extends P{m<_>(x:number):number where x>1{return 9;}};}
    const A=B.<uint8>,Z=B.<string>,D=make(Z);
    function bad(P){partial class P{marker(){return 1;}m<const N:number>(x:number):number{return 9;}}}
    function good(P){partial class P{marker(){return 2;}m<const N:number>(x:number):number where x>1{return 9;}}}
    let status,after;try{bad(B);status="ok";}catch(e){status=e.name;}
    after=["marker" in A.prototype,"marker" in Z.prototype,"marker" in B.<boolean>.prototype].join(",");
    good(B);[status,after,(new A()).marker(),(new D()).marker()].join("/");`;
  expect(evaluated(program)).toBe('TypeError/false,false,false/2/2');
});

test('source-known disjoint selectors may differ in both their entries and their results', () => {
  const base = 'class B{m<uint8>(x:number):number where x>0{return 9;}}';
  const derived = (t: string) => 'class D extends B{m<' + t + '>(x:number):string where x>1{return "x";}}';
  expect(evaluated(base + derived('string') + '"loaded";')).toBe('loaded');
  expect(observeScript(base + derived('uint8'))).toMatchObject({bodyEntered:false, diagnostic:{rule:'rt-inherited-contract'}});
});

test('a known partial on a stable class alias rejects the declaration that closes the overlap during checking', () => {
  const setup = 'class B{}const Target=B;';
  const part = 'partial class Target{m<uint8>(x:number):number where x>0{return 9;}}';
  const child = 'class D extends Target{m<uint8>(x:number):number where x>1{return 9;}}';
  for (const declarations of [part + child, child + part]) {
    expect(observeScript(setup + declarations)).toMatchObject({bodyEntered:false, diagnostic:{rule:'rt-inherited-contract'}});
  }
});

test('a non-generic replacement has its own call domain', () => {
  expect(run(limit,'m(x:any):number{log+="D";return v;}',true,'[d.m(0),log].join("/");')).toBe('9/D');
  expect(run('m(x:any):number where return<x{return v;}',wildcard,true,highAndLow)).toBe('ok/9/9/DD');
});

test('a partial on a published intermediate cannot remove its inherited specialization inputs', () => {
  const src = `let log="";class A{m<const N:number>(x:any):number where return>N{return 9;}}
    function middle(P){return class extends P{};}function make(P){return class extends P{m<_>(x:any):number{log+="D";return 9;}};}
    const B=middle(A),D=make(B),d:any=new D(),f=d.m.<10>;
    function cover(P){partial class P{m<_>(x:any):number{return 9;}}}
    function narrow(P){partial class P{marker(){}m<string>(x:any):number{return 9;}}}
    let status,after,high;try{narrow(B);status="ok";}catch(e){status=e.name;}after="marker" in B.prototype;
    cover(B);try{high=f.call(d,0);}catch(e){high=e.name;}[status,after,high,f===d.m.<10>,log].join("/");`;
  expect(evaluated(src)).toBe('TypeError/false/TypeError/true/D');
});

test('the active generator keeps the obligations it had when the call began', async () => {
  const modules = {
    lib: 'export class B{}',
    child: `import {B} from "lib";function child(P){return class extends P{
      *m<_>(x:any):Generator.<number,number,void>{yield 1;return 9;}
    };}const D=child(B);export const d:any=new D(),f=d.m.<10>;`,
    plugin: `import {B} from "lib";function add(P){partial class P{
      *m<const N:number>(x:any):Generator.<number,number,void> where return>N{yield 1;return 9;}
    }}export function install(){add(B);}`,
    use: `import {d,f} from "child";import {install} from "plugin";
      const early=f.call(d,0);early.next();install();const late=f.call(d,0);late.next();
      let r;try{r=late.next().value;}catch(e){r=e.name;}
      if(r!=="TypeError"||early.next().value!==9||f!==d.m.<10>)throw Error(String(r));`,
  };
  const steps = await observeModuleSequence(modules, ['child','plugin','use']);
  expect(steps.map((step) => step.status)).toEqual(['fulfilled','fulfilled','fulfilled']);
});

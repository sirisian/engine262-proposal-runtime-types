import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const box = 'const box={get x():any{log+="G";return undefined;}};';
const globalSeed = 'Object.defineProperty(globalThis,"seed",{get():number{log+="F";return 4;}});';

function program(formal: string, selected: string, predicate = 'return>v', args = 'box', prelude = box,
  body = 'return 9;', childWhere = '') {
  return `let log="";${prelude}
    class B{m(${formal}):number where ${predicate}{return 9;}}
    class D extends B{m(${selected}):number ${childWhere}{log+="D";${body}}}
    const d:any=new D();let r;try{r=d.m(${args});}catch(e){r=e.name;}[r,log].join("/");`;
}

test.each([
  ['4','v===4'],['false','v===false'],['null','v===null'],['""','v===""'],
  ['-(0)','1/v<0'],['9007199254740993n','v===9007199254740993n'],['void 0','v===undefined'],
])('a missing fixed leaf receives %s', (literal, check) => {
  expect(evaluated(program('{x:v='+literal+'}:any','o:any','return===9 && '+check))).toBe('9/GD');
});

test('present falsy values suppress the declaring default', () => {
  for (const value of ['0','null','false','""']) {
    const input=box.replace('return undefined;', 'return '+value+';');
    expect(evaluated(program('{x:v=seed}:any','o:any','return===9 && v==='+value,'box',globalSeed+input))).toBe('9/GD');
  }
});

test('equal literal bindings stay live and a different default keeps its own operand', () => {
  const run = (actual: string) => evaluated(program('{x:v=4}:any',actual,undefined,'box',box,'q=20;return 9;'));
  expect(run('{x:q=0x4}:any')).toBe('TypeError/GD');
  expect(run('{x:q=7}:any')).toBe('9/GD');
  expect(run('{x:q}:any')).toBe('9/GD');
});

test('entry correspondence compares the full binding, including signed zero', () => {
  const same = program('{x:v=4}:any','{x:q=0x4}:any','v>0','box',box,undefined,'where q>0');
  expect(evaluated(same)).toBe('9/GD');
  const different = program('{x:v=-0}:any','{x:q=0}:any','1/v<0','box',box,undefined,'where 1/q<0');
  expect(observeScript(different)).toMatchObject({bodyEntered:false,diagnostic:{rule:'rt-inherited-contract'}});
});

test('an exhausted iterator supplies a leaf default and a missing parent still fails', () => {
  expect(evaluated(program('[{x:[,v=4]}]:any','o:any',undefined,'[{x:[]}]',''))).toBe('9/D');
  expect(evaluated(program('[{x:v=4}]:any','o:any',undefined,'[]',''))).toBe('TypeError/');
});

test('separate ancestor defaults share one raw getter', () => {
  const chain = `class B{m({x:v=10}:any):number where return>v{return 9;}}
    class M extends B{m({x:w=4}:any):number where return>w{return 9;}}
    class D extends M{m(s:any):number{log+="D";return 9;}}
    const d:any=new D();let r;try{r=d.m(box);}catch(e){r=e.name;}[r,log].join("/");`;
  expect(evaluated('let log="";'+box+chain)).toBe('TypeError/GD');
  expect(evaluated('let log="";'+box.replace('return undefined;','return 5;')+chain)).toBe('9/GD');
});

test('a declaring name reads the admitted earlier parameter, with lexical shadowing', () => {
  expect(evaluated(program('seed:number=2,{x:v=seed}:any','n:number=4,o:any','return===9 && v===4','undefined,box')))
    .toBe('9/GD');
  expect(evaluated(program('{x:v=seed}:any','seed:any','return===9 && v===4','box','const seed=4;'+box)))
    .toBe('9/GD');
});

test('a current or later parameter shadows outer variables while uninitialized', () => {
  for (const formal of ['{x:v=v}:any,n:number','{x:v=n}:any,n:number']) {
    expect(evaluated(program(formal,'o:any,k:number',undefined,'box,4','let v=8,n=8;'+box))).toBe('ReferenceError/G');
    expect(evaluated(program(formal,'o:any,k:number',undefined,'box,4',box.replace('return undefined;','return 5;'))))
      .toBe('9/GD');
  }
});

test('a missing operand reads earlier pattern bindings on demand', () => {
  const getters = `const box={get a():any{log+="A";return undefined;},get b():any{log+="B";return undefined;},
    get x():any{log+="X";return undefined;}};`;
  const run = (input: string) => evaluated(program('{a=4,b=a,x:v=b}:any','o:any',undefined,'box',input));
  expect(run(getters)).toBe('9/XBAD');
  expect(run(getters.replace('log+="X";return undefined;', 'log+="X";return 5;'))).toBe('9/XD');
});

test('a reached entry and result share one lookup and an independent refusal skips it', () => {
  expect(evaluated(program('{x:v=seed}:any','o:any','v>0 where return>v','box',globalSeed+box))).toBe('9/GFD');
  expect(evaluated(program('{x:v=seed}:any,k:number','o:any,k:number','k>0 where return>v','box,0',globalSeed+box)))
    .toBe('TypeError/');
});

test('even identical executable lookups in two declarations have separate effects', () => {
  const s=program('{x:v=seed}:any','{x:q=seed}:any',undefined,'box',globalSeed+box);
  expect(evaluated(s)).toBe('9/GFFD');
  expect(evaluated(s.replace('return 4;', 'throw RangeError();'))).toBe('RangeError/GF');
});

test('earlier iterator input is retained while open and otherwise starts only when needed', () => {
  const stream=`const s={[Symbol.iterator]():any{log+="I";return{next():any{log+="N";return{value:undefined};},
    return():any{log+="C";return {};}};}};`;
  const run=(form: string, input = box) => evaluated(program('[seed=4]:any,{x:v=seed}:any',form,undefined,'s,box',stream+input));
  expect(run('[q]:any,o:any')).toBe('9/INCGD');
  expect(run('q:any,o:any')).toBe('9/GINCD');
  expect(run('q:any,o:any',box.replace('return undefined;','return 5;'))).toBe('9/GD');
});

test('value-class and reference objects follow the normal parameter-copy rule on fallback', () => {
  for (const [kind,result] of [['value class','9'],['class','TypeError']]) {
    const s=program('{x:v=seed}:any','o:any','return>v.n','{}',kind+' P{n:number=4;}const seed=new P();','seed.n=20;return 9;');
    expect(evaluated(s)).toBe(result+'/D');
  }
});

test('two evaluations of the same declaring syntax keep different captures', () => {
  const src=`let log="";function layer(P,seed){return class extends P{
    m({x:v=seed}:any):number where return>v{return 9;}};}class A{}const Far=layer(A,10),Near=layer(Far,4);
    class D extends Near{m(s:any):number{log+="D";return 9;}}
    const d:any=new D();let r;try{r=d.m({get x():any{log+="G";return undefined;}});}catch(e){r=e.name;}[r,log].join("/");`;
  expect(evaluated(src)).toBe('TypeError/GD');
});

test('a named default sees the declaring method application and the admitted typed formal', () => {
  for (const [domain, argument] of [['number', '4'], ['type', 'uint8']]) {
    const src = `class B{m<T:${domain}>({x:v=T}:any):number where return===9 && v===${argument}{return 9;}}
      class D extends B{m<U:${domain}>(o:any):number{return 9;}}
      const d:any=new D();String(d.m.<${argument}>({}));`;
    expect(evaluated(src)).toBe('9');
  }
  expect(evaluated(program('seed:uint8,{x:v=seed}:any','n:uint8,o:any','return===9 && v===seed','(4:=uint8),{}','')))
    .toBe('9/D');
});

test('suspended calls retain the value found by their own declaring default', () => {
  const src = `let seed=4;class B{*m({x:v=seed}:any):Generator.<number,number,void> where return>v{yield 1;return 9;}}
    class D extends B{*m(o:any):Generator.<number,number,void>{yield 1;return 9;}}const d:any=new D();
    const old=d.m({});seed=10;const fresh=d.m({});old.next();fresh.next();let r;
    try{r=fresh.next().value;}catch(e){r=e.name;}[old.next().value,r].join("/");`;
  expect(evaluated(src)).toBe('9/TypeError');
});

test('a saved method sees a late partial in either publication order', async () => {
  const sources = {
    lib:'export class B{} export const state={s:""};',
    child:`import {B,state} from "lib";function derive(P){return class extends P{
      m(o:any):number{state.s+="D";return 9;}};}const D=derive(B);export const d:any=new D(),f=d.m;`,
    plugin:`import {B} from "lib";function install(P,seed){partial class P{
      m({x:v=seed}:any):number where return>v{return 9;}}}install(B,4);`,
    use:`import {d,f} from "child";import {state} from "lib";const box={get x():any{state.s+="G";return undefined;}};
      if(f.call(d,box)!==9||f!==d.m||state.s!=="GD")throw Error(state.s);`,
  };
  for (const order of [['child','plugin','use'],['plugin','child','use']]) {
    const steps=await observeModuleSequence(sources,order);
    expect(steps.map((s)=>s.status)).toEqual(order.map(()=>'fulfilled'));
  }
});

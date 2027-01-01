import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

function call(base: string, child: string, input: string, predicate: string, own = '', argument = '0') {
  return `let log="";
    class B { m<${base}>(x:any):number where ${predicate} {return 9;} }
    class D extends B { m<${child}>(x:any):number ${own} {log+="D";return 9;} }
    const d:any=new D();let r;try{r=d.m.<${input}>(${argument});}catch(e){r=e.name;}
    [r,log].join("/");`;
}

test.each([
  ['const N:number', 'const M:number', '4', 'return>N'],
  ['const N:number', '_', '4', 'return>N'],
  ['const T:type', 'const N:number', '4', 'return===9 && T===(type 4)'],
  ['const N:uint8', 'const M:number', '4', 'return===9 && N===(4:=uint8)'],
  ['Map.<_,const V>', 'Map.<const Other,const W>', 'Map.<string,uint8>', 'return===9 && V===uint8'],
  ['Map.<const K,const V>', 'Map.<_,_>', 'Map.<string,uint8>', 'return===9 && K===string && V===uint8'],
  ['const T:type', '[].<const E>', '[].<uint8>', 'return===9 && T===(type [].<uint8>)'],
  ['[const N].<const T>', '_', '[4].<uint8>', 'return===9 && N===4 && T===uint8'],
  ['...const Init:type,const Last:type', '...const All:type', 'uint16,string,uint8', 'return===9 && Init===(type [uint16,string]) && Last===uint8'],
  ['...const Ns:number', '...const Ms:number', '2,4,6', 'return===9 && Ns.length===3 && Ns[1]===4'],
  ['...const Ns:number', '...const Ms:number', '', 'return===9 && Ns.length===0'],
  ['[].<const E>,N:number', '[].<const W>,M:number', '[].<string>,4', 'return===9 && E===string && N===4'],
])('the declaring selector %s can recover its input from %s', (source, selected, args, predicate) => {
  expect(evaluated(call(source, selected, args, predicate))).toBe('9/D');
});

test('a renamed capture shadows outer state and decides the correct call phase', () => {
  expect(evaluated('const N=100;' + call('const N:number', '_', '4', 'return>N'))).toBe('9/D');
  expect(evaluated(call('const N:number', '_', '10', 'return>N'))).toBe('TypeError/D');
  expect(evaluated(call('const N:number', '_', '4', 'x>N', '', '2'))).toBe('TypeError/');
  expect(evaluated(call('const N:number', '_', '4', 'x>N', '', '5'))).toBe('9/D');
});

test('a source whose fixed slot, value domain or higher kind misses contributes no result', () => {
  for (const [source, selected, input] of [
    ['uint8,const N:number', 'string,const M:number', 'string,4'],
    ['const N:uint8', 'const M:number', '300'],
    ['const F<_>:type', '_', 'uint8'],
    ['const T:type extends [].<any>', 'const U:type', 'string'],
  ]) {
    expect(evaluated(call(source, selected, input, 'return<x'))).toBe('9/D');
  }
});

test('wildcards keep all stored inputs and equal applications have one identity', () => {
  const source = `class B{m<const N:number>(x:any):number where return>N{return 9;}}
    class D extends B{m<_>(x:any):number{return 9;}}const d:any=new D();
    const hi=d.m.<10>,lo=d.m.<4>,same=d.m.<0x4>;let r;
    try{r=hi.call({},0);}catch(e){r=e.name;}[r,lo.call({},0),hi===lo,same===lo].join("/");`;
  expect(evaluated(source)).toBe('TypeError/9/false/true');
});

test('own entry, inherited result and a reentrant call each use their declaring input', () => {
  const source = `let log="";class B{m<const N:number>(x:number):number where return>N{return 9;}}
    class D extends B{m<_>(x:number):number{log+=x;if(x===1){try{d.m.<10>(2);}catch(e){log+=e.name;}}return 9;}}
    const d:any=new D();[d.m.<4>(1),log].join("/");`;
  expect(evaluated(source)).toBe('9/12TypeError');
  const pred = 'where return>V';
  expect(evaluated(call('_,const V:number', 'const V:number,_', '4,10', 'return>V', pred))).toBe('TypeError/D');
  expect(evaluated(call('_,const V:number', 'const V:number,_', '10,4', 'return>V', pred))).toBe('TypeError/D');
});

test('repeating an entry compares the input projection and its domain', () => {
  expect(evaluated(call('const N:number', 'const M:number', '4', 'x>N', 'where x>M', '5'))).toBe('9/D');
  expect(evaluated(call('[].<const E>', '[].<const R>', '[].<uint8>', 'x===E', 'where x===R', 'uint8'))).toBe('9/D');
  for (const [source, selected] of [['_,const N:number', 'const N:number,_'], ['const N:uint8', 'const N:number']]) {
    expect(observeScript(call(source, selected, source.startsWith('_') ? '4,10' : '4', 'x>N', 'where x>N', '5')))
      .toMatchObject({bodyEntered: false, diagnostic: {rule: 'rt-inherited-contract'}});
  }
});

test('the declaring selector supplies a terminal parameter default', () => {
  const source = `class B{m<const N:number>({x:v=N}:any):number where return>v{return 9;}}
    class D extends B{m<_>(o:any):number{return 9;}}const d:any=new D();let bad;
    try{bad=d.m.<10>({});}catch(e){bad=e.name;}[bad,d.m.<4>({}),d.m.<10>({x:2})].join("/");`;
  expect(evaluated(source)).toBe('TypeError/9/9');
});

test('a known false specialization filter fails before evaluation, and an erased one fails at lookup', () => {
  const classes = `class B{m<const N:number>(x:any):number where N<8{return 9;}}
    class D extends B{m<const M:number>(x:any):number{return 9;}}`;
  expect(observeScript(classes + 'const d=new D();function unused(){d.m.<10>;}'))
    .toMatchObject({bodyEntered: false, diagnostic: {rule: 'rt-parameter-kind'}});
  expect(evaluated(classes + 'const d:any=new D();let r;try{r=typeof d.m.<10>;}catch(e){r=e.name;}r;')).toBe('TypeError');
});

test('separate modules keep selector bindings for interleaved generator calls', async () => {
  const sources = {
    base: 'export class B{*m<const N:number>(x:any):Generator.<number,number,void> where return>N{yield 1;return 9;}}',
    child: `import {B} from "base";class D extends B{*m<_>(x:any):Generator.<number,number,void>{yield 1;return 9;}}
      export const d:any=new D(),lo=d.m.<4>,hi=d.m.<10>;`,
    use: `import {d,lo,hi} from "child";const a=lo.call(d,0),b=hi.call(d,0);a.next();b.next();let high;
      try{high=b.next().value;}catch(e){high=e.name;}if(a.next().value!==9||high!=="TypeError")throw Error(String(high));`,
  };
  const outcomes = await observeModuleSequence(sources, ['child','use']);
  expect(outcomes.map((s) => s.status)).toEqual(['fulfilled','fulfilled']);
});

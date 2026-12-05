import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const stream = `let log="", epoch=0, open=true, fail="", outerLength=2, innerLength=2;
  function inner(token) {
    return { [Symbol.iterator]():any {
      log+="i"; let i=0;
      return { next():any {
        log+="n"; if(fail==="next") throw RangeError("next");
        const k=i++;
        return { get done(){if(fail==="done") throw RangeError("done"); return !open||token!==epoch||k>=innerLength;},
          get value():number{log+="v"; if(fail==="value") throw RangeError("value"); return 4+k;} };
      }, return():any {log+="c"; if(fail==="both") throw RangeError("inner"); return {};} };
    }};
  }
  const outer={ [Symbol.iterator]():any {
    log+="O"; open=true; let i=0;
    return { next():any {log+="N"; const token=++epoch; return {done:i++>=outerLength, get value():any{log+="V";return inner(token);}};},
      return():any {log+="C";open=false;if(fail==="both")throw SyntaxError("outer");return {};} };
  }};`;

function program(source: string, selected: string, use = '[call(),log].join("/")',
  result = 'return>v', body = 'return 9;', entry = '') {
  return stream + `class B{m(${source}:any,k:number):number ${entry} where ${result}{return 9;}}
    class D extends B{m(${selected}:any,k:number):number{log+="D";${body}}}
    const d:any=new D();
    function call(k=2){try{return d.m(outer,k);}catch(e){return e.name;}}
    ${use};`;
}

test.each([
  ['whole argument', '[[v]]', 'input', '9/ONVinvcCD'],
  ['selected parent', '[[v]]', '[first]', '9/ONVinvcCD'],
  ['selected elision', '[[v]]', '[,]', '9/ONVinvcCD'],
  ['short inner pattern', '[[,v]]', '[[q]]', '9/ONVinvnvcCD'],
  ['two gaps', '[,[,v]]', 'input', '9/ONNVinnvcCD'],
  ['parent advances to a sibling', '[[v]]', '[x,y]', '9/ONVinvcNVCD'],
])('%s completes the demanded branch before the parent advances or closes', (_label, source, selected, expected) => {
  expect(evaluated(program(source, selected))).toBe(expected);
});

test('a matching leaf stays live, while a selected parent default preserves the raw observation', () => {
  expect(evaluated(program('[[v]]', '[[q]]', undefined, undefined, 'q=10;return 9;'))).toBe('TypeError/ONVinvcCD');
  expect(evaluated(program('[[v]]', '[[q]=[99]]', undefined, undefined, 'q=10;return 9;'))).toBe('9/ONVinvcCD');
  expect(evaluated(program('[[v]]', '[[q]=[99]]', 'outerLength=0;[call(),log].join("/")'))).toBe('TypeError/ON');
});

test('a conversion can supply a separate iterable before the inherited traversal of the original', () => {
  const source = stream + `class Raw{[Symbol.iterator]():any{log+="a";return [4,5][Symbol.iterator]();}}
    class Target{operator Target(x:Raw){log+="T";return new Target();}
      [Symbol.iterator]():any{log+="b";return [6,7][Symbol.iterator]();}}
    inner=function():any{return new Raw();};
    class B{m([[v]]:any):number where return===9 && v===4{return 9;}}
    class D extends B{m([[q]:Target]:any):number{log+="D";return q===6?9:0;}}
    const d:any=new D();let r;try{r=d.m(outer);}catch(e){r=e.name;}[r,log].join("/");`;
  expect(evaluated(source)).toBe('9/ONVTbaCD');
});

test('a missing leaf receives undefined and a missing branch still requires an iterable', () => {
  expect(evaluated(program('[[v]]', 'x', 'innerLength=0;[call(),log].join("/")', 'return===9 && v===undefined')))
    .toBe('9/ONVinCD');
  expect(evaluated(program('[,,[v]]', 'x', 'outerLength=0;[call(),log].join("/")'))).toBe('TypeError/ON');
});

test('rest collection finishes each observed item and preserves exhaustion', () => {
  expect(evaluated(program('[[v]]', '[...items]', 'outerLength=1;[call(),log].join("/")'))).toBe('9/ONVinvcND');
  expect(evaluated(program('[,[v]]', '[...items]', 'outerLength=1;[call(),log].join("/")'))).toBe('TypeError/ONVN');
  expect(evaluated(program('[[,v]]', '[[...items]]'))).toBe('9/ONVinvnvnCD');
});

test.each([['next','ONVinC'],['done','ONVinC'],['value','ONVinvC'],['both','ONVinvcC']])(
  'a throwing %s preserves the first error and closes unfinished parents', (stage, expected) => {
    expect(evaluated(program('[[v]]', 'x', `fail="${stage}";[call(),log].join("/")`))).toBe('RangeError/'+expected);
  });

test('a rejected entry can leave the whole input unopened', () => {
  const use = '[call(0),log].join("/")';
  expect(evaluated(program('[[v]]','x',use,undefined,undefined,'where k>0'))).toBe('TypeError/');
  expect(evaluated(program('[[v]]','[x]',use,undefined,undefined,'where k>0'))).toBe('TypeError/ONVinvcC');
});

test('two declaring classes share a prefix while two argument positions acquire independently', () => {
  const chain = `class B{m([[a]]:any):number where return>a{return 9;}}
    class M extends B{m([[,b]]:any):number where return>b{return 9;}}
    class D extends M{m(s:any):number{log+="D";return 9;}}
    const d:any=new D();[d.m(outer),log].join("/");`;
  expect(evaluated(stream+chain)).toBe('9/ONVinvnvcCD');
  const pair = `class B{m([[a]]:any,[[b]]:any):number where return>a && return>b{return 9;}}
    class D extends B{m(x:any,y:any):number{log+="D";return 9;}}
    const d:any=new D();[d.m(outer,outer),log].join("/");`;
  expect(evaluated(stream+pair)).toBe('9/ONVinvcCONVinvcCD');
});

test('all ordinals are part of inherited entry identity', () => {
  const code = (form: string) => `class B{m([[v]]:any):number where v>0{return 9;}}
    class D extends B{m(${form}:any):number where q>0{return 9;}}
    const d:any=new D();String(d.m([[4]]));`;
  expect(evaluated(code('[[q]]'))).toBe('9');
  for (const other of ['[,[q]]','[[,q]]','[[[q]]]']) {
    expect(observeScript(code(other))).toMatchObject({bodyEntered:false,diagnostic:{rule:'rt-inherited-contract'}});
  }
});

test.each(['async', 'generator', 'async-generator'])('%s reports a nested close failure during call setup', async (kind) => {
  const mod = kind === 'async' ? 'async ' : kind === 'generator' ? '*' : 'async *';
  const type = kind === 'async' ? 'Promise.<number>' : kind === 'generator'
    ? 'Generator.<number,number,void>' : 'AsyncGenerator.<number,number,void>';
  const sources = {
    base: `export class B{${mod}m([[v]]:any):${type} where return>v{return 9;}}`,
    run: `import {B} from "base";`+stream+`class D extends B{${mod}m([s]:any):${type}{log+="D";return 9;}}
      const d:any=new D();fail="both";let p,phase;
      try{p=d.m(outer);}catch(e){phase="sync/"+e.name;}
      if(p){try{${kind === 'async' ? 'await p' : 'await p.next()'};phase="ok";}catch(e){phase="promise/"+e.name;}}
      if(phase!=="${kind==='async'?'promise':'sync'}/RangeError"||log!=="ONVinvcC")throw Error(phase+"/"+log);`,
  };
  expect((await observeModuleSequence(sources,['run']))[0]).toMatchObject({status:'fulfilled',bodyEntries:['base','run']});
});

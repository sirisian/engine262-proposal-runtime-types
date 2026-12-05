import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const stream = `let log = "", i = 0, end = 20, fail = "";
  const input = {
    [Symbol.iterator]():any { log += "I"; return this; },
    next():any {
      log += "N";
      if (fail === "next") throw RangeError();
      const n = ++i;
      return {
        get done() { log += "d"; if (fail === "done") throw RangeError(); return n > end; },
        get value() { log += "v"; if (fail === "value") throw RangeError(); return n; }
      };
    },
    return():any { log += "C"; if (fail === "close") throw RangeError(); return {}; }
  };`;

function program(source: string, selected: string, use = 'attempt(input)', body = 'return 9;',
  entry = '', result = 'return > v'): string {
  return stream + `class Base { m(${source}:any, k:number):number ${entry} where ${result} { return 9; } }
    class Child extends Base { m(${selected}:any, k:number):number { log += "D"; ${body} } }
    const d:any = new Child();
    function attempt(x, k=5) { try { return d.m(x,k); } catch(e) { return e.name; } }
    ${use};`;
}

test.each([
  ['whole argument', '[,v]', 'whole', '9/INdNdvCD'],
  ['selected shorter prefix', '[,v]', '[q]', '9/INdvNdvCD'],
  ['selected elision supplies an inherited value', '[v]', '[,q]', '9/INdvNdvCD'],
  ['empty selected pattern', '[,,v]', '[]', '9/INdNdNdvCD'],
])('%s uses one traversal', (_label, source, selected, expected) => {
  expect(evaluated(program(source, selected, '[attempt(input),log].join("/")'))).toBe(expected);
});

test('the matching binding stays live and a selected default keeps its separate value', () => {
  const use = '[attempt(input),log].join("/")';
  expect(evaluated(program('[v]', '[q]', use, 'q=10;return 9;'))).toBe('TypeError/INdvCD');
  const missing = 'input.next = function():any {log+="N";return {done:false,value:undefined};};' + use;
  expect(evaluated(program('[v]', '[q=20]', missing, 'return q===20?9:0;', '', 'return===9 && v===undefined')))
    .toBe('9/INCD');
});

test('selected rest and early exhaustion obey the iterator protocol', () => {
  const use = 'end=2;[attempt(input),log].join("/")';
  expect(evaluated(program('[,v]', '[...xs]', use))).toBe('9/INdvNdvNdD');
  expect(evaluated(program('[,,v]', '[q]', use, 'return 9;', '', 'return===9 && v===undefined'))).toBe('9/INdvNdNdD');
});

test('a failed entry leaves an unopened argument alone and finishes an open prefix before entry', () => {
  const use = '[attempt(input,0),log].join("/")';
  expect(evaluated(program('[,v]', 'whole', use, 'return 9;', 'where k>2'))).toBe('TypeError/');
  expect(evaluated(program('[,v]', '[q]', use, 'return 9;', 'where k>2'))).toBe('TypeError/INdvNdvC');
});

test.each([['next','IN'], ['done','INd'], ['value','INdv'], ['close','INdvC']])(
  'a throwing %s aborts before the body', (phase, trace) => {
    expect(evaluated(program('[v]', 'whole', `fail="${phase}";[attempt(input),log].join("/")`))).toBe('RangeError/'+trace);
  });

test('a failing selected initializer keeps its error when close also throws', () => {
  const use = 'fail="close";input.next=function():any{log+="N";return {done:false,value:undefined};};'
    + '[attempt(input),log].join("/")';
  expect(evaluated(program('[,v]', '[q=(()=>{log+="X";throw SyntaxError();})()]', use))).toBe('SyntaxError/INXC');
});

test('several declaring classes share the stream and argument positions stay independent', () => {
  const chain = `class B{m([a]:any):number where return>a{return 9;}}
    class M extends B{m([,b]:any):number where return>b{return 9;}}
    class D extends M{m(whole:any):number{log+="D";return 9;}}
    const d:any=new D();[d.m(input),log].join("/");`;
  expect(evaluated(stream+chain)).toBe('9/INdvNdvCD');
  const pair = `class B{m([a]:any,[b]:any):number where return===a+b{return 3;}}
    class D extends B{m(x:any,y:any):number{log+="D";return 3;}}
    const d:any=new D();[d.m(input,input),log].join("/");`;
  expect(evaluated(stream+pair)).toBe('3/INdvCINdvCD');
});

test('the second position is captured and closed before a later formal can change the input', () => {
  const source = stream + `class B{m([,v]:any,{k}:any):number where return===9 && v===2{return 9;}}
    class D extends B{m([q]:any,{k}:any):number{log+="D";return 9;}}
    const d:any=new D(), later={get k():number{log+="F";i=20;return 1;}};
    [d.m(input,later),log].join("/");`;
  expect(evaluated(source)).toBe('9/INdvNdvCFD');
});

test('a reused iterator result is read at the step, with no value access for a gap', () => {
  const use = `const shared={done:false,get value(){log+="V";return i;}};
    input.next=function():any{log+="N";i++;return shared;};
    [attempt(input),log].join("/");`;
  expect(evaluated(program('[a,,v]', 'whole', use, 'return 9;', '', 'return===9 && a===1 && v===3')))
    .toBe('9/INVNNVCD');
});

test('entry correspondence distinguishes iterator positions and indexed object properties', () => {
  const code = (selected: string) => `class B{m([v]:any):number where v>0{return 9;}}
    class D extends B{m(${selected}:any):number where q>0{return 9;}}
    const d:any=new D();String(d.m([4]));`;
  expect(evaluated(code('[q]'))).toBe('9');
  for (const form of ['[,q]', '{0:q}']) {
    expect(observeScript(code(form))).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  }
});

test.each(['async', 'generator', 'async-generator'])('%s observes a throwing close during call setup', async (kind) => {
  const modifier = kind === 'async' ? 'async ' : kind === 'generator' ? '*' : 'async *';
  const type = kind === 'async' ? 'Promise.<number>' : kind === 'generator'
    ? 'Generator.<number,number,void>' : 'AsyncGenerator.<number,number,void>';
  const source = stream + `class B{${modifier}m([,v]:any):${type} where return>v{return 9;}}
    class D extends B{${modifier}m([q]:any):${type}{log+="D";return 9;}}
    const d:any=new D();fail="close";let p, channel;
    try{p=d.m(input);}catch(e){channel="sync/"+e.name;}
    if(p){try{${kind === 'async' ? 'await p' : 'await p.next()'};channel="ok";}catch(e){channel="promise/"+e.name;}}
    if(channel!=="${kind === 'async' ? 'promise' : 'sync'}/RangeError"||log!=="INdvNdvC")throw Error("phase "+channel+"/"+log);`;
  expect((await observeModuleSequence({ main: source }, ['main']))[0]).toMatchObject({status:'fulfilled',bodyEntries:['main']});
});

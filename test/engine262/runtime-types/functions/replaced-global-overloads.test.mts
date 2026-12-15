import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-overload-resolution and #sec-elision-stability. Keep the declarations
// at Script scope. A block or a Module has a different binding.
const text = 'function pick(k:string):string{return "s";}';
const flag = 'function pick(k:boolean):boolean{return k;}';
const inputs = 'const k:any="v";const x:any=k;';
const group = text + flag + inputs;
const write = 'globalThis.pick=k=>1;';
const direct = 'const n:number=pick(x);';
const copied = 'const v=pick(x);const n:number=v;';
const inspect = 'typeof n+"/"+n;';
const early = (code = 'RT_CALL_ARGUMENT') => ({
  bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code, phase: 'static' },
});
const runtime = (message: string) => ({
  bodyEntered: true, errorClass: 'TypeError', completion: { Value: { HostDefinedMessageString: expect.stringContaining(message) } },
});

for (const [label, setup] of [['String first', group], ['Boolean first', flag + text + inputs]]) {
  test(`a replacement supplies its actual result with ${label}`, () => {
    for (const read of [direct, copied]) {
      expect(evaluated(setup + write + read + inspect)).toBe('number/1');
      expect(evaluated(setup + write + read.replace('number', 'string') + inspect)).toBe('string/1');
      expect(observeScript(setup + 'globalThis.pick=k=>false;' + read)).toMatchObject(runtime('not assignable'));
    }
    expect(observeScript(setup + direct)).toMatchObject(early());
    expect(observeScript(setup + copied)).toMatchObject(early('RT_ASSIGNABILITY'));
  });
}

test.each([
  ['literal', '', 'pick("v")'],
  ['parentheses', '', '((pick))(x)'],
  ['comma', '', '(0,pick)(x)'],
  ['conditional', '', '(x?pick:pick)(x)'],
  ['optional call', '', 'pick?.(x)'],
  ['late copy', 'const f=pick;const g=(f);', 'g(x)'],
  ['saved replacement', 'const f=pick;globalThis.pick=k=>false;', 'f(x)'],
  ['return context', 'function read():number{return pick(x);}', 'read()'],
  ['global property', '', 'globalThis.pick(x)'],
  ['named spread', '', 'pick(...{k:x})'],
  ['positional spread', '', 'pick(...[1,2])'],
  ['missing argument', '', 'pick()'],
  ['extra argument', '', 'pick(x,2)'],
  ['different domain', '', 'pick(1)'],
])('use the function actually read through %s', (_, before, call) => {
  expect(evaluated(group + write + before + 'const n:number=' + call + ';' + inspect)).toBe('number/1');
});

test.each([
  ['stored alias', 'const o={w:globalThis};o.w.pick=k=>1;'],
  ['helper', 'function replace(w){w.pick=k=>1;}replace(globalThis);'],
  ['computed key', 'let key:any="pick";globalThis[key]=k=>1;'],
  ['reflective set', 'Reflect.set(globalThis,"pick",k=>1);'],
  ['descriptor', 'Object.defineProperty(globalThis,"pick",{value:k=>1});'],
  ['assignment', 'Object.assign(globalThis,{pick:k=>1});'],
  ['indirect eval', '(0,eval)("globalThis.pick=k=>1");'],
  ['bound generated code', 'const run=Function("globalThis.pick=k=>1").bind(null);run();'],
])('%s can replace a group before the read', (_, change) => {
  expect(evaluated(group + change + direct + inspect)).toBe('number/1');
});

test.each([
  ['global eval adapter', 'globalThis.eval.call(null,"globalThis.pick=k=>1");'],
  ['source constructor', 'class C{constructor(){' + write + '}}new C();'],
  ['callback', '[0].map(x=>{' + write + 'return x;});'],
  ['coercion', 'const o={valueOf(){' + write + 'return 0;}};+o;'],
  ['string conversion', 'const o={toString(){' + write + 'return "s";}};String(o);'],
  ['source proxy', 'const p=new Proxy({},{get(){' + write + 'return 0;}});p.x;'],
  ['callable proxy', 'const p=new Proxy(()=>{' + write + '},{});p();'],
])('a %s can run the store before the next read', (_, operation) => {
  expect(evaluated(group + operation + direct + inspect)).toBe('number/1');
});

test('declaration and creation alone do not run a callback, constructor or coercion', () => {
  const source = 'const cb=()=>{' + write + '};class C{constructor(){' + write + '}}const o={valueOf(){' + write + 'return 0;}};';
  expect(observeScript(group + source + direct)).toMatchObject(early());
});

test('a deep receiver still supplies its written property name', () => {
  const path = 'box' + '.next'.repeat(280);
  const through = 'globalThis.next=globalThis;const box=globalThis;' + path + '.pick=k=>1;';
  expect(evaluated(group + through + direct + inspect)).toBe('number/1');
}, 30000);

test.each([
  ['a getter', 'const o={get change(){hits++;globalThis.pick=k=>1;return 0;}};', 'o.change;'],
  ['a destructuring read', 'const o={get change(){hits++;globalThis.pick=k=>1;return 0;}};', 'const {change}=o;'],
  ['an enumerable accessor', 'const o={get change(){hits++;globalThis.pick=k=>1;return 0;}};', 'const copy={...o};'],
  ['a setter', 'const o={set change(v){hits++;globalThis.pick=k=>1;}};', 'o.change=0;'],
  ['a proxy read', 'const o=new Proxy({},{get(){hits++;globalThis.pick=k=>1;}});', 'o.change;'],
  ['a proxy invocation', 'const o=new Proxy(()=>{hits++;globalThis.pick=k=>1;},{});', 'o();'],
  ['a global getter', 'Object.defineProperty(globalThis,"change",{get(){hits++;globalThis.pick=k=>1;return 0;}});', 'change;'],
])('entry through %s in an earlier Script occurs exactly once', (_, setup, operation) => {
  expect(evaluatedSequence(['let hits=0;' + setup, group + operation + direct + 'hits+"/"+n;'])).toBe('1/1');
});

test('forming an adapter or reading a descriptor alone does not invoke the body', () => {
  const make = 'const run=Function("globalThis.pick=k=>1").bind(null);';
  expect(observeScript(group + make + direct)).toMatchObject(early());
  const getter = 'const o={get change(){' + write + 'return 0;}};';
  expect(observeScript(group + getter + 'Object.getOwnPropertyDescriptor(o,"change");' + direct)).toMatchObject(early());
});

test('an earlier Script can supply a function that replaces a group on entry', () => {
  expect(evaluatedSequence(['const replace=()=>{globalThis.pick=k=>1;};', group + 'replace();' + direct + inspect])).toBe('number/1');
  expect(observeScript(group + 'const replace=Function("globalThis.pick=k=>1");' + direct)).toMatchObject(early());
});

test('an early copy retains the group and a later iteration sees the replacement', () => {
  const source = group + 'const saved=pick;';
  expect(observeScript(source + write + 'const n:number=saved(x);')).toMatchObject(early());
  expect(observeScript(source + write + 'const v=saved(x);const n:number=v;')).toMatchObject(early('RT_ASSIGNABILITY'));
  expect(observeScript(source + write + 'saved(x,1);')).toMatchObject(early());
  const loop = 'let out="";for(let i=0;i<2;i++){if(i){' + direct + 'out=saved(x)+"/"+n;}' + write + '}out;';
  expect(evaluated(source + loop)).toBe('s/1');
});

test('order the lookup before the arguments even when a later call reads the new value', () => {
  const source = group + 'function change(){' + write + 'return x;}';
  expect(evaluated(source + 'const s:string=pick(change());' + direct + 's+"/"+n;')).toBe('s/1');
  expect(observeScript(source + 'const n:number=pick(change());')).toMatchObject(runtime('no overload'));
  expect(observeScript(group + 'const n:number=pick((globalThis.pick=k=>1,"v"));')).toMatchObject(early());
  expect(observeScript(group + direct + write)).toMatchObject(early());
});

test('runtime dispatch retains the receiving context after a possible or actual replacement', () => {
  expect(observeScript(group + 'globalThis.pick=pick;' + direct)).toMatchObject(runtime('no overload'));
  expect(observeScript(group + 'const b:any=false;if(b){' + write + '}' + direct)).toMatchObject(runtime('no overload'));
  const next = 'function choose(k:string):number{return 9;}function choose(k:string):boolean{return true;}';
  expect(evaluated(group + next + 'globalThis.pick=choose;' + direct + inspect)).toBe('number/9');
  const tied = text + 'function pick(k:string):boolean{return true;}';
  expect(observeScript(tied + 'pick("v");')).toMatchObject(early('RT_AMBIGUOUS_CALL'));
  expect(evaluated(tied + write + 'String(pick("v"));')).toBe('1');
});

test('placement, names and entry checks belong to the actual callee', () => {
  const source = group + 'globalThis.pick=renamed=>1;';
  expect(evaluated(source + 'String(pick(renamed:x));')).toBe('1');
  expect(observeScript(source + 'pick(k:x);')).toMatchObject(runtime('no parameter named'));
  expect(observeScript(group + write + 'pick(unknown:x);')).toMatchObject(runtime('no parameter named'));
  const typed = group + 'globalThis.pick=(n:number):number=>n;';
  expect(evaluated(typed + 'String(pick(2));')).toBe('2');
  expect(observeScript(typed + 'pick(false);')).toMatchObject(runtime('not assignable'));
  expect(observeScript(group + write + 'pick(...1);')).toMatchObject(early('RT_ITERABLE_REQUIRED'));
  expect(observeScript(group + 'globalThis.pick=1;' + direct)).toMatchObject(runtime('not a function'));
});

test('an annotated copy acquires its own checked view on either side of a write', () => {
  const view = 'const f:(k:string)=>string=pick;';
  for (const init of [view + write, write + view]) {
    expect(observeScript(group + init + 'f(1);')).toMatchObject(early('RT_ASSIGNABILITY'));
    expect(observeScript(group + init + 'const n:number=f("v");')).toMatchObject(early('RT_ASSIGNABILITY'));
  }
  const numberView = 'const f:(k:string)=>number=pick;';
  expect(observeScript(group + numberView + write)).toMatchObject(early('RT_ASSIGNABILITY'));
  expect(evaluated(group + write + numberView + 'const n:number=f("v");' + inspect)).toBe('number/1');
  expect(observeScript(group + 'pick=k=>1;')).toMatchObject(early('RT_ASSIGNABILITY'));
});

test('local, shadowed and Module names stay separate from the global property', async () => {
  expect(observeScript('function run(){' + group + write + direct + '}run();')).toMatchObject(early());
  expect(observeScript(group + 'function set(){const globalThis={};' + write + '}set();' + direct)).toMatchObject(early());
  expect(await observeModuleGraph({ main: group + write + direct }))
    .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { code: 'RT_CALL_ARGUMENT' } });
});

test('the old formal cannot change literal construction for the replacement', () => {
  const wide = 'function pick(x:uint64,k:string):string{return String(x);}function pick(x:boolean,k:boolean):string{return "b";}';
  const change = 'globalThis.pick=(x,k)=>String(x);const late=pick;';
  const args = '(9007199254740993,k)';
  expect(evaluated(wide + inputs + 'const saved=pick;' + change + 'saved' + args + '+"/"+pick' + args + '+"/"+late' + args + ';'))
    .toBe('9007199254740993/9007199254740992/9007199254740992');
});

test('other properties and a possible implicit conversion do not themselves replace a group', () => {
  for (const other of ['globalThis.other=1;', 'Reflect.set(globalThis,"other",1);', 'String(x);', 'uint8(2);', 'pick(k:x);']) {
    expect(observeScript(group + other + direct)).toMatchObject(early());
  }
});

test('a replacement can require a live reference and writes through the supplied slot', () => {
  const source = group + 'globalThis.pick=function(ref n:uint8):uint8{n++;return n;};let i:uint8=1;';
  expect(evaluated(source + 'String(pick(ref i))+"/"+i;')).toBe('2/2');
  expect(observeScript(source + 'pick(i);')).toMatchObject(runtime('requires a ref argument'));
  const expire = 'let hits=0;globalThis.pick=function(ref n:uint8,k:any){hits++;n++;return n;};'
    + 'let a:[].<uint8>=[1];let out="";try{out=String(pick(ref a[0],(a.reserve(64),x)));}catch(e){out=e.name;}out+"/"+hits;';
  expect(evaluated(group + expire)).toBe('TypeError/0');
});

test('named arguments keep evaluation order and the final occurrence reaches the actual function', () => {
  const source = 'let log="";globalThis.pick=k=>{log+="c";return k;};'
    + 'const n:number=pick(k:(log+="a",2),k:(log+="b",3));log+"/"+n;';
  expect(evaluated(group + source)).toBe('abc/3');
});

test('a writable property can lose a single or generic declaration too', () => {
  expect(evaluated(text + write + 'String(pick(1));')).toBe('1');
  const generic = 'function pick<T:type>(k:T):string{return "s";}';
  expect(evaluated(generic + write + 'const n:number=pick("v");' + inspect)).toBe('number/1');
  expect(observeScript(group + write + 'const f:=pick;')).toMatchObject(early('RT_DECLARATION_INFERENCE'));
});

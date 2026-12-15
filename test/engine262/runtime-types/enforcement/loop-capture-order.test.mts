import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript, settledAfterJobs } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-elision-stability. Compare the capture with the effect, independently
// of when the captured implementation is used and what dispatch returns.
const declared = 'function f():string{return "old";}';
const replace = 'globalThis.f=()=>1;';
const loop = 'for(let i=0;i<2;i++)';
const writeLoop = loop + '{' + replace + '}';
const read = 'const n:number=f();';
const helper = 'function read(){' + read + 'return n;}';
const early = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' } };
const overloads = 'function pick(k:string):string{return "s";}function pick(k:boolean):boolean{return k;}'
  + 'function show<T:type>(v:T):string{return String(T);}const saved=pick;const k:any="v";const x:any=k;';

test.each([
  ['counted', loop, ''],
  ['for-of', 'for(const k of [0])', ''],
  ['for-in', 'for(const k in {a:1})', ''],
  ['while', 'while(true)', ''],
  ['do-while', 'do', 'while(false);'],
  ['nested', 'for(let i=0;i<1;i++){for(const k of [1])', '}'],
  ['inside a helper', 'function run(){' + loop, '}run();'],
])('the overload captured before %s retains the union and dispatches once', (_, head, tail) => {
  const start = overloads + 'let result="";' + head + '{const v=saved(x);';
  expect(evaluated(start + 'result+=v+"/"+show(v);break;}' + tail + 'result;'))
    .toBe('s/boolean | string');
  expect(observeScript(start + 'const s:string=v;break;}' + tail)).toMatchObject(early);
});

test.each([
  ['before another statement', read + writeLoop],
  ['inside the loop', 'const saved=f;' + loop + '{' + replace + 'const n:number=saved();}'],
  ['after the loop', 'const saved=f;' + writeLoop + 'const n:number=saved();'],
  ['separate loop', 'const saved=f;' + writeLoop + loop + '{const n:number=saved();}'],
  ['opaque call', 'const saved=f;' + loop + '{unknown();const n:number=saved();}'],
  ['saved in a loop head', 'for(const saved=f;true;){' + replace + 'const n:number=saved();break;}'],
  ['first declarator captures before next', 'for(const saved=f,a=(globalThis.f=()=>1);true;){const n:number=saved();break;}'],
  ['lexical initializer', 'for(const n:number=f();false;){' + replace + '}'],
  ['var initializer', 'for(var n:number=f();false;){' + replace + '}'],
  ['expression initializer', helper + 'for(read();false;){' + replace + '}'],
  ['callee in the initializer', 'function once(){' + read + replace + '}for(once();false;){}'],
  ['caller before a loop', helper + 'read();' + writeLoop],
  ['loop in a caller', helper + 'function run(){read();' + writeLoop + '}run();'],
  ['repeated calls before a later write', helper + 'function run(){for(let i:number=0;i<2;i++){read();}' + replace + '}run();'],
  ['two calls before a later write', helper + 'function run(){read();read();' + replace + '}run();'],
  ['initializer in a caller', helper + 'function run(){for(read();false;){' + replace + '}}run();'],
  ['loop before a later write in one invocation', 'function run(){for(let i:number=0;i<2;i++){' + read + '}' + replace + '}run();'],
  ['for-of source before target', 'const o={};function key(){' + replace + 'return "p";}' + helper + 'for(o[key()] of [read()]){}'],
  ['for-in source before target', 'const o={};function key(){' + replace + 'return "p";}' + helper + 'for(o[key()] in {p:read()}){}'],
  ['for-await source', helper + 'async function run(){for await(const x of [read()]){' + replace + '}}run();'],
  ['generator parameter', 'function* g(n:number=f()){yield n;}const it=g();' + writeLoop],
])('a completed read retains its result evidence, %s', (_, body) => {
  expect(observeScript(declared + body)).toMatchObject(early);
});

test.each([
  ['prior replacement', replace + 'const saved=f;' + loop + '{const n:number=saved();result=n;}'],
  ['replacement before loop head', replace + 'for(const saved=f;true;){const n:number=saved();result=n;break;}'],
  ['saved after a previous declarator', 'for(const a=(globalThis.f=()=>1),saved=f;true;){const n:number=saved();result=n;break;}'],
  ['inner head after previous iteration', loop + '{for(const saved=f;true;){if(i){const n:number=saved();result=n;}' + replace + 'break;}}'],
  ['earlier declarator', 'for(const a=(globalThis.f=()=>1),n:number=f();true;){result=n;break;}'],
  ['capture after loop', writeLoop + 'const saved=f;const n:number=saved();result=n;'],
  ['same loop', loop + '{const saved=f;if(i){const n:number=saved();result=n;}' + replace + '}'],
  ['inner initializer', loop + '{for(const n:number=i?f():1;true;){if(i)result=n;' + replace + 'break;}}'],
  ['inner iterable', loop + '{for(const v of [i?read():0]){result=v;' + replace + '}}'],
  ['loop test', 'let i:number=0;for(;(i?result=read():0),i<1;i++){' + replace + '}'],
  ['loop update', 'for(let i:number=0;i<1;result=read(),i++){' + replace + '}'],
  ['repeated while test', 'let i:number=0;while((i?result=read():0),i<1){i++;' + replace + '}'],
  ['do-while test', 'do{' + replace + '}while((result=read()),false);'],
  ['source before target', 'const o={};for(o[result=read()] of (globalThis.f=()=>1,[0])){}'],
  ['iteration target', 'const o={};function key(){' + replace + 'return "p";}for(o[key()] of [0]){result=read();}'],
  ['in a repeated caller', 'function run(){' + loop + '{if(i)result=read();' + replace + '}}run();'],
  ['iteration protocol', 'const xs={[Symbol.iterator](){' + replace + 'return [0][Symbol.iterator]();}};for(const x of xs){result=read();}'],
  ['invocation after loop', writeLoop + 'result=read();'],
  ['multiple call sites', 'if(false)read();' + writeLoop + 'result=read();'],
  ['caller argument', 'function run(){return read(globalThis.f=()=>1);}result=run();'],
  ['caller loop', 'function run(){' + writeLoop + 'return read();}result=run();'],
  ['inner invocation writes before the outer read', 'function run(first){if(first){run(false);' + read + 'return n;}' + replace + '}result=run(true);'],
  ['mutual recursion', 'function back(){run(false);}function run(first){if(first){back();' + read + 'return n;}' + replace + '}result=run(true);'],
  ['recursive call', 'function run(first){if(!first)return read();' + replace + 'return run(false);}result=run(true);'],
  ['nested calls', 'function via(){return read();}function run(){' + writeLoop + 'return via();}result=run();'],
  ['earlier sibling call', 'function write(){' + replace + '}function run(){write();return read();}result=run();'],
  ['generator creation', 'function* g(){' + read + 'yield n;}const it=g();' + writeLoop + 'result=it.next().value;'],
  ['helper at first resume', 'function* g(){yield read();}const it=g();' + writeLoop + 'result=it.next().value;'],
  ['later resume', 'function* g(){yield 0;yield read();}const it=g();it.next();' + writeLoop + 'result=it.next().value;'],
  ['instance initializer', 'class C{n:number=f();}' + writeLoop + 'result=new C().n;'],
])('a possible earlier write reaches the read, %s', (_, body) => {
  expect(evaluated(declared + helper + 'let result=0;' + body + 'String(result);')).toBe('1');
});

test('a captured overload and the mutable global can dispatch differently in the same loop', () => {
  const body = 'let result="";' + loop + '{if(i){const v=saved(x);const current=pick(x);const n:number=current;result=v+"/"+show(v)+"/"+n;}globalThis.pick=()=>1;}';
  expect(evaluated(overloads + body + 'result;')).toBe('s/boolean | string/1');
});

test('generator body entry can follow a write even without a loop', () => {
  expect(evaluated(declared + 'function* g(){' + read + 'yield n;}const it=g();' + replace + 'String(it.next().value);')).toBe('1');
});

test('a suspension in a caller separates a helper read from the initial call', () => {
  expect(settledAfterJobs(declared + helper + 'async function run(){await 0;return read();}run().then(v=>globalThis.settled=v);' + writeLoop)).toBe('1');
});

test('a previous Script can write through an opaque call in an earlier iteration', () => {
  expect(evaluatedSequence(['function change(){globalThis.f=()=>1;}',
    declared + helper + 'let result=0;' + loop + '{if(i)result=read();change();}String(result);'])).toBe('1');
});

test('a module binding remains distinct from the global property in a loop', async () => {
  expect(await observeModuleGraph({ main: declared + loop + '{' + replace + read + '}' }))
    .toMatchObject({ status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError', diagnostic: early.diagnostic });
});

test('a caller conversion can change the instance test before a value is forwarded', async () => {
  const main = 'class C{}let calls=0;class S{operator C(){calls++;Object.defineProperty(C,Symbol.hasInstance,{value:()=>false});return new C();}}'
    + 'function f(x:C){if(x instanceof C)throw Error("stale");}function g(x:C){f(x);}const raw:any=new S();g(raw);if(calls!==1)throw Error("count");';
  expect(await observeModuleGraph({ main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
});

test('a repeated invocation still checks the receiving boundary', () => {
  // A try block around the declarations would change which f is replaced.
  expect(observeScript('function f():number{return 0;}function run(){' + read + 'globalThis.f=()=>"bad";}' + loop + '{run();}'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('an immutable callable copy cannot keep a reference live across reallocation', () => {
  expect(observeScript('const a:[].<uint8>=[1];let ref r=a[0];function f():uint8{return r;}const saved=f;'
    + loop + '{if(i){const n:uint8=saved();}a.reserve(64);}'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

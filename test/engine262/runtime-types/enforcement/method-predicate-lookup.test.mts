import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const base = 'class B{n(y:uint8):uint8 where y>3 where return>4{return y;}}';
const child = 'class D extends B{n(x:uint8):uint8 where return>0{return x;}}';
const classes = base + child;
const make = 'const d=new D();';
const typed = 'const d:D=new D();';
const write = 'D.prototype.n=x=>7;';
const call = 'd.n(2);';
const early = { phase: 'pre-evaluation', code: 'RT_WHERE_UNSATISFIED' };

function rejects(source: string) {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: early });
}

test.each([
  ['direct', write, 'new D().n(2)'],
  ['constructor alias', 'const C=D;' + write, 'new C().n(2)'],
  ['inferred instance', make + write, 'd.n(2)'],
  ['annotated instance', typed + write, 'd.n(2)'],
  ['base view', 'const d:B=new D();' + write, 'd.n(2)'],
  ['instance alias', typed + 'const a:any=d;a.n=x=>7;', 'd.n(2)'],
  ['prototype alias', make + 'const p={a:D.prototype};p.a.n=x=>7;', 'd.n(2)'],
  ['own shadow', make + 'Object.defineProperty(d,"n",{value:x=>7});', 'd.n(2)'],
  ['explicit receiver', make + 'Reflect.set({},"n",x=>7,d);', 'd.n(2)'],
  ['computed store', make + 'const k:any="n";D.prototype[k]=x=>7;', 'd["n"](2)'],
  ['descriptor table', make + 'Object.defineProperties(D.prototype,{n:{value:x=>7}});', 'd.n(2)'],
  ['assignment', make + 'Object.assign(D.prototype,{n:x=>7});', 'd.n(2)'],
  ['in receiver', make, '(D.prototype.n=x=>7,d).n(2)'],
  ['helper', make + 'function install(p){p.n=x=>7;}install(D.prototype);', 'd.n(2)'],
  ['in called body', make + 'function go(){return (D.prototype.n=x=>7,d).n(2);}', 'go()'],
  ['helper before body', make + 'function go(){return d.n(2);}' + write, 'go()'],
  ['constructor', make + 'class X{constructor(){' + write + '}}new X();', 'd.n(2)'],
  ['field initializer', make + 'class X{a=(D.prototype.n=x=>7,1);}new X();', 'd.n(2)'],
  ['inherited constructor', make + 'class X{constructor(){' + write + '}}class Y extends X{}new Y();', 'd.n(2)'],
  ['inherited field', make + 'class X{a=(D.prototype.n=x=>7,1);}class Y extends X{}new Y();', 'd.n(2)'],
  ['proxy write', make + 'const p=new Proxy(D.prototype,{});p.n=x=>7;', 'd.n(2)'],
  ['conversion', make + 'class X{constructor(n:number){' + write + '}}const x:X=1;', 'd.n(2)'],
])('%s reaches the replacement in Script and Module code', async (_, prefix, expression) => {
  const source = classes + prefix;
  expect(evaluated(source + expression + ';')).toBe('7');
  expect(await observeModuleGraph({ main: source + 'if(' + expression + '!==7)throw Error();' }))
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
});

test.each([
  call,
  call + write,
  'function never(){' + write + '}' + call,
  'function go(){' + call + write + '}go();',
  'function go(){' + call + '}go();' + write,
  'function set(p){p.n=x=>7;}' + call + 'set(d);',
  'd.n((D.prototype.n=x=>7,2));',
  'd.n((Object.defineProperty(D.prototype,"n",{value:x=>7}),2));',
  'const a=new D();Object.defineProperty(a,"n",{value:x=>7});' + call,
  'const a:D=new D();const other:any=a;other.n=x=>7;' + call,
  'Reflect.set(D.prototype,"n",x=>7,{});' + call,
  'class X{constructor(){const a:any=this;a.n=x=>7;}}new X();' + call,
  'D.prototype.m=x=>7;' + call,
  'B.prototype.n=x=>7;' + call,
  'Object.setPrototypeOf(D.prototype,{n:x=>7});' + call,
  '{class D{}' + write + '}' + call,
])('retain the single inherited entry for %s', async (body) => {
  const main = classes + make + body;
  rejects(main);
  expect(await observeModuleGraph({ main })).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: early });
});

test('a relink or store before the declaring prototype can hide an inherited method', () => {
  const source = base + 'class D extends B{}' + make;
  for (const effect of [write, 'B.prototype.n=x=>7;', 'Object.setPrototypeOf(D.prototype,{n:x=>7});']) {
    expect(evaluated(source + effect + call)).toBe('7');
  }
  expect(evaluated(classes + make + 'delete D.prototype.n;try{d.n(2);}catch(e){e.name;}')).toBe('TypeError');
});

test('a getter can return the original method with its inherited entry intact', async () => {
  const start = classes + make + 'let reads=0;const old=d.n;'
    + 'Object.defineProperty(D.prototype,"n",{get(){reads++;return old;}});';
  expect(evaluated(start + 'try{d.n(2);}catch(e){e.name+"/"+reads;}')).toBe('TypeError/1');
  const main = start + 'let error="";try{d.n(2);}catch(e){error=e.name;}if(error!=="TypeError"||reads!==1)throw Error();';
  expect(await observeModuleGraph({ main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
});

test('saved functions keep their own contracts on both sides of a property write', () => {
  const start = classes + make + 'const f=d.n;' + write + 'const g=d.n;';
  expect(evaluated(start + 'let r="";try{f.call(d,2);}catch(e){r=e.name;}r+"/"+g.call(d,2);')).toBe('TypeError/7');
  expect(observeScript(start + 'g(2);')).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_THIS_REQUIRED' } });
});

test('a later partial attaches to the saved method even after an ordinary write', () => {
  const source = 'class B{}function add(P){partial class P{n(y:uint8):uint8 where y>3{return y;}}}'
    + child + make + 'const f=d.n;' + write + 'add(B);let r="";try{f.call(d,2);}catch(e){r=e.name;}r+"/"+d.n(2);';
  expect(evaluated(source)).toBe('TypeError/7');
});

test('the actual function enforces its own entry and result, including the timing of body effects', () => {
  const start = classes + typed + 'let calls=0;D.prototype.n=function(x:uint8):uint8 ';
  const end = '{calls++;return x;};try{d.n(2);}catch(e){e.name+"/"+calls;}';
  expect(evaluated(start + 'where x>6' + end)).toBe('TypeError/0');
  expect(evaluated(start + 'where return>9' + end)).toBe('TypeError/1');
  expect(evaluated(classes + typed + 'D.prototype.n=x=>1;' + call)).toBe('1');
  expect(observeScript(classes + typed + 'D.prototype.n=x=>"bad";const y:uint8=d.n(2);'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test.each([
  ['d.n("s");', 'RT_ASSIGNABILITY'],
  ['const y:string=d.n(2);', 'RT_ASSIGNABILITY'],
  ['d.n(q:2);', 'RT_NAMED_ARGUMENT'],
])('the annotated member still checks %s', (body, code) => {
  expect(observeScript(classes + typed + write + body)).toMatchObject({ bodyEntered: false, diagnostic: { phase: 'static', code } });
});

test('independently written entry predicates and the override itself are still checked', () => {
  rejects(classes + 'interface I{n(x:uint8):uint8 where x>3;}function use(d:I){return d.n(2);}' + write + 'use(new D());');
  rejects(classes + 'const d:{n(x:uint8):uint8 where x>3;}=new D();' + write + call);
  rejects('abstract class B{abstract n(y:uint8):uint8 where y>3;}class D extends B{n(x:uint8):uint8{return x;}}'
    + 'const d:B=new D();' + write + call);
  expect(observeScript(base + child.replace('where return>0', 'where x>4') + write))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_INHERITED_CONTRACT' } });
});

test('static, private, ordinary and specialized methods have separate lookup paths', async () => {
  const statics = classes.replaceAll('{n(', '{static n(');
  expect(await observeModuleGraph({ main: statics + 'D.n=x=>7;if(D.n(2)!==7)throw Error();' })).toMatchObject({ status: 'fulfilled' });
  expect(await observeModuleGraph({ main: statics + write + 'D.n(2);' })).toMatchObject({ status: 'rejected', diagnostic: early });
  rejects('class D{#n(x:uint8):uint8 where x>3{return x;}test(){return this.#n(2);}}' + write + 'new D().test();');
  const single = 'class D{n(x:uint8):uint8 where x>3{return x;}}' + make;
  rejects(single + call);
  expect(evaluated(single + write + call)).toBe('7');
  const generic = 'class D{n<N:uint8>():uint8 where N>3{return N;}}' + make;
  rejects(generic + 'd.n.<2>();');
  const installed = generic + 'D.prototype.n=function<N:uint8>(){return 7;};';
  expect(evaluated(installed + 'd.n.<2>();')).toBe('7');
  expect(evaluated(installed + 'function go<N:uint8>(){return d.n.<N>();}go.<2>();')).toBe('7');
});

test('lookup and invocation leave reference liveness observable', () => {
  const start = classes + make + 'const a:[].<uint8>=[1];let ref r=a[0];let calls=0;';
  const getter = 'Object.defineProperty(d,"n",{get(){a.pop();return x=>{calls++;return 7;};}});';
  expect(evaluated(start + getter + 'try{d.n(r);}catch(e){e.name+"/"+calls;}')).toBe('TypeError/0');
  const body = 'D.prototype.n=function(x){a.pop();return 7;};const y=d.n(2);';
  expect(evaluated(start + body + 'try{String(r);}catch(e){e.name+"/"+y;}')).toBe('TypeError/7');
});

test('a later Script sees a prior instance, its current descriptors and new writes', () => {
  const start = classes + make;
  expect(evaluatedSequence([start + '"ready";', write + call])).toBe('7');
  expect(evaluatedSequence([start + write + '"ready";', call])).toBe('7');
  const getter = 'let reads=0;Object.defineProperty(d,"n",{get(){reads++;return x=>7;}});';
  expect(evaluatedSequence([start + getter + '"ready";', 'd.n(2)+"/"+reads;'])).toBe('7/1');
});

const lib = base + 'export ' + child;
const use = 'import {D} from "lib";';
const invoke = 'if(new D().n(2)!==7)throw Error();';

test.each<Record<string, string>>([
  { lib: lib + write, main: use + 'const C=D;' + invoke.replace('new D', 'new C') },
  { lib, main: use + write + invoke },
  { lib, bridge: 'export {D} from "lib";', main: 'import {D} from "bridge";' + write + invoke },
  { lib, effect: use + write, main: use + 'import "effect";' + invoke },
])('linked module replacement in $main', async (sources) => {
  const result = await observeModuleGraph(sources);
  expect(result.status).toBe('fulfilled');
  expect(result.bodyEntries).toEqual(Object.keys(sources));
});

test.each([
  ['', ''],
  ['', write],
  ['D.prototype.m=x=>7;', ''],
])('a stable imported method keeps the early error across %s and %s', async (before, after) => {
  expect(await observeModuleGraph({ lib, main: use + before + invoke + after }))
    .toMatchObject({ status: 'rejected', bodyEntries: ['lib'], diagnostic: early });
});

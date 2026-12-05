import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const base = 'class B{}';
const derived = 'class D extends B{n(i:uint8):string{return "own";}static s(i:uint8):string{return "static";}'
  + 'via(){return super.n("s");}}';
const extend = 'partial class B{n(word:string):string{return "base";}static s(word:string):string{return "added";}}';
const capture = 'const d=new D(),{n:saved}=d,bound=saved.bind(d),old=Reflect.typeOf(saved),keys=new Map([[saved,1]]);';

for (const order of ['early', 'late']) {
  test(order + ' publication agrees across fresh, saved, bound, super and named calls', () => {
    const setup = order === 'early' ? base + extend + derived + capture : base + derived + capture + extend;
    expect(evaluated(setup + '[d?.n("s"),d.n(word:"s"),saved.call(d,"s"),bound("s"),d.via(),D.s(word:"s"),'
      + 'saved===d.n,keys.get(d.n),old===Reflect.typeOf(saved)].join("/");'))
      .toBe('base/base/base/base/base/added/true/1/' + (order === 'early'));
  });
}

test('callable admission and reflected snapshots agree with current membership', () => {
  expect(evaluated('type Text=(this:any,x:string)=>string;' + base + derived + capture
    + 'function accept(value:any){const cb:Text=value;return cb.call(d,"s");}'
    + 'let why;try{accept(saved);}catch(e){why=e.name;}' + extend + 'const after=Reflect.typeOf(saved);'
    + '[why,accept(saved),old===after,after===Reflect.typeOf(d.n),Reflect.isAssignable(old,type Text),'
    + 'Reflect.isAssignable(after,type Text)].join("/");')).toBe('TypeError/base/false/true/false/true');
});

test('a narrower admitted arm may change the result within the saved promise', () => {
  const setup = 'class Animal{}class Dog extends Animal{}class B{}class D extends B{n(a:Animal):number{return 7;}}'
    + 'const d=new D(),cb:(this:any,x:Animal)=>number=d.n;';
  expect(evaluated(setup + 'partial class B{n(x:Dog):number{return 8;}}'
    + '[cb.call(d,new Dog()),cb.call(d,new Animal()),d.n(new Dog())].join("/");')).toBe('8/7/8');
  expect(observeScript(setup + 'partial class B{n(x:Dog):string{return "wrong";}}'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('a single generator retains its kind, source and both generator result prototypes', () => {
  const group = 'class D extends B{*n(x:uint8){yield x;}}';
  const part = 'partial class B{*n(x:string){yield x;}}';
  for (const setup of [base + part + group + capture, base + group + capture + part]) {
    expect(evaluated(setup + 'const a=saved.call(d,2),b=bound("s");[Object.getPrototypeOf(saved).constructor.name,'
      + 'String(saved).includes("yield x"),Object.getPrototypeOf(a)===saved.prototype,'
      + 'Object.getPrototypeOf(b)===B.prototype.n.prototype,a.next().value,b.next().value].join("/");'))
      .toBe('GeneratorFunction/true/true/true/2/s');
  }
});

test('first publication preserves locked descriptors, bound length and the derived property', () => {
  const group = 'class D extends B{n(x:uint8,y:uint8):string{return "two";}}';
  expect(evaluated(base + extend + group + 'D.prototype.n.length;')).toBe('1');
  expect(evaluated(base + group + capture + 'Object.defineProperty(saved,"length",{value:41});Object.freeze(saved);'
    + 'Object.freeze(D.prototype);const src=String(saved);' + extend + 'const p=Object.getOwnPropertyDescriptor(D.prototype,"n");'
    + '[saved===p.value,p.writable,p.configurable,saved.length,bound.length,saved.name,String(saved)===src,bound("ok")].join("/");'))
    .toBe('true/false/false/41/2/n/true/base');
});

test('the chosen body receives the caller receiver and a recursive call dispatches again', () => {
  expect(evaluated('class B{#v=3;read(){return this.#v;}}class D extends B{#d=4;n(x:uint8):number{return x===0?this.#d:this.n(x-1);}}'
    + 'const d=new D(),f=d.n;partial class B{n(x:string):number{return this.read();}}'
    + 'let why;try{f.call({},"s");}catch(e){why=e.name;}[f.call(d,2),f.call(d,"s"),why].join("/");')).toBe('4/3/TypeError');
});

test('registration uses the Symbol identity and only the matching application', () => {
  expect(evaluated('const sym=Symbol("n"),other=Symbol("n");class B<T:type>{}function derive(P){return class extends P{[sym](i:uint8):string{return "D";}};}'
    + 'const D=derive(B.<string>),E=derive(B.<boolean>),d=new D(),e=new E(),f=d[sym],g=e[sym];'
    + 'function add(T){partial class T<string>{[other](x:boolean):string{return "other";}[sym](x:string):string{return "yes";}}}'
    + 'add(B);let wrongKey,wrongClass;try{f.call(d,true);}catch(e){wrongKey=e.name;}try{g.call(e,"s");}catch(e){wrongClass=e.name;}'
    + '[f.call(d,"s"),wrongKey,wrongClass,f===d[sym]].join("/");')).toBe('yes/TypeError/TypeError/true');
});

test('a Proxy in the method home chain masks a group without invoking a trap', () => {
  expect(evaluated(base + derived + capture + extend + 'const first=bound("s");let count=0;'
    + 'const p=new Proxy(B.prototype,{get(t,k){count++;return t[k];},getPrototypeOf(t){count++;return Object.getPrototypeOf(t);}});'
    + 'Object.setPrototypeOf(D.prototype,p);let why;try{bound("s");}catch(e){why=e.name;}[first,why,count].join("/");'))
    .toBe('base/TypeError/0');
});

test('a failed class retains the inherited group it could already call', () => {
  const setup = 'class Animal{}class Dog extends Animal{}class Root{}class Mid extends Root{n(x:string):string{return "mid";}}'
    + 'function add(T){partial class T{n(x:Dog):string{return "new";}}}let saved,obj,why;'
    + 'function make(P){return class extends P{n(a:Animal):number{return 7;}static{saved=this.prototype.n;obj=Object.create(this.prototype);';
  const observe = 'const mid:any=new Mid();[why,saved.call(obj,new Dog()),saved.call(obj,"s"),mid.n(new Dog())].join("/");';
  expect(evaluated(setup + 'throw Error("stop");}};}try{make(Mid);}catch(e){why=e.name;}add(Root);' + observe)).toBe('Error/7/mid/new');
  expect(evaluated(setup + 'add(Root);}};}try{make(Mid);}catch(e){why=e.name;}' + observe)).toBe('TypeError/7/mid/new');
});

test('a partial installed by a static block becomes callable on successful class completion', () => {
  expect(evaluated(base + 'function add(T){partial class T{n(x:string):string{return "B";}}}let saved,first;'
    + 'function make(P){return class extends P{n(x:uint8):string{return "D";}static{saved=this.prototype.n;add(P);'
    + 'try{first=saved.call(this.prototype,"s");}catch(e){first=e.name;}}};}const D=make(B),d=new D();'
    + '[first,saved.call(d,"s"),saved===d.n].join("/");')).toBe('TypeError/B/true');
});

const sources = {
  lib: 'export class B{}',
  derived: 'import {B} from "lib";export ' + derived + 'export const d=new D(),{n:saved}=d,bound=saved.bind(d);',
  bridge: 'export {D,d,saved,bound} from "derived";',
  extension: 'import {B as Target} from "lib";' + extend.replace('class B', 'class Target'),
  main: 'import {D,d,saved,bound} from "bridge";if([d.n("s"),saved.call(d,"s"),bound("s"),D.s("s"),saved===d.n].join("/")'
    + '!== "base/base/base/added/true")throw Error("dispatch");',
};

for (const first of ['extension', 'derived']) {
  test(first + ' first across separately evaluated and re-exported Modules', async () => {
    const second = first === 'extension' ? 'derived' : 'extension';
    const observations = await observeModuleSequence(sources, [first, second, 'main']);
    expect(observations.map(({ status, bodyEntries }) => [status, bodyEntries])).toEqual([
      ['fulfilled', ['lib', first]], ['fulfilled', [second]], ['fulfilled', ['bridge', 'main']],
    ]);
  });
}

test('a later consumer distinguishes a module that threw before registration from one that threw afterward', async () => {
  const main = 'import {d} from "derived";if(d.n("s")!=="base")throw Error("result");';
  for (const reached of [false, true]) {
    const part = extend.replace('class B', 'class Target');
    const extension = 'import {B as Target} from "lib";' + (reached ? part : '') + 'throw Error("abort");' + (reached ? '' : part);
    const [, failed, consumer] = await observeModuleSequence({ ...sources, extension, main }, ['derived', 'extension', 'main']);
    expect(failed).toMatchObject({ status: 'rejected', bodyEntries: ['extension'], errorClass: 'Error' });
    expect(consumer).toMatchObject(reached ? { status: 'fulfilled', bodyEntries: ['main'] }
      : { status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-assignability' } });
  }
});

test('async and async generator calls produce the carrier of the selected body', async () => {
  for (const generator of [false, true]) {
    const head = generator ? 'async *n' : 'async n';
    const body = generator ? 'yield x;' : 'return x;';
    const main = base + 'class D extends B{' + head + '(x:uint8){' + body + '}}const d=new D(),f=d.n;'
      + 'partial class B{' + head + '(x:string){' + body + '}}const a=f.call(d,2),b=f.call(d,"s");'
      + (generator ? 'if(Object.getPrototypeOf(a)!==f.prototype||Object.getPrototypeOf(b)!==B.prototype.n.prototype'
        + '||(await a.next()).value!=2||(await b.next()).value!=="s")throw Error("generator");'
        : 'if((await a)!=2||(await b)!=="s")throw Error("promise");');
    expect((await observeModuleSequence({ main }, ['main']))[0]).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
  }
});

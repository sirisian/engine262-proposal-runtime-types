import { expect, test } from 'vitest';
import { evaluated } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

for (const side of ['', 'static ']) {
  const label = side ? 'static' : 'instance';
  const owner = side ? 'Base' : 'Base.prototype';
  const receiver = side ? 'D' : 'new D()';
  test(label + ' computed partial checks the evaluated key and keeps the saved return promise', () => {
    const setup = 'class Animal{}class Dog extends Animal{}class Base{}'
      + 'function child(P){return class extends P{' + side + '[name](x:Animal):number{return 7;}};}'
      + 'const D=child(Base),d=' + receiver + ',saved=d[name];let decorators=0,observed,reason="ok";'
      + 'function tag(context){decorators++;}function key(){observed=Object.hasOwn(' + owner + ',"first");return name;}'
      + 'function install(T){partial class T{' + side + 'first(){} @tag ' + side + '[key()](x:Dog):string{return "dog";}}}'
      + 'try{install(Base);}catch(e){reason=e.name;}'
      + '[reason,decorators,observed,Object.hasOwn(' + owner + ',"first"),Object.hasOwn(' + owner + ',name),saved.call(d,new Dog())].join("/");';
    for (const name of ['"n"', 'Symbol("n")']) expect(evaluated('const name=' + name + ';' + setup)).toBe('TypeError/1/false/false/false/7');
  });
}

test('a second cached application can reject the whole partial while its key effects survive', () => {
  const source = 'class B<N:uint8>{}const A=B.<1>,C=B.<2>;let calls=0,seen=[],reason="ok";'
    + 'function key(){seen.push(Object.hasOwn(A.prototype,"fresh"));calls++;if(calls===2)throw Error("second");return "m";}'
    + 'function add(T){partial class T<_>{fresh(){}[key()](){}}}try{add(B);}catch(e){reason=e.name;}const Later=B.<3>;'
    + '[reason,calls,...seen,Object.hasOwn(A.prototype,"fresh"),Object.hasOwn(C.prototype,"fresh"),Object.hasOwn(Later.prototype,"fresh")].join("/");';
  expect(evaluated(source)).toBe('Error/2/false/false/false/false/false');
});

test('a class application materialized by a member name also receives the successful registration', () => {
  expect(evaluated('class B<N:uint8>{}const A=B.<1>;let calls=0,seen=[];'
    + 'function key(){calls++;const C=B.<2>;seen.push(Object.hasOwn(A.prototype,"m"));return "m";}'
    + 'function add(T){partial class T<_>{[key()](){return 1;}}}add(B);const C=B.<2>;'
    + '[calls,...seen,new A().m(),new C().m()].join("/");')).toBe('2/false/false/1/1');
});

test('a descendant formed in the computed key constrains registration', () => {
  expect(evaluated('class Animal{}class Dog extends Animal{}class Base{}let reason="ok";'
    + 'function child(P){return class extends P{n(x:Animal):number{return 7;}};}function key(){child(Base);return "n";}'
    + 'function add(T){partial class T{fresh(){}[key()](x:Dog):string{return "bad";}}}try{add(Base);}catch(e){reason=e.name;}'
    + '[reason,Object.hasOwn(Base.prototype,"fresh"),Object.hasOwn(Base.prototype,"n")].join("/");')).toBe('TypeError/false/false');
});

test('a nested registration keeps its method when the outer declaration conflicts or throws', () => {
  const setup = 'class B{}let reason="ok",seen;function inner(T){partial class T{clash(){return "inner";}}}'
    + 'function outer(T){partial class T{fresh(){}[key()](){return "outer";}}}';
  for (const [exit, why] of [['return "clash";', 'TypeError'], ['throw Error("key");', 'Error']]) {
    expect(evaluated(setup + 'function key(){inner(B);seen=Object.hasOwn(B.prototype,"fresh");' + exit + '}'
      + 'try{outer(B);}catch(e){reason=e.name;}[reason,seen,Object.hasOwn(B.prototype,"fresh"),new B().clash()].join("/");'))
      .toBe(why + '/false/false/inner');
  }
});

test('a throwing decorator leaves an independent write and withholds the operator and method', () => {
  expect(evaluated('class B{}const b:any=new B();let calls=0,seen,reason="ok";'
    + 'function fail(context){calls++;B.prototype.other=7;seen=Object.hasOwn(B.prototype,"first");throw Error("stop");}'
    + 'function add(T){partial class T{operator +(v:any):string{return "op";}first(){}@fail last(){}}}'
    + 'try{add(B);}catch(e){reason=e.name;}[reason,calls,seen,b.other,Object.hasOwn(B.prototype,"first"),Object.hasOwn(B.prototype,"last"),b+b==="op"].join("/");'))
    .toBe('Error/1/false/7/false/false/false');
});

test('a frozen typed prototype stays frozen through the key and publishes frozen descriptors', () => {
  expect(evaluated('value class B{x:uint8=1;}let seen;function key(){seen=Object.isFrozen(B.prototype);return "m";}'
    + 'function add(T){partial class T{[key()](){return this.x;}}}add(B);const b:any=new B(),d=Object.getOwnPropertyDescriptor(B.prototype,"m");'
    + '[seen,Object.isFrozen(B.prototype),b.m(),d.writable,d.configurable].join("/");')).toBe('true/true/1/false/false');
});

test('failed reflection and a successful retry agree with the installed overloads', () => {
  expect(evaluated('class B{}function key(){throw Error("key");}function failed(T){partial class T{m(x:string):string{return x;}[key()](){}}}'
    + 'try{failed(B);}catch(e){}let before;try{before=Reflect.getReflection.<Reflect.ClassMethod,B>("m").signatures.length;}catch(e){before="absent";}'
    + 'function name(){return "m";}function retry(T){partial class T{[name()](x:number):number{return x+1;}[name()](x:string):string{return x;}}}'
    + 'retry(B);const r=Reflect.getReflection.<Reflect.ClassMethod,B>("m"),b:any=new B();'
    + '[before,r.signatures.length,r.signatures[0].parameters[0].type===number,b.m(2),b.m("text")].join("/");')).toBe('absent/2/true/3/text');
});

test('staged closures keep the class home, private names, accessor pair and method kinds', () => {
  expect(evaluated('class A{method(){return "base";}}class B extends A{#field="private";}'
    + 'partial class B{read(){return super.method()+"/"+this.#field;}get m(){return this.read();}set m(x){this.written=x;}'
    + '*items(){yield this.read();}async later(){return 2;}}const b:any=new B();b.m="set";'
    + '[b.m,b.written,b.items().next().value,typeof b.later().then,Object.getOwnPropertyDescriptor(B.prototype,"read").enumerable].join("/");'))
    .toBe('base/private/set/base/private/function/false');
});

test('a forwarding constructor cannot register methods for the wrapped class', () => {
  const setup = 'class B{}let calls=0,reason="ok";function add(T){partial class T{first(){}static second(){}}}';
  for (const target of ['new Proxy(B,{defineProperty(t,k,d){calls++;return Reflect.defineProperty(t,k,d);}})',
    'new Proxy(B,{defineProperty(){calls++;return false;}})', 'B.bind(null)']) {
    expect(evaluated(setup + 'const T=' + target + ';' + (target.startsWith('B.bind') ? 'T.prototype=B.prototype;' : '')
      + 'try{add(T);}catch(e){reason=e.name;}[reason,calls,Object.hasOwn(B.prototype,"first"),Object.hasOwn(B,"second")].join("/");'))
      .toBe('TypeError/0/false/false');
  }
});

test('a refusal on the static side or inherited storage leaves a fresh prototype method absent', () => {
  expect(evaluated('class B{}let reason="ok";function key(){Object.preventExtensions(B);return "bar";}'
    + 'function add(T){partial class T{fresh(){}static [key()](){}}}try{add(B);}catch(e){reason=e.name;}'
    + '[reason,Object.isExtensible(B),Object.hasOwn(B.prototype,"fresh")].join("/");')).toBe('TypeError/false/false');
  expect(evaluated('class P{}P.prototype.item=7;class B extends P{}const raw:any=Object.create(B.prototype);const view:{item:number}=raw;'
    + 'function key(){return "item";}function add(T){partial class T{fresh(){}[key()](){}}}let reason="ok";try{add(B);}catch(e){reason=e.name;}'
    + '[reason,Object.hasOwn(B.prototype,"fresh"),view.item].join("/");')).toBe('TypeError/false/7');
});

test('an intrinsic indexed member respects length and previously acquired storage', () => {
  const add = 'function key(){return "31";}function add(T){partial class T{fresh(){}[key()](){}}}let why="ok";'
    + 'try{add(Array);}catch(e){why=e.name;}[why,Object.hasOwn(Array.prototype,"fresh"),Array.prototype.length].join("/");';
  expect(evaluated(add)).toBe('ok/true/32');
  expect(evaluated('Object.defineProperty(Array.prototype,"length",{writable:false});' + add)).toBe('TypeError/false/0');
  expect(evaluated('const raw:any=Array.prototype;const store:[].<number>=raw;' + add)).toBe('TypeError/false/0');
});

for (const first of ['derived', 'extension']) {
  test('independent module evaluations join computed keys when ' + first + ' executes first', async () => {
    const sources = {
      lib: 'export class Base{}export class Animal{}export class Dog extends Animal{}export const log=[];',
      derived: 'import {Base,Animal} from "lib";export class D extends Base{m(x:Animal):number{return 7;}}',
      extension: 'import {Base as Target,Dog,log} from "lib";function key(){log.push(Object.hasOwn(Target.prototype,"fresh"));return "m";}'
        + 'partial class Target{fresh(){}[key()](x:Dog):string{return "dog";}}',
      inspect: 'import {Base,log} from "lib";if(log.length!==1||log[0]!==false||Object.hasOwn(Base.prototype,"fresh")!=='
        + (first === 'extension') + ')throw Error("publication");',
    };
    const second = first === 'derived' ? 'extension' : 'derived';
    const results = await observeModuleSequence(sources, [first, second, 'inspect']);
    expect(results.map(({ status, bodyEntries, errorClass }) => [status, bodyEntries, errorClass])).toEqual([
      ['fulfilled', ['lib', first], undefined], ['rejected', [second], 'TypeError'], ['fulfilled', ['inspect'], undefined],
    ]);
  });
}

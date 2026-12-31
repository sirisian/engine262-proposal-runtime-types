import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const staticConflict = { errorClass: 'StaticTypeError', bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } };
const runtimeConflict = { errorClass: 'TypeError', bodyEntered: true };

for (const kind of ['field', 'getter']) {
  const getter = kind === 'getter';
  const member = (type: string) => getter ? 'get m():' + type + '{return value;}' : 'm:' + type + '=value;';
  const textMember = member('(x:string)=>string');
  const textFunction = 'const value=function(x:string):string{return x;};';

  test(kind + ' keeps ordinary property access, callable identity and the gradual input boundary', () => {
    const observedMember = getter ? 'get m():(x:string)=>string{trace+="G";return value;}' : textMember;
    for (const input of ['x:any', 'x']) {
      const source = 'class Dog{}let trace="";function argument(){trace+="A";return new Dog();}'
        + 'const value=function(x:string):string{trace+="B";return x;};class B{m(' + input + '):string{return "base";}}'
        + 'class D extends B{' + observedMember + '}const b:B=new D();const saved=b.m;const same=saved===b.m;'
        + 'trace="";let status;try{b.m(argument());}catch(e){status=e.name;}const rejected=trace;'
        + 'trace="";const ok=b.m(x:"ok"),again=saved.call(b,"again");[same,status,rejected,ok,again,trace].join("/");';
      expect(evaluated(source)).toBe('true/TypeError/' + (getter ? 'GA' : 'A') + '/ok/again/' + (getter ? 'GBB' : 'BB'));
    }
  });

  test(kind + ' must preserve a concrete grandparent overload alongside a gradual intermediate arm', () => {
    const start = 'class Dog{}class B{m(x:Dog):string{return "dog";}}class M extends B{m(x:any):string{return "fallback";}}'
      + textFunction + 'const erased:any=M;';
    for (const [base, conflict] of [['M', staticConflict], ['erased', runtimeConflict]] as const) {
      expect(observeScript(start + 'class D extends ' + base + '{' + textMember + '}')).toMatchObject(conflict);
    }
  });

  test(kind + ' can defer the whole read while a typed destination still checks the result', () => {
    const start = 'class Dog{}class Cat{}let calls=0;const value:any=function(x:any):Cat{calls++;return new Cat();};'
      + 'class B{m(x:any):Dog{return new Dog();}}class D extends B{' + member('any') + '}const b:B=new D();';
    expect(evaluated(start + 'const a:any=b.m(1);let why;try{const d:Dog=b.m(2);}catch(e){why=e.name;}'
      + 'b.m(3);[a instanceof Cat,why,calls].join("/");')).toBe('true/TypeError/3');
  });

  test(kind + ' retries an erased specialization without reading a getter or initializing the invalid class', () => {
    const observedMember = getter ? 'get m():(x:string)=>string{reads++;return value;}' : textMember;
    const start = 'let runs=0,reads=0;class Dog{}class B<T:type>{m(x:T):string{return "base";}}' + textFunction
      + 'class D<T:type> extends B.<T>{static{runs++;}' + observedMember + '}const A:any=D;';
    expect(observeScript(start + 'const bad=D.<Dog>;')).toMatchObject(staticConflict);
    expect(evaluated(start + 'let errors=0;for(let i=0;i<2;i++){try{const bad=A.<Dog>;}catch(e){if(e instanceof TypeError)errors++;}}'
      + 'const first=A.<string>,second=A.<string>;[errors,runs,reads,first===second].join("/");')).toBe('2/1/0/true');
  });

  test(kind + ' compares nominal types from the actual evaluation of the base class', () => {
    const factory = (name: string) => `function ${name}(){class Tag{}return {Tag,base:class{m(x:Tag):string{return "base";}}};}`;
    const start = factory('make') + factory('other')
      + 'const a=make(),b=make(),c=other();function apply<U:type>(base:any){const value:any=(x)=>"child";return class extends base{'
      + member('(x:U)=>string') + '};}';
    const use = 'const d=apply.<Tag>(a.base);"ready";';
    expect(evaluated(start + 'const Tag=a.Tag;' + use)).toBe('ready');
    // A type parameter names a class that can be made again by its declaration (#sec-dependent-result-instantiation).
    expect(evaluated(start + 'const Tag=b.Tag;' + use)).toBe('ready');
    expect(observeScript(start + 'const Tag=c.Tag;' + use)).toMatchObject(runtimeConflict);
  });

  test(kind + ' supplies the actual receiver to a function with an explicit this requirement', () => {
    const start = 'function make(){return Reflect.makeType({kind:"function",signatures:[{parameters:[],return:{type:type uint8},'
      + 'thisType:type {x:uint8}}]});}type Fn=make();const value=function(){return 1;};class B{m():uint8{return 1;}}const X:any=B;';
    for (const [base, conflict] of [['B', staticConflict], ['X', runtimeConflict]] as const) {
      expect(evaluated(start + 'class D extends ' + base + '{x:uint8=1;' + member('Fn') + '}"ok";')).toBe('ok');
      expect(observeScript(start + 'class D extends ' + base + '{x:string="s";' + member('Fn') + '}')).toMatchObject(conflict);
    }
  });

  test(kind + ' keeps method-local generic binders distinct from class arguments', () => {
    const start = 'class Dog{}class B<U:type>{m<T:type>(x:T,y:U):T{return x;}}'
      + 'const value:any=function<T:type>(x:T,y:string):T{return x;};class D<U:type> extends B.<U>{'
      + member('<V:type>(x:V,y:string)=>V') + '}const X:any=D;';
    expect(evaluated(start + 'const valid=D.<string>;"ok";')).toBe('ok');
    expect(observeScript(start + 'const bad=D.<Dog>;')).toMatchObject(staticConflict);
    expect(observeScript(start + 'const bad=X.<Dog>;')).toMatchObject(runtimeConflict);
    const plain = 'class B{m<T:type>(x:T):T{return x;}}' + textFunction;
    expect(observeScript(plain + 'class D extends B{' + textMember + '}')).toMatchObject(staticConflict);
  });

  test(kind + ' checks a source-visible base partial whichever declaration occurs first', () => {
    const start = 'class Dog{}class B{}' + textFunction;
    const child = 'class D extends B{' + textMember + '}';
    for (const derivedFirst of [false, true]) {
      const withPartial = (input: string) => {
        const partial = 'partial class B{m(x:' + input + '):string{return "base";}}';
        return start + (derivedFirst ? child + partial : partial + child) + '"ok";';
      };
      expect(observeScript(withPartial('Dog'))).toMatchObject(staticConflict);
      expect(evaluated(withPartial('string'))).toBe('ok');
      expect(evaluated(withPartial('any'))).toBe('ok');
    }
  });

  test(kind + ' rejects a later partial atomically and permits a compatible retry across modules', async () => {
    const modules = {
      lib: 'export class Dog{}export class B{}export let keys=0;export function key(){keys++;return "m";}',
      child: 'import {B} from "lib";' + textFunction + 'export class D extends B{' + textMember + '}export const d=new D(),saved=d.m;',
      bad: 'import {B,Dog,key} from "lib";partial class B{extra(){}[key()](x:Dog):string{return "bad";}}',
      check: 'import {B,keys} from "lib";import {d,saved} from "child";'
        + 'if("extra" in B.prototype||"m" in B.prototype||keys!==1||saved.call(d,"ok")!=="ok")throw Error("leak");',
      good: 'import {B} from "lib";partial class B{m(x:string):string{return "base";}}',
      main: 'import {B} from "lib";import {d,saved} from "child";const b:B=d;'
        + 'if(saved.call(d,"ok")!=="ok"||b.m("pass")!=="pass"||B.prototype.m.call(b,"x")!=="base")throw Error("retry");',
    };
    const order = ['lib', 'child', 'bad', 'check', 'good', 'main'];
    const results = await observeModuleSequence(modules, order);
    expect(results.map((step) => [step.status, step.bodyEntries, step.errorClass])).toEqual(
      order.map((name) => [name === 'bad' ? 'rejected' : 'fulfilled', [name], name === 'bad' ? 'TypeError' : undefined]));
  });
}

test('a setter-only property supplies undefined to a read and preserves ordinary JavaScript replacement', () => {
  const child = 'class D extends B{set m(x){}}"ready";';
  expect(evaluated('class B{m(x){return x;}}' + child)).toBe('ready');
  expect(observeScript('class B{m(x:any):string{return "base";}}' + child)).toMatchObject(staticConflict);
  expect(observeScript('class Base{m(x:any):string{return "base";}}const B:any=Base;' + child)).toMatchObject(runtimeConflict);
});

test('a getter contributed by a partial meets the base arm in either module order', async () => {
  for (const domain of ['string', 'Dog']) {
    const modules = {
      lib: 'export class Dog{}export class B{}',
      child: 'import {B} from "lib";export class D extends B{}',
      replace: 'import {D} from "child";partial class D{get m():(x:string)=>string{return (x:string):string=>x;}}',
      parent: 'import {B,Dog} from "lib";partial class B{m(x:' + domain + '):string{return "base";}}',
    };
    for (const first of ['replace', 'parent']) {
      const second = first === 'parent' ? 'replace' : 'parent';
      const results = await observeModuleSequence(modules, ['lib', 'child', first, second]);
      expect(results.slice(0, 3).map((step) => step.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
      if (domain === 'string') expect(results[3]).toMatchObject({ status: 'fulfilled', bodyEntries: [second] });
      else if (first === 'parent') expect(results[3]).toMatchObject({ status: 'rejected', bodyEntries: [],
        errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-inherited-contract' } });
      else expect(results[3]).toMatchObject({ status: 'rejected', bodyEntries: [second], errorClass: 'TypeError' });
    }
  }
});

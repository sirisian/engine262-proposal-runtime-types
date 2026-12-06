import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const caught = 'function read(f){try{return f();}catch(e){return e.name;}}';
const resultGroup = `
  m<_>(x:any):number where return>x { log+="B";return 9; }
  m<uint8>(x:any):number where return<x { log+="S";return 9; }`;

for (const [label, target] of [
  ['known', 'class Target extends Base{}'],
  ['factory', 'function make(P){return class extends P{};}const Target=make(Base);'],
]) {
  for (const side of ['', 'static ']) {
    test(label+' shorter '+side+'method retains only reached omission operands', () => {
      const receiver = side ? 'Target' : 'new Target()';
      expect(evaluated(`let log="";${caught}class Animal{}class Dog extends Animal{}
        class Base{${side}get active(){log+="G";return this.on;}
          ${side}m(x:Animal,n:number=8):number where if(this.active){return>n}{log+="B";return 9;}}
        ${target}const obj:any=${receiver},saved=obj.m,dog=new Dog();
        partial class Target{${side}m(x:Dog):number{log+="D";return 4;}}
        obj.on=false;const low=read(()=>obj.m(dog));obj.on=true;
        [low,read(()=>obj.m(x:dog)),read(()=>obj.m(dog,8)),saved.call(obj,dog),log].join("/");`))
        .toBe('4/TypeError/9/9/DGDGBGBG');
    });
  }
}

for (const [order, formation] of [
  ['base first', 'install(B);D=make(B);'],
  ['child first', 'D=make(B);install(B);'],
]) {
  test(order+' selects the previous specialization and preserves body identity', () => {
    expect(evaluated(`let log="";${caught}class B{}
      function install(P){partial class P{${resultGroup}}}
      function make(P){return class extends P{m<_>(x:any):number{log+="D";return 9;}};}
      let D;${formation}const v:any=new D(),fn=v.m.<uint8>;
      [read(()=>fn.call(v,0)),fn.call(v,12),v.m.<string>(0),read(()=>v.m.<string>(12)),fn===v.m.<uint8>,log].join("/");`))
      .toBe('TypeError/9/9/TypeError/true/DDDD');
  });

  test(order+' checks the actual intrinsic filter without calling another candidate', () => {
    for (const [domain, expected] of [['string', 'TypeError'], ['boolean', 'ok']]) {
      expect(evaluated(`let bodies=0;${caught}class B{}
        function install(P){partial class P{n(x:string):string{bodies++;return x;}}}
        function make(P){return class extends P{n<T:type>(x:T):number where Reflect.isAssignable(T,${domain}){bodies++;return 7;}};}
        let D;[read(()=>{${formation}return "ok";}),bodies].join("/");`)).toBe(expected+'/0');
    }
  });
}

test('a subclass interface claim constrains calls on its receiver', () => {
  expect(evaluated(`${caught}class Base{m(x:number):number{return 3;}}
    interface I{m(x:number):number where return>x;}
    class Child extends Base implements I{}class Sibling extends Base{}
    const f=Base.prototype.m;[new Base(),new Child(),new Sibling(),{}].map(o=>read(()=>f.call(o,4))).join("/");`))
    .toBe('3/TypeError/3/3');
});

test('a competing old arm cannot hide a uniquely admitted entry', () => {
  expect(evaluated(`${caught}class A{}class D extends A{}class Root{
      m(x:A):number{return 1;}m(x:string):number{return 2;}}
    function make(P){return class extends P{};}const T=make(Root);
    function add(P){partial class P{mark(){}m(x:D):number where x.ok{return 3;}}}
    [read(()=>{add(T);return "ok";}),Object.hasOwn(T.prototype,"mark")].join("/");`))
    .toBe('TypeError/false');
});

test('the old group uses its own named placement and the original argument effects', () => {
  expect(evaluated(`let log="";${caught}class Base{
    m<_>(a:number,b:number):number where return>a{return 9;}
    m<uint8>(a:number,b:number):number where return<a{return 9;}}
    class D extends Base{m<_>(b:number,a:number):number{log+="D";return 9;}}
    const v:any=new D();function a(x){log+=x;return x;}
    [v.m.<uint8>(a:a(12),b:a(0)),read(()=>v.m.<uint8>(a:a(0),b:a(12))),log].join("/");`))
    .toBe('9/TypeError/120D012D');
});

test('finite and sentinel iterators are consumed once by an inherited rest', () => {
  for (const [finish, expected] of [['return {done:true};','3/INNNND'], ['throw RangeError();','RangeError/INNNN']]) {
    expect(evaluated(`let log="";${caught}class B{m([...tail]:any):number where return===tail.length{return 3;}}
      class D extends B{m([q]:any):number{log+="D";return 3;}}
      const s={[Symbol.iterator](){log+="I";let i=0;return {next(){log+="N";if(++i===4){${finish}}return {value:i};},
        return(){log+="C";return {};}};}};const v:any=new D();[read(()=>v.m(s)),log].join("/");`))
      .toBe(expected);
  }
});

test('capture an iterator fallback before close when a later entry refuses', () => {
  for (const [formal, effects] of [['[q]:any','INKC'], ['whole:any','']]) {
    expect(evaluated(`let log="";${caught}Object.defineProperty(globalThis,"seed",{get(){log+="K";return 8;}});
      class B{m([v=seed]:any,ok:boolean):number where ok where return>v{return 9;}}
      class D extends B{m(${formal},ok:boolean):number{log+="D";return 4;}}
      const s={[Symbol.iterator](){log+="I";return {next(){log+="N";return {value:undefined};},return(){log+="C";return {};}};}};
      const d:any=new D();[read(()=>d.m(s,false)),log].join("/");`)).toBe('TypeError/'+effects);
  }
});

test('a general declaring pattern keeps computed keys, defaults and closure initialization order', () => {
  expect(evaluated(`let log="";${caught}class B{
      m(n:number,{[(log+="K","field")]:{v=()=>later}=(log+="F",{})}:any,later:number):number where return>v(){return 9;}}
    class D extends B{m(n:number,o:any,k:number):number{log+="D";return 4;}}
    const d:any=new D();[read(()=>d.m(1,{},7)),read(()=>d.m(1,{field:{v:()=>2}},7)),log].join("/");`))
    .toBe('TypeError/4/KFDKD');
});

test('a preceding published base member justifies a source diagnostic', () => {
  const result=observeScript('class B{}partial class B{m(x:string):string{return x;}}class D extends B{m(x:string):number{return 2;}}');
  expect(result).toMatchObject({bodyEntered:false,diagnostic:{rule:'rt-inherited-contract'}});
});

test('a shorter async method retains a separately declared factory default', async () => {
  const modules={base:`export class A{}export class Dog extends A{}export function base(n){return class{
      async m(x:A,k:number=n):Promise.<number> where return>k{await 0;return 9;}};}export const Parent=base(8);`,
    target:'import {Parent} from "base";function make(P){return class extends P{};}export const T=make(Parent);export const d:any=new T(),saved=d.m;',
    plugin:'import {Dog} from "base";import {T} from "target";partial class T{async m(x:Dog):Promise.<number>{await 0;return 4;}}',
    use:`import {Dog} from "base";import {d,saved} from "target";const dog=new Dog();let r;
      try{r=await d.m(dog);}catch(e){r=e.name;}if(r!=="TypeError"||(await saved.call(d,dog))!==9)throw Error(String(r));`};
  const steps=await observeModuleSequence(modules,['target','plugin','use']);
  expect(steps.map((step)=>step.status)).toEqual(['fulfilled','fulfilled','fulfilled']);
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const early = (rule: string) => ({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });

for (const side of ['instance', 'static']) {
  const prefix = side === 'static' ? 'static ' : '';
  const home = prefix ? 'Middle' : 'Middle.prototype';
  const receiver = prefix ? 'Target' : 'new Target()';
  const number = `${prefix}read(n:number):number { log+="N"; return n+4; }`;
  const string = `${prefix}read(s:string):string { log+="S"; return s+"!"; }`;
  const boolean = `${prefix}read(b:boolean):boolean { log+="B"; return !b; }`;
  const base = `let log=""; class Base { ${number} } class Middle extends Base {} const Target=Middle;`;

  test(side + ' first own ordinary overload keeps both call signatures and saved base functions', () => {
    const source = base + `const view=${receiver}, before:any=view.read;
      partial class Target { ${string} }
      const n:number=view.read(n:2), s:string=view.read(s:"q");
      let failure; try { before.call(view,"q"); } catch(e) { failure=e.name; }
      [Object.hasOwn(${home},"read"),before===view.read,before.call(view,1),n,s,failure,log].join("/");`;
    expect(evaluated(source)).toBe('true/false/5/6/q!/TypeError/NSN');
    for (const call of ['view.read(true)', 'view.read(other:2)', 'view.read(other:"q")']) {
      expect(observeScript(base + `partial class Target { ${string} } const view=${receiver}; ${call};`))
        .toMatchObject(early('rt-call-argument'));
    }
  });

  test(side + ' a partial can replace one arm, retain another and introduce a third', () => {
    const replacement = `${prefix}read(n:number):number { log+="P"; return super.read(n)+1; }`;
    const source = `let log=""; class Base { ${number} ${boolean} } class Middle extends Base {}
      const Target=Middle; partial class Target { ${replacement} ${string} }
      const v=${receiver}; [v.read(1),v.read(true),v.read("t"),log].join("/");`;
    expect(evaluated(source)).toBe('6/false/t!/PNBS');
  });

  test(side + ' an already-own descendant function sees a newly retained arm through its intermediate', () => {
    const source = base + `class Child extends Middle { ${boolean} }
      const v:any=${prefix ? 'Child' : 'new Child()'}, saved=v.read;
      function extend(K) { partial class K { ${string} } } extend(Middle);
      [saved===v.read,saved.call(v,2),saved.call(v,"x"),v.read(true),log].join("/");`;
    expect(evaluated(source)).toBe('true/6/x!/false/NSB');
  });

  test(side + ' incompatible ranked results and omitted-argument ambiguity diagnose the registration', () => {
    const animals = 'class Animal {} class Dog extends Animal {}';
    const compatible = `${animals} class Base { ${prefix}read(x:Animal):Animal { return x; } }
      class Middle extends Base {} const Target=Middle;
      partial class Target { ${prefix}read(x:Dog):Dog { return x; } }
      const view=${receiver}; [view.read(new Animal()).constructor.name,view.read(new Dog()).constructor.name].join("/");`;
    expect(evaluated(compatible)).toBe('Animal/Dog');
    const broad = 'read(x:Animal):number {return 5;}';
    const narrow = 'read(x:Dog):string {return "p";}';
    for (const [parent, part, rule] of [
      [broad,narrow,'rt-inherited-contract'], [narrow,broad,'rt-inherited-contract'],
      ['read(x?:string):string{return "a";}','read(x?:boolean):string{return "b";}','rt-overload-declaration'],
    ]) {
      const setup = `${animals} class Base {${prefix}${parent}} class Middle extends Base {}`;
      expect(observeScript(setup + `partial class Middle {${prefix}${part}}`)).toMatchObject(early(rule));
      expect(evaluated(setup + `function add(K) { partial class K {${prefix}tag(){} ${prefix}${part}} }
        let reason; try {add(Middle);} catch(e){reason=e.name;}
        [reason,Object.hasOwn(${home},"tag"),Object.hasOwn(${home},"read")].join("/");`)).toBe('TypeError/false/false');
    }
  });

  test(side + ' the first contribution occupies the key on each matching application', () => {
    const source = (prepare: string) => `let log=""; class A {${number}} class Family<T:type> extends A {}
      class Family<boolean> extends A {${number}} ${prepare}
      function add(K){partial class K<_>{${prefix}tag(){} ${string}}}
      let status;try{add(Family);status="ok";}catch(e){status=e.name;}
      function inspect(T){try{const Target=Family.<T>,v:any=${receiver};
        let s;try{s=v.read("x");}catch(e){s=e.name;}
        return [Object.hasOwn(${prefix ? 'Target' : 'Target.prototype'},"tag"),v.read(2),s].join(",");
      }catch(e){return e.name;}} [status,inspect(string),inspect(boolean),log].join("/");`;
    expect(evaluated(source('const one=Family.<string>,two=Family.<boolean>;')))
      .toBe('TypeError/false,6,TypeError/false,6,TypeError/NN');
    for (const prepare of ['', 'const one=Family.<string>;']) {
      expect(evaluated(source(prepare))).toBe('ok/true,6,x!/TypeError/SN');
    }
    expect(observeScript(base + `partial class Target {${string}} partial class Target {${boolean}}`))
      .toMatchObject(early('rt-duplicate-member'));
  });

  test(side + ' a displaced result promise follows an equal-signature intermediate', () => {
    const setup = `class Animal {} class Dog extends Animal {}
      class Root { ${prefix}read(x:Animal):number where return>3 {return 5;} }
      class Base extends Root { ${prefix}read(x:Animal):number {return 5;} }
      class Middle extends Base {}`;
    expect(evaluated(setup + `partial class Middle { ${prefix}read(x:Dog):number {return 2;} }
      const Target=Middle, view:any=${receiver}; let r;
      try {r=view.read(new Dog());} catch(e) {r=e.name;} String(r);`)).toBe('TypeError');
  });

  test(side + ' only a call previously admitted by the base owes its result', () => {
    for (const middle of ['class Target extends A {}', 'function make(P){return class extends P{};}const Target=make(A);']) {
      const source = `class Animal {} class Dog extends Animal {} let reads=0, body=0;
        class A {${prefix}get limit(){reads++;return 3;}
          ${prefix}read(base:Animal):number where return>this.limit {return 5;}}
        ${middle} const v:any=${receiver}, saved=v.read;
        partial class Target {${prefix}read(pet:Dog):number {body++;return 2;}}
        let r; try {r=v.read(new Dog());} catch(e){r=e.name;}
        [r,v.read(pet:new Dog()),v.read(base:new Dog()),saved.call(v,new Dog()),reads,body].join("/");`;
      expect(evaluated(source)).toBe('TypeError/2/5/5/3/2');
    }
  });

  test(side + ' a narrower entry cannot remove the isolated positional call at publication', () => {
    const source = `let checks=0, calls=0; class Animal {} class Dog extends Animal {get ok(){checks++;return false;}}
      class A {${prefix}read(base:Animal):number {calls++;return 8;}}
      function wrap(P){return class extends P{};} const Middle=wrap(A), Target=Middle, v:any=${receiver}, saved=v.read;
      function extend(K){partial class K{${prefix}tag(){} ${prefix}read(pet:Dog):number where pet.ok {return 2;}}}
      let reason;try{extend(Middle);}catch(e){reason=e.name;}
      [reason,Object.hasOwn(${home},"tag"),saved===v.read,v.read(new Dog()),checks,calls].join("/");`;
    expect(evaluated(source)).toBe('TypeError/false/true/8/0/1');
  });

  test(side + ' separately evaluated modules expose retained overloads through a re-export', async () => {
    const modules = {
      lib: `export let log=""; export class Base {${number}} export class Middle extends Base {}`,
      bridge: 'export {Middle as Target} from "lib";',
      read: `import {Target} from "bridge"; export const v:any=${receiver},saved=v.read;`,
      plugin: `import {Target} from "bridge"; partial class Target {${prefix}read(s:string):string{return s+"!";}}`,
      use: `import {v,saved} from "read"; if(saved===v.read || saved.call(v,1)!==5 || v.read(2)!==6 || v.read("x")!=="x!") throw Error();`,
    };
    const steps = await observeModuleSequence(modules, ['read','plugin','use']);
    expect(steps.map((step) => [step.status,step.bodyEntries])).toEqual([
      ['fulfilled',['lib','bridge','read']], ['fulfilled',['plugin']], ['fulfilled',['use']],
    ]);
  });
}

test('a callable accessor still occupies the name, and an interface result predicate remains visible', () => {
  expect(observeScript('class A {get m(){return x=>5;}}class B extends A{} partial class B{m(s:string):string{return s;}}'))
    .toMatchObject(early('rt-duplicate-member'));
  expect(evaluated('class Animal{} class Dog extends Animal{} interface I{m(x:Animal):number where return>3;}'
    + 'class A implements I{m(x:Animal):number{return 5;}}class B extends A{}'
    + 'partial class B{m(x:Dog):number{return 2;}}const v:any=new B();let r;'
    + 'try{r=v.m(new Dog());}catch(e){r=e.name;}String(r);')).toBe('TypeError');
});

test('a formerly ambiguous call gains a body while a named call keeps its unique old promise', () => {
  const source = `class Animal{} class Pet extends Animal{} class Dog extends Pet{}
    class A {m(animal:Animal):number where return>10{return 12;}
      m(pet:Pet):number where return>3{return 5;}}
    class B extends A{} partial class B{m(pet:Dog):number{return 2;}}
    const v:any=new B();let old;try{old=v.m(pet:new Dog());}catch(e){old=e.name;}
    [v.m(new Dog()),old,v.m(animal:new Dog())].join("/");`;
  expect(evaluated(source)).toBe('2/TypeError/12');
});

test('a group which redeclares every old arm can still displace its former winner', () => {
  const source = `class Animal{} class Pet extends Animal{} class Dog extends Pet{} let checks=0;
    class Root {get bound(){checks++;return 10;} m(a:Animal):number where return>this.bound{return 12;}}
    class Middle extends Root {m(a:Animal):number{return 12;} m(p:Pet):number{return 5;}}
    class D extends Middle{} partial class D{m(d:Dog):number{return 7;}}
    const m:any=new Middle(),v:any=new D(),out=[];
    for (const call of [()=>m.m(new Pet()),()=>m.m(p:new Pet()),()=>v.m(new Dog()),()=>v.m(d:new Dog()),()=>v.m(a:new Dog())]) {
      try{out.push(call());}catch(e){out.push(e.name);}
    }
    [out.join(","),checks].join("/");`;
  expect(evaluated(source)).toBe('TypeError,5,TypeError,7,12/3');
});

test('the contextual written result can determine which inherited promise applies', () => {
  const source = `class R {level:number=2;} class S extends R {}
    class Animal{} class Pet extends Animal{} class Dog extends Pet{}
    class Base { m(x:Animal):R {return new R();}
      m(x:Pet):S where return.level>5 {const s=new S();s.level=7;return s;} }
    class B extends Base{} partial class B {m(x:Dog):S{return new S();}}
    const v:any=new B();const free=v.m(new Dog());let checked;
    try{const exact:S=v.m(new Dog());checked=exact.level;}catch(e){checked=e.name;}
    [free.level,checked].join("/");`;
  expect(evaluated(source)).toBe('2/TypeError');
});

test('the selected invocation supplies its live renamed binding and preserves the declaring capture', () => {
  const source = `class Animal{limit:number=2;} class Dog extends Animal{}
    function root(floor){return class {m(old:Animal):number where return>old.limit+floor {return old.limit+floor+1;}};}
    function add(A){class B extends A{} partial class B{m(next:Dog):number{next=new Dog();next.limit=5;return 7;}}return new B();}
    const a:any=add(root(1)), b:any=add(root(4)); let refused;
    try{refused=b.m(new Dog());}catch(e){refused=e.name;}
    [a.m(new Dog()),refused,b.m(next:new Dog()),a.m(new Dog())].join("/");`;
  expect(evaluated(source)).toBe('7/TypeError/7/7');
});

test('two outstanding calls retain different promises until async or iterator completion', async () => {
  for (const mode of ['async', 'generator']) {
    const iterator=mode==='generator', kind=iterator?'*':'async ', result=iterator?'Generator.<number,number,void>':'Promise.<number>';
    const suspend=iterator?'yield 1;':'await 0;', finish=(name:string)=>iterator?`${name}.next().value`:`await ${name}`;
    const main=`class Animal{} class Dog extends Animal{} let checks=0,body=0;
      class A{get limit(){checks++;return 3;} ${kind}m(base:Animal):${result} where return>this.limit{${suspend}return 5;}}
      class B extends A{} partial class B{${kind}m(pet:Dog):${result}{body++;${suspend}return 2;}}
      const v:any=new B(),a=v.m(new Dog()),b=v.m(pet:new Dog());${iterator?'a.next();b.next();':''}
      let r;try{r=${finish('a')};}catch(e){r=e.name;}const n=${finish('b')};
      if([r,n,checks,body].join("/")!=="TypeError/2/1/2")throw Error("completion");`;
    expect((await observeModuleSequence({main}, ['main']))[0]).toMatchObject({status:'fulfilled',bodyEntries:['main']});
  }
});

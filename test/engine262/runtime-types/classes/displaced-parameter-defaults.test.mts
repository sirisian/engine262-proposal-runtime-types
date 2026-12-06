import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const prelude = `
  let log = "";
  class Animal {}
  class Dog extends Animal {}
  const dog = new Dog(), results = [];
  function check(f) {
    try { results.push(f()); } catch (e) { results.push(e.name); }
  }
`;
const known = 'class Target extends Base {}';
const factory = 'function derive(P){return class extends P{};} const Target=derive(Base);';
const base = 'class Base {read(x:Animal,n:number=8):number where return>n {log+="B";return n+1;}}';
const result = '[results.join(","),log].join("/");';

for (const [side, prefix, receiver] of [['instance', '', 'new Target()'], ['static', 'static ', 'Target']]) {
  for (const [route, target] of [['known', known], ['factory', factory]]) {
    test(side + ' ' + route + ' pairs a defaulted binding on shared calls', () => {
      const source = prelude + base.replace('read(', prefix + 'read(') + target + `
        const v:any=${receiver}, saved=v.read;
        partial class Target {${prefix}read(x:Dog,n:number=2):number {log+="D"+arguments.length;return 4;}}
        check(()=>v.read(dog)); check(()=>v.read(dog,8)); check(()=>v.read(n:8,x:dog));
        check(()=>v.read(dog,undefined)); check(()=>v.read(n:undefined,x:dog));
        check(()=>saved.call(v,dog));` + result;
      expect(evaluated(source)).toBe('4,TypeError,TypeError,4,4,9/D1D2D2D2D2B');
    });
  }
}

test('the selected high default can fail on omission or explicit undefined', () => {
  const source = prelude + base.replace('number=8','number=2') + factory + `
    partial class Target {read(x:Dog,n:number=8):number {log+="D";return 4;}}
    const v:any=new Target();
    check(()=>v.read(dog)); check(()=>v.read(dog,undefined)); check(()=>v.read(dog,2));` + result;
  expect(evaluated(source)).toBe('TypeError,TypeError,4/DDD');
});

test('an omitted or supplied operand still reads the live selected binding', () => {
  const source = prelude + base + factory + `
    partial class Target {read(x:Dog,n:number=2):number {log+=n;n=n===2?8:2;return 4;}}
    const v:any=new Target();
    check(()=>v.read(dog)); check(()=>v.read(n:8,x:dog));` + result;
  expect(evaluated(source)).toBe('TypeError,4/28');
});

test('several omitted parameters pair in remaining declaration order', () => {
  const source = prelude + `
    class Base {read(x:Animal,p:number=6,q:number=7):number where return>p{return 12;}}
    ${known}
    partial class Target {read(x:Dog,q:number=2,p:number=8):number {log+=arguments.length;return 4;}}
    const v:any=new Target();
    check(()=>v.read(dog)); check(()=>v.read(dog,undefined)); check(()=>v.read(dog,p:undefined));
    check(()=>v.read(dog,q:undefined)); check(()=>v.read(dog,q:8,p:2));` + result;
  // Pinning p on the selected third slot materializes its ordinary preceding hole.
  expect(evaluated(source)).toBe('4,4,TypeError,TypeError,4/12323');
});

test('sparse named placements compare distinct result operands even when their values agree', () => {
  const source = prelude + `
    class Base {
      bound(n){log+=n;return n;}
      read(x:Animal,n:number=8):number where return>this.bound(n){return 10;}
    } ${factory}
    partial class Target {
      read(x:Dog,k:number=2,n:number=8):number where return>this.bound(k){log+="D";return 4;}
    }
    const v:any=new Target();
    check(()=>v.read(dog)); check(()=>v.read(dog,n:8)); check(()=>v.read(dog,n:2));` + result;
  expect(evaluated(source)).toBe('4,TypeError,4/D2D28D22');
});

test('a shared optional parameter can be required on the narrower arm', () => {
  const source = prelude + base + known + `
    partial class Target {read(x:Dog,n:number):number {log+="D";return 4;}}
    const v:any=new Target();
    check(()=>v.read(dog)); check(()=>v.read(dog,8)); check(()=>v.read(dog,2));
    check(()=>v.read(dog,undefined));` + result;
  expect(evaluated(source)).toBe('9,TypeError,4,9/BDDB');
});

test('a selected-only extra argument can make the old view inapplicable', () => {
  const source = prelude + base + known + `
    partial class Target {read(x:Dog,n:number=2,tag:number=0):number {return 4;}}
    const v:any=new Target();
    check(()=>v.read(dog,8)); check(()=>v.read(dog,8,1)); check(()=>v.read(dog,tag:1));` + result;
  expect(evaluated(source)).toBe('TypeError,4,4/');
});

test('the source proof keeps aligned optional positions with different receiving types', () => {
  const source = prelude + `
    class Base {read(x:Animal,n:number=8,s:string="a"):number where return>n{return 10;}}
    ${known} partial class Target {read(x:Dog,n:number=2,s:string="b"):number{return 4;}}
    const v:any=new Target();
    check(()=>v.read(dog)); check(()=>v.read(dog,s:"c")); check(()=>v.read(dog,8));` + result;
  expect(evaluated(source)).toBe('4,4,TypeError/');
});

test('a bare optional binding includes undefined when establishing live result types', () => {
  const part = 'partial class Target {read(x:Dog,n?:number):number {log+="D";return 4;}}';
  expect(observeScript(prelude + base + known + part)).toMatchObject({bodyEntered:false,diagnostic:{rule:'rt-inherited-contract'}});
  const invoked = prelude + base + factory + part + 'const v:any=new Target();check(()=>v.read(dog));check(()=>v.read(dog,8));' + result;
  expect(evaluated(invoked)).toBe('TypeError,TypeError/');
});

test('named placement can skip different optional slots in heterogeneous overloads', () => {
  const source = prelude + `
    class Base {read(x:Animal,p:number=2,q:string="old",flag:number=0):number where return>p{return 12;}}
    ${factory} partial class Target {
      read(x:Dog,q:string="new",p:number=8,flag:number=0):number {log+="D";return 4;}
    }
    const v:any=new Target();
    check(()=>v.read(dog)); check(()=>v.read(dog,"s",flag:1)); check(()=>v.read(dog,p:2,q:"s"));` + result;
  expect(evaluated(source)).toBe('TypeError,TypeError,4/DD');
});

test('a deferred mixed call cannot discard an inherited result on an incompatible class binding', () => {
  const source = prelude + `
    class Young extends Dog {get limit(){return 2;}}
    class Base {read(a:Dog,b:Young,c:Dog):number where return>b.limit{return 12;}}
    ${factory} partial class Target {
      read(c:Dog,a:Young,b:Young):number {log+="D";c=new Dog();return 4;}
    }
    const v:any=new Target(),p=new Young();
    check(()=>v.read(p,p,a:p)); check(()=>v.read(p,p,p));` + result;
  expect(evaluated(source)).toBe('TypeError,4/D');
});

test('only the selected conversion initializes a supplied optional binding', () => {
  const source = `
    let log="";
    class Animal { n:number; constructor(n:number){this.n=n;} }
    class Dog extends Animal {}
    class Source {
      operator Animal(){log+="A";return new Animal(2);}
      operator Dog(){log+="C";return new Dog(8);}
    }
    class Base {read(x:Animal,n?:Animal):number where if(n!==undefined){return>n.n}
      {log+="B";return n===undefined?12:n.n+1;}}
    ${factory} const v:any=new Target(),saved=v.read;
    partial class Target {read(x:Dog,n?:Dog):number{log+="D";return 4;}}
    function named(v:any,d:any,n:any){return v.read(n:n,x:d);}
    const dog=new Dog(2),input:any=new Source();let failed;
    try{failed=named(v,dog,input);}catch(e){failed=e.name;}
    [failed,v.read(dog),saved.call(v,dog,input),log].join("/");`;
  expect(evaluated(source)).toBe('TypeError/4/3/CDDAB');
});

test('overlapping async invocations keep different initialized parameters', async () => {
  const main = prelude + `
    class Base {async read(x:Animal,n:number=8):Promise.<number> where return>n{return 12;}}
    ${factory} partial class Target {async read(x:Dog,n:number=2):Promise.<number>{await 0;return 4;}}
    const v:any=new Target(), first=v.read(dog,8), second=v.read(dog);
    let bad; try { bad=await first; } catch (e) { bad=e.name; }
    if(bad!=="TypeError"||await second!==4)throw Error("async defaults");`;
  expect((await observeModuleSequence({ main }, ['main']))[0]).toMatchObject({status:'fulfilled',bodyEntries:['main']});
});

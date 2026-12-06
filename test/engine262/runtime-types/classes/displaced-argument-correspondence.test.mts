import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const classes = `
  let trace = "";
  class Animal {
    limit: number;
    constructor(limit: number) { this.limit = limit; }
  }
  class Dog extends Animal {}
`;
const inputs = `
  const low = new Dog(2), high = new Dog(8), results = [];
  function observe(call) {
    try { results.push(call()); } catch (e) { results.push(e.name); }
  }
`;
const factory = 'function derive(P) { return class extends P {}; } const Target = derive(Base);';
const baseMethod = 'read(x:Animal,y:Animal):number where return>x.limit {trace+="B";return x.limit+1;}';
const dogMethod = 'read(y:Dog,x:Dog):number {trace+="D";return 4;}';

for (const [side, prefix, receiver] of [['instance', '', 'new Target()'], ['static', 'static ', 'Target']]) {
  for (const [route, target] of [['known', 'class Target extends Base {}'], ['factory', factory]]) {
    test(side + ' ' + route + ' inherited x follows its supplied occurrence', () => {
      const source = classes + `class Base { ${prefix}${baseMethod} }
        ${target} const v:any=${receiver}, saved=v.read;
        partial class Target { ${prefix}${dogMethod} }
        ${inputs}
        observe(()=>v.read(low,high)); observe(()=>v.read(high,low));
        observe(()=>v.read(y:low,x:high)); observe(()=>v.read(y:high,x:low));
        observe(()=>v.read(low,x:high)); observe(()=>saved.call(v,high,low));
        [results.join(","),trace].join("/");`;
      expect(evaluated(source)).toBe('4,TypeError,TypeError,4,TypeError,9/DDDDDB');
    });
  }
}

test('two aliased occurrences own separate bindings after reassignment', () => {
  const source = classes + `class Base { ${baseMethod} } ${factory}
    partial class Target {read(y:Dog,x:Dog):number {y=new Dog(8); x=new Dog(2); return 4;}}
    const v:any=new Target(); ${inputs}
    observe(()=>v.read(low,low)); observe(()=>v.read(y:low,x:low));
    observe(()=>v.read(x:high,y:high)); observe(()=>v.read(high,high)); results.join("/");`;
  expect(evaluated(source)).toBe('TypeError/4/4/TypeError');
});

test('repeated labels evaluate each expression and only the last one supplies its binding', () => {
  const source = classes + `class Base { ${baseMethod} } ${factory}
    partial class Target { ${dogMethod} } const v:any=new Target(); ${inputs}
    function input(a){trace+=a.limit;return a;}
    observe(()=>v.read(y:input(low),x:input(high),x:input(low)));
    observe(()=>v.read(y:input(low),x:input(low),x:input(high)));
    [results.join(","),trace].join("/");`;
  expect(evaluated(source)).toBe('4,TypeError/282D228D');
});

test('equivalent result clauses compare the selected binding on this call', () => {
  for (const [subject, expected] of [['y', 'DaDabDaDab'], ['x', 'DbaDbDbaDb']]) {
    const source = `let trace=""; class Animal {
        label:string; constructor(label:string){this.label=label;}
        get limit(){trace+=this.label;return 2;}
      } class Dog extends Animal {}
      class Base {read(x:Animal,y:Animal):number where return>x.limit{return 20;}} ${factory}
      partial class Target {read(y:Dog,x:Dog):number where return>${subject}.limit{trace+="D";return 4;}}
      const v:any=new Target(), a=new Dog("a"), b=new Dog("b");
      v.read(a,b); v.read(y:a,x:b); v.read(a,b); v.read(x:b,y:a); trace;`;
    expect(evaluated(source)).toBe(expected);
  }
});

test('an inherited check still runs when its formal and the selected formal name different occurrences', () => {
  const source = classes + `class Base { ${baseMethod} } ${factory}
    partial class Target {read(y:Dog,x:Dog):number where return>y.limit{trace+="D";return 4;}}
    const v:any=new Target(); ${inputs}
    observe(()=>v.read(low,high)); observe(()=>v.read(y:low,x:high)); results.join("/");`;
  expect(evaluated(source)).toBe('4/TypeError');
});

test('a defaulted trailing parameter belongs to the chosen body', () => {
  const source = classes + `class Base { ${baseMethod} } class Target extends Base {}
    partial class Target {read(y:Dog,x:Dog,n:number=4):number{trace+="D";return n;}}
    const v:any=new Target(); ${inputs}
    observe(()=>v.read(low,high)); observe(()=>v.read(y:low,x:high));
    observe(()=>v.read(y:low,x:high,n:2)); observe(()=>v.read(high,low,2));
    [results.join(","),trace].join("/");`;
  expect(evaluated(source)).toBe('4,TypeError,2,2/DDDD');
});

test('conversions supply the selected binding and a losing conversion never runs', () => {
  const source = classes + `class Source {
      operator Animal(){trace+="A";return new Animal(2);}
      operator Dog(){trace+="C";return new Dog(8);}
    } class Base { ${baseMethod} } ${factory}
    const v:any=new Target(), saved=v.read; partial class Target { ${dogMethod} }
    function named(t:any,u:any,w:any){return t.read(x:u,y:w);} ${inputs} const arg=new Source();
    observe(()=>named(v,arg,low)); observe(()=>saved.call(v,arg,low));
    [results.join(","),trace].join("/");`;
  expect(evaluated(source)).toBe('TypeError,3/CDAB');
});

test('a positional and a named call can redirect different types in a group with mixed labels', () => {
  const root = classes + `class Vehicle{} class Car extends Vehicle{}
    class Base{read(animal:Animal,vehicle:Vehicle):number where return>animal.limit{return 10;}}
    class Target extends Base {}`;
  const valid = root + `partial class Target {read(pet:Dog,vehicle:Car):number{return 4;}}
    const v:any=new Target(), car=new Car(); ${inputs}
    observe(()=>v.read(high,vehicle:car)); observe(()=>v.read(low,car)); results.join("/");`;
  expect(evaluated(valid)).toBe('TypeError/4');
  const crossed = root + 'partial class Target {read(vehicle:Dog,animal:Car):number{return 4;}}';
  expect(observeScript(crossed)).toMatchObject({bodyEntered:false, diagnostic:{rule:'rt-inherited-contract'}});
});

test('a mixed call can connect slots that neither fully positional nor fully named calls connect', () => {
  // Pinning a consumes old slot 0 and new slot 1. The first remaining positional
  // now goes to old b:Dog and new c:Animal, which the new body may reassign.
  const source = classes + `class Base {
      read(a:Animal,b:Dog,c:Animal):number where return>b.limit{return 10;}
    } class Target extends Base {}
    partial class Target {read(c:Animal,a:Dog,b:Dog):number{return 4;}}`;
  expect(observeScript(source)).toMatchObject({bodyEntered:false, diagnostic:{rule:'rt-inherited-contract'}});
});

test('two outstanding async results retain different formal placements', async () => {
  const main = classes + `class Base {
      async read(x:Animal,y:Animal):Promise.<number> where return>x.limit {return 10;}
    } ${factory}
    partial class Target {async read(y:Dog,x:Dog):Promise.<number>{await 0;return 4;}}
    const v:any=new Target(),lo=new Dog(2),hi=new Dog(8);
    const first=v.read(hi,lo),second=v.read(y:hi,x:lo);
    let reason;try{await first;}catch(e){reason=e.name;}
    if(reason!=="TypeError" || await second!==4)throw Error("placings");`;
  expect((await observeModuleSequence({main}, ['main']))[0]).toMatchObject({status:'fulfilled',bodyEntries:['main']});
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const types = 'class Animal {} class Hound extends Animal {} class Dog extends Hound {} '
  + 'class Good {} class Other {} ';
const refused = { bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } };

test.each([false, true])('a generic fallback cannot lose a closed or instantiated result on a subclass: %s', (reverse) => {
  for (const [generic, concrete] of [
    ['function p<T: type>(v: T): Good { return new Good(); }', 'function p(v: Dog): Other { return new Other(); }'],
    ['function p<T: type extends Animal>(v: T, key: string): T { return v; }',
      'function p(v: Dog, key: string): Animal { return new Animal(); }'],
  ]) {
    const group = reverse ? concrete + generic : generic + concrete;
    expect(observeScript(types + group)).toMatchObject(refused);
    expect(observeScript(types + 'function unused() {' + group + '}')).toMatchObject(refused);
  }
});

test('a fallback owes the result at the winning ancestor and respects a generic bound', () => {
  const broad = 'function p<T: type>(v: T): T { return v; }';
  expect(evaluated(types + broad + 'function p(v: Dog): Hound { return new Hound(); }'
    + 'function see(v: any) { return v instanceof Hound; } const x: Hound = new Dog(); String(see(p(x)));')).toBe('true');
  expect(evaluated(types + 'function p<T: type extends Dog>(v: T): Good { return new Good(); }'
    + 'function p(v: Dog): Other { return new Other(); } String(p(new Dog()) instanceof Other);')).toBe('true');
});

test('shared argument inference survives a rename, a default and distinct direct result variables', () => {
  for (const arms of [
    ['function p<T: type>(v: Animal, t: T): T { return t; }', 'function p<U: type>(v: Dog, t: U): Other { return new Other(); }'],
    ['function p<T: type = string>(v: Animal): Good { return new Good(); }', 'function p<U: type = string>(v: Dog): Other { return new Other(); }'],
    ['function p<T: type, U: type>(v: Animal, a: T, b: U): T { return a; }',
      'function p<U: type, T: type>(v: Dog, a: U, b: T): T { return b; }'],
    ['function p<T: type>(v: Animal, a: T, b: T): Good { return new Good(); }',
      'function p<X: type, Y: type>(v: Dog, a: X, b: Y): Other { return new Other(); }'],
  ]) {
    expect(observeScript(types + arms.join(''))).toMatchObject(refused);
    expect(observeScript(types + arms.reverse().join(''))).toMatchObject(refused);
  }
});

test('two arms returning the same inferred tag preserve identity, effects and body selection', () => {
  const source = `let log = "";
    function p<T: type>(v: Animal, t: T): T { log += "W"; return t; }
    function p<U: type>(v: Dog, t: U): U { log += "N"; return t; }
    function arg(label: string, v: any) { log += label; return v; }
    const call: any = p; const tag = new Good();
    String(call(arg("1", new Dog()), arg("2", tag)) === tag) + "/" + log;`;
  expect(evaluated(types + source)).toBe('true/12N');
});

test('a closed companion in the specific arm can supply the wider generic binding', () => {
  const wide = 'function p<T: type>(v: Animal, tag: T): T { return tag; }';
  expect(observeScript(types + wide + 'function p(v: Dog, tag: boolean): Other { return new Other(); }'))
    .toMatchObject(refused);
  expect(evaluated(types + wide + 'function p(v: Dog, tag: boolean): boolean { return tag; }'
    + 'const f: any = p; String(f(new Dog(), true));')).toBe('true');
});

test('an incompatible imported generic overload stops the module graph before entry', async () => {
  const graph = {
    types: 'export class Animal {} export class Dog extends Animal {}',
    api: 'import {Dog} from "types"; function pick<T: type>(v: T): string {return "wide";}'
      + 'function pick(v: Dog): number { return 7; } export {pick};',
    main: 'import {pick} from "api"; export const p = pick;',
  };
  expect(await observeModuleGraph(graph)).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-overload-declaration' } });
});

test.each([false, true])('opposing concrete companions and joined companions preserve the wider promise: %s', (reverse) => {
  for (const [a, b] of [
    ['<T:type>(x:Animal, a:T, b:boolean):Good { return new Good(); }',
      '<U:type>(x:Dog, a:boolean, b:U):Other { return new Other(); }'],
    ['<T:type>(x:Animal, a:T, b:T):T { return a; }',
      '(x:Dog, a:boolean, b:string):Other { return new Other(); }'],
    ['<T:type>(x:Animal, a:T, b:T):T { return a; }',
      '(x:Dog, a:Good, b:Other):Animal { return new Animal(); }'],
    ['(x:Animal, a:boolean):Good { return new Good(); }',
      '<U:type>(x:Dog, a:U):Other { return new Other(); }'],
  ]) {
    const pair = (reverse ? [b, a] : [a, b]).map((arm) => 'function p' + arm).join('');
    expect(observeScript(types + pair)).toMatchObject(refused);
    expect(observeScript(types + 'function unused(){' + pair + '}')).toMatchObject(refused);
  }
});

test('a result inside the inferred union is valid, and unequal evidence can keep the wider body', () => {
  expect(evaluated(types + 'function p<T:type>(x:Animal, a:T, b:T):T { return a; }'
    + 'function p(x:Dog, a:boolean, b:string):string { return b; }'
    + 'const f:any=p; String(f(new Dog(),true,"s"));')).toBe('s');
  expect(evaluated(types + 'let log=""; function p(x:Animal, a:boolean, b:string):boolean { log+="W";return a; }'
    + 'function p<U:type>(x:Dog, a:U, b:U):U { log+="N";return b; }'
    + 'const f:any=p; f(new Animal(),true,"s"); f(new Dog(),true,"s"); log;')).toBe('WW');
});

test('instantiated matches precede written specificity across direct, erased and named calls', () => {
  const arms = 'let log=""; function p(x:Animal,a:boolean):Good { log+="W";return new Good(); }'
    + 'function p<U:type>(x:Dog,a:U):Good { log+="N";return new Good(); }';
  expect(evaluated(types + arms + 'p(new Animal(),true);p(new Dog(),true);log;')).toBe('WN');
  expect(evaluated(types + arms + 'function arg(k:string,v:any){log+=k;return v;} const f:any=p;'
    + 'f(a:arg("1",true),x:arg("2",new Dog()));log;')).toBe('12N');
  expect(evaluated('function p(a:boolean,b:boolean):string{return "C";} function p<U:type>(a:U,b:boolean):string{return "G";}'
    + 'const f:any=p;f(true,true);')).toBe('C');
});

test('a contextual result uses each candidate’s own binding and crossing written positions retain a tie', () => {
  const pair = 'function p<T:type>(a:T,b:boolean):T {return a;} function p<U:type>(a:boolean,b:U):string {return "R";}';
  expect(evaluated(pair + 'const x:boolean=p(true,true);const y:string=p(true,true);String(x)+y;')).toBe('trueR');
  const tie = observeScript(pair + 'const f:any=p;f(true,true);');
  expect(tie.bodyEntered).toBe(true);
  expect(tie.errorClass).toBe('TypeError');
});

test('imported opposing companions fail during graph checking', async () => {
  const graph = {
    types: 'export class Animal {} export class Dog extends Animal {} export class Good {} export class Other {}',
    api: 'import {Animal,Dog,Good,Other} from "types"; function p<T:type>(x:Animal,a:T,b:boolean):Good{return new Good();}'
      + 'function p<U:type>(x:Dog,a:boolean,b:U):Other{return new Other();} export {p};',
    main: 'import {p} from "api"; export const f=p;',
  };
  expect(await observeModuleGraph(graph)).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-overload-declaration' } });
});

test.each([false, true])('the remaining ranks resolve a tie in the worst match before written specificity: %s', (reverse) => {
  const arms = ['function p<T:type>(x:Animal,a:T,b:T,c:T,d:boolean,e:string):string{return "W";}',
    'function p<U:type>(x:Dog,a:boolean,b:string,c:boolean,d:U,e:U):string{return "N";}'];
  expect(evaluated(types + (reverse ? arms.reverse() : arms).join('')
    + 'const f:any=p; f(new Dog(),true,"b",false,true,"e");')).toBe('N');
});

test('a constrained contender with a worse fixed match cannot change the winners of the other arms', () => {
  const wide = 'function p(x:Animal,t:boolean):Good{log+="W";return new Good();}';
  const narrow = 'function p<U:type>(x:Dog,t:U):Good{log+="N";return new Good();}';
  const third = 'function p<V:type extends boolean>(x:any,t:V):Good{log+="X";return new Good();}';
  for (const arms of [[wide,narrow,third], [third,wide,narrow], [narrow,third,wide]]) {
    expect(evaluated(types + 'let log="";' + arms.join('')
      + 'const f:any=p;f(new Animal(),true);f(new Dog(),true);log;')).toBe('WN');
  }
  const other = 'function p<V:type extends boolean>(x:any,t:V):Other{log+="X";return new Other();}';
  expect(evaluated(types + 'let log="";' + wide + narrow + other
    + 'const v:Other=p(new Dog(),true);log;')).toBe('X');
});

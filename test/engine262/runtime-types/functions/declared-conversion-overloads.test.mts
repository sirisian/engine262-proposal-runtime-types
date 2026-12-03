import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const types = `
  let log = "";
  class Source {} class Child extends Source {} class Alien {}
  class Left { constructor(v: Source) { log += "L"; } }
  class Right { constructor(v: Source) { log += "R"; } }
`;
const left = 'function p(v:Left):string { log+="l"; return "l"; }';
const right = 'function p(v:Right):string { log+="r"; return "r"; }';
const bool = 'function p(v:boolean):string { log+="b"; return "b"; }';
const exact = 'function p(v:Source):string { log+="s"; return "s"; }';
const otherwise = 'function p(v) { log+="a"; }';

test.each([false, true])('a proposed conversion competes at its own rank in either declaration order (%s)', (reverse) => {
  const group = (...arms: string[]) => (reverse ? arms.reverse() : arms).join('');
  for (const other of [bool, otherwise]) {
    expect(evaluated(types + group(left, other) + 'const f:any=p;p(new Source());f(new Source());log;')).toBe('LlLl');
  }
  expect(evaluated(types + group(left, right, exact) + 'const f:any=p;p(new Child());f(new Source());log;')).toBe('ss');
  expect(evaluated(types + group(left, 'function p<T:type>(v:T):string{log+="g";return "g";}') + 'p(new Source());log;')).toBe('g');
  expect(observeScript(types + group(left, right) + 'p(new Source());')).toMatchObject({
    bodyEntered: false, diagnostic: { rule: 'rt-ambiguous-call' },
  });
  expect(evaluated(types + group(left, right) + 'const f:any=p;try{f(new Source());}catch(e){e.message+"/"+log;}'))
    .toBe('the call to "p" is ambiguous between overloads/');
});

test('constructor precedence belongs to a single destination and an inapplicable class parameter permits the next form', () => {
  const api = 'let log="";class Source{} class Alien{}';
  for (const reversed of [false, true]) {
    const arms = ['constructor(v:Alien){log+="X";}', 'constructor(v:Source){log+="L";}'];
    const cls = 'class Left {' + (reversed ? arms.reverse() : arms).join('') + 'operator Left(v:Source){log+="I";return new Left(v);}}';
    expect(evaluated(api + cls + left + bool + 'const f:any=p;p(new Source());f(new Source());log;')).toBe('LlLl');
  }
  const inbound = 'class Left{constructor(v:Alien){log+="X";}operator Left(v:Source){log+="I";return new Left(new Alien());}}';
  expect(evaluated(api + inbound + left + bool + 'const f:any=p;p(new Source());f(new Source());log;')).toBe('IXlIXl');
  const outbound = 'let log="";class Left{}class Parent{operator Left(){log+="O";return new Left();}}class Child extends Parent{}';
  expect(evaluated(outbound + left + bool + 'const f:any=p;p(new Child());f(new Child());log;')).toBe('OlOl');
});

test('only the selected target diagnoses an ambiguous source operator and a nearer declaration shadows both', () => {
  const api = 'let log="";class Left{}class Source{operator Left(){log+="x";return new Left();}operator Left(){log+="y";return new Left();}}';
  expect(observeScript(api + left + bool + 'p(new Source());')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-ambiguous-conversion' } });
  expect(evaluated(api + left + bool + 'const f:any=p;try{f(new Source());}catch(e){e.name+"/"+log;}')).toBe('TypeError/');
  expect(evaluated(api + left + exact + 'p(new Source());log;')).toBe('s');
  expect(evaluated(api + left + bool + 'class Child extends Source{operator Left(){log+="d";return new Left();}}p(new Child());log;')).toBe('dl');
  const unused = 'class A{}class B extends A{}class Good{}class Bad{}function p(x:A,v:Left):Good{return new Good();}'
    + 'function p(x:B,v:Source):Bad{return new Bad();}';
  expect(evaluated(api + unused + '"ok";')).toBe('ok');
  expect(observeScript('let log="";class Source{}class Left{static operator Left(s:Source){return new Left();}}' + left + bool + 'p(new Source());'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-call-argument' } });
});

test('a selected constructor throws once and a competing conversion never runs as a trial', () => {
  const api = 'let log="";class Source{}class Left{constructor(v:Source){log+="L";throw new RangeError("stop");}}';
  const call = 'const f:any=p;try{f(new Source());}catch(e){e.name+"/"+e.message+"/"+log;}';
  expect(evaluated(api + left + otherwise + call)).toBe('RangeError/stop/L');
  expect(evaluated(api + left + exact + 'p(new Source());log;')).toBe('s');
});

test('checked and erased calls retain evaluation order, named placement and the selected binding', () => {
  const group = 'function p(a:Left,b:Right):string{log+="p";return "p";}function p(a:boolean,b:boolean):string{return "b";}';
  const arg = 'function arg(s){log+=s;return new Source();}';
  for (const callee of ['p', 'f']) {
    expect(evaluated(types + group + arg + 'const f:any=p;' + callee + '(b:arg("b"),a:arg("a"));log;')).toBe('baLRp');
    expect(evaluated(types + left + bool + arg + 'const f:any=p;' + callee + '(v:arg("a"),v:arg("b"));log;')).toBe('abLl');
  }
  expect(evaluated(types + 'function p(...vs:[].<Left>):string{log+="p"+vs.length;return "p";}' + bool
    + 'p(...[new Source(),new Source()]);log;')).toBe('LLp2');
  expect(evaluated(types + 'function p(v:Left):number{log+="p";return 1;}function p(v:Right):string{log+="q";return "q";}'
    + 'const a:number=p(new Source());const b:string=p(new Source());log;')).toBe('LpRq');
});

test('earlier conversion effects can invalidate a later binding without selecting the fallback', () => {
  const group = 'let log="";class Source{}const second:any=new Source();'
    + 'class First{constructor(v:Source){log+="F";Object.setPrototypeOf(second,null);}}'
    + 'class Second{constructor(v:Source){log+="S";}}function p(a:First,b:Second):string{log+="p";return "p";}'
    + 'function p(a,b){log+="a";}const f:any=p;';
  for (const callee of ['p','f']) {
    expect(evaluated(group + 'try{'+callee+'(new Source(),second);}catch(e){log+=e.name;}log;')).toBe('FTypeError');
  }
});

test('a by-value receiver can convert the referent and a reference receiver keeps its storage type', () => {
  const call = 'let s:Source=new Source();const f:any=p;p(ref s);f(ref s);log;';
  expect(evaluated(types + left + bool + call)).toBe('LlLl');
  expect(evaluated(types + left + 'function p(ref v:Source):string{log+="r";return "r";}' + call)).toBe('rr');
  expect(evaluated(types + 'function p(ref v:Left):string{log+="r";return "r";}' + bool
    + 'let s:Source=new Source();const f:any=p;try{f(ref s);}catch(e){e.name+"/"+log;}')).toBe('TypeError/');
});

test('an additional user conversion cannot make a constructor parameter applicable', () => {
  const api = 'let log="";class Source{}class Mid{constructor(s:Source){log+="M";}}class Left{constructor(m:Mid){log+="L";}}';
  expect(evaluated(api + left + otherwise + 'const f:any=p;p(new Source());f(new Source());log;')).toBe('aa');
  expect(evaluated(api + left + 'const f:any=p;try{f(new Source());}catch(e){e.name+"/"+log;}')).toBe('TypeError/');
  expect(evaluated(api + left + otherwise + 'p(new Left(new Mid(new Source())));log;')).toBe('MLl');
});

test('refining the argument must preserve the result promised by a uniquely selected conversion', () => {
  const api = types + 'class Animal{}class Dog extends Animal{}class Good{}class Better extends Good{}class Bad{}';
  const wide = 'function p(x:Animal,v:Left):Good{log+="w";return new Good();}';
  const narrow = (r: string) => 'function p(x:Dog,v:Source):'+r+'{log+="n";return new '+r+'();}';
  const calls = 'function run(x:Animal){return p(x,new Source());}run(new Animal());run(new Dog());log;';
  for (const reverse of [false, true]) {
    const arms = (r: string) => reverse ? narrow(r) + wide : wide + narrow(r);
    expect(observeScript(api + 'function unused(){' + arms('Bad') + '}')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
    expect(evaluated(api + arms('Better') + calls)).toBe('Lwn');
  }
  expect(observeScript(api + 'function p(v:Left):Good{return new Good();}function p(v:Child):Bad{return new Bad();}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
  expect(evaluated(api + 'function p(x:Animal,v:Source):Good{log+="w";return new Good();}'
    + 'function p(x:Dog,v:Left):Bad{log+="n";return new Bad();}'+calls)).toBe('ww');
});

test('declaration comparison infers each arm before checking a conversion-based result promise', () => {
  const api = types + 'class A{}class B extends A{}class Good{}class Better extends Good{}class Bad{}';
  for (const [w, n, good] of [
    ['function p<T:type>(x:A,v:Left,t:T):Good{return new Good();}', 'function p(x:B,v:Source,t:boolean)', ':Better{return new Better();}'],
    ['function p(x:A,v:Left,t:boolean):Good{return new Good();}', 'function p<T:type>(x:B,v:Source,t:T)', ':Better{return new Better();}'],
    ['function p<T:type>(x:A,v:Left,t:T):T{return t;}', 'function p<U:type>(x:B,v:Source,t:U)', ':U{return t;}'],
  ]) {
    for (const reverse of [false, true]) {
      const arms = (suffix: string) => reverse ? n + suffix + w : w + n + suffix;
      expect(observeScript(api + arms(':Bad{return new Bad();}'))).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
      expect(evaluated(api + arms(good) + 'const f:any=p;f(new A(),new Source(),true);f(new B(),new Source(),true);log;')).toBe('L');
    }
  }
});

test('a subclass method cannot displace an inherited converting call with an incompatible result', () => {
  const api = types + 'class Good{}class Bad{}class Parent{p(v:Left):Good{return new Good();}}';
  expect(observeScript(api + 'class Derived extends Parent{p(v:Source):Bad{return new Bad();}}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
});

test('imported conversion parameters participate in the result proof before any module body', async () => {
  const graph = { types: 'export class Source{}export class Child extends Source{}export class Left{constructor(s:Source){}}export class Good{}export class Bad{}',
    api: 'import {Child,Left as L,Good,Bad} from "types";function p(v:L):Good{return new Good();}function p(v:Child):Bad{return new Bad();}export {p};',
    main: 'import {p} from "api";export const f=p;' };
  expect(await observeModuleGraph(graph)).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-overload-declaration' } });
});

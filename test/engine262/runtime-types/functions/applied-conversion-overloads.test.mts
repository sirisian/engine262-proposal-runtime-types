import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const booleanArm = 'function p(v:boolean):string{log+="b";return "b";}';
const valueArm = (target: string) => 'function p(v:'+target+'):string{log+="p";return "p";}';
const fallback = 'function p(v){log+="a";}';
const classes = 'let log="";class S<T:type>{}class D<T:type>{constructor(v:S.<T>){log+="C";}}';

test('closed class inputs, outputs and value parameters bind the owning declaration', () => {
  for (const callee of ['p', 'f']) {
    const pair = classes + valueArm('D.<string>') + fallback + 'const f:any=p;';
    expect(evaluated(pair + callee+'(new S.<string>());'+callee+'(new S.<boolean>());log;')).toBe('Cpa');
    const widths = 'let log="";class S<N:uint32>{}class D<N:uint32>{constructor(v:S.<N>){log+="C";}}'
      + valueArm('D.<3>') + fallback + 'const f:any=p;';
    expect(evaluated(widths + callee+'(new S.<3>());'+callee+'(new S.<4>());log;')).toBe('Cpa');
  }
  const nested = 'let log="";class Source{}class D<T:type>{constructor(v:T){log+="C";}}function p(v:D.<Source>):string{log+="p";return "p";}';
  expect(evaluated(nested + 'p(new Source());log;')).toBe('Cp');
});

test('applied constructors respect declared variance and inherited arguments', () => {
  const head = 'let log="";class A{}class B extends A{}';
  for (const [variance, receive, source, expected] of [
    ['out ', 'A', 'B', 'Cp'], ['in ', 'B', 'A', 'Cp'], ['', 'A', 'B', 'a'], ['', 'A', 'A', 'Cp'],
  ]) {
    const api = head + 'class Box<'+variance+'T:type>{}class D{constructor(v:Box.<'+receive+'>){log+="C";}}'
      + valueArm('D') + fallback + 'const f:any=p;';
    expect(evaluated(api+'f(new Box.<'+source+'>());p(new Box.<'+source+'>());log;')).toBe(expected+expected);
  }
  const heredity = classes + 'class Child<U:type> extends S.<U>{}' + valueArm('D.<string>') + fallback;
  expect(evaluated(heredity + 'p(new Child.<string>());p(new Child.<boolean>());log;')).toBe('Cpa');
});

test('operators use the bindings of their declaring class or base', () => {
  const outgoing = 'let log="";class D<T:type>{}class Base<T:type>{operator D.<T>(){log+="O";return new D.<T>();}}'
    + 'class Child<U:type> extends Base.<U>{}' + valueArm('D.<string>') + fallback;
  expect(evaluated(outgoing + 'const f:any=p;p(new Child.<string>());f(new Child.<boolean>());log;')).toBe('Opa');
  const inbound = 'let log="";class S{}class X{}class D<T:type>{operator D(s:T){log+="I";return new D.<T>();}}'
    + valueArm('D.<S>') + fallback;
  expect(evaluated(inbound + 'const f:any=p;f(new S());p(new X());log;')).toBe('Ipa');
});

test('class cases supply their own constructor and source operator tables', () => {
  const api = 'let log="";class X{}class S{}class D<T:type>{constructor(v:X){log+="x";}}'
    + 'class D<string>{constructor(v:X){log+="k";}constructor(v:S){log+="C";}}';
  expect(evaluated(api + valueArm('D.<string>') + fallback + 'const f:any=p;p(new S());f(new S());log;')).toBe('CpCp');
  expect(evaluated(api + valueArm('D.<boolean>') + fallback + 'const f:any=p;f(new S());log;')).toBe('a');
  const op = 'let log="";class D<T:type>{}class Source<T:type>{}'
    + 'class Source<string>{operator D.<string>(){log+="O";return new D.<string>();}}';
  expect(evaluated(op + valueArm('D.<string>') + fallback + 'p(new Source.<string>());p(new Source.<boolean>());log;')).toBe('Opa');
  for (const [pattern, application] of [['[].<const E>', '[].<S>'], ['Box.<const E>', 'Box.<S>']]) {
    const captures = 'let log="";class S{}class X{}class Box<T:type>{}class D<T:type>{}'
      + 'class D<'+pattern+'>{constructor(x:E){log+="C";}}' + valueArm('D.<'+application+'>') + fallback;
    for (const callee of ['p', 'f']) {
      expect(evaluated(captures + 'const f:any=p;'+callee+'(new S());'+callee+'(new X());log;')).toBe('Cpa');
    }
  }
});

test('declared interface evidence survives inheritance and excludes structural alternatives', () => {
  const api = 'let log="";interface I<T:type>{i():T;}interface J extends I.<string>{j():string;}'
    + 'interface Other{x():string;}class Parent implements J{i():string{return "";}j():string{return "";}x():string{return "";}}'
    + 'class S extends Parent{}';
  for (const reverse of [false, true]) {
    const parts = ['constructor(v:Other){log+="x";}', 'constructor(v:I.<string>){log+="i";}'];
    const group = api + 'class D{'+(reverse ? parts.reverse() : parts).join('')+'}' + valueArm('D') + booleanArm;
    expect(evaluated(group + 'const f:any=p;p(new S());f(new S());log;')).toBe('ipip');
  }
  const wrong = api + 'class D{constructor(v:I.<boolean>){log+="x";}}' + valueArm('D') + fallback;
  expect(evaluated(wrong + 'p(new S());log;')).toBe('a');
});

test('a structural getter never runs to decide an overload and a sole erased boundary keeps its general check', () => {
  const api = 'let log="";interface I{readonly x:string;}class S{get x():string{log+="g";return "s";}}'
    + 'class D{constructor(s:I){log+="C";}}' + valueArm('D');
  expect(evaluated(api + fallback + 'const f:any=p;f(new S());log;')).toBe('a');
  expect(evaluated(api + 'const f:any=p;f(new S());log;')).toBe('gCp');
  const declared = api.replace('class S{', 'class S implements I{');
  expect(evaluated(declared + fallback + 'p(new S());log;')).toBe('Cp');
  expect(evaluated(declared + 'function p(s:S):string{log+="s";return "s";}p(new S());log;')).toBe('s');
});

test('ordinary proof follows registered prototypes independently of the public constructor property', () => {
  const api = 'let log="";interface I{m():string;}class S implements I{m():string{return "";}}'
    + 'class Fake{}class D{constructor(v:I){log+="C";}}' + valueArm('D') + fallback + 'const f:any=p;';
  expect(evaluated(api + 'const real:any=S;const other:any=Fake;other.prototype.constructor=S;f(new Fake());'
    + 'real.prototype.constructor=Fake;f(new S());log;')).toBe('aCp');
  const family = 'let log="";function build(){class S<T:type>{}class D{constructor(x:S.<string>){log+="C";}}'
    + valueArm('D') + fallback + 'return [S,p];}const a:any=build();const b:any=build();const SA:any=a[0];const SB:any=b[0];'
    + 'const f:any=a[1];f(new SA.<string>());f(new SB.<string>());log;';
  expect(evaluated(family)).toBe('Cpa');
});

test('ranking reuses completed class applications and never executes a losing conversion', () => {
  const api = 'let log="";class S{}class D<T:type>{static{log+="d";}constructor(x:S){log+="C";}}';
  const arms = valueArm('D.<string>') + valueArm('D.<boolean>');
  const ambiguous = api + arms + 'const f:any=p;const before=log;for(let i=0;i<2;i++)try{f(new S());}catch(e){log+=e.message.includes("ambiguous")?"a":"n";}before+"/"+log;';
  expect(evaluated(ambiguous)).toBe('dd/ddaa');
  expect(observeScript(api + arms + 'p(new S());')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-ambiguous-call' } });
  const exact = api + valueArm('D.<string>') + 'function p(v:S):string{log+="s";return "s";}const f:any=p;const before=log;f(new S());f(new S());before+"/"+log;';
  expect(evaluated(exact)).toBe('d/dss');
});

test('an earlier conversion can invalidate the later ordinary path within the selected call', () => {
  const api = 'let log="";class S<T:type>{}const second:any=new S.<string>();'
    + 'class First<T:type>{constructor(s:S.<T>){log+="F";Object.setPrototypeOf(second,null);}}class Second<T:type>{constructor(s:S.<T>){log+="S";}}'
    + 'function p(a:First.<string>,b:Second.<string>):string{log+="p";return "p";}function p(a,b){log+="a";}const f:any=p;';
  for (const callee of ['p','f']) expect(evaluated(api + 'try{'+callee+'(new S.<string>(),second);}catch(e){log+=e.name;}log;')).toBe('FTypeError');
});

test('widening an applied subclass preserves forwarded arguments in the result promise', async () => {
  const types = 'export class S<T:type>{}export class D<T:type>{constructor(s:S.<T>){}}export class Parent<T:type>{}'
    + 'export class Leaf<U:type> extends Parent.<U>{}export class Good{}export class Better extends Good{}export class Bad{}';
  const imp = 'import {S,D,Parent,Leaf,Good,Better,Bad} from "types";';
  for (const compatible of [false,true]) for (const reverse of [false,true]) {
    const ret = compatible ? 'Better' : 'Bad';
    const arms = ['function p(x:Parent.<string>,s:D.<string>):Good{return new Good();}',
      'function p(x:Leaf.<string>,s:S.<string>):'+ret+'{return new '+ret+'();}'];
    const api = imp + (reverse ? arms.reverse() : arms).join('') + 'export {p};';
    const main = imp + 'import {p} from "api";const f:any=p;if(!(f(new Parent.<string>(),new S.<string>()) instanceof Good)'
      + '||!(f(new Leaf.<string>(),new S.<string>()) instanceof Good))throw "wrong";';
    expect(await observeModuleGraph({ types, api, main })).toMatchObject(compatible ? { status: 'fulfilled', bodyEntries: ['types','api','main'] }
      : { status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-overload-declaration' } });
  }
});

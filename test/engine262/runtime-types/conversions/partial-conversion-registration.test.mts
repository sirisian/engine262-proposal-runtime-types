import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const log = 'let log="";';
const group = 'function p(x:D){log+="p";} function p(x){log+="a";} const saved:any=p;';
const plain = log + 'class S {} class D {}' + group;

test('a saved overload sees a new inbound or source conversion after registration', () => {
  for (const [partial, mark] of [
    ['partial class D { operator D(v:S){log+="i"; return new D();} }', 'i'],
    ['partial class S { operator D(){log+="o"; return new D();} }', 'o'],
  ]) {
    expect(evaluated(plain + 'saved(new S());' + partial +
      'p(new S()); saved(new S()); const d:D=new S(); log+String(d instanceof D);')).toBe('a'+mark+'p'+mark+'p'+mark+'true');
  }
});

test('partial operators bind the parameters, captures and private names of their declaration', () => {
  const program = log + `class A {} class B {} class Box<T:type> {} class D<T:type> {}
    const early = D.<Box.<A>>;
    partial class D<Box.<const E>> { operator D(v:E){log+="i"; return new D.<Box.<E>>();} }
    function p(d:D.<Box.<A>>){log+="p";} function p(x){log+="a";} const saved:any=p;
    saved(new B()); saved(new A()); const d:D.<Box.<B>>=new B();
    log+String(d instanceof D.<Box.<B>>);`;
  expect(evaluated(program)).toBe('aipitrue');
  expect(evaluated(log + `class D{} class S{#v:string="v";}
    partial class S{operator D(){log+=this.#v;return new D();}}
    const d:D=new S();log+String(d instanceof D);`)).toBe('vtrue');
});

test('source conversion groups compare the resolved destination in each lexical scope', () => {
  const prefix = log + 'class S {} class A {} partial class S { operator A(){log+="o";return new A();} }';
  expect(evaluated(prefix + `const raw:any=new S();const first:A=raw;
    { class A {} partial class S { operator A(){log+="i";return new A();} } const a:A=raw;log+=String(a instanceof A); }
    const last:A=raw;log+String(last instanceof A);`)).toBe('oitrueotrue');
  expect(observeScript(prefix + 'type Alias=A; partial class S { operator Alias(){return new A();} } new S();'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-duplicate-member' } });
  expect(evaluated(prefix + `function key(){log+="k";return "m";}
    try{eval('partial class S{[key()](){} operator A(){return new A();}}');}catch(e){log+="!";}
    const raw:any=new S();const a:A=raw;log+String(a instanceof A);`)).toBe('!otrue');
});

test('one contribution can overload an inbound operator and an exact arm still wins', () => {
  const types = log + 'class S{}class R{}class D{}';
  const add = 'partial class D{operator D(v:S){log+="s";return new D();}operator D(v:R){log+="r";return new D();}}';
  expect(evaluated(types+add+group+'saved(new S());saved(new R());log;')).toBe('sprp');
  expect(evaluated(types+'function p(v:D){log+="d";}function p(v:S){log+="x";}const f:any=p;f(new S());'+add+'f(new S());log;')).toBe('xx');
});

test('the selected class case owns the conversion group a partial would add', () => {
  const incoming = 'operator D(v:S){return new D.<string>();}';
  const part = 'partial class D<string>{'+incoming+'}';
  expect(evaluated('class S{}class D<T:type>{operator D(v:S){return new D();}}class D<string>{}'+part+
    'const s:any=new S();const d:D.<string>=s;String(d instanceof D.<string>);')).toBe('true');
  expect(observeScript('class S{}class D<T:type>{}class D<string>{'+incoming+'}'+part+'D.<string>;'))
    .toMatchObject({bodyEntered:false,diagnostic:{rule:'rt-duplicate-member'}});
});

test('known duplicate destinations are checked before keys while new destinations retain their evaluation order', () => {
  for (const [declared, repeated] of [
    ['Box.<string>', 'Box.<T:string>'], ['Box.<string>', 'Box'], ['Box.<string>', 'Box.<Text>'],
  ]) {
    const program = 'let keys=0;type Text=string;class Box<T:type=string>{}class S{operator '+declared+'(){return new Box.<string>();}}';
    const extension = 'partial class S{[key()](){}operator '+repeated+'(){return new Box.<string>();}}';
    expect(evaluated(program+'function key(){keys++;return "m";}let refused=false;try{eval('+JSON.stringify(extension)+');}catch(e){refused=e instanceof TypeError;}String(refused)+"/"+keys;')).toBe('true/0');
  }
  expect(evaluated(log + 'class A{}class Box<T:type>{static{log+="t";}}class S{operator A(){return new A();}}function key(){log+="k";throw "stop";}try{partial class S{[key()](){}operator Box.<boolean>(){return new Box.<boolean>();}}}catch(e){log+="!";}log;')).toBe('k!');
});

test('a partial publishes conversions together after all matching cached applications succeed', () => {
  expect(evaluated(plain + `function key(){saved(new S());return "m";}
    partial class D{operator D(v:S){log+="i";return new D();}[key()](){}}
    saved(new S());log;`)).toBe('aip');
  const cached = log + `class S{}class D<T:type>{}const a=D.<string>;const b=D.<boolean>;
    function p(x:D.<string>){log+="p";}function p(x){log+="a";}const f:any=p;let n=0;
    function key(){log+="k";if(++n===2)throw new Error("stop");return "m";}
    try{partial class D{operator D(v:S){log+="i";return new D.<T>();}[key()](){}}}catch(e){log+="!";}
    f(new S());log;`;
  expect(evaluated(cached)).toBe('kk!a');
});

test('a rejected part leaves its conversion available for a later valid registration', () => {
  expect(evaluated(plain + `function key(){throw new Error("stop");}
    try{partial class D{operator D(v:S){log+="x";return new D();}[key()](){}}}catch(e){log+="!";}
    saved(new S());eval('partial class D{operator D(v:S){log+="i";return new D();}}');saved(new S());log;`)).toBe('!aip');
  expect(evaluated(log + `class S{}class D<T:type>{}let n=0;function key(){log+="k";if(++n===1)throw new Error("first");return "m";}
    partial class D{operator D(s:S){log+="i";return new D.<T>();}[key()](){}}
    try{D.<string>;}catch(e){log+="!";}const d:D.<string>=new S();log+String(d instanceof D.<string>);`)).toBe('k!kitrue');
});

test('separate evaluations and dormant installer functions retain their own evidence', () => {
  expect(evaluated(log + `function make(){ class S{} class D{} function p(x:D){log+="p";}function p(x){log+="a";}
    function install(){partial class D{operator D(s:S){log+="i";return new D();}}}
    return [S,p,install];}
    const a:any=make();const b:any=make();const SA:any=a[0];const SB:any=b[0];
    a[2]();a[1](new SA());a[1](new SB());b[1](new SB());b[2]();b[1](new SB());log;`)).toBe('ipaaip');
  expect(observeScript('class S{}class D{}function unused(){partial class D{operator D(s:S){return new D();}}}const d:D=new S();'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
});

test('modules distinguish an available source contract from an installed conversion', async () => {
  for (const direction of ['source', 'inbound']) for (const invalid of [false,true]) {
    const result = invalid ? 'new D.<boolean>()' : 'new D.<string>()';
    const member = direction==='source' ? `partial class S<string>{operator D.<string>(){mark("c");return ${result};}}`
      : `partial class D<string>{operator D(x:S.<string>){mark("c");return ${result};}}`;
    const sources = {
      types:'export let log="";export function mark(x){log+=x;}export class S<T:type>{}export class D<T:type>{}',
      bridge:'export {S,D as Family,mark} from "types";',
      api:'import {S,Family as D,mark} from "bridge";function p(x:D.<string>){mark("p");}function p(x){mark("a");}export const saved:any=p;saved(new S.<string>());',
      add:'import {S,Family as D,mark} from "bridge";'+member,
      main:'import {S,D,log} from "types";import {saved} from "api";import "add";saved(new S.<string>());const d:D.<string>=new S.<string>();if(log!=="acpc"||!(d instanceof D.<string>))throw "trace "+log;',
    };
    expect(await observeModuleGraph(sources)).toMatchObject(invalid
      ? {status:'rejected',bodyEntries:[],diagnostic:{rule:'rt-assignability'}}
      : {status:'fulfilled',bodyEntries:['types','bridge','api','add','main']});
  }
});

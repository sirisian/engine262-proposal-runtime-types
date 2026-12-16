import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-spread-argument-contexts, #sec-bindarguments, #sec-literal-overload-ranking.
const exact = '9007199254740993';
const rounded = '9007199254740992';
const before = 'let log="";function mark():boolean{log+="m";return true;}const a:any=[true];const z:any=[];';
const wide = 'function h(v:uint64,t:boolean):string{return "b/"+String(v);}';
const text = 'function h(v:uint64,t:string):string{return "s/"+String(v);}';
const number = 'function h(v:number,t:string):string{return "n/"+String(v);}';
const group = wide + text;
const value = `(mark()?${exact}:0)`;
const small = '(mark()?2:256)';
const byte = 'function f(v:uint8,t:boolean):string{return "byte";}';
const real = 'function f(v:float32,t:string):string{return "float";}';
const other = 'function f(v:any,t:any):string{return "other";}';
const refused = { bodyEntered: false, diagnostic: { rule: 'rt-call-argument' } };
const late = { bodyEntered: true, errorClass: 'TypeError' };

for (const [name, defs] of [['single', wide], ['both', group], ['reverse', text + wide], ['different', wide + number]]) {
  const digits = name === 'different' ? rounded : exact;
  const iterator = (steps: string) => before + defs + `a[Symbol.iterator]=function*(){log+="i";${steps}log+="e";};`;
  test.each([
    [`...a,v:${value}`, 'iem'],
    [`${value},...a`, 'mie'],
  ])(`${name} evaluates %s once in source order`, (args, events) => {
    const call = `const result=h(${args});log+"/"+result;`;
    expect(evaluated(iterator('yield true;') + call)).toBe(`${events}/b/${digits}`);
    if (name !== 'single') {
      expect(evaluated(iterator('yield "t";') + call)).toBe(`${events}/${name === 'different' ? 'n' : 's'}/${digits}`);
    }
    expect(evaluated(iterator('throw Error("stop");') + `try{h(${args});}catch(e){log+=e.name;}log;`))
      .toBe(events === 'iem' ? 'iError' : 'miError');
    expect(observeScript(iterator('') + call)).toMatchObject(late);
    if (name !== 'single') expect(observeScript(iterator('yield true;yield false;') + call)).toMatchObject(late);
  });
}

test.each([
  '...a,v:9007199254740993',
  '...a,v:2**53+1',
  '...a,v:mark()?2**53+1:2n**8n',
  `...a,v:(log+="a",${value})`,
  `...z,${value},...a`,
  `...z,${value},t:true`,
  `...z,t:true,...z,v:${value}`,
  `${value},...Composite.<[boolean]>([true])`,
  `...[${value}],t:true`,
  `...{v:${value},get t(){return true;}}`,
  `...a,v:1,v:${value}`,
  `...a,v:false||9007199254740993`,
])('the common width is available for %s', (args) => {
  expect(evaluated(before + group + `h(${args});`)).toBe('b/' + exact);
});

test('a later name can move an earlier positional to a different domain', () => {
  const defs = before + 'function h(v:uint64,t:number):string{return String(v)+"/"+String(t);}' + text;
  expect(evaluated(defs + `const b:any={v:uint64(4)};h(${value},...b);`)).toBe('4/' + rounded);
  expect(evaluated(defs + `const b:any=[1];h(${value},...b);`)).toBe(rounded + '/1');
  expect(evaluated(defs + `const b:any=[1];h(...b,v:${value});`)).toBe(exact + '/1');
  expect(evaluated(defs + `h(${value},1,...z);`)).toBe(exact + '/1');
});

test('use only a surviving label to exclude a sibling', () => {
  const defs = before + wide + number;
  expect(evaluated(defs + `h(...z,t:true,v:${value});`)).toBe('b/' + exact);
  expect(evaluated(defs + `h(t:true,...z,v:${value});`)).toBe('b/' + rounded);
  expect(evaluated(defs + `h(t:true,...{get t(){return "x";}},v:${value});`)).toBe('n/' + rounded);
});

test.each([
  ['uint64|undefined', value, exact],
  ['bigint', value, exact],
  ['decimal32', '0.1', '0.1'],
  ['rational8', '0.1', '1/10'],
])('both declarations agree on %s', (type, input, result) => {
  expect(evaluated(before + group.replaceAll('uint64', type) + `h(...a,v:${input});`)).toBe('b/' + result);
});

test('a possible untyped positional call supplies no width', () => {
  expect(evaluated(before + wide + `function h(){return "plain";}h(${value},...a);`)).toBe('b/' + rounded);
});

test.each([
  [`...a,v:${small}`, 'other'],
  [`${small},...[true]`, 'other'],
  [`...z,${small},...a`, 'other'],
  [`v:${small},...{get t(){return true;}}`, 'other'],
  ['...a,v:mark()?2:2n**8n', 'other'],
  ['...a,v:mark()?2:3', 'byte'],
  [`...a,v:${small},v:2`, 'byte'],
  [`...a,v:2,v:${small}`, 'other'],
  [`...["s"],v:${small}`, 'float'],
  [`...[${small}],t:true`, 'other'],
])('retain only the actual occurrence in %s', (args, target) => {
  for (const defs of [byte + real + other, other + real + byte]) {
    expect(evaluated(before + defs + `f(${args});`)).toBe(target);
  }
});

test('a getter can replace the rejected source after its test ran', () => {
  expect(evaluated(before + byte + other + `f(v:${small},...{get v(){log+="g";return 2;},t:true})+"/"+log;`)).toBe('byte/mg');
});

test('a known failure precedes execution only if no placement remains', () => {
  const defs = before + byte + byte.replace('boolean', 'string');
  expect(observeScript(defs + `f(...a,v:${small});`)).toMatchObject(refused);
  expect(observeScript(before + byte + real + `f(...a,v:${small});`)).toMatchObject(late);
  expect(evaluated(defs + `f(v:${small},...{get v(){return 2;},t:true});`)).toBe('byte');
});

test('storage and dynamic inputs do not acquire literal permission or silently wrap', () => {
  const defs = before + byte + other;
  expect(evaluated(defs + 'let n:number=2;f(...a,v:n);')).toBe('other');
  expect(evaluated(defs + `const g:any=f;g(...a,v:${small});`)).toBe('byte');
  expect(observeScript(before + byte + byte.replace('boolean', 'string')
    + 'function run(n:any){return f(...a,v:mark()?n:2);}run(256);')).toMatchObject(late);
});

test('a replacement iterator observes the constructed element but supplies its own value', () => {
  const defs = before + group;
  expect(evaluated(defs + 'Array.prototype[Symbol.iterator]=function*(){log+=String(this[0]);yield 7;};'
    + `h(...[${value}],t:true)+"/"+log;`)).toBe('b/7/m' + exact);
  expect(evaluated(defs + `h(...{v:${value},*[Symbol.iterator](){log+=String(this.v);yield 7;}},t:true)+"/"+log;`))
    .toBe('b/7/m' + exact);
  expect(evaluated(before + byte + other + 'Array.prototype[Symbol.iterator]=function*(){yield 2;};'
    + `f(...[${small}],t:true);`)).toBe('byte');
});

test('callee identity is fixed before the first argument runs', () => {
  const replace = 'globalThis.h=(t,v)=>String(Reflect.typeOf(v))+"/"+String(v);';
  expect(evaluated(before + group + 'const f=h;' + replace + `f(...a,v:${value})+"|"+h(...a,v:${value});`))
    .toBe(`b/${exact}|number/${rounded}`);
  expect(evaluated(before + group + `a[Symbol.iterator]=function*(){${replace}yield true;};h(...a,v:${value});`))
    .toBe('b/' + exact);
  expect(evaluated(before + group + `const f:any=h;f(...a,v:${value});`)).toBe('b/' + rounded);
  expect(evaluated(before + group + `h?.(...a,v:${value});`)).toBe('b/' + exact);
  expect(evaluated(before + group + `const f:any=null;f?.(...(log+="i",a),v:${value});log+"-";`)).toBe('-');
});

test('closure from a result or explicit specialization precedes contextualization', () => {
  const generic = 'function h<T:type>(v:T,t:boolean):T{return v;}';
  expect(evaluated(before + generic + 'function h(v:boolean,t:string):boolean{return false;}'
    + `const n:uint64=h(...a,v:${value});String(n);`)).toBe(exact);
  expect(evaluated(before + generic + generic.replace('boolean', 'string')
    + `String(h.<uint64>(...a,v:${value}));`)).toBe(exact);
});

test('a re-export retains the contracts while the caller owns the operands', async () => {
  expect(await observeModuleGraph({
    api: group + 'export {h};',
    bridge: 'export {h} from "api";',
    main: 'import {h} from "bridge";' + before + `if(h(...a,v:${value})!=="b/${exact}"||log!=="m")throw Error("precision");`,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['api', 'bridge', 'main'] });
});

test('a spread can invalidate a reserved reference before dispatch', () => {
  const defs = before + 'function f(ref s:uint8,v:uint64,t:boolean):string{log+="b";s=3;return String(v);}'
    + 'function f(ref s:uint8,v:uint64,t:string):string{return "s";}let o:[].<uint8>=[2];';
  expect(evaluated(defs + `f(ref o[0],...a,v:${value})+"/"+o[0];`)).toBe(exact + '/3');
  expect(evaluated(defs + 'a[Symbol.iterator]=function*(){log+="i";o.reserve(64);yield true;};'
    + `try{f(ref o[0],...a,v:${value});}catch(e){log+=e.name;}log;`)).toBe('imTypeError');
});

test('named and positional homogeneous rests receive each surviving occurrence', () => {
  const arm = (v: string, t: string, result: string) => `function f(t:${t},...v:[].<${v}>):string{return ${result};}`;
  const same = before + arm('uint64', 'boolean', 'String(v[0])') + arm('uint64', 'string', '"s"');
  const different = before + arm('uint8', 'boolean', '"byte"') + arm('float32', 'string', '"float"') + arm('any', 'any', '"any"');
  expect(evaluated(same + `f(...a,v:${value});`)).toBe(exact);
  expect(evaluated(same + `f(...a,${value});`)).toBe(exact);
  for (const args of [`...a,v:${small}`, `...a,${small}`, `...a,v:2,${small}`]) {
    expect(evaluated(different + `f(${args});`)).toBe('any');
  }
});

test('inherited and abstract methods keep a common width', () => {
  expect(evaluated(before + `class B{${wide.replace('function ', '')}}class D extends B{${text.replace('function ', '')}}`
    + `new D().h(...a,v:${value});`)).toBe('b/' + exact);
  expect(evaluated(before + 'abstract class B{h(v:uint64,t:boolean):string;h(v:uint64,t:string):string;}'
    + 'class D extends B{h(v:uint64,t:boolean|string):string{return String(v);}}'
    + `function run(b:B){return b.h(...a,v:${value});}run(new D());`)).toBe(exact);
});

for (const [kind, invoke] of [['new', 'new B(args);'], ['super', 'class D extends B{constructor(){super(args);}}new D();']]) {
  test(`${kind} keeps the width and refuses a disproved conversion after placement`, () => {
    const write = 'class B{constructor(v:uint64,t:boolean){log+=String(v);}constructor(v:uint64,t:string){log+="s";}}';
    const choose = 'class B{constructor(v:uint8,t:boolean){log+="/byte";}constructor(v:any,t:any){log+="/other";}}';
    expect(evaluated(before + write + invoke.replace('args', `...a,v:${value}`) + 'log;')).toBe('m' + exact);
    for (const args of [`...a,v:${small}`, `${small},...a`]) {
      expect(evaluated(before + choose + invoke.replace('args', args) + 'log;')).toBe('m/other');
    }
  });
}

test.each([
  ['', 'other'],
  ['this[0]=2;', 'byte'],
  ['Object.defineProperty(this,"0",{value:2});', 'byte'],
  ['Object.defineProperty(this,"0",{enumerable:false});', 'other'],
])('the intrinsic step takes the live data contribution after %s', (mutation, target) => {
  const defs = before + byte + other + 'const it=Array.prototype[Symbol.iterator];'
    + `Array.prototype[Symbol.iterator]=function(){${mutation}return it.call(this);};`;
  expect(evaluated(defs + `f(...[${small}],t:true);`)).toBe(target);
});

test.each([
  ['', 'other'],
  ['this.v=2;', 'byte'],
  ['delete this.v;this.v=2;', 'byte'],
  ['Object.defineProperty(this,"v",{value:2});', 'byte'],
  ['Object.defineProperty(this,"v",{configurable:false});', 'other'],
])('the named read takes the live data contribution after %s', (mutation, target) => {
  expect(evaluated(before + byte + other + `f(...{get t(){${mutation}return true;},v:${small}});`)).toBe(target);
});

test('a fresh child can lose its destination while keeping its own domain or exclusion', () => {
  const defs = before + byte + real + other + 'let n:number=2;const b:any=2;';
  for (const args of ['...[n],t:true', '...[n],...a', '...{v:n,get t(){return true;}}', `...[${small}],...a`, `...z,...[${small},true]`]) {
    expect(evaluated(defs + `f(${args});`)).toBe('other');
  }
  expect(evaluated(defs + 'f(...[b],t:true);')).toBe('byte');
  expect(evaluated(defs + `f(...[${small},"s"]);`)).toBe('float');
  expect(evaluated(defs + `const saved=[${small}];f(...saved,t:true);`)).toBe('byte');
  expect(evaluated(defs + `f(...{v:${small},*[Symbol.iterator](){yield this.v;yield true;}});`)).toBe('byte');
});

test('a failing projected initializer alone cannot cause a static error', () => {
  const defs = before + byte + byte.replace('boolean', 'string');
  const call = `f(...[${small}],t:true);`;
  expect(observeScript(defs + call)).toMatchObject(late);
  expect(evaluated(defs + 'Array.prototype[Symbol.iterator]=function*(){yield 2;};' + call)).toBe('byte');
});

test('the named rest yields a required suffix or leaves an explicitly pinned suffix alone', () => {
  const defs = before + 'function f(...v:[].<uint64>,t:boolean):string{return String(v[0]);}'
    + 'function f(...v:[].<uint64>,t:string):string{return "s";}';
  expect(evaluated(defs + `f(...z,v:${value},true);`)).toBe(exact);
  expect(evaluated(defs + `f(...z,v:${value},t:true);`)).toBe(exact);
});

test('the abstract view and implementation use the same surviving occurrence', () => {
  const defs = before + 'abstract class B{f(v:uint8,t:boolean):string;f(v:any,t:any):string;}'
    + 'class D extends B{f(v:uint8,t:boolean):string{return "byte";}f(v:any,t:any):string{return "other";}}';
  for (const args of [`...a,v:${small}`, `...z,t:true,v:${small}`]) {
    expect(evaluated(defs + `function run(d:B){return d.f(${args});}run(new D());`)).toBe('other');
  }
  expect(evaluated(defs + `function run(d:B){return d.f(...a,v:${small},v:1);}run(new D());`)).toBe('byte');
});

test('constructor selection uses actual surviving indices including reversals and overwrites', () => {
  const defs = before + 'class B{constructor(v:uint8,t:boolean){log+="b";}constructor(v:any,t:any){log+="o";}}';
  expect(evaluated(defs + `new B(...z,t:true,v:${small});log;`)).toBe('mo');
  expect(evaluated(defs + `new B(...a,v:${small},v:2);log;`)).toBe('mb');
  expect(evaluated(defs + `const C:any=B;new C(...a,v:${small});log;`)).toBe('mb');
  expect(evaluated(defs + 'let n:number=2;new B(...a,v:n);log;')).toBe('o');
});

test('a pinned sibling can establish both the Composite shape and numeric width', () => {
  const defs = before + 'function f(v:uint64,t:boolean,k:Composite.<{x:uint8}>):string{return String(v)+"/"+k.x;}'
    + 'function f(v:uint64,t:string,k:Composite.<{x:uint16}>):string{return "s";}';
  expect(evaluated(defs + `f(...z,v:${value},t:true,k:Composite({x:1}));`)).toBe(exact + '/1');
});

test('a short-circuit guard with pending flow after the spread supplies no failed trial', () => {
  const defs = before + group + 'function cond(x:boolean):boolean{log+=x?"t":"f";return x;}';
  for (const [arg, expected] of [
    [`cond(true)&&${value}||3`, 'tm/b/' + exact],
    [`cond(false)&&${value}||3`, 'f/b/3'],
    [`cond(true)&&${exact}||3`, 't/b/' + exact],
  ]) {
    expect(evaluated(defs + `const r=h(...a,v:${arg});log+"/"+r;`)).toBe(expected);
  }
});

test('construction also carries the checked exclusion without a spread', () => {
  const defs = before + 'class B{constructor(v:uint8,t:boolean){log+="b";}constructor(v:any,t:any){log+="o";}}';
  expect(evaluated(defs + `new B(${small},true);log;`)).toBe('mo');
  expect(evaluated(defs + `class D extends B{constructor(){super(${small},true);}}new D();log;`)).toBe('mo');
});

test.each([
  ['single', wide],
  ['group', group],
  ['reverse', text + wide],
])('%s preserves a whole-array projection without assuming its traversal', (_, defs) => {
  expect(evaluated(before + defs + `h(...[${value},true])+"/"+log;`)).toBe('b/' + exact + '/m');
  const replace = 'Array.prototype[Symbol.iterator]=function*(){log+="i";yield 7;yield true;};';
  expect(evaluated(before + defs + replace + 'h(...["x",false])+"/"+log;')).toBe('b/7/i');
});

test('new and super evaluate the trailing iterator before the actual admission', () => {
  const defs = before + 'class B{constructor(v:uint64,t:boolean){log+="/"+String(v);}constructor(v:uint64,t:string){log+="s";}}'
    + 'Array.prototype[Symbol.iterator]=function*(){log+="i";yield 7;yield true;};';
  expect(evaluated(defs + 'new B(...["x",false]);log;')).toBe('i/7');
  expect(evaluated(defs + 'class D extends B{constructor(){super(...["x",false]);}}new D();log;')).toBe('i/7');
});

test('a declared construct view reorders once and forwards only the surviving evidence', () => {
  const defs = before + 'function Body(v,t){log+="/"+String(Reflect.typeOf(v))+"/"+String(v)+"/"+String(t);}'
    + 'type T={new(v:uint8,t:boolean):object;new(v:any,t:any):object};';
  for (const args of [`...a,v:${small}`, `...z,t:true,v:${small}`, `...[${small},true]`]) {
    expect(evaluated(defs + `function run(C:T){new C(${args});}run(Body);log;`)).toBe('m/number/2/true');
  }
  expect(evaluated(defs + `function run(C:T){new C(...a,v:${small},v:2);}run(Body);log;`)).toBe('m/uint.<8>/2/true');
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-construct-signatures, #sec-published-return-types and #sec-module-type-checking-order.
const factory = `
  function make<T:type,N:uint8>(v:T) {
    class A<X:uint8> {}
    class A<const M> where M>4 { m:T=v; }
    class Mid<K:uint8> extends A.<K> {}
    class B<U:uint8> extends Mid.<U> {
      m(x:T):T { return x; }
      identity<T:type>(x:T):T { return x; }
    }
`;
const typed = 'const C:new()=>B.<N>=B.<N>;return C;}';
const bare = 'return B.<N>;}';
const keys = 'export const key=Symbol("read"),other=Symbol("read");';
const via = 'export {key as read} from "keys";';
const imports = 'import {read as k} from "via";';
const producer = imports + 'export ' + factory.replace('m:T', '[k]:T').replace('m(x:', '[k](x:');
const client = imports + 'import {make} from "lib";';
const run = (end: string, body: string) => observeModuleGraph({ keys, via, lib: producer + end, main: client + body });
const rejected = (code: string) => ({
  status: 'rejected', errorClass: 'StaticTypeError', bodyEntries: ['keys', 'via', 'lib'],
  diagnostic: { code, phase: 'pre-evaluation' },
});
const success = { status: 'fulfilled', bodyEntries: ['keys', 'via', 'lib', 'main'] };

for (const [name, end, receiver] of [
  ['instance', 'return new B.<N>();}', 'K'],
  ['closure over saved constructor', 'const C=B.<N>;return ()=>new C();}', 'K()'],
  ['standalone construct signature', typed, 'new K()'],
  ['braced construct signature', 'const C:{new():B.<N>}=B.<N>;return C;}', 'new K()'],
  ['returned call', 'function build():new()=>B.<N>{return B.<N>;}return build();}', 'new K()'],
]) {
  test.each([[2, 'RT_ASSIGNABILITY'], [7, 'RT_NOT_CALLABLE']] as const)(
    name + ' checks an imported key before the consumer calls make.<string,%i>', async (n, code) => {
      const use = `const K=make.<string,${n}>("ok");function bad<T:type>(x:T):void{${receiver}[k](1);}`;
      expect(await run(end, use)).toMatchObject(rejected(code));
    },
  );
}

test('a stored constructor and a stored instance can cross a barrel without their local class', async () => {
  const lib = producer + typed + 'export const K=make.<string,2>("v");export const instance=new K();';
  const bridge = 'export {K as Build,instance as item} from "lib";';
  for (const expression of ['new Build()', 'item']) {
    const main = imports + `import {Build,item} from "bridge";function bad():void{${expression}[k](2);}`;
    expect(await observeModuleGraph({ keys, via, lib, bridge, main })).toMatchObject({
      ...rejected('RT_ASSIGNABILITY'), bodyEntries: ['keys', 'via', 'lib', 'bridge'],
    });
  }
});

test('an imported factory keeps the selected field, method and independent inner parameter', async () => {
  expect(await run(typed, `
    const I=make.<string,7>("first"),J=make.<uint8,2>(7);
    const x=new I(),y=new J();
    function set(ref a:string) { a="last"; }
    set(ref x[k]);
    const text:string=x[k],n:uint8=y[k](7),label:string=y.identity.<string>("name");
    if(text!=="last"||n!==7||label!=="name")throw 1;
  `)).toMatchObject(success);
});

test.each([
  ['read', 'const bad:uint8=x[k];', 'RT_ASSIGNABILITY'],
  ['write', 'x[k]=1;', 'RT_ASSIGNABILITY'],
  ['borrow', 'function set(ref v:uint8){v=1;}set(ref x[k]);', 'RT_REFERENCE_ARGUMENT'],
])('a constructed field retains its %s contract', async (_, use, code) => {
  expect(await run(typed, 'const K=make.<string,7>("v");const x=new K();' + use)).toMatchObject(rejected(code));
});

test('an equal Symbol description and a shadowing argument do not establish the key', async () => {
  const main = client + 'import {other} from "keys";const K=make.<string,7>("v");'
    + 'function bad(k:any):void{new K()[k](1);new K()[other](1);}';
  expect(await observeModuleGraph({ keys, via, lib: producer + typed, main })).toMatchObject(success);
});

test.each([bare, 'const C:any=B.<N>;return C;}', 'const C:new()=>B.<N>=B.<N>;const erased:any=C;return erased;}'])(
  'an unproved or erased result stays dynamic through %s', async (end) => {
    const use = 'const K=make.<string,7>("v");function f(){new K()[k](1);}';
    expect(await run(end, use)).toMatchObject(success);
    expect(await run(end, use + 'f();')).toMatchObject({ ...success, status: 'rejected', errorClass: 'TypeError' });
  },
);

const two = 'const I=make.<string,7>("first"),J=make.<string,7>("second");';
test.each([
  'const x=new I(),y=new J();',
  'function first(){return new I();}const x=first(),y=new J();',
  'function pass(){return I;}const saved=pass();const x=new saved(),y=new J();',
  'const x=Reflect.construct(I,[]),y=Reflect.construct(J,[],J);',
])('a successful construction retains its own activation through %s', (use) => {
  const check = '[x.m,y.m,I===J,x instanceof I,x instanceof J,y instanceof I,y instanceof J].join("/");';
  expect(evaluated('class B{m:boolean=false;}' + factory + typed + two + use + check)).toBe('first/second/false/true/false/false/true');
});

test('a constructor may replace the instance but a checked normal result must still satisfy its view', () => {
  const source = 'let calls=0;class P<T:type>{m(x:T):T{return x;}constructor(){calls++;return {m(x){return x;}};}}';
  expect(observeScript(source + 'function bad(k:new()=>P.<string>){new k().m(1);}')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' },
  });
  expect(evaluated(source + `
    function run(k:new()=>P.<string>){try{new k();}catch(e){return e.name;}}
    const K=P.<string>;const raw=new K().m(1);
    [raw,run(K),calls].join("/");
  `)).toBe('1/TypeError/2');
});

test('an opaque constructor returning the next activation fails without retrying', () => {
  const build = `
    function Body(){calls++;return other;}
    const C:new()=>B.<N>=Body;
    other=new B.<N>();
    return C;
  }`;
  const activations = (first: number, second: number) => `const I=make.<string,${first}>("first"),J=make.<string,${second}>("second");`;
  const run = `
    let log="";
    try{log+=new I().m;}catch(e){log+=e.name;}
    const y=new J();
    [log,y===other,y.m,calls].join("/");
  `;
  expect(evaluated('let calls=0;let other:any;' + factory + build + activations(7, 8) + run)).toBe('TypeError/true/second/2');
  // Two activations with the same arguments make classes of one type (#sec-dependent-result-instantiation).
  expect(evaluated('let calls=0;let other:any;' + factory + build + activations(7, 7) + run)).toBe('second/true/second/2');
});

test('construction does not keep a reference live across relocation', async () => {
  const body = 'const K=make.<[].<uint8>,7>([7]);const x=new K();let ref e=x[k][0];x[k].reserve(64);e;';
  expect(await run(typed, body)).toMatchObject({ ...success, status: 'rejected', errorClass: 'TypeError' });
});

test.each(['new()=>Missing', '{new():Missing}'])('an unresolved result in %s has its own type-evaluation diagnostic', (view) => {
  for (const source of [`type Build=${view};`, `function f():${view}{class Missing{}return Missing;}`]) {
    expect(observeScript(source)).toMatchObject({
      bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code: 'RT_TYPE_EVALUATION', phase: 'pre-evaluation' },
    });
  }
});

test('invalid construct results are diagnosed while a forward class reference resolves', () => {
  for (const source of ['type Build=new()=>Math;', 'type Build={new():string};']) {
    expect(observeScript(source)).toMatchObject({
      bodyEntered: false, diagnostic: { code: 'RT_TYPE_REQUIRED', phase: 'static' },
    });
  }
  expect(evaluated('type Build=new()=>P;class P{}function f(k:Build){return new k();}String(f(P) instanceof P);')).toBe('true');
});

test('an open construct result completes under the actual type argument', () => {
  expect(evaluated(`
    class C{v:string="ok";}
    function pick<T:type>():new()=>T{return C;}
    const K=pick.<C>();const x=new K();
    try{pick.<string>();}catch(e){x.v+"/"+e.name;}
  `)).toBe('ok/TypeError');
});

test.each([
  ['new K()', 'TypeError'],
  ['Reflect.construct(K,[])', 'TypeError'],
  ['Reflect.construct(K,[],K)', 'TypeError'],
  ['Reflect.construct.call(null,K,[])', 'TypeError'],
  ['Reflect.construct.bind(null,K)([])', 'TypeError'],
  ['Reflect.construct(K,[],class Other{})', 'ok'],
])('a constructor produced by %s carries only its checked result view', (expression, expected) => {
  expect(evaluated(`
    class R {}
    let calls=0;
    function Body(){calls++;return {};}
    function Outer(){return Body;}
    const K:new()=>new()=>R=Outer;
    let log="ok";
    try{Reflect.construct(${expression},[]);}catch(e){log=e.name;}
    const raw:any=${expression};
    Reflect.construct(raw,[]);
    [log,raw===Body,calls].join("/");
  `)).toBe(`${expected}/true/2`);
});

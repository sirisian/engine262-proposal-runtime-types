import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-class-replacement-contracts and #sec-typed-classes.
const method = 'm(x:uint8):uint8{return x;}';
const field = 'm:uint8=7;';
const getter = 'get m():string{return "hidden";}';
const parent = 'class Z{' + field + '}function choose(){return Z;}';
const primary = 'class B<T:type> extends choose(){' + method + '}';
const replacement = 'class B<uint8>{m:uint8=8;}';
const open = parent + primary;
const early = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code: 'RT_SPECIALIZATION_CONTRACT' } };
const late = { bodyEntered: true, errorClass: 'TypeError' };

test('an unknown ancestor can put storage ahead of the method without erasing the public key', () => {
  expect(evaluated(open + replacement + `
    function read(v:B.<string>):uint8{return v.m;}
    const n:uint8=new B.<uint8>().m;
    String(read(new B.<string>()))+"/"+String(n);
  `)).toBe('7/8');
  expect(observeScript(open + 'class B<uint8>{}')).toMatchObject(early);
  expect(observeScript(open + 'class B<uint8>{protected m:uint8=1;}')).toMatchObject(early);
  expect(observeScript(open + 'class B<uint8>{#m:uint8=1;static m:uint8=2;}')).toMatchObject(early);
});

test('the family cannot promise a call but a selected declaration still determines its own type', () => {
  expect(observeScript(open + replacement + 'new B.<string>().m(1);')).toMatchObject(late);
  expect(observeScript(open + replacement + 'new B.<uint8>().m(1);')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_NOT_CALLABLE' },
  });
  expect(evaluated(open + 'class B<uint8>{m(x:string):string{return x;}}new B.<uint8>().m("ok");')).toBe('ok');
});

test.each([method, getter, getter + 'set m(x:string){}'])('an admitted instance can have a writable field ahead of %s', (member) => {
  expect(evaluated(parent + 'class B<T:type> extends choose(){' + member + '}' + replacement + `
    function set(v:B.<string>):uint8{v.m=9;return v.m;}
    String(set(new B.<string>()))+"/"+String(new B.<uint8>().m);
  `)).toBe('9/8');
});

test('publication can compute a primary key once, selection never repeats it or invokes a getter', () => {
  expect(evaluated(`
    let log="";
    function choose(){throw 0;}
    function key(){log+="K";return "m";}
    class B<T:type> extends choose(){[key()]:uint8=7;get m():string{log+="G";return "x";}}
    class B<uint8>{get m():uint8{log+="S";return 8;}}
    const before=log;const K=B.<uint8>;const J=B.<uint8>;
    before+"/"+log+"/"+String(J===K);
  `)).toBe('K/K/true');
});

test.each([
  ['own writable field', open.replace(method, field), 'readonly m:uint8=0;'],
  ['independent field', open.replace(method, method + 'n:uint8=1;'), field + 'n:string="";'],
  ['explicit constructor', open.replace(method, method + 'constructor(ref x:uint8){super();}'), field + 'constructor(x:uint8){}'],
  ['interface method', 'interface I{m(x:uint8):uint8;}' + open.replace('choose(){m(', 'choose() implements I{m('), field],
  ['abstract method', parent + 'abstract class B<T:type> extends choose(){m(x:uint8):uint8;}', field],
  ['abstract getter', parent + 'abstract class B<T:type> extends choose(){get m():string;}', field],
  ['abstract setter', parent + 'abstract class B<T:type> extends choose(){set m(x:string);}', field],
  ['interface applied to inherited method', 'interface I{m(x:uint8):uint8;}' + parent
    + 'class Mid extends choose(){' + method + '}class B<T:type> extends Mid implements I{}', field],
  ['inherited interface', 'interface I{m(x:uint8):uint8;}' + parent
    + 'class Mid extends choose() implements I{' + method + '}class B<T:type> extends Mid{' + method + '}', field],
  ['closed method', 'class Z{static m:uint8=0;#m:uint8=1;}' + primary.replace('choose()', 'Z'), field],
  ['known inherited field', parent + primary.replace('choose()', 'Z'), method],
  ['independent reference mode', 'class B<T:type>{m(ref x:T):void{}}', 'm(x:uint8):void{}'],
  ['replacement object from construction', 'class Z{constructor(){return {m:7};}}' + primary.replace('choose()', 'Z'), field],
])('storage uncertainty cannot waive a separate obligation from %s', (_, declaration, body) => {
  expect(observeScript(declaration + 'class B<uint8>{' + body + '}')).toMatchObject(early);
});

const computed = 'function pick(){return true;}class Z{[pick()?"m":"alt"]:uint8=7;}';
const derived = 'class Middle extends Z{}class B<T:type> extends Middle{' + method + '}';

test('only a reachable computed field key can mask a method through an intermediate class', () => {
  expect(evaluated(computed + derived + replacement + 'const n:uint8=new B.<string>().m;String(n);')).toBe('7');
  expect(observeScript(computed.replace('"m"', '"other"') + derived + replacement)).toMatchObject(early);
  expect(observeScript(computed + derived.replace(method, method + 'n(ref x:uint8):void{}')
    + 'class B<uint8>{' + field + 'n(x:uint8):void{}}')).toMatchObject(early);
});

test('a computed field declared alongside the method can win, super still starts at the prototype', () => {
  expect(evaluated(`
    function key(){return "m";}
    class A<T:type>{${method}[key()]:uint8=7;}
    class A<uint8>{m:uint8=8;}
    class D extends A.<string>{call(){return super.m(2);}}
    const d=new D();const n:uint8=d.m;String(n)+"/"+String(d.call());
  `)).toBe('7/2');
});

test('a possible ancestor field can hide a prototype without adding a new required key', () => {
  const ancestor = 'class A<U:type>{}class A<uint8>{m:uint8=7;extra:uint8=9;}';
  const child = 'class B<T:type> extends A.<T>{' + method + '}';
  const special = 'class B<boolean>{m:uint8=8;}';
  expect(evaluated(ancestor + child + special + `
    const n:uint8=new B.<uint8>().m;
    String(n)+"/"+String(new B.<string>().m(2))+"/"+String(new B.<boolean>().m);
  `)).toBe('7/2/8');
  expect(observeScript(ancestor + child + 'new B.<uint8>().m(2);')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_NOT_CALLABLE' },
  });
  expect(observeScript(ancestor + child + 'new B.<string>().m("wrong");')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' },
  });
  expect(observeScript(ancestor.replace('m:uint8', 'other:uint8') + child + special)).toMatchObject(early);
  expect(observeScript(ancestor + child.replace('A.<T>', 'A.<string>') + special)).toMatchObject(early);
});

const variants = 'class A<U:type>{}class A<uint8>{m:uint8=7;extra:uint8=9;}';
const forwarding = 'class M<S:type> extends A.<S>{}class N<V:type> extends M.<V>{}';
const leaf = 'class B<T:type> extends N.<T>{' + method + '}';

test('an empty generic parent forwards field evidence through each application independently', () => {
  const source = variants + forwarding + leaf;
  expect(observeScript(source + 'function call(v:B.<uint8>){v.m(2);}')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_NOT_CALLABLE' },
  });
  expect(observeScript(source + 'new B.<string>().m("wrong");')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' },
  });
  expect(evaluated(source + 'class B<boolean>{m:uint8=8;}' + `
    const u=new B.<uint8>();const s=new B.<string>();
    String(u.extra)+"/"+String(s.m(2))+"/"+String(u.m)+"/"+String(new B.<boolean>().m);
  `)).toBe('9/2/7/8');
});

test('a fixed ancestor beyond a forwarder contributes required storage to every replacement', () => {
  const source = variants + forwarding + leaf.replace('N.<T>', 'N.<uint8>');
  expect(observeScript(source + 'class B<boolean>{' + method + 'extra:uint8=9;}')).toMatchObject(early);
  expect(observeScript(source + 'class B<boolean>{' + field + '}')).toMatchObject(early);
  expect(evaluated(source + 'class B<boolean>{m:uint8=8;extra:uint8=9;}String(new B.<boolean>().m);')).toBe('8');
});

test('an inherited masked method recovers the selected field and its writability', () => {
  const source = variants.replace('m:uint8', 'readonly m:uint8') + leaf.replace('N.<T>', 'A.<T>') + 'class C<U:type> extends B.<U>{}';
  expect(observeScript(source + 'function read(v:C.<uint8>){v.m(2);}')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_NOT_CALLABLE' },
  });
  expect(observeScript(source + 'function write(v:C.<uint8>){v.m=2;}')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_READONLY_STORE' },
  });
});

test('closing a selector keeps an independent computed field in the intervening class', () => {
  const names = 'function key(){return "m";}class M<S:type> extends A.<S>{[key()]:uint8=1;}';
  const source = variants + names + leaf.replace('N.<T>', 'M.<string>');
  expect(evaluated(source + 'class B<boolean>{m:uint8=8;}String(new B.<string>().m);')).toBe('1');
});

test('a later Script can satisfy the public key through the actual parent and retry a missing key', () => {
  expect(evaluatedSequence([
    `let effects=0;class Empty{}class Full{${field}}let Base=Empty;
     function choose(){throw 0;}${primary}class B<uint8> extends Base{static{effects++;}}`,
    `let failure;try{B.<uint8>;}catch(e){failure=e.name;}
     Base=Full;const K=B.<uint8>;const J=B.<uint8>;
     failure+"/"+String(new K().m)+"/"+String(K===J)+"/"+String(effects);`,
  ])).toBe('TypeError/7/true/2');
});

test('a selected computed field is checked once per attempt against the independent primary field', () => {
  const declaration = `
    let key="missing",effects=0;
    function nameOf(){effects++;return key;}
    class B<T:type>{m:T;}
    class B<uint8>{[nameOf()]:uint8=8;}
  `;
  expect(evaluated(declaration + `
    const Family:any=B;let failure;try{Family.<uint8>;}catch(e){failure=e.name;}
    key="m";const K=Family.<uint8>;const J=Family.<uint8>;
    failure+"/"+String(new K().m)+"/"+String(K===J)+"/"+String(effects);
  `)).toBe('TypeError/8/true/2');
  expect(observeScript(declaration.replace('"missing"', '"m"').replace(':uint8=8', ':string=""') + 'B.<uint8>;')).toMatchObject(late);
  expect(observeScript(declaration.replace('nameOf()]', 'key?"other":"else"]'))).toMatchObject(early);
});

test('an inferred method body reads through the instance and keeps the actual field result', () => {
  const family = derived.replace(method, method + ' read(){return this.m;}');
  expect(evaluated(computed + family + 'const x:uint8=new B.<uint8>().read();String(x);')).toBe('7');
});

test('an uncertain capability retains the exact public Symbol key', () => {
  const source = 'const key=Symbol("m");const other=Symbol("m");class Z{[key]:uint8=1;}'
    + 'function choose(){return Z;}class B<T:type> extends choose(){[key]():string{return "hidden";}}';
  expect(evaluated(source + 'class B<uint8>{[key]:uint8=8;}String(new B.<uint8>()[key]);')).toBe('8');
  expect(observeScript(source + 'class B<uint8>{[other]:uint8=8;}')).toMatchObject(early);
});

test('a computed case field cannot discard the primary reference mode', () => {
  expect(observeScript('class B<T:type>{m(ref x:uint8):void{}}function key(){return "m";}'
    + 'class B<uint8>{[key()]:(x:uint8)=>void=x=>{};}B.<uint8>;')).toMatchObject(late);
});

test('the producing module establishes possible field names through a re-export', async () => {
  const modules = { lib: computed.replace('class Z', 'export class Z'), bridge: 'export {Z} from "lib";',
    main: 'import {Z} from "bridge";' + derived + replacement + 'const v:uint8=new B.<string>().m;' };
  expect(await observeModuleGraph(modules)).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'bridge', 'main'] });
  expect(await observeModuleGraph({ ...modules, lib: modules.lib.replace('"m"', '"else"') }))
    .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: early.diagnostic });
});

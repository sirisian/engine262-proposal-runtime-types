import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-class-value-origin-order and #sec-class-replacement-contracts
const method = 'm(x:uint8):uint8{return x;}';
const other = 'm(x:string):string{return x;}';
const bases = `class A{` + method + `}class E{` + other + `}class Z{}`;
const mutable = bases + 'let Super=A;';
const primary = 'class B<T:type> extends Super{}';
const empty = 'class B<uint8>{}';
const select = 'const K=B.<uint8>;';
const missing = 'const v:any=new K();typeof v.m;';
const contract = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code: 'RT_SPECIALIZATION_CONTRACT' } };
const rejected = { status: 'rejected', bodyEntries: [], diagnostic: contract.diagnostic };

test.each([
  ['assignment', 'Super=Z;'],
  ['closure', 'function change(){Super=Z;}change();'],
  ['destructuring', '[Super]=[Z];'],
  ['eval', 'eval("Super=Z;");'],
  ['indirect eval in Script', '(0,eval)("Super=Z;");'],
])('the unselected primary cannot require a stale member after %s', (_, change) => {
  expect(evaluated(mutable + primary + empty + change + select + missing)).toBe('undefined');
});

test.each([
  ['unwritten binding', mutable + primary + empty],
  ['earlier store', bases + 'let Super=Z;Super=A;' + primary + empty],
  ['immutable copy', mutable + 'const Saved=Super;' + primary.replace('Super', 'Saved') + empty + 'Super=Z;'],
  ['already formed class', mutable + 'class Mid extends Super{}' + primary.replace('Super', 'Mid') + empty + 'Super=Z;'],
  ['shadow', mutable + primary + empty + '{let Super=A;Super=Z;}'],
  ['same class', mutable + primary + empty + 'Super=A;'],
  ['skipped store', mutable + primary + empty + 'if(false){Super=Z;}'],
  ['independent requirement', mutable + primary.replace('{}', '{own():uint8{return 1;}}') + empty + 'Super=Z;'],
])('primary requirements survive a %s', (_, source) => {
  expect(observeScript(source + select)).toMatchObject(contract);
});

test('the superclass can change between two primary applications without changing the first constructor', () => {
  expect(evaluated(mutable + primary + `
    const First=B.<boolean>;
    Super=E;
    const Second=B.<string>;
    String(new First().m(8))+new Second().m("s")+"/"+String(First===B.<boolean>);
  `)).toBe('8s/true');
});

test('a specialization can itself change the next heritage read', () => {
  expect(evaluated(mutable + primary.replace('{}', '{static{Super=E;}}')
    + 'const First=B.<boolean>;const Second=B.<string>;new Second().m("s");')).toBe('s');
});

test('the unselected heritage and its static initializer never run', () => {
  expect(evaluated(bases + `
    let n=0;
    function choose(){++n;return A;}
    class B<T:type> extends choose(){static{n+=10;}}
    class B<uint8>{}
    const K=B.<uint8>;
    const before=n;
    const P=B.<string>;
    const again=B.<string>;
    String(before)+"/"+String(n);
  `)).toBe('0/11');
});

const applied = 'class B<T:type> extends A.<T>{}';
const generic = 'class A<U:type>{m(x:U):U{return x;}}';
const mismatch = 'class B<uint8>{' + other + '}';
const capture = 'class B<const W>{' + other + '}';

test.each([
  ['method', 'm(x:U):U{return x;}', other],
  ['result', 'm():U{throw 0;}', 'm():string{return "";}'],
  ['borrowed parameter', 'm(ref x:U):void{}', 'm(ref x:string):void{}'],
  ['field', 'v:U;', 'v:string="";'],
  ['getter', 'get v():U{throw 0;}', 'get v():string{return "";}'],
  ['setter domain', 'get v():U{throw 0;}set v(x:U|string){}', 'get v():uint8{return 0;}set v(x:uint8){}'],
  ['implicit constructor', 'constructor(x:U){}', 'constructor(x:string){}'],
  ['omission', 'constructor(x?:U){}', 'constructor(x:uint8){}'],
  ['reference mode', 'constructor(ref x:U){}', 'constructor(x:uint8){}'],
])('close a forwarded %s even without a written application', (_, inherited, supplied) => {
  const source = `class A<U:type>{${inherited}}${applied}class B<uint8>{${supplied}}`;
  expect(observeScript(source)).toMatchObject(contract);
});

test('close the class parameter through a second intermediate declaration', () => {
  expect(observeScript(generic + 'class Mid<V:type> extends A.<V>{}' + applied.replace('A.', 'Mid.') + mismatch))
    .toMatchObject(contract);
});

test('an application supplies a previously open case capture', () => {
  expect(observeScript(generic + applied + capture + select)).toMatchObject(contract);
  expect(evaluated(generic + applied + capture + 'new B.<string>().m("ok");')).toBe('ok');
});

test('method type parameters and case captures each retain their own declaration', () => {
  const genericMethod = 'm<T:type>(x:T):T{return x;}';
  expect(evaluated(`class A<U:type>{${genericMethod}}${applied}class B<uint8>{${genericMethod}}${select}
    new K().m.<string>("ok");`)).toBe('ok');
  expect(evaluated(generic + applied + 'class B<const T>{m(x:T):T{return x;}}' + select + 'String(new K().m(4));')).toBe('4');
});

test('a selected ancestor field masks a derived prototype method on both reads and replacement', () => {
  const family = 'class A<U:type>{}class A<uint8>{m:uint8=0;}class B<T:type> extends A.<uint8>{' + method + '}';
  expect(observeScript(family + 'class B<uint8>{' + method + '}')).toMatchObject(contract);
  expect(evaluated(family + 'class B<uint8>{m:uint8=1;}const n:uint8=new B.<string>().m;String(n);')).toBe('0');
});

test('a saved applied parent forwards the selected constructor', () => {
  const family = 'class A<U:type>{}class A<uint8>{constructor(x:uint8){}}const Super=A.<uint8>;' + primary;
  expect(observeScript(family + 'class B<uint8>{constructor(x:string){}}')).toMatchObject(contract);
});

test('only a case selected independently of the primary arguments can add family requirements', () => {
  const parent = 'class A<U:type>{}class A<uint8>{' + method + '}';
  expect(observeScript(parent + applied.replace('A.<T>', 'A.<uint8>') + empty)).toMatchObject(contract);
  expect(evaluated(parent + applied + empty + select + missing)).toBe('undefined');
});

test('registration order determines the inherited promise', () => {
  const part = 'partial class Super{' + method + '}';
  const init = 'class Super{}';
  expect(observeScript(init + part + primary + empty)).toMatchObject(contract);
  for (const source of [`if(false){${part}}${primary}${empty}`, primary + part + empty, primary + empty + part]) {
    expect(evaluated(init + source + select + missing)).toBe('undefined');
  }
});

test('the producer supplies the primary member types across a re-export', async () => {
  expect(await observeModuleGraph({
    lib: 'export ' + generic,
    bridge: 'export {A} from "lib";',
    main: 'import {A} from "bridge";' + applied + mismatch,
  })).toMatchObject(rejected);
});

test('an imported primary keeps its published obligations at a consumer application', async () => {
  expect(await observeModuleGraph({
    lib: generic + 'export ' + applied + capture,
    main: 'import {B} from "lib";' + select,
  })).toMatchObject(rejected);
});

test('a producer registration contributes, a later consumer registration cannot rewrite the family', async () => {
  const lib = 'export class Super{}';
  const part = 'partial class Super{' + method + '}';
  expect(await observeModuleGraph({
    lib: lib + part, main: 'import {Super} from "lib";' + primary + empty,
  })).toMatchObject(rejected);
  expect(await observeModuleGraph({
    lib: lib + 'export ' + primary + empty, main: 'import {Super,B} from "lib";' + part + select,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'main'] });
});

test('an erased application must still satisfy the inherited signature', () => {
  expect(observeScript(generic + applied + capture + 'const Family:any=B;Family.<uint8>;'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('a later Script checks inherited members before caching and can retry failures', () => {
  expect(evaluatedSequence([
    'let n=0;' + generic + applied + capture.replace('{m', '{static{n++;}m'),
    `for(let i=0;i<2;i++){try{B.<uint8>;}catch(e){if(!(e instanceof TypeError))throw e;}}
     const C=B.<string>;const D=B.<string>;String(n)+"/"+String(C===D);`,
  ])).toBe('3/true');
});

test.each([
  ['constructor', 'constructor(x:U){}', 'constructor(x:string){}'],
  ['reference target', 'm(ref x:U):void{}', 'm(ref x:string):void{}'],
])('a later Script closes the %s at publication', (_, inherited, supplied) => {
  expect(evaluatedSequence([
    `class A<U:type>{${inherited}}${applied}class B<const X>{${supplied}}`,
    'let r;try{B.<uint8>;}catch(e){r=e.name;}r;',
  ])).toBe('TypeError');
});

test('a free inherited parameter retains its enclosing activation', () => {
  const source = `function f<T:type>(){
    ${generic}class B<X:type> extends A.<T>{}${mismatch}${select}
  }`;
  expect(observeScript(source + 'f.<uint8>();')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(evaluated(source + 'f.<string>();"ok";')).toBe('ok');
});

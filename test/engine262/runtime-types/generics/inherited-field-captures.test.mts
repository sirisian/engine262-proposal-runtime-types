import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-typed-classes and #sec-module-type-checking-order.
const start = 'function make<T:type>(v:T){class A<N:uint8>{}class A<const M> where M>4{m:T=v;}';
const mid = 'class Mid<U:uint8> extends A.<U>{}';
const child = 'class B<X:uint8> extends Mid.<X>{';
const members = 'm(x:T):T{return x;} identity<T:type>(x:T):T{return x;}}';
const applications = 'const s=make.<string>("hi");const n=make.<uint8>(7);';

for (const [name, heritage] of [
  ['primary', mid + child],
  ['selected child', mid + 'class B<X:uint8>{}class B<const U> extends Mid.<U>{'],
  ['selected intermediate', 'class Mid<U:uint8>{}class Mid<const K> extends A.<K>{}' + child],
]) {
  const make = (count: number) => start + heritage + members + `return new B.<${count}>();}`;
  const program = (count: number) => make(count) + applications;
  test(name + ' closes the outer type separately from a method binder', () => {
    const use = 'const a:string=s.m;const b:uint8=n.m;const c:string=n.identity.<string>("ok");String(a)+"/"+String(b)+"/"+c;';
    expect(evaluated(program(7) + use)).toBe('hi/7/ok');
    expect(evaluated(program(2) + 's.m("ok")+"/"+String(n.m(7));')).toBe('ok/7');
  });
  test.each([
    [7, 'const bad:string=n.m;', 'RT_ASSIGNABILITY'],
    [7, 's.m(1);', 'RT_NOT_CALLABLE'],
    [7, 'n.m="bad";', 'RT_ASSIGNABILITY'],
    [7, 'function set(ref v:string){v="";}set(ref n.m);', 'RT_REFERENCE_ARGUMENT'],
    [2, 'const bad:uint8=n.m("bad");', 'RT_ASSIGNABILITY'],
    [2, 'const bad:string=n.identity.<uint8>(7);', 'RT_ASSIGNABILITY'],
  ] as const)(name + ' checks <%i> %s before entry', (count, use, code) => {
    expect(observeScript(program(count) + use)).toMatchObject({
      bodyEntered: false, diagnostic: { code, phase: 'static' },
    });
  });
}

const localChild = start.replace('make<T:type>', 'make<T:type,N:uint8>') + mid
  + 'class B extends Mid.<N>{' + members + 'return new B();}'
  + 'const a=make.<string,7>("hi");const b=make.<uint8,2>(7);';
test('only the enclosing application supplies the selector of a nongeneric child', () => {
  expect(evaluated(localChild + 'const s:string=a.m;const n:uint8=b.m(4);s+"/"+String(n);')).toBe('hi/4');
  expect(observeScript(localChild + 'a.m(3);')).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_NOT_CALLABLE' } });
  expect(observeScript(localChild + 'b.m("no");')).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

const keys = 'export const k=Symbol("m");';
const deps = { keys, via: 'export {k as read} from "keys";' };
const imports = 'import {read as k} from "via";';
const method = '[k](x:uint8):uint8{return x;}';
const classes = 'class A<N:uint8>{}class A<const M> where M>4{[k]:uint8=7;}'
  + mid + child + method + '}';
const failure = (code: string, bodyEntries = ['keys', 'via', 'lib']) => ({
  status: 'rejected', bodyEntries, errorClass: 'StaticTypeError', diagnostic: { code, phase: 'pre-evaluation' },
});
const run = (producer: string, client: string) => observeModuleGraph({
  ...deps, lib: imports + classes + producer, main: imports + client,
});

test.each([
  ['instance', 'export const x:B.<2>=new B.<2>();', 'x', 'x'],
  ['annotated result', 'export function make():B.<2>{return new B.<2>();}', 'make', 'make()'],
  ['inferred result', 'export function make(){return new B.<2>();}', 'make', 'make()'],
  ['generic result', 'export function make<N:uint8>():B.<N>{return new B.<N>();}', 'make', 'make.<2>()'],
  ['saved constructor', 'export const K=B.<2>;', 'K', 'new K()'],
])('an imported %s retains the unmasked method without importing the class', async (_, producer, binding, receiver) => {
  const client = `import {${binding}} from "lib";function bad():void{${receiver}[k]("bad");}`;
  expect(await run(producer, client)).toMatchObject(failure('RT_ASSIGNABILITY'));
});

test.each([
  ['field', 7, 'RT_NOT_CALLABLE'],
  ['method', 2, 'RT_ASSIGNABILITY'],
] as const)('a value and its key can be the only imports establishing the %s', async (_, count, code) => {
  const lib = keys + classes + `export const x:B.<${count}>=new B.<${count}>();`;
  const main = 'import {x,k} from "lib";function bad():void{x[k]("bad");}';
  expect(await observeModuleGraph({ lib, main })).toMatchObject(failure(code, ['lib']));
});

test('an exported value sees an applicable partial in the key producer', async () => {
  const lib = keys + classes.replace(method, '') + 'partial class B<const N>{' + method + '}export const x:B.<2>=new B.<2>();';
  const main = 'import {k,x} from "lib";function bad():void{x[k]("bad");}';
  expect(await observeModuleGraph({ lib, main })).toMatchObject(failure('RT_ASSIGNABILITY', ['lib']));
});

test('a later application does not change a saved constructor or a live field', async () => {
  const producer = 'export const K=B.<7>;export function make<N:uint8>():B.<N>{return new B.<N>();}';
  const client = 'import {K,make} from "lib";function set(ref x:uint8){x=8;}'
    + 'const y=make.<2>();const x=new K();set(ref x[k]);if(y[k](3)!==3||x[k]!==8||make.<7>()[k]!==7)throw 1;';
  expect(await run(producer, client)).toMatchObject({ status: 'fulfilled', bodyEntries: ['keys', 'via', 'lib', 'main'] });
});

test('a factory with an erased result still reaches the call', async () => {
  const producer = 'export function make():any{return new B.<7>();}';
  const client = 'import {make} from "lib";function bad():void{make()[k](1);}bad();';
  expect(await run(producer, client)).toMatchObject({
    status: 'rejected', errorClass: 'TypeError', bodyEntries: ['keys', 'via', 'lib', 'main'],
  });
});

test('a cycle with an ordinary access does not demand an uninitialized key', async () => {
  const main = 'import {f} from "lib";export const k=Symbol("m");';
  const lib = 'import {k} from "main";export function f(x:any):void{x[k](1);}';
  expect(await observeModuleGraph({ lib, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'main'] });
});

test('a computed class key read in a cycle fails when its class executes', async () => {
  const main = 'import {x} from "lib";export const k=Symbol("m");function bad():void{x[k](1);}';
  const lib = 'import {k} from "main";class A{[k]:uint8=7;}export const x=new A();';
  expect(await observeModuleGraph({ lib, main })).toMatchObject({
    status: 'rejected', errorClass: 'ReferenceError', bodyEntries: ['lib'],
  });
});

test('the saved family of an earlier activation keeps its own field and identity', async () => {
  const factory = start + mid + child + members + 'return B.<7>;}';
  const lib = factory + 'export const K=make.<string>("first");export const J=make.<string>("second");';
  const main = 'import {K,J} from "lib";const x=new K();const y=new J();'
    + 'if(x.m!=="first"||y.m!=="second"||x instanceof J||y instanceof K)throw 1;';
  expect(await observeModuleGraph({ lib, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'main'] });
});

test('an intervening relocation still invalidates a borrow into the selected field', async () => {
  const lib = imports + classes.replace('[k]:uint8=7;', '[k]:[].<uint8>=[7];') + 'export function make():B.<7>{return new B.<7>();}';
  const main = imports + 'import {make} from "lib";const x=make();let ref e=x[k][0];x[k].reserve(64);e;';
  expect(await observeModuleGraph({ ...deps, lib, main })).toMatchObject({
    status: 'rejected', errorClass: 'TypeError', bodyEntries: ['keys', 'via', 'lib', 'main'],
  });
});

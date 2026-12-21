import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-module-type-checking-order, #sec-matchspecializationlist and #sec-typed-classes.
const keys = 'export const k=Symbol("m");export const other=Symbol("m");';
const deps = { keys, via: 'export {k as read, other} from "keys";' };
const load = 'import {read as k,other as l} from "via";';
const parent = 'class A<N:uint8>{}class A<const M> where M>4{[k]:uint8=7;}';
const mid = 'class Mid<K:uint8> extends A.<K>{}';
const method = '[k](x:uint8):uint8{return x;}';
const child = 'export class B<X:uint8> extends Mid.<X>{' + method + '}';
const lib = load + parent + mid + child;
const imports = load + 'import {B} from "lib";';
const call = 'function f(x:B.<7>){x[k](1);}';
const run = (client: string, producer = lib) => observeModuleGraph({ ...deps, lib: producer, main: imports + client });
const failure = (code: string, bodyEntries = ['keys', 'via', 'lib']) => ({
  status: 'rejected', bodyEntries, errorClass: 'StaticTypeError', diagnostic: { code, phase: 'pre-evaluation' },
});
const success = { status: 'fulfilled', bodyEntries: ['keys', 'via', 'lib', 'main'] };

test.each([
  ['call', call, 'RT_NOT_CALLABLE'],
  ['immutable copies', 'const j:symbol=(k),a=j;' + call.replace('[k]', '[a]'), 'RT_NOT_CALLABLE'],
  ['write', 'function f(x:B.<7>){x[k]="bad";}', 'RT_ASSIGNABILITY'],
  ['read', 'function f(x:B.<7>):string{return x[k];}', 'RT_ASSIGNABILITY'],
  ['reference', 'function set(ref v:string){v="";}function f(x:B.<7>){set(ref x[k]);}', 'RT_REFERENCE_ARGUMENT'],
  ['sibling method', 'function f(x:B.<2>){x[k]("bad");}', 'RT_ASSIGNABILITY'],
])('a computed %s alone retains the imported key until the consumer check', async (_, client, code) => {
  expect(await run(client)).toMatchObject(failure(code));
});

test('a class and its field key can come from the same producer', async () => {
  const modules = { lib: keys + parent + mid + child, main: 'import {B,k} from "lib";' + call };
  expect(await observeModuleGraph(modules)).toMatchObject(failure('RT_NOT_CALLABLE', ['lib']));
});

test('a key established by the grandparent reaches a separately exported child', async () => {
  const up = keys + parent + 'export ' + mid;
  const modules = { up, lib: 'import {k,Mid} from "up";' + child, main: 'import {k} from "up";import {B} from "lib";' + call };
  expect(await observeModuleGraph(modules)).toMatchObject(failure('RT_NOT_CALLABLE', ['up', 'lib']));
});

test('an exact ancestor case compares in the declared value domain', async () => {
  expect(await run(call, lib.replace('const M> where M>4', '7>'))).toMatchObject(failure('RT_NOT_CALLABLE'));
});

test('an imported key needs neither a local class declaration nor a generic receiver', async () => {
  const client = call.replace('B.<7>', 'B');
  expect(await run(client, load + 'export class B{[k]:uint8=7;}')).toMatchObject(failure('RT_NOT_CALLABLE'));
  expect(await run('class Other{[l]():void{}}' + client, load + 'export class B{[k]:uint8=7;}')).toMatchObject(failure('RT_NOT_CALLABLE'));
});

const fieldUse = 'const x:B.<7>=new B.<7>();set(ref x[k]);if(x[k]!==9)throw 7;';
const methodUse = 'if(new B.<2>()[k](3)!==3)throw 2;';
test.each([fieldUse + methodUse, methodUse + fieldUse])('each sibling retains its own lookup in order %s', async (body) => {
  expect(await run('function set(ref v:uint8){v=9;}' + body)).toMatchObject(success);
});

test('unrelated, shadowed and mutable keys supply no proof of this field', async () => {
  expect(await run(call.replace('[k]', '[l]') + 'function g(x:B.<7>,k:symbol){x[k](1);}')).toMatchObject(success);
  expect(await observeModuleGraph({ ...deps, keys: keys.replace('const k', 'let k'), lib, main: imports + call })).toMatchObject(success);
});

test('an erased receiver still reaches ordinary execution', async () => {
  expect(await run('function f(x:any){x[k](1);}f(new B.<7>());')).toMatchObject({
    status: 'rejected', bodyEntries: success.bodyEntries, errorClass: 'TypeError',
  });
});

test.each(['uint8', 'float32'])('a fixed %s pattern and its argument use the same admitted literal', (domain) => {
  const source = `class B<X:${domain}>{}class B<7>{m:uint8=7;}`;
  for (const use of ['function f(x:B.<7>){x.m(1);}', 'new B.<7>().m(1);']) {
    expect(observeScript(source + use)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_NOT_CALLABLE' } });
  }
  expect(evaluated(source + 'String(new B.<7>().m)+"/"+String(new B.<6>().m);')).toBe('7/undefined');
});

test('the count captured by the selected case supplies the inherited extent', async () => {
  const producer = lib.replace('[k]:uint8=7;', '[k]:[M].<uint8>;');
  const client = 'function f(x:B.<7>):[7].<uint8>{return x[k];}';
  expect(await run(client, producer)).toMatchObject(success);
  expect(await run(client.replace('[7]', '[2]'), producer)).toMatchObject(failure('RT_ASSIGNABILITY'));
});

test('a partial supplies the prototype method only where the field does not win lookup', async () => {
  const producer = lib.replace(method, '') + 'partial class B<const K>{' + method + '}';
  expect(await run(call, producer)).toMatchObject(failure('RT_NOT_CALLABLE'));
  expect(await run('function f(x:B.<2>){x[k]("bad");}', producer)).toMatchObject(failure('RT_ASSIGNABILITY'));
  expect(await run('function set(ref v:uint8){v=9;}' + methodUse + fieldUse, producer)).toMatchObject(success);
});

test('the admitted value can differ from its spelling after float32 rounding', () => {
  const source = 'class B<N:float32>{}class B<16777216>{m:uint8=7;}';
  expect(evaluated(source + 'String(new B.<16777217>().m);')).toBe('7');
  expect(observeScript(source + 'function f(x:B.<16777217>){x.m(1);}')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_NOT_CALLABLE' },
  });
});

const selectedChild = load + parent + mid
  + 'export class B<X:uint8>{}class B<const U> extends Mid.<U>{' + method + '}';

test('the selected child binds its own heritage before looking up an inherited field', async () => {
  expect(await run(call, selectedChild)).toMatchObject(failure('RT_NOT_CALLABLE'));
  expect(await run('function f(x:B.<2>){x[k]("bad");}', selectedChild)).toMatchObject(failure('RT_ASSIGNABILITY'));
  expect(await run('function set(ref v:uint8){v=9;}' + fieldUse + methodUse, selectedChild)).toMatchObject(success);
});

test('a further derived receiver sees the field of the selected child', async () => {
  const client = 'class D extends B.<7>{}' + call.replace('B.<7>', 'D');
  expect(await run(client, selectedChild)).toMatchObject(failure('RT_NOT_CALLABLE'));
});

test('an intermediate case passes its own capture to the next ancestor', async () => {
  const middle = 'class Mid<K:uint8>{}class Mid<const U> extends A.<U>{}';
  expect(await run(call, load + parent + middle + child)).toMatchObject(failure('RT_NOT_CALLABLE'));
  expect(await run('function f(x:B.<2>){x[k]("bad");}', load + parent + middle + child)).toMatchObject(failure('RT_ASSIGNABILITY'));
});

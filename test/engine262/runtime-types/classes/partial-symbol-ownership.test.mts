import { expect, test } from 'vitest';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';

// #sec-interfaces-semantics, #sec-partial-classes. The producer's symbolic
// lookup and the consumer's declaration can resolve to the same Symbol.
const dep = 'export const key=Symbol("get");export interface Has{[key]():string;}export class E<T:type> implements Has{}';
const imports = 'import {E,Has,key} from "dep";';
const part = 'partial class E{[key]():string{return "ok";}}';
const receive = 'const e:Has=new E.<uint8>();';
const read = receive + 'if(e[key]()!=="ok")throw new Error("read");';

for (const [label, body] of Object.entries({
  'same and different applications': part + read + 'const x:Has=new E.<uint8>(),y:Has=new E.<string>();'
    + 'if(x[key]()!=="ok"||y[key]()!=="ok")throw new Error("repeat");',
  'separate specializations': 'partial class E<uint8>{[key]():string{return "ok";}}partial class E<string>{[key]():string{return "other";}}'
    + read + 'const y:Has=new E.<string>();if(y[key]()!=="other")throw new Error("case");',
  'local alias': 'const alias=key;partial class E{[alias]():string{return "ok";}}' + read,
  'computed once': 'let n=0;function get(){n++;return key;}partial class E{[get()]():string{return "ok";}}'
    + read + 'if(n!==1)throw new Error(n);',
  'equal descriptions': 'const other=Symbol("get");partial class E{[other]():string{return "second";}}'
    + part + read + 'if(e[other]()!=="second")throw new Error("confused");',
  'static and instance placement': 'partial class E{static [key]():string{return "second";}}' + part + read
    + 'if(E.<uint8>[key]()!=="second"||Object.hasOwn(e,key)||!Object.hasOwn(E.<uint8>.prototype,key))throw new Error("owner");',
  'inherited implementation': part + 'class D extends E.<uint8>{}const d:Has=new D();if(d[key]()!=="ok")throw new Error("base");',
  'typed return': part + 'function make():Has{return new E.<uint8>();}if(make()[key]()!=="ok")throw new Error("return");',
})) {
  test('first Symbol implementation through ' + label, async () => {
    expect(await observeModuleGraph({ dep, main: imports + body })).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'main'] });
  });
}

test('renamed re-exports identify the same family, interface and Symbol', async () => {
  const bridge = 'export {key as label,Has as View,E as Box} from "dep";';
  const main = 'import {Box,View,label} from "bridge";partial class Box{[label]():string{return "ok";}}'
    + 'const e:View=new Box.<uint8>();if(e[label]()!=="ok")throw new Error("alias");';
  expect(await observeModuleGraph({ dep, bridge, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'bridge', 'main'] });
});

test('a sibling module can supply the declaration before application', async () => {
  const other = imports + part;
  const main = imports + 'import "other";' + read;
  expect(await observeModuleGraph({ dep, other, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'other', 'main'] });
});

for (const [label, source, body] of [
  ['own method', dep.replace('Has{}', 'Has{[key]():string{return "own";}}'), part],
  ['two partials', dep, part + part],
  ['same Symbol under an alias', dep, part + 'const alias=key;partial class E{[alias]():string{return "again";}}'],
  ['overlapping specializations', dep, 'partial class E<uint8>{[key]():string{return "one";}}' + part],
  ['static declarations', dep, 'partial class E{static [key]():string{return "one";}}'.repeat(2) + part],
]) {
  test('real Symbol collision from ' + label, async () => {
    expect(await observeModuleGraph({ dep: source, main: imports + body + receive })).toMatchObject({
      status: 'rejected', bodyEntries: ['dep'], errorClass: 'StaticTypeError',
      diagnostic: { code: 'RT_DUPLICATE_MEMBER', phase: 'pre-evaluation', arguments: ['Symbol(get)'] },
    });
  });
}

for (const [label, body] of Object.entries({
  absent: receive,
  late: receive + part,
  static: 'partial class E{static [key]():string{return "ok";}}' + receive,
  unrelated: 'const other=Symbol("get");partial class E{[other]():string{return "ok";}}' + receive,
  inapplicable: 'partial class E<string>{[key]():string{return "ok";}}' + receive,
  incompatible: 'partial class E{[key]():number{return 1;}}' + receive,
})) {
  test('application still checks a Symbol implementation that is ' + label, async () => {
    const result = await observeModuleGraph({ dep, main: imports + body });
    expect(result).toMatchObject({ status: 'rejected', bodyEntries: ['dep', 'main'], errorClass: 'TypeError' });
    expect(result.diagnostic).toBeUndefined();
  });
}

test('a partial must supply the promised reference parameter mode', async () => {
  const source = dep.replace('()', '(ref n:uint8)');
  const method = 'partial class E{[key](ref n:uint8):string{n=2;return "ok";}}';
  const main = imports + method + receive + 'let n:uint8=1;if(e[key](ref n)!=="ok"||n!==2)throw new Error("write");';
  expect(await observeModuleGraph({ dep: source, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'main'] });
  const wrong = imports + 'partial class E{[key](n:uint8):string{return "ok";}}' + receive;
  expect(await observeModuleGraph({ dep: source, main: wrong })).toMatchObject({ status: 'rejected', bodyEntries: ['dep', 'main'], errorClass: 'TypeError' });
});

test('a failed application leaves the imported family available for a real implementation', async () => {
  const results = await observeModuleSequence({ dep, bad: imports + 'E.<uint8>;', good: imports + part + read, again: imports + read },
    ['bad', 'good', 'again']);
  expect(results).toMatchObject([
    { status: 'rejected', bodyEntries: ['dep', 'bad'], errorClass: 'TypeError' },
    { status: 'fulfilled', bodyEntries: ['good'] },
    { status: 'fulfilled', bodyEntries: ['again'] },
  ]);
});

for (const inherited of [false, true]) {
  test('only a real ' + (inherited ? 'inherited' : 'direct') + ' Symbol member supplies a second interface structurally', async () => {
    const prefix = 'const key=Symbol("get");interface Has{[key]():string;}interface View{[key]():string;}class E<T:type> implements Has{}';
    const use = (inherited ? 'class D<T:type> extends E.<T>{}const e:View=new D.<uint8>();' : 'const e:View=new E.<uint8>();')
      + 'if(e[key]()!=="ok")throw new Error("view");';
    expect(await observeModuleGraph({ main: prefix + use })).toMatchObject({
      status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError', diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' },
    });
    expect(await observeModuleGraph({ main: prefix + part + use })).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
  });
}

test('a compatible first own method still occupies the subclass slot', async () => {
  const prefix = 'interface Has{get():string;}class B{get():string{return "base";}}class E<T:type> extends B implements Has{}';
  const own = 'partial class E{get():string{return "partial";}}';
  const duplicate = prefix + own + own + 'E.<uint8>;';
  const incompatible = prefix + 'partial class E{get():number{return 1;}}E.<uint8>;';
  expect(await observeModuleGraph({ main: duplicate })).toMatchObject({
    status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError',
    diagnostic: { code: 'RT_DUPLICATE_MEMBER', phase: 'static', arguments: ['"get"'] },
  });
  expect(await observeModuleGraph({ main: incompatible })).toMatchObject({
    status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError',
    diagnostic: { code: 'RT_INHERITED_CONTRACT', phase: 'static', arguments: ['"get"', '"string"', '"number"'] },
  });
});

test('a partial interface collision uses the Symbol key in the checking diagnostic', async () => {
  const primary = 'const key=Symbol("get"),other=Symbol("get");interface I<T:type>{[key]():string;}';
  const partial = 'partial interface I<uint8>{[key]():string;}';
  const use = 'type A=I.<uint8>;';
  expect(await observeModuleGraph({ main: primary + partial + use })).toMatchObject({
    status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError',
    diagnostic: { code: 'RT_DUPLICATE_MEMBER', phase: 'static', arguments: ['Symbol(get)'] },
  });
  expect(await observeModuleGraph({ main: primary + partial.replace('[key]', '[other]') + use })).toMatchObject({
    status: 'fulfilled', bodyEntries: ['main'],
  });
});

for (const key of ['[key]', '[""]']) {
  test('partial interface collision at application or registration for ' + key, async () => {
    const primary = 'const key=Symbol("get");interface I<T:type>{' + key + '():string;}';
    const partial = 'partial interface I<uint8>{' + key + '():string;}';
    const use = 'I.<uint8>;';
    for (const body of [use + partial, partial + use]) {
      const result = await observeModuleGraph({ main: primary + body });
      expect(result).toMatchObject({ status: 'rejected', bodyEntries: ['main'], errorClass: 'TypeError' });
      expect(result.diagnostic).toBeUndefined();
    }
    expect(await observeModuleGraph({ main: primary + partial + 'I.<string>;' })).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
  });
}

test('an inherited optional Symbol promise remains optional and supplies no structural evidence', async () => {
  const source = dep.replace('[key]()', '[key]?()') + 'export interface Real{[key]():string;}';
  const prefix = 'import {Has,E,key,Real} from "dep";class D<T:type> extends E.<T> implements Has{}';
  const main = prefix + 'const e:Has=new D.<uint8>();if(key in e)throw new Error("phantom");';
  expect(await observeModuleGraph({ dep: source, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'main'] });
  expect(await observeModuleGraph({ dep: source, main: prefix + 'function pass(e:D.<uint8>):Real{return e;}' })).toMatchObject({
    status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError', diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' },
  });
});

test('a required Symbol method can be supplied over an imported optional promise', async () => {
  const source = dep.replace('[key]()', '[key]?()') + 'export interface Real{[key]():string;}';
  const prefix = 'import {Has,E,key,Real} from "dep";class D<T:type> extends E.<T> implements Real{}';
  const use = 'const e:Real=new D.<uint8>();';
  const missing = await observeModuleGraph({ dep: source, main: prefix + use });
  expect(missing).toMatchObject({ status: 'rejected', bodyEntries: ['dep', 'main'], errorClass: 'TypeError' });
  expect(missing.diagnostic).toBeUndefined();
  const main = prefix + 'partial class D{[key]():string{return "ok";}}' + use + 'if(e[key]()!=="ok")throw new Error("derived");';
  expect(await observeModuleGraph({ dep: source, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'main'] });
});

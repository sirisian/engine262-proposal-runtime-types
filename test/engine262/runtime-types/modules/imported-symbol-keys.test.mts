import { expect, test } from 'vitest';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';

// #sec-module-type-checking-order, #sec-interfaces-semantics. Check both
// admission and dispatch, and which bodies actually ran before a failure.
const dep = 'export const k=Symbol("m");';
const load = 'import {k} from "dep";';
const view = 'interface View{[k]():string;}';
const impl = 'class E implements View{[k]():string{return "ok";}}';
const use = 'const x:View=new E();if(x[k]()!=="ok")throw new Error("dispatch");';
const all = view + impl + use;
const ok = (...bodyEntries: string[]) => ({ status: 'fulfilled', bodyEntries });
const failure = (code: string, ...bodyEntries: string[]) => ({
  status: 'rejected', bodyEntries, errorClass: 'StaticTypeError',
  diagnostic: { code, phase: bodyEntries.length ? 'pre-evaluation' : 'static' },
});

for (const [name, source, main] of [
  ['named', dep, load + all],
  ['default alias', 'const k=Symbol("m");export {k as default};', 'import k from "dep";' + all],
  ['gradual contract', 'export const k:any=Symbol("m");', load + all],
  ['registered Symbol', 'export const k=Symbol.for("m");', load + all],
  ['async producer', 'await 0;' + dep, load + all],
  ['async consumer', dep, load + 'await 0;' + all],
  ['parentheses', dep, load + all.replaceAll('[k]', '[(k)]')],
  ['an immutable chain', dep, load + 'const j=(k),l=j;' + all.replaceAll('[k]', '[l]')],
  ['a symbol copy', dep, load + 'const j:symbol=k;' + all.replaceAll('[k]', '[j]')],
  ['an any copy', dep, load + 'const j:any=k;' + all.replaceAll('[k]', '[j]')],
  ['nested copy', dep, load + 'function f(){const j=k;' + all.replaceAll('[k]', '[j]') + '}f();'],
  ['a field', dep, load + 'interface V{[k]:string;}const v:V={[k]:"ok"};if(v[k]!=="ok")throw 0;'],
  ['structural assignment', dep, load + all.replace(' implements View', '')],
  ['an unrelated local key', 'export let k=1;', load + '{const k=Symbol("m");' + view + '}'],
]) {
  test('consumer interface with ' + name, async () => {
    expect(await observeModuleGraph({ dep: source, main })).toMatchObject(ok('dep', 'main'));
  });
}

test('renamed dependencies survive another import of the interface', async () => {
  const bridge = 'export {k as j} from "dep";';
  const owner = 'import {j as k} from "bridge";export {k};export ' + view;
  const prefix = 'import {View,k} from "owner";';
  expect(await observeModuleGraph({ dep, bridge, owner, main: prefix + impl + use })).toMatchObject(ok('dep', 'bridge', 'owner', 'main'));
  expect(await observeModuleGraph({ dep, bridge, owner, main: prefix + 'function f(x:View):number{return x[k]();}' }))
    .toMatchObject(failure('RT_ASSIGNABILITY', 'dep', 'bridge', 'owner'));
});

for (const [name, source] of [
  ['mutable Symbol', 'export let k=Symbol("m");'],
  ['ordinary string', 'export const k="m";'],
  ['ordinary number', 'export const k=1;'],
  ['reference', 'let v=Symbol("m");export const ref k=v;'],
  ['invalidated reference', 'const a:[].<uint8>=[1];export let ref k=a[0];a.reserve(64);'],
]) {
  test('an unused interface still checks an imported ' + name, async () => {
    const main = load + 'function never(){' + view + '}';
    expect(await observeModuleGraph({ dep: source, main })).toMatchObject(failure('RT_COMPUTED_MEMBER_NAME', 'dep'));
  });
}

for (const prefix of ['', 'type Alias=View;', 'interface Base extends View{}']) {
  for (const action of ['return "m";', 'throw new Error("coerced");']) {
    test('invalid key runs no conversion after ' + (prefix || 'import') + ' with ' + action, async () => {
      const source = 'globalThis.calls=0;export const k={toString(){globalThis.calls++;' + action + '}};';
      const inspect = 'import "dep";if(globalThis.calls!==0)throw new Error("conversion");';
      const results = await observeModuleSequence({ dep: source, main: load + prefix + view, inspect }, ['main', 'main', 'inspect']);
      expect(results[0]).toMatchObject(failure('RT_COMPUTED_MEMBER_NAME', 'dep'));
      expect(results[1]).toMatchObject({ status: 'rejected', bodyEntries: [] });
      expect(results[2]).toMatchObject(ok('inspect'));
    });
  }
}

for (const kind of ['let', 'const']) {
  test('uninitialized ' + kind + ' retains the required-input failure', async () => {
    const main = 'import "dep";export ' + kind + ' k=Symbol("m");';
    const source = 'import {k} from "main";' + view;
    expect(await observeModuleGraph({ main, dep: source })).toMatchObject({
      ...failure('RT_TYPE_EVALUATION'), diagnostic: { code: 'RT_TYPE_EVALUATION', phase: 'pre-evaluation' },
    });
  });
}

for (const [name, body, code] of [
  ['key first', view + 'type V=[N].<uint8>;', 'RT_COMPUTED_MEMBER_NAME'],
  ['unavailable length first', 'type V=[N].<uint8>;' + view, 'RT_TYPE_EVALUATION'],
]) {
  test('preserve required input order with ' + name, async () => {
    const main = 'import "owner";export const N=1;';
    const owner = 'import {N} from "main";' + load + body;
    expect(await observeModuleGraph({ main, owner, dep: 'export const k={};' })).toMatchObject(failure(code, 'dep'));
  });
}

for (const [name, body, code] of [
  ['an unrelated assignment', view + 'const bad:string=1;', 'RT_ASSIGNABILITY'],
  ['a duplicate sibling', 'interface V{[k]():string;x:string;x:string;}', 'RT_DUPLICATE_MEMBER'],
  ['a missing ordinary member', 'interface V{[k]():string;x:string;}class E implements V{}', 'RT_IMPLEMENTS_CONTRACT'],
  ['a nearer mutable declaration', '{let k=Symbol("m");' + view + '}', 'RT_COMPUTED_MEMBER_NAME'],
  ['a shadowing parameter', 'function f(k){' + view + '}', 'RT_COMPUTED_MEMBER_NAME'],
  ['a mutable copy', 'let j=k;' + view.replace('[k]', '[j]'), 'RT_COMPUTED_MEMBER_NAME'],
  ['a reference copy', 'const ref j=k;' + view.replace('[k]', '[j]'), 'RT_COMPUTED_MEMBER_NAME'],
  ['an arbitrary call', 'function g(){return k;}' + view.replace('[k]', '[g()]'), 'RT_COMPUTED_MEMBER_NAME'],
]) {
  test('preserve static diagnosis for ' + name, async () => {
    expect(await observeModuleGraph({ dep, main: load + body })).toMatchObject(failure(code));
  });
}

for (const [name, body] of [
  ['missing', view + 'class E implements View{}'],
  ['wrong Symbol', 'const j=Symbol("m");' + view + impl.replace('[k]', '[j]')],
  ['wrong return', view + 'class E implements View{[k]():number{return 1;}}'],
  ['wrong reference mode', view.replace('()', '(ref n:uint8)') + impl.replace('()', '(n:uint8)')],
]) {
  test('recheck ' + name + ' before consumer entry', async () => {
    expect(await observeModuleGraph({ dep, main: load + body })).toMatchObject(failure('RT_IMPLEMENTS_CONTRACT', 'dep'));
  });
}

for (const [name, members] of [
  ['methods', '[k]():string;[j]():string;'],
  ['different parameters', '[k](n:number):string;[j](s:string):string;'],
  ['fields', '[k]:number;[j]:string;'],
  ['mixed declarations', '[k]():string;}partial interface V{[j]:number;'],
]) {
  test('check duplicate ' + name + ' by resolved key', async () => {
    const contract = 'interface V{' + members + '}';
    const main = 'import {k,j} from "dep";' + contract;
    for (const [source, entries] of [[dep + 'export {k as j};', ['dep']], ['', []]] as const) {
      const result = await observeModuleGraph({ dep: source, main: source ? main : 'const k=Symbol("m"),j=k;' + contract });
      expect(result).toMatchObject(failure('RT_DUPLICATE_MEMBER', ...entries));
      expect(result.diagnostic?.arguments).toEqual(['Symbol(m)']);
    }
    expect(await observeModuleGraph({ dep: dep + 'export const j=Symbol("m");', main })).toMatchObject(ok('dep', 'main'));
  });
}

const producer = dep + 'export ' + view + 'export interface Alt{[k]():string;}export class Box<T:type> implements View{}';
const imports = 'import {Box,Alt,k} from "dep";';
const part = 'partial class Box{[k]():string{return "ok";}}';
const receive = 'const b:Alt=new Box.<uint8>();if(b[k]()!=="ok")throw new Error("structural");';

for (const optional of [false, true]) {
  const source = optional ? producer.replace('[k]()', '[k]?()') : producer;
  const description = optional ? 'optional' : 'required';
  for (const location of ['consumer', 'producer', 'sibling']) {
    test('a real ' + location + ' member supplies a second interface over the ' + description + ' promise', async () => {
      const main = imports + (location === 'consumer' ? part : location === 'sibling' ? 'import "extension";' : '') + receive;
      const graph = { dep: source + (location === 'producer' ? part : ''), extension: imports + part, main };
      expect(await observeModuleGraph(graph)).toMatchObject(location === 'sibling' ? ok('dep', 'extension', 'main') : ok('dep', 'main'));
    });
  }
  test('the ' + description + ' promise alone supplies no second interface', async () => {
    expect(await observeModuleGraph({ dep: source, main: imports + receive })).toMatchObject(failure('RT_ASSIGNABILITY'));
  });
}

for (const [name, extension] of [
  ['static', part.replace('[k]', 'static [k]')],
  ['another application', part.replace('Box', 'Box<string>')],
  ['protected', part.replace('[k]', 'protected [k]')],
]) {
  test('exclude a member that is ' + name + ' at link time', async () => {
    expect(await observeModuleGraph({ dep: producer, main: imports + extension + receive })).toMatchObject(failure('RT_ASSIGNABILITY'));
  });
}

test('a known missing String member does not wait for a Symbol', async () => {
  const source = producer.replace('Alt{', 'Alt{absent():number;');
  expect(await observeModuleGraph({ dep: source, main: imports + part + receive })).toMatchObject(failure('RT_ASSIGNABILITY'));
});

test('distinct required keys need distinct declarations', async () => {
  const source = producer.replace('export interface Alt{', 'export const j=Symbol("m");export interface Alt{[j]():string;');
  expect(await observeModuleGraph({ dep: source, main: imports + part + receive })).toMatchObject(failure('RT_ASSIGNABILITY'));
});

test('a matching partial must satisfy the actual target contract', async () => {
  const extension = 'partial class Box{[k]():number{return 1;}}';
  expect(await observeModuleGraph({ dep: producer, main: imports + extension + receive })).toMatchObject(failure('RT_ASSIGNABILITY', 'dep'));
});

test('a union arm can receive a matching specialized contribution', async () => {
  const main = imports + part.replace('Box', 'Box<uint8>') + receive.replace(':Alt', ':Alt|null').replace('if(b', 'if(b===null)throw 0;if(b');
  expect(await observeModuleGraph({ dep: producer, main })).toMatchObject(ok('dep', 'main'));
});

for (const [name, code] of [
  ['imported class', 'const b:Alt=new Q();if(b[k]()!=="ok")throw 0;'],
  ['inherited method', 'class D extends Q{}const b:Alt=new D();if(b[k]()!=="ok")throw 0;'],
]) {
  test('resolve a key in a separate producer for an ' + name, async () => {
    const source = dep + 'export interface Alt{[k]():string;}';
    const other = load + 'export class Q{[k]():string{return "ok";}}';
    const main = 'import {Alt,k} from "dep";import {Q} from "other";' + code;
    expect(await observeModuleGraph({ dep: source, other, main })).toMatchObject(ok('dep', 'other', 'main'));
    expect(await observeModuleGraph({ dep: source, other: load + 'export class Q{[k]():number{return 1;}}', main }))
      .toMatchObject(failure('RT_ASSIGNABILITY', 'dep', 'other'));
  });
}

test('a derived receiver inherits the matching partial from its base application', async () => {
  const main = imports + part + 'class D extends Box.<uint8>{}const b:Alt=new D();if(b[k]()!=="ok")throw 0;';
  expect(await observeModuleGraph({ dep: producer, main })).toMatchObject(ok('dep', 'main'));
});

test('a by-value structural match never widens a reference', async () => {
  const main = imports + part + 'let b:Box.<uint8>=new Box.<uint8>();let ref r:Alt=b;';
  expect(await observeModuleGraph({ dep: producer, main })).toMatchObject(failure('RT_ASSIGNABILITY'));
});

test('an imported singleton read contract cannot stand in for immutable Symbol evidence', async () => {
  const main = load + 'const alias=k;' + view.replace('[k]', '[alias]');
  expect(await observeModuleGraph({ dep: 'export let k:"m"="m";', main })).toMatchObject(failure('RT_COMPUTED_MEMBER_NAME', 'dep'));
});

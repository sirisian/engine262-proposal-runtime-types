import { expect, test } from 'vitest';
import type { ParseNode } from '../../../../src/parser/ParseNode.mts';
import type { SignatureRecord } from '../../../../src/type-system/records.mts';
import { ModuleResultInference, RecordModuleResultOwner } from '../../../../src/type-system/module-result-inference.mts';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';

const family = 'export class Dog{} export class Cat{}';
const types = 'import {Dog,Cat} from "family";';
const first = 'export function f(b:boolean){if(b)return new Dog();return g(true);}';
const second = 'export function g(b:boolean){return f(b);}';
const wrong = 'function dormant(){const s:string=g(true);}';

function programs(left: string, right: string, use: string) {
  return {
    together: { family, main: types + left + right + use },
    ...Object.fromEntries(['left', 'right'].map((entry) => [entry, {
      family, left: types + 'import {g} from "right";' + left, right: types + 'import {f} from "left";' + right,
      main: `import "${entry}";` + types + 'import {g} from "right";' + use,
    }])),
  };
}

for (const [label, left, right, use, rule] of [
  ['anchored result', first, second, wrong, 'rt-return-contract'],
  ['captured declaration alias', 'const next=g;' + first.replace('g(true)', 'next(true)'), second, wrong, 'rt-return-contract'],
  ['union', first, 'export function g(b:boolean){return b?new Cat():f(true);}', wrong, 'rt-return-contract'],
  ['independent generic binders', 'export function f<T:type>(b:boolean,x:T){return b?x:g.<T>(true,x);}',
    'export function g<U:type>(b:boolean,x:U){return f.<U>(b,x);}',
    'function dormant(){const s:string=g.<Dog>(true,new Dog());}', 'rt-assignability'],
  ['an unknown contribution', first.replace('new Dog()', 'globalThis.input'), second,
    'function dormant(){const v:=g(true);}', 'rt-declaration-inference'],
  ['closed growth', 'export function f(b:boolean){return [g(b)];}', second, '', 'rt-return-inference'],
  ['finite projection', 'export function f(n:uint32){return {value:g(n)};}',
    'export function g(n:uint32){return n>1?f(n).value:0;}', 'function dormant(){const s:string=g(0);}', 'rt-return-contract'],
  ['async fulfillment', 'export async function f(b:boolean){return b?new Dog():await g(true);}',
    'export async function g(b:boolean){return await f(b);}', 'async function dormant(){const s:string=await g(true);}', 'rt-assignability'],
]) {
  for (const [entry, sources] of Object.entries(programs(left, right, use))) {
    test(`${label} is diagnosed before body entry through ${entry}`, async () => {
      expect(await observeModuleGraph(sources)).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule } });
    });
  }
}

for (const [label, left, right, use] of [
  ['erased result', first.replace('b:boolean)', 'b:boolean):any'), second, wrong],
  ['private Number', 'export function f(b){return b?7:g(true);}', 'export function g(b){return f(b);}', wrong],
  ['unknown join', first.replace('new Dog()', 'globalThis.input'), second, 'globalThis.input="ok";const s:string=g(true);if(s!=="ok")throw Error();'],
  ['generator yield', 'export function* f(b:boolean){if(b)yield new Dog();else yield* g(true);}',
    'export function* g(b:boolean){yield* f(b);}', 'const it=g(true);const r=it.next();if(r.done||!(r.value instanceof Dog)||!it.next().done)throw Error();'],
  ['reference effect', 'export function f(b:boolean,ref x:uint8){if(b){x=7;return new Dog();}return g(true,ref x);}',
    'export function g(b:boolean,ref x:uint8){return f(b,ref x);}', 'let x:uint8=0;const d:Dog=g(true,ref x);if(x!==7||!(d instanceof Dog))throw Error();'],
]) {
  for (const [entry, sources] of Object.entries(programs(left, right, use))) {
    test(`${label} evaluates once through ${entry}`, async () => {
      const [firstRun, secondRun] = await observeModuleSequence(sources, ['main', 'main']);
      expect(firstRun.status).toBe('fulfilled');
      expect(firstRun.bodyEntries.toSorted()).toEqual(Object.keys(sources).toSorted());
      expect(secondRun).toMatchObject({ status: 'fulfilled', bodyEntries: [] });
    });
  }
}

for (const entry of ['left', 'right']) {
  test(`a nested namespace re-export supplies the selected declaration through ${entry}`, async () => {
    const sources = {
      family, bridge: 'export * as peer from "right";',
      left: types + 'import {peer} from "bridge";' + first.replace('g(true)', 'peer.g(true)'),
      right: 'import {f as head} from "left";' + second.replace('f(b);', 'head(b);'),
      main: `import "${entry}";import {g} from "right";` + wrong,
    };
    expect(await observeModuleGraph(sources)).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-return-contract' } });
  });
}

test('a changed selected edge withdraws the old component and can later reopen it', () => {
  const declaration = () => {
    const module = { type: 'Module' } as ParseNode.Module;
    const body = { type: 'ModuleBody', parent: module };
    const fn = { type: 'FunctionDeclaration', parent: body } as ParseNode.FunctionDeclaration;
    const signature = { Parameters: [], Return: null } satisfies SignatureRecord;
    RecordModuleResultOwner(signature, fn);
    return { module, fn, signature };
  };
  const a = declaration(), b = declaration();
  const results = new ModuleResultInference([a.module, b.module]);
  const invalidated = new Set<typeof a.module>();
  const prepare = () => {
    invalidated.clear();
    expect(results.prepare((module) => invalidated.add(module))).toBeUndefined();
    expect(invalidated).toEqual(new Set([a.module, b.module]));
  };
  results.declare(a.signature);
  results.declare(b.signature);
  expect(results.read(a.module, a.fn, b.signature)).toBe(b.signature);
  results.read(b.module, b.fn, a.signature);
  prepare();
  expect(results.read(a.module, a.fn, b.signature)).toBeUndefined();

  // The next source pass selects a different overload with a written result.
  results.beginPass(b.module);
  results.declare(b.signature);
  prepare();
  expect(results.read(a.module, a.fn, b.signature)).toBe(b.signature);
  results.read(b.module, b.fn, a.signature);
  prepare();
  expect(results.read(a.module, a.fn, b.signature)).toBeUndefined();
});

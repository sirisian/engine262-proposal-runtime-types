import { expect, test } from 'vitest';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';
import { Agent, EnsureCompletion, ExportedAliasesOf, ExportedTypesOf, FinishLoadingImportedModule, isPromiseObject, ManagedRealm, NormalCompletion,
  setSurroundingAgent, TypeDiagnosticOf } from '#self';

const animals = 'export class Animal{} export class Dog extends Animal{}';
const aliases = 'import {Animal,Dog} from "animals"; export type A=Animal; export type D=Dog;';

for (const [kind, imports, wide, narrow] of [
  ['direct import', 'import {Animal as A, Dog as D} from "animals";', 'A', 'D'],
  ['type alias', 'import {A,D} from "aliases";', 'A', 'D'],
  ['namespace', 'import * as family from "animals";', 'family.Animal', 'family.Dog'],
  ['re-exported namespace', 'import {family} from "relay";', 'family.Animal', 'family.Dog'],
]) {
  for (const entry of ['producer', 'consumer']) {
    test(`${kind} keeps the declaring family when entering through ${entry}`, async () => {
      const sources = {
        animals, aliases, relay: 'export * as family from "animals";',
        producer: 'import "consumer";' + imports
          + `function pick(x:${wide},ref ...r:[2].<uint8>):${wide}{return x;}`
          + `function pick(x:${narrow},ref ...r:[2].<uint8>):${narrow}{r[0]=7;return x;} export {pick};`,
        consumer: 'import {Animal,Dog} from "animals";import {pick} from "producer";class D{}'
          + 'export function run(){const x:Animal=new Dog();let v:uint8=0;if(pick(x,ref v,ref v)!==x||v!==7)throw Error();}',
        main: `import "${entry}";import {run} from "consumer";run();`,
      };
      const [result, again] = await observeModuleSequence(sources, ['main', 'main']);
      expect(result.status).toBe('fulfilled');
      expect([...result.bodyEntries].sort()).toEqual(Object.keys(sources).filter((name) => result.loaded.includes(name)).sort());
      expect(again).toMatchObject({ status: 'fulfilled', bodyEntries: [] });
      const wrong = await observeModuleGraph({ ...sources, consumer: sources.consumer.replace('const x:Animal=new Dog()', 'const x=new D()') });
      expect(wrong).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-call-argument' } });
    });
  }
}

for (const entry of ['m0', 'm3', 'm7']) {
  test(`an inferred result crosses a forwarding ring entered through ${entry}`, async () => {
    const modules: Record<string, string> = { animals, main: `import "${entry}";import {f} from "m0";function dormant(){const s:string=f();}` };
    for (let i = 0; i < 8; i += 1) {
      modules[`m${i}`] = `import {f as next} from "m${(i + 1) % 8}";` + (i < 7
        ? 'export function f(){return next();}'
        : 'import {Dog} from "animals";export function f(){return new Dog();} export function unused(){return next();}');
    }
    expect(await observeModuleGraph(modules)).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-return-contract' } });
    modules.m7 = modules.m7.replace('function f()', 'function f():any');
    expect((await observeModuleGraph(modules)).status).toBe('fulfilled');
  });
}

for (const entry of ['left', 'right']) {
  test(`reciprocal classes retain their member declarations at depth through ${entry}`, async () => {
    const sources = {
      left: 'import {B} from "right";export class A{get next():B{throw Error();}get tag():string{return "a";}}',
      right: 'import {A} from "left";export class B{get next():A{throw Error();}get tag():string{return "b";}}',
      main: `import "${entry}";import {A} from "left";function dormant(x:A){const s:string=x${'.next'.repeat(12)}.tag;}`,
    };
    expect((await observeModuleGraph(sources)).status).toBe('fulfilled');
    expect(await observeModuleGraph({ ...sources, main: sources.main.replace('s:string', 's:boolean') }))
      .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-assignability' } });
  });
}

function preparedGraph(sources: Record<string, string>, labels: Record<string, string> = {}) {
  const agent = new Agent({ features: ['runtime-types'] });
  setSurroundingAgent(agent);
  const realm = new ManagedRealm();
  const records = new Map(Object.entries(sources).map(([name, source]) => {
    const compiled = realm.compileModule(source, { specifier: labels[name] ?? name });
    if (compiled.Type !== 'normal') throw Error(`Fixture failed to parse: ${name}`);
    return [name, compiled.Value] as const;
  }));
  agent.hostDefinedOptions.hostHooks ??= {};
  agent.hostDefinedOptions.hostHooks.HostLoadImportedModule = (referrer, request, _options, payload) => {
    FinishLoadingImportedModule(referrer, request, payload, NormalCompletion(records.get(request.Specifier)!));
  };
  const evaluate = (entry: string) => new Promise<string | undefined>((resolve, reject) => {
    realm.evaluateModule(records.get(entry)!, undefined, (value) => {
      try {
        const completion = EnsureCompletion(value);
        if (completion.Type === 'throw') return resolve(TypeDiagnosticOf(completion.Value)?.rule ?? 'native-error');
        if (!isPromiseObject(completion.Value)) throw Error('Expected a module evaluation promise');
        if (completion.Value.PromiseState === 'fulfilled') return resolve(undefined);
        if (completion.Value.PromiseState !== 'rejected') throw Error('Unsettled module');
        return resolve(TypeDiagnosticOf(completion.Value.PromiseResult)?.rule ?? 'native-error');
      } catch (error) {
        reject(error);
      }
    });
  });
  return { realm, records, evaluate };
}

test('a failed component restores exact-source publications and a prior host alias with the same label', async () => {
  const { records, evaluate } = preparedGraph({
    animals, producer: 'import {stop} from "consumer";import {Dog} from "animals";export type Out=Dog;'
      + 'export function get():Dog{return new Dog();}export function later(){return stop();}',
    consumer: 'import {get} from "producer";export function stop():string{return "ok";}function dormant(){const s:string=get();}',
    seed: 'export type Registered=string;', independent: 'import {Registered} from "seed";const s:Registered="ok";',
  }, { producer: 'package', consumer: 'package', seed: 'package' });
  expect(await evaluate('seed')).toBeUndefined();
  const publications = () => ['producer', 'consumer'].flatMap((name) => {
    const source = records.get(name)!.ECMAScriptCode;
    return [ExportedTypesOf(source), ExportedAliasesOf(source)];
  }).concat([ExportedAliasesOf('package')]);
  const existing = publications();
  expect(existing[4]?.has('Registered')).toBe(true);
  for (const name of ['producer', 'producer', 'independent']) {
    expect(await evaluate(name)).toBe(name === 'independent' ? undefined : 'rt-assignability');
    publications().forEach((table, index) => expect(table).toBe(existing[index]));
  }
});

test('a resource failure at linking can be retried with an adequate allowance', async () => {
  const { realm, evaluate } = preparedGraph({
    animals, left: 'import {g} from "right";export function f(n?:uint8){return g(n);}',
    right: 'import {Dog} from "animals";import {f} from "left";export function g(n?:uint8){return new Dog();}export function later(n?:uint8){return f(n);}',
    main: 'import "right";import {f} from "left";f();',
  });
  const limits = realm.HostDefined as { returnInferenceBudget?: { evaluations: number } };
  limits.returnInferenceBudget = { evaluations: 0 };
  expect(await evaluate('main')).toBe('rt-inference-limit');
  limits.returnInferenceBudget = { evaluations: 10000 };
  expect(await evaluate('main')).toBeUndefined();
});

for (const entry of ['left', 'right']) {
  test(`recursive copy uses one distinct answer per declaration through ${entry}`, async () => {
    const { realm, evaluate } = preparedGraph({
      left: 'import {g} from "right";export function f(b:boolean){return g(b);}',
      right: 'import {f} from "left";export function g(b:boolean){return f(b);}',
      main: `import "${entry}";import {g} from "right";function dormant(){const t:never=g(true);}`,
    });
    const limits = realm.HostDefined as { returnInferenceBudget?: { results?: number, evaluations?: number } };
    limits.returnInferenceBudget = { evaluations: 0 };
    expect(await evaluate('main')).toBe('rt-inference-limit');
    limits.returnInferenceBudget = { results: 0 };
    expect(await evaluate('main')).toBe('rt-inference-limit');
    limits.returnInferenceBudget = { results: 1 };
    expect(await evaluate('main')).toBeUndefined();
  });
}

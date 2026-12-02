import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { observeModuleGraph, type ModuleObservation } from '../module-observer.mts';

// #sec-class-family-identity and #sec-module-type-checking-order: an imported
// class uses its producer's evaluated family, without executing a body early.
const corpus = JSON.parse(readFileSync(new URL('../conformance/imported-class-contracts.json', import.meta.url), 'utf8')) as {
  cases: { name: string; modules: Record<string, string>; expected: Partial<ModuleObservation> }[];
};

test.each(corpus.cases)('$name', async ({ modules, expected }) => {
  const result = await observeModuleGraph(modules);
  expect(result).toMatchObject(expected);
  if (!('errorClass' in expected)) expect(result.errorClass).toBeUndefined();
  if (!('diagnostic' in expected)) expect(result.diagnostic).toBeUndefined();
});

test('an imported generic interface gives its value clause to the implementing overload', async () => {
  const result = await observeModuleGraph({
    base: 'export interface I<N: uint8> {m(x: uint8): string where x < N;}',
    relay: 'export {I} from "base";',
    main: 'import {I} from "relay"; class C<N: uint8> implements I.<N> {'
      + 'm(x: string): string {return "string";} m(x: uint8): string {return "number";}} '
      + 'const o: any = new C.<30>(); let rejected = false; try {o.m(120 := uint8);} catch(e) {rejected = e.name === "TypeError";} '
      + 'if (!rejected || o.m(20 := uint8) !== "number" || o.m(x: "ok") !== "string") throw Error("wrong selected contract");',
  });
  expect(result).toMatchObject({ status: 'fulfilled', bodyEntries: ['base', 'relay', 'main'] });
});

test('a reference extent preserves result contracts across an imported class hierarchy', async () => {
  const result = await observeModuleGraph({
    base: 'export class Animal {} export class Dog extends Animal {}',
    relay: 'export {Animal, Dog} from "base";',
    main: 'import {Animal, Dog} from "relay"; function pick(a: Animal, ref ...r: [2].<uint8>): string {return "wide";}'
      + 'function pick(d: Dog, ref ...r: [2].<uint8>): number {return 7;}',
  });
  expect(result).toMatchObject({ status: 'rejected', diagnostic: { rule: 'rt-overload-declaration' } });
});

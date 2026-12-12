import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { observeModuleGraph, observeModuleSequence, type ModuleObservation } from '../module-observer.mts';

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

const animals = 'export class Animal {} export class Dog extends Animal {}';
const borrowed = 'import {Animal, Dog} from "relay"; function pick(a: Animal, ref ...r: [2].<uint8>): Animal {return a;} '
  + 'function pick(d: Dog, ref ...r: [2].<uint8>): Dog {r[0] = 7; return d;} export {pick};';

test.each(['main', 'producer'])('a linked overload retains its imported parameter and result types (%s first)', async (first) => {
  const source = {
    animals, relay: 'export {Animal, Dog} from "animals";', producer: borrowed,
    main: 'import {Animal, Dog} from "relay"; import {pick as f} from "producer"; import * as p from "producer"; '
      + 'const a: Animal = new Dog(); let n: uint8 = 1; if (f(a, ref n, ref n) !== a || n !== 7) throw Error(); '
      + 'n = 0; if (p.pick(a, ref n, ref n) !== a || n !== 7) throw Error();',
  };
  const result = await observeModuleSequence(source, first === 'main' ? ['main'] : [first, 'main']);
  expect(result.at(-1)?.status).toBe('fulfilled');
});

test('a same-named unrelated class cannot satisfy an imported overload', async () => {
  const result = await observeModuleGraph({
    animals, relay: 'export {Animal, Dog} from "animals";', producer: borrowed,
    main: 'import {pick} from "producer"; class Dog {} let n: uint8 = 1; function dormant() {return pick(new Dog(), ref n, ref n);}',
  });
  expect(result).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-call-argument' } });
});

test('named value imports use their resolved module when two producers have one host label', async () => {
  const result = await observeModuleSequence({
    left: 'export let count: number = 7;', right: 'export type count = string;',
    good: 'import {count} from "left"; const v: number = count; if (v !== 7) throw Error();',
    bad: 'import {count} from "left"; function dormant() {const v: string = count;}',
  }, ['left', 'right', 'good', 'bad'], { hostSpecifier: (name) => name === 'left' || name === 'right' ? 'package' : name });
  expect(result[2]).toMatchObject({ status: 'fulfilled', bodyEntries: ['good'] });
  expect(result[3]).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-assignability' } });
});

test('a cached producer supplies its own method result to an independent interface', async () => {
  const result = await observeModuleSequence({
    dep: 'export class E { get(): E { return this; } }',
    other: 'export interface Other<T: type> { get(): T; }',
    main: 'import * as ns from "dep"; import { Other } from "other"; class E {} '
      + 'const a = new ns.E(); const x: Other.<ns.E> = a; if (x.get() !== a) throw 1;',
    wrong: 'import * as ns from "dep"; import { Other } from "other"; class E {} const x: Other.<E> = new ns.E();',
  }, ['dep', 'other', 'main', 'wrong']);
  expect(result[2]).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
  expect(result[3]).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' } });
});

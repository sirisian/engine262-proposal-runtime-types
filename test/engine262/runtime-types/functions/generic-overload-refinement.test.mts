import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const types = 'class Animal {} class Hound extends Animal {} class Dog extends Hound {} '
  + 'class Good {} class Other {} ';
const refused = { bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } };

test.each([false, true])('a generic fallback cannot lose a closed or instantiated result on a subclass: %s', (reverse) => {
  for (const [generic, concrete] of [
    ['function p<T: type>(v: T): Good { return new Good(); }', 'function p(v: Dog): Other { return new Other(); }'],
    ['function p<T: type extends Animal>(v: T, key: string): T { return v; }',
      'function p(v: Dog, key: string): Animal { return new Animal(); }'],
  ]) {
    const group = reverse ? concrete + generic : generic + concrete;
    expect(observeScript(types + group)).toMatchObject(refused);
    expect(observeScript(types + 'function unused() {' + group + '}')).toMatchObject(refused);
  }
});

test('a fallback owes the result at the winning ancestor and respects a generic bound', () => {
  const broad = 'function p<T: type>(v: T): T { return v; }';
  expect(evaluated(types + broad + 'function p(v: Dog): Hound { return new Hound(); }'
    + 'function see(v: any) { return v instanceof Hound; } const x: Hound = new Dog(); String(see(p(x)));')).toBe('true');
  expect(evaluated(types + 'function p<T: type extends Dog>(v: T): Good { return new Good(); }'
    + 'function p(v: Dog): Other { return new Other(); } String(p(new Dog()) instanceof Other);')).toBe('true');
});

test('shared argument inference survives a rename, a default and distinct direct result variables', () => {
  for (const arms of [
    ['function p<T: type>(v: Animal, t: T): T { return t; }', 'function p<U: type>(v: Dog, t: U): Other { return new Other(); }'],
    ['function p<T: type = string>(v: Animal): Good { return new Good(); }', 'function p<U: type = string>(v: Dog): Other { return new Other(); }'],
    ['function p<T: type, U: type>(v: Animal, a: T, b: U): T { return a; }',
      'function p<U: type, T: type>(v: Dog, a: U, b: T): T { return b; }'],
    ['function p<T: type>(v: Animal, a: T, b: T): Good { return new Good(); }',
      'function p<X: type, Y: type>(v: Dog, a: X, b: Y): Other { return new Other(); }'],
  ]) {
    expect(observeScript(types + arms.join(''))).toMatchObject(refused);
    expect(observeScript(types + arms.reverse().join(''))).toMatchObject(refused);
  }
});

test('two arms returning the same inferred tag preserve identity, effects and body selection', () => {
  const source = `let log = "";
    function p<T: type>(v: Animal, t: T): T { log += "W"; return t; }
    function p<U: type>(v: Dog, t: U): U { log += "N"; return t; }
    function arg(label: string, v: any) { log += label; return v; }
    const call: any = p; const tag = new Good();
    String(call(arg("1", new Dog()), arg("2", tag)) === tag) + "/" + log;`;
  expect(evaluated(types + source)).toBe('true/12N');
});

test('a closed companion in the specific arm can supply the wider generic binding', () => {
  const wide = 'function p<T: type>(v: Animal, tag: T): T { return tag; }';
  expect(observeScript(types + wide + 'function p(v: Dog, tag: boolean): Other { return new Other(); }'))
    .toMatchObject(refused);
  expect(evaluated(types + wide + 'function p(v: Dog, tag: boolean): boolean { return tag; }'
    + 'const f: any = p; String(f(new Dog(), true));')).toBe('true');
});

test('an incompatible imported generic overload stops the module graph before entry', async () => {
  const graph = {
    types: 'export class Animal {} export class Dog extends Animal {}',
    api: 'import {Dog} from "types"; function pick<T: type>(v: T): string {return "wide";}'
      + 'function pick(v: Dog): number { return 7; } export {pick};',
    main: 'import {pick} from "api"; export const p = pick;',
  };
  expect(await observeModuleGraph(graph)).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-overload-declaration' } });
});

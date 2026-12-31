import { expect, test } from 'vitest';
import {
  evaluated, expectErrorFlagOff, expectStaticTypeError, expectThrownKind,
} from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/** #sec-type-alias-declarations: a generic alias is an immutable binding that holds the unapplied declaration. */
const Pair = 'type Pair<T: type> = [T, T]; ';

test('its name reads the declaration, and an application gives the type', () => {
  expect(evaluated(`${Pair}typeof Pair;`)).toBe('object');
  expect(evaluated(`${Pair}String(Pair === Pair);`)).toBe('true');
  expect(evaluated(`${Pair}String(Pair.<uint8> === type [uint8, uint8]);`)).toBe('true');
  expect(evaluated(`${Pair}String(Pair.<uint8> === Pair.<uint8>) + String(Pair.<uint8> === Pair.<string>);`)).toBe('truefalse');
  expect(evaluated(`${Pair}const T: type = Pair; String(T === Pair);`)).toBe('true');
  expect(evaluated(`${Pair}String(Pair is type);`)).toBe('true');
});

test('it is passed on as an interface or a class is', () => {
  expect(evaluated(`${Pair}function second<F<_>: type, T: type>(a: F.<T>): string { return String(a[1]); } second.<Pair, uint8>([1, 2]);`)).toBe('2');
  expect(evaluated(`${Pair}const Q = Pair; const x: Q.<uint8> = [1, 2]; String(x[1]);`)).toBe('2');
  expect(evaluated(`${Pair}const all: [].<type> = [Pair, uint8]; String(all[0] === Pair);`)).toBe('true');
});

test('a nested alias hides an outer variable of its name', () => {
  expect(evaluated("const Pair = 'outer'; function f(): string { type Pair<T: type> = [T, T]; return typeof Pair; } f() + Pair;")).toBe('objectouter');
  expect(evaluated("const Pair = 'outer'; { type Pair<T: type> = [T, T]; globalThis.inner = typeof Pair; } globalThis.inner + Pair;")).toBe('objectouter');
  expectThrownKind('function f() { const x = Pair; type Pair<T: type> = [T, T]; } f();', 'ReferenceError');
});

test('a store to it is refused', () => {
  for (const store of ['Pair = 5;', 'Pair += 1;', 'Pair++;', '[Pair] = [1];', '({ Pair } = { Pair: 1 });', 'for (Pair of [1]) { }', 'Pair &&= 1;', 'function f() { Pair = 5; }']) expectStaticTypeError(`${Pair}${store}`);
  // One that stores nothing is left alone.
  expect(evaluated(`${Pair}Pair ??= 1; Pair ||= 1; typeof Pair;`)).toBe('object');
  expectThrownKind(`${Pair}eval('Pair = 5;');`, 'TypeError');
});

test('it is not called, constructed or used without its arguments', () => {
  expectThrownKind(`${Pair}const p: any = Pair; p();`, 'TypeError');
  expectThrownKind(`${Pair}const p: any = Pair; new p();`, 'TypeError');
  expectStaticTypeError(`${Pair}let x: Pair = [1, 2];`);
});

test('it is exported, imported and read from a namespace', async () => {
  const lib = 'export type Pair<T: type> = [T, T]; type Two<T: type> = [T, T]; export default Two; export const Copy = Pair;';
  const run = async (main: string) => (await observeModuleGraph({ lib, main }, 'main'));
  for (const [setup, name] of [["import { Pair } from 'lib';", 'Pair'], ["import Pair from 'lib';", 'Pair'], ["import { Copy } from 'lib';", 'Copy'], ["import * as lib from 'lib';", 'lib.Pair']]) {
    expect((await run(`${setup} if (typeof ${name} !== 'object') throw 1; if (${name}.<uint8> !== type [uint8, uint8]) throw 2; const x: ${name}.<uint8> = [1, 2]; if (x[1] !== uint8(2)) throw 3;`)).status).toBe('fulfilled');
    expect((await run(`${setup} const x: ${name}.<uint8> = [1, 300];`)).errorClass).toBe('StaticTypeError');
  }
  expect((await run("import { Pair } from 'lib'; Pair = 5;")).errorClass).toBe('StaticTypeError');
});

test('without the feature there is no such declaration', () => {
  expectErrorFlagOff(Pair);
});

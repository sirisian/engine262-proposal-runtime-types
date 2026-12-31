import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/**
 * #sec-keytypesof, #sec-indexedtypeof: a value of `any` may have any key, and what a key of it
 * holds is `any`. The keys of a union are the common keys, whichever member is written first.
 */
const gives = (source: string, value: string): void => expect(evaluated(source), source).toBe(value);

test('a value of an unknown type has any key', () => {
  const pluck = 'function pluck<T: type, K: keyof T>(o: T, k: K): T[K] { return o[k]; } function read<T: type>(o: T, k: keyof T): any { return o[k]; } ';
  for (const value of ['const u: any = { n: "x" };', 'let u = { n: "x" };']) {
    gives(`${pluck}${value} const zero: uint8 = 0; pluck(u, "n");`, 'x');
    gives(`${pluck}${value} const zero: uint8 = 0; const r: string = pluck(u, "n"); r;`, 'x');
    gives(`${pluck}${value} const zero: uint8 = 0; read(u, "n");`, 'x');
    expectThrownKind(`${pluck}${value} const zero: uint8 = 0; pluck(u, "m");`, 'TypeError');
  }
  gives(`${pluck}function f(u: any) { const r = pluck(u, "n"); return String(r.length); } f({ n: "xyz" });`, '3');
  gives(`${pluck}const u: any = { n: "x" }; pluck.<any, "n">(u, "n");`, 'x');
  expectStaticTypeError(`${pluck}const u: { n: string } = { n: "x" }; pluck(u, "m");`);
});

test('`keyof any` and `any[K]`', () => {
  gives('type K = keyof any; const a: K = "s", b: K = 5, c: K = Symbol.iterator; `${a} ${b} ${String(c)}`;', 's 5 Symbol(Symbol.iterator)');
  for (const value of ['1.5', 'true', 'null', '-1']) expectStaticTypeError(`type K = keyof any; const k: K = ${value};`);
  gives('type A = any["n"]; const a: A = 5; const b: A = "s"; `${a}${b}`;', '5s');
});

test('the keys of a union in either order', () => {
  const types = 'type Named = { a: uint8, b: uint8 }; type Open = { [key: string]: uint8 }; type Other = { b: uint8, c: uint8 }; type Numbers = { [key: uint32]: uint8 }; ';
  for (const [union, key, none] of [['Named | Open', 'a', 'c'], ['Open | Named', 'b', 'c'], ['Named | Other', 'b', 'a'], ['Other | Named', 'b', 'c'],
    ['Open | Other | Named', 'b', 'a']]) {
    gives(`${types}type K = keyof (${union}); const k: K = "${key}"; k;`, key!);
    expectStaticTypeError(`${types}type K = keyof (${union}); const k: K = "${none}";`);
  }
  for (const union of ['Named | any', 'any | Named', 'uint8 | any']) gives(`${types}type K = keyof (${union}); const k: K = "c"; k;`, 'c');
  for (const union of ['Open | Numbers', 'Named | uint8', 'uint8 | Named']) expectStaticTypeError(`${types}type K = keyof (${union}); const k: K = "a";`);
});

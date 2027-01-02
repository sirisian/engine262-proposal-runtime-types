import { test, expect } from 'vitest';
import { evaluated, expectStaticTypeError, ok } from '../harness.mts';

// #sec-typed-string-properties: a String's `length` is a Number, typed
// `number`. The run-time value is unchanged; a sized integer against it, or
// stored from it, is refused statically and written as a conversion, instead
// of throwing at run time.

test('a String\'s length is a number', () => {
  expect(ok("const s: string = 'abc'; const n: number = s.length;")).toBe(true);
  expectStaticTypeError("const s: string = 'abc'; const t: string = s.length;");
});

test('a sized integer against it, or stored from it, is a conversion', () => {
  expectStaticTypeError("const s: string = 'abc'; let x: uint64 = s.length;");
  expectStaticTypeError("const s: string = 'abc'; let i: uint64 = 0; i < s.length;");
  expect(evaluated("const s: string = 'abc'; let x: uint64 = (s.length := uint64); String(x);")).toBe('3');
});

test('a Number counter against it is unchanged', () => {
  expect(evaluated("const s: string = 'abc'; let n = 0; for (let i = 0; i < s.length; i++) n++; String(n);")).toBe('3');
});

test('a function\'s length is a number too', () => {
  expectStaticTypeError('function f(a, b) {} const t: string = f.length;');
});

test('only an established own character rules out an inherited setter', () => {
  expectStaticTypeError('function f(){const s:"abc"="abc";s[1]="x";}');
  expect(evaluated(`
    let result = "";
    Object.defineProperty(String.prototype, "2", {set(v) { result = v; }});
    function put(s:string, i:uint32) { s[i]="x"; }
    put("a", 2); result;
  `)).toBe('x');
  expect(evaluated(`
    let result = 0;
    Object.defineProperty(Number.prototype, "x", {set(v) { result = v; }});
    function put(n:uint8) { n.x=1; }
    put(5); String(result);
  `)).toBe('1');
});

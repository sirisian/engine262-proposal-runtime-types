import { describe, expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/**
 * A test for an enumerator leaves a value of the type that names it
 * (#sec-enums), whether the enum has been evaluated yet or not.
 */

describe.each([
  ['a numeric enum', 'enum E { a, b, c }'],
  ['an enum that starts elsewhere', 'enum E { a = 5, b, c }'],
  ['an enum over a sized type', 'enum E: uint8 { a, b, c }'],
  ['an enum over strings', "enum E: string { a = 'x', b = 'y', c = 'z' }"],
])('%s', (_, declaration) => {
  test.each([
    ['an equality', 'function f(x: E): string { if (x === E.b) { const y: E.b = x; return "b"; } return "other"; }'],
    ['an equality that fails', 'function f(x: E): string { if (x !== E.b) return "other"; const y: E.b = x; return "b"; }'],
    ['a type test', 'function f(x: E): string { if (x is E.b) { const y: E.b = x; return "b"; } return "other"; }'],
    ['a case', 'function f(x: E): string { switch (x) { case E.b: { const y: E.b = x; return "b"; } default: return "other"; } }'],
    ['an arm', 'function named(y: E.b): string { return "b"; } function f(x: E): string { return match (x) { when E.b: named(x); default: "other"; }; }'],
    ['a union with null', 'function f(x: E | null): string { if (x === E.b) { const y: E.b = x; return "b"; } return "other"; }'],
    ['a target that is a union', 'function f(x: E): string { if (x === E.b) { const y: E.b | null = x; return "b"; } return "other"; }'],
    ['a result', 'function only(x: E): E.b { if (x === E.b) { return x; } return E.b; } function f(x: E): string { return only(x) === x ? "b" : "other"; }'],
    ['an argument', 'function named(y: E.b): string { return "b"; } function f(x: E): string { if (x === E.b) { return named(x); } return "other"; }'],
  ])('%s', (__, source) => {
    expect(evaluated(`${declaration} ${source} f(E.b) + ' ' + f(E.c);`)).toBe('b other');
  });

  test('another enumerator stays another type', () => {
    expectStaticTypeError(`${declaration} function f(x: E) { if (x === E.b) { const y: E.c = x; } }`);
    expectStaticTypeError(`${declaration} function f(x: E) { if (x !== E.b) { const y: E.b = x; } }`);
  });
});

test('an enumerator of another enum with the same value stays another type', () => {
  expectStaticTypeError('enum E { a, b } enum F { a, b } function f(x: E) { if (x === E.b) { const y: F.b = x; } }');
});

import { test, expect } from 'vitest';
import { evaluated, expectEarlyError, expectThrown } from '../harness.mts';

/**
 * Spec: #sec-divergence. A `switch` that covers every enumerator or every member of a sealed hierarchy does not complete
 * normally where none of its clauses does, so it can end a function whose result does not admit `undefined`. What it
 * covers is decided where the discriminant is evaluated. The clauses narrow the discriminant after that.
 */

const colors = 'enum Color { Red, Green } ';
const shapes = 'sealed abstract class Shape {} class Round extends Shape {} class Square extends Shape {} ';

for (const [label, source, expected] of [
  ['a declared result', `${colors} function f(c: Color): uint8 { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } } String(f(Color.Green));`, '2'],
  ['an inferred result', `${colors} function f(c: Color) { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } } const n: number = f(Color.Red); String(n);`, '1'],
  ['an arrow', `${colors} const f = (c: Color): uint8 => { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } }; String(f(Color.Red));`, '1'],
  ['a method', `${colors} class C { m(c: Color): uint8 { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } } } String(new C().m(Color.Green));`, '2'],
  ['a nested block', `${colors} function f(c: Color): uint8 { const one: uint8 = 1; { switch (c) { case Color.Red: return one; case Color.Green: return 2; } } } String(f(Color.Red));`, '1'],
  ['clauses that throw', `${colors} function f(c: Color): never { switch (c) { case Color.Red: throw "red"; case Color.Green: throw "green"; } } let r = ""; try { f(Color.Green); } catch (e) { r = e; } r;`, 'green'],
  ['a sealed hierarchy', `${shapes} function f(s: Shape): uint8 { switch (s) { case Round: return 1; case Square: return 2; } } String(f(new Square()));`, '2'],
  ['a switch inside a clause', `${colors} function f(a: Color, b: Color): uint8 { switch (a) { case Color.Red: switch (b) { case Color.Red: return 1; case Color.Green: return 2; } case Color.Green: return 3; } } String(f(Color.Red, Color.Green));`, '2'],
] as const) {
  test(`an exhaustive switch ends a function: ${label}`, () => {
    expect(evaluated(source)).toBe(expected);
  });
}

for (const [label, source] of [
  ['a clause that breaks', `${colors} function f(c: Color): uint8 { switch (c) { case Color.Red: break; case Color.Green: return 2; } }`],
  ['a discriminant without a type', `${colors} function f(c): uint8 { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } }`],
] as const) {
  test(`a switch that can be left still needs a return after it: ${label}`, () => {
    expectEarlyError(source, 'SyntaxError');
    expectThrown(source, 'can complete without a return');
  });
}

test('a member without a label is what the message names', () => {
  expectThrown(`${shapes} function f(s: Shape): uint8 { switch (s) { case Round: return 1; } }`, 'missing "Square"');
  expectThrown(`${colors} function f(c: Color): uint8 { switch (c) { case Color.Red: return 1; } }`, 'missing "Green"');
});

test('each call is judged with its own argument types', () => {
  // The inferred result is read once for each argument type. What one reading found covered says nothing about another.
  expect(evaluated(`${colors} function f(c) { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } } const a = f(Color.Red); const b = f(5); String(a) + " " + String(b);`)).toBe('1 undefined');
});

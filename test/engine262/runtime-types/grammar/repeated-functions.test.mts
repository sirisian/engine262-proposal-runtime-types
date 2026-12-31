import { expect, test } from 'vitest';
import {
  evaluated, expectEarlyError, expectErrorFlagOff, expectThrownKind, ok,
} from '../harness.mts';

// Function declarations of one name form an overload set only where one of them
// is checked code (#sec-checked-code). In a block that declares them all in
// plain code, the second one is the Syntax Error that it is without the proposal.
const pairs = ['function f() { } function f() { }', 'function f() { } async function f() { }', 'function f() { } function* f() { }', 'async function f() { } async function* f() { }'];
const places: [name: string, make: (code: string) => string][] = [
  ['a block', (code) => `{ ${code} } 'loads';`],
  ['a block of a function', (code) => `function g() { { ${code} } } 'loads';`],
  ['a block of a method', (code) => `class C { m() { if (true) { ${code} } } } 'loads';`],
  ['a case clause', (code) => `switch (1) { case 1: ${code} } 'loads';`],
];
test.each(places)('plain functions of one name clash in %s', (_, make) => {
  for (const pair of pairs) {
    expectEarlyError(make(pair), 'SyntaxError');
    expectErrorFlagOff(make(pair));
  }
});

test.each(places)('and overload each other in %s where one of them is typed', (_, make) => {
  for (const code of ['function f(a: uint8) { } function f(a: string) { }', 'function f(a: uint8) { } function f(a, b) { }', 'function f(a, b) { } function f(a: uint8) { }']) {
    expect(ok(make(code)), code).toBe(true);
  }
});

test('a block in typed code is checked code', () => {
  expect(ok('function outer(x: uint8): void { { function f(a) { } function f(a, b) { } } }')).toBe(true);
});

test('source that is made at run time follows the same rule', () => {
  expectThrownKind("eval('{ function f() { } async function f() { } }');", 'SyntaxError');
  expectThrownKind("new Function('{ function f() { } async function f() { } }');", 'SyntaxError');
  expect(ok("eval('{ function f(a: uint8) { } function f(a: string) { } }');")).toBe(true);
});

test('functions at the top of a script, a function or a static block still replace each other', () => {
  expect(evaluated('function f() { return 1; } function f() { return 2; } f();')).toBe('2');
  expect(evaluated('function g() { function f() { return 1; } function f() { return 2; } return f(); } g();')).toBe('2');
  expect(evaluated('let r = 0; class C { static { function f() { return 1; } function f() { return 2; } r = f(); } } r;')).toBe('2');
});

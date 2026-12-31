import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

// #sec-static-iteration-contribution, #sec-spread-argument-contexts.
// Even a fresh Array can have a replacement iterator. Its element
// initializers can receive contexts but cannot prove a negative call.
test('a fresh array is checked against its actual contributions', () => {
  for (const source of [
    'function f(a: uint8) {} f(...["x"]);',
    'function f(a: uint8, b: uint8) {} f(...["x", "y"]);',
    'class C { constructor(a: uint8) {} } new C(...["x"]);',
    'class B { constructor(a: uint8) {} } class D extends B { constructor() { super(...["x"]); } } new D();',
  ]) {
    expect(observeScript(source)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  }
  const declaration = 'class B { constructor(a:uint8) {} } class D extends B { constructor() { super(...["x"]); } }';
  expect(evaluated(declaration + '"unused";')).toBe('unused');
  const hook = 'Array.prototype[Symbol.iterator]=function*(){yield uint8(7);};';
  expect(evaluated(hook + 'function f(a:uint8){return String(a);}f(...["x"]);')).toBe('7');
  expectStaticTypeError('function f(a:uint8){} f(...Composite.<[string]>(["x"]));');
  expectStaticTypeError('function f(a:uint8){}function g(s:{[Symbol.iterator]:()=>Generator.<string,void,void>}){f(...s);}');
});

test('literal elements adopt the parameter type, as direct arguments do', () => {
  expect(evaluated('function f(a: uint32, b: uint32) { return a + b; } String(f(...[3, 4]));')).toBe('7');
});

test('a typed array, tuple or collection gives what it holds, unless its iterator is replaced', () => {
  const F = 'function f(a: uint8) {} ';
  for (const source of ['[].<string>', '[string, string]', 'Set.<string>', 'Map.<string, uint8>']) {
    expectStaticTypeError(`${F}function g(s: ${source}) { f(...s); }`);
    expect(evaluated(`${F}function g(s: ${source}) { s[Symbol.iterator] = function* () { yield uint8(9); }; f(...s); } 'ok';`)).toBe('ok');
  }
  expect(evaluated('function take(n: uint8): uint8 { return n; } let xs: [].<string> = ["bad"]; xs[Symbol.iterator] = function* () { yield uint8(9); }; String(take(...xs));')).toBe('9');
});

test('an unannotated binding does not participate', () => {
  expect(evaluated('function f(a: uint32, b: uint32) { return a - b; } let arr = [10, 3]; String(f(...arr));')).toBe('7');
});

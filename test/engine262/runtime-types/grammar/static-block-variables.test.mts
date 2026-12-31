import { expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, expectEarlyError, expectErrorFlagOff } from '../harness.mts';

// A class static block has a `var` scope of its own, so a name that it declares
// is no redeclaration of a name outside the class (ClassStaticBlockBody).
test.each([
  ['an outer let', 'let x = 1; class C { static { var x = 2; } } x;', '1'],
  ['an outer var', 'var x = 1; class C { static { var x = 2; } } x;', '1'],
  ['the class', 'class C { static { var C = 2; } } typeof C;', 'function'],
  ['a variable of another block', 'let r = 0; class C { static { var x = 1; r = x; } static { var x = 2; r = r + x; } } r;', '3'],
])('a `var` in a static block can have the name of %s', (_, source, value) => {
  expect(evaluated(source)).toBe(value);
  expect(evaluatedFlagOff(source)).toBe(value);
  const inBlock = source.replace('var x = 2;', '{ var x = 2; }').replace('var C = 2;', 'if (true) { var C = 2; }');
  expect(evaluated(inBlock)).toBe(value);
});

test.each([
  ['an outer let', 'let x = 1; class C { static { function x() { } } } x;', '1'],
  ['the class', 'class C { static { function C() { } } } String(new C() instanceof C);', 'true'],
  ['a variable of the block', "class C { static { var a = 1; function a() { } } } 'loads';", 'loads'],
])('and so can a function: %s', (_, source, value) => {
  expect(evaluated(source)).toBe(value);
  expect(evaluatedFlagOff(source)).toBe(value);
});

test('the variable stays inside the block', () => {
  expect(evaluated('class C { static { var inside: uint8 = 1; } } typeof inside;')).toBe('undefined');
  expect(evaluated('let x = 1; class C { static seen: any = 0; static { if (true) { var x = 5; } C.seen = x; } } C.seen;')).toBe('5');
});

test('two declarations of one name inside the block still clash', () => {
  for (const body of ['let a = 1; var a = 2;', 'let a = 1; function a() { }', 'let a = 1; { var a = 2; }', 'const a = 1; let a = 2;']) {
    expectEarlyError(`class C { static { ${body} } }`, 'SyntaxError');
    expectErrorFlagOff(`class C { static { ${body} } }`);
  }
});

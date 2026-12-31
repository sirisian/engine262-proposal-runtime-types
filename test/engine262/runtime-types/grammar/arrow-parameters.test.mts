import { expect, test } from 'vitest';
import { evaluated, expectEarlyError, expectErrorFlagOff, expectStaticTypeError } from '../harness.mts';

/** #sec-type-annotations: each parameter of an arrow function takes what a parameter of any other function takes. */
const each = ['', 'async '];
const evaluates = (source: string): void => {
  expect(evaluated(`${source}; 'done';`), source).toBe('done');
};

test('a destructured parameter has a type', () => {
  expect(evaluated('const f = ({ a }: { a: uint8 }) => a; String(f({ a: 1 }));')).toBe('1');
  expect(evaluated('const f = ([a, , b]: [uint8, uint8, uint8]) => b; String(f([1, 2, 3]));')).toBe('3');
  expect(evaluated('const f = ({ a = 1, b = 2 }: { a?: number, b?: number } = {}) => a + b; String(f() + f({ a: 5 }));')).toBe('10');
  expect(evaluated('const f = ({ a: { b } }: { a: { b: uint8 } }, [c]: [uint8]) => b + c; String(f({ a: { b: 1 } }, [2]));')).toBe('3');
  expect(evaluated('const f = (b: uint8, { a, ...rest }: { a: uint8, c: uint8 }) => a + b + rest.c; String(f(2, { a: 1, c: 4 }));')).toBe('7');
  expect(evaluated('const f = (...[a, b]: [uint8, uint8]) => a + b; String(f(1, 2));')).toBe('3');
  expect(evaluated('const xs: [].<{ a: uint8 }> = [{ a: 1 }]; String(xs.map(({ a }: { a: uint8 }) => a + 1));')).toBe('2');
  expect(evaluated('String(typeof (true ? ({ a }: { a: uint8 }) => a : 2));')).toBe('function');
  expect(evaluated('class C { m = ({ a }: { a: uint8 }): uint8 => a; } String(new C().m({ a: 1 }));')).toBe('1');
});

test('and it is checked', () => {
  expectStaticTypeError('const f = ({ a }: { a: uint8 }) => { return a; }; f({ a: 300 });');
  expectStaticTypeError('const f = ({ a }: { a: uint8 }) => { const s: string = a; };');
  expectStaticTypeError('const f = async ({ a }: { a: uint8 }): Promise.<string> => a;');
  expectStaticTypeError('const f = async (x: uint8 = 300) => x;');
});

test('an async arrow function takes defaults, optional parameters and typed rests', () => {
  for (const params of ['x: uint8', 'x: uint8 = 1', 'x: uint8 | null = null', 'x?: uint8', 'x?: uint8, y = 2', '...xs: [].<uint8>', 'x: uint8, ...xs: [].<uint8>', '{ a }: { a: uint8 }', '{ a = 1 }: { a?: uint8 } = {}', '[a, b]: [uint8, uint8]',
    '...[a, b]: [uint8, uint8]', 'x: uint8, { a }: { a: uint8 }', 'x: { a: uint8 }', 'cb: (x: uint8) => void', 'x: uint8,', '{ a }: { a: uint8 },', 'x: uint8 | string, y: { a?: uint8 } = {}, z?: () => void']) {
    for (const async of each) {
      // No comma follows a rest.
      evaluates(`const f = ${async}(${params}) => 1`);
      evaluates(`const f = ${async}(${params}): ${async ? 'Promise.<number>' : 'number'} => { return 1; }`);
    }
  }
});

test('a call of a function named async stays a call', () => {
  expect(evaluated('function async(a, b) { return a + b; } String(async(1, 2));')).toBe('3');
  expect(evaluated('function async(a) { return a.b; } String(async({ b: 1 }));')).toBe('1');
  expect(evaluated('function async(a) { return a; } let b = 1; String(async(a: b = 5) + b);')).toBe('10');
  expect(evaluated('function async(a: uint8) { return a; } String(async(a: 5));')).toBe('5');
});

test('what no parameter can be is a syntax error', () => {
  for (const params of ['5', 'a.b', '{ a: 5 }', '{ f() {} }', '[a.b]', '[5]', '{ a: 5 }: { a: uint8 }', '{ f() {} }: { a: uint8 }', '[a.b]: [uint8]']) {
    for (const async of each) {
      expectEarlyError(`const f = ${async}(${params}) => 1;`, 'SyntaxError');
      expectErrorFlagOff(`const f = ${async}(${params}) => 1;`);
    }
  }
  for (const source of ['({ a: 1 }: { a: uint8 });', '([1]: [uint8]);', 'f({ a: 1 }: { a: uint8 });', 'async ({ a }: { a: uint8 });', '1 + async ({ a }: { a: uint8 }) => a;', 'const f = ({ a, a }: { a: uint8 }) => a;',
    'const f = ({ a }: { a: uint8 }) => { let a; };', "'use strict'; const f = ({ eval }: { eval: uint8 }) => 1;"]) expectEarlyError(source, 'SyntaxError');
});

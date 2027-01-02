import { expect, test } from 'vitest';
import { evaluated, expectEarlyError, expectErrorFlagOff, expectStaticTypeError, expectThrownKind, settledAfterJobs } from '../harness.mts';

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

test('generic arrows infer and specialize their own type parameters', () => {
  const id = 'const id = <T: type>(x: T): T => x; ';
  expect(evaluated(id + 'String(id("text")) + ":" + String(id.<uint8>(7));')).toBe('text:7');
  expect(evaluated('const f = <T: type>(x: T) => x; String(f.<string>("ok"));')).toBe('ok');
  expect(settledAfterJobs('const f = async <T: type>(x: T): Promise.<T> => x; '
    + 'f.<uint8>(7).then(x => globalThis.settled = x);')).toBe('7');
  expectStaticTypeError(id + 'id.<uint8>("bad");');
  expectStaticTypeError(id + 'const wrong: string = id(5);');
  expectEarlyError('const f = <T: type>({ (T: uint8) }) => T;', 'SyntaxError');
  expectEarlyError('const f = <uint8>(x) => x;', 'SyntaxError');
  expectEarlyError('const f = <T: type> x => x;', 'SyntaxError');
  expectEarlyError('const f = async <T: type>(x: T): T => x;', 'SyntaxError');
  expect(evaluated('const getType = <T: type>(): type => T; String(getType.<uint8>() === uint8);')).toBe('true');
  expect(evaluated('const o = { n: 7, m() { return <T: type>(x: T): T => this.n; } }; String(o.m().<number>(1));')).toBe('7');
  expect(evaluated('const f = <T: type>({ (a: T) }): T => a; String(f.<uint8>({ a: 2 }));')).toBe('2');
  expectErrorFlagOff(id);
  expectEarlyError('const f = <T: type, T: type>(x: T) => x;', 'SyntaxError');
  expect(evaluated('let async = 1; String(async < 2) + String(async < 2 > (0));')).toBe('truetrue');
});

test('grouped arrow results leave the enclosing arrow intact', () => {
  expect(evaluated('const f = (x: uint8): (uint8 | null) => x; String(f(3));')).toBe('3');
  expect(evaluated('const f = (x: uint8): (s: string) => string => s => s; f(1)("ok");')).toBe('ok');
});

test('arrow binding patterns accept member annotations at any depth', () => {
  expect(evaluated('const f = ({ (a: uint8) }, [b: uint8]) => a + b; String(f({ a: 2 }, [3]));')).toBe('5');
  expect(evaluated('const f = (x, { a: [b: uint8] }) => b; String(f(0, { a: [4] }));')).toBe('4');
  expect(settledAfterJobs('const f = async ([a: uint8]) => a; f([3]).then(x => globalThis.settled = x);')).toBe('3');
  expectThrownKind('let xs: any = [300]; const f = ([n: uint8]) => n; f(xs);', 'RangeError');
  expect(evaluated('let o = { a: 1 }; const write = ({ (ref a) }) => { a = 9; }; write(o); String(o.a);')).toBe('9');
  expectEarlyError('const f = ({ (ref a?) }) => a;', 'SyntaxError');
  expectStaticTypeError('const f = ([a: uint8]) => { let s: string = a; };');
  for (const prefix of each) {
    expectEarlyError(`const f = ${prefix}([a: uint8], a) => a;`, 'SyntaxError');
    expectErrorFlagOff(`const f = ${prefix}([a: uint8]) => a;`);
  }
  expect(evaluated('let a = 1; String(([a, a + 1])[1]);')).toBe('2');
});

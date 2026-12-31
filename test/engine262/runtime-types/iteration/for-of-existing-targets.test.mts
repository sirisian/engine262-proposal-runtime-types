import { expect, test } from 'vitest';
import {
  evaluated, evaluatedSequence, expectStaticTypeError, ok,
} from '../harness.mts';

// A loop that stores to a target which exists already gives a literal the type
// of that target, as a declared loop variable and a destructuring assignment do.
const targets: [name: string, before: string, target: string, read: string][] = [
  ['a variable', 'let a: uint8 = 0;', 'a', 'a'],
  ['a member', 'const o: { a: uint8 } = { a: 0 };', 'o.a', 'o.a'],
  ['an element', 'const xs: [].<uint8> = [0];', 'xs[0]', 'xs[0]'],
  ['an array pattern', 'let a: uint8 = 0;', '[a]', 'a'],
  ['an object pattern', 'let a: uint8 = 0;', '{ a }', 'a'],
  ['a member in a pattern', 'const o: { a: uint8 } = { a: 0 };', '[o.a]', 'o.a'],
];
const element = (target: string, value: string) => (target.startsWith('[') ? `[${value}]` : target.startsWith('{') ? `{ a: ${value} }` : value);

test.each(targets)('the elements of an array literal take the type of %s', (_, before, target, read) => {
  const loop = (...values: string[]) => `${before} let sum: uint32 = 0; for (${target} of [${values.map((value) => element(target, value)).join(', ')}]) { sum += uint32(${read}); } sum + ' ' + ${read};`;
  expect(evaluated(loop('2', '3'))).toBe('5 3');
  expect(evaluated(loop('uint8(2)', '3'))).toBe('5 3');
  expectStaticTypeError(loop('2', '300'));
  expectStaticTypeError(loop('-1'));
  expectStaticTypeError(loop('"a"'));
});

test('and so do the values of a range', () => {
  expect(evaluated('let a: uint8 = 0; let sum: uint8 = 0; for (a of 1..=3) { sum += a; } sum + " " + a;')).toBe('6 3');
  expect(evaluated('const o: { a: uint8 } = { a: 0 }; for (o.a of 0..<3) { } o.a;')).toBe('2');
  expectStaticTypeError('let a: uint8 = 0; for (a of 0..<300) { }');
});

test.each([
  ['a bigint', 'let a: bigint = 0n;', '[2, 3]', '3'],
  ['a decimal', 'let a: decimal64 = 0;', '[0.1]', '0.1'],
  ['a float32', 'let a: float32 = 0;', '[0.5]', '0.5'],
  ['a union', 'let a: uint8 | string = "";', '["x", 2]', '2'],
  ['a nullable object', 'let a: { x: uint8 } | null = null;', '[{ x: 1 }]', '[object Object]'],
])('a target of another type: %s', (_, before, literal, value) => {
  expect(evaluated(`${before} for (a of ${literal}) { } String(a);`)).toBe(value);
});

test('a function in the literal has its context', () => {
  const f = 'let a: (x: uint8) => uint8 = (x) => x;';
  expect(evaluated(`${f} for (a of [(x) => x + 1, (x) => x + 2]) { } a(1);`)).toBe('3');
  expectStaticTypeError(`${f} for (a of [(x) => 'a']) { }`);
  expectStaticTypeError(`${f} for ([a] of [[(x) => 'a']]) { }`);
  // So has one in the initializer of an annotated pattern.
  expectStaticTypeError("const [a]: [(x: uint8) => uint8] = [(x) => 'a'];");
  expectStaticTypeError("let [a, b]: [uint8, (x: uint8) => uint8] = [1, (x) => 'a'];");
  expect(evaluated('const [a]: [(x: uint8) => uint8] = [(x) => x + 1]; a(1);')).toBe('2');
});

test('an asynchronous loop judges the elements that it does not wait for', () => {
  expect(evaluatedSequence(['var r = ""; async function f(): Promise.<void, any> { let a: uint8 = 0; for await (a of [2, 3]) { } r = String(a); } f();', 'r;'])).toBe('3');
  expectStaticTypeError('async function f(): Promise.<void, any> { let a: uint8 = 0; for await (a of [2, 300]) { } }');
});

test('what other iterables give is judged by their type', () => {
  expectStaticTypeError('let a: uint8 = 0; const xs: [].<uint16> = [1]; for (a of xs) { }');
  expect(evaluated('let a: uint8 = 0; const xs: [].<uint8> = [1, 2]; for (a of xs) { } a;')).toBe('2');
  expect(ok('let a: uint8 = 0; for (a of [...[1], 2]) { }')).toBe(true);
  expectStaticTypeError('let k: uint8 = 0; for (k in { a: 1 }) { }');
  expectStaticTypeError('const a: uint8 = 0; for (a of [2]) { }');
});

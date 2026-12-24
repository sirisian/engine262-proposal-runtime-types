import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-patternmatches: an endpoint of a range pattern that is a numeric literal
 * or a use of a numeric constant takes the type of the value it is matched
 * with, as a literal pattern does, and so does an endpoint of a range label of
 * a `switch`. An endpoint that the type cannot hold keeps its own value.
 */
const impossible = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', completion: { Type: 'throw' } });
};
/** The answers of the three forms of a range over each value. */
const answersOf = (type: string, range: string, values: readonly string[], before = ''): string => evaluated(`${before}
  function is(x: ${type}) { return x is ${range}; }
  function matches(x: ${type}) { return match (x) { when ${range}: true; default: false; }; }
  function selects(x: ${type}) { switch (x) { case ${range}: return true; default: return false; } }
  [${['is', 'matches', 'selects'].map((f) => `[${values.map((value) => `${f}(${value})`).join(', ')}]`).join(', ')}].map((answers) => answers.map((answer) => (answer ? 'in' : 'out')).join(' ')).join('; ');`) as string;
const each = (answers: string): string => [answers, answers, answers].join('; ');

test('a literal endpoint is the value of the type that it writes', () => {
  for (const type of ['decimal32', 'decimal64', 'decimal128', 'float16', 'float32', 'float64', 'float128', 'rational64', 'rational.<bigint>', 'number']) {
    expect(answersOf(type, '0.1..=0.3', ['0.1', '0.3', '0.4']), type).toBe(each('in in out'));
    expect(answersOf(type, '0.1..<0.3', ['0.1', '0.3', '0.4']), type).toBe(each('in out out'));
  }
});

test('a named constant is read from its digits', () => {
  for (const type of ['decimal64', 'float32', 'rational64', 'float128']) {
    expect(answersOf(type, 'low..=high', ['0.1', '0.3', '0.4'], 'const low = 0.1; const high = 0.3;'), type).toBe(each('in in out'));
  }
  expect(answersOf('uint64', '0..=limit', ['9007199254740993', '9007199254740994'], 'const limit = 9007199254740993;')).toBe(each('in out'));
});

test('an integer endpoint is exact at any width', () => {
  expect(answersOf('uint64', '9007199254740993..=18446744073709551614', ['9007199254740992', '9007199254740993', '18446744073709551614', '18446744073709551615'])).toBe(each('out in in out'));
  expect(answersOf('uint128', '..<340282366920938463463374607431768211455', ['340282366920938463463374607431768211454', '340282366920938463463374607431768211455'])).toBe(each('in out'));
  expect(answersOf('bigint', '0..=9007199254740993', ['9007199254740993n', '9007199254740994n'])).toBe(each('in out'));
});

test('an endpoint that is a binding or that the type cannot hold keeps its value', () => {
  expect(evaluated('function f(x: decimal64, y: decimal64) { return x is 0..=y; } String([f(0.3, 0.3), f(0.4, 0.3)]);')).toBe('true,false');
  expect(answersOf('uint8', '100..=300', ['99', '100', '255'])).toBe(each('out in in'));
});

test('a range without a start is a pattern', () => {
  expect(answersOf('int8', '..=-2', ['-3', '-2', '-1'])).toBe(each('in in out'));
  expect(answersOf('float32', '..<0.3', ['0.2', '0.3'])).toBe(each('in out'));
  impossible('function f(x: uint8) where x is ..=5 where x > 5 { return x; }');
  impossible('function f(x: uint8) where x > 5 where x is ..<5 { return x; }');
  impossible("function f(x: string) where x is ..<'m' where x >= 'm' { return x; }");
});

test('a value narrowed to literals is judged at the endpoints of its type', () => {
  expect(evaluated('function f(x: float32) { if (x === 0.1 || x === 0.7) { return match (x) { when 0..=0.1: 1; default: 2; }; } return 0; } String([f(0.1), f(0.7), f(0.5)]);')).toBe('1,2,0');
  expect(evaluated('function f(x: float16) { if (x is 0.1 or 0.7) { if (x is 0.7..) return 1; return 2; } return 0; } String([f(0.1), f(0.7), f(0.5)]);')).toBe('2,1,0');
  expect(evaluated('function f(x: rational64) { if (x === 1.5) { return x is 1..=1.5; } return false; } String([f(1.5), f(1)]);')).toBe('true,false');
  expect(evaluated('function f(x: bigint) { if (x === 9007199254740993n) { return x is ..=9007199254740993; } return false; } String([f(9007199254740993n), f(1n)]);')).toBe('true,false');
});

test('a rational is ordered with a range of numbers', () => {
  expect(evaluated("function f(x: rational64) { return match (x) { when 1..<5: 'in'; default: 'out'; }; } String([f(2), f(5)]);")).toBe('in,out');
  impossible("function f(x: rational64) { return match (x) { when 'a'..='b': 1; default: 2; }; }");
});

import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/** #sec-inferred-result-type: an arrow function that returns an expression has the type of the one that returns it from a block. */
test.each([
  ["'a'", '(x: uint.<8>) => string'],
  ['1', '(x: uint.<8>) => number'],
  ['true', '(x: uint.<8>) => boolean'],
  ['null', '(x: uint.<8>) => null'],
  ['x', '(x: uint.<8>) => uint.<8>'],
  ["x ? 'a' : 'b'", "(x: uint.<8>) => 'a' | 'b'"],
])('the result of %s', (value, type) => {
  expect(evaluated(`const f = (x: uint8) => ${value}; Reflect.typeOf(f).toString();`)).toBe(type);
  expect(evaluated(`const f = (x: uint8) => { return ${value}; }; Reflect.typeOf(f).toString();`)).toBe(type);
});

test('a literal type is wanted only where the position says so', () => {
  for (const body of ["'a'", "{ return 'a'; }"]) {
    expect(evaluated(`const f: (x: uint8) => 'a' = (x) => ${body}; f(1);`)).toBe('a');
    expect(evaluated(`const f: (x: uint8) => 'a' | 'b' = (x) => ${body}; f(1);`)).toBe('a');
    expect(evaluated(`function g(h: (x: uint8) => 'a'): any { return h(1); } g((x) => ${body});`)).toBe('a');
    expectStaticTypeError(`const f = (x: uint8) => ${body}; const g: (x: uint8) => 'a' = f;`);
    expectStaticTypeError(`const f = (x: uint8) => ${body}; const s: 'a' = f(1);`);
    expectStaticTypeError(`const f: (x: uint8) => 'b' = (x) => ${body};`);
  }
});

import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

// A literal takes the type of the operand beside it (#sec-arithmetic-never-promotes).
// Beside a union it is judged with each alternative, in a comparison as in arithmetic.
const orderings = ['<', '<=', '>', '>='];
test.each(orderings)('a literal beside a union of numeric types with %s', (operator) => {
  const answer = (left: number, right: number) => String({ '<': left < right, '<=': left <= right, '>': left > right, '>=': left >= right }[operator]);
  const f = `function f(a: uint8 | uint16): boolean { return a ${operator} 5; } function g(a: uint8 | uint16): boolean { return 5 ${operator} a; }`;
  expect(evaluated(`${f} [f(uint8(1)), f(uint16(9)), g(uint8(1)), g(uint16(9))].join();`)).toBe([answer(1, 5), answer(9, 5), answer(5, 1), answer(5, 9)].join());
  // One that fits a single alternative is judged by the value that is there.
  const wide = `function f(a: uint8 | uint16): boolean { return a ${operator} 300; }`;
  expect(evaluated(`${wide} String(f(uint16(1)));`)).toBe(answer(1, 300));
  expectThrownKind(`${wide} f(uint8(1));`, 'RangeError');
  // One that fits none can never be compared.
  expectStaticTypeError(`function f(a: uint8 | uint16): boolean { return a ${operator} -5; }`);
  expectStaticTypeError(`function f(a: uint8 | int8): boolean { return a ${operator} 1.5; }`);
  expect(ok(`function f(a: uint8 | float32): boolean { return a ${operator} 1.5; }`)).toBe(true);
  expect(ok(`function f(a: uint8 | string): boolean { return a ${operator} 5; }`)).toBe(true);
  expect(ok(`function f(a: int8 | int16): boolean { return a ${operator} -5; }`)).toBe(true);
  // A variable of another type is no literal.
  expectStaticTypeError(`function f(a: uint8 | uint16, n: number): boolean { return a ${operator} n; }`);
});

// A BigInt literal is a `bigint`, and takes no other type.
const arithmetic = ['+', '-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>', '>>>'];
test.each(arithmetic)('a BigInt literal does not mix with another numeric type in %s', (operator) => {
  for (const type of ['uint8', 'int64', 'float32', 'decimal64', 'number', 'uint8 | uint16']) {
    // The exponent of a decimal is an integer of any type.
    if (type !== 'decimal64' || operator !== '**') expectStaticTypeError(`function f(a: ${type}): any { return a ${operator} 5n; }`);
    expectStaticTypeError(`function f(a: ${type}): any { return 5n ${operator} a; }`);
  }
  expectStaticTypeError(`function f(a: uint8, c: boolean): any { return a ${operator} (c ? 5n : 6n); }`);
  if (operator !== '>>>') expect(ok(`function f(a: bigint): any { return a ${operator} 5n; }`)).toBe(true);
  if (operator !== '>>>') expect(ok(`function f(a: bigint | uint8): any { return a ${operator} 5n; }`)).toBe(true);
  expect(ok(`function f(a: any): any { return a ${operator} 5n; }`)).toBe(true);
});
test('a BigInt literal in a comparison', () => {
  for (const operator of orderings) {
    expectStaticTypeError(`function f(a: uint8): any { return a ${operator} 5n; }`);
    expectStaticTypeError(`function f(a: uint8 | uint16): any { return a ${operator} 5n; }`);
    expect(ok(`function f(a: number): any { return a ${operator} 5n; }`)).toBe(true);
    expect(ok(`function f(a: number | uint8): any { return a ${operator} 5n; }`)).toBe(true);
  }
  expect(evaluated('function f(a: uint8): any { return a === 5n; } String(f(5));')).toBe('false');
  expect(evaluated('function f(a: string): any { return a + 5n; } f("x");')).toBe('x5');
  // At a boundary it has a value of the type.
  expect(evaluated('const a: uint8 = 5n; String(a);')).toBe('5');
});

test('a variable of a complex type that was given a real number holds a complex one', () => {
  expect(evaluated('let a: complex128 = 1; const r = a + a; String(r);')).toBe('2+0i');
  expect(evaluated('let a: complex64; a = 1.5; const r = a * 2; String(r);')).toBe('3+0i');
  expect(evaluated('const n: number = 2; let a: complex128 = n; const r = a + a; String(r);')).toBe('4+0i');
  expect(evaluated('class C { z: complex64 = 1; f(): complex64 { this.z = 2; return this.z * this.z; } } String(new C().f());')).toBe('4+0i');
  expect(evaluated('let a: complex128 | string = 1; const t: complex128 = a; String(t);')).toBe('1+0i');
  // A union that has the number itself keeps it.
  expect(evaluated('let a: complex128 | number = 1; const n: number = a; String(n);')).toBe('1');
});

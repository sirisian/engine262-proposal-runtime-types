import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/** #sec-array-defaults-and-stores: a String key that is no number names an ordinary property, which the element type says nothing about. */
const xs = 'const xs: [].<uint8> = [1, 2, 3]; ';

test('a member with a written name', () => {
  expect(evaluated(`${xs}xs['label'] = 'x'; xs['label'];`)).toBe('x');
  expect(evaluated(`${xs}String(xs['length'] === xs.length);`)).toBe('true');
  expect(evaluated(`${xs}const key = 'label'; xs[key] = 'x'; xs.label;`)).toBe('x');
  expect(evaluated(`function f(xs: [].<uint8>, key: 'left' | 'right'): any { xs[key] = 'x'; return xs.left; } f([1], 'left');`)).toBe('x');
  expect(evaluated(`${xs}xs['push'](4); String(xs);`)).toBe('1,2,3,4');
  expectStaticTypeError(`${xs}const s: string = xs['length'];`);
  expectStaticTypeError(`${xs}xs['push']('a');`);
});

test('a key that is written as a number names an element or nothing', () => {
  expect(evaluated(`${xs}const n: uint8 = xs['1']; String(n === xs[1]);`)).toBe('true');
  expectStaticTypeError(`${xs}xs['1'] = 'x';`);
  for (const key of ["'-1'", "'0.5'", "'NaN'", "'3'"]) {
    expectThrownKind(`${xs}const key: any = ${key}; xs[key];`, 'RangeError');
  }
  for (const key of ["'-1'", "'0.5'", "'NaN'"]) {
    expectThrownKind(`${xs}const key: any = ${key}; xs[key] = 1;`, 'RangeError');
  }
});

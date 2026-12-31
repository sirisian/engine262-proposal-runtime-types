import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/**
 * Spec: #sec-overloading-of-the-standard-library.
 *
 * "Where the array has a fixed extent and the index is a numeric literal ...
 * an index that is negative, not an integer, or not less than the extent is a
 * type error rather than the *RangeError* it would raise at run time."
 *
 * A negative index can only be written with a unary minus, and the check read
 * a bare `NumericLiteral` alone: `a[-1]` threw a RangeError at run time, and
 * `a[-1] = 2` completed without one. A signed literal, and a `const` bound to
 * one, now decide the index as a tuple's already did.
 */

test('a negative or out-of-range signed index is refused, read or written', () => {
  expectStaticTypeError('let a: [4].<uint8>; a[-1];');
  expectStaticTypeError('let a: [4].<uint8>; a[-1] = 2;');
  expectStaticTypeError('let a: [4].<uint8>; a[(-2)];');
  expectStaticTypeError('const i = -1; let a: [4].<uint8>; a[i];');
  expectStaticTypeError('const j = 4; let a: [4].<uint8>; a[j];');
});

test('an index in range is accepted, and a dynamic array refuses what is no index of any array', () => {
  expect(evaluated('let a: [4].<uint8>; a[3] = 7; String(a[3]) + String(a[+0]);')).toBe('70');
  expect(evaluated('const k = 2; let a: [4].<uint8>; a[k] = 5; String(a[k]);')).toBe('5');
  expect(evaluated('let d: [].<uint8> = [1]; const i: any = -1; let r = "no"; try { d[i]; } catch (e) { r = "run time"; } r;')).toBe('run time');
  expect(evaluated('let d: [].<uint8> = [1]; let r = "no"; try { d[4]; } catch (e) { r = "run time"; } r;')).toBe('run time');
  expectStaticTypeError('let d: [].<uint8> = [1]; d[-1];');
});

test.each(['-1', '0.5', 'NaN', 'Infinity', '-Infinity', '01', '-0'])('an inherited setter for %s sees only ordinary names', (key) => {
  const ordinary = key === '01' || key === '-0';
  for (const store of ['receiver[key] = 2', 'Reflect.set(receiver, key, 2)']) {
    const source = (annotation: string) => `
      const a${annotation} = [1];
      const receiver: any = a, key: any = "${key}";
      let calls = 0;
      Object.setPrototypeOf(receiver, { set "${key}"(v) { calls++; } });
      let result = "ok";
      try { ${store}; } catch (e) { result = e.name; }
      result + "/" + calls;
    `;
    for (const annotation of [': [].<uint8>', ': [uint8]']) {
      expect(evaluated(source(annotation))).toBe(ordinary ? 'ok/1' : 'RangeError/0');
    }
    expect(evaluated(source(''))).toBe('ok/1');
  }
});

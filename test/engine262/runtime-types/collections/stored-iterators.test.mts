import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/** #sec-iteration-types: what a collection's own iterators and the iterator helpers return can be stored as any other value. */
const setup = "const m: Map.<string, uint8> = new Map(); m.set('a', 1); m.set('b', 2); const s: Set.<uint8> = new Set(); s.add(3); ";

test.each([
  ['m.values()', '1,2'], ['m.keys()', 'a,b'], ['m.entries()', 'a,1,b,2'], ['s.values()', '3'], ['s.entries()', '3,3'],
  ['m.values().map((v) => v + 1)', '2,3'], ['m.values().filter((v) => v > 1)', '2'], ['m.values().map((v) => v + 1).take(1)', '2'], ['m.values().drop(1)', '2'],
])('%s in a constant', (iterator, items) => {
  expect(evaluated(`${setup}const it = ${iterator}; String([...it]);`)).toBe(items);
  expect(evaluated(`${setup}function f(): any { const it = ${iterator}; return String([...it]); } f();`)).toBe(items);
  expect(evaluated(`${setup}const it := ${iterator}; String([...it]);`)).toBe(items);
});

test('a constant keeps the type of its elements', () => {
  expectStaticTypeError(`${setup}const it = m.values(); const n: number = it;`);
  expectStaticTypeError(`${setup}const it = m.values(); for (const v of it) { const t: string = v; }`);
});

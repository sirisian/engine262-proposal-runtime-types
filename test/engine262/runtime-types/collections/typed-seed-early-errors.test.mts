import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

/**
 * Spec: #sec-collection-construction.
 *
 * "It is a type error if an established surviving key, value or element cannot
 * undergo the conversion required above." An array-literal seed was already
 * checked (construction.test.mts). A seed that is not a literal was not, though
 * its Static Type establishes every element it holds: `let xs: [].<string>`
 * seeding a `Set.<uint8>` failed only at run time. The test for "cannot undergo
 * the conversion" is the explicit conversion's: a string is not a conversion
 * source for a numeric type (#sec-parsing), while a `number` converts.
 */

test('a typed seed whose elements cannot convert is refused', () => {
  expectStaticTypeError('let xs: [].<string> = ["a"]; new Set.<uint8>(xs);');
  expectStaticTypeError('let xs: [].<string> = ["a"]; let u: Set.<uint8> = new Set(xs);');
  expectStaticTypeError('let ts: [string, string] = ["a", "b"]; new Set.<uint8>(ts);');
  expectStaticTypeError('let es: [].<[string, string]> = [["a", "x"]]; new Map.<string, uint8>(es);');
  expectStaticTypeError('let es: [].<[uint8, uint8]> = [[1, 2]]; new Map.<symbol, uint8>(es);');
});

test('a seed that converts, or that the checker cannot type, is unchanged', () => {
  expect(evaluated('let ns: [].<number> = [1, 2]; const s = new Set.<uint8>(ns); String(s.size);')).toBe('2');
  expect(evaluated('let es: [].<[string, number]> = [["a", 1]]; const m = new Map.<string, uint8>(es); String(m.get("a"));')).toBe('1');
  expect(evaluated('let raw = ["a"]; let r = "no"; try { new Set.<uint8>(raw); } catch (e) { r = "run time"; } r;')).toBe('run time');
  expect(evaluated('let s1: Set.<uint8> = new Set([1]); const s2 = new Set.<uint8>(s1); String(s2.size);')).toBe('1');
});

test('WeakMap adoption checks only surviving values even when keys use new', () => {
  const head = 'const shared={}; class R{constructor(){return shared;}}';
  for (const form of ['const m=new WeakMap.<object,uint8>', 'const m:WeakMap.<object,uint8>=new WeakMap']) {
    expect(evaluated(head + form + '([[new R(),"bad"],[new R(),7]]);String(m.get(shared));')).toBe('7');
    expect(evaluated(head + form + '([[shared,"bad"],[new R(),7],[{},8]]);String(m.get(shared));')).toBe('7');
  }
  expect(evaluated('let saved:object={};class R{constructor(){saved=this;}}'
    + 'const m=new WeakMap.<object,uint8>([[new R(),"bad"],[saved,7]]);String(m.get(saved));')).toBe('7');
});

test.each([
  'class R{} new WeakMap.<object,uint8>([[new R(),"bad"],[new R(),7]]);',
  'const a={}; class R{constructor(){return a;}} new WeakMap.<object,uint8>([[{},"bad"],[new R(),7]]);',
  'const a={}; class R{constructor(){return a;}} new WeakMap.<object,uint8>([[a,7],[new R(),"bad"],[{},8]]);',
  'const a={}; class R{constructor(){return a;}} new WeakMap.<object,uint8>([[new R(),7],[new R(),"bad"]]);',
])('a proven surviving WeakMap value must convert: %s', (source) => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-collection-seed', phase: 'static' } });
});

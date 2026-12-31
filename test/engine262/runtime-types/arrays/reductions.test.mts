import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

/**
 * #sec-range-reduction-types: the callback of `reduce` and `reduceRight` says
 * what it accumulates, by the type of its first parameter or by what it is
 * written to return. Where it says nothing, the initial value does.
 */
const rule = (source: string) => observeScript(source).diagnostic?.rule;
const Item = "class Item { id: uint32 = 1; price: float32 = 1.5; name: string = 'a'; } ";
const items = (body: string, result = 'any'): string => `${Item}function f(xs: [].<Item>): ${result} { ${body} } String(f([new Item(), new Item()]));`;

test('the first parameter of the callback', () => {
  for (const method of ['reduce', 'reduceRight']) {
    expect(evaluated(items(`const t = xs.${method}((t: uint32, x) => t + x.id, 0); return Reflect.typeOf(t).toString() + t;`))).toBe('uint.<32>2');
    expect(evaluated(items(`return xs.${method}((t: float32, x) => t + x.price, 0);`))).toBe('3');
    expect(evaluated(items(`const total: uint32 = xs.${method}((t: uint32, x) => t + x.id, 0); return total;`))).toBe('2');
  }
  expect(evaluated("const xs: [].<string> = ['b', 'c', 'a']; String(xs.reduce((best: string | null, x) => (best === null || x > best ? x : best), null));")).toBe('c');
  expect(evaluated("const xs: [].<string> = ['b', 'c', 'b']; const m = xs.reduce((m: Map.<string, uint32>, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map()); String([m.size, m.get('b')]);")).toBe('2,2');
  expect(evaluated("const xs: [].<string> = ['b', 'c']; const ys: [].<string> = xs.reduce((out: [].<string>, x) => { out.push(x + x); return out; }, []); ys.join();")).toBe('bb,cc');
});

test('or what the callback is written to return', () => {
  expect(evaluated(items('const t = xs.reduce((t, x): uint32 => t + x.id, 0); return Reflect.typeOf(t).toString() + t;'))).toBe('uint.<32>2');
  expect(evaluated(items('return xs.reduce(function (t, x): float32 { return t + x.price; }, 0);'))).toBe('3');
  expect(evaluated("const xs: [].<string> = ['b', 'c', 'a']; String(xs.reduce((best, x): string | null => (best === null || x > best ? x : best), null));")).toBe('c');
  expect(rule(items("return xs.reduce((t, x): uint32 => t + x.id, 'a');"))).toBe('rt-assignability');
});

test('otherwise the initial value, at the type of the position', () => {
  expect(evaluated(items('return xs.reduce((t, x) => t + x.id, uint32(0));'))).toBe('2');
  expect(evaluated(items('return xs.reduce((t, x) => t + x.id, 0);', 'uint32'))).toBe('2');
  expect(evaluated(items('const t: uint32 = xs.reduce((t, x) => t + x.id, 0); return t;'))).toBe('2');
  expect(evaluated(items('return xs.reduce((t, x) => t + x.name, "");'))).toBe('aa');
  // Without one the first element is where it starts.
  expect(evaluated('const xs: [].<uint8> = [1, 2, 3]; const t = xs.reduce((t, x) => t + x); Reflect.typeOf(t).toString() + t;')).toBe('uint.<8>6');
  // A Number and a sized integer don't mix.
  expect(rule(items('return xs.reduce((t, x) => t + x.id, 0);'))).toBe('rt-numeric-operator');
});

test('and everything else is checked against that', () => {
  expectStaticTypeError(items("return xs.reduce((t: uint32, x) => t + x.id, 'a');"));
  expectStaticTypeError(items('return xs.reduce((t: uint32, x) => x.name, 0);'));
  expectStaticTypeError(items('const s: string = xs.reduce((t: uint32, x) => t + x.id, 0); return s;'));
});

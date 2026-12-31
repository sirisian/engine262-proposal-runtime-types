import { describe, expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, ok } from '../harness.mts';

/**
 * #sec-iteration-types: an iterator gives out its elements and its completion, and
 * takes in what it is sent. The first two parameters of an iteration type are
 * covariant and the third is contravariant.
 */
const Shapes = 'class Shape { x: uint8 = 1; } class Circle extends Shape { r: uint8 = 2; } class Other { o: uint8 = 3; } ';
const count = 'function draw(xs: Iterable.<Shape>): string { let n: uint8 = 0; for (const s of xs) n += s.x; return String(n); } ';

test.each([
  ['an array', 'const xs: [].<Circle> = [new Circle(), new Circle()];'],
  ['an array of fixed length', 'const xs: [2].<Circle> = [new Circle(), new Circle()];'],
  ['a tuple', 'const xs: [Circle, Circle] = [new Circle(), new Circle()];'],
  ['a window', 'const a: [].<Circle> = [new Circle(), new Circle()]; const xs: Span.<Circle> = a;'],
  ['a set', 'const xs: Set.<Circle> = new Set(); xs.add(new Circle()); xs.add(new Circle());'],
  ['the values of a map', 'const m: Map.<string, Circle> = new Map(); m.set("a", new Circle()); m.set("b", new Circle()); const xs = m.values();'],
  ['a generator', 'function* g(): Generator.<Circle, void, void> { yield new Circle(); yield new Circle(); } const xs = g();'],
  ['a generator without an annotation', 'function* g(n: uint8) { yield new Circle(); yield new Circle(); } const xs = g(1);'],
  ['another iterable', 'const a: [].<Circle> = [new Circle(), new Circle()]; const xs: Iterable.<Circle> = a;'],
])('%s of a subclass can stand for an iterable of its base', (_, setup) => {
  expect(evaluated(`${Shapes}${count}${setup} draw(xs);`)).toBe('2');
});

test.each([
  ['an array', 'xs: [].<Other>'], ['a set', 'xs: Set.<Other>'], ['a generator', 'xs: Generator.<Other, void, void>'], ['another iterable', 'xs: Iterable.<Other>'],
])('%s of another class can not', (_, parameter) => {
  expectStaticTypeError(`${Shapes}${count}function f(${parameter}): any { return draw(xs); }`);
});

test('an array of a subclass is no array of its base', () => {
  expectStaticTypeError(`${Shapes}function f(xs: [].<Circle>): any { const ys: [].<Shape> = xs; }`);
  expectStaticTypeError(`${Shapes}function f(xs: Set.<Circle>): any { const ys: Set.<Shape> = xs; }`);
  expectStaticTypeError(`${Shapes}function f(xs: Map.<string, Circle>): any { const ys: Map.<string, Shape> = xs; }`);
});

const families: [name: string, make: (y: string, r: string, n: string) => string][] = [
  ['Iterator', (y, r, n) => `Iterator.<${y}, ${r}, ${n}>`], ['IterableIterator', (y, r, n) => `IterableIterator.<${y}, ${r}, ${n}>`], ['Generator', (y, r, n) => `Generator.<${y}, ${r}, ${n}>`],
  ['AsyncIterator', (y, r, n) => `AsyncIterator.<${y}, ${r}, ${n}>`], ['AsyncIterableIterator', (y, r, n) => `AsyncIterableIterator.<${y}, ${r}, ${n}>`], ['AsyncGenerator', (y, r, n) => `AsyncGenerator.<${y}, ${r}, ${n}>`],
];
describe.each(families)('%s', (_, make) => {
  const fits = (from: string, to: string) => ok(`function f(a: ${from}): any { const b: ${to} = a; }`);
  test('is covariant in what it gives out and contravariant in what it takes in', () => {
    expect(fits(make('uint8', 'uint8', 'uint8'), make('uint8', 'uint8', 'uint8'))).toBe(true);
    expect(fits(make('uint8', 'uint8', 'uint8'), make('uint8 | string', 'uint8', 'uint8'))).toBe(true);
    expect(fits(make('uint8 | string', 'uint8', 'uint8'), make('uint8', 'uint8', 'uint8'))).toBe(false);
    expect(fits(make('uint8', 'uint8', 'uint8'), make('uint8', 'uint8 | string', 'uint8'))).toBe(true);
    expect(fits(make('uint8', 'uint8 | string', 'uint8'), make('uint8', 'uint8', 'uint8'))).toBe(false);
    expect(fits(make('uint8', 'uint8', 'uint8 | string'), make('uint8', 'uint8', 'uint8'))).toBe(true);
    expect(fits(make('uint8', 'uint8', 'uint8'), make('uint8', 'uint8', 'uint8 | string'))).toBe(false);
  });
  test('asks nothing of a completion that nobody uses', () => {
    expect(fits(make('uint8', 'string', 'void'), make('uint8', 'void', 'void'))).toBe(true);
    expect(fits(make('uint8', 'void', 'void'), make('uint8', 'string', 'void'))).toBe(false);
  });
  test('fits with any on either side', () => {
    expect(fits(make('any', 'any', 'any'), make('uint8', 'uint8', 'uint8'))).toBe(true);
    expect(fits(make('uint8', 'uint8', 'uint8'), make('any', 'any', 'any'))).toBe(true);
  });
});

test('a generator counts the end that follows its return', () => {
  expect(ok('function f(g: Generator.<uint8, string, void>): any { const i: Iterator.<uint8, string | undefined, void> = g; }')).toBe(true);
  expectStaticTypeError('function f(g: Generator.<uint8, string, void>): any { const i: Iterator.<uint8, string, void> = g; }');
  expect(ok('function f(g: Generator.<uint8, string, void>): any { const i: Iterator.<uint8> = g; const j: Iterable.<uint8> = g; }')).toBe(true);
});

test('the synchronous and the asynchronous types stay apart', () => {
  expectStaticTypeError('function f(g: AsyncGenerator.<uint8, void, void>): any { const i: Generator.<uint8, void, void> = g; }');
  expectStaticTypeError('function f(g: Generator.<uint8, void, void>): any { const i: AsyncIterable.<uint8> = g; }');
});

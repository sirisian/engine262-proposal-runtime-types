import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-contextual-types: the parameters of a function literal have the types
 * that the other arguments of the call give them before its result is inferred,
 * and that result binds what the callee's result mentions.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;
const C = 'class C { n: uint8 = 3; name: string = "abc"; } ';
const map = 'function map<T: type, U: type>(xs: [].<T>, f: (x: T) => U): [].<U> { const out: [].<U> = []; for (const x of xs) out.push(f(x)); return out; } ';

test('a callback is read once the other arguments have typed its parameters', () => {
  expect(evaluated(`${C} ${map} const xs: [].<C> = [new C()]; const r = map(xs, (c) => c.name.length); String(r);`)).toBe('3');
  expect(rule(`${C} ${map} const xs: [].<C> = [new C()]; const r: [].<string> = map(xs, (c) => c.n);`)).toBe('rt-assignability');
  expect(evaluated(`${C} ${map} const xs: [].<C> = [new C()]; String(map(xs, (c) => { return c.n > 2; }));`)).toBe('true');
  // Where the callback stands says nothing of when it is read.
  expect(evaluated(`${C} function later<T: type, U: type>(f: (x: T) => U, x: T): U { return f(x); } String(later((c) => c.n, new C()));`)).toBe('3');
});

test('a result inside another type is inferred too', () => {
  const flat = 'function flat<T: type, U: type>(xs: [].<T>, f: (x: T) => [].<U>): [].<U> { const out: [].<U> = []; for (const x of xs) for (const y of f(x)) out.push(y); return out; } ';
  expect(evaluated(`${C} ${flat} const xs: [].<C> = [new C()]; String(flat(xs, (c) => [c.n, c.n]));`)).toBe('3,3');
  expect(rule(`${C} ${flat} const xs: [].<C> = [new C()]; const r: [].<string> = flat(xs, (c) => [c.n]);`)).toBe('rt-assignability');
  expect(evaluated(`${C} function maybe<T: type, U: type>(x: T, f: (x: T) => U | null): U | null { return f(x); } String(maybe(new C(), (c) => c.n === 3 ? c.name : null));`)).toBe('abc');
});

test('a callback gives the next one its types', () => {
  const pipe = 'function pipe<A: type, B: type, D: type>(a: A, f: (a: A) => B, g: (b: B) => D): D { return g(f(a)); } ';
  expect(evaluated(`${C} ${pipe} String(pipe(new C(), (c) => c.name, (s) => s.length));`)).toBe('3');
  expect(rule(`${C} ${pipe} const r: boolean = pipe(new C(), (c) => c.name, (s) => s.length);`)).toBe('rt-assignability');
  const compose = 'function compose<A: type, B: type, D: type>(f: (a: A) => B, g: (b: B) => D): (a: A) => D { return (a) => g(f(a)); } ';
  expect(evaluated(`${C} ${compose} const h = compose((c: C) => c.name, (s) => s.length + 1); String(h(new C()));`)).toBe('4');
});

test('what a callback gives has to meet the constraint of the parameter', () => {
  const sortBy = 'function sortBy<T: type, K: type extends string | number>(xs: [].<T>, key: (x: T) => K): [].<T> { return xs; } ';
  expect(evaluated(`${C} ${sortBy} const xs: [].<C> = [new C()]; String(sortBy(xs, (c) => c.name).length);`)).toBe('1');
  expect(rule(`${C} ${sortBy} const xs: [].<C> = [new C()]; sortBy(xs, (c) => c.n > 1);`)).toBe('rt-assignability');
});

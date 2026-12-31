import { describe, expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-computed-constraints: what a literal supplies to the type parameters of the
 * formal that it is written for. Each part supplies what it would as an argument
 * of its own, and a part without a type supplies nothing.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;
/** What a call binds, written directly and through `any`, which leaves the binding to the run time. */
const both = (declaration: string, argument: string): string[] => [`f(${argument})`, `(f := any)(${argument})`]
  .map((call) => evaluated(`{ ${declaration} String(${call}); }`));

describe('a part without a type', () => {
  test.each([
    ['an empty array', '{ v: T, w: [].<T> }', "{ v: 'a', w: [] }"],
    ['an empty array of another type', '{ v: T, w: [].<uint8> }', "{ v: 'a', w: [] }"],
    ['an empty collection', '{ v: T, w: Map.<string, T> }', "{ v: 'a', w: new Map() }"],
    ['the result of plain code', '{ v: T, w: any }', "{ v: 'a', w: plain(1) }"],
    ['a part of an inner literal', '{ v: { u: T, w: [].<T> } }', "{ v: { u: 'a', w: [] } }"],
    ['an element', '[].<{ v: T, w: [].<T> }>', "[{ v: 'a', w: [] }]"],
    ['a position of a tuple', '[T, [].<T>]', "['a', []]"],
    ['a spread before it', '{ v: T, w: any }', "{ ...plain({ w: 1 }), v: 'a' }"],
  ])('%s leaves what the others supply', (_, formal, argument) => {
    expect(evaluated(`{ function plain(x) { return x; } function f<T: type>(x: ${formal}): string { return \`\${T}\`; } f(${argument}); }`)).toBe('string');
  });

  test('of a value of an interface or a recursive alias', () => {
    expect(evaluated("interface Item<T: type> { v: T; rest: [].<Item.<T>>; } function f<T: type>(x: Item.<T>): T { return x.v; } const s: string = f({ v: 'a', rest: [] }); s;")).toBe('a');
    const Tree = 'type Tree<T: type> = { v: T, kids: [].<Tree.<T>> }; function count<T: type>(t: Tree.<T>): uint32 { let n: uint32 = 1; for (const k of t.kids) n += count(k); return n; } function top<T: type>(t: Tree.<T>): T { return t.v; }';
    expect(evaluated(`${Tree} String([count({ v: 'a', kids: [{ v: 'b', kids: [] }, { v: 'c', kids: [{ v: 'd', kids: [] }] }] }), top({ v: 5, kids: [] })]);`)).toBe('4,5');
    expect(rule(`${Tree} const n: uint8 = top({ v: ('a' := string), kids: [] });`)).toBe('rt-assignability');
  });

  test('is still checked', () => {
    const f = 'function f<T: type>(x: { v: T, w: [].<uint8> }): T { return x.v; }';
    expect(rule(`${f} f({ v: 'a', w: ['b'] });`)).toBe('rt-assignability');
    expect(rule(`${f} f({ v: 'a' });`)).toBe('rt-required-member');
    // Nothing supplies T here, so it is `any` when the call runs.
    expect(evaluated('function f<T: type>(x: { w: [].<T> }): string { return `${T}`; } f({ w: [] });')).toBe('any');
  });
});

describe('an array literal for a tuple', () => {
  test('supplies the type of each position', () => {
    expect(both('function f<T: type, U: type>(p: [T, U]): string { return `${T} ${U}`; }', "['a', 5]")).toEqual(['string number', 'string number']);
    expect(both('function f<T: type, U: type>(p: { pair: [T, U] }): string { return `${T} ${U}`; }', "{ pair: ['a', 5] }")).toEqual(['string number', 'string number']);
    expect(both('function f<K: type, V: type>(p: [].<[K, V]>): string { return `${K} ${V}`; }', "[['a', 1], ['b', 2]]")).toEqual(['string number', 'string number']);
    expect(both('function f<T: type, U: type>(p: [T, U] | null): string { return `${T} ${U}`; }', "['a', 5]")).toEqual(['string number', 'string number']);
  });

  test('so a function over entries takes them as they are written', () => {
    const toMap = 'function toMap<K: type, V: type>(entries: [].<[K, V]>): Map.<K, V> { const m: Map.<K, V> = new Map(); for (const [k, v] of entries) m.set(k, v); return m; }';
    expect(evaluated(`${toMap} const m: Map.<string, number> = toMap([['a', 1], ['b', 2]]); String(m.get('b'));`)).toBe('2');
    expect(rule(`${toMap} const m: Map.<string, string> = toMap([['a', 1]]);`)).toBe('rt-assignability');
    expect(evaluated("function second<T: type, U: type>(p: [T, U]): U { return p[1]; } const s: string = second([5, 'b']); s;")).toBe('b');
    expect(rule("function first<T: type, U: type>(p: [T, U]): T { return p[0]; } const n: uint8 = first([('a' := string), 5]);")).toBe('rt-assignability');
  });
});

test('a callback in a literal takes its parameters from the other parts', () => {
  const C = 'class C { id: uint8 = 1; name: string = "n"; } const xs: [].<C> = [new C()];';
  expect(evaluated(`${C} function f<T: type, K: type>(o: { items: [].<T>, key: (x: T) => K }): [].<K> { return o.items.map(o.key); } const ks: [].<uint8> = f({ items: xs, key: (x) => x.id }); String(ks);`)).toBe('1');
  expect(evaluated(`${C} function f<T: type, K: type>(o: { key: (x: T) => K, items: [].<T> }): string { return \`\${K}\`; } f({ key: (x) => x.name, items: xs });`)).toBe('string');
  expect(rule(`${C} function f<T: type>(o: { items: [].<T>, each: (x: T) => void }): void {} f({ items: xs, each: (x) => { const s: string = x.id; } });`)).toBe('rt-assignability');
});

test('a part keeps its literal type where the constraint names values', () => {
  for (const bound of ["T: type extends 'a' | 'b'", "T: 'a' | 'b'", 'T: type extends Key']) {
    const declaration = `type Key = 'a' | 'b'; function f<${bound}>(o: { v: T }): string { return \`\${T}\`; }`;
    expect(new Set(both(declaration, "{ v: 'a' }").map((shown) => shown.replaceAll("'", ''))), bound).toEqual(new Set(['a']));
    expect(rule(`${declaration} f({ v: 'c' });`), bound).toBe('rt-assignability');
  }
  expect(both('function f<N: uint32>(o: { n: N }): uint32 { return N; }', '{ n: 5 }')).toEqual(['5', '5']);
  expect(evaluated("class C { id: uint8 = 5; name: string = 'n'; } function pluck<T: type, K: keyof T>(o: { from: T, key: K }): T[K] { return o.from[o.key]; } const s: string = pluck({ from: new C(), key: 'name' }); s;")).toBe('n');
  // Any other constraint leaves the type of the part.
  expect(evaluated("function f<T: type extends string>(o: { v: T }): string { return `${T}`; } f({ v: 'a' });")).toBe('string');
});

test('the order of the arguments does not matter', () => {
  const each = 'class C { id: uint8 = 1; } const xs: [].<C> = [new C()]; ';
  expect(rule(`${each} function f<T: type>(cb: (x: T) => void, a: [].<T>): void {} f((x) => { const s: string = x.id; }, xs);`)).toBe('rt-assignability');
  expect(rule(`${each} function f<T: type>(a: [].<T>, cb: (x: T) => void): void {} f(xs, (x) => { const s: string = x.id; });`)).toBe('rt-assignability');
  const pick = 'function pick<T: type>(a: T, b: T): T { return a; } const x: any = "b"; ';
  expect(rule(`${pick} const n: uint8 = pick(x, ('a' := string));`)).toBe('rt-assignability');
  expect(rule(`${pick} const n: uint8 = pick(('a' := string), x);`)).toBe('rt-assignability');
  expect(rule('function pick<A: type, B: type>(a: A, b: B): B { return b; } const n = pick(b: (1 := uint8), a: "s"); function unused() { let s: string = n; }')).toBe('rt-assignability');
});

describe('a construction', () => {
  test('binds in the same way', () => {
    const typeOf = (declaration: string, argument: string): string => evaluated(`{ ${declaration} String(Reflect.typeOf(new C(${argument}))); }`);
    expect(typeOf('class C<T: type> { v: T; constructor(o: { v: T, kids: [].<T> }) { this.v = o.v; } }', "{ v: 'a', kids: [] }")).toBe('C.<string>');
    expect(typeOf('class C<T: type, U: type> { a: T; b: U; constructor(p: [T, U]) { this.a = p[0]; this.b = p[1]; } }', "['a', 5]")).toBe('C.<string, number>');
  });

  test('leaves a parameter of an argument that is not known to the run time', () => {
    const List = 'class List<T: type> { xs: [].<T>; constructor(xs: [].<T>) { this.xs = xs; } } ';
    expect(evaluated(`${List} const p: any = ['a']; String(Reflect.typeOf(new List(p)));`)).toBe('List.<string>');
    expect(evaluated(`${List} function make(xs) { return new List(xs); } String(Reflect.typeOf(make(['a'])));`)).toBe('List.<string>');
    expect(evaluated(`${List} String(Reflect.typeOf(new List([])));`)).toBe('List.<any>');
    expect(evaluated('class M<T: type> { made: any; constructor(make: () => T) { this.made = make(); } } const f = () => { return "abc"; }; new M(f).made;')).toBe('abc');
    // Nothing supplies it here.
    expect(rule('class C<T: type> { x: T | null = null; } new C();')).toBe('rt-generic-argument');
    expect(rule('class C<T: type> { x: T | null = null; constructor(n: uint8) {} } new C(5);')).toBe('rt-generic-argument');
  });
});

import { expect, test } from 'vitest';
import { evaluated as evaluatedScript, expectStaticTypeError, expectThrown } from '../harness.mts';

/**
 * #sec-constructing-a-generic-class: the type arguments that a construction
 * leaves out are those of its Static Type. The type of the value that it gets
 * can be narrower.
 */
// In a block, where no other script can replace the classes.
const evaluated = (source: string): string => evaluatedScript(`{ ${source} }`);
const Ref = 'class Ref<T: type> { current: T; constructor(current: T) { this.current = current; } } ';
const shapes = 'class Shape { n: uint8 = 1; } class Circle extends Shape { r: uint8 = 2; } ';

test('a value has the type of its variable', () => {
  expect(evaluated(`${Ref} function f(a: uint8 | null): any { const r = new Ref(a); const was = r.current; r.current = was === null ? 5 : null; return r.current; } [f(null), f(1)].join();`)).toBe('5,');
  expect(evaluated(`${Ref}${shapes} function f(s: Shape): any { const r = new Ref(s); r.current = new Shape(); return r.current is Circle; } String(f(new Circle()));`)).toBe('false');
  expect(evaluated(`${Ref} interface Named { name: string; } function f(x: Named): string { const r = new Ref(x); r.current = { name: 'b' }; return r.current.name; } f({ name: 'a' });`)).toBe('b');
  expect(evaluated(`${Ref}${shapes} const all: [].<Ref.<Shape>> = []; for (const s of [new Circle(), new Shape()] := [].<Shape>) { const r = new Ref(s); all.push(r); } String(all.length);`)).toBe('2');
});

test('and so has the result of a generic function', () => {
  expect(evaluated(`${Ref} function refTo<T: type>(x: T): Ref.<T> { const r = new Ref(x); return r; } function f(a: uint8 | null): any { const r = refTo(a); r.current = 5; return r.current; } String(f(null));`)).toBe('5');
  expect(evaluated(`${Ref} class List<T: type> { all: [].<Ref.<T>> = []; add(x: T): uint32 { const r = new Ref(x); this.all.push(r); return uint32(this.all.length); } }`
    + ' const l = new List.<string | uint8>(); l.add(\'a\'); String(l.add(5));')).toBe('2');
  expect(evaluated(`${Ref} function refTo<T: type>(x: T): Ref.<T> { return new Ref(x); } const r = refTo.<any>(5); r.current = 'a'; r.current;`)).toBe('a');
});

test('what the checker does not know is the type of the value', () => {
  expect(evaluated(`${Ref} function f(v: any): any { return Reflect.typeOf(new Ref(v)).toString(); } [f('a'), f(true)].join();`)).toBe('Ref.<string>,Ref.<boolean>');
  // A missing value has none to give.
  expect(evaluated(`${Ref} function f(v: any): any { const r = new Ref(v); r.current = 'a'; return r.current; } f(null);`)).toBe('a');
  expect(evaluated(`${Ref} const r: Ref.<any> = new Ref(null); r.current = 5; String(r.current);`)).toBe('5');
  expectStaticTypeError(`{ ${Ref} function f(): any { const r = new Ref(null); r.current = 5; return r; } }`);
});

test('a constant with an unknown part keeps what the value says there', () => {
  const Box = 'class Box<T: type> { v: T; constructor(v: T) { this.v = v; } } ';
  expect(evaluated(`${Box} function f(v: any): any { const r = new Box(new Box(v)); return r.v.v; } [f(5), f('a')].join();`)).toBe('5,a');
  const group = 'function group<T: type, K: type>(xs: [].<T>, key: (x: T) => K): Map.<K, [].<T>> { const out = new Map.<K, [].<T>>(); for (const x of xs) { const k = key(x); out.set(k, [...(out.get(k) ?? []), x]); } return out; } ';
  expect(evaluated(`${group} function f(xs: any): any { const r = group(xs, (x) => x.length); return [...r.keys()].join(); } f(['a', 'bc']);`)).toBe('1,2');
  expect(evaluated(`${group} function f(xs: any) { return group(xs, (x) => x.length); } String(f(['a', 'bc']).size);`)).toBe('2');
});

test('the type arguments that are found meet the constraints, as those of a call do', () => {
  const Opt = (constraint: string): string => `class Opt<T: type extends ${constraint}> { a: T; b: T | null = null; constructor(a: T, ...more: [].<T>) { this.a = a; if (more.length > 0) this.b = more[0]; } } `;
  const opt = (constraint: string): string => `function opt<T: type extends ${constraint}>(a: T, ...more: [].<T>): T { return a; } `;
  for (const [constraint, declared, argument] of [
    ['string', 'n: uint8', 'n'], ['uint8', 'n: uint16', 'n'], ['uint8', '', '300'], ['uint8', '', "'a'"], ['string', 'n: string | null', 'n'],
    ["'a' | 'b'", '', "'c'"], ['{ name: string }', 'o: { id: uint8 }', 'o'], ['{ id: uint8 }', '', '{ id: 300 }'], ['[].<uint8>', '', '[1, 300]'],
  ]) {
    expectStaticTypeError(`{ ${Opt(constraint)} function f(${declared}): any { return new Opt(${argument}); } }`);
    expectStaticTypeError(`{ ${opt(constraint)} function f(${declared}): any { return opt(${argument}); } }`);
  }
  expect(evaluated(`${Opt('uint8')} const o = new Opt(1, 2); o.a = 2; [o.a, o.b].join();`)).toBe('2,2');
  expectStaticTypeError(`{ ${Opt('uint8')} const o = new Opt(1, 2); o.a = 3; }`);
  // Within another type the parameter stands for what is found.
  const Next = 'class Next<T: type extends uint8> { a: T; b: T | null; constructor(a: T, b: T | null = null) { this.a = a; this.b = b; } } ';
  expect(evaluated(`${Next} const o = new Next(1); String(o.a);`)).toBe('1');
  expectStaticTypeError(`{ ${Next} new Next(1, 2); }`);
  expect(evaluated(`${Opt('uint8 | uint16')} const o = new Opt(1, 300); [o.a, o.b].join();`)).toBe('1,300');
  expect(evaluated(`${Opt('uint8')} function f(n: uint8): string { const o = new Opt(n, 5); o.a = 7; return [o.a, o.b].join(); } f(1);`)).toBe('7,5');
  expect(evaluated(`${Opt('{ id: uint8 }')} const o = new Opt({ id: 1 }); String(Reflect.typeOf(o)) + o.a.id;`)).toBe('Opt.<{ id: uint.<8> }>1');
  expect(evaluated(`${Opt('[].<uint8>')} String(new Opt([1, 2]).a.length);`)).toBe('2');
});

test('and so do those that only the values give', () => {
  const Opt = 'class Opt<T: type extends string> { a: T; constructor(a: T) { this.a = a; } } ';
  expect(evaluated(`${Opt} function f(v: any): any { return new Opt(v).a; } f('a');`)).toBe('a');
  expectThrown(`{ ${Opt} function f(v: any): any { return new Opt(v).a; } f(5); }`);
  // One that computes with another parameter.
  const Entry = 'class Entry<T: type, U: type extends T> { a: T; b: U; constructor(a: T, b: U) { this.a = a; this.b = b; } } ';
  expect(evaluated(`${Entry} function f(a: string | uint8, b: string): any { return new Entry(a, b).b; } f(1, 'x');`)).toBe('x');
  expectStaticTypeError(`{ ${Entry} function f(a: uint8, b: string): any { return new Entry(a, b); } }`);
  expectThrown(`{ ${Entry} function f(a: any, b: string): any { return new Entry(a, b); } f(1, 'x'); }`);
});

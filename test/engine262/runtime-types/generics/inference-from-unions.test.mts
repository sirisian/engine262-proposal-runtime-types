import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

/**
 * #sec-computed-constraints: where a formal is a union, what it shares with the
 * argument says nothing of a type parameter, and each other alternative of the
 * argument is matched with one alternative of the formal.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;
/** What a call binds T to, by the checker (its result) and as the call runs (T itself). */
const binds = (formal: string, argument: string, expected: string) => {
  const f = `function f<T: type>(x: ${formal}): [].<T> { return T === (type ${expected}) ? [] : [][-1]; }`;
  expect(evaluated(`${f} function h(x: ${argument}): any { const r: [].<${expected}> = f(x); return r.length; } '0';`), `${formal} from ${argument}`).toBe('0');
  expect(rule(`${f} function h(x: ${argument}): any { const r: boolean = f(x); }`), `${formal} from ${argument}`).toBe('rt-assignability');
};

test('an alternative that both have is no part of what is inferred', () => {
  binds('T | null', 'string | null', 'string');
  binds('T | null', 'string', 'string');
  binds('T | null | undefined', 'string | null', 'string');
  binds('T | null', 'uint8 | string | null', 'uint8 | string');
  binds('T | string', 'uint8 | string', 'uint8');
  binds('[].<T> | null', '[].<string> | null', 'string');
  binds('[].<T | null>', '[].<string | null>', 'string');
  binds('Map.<string, T | null>', 'Map.<string, uint8 | null>', 'uint8');
});

test('each other alternative binds through one of the formal', () => {
  binds('T | [].<T>', '[].<uint8>', 'uint8');
  binds('T | [].<T>', 'uint8 | [].<uint8>', 'uint8');
  binds('[].<T | [].<T>>', '[].<uint8 | [].<uint8>>', 'uint8');
  binds('T | (() => T)', 'uint8 | (() => uint8)', 'uint8');
  binds('Promise.<T> | T', 'Promise.<uint8> | uint8', 'uint8');
  binds('Iterable.<T> | null', '[].<uint8> | Set.<uint8> | null', 'uint8');
});

test('the result of a call can be used where the argument may be missing', () => {
  const need = 'function need<T: type>(x: T | null | undefined): T { if (x == null) throw new Error("missing"); return x; } ';
  expect(evaluated(`${need} const m = new Map.<string, string>([['a', 'abc']]); String(need(m.get('a')).length);`)).toBe('3');
  expect(evaluated(`${need} class C { n: uint8 = 1; } function f(c: C | null): uint8 { return need(c).n; } String(f(new C()));`)).toBe('1');
  expect(evaluated(`${need} function f<U: type>(x: U | null): U { return need(x); } String(f.<uint8>(4));`)).toBe('4');
  expect(evaluated('function map<T: type, U: type>(x: T | null, f: (x: T) => U): U | null { return x === null ? null : f(x); } function g(s: string | null): any { return map(s, (v) => v.length); } String([g("abc"), g(null)]);')).toBe('3,');
  // A null in the place of the value says nothing where another argument does.
  expect(evaluated('function or<T: type>(x: T | null, xs: [].<T>): [].<T> { return x === null ? xs : [x]; } const xs: [].<uint8> = [1]; const r: [].<uint8> = or(null, xs); String(r);')).toBe('1');
  expect(evaluated('function f<T: type>(x: T | null): string { return String(T); } f(null);')).toBe('null');
});

test('a result that is one of two shapes tells both of its types', () => {
  const Result = 'type Result<T: type, E: type> = { ok: true, value: T } | { ok: false, error: E }; ';
  const f = 'function get<T: type, E: type>(r: Result.<T, E>): T { if (r.ok) return r.value; throw r.error; } ';
  expect(evaluated(`${Result} ${f} function h(r: Result.<string, uint8>): any { return get(r).length; } String(h({ ok: true, value: 'abc' }));`)).toBe('3');
  expect(rule(`${Result} ${f} function h(r: Result.<string, uint8>): any { const n: boolean = get(r); }`)).toBe('rt-assignability');
  const both = 'function both<T: type, E: type>(r: Result.<T, E>): string { return `${String(T)} ${String(E)}`; } ';
  expect(evaluated(`${Result} ${both} function h(r: Result.<string, uint8>): any { return both(r); } h({ ok: true, value: 'abc' });`)).toBe('string uint.<8>');
  const classes = 'class Ok<T: type> { value: T; constructor(value: T) { this.value = value; } } class Err<E: type> { error: E; constructor(error: E) { this.error = error; } } ';
  expect(evaluated(`${classes} function both<T: type, E: type>(r: Ok.<T> | Err.<E>): string { return \`\${String(T)} \${String(E)}\`; } function h(r: Ok.<string> | Err.<uint8>): any { return both(r); } h(new Err.<uint8>(1));`)).toBe('string uint.<8>');
});

test('what a call is wanted at binds no more than its arguments allow', () => {
  const pick = 'function pick<T: type>(a: T, b: T): T | null { return a; } ';
  expect(evaluated(`${pick} function h(a: string | null, b: string): any { const x: string | null = pick(a, b); return x; } h('a', 'b');`)).toBe('a');
  const first = 'function first<T: type>(xs: [].<T>): T { return xs[0]; } ';
  expect(evaluated(`${first} function h(xs: [].<string>): any { const x: string | null = first(xs); return x; } h(['a']);`)).toBe('a');
  // An array that is written there takes it.
  expect(evaluated(`${first} const x: uint8 | null = first([1, 2]); String(Reflect.typeOf(x));`)).toBe('uint.<8>');
  expect(evaluated('function wrap<T: type>(o: { v: T }): Map.<string, T> { return new Map([["v", o.v]]); } const m: Map.<string, uint8> = wrap({ v: 1 }); String(m.get("v"));')).toBe('1');
  expectStaticTypeError(`${first} const x: uint8 | null = first(['a']);`);
});

test('an argument is checked where a parameter of its type stays open', () => {
  expect(rule('function f<T: type>(x: [].<T>): any { return 1; } f(5);')).toBe('rt-assignability');
  expect(rule('type Result<T: type, E: type> = { ok: true, value: T } | { ok: false, error: E }; function f<T: type, E: type>(r: Result.<T, E>): any { return 1; } f({ ok: false });')).toBe('rt-assignability');
  expect(evaluated('type Result<T: type, E: type> = { ok: true, value: T } | { ok: false, error: E }; function f<T: type, E: type>(r: Result.<T, E>): any { return String(E); } f({ ok: false, error: "a" });')).toBe('string');
  expect(evaluated('function f<T: type>(x: [].<T>): any { return x.length; } String(f([]));')).toBe('0');
});

import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/** #sec-match-patterns: MatchNamePattern and computed type calls. */
const NS = 'const Ns = { Some: { [Symbol.customMatcher](v) { return [v]; } } }; ';
const X = 'let x: any = 5; ';

test('a bare identifier head works', () => {
  expect(evaluated('const Some = { [Symbol.customMatcher](v) { return [v]; } }; '
    + `${X}let r = match (x) { when Some(let n): n; default: 0; }; String(r);`)).toBe('5');
});

test('qualified and specialized heads accept pattern arguments', () => {
  expect(evaluated(`${NS}${X}String(match (x) { when Ns.Some(let n): n; default: 0; });`)).toBe('5');
  expect(evaluated(`${NS}${X}String(x is Ns.Some(_));`)).toBe('true');
  expect(evaluated(NS + X + 'String(x is Ns.Some(${5}));')).toBe('true');
  const some = 'class Some<T: type> { static [Symbol.customMatcher](v) { return [T(v)]; } } ';
  expect(evaluated(`${some}${X}String(match (x) { when Some.<uint8>(let n): n; default: 0; });`)).toBe('5');
  expect(evaluated('let calls = 0; const Ns = { get Some() { ++calls; return { n: 4, [Symbol.customMatcher]() { return [this.n]; } }; } }; '
    + `${X}const result = match (x) { when Ns.Some(let n): n; default: 0; }; String(result) + ":" + calls;`)).toBe('4:1');
});

test('qualified and specialized matchers validate known contracts before invocation', () => {
  expectStaticTypeError('let a: { value: uint8 } = { value: 3 }; '
    + `${X}match (x) { when a.value(let n): n; default: 0; };`);
  expectStaticTypeError('{ class Some<T: type> { static [Symbol.customMatcher](v: T): [T] { return [v]; } } '
    + 'function unused() { return match ("abc") { when Some.<uint8>(let n): n; default: 0; }; } }');
  expect(evaluated('class Some<T: type> { static [Symbol.customMatcher](v) { return [T(v)]; } } const Ns = { Some }; '
    + `${X}String(match (x) { when Ns.Some.<uint8>(let n): n; default: 0; });`)).toBe('5');
});

test('a type query in `is` position keeps its reading', () => {
  expect(evaluated('const s = "hi"; String("world" is Reflect.typeOf(s));')).toBe('true');
  expect(evaluated('const s = "hi"; String(42 is Reflect.typeOf(s));')).toBe('false');
  expect(evaluated('const x = (5 := uint8); String((6 := uint8) is Reflect.typeOf(x));')).toBe('true');
});

test('type-query patterns do not make mutable builder inputs compile-time evaluable', () => {
  expectThrownKind('let s = "hi"; String("world" is Reflect.typeOf(s));', 'TypeError');
  expectThrownKind('let x = (5 := uint8); String((6 := uint8) is Reflect.typeOf(x));', 'TypeError');
});

test('the plain name pattern takes both forms, as it always did', () => {
  expect(evaluated('const Ns = { K: class { } }; let x: any = new Ns.K(); '
    + 'let r = match (x) { when Ns.K: 1; default: 2; }; String(r);')).toBe('1');
  expect(evaluated('class Box<T: type> { v: T | null = null; } let x: any = new Box.<uint8>(); '
    + 'let r = match (x) { when Box.<uint8>: 1; default: 2; }; String(r);')).toBe('1');
});

test('the extractor head rule is unaffected', () => {
  // A head the checker can see that carries no matcher is still refused before
  // the source runs.
  expectStaticTypeError(`let Foo: uint8 = 5; ${X}let r = match (x) { when Foo(let a): 1; default: 2; };`);
  // And a matcher-bearing head still matches.
  expect(evaluated('const Some = { [Symbol.customMatcher](v) { return v > 0 ? [v] : null; } }; '
    + 'let x: any = 5; let r = match (x) { when Some(let n): n; default: 0; }; String(r);')).toBe('5');
  expectThrownKind('const Some = { [Symbol.customMatcher](v) { return [v]; } }; '
    + `${X}let r = match (x) { when Some(let a, let b): 1; default: 2; };`, 'TypeError');
});

test('ordinary calls are unaffected', () => {
  expect(evaluated('function f(a) { return a; } String(f(3));')).toBe('3');
  expect(evaluated('const o = { f(a) { return a; } }; String(o.f(4));')).toBe('4');
  expect(evaluated('function f<T: type>(a: T): T { return a; } String(f.<uint8>(5));')).toBe('5');
});

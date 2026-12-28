import { expect, test } from 'vitest';
import { evaluated, expectEarlyError, observeScript } from '../harness.mts';

// #sec-matchtypepattern
test('a closed pattern follows subtyping while slots require a direct application', () => {
  const classes = 'class Box<T: type> {} class Derived extends Box.<string> {} ';
  expect(evaluated(classes + 'match (type Derived) { when extends Box.<const E>: "wrong"; '
    + 'when extends Box.<string>: "yes"; default: "no"; }')).toBe('yes');
  expect(evaluated(classes + 'match (type Box.<string>) { when extends Box.<const E>: String(E); default: "no"; }')).toBe('string');
  expect(evaluated('match (type [5].<uint8>) { when extends [].<const E>: "wrong"; when extends [].<uint8>: "wrong"; '
    + 'when extends [5].<const E>: String(E === type uint8); default: "no"; }')).toBe('true');
});

test('bindings are local to the successful alternative and available in its guard', () => {
  expect(evaluated('const E = "outer"; const s = match (type Set.<string>) { when extends Set.<const E>: String(E); '
    + 'default: "no"; }; s + "/" + E;')).toBe('string/outer');
  expect(evaluated('match (type Map.<string, uint8>) { when extends Map.<const T, boolean> or extends Map.<string, const T> '
    + 'if (T === type uint8): "yes"; default: "no"; }')).toBe('yes');
  expect(evaluated('function f(x: any) { if (x is extends Set.<const E>) return String(E); return "no"; } '
    + 'f(type Set.<string>) + "/" + f(new Set());')).toBe('string/no');
  expect(evaluated('match (type Set.<string>) { when extends Set.<const E: type extends boolean>: "bad"; default: "no"; }')).toBe('no');
  expect(evaluated('match (type Set.<"foo">) { when extends Set.<const E: type extends string>: String(E === type "foo"); default: "no"; }')).toBe('true');
});

test('type, value, extent and metadata captures retain their distinct domains', () => {
  expect(evaluated('match (type [5].<uint8>) { when extends [const N].<const E>: '
    + 'String(N) + "/" + String(E === type uint8); default: "no"; }')).toBe('5/true');
  expect(evaluated('match (type uint8) { when extends uint.<const N>: String(N); default: "no"; }')).toBe('8');
  expect(evaluated('class Pair<T: type, N: uint32> {} match (type Pair.<string, 5>) { '
    + 'when extends Pair.<const A, const B>: String(A) + "/" + String(B); default: "no"; }')).toBe('string/5');
  expect(evaluated('type D = { m: int32 }; meta D { default = { m: 0 }; subtype(a: D, b: D): boolean { return a.m === b.m; } } '
    + 'match (type float64.<{ m: 5 }>) { when extends float64.<const X: D>: String(X.m); default: "no"; }')).toBe('5');
});

test('capture names obey pattern binding rules and specialization domains', () => {
  const subject = 'match (type Map.<string, uint8>) { when extends ';
  expectEarlyError(subject + 'Map.<const E, const E>: 1; default: 0; }', 'SyntaxError');
  expectEarlyError(subject + 'Set.<const E> or extends Map.<string, const V>: 1; default: 0; }', 'SyntaxError');
  expect(observeScript(subject + 'Map.<const K, const V>: K = type uint8; default: 0; }'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_IMMUTABLE_PATTERN_BINDING' } });
  expect(observeScript(subject + 'Map.<const E: string, const V>: 1; default: 0; }'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_SPECIALIZATION_CONTRACT' } });
});

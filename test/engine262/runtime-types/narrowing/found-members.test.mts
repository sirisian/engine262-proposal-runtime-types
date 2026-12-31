import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

// What a test finds of the members of an object, or of the elements of a tuple,
// is known of its value and changes nothing of its type (#sec-narrowing-flow):
// the object is still of the type it is declared with, a store to a member takes
// the type the member is declared with, and an effect that may write the member
// takes the proof of what was found, or ends it where the write is seen.

const both = "type D = { k: 'a', v: uint8 } | { k: 'b', v: uint8 }; function g(x: D): uint8 { return x.v; } ";
const one = 'type D = { a: 1 | 2, b: uint8 }; function g(x: D): uint8 { return x.b; } ';

// -- the object is still of its declared type --------------------------------------
test.each([
  ['an alternative of a union, as an argument', `${both}function f(x: D): uint8 { if (x is { v: 3 }) { return g(x); } return 0; } String(f({ k: 'a', v: 3 }));`, '3'],
  ['a union, after the test', `${both}function f(x: D): uint8 { let n: uint8 = 0; if (x is { v: 3 }) { n = 1; } return n + g(x); } String(f({ k: 'a', v: 3 }));`, '4'],
  ['a union, as a result', `${both}function f(x: D): D { if (x is { k: 'a', v: 3 }) { return x; } return x; } f({ k: 'a', v: 3 }).k;`, 'a'],
  ['a union, in the arm of a match', `${both}function f(x: D): D { return match (x) { when { v: 3 }: x; when _: x; }; } f({ k: 'b', v: 3 }).k;`, 'b'],
  ['a type or null', `${one}function f(x: D | null): uint8 { if (x is { a: 1 }) { return g(x); } return 0; } String(f({ a: 1, b: 7 }));`, '7'],
  ['one object type, as an argument', `${one}function f(x: D): uint8 { if (x is { a: 1 }) { return g(x); } return 0; } String(f({ a: 1, b: 7 }));`, '7'],
  ['one object type, after the test', `${one}function f(x: D): uint8 { if (x is { a: 1 }) { } const y: D = x; return g(y); } String(f({ a: 1, b: 7 }));`, '7'],
  ['an object that is a member', 'type P = { a: 1 | 2 }; function g(p: P) { return p.a; } function f(x: { p: P }) { if (x is { p: { a: 1 } }) { return g(x.p); } return 0; } String(f({ p: { a: 1 } }));', '1'],
  ['a list of it', `${both}function f(x: D) { if (x is { v: 3 }) { const list = [x]; const all: [].<D> = list; return all.length; } return 0; } String(f({ k: 'a', v: 3 }));`, '1'],
  ['an object that holds it', `${both}function f(x: D) { if (x is { v: 3 }) { const o = { p: x }; const q: { p: D } = o; return q.p.v; } return 0; } String(f({ k: 'a', v: 3 }));`, '3'],
  ['the argument that a type parameter is inferred from', "type D = { a: 1 | 2 }; const d: D = { a: 1 }; function id<T: type>(v: T): T { d.a = 2; return v; } function f(x: D) { if (x is { a: 1 }) { const y = id(x); if (y.a === 2) { return 'written'; } } return 'same'; } f(d);", 'written'],
  ['a member that may be null', "type P = { a: 1 | 2 }; function g(p: P) { p.a = 2; } function f(x: { p: P | null }) { if (x is { p: { a: 1 } }) { g(x.p); if (x.p !== null && x.p.a === 2) { return 'written'; } } return 'same'; } f({ p: { a: 1 } });", 'written'],
  ['a member of one of several types', "type P = { a: 1 | 2 } | { b: string }; function g(p: P) { return p is { a: 1 }; } function f(x: { p: P }) { if (x is { p: { a: 1 } }) { return g(x.p); } return 'none'; } String(f({ p: { a: 1 } }));", 'true'],
])('an object that a test narrowed is of the type it is declared with: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test.each([
  ['a type its declared member is not of', 'function g(x: { a: 1 | 2 | 3, b: uint8 }) {} function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { g(x); } }'],
  ['an alternative the test ruled out', "function g(x: { k: 'b', v: uint8 }) {} function f(x: { k: 'a', v: uint8 } | { k: 'b', v: uint8 }) { if (x is { k: 'a', v: 3 }) { g(x); } }"],
  ['what the test found the member not to be', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { const y: 2 = x.a; } }'],
])('and of no other: %s', (_, source) => expectStaticTypeError(source));

// -- a store takes the declared type of the member -----------------------------------
test.each([
  ['in the branch', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { x.a = 2; } return x.a; } String(f({ a: 1, b: 7 }));', '2'],
  ['after the test', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { } x.a = 2; return x.a; } String(f({ a: 1, b: 7 }));', '2'],
  ['of each alternative', "function f(x: { k: 'a', v: uint8 } | { k: 'b', v: uint8 }) { if (x is { v: 3 }) { x.v = 5; } return x.v; } String(f({ k: 'b', v: 3 }));", '5'],
  ['of the alternative left', "function f(x: { k: 'a', v: uint8 } | { k: 'b', v: string }) { if (x is { k: 'a', v: 3 }) { x.v = 5; } return x.v; } String(f({ k: 'a', v: 3 }));", '5'],
  ['of a member of a member', 'function f(x: { p: { a: 1 | 2 } }) { if (x is { p: { a: 1 } }) { x.p.a = 2; } return x.p.a; } String(f({ p: { a: 1 } }));', '2'],
  ['of a member that may be null', 'function f(x: { p: { a: 1 | 2 } | null }) { if (x is { p: { a: 1 } }) { const p = x.p; x.p.a = 2; return p.a; } return 0; } String(f({ p: { a: 1 } }));', '2'],
  ['in place of a member that may be null', 'function f(x: { p: { a: 1 | 2 } | null }) { if (x is { p: { a: 1 } }) { x.p = null; return x.p; } return 0; } String(f({ p: { a: 1 } }));', 'null'],
  ['through a binding that takes the object', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { const y = x; y.a = 2; return y.a; } return 0; } String(f({ a: 1, b: 7 }));', '2'],
])('a store takes the type the member is declared with: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test.each([
  ['a value of neither', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { x.a = 3; } }'],
  ['a value that only the alternative ruled out takes', "function f(x: { k: 'a', v: uint8 } | { k: 'b', v: string }) { if (x is { k: 'a', v: 3 }) { x.v = 'b'; } }"],
])('and no other: %s', (_, source) => expectStaticTypeError(source));

// -- an effect ends what was found ---------------------------------------------------
test.each([
  ['a store to the member', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { x.a = 2; if (x.a === 2) { return 1; } } return 0; } String(f({ a: 1, b: 7 }));', '1'],
  ['a store through another name', 'function f(x: { a: 1 | 2, b: uint8 }, o: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { o.a = 2; if (x.a === 2) { return 1; } } return 0; } const d: { a: 1 | 2, b: uint8 } = { a: 1, b: 7 }; String(f(d, d));', '1'],
  ['a call', 'const d: { a: 1 | 2, b: uint8 } = { a: 1, b: 7 }; function g() { d.a = 2; } function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { g(); if (x.a === 2) { return 1; } } return 0; } String(f(d));', '1'],
  ['a call, for each alternative', "function g(o: { v: uint8 }) { o.v = 5; } function f(x: { k: 'a', v: uint8 } | { k: 'b', v: uint8 }) { if (x is { v: 3 }) { g(x); if (x.v === 5) { return 1; } } return 0; } String(f({ k: 'a', v: 3 }));", '1'],
  ['a call, for a binding that takes the object', 'const d: { a: 1 | 2, b: uint8 } = { a: 1, b: 7 }; function g() { d.a = 2; } function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { const y = x; g(); if (y.a === 2) { return 1; } } return 0; } String(f(d));', '1'],
  ['a call in an earlier round of a loop', 'const d: { a: 1 | 2, b: uint8 } = { a: 1, b: 7 }; function g() { d.a = 2; } function f(x: { a: 1 | 2, b: uint8 }) { let n = 0; if (x is { a: 1 }) { for (let i = 0; i < 2; i += 1) { if (x.a === 2) { n += 1; } g(); } } return n; } String(f(d));', '1'],
  ['a store in an earlier round of a loop', "function f(x: { k: 'a', v: uint8 } | { k: 'b', v: uint8 }, o: { v: uint8 }) { let n = 0; if (x is { v: 3 }) { for (let i = 0; i < 2; i += 1) { if (x.v === 5) { n += 1; } o.v = 5; } } return n; } const d: { k: 'a', v: uint8 } = { k: 'a', v: 3 }; String(f(d, d));", '1'],
  ['a call in a block that throws', "function g(o: { a: 1 | 2 }) { o.a = 2; throw new Error('g'); } function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { try { g(x); } catch { if (x.a === 2) { return 1; } } } return 0; } String(f({ a: 1, b: 7 }));", '1'],
  ['what runs before a function that reads it', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { const later = () => (x.a === 2 ? 1 : 0); x.a = 2; return later(); } return 0; } String(f({ a: 1, b: 7 }));', '1'],
])('an effect that may write a member ends what was found of it: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test.each([
  ['with no effect between', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { if (x.a === 2) { } } }'],
  ['with no effect between, for each alternative', "function f(x: { k: 'a', v: uint8 } | { k: 'b', v: uint8 }) { if (x is { v: 3 }) { if (x.v === 5) { } } }"],
  ['the alternative that the test left', "function g() {} function f(x: { k: 'a', v: uint8 } | { k: 'b', v: uint8 }) { if (x is { k: 'a' }) { g(); if (x.k === 'b') { } } }"],
  ['a loop that writes no member', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { for (let i = 0; i < 2; i += 1) { if (x.a === 2) { } } } }'],
])('and nothing else does: %s', (_, source) => expectStaticTypeError(source));

// Code that isn't seen to store to the member leaves its type, which the check at
// each use then stands behind.
test.each([
  ['a call', 'function g() {} function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { g(); const y: 1 = x.a; return y; } return 0; } String(f({ a: 1, b: 7 }));', '1'],
  ['a store to another object', 'function f(x: { a: 1 | 2, b: uint8 }, o: { a: 1 | 2 }) { if (x is { a: 1 }) { o.a = 2; const y: 1 = x.a; return y; } return 0; } String(f({ a: 1, b: 7 }, { a: 1 }));', '1'],
])('a member read after it keeps the type that was found: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test('and a store that is hidden behind another name is stopped where the member is used', () => {
  expectThrownKind('const d: { a: 1 | 2, b: uint8 } = { a: 1, b: 7 }; function f(x: { a: 1 | 2, b: uint8 }, o: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { o.a = 2; const y: 1 = x.a; } } f(d, d);', 'TypeError');
});

test.each([
  ['a store to the member', 'function f(x: { a: 1 | 2, b: uint8 }) { if (x is { a: 1 }) { x.a = 2; const y: 1 = x.a; } }'],
  ['a call that is seen to store to it', 'const d: { a: 1 | 2, b: uint8 } = { a: 1, b: 7 }; function g() { d.a = 2; } function f() { if (d is { a: 1 }) { g(); const y: 1 = d.a; } }'],
])('a member read after it is of its declared type: %s', (_, source) => expectStaticTypeError(source));

// -- the elements of a tuple ----------------------------------------------------------
test.each([
  ['as an argument', "type D = [1 | 2, 'p' | 'q']; function g(x: D) { return x[1]; } function f(x: D) { if (x is [1, 'p']) { return g(x); } return 'none'; } f([1, 'p']);", 'p'],
  ['as an argument, where it is a value', 'type D = [uint8, uint8]; function g(x: D) { return x[1]; } function f(x: D) { if (x is [1, 2]) { return g(x); } return 0; } String(f([1, 2]));', '2'],
  ['of a type or null, as a result', 'type D = [uint8, uint8] | null; function f(x: D): D { if (x is [1, 2]) { return x; } return null; } String(f([1, 2]));', '1,2'],
  ['that is a member', 'type D = { t: [uint8, uint8] }; function g(x: D) { return x.t[1]; } function f(x: D) { if (x is { t: [1, 2] }) { return g(x); } return 0; } String(f({ t: [1, 2] }));', '2'],
  ['stored to', 'type D = [uint8, uint8]; function f(x: D) { if (x is [1, 2]) { x[0] = 7; return x[0]; } return 0; } String(f([1, 2]));', '7'],
  ['stored to at a member', 'type D = { t: [uint8, uint8] }; function f(x: D) { if (x is { t: [1, 2] }) { x.t[0] = 7; } return x.t[0]; } String(f({ t: [1, 2] }));', '7'],
  ['stored to with null', 'function f(x: [string | null, uint8]) { if (x is [string, uint8]) { x[0] = null; } return x[0]; } String(f([\'a\', 2]));', 'null'],
  ['that a type parameter is inferred from', "function id<T: type>(v: T): T { return v; } function f(x: [string | null, uint8]) { if (x is [string, uint8]) { const y = id(x); y[0] = null; return y; } return x; } String(f(['a', 2])[0]);", 'null'],
  ['that is an element, stored to', 'function f(x: [[1 | 2, uint8], uint8]) { if (x is [[1, 2], 3]) { x[0][0] = 2; return x[0][0]; } return 0; } String(f([[1, 2], 3]));', '2'],
  ['that is an element, as an argument', 'function g(t: [1 | 2, uint8]) { return t[1]; } function f(x: [[1 | 2, uint8], uint8]) { if (x is [[1, 2], 3]) { return g(x[0]); } return 0; } String(f([[1, 2], 3]));', '2'],
  ['with an element that may be null', 'function f(x: [{ a: 1 | 2 } | null, uint8]) { if (x is [{ a: 1 }, 3]) { const p = x[0]; x[0].a = 2; return p.a; } return 0; } String(f([{ a: 1 }, 3]));', '2'],
  // One that holds an object is no value, and is written under each of its names.
  ['after a store through another name', "type D = [1 | 2, { p: uint8 }]; function f(x: D, o: D) { if (x is [1, { p: 3 }]) { o[0] = 2; if (x[0] === 2) { return 'written'; } } return 'same'; } const d: D = [1, { p: 3 }]; f(d, d);", 'written'],
  ['after a call', "type D = [1 | 2, { p: uint8 }]; const d: D = [1, { p: 3 }]; function g() { d[0] = 2; } function f(x: D) { if (x is [1, { p: 3 }]) { g(); if (x[0] === 2) { return 'written'; } } return 'same'; } f(d);", 'written'],
])('a tuple that a test narrowed is of the type it is declared with: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test.each([
  ['an element it found', "function f(x: [1 | 2, 'p' | 'q']) { if (x is [1, 'p']) { if (x[0] === 2) { } } }"],
  ['a value of no element', "function f(x: [1 | 2, 'p' | 'q']) { if (x is [1, 'p']) { x[0] = 3; } }"],
  // A tuple of value types keeps the layout it is declared with, whatever it holds.
  ['another layout', 'function f(x: [uint8 | null, uint8]) { if (x is [uint8, uint8]) { const y: [uint8, uint8] = x; } }'],
])('and what the test found stands: %s', (_, source) => expectStaticTypeError(source));

// -- alternatives that a pattern tells apart -------------------------------------------
const kinds = [
  ['object types', "type A = { k: 'a', v: uint8 }; type B = { k: 'b', w: string }; const a: A = { k: 'a', v: 3 }; "],
  ['interfaces', "interface A { k: 'a'; v: uint8; } interface B { k: 'b'; w: string; } const a: A = { k: 'a', v: 3 }; "],
  ['classes', "class A { k: 'a' = 'a'; v: uint8 = 3; } class B { k: 'b' = 'b'; w: string = ''; } const a = new A(); "],
  ['refinements', "type A0 = { k: 'a', v: uint8 }; type A = A0 where this.v < 9; type B = { k: 'b', w: string }; const a: A = { k: 'a', v: 3 }; "],
  ['refinements of interfaces', "interface A0 { k: 'a'; v: uint8; } type A = A0 where this.v < 9; interface B { k: 'b'; w: string; } const a: A = { k: 'a', v: 3 }; "],
] as const;
test.each(kinds)('a pattern leaves the alternatives whose members can be what it asks: %s', (_, declared) => {
  const f = (body: string, last = '') => `${declared}function g() {} function f(x: A | B, y: A) { ${body} return 0; } ${last || 'String(f(a, a));'}`;
  expect(evaluated(f("if (x is { k: 'a' }) { return x.v; }"))).toBe('3');
  expect(evaluated(f("if (x is { k: 'a', v: 3 }) { return x.v; }"))).toBe('3');
  // An effect can write the member that was found, and does not make the value of another alternative.
  expect(evaluated(f("if (x is { k: 'a' }) { g(); return x.v; }"))).toBe('3');
  expect(evaluated(f("if (x is { k: 'a', v: 3 }) { y.v = 5; return x.v; }"))).toBe('5');
  expect(evaluated(`${declared}function f(x: A | B, y: A) where x is { k: 'a', v: 3 } where (y.v = 5, true) where x.v > 3 { return y.v; } String(f(a, a));`)).toBe('5');
  expectStaticTypeError(f("if (x is { k: 'b' }) { const z: A = x; }"));
  expectStaticTypeError(f("if (x is { k: 'a' }) { g(); const z: B = x; }"));
});

// -- a member tested again -------------------------------------------------------------
test.each([
  ['an object type', 'type P = { a: 1 | 2, b: uint8 }; type D = { p: P }; const d: D = { p: { a: 1, b: 7 } }; '],
  ['an interface', 'interface P { a: 1 | 2; b: uint8; } interface D { p: P; } const d: D = { p: { a: 1, b: 7 } }; '],
  ['a class', 'type P = { a: 1 | 2, b: uint8 }; class D { p: P = { a: 1, b: 7 }; } const d = new D(); '],
  ['a type or null', 'type P = { a: 1 | 2, b: uint8 }; interface D { p: P | null; } const d: D = { p: { a: 1, b: 7 } }; '],
])('a test of a member that an earlier test found leaves it of its declared type: %s', (_, declared) => {
  expect(evaluated(`${declared}function g(p: P) { p.a = 2; } function f(x: D) { if (x is { p: { a: 1 } }) { if (x.p is { a: 1 }) { const p = x.p; g(x.p); return p.a; } } return 0; } String(f(d));`)).toBe('2');
  expect(evaluated(`${declared}function g(p: P) { return p.b; } function f(x: D) { if (x is { p: { a: 1 } }) { if (x.p is { b: 5 }) { return 5; } return g(x.p); } return 0; } String(f(d));`)).toBe('7');
});

test('a test that contradicts what an earlier one found leaves the alternatives it can be of', () => {
  // Neither inner test can succeed; what it guards reads no member of null.
  expect(ok('type O = { a: uint8, b: uint8 }; function f(y: O | null) { if (y === null || y is { a: 3 }) { if (y is { a: 5 }) { return y.b; } } return 0; }')).toBe(true);
  expect(evaluated("type P = { a: 1 | 2, b: 'p' | 'q' }; function f(x: { p: P | null, n: uint8 }) { if (x is { p: { b: 'p' } }) { if (x is { p: null } || x.n === 3) { const p = x.p; x.p.b = 'q'; return p.b; } } return 'none'; } f({ p: { a: 1, b: 'p' }, n: 3 });")).toBe('q');
  expectStaticTypeError('type O = { a: uint8, b: uint8 }; function f(y: O | null) { if (y === null || y is { a: 3 }) { if (y !== undefined) { return y.b; } } return 0; }');
});

// -- optional members ----------------------------------------------------------------
test.each([
  ['of an alternative that the tested type is a part of', "function f(x: { v?: uint8, k: 'b' } | { v?: uint8, k: 'a' | 'b' }) { if (x is { k: 'b' }) { return x.v; } return 0; } String(f({ k: 'b', v: 3 }));", '3'],
  ['after a join', "function f(x: { v?: uint8, k: 'a' | 'b' }) { if (x is { k: 'b' } || x.v !== undefined) { if (x is { k: 'b' }) { return x.v; } } return 0; } String(f({ k: 'b', v: 3 }));", '3'],
  ['in a clause after a join', "function f(x: { v?: uint8, k: 'a' | 'b' }) where (x is { k: 'b' }) || (x.v !== undefined) where (x is { v: 3 }) || (x is { k: 'b' }) where x.v == null {} String(f({ k: 'b' }));", 'undefined'],
])('a test says nothing of an optional member it does not name: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test('an optional member keeps the type it is declared with', () => {
  expectStaticTypeError("function f(x: { v?: uint8, k: 'b' } | { v?: uint8, k: 'a' | 'b' }) { if (x is { k: 'b' }) { const y: string = x.v; } }");
});

// -- independent tests ---------------------------------------------------------------
const letters = Array.from({ length: 16 }, (_, index) => `m${index}`);
const wide = `{ ${letters.map((name) => `${name}: 'p' | 'q'`).join(', ')} }`;
test.each([
  ['one after another', `function f(x: ${wide}) { let n = 0; ${letters.map((name) => `if (x is { ${name}: 'p' }) { n += 1; }`).join(' ')} return n; }`],
  ['one within another', `function f(x: ${wide}) { ${letters.slice(0, 8).map((name, index) => `if (x is { ${name}: 'p' } || x is { ${letters[index + 8]}: 'p' }) {`).join(' ')} return 1; ${'}'.repeat(8)} return 2; }`],
  ['as clauses', `function f(x: ${wide}) ${letters.slice(0, 8).map((name, index) => `where (x is { ${name}: 'p' } || x is { ${letters[index + 8]}: 'p' })`).join(' ')} {}`],
])('independent tests of one object are read in a time that grows with their number: %s', (_, source) => expect(ok(source)).toBe(true));

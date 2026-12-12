// Named type arguments bind by NAME at every application site - class types in type
// position, `new`, heritage, explicit calls, methods, statics, generators,
// async functions, expression-position aliases, and library generics - not only
// for a generic alias in type position. Before this a correct name was silently
// mis-positioned (the argument landed in position 0), which is the exact
// failure the unknown-name rule exists to prevent.
import { test, expect } from 'vitest';
import { evaluated, evaluatedSequence, expectThrown, expectStaticTypeError, expectEarlyError } from '../harness.mts';

// A field over a parameter takes its value through the constructor: a plain
// literal is not a value of an opaque parameter (generic-body-checking).
const GRID = 'value class Grid<T: type extends value = float64, Cols: type extends value = uint8> { t: T; c: Cols; constructor(t: T, c: Cols) { this.t = t; this.c = c; } }';
const BUFFER = "class Buffer<T: type = uint8, Size: uint32 = 256, Name: string = 'buf'> { size(): uint32 { return Size; } label(): string { return Name; } }";

// A.B - classes.
test('a named argument reaches its class parameter in TYPE position', () => {
  // Before: `Grid.<Cols: uint16>` resolved as `Grid.<uint16>` - T took the
  // argument and the annotation refused its own value.
  expect(evaluated(`${GRID} let g: Grid.<Cols: uint16> = new Grid.<float64, uint16>(1, 1); String(g.c is uint16);`)).toBe('true');
});

test('a named argument reaches its class parameter through `new`', () => {
  expect(evaluated(`${BUFFER} String(new Buffer.<Size: 1024>().size());`)).toBe('1024');
  expect(evaluated(`${BUFFER} String(new Buffer.<Size: 1024>().label());`)).toBe('buf');
});

test('names in any order, mixed with positional', () => {
  expect(evaluated(`${BUFFER} const b = new Buffer.<float32, Name: 'audio'>(); String(b.label()) + '/' + String(b.size());`)).toBe('audio/256');
  expect(evaluated(`${BUFFER} const b = new Buffer.<Name: 'a', Size: 2, T: uint16>(); String(b.size());`)).toBe('2');
});

test('one specialization under two spellings', () => {
  expect(evaluated(`${BUFFER} String(Buffer.<Size: 1024> === Buffer.<uint8, 1024, 'buf'>);`)).toBe('true');
  expect(evaluated(`${BUFFER} String(Buffer.<Size: 1024> !== Buffer.<Size: 1025>);`)).toBe('true');
});


test('heritage takes the same list', () => {
  expect(evaluated(`${BUFFER} class Audio extends Buffer.<float32, Name: 'audio'> {} String(new Audio().label());`)).toBe('audio');
});

// #sec-type-references and #sec-type-errors: the applied class is known, so
// each refusal is an Early Error, as it is in a type annotation - not a throw
// at the `new`, which a function nobody called would never reach.
test('the named-argument error surface on a class', () => {
  const refusals: [string, string][] = [
    [`${BUFFER} new Buffer.<Sizee: 1>();`, 'does not name a type parameter'],
    [`${BUFFER} new Buffer.<uint8, T: uint16>();`, 'supplied twice'],
    [`${BUFFER} new Buffer.<Size: 1, uint8>();`, 'positional type argument follows a named argument'],
    [`${BUFFER} const B = Buffer; function f() { return new B.<Sizee: 1>(); }`, 'does not name a type parameter'],
    [`${BUFFER} const B = Buffer.<Sizee: 1>;`, 'does not name a type parameter'],
  ];
  for (const [source, message] of refusals) {
    expectStaticTypeError(source);
    expectThrown(source, message);
  }
  // One name written twice is visible in the list alone: a Syntax Error.
  expectEarlyError(`${BUFFER} new Buffer.<Size: 1, Size: 2>();`, 'SyntaxError');
  // A string where `Size: uint32` takes a value: the value domain's refusal.
  expectStaticTypeError(`${BUFFER} new Buffer.<Size: 'x'>();`);
});

test('a deferred global read uses the parameter names of the constructor it sees', () => {
  const deferred = `${BUFFER} function f() { return new Buffer.<Sizee: 1>(); }`;
  expectStaticTypeError(deferred + ' f();');
  expect(evaluatedSequence([deferred + ' "ready";', 'Buffer = class Valid<Sizee: uint32> {}; f(); "ok";'])).toBe('ok');
  expect(evaluatedSequence([deferred + ' "ready";', 'try { f(); throw 1; } catch (e) { e instanceof TypeError ? "type" : "other"; }'])).toBe('type');
});

test('an unnamed middle parameter with a default is filled, not skipped', () => {
  // Ordering leaves a HOLE at Size, which takes its default under the same
  // frame the positional path uses.
  expect(evaluated(`${BUFFER} String(new Buffer.<Name: 'n'>().size());`)).toBe('256');
});

// A.C - functions, methods, statics, generators, async.
const FILL = 'function fill<T: type = uint8, N: uint32 = 4, V: T = 0>(): uint32 { return N; }';

test('a named argument reaches its function parameter', () => {
  // Before: `fill.<N: 8>()` bound T to the literal type 8 and N kept its
  // default - the probe read 4.
  expect(evaluated(`${FILL} String(fill.<N: 8>());`)).toBe('8');
});

test('a later constraint reads an earlier NAMED binding', () => {
  expect(evaluated("function f<T: type = uint8, V: T = 0>(): T { return V; } String(Reflect.typeOf(f.<T: float32, V: 1.5>()));")).toBe('float32');
});

test('the error surface on a call', () => {
  expectThrown(`${FILL} fill.<V: 'x'>();`);  // as above
  expectThrown(`${FILL} fill.<Nn: 8>();`, 'does not name a type parameter');
  expectThrown(`${FILL} fill.<N: 8, N: 9>();`, 'supplied twice');
  expectThrown(`${FILL} fill.<uint8, T: uint8>();`, 'supplied twice');
  expectThrown(`${FILL} fill.<N: 8, uint16>();`, 'positional type argument cannot follow');
});

test('a required type parameter a named list leaves out is reported by name', () => {
  expectThrown('function g<T: type, N: uint32 = 1>(): uint32 { return N; } g.<N: 2>();', 'has no argument and no default');
});

test('methods, statics, generators, and async functions take names', () => {
  expect(evaluated("class S { get<T: type = string, Fallback: T = 'd'>(): T { return Fallback; } static of<T: type, N: uint32 = 1>(): uint32 { return N; } *walk<T: type, Step: uint32 = 1>() { yield Step; } } String(new S().get.<Fallback: 'none'>());")).toBe('none');
  expect(evaluated('class S { static of<T: type, N: uint32 = 1>(): uint32 { return N; } } String(S.of.<uint8, N: 3>());')).toBe('3');
  expect(evaluated('class S { *walk<T: type, Step: uint32 = 1>() { yield Step; } } String(new S().walk.<uint8, Step: 2>().next().value);')).toBe('2');
});

test('function and generator expressions take names', () => {
  expect(evaluated('const fe = function <T: type = uint8, N: uint32 = 1>(): uint32 { return N; }; String(fe.<N: 2>());')).toBe('2');
  expect(evaluated('const ge = function* <T: type, N: uint32 = 1>() { yield N; }; String(ge.<uint8, N: 3>().next().value);')).toBe('3');
});

test("a method's list does not admit the class's parameter names", () => {
  const V = 'class V<T: type, N: uint32> { lane<I: uint32>(): uint32 { return I; } }';
  expectThrown(`${V} new V.<uint8, 4>().lane.<T: uint8>();`, 'does not name a type parameter');
  expectThrown(`${V} new V.<uint8, 4>().lane.<N: 2>();`, 'does not name a type parameter');
  expect(evaluated(`${V} String(new V.<uint8, 4>().lane.<I: 1>());`)).toBe('1');
});

// A.A - aliases in both positions, and library generics.
test('an alias honours names in EXPRESSION position as it does in type position', () => {
  const T = 'type Grid<T: type = float64, Rows: uint32 = 4, Cols: uint32 = 4> = [Cols].<T>;';
  expect(evaluated(`${T} String(Grid.<Cols: 8> === Grid.<float64, 4, 8>);`)).toBe('true');
});


test('library ordering is enforced, not decorative', () => {
  expectThrown("let m: Map.<V: uint8, K: string> = new Map(); m.set(1, 'k');", 'is not assignable');
});


// Regressions: the positional paths are untouched.
test('positional applications keep their exact behaviour and messages', () => {
  expect(evaluated(`${BUFFER} String(new Buffer.<uint8, 2>().size());`)).toBe('2');
  expect(evaluated(`${FILL} String(fill.<uint8, 8>());`)).toBe('8');
  expectThrown('function g<T: type>(): uint32 { return 1; } g.<>();', 'type arguments');
});

test('annotation and construction agree across spellings', () => {
  expect(evaluated(`${BUFFER} let c: Buffer.<Size: 1024> = new Buffer.<uint8, 1024>(); 'ok';`)).toBe('ok');
  expectThrown(`${BUFFER} let c: Buffer.<Size: 1024> = new Buffer.<Size: 512>();`, 'is not assignable');
});

test('library generics bind by the names the specification writes', () => {
  // Before: `Map.<V: uint8, K: string>` was silently `Map.<uint8, string>`.
  expect(evaluated("let m: Map.<K: string, V: uint8> = new Map(); m.set('k', 1); String(m.size);")).toBe('1');
  expect(evaluated("let m: Map.<V: uint8, K: string> = new Map(); m.set('k', 1); String(m.size);")).toBe('1');
  expect(evaluated('let s: Set.<T: uint8> = new Set(); s.add(1); String(s.size);')).toBe('1');
});

test('an unknown name on a library generic is refused, not guessed', () => {
  expectThrown('let m: Map.<Z: uint8> = new Map();', 'does not name a type parameter');
});

test('a library generic whose required parameter a named list leaves out is reported', () => {
  expectThrown('let m: Map.<V: uint8> = new Map();', 'has no argument and no default');
});

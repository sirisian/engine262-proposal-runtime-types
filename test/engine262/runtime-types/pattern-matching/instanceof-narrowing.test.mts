import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrown, ok } from '../harness.mts';

/**
 * Spec: #sec-narrowing (the narrowing-forms table).
 *
 * `instanceof` is a narrowing form: a successful check narrows the static type in that branch, the nominal
 * counterpart to the structural `is` operator, so the member accesses the branch has just made safe are accepted.
 * The right operand resolves through `classTypeOf` before `typeDenotedBy`: `typeDenotedBy` answers aliases and
 * built-ins and declines a class on purpose, which is right for the impossible-test report it exists for and
 * backwards here, a class being the common right operand of `instanceof`.
 */

test('a successful instanceof narrows the branch it guards', () => {
  expect(evaluated(`value class A { x: uint8 = 1; }
    function readV(): A | null { return new A(); } let v: A | null = readV();
    if (v instanceof A) { String(v.x); } else { 'no'; }`)).toBe('1');
});

test('the false branch subtracts the type', () => {
  expect(evaluated(`value class A { x: uint8 = 1; } value class B { y: uint8 = 2; }
    function readV(): A | B { return new B(); } let v: A | B = readV();
    if (v instanceof A) { String(v.x); } else { String(v.y); }`)).toBe('2');
});

test('a negated test narrows the other way', () => {
  expect(evaluated(`value class A { x: uint8 = 1; } value class B { y: uint8 = 2; }
    function readV(): A | B { return new A(); } let v: A | B = readV();
    if (!(v instanceof B)) { String(v.x); } else { String(v.y); }`)).toBe('1');
});

test('it narrows a parameter and the right operand of &&', () => {
  expect(evaluated(`{ value class A { x: uint8 = 1; } value class B { y: uint8 = 2; }
    function f(v: A | B): uint8 { if (v instanceof A) { return v.x; } return v.y; }
    String(f(new A())); }`)).toBe('1');
  // #sec-class-value-origin-order: a later Script may replace a Script-global
  // class before a future call. The test narrows all the same (#sec-narrowing),
  // and proves nothing, so a test of another class is no dead code there, as it
  // is for a class that no later Script can reach.
  expect(evaluated(`value class A { x: uint8 = 1; } value class B { y: uint8 = 2; }
    function f(v: A | B): uint8 { if (v instanceof A) { return v.x; } return v.y; }
    String(f(new A()));`)).toBe('1');
  const other = `value class A { x: uint8 = 1; } value class B { y: uint8 = 2; }
    function f(v: A): uint8 { if (v instanceof B) { return 1; } return 0; }`;
  expect(evaluated(`${other} String(f(new A()));`)).toBe('0');
  expectStaticTypeError(`{ ${other} }`);
  expect(evaluated(`value class A { x: uint8 = 1; }
    function readV(): A | null { return new A(); } let v: A | null = readV();
    ((v instanceof A) && v.x === 1) ? 'yes' : 'no';`)).toBe('yes');
});

test('a sealed hierarchy dispatches through it', () => {
  // #sec-narrowto reads a `sealed abstract` class as its direct subclasses, so
  // past the `Circle` guard `sh` is a `Square` (#sec-narrowing).
  expect(evaluated(`sealed abstract class Shape { }
    class Circle extends Shape { r: float32 = 1; }
    class Square extends Shape { s: float32 = 2; }
    function area(sh: Shape): float32 {
      if (sh instanceof Circle) { return sh.r; }
      return sh.s;
    }
    String(area(new Square()));`)).toBe('2');
  // Where the classes are local, a second test there can never fail, and
  // `return 0` can never run (#sec-narrowfrom); the earlier test calls no hook
  // (#sec-instanceof-operator).
  expectStaticTypeError(`{ sealed abstract class Shape { }
    class Circle extends Shape { r: float32 = 1; }
    class Square extends Shape { s: float32 = 2; }
    function area(sh: Shape): float32 {
      if (sh instanceof Circle) { return 1; }
      if (sh instanceof Square) { return 2; }
      return 0;
    } }`);
  // Script-global classes read in a body this source never calls establish
  // nothing: a later Script can replace either before the first call
  // (#sec-class-value-origin-order), so the second test stays a run-time test.
  expect(ok(`sealed abstract class Shape { }
    class Circle extends Shape { r: float32 = 1; }
    class Square extends Shape { s: float32 = 2; }
    function area(sh: Shape): float32 {
      if (sh instanceof Circle) { return sh.r; }
      if (sh instanceof Square) { return sh.s; }
      return 0;
    }`)).toBe(true);
});

test('the other narrowing forms are unaffected', () => {
  expect(evaluated(`value class A { x: uint8 = 1; } function readV(): A | null { return new A(); } let v: A | null = readV();
    if (v is A) { String(v.x); } else { 'no'; }`)).toBe('1');
  expect(evaluated(`value class A { x: uint8 = 1; } function readV(): A | null { return new A(); } let v: A | null = readV();
    if (v !== null) { String(v.x); } else { 'no'; }`)).toBe('1');
  expect(evaluated(`function readV(): string | uint8 { return "hi"; } let v: string | uint8 = readV();
    if (typeof v === "string") { String(v.length); } else { String(v); }`)).toBe('2');
});

test('a member expression narrows too, now that facts are keyed by place', () => {
  // This pinned the opposite while facts were keyed on a binding NAME. They are
  // keyed on a PATH now, so the form that could not produce a key does.
  expect(evaluated(`value class A { x: uint8 = 1; } value class B { a: A | null = null; }
    const b = new B(); b.a = new A();
    if (b.a instanceof A) { String(b.a.x); } else { 'no'; }`)).toBe('1');
});

/**
 * The BRAND CHECK narrows for the same reason (#sec-narrowing): `#a in value` narrows the static type of `value`
 * to the class in the true branch, joining `instanceof` and the structural `is` operator as a narrowing form. Its
 * subject is the RIGHT operand - the left is a private name, not an expression - and the type it narrows to is the
 * class declaring that name.
 */

test('a brand check narrows the branch it guards, and subtracts in the other', () => {
  const src = (arg: string) => `value class Other { y: uint8 = 3; }
    value class Tagged { #tag: uint8 = 1; x: uint8 = 2;
      static pick(v: Tagged | Other): uint8 { if (#tag in v) { return v.x; } return v.y; } }
    String(Tagged.pick(${arg}));`;
  expect(evaluated(src('new Tagged()'))).toBe('2');
  expect(evaluated(src('new Other()'))).toBe('3');
});

test('a negated brand check narrows the other way', () => {
  expect(evaluated(`value class Other { y: uint8 = 3; }
    value class Tagged { #tag: uint8 = 1; x: uint8 = 2;
      static pick(v: Tagged | Other): uint8 { if (!(#tag in v)) { return v.y; } return v.x; } }
    String(Tagged.pick(new Other()));`)).toBe('3');
});

test('an ambiguous private name narrows nothing rather than guessing', () => {
  // A private name is lexically scoped to its class, but the enclosing class is
  // not tracked where this is decided, so the declaring class is found by
  // scanning. Two classes declaring the same name make that scan ambiguous, and
  // narrowing to the wrong one would be unsound where narrowing to none is not.
  expectStaticTypeError(`value class Other { #tag: uint8 = 9; y: uint8 = 3; }
    value class Tagged { #tag: uint8 = 1; x: uint8 = 2;
      static pick(v: Tagged | Other): uint8 { if (#tag in v) { return v.x; } return v.y; } }
    Tagged.pick(new Tagged());`);
});

test('the other relational forms are untouched', () => {
  expect(evaluated(`const o = { a: 1 }; ('a' in o) ? 'yes' : 'no';`)).toBe('yes');
  expect(evaluated(`let n: uint8 = 3; (n < 5) ? 'lt' : 'ge';`)).toBe('lt');
});

/**
 * A DISCARDED ternary narrows its arms too. `validateDiscardedExpression` is a
 * separate descent from `walkGuarded`, and its arithmetic case calls
 * `staticType` directly, so an arm that happened to be an additive expression
 * was typed with no narrowing in scope.
 *
 * The shape of the bug is why it survived: the same arm narrowed correctly when
 * bare, in parentheses, as a call argument, or anywhere the ternary's value was
 * used. Only `(v is A) ? ('' + v.x) : 'no';` as a statement reached the path
 * that skipped the fact.
 */

test('a discarded ternary narrows an additive arm', () => {
  const H = 'value class A { x: uint8 = 1; } function readV(): A | null { return new A(); } let v: A | null = readV(); ';
  expect(evaluated(`${H}(v is A) ? ('' + v.x) : 'no';`)).toBe('1');
  expect(evaluated(`${H}(v instanceof A) ? (1 + v.x) : 0;`)).toBe('2');
  expect(evaluated(`${H}(v !== null) ? (1 + v.x) : 0;`)).toBe('2');
});

test('both arms of a discarded ternary are narrowed, and negation flips them', () => {
  expect(evaluated(`value class A { x: uint8 = 1; } value class B { y: uint8 = 2; }
    function readV(): A | B { return new B(); } let v: A | B = readV();
    (v is A) ? (1 + v.x) : (1 + v.y);`)).toBe('3');
  expect(evaluated(`value class A { x: uint8 = 1; } function readV(): A | null { return new A(); } let v: A | null = readV();
    (!(v is A)) ? 0 : (1 + v.x);`)).toBe('2');
});

test('the positions that already narrowed still do', () => {
  const H = 'value class A { x: uint8 = 1; } function readV(): A | null { return new A(); } let v: A | null = readV(); ';
  expect(evaluated(`${H}(v is A) ? v.x : 0;`)).toBe('1');
  expect(evaluated(`${H}const r: string = (v is A) ? ('' + v.x) : 'no'; r;`)).toBe('1');
  expect(evaluated(`${H}if (v is A) { '' + v.x; } else { 'no'; }`)).toBe('1');
});

test('a discarded expression is still checked', () => {
  // The case that added the arithmetic branch in the first place: a statement
  // never calls `staticType`, so these checks run from there or not at all.
  expectThrown('const a: [2].<uint8>; a[9];', 'is not an index of');
  expectThrown(`value class A { x: uint8 = 1; } function readV(): A | null { return new A(); } let v: A | null = readV(); '' + v.x;`,
    'is not declared by every member');
  expect(evaluated('let n: uint8 = 3; (n > 1) ? (1 + n) : 0;')).toBe('4');
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-where-clauses: an intersection of refinements of one base admits the
 * values every one of them admits. Two refinements written in source that
 * leave some place no value are a contradiction written in source, refused
 * where the intersection is written; a constant crosses into the
 * intersection by satisfying each; and a clause reads a subject of that
 * type through every member's clauses.
 */
const AB = 'type A = uint8 where this < 10; type B = uint8 where this > 100; ';
const AC = 'type A = uint8 where this < 10; type C = uint8 where this < 50; ';
const refused = (source: string, rule: string): void => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};

test('two refinements that share no value are refused where they intersect', () => {
  refused(`${AB}type E = A & B;`, 'rt-empty-intersection');
  refused(`${AB}function f(x: A & B) {}`, 'rt-empty-intersection');
  refused(`${AB}function f<T: type extends A & B>(v: T) {}`, 'rt-empty-intersection');
  refused('type A = uint8 where this < 10; type B = uint8 where this >= 10; type E = A & B;', 'rt-empty-intersection');
});

test('record and length refinements are judged the same way', () => {
  refused('type RA = { n: uint8 } where this.n < 10; type RB = { n: uint8 } where this.n > 100; type RE = RA & RB;', 'rt-empty-intersection');
  refused('type SA = string where this.length < 3; type SB = string where this.length > 5; type SE = SA & SB;', 'rt-empty-intersection');
});

test('a refinement against a literal type is refused as before', () => {
  refused('type A = uint8 where this < 10; type E = A & 20;', 'rt-empty-intersection');
});

test('an intersection that has values admits a constant that satisfies every member', () => {
  expect(evaluated(`${AC}let x: A & C = 5; String(x);`)).toBe('5');
  expect(evaluated(`${AC}type E = A & C; let x: E = 5; String(x);`)).toBe('5');
  expect(evaluated(`${AC}function f(x: A & C) { return x; } String(f(5));`)).toBe('5');
  expect(evaluated('type RA = { n: uint8 } where this.n < 10; type RC = { n: uint8 } where this.n < 50; const v: RA & RC = { n: 5 }; String(v.n);')).toBe('5');
});

test('a constant that fails a member is refused where it is written', () => {
  refused(`${AC}let x: A & C = 20;`, 'rt-assignability');
  refused(`${AC}type E = A & C; let x: E = 20;`, 'rt-assignability');
  refused(`${AC}function f(x: A & C) { return x; } f(20);`, 'rt-assignability');
  refused('type RA = { n: uint8 } where this.n < 10; type RC = { n: uint8 } where this.n < 50; const v: RA & RC = { n: 20 };', 'rt-assignability');
});

test('the run time checks every member', () => {
  expect(evaluated(`${AC}function f(v: uint8) { return v is (A & C); } String(f(5)) + String(f(20)) + String(f(60));`)).toBe('truefalsefalse');
});

test('a clause reads a subject through every member', () => {
  refused(`${AC}function f(x: A & C) where x > 20 { return x; }`, 'rt-impossible-test');
  refused(`${AC}type E = A & C; function f(x: E) where x > 20 { return x; }`, 'rt-impossible-test');
  expect(evaluated(`${AC}type E = A & C; function f(x: E) where x > 5 { return x; } 'ok';`)).toBe('ok');
});

test('a value of the intersection is a value of each member', () => {
  expect(evaluated(`${AC}function f(x: A & C): A { return x; } 'ok';`)).toBe('ok');
});

const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

test('the clauses of the members are read as one sequence', () => {
  const AB2 = '{ a: uint8, b: uint8 }';
  const ABC = '{ a: uint8, b: uint8, c: uint8 }';
  refused(`type A = ${AB2} where this.a < this.b; type B = ${AB2} where this.b < this.a; type E = A & B;`, 'rt-empty-intersection');
  refused(`type A = ${AB2} where this.a < this.b; type B = ${AB2} where this.b === 0; type E = A & B;`, 'rt-empty-intersection');
  accepted(`type A = ${AB2} where this.a < this.b; type B = ${AB2} where this.b === 1; type E = A & B;`);
  // Each pair of these has values, and the three have none.
  const chain = `type A = ${ABC} where this.a < this.b; type B = ${ABC} where this.b < this.c; `;
  refused(`${chain}type C = ${ABC} where this.c < this.a; type E = A & B & C;`, 'rt-empty-intersection');
  accepted(`${chain}type C = ${ABC} where this.a < this.c; type E = A & B & C;`);
  const tagged = "type K = { k: 'a' | 'b', v: uint8 } where this.k !== 'a' || this.v > 5; type M = { k: 'a' | 'b', v: uint8 } where this.v < 3; ";
  refused(`${tagged}type L = { k: 'a' | 'b', v: uint8 } where this.k === 'a'; type E = K & L & M;`, 'rt-empty-intersection');
  accepted(`${tagged}type L = { k: 'a' | 'b', v: uint8 } where this.k === 'b'; type E = K & L & M;`);
  const [adult, retired] = ['type Adult = { age: uint8 } where this.age >= 18; ', 'type Retired = Adult where this.age > 65; '];
  refused(`${adult}${retired}type Kid = { age: uint8 } where this.age < 18; type E = Retired & Kid;`, 'rt-empty-intersection');
});

test('refinements of different types are judged by what a value of both is', () => {
  refused('type A = { a: uint8 } where this.a > 5; type B = { a: uint8, b: uint8 } where this.a < 3; type E = A & B;', 'rt-empty-intersection');
  accepted('type A = { a: uint8 } where this.a > 5; type B = { a: uint8, b: uint8 } where this.b < 3; type E = A & B;');
  refused('type A = (uint8 | null) where this !== 3; type B = uint8 where this === 3; type E = A & B;', 'rt-empty-intersection');
  accepted('type A = (uint8 | null) where this !== 3; type B = uint8 where this === 4; type E = A & B;');
  // The refined types share no value themselves.
  refused("type A = { a: uint8 } where this.a > 5; type B = { a: string } where this.a !== ''; type E = A & B;", 'rt-empty-intersection');
  const classes = 'class C { v: uint8 = 0; } class D extends C { w: uint8 = 0; } class O { v: uint8 = 0; } type A = C where this.v > 1; ';
  refused(`${classes}type B = O where this.v > 1; type E = A & B;`, 'rt-empty-intersection');
  accepted(`${classes}type B = D where this.w > 1; type E = A & B;`);
  refused(`${classes}type B = D where this.v < 1; type E = A & B;`, 'rt-empty-intersection');
});

test('the kind of the refined type makes no difference', () => {
  for (const [declared, base, one, other, near] of [
    ['', '[uint8, uint8]', 'this[0] < this[1]', 'this[1] < 1', 'this[1] < 2'],
    ['', '[2].<uint8>', 'this[0] < this[1]', 'this[1] < 1', 'this[1] < 2'],
    ['class C { v: uint8 = 0; } ', 'C', 'this.v > 5', 'this.v < 6', 'this.v < 7'],
    ['interface I { v: uint8; } ', 'I', 'this.v > 5', 'this.v < 6', 'this.v < 7'],
    ['', 'Map.<string, uint8>', 'this.size > 5', 'this.size < 6', 'this.size < 7'],
    ['', 'string', "this > 'm'", "this < 'c'", "this < 'p'"],
    ['', 'bigint', 'this > 5n', 'this === 5n', 'this === 6n'],
    ['', "'a' | 'b' | 'c'", "this !== 'a'", "this === 'a'", "this === 'b'"],
    ['enum X { a, b, c } ', 'X', 'this !== X.a', 'this < X.b', 'this < X.c'],
    ['', 'Composite.<{ v: uint8 }>', 'this.v > 5', 'this.v < 6', 'this.v < 7'],
  ] as const) {
    refused(`${declared}type A = ${base} where ${one}; type B = ${base} where ${other}; type E = A & B;`, 'rt-empty-intersection');
    accepted(`${declared}type A = ${base} where ${one}; type B = ${base} where ${near}; type E = A & B;`);
  }
});

test('a type beside a refinement and a refinement held in a member count', () => {
  const people = 'type Adult = { age: uint8 } where this.age >= 18; type Kid = { age: uint8 } where this.age < 13; type Teen = { age: uint8 } where this.age < 20; ';
  accepted(`${people}type E = Adult & { name: string };`);
  refused("type A = { k: 'a' | 'b' } where this.k !== 'a'; type E = A & { k: 'a' };", 'rt-empty-intersection');
  accepted("type A = { k: 'a' | 'b' } where this.k !== 'a'; type E = A & { k: 'b' };");
  refused(`${people}type E = { a: Adult } & { a: Kid };`, 'rt-empty-intersection');
  refused(`${people}type E = { p: { a: Adult } } & { p: { a: Kid } };`, 'rt-empty-intersection');
  accepted(`${people}type E = { a: Adult } & { a: Teen };`);
  accepted(`${people}type E = { a: Adult } & { b: Kid };`);
  accepted(`${people}type E = { a?: Adult } & { a?: Kid };`);
  accepted(`${people}type E = [].<Adult> & [].<Kid>;`);
});

test('a member that has no value itself is refused where it is written, once', () => {
  refused('type Bad = uint8 where this < 3 where this > 5; type Some = uint8 where this > 1; type E = Bad & Some;', 'rt-impossible-test');
  expect(evaluated(`${AC}function g() { let r = 0; type E = A & C; let x: E = 5; r = x; return r; } String(g());`)).toBe('5');
});

test('a name reads as it does where each refinement is written', () => {
  const low = 'const LIMIT = 30; type Low = uint8 where this < LIMIT; ';
  refused(`${low}type High = uint8 where this > 40; type E = Low & High;`, 'rt-empty-intersection');
  accepted(`${low}type High = uint8 where this > 20; function g() { const LIMIT = 10; type E = Low & High; }`);
});

test('a refinement of an intersection begins with the clauses of every member', () => {
  refused(`${AC}type D = A & C where this > 20;`, 'rt-impossible-test');
  accepted(`${AC}type D = A & C where this > 5;`);
  refused('type A = { a: uint8 } where this.a > 5; type B = { b: uint8 } where this.b < 9; type D = A & B where this.b > 8;', 'rt-impossible-test');
  refused('type A = { a: uint8 } where this.a > 5; type B = { b: uint8 } where this.b < 9; type D = A & B where this.a === this.b where this.a > 7 where this.a < 8;', 'rt-impossible-test');
});

test('a test in a body writes no intersection and is not judged', () => {
  expect(evaluated(`${AB}function f(v: A) { if (v is B) {} } 'ok';`)).toBe('ok');
});

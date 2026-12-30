import { expect, test } from 'vitest';
import { evaluated, observeScript, settledAfterJobs } from '../harness.mts';

/**
 * #sec-refinement-narrowing: the check of a value against a refinement reads
 * that refinement's clauses, so a sequence of clauses over a place of that type
 * begins with them, innermost first, as if they were written before its first.
 * Clauses that no value satisfies together are refused where the last of them
 * is written, and so is one that cannot fail after the refinement's own.
 */
type Observed = ReturnType<typeof observeScript>;
const messageOf = (observed: Observed): string => {
  const value = observed.completion.Value as { properties?: Iterable<[{ stringValue?(): string }, { Value?: { stringValue?(): string } }]> } | undefined;
  for (const [key, descriptor] of value?.properties ?? []) if (key?.stringValue?.() === 'message') return descriptor?.Value?.stringValue?.() ?? '';
  return '';
};
const refused = (source: string): Observed => {
  const observed = observeScript(source);
  expect(observed, source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-impossible-test' } });
  return observed;
};
const accepted = (source: string): void => {
  const observed = observeScript(source);
  expect(messageOf(observed), source).toBe('');
  expect(observed, source).toMatchObject({ completion: { Type: 'normal' } });
};
const ADULT = 'type Adult = { age: uint8 } where this.age >= 18; ';
const SMALL = 'type Small = uint8 where this < 10; ';

test('a refinement of a refinement begins with the clauses of the one it refines', () => {
  refused(`${ADULT}type Child = Adult where this.age < 13;`);
  accepted(`${ADULT}type Retired = Adult where this.age > 65;`);
  refused(`${ADULT}type Retired = Adult where this.age > 65; type Teen = Retired where this.age < 20;`);
  accepted(`${ADULT}type Retired = Adult where this.age > 65; type Old = Retired where this.age < 100;`);
});

test('the kind of the refined type makes no difference', () => {
  for (const [declared, base, low, high, near] of [
    ['', '{ v: uint8 }', 'this.v > 100', 'this.v < 50', 'this.v < 150'],
    ['class C { v: uint8 = 0; } ', 'C', 'this.v > 100', 'this.v < 50', 'this.v < 150'],
    ['class C { v: uint8 = 0; get g(): uint8 { return this.v; } } ', 'C', 'this.g > 100', 'this.g < 50', 'this.g < 150'],
    ['class Base { v: uint8 = 0; } class C extends Base {} ', 'C', 'this.v > 100', 'this.v < 50', 'this.v < 150'],
    ['interface I { v: uint8; } ', 'I', 'this.v > 100', 'this.v < 50', 'this.v < 150'],
    ['', '[uint8, string]', 'this[0] > 100', 'this[0] < 50', 'this[0] < 150'],
    ['', '[2].<uint8>', 'this[1] > 100', 'this[1] < 50', 'this[1] < 150'],
    ['', '[].<uint8>', 'this.length > 100', 'this.length < 50', 'this.length < 150'],
    ['', 'Map.<string, uint8>', 'this.size > 100', 'this.size < 50', 'this.size < 150'],
    ['', 'string', 'this.length > 100', 'this.length < 50', 'this.length < 150'],
    ['', 'string', "this > 'm'", "this < 'c'", "this < 'x'"],
    ['', 'uint8', 'this > 100', 'this < 50', 'this < 150'],
    ['', 'bigint', 'this > 100n', 'this === 3n', 'this === 300n'],
    ['', 'float64', 'this > 1.5', 'this < 1', 'this < 2'],
    ['', 'decimal128', 'this !== 3', 'this === 3', 'this === 4'],
    ['', "'a' | 'b' | 'c'", "this !== 'a'", "this === 'a'", "this === 'b'"],
    ['', 'uint8 | null', 'this !== null', 'this === null', 'this === 5'],
    ['enum E { a, b, c } ', 'E', 'this > E.a', 'this === E.a', 'this === E.b'],
    ['', "{ k: 'a', x: uint8 } | { k: 'b', y: uint8 }", "this.k === 'a'", "this.k === 'b'", 'this.x > 3'],
    ['', '{ p: { v: uint8 } }', 'this.p.v > 100', 'this.p.v < 50', 'this.p.v < 150'],
  ] as const) {
    refused(`${declared}type A = ${base} where ${low}; type B = A where ${high};`);
    accepted(`${declared}type A = ${base} where ${low}; type B = A where ${near};`);
  }
});

test('a clause that tests the whole value says what it finds of the members', () => {
  for (const [declared, base, whole, member, otherWhole, another] of [
    ['', "{ v: uint8, k: 'a' | 'b' }", '{ v: 3 }', '.v', '{ v: 4 }', ".k === 'a'"],
    ['', "{ v: complex64, k: 'a' | 'b' }", '{ v: 3 }', '.v', '{ v: 4 }', ".k === 'a'"],
    ['', '[uint8, string]', '[3, string]', '[0]', '[4, string]', "[1] === 'a'"],
    ["class C { v: uint8 = 3; k: 'a' | 'b' = 'a'; } ", 'C', '{ v: 3 }', '.v', '{ v: 4 }', ".k === 'a'"],
  ] as const) {
    const a = `${declared}type A = ${base} where this is ${whole}; `;
    for (const of of [
      (clause: (x: string) => string) => `type B = A where ${clause('this')};`,
      (clause: (x: string) => string) => `function f(x: A) where ${clause('x')} {}`,
      (clause: (x: string) => string) => `function f(o: { x: A }) where ${clause('o.x')} {}`,
      (clause: (x: string) => string) => `function f(x: ${base}) where x is A where ${clause('x')} {}`,
      (clause: (x: string) => string) => `interface I { m(): A where ${clause('return')}; }`,
    ]) {
      refused(a + of((x) => `${x}${member} == 4`));
      refused(a + of((x) => `${x} is ${otherWhole}`));
      expect(messageOf(refused(a + of((x) => `${x}${member} === 3`)))).toContain('can never fail');
      accepted(a + of((x) => `${x}${another}`));
    }
  }
});

test('a test of the whole of a String reads the clauses on its length', () => {
  const positions: readonly ((declared: string, clause: (x: string) => string) => string)[] = [
    (declared, clause) => `${declared} type B = A where ${clause('this')};`,
    (declared, clause) => `${declared} function f(x: A) where ${clause('x')} {}`,
    (declared, clause) => `${declared} function f(o: { x: A }) where ${clause('o.x')} {}`,
    (declared, clause) => `${declared} function f(x: A | null) where x !== null where ${clause('x')} {}`,
    (declared, clause) => `${declared} interface I { m(): A where ${clause('return')}; }`,
  ];
  for (const base of ['string', "('a' | 'b' | 'ab' | 'abc')"]) {
    for (const clause of ['this.length < 2', 'this.length === 1', 'this.length !== 2 where this.length !== 3']) {
      const declared = `type A = ${base} where ${clause};`;
      for (const position of positions) {
        for (const written of [(x: string) => `${x} === 'ab'`, (x: string) => `${x} is 'ab'`]) refused(position(declared, written));
        accepted(position(declared, (x) => `${x} !== 'a'`));
        accepted(position(declared, (x) => `${x} is 'a'`));
      }
    }
  }
  // Written out, the clauses are refused in the same way.
  refused("function f(x: string) where x.length < 2 where x === 'ab' {}");
  accepted("function f(x: string) where x.length < 2 where x === 'a' {}");
});

test('a clause that tests the whole value leaves the alternatives it may be of', () => {
  for (const [declared, base] of [
    ['', "{ v: uint8, k: 'a' | 'b' }"],
    ["class C { v: uint8 = 3; k: 'a' | 'b' = 'a'; } ", 'C'],
    ["interface I { v: uint8; k: 'a' | 'b'; } ", 'I'],
  ] as const) {
    const a = `${declared}type A = ${base} where this is { v: 3, k: 'b' } || this is { k: 'a' }; type Low = ${base} where this.v < 9; `;
    for (const of of [
      (clauses: (x: string) => string[]) => `type B = A ${clauses('this').map((clause) => `where ${clause}`).join(' ')};`,
      (clauses: (x: string) => string[]) => `function f(x: A) ${clauses('x').map((clause) => `where ${clause}`).join(' ')} {}`,
      (clauses: (x: string) => string[]) => `function f(o: { x: A }) ${clauses('o.x').map((clause) => `where ${clause}`).join(' ')} {}`,
    ]) {
      accepted(a + of((x) => [`${x}.k === 'b'`]));
      accepted(a + of((x) => [`${x}.v === 3 || ${x} is { v: 5, k: 'b' }`]));
      accepted(a + of((x) => [`${x} is { v: 3 }`, `${x}.k === 'b'`]));
      refused(a + of((x) => [`${x} is { v: 9 }`, `${x}.k === 'b'`]));
      accepted(a + of((x) => [`${x}.k === 'a'`, `${x}.v === 9`]));
      refused(a + of((x) => [`${x}.k === 'b'`, `${x}.v === 9`]));
      // One alternative of the test is a refinement, and the other is not.
      accepted(a + of((x) => [`${x} is { v: 3 } || ${x} is Low`, `${x}.v > 5`]));
      refused(a + of((x) => [`${x} is { v: 3 } || ${x} is Low`, `${x}.v > 9`]));
    }
  }
});

test('a parameter, a member path and a result begin with the clauses of their types', () => {
  for (const [places, clause] of [
    ['a: Adult', 'a.age'],
    ['o: { a: Adult }', 'o.a.age'],
    ['o: { p: { a: Adult } }', 'o.p.a.age'],
    ['t: [uint8, Adult]', 't[1].age'],
    ['t: [2].<Adult>', 't[1].age'],
    ['a: Adult | null', 'a !== null && a.age'],
  ] as const) {
    refused(`${ADULT}function f(${places}) where ${clause} < 13 {}`);
    accepted(`${ADULT}function f(${places}) where ${clause} < 30 {}`);
  }
  refused(`${ADULT}function f(a: Adult): Adult where return.age < 13 { return a; }`);
  accepted(`${ADULT}function f(a: Adult): Adult where return.age < 30 { return a; }`);
  refused(`${ADULT}function f(a: Adult): { a: Adult } where return.a.age < 13 { return { a }; }`);
});

test('every declaration that takes clauses is judged alike', () => {
  for (const of of [
    (age: string) => `class C { m(a: Adult) where a.age ${age} {} }`,
    (age: string) => `class C { static m(a: Adult) where a.age ${age} {} }`,
    (age: string) => `class C { constructor(a: Adult) where a.age ${age} {} }`,
    (age: string) => `class C { set a(v: Adult) where v.age ${age} {} }`,
    (age: string) => `class C { operator+(a: Adult): uint8 where a.age ${age} { return 1; } }`,
    (age: string) => `abstract class C { abstract m(a: Adult): void where a.age ${age}; }`,
    (age: string) => `interface I { m(a: Adult): uint8 where a.age ${age}; }`,
    (age: string) => `type T = { m(a: Adult): uint8 where a.age ${age} };`,
    (age: string) => `interface I { m(): Adult where return.age ${age}; }`,
    (age: string) => `function* f(a: Adult) where a.age ${age} {}`,
    (age: string) => `async function f(a: Adult) where a.age ${age} {}`,
    (age: string) => `const o = { m(a: Adult) where a.age ${age} {} };`,
  ]) {
    refused(ADULT + of('< 13'));
    accepted(ADULT + of('< 30'));
  }
});

test('a clause that the refinement already makes certain is refused', () => {
  expect(messageOf(refused(`${ADULT}type T = Adult where this.age >= 10;`))).toContain('can never fail');
  expect(messageOf(refused(`${ADULT}function f(a: Adult) where a.age >= 10 {}`))).toContain('can never fail');
  expect(messageOf(refused(`${SMALL}function f(x: Small) where x !== 50 {}`))).toContain('can never fail');
});

test('a refusal says which clause of the refinement it follows from', () => {
  const source = "type A = { k: 'a' | 'b', v: uint8 } where if (this.k === 'a') { this.v > 10 } else { this.v < 5 }; function f(x: A) where x.k === 'a' where x.v < 3 {}";
  const observed = refused(source);
  expect(observed).toMatchObject({ diagnostic: {
    location: { start: source.indexOf('where x.v < 3') },
    related: [{ role: 'origin', start: source.indexOf('where if') }],
  } });
  expect(messageOf(observed)).toContain('no value satisfies it together with the clauses before it');
});

test('the clauses of several places are read together', () => {
  const family = `${ADULT}type Family = { parent: Adult, child: { age: uint8 } } where this.child.age < this.parent.age; `;
  refused(`${ADULT}type Family = { parent: Adult, child: Adult } where this.parent.age < this.child.age where this.child.age === 18;`);
  accepted(`${ADULT}type Family = { parent: Adult, child: Adult } where this.parent.age < this.child.age where this.child.age === 19;`);
  refused(`${family}function f(x: Family) where x.child.age === 255 {}`);
  accepted(`${family}function f(x: Family) where x.child.age === 254 {}`);
  refused(`${ADULT}${SMALL}function f(a: Adult, s: Small) where a.age === s {}`);
  refused('type Pair = { lo: uint8, hi: uint8 } where this.lo < this.hi; function f(p: Pair) where p.hi === 0 {}');
  accepted('type Pair = { lo: uint8, hi: uint8 } where this.lo < this.hi; function f(p: Pair) where p.hi === 1 {}');
});

test('a value of a union is of an alternative that the clauses leave', () => {
  const shapes = "type A = { k: 'a', v: uint8 } where this.v > 10; type B = { k: 'b', v: uint8 } where this.v < 5; ";
  refused(`${shapes}function f(x: A | B) where x.v === 7 {}`);
  accepted(`${shapes}function f(x: A | B) where x.v === 3 {}`);
  refused(`${shapes}function f(x: A | B) where x.k === 'a' where x.v < 3 {}`);
  refused(`${shapes}function f(x: A | B) where x.v < 3 where x.k === 'a' {}`);
  accepted(`${shapes}function f(x: A | B) where x.k === 'b' where x.v < 3 {}`);
  refused(`${ADULT}function f(a?: Adult) where a !== undefined where a.age < 13 {}`);
  accepted(`${ADULT}function f(a?: Adult) where a === undefined || a.age < 30 {}`);
  // A test of the whole value takes its literals at the alternative it is of.
  accepted(`${ADULT}function f(a: Adult | null) where a is { age: 30 } {}`);
  refused(`${ADULT}function f(a: Adult | null) where a is { age: 3 } {}`);
  accepted(`${shapes}function f(x: A | B) where x is { v: 20 } where x.k === 'a' {}`);
  refused(`${shapes}function f(x: A | B) where x is { v: 20 } where x.k === 'b' {}`);
});

test('a clause reads the members of the alternatives that the tests before it leave', () => {
  for (const declared of [
    "type S = { k: 'a', v: uint8 }; type T = { k: 'b', v: int32, w: int32 }; ",
    "class S { k: 'a' = 'a'; v: uint8 = 0; } class T { k: 'b' = 'b'; v: int32 = 0; w: int32 = 0; } ",
    "interface S { k: 'a'; v: uint8; } interface T { k: 'b'; v: int32; w: int32; } ",
  ]) {
    const names = `${declared}type A = S where this.v !== 5; type B = T where this.v !== 8; `;
    for (const type of ['S | T', 'S | B', 'A | T', 'A | B', 'A | B | null']) {
      const written = (clauses: readonly string[]) => clauses.map((clause) => `where ${clause}`).join(' ');
      for (const of of [
        (clauses: (x: string) => string[]) => `${names}type R = (${type}) ${written(clauses('this'))};`,
        (clauses: (x: string) => string[]) => `${names}function f(x: ${type}) ${written(clauses('x'))} {}`,
        (clauses: (x: string) => string[]) => `${names}function f(o: { x: ${type} }) ${written(clauses('o.x'))} {}`,
      ]) {
        accepted(of((x) => [`!(${x} is { k: 'b' }) || ${x}.v < 3`]));
        accepted(of((x) => [`${x} is { k: 'b' }`, `${x}.v < 3`, `${x}.w > 3`]));
        refused(of((x) => [`${x} is { k: 'b' }`, `${x}.v < 3`, `${x}.v > 3`]));
        // No value reaches the second read.
        accepted(of((x) => [`${x} is { k: 'a' }`, `!(${x} is { k: 'b' }) || ${x}.v < 3`]));
      }
    }
  }
});

test('a test that finds a value to be of a refinement reads its clauses', () => {
  refused(`${ADULT}function f(x: { age: uint8 }) where x is Adult where x.age < 13 {}`);
  refused(`${ADULT}function f(x: { age: uint8 }) where x.age < 13 where (x is Adult) {}`);
  refused(`${ADULT}type Child = { age: uint8 } where this.age < 13; function f(x: { age: uint8 }) where (x is Adult) where (x is Child) {}`);
  accepted(`${ADULT}type Teen = { age: uint8 } where this.age < 20; function f(x: { age: uint8 }) where (x is Adult) where (x is Teen) {}`);
  // The test is evaluated again wherever it is written, so it is no certain one.
  accepted(`${ADULT}function f(x: Adult) where (x is Adult) {}`);
  accepted(`${ADULT}function f(x: { age: uint8 }) where !(x is Adult) where x.age < 13 {}`);
});

test('only what a check has read of a value counts', () => {
  // The check of an instance of a class or an interface reads none of its members.
  const held = `${ADULT}class C { a: Adult = { age: 20 }; } `;
  expect(evaluated(`${held}function f(c: C) where c.a.age < 13 { return c.a.age; } const c = new C(); c.a.age = 5; String(f(c));`)).toBe('5');
  accepted(`${ADULT}interface I { a: Adult; } function f(o: I) where o.a.age < 13 {}`);
  // Storage of a type whose values cannot change holds each of them to it.
  refused(`${SMALL}class C { n: Small = 0; } function f(c: C) where c.n > 100 {}`);
  accepted(`${SMALL}class C { n: Small = 0; } function f(c: C) where c.n > 5 {}`);
  // The receiver of a method is not checked, and no refinement of it is.
  accepted(`${ADULT}class C { a: Adult = { age: 20 }; m() where this.a.age < 13 {} }`);
  refused(`${SMALL}class C { n: Small = 0; m() where this.n > 100 {} }`);
});

test('what runs after a check ends what it found of a value that can change', () => {
  // A store in a clause.
  const young = 'const v: any = { age: 20 }; String(f(v));';
  expect(evaluated(`${ADULT}function f(a: Adult) where (a.age = 5, true) where a.age < 13 { return a.age; } ${young}`)).toBe('5');
  accepted(`${ADULT}function f(a: { age: uint8 }, b: { age: uint8 }) where a is Adult where (b.age = 5, true) where a.age < 13 {}`);
  // A store or a call in the default of a later parameter.
  accepted(`${ADULT}function f(a: Adult, b: any = (a.age = 5)) where a.age < 13 {}`);
  accepted(`${ADULT}function make(): uint8 { return 1; } function f(a: Adult, b: uint8 = make()) where a.age < 13 {}`);
  refused(`${ADULT}function f(a: Adult, b: uint8 = 5) where a.age < 13 {}`);
  // The default runs before the check of its own parameter.
  refused(`${ADULT}function make(): any { return { age: 20 }; } function f(a: Adult = make()) where a.age < 13 {}`);
  // What a pattern reads.
  accepted(`${ADULT}function f(a: Adult, { b }: { b: uint8 }) where a.age < 13 {}`);
  // A member keeps what a test of the whole value found of it as long.
  const three = 'type Three = { v: uint8 } where this is { v: 3 }; function make(): uint8 { return 1; } ';
  accepted(`${three}function f(x: Three, y: uint8 = make()) where x.v === 4 {}`);
  accepted(`${three}function f(x: Three, y: uint8 = make()) where x.v === 3 {}`);
  accepted(`${three}function f(x: Three): uint8 where if (x.v === 4) { return > 1 } { x.v = 4; return 2; }`);
  // The body, before the clauses that name the result.
  expect(evaluated(`${ADULT}function f(a: Adult): uint8 where a.age < 13 || return > 3 { a.age = 5; return a.age; } ${young}`)).toBe('5');
  // A value that cannot change keeps what was found of it.
  refused(`${SMALL}function make(): uint8 { return 1; } function f(x: Small, y: uint8 = make()) where x > 100 {}`);
});

test('a result is judged by the type the declaration writes for it', () => {
  refused(`${ADULT}function f(a: Adult): Adult where return.age < 13 { a.age = 5; return a; }`);
  // A type that is only inferred promises nothing.
  accepted(`${ADULT}function f(a: Adult) where return.age < 13 { a.age = 5; return a; }`);
});

test('a name reads as it does where the refinement is written', () => {
  const low = 'const LIMIT = 30; type Low = uint8 where this < LIMIT; ';
  refused(`${low}function f(x: Low) where x > 40 {}`);
  accepted(`${low}function f(x: Low) where x > 20 {}`);
  accepted(`${low}function g() { const LIMIT = 10; function f(x: Low) where x > 20 {} }`);
  accepted(`${low}function g() { const LIMIT = 10; type T = Low where this > 20; }`);
  accepted(`${low}function f(x: Low, LIMIT: uint8) where LIMIT < 5 where x > 20 {}`);
  accepted(`${low}type High = uint8 where this > 20; function f(x: Low & High) {} function g() { const LIMIT = 10; f(25); }`);
});

test('a type that refers to itself is read once along a path', () => {
  const list = "type List = { head: uint8, tail: List | null } where this.tail === null || this.tail.head > this.head; ";
  accepted(`${list}function f(l: List) where l.tail !== null where l.tail.head < 200 {}`);
  refused(`${list}function f(l: List) where l.tail !== null where l.tail.head === 0 {}`);
  accepted(`${list}function f(l: List) where l.tail !== null where l.tail.tail !== null where l.tail.tail.head > 3 {}`);
});

test('a refusal is of the checks that run', async () => {
  // The boundary refuses each value that the clauses were judged without.
  const source = `${ADULT}async function f(a: Adult): Promise.<Adult> where return.age > 20 { a.age = 5; return a; }`;
  expect((await settledAfterJobs(`${source} f({ age: 30 }).then(() => { globalThis.settled = 'kept'; }, (e) => { globalThis.settled = e.constructor.name; });`))).toContain('TypeError');
});

// Generate the seeded sequence once. Each pair of declarations is checked
// independently, so a failing case can be rerun by name.
function* refinementCases() {
  let state = 7;
  const random = (n: number): number => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 16) % n;
  };
  const pick = <T,>(items: readonly T[]): T => items[random(items.length)]!;
  type Value = { k: string, v: number, w: number };
  type Clause = { text: (place: string) => string, holds: (value: Value) => boolean };
  const compare: Record<string, (a: number, b: number) => boolean> = {
    '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '===': (a, b) => a === b, '!==': (a, b) => a !== b,
  };
  const atom = (): Clause => {
    const op = pick(Object.keys(compare));
    const place = pick(['v', 'w'] as const);
    const limit = pick([3, 5, 8]);
    return pick<() => Clause>([
      () => ({ text: (x) => `${x}.${place} ${op} ${limit}`, holds: (value) => compare[op]!(value[place], limit) }),
      () => ({ text: (x) => `${x}.v ${op} ${x}.w`, holds: ({ v, w }) => compare[op]!(v, w) }),
      () => ({ text: (x) => `${x}.k ${op === '!==' ? op : '==='} 'a'`, holds: ({ k }) => (k === 'a') === (op !== '!==') }),
      () => ({ text: (x) => `${x} is { ${place}: ${limit} }`, holds: (value) => value[place] === limit }),
      () => ({ text: (x) => `${x} is { k: 'a', ${place}: ${limit} }`, holds: (value) => value.k === 'a' && value[place] === limit }),
    ])();
  };
  const clause = (): Clause => {
    const [a, b, c] = [atom(), atom(), atom()];
    return pick<() => Clause>([
      () => a,
      () => a,
      () => a,
      () => ({ text: (x) => `${a.text(x)} || ${b.text(x)}`, holds: (value) => a.holds(value) || b.holds(value) }),
      () => ({ text: (x) => `(${a.text(x)} ? ${b.text(x)} : ${c.text(x)})`, holds: (value) => (a.holds(value) ? b : c).holds(value) }),
    ])();
  };
  // Three values between the bounds and beside them stand for every order of two members.
  const numbers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 255];
  const values = ['a', 'b'].flatMap((k) => numbers.flatMap((v) => numbers.map((w) => ({ k, v, w }))));
  const base = "{ k: 'a' | 'b', v: uint8, w: uint8 }";
  const where = (clauses: readonly Clause[], place: string): string => clauses.map(({ text }) => ` where ${text(place)}`).join('');
  for (let n = 0; n < 24; n += 1) {
    const [first, second] = [Array.from({ length: 2 }, clause), Array.from({ length: 2 + random(2) }, clause)];
    const satisfiable = values.some((value) => [...first, ...second].every(({ holds }) => holds(value)));
    const a = `type A = ${base}${where(first, 'this')}; `;
    const [refined, tested] = [`type T = ${base}${where([...first, ...second], 'this')};`, `type T = ${base}${where([...second, ...first], 'this')};`];
    const forms = [
      [refined, `${a}type B = A${where(second, 'this')};`],
      [refined, `${a}function f(x: A)${where(second, 'x')} {}`],
      [refined, `${a}function f(o: { x: A })${where(second, 'o.x')} {}`],
      [refined, `${a}interface I { m(): A${where(second, 'return')}; }`],
      [tested, `${a}function f(x: ${base})${where(second, 'x')} where (x is A) {}`],
      [refined, `${a}type B = ${base}${where(second, 'this')}; type T = A & B;`],
    ] as const;
    for (const index of [n % forms.length, (n + 3) % forms.length]) {
      const [whole, divided] = forms[index]!;
      yield { sequence: n + 1, form: index + 1, satisfiable, whole, divided };
    }
  }
}

test.each([...refinementCases()])('exhaustive search over refinement sequence $sequence, declaration form $form', ({ satisfiable, whole, divided }) => {
  if (satisfiable) {
    // A test that the clauses settle can be refused, but no value is.
    expect(messageOf(observeScript(divided)), divided).not.toMatch(/no value/);
    return;
  }
  // The search found no witness. Both spellings must fail before execution,
  // even if the divided form reports the conflict at an intersection.
  for (const source of [whole, divided]) {
    const observed = observeScript(source);
    expect(observed, source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
    expect(['rt-impossible-test', 'rt-empty-intersection'], source).toContain(observed.diagnostic?.rule);
  }
});

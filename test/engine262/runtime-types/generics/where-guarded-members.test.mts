import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: an operand of `&&`, `||` or a conditional is read under
 * the facts of the test before it, in a clause as anywhere else. So one part of
 * a clause guards what another reads, however deep the read goes, and what
 * nothing guards is refused.
 */
const refused = (source: string, rule: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
const P = 'type P = { n: uint8, s: string, t: [uint8, { v: uint8 }], l: [].<{ v: uint8 }>, q: { r: { n: uint8 } } }; ';
const VALUE = "{ n: 5, s: 'abc', t: [5, { v: 5 }], l: [{ v: 5 }], q: { r: { n: 5 } } }";
/** What a clause reads of a value that is there, each true of the value above. */
const reads = [
  (x: string) => `${x}.n > 3`,
  (x: string) => `${x}.q.r.n > 3`,
  (x: string) => `${x}.q.r is { n: 5 }`,
  (x: string) => `!(${x}.q is { r: { n: 6 } })`,
  (x: string) => `${x}.n is 1..<9`,
  (x: string) => `${x}.s.length > 2`,
  (x: string) => `${x}.t[0] > 3`,
  (x: string) => `${x}.t[1].v > 3`,
  (x: string) => `${x}.t[1] is { v: 5 }`,
  (x: string) => `${x}.l[0].v > 3`,
  (x: string) => `${x}.q.r.n < ${x}.n + 1`,
  (x: string) => `(${x}.q.r.n > 3 ? ${x}.s.length > 2 : ${x}.t[1].v > 9)`,
  (x: string) => `match (${x}.q.r) { when { n: 5 }: ${x}.n > 3; when _: false; }`,
];
/** What lets a clause read it, with the other alternative of the value. */
const guards: readonly (readonly [string, (x: string, read: string) => string])[] = [
  ['P | null', (x, read) => `${x} !== null && ${read}`],
  ['P | null', (x, read) => `${x} === null || ${read}`],
  ['P | null', (x, read) => `(!(${x} === null) && ${read})`],
  ['P | null', (x, read) => `(${x} !== null ? ${read} : true)`],
  ['P | null', (x, read) => `if (${x} !== null) { ${read} }`],
  ['P | null', (x, read) => `if (${x} === null) { true } else { ${read} }`],
  ['P | null', (x, read) => `match (${x}) { when null: false; when _: ${read}; }`],
  ['P | string', (x, read) => `typeof ${x} === 'string' || ${read}`],
  ['P | undefined', (x, read) => `${x} !== undefined && ${read}`],
  ['P | uint8', (x, read) => `!(${x} is uint8) && ${read}`],
];
const positions: readonly (readonly [string, (type: string, clause: (x: string) => string) => string])[] = [
  ['a parameter', (type, clause) => `function f(x: ${type}) where ${clause('x')} { return 'held'; } const v: P = ${VALUE}; f(v);`],
  ['a member of a parameter', (type, clause) => `function f(o: { x: ${type} }) where ${clause('o.x')} { return 'held'; } const o: { x: ${type} } = { x: ${VALUE} }; f(o);`],
  ['a refinement', (type, clause) => `type W = { x: ${type} } where ${clause('this.x')}; const o: { x: ${type} } = { x: ${VALUE} }; const a: any = o; const w: W = a; 'held';`],
  ['a receiver', (type, clause) => `class K { x: ${type} = ${VALUE}; m() where ${clause('this.x')} { return 'held'; } } new K().m();`],
  ['a result', (type, clause) => `function f(v: ${type}): ${type} where ${clause('return')} { return v; } const v: P = ${VALUE}; f(v) === v ? 'held' : 'other';`],
];

test('a part of a clause guards what another part reads', () => {
  guards.forEach(([type, guard], g) => {
    reads.forEach((read, r) => {
      // Each guard with each read, the positions in turn.
      const [name, position] = positions[(g + r) % positions.length]!;
      const source = P + position(type, (x) => guard(x, read(x)));
      expect(evaluated(source), `${name}: ${source.slice(P.length)}`).toBe('held');
    });
  });
});

test('a read that nothing guards is refused', () => {
  for (const [name, position] of positions) {
    for (const read of reads.slice(1)) {
      const source = P + position('P | null', read);
      expect(observeScript(source), `${name}: ${source.slice(P.length)}`).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-undeclared-member-use' } });
    }
  }
  // A guard reaches its own operand alone, and one that is ruled out guards nothing.
  refused(`${P}function f(x: P | null) where x === null || x.q.r.n > 3 where x.t[0] > 3 {}`, 'rt-undeclared-member-use');
  refused(`${P}function f(x: P | null) where (x !== null && x.n > 3) || x.t[0] > 3 {}`, 'rt-undeclared-member-use');
  refused(`${P}function f(x: P | null) where x === null && x.q.r.n > 3 {}`, 'rt-property-receiver');
});

test('what a guarded part gets wrong is reported', () => {
  refused(`${P}function f(x: P | null) where x !== null && x.q.r.n > 300 {}`, 'rt-numeric-range');
  refused(`${P}function f(x: P | null) where x !== null && x.t[5] > 3 {}`, 'rt-index-signature');
  refused(`${P}function f(x: P | null) where x !== null && x.q.r.n > 'a' {}`, 'rt-conversion-protocol');
  refused(`${P}function f(x: P | null) where x !== null && x.q.r.n > 9 where x.q.r.n < 3 {}`, 'rt-impossible-test');
  accepted(`${P}function f(x: P | null) where x !== null && x.q.r.n > 9 where x.q.r.n < 30 {}`);
});

test('a guard and what it guards are read together with the clauses after them', () => {
  refused(`${P}function f(x: P | null) where x === null || x.q.r.n > 9 where x !== null && x.q.r.n < 3 {}`, 'rt-impossible-test');
  accepted(`${P}function f(x: P | null) where x === null || x.q.r.n > 9 where x !== null && x.q.r.n < 30 {}`);
  // A value found under a test that leaves another alternative is known of still.
  refused(`${P}function f(x: P | null) where x === null || x.n > 1 where !(x is { n: 3 }) || 1 > x.n {}`, 'rt-impossible-test');
  accepted(`${P}function f(x: P | null) where x === null || x.n > 1 where !(x is { n: 3 }) || x.s.length > 2 {}`);
  refused('type A = { a: uint8 }; type B = { b: uint8 }; function f(x: A | B) where x is B || x.a > 1 where !(x is { a: 3 }) || 1 > x.a {}', 'rt-impossible-test');
});

test('a test finds an object as it is now where a call can have written what an earlier one found', () => {
  const CALL = 'type O = { a: uint8, b: uint8 }; function g(v: any): boolean { return true; } ';
  accepted(`${CALL}function f(y: O | null) where (y !== null && y is { a: 3 }) || (g(1) && y === null) where y is { a: 5 } && g(y.a) {}`);
  accepted(`${CALL}function f(y: O | null) where y === null || y is { a: 3 } where g(1) where y is { a: 5 } && y.b > 3 {}`);
  // No call between them, and the tests are of one object.
  refused(`${CALL}function f(y: O | null) where y === null || y is { a: 3 } where y is { a: 5 } && y.b > 3 {}`, 'rt-impossible-test');
});

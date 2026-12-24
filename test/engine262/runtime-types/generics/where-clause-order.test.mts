import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: once a clause has been judged, the clauses of its
 * sequence so far are read again in the order written, each under the facts
 * then held. So a clause that settles a test an earlier one left open brings
 * back what that test guards, and clauses no value satisfies together are
 * refused in whichever order they come.
 */
const messageOf = (observed: ReturnType<typeof observeScript>): string => {
  const value = observed.completion.Value as { properties?: Iterable<[{ stringValue?(): string }, { Value?: { stringValue?(): string } }]> } | undefined;
  for (const [key, descriptor] of value?.properties ?? []) if (key?.stringValue?.() === 'message') return descriptor?.Value?.stringValue?.() ?? '';
  return '';
};
const together = 'no value satisfies it together with the clauses before it';
/** Refused where `last` is written, for what the clauses before it say. */
const refusedAt = (source: string, last: string): void => {
  const observed = observeScript(source);
  expect(observed, source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-impossible-test' } });
  expect(messageOf(observed)).toContain(`"${last}" can never succeed: ${together}`);
};
const refused = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
const orders = <T,>(items: readonly T[]): T[][] => (items.length < 2 ? [[...items]]
  : items.flatMap((item, index) => orders([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest])));
const alias = (base: string, clauses: readonly string[]): string => `type T = ${base} ${clauses.map((clause) => `where ${clause}`).join(' ')};`;

const RECORD = "{ k: 'a' | 'b', v: uint8, w: uint8 }";

test('a later clause that picks a branch brings back what the branch says', () => {
  refusedAt(alias(RECORD, ["if (this.k === 'a') { this.v > 10 } else { this.v < 5 }", "this.k === 'a'", 'this.v < 3']), 'where this.v < 3');
  // Its neighbours, which the first clause's branch leaves a value.
  accepted(alias(RECORD, ["if (this.k === 'a') { this.v > 10 } else { this.v < 5 }", "this.k === 'a'", 'this.v < 30']));
  accepted(alias(RECORD, ["if (this.k === 'a') { this.v > 10 } else { this.v < 5 }", "this.k === 'b'", 'this.v < 3']));
});

test('the clause that can no longer hold is the related location', () => {
  const source = "function f(k: 'a' | 'b', v: uint8) where (k === 'a' ? v > 10 : v < 5) where k === 'a' where v < 3 { return v; }";
  const observed = observeScript(source);
  const start = (text: string) => source.indexOf(text);
  expect(observed).toMatchObject({
    bodyEntered: false,
    errorClass: 'StaticTypeError',
    diagnostic: {
      rule: 'rt-impossible-test',
      location: { start: start('where v < 3') },
      related: [{ role: 'origin', start: start("where (k === 'a'") }],
    },
  });
  expect(messageOf(observed)).toContain(`${together}, "where (k === 'a' ? v > 10 : v < 5)" among them`);
});

test('every form of a conditional clause is refused in every order', () => {
  const facts = ["this.k === 'a'", 'this.v < 3'];
  for (const clause of [
    "if (this.k === 'a') { this.v > 10 } else { this.v < 5 }",
    "if (this.k === 'a') { this.v > 10 }",
    "if (this.k === 'b') { this.v < 5 } else { if (this.w > 5) { this.v > 100 } else { this.v > 10 } }",
    "this.k === 'a' ? this.v > 10 : this.v < 5",
    "this.k !== 'a' || this.v > 10",
    "!(this.k === 'a' && this.v < 5)",
    "match (this.k) { when 'a': this.v > 10; when 'b': this.v < 5 }",
    "match (this.k) { when 'b': this.v < 5; default: this.v > 10 }",
    "(this.k === 'a') === (this.v > 10)",
    "(this.v > 10) == (this.k === 'a')",
    "(this.k === 'b') !== (this.v > 10)",
  ]) {
    for (const order of orders([clause, ...facts])) refused(alias(RECORD, order));
  }
});

test('a disjunction over two places loses the operand the facts rule out', () => {
  for (const order of orders(['this.v > 10 || this.w > 10', 'this.v < 5', 'this.w < 5'])) refused(alias(RECORD, order));
  accepted(alias(RECORD, ['this.v > 10 || this.w > 10', 'this.v < 5', 'this.w < 50']));
});

test('a bound and a pattern are refused in either order', () => {
  for (const [base, first, second] of [
    ['uint8', 'this > 5', 'this is 3'],
    ['uint8', 'this > 5', 'match (this) { when 1: true; when 3: true }'],
    ['[uint8, uint8]', 'this[0] > 5', 'this is [3, 1]'],
    ['{ v: uint8 }', 'this.v > 5', 'this is { v: 3 }'],
    ['string', 'this.length > 3', "this === 'ab'"],
    ['string', "this > 'm'", "this === 'ab'"],
    ['bigint', 'this > 5n', 'this === 3n'],
    ['{ v: bigint }', 'this.v > 5n', 'this is { v: 3n }'],
  ] as const) {
    refused(alias(base, [first, second]));
    refused(alias(base, [second, first]));
  }
  accepted(alias('uint8', ['this > 5', 'match (this) { when 10: true; when 30: true }']));
  // Read again, a clause with a part that a later one rules out still holds.
  accepted(alias('uint8', ['match (this) { when 1: true; when 30: true }', 'this > 5']));
  accepted(alias('string', ['this.length > 1', "this === 'ab'"]));
});

test('a member holds what is known of it and of the value it is a member of', () => {
  for (const [base, first, second] of [
    ['{ v: uint8 }', 'this.v === 4', 'this is { v: 3 }'],
    ["{ k: 'a' | 'b', v: uint8 }", "this.k === 'a'", "this is { k: 'b' }"],
    ['{ q: { v: uint8 } }', 'this.q.v === 4', 'this is { q: { v: 3 } }'],
    ['[uint8, uint8]', 'this[0] === 4', 'this is [3, 1]'],
    ["{ s: { t: 'a', x: uint8 } | { t: 'b', y: string } }", "this.s.t === 'a'", "this.s is { t: 'b' }"],
  ] as const) {
    refused(alias(base, [first, second]));
    refused(alias(base, [second, first]));
  }
  // The literal is the same value in both tests, whichever numeric type reads it.
  for (const type of ['uint8', 'number', 'float32', 'float128', 'decimal64', 'rational64', 'complex64', 'bigint']) {
    const n = (value: number) => (type === 'bigint' ? `${value}n` : String(value));
    for (const value of [0, 3]) accepted(alias(`{ v: ${type} }`, [`this.v === ${n(value)}`, `this is { v: ${n(value)} }`]));
    for (const order of orders([`this.v === ${n(4)}`, `this is { v: ${n(3)} }`])) refused(alias(`{ v: ${type} }`, order));
  }
  refused('class C { v: uint8 = 0; } function f(p: C) where p.v === 3 where p is { v: 4 } {}');
  refused('interface I { v: uint8; } function f(p: I) where p.v === 3 where p is { v: 4 } {}');
});

test('a clause that some member of a union satisfies is not ruled out', () => {
  // `{ p: { v: 3, k: 'b' }, b: true }` satisfies all three.
  const clauses = ["this.p.k !== 'a'", "(this.p is { v: 3, k: 'a' }) || this.b", 'this.p is { v: 3 }'];
  for (const order of orders(clauses)) accepted(alias("{ p: { v: uint8, k: 'a' | 'b' }, b: boolean }", order));
  for (const order of orders([...clauses, '!this.b'])) refused(alias("{ p: { v: uint8, k: 'a' | 'b' }, b: boolean }", order));
});

test('the tests of an object settle one another', () => {
  for (const [base, first, second] of [
    ['{ v: uint8 | null }', 'this is { v: uint8 }', 'this is { v: null }'],
    [RECORD, 'this is { v: 3 }', "this is { v: 4, k: 'a' }"],
    [RECORD, 'this is { v: 3 }', '!(this is { v: 3 })'],
    [RECORD, 'this is { v: 5 }', 'match (this) { when { v: 3 }: true; when { v: 4 }: true }'],
    [`{ p: ${RECORD} }`, "this.p is { k: 'a' }", "this is { p: { k: 'b' } }"],
    ['{ v: number }', 'this is { v: 0 }', 'this is { v: -0 }'],
    ['[string, uint8]', "this is ['ab', 3]", "this is ['ab', 4]"],
    // The literal is of the type that the alternative the pattern asks for declares.
    ["({ k: 'a', v: uint8 } | { k: 'b', v: int32 })", "this is { k: 'a' }", "this is { k: 'b', v: 3 }"],
    // So do tests of which the declared type rules one out, or both.
    ["{ k: 'a', v: uint8 }", "this is { k: 'a' }", "this is { k: 'b' }"],
    ["{ k: 'a', v: uint8 }", "this is { k: 'b' }", "this is { k: 'c' }"],
    ["{ k: 'a', v: uint8 }", "this is { k: 'a' }", "!(this is { k: 'a' })"],
  ] as const) {
    refused(alias(base, [first, second]));
    refused(alias(base, [second, first]));
  }
  accepted(alias(RECORD, ['this is { v: 3 }', "this is { k: 'a' }"]));
  accepted(alias("({ k: 'a', v: uint8 } | { k: 'b', v: int32 })", ["this is { k: 'b' }", "this is { k: 'b', v: 3 }"]));
  accepted(alias(RECORD, ['!(this is { v: 3 })', 'this is { v: 4 }']));
  accepted(alias(RECORD, ['this is { v: 3 } || this is { v: 4 }', 'this is { v: 4 }']));
  accepted(alias('[string, uint8]', ["this is ['ab', uint8]", 'this is [string, 4]']));
  // The declared type was checked when the value arrived, and not since.
  accepted('function f(p: { v: 3 }) where p is { v: 4 } {}');
  accepted('function f(p: { v: 3, k: uint8 }) where p is { v: 4 } where p is { v: 4, k: 1 } {}');
  const I = 'interface I { v: 3; k: uint8; } function f(p: I) where p is { v: 4 } where p is { k: 1 }';
  accepted(`${I} {}`);
  refused(`${I} where p is { k: 2 } {}`);
  // The object can change between two tests in a body, and where a clause may write it.
  accepted('function f(o: { v: uint8 }) { if (o is { v: 3 }) { if (o is { v: 4 }) { return 1; } } }');
  const set = 'function set(q: { v: uint8 }): boolean { q.v = 4; return true; } const o: { v: uint8 } = { v: 3 }; ';
  expect(evaluated(`${set}function f(p: { v: uint8 }, q: { v: uint8 }) where p is { v: 3 } where set(q) where p is { v: 4 } { return p.v; } String(f(o, o));`)).toBe('4');
});

test('a test of an object reads what is known of its members', () => {
  for (const [base, first, second] of [
    [RECORD, 'this.v === 3', '!(this is { v: 3 })'],
    [RECORD, "this.k !== 'a'", "!(this is { k: 'b' })"],
    ['{ v: uint8 | null }', 'this.v !== null', '!(this is { v: uint8 })'],
    ['{ v?: uint8 }', 'this.v !== undefined', '!(this is { v: uint8 })'],
    ['{ q: { v: uint8 } }', 'this.q.v === 3', '!(this is { q: { v: 3 } })'],
    ['[string, uint8]', "this[0] === 'ab'", "!(this is ['ab', uint8])"],
  ] as const) {
    refused(alias(base, [first, second]));
    refused(alias(base, [second, first]));
  }
  for (const order of orders(['this is { v: 3 }', "this.k === 'a'", "!(this is { v: 3, k: 'a' })"])) refused(alias(RECORD, order));
  // What the test asks beyond what is known leaves it open.
  accepted(alias(RECORD, ['this.v === 3', "!(this is { v: 3, k: 'a' })"]));
  accepted(alias(RECORD, ['this is { v: 3 }', "this.k === 'a'", "!(this is { v: 4, k: 'a' })"]));
  accepted(alias('{ v?: uint8 }', ['this.v === undefined', '!(this is { v: uint8 })']));
  // `===` finds both zeros equal, and a literal type is one of them.
  accepted(alias('{ v: number }', ['this.v === 0', '!(this is { v: 0 })']));
});

test('a class and an interface are read by their members too', () => {
  const C = 'class C { v: uint8 = 3; k: uint8 = 1; } ';
  const f = (declaration: string, clauses: readonly string[]) => `${declaration}function f(p: C) ${clauses.map((clause) => `where ${clause}`).join(' ')} {}`;
  for (const declaration of [C, 'interface C { v: uint8; k: uint8; } ']) {
    for (const clauses of [
      ['p is { v: 3 }', 'p is { v: 4 }'],
      ['p is { v: 3 }', '!(p is { v: 3 })'],
      ['p.v === 3', '!(p is { v: 3 })'],
      ['p is { v: 3 }', 'p.k === 1', '!(p is { v: 3, k: 1 })'],
    ]) {
      for (const order of orders(clauses)) refused(f(declaration, order));
    }
    accepted(f(declaration, ['p is { v: 3 }', 'p is { k: 1 }', '!(p is { v: 3, k: 2 })']));
    accepted(f(declaration, ['p.k === 1', 'p is { v: 3 } || p is { v: 4 }']));
    refused(f(declaration, ['p.k === 1', 'p is { v: 3, k: 2 } || p is { v: 4, k: 3 }']));
    refused(`${declaration}function f(p: { q: C }) where p is { q: { v: 3 } } where p is { q: { v: 4 } } {}`);
    refused(`${declaration}function f(p: { q: C }) where p.q is { v: 3 } where p is { q: { v: 4 } } {}`);
  }
  const set = `${C}function set(q: C): boolean { q.v = 4; return true; } const c = new C(); `;
  expect(evaluated(`${set}function f(p: C, q: C) where p is { v: 3 } where set(q) where p is { v: 4 } { return p.v; } String(f(c, c));`)).toBe('4');
  expect(evaluated(`${set}function f(p: C, q: C) where p.v === 3 where set(q) where !(p is { v: 3 }) { return p.v; } String(f(c, c));`)).toBe('4');
});

test('a member keeps its own facts where the value it belongs to has alternatives', () => {
  // The first clause leaves `p` as `{ k: 'b' }` or as it was declared.
  const f = (clauses: readonly string[]) => `function f(p: { k: 'a' | 'b' }, w: uint8) ${clauses.map((clause) => `where ${clause}`).join(' ')} {}`;
  const first = "(p is { k: 'b' } ? w > 5 : p.k !== 'a')";
  for (const order of orders([first, "p.k === 'a'"])) refused(f(order));
  accepted(f([first, "p.k === 'b'", 'w > 7']));
});

test('a comparison of two tests establishes the other where the facts settle one', () => {
  const biconditional = "(k === 'a') === (v !== undefined)";
  const f = (clauses: readonly string[]) => `function f(k: 'a' | 'b', v: uint8 | undefined) ${clauses.map((clause) => `where ${clause}`).join(' ')} { return 1; }`;
  for (const order of orders([biconditional, "k === 'a'", 'v === undefined'])) refused(f(order));
  accepted(f([biconditional, "k === 'a'", 'v !== undefined']));
  accepted(f([biconditional, "k === 'b'", 'v === undefined']));
  // The side the facts settle is a question with a constant answer; the other decides.
  accepted(f(["k === 'a'", biconditional]));
  // Where the facts settle neither, the comparison establishes nothing.
  accepted("type T = { k: 'a' | 'b', v: uint8 } where (this.k === 'a') === (this.v > 10) where this.v < 200;");
  refused("function f(v: number, k: 'a' | 'b') where Number.isInteger(v) === (k === 'a') where Number.isInteger(v) where k === 'b' {}");
});

test('one clause is read again too', () => {
  refusedAt(alias(RECORD, ["(this.k === 'a' ? this.v > 10 : this.v < 5) && this.k === 'a' && this.v < 3"]), "where (this.k === 'a' ? this.v > 10 : this.v < 5) && this.k === 'a' && this.v < 3");
  accepted(alias(RECORD, ["(this.k === 'a' ? this.v > 10 : this.v < 5) && this.k === 'a' && this.v < 30"]));
});

test('a reading adds no fact to the clauses after it', () => {
  // Read again, the first clause bounds `this.v` below by 10. The last clause
  // is judged under what the clauses establish in order, and is no dead test.
  accepted(alias(RECORD, ["if (this.k === 'a') { this.v > 10 } else { this.v < 5 }", "this.k === 'a'", 'this.v > 5']));
});

test('the readings are bounded by the clauses of the sequence', () => {
  // Each reading takes one value from the top of `w`; `w = 2` satisfies both.
  for (const type of ['uint8', 'int32', 'bigint']) {
    const n = (value: number) => (type === 'bigint' ? `${value}n` : String(value));
    const step = `type Step = { v: ${type}, w: ${type} } where (this.w !== ${n(5)} ? this.v < this.w : this.v < ${n(2)}) where if (this.w !== ${n(2)}) { this.v >= this.w };`;
    expect(evaluated(`${step} const s: Step = { v: ${n(1)}, w: ${n(2)} }; String(s.w);`)).toBe('2');
  }
});

test('a clause that explicit constants keep from holding is no part of the sequence', () => {
  accepted('type T = uint8 where this > 5 where false;');
  accepted('type T = uint8 where false where this > 5;');
  accepted('type T = uint8 where if (this > 5) { false } else { false };');
  // One branch is still a possibility.
  refused('type T = { k: boolean, v: uint8 } where if (this.k) { false } else { this.v > 5 } where this.v < 3;');
});

test('a clause is read again only while no place it reads can have been written', () => {
  const bump = 'function bump(o: { n: uint8 }): boolean { o.n = 0; return true; } ';
  expect(evaluated(`${bump}function f(o: { n: uint8 }) where o.n > 5 where bump(o) where o.n < 3 { return o.n; } const o: { n: uint8 } = { n: 7 }; String(f(o));`)).toBe('0');
  expect(evaluated(`${bump}function f(o: { n: uint8 }, k: boolean) where (k ? o.n > 5 : o.n < 5) where k where bump(o) where o.n < 3 { return o.n; } const o: { n: uint8 } = { n: 7 }; String(f(o, true));`)).toBe('0');
  // So a compared test does not settle by what an object was before the call.
  const same = 'const o: { n: uint8 } = { n: 3 }; String(f(o, o, false));';
  for (const test of ['p is { n: 3 }', 'p.n === 3']) {
    expect(evaluated(`${bump}function f(p: { n: uint8 }, o: { n: uint8 }, b: boolean) where p is { n: 3 } where bump(o) where (${test}) === b where !b { return p.n; } ${same}`)).toBe('0');
  }
  refused(`${bump}function f(p: { n: uint8 }, o: { n: uint8 }, b: boolean) where bump(o) where p is { n: 3 } where (p is { n: 3 }) === b where !b { return p.n; }`);
  expect(evaluated('class C { n: uint8 = 3; bump(): boolean { this.n = 0; return true; } m(b: boolean) where this is { n: 3 } where this.bump() where (this is { n: 3 }) === b where !b { return this.n; } } String(new C().m(false));')).toBe('0');
  // A parameter the call cannot reach keeps its clauses.
  refused(`${bump}function f(o: { n: uint8 }, k: boolean, x: uint8) where (k ? x > 5 : x < 5) where bump(o) where k where x < 3 { return x; }`);
  // Nothing a dependent record type's predicate calls writes.
  refused('type T = { k: boolean, v: uint8 } where (this.k ? this.v > 5 : this.v < 5) where Math.abs(this.v) < 100 where this.k where this.v < 3;');
});

test('a store through another name ends what the clauses found of an object', () => {
  for (const [declared, type, value] of [
    ['', "{ v: uint8, k: 'a' | 'b' }", "{ v: 3, k: 'a' }"],
    ["class C { v: uint8 = 3; k: 'a' | 'b' = 'a'; } ", 'C', 'new C()'],
    ["interface I { v: uint8; k: 'a' | 'b'; } ", 'I', "{ v: 3, k: 'a' }"],
  ] as const) {
    // Both parameters lead to the one object.
    for (const [parameter, place, argument] of [[`x: ${type}`, 'x', 'o'], [`x: { p: ${type} }`, 'x.p', '{ p: o }']] as const) {
      const f = (clauses: readonly string[]) => `${declared}type Three = ${type} where this is { v: 3 }; function f(${parameter}, y: ${type}) `
        + `${clauses.map((clause) => `where ${clause.replaceAll('PLACE', place)}`).join(' ')} { return ${place}.v; } const o: ${type} = ${value}; String(f(${argument}, o));`;
      for (const [found, store, last, result] of [
        ['PLACE.v < 9', 'y.v = 15', 'PLACE.v >= 9', '15'],
        ['PLACE is { v: 3 }', 'y.v = 9', 'PLACE.v > 3', '9'],
        ['(PLACE is Three)', 'y.v = 9', 'PLACE.v !== 3', '9'],
        ["(PLACE is { v: 3, k: 'a' } || PLACE is { v: 4, k: 'a' })", "y.k = 'b'", "PLACE.k !== 'a'", '3'],
      ] as const) {
        expect(evaluated(f([found, `(${store}, true)`, last]))).toBe(result);
        refused(f([found, last, `(${store}, true)`]));
      }
    }
  }
});

test('what was found before a store rules out no alternative after it', () => {
  // The tag tells the two apart only until it is stored to.
  for (const declared of [
    "class P { k: 'a' | 'b' = 'b'; v: 1 | 2 = 1; } class Q { k: 'a' | 'b' = 'a'; v: 3 | 4 = 3; } const q = new Q();",
    "interface P { k: 'a' | 'b'; v: 1 | 2; } interface Q { k: 'a' | 'b'; v: 3 | 4; } const q: any = { k: 'a', v: 3 };",
  ]) {
    const f = (clauses: readonly string[]) => `${declared} function f(x: P | Q, o: any) where (x is P && x is { k: 'b' }) || (x is Q && x is { k: 'a' }) `
      + `${clauses.map((clause) => `where ${clause}`).join(' ')} { return x.v; } String(f(q, q));`;
    expect(evaluated(f(["(o.k = 'b', true)", "x is { k: 'b' }", 'x.v === 3']))).toBe('3');
    expect(evaluated(f(["(o.k = 'b', true)", 'x.v !== 4', "x is { k: 'b' }", 'x.v === 3']))).toBe('3');
    refused(f(["x is { k: 'b' }", 'x.v === 3']));
  }
});

test('a store leaves the value of the alternative it was found to be of', () => {
  for (const tag of ["x.k === 'a'", "x is { k: 'a' }", "x is { k: 'a', v: 3 }"]) {
    const f = (last: string) => "type A = { k: 'a', v: uint8 }; function f(x: A | { k: 'b', w: string }, y: A) "
      + `where ${tag} where (y.v = 9, true) where ${last} { return y.v; } const o: A = { k: 'a', v: 3 }; String(f(o, o));`;
    expect(evaluated(f('x.v > 3'))).toBe('9');
    refused(f("x.k === 'b'"));
  }
  // A tag that more than one of them can hold tells nothing once it may have been written.
  const loose = "type S0 = { k: 'a', v: 1 | 2 }; type S1 = { k: 'a' | 'b', v: 3 | 4 }; ";
  accepted(`${loose}function f(x: S0 | S1, o: any) where x is { k: 'b', v: 3 } where (o.v = 1, true) where x.k !== 'a' {}`);
  accepted(`${loose}function f(x: S0 | S1, o: any) where x is { k: 'b', v: 3 } where (o.k = 'a', true) where x.k !== 'b' {}`);
  refused(`${loose}function f(x: S0 | S1, o: any) where x is { k: 'b', v: 3 } where x.k !== 'b' {}`);
});

test('a call is judged after the stores of the clauses between', () => {
  for (const [declared, value] of [['class S { v: uint8 = 3; }', 'new S()'], ['interface S { v: uint8; }', '{ v: 3 }'], ['type S = { v: uint8 };', '{ v: 3 }']] as const) {
    const f = (store: string) => `${declared} function f(x: S | null, y: S) where x is { v: 3 } ${store} where x.v > 3 { return y.v; } function g(a: S) { return f(a, a); } const o: S = ${value}; String(g(o));`;
    expect(evaluated(f('where (y.v = 9, true)'))).toBe('9');
    refused(f(''));
  }
});

test('clauses that pair the members of an object are read together', () => {
  const P = '{ a: 1 | 2, b: 1 | 2, c: 1 | 2 }';
  const same = "(PLACE is { a: 1, b: 1 } || PLACE is { a: 2, b: 2 })";
  const crossed = "(PLACE is { a: 1, b: 2 } || PLACE is { a: 2, b: 1 })";
  for (const [declared, type] of [['', P], ['class S { a: 1 | 2 = 1; b: 1 | 2 = 1; c: 1 | 2 = 1; } ', 'S'], ['interface S { a: 1 | 2; b: 1 | 2; c: 1 | 2; } ', 'S']] as const) {
    const f = (clauses: readonly string[]) => `${declared}function f(x: ${type}) ${clauses.map((clause) => `where ${clause.replaceAll('PLACE', 'x')}`).join(' ')} {}`;
    refused(f([same, crossed]));
    refused(f([same, 'PLACE.a === 1', 'PLACE.b === 2']));
    refused(f(['PLACE.a === 1', 'PLACE.b === 2', same]));
    refused(f([same, '(PLACE is { c: 1 } || PLACE is { a: 1 })', crossed]));
    accepted(f([same, 'PLACE.a === 1', 'PLACE.c === 1']));
    accepted(f([same, 'PLACE.a === 1 || PLACE.c === 1', 'PLACE.b === 1']));
    accepted(f([same, '(PLACE is { c: 1 } || PLACE is { a: 1 })']));
  }
});

test('a test for a refinement can fail once a clause may have stored to the object', () => {
  for (const [declared, base, value] of [
    ['', '{ n: uint8 }', '{ n: (3 := uint8) }'],
    ['class C { n: uint8 = 3; } ', 'C', 'new C()'],
    ['interface I { n: uint8; } ', 'I', '{ n: (3 := uint8) }'],
  ] as const) {
    const f = (clauses: readonly string[], type = 'Low | null') => `${declared}type Low = ${base} where this.n < 9; function raise(o: any): boolean { o.n = (200 := uint8); return true; } `
      + `function f(x: ${type}, o: any) ${clauses.map((clause) => `where ${clause}`).join(' ')} {} const o: any = ${value}; String(f(o, o));`;
    // Both parameters lead to the one object, which the store leaves outside the refinement.
    for (const store of ['(o.n = (200 := uint8), true)', 'raise(o)']) {
      expect(evaluated(f([store, '!(x is Low)', 'x !== null']))).toBe('undefined');
      expect(evaluated(f([store, 'x === null || !(x is Low)']))).toBe('undefined');
      expect(evaluated(f(['x !== null', store, '!(x is Low)']))).toBe('undefined');
      expect(evaluated(f([store, '!(x is Low)'], 'Low'))).toBe('undefined');
      refused(f(['!(x is Low)', 'x !== null', store]));
      refused(f([store, '(x is Low)', '!(x is Low)']));
    }
  }
  // A value that cannot change is of the refinement whatever is stored.
  refused('type Small = uint8 where this < 10; function f(x: Small | null, o: any) where (o.v = 1, true) where !(x is Small) where x !== null {}');
});

test('a shared slot carries nothing from one clause to the next', () => {
  // #sec-shared-stability: another thread may write it between two reads.
  for (const [base, first, second] of [
    ['{ v: shared boolean, x: uint8 }', 'this is { v: true }', 'this is { v: false }'],
    ['{ v: shared boolean, x: uint8 }', 'this.v === false', 'this is { v: true }'],
    ['{ q: { v: shared boolean }, x: uint8 }', 'this is { q: { v: true } }', '!(this is { q: { v: true } })'],
  ] as const) {
    accepted(alias(base, [first, second]));
    refused(alias(base, [first, 'this.x > 5', second, 'this.x is 3']));
  }
  accepted('class S { v: shared boolean = true; m() where this is { v: true } where !(this is { v: true }) {} }');
  accepted('function f(p: { v: shared boolean }, b: boolean) where p is { v: true } where (p is { v: true }) === b where !b {}');
});

test('the body runs between the entry clauses and the result clauses', () => {
  // `x` is assigned, so a result clause reads it at its declared type.
  expect(evaluated('function f(x: uint8): uint8 where x > 5 where if (x < 3) { return > 1 } { x = 1; return 2; } String(f(7));')).toBe('2');
  expect(evaluated('function f(o: { n: uint8 }): uint8 where o.n > 5 where if (o.n < 3) { return > 1 } { o.n = 1; return 2; } String(f({ n: 7 }));')).toBe('2');
  // A parameter the body does not write is the one the entry clauses read.
  refused('function f(x: uint8): uint8 where if (return > 5) { x > 10 } else { x < 5 } where return > 5 where x < 3 { return 6; }');
  refused('function f(k: boolean): uint8 where (k ? return > 10 : return < 5) where k where return < 3 { return 0; }');
});

test('a test of a result reads its members as a test of a parameter does', () => {
  const record = "{ p: { v: int32, k: 'a' | 'b' } }";
  for (const [first, other, neighbour] of [
    ["PLACE.p.k === 'b'", "PLACE.p is { k: 'a' }", "PLACE.p is { k: 'b' }"],
    ["PLACE.p is { k: 'a' }", "PLACE.p.k === 'b'", 'PLACE.p.v === 3'],
    ["PLACE.p.k === 'b'", "PLACE is { p: { k: 'a' } }", "PLACE is { p: { v: 3 } }"],
    ['PLACE.p.v > 5', 'PLACE.p is { v: 3 }', 'PLACE.p is { v: 7 }'],
  ] as const) {
    const clauses = (last: string, place: string) => `where ${first.replace('PLACE', place)} where ${last.replace('PLACE', place)}`;
    const forms = [
      (last: string) => `interface I { m(o: ${record}): void ${clauses(last, 'o')}; }`,
      (last: string) => `interface I { m(o: uint8): ${record} ${clauses(last, 'return')}; }`,
      (last: string) => `function f(o: ${record}): ${record} ${clauses(last, 'return')} { return o; }`,
    ];
    for (const form of forms) {
      refused(form(other));
      accepted(form(neighbour));
    }
  }
});

test('the clauses around a declaration begin its sequence', () => {
  const outer = (inner: string) => `function outer<N: uint8, B: boolean>() where (B ? N > 100 : N > 50) { ${inner} }`;
  refusedAt(outer('function inner() where B where N < 80 {}'), 'where N < 80');
  accepted(outer('function inner() where B where N < 180 {}'));
  refusedAt('class C<N: uint8, B: boolean> where (B ? N > 100 : N > 50) { m() where B where N < 80 {} }', 'where N < 80');
  refused('class C<N: uint8, B: boolean> where (B ? N > 100 : N > 50) {} class C<const M, true> where M < 80 {}');
  accepted('class C<N: uint8, B: boolean> where (B ? N > 100 : N > 50) {} class C<const M, false> where M < 80 {}');
  // Each method is under the class's clauses and no other method's.
  accepted('class C<N: uint8> { m() where N > 10 {} n() where N < 5 {} }');
  // Clauses that leave no value are refused where they are written, and nowhere else.
  const contradiction = 'function outer<N: uint8, B: boolean>() where (B ? N > 100 : N > 50) where B where N < 80 { function inner() where N < 30 {} }';
  expect(observeScript(contradiction)).toMatchObject({ diagnostic: { rule: 'rt-impossible-test', location: { start: contradiction.indexOf('where N < 80') } } });
});

test('an obligation an application retains is judged in every form', () => {
  const unsatisfied = (source: string): void => {
    expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
  };
  const g = 'function g<M: uint8, K: boolean>() where (K ? M > 100 : M > 50) {} ';
  unsatisfied(`${g}function h<N: uint8, B: boolean>() where N < 80 where B { g.<N, B>(); }`);
  accepted(`${g}function h<N: uint8, B: boolean>() where N < 80 where !B { g.<N, B>(); }`);
  unsatisfied(`${g}function h<N: uint8>() where N < 80 { g.<N, true>(); }`);
  accepted(`${g}function h<N: uint8>() where N < 80 { g.<N, false>(); }`);
  unsatisfied("function g<K: 'a' | 'b'>() where K === 'a' {} function h<J: 'a' | 'b'>() where J === 'b' { g.<J>(); }");
  const V = 'type V<N: uint8, B: boolean> = [].<uint8> where (B ? N > 100 : N < 50) where B; ';
  unsatisfied(`${V}function h<M: uint8, C: boolean>() where M < 30 { let x: V.<M, C>; }`);
  unsatisfied(`${V}type U<M: uint8> = V.<M, true> where M < 30;`);
  accepted(`${V}type U<M: uint8> = V.<M, true> where M < 130;`);
  // The clause over the outer `x` says nothing of the inner one.
  accepted('function outer(x: uint8) where x > 10 { function g<N: uint8>() where N > 5 {} function inner<M: uint8>(x: uint8) where x < 5 where M > x { g.<M>(); } }');
});

test('an intersection, a specialization list and a pair of cases are judged alike', () => {
  const pair = "type A = { k: 'a' | 'b', x: uint8 } where (this.k === 'a' ? this.x > 10 : this.x < 5);";
  const empty = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-empty-intersection' } };
  expect(observeScript(`${pair} type B = { k: 'a' | 'b', x: uint8 } where this.k === 'a' where this.x < 5; type E = A & B;`)).toMatchObject(empty);
  expect(observeScript("type A = string where this === 'a'; type B = string where this === 'b'; type E = A & B;")).toMatchObject(empty);
  accepted(`${pair} type B = { k: 'a' | 'b', x: uint8 } where this.k === 'a' where this.x < 15; type E = A & B;`);
  // A list the owner's clauses leave no value is a standalone case.
  const owner = 'function f<N: uint8, B: boolean>() where (B ? N > 100 : N > 50) { return "owner"; } ';
  expect(evaluated(`${owner}function f<const M: uint8, true>() where M < 80 { return "case"; } f.<70, true>();`)).toBe('case');
  // Two cases no application satisfies together are two cases.
  const cases = 'function g<N: uint8, B: boolean>() { return "owner"; } function g<const M, const F>() where (F ? M > 100 : M > 50) { return "first"; } ';
  expect(evaluated(`${cases}function g<const K, const G>() where K < 80 where G { return "second"; } g.<120, true>();`)).toBe('first');
  expect(observeScript(`${cases}function g<const K, const G>() where K < 80 where !G { return "second"; }`)).toMatchObject({ diagnostic: { rule: 'rt-specialization-contract' } });
});

test('a call is judged at the types of its arguments under every clause', () => {
  const f = "function f(k: 'a' | 'b', x: uint8) where (k === 'a' ? x > 10 : x < 5) where x < 200 { return x; } type Low = uint8 where this < 8; ";
  const observed = observeScript(`${f}function g(v: Low) { return f('a', v); }`);
  expect(observed).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
  expect(messageOf(observed)).toContain('together with the other clauses');
  expect(evaluated(`${f}function g(v: Low, k: 'a' | 'b') { return f(k, v); } String(g(3, 'b'));`)).toBe('3');
  // A clause that calls a function is not judged there, though it runs between the others.
  const r = "class R { v: uint8 = 0; k: 'a' | 'b' = 'a'; } function toB(r: R): boolean { r.k = 'b'; return true; } const r = new R(); ";
  expect(evaluated(`${r}function g(p: R, o: R, b: boolean) where (p.k !== 'b') !== (p.v < 0) where toB(o) where p.k !== 'a' { return p.k; } g(r, r, true);`)).toBe('b');
});

test('a constant argument decides no clause after one that can store to what it reads', () => {
  expect(evaluated('function g(x: uint8) where (x = 5, true) where x > 4 { return x; } String(g(1));')).toBe('5');
  expect(evaluated('function g(x: uint8) where x < 3 where (x++, true) where x > 2 { return x; } String(g(2));')).toBe('3');
  expect(evaluated('function g(o: { n: uint8 }) where (o.n = 5, true) where o.n > 4 { return o.n; } String(g({ n: 1 }));')).toBe('5');
  expect(evaluated('function set(o: { n: uint8 }): boolean { o.n = 5; return true; } function g(o: { n: uint8 }) where set(o) where o.n > 4 { return o.n; } String(g({ n: 1 }));')).toBe('5');
  // Nor does the type of an argument.
  expect(evaluated('type Tiny = uint8 where this < 3; function g(x: uint8) where (x = 5, true) where x > 4 { return x; } function h(y: Tiny) { return g(y); } String(h(1));')).toBe('5');
  // A clause before the store is decided, and so is one that reads a primitive after a call.
  for (const source of [
    'function g(x: uint8) where x > 4 where (x = 5, true) { return x; } g(1);',
    'function set(o: { n: uint8 }): boolean { o.n = 5; return true; } function g(o: { n: uint8 }, x: uint8) where set(o) where x > 4 { return x; } g({ n: 1 }, 1);',
  ]) expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
});

test('generated sequences are refused as an exhaustive search answers', () => {
  let state = 20;
  const random = (n: number): number => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 16) % n;
  };
  const pick = <T,>(items: readonly T[]): T => items[random(items.length)]!;
  type Value = { k: string, v: number, w: number };
  type Clause = { text: string, holds: (value: Value) => boolean };
  const compare: Record<string, (a: number, b: number) => boolean> = {
    '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '===': (a, b) => a === b, '!==': (a, b) => a !== b,
  };
  const letterTest = (): Clause => {
    const letter = pick(['a', 'b']);
    return random(2) === 0 ? { text: `this.k === '${letter}'`, holds: ({ k }) => k === letter } : { text: `this.k !== '${letter}'`, holds: ({ k }) => k !== letter };
  };
  const bound = (): Clause => {
    const place = pick(['v', 'w'] as const);
    const op = pick(Object.keys(compare));
    const limit = pick([3, 5, 8]);
    return { text: `this.${place} ${op} ${limit}`, holds: (value) => compare[op]!(value[place], limit) };
  };
  const atom = (): Clause => (random(3) === 0 ? letterTest() : bound());
  const compound = (): Clause => {
    const [a, b, c] = [atom(), atom(), atom()];
    return pick<() => Clause>([
      () => ({ text: `${a.text} || ${b.text}`, holds: (value) => a.holds(value) || b.holds(value) }),
      () => ({ text: `(${a.text} ? ${b.text} : ${c.text})`, holds: (value) => (a.holds(value) ? b : c).holds(value) }),
      () => ({ text: `if (${a.text}) { ${b.text} } else { ${c.text} }`, holds: (value) => (a.holds(value) ? b : c).holds(value) }),
      () => ({ text: `if (${a.text}) { ${b.text} }`, holds: (value) => !a.holds(value) || b.holds(value) }),
      () => {
        const [first, second] = [letterTest(), bound()];
        return { text: `(${first.text}) === (${second.text})`, holds: (value) => first.holds(value) === second.holds(value) };
      },
    ])();
  };
  // One value below, at and above each bound stands for every value there.
  const numbers = [0, 2, 3, 4, 5, 6, 8, 9, 255];
  const values = ['a', 'b'].flatMap((k) => numbers.flatMap((v) => numbers.map((w) => ({ k, v, w }))));
  let contradictory = 0;
  for (let n = 0; n < 160; n += 1) {
    const clauses = [compound(), ...Array.from({ length: 2 + random(3) }, () => (random(4) === 0 ? compound() : atom()))];
    const source = alias(RECORD, clauses.map(({ text }) => text));
    const satisfiable = values.some((value) => clauses.every(({ holds }) => holds(value)));
    const observed = observeScript(source);
    if (satisfiable) expect(messageOf(observed), source).not.toContain(together);
    else {
      contradictory += 1;
      expect(observed, source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
    }
  }
  expect(contradictory).toBeGreaterThan(20);
});

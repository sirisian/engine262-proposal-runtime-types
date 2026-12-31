import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: within a clause sequence every test of an ordered place
 * by constants cuts one set of the values the place may hold, whatever the
 * ordered type (#sec-ordered-element-types) and however the test is spelled: an
 * ordered comparison, `===` or `==`, a literal pattern, a range pattern, a
 * `match` of either, or the truth of the place. Two places of one ordered type
 * are related whatever the type.
 */
interface OrderedCase {
  readonly type: string;
  readonly before?: string;
  /** Three constants of the type, in order. */
  readonly low: string;
  readonly middle: string;
  readonly high: string;
  /** Whether the type has no values but the three. */
  readonly closed?: boolean;
  /** Whether a range of the type's own constants is read. */
  readonly ranges?: boolean;
}
const fractional = (type: string): OrderedCase => ({ type, low: '1.5', middle: '2.5', high: '3.5' });
const cases: readonly OrderedCase[] = [
  { type: 'uint8', low: '2', middle: '5', high: '9' },
  { type: 'int64', low: '-3', middle: '9007199254740992', high: '9007199254740993' },
  { type: 'bigint', low: '-3n', middle: '5n', high: '100000000000000000000n' },
  ...['number', 'float16', 'float32', 'float64', 'float128', 'decimal32', 'decimal64', 'decimal128', 'rational64', 'rational.<bigint>'].map(fractional),
  // Constants that no binary float is, and that a binary float rounds.
  ...['number', 'float16', 'float32', 'float128', 'decimal64', 'rational64'].map((type) => ({ type, low: '0.1', middle: '0.2', high: '0.7' })),
  { type: 'string', low: "'b'", middle: "'m'", high: "'t'" },
  { type: '1 | 5 | 9', low: '1', middle: '5', high: '9', closed: true },
  { type: "'b' | 'm' | 't'", low: "'b'", middle: "'m'", high: "'t'", closed: true },
  { type: 'E', before: 'enum E { a = 1, b = 5, c = 9 } ', low: 'E.a', middle: 'E.b', high: 'E.c', closed: true },
  { type: 'E', before: 'enum E: float64 { a = 0.5, b = 1.5, c = 2.5 } ', low: 'E.a', middle: 'E.b', high: 'E.c', closed: true },
  { type: 'E', before: 'enum E: float32 { a = 0.1, b = 0.2, c = 0.7 } ', low: 'E.a', middle: 'E.b', high: 'E.c', closed: true },
  { type: 'E', before: 'enum E: decimal64 { a = 0.1, b = 0.2, c = 0.7 } ', low: 'E.a', middle: 'E.b', high: 'E.c', closed: true },
  { type: 'uint8', before: 'enum E: uint8 { a = 2, b = 5, c = 9 } ', low: 'E.a', middle: 'E.b', high: 'E.c' },
  { type: 'E', before: "enum E: string { a = 'x', b = 'm', c = 'c' } ", low: 'E.a', middle: 'E.b', high: 'E.c', closed: true, ranges: false },
];
const matched = (pattern: string): string => `match (x) { when ${pattern}: true; default: false; }`;

// A pattern that ends in a name would take the body for its shape.
const clausesOf = (...tests: readonly string[]): string => tests.map((one) => `where (${one})`).join(' ');

/** Tests of which no value of the type satisfies both, neither being settled by itself. */
const contradictory = ({ low: L, middle: M, high: H, ranges = true }: OrderedCase): readonly (readonly [string, string])[] => [
  [`x > ${M}`, `${M} >= x`], [`x > ${M}`, `x === ${L}`], [`x > ${M}`, `x == ${L}`], [`${L} === x`, `x > ${M}`], [`x is ${L}`, `x > ${M}`], [matched(`${L} or ${M}`), `x > ${M}`],
  [`x >= ${M} && x <= ${M}`, `x != ${M}`],
  ...(ranges ? [[`x is ${L}..<${M}`, `x === ${M}`], [`x == ${H}`, `x is ..<${H}`], [matched(`${L}..<${M}`), `x >= ${M}`]] as const : []),
  ['x < y', 'y < x'], ['x === y', 'x != y'], [`x < y && y <= ${M}`, `x === ${M}`], [`x === y && x > ${M}`, `y <= ${M}`],
];
/** Tests that some value satisfies together, neither settling the other. */
const together = ({ low: L, middle: M, high: H, closed, ranges = true }: OrderedCase): readonly (readonly [string, string])[] => [
  [`x >= ${M}`, `x <= ${M}`], [`x !== ${M}`, `x <= ${M}`], [`x <= ${M}`, `x == ${M}`], [`x >= ${M}`, `x is ${M}`], [`x <= ${M}`, matched(M)],
  ...(ranges ? [[`x is ${M}..`, `x is ..=${M}`]] as const : []),
  ...(ranges && !closed ? [[`x is ${L}..=${M}`, `x >= ${M}`], [`x > ${L}`, `x is ${L}..=${H}`]] as const : []),
  ...(closed ? [] : [[`x < y && y <= ${H}`, `x === ${M}`]] as const),
  ['x <= y', 'x >= y'], ['x != y', 'x < y'], [`x === y && x >= ${M}`, `y <= ${M}`],
];

test.each(cases)('$before$type: contradictory tests are refused in every spelling', (ordered) => {
  const { type, before = '' } = ordered;
  for (const [first, second] of contradictory(ordered)) {
    const source = `${before}function f(x: ${type}, y: ${type}) ${clausesOf(first, second)} {}`;
    expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', completion: { Type: 'throw' } });
  }
});

test.each(cases)('$before$type: tests that hold together are accepted in every spelling', (ordered) => {
  const { type, before = '' } = ordered;
  const functions = together(ordered).map(([first, second], i) => `function f${i}(x: ${type}, y: ${type}) ${clausesOf(first, second)} {}`);
  expect(evaluated(`${before}${functions.join('\n')} 'accepted';`)).toBe('accepted');
});

/**
 * What a sequence of two clauses is judged to be is what the values answer
 * when the clauses run: it is refused where the values that the first leaves
 * answer the second alike, and only there.
 */
const zoo: readonly { type: string, before?: string, tests: readonly string[], values: readonly string[] }[] = [
  // A value that may be missing is ordered beside nothing (#sec-missing-operands), so its tests are the others.
  { type: 'uint8 | null', tests: ['x === 4', 'x !== 0', 'x != 4', 'x is 0..=4', 'x', 'x === null'], values: ['null', '0', '3', '4', '5', '255'] },
  { type: 'uint8 | undefined', tests: ['x === 4', 'x != 4', 'x is not 4', '!x', 'x === undefined'], values: ['undefined', '0', '3', '4', '5', '255'] },
  { type: 'float32', tests: ['x < 2.5', 'x >= 2.5', 'x !== 0', 'x is ..<2.5', 'x', 'x is not 2.5'], values: ['NaN', '-1', '-0', '0', '2', '2.5', '3'] },
  { type: 'bigint | null', tests: ['x === 4n', 'x != 4n', 'x == 0n', '!x', 'x is 0n..=4n'], values: ['null', '-1n', '0n', '3n', '4n', '5n'] },
  { type: 'E', before: "enum E: string { a = 'z', b = 'm', c = '' } ", tests: ['x < E.c', 'x >= E.b', 'x is not E.c', 'x', 'x != E.b'], values: ['E.a', 'E.b', 'E.c'] },
  { type: 'string', tests: ["x < 'm'", "x <= 'm'", "x is ..<'m'", 'x', "x !== 'm'", "x > 'm'"], values: ["''", "'a'", "'m'", "'m\\u0000'", "'z'"] },
  { type: 'decimal64', tests: ['x < 2.5', 'x >= 2.5', 'x === 0', 'x is 0..=2.5', '!x'], values: ['NaN := decimal64', '-1', '0', '2', '2.5', '2.50 := decimal64', '3'] },
  { type: 'rational64', tests: ['x <= 2.5', 'x > 2.5', 'x != 0', 'x is ..<2.5', 'x'], values: ['-1', '0', '2', '2.5', '3'] },
  { type: 'rational64 | null', tests: ['x === 1.5', 'x !== 1.5', 'x === 0', 'x is 0..=1.5', 'x !== null'], values: ['null', '-1', '0', '1', '1.5', '2'] },
  { type: 'boolean', tests: ['x < true', 'x >= true', '!x', 'x === false', 'x != true'], values: ['false', 'true'] },
  { type: 'boolean | null', tests: ['x === true', 'x == false', '!x', 'x !== false', 'x === null'], values: ['null', 'false', 'true'] },
];
test.each(zoo)('$before$type: a sequence is refused where its values answer alike, and only there', ({ type, before = '', tests, values }) => {
  const answers = tests.map((one) => String(evaluated(`${before}function f(x: ${type}) { return ${one}; } const values: [].<any> = [${values.join(', ')}];
    let answers = ''; for (const value of values) { try { answers += f(value) ? '1' : '0'; } catch (e) { answers += 'E'; } } answers;`)));
  const sequences = tests.flatMap((first, i) => tests.map((second, j) => {
    const left = new Set([...answers[j]].filter((_, value) => answers[i][value] === '1'));
    return { clauses: `(x: ${type}) ${clausesOf(first, second)} {}`, alike: left.size === 1 };
  }));
  const accepted = sequences.filter(({ alike }) => !alike).map(({ clauses }, i) => `function f${i}${clauses}`);
  expect(evaluated(`${before}${accepted.join('\n')} 'accepted';`)).toBe('accepted');
  for (const { clauses } of sequences.filter(({ alike }) => alike)) {
    expect(observeScript(`${before}function f${clauses}`), clauses).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', completion: { Type: 'throw' } });
  }
});

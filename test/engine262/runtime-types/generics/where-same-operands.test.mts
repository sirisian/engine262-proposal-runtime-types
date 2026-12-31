import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: within a clause sequence a comparison of two operands is
 * one test however it is written, and each of its branches settles the other
 * comparisons of those operands that any two primitive values answer alike
 * there. That holds of operands of any types, those included that no one order
 * holds, as `uint8 | string` is.
 */
const verdictOf = (source: string): string => {
  const observed = observeScript(source);
  expect(observed, source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-impossible-test' } });
  const value = observed.completion.Value as { properties?: Iterable<[{ stringValue?(): string }, { Value?: { stringValue?(): string } }]> } | undefined;
  for (const [key, descriptor] of value?.properties ?? []) if (key?.stringValue?.() === 'message') return descriptor?.Value?.stringValue?.() ?? '';
  return '';
};
const neverSucceeds = (source: string): void => {
  expect(verdictOf(source), source).toContain('can never succeed');
};
const neverFails = (source: string): void => {
  expect(verdictOf(source), source).toContain('can never fail');
};
const accepted = (source: string): void => {
  expect(evaluated(`${source} 'accepted';`)).toBe('accepted');
};

const operators = ['<', '<=', '>', '>=', '===', '!==', '==', '!='];
const forms = operators.flatMap((operator) => [`x ${operator} y`, `y ${operator} x`]);
const present = 'number | bigint | string | boolean';
const primitive = `${present} | null | undefined`;
/** An ordered comparison is refused on a value that may be missing (#sec-missing-operands), so it is asked of values that are there. */
const operandsOf = (...tests: readonly string[]): string => (tests.some((one) => /[<>]/.test(one)) ? present : primitive);

test.each(operators)('x %s y settles another comparison where any two primitive values answer it alike, and only there', (operator) => {
  const answers = String(evaluated(`function answers(x: any, y: any) { return [${forms.join(', ')}].map((answer) => (answer ? '1' : '0')).join(''); }
    const values: [].<any> = [undefined, null, true, false, NaN, -1, 0, 1, 2, '', '1', '2', 'b', 1n, 2n];
    values.flatMap((x) => values.map((y) => answers(x, y))).join(' ');`)).split(' ');
  const first = `x ${operator} y`;
  const open: string[] = [];
  forms.forEach((second, at) => {
    const left = new Set(answers.filter((row) => row[forms.indexOf(first)] === '1').map((row) => row[at]));
    const clauses = `(x: ${operandsOf(first, second)}, y: ${operandsOf(first, second)}) where ${first} where ${second} {}`;
    if (left.size === 2) open.push(clauses);
    else (left.has('1') ? neverFails : neverSucceeds)(`function f${clauses}`);
  });
  accepted(open.map((clauses, i) => `function f${i}${clauses}`).join('\n'));
});

test('the branch on which a comparison fails settles the stronger ones', () => {
  const f = (clauses: string): string => `function f(x: ${operandsOf(clauses)}, y: ${operandsOf(clauses)}) ${clauses} {}`;
  neverSucceeds(f('where !(x <= y) where x < y'));
  neverSucceeds(f('where !(x == y) where y === x'));
  neverFails(f('where x != y where x !== y'));
  // NaN and a String that is no number are on neither side of the other operand.
  accepted(f('where !(x < y) where !(y <= x)'));
  accepted(f('where !(x === y) where x == y'));
});

test('an operand is any place or constant', () => {
  const mixed = 'uint8 | string';
  neverSucceeds(`function f(x: ${mixed}) where x > 5 where x <= 5 {}`);
  neverSucceeds(`function f(x: ${mixed}) where x < 5 where 5 < x {}`);
  neverFails(`function f(x: ${mixed}) where x >= -5 where -5 <= x {}`);
  neverSucceeds(`function f(x: ${mixed}) where x > 'm' where 'm' == x {}`);
  accepted(`function f(x: ${mixed}) where x > 5 where x < 3 where x > 'm' {}`);
  neverSucceeds(`function f(p: { a: ${mixed}, b: ${mixed} }) where p.a < p.b where p.b < p.a {}`);
  neverSucceeds(`function f(p: [${mixed}, ${mixed}]) where p[0] < p[1] where p[1] <= p[0] {}`);
  neverSucceeds(`type Pair = { a: ${mixed}, b: ${mixed} } where this.a < this.b where this.b < this.a;`);
  neverSucceeds(`class C { a: ${mixed} = 1; b: ${mixed} = 2; m() where this.a < this.b where this.a === this.b {} }`);
  neverSucceeds(`function f(x: ${mixed}): ${mixed} where return < x where x < return { return x; }`);
  neverSucceeds(`function f<N: ${mixed}, M: ${mixed}>() where N < M where M < N {}`);
  neverSucceeds('function f(a: { v: object }, b: { v: object }) where a.v === b.v where b.v !== a.v {}');
});

test('a value that a comparison may convert by a call keeps each its own answer', () => {
  accepted('function f(a: any, b: any) where a < b where b < a {}');
  accepted('function f(a: { v: uint8 }, b: { v: uint8 }) where a < b where b < a {}');
  accepted('function f(a: any, b: any) where a == b where b == a {}');
  // An equality without a conversion calls nothing.
  neverSucceeds('function f(a: any, b: any) where a === b where b !== a {}');
});

test('a member of a value without a known type may answer each read anew', () => {
  accepted('function f(a, b) where a.v === b.v where a.v !== b.v {}');
  accepted(`function derive(P) { return class extends P { n(y: uint8): uint8 where return > this.floor where return > this.floor { return y; } }; }
    let reads = 0; class B { get floor(): uint8 { reads += 1; return 2; } }
    const D = derive(B); const d: any = new D(); if (d.n(5) !== 5 || reads !== 2) throw new Error(String(reads));`);
});

test('outside a clause sequence a comparison settles only itself', () => {
  accepted(`function f(x: ${present}, y: ${present}) { if (x < y) { if (y < x) { return 1; } } return 0; }`);
  accepted(`function f(x: ${primitive}, y: ${primitive}) { if (x === y) { return 1; } else if (y !== x) { return 2; } return 0; }`);
  neverFails(`function f(x: ${present}, y: ${present}) { if (x < y) { if (x < y) { return 1; } } return 0; }`);
});

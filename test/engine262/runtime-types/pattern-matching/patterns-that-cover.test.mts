import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, observeScript, ok } from '../harness.mts';

// An arm covers a case when every value of the case's declared type matches it,
// however the arm is written (#sec-match-exhaustiveness). A value that no longer
// has its declared shape reaches the TypeError at the end of the match.

const Option = "type Option = { tag: 'some', value: uint8 } | { tag: 'none' }; ";
const Expr = 'abstract sealed class Expr { } class Num extends Expr { value: uint8 = 7; } class Neg extends Expr { operand: Expr = new Num(); } class Add extends Expr { left: Expr = new Num(); right: Expr = new Num(); } ';

test('the evaluator over a sealed class needs no default', () => {
  const evaluate = 'function evaluate(e: Expr): int32 { return match (e) { when Num { let value }: value := int32; when Neg { let operand }: -evaluate(operand); when Add { let left, let right }: evaluate(left) + evaluate(right); }; } ';
  expect(evaluated(`${Expr}${evaluate}String(evaluate(new Neg())) + evaluate(new Add());`)).toBe('-714');
});

const arms: [name: string, declarations: string, type: string, arms: string, value: string][] = [
  ['a member taken by name', Option, 'Option', "when { tag: 'some', let value }: value; when { tag: 'none' }: 0;", "{ tag: 'some', value: 5 }"],
  ['a member with a wildcard', Option, 'Option', "when { tag: 'some', value: _ }: 5; when { tag: 'none' }: 0;", "{ tag: 'some', value: 5 }"],
  ['a member with its type', Option, 'Option', "when { tag: 'some', value: uint8 }: 5; when { tag: 'none' }: 0;", "{ tag: 'some', value: 5 }"],
  ['the rest of the members', Option, 'Option', "when { tag: 'some', ...let rest }: 5; when { tag: 'none' }: 0;", "{ tag: 'some', value: 5 }"],
  ['a member of a member', 'type T = { p: { x: uint8 } } | string; ', 'T', 'when { p: { let x } }: x; when string: 0;', '{ p: { x: 5 } }'],
  ['a class with its members', 'class A { a: uint8 = 5; } class B { b: uint8 = 6; } ', 'A | B', 'when A { let a }: a; when B { let b }: b;', 'new A()'],
  ['a class and an object pattern', 'class A { a: uint8 = 5; } class B { b: uint8 = 6; } ', 'A | B', 'when A and { let a }: a; when B: 0;', 'new A()'],
  ['a member that is readonly', "type T = { readonly k: 'a', readonly n: uint8 } | { readonly k: 'b' }; ", 'T', "when { k: 'a', n: uint8 }: 5; when { k: 'b' }: 0;", "{ k: 'a', n: 5 }"],
  ['interfaces', "interface A { readonly k: 'a'; n: uint8; } interface B { readonly k: 'b'; } ", 'A | B', "when { k: 'a', let n }: n; when { k: 'b' }: 0;", "{ k: 'a', n: 5 }"],
  ['a tuple', '', '[uint8, string] | null', 'when [let a, let b]: a; when null: 0;', "[5, 'x']"],
  ['a tuple with wildcards', '', '[uint8, string] | null', 'when [_, _]: 5; when null: 0;', "[5, 'x']"],
  ['the cases of a sealed class beside null', Expr, 'Expr | null', 'when Num { value: _ }: 5; when Neg: 1; when Add: 2; when null: 0;', 'new Num()'],
];
test.each(arms)('an arm covers its case: %s', (_, declarations, type, clauses, value) => {
  const source = `${declarations}function f(v: ${type}): any { return match (v) { ${clauses} }; } `;
  expect(evaluated(`${source}String(f(${value}));`)).toBe('5');
  // A `default` after them can never run.
  expectStaticTypeError(source.replace(' }; }', ' default: 9; }; }'));
});

const missing: [name: string, declarations: string, type: string, arms: string, missing: RegExp][] = [
  ['a member tested against a value', "type T = { k: 'a', n: uint8 } | { k: 'b' }; ", 'T', "when { k: 'a', n: 3 }: 1; when { k: 'b' }: 0;", /"a"|'a'/],
  ['an optional member', "type T = { k: 'a', n?: uint8 } | { k: 'b' }; ", 'T', "when { k: 'a', let n }: 1; when { k: 'b' }: 0;", /"a"|'a'/],
  ['an arm with a guard', Option, 'Option', "when { tag: 'some', let value } if (value > 3): 1; when { tag: 'none' }: 0;", /some/],
  ['a case without an arm', Expr, 'Expr', 'when Num { let value }: value; when Neg { let operand }: 0;', /Add/],
  ['a case without an arm, beside null', Expr, 'Expr | null', 'when Num { let value }: value; when Neg: 0; when null: 1;', /Add/],
  ['a tuple of another length', '', '[uint8, string] | null', 'when [let a]: 1; when null: 0;', /uint/],
];
test.each(missing)('and nothing else does: %s', (_, declarations, type, clauses, named) => {
  const source = `${declarations}function f(v: ${type}): any { return match (v) { ${clauses} }; } `;
  const seen = observeScript(source);
  expect(seen).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code: 'RT_NONEXHAUSTIVE_MATCH' } });
  expect(seen.diagnostic!.arguments.join(' ')).toMatch(named);
  expect(ok(`${source.replace(' }; }', ' default: 9; }; }')} 'loads';`)).toBe(true);
});

test.each([
  ['one object type', 'type T = { a: uint8 }; function f(v: T): any { return match (v) { when { let a }: a; default: 0; }; }'],
  ['one class', 'class A { a: uint8 = 1; } function f(v: A): any { return match (v) { when { let a }: a; default: 0; }; }'],
])('a subject of %s still takes a default', (_, source) => expect(ok(`${source} 'loads';`)).toBe(true));

test.each([
  ['an object that lost a member', `${Option}function f(v: Option): any { return match (v) { when { tag: 'some', let value }: value; when { tag: 'none' }: 0; }; } const o: any = { tag: 'some', value: 5 }; const p: Option = o; delete o.value; f(p);`],
])('%s ends in an error, and not in undefined', (_, source) => expectThrownKind(source, 'TypeError'));

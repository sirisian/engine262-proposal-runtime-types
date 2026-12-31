import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: `this` is a place, which a clause narrows for the
 * clauses after it as it narrows a parameter or a member. #sec-generic-where:
 * each declaration reads its own `this`.
 */
const refused = (source: string, rule = 'rt-impossible-test'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

test('a clause reads `this` at the type the clauses before it leave', () => {
  const T = 'type T = uint8 | string where this is string where this.length > 3; ';
  expect(evaluated(`${T}const t: T = 'abcd'; String(t);`)).toBe('abcd');
  expect(observeScript(`${T}const t: T = 'ab';`)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  accepted('type T = { v: uint8 | string } where this is { v: string } where this.v.length > 3;');
  refused('type T = { v: uint8 } where this is { v: 3 } where this.v > 3;');
  // Without the test, the member is not on every value.
  refused('type T = uint8 | string where this.length > 3;', 'rt-undeclared-member-use');
});

test('the truth of `this` is a fact about it', () => {
  refused('type T = boolean where this where !this;', 'rt-constant-condition');
  refused('type T = boolean where !this where this === true;');
  refused('type T = string where !this where this.length > 3;');
  refused("type T = string where !this where this === 'a';");
  accepted("type T = string where this where this !== 'a';");
});

test('a class receiver keeps the types of its members', () => {
  const m = (clauses: string) => `class C { a: uint8 = 1; b: uint8 = 2; m() ${clauses} { return 'ok'; } } new C().m();`;
  expect(evaluated(m('where this is { a: 1 } where this is { b: 2 } where match (this) { when { b: 2 }: true }'))).toBe('ok');
  refused(m('where this is { a: 1 } where this.b > 5 where this.b < 3'));
  refused(m('where this is { a: 1 } where this.b > 300'), 'rt-numeric-range');
  refused(m('where this.a === 3 where this is { a: 4 }'));
  refused(m('where this is { a: 3 } where this is { a: 4 }'));
  refused(m('where this is { a: 1 } where !(this is { a: 1 })'));
  expect(evaluated(m('where this is { a: 1 } where !(this is { a: 4 })'))).toBe('ok');
});

test('what is known of one `this` says nothing of another', () => {
  const inside = (declaration: string) => `class C { x: uint8 = 1; m() { if (this.x === 3) { ${declaration} return 1; } return 0; } }`;
  accepted(inside('type R = { x: uint8 } where this.x === 4;'));
  accepted(inside('const o = { x: (1 := uint8), n(): uint8 where this.x === 4 { return 1; } };'));
  // An arrow function reads the `this` around it, whose member can change before a call that comes later.
  accepted(inside('const f = () => { if (this.x === 4) { return 1; } return 0; };'));
});

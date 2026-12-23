import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-check-insertion: a call is judged against the callee's contract with
 * each parameter read at the static type of its argument. Where a clause can
 * then never succeed, no value the argument can hold satisfies the contract,
 * and the call is a type error where it is written.
 */
const SMALL = 'type Small = uint8 where this < 10; ';
const G = 'function g(x: uint8): uint8 where x > 100 { return x; } ';
const refused = (source: string): void => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
};

test('an argument of a refined type that the contract excludes is refused at the call', () => {
  refused(`${SMALL}${G}function h(y: Small) { return g(y); }`);
  refused(`${SMALL}class C { m(x: uint8): uint8 where x > 100 { return x; } } const Saved = C; function h(y: Small) { return new Saved().m(y); }`);
  expect(evaluated(`${SMALL}function g(x: uint8): uint8 where x > 5 { return x; } function h(y: Small) { return g(y); } const v: Small = 7; String(h(v));`)).toBe('7');
});

test('an argument of a narrower member type is judged the same way', () => {
  refused('function g(x: uint8 | null): uint8 where x !== null { return 1; } function h(y: null) { return g(y); }');
  refused("function g(k: 'a' | 'b'): string where k === 'a' { return k; } function h(j: 'b') { return g(j); }");
  expect(evaluated("function g(k: 'a' | 'b'): string where k === 'a' { return k; } function h(j: 'a' | 'b') { return g(j); } h('a');")).toBe('a');
});

test('an argument of the parameter\'s own type says nothing, and is left to the call', () => {
  expect(evaluated(`${G}function h(y: uint8) { return g(y); } String(h(120));`)).toBe('120');
  expect(observeScript(`${G}function h(y: uint8) { return g(y); } h(20);`)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('a conversion to the base drops the refinement, and with it the verdict', () => {
  expect(observeScript(`${SMALL}${G}function h(y: Small) { return g(y := uint8); } 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
});

test('a clause that reads a name outside the parameters is not judged this way', () => {
  expect(observeScript(`${SMALL}const LIMIT: uint8 = 200; function g2(x: uint8): uint8 where x > LIMIT { return x; } function h(y: Small) { return g2(y); } 'ok';`))
    .toMatchObject({ completion: { Type: 'normal' } });
});

test('the call begins with what the parameters and the arguments refine', () => {
  // The callee's parameter `x` is less than 10 whatever its argument is.
  const g = `${SMALL}function g(x: Small, y: uint8) where y < x {} `;
  refused(`${g}type Big = uint8 where this > 8; function h(x: Small, y: Big) { g(x, y); }`);
  expect(observeScript(`${g}type Big = uint8 where this > 7; function h(x: Small, y: Big) { g(x, y); }`)).toMatchObject({ completion: { Type: 'normal' } });
  const adult = 'type Adult = { age: uint8 } where this.age >= 18; function g(a: Adult, k: uint8) where a.age <= k {} ';
  refused(`${adult}type Kid = uint8 where this < 18; function h(a: Adult, k: Kid) { g(a, k); }`);
  expect(observeScript(`${adult}type Kid = uint8 where this < 19; function h(a: Adult, k: Kid) { g(a, k); }`)).toMatchObject({ completion: { Type: 'normal' } });
  // A refinement of a refinement and an intersection bring in every clause.
  const h = 'function g(x: uint8) where x > 4 {} type Tiny = uint8 where this < 5; ';
  refused(`${h}type Some = Tiny where this > 1; function h(y: Some) { g(y); }`);
  refused(`${h}type Some = uint8 where this > 1; function h(y: Tiny & Some) { g(y); }`);
  refused('type Word = string where this.length > 3; function g(x: string) where x.length < 3 {} function h(y: Word) { g(y); }');
});

test('a member of an argument can have changed since the argument was checked', () => {
  expect(evaluated(`type Adult = { age: uint8 } where this.age >= 18; function g(a: { age: uint8 }) where a.age < 13 { return a.age; }
    function h(a: Adult) { a.age = 5; return g(a); } const v: any = { age: 20 }; String(h(v));`)).toBe('5');
});

test('a constant that an argument\'s refinement names is the one it is written with', () => {
  const low = 'const LIMIT = 3; type Low = uint8 where this < LIMIT; function g(x: uint8) where x > 4 {} ';
  refused(`${low}function h(y: Low) { g(y); }`);
  expect(observeScript(`${low}function h(y: Low) { const LIMIT = 200; g(y); }`)).toMatchObject({ completion: { Type: 'normal' } });
});

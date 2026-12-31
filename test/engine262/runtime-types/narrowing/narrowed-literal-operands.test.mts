import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-literal-propagation: a numeric literal takes the type of the value it is
 * compared with, and a place that an equality has narrowed to literals keeps
 * the numeric type those literals have.
 */
const refused = (source: string, rule = 'rt-impossible-test'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

test('a literal orders beside a place narrowed to literals', () => {
  for (const type of ['uint8', 'int32', 'float16', 'float32', 'float64', 'float128', 'decimal128', 'rational64']) {
    const f = (test: string) => `function f(p: ${type}) { if (p === 2 || p === 3) { return ${test}; } return 'other'; } [f(2), f(3), f(5)].join();`;
    expect(evaluated(f('p < 3')), type).toBe('true,false,other');
    expect(evaluated(f('3 > p')), type).toBe('true,false,other');
  }
  // One the type cannot hold is still refused.
  refused('function f(p: uint8) { if (p === 2 || p === 3) { return p < 300; } return false; }', 'rt-numeric-operator');
});

test('a BigInt literal orders by its exact value', () => {
  expect(evaluated("function f(p: bigint) { if (p === 2n || p === 3n) { return p < 3n; } return 'other'; } [f(2n), f(3n), f(5n)].join();")).toBe('true,false,other');
  refused('function f(p: bigint) { if (p === 3n) { if (p < 3n) { return 1; } } return 0; }');
  refused('type T = bigint where this === 3n || this === 7n where this > 3n where this < 7n;');
  accepted('type T = bigint where this === 3n || this === 7n where this > 3n;');
  // Two neighbours that are one Number.
  const either = 'type T = bigint where this === 9007199254740992n || this === 9007199254740993n';
  accepted(`${either} where this > 9007199254740992n;`);
  refused(`${either} where this > 9007199254740993n;`);
});

test('an equality is decided again by the value it established', () => {
  for (const type of ['rational64', 'complex64', 'decimal128', 'float128']) {
    expect(evaluated(`function f(p: ${type}) { if (p === 3 || p === 4) { if (p === 3) { return 'three'; } return 'four'; } return 'none'; } [f(3), f(4), f(5)].join();`), type)
      .toBe('three,four,none');
  }
  refused("function f(p: rational64) { if (p === 3 || p === 4) { if (p === 5) { return 'five'; } } return 'none'; }");
  refused("function f(p: complex64) { if (p === 3 || p === 4) { if (p === 0) { return 'zero'; } } return 'none'; }");
});

test('a zero beside a float128 leaves both edges of its test', () => {
  const f = 'function f(p: float128, q: float128) where (p === 0 ? q !== 3 : q === 3) where q is 3 { return "yes"; } ';
  expect(evaluated(`${f}f(1, 3);`)).toBe('yes');
  refused('function f(p: float128, q: float128) where (p === 0 ? q !== 3 : q === 3) where q is 3 where p is 4 where (p === 0) === (q is 3) {}');
});

test('a discriminant\'s literal is read at the numeric type of each member', () => {
  const S = 'type S = { t: 1, a: string } | { t: uint8, b: string }; ';
  expect(evaluated(`${S}function f(s: S): string { if (s.t === 3) { return s.b; } return 'other'; } [f({ t: 3, b: 'b' }), f({ t: 4, b: 'b' })].join();`)).toBe('b,other');
  expect(evaluated(`${S}function f(s: S): string { if (s.t !== 3) { return 'other'; } return s.b; } [f({ t: 3, b: 'b' }), f({ t: 4, b: 'b' })].join();`)).toBe('b,other');
  // A member whose `t` is a `uint8` admits 1 as well, so `a` is not on every one left.
  refused(`${S}function f(s: S) { if (s.t === 1) { return s.a; } return 'other'; }`, 'rt-undeclared-member-use');
  // A member whose type cannot hold the literal is dropped.
  accepted("type S = { t: uint8, a: string } | { t: uint16, b: string }; function f(s: S): string { if (s.t === 300) { return s.b; } return 'other'; }");
  refused("type S = { t: uint8, a: string } | { t: string, b: string }; function f(s: S) { if (s.t === 300) { return 'x'; } return 'other'; }");
});

test('a discriminant test narrows the member it reads', () => {
  const S = "type S = { k: 'b', y: string } | { k: 'a' | 'b', x: uint8 }; ";
  expect(evaluated(`${S}function f(s: S): string { if (s.k === 'a') { const k: 'a' = s.k; return k + String(s.x); } const k: 'b' = s.k; return k; } [f({ k: 'a', x: 3 }), f({ k: 'b', y: '' })].join();`)).toBe('a3,b');
  refused(`${S}function f(s: S) { if (s.k === 'a') { if (s.k === 'b') { return 1; } } return 0; }`);
  // A store ends what the test established.
  accepted(`${S}function f(s: S) { if (s.k === 'a') { s.k = 'b'; if (s.k === 'b') { return 1; } } return 0; }`);
  // So does a test that tells no member of the union from another.
  const N = 'type N = { v: uint8 | null, a: uint8 } | { v: uint8, b: uint8 }; ';
  expect(evaluated(`${N}function f(s: N): uint8 { if (s.v != null) { return s.v; } return 0; } [f({ v: 3, a: 1 }), f({ v: null, a: 1 })].join();`)).toBe('3,0');
  // An optional member reads as `undefined` where it is absent.
  const O = "type O = { v?: uint8, k: 'a' } | { v: uint8, k: 'b' }; ";
  expect(evaluated(`${O}function f(s: O): uint8 { if (s.v === undefined) { const k: 'a' = s.k; return 0; } return s.v; } [f({ k: 'a' }), f({ k: 'b', v: 4 })].join();`)).toBe('0,4');
  // The digits written are read at the numeric type of the member.
  for (const type of ['rational64', 'complex64', 'decimal64', 'float128']) {
    const D = `type D = { v: ${type}, a: uint8 } | { v: ${type}, b: uint8 }; `;
    expect(evaluated(`${D}function f(s: D) { if (s.v === 3) { return 'three'; } return 'other'; } [f({ v: (3 := ${type}), a: 1 }), f({ v: (4 := ${type}), b: 1 })].join();`), type).toBe('three,other');
    refused(`${D}function f(s: D) { if (s.v === 3) { if (s.v === 4) { return 1; } } return 0; }`);
  }
});

test('a class that tests have narrowed to alternatives is told apart by its members', () => {
  for (const declaration of [
    'class C { v: uint8 = 3; k: uint8 = 1; } const c = (v: uint8, k: uint8) => { const o = new C(); o.v = v; o.k = k; return o; }; ',
    'interface C { v: uint8; k: uint8; } const c = (v: uint8, k: uint8): C => ({ v, k }); ',
  ]) {
    const f = (body: string) => `${declaration}function f(p: C) { if (p is { v: 3, k: 1 } || p is { k: 2 }) { ${body} } return 'neither'; } `;
    expect(evaluated(`${f("if (p.k === 2) { return 'two'; } return 'one';")}[f(c(3, 1)), f(c(4, 2)), f(c(4, 4))].join();`)).toBe('one,two,neither');
    refused(f("if (p.k === 4) { return 'four'; }"));
  }
});

test('an equality with a zero leaves both zeros of a floating type', () => {
  for (const type of ['number', 'float64', 'float32', 'float16']) {
    expect(evaluated(`function f(x: ${type}) { if (x === 0) { if (x is -0) { return 'minus'; } return 'plus'; } return 'neither'; } [f(0), f(-0), f(1)].join();`), type)
      .toBe('plus,minus,neither');
    accepted(`type T = { v: ${type} } where this.v === 0 where this is { v: -0 };`);
  }
  expect(evaluated("function f(x: number) where x === 0 where x is -0 { return 'yes'; } f(-0);")).toBe('yes');
});

test('a floating place narrowed to literals keeps an interval set of its own', () => {
  for (const type of ['number', 'float64', 'float32', 'float16']) {
    const f = (clauses: string) => `function f(p: ${type}, q: ${type}) ${clauses} { return 'yes'; }`;
    const either = 'where p === 2 || p === 3';
    expect(evaluated(`${f(`${either} where p < 3`)} f(2, 0);`), type).toBe('yes');
    refused(f(`${either} where p > 3`));
    refused(f(`where p > 3 ${either}`));
    // Two such places are related through their own sets.
    expect(evaluated(`${f(`${either} where q === 3 || q === 4 where p === q`)} f(3, 3);`), type).toBe('yes');
    refused(f(`${either} where q === 3 || q === 4 where p > q`));
    // A join with a path on which the place is not one of the literals.
    expect(evaluated(`${f('where p === 3 || p > 10 where p < 5')} f(3, 0);`), type).toBe('yes');
    refused(f('where p === 3 || p > 10 where p < 3'));
  }
});

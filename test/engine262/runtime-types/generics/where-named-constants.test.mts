import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript } from '../harness.mts';

/**
 * #sec-constant-arguments: a name that a `const` declares holds one value
 * wherever it is read, so a call that passes it is judged as one that passes
 * the constant (#sec-iscompiletimeevaluable). The value is the one that the
 * declaration stores, converted to the type it is written with. What can have
 * changed by the call is left to it.
 */
const refused = (source: string, rule = 'rt-where-unsatisfied'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const runs = (source: string): void => {
  expect(evaluated(source), source).toBe('ran');
};
const ran = "{ return 'ran'; }";

test('a name holds its constant at the type that it is declared at', () => {
  // 250 + 10 is 4 at a uint8 and 260 at a Number.
  const wraps = `function f(x: any): string where x + 10 < 10 ${ran} `;
  runs(`${wraps}const k: uint8 = 250; f(k);`);
  runs(`${wraps}const k: uint8 = 250; const j = k; f(j);`);
  runs(`${wraps}const k = 250; const j: uint8 = k; f(j);`);
  runs(`${wraps}let k: uint8 = 250; f(k);`);
  refused(`${wraps}const k = 250; f(k);`);
  refused(`${wraps}const k: int32 = 250; f(k);`);
  const which = (clause: string): string => `function f(x: uint8 | int32): string where ${clause} ${ran} `;
  runs(`${which('x is int32')}const k: int32 = 5; f(k);`);
  refused(`${which('x is uint8')}const k: int32 = 5; f(k);`);
  runs(`function f(x: any): string where x is uint8 ${ran} const k: string | uint8 = 5; f(k);`);
  // Every form of a call reads the name alike.
  for (const [form, clause] of [
    [(x: string) => `class C { constructor(x: any) where x + 10 < 10 {} } new C(${x}); 'ran';`],
    [(x: string) => `class C { m(x: any): string where x + 10 < 10 ${ran} } new C().m(${x});`],
    [(x: string) => `class C { set a(x: any) where x + 10 < 10 {} } new C().a = ${x}; 'ran';`],
    [(x: string) => `function f(x: any = ${x}): string where x + 10 < 10 ${ran} f();`, 'rt-unreachable-default'],
    [(x: string) => `function f({ a: x }: { a: any }): string where x + 10 < 10 ${ran} f({ a: ${x} });`],
  ] as const) {
    runs(`const k: uint8 = 250; ${form('k')}`);
    refused(`const k: uint8 = 25; ${form('k')}`, clause);
  }
});

test('a name holds an exact constant exactly', () => {
  // 2 ** 53 + 1 is odd, and no Number.
  const odd = `function f(x: uint64): string where x % 2 === 1 ${ran} `;
  runs(`${odd}const k: uint64 = 9007199254740993; f(k);`);
  runs(`${odd}const k = 9007199254740993; f(k);`);
  refused(`${odd}const k: uint64 = 9007199254740992; f(k);`);
  runs(`class C { constructor(x: uint64) where x % 2 === 1 {} } const k: uint64 = 9007199254740993; new C(k); 'ran';`);
  runs(`function f(x: decimal128): string where x + x + x === 0.3 ${ran} const k: decimal128 = 0.1; f(k);`);
  runs(`function f(x: uint8): string where x === 255 ${ran} const k: uint8 = ~0; f(k);`);
  runs(`function f(x: uint8): string where x === 255 ${ran} const k = ~0; f(k);`);
  runs(`function f(x: uint8): string where x === 3 ${ran} const k = 7 / 2; f(k);`);
});

test('a conversion takes a name at the type that it is declared at', () => {
  const C = `class C { v: string; constructor(x: uint8) where x > 10 { this.v = 'uint8'; } constructor(x: number) where x < 10 { this.v = 'number'; } } `;
  expect(evaluated(`${C}const k: uint8 = 50; const c: C = k; c.v;`)).toBe('uint8');
  refused(`${C}const k: uint8 = 5; const c: C = k;`);
  // A name of a class holds what its constructor makes, which is no constant.
  runs(`class C { v: uint8; constructor(x: uint8) { this.v = x; } } const c: C = 5; function f(x: C): string where x.v === 5 ${ran} f(c);`);
  // A constant expression is converted as its value is.
  refused('class C { constructor(x: uint8) where x > 10 {} } const c: C = 2 + 3;');
});

test('a name that something can write holds no constant', () => {
  const big = `function f(x: uint8): string where x > 10 ${ran} `;
  runs(`${big}let j = 5; let ref b = j; b = 20; f(j);`);
  runs(`${big}let j: uint8 = 5; function set(ref x: uint8): void { x = 20; } set(ref j); f(j);`);
  runs(`${big}let j = 5; [j] = [20]; f(j);`);
  runs(`${big}let j = 5; eval('j = 20'); f(j);`);
  runs(`class C { constructor(x: uint8) where x > 10 {} } let j = 5; let ref b = j; b = 20; const c: C = j; 'ran';`);
  // At the top of a Script another source text can write it too.
  const E = "class C { constructor(x: uint8) where x > 10 {} } let j = 5; ";
  runs(`${E}(0, eval)('j = 20'); const c: C = j; 'ran';`);
  runs(`${E}new Function('j = 20')(); const c: C = j; 'ran';`);
  runs(`${E}function later(): string { const c: C = j; return 'ran'; } (0, eval)('j = 20'); later();`);
  refused(`${E}const c: C = j;`);
  refused(`{ ${E}function later(): void { const c: C = j; } }`);
  // Declared `any`, a name asks for the check of the run time.
  expect(observeScript(`${big}const k: any = 5; f(k);`)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  // A name of itself has no value, and reading it throws.
  expect(observeScript(`${big}{ const a = b; const b = a; f(a); }`)).toMatchObject({ bodyEntered: true, errorClass: 'ReferenceError' });
});

test('a name that a pattern binds holds a part of what the pattern takes apart', () => {
  runs(`type Big = (uint8) where this > 10; const { k = 5 } = { k: 20 }; const b: Big = k; 'ran';`);
  runs(`type R = { n: uint8 } where this.n > 10; const { o = { n: 5 } } = { o: { n: 20 } }; const r: R = o; 'ran';`);
  runs(`function f(x: uint8): string where x > 10 ${ran} const [k = 5] = [20]; f(k);`);
});

test('an enumerator is one of the enumeration that its name denotes where it is written', () => {
  const E = 'enum E: uint8 { a = 1, b = 2 } ';
  runs(`${E}function f(x: uint8): string where x !== 1 ${ran} function g(E: any): string { return f(E.a); } g({ a: 2 });`);
  runs(`${E}function f(x: uint8): string where x !== 1 ${ran} { const E = { a: 2 }; f(E.a); }`);
  runs(`${E}type R = (uint8) where this !== 1; function g(E: any): string { const r: R = E.a; return 'ran'; } g({ a: 2 });`);
  runs(`${E}function g(E: any): uint8 where return !== 1 { return E.a; } g({ a: 2 }); 'ran';`);
  refused(`${E}function f(x: E): string where x !== E.a ${ran} const k = E.a; f(k);`);
  refused(`${E}function f(x: E): string where x !== E.a ${ran} const k: E = E.a; f(k);`);
});

test('a name or an enumerator in an array, an object or a rest is the constant that it holds', () => {
  const E = 'enum E: uint8 { a = 1, b = 2 } ';
  for (const form of [
    (x: string) => `function f(...xs: [].<uint8>): string where xs.every((x) => x > 10) ${ran} f(20, ${x});`,
    (x: string) => `function f(xs: [].<uint8>): string where xs[0] > 10 ${ran} f([${x}]);`,
    (x: string) => `function f(o: { k: uint8 }): string where o.k > 10 ${ran} f({ k: ${x} });`,
    (x: string) => `function f(o: { p: [uint8, uint8] }): string where o.p[0] > 10 ${ran} f({ p: [${x}, 1] });`,
    (x: string) => `function f(o: { k: int32 }): string where o.k < -10 ${ran} f({ k: -${x} });`,
  ]) {
    runs(`const k = 15; ${form('k')}`);
    refused(`const k = 5; ${form('k')}`);
    runs(`const k: uint8 = 15; ${form('k').replace('int32', 'any').replace('< -10', '=== 241')}`);
  }
  runs(`function f(o: { k: uint8 }): string where o.k > 10 ${ran} const k = 15; f({ k });`);
  refused(`function f(o: { k: uint8 }): string where o.k > 10 ${ran} const k = 5; f({ k });`);
  refused(`${E}function f(...xs: [].<E>): string where xs.every((x) => x !== E.a) ${ran} f(E.b, E.a);`);
  runs(`${E}function f(...xs: [].<E>): string where xs.every((x) => x !== E.a) ${ran} f(E.b);`);
  refused(`${E}type R = { e: E } where this.e !== E.a; const r: R = { e: E.a };`, 'rt-assignability');
  runs(`${E}type R = { e: E } where this.e !== E.a; const r: R = { e: E.b }; 'ran';`);
  refused(`${E}function f(): { e: E } where return.e !== E.a { return { e: E.a }; }`, 'rt-return-contract');
});

/** An object that a name holds, and the ways a program takes it. */
const taken: Record<string, [string, string]> = {
  'a refinement': ['const r: R = o;', 'rt-assignability'],
  'a parameter of it': ['g(o);', 'rt-assignability'],
  'a part of it': ['const p: { n: Big } = o;', 'rt-assignability'],
  'a clause': ['f(o);', 'rt-where-unsatisfied'],
  'a constructor': ['new C(o);', 'rt-where-unsatisfied'],
};
const declared = 'type R = { n: uint8 } where this.n > 10; type Big = (uint8) where this > 10; function g(x: R): void {} '
  + 'function f(x: { n: uint8 }): void where x.n > 10 {} class C { constructor(x: { n: uint8 }) where x.n > 10 {} } ';

test('an object that a name holds is what its literal wrote where nothing else has had it', () => {
  for (const [use, rule] of Object.values(taken)) {
    refused(`${declared}const o = { n: 5 }; ${use}`, rule);
    refused(`${declared}let o = { n: 5 }; ${use}`, rule);
    // The admission of a declaration runs before its name has the object.
    refused(`${declared}const o: { n: uint8 } = { n: 5 }; ${use}`, rule);
    refused(`${declared}let o: { n: uint8 } = { n: 5 }; ${use}`, rule);
    refused(`{ ${declared}function h(): void { const o = { n: 5 }; if (true) { ${use} } } }`, rule);
    // What runs later changes nothing here.
    refused(`${declared}{ const o = { n: 5 }; ${use} o.n = 20; }`, rule);
    runs(`${declared}{ const o = { n: 20 }; ${use} o.n = 30; } 'ran';`);
  }
});

test('and is left to the run time where anything can have changed it', () => {
  for (const [use] of Object.values(taken)) {
    for (const change of [
      `o.n = 20; ${use}`,
      `Object.assign(o, { n: 20 }); ${use}`,
      `const q = o; q.n = 20; ${use}`,
      `function change(p: any): void { p.n = 20; } change(o); ${use}`,
      `change(); ${use} function change(): void { o.n = 20; }`,
      `let ref n = o.n; n = 20; ${use}`,
      `for (const i of [1, 2]) { if (i === 2) { ${use} } o.n = 20; }`,
      `function late(): void { ${use} } o.n = 20; late();`,
      `[1].forEach(() => { o.n = 20; }); ${use}`,
    ]) {
      runs(`${declared}{ const o = { n: 5 }; ${change} } 'ran';`);
    }
  }
  runs(`${declared}function first(y: any, x: { n: uint8 }): void where x.n > 10 {} { const o = { n: 5 }; first((o.n = 20), o); } 'ran';`);
  runs(`${declared}function last(x: { n: uint8 }, y: any): void where x.n > 10 {} { const o = { n: 5 }; last(o, (o.n = 20)); } 'ran';`);
  runs('type Pair = [].<uint8> where this.length > 1; { const a = [5]; a.push(6); const p: Pair = a; } \'ran\';');
  // A second name of the object shares each change.
  runs(`${declared}{ const o = { n: 5 }; const p = o; o.n = 20; f(p); } 'ran';`);
  runs(`${declared}{ const o = { n: 5 }; const p = { q: o }; o.n = 20; f(p.q); } 'ran';`);
  runs(`${declared}function deep(x: { q: { n: uint8 } }): void where x.q.n > 10 {} { const o = { n: 5 }; const p = { q: o }; o.n = 20; deep(p); } 'ran';`);
});

test('a name at the top of a Script can be changed by another source text', () => {
  const change = 'function change(): number { o.n = 20; return 1; } function raise(): number { j = 20; return 1; }';
  for (const [use] of Object.values(taken)) {
    expect(evaluatedSequence([change, `${declared}const o = { n: 5 }; change(); ${use} 'ran';`]), use).toBe('ran');
    expect(evaluatedSequence([`${declared}const o = { n: 5 }; function late(): string { ${use} return 'ran'; }`, 'o.n = 20;', 'late();']), use).toBe('ran');
  }
  // An argument written after the name is evaluated before the call.
  expect(evaluatedSequence([change, `${declared}function last(x: R, y: number): string ${ran} const o = { n: 5 }; last(o, change());`])).toBe('ran');
  const C = 'class C { constructor(x: uint8) where x > 10 {} } ';
  expect(evaluatedSequence([change, `${C}let j = 5; raise(); const c: C = j; 'ran';`])).toBe('ran');
  expect(evaluatedSequence([`${C}let j = 5; function late(): string { const c: C = j; return 'ran'; }`, 'j = 20;', 'late();'])).toBe('ran');
  // What ran before the declaration reached neither.
  expect(() => evaluatedSequence(['function other(): void {}', `other(); ${C}let j = 5; const c: C = j; 'ran';`])).toThrow();
});

test('a parameter written any takes each argument at the type it has', () => {
  const f = `function f(x: any): string where x === 260 ${ran} `;
  refused(`${f}const k: uint8 = 250; f(k + 10);`);
  refused(`${f}function g(y: uint8): string { return f(y); }`);
  runs(`function f(x): string where x === 260 ${ran} function g(y: uint8): string { return f(y); } 'ran';`);
});

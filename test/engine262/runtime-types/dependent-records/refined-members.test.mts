import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-where-clauses: a value of a refinement is a value of the type it
 * refines, at every level and of whichever kind, so its members have the types
 * that type declares, a store to one is checked against them, and it is
 * accepted wherever that type is.
 */
const PERSON = 'type Person = { age: uint8, name: string } where this.age > 3; type Young = Person where this.age < 100; ';
const refused = (source: string, rule = 'rt-assignability'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

test('a member read through a refinement has the type the refined type declares', () => {
  for (const of of ['Person', 'Young']) {
    refused(`${PERSON}function f(p: ${of}) { const x: string = p.age; }`);
    refused(`${PERSON}function f(p: ${of}) { const x: uint8 = p.name; }`);
    accepted(`${PERSON}function f(p: ${of}) { const x: uint8 = p.age; const y: string = p.name; }`);
    refused(`${PERSON}function f(p: ${of}) { const { name } = p; const x: uint8 = name; }`);
    refused(`${PERSON}function f(o: { p: ${of} }) { const x: string = o.p.age; }`);
  }
});

test('the kind of the refined type makes no difference', () => {
  for (const [declared, base, clause, read, type, wrong] of [
    ['class C { v: uint8 = 0; m(): string { return ""; } } ', 'C', 'this.v > 3', 'x.v', 'uint8', 'string'],
    ['class C { v: uint8 = 0; m(): string { return ""; } } ', 'C', 'this.v > 3', 'x.m()', 'string', 'uint8'],
    ['class C { #v: uint8 = 9; get v(): uint8 { return this.#v; } } ', 'C', 'this.v > 3', 'x.v', 'uint8', 'string'],
    ['interface I { v: uint8; m(): string; } ', 'I', 'this.v > 3', 'x.v', 'uint8', 'string'],
    ['interface I { v: uint8; m(): string; } ', 'I', 'this.v > 3', 'x.m()', 'string', 'uint8'],
    ['', '[uint8, string]', 'this[0] > 3', 'x[0]', 'uint8', 'string'],
    ['', '[uint8, string]', 'this[0] > 3', 'x[1]', 'string', 'uint8'],
    ['', '[2].<uint8>', 'this[0] > 3', 'x[1]', 'uint8', 'string'],
    ['', '[].<uint8>', 'this.length > 3', 'x[1]', 'uint8', 'string'],
    ['', 'string', "this !== ''", 'x.length', 'number', 'string'],
    ['', 'Map.<string, uint8>', 'this.size > 3', "x.get('k')", 'uint8 | undefined', 'string'],
    ['', '{ a: { b: uint8 } }', 'this.a.b > 3', 'x.a.b', 'uint8', 'string'],
    ['', '{ a?: uint8 }', 'this.a !== 3', 'x.a', 'uint8 | undefined', 'uint8'],
    ['', 'Composite.<{ a: uint8 }>', 'this.a > 3', 'x.a', 'uint8', 'string'],
  ] as const) {
    for (const of of ['A', 'B']) {
      const declarations = `${declared}type A = ${base} where ${clause}; type B = A where ${clause.replace(/[>!]==?|>/, (operator) => (operator === '>' ? '<' : operator)).replace(/3$/, '100').replace("''", "'z'")}; `;
      accepted(`${declarations}function f(x: ${of}) { const y: ${type} = ${read}; }`);
      refused(`${declarations}function f(x: ${of}) { const y: ${wrong} = ${read}; }`);
    }
  }
});

test('an index or a store is judged by the refined type', () => {
  refused(`${PERSON}function f(p: Young) { p.age = 'x'; }`);
  accepted(`${PERSON}function f(p: Young) { p.age = 7; p.age += 1; }`);
  refused('type A = { readonly a: uint8 } where this.a !== 0; type B = A where this.a !== 1; function f(x: B) { x.a = 3; }', 'rt-readonly-store');
  refused('type A = [uint8, string] where this[0] > 3; type B = A where this[0] < 9; function f(x: B) { x[2]; }', 'rt-index-signature');
  refused('type A = [].<uint8> where this.length > 3; type B = A where this.length < 9; function f(x: B) { for (const v of x) { const y: string = v; } }');
});

test('an intersection has the members of each of its refinements', () => {
  const both = "type A = { a: uint8 } where this.a > 1; type B = { b: string } where this.b !== ''; ";
  accepted(`${both}function f(x: A & B) { const p: uint8 = x.a; const q: string = x.b; }`);
  refused(`${both}function f(x: A & B) { const p: string = x.a; }`);
  refused(`${both}function f(x: A & B) { const p: uint8 = x.b; }`);
});

test('a refinement of a union narrows among its alternatives and stays what it is', () => {
  const shape = "type Shape = { k: 'a', x: uint8 } | { k: 'b', y: uint8 } | { k: 'c', z: uint8 }; type Large = Shape where this.k !== 'a' || this.x > 3; function g(s: Large) {} ";
  accepted(`${shape}function f(s: Large) { if (s.k === 'a') { s.x; g(s); } else if (s.k === 'b') { s.y; g(s); } else { s.z; g(s); } g(s); const t: Shape = s; }`);
  accepted(`${shape}function f(s: Large) { if (s.k !== 'c') { g(s); const t: { k: 'a', x: uint8 } | { k: 'b', y: uint8 } = s; } }`);
  accepted(`${shape}function f(s: Large) { switch (s.k) { case 'a': s.x; break; case 'b': s.y; break; case 'c': s.z; } g(s); }`);
  refused(`${shape}function f(s: Large) { if (s.k !== 'c') { if (s.k === 'c') { } } }`, 'rt-impossible-test');
});

test('a refinement of a type or null is read under a test of null', () => {
  const X = 'type I = { a: uint8, q: { c: uint8 | null } }; type X = (I | null) where this === null || this.a > 1; ';
  for (const read of ['x.a > 3', 'x.q.c !== null', 'x.q is { c: 3 }', 'x.q is { c: null }', '!(x.q is { c: 3 })']) {
    for (const guarded of [`x !== null && ${read}`, `x === null || ${read}`]) {
      accepted(`${X}function f(x: X) { if (${guarded}) { } }`);
      accepted(`${X}function f(x: X) where ${guarded} {}`);
    }
    if (!read.includes('x.a')) accepted(`${X}function f(x: X) where x is { a: 3 } where ${read} {}`);
    refused(`${X}function f(x: X) where ${read} {}`, 'rt-undeclared-member-use');
  }
  // A clause of the refinement may leave no null, and then nothing need guard the read.
  accepted('type I = { a: uint8 }; type X = (I | null) where this !== null; type Y = X where this.a > 1; function f(x: Y) where x.a > 3 {}');
  // What the test of null finds stands, as it does for the type itself.
  for (const type of ['X', 'I | null']) {
    refused(`${X}function f(x: ${type}) where x === null where x !== null {}`, 'rt-impossible-test');
    refused(`${X}function f(x: ${type}) where (x !== null ? x.a > 3 : x === null) {}`, 'rt-impossible-test');
    refused(`${X}function f(x: ${type}) where !(x is { a: 3 }) || 1 > x.a {}`, 'rt-impossible-test');
    accepted(`${X}function f(x: ${type}) where !(x is { a: 3 }) || x.q.c !== null {}`);
  }
  expect(evaluated(`${X}function f(x: X) where x === null || x.q is { c: 3 } { return x === null ? 'none' : String(x.a); } const i: I = { a: 7, q: { c: 3 } }; const a: any = i; const none: any = null; f(a) + f(none);`)).toBe('7none');
});

test('an alternative of a union is told apart by its members at any level of refinement', () => {
  const kinds = "type A = { k: 'a', v: uint8 } where this.v > 1; type Big = A where this.v > 2; type Huge = Big where this.v > 3; type B = { k: 'b', w: uint8 }; ";
  const calls = "String([f({ k: 'a', v: 7 }), f({ k: 'b', w: 5 })]);";
  for (const of of ['A', 'Big', 'Huge']) {
    expect(evaluated(`${kinds}function f(x: ${of} | B) { if (x.k === 'a') { return x.v; } return x.w; } ${calls}`), of).toBe('7,5');
    expect(evaluated(`${kinds}function f(x: ${of} | B) { switch (x.k) { case 'a': return x.v; case 'b': return x.w; } } ${calls}`), of).toBe('7,5');
    expect(evaluated(`${kinds}function f(x: ${of} | B) { return x is { k: 'a' } ? x.v : x.w; } ${calls}`), of).toBe('7,5');
    expect(evaluated(`${kinds}function f(x: ${of} | B) { return match (x) { when ${of}: 'refined'; when B: 'plain'; }; } ${calls}`), of).toBe('refined,plain');
    expect(evaluated(`${kinds}function f(x: ${of} | B | null) { return x is { k: 'a', v: 7 }; } ${calls}`), of).toBe('true,false');
    refused(`${kinds}function f(x: ${of} | B) { if (x.k === 'c') {} }`, 'rt-impossible-test');
    refused(`${kinds}function f(x: ${of} | B) {} f({ k: 'a', v: 7, u: 1 });`, 'rt-undeclared-member');
  }
  for (const declared of ["class K { k: 'a' = 'a'; v: uint8 = 7; } ", "interface K { k: 'a'; v: uint8; } "]) {
    accepted(`${declared}type A = K where this.v > 1; type B = { k: 'b', w: uint8 }; function f(x: A | B) { if (x.k === 'a') { return x.v; } return x.w; }`);
  }
});

test('where every alternative is a refinement, a test leaves those whose refined type admits it', () => {
  const kinds = "type A = { k: 'a', v: uint8 } where this.v > 1; type B = { k: 'b', v: int32 } where this.v < 200; function g(x: B) {} ";
  const calls = "String([f({ k: 'a', v: 3 }), f({ k: 'b', v: 5 })]);";
  expect(evaluated(`${kinds}function f(x: A | B) { if (x is { k: 'a' }) { const y: uint8 = x.v; return y; } const z: int32 = x.v; return z + 1; } ${calls}`)).toBe('3,6');
  expect(evaluated(`${kinds}function f(x: A | B) { return x is { k: 'b' } && x.v < 9; } ${calls}`)).toBe('false,true');
  expect(evaluated(`${kinds}function f(x: A | B) { return match (x) { when { k: 'a' }: x.v < 9; when { k: 'b' }: x.v < 3; }; } ${calls}`)).toBe('true,false');
  accepted(`${kinds}function f(x: A | B) { if (x is { k: 'b' }) { g(x); } }`);
  refused(`${kinds}function f(x: A | B) { if (x is { k: 'a' }) { g(x); } }`);
});

test('a refinement is accepted where the type it refines is', () => {
  for (const [declared, base, clause] of [
    ['', '{ v: uint8 }', 'this.v > 3'],
    ['class C { v: uint8 = 0; } ', 'C', 'this.v > 3'],
    ['interface I { v: uint8; } ', 'I', 'this.v > 3'],
    ['enum E { a, b, c } ', 'E', 'this !== E.a'],
    ['', '[uint8, string]', 'this[0] > 3'],
    ['', '[].<uint8>', 'this.length > 3'],
    ['', "'a' | 'b' | 'c'", "this !== 'a'"],
    ['', 'uint8 | null', 'this !== 3'],
    ['', 'uint8', 'this > 3'],
    ['', 'string', "this !== ''"],
  ] as const) {
    const near = clause.replace('> 3', '< 100').replace('!== 3', '!== 4').replace("!== ''", "!== 'z'").replace('E.a', 'E.b').replace("'a'", "'b'");
    accepted(`${declared}type R = ${base} where ${clause}; type S = R where ${near}; function g(x: ${base}) {} function h(x: R) {} function f(x: R, y: S) { g(x); g(y); h(y); const z: ${base} = y; }`);
  }
  // Another refinement of the same type is reached only by a check.
  refused('type A = uint8 where this > 3; type B = uint8 where this < 9; function f(x: A) { const y: B = x; }');
  refused(`${PERSON}function f(p: Person) { const y: Young = p; }`);
  refused('type A = uint8 where this > 3; function f(x: uint8) { const y: A = x; }');
});

test('a literal at a refinement of a refinement is built at the innermost type', () => {
  expect(evaluated(`${PERSON}const p: Young = { age: 5, name: 'n' }; String(p.age) + String(p is Young);`)).toBe('5true');
  expect(evaluated(`${PERSON}function f(): Young { return { age: 5, name: 'n' }; } f().name;`)).toBe('n');
  refused(`${PERSON}const p: Young = { age: 200, name: 'n' };`);
  refused(`${PERSON}const p: Young = { age: 2, name: 'n' };`);
  refused(`${PERSON}const p: Young = { age: 5, name: 5 };`);
  const I = 'interface I { v: uint8; } type A = I where this.v < 9; type B = A where this.v > 1; ';
  expect(evaluated(`${I}const x: B = { v: 3 }; String(x.v is uint8);`)).toBe('true');
  expect(evaluated(`${I}function f(x: B | null) { return x === null ? 0 : x.v + 1; } String(f({ v: 3 }));`)).toBe('4');
  refused(`${I}const x: B = { v: 1 };`);
  refused(`${I}const x: B = { v: 30 };`);
});

test('a member keeps its type where the clauses of a refinement read it', () => {
  accepted('type A = { v: uint8 | null } where this.v !== null; type B = A where this.v > 3;');
  accepted('type A = { v: { n: uint8 } | null } where this.v !== null; type B = A where this.v.n > 3;');
  refused("type A = { v: uint8 } where this.v > 3; type B = A where this.v === 'x';", 'rt-impossible-test');
});

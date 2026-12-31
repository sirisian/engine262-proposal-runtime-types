import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/**
 * #sec-narrowing-flow: a constant, a loop variable, a name in a pattern and the result of a function take
 * a type from the value they are given. What is only known without proof is known of them in the same way:
 * it types them, and calls no test of them dead.
 */
const field = "interface O { v: string | uint8; } const o: O = { v: 'a' }; const change = () => { o.v = 1; }; ";
const inBranch = (body: string): string => `${field}function f(o: O, g: () => void) { if (typeof o.v === 'string') { g(); ${body} } return 'b'; } f(o, change);`;

test.each([
  ['a constant', "const p = o.v; if (typeof p === 'number') { return 1; } return 2;"],
  ['a variable', "let p = o.v; if (typeof p === 'number') { return 1; } return 2;"],
  ['a constant from a constant', "const p = o.v; const q = p; if (typeof q === 'number') { return 1; } return 2;"],
  ['a name in a pattern', "const { v } = o; if (typeof v === 'number') { return 1; } return 2;"],
  ['a renamed one', "const { v: w } = o; if (typeof w === 'number') { return 1; } return 2;"],
  ['an element of a new array', "const p = [o.v]; if (typeof p[0] === 'number') { return 1; } return 2;"],
  ['a member of a new object', "const p = { v: o.v }; if (typeof p.v === 'number') { return 1; } return 2;"],
  ['a constant that a function reads', "const p = o.v; const k = () => typeof p === 'number'; return k() ? 1 : 2;"],
  ['a loop variable', "for (const p of [o.v]) { if (typeof p === 'number') { return 1; } } return 2;"],
])('%s can be tested for what an unknown call has left', (_, body) => {
  expect(evaluated(inBranch(body))).toBe('1');
});

test('the result of a function can be tested for it too', () => {
  const g = `${field}function f(o: O, g: () => void) { if (typeof o.v === 'string') { g(); return o.v; } return 'b'; } `;
  expect(evaluated(`${g}const r = f(o, change); let kind = 'text'; if (typeof r === 'number') { kind = 'number'; } kind;`)).toBe('number');
  expect(evaluated(`${g}function h() { const r = f(o, change); return typeof r === 'number' ? 'number' : 'text'; } h();`)).toBe('number');
});

test('an accessor may answer with another value the next time', () => {
  const c = "class C { n: uint32 = 0; get v(): string | uint8 { this.n += 1; return this.n > 1 ? 1 : 'a'; } } ";
  for (const body of ["if (typeof o.v === 'number') { return 1; } return 2;", "const q = o.v; if (typeof q === 'number') { return 1; } return 2;", "const { v } = o; if (typeof v === 'number') { return 1; } return 2;"]) {
    expect(evaluated(`${c}function f(o: C): any { if (typeof o.v === 'string') { ${body} } return 3; } f(new C());`)).toBe('1');
  }
});

test('such a constant is still used at the type it has taken', () => {
  expectStaticTypeError(inBranch('const p = o.v; const n: uint8 = p; return n;'));
  expectStaticTypeError(inBranch('const { v } = o; const n: uint8 = v; return n;'));
  expectStaticTypeError(inBranch('const p = o.v; const q: boolean = p; return q;'));
});

test('a declared type checks the value when it arrives', () => {
  // The Number 1 becomes a String at the first place that is declared as one, as any Number does there.
  expect(evaluated(inBranch('const p: string = o.v; return typeof p;'))).toBe('string');
  expect(evaluated(inBranch('const p = o.v; const q: string = p; return typeof q;'))).toBe('string');
  expect(evaluated(`${field}function h(q: string) { return typeof q; } function f(o: O, g: () => void) { if (typeof o.v === 'string') { g(); const p = o.v; return h(p); } return 'b'; } f(o, change);`)).toBe('string');
});

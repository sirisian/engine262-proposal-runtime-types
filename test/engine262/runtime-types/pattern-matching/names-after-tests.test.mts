import { expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, evaluatedSequence, expectEarlyError, expectStaticTypeError } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/** #sec-is-pattern: a name that `is` binds is in scope wherever the truth of the test governs, an operand and the statements after a guard included. */
const values = 'const small: any = uint8(1); const three: any = uint8(3); const big: any = uint8(200); const text: any = "abcd"; ';

const operators: readonly (readonly [string, readonly boolean[]])[] = [
  // The answers for 1, 3 and 200.
  ['n > 2', [false, true, true]],
  ['n === 3', [false, true, false]],
  ['n !== 3', [true, false, true]],
  ['n % 2 === 1', [true, true, false]],
  ['!(n < 100)', [false, false, true]],
  ['String(n) === "3"', [false, true, false]],
  ['n + 1 === 4', [false, true, false]],
  ['(n | 1) === 3', [false, true, false]],
  ['[n].includes(3)', [false, true, false]],
  ['((m: uint8) => m > 2)(n)', [false, true, true]],
];
const positions: readonly (readonly [string, (test: string) => string])[] = [
  ['an if', (condition) => `if (${condition}) { return true; } return false;`],
  ['a while', (condition) => `while (${condition}) { return true; } return false;`],
  ['a for', (condition) => `for (; ${condition};) { return true; } return false;`],
  ['a return', (condition) => `return ${condition};`],
  ['an argument', (condition) => `return Boolean(${condition});`],
  ['a conditional', (condition) => `return ${condition} ? true : false;`],
  ['a do loop', (condition) => `let i = 0; do { i++; if (i > 1) { return true; } } while (${condition}); return false;`],
];
for (const [name, place] of positions) {
  test.each(operators)(`an operand after the test, in ${name}: %s`, (operand, expected) => {
    for (const [index, value] of ['small', 'three', 'big', 'text'].entries()) {
      const answer = String(expected[index] ?? false);
      expect(evaluated(`${values}function f(v: any): boolean { ${place(`(v is let n: uint8) && ${operand}`)} } String(f(${value}));`), value).toBe(answer);
      expect(evaluated(`${values}function f(v: any): boolean { ${place(`!(!(v is let n: uint8) || !(${operand}))`)} } String(f(${value}));`), value).toBe(answer);
    }
  });
}

test('two tests bind two names, and either is an operand of what follows', () => {
  const source = (condition: string) => `${values}function f(v: any, w: any): string { return ${condition} ? 'yes' : 'no'; } `;
  const both = source('(v is let n: uint8) && (w is let s: string) && s.length > Number(n)');
  expect(evaluated(`${both}f(three, text) + f(big, text) + f(text, text) + f(three, three);`)).toBe('yesnonono');
  const nested = source('(v is { a: let a: uint8 }) && ((w is { b: let b: uint8 }) ? a < b : a > 100)');
  expect(evaluated(`${nested}f({ a: small }, { b: three }) + f({ a: big }, {}) + f({ a: three }, {});`)).toBe('yesyesno');
});

test.each([
  ['a return', 'if (!(v is let n: uint8)) return "no"; return String(n + 1);'],
  ['a block that returns', 'if (!(v is let n: uint8)) { const why = "no"; return why; } return String(n + 1);'],
  ['a throw', 'try { if (!(v is let n: uint8)) throw 1; return String(n + 1); } catch { return "no"; }'],
  ['a break', 'for (;;) { if (!(v is let n: uint8)) break; return String(n + 1); } return "no";'],
  ['a continue', 'for (const each of [v]) { if (!(each is let n: uint8)) continue; return String(n + 1); } return "no";'],
  ['a labelled break', 'out: { if (!(v is let n: uint8)) break out; return String(n + 1); } return "no";'],
  ['an else that returns', 'if (v is let n: uint8) { v = null; } else { return "no"; } return String(n + 1);'],
  ['an else after a branch that completes', 'if (!(v is let n: uint8)) { return "no"; } else { v = n; } return String(n + 1);'],
  ['a switch with a default', 'if (!(v is let n: uint8)) { switch (1) { default: return "no"; } } return String(n + 1);'],
  ['a try whose handler returns too', 'if (!(v is let n: uint8)) { try { return "no"; } catch { return "no"; } } return String(n + 1);'],
  ['a loop without an end', 'if (!(v is let n: uint8)) { while (true) { return "no"; } } return String(n + 1);'],
  ['a label that nothing breaks to', 'on: if (!(v is let n: uint8)) { return "no"; } return String(n + 1);'],
  ['a clause of a switch', 'switch (1) { case 1: if (!(v is let n: uint8)) return "no"; return String(n + 1); } return "";'],
  ['a do expression', 'return do { if (!(v is let n: uint8)) { return "no"; } String(n + 1); };'],
])('a guard leaves its name to the statements after it: %s', (_name, body) => {
  expect(evaluated(`${values}function f(v: any): string { ${body} } f(three) + f(text);`)).toBe('4no');
});

test.each([
  ['a method', 'class C { f(v: any): string { if (!(v is let n: uint8)) { return "no"; } return String(n + 1); } } const c = new C(); c.f(three) + c.f(text);'],
  ['an arrow function', 'const f = (v: any): string => { if (!(v is let n: uint8)) { return "no"; } return String(n + 1); }; f(three) + f(text);'],
  ['a generator', 'function* g(v: any): Generator.<string, void, any> { if (!(v is let n: uint8)) { yield "no"; return; } yield String(n + 1); } [...g(three), ...g(text)].join("");'],
  ['a function without types beside a typed one', 'const t: uint8 = 1; function f(v) { if (!(v is let n)) { return "no"; } return String(n) + "no"; } f(4);'],
  ['a static block', 'class C { static text: string = ""; static { for (const v of [three, text]) { if (!(v is let n: uint8)) { C.text += "no"; continue; } C.text += String(n + 1); } } } C.text;'],
  ['two names of one test', 'function f(v: any, w: any): string { if (!(v is let n: uint8) || !(w is let s: string)) { return "no"; } return String(s.length) + (n === 3 ? "" : "?"); } f(three, text) + f(text, text);'],
  ['a pattern of members', 'function f(v: any): string { if (!(v is { a: let n: uint8, b: [let first, _] })) { return "no"; } return String(n + first); } f({ a: three, b: [small, 9] }) + f(text);'],
  ['one name of two alternatives', 'function f(v: any): string { if (!(v is { a: let n: uint8 } or { b: let n: uint8 })) { return "no"; } return String(n + 1); } f({ b: three }) + f({ c: three });'],
])('%s', (_name, source) => {
  expect(evaluated(values + source)).toBe('4no');
});

test('a loop that only its test can end leaves its name to the statements after it', () => {
  const next = `${values}const inputs = [text, null, three]; function read(): any { return inputs.shift(); } `;
  expect(evaluated(`${next}function f(v: any): string { while (!(v is let n: uint8)) { v = read(); } return String(n + 1); } f(text);`)).toBe('4');
  expect(evaluated(`${next}function f(): string { let v: any; do { v = read(); } while (!(v is let n: uint8)); return String(n + 1); } f();`)).toBe('4');
  expect(evaluated(`${next}function f(): string { for (let v: any = read(); !(v is let n: uint8); v = read()) {} return String(n + 1); } f();`)).toBe('4');
  expect(evaluated(`${next}function f(v: any): string { while (!(v is let n: uint8)) { for (;;) { break; } v = read(); if (v === null) { continue; } } return String(n + 1); } f(text);`)).toBe('4');
  // A closure made in the loop reads the name once the loop has ended.
  expect(evaluated(`${next}function f(v: any): string { const later: [].<() => string> = []; while (!(v is let n: uint8)) { later.push(() => String(n + 1)); v = read(); } return later[0](); } f(text);`)).toBe('4');
});

test.each([
  ['a loop that a break can end', 'while (!(v is let n: uint8)) { break; } return String(n);'],
  ['a do loop that a break can end', 'do { if (v === 1) { break; } } while (!(v is let n: uint8)); return String(n);'],
  ['a labelled loop that a break to its label can end', 'on: while (!(v is let n: uint8)) { for (;;) { break on; } } return String(n);'],
  ['a test whose branch breaks to its own label', 'on: if (!(v is let n: uint8)) { break on; } return String(n);'],
  ['a branch that can complete', 'if (!(v is let n: uint8)) { v = null; } return String(n);'],
  ['a call that never returns', 'if (!(v is let n: uint8)) { fail(); } return String(n);'],
  ['a switch that covers without a default', 'if (!(v is let n: uint8)) { switch (E.A) { case E.A: return ""; } } return String(n);'],
  ['two branches that return', 'if (!(v is let n: uint8)) { return ""; } else { return String(n); } return String(n);'],
  ['a guard in a nested block', '{ if (!(v is let n: uint8)) { return ""; } } return String(n);'],
  ['a guard under another test', 'if (v !== null) if (!(v is let n: uint8)) { return ""; } return String(n);'],
  ['the branch where the test failed', 'if (!(v is let n: uint8)) { return String(n); } return "";'],
  ['the body of a loop whose test failed', 'while (!(v is let n: uint8)) { v = n; } return "";'],
  ['an operand where the test failed', 'return (v is let n: uint8) || n > 2 ? "" : "x";'],
  ['an operand before the test', 'return n > 2 && (v is let n: uint8) ? "" : "x";'],
])('the name is out of scope after %s', (_name, body) => {
  expectStaticTypeError(`enum E { A } function fail(): never { throw 1; } function f(v: any): string { ${body} } f(1);`);
});

test('a name that a guard declares is one of the names of its block', () => {
  const twice = (body: string) => expectEarlyError(`function f(v: any, w: any): string { ${body} } f(1, 2);`, 'SyntaxError');
  twice('if (!(v is let n: uint8)) { return ""; } if (!(w is let n: uint8)) { return ""; } return String(n);');
  twice('if (!(v is let n: uint8)) { return ""; } const n = 1; return String(n);');
  twice('let n = 1; if (!(v is let n: uint8)) { return ""; } return String(n);');
  twice('var n = 1; if (!(v is let n: uint8)) { return ""; } return String(n);');
  twice('if (!(v is let n: uint8)) { return ""; } { var n = 1; } return String(n);');
  twice('if (!(v is let v: uint8)) { return ""; } return String(v);');
  twice('if (!(v is let n: uint8) || !(w is let n: uint8)) { return ""; } return String(n);');
  // Two tests whose names stay inside their branches can bind the same one, and an inner block can declare it again.
  expect(evaluated(`${values}function f(v: any): string { if (v is let n: uint8) { return String(n); } if (v is let n: string) { return n; } return ""; } f(three) + f(text);`)).toBe('3abcd');
  expect(evaluated(`${values}function f(v: any): string { if (!(v is let n: uint8)) { return ""; } { const n = "inner"; return n; } } f(three);`)).toBe('inner');
});

test('a name is read as any other of its block', () => {
  // Before its test it has no value yet, and a function that reads it can be made earlier.
  expect(evaluated(`${values}function f(v: any): string { const read = () => String(n + 1); let early = ''; try { early = read(); } catch (e) { early = e.name; } if (!(v is let n: uint8)) { return ""; } return early + read(); } f(three);`)).toBe('ReferenceError4');
  expect(evaluated(`${values}const n: string = 'outer'; function f(v: any): uint8 { if (!(v is let n: uint8)) { return 0; } function inner(): uint8 { return n; } return inner(); } String(f(three)) + n;`)).toBe('3outer');
  // It is typed, immutable, and no constant.
  expectStaticTypeError('function f(v: any): string { if (!(v is let n: uint8)) { return ""; } const s: string = n; return s; }');
  expectStaticTypeError('function f(v: any): uint8 { if (!(v is let n: uint8)) { return 0; } n = 5; return n; }');
  expectStaticTypeError('function f(v: any): string { if (!(v is let n: uint8)) { return ""; } return n === 300 ? "a" : "b"; }');
  expect(evaluated(`${values}const n = 4; function f(v: any): string { if (!(v is let n: uint8)) { return ""; } return n === 3 ? "three" : "other"; } f(three);`)).toBe('three');
});

test('a name declared at the top of a Script is seen by later scripts, and one of a module can be exported', async () => {
  const declares = `${values}if (!(three is let n: uint8)) { throw 1; }`;
  expect(evaluatedSequence([declares, 'String(n + 1);'])).toBe('4');
  const dep = 'const three: any = uint8(3); if (!(three is let n: uint8)) { throw 1; } export { n };';
  const graph = async (main: string) => (await observeModuleGraph({ dep, main })).status;
  expect(await graph('import { n } from "dep"; const m: uint8 = n; if (m !== 3) { throw 1; }')).toBe('fulfilled');
  expect(await graph('import { n } from "dep"; const m: string = n;')).toBe('rejected');
});

test('plain JavaScript is not touched', () => {
  expect(evaluatedFlagOff('function f(v) { if (!v) return "no"; let n = 1; return "yes" + n; } f(0) + f(1);')).toBe('noyes1');
});

test('a name that a pattern takes from a type is one too', () => {
  expect(evaluated("function f(T: type): any { if (!(T is extends [].<const E>)) return 'none'; return String(E); } f([].<uint8>) + f(string);")).toBe('uint.<8>none');
  expect(evaluated("function f(T: type): any { if (!(T is extends Map.<const K, const V>)) return 'none'; return String(K) + String(V); } f(type Map.<string, uint8>) + f(string);")).toBe('stringuint.<8>none');
  expectStaticTypeError("function f(T: type): any { if (!(T is extends [].<const E>)) return 'none'; E = string; return E; }");
});

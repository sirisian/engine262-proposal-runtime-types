import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript, ok } from '../harness.mts';

// What a test finds of a value holds in the branch it guards (#sec-narrowing),
// wherever the value is used there: as the receiver of a call, in a callback, in
// a function with or without a written result type. Only code that lacks the test
// is refused, at its own place.

const D = "class Logger { name: string = 'log'; count: uint8 = 0; write(s: string): string { this.count += 1; return s; } async flush(): Promise.<string, any> { return 'done'; } } ";
const tests: [test: string, type: string][] = [
  ['$ !== null', 'Logger | null'], ['$ !== undefined', 'Logger | undefined'], ['$', 'Logger | null'], ['!!$', 'Logger | null'], ['$ is Logger', 'Logger | string'],
  ["typeof $ === 'object'", 'Logger | string'], ['$ instanceof Logger', 'Logger | null'], ['!($ === null)', 'Logger | null'],
];
const uses: [name: string, use: string][] = [
  ['a statement', "$.write('x');"], ['a const', "const s = $.write('x');"], ['an argument', "String($.write('x'));"], ['a condition', "if ($.write('x') === 'y') { }"],
  ['an operand', "const t = 'a' + $.write('x');"], ['a store', '$.count = 1;'], ['an update', '$.count += 1;'], ['a member', '$.name;'],
];
const places: [name: string, make: (type: string, body: (place: string) => string) => string][] = [
  ['a parameter', (type, body) => `function f(v: ${type}) { ${body('v')} }`],
  ['a parameter of a function with a result type', (type, body) => `function f(v: ${type}): void { ${body('v')} }`],
  ['a parameter of an arrow function', (type, body) => `const f = (v: ${type}) => { ${body('v')} };`],
  ['a parameter of a method', (type, body) => `class M { f(v: ${type}) { ${body('v')} } }`],
  ['a parameter of a constructor', (type, body) => `class M { constructor(v: ${type}) { ${body('v')} } }`],
  ['a local variable', (type, body) => `function f(u: ${type}) { let v: ${type} = u; ${body('v')} }`],
  ['a variable that a function stores to', (type, body) => `let v: ${type} = new Logger(); function set(u: ${type}): void { v = u; } function f() { ${body('v')} }`],
  ['a member', (type, body) => `class M { v: ${type} = new Logger(); f() { ${body('this.v')} } }`],
  ['a member, with a result type', (type, body) => `class M { v: ${type} = new Logger(); f(): string { ${body('this.v')} return 'ok'; } }`],
  ['a member of a member', (type, body) => `class M { v: ${type} = new Logger(); } class N { m: M = new M(); f() { ${body('this.m.v')} } }`],
  ['a member of an object type', (type, body) => `function f(o: { v: ${type} }) { ${body('o.v')} }`],
];

test.each(places)('a use of %s after a test loads', (_, make) => {
  for (const [guard, type] of tests) {
    for (const [name, use] of uses) {
      const source = `${D}${make(type, (place) => `if (${guard.replaceAll('$', place)}) { ${use.replaceAll('$', place)} }`)} 'loads';`;
      expect(ok(source), `${guard}: ${name}`).toBe(true);
    }
  }
});

test.each([
  ['an early return', 'if (v === null) { return; } v.write("x");'],
  ['a throw', 'if (v === null) { throw new Error(); } v.write("x");'],
  ['a loop', 'while (v !== null) { v.write("x"); return; }'],
  ['a conditional expression', 'const s = v !== null ? v.write("x") : "";'],
  ['a logical operator', 'v !== null && v.write("x");'],
  ['a nullish operator', 'const s = (v ?? new Logger()).write("x");'],
  ['the use in the branch, twice', 'if (v !== null) { v.write("x"); v.write("y"); }'],
])('after %s, in a function without a result type', (_, body) => {
  for (const make of [(b: string) => `function f(v: Logger | null) { ${b} }`, (b: string) => `async function f(v: Logger | null) { ${b} }`, (b: string) => `const f = (v: Logger | null) => { ${b} };`]) {
    expect(ok(`${D}${make(body)} 'loads';`), body).toBe(true);
  }
});

test('the operand of an await, in each kind of async function', () => {
  for (const make of [(b: string) => `async function f(v: Logger | null) { ${b} }`, (b: string) => `const f = async (v: Logger | null) => { ${b} };`, (b: string) => `class M { async f(v: Logger | null) { ${b} } }`]) {
    expect(ok(`${D}${make('if (v !== null) { await v.flush(); }')} 'loads';`)).toBe(true);
    expect(ok(`${D}${make('if (v !== null) { const s = await v.flush(); return s; } return "";')} 'loads';`)).toBe(true);
  }
});

test.each([
  ['reads a member', 'xs.map((i) => log.name + i)'],
  ['calls a method', "xs.map((i) => log.write('x'))"],
  ['declares a variable', 'xs.map((i) => { const n = log.name; return n + i; })'],
  ['has a result type', 'xs.map((i): string => log.name + i)'],
  ['is a function expression', 'xs.map(function (i) { return log.name + i; })'],
  ['stands in another callback', 'xs.map((i) => xs.map((j) => log.name + j).join(""))'],
])('a callback that %s, after an early return and in the branch', (_, use) => {
  const guarded = `${D}function f(xs: [].<uint8>, log: Logger | null): any { if (log === null) { return []; } return ${use}; }`;
  const branch = `${D}function f(xs: [].<uint8>, log: Logger | null): any { if (log !== null) { return ${use}; } return []; }`;
  expect(ok(`${guarded} 'loads';`)).toBe(true);
  expect(ok(`${branch} 'loads';`)).toBe(true);
  expect(evaluated(`${guarded} String(f([1, 2], new Logger()).length);`)).toBe('2');
});

test.each([
  ['the union that a member tells apart', "type S = { kind: 'a', go(): string } | { kind: 'b', stop(): string }; function f(s: S) { switch (s.kind) { case 'a': s.go(); break; case 'b': s.stop(); } }"],
  ['the same with a comparison', "type S = { kind: 'a', go(): string } | { kind: 'b', stop(): string }; function f(s: S) { if (s.kind === 'a') { s.go(); } else { s.stop(); } }"],
])('a method call after %s', (_, source) => expect(ok(`${source} 'loads';`)).toBe(true));

// -- what lacks the test is refused, at its own place ----------------------------------------
test.each([
  ['a call without a test', 'function f(v: Logger | null) { v.write("x"); }', 'v.write'],
  ['a call after the branch', 'function f(v: Logger | null) { if (v !== null) { v.write("x"); } v.count; }', 'v.count'],
  ['a member in a callback', 'function f(v: Logger | null, xs: [].<uint8>) { xs.map((i) => v.name); }', 'v.name'],
  ['a call on a value known to be null', 'function f(v: Logger | null) { if (v === null) { v.write("x"); } }', 'v.write'],
])('%s is still refused, and named where it stands', (_, code, place) => {
  const source = `${D}${code}`;
  const seen = observeScript(source);
  expect(seen).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(['RT_UNDECLARED_MEMBER', 'RT_PROPERTY_RECEIVER']).toContain(seen.diagnostic?.code);
  const { start, end } = seen.diagnostic!.location!;
  expect(source.slice(start, end)).toMatch(place);
  expect(end - start).toBeLessThan(place.length + 6);
});

// #sec-inferred-result-type: working out the result of a function reads its
// variables, and reads them after the tests that come before them.
test.each([
  ["const u = m.get('a'); if (u === undefined) return 'none'; const n: string = u.name; return n;", 'ann'],
  ["const u = m.get('a'); if (!u) return; const n: string = u.name; let k: string; k = u.name; return n + k;", 'annann'],
  ["const u: U | null = m.get('a') ?? null; if (u === null) return ''; const g = () => { const n: string = u.name; return n; }; return g();", 'ann'],
  ["for (const u of [m.get('a'), m.get('b')]) { if (!u) continue; const n: string = u.name; return n; }", 'ann'],
])('typed variables after a test, in a function without a result type: %s', (body, value) => {
  const source = (code: string): string => `{ class U { name: string = 'ann'; } function f(m: Map.<string, U>) { ${code} } String(f(new Map([['a', new U()]]))); }`;
  expect(evaluated(source(body))).toBe(value);
  expectStaticTypeError(source(body.replace(/if \([^)]*\) (return( '\w*')?|continue);/, '')));
});

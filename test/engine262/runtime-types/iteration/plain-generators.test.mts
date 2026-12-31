import { describe, expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, ok, settledAfterJobs } from '../harness.mts';

/**
 * #sec-generator-types: a generator without an annotation yields and returns what its
 * body says, where that is known, and any value can be sent to it.
 */
const forms: [name: string, declare: (body: string) => string][] = [
  ['a declaration', (body) => `function* g() { ${body} } const i = g();`],
  ['an expression', (body) => `const g = function* () { ${body} }; const i = g();`],
  ['a class method', (body) => `class C { *g() { ${body} } } const i = new C().g();`],
  ['a static method', (body) => `class C { static *g() { ${body} } } const i = C.g();`],
  ['a method of an object', (body) => `const o = { *g() { ${body} } }; const i = o.g();`],
];
describe.each(['', 'const typed: uint8 = 1; '])('in a script that begins with "%s"', (start) => {
  test.each(forms)('%s receives a value', (_, declare) => {
    expect(evaluated(`${start}${declare('const x = yield 1; return x;')} i.next(); String(i.next(5).value);`)).toBe('5');
    expect(evaluated(`${start}${declare("const x = yield 1; const y = yield x; return x + y;")} i.next(); i.next('a'); i.next('b').value;`)).toBe('ab');
  });
  test('and so does one that another delegates to', () => {
    expect(evaluated(`${start}function* inner() { const x = yield 1; return x; } function* g() { return yield* inner(); } const i = g(); i.next(); String(i.next(5).value);`)).toBe('5');
  });
  test('an async generator receives a value', () => {
    expect(settledAfterJobs(`${start}async function* g() { const x = yield 1; return x; } const i = g(); globalThis.settled = 'pending'; i.next().then(() => i.next(5)).then((r) => { globalThis.settled = String(r.value); });`)).toBe('5');
  });
});

test('a yielded value that is typed says nothing of what is sent', () => {
  expect(evaluated('function* g(n: uint8) { const x = yield n; return x; } const i = g(1); i.next(); String(i.next("sent").value);')).toBe('sent');
});

test('the known parts are compared with a written type', () => {
  const G = 'function* count(n: uint8) { yield n; } ';
  for (const type of ['Generator.<uint8>', 'Generator.<uint8, void, string>', 'Iterator.<uint8>', 'Iterable.<uint8>', 'IterableIterator.<uint8>', 'Generator.<uint8 | string>', 'Iterable.<any>']) {
    expect(evaluated(`${G}const h: ${type} = count(1); String(h !== undefined);`), type).toBe('true');
  }
  for (const type of ['Generator.<string>', 'Iterable.<string>', 'Generator.<uint8, string, void>', 'AsyncGenerator.<uint8>', 'number', 'string', '[].<uint8>']) expectStaticTypeError(`${G}const h: ${type} = count(1);`);
});

test('a plain generator fits every written type that it can satisfy', () => {
  for (const type of ['Generator.<number>', 'Generator.<uint8, string, void>', 'Iterable.<number>', 'Iterator.<number>']) {
    expect(ok(`function* g() { yield 1; } const h: ${type} = g();`), type).toBe(true);
  }
  expectStaticTypeError('function* g() { yield 1; } const n: number = g();');
  expectStaticTypeError('async function* g() { yield 1; } const n: Generator.<number> = g();');
  expect(evaluated('function* g() { yield 1; } const v := g(); String(v.next().value);')).toBe('1');
  expect(evaluated('function* g() { yield 1; } const list: [].<Generator.<any, any, any>> = [g()]; String(list[0].next().value);')).toBe('1');
});

test('a written generator keeps what it says', () => {
  expectStaticTypeError('function* g(): uint8 { yield 1; } g().next(5);');
  expectStaticTypeError('function* g(): Generator.<uint8, void, uint8> { const x: string = yield 1; }');
  expectStaticTypeError("function* g(): Generator.<uint8, void, uint8> { yield 1; } g().next('a');");
  expect(evaluated('function* g(): Generator.<uint8, uint8, uint8> { const x = yield 1; return x; } const i = g(); i.next(); String(i.next(7).value);')).toBe('7');
});

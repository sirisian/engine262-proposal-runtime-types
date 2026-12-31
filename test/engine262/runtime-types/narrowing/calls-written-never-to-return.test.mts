import { expect, test } from 'vitest';
import {
  evaluated, evaluatedSequence, expectEarlyError, expectStaticTypeError, settledAfterJobs,
} from '../harness.mts';

/**
 * #sec-divergence: a call that is written never to return, in a Script, where the call of unknown code before it may have
 * replaced the function. The program is judged by what is wrong whether or not it returns, and the checks that rest on it stay.
 */
const fail = "function fail(): never { throw new RangeError('stopped'); } ";
const stop = "async function stop(): Promise.<never> { throw new RangeError('stopped'); } ";
/** Code that nobody knows, and code that replaces the function by one that returns. */
const [quiet, mock] = ['() => { }', '() => { globalThis.fail = () => 5; globalThis.stop = async () => 5; }'];

/** The kind of error that a call throws. The functions stand at the top of the Script, where they can be replaced. */
const thrownBy = (source: string, call: string) => evaluated(`${source}let kind = 'none'; try { ${call} } catch (e) { kind = e.constructor.name; } kind;`);

test('a function may end with it', () => {
  for (const body of ['c(); fail();', 'fail(); c();', 'c(); fail(); c();', 'c(); { fail(); }', 'c(); if (c) fail(); else fail();', 'c(); if (c) return 1; fail();',
    'c(); (fail());', 'c(); try { return 1; } catch { fail(); }', 'c(); do { fail(); } while (c);', 'c(); switch (c) { case 1: return 1; default: fail(); }']) {
    expect([body, evaluated(`${fail}function g(c: any): uint8 { ${body} } 'loads';`)]).toEqual([body, 'loads']);
  }
  expect(thrownBy(`${fail}function g(c: any): uint8 { c(); fail(); } `, `g(${quiet});`)).toBe('RangeError');
  expect(evaluated(`${fail}class A { m(c: any): uint8 { c(); fail(); } } const f = (c: any): uint8 => { c(); fail(); }; 'loads';`)).toBe('loads');
});

test('where a mock returns, the end of the function is checked', () => {
  const g = `${fail}function g(c: any): uint8 { c(); fail(); } `;
  expect(thrownBy(g, `g(${mock});`)).toBe('TypeError');
  // A type that has *undefined* has it here.
  expect(evaluated(`${fail}function g(c: any): uint8 | undefined { c(); fail(); } String(g(${mock}));`)).toBe('undefined');
  expect(evaluated(`${fail}function g(c: any): any { c(); fail(); } String(g(${mock}));`)).toBe('undefined');
  expect(evaluated(`${fail}function g(c: any): void { c(); fail(); } String(g(${mock}));`)).toBe('undefined');
  // What follows the call still runs.
  expect(evaluated(`${fail}function g(c: any, log: [].<string>): uint8 { c(); fail(); log.push('after'); return 1; } const log: [].<string> = []; g(${mock}, log) + log[0];`)).toBe('1after');
});

test('a test before it narrows what follows', () => {
  const h = `${fail}function h(c: any, s: string | null): string { c(); if (s === null) fail(); return s; } `;
  expect(evaluated(`${h}h(${quiet}, 'x');`)).toBe('x');
  expect(thrownBy(h, `h(${quiet}, null);`)).toBe('RangeError');
  // The check of the result is not left out, since a mock may return.
  expect(evaluated(`${h}h(${mock}, 'x');`)).toBe('x');
  expect(thrownBy(h, `h(${mock}, null);`)).toBe('TypeError');
});

test.each([
  ['a block', 'c(); if (s === null) { fail(); } return s;'],
  ['an else', 'c(); if (s !== null) { c(); } else { fail(); } return s;'],
  ['a call between', 'c(); if (s === null) fail(); c(); return s;'],
  ['a call after the test', 'if (s === null) { c(); fail(); } return s;'],
  ['a member', 'c(); if (s === null) fail(); return s.trim();'],
  ['a copy', 'c(); if (s === null) fail(); const t: string = s; return t;'],
  ['a loop', 'c(); while (s === null) { fail(); break; } return s;'],
  ['a switch', 'c(); switch (s) { case null: fail(); } return s;'],
  ['two calls', 'c(); if (s === null) { fail(); } if (s === "") { fail(); } return s;'],
  ['a comma', 'c(); if (s === null) (c(), fail()); return s;'],
])('it narrows through %s', (_name, body) => {
  const h = `${fail}function h(c: any, s: string | null): string { ${body} } `;
  expect(evaluated(`${h}h(${quiet}, 'x');`)).toBe('x');
  expect(thrownBy(h, `h(${quiet}, null);`)).toBe('RangeError');
  expect(thrownBy(h, `h(${mock}, null);`)).toBe('TypeError');
});

test('nothing is called dead because of it', () => {
  expect(evaluated(`${fail}function h(c: any, s: string | null): string { c(); if (s === null) fail(); if (s === null) return 'a mock'; return s; } h(${mock}, null);`)).toBe('a mock');
  expect(evaluated(`${fail}function h(c: any, s: string | null): string { c(); if (s === null) fail(); return s ?? 'a mock'; } h(${mock}, null);`)).toBe('a mock');
  // Where the function can't have been replaced, it is dead.
  expectStaticTypeError(`const fail = (): never => { throw 1; }; function h(c: any, s: string | null): string { c(); if (s === null) fail(); if (s === null) return 'a mock'; return s; }`);
});

test('an `await` of it counts as the call does', async () => {
  const h = `${stop}async function h(c: any, s: string | null): Promise.<string> { c(); if (s === null) await stop(); return s; } `;
  const settle = (call: string) => settledAfterJobs(`${h}${call}.then((v) => { globalThis.settled = v; }, (e) => { globalThis.settled = e.constructor.name; });`);
  expect(await settle(`h(${quiet}, 'x')`)).toBe('x');
  expect(await settle(`h(${quiet}, null)`)).toBe('RangeError');
  expect(await settle(`h(${mock}, null)`)).toBe('TypeError');
  const g = `${stop}async function g(c: any): Promise.<uint8> { c(); await stop(); } `;
  expect(await settledAfterJobs(`${g}g(${quiet}).then((v) => { globalThis.settled = v; }, (e) => { globalThis.settled = e.constructor.name; });`)).toBe('RangeError');
  expect(await settledAfterJobs(`${g}g(${mock}).then((v) => { globalThis.settled = v; }, (e) => { globalThis.settled = e.constructor.name; });`)).toBe('TypeError');
});

test('what is wrong either way is still refused', () => {
  expectStaticTypeError(`${fail}function g(c: any): uint8 { c(); fail(); return 'x'; }`);
  expectStaticTypeError(`${fail}function h(c: any, s: string | null): uint8 { c(); if (s === null) fail(); return s; }`);
  expectStaticTypeError(`${fail}function h(c: any, s: string | null): string { c(); if (s !== null) fail(); return s; }`);
  expectStaticTypeError(`${fail}function h(c: any, s: string | null | uint8): string { c(); if (s === null) fail(); return s; }`);
  expectEarlyError(`${fail}function g(c: any, d: boolean): uint8 { c(); if (d) fail(); }`, 'SyntaxError');
  // A function that is written to return ends nothing, and neither does one whose `never` is only inferred.
  expectEarlyError('function one(): uint8 { return 1; } function g(c: any): uint8 { c(); one(); }', 'SyntaxError');
  expectStaticTypeError('function one(): uint8 { return 1; } function h(c: any, s: string | null): string { c(); if (s === null) one(); return s; }');
  expectEarlyError('function boom() { throw 1; } function g(c: any): uint8 { c(); boom(); }', 'SyntaxError');
  expectStaticTypeError('function boom() { throw 1; } function h(c: any, s: string | null): string { c(); if (s === null) boom(); return s; }');
  // One that this source assigns is not the function that is written.
  expectEarlyError(`${fail}const other: any = () => 5; fail = other; function g(c: any): uint8 { c(); fail(); }`, 'SyntaxError');
});

test('a function of an earlier Script counts as well', () => {
  expect(evaluatedSequence([fail, "function h(c: any, s: string | null): string { c(); if (s === null) fail(); return s; } h(() => { }, 'x');"])).toBe('x');
  expect(evaluatedSequence([fail, "function g(c: any): uint8 { c(); fail(); } 'loads';"])).toBe('loads');
});

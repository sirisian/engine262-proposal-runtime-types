import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, ok, settledAfterJobs } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const one = 'function one(): Promise.<uint8, string> { return Promise.resolve(1); } ';
const pair = 'const t: [uint8, Promise.<string, boolean>] = [1, Promise.resolve("s")]; ';

test('plain values contribute fulfillments while only promises supply rejection evidence', () => {
  expect(ok(one + 'const p: Promise.<[].<uint8>, string> = Promise.all([one(), 2]);')).toBe(true);
  expect(ok(one + 'const p: Promise.<[].<uint8>, string | boolean> = Promise.all([2, one(), Promise.reject(false)]);')).toBe(true);
  expectStaticTypeError(one + 'const p: Promise.<[].<uint8>, string> = Promise.all([one(), Promise.reject(false), 2]);');
  expectStaticTypeError(one + 'const p: Promise.<[].<uint8>, boolean> = Promise.all([Promise.resolve(one()), 2]);');
  expectStaticTypeError(one + 'const t: any = 1; const p: Promise.<[].<uint8>, boolean> = Promise.all([one(), t]);');
  expectStaticTypeError('function f(t: Promise.<any, string>) { const p: Promise.<[].<uint8>, boolean> = Promise.all([t, 2]); }');
});

test('a fresh fulfillment destination applies through nested producers and literal spreads', () => {
  expect(ok(`
    function send<T: type>(x: T): Promise.<T, string> { return Promise.resolve(x); }
    const p: Promise.<[].<uint8>, string> = Promise.all([send(2), ...[Promise.resolve(Promise.resolve(1)), 3]]);
    const q: Promise.<[].<[].<uint8>>> = Promise.all([Promise.all([1, 2]), [2, 3]]);
  `)).toBe(true);
  for (const value of ['300', '"x"', ', 2', '...[1, "x"]', '{ then: 2 }']) {
    expectStaticTypeError(one + `const p: Promise.<[].<uint8>> = Promise.all([one(), ${value}]);`);
  }
});

test('stored contributions retain their declared types, including union members and variadic tails', () => {
  expect(ok(one + `
    const xs: [].<uint8 | Promise.<uint8, string>> = [(2 := uint8), one()];
    const p: Promise.<[].<uint8>, string> = Promise.all(xs);
    function collect(t: [uint8, ...[].<Promise.<uint8, string>>]) {
      const q: Promise.<[].<uint8>, string> = Promise.all(t);
      const r: Promise.<[].<uint8>, string> = Promise.all([...t]);
    }
  `)).toBe(true);
  for (const input of ['xs', '[...xs]']) {
    expectStaticTypeError(`const xs: [].<number> = [2]; const p: Promise.<[].<uint8>> = Promise.all(${input});`);
  }
  expectStaticTypeError('const xs = new Set.<uint8>([2]); const p: Promise.<[].<string>> = Promise.all(xs);');
});

test('tuple results preserve order, length and the error type of each settled position', () => {
  expect(ok(pair + `
    const p: Promise.<[uint8, string], boolean> = Promise.all(t);
    const spread: Promise.<[uint8, string], boolean> = Promise.all([...t]);
    const q: Promise.<[PromiseSettledResult.<uint8, never>, PromiseSettledResult.<string, boolean>], undefined> =
      Promise.allSettled(t);
  `)).toBe(true);
  expectStaticTypeError(pair + 'const p: Promise.<[string, uint8], boolean> = Promise.all(t);');
  expectStaticTypeError(pair + 'const p: Promise.<[string, uint8], boolean> = Promise.all([...t]);');
  expectStaticTypeError(pair + 'const p: Promise.<[uint8, string], number> = Promise.all(t);');
  expectStaticTypeError(pair + `
    const q: Promise.<[PromiseSettledResult.<uint8, never>, PromiseSettledResult.<string, string>], undefined> =
      Promise.allSettled(t);
  `);
  expectStaticTypeError('const e: [] = []; const p: Promise.<[uint8]> = Promise.all(e);');
  expectStaticTypeError('const t: any = []; const p: Promise.<[uint8]> = Promise.all([1, ...t, 2]);');
  expectStaticTypeError('const t: any = []; const p: Promise.<[uint8, string]> = Promise.all([1, ...t, 2]);');
  for (const items of ['[]', '[1, 2]']) {
    expectStaticTypeError(`const q: Promise.<[uint8]> = Promise.all(${items});`);
  }
  expect(ok(one + 'const xs: any = ["x"]; const p: Promise.<[uint8, string]> = Promise.all([one(), ...xs]);')).toBe(true);
});

test('race and any describe one winner and have different rejection contracts', () => {
  expect(ok(one + 'const p: Promise.<uint8, string> = Promise.race([one(), 2]);')).toBe(true);
  expect(ok(one + 'const p: Promise.<uint8, AggregateError> = Promise.any([one(), 2]);')).toBe(true);
  expectStaticTypeError(one + 'const p: Promise.<uint8, string> = Promise.race([one(), "x"]);');
  expectStaticTypeError(one + 'const p: Promise.<uint8, string> = Promise.any([one(), 2]);');
  expectStaticTypeError(one + 'const p: Promise.<uint8, string> = Promise.any.<uint8>([one(), 2]);');
});

test('explicit arguments constrain the input and use ordinary library parameter binding', () => {
  expectStaticTypeError('const n: uint8 = 1; Promise.all.<uint8>(n);');
  expectStaticTypeError('Promise.all.<uint8, string>([3, "x"]);');
  expectStaticTypeError(one + 'Promise.all.<uint8, boolean>([one(), 2]);');
  expectStaticTypeError('Promise.race.<string, string, string>(["a"]);');
  expectStaticTypeError('Promise.allSettled.<uint8>([Promise.resolve("s")]);');
  expectStaticTypeError('const xs: [].<string> = ["a"]; Promise.all.<uint8>(xs);');
  expect(settledAfterJobs(`
    const a: any = Promise.all.<E: string, R: uint8>([2]);
    a.then(x => globalThis.settled = String(x[0] is uint8));
  `)).toBe('true');
});

test('a contextual tuple and settled records are checked before an untyped observer sees them', () => {
  expect(settledAfterJobs(one + `
    const p: Promise.<[uint8, string], string> = Promise.all([one(), "ok"]);
    const raw: any = p;
    raw.then(a => globalThis.settled = String(a[0] is uint8) + a[1]);
  `)).toBe('trueok');
  expect(settledAfterJobs(one + `
    const p: Promise.<[].<PromiseSettledResult.<uint8, string>>, undefined> =
      Promise.allSettled([one(), 2, Promise.reject("bad")]);
    const raw: any = p;
    raw.then(a => globalThis.settled = String(a[0].value is uint8) + String(a[1].value is uint8) + a[2].reason);
  `)).toBe('truetruebad');
  expect(evaluated(`
    const x: PromiseSettledResult.<uint8, string> = { status: "fulfilled", value: 2 };
    String(x.value is uint8);
  `)).toBe('true');
});

test.each([
  ['all', '[].<uint8>', 'x[0]'], ['allSettled', '[].<PromiseSettledResult.<uint8, string>>', 'x[0].value'],
  ['any', 'uint8', 'x'], ['race', 'uint8', 'x'],
])('%s checks the actual result after assimilation even through any', (method, type, value) => {
  for (const explicit of [true, false]) {
    const observe = (input: string) => settledAfterJobs(`
      const item: any = ${input};
      const p: ${explicit ? 'any' : `Promise.<${type}>`} = Promise.${method}${explicit ? '.<uint8>' : ''}([item]);
      const raw: any = p;
      raw.then(x => globalThis.settled = String(${value} is uint8) + String(${value}),
        e => globalThis.settled = "error " + String(e instanceof TypeError));
    `);
    expect(observe('4')).toBe('true4');
    expect(observe('"bad"')).toBe('error true');
  }
});

test('type arguments are resolved in the caller and a generic wrapper retains its binding', () => {
  expect(settledAfterJobs(`
    function load<T: type>(x: any): Promise.<[].<T>> { return Promise.all.<T>([x]); }
    const p: any = load.<uint8>(3);
    p.then(x => globalThis.settled = String(x[0] is uint8));
  `)).toBe('true');
});

test('only the winner of a race is converted, and a thrown then getter keeps its identity', () => {
  expect(settledAfterJobs(`
    const late: any = "bad";
    const p: any = Promise.race.<uint8>([4, late]);
    p.then(x => globalThis.settled = String(x is uint8));
  `)).toBe('true');
  expect(settledAfterJobs(`
    const marker = {};
    const item: any = { get then() { throw marker; } };
    const p: Promise.<[].<uint8>, string> = Promise.all([item]);
    const raw: any = p;
    raw.catch(e => globalThis.settled = String(e === marker));
  `)).toBe('true');
});

test('a thenable is observed once and settles only once', () => {
  expect(settledAfterJobs(`
    let reads = 0;
    const obj = { get then() { reads++; return f => { f(4); f("bad"); }; } };
    const p: Promise.<[].<uint8>> = Promise.all([obj, 1]);
    const raw: any = p;
    raw.then(a => globalThis.settled = reads + " " + String(a[0] is uint8));
  `)).toBe('1 true');
});

test('reentrant iteration keeps each result contract and abrupt iteration retains the thrown value', () => {
  expect(settledAfterJobs(`
    function* iter() {
      const inner: any = Promise.all.<string>(["a"]);
      inner.then(v => globalThis.first = v[0]);
      yield 2;
    }
    const p: any = Promise.all.<uint8>(iter());
    p.then(x => globalThis.settled = globalThis.first + String(x[0] is uint8));
  `)).toBe('atrue');
  expect(settledAfterJobs(`
    const marker = {};
    function* bad() { throw marker; }
    const p: any = Promise.all.<uint8, string>(bad());
    p.catch(e => globalThis.settled = String(e === marker));
  `)).toBe('true');
});

test('the method is selected by identity and a getter runs once with the original receiver', () => {
  expect(settledAfterJobs(`
    let hits = 0;
    const orig = Promise.all;
    Object.defineProperty(Promise, "all", { get() { hits++; return orig; } });
    const p: any = Promise.all.<uint8>([2]);
    p.then(x => globalThis.settled = String(hits) + String(x[0] is uint8));
  `)).toBe('1true');
  expect(evaluated('const p = Promise; p.all = () => 7; const n: number = Promise.all([1]); String(n);')).toBe('7');
  expect(ok('Promise.resolve = () => Promise.reject("x"); const p: Promise.<[].<uint8>> = Promise.all(["x"]);')).toBe(true);
  expect(ok('const xs: [].<string> = ["x"]; xs[Symbol.iterator] = function*() { yield 1; }; const p: Promise.<[].<uint8>> = Promise.all(xs);')).toBe(true);
  expect(evaluatedSequence(['Promise.all = () => 7;', 'const n: number = Promise.all([1]); String(n);'])).toBe('7');
});

test('a spread of type arguments is checked and applied in declaration order', () => {
  expectStaticTypeError('Promise.all.<...[uint8, string]>(["bad"]);');
  expect(settledAfterJobs(`
    const p: any = Promise.all.<...[uint8, string]>([2]);
    p.then(xs => globalThis.settled = String(xs[0] is uint8));
  `)).toBe('true');
});

test('a present reason in a settled record crosses the fulfillment boundary', () => {
  expect(settledAfterJobs(`
    const reason: any = "bad";
    const p: any = Promise.allSettled.<uint8, uint8>([Promise.reject(reason)]);
    p.then(() => globalThis.settled = "fulfilled", e => globalThis.settled = String(e instanceof TypeError));
  `)).toBe('true');
});

test('a module sees an imported fulfillment type before evaluation and after await', async () => {
  const dep = `export ${one}`;
  const main = (item: string) => `
    import { one } from "dep";
    const p: Promise.<[].<uint8>, string> = Promise.all([one(), ${item}]);
    const raw: any = p;
    const xs = await raw;
    if (!(xs[0] is uint8) || !(xs[1] is uint8)) throw Error();
  `;
  expect(await observeModuleGraph({ dep, main: main('2') })).toMatchObject({ status: 'fulfilled' });
  expect(await observeModuleGraph({ dep, main: main('"bad"') })).toMatchObject({
    status: 'rejected', errorClass: 'StaticTypeError', bodyEntries: [],
  });
});

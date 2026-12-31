import { describe, expect, test } from 'vitest';
import {
  evaluated, expectEarlyError, expectStaticTypeError, expectThrownKind, settledAfterJobs,
} from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/** #sec-typed-resource-management, on the disposal of the base language. */
const log = 'const log = []; const res = (n) => ({ [Symbol.dispose]() { log.push(n); } }); const later = (n) => ({ async [Symbol.asyncDispose]() { log.push(n); } }); ';
const main = async (source: string) => (await observeModuleGraph({ main: source }, 'main'));

describe('a resource is released where its scope ends', () => {
  test.each([
    ['a block', "{ using a = res('a'), b = res('b'); log.push('body'); }", 'body,b,a'],
    ['a function', "(() => { using a = res('a'); log.push('body'); })();", 'body,a'],
    ['a `for` statement', "for (using x = res('a'), y = null; log.length < 2; ) log.push('step');", 'step,step,a'],
    ['a step of a `for`-`of`', "for (using x of [res('a'), res('b')]) log.push('step');", 'step,a,step,b'],
    ['a step that is left', "for (using x of [res('a'), res('b')]) { log.push('step'); break; }", 'step,a'],
    ['a static block', "class C { static { using a = res('a'); log.push('body'); } }", 'body,a'],
    ['a stack', "{ using s = new DisposableStack(); s.use(res('a')); s.defer(() => log.push('b')); s.adopt('c', (v) => log.push(v)); }", 'c,b,a'],
    ['a stack that moved', "{ using s = new DisposableStack(); s.use(res('a')); s.move(); log.push('body'); }", 'body'],
    ['an iterator', "{ using i = [1, 2].values().map((x) => x); i.next(); } log.push('end');", 'end'],
  ])('%s', (_name, source, expected) => {
    expect(evaluated(`${log}${source} log.join();`)).toBe(expected);
  });

  test.each([
    ['a block', "{ await using a = later('a'), b = res('b'); log.push('body'); }", 'body,b,a'],
    ['a step of a `for`-`of`', "for (await using x of [later('a'), later('b')]) log.push('step');", 'step,a,step,b'],
    ['a step of a `for await`', "for await (await using x of [later('a'), later('b')]) log.push('step');", 'step,a,step,b'],
    ['a resource without `await` in a `for await`', "for await (using x of [res('a'), res('b')]) log.push('step');", 'step,a,step,b'],
    ['a stack', "{ await using s = new AsyncDisposableStack(); s.use(later('a')); s.defer(async () => log.push('b')); }", 'b,a'],
  ])('awaited: %s', (_name, source, expected) => {
    expect(settledAfterJobs(`${log}(async () => { ${source} })().then(() => { globalThis.settled = log.join(); }, (e) => { globalThis.settled = e; });`)).toBe(expected);
  });

  test('what throws', () => {
    expect(evaluated(`${log}try { using a = res('a'), b = (() => { throw 1; })(); } catch { } log.join();`)).toBe('a');
    expect(evaluated(`const bad = (n) => ({ [Symbol.dispose]() { throw n; } }); let r; try { using a = bad(1), b = bad(2); throw 3; } catch (e) { r = [e.name, e.error, e.suppressed.error, e.suppressed.suppressed].join(); } r;`)).toBe('SuppressedError,1,2,3');
    expectThrownKind('{ using a = {}; }', 'TypeError');
    expectThrownKind('{ using a = 5; }', 'TypeError');
  });
});

describe('at the top level of a module', () => {
  const release = '({ [Symbol.dispose]() { globalThis.released = true; } })';
  test('with a body that ends, and with one that throws', async () => {
    expect((await main(`using a = ${release}; export const x = 1;`)).status).toBe('fulfilled');
    expect((await main(`using a = ${release}; throw new Error('stop');`)).status).toBe('rejected');
    // The importer runs after the module that it imports has released what it took.
    expect((await observeModuleGraph({ lib: `using a = ${release};`, main: "import 'lib'; if (!globalThis.released) throw 1;" }, 'main')).status).toBe('fulfilled');
    expect((await observeModuleGraph({ lib: `await using a = ${release}; await null;`, main: "import 'lib'; if (!globalThis.released) throw 1;" }, 'main')).status).toBe('fulfilled');
  });
  test('with a type', async () => {
    expect((await main('class Handle { [Symbol.dispose](): void { } } using h: Handle = new Handle(); const same: Handle = h;')).status).toBe('fulfilled');
    expect((await main('class Handle { } using h = new Handle();')).errorClass).toBe('TypeError');
    expect((await main('class Handle { x: uint8 = 1; } using h = new Handle();')).errorClass).toBe('StaticTypeError');
    expect((await main('class Handle { x: uint8 = 1; } await using h = new Handle();')).errorClass).toBe('StaticTypeError');
    expect((await main('class Handle { [Symbol.dispose](): void { } } using h: Handle = new Handle(); h = new Handle();')).errorClass).toBe('StaticTypeError');
  });
});

describe('where `await using` can take a resource', () => {
  const typed = (members: string) => `async function f(x: ${members}): Promise.<void> { await using y = x; }`;
  test.each([
    ['an async method', '{ [Symbol.asyncDispose](): Promise.<void> }'],
    ['the synchronous fallback', '{ [Symbol.dispose](): void }'],
    ['a null async member', '{ [Symbol.asyncDispose]: null, [Symbol.dispose](): void }'],
    ['an async member that may be missing', '{ [Symbol.asyncDispose]?: () => void, [Symbol.dispose]: uint8 }'],
    ['an optional parameter', '{ [Symbol.asyncDispose](force?: boolean): void }'],
    ['a nullish value', 'string | null'],
    ['an open object', '{ x: uint8 }'],
    ['any', 'any'],
  ])('%s', (_name, members) => {
    expect(evaluated(`${typed(members)} 'ok';`)).toBe('ok');
  });
  test.each([
    ['a primitive', 'uint8', 'is a primitive, which has no Symbol.asyncDispose or Symbol.dispose method'],
    ['only primitives', 'string | uint8', ''],
    ['an async member that is no function', '{ [Symbol.asyncDispose]: uint8, [Symbol.dispose](): void }', 'cannot be called without arguments'],
    ['a null async member beside no function', '{ [Symbol.asyncDispose]: null, [Symbol.dispose]: uint8 }', 'cannot be called without arguments'],
    ['a required parameter', '{ [Symbol.asyncDispose](force: boolean): void }', 'cannot be called without arguments'],
  ])('not %s', (_name, members) => {
    expectStaticTypeError(typed(members));
  });
  test('a class without either method', () => {
    const handle = 'class Handle { x: uint8 = 1; } class Closed { y: uint8 = 1; async [Symbol.asyncDispose](): Promise.<void> { } } ';
    expectStaticTypeError(`${handle}async function f(h: Handle): Promise.<void> { await using y = h; }`);
    expect(evaluated(`${handle}async function f(h: Closed): Promise.<void> { await using y = h; } 'ok';`)).toBe('ok');
    // `using` does not read the method of `await using`.
    expectStaticTypeError(`${handle}function f(h: Closed): void { using y = h; }`);
  });
});

test('the head of a loop takes its elements as resources', () => {
  const handle = 'class Handle { x: uint8 = 1; } class Closed { [Symbol.dispose](): void { } } ';
  expectStaticTypeError(`${handle}function f(xs: [].<Handle>): void { for (using x of xs) { } }`);
  expectStaticTypeError(`${handle}function f(xs: any): void { for (using x: Handle of xs) { } }`);
  expectStaticTypeError(`${handle}async function f(xs: [].<Handle>): Promise.<void> { for (await using x of xs) { } }`);
  expectStaticTypeError(`${handle}function f(h: Handle): void { for (using x = h; ;) { } }`);
  expect(evaluated(`${handle}function f(xs: [].<Closed>): void { for (using x of xs) { const c: Closed = x; } } f([new Closed()]); 'ok';`)).toBe('ok');
  expectStaticTypeError(`${handle}function f(xs: [].<Closed>): void { for (using x of xs) x = new Closed(); }`);
  expectThrownKind(`${handle}function f(xs: any): void { for (using x: Closed of xs) { } } f([1]);`, 'TypeError');
});

test('disposal can run any code, so what was known of a variable ends there', () => {
  const setup = "let s: string | null = 'a'; const r = { [Symbol.dispose]() { s = null; } }; ";
  for (const body of ['{ using x = r; }', 'for (using x of [r]) { }', 'for (using x = r, i = null; ;) { break; }']) {
    expect(evaluated(`{ ${setup}function f(): string { if (s === null) return 'before'; ${body} return s === null ? 'after' : 'still'; } var out = f(); } out;`)).toBe('after');
    expectThrownKind(`${setup}function f(): string { if (s === null) return 'before'; ${body} return s; } f();`, 'TypeError');
  }
});

test('the forms that are no resource declarations', () => {
  expectEarlyError('using x = null;', 'SyntaxError');
  expectEarlyError('switch (1) { case 1: using x = null; }', 'SyntaxError');
  expectEarlyError('{ using x; }', 'SyntaxError');
  expectEarlyError('{ using x: object | null; }', 'SyntaxError');
  expectEarlyError('{ using x = null, [y] = []; }', 'SyntaxError');
  expectEarlyError('{ using ref x = null; }', 'SyntaxError');
  expectEarlyError('for (using x in {}) { }', 'SyntaxError');
  expectEarlyError('for (using x := null of []) { }', 'SyntaxError');
  expectEarlyError('function f() { await using x = null; }', 'SyntaxError');
  expectEarlyError('async (x = do { await using y = null; 5; }) => 1;', 'SyntaxError');
  expect(evaluated('{ using x := null; } let using = 5; for (using of [6]) { } String(using);')).toBe('6');
});

test('the classes of the base language are types', () => {
  expect(evaluated("const s: DisposableStack = new DisposableStack(); let r = ''; s.defer(() => { r = 'ran'; }); s.dispose(); r + s.disposed;")).toBe('rantrue');
  expect(evaluated("const e: Error = new SuppressedError(1, 2, 'm'); const f: any = e; e.message + f.error + f.suppressed;")).toBe('m12');
  expectStaticTypeError('const s := new AsyncDisposableStack(); const t: string = s;');
  expectStaticTypeError('const e: DisposableStack = new SuppressedError(1, 2);');
});

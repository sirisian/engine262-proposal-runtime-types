import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';
import { evaluated } from '../harness.mts';

const body = `
  let log = "";
  function Body(n) { log += "b"; return { n: n }; }
`;
const predicate = '{ new(n: number): object where n > limit }';
const alias = `type K = ${predicate};`;
const factory = `function make(limit) { ${alias} return (k: K, n) => new k(n); }`;
const inline = `function make(limit) { return (k: ${predicate}, n) => new k(n); }`;
const both = 'const a = make(1), b = make(3);';
const calls = `
  try { a(Body, 2); log += "+"; } catch (e) { log += e.name; }
  try { b(Body, 2); log += "+"; } catch (e) { log += e.name; }
  log;
`;

test('an empty returned function binds before it has ever been called', () => {
  expect(evaluated(`${body}
    function make(limit) {
      log += "f";
      ${alias}
      return function use(k: K) { log += "u"; };
    }
    try { const g = make(1); log += "r"; } catch (e) { log += e.name; }
    log + ".";
  `)).toBe('fr.');
});

test('bare return, immediate call, immutable initialization and later invocation have distinct boundaries', () => {
  expect(evaluated(`${body}
    function make(limit) {
      log += "f";
      ${alias}
      return function use(k: K) { log += "u"; };
    }
    make(1); log += ".";
    make(1)(Body); log += ".";
    const g = make(1); log += "r"; g(Body);
    log;
  `)).toBe('f.fu.fru');
});

for (const [label, source] of Object.entries({
  alias: factory,
  declaration: `function make(limit) { ${alias} function use(k: K, n) { return new k(n); } return use; }`,
  expression: `function make(limit) { ${alias} type S = K; return function use(k: S, n) { return new k(n); }; }`,
  block: `function make(limit) { { ${alias} return (k: K, n) => new k(n); } }`,
  inline,
  concise: `const make = limit => (k: ${predicate}, n) => new k(n);`,
  immutable: `function make(limit) { const use = (k: ${predicate}, n) => new k(n); const saved = use; return saved; }`,
  inherited: `function make(limit) { interface Base ${predicate} interface K extends Base {} return (k: K, n) => new k(n); }`,
  operation: `function make(limit) { type K = { (): number; new(n: number): object where n > limit }; return (k: K, n) => new k(n); }`,
  overloaded: `function make(limit) {
    type K = { new(s: string): object where s.length > limit; new(n: number): object where n > limit };
    return (k: K, n) => new k(n);
  }`,
  families: `function make(limit) {
    interface L ${predicate}
    interface R { new(n: number): object where n < 0 }
    interface K extends L, R {}
    return (k: K, n) => new k(n);
  }`,
  dispatcher: `function make(limit) {
    ${alias}
    function use(k: K, n: number): object { return new k(n); }
    function use(k: K, n: string): object { return {}; }
    return use;
  }`,
  forwarded: `function produce(limit) { ${alias} return (k: K, n) => new k(n); }
    function make(n) { const limit = 99; ${alias} return produce(n); }`,
  erased: `function make(limit): any { ${alias} return (k: K, n) => new k(n); }`,
})) {
  test(`${label} preserves each factory's construct predicate in either order`, () => {
    expect(evaluated(`${body} ${source} ${both} ${calls}`)).toBe('b+TypeError');
    expect(evaluated(`${body} ${source} const a = make(3), b = make(1); ${calls}`)).toBe('TypeErrorb+');
  });
}

test('only the selected declaration supplies the predicate, including a replacing finalizer', () => {
  expect(evaluated(`${body}
    function make(limit) {
      return limit < 2 ? (k: ${predicate}, n) => new k(n)
        : (k: { new(n: number): object where n < limit }, n) => new k(n);
    }
    ${both} ${calls}
  `)).toBe('b+b+');
  expect(evaluated(`${body}
    function make(limit) {
      try { return (k: { new(n: number): object where n < limit }, n) => new k(n); }
      finally { log += "f"; return (k: ${predicate}, n) => new k(n); }
    }
    ${both} ${calls}
  `)).toBe('ffb+TypeError');
});

test('a returned closure retains a live binding and reads the getter only on entry', () => {
  expect(evaluated(`${body}
    let raise;
    function make(limit) {
      const box = { get n() { log += "p"; return limit; } };
      raise = () => { limit = 3; };
      type K = { new(n: number): object where n > box.n };
      return (k: K, n) => new k(n);
    }
    const run = make(1); log += "r";
    run(Body, 2); raise();
    try { run(Body, 2); } catch (e) { log += e.name; }
    log;
  `)).toBe('rpbpTypeError');
});

test('a private predicate retains the class environment of its declaration', () => {
  expect(evaluated(`${body}
    class Box {
      #limit;
      constructor(n) { this.#limit = n; }
      make() {
        const obj = this;
        type K = { new(n: number): object where n > obj.#limit };
        return (k: K, n) => new k(n);
      }
    }
    const a = new Box(1).make(), b = new Box(3).make();
    ${calls}
  `)).toBe('b+TypeError');
});

test('the entry exception escapes unchanged before construction', () => {
  expect(evaluated(`${body}
    const mark = {};
    function make(limit) {
      function test(n) { log += "p"; if (n < limit) throw mark; return true; }
      type K = { new(n: number): object where test(n) };
      return (k: K, n) => new k(n);
    }
    const a = make(3); log += "r";
    try { a(Body, 2); } catch (e) { log += String(e === mark); }
    log;
  `)).toBe('rptrue');
});

test('Reflect.construct checks the selected result predicate after one body execution', () => {
  expect(evaluated(`${body}
    function make(limit) {
      type K = { new(n: number): object where return.n > limit };
      return (k: K, n) => Reflect.construct(k, [n]);
    }
    ${both} ${calls}
  `)).toBe('b+bTypeError');
});

test('an abrupt result getter escapes once after the constructor', () => {
  expect(evaluated(`
    let log = ""; const mark = {};
    function make(limit) {
      type K = { new(n: number): object where return.n > limit };
      return (k: K, n) => new k(n);
    }
    function Body(n) { log += "b"; return { get n() { log += "g"; throw mark; } }; }
    const a = make(1); log += "r";
    try { a(Body, 2); } catch (e) { log += String(e === mark); }
    log;
  `)).toBe('rbgtrue');
});

test('a removed element stays stale when the postcondition reads its reference', () => {
  expect(evaluated(`
    let xs: [].<uint8> = [1, 2]; xs.reserve(10);
    let log = "";
    class Cut {
      ok: boolean;
      constructor(ref n: uint8) { log += "c"; xs.pop(); xs.push(9); this.ok = true; }
    }
    function make(limit) {
      type K = { new(ref n: uint8): object where return.ok && n > limit };
      return function use(k: K, ref location: uint8) { return new k(ref location); };
    }
    const g = make(0); log += "r";
    try { g(Cut, ref xs[1]); } catch (e) { log += e.name; }
    log + xs[1];
  `)).toBe('rcTypeError9');
});

test('reflection keeps the two contract identities and round trips the first', () => {
  expect(evaluated(`${body} ${factory} ${both}
    const X = Reflect.typeOf(a), Y = Reflect.typeOf(b);
    [X === Y, Reflect.makeType(Reflect.getReflection(X)) === X,
      Reflect.isAssignable(X, Y), Reflect.isAssignable(Y, X), log].join(",");
  `)).toBe('false,true,false,false,');
});

test('generic members keep their own binders until construction', () => {
  expect(evaluated(`
    let log = "";
    class Box<T: type> { constructor(n: T) { log += "b"; } }
    function make(limit) {
      type K = { new<T: type>(n: T): object where n > limit };
      return (k: K, n) => new k.<number>(n);
    }
    ${both} ${calls.replaceAll('Body', 'Box')}
  `)).toBe('b+TypeError');
});

test('the value argument occurs only in the predicate of an applied alias', () => {
  expect(evaluated(`${body}
    type K<X: uint8> = { new(n: uint8): object where n > X };
    function make<N: uint8>() { return (k: K.<N>, n) => new k(n); }
    const a = make.<1>(), b = make.<3>();
    ${calls}
  `)).toBe('b+TypeError');
});

test('two applications of one predicate stay separate in the same parameter list', () => {
  expect(evaluated(`${body}
    type K<N: uint8> = { new(n: uint8): object where n > N };
    function make() { return (k: K.<1>, l: K.<3>, n) => { new k(n); return new l(n); }; }
    const g = make(); log += "r";
    try { g(Body, Body, 2); } catch (e) { log += e.name; }
    log;
  `)).toBe('rbTypeError');
});

for (const [arg, outcome] of [[1, 'TypeError'], [3, 'r!']]) {
  test(`a replacement producing K.<${arg}> must satisfy the stored K.<3> commitment`, () => {
    expect(evaluated(`${body}
      type K<N: uint8> = { new(n: uint8): object where n > N };
      function other() { return (k: K.<${arg}>, n): object => { log += "!"; return {}; }; }
      const fake: any = other;
      const holder = { pick() { return (k: K.<3>, n): object => new k(n); } };
      function pick() { return holder.pick(); }
      holder.pick = fake;
      try { const g = pick(); log += "r"; g(Body, 2); } catch (e) { log += e.name; }
      log;
    `)).toBe(outcome);
  });
}

test('another activation of the same declaration cannot supply creation evidence', () => {
  expect(evaluated(`${body}
    let first;
    function make(limit) {
      function local(k: ${predicate}, n): object { return new k(n); }
      if (first) local = first; else first = local;
      return local;
    }
    try { const g = make(1); log += "r"; const h = make(3); log += "s"; h(Body, 2); }
    catch (e) { log += e.name; }
    log;
  `)).toBe('rTypeError');
});

test('a different function written to the local binding cannot supply its signature', () => {
  expect(evaluated(`${body}
    function make(limit) {
      ${alias}
      function local(k: K, n): object { return new k(n); }
      const fake: any = function(x: string, n) { log += "!"; return {}; };
      local = fake; log += "w"; return local;
    }
    try { const g = make(1); log += "r"; g(Body, 2); } catch (e) { log += e.name; }
    log;
  `)).toBe('wTypeError');
});

test('a retained property contract survives replacement of the data value', () => {
  expect(evaluated(`${body} ${factory} ${both}
    const box = { run: a };
    try { box.run = b; log += "w"; const g = box.run; log += "r"; g(Body, 2); }
    catch (e) { log += e.name; }
    log;
  `)).toBe('wTypeError');
});

test('nested callable and data slots keep the exact construct description', () => {
  expect(evaluated(`${body}
    function make(limit) { return (v: { k: ${predicate} }, n) => new v.k(n); }
    ${both} ${calls.replaceAll('(Body,', '({ k: Body },')}
  `)).toBe('b+TypeError');
  expect(evaluated(`
    function make(limit) { return (k: { (f: ${predicate}): number; tag: number }) => k.tag; }
    ${both} "created";
  `)).toBe('created');
});

test('an immutable loop binding forwards the dependency of each actual iterator value', () => {
  expect(evaluated(`${body} ${inline} ${both}
    for (const f of [a, b]) {
      function forward() { return f; }
      const g = forward();
      try { g(Body, 2); log += "+"; } catch (e) { log += e.name; }
    }
    log;
  `)).toBe('b+TypeError');
});

test('a replacement iterator supplies its own contribution and reads value once', () => {
  expect(evaluated(`${body} ${inline} ${both}
    const saved = Array.prototype[Symbol.iterator];
    Array.prototype[Symbol.iterator] = function() {
      Array.prototype[Symbol.iterator] = saved;
      return {
        next() { log += "n"; return { done: false, get value() { log += "v"; return b; } }; },
        return() { log += "c"; return {}; }
      };
    };
    try { for (const f of [a, b]) { log += "r"; f(Body, 2); break; } }
    catch (e) { log += e.name; }
    log;
  `)).toBe('nvrcTypeError');
});

test('a re-exported factory resolves its captured dependency in the producer module', async () => {
  expect(await observeModuleGraph({
    origin: `export function make(limit) { ${alias} return (k: K, n) => new k(n); }`,
    relay: 'export { make } from "origin";',
    main: `
      import { make } from "relay";
      const limit = 99;
      ${body} ${both}
      a(Body, 2);
      try { b(Body, 2); } catch (e) { log += e.name; }
      if (log !== "bTypeError") throw Error(log);
    `,
  })).toMatchObject({ status: 'fulfilled' });
});

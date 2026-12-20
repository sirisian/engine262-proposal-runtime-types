import { expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, evaluatedSequence, expectStaticTypeError, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-dependent-result-instantiation, #sec-effectivesignaturereturn.
// r/s mark successful factory admissions, b the constructor, + a completed call.
// A failed second return must be distinguishable from a failed first invocation.
const prefix = `
  let log = "", old;
  function Body(n) { log += "b"; return { n: n }; }
`;
const predicate = '{ new(n: number): object where n > limit }';
const local = `function local(k: ${predicate}, n) { return new k(n); }`;
const replace = 'if (old) local = old; else old = local;';
const returnLocal = `${replace} return local;`;
const calls = `
  try {
    const f = make(1); log += "r";
    const g = make(3); log += "s";
    f(Body, 2); log += "+";
    g(Body, 2); log += "+";
  } catch (e) { log += e.name; }
  log;
`;

function run(flow: string, declaration = local, use = calls) {
  return evaluated(`${prefix} function make(limit) { ${declaration} ${flow} } ${use}`);
}

for (const [name, declaration] of Object.entries({
  inferred: local,
  written: `function local(k: ${predicate}, n): object { return new k(n); }`,
  explicitAny: `function local(k: ${predicate}, n): any { return new k(n); }`,
  narrow: `function local(k: ${predicate}, n): n is number { return true; }`,
  named: `type K = ${predicate}; function local(k: K, n) { return new k(n); }`,
  post: 'function local(k: { new(n: number): object where return.n > limit }, n) { return new k(n); }',
  defaulted: `function local(k: ${predicate}, n: number = 2) { return new k(n); }`,
  capturedClass: `class C { p: number = 1; } function local(k: ${predicate}, n) { new k(n); return new C(); }`,
  arrayResult: `function local(k: ${predicate}, n) { new k(n); return [n, 1]; }`,
})) {
  test(`admit the original and reject a substituted declaration before calling either (${name})`, () => {
    expect(run(returnLocal, declaration)).toBe('rTypeError');
  });
}

test('equal captured arguments do not identify an activation', () => {
  expect(run(returnLocal, local, calls.replace('make(3)', 'make(1)'))).toBe('rTypeError');
});

test('own type parameters stay generic', () => {
  expect(run(returnLocal, 'function local<T: type>(k: { new(n: T): object where n > limit }, n: T) { return new k(n); }',
    calls.replaceAll('(Body,', '.<number>(Body,'))).toBe('rTypeError');
});

for (const [flow, result] of [['local = local; return local;', 'rsb+TypeError'], [returnLocal, 'rTypeError']]) {
  test(`applied predicate arguments stay with the selected function (${flow})`, () => {
    expect(evaluated(`${prefix}
      type K<V: uint8> = { new(n: uint8): object where n > V };
      function make<V: uint8>() {
        function local(k: K.<V>, n: uint8) { return new k(n); }
        ${flow}
      }
      ${calls.replace('make(1)', 'make.<1>()').replace('make(3)', 'make.<3>()')}
    `)).toBe(result);
  });
}

for (const [flow, result] of [
  ['if (limit < 0) local = old; return local;', 'rsb+TypeError'],
  ['function write(v) { local = v; } return local;', 'rsb+TypeError'],
  ['local = local; return local;', 'rsb+TypeError'],
  [`const copy = local; ${replace} return copy;`, 'rsb+TypeError'],
  [`const copy = local; ${replace} local = copy; return local;`, 'rsb+TypeError'],
  [`${replace} const copy = local; return copy;`, 'rTypeError'],
  [`${replace} { let limit = 99; return local; }`, 'rTypeError'],
  ['function write() { local = old; } if (old) write(); else old = local; return local;', 'rTypeError'],
  [`${replace} return (log += "e", local);`, 'ereTypeError'],
  [`${replace} return true && local;`, 'rTypeError'],
  [`${replace} return limit < 2 ? local : (k: ${predicate}, n) => new k(n);`, 'rsb+TypeError'],
  [`${replace} return limit > 2 ? local : (k: ${predicate}, n) => new k(n);`, 'rTypeError'],
  [`${replace} return { local }.local;`, 'rTypeError'],
  [`${replace} return [local][0];`, 'rTypeError'],
  [`${replace} const bag = { xs: [{ local }] }; return bag.xs[0].local;`, 'rTypeError'],
  [`${replace} return { x: local, x: (k: ${predicate}, n) => new k(n) }.x;`, 'rsb+TypeError'],
  [`const box = { local }; ${replace} return box.local;`, 'rsb+TypeError'],
  [`${replace} const x = { get v() { log += "g"; return local; } }; return x.v;`, 'grgTypeError'],
  [`${replace} try { return local; } finally { log += "f"; }`, 'frfTypeError'],
  [`try { return local; } finally { ${replace} }`, 'rsb+TypeError'],
  [`${replace} try { return local; } finally { return (k: ${predicate}, n) => new k(n); }`, 'rsb+TypeError'],
  [`${replace} try { return (k: ${predicate}, n) => new k(n); } finally { return local; }`, 'rTypeError'],
  [`const copy = local; ${replace} try { return local; } finally { return copy; }`, 'rsb+TypeError'],
  [`const a = local; const b = a; const c = b; ${replace} try { return local; } finally { return c; }`, 'rsb+TypeError'],
  [`const a = local; const b = a; ${replace} if (limit > 1) return local; return b;`, 'rTypeError'],
  [`const a = local; ${replace} function get() { return a; } try { return local; } finally { return get(); }`, 'rsb+TypeError'],
  [`const a = local; ${replace} try { return a; } finally { return local; }`, 'rTypeError'],
  ['let ref x = local; if (old) x = old; else old = x; return local;', 'rTypeError'],
  ['const copy = local; let ref x = local; if (old) x = old; else old = x; return copy;', 'rsb+TypeError'],
  [`${replace} try { return local; } finally { log += "t"; throw new RangeError(); }`, 'tRangeError'],
  [`${replace} const erased: any = local; return erased;`, 'rsb+b+'],
]) {
  test(`the contributing read controls admission for ${flow}`, () => {
    expect(run(flow)).toBe(result);
  });
}

for (const [expression, access] of [['[local]', '[0]'], ['{ fn: local }', '.fn']]) {
  test(`a returned ${expression} keeps the creation of its data member`, () => {
    expect(run(`${replace} return ${expression};`, local, calls.replaceAll('(Body,', `${access}(Body,`))).toBe('rTypeError');
  });
}

test('the returned value keeps its identity and full reflected contract', () => {
  expect(evaluated(`${prefix}
    let original, description;
    function make(limit) {
      ${local}
      original = local;
      description = Reflect.typeOf(local);
      ${returnLocal}
    }
    const f = make(1);
    log += [f === original, Reflect.typeOf(f) === description].join(",");
    f(Body, 2);
    log;
  `)).toBe('true,trueb');
});

test('a wrong replacement receives no evidence from the displaced function', () => {
  expect(run(`const fake: any = (x: string, n) => { log += "!"; return {}; };
    local = fake; log += "w"; return local;`)).toBe('wTypeError');
});

test('a written incompatible result is still diagnosed', () => {
  expectStaticTypeError(`${prefix} function make(limit) {
    function local(k: ${predicate}, n): string { return new k(n); }
    ${returnLocal}
  } ${calls}`);
});

for (const flow of [returnLocal, `const copy = local; ${replace} return copy;`, `${replace} return [local][0];`]) {
  test(`a removed reference fails at the postcondition even after ${flow}`, () => {
    expect(run(flow, `function local(k: { new(ref n: uint8): object where return.ok && n > limit }, ref location: uint8) {
      return new k(ref location);
    }`, `
      let xs: [].<uint8> = [1, 2]; xs.reserve(10);
      class Cut {
        ok: boolean;
        constructor(ref n: uint8) { log += "c"; xs.pop(); xs.push(9); this.ok = true; }
      }
      try { const g = make(0); log += "r"; g(Cut, ref xs[1]); log += "+"; }
      catch (e) { log += e.name; }
      log + xs[1];
    `)).toBe('rcTypeError9');
  });
}

test('ordinary replacement is unchanged with runtime types disabled', () => {
  expect(evaluatedFlagOff(`${prefix} function make(limit) {
    function local(k, n) { return new k(n); }
    ${returnLocal}
  } ${calls}`)).toBe('rsb+b+');
});

for (const [flow, expected] of [
  [returnLocal, 'rTypeError'],
  [`const saved = local; const again = saved; ${replace} try { return local; } finally { return again; }`, 'rsb+TypeError'],
  [`${replace} return { local }.local;`, 'rTypeError'],
  ['let ref x = local; if (old) x = old; else old = x; return local;', 'rTypeError'],
]) {
  test(`an imported factory retains the contributing activation for ${flow}`, async () => {
    expect(await observeModuleGraph({
      dep: `let old; export function make(limit) { ${local} ${flow} }`,
      main: `import { make } from "dep";
        let log = "";
        function Body(n) { log += "b"; return { n: n }; }
        ${calls}
        if (log !== "${expected}") throw new Error(log);`,
    })).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'main'] });
  });
}

// #sec-elision-stability. Creating an iterator and evaluating a global read
// in the body can be separated by an arbitrary number of Script evaluations.
const globalFunction = 'function f(): uint8 { return 1; }';
const overwrite = 'globalThis.f = () => "wrong";';
const generator = 'function* g(a: uint32) { yield f(); }';
const iterator = 'const it = g(1); "ready";';
const next = 'String(it.next().value);';

for (const [source, result] of [
  [generator, 'any'],
  ['function* g(a: uint32) { const saved = f; yield saved(); }', 'any'],
  ['const saved = f; function* g(a: uint32) { yield saved(); }', 'uint.<8>'],
]) {
  test(`the inferred yield follows when f is read in ${source}`, () => {
    const observation = observeScript(`${globalFunction} ${source} const bad: number = g(1);`);
    expect(observation).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_RETURN_CONTRACT' } });
    expect(observation.diagnostic?.arguments[0]).toBe(`"Generator.<${result}, undefined, void>"`);
  });
}

test('replacement before the first next is visible in the same Script and across Scripts', () => {
  const setup = `${globalFunction} ${generator} ${iterator}`;
  expect(evaluated(`${setup} ${overwrite} ${next}`)).toBe('wrong');
  expect(evaluatedSequence([setup, overwrite + next])).toBe('wrong');
});

test('a copy inside the generator is made on resumption', () => {
  expect(evaluatedSequence([`${globalFunction} function* g(a: uint32) { const saved = f; yield saved(); } ${iterator}`,
    overwrite + next])).toBe('wrong');
});

for (const [read, expected] of [['f()', 'wrong'], ['saved()', '1']]) {
  test(`replacement between resumptions of ${read}`, () => {
    expect(evaluatedSequence([
      `${globalFunction} const saved = f; function* g(a: uint32) { yield ${read}; yield ${read}; } ${iterator}`,
      'const first = it.next().value; "paused";',
      `${overwrite} String(first) + "," + it.next().value;`,
    ])).toBe(`1,${expected}`);
  });
}

test('a written yield contract is enforced on resumption', () => {
  expect(evaluatedSequence([
    `${globalFunction} function* g(a: uint32): uint8 { yield f(); } ${iterator}`,
    `${overwrite} let outcome = "before"; try { it.next(); outcome += "+"; } catch (e) { outcome += e.name; } outcome;`,
  ])).toBe('beforeTypeError');
});

import { expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const body = `
  let log = "";
  function Body(n) { log += "b"; return { n: n }; }
`;
const make = `function make(limit) {
  return (k: { new(n: number): object where n > limit }, n) => new k(n);
}`;
const factory = `function make(limit) {
  type K = { new(n: number): object where n > limit };
  return (k: K, n) => new k(n);
}`;
const sources = 'const a = make(1), b = make(3), c = make(5);';
const each = `
  for (const f of items) {
    try { f(Body, 2); log += "+"; } catch (e) { log += e.name; }
  }
`;
const plain = 'const items = [a, b]; log += "i";';
const typed = 'function list() { return [a, b]; } const items = list(); log += "i";';
const read = 'const f = items[0]; log += "r"; f(Body, 2);';

function run(code: string, declaration = make): string {
  return evaluated(`${body} ${declaration}
    try { ${sources} ${code} } catch (e) { log += e.name; }
    log;
  `);
}

for (const [label, expression, expected] of [
  ['empty', '[]', 'i'],
  ['single', '[a]', 'ib+'],
  ['repeated', '[a, a]', 'ib+b+'],
  ['equal captures', '[a, make(1)]', 'ib+b+'],
  ['two calls', '[make(1), make(3)]', 'ib+TypeError'],
  ['opposite limits', '[a, b]', 'ib+TypeError'],
  ['reverse order', '[b, a]', 'iTypeErrorb+'],
  ['three sources', '[a, b, c, a]', 'ib+TypeErrorTypeErrorb+'],
  ['elision', '[a, , b]', 'ib+TypeErrorTypeError'],
  ['unrelated arm', '[null, a, b]', 'iTypeErrorb+TypeError'],
  ['iterated values', '[...[a, b]]', 'ib+TypeError'],
  ['conditional source', '[a, true ? b : c]', 'ib+TypeError'],
]) {
  test(`admit independent array contributions before the first step (${label})`, () => {
    expect(run(`const items = ${expression}; log += "i"; ${each}`)).toBe(expected);
  });
}

test('the predicate of a local named alias retains its own activation', () => {
  expect(run(`const items = [a]; log += "i"; ${each}`, factory)).toBe('ib+');
});

test('result clauses still run after exactly one body per invocation', () => {
  expect(run(plain + each, make.replace('n > limit', 'return.n > limit'))).toBe('ib+bTypeError');
});

test('reading two slots preserves each function identity and its declared type', () => {
  expect(run(`${plain}
    const f = items[0], g = items[1];
    log += [a === f, b === g, Reflect.typeOf(f) === Reflect.typeOf(a),
      Reflect.typeOf(f) === Reflect.typeOf(g)].join(",");
  `)).toBe('itrue,true,true,false');
});

test('a fresh list of objects and a named object containing the list forward their contributions', () => {
  expect(run(`
    const rows = [{ run: a }, { run: b }];
    const box = { rows };
    const f = box.rows[0].run, g = box.rows[1].run;
    log += "r"; f(Body, 2); g(Body, 2);
  `)).toBe('rbTypeError');
});

test('instances of one local class share an array without admitting another class', () => {
  expect(evaluated(`
    let log = "";
    {
      function make(n) { class C { p: number = n; } return new C(); }
      class D { p: number = 7; }
      ${sources}
      ${plain}
      items[0] = b;
      const first = items[0]; log += first.p;
      items[0] = c; log += "w";
      const second = items[0]; log += second.p;
      const wrong: any = new D(); items[0] = wrong; log += "w";
      try { const other = items[0]; log += other.p; } catch (e) { log += e.name; }
    }
    log;
  `)).toBe('i3w5wTypeError');
});

for (const [kind, init] of [['plain', plain], ['acquired', typed]]) {
  test(`${kind} array changes order without per-index contracts`, () => {
    expect(run(`${init} items.reverse(); ${each}`)).toBe('iTypeErrorb+');
  });
  test(`${kind} array permits a later store of a contributing contract`, () => {
    expect(run(`${init} items[0] = b; log += "w"; ${read}`)).toBe('iwrTypeError');
  });
  test(`${kind} array permits growth with a checked alternative`, () => {
    expect(run(`${init} items.push(a); log += "p"; ${each}`)).toBe('ipb+TypeErrorb+');
  });
  for (const other of ['c', 'make(1)', 'fake']) {
    test(`${kind} array checks a different source at its own boundary (${other})`, () => {
      expect(run(`${other === 'fake' ? 'const fake: any = (k: string, n) => { log += "!"; return {}; };' : ''}
        ${init} items[0] = ${other}; log += "w"; ${read}`))
        .toBe(kind === 'plain' ? 'iwTypeError' : 'iTypeError');
    });
  }
}

test('a plain alias can write, fail admission and then recover', () => {
  expect(run(`
    function put(xs: any, v: any) { xs[0] = v; log += "w"; }
    ${plain}
    put(items, c);
    try { ${read} } catch (e) { log += e.name; }
    put(items, a);
    ${read}
  `)).toBe('iwTypeErrorwrb');
});

test('deletion by an erased alias preserves the view for a later compatible definition', () => {
  expect(run(`
    function remove(xs: any) { delete xs[0]; log += "d"; }
    ${plain} remove(items);
    try { ${read} } catch (e) { log += e.name; }
    items[0] = a;
    ${read}
  `)).toBe('idTypeErrorrb');
});

test('a failed write preserves the checked read', () => {
  expect(run(`${plain}
    Object.freeze(items);
    log += String(Reflect.set(items, "0", c));
    ${read}`)).toBe('ifalserb');
});

test('failed membership and conversion use the first observation of the same list', () => {
  expect(run(`${plain}
    Object.defineProperty(items, 0, { get() { log += "g"; return log === "ig" ? c : a; } });
    const again = items; log += "r";
  `)).toBe('igTypeError');
});

test('a getter replacing a slot supplies its actual value once', () => {
  expect(run(`${plain}
    Object.defineProperty(items, 0, { get() { log += "g"; return c; } });
    ${read}
  `)).toBe('igTypeError');
});

test('an abrupt getter escapes without retry or admission', () => {
  expect(run(`${plain}
    Object.defineProperty(items, 0, { get() { log += "g"; throw new RangeError(); } });
    const again = items; log += "r";
  `)).toBe('igRangeError');
});

test('a forwarding return checks its selected obligation after the finalizer', () => {
  expect(run(`
    function relay() {
      const items = [a, b];
      try { return items; } finally { items[0] = c; log += "w"; }
    }
    const copy = relay(); log += "r";
  `)).toBe('wTypeError');
});

test('a replacing finalizer discards the first list without checking it', () => {
  expect(run(`
    function relay() {
      const items = [a, b];
      try { return items; } finally { items[0] = c; log += "w"; return [a, b]; }
    }
    const items = relay(); log += "r"; ${each}
  `)).toBe('wrb+TypeError');
});

test('a checked alias keeps the view after reordering and spread', () => {
  expect(run(`${plain}
    const copy = items;
    items.reverse();
    const spread = [...copy];
    ${each.replace('of items', 'of spread')}
  `)).toBe('iTypeErrorb+');
});

test('a rest binding receives the values supplied by the iterator', () => {
  expect(run(`${plain}
    items.reverse();
    const [first, ...rest] = items;
    log += "r";
    ${each.replace('of items', 'of rest')}
  `)).toBe('irb+');
});

test('a nested pattern keeps the inner view after reordering', () => {
  expect(run(`${plain}
    const rows = [items];
    items.reverse();
    const [[f]] = rows; log += "r"; f(Body, 2);
  `)).toBe('irTypeError');
});

for (const [key, access, declaration] of [
  ['row', 'rows[0][0]', 'const rows = [[a], [b]];'],
  ['property', 'rows[0].run', 'const rows = [{ run: a }, { run: b }];'],
]) {
  for (const value of ['b', 'c']) {
    test(`a nested ${key} projects only the contributing alternatives (${value})`, () => {
      expect(run(`${declaration} ${access} = ${value}; log += "w";
        const f = ${access}; log += "r"; f(Body, 2);
      `)).toBe(value === 'b' ? 'wrTypeError' : 'wTypeError');
    });
  }
}

test('the builtin iterator checks a replacement before entering the body', () => {
  expect(run(`${plain} items[0] = c; log += "w"; for (const f of items) { log += "r"; }`)).toBe('iwTypeError');
});

test('a bound intrinsic next on another array supplies its own source', () => {
  expect(run(`${plain}
    const other = [c];
    items[Symbol.iterator] = () => {
      const it = other[Symbol.iterator]();
      return { next: it.next.bind(it) };
    };
    for (const f of items) { log += "r"; f(Body, 2); }
  `)).toBe('irTypeError');
});

for (const [name, action, outcome] of [
  ['another activation', 'return c;', 'invrxTypeError'],
  ['incompatible function', 'return fake;', 'invxTypeError'],
  ['abrupt read', 'throw new RangeError();', 'invRangeError'],
]) {
  test(`a replacement iterator supplies its own result and close behaviour (${name})`, () => {
    expect(run(`${plain}
      const fake: any = (k: string, n) => ({});
      items[Symbol.iterator] = () => ({
        next(): any {
          log += "n";
          return { done: false, get value() { log += "v"; ${action} } };
        },
        return() { log += "x"; return {}; }
      });
      for (const f of items) { log += "r"; f(Body, 2); break; }
    `)).toBe(outcome);
  });
}

test('array admission does not keep a removed reference alive across construction', () => {
  expect(evaluated(`
    let log = "";
    let xs: [].<uint8> = [1, 2]; xs.reserve(10);
    class Cut {
      ok: boolean;
      constructor(ref n: uint8) { log += "c"; xs.pop(); xs.push(9); this.ok = true; }
    }
    function make(limit) {
      type K = { new(ref n: uint8): object where return.ok && n > limit };
      return function use(k: K, ref location: uint8) { return new k(ref location); };
    }
    const a = make(0);
    const items = [a]; log += "i";
    try { items[0](Cut, ref xs[1]); } catch (e) { log += e.name; }
    log + xs[1];
  `)).toBe('icTypeError9');
});

test('module re-export keeps independent activations in a returned array', async () => {
  expect(await observeModuleGraph({
    origin: `export ${make}`,
    relay: 'export { make } from "origin";',
    main: `
      import { make } from "relay";
      const limit = 42;
      ${body} ${sources} ${typed} ${each}
      if (log !== "ib+TypeError") throw Error(log);
    `,
  })).toMatchObject({ status: 'fulfilled' });
});

test('feature-off lists and custom iterators use ordinary evaluation', () => {
  expect(evaluatedFlagOff(`
    let log = "";
    const items = [() => { log += "a"; }, () => { log += "b"; }];
    items.reverse();
    for (const f of items) f();
    log;
  `)).toBe('ba');
});

for (const [name, expression] of [
  ['arrow', '(k: { new(n: number): object where n > limit }, n) => new k(n)'],
  ['function', 'function (k: { new(n: number): object where n > limit }, n) { return new k(n); }'],
]) {
  test(`an array returned with a directly created ${name} retains its creator`, () => {
    expect(evaluated(`${body}
      function box(limit) { return [${expression}]; }
      const items = box(1); log += "i"; ${each} log;
    `)).toBe('ib+');
  });
}

for (const [label, result, expected] of [
  ['valid', 'b', 'igr'],
  ['changing', 'log === "ig" ? c : b', 'igTypeError'],
]) {
  test(`completed row alternatives observe a ${label} getter once`, () => {
    expect(run(`
      const rows = [[a], [b]]; log += "i";
      Object.defineProperty(rows[1], 0, { get() { log += "g"; return ${result}; } });
      const copy = rows; log += "r";
    `)).toBe(expected);
  });
}

test('completed element alternatives preserve sibling field correlations', () => {
  expect(run(`
    const rows = [{ f: a, g: b }, { f: b, g: a }]; log += "i";
    rows[0].f = b; const copy = rows; log += "r";
  `)).toBe('iTypeError');
});

test('completed element alternatives preserve whole inner arrays', () => {
  expect(run(`
    const rows = [[a], [b]]; log += "i";
    rows[0][1] = b; const copy = rows; log += "r";
  `)).toBe('iTypeError');
});

for (const [label, init, path] of [
  ['deep array', '[[[a]], [[b]]]', 'rows[1][0]'],
  ['named field', '[{ z: [a] }, { z: [b] }]', 'rows[1].z'],
  ['nested named field', '[[{ z: [a] }], [{ z: [b] }]]', 'rows[1][0].z'],
  ['single nested contribution', '[[a, b]]', 'rows[0]'],
]) {
  test(`a failed ${label} check cannot retry with a different value`, () => {
    expect(run(`
      const rows = ${init}; log += "i";
      Object.defineProperty(${path}, 0, { get() { log += "g"; return log === "ig" ? c : b; } });
      const copy = rows; log += "r";
    `)).toBe('igTypeError');
  });
}

test('two positions containing one inner array retain separate observations', () => {
  expect(run(`
    const rows = [[a], [b]]; log += "i";
    rows[0] = rows[1];
    Object.defineProperty(rows[1], 0, { get() { log += "g"; return log === "ig" ? b : c; } });
    const copy = rows; log += "r";
  `)).toBe('iggTypeError');
});

for (const [init, path] of [
  ['{ rows: [a, b] }', 'box.rows'],
  ['{ rows: [[a], [b]] }', 'box.rows[1]'],
  ['{ rows: { inner: [a, b] } }', 'box.rows.inner'],
  ['{ rows: [{ inner: [a] }, { inner: [b] }] }', 'box.rows[1].inner'],
]) {
  test(`a named wrapper preserves the first sequence observation at ${path}`, () => {
    expect(run(`
      const box = ${init}; log += "i";
      Object.defineProperty(${path}, 0, { get() { log += "g"; return log === "ig" ? c : b; } });
      const copy = box; log += "r";
    `)).toBe('igTypeError');
  });
}

for (const [order, expected] of [['direct first', 'iTypeErrorb+'], ['checked first', 'ib+TypeError']]) {
  test(`an array can mix a directly created and a checked callable (${order})`, () => {
    const direct = '(k: { new(n: number): object where n > limit }, n) => new k(n)';
    expect(run(`
      function list(limit) { return [${order === 'direct first' ? direct + ', a' : 'a, ' + direct}]; }
      const items = list(3); log += "i"; ${each}
    `)).toBe(expected);
  });
}

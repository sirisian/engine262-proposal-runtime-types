import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';
import { evaluated, expectEarlyError } from '../harness.mts';

test('arrow and braced construction share identity and keep the new property independent', () => {
  expect(evaluated(`
    class Report {}
    type Create = new (id: uint8) => Report;
    type Body = { new(id: uint8): Report };
    type API = { new(): Report; "new"(name: string): string };
    class Producer extends Report { static new(name: string): string { return name; } }
    function use(k: API) { return (new k() instanceof Report) + k.new("!"); }
    String(Create === Body) + "," + use(Producer);
  `)).toBe('true,true!');
});

test('type expressions and membership use the same constructor grammar', () => {
  expect(evaluated(`
    class R {}
    type Create = new () => R;
    const object = { new() { return new R(); } };
    String(R is new () => R) + "," + ((type new () => R) === Create) + "," + (object is { new(): R });
  `)).toBe('true,true,false');
});

test('constructibility and declaration evidence do not invoke user code', () => {
  expect(evaluated(`
    class Report {}
    abstract class Abstract {}
    type Maker = new () => Report;
    let gets = 0, constructions = 0;
    const proxy = new Proxy(function () {}, {
      get(target, key, receiver) { gets++; return Reflect.get(target, key, receiver); },
      construct() { constructions++; return new Report(); }
    });
    const before = String(proxy is Maker) + "," + gets + "," + constructions;
    function use(k: Maker) { return new k(); }
    const fake = { new() { return new Report(); } };
    before + "," + (use(proxy) instanceof Report) + "," + constructions
      + "," + (fake is Maker) + "," + ((() => new Report()) is Maker) + "," + (Abstract is Maker);
  `)).toBe('true,0,0,true,1,false,false,false');
});

test('a replacement is checked after construction and an erased alias keeps its own behavior', () => {
  expect(evaluated(`
    class Report {}
    let count = 0;
    function Replace() { count++; return {}; }
    function use(k: new () => Report) {
      const raw: any = k;
      let result;
      try { new k(); } catch (e) { result = e.name; }
      new raw();
      return result + "," + count + "," + (raw === k);
    }
    use(Replace);
  `)).toBe('TypeError,2,true');
  expect(evaluated(`
    function Throwing() { throw "sentinel"; }
    function use(k: new () => never) { return new k(); }
    try { use(Throwing); } catch (e) { String(e); }
  `)).toBe('sentinel');
});

test('a wrong input is rejected before the constructor runs', () => {
  expectEarlyError('function f(k: new (s: string) => object) { return new k(7); }', 'StaticTypeError');
  expect(evaluated(`
    let count = 0;
    function Build(x) { count++; return {}; }
    function use(k: new (s: string) => object, x) { return new k(x); }
    try { use(Build, 7); } catch (e) {}
    String(count);
  `)).toBe('0');
  expectEarlyError('type Bad = new () => string;', 'StaticTypeError');
  expectEarlyError('type Bad = new () => void;', 'StaticTypeError');
  expectEarlyError('type Bad = new () => ref uint8;', 'StaticTypeError');
  expectEarlyError('interface Maker { new(): object } class K implements Maker { new() { return {}; } }', 'StaticTypeError');
});

test('checked labels route values once and ref construction preserves the actual location', () => {
  expect(evaluated(`
    class Report { x: uint8; label: string;
      constructor(x: uint8, label: string) { this.x = x; this.label = label; }
    }
    function make(k: new (x: uint8, label: string) => Report) { return new k(label: "b", x: 7); }
    class Increment { constructor(ref n: uint8) { n++; } }
    function update(k: new (ref n: uint8) => Increment, ref location: uint8) { new k(ref location); }
    type RefMaker = new (ref n: uint8) => object;
    let n: uint8 = 1;
    update(Increment, ref n);
    const item = make(Report);
    String(n) + "," + item.x + item.label + "," + ((function Plain(n) {}) is RefMaker);
  `)).toBe('2,7b,false');
});

test('genuine generic class and fixed-array Type Objects retain their specialization', () => {
  expect(evaluated(`
    class Box<T: type> { x: T; constructor(x: T) { this.x = x; } }
    type C = new <T: type>(x: T) => Box.<T>;
    function make(k: C) { return new k.<uint8>(7); }
    type Pair = [2].<uint8>;
    function pair(k: new () => Pair) { return new k(); }
    String(make(Box).x) + "," + pair(Pair).length + "," + ((function Plain(x) {}) is C);
  `)).toBe('7,2,false');
});

test('Reflect.construct checks its actual operands and preserves reflective ordering', () => {
  expect(evaluated(`
    class Report {}
    class Other {}
    const reflect = Reflect.construct;
    let reads = 0;
    const args = { get length() { reads++; return 0; } };
    function use(k: new () => Report) {
      const out = [];
      try { reflect(k, args, {}); } catch (e) { out.push(reads); }
      try { reflect(k, args); } catch (e) { out.push(e.name); }
      try { reflect(k, args, k); } catch (e) { out.push(e.name); }
      out.push(reflect(k, args, Report) instanceof Report);
      const replacement = { construct() { return "shadow"; } };
      out.push(replacement.construct(k, args));
      return out.join(",") + "," + reads;
    }
    use(Other);
  `)).toBe('0,TypeError,TypeError,true,shadow,3');
});

test('each member of a union must accept the input and construction happens once', () => {
  expect(evaluated(`
    class R {} class S {}
    type Broad = new (x: string | boolean) => R;
    type Narrow = new (x: boolean) => S;
    let count = 0;
    function Build() { count++; return new S(); }
    function use(k: Broad | Narrow, x) { return new k(x); }
    const first = use(Build, true) instanceof S;
    let rejected;
    try { use(Build, "x"); } catch (e) { rejected = e.name; }
    String(first) + "," + rejected + "," + count;
  `)).toBe('true,TypeError,1');
});

test('independently inherited results and reflection preserve the same obligations', () => {
  expect(evaluated(`
    type Left = new () => { a: string };
    type Right = new () => { b: string };
    type Both = Left & Right;
    function Good() { return { a: "a", b: "b" }; }
    function Bad() { return { a: "a" }; }
    function use(k: Both) { return new k(); }
    const v = use(Good);
    let refused; try { use(Bad); } catch (e) { refused = e.name; }
    v.a + v.b + "," + refused + "," + (Reflect.makeType(Reflect.getReflection(Both)) === Both);
  `)).toBe('ab,TypeError,true');
});

test('a typed property and a returned constructor keep their declared use contracts', () => {
  expect(evaluated(`
    class R {} class Other {}
    type Create = new () => R;
    const holder: { k: Create } = { k: Other };
    function get(): Create { return Other; }
    const errors = [];
    try { new holder.k(); } catch (e) { errors.push(e.name); }
    try { new (get())(); } catch (e) { errors.push(e.name); }
    errors.join(",");
  `)).toBe('TypeError,TypeError');
});

test('a structural result checks its getter once at a typed construction', () => {
  expect(evaluated(`
    let reads = 0;
    function Build() { return { get label() { reads++; return "yes"; } }; }
    const k: new () => { label: string } = Build;
    new k();
    String(reads);
  `)).toBe('1');
});

test('reflection preserves public labels and rejects a winning overload with an incompatible result', () => {
  expect(evaluated(`
    type A = new (left: string) => object;
    type B = new (right: string) => object;
    type Broad = new (x: string | boolean) => { a: string };
    type Unsafe = { new(x: string | boolean): { a: string }; new(x: boolean): { b: string } };
    const a = Reflect.getReflection(A), b = Reflect.getReflection(B);
    String(A === B) + "," + a.construct.signatures[0].parameters[0].name
      + "," + b.construct.signatures[0].parameters[0].name
      + "," + (Reflect.makeType(b) === B) + "," + Reflect.isAssignable(Unsafe, Broad);
  `)).toBe('false,left,right,true,false');
  expectEarlyError(`
    type A = new (x: string | boolean) => object;
    type B = new (x: boolean) => object;
    function use(k: A | B) { return new k("x"); }
  `, 'StaticTypeError');
});

test('re-export and cyclic import retain the actual result declaration identity', async () => {
  const declarations = `
    import { build } from "factory";
    export class Report {}
    export type Create = new () => Report;
    export function verify() { return build(Report) instanceof Report; }
  `;
  const factory = `
    import { Create } from "types";
    export function build(k: Create) { return new k(); }
  `;
  const relay = 'export { build } from "factory"; export { verify, Report } from "types";';
  const sources = { types: declarations, factory, relay };
  expect((await observeModuleGraph({ ...sources, main: `
    import { build, verify, Report } from "relay";
    if (!verify() || !(build(Report) instanceof Report)) throw Error("wrong result");
  ` })).status).toBe('fulfilled');
  expect(await observeModuleGraph({ ...sources, other: 'export class Report {}', main: `
    import { build } from "relay"; import { Report } from "other"; build(Report);
  ` })).toMatchObject({ status: 'rejected', errorClass: 'TypeError' });
});

test('constructor defaults belong to the selected body and an interface can gain a construct family', () => {
  expect(evaluated(`
    let effects = 0;
    class R { n: uint8; constructor(n: uint8 = 3) { effects++; this.n = n; } }
    type Create = new (n: uint8 = 7) => R;
    function f(k: Create) { return new k(); }
    String(f(R).n) + "," + effects;
  `)).toBe('3,1');
  expect(evaluated(`
    class R {}
    interface API { new(): R }
    partial interface API { tag: string }
    class P extends R { static tag = "p"; }
    function f(k: API) { return String(new k() instanceof R) + k.tag; }
    f(P);
  `)).toBe('truep');
});

test('separate overloads can collectively cover a promised union argument', () => {
  expect(evaluated(`
    type Broad = new (x: string | boolean) => object;
    type Split = { new(x: string): object; new(x: boolean): object };
    String(Reflect.isAssignable(Split, Broad)) + "," + Reflect.isAssignable(Broad, Split);
  `)).toBe('true,true');
});

for (const [name, construct] of [['new', 'new k(n)'], ['Reflect.construct', 'Reflect.construct(k, [n])']]) {
  test(`${name} checks the entry before construction and the result on normal completion`, () => {
    expect(evaluated(`
      type Make = { new(n: number): object where n > 0 where return.n === n };
      let calls = 0, mode = "good";
      const sentinel = {};
      let produced;
      function Body(n) {
        calls++;
        if (mode === "throw") throw sentinel;
        produced = { n: mode === "good" ? n : 0 };
        return produced;
      }
      function use(k: Make, n) {
        try { return ${construct} === produced ? "same" : "other"; }
        catch (e) { return e === sentinel ? "sentinel" : e.name; }
      }
      const out = [use(Body, -1), calls, use(Body, 2), calls];
      mode = "bad"; out.push(use(Body, 2), calls);
      mode = "throw"; out.push(use(Body, 2), calls);
      out.join(",");
    `)).toBe('TypeError,0,same,1,TypeError,2,sentinel,3');
  });
}

test('construct predicates follow routed labels, omitted values, rests and live reference subjects', () => {
  expect(evaluated(`
    type Make = { new(x: number, y?: number): object where x > 0 where y === undefined || y > x };
    let calls = 0;
    function Body(x, y = 19) { calls++; return { x, y }; }
    function named(k: Make, a, b) { return new k(y: b, x: a); }
    function omit(k: Make, a) { return new k(a); }
    let error;
    try { named(Body, 4, 3); } catch (e) { error = e.name; }
    String(error) + "," + calls + "," + named(Body, 2, 3).y + "," + omit(Body, 1).y;
  `)).toBe('TypeError,0,3,19');
  expect(evaluated(`
    type Make = { new(...xs: [].<number>): object where xs.length > 1 where return.n === xs[0] };
    function B(...xs) { return { n: xs[0] }; }
    function run(k: Make, x) { return new k(x, 4); }
    function single(k: Make, x) { return new k(x); }
    let failure; try { single(B, 1); } catch (e) { failure = e.name; }
    String(run(B, 3).n) + "," + failure;
  `)).toBe('3,TypeError');
  expect(evaluated(`
    class Increment { x: uint8; constructor(ref n: uint8) { n++; this.x = n; } }
    type Make = { new(ref n: uint8): object where n > 0 where n === 2 && return.x === n };
    function use(k: Make, ref n: uint8) { return new k(ref n); }
    let n: uint8 = 1; use(Increment, ref n);
    let failure; try { use(Increment, ref n); } catch (e) { failure = e.name; }
    String(n) + "," + failure;
  `)).toBe('3,TypeError');
});

test('omitting a defaulted view parameter checks undefined and leaves the body its own default', () => {
  expect(evaluated(`
    type Missing = { new(n: number = 3): object where n === undefined };
    type Explicit = { new(n: number | undefined = undefined): object where return.n > 0 };
    function Body(n = 7) { this.n = n; }
    function use(k: Missing) { return new k(); }
    [use(Body).n, Missing === Reflect.makeType(Reflect.getReflection(Missing)),
      Explicit === Reflect.makeType(Reflect.getReflection(Explicit))].join(",");
  `)).toBe('7,true,true');
});

test('a distinct reflective newTarget keeps entry obligations and supplies its own result', () => {
  expect(evaluated(`
    type Make = { new(n: number): object where n > 0 where return.ok === true };
    function Other() {}
    let calls = 0, reads = 0;
    function Body(n) { calls++; }
    function use(k: Make, n, target) {
      const args = { get length() { reads++; return 1; }, 0: n };
      try { return Reflect.construct(k, args, target) instanceof Other; }
      catch (e) { return e.name; }
    }
    [use(Body, 1, {}), reads, use(Body, -1, Other), calls, use(Body, 1, Other), calls, reads].join(",");
  `)).toBe('TypeError,0,TypeError,0,true,1,2');
});

test('construct reflection retains predicate identity, argument modes and predicate variance', () => {
  expect(evaluated(`
    type Plain = new (n: number) => object;
    type Positive = { new(n: number): object where n > 0 };
    type Negative = { new(n: number): object where n < 0 };
    type Post = { new(n: number): object where return.n === n };
    type Ref = { new(ref n: uint8): object where n > 0 };
    const node = Reflect.getReflection(Positive);
    const signature = node.construct.signatures[0];
    const out = [Positive === Negative, Positive === Plain, Reflect.makeType(node) === Positive,
      Reflect.makeType(Reflect.getReflection(Ref)) === Ref, Reflect.isAssignable(Positive, Negative),
      Reflect.isAssignable(Plain, Positive), Reflect.isAssignable(Positive, Plain),
      Reflect.isAssignable(Plain, Post), Reflect.isAssignable(Post, Plain)];
    signature.parameters[0].name = "renamed";
    try { Reflect.makeType(node); } catch (e) { out.push(e.name); }
    signature.parameters[0].name = "n";
    signature.constructContract = {};
    try { Reflect.makeType(node); } catch (e) { out.push(e.name); }
    out.join(",");
  `)).toBe('false,false,true,true,false,true,false,false,true,TypeError,TypeError');
});

test('overload selection precedes predicates and each possible target keeps its own result', () => {
  expect(evaluated(`
    type ByInput = { new(n: number): object where n > 0; new(s: string): object where s.length > 1 };
    type A = { new(x: number): { a: number } where return.ok === 1 };
    type B = { new(x: number): { b: number } where return.ok === 2 };
    let produced, calls = 0;
    function Body(x) { calls++; return produced; }
    function overload(k: ByInput, x) { return new k(x); }
    function union(k: A | B, x) { return new k(x); }
    function both(k: A & B, x) { return new k(x); }
    const out = [];
    for (const x of [-1, 1, "a", "abc"]) {
      try { overload(Body, x); out.push("yes"); } catch (e) { out.push(e.name); }
    }
    for (const value of [{ a: 1, ok: 2 }, { b: 1, ok: 2 }, { a: 1, b: 1, ok: 1 }]) {
      produced = value;
      try { out.push(union(Body, 1) === value); } catch (e) { out.push(e.name); }
    }
    try { both(Body, 1); } catch (e) { out.push(e.name); }
    out.push(calls); out.join(",");
  `)).toBe('TypeError,yes,TypeError,yes,TypeError,true,true,TypeError,6');
});

test('a re-exported contract reads the defining module binding through both construction paths', async () => {
  expect(await observeModuleGraph({
    origin: 'let limit = 2; export function raise() { limit = 4; } export type Make = { new(n: number): object where n > limit };',
    relay: 'export { Make, raise } from "origin";',
    main: `
      import { Make, raise } from "relay";
      const limit = -1;
      let calls = 0;
      function Body(n) { calls++; }
      function use(k: Make, n) { return new k(n); }
      function reflect(k: Make, n) { return Reflect.construct(k, [n]); }
      use(Body, 3); raise();
      for (const run of [use, reflect]) {
        let error; try { run(Body, 3); } catch (e) { error = e; }
        if (!(error instanceof TypeError)) throw Error("missing captured entry");
      }
      if (calls !== 1) throw Error("incorrect body count");
    `,
  })).toMatchObject({ status: 'fulfilled' });
});

test('returned contract types retain distinct declaration activations and applied value parameters', () => {
  expect(evaluated(`
    function factory(limit) { type Make = { new(n: number): object where n > limit }; return Make; }
    const Small = factory(1), Large = factory(3);
    function Body(n) {}
    function use(t, x) {
      const k: t = Body;
      try { new k(x); return true; } catch (e) { return e.name; }
    }
    [Small === Large, use(Small, 2), use(Large, 2)].join(",");
  `)).toBe('false,true,TypeError');
  expect(evaluated(`
    type Make<N: uint8> = { new(n: uint8): object where n > N };
    function Body(n) {}
    function use(k: Make.<3>, x) { try { new k(x); return true; } catch (e) { return e.name; } }
    const A = Make.<1>, B = Make.<3>, C = Make.<1>;
    [use(Body, 2), use(Body, 4), A === C, A === B, Reflect.makeType(Reflect.getReflection(B)) === B].join(",");
  `)).toBe('TypeError,true,true,false,true');
  expect(evaluated(`
    function factory(limit) {
      type K = { new(n: number): object where n > limit };
      return function use(k: K, n) { return new k(n); };
    }
    const a = factory(1), b = factory(3);
    function Body(n) {}
    let calls = 0;
    for (const use of [a, b]) {
      try { use(Body, 2); calls++; } catch (e) { if (!(e instanceof TypeError)) throw e; }
    }
    String(calls);
  `)).toBe('1');
});

test('a generic construct member reads its closed value parameter', () => {
  expect(evaluated(`
    class Box<N: uint8> { x: uint8; constructor(x: uint8) { this.x = x; } }
    type Make = { new<N: uint8>(x: uint8): Box.<N> where x > N };
    function use(k: Make, x) { try { new k.<3>(x); return true; } catch (e) { return e.name; } }
    [use(Box, 2), use(Box, 4)].join(",");
  `)).toBe('TypeError,true');
});

test('argument subjects use routed positions and a result cannot revive a removed element', () => {
  expect(evaluated(`
    type Make = { new(a: number, b: number): object where arguments[1] > arguments[0] };
    let calls = 0; function Body(a, b) { calls++; }
    function use(k: Make, a, b) { try { new k(b: b, a: a); return true; } catch (e) { return e.name; } }
    [use(Body, 3, 1), use(Body, 1, 3), calls].join(",");
  `)).toBe('TypeError,true,1');
  expect(evaluated(`
    let xs: [].<uint8> = [1, 2]; xs.reserve(10);
    let calls = 0;
    class Cut { ok: boolean; constructor(ref n: uint8) { calls++; xs.pop(); xs.push(9); this.ok = true; } }
    type Make = { new(ref n: uint8): object where return.ok && n > 0 };
    function use(k: Make, ref location: uint8) { return new k(ref location); }
    let error; try { use(Cut, ref xs[1]); } catch (e) { error = e.name; }
    [error, calls, xs[1]].join(",");
  `)).toBe('TypeError,1,9');
});

test('union and intersection entries use the domains promised by the visible targets', () => {
  expect(evaluated(`
    type Positive = { new(n: number): object where n > 0 };
    type Small = { new(n: number): object where n < 3 };
    let calls = 0; function Body(n) { calls++; }
    function union(k: Positive | Small, n) { try { new k(n); return true; } catch (e) { return e.name; } }
    function both(k: Positive & Small, n) { try { new k(n); return true; } catch (e) { return e.name; } }
    const out = [];
    for (const x of [-1, 1, 4]) out.push(union(Body, x), both(Body, x));
    out.push(calls); out.join(",");
  `)).toBe('TypeError,true,true,true,TypeError,true,4');
});

test('a result getter throwing TypeError escapes unchanged even when another union arm could succeed', () => {
  expect(evaluated(`
    const sentinel = new TypeError("sentinel");
    type A = { new(x: number): object where return.x > 0 };
    type B = { new(x: number): object where return.y > 0 };
    let reads = 0, calls = 0;
    function Body() { calls++; return { get x() { reads++; throw sentinel; }, get y() { reads++; throw sentinel; } }; }
    function use(k: A | B) { try { new k(1); } catch (e) { return e === sentinel; } }
    [use(Body), calls, reads].join(",");
  `)).toBe('true,1,1');
});

for (const [path, construct] of [
  ['new', (args: string) => `new k(${args})`],
  ['Reflect.construct', (args: string) => `Reflect.construct(k, [${args}])`],
] as const) {
  test(`${path} checks a selected structural input once before entry and preserves the thrown object`, () => {
    expect(evaluated(`
      interface Label { readonly label: string }
      type Make = { new(p: Label, enabled: boolean): object where enabled };
      let reads = 0, calls = 0;
      const sentinel = new TypeError("from the getter");
      function Body(p) { calls++; this.input = p; }
      function use(k: Make, x, enabled) { return ${construct('x, enabled')}; }
      const good = Object.create({ get label() { reads++; return "ok"; } });
      const wrong = { get label() { reads++; return 7; } };
      const abrupt = { get label() { reads++; throw sentinel; } };
      const out = [use(Body, good, true).input === good];
      for (const input of [wrong, abrupt]) {
        try { use(Body, input, true); } catch (e) { out.push(e === sentinel ? "sentinel" : e.name); }
      }
      try { use(Body, good, false); } catch (e) { out.push(e.name); }
      out.push(reads, calls); out.join(",");
    `)).toBe('true,TypeError,sentinel,TypeError,4,1');
  });

  test(`${path} keeps getters and Proxy traps out of overload ranking in either order`, () => {
    const label = 'new(p: { x: string }): { picked: string }';
    const broad = 'new(p: any): object';
    const disjoint = 'new(p: { y: string }): object';
    for (const flip of [false, true]) {
      const pair = (a: string, b: string) => (flip ? [b, a] : [a, b]).join(';');
      expect(evaluated(`
        type Fallback = { ${pair(label, broad)} };
        type Competing = { ${pair(label, disjoint)} };
        type Only = new(p: { x: string }) => object;
        let log = "";
        function Body() { log += "b"; return {}; }
        const getter = { get x() { log += "x"; return "ok"; }, get y() { log += "y"; return "ok"; } };
        const proxy = new Proxy(getter, {
          has(t, key) { log += "h"; return key in t; },
          get(t, key) { log += "g"; return t[key]; },
          getPrototypeOf(t) { log += "p"; return Reflect.getPrototypeOf(t); }
        });
        function fallback(k: Fallback, x) { return ${construct('x')}; }
        function competing(k: Competing, x) { return ${construct('x')}; }
        function only(k: Only, x) { return ${construct('x')}; }
        for (const x of [getter, proxy]) {
          fallback(Body, x);
          try { competing(Body, x); } catch(e) { log += e.name; }
        }
        only(Body, proxy);
        try { fallback(Body, {x:"ordinary data"}); } catch(e) { log += e.name; }
        log;
      `)).toBe('bTypeErrorbTypeErrorhgxbbTypeError');
    }
  });

  test(`${path} can establish a structural receiver by a separate argument`, () => {
    for (const flip of [false, true]) {
      const signatures = ['new(tag: "take", p: { x: string }): object',
        'new(tag: "skip", p: { y: string }): object'];
      if (flip) signatures.reverse();
      expect(evaluated(`
        type Make = { ${signatures.join(';')} };
        let trace = "";
        function Body(tag, p) { trace += tag; }
        function run(k: Make, tag, x) { return ${construct('tag, x')}; }
        const value = { get x() { trace += "x"; return "ok"; }, get y() { trace += "y"; return "ok"; } };
        run(Body, "take", value); run(Body, "skip", value);
        try { run(Body, "neither", value); } catch(e) { trace += e.name; }
        trace;
      `)).toBe('xtakeyskipTypeError');
    }
  });

  test(`${path} checks each argument occurrence and shares a joint check across union targets`, () => {
    expect(evaluated(`
      type A = new(p: {x: string}) => {left: boolean};
      type B = new(p: {x: string | boolean}) => {right: boolean};
      type Fail = new(p: boolean) => object;
      type Pair = new(a: {x: string}, b: {x: string}) => object;
      let reads = 0, calls = 0;
      function Body() { calls++; return {right:true}; }
      function either(k: A | B, x) { return ${construct('x')}; }
      function impossible(k: A | Fail, x) { return ${construct('x')}; }
      function pair(k: Pair, x) { return ${construct('x, x')}; }
      const value = { get x() { reads++; return reads < 3 ? "ok" : 7; } };
      const out = [either(Body, value) instanceof Object, reads, calls];
      try { impossible(Body, value); } catch(e) { out.push(e.name, reads, calls); }
      try { pair(Body, value); } catch(e) { out.push(e.name, reads, calls); }
      out.join(",");
    `)).toBe('true,1,1,TypeError,1,1,TypeError,3,1');
  });

  test(`${path} retains the structural leaf of a collected tuple and refuses competing rest placements`, () => {
    expect(evaluated(`
      type Row = new(...rest: [string, ...[].<{ x: string }>, boolean]) => object;
      type Split = new(...a: [].<{ x: string }>, ...b: [].<{ y: string }>) => object;
      let log = "";
      function Body() { log += "b" + arguments.length; }
      function row(k: Row, tag, x, end) { return ${construct('tag, x, end')}; }
      function split(k: Split, x) { return ${construct('x')}; }
      const obj = { get x() { log += "x"; return "s"; }, get y() { log += "y"; return "s"; } };
      row(Body, "a", obj, true);
      try { row(Body, "a", obj, "end"); } catch(e) { log += e.name; }
      try { split(Body, obj); } catch(e) { log += e.name; }
      log;
    `)).toBe('xb3TypeErrorTypeError');
  });
}

test('construct argument expressions run in source order and the selected getters run in parameter order', () => {
  expect(evaluated(`
    type Pair = new(a: {x: string}, b: {x: string}) => object;
    let log = "";
    function arg(tag) { log += tag; return {get x() { log += tag.toUpperCase(); return tag; }}; }
    function Body(a,b) { log += "!"; }
    function pair(k: Pair) { return new k(b: arg("b"), a: arg("a")); }
    pair(Body); log;
  `)).toBe('baAB!');
});

test('a selected getter that invalidates a borrowed element prevents the constructor from running', () => {
  expect(evaluated(`
    let xs: [].<uint8> = [1, 2]; xs.reserve(10);
    type Make = new(p: {x: string}, ref n: uint8) => object;
    let reads = 0, calls = 0;
    class Body { constructor(p, ref n: uint8) { calls++; n++; } }
    function run(k: Make, x, ref n: uint8) { return new k(x, ref n); }
    const obj = { get x() { reads++; xs.pop(); xs.push(7); return "ok"; } };
    let why; try { run(Body, obj, ref xs[1]); } catch(e) { why = e.name; }
    [why, reads, calls, xs[1]].join(",");
  `)).toBe('TypeError,1,0,7');
});

test('independent construct families share an identical deferred input and retain both results', () => {
  expect(evaluated(`
    type L = new(v: {x: string}) => {left: string};
    type R = new(v: {x: string}) => {right: string};
    type Other = new(v: {y: string}) => object;
    type Broad = new(v: any) => object;
    let log = "", result = {left:"l",right:"r"};
    function Body() { log += "!"; return result; }
    const value = {get x() { log += "x"; return "s"; }, get y() { log += "y"; return "s"; }};
    function same(k: L & R, p) { return new k(p); }
    function different(k: L & Other, p) { return new k(p); }
    function broad(k: L & Broad, p) { return Reflect.construct(k, [p]); }
    same(Body, value); result = {right:"r"};
    try { same(Body, value); } catch(e) { log += e.name; }
    try { different(Body, value); } catch(e) { log += e.name; }
    broad(Body, value); log;
  `)).toBe('x!x!TypeErrorTypeError!');
});

test('a later target with incompatible named routing preempts earlier construct input observations', () => {
  expect(evaluated(`
    type A = new(a: {x: string}, b: boolean) => object;
    type B = new(b: boolean, a: {x: string}) => object;
    let log = ""; const input = { get x() { log += "x"; return "ok"; } };
    function Body(a,b) { log += "!"; }
    function use(k: A | B, value) { return new k(b: true, a: value); }
    try { use(Body, input); } catch (e) { log += e.name; } log;
  `)).toBe('TypeError');
});

test('ordinary data can exclude a competing deferred receiver without executing its getters', () => {
  expect(evaluated(`
    type Make = { new(p: {tag: "a", x: string}): object; new(p: {tag: "b", y: string}): object };
    let log = ""; function Body(p) { log += "!"; }
    function run(k: Make, p) { return new k(p); }
    run(Body, {tag: "a", get x() { log += "x"; return "s"; }, get y() { throw 0; }});
    try { run(Body, {tag: "c", get x() { throw 0; }, get y() { throw 0; }}); } catch(e) { log += e.name; }
    log;
  `)).toBe('x!TypeError');
});

test('fresh and saved accessor inputs retain the possible results of checked construction', () => {
  expect(evaluated(`
    type K = { new(p:{x:string}): {n:string}; new(p:any): object };
    let log = "";
    function Body(p) { log += "b"; return {}; }
    const k: K = Body;
    const v = {get x():string { throw "unselected"; }};
    const fresh = new k({get x():string { throw "unselected"; }});
    const saved = new k(v);
    Object.defineProperty(v, "x", {value:"data", enumerable:true, writable:true});
    try { new k(v); } catch(e) { log += e.name; }
    log;
  `)).toBe('bbbTypeError');
});

test('reflective construct validates newTarget and reads its list before structural argument admission', () => {
  expect(evaluated(`
    type K = new(v: {x: string}) => object;
    let log = "";
    const value = { get x() { log += "x"; return "s"; } };
    const list = {get length() { log += "l"; return 1; }, get 0() { log += "i"; return value; }};
    function Body(p) { log += "b"; } function Other() {}
    function run(k: K, newTarget) { return Reflect.construct(k, list, newTarget); }
    try { run(Body, {}); } catch(e) { log += e.name; }
    const valid = run(Body, Other) instanceof Other; log + valid;
  `)).toBe('TypeErrorlixbtrue');
});

test('a middle tuple-rest partition cannot use a getter to separate two equivalent outer partitions', () => {
  expect(evaluated(`
    type Make = new(...parts: [...[].<{x: string}>, ...[].<{y: string}>, ...[].<{x: string}>]) => object;
    let log = "";
    function Body(p) { log += "!"; }
    function use(k: Make, p) { return new k(p); }
    const value = {get x() { log += "x"; return "s"; }, get y() { log += "y"; return "s"; }};
    try { use(Body, value); } catch(e) { log += e.name; }
    log;
  `)).toBe('TypeError');
});

test('an optional or indexed accessor cannot qualify a constructor overload by looking like an absent property', () => {
  for (const shape of ['{x?: string}', '{[key: string]: string}', '{child: {x?: string}}']) {
    const nested = shape.includes('child');
    expect(evaluated(`
      type Group = {new(p: ${shape}): object; new(p: any): object};
      type Only = new(p: ${shape}) => object;
      let log = "";
      function Body() {log += "b";}
      const child = {get x() {log += "g"; return "ok";}};
      const input = ${nested ? '{child}' : 'child'};
      function choose(k: Group, v) { return new k(v); }
      function receive(k: Only, v) { return Reflect.construct(k, [v]); }
      choose(Body, input); receive(Body, input); log;
    `)).toBe('bgb');
  }
});

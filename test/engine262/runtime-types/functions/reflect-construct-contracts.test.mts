import { expect, test } from 'vitest';
import { JSStringValue } from '#self';
import { evaluated, expectStaticTypeError, ok, evaluatedSequence, observeScript } from '../harness.mts';

test.each([
  "class C{constructor(x:uint8){}}Reflect.construct(C,[\"s\"]);",
  "Reflect.construct((x:uint8)=>x,[1]);",
  "class C{}const n:uint8=1;Reflect.construct(C,[],n);",
  "function C(x:uint8){}Reflect.construct(C,[\"s\"]);",
  "class C{constructor(x:uint8){}}class D{constructor(x:string){}}Reflect.construct(C,[\"s\"],D);",
  "class C{}Reflect.construct(C,[],(x:uint8)=>x);"
])('rejects an established invalid contract before evaluation: %s', (source) => {
  expectStaticTypeError(source);
});

test.each([
  "class C{constructor(x:uint8){}}Reflect.construct(C,[1]);",
  "function unused(c:any,args:any){Reflect.construct(c,args);}",
  "class C{constructor(x:uint8){}}class D{}Reflect.construct(C,[1],D);",
  "class C{constructor(x:uint8){}}class D{constructor(x:string){}}Reflect.construct(C,[1],D);"
])('preserves a valid or unresolved contract: %s', (source) => {
  expect(ok(source)).toBe(true);
});

test("reflect construct replaced", () => {
  expect(evaluatedSequence([
  "Reflect.construct=function(){return {};};",
  "class C{constructor(x:uint8){}}Reflect.construct(C,[\"s\"]);\"accepted\";"
])).toBe('accepted');
});

test("preserves the prior-script dependency: Reflect.construct((x)=>x,[1]);", () => {
  expect(evaluatedSequence([
  "Reflect.construct=function(){return {};};",
  "Reflect.construct((x)=>x,[1]);\"accepted\";"
])).toBe('accepted');
});

// #sec-construct-signatures: keep the contract of the forwarded argument
// occurrence, including a prefix captured when a bound function is created.
const forwarding = [
  ['intrinsic', 'Reflect.construct(k, args)'],
  ['intrinsic alias', 'r(k, args)'],
  ['call', 'r.call(null, k, args)'],
  ['nested call', 'Function.prototype.call.call(r, null, k, args)'],
  ['bound target', 'r.bind(null, k)(args)'],
  ['bound tail', 'r.bind(null)(k, args)'],
  ['two bound prefixes', 'r.bind(null).bind(null, k)(args)'],
  ['bound call receiver', 'r.call.bind(r, null)(k, args)'],
  ['Reflect.apply with literal arguments', 'Reflect.apply(r, null, [k, args])'],
  ['Function.prototype.apply with literal arguments', 'r.apply(null, [k, args])'],
  ['nested fresh lists', 'Reflect.apply(Reflect.apply, null, [r, null, [k, args]])'],
  ['bound apply with a fresh list', 'Reflect.apply.bind(null, r, null, [k, args])()'],
  ['Reflect.apply with a tuple', 'Reflect.apply(r, null, pair)'],
  ['Function.prototype.apply with a tuple', 'r.apply(null, pair)'],
] as const;

test.each(forwarding)('%s preserves entry and result checks at their operation boundaries', (_path, invoke) => {
  expect(evaluated(`
    type Make = { new(n: number): object where n > 0 where return.ok === true };
    const r = Reflect.construct; let log = ""; let accept = false;
    function Body(n) { log += "b"; return { get ok() { log += "r"; return accept; } }; }
    function run(k: Make, n) {
      const args = { get length() { log += "l"; return 1; }, get 0() { log += "i"; return n; } };
      const pair: [Make, any] = [k, args];
      try { ${invoke}; return log; } catch (e) { return log + ":" + e.name; }
    }
    let a = run(Body, -1); log = ""; let b = run(Body, 1); log = ""; accept = true;
    [a, b, run(Body, 1)].join("|");
  `)).toBe('li:TypeError|libr:TypeError|libr');
});

// A declared slot is only one way to supply a view. An argument can also
// acquire one at the read, or by converting the value it actually selected.
test.each([
  ['alias', '', 'r((k := Make), [])'],
  ['call', '', 'r.call(null, (k := Make), [])'],
  ['type object', '', 'r.call(null, Make(k), [])'],
  ['bound conversion', '', 'r.bind(null, (type Make)(k))([])'],
  ['fresh argument list', '', 'Reflect.apply(r, null, [(k := Make), []])'],
  ['selected conversion', '', 'r.call(null, flag ? (k := Make) : k, [])'],
  ['assignment result', 'let slot: any;', 'r.call(null, (slot = k := Make), [])'],
  ['logical assignment', 'let slot: any;', 'r.call(null, (slot ||= k := Make), [])'],
  ['guarded read', 'if (!(k is Make)) return "skip";', 'r.call(null, ((k)), [])'],
  ['guarded new', 'if (!(k is Make)) return "skip";', 'new k()'],
  ['guarded member', 'if (!(pair.k is Make)) return "skip";', 'r.bind(null, pair.k)([])'],
  ['guarded element', 'if (!(k is Make)) return "skip";', 'r.apply(null, [(0, k), []])'],
])('%s checks the result of the constructor exactly once', (_path, setup, invoke) => {
  expect(evaluated(`
    class R {} type Make = new () => R;
    const r = Reflect.construct; let calls = 0;
    function Body() { calls++; return {}; }
    function run(k: any, pair: any, flag: boolean) {
      ${setup}
      try { ${invoke}; return "ok"; } catch (e) { return e.name; }
    }
    [run(Body, {k: Body}, true), calls].join(",");
  `)).toBe('TypeError,1');
});

test('a selected conversion leaves the same function through erased paths unconstrained', () => {
  expect(evaluated(`
    class R {} type Make = new () => R;
    const r = Reflect.construct; let calls = 0;
    function Body() { calls++; return {}; }
    function run(k: any, flag: boolean) {
      let slot: any; let log = "";
      try { r.call(null, flag ? (slot = k := Make) : (slot = k), []); } catch (e) { log += e.name; }
      r(slot, []); r(((k := Make) := any), []);
      const list: any = [k := Make, []]; Reflect.apply(r, null, list);
      return log + (slot === k);
    }
    [run(Body, true), run(Body, false), calls].join(",");
  `)).toBe('TypeErrortrue,true,8');
});

test('the captured view belongs to the read between callee and later argument effects', () => {
  expect(evaluated(`
    class R {} type Make = new () => R;
    const r = Reflect.construct; let log = "";
    function Body() { log += "b"; return {}; }
    function run(k: any, pair: any) {
      function reset() { log += "r"; k = Body; pair = {k: Body}; return []; }
      if (k is Make) {
        try { r(k, reset()); } catch (e) { log += e.name; }
      }
      if (pair.k is Make) {
        try { r(pair.k, reset()); } catch (e) { log += e.name; }
      }
      if (k is Make) (reset(), r)(k, []);
      if (k is Make) r((reset(), k), []);
      return log;
    }
    run(Body, {k: Body});
  `)).toBe('rbTypeErrorrbTypeErrorrbrb');
});

test('a getter replacing a captured binding runs before the constructor argument is read', () => {
  expect(evaluated(`
    class R {} type Make = new () => R;
    const r = Reflect.construct; let log = "";
    function First() { log += "f"; return {}; }
    function Other() { log += "o"; return {}; }
    function run(k: any) {
      const box = { get construct() { log += "g"; k = Other; return r; } };
      if (!(k is Make)) return;
      const saved: Make = k;
      box.construct(k, []);
      try { box.construct(saved, []); } catch (e) { log += e.name; }
      try { box.construct(k := Make, []); } catch (e) { log += e.name; }
    }
    run(First); log;
  `)).toBe('gogfTypeErrorgoTypeError');
});

test.each([
  ['T', 'Make'],
  ['T & object', 'Make'],
  ['Make | T', 'Make'],
  ['new () => T', 'R'],
])('a guard using %s closes the selected view at each read', (guard, tight) => {
  expect(evaluated(`
    class R {} type Make = new () => R;
    const r = Reflect.construct; let calls = 0; let log = "";
    function Body() { calls++; return {}; }
    function capture<T: type>(k: any) {
      if (!(k is ${guard})) return;
      try { new k(); } catch (e) { log += e.name; }
      return r.bind(null, k);
    }
    const check = capture.<${tight}>(Body);
    const allow = capture.<object>(Body);
    function invoke<T: type>(f: any) {
      try { f([]); log += "ok"; } catch (e) { log += e.name; }
    }
    invoke.<R>(allow); invoke.<object>(check); invoke.<R>(allow);
    [log, calls].join(",");
  `)).toBe('TypeErrorokTypeErrorok,5');
});

test('a converted bound argument closes the generic contract before the frame exits', () => {
  expect(evaluated(`
    class R {} type Make = new () => R;
    const r = Reflect.construct; let calls = 0;
    function Body() { calls++; return {}; }
    function capture<T: type>(k: any) { return r.bind(null, k := T); }
    const construct = capture.<Make>(Body);
    let result = "ok"; try { construct([]); } catch (e) { result = e.name; }
    [result, calls].join(",");
  `)).toBe('TypeError,1');
});

const resultProbe = (setup: string, expression: string): string => evaluated(`
  class R {} type Make = new () => R;
  let calls = 0; const r = Reflect.construct;
  function Body() { calls++; return {}; }
  function use(k: Make) {
    ${setup}
    let result = "ok"; try { ${expression}; } catch (e) { result = e.name; }
    return result + "," + calls;
  }
  use(Body);
`);

test.each([
  ['declared tuple', 'const list: [Make, any] = [k, []];', 'TypeError,1'],
  ['declared tuple after an ordinary write', 'const list: [Make, any] = [k, []]; list[0] = Body;', 'TypeError,1'],
  ['declared accessor result', 'const list = { length: 2, get 0(): Make { return k; }, 1: [] };', 'TypeError,1'],
  ['erased getter result', 'const list = { length: 2, get 0(): any { return k; }, 1: [] };', 'ok,1'],
  ['erased tuple slot', 'const list: [any, any] = [k, []];', 'ok,1'],
  ['untyped array', 'const list: any = [k, []];', 'ok,1'],
  ['inferred untyped array', 'const list = [k, []];', 'ok,1'],
  ['read then stored in an erased array', 'const pair: [Make, any] = [k, []]; const list: any = [pair[0], []];', 'ok,1'],
  ['ordinary array-like data', 'const list: any = { length: 2, 0: k, 1: [] };', 'ok,1'],
  ['replaced array property', 'const list: any = [k, []]; list[0] = Body;', 'ok,1'],
])('array-like argument evidence comes from the %s', (_name, setup, expected) => {
  expect(resultProbe(setup, 'Reflect.apply(r, null, list)')).toBe(expected);
});

test('capturing one view does not stamp another occurrence of the same constructor', () => {
  expect(evaluated(`
    class R {} type Make = new () => R; let calls = 0;
    function Body() { calls++; return {}; }
    const r = Reflect.construct;
    function capture(k: Make) { return r.bind(null, k); }
    function use(k: Make) {
      const typed = capture(k); const raw: any = k; const erased = r.bind(null, raw);
      function outcome(fn) { try { fn([]); return "ok"; } catch (e) { return e.name; } }
      return [k === raw, outcome(typed), outcome(erased), outcome(typed), calls].join(",");
    }
    use(Body);
  `)).toBe('true,TypeError,ok,TypeError,3');
});

test('bound arguments retain the defining predicate environment across later calls', () => {
  expect(evaluated(`
    let calls = 0; function Body(n) { calls++; return {}; }
    function capture(limit: number) {
      type Make = { new(n: number): object where n > limit };
      function bind(k: Make) { return Reflect.construct.bind(null, k); }
      return bind(Body);
    }
    const low = capture(0), high = capture(10);
    function attempt(fn) { try { fn([5]); return "ok"; } catch (e) { return e.name; } }
    [attempt(low), attempt(high), attempt(low), calls].join(",");
  `)).toBe('ok,TypeError,ok,2');
});

test('the alternate newTarget is validated before the inner list and only changes the result obligation', () => {
  expect(evaluated(`
    class Other {} type Make = { new(n: number): object where n > 0 where return.ok };
    let log = "";
    function Body() { log += new.target === Other ? "o" : "b"; return { get ok() { log += "r"; return false; } }; }
    function run(k: Make, n, target) {
      let args = { get length() { log += "l"; return 1; }, get 0() { log += "i"; return n; } };
      let list = { get length() { log += "L"; return 3; }, get 0(): Make { log += "K"; return k; },
        get 1() { log += "A"; return args; }, get 2() { log += "T"; return target; } };
      try { Reflect.apply(Reflect.construct, null, list); return log; } catch (e) { return log + ":" + e.name; }
    }
    let a = run(Body, 1, {}); log = ""; let b = run(Body, -1, Other); log = "";
    let c = run(Body, 1, Other); log = ""; [a, b, c, run(Body, 1, Body)].join("|");
  `)).toBe('LKAT:TypeError|LKATli:TypeError|LKATlio|LKATlibr:TypeError');
});

test('outer argument-list access captures each value once before later indices can replace the target', () => {
  expect(evaluated(`
    class R {} type Make = new () => R; let log = "";
    function Original() { log += "O"; return {}; } function Other() { log += "X"; return new R(); }
    function run(k: Make) {
      let list = { get length() { log += "L"; return 2; }, get 0(): Make { log += "K"; return k; },
        get 1() { log += "A"; k = Other; return []; } };
      try { Reflect.apply(Reflect.construct, null, list); } catch (e) { log += e.name; }
    }
    run(Original); log;
  `)).toBe('LKAOTypeError');
});

test('throwing list getters and result getters retain their original exceptions', () => {
  expect(evaluated(`
    type Make = { new(): object where return.ok }; const sentinel = new TypeError("original");
    let log = ""; function Body() { log += "b"; return { get ok() { log += "r"; throw sentinel; } }; }
    function run(k: Make) {
      let list = { get length() { log += "l"; return 2; }, get 0(): Make { log += "k"; return k; },
        get 1() { log += "x"; throw sentinel; } };
      try { Reflect.apply(Reflect.construct, null, list); } catch (e) { log += (e === sentinel); }
      try { Reflect.construct.call(null, k, []); } catch (e) { log += (e === sentinel); }
    }
    run(Body); log;
  `)).toBe('lkxtruebrtrue');
});

test('a replacement function and a user-written lookalike receive ordinary values', () => {
  expect(evaluated(`
    class R {} type Make = new () => R;
    let log = ""; function Body() { log += "b"; return {}; }
    const original = Reflect.construct;
    function use(k: Make) {
      let fake = { call(receiver, x, args) { log += "f"; return {}; } };
      Reflect.construct = function(x, args) { log += (x === Body); return {}; };
      fake.call(null, k, []); Reflect.construct.call(null, k, []);
      try { original.call(null, k, []); } catch (e) { log += e.name; }
    }
    use(Body); log;
  `)).toBe('ftruebTypeError');
});

test('fresh arguments preserve just the element used at this occurrence', () => {
  expect(resultProbe('', 'Reflect.apply(r, null, {0: k, 1: [], length: 2})')).toBe('TypeError,1');
  expect(resultProbe('const raw: any = k;', 'Reflect.apply(r, null, [raw, []])')).toBe('ok,1');
  expect(resultProbe('', 'Reflect.apply(r, null, {0: k, 0: Body, 1: [], length: 2})')).toBe('ok,1');
  expect(resultProbe('', `Reflect.apply(r, null, {
    0: k, 1: [], get length() { this[0] = Body; return 2; }
  })`)).toBe('ok,1');
  expect(resultProbe('', `Reflect.apply(r, null, {
    0: k, 1: [], get length() { delete this[0]; this[0] = Body; return 2; }
  })`)).toBe('ok,1');
});

test('declared class slots and getter results can supply the operand independently of the list expression', () => {
  expect(resultProbe(`
    class List { 0: Make; constructor(c: Make) { this[0] = c; } get 1() { return []; } get length() { return 2; } }
    const list = new List(k);
  `, 'Reflect.apply(r, null, list)')).toBe('TypeError,1');
  expect(resultProbe('const list = Object.create({ get 0(): Make { return k; }, 1: [], length: 2 });',
    'Reflect.apply(r, null, list)')).toBe('TypeError,1');
  expect(resultProbe('const list = new Proxy([k, []], { get(t, p) { return Reflect.get(t, p); } });',
    'Reflect.apply(r, null, list)')).toBe('ok,1');
});

test('a proxy trap controls the call it receives and revocation stops a captured adapter', () => {
  expect(resultProbe('const fn = new Proxy(r, { apply(t, receiver, args) { return {}; } });',
    'fn.call(null, k, [])')).toBe('ok,0');
  expect(resultProbe('const proxy = Proxy.revocable(r, {}); const fn = proxy.proxy.bind(null, k); proxy.revoke();',
    'fn([])')).toBe('TypeError,0');
});

test('only the target view supplies the argument and result obligations', () => {
  expect(evaluated(`
    class R {} class S {} let calls = 0; function Body() { calls++; return new R(); }
    type A = new() => R; type B = new() => S;
    function run(a: A, b: B) {
      const r = Reflect.construct; const p: [A, any, B] = [a, [], b];
      const x = Reflect.apply(r, null, p);
      let y = "ok"; try { r.call(null, b, [], a); } catch (e) { y = e.name; }
      return [a === b, x instanceof R, y, calls].join(",");
    }
    run(Body, Body);
  `)).toBe('true,true,TypeError,2');
});

test('native reference decay keeps unrelated argument occurrences and never grants a writable location', () => {
  expect(resultProbe('let receiver: any = null;', 'r.call(ref receiver, k, [])')).toBe('TypeError,1');
  expect(resultProbe('let receiver: any = null;', 'r.bind(ref receiver, k)([])')).toBe('TypeError,1');
  expect(resultProbe('let raw: any = k;', 'r.call(null, ref raw, [])')).toBe('ok,1');
  expect(evaluated(`
    let n: uint8 = 1; let calls = 0; class Body { constructor(ref x: uint8) { calls++; x = 3; } }
    type Make = new(ref x: uint8) => object;
    function run(k: Make) { try { Reflect.construct.call(null, k, [n]); } catch (e) { return e.name; } }
    [run(Body), n, calls].join(",");
  `)).toBe('TypeError,1,0');
});

test('changing only a literal field attribute preserves the contribution and supplying a value retires it', () => {
  const applyWith = (definitions: string) => resultProbe('', `Reflect.apply(r, null, {
    0: k, 1: [], get length() { ${definitions} return 2; }
  })`);
  expect(applyWith('Object.defineProperty(this, "0", { enumerable: false });')).toBe('TypeError,1');
  expect(applyWith('Object.freeze(this);')).toBe('TypeError,1');
  expect(applyWith('Object.freeze(this); Object.defineProperty(this, "0", { value: k });')).toBe('ok,1');
});

test('a checked structural list supplies its declared first slot, including an explicitly erased slot', () => {
  expect(resultProbe('function go(list: {0: Make, 1: any, length: number}) { return Reflect.apply(r, null, list); }',
    'go({0: Body, 1: [], length: 2})')).toBe('TypeError,1');
  expect(resultProbe('function go(list: {readonly 0: any, 1: any, length: number}) { return Reflect.apply(r, null, list); }',
    'go({get 0(): Make { return k; }, 1: [], length: 2})')).toBe('ok,1');
});

test('an erased writable list slot still requires a setter on a fresh accessor', () => {
  expect(observeScript(`
    class R {} type Make = new () => R;
    function go(list: {0: any, 1: any, length: number}) { return Reflect.apply(Reflect.construct, null, list); }
    function use(k: Make) { go({get 0(): Make { return k; }, 1: [], length: 2}); }
  `)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' } });
});

test('the adapters keep ordinary argument order and identity with runtime types disabled', () => {
  const read = observeScript(`
    let log = ""; function Body(arg) { log += arg; return item; } const item = {};
    const bound = Reflect.construct.bind(null, Body);
    const result = Reflect.apply(bound, null, {get length() { log += "L"; return 1; },
      get 0() { log += "K"; return ["B"]; }});
    [result === item, log].join(",");
  `, 'disabled').completion;
  expect(read.Type).toBe('normal');
  expect((read.Value instanceof JSStringValue ? read.Value.stringValue() : undefined)).toBe('true,LKB');
});

test.each([
  ['direct', 'get()'],
  ['call', 'get.call(null)'],
  ['bound', 'get.bind(null)()'],
  ['apply with no list', 'get.apply(null)'],
  ['apply with a list', 'get.apply(null, [])'],
  ['reflective apply', 'Reflect.apply(get, null, [])'],
  ['nested adapters', 'Function.prototype.call.call(Reflect.apply, null, get, null, [])'],
])('%s returns the checked constructor occurrence supplied by the invoked factory', (_, invoke) => {
  for (const [returns, expected] of [['Make', 'TypeError'], ['any', 'ok']]) {
    expect(evaluated(`
      class R {} type Make = new () => R; let log = "";
      function Body() { log += "b"; return {}; }
      function use(k: Make) {
        function get(): ${returns} { log += "f"; return k; }
        try { Reflect.construct(${invoke}, []); return log + ":ok"; }
        catch (e) { return log + ":" + e.name; }
      } use(Body);
    `)).toBe('fb:' + expected);
  }
});

test('forwarded overloads choose their own entry and result before and after one construction', () => {
  expect(evaluated(`
    type Make = { new(n: number): { n: number } where n > 0; new(s: string): { s: string } };
    let calls = 0; let produced;
    function Body(x) { calls++; return produced; }
    function run(k: Make, x) {
      try { Reflect.construct.call(null, k, [x]); return "ok"; } catch (e) { return e.name; }
    }
    produced = {s:"v"}; const a = run(Body, -1), b = run(Body, 1), c = run(Body, "v");
    produced = {n:1}; const d = run(Body, 1), e = run(Body, "v");
    [a,b,c,d,e,calls].join(",");
  `)).toBe('TypeError,TypeError,ok,ok,TypeError,4');
});

test('the indexed Get uses the actual inherited or proxy-supplied slot', () => {
  const proto = 'const parent: {0: Make, 1: any, length: number} = {0: Body, 1: [], length: 2};';
  expect(resultProbe(proto + 'const list = Object.create(parent);', 'Reflect.apply(r, null, list)')).toBe('TypeError,1');
  expect(resultProbe(proto + 'const list = Object.create(parent); Object.defineProperty(list, "0", {value: Body});',
    'Reflect.apply(r, null, list)')).toBe('ok,1');
  expect(resultProbe('const pair: [Make, any] = [k, []]; const list = new Proxy(pair, {});',
    'Reflect.apply(r, null, list)')).toBe('TypeError,1');
  expect(resultProbe(proto + 'const list = new Proxy(parent, {get(t, p) { return Reflect.get(t, p); }});',
    'Reflect.apply(r, null, list)')).toBe('TypeError,1');
});

test('a proxy get trap supplies only its checked return or an independently enforced property contract', () => {
  expect(resultProbe(`
    const pair = { get 0(): Make { return k; }, 1: [], length: 2 };
    const list = new Proxy(pair, {get(t, key) { return Reflect.get(t, key); }});
  `, 'Reflect.apply(r, null, list)')).toBe('ok,1');
  expect(resultProbe(`
    function targetSlot(): Make { return k; }
    let reads = 0;
    const list = new Proxy({0: Body, 1: [], length: 2}, {
      get get() { reads++; return reads === 2 ? targetSlot : Reflect.get; }
    });
  `, 'Reflect.apply(r, null, list)')).toBe('TypeError,1');
});

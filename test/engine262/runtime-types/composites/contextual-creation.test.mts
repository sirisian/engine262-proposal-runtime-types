import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, observeScript } from '../harness.mts';

// #sec-composite-arg, #sec-composite-typeobject-call. Test both the actual
// stored width and identity. A successful read alone cannot distinguish
// number(7) from uint8(7), or a new value from the original result.
const small = 'interface I { x: uint8; } type K = Composite.<I>; ';
const wide = 'type K = Composite.<{ x: uint64 }>; ';
const create = 'Composite({ x: 300 })';
const large = 'Composite({ x: 9007199254740993 })';
const check = `String(Reflect.typeOf(k.x) === uint8) + ":" + k.x + ":" + (k === Composite.<I>({x: 44}));`;

test.each([
  `const k: K = ${create};`,
  `let k: K = Composite.<I>({x: 1}); k = ${create};`,
  `const k: K = (0, true ? (${create}) : Composite({x: 1}));`,
  `function f(): K { return ${create}; } const k = f();`,
  `const f: () => K = () => ${create}; const k = f();`,
  `function f(p: K) { return p; } const k = f(${create});`,
  `function f(p: K) { return p; } const k = f(p: ${create});`,
  `function f(p: K = ${create}) { return p; } const k = f();`,
  `class C { p: K = ${create}; } const k = new C().p;`,
  `const o: { p: K } = { p: ${create} }; const k = o.p;`,
  `const a: [].<K> = [${create}]; const k = a[0];`,
  `const a: [K] = [${create}]; const k = a[0];`,
  `const a = (Composite); const b = a; const k: K = (b)({x: 300});`,
])('the destination determines the new key at %s', (body) => {
  expect(evaluated(small + body + check)).toBe('true:44:true');
});

test('a unique construction survives disjoint alternatives and equivalent spellings', () => {
  for (const type of ['K | null', 'null | K', 'K | Composite.<{ x: uint8 }>']) {
    expect(evaluated(`${small} const k: ${type} = ${create}; String(k?.x);`)).toBe('44');
  }
  expect(evaluated(`type P = Composite.<{x?: uint8 = 3}>;
    const k: null | P = Composite({}); String(k?.x);`)).toBe('3');
});

test.each([
  'K | Composite.<{ x: uint16 }>', 'Composite.<{ x: uint16 }> | K', 'K | Composite.<{ y: uint8 }>',
  'Composite.<{ x?: uint8 = 3 }> | Composite.<{ x?: uint8 = 4 }>',
])('neither field names, defaults nor arm order select a destination for %s', (type) => {
  const source = type.includes('?') ? '{}' : '{x: 1}';
  expect(observeScript(`${small} const k: ${type} = Composite(${source});`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('competing overloads cannot manufacture a parameter context from the source', () => {
  expect(observeScript(`${small} function f(k: K) { return k; }
    function f(k: Composite.<{x: uint16}>) { return k; } f(Composite({x: 1}));`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
});

test('top, any and an absent context retain ordinary Number fields', () => {
  for (const annotation of ['', ': K | Composite', ': any', ': Composite']) {
    expect(evaluated(`${small} const k${annotation} = ${create}; String(Reflect.typeOf(k.x) === number);`)).toBe('true');
  }
  expectStaticTypeError(`${small} const prior = Composite({x: 1}); const k: K = prior;`);
});

test('explicit applications and saved specializations have priority over the consumer', () => {
  expectStaticTypeError(`${wide} const k: K = Composite.<{x: uint8}>({x: 1});`);
  expectStaticTypeError(`${wide} const C = Composite.<{x: uint8}>; const k: K = C({x: 1});`);
});

test('typed collections supply the same shape on insert, lookup and membership', () => {
  expect(evaluated(`${wide} const m = new Map.<K, string>(); const s = new Set.<K>();
    m.set(${large}, "hit"); s.add(${large});
    const key = Composite.<{x: uint64}>({x: 9007199254740993});
    String(m.get(key)) + ":" + m.has(${large}) + ":" + s.has(key) + ":" + s.has(${large})
      + ":" + m.has(Composite({x: 9007199254740992}));`)).toBe('hit:true:true:true:false');
});

test('nested calls, ordinary fresh records, sequences and index signatures keep exact literals', () => {
  expect(evaluated(`const k: Composite.<{ y: {x: uint64}, v: [uint64, decimal128] }> =
    Composite({ y: ${large}, v: [9007199254740993, 0.1] });
    String(k.y.x) + ":" + String(k.v[0]) + ":" + String(k.v[1]);`)).toBe('9007199254740993:9007199254740993:0.1');
  expect(evaluated(`const k: Composite.<{[name: string]: uint64}> = ${large}; String(k.x);`)).toBe('9007199254740993');
  expect(evaluated(`const k: Composite.<{y: {x: uint64}}> = Composite({y: {x: 9007199254740993}}); String(k.y.x);`))
    .toBe('9007199254740993');
});

test('one generic call site reads the actual member, tuple position or whole shape each time', () => {
  for (const callee of ['Composite', 'Composite.<{x: T}>', 'C']) {
    expect(evaluated(`function f<T: type>(): Composite.<{x: T}> {
      const C = Composite.<{x: T}>; return ${callee}({x: 9007199254740993});
    } String(f.<uint64>().x) + ":" + String(f.<uint8>().x);`)).toBe('9007199254740993:1');
  }
  expect(evaluated(`function f<T: type>(): Composite.<T> { return ${large}; }
    String(f.<{x: uint64}>().x) + ":" + String(f.<{x: uint8}>().x);`)).toBe('9007199254740993:1');
  expect(evaluated(`function f<T: type>(): Composite.<[T]> { return Composite([9007199254740993]); }
    String(f.<uint64>()[0]) + ":" + String(f.<uint8>()[0]);`)).toBe('9007199254740993:1');
  expect(evaluated(`interface G<T: type> { x: T; n?: T = 7; }
    function f<T: type>(): Composite.<G.<T>> { return Composite({x: 2**53 + 1}); }
    const k = f.<uint64>(); String(k.x) + ":" + k.n;`)).toBe('9007199254740993:7');
});

test('typed arithmetic keeps its own rounding and abrupt completions', () => {
  expect(evaluated(`const k: Composite.<{a: uint64, b: rational64, c: decimal128, d: float32}> =
    Composite({a: 2**53 + 1, b: 1/3, c: 0.1, d: 16777217.0000000001});
    String(k.a) + ":" + String(k.b) + ":" + String(k.c) + ":" + String(k.d);`)).toBe('9007199254740993:1/3:0.1:16777218');
  expect(evaluated(`function f<T: type>(): Composite.<{x: T}> { return Composite({x: 0.1}); }
    String(f.<decimal128>().x) + ":" + String(f.<rational64>().x);`)).toBe('0.1:1/10');
  for (const call of ['Composite', 'Composite.<{x: decimal128}>']) {
    expectThrownKind(`const k: Composite.<{x: decimal128}> = ${call}({x: 1 / 0});`, 'RangeError');
  }
});

test('only the selected constant is read at the destination, with its effects once', () => {
  expect(evaluated(`${wide} let n = 0; const k: K = Composite({x: ++n === 1 ? (n++, 9007199254740993) : 0});
    String(n) + ":" + k.x;`)).toBe('2:9007199254740993');
  expect(evaluated(`${wide} const a = 9007199254740993; const k: K = Composite({x: a}); String(k.x);`))
    .toBe('9007199254740993');
});

test('an own annotation, a stored Number, a stored source and a getter retain their values', () => {
  for (const source of ['{(x: number): 9007199254740993}', '{x: n}', 'saved', '{get x() { return 9007199254740993; }}']) {
    expect(evaluated(`${wide} let n = 9007199254740993; const saved = {x: 9007199254740993};
      const k: K = Composite(${source}); String(k.x);`)).toBe('9007199254740992');
  }
  expectStaticTypeError(`${wide} const k: K = Composite({(x: uint8): 300});`);
  expectStaticTypeError('Composite.<{x: uint64}>({(x: uint8): 300});');
});

test('the actual callee wins over its spelling and a const alias uses its declaration scope', () => {
  expect(evaluated(`${wide} const f = Composite;
    function run(Composite) { const k: K = ${large}; return k; }
    String(run(v => f({x: uint64(7)})).x);`)).toBe('7');
  expect(evaluated(`${wide} const f = Composite;
    function run(Composite) { const k: K = f({x: 9007199254740993}); return k; }
    String(run(() => 1).x);`)).toBe('9007199254740993');
  expectThrownKind(`${wide} let make = Composite; const k: K = make({x: 1});`, 'TypeError');
  expectThrownKind(`${wide} const holder = {make: Composite}; const k: K = holder.make({x: 1});`, 'TypeError');
});

test('a replacement sees ordinary input, and a later write cannot change the captured function', () => {
  for (const replace of ['globalThis.Composite = f;', 'Object.defineProperty(globalThis, "Composite", {value: f});']) {
    expect(evaluated(`${wide} const real = Composite; let seen;
      const f = o => { seen = String(o.x); return real({x: uint64(7)}); };
      ${replace} const k: K = ${large}; String(seen) + ":" + k.x;`)).toBe('9007199254740992:7');
  }
  expect(evaluated(`${wide} const k: K = Composite({x: 9007199254740993}, globalThis.Composite = () => 0);
    String(k.x);`)).toBe('9007199254740993');
});

test('the first source gets the context, with normal spread, argument and getter order', () => {
  expect(evaluated(`${wide} let n = 0; const k: K = Composite(...[{x: 9007199254740993}], n++);
    String(k.x) + ":" + n;`)).toBe('9007199254740993:1');
  expect(evaluated(`${small} let log = "";
    function src() { log += "s"; return {get x() { log += "x"; return 300; }}; }
    const k: K = Composite(src(), log += "a"); String(k.x) + ":" + log;`)).toBe('44:sax');
  expectThrownKind(`${small} const k: K = Composite(source: {x: 1});`, 'TypeError');
});

test('new values get defaults while a compatible frozen source keeps omissions and extras', () => {
  const p = 'type P = Composite.<{x: uint8, page?: uint8 = 9}>; ';
  expect(evaluated(`${p} const k: P = Composite({x: 1});
    String(k === Composite.<{x: uint8, page?: uint8 = 9}>({x: 1, page: 9}));`)).toBe('true');
  expect(evaluated(`${p} const old = Composite({x: uint8(1), y: true});
    const k: P = Composite(old); String(k === old) + ":" + ("page" in k) + ":" + ("y" in k);`)).toBe('true:false:true');
  expectThrownKind(`${small} const old = Composite({x: 1}); const k: K = Composite(old);`, 'TypeError');
});

test('a ref is read at the original evaluation point and never retained by the key', () => {
  const p = small + 'let a: [].<uint8> = [9]; let ref r = a[0]; ';
  expect(evaluated(`${p} const k: K = Composite({x: r}, a.reserve(64)); String(k.x);`)).toBe('9');
  expectThrownKind(`${p} a.reserve(64); const k: K = Composite({x: r});`, 'TypeError');
  expectThrownKind(`${p} const k: K = Composite({get x() { return r; }}, a.reserve(64));`, 'TypeError');
});

test('source checks and the frozen result retain their separate failure phases', () => {
  expect(observeScript(`${small} let s: string = ""; const k: K = Composite(s);`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
  expect(observeScript(`${small} const k: K = ${create}; k.x = 8;`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_READONLY_STORE' } });
  for (const source of ['{}', '{x: 1, z: 2}', '{x: "bad"}']) {
    expectStaticTypeError(`${small} const k: K = Composite(${source});`);
    expect(observeScript(`${small} const input:any=${source}; const k: K = Composite(input);`))
      .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  }
  expect(observeScript(`${small} const k: K = Composite(null);`)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('a written application through a lexical alias still supplies its own shape', () => {
  expect(evaluated(`const make = Composite;
    const k = make.<{x: uint64}>({x: 9007199254740993}); String(k.x);`)).toBe('9007199254740993');
  expect(evaluated(`const make = Composite; const C = make.<{x: uint64}>;
    const k = C({x: 9007199254740993}); String(k.x);`)).toBe('9007199254740993');
  expectStaticTypeError(`${wide} const make = Composite; const k: K = make.<{x: uint8}>({x: 1});`);
});

test('generic arithmetic uses the resolved operators when the exact fold cannot produce a value', () => {
  for (const type of ['decimal128', 'rational64']) {
    expectThrownKind(`function f<T: type>(): Composite.<{x: T}> { return Composite({x: 1 / 0}); }
      f.<${type}>();`, 'RangeError');
  }
  expectThrownKind(`function f<T: type>(): Composite.<{x: T}> { return Composite({x: 1 % 0}); }
    f.<decimal128>();`, 'RangeError');
});

test('a spread preserves evaluation and supplies context only at established positions', () => {
  expect(evaluated(`${wide} const more = [1]; const k: K = Composite(...[{x: 9007199254740993}], ...more);
    String(k.x);`)).toBe('9007199254740993');
  expect(evaluated(`let n = 0; const k: Composite.<[uint64, uint64]> =
    Composite([9007199254740993, ...(n++, []), 9007199254740993]);
    String(n) + ":" + String(k[0]) + ":" + String(k[1]);`)).toBe('1:9007199254740993:9007199254740993');
  expect(evaluated(`${wide} let n = 0; const k: K = Composite({[(n++, "x")]: 9007199254740993});
    String(n) + ":" + String(k.x);`)).toBe('1:9007199254740993');
});

test('a replaced outer call supplies no context to a nested intrinsic', () => {
  expect(evaluated(`type Key = Composite.<{d: {x: uint64}}>;
    const make = Composite; let seen;
    Object.defineProperty(globalThis, "Composite", {value: o => {
      seen = String(o.d.x); return make({d: make({x: uint64(7)})});
    }});
    const k: Key = Composite({d: make({x: 9007199254740993})}); String(seen);`)).toBe('9007199254740992');
});

test('direct eval respects both a local shadow and the ordinary global binding', () => {
  expect(evaluated(`function f(Composite) { return eval('Composite("hello")'); } String(f(x => x));`)).toBe('hello');
  expect(evaluated(`eval('0'); const k = Composite.<{x: uint64}>({x: 9007199254740993}); String(k.x);`))
    .toBe('9007199254740993');
});

test('shorthand reads a named constant at the member type and a mutable binding at its value', () => {
  expect(evaluated(`${wide} const x = 9007199254740993; const k: K = Composite({x}); String(k.x);`)).toBe('9007199254740993');
  expect(evaluated(`${wide} let x = 9007199254740993; const k: K = Composite({x}); String(k.x);`)).toBe('9007199254740992');
  expect(evaluated(`${wide} let reads = 0; const obj = {get x(){reads++; return 7;}};
    let ref x = obj.x; const k: K = Composite({x}); String(reads) + ":" + k.x;`)).toBe('1:7');
});

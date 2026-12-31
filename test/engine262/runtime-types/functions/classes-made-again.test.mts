import { describe, expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/**
 * #sec-dependent-result-instantiation: a class that lies in a function is made
 * anew by each call. A type that is worked out names it by its declaration and
 * its type arguments, so an instance is what the type says whichever call made
 * its class, and wherever the value has been in between.
 */
const forms: readonly (readonly [string, string])[] = [
  ['direct', 'return mk();'],
  ['const', 'const r = mk(); return r;'],
  ['object member', 'return { r: mk() }.r;'],
  ['object spread, member', 'return { ...{ r: mk() } }.r;'],
  ['object spread, destructure', 'const { r } = { ...{ r: mk() } }; return r;'],
  ['object spread, destructure assignment', 'let r; ({ r } = { ...{ r: mk() } }); return r;'],
  ['object spread, nested destructure', 'const { q: { r } } = { q: { ...{ r: mk() } } }; return r;'],
  ['object spread, rest', 'const { ...o } = { ...{ r: mk() } }; return o.r;'],
  ['object spread, renamed', 'const { r: s } = { ...{ r: mk() } }; return s;'],
  ['object spread, default', 'const { r = null } = { ...{ r: mk() } }; return r;'],
  ['array destructure', 'const [r] = [mk()]; return r;'],
  ['array spread, destructure', 'const [r] = [...[mk()]]; return r;'],
  ['array rest', 'const [...a] = [mk()]; return a[0];'],
  ['conditional', 'return f ? mk() : mk();'],
  ['comma', 'return (0, mk());'],
  ['for of', 'for (const r of [mk()]) return r;'],
  ['for of destructure', 'for (const { r } of [{ r: mk() }]) return r;'],
  ['for of spread destructure', 'for (const { r } of [{ ...{ r: mk() } }]) return r;'],
  ['map', 'return [mk()].map((y) => y)[0];'],
  ['Map', 'return new Map([[1, mk()]]).get(1);'],
  ['closure', 'const g = () => mk(); return g();'],
  ['closure param', 'const g = (y) => y; return g(mk());'],
  ['closure destructured param', 'const g = ({ r }) => r; return g({ r: mk() });'],
  ['closure destructured param spread', 'const g = ({ r }) => r; return g({ ...{ r: mk() } });'],
  ['getter', 'return { get r() { return mk(); } }.r;'],
  ['method', 'return { r() { return mk(); } }.r();'],
  ['class field', 'class H { r = mk(); } return new H().r;'],
  ['static field', 'class H { static r = mk(); } return H.r;'],
  ['match', 'return match (mk()) { when const r: r; };'],
  ['match object', 'return match ({ r: mk() }) { when { r: const s }: s; default: null; };'],
  ['do', 'return do { mk(); };'],
  ['try', 'try { return mk(); } finally { }'],
  ['default parameter', 'const g = (y = mk()) => y; return g();'],
  ['Object.assign', 'return Object.assign({}, { r: mk() }).r;'],
  ['Object.assign destructure', 'const { r } = Object.assign({}, { r: mk() }); return r;'],
  ['let reassigned', 'let r = null; r = mk(); return r;'],
  ['var', 'var r = mk(); return r;'],
  ['array push', 'const a = []; a.push(mk()); return a[0];'],
  ['Object.values', 'return Object.values({ r: mk() })[0];'],
  ['optional', 'return { r: mk() }?.r;'],
  ['destructure via const', 'const o = { ...{ r: mk() } }; const { r } = o; return r;'],
  ['destructure two', 'const { r, s } = { ...{ r: mk() }, s: 1 }; return r;'],
  ['destructure beside', 'const { r } = { r: mk(), ...{ s: 1 } }; return r;'],
  ['pipeline', 'return mk() |> %;'],
  ['object in array', 'const [{ r }] = [{ ...{ r: mk() } }]; return r;'],
  ['private field', 'class H { #p = mk(); get() { return this.#p; } } return new H().get();'],
  ['private static field', 'class H { static #p = mk(); static get() { return H.#p; } } return H.get();'],
  ['auto accessor', 'class H { accessor p = mk(); } return new H().p;'],
  ['field set in constructor', 'class H { p; constructor() { this.p = mk(); } } return new H().p;'],
  ['field read by method', 'class H { p = mk(); m() { return this.p; } } return new H().m();'],
  ['inherited field', 'class A { p = mk(); } class H extends A { } return new H().p;'],
  ['super method', 'class A { m() { return mk(); } } class H extends A { m() { return super.m(); } } return new H().m();'],
  ['computed field', `class H { ['p'] = mk(); } return new H().p;`],
  ['static block', 'class H { static p; static { this.p = mk(); } } return H.p;'],
  ['field then const', 'class H { p = mk(); } const h = new H(); const r = h.p; return r;'],
  ['field destructured', 'class H { p = mk(); } const { p } = new H(); return p;'],
  ['two fields deep', 'class I { p = mk(); } class H { i = new I(); } return new H().i.p;'],
  ['generator next', 'function* g() { yield mk(); } return g().next().value;'],
  ['generator for of', 'function* g() { yield mk(); } for (const r of g()) return r;'],
  ['generator spread', 'function* g() { yield mk(); } return [...g()][0];'],
  ['generator return', 'function* g() { return mk(); } return g().next().value;'],
  ['array find', 'return [mk()].find((y) => true);'],
  ['array at', 'return [mk()].at(0);'],
  ['array pop', 'return [mk()].pop();'],
  ['array shift', 'return [mk()].shift();'],
  ['array slice', 'return [mk()].slice()[0];'],
  ['array concat', 'return [].concat([mk()])[0];'],
  ['array filter', 'return [mk()].filter((y) => true)[0];'],
  ['array reverse', 'return [mk()].reverse()[0];'],
  ['array toReversed', 'return [mk()].toReversed()[0];'],
  ['array flat', 'return [[mk()]].flat()[0];'],
  ['array flatMap', 'return [1].flatMap((n) => [mk()])[0];'],
  ['array map creates', 'return [1].map((n) => mk())[0];'],
  ['array reduce', 'return [mk()].reduce((a, b) => b);'],
  ['array forEach', 'let r = null; [mk()].forEach((y) => { r = y; }); return r;'],
  ['Array.from', 'return Array.from([mk()])[0];'],
  ['Array.of', 'return Array.of(mk())[0];'],
  ['array values', 'return [mk()].values().next().value;'],
  ['array entries', 'for (const [i, r] of [mk()].entries()) return r;'],
  ['array fill', 'return new Array(1).fill(mk())[0];'],
  ['Object.entries', 'return Object.entries({ r: mk() })[0][1];'],
  ['Object.fromEntries', `return Object.fromEntries([['r', mk()]]).r;`],
  ['Object.freeze', 'return Object.freeze({ r: mk() }).r;'],
  ['Object.create', 'return Object.create({ r: mk() }).r;'],
  ['Reflect.get', `return Reflect.get({ r: mk() }, 'r');`],
  ['Reflect.apply', 'return Reflect.apply(mk, undefined, []);'],
  ['call', 'return mk.call(undefined);'],
  ['apply', 'return mk.apply(undefined, []);'],
  ['bind', 'return mk.bind(undefined)();'],
  ['Set', 'return [...new Set([mk()])][0];'],
  ['Map forEach', 'let r = null; new Map([[1, mk()]]).forEach((y) => { r = y; }); return r;'],
  ['let', 'let r = mk(); return r;'],
  ['let captured', 'let r = mk(); const g = () => r; return g();'],
  ['const captured', 'const r = mk(); const g = () => r; return g();'],
  ['let nullish assign', 'let r = null; r ??= mk(); return r;'],
  ['member assign', 'const o = { r: null }; o.r = mk(); return o.r;'],
  ['member assign fresh', 'const o = {}; o.r = mk(); return o.r;'],
  ['assignment value', 'let r; return r = mk();'],
  ['assign destructure array', 'let r; [r] = [mk()]; return r;'],
  ['assign destructure object', 'let r; ({ r } = { r: mk() }); return r;'],
  ['catch', 'try { throw mk(); } catch (e) { return e; }'],
  ['switch', 'switch (1) { case 1: return mk(); }'],
  ['labelled', 'a: { return mk(); }'],
  ['if else', 'if (f) { return mk(); } else { return mk(); }'],
  ['rest parameter', 'const g = (...a) => a[0]; return g(mk());'],
  ['arguments', 'function g() { return arguments[0]; } return g(mk());'],
  ['typed any parameter', 'const g = (y: any) => y; return g(mk());'],
  ['generic identity', 'function id<T: type>(y: T): T { return y; } return id(mk());'],
  ['tagged template', 'function t(s, y) { return y; } return t`a${mk()}`;'],
  ['proxy get', 'return new Proxy({ r: mk() }, {}).r;'],
  ['getter in class', 'class H { get p() { return mk(); } } return new H().p;'],
  ['constructor returns it', 'class H { constructor() { return { r: mk() }; } } return new H().r;'],
  ['match all', 'return (match all (mk()) { when const r: r; })[0];'],
  ['match array', 'return match ([mk()]) { when [const r]: r; default: null; };'],
  ['match block', 'return match (mk()) { when const r: { r; } };'],
  ['match let', 'return match (mk()) { when let r: r; };'],
  ['match object rest', 'return match ({ r: mk() }) { when { ...const o }: o.r; default: null; };'],
  ['match when is', 'return match ({ r: mk() }) { when const o: o.r; };'],
  ['match default', 'return match (1) { default: mk(); };'],
  ['pipeline twice', 'return mk() |> [%] |> %[0];'],
  ['pipeline call', 'const g = (y) => y; return mk() |> g(%);'],
  ['do const', 'return do { const r = mk(); r; };'],
  ['do if', 'return do { if (f) { mk(); } else { mk(); } };'],
  ['is binding on any', 'const v: any = mk(); if (v is const r) return r; return null;'],
  ['nested spread', 'return { ...{ ...{ r: mk() } } }.r;'],
  ['spread of const', 'const o = { r: mk() }; const { r } = { ...o }; return r;'],
  ['array spread two', 'const [, r] = [1, ...[mk()]]; return r;'],
  ['Object.values const', 'const a = Object.values({ r: mk() }); return a[0];'],
  ['Object.values destructured', 'const [r] = Object.values({ r: mk() }); return r;'],
  ['Object.values for of', 'for (const r of Object.values({ r: mk() })) return r;'],
  ['whole array', 'return [mk()];'],
  ['whole object', 'return { r: mk() };'],
  ['whole instance', 'class H { p = mk(); } return new H();'],
  ['array of spread', 'return [...[mk()]];'],
  ['object of spread', 'return { ...{ r: mk() } };'],
  ['values whole', 'return Object.values({ r: mk() });'],
  ['closure returned', 'return () => mk();'],
  ['new inline', 'class Q { a: uint8 = 1; } const q = () => new Q(); class H { p = q(); } return new H().p;'],
  ['local factory in field', 'const k = make(); class H { p = k(); } return new H().p;'],
  ['local factory in match', 'const k = make(); return match (k()) { when const r: r; };'],
  ['sequence of factories', 'const a = make(), b = make(); class H { p = a(); q = b(); } return new H().q;'],
  ['union of factories', 'const a = make(), b = make(); class H { p = f ? a() : b(); } return new H().p;'],
  ['closure: const arrow in an object', 'const one = () => mk(); return { one };'],
  ['closure: let copy of the maker', 'let m = mk; return m;'],
  ['closure: array of makers', 'return [mk, mk];'],
  ['closure: arrow giving an array', 'return () => [mk()];'],
  ['closure: arrow giving an object', 'return () => ({ r: mk() });'],
  ['closure: arrow giving an arrow', 'return () => () => mk();'],
  ['closure: passes the maker on', 'return mk;'],
];

describe('an instance of a class of another function', () => {
  test.each(forms)('in checked code: %s', (_, body) => {
    for (const maker of ['() => new P()', '(): P => new P()']) {
      const make = `function make() { class P { a: uint8 = 1; } return ${maker}; } const mk = make(); `;
      for (const f of ['f: boolean', 'f']) expect(evaluated(`${make}function use(${f}) { ${body} } typeof use(true);`), f + maker).toMatch(/^(object|function)$/);
    }
  });

  test.each(forms)('in plain code: %s', (_, body) => {
    expect(evaluated(`function make() { class P { } return () => new P(); } const mk = make(); function use(f) { ${body} } typeof use(true);`)).toMatch(/^(object|function)$/);
  });
});

const box = 'function make(tag) { class Box { v: uint8 = 0; constructor(v: uint8) { this.v = v; } static tag = tag; } return (v: uint8) => new Box(v); } const a = make("a"), b = make("b"); const tagOf = (q: any) => q.constructor.tag; ';

test.each([
  ['a factory of arrays', 'function pool() { class Item { a: uint8 = 1; } return () => [new Item()]; } typeof pool()()[0];'],
  ['a factory of objects', 'function pool() { class Item { a: uint8 = 1; } return () => ({ item: new Item() }); } typeof pool()().item;'],
  ['a factory of factories', 'function pool() { class Item { a: uint8 = 1; } return () => () => new Item(); } typeof pool()()();'],
  ['a module pattern', 'const pool = (() => { class Item { a: uint8 = 1; } const create = (n: uint8) => new Item(); return { create }; })(); typeof pool.create(1);'],
  ['a factory that calls itself', 'function tree(depth: uint8) { class Node { a: uint8 = 1; } if (depth > 0) return tree(depth - 1); return new Node(); } typeof tree(3);'],
  ['a mixin', 'class Base { b: uint8 = 1; } function mixin(B: any) { return class extends B { m: uint8 = 2; }; } const M: any = mixin(Base); function use() { let r = new M(); return r; } typeof use();'],
  ['a class of a loop', 'const all: [].<any> = []; for (let i = 0; i < 2; i++) { class L { a: uint8 = 1; } const one = () => new L(); let r = one(); all.push(r); } typeof all[1];'],
  ['a class expression', 'function make() { const P = class { a: uint8 = 1; }; return () => new P(); } const mk = make(); function use() { let r = mk(); return r; } typeof use();'],
])('%s', (_, source) => expect(evaluated(source)).toBe('object'));

describe('values of two calls of one factory have one type', () => {
  test.each([
    ['an array', 'const l = [a(1)]; l.push(b(2)); let tags = ""; for (const p of l) tags += tagOf(p); tags;', 'ab'],
    ['a member', 'const o = { p: a(1) }; o.p = b(2); const p = o.p; tagOf(p);', 'b'],
    ['an element', 'const l = [a(1)]; l[0] = b(2); const p = l[0]; tagOf(p);', 'b'],
    ['a variable of a worked-out type', 'let p := a(1); p = b(2); tagOf(p);', 'b'],
    ['a variable that holds the factory', 'let make1 := a; make1 = b; tagOf(make1(1));', 'b'],
    ['a member that holds the factory', 'const o = { m: a }; o.m = b; const m = o.m; tagOf(m(1));', 'b'],
    ['two arguments of one type parameter', 'function last<T: type>(x: T, y: T): T { return y; } tagOf(last(a(1), b(2)));', 'b'],
    ['a field typed by a type parameter', 'class Cell<T: type> { x: T; constructor(x: T) { this.x = x; } } const c = new Cell(a(1)); c.x = b(2); tagOf(c.x);', 'b'],
    ['two applications of a generic class', 'class Cell<T: type> { x: T; constructor(x: T) { this.x = x; } } let c := new Cell(a(1)); c = new Cell(b(2)); tagOf(c.x);', 'b'],
  ])('%s', (_, use, tags) => expect(evaluated(`${box}${use}`)).toBe(tags));

  test('instanceof still tells them apart', () => {
    expect(evaluated(`${box}const A: any = a(1).constructor; String(a(2) instanceof A) + String(b(2) instanceof A);`)).toBe('truefalse');
  });
});

describe('what is no such instance is refused', () => {
  // The value gets there through an `any`, and is found where it is read.
  const local = 'const checked: uint8 = 1; function make() { class P { a: uint8 = 1; } return () => new P(); } const mk = make(); class P { a: uint8 = 2; } class Q { a: uint8 = 3; } function put(h: any, v: any) { h.p = v; } ';
  const read = (value: string): string => `${local}function use() { const o = { p: mk() }; put(o, ${value}); const p = o.p; return p; } use();`;
  test.each([
    ['an instance of a nearer class of that name', 'new P()'], ['an instance of an unrelated class', 'new Q()'], ['a plain object', '{ a: 1 }'], ['null', 'null'], ['a number', '1'],
    ['an object with its constructor', '{ constructor: mk().constructor, a: 1 }'],
  ])('%s', (_, value) => expectThrownKind(read(value), 'TypeError'));

  test('an instance is told by its prototype', () => {
    expect(evaluated(`${local}function use() { const o = { p: mk() }; put(o, mk()); const p = o.p; return p; } typeof use();`)).toBe('object');
    const plain = 'const checked: uint8 = 1; function make() { class P { } return () => new P(); } const mk = make(); class Q { } const q = mk(); ';
    for (const change of ['Object.defineProperty(q, "constructor", { value: Q });', 'Object.getPrototypeOf(q).constructor = Q;', 'delete Object.getPrototypeOf(q).constructor;']) {
      expect(evaluated(`${plain}${change} function use() { const o = { p: mk() }; o.p = q; const p = o.p; return p; } typeof use();`), change).toBe('object');
    }
  });

  test('a class that was made with another type argument', () => {
    const generic = 'const checked: uint8 = 1; function make<T: type>(v: T) { class P { x: T = v; } return () => new P(); } const s1 = make.<string>("a"), s2 = make.<string>("b"), n1 = make.<uint8>(1); function put(h: any, v: any) { h.p = v; } ';
    const kept = (first: string, value: string): string => `${generic}function use() { const o = { p: ${first} }; put(o, ${value}); const p = o.p; return p; } `;
    expect(evaluated(`${kept('s1()', 's2()')}use().x;`)).toBe('b');
    expectThrownKind(`${kept('s1()', 'n1()')}use();`, 'TypeError');
    expect(evaluated(`${kept('s1', 's2')}use()().x;`)).toBe('b');
    expectThrownKind(`${kept('s1', 'n1')}use();`, 'TypeError');
    expectThrownKind(`${kept('() => s1()', '() => n1()')}use();`, 'TypeError');
  });
});

describe('where one class is needed, it is that of the value', () => {
  test.each([
    ['a conversion', 'let q := a(1); q = 5; tagOf(q) + String(q.v);', 'a5'],
    ['a conversion, after another call of the factory', 'let q := b(1); const c = make("c"); q = 5; tagOf(q) + String(q.v);', 'b5'],
    ['a conversion, after a value of another call', 'let q := a(1); q = b(2); q = 5; tagOf(q);', 'a'],
    ['a type parameter as a value', 'function typeOf<T: type>(x: T) { return T; } String(typeOf(a(1)) === a(2).constructor) + String(typeOf(b(1)) === a(2).constructor);', 'truefalse'],
    ['a static member through a type parameter', 'function tag<T: type>(x: T): any { return T.tag; } tag(a(1)) + tag(b(1));', 'ab'],
    ['a new instance through a type parameter', 'function again<T: type>(x: T): any { return new T(7); } tagOf(again(a(1))) + tagOf(again(b(1)));', 'ab'],
    ['a conversion to a type parameter', 'function to<T: type>(x: T, y: any): any { const z: T = y; return z; } tagOf(to(b(1), 5));', 'b'],
    ['a type parameter from a list', 'function first<T: type>(xs: [].<T>): any { return new T(xs.length); } tagOf(first([b(1)]));', 'b'],
    ['a type parameter that nothing reads', 'function same<T: type>(x: T): T { return x; } tagOf(same(b(1)));', 'b'],
    ['a generic class', 'class Cell<T: type> { x: T; constructor(x: T) { this.x = x; } } const c = new Cell(b(1)); c.x = 5; tagOf(c.x);', 'b'],
  ])('%s', (_, use, tags) => expect(evaluated(`${box}${use}`)).toBe(tags));

  test('a type without a value has no class, and converts nothing', () => {
    expectThrownKind(`${box}function of(c: boolean) { return c ? a(1) : null; } let q := of(false); const five: any = 5; q = five;`, 'TypeError');
    expect(evaluated(`${box}function of(c: boolean) { return c ? a(1) : null; } let q := of(false); const other: any = b(2); q = other; tagOf(q);`)).toBe('b');
  });
});

describe('a written name keeps its exact meaning', () => {
  const both = 'function make() { class P { a: uint8 = 1; } return { create: () => new P(), take: (p: P) => p.a, is: (p: any) => p is P }; } const one = make(), two = make(); ';
  test('the class that is in scope', () => {
    expect(evaluated(`${both}String(one.is(one.create())) + String(one.is(two.create()));`)).toBe('truefalse');
    expect(evaluated(`${both}String(one.take(one.create()));`)).toBe('1');
    expectThrownKind(`${both}one.take(two.create());`, 'TypeError');
  });

  test('a class that was not made yet has no instances', () => {
    expectThrownKind('function f(v: any): any { return v is P; class P { a: uint8 = 1; } } f({});', 'ReferenceError');
  });

  test('an alias before and after its class', () => {
    for (const [before, after] of [['type A = Box; ', ''], ['', 'type A = Box; '], ['type A = G.<uint8>; ', ''], ['', 'type A = G.<uint8>; ']]) {
      const program = `function make(tag) { ${before}class Box { v: uint8 = 0; constructor(v: uint8) { this.v = v; } static tag = tag; } class G<T: type> { v: T; constructor(v: T) { this.v = v; } static tag = tag; } ${after}return (v: any): any => { const x: A = v; return x; }; }`;
      expect(evaluated(`${program} const a = make("a"), b = make("b"); a(1).constructor.tag + b(1).constructor.tag;`), before + after).toBe('ab');
    }
  });

  test('a class that only one evaluation can make is one class', () => {
    expectStaticTypeError('{ class P { a: uint8 = 1; } function mk() { return new P(); } const n: uint8 = mk(); }');
    expect(evaluated('{ class P { a: uint8 = 1; constructor(a: uint8) { this.a = a; } } function mk() { return new P(1); } let q := mk(); q = 5; globalThis.answer = q.a; } String(answer);')).toBe('5');
  });
});

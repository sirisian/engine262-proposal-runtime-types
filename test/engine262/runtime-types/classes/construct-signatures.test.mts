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

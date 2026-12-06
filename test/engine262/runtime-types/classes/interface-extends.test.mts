import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-interface-declaration-identity: an interface declaration extends the
 * types its `extends` list names. It has their members, it refines each one
 * that is an interface (#sec-issubtype), and a class that implements it
 * refines them too.
 */
const A = 'interface A { a: string; } ';
const B = `${A}interface B extends A { b: uint8; } `;
const refused = (source: string, rule: string): void => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const heritage = (source: string): void => refused(source, 'rt-interface-heritage');

test('a value and a class reach a base through extends, across two levels', () => {
  expect(evaluated(`${B}const v: B = { a: 'x', b: 1 }; function f(x: A) { return x.a; } f(v);`)).toBe('x');
  expect(evaluated(`${B}value class C implements B { a: string = 'x'; b: uint8 = 1; } function f(x: A) { return x.a; } f(new C());`)).toBe('x');
  expect(evaluated(`${B}interface C3 extends B { c: boolean; } value class K implements C3 { a: string = 'x'; b: uint8 = 1; c: boolean = true; } function f(x: A) { return x.a; } f(new K());`)).toBe('x');
  expect(evaluated(`${B}String(Reflect.isAssignable(B, A)) + String(Reflect.isAssignable(A, B));`)).toBe('truefalse');
});

test('the edge is one-way, and declaration identity is kept', () => {
  refused(`${B}value class L implements A { a: string = 'x'; } function g(x: B) { return x.b; } g(new L());`, 'rt-assignability');
  // The receiving position admits the public shape. Reflection still requires the declared edge.
  expect(evaluated(`${B}interface B2 extends A { b: uint8; }
    value class M implements B2 { a: string = 'x'; b: uint8 = 1; }
    function g(x: B) { return x.b; }
    String(g(new M())) + ',' + Reflect.isAssignable(M, B) + ',' + Reflect.isAssignable(M, B2);
  `)).toBe('1,false,true');
});

test('inherited members are members', () => {
  expect(evaluated(`${B}function h(c: B) { return c.a + String(c.b); } const v: B = { a: 'x', b: 2 }; h(v);`)).toBe('x2');
  refused(`${B}value class P implements B { b: uint8 = 1; }`, 'rt-implements-contract');
  expect(evaluated(`${B}function isB(v: any) { return v is B; } const w: B = { a: 'x', b: 1 }; String(isB(w)) + String(isB({ b: 1 }));`)).toBe('truefalse');
});

test('a redeclared member must satisfy the member it replaces', () => {
  const R = 'interface R { readonly n: uint8 | string; m(x: uint8): uint8 | string; w: uint8; o: uint8; } ';
  expect(observeScript(`${R}interface R1 extends R { readonly n: uint8; } 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
  expect(observeScript(`${R}interface R2 extends R { m(x: uint8 | string): uint8; } 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
  heritage(`${R}interface R3 extends R { w: uint16; }`);
  heritage(`${R}interface R4 extends R { m(x: 5): uint8; }`);
  heritage(`${R}interface R5 extends R { o?: uint8; }`);
});

test('two bases that supply one member give the one that satisfies the other', () => {
  const X = 'interface X1 { m(): uint8; } interface X2 { m(): uint8; } interface X3 { m(): string; } interface X4 { m(): uint8 | string; } ';
  expect(observeScript(`${X}interface Y1 extends X1, X2 {} 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
  expect(observeScript(`${X}interface Y4 extends X1, X4 {} interface Y5 extends X4, X1 {} 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
  heritage(`${X}interface Y2 extends X1, X3 {}`);
  expect(observeScript(`${X}interface Y3 extends X1, X3 { m(): never; } 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
});

test('a member that arrives by two paths is one member', () => {
  expect(evaluated('interface Top { v: uint8; t(): uint8 | string; } interface Left extends Top { t(): uint8; } interface Right extends Top {} interface Bottom extends Left, Right {} '
    + 'value class D implements Bottom { v: uint8 = 1; t(): uint8 { return 2; } } function f(x: Top) { return x.v; } String(f(new D()));')).toBe('1');
});

test('a generic base keeps its arguments, invariantly', () => {
  const G = 'interface G<T: type> { v: T; } interface H<T: type> extends G.<T> { w: T; } value class C implements H.<uint8> { v: uint8 = 1; w: uint8 = 2; } ';
  expect(evaluated(`${G}function f(g: G.<uint8>): uint8 { return g.v; } String(f(new C()));`)).toBe('1');
  refused(`${G}function f(g: G.<uint16>) { return 1; } f(new C());`, 'rt-assignability');
});

test('a callable interface is callable with its own signatures and its base\'s', () => {
  expect(observeScript("interface F1 { (string): string; } interface F2 extends F1 { (string, string): string; } function call(a: F2) { return a('a') + a('a', 'b'); } 'ok';"))
    .toMatchObject({ completion: { Type: 'normal' } });
});

test('a function base contributes its call operation beside the derived properties', () => {
  expect(evaluated('interface F { (string): string; } interface Handler extends F { once: boolean; }'
    + 'function render(s: string): string { return s; } render.once = true;'
    + 'function use(k: Handler) { return k("x") + k.once; } use(render);')).toBe('xtrue');
});

test('a base may be an object type, written through an alias', () => {
  expect(evaluated("type CR = { name: string; }; interface Cls extends CR { tag: uint8; } value class M implements Cls { name: string = 'm'; tag: uint8 = 1; } const m = new M(); m.name + String(m.tag);")).toBe('m1');
  heritage("type CR = { name: string; }; interface Bad extends CR { name: uint8; }");
});

test('a base may be written in place, through an alias, or as an intersection', () => {
  expect(evaluated("interface Inline extends { a: string } { b: uint8; } const v: Inline = { a: 'x', b: 1 }; v.a;")).toBe('x');
  expect(evaluated("type CR = { name: string; }; type Both = CR & { extra: uint8 }; interface ViaBoth extends Both {} const v: ViaBoth = { name: 'n', extra: 1 }; v.name;")).toBe('n');
  expect(evaluated(`${A}type Alias = A; interface ViaAlias extends Alias { z: uint8; } value class C implements ViaAlias { a: string = 'x'; z: uint8 = 1; } String(Reflect.isAssignable(C, A));`)).toBe('true');
  expect(evaluated('interface GD<T: type = uint8> { v: T; } interface H2 extends GD {} const v: H2 = { v: 1 }; String(v.v);')).toBe('1');
  expect(evaluated('function scoped() { interface Early extends Late { e: uint8; } interface Late { l: uint8; } const v: Early = { e: 1, l: 2 }; return v.l; } String(scoped());')).toBe('2');
});

test('a base may be declared later', () => {
  expect(evaluated('interface Early extends Late { e: uint8; } interface Late { l: uint8; } const v: Early = { e: 1, l: 2 }; String(v.l);')).toBe('2');
});

test('the early errors of an extends list', () => {
  heritage('interface A extends B {} interface B extends A {}');
  heritage('interface U extends V {} interface V extends W {} interface W extends U {}');
  heritage('interface Self extends Self {}');
  heritage('class K {} interface I1 extends K {}');
  heritage('interface I2 extends uint8 {}');
  heritage('enum E { a, b } interface I3 extends E {}');
  heritage(`${A}interface I5 extends A, A {}`);
  heritage('interface G<T: type> { v: T; } interface H<T: type> extends T {}');
  refused('interface G<T: type> { v: T; } interface H1 extends G {}', 'rt-generic-argument');
  expect(observeScript(`${A}partial interface A extends A {}`)).toMatchObject({ bodyEntered: false, errorClass: 'SyntaxError' });
});

test('a class reaches a base at run time, and each activation has its own interfaces', () => {
  expect(evaluated(`${B}value class C implements B { a: string = 'x'; b: uint8 = 1; } String(Reflect.isAssignable(C, B)) + String(Reflect.isAssignable(C, A));`)).toBe('truetrue');
  expect(evaluated("function make() { interface A { a: string; } interface B extends A { b: uint8; } value class C implements B { a: string = 'x'; b: uint8 = 1; } return [C, A]; } "
    + 'const [C1, A1] = make(); const [C2, A2] = make(); String(Reflect.isAssignable(C1, A1)) + String(Reflect.isAssignable(C1, A2)) + String(Reflect.isAssignable(C2, A2));')).toBe('truefalsetrue');
});

/**
 * #sec-generic-where: an inherited signature keeps its `where` clauses. A
 * replacing member states no clause the replaced member's clauses do not
 * imply, and two bases' contracts combine as two implemented interfaces' do.
 */
test('an inherited signature keeps its contract', () => {
  const AW = 'interface A { m(x: uint8): void where x > 100; } interface B extends A { n(): void; } class C implements B { m(x: uint8): void {} n(): void {} } ';
  refused(`${AW}new C().m(20);`, 'rt-where-unsatisfied');
  expect(evaluated(`${AW}function g(v: uint8) { try { new C().m(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(20) + '/' + g(120);`)).toBe('TypeError/ran');
});

test('a replacing member may weaken a contract and may not strengthen it', () => {
  const AW = 'interface A { m(x: uint8): void where x > 100; } ';
  expect(observeScript(`${AW}interface B1 extends A { m(x: uint8): void where x > 50; } 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
  heritage(`${AW}interface B2 extends A { m(x: uint8): void where x > 200; }`);
});

test('two bases that give one member two contracts combine them', () => {
  expect(evaluated('interface P { m(x: uint8): uint8 where x > 100; } interface Q { m(x: uint8): uint8 where x < 50; } interface PQ extends P, Q {} '
    + "class Z implements PQ { m(x: uint8): uint8 { return x; } } function g(v: uint8) { try { return String(new Z().m(v)); } catch (e) { return e.constructor.name; } } g(120) + '/' + g(20) + '/' + g(70);")).toBe('120/20/TypeError');
});

/**
 * #sec-object-types: where a base is not an object type, the structural form
 * is the intersection of that base with the record of the members.
 */
test('a base may be an array type or a tuple type', () => {
  const TSA = 'interface TSA extends [].<string | undefined> { raw: [].<string>; } ';
  expect(observeScript(`${TSA}function tag(strings: TSA) { return String(strings.raw.length) + String(strings.length) + String(strings[0]); } 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
  expect(evaluated(`${TSA}function f(v: any) { return v is TSA; } const arr: any = ['a']; arr.raw = ['a']; String(f(arr)) + String(f(['a'])) + String(f({ raw: [] }));`)).toBe('truefalsefalse');
  expect(observeScript("interface Pair extends [string, uint32] { label: string; } function f(p: Pair) { return p[0] + p.label; } 'ok';")).toMatchObject({ completion: { Type: 'normal' } });
  refused(`${TSA}class N implements TSA { raw: [].<string> = []; }`, 'rt-implements-contract');
});

/**
 * #sec-resolveoverload: a type that refines the parameter's interface is not
 * made to lose to an unrelated structural signature.
 */
test('a declared relation outranks a structural one', () => {
  const picks = "interface A { a: string; } interface Other { a: string; } function pick(x: A): string { return 'A'; } function pick(x: Other): string { return 'Other'; } ";
  expect(evaluated(`${picks}value class C implements A { a: string = 'x'; } pick(new C());`)).toBe('A');
  expect(evaluated(`${picks}interface B extends A { b: uint8; } value class D implements B { a: string = 'x'; b: uint8 = 1; } pick(new D());`)).toBe('A');
  expect(evaluated(`${picks}value class E implements Other { a: string = 'x'; } pick(new E());`)).toBe('Other');
});

test('a contribution to a base reaches the interfaces that extend it', () => {
  const parts = `${B}partial interface A { c: uint8; } `;
  expect(evaluated(`${parts}const v: B = { a: 'x', b: 1, c: 2 }; String(v.c);`)).toBe('2');
  refused(`${parts}const v: B = { a: 'x', b: 1 };`, 'rt-required-member');
});

test('a reference back to the interface through a base is a recursive edge', () => {
  expect(observeScript("interface Container<T: type> { items: [].<T>; } interface Node extends Container.<Node> { label: string; } function f(n: Node) { return n.items.length; } 'ok';"))
    .toMatchObject({ completion: { Type: 'normal' } });
  expect(observeScript("interface A { b: B; } interface B extends A { n: uint8; } function f(x: B) { return x.b.n; } 'ok';")).toMatchObject({ completion: { Type: 'normal' } });
});

/**
 * #sec-reflection-shape-interface: an interface is reflected as a class and
 * an enum are. Its type's node is an opaque named leaf, and its record,
 * `Reflect.Interface`, gives its name, what it extends, its members and
 * which of them it states itself. A class's record carries `implements`.
 */
test('an interface is reflected through its own record', () => {
  const C = `${A}interface B extends A { readonly b?: uint8; m(x: uint8): string; } value class C implements B { a: string = 'x'; m(x: uint8): string { return 'y'; } } `;
  // The type's node exposes nothing of the declaration.
  expect(evaluated(`${C}Object.keys(Reflect.getReflection.<Reflect.Type>(B)).join(',');`)).toBe('kind,type,family');
  expect(evaluated(`${C}const r = Reflect.getReflection.<Reflect.Interface, B>(); Object.keys(r).join(',') + '|' + r.kind + '|' + r.name + '|' + String(r.type === B);`))
    .toBe('kind,name,type,extends,members,own|Interface|B|true');
  expect(evaluated(`${C}const r = Reflect.getReflection.<Reflect.Interface, B>(); String(r.extends.length) + '|' + String(r.extends[0] === A);`)).toBe('1|true');
  // Members are the node of its structural form, inherited ones included; `own` says which it states.
  expect(evaluated(`${C}const r = Reflect.getReflection.<Reflect.Interface, B>(); r.members.kind + '|' + r.members.properties.map((p) => p.name).join(',') + '|' + r.own.join(',');`))
    .toBe('object|b,m,a|b,m');
  expect(evaluated(`${C}const r = Reflect.getReflection.<Reflect.Interface, A>(); String(r.extends.length) + '|' + r.own.join(',');`)).toBe('0|a');
  expect(evaluated('interface R { readonly n: uint8 | string; } interface R1 extends R { readonly n: uint8; } Reflect.getReflection.<Reflect.Interface, R1>().own.join(",");')).toBe('n');
  // A class and an object type are not interfaces; a class's record lists what it implements.
  expect(evaluated(`${C}try { Reflect.getReflection.<Reflect.Interface, C>(); 'reflected'; } catch (e) { e.constructor.name; }`)).toBe('TypeError');
  expect(evaluated("type O = { a: string }; try { Reflect.getReflection.<Reflect.Interface, O>(); 'reflected'; } catch (e) { e.constructor.name; }")).toBe('TypeError');
  expect(evaluated(`${C}const r = Reflect.getReflection.<Reflect.Class, C>(); String(r.implements.length) + '/' + String(r.implements[0] === B);`)).toBe('1/true');
  expect(evaluated('class K {} String(Reflect.getReflection.<Reflect.Class, K>().implements.length);')).toBe('0');
});

test('an interface record reports a generic base at its arguments and every kind of base in order', () => {
  expect(evaluated('interface G<T: type> { v: T; } interface H<T: type> extends G.<T> { w: T; } const r = Reflect.getReflection.<Reflect.Interface, H.<uint8>>(); '
    + "String(r.extends[0] === G.<uint8>) + '|' + r.members.properties.map((p) => p.name).join(',') + '|' + r.own.join(',') + '|' + String(Reflect.getReflection.<Reflect.Type>(H.<uint8>).generic.base === H);"))
    .toBe('true|w,v|w|true');
  expect(evaluated("type CR = { name: string; }; interface X1 { m(): uint8; } interface Cls extends CR, X1 { tag: uint8; } const r = Reflect.getReflection.<Reflect.Interface, Cls>(); String(r.extends[0] === CR) + '/' + String(r.extends[1] === X1);")).toBe('true/true');
});

/**
 * #sec-iteration-types: the iteration protocols relate as interface
 * declarations with `extends` do, and a declared interface may extend them.
 */
test('an interface may extend the built-in iteration protocols', () => {
  expect(observeScript("interface Counted<T: type> extends Iterable.<T> { count: uint8; } function f(c: Counted.<uint8>): Iterable.<uint8> { return c; } 'ok';")).toMatchObject({ completion: { Type: 'normal' } });
  expect(observeScript('interface Mine<T: type> extends Iterable.<T>, Iterator.<T> {} function f(m: Mine.<uint8>): Iterable.<uint8> { return m; } '
    + "function g(m: Mine.<uint8>): Iterator.<uint8> { return m; } 'ok';")).toMatchObject({ completion: { Type: 'normal' } });
  expect(evaluated('function f(x: Iterable.<uint8>) { return 1; } const it: IterableIterator.<uint8> = [1, 2].values(); String(f(it));')).toBe('1');
});

/**
 * A tag function's first parameter is an array type with `raw`, declared as
 * an interface that extends an array type or as the intersection that spells
 * it. The strings object of a tagged template is such an array.
 */
test('a tagged template\'s strings object is a TemplateStringsArray', () => {
  const TSA = 'interface Strings extends [].<string | undefined> { readonly raw: [].<string>; } ';
  expect(evaluated(`${TSA}function tag(strings: Strings, ...values: [].<uint8>): string { return String(strings.raw.length) + '/' + String(strings.length) + '/' + String(strings[0]); } `
    + 'const one: uint8 = 1; tag`a${one}b`;')).toBe('2/2/a');
  expect(evaluated('type Strings = [].<string | undefined> & { readonly raw: [].<string> }; function tag(strings: Strings, ...values: [].<uint8>): string { return String(strings.raw.length); } '
    + 'const one: uint8 = 1; tag`a${one}b`;')).toBe('2');
  expect(evaluated(`${TSA}function sql(strings: Strings, ...values: [].<uint32 | string>): string { return strings.join('?'); } const id: uint32 = 5; `
    + 'sql`select * from t where id = ${id}`;')).toBe('select * from t where id = ?');
});

test('a tagged template\'s interpolations and a plain array are still checked', () => {
  const TSA = 'interface Strings extends [].<string | undefined> { readonly raw: [].<string>; } ';
  refused(`${TSA}function sql(strings: Strings, ...values: [].<uint32 | string>): string { return 'x'; } ` + 'sql`a${true}b`;', 'rt-assignability');
  refused(`${TSA}function tag(strings: Strings): string { return 'x'; } tag(['a', 'b']);`, 'rt-assignability');
});

/**
 * A tagged template's first argument is ranked in one stated order: a
 * signature that names its cooked literals, then an array with `raw`, then a
 * plain array. Each describes less of the object than the one before.
 */
test('a template selects the signature that describes its strings most closely', () => {
  const Strings = 'interface Strings extends [].<string | undefined> { readonly raw: [].<string>; } ';
  const one = 'const one: uint8 = 1; ';
  // The literals, where they match; otherwise the array with raw.
  const t = `${Strings}function t(s: ['a', 'b'], v: uint8): string { return 'literal'; } function t(s: Strings, v: uint8): string { return 'raw'; } ${one}`;
  expect(evaluated(`${t}` + 't`a${one}b`;')).toBe('literal');
  expect(evaluated(`${t}` + 't`x${one}y`;')).toBe('raw');
  // All three: adding a more descriptive signature never makes a call ambiguous.
  const w = `${Strings}function w(s: ['a', 'b'], v: uint8): string { return 'literal'; } function w(s: Strings, v: uint8): string { return 'raw'; } `
    + `function w(s: [].<string>, v: uint8): string { return 'array'; } ${one}`;
  expect(evaluated(`${w}` + "w`a${one}b` + '/' + w`x${one}y`;")).toBe('literal/raw');
  // An array with raw before a plain array; a plain array can only be the second.
  const pick = `${Strings}function pick(s: Strings): string { return 'raw'; } function pick(s: [].<string>): string { return 'array'; } `;
  expect(evaluated(`${pick}` + "pick`a` + '/' + pick(['a']);")).toBe('raw/array');
  // The intersection spelling ranks as the interface spelling does.
  expect(evaluated("type S2 = [].<string | undefined> & { readonly raw: [].<string> }; function pick2(s: S2): string { return 'raw'; } function pick2(s: [].<string>): string { return 'array'; } "
    + "pick2`a` + '/' + pick2(['a']);")).toBe('raw/array');
  // A call the checker did not see chooses as the checker would.
  expect(evaluated(`${pick}const loose: any = pick; ` + "loose`a` + '/' + loose(['a']);")).toBe('raw/array');
});

test('a template is not an argument for a type whose raw may be written', () => {
  // The object is frozen, so its `raw` is read-only; a writable `raw` asks for more.
  refused('interface Loose extends [].<string | undefined> { raw: [].<string>; } function tag(s: Loose): string { return "x"; } tag`a`;', 'rt-assignability');
});

test('a read-only member of an interface that extends an array type is not assigned', () => {
  refused('interface Strings extends [].<string | undefined> { readonly raw: [].<string>; } function tag(s: Strings): string { s.raw = []; return "x"; }', 'rt-readonly-store');
  expect(observeScript("interface WithTag extends [].<uint8> { tag: string; } function f(s: WithTag): string { s.tag = 't'; return s.tag; } 'ok';")).toMatchObject({ completion: { Type: 'normal' } });
});

/**
 * #sec-interface-declaration-identity: "A base that is not an interface type
 * declares nothing; the interface is a subtype of it through its structural
 * form."
 */
test('an interface that extends an array or tuple type is that array or tuple', () => {
  const TSA = 'interface Strings extends [].<string | undefined> { readonly raw: [].<string>; } ';
  expect(evaluated(`${TSA}function count(xs: [].<string | undefined>): string { return String(xs.length); } function tag(s: Strings, ...v: [].<uint8>): string { return count(s); } `
    + 'const one: uint8 = 1; tag`a${one}b`;')).toBe('2');
  refused(`${TSA}function count(xs: [].<uint8>): string { return 'x'; } function tag(s: Strings): string { return count(s); }`, 'rt-assignability');
  expect(observeScript("interface Pair extends [string, uint32] { label: string; } function first(p: [string, uint32]): string { return p[0]; } function g(p: Pair): string { return first(p); } 'ok';"))
    .toMatchObject({ completion: { Type: 'normal' } });
});

/**
 * #sec-object-types: a read through a sequence type with members takes a
 * named member from its member part and everything else from the array or
 * tuple it is, in the interface spelling and the intersection spelling.
 */
test('a read through an array type with members has its declared type', () => {
  const TSA = 'interface Strings extends [].<string | undefined> { readonly raw: [].<string>; } ';
  const alias = 'type Strings = [].<string | undefined> & { readonly raw: [].<string> }; ';
  for (const declared of [TSA, alias]) {
    refused(`${declared}function tag(s: Strings): uint8 { const a: uint8 = s[0]; return a; }`, 'rt-assignability');
    refused(`${declared}function tag(s: Strings): string { const a: string = s[0]; return a; }`, 'rt-assignability');
    refused(`${declared}function tag(s: Strings): uint8 { const b: uint8 = s.raw[0]; return b; }`, 'rt-assignability');
    refused(`${declared}function tag(s: Strings): string { const c: string = s.length; return c; }`, 'rt-assignability');
    refused(`${declared}function tag(s: Strings): uint8 { const r: uint8 = s.raw; return r; }`, 'rt-assignability');
    expect(observeScript(`${declared}function tag(s: Strings): string { const a: string | undefined = s[0]; const b: string = s.raw[0]; return (a ?? '') + b; } 'ok';`))
      .toMatchObject({ completion: { Type: 'normal' } });
  }
  refused('interface Pair extends [string, uint32] { label: string; } function f(p: Pair): uint8 { const n: uint8 = p[0]; return n; }', 'rt-assignability');
  expect(observeScript("interface Pair extends [string, uint32] { label: string; } function f(p: Pair): string { const n: string = p[0]; const k: uint32 = p[1]; return n + p.label + String(k); } 'ok';"))
    .toMatchObject({ completion: { Type: 'normal' } });
});

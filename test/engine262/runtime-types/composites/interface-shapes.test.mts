import { expect, test } from 'vitest';
import { evaluated, expectThrownKind, observeScript } from '../harness.mts';

const fields = 'interface I { x: uint8; } interface R { readonly x: uint8; }';
const wide = '9007199254740993';

function refused(source: string, code: string) {
  expect(observeScript(source)).toMatchObject({
    bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { phase: 'static', code },
  });
}

// #sec-composite-types. An interface contributes its applied structural form
// before the tree reading. The runtime record still comes from the contents.
test.each([
  ['interface S { id: uint64; }', '{ id: 9007199254740993.0 }'],
  ['interface D<T: type> { id: T; } type S = D.<uint64>;', '{ id: 9007199254740993 }'],
  ['interface D<T: type> { id?: T = 9007199254740993; } type S = D.<uint64>;', '{}'],
  ['type S = { id: uint64 };', '{ id: 9007199254740993 }'],
])('immediate read, inferred binding, annotation, argument and result agree for %s', (declaration, source) => {
  expect(evaluated(`
    ${declaration}
    function keep(v: Composite.<S>): Composite.<S> { return v; }
    const a = Composite.<S>(${source});
    const b: Composite.<S> = a;
    String(Composite.<S>(${source}).id) + "," + String(a.id) + "," + String(b.id) + "," + String(keep(a).id);
  `)).toBe([wide, wide, wide, wide].join(','));
});

test.each([true, false])('interface first = %s, interning by contents in either order', (first) => {
  const typed = 'Composite.<I>({ x: 300 })';
  const plain = 'Composite({ x: uint8(44) })';
  expect(evaluated(`
    ${fields}
    type S = { x: uint8 };
    const a = ${first ? typed : plain};
    const cache = new Map();
    cache.set(a, 7);
    const b = ${first ? plain : typed};
    const stored = Composite.<I>;
    const p = stored({ x: 300 });
    String(a === b) + "," + String(b === p) + "," + String(cache.get(p)) + "," +
      String(stored === (type Composite.<S>)) + "," + String(Reflect.typeOf(p) === (type Composite.<R>)) + "," +
      String((type I) === (type R)) + "," + String(p instanceof Composite.<I>);
  `)).toBe('true,true,7,true,true,false,true');
});

test('closing a generic constructor never changes the open default', () => {
  expect(evaluated(`
    interface D<T: type> { id?: T = 9007199254740993; }
    function make<T: type>(): Composite.<D.<T>> { return Composite.<D.<T>>({}); }
    const C = Composite.<D.<uint64>>;
    const a = make.<uint64>();
    const b = make.<number>();
    String(a.id) + "," + String(b.id) + "," + String(C({ id: 9007199254740993.0 }) === a) + "," +
      String(C({}) === make.<uint64>()) + "," + String(Reflect.typeOf(a) === (type Composite.<D.<uint64>>));
  `)).toBe(`${wide},9007199254740992,true,true,false`);
});

test('inherited fields and shapes acquired at substitution', () => {
  expect(evaluated(`
    interface A<T: type> { x: T; }
    interface S extends A.<uint8> { y: uint16; }
    type Frozen<T: type> = Composite.<T>;
    type Box<T: type> = Composite.<{ value: T }>;
    const s: Frozen.<S> = Composite.<S>({ x: 300, y: 300 });
    const c: Box.<{ x: uint8 }> = Composite.<{ value: { x: uint8 } }>({ value: { x: 300 } });
    String(s.x) + "," + String(s.y) + "," + String(c.value.x) + "," + String(Composite.isComposite(c.value));
  `)).toBe('44,300,44,true');
});

test('a plain nested structural member becomes a composite and retains contextual precision', () => {
  expect(evaluated(`
    interface S<T: type> { p: T; }
    type B = S.<{ id: uint64 }>;
    const c = Composite.<B>({ p: { id: 9007199254740993.0 } });
    String(c.p.id) + "," + String(Composite.isComposite(c.p));
  `)).toBe(`${wide},true`);
});

test('a nested tuple retains defaults, a rest supplies positions and the suffix stays last', () => {
  expect(evaluated(`
    interface S { a: [uint8, uint64 = 9007199254740993]; b: [uint8, ...[].<uint16>, string]; }
    const c = Composite.<S>({ a: [257], b: [257, 300, 400, "ok"] });
    String(Composite.isComposite(c.a)) + "," + String(c.a[0]) + "," + String(c.a[1]) + "," +
      String(c.b[0]) + "," + String(c.b[1]) + "," + String(c.b[2]) + "," + c.b[3];
  `)).toBe(`true,1,${wide},1,300,400,ok`);
  expectThrownKind('interface S { v: [uint8] } Composite.<S>({ v: [1, 2] });', 'TypeError');
});

test('primitive numerics represented by interpreter objects keep their types', () => {
  expect(evaluated(`
    interface S { d: decimal128; q: float128; r: rational64; z: complex128; }
    const c = Composite.<S>({ d: 0.1, q: 2, r: 0.1, z: 2 });
    String(c.d) + "," + String(c.r) + "," + String(Reflect.typeOf(c) === (type Composite.<S>));
  `)).toBe('0.1,1/10,true');
});

test('an ordinary object field records any and retains its identity', () => {
  expect(evaluated(`
    const data = { x: 1 };
    const c = Composite({ v: data });
    data.x = 3;
    String(c.v === data) + "," + String(c.v.x) + "," + String(Reflect.typeOf(c) === (type Composite.<{ v: any }>));
  `)).toBe('true,3,true');
});

test('only an explicit nested Composite projects another interface, class leaves stay distinct', () => {
  expect(evaluated(`
    ${fields}
    class A { x: uint8 = 2; }
    class B { x: uint8 = 2; }
    interface U { p: A; }
    interface V { p: B; }
    interface S { p: Composite.<I>; }
    interface Plain { p: I; }
    function check(v) { return String(v is Composite.<Plain>); }
    const c = Composite.<S>({ p: { x: 300 } });
    String(c.p === Composite.<I>({ x: 44 })) + "," + check(c) + "," +
      String(Reflect.isAssignable(type Composite.<U>, type Composite.<V>));
  `)).toBe('true,false,false');
});

test.each([
  ['interface Node { x: uint8; next?: Composite.<Node>; }', 'Node'],
  ['interface Node<T: type> { x: T; next?: Composite.<Node.<T>>; }', 'Node.<uint8>'],
])('a recursive application uses the completed shape of %s', (declaration, target) => {
  expect(evaluated(`
    ${declaration}
    const p = Composite.<${target}>({ x: 1, next: { x: 300 } });
    String(p.next?.x) + "," + String(Composite.isComposite(p.next));
  `)).toBe('44,true');
});

test('readonly views preserve identity and never observe a source getter twice', () => {
  expect(evaluated(`
    ${fields}
    interface J<T: type> { readonly x: T; }
    let reads = 0;
    const p = Composite.<I>({ get x() { reads++; return 2; } });
    const q: R = p;
    const j: J.<uint8> = p;
    String(p === q) + "," + String(p === j) + "," + String(reads) + "," +
      String(Reflect.isAssignable(type Composite.<I>, type I)) + "," +
      String(Reflect.isAssignable(type Composite.<I>, type R));
  `)).toBe('true,true,1,false,true');
});

test('dynamic checks see the same permissions, without changing ordinary objects', () => {
  expect(evaluated(`
    ${fields}
    function test(v) { return String(v is I) + "," + String(v is R) + "," + String(v is Composite.<I>); }
    test(Composite({ x: uint8(2) })) + "/" + test({ x: uint8(2) }) + "/" + test(Composite({ x: 2 }));
  `)).toBe('false,true,true/true,true,false/false,false,false');
  expect(evaluated(`
    function test(v) {
      return String(v is { x?: uint8 }) + "," + String(v is { [k: string]: uint8 }) + "," +
        String(v is { readonly x?: uint8 });
    }
    test(Composite({}));
  `)).toBe('false,false,true');
});

test('checking a frozen input preserves extra keys and absence even at a defaulted target', () => {
  expect(evaluated(`
    interface A { x: uint8; y: uint8; }
    interface B { x: uint8; page?: uint8 = 5; }
    interface View { readonly x: uint8; readonly page?: uint8 = 5; }
    const p = Composite.<A>({ x: 2, y: 3 });
    const q: Composite.<B> = p;
    const v: View = p;
    const C = Composite.<B>;
    String(Composite.<B>(p) === p) + "," + String(C(p) === q) + "," + String((p := Composite.<B>) === v) +
      "," + String("page" in q) + "," + String(v.page) + "," + String(p.y) + "," + String(C({ x: 2 }).page);
  `)).toBe('true,true,true,false,undefined,3,5');
  expectThrownKind(`${fields} Composite.<I>({ x: 2, y: 3 });`, 'TypeError');
});

test.each(['const q: I = v;', 'v := I;', 'const q: { x: uint8 } = v;', 'const q: { readonly x: uint16 } = v;',
  'Composite.<{ x: uint16 }>(v);', 'const q: Composite.<{ x: uint16 }> = v;'])('dynamic refusal of %s', (statement) => {
  expectThrownKind(`${fields} function take(v) { ${statement} } take(Composite({ x: uint8(2) }));`, 'TypeError');
});

test.each([
  ['const q: I = p;', 'RT_ASSIGNABILITY'],
  ['const q: Composite.<{ x: uint16 }> = p;', 'RT_ASSIGNABILITY'],
  ['const q: string = p.x;', 'RT_ASSIGNABILITY'],
  ['const q: string = p["x"];', 'RT_ASSIGNABILITY'],
  ['let ref r = p.x; r = 3;', 'RT_REFERENCE_LOCATION'],
  ['function bump(ref v: uint8) { v++; } bump(p.x);', 'RT_REFERENCE_ARGUMENT'],
  ['p.x = 3;', 'RT_READONLY_STORE'],
])('static refusal of %s', (statement, code) => {
  refused(`${fields} const p = Composite.<I>({ x: 2 }); ${statement}`, code);
});

test.each(['p.v.x = 3;', 'p["v"].x = 3;'])('a nested write fails before execution, %s', (statement) => {
  refused(`interface S { v: { x: uint8 }; } const p = Composite.<S>({ v: { x: 2 } }); ${statement}`, 'RT_READONLY_STORE');
});

test('no mutable array view, writable optional insertion, invented top shape or Symbol method', () => {
  refused('interface S { v: [].<uint8>; } const p = Composite.<S>({ v: [1] }); const a: [].<uint8> = p.v;', 'RT_ASSIGNABILITY');
  refused('const p = Composite.<{}>({}); const q: { x?: uint8 } = p;', 'RT_ASSIGNABILITY');
  refused(`${fields} const p: Composite = Composite({ x: uint8(2) }); const q: Composite.<I> = p;`, 'RT_ASSIGNABILITY');
  refused('interface S { [Symbol.iterator](): uint8; } const C = Composite.<S>;', 'RT_COMPOSITE_TYPE');
});

test('a stable constructor alias supplies the result type, including frozen stores', () => {
  const saved = `${fields} const C = Composite.<I>; const p = C({ x: 300 });`;
  refused(`${saved} const v: string = p.x;`, 'RT_ASSIGNABILITY');
  refused(`${saved} p.x = 1;`, 'RT_READONLY_STORE');
  refused(`${saved} const v: I = p;`, 'RT_ASSIGNABILITY');
  expect(evaluated('const C = Composite; String(C({ x: 300 }).x);')).toBe('300');
});

test('typed parse, direct creation and a stored constructor share a nested result', () => {
  expect(evaluated(`
    interface Row { v: { x: uint8 }; }
    const C = Composite.<Row>;
    const p = JSON.parse.<Composite.<Row>>('{"v":{"x":44}}');
    String(p === C({ v: { x: 300 } })) + "," + String(p === Composite.<Row>({ v: { x: 44 } }));
  `)).toBe('true,true');
});

test('a specialized composite field applies the substituted interface', () => {
  expect(evaluated(`
    ${fields}
    interface Outer<T: type> { v: Composite.<T>; }
    type S = Outer.<I>;
    const p = Composite.<S>({ v: { x: 300 } });
    String(p.v.x) + "," + String(p.v === Composite.<I>({ x: 44 }));
  `)).toBe('44,true');
});

test('the frozen tuple checks a concrete sequence against multiple scalar rests', () => {
  expect(evaluated(`
    interface S { v: [...[].<uint8>, ...[].<string>]; }
    const p = Composite.<S>({ v: [1, 2, "ok"] });
    function test(v) { return String(v is Composite.<S>); }
    String(p.v[1]) + p.v[2] + "," + test(p) + "," + test(Composite({ v: Composite(["ok", uint8(2)]) }));
  `)).toBe('2ok,true,false');
});

test('a fixed extent constrains formation and membership', () => {
  expectThrownKind('Composite.<[2].<uint8>>([1]);', 'TypeError');
  expect(evaluated(`
    function check(v) { return String(v is Composite.<[2].<uint8>>); }
    check(Composite([uint8(1)])) + "," + check(Composite.<[2].<uint8>>([1, 2]));
  `)).toBe('false,true');
});

test('a composite data shape cannot supply methods, call operations or nested Symbol keys', () => {
  refused('interface S { read(): uint8; } const C = Composite.<S>;', 'RT_COMPOSITE_TYPE');
  refused('interface S { x: uint8; (): uint8; } Composite.<S>;', 'RT_COMPOSITE_TYPE');
  refused('interface S { v: { [Symbol.iterator]: uint8 } } Composite.<S>;', 'RT_COMPOSITE_TYPE');
  expect(evaluated(`
    interface S { read(): uint8; }
    function check(v) { return String(v is S); }
    check(Composite({ read() { return 1; } }));
  `)).toBe('false');
});

test('a field separator in a string or a key cannot merge distinct records', () => {
  expect(evaluated(`
    const p = Composite({ x: "a", y: "b" });
    const single = Composite({ x: "a\\u0001y=s:b" });
    const other = Composite({ "x=s:a\\u0001y": "b" });
    String(single === p) + "," + String(other === p) + "," + String(single === other);
  `)).toBe('false,false,false');
});

test('rational and complex fields intern by typed value', () => {
  expect(evaluated(`
    interface S { r: rational64; z: complex128; }
    const C = Composite.<S>;
    const a = C({ r: 0.1, z: 2 });
    String(a === C({ r: 0.1, z: 2 })) + "," + String(a === C({ r: 0.1, z: 3 })) + "," +
      String(a === C({ r: 0.2, z: 2 }));
  `)).toBe('true,false,false');
});

test.each([
  'function create<T: type>() { return Composite.<T>({}); } create.<Bad>();',
  'function make<T: type>() { return Composite.<T>; } make.<Bad>();',
  'type C<T: type> = Composite.<T>; String(type C.<Bad>);',
  'type C<T: type> = Composite.<T>; type D<T: type> = C.<T>; String(type D.<Bad>);',
  'String(type Composite.<Bad>);',
])('an inadmissible application cannot escape through %s', (expression) => {
  refused(`interface Bad { [Symbol.iterator](): uint8; } ${expression}`, 'RT_COMPOSITE_TYPE');
});

test.each(['[uint8]', '[].<uint8>'])('a constant index sees the declared element of %s', (sequence) => {
  refused(`interface S { a: ${sequence}; } const p = Composite.<S>({ a: [1] }); const s: string = p.a[0];`, 'RT_ASSIGNABILITY');
});

test('a nested sequence preserves the frozen field reached through an element', () => {
  const source = 'interface S { a: [].<{ x: uint8 }>; } const p = Composite.<S>({ a: [{ x: 300 }] });';
  expect(evaluated(`${source} String(p.a[0].x);`)).toBe('44');
  refused(`${source} p.a[0].x = 1;`, 'RT_READONLY_STORE');
});

test('a read through another interface cannot expose a mutable descendant', () => {
  const source = `${fields} interface Outer { p: { x: uint8 }; } const c = Composite.<Outer>({ p: { x: 4 } });`;
  expect(evaluated(`${source} const view: { readonly p: R } = c; String(view.p.x);`)).toBe('4');
  refused(`${source} const view: { readonly p: I } = c;`, 'RT_ASSIGNABILITY');
});

test('a string index signature supplies the exact context, including through typed parse', () => {
  expect(evaluated(`
    interface Index { [key: string]: uint64; }
    const a = Composite.<Index>({ x: 9007199254740993 });
    const b = JSON.parse.<Composite.<Index>>('{"x":9007199254740993}');
    function views(v) { return String(v is Composite.<Index>) + "," + String(v is Index); }
    String(a.x) + "," + String(a === b) + "," + views(a);
  `)).toBe(`${wide},true,true,false`);
});

test('a structural index value projects a frozen child', () => {
  expect(evaluated(`
    interface Table { [key: string]: { x: uint8 }; }
    const c = Composite.<Table>({ row: { x: 300 } });
    String(c.row.x) + "," + String(Composite.isComposite(c.row));
  `)).toBe('44,true');
  refused('interface Table { [key: string]: { f(): string } } const C = Composite.<Table>;', 'RT_COMPOSITE_TYPE');
});

test('typed creation checks opaque leaves before returning the result', () => {
  expectThrownKind('interface I { x: uint8; } interface S { v: I; } Composite.<S>({ v: { x: 1 } });', 'TypeError');
  expectThrownKind('type S = { v: () => uint8 }; Composite.<S>({ v() { return 1; } });', 'TypeError');
  expect(evaluated(`
    interface I { x: uint8; }
    interface S { data: any; missing?: I; }
    const data = { x: 1 };
    const c = Composite.<S>({ data });
    String(c.data === data) + "," + String("missing" in c);
  `)).toBe('true,false');
});

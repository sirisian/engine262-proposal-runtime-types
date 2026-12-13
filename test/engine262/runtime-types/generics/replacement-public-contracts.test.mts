import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, observeScript, ok } from '../harness.mts';

// #sec-class-replacement-contracts

test("rejects case missing method", () => {
  expectStaticTypeError("class B<T: type> { m(v: T): T { return v; } } class B<uint8> {}");
});

test("rejects case wrong method", () => {
  expectStaticTypeError("class B<T: type> { m(v: T): T { return v; } } class B<uint8> { m(v: string): string { return v; } }");
});

test("rejects case bad symbol", () => {
  expectStaticTypeError("const key = Symbol(); class B<T: type> { [key](v: T): T { return v; } } class B<uint8> {}");
});

test("rejects case narrowed setter", () => {
  expectStaticTypeError("class B<T: type> { get x(): T { throw 0; } set x(v: T | string) {} } class B<uint8> { get x(): uint8 { return 0; } set x(v: uint8) {} }");
});

test("rejects case readonly field", () => {
  expectStaticTypeError("class B<T: type> { x: T; } class B<uint8> { readonly x: uint8 = 0; }");
});

test("rejects case optional constructor", () => {
  expectStaticTypeError("class B<T: type> { constructor(x?: T) {} } class B<uint8> { constructor(x: uint8) {} }");
});

test("rejects case constructor narrow reference", () => {
  expectStaticTypeError("class B<T: type> { constructor(x: T) {} } class B<uint8> { constructor(ref x: uint8) {} }");
});

test("rejects case ref constructor", () => {
  expectStaticTypeError("class B<T: type> { constructor(ref x: T) {} } class B<uint8> { constructor(x: uint8) {} }");
});

test("rejects case rest constructor", () => {
  expectStaticTypeError("class B<T: type> { constructor(...x: [].<T>) {} } class B<uint8> { constructor(x: uint8) {} }");
});

test("accepts case method good", () => {
  expect(ok("class B<T: type> { m(v: T): T { return v; } } class B<uint8> { m(v: uint8): uint8 { return v; } }")).toBe(true);
});

test("accepts case readonly good", () => {
  expect(ok("class B<T: type> { readonly x: T; } class B<uint8> { readonly x: uint8 = 0; }")).toBe(true);
});

test("accepts case constructor optional good", () => {
  expect(ok("class B<T: type> { constructor(x?: T) {} } class B<uint8> { constructor(x?: uint8) {} } new B.<uint8>();")).toBe(true);
});

test("accepts case constructor ref good", () => {
  expect(ok("class B<T: type> { constructor(ref x: T) {} } class B<uint8> { constructor(ref x: uint8) {} }")).toBe(true);
});

test("replacement loses inherited method", () => {
  expectStaticTypeError("class A { m(): uint8 { return 0; } } class B<T: type> extends A {} class B<uint8> {}");
});

test("replacement inherits required method", () => {
  expect(ok("class A { m(x: uint8): uint8 { return x; } } class B<T: type> { m(x: T): T { return x; } } class B<uint8> extends A {}")).toBe(true);
});

test("replacement loses default omission", () => {
  expectStaticTypeError("class B<T: type> { constructor(x: uint8 = 0) {} } class B<uint8> { constructor(x: uint8) {} }");
});

test("replacement supplies its own default", () => {
  expect(ok("class B<T: type> { constructor(x?: T) {} } class B<uint8> { constructor(x: uint8 = 0) {} } new B.<uint8>();")).toBe(true);
});

test("replacement method changes reference mode", () => {
  expectStaticTypeError("class B<T: type> { m(ref x: T): void {} } class B<uint8> { m(x: uint8): void {} }");
});

test("replacement reference target is invariant", () => {
  expectStaticTypeError("class A {} class D extends A {} class B<T: type> { constructor(ref x: T) {} } class B<D> { constructor(ref x: A) {} }");
});

test('closed capture discharges member compatibility', () => {
  expectStaticTypeError('class B<T: type> { m(x: T): T { return x; } } class B<const E> { m(x: string): string { return x; } } type Bad = B.<uint8>;');
});

test('closed capture discharges constructor omission', () => {
  expectStaticTypeError('class B<T: type> { constructor(x?: T) {} } class B<const E> { constructor(x: E) {} } type Bad = B.<uint8>;');
});

test('compatible closed capture preserves its contract', () => {
  expect(ok('class B<T: type> { m(x: T): T { return x; } } class B<const E> { m(x: E): E { return x; } } type Good = B.<uint8>;')).toBe(true);
});

test('constructor rest extent preserves the accepted count', () => {
  expectStaticTypeError('class B<T: type> { constructor(...x: [2].<T>) {} } class B<uint8> { constructor(...x: [4].<uint8>) {} }');
});

test('expression application discharges captured contracts', () => {
  expectStaticTypeError('class B<T: type> { m(x: T): T { return x; } } class B<const E> { m(x: string): string { return x; } } const C = B.<uint8>;');
});

test('construction discharges captured contracts', () => {
  expectStaticTypeError('class B<T: type> { m(x: T): T { return x; } } class B<const E> { m(x: string): string { return x; } } new B.<uint8>();');
});

test('replacement inherits a compatible constructor', () => {
  expect(ok('class A { constructor(x: uint8) {} } class B<T: type> { constructor(x: T) {} } class B<uint8> extends A {}')).toBe(true);
});

test('replacement preserves inherited constructor requirements', () => {
  expectStaticTypeError('class A { constructor(x?: uint8) {} } class B<T: type> extends A {} class B<uint8> { constructor(x: uint8) {} }');
});

test('untyped replacement constructor preserves reference mode', () => {
  expectStaticTypeError('class B<T: type> { constructor(ref x: T) {} } class B<uint8> { constructor(x) {} }');
});

test('untyped replacement method preserves reference mode', () => {
  expectStaticTypeError('class B<T: type> { m(ref x: T): void {} } class B<uint8> { m(x) {} }');
});

test('undefined-admitting replacement constructor preserves omission', () => {
  expect(ok('class B<T: type> { constructor(x?: T) {} } class B<uint8> { constructor(x: uint8 | undefined) {} } new B.<uint8>();')).toBe(true);
});

test('untyped replacement constructor accepts copied arguments', () => {
  expect(ok('class B<T: type> { constructor(x: T) {} } class B<uint8> { constructor(x) {} } new B.<uint8>(1);')).toBe(true);
});

// A case evaluates its heritage on selection. A script class binding may
// change after the family is checked and before any application is made.
const method = 'class B<T: type> { m(x: T): T { return x; } } class B<uint8> extends A {} ';

test('a case inherits the method of the actual parent at selection', () => {
  expect(evaluated('class A {} ' + method
    + 'A = class { m(x: uint8): uint8 { return x; } }; const b = new B.<uint8>(); String(b.m(9));')).toBe('9');
  expect(evaluatedSequence(['class A {} ' + method,
    'A = class { m(x: uint8): uint8 { return x; } }; const b = new B.<uint8>(); String(b.m(9));'])).toBe('9');
});

test('failed publication does not cache a case and a successful retry does', () => {
  expect(evaluated(`
    let runs = 0;
    class A { m(x: uint8): uint8 { return x; } }
    class B<T: type> { m(x: T): T { return x; } }
    class B<uint8> extends A { static { runs++; } }
    A = class {};
    let result = "";
    try { B.<uint8>; } catch (e) { result = e.name; }
    A = class { m(x: uint8): uint8 { return x; } };
    const K = B.<uint8>;
    A = class {};
    result + "/" + String(runs) + "/" + String(K === B.<uint8>);
  `)).toBe('TypeError/2/true');
});

test('closed incompatibilities still fail at the declaration', () => {
  for (const source of [
    'class A { m(x: string): string { return x; } } const Saved = A; ' + method.replace('extends A', 'extends Saved'),
    'class A { constructor(x: string) {} } const Saved = A; class B<T: type> { constructor(x: T) {} } class B<uint8> extends Saved {}',
    'class A {} class B<T: type> { constructor(x: T) {} } class B<uint8> extends A { constructor(x: string) { super(); } }',
    'class A {} class B<T: type> { x: T; } class B<uint8> extends A { x: string = ""; }',
  ]) {
    expect(observeScript(source)).toMatchObject({
      bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code: 'RT_SPECIALIZATION_CONTRACT' },
    });
  }
});

test.each([
  ['missing method', 'class A {} ' + method],
  ['wrong method', 'class A { m(x: string): string { return x; } } ' + method],
  ['method mode', 'class A { m(x: uint8): void {} } class B<T: type> { m(ref x: T): void {} } class B<uint8> extends A {}'],
  ['readonly field', 'class A { readonly x: uint8 = 0; } class B<T: type> { x: T; } class B<uint8> extends A {}'],
  ['narrow setter', 'class A { get x(): uint8 { throw 0; } set x(v: uint8) {} } class B<T: type> { get x(): T { throw 0; } set x(v: T | string) {} } class B<uint8> extends A {}'],
  ['absent constructor', 'class A {} class B<T: type> { constructor(x: T) {} } class B<uint8> extends A {}'],
  ['loss of omission', 'class A { constructor(x: uint8) {} } class B<T: type> { constructor(x?: T) {} } class B<uint8> extends A {}'],
  ['wrong capture', 'class A<U: type> { constructor(x: U) {} } class B<T: type> { constructor(x: T) {} } class B<const E> extends A.<string> {}'],
])('an unresolved base is checked before publication for %s', (_, declarations) => {
  expect(observeScript(declarations + ' B.<uint8>;')).toMatchObject({
    bodyEntered: true, errorClass: 'TypeError', completion: { Type: 'throw' },
  });
});

test('checking the actual base never runs the getter, parameter default or constructor', () => {
  expect(evaluated(`
    function fail(): uint8 { throw 1; }
    class A { constructor(x: uint8 = fail()) { throw 2; } get x(): uint8 { throw 3; } }
    class B<T: type> { constructor(x?: T) {} get x(): T { throw 4; } }
    class B<uint8> extends A {}
    B.<uint8>; "ok";
  `)).toBe('ok');
});

test('inherited contracts close in the selected ancestor frame', () => {
  expect(evaluated(`
    let result = "";
    class A<U: type> { constructor(x: U) { result = String(x); } m(x: U): U { return x; } }
    class B<T: type> { constructor(x: T) {} m(x: T): T { return x; } }
    class B<const E> extends A.<E> {}
    const b = new B.<uint8>(7);
    result + "/" + String(b.m(9));
  `)).toBe('7/9');
});

test('a saved specialization inherits a reference constructor and a reference method', () => {
  expect(evaluated(`
    class A { constructor(ref x: uint8) { x = 9; } m(ref x: uint8): void { x = 7; } }
    class B<T: type> { constructor(ref x: T) {} m(ref x: T): void {} }
    class B<uint8> extends A {}
    let x: uint8 = 1;
    const K = B.<uint8>;
    const b = new K(ref x);
    const first = x;
    b.m(ref x);
    String(first) + "/" + String(x);
  `)).toBe('9/7');
});

test('an inherited value constructor cannot satisfy a reference contract', () => {
  expect(evaluated(`
    let calls = 0;
    class A { constructor(x: uint8) { calls++; } }
    class B<T: type> { constructor(ref x: T) {} }
    class B<uint8> extends A {}
    let result = "";
    try { B.<uint8>; } catch (e) { result = e.name; }
    result + "/" + String(calls);
  `)).toBe('TypeError/0');
});

test('implicit typed constructor contracts preserve both zero and the largest accepted count', () => {
  for (const source of [
    'class B<T: type> { x: T; } class B<uint8> { x: uint8 = 0; constructor(x: uint8) {} }',
    'class B<T: type> { x: T; constructor(x?: T) {} } class B<uint8> { x: uint8 = 0; }',
  ]) {
    expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_SPECIALIZATION_CONTRACT' } });
  }
  for (const source of [
    'class A { constructor(x: uint8) {} } class B<T: type> { x: T; } class B<uint8> extends A { x: uint8 = 0; }',
    'class A {} class B<T: type> { x: T; constructor(x?: T) {} } class B<uint8> extends A { x: uint8 = 0; }',
  ]) {
    expect(observeScript(source + ' B.<uint8>;')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  }
  expect(evaluated('class B<T: type> { x: T; } class B<uint8> { x: uint8 = 0; constructor(x: uint8 = 7) { this.x = x; } }'
    + 'String(new B.<uint8>().x);')).toBe('7');
});

test('public string keys beginning with # remain distinct from private names', () => {
  expectStaticTypeError('class B<T: type> { "#x": T; } class B<uint8> {}');
  expectStaticTypeError('class B<T: type> { ["#x"](): T { throw 0; } } class B<uint8> {}');
  expect(evaluated('class B<T: type> { #x: T; } class B<uint8> {} B.<uint8>; "ok";')).toBe('ok');
});

test('inherited symbol keys compare by identity and use their description in diagnostics', () => {
  const group = `
    const key = Symbol("run");
    const other = Symbol("run");
    class A { [key](x: uint8): uint8 { return x; } }
    class B<T: type> { [key](x: T): T { return x; } }
    class B<uint8> extends A {}
  `;
  expect(evaluated(group + 'const b = new B.<uint8>(); String(b[key](9));')).toBe('9');
  expect(evaluated(group.replace('class A { [key]', 'class A { [other]')
    + 'let result = ""; try { B.<uint8>; } catch (e) { result = e.message; } result;')).toContain('[run]');
});

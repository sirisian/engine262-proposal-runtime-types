import { describe, expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, expectThrown, expectThrownKind } from '../harness.mts';

/**
 * Until a class defines a field that it declares with a type, a read of the field
 * gives the default of the type, and never undefined (#sec-typed-classes).
 */

const base = 'let log = ""; class B { constructor() { this.m(); } m() {} } ';

describe('a base constructor calls a method that reads a field of the derived class', () => {
  test.each([
    ['a number', 'f: uint8 = 5;', 'this.f', '0'],
    ['a field without an initializer', 'f: uint8;', 'this.f', '0'],
    ['a string', "f: string = 'x';", '`[${this.f}]`', '[]'],
    ['a Boolean', 'f: boolean = true;', 'this.f', 'false'],
    ['a field that may be null', 'f: B | null = new Date() && null;', 'this.f', 'null'],
    ['a literal type', "f: 'on' = 'on';", 'this.f', 'on'],
    ['an array', 'f: [2].<uint8> = [1, 2];', '`${this.f.length} ${this.f[1]}`', '2 0'],
    ['a value class', 'f: P = new P();', 'this.f.x', '0'],
    ['a computed name', "['a' + 'b']: uint8 = 5;", 'this.ab', '0'],
    ['a field typed any', 'f: any = 5;', 'this.f', 'undefined'],
    ['a field without a type', 'f = 5;', 'this.f', 'undefined'],
  ])('%s', (_, field, read, answer) => {
    const source = `value class P { x: uint8 = 1; } ${base} class D extends B { ${field} m() { log += ${read}; } }`;
    expect(evaluated(`${source} new D(); log;`)).toBe(answer);
    expect(evaluated(`${source} class E extends D { constructor() { super(); } } new E(); log;`)).toBe(answer);
  });

  test('a type without a default has no value to give', () => {
    const source = (field: string) => `${base} class C { x: uint8 = 1; } class D extends B { ${field} m() { this.f; } } new D();`;
    expectThrown(source('f: C = new C();'), 'before its initializer has run');
    expectThrown(source('f: () => void = () => {};'), 'before its initializer has run');
    expectThrown(source('f: C; constructor() { super(); this.f = new C(); }'), 'before its constructor has assigned it');
  });

  test('each read gives the same value', () => {
    expect(evaluated(`${base} class D extends B { f: [].<uint8> = [7]; m() { log += this.f === this.f; } } const d = new D(); log + d.f[0];`)).toBe('true7');
  });

  test('the definition gives the field its value', () => {
    expect(evaluated(`${base} class D extends B { f: uint8 = 5; m() { log += this.f; } } const d = new D(); d.m(); log;`)).toBe('05');
    expect(evaluated(`${base} class D extends B { f: uint8 = 5; m() { log += this.f; } } class E extends D { g: uint8 = 6; m() { super.m(); log += this.g; } } const e = new E(); e.m(); log;`)).toBe('0056');
  });

  test('a store before the definition is of the type, and the definition replaces it', () => {
    expect(evaluated(`${base} class D extends B { f: uint8 = 5; m() { this.f = 7; log += this.f; } } const d = new D(); log + d.f;`)).toBe('75');
    expectThrownKind(`${base} class D extends B { f: uint8 = 5; m() { const v: any = 'x'; this.f = v; } } new D();`, 'TypeError');
    expectThrownKind('function B() { this.f = "x"; } class D extends B { f: uint8 = 5; } new D();', 'TypeError');
  });

  test('a member that the instance inherits is found first', () => {
    expect(evaluated(`let log = ''; class B { get f(): uint8 { return 9; } constructor() { this.m(); } m() {} }
      const D: any = eval('class D extends B { m() { log += this.f; } }; D'); new D(); log;`)).toBe('9');
    expect(evaluated('let log = ""; function B() { this.m(); } B.prototype.f = 9; class D extends B { f: uint8 = 5; m() { log += this.f; } } const d = new D(); log + d.f;')).toBe('95');
  });
});

describe('an initializer reads a field that its class defines later', () => {
  test.each([
    ['a number', 'class A { a: any = this.b; b: uint8 = 5; } String(new A().a);', '0'],
    ['through a method', 'class A { a: uint8 = this.next(); b: uint8 = 5; next(): uint8 { return this.b; } } String(new A().a);', '0'],
    ['itself', 'class A { a: uint8 = 1; b: uint8 = this.b + 2; } String(new A().b);', '2'],
    ['an earlier field', 'class A { b: uint8 = 5; a: any = this.b; } String(new A().a);', '5'],
    ['a field without a type', 'class A { a: any = this.b; b = 5; } String(new A().a);', 'undefined'],
    ['an application of a generic class', 'class A<T: type> { a: any = this.b; b: T; } String(new A.<uint8>().a);', '0'],
    ['a class filled from a literal', 'value class A { a: uint8 = this.b; b: uint8 = 5; } const x = { b: 7 } := A; `${x.a} ${x.b}`;', '0 7'],
  ])('%s', (_, src, answer) => {
    expect(evaluated(src)).toBe(answer);
  });

  test('a type without a default has no value to give', () => {
    expectThrown('class C { x: uint8 = 1; } class A { a: any = this.b; b: C = new C(); } new A();', 'before its initializer has run');
  });
});

test('a construction that does not run the class leaves no field of it', () => {
  expect(evaluated('class B { constructor() { } } class D extends B { f: uint8 = 5; } const o: any = Reflect.construct(B, [], D); String(o.f) + ("f" in o);')).toBe('undefinedfalse');
  expect(evaluated('class B { constructor() { } } class D extends B { f: uint8 = 5; } const o: any = Reflect.construct(D, [], D); String(o.f) + ("f" in o);')).toBe('5true');
});

test('code without types keeps what JavaScript does', () => {
  const source = 'let log = ""; class B { constructor() { this.m(); } m() {} } class D extends B { f = 5; m() { log += this.f; } } new D(); log;';
  expect(evaluated(source)).toBe('undefined');
  expect(evaluatedFlagOff(source)).toBe('undefined');
});

describe('the first initializer runs before its own field is defined', () => {
  test.each(['', 'before: uint8;', 'before = 0;'])('reads the same default after "%s"', (before) => {
    expect(evaluated(`class A { ${before} x: uint8 = this.x + 1; } String(new A().x);`)).toBe('1');
  });

  test('a method sees the default and an alias cannot store out of range', () => {
    expect(evaluated('class A { x: uint8 = this.read(); read(): uint8 { return this.x; } } String(new A().x);')).toBe('0');
    expect(evaluated('class A { static x: uint8 = this.x + 1; } String(A.x);')).toBe('1');
    expectThrownKind('function put(o: any) { o.x = 300; } class A { x: uint8 = (put(this), 1); } new A();', 'RangeError');
    expectThrown('class C { z: uint8 = 1; } class A { x: C = this.x; } new A();', 'before its initializer has run');
  });
});

describe('provisional fields belong to a particular construction', () => {
  test.each(['', 'static '])('returning the object of another initializer keeps %sfield checks', (kind) => {
    const source = (store: string) => `
      function poke(o: any) { Reflect.construct(function () { return o; }, [], Date); ${store} }
      class A { ${kind}a: any = poke(this); ${kind}b: any = this.c; ${kind}c: uint8 = 3; }
      String(${kind ? 'A' : 'new A()'}.b);
    `;
    expect(evaluated(source(''))).toBe('0');
    expectThrownKind(source('o.c = "bad";'), 'TypeError');
  });

  test.each(['', 'return {};', 'throw 1;'])('cleans the originally allocated receiver on "%s"', (end) => {
    const source = `
      let escaped: any;
      let before;
      class Base { constructor() { escaped = this; before = escaped.x; ${end} } }
      class Derived extends Base { x: uint8 = 7; }
      try { Reflect.construct(Base, [], Derived); } catch {}
      String(before) + "/" + String(escaped.x);
    `;
    expect(evaluated(source)).toBe('0/undefined');
  });

  test('a field remains pending through implicit, explicit and arrow super calls', () => {
    expect(evaluated(`
      let seen = "";
      class B { constructor() { const o: any = this; seen += String(o.x); } }
      class M extends B { constructor() { (() => super())(); const o: any = this; seen += String(o.x); } }
      class N extends M {}
      class D extends N { x: uint8 = 5; }
      const d = new D();
      seen + String(d.x);
    `)).toBe('005');
  });
});

test('abrupt completion removes only unfilled fields from an escaped receiver', () => {
  expect(evaluated(`
    let escaped: any;
    class Base { constructor() { escaped = this; escaped.x = 3; throw 1; } }
    class Derived extends Base { x: uint8 = 7; y: uint8 = 8; }
    try { new Derived(); } catch {}
    String(escaped.x) + "/" + String(escaped.y);
  `)).toBe('3/undefined');
});

test('a throwing static initializer escapes named evaluation of a class expression', () => {
  expect(evaluated(`
    function fail() { throw 42; }
    let seen = 0;
    try { const K = class { static x: uint8 = fail(); }; } catch (e) { seen = e; }
    String(seen);
  `)).toBe('42');
});

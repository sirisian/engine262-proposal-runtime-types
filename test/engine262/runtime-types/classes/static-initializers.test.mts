import { describe, expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrown, expectThrownKind } from '../harness.mts';

/**
 * A class is a type from the point where its elements are evaluated, so the
 * initializers of its static fields and its static blocks can use it as one, and
 * a typed static field holds the default of its type until it is defined
 * (#sec-typed-classes).
 */

describe('a class is a type for its own static initializers', () => {
  const registry = "const registry: Map.<type, string> = new Map(); ";
  test.each([
    ['this as a value of type', `${registry}class A { x: uint8 = 1; static { registry.set(this, 'a'); } } registry.get(A);`, 'a'],
    ['its name as a value of type', `${registry}class A { x: uint8 = 1; static { registry.set(A, 'a'); } } registry.get(A);`, 'a'],
    ['a field typed type', 'class A { x: uint8 = 1; static self: type = this; } String(A.self === A);', 'true'],
    ['a test', 'class A { x: uint8 = 1; static ok = new A() is A; } String(A.ok);', 'true'],
    ['a test in a method that an initializer calls', `class Color { r: uint8; constructor(r: uint8) { this.r = r; }
      static same(a: any, b: any) { return a is Color && b is Color && a.r === b.r; }
      static red = new Color(255); static ok = Color.same(Color.red, Color.red); } String(Color.ok);`, 'true'],
    ['an annotation in a static block', `class Color { r: uint8 = 1; static red: any = new Color();
      static { const c: Color = Color.red; this.first = c.r; } static first: any; } String(Color.first);`, 'undefined'],
    ['a type argument', 'class A { x: uint8 = 1; static all: Map.<string, A> = new Map(); static { A.all.set("a", new A()); } } A.all.size;', '1'],
    ['a class expression', 'const C = class { x: uint8 = 1; static ok = this is type; }; String(C.ok);', 'true'],
    ['a named class expression', 'const C = class D { x: uint8 = 1; static ok = new D() is D; }; String(C.ok);', 'true'],
    ['reflection', 'class A { x: uint8 = 1; static ok = Reflect.typeOf(new A()) === type A; } String(A.ok);', 'true'],
    ['an application of a generic class', 'class A<T: type> { x: T; static ok = new A.<T>() is A.<T>; static own = this is type; } String(A.<uint8>.ok && A.<uint8>.own);', 'true'],
    ['an interface that it implements', 'interface Named { title: string; } class A implements Named { title: string = "t"; static one: Named = new A(); } A.one.title;', 't'],
  ])('%s', (_, src, answer) => {
    expect(evaluated(src)).toBe(answer);
  });

  test.each([
    ['its size', 'value class P { x: float32; y: float32; static size = P.byteLength; } P.size;', '8'],
    ['an array of it', 'value class P { x: uint8 = 1; static all = new [4].<P>(); } P.all.byteLength;', '4'],
    ['a field of its own type', 'value class P { x: uint8 = 1; static origin: P; } P.origin.x;', '0'],
    ['an element that it fills', 'value class P { x: uint8 = 1; static origin = new P(); static two: [2].<P> = [P.origin, P.origin]; } P.two[1].x;', '1'],
  ])('a value class has its layout there: %s', (_, src, answer) => {
    expect(evaluated(src)).toBe(answer);
  });

  test('a class that breaks its interface runs no static initializer', () => {
    expect(evaluated(`let log = ''; interface Named { title: string; } function base() { return class { }; }
      try { class A extends base() implements Named { static { log += 'ran'; } } } catch (e) { log += e.name; } log;`)).toBe('TypeError');
  });

  test('an application whose static block throws is evaluated again', () => {
    expect(evaluated(`const state = { fail: true };
      class G<T: type> { x: T; static { if (state.fail) throw new Error('no'); } }
      let log = ''; try { new G.<uint8>(); } catch (e) { log = e.message; }
      state.fail = false; const g: G.<uint8> = new G.<uint8>();
      log + ' ' + (g is G.<uint8>) + ' ' + (Reflect.typeOf(g) === type G.<uint8>);`)).toBe('no true true');
  });

  test('a static block can store a member that a type answers for', () => {
    expect(evaluated("class Font { size: uint8 = 1; static { this.family = 'Arial'; } } Font.family;")).toBe('Arial');
    expect(evaluated("class Font { size: uint8 = 1; } class Sans extends Font { static { this.family = 'Arial'; } } Sans.family;")).toBe('Arial');
    expectThrownKind("class Font { size: uint8 = 1; } const f: any = Font; f.family = 'Arial';", 'TypeError');
    expect(evaluated('class Font { size: uint8 = 1; static before = this.hasLayout; } String(Font.before);')).toBe('false');
  });
});

describe('a typed static field before its definition', () => {
  test.each([
    ['holds the default of its type', 'class A { static seen: any = A.count; static count: uint32 = 5; } A.seen;', '0'],
    ['for a static block as well', `let log = ''; class A { static a: uint8 = (log += 'a', 1); static { log += 'b' + this.c; }
      static c: uint8 = (log += 'c', 2); static { log += 'd' + this.c; } } log;`, 'ab0cd2'],
    ['is null where its type admits null', 'class A { static seen: any = A.first; static first: A | null = new A(); } String(A.seen);', 'null'],
    ['gives one array at each read', 'class A { static seen: any = [A.v, A.v]; static v: [].<uint8> = [1]; } String(A.seen[0] === A.seen[1] && A.seen[0] !== A.v);', 'true'],
    ['counts from its default', 'class A { static seen: any; static { A.count += 2; this.seen = A.count; } static count: uint32 = 5; } A.count;', '5'],
    ['is no property yet', "class A { static seen = 'count' in this; static count: uint32 = 5; } String(A.seen);", 'false'],
    ['keeps its place among the properties', 'class A { static a = 1; static { A.b; } static b: uint8 = 2; static c = 3; } Object.keys(A).join();', 'a,b,c'],
    ['is read through a subclass', 'class A { static make: any = () => B.count; static count: uint32 = 5; } class B extends A { } A.make();', '5'],
  ])('%s', (_, src, answer) => {
    expect(evaluated(src)).toBe(answer);
  });

  test('throws where its type has no default', () => {
    expectThrown('class A { x: uint8; static seen: any = A.one; static one: A = new A(); }', 'read before its initializer has run');
    expectThrown('class A { static seen: any = A.when; static when: Date = new Date(); }', 'read before its initializer has run');
  });

  test('takes only values of its type', () => {
    expectStaticTypeError("class A { static { A.count = 'x'; } static count: uint32 = 5; }");
    expectThrownKind("class A { static { const a: any = A; a.count = 'x'; } static count: uint32 = 5; }", 'TypeError');
  });
});

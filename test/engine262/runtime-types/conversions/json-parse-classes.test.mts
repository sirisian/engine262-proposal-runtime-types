import { expect, test } from 'vitest';
import { evaluated, expectThrown, observeScript } from '../harness.mts';

/**
 * Question AK, AK2: `JSON.parse.<C>` builds a class by the rule an object literal converted to it
 * follows (#sec-object-literal-conversion).
 *
 * The engine built a class from JSON only where the class declares a conversion from the parsed
 * object, or is a value class that declares a constructor. Otherwise `JSON.parse.<V>('{"x": 3}')`
 * made an object of V's shape that was not a V, and threw: for a class with no constructor, for a
 * value class with none, and for a class held by reference that declares one. Now a class with no
 * constructor in its chain, and a value class, is filled from the parsed object, nested and in
 * arrays: each key names a field, a field the text omits takes its initializer, and a key no field
 * has is refused. A class held by reference that declares a constructor is built only by a
 * conversion it declares, and is otherwise refused, before running where the class is written.
 */

const V = 'class V { x: uint8 = 0; y: uint8 = 5; }';

test('a class filled from a literal is filled from the parsed object', () => {
  expect(evaluated(`${V} const v = JSON.parse.<V>('{"x": 3, "y": 2}'); String(v instanceof V) + String(v.x) + String(v.y) + String(Object.isSealed(v));`))
    .toBe('true32true');
  // An omitted field takes its initializer, as the literal's does.
  expect(evaluated(`${V} String(JSON.parse.<V>('{"x": 3}').y);`)).toBe('5');
  expect(evaluated('value class P { x: uint8 = 0; y: uint8 = 0; } const p = JSON.parse.<P>(\'{"x": 1, "y": 2}\'); String(p.x + p.y);')).toBe('3');
  expect(evaluated('value class P { x: uint8 = 0; constructor(x: uint8) { this.x = x; } } String(JSON.parse.<P>(\'{"x": 7}\').x);')).toBe('7');
  expect(evaluated('class Box<T: type> { v: T; } const b = JSON.parse.<Box.<uint8>>(\'{"v": 3}\'); String(b.v) + String(b instanceof Box);')).toBe('3true');
  // What `JSON.stringify` writes, the parse reads back.
  expect(evaluated(`${V} const v = new V(); v.x = 9; const w = JSON.parse.<V>(JSON.stringify(v)); String(w.x) + String(w.y);`)).toBe('95');
});

test('nested classes, arrays of them and the optional class are built', () => {
  expect(evaluated(`${V} class H { p: V = new V(); n: uint8 = 0; } const h = JSON.parse.<H>('{"p": {"x": 9}, "n": 1}'); String(h.p instanceof V) + String(h.p.x) + String(h.p.y);`))
    .toBe('true95');
  expect(evaluated(`${V} const a = JSON.parse.<[].<V>>('[{"x": 1}, {"x": 2}]'); String(a[1] instanceof V) + String(a[1].x);`)).toBe('true2');
  expect(evaluated(`${V} class H { items: [].<V> = []; } String(JSON.parse.<H>('{"items": [{"x": 4}]}').items[0].x);`)).toBe('4');
  expect(evaluated(`${V} String(JSON.parse.<V | null>('{"x": 4}')?.x) + String(JSON.parse.<V | null>('null'));`)).toBe('4null');
});

test('each member is checked at its field\'s type, and an unknown key is refused', () => {
  expectThrown(`${V} JSON.parse.<V>('{"x": 3, "z": 1}');`, 'unknown key');
  expectThrown(`${V} JSON.parse.<V>('{"x": 300}');`, 'at .x: expected uint8, got 300');
  expectThrown(`${V} JSON.parse.<V>('{"x": "a"}');`, 'at .x: expected uint8');
  expectThrown(`${V} JSON.parse.<V>('[1]');`, 'expected V');
});

test('a class held by reference that declares a constructor is built only by a conversion it declares', () => {
  expect(observeScript('class C { x: uint8; constructor(x: uint8) { this.x = x; } } JSON.parse.<C>(\'{"x": 1}\');'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-explicit-conversion' } });
  const C = 'class C { x: uint8; constructor(a: uint8, b: uint8) { this.x = a + b; } operator C(o: { x: uint8 }) { return new C(o.x, 0); } }';
  expect(evaluated(`${C} const c = JSON.parse.<C>('{"x": 7}'); String(c instanceof C) + String(c.x);`)).toBe('true7');
  // Where the class is reached only when the text is read, the refusal is a TypeError then.
  expectThrown('class C { x: uint8; constructor(x: uint8) { this.x = x; } } JSON.parse.<[].<C>>(\'[{"x": 1}]\');', 'declares a constructor');
  expectThrown('class C { x: uint8; constructor(x: uint8) { this.x = x; } } class H { c: C | null = null; } JSON.parse.<H>(\'{"c": {"x": 1}}\');',
    'expected null or C');
});

test('a supplied wide field skips its initializer and is exact for subsequent fields', () => {
  expect(evaluated(`let seen = "";
    class A { x:uint64 = (seen += "x", 1); y:uint64 = (seen += "y", this.x); }
    const a = JSON.parse.<A>('{"x":9007199254740993}'); String(a.y) + "/" + seen;`)).toBe('9007199254740993/y');
  expect(evaluated(`class Box<T: type> { x: T; }
    String(JSON.parse.<[].<Box.<uint64>>>('[{"x":18446744073709551615}]')[0].x);`)).toBe('18446744073709551615');
});

test('a declared conversion receives exact integer members once, preserving additional properties', () => {
  expect(evaluated(`let calls = 0;
    class C {
      id: uint64;
      constructor(a: uint64, b: uint8) { this.id = a; }
      operator C(o: { id: uint64 }) { calls++; return new C(o.id, 0); }
    }
    const a = JSON.parse.<C>('{"id":18446744073709551615,"extra":1}'); String(a.id) + "/" + calls;`))
    .toBe('18446744073709551615/1');
  expect(evaluated(`let saved;
    class A { constructor(o: { n: uint64 }) { saved = o; } }
    JSON.parse.<A>('{"n":9007199254740993,"other":9007199254740993}'); String(saved.n) + "/" + String(saved.other);`))
    .toBe('9007199254740993/9007199254740992');
  expect(evaluated(`class A { x: uint64; constructor(o: {x: [].<uint64>}) { this.x = o.x[1]; } }
    String(JSON.parse.<A>('{"x":[9007199254740992,9007199254740993]}').x);`)).toBe('9007199254740993');
});

test('source digits stay inside the selected typed parameter binding', () => {
  expect(evaluated(`class A { x: number; constructor(o: { x: number }) { this.x = o.x; } }
    String(JSON.parse.<A>('{"x":9007199254740993}').x);`)).toBe('9007199254740992');
  expect(evaluated(`let saved; class A { constructor(o: any) { saved = o; } }
    JSON.parse.<A>('{"n":9007199254740993}'); const v: {n:uint64} = saved; String(v.n);`)).toBe('9007199254740992');
  // A failed arm can replace a value. A subsequent arm sees the current member.
  expect(evaluated(`let calls = 0;
    class A { constructor(o: any) { calls++; o.x = 7; throw 42; } }
    const a: any = JSON.parse.<A | { x: uint64 }>('{"x":9007199254740993}'); String(a.x) + "/" + calls;`)).toBe('7/1');
});

test('syntax errors precede conversion effects and bad integers fail before the conversion body', () => {
  const C = 'let calls = 0; class C { x: uint64; constructor(o: { x: uint64 }) { calls++; this.x = o.x; } }';
  expect(evaluated(`${C} let why; try { JSON.parse.<[].<C>>('[{"x":1},{"x":1.1},]'); } catch (e) { why = e.name; }
    why + "/" + calls;`)).toBe('SyntaxError/0');
  expect(evaluated(`${C} let why; try { JSON.parse.<C>('{"x":1e-9999}'); } catch (e) { why = e.name; }
    why + "/" + calls;`)).toBe('TypeError/0');
  expectThrown(`${C} JSON.parse.<{a:C}>('{"a":{"x":1.00000000000000001}}');`, 'at .a.x: expected uint64, got 1.00000000000000001');
});

test('a write of the same Number ends the old token, an attribute change preserves it', () => {
  const retry = (edit: string) => `class A { constructor(o: any) { ${edit} throw 42; } }
    const a: any = JSON.parse.<A | { x: uint64 }>('{"x":9007199254740993}'); String(a.x);`;
  expect(evaluated(retry('o.x = 9007199254740992;'))).toBe('9007199254740992');
  expect(evaluated(retry('Object.defineProperty(o, "x", { enumerable: false });'))).toBe('9007199254740993');
  expect(evaluated(retry('Object.defineProperty(o, "x", { get() { return 9007199254740992; } });'))).toBe('9007199254740992');
});

test('a source is local to a parse and nested parameter bindings use their own fields', () => {
  expect(evaluated(`let calls = 0;
    class A { x:uint64; constructor(o:{x:uint64}) {
      calls++; this.x = o.x; JSON.parse.<uint64>("18446744073709551615");
    } }
    const arr = JSON.parse.<[].<A>>('[{"x":9007199254740992},{"x":9007199254740993}]');
    String(arr[0].x) + "/" + String(arr[1].x) + "/" + calls;`)).toBe('9007199254740992/9007199254740993/2');
  expect(evaluated(`class A { x:uint64; constructor(o:{x:uint64}) { this.x = o.x; } }
    class B { x:uint64; constructor(o:{a:A}) { this.x = o.a.x; } }
    String(JSON.parse.<B>('{"a":{"x":9007199254740993}}').x);`)).toBe('9007199254740993');
  expect(evaluated(`let hits = 0;
    Object.defineProperty(Object.prototype, "x", { get() { hits++; return 42; } });
    const a = JSON.parse.<{x:uint64}>("{}"); String(a.x) + "/" + hits;`)).toBe('42/1');
});

test('a conversion parameter ranks numeric alternatives with the supplied integer', () => {
  for (const type of ['uint64 | float64', 'float64 | uint64', 'uint64 | string', 'uint.<128> | float32']) {
    expect(evaluated(`class C { text:string; constructor(o:{n:${type}}) { this.text = String(o.n); } }
      JSON.parse.<C>('{"n":18446744073709551615}').text;`)).toBe('18446744073709551615');
  }
});

import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: a test of a value of a union rules out the alternatives
 * that it leaves no value, also those that mention a type parameter. The others
 * stay as they are written, so that the value goes where the parameter does.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;
const Node = 'class Node<T: type> { value: T; next: Node.<T> | null = null; constructor(value: T) { this.value = value; } } ';
const list = 'const n = new Node.<uint8>(1); n.next = new Node.<uint8>(2);';

test('a null test leaves the alternative of a type parameter', () => {
  for (const body of ['if (x === null) return y; return x;', 'if (x !== null) { return x; } return y;', 'return x === null ? y : x;', 'return x !== null ? x : y;', 'if (x == null) return y; return x;',
    'if (x === null) throw y; const z: T = x; return z;', 'while (x === null) { return y; } return x;', 'return x ?? y;']) {
    expect(evaluated(`function f<T: type>(x: T | null, y: T): T { ${body} } String(f.<uint8>(1, 2));`), body).toBe('1');
  }
  expect(evaluated('function f<T: type>(x: T | undefined, y: T): T { if (x === undefined) return y; return x; } String([f.<uint8>(undefined, 2), f.<uint8 | null>(null, 2)]);')).toBe('2,');
  // What is left can still be null where T admits it, and no more than T.
  expect(rule('function f<T: type>(x: T | null): uint8 { if (x === null) return 0; return x; }')).toBe('rt-assignability');
  expect(rule('function f<T: type>(x: T | null): T { if (x !== null) return x; return x; }')).toBe('rt-assignability');
});

test('a list, a tree and a cache of any type can be written', () => {
  expect(evaluated(`${Node} function last<T: type>(node: Node.<T>): T { while (node.next !== null) node = node.next; return node.value; } ${list} String(last(n));`)).toBe('2');
  expect(evaluated(`${Node} function length<T: type>(node: Node.<T> | null): uint32 { let n: uint32 = 0; let at = node; while (at !== null) { n += 1; at = at.next; } return n; } ${list} String(length(n));`)).toBe('2');
  expect(evaluated(`${Node} class List<T: type> { head: Node.<T> | null = null; push(v: T) { const n = new Node.<T>(v); if (this.head !== null) n.next = this.head; this.head = n; }
    first(): T { if (this.head === null) throw new Error('empty'); return this.head.value; } } const l = new List.<uint8>(); l.push(1); l.push(2); String(l.first());`)).toBe('2');
  expect(evaluated('class Tree<T: type> { left: Tree.<T> | null = null; size(): uint32 { return this.left === null ? 1 : 1 + this.left.size(); } } const t = new Tree.<string>(); t.left = new Tree.<string>(); String(t.size());')).toBe('2');
  expect(evaluated("class Cache<K: type, V: type> { m: Map.<K, V> = new Map(); get(k: K, make: () => V): V { const v = this.m.get(k); if (v !== undefined) return v; const n = make(); this.m.set(k, n); return n; } } const c = new Cache.<string, uint8>(); String([c.get('a', () => 1), c.get('a', () => 2)]);")).toBe('1,1');
  // A call may have stored to the field in between.
  expectStaticTypeError(`${Node} class List<T: type> { head: Node.<T> | null = null; clear() { this.head = null; } first(): T { if (this.head === null) throw 1; this.clear(); return this.head.value; } }`);
});

test('typeof, is, instanceof and truth sort the alternatives', () => {
  const f = (type: string, body: string, ...values: string[]) => evaluated(`${Node} function f<T: type>(x: ${type}): any { ${body} } String([${values.map((value) => `f.<uint8>(${value})`)}]);`);
  expect(f('[].<T> | string', "if (typeof x === 'string') return x.length; return x[0];", '[7]', "'abc'")).toBe('7,3');
  expect(f('[].<T> | string', 'return x is string ? x.length : x[0];', '[7]', "'abc'")).toBe('7,3');
  expect(f('T | string', "if (typeof x === 'string') return x.length; const y: T = x; return y;", '7', "'abc'")).toBe('7,3');
  expect(f('T | string | undefined', "if (typeof x !== 'string') { const y: T | undefined = x; return y; } return x.length;", '7', "'abc'", 'undefined')).toBe('7,3,');
  expect(f('T | Date | string', "if ('string' === typeof x) return x.length; return 0;", '7', "'abc'", 'new Date(0)')).toBe('0,3,0');
  expect(rule("function f<T: type>(x: T | number): number { if (typeof x === 'number') return x; return 1; }")).toBe('rt-assignability');
  expect(f('T | (() => T)', "if (typeof x === 'function') return 0; const y: T = x; return y;", '7', '() => 7')).toBe('7,0');
  expect(f('string | (() => T)', "if (typeof x === 'function') return x(); return x.length;", "'abc'", '() => 7')).toBe('3,7');
  expect(f('Node.<T> | string', 'if (x instanceof Node) return x.value; return x.length;', "'abc'", 'new Node.<uint8>(7)')).toBe('3,7');
  expect(f('[].<T> | null', 'if (!x) return 0; return x.length;', '[7]', 'null')).toBe('1,0');
  expect(f('[].<T> | null', 'return x && x.length;', '[7]', 'null')).toBe('1,');
  expect(f("{ kind: 'a', v: T } | { kind: 'b', s: string }", "return x.kind === 'a' ? x.v : x.s;", "{ kind: 'a', v: 7 }", "{ kind: 'b', s: 'abc' }")).toBe('7,abc');
});

test('a test for a type that is made of the parameter leaves that type', () => {
  const f = (type: string, body: string, ...values: string[]) => evaluated(`${Node} function f<T: type>(x: ${type}): any { ${body} } String([${values.map((value) => `f.<uint8>(${value})`)}]);`);
  expect(f('T | Node.<T>', 'if (x is Node.<T>) return x.value; const y: T = x; return y;', '3', 'new Node.<uint8>(7)')).toBe('3,7');
  expect(f('T | Node.<T>', 'if (x is Node.<T>) { const n: Node.<T> = x; return n.value; } return x;', '3', 'new Node.<uint8>(7)')).toBe('3,7');
  expect(f('T | [].<T>', 'if (x is [].<T>) return x[0]; const y: T = x; return y;', '3', '[7]')).toBe('3,7');
  expect(f('T | [].<T>', 'const list: [].<T> = Array.isArray(x) ? x : [x]; return list.length;', '3', '[7, 8]')).toBe('1,2');
  expect(f('string | [].<T>', 'if (Array.isArray(x)) return x[0]; return x.length;', "'abc'", '[7]')).toBe('3,7');
  expect(f('string | Promise.<T>', 'if (x instanceof Promise) return 0; return x.length;', "'abc'", 'Promise.resolve(uint8(7))')).toBe('3,0');
  expect(f('string | Map.<string, T>', "if (x instanceof Map) return x.get('a'); return x.length;", "'abc'", "new Map.<string, uint8>([['a', 7]])")).toBe('3,7');
  expect(f('[T] | [T, T]', 'if (x.length === 2) return x[1]; return x[0];', '[3]', '[3, 7]')).toBe('3,7');
  expect(f('T | Node.<T>', 'switch (true) { case x is Node.<T>: return x.value; default: { const y: T = x; return y; } }', '3', 'new Node.<uint8>(7)')).toBe('3,7');
  expect(evaluated(`${Node} class Box<T: type> { v: T | [].<T>; constructor(v: T | [].<T>) { this.v = v; } all(): [].<T> { return Array.isArray(this.v) ? this.v : [this.v]; } } String([new Box.<uint8>(5).all().length, new Box.<uint8>([5, 6]).all().length]);`)).toBe('1,2');
  // It leaves no more than that.
  expect(rule(`${Node} function f<T: type>(x: T | Node.<T>): string { if (x is Node.<T>) return x.value; return ''; }`)).toBe('rt-assignability');
  expect(rule('function f<T: type>(x: string | [].<T>): string { if (Array.isArray(x)) return x[0]; return x; }')).toBe('rt-assignability');
});

test('a test for a class leaves the class, with the arguments that it has there', () => {
  const Shapes = 'class Shape<T: type> { } class Circle<T: type> extends Shape.<T> { r: T; constructor(r: T) { super(); this.r = r; } } class Square<T: type> extends Shape.<T> { w: T; constructor(w: T) { super(); this.w = w; } } ';
  for (const sealed of ['', 'sealed abstract ']) {
    for (const check of ['x is Circle.<T>', 'x instanceof Circle']) {
      const f = (type: string, result: string): string => `let out; { ${sealed}${Shapes} function f<T: type>(x: ${type}): ${result} { if (${check}) { return x.r; } throw 1; } out = f.<uint8>(new Circle.<uint8>(5)); } String(out);`;
      expect(evaluated(f('Shape.<T>', 'T')), sealed + check).toBe('5');
      expect(evaluated(f('Shape.<T> | null', 'T')), sealed + check).toBe('5');
      // Which application an instance of an open class is, `instanceof` doesn't say.
      if (sealed || check !== 'x instanceof Circle') expect(rule(f('Shape.<T>', 'string')), sealed + check).toBe('rt-assignability');
    }
  }
});

test('a guard with parameters of its own sorts the alternatives', () => {
  const present = 'function isPresent<U: type>(x: U | null | undefined): x is U { return x != null; } ';
  expect(evaluated(`${present} function f(x: string | null): string { if (isPresent(x)) return x; return 'none'; } f('a') + f(null);`)).toBe('anone');
  expect(evaluated(`${present} function f(x: string | null): string { if (!isPresent(x)) return 'none'; return x; } f('a') + f(null);`)).toBe('anone');
  expect(evaluated(`${present} function f<T: type>(x: T | null, y: T): T { if (isPresent(x)) return x; return y; } String([f.<uint8>(1, 2), f.<uint8>(null, 2)]);`)).toBe('1,2');
  expect(evaluated(`${Node}${present} function f<T: type>(x: Node.<T> | null, y: T): T { if (isPresent(x)) return x.value; return y; } String([f.<uint8>(new Node.<uint8>(1), 2), f.<uint8>(null, 2)]);`)).toBe('1,2');
  const isNode = 'function isNode<U: type>(x: U | Node.<U>): x is Node.<U> { return x is Node.<U>; } ';
  for (const call of ['isNode(x)', 'isNode.<T>(x)']) {
    expect(evaluated(`${Node}${isNode} function f<T: type>(x: T | Node.<T>): T { if (${call}) return x.value; return x; } String([f.<uint8>(3), f.<uint8>(new Node.<uint8>(7))]);`), call).toBe('3,7');
  }
  expect(evaluated(`${Node} function f<T: type>(x: T | Node.<T>): T { const isNode = (y: T | Node.<T>): y is Node.<T> => y is Node.<T>; if (isNode(x)) return x.value; return x; } String([f.<uint8>(3), f.<uint8>(new Node.<uint8>(7))]);`)).toBe('3,7');
  expect(rule(`${present} function f(x: string | null): uint8 { if (isPresent(x)) return x; return 0; }`)).toBe('rt-assignability');
});

test('a test that nothing is left for is refused in generic code too', () => {
  expect(rule("function f<T: type>(x: [].<T>): any { if (typeof x === 'string') return 1; return 2; }")).toBe('rt-impossible-test');
  expect(rule('function f<T: type>(x: [].<T> | null): any { if (x === null) return 1; if (x === null) return 2; return 3; }')).toBe('rt-impossible-test');
  // Nothing is said of the parameter itself.
  expect(evaluated("function f<T: type>(x: T): any { if (typeof x === 'string') return 1; return 2; } String([f('a'), f(1)]);")).toBe('1,2');
});

test('a width doesn\'t keep a union from being narrowed', () => {
  expect(evaluated("function f<N: uint32>(x: uint.<N> | string | null): any { if (x === null) return 0; if (typeof x === 'string') return x.length; return x + 1; } String([f.<8>(null), f.<8>('abc'), f.<8>(7)]);")).toBe('0,3,8');
  expect(evaluated("function f<N: uint32>(x: [N].<uint8> | string): any { return typeof x === 'string' ? x.length : x[0]; } String([f.<1>('abc'), f.<1>([7])]);")).toBe('3,7');
});

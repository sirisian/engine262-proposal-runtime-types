import { describe, expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-type-alias-declarations, #sec-layout-finiteness: a union that leaves a
 * choice has no single layout, so it is held by reference, and a type may
 * contain itself through one, whichever member comes first. An index signature
 * holds as many properties as an object has, none among them.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;

describe('an alias', () => {
  test('may name itself in a member of one of several object types', () => {
    const Expr = 'type Expr = { k: "num", v: float64 } | { k: "sum", l: Expr, r: Expr }; function value(e: Expr): float64 { return e.k === "num" ? e.v : value(e.l) + value(e.r); } ';
    expect(evaluated(`${Expr} String(value({ k: "sum", l: { k: "num", v: 1 }, r: { k: "sum", l: { k: "num", v: 2 }, r: { k: "num", v: 3 } } }));`)).toBe('6');
    expect(rule(`${Expr} const e: Expr = { k: "sum", l: { k: "num", v: 1 }, r: { k: "num", v: "1" } };`)).toBeDefined();
    expect(evaluated('type Num = { k: "num", v: uint8 }; type Sum = { k: "sum", l: Expr, r: Expr }; type Expr = Sum | Num; const e: Expr = { k: "sum", l: { k: "num", v: 1 }, r: { k: "num", v: 2 } }; String(e.k);')).toBe('sum');
    expect(evaluated('type Tree<T: type> = { leaf: T } | { l: Tree.<T>, r: Tree.<T> }; const t: Tree.<uint8> = { l: { leaf: 1 }, r: { leaf: 2 } }; String("l" in t);')).toBe('true');
  });

  test('may do so beside a value, in a tuple, and in an index signature', () => {
    expect(evaluated('type Nat = 0 | { pred: Nat }; const two: Nat = { pred: { pred: 0 } }; typeof two;')).toBe('object');
    expect(evaluated('type Lisp = string | [Lisp, Lisp]; const l: Lisp = ["a", ["b", "c"]]; String(l);')).toBe('a,b,c');
    expect(evaluated('type Dir = { [name: string]: Dir }; const d: Dir = { a: { b: {} } }; Object.keys(d).join();')).toBe('a');
  });

  test('may not where nothing else can stand in its place', () => {
    for (const source of ['type A = { a: A };', 'type A = { a: B }; type B = { b: A };', 'type A = { a: A } | { a: A };', 'type A = { a: [2].<A> };', 'type A = { a: A | never };', 'type B = A | never; type A = { a: B };', 'type A = { a: A | (A | never) };']) {
      expect(rule(source), source).toBe('rt-layout');
    }
    expect(rule('type A = { a: uint8 } | A;')).toBe('rt-unproductive-type');
  });
});

describe('a value class', () => {
  test('may hold itself beside another type, in any order', () => {
    const Leaf = 'value class Leaf { v: uint8 = 1; } ';
    for (const type of ['Node | Leaf', 'Leaf | Node', 'Node | Leaf | null', 'Node | string', 'uint8 | Node']) {
      expect(rule(`${Leaf} value class Node { next: ${type}; constructor(next: ${type}) { this.next = next; } }`), type).toBeUndefined();
    }
    expect(evaluated(`${Leaf} value class Node { next: Node | Leaf; constructor(next: Node | Leaf) { this.next = next; } } const a = new Node(new Node(new Leaf())), b = a; String([a === b, a.next is Node]);`)).toBe('true,true');
  });

  test('may not hold itself in place, whatever its other fields are', () => {
    for (const field of ['p: P', 'p: P | null', 'p: [2].<P>', 'p: [uint8, P]']) {
      for (const other of ['', 's: uint8;', 's: string;', 's: bigint;', 's: uint8 | string;']) {
        expect(rule(`value class P { ${other} ${field}; }`), `${other} ${field}`).toBe('rt-layout');
      }
    }
    expect(rule('value class P { s: string; q: Q; } value class Q { p: P; }')).toBe('rt-layout');
  });
});

import { expect, test } from 'vitest';
import { evaluated } from '../harness.mts';

const object = 'type A = { next: A | null, value: string }; const a: any = { next: null, value: "x" }; a.next = a;';
const array = 'type A = [].<A>; const a: any = []; a[0] = a;';
const tuple = 'type A = [A | null, string]; const a: any = [null, "x"]; a[0] = a;';

for (const [kind, setup, invalidate] of [
  ['object', object, 'a.value = 1;'],
  ['array', array, 'a[1] = 1;'],
  ['tuple', tuple, 'a[1] = 1;'],
]) {
  test(`a matching cyclic ${kind} passes membership and identity boundaries`, () => {
    expect(evaluated(`${setup}
      function take(z: A) { return z === a; }
      const member = a is A;
      const checked: A = a;
      const explicit = a := A;
      String(member && checked === a && explicit === a && take(a));`)).toBe('true');
  });

  test(`${kind} membership and both conversions reject a bad sibling past a back edge`, () => {
    expect(evaluated(`${setup} ${invalidate}
      let result = String(a is A);
      try { const x: A = a; } catch (e) { result += "," + e.name; }
      try { const y = a := A; } catch (e) { result += "," + e.name; }
      result;`)).toBe('false,TypeError,TypeError');
  });
}

test('the same value at another structural type must still satisfy that type', () => {
  expect(evaluated(`type A = { next: B | null, value: string };
    type B = { next: A | null, value: uint8 };
    const a: any = { next: null, value: "a" }; a.next = a;
    String(a is A);`)).toBe('false');
});

test('a later membership check sees a changed leaf in a two-object cycle', () => {
  expect(evaluated(`${object}
    const b: any = { next: a, value: "y" }; a.next = b;
    const before = a is A;
    b.value = 1;
    String(before) + "," + String(a is A);`)).toBe('true,false');
});

test('a recursive generic refinement must still hold on a cyclic input', () => {
  expect(evaluated(`type Node<T: type> = { next: Node.<T> | null, value: T } where this.value === "ok";
    type Link = Node.<string>;
    const a: any = { next: null, value: "ok" }; a.next = a;
    const before = a is Link;
    a.value = "bad";
    String(before) + "," + String(a is Link);`)).toBe('true,false');
});

test('failed union evidence from a cyclic input cannot validate a bad sibling', () => {
  expect(evaluated(`type A = { next: A | null, x: string } | { next: A | null, y: boolean };
    const a: any = { next: null, y: true }; a.next = a;
    const before = a is A;
    a.y = 1;
    String(before) + "," + String(a is A);`)).toBe('true,false');
});

test('an active pair closes only its edge, leaving sibling checks independent', () => {
  expect(evaluated(`type A = { next: A | null }; type S = { a: A, b: A };
    let hits = 0;
    const a: any = { get next() { hits++; return a; } };
    const s: any = { a, b: a };
    String(s is S) + "," + hits;`)).toBe('true,2');
});

test('an independent membership test inside a getter starts a fresh proof', () => {
  expect(evaluated(`type A = { next: A | null }; let hits = 0;
    const a: any = { get next() { hits++; return hits === 1 ? (a is A ? a : null) : null; } };
    String(a is A) + "," + hits;`)).toBe('true,2');
});

test('admission still protects the elements of the original cyclic array', () => {
  expect(evaluated(`${array} const typed: A = a;
    try { a[1] = 42; "bad write"; } catch (e) { e.name; }`)).toBe('TypeError');
});

test('a pending conversion cannot supply its own result before a leaf is converted', () => {
  expect(evaluated(`type A = { next: A | null, value: uint8 };
    const a: any = { next: null, value: 1 }; a.next = a;
    try { const result: A = a; "premature"; } catch (e) { e.name; }`)).toBe('TypeError');
});

test('a cyclic failed conversion does not preclude a different union alternative', () => {
  expect(evaluated(`type A = { next: A | null, value: uint8 }; type B = { value: uint16 };
    const a: any = { next: null, value: 1 }; a.next = a;
    const result: A | B = a;
    String(result === a) + "," + String(a.value is uint16);`)).toBe('true,true');
});

test('a recursive interface rejects a bad input at its structural boundary', () => {
  expect(evaluated(`interface A { next: A | null, value: string }
    const a: any = { next: null, value: 1 }; a.next = a;
    try { const x: A = a; "bad input"; } catch (e) { e.name; }`)).toBe('TypeError');
});

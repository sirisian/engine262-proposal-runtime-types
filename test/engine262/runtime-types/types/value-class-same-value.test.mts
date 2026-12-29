import { test, expect } from 'vitest';
import { evaluated } from '../harness.mts';

/**
 * `Object.is` on a value type class.
 *
 * #sec-typed-classes makes an instance of a value type class a VALUE:
 * "every one of its fields has a type that is a value type ... assigning one
 * copies it". #sec-value-types: "two values of the same value type that are the
 * same value are indistinguishable".
 *
 * `IsStrictlyEqual` and `SameValueZero` compared such instances field-wise;
 * `SameValue` did not, so `_a_ === _b_` answered *true* where
 * `Object.is(_a_, _b_)` answered *false* for the same pair.
 *
 * Nearly unreachable while assignment ALIASES, since most comparisons are then
 * of a thing with itself. Reached immediately once assignment COPIES, which
 * #sec-value-type-copying requires - so this is fixed BEFORE the copy rather
 * than after, to avoid a window in which the two disagree about every copied
 * value.
 */

const V = 'value class P { x: uint8 = 0; } ';

test('Object.is compares a value type class field-wise, as === does', () => {
  expect(evaluated(`${V} const a = new P(); a.x = 1; const b = new P(); b.x = 1; String(Object.is(a, b));`)).toBe('true');
  expect(evaluated(`${V} const a = new P(); a.x = 1; const b = new P(); b.x = 2; String(Object.is(a, b));`)).toBe('false');
  // The two operations now agree, which is the defect.
  expect(evaluated(`${V} const a = new P(); a.x = 1; const b = new P(); b.x = 1; String((a === b) === Object.is(a, b));`)).toBe('true');
});

test('nothing else changes', () => {
  // A class that is NOT a value type class: it holds a reference, so its instances are objects.
  expect(evaluated('class Q { s: [].<string> = []; } const a = new Q(); const b = new Q(); String(Object.is(a, b));')).toBe('false');
  // A class of `string` fields IS one - "the existing primitive types are value types"
  // (#sec-value-types), and a layout is not part of the condition (#sec-typed-classes).
  expect(evaluated('value class Q { s: string = ""; } const a = new Q(); const b = new Q(); String(Object.is(a, b)) + String(a === b);')).toBe('truetrue');
  expect(evaluated('const a = { x: 1 }; const b = { x: 1 }; String(Object.is(a, b));')).toBe('false');
  // `Object.is`'s own distinguishing cases are untouched.
  expect(evaluated('String(Object.is(NaN, NaN));')).toBe('true');
  expect(evaluated('String(Object.is(0, -0));')).toBe('false');
  expect(evaluated('String(Object.is("a", "a")) + String(Object.is(1, 1));')).toBe('truetrue');
});

test('binding and comparing shared reference graphs preserves identity without changing later type reflection', () => {
  expect(evaluated(`
    function echo(x) { return x; }
    const leaf={n:1};
    let shared:any=leaf;
    for(let i=0;i<28;i++)shared=[shared,shared];
    const root={a:shared,b:shared};
    const copy=echo(root),other={a:shared,b:shared};
    String(copy===root && Object.is(copy,root) && !Object.is(other,copy)
      && copy.a===shared && new Set([copy,other,root]).size===2);`)).toBe('true');
  expect(evaluated(`
    const a={rows:[{n:1}]},b={rows:[{n:2}]},c={rows:[{n:"2"}]};
    String(a!==b && Reflect.typeOf(a)===Reflect.typeOf(b) && Reflect.typeOf(a)!==Reflect.typeOf(c));`)).toBe('true');
});

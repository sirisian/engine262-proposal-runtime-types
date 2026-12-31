import { describe, expect, test } from 'vitest';
import {
  evaluated, expectEarlyError, expectStaticTypeError, expectThrown, expectThrownKind,
} from '../harness.mts';

/**
 * An array without a type of its own supplies the extent that a formal leaves
 * open by its number of elements, as the type of a typed array supplies it by
 * its extent. A value parameter that nothing supplies is an error
 * (#sec-computed-constraints).
 */

const count = 'function count<N: uint32>(a: [N].<uint8>): uint32 { return N; } ';

describe('an extent comes from the elements', () => {
  test.each([
    ['of a literal', `${count}String(count([1, 2, 3]));`, '3'],
    ['of a literal beside an open element type', "function count<T: type, N: uint32>(a: [N].<T>): uint32 { return N; } const n = count(['a', 'b']); typeof n + n;", 'number2'],
    ['of nested literals', 'function size<T: type, N: uint32, M: uint32>(a: [N].<[M].<T>>): string { return `${N}x${M}`; } size([[1, 2, 3], [4, 5, 6]]);', '2x3'],
    ['of an empty literal', `${count}String(count([]));`, '0'],
    ['of a parenthesized literal', `${count}String(count(([1, 2])));`, '2'],
    ['of a spread, when the call runs', `${count}const xs: [].<uint8> = [1, 2]; String(count([...xs]));`, '2'],
    ['of an array that no type is written for', `${count}const xs = [1, 2]; String(count(xs));`, '2'],
    ['of an array behind any', `${count}function pass(xs: any) { return count(xs); } String(pass([1]) + pass([1, 2, 3]));`, '4'],
    ['at a union', 'function count<N: uint32>(a: [N].<uint8> | null): uint32 { return N; } String(count([1, 2]));', '2'],
    ['at an optional parameter', 'function count<N: uint32>(a?: [N].<uint8>): uint32 { return N; } String(count([1, 2]));', '2'],
    ['for a method', 'class S { count<N: uint32>(a: [N].<uint8>): uint32 { return N; } } String(new S().count([1, 2, 3, 4]));', '4'],
    ['for a constructor', 'class V<T: type, N: uint32> { a: [N].<T>; constructor(a: [N].<T>) { this.a = a; } } const v = new V(["a", "b"]); String(v is V.<string, 2>);', 'true'],
    ['for a generator', 'function* count<N: uint32>(a: [N].<uint8>): Generator.<uint32, void, void> { yield N; } String([...count([1, 2])]);', '2'],
    ['taken at the domain of the parameter', 'function count<N: uint8>(a: [N].<string>): string { return Reflect.typeOf(N) === uint8 ? "uint8" : "other"; } count(["a"]);', 'uint8'],
  ])('%s', (_, src, answer) => {
    expect(evaluated(src)).toBe(answer);
  });

  test('the result carries it', () => {
    const same = 'function same<N: uint32>(a: [N].<uint8>): [N].<uint8> { return a; } ';
    expect(evaluated(`${same}const r: [3].<uint8> = same([1, 2, 3]); String(r.length);`)).toBe('3');
    expectStaticTypeError(`${same}const r: [2].<uint8> = same([1, 2, 3]);`);
  });

  test('every argument is checked against it', () => {
    const dot = 'function dot<N: uint32>(a: [N].<float32>, b: [N].<float32>): uint32 { return N; } ';
    expect(evaluated(`${dot}const v: [3].<float32> = [1, 2, 3]; String(dot(v, v) + dot(v, [4, 5, 6]) + dot([1, 2, 3], v));`)).toBe('9');
    expectEarlyError(`${dot}dot([1, 2, 3], [4, 5]);`, 'StaticTypeError');
    expectEarlyError(`${dot}dot([1, 2, 'x'], [4, 5, 6]);`, 'StaticTypeError');
    expectThrownKind(`${dot}function pass(a: any, b: any) { return dot(a, b); } pass([1, 2, 3], [4, 5]);`, 'TypeError');
  });
});

describe('a value parameter that nothing supplies', () => {
  test('is an error for a growable array, whose length is no part of its type', () => {
    expectStaticTypeError(`${count}const xs: [].<uint8> = [1, 2]; count(xs);`);
    expectThrown(`${count}const xs: [].<uint8> = [1, 2]; count(xs);`, '"[].<uint.<8>>" is not assignable to "[N].<uint.<8>>"');
    expectThrown(`${count}const xs: [].<uint8> = [1, 2]; function pass(a: any) { return count(a); } pass(xs);`, 'use a spread to copy it');
  });

  test('is an error where the elements disagree', () => {
    expectThrown('function size<N: uint32, M: uint32>(a: [N].<[M].<uint8>>): uint32 { return M; } size([[1, 2], [3]]);', 'is not determined by the arguments');
  });

  test('is an error where an argument says nothing of it', () => {
    expectThrown('function run<N: uint32>(f: (a: [N].<uint8>) => void): uint32 { return N; } run((a) => { });', 'is not determined by the arguments');
  });
});

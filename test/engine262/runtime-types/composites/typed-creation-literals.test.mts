import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/**
 * A typed creation, `Composite.<S>(source)`, CONVERTS each member - CompositeFromShape:
 * "each supplied value is converted to its member's type".
 *
 * Its source is typed at the shape S, as `let c: S = { ... }` types it, so a
 * member's literal is read at the member's type: it was read as a double first,
 * so a decimal member carried the binary value, a rational member the dyadic one,
 * a float32 member rounded twice and a uint64 member lost its last digit. And
 * because each member is converted rather than assigned, it meets the
 * conversion's static rule: a literal 300 at a uint8 member wraps, as
 * `uint8(300)` does, where an annotation refuses it.
 */

const created = (shape: string, member: string) => evaluated(`interface S { v: ${shape} } String(Composite.<S>({ v: ${member} }).v);`);

test('a member literal is read at the member type, in every family', () => {
  expect(created('decimal128', '0.1')).toBe('0.1');
  expect(created('rational64', '0.1')).toBe('1/10');
  expect(created('float32', '16777217.0000000001')).toBe('16777218');
  expect(created('uint64', '9007199254740993')).toBe('9007199254740993');
  expect(evaluated('interface O { p: { x: decimal128 } } String(Composite.<O>({ p: { x: 0.1 } }).p.x);')).toBe('0.1');
});

test('a member is converted, not assigned', () => {
  expect(created('uint8', '300')).toBe('44');
  expect(created('uint8', '200 + 100')).toBe('44');
  // A value still converts from what it holds.
  expect(evaluated('interface S { v: decimal128 } let n = 0.1; String(Composite.<S>({ v: n }).v);'))
    .toBe('0.1000000000000000055511151231257827');
  // The literal establishes the failed conversion or absence. Stored
  // sources are still checked by CompositeFromShape at evaluation.
  expectStaticTypeError('interface S { v: uint8 } Composite.<S>({ v: "x" });');
  expectStaticTypeError('interface S { v: uint8 } Composite.<S>({});');
  expectThrownKind('interface S { v: uint8 } const a:any={v:"x"}; Composite.<S>(a);', 'TypeError');
  expectThrownKind('interface S { v: uint8 } const a:any={}; Composite.<S>(a);', 'TypeError');
  // And an annotation still assigns, refusing before the program runs.
  expectStaticTypeError('interface S { v: uint8 } let s: S = { v: 300 };');
});

test('an array member converts as any array conversion does', () => {
  // An explicit conversion of an array converts each element explicitly -
  // `[300] := [].<uint8>` wraps, as `uint8(300)` does - and a typed creation's
  // array member is converted the same way, as its object member is.
  expect(evaluated('String(([300] := [].<uint8>)[0]);')).toBe('44');
  expect(evaluated('interface A { v: [].<uint8> } String(Composite.<A>({ v: [300] }).v[0]);')).toBe('44');
  expect(evaluated('interface A { v: [].<uint8> } String(Composite.<A>({ v: [3] }).v[0]);')).toBe('3');
});

test('a tuple member is read position by position, and past them at the rest', () => {
  expect(evaluated('interface T { v: [decimal128, uint64] } String(Composite.<T>({ v: [0.1, 9007199254740993] }).v[0]);')).toBe('0.1');
  expect(evaluated('interface T { v: [decimal128, uint64] } String(Composite.<T>({ v: [0.1, 9007199254740993] }).v[1]);')).toBe('9007199254740993');
  expect(evaluated('interface T { v: [uint8, ...[].<rational64>] } String(Composite.<T>({ v: [1, 0.1, 0.1] }).v[2]);')).toBe('1/10');
});

test('only determined source entries are judged, with explicit nested conversions', () => {
  expectStaticTypeError('const k:Composite.<{x:{n:uint8}}>=Composite({x:{n:"bad"}});');
  expectStaticTypeError('const k:Composite.<[uint8]>=Composite(["x"]);');
  expect(evaluated('const k:Composite.<{x:uint8}>=Composite({x:"bad",x:300}); String(k.x);')).toBe('44');
  expect(evaluated('const k:Composite.<{x?:uint8}>=Composite({}); String("x" in k);')).toBe('false');
  expectThrownKind('const obj:any={x:"bad"}; const k:Composite.<{x:uint8}>=Composite({...obj});', 'TypeError');
  expectThrownKind('const k:Composite.<{x:uint8}>=Composite({get x(){return "bad";}});', 'TypeError');
  expectThrownKind('const k:Composite.<{x:uint8}>=Composite({["x"]:"bad"});', 'TypeError');
});

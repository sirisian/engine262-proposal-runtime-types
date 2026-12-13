import { expect, test } from 'vitest';
import { evaluated, expectThrownKind } from '../harness.mts';

test('tuple reflection distinguishes an explicit undefined from an absent default', () => {
  expect(evaluated(`
    type A = [any, any = undefined, uint8 = 0];
    const r = Reflect.getReflection(A);
    [r.elements[0].hasDefault, r.elements[1].hasDefault, r.elements[2].hasDefault,
      r.elements[1].initial, r.elements[2].initial, Reflect.makeType(r) === A,
      Reflect.makeType(Reflect.getReflection.<Reflect.Type, A>()) === A].map(String).join(",");
  `)).toBe('false,true,true,undefined,0,true,true');
});

test('handwritten tuple nodes accept a supplied value and keep legacy undefined placeholders', () => {
  expect(evaluated(`
    type A = [uint8, uint64 = 9007199254740993];
    const B = Reflect.makeType({ kind: "tuple", elements: [
      { type: uint8, rest: false, initial: undefined }, { type: uint64, initial: 9007199254740993n }
    ] });
    String(A === B);
  `)).toBe('true');
});

test('round-tripping a fixed array default copies its contents in both directions', () => {
  expect(evaluated(`
    type T = [[2].<uint8> = [1, 2]];
    const r = Reflect.getReflection(T);
    const copy = Reflect.makeType(r);
    r.elements[0].initial[0] = 42;
    const a: T = [];
    String(copy === T) + "," + String(a[0][0]) + "," + String(Reflect.getReflection(T).elements[0].initial[0]);
  `)).toBe('true,1,1');
});

test.each([
  '{type: uint8, initial: 1}, {type: uint8}',
  '{type: type [].<uint8>, rest: true, initial: []}',
  '{type: type [].<uint8>, rest: true}, {type: uint8, initial: 1}',
  '{type: any, initial: {}}',
  '{type: any, initial: []}',
])('reflection refuses an invalid tuple default, %s', (elements) => {
  expectThrownKind(`Reflect.makeType({kind: "tuple", elements: [${elements}]});`, 'TypeError');
});

test('a reflected default undergoes checked conversion', () => {
  expectThrownKind('Reflect.makeType({kind: "tuple", elements: [{type: uint8, initial: 256}]});', 'RangeError');
});

test('properties use the same presence rule and defensive copy as tuple positions', () => {
  expect(evaluated(`
    type T = { a?: any, b?: any = undefined, c?: [2].<uint8> = [1, 2] };
    const r = Reflect.getReflection(T);
    const copy = Reflect.makeType(r);
    r.properties[2].initial[0] = 42;
    [r.properties[0].hasDefault, r.properties[1].hasDefault, copy === T,
      Reflect.getReflection(T).properties[2].initial[0]].map(String).join(",");
  `)).toBe('false,true,true,1');
  expectThrownKind('Reflect.makeType({kind: "object", properties: [{name: "x", type: uint8, initial: 2}]});', 'TypeError');
  expectThrownKind('Reflect.makeType({kind: "object", properties: [{name: "x", type: uint8, optional: true, initial: 300}]});', 'RangeError');
});

test('a builder supplies an evaluated Number without the declaration’s source text', () => {
  expect(evaluated(`
    type A = [uint64 = 9007199254740993];
    const r = Reflect.getReflection(A);
    r.elements[0].initial = 9007199254740993;
    String(Reflect.getReflection(Reflect.makeType(r)).elements[0].initial);
  `)).toBe('9007199254740992');
});

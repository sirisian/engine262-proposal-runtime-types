import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

test('inherited generic fields are read at the base specialization', () => {
  expect(evaluated('value class Base<T: type extends value> { x: T; } value class Derived extends Base.<uint8> {} const d = new Derived(); let x: uint8 = d.x; String(x);')).toBe('0');
  expectStaticTypeError('value class Base<T: type extends value> { x: T; } value class Derived extends Base.<uint8> {} function unused(d: Derived) { let x: string = d.x; }');
});

test('specialization passes through a generic subclass and reference argument', () => {
  expect(evaluated('value class Base<T: type extends value> { x: T; } value class Middle<T: type extends value> extends Base.<T> {} value class Derived extends Middle.<uint8> {} function set(ref x: uint8) { x = 7; } const d = new Derived(); set(ref d.x); String(d.x);')).toBe('7');
});

test('a derived instance reaches its applied parent at a typed parameter', () => {
  const family = 'class Parent<N: uint8> { m(text: string) { return text; } } '
    + 'class Child extends Parent.<9> { m(local: uint8) { return "local"; } } ';
  expect(evaluated(family + 'function use(x: Parent.<9>) { return x.m(text: "parent"); } use(new Child());')).toBe('parent');
  expectStaticTypeError(family + 'function use(x: Parent.<10>) {} use(new Child());');
});

test('a superclass forwards value bindings in the order declared by each family', () => {
  const classes = 'class Root<N: uint8> {} class Mid<X: uint8, Y: uint8> extends Root.<Y> {} '
    + 'class Leaf extends Mid.<Y: 9, X: 2> {} ';
  expect(evaluated('{' + classes + 'function use(x: Root.<9>) { return "Y"; } use(new Leaf()); }')).toBe('Y');
  expectStaticTypeError('{' + classes + 'function use(x: Root.<2>) {} use(new Leaf()); }');
});

test('literal class arguments retain their type and value identity', () => {
  const singleton = 'class Root<T: type> {} class Child extends Root.<9> {} ';
  expect(evaluated(singleton + 'function use(x: Root.<9>) { return "nine"; } use(new Child());')).toBe('nine');
  expectStaticTypeError(singleton + 'function use(x: Root.<number>) {} use(new Child());');
  const family = 'class Root<N: number> {} ';
  expect(evaluated(family + 'class Child extends Root.<NaN> {} function use(x: Root.<NaN>) { return "NaN"; } use(new Child());')).toBe('NaN');
  expectStaticTypeError(family + 'class Child extends Root.<-0> {} function use(x: Root.<0>) {} use(new Child());');
});

test('a numeric value parameter compares arguments in its declared domain', () => {
  const call = (domain: string, base: string, target: string) => `class Root<N: ${domain}> {} class Child extends Root.<${base}> {}
    function use(x: Root.<${target}>) { return "accepted"; } use(new Child());`;
  expect(evaluated(call('uint8', '-0', '0'))).toBe('accepted');
  expect(evaluated(call('float32', '0.1', '0.10000000149011612'))).toBe('accepted');
  expectStaticTypeError(call('float64', '0.1', '0.10000000149011612'));
  expectStaticTypeError(call('float32', '0', '-0'));
});

test('an applied parent reads the value domain in its family and written arguments in the caller', () => {
  const family = 'type Count = uint8; class Parent<N: Count> {} class Child extends Parent.<-0> {} ';
  expect(evaluated(family + '{ type Count = number; function use(x: Parent.<0>) { return "outer"; } '
    + 'const child: any = new Child(); use(child); }')).toBe('outer');
  expect(evaluated('class Parent<T: type> {} class Child extends Parent.<string> {} '
    + '{ type Item = string; function use(x: Parent.<Item>) { return "inner"; } use(new Child()); }')).toBe('inner');
});

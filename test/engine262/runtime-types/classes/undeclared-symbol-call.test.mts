import { expect, test } from 'vitest';
import { evaluated, expectThrown, observeScript } from '../harness.mts';

/**
 * Spec: #sec-typed-storage. A call of a member that no class of a sealed receiver's chain declares is a type error, and
 * the member can be named by a Symbol as well as by a String. `?.()` tests for the member and is not judged, and neither
 * is a class with a computed name the checker cannot read, which may be the member called.
 */

const C = 'class C { x: uint8 = 1; } ';
const refused = (source: string) => expect(observeScript(source), source)
  .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-undeclared-member' } });

test.each([
  ['a well-known Symbol', `${C} function f(c: C): any { return c[Symbol.iterator](); }`],
  ['a constant Symbol', `const k = Symbol('k'); ${C} function f(c: C): any { return c[k](); }`],
  ['a constructed member', `const k = Symbol('k'); ${C} function f(c: C): any { return new c[k](); }`],
  ['a tagged template', `const k = Symbol('k'); ${C} function f(c: C): any { return c[k]\`t\`; }`],
  ['one alternative of a union', `${C} class D { *[Symbol.iterator](): Generator.<uint8> { yield 1; } y: uint8 = 1; } function f(c: C | D): any { return c[Symbol.iterator](); }`],
  ['a static member', `const k = Symbol('k'); class D { x: uint8 = 1; static [k](): uint8 { return 1; } } function f(d: D): any { return d[k](); }`],
  ['a static member with a String key', 'class D { x: uint8 = 1; static m(): uint8 { return 1; } } function f(d: D): any { return d.m(); }'],
  ['a private name with the same spelling', 'class D { x: uint8 = 1; #m(): uint8 { return 1; } } function f(d: D): any { return d.m(); }'],
  ['a member of super', `${C} class D extends C { m(): any { return super[Symbol.iterator](); } }`],
])('a call of a Symbol-keyed member no class declares is refused: %s', (_, source) => refused(source));

test('the message names the Symbol and the test that asks for it', () => {
  expectThrown(`${C} function f(c: C): any { return c[Symbol.iterator](); }`,
    'Symbol(Symbol.iterator) is not a member of "C", so it cannot be called; where a subclass may declare it, test the class with `is` or call it with `?.()`');
});

test.each([
  ['a declared member', "const k = Symbol('k'); class C { x: uint8 = 1; [k](): uint8 { return 2; } } function f(c: C): any { return c[k](); } String(f(new C()));", '2'],
  ['an inherited member', "const k = Symbol('k'); class B { [k](): uint8 { return 2; } y: uint8 = 1; } class C extends B { x: uint8 = 1; m(): any { return super[k](); } } String(new C().m()) + String(new C()[k]());", '22'],
  ['an optional call', `${C} function f(c: C): any { return c[Symbol.iterator]?.(); } String(f(new C()));`, 'undefined'],
  ['a read', `${C} function f(c: C): any { return c[Symbol.iterator]; } String(f(new C()));`, 'undefined'],
  ['a computed name that is not established', "const k = Symbol('k'); function key(): any { return k; } class C { x: uint8 = 1; [key()](): uint8 { return 2; } } function f(c: C): any { return c[k](); } String(f(new C()));", '2'],
  ['a String key such a name may be', "function key(): any { return 'm'; } class C { x: uint8 = 1; [key()](): uint8 { return 2; } } function f(c: C): any { return c.m(); } String(f(new C()));", '2'],
  ['a receiver of type any', `${C} let r = ''; function f(c: any): any { try { c[Symbol.iterator](); } catch (e) { return e.name; } } f(new C());`, 'TypeError'],
  ['a base of the library', 'class C extends Error { x: uint8 = 1; } function f(c: C): any { return c[Symbol.toStringTag]?.length; } String(f(new C()));', 'undefined'],
])('a call that may find its member is left alone: %s', (_, source, expected) => {
  expect(evaluated(source)).toBe(expected);
});

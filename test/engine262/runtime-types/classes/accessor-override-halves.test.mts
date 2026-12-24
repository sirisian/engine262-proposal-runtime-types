import { describe, expect, test } from 'vitest';
import { evaluated, expectThrown, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * Spec: #sec-class-member-kinds. An accessor replaces the inherited accessor of its name as a whole, since a getter and
 * a setter of two classes are not halves of one pair (#sec-typed-classes). It has to keep what the inherited one can do:
 * a setter where there is one, and a getter where the inherited read does not admit `undefined`.
 */

const pair = 'class A { get x(): uint8 { return 1; } set x(v: uint8) {} } ';
const refused = (source: string) => expect(observeScript(source), source)
  .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-inherited-contract' } });

describe('an override that drops a half', () => {
  test.each([
    ['a setter', `${pair} class B extends A { get x(): uint8 { return 2; } }`],
    ['a getter', 'class A { get x(): uint8 { return 1; } } class B extends A { set x(v: uint8) {} }'],
    ['a getter of a pair', `${pair} class B extends A { set x(v: uint8) {} }`],
    ['the setter of an accessor field', 'class A { accessor x: uint8 = 1; } class B extends A { get x(): uint8 { return 2; } }'],
    ['the getter of an accessor field', 'class A { accessor x: uint8 = 1; } class B extends A { set x(v: uint8) {} }'],
    ['a setter, by a readonly accessor field', `${pair} class B extends A { readonly accessor x: uint8 = 2; }`],
    ['a setter of a grandparent', `${pair} class M extends A {} class B extends M { get x(): uint8 { return 2; } }`],
    ['a setter of a generic base', 'class A<T: type> { get x(): T { throw 0; } set x(v: T) {} } class B extends A.<uint8> { get x(): uint8 { return 2; } }'],
    ['a setter of a value class', 'value class A { get x(): uint8 { return 1; } set x(v: uint8) {} } value class B extends A { get x(): uint8 { return 2; } }'],
    ['a setter with a Symbol key', 'const k = Symbol(); class A { get [k](): uint8 { return 1; } set [k](v: uint8) {} } class B extends A { get [k](): uint8 { return 2; } }'],
    ['a setter of a class expression', 'const A = class { get x(): uint8 { return 1; } set x(v: uint8) {} }; class B extends A { get x(): uint8 { return 2; } }'],
    ['a setter an interface needs', 'interface I { x: uint8; } class A implements I { get x(): uint8 { return 1; } set x(v: uint8) {} } class B extends A { get x(): uint8 { return 2; } }'],
    ['a setter of a class without annotations', 'class A { get x() { return 1; } set x(v) {} } class B extends A { get x(): uint8 { return 2; } }'],
    // B does what the abstract declaration asks and loses the half beside it.
    ['the getter beside an abstract setter', 'abstract class A { get x(): uint8 { return 1; } set x(v: uint8); } class B extends A { set x(v: uint8) {} }'],
    ['the setter beside an abstract getter', 'abstract class A { get x(): uint8; set x(v: uint8) {} } class B extends A { get x(): uint8 { return 1; } }'],
  ])('is refused: %s', (_, source) => refused(source));

  test('names the half and the line that keeps it', () => {
    expectThrown(`${pair} class B extends A { get x(): uint8 { return 2; } }`,
      'accessor "x" of "B" replaces the one of "A" and has no setter, so a store through "A" would fail; "set x(v: uint.<8>) { super.x = v; }" keeps the inherited one');
    expectThrown(`${pair} class B extends A { set x(v: uint8) {} }`,
      'accessor "x" of "B" replaces the one of "A" and has no getter, so a read through "A" would be undefined; "get x(): uint.<8> { return super.x; }" keeps the inherited one');
  });

  test('is accepted with the line the message shows', () => {
    const base = 'class A { get x(): uint8 { return this.held; } set x(v: uint8) { this.held = v; } held: uint8 = 0; } ';
    expect(evaluated(`${base} class B extends A { get x(): uint8 { return super.x + 1; } set x(v: uint8) { super.x = v; } } const a: A = new B(); a.x = 3; String(a.x);`)).toBe('4');
    expect(evaluated(`${base} class B extends A { get x(): uint8 { return super.x; } set x(v: uint8) { super.x = v + 1; } } const a: A = new B(); a.x = 3; String(a.x);`)).toBe('4');
  });

  test('is reported for a base in another module before anything is evaluated', async () => {
    const producer = 'export class A { get x(): uint8 { return 1; } set x(v: uint8) {} }';
    expect(await observeModuleGraph({ producer, main: 'import { A } from "producer"; class B extends A { get x(): uint8 { return 2; } }' }))
      .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-inherited-contract' } });
    expect(await observeModuleGraph({ producer, main: 'import { A } from "producer"; class B extends A { get x(): uint8 { return 2; } set x(v: uint8) { super.x = v; } }' }))
      .toMatchObject({ status: 'fulfilled' });
  });
});

describe('an override that keeps what it inherits', () => {
  test.each([
    ['a setter added to a getter', 'class A { get x(): uint8 { return 1; } } class B extends A { get x(): uint8 { return 2; } set x(v: uint8) {} }'],
    ['a getter over a getter', 'class A { get x(): uint8 { return 1; } } class B extends A { get x(): uint8 { return 2; } }'],
    ['a setter over a setter', 'class A { set x(v: uint8) {} } class B extends A { set x(v: uint8) {} }'],
    ['an accessor field over a pair', `${pair} class B extends A { accessor x: uint8 = 2; }`],
    ['a setter over a read that admits undefined', 'class A { get x(): uint8 | undefined { return 1; } } class B extends A { set x(v: uint8) {} }'],
    ['a setter over a read of any', 'class A { get x(): any { return 1; } } class B extends A { set x(v: uint8) {} }'],
    ['a setter over a getter without an annotation', 'class A { get x() { return 1; } } class B extends A { set x(v: uint8) {} }'],
    ['both abstract halves', 'abstract class A { get x(): uint8; set x(v: uint8); } class B extends A { get x(): uint8 { return 1; } set x(v: uint8) {} }'],
    ['a pair whose setter stays abstract', `${pair} abstract class B extends A { get x(): uint8 { return 2; } set x(v: uint8); }`],
    ['a static accessor', 'class A { static get x(): uint8 { return 1; } static set x(v: uint8) {} } class B extends A { static get x(): uint8 { return 2; } }'],
    ['a private accessor', 'class A { get #x(): uint8 { return 1; } set #x(v: uint8) {} } class B extends A { get #x(): uint8 { return 2; } }'],
    ['classes without annotations', 'class A { get x() { return 1; } set x(v) {} } class B extends A { get x() { return 2; } }'],
    ['a base the checker does not see', 'const M = (B: any): any => class extends B { get x(): uint8 { return 1; } set x(v: uint8) {} }; class B extends M(Object) { get x(): uint8 { return 2; } }'],
    ['a base a decorator can replace', `function d(v, c) {} @d ${pair} class B extends A { get x(): uint8 { return 2; } }`],
    ['a computed name that can be the nearer half', `${pair} let n = 'x'; class M extends A { set [n](v) {} } class B extends M { get x(): uint8 { return 2; } }`],
  ])('is accepted: %s', (_, source) => {
    expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
  });
});

test('a setter is compared with the nearest inherited one, however far up it is', () => {
  const wide = 'class A { get x(): uint8 { return 1; } set x(v: uint8 | string) {} } class M extends A {} ';
  expect(observeScript(`${wide} class B extends M { get x(): uint8 { return 1; } set x(v: uint8) {} }`))
    .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(observeScript(`${wide} class B extends M { get x(): uint8 { return 1; } set x(v: uint8 | string | null) {} }`))
    .toMatchObject({ completion: { Type: 'normal' } });
});

test('a class that implements a member with one half is told which half is missing', () => {
  const contract = 'interface I { x: uint8; } ';
  expectThrown(`${contract} class C implements I { get x(): uint8 { return 1; } }`,
    'accessor "x" of "C" has no setter, and "I" declares a member that can be assigned; mark it `readonly` in "I" or give "C" a setter');
  expectThrown(`${contract} class C implements I { set x(v: uint8) {} }`,
    'accessor "x" of "C" has no getter, and "I" declares a member that can be read; give "C" a getter');
  expectThrown(`${contract} class C implements I { readonly x: uint8 = 1; }`,
    'member "x" of "C" is readonly, and "I" declares one that can be assigned; mark it `readonly` in "I" or let "C" assign it');
  expect(observeScript('interface I { readonly x: uint8; } class C implements I { get x(): uint8 { return 1; } }')).toMatchObject({ completion: { Type: 'normal' } });
});

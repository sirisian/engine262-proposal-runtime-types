import { test, expect } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrown, observeScript } from '../harness.mts';

/**
 * The README's accessors section: "Replacing an inherited field with an
 * accessor of the same name, or the reverse, is a TypeError. A field occupies
 * a slot in the base's memory layout and an accessor doesn't, so the
 * substitution would change the layout of a type that already exists."
 *
 * Along a value class chain this was accepted, and neither half did what it
 * said: the base's field is an own property of every instance and shadows the
 * subclass's accessor on the prototype, so `get a()` over a field `a` was never
 * called, and a field over a getter left the base's getter unreachable on a
 * value of the subclass. Question D, D6: the same holds of a class held by
 * reference, where what the base declares of a member must hold for every
 * value typed as the base, and the rule is judged for every class the checker
 * sees the chain of, as TypeScript judges it (2610, 2611).
 */

test('an accessor over an inherited field, and a field over an inherited accessor, are refused', () => {
  const getter = 'value class B { a: uint8 = 1; } value class D extends B { get a(): uint8 { return 2; } }';
  expectStaticTypeError(getter);
  expectThrown(getter, '"D" declares "a" an accessor, where "B" declares it a field');
  const field = 'value class B { get a(): uint8 { return 2; } } value class D extends B { a: uint8 = 1; }';
  expectStaticTypeError(field);
  expectThrown(field, '"D" declares "a" a field, where "B" declares it an accessor');
  expectStaticTypeError('value class B { a: uint8 = 1; } value class D extends B { set a(v: uint8) {} }');
  expectStaticTypeError('value class B { a: uint8 = 1; } value class D extends B { accessor a: uint8 = 3; }');
  expectStaticTypeError('value class B { accessor a: uint8 = 1; } value class D extends B { a: uint8 = 3; }');
  // Through a class that declares nothing of it.
  expectStaticTypeError('value class A { a: uint8 = 1; } value class B extends A { } value class D extends B { get a(): uint8 { return 1; } }');
});

test('what keeps its kind, and what is not this rule\'s, is accepted', () => {
  expect(evaluated('value class B { get a(): uint8 { return 1; } } value class D extends B { get a(): uint8 { return 2; } } String(new D().a);')).toBe('2');
  expect(evaluated('value class B { static a: uint8 = 1; } value class D extends B { static get a(): uint8 { return 2; } } String(D.a);')).toBe('2');
  expect(evaluated('value class B { #a: uint8 = 1; } value class D extends B { get a(): uint8 { return 2; } } String(new D().a);')).toBe('2');
  // A method over an inherited field keeps the field's precedence
  // (inherited-field-capabilities.test.mts), and a field over a method is not
  // this rule's.
  expect(evaluated('value class B { x: uint8 = 1; } value class D extends B { x(): string { return "s"; } } String(new D().x);')).toBe('1');
  expect(evaluated('class B { m(): uint8 { return 1; } } class D extends B { m: () => uint8 = () => 2; } String(new D().m());')).toBe('2');
});

test('a class held by reference keeps a member\'s kind along its chain', () => {
  const field = 'class B { get x(): uint8 { return 1; } } class D extends B { x: uint8 = 2; }';
  expectStaticTypeError(field);
  expectThrown(field, '"D" declares "x" a field, where "B" declares it an accessor; a member keeps its kind along a class chain');
  const getter = 'class B { x: uint8 = 1; } class D extends B { get x(): uint8 { return 2; } }';
  expectStaticTypeError(getter);
  expectThrown(getter, '"D" declares "x" an accessor, where "B" declares it a field; a member keeps its kind along a class chain');
  expectStaticTypeError('class B { set x(v: uint8) {} } class D extends B { x: uint8 = 2; }');
  expectStaticTypeError('class B { x: uint8 = 1; } class D extends B { accessor x: uint8 = 3; }');
  expectStaticTypeError('class B { get x(): uint8 { return 1; } } class C extends B { } class D extends C { x: uint8 = 2; }');
  // A class expression is named by the binding it initializes.
  expectThrown('const B = class { get x(): uint8 { return 1; } }; class D extends B { x: uint8 = 2; }', 'where "B" declares it an accessor');
  // The base's declaration is typed, so the rule is about it wherever the subclass is written.
  expectStaticTypeError('class B { get x(): uint8 { return 1; } } class D extends B { x = 2; }');
  // In checked code a class of the pinned edition is judged too.
  expectStaticTypeError('const n: uint8 = 1; class B { get x() { return 1; } } class D extends B { x = 2; }');
});

test('a method cannot supply the primitive read contract of an inherited getter', () => {
  for (const source of [
    'class B { get x(): uint8 { throw 0; } } class D extends B { x(): uint8 { return 1; } }',
    'class B { get x(): uint8 | string { return 1; } set x(v: any) {} } class M extends B {} class D extends M { x() {} }',
    'class B<T: type> { get x(): T { throw 0; } } class D extends B.<uint8> { x() {} }',
    'class B { get [Symbol.iterator](): uint8 { return 1; } } class D extends B { *[Symbol.iterator]() { yield 1; } }',
  ]) {
    expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  }
});

test('a known method must preserve the inherited read and the effective property still decides', () => {
  const getter = 'class B { get x(): uint8 { return 1; } } ';
  const method = 'class D extends B { x(): string { return "ok"; } } ';
  expect(observeScript('class B { get x(): () => string { return () => "base"; } } ' + method))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  expect(evaluated('class B { readonly x: uint8 = 3; } ' + method + 'String(new D().x);')).toBe('3');
  expect(evaluated(getter + 'class D extends B { x() {} get x(): uint8 { return 2; } } String(new D().x);')).toBe('2');
  expect(evaluated(getter + 'const key = () => "x"; class D extends B { x() {} get [key()](): uint8 { return 5; } } String(new D().x);')).toBe('5');
  // An ancestor can have already installed the instance property that the read selects.
  expect(evaluated('const key = () => "x"; class A { [key()]: uint8 = 3; } class B extends A { get x(): uint8 { return 1; } } ' + method + 'String(new D().x);')).toBe('3');
  expect(evaluated('class A { constructor() { Object.defineProperty(this, "x", { value: 7 }); } } class B extends A { get x(): uint8 { return 1; } } ' + method + 'String(new D().x);')).toBe('7');
  expect(evaluated('class B { get x() { return 1; } } class D extends B { x() {} } typeof new D().x;')).toBe('function');
});

test('a method cannot replace a setter-only or generated primitive read on a known chain', () => {
  const masked = [
    'class B { set x(v: uint8) {} } class D extends B { x() {} }',
    // The setter of M reads as undefined, which B's getter admits.
    'class B { get x(): (() => string) | undefined { throw 0; } } class M extends B { set x(v: any) {} } class D extends M { x() {} }',
    'class B<T: type> { accessor x: T; } class D extends B.<uint8> { x(): uint8 { return 1; } }',
    'class B { accessor [Symbol.iterator]: uint8 = 1; } class D extends B { *[Symbol.iterator]() { yield 1; } }',
    'class B { x() {} accessor x: uint8 = 1; } class D extends B { x() {} }',
    'class B { accessor x: uint8 = 1; set x(v: any) {} } class D extends B { x() {} }',
  ];
  for (const source of masked) {
    expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  }
});

test('effective prototype reads follow declaration order and instance fields keep precedence', () => {
  const method = 'class D extends B { x(i: uint8): string { return "derived"; } } ';
  const call = 'const d: D = new D(); d.x(1);';
  expect(observeScript('class B { accessor x: (v: string) => string = v => v; } ' + method + call))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  expect(evaluated('class B { accessor x: uint8 = 7; x(v: string): string { return v; } } ' + method + 'new D().x("base");')).toBe('base');
  for (const declarations of ['x: uint8 = 7; accessor x: uint8 = 7;', 'accessor x: uint8 = 7; x: uint8 = 7;']) {
    expect(evaluated('class B {' + declarations + '} ' + method + 'String(new D().x);')).toBe('7');
  }
  expect(evaluated('class B { constructor() { Object.defineProperty(this, "x", {value: 4}); } accessor x: uint8 = 2; } '
    + method + 'String(new D().x);')).toBe('4');
  expect(evaluated('class B { set x(v) {} } class D extends B { x() { return 3; } } String(new D().x());')).toBe('3');
});

test('visibility follows the effective method or generated accessor', () => {
  const read = (body: string) => 'class C {' + body + '} const c: C = new C(); typeof c.x;';
  expect(evaluated(read('protected x(): string { return "m"; } accessor x: uint8 = 1;'))).toBe('number');
  expect(evaluated(read('protected accessor x: uint8 = 1; x(): string { return "m"; }'))).toBe('function');
  for (const body of ['x() {} protected accessor x: uint8 = 1;', 'accessor x: uint8 = 1; protected x() {}']) {
    expect(observeScript(read(body))).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-protected-member' } });
  }
});

test('JavaScript, a static member, a private name and an unseen base are not this rule\'s', () => {
  expect(evaluated('class B { get x() { return 1; } } class D extends B { x = 2; } String(new D().x);')).toBe('2');
  expect(evaluated('class B { static get x(): uint8 { return 1; } } class D extends B { static x: uint8 = 2; } String(D.x);')).toBe('2');
  expect(evaluated('class B { get x(): uint8 { return 1; } } class D extends B { #x: uint8 = 2; } String(new D().x);')).toBe('1');
  expect(evaluated('const B: any = class { get x() { return 1; } }; class D extends B { x: uint8 = 2; } String(new D().x);')).toBe('2');
  expect(evaluated('class D extends Error { get message(): string { return "m"; } } new D().message;')).toBe('m');
});

test('a callable getter preserves its receiver, arguments, result and write capability', () => {
  const types = 'class Animal {} class Dog extends Animal {} type API = { pick(x: Animal): Animal }; ';
  const base = 'class B { get pick(): API["pick"] { throw 0; } } ';
  for (const member of ['pick(x: Dog): Dog { return x; }', 'pick(x: Animal): string { return "bad"; }',
    'pick(x: Animal, count: uint8): Animal { return x; }']) {
    expect(observeScript(types + base + 'class D extends B {' + member + '}'))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  }
  expect(evaluated(types + base + 'class D extends B { pick(x: Animal): Dog { return new Dog(); } } '
    + 'const d = new D(); const b: B = d; const saved = b.pick; String(saved.call(d, new Animal()) instanceof Dog);')).toBe('true');
  expect(observeScript(types + 'class B { get pick(): API["pick"] { throw 0; } set pick(v: API["pick"]) {} } '
    + 'class D extends B { pick(x: Animal): Animal { return x; } }'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
});

test('class arguments discharge a method replacement’s inherited getter contract', () => {
  const base = 'type API = {f(x: string): string}; type Fn = (x: string) => string; '
    + 'class B<T: type> {get f(): T {throw 0;}} ';
  const derived = 'class D<U: type> extends B.<U> {f(x: string): string {return x;}} ';
  for (const application of ['Family.<uint8>', 'Family.<Fn>', 'Family.<uint8 | string>']) {
    expect(observeScript(base + derived + 'const Family = D; function unused() {return ' + application + ';}'))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  }
  expect(observeScript(base + derived + 'function make<V: type>() {return new D.<V>();} make.<uint8>();'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  expect(evaluated(base + derived + 'const d = new D.<API["f"]>(); const b: B.<API["f"]> = d; '
    + 'const saved = b.f; saved.call(d, "ok");')).toBe('ok');
  expect(evaluated(base + 'let inits = 0; class D<U: type> extends B.<U> {static {inits++;} f(x: string): string {return x;}} '
    + 'const family: any = D; let errors = 0; for (let i = 0; i < 2; i++) {try {family.<uint8>;} catch (e) {errors++;}} '
    + 'const a = family.<API["f"]>; const b = family.<API["f"]>; String(errors) + "/" + String(inits) + "/" + String(a === b);'))
    .toBe('2/1/true');
});

test('a deferred generic construction uses the family read by that invocation', () => {
  const declarations = 'class B<T: type> { get f(): T { throw 0; } } '
    + 'class D<U: type> extends B.<U> { f(x: string): string { return x; } } ';
  expect(evaluated(declarations + 'function dormant() { return new D.<uint8>(); } "ready";')).toBe('ready');
  for (const body of ['return new D.<V>();', 'const result = new D.<V>(); return result;']) {
    expect(evaluated(declarations + `function make<V: type>() { ${body} }`
      + 'let count = 0; class Good<T: type> { static { count++; } } D = Good;'
      + 'const a = make.<uint8>(); const b = make.<uint8>(); String(a instanceof Good) + "/" + String(b instanceof Good) + "/" + count;'))
      .toBe('true/true/1');
  }
  expect(observeScript(declarations + 'const Family = D; function mk<V: type>() { return new Family.<V>(); }'
    + 'function dormant() { return mk.<uint8>(); }')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
});

import { test, expect } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript, ok } from '../harness.mts';

// #sec-runtime-type-of-a-value: a callable's runtime type is its signature at
// every depth. #sec-isoftype checks that signature at function-typed boundaries.
// Inference also reaches callable properties. Runtime cases use explicit any
// bindings and try/catch to distinguish runtime failures from early errors.

function caught(body: string): string {
  return `let r; try { ${body} } catch (e) { r = "runtime: " + e.message; } r;`;
}

// Callable type reflection.

test('the top level is unchanged', () => {
  expect(evaluated('String(Reflect.typeOf((x: uint8): uint16 => 1));')).toBe('(x: uint.<8>) => uint.<16>');
  expect(evaluated('String(Reflect.typeOf((x) => x));')).toBe('(x: any) => void');
});

test('a callable inside a structure reports its signature, at any depth', () => {
  expect(evaluated('String(Reflect.typeOf({ f: (x: uint8): uint16 => 1 }));')).toBe('{ f: (x: uint.<8>) => uint.<16> }');
  expect(evaluated('String(Reflect.typeOf({ f(x: uint8): uint16 { return 1; } }));')).toBe('{ f: (x: uint.<8>) => uint.<16> }');
  expect(evaluated('String(Reflect.typeOf([(x: uint8) => {}]));')).toBe('[].<(x: uint.<8>) => void>');
  expect(evaluated('String(Reflect.typeOf({ a: { f: (x: uint8) => {} } }));')).toBe('{ a: { f: (x: uint.<8>) => void } }');
  // `{ f: fn }` and `{ f: {} }` are distinct.
  expect(evaluated('String(Reflect.typeOf({ f: (x: uint8) => {} }) === Reflect.typeOf({ f: {} }));')).toBe('false');
  // Reflection sees the member as a function.
  expect(evaluated('const r = Reflect.getReflection(Reflect.typeOf({ f: (x: uint8) => {} })); String(Reflect.getReflection(r.properties[0].type).kind);')).toBe('function');
});

test('a built-in, a bound function and a Proxy declare nothing and are the untyped catch-all', () => {
  expect(evaluated('String(Reflect.typeOf({ f: Math.max }));')).toBe('{ f: () => void }');
  expect(evaluated('const f = function (x: uint8): uint8 { return x; }; String(Reflect.typeOf(f.bind(null)));')).toBe('() => void');
  expect(evaluated('const f = (x: uint8): uint8 => x; String(Reflect.typeOf(new Proxy(f, {})));')).toBe('() => void');
});

test('a signature resolves under the frame the function captured', () => {
  expect(evaluated('function mk<T: type>(x: T) { return (y: T): T => y; } String(Reflect.typeOf(mk((1 := uint8))));')).toBe('(y: uint.<8>) => uint.<8>');
  expect(evaluated('function mk<T: type>(x: T) { return { f: (y: T): T => y }; } String(Reflect.typeOf(mk((1 := uint8))));')).toBe('{ f: (y: uint.<8>) => uint.<8> }');
  // A generic declaration's method reports over the class's parameters, as its constructor does.
  expect(evaluated('class Box<T: type> { v: T; m(y: T): T { return y; } constructor(v: T) { this.v = v; } } String(Reflect.typeOf(Box.prototype.m));')).toBe('<T: type>(this: its receiver, y: T) => T');
  expect(evaluated('class Box<T: type> { v: T; constructor(v: T) { this.v = v; } } String(Reflect.typeOf(Box)) + " | " + String(Reflect.typeOf(Box.<uint8>));')).toBe('<T: type>(v: T) => Box.<T> | (v: uint.<8>) => Box.<uint.<8>>');
});

test('a signature resolves when asked, in the function\'s own scope', () => {
  expect(evaluated('function f(x: Later) {} class Later {} String(Reflect.typeOf(f));')).toBe('(x: Later) => void');
  expect(evaluated('function mk() { type L = uint8; return (x: L): L => x; } const g = mk(); String(Reflect.typeOf(g));')).toBe('(x: uint.<8>) => uint.<8>');
  // A same-named alias at the reflecting site does not capture the annotation.
  expect(evaluated('function mk() { type L = uint8; return (x: L): L => x; } const g = mk(); type L = string; String(Reflect.typeOf(g));')).toBe('(x: uint.<8>) => uint.<8>');
});

test('a class constructor inside a structure reports its constructor signature; an enum keeps its names', () => {
  expect(evaluated('class C { static x = 1; constructor(v: uint8) {} } String(Reflect.typeOf({ C }));')).toBe('{ C: (v: uint.<8>) => C }');
  expect(evaluated('class C { static x = 1; constructor(v: uint8) {} } String(Reflect.typeOf(C));')).toBe('(v: uint.<8>) => C');
  // Two classes with identical default constructors are two types.
  expect(evaluated('value class C { x: uint8 = 1; } value class D { y: string = ""; } String(Reflect.typeOf(C)) + " " + String(Reflect.typeOf(C) !== Reflect.typeOf(D));')).toBe('() => C true');
  expect(evaluated('enum E { A, B } String(Reflect.typeOf({ E }));')).toBe('{ E: { 0: E, 1: E, A: E, B: E } }');
});

test('a computed-type formal stays dynamic; an unresolved annotation is rejected', () => {
  expect(evaluated('function wrapOf(T) { return T; } const f = (x: wrapOf(uint8)): uint8 => x; String(Reflect.typeOf({ f }));')).toBe('{ f: (x: any) => uint.<8> }');
  expectStaticTypeError('const g = [function (x: Nope) {}][0]; String(Reflect.typeOf({ g }));');
});

// Inference through a callable.

test('inference reaches through a callable property, on both sides', () => {
  expect(evaluated('function g<T: type>(o: { f: (x: T) => void }): string { return String(T); } g({ f: (x: uint8) => {} });')).toBe('uint.<8>');
  expect(evaluated('class W<T: type> { constructor(o: { f: (x: T) => void }) {} } String(Reflect.typeOf(new W({ f: (x: uint8) => {} })));')).toBe('W.<uint.<8>>');
  expect(evaluated('function g<T: type>(os: [].<{ f: (x: T) => void }>): string { return String(T); } g([{ f: (x: uint8) => {} }]);')).toBe('uint.<8>');
  // The checker infers the same result type.
  expectStaticTypeError('function g<T: type>(o: { f: (x: T) => void }): T { throw new Error(); } const r: string = g({ f: (x: uint8) => {} });');
  // A callback argument contributes its parameter type directly.
  expect(evaluated('function g<T: type>(f: (x: T) => void): string { return String(T); } g((x: uint8) => {});')).toBe('uint.<8>');
  // An unannotated callable contributes any.
  expect(evaluated('function g<T: type>(o: { f: (x: T) => void }): string { return String(T); } g({ f: (x) => {} });')).toBe('any');
});

// Function-typed boundaries.

test('a mismatched callable is refused at a function-typed binding, both sides', () => {
  expectStaticTypeError('function g(x: string): string { return "s"; } const f: (x: uint8) => uint8 = g;');
  expect(evaluated(`const pick: any = [(x: string) => "s"][0]; ${caught('const f: (x: uint8) => uint8 = pick; r = "admitted";')}`)).toContain('runtime:');
  // #sec-static-type-of-an-expression: const preserves the arrow's signature,
  // allowing the checker to reject the incompatible binding.
  expect(ok('const g = (x: string) => "s"; const f: (x: uint8) => uint8 = g;')).toBe(false);
  // An untyped callback or a matching typed callback satisfies the boundary.
  expect(evaluated(`const pick: any = [(x) => x][0]; ${caught('const f: (x: uint8) => uint8 = pick; r = "admitted";')}`)).toBe('admitted');
  expect(evaluated(`const pick: any = [(x: uint8): uint8 => x][0]; ${caught('const f: (x: uint8) => uint8 = pick; r = "admitted " + String(f(3));')}`)).toBe('admitted 3');
  expect(evaluated('const a: [].<uint8> = [1, 2]; String(a.map((x) => x + 1).length);')).toBe('2');
});

test('a mismatched callable MEMBER is refused, and `is` answers false', () => {
  expectStaticTypeError('const o: { f: (x: uint8) => uint8 } = { f: (x: string) => "s" };');
  expect(evaluated(`const v = { f: (x: string) => "s" }; const pick: any = [v][0]; ${caught('const o: { f: (x: uint8) => uint8 } = pick; r = "admitted";')}`)).toContain('runtime:');
  expect(evaluated(`interface I { f(x: uint8): uint8; } const v = { f: (x: string) => "s" }; const pick: any = [v][0]; ${caught('const o: I = pick; r = "admitted";')}`)).toContain('runtime:');
  expect(evaluated('String(({ f: (x: string) => "s" }) is { f: (x: uint8) => uint8 });')).toBe('false');
  expect(evaluated('String(({ f: (a: uint8, b: uint8) => 1 }) is { f: () => uint8 });')).toBe('false');
  expect(evaluated('String(({ f: (x: uint8): uint8 => x }) is { f: (x: uint8) => uint8 });')).toBe('true');
});

test('this-adoption at the boundary: a non-arrow function at a this-typed member adopts it; an arrow is that member too', () => {
  // #sec-this-adoption: an interface's method member carries the self
  // [[ThisType]]; a plain function stored there IS called with that `this`, so
  // it adopts it at the check, as the checker adopts it for a literal or a
  // reference. An arrow has no `this` of its own. It declares no receiver, and
  // a method is reached only through an object that has it, so the arrow is
  // handed a receiver it does not read: it is the member, statically and at
  // run time. The design's `drain({ next: () => ... })` is this case.
  const BUS = 'interface Bus { on(name: string): void; } ';
  expect(evaluated(`${BUS} let b: Bus = { on(name: string): void {} }; "ok";`)).toBe('ok');
  expect(evaluated(`${BUS} function on(name: string): void {} const pick: any = [{ on }][0]; ${caught('const b: Bus = pick; r = "admitted";')}`)).toBe('admitted');
  expect(ok(`${BUS} let b: Bus = { on: (name: string): void => {} };`)).toBe(true);
  expect(evaluated(`${BUS} const v = { on: (name: string): void => {} }; const pick: any = [v][0]; ${caught('const b: Bus = pick; r = "admitted";')}`)).toBe('admitted');
  // It is still checked as a function: its parameters and its result.
  expect(ok(`${BUS} let b: Bus = { on: (name: uint8): void => {} };`)).toBe(false);
  // The reverse crossing stays refused: a method put where no `this` is supplied.
  expect(ok(`${BUS} class C { on(name: string): void {} } const f: (name: string) => void = new C().on;`)).toBe(false);
  // And an explicit `this` type is met only by a signature that declares one.
  expect(observeScript('type S = { x: uint8 }; const f: (this: S) => uint8 = () => 1;'))
    .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-assignability' } });
  expect(evaluated(`type S = { x: uint8 }; const source: any = (): uint8 => 1; ${caught('const f: (this: S) => uint8 = source; r = "admitted";')}`)).not.toBe('admitted');
});

test('a rest typed by a fixed tuple is positional in the relation', () => {
  // Found by the boundary check: a pack bound from two arguments reads as
  // `[uint32, float32]`, and a positional callback must be assignable to it.
  expect(evaluated('String(Reflect.isAssignable(type (x: uint32, y: float32) => void, type (...xs: [uint32, float32]) => void));')).toBe('true');
  expect(evaluated('function apply2<...Cs: [].<type>>(cb: (ref ...xs: Cs) => void, ref ...xs: Cs): void { cb(...xs); } let a: uint32 = 1; let f: float32 = 2; apply2((ref x: uint32, ref y: float32) => { x = 2; y = 3; }, ref a, ref f); String(a) + "/" + String(f);')).toBe('2/3');
});

test('the catch-all stays [[Untyped]] and a written any signature does not', () => {
  expect(evaluated('String(Reflect.isAssignable(Reflect.typeOf((x) => x), type (x: uint8) => uint8));')).toBe('true');
  expect(evaluated('String(Reflect.isAssignable(Reflect.typeOf((x: string) => "s"), type (x: uint8) => uint8));')).toBe('false');
  expect(evaluated('String(Reflect.isAssignable(Reflect.typeOf((x: uint8) => x), type (x: uint8) => uint8));')).toBe('true');
  expect(evaluated('String(Reflect.isAssignable(type (x: any) => any, type (x: uint8) => uint8));')).toBe('false');
});

test('a literal\'s own method is a method member, held in a variable or not', () => {
  // #sec-this-adoption: two methods agree on the self [[ThisType]]. A method
  // an object literal types by its own annotations is one, whether the literal
  // is written at the interface-typed position or reaches it through a variable.
  expect(evaluated('interface I { m(): uint8; } const o = { m(): uint8 { return 1; } }; const v: I = o; String(v.m());')).toBe('1');
  expect(evaluated('interface I { m(): uint8; } const v: I = { m(): uint8 { return 1; } }; String(v.m());')).toBe('1');
  // Its result is still compared.
  expect(ok('interface I { m(): uint8; } const o = { m(): string { return String(1); } }; const v: I = o;')).toBe(false);
  expect(ok('interface I { m(x: uint8): uint8; } const o = { m(x: string): uint8 { return 1; } }; const v: I = o;')).toBe(false);
});

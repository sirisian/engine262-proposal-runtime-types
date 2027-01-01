import { describe, expect, test } from 'vitest';
import { evaluated, expectThrown, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * Spec: #sec-enums. The members of an enum are the ones its declaration lists, and nothing adds to them. A read of
 * another member, and a conversion whose operand has only known values and none of them an enumerator's, cannot succeed
 * and are type errors where they are written. So are an update of a binding of the enum's type, whose result is a value
 * of the underlying type (#sec-unary-operators-for-typed-values), and `delete` of an enumerator.
 */

const color = 'enum Color { Red, Green } ';
const sparse = 'enum Sparse: uint8 { A = 10, B = 20 } ';
const refused = (source: string, rule: string) => expect(observeScript(source), source)
  .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });

describe('a read of a member the enum does not have', () => {
  test.each([
    ['a returned value', `${color} function f(): Color { return Color.Gren; }`],
    ['a comparison', `${color} function f(c: Color): boolean { return c === Color.Gren; }`],
    ['a computed name', `${color} function f(): any { return Color['Gren']; }`],
    ['a name held by a constant', `${color} const k = 'Gren'; function f(): any { return Color[k]; }`],
    ['a finite set of names', `${color} function f(k: 'x' | 'y'): any { return Color[k]; }`],
    ['a Symbol', `${color} const s = Symbol('s'); function f(): any { return Color[s]; }`],
    ['a position past the last', `${color} function f(): any { return Color[2]; }`],
    ['a negative position', `${color} function f(): any { return Color[-1]; }`],
    ['a value in place of a position', `${sparse} function f(): any { return Sparse[10]; }`],
    ['a property of a function', `${color} function f(): any { return Color.name; }`],
    ['a called member', `${color} function f(c: Color): any { return Color.tostring(c); }`],
    ['a constructed member', `${color} function f(): any { return new Color.Gren(); }`],
    ['an optional chain', `${color} function f(): any { return Color?.Gren; }`],
    ['an inner link of an optional chain', `${color} function f(): any { return Color?.Gren?.x; }`],
    ['typeof', `${color} function f(): any { return typeof Color.Gren; }`],
    ['a coalescing store', `${color} function f(): void { Color.Gren ??= 5; }`],
    ['a label over another type', `${color} function f(x): void { switch (x) { case Color.Gren: break; } }`],
    ['an annotation', `${color} function f(c: Color.Gren): void {}`],
    ['a type argument', `${color} let xs: [].<Color.Gren> = [];`],
    ['a match clause', `${color} function f(c: Color): any { return match (c) { when Color.Gren: 1; default: 0; }; }`],
    ['an `is` test', `${color} function f(c: Color): any { return c is Color.Gren; }`],
    ['an object pattern', `${color} const { Gren } = Color;`],
    ['an assignment pattern', `${color} let g; ({ Gren: g } = Color);`],
    ['a nested pattern', `${color} const { e: { Gren } } = { e: Color };`],
    ['an initializer of another enum', `${color} enum Shade { Dark = Color.Gren }`],
    ['a where clause', `${color} function f(n: int32) where n > Color.Gren {}`],
    ['an enum of a function body', 'function f(): any { enum Local { A } return Local.B; }'],
    ['a script without annotations', `${color} function f() { return Color.Gren; }`],
  ])('is refused: %s', (_, source) => refused(source, 'rt-undeclared-member'));

  test('names the slip', () => {
    expectThrown(`${color} Color.Gren;`, '"Gren" is not an enumerator of "Color"');
    expectThrown(`${sparse} Sparse[10];`, '10 is not a position of "Sparse", which has 2 enumerators; an index is a position, and "Sparse(10)" finds an enumerator by its value');
  });

  test.each([
    ['the `in` operator', `${color} String('Gren' in Color) + String('Red' in Color);`, 'falsetrue'],
    ['a pattern with a default', `${color} const { Gren = 5 } = Color; String(Gren);`, '5'],
    ['the rest of a pattern', `${color} const { Red, ...rest } = Color; String(rest.Green);`, '1'],
    ['a key that is not established', `${color} function f(k: string): any { return Color[k]; } String(f('Gren'));`, 'undefined'],
    ['a finite set with an enumerator in it', `${color} function f(k: 'x' | 'Green'): any { return Color[k]; } String(f('Green'));`, '1'],
    ['a receiver of type any', `${color} const o: any = Color; String(o.Gren);`, 'undefined'],
    ['a position', `${sparse} String(Sparse[0]) + ' ' + String(Sparse['1']);`, '10 20'],
    ['an enumerator named as an inherited member', 'enum E { toString, keys } String(E.toString) + String(E.keys);', '01'],
    ['a parameter of the same name', `${color} function f(Color) { return Color.Gren; } String(f({ Gren: 1 }));`, '1'],
    ['a block binding of the same name', `${color} { let Color = { Gren: 2 }; String(Color.Gren); }`, '2'],
    ['an assigned binding', `${color} function g() { Color = { Gren: 3 }; } g(); String(Color.Gren);`, '3'],
    ['a binding a direct eval can assign', `${color} function g(s) { eval(s); } g('Color = { Gren: 4 }'); String(Color.Gren);`, '4'],
    ['a decorated enum', `function d(v, c) {} @d ${color} String(Color.Gren);`, 'undefined'],
    ['a deletion of nothing', `${color} String(delete Color.Gren);`, 'true'],
  ])('is not confused with %s', (_, source, expected) => {
    expect(evaluated(source)).toBe(expected);
  });

  test('every member a Type Object of an enum inherits can be read', () => {
    const keys = evaluated(`${color} const names = []; for (let o = Object.getPrototypeOf(Color); o; o = Object.getPrototypeOf(o)) names.push(...Object.getOwnPropertyNames(o)); [...new Set(names)].join();`).split(',');
    expect(keys).toEqual(expect.arrayContaining(['toString', 'keys', 'underlying', 'byteLength', 'preferredLanes', 'hasOwnProperty', 'constructor']));
    for (const key of keys) expect(observeScript(`${color} function f(): any { return Color.${key}; }`), key).toMatchObject({ completion: { Type: 'normal' } });
    expect(evaluated(`${color} String(Color.preferredLanes);`)).toBe('undefined');
    expect(evaluated(`${color} typeof Color[Symbol.iterator] + typeof Color[Symbol.hasInstance] + Color[Symbol.toStringTag];`)).toBe('functionfunctionEnum');
  });
});

describe('a conversion with no enumerator to give', () => {
  test.each([
    ['a number', `${color} function f(): Color { return Color(7); }`],
    ['the cast operator', `${color} function f(): Color { return 7 := Color; }`],
    ['a constant expression', `${color} function f(): any { return Color(3 + 4); }`],
    ['a named constant', `${color} const k = 7; function f(): any { return Color(k); }`],
    ['a fraction', `${color} function f(): any { return Color(0.5); }`],
    ['a name', `${color} function f(): any { return Color('Green'); }`],
    ['a value the underlying type cannot hold', `${sparse} function f(): any { return Sparse(266); }`],
    ['a union of other values', `${color} function f(n: 5 | 6): any { return Color(n); }`],
    ['a choice between other values', `${color} function f(b: boolean): any { return Color(b ? 5 : 6); }`],
    ['an enumerator of another enum', `${color} ${sparse} function f(): any { return Color(Sparse.A); }`],
    ['a constant alias of the enum', `${color} const K = Color; function f(): any { return K(7); }`],
    ['another string', "enum S: string { A = 'a' } function f(): any { return S('b'); }"],
    ['another bigint', 'enum B: bigint { A = 1 } function f(): any { return B(2); }'],
    ['null', `${color} function f(): any { return Color(null); }`],
    ['a type with no conversion to the underlying type', `${color} function f(s: string): any { return Color(s); }`],
    ['values a function gives', 'enum E: float32 { A = (i, name) => i * 100, B } function f(): any { return E(50); }'],
  ])('is refused: %s', (_, source) => refused(source, 'rt-explicit-conversion'));

  test('names the slip', () => {
    expectThrown(`${color} Color(7);`, '7 is not the value of an enumerator of "Color"');
    expectThrown(`${color} Color('Green');`, '"Green" is the name of an enumerator of "Color" and not its value; read it as "Color.Green"');
    expectThrown(`${color} function f(n: 5 | 6): any { return Color(n); }`, 'no value of "5 | 6" is the value of an enumerator of "Color"');
  });

  test.each([
    ['an enumerator value', `${color} String(Color(1) === Color.Green) + String((1 := Color) === Color.Green);`, 'truetrue'],
    ['a number for a string enum', "enum S: string { A = '5' } String(S(5) === S.A) + String((5 := S) === S.A);", 'truetrue'],
    ['a number for a bigint enum', 'enum B: bigint { A = 1, C } String(B(2) === B.C);', 'true'],
    ['a bigint for a numeric enum', `${color} String(Color(1n) === Color.Green);`, 'true'],
    ['a float the underlying type rounds', 'enum F: float32 { A = 0.1 } String(F(0.1) === F.A);', 'true'],
    ['a union with one enumerator value', `${color} function f(n: 1 | 6): any { return Color(n); } String(f(1));`, '1'],
    ['an enumerator', `${color} String(Color(Color.Green) === Color.Green);`, 'true'],
    ['a value a function gives', 'enum E: float32 { A = (i, name) => i * 100, B } String(E(100) === E.B);', 'true'],
    ['an assigned binding', `${color} function g() { Color = (n) => n; } g(); String(Color(7));`, '7'],
  ])('leaves alone %s', (_, source, expected) => {
    expect(evaluated(source)).toBe(expected);
  });

  test('is decided when it runs for an operand whose values are not all known', () => {
    for (const operand of ['v', '(v := int32)']) {
      expectThrown(`${color} function f(v) { return Color(${operand}); } f(7);`, 'is not a value of this enum');
      expectThrown(`${color} function f(v) { return ${operand} := Color; } f(7);`, 'is not a value of this enum');
      expect(evaluated(`${color} function f(v) { return Color(${operand}) === (${operand} := Color); } String(f(1));`)).toBe('true');
    }
    expectThrown(`${color} const n: any = 7; Color(n);`, 'is not a value of this enum');
  });

  test('compares values exactly', () => {
    const wide = 'enum Wide: uint64 { A = 9007199254740993 } ';
    expect(evaluated(`${wide} String(Wide(9007199254740993) === Wide.A) + String((9007199254740993 := Wide) === Wide.A);`)).toBe('truetrue');
    refused(`${wide} Wide(9007199254740992);`, 'rt-explicit-conversion');
    expectThrown(`${wide} function f(v: uint64) { return Wide(v); } f(9007199254740992);`, 'is not a value of this enum');
    expect(evaluated('enum D: decimal64 { A = 1.00 } String(D(1) === D.A) + String(D(1.0) === D.A);')).toBe('truetrue');
    expect(evaluated('enum D: decimal128 { A = 0.1 } String(D(0.1) === D.A) + String((0.1 := D) === D.A);')).toBe('truetrue');
  });
});

describe('an update or a deletion', () => {
  test.each([
    ['a parameter', `${color} function f(c: Color): void { c++; }`],
    ['a prefix decrement', `${color} function f(c: Color): void { --c; }`],
    ['a field', `${color} class C { c: Color = Color.Red; m() { this.c++; } }`],
    ['an optional value after a test', `${color} function f(c: Color | null): void { if (c !== null) c++; }`],
    ['a string enum', "enum S: string { A = 'a' } function f(s: S): void { s++; }"],
  ])('stores a value of the underlying type: %s', (_, source) => refused(source, 'rt-conversion-protocol'));

  test.each([
    ['an enumerator', `${color} function f(): void { delete Color.Red; }`],
    ['a computed name', `${color} function f(): void { delete Color['Red']; }`],
    ['a position', `${color} function f(): void { delete Color[1]; }`],
    ['a finite set of names', `${color} function f(k: 'Red' | 'Green'): void { delete Color[k]; }`],
  ])('deletes a constant of the program: %s', (_, source) => refused(source, 'rt-typed-delete'));

  test('goes by the declared type of the binding', () => {
    expect(evaluated(`${color} let n = Color.Red; n++; String(n);`)).toBe('1');
    expect(evaluated(`${color} function f(c: Color): any { let n: int32 = c; n++; return n; } String(f(Color.Green));`)).toBe('2');
    expect(evaluated(`${color} function f(c: Color | int32): any { c++; return c; } String(f(Color.Green));`)).toBe('2');
  });
});

describe('an imported enum', () => {
  const producer = 'enum Color { Red, Green } export { Color };';
  const forms = [
    ['by name', 'import { Color as E } from "producer";', 'E'],
    ['through a namespace', 'import * as ns from "producer";', 'ns.Color'],
    ['re-exported', 'import { Hue } from "relay";', 'Hue'],
  ] as const;
  const graph = (main: string, source = producer) => observeModuleGraph({ producer: source, relay: 'export { Color as Hue } from "producer";', main });

  for (const [label, imports, E] of forms) {
    test(`is read and stored to as a local one before anything is evaluated: ${label}`, async () => {
      for (const [body, rule] of [
        [`function f(): any { return ${E}.Gren; }`, 'rt-undeclared-member'],
        [`function f(c: ${E}.Gren): void {}`, 'rt-undeclared-member'],
        [`function f(c): any { return match (c) { when ${E}.Gren: 1; default: 0; }; }`, 'rt-undeclared-member'],
        [`const { Gren } = ${E};`, 'rt-undeclared-member'],
        [`function f(): void { ${E}.Gren = 5; }`, 'rt-undeclared-member'],
        [`function f(): void { ${E}.Red = 5; }`, 'rt-readonly-store'],
        [`function f(): void { delete ${E}.Red; }`, 'rt-typed-delete'],
        [`function f(): any { return ${E}(); }`, 'rt-call-argument'],
      ]) {
        expect(await graph(`${imports} ${body}`), body).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule, phase: 'static' } });
      }
    });

    test(`is converted to and updated as a local one: ${label}`, async () => {
      for (const [body, rule] of [
        [`function f(): any { return ${E}(7); }`, 'rt-explicit-conversion'],
        [`function f(): any { return 7 := ${E}; }`, 'rt-explicit-conversion'],
        [`function f(c: ${E}): void { c++; }`, 'rt-conversion-protocol'],
      ]) {
        const result = await graph(`${imports} ${body}`);
        expect(result, body).toMatchObject({ status: 'rejected', diagnostic: { rule } });
        expect(result.bodyEntries).not.toContain('main');
      }
      expect(await graph(`${imports} if (${E}(1) !== ${E}.Green || (1 := ${E}) !== ${E}[1] || 'Gren' in ${E} || ${E}.toString(${E}.Red) !== 'Red') throw Error('value');`))
        .toMatchObject({ status: 'fulfilled' });
    });
  }

  test('is judged by what its own module does with the name', async () => {
    expect(await graph('import { Color } from "producer"; if (Color.Gren !== 1) throw Error("value");',
      'enum Color { Red } Color = { Gren: 1 }; export { Color };')).toMatchObject({ status: 'fulfilled' });
    expect(await graph('import { Color } from "producer"; if (Color.Gren !== undefined) throw Error("value");',
      'function d(v, c) {} @d enum Color { Red } export { Color };')).toMatchObject({ status: 'fulfilled' });
    expect(await graph('import { Color } from "producer"; function f(Color) { return Color.Gren; } if (f({ Gren: 1 }) !== 1) throw Error("value");'))
      .toMatchObject({ status: 'fulfilled' });
  });
});

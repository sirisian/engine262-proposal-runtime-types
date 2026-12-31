import { describe, expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-contextual-types: a conversion converts a value, so its operand is typed
 * on its own, in both spellings of #sec-explicit-conversion. Only what has no
 * type of its own takes the one of the type converted to: a function with a
 * signature for each of several results (#sec-overloading-on-return-type), and
 * one whose result alone has a type parameter.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;
/** What `uint8(x)` and `x := uint8` give. */
const both = (declarations: string, operand: string, type = 'uint8'): string[] => [`${type}(${operand})`, `((${operand}) := ${type})`]
  .map((conversion) => evaluated(`{ ${declarations} String(${conversion}); }`));

describe('an operand with a result of another type is converted', () => {
  test.each([
    ['a function of Math over a float32', 'const x: float32 = 5.5;', 'Math.round(x)', '6'],
    ['a function of Math over a wider integer', 'const x: uint16 = 300;', 'Math.max(x, 7)', '44'],
    ['a function of Math over Numbers', '', 'Math.max(300, 5)', '44'],
    ['a function of Math over a Number that the type does not hold', '', 'Math.round(5.5)', '6'],
    ['arms of a conditional', 'const x: float32 = 5.5, b: boolean = Date.now() > 0;', 'b ? Math.trunc(x) : 0', '5'],
    ['an overload that its arguments select', 'function half(x: float32): float32 { return x / 2; } function half(x: float64): float64 { return x / 2; } const x: float32 = 5;', 'half(x)', '2'],
    ['a method that its arguments select', 'class V { dot(o: V): float32 { return 5; } dot(k: float32): V { return this; } } const v = new V();', 'v.dot(v)', '5'],
    ['an operator that its operands select', 'class V { x: float32 = 1; operator*(o: V): float32 { return 5; } operator*(k: float32): V { return this; } } const v = new V();', 'v * v', '5'],
    ['an index operator that its index selects', 'class V { x: float32 = 1; operator[](i: uint32): float32 { return 5; } operator[](k: string): V { return this; } } const v = new V(); const i: uint32 = 0;', 'v[i]', '5'],
    ['a generic function whose arguments supply the parameter', 'function pick<T: type>(a: T, b: T): T { return b; } const x: float32 = 2.5;', 'pick(x, x)', '2'],
    ['a generic function over a Number that the type does not hold', 'function pick<T: type>(a: T, b: T): T { return b; }', 'pick(1, 300)', '44'],
  ])('%s', (_, declarations, operand, answer) => {
    expect(both(declarations, operand)).toEqual([answer, answer]);
  });

  test('at a width that is a type parameter', () => {
    expect(evaluated('function f<B: uint32>(x: float32): uint.<B> { return uint.<B>(Math.round(x)); } String([f.<8>(3), f.<8>(300)]);')).toBe('3,44');
    expect(evaluated('class W<B: uint32> { f(x: float32): uint.<B> { return uint.<B>(Math.round(x / 2)); } } String(new W.<8>().f(5));')).toBe('3');
  });

  test('a position that is no conversion still asks for its own type', () => {
    expect(observeScript('const x: float32 = 5.5; const n: uint8 = Math.round(x);')).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
    expect(rule('{ function half(x: float32): float32 { return x / 2; } function half(x: float64): float64 { return x / 2; } const x: float32 = 5; const n: uint8 = half(x); }')).toBe('rt-call-argument');
  });
});

describe('the type converted to selects one of several results', () => {
  const f = 'function f(): uint32 { return 10; } function f(): string { return "ten"; }';

  test('of a function, a method and an operator', () => {
    expect(both(f, 'f()', 'uint32')).toEqual(['10', '10']);
    expect(both(f, 'f()', 'string')).toEqual(['ten', 'ten']);
    expect(both(`${f} const b: boolean = Date.now() > 0, x: float32 = 2.5;`, 'b ? f() : Math.round(x)', 'uint32')).toEqual(['10', '10']);
    const V = 'class V { x: float32 = 1; at(o: V): V { return this; } at(o: V): float32 { return 5; } operator+(o: V): V { return this; } operator+(o: V): float32 { return 6; } } const v = new V();';
    expect(both(V, 'v.at(v)', 'float32')).toEqual(['5', '5']);
    expect(both(V, 'v + v', 'float32')).toEqual(['6', '6']);
  });

  test('and gives a type parameter that only the result has', () => {
    const typeOf = (declarations: string, operand: string) => [`uint8(${operand})`, `(${operand} := uint8)`]
      .map((conversion) => evaluated(`{ ${declarations} const r = ${conversion}; \`\${Reflect.typeOf(r)} \${r}\`; }`));
    expect(typeOf('function read<T: type>(v: any): T { return v; }', 'read(5)')).toEqual(['uint.<8> 5', 'uint.<8> 5']);
    expect(typeOf('function read<T: type, U: type>(v: T, w: any): U { return w; }', "read('a', 5)")).toEqual(['uint.<8> 5', 'uint.<8> 5']);
    // A default gives it as well, and the arguments do.
    expect(typeOf('function read<T: type = float64>(v: any): T { return v; }', 'read(5.5)')).toEqual(['uint.<8> 5', 'uint.<8> 5']);
    expect(typeOf('function read<T: type>(v: T): T { return v; }', 'read(300)')).toEqual(['uint.<8> 44', 'uint.<8> 44']);
    expect(rule('{ function read<T: type>(v: any): [].<T> { return [v]; } uint8(read(5)); }')).toBe('rt-generic-argument');
  });

  test('and is no answer where no result is of it', () => {
    for (const conversion of ['uint8(f())', '(f() := uint8)', 'String(f())', '(f())']) {
      expect(rule(`{ ${f} const n = ${conversion}; }`), conversion).toBe('rt-ambiguous-call');
    }
  });
});

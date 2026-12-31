import { describe, expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

/**
 * #sec-numbers-beside-values: a written number that can stand in the place of a
 * value takes the numeric type of that value, if the type can hold the number.
 */
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

/** Each form, with the value _v_ that may be missing and the number _n_ that replaces it. */
const forms: [name: string, body: (type: string, n: string) => string][] = [
  ['??', (type, n) => `function f(v: ${type} | undefined): any { const r = v ?? ${n}; return r; }`],
  ['||', (type, n) => `function f(v: ${type} | undefined): any { const r = v || ${n}; return r; }`],
  ['? :', (type, n) => `function f(v: ${type} | undefined): any { const r = v !== undefined ? v : ${n}; return r; }`],
  ['? : the other way round', (type, n) => `function f(v: ${type} | undefined): any { const r = v === undefined ? ${n} : v; return r; }`],
  ['match', (type, n) => `function f(v: ${type} | undefined): any { const r = match (v) { when undefined: ${n}; when let w: w; }; return r; }`],
  ['do', (type, n) => `function f(v: ${type} | undefined): any { const r = do { if (v === undefined) { ${n}; } else { v; } }; return r; }`],
  ['a default in an object pattern', (type, n) => `function f(v: ${type} | undefined): any { const o: { v?: ${type} } = v === undefined ? {} : { v }; const { v: r = ${n} } = o; return r; }`],
  ['a default in an array pattern', (type, n) => `function f(v: ${type} | undefined): any { const xs: [].<${type}> = v === undefined ? [] : [v]; const [r = ${n}] = xs; return r; }`],
  ['a default in a parameter', (type, n) => `function g({ v = ${n} }: { v?: ${type} }): any { return v; } function f(v: ${type} | undefined): any { return v === undefined ? g({}) : g({ v }); }`],
  ['a result', (type, n) => `function g(v: ${type} | undefined) { if (v !== undefined) return v; return ${n}; } function f(v: ${type} | undefined): any { return g(v); }`],
];

describe.each(forms)('%s', (_, body) => {
  test.each([['uint8', '7'], ['uint32', '7'], ['int32', '-7'], ['uint64', '9007199254740993'], ['float32', '0.5'], ['float64', '0.5'], ['decimal128', '0.1'], ['rational64', '3'], ['bigint', '7']])('a %s beside %s', (type, n) => {
    const same = `const n: ${type} = ${n}; const v: ${type} = 1;`;
    expect(evaluated(`${body(type, n)} ${same} [f(undefined) === n, f(v) === v].join();`)).toBe('true,true');
    // The sum, the comparison and the argument that the next line makes of it.
    expect(evaluated(`${body(type, n)} function add(a: ${type}, b: ${type}): ${type} { return a + b; } ${same} [f(undefined) + v === n + v, f(v) + v === v + v, add(f(undefined), v) === n + v].join();`)).toBe('true,true,true');
  });

  test('a number that the type cannot hold stays a Number', () => {
    for (const [type, n] of [['uint8', '-1'], ['uint8', '300'], ['uint8', '1.5'], ['int8', '200'], ['uint32', '0.5']]) {
      expect(evaluated(`${body(type, n)} String(f(undefined) === ${n});`), `${type} ${n}`).toBe('true');
      expect(evaluated(`${body(type, n)} String(Reflect.typeOf(f(undefined)));`), `${type} ${n}`).toBe('number');
    }
  });
});

test('the type is there for the checker', () => {
  expectStaticTypeError('function f(v: uint32 | undefined): any { const s: string = v ?? 0; }');
  accepted('function take(v: uint32): void {} function f(v: uint32 | undefined): any { take(v ?? 0); take(v || 0); take(v !== undefined ? v : 0); }');
  accepted('function area({ width = 1, height = 1 }: { width?: uint8, height?: uint8 }) { const r: uint8 = width * height; return r; } area({}); area({ width: 3 });');
  accepted('function find(xs: [].<uint32>, k: uint32) { for (const x of xs) if (x === k) return x; return 0; } const n: uint32 = find([1], 2);');
});

test('constants and arithmetic over numbers are written numbers', () => {
  expect(evaluated('const LIMIT = 10; function f(v: uint32 | undefined): any { const n: uint32 = 10; return (v ?? LIMIT) === n; } String(f(undefined));')).toBe('true');
  expect(evaluated('function f(v: uint32 | undefined): any { const n: uint32 = 3600; return (v ?? 60 * 60) === n; } String(f(undefined));')).toBe('true');
  expect(evaluated('function f(v: rational64 | undefined): any { return String(v ?? 1 / 3); } f(undefined);')).toBe('1/3');
  expect(evaluated('function f(v: uint8 | undefined, c: boolean): any { const n: uint8 = 1; return (v ?? (c ? 0 : 1)) === n; } String(f(undefined, false));')).toBe('true');
});

test('the value of a variable is no written number', () => {
  expect(evaluated('function f(v: uint8 | undefined, d: number): any { return String(Reflect.typeOf(v ?? d)); } f(undefined, 1);')).toBe('number');
  expect(evaluated('function f(v: uint8 | undefined, d: uint16): any { return String(Reflect.typeOf(v ?? d)); } f(undefined, 1);')).toBe('uint.<16>');
});

test('a type that the place asks for comes first', () => {
  expect(evaluated('function f(v: uint8 | undefined): any { const r: uint8 | float32 = v ?? 1; return String(Reflect.typeOf(r)); } f(undefined);')).toBe('uint.<8>');
  expect(evaluated('function f(c: boolean): any { const r: uint64 = c ? 1 : 2; return String(Reflect.typeOf(r)); } f(true);')).toBe('uint.<64>');
});

test('values of several types, of another kind or of unknown type give a number none', () => {
  expect(evaluated('function f(v: uint8 | uint16 | undefined): any { return String(Reflect.typeOf(v ?? 0)); } f(undefined);')).toBe('number');
  expect(evaluated('function f(v: string | undefined): any { return String(Reflect.typeOf(v ?? 0)); } f(undefined);')).toBe('number');
  expect(evaluated('function f(v: any): any { return String(Reflect.typeOf(v ?? 0)); } f(undefined);')).toBe('number');
  expect(evaluated('function f(v) { return v ?? 0; } String(f(undefined) === 0);')).toBe('true');
});

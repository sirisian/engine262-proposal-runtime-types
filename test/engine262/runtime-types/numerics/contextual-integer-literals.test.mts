import { expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, expectStaticTypeError, expectThrownKind, observeScript } from '../harness.mts';

const wide = '9007199254740993';
const rounded = '9007199254740992';
const digits = `${wide}.0`;
const max = '18446744073709551615';

test.each([
  digits, '9_007_199_254_740_993.00', '90_071_992_547_409_930e-1', '9.007199254740993e+15',
  '9007199254740993e0', '+(9007199254740993.0)', '-(-9007199254740993.0)', '0x20000000000001',
])('the spelling %s denotes one integer in a binding and a default', (n) => {
  expect(evaluated(`
    const x: uint64 = ${n};
    const a: [uint64 = ${n}] = [];
    String(x) + "," + String(a[0]);
  `)).toBe(`${wide},${wide}`);
});

test.each([
  `let x: uint64 = 0; x = ${digits}; String(x);`,
  `let x: uint64 = 0; x += ${digits}; String(x);`,
  `function f(): uint64 { return ${digits}; } String(f());`,
  `function f(x: uint64) { return String(x); } f(${digits});`,
  `function f<T: type>(x: T): T { return x; } String(f.<uint64>(${digits}));`,
  `class C { x: uint64 = ${digits}; } String(new C().x);`,
  `const a: {x: uint64} = {x: ${digits}}; String(a.x);`,
  `const a: [uint64] = [${digits}]; String(a[0]);`,
  `const a: [].<uint64> = [${digits}]; String(a[0]);`,
  `const a: uint64 | string = ${digits}; String(a);`,
  `const a: uint64 | float64 = ${digits}; String(a);`,
  `type Id = uint64 where this > ${rounded}; const x: Id = ${digits}; String(x);`,
  `const n = ${digits}; type Id = uint64 where this > ${rounded}; const x: Id = n; String(x);`,
  `const n = ${digits}; const m = n; function f() { const n = 9; const x: uint64 = m; return String(x); } f();`,
  `const n = ${digits}; function f(x) { return String(n + x); } f(uint64(0));`,
  `function f(x, b) { return String(x + (b ? ${digits} : 1)); } f(uint64(0), true);`,
])('read the exact literal at the receiving position, %s', (program) => {
  expect(evaluated(program)).toBe(wide);
});

test.each([
  'const x: uint8 = 1e-900;',
  'const x: uint8 = 255.00000000000001;',
  'const x: uint64 = 9007199254740993.0001;',
  'const x: int64 = -(9223372036854775809.0);',
  'const x: bigint = 1e-900;',
  'const x: uint8 | 0 = 1e-900;',
  'const x: uint8 = 1e99999999999999999999;',
  'const n = 1e-900; const x: uint8 = n;',
  'function f(x: uint8) { return x < 1e-900; }',
  'function f(x: uint8) { return x + 1e-900; }',
  'function f(x: int64) { return x + -9223372036854775809.0; }',
  'function f(x: uint8) { return x | 1e-900; }',
])('an unrepresentable literal is refused before execution, %s', (source) => {
  expect(observeScript(source)).toMatchObject({
    bodyEntered: false, errorClass: 'StaticTypeError',
    diagnostic: { code: 'RT_NUMERIC_RANGE', phase: 'static' },
  });
});

test('check the sign before the width and test the converted value against refinements', () => {
  expect(evaluated(`const x: uint64 = ${max}.00; String(x);`)).toBe(max);
  expect(evaluated('const x: int64 = -(9223372036854775808.0); String(x);')).toBe('-9223372036854775808');
  expect(evaluated('const n = 9223372036854775808.0; const x: int64 = -n; String(x);')).toBe('-9223372036854775808');
  expectStaticTypeError(`type Id = uint64 where this <= ${rounded}; const x: Id = ${digits};`);
  expectStaticTypeError('type Small = uint8 where this > 0; const x: Small = 300.0;');
});

test('a Number overflow or underflow does not decide mathematical representability', () => {
  for (const type of ['bigint', 'uint.<2048>']) {
    expect(evaluated(`const x: ${type} = 1e400; String(x);`)).toBe(String(10n ** 400n));
    expect(evaluated(`const x: ${type} = 0e-999999999; String(x);`)).toBe('0');
  }
  expect(evaluated('String(uint8(1e999999999));')).toBe('0');
  expect(evaluated('String(uint8(1e-999999999));')).toBe('0');
});

test.each([
  [digits, '1'], ['-9007199254740993.9', '255'], ['255.9999999999999999', '255'], ['1e-900', '0'],
])('both conversions truncate and wrap the digits of %s', (source, expected) => {
  expect(evaluated(`String(uint8(${source})) + "," + String((${source}) := uint8);`)).toBe(`${expected},${expected}`);
});

test('inlining a constant and specializing a generic conversion keep each destination independent', () => {
  expect(evaluated(`
    const n = ${digits};
    const a: uint64 = n;
    const b: number = n;
    [String(n), String(a), String(b), String(uint8(n))].join(",");
  `)).toBe(`${rounded},${wide},${rounded},1`);
  for (const expression of ['T(n)', 'n := T']) {
    expect(evaluated(`
      function f<T: type>() { const n = ${digits}; return ${expression}; }
      [f.<uint8>(), f.<number>(), f.<uint64>(), f.<bigint>(), f.<uint8>()].map(String).join(",");
    `)).toBe(`1,${rounded},${wide},${wide},1`);
  }
});

test('the selected value supplies its digits once and a stored Number supplies its own value', () => {
  for (const expression of ['uint8((n++, b ? k : 3))', '(n++, b ? k : 3) := uint8']) {
    expect(evaluated(`
      let n = 0;
      const k = 9007199254740993.9;
      function f(b) { return String(${expression}); }
      f(true) + "," + f(false) + "," + n;
    `)).toBe('1,3,2');
  }
  expect(evaluated('let n = 0; String(uint8(256.0 || (++n, 1))) + "," + n;')).toBe('0,0');
  expect(evaluated(`function f(b) { return String(uint64(b ? ${digits} : Number(${digits}))); } f(true) + "," + f(false);`))
    .toBe(`${wide},${rounded}`);
});

test('comparison, narrowing and switch distinguish adjacent integers', () => {
  expect(evaluated(`
    const x: uint64 = ${wide};
    [x === ${digits}, ${digits} <= x, x === ${rounded}.0, Object.is(x, ${digits})].map(String).join(",");
  `)).toBe('true,true,false,true');
  expect(evaluated(`
    function f(x: uint64) {
      switch (x) { case ${rounded}: return "bad"; case ${digits}: return "good"; }
      return "miss";
    }
    f(${wide});
  `)).toBe('good');
  expect(evaluated(`function f(x: uint64) { if (x === ${max}.00) return "yes"; return "no"; } f(${max});`)).toBe('yes');
  expectStaticTypeError('function f(x: uint8) { if (x === 1e-900) return 1; return 0; }');
  expectStaticTypeError('function f(x: uint8) { switch (x) { case 1e-900: return 1; } }');
});

test('runtime-only integer peers distinguish failed admission from an ordinary number', () => {
  expect(evaluated(`function f(x) { return String(x === ${digits}); } f(uint64(${wide}));`)).toBe('true');
  expect(evaluated('function f(x) { const n = 1e-900; return String(x === n); } f(uint8(0));')).toBe('false');
  expect(evaluated('const x: uint8 = 0; String(x == 1e-900) + String(x === 1e-900) + String(Object.is(x, 1e-900));')).toBe('falsefalsefalse');
  expectThrownKind('function f(x) { return x < 1e-900; } f(uint8(0));', 'RangeError');
  expectThrownKind('function f(x) { return x * 1e-900; } f(uint8(1));', 'RangeError');
});

test('a selected conversion cannot skip a dead reference or read an unselected one', () => {
  const setup = `
    function first<T: type>(a: [].<T>): ref T { return ref a[0]; }
    let a: [].<uint64> = [1];
    let ref r = first.<uint64>(a);
    a.pop();
  `;
  expectThrownKind(`${setup} String(uint64((r, ${digits})));`, 'TypeError');
  expectThrownKind(`${setup} String((r, ${digits}) := uint64);`, 'TypeError');
  expect(evaluated(`${setup} function f(b) { return uint64(b ? ${digits} : r); } String(f(true));`)).toBe(wide);
});

test('the Number path, union precedence and arithmetic grammar remain distinct', () => {
  const ordinary = `String(${digits}) + "," + String(1e-900);`;
  expect(evaluatedFlagOff(ordinary)).toBe(`${rounded},0`);
  expect(evaluated(ordinary)).toBe(`${rounded},0`);
  expect(evaluated(`const x: number = ${digits}; String(uint64(x));`)).toBe(rounded);
  expect(evaluated(`const x: uint64 | number = ${digits}; String(x);`)).toBe(rounded);
  expect(evaluated('const x: uint8 | float64 = 255.00000000000001; String(Reflect.typeOf(x));')).toBe('float64');
  expect(evaluated('const x: uint8 = 7 / 2; const y: uint8 = 7.5 * 2; String(x) + "," + String(y);')).toBe('3,15');
  expectStaticTypeError('const x: uint8 = 7.0 / 2;');
});

test('integer union members distinguish a zero significand from underflow', () => {
  expect(evaluated('const x: uint8 | null = 0e-999999999; String(x);')).toBe('0');
  expectStaticTypeError('const x: uint8 | null = 1e-999999999;');
});

test('an integer exponent uses the whole count independently of the result width', () => {
  expect(evaluated('const x: uint8 = 3; String(x ** 300.0);')).toBe('113');
  expect(evaluated(`function f(x) { return String(x ** ${digits}); } f(uint8(3));`)).toBe('3');
  expect(evaluated(`const n = ${digits}; function f(x) { x **= n; return String(x); } f(uint8(3));`)).toBe('3');
  expect(evaluated('function f(x) { return String(x ** 1e400); } f(uint8(3));')).toBe('1');
});

test('known integer operands are checked before evaluation', () => {
  for (const [expression, code] of [
    ['x ** -1.0', 'RT_ZERO_DIVISOR'], ['x / 0.0', 'RT_ZERO_DIVISOR'],
    ['x << 8.0', 'RT_SHIFT_DISTANCE'], ['x << 1e-900', 'RT_SHIFT_DISTANCE'], ['x ** 1e-900', 'RT_NUMERIC_RANGE'],
  ]) {
    expect(observeScript(`function f(x: uint8) { return ${expression}; }`)).toMatchObject({
      bodyEntered: false, diagnostic: { code, phase: 'static' },
    });
  }
});

test('runtime checks reject a fractional count or bitwise operand rounded to zero', () => {
  for (const op of ['**', '<<', '>>', '>>>', '|', '&', '^']) {
    expectThrownKind(`function f(x) { return x ${op} 1e-900; } f(uint8(3));`, 'RangeError');
    expectThrownKind(`function f(x) { x ${op}= 1e-900; } f(uint8(3));`, 'RangeError');
  }
  expect(evaluated('function f(x) { x <<= 8.0; return String(x); } f(uint8(3));')).toBe('0');
});

test('suffixed BigInt operands retain their static zero, sign and distance checks', () => {
  for (const type of ['uint8', 'bigint']) {
    for (const expression of ['x / 0n', 'x % -0n', 'x ** -1n']) {
      expect(observeScript(`function f(x: ${type}) { return ${expression}; }`)).toMatchObject({
        bodyEntered: false, diagnostic: { code: 'RT_ZERO_DIVISOR', phase: 'static' },
      });
    }
  }
  expectStaticTypeError('function f(x: uint8) { return x << 8n; }');
  expect(evaluated('function f(x: bigint) { return String(x << -1n); } f(6n);')).toBe('3');
});

test('a huge integral count needs only its sign, magnitude bound and low bits', () => {
  expect(evaluated('String(uint8(3) ** 1e999999999);')).toBe('1');
  expect(evaluated('function f(x) { const n = 1e999999999; x **= n; return String(x); } f(uint8(2));')).toBe('0');
  expect(evaluated('function f(x) { return String(x >> 1e999999999); } f(int8(-3));')).toBe('-1');
  expectStaticTypeError('function f(x: uint8) { return x ** -1e999999999; }');
  expectStaticTypeError('function f(x: uint8) { return x << 1e999999999; }');
  expectThrownKind('function f(x) { return x ** -1e999999999; } f(uint8(2));', 'RangeError');
});

test('an integer union also treats the exponent as a count', () => {
  expect(evaluated('function f(x: uint8 | int8) { return String(x ** 300.0); } f(uint8(3));')).toBe('113');
});

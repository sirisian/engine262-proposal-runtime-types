import { expect, test } from 'vitest';
import { evaluated, expectThrown, expectThrownKind } from './harness.mts';

// #sec-coercejsonvalue. Compare text to avoid rounding the expected result.
const parse = (type: string, token: string) => `JSON.parse.<${type}>(${JSON.stringify(token)})`;

test.each([
  ['uint64', '9007199254740992', '9007199254740992'],
  ['uint64', '9007199254740993', '9007199254740993'],
  ['int64', ' -9007199254740993 ', '-9007199254740993'],
  ['uint64', '18446744073709551615', '18446744073709551615'],
  ['int64', '-9223372036854775808', '-9223372036854775808'],
  ['int64', '9223372036854775807', '9223372036854775807'],
  ['int.<1>', '-1', '-1'],
  ['uint.<54>', '18014398509481983', '18014398509481983'],
  ['uint.<128>', '340282366920938463463374607431768211455', '340282366920938463463374607431768211455'],
  ['uint64', '1.8446744073709551615E+19', '18446744073709551615'],
  ['int64', '-9007199254740993000.00e-3', '-9007199254740993'],
  ['uint8', '2.5500e2', '255'],
  ['uint64', '-0.00e-9999', '0'],
  ['uint.<2048>', '1e500', `1${'0'.repeat(500)}`],
])('%s reads the mathematical integer in %s', (type, token, expected) => {
  expect(evaluated(`String(${parse(type, token)});`)).toBe(expected);
});

test.each([
  ['uint64', '18446744073709551616'],
  ['uint64', '-1'],
  ['int64', '-9223372036854775809'],
  ['int64', '9223372036854775808'],
  ['int.<1>', '1'],
  ['uint.<54>', '18014398509481984'],
  ['uint8', '255.00000000000001'],
  ['int8', '-1.00000000000000001'],
  ['uint64', '9007199254740992.5'],
  ['uint8', '1e-9999'],
  ['uint64', '-1e-9999'],
  ['uint.<65536>', '1e19729'],
])('%s rejects %s even if its Number projection would fit', (type, token) => {
  expectThrownKind(`${parse(type, token)};`, 'TypeError');
});

test('the exponent may exceed Number range or cancel a long coefficient', () => {
  expectThrownKind('JSON.parse.<uint8>("1e" + "9".repeat(2000));', 'TypeError');
  expectThrownKind('JSON.parse.<int64>("-1e-" + "9".repeat(2000));', 'TypeError');
  expect(evaluated('String(JSON.parse.<uint8>("-0e" + "9".repeat(2000)));')).toBe('0');
  expect(evaluated('String(JSON.parse.<uint8>("0." + "0".repeat(1000) + "42e1002"));')).toBe('42');
  expect(evaluated('String(JSON.parse.<uint.<65536>>("1e19728").toString().length);')).toBe('19729');
});

test('a wide result carries the target type and supports exact arithmetic', () => {
  expect(evaluated(`function read<T: type>(s: string): T { return JSON.parse.<T>(s); }
    const n = read.<uint64>("9007199254740993"); String(n is uint64) + "/" + String(n + 1);`))
    .toBe('true/9007199254740994');
});

test('equal rounded Numbers keep distinct source positions through arrays, tuples and records', () => {
  expect(evaluated(`const a = JSON.parse.<[2].<uint64>>('[9007199254740992,9007199254740993]');
    a.join("/");`)).toBe('9007199254740992/9007199254740993');
  expect(evaluated(`const a = JSON.parse.<[uint64, uint64 = 7]>('[9007199254740993]');
    a.join("/");`)).toBe('9007199254740993/7');
  expect(evaluated(`const a = JSON.parse.<[...[].<uint64>, string]>('[9007199254740993,"end"]');
    a.join("/");`)).toBe('9007199254740993/end');
  expect(evaluated(`const a = JSON.parse.<[...[].<uint8>, ...[].<uint64>]>('[7,9007199254740993]');
    a.join("/");`)).toBe('7/9007199254740993');
  expect(evaluated(`const a = JSON.parse.<{"a.b": uint64, a: {b: uint64}}>('{"a.b":9007199254740992,"a":{"b":9007199254740993}}');
    String(a["a.b"]) + "/" + String(a.a.b);`)).toBe('9007199254740992/9007199254740993');
  expectThrown(`JSON.parse.<{x: [].<{n: uint8}>}>('{"x":[{"n":1e-9999}]}');`, 'at .x[0].n: expected uint8, got 1e-9999');
});

test('the last decoded key wins even when enumeration reorders the keys', () => {
  const schema = '{[k: string]: uint64}';
  const doc = '{"2":9007199254740992,"1":9007199254740993,"x":1e-9999,"\\u0078":9007199254740993}';
  expect(evaluated(`const a = ${parse(schema, doc)}; String(a[1]) + "/" + String(a[2]) + "/" + String(a.x);`))
    .toBe('9007199254740993/9007199254740992/9007199254740993');
  expectThrown(`${parse('{x: uint64}', '{"\\u0078":42,"x":1.00000000000000001}')};`, 'at .x: expected uint64, got 1.00000000000000001');
});

test('wrappers, refinements and union retries preserve the current token', () => {
  for (const type of ['uint8 | uint64', 'ref uint64', 'shared uint64']) {
    expect(evaluated(`String(${parse(type, '18446744073709551615')});`)).toBe('18446744073709551615');
  }
  expect(evaluated('type U = uint64 where this > 1; String(JSON.parse.<U>("9007199254740993"));')).toBe('9007199254740993');
  expectThrown('JSON.parse.<uint8 | uint64>("1.00000000000000001");', 'got 1.00000000000000001');
  expect(evaluated('String(JSON.parse.<uint8 | number>("1.00000000000000001"));')).toBe('1');
  expect(evaluated(`interface I { x: uint64; y?: uint64 = 7 }
    const a = JSON.parse.<I>('{"x":9007199254740993}'); String(a.x) + "/" + String(a.y);`)).toBe('9007199254740993/7');
});

test('an integer-backed enum compares complete payloads and returns the matching enumerator', () => {
  const decl = 'enum E: uint64 { A = 9007199254740992, B = 9007199254740993 }';
  expect(evaluated(`${decl} const n = JSON.parse.<E>("9007199254740993"); String(n is E) + "/" + String(n === E.B) + "/" + String(n === E.A);`))
    .toBe('true/true/false');
  expectThrownKind(`${decl} JSON.parse.<E>("9007199254740992.5");`, 'TypeError');
  expectThrownKind('enum E: uint8 { A = 1 } JSON.parse.<E>("1.00000000000000001");', 'TypeError');
});

test('ordinary parse, any, and revivers keep ordinary Numbers and source snapshots', () => {
  expect(evaluated('String(JSON.parse("9007199254740993"));')).toBe('9007199254740992');
  expect(evaluated('String(JSON.parse.<any>("[9007199254740993]")[0]);')).toBe('9007199254740992');
  const doc = '{"n":1,"\\u006e":-9007199254740993.0e-2,"b":[1e99]}';
  expect(evaluated(`const seen = []; JSON.parse(${JSON.stringify(doc)}, (k, v, c) => {
    if (c.source) seen.push(c.source); return v;
  }); seen.join("/");`)).toBe('-9007199254740993.0e-2/1e99');
  expect(evaluated(`let seen; JSON.parse('{"a":1,"b":2}', function(k, v, c) {
    if (k === "a") this.b = 10;
    if (k === "b") seen = String(c.source);
    return v;
  }); seen;`)).toBe('undefined');
});

test('tuple defaults, rests and required suffixes bind at the receiving position', () => {
  expect(evaluated(`const a = JSON.parse.<[...[1].<uint64>,uint64 = 7]>('[9007199254740993]'); a.join("/");`))
    .toBe('9007199254740993/7');
  expect(evaluated(`const a = JSON.parse.<[uint64,...[].<uint64>,string]>('[7,9007199254740993,"end"]'); a.join("/");`))
    .toBe('7/9007199254740993/end');
  expectThrownKind(`JSON.parse.<[...[].<uint8>,...[].<uint64>]>('[1e-9999]');`, 'TypeError');
  expectThrownKind(`JSON.parse.<[...[2].<uint64>,string]>('[7,"end"]');`, 'TypeError');
});

test('numeric unions prefer the narrowest exact integer at either spelling', () => {
  for (const t of ['uint8 | uint64', 'uint64 | uint8', 'int8 | uint8']) {
    expect(evaluated(`String(Reflect.typeOf(${parse(t, '42')}) === uint8);`)).toBe('true');
  }
  for (const t of ['float64 | uint64', 'uint64 | float64', 'int64 | uint64']) {
    expect(evaluated(`const n = ${parse(t, '9007199254740993')};
      String(Reflect.typeOf(n) === uint64) + "/" + String(n);`)).toBe('true/9007199254740993');
  }
  expect(evaluated('String(JSON.parse.<uint.<128> | float32>("18446744073709551615"));')).toBe('18446744073709551615');
  expect(evaluated('String(Reflect.typeOf(JSON.parse.<uint8 | float64>("1.00000000000000001")) === float64);')).toBe('true');
  expect(evaluated('String(JSON.parse.<uint64 | number>("9007199254740993"));')).toBe('9007199254740992');
});

test('every integer a double holds exactly still converts', () => {
  expect(evaluated("String(JSON.parse.<uint64>('9007199254740991'));")).toBe('9007199254740991');
  expect(evaluated("String(JSON.parse.<uint64>('42'));")).toBe('42');
  expect(evaluated("String(JSON.parse.<uint32>('4294967295'));")).toBe('4294967295');
  expect(evaluated("String(JSON.parse.<uint8>('42'));")).toBe('42');
  expect(evaluated('String(JSON.parse.<{ a: uint32 }>(\'{"a":7}\').a);')).toBe('7');
});

test('a FLOAT target is untouched, having an answer for a large value', () => {
  // The exactness question does not arise where the target rounds by design.
  expect(evaluated("String(JSON.parse.<float64>('1e300'));")).toBe('1e+300');
  expect(evaluated("String(JSON.parse.<float64>('0.1'));")).toBe('0.1');
  expect(evaluated("String(JSON.parse.<float64>('9007199254740993'));")).toBe('9007199254740992');
});

test('the untyped `number` target is untouched', () => {
  // `number` IS the Number type, so no conversion happens and nothing is lost
  // that parsing had not already lost.
  expect(evaluated("String(JSON.parse.<number>('9007199254740993'));")).toBe('9007199254740992');
});

test('the integer range check still reports what it always did', () => {
  expectThrownKind("JSON.parse.<uint8>('300');", 'TypeError');
  expectThrownKind("JSON.parse.<uint8>('1.5');", 'TypeError');
  expectThrownKind('JSON.parse.<uint8>(\'"5"\');', 'TypeError');
});

test.each([
  ['uint64', '9007199254740993'],
  ['uint64', '18446744073709551615'],
  ['int64', '-9223372036854775808'],
  ['uint.<128>', '340282366920938463463374607431768211455'],
])('stringify retains every digit of %s %s inside objects and arrays', (type, token) => {
  expect(evaluated(`const n = ${parse(type, token)}; JSON.stringify({ n, items: [n] });`))
    .toBe(`{"n":${token},"items":[${token}]}`);
});

test('stringify serializes the result of the hooks and leaves ordinary BigInt alone', () => {
  expect(evaluated(`JSON.stringify({ toJSON() { return ${parse('uint64', '9007199254740993')}; } });`)).toBe('9007199254740993');
  expect(evaluated(`JSON.stringify(${parse('uint64', '9007199254740993')}, (k, v) => 'override');`)).toBe('"override"');
  expectThrownKind('JSON.stringify(10n);', 'TypeError');
});

test('decimal JSON tokens retain fractional digits and are valid for zero and non-finite values', () => {
  expect(evaluated(`
    JSON.stringify([decimal128.parse("12345678901234567890123456789.12340"),
      decimal64.parse("-0.0100"), decimal32.parse("0e2"), NaN := decimal64]);
  `)).toBe('[12345678901234567890123456789.12340,-0.0100,0,null]');
});

test.each(['rational64(3, 4)', 'complex128(2, 3)', 'float32x4(1, 2, 3, 4)'])('stringify needs an encoding for %s', (value) => {
  expectThrownKind(`JSON.stringify(${value});`, 'TypeError');
  expect(evaluated(`JSON.stringify(${value}, () => 'custom');`)).toBe('"custom"');
});

test('the replacer sees the original numeric value and chooses the final encoding', () => {
  expect(evaluated(`
    const wide=JSON.parse.<uint64>("18446744073709551615");
    const amount=decimal128.parse("12345678901234567890.1200");
    const value={wide,amount,ratio:rational64(1,3)};
    JSON.stringify(value,(k,v)=>k==="ratio"?"1/3":v);
  `)).toBe('{"wide":18446744073709551615,"amount":12345678901234567890.1200,"ratio":"1/3"}');
});

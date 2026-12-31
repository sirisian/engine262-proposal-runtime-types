import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

/** #sec-intrinsic-array-contracts: the array that `map` returns is new, and takes its element type and its length where it is bound. */
const typeOfResult = (declaration: string, rest = ''): string => `function f(a: [3].<uint8>): any { ${declaration} ${rest} } `;

test('the callback writes values of the type that is wanted', () => {
  expect(evaluated(`${typeOfResult('const b: [].<uint16> = a.map((v) => 300);', 'return String(b) + Reflect.typeOf(b).toString();')} f([1, 2, 3]);`)).toBe('300,300,300[].<uint.<16>>');
  expect(evaluated(`${typeOfResult('const b: [].<decimal128> = a.map((v) => 0.1);', 'return String(b[0] === 0.1);')} f([1, 2, 3]);`)).toBe('true');
  expect(evaluated(`${typeOfResult('const b: [].<uint16> = a.flatMap((v) => [300, 1]);', 'return String(b);')} f([1, 2, 3]);`)).toBe('300,1,300,1,300,1');
  expectStaticTypeError(typeOfResult('const b: [].<uint8> = a.map((v) => 300);'));
  expectStaticTypeError(typeOfResult('const b: [].<uint8> = a.map((v) => "s");'));
  expectStaticTypeError(typeOfResult('const b: [].<uint8> = a.flatMap((v) => [300]);'));
});

test('without a type around it the result has the type of what the callback returns', () => {
  expect(evaluated(`${typeOfResult("const b = a.map((v) => 's');", 'b.push("other"); return Reflect.typeOf(b).toString();')} f([1, 2, 3]);`)).toBe('[].<string>');
  expectStaticTypeError(typeOfResult('const b = a.map((v) => v); b.push(300);'));
  expectStaticTypeError(typeOfResult('const b = a.map((v) => v); const s: string = b[0];'));
  expectStaticTypeError(typeOfResult("const b = a.map((v) => 's'); const n: uint8 = b[0];"));
});

test('it has as many elements as the array', () => {
  for (const use of ['const b: [3].<uint8> = a.map((v) => v);', 'const o: { b: [3].<uint8> } = { b: a.map((v) => v) }; const b = o.b;']) {
    expect(evaluated(`${typeOfResult(use, 'return String(b);')} f([1, 2, 3]);`)).toBe('1,2,3');
  }
  expect(evaluated('function g(b: [3].<uint8>): any { return String(b); } function f(a: [3].<uint8>): any { return g(a.map((v) => v)); } f([1, 2, 3]);')).toBe('1,2,3');
  expect(evaluated('function f(a: [3].<uint8>): [3].<uint8> { return a.map((v) => v); } String(f([1, 2, 3]));')).toBe('1,2,3');
  expectStaticTypeError(typeOfResult('const b: [2].<uint8> = a.map((v) => v);'));
  // How many there are of another array is known when it runs.
  expect(evaluated('function f(a: [].<uint8>): [3].<uint8> { return a.map((v) => v); } String(f([1, 2, 3]));')).toBe('1,2,3');
  expectThrownKind('function f(a: [].<uint8>): [3].<uint8> { return a.map((v) => v); } f([1, 2]);', 'TypeError');
});

test('the place it is bound to checks every later store', () => {
  for (const program of [
    'function f(a: [].<uint8>): any { const b: [].<uint16> = a.map((v) => 1); return b; } const c: any = f([1]); c.push("s");',
    'function f(a: [].<uint8>): [].<uint8> { return a.map((v) => v); } const c: any = f([1]); c.push("s");',
    'function f(a: [].<uint8>, o: { b: [].<uint8> }): any { o.b = a.map((v) => v); return o.b; } const c: any = f([1], { b: [] }); c.push("s");',
    'function f(a: [3].<uint8>): [3].<uint8> { return a.map((v) => v); } const c: any = f([1, 2, 3]); c.push(1);',
  ]) expectThrownKind(program, 'TypeError');
});

test('a callback is typed by such a signature, and converts nothing', () => {
  const list = "class S { list = ['k']; } const s: S = new S(); const h: any = s; ";
  // The list has no declared type, so a value of another type can get into it.
  expect(evaluated(`${list}h.list[0] = 2; const r: any = s.list.map((x) => x)[0]; typeof r;`)).toBe('number');
  expect(evaluated(`${list}h.list[0] = 2; let t = ''; s.list.forEach((x) => { t = typeof x; }); t;`)).toBe('number');
  expect(evaluated(`${list}h.list[0] = {}; let t = ''; s.list.filter((x) => { t = typeof x; return true; }); t;`)).toBe('object');
  expect(evaluated("function f(xs: [].<uint8>): any { return xs.map((x) => typeof x)[0]; } Array.prototype.map = function (cb) { return [cb('x')]; }; f([1]);")).toBe('string');
  // One that declares its types is checked and converted as any other function is.
  expectThrownKind(`${list}h.list[0] = {}; s.list.forEach((x: string) => { });`, 'TypeError');
  expect(evaluated(`${list}h.list[0] = 2; let t = ''; s.list.forEach((x: string) => { t = typeof x; }); t;`)).toBe('string');
});

import { expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, expectStaticTypeError, expectThrownKind, observeScript } from '../harness.mts';

/**
 * #index-type: every count that a container reports or accepts, and every index, is
 * a Number, for a typed array as for any other.
 */
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
const containers: [name: string, setup: string][] = [
  ['a growable array', 'const xs: [].<uint8> = [4, 5, 6];'],
  ['a fixed array', 'const xs: [3].<uint8> = [4, 5, 6];'],
  ['an array without an element type', 'const t: uint8 = 1; const xs = [4, 5, 6];'],
  ['a window', 'const all: [].<uint8> = [4, 5, 6]; const xs = all.window(0, 3);'],
  ['an array of unknown type', 'const t: [].<uint8> = [4, 5, 6]; const xs: any = t;'],
];

test.each(containers)('every idiom over the length of %s gives what it gives in JavaScript', (_, setup) => {
  const answers: [use: string, answer: string][] = [
    ['String(Reflect.typeOf(xs.length))', 'number'],
    ['String(xs.length / 2)', '1.5'],
    ['String((xs.length - 1) >> 1)', '1'],
    ['String(xs.length - 4)', '-1'],
    ['String(Math.sqrt(xs.length + 1))', '2'],
    ['String(Math.floor(xs.length / 2))', '1'],
    ['String(xs.length === 3)', 'true'],
    ['String(xs.length * 1.5)', '4.5'],
    ["(() => { let out = ''; for (let i = 0; i < xs.length; i++) out += xs[i]; return out; })()", '456'],
    ["(() => { let out = ''; for (let i = xs.length - 1; i >= 0; i--) out += xs[i]; return out; })()", '654'],
    ["(() => { let out = ''; for (let i = xs.length; i--;) out += xs[i]; return out; })()", '654'],
    ['String(xs[xs.length - 1])', '6'],
    ['String(xs[(xs.length - 1) / 2])', '5'],
    ['`${xs.length}`', '3'],
    ['JSON.stringify({ n: xs.length })', '{"n":3}'],
  ];
  for (const [use, answer] of answers) expect(evaluated(`${setup} ${use};`), use).toBe(answer);
});

test('the counts of different containers can be compared and combined', () => {
  const setup = "const xs: [].<uint8> = [1, 2]; const m: Map.<string, uint8> = new Map([['a', 1]]); const s: Set.<uint8> = new Set([1, 2, 3]); const text: string = 'ab'; const plain = [1]; const bytes = new Uint8Array(2);";
  expect(evaluated(`${setup} [m.size < xs.length, s.size > xs.length, text.length === xs.length, plain.length < xs.length, bytes.length === xs.length, xs.length + m.size + s.size].join();`)).toBe('true,true,true,true,true,6');
  expect(evaluated(`${setup} [m.size, s.size, xs.capacity, xs.window(0, 1).length].map((n) => String(Reflect.typeOf(n))).join();`)).toBe('number,number,number,number');
  accepted('function f(xs: [].<uint8>, m: Map.<string, uint8>): number { return Math.max(xs.length, m.size); }');
});

test('a plain helper works on a typed array', () => {
  const helpers = 'function chunk(xs, n) { const out = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; } '
    + 'function middle(xs) { return xs[Math.floor((xs.length - 1) / 2)]; } '
    + 'function find(xs, x) { let low = 0, high = xs.length - 1; while (low <= high) { const at = (low + high) >> 1; if (Number(xs[at]) === x) return at; if (Number(xs[at]) < x) low = at + 1; else high = at - 1; } return -1; } ';
  const use = "[chunk(xs, 2).length, middle(xs), find(xs, 6), find(xs, 1)].join();";
  expect(evaluated(`${helpers} const xs: [].<uint8> = [2, 4, 6]; ${use}`)).toBe('2,4,2,-1');
  expect(evaluatedFlagOff(`${helpers} const xs = [2, 4, 6]; ${use}`)).toBe('2,4,2,-1');
});

test('a counter beside a count is a Number', () => {
  expectStaticTypeError("function f(xs: [].<uint8>): any { for (let i = 0; i < xs.length; i++) { const s: string = i; } }");
  expectStaticTypeError("function f(xs: [].<uint8>): any { for (let i = 0; i < xs.length; i++) { const n: uint32 = i; } }");
  accepted('function f(xs: [].<uint8>): any { for (let i = 0; i < xs.length; i++) { const n: number = i; const m: uint32 = uint32(i); } }');
  // A counter that is written as a sized integer is one, and a count is converted to it.
  accepted('function f(xs: [].<uint8>): any { for (let i: uint32 = 0; i < uint32(xs.length); i++) xs[i]; }');
  expectStaticTypeError('function f(xs: [].<uint8>): any { for (let i: uint32 = 0; i < xs.length; i++) xs[i]; }');
});

test('a count is a whole number that is not negative', () => {
  for (const wrong of ['-1', '1.5', 'NaN', 'Infinity', '2 ** 53']) {
    for (const operation of ['xs.length = n', 'xs.reserve(n)', '[].<uint8>.withCapacity(n)']) {
      expectThrownKind(`const xs: [].<uint8> = [1]; const n: any = ${wrong}; ${operation};`, 'RangeError');
    }
  }
  for (const wrong of ["'1'", 'true', 'uint32(1)', 'null']) {
    for (const operation of ['xs.length = n', 'xs.reserve(n)', '[].<uint8>.withCapacity(n)']) {
      expectThrownKind(`const xs: [].<uint8> = [1]; const n: any = ${wrong}; ${operation};`, 'TypeError');
    }
  }
  for (const wrong of ['-1', '1.5']) expectStaticTypeError(`function f(xs: [].<uint8>): any { xs.length = ${wrong}; }`);
  for (const use of ['xs.length = n;', 'xs.reserve(n);', 'xs.window(n);']) expectStaticTypeError(`function f(xs: [].<uint8>, n: uint32): any { ${use} }`);
  accepted('function f(xs: [].<uint8>, n: uint32): any { xs.length = number(n); xs.reserve(number(n)); } f([1], 2);');
});

test('an index that is no position throws', () => {
  for (const setup of ['const xs: [].<uint8> = [1, 2];', 'const xs: [2].<uint8> = [1, 2];', 'const all: [].<uint8> = [1, 2]; const xs = all.window(0, 2);']) {
    for (const index of ['-1', '0.5', 'NaN', '2', "'-1'", "'0.5'"]) {
      expectThrownKind(`${setup} const i: any = ${index}; xs[i];`, 'RangeError');
      if (index !== '2') expectThrownKind(`${setup} const i: any = ${index}; xs[i] = 1;`, 'RangeError');
    }
    for (const index of ['undefined', 'null']) {
      expectThrownKind(`${setup} const i: any = ${index}; xs[i];`, 'TypeError');
      expectThrownKind(`${setup} const i: any = ${index}; xs[i] = 1;`, 'TypeError');
    }
  }
  for (const index of ['-1', '0.5']) {
    expectStaticTypeError(`function f(xs: [].<uint8>): any { return xs[${index}]; }`);
    expectStaticTypeError(`function f(xs: [].<uint8>): any { xs[${index}] = 1; }`);
  }
  // An array without an element type answers as it does today, and a name is a name.
  expect(evaluated('const t: uint8 = 1; const xs = [1, 2]; String([xs[-1], xs[0.5], xs[NaN], xs[undefined]]);')).toBe(',,,');
  expect(evaluated("const xs: [].<uint8> = [1]; const key: any = 'label'; xs[key] = 5; String(xs[key]);")).toBe('5');
});

test('a sized integer is an index as well', () => {
  expect(evaluated('function f(xs: [].<uint8>, i: uint32, j: int8): any { return xs[i] + xs[j]; } String(f([1, 2], 1, 0));')).toBe('3');
  expect(evaluated('function f(xs: [].<uint8>): any { let n: uint8 = 0; for (const x of xs) n += x; for (let i: uint8 = 0; i < 2; i++) n += xs[i]; return n; } String(f([1, 2]));')).toBe('6');
});

test('a value parameter of an extent is found as a Number, and at its own type', () => {
  expect(evaluated('function f<N: number>(xs: [N].<uint8>): any { let n = 0; for (let i = 0; i < N; i++) n++; return n === N && xs.length === N; } const xs: [4].<uint8> = [1, 2, 3, 4]; String(f(xs)) + f.<4>(xs);')).toBe('truetrue');
  expect(evaluated('function f<N: uint32>(xs: [N].<uint8>): any { return String(Reflect.typeOf(N)); } const xs: [4].<uint8> = [1, 2, 3, 4]; f(xs);')).toBe('uint.<32>');
  expectStaticTypeError('function f<N: uint32>(xs: [N].<uint8>): any { return xs.length === N; }');
});

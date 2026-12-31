import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, ok } from '../harness.mts';

test.each([
  'type T = { x: uint8 = 1 };',
  'interface T { x: uint8 = 1 }',
  'type T = [uint8 = eval("1")];',
  'interface T { x?: uint8 = eval("1") }',
  'type F = (x: uint8 = "s") => void;',
  'type F = { (x: uint8 = "s"): void };',
  'type T = [uint8 = "s"]; let t: T;',
  'type T = [uint8 = "s"]; const t: T = [];',
  'type T = [uint8 = 300]; const t: T = [];',
  'type T = { x?: uint8 = "s" }; const t: T = {};',
  'interface T { x?: uint8 = "s" } const t: T = {};',
])('known invalid defaults reject at their required boundary: %s', (source) => {
  expectStaticTypeError(source);
  expectStaticTypeError(`function unused() { ${source} }`);
});

test('a closed composite default is checked when its type is formed', () => {
  expectStaticTypeError('type T = [uint8 = "s"];');
  expectStaticTypeError('type T = { x?: uint8 = "s" };');
  expectStaticTypeError('type T = [uint8 = "s"]; const t: T = [1];');
  expectStaticTypeError('type T = { x?: uint8 = "s" }; const t: T = { x: 1 };');
  expect(evaluated('type T = [uint8 = 1 + 2]; const t: T = []; String(t[0]);')).toBe('3');
  expect(evaluated('type T = { x?: uint8 = 1 }; const t: T = {}; String(t.x);')).toBe('1');
});

test('ordinary calls supply defaults from the declared function type', () => {
  expect(evaluated('type F = (x: uint8 = 1) => uint8; const f: F = (x: uint8): uint8 => x; String(f());')).toBe('1');
  expect(evaluated('const f: (x: uint8 = 1) => uint8 = (x: uint8): uint8 => x; String(f());')).toBe('1');
  expect(evaluated('type F = (x: uint8 = 1) => uint8; const f: F = (x: uint8): uint8 => x; String(f(2));')).toBe('2');
  expect(evaluated('type F = (x: uint8 = uint8(300)) => uint8; const f: F = (x: uint8): uint8 => x; String(f());')).toBe('44');
});

test.each([
  ['a function type', (written: string) => `type F = (x: ${written}) => void;`],
  ['a call signature', (written: string) => `type F = { (x: ${written}): void };`],
  ['a construct signature', (written: string) => `interface F { new (x: ${written}): object; }`],
  ['a method signature of an interface', (written: string) => `interface I { m(x: ${written}): void; }`],
  ['a method signature of an object type', (written: string) => `type O = { m(x: ${written}): void };`],
  ['an abstract method', (written: string) => `abstract class A { abstract m(x: ${written}): void; }`],
  ['a function', (written: string) => `function f(x: ${written}) {}`],
  ['a position of a tuple', (written: string) => `type T = [${written}];`],
])('a default has to be a value of the type that is written, in %s', (_, declare) => {
  for (const written of ['uint8 = 300', 'uint8 = -1', 'uint8 = 1.5', 'int8 = 200', 'uint8 = 200 + 100', "uint8 = 'x'", 'boolean = 1', "number = '5'"]) {
    expectStaticTypeError(declare(written));
  }
  for (const written of ['uint8 = 255', 'uint8 = 300 - 100', 'uint8 = uint8(300)', 'float32 = 0.1', 'uint64 = 9007199254740993', 'uint8 | null = null', 'any = 300']) {
    expect(ok(declare(written))).toBe(true);
  }
});

test('object destructuring retains typed members and fallback contributions', () => {
  expectStaticTypeError('let o: {x: string} = {x: "s"}; function unused() { const {x} = o; const n: uint8 = x; }');
  expectStaticTypeError('function f({x}: {x: string}): uint8 { return x; }');
  expectStaticTypeError('function f({x = "s"}: {x?: uint8}): uint8 { return x; }');
  expectStaticTypeError('let o: {x?: uint8} = {}; function unused() { const {x = "s"} = o; const n: uint8 = x; }');
  expect(evaluated('function f({x = "s"}: {x?: uint8}): uint8 | string { return x; } f({});')).toBe('s');
  expect(ok('const {x} = {x: "s"}; function unused() { const n: uint8 = x; }')).toBe(true);
  expectStaticTypeError('let a: [].<string> = ["s"]; function unused() { const [x] = a; const n: uint8 = x; }');
  expectStaticTypeError('let a: [].<string> = ["s"]; function unused() { const [...xs] = a; const n: uint8 = xs[0]; }');
  expectStaticTypeError('let a: [string] = ["s"]; function unused() { const [...xs] = a; const n: uint8 = xs[0]; }');
});

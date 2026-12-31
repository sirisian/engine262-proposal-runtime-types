import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript } from '../harness.mts';

const wide = '9007199254740993';
const rounded = '9007199254740992';
const max = '18446744073709551615';

test.each([
  wide, '(+9_007_199_254_740_993)', '-(-9007199254740993)', '0x20_0000_0000_0001',
  '0b1' + '0'.repeat(52) + '1', '9007199254740993.0', '90071992547409930e-1',
  '9.007199254740993e15', '9007199254740992 + 1', '9007199254740993n',
])('one value before rounding for both kinds of declared default, %s', (literal) => {
  expect(evaluated(`
    type Row = { id?: uint64 = ${literal} };
    type Pair = [uint64 = ${literal}];
    const r: Row = {};
    const p: Pair = [];
    String(r.id) + "," + String(p[0]);
  `)).toBe(`${wide},${wide}`);
});

test('a missing member uses the declaration, a supplied member uses its own input', () => {
  expect(evaluated(`
    type Entry = { id?: uint64 = ${max} };
    const a: Entry = {};
    const b: Entry = { id: 7 };
    const c = Composite.<Entry>({});
    const d = JSON.parse.<Entry>("{}");
    const e = JSON.parse.<Entry>('{"id":${wide}}');
    [a.id, b.id, c.id, d.id, e.id, Reflect.getReflection(Entry).properties[0].initial].map(String).join(",");
  `)).toBe(`${max},7,${max},${max},${wide},${max}`);
});

test('tuple expansion and typed parsing preserve the signed minimum and the unsigned maximum', () => {
  expect(evaluated(`
    type Tail = [int64 = -9223372036854775808, uint64 = ${max}];
    type Row = [string, ...Tail];
    const a: Row = ["a"];
    const b = JSON.parse.<Row>('["b"]');
    [a[1], a[2], b[1], b[2]].map(String).join(",");
  `)).toBe(`-9223372036854775808,${max},-9223372036854775808,${max}`);
});

test.each([
  'type R = [int64 = -9223372036854775809];',
  'type R = [uint64 = 18446744073709551616]; const a: R = [1];',
  'type R = { id?: uint64 = 9007199254740993.25 };',
  'interface R { id?: uint8 = 255.00000000000001 }',
  'type R = [uint8 = 1e-9999];',
  'type R = [uint8 | decimal64 = 255.00000000000001];',
  'const k = 9007199254740993; type R = [uint8 = k];',
  'type R = [uint8 = 1e999999999999999999999];',
  'type R = [uint8 = 1 << 8];',
  'type R = [uint8 = ~0 + 1];',
  'type R<T: type> = [T = 9007199254740993]; type A = R.<uint64>; type B = R.<uint8>;',
  'type R<T: type> = { id?: T = 9007199254740993 }; type B = R.<uint8>;',
  'type T = uint64 where this < 3; type R = [T = 9007199254740993];',
])('the closed obligation fails before entering the body, %s', (source) => {
  for (const statement of [source, `function unused() { ${source} }`]) {
    expect(observeScript(statement)).toMatchObject({
      bodyEntered: false, errorClass: 'StaticTypeError',
      diagnostic: { code: 'RT_DEFAULT_CONVERSION', phase: 'pre-evaluation' },
    });
  }
});

test('the magnitude and sign are checked before conversion at a refined type', () => {
  expect(evaluated(`
    type Id = uint64 where this > 0;
    type Entry = { id?: Id = ${max} };
    const r: Entry = {};
    String(r.id);
  `)).toBe(max);
});

test('the integer context supplies bit width, integer division and exact constant operands', () => {
  expect(evaluated(`
    const base = 9007199254740992;
    type R = [uint64 = base + 1, uint64 = 1 << 40, uint8 = ~0, int8 = ~0, int64 = -7 / 2, uint8 = 300 - 100];
    const r: R = [];
    r.map(String).join(",");
  `)).toBe(`${wide},1099511627776,255,-1,-3,200`);
});

test('Number-producing boundaries discard the digits, an inlinable constant retains them', () => {
  expect(evaluated(`
    const n: number = ${wide};
    const k = ${wide};
    type R = [uint64 = n, uint64 = k, uint64 = Number(${wide}), number = ${wide}, bigint = ${wide}];
    const r: R = [];
    r.map(String).join(",");
  `)).toBe(`${rounded},${wide},${rounded},${rounded},${wide}`);
});

test('only an explicit conversion reduces a default to its type', () => {
  expect(evaluated(`
    type F = (x: uint8 = uint8(${wide})) => uint8;
    const f: F = (x: uint8): uint8 => x;
    type R = [uint8 = ${wide} := uint8, uint8 = uint8(${wide}), uint64 = uint64(${wide})];
    const r: R = [];
    [f(), r[0], r[1], r[2]].map(String).join(",");
  `)).toBe(`1,1,1,${wide}`);
  expectStaticTypeError(`type F = (x: uint8 = ${wide}) => uint8;`);
});

test('union admission respects exact membership, integer rank and a Number arm', () => {
  expect(evaluated(`
    type R = [uint64 | number = ${wide}, uint64 | string = ${wide}, int64 | uint64 = ${wide}, uint64 | 1 = 1];
    const r: R = [];
    [r[0], r[1], Reflect.typeOf(r[2]), Reflect.typeOf(r[3])].map(String).join(",");
  `)).toBe(`${rounded},${wide},uint.<64>,number`);
});

test.each([['number', 'uint64', rounded, wide], ['uint64', 'number', wide, rounded]])(
  'a shared initializer at %s followed by %s belongs to each closed type', (first, second, a, b) => {
    expect(evaluated(`
      type R<T: type> = { id?: T = ${wide} };
      type P<T: type> = [T = ${wide}];
      type A = R.<${first}>; type B = R.<${second}>;
      const x: A = {}; const y: B = {}; const z: R.<uint128> = {};
      const u: P.<${first}> = []; const v: P.<${second}> = [];
      [x.id, y.id, z.id, u[0], v[0]].map(String).join(",");
    `)).toBe(`${a},${b},${wide},${a},${b}`);
  },
);

test('a conversion in an object default reads the declaring specialization', () => {
  expect(evaluated(`
    type R<T: type> = { id?: T = T(${wide}) };
    const a: R.<uint64> = {};
    const b: R.<uint8> = {};
    String(a.id) + "," + String(b.id);
  `)).toBe(`${wide},1`);
});

test('interface members and nested tuples specialize for each construction path', () => {
  expect(evaluated(`
    interface R<T: type> { id?: T = ${wide} }
    type A = R.<uint64>;
    const a: A = {};
    const b: R.<number> = {};
    interface W<T: type> { p: [T = ${wide}] }
    const w = JSON.parse.<W.<uint64>>('{"p":[]}');
    [a.id, b.id, JSON.parse.<A>("{}").id, Composite.<A>({}).id, w.p[0]].map(String).join(",");
  `)).toBe(`${wide},${rounded},${wide},${wide},${wide}`);
});

test('interning compares the converted defaults and reflection round-trips them', () => {
  expect(evaluated(`
    type A = [uint64 = ${wide}];
    type B = [uint64 = ${wide}n];
    type C = [uint64 = ${rounded}];
    type D = { id?: uint64 = ${wide} };
    type E = { id?: uint64 = ${wide}n };
    type F = { id?: uint64 = ${rounded} };
    const r = Reflect.getReflection(A);
    [A === B, A === C, D === E, D === F, r.elements[0].initial,
      Reflect.makeType(r) === A, Reflect.makeType(Reflect.getReflection(D)) === D].map(String).join(",");
  `)).toBe(`true,false,true,false,${wide},true,true`);
});

test('mixed numeric specializations skip an integer arm that only fits after rounding', () => {
  expect(evaluated(`
    type R<T: type> = [T = 255.00000000000001];
    type A = R.<uint8 | float64>;
    type B = R.<uint8 | decimal128>;
    const a: A = [];
    const b: B = [];
    type C = { x?: int64 | float64 = -9223372036854775809 };
    const c: C = {};
    [Reflect.typeOf(a[0]), b[0], Reflect.typeOf(c.x)].map(String).join(",");
  `)).toBe('float64,255.00000000000001,float64');
});

test('a type parameter supplies the bit representation of the constant', () => {
  expect(evaluated(`
    type R<T: type> = [T = ~0];
    const a: R.<uint8> = [];
    const b: R.<int8> = [];
    const c: R.<uint64> = [];
    [a[0], b[0], c[0]].map(String).join(",");
  `)).toBe(`255,-1,${max}`);
});

test('a member default can carry a finite value beyond the Number range', () => {
  expect(evaluated(`
    type R = { value?: uint.<2048> = 1e400 };
    const r: R = {};
    String(r.value);
  `)).toBe('1' + '0'.repeat(400));
});

test('only the selected operand contributes digits and only at the evaluation that selected it', () => {
  expect(evaluated(`
    type R = [uint64 = (0, ${wide}), uint64 = (true ? ${wide} : 1),
              uint64 = (false ? ${wide} : Number(${wide})), uint64 = (null ?? ${wide})];
    const a: R = [];
    a.map(String).join(",");
  `)).toBe(`${wide},${wide},${rounded},${wide}`);
});

test('explicit conversion and a runtime numeric expression have distinct operand contexts', () => {
  expect(evaluated(`
    function identity(n: number) { return n; }
    type R = [uint64 = identity(${wide}), uint64 = (${wide} := uint64)];
    const a: R = [];
    a.map(String).join(",");
  `)).toBe(`${rounded},${wide}`);
});

test('a bound object keeps its own omissions, a supplied property wins over a default', () => {
  expect(evaluated(`
    type R = { id?: uint64 = ${max} };
    const source = {};
    const a: R = source;
    const b: R = { id: 3 };
    const c: R = { ...b };
    String("id" in a) + "," + String(c.id);
  `)).toBe('false,3');
});

test('an expanded tuple uses its declaring constant even under a shadowing constant', () => {
  expect(evaluated(`
    const n = ${wide};
    type Tail = [uint64 = n, number = n];
    function f() {
      const n = 9;
      const raw: any = [];
      const t: [...Tail] = raw;
      return String(t[0]) + "," + String(t[1]);
    }
    f();
  `)).toBe(`${wide},${rounded}`);
});

test('reflection rebuilds a function type from its converted parameter defaults', () => {
  expect(evaluated(`
    type F = (x: uint64 = ${wide}, y: uint8 = uint8(300)) => void;
    const r = Reflect.getReflection(F);
    const p = r.signatures[0].parameters;
    [p[0].initial, p[1].initial, p[0].hasDefault, Reflect.makeType(r) === F].map(String).join(",");
  `)).toBe(`${wide},44,true,true`);
});

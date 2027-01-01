import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

test('typed array callbacks receive the previous result through a pipeline', () => {
  expect(evaluated(`
    function f(xs: [].<uint32>): [].<uint32> {
      return xs.filter((x) => x > 1).map((x) => x * 2)
        .filter((x) => x < 100).map((x) => x + 1)
        .filter((x) => x > 3).map((x) => x + 2);
    }
    f([1,2,70]).join();
  `)).toBe('7');
});

test('chains preserve the receiver and still check the last link', () => {
  const start = 'class C { n:uint8=1; a(): C { return this; } } function f(v:C):C {return v' + '.a()'.repeat(24);
  expect(evaluated(start + ';} String(f(new C()) instanceof C);')).toBe('true');
  expectStaticTypeError(start + '.missing();}');
}, 60000);

test('a method can infer the instance it constructs and read its fields', () => {
  expect(evaluated(`
    class Box<T: type> {
      value: T;
      constructor(value: T){ this.value = value; }
      copy() { return new Box(this.value); }
      first() { return new Box(this.value).value; }
    }
    const b = new Box.<uint8>(2);
    const n: uint8 = b.copy().first();
    String(n) + new Box.<string>('s').first();
  `)).toBe('2s');
});

test.each([
  ["function f(c:boolean):string {const xs := [c?'a':'b']; xs.push('c');return xs.join();} f(true);", 'a,c'],
  ["function f(c:boolean):string {let s := c?'a':'b';s='c';return s;} f(true);", 'c'],
  ["function f(c:boolean):string {let s := {key:c?'a':'b'};s.key='c';return s.key;}f(true);", 'c'],
  ["const f=(x:uint8): (uint8 | null) => x; String(f(1));", '1'],
  ["const f=(x:uint8): (s:string) => string => s=>s;f(1)('a');", 'a'],
])('a context does not leak between alternatives in %s', (source, result) => {
  expect(evaluated(source)).toBe(result);
});

test('an explicitly restricted element stays restricted', () => {
  expectStaticTypeError("function f(c:boolean){const xs:[].<'a'|'b'> = [c?'a':'b'];xs.push('c');}");
});

test('a comparison against a for-of element determines the counter type', () => {
  expect(evaluated(`
    function largest(prices: [].<float64>): float64 {
      let max = 0;
      for (const p of prices) if (p > max) max = p;
      return max;
    }
    String(largest([1, 2]));
  `)).toBe('2');
  expectStaticTypeError(`
    function f(xs: [].<uint8>, ys: [].<float32>) {
      let m = 0;
      for (const item of xs) if (m < item) m = item;
      for (const item of ys) if (m < item) m = item;
    }
  `);
});

test('a value pack reads through its domain and cannot be written', () => {
  expect(evaluated(`
    function head<...I: [].<uint32>>(): uint32 { return I[0]; }
    function size<...I: [].<uint32>>(): number { return I.length; }
    String(head.<3, 4>()) + ':' + String(size.<3, 4>());
  `)).toBe('3:2');
  expectStaticTypeError('function f<...I: [].<uint32>>(): void { const s: string = I[0]; }');
  expectStaticTypeError('function f<...I: [].<uint32>>(): void { I[0] = 5; }');
});

test('an open object arm admits keys without weakening a closed union', () => {
  expect(evaluated("const x: object | null = { a: 1 }; 'ok';")).toBe('ok');
  expectStaticTypeError('const x: { b?: number } | null = { a: 1 };');
});

test.each([
  ['method results', `function f(s: string): string { return s${'.trim()'.repeat(18)}; } f(' hi ');`, 'hi'],
  ['addition', `function f(s: string): string { return s${" + 'a'".repeat(18)}; } String(f('').length);`, '18'],
  ['coalescing', `function f(s: string | null): string { return ${'s ?? '.repeat(14)}'empty'; } f(null);`, 'empty'],
  ['computed reads', `
    class Chain { get next(): Chain { return this; } }
    function f(c: Chain): Chain {return c${"['next']".repeat(18)};}
    String(f(new Chain()) instanceof Chain);
  `, 'true'],
  ['construction', `
    class Node { constructor(child: Node | null) {} }
    function run(): Node { return ${'new Node('.repeat(18)}null${')'.repeat(18)}; }
    String(run() instanceof Node);
  `, 'true'],
  ['promises', `
    function f(p: Promise.<uint32>): Promise.<uint32> { return p${'.then(x => x)'.repeat(12)}; }
    'checked';
  `, 'checked'],
])('infers a long path of %s', (_, program, result) => {
  expect(evaluated(program)).toBe(result);
}, 60000);

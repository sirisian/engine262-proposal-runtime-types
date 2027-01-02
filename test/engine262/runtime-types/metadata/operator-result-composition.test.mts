import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrown, observeScript } from '../harness.mts';

const dimensions = `type Dim = { m: int32, ratio: rational64 };
  meta Dim { default = { m: 0, ratio: 1 }; subtype(a: Dim, b: Dim): boolean { return a.m === b.m; } }
  type M = float32.<{ m: 1 }>;
  const a = 2 := M; const b = 3 := M;`;
const definition = (metadata: string, body = false) => `primitive float32<const D: Dim> {
  operator +(rhs: float32.<D>): float32.<${metadata}> ${body ? '{ return this + rhs; }' : ';'} }`;

for (const reverse of [false, true]) {
  test(`value and bodyless result conflicts are errors (reverse=${reverse})`, () => {
    const blocks = [definition('{m:1}', true), definition('{m:2}')];
    if (reverse) blocks.reverse();
    expectThrown(`${dimensions} ${blocks.join('\n')} a + b;`, 'conflicting operator result metadata for Dim');
  });

  test(`bodyless result conflicts are errors (reverse=${reverse})`, () => {
    const blocks = [definition('{m:1}'), definition('{m:2}')];
    if (reverse) blocks.reverse();
    expectThrown(`${dimensions} ${blocks.join('\n')} a + b;`, 'conflicting operator result metadata for Dim');
  });

  test(`equivalent completed bodyless portions are accepted (reverse=${reverse})`, () => {
    const blocks = [definition('{m:2}'), definition('{m:2,ratio:1}')];
    if (reverse) blocks.reverse();
    expect(evaluated(`${dimensions} ${blocks.join('\n')} const result = a + b;
      String(result) + '/' + String(Reflect.typeOf(result) === float32.<{m:2,ratio:1}>);`)).toBe('5/true');
  });
}

test('a conflict is checked before the value body and before a compound store', () => {
  const body = definition('{m:1}', true).replace('return this + rhs;', 'calls += 1; return this + rhs;');
  expect(evaluated(`${dimensions} let calls=0; ${body} ${definition('{m:2}')}
    let destination: M = a; let caught=false;
    try { destination += b; } catch (e) { caught=true; }
    String(caught)+'/'+String(calls)+'/'+String(destination);`)).toBe('true/0/2');
});

test('a fixed value definition contributes its written metadata', () => {
  expectThrown(`${dimensions} primitive float32 { operator +(rhs:M):M { return this+rhs; } }
    ${definition('{m:2}')} a+b;`, 'conflicting operator result metadata for Dim');
});

test('equivalent value and bodyless contributions agree', () => {
  expect(evaluated(`${dimensions} ${definition('{m:1}', true)} ${definition('{m:1,ratio:1}')}
    const result:any=a+b; String(result)+'/'+String(Reflect.typeOf(result) === float32.<{m:1,ratio:1}>);`)).toBe('5/true');
});

test('independent portions compose with a value definition', () => {
  expect(evaluated(`${dimensions} type Bounds={lo:int32};
    meta Bounds {default={lo:0};subtype(a,b){return true;}}
    ${definition('{m:1}', true)} primitive float32<const B:Bounds> {
      operator +(rhs:float32):float32.<{lo:2}>; }
    const result:any=a+b; String(result)+'/'+String(Reflect.typeOf(result) === float32.<{m:1,ratio:1,lo:2}>);`)).toBe('5/true');
});

for (const reverse of [false, true]) {
  test(`vector lane result conflicts are errors (reverse=${reverse})`, () => {
    const block = (m: number) => `primitive vector<float32.<const D:Dim>,const N:uint32> {
      operator +(rhs:vector.<float32.<D>,N>):vector.<float32.<{m:${m}}>,N>; }`;
    const blocks=[block(1),block(2)]; if (reverse) blocks.reverse();
    expectThrown(`${dimensions} ${blocks.join('\n')}
      const v=vector.<M,2>(a,b); v+v;`, 'conflicting operator result metadata for Dim');
  });
}

test('dimension mismatch diagnostics name the meta type without changing admission', () => {
  expectThrown(`${dimensions} ${definition('{m:1}', true)} a+3;`, 'differing Dim metadata');
  expectThrown(`${dimensions} ${definition('{m:1}', true)} const scalar:float32=3; a+scalar;`, 'Dim');
  // A literal is a value of the base, so it is the same mismatch on either side, and in code the
  // checker did not type. It was reported as "3 is not in the range of" the operand's type.
  expectThrown(`${dimensions} ${definition('{m:1}', true)} 3+a;`, 'differing Dim metadata: float32 and float32.<{ m: 1 }>');
  expectThrown(`${dimensions} function f(x) { return x * 2; } f(a);`, 'differing Dim metadata');
});


test('bodyless conflicts cannot be hidden by an unannotated value definition', () => {
  expectThrown(`${dimensions} primitive float32<const D:Dim> {
      operator +(rhs:float32.<D>) {return this+rhs;} }
    ${definition('{m:1}')} ${definition('{m:2}')} a+b;`, 'conflicting operator result metadata for Dim');
});

test('independent bodyless vector portions merge into every lane', () => {
  expect(evaluated(`${dimensions} type Bounds={lo:int32};
    meta Bounds {default={lo:0};subtype(a,b){return true;}}
    primitive vector<float32.<const D:Dim>,const N:uint32> {
      operator +(rhs:vector.<float32.<D>,N>):vector.<float32.<{m:2}>,N>; }
    primitive vector<float32.<const B:Bounds>,const N:uint32> {
      operator +(rhs:vector.<float32.<B>,N>):vector.<float32.<{lo:4}>,N>; }
    const v=vector.<M,2>(a,b);const result:any=v+v;
    type Expected=float32.<{m:2,ratio:1,lo:4}>;
    String(result)+'/'+String(Reflect.typeOf(result.x)===Expected)+'/'+String(Reflect.typeOf(result)===vector.<Expected,2>);`)).toBe('(4, 6)/true/true');
});

const divisor = `type Bounds = { nonZero: boolean };
  meta Bounds {
    default = { nonZero: false };
    subtype(a, b) { return a.nonZero || !b.nonZero; }
    validate(value, b) { return !b.nonZero || Number(value) !== 0; }
  }
  type Divisor = int32.<{ nonZero: true }>;`;
const divide = 'function scale(x: int32, by: Divisor): int32 { return x / by; }';
const operations = `primitive int32 {
  operator /(by: Divisor): int32;
  operator %(by: Divisor): int32;
}`;

test('a matching bodyless definition admits an integer pair even with a plain result', () => {
  expect(evaluated(`${divisor} ${operations} ${divide}
    const by: Divisor = 3 := Divisor;
    const x: int32 = 10;
    function dynamic(a: any, b: any) { return a / b; }
    [scale(x, by), dynamic(x, by), x % by, Reflect.typeOf(x / by) === int32,
      scale(-2147483648, Divisor(-1)), scale(-10, by)].join();`)).toBe('3,3,1,true,-2147483648,-3');
  expectStaticTypeError(`${divisor} ${operations} function f(x: int32, d: Divisor) { const v: string = x / d; }`);
});

test('the contract is checked before division, including calls through any', () => {
  const library = `${divisor} ${operations} ${divide}`;
  const invalid = { bodyEntered: true, errorClass: 'TypeError' };
  expect(observeScript(`${library} scale(10, Divisor(0));`)).toMatchObject(invalid);
  expect(observeScript(`${library} function call(x: any) { return scale(10, x); } call(0);`)).toMatchObject(invalid);
  expectStaticTypeError(`${library} const x: int32 = 10, zero: int32 = 0; x / zero;`);
  expect(observeScript(`${library} function plain(x: int32, y: int32) { return x / y; } plain(10, 0);`))
    .toMatchObject({ bodyEntered: true, errorClass: 'RangeError' });
});

test('no implicit metadata erasure, width change or permission for other operations', () => {
  expectStaticTypeError(`${divisor} ${divide}`);
  expect(observeScript(`${divisor} const x: any = 10 := int32; const d: any = Divisor(3); x / d;`))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expectStaticTypeError(`${divisor} ${operations} function f(x: int32, d: Divisor) { return x * d; }`);
  expectStaticTypeError(`${divisor} primitive int16 { operator /(by: Divisor): int16; }
    function f(x: int16, by: Divisor) { return x / by; }`);
  expect(evaluated(`${divisor} function f(x: int32, d: Divisor) { return x / int32(d); }
    String(f(10, Divisor(3)));`)).toBe('3');
});

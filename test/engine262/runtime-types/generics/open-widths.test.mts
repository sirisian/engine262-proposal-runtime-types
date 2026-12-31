import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrown, observeScript } from '../harness.mts';

/**
 * #sec-literal-propagation: a literal at a type whose width is a value
 * parameter is refused if no width represents it, and otherwise converted at
 * the width that the parameter has when the literal is evaluated.
 */

const rule = (source: string) => observeScript(source).diagnostic?.rule;

test('a literal takes a type of open width', () => {
  for (const [body, result] of [['let y: T = 5; return y;', '5'], ['return x + 1;', '6'], ['return x * 2 - 1;', '9'], ['x += 1; return x;', '6'], ['return x < 6;', 'true'], ['return x === 5;', 'true'],
    ['const o: { a: T } = { a: 7 }; return o.a;', '7'], ['const a: [].<T> = [7]; return a[0];', '7'], ['return (c => c ? 7 : x)(true);', '7'], ['return Math.max(x, 7);', '7'], ['return (x >> 1) + (x & 1);', '3']]) {
    for (const type of ['uint', 'int']) {
      const at = (b: string) => b.replaceAll('T', `${type}.<N>`);
      expect(evaluated(`{ function f<N: uint32>(x: ${type}.<N>): any { ${at(body)} } String(f((5 := ${type}16))); }`), `${type}: ${body}`).toBe(result);
      expect(evaluated(`{ class C<N: uint32> { m(x: ${type}.<N>): any { ${at(body)} } } String(new C.<16>().m((5 := ${type}16))); }`), `${type} in a class: ${body}`).toBe(result);
    }
  }
  expect(evaluated('{ function f<N: uint32>(x: uint.<N> = 7): uint.<N> { return x; } String(f.<8>()) + (f.<8>() is uint8); }')).toBe('7true');
  expect(evaluated('{ function f<N: uint32>(): uint.<N> { return 7; } String(f.<8>()) + (f.<8>() is uint8); }')).toBe('7true');
  expect(evaluated('{ class C<N: uint32> { x: int.<N> = 7; static zero(): C.<N> { return new C.<N>(); } } String(C.<8>.zero().x); }')).toBe('7');
  expect(evaluated('{ function bits<N: uint32>(x: uint.<N>): uint32 { let n: uint32 = 0; while (x !== 0) { x &= x - 1; ++n; } return n; } String([bits((7 := uint16)), bits((255 := uint8))]); }')).toBe('3,8');
});

test('a literal that no width holds is refused, and one that this width does not hold throws', () => {
  expect(rule('{ function f<N: uint32>(x: uint.<N>): any { return x + -1; } }')).toBe('rt-numeric-range');
  expect(rule('{ function f<N: uint32>(): any { let x: uint.<N> = -1; return x; } }')).toBe('rt-numeric-range');
  expectStaticTypeError('{ function f<N: uint32>(): any { let x: int.<N> = 1.5; return x; } }');
  for (const body of ['let y: uint.<N> = 300; return y;', 'return x + 300;', 'return x < 300;', 'const a: [].<uint.<N>> = [300]; return a;']) {
    const source = `{ function f<N: uint32>(x: uint.<N>): any { ${body} } `;
    expectThrown(`${source} f.<8>(1); }`, 'not in the range');
    expect(evaluated(`${source} f.<16>(1); 'ran'; }`), body).toBe('ran');
  }
});

test('patterns, cases and counters meet a value of open width', () => {
  expect(evaluated("{ function f<N: uint32>(x: uint.<N>): any { return String(x is 5) + match (x) { when 5: 'five'; default: 'no'; }; } f((5 := uint8)) + f((6 := uint8)); }")).toBe('truefivefalseno');
  expect(evaluated("{ function f<N: uint32>(x: uint.<N> | null): any { return x is 5; } String(f((5 := uint8))); }")).toBe('true');
  expect(evaluated("{ function f<N: uint32>(x: int.<N>): any { switch (x) { case 5: return 'five'; } return 'no'; } f((5 := int16)); }")).toBe('five');
  for (const loop of ['while (i < x) i++;', 'while (i !== x) i++;']) {
    for (const kind of ['let', 'var']) {
      expect(evaluated(`{ function f<N: uint32>(x: uint.<N>): any { ${kind} i = 0; ${loop} return String(i) + (i is uint8); } f((3 := uint8)); }`)).toBe('3true');
    }
  }
});

test('the type of an argument supplies a width and a number of lanes', () => {
  const f = '{ function f<N: uint32>(x: uint.<N>): uint32 { return N; } ';
  expect(evaluated(`${f} String(f((5 := uint16))); }`)).toBe('16');
  expect(evaluated(`${f} const v: any = (5 := uint8); String(f(v)); }`)).toBe('8');
  expect(evaluated('{ function f<N: uint32>(x: uint.<N>): uint.<N> { return x; } const y: uint16 = f((5 := uint16)); String(y); }')).toBe('5');
  expectStaticTypeError('{ function f<N: uint32>(x: uint.<N>): uint.<N> { return x; } const y: uint8 = f((5 := uint16)); }');
  expect(evaluated('{ function f<N: uint32>(xs: [].<int.<N>>): uint32 { return N; } const xs: [].<int64> = [1]; String(f(xs)); }')).toBe('64');
  expect(evaluated('{ function f<T: type, N: uint32>(v: vector.<T, N>): string { return `${T} ${N}`; } f(vector.<float32, 4>(1, 2, 3, 4)); }')).toBe('float32 4');
  expect(evaluated('{ class Bits<N: uint32> { v: uint.<N>; constructor(v: uint.<N>) { this.v = v; } } const x: uint16 = 5; String(new Bits(x) is Bits.<16>); }')).toBe('true');
  // Neither another primitive type nor a Number has a width to supply, and two widths are not one.
  expectStaticTypeError(`${f} f((5 := int16)); }`);
  expectThrown(`${f} f(5); }`, 'not determined');
  expectStaticTypeError('{ function f<N: uint32>(x: uint.<N>, y: uint.<N>): uint32 { return N; } f((5 := uint16), (5 := uint8)); }');
});

test('the formals of a constructor use the value of a value parameter', () => {
  const Bits = '{ class Bits<N: uint32> { v: uint.<N>; constructor(v: uint.<N>) { this.v = v; } } const x: uint16 = 5; const y: uint8 = 5; ';
  expect(evaluated(`${Bits} String([new Bits.<16>(x).v, new Bits.<16>(5).v]); }`)).toBe('5,5');
  expectStaticTypeError(`${Bits} new Bits.<16>(y); }`);
  expectStaticTypeError(`${Bits} new Bits.<8>(300); }`);
  expect(evaluated('{ class V<T: type, N: uint32> { a: [N].<T>; constructor(a: [N].<T>) { this.a = a; } } const a: [3].<uint8> = [1, 2, 3]; String(new V.<uint8, 3>(a).a); }')).toBe('1,2,3');
  expectStaticTypeError('{ class V<T: type, N: uint32> { a: [N].<T>; constructor(a: [N].<T>) { this.a = a; } } new V.<uint8, 3>([1, 2]); }');
  // A formal that is the parameter itself takes a value of its domain.
  expect(evaluated('{ class A<N: uint32> { n: any; constructor(n: N | null) { this.n = n; } } String([new A.<4>(4).n, new A.<4>(null).n]); }')).toBe('4,');
  expect(evaluated('{ class A<N: uint32> { n: any; constructor(...n: [].<N>) { this.n = n; } } const x: uint32 = 4; String(new A.<4>(x, 4).n); }')).toBe('4,4');
});

test('a type in a member of a class can use its value parameters', () => {
  for (const member of ['m() { const s: string = this.v; }', 'm(x: uint.<N>) { const s: string = x; }', 'm(x: vector.<float32, N>) { const s: string = x; }', 'm(): string { return this.v; }',
    'static m(x: [N].<uint8>) { const s: string = x; }', 'set w(x: uint.<N>) { const s: string = x; }', 'constructor(x: uint.<N>) { const s: string = x; }']) {
    expect(rule(`{ class C<N: uint32> { v: uint.<N> = 0; ${member} } }`), member).toBe('rt-assignability');
  }
  const C = '{ class C<N: uint32> { v: uint.<N> = 0; get(): uint.<N> { return this.v; } set(v: uint.<N>) { this.v = v; } static of(v: uint.<N>): C.<N> { const c = new C.<N>(); c.set(v); return c; } } ';
  expect(evaluated(`${C} const c = C.<16>.of(7); c.set(c.v + 1); const x: uint16 = c.get(); String(x); }`)).toBe('8');
  for (const use of ['const x: uint8 = c.v;', 'const x: uint8 = c.get();', 'c.set((1 := uint8));', 'C.<16>.of((1 := uint8));', 'c.v = (1 := uint8);']) {
    expect(rule(`${C} const c = new C.<16>(); ${use} }`), use).toBe('rt-assignability');
  }
});

test('an interface can use a value parameter in its members', () => {
  const I = '{ interface I<N: uint32> { v: uint.<N>; a: [N].<uint8>; } ';
  const C = 'class C<N: uint32> implements I.<N> { v: uint.<N> = 1; a: [N].<uint8>; } ';
  expect(evaluated(`${I} ${C} function f(i: I.<8>): uint8 { return i.v; } String([f(new C.<8>()), new C.<8>() is I.<8>, new C.<8>() is I.<4>]); }`)).toBe('1,true,false');
  expect(evaluated(`${I} class D implements I.<2> { v: uint.<2> = 3; a: [2].<uint8> = [1, 2]; } const i: I.<2> = new D(); String([i.v, i.a]); }`)).toBe('3,1,2');
  expect(evaluated(`${I} const i: I.<2> = { v: 3, a: [1, 2] }; String([i.v, i.a]); }`)).toBe('3,1,2');
  expectStaticTypeError(`${I} class D implements I.<8> { v: uint16 = 3; a: [8].<uint8>; } }`);
  expectStaticTypeError(`${I} const i: I.<2> = { v: 4, a: [1, 2] }; }`);
});

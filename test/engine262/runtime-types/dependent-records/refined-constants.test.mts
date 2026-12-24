import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-check-insertion: a boundary converts a constant to the type of its
 * position before a clause reads it. #sec-where-clauses: a value enters a
 * refinement at the innermost type it refines. A clause that tells the
 * literal from the value it is converted to is therefore decided for the
 * value, where the constant is written and where the program runs alike.
 */
const refused = (source: string, rule = 'rt-assignability'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const refusedAtRuntime = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};

/** Every position that takes a constant, for a refinement `A` of uint8. */
const POSITIONS: Record<string, (value: string) => string> = {
  'constant': (v) => `const a: A = ${v}; String(a);`,
  'variable': (v) => `let a: A = ${v}; String(a);`,
  'store': (v) => `let a: A = u := A; a = ${v}; String(a);`,
  'argument': (v) => `function f(x: A) { return x; } String(f(${v}));`,
  'optional argument': (v) => `function f(x?: A) { return x; } String(f(${v}));`,
  'named constant': (v) => `const K = ${v}; const a: A = K; String(a);`,
  'parameter default': (v) => `function f(x: A = ${v}) { return x; } String(f());`,
  'result': (v) => `function f(): A { return ${v}; } String(f());`,
  'arrow result': (v) => `let f = (): A => ${v}; String(f());`,
  'field': (v) => `class C { a: A = ${v}; } String(new C().a);`,
  'static field': (v) => `class C { static a: A = ${v}; } String(C.a);`,
  'method result': (v) => `class C { m(): A { return ${v}; } } String(new C().m());`,
  'yielded': (v) => `function* g(): Generator.<A, void, void> { yield ${v}; } String([...g()][0]);`,
  'conversion': (v) => `const a = (${v} := A); String(a);`,
  'array element': (v) => `const a: [].<A> = [${v}, ${v}]; String(a[1]);`,
  'tuple element': (v) => `const a: [A, A] = [${v}, ${v}]; String(a[1]);`,
  'member': (v) => `const a: { v: A } = { v: ${v} }; String(a.v);`,
  'member of an argument': (v) => `function f(x: { v: A }) { return x.v; } String(f({ v: ${v} }));`,
  'alternative of a union': (v) => `const a: A | null = ${v}; String(a);`,
  'member of an intersection': (v) => `type Any = uint8 where this !== 77; const a: A & Any = ${v}; String(a);`,
  'generic argument': (v) => `function f<N: A>() { return String(N); } f.<${v}>();`,
  'generic default': (v) => `function f<N: A = ${v}>() { return String(N); } f();`,
  'argument of a class': (v) => `class C<N: A> { m() { return String(N); } } new C.<${v}>().m();`,
  'default of a class': (v) => `class C<N: A = ${v}> { m() { return String(N); } } new C().m();`,
};

test.each([
  ['this is 3', '3', '4'],
  // uint8 arithmetic: 10 + 250 is 4.
  ['this + 250 < 10', '10', '3'],
])('a clause reads the converted constant at every position: %s', (clause, value, other) => {
  for (const [position, program] of Object.entries(POSITIONS)) {
    const declared = `const u: uint8 = ${value}; type A = uint8 where ${clause}; `;
    expect(evaluated(declared + program(value)), position).toBe(value);
    refused(declared + program(other));
  }
});

test('a method, a constructor and a store of a member take it as well', () => {
  const A = 'type A = uint8 where this is 3; ';
  expect(evaluated(`${A}class C { m(x: A) { return x; } } String(new C().m(3));`)).toBe('3');
  expect(evaluated(`${A}class C { static m(x: A) { return x; } } String(C.m(3));`)).toBe('3');
  expect(evaluated(`${A}class C { v: A; constructor(x: A) { this.v = x; } } String(new C(3).v);`)).toBe('3');
  expect(evaluated(`${A}class C { v: A = 3; } const c = new C(); c.v = 3; String(c.v);`)).toBe('3');
  expect(evaluated(`${A}const o: { v: A } = { v: 3 }; o.v = 3; String(o.v);`)).toBe('3');
  expect(evaluated(`${A}const a: [].<A> = [3]; a[0] = 3; String(a[0]);`)).toBe('3');
  expect(evaluated(`${A}function f(x: A) { x = 3; return x; } String(f(3));`)).toBe('3');
});

test('a constant takes the representation of each numeric type', () => {
  for (const base of ['uint8', 'int64', 'bigint', 'number', 'float16', 'float32', 'float64', 'float128', 'decimal64', 'decimal128', 'rational64', 'complex64']) {
    expect(evaluated(`type A = ${base} where this === 3; const a: A = 3; const x: any = a; String([x is ${base}, x === (3 := ${base})]);`), base).toBe('true,true');
    expect(evaluated(`type A = ${base} where this is 3; function f(x: A): boolean { const v: any = x; return v is ${base}; } String(f(3));`), base).toBe('true');
    refused(`type A = ${base} where this === 4; const a: A = 3;`);
  }
  // 0.1 is a different value of each type.
  for (const base of ['float32', 'float64', 'float128', 'decimal64', 'decimal128']) {
    expect(evaluated(`type A = ${base} where this === 0.1; const a: A = 0.1; const x: any = a; String(x is ${base});`), base).toBe('true');
    refused(`type A = ${base} where this > 0.1; const a: A = 0.1;`);
  }
  expect(evaluated('type A = decimal128 where this + 0.2 === 0.3; const a: A = 0.1; String(a);')).toBe('0.1');
  expect(evaluated('type A = rational64 where this * 3 === 1; const a: A = 1 / 3; const x: any = a; String(x is rational64);')).toBe('true');
  expect(evaluated('type A = int64 where this === 9007199254740993; const a: A = 9007199254740993; String(a);')).toBe('9007199254740993');
});

test('a clause over a parameter or a result reads it as well', () => {
  for (const [parameter, clause, argument] of [
    ['x: uint8', 'x is 3', '3'],
    ['x: uint8', 'x + 250 < 10', '10'],
    ['x: { v: uint8 }', 'x is { v: 3 }', '{ v: 3 }'],
    ['x: [uint8, uint8]', 'x is [3, 4]', '[3, 4]'],
    ['x: [uint8, uint8]', 'x[0] is 3', '[3, 4]'],
    ['x: [].<uint8>', 'x[0] is 3', '[3]'],
  ] as const) {
    expect(evaluated(`function f(${parameter}) where ${clause} { return 'ran'; } f(${argument});`), clause).toBe('ran');
    expect(evaluated(`function f(${parameter} = ${argument}) where ${clause} { return 'ran'; } f();`), clause).toBe('ran');
    expect(evaluated(`class C { m(${parameter}) where ${clause} { return 'ran'; } } new C().m(${argument});`), clause).toBe('ran');
    refused(`function f(${parameter}) where !(${clause}) {} f(${argument});`, 'rt-where-unsatisfied');
  }
  expect(evaluated("const K = 3; function f(x: uint8) where x is 3 { return 'ran'; } f(K);")).toBe('ran');
  for (const [type, clause, result] of [
    ['uint8', 'return is 3', '3'],
    ['uint8', 'return + 250 < 10', '10'],
    ['{ v: uint8 }', 'return is { v: 3 }', '{ v: 3 }'],
  ] as const) {
    expect(evaluated(`function f(): ${type} where ${clause} { return ${result}; } f(); 'ran';`), clause).toBe('ran');
    refused(`function f(): ${type} where !(${clause}) { return ${result}; }`, 'rt-return-contract');
  }
});

test('a refined union takes the constants of its alternatives', () => {
  for (const [union, clause, value, held] of [
    ['uint8 | string', "this !== 'b'", '3', 'uint8'],
    ['uint8 | string', "this !== 'b'", "'a'", 'string'],
    ['uint8 | null', 'this !== 3', '4', 'uint8'],
    ['uint8 | null', 'this !== 3', 'null', 'null'],
    ['uint8 | undefined', 'this !== 3', 'undefined', 'undefined'],
  ] as const) {
    expect(evaluated(`type A = (${union}) where ${clause}; const a: A = ${value}; const x: any = a; String(x is ${held});`), `${union} = ${value}`).toBe('true');
    expect(evaluated(`type A = (${union}) where ${clause}; const v: any = ${value}; const a: A = v; const x: any = a; String(x is ${held});`), `${union} = ${value}`).toBe('true');
  }
  refused("type A = (uint8 | string) where this !== 'b'; const a: A = 'b';");
  refused('type A = (uint8 | null) where this !== 3; const a: A = 3;');
  // Where one alternative alone can take the constant, its clauses decide.
  refused('type A = uint8 where this < 10; const a: A | null = 20;');
  refused('type A = uint8 where this < 10; function f(x: A | string) {} f(20);');
  refused('type Adult = { age: uint8 } where this.age >= 18; const a: Adult | null = { age: 10 };');
  expect(evaluated('type Adult = { age: uint8 } where this.age >= 18; const a: Adult | null = { age: 20 }; String(a?.age);')).toBe('20');
  // Another alternative can take it, so nothing is decided here.
  expect(evaluated('type A = uint8 where this < 10; function f(x: A | uint8) { return x; } String(f(20));')).toBe('20');
});

test('a fresh array, tuple or object literal enters a refinement whole', () => {
  expect(evaluated('type A = [].<uint8> where this[0] is 3; const a: A = [3]; const x: any = a; String(x[0] is uint8);')).toBe('true');
  expect(evaluated('type A = [uint8, uint8] where this[0] < this[1]; const a: A = [1, 2]; const x: any = a; String(x[1] is uint8);')).toBe('true');
  expect(evaluated('interface I { v: uint8; } type A = I where this is { v: 3 }; const a: A = { v: 3 }; const x: any = a; String(x.v is uint8);')).toBe('true');
  refused('type A = [].<uint8> where this[0] is 3; const a: A = [4];');
  refused('type A = [uint8, uint8] where this[0] < this[1]; const a: A = [2, 1];');
  refused('interface I { v: uint8; } type A = I where this is { v: 3 }; const a: A = { v: 4 };');
});

test('an operator over literals is decided as the value it has', () => {
  expect(evaluated('type A = uint8 where this < 10; const a: A = 1 + 2; String(a);')).toBe('3');
  refused('type A = uint8 where this < 10; const a: A = 10 + 2;');
  refused('type A = uint8 where this < 10; function f(x: A) {} f(10 + 2);');
  refused('type A = uint8 where this < 10; function f(): A { return 10 + 2; }');
  refused('type A = uint8 where this < 10; const a: { v: A } = { v: 10 + 2 };');
  refused('type A = { v: uint8 } where this.v < 10; const a: A = { v: 10 + 2 };');
  refused('function f(): uint8 where return < 10 { return 10 + 2; }', 'rt-return-contract');
});

test('a value that enters through any is converted first', () => {
  for (const [type, value, read] of [
    ['uint8 where this is 3', '3', 'x is uint8'],
    ['decimal128 where this > 0', '3', 'x is decimal128'],
    ['[].<uint8> where this.length > 0', '[3]', 'x[0] is uint8'],
    ['[uint8, uint8] where this[0] > 0', '[3, 4]', 'x[0] is uint8'],
    ['{ v: uint8 } where this.v > 0', '{ v: 3 }', 'x.v is uint8'],
    ["(uint8 | string) where this !== 'b'", '3', 'x is uint8'],
    ["({ k: 'a', v: uint8 } | { k: 'b', w: string }) where this.k === 'a'", "{ k: 'a', v: 3 }", 'x.v is uint8'],
  ] as const) {
    expect(evaluated(`type A = ${type}; function f(v: any) { const a: A = v; const x: any = a; return ${read}; } String(f(${value}));`), type).toBe('true');
  }
  expect(evaluated("type A = (uint8 | string) where this !== 'b'; type B = A where this !== 4; function f(v: any) { const a: B = v; const x: any = a; return x is uint8; } String(f(3));")).toBe('true');
  refusedAtRuntime('type A = uint8 where this is 3; function f(v: any) { const a: A = v; } f(4);');
  refusedAtRuntime('type A = [].<uint8> where this.length > 1; function f(v: any) { const a: A = v; } f([3]);');
});

test('a conversion to a refinement gives a value of the type it refines', () => {
  expect(evaluated('type A = uint8 where this === 3; function f(u: uint8) { return u := A; } String([f(3) is uint8, f(3) === 3]);')).toBe('true,true');
  // The converted value satisfies the same clause at the next boundary.
  expect(evaluated('type A = uint8 where this === 3; function f(u: uint8) { const a: A = u := A; return a; } String(f(3));')).toBe('3');
  expect(evaluated('type A = float32 where this === 3; function f(u: any) { return u := A; } String(f(3) is float32);')).toBe('true');
  refusedAtRuntime('type A = uint8 where this === 3; function f(u: uint8) { return u := A; } f(4);');
});

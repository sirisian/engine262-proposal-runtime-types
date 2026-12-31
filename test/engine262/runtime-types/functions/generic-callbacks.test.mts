import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/** #sec-issignaturesubtype: a generic function is taken at the types of the position, and may ignore the last arguments of it as any function may. */
const same = 'function same<U: type>(x: U): U { return x; } ';

test('a generic function is the callback of an array method', () => {
  expect(evaluated(`${same}const xs: [].<uint8> = [1, 2]; String(xs.map(same));`)).toBe('1,2');
  expect(evaluated(`${same}function f(xs: [].<uint8>): any { return String(xs.map(same)); } f([1, 2]);`)).toBe('1,2');
  expect(evaluated(`${same}function f(xs: [].<uint8>): any { const ys: [].<uint8> = xs.map(same); return Reflect.typeOf(ys).toString(); } f([1, 2]);`)).toBe('[].<uint.<8>>');
  expect(evaluated('function first<U: type>(xs: [].<U>): U { return xs[0]; } const rows: [].<[].<uint8>> = [[1, 2], [3]]; String(rows.map(first));')).toBe('1,3');
});

test('a position that passes more arguments than the function declares', () => {
  expect(evaluated(`${same}const f: (x: uint8, i: number) => uint8 = same; String(f(1, 2));`)).toBe('1');
  expect(evaluated(`${same}function g(h: (x: uint8, i: number, s: string) => any): any { return h(1, 2, 's'); } String(g(same));`)).toBe('1');
  expect(evaluated('function pair<A: type, B: type>(a: A, b: B): any { return String(a) + String(b); } function g(h: (x: uint8, i: string, more: boolean) => any): any { return h(1, "s", true); } g(pair);')).toBe('1s');
});

test('what the position gives and wants is still judged', () => {
  expectStaticTypeError(`${same}const f: (x: uint8, i: number) => string = same;`);
  expectStaticTypeError(`${same}function g(h: (x: uint8) => string): any { return h(1); } g(same);`);
  expectStaticTypeError('function a<U: string>(x: U): U { return x; } function g(h: (x: uint8, i: number) => any): any { return h(1, 2); } g(a);');
  expectStaticTypeError('function a<U: type>(x: U, y: U): U { return x; } function g(h: (x: uint8, y: string) => any): any { return h(1, "s"); } g(a);');
  expectStaticTypeError('function a<U: type>(x: U, y: U): U { return x; } function g(h: (x: uint8) => any): any { return h(1); } g(a);');
});

test('a generic function takes the alternatives of an element that its own type leaves', () => {
  const present = 'function present<U: type>(x: U | null): boolean { return x !== null; } ';
  expect(evaluated(`${present}function f(xs: [].<string | null>): any { return xs.map(present); } String(f(['a', null]));`)).toBe('true,false');
  expect(evaluated(`${present}function f(xs: [].<string | null>): any { return xs.filter(present).length; } String(f(['a', null]));`)).toBe('1');
  expect(evaluated('function or<U: type>(x: U | null | undefined): x is U { return x != null; } function f(xs: [].<string | null>): any { return xs.filter(or).map((x) => x.length); } String(f(["ab", null]));')).toBe('2');
  expect(evaluated('function size<U: type>(x: [].<U> | U): number { return x is [].<U> ? x.length : 1; } function f(xs: [].<[].<uint8> | uint8>): any { return xs.map(size); } String(f([[1, 2], 3]));')).toBe('2,1');
  expect(evaluated('interface Named<U: type> { name: U; } class User { name: string = "ann"; } function nameOf<U: type>(x: Named.<U>): U { return x.name; } function f(xs: [].<User>): any { const names: [].<string> = xs.map(nameOf); return names; } String(f([new User()]));')).toBe('ann');
});

test('a callback beside a value that says nothing, as an empty array', () => {
  const fold = 'function fold<T: type, A: type>(xs: [].<T>, start: A, f: (acc: A, x: T) => A): A { let acc := start; for (const x of xs) acc = f(acc, x); return acc; } ';
  expect(evaluated(`${fold}function f(xs: [].<string>): any { const r = fold(xs, [], (acc, x) => { acc.push(x); return acc; }); return r.length; } String(f(['a', 'b']));`)).toBe('2');
  expect(evaluated(`${fold}function f(xs: [].<string>): any { return fold(xs, [], (acc, x) => [...acc, x.length]).join(); } f(['a', 'bc']);`)).toBe('1,2');
  // A type that it writes says it.
  expect(evaluated(`${fold}function f(xs: [].<string>): any { return Reflect.typeOf(fold(xs, [], (acc: [].<string>, x) => { acc.push(x); return acc; })).toString(); } f(['a']);`)).toBe('[].<string>');
  expectStaticTypeError(`${fold}function f(xs: [].<string>): any { return fold(xs, [], (acc: [].<uint8>, x) => { acc.push(x); return acc; }); }`);
  // What the body returns is checked when it does.
  expect(evaluated(`${fold}function f(xs: [].<string>): any { try { return fold(xs, [], (acc: any, x): any => 5); } catch (e) { return e.name; } } f(['a']);`)).toBe('TypeError');
});

test('a generic function passed to a generic function is of the types that it gets there', () => {
  const apply = 'function apply<T: type, U: type>(xs: [].<T>, f: (x: T, i: number) => U): U { return f(xs[0], 0); } ';
  const bytes = 'const bytes: [].<uint8> = [7]; ';
  // The two functions can use the same name for a type parameter.
  for (const name of ['T', 'U', 'V']) {
    const own = `function same<${name}: type>(x: ${name}): ${name} { return x; } function list<${name}: type>(x: ${name}): [].<${name}> { return [x]; } `;
    expect(evaluated(`${apply}${own}${bytes}function f(): uint8 { return apply(bytes, same); } String(f());`)).toBe('7');
    expect(evaluated(`${apply}${own}${bytes}function f(): any { const r = apply(bytes, list); r.push(8); return Reflect.typeOf(r).toString() + r; } f();`)).toBe('[].<uint.<8>>7,8');
    expect(evaluated(`${apply}${own}function first<T: type>(xs: [].<T>): T { return apply(xs, same); } function f(): string { return first(['a']); } f();`)).toBe('a');
    expectStaticTypeError(`${apply}${own}${bytes}function f(): string { return apply(bytes, same); }`);
    expectStaticTypeError(`${apply}${own}${bytes}function f(): [].<string> { return apply(bytes, list); }`);
  }
  const pipe = 'function pipe<A: type, B: type, C: type>(x: A, f: (x: A) => B, g: (x: B) => C): C { return g(f(x)); } ';
  const steps = 'function list<T: type>(x: T): [].<T> { return [x]; } function head<T: type>(xs: [].<T>): T { return xs[0]; } ';
  expect(evaluated(`${pipe}${steps}function f(n: uint8): uint8 { return pipe(n, list, head); } String(f(7));`)).toBe('7');
  expect(evaluated(`${pipe}${steps}function f(n: uint8): number { return pipe(n, list, (xs) => xs.length); } String(f(7));`)).toBe('1');
  const two = 'function two<A: type, B: type, C: type>(a: A, b: B, f: (a: A, b: B) => C): C { return f(a, b); } ';
  expect(evaluated(`${two}function pair<S: type, T: type>(s: S, t: T): [S, T] { return [s, t]; } function f(n: uint8): [uint8, string] { return two(n, 'a', pair); } String(f(7));`)).toBe('7,a');
  expect(evaluated(`${two}function all<T: type>(...xs: [].<T>): [].<T> { return xs; } function f(n: uint8): [].<uint8> { return two(n, n, all); } String(f(7));`)).toBe('7,7');
  // A constraint of the function is checked with what it gets.
  const text = 'function text<T: type extends string>(x: T): T { return x; } ';
  expect(evaluated(`${apply}${text}function f(xs: [].<string>): string { return apply(xs, text); } f(['a']);`)).toBe('a');
  expectStaticTypeError(`${apply}${text}${bytes}function f(): any { return apply(bytes, text); }`);
  // Without static types the values say it.
  expect(evaluated(`${apply}function same<T: type>(x: T): T { return x; } function f(xs: any): any { return apply(xs, same); } String(f(['a'])) + f([1]);`)).toBe('a1');
});

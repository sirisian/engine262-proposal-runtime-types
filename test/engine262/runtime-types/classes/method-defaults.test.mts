import { describe, expect, test } from 'vitest';
import {
  evaluated, expectStaticTypeError, expectThrown, settledAfterJobs,
} from '../harness.mts';

/** #sec-function-types: the default of a method with a body is the method's own, and runs at each call that leaves the argument out. */
const helpers = 'let count = 0; let outer = 7; function next(): uint8 { count += 1; return uint8(count); } class P { x: uint8 = 3; } class Base { k(): uint8 { return 6; } } ';

const defaults: readonly (readonly [string, string, string, string])[] = [
  // What the parameter holds, its type, its default, and a test of the value that is true.
  ['an object', 'any', '{ n: 1 }', 'v.n === 1'],
  ['a typed object', '{ x: uint8 }', '{ x: 1 }', 'v.x === 1'],
  ['an empty object', 'any', '{}', "typeof v === 'object'"],
  ['an array', '[].<uint8>', '[1, 2]', 'v.length === 2'],
  ['an arrow function', '(x: uint8) => uint8', '(x) => x + 1', 'v(2) === 3'],
  ['an instance', 'P', 'new P()', 'v.x === 3'],
  ['an outer variable', 'any', 'outer', 'v === 7'],
  ['a call', 'uint8', 'next()', 'v > 0'],
  ['a built-in that varies', 'number', 'Math.random()', 'v < 1'],
  ['a private field', 'uint8', 'this.#own', 'v === 4'],
  ['an inherited method', 'uint8', 'super.k()', 'v === 6'],
  ['this', 'any', 'this', 'v === this'],
];

const members: readonly (readonly [string, (parameter: string, test: string) => string, string])[] = [
  ['a method', (parameter, check) => `m(${parameter}): boolean { return ${check}; }`, 'String(new A().m())'],
  ['an async method', (parameter, check) => `async m(${parameter}): Promise.<boolean> { return ${check}; }`, "new A().m().then((r) => { globalThis.settled = String(r); }); ''"],
  ['a generator method', (parameter, check) => `*m(${parameter}): Generator.<boolean, void, void> { yield ${check}; }`, 'String([...new A().m()][0])'],
  ['a setter', (parameter, check) => `r: any; set m(${parameter}) { this.r = ${check}; }`, 'const a = new A(); a.m = undefined; String(a.r)'],
  ['a method of a generic class', (parameter, check) => `t: T | null = null; m(${parameter}): boolean { return ${check}; }`, 'String(new A.<string>().m())'],
];
for (const [name, member, call] of members) {
  test.each(defaults)(`${name} has %s for a default`, async (_what, type, initializer, check) => {
    const source = `${helpers}class A${name.includes('generic') ? '<T: type>' : ''} extends Base { #own: uint8 = 4; ${member(`v: ${type} = ${initializer}`, check)} } ${call};`;
    expect(name.includes('async') ? await settledAfterJobs(source) : evaluated(source)).toBe('true');
  });
}

test.each(defaults.filter(([, , initializer]) => !/this|super/.test(initializer)))('a constructor and a static method have %s for a default', (_what, type, initializer, check) => {
  expect(evaluated(`${helpers}class A { r: any; constructor(v: ${type} = ${initializer}) { this.r = ${check}; } } String(new A().r);`)).toBe('true');
  expect(evaluated(`${helpers}class A { static m(v: ${type} = ${initializer}): boolean { return ${check}; } } String(A.m());`)).toBe('true');
  expect(evaluated(`${helpers}class A { other(): void { } } partial class A { m(v: ${type} = ${initializer}): boolean { return ${check}; } } String(new A().m());`)).toBe('true');
});

test('a constructor reads new.target in a default', () => {
  expect(evaluated('class A { r: any; constructor(v: any = new.target) { this.r = v === A; } } String(new A().r);')).toBe('true');
});

test('a method without types keeps its defaults, whatever the checker works out', () => {
  expect(evaluated('class Query { where(filter = {}) { this.filter = filter; return this; } } const q = new Query(); String(q.where() === q) + String(q.filter === q.where().filter);')).toBe('truefalse');
  expect(evaluated('const one: uint8 = 1; class Query { filter: any; where(filter = {}) { this.filter = filter; return this; } } typeof new Query().where().filter;')).toBe('object');
});

test('each call has a value of its own', () => {
  expect(evaluated('class A { m(a: any = {}): any { return a; } } const a = new A(); String(a.m() === a.m());')).toBe('false');
  expect(evaluated('class A { m(a: { x: uint8 } = { x: 1 }): uint8 { a.x += 1; return a.x; } } const a = new A(); String(a.m()) + a.m();')).toBe('22');
  expect(evaluated(`${helpers}class A { m(a: uint8 = next()): uint8 { return a; } } const a = new A(); String(a.m()) + a.m(9) + a.m() + count;`)).toBe('1922');
});

test('a default throws at the call, and only where the argument is left out', () => {
  const source = "class A { m(a: uint8 = fail()): uint8 { return a; } } function fail(): uint8 { throw new RangeError('at the call'); } const a = new A(); ";
  expect(evaluated(`${source}String(a.m(3));`)).toBe('3');
  expectThrown(`${source}a.m();`, 'at the call');
});

test('the method that runs supplies the default', () => {
  const classes = 'class A { m(a: uint8 = 3): uint8 { return a; } } class B extends A { m(a: uint8 = 5): uint8 { return a; } } ';
  expect(evaluated(`${classes}const a: A = new B(); String(a.m()) + new A().m();`)).toBe('53');
});

test('a wrong default is refused where it is written', () => {
  for (const parameter of ['a: uint8 = 500', "a: uint8 = 'x'", 'a: [].<uint8> = [300]', 'a: { x: uint8 } = {}', 'a: string = this']) {
    expectStaticTypeError(`class A { m(${parameter}): void { } }`);
    expectStaticTypeError(`class A { static m(${parameter}): void { } }`);
  }
});

test('a conversion picks its constructor without running a default', () => {
  const ran = "let ran = ''; class Meters { v: uint8; constructor(v: uint8 = (ran += 'd', 1)) { this.v = v; } } ";
  expect(evaluated(`${ran}const m = (5 := Meters); String(m.v) + ran;`)).toBe('5');
});

test('a default of a type is shared, so it is a constant that copies', () => {
  for (const [initializer, type] of [['{}', 'any'], ['[]', '[].<uint8>'], ['() => 1', 'any'], ['Math.random()', 'number']]) {
    expectStaticTypeError(`type F = (a: ${type} = ${initializer}) => void;`);
    expectStaticTypeError(`interface I { n(a: ${type} = ${initializer}): void; }`);
    expectStaticTypeError(`abstract class A { abstract m(a: ${type} = ${initializer}): void; }`);
  }
  // It is read by the call, for a function that may have none.
  expect(evaluated('abstract class A { abstract m(a: uint8 = 3): uint8; } class B extends A { m(a: uint8 = 5): uint8 { return a; } } const a: A = new B(); String(a.m());')).toBe('3');
});

describe('a call through an interface supplies the default that it declares', () => {
  const log = 'interface Log { write(text: string, level: uint8 = 1): string; } function say(log: Log) { return log.write("ready"); } ';
  const asks = 'class Asks implements Log { write(text: string, level: uint8): string { return level + text; } } ';
  test.each([
    ['to a method that needs the argument', `${log}${asks}say(new Asks());`, '1ready'],
    ['to a method with a default of its own', `${log}class Own implements Log { write(text: string, level: uint8 = 9): string { return level + text; } } say(new Own());`, '1ready'],
    ['to a method where it is optional', `${log}class May implements Log { write(text: string, level?: uint8): string { return level + text; } } say(new May());`, '1ready'],
    ['to an object literal', `${log}say({ write(text: string, level: uint8) { return level + text; } });`, '1ready'],
    ['not where the argument is given', `${log}${asks}const log: Log = new Asks(); log.write('ready', 4);`, '4ready'],
    ['by a named argument past it', `interface Area { of(w: uint8 = 3, h: uint8): uint8; } class Box implements Area { of(w: uint8, h: uint8): uint8 { return w * h; } }
      const area: Area = new Box(); String(area.of(h: 4));`, '12'],
    ['behind a spread', `${log}${asks}function pass(log: Log, xs: any) { return log.write(...xs); } pass(new Asks(), ['a']) + pass(new Asks(), ['b', 2]);`, '1a2b'],
    ['on an optional chain', `${log}${asks}function may(log: Log | null) { return log?.write('ready'); } may(new Asks());`, '1ready'],
    ['of a generic interface', `interface Put<T: type> { put(v: T, at: uint8 = 1): uint8; } class Slots implements Put.<string> { put(v: string, at: uint8): uint8 { return at; } }
      const slots: Put.<string> = new Slots(); String(slots.put('a'));`, '1'],
  ])('%s', (_, src, answer) => {
    expect(evaluated(src)).toBe(answer);
  });

  test('a call of the class itself uses the parameters of the class', () => {
    expectStaticTypeError(`${log}${asks}new Asks().write('ready');`);
    expect(evaluated(`${log}class Own implements Log { write(text: string, level: uint8 = 9): string { return level + text; } } new Own().write('ready');`)).toBe('9ready');
  });
});

test('no default of a type reads the call or the class around it', () => {
  for (const initializer of ['new.target', 'this', 'this.#v', 'super.k']) {
    for (const use of [`type F = (a: any = ${initializer}) => void;`, `type T = [any = ${initializer}];`, `type O = { a: any = ${initializer} };`, `enum E { A = ${initializer} }`]) {
      expectStaticTypeError(`class Base { } class C extends Base { #v = 1; m() { ${use} } } new C().m();`);
    }
  }
  // A function in it has a receiver of its own.
  expect(evaluated('type T = [uint8 = ({ n: 2, m() { return this.n; } }).m()]; const t: T = []; String(t[0]);')).toBe('2');
});

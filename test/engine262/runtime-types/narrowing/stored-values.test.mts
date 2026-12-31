import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

// A store says what a place holds afterwards (#sec-narrowing-flow): what the
// value is once it is converted to the type of the place. A built-in returns
// what its own specification says, and a value of any says nothing. Where the
// place can answer with a getter, or the built-in can have been replaced, the
// fact types the place and proves nothing.

const D = 'class Logger { name: string = "log"; } function load(): [].<uint8> { return [1, 2]; } async function fetched(): Promise.<[].<uint8>, any> { return [3]; } ';
const places: [name: string, make: (type: string, body: (v: string) => string, result: string) => string][] = [
  ['a variable', (type, body, result) => `let v: ${type} = null; function f(): ${result} { ${body('v')} }`],
  ['a local variable', (type, body, result) => `function f(given: ${type} = null): ${result} { let v: ${type} = given; ${body('v')} }`],
  ['a member of a class', (type, body, result) => `class C { v: ${type} = null; f(): ${result} { ${body('this.v')} } } const f = () => new C().f();`],
  ['a private member', (type, body, result) => `class C { #v: ${type} = null; f(): ${result} { ${body('this.#v')} } } const f = () => new C().f();`],
  ['a member of an object type', (type, body, result) => `const o: { v: ${type} } = { v: null }; function f(): ${result} { ${body('o.v')} }`],
  ['a member of an interface', (type, body, result) => `interface I { v: ${type}; } class C implements I { v: ${type} = null; } const o: I = new C(); function f(): ${result} { ${body('o.v')} }`],
  ['an accessor', (type, body, result) => `class C { h: ${type} = null; get v(): ${type} { return this.h; } set v(x: ${type}) { this.h = x; } f(): ${result} { ${body('this.v')} } } const f = () => new C().f();`],
];
const values: [name: string, type: string, value: string][] = [
  ['the result of a call', '[].<uint8>', 'load()'], ['an array literal', '[].<uint8>', '[1, 2]'], ['an empty array literal', '[].<uint8>', '[]'], ['a new object', 'Logger', 'new Logger()'],
  ['a new built-in object', 'Map.<string, uint8>', 'new Map()'], ['a written number', 'uint8', '1'], ['a string', 'string', "'a'"], ['a function', '(() => uint8)', '() => 1'],
];
test.each(places)('a value stored in %s is what it holds', (_, make) => {
  for (const [name, type, value] of values) {
    for (const store of ['if ($ === null) { $ = VALUE; } return $;', '$ ??= VALUE; return $;', 'return $ ??= VALUE;', '$ = VALUE; const x = $; return x;', '$ ||= VALUE; return $;']) {
      if (store.includes('||=') && !/Logger|Map|load|\[/.test(value)) continue;
      const source = `${D}${make(`${type} | null`, (v) => store.replaceAll('$', v).replace('VALUE', value), type)} 'loads';`;
      expect(ok(source), `${name}: ${store}`).toBe(true);
    }
  }
});

test.each([
  ['the first value of a variable', 'function f(): uint8 { let x: [].<uint8> | null = [7]; return x[0]; } String(f());', '7'],
  ['a new object as the first value', `${D}function f(): string { let x: Logger | null = new Logger(); return x.name; } f();`, 'log'],
  ['the value of the assignment, in a const', `${D}class C { rows: [].<uint8> | null = null; f(): string { const r = this.rows ??= load(); return String(r.length); } } new C().f();`, '2'],
  ['the value of the assignment, as an argument', `${D}function count(r: [].<uint8>): string { return String(r.length); } class C { rows: [].<uint8> | null = null; f(): string { return count(this.rows ??= load()); } } new C().f();`, '2'],
  ['a value with an await', `${D}class C { rows: [].<uint8> | null = null; async f(): Promise.<[].<uint8>, any> { if (this.rows === null) { this.rows = await fetched(); } return this.rows; } } new C().f(); 'ran';`, 'ran'],
  ['a value read from another member', `${D}class C { a: Logger = new Logger(); b: Logger | null = null; f(): string { this.b = this.a; return this.b.name; } } new C().f();`, 'log'],
  ['the default of a parameter', 'function f(i: uint8 | undefined = 2): uint8 { return i; } String(f()) + f(5);', '25'],
  ['the default of a nullable parameter, for undefined alone', 'function f(i: uint8 | null | undefined = 2): string { return i === null ? "null" : String(i + 1); } f(null) + f() + f(5);', 'null36'],
])('and so: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test.each([
  ['a value that may be null itself', `${D}function maybe(): Logger | null { return null; } class C { log: Logger | null = null; f(): string { this.log = maybe(); return this.log.name; } }`],
  ['a value whose expression replaces the object', `${D}class B { log: Logger | null = null; } class C { b: B = new B(); make(): Logger { this.b = new B(); return new Logger(); } f(): string { this.b.log = this.make(); return this.b.log.name; } }`],
  ['a value of any', 'function f(x: any): uint8 { let s: string | null = JSON.parse(x); return s.length > 0 ? 1 : 0; }'],
  ['a wrong use after the store', `${D}class C { log: Logger | null = null; f(): void { this.log ??= new Logger(); const n: uint8 = this.log.name; } }`],
  ['the type of a getter that is not that of its setter', 'class C { get v(): string | null { return null; } set v(x: string | uint8 | null) { } f(): uint8 { this.v = 1; return this.v; } }'],
  ['a wrong default', 'function f(i: uint8 | undefined = "a"): uint8 { return i; }'],
])('but it says no more than that: %s', (_, source) => expectStaticTypeError(source));

// -- the results of plain built-ins ---------------------------------------------------------------
const builtins: [type: string, calls: string[]][] = [
  ['string', ['String(x)', 's.trim()', 's.slice(1)', 's.toUpperCase()', "s.replace('a', 'b')", 's.padStart(3)', "'a'.repeat(2)", 'n.toFixed(1)', 'k.toString()', "xs.join('-')", 'new Date(0).toISOString()', 'JSON.stringify(xs)']],
  ['number', ['Number(s)', 'Math.max(n, 2)', 'Math.floor(n)', 's.charCodeAt(0)', 'parseInt(s)', 'Number.parseFloat(s)', 'new Date(0).getTime()', 'Date.UTC(2020)']],
  ['boolean', ['Boolean(x)', "s.includes('a')", 's.startsWith(s)', 'isNaN(n)', 'Number.isInteger(n)', 'xs.some((q) => true)', '/a/.test(s)', 'Object.isFrozen(xs)', "Reflect.has(xs, 'a')"]],
  ['[].<uint8>', ['xs.slice(1)', 'xs.filter((q) => true)', 'xs.concat(xs)', 'xs.toSorted()', 'xs.toReversed()']],
  ['[].<string>', ["s.split('')", 'Object.keys(xs)']],
  ['bigint', ['BigInt(1)', 'BigInt.asIntN(8, 1n)']],
];
test.each(builtins)('the result of a built-in types the place that takes it: %s', (type, calls) => {
  const parameters = 'x: any, s: string, n: number, k: uint8, xs: [].<uint8>';
  for (const call of calls) {
    expect(ok(`class C { v: ${type} | null = null; f(${parameters}): ${type} { this.v ??= ${call}; return this.v; } } 'loads';`), call).toBe(true);
    expect(ok(`function f(${parameters}): ${type} { let v: ${type} | null = null; v = ${call}; return v; } 'loads';`), call).toBe(true);
    // It proves nothing: a later test is no dead code.
    if (!/^(parseInt|Number\.|Math)/.test(call)) expect(ok(`function f(${parameters}): void { let v: ${type} | null = ${call}; if (v !== null) { } } 'loads';`), call).toBe(true);
  }
});
test.each([
  ['a result that may be undefined', "function f(s: string): string { let v: string | undefined = s.at(0); return v; }"],
  ['a result that may be null', "function f(s: string): [].<string> { let v: [].<string> | null = s.match(/a/); return v; }"],
  ['a function of the program with that name', "function f(x: any): string { const String = (v: any): any => null; let v: string | null = String(x); return v; }"],
])('and no more than its specification says: %s', (_, source) => expectStaticTypeError(source));

// -- what a program hides behind a getter or a replaced built-in ---------------------------------------
test.each([
  ['a result', 'function f(p: { v: string | null }): string { p.v = "a"; return p.v; } '],
  ['a const', 'function f(p: { v: string | null }): void { p.v = "a"; const s: string = p.v; } '],
  ['an argument', 'function take(s: string): void { } function f(p: { v: string | null }): void { p.v = "a"; take(p.v); } '],
])('a getter that lies is stopped at %s', (_, source) => {
  expectThrownKind(`${source} const o: any = { get v() { return null; }, set v(x) { } }; f(o);`, 'TypeError');
});
test('and a replaced built-in is too, whatever the place', () => {
  const replace = "const S: any = globalThis.String; S.prototype['tr' + 'im'] = function () { return null; }; ";
  expectThrownKind(`function f(s: string, u: string | null): string { let v: string | null = u; v ??= s.trim(); return v; } ${replace} f('a', null);`, 'TypeError');
  expectThrownKind(`class C { v: string | null = null; f(s: string): string { this.v = s.trim(); return this.v; } } ${replace} new C().f('a');`, 'TypeError');
});
test('nor does either make a later test dead', () => {
  expect(ok('function f(p: { v: string | null }): string { p.v = "a"; if (p.v === null) { return "null"; } return p.v; } "loads";')).toBe(true);
  expectStaticTypeError('class C { v: string | null = null; f(): string { this.v = "a"; if (this.v === null) { return "null"; } return this.v; } }');
});

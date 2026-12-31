import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

// A union offers a function literal its function members, as it offers an object
// literal its alternatives (#sec-contextual-types). A single one gives the
// literal its signature. Of several, the one whose parameters and result the
// literal accepts does, and a parameter on which they agree has that type.

const F = '((x: uint8, y: string) => string)';
const literals: [name: string, literal: string][] = [
  ['an arrow function', '(x, y) => y.trim() + x'], ['a block', '(x, y) => { const n: uint8 = x; return y.trim() + n; }'],
  ['a function expression', 'function (x, y) { return y.trim() + x; }'], ['written parameters', '(x: uint8, y: string) => y + x'], ['a written result', '(x, y): string => y.trim() + x'], ['fewer parameters', '(x) => String(x + 1)'],
];
const wrong: [name: string, literal: string][] = [
  ['a wrong use of a parameter', '(x, y) => { const s: symbol = x; return y; }'], ['a wrong result', '(x, y) => 1'], ['a wrong store to a parameter', "(x, y) => { x = 'a'; return y; }"],
];
const positions: [name: string, make: (type: string, literal: string) => string][] = [
  ['a variable', (type, literal) => `const f: ${type} = ${literal};`],
  ['an assignment', (type, literal) => `let f: ${type} = null; f = ${literal};`],
  ['an argument', (type, literal) => `function take(f: ${type}): void { } take(${literal});`],
  ['the default of a parameter', (type, literal) => `function g(f: ${type} = ${literal}): void { }`],
  ['a result', (type, literal) => `function g(): ${type} { return ${literal}; }`],
  ['a field', (type, literal) => `class C { f: ${type} = ${literal}; }`],
  ['a store to a member', (type, literal) => `class C { f: ${type} = null; } new C().f = ${literal};`],
  ['a member of an object literal', (type, literal) => `const o: { f: ${type} } = { f: ${literal} };`],
  ['an element', (type, literal) => `const xs: [].<${type}> = [${literal}];`],
  ['an alias', (type, literal) => `type Handler = ${type}; const f: Handler = ${literal};`],
];
test.each(positions)('a function literal at %s that takes null too has the types of its signature', (_, make) => {
  for (const nullish of ['null', 'undefined | null']) {
    for (const [name, literal] of literals) expect(ok(`${make(`${F} | ${nullish}`, literal)} 'loads';`), name).toBe(true);
    for (const [name, literal] of wrong) expect(ok(`${make(`${F} | ${nullish}`, literal)} 'loads';`), name).toBe(false);
  }
});

test.each([
  ['a written number', 'let f: (() => uint8) | null = () => 1; String(f());', '1'],
  ['an array', 'let f: (() => [].<uint8>) | null = () => [1, 2]; String(f().length);', '2'],
  ['an object', 'let f: (() => { v: uint8 }) | null = () => ({ v: 3 }); String(f().v);', '3'],
  ['an async function', "let f: ((s: string) => Promise.<string, any>) | null = async (s) => s.trim(); 'ran';", 'ran'],
  ['the arguments, at each call', 'let f: ((x: uint8) => uint8) | null = (x) => x; const g: any = f; String(g(7));', '7'],
])('and its result takes the wanted type: %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test('a call from code without types converts its arguments, as without the null', () => {
  for (const type of ['(x: uint8) => void', '((x: uint8) => void) | null']) expectThrownKind(`let f: ${type} = (x) => { }; const g: any = f; g(300);`, 'RangeError');
});

// -- several function members -------------------------------------------------------------------
const same = 'type U = ((x: uint8) => uint8) | ((x: uint8) => string); ';
const other = 'type U = ((x: uint8) => uint8) | ((x: string) => string); ';
test.each([
  ['a parameter on which they agree', `${same}const f: U = (x) => x; const g: U = (x) => 'a' + (x + 1); f(1) + g(2);`, '1a3'],
  ['the one that the body fits', `${other}const f: U = (x) => x.trim(); const g: any = f; g(' a ');`, 'a'],
  ['whichever is written first', "type U = ((x: string) => string) | ((x: uint8) => uint8); const f: U = (x) => { const n: uint8 = x; return n; }; const g: any = f; String(g(4));", '4'],
  ['the one with enough parameters', "type U = ((x: uint8) => void) | ((x: string, y: string) => void); let out: string = ''; const f: U = (x, y) => { out = y.trim(); }; const g: any = f; g('a', ' b '); out;", 'b'],
  ['a written parameter', `${other}const f: U = (x: string) => x.trim(); const g: any = f; g(' a ');`, 'a'],
  ['no parameter at all', "type U = ((x: uint8) => void) | ((x: string) => void); const f: U = () => { }; 'ran';", 'ran'],
  ['the narrowest of two numeric results', 'type U = (() => uint16) | (() => uint8); const f: U = () => 1; String(f());', '1'],
  // As a method of an object literal, a body that is fine under each stays accepted.
  ['a body that fits each of them', "type U = ((x: uint8) => void) | ((x: string) => void); const f: U = (x) => { }; 'ran';", 'ran'],
])('of several function members, a literal takes %s', (_, source, value) => expect(evaluated(source)).toBe(value));

test.each([
  ['a wrong use of the parameter they share', `${same}const f: U = (x) => { const s: symbol = x; return x; };`],
  ['a result of none of them', `${other}const f: U = (x) => true;`],
  ['a body that fits none of them', `${other}const f: U = (x) => { const b: boolean = x; return x; };`],
  ['the result of another member than the parameter', `${other}const f: U = (x: string) => 1;`],
])('and is refused for %s', (_, source) => expectStaticTypeError(source));

test('a method of an object literal follows the same rule', () => {
  expect(ok(`${other}const o: { m: U } = { m: (x) => x.trim() }; 'loads';`)).toBe(true);
  expectStaticTypeError(`${other}const o: { m: U } = { m: (x) => { const b: boolean = x; return x; } };`);
});

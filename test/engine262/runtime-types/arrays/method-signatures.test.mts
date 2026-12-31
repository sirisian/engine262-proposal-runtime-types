import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, expectThrownKind, observeScript } from '../harness.mts';

/**
 * #sec-intrinsic-array-contracts: the type of an array gives its methods their
 * signatures, wherever the code stands and whatever the element type is. A
 * signature so given is no proof, since other code can replace the method.
 */
const User = 'interface User { name: string; boss: User | null; age: uint8 } ';
const Point = 'class Point { x: uint8 = 1; name: string = "p"; } ';
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
/** Where a use of `xs` stands: at the top level, in a function, on a member, and after a call of unknown code. */
const places = (type: string, use: string): string[] => [
  `function f(xs: ${type}): any { ${use} }`,
  `class Holder { xs: ${type}; constructor(xs: ${type}) { this.xs = xs; } m(): any { ${use.replaceAll('xs.', 'this.xs.')} } }`,
  `function f(xs: ${type}, unknown: any): any { unknown(); ${use} }`,
  `const f = (xs: ${type}): any => { ${use} };`,
];

test.each([
  ['push', 'xs.push(300);', "xs.push('a');"],
  ['unshift', 'xs.unshift(300);', "xs.unshift('a');"],
  ['splice', 'xs.splice(0, 1, 300);', "xs.splice(0, 1, 'a');"],
  ['fill', 'xs.fill(300);', "xs.fill('a');"],
  ['with', 'xs.with(0, 300);', "xs.with(0, 'a');"],
  ['toSpliced', 'xs.toSpliced(0, 1, 300);', "xs.toSpliced(0, 1, 'a');"],
  ['includes', 'xs.includes(300);', "xs.includes('a');"],
  ['indexOf', 'xs.indexOf(300);', "xs.indexOf('a');"],
])('an argument of %s is judged by the element type in every place', (_, range, kind) => {
  for (const source of [...places('[].<uint8>', range), ...places('[].<uint8>', kind)]) expectStaticTypeError(source);
});

test.each(['map', 'filter', 'forEach', 'find', 'findIndex', 'findLast', 'findLastIndex', 'some', 'every', 'flatMap'])('the callback of %s has the element, a Number and the array', (method) => {
  for (const [declaration, type, wrong] of [
    ['', '[].<uint8>', 'const s: string = x;'],
    [User, '[].<User>', 'const s: string = x.age;'],
    [User, '[].<User>', 'x.boss.name;'],
    [Point, '[].<Point>', 'const s: string = x.x;'],
  ] as const) {
    for (const source of places(type, `xs.${method}((x) => { ${wrong} return 1; });`)) expectStaticTypeError(declaration + source);
    for (const source of places(type, `xs.${method}((x, i) => { const s: string = i; return 1; });`)) expectStaticTypeError(declaration + source);
    for (const source of places(type, `xs.${method}((x, i, all) => { const n: number = i; const l: number = all.length; return 1; });`)) accepted(declaration + source);
  }
});

test.each(['sort', 'toSorted'])('the callback of %s has two elements', (method) => {
  for (const source of places('[].<User>', `xs.${method}((a, b) => a.boss.age - b.age);`)) expectStaticTypeError(User + source);
  for (const source of places('[].<User>', `xs.${method}((a, b) => (a.age < b.age ? -1 : 1));`)) accepted(User + source);
});

test.each(['reduce', 'reduceRight'])('the callback of %s has the accumulator and the element', (method) => {
  for (const source of places('[].<User>', `xs.${method}((sum, x) => sum + x.boss.age, 0);`)) expectStaticTypeError(User + source);
  for (const source of places('[].<User>', `xs.${method}((sum, x) => sum + String(x.age), '');`)) accepted(User + source);
});

test('a result has the types of the method, so that a chain keeps them', () => {
  for (const call of ['filter((x) => x.age > 3)', 'slice(1)', 'toSorted((a, b) => 0)', 'toReversed()', 'splice(0, 1)', 'concat([])']) {
    for (const source of places('[].<User>', `const r = xs.${call}; const s: string = r[0].age;`)) expectStaticTypeError(User + source);
    for (const source of places('[].<User>', `xs.${call}.map((x) => x.boss.name);`)) expectStaticTypeError(User + source);
    for (const source of places('[].<User>', `return xs.${call}.map((x) => x.name);`)) accepted(User + source);
  }
  expectStaticTypeError(`${User}function f(xs: [].<User>): any { const names = xs.map((x) => x.name); const n: uint8 = names[0]; }`);
});

test('an array of arrays takes an array for an element', () => {
  expect(evaluated('function f(xs: [].<[].<uint8>>): any { xs.push([2, 3]); xs.unshift([0]); xs.splice(0, 0, [9]); return xs; } String(f([[1]]));')).toBe('9,0,1,2,3');
  expectStaticTypeError('function f(xs: [].<[].<uint8>>): any { xs.push(4); }');
  expectStaticTypeError('function f(xs: [].<[].<uint8>>): any { xs.push([300]); }');
});

test('concat joins an array, a window and a written number', () => {
  expect(evaluated('function f(xs: [].<uint8>): any { const b: [].<uint8> = xs.concat([2, 3]); const c: [].<uint8> = b.concat(4); return c; } String(f([1]));')).toBe('1,2,3,4');
  expect(evaluated('function f(xs: [].<uint8>): any { const four: uint8 = 4; return xs.concat(4)[1] === four; } String(f([1]));')).toBe('true');
  expect(evaluated('function f(xs: [].<uint8>): any { const b: [].<uint8> = xs.concat(xs.window(0, 1)); return b; } String(f([1, 2]));')).toBe('1,2,1');
  expectStaticTypeError("function f(xs: [].<uint8>): any { const b: [].<uint8> = xs.concat('x'); }");
  expectStaticTypeError('function f(xs: [].<uint8>): any { const b: [].<uint8> = xs.concat(300); }');
});

test('a method that the source text replaces has no signature', () => {
  for (const replace of [
    "xs.includes = function (x) { return 'maybe'; };",
    "xs['includes'] = function (x) { return 'maybe'; };",
    "Object.defineProperty(xs, 'includes', { value: function (x) { return 'maybe'; } });",
    "Object.assign(xs, { includes(x) { return 'maybe'; } });",
    "Reflect.set(xs, 'includes', function (x) { return 'maybe'; });",
    "Array.prototype.includes = function (x) { return 'maybe'; };",
    "Object.defineProperty(Array.prototype, 'includes', { value: function (x) { return 'maybe'; } });",
  ]) accepted(`function f(xs: [].<uint8>): any { ${replace} const s: string = xs.includes('a'); return s; } f([1]);`);
  // A member of something that is no array replaces nothing of an array.
  expectStaticTypeError("class Cache { includes: any = null; reset(): void { this.includes = null; } } function f(xs: [].<uint8>): any { xs.includes('a'); }");
  expectStaticTypeError("const options = { includes: null }; options.includes = 1; function f(xs: [].<uint8>): any { xs.includes('a'); }");
});

test('nor has one that an earlier script replaced', () => {
  expect(evaluatedSequence([
    "Array.prototype.map = function () { return 'mine'; };",
    'function f(xs: [].<uint8>): any { const s: string = xs.map(3); return s; } f([1]);',
  ])).toBe('mine');
});

test('a wrong value of a replaced method is stopped at its use', () => {
  const uses = "function count(xs: [].<uint8>): any { const kept: [].<uint8> = xs.filter((x) => true); return kept; } function first(xs: [].<uint8>): any { const n: uint8 = xs.find((x) => true) ?? 0; return n; } function names(xs: [].<uint8>): [].<string> { return xs.map((x) => 'a'); } ";
  expect(evaluated(`${uses} String(count([1])) + String(first([1])) + String(names([1]));`)).toBe('11a');
  for (const [name, call] of [['filter', 'count([1]);'], ['find', 'first([1]);'], ['map', 'names([1]);']]) {
    const run = (source: string): string => evaluatedSequence([uses, `Array.prototype.${name} = function () { return Symbol('mine'); };`, source]);
    expect(run(`try { ${call} 'passed'; } catch (error) { error.name; }`), name).toBe('TypeError');
  }
});

test('a signature calls no test dead', () => {
  accepted('function f(xs: [].<uint8>): any { const r = xs.filter((x) => true); if (typeof r === "string") return 1; if (r === null) return 2; return 3; }');
  accepted('function f(xs: [].<uint8>): any { return typeof xs.map((x) => x) === "string"; }');
});

test('a method kept under a name of its own is no element', () => {
  expect(evaluated("function f(xs: [].<uint8>): any { xs['add'] = xs.push; xs['add'](2); return xs; } String(f([1]));")).toBe('1,2');
  expect(evaluated("function f(xs: [].<uint8>): any { xs['label'] = 'x'; return xs['label'] + xs.label; } f([1]);")).toBe('xx');
});

test('code without types is judged by none of this', () => {
  expect(evaluated("function make(): [].<uint8> { return [1]; } function f() { try { make().push('a'); } catch (error) { return error.name; } } f();")).toBe('TypeError');
  expectThrownKind("function make(): [].<uint8> { return [1]; } function f() { make().map((x) => x.y.z); } f();", 'TypeError');
});

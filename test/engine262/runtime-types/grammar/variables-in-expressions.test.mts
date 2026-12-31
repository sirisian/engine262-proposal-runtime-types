import { expect, test } from 'vitest';
import { evaluated, expectEarlyError, settledAfterJobs } from '../harness.mts';

/** #sec-expression-variables: a `var` in a block of a `do` expression or of an arm of a `match` belongs to the code around the expression. */
const forms: readonly (readonly [string, (statements: string, value: string) => string])[] = [
  ['do', (statements, value) => `do { ${statements} ${value}; }`],
  ['match', (statements, value) => `match (String(1)) { when 'x': 0; default: { ${statements} ${value}; } }`],
  ['a nested do', (statements, value) => `do { (do { ${statements} ${value}; }); }`],
  ['an if in a do', (statements, value) => `do { if (true) { ${statements} } else { } ${value}; }`],
];

for (const [name, form] of forms) {
  test.each([
    ['sloppy mode code', ''],
    ['strict mode code', '"use strict"; '],
    ['checked code', 'const one: uint8 = 1; '],
  ])(`${name}: the function around it has the variable, in %s`, (_mode, prefix) => {
    const block = form("var b = 'b';", 'b');
    expect(evaluated(`${prefix}function f() { const r = ${block}; return r + b; } f() + typeof b;`)).toBe('bbundefined');
    expect(evaluated(`${prefix}function f() { const before = typeof b; const r = ${block}; return before + b; } f();`)).toBe('undefinedb');
    expect(evaluated(`${prefix}const f = () => ${block}; f() + typeof b;`)).toBe('bundefined');
    expect(evaluated(`${prefix}function* g() { yield ${block}; yield b; } [...g()].join('') + typeof b;`)).toBe('bbundefined');
    expect(evaluated(`${prefix}class C { m() { const r = ${block}; return r + b; } } new C().m() + typeof b;`)).toBe('bbundefined');
    expect(evaluated(`${prefix}class C { x = ${block}; } new C().x + new C().x + typeof b;`)).toBe('bbundefined');
    expect(evaluated(`${prefix}class C { static x = ${block}; } C.x + typeof b;`)).toBe('bundefined');
    expect(evaluated(`${prefix}class C { static x = ''; static { C.x = ${block} + b; } } C.x + typeof b;`)).toBe('bbundefined');
    expect(evaluated(`${prefix}function f() { class C { [${block}] = 1; } return b + new C().b; } f() + typeof b;`)).toBe('b1undefined');
    expect(evaluated(`${prefix}function f() { class C extends (${form('var B = class { y = 2; };', 'B')}) { } return typeof B + new C().y; } f();`)).toBe('function2');
    expect(evaluated(`${prefix}const r = ${block}; r + b;`)).toBe('bb');
    expect(evaluated(`${prefix}function f() { const r = ${form('for (var i = 0, s = ""; i < 3; i++) s += i; for (var k of [4]) s += k; for (var p in { q: 1 }) s += p;', 's')}; return r + i + k + p; } f();`)).toBe('0124q34q');
  });

  test(`${name}: one name is one variable, whatever block declares it`, () => {
    const block = form('var b;', 'b');
    expect(evaluated(`function f() { var b = 'x'; return ${block}; } f();`)).toBe('x');
    expect(evaluated(`function f(b) { return ${block}; } f('p');`)).toBe('p');
    expect(evaluated(`function f() { const g = () => b; const r = ${form("var b = 'c';", 'b')}; return g(); } f();`)).toBe('c');
  });

  test(`${name}: a var does not cross a lexical declaration`, () => {
    expectEarlyError(`function f() { let b = 1; return ${form('var b = 2;', 'b')}; }`, 'SyntaxError');
    expectEarlyError(`function f() { { const b = 1; (${form('var b = 2;', 'b')}); } }`, 'SyntaxError');
    expectEarlyError(`function f() { { const b = 1; { for (var b of [1]) { } } } }`, 'SyntaxError');
  });

  test(`${name}: a parameter has no body to declare it in`, () => {
    const block = form('var b = 2;', 'b');
    expectEarlyError(`function f(a = ${block}) { return a; }`, 'SyntaxError');
    expectEarlyError(`const f = (a = ${block}) => a;`, 'SyntaxError');
    expectEarlyError(`class C { m({ a = ${block} }) { return a; } }`, 'SyntaxError');
    // An arrow function in the default is a body of its own.
    expect(evaluated(`function f(a = () => ${block}) { return a() + typeof b; } f();`)).toBe('2undefined');
  });
}

test('a yield and an await keep the variable', async () => {
  expect(evaluated("function* g() { const x = do { var b = yield 1; b; }; yield x + b; } const it = g(); it.next(); it.next('q').value;")).toBe('qq');
  expect(await settledAfterJobs('async function f() { const x = do { var b = await 3; b; }; return x + b; } f().then((x) => { globalThis.settled = x; });')).toBe('6');
});

test('a do * has a body of its own', () => {
  expect(evaluated('function f() { const it = do * { var b = 2; yield b; }; return [...it].join() + typeof b; } f();')).toBe('2undefined');
});

test('direct eval declares the variable where it runs', () => {
  expect(evaluated("eval('const r = do { var b = 7; b; }; r') + b;")).toBe('14');
  expect(evaluated("function f() { eval('(do { var b = 7; b; });'); return b; } f() + typeof b;")).toBe('7undefined');
});

test('a constant block keeps its variables to itself', () => {
  const sum = 'constant { var s = 0; for (var i = 0; i < 4; i++) s += i; s; }';
  expect(evaluated(`function f() { return ${sum}; } String(f()) + f() + typeof s + typeof i;`)).toBe('66undefinedundefined');
  expect(evaluated(`"use strict"; function f() { const r = ${sum}; return r + typeof s; } f() + f();`)).toBe('6undefined6undefined');
  expect(evaluated('function f() { var s = "outer"; const r = constant { var s = 1; s; }; return s + r; } f() + f();')).toBe('outer1outer1');
  expect(evaluated('function f() { return constant { var s = 1; s; } + constant { var s = 2; s; }; } String(f());')).toBe('3');
  expect(evaluated('function f() { return constant { const g = () => t; var t = 5; g(); }; } String(f()) + typeof t;')).toBe('5undefined');
});

test('a var cannot reuse a name that a pattern binds around it', () => {
  for (const source of [
    'if (v is let a) { var a = 2; }',
    'if (v is let a) var a = 2;',
    'if (!(v is let a)) { } else { var a = 2; }',
    'if (v is { x: let a }) { for (var a = 0; a < 2; a++) { } }',
    'if (v is [let a, ...let b]) { { var b; } }',
    'while (v is let a) { var a = 2; break; }',
    'for (; v is let a;) { var a = 2; break; }',
    'for (let i = 0; v is let a; do { var a = 1; a; }) { break; }',
    'return (v is let a) && do { var a = 2; a; };',
    'return !(v is let a) || do { var a = 2; a; };',
    'return (v is let a) ? do { var a = 2; a; } : 0;',
    'return match (v) { when let a: { var a = 2; a; } };',
    'return match (v) { when const a: { var a = 2; a; } };',
    'return match (v) { when { x: let a }: { var a = 2; a; } default: 0; };',
    'return match (v) { when let a if (do { var a = 1; a; }): a; default: 0; };',
  ]) expectEarlyError(`function f(v) { ${source} }`, 'SyntaxError');
  // One of a function inside is another variable, and a lexical declaration in a block shadows the name.
  expect(evaluated('function f(v) { if (v is let a) { (() => { var a = 2; })(); return a; } } String(f(1));')).toBe('1');
  expect(evaluated('function f(v) { if (v is let a) { let a = 2; return a; } } String(f(1));')).toBe('2');
  expect(evaluated('function f(v) { return match (v) { when let a: { let a = 2; a; } }; } String(f(1));')).toBe('2');
  // A `var` that the pattern stands inside is one that it shadows.
  expect(evaluated('function f(v) { var a = 5; if (v is let a) { v = a; } return v + a; } String(f(1));')).toBe('6');
});

test('one test cannot bind a name twice', () => {
  expectEarlyError('function f(v, w) { if ((v is let a) && (w is let a)) { return a; } }', 'SyntaxError');
  expectEarlyError('function f(v, w) { return (v is let a) && (w is let a) && a; }', 'SyntaxError');
  // One of two alternatives matches, and an inner test shadows.
  expect(evaluated('function f(v) { return (v is { x: let a } or { y: let a }) ? a : 0; } String(f({ y: 3 }));')).toBe('3');
  expect(evaluated('function f(v, w) { if (v is let a) { if (w is let a) { return a; } } } String(f(1, 2));')).toBe('2');
});

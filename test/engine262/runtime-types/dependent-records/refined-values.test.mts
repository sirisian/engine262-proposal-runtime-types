import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-where-clauses: a value of a refinement of a type whose values cannot
 * change is a value of that type, so a test of it is judged as the same test
 * of any value of the type, and leaves it a value of the refinement. What the
 * clauses rule out besides is not read in a body: a specialization or a caller
 * decides that at run time.
 */
const SMALL = 'type Small = uint8 where this < 10; function g(s: Small) { return s; } ';
const refused = (source: string, rule = 'rt-impossible-test'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

test('a refined number is tested as the number it is', () => {
  expect(evaluated(`${SMALL}function f(x: Small) { if (x === 7) { return 'seven'; } return 'other'; } f(7) + f(3);`)).toBe('sevenother');
  expect(evaluated(`${SMALL}function f(x: Small) { return x ? 'some' : 'none'; } f(7) + f(0);`)).toBe('somenone');
  expect(evaluated(`${SMALL}function f(x: Small, y: Small) { return x === y; } String(f(7, 7)) + String(f(7, 3));`)).toBe('truefalse');
  expect(evaluated(`${SMALL}function f(x: Small) { switch (x) { case 7: return 'seven'; default: return 'other'; } } f(7) + f(3);`)).toBe('sevenother');
  expect(evaluated(`${SMALL}function f(x: Small) { return match (x) { when 7: 'seven'; default: 'other'; }; } f(7) + f(3);`)).toBe('sevenother');
  expect(evaluated(`${SMALL}function f(x: Small) { return x is 7; } String(f(7)) + String(f(3));`)).toBe('truefalse');
  expect(evaluated(`${SMALL}function f(x: Small) { return typeof x === 'number'; } String(f(7));`)).toBe('true');
});

test('a literal beside a refined value takes the type that the refinement refines', () => {
  for (const [base, literal] of [
    ['uint8', '3'], ['int64', '3'], ['number', '3'], ['float16', '3'], ['float128', '3'], ['decimal64', '3'], ['rational64', '3'], ['complex64', '3'], ['bigint', '3n'],
  ] as const) {
    // A value reaches the refinement through `any`, which every type can.
    const held = `type S = ${base} where this !== ${literal === '3n' ? '100n' : '100'}; const d: ${base} = ${literal}; const a: any = d; const s: S = a; `;
    const each = (x: string, three: string, four: string): string => `[${x} is ${three}, ${x} is ${four}, match (${x}) { when ${three}: 'three'; default: 'other'; }]`;
    expect(evaluated(`${held}String([s === 3, s === 4, (() => { switch (s) { case 4: return 'four'; case 3: return 'three'; default: return 'other'; } })()]);`), base).toBe('true,false,three');
    expect(evaluated(`${held}String(${each('s', '3', '4')});`), base).toBe('true,false,three');
    expect(evaluated(`${held}const o: { v: S } = { v: s }; String(${each('o', '{ v: 3 }', '{ v: 4 }')});`), base).toBe('true,false,three');
    expect(evaluated(`${held}type P = { v: S, w: uint8 } where this.w > 1; type Q = P where this.w < 9; const q: Q = { v: s, w: 5 }; String(${each('q', '{ v: 3 }', '{ v: 4 }')});`), base).toBe('true,false,three');
  }
  expect(evaluated('class K { v: uint8 = 3; } type A = K where this.v < 9; const a: any = new K(); const x: A = a; String([x is { v: 3 }, x is { v: 4 }]);')).toBe('true,false');
  expect(evaluated('type P = [uint8, uint8] where this[0] < 9; type Q = P where this[1] < 9; const p: [uint8, uint8] = [3, 4]; const a: any = p; const q: Q = a; String([q is [3, 4], q is [4, 3]]);')).toBe('true,false');
  refused(`${SMALL}function f(x: Small) { return match (x) { when 300: 1; default: 2; }; }`, 'rt-numeric-range');
});

test('a test no value of the refined type can pass is refused still', () => {
  for (const [declared, base, clause, test_] of [
    ['', 'uint8', 'this < 10', "x === 'a'"],
    ['', 'uint8', 'this < 10', "typeof x === 'string'"],
    ['', 'uint8', 'this < 10', 'x is string'],
    ['', 'string', "this !== ''", 'x is uint8'],
    ['enum E { a, b, c } ', 'E', 'this !== E.a', "x === 'a'"],
    ['', '{ v: uint8 }', 'this.v < 10', 'x === null'],
  ] as const) {
    const observed = observeScript(`${declared}type A = ${base} where ${clause}; function f(x: A) { if (${test_}) {} }`);
    expect(observed, test_).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  }
});

test('a test leaves a value a value of the refinement', () => {
  for (const [declared, base, clause, tests] of [
    ['', 'uint8', 'this < 10', ['x === 7', 'x !== 7', 'x > 5', 'x >= 5 && x <= 7', 'x', '!x', 'x is 7', '!(x is 7)', 'x === y']],
    ['', 'number', 'this < 10', ['x === 7', 'x === x', 'x !== x', 'x > 5', 'x', 'Number.isInteger(x)', 'Number.isNaN(x)']],
    ['', 'string', "this !== ''", ["x === 'a'", "x !== ''", "x > 'b'", 'x', 'x.length > 3', "x is 'a'"]],
    ['', 'bigint', 'this > 3n', ['x === 7n', 'x > 5n', 'x']],
    ['', 'boolean', 'this !== false', ['x', 'x === true', 'x !== true']],
    ['', "'a' | 'b' | 'c'", "this !== 'a'", ["x === 'b'", "x !== 'b'", "x === 'b' || x === 'c'", "x is 'b'"]],
    ['', 'uint8 | null', 'this !== 3', ['x === null', 'x !== null', 'x > 5', 'x === null || x < 9', 'x is uint8', 'x']],
    ['', 'uint8 | string', 'this !== 3', ['x is string', "typeof x === 'string'", "typeof x === 'number' && x > 5", 'x === 5', "x === 'q'"]],
    ['enum E { a, b, c } ', 'E', 'this !== E.a', ['x === E.b', 'x !== E.b', 'x < E.c', 'x is E.b']],
  ] as const) {
    for (const written of tests) {
      accepted(`${declared}type A = ${base} where ${clause}; function g(a: A) {} function f(x: A, y: A) { if (${written}) { g(x); } else { g(x); } g(x); const z: ${base} = x; }`);
    }
  }
});

test('a union that has a refinement is divided by a test as its members are', () => {
  expect(evaluated(`${SMALL}function f(x: Small | string) { if (x is uint8) { return g(x) + (1 := uint8); } return x.length; } String(f((3 := uint8) := Small)) + String(f('abc'));`)).toBe('43');
  accepted(`${SMALL}function f(x: Small | null) { if (x !== null) { g(x); const y: uint8 = x; } }`);
  accepted(`${SMALL}function f(x: Small | string) { if (typeof x === 'string') { x.length; } else { g(x); } }`);
  refused(`${SMALL}function f(x: Small | string) { if (typeof x === 'string') { g(x); } }`, 'rt-assignability');
});

test('an enumerator that a type names is the value it has', () => {
  const letters = 'enum E { a, b, c } type Late = E where this !== E.a; ';
  for (const of of ['E', 'Late']) {
    accepted(`${letters}function f(x: ${of}) { if (x is E.b) { const y: E.b = x; } else if (x is E.c) { const z: E.c = x; } }`);
    refused(`${letters}function f(x: ${of}) { if (x is E.b) { if (x is E.c) {} } }`);
  }
  expect(evaluated(`${letters}function f(x: E) { if (x is E.b) { return 'b'; } return 'other'; } f(E.b) + f(E.c);`)).toBe('bother');
});

test('a clause that tests a value for a refinement can hold', () => {
  for (const [base, clause] of [['uint8', 'this < 10'], ['number', 'this === 3'], ['bigint', 'this > 3n'], ['string', "this !== ''"], ['decimal128', 'this > 1'], ['boolean', 'this === true']] as const) {
    accepted(`type A = ${base} where ${clause}; function f(x: ${base}) where (x is A) {}`);
    accepted(`type A = ${base} where ${clause}; type B = ${base} where this is A;`);
  }
  expect(evaluated('type Small = uint8 where this < 10; function f(x: uint8) where (x is Small) { return x; } String(f(3));')).toBe('3');
});

test('an intersection with the refined type is the refinement', () => {
  accepted(`${SMALL}type Both = Small & uint8; function f(x: Both) { if (x === 3) { g(x); } }`);
  refused(`${SMALL}type None = Small & string;`, 'rt-empty-intersection');
});

test('a comparison of refined numbers is a comparison of numbers', () => {
  expect(evaluated('type Big = bigint where this > 3n; function f(x: Big) { return x === 7; } String(f(7n));')).toBe('true');
  expect(evaluated('type D = float64 where this > 1; function f(x: D) { return x === 2.5; } String(f(2.5));')).toBe('true');
});

test('a value found to be one constant is judged as that constant', () => {
  const verdict = (source: string): string => {
    const observed = observeScript(source);
    const value = observed.completion.Value as { properties?: Iterable<[{ stringValue?(): string }, { Value?: { stringValue?(): string } }]> } | undefined;
    let message = '';
    for (const [key, descriptor] of value?.properties ?? []) if (key?.stringValue?.() === 'message') message = descriptor?.Value?.stringValue?.() ?? '';
    return observed.completion.Type === 'normal' ? 'accepted' : /can never (succeed|fail)|always .*"(truthy|falsy)"/.exec(message)?.slice(1).find(Boolean) ?? observed.diagnostic?.rule ?? message;
  };
  const verdicts = new Set<string>();
  // The clause says nothing of what is tested, so the refinement and the type it refines are judged alike.
  for (const [base, clause, constant, tests] of [
    ['uint8', 'this !== 9', '3', ['x === 3', 'x !== 3', 'x === 4', 'x is 3', '!(x is 3)', 'x is 4', 'x < 3', 'x <= 3', 'x > 3', 'x is 1..<5', 'x is 4..<6', 'x', '!x', "typeof x === 'number'", 'x is uint8', 'x % 2 === 0']],
    ['string', "this !== 'zz'", "'ab'", ["x === 'ab'", "x !== 'ab'", "x === 'b'", "x is 'ab'", "!(x is 'ab')", 'x.length === 2', 'x.length !== 2', 'x.length < 2', 'x.length <= 2', 'x.length > 2', 'x.length is 1..<3', "x < 'b'", 'x', "x[0] === 'a'", "x[1] === 'c'", 'x is string', "x.startsWith('a')"]],
    ["('a' | 'ab' | 'zz')", "this !== 'zz'", "'ab'", ["x === 'a'", "x is 'a'", 'x.length === 1', 'x.length < 2']],
  ] as const) {
    for (const found of [`x === ${constant}`, `x is ${constant}`]) {
      for (const written of tests) {
        for (const form of [(type: string) => `function f(x: ${type}) { if (${found}) { if (${written}) { } } }`, (type: string) => `function f(x: ${type}) where ${found} where (${written}) {}`]) {
          const plain = verdict(form(base));
          verdicts.add(plain);
          expect(verdict(`type S = ${base} where ${clause}; ${form('S')}`), form('S')).toBe(plain);
        }
      }
    }
  }
  expect([...verdicts].sort()).toEqual(['accepted', 'fail', 'succeed', 'truthy']);
});

test('a constant that an earlier test left out is left out for each form of the test', () => {
  const large = 'type Large = uint8 where this > 1; ';
  for (const first of ['x !== 3', '!(x is 3)']) {
    for (const second of ['x === 3', 'x is 3']) {
      refused(`${large}function f(x: Large) { if (${first}) { if (${second}) { } } }`);
      refused(`${large}function f(x: Large) where ${first} where ${second} {}`);
      accepted(`${large}function f(x: Large) { if (${first}) { if (${second.replace('3', '4')}) { } } }`);
    }
  }
  // A clause of the refinement leaves it out as well.
  for (const [base, clause, constant, other] of [['uint8', 'this !== 3', '3', '4'], ['string', "this !== 'zz'", "'zz'", "'z'"]] as const) {
    refused(`type S = ${base} where ${clause}; function f(x: S) where x is ${constant} {}`);
    refused(`type S = ${base} where ${clause}; function f(x: S) where x !== ${constant} {}`);
    accepted(`type S = ${base} where ${clause}; function f(x: S) where x is ${other} {}`);
  }
});

test('the length of a value is that of each alternative a test or a refinement leaves', () => {
  const few = "type Few = ('a' | 'b' | 'ab' | 'abc') where this !== 'abc'; ";
  accepted(`${few}function f(x: Few) where x.length === 1 {}`);
  accepted(`${few}function f(x: Few) where x.length === 2 {}`);
  accepted(`${few}function f(x: Few) where x.length === 1 where x === 'b' {}`);
  refused(`${few}function f(x: Few) where x.length === 3 {}`);
  refused(`${few}function f(x: Few) where x.length === 1 where x === 'ab' {}`);
  refused("type One = ('a' | 'b' | 'ab') where this.length === 1; type Two = One where this === 'ab';");
  accepted("type One = ('a' | 'b' | 'ab') where this.length === 1; type B = One where this === 'b';");
  expect(evaluated(`${few}function f(x: Few) { if (x !== 'ab') { if (x.length === 1) { return x[0]; } } return 'other'; } f('b') + f('ab');`)).toBe('bother');
  // Alternatives that no object type gives a member, refined or not.
  for (const type of ['string | [].<uint8>', 'S | T', 'S | [].<uint8>']) {
    const declared = "type S = string where this !== 'zz'; type T = string where this !== 'z'; ";
    accepted(`${declared}function f(x: ${type}) { if (x.length === 1) { } }`);
    accepted(`${declared}function f(x: ${type}) where x.length === 1 {}`);
    refused(`${declared}function f(x: ${type}) where x.length === 1 where x.length === 2 {}`);
  }
  expect(evaluated('function f(x: string | [].<uint8>) { return x.length === 1 ? 1 : 0; } const l: [].<uint8> = [5]; String([f(l), f(\'a\'), f(\'ab\')]);')).toBe('1,1,0');
});

test('a primitive found within a refinement of a mixed union is read as that primitive', () => {
  const mixed = 'type Mixed = (string | [].<uint8>) where this.length !== 77; ';
  refused(`${mixed}function f(x: Mixed) { if (typeof x === 'string') { if (x === 'ab') { if (x.length === 1) { } } } }`);
  refused(`${mixed}function f(x: Mixed) where typeof x === 'string' && x === 'ab' where x.length === 1 {}`);
  accepted(`${mixed}function f(x: Mixed) where typeof x === 'string' && x.length < 3 where x.length === 1 {}`);
  expect(evaluated(`${mixed}function f(x: Mixed) { return typeof x === 'string' ? x.length : 9; } const l: [].<uint8> = [5]; const a: any = l; const s: any = 'ab'; String([f(s), f(a)]);`)).toBe('2,9');
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-checked-contracts and #sec-generic-where: a result contract is judged at
 * its declaration with `return` read at the effective result - the declared
 * type, a generator's return type, an async function's fulfilled type - so a
 * contract no result satisfies, or every result satisfies, is refused there
 * rather than at every return.
 */

const refused = (source: string, rule: string): void => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};

test('a result contract no result satisfies is refused at the declaration', () => {
  refused('function f(x: uint8): uint8 where return > 300 { return x; }', 'rt-numeric-range');
  refused('function f(x: uint8): uint8 where return > 10 where return < 5 { return x; }', 'rt-impossible-test');
  refused('function f(x: string): string where return is uint8 { return x; }', 'rt-impossible-test');
});

test('an unannotated function\'s contract reads its inferred result', () => {
  refused('function f(x: uint8) where return > 300 { return x; }', 'rt-numeric-range');
  expect(evaluated('function f(x: uint8) where return > 10 { return x; } String(f(20));')).toBe('20');
});

test('a result contract every result satisfies is refused', () => {
  refused('function f(x: uint8): uint8 where return >= 0 { return x; }', 'rt-impossible-test');
});

test('a clause reads the result as the clauses before it have narrowed it', () => {
  const accepted = (source: string): void => expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
  for (const [declared, result, first, last, neighbour] of [
    ['', "{ k: 'a', v: uint8 } | { k: 'b', w: uint8 }", "PLACE.k === 'a'", "PLACE.k === 'b'", 'PLACE.v > 3'],
    ['', 'uint8 | string', 'PLACE is string', 'PLACE is uint8', 'PLACE.length > 3'],
    ['', '{ v: uint8, w: uint8 }', 'PLACE is { v: 3 }', 'PLACE.v === 4', 'PLACE.w === 4'],
    ['', 'uint8', '!Object.is(PLACE, 3)', 'PLACE === 3', 'PLACE === 4'],
    ['enum E { a, b, c } ', 'E', 'PLACE > E.a', 'PLACE === E.a', 'PLACE === E.b'],
    ['class C { v: uint8 = 3; } ', 'C', 'PLACE is { v: 3 }', 'PLACE.v === 4', 'PLACE is { v: uint8 }'],
  ] as const) {
    const at = (clause: string, place: string) => clause.replaceAll('PLACE', place);
    for (const [form, place] of [
      [(clauses: string) => `interface I { m(x: ${result}): void ${clauses}; }`, 'x'],
      [(clauses: string) => `interface I { m(): ${result} ${clauses}; }`, 'return'],
      [(clauses: string) => `function f(x: ${result}): ${result} ${clauses} { return x; }`, 'return'],
    ] as const) {
      refused(`${declared}${form(`where ${at(first, place)} where ${at(last, place)}`)}`, 'rt-impossible-test');
      accepted(`${declared}${form(`where ${at(first, place)} where ${at(neighbour, place)}`)}`);
    }
  }
});

test('the effective result is read for methods, generators and async functions', () => {
  refused('class K { m(x: uint8): uint8 where return > 300 { return x; } }', 'rt-numeric-range');
  refused('function* g(x: uint8): Generator.<uint8, uint8, void> where return > 300 { return x; }', 'rt-numeric-range');
  refused('async function f(x: uint8): Promise.<uint8> where return > 300 { return x; }', 'rt-numeric-range');
});

test('satisfiable result contracts are unchanged', () => {
  expect(evaluated('function f(x: uint8): uint8 where return > 10 { return x; } String(f(20));')).toBe('20');
  expect(evaluated('function h(i: uint32): uint32 where return > i { return i + 1; } String(h(5));')).toBe('6');
  refused('function g(): void where return > 10 {}', 'rt-return-contract');
});

test('an open generic input defers only result predicates that read that input', () => {
  const source = 'function score<N:uint8>():uint8 where return>N{return 4;}'
    + 'function run(fn){let a,b;try{a=fn.<2>();}catch(e){a=e.name;}try{b=fn.<5>();}catch(e){b=e.name;}return [a,b].join("/");}';
  expect(evaluated(source + 'run(score);')).toBe('4/TypeError');
  refused('function score<N:uint8>():uint8 where return>2{return 1;}', 'rt-return-contract');
});

test('a known result still needs its receiver and a closed result still fails early', () => {
  const source = 'let log="";class B{score():uint8 where return>this.floor{return 4;}}const f=B.prototype.score;'
    + 'function run(n:uint8){const r:any={get floor():uint8{log+="g";return n;}};try{return f.call(r);}catch(e){return e.name;}}';
  expect(evaluated(source + '[run(2),run(5),log].join("/");')).toBe('4/TypeError/gg');
  refused('class B{score():uint8 where return>2{return 1;}}', 'rt-return-contract');
});

test('a clause of an async method or a generator reads the result alone', () => {
  const accepted = (source: string): void => expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
  for (const [head, type] of [['async m', 'Promise.<uint8>'], ['*m', 'Generator.<uint8, uint8, void>'], ['async *m', 'AsyncGenerator.<uint8, uint8, void>']] as const) {
    for (const holder of [(method: string) => `class C { ${method} }`, (method: string) => `class C { static ${method} }`, (method: string) => `const o = { ${method} };`]) {
      const method = (clauses: string): string => holder(`${head}(v: uint8): ${type} where ${clauses} { return v; }`);
      // Neither is a test of the promise or the generator, which is equal to no number.
      accepted(method('return === 3'));
      accepted(method('return !== 3'));
      refused(method('return is uint8'), 'rt-impossible-test');
      refused(method('return === 3 where return !== 3'), 'rt-impossible-test');
    }
  }
});

test('a clause that tests the bare result narrows it', () => {
  const pair = (type: string, first: string, second: string): string => `function f(x: ${type}): ${type} where ${first} where ${second} { return x; }`;
  for (const type of ['boolean', 'uint8', 'string', 'uint8 | null']) {
    refused(pair(type, 'return', '!return'), 'rt-constant-condition');
    refused(pair(type, '!return', 'return'), 'rt-constant-condition');
    refused(pair(type, 'return', 'return'), 'rt-constant-condition');
  }
  refused(pair('uint8', 'return', 'return === 0'), 'rt-impossible-test');
  refused(pair('string', '!return', "return === 'a'"), 'rt-impossible-test');
  expect(evaluated(`${pair('uint8 | null', 'return', 'return > 3')} String(f(5));`)).toBe('5');
});

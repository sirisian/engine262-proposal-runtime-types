import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-proved-library-operations: an operation of the library is checked where
 * nothing in the source text can have replaced it. A `where` clause replaces
 * nothing where it stands, whatever it reads: a call runs that of a function,
 * and that of a type can store to nothing that outlives it
 * (#sec-iscompiletimeevaluable).
 */
const refused = (source: string, rule = 'rt-assignability'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const runs = (source: string, result = 'ran'): void => {
  expect(evaluated(source), source).toBe(result);
};
const PUSH = 'const xs: [].<uint8> = [5]; ';
const CLAUSES: Record<string, string> = {
  'that reads this': 'type A = uint8 where this < 10; ',
  'that reads a member': 'type A = { n: uint8 } where this.n < 10; ',
  'that reads a type parameter': 'type A<N: uint8> = uint8 where N > 3; ',
  'that reads a parameter': 'function f(x: { n: uint8 }): void where x.n > 10 {} ',
  'that reads a result': 'function f(x: uint8): uint8 where return > 0 { return 1; } ',
  'that calls a function': 'function big(n: uint8): boolean { return n > 10; } function f(x: uint8): void where big(x) {} ',
};

test('a clause anywhere in the text leaves the checks of the library as they are', () => {
  refused(`${PUSH}xs.push(300);`);
  for (const [name, clause] of Object.entries(CLAUSES)) {
    refused(`${clause}${PUSH}xs.push(300);`);
    expect(evaluated(`${clause}${PUSH}xs.push(6); String(xs.length);`), name).toBe('2');
  }
});

test('a refined element is checked at the boundary of each operation', () => {
  const S = 'type Small = uint8 where this < 10; const xs: [].<Small> = [5]; ';
  for (const [operation, value] of [['xs.push', 'xs.push(20)'], ['xs.unshift', 'xs.unshift(20)'], ['xs.fill', 'xs.fill(20)'], ['xs.with', 'xs.with(0, 20)'], ['xs.splice', 'xs.splice(0, 1, 20)']]) {
    refused(`${S}${value};`);
    expect(evaluated(`${S}${value.replace('20', '7')}; 'ran';`), operation).toBe('ran');
  }
  refused("type Small = uint8 where this < 10; const m = new Map.<string, Small>(); m.set('a', 20);");
  refused('type Small = uint8 where this < 10; const s = new Set.<Small>([5, 20]);');
  runs("type Small = uint8 where this < 10; const s = new Set.<Small>([5]); s.add(7); 'ran';");
});

test('a program that replaces an operation has it checked when it runs', () => {
  runs("type A = uint8 where this < 10; const p: any = Array.prototype; p.push = function (): string { return 'other'; }; const xs: [].<uint8> = [5]; const ys: any = xs; ys.push(300);", 'other');
  runs(`function f(x: uint8): void where (Array.prototype.push = function (): string { return 'other'; }, true) {} ${PUSH}f(1); xs.push(300); 'ran';`);
  runs(`function f(p: any): void where Reflect.set(p, 'push', function (): string { return 'other'; }) {} ${PUSH}f(Array.prototype); xs.push(300); 'ran';`);
});

/** #sec-type-references: a generic alias that is not applied is no type, so asking for one evaluates nothing. */
test('a clause that calls a function of the program is evaluated for the arguments of an application', () => {
  const ALLOWED = 'const least: uint32 = 1; function allowed(n: uint32): boolean { return n >= least; } type I<N: uint32> = uint32 where allowed(N); ';
  runs(`${ALLOWED}let a: I.<2> = 1; 'ran';`);
  runs(`${ALLOWED}const T = I.<2>; 'ran';`);
  runs(`${ALLOWED}${PUSH}xs.push(6); let a: I.<2> = 1; 'ran';`);
});

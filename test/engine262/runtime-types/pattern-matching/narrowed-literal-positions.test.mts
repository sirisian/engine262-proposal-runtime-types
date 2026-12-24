import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-pattern-static-semantics: a numeric literal pattern takes the numeric
 * type of its position, also where earlier tests have left the position some
 * values of that type, and where `null` or a value that is no number may stand
 * beside them. An enumerator pattern covers the enumerator that it names.
 */
const impossible = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', completion: { Type: 'throw' } });
};

test('a literal pattern matches a value that an equality has left', () => {
  for (const [type, own, other] of [['rational64', '2.25', '1'], ['rational.<bigint>', '2.25', '1'], ['complex128', '2.25', '1'], ['decimal64', '2.25', '1'], ['float128', '2.25', '1'],
    ['bigint', '3n', '1n'], ['bigint', '-3n', '1n'], ['bigint', '9007199254740993n', '9007199254740992n'], ['uint64', '9007199254740993', '9007199254740992']]) {
    const written = own.replace('n', '');
    expect(evaluated(`function f(x: ${type}) { if (x === ${own} || x === ${other}) { return match (x) { when ${written}: 'own'; default: 'other'; }; } return 'none'; }
      function g(x: ${type}) { if (x === ${own} || x === ${other}) { return x is ${written} ? 'own' : 'other'; } return 'none'; }
      [f(${own}), f(${other}), g(${own}), g(${other}), f(${own} + ${other})].join();`), `${type} ${own}`).toBe('own,other,own,other,none');
  }
  for (const type of ['rational64', 'complex128', 'decimal64']) {
    expect(evaluated(`function f(x: ${type}) { if (x === 2.25) { return x is 2.25 or 0 ? 'own' : 'missed'; } return 'other'; } [f(2.25), f(1)].join();`), type).toBe('own,other');
  }
  expect(evaluated('function f(x: bigint) { if (x === 3n) { return x is 3; } return false; } [f(3n), f(1n)].join();')).toBe('true,false');
});

test('a Number pattern beside BigInts is the integer that it denotes', () => {
  expect(evaluated('function f(x: 1n | 2n) { return match (x) { when 1: "one"; default: "two"; }; } [f(1n), f(2n)].join();')).toBe('one,two');
  impossible('function f(x: 1n | 2n) { return match (x) { when 3: 1; default: 2; }; }');
  expect(evaluated('function f(x: bigint) where x === 3n where match (x) { when 3: true; default: false; } { return x; } String(f(3n));')).toBe('3');
});

test('a rational beside another member of a union is compared with a literal', () => {
  expect(evaluated('function f(x: rational64 | null) { if (x === 1.5) return "own"; if (x === 0) return "zero"; return "other"; } [f(1.5), f(0), f(null), f(1)].join();')).toBe('own,zero,other,other');
  expect(evaluated('function f(x: rational64 | string) { return x === 0.1 ? "own" : "other"; } [f(0.1), f(0.2), f("0.1")].join();')).toBe('own,other,other');
  expect(evaluated('function f(x: uint8 | rational64) { return x === 1.5 ? "own" : "other"; } [f(1.5), f(1 := uint8)].join();')).toBe('own,other');
  impossible('function f(x: rational64 | null) { if (x === 1.5) { if (x === 2.5) { return 1; } } return 0; }');
  impossible('function f(x: rational64 | null) where x > 1.5 where x === 0 {}');
  impossible('function f(x: rational64 | null) where x === 1.5 where x === null {}');
});

test('a match covers the enumerators that an exclusion has left', () => {
  for (const E of ['enum E { a = 1, b = 5, c = 9 }', 'enum E: float32 { a = 0.1, b = 0.2, c = 0.7 }', 'enum E: decimal64 { a = 0.1, b = 0.2, c = 0.7 }', "enum E: string { a = 'x', b = 'y', c = 'z' }"]) {
    expect(evaluated(`${E} function f(x: E): string { if (x !== E.b) { return match (x) { when E.a: 'a'; when E.c: 'c'; }; } return 'b'; } [f(E.a), f(E.b), f(E.c)].join();`), E).toBe('a,b,c');
    impossible(`${E} function f(x: E): string { if (x !== E.b) { return match (x) { when E.a: 'a'; }; } return 'b'; }`);
    expect(evaluated(`${E} function f(x: E) where x !== E.b where match (x) { when E.a: true; when E.c: false; } { return 'a'; } f(E.a);`), E).toBe('a');
  }
});

test('an enumerator can be a part of a pattern after an exclusion', () => {
  const E = 'enum E { a = 1, b = 5, c = 9, d = 12 } ';
  expect(evaluated(`${E}function f(x: E): boolean { if (x !== E.b) { return x is not E.a and not E.c; } return true; } [f(E.a), f(E.b), f(E.c), f(E.d)].join();`)).toBe('false,true,false,true');
  impossible(`${E}function f(x: E) where x !== E.b where (x is not E.a and not E.c) where x !== E.d {}`);
  impossible(`${E}function f(x: E) where x !== E.b where x !== E.d where (x is not E.a and not E.c) {}`);
  impossible(`${E}function f(x: E) where x !== E.b where (x is E.a or E.c or E.d) {}`);
  // A String is the enumerator that has its value.
  const S = "enum S: string { a = 'z', b = 'm', c = 'c', d = 'q' } ";
  expect(evaluated(`${S}function f(x: S): boolean { if (x is S.c) { return true; } return x is not S.a and not 'q'; } [f(S.a), f(S.b), f(S.c), f(S.d)].join();`)).toBe('false,true,true,false');
  impossible(`${S}function f(x: S) where x !== S.c where (x is not S.a and not 'q') where x !== S.b {}`);
});

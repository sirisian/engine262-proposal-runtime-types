import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-enums: an enumerator is a value of the type that underlies its enum. A
 * literal initializer is that type's value nearest to what is written, or
 * exactly that, so an enumerator that a test names is the one that an earlier
 * test has left, also where no Number is its value.
 */
const impossible = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', completion: { Type: 'throw' } });
};
const types = ['float16', 'float32', 'float64', 'float128', 'decimal32', 'decimal64', 'decimal128', 'number'];
const E = (type: string): string => `enum E: ${type} { a = 0.1, b = 0.2, c = 0.7, d = 0.9 } `;

test('a test names an enumerator that an earlier test has left', () => {
  for (const type of types) {
    expect(evaluated(`${E(type)}function f(x: E) { if (x === E.a) return 'a'; if (x is E.b) return 'b'; return match (x) { when E.c: 'c'; default: 'd'; }; }
      function g(x: E) { if (x !== E.d) { if (x is not E.a and not E.b) return 'c'; return 'a or b'; } return 'd'; }
      String([E.a, E.b, E.c, E.d].map((x: E) => f(x) + ' ' + g(x)));`), type).toBe('a a or b,b a or b,c c,d d');
  }
});

test('the clauses of a sequence read enumerators in the order of the enum', () => {
  for (const type of [...types, 'rational64']) {
    impossible(`${E(type)}function f(x: E) where x > E.a where x < E.c where x !== E.b { return x; }`);
    impossible(`${E(type)}function f(x: E) where x is not E.d where x > E.b where x !== E.c { return x; }`);
    expect(observeScript(`${E(type)}function f(x: E) where x > E.a where x < E.d where x !== E.b { return x; }`), type).toMatchObject({ completion: { Type: 'normal' } });
    expect(observeScript(`${E(type)}function f(x: E, y: E) where if (E.a == x) { y == x } where (x is E.c || x is E.b) { return x; }`), type).toMatchObject({ completion: { Type: 'normal' } });
  }
});

test('an enumerator is a constant of the type that underlies its enum', () => {
  for (const type of [...types, 'rational64']) {
    impossible(`${E(type)}function f(x: ${type}) where x < E.a where x >= 0.1 { return x; }`);
    impossible(`${E(type)}function f(x: ${type}) where x is E.b..=E.c where x > 0.7 { return x; }`);
    expect(observeScript(`${E(type)}function f(x: ${type}) where x >= E.a where x <= 0.1 { return x; }`), type).toMatchObject({ completion: { Type: 'normal' } });
  }
  impossible("enum E: string { a = 'x', b = 'c' } function f(x: string) where x < E.b where x > 'd' { return x; }");
  // One of another numeric type is no value of this one.
  expect(observeScript('enum E: int32 { a = 5 } function f(x: uint8) where x < 5 where x !== E.a { return x; }')).toMatchObject({ completion: { Type: 'normal' } });
});

test('a float literal is one value however a test names it', () => {
  for (const type of ['float16', 'float32']) {
    expect(evaluated(`function f(x: ${type}) { if (x === 0.2 || x === 0.7) { if (x is 0.2) return 1; return 2; } return 0; } String([f(0.2), f(0.7), f(0.5)]);`), type).toBe('1,2,0');
    expect(evaluated(`function f(x: ${type}) { if (x is 0.2 or 0.7) { if (x === 0.2) return 1; return 2; } return 0; } String([f(0.2), f(0.7), f(0.5)]);`), type).toBe('1,2,0');
    impossible(`function f(x: ${type}) where x > 0.2 where x is 0.2 { return x; }`);
    expect(observeScript(`function f(x: ${type}) where x >= 0.2 where x is 0.2 { return x; }`), type).toMatchObject({ completion: { Type: 'normal' } });
  }
});

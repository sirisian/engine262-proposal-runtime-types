import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: a place that is an operand of `&&`, `||` or `!` is a
 * test of its truth, and one that the clauses before settle makes the other
 * operand unreachable, or the whole predicate a test that decides nothing.
 */
const refused = (source: string, rule: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(evaluated(`${source} 'accepted';`)).toBe('accepted');
};

test('an operand that the truth of a place keeps from evaluation is refused', () => {
  refused('function f(x: uint8, y: uint8) where y > 3 where (!y && x < 9) {}', 'rt-unreachable-operand');
  refused('function f(x: uint8, y: uint8) where y > 3 where (y || x < 9) {}', 'rt-unreachable-operand');
  refused("function f(x: uint8, y: string) where y >= 'a' where (!y && x < 9) {}", 'rt-unreachable-operand');
  refused('function f(x: uint8, y: uint8 | null) where y === null where (y && x < 9) {}', 'rt-unreachable-operand');
  accepted('function f(x: uint8, y: uint8) where y > 3 where (y && x < 9) {}');
  accepted('function f(x: uint8, y: uint8) where y > 3 where (!y || x < 9) {}');
  accepted('function f(x: uint8, y: uint8 | null) where y !== 3 where (!y && x < 9) {}');
});

test('an operand that a comparison keeps from evaluation has the comparison refused', () => {
  refused('function f(x: uint8, y: uint8) where y > 3 where (y <= 3 && x < 9) {}', 'rt-impossible-test');
  refused('function f(x: uint8, y: uint8) where y > 3 where (y > 2 || x < 9) {}', 'rt-impossible-test');
});

test('an operand narrows the ones after it', () => {
  refused('function f(x: uint8) where (x > 5 && x < 5) {}', 'rt-impossible-test');
  refused('function f(x: uint8) where (x > 5 || x < 6) {}', 'rt-impossible-test');
  refused('function f(x: uint8, y: uint8) where (x < y && y < 1) {}', 'rt-impossible-test');
  accepted('function f(x: uint8) where (x > 5 || x < 3) {}');
});

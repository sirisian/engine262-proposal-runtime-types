import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow, #sec-pattern-static-semantics: within a clause sequence
 * a clause of a `match`, and each part of a pattern, is a test of the values
 * that the clauses before have left. One that can match none of them is an
 * error, as the comparison that asks the same is.
 */
const refused = (source: string, part: string): void => {
  const observed = observeScript(source);
  expect(observed, source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-impossible-test' } });
  const value = observed.completion.Value as { properties?: Iterable<[{ stringValue?(): string }, { Value?: { stringValue?(): string } }]> } | undefined;
  const message = [...value?.properties ?? []].find(([key]) => key?.stringValue?.() === 'message')?.[1]?.Value?.stringValue?.();
  expect(message, source).toContain(`"${part}" test can never succeed`);
};
const accepted = (source: string): void => {
  expect(evaluated(`${source} 'accepted';`)).toBe('accepted');
};

test('a clause of a match that can match nothing left is refused', () => {
  refused('function f(x: uint8) where x > 5 where match (x) { when 3: false; default: true; } {}', '3');
  refused('function f(x: uint8) where x > 5 where match (x) { when 7: true; when 3..=5: false; default: true; } {}', '3..=5');
  refused("function f(x: string) where x > 'm' where match (x) { when 'c': false; default: true; } {}", "'c'");
  refused('function f(x: decimal64) where x < 0.5 where match (x) { when 0.5 or 0.7: false; default: true; } {}', '0.5 or 0.7');
  refused('enum E: uint8 { a = 1, b = 5, c = 9 } function f(x: uint8) where x > E.b where match (x) { when ..=5: false; default: true; } {}', '..=5');
  refused('function f<N: uint8>() where N > 5 where match (N) { when 3: false; default: true; } {}', '3');
  accepted('function f(x: uint8) where x > 5 where match (x) { when 7: false; default: true; } {}');
  accepted('function f(x: uint8) where x > 5 where match (x) { when 7: true; when 3..=9: false; default: true; } {}');
});

test('a clause of a match is judged by what the ones before it have left', () => {
  refused('function f(x: uint8) where match (x) { when 0..=5: true; when 3: false; default: true; } {}', '3');
  refused('function f(x: float32) where match (x) { when 0.1..: true; when 0.2: false; default: true; } {}', '0.2');
  accepted('function f(x: uint8) where match (x) { when 0..=5: true; when 3..=6: false; default: true; } {}');
  // A guard may refuse what its pattern matches.
  accepted('function f(x: uint8, y: uint8) where match (x) { when 0..=5 if (y > 3): true; when 3: false; default: true; } {}');
});

test('a part of a pattern that can match nothing left is refused', () => {
  refused('function f(x: uint8) where x > 5 where (x is 3 or 7) {}', '3');
  refused('function f(x: uint8) where x > 5 where (x is 7 or 3) {}', '3');
  refused('function f(x: uint8) where x > 5 where (x is not 3 and not 7) {}', '3');
  refused('function f(x: uint8) where x > 5 where (x is 6..=9 and not 3) {}', '3');
  refused('function f(x: uint8) where x > 5 where match (x) { when 3 or 7: true; default: false; } {}', '3');
  refused('function f(x: uint8 | null) where x !== null where (x is 7 or null) {}', 'null');
  accepted('function f(x: uint8) where x > 5 where (x is 7 or 9) {}');
  accepted('function f(x: uint8) where x > 5 where (x is not 7 and not 9) {}');
  accepted('function f(x: uint8) where x > 5 where (x is uint8 and 7) {}');
});

test('a clause that only a later one rules out is accepted', () => {
  accepted('function f(x: uint8) where match (x) { when 3: true; when 7: true; default: false; } where x > 5 {}');
  accepted('function f(x: uint8) where (x is 3 or 7) where x > 5 {}');
});

test('the type of the subject alone decides whether a match needs a default', () => {
  accepted('function f(x: uint8) where x > 5 where match (x) { when 6..: true; default: false; } {}');
  expect(observeScript('function f(x: uint8) where match (x) { when 0..=255: true; default: false; } {}')).toMatchObject({ diagnostic: { rule: 'rt-unreachable-pattern' } });
});

test('ordinary code keeps no order between two tests', () => {
  accepted('function f(x: uint8) { if (x > 5) { return match (x) { when 3: 1; default: 2; }; } return 0; }');
  accepted('function f(x: uint8) { return match (x) { when 0..=5: 1; when 3: 2; default: 3; }; }');
});

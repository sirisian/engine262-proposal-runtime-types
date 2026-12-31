import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-missing-operands: null and undefined are in no order with other values,
 * so a clause that orders a place which may hold one of them is refused, until
 * a test before it has ruled them out.
 */
const messageOf = (observed: ReturnType<typeof observeScript>): string => {
  const value = observed.completion.Value as { properties?: Iterable<[{ stringValue?(): string }, { Value?: { stringValue?(): string } }]> } | undefined;
  for (const [key, descriptor] of value?.properties ?? []) if (key?.stringValue?.() === 'message') return descriptor?.Value?.stringValue?.() ?? '';
  return '';
};
const missing = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-missing-operand' } });
};
const impossible = (source: string, verdict: 'never succeed' | 'never fail' = 'never succeed'): void => {
  const observed = observeScript(source);
  expect(observed).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-impossible-test' } });
  expect(messageOf(observed)).toContain(`can ${verdict}`);
};
const accepted = (source: string): void => {
  expect(observeScript(source)).toMatchObject({ completion: { Type: 'normal' } });
};

test.each(['uint8 | null', 'uint8 | undefined', 'string | null', 'bigint | undefined', 'boolean | null'])('a value of %s is ordered beside nothing', (type) => {
  const limit = { string: "'m'", bigint: '4n', boolean: 'true' }[type.split(' ')[0]!] ?? '4';
  for (const clause of [`x < ${limit}`, `x >= ${limit}`, `${limit} > x`, `!(x <= ${limit})`, `x > ${limit} || x === ${limit}`]) missing(`function f(x: ${type}) where ${clause} { return x; }`);
});

test('an optional parameter may be undefined', () => {
  missing('function f(i?: uint8) where i <= 30 { return i; }');
  missing('function f(i?: uint8) where !(i > 30) { return i; }');
  accepted('function f(i?: uint8) where i === undefined || i > 10 { return i; }');
  expect(evaluated('function f(i?: uint8) where i === undefined || i > 10 { return i; } String(f());')).toBe('undefined');
});

test('a test before it, in the clause or in an earlier one, rules them out', () => {
  accepted('function f(x: uint8 | null) where x !== null && x < 4 { return x; }');
  accepted('function f(x: uint8 | null) where x !== null where x < 4 { return x; }');
  accepted('function f(x: uint8 | null) where x === null || x < 4 { return x; }');
  accepted('function f(x: uint8 | null) where (x ?? 0) < 4 { return x; }');
  accepted("function f(s?: string) where s !== undefined where s > 'a' { return s; }");
  impossible('function f(x: uint8 | null) where x !== null where x > 255 { return x; }');
  impossible('function f(x: uint8 | null) where x === null || x >= 0 { return x; }', 'never fail');
  impossible("function f(s: string | null) where s !== null where s > 'a' where s <= 'a' { return s; }");
});

test('a range pattern holds neither, so it says that the value is there', () => {
  accepted('function f(x: uint8 | null) where x is 0..=9 where x < 4 { return x; }');
  impossible('function f(x: uint8 | null) where x is 0..=9 where x > 9 { return x; }');
  expect(evaluated('function f(x: uint8 | null) where x is 0..=9 { return x; } const missingValue: any = null; let kind = "passed"; try { f(missingValue); } catch (error) { kind = error.name; } kind;')).toBe('TypeError');
});

import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/** #sec-narrowing: a test of an assignment is a test of the place that it has stored to. */
const next = 'g: () => uint8 | null';
const inside = (test_: string): string => `function f(${next}): any { let i: uint8 | null; if (${test_}) { const n: uint8 = i; return n; } return 0; } f(() => 7);`;

test.each([
  'i = g()', '(i = g())', '(i = g()) !== null', 'null !== (i = g())', '(i = g()) != null', '!((i = g()) === null)', 'true && (i = g()) !== null', '(i = g()) is uint8', '(i = g()) > 3 && true',
])('the place holds what `%s` has found', (condition) => {
  if (condition.includes('>')) {
    // An ordered comparison is refused on a value that may be missing, and says nothing about it.
    expectStaticTypeError(inside(condition));
  } else {
    expect(evaluated(inside(condition))).toBe('7');
  }
});

test('the other branch, and the code after a branch that leaves', () => {
  expect(evaluated(`function f(${next}): any { let i: uint8 | null; if (!(i = g())) return 0; const n: uint8 = i; return n; } f(() => 7);`)).toBe('7');
  expect(evaluated(`function f(${next}): any { let i: uint8 | null; if ((i = g()) === null) return 0; const n: uint8 = i; return n; } f(() => 7);`)).toBe('7');
  expectStaticTypeError(`function f(${next}): any { let i: uint8 | null = 1; if ((i = g()) !== null) { } else { const n: uint8 = i; } }`);
});

test('a loop that reads until there is no more', () => {
  expect(evaluated("function f(s: string): any { let n = 0; let i: number | undefined = 0; while ((i = s.indexOf('/', i)) !== undefined) { i++; n++; } return n; } f('a/b/c');")).toBe('2');
  expect(evaluated('class Row { v: uint8 = 1; } const rows: [].<Row> = [new Row(), new Row()]; function take(): Row | undefined { return rows.pop(); } let sum = 0; let r: Row | undefined; while (r = take()) { sum += Number(r.v); } sum;')).toBe('2');
});

test('a member that is stored to in a test', () => {
  expect(evaluated('function f(o: { v: uint8 | null }, g: () => uint8 | null): any { if ((o.v = g()) !== null) { const n: uint8 = o.v; return n; } return 0; } f({ v: null }, () => 7);')).toBe('7');
});

test('the logical assignments', () => {
  expect(evaluated('function f(i: uint8 | null, g: () => uint8 | null): any { if ((i ??= g()) !== null) { const n: uint8 = i; return n; } return 0; } f(null, () => 7);')).toBe('7');
  expect(evaluated('function f(i: uint8 | null, g: () => uint8 | null): any { if (i ||= g()) { const n: uint8 = i; return n; } return 0; } f(null, () => 7);')).toBe('7');
});

test('another operand that stores or calls takes the reading away', () => {
  expectStaticTypeError(`function f(${next}): any { let i: uint8 | null; if ((i = g()) === (i = g())) { const n: uint8 = i; } }`);
});

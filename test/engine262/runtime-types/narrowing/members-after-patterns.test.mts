import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, observeScript } from '../harness.mts';

/**
 * #sec-narrowing-flow: a member that a nested pattern tests is still of the
 * type its class declares, beside what the pattern found of it. What an
 * accessor answered types the member and proves nothing of the next answer.
 */
const D = 'class Point { x: uint8 | string = 1; y: float64 = 0; text(): string { return "p"; } } ';
const refused = (source: string, rule: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const places: [name: string, make: (body: string) => string][] = [
  ['a class', (body) => `${D}class Box { p: Point = new Point(); } function f(b: Box): any { if (b is { p: { x: uint8 } }) { ${body} } return 'other'; } f(new Box());`],
  ['a member that can be null', (body) => `${D}class Box { p: Point | null = new Point(); } function f(b: Box): any { if (b is { p: { x: uint8 } }) { ${body} } return 'other'; } f(new Box());`],
  ['an interface', (body) => `${D}interface Box { p: Point; } class Made implements Box { p: Point = new Point(); } function f(b: Box): any { if (b is { p: { x: uint8 } }) { ${body} } return 'other'; } f(new Made());`],
  ['an object type', (body) => `${D}type Box = { p: Point }; function f(b: Box): any { if (b is { p: { x: uint8 } }) { ${body} } return 'other'; } f({ p: new Point() });`],
];

test.each(places)('a member of %s is of its class after a nested pattern', (_, make) => {
  expect(evaluated(make('return b.p.text();'))).toBe('p');
  expect(evaluated(make('const p: Point = b.p; const x: uint8 = b.p.x; return String(x) + String(b.p.y);'))).toBe('10');
  refused(make('const s: symbol = b.p;'), 'rt-assignability');
  refused(make('const s: string = b.p.y;'), 'rt-assignability');
  refused(make('const s: string = b.p.x;'), 'rt-assignability');
  refused(make('b.p.nope();'), 'rt-undeclared-member');
});

test.each(places)('a store to a member of it, in %s, is checked against the declared type', (_, make) => {
  expect(evaluated(make('b.p.x = "a"; return b.p.x;'))).toBe('a');
  refused(make('b.p.x = true;'), 'rt-assignability');
  refused(make('b.p.x = "a"; const n: uint8 = b.p.x;'), 'rt-assignability');
  refused(make('b.p.nope = 1;'), 'rt-undeclared-member');
});

test.each(places)('a second test of it, in %s, that the first decides is refused', (_, make) => {
  refused(make('if (b.p.x is string) { return 1; }'), 'rt-impossible-test');
  refused(make('if (typeof b.p.x === "string") { return 1; }'), 'rt-impossible-test');
});

const Log = 'class Log { count: uint8 = 0; get next(): uint8 | string { this.count += 1; return this.count > 1 ? "late" : 1; } } ';
test.each([
  ['a test of the member', 'l.next is uint8'],
  ['a pattern', 'l is { next: uint8 }'],
])('an accessor can answer another value after %s', (_, first) => {
  // The value is of the type that was found, and is checked where a typed place takes it.
  expectStaticTypeError(`${Log}function f(l: Log): void { if (${first}) { const s: string = l.next; } }`);
  expectThrownKind(`${Log}function f(l: Log): uint8 { if (${first}) { const n: uint8 = l.next; return n; } return 0; } f(new Log());`, 'TypeError');
  // No later test is dead code.
  expect(evaluated(`${Log}function f(l: Log): string { if (${first}) { if (l.next is string) { return 'changed'; } } return 'same'; } f(new Log());`)).toBe('changed');
  expect(evaluated(`${Log}class Holder { l: Log = new Log(); } function f(h: Holder): string { if (${first.replace('l ', 'h.l ').replace('l.', 'h.l.')}) { return typeof h.l.next === 'string' ? 'changed' : 'same'; } return 'other'; } f(new Holder());`)).toBe('changed');
});

test('a pattern that runs an accessor proves nothing of the members it read before', () => {
  const Swap = 'class Swap { v: uint8 | string = 1; get done(): boolean { this.v = "a"; return true; } } ';
  expect(evaluated(`${Swap}function f(s: Swap): string { if (s is { v: uint8, done: true }) { if (s.v is string) { return 'changed'; } } return 'same'; } f(new Swap());`)).toBe('changed');
});

test('a tuple is one tuple after a test of an element that holds an object', () => {
  const T = 'type T = [1 | 2, { p: uint8 }]; ';
  expect(evaluated(`${T}function f(t: T): string { if (t is [1, { p: 3 }]) { const one: 1 = t[0]; const three: uint8 = t[1].p; return String(one) + String(three); } return ''; } const t: T = [1, { p: 3 }]; f(t);`)).toBe('13');
  refused(`${T}function f(t: T): void { if (t is [1, { p: 3 }]) { const s: symbol = t[0]; } }`, 'rt-assignability');
  refused(`${T}function f(t: T): void { if (t is [1, { p: 3 }]) { t[0] = 3; } }`, 'rt-assignability');
  expect(evaluated(`${T}function f(t: T): string { if (t is [1, { p: 3 }]) { t[0] = 2; return String(t[0]); } return ''; } const t: T = [1, { p: 3 }]; f(t);`)).toBe('2');
});

test.each([
  ['a readonly member', "{ readonly k: 'a', x: uint8 } | { readonly k: 'b', y: string }", 'uint8'],
  ['a member of a narrower type', "{ k: 'a', x: 1 | 2 } | { k: 'b', y: string }", 'number'],
])('a test only reads the members, so %s is told apart as any other', (_, type, X) => {
  const A = `type A = ${type}; `;
  expect(evaluated(`${A}function f(o: A): any { if (o is { k: 'b' }) { return 0; } return o.x; } String(f({ k: 'a', x: 1 }));`)).toBe('1');
  expect(evaluated(`${A}function f(o: A): any { if (o is { k: 'a', x: ${X} }) { return o.x; } return o.y; } f({ k: 'b', y: 'y' });`)).toBe('y');
  expect(evaluated(`${A}function f(o: A): any { return match (o) { when { k: 'a', x: ${X} }: 'a'; when { k: 'b' }: 'b'; }; } f({ k: 'b', y: 'y' });`)).toBe('b');
  // What it is declared to hold is still all that may be stored there.
  if (type.includes('readonly')) refused(`${A}function f(o: A): void { if (o is { k: 'b' }) { o.k = 'b'; } }`, 'rt-readonly-store');
  else refused(`${A}function f(o: A): void { if (o is { k: 'a', x: number }) { o.x = 3; } }`, 'rt-assignability');
});

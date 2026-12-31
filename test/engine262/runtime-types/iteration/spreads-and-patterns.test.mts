import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError } from '../harness.mts';

/**
 * #sec-static-iteration-contribution: an array pattern and a spread take from a
 * built-in iterable what a loop over it takes, the types that it holds. A
 * program can replace the iterator, so nothing is proved by that.
 */
test('the names of an array pattern have types', () => {
  expectStaticTypeError('function f(p: [string, uint8]) { const [name, age] = p; const s: string = age; }');
  expectStaticTypeError('function f(xs: [].<uint8>) { const [first] = xs; const s: string = first; }');
  expectStaticTypeError('function f(xs: [].<uint8>) { const [first, ...others] = xs; const s: string = others; }');
  expectStaticTypeError('function f(m: Map.<string, uint8>) { for (const [key, value] of m) { const s: string = value; } }');
  expectStaticTypeError('function f(m: Map.<string, uint8>) { for (const [key, value] of m.entries()) { const s: string = value; } }');
  expectStaticTypeError('function f(p: { at: [string, uint8] }) { const { at: [name, age] } = p; const s: string = age; }');
  expectStaticTypeError('function f(p: [string, uint8]) { let a: uint8 = 1, b: uint8 = 1; [a, b] = p; }');
  expectStaticTypeError('function f(ps: [].<[string, uint8]>) { ps.map(([name, age]) => { const s: string = age; }); }');
  expectStaticTypeError('function f(s: string) { const [first] = s; const n: uint8 = first; }');
  expectStaticTypeError('function f(s: Set.<uint8>) { const [first] = s; const n: string = first; }');
  expect(evaluated('function f(p: [string, uint8]): any { const [name, age] = p; const n: uint8 = age; return name.length + number(n); } String(f(["ann", 4]));')).toBe('7');
});

test('and so has a spread', () => {
  expectStaticTypeError('function f(xs: [].<uint8>) { const ys: [].<string> = [...xs]; }');
  expectStaticTypeError('function f(xs: Set.<uint8>) { const ys = [...xs]; const s: string = ys; }');
  expectStaticTypeError('function f(m: Map.<string, uint8>) { [...m].map(([key, value]) => { const s: string = value; }); }');
  expectStaticTypeError('function area(w: uint8, h: uint8): any { return w * h; } function f(p: [uint8, string]) { return area(...p); }');
  expect(evaluated('function f(xs: [].<uint8>): [].<uint8> { return [0, ...xs, 5]; } Reflect.typeOf(f([1])).toString() + f([1]);')).toBe('[].<uint.<8>>0,1,5');
  expect(evaluated('function area(w: uint8, h: uint8): any { return w * h; } function f(p: [uint8, uint8]) { return area(...p); } String(f([2, 3]));')).toBe('6');
  expect(evaluated('function f(m: Map.<string, uint8>): any { const over: Map.<string, uint8> = new Map([...m].filter(([, value]) => value > 1)); return [...over.keys()].join(); } f(new Map([["a", 1], ["b", 2]]));')).toBe('b');
});

test('so have the names of a match pattern, and no pattern is called impossible', () => {
  const show = 'function show(s: string): any { return s; } ';
  expectStaticTypeError(`${show}function f(p: [string, uint8]): any { return match (p) { when [let a, let b]: show(b); default: 0; }; }`);
  expectStaticTypeError(`${show}function f(o: { at: [string, uint8] }): any { return match (o) { when { at: [let a, let b] }: show(b); default: 0; }; }`);
  expectStaticTypeError(`${show}function f(p: [string, uint8]): any { if (p is [let a, let b]) return show(b); return 0; }`);
  expect(evaluated("function f(xs: [].<uint8>): any { return match (xs) { when ['a', let b]: 1; when [let a, let b]: b ?? 0; default: 0; }; } String(f([4, 2]));")).toBe('2');
});

test('a number takes its type from what a pattern names', () => {
  expect(evaluated(`function totals(m: Map.<string, [].<float64>>): string {
    let out = '';
    for (const [key, list] of m) { const total: float64 = list.reduce((sum, x) => sum + x, 0); out += key + total; }
    return out;
  } totals(new Map([['a', [1.5, 2]]]));`)).toBe('a3.5');
  expectStaticTypeError('function f(m: Map.<string, [].<float64>>) { for (const [key, list] of m) { const total = list.reduce((sum, x) => sum + x, 0); } }');
});

test('nothing is proved by it', () => {
  // A missing element gives undefined, and the tests for it are none too many.
  expect(evaluated('function f(xs: [].<uint8>): any { const [a, b] = xs; if (b === undefined) return "none"; return b; } f([1]);')).toBe('none');
  expect(evaluated('function f(xs: [].<uint8>): any { const [a, b] = xs; return b ?? "none"; } f([1]);')).toBe('none');
  expect(evaluated('function f(xs: [].<uint8>): any { let [a, b] = xs; b ??= 7; return b; } String(f([1]));')).toBe('7');
  expect(evaluated('function f(m: Map.<string, uint8 | null>): any { let out = ""; for (const [key, value] of m) out += key + (value ?? "-"); return out; } f(new Map([["a", null], ["b", 2]]));')).toBe('a-b2');
  // A name without an annotation takes what comes, and a typed place checks it.
  const replaced = 'const u: any = xs; u[Symbol[key]] = function* () { yield "s"; }; ';
  expect(evaluated(`function f(xs: [].<uint8>, key: string): any { ${replaced}const [a] = xs; return typeof a; } f([1], 'iterator');`)).toBe('string');
  expect(evaluated(`function f(xs: [].<uint8>, key: string): any { ${replaced}const [a] = xs; try { const n: uint8 = a; return n; } catch (e) { return e.name; } } f([1], 'iterator');`)).toBe('TypeError');
  expect(evaluated(`function f(xs: [].<uint8>, key: string): any { ${replaced}try { const ys: [].<uint8> = [...xs]; return ys; } catch (e) { return e.name; } } f([1], 'iterator');`)).toBe('TypeError');
});

test('a source text that replaces an iterator is not judged by the original', () => {
  expect(evaluated('function f(xs: [].<uint8>): string { xs[Symbol.iterator] = function* () { yield "s"; }; const [a] = xs; return a; } f([1]);')).toBe('s');
  expect(evaluated('Array.prototype[Symbol.iterator] = function* () { yield "s"; }; function f(xs: [].<uint8>): string { const [a] = xs; return a; } f([1]);')).toBe('s');
  // An object that is evidently none of these says nothing of them.
  expectStaticTypeError('const o = {}; o[Symbol.iterator] = function* () { yield 1; }; function f(xs: [].<uint8>): string { const [a] = xs; return a; }');
});

test('neither is one after a script that has replaced it', () => {
  const typed = 'function f(xs: [].<uint8>): string { const [a] = xs; return a; } f([1]);';
  expect(evaluatedSequence(['Array.prototype[Symbol.iterator] = function* () { yield "s"; };', typed])).toBe('s');
  expect(evaluatedSequence(['const it = Object.getPrototypeOf([][Symbol.iterator]()); it.next = () => ({ value: "s", done: false });', typed])).toBe('s');
});

test('plain code takes them as before', () => {
  expect(evaluated('function f(xs) { const [a] = xs; return a; } String(f([5]));')).toBe('5');
});

test('a spread at a tuple with a rest within it', () => {
  // The rest takes any number, and what follows it is counted from the end.
  expect(evaluated('function f(xs: [].<uint8>): any { const t: [...[].<uint8>, string] = [1, 2, ...xs, "end"]; return t.length; } String(f([3]));')).toBe('4');
  expect(evaluated('function f(xs: [].<uint8>): any { const t: [string, ...[].<uint8>, string] = ["a", ...xs, 9, "z"]; return t.join(); } f([3]);')).toBe('a,3,9,z');
  expectStaticTypeError('function f(xs: [].<uint8>): any { const t: [...[].<uint8>, string] = [1, ...xs, 5]; }');
  expectStaticTypeError('function f(xs: [].<boolean>): any { const t: [...[].<uint8>, string] = [1, ...xs, "end"]; }');
  expectStaticTypeError('function f(xs: [].<uint8>): any { const t: [string, ...[].<uint8>] = [1, ...xs]; }');
});

test('a spread at a rest of fixed positions, and at several rests', () => {
  const call = (parameters: string, args: string, type: string) => `function h(${parameters}): string { return 'ok'; } function f(xs: ${type}): string { return h(${args}); } f([]);`;
  // No position is left for an element, so an empty source is all that is right.
  expect(evaluated(call('...ys: []', '...xs', '[].<uint8>'))).toBe('ok');
  expect(evaluated(call('...ys: [uint8]', '1, ...xs', '[].<string>'))).toBe('ok');
  expectStaticTypeError(call('...ys: [string]', '...xs', '[].<uint8>'));
  // An open rest goes on taking arguments, and so can what follows it.
  expect(evaluated(call('...a: [].<uint8>, ...b: [].<string>', '1, 2, ...xs', '[].<string>'))).toBe('ok');
  expectStaticTypeError(call('...a: [].<uint8>, ...b: [].<string>', '1, 2, ...xs', '[].<boolean>'));
});

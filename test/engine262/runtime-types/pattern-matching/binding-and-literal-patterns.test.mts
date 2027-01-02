import { expect, test } from 'vitest';
import { evaluated, expectEarlyError, expectStaticTypeError } from '../harness.mts';

test('parentheses group full patterns, including combinations and bindings', () => {
  expect(evaluated('let a: any = 5; String(match (a) { when (string or number) and let x: x; default: 0; });')).toBe('5');
  expect(evaluated('let a: any = "x"; String(a is (string or boolean) and not string);')).toBe('false');
  expect(evaluated('const f: any = (n: number): number => n; String(f is (n: number) => number);')).toBe('true');
  expect(evaluated('let a: any = 1; String(a is ((1 | 2)) and not 1);')).toBe('false');
  expect(evaluated('let a: any = "x"; String(a is (string | number));')).toBe('true');
  expectEarlyError('let a: any = 1; match (a) { when (let x or let y): 1; default: 0; };', 'SyntaxError');
});

test('a literal union in a pattern tests membership, including the second alternative', () => {
  expect(evaluated('let a: any = "HEAD"; String(match (a) { when "GET" | "HEAD": 1; default: 0; });')).toBe('1');
  expect(evaluated('let a: any = 2; String(a is 1 | 2) + ":" + String(a is 1 | 3);')).toBe('true:false');
  expect(evaluated('function f(n: uint8) { return n is 1 | 2; } String(f(2));')).toBe('true');
  expect(evaluated('let a: any = -1; String(a is -1 | 1);')).toBe('true');
  expect(evaluated('let a: any = 1; String((a is 1) | 2);')).toBe('3');
});

test('an annotated binding is available to the guard, which can reject the arm', () => {
  const check = 'String(match (a) { when let s: string if (s !== ""): s; default: "skip"; });';
  expect(evaluated('let a: any = "yes"; ' + check)).toBe('yes');
  expect(evaluated('let a: any = ""; ' + check)).toBe('skip');
  expect(evaluated('let a: any = 2; ' + check)).toBe('skip');
});

test('a no-substitution template is a cooked string literal', () => {
  expect(evaluated('let a: any = "a"; String(match (a) { when `\\x61`: 1; default: 0; });')).toBe('1');
  expect(evaluated('function f(a: "a" | "b") { return match (a) { when `a`: 1; when "b": 2; }; } String(f("a"));')).toBe('1');
  expect(evaluated('let a: any = ["a"]; String(a is [`a`]);')).toBe('true');
  expectEarlyError('let a: any = "a"; match (a) { when `${a}`: 1; default: 0; };', 'SyntaxError');
});

test('object patterns use property keys and exclude them from rest by identity', () => {
  expect(evaluated('let a: any = { "x-y": 5, 2: 7 }; String(match (a) { when { "x-y": let v, 2: let n }: v + n; default: 0; });')).toBe('12');
  expect(evaluated('const a = Symbol("k"), b = Symbol("k"); let obj: any = { [a]: 2, [b]: 3 }; '
    + 'String(match (obj) { when { [a]: let v, ...let rest }: [v, a in rest, rest[b]].join(","); default: ""; });')).toBe('2,false,3');
  expect(evaluated('let keys = 0, reads = 0; function key() { ++keys; return "x"; } let obj: any = { get x() { ++reads; return 4; } }; '
    + 'const result = match (obj) { when { [key()]: let v } if (v === 0): 0; when { "x": let v }: v; default: -1; }; '
    + '[result, keys, reads].join(",");')).toBe('4,1,1');
});

test('computed keys use the pattern environment, check calls and coerce once', () => {
  expect(evaluated('const a: any = { x: "z", z: 2 }; String(match (a) { when { x: let k, [k]: let v }: v; default: 0; });')).toBe('2');
  expect(evaluated('let hits = 0; const key = { [Symbol.toPrimitive]() { ++hits; return "a"; } }; let a: any = { a: 5 }; '
    + 'const r = match (a) { when { [key]: let n, ...let rest }: n; default: 0; }; [hits, r].join(",");')).toBe('1,5');
  expectStaticTypeError('let a: any = { x: 1 }; function key(k: number) { return "x"; } '
    + 'function unused() { return match (a) { when { [key("x")]: let v }: v; default: 0; }; }');
  expect(evaluated('let a: any = { x: 1 }; String(a is { [k: string]: number });')).toBe('true');
});

test('a suffix binding accepts extra or zero elements and has independent storage', () => {
  expect(evaluated('let a: any = [1, 2, 3]; const r = match (a) { when [let x, ...let tail]: { tail[0] = 8; x + tail.join(""); } default: 0; }; '
    + 'String(r) + ":" + a.join("");')).toBe('183:123');
  expect(evaluated('let a: any = [1]; String(match (a) { when [let x, ...const tail]: tail.length; default: -1; });')).toBe('0');
  expect(evaluated('let a: any = []; String(match (a) { when [...let tail]: tail.length; default: -1; });')).toBe('0');
  expect(evaluated('let a: any = []; String(match (a) { when [let x, ...let tail]: 1; default: 0; });')).toBe('0');
  expect(evaluated('let a: any = {}; String(a is [...let tail] ? tail.length : false);')).toBe('false');
  expectEarlyError('let a: any = []; match (a) { when [let x, ...let x]: 1; default: 0; };', 'SyntaxError');
  expectEarlyError('let a: any = []; match (a) { when [...let x, _]: 1; default: 0; };', 'SyntaxError');
  expectStaticTypeError('let a: any = [1]; match (a) { when [...const y]: { y = []; 1; } default: 0; };');
  expect(evaluated('let a: any = [1, "x"]; String(a is [number, ...[].<string>]);')).toBe('true');
  expect(evaluated('let a: any = [1, 2]; const r = match all (a) { when [_, ...let y]: { y[0] = 8; y[0]; } '
    + 'when [_, ...let y]: y[0]; }; r.join(",");')).toBe('8,2');
  // Mutable storage gives no count guarantee. A tuple Composite does.
  expectStaticTypeError('const a = Composite.<[number]>([1]); match (a) { when [_, _, ...let x]: 1; default: 0; };');
  expect(evaluated('let a: [number] = [1]; a[Symbol.iterator] = function*() { yield 1; yield 2; yield "x"; }; '
    + 'String(match (a) { when [_, _, ...let x]: x[0]; default: ""; });')).toBe('x');
  const pair = 'const a = Composite.<[uint8, string]>([1, "x"]); ';
  expect(evaluated(pair + 'String(match (a) { when [_, ...let tail]: tail[0]; });')).toBe('x');
  expectStaticTypeError(pair + 'match (a) { when [_, ...let tail]: { let n: uint8 = tail[0]; n; } };');
});

const iterator = 'let steps = 0, closed = 0, starts = 0; let it: any = { [Symbol.iterator]() { ++starts; return { '
  + 'next() { if (++steps > 4) throw 99; return { done: false, value: steps }; }, return() { ++closed; return {}; } }; } }; ';

test('a failed prefix never drains the suffix and all arms share one iterator', () => {
  expect(evaluated(iterator + 'const result = match (it) { when [8, ...let xs]: 1; when [let y]: 2; default: 0; }; '
    + '[result, starts, steps, closed].join(",");')).toBe('0,1,2,1');
  expect(evaluated(iterator + 'const result = it is [8, ...let xs] ? xs.length : false; [result, steps, closed].join(",");')).toBe('false,1,1');
});

test('iterator errors propagate and an abrupt prefix closes the open iterator', () => {
  expect(evaluated('let it: any = { [Symbol.iterator]() { return { next() { throw 7; } }; } }; '
    + 'let caught = 0; try { it is [_]; } catch (e) { caught = e; } String(caught);')).toBe('7');
  expect(evaluated(iterator + 'function fail() { throw 7; } let caught = 0; '
    + 'try { if (it is [${fail()}, ...let xs]) caught = xs.length; } catch (e) { caught = e; } [caught, closed].join(",");')).toBe('7,1');
});

test('a guard or arm that exits abruptly closes the iterator and preserves the completion', () => {
  expect(evaluated(iterator + 'function fail() { throw 99; } let caught = 0; '
    + 'try { match (it) { when not [let x] if (fail()): 0; default: 1; }; } catch (e) { caught = e; } '
    + '[caught, closed].join(",");')).toBe('99,1');
  expect(evaluated(iterator + 'function check() { match (it) { when [_]: 0; default: { return 42; } }; } '
    + '[check(), closed].join(",");')).toBe('42,1');
});

test('rest annotations test the collected value and a later arm can reuse the suffix', () => {
  expect(evaluated('let a: any = [1, 2, 3]; String(match (a) { when [_, ...let y: string]: -1; '
    + 'when [_, ...let y: [number, number]]: y.length; default: 0; });')).toBe('2');
});

test('an earlier getter read remains cached when rest copies it', () => {
  expect(evaluated('let reads = 0; let a: any = { get x() { ++reads; return 1; }, y: 2 }; '
    + 'const r = match (a) { when { x: let n } if (n === 0): 0; when { let y, ...let rest }: rest.x; default: 0; }; '
    + '[r, reads].join(",");')).toBe('1,1');
});

test('iterator absence is memoized and iterator closing respects nesting and errors', () => {
  expect(evaluated('let hits = 0; const o: any = { get [Symbol.iterator]() { ++hits; return null; } }; '
    + 'match (o) { when [_, ...let a]: 1; when [let b]: 2; default: 0; }; String(hits);')).toBe('1');
  expect(evaluated('let closed = ""; function src(k, v) { return { [Symbol.iterator]() { return { '
    + 'next() { return { value: v, done: false }; }, return() { closed += k; return {}; } }; } }; } '
    + 'let a: any = src("a", src("b", 1)); match (a) { when [[7, ...let inner], ...let outer]: 1; default: 0; }; closed;')).toBe('ba');
  expect(evaluated('let it: any = { [Symbol.iterator]() { return { next() { return { value: 1, done: false }; }, return() { throw 7; } }; } }; '
    + 'let r = 0; try { it is [_]; } catch (e) { r = e; } String(r);')).toBe('7');
});

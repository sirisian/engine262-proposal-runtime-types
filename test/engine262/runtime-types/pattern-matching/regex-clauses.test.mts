import { expect, test } from 'vitest';
import { evaluated, expectEarlyError, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

// #sec-pattern-static-semantics reads a regular expression by MatchNarrow against
// `string`, and #sec-match-exhaustiveness refuses a clause that can match nothing
// the preceding clauses have left.

test.each([
  "function f(n: uint8) { return match (n) { when /a/: 1; default: 2; }; }",
  "function f(n: uint8) { return match (n) { when 1: 0; when /a/: 1; default: 2; }; }",
])("a regular-expression clause that can match nothing is refused: %s", expectStaticTypeError);

test.each([
  "function f(x: uint8 | string) { return match (x) { when /a/: 1; default: 2; }; } 'ok';",
])("a regular-expression clause that can match is accepted: %s", (source) => expect(ok(source)).toBe(true));

// #sec-matchregexp
test('require the end during backtracking, without changing exec or search', () => {
  expect(evaluated(`String(["ab" is /a|ab/, "ab" is /.*?/, "" is /a*/, "xa" is /a/,
    "a\\n" is /a$/m, /a|ab/.exec("ab")[0], "xa".search(/a/)].join())`)).toBe('true,true,true,false,false,a,1');
  expect(evaluated(`String(match ("ab") {
    when /(?<part>a|ab)/ { groups: { let part } } if (part.length === 2): part;
    default: "miss";
  });`)).toBe('ab');
});

test('the object is a single exec result and the next pattern still sees the string', () => {
  expect(evaluated(`String(match ("ab") {
    when /(a)b/ { 0: let full, 1: let a, let index, let length, groups: undefined, ...let rest } and let original:
      [full, a, index, length, rest.input, original].join();
    default: "miss";
  });`)).toBe('ab,a,0,2,ab,ab');
  expect(evaluated(`String(match ("ab") {
    when /(?<part>a|ab)b?/ { groups: { part: "ab" } }: "retried";
    default: "miss";
  });`)).toBe('miss');
});

test('computed keys run only on success, once, and propagate abrupt completion', () => {
  expect(evaluated(`let reads = 0;
    function key() { ++reads; return "group"; }
    function test(v: any) {
      return match (v) {
        when /(?<group>ab)/ { groups: { [key()]: let got } }: got;
        default: "-";
      };
    }
    [test({ toString() { throw 1; } }), test("xab"), test("ab"), reads].join();`)).toBe('-,-,ab,1');
  expectThrownKind(`function fail() { throw new RangeError(); }
    match ("ab") { when /ab/ { [fail()]: _ }: 1; default: 0; };`, 'RangeError');
});

test('an absent capture differs from an empty string, including its d indices', () => {
  expect(evaluated(`String(match ("ab") {
    when /(?<x>z)?(?<empty>z*)ab/d { groups: { let x, let empty }, indices: { groups: { x: let i, empty: let j } } }:
      [x === undefined, empty === "", i === undefined, j.join()].join();
    default: "miss";
  });`)).toBe('true,true,true,0,0');
  expect(evaluated(`String(match ("ab") {
    when /(?<x>z)?ab/ { groups: { x: let present: string } }: present;
    default: "miss";
  });`)).toBe('miss');
});

test('indices are UTF-16 offsets and share their corresponding numbered entries', () => {
  expect(evaluated(`String(match ("??x") {
    when /(?<face>.)x/du { groups: { let face }, indices: { 1: let pair, groups: { face: let named } } }:
      [face, pair === named, pair.join()].join();
    default: "miss";
  });`)).toBe('??,true,0,2');
  expect(evaluated(`String(match ("b") {
    when /(?<choice>a)|(?<choice>b)/d { groups: { let choice }, indices: { groups: { choice: let pair } } }:
      choice + pair.join();
    default: "miss";
  });`)).toBe('b0,1');
});

test('a pattern uses the internal matcher without calling exec or touching lastIndex', () => {
  expect(evaluated(`const r = /a|ab/gy;
    r.lastIndex = 1;
    r.exec = () => { throw new Error(); };
    Object.freeze(r);
    const result = match ("ab") { when r: true; default: false; };
    [result, "ab" is r, "a!" is r, r.lastIndex].join();`)).toBe('true,true,false,1');
  expect(evaluated(`RegExp.prototype.exec = () => { throw 1; };
    String(match ("a") { when /(?<a>a)/ { groups: { let a } }: a; default: "miss"; });`)).toBe('a');
  expectThrownKind('const r = /a/; let value: r = "a";', 'TypeError');
});

test('a qualified name is read once on success and on an abrupt read', () => {
  expect(evaluated(`let reads = 0;
    const ns = { get re() { ++reads; return /ab/; }, get bad() { ++reads; throw 42; } };
    const a = match ("ab") { when ns.re: true; default: false; };
    const b = "ab" is ns.re;
    let thrown;
    try { match ("x") { when ns.bad: 1; default: 0; }; } catch (e) { thrown = e; }
    [a, b, thrown, reads].join();`)).toBe('true,true,42,3');
});

test('alternatives introduce the same binding, and a line break separates a following block', () => {
  expect(evaluated(`String(match ("ab") {
    when /(?<x>z)/ { groups: { let x } } or /(?<x>ab)/ { groups: { let x } }: x;
    default: "miss";
  });`)).toBe('ab');
  expect(evaluated(`let count = 0; "ab" is /ab/
    { count++; } String(count);`)).toBe('1');
});

test.each([
  '{ groups: { let typo } }', '{ groups: { typo: string } }', '{ groups: { ["typo"]: _ } }',
  '{ 2: let missing }', '{ let indices }', '{ unknown: _ }',
])('a literal rejects a missing field in %s', (shape) => {
  expectStaticTypeError(`function parse(v: string) { return match (v) { when /(?<x>a)/ ${shape}: 1; default: 0; }; }`);
});

test.each([
  'if ("ab" is /(?<a>a)b/ { groups: { let a } }) { const n: uint8 = a; }',
  'if ("ab" is /(?<a>x)?ab/ { groups: { let a } }) { const s: string = a; }',
  'if ("ab" is /(?<a>x)?ab/ { 1: let a }) { const s: string = a; }',
  'if ("ab" is /(?<a>a)b/d { indices: { groups: { let a } } }) { const s: string = a; }',
  'function f(n: uint8) { return match (n) { when /a/ { 0: let x }: x; default: ""; }; }',
  'function f(v: string) { return match (v) { when /a/ { groups: { let x } }: x; default: ""; }; }',
])('capture types and their input positions are checked at the site: %s', expectStaticTypeError);

test.each([
  '/(?<x>a)/ { 0: let x, groups: { let x } }',
  '/(?<x>a)/ { groups: { let x } } or /a/',
  '/a/\n{ 0: let x }',
])('the ordinary pattern syntax rules apply to %s', (pattern) => {
  expectEarlyError(`match ("a") { when ${pattern}: 1; default: 0; };`, 'SyntaxError');
});

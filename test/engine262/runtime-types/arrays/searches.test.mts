import { describe, expect, test } from 'vitest';
import { evaluated, evaluatedFlagOff, expectStaticTypeError, expectThrownKind, observeScript, settledAfterJobs } from '../harness.mts';

/**
 * #sec-searches: a search that finds nothing gives *undefined* to checked code and
 * -1 to any other, whatever it searches.
 */
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
/** Each search as `[call that finds, answer, call that doesn't]` on the elements or characters 1, 2, 3, 2. */
const ofArrays: [hit: string, answer: string, miss: string][] = [
  ['xs.indexOf(2)', '1', 'xs.indexOf(9)'],
  ['xs.indexOf(2, 2)', '3', 'xs.indexOf(1, 1)'],
  ['xs.indexOf(2, -1)', '3', 'xs.indexOf(1, -1)'],
  ['xs.lastIndexOf(2)', '3', 'xs.lastIndexOf(9)'],
  ['xs.lastIndexOf(2, 2)', '1', 'xs.lastIndexOf(3, 1)'],
  ['xs.findIndex((x) => x > 1)', '1', 'xs.findIndex((x) => x > 8)'],
  ['xs.findLastIndex((x) => x > 1)', '3', 'xs.findLastIndex((x) => x > 8)'],
];
const ofStrings: [hit: string, answer: string, miss: string][] = [
  ["xs.indexOf('2')", '1', "xs.indexOf('9')"],
  ["xs.indexOf('2', 2)", '3', "xs.indexOf('1', 1)"],
  ["xs.lastIndexOf('2')", '3', "xs.lastIndexOf('9')"],
  ["xs.lastIndexOf('2', 2)", '1', "xs.lastIndexOf('3', 1)"],
  ['xs.search(/[23]/)', '1', 'xs.search(/9/)'],
];
const receivers: [name: string, type: string, value: string, searches: typeof ofArrays][] = [
  ['a typed array', '[].<uint8>', '[1, 2, 3, 2]', ofArrays],
  ['a fixed array', '[4].<uint8>', '[1, 2, 3, 2]', ofArrays],
  ['a window', 'Span.<uint8>', '([1, 2, 3, 2] := [].<uint8>).window(0, 4)', ofArrays],
  ['an array without an element type', 'any', '[1, 2, 3, 2]', ofArrays],
  ['a Uint8Array', 'any', 'new Uint8Array([1, 2, 3, 2])', ofArrays],
  ['a String', 'string', "'1232'", ofStrings],
];

describe.each(receivers)('on %s', (_, type, value, searches) => {
  test('checked code gets a position, or undefined', () => {
    for (const [hit, answer, miss] of searches) {
      expect(evaluated(`function f(xs: ${type}): any { return ${hit}; } String(f(${value}));`), hit).toBe(answer);
      expect(evaluated(`function f(xs: ${type}): any { return ${miss}; } String(f(${value}));`), miss).toBe('undefined');
    }
  });

  test('code without types gets a position, or -1', () => {
    if (/:=/.test(value)) return;
    for (const [hit, answer, miss] of searches) {
      expect(evaluated(`function f(xs) { return ${hit}; } String(f(${value}));`), hit).toBe(answer);
      expect(evaluated(`function f(xs) { return ${miss}; } String(f(${value}));`), miss).toBe('-1');
      expect(evaluatedFlagOff(`function f(xs) { return ${miss}; } String(f(${value}));`), miss).toBe('-1');
    }
  });

  test('a typed array that plain code searches gives it -1', () => {
    if (type === 'any' || type.startsWith('Span')) return;
    for (const [, , miss] of searches) expect(evaluated(`function make(): ${type} { return ${value}; } function f(xs) { return ${miss} === -1; } String(f(make()));`), miss).toBe('true');
  });
});

test('the code that calls decides, however it calls', () => {
  const calls = ['xs.indexOf(9)', 'Array.prototype.indexOf.call(xs, 9)', 'Array.prototype.indexOf.apply(xs, [9])', 'Reflect.apply(Array.prototype.indexOf, xs, [9])', 'Array.prototype.indexOf.bind(xs)(9)', 'xs?.indexOf(9)',
    "xs['indexOf'](9)", '(xs.indexOf)(9)', '[9].map(xs.indexOf, xs)[0]', '[9].map((x) => xs.indexOf(x))[0]'];
  for (const call of calls) {
    expect(evaluated(`function f(xs: any): any { return ${call}; } String(f([1]));`), call).toBe('undefined');
    expect(evaluated(`function f(xs) { return ${call}; } String(f([1]));`), call).toBe('-1');
  }
  // A plain function that typed code calls keeps its -1, and a typed one keeps its undefined for plain code.
  expect(evaluated('function plain(xs) { return xs.indexOf(9); } function typed(xs: any): any { return plain(xs); } String(typed([1]));')).toBe('-1');
  expect(evaluated('function typed(xs: any): any { return xs.indexOf(9); } function plain() { return typed([1]); } String(plain());')).toBe('undefined');
  expect(settledAfterJobs('async function f(xs: any): Promise.<any, any> { await null; return xs.indexOf(9); } globalThis.settled = "pending"; f([1]).then((v) => { globalThis.settled = String(v); });')).toBe('undefined');
});

test('a method of the program with the name of a search is left alone', () => {
  const Text = 'class Text { s: string = "abc"; indexOf(x: string): number { return -1; } } ';
  expect(evaluated(`${Text}function f(t: Text): any { return t.indexOf('z') === -1; } String(f(new Text()));`)).toBe('true');
  expect(evaluated("function f(t: any): any { return t.indexOf('z') === -1; } String(f({ indexOf() { return -1; } }));")).toBe('true');
});

describe('a test for -1', () => {
  const tests = ['i === -1', 'i !== -1', 'i == -1', 'i != -1', '-1 === i', 'i < 0', '0 > i', 'i <= -1', '~i'];
  test.each(tests)('%s is refused on a search', (written) => {
    expectStaticTypeError(`function f(xs: [].<uint8>): any { return ${written.replace('i', 'xs.indexOf(9)').replace('xs.xs', 'xs')}; }`);
    expectStaticTypeError(`function f(xs: [].<uint8>): any { const i = xs.indexOf(9); return ${written}; }`);
    expectStaticTypeError(`function f(xs: [].<uint8>): any { let i; i = xs.indexOf(9); if (${written}) return 1; return 2; }`);
    expectStaticTypeError(`function f(s: string): any { const i = s.indexOf('/'); return ${written} ? 1 : 2; }`);
  });

  test('...in a loop, a switch and an assignment', () => {
    expectStaticTypeError("function f(s: string): any { let i = 0; while ((i = s.indexOf('/', i)) !== -1) i++; }");
    expectStaticTypeError("function f(s: string): any { switch (s.indexOf('/')) { case -1: return 1; default: return 2; } }");
    expect(evaluated("function f(s: string): any { let n = 0; let i: number | undefined = 0; while ((i = s.indexOf('/', i)) !== undefined) { i++; n++; } return n; } String(f('a/b/c'));")).toBe('2');
  });

  test('...and throws where nothing is known of the receiver', () => {
    for (const written of ['xs.indexOf(9) === -1', 'xs.indexOf(1) !== -1', 'xs.indexOf(9) < 0', '~xs.indexOf(9)']) {
      expectThrownKind(`function f(xs: any): any { return ${written}; } f([1]);`, 'TypeError');
      expectThrownKind(`function f(xs: any): any { return ${written.replaceAll('9', "'z'").replaceAll('1)', "'a')")}; } f('abc');`, 'TypeError');
    }
    expectThrownKind('function f(xs: any): any { const i = xs.indexOf(9); return i === -1; } f([1]);', 'TypeError');
  });

  test('a variable that also holds other values can hold a -1 of its own', () => {
    accepted("function f(s: string, c: boolean): any { let i: number | undefined = -1; if (c) i = s.length; return i === -1; }");
    accepted('function f(xs: [].<uint8>): any { const i = xs.indexOf(9); if (i !== undefined) return i - 1 === -1; return 0; }');
  });

  test('...and stays right in code without types', () => {
    for (const written of tests) {
      const source = `function f(xs) { const i = xs.indexOf(9); return ${written}; } String(f([1]));`;
      expect(evaluated(source), written).toBe(evaluatedFlagOff(source));
    }
  });
});

test('a position has to be tested before it is used', () => {
  expectStaticTypeError('function f(xs: [].<string>, x: string): any { xs.splice(xs.indexOf(x), 1); }');
  expectStaticTypeError("function f(s: string): any { return s.slice(0, s.indexOf('/') + 1); }");
  expect(evaluated("function f(xs: [].<string>, x: string): any { const i = xs.indexOf(x); if (i !== undefined) xs.splice(i, 1); return xs; } String(f(['a', 'b'], 'a')) + String(f(['a', 'b'], 'z'));")).toBe('ba,b');
});

test('localeCompare is no search', () => {
  expect(evaluated("function f(a: string, b: string): any { return a.localeCompare(b) === -1 || a.localeCompare(b) < 0; } String(f('a', 'b'));")).toBe('true');
});

describe('a search is identified by the function reached at run time', () => {
  test.each([
    'xs.indexOf(n)', 'xs[key](n)', 'xs?.[key](n)', 'xs[key]?.(n)', 'xs.indexOf.call(xs, n)',
    'Array.prototype.indexOf.apply(xs, [n])', 'Reflect.apply(Array.prototype.indexOf, xs, [n])',
    'Array.prototype.indexOf.bind(xs)(n)', 'fn(n)', 'fn.call(null, n)', 'new Proxy(fn, {})(n)',
  ])('%s refuses a test for -1 on both a hit and a miss', (expression) => {
    for (const n of [1, 9]) {
      const source = `
        function f(xs: any, key: any, fn: any, n: any): any {
          const i: number | undefined = ${expression};
          if (i !== -1) xs.splice(i, 1);
          return xs.join();
        }
        const xs = [1, 2];
        f(xs, "indexOf", xs.indexOf.bind(xs), ${n});
      `;
      expectThrownKind(source, 'TypeError');
    }
  });

  test('symbol-named RegExp search follows the same rule', () => {
    expectStaticTypeError('function f(s: string): any { return /x/[Symbol.search](s) === -1; }');
    expectThrownKind('function f(r: any): any { return r[Symbol.search]("abc") === -1; } f(/x/);', 'TypeError');
    expect(evaluated('function f(r: any): any { return r[Symbol.search]("abc"); } String(f(/x/));')).toBe('undefined');
  });

  test('other results and callbacks do not inherit a test of the outer return', () => {
    expect(evaluated('function f(xs: any): any { const i = xs.indexOf(9) ?? -1; return i === -1; } String(f([]));')).toBe('true');
    expect(evaluated('function f(xs: any, b: boolean): any { const i = b ? xs.indexOf(9) : -1; return i === -1; } String(f([], true));')).toBe('false');
    expect(evaluated('function f(fn: any): any { return fn() === -1; } String(f(() => -1));')).toBe('true');
    expect(evaluated('function f(xs: any): any { return xs.map([].indexOf, []) === -1; } String(f([1]));')).toBe('false');
    expect(evaluated('function f(xs: any): any { return xs?.indexOf(0).valueOf() === -1; } String(f([0]));')).toBe('false');
    expect(evaluated('function f(xs: any): any { const i: number | undefined = xs.indexOf(1); if (i !== undefined) return i === -1; return false; } String(f([1]));')).toBe('false');
  });
});

test('an implicit getter call does not inherit the caller of ordinary ECMAScript code', () => {
  expect(evaluated(`
    const a = [1];
    Object.defineProperty(a, "miss", { get: Array.prototype.indexOf });
    function plain(xs) { return xs.miss; }
    function checked(xs: any): any { return plain(xs); }
    String(plain(a)) + "/" + String(checked(a)) + "/" + String(plain(a));
  `)).toBe('-1/-1/-1');
});

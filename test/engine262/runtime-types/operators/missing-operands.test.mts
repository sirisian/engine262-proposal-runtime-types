import { describe, expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-missing-operands: in checked code an operator, an index and a position take
 * no value that may be *undefined* or *null* beside another, until the program has
 * tested it.
 */
const refused = (source: string, rule = 'rt-missing-operand'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

/** Where a value that may be missing comes from: a parameter, a member, an element, and the result of a call. */
const sources = (missing: string): [name: string, wrap: (use: (value: string) => string) => string][] => [
  ['a parameter', (use) => `function f(v: uint8 | ${missing}): any { ${use('v')} }`],
  ['a member', (use) => `function f(o: { v: uint8 | ${missing} }): any { ${use('o.v')} }`],
  ['an element', (use) => `function f(xs: [].<uint8 | ${missing}>): any { ${use('xs[0]')} }`],
  ['a result', (use) => `function g(): uint8 | ${missing} { return ${missing}; } function f(): any { ${use('g()')} }`],
];
const binary = ['+', '-', '*', '/', '%', '**', '<<', '>>', '>>>', '&', '|', '^', '<', '<=', '>', '>='];

describe.each(['undefined', 'null'])('a value that may be %s', (missing) => {
  test.each(sources(missing))('is refused as an operand: %s', (_, wrap) => {
    for (const operator of binary) {
      refused(wrap((v) => `return ${v} ${operator} 1;`));
      refused(wrap((v) => `const n: uint8 = 1; return n ${operator} ${v};`));
    }
    for (const operator of ['+', '-', '~']) refused(wrap((v) => `return ${operator}${v};`));
  });

  test.each(sources(missing))('is no operand after a test: %s', (name, wrap) => {
    for (const operator of binary) {
      accepted(wrap((v) => `return (${v} ?? 0) ${operator} 1;`));
      // A call gives another value each time, and an array that can grow another element.
      if (name === 'a result' || name === 'an element') continue;
      accepted(wrap((v) => `if (${v} === ${missing}) return 0; return ${v} ${operator} 1;`));
      accepted(wrap((v) => `return ${v} !== ${missing} && ${v} ${operator} 1;`));
      accepted(wrap((v) => `return ${v} ? ${v} ${operator} 1 : 0;`));
    }
  });

  test('is refused by an update and by a compound assignment', () => {
    for (const update of ['v++', '--v', 'v += 1', 'v -= 1', 'v *= 2', 'v <<= 1', 'v |= 1']) {
      refused(`function f(v: uint8 | ${missing}): any { ${update}; }`);
      refused(`function f(o: { v: uint8 | ${missing} }): any { o.${update.startsWith('--') ? 'v--' : update}; }`);
    }
    refused(`function f(n: uint8, v: uint8 | ${missing}): any { n += v; }`);
    accepted(`function f(v: uint8 | ${missing}): any { v ??= 0; v++; return v; }`);
  });

  test('is refused as an index and as a position that a built-in needs', () => {
    const uses = ['xs[v]', 'xs[v] = 1', 'xs.at(v)', 'xs.with(v, 1)', 'xs.splice(v, 1)', 'xs.toSpliced(v, 1)', 's[v]', 's.at(v)', 's.charAt(v)', 's.charCodeAt(v)', 's.codePointAt(v)', 's.repeat(v)',
      's.padStart(v)', 's.padEnd(v)', 'Math.max(v, 1)', 'Math.min(1, v)', 'Math.abs(v)', 'Math.floor(v)'];
    for (const use of uses) {
      refused(`function f(v: number | ${missing}, xs: [].<uint8>, s: string): any { ${use}; }`);
      accepted(`function f(v: number | ${missing}, xs: [].<uint8>, s: string): any { ${use.replaceAll('v', '(v ?? 0)').replaceAll('(v ?? 0)', '(v ?? 0)')}; }`.replace('.(v ?? 0)', '.v'));
    }
    // An optional position takes a missing value for its default.
    if (missing === 'undefined') accepted('function f(v: number | undefined, xs: [].<uint8>, s: string): any { return [xs.slice(v), xs.slice(0, v), s.slice(v), s.substring(0, v), xs.includes(1, v)]; }');
  });

  test('is shown by a message and tested by an equality', () => {
    accepted(`function f(v: uint8 | ${missing}): any { return 'v: ' + v; }`);
    accepted(`function f(v: uint8 | ${missing}): any { let s = ''; s += v; return s; }`);
    accepted(`function f(v: uint8 | ${missing}): any { return \`v: \${v}\`; }`);
    accepted(`function f(v: uint8 | ${missing}): any { return v === 3 || v == null || v !== 4; }`);
    accepted(`function f(v: uint8 | ${missing}): any { return v ? 1 : 2; }`);
    accepted(`function f(v: uint8 | ${missing}): any { switch (v) { case 1: return 1; default: return 2; } }`);
  });
});

test('a comparison asks for a test of its own', () => {
  const User = 'interface User { name: string; age?: uint8; rank?: uint8 } ';
  refused(`${User}function canBuy(user: User): boolean { if (user.age < 18) return false; return true; }`);
  refused(`${User}function canBuy(user: User): boolean { if (user.age >= 18) return true; return false; }`);
  refused(`${User}const minAge: uint8 = 18; function canBuy(user: User): boolean { return user.age < minAge; }`);
  accepted(`${User}function canBuy(user: User): boolean { if (user.age === undefined || user.age < 18) return false; return true; }`);
  refused('let best: number | undefined; for (const price: number of [5, 3, 9]) { if (price < best) best = price; }');
  refused('let best: number | null = null; for (const price: number of [5, 3, 9]) { if (price > best) best = price; }');
  expect(evaluated('let best: number | undefined; for (const price: number of [5, 3, 9]) { if (best === undefined || price < best) best = price; } String(best);')).toBe('3');
  refused('function f(options: { limit?: uint32 }): void { for (let i = 0; i < options.limit; i++) {} }');
  accepted('function f(options: { limit?: uint32 }): void { const limit = options.limit ?? 0; for (let i = 0; i < limit; i++) {} }');
  refused(`${User}function f(items: [].<User>): any { items.sort((a, b) => a.rank < b.rank ? -1 : 1); }`);
  refused('const stock: Map.<string, uint32> = new Map(); if (stock.get("a") > 0) {}');
  accepted('const stock: Map.<string, uint32> = new Map(); if ((stock.get("a") ?? 0) > 0) {}');
  refused('function f(a: string | undefined, b: string): any { return a < b; }');
});

test('a clause asks for the same test', () => {
  refused('function f(x?: uint8) where x > 5 {}');
  refused('function f(x: uint8 | null) where x > 5 {}');
  refused('type Named = { n: uint8 | null } where this.n < 5;');
  accepted('function f(x?: uint8) where x === undefined || x > 5 {} f(); f(6);');
  accepted('function f(x: uint8 | null) where x !== null where x > 5 {} f(6);');
  accepted('type Named = { n: uint8 | null } where this.n === null || this.n < 5;');
});

test('a declared operator is looked for first', () => {
  const V = (parameter: string): string => `class V { x: uint8 = 1; operator+(o: ${parameter}): V { return this; } operator<(o: ${parameter}): boolean { return true; } } `;
  accepted(`${V('V | undefined')}function f(a: V, b: V | undefined): any { return [a + b, a < b]; }`);
  refused(`${V('V')}function f(a: V, b: V | undefined): any { return a + b; }`, 'rt-assignability');
  refused(`${V('V')}function f(a: V | undefined, b: V): any { return a + b; }`);
  refused(`${V('V')}function f(a: V | undefined, b: V): any { return a < b; }`);
});

test('every numeric type is judged, and an object with a missing value', () => {
  for (const type of ['int32', 'float32', 'decimal64', 'rational64', 'complex64', 'bigint', 'number', 'float32x4']) refused(`function f(a: ${type} | undefined, b: ${type}): any { return a + b; }`);
  refused('function f(a: Date | undefined, b: Date): any { return a - b; }');
});

test('a value that is always missing is written on purpose', () => {
  accepted('function f(xs: [].<string>): any { return xs.at(undefined); }');
  accepted('function f(): any { return Math.max(undefined); }');
});

test('a value of unknown type and code without types are left alone', () => {
  accepted('function f(a: any, b: any): any { return a * b + a - b < 1; }');
  expect(evaluated('function g(): uint8 | undefined { return undefined; } function f() { return g() * 2; } String(f());')).toBe('NaN');
  expect(evaluated('function g(): uint8 | undefined { return undefined; } function f() { return g() < 2; } String(f());')).toBe('false');
  expect(evaluated('function f(a, b) { return a < b; } String(f(undefined, 1)) + f(null, 1);')).toBe('falsetrue');
});

describe.each(['undefined', 'null'])('numeric positions that may be %s', (missing) => {
  const use = (expression: string, receiver = '[].<uint8>') =>
    `function f(xs: ${receiver}, s: string, i: number | ${missing}): any { return ${expression}; }`;

  test('an optional receiver or method still needs a present position', () => {
    for (const expression of ['xs?.[i]', 'xs?.splice(i, 1)', 'xs.splice?.(i, 1)', 'xs?.at?.(i)', 's?.[i]', 's.at?.(i)', 'Math.abs?.(i)', 'Math?.max(0, i)']) {
      refused(use(expression));
      accepted(use(expression.replace(/\bi\b/g, '(i ?? 0)')));
    }
    refused(use('xs?.splice(i, 1)', '[].<uint8> | undefined'));
    accepted(use('i == null ? 0 : xs?.at(i)', '[].<uint8> | undefined'));
  });

  test('a spread occupies the positions that it supplies', () => {
    for (const expression of ['xs.splice(...[i], 1)', 'xs?.splice(...[i, 1])', 's.repeat(...[i])', 'Math.max(...[1, i])', 'xs.at(...[], i)']) {
      refused(use(expression));
    }
    refused(`function f(xs: [].<uint8>, args: [number | ${missing}, number]): any { return xs.splice(...args); }`);
    accepted(use('xs.splice(...[1], i)'));
    accepted(use('xs.splice(...[...[1]], i)'));
    accepted(use('xs.slice(...[i])'));
  });
});

test('a missed search cannot delete the first element through optional splice', () => {
  refused('const xs: [].<uint8> = [1, 2]; const i = xs.indexOf(9); xs?.splice(i, 1);');
  expect(evaluated('const xs: [].<uint8> = [1, 2]; const i = xs.indexOf(9); if (i !== undefined) xs?.splice(i, 1); xs.join();')).toBe('1,2');
  expect(evaluated('function f(i: number | undefined): any { const xs: [].<uint8> = [1, 2]; xs.splice(...[1], i); return xs.join(); } f(undefined);')).toBe('1,2');
});

test('an unknown spread width leaves the next position uncertain', () => {
  accepted('function f(xs: [].<uint8>, args: [].<number>, i: number | undefined): any { return xs.splice(...args, i); }');
  refused('function f(args: [].<number>, i: number | undefined): any { return Math.max(...args, i); }');
});

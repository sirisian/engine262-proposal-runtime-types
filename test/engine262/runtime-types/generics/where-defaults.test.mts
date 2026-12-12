import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: a constant default its own declaration's clause rejects
 * can never be taken, and is refused where it is written. A decision for one
 * call, one return or one default says nothing about the next, so each is
 * still checked.
 */

const refused = (source: string, rule: string): void => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};

test('a default its own clause rejects is refused at the declaration', () => {
  refused('function f(i: uint32 = 5) where i > 10 { return i; }', 'rt-unreachable-default');
  refused('function g<N: uint32 = 0>() where N > 0 { return N; }', 'rt-unreachable-default');
  refused('class V<N: uint32 = 0> where N > 2 { }', 'rt-unreachable-default');
  refused('type A<N: uint32 = 0> = [N].<uint8> where N > 2;', 'rt-unreachable-default');
});

test('a default the clause admits, or one that reads another parameter, stands', () => {
  expect(evaluated('function f(i: uint32 = 15) where i > 10 { return i; } String(f());')).toBe('15');
  expect(evaluated('class V<N: uint32 = 3> where N > 2 { } String(new V() !== null);')).toBe('true');
  expect(evaluated('function f(a: uint8, b: uint8 = 5) where b > a { return b; } String(f(1));')).toBe('5');
});

test('a predicate reads the same bound numeric parameter for omitted, undefined and explicit arguments', () => {
  const f = 'function f(a: uint8, b: uint8 = 2 + 3) where b > a { return b; } ';
  expect(evaluated(f + '[f(1), f(1, undefined), f(1, 6)].join("/");')).toBe('5/5/6');
  expect(evaluated(f + 'function g(undefined: uint8) { return f(1, undefined); } String(g(8));')).toBe('8');
  for (const call of ['f(6)', 'f(6, undefined)', 'f(6, 5)']) {
    expect(observeScript(f + call + ';')).toMatchObject({
      bodyEntered: false, errorClass: 'StaticTypeError',
      diagnostic: { code: 'RT_WHERE_UNSATISFIED', phase: 'pre-evaluation', rule: 'rt-where-unsatisfied' },
    });
  }
});

test('a default uses its declaration scope even for an earlier call or a shadowed name', () => {
  const f = 'function f(a: uint8, b: uint8 = K) where b > a { return b; } ';
  expect(evaluated('const K = 5; String(f(1)); ' + f)).toBe('5');
  refused('const K = 5; f(6); ' + f, 'rt-where-unsatisfied');
  expect(evaluated('const K = 5; ' + f + '{ const K = 0; String(f(1)); }')).toBe('5');
  refused('const K = 5; ' + f + '{ const K = 8; f(6); }', 'rt-where-unsatisfied');
  expect(evaluated('const K = 5; ' + f + 'String(f(1, 2 + 3));')).toBe('5');
});

test('method defaults and integer source digits survive predicate evaluation', () => {
  const method = 'class C { f(a: uint8, b: uint8 = 5) where b > a { return b; } } ';
  expect(evaluated(method + 'String(new C().f(1));')).toBe('5');
  refused(method + 'new C().f(6);', 'rt-where-unsatisfied');
  const wide = 'function f(a: uint64, b: uint64 = 9007199254740993) where b > a { return b; } ';
  expect(evaluated(wide + 'String(f(9007199254740992));')).toBe('9007199254740993');
  refused(wide + 'f(9007199254740993);', 'rt-where-unsatisfied');
});

test('a decided call, return or default leaves every other use checked', () => {
  refused('function f(i: uint32) where i > 10 { return i; } f(20); f(5);', 'rt-where-unsatisfied');
  refused('function f(i: uint32 = 15) where i > 10 { return i; } f(5);', 'rt-where-unsatisfied');
  expect(evaluated("function f(i: uint32) where i > 10 { return i; } f(20); const n: any = 5; let m = 'none'; try { f(n); } catch (e) { m = 'threw'; } m;")).toBe('threw');
  expect(evaluated("function f(x: uint8): uint8 where return > 10 { if (x > 3) { return 20; } return x; } let m = 'none'; try { f(1); } catch (e) { m = 'threw'; } m;")).toBe('threw');
});

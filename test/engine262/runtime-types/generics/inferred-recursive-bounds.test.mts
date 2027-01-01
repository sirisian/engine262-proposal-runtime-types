import { expect, test } from 'vitest';
import { evaluated, expectThrownKind } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const eq = `
  interface Eq<T: type> { eq(other: T): boolean; }
  class Point implements Eq.<Point> { eq(other: Point): boolean { return true; } }
  class Other { eq(other: string): boolean { return true; } }
`;
const same = eq + `
  function same<T: type extends Eq.<T>>(a: T, b: T): boolean { return a.eq(b); }
`;

test('inference through any checks the same recursive constraint as explicit application', () => {
  expect(evaluated(same + `
    const v: any = new Point();
    String(same(v, v)) + String(same.<Point>(v, v));
  `)).toBe('truetrue');
  expectThrownKind(same + 'const v: any = new Other(); same(v, v);', 'TypeError');
});

test('a failed candidate is discarded before the body and the next application', () => {
  expect(evaluated(eq + `
    let calls = 0;
    function check<T: type extends Eq.<T>>(a: T): type { calls++; return T; }
    const apply: any = check;
    let caught = false;
    try { apply(new Other()); } catch (e) { caught = e instanceof TypeError; }
    function outer<T: type>(): boolean {
      return apply(new Point()) === Point && T === string;
    }
    String(caught && outer.<string>()) + String(calls);
  `)).toBe('true1');
});

test.each([
  ['a stored array', 'a: [].<T>', 'const a: [].<Point> = [new Point()]; const v: any = a;', 'v'],
  ['a rest parameter', '...a: [].<T>', 'const v: any = new Point();', 'v, v'],
  ['a reference location', 'ref a: T', 'let v: Point = new Point();', 'ref v'],
])('the candidate from %s is in scope when checking the bound', (_, parameter, setup, args) => {
  expect(evaluated(eq + `
    function check<T: type extends Eq.<T>>(${parameter}): type { return T; }
    const f: any = check;
    ${setup}
    String(f(${args}) === Point);
  `)).toBe('true');
});

test('an inferred candidate can depend on an earlier binding and its own interface', () => {
  expect(evaluated(`
    interface Pair<K: type, V: type> { key: K; match(other: V): boolean; }
    class Entry implements Pair.<string, Entry> {
      key: string = "a";
      match(other: Entry): boolean { return true; }
    }
    function match<K: type, T: type extends Pair.<K, T>>(key: K, value: T): type { return T; }
    const key: any = "k";
    const value: any = new Entry();
    String(match(key, value) === Entry);
  `)).toBe('true');
});

test('a declared default can supply a candidate before the bound is read', () => {
  expect(evaluated(eq + `
    function check<T: type extends Eq.<T> = Point>(): type { return T; }
    const f: any = check;
    String(f() === Point);
  `)).toBe('true');
});

test.each([
  ['T', 'null'], ['T', 'undefined'], ['[].<T>', '[]'], ['{ x?: T }', '{}'],
])('no evidence for %s from %s cannot discharge its own constraint', (type, value) => {
  expectThrownKind(eq + `
    function check<T: type extends Eq.<T>>(v: ${type}): type { return T; }
    const f: any = check;
    const x: any = ${value};
    f(x);
  `, 'TypeError');
});

test('removing a referenced element during argument evaluation fails before entry', () => {
  expect(evaluated(eq + `
    let calls = 0;
    function check<T: type extends Eq.<T>>(ref v: T, other: any): type { calls++; return T; }
    const f: any = check;
    let list: [].<Point> = [new Point()];
    let caught = false;
    try { f(ref list[0], list.pop()); } catch (e) { caught = e instanceof TypeError; }
    String(caught) + String(calls);
  `)).toBe('true0');
});

test('the constraint is evaluated in the imported declaration’s environment', async () => {
  const dep = same + 'export { same, Point, Other };';
  const main = (name: string) => `
    import { same, ${name} } from "dep";
    const x: any = new ${name}();
    if (!same(x, x)) throw Error();
  `;
  expect(await observeModuleGraph({ dep, main: main('Point') })).toMatchObject({ status: 'fulfilled' });
  expect(await observeModuleGraph({ dep, main: main('Other') })).toMatchObject({
    status: 'rejected', errorClass: 'TypeError', bodyEntries: ['dep', 'main'],
  });
});

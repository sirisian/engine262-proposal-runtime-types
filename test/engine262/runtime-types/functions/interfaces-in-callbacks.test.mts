import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';

/**
 * #sec-interfaces-semantics, #sec-issignaturesubtype: what a call passes and
 * returns is received by value, so a function that takes an interface is one
 * that can be called with an instance of a class that has the members.
 */
const Types = "interface Named { name: string; } class User { name: string = 'ann'; } class Other { name: uint8 = 1; } ";
const block = (body: string): string => `let out; { ${Types}${body} } String(out);`;

test('a callback that takes an interface is given the elements that have its members', () => {
  for (const callback of ['(x: Named) => x.name', 'nameOf', '(x: { name: string }) => x.name', '(x: Named | null) => x === null ? "" : x.name', 'genericName']) {
    const before = 'interface Has<U: type> { name: U; } function nameOf(x: Named): string { return x.name; } function genericName<U: type>(x: Has.<U>): U { return x.name; } ';
    expect(evaluated(block(`${before}function f(xs: [].<User>): any { return xs.map(${callback}); } out = f([new User()]);`)), callback).toBe('ann');
    expect(evaluated(block(`${before}function each(xs: [].<User>, g: (x: User) => string): any { return g(xs[0]); } function f(xs: [].<User>): any { return each(xs, ${callback}); } out = f([new User()]);`)), callback).toBe('ann');
    expect(evaluated(block(`${before}const g: (x: User) => string = ${callback}; out = g(new User());`)), callback).toBe('ann');
  }
  expect(evaluated(block('function f(xs: [].<User>): any { let n = ""; xs.forEach((x: Named) => { n += x.name; }); return [n, xs.some((x: Named) => x.name === "ann"), xs.filter((x: Named) => x.name === "").length]; } out = f([new User()]);'))).toBe('ann,true,0');
  expect(evaluated(block('function f(xs: [].<User | null>): any { return xs.map((x: Named | null) => (x === null ? "none" : x.name)); } out = f([new User(), null]);'))).toBe('ann,none');
});

test('a function that returns such an instance returns the interface', () => {
  expect(evaluated(block('function make(): User { return new User(); } const g: () => Named = make; out = g().name;'))).toBe('ann');
  expect(evaluated(block('function make(): User { return new User(); } function name(g: () => Named | null): string { return g()?.name ?? ""; } out = name(make);'))).toBe('ann');
});

test('members are compared as they are where the value itself is passed', () => {
  expectStaticTypeError(`${Types} function f(xs: [].<Other>): any { return xs.map((x: Named) => x.name); }`);
  expectStaticTypeError(`${Types} function make(): Other { return new Other(); } const g: () => Named = make;`);
  expectStaticTypeError("interface Named { name: string; } class User { readonly name: string = 'a'; } function f(xs: [].<User>): any { return xs.map((x: Named) => x.name); }");
  expectStaticTypeError("interface Named { name: string; } class User { #name: string = 'a'; } function f(xs: [].<User>): any { return xs.map((x: Named) => x.name); }");
  // A reference is no value, and an array of users takes more than a name.
  expectStaticTypeError(`${Types} function nameOf(ref x: Named): string { return x.name; } const g: (ref x: User) => string = nameOf;`);
  expectStaticTypeError(`${Types} function f(xs: [].<User>): any { const ns: [].<Named> = xs; return ns; }`);
});

test('an interface and a class that refer to themselves', () => {
  expect(evaluated('let out; { interface Link { next(): Link | null; } class L { rest: L | null = null; next(): L | null { return this.rest; } } function size(x: Link): number { let n = 0; for (let at: Link | null = x; at !== null; at = at.next()) n += 1; return n; } '
    + 'function f(xs: [].<L>): any { return xs.map(size); } const a = new L(); a.rest = new L(); out = f([a, new L()]); } String(out);')).toBe('2,1');
});

test('the types themselves are related by what the class declares', () => {
  expect(evaluated(`${Types} String([Reflect.isAssignable(User, Named), Reflect.isAssignable(type (x: Named) => void, type (x: User) => void), Reflect.isAssignable(type () => User, type () => Named), Reflect.isAssignable(type (x: User) => void, type (x: Named) => void)]);`)).toBe('false,true,true,false');
});

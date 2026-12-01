import { expect, test } from 'vitest';
import { expectThrown, ok } from '../harness.mts';

/**
 * Spec: #sec-type-errors. A parameter that requires a value and that the call
 * supplies nothing for is a determinable violation - the parameter's type is at
 * the declaration and the argument count at the call. The run time made the
 * judgment already, reporting "undefined is not assignable to uint.<8>" from
 * the binding of the missing parameter; it is raised at the call instead.
 *
 * Every case is inside a function that is never called, so a rule firing only
 * at run time does not pass this file.
 */

const dead = (source: string) => `function __never() { ${source} }`;

test('an omitted argument must satisfy the whole union', () => {
  for (const source of [
    'function f(a: string | uint8) {} f();',
    'class C { m(a: boolean | uint8) {} } new C().m();',
    'type U = string | null; function f(a: U) {} f();',
    'function f<T: type>(a: T) {} f.<string | uint8>();',
  ]) {
    expectThrown(dead(source), 'supplies no argument for "a"');
  }
  expect(ok(dead('type U = string | uint8 | undefined; function f(a: U) {} f();'))).toBe(true);
  expect(ok(dead('function f<T: type>(a: T) {} f.<string | undefined>();'))).toBe(true);
});

test('a parameter requiring a value must be supplied', () => {
  expectThrown(dead('function f(a: uint8, b: uint8) {} f(uint8(1));'), 'supplies no argument');
  expectThrown(dead('function f(a: uint8) {} f();'), 'supplies no argument');
  expectThrown(dead('class C { m(a: uint8, b: uint8) {} } new C().m(uint8(1));'), 'supplies no argument');
  expectThrown(dead('class C { constructor(a: uint8, b: uint8) {} } let c = new C(uint8(1));'),
    'supplies no argument');
  expectThrown(dead('let g: (a: uint8, b: uint8) => void = (a, b) => {}; g(uint8(1));'),
    'supplies no argument');
});

test('a parameter nothing is required for', () => {
  // Each of these is satisfied by the call supplying nothing.
  expect(ok(dead('function f(a: uint8, b?: uint8) {} f(uint8(1));'))).toBe(true);
  expect(ok(dead('function f(a: uint8, b: uint8 = uint8(2)) {} f(uint8(1));'))).toBe(true);
  expect(ok(dead('function f(a: uint8, ...r: [].<uint8>) {} f(uint8(1));'))).toBe(true);
  expect(ok(dead('function f(...r: [].<uint8>) {} f();'))).toBe(true);
  // A type admitting *undefined* is satisfied by the *undefined* left behind,
  // and an untyped parameter is `any`, which admits it too.
  expect(ok(dead('function f(a: uint8 | undefined) {} f();'))).toBe(true);
  expect(ok(dead('function f(a, b) {} f(1);'))).toBe(true);
  expect(ok(dead('function f(a: uint8, b) {} f(uint8(1));'))).toBe(true);
});

test('the count is not the whole story, and where it is not the rule stands down', () => {
  // A SPREAD supplies as many arguments as its operand has elements, which is a
  // run-time fact.
  expect(ok(dead('function f(a: uint8, b: uint8) {} let r: [].<uint8> = []; f(...r);'))).toBe(true);

  // A NAMED argument fills a parameter by name, so the positional count says
  // nothing about which were filled - here `b` is filled and the defaulted `a`
  // is left alone.
  expect(ok(dead('function f(a: string = "d", b: string) { return a + b; } let q = f(b: "a");'))).toBe(true);

  // A REST may be FOLLOWED by parameters, so a parameter's index is not its
  // argument's index: `b` is filled from the last argument whatever the count.
  expect(ok(dead('function f(...a: [].<number>, b: string) { return b; } let q = f("x");'))).toBe(true);
  expect(ok(dead('function f(...a: [].<number>, b: string) { return b; } let q = f(1, 2, "x");'))).toBe(true);

  // An `any` callee is not judged.
  expect(ok(dead('let a: any = (x) => x; let q = a();'))).toBe(true);

  // An EXTRA argument at a direct call is a mistake, and this assertion used to
  // say the opposite. It cited the assignability rule of
  // #sec-issignaturesubtype - "a function that accepts fewer arguments than the
  // target supplies is admitted, since ECMAScript already ignores extra
  // arguments" - for a DIRECT CALL, which is the conflation the note at the end
  // of that clause exists to settle: "A call of `f` declared as `function f(a:
  // uint8) {}` with two arguments selects no signature and is an error, because
  // a signature is viable only for an argument list its arity accepts ... A
  // direct call is checked against what the author declared, where an extra
  // argument is a mistake worth catching at the site that made it;
  // assignability answers what a value can safely receive, where an extra
  // argument is ignored by the language itself. Both rules stand as written."
  //
  // So the two rules answer two questions, and this is the first one.
  expectThrown(dead('function f(a: uint8) {} f(uint8(1), uint8(2));'), 'takes at most');
  // And this is the second, unchanged: the wider TYPE is what the call is
  // checked against, so a call through it supplying what it declares is fine
  // however few of them `f` itself names.
  expect(ok(dead('function f(a: uint8) {} let g: (uint8, string) => void = f; g(uint8(1), "x");'))).toBe(true);
});

test('an OVERLOADED name is answered by resolution, not by this rule', () => {
  const O = 'function f(a: uint8): uint8 { return a; }'
    + ' function f(a: uint8, b: uint8): uint8 { return a; } ';
  expect(ok(dead(`${O}let q = f(uint8(1));`))).toBe(true);
  expect(ok(dead(`${O}let q = f(uint8(1), uint8(2));`))).toBe(true);
  // Where no arm accepts the count, resolution reports it - the better
  // diagnostic for a set than one parameter's name.
  expectThrown(dead(`${O}let q = f();`), 'no declared signature accepts');
});

test('a METHOD signature carries its parameters as a function does', () => {
  // A FunctionTypeParameter carries its NAME, and whether it is OPTIONAL, a
  // REST, or has a default. A record built from its type alone loses all four:
  // the name is only a diagnostic, but the other three decide whether a call
  // must supply anything, so an interface or object-type method declaring
  // `b?: uint8` had `b` reported as required and a correct call refused.
  expect(ok(dead('interface I { m(a: uint8, b?: uint8): void }'
    + ' function h(i: I) { i.m(uint8(1)); }'))).toBe(true);
  expect(ok(dead('let o: { m(a: uint8, b?: uint8): void } = { m(a, b) {} }; o.m(uint8(1));'))).toBe(true);
  expect(ok(dead('interface I { m(a: uint8, ...r: [].<uint8>): void }'
    + ' function h(i: I) { i.m(uint8(1)); }'))).toBe(true);
  expect(ok(dead('let o: { m(a: uint8, b: uint8 = uint8(2)): void } = { m(a, b) {} };'
    + ' o.m(uint8(1));'))).toBe(true);
  // A required one is still required, through either declaration.
  expectThrown(dead('interface I { m(a: uint8, b: uint8): void }'
    + ' function h(i: I) { i.m(uint8(1)); }'), 'supplies no argument');
  expectThrown(dead('let o: { m(a: uint8, b: uint8): void } = { m(a, b) {} }; o.m(uint8(1));'),
    'supplies no argument');
});

test('every signature kind names the parameter it reports', () => {
  // The message said "parameter 2" for a method where a function said "b",
  // because the class, interface and object-type builders dropped the name.
  for (const source of [
    'function f(a: uint8, b: uint8) {} f(uint8(1));',
    'class C { m(a: uint8, b: uint8) {} } new C().m(uint8(1));',
    'class C { static m(a: uint8, b: uint8) {} } C.m(uint8(1));',
    'class C { constructor(a: uint8, b: uint8) {} } let c = new C(uint8(1));',
    'let g: (a: uint8, b: uint8) => void = (a, b) => {}; g(uint8(1));',
    'interface I { m(a: uint8, b: uint8): void } function h(i: I) { i.m(uint8(1)); }',
    'let o: { m(a: uint8, b: uint8): void } = { m(a, b) {} }; o.m(uint8(1));',
  ]) {
    expectThrown(dead(source), '"b"');
  }
});

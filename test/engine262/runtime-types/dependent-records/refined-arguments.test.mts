import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-check-insertion: a constant that fails the refinement of the position
 * that takes it is a type error where it is written, at every row of the
 * table. For an argument the position is a parameter of the signature that the
 * call selects, whatever the form of the call. A constant that an expression
 * can produce is one that the position can take.
 */
const refused = (source: string, rule = 'rt-assignability'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const refusedAtRuntime = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};
const SMALL = 'type Small = uint8 where this < 10; ';
/** Each form with a constant that the refinement rejects, and with one that it admits. */
const judged = (forms: Record<string, (x: string) => string>): void => {
  for (const [name, form] of Object.entries(forms)) {
    refused(SMALL + form('20'));
    expect(evaluated(SMALL + form('5')), name).toBe('ran');
  }
};
const F = "function f(x: Small): string { return 'ran'; } ";

test('a refined parameter of a function judges the constants of a call', () => {
  judged({
    'a declaration': (x) => `${F}f(${x});`,
    'an expression': (x) => `(function (x: Small): string { return 'ran'; })(${x});`,
    'a constant that holds a function': (x) => `const f = function (x: Small): string { return 'ran'; }; f(${x});`,
    'a constant that holds an arrow function': (x) => `const f = (x: Small): string => 'ran'; f(${x});`,
    'a second name': (x) => `${F}const g = f; g(${x});`,
    'a parameter of a function type': (x) => `function g(f: (x: Small) => string): string { return f(${x}); } g((x: Small): string => 'ran');`,
    'a call signature': (x) => `interface I { (x: Small): string; } function g(f: I): string { return f(${x}); } g((x: Small): string => 'ran');`,
    'a generator': (x) => `function* f(x: Small): Generator.<string, void, void> { yield 'ran'; } f(${x}).next().value;`,
    'an async function': (x) => `async function f(x: Small): Promise.<void> {} f(${x}); 'ran';`,
    'a generic function': (x) => `function f<T: type>(x: Small, y: T): T { return y; } f(${x}, 'ran');`,
    'an optional call': (x) => `${F}f?.(${x});`,
    'a tagged template': (x) => `function f(s: any, x: Small): string { return 'ran'; } f\`a\${${x}}\`;`,
    'a decorator': (x) => `function f(x: Small): (t: any) => void { return () => {}; } @f(${x}) class X {} 'ran';`,
    'a named argument': (x) => `${F}f(x: ${x});`,
    'a spread of a fresh array': (x) => `${F}f(...[${x}]);`,
    'an argument before a spread': (x) => `function f(x: Small, ...xs: [].<uint8>): string { return 'ran'; } const u: [].<uint8> = [1]; f(${x}, ...u);`,
    'a rest': (x) => `function f(...xs: [].<Small>): string { return 'ran'; } f(1, ${x});`,
    'a member that a pattern takes': (x) => `function f({ a }: { a: Small }): string { return 'ran'; } f({ a: ${x} });`,
    'call': (x) => `${F}f.call(undefined, ${x});`,
    'apply': (x) => `${F}f.apply(undefined, [${x}]);`,
    'bind': (x) => `${F}f.bind(undefined, ${x})();`,
    'Reflect.apply': (x) => `${F}Reflect.apply(f, undefined, [${x}]);`,
  });
});

test('a refined parameter of a method, a constructor, an accessor and an operator does', () => {
  judged({
    'a method': (x) => `class C { m(x: Small): string { return 'ran'; } } new C().m(${x});`,
    'a static method': (x) => `class C { static m(x: Small): string { return 'ran'; } } C.m(${x});`,
    'a private method': (x) => `class C { #m(x: Small): string { return 'ran'; } t(): string { return this.#m(${x}); } } new C().t();`,
    'a method through super': (x) => `class C { m(x: Small): string { return 'ran'; } } class D extends C { t(): string { return super.m(${x}); } } new D().t();`,
    'a method of an object literal': (x) => `const o = { m(x: Small): string { return 'ran'; } }; o.m(${x});`,
    'a method of an interface': (x) => `interface I { m(x: Small): string; } class C implements I { m(x: Small): string { return 'ran'; } } const i: I = new C(); i.m(${x});`,
    'a constructor': (x) => `class C { constructor(x: Small) {} } new C(${x}); 'ran';`,
    'an inherited constructor': (x) => `class C { constructor(x: Small) {} } class D extends C {} new D(${x}); 'ran';`,
    'a constructor through super': (x) => `class C { constructor(x: Small) {} } class D extends C { constructor() { super(${x}); } } new D(); 'ran';`,
    'a construction of the class that the position gives': (x) => `class C { constructor(x: Small) {} } const c: C = new.(${x}); 'ran';`,
    'a construct signature': (x) => `type C = { new(x: Small): object }; function make(k: C): object { return new k(${x}); } 'ran';`,
    'a setter': (x) => `class C { set a(x: Small) {} } new C().a = ${x}; 'ran';`,
    'a binary operator': (x) => `class V { operator+(x: Small): string { return 'ran'; } } new V() + ${x};`,
    'an equality operator': (x) => `class V { operator==(x: Small): boolean { return true; } } new V() == ${x} ? 'ran' : 'other';`,
    'an index operator': (x) => `class V { operator[](x: Small): string { return 'ran'; } } new V()[${x}];`,
  });
});

test('a store judges the constant at the type of the place', () => {
  judged({
    'a field': (x) => `class C { a: Small = 5; } const c = new C(); c.a = ${x}; 'ran';`,
    'a field of this': (x) => `class C { a: Small = 5; t(): void { this.a = ${x}; } } new C().t(); 'ran';`,
    'a private field': (x) => `class C { #a: Small = 5; t(): void { this.#a = ${x}; } } new C().t(); 'ran';`,
    'a static field': (x) => `class C { static a: Small = 5; } C.a = ${x}; 'ran';`,
    'a member': (x) => `const o: { a: Small } = { a: 5 }; o.a = ${x}; 'ran';`,
    'an element': (x) => `const a: [].<Small> = [5]; a[0] = ${x}; 'ran';`,
    'a position of a tuple': (x) => `const a: [Small, uint8] = [5, 100]; a[0] = ${x}; 'ran';`,
    'a binding': (x) => `let a: Small = 5; a = ${x}; 'ran';`,
    'a binding, where it is nullish': (x) => `let a: Small | null = null; a ??= ${x}; 'ran';`,
    'a referenced binding': (x) => `let a: Small = 5; let ref r = a; r = ${x}; 'ran';`,
    'an array pattern': (x) => `let a: Small = 5; [a] = [${x}]; 'ran';`,
    'an object pattern': (x) => `let a: Small = 5; ({ p: a } = { p: ${x} }); 'ran';`,
    'a default of a pattern': (x) => `let a: Small = 5; const xs: [].<Small> = []; [a = ${x}] = xs; 'ran';`,
  });
});

test('every constant that an expression can produce is judged', () => {
  judged({
    'a conditional initializer': (x) => `function g(b: boolean): string { const a: Small = b ? ${x} : 5; return 'ran'; } g(true);`,
    'a conditional store': (x) => `function g(b: boolean): string { let a: Small = 5; a = b ? 5 : ${x}; return 'ran'; } g(true);`,
    'a conditional result': (x) => `function g(b: boolean): Small { return b ? ${x} : 5; } g(true); 'ran';`,
    'a conditional argument': (x) => `${F}function g(b: boolean): string { return f(b ? ${x} : 5); } g(true);`,
    'the last operand of a comma': (x) => `const a: Small = (0, ${x}); 'ran';`,
    'the other operand of a nullish one': (x) => `function g(n: Small | null): string { const a: Small = n ?? ${x}; return 'ran'; } g(null);`,
  });
  // The operand that a constant test rules out is never produced.
  expect(evaluated(`${SMALL}const a: Small = true ? 5 : 20; String(a);`)).toBe('5');
  expect(evaluated(`${SMALL}const a: Small = false ? 20 : 5; String(a);`)).toBe('5');
});

test('a value that is not a constant is left to the boundary', () => {
  refusedAtRuntime(`${SMALL}${F}function g(a: any): string { return f(a); } g(20);`);
  refusedAtRuntime(`${SMALL}class C { a: Small = 5; } function g(a: any): void { new C().a = a; } g(20);`);
  expect(evaluated(`${SMALL}${F}function g(a: any): string { return f(a); } g(5);`)).toBe('ran');
});

test('a union takes a constant that the clauses of one alternative admit', () => {
  const U = "type Low = uint8 where this < 10; type High = uint8 where this > 100; function f(x: Low | High | null): string { return 'ran'; } ";
  expect(evaluated(`${U}f(5);`)).toBe('ran');
  expect(evaluated(`${U}f(105);`)).toBe('ran');
  expect(evaluated(`${U}f(null);`)).toBe('ran');
  refused(`${U}f(50);`);
  refused(`${U}const a: Low | High = 50;`);
  refused("type A = { k: 'a', v: uint8 } where this.v < 10; type B = { k: 'a', v: uint8 } where this.v > 100; const x: A | B = { k: 'a', v: 50 };");
  expect(evaluated("type A = { k: 'a', v: uint8 } where this.v < 10; type B = { k: 'a', v: uint8 } where this.v > 100; const x: A | B = { k: 'a', v: 105 }; String(x.v);")).toBe('105');
  // A clause over the union is asked beside those of its alternatives.
  refused('type Low = uint8 where this < 10; type High = uint8 where this > 100; type E = (Low | High) where this !== 5; const a: E = 50;');
  refused('type Low = uint8 where this < 10; type High = uint8 where this > 100; type E = (Low | High) where this !== 5; const a: E = 5;');
  expect(evaluated('type Low = uint8 where this < 10; type High = uint8 where this > 100; type E = (Low | High) where this !== 5; const a: E = 6; String(a);')).toBe('6');
  // A member of an alternative can be refined, and take the constant.
  expect(evaluated(`${SMALL}const x: { a: Small } | null = { a: 5 }; String(x?.a);`)).toBe('5');
  refused(`${SMALL}const x: { a: Small } | null = { a: 20 };`);
  refused(`${SMALL}function f(x: [Small, Small] | null): void {} f([20, 1]);`);
  expect(evaluated(`${SMALL}function f(x: [Small, Small] | null): string { return 'ran'; } f([2, 1]);`)).toBe('ran');
});

/**
 * #sec-type-diagnostic-identity: the constant is what is wrong, and the clause
 * is why.
 */
test('the error is at the constant and names the clause as its origin', () => {
  const at = (program: string, constant: string): void => {
    const source = SMALL + program;
    const start = source.lastIndexOf(constant);
    const { diagnostic } = observeScript(source);
    expect(diagnostic, source).toMatchObject({ rule: 'rt-assignability', location: { start, end: start + constant.length } });
    expect(diagnostic?.related.find((location: { role: string }) => location.role === 'origin'), source).toMatchObject({ start: source.indexOf('where'), end: source.indexOf(';') });
  };
  at(`${F}f(20);`, '20');
  at('const o: { a: { b: Small } } = { a: { b: 20 } };', '20');
  at('const a: [].<Small> = [1, 2, 20];', '20');
  at('function g(b: boolean): Small { return b ? 5 : 20; }', '20');
});

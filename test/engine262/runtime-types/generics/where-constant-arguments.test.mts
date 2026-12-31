import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-constant-arguments: a clause that the constants of a call decide
 * is a type error at the call where it does not hold, whatever the form of the
 * call and of the declaration. The clause belongs to the signature the call
 * selects, so each form below is one case of the same rule. A clause that the
 * arguments do not decide is evaluated when the call runs.
 */
const refused = (source: string, rule = 'rt-where-unsatisfied'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const refusedAtRuntime = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};
/** Each form with a constant that its clause `x > 10` rejects, and with one that it admits. */
const judged = (forms: Record<string, (x: string) => string>): void => {
  for (const [name, form] of Object.entries(forms)) {
    refused(form('5'));
    expect(evaluated(form('15')), name).toBe('ran');
  }
};

const F = "function f(x: uint8): string where x > 10 { return 'ran'; } ";

test('a function is judged by the constants that a call of it passes', () => {
  judged({
    'a declaration': (x) => `${F}f(${x});`,
    'an uncalled body': (x) => `${F}function g(): string { return f(${x}); } 'ran';`,
    'an expression': (x) => `(function (x: uint8): string where x > 10 { return 'ran'; })(${x});`,
    'a constant that holds one': (x) => `const f = function (x: uint8): string where x > 10 { return 'ran'; }; f(${x});`,
    'a second name': (x) => `${F}const g = f; g(${x});`,
    'a generator': (x) => `function* f(x: uint8): Generator.<string, void, void> where x > 10 { yield 'ran'; } f(${x}).next().value;`,
    'an async function': (x) => `async function f(x: uint8): Promise.<void> where x > 10 {} f(${x}); 'ran';`,
    'an async generator': (x) => `async function* f(x: uint8) where x > 10 { yield 1; } f(${x}); 'ran';`,
    'an overload': (x) => `${F}function f(x: string): string { return x; } f(${x});`,
    'an optional call': (x) => `${F}f?.(${x});`,
    'a tagged template': (x) => `function f(s: any, x: uint8): string where x > 10 { return 'ran'; } f\`a\${${x}}\`;`,
    'a decorator': (x) => `function f(x: uint8): (t: any) => void where x > 10 { return () => {}; } @f(${x}) class X {} 'ran';`,
    'a constant argument by name': (x) => `${F}const k = ${x}; f(k);`,
    'a named argument': (x) => `${F}f(x: ${x});`,
    'an argument placed by name': (x) => `function f(y: string, x: uint8): string where x > 10 { return y; } f('ran', x: ${x});`,
    'a spread of a fresh array': (x) => `${F}f(...[${x}]);`,
  });
});

test('a generic function is judged by them with its type arguments written or inferred', () => {
  judged({
    'inferred': (x) => `function f<T: type>(x: uint8, y: T): T where x > 10 { return y; } f(${x}, 'ran');`,
    'written': (x) => `function f<T: type>(x: uint8, y: T): T where x > 10 { return y; } f.<string>(${x}, 'ran');`,
    'read by the clause': (x) => `function f<N: uint8>(x: uint8): string where x > N { return 'ran'; } f.<10>(${x});`,
    'defaulted': (x) => `function f<N: uint8 = 10>(x: uint8): string where x > N { return 'ran'; } f(${x});`,
  });
});

const M = "m(x: uint8): string where x > 10 { return 'ran'; } ";

test('a method is, however it is reached', () => {
  judged({
    'of an instance': (x) => `class C { ${M}} new C().m(${x});`,
    'of a class': (x) => `class C { static ${M}} C.m(${x});`,
    'private': (x) => `class C { #${M}t(): string { return this.#m(${x}); } } new C().t();`,
    'by a written key': (x) => `class C { ${M}} new C()['m'](${x});`,
    'an overload': (x) => `class C { ${M}m(x: string): string { return x; } } new C().m(${x});`,
    'generic': (x) => `class C { m<T: type>(x: uint8, y: T): T where x > 10 { return y; } } new C().m(${x}, 'ran');`,
    'of a generic class': (x) => `class C<N: uint8> { m(x: uint8): string where x > N { return 'ran'; } } new C.<10>().m(${x});`,
    'inherited': (x) => `class C { ${M}} class D extends C {} new D().m(${x});`,
    'through super': (x) => `class C { ${M}} class D extends C { t(): string { return super.m(${x}); } } new D().t();`,
    'static, through super': (x) => `class C { static ${M}} class D extends C { static t(): string { return super.m(${x}); } } D.t();`,
    'an override that keeps the clause': (x) => `class C { ${M}} class D extends C { m(x: uint8): string { return 'ran'; } } new D().m(${x});`,
    'of an object literal': (x) => `const o = { ${M}}; o.m(${x});`,
    'a function that a property holds': (x) => `${F}const o = { f }; o.f(${x});`,
    'a generator': (x) => `class C { *m(x: uint8): Generator.<string, void, void> where x > 10 { yield 'ran'; } } new C().m(${x}).next().value;`,
    'of an interface': (x) => `interface I { m(x: uint8): string where x > 10; } class C implements I { m(x: uint8): string { return 'ran'; } } const i: I = new C(); i.m(${x});`,
    'abstract': (x) => `abstract class A { abstract m(x: uint8): string where x > 10; } class C extends A { m(x: uint8): string { return 'ran'; } } const a: A = new C(); a.m(${x});`,
    'of an object type': (x) => `type O = { m(x: uint8): string where x > 10 }; const o: O = { m(x: uint8): string { return 'ran'; } }; o.m(${x});`,
  });
});

const K = 'constructor(x: uint8) where x > 10 {} ';

test('a construction is, by the constructor that it runs', () => {
  judged({
    'of a class': (x) => `class C { ${K}} new C(${x}); 'ran';`,
    'of a class expression': (x) => `const C = class { ${K}}; new C(${x}); 'ran';`,
    'of a generic class': (x) => `class C<T: type> { ${K}} new C.<string>(${x}); 'ran';`,
    'by an inherited constructor': (x) => `class C { ${K}} class D extends C {} new D(${x}); 'ran';`,
    'through super': (x) => `class C { ${K}} class D extends C { constructor() { super(${x}); } } new D(); 'ran';`,
    'through super in a class that nothing constructs': (x) => `class C { ${K}} class D extends C { constructor() { super(${x}); } } 'ran';`,
    'by an overload': (x) => `class C { ${K}constructor(x: string) {} } new C(${x}); 'ran';`,
    'of the class that the position gives': (x) => `class C { ${K}} const c: C = new.(${x}); 'ran';`,
    'of an application that the position gives': (x) => `class C<N: uint8> { constructor(x: uint8) where x > N {} } const c: C.<10> = new.(${x}); 'ran';`,
    'by a construct signature': (x) => `type C = { new(x: uint8): object where x > 10 }; function F(x) { this.x = x; } function make(k: C): object { return new k(${x}); } make(F); 'ran';`,
  });
});

test('a store to an accessor and an operator are calls too', () => {
  judged({
    'a setter': (x) => `class C { set a(x: uint8) where x > 10 {} } new C().a = ${x}; 'ran';`,
    'a static setter': (x) => `class C { static set a(x: uint8) where x > 10 {} } C.a = ${x}; 'ran';`,
    'a private setter': (x) => `class C { set #a(x: uint8) where x > 10 {} t(): void { this.#a = ${x}; } } new C().t(); 'ran';`,
    'an inherited setter': (x) => `class C { set a(x: uint8) where x > 10 {} } class D extends C {} new D().a = ${x}; 'ran';`,
    'a setter through super': (x) => `class C { set a(x: uint8) where x > 10 {} } class D extends C { t(): void { super.a = ${x}; } } new D().t(); 'ran';`,
    'a setter of an object literal': (x) => `const o = { set a(x: uint8) where x > 10 {} }; o.a = ${x}; 'ran';`,
    'a binary operator': (x) => `class V { operator+(x: uint8): string where x > 10 { return 'ran'; } } new V() + ${x};`,
    'an equality operator': (x) => `class V { operator==(x: uint8): boolean where x > 10 { return true; } } new V() == ${x} ? 'ran' : 'other';`,
    'an index operator': (x) => `class V { operator[](x: uint8): string where x > 10 { return 'ran'; } } new V()[${x}];`,
  });
});

/**
 * #sec-user-defined-conversions: a class takes the value of a boundary as the
 * construction with that value does, or by an operator that it declares.
 */
test('a value that a boundary converts to a class is an argument', () => {
  const C = `class C { ${K}} `;
  judged({
    'a binding': (x) => `${C}const c: C = ${x}; 'ran';`,
    'a name that holds the constant': (x) => `${C}const k = ${x}; const c: C = k; 'ran';`,
    'an argument': (x) => `${C}function f(c: C): string { return 'ran'; } f(${x});`,
    'a default': (x) => `${C}function f(c: C = ${x}): string { return 'ran'; } f();`,
    'a result': (x) => `${C}function f(): C { return ${x}; } f(); 'ran';`,
    'a field': (x) => `${C}class D { c: C = ${x}; } new D(); 'ran';`,
    'a member': (x) => `${C}const o: { c: C } = { c: ${x} }; 'ran';`,
    'an element': (x) => `${C}const cs: [].<C> = [15, ${x}]; 'ran';`,
    'a store': (x) => `${C}class D { c: C = 15; } const d = new D(); d.c = ${x}; 'ran';`,
    'an explicit conversion': (x) => `${C}const c = ${x} := C; 'ran';`,
    'an application': (x) => `class C<N: uint8> { constructor(x: uint8) where x > N {} } const c: C.<10> = ${x}; 'ran';`,
    'the constructor that the value selects': (x) => `class C { ${K}constructor(x: string) {} } const c: C = ${x}; 'ran';`,
    'an operator': (x) => `class C { operator C(x: uint8): C where x > 10 { return new C(); } } const c: C = ${x}; 'ran';`,
  });
  expect(evaluated(`${C}class D extends C { constructor(x: uint8) { super(20); } } const d: D = 5; 'ran';`)).toBe('ran');
  refusedAtRuntime(`${C}function f(x: uint8): void { const c: C = x; } f(5);`);
});

test('a call that another function makes is the call', () => {
  judged({
    'call': (x) => `${F}f.call(undefined, ${x});`,
    'apply': (x) => `${F}f.apply(undefined, [${x}]);`,
    'bind': (x) => `${F}f.bind(undefined, ${x})();`,
    'Reflect.apply': (x) => `${F}Reflect.apply(f, undefined, [${x}]);`,
    'Reflect.construct': (x) => `class C { ${K}} Reflect.construct(C, [${x}]); 'ran';`,
  });
});

test('a clause reads the part of an argument that a pattern or a rest takes', () => {
  refused("function f({ a }: { a: uint8 }): string where a > 10 { return 'ran'; } f({ a: 5 });");
  expect(evaluated("function f({ a }: { a: uint8 }): string where a > 10 { return 'ran'; } f({ a: 15 });")).toBe('ran');
  refused("function f({ a: { b } }: { a: { b: uint8 } }): string where b > 10 { return 'ran'; } f({ a: { b: 5 } });");
  refused("function f({ a = 5 }: { a?: uint8 }): string where a > 10 { return 'ran'; } function g(): string { return f({}); }", 'rt-unreachable-default');
  refused("function f({ a = 15 }: { a?: uint8 }): string where a < 10 where a > 1 { return 'ran'; } f({ a: 0 });", 'rt-unreachable-default');
  refused("function f([a, b]: [uint8, uint8]): string where a > b { return 'ran'; } f([1, 2]);");
  expect(evaluated("function f([a, b]: [uint8, uint8]): string where a > b { return 'ran'; } f([2, 1]);")).toBe('ran');
  refused("function f([a, ...b]: [].<uint8>): string where b.length > 1 { return 'ran'; } f([1, 2]);");
  expect(evaluated("function f([a, ...b]: [].<uint8>): string where b.length > 1 { return 'ran'; } f([1, 2, 3]);")).toBe('ran');
  refused("function f(...xs: [].<uint8>): string where xs.length > 1 { return 'ran'; } f(1);");
  expect(evaluated("function f(...xs: [].<uint8>): string where xs.length > 1 { return 'ran'; } f(1, 2);")).toBe('ran');
  refused("function f(...xs: [].<uint8>): string where xs.length > 0 { return 'ran'; } f();");
  refused("function f(x: uint8, ...xs: [].<uint8>): string where x > 10 { return 'ran'; } f(5, 20);");
});

test('a parameter that follows a rest reads the argument that the call binds it to', () => {
  const G = "function f(...xs: [].<uint8>, x: uint8): string where x > 10 { return 'ran'; } ";
  refused(`${G}f(20, 30, 5);`);
  refused(`${G}f(5);`);
  expect(evaluated(`${G}f(1, 2, 15);`)).toBe('ran');
  expect(evaluated(`${G}f(15);`)).toBe('ran');
});

test('a clause reads the default of a parameter that the call leaves out', () => {
  refused("function f(x: uint8, y: uint8 = 10): string where x > y { return 'ran'; } f(5);");
  expect(evaluated("function f(x: uint8, y: uint8 = 10): string where x > y { return 'ran'; } f(15);")).toBe('ran');
  refused("function f(x: uint8, y?: uint8): string where x > 10 || y !== undefined { return 'ran'; } f(5);");
  expect(evaluated("function f(x: uint8, y?: uint8): string where x > 10 || y !== undefined { return 'ran'; } f(5, 1);")).toBe('ran');
});

/**
 * #sec-construct-signatures: "An omitted scalar has the value *undefined*",
 * since the constructor initializes its own defaults.
 */
test('a construct signature reads undefined for a parameter that the construction leaves out', () => {
  const F7 = 'function F(n = 7) { this.n = n; } ';
  expect(evaluated(`type C = { new(n: number = 3): object where n === undefined }; ${F7}function make(k: C) { return new k(); } String(make(F).n);`)).toBe('7');
  refused(`type C = { new(n: number = 3): object where n !== undefined && n > 2 }; ${F7}function make(k: C) { return new k(); } make(F);`);
  // So the clause can't order it without a test for that (#sec-missing-operands).
  refused('type C = { new(n: number = 3): object where n > 2 };', 'rt-missing-operand');
});

test('what the arguments do not decide is left to the call', () => {
  refusedAtRuntime(`${F}const a: any = 5; f(a);`);
  refusedAtRuntime(`${F}function g(a: uint8): string { return f(a); } g(5);`);
  refusedAtRuntime(`function f(x: uint8, ...xs: [].<uint8>): string where x > 10 { return 'ran'; } const u: [].<uint8> = [1]; f(5, ...u);`);
  expect(evaluated(`${F}function g(a: uint8): string { return f(a); } g(15);`)).toBe('ran');
  // A spread can bind parameters by name, before those that a position binds.
  expect(evaluated("function f(x: uint8, y: uint8): string where x > 10 { return String(x) + ',' + String(y); } function g(u: any): string { return f(5, ...u); } g({ x: 11 });")).toBe('11,5');
});

test('a spread of an iterable leaves the arguments before it where they are', () => {
  refused("function f(x: uint8, y: string): string where x > 10 { return y; } function g(s: string): string { return f(5, ...s); }");
  refused("function f(x: uint8, y: uint8): string where x > 10 { return 'ran'; } function g(s: Iterable.<uint8>): string { return f(5, ...s); }");
});

test('a call that is never reached is not judged', () => {
  expect(evaluated(`${F}function g(): string { return 'returned'; f(5); } g();`)).toBe('returned');
  expect(evaluated(`${F}function g(a: boolean): string { if (a) return 'one'; else return 'two'; return f(5); } g(true);`)).toBe('one');
  expect(evaluated(`${F}function g(): string { while (true) { return 'left'; f(5); } } g();`)).toBe('left');
  expect(evaluated(`${F}let r = 'none'; try { class C { static { throw 1; f(5); } } } catch (e) { r = 'thrown'; } r;`)).toBe('thrown');
  refused(`${F}function g(a: boolean): string { if (a) return 'one'; return f(5); }`);
  refused(`${F}function g(): string { return 'returned'; function h(): string { return f(5); } }`);
});

/**
 * #sec-type-diagnostic-identity: the call is what is wrong, and the clause is
 * why.
 */
test('the error is at the call and names the clause as its origin', () => {
  const at = (source: string, call: string, clause = 'where x > 10'): void => {
    const { diagnostic } = observeScript(source);
    expect(diagnostic, source).toMatchObject({ rule: 'rt-where-unsatisfied', location: { start: source.indexOf(call), end: source.indexOf(call) + call.length } });
    expect(diagnostic?.related.find((location: { role: string }) => location.role === 'origin'), source).toMatchObject({ start: source.indexOf(clause), end: source.indexOf(clause) + clause.length });
  };
  at(`${F}f(15); f(5);`, 'f(5)');
  at(`class C { ${M}} const c = new C(); c.m(15); c.m(5);`, 'c.m(5)');
  at(`class C { ${K}} new C(5);`, 'new C(5)');
  at(`class C { ${K}} class D extends C { constructor() { super(5); } }`, 'super(5)');
});

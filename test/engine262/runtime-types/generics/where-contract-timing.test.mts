import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: a clause over a call's own values is checked before
 * the body, while each parameter still holds what was passed.
 * #sec-checked-contracts: a clause that names `return` is checked once a
 * result exists, whether a `return` produced it or the body ended without
 * one.
 */
const observe = (declaration: string, call: string, argument = '20'): string => evaluated(`var entered = 'no'; ${declaration}
  function g(v: uint8) { try { ${call}; } catch (e) { return entered + ':' + e.constructor.name; } return entered + ':none'; } g(${argument});`) as string;

test('a parameter contract stops the call before the body runs', () => {
  expect(observe("function f(x: uint8) where x > 100 { entered = 'yes'; return x; }", 'f(v)')).toBe('no:TypeError');
  expect(observe("function f(x: uint8) where x > 100 { entered = 'yes'; return x; }", 'f(v)', '120')).toBe('yes:none');
});

test('a body that ends without a return is held to the contract too', () => {
  expect(observe("function f(x: uint8) where x > 100 { entered = 'yes'; }", 'f(v)')).toBe('no:TypeError');
  expect(observe("function f(x: uint8): void where x > 100 { entered = 'yes'; }", 'f(v)', '120')).toBe('yes:none');
});

test('a body that assigns its parameter does not change what the contract judged', () => {
  expect(observe("function f(x: uint8) where x > 100 { x = 200; entered = 'yes'; return x; }", 'f(v)')).toBe('no:TypeError');
  expect(observe("function f(x: uint8) where x > 100 { x = 5; entered = 'yes'; return x; }", 'f(v)', '120')).toBe('yes:none');
});

test('every function form checks before its body', () => {
  expect(observe("class C { m(x: uint8) where x > 100 { entered = 'yes'; } }", 'new C().m(v)')).toBe('no:TypeError');
  expect(observe("class C { static m(x: uint8) where x > 100 { entered = 'yes'; } }", 'C.m(v)')).toBe('no:TypeError');
  expect(observe("const f = function (x: uint8) where x > 100 { entered = 'yes'; };", 'f(v)')).toBe('no:TypeError');
  expect(observe("const o = { m(x: uint8) where x > 100 { entered = 'yes'; } };", 'o.m(v)')).toBe('no:TypeError');
  expect(observe("function* f(x: uint8) where x > 100 { entered = 'yes'; }", 'f(v).next()')).toBe('no:TypeError');
});

test('a result contract is judged at a return and at the end of the body', () => {
  const f = "function f(x: uint8): uint8 where return > x { entered = 'yes'; return x + 1; }";
  expect(observe(f, 'f(v)', '5')).toBe('yes:none');
  const down = "function f(x: uint8): uint8 where return > x { entered = 'yes'; return x - 1; }";
  expect(observe(down, 'f(v)', '5')).toBe('yes:TypeError');
  const implicit = "function f(x: uint8) where return !== undefined || x > 100 { entered = 'yes'; }";
  expect(observe(implicit, 'f(v)')).toBe('yes:TypeError');
  expect(observe(implicit, 'f(v)', '120')).toBe('yes:none');
});

test('a contract with both halves checks each where it belongs', () => {
  const f = "function f(x: uint8): uint8 where x > 10 where return > x { entered = 'yes'; return x + 1; }";
  expect(observe(f, 'f(v)', '5')).toBe('no:TypeError');
  expect(observe(f, 'f(v)', '50')).toBe('yes:none');
});

/**
 * #sec-generic-where: a member that states no clause keeps the contract of
 * the member it implements or overrides. A call of it is held to that
 * contract before its body, and a constant call is decided where it is
 * written.
 */
test('an inherited contract is enforced before the implementing body', () => {
  const A = 'interface A { m(x: uint8): void where x > 100; } ';
  expect(observe(`${A}class C implements A { m(x: uint8): void { entered = 'yes'; } }`, 'new C().m(v)')).toBe('no:TypeError');
  expect(observe(`${A}class C implements A { m(x: uint8): void { entered = 'yes'; } }`, 'new C().m(v)', '120')).toBe('yes:none');
  expect(observe("abstract class P { abstract m(x: uint8): void where x > 100; } class C extends P { m(x: uint8): void { entered = 'yes'; } }", 'new C().m(v)')).toBe('no:TypeError');
  expect(observe("class P { m(x: uint8): void where x > 100 {} } class C extends P { m(x: uint8): void { entered = 'yes'; } }", 'new C().m(v)')).toBe('no:TypeError');
});

test('a constant call is decided against an inherited contract where it is written', () => {
  const refusedCall = (source: string): void => {
    expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
  };
  refusedCall('interface A { m(x: uint8): void where x > 100; } class C implements A { m(x: uint8): void {} } new C().m(20);');
  refusedCall('abstract class P { abstract m(x: uint8): void where x > 100; } class C extends P { m(x: uint8): void {} } new C().m(20);');
  refusedCall('class P { m(x: uint8): void where x > 100 {} } class C extends P { m(x: uint8): void {} } new C().m(20);');
  expect(evaluated('interface A { m(x: uint8): uint8 where x > 100; } class C implements A { m(x: uint8): uint8 { return x; } } String(new C().m(120));')).toBe('120');
});

/**
 * #sec-generic-where: a member that keeps the contracts of several members
 * is admitted where the parameter clauses of any one of them hold, since a
 * caller holding that member promised no more, and its result satisfies the
 * result clauses of every one, since each member's callers rely on theirs.
 */
test('two inherited parameter contracts admit a call that satisfies either', () => {
  const AB = 'interface A { m(x: uint8): uint8 where x > 100; } interface B { m(x: uint8): uint8 where x < 50; } class C implements A, B { m(x: uint8): uint8 { return x; } } ';
  const g = 'function g(v: uint8) { try { return String(new C().m(v)); } catch (e) { return e.constructor.name; } } ';
  expect(evaluated(`${AB}${g}g(120) + '/' + g(20) + '/' + g(70);`)).toBe('120/20/TypeError');
});

test('a base that states no clause admits every call', () => {
  const AB = 'interface A { m(x: uint8): uint8 where x > 100; } interface B { m(x: uint8): uint8; } class C implements A, B { m(x: uint8): uint8 { return x; } } ';
  const g = 'function g(v: uint8) { try { return String(new C().m(v)); } catch (e) { return e.constructor.name; } } ';
  expect(evaluated(`${AB}${g}g(120) + '/' + g(20);`)).toBe('120/20');
});

test('two inherited result contracts both hold of the result', () => {
  const AB = 'interface A { m(x: uint8): uint8 where return > 10; } interface B { m(x: uint8): uint8 where return < 50; } class C implements A, B { m(x: uint8): uint8 { return x; } } ';
  const g = 'function g(v: uint8) { try { return String(new C().m(v)); } catch (e) { return e.constructor.name; } } ';
  expect(evaluated(`${AB}${g}g(20) + '/' + g(5) + '/' + g(70);`)).toBe('20/TypeError/TypeError');
});

/**
 * #sec-generic-where: a clause a member inherits reads the type parameters of
 * the declaration that states it, at the arguments by which the receiver's
 * class reaches that declaration.
 */
test('an inherited clause reads the parameters of the declaration that states it', () => {
  const Sized = 'interface Sized<N: uint8> { take(i: uint8): void where i < N; } ';
  const g = (cls: string): string => `function g(v: uint8) { try { new ${cls}().take(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(5) + '/' + g(20);`;
  expect(evaluated(`${Sized}class T implements Sized.<10> { take(i: uint8): void {} } ${g('T')}`)).toBe('ran/TypeError');
  expect(evaluated(`${Sized}interface Ten extends Sized.<10> {} class T implements Ten { take(i: uint8): void {} } ${g('T')}`)).toBe('ran/TypeError');
  expect(evaluated(`${Sized}class A implements Sized.<10> { take(i: uint8): void {} } class B implements Sized.<100> { take(i: uint8): void {} } `
    + "function g(o: A | B, v: uint8) { try { o.take(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(new A(), 20) + '/' + g(new B(), 20);")).toBe('TypeError/ran');
});

test('an inherited clause reads a type parameter of its declaration as a type', () => {
  expect(evaluated('interface Typed<T: type> { same(x: any): boolean where x is T; } class C implements Typed.<uint8> { same(x: any): boolean { return true; } } '
    + "function g(v: any) { try { new C().same(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(1 := uint8) + '/' + g('s');")).toBe('ran/TypeError');
});

test('an override keeps a clause that reads its superclass\'s parameter', () => {
  expect(evaluated('class P<N: uint8> { take(i: uint8): void where i < N {} } class C extends P.<10> { take(i: uint8): void {} } '
    + "function g(v: uint8) { try { new C().take(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(5) + '/' + g(20);")).toBe('ran/TypeError');
});

test('a constant call is decided against a clause that reads its declaration\'s parameters', () => {
  const Sized = 'interface Sized<N: uint8> { take(i: uint8): void where i < N; } ';
  const unsatisfied = (source: string): void => {
    expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
  };
  unsatisfied(`${Sized}class T implements Sized.<10> { take(i: uint8): void {} } new T().take(20);`);
  unsatisfied(`${Sized}interface Ten extends Sized.<10> {} class T implements Ten { take(i: uint8): void {} } new T().take(20);`);
  unsatisfied('class P<N: uint8> { take(i: uint8): void where i < N {} } class C extends P.<10> { take(i: uint8): void {} } new C().take(20);');
  expect(observeScript(`${Sized}class T implements Sized.<10> { take(i: uint8): void {} } new T().take(5); 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
});

test('a generic class that forwards its parameter keeps the signature\'s contract', () => {
  const Sized = 'interface Sized<N: uint8> { take(i: uint8): void where i < N; } ';
  const g = "function g(v: uint8) { try { new T.<10>().take(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(5) + '/' + g(20);";
  expect(evaluated(`${Sized}class T<M: uint8> implements Sized.<M> { take(i: uint8): void {} } ${g}`)).toBe('ran/TypeError');
  expect(evaluated(`${Sized}class T<M: uint8> implements Sized.<M> { take(i: uint8): void where i < M {} } ${g}`)).toBe('ran/TypeError');
});

test('a member may restate or weaken a clause whose bound is its declaration\'s parameter', () => {
  const Sized = 'interface Sized<N: uint8> { take(i: uint8): void where i < N; } ';
  const g = "function g(v: uint8) { try { new T().take(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(5) + '/' + g(20) + '/' + g(120);";
  expect(evaluated(`${Sized}class T implements Sized.<10> { take(i: uint8): void where i < 10 {} } ${g}`)).toBe('ran/TypeError/TypeError');
  expect(evaluated(`${Sized}class T implements Sized.<10> { take(i: uint8): void where i < 50 {} } ${g}`)).toBe('ran/ran/TypeError');
  expect(observeScript(`${Sized}class T implements Sized.<10> { take(i: uint8): void where i < 5 {} }`))
    .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-implements-contract' } });
});

test('a clause is compared the same way wherever a member restates it', () => {
  const Sized = 'interface Sized<N: uint8> { take(i: uint8): void where i < N; } ';
  const accepted = (source: string): void => expect(observeScript(`${source} 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
  const stricter = (source: string, rule: string): void => {
    expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
  };
  // In a class that implements, in an interface that extends, in an override
  // of a superclass's member, and against an abstract member.
  accepted(`${Sized}class T implements Sized.<10> { take(i: uint8): void where i < 10 {} }`);
  accepted(`${Sized}interface Ten extends Sized.<10> { take(i: uint8): void where i < 10; }`);
  accepted(`${Sized}interface Ten extends Sized.<10> { take(i: uint8): void where i < 50; }`);
  accepted('class P<N: uint8> { take(i: uint8): void where i < N {} } class C extends P.<10> { take(i: uint8): void where i < 10 {} }');
  accepted('abstract class P<N: uint8> { abstract take(i: uint8): void where i < N; } class C extends P.<10> { take(i: uint8): void where i < 10 {} }');
  stricter(`${Sized}interface Ten extends Sized.<10> { take(i: uint8): void where i < 5; }`, 'rt-interface-heritage');
  stricter('class P<N: uint8> { take(i: uint8): void where i < N {} } class C extends P.<10> { take(i: uint8): void where i < 5 {} }', 'rt-inherited-contract');
});

test('a class that reaches one interface at two arguments keeps both contracts', () => {
  const Sized = 'interface Sized<N: uint8> { take(i: uint8): void where i < N; } ';
  const U = `${Sized}class T implements Sized.<10> { take(i: uint8): void {} } class U extends T implements Sized.<5> {} `;
  // A caller holding a U as a Sized.<10> may pass 7, so either reading admits the call.
  expect(evaluated(`${U}function g(v: uint8) { try { new U().take(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(3) + '/' + g(7) + '/' + g(12);`)).toBe('ran/ran/TypeError');
  expect(observeScript(`${U}new U().take(7); 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
});

test('a forwarding generic class compares its own clause with the signature it implements', () => {
  // For `class T<M: uint8> implements Sized.<M>` the signature's `N` is the
  // class's `M`, and a member's own clause must be shown to repeat or weaken
  // the signature's under that reading. What cannot be shown is refused.
  const Sized = 'interface Sized<N: uint8> { take(i: uint8): void where i < N; } ';
  const g = "function g(v: uint8) { try { new T.<10>().take(v); return 'ran'; } catch (e) { return e.constructor.name; } } g(5) + '/' + g(10) + '/' + g(20);";
  const refusedAtClass = (source: string): void => {
    expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-implements-contract' } });
  };
  // Repeats it, and weakens it by its operator against the same bound.
  expect(evaluated(`${Sized}class T<M: uint8> implements Sized.<M> { take(i: uint8): void where i < M {} } ${g}`)).toBe('ran/TypeError/TypeError');
  expect(evaluated(`${Sized}class T<M: uint8> implements Sized.<M> { take(i: uint8): void where i <= M {} } ${g}`)).toBe('ran/ran/TypeError');
  // An unrelated clause, a stricter operator, a constant, and another parameter of the class.
  refusedAtClass(`${Sized}class T<M: uint8> implements Sized.<M> { take(i: uint8): void where i > 200 {} }`);
  refusedAtClass('interface AtMost<N: uint8> { take(i: uint8): void where i <= N; } class T<M: uint8> implements AtMost.<M> { take(i: uint8): void where i < M {} }');
  refusedAtClass(`${Sized}class T<M: uint8> implements Sized.<M> { take(i: uint8): void where i < 10 {} }`);
  refusedAtClass(`${Sized}class T<M: uint8, K: uint8> implements Sized.<M> { take(i: uint8): void where i < K {} }`);
  // Two parameters are read by position.
  const Span = 'interface Span<A: uint8, B: uint8> { at(i: uint8): void where i >= A where i < B; } ';
  expect(observeScript(`${Span}class T<L: uint8, H: uint8> implements Span.<L, H> { at(i: uint8): void where i >= L where i < H {} } 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
  refusedAtClass(`${Span}class T<L: uint8, H: uint8> implements Span.<L, H> { at(i: uint8): void where i >= H where i < L {} }`);
  // A class that passes a constant is compared as before.
  expect(observeScript(`${Sized}class T<M: uint8> implements Sized.<10> { take(i: uint8): void where i < 10 {} } 'ok';`)).toMatchObject({ completion: { Type: 'normal' } });
});

test('each overload keeps the where clauses of the signatures it implements', () => {
  const number = 'm(x: uint8): string {return "number";} ';
  const string = 'm(x: string): string {return "string";} ';
  const probe = 'const o: any = new C(); function call(x: any) {try {return o.m(x);} catch(e) {return e.name;}} '
    + '[call(20 := uint8), call(120 := uint8), call("x"), call("okay")].join("/");';
  for (const methods of [number + string, string + number]) {
    expect(evaluated('abstract class P {m(x: uint8): string where x > 100;} class C extends P {' + methods + '}' + probe))
      .toBe('TypeError/number/string/string');
    expect(evaluated('interface I {m(x: uint8): string where x > 100;} interface S {m(x: string): string where x.length > 2;} '
      + 'class C implements I, S {' + methods + '}' + probe)).toBe('TypeError/number/TypeError/string');
  }
  expect(evaluated('abstract class P {m(x: uint8): string where return.length > 2;} '
    + 'class C extends P {m(x: uint8): string {return "no";} m(x: string): string {return "ok";}}' + probe))
    .toBe('TypeError/TypeError/ok/ok');
});

test('the required result is part of an interface call view', () => {
  const c = 'interface I {m(x: uint8): uint8 where return > 100;} class C implements I {'
    + 'm(x: uint8): string {return "s";} m(x: uint8): uint8 {return 20;}} const o = new C();';
  expect(evaluated(c + 'const s: string = o.m(1); s;')).toBe('s');
  expect(observeScript(c + 'const n: uint8 = o.m(1);')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('a clause-free override forwards the effective contract of its nearest implementation', () => {
  const base = 'abstract class A {m(x: uint8): uint8 where x > 100;} ';
  const use = 'class C extends B {m(x: string): string {return x;} m(x: uint8): uint8 {return x;}} '
    + 'const o: any = new C(); function f(x: any) {try {return String(o.m(x));} catch(e) {return e.name;}} '
    + '[f(20 := uint8), f(75 := uint8), f("s")].join("/");';
  expect(evaluated(base + 'class B extends A {m(x: uint8): uint8 {return x;}} ' + use)).toBe('TypeError/TypeError/s');
  expect(evaluated(base + 'class B extends A {m(x: uint8): uint8 where x > 50 {return x;}} ' + use)).toBe('TypeError/75/s');
  expect(evaluated(base + 'class B extends A {m(x: uint8): uint8 {return x;}} '
    + 'class C extends B {m(x: uint8): uint8 where x > 50 {return x;}} const c: any = new C(); String(c.m(75 := uint8));')).toBe('75');
});

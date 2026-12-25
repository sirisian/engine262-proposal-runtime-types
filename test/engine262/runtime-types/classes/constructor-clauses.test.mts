import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: a member that states no clause keeps the contract of the
 * member it overrides. A constructor overrides none: `super` calls the parent's
 * constructor, which checks its own clauses with the arguments it receives.
 */
const refused = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-where-unsatisfied' } });
};
const refusedAtRuntime = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};
const runs = (source: string): void => {
  expect(evaluated(source), source).toBe('ran');
};
const A = 'class A { constructor(x: uint8) where x > 10 {} } ';

test('a constructor does not take over the clauses of the one it calls', () => {
  runs(`${A}class B extends A { constructor(x: uint8) { super(20); } } new B(5); 'ran';`);
  runs(`${A}class B extends A { constructor(y: string) { super(20); } } new B('a'); 'ran';`);
  runs(`${A}class B extends A { constructor() { super(20); } } new B(); 'ran';`);
});

test('a constructor may ask for more, for less or for something else', () => {
  runs(`${A}class B extends A { constructor(x: uint8) where x < 5 { super(20); } } new B(1); 'ran';`);
  refused(`${A}class B extends A { constructor(x: uint8) where x < 5 { super(20); } } new B(6);`);
  runs(`${A}class B extends A { constructor(x: uint8) where x > 2 { super(20); } } new B(5); 'ran';`);
});

test('the clauses of the parent are checked with what super passes', () => {
  refused(`${A}class B extends A { constructor(x: uint8) { super(5); } }`);
  runs(`${A}class B extends A { constructor(x: uint8) { super(x); } } new B(20); 'ran';`);
  refusedAtRuntime(`${A}class B extends A { constructor(x: uint8) { super(x); } } new B(5);`);
});

test('a class that declares no constructor constructs with that of its parent', () => {
  refused(`${A}class B extends A {} new B(5);`);
  runs(`${A}class B extends A {} new B(20); 'ran';`);
  refusedAtRuntime(`${A}class B extends A {} const x: any = 5; new B(x);`);
});

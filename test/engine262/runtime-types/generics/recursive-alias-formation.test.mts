import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { Agent, ManagedRealm, setSurroundingAgent, EnsureCompletion, TypeDiagnosticOf, TypeEvaluationBudget } from '#self';

const original = 'type N<T: type> = { f: (N.<T>) => void }; type X = N.<uint8>; String(1);';

test('the reported function cycle forms a finite type at ordinary budgets', () => {
  for (const depth of [undefined, 8, 32, 64]) {
    setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
    const realm = new ManagedRealm(depth === undefined ? undefined : { typeEvaluationBudget: { depth } } as never);
    const completion = EnsureCompletion(realm.evaluateScriptSkipDebugger(original));
    expect(completion.Type).toBe('normal');
    expect((completion.Value as { stringValue(): string }).stringValue()).toBe('1');
  }
});

for (const [name, body] of [
  ['dynamic array', '{ value: T, children: [].<N.<T>> }'],
  ['nullable member', '{ value: T, next: N.<T> | null }'],
  ['function parameter', '{ value: T, f: (N.<T>) => void }'],
  ['function return', '{ value: T, f: () => N.<T> }'],
  ['call signature', '{ (N.<T>): T }'],
  ['arrow parameter', '(N.<T>) => T'],
  ['arrow result', '(T) => N.<T>'],
  ['receiver', '(this: N.<T>, T) => string'],
  ['nested callback', '((N.<T>) => void) => T'],
  ['overloaded call', '{ (N.<T>): T, (T): N.<T> }'],
  ['construct signature', '{ new (N.<T>): { x:T } }'],
  ['nullable callable', '((N.<T>) => T) | null'],
  ['nullable tuple', '[T, N.<T> | null]'],
  ['tuple with dynamic array', '[T, [].<N.<T>>]'],
] as const) {
  test(`${name}: completed applications retain structural identity and their arguments`, () => {
    const other = body.replaceAll('N.<T>', 'M.<T>');
    expect(evaluated(`type N<T: type> = ${body}; type M<T: type> = ${other};
      type A = N.<uint8>; type B = N.<uint8>; type C = M.<uint8>; type D = N.<string>;
      String(A === B) + ',' + String(A === C) + ',' + String(A === D);`)).toBe('true,true,false');
  });
}

test('a call-only alias and an arrow expose the same completed signature', () => {
  expect(evaluated(`type N<T:type> = { (N.<T>): T }; type A = N.<uint8>;
    type B = (B) => uint8; type C = (ref C) => uint8;
    const s = Reflect.getReflection(A).signatures[0];
    String(A === B) + ',' + String(A === C) + ',' + String(s.parameters[0].type === A)
      + ',' + String(s.return.type === uint8) + ',' + String(Reflect.makeType(Reflect.getReflection(B)) === A);`))
    .toBe('true,false,true,true,true');
});

test('mutual signatures keep the leaf reached after the recursive parameter', () => {
  expect(evaluated(`type A<T:type> = (B.<T>) => void; type B<T:type> = (T) => A.<T>;
    type N<U:type> = (U) => M.<U>; type M<U:type> = (N.<U>) => void;
    type X = A.<uint8>; type Y = A.<string>; type Z = M.<uint8>; type Q = B.<uint8>;
    String(X === Y) + ',' + String(X === Z) + ',' + String(Reflect.getReflection(Q).signatures[0].return.type === X);`))
    .toBe('false,true,true');
});

test('canonicalization preserves signature binders and the recursive argument substitution', () => {
  expect(evaluated(`type N<T:type> = <U:type>(N.<T>, U) => T;
    type M<T:type> = <V:type>(M.<T>, V) => T;
    type X = N.<uint8>; type Y = M.<uint8>; type Z = M.<string>;
    String(X === Y) + ',' + String(X === Z);`)).toBe('true,false');
  expect(evaluated(`type N<T:type, U:type = T> = (N.<U, T>) => T;
    type X = N.<uint8>; type Y = N.<uint8, uint8>; type Z = N.<uint8, string>;
    String(X === Y) + ',' + String(X === Z);`)).toBe('true,false');
});

test('recursive signatures work at calls and reject a conflicting result', () => {
  expect(evaluated(`type A = (A) => uint8; function self(n:A):uint8 { return 1; }
    const f:A = self; String(f(f));`)).toBe('1');
  const source = `type A = (A) => string; type B = (B) => uint8;
    function take(x:A) {} function bad(b:B):uint8 { return 1; }`;
  expect(observeScript(`${source} take(bad);`)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(evaluated(`${source} const x:any = bad; try { take(x); 'accepted'; } catch (e) { e.name; }`)).toBe('TypeError');
});

test('unions preserve recursive alternatives and complete every reflected position', () => {
  expect(evaluated(`type F = (F) => uint8; type G = (G) => string;
    type U = F | G; type V = G | F; type H = ((H) => uint8) | never;
    String(U === V) + ',' + String(Reflect.getReflection(U).members.length) + ',' + String(H === F);`))
    .toBe('true,2,true');
  expect(evaluated(`type U = { x: U | null } | { y: U | null };
    type V = { y: V | null } | { x: V | null };
    const arms = Reflect.getReflection(U).members;
    const count = t => Reflect.getReflection(Reflect.getReflection(t).properties[0].type).members.length;
    String(U === V) + ',' + String(Reflect.makeType(Reflect.getReflection(U)) === U) + ',' + arms.map(count).join(',');`))
    .toBe('true,true,3,3');
});

test('a dynamic element closes its own graph and nested boundaries still check every leaf', () => {
  expect(evaluated(`type A = [].<A>; type B = [].<[].<B>>;
    String(A === B) + ',' + String(Reflect.getReflection(A).element === A);`)).toBe('true,true');
  expect(evaluated(`type A = [].<A>; function f(a:A) { return a.length; }
    const a:any = [[[]]]; const b:any = [[0]]; let result = String(f(a));
    try { f(b); } catch (e) { result += '/' + e.name; } result;`)).toBe('1/TypeError');
  expect(evaluated(`type A = [uint8, [].<A>]; function f(a:A) {}
    const b:any = [1, [[2, [['x', []]]]]]; try { f(b); 'accepted'; } catch (e) { e.name; }`)).toBe('TypeError');
});

test('a nullable tuple recurs through a position and remains usable', () => {
  expect(evaluated(`type N<T:type> = [T, N.<T>] | null; type A = N.<uint8>; type B = null | [uint8, B];
    String(A === B) + ',' + String(Reflect.makeType(Reflect.getReflection(A)) === A);`)).toBe('true,true');
  expect(evaluated('type T = [uint8, T | null]; const t:T = [1, [2, null]]; String(t[0]);')).toBe('1');
});

test('mutual forward declarations close in either source order', () => {
  const a = 'type A<T: type> = { value: T, b: B.<T> | null };';
  const b = 'type B<T: type> = { a: A.<T> | null };';
  for (const declarations of [a + b, b + a]) {
    expect(evaluated(`${declarations} type X = A.<uint8>;
      const x: X = { value: 1, b: { a: { value: 2, b: null } } }; String(x.b?.a?.value);`)).toBe('2');
  }
});

for (const declaration of [
  'type N<T: type> = N.<T>;',
  'type N<T: type> = N.<T> | null;',
  'type N<T: type> = { (N.<T>): T, bad: N.<T> };',
  'type N<T: type> = { next: N.<T> };',
  'type N<T: type> = { next?: N.<T> };',
  'type N<T: type> = { next: [2].<N.<T>> };',
  'type N<T: type> = { next: [N.<T>] };',
  'type N<T: type> = { good: [].<N.<T>>, bad: N.<T> };',
  'type N<T: type> = M.<T>; type M<T: type> = N.<T>;',
]) {
  test(`invalid graph has a semantic diagnostic: ${declaration}`, () => {
    const observation = observeScript(`${declaration} type X = N.<uint8>; String(1);`);
    expect(observation).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
    expect(observation.diagnostic?.code).not.toBe('RT_TYPE_EVALUATION_LIMIT');
  });
}

test('refinement bases alone have no type to refine or lay out', () => {
  const result = observeScript('type N<T:type> = N.<T> where this !== null; type A = N.<uint8>;');
  expect(result).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(result.diagnostic?.code).toBe('RT_TYPE_EVALUATION');
  expect(result.diagnostic?.arguments.join(' ')).toContain('denotes no type');
});

test('a function edge does not excuse an independent inline cycle', () => {
  const observation = observeScript('type N<T: type> = { f: (B.<T>) => void }; '
    + 'type B<T: type> = { bad: B.<T> }; type X = N.<uint8>; String(1);');
  expect(observation).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(observation.diagnostic?.code).not.toBe('RT_TYPE_EVALUATION_LIMIT');
});

test('recursive edges preserve constraints instead of certifying the application', () => {
  const observation = observeScript('type N<T: type> = { f: (N.<T>) => void } where T === string; '
    + 'type X = N.<uint8>; String(1);');
  expect(observation).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
});

test('a finite cycle of different applications does not merge their payload contracts', () => {
  expect(evaluated('type N<T: type, U: type> = { value: T, f: (N.<U, T>) => void }; '
    + 'type A = N.<uint8, string>; type B = N.<string, uint8>; String(A === B);')).toBe('false');
});

test('phantom arguments do not make transparent completed graphs nominal', () => {
  expect(evaluated('type N<T: type> = { f: (N.<T>) => void }; '
    + 'type A = N.<uint8>; type B = N.<string>; String(A === B);')).toBe('true');
});

test('a runtime boundary checks nested members of the completed graph', () => {
  expect(evaluated('type N<T: type> = { value: T, next: N.<T> | null }; type X = N.<uint8>; '
    + 'function take(x: X) {} const bad: any = { value: 1, next: { value: "bad", next: null } }; '
    + 'try { take(bad); "accepted"; } catch (e) { e.constructor.name; }')).toBe('TypeError');
});

test('separate activations preserve captures while equal expansions may intern together', () => {
  expect(evaluated('function make<T: type>() { type N<U: type> = { value: T, next: N.<U> | null }; '
    + 'type R = N.<uint8>; return R; } '
    + 'const A = make.<uint8>(); const B = make.<string>(); const C = make.<uint8>(); '
    + 'String(A === B) + "," + String(A === C);')).toBe('false,true');
});

test('failed formation and exhaustion leave later evaluations independent', () => {
  setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
  const realm = new ManagedRealm();
  const sources = [
    '{ type Bad<T: type> = { x: Bad.<T> }; type X = Bad.<uint8>; }',
    '{ function wrap(T: type): type { return type [].<T>; } type G<T: type> = { f: (G.<wrap(T)>) => void }; type X = G.<uint8>; }',
  ];
  for (const source of sources) {
    const failure = EnsureCompletion(realm.evaluateScriptSkipDebugger(source));
    expect(failure.Type).toBe('throw');
    expect(TypeDiagnosticOf(failure.Value)?.errorClass).toBe('StaticTypeError');
    expect(TypeEvaluationBudget.BudgetSpent()).toBeNull();
    const success = EnsureCompletion(realm.evaluateScriptSkipDebugger(`{ ${original} }`));
    expect(success.Type).toBe('normal');
  }
});

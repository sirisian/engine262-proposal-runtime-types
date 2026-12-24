import { expect, test } from 'vitest';
import { evaluated, observeScript, realmWithPreprocessors } from '../harness.mts';
import { EnsureCompletion, TypeDiagnosticOf } from '#self';

/**
 * #sec-generic-where: every normal result of a member satisfies its own result
 * clauses and those of each declaration whose contract it keeps, so they are
 * judged as one sequence, at the member's result, its parameters and its
 * receiver. Clauses that no result satisfies together are a type error at the
 * declaration that brings the last of them. One that the others imply is none,
 * and neither are the entry clauses any part of it.
 */
const refused = (source: string, rule: string, message = ''): void => {
  const observed = observeScript(source);
  expect(observed, source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
  expect((observed.completion.Value as unknown as { HostDefinedMessageString?: string }).HostDefinedMessageString, source).toContain(message);
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

const OVERRIDE = 'rt-inherited-contract';
const IMPLEMENTS = 'rt-implements-contract';
const HERITAGE = 'rt-interface-heritage';
const INTERSECTION = 'rt-impossible-test';
const m = (clause: string, body = '{ return v; }'): string => `m(v: uint8): uint8 ${clause && `where return ${clause}`} ${body}`;

/** The ways two contracts reach one member, each stating one of two clauses. */
const MEETINGS: Record<string, [rule: string, program: (first: string, second: string) => string]> = {
  'an override': [OVERRIDE, (a, b) => `class B { ${m(a)} } class D extends B { ${m(b)} }`],
  'a static method': [OVERRIDE, (a, b) => `class B { static ${m(a)} } class D extends B { static ${m(b)} }`],
  'a getter': [OVERRIDE, (a, b) => `class B { k: uint8 = 1; get m(): uint8 where return ${a} { return this.k; } } class D extends B { get m(): uint8 where return ${b} { return this.k; } }`],
  'an async method': [OVERRIDE, (a, b) => `class B { async m(v: uint8): Promise.<uint8> where return ${a} { return v; } } class D extends B { async m(v: uint8): Promise.<uint8> where return ${b} { return v; } }`],
  'a generator': [OVERRIDE, (a, b) => `class B { *m(v: uint8): Generator.<uint8, uint8, void> where return ${a} { return v; } } class D extends B { *m(v: uint8): Generator.<uint8, uint8, void> where return ${b} { return v; } }`],
  'an abstract method': [OVERRIDE, (a, b) => `abstract class B { abstract ${m(a, ';')} } class D extends B { ${m(b)} }`],
  'a class between that states nothing': [OVERRIDE, (a, b) => `class B { ${m(a)} } class C extends B { ${m('')} } class D extends C { ${m(b)} }`],
  'a class expression': [OVERRIDE, (a, b) => `const D = class extends (class { ${m(a)} }) { ${m(b)} };`],
  'a partial class': [OVERRIDE, (a, b) => `class B { ${m(a)} } class D extends B {} partial class D { ${m(b)} }`],
  'an implementation': [IMPLEMENTS, (a, b) => `interface I { ${m(a, ';')} } class D implements I { ${m(b)} }`],
  'an implementation in a partial class': [IMPLEMENTS, (a, b) => `interface I { ${m(a, ';')} } class D {} partial class D implements I { ${m(b)} }`],
  'two interfaces': [IMPLEMENTS, (a, b) => `interface I { ${m(a, ';')} } interface J { ${m(b, ';')} } class D implements I, J { ${m('')} }`],
  'a base class and an interface': [IMPLEMENTS, (a, b) => `class B { ${m(a)} } interface J { ${m(b, ';')} } class D extends B implements J { ${m('')} }`],
  'a member that is inherited': [IMPLEMENTS, (a, b) => `class B { ${m(a)} } interface J { ${m(b, ';')} } class D extends B implements J {}`],
  'an interface of a base class': [IMPLEMENTS, (a, b) => `interface I { ${m(a, ';')} } interface J { ${m(b, ';')} } class B implements I { ${m('')} } class D extends B implements J {}`],
  'an interface that replaces a member': [HERITAGE, (a, b) => `interface I { ${m(a, ';')} } interface J extends I { ${m(b, ';')} }`],
  'an interface that extends two': [HERITAGE, (a, b) => `interface I { ${m(a, ';')} } interface J { ${m(b, ';')} } interface K extends I, J {}`],
  'an intersection of object types': [INTERSECTION, (a, b) => `type T = { ${m(a, ';')} } & { ${m(b, ';')} };`],
  'an intersection of interfaces': [INTERSECTION, (a, b) => `interface I { ${m(a, ';')} } interface J { ${m(b, ';')} } function f(x: I & J) {}`],
};

test.each(Object.entries(MEETINGS))('two contracts that no result satisfies are refused where they meet: %s', (_, [rule, program]) => {
  refused(program('> 10', '< 5'), rule, 'can never');
  refused(program('=== 3', '!== 3'), rule, 'can never');
  // Some result satisfies these together, though neither implies the other.
  accepted(program('> 10', '< 50'));
  // A clause that repeats another or is weaker states nothing wrong.
  accepted(program('> 10', '> 10'));
  accepted(program('> 10', '> 3'));
  accepted(program('> 3', '> 10'));
});

test('the error is at the clause or the entry that brings the contradiction, and names the other clause', () => {
  const at = (source: string, brings: string, other: string, ...message: string[]): void => {
    const observed = observeScript(source);
    const { location, related } = observed.diagnostic!;
    expect(source.slice(location!.start, location!.end), source).toBe(brings);
    expect(related.map(({ start, end, role }) => [role, source.slice(start, end)]), source).toEqual([['origin', other]]);
    for (const part of message) expect((observed.completion.Value as unknown as { HostDefinedMessageString: string }).HostDefinedMessageString).toContain(part);
  };
  const [I, J] = [`interface I { ${m('> 10', ';')} } `, `interface J { ${m('< 5', ';')} } `];
  at(`class B { ${m('> 10')} } class D extends B { ${m('< 5')} }`, 'where return < 5', 'where return > 10', '"where return < 5" can never succeed', '"where return > 10" of "B"');
  at(`${I}${J}class D implements I, J { ${m('')} }`, 'J', 'where return < 5', '"m" can never return', '"where return < 5" of "J" together with "where return > 10" of "I"');
  // A clause of the member's own that the two leave is not blamed.
  at(`${I}${J}class D implements I, J { ${m('< 100')} }`, 'J', 'where return < 5', '"where return > 10" of "I"');
  at(`${I}${J}interface K extends I, J {}`, 'J', 'where return < 5', '"where return > 10" of "I"');
  // Of several inherited clauses, one that takes part is named.
  at(`class B { m(v: uint8): uint8 where return !== 7 where return > 10 { return v; } } class D extends B { ${m('< 5')} }`, 'where return < 5', 'where return > 10');
  // The type that a member declares for its result can be what leaves none.
  at("class B { m(v: any): 'a' | 'b' where return === 'b' { return v; } } class D extends B { m(v: any): 'a' { return v; } }", "'a'", "where return === 'b'", '"m" can never return: no "\'a\'" satisfies');
  at(`interface I<N: uint8> { m(v: uint8): uint8 where return > N; } interface J<N: uint8> { m(v: uint8): uint8 where return < N; } class D implements I.<10>, J.<5> { ${m('')} }`,
    'J.<5>', 'where return < N', '"where return < N" of "J.<5>" together with "where return > N" of "I.<10>"');
});

test('a declaration that no result satisfies by itself is refused there alone', () => {
  // The first error is the declaration's own, and what inherits it adds none before it.
  refused('class B { m(v: uint8): uint8 where return > 10 where return < 5 { return v; } } class D extends B { m(v: uint8): uint8 where return < 9 { return v; } }', 'rt-impossible-test');
  refused(`class B { ${m('> 10')} } class D extends B { m(v: uint8): uint8 where return > 7 where return < 5 { return v; } }`, 'rt-impossible-test');
  const [B, C] = [`class B { ${m('> 10')} } `, `class C extends B { ${m('< 5')} } `];
  const source = `${B}${C}class D extends C { ${m('< 9')} }`;
  const { location } = observeScript(source).diagnostic!;
  expect(source.slice(location!.start, location!.end)).toBe('where return < 5');
});

test('three contracts that only together leave no result', () => {
  const three = (a: string, b: string, c: string): string => `class B { ${m(a)} } interface I { ${m(b, ';')} } class D extends B implements I { ${m(c)} }`;
  refused(three('> 3', '< 6', '=== 9'), IMPLEMENTS);
  refused(three('>= 5', '<= 5', '!== 5'), OVERRIDE, '"where return !== 5" can never succeed');
  accepted(three('>= 5', '<= 6', '!== 5'));
});

test('a formal reads as the parameter at its position', () => {
  const pair = (first: string, second: string): string => `class B { m(a: uint8, b: uint8): uint8 where return ${first} { return a; } } class D extends B { m(b: uint8, a: uint8): uint8 where return ${second} { return a; } }`;
  // The names are exchanged: `a` of B is the first parameter and `a` of D the second.
  refused(pair('> a', '< b'), OVERRIDE);
  refused(pair('> b', '<= a'), OVERRIDE);
  accepted(pair('> a', '< a'));
  accepted(pair('> b', '< b'));
  expect(evaluated(`${pair('> a', '< a').replaceAll('return a;', 'return 5;')} String(new D().m(3, 9));`)).toBe('5');
  // An implementation can leave out a parameter that the clauses read.
  const omitted = (op: string): string => `interface I { m(v: uint8, w: uint8): uint8 where return > w; } interface J { m(a: uint8, b: uint8): uint8 where return ${op} b; } class D implements I, J { m(v: uint8): uint8 { return v; } }`;
  refused(omitted('<'), IMPLEMENTS);
  accepted(omitted('>='));
  accepted(omitted('<').replace('< b', '< a'));
  // A guard on one is a guard on the other, and an entry clause is none.
  const guarded = (first: string, second: string): string => `class B { m(x: uint8): uint8 where if (x > 5) { return > 10 } { return x; } } class D extends B { m(y: uint8): uint8 where if (y ${first}) { return ${second} } { return y; } }`;
  accepted(guarded('> 5', '< 5'));
  accepted(guarded('<= 5', '< 5'));
  accepted('class B { m(x: uint8): uint8 where x > 9 where return > x { return x; } } class D extends B { m(y: uint8): uint8 where y > 1 where return < 3 { return y; } }');
});

test('a generic parameter reads as what the heritage binds it to', () => {
  const above = 'interface I<N: uint8> { m(v: uint8): uint8 where return > N; } ';
  const below = 'interface J<N: uint8> { m(v: uint8): uint8 where return < N; } ';
  refused(`${above}${below}class D implements I.<10>, J.<5> { ${m('')} }`, IMPLEMENTS);
  refused(`${above}${below}class D implements I.<10>, J.<11> { ${m('')} }`, IMPLEMENTS);
  accepted(`${above}${below}class D implements I.<10>, J.<12> { ${m('')} }`);
  refused(`${above}${below}class D<M: uint8> implements I.<M>, J.<M> { ${m('')} }`, IMPLEMENTS);
  accepted(`${above}${below}class D<K: uint8, M: uint8> implements I.<K>, J.<M> { ${m('')} }`);
  refused('class B<N: uint8> { m(v: uint8): uint8 where return > N { return v; } } class D extends B.<10> { m(v: uint8): uint8 where return < 5 { return v; } }', OVERRIDE);
  refused('class B<N: uint8> { m(v: uint8): uint8 where return > N { return v; } } class D<M: uint8> extends B.<M> { m(v: uint8): uint8 where return < M { return v; } }', OVERRIDE);
  // The clause of the class itself bounds the parameter.
  refused('class B<N: uint8> { m(v: uint8): uint8 where return > N { return v; } } class D<M: uint8> extends B.<M> where M > 10 { m(v: uint8): uint8 where return < 5 { return v; } }', OVERRIDE);
  accepted('class B<N: uint8> { m(v: uint8): uint8 where return > N { return v; } } class D<M: uint8> extends B.<M> where M < 10 { m(v: uint8): uint8 where return < 5 { return v; } }');
  // One interface at two arguments is two contracts, by a default as well.
  const is = 'interface I<N: uint8 = 5> { m(v: uint8): uint8 where return === N; } ';
  refused(`${is}class D implements I.<10>, I.<5> { ${m('')} }`, IMPLEMENTS);
  refused(`${is}class D implements I { ${m('> 5')} }`, IMPLEMENTS);
  accepted(`${is}class D implements I { ${m('> 4')} }`);
  refused(`${is}type A = I.<10>; class D implements A { ${m('< 5')} }`, IMPLEMENTS);
  // A generic parameter of the method has its position too.
  const generic = (op: string): string => `class B { m<N: uint8>(v: uint8): uint8 where return > N { return v; } } class D extends B { m<K: uint8>(v: uint8): uint8 where return ${op} K { return v; } }`;
  refused(generic('<'), OVERRIDE);
  accepted(generic('>='));
  const nullable = (first: string, second: string): string => `class B { m<T: type>(v: any): T | null where ${first} { return v; } } class D extends B { m<U: type>(v: any): U | null where ${second} { return v; } }`;
  refused(nullable('return !== null', 'return === null'), OVERRIDE);
  // The argument can itself be `null`.
  accepted(nullable('return is T', 'return === null'));
  // An intersection reads the parameters where it is written.
  refused(`${above}${below}function f<M: uint8>(x: I.<M> & J.<M>) {}`, INTERSECTION);
  accepted(`${above}${below}function f<M: uint8, K: uint8>(x: I.<M> & J.<K>) {}`);
  refused(`${above}${below}type T<M: uint8, K: uint8> = I.<M> & J.<K> where M >= K;`, INTERSECTION);
});

test('a clause about the receiver reads the one that the member has', () => {
  const floor = (op: string): string => `class B { floor: uint8 = 3; m(): uint8 where return > this.floor { return 9; } } class D extends B { m(): uint8 where return ${op} this.floor { return this.floor; } }`;
  refused(floor('<'), OVERRIDE);
  accepted(floor('>='));
  // Each class has its own private name, and `super` is that of the class that writes it.
  const hidden = `class B { #floor: uint8 = 10; m(v: uint8): uint8 where return > this.#floor { return v; } } class D extends B { #floor: uint8 = 30; m(v: uint8): uint8 where return < this.#floor { return v; } }`;
  expect(evaluated(`${hidden} String(new D().m(20));`)).toBe('20');
  // A clause that stores to what the next one reads runs between them: the member's own clauses come first.
  accepted('class R { n: uint8 = 0; } function bump(r: R): boolean { r.n = 9; return true; } class B { m(r: R): uint8 where return > r.n { return 5; } } class D extends B { m(r: R): uint8 where return < r.n && bump(r) { return 5; } }');
});

test('a name that means something else where the member is says nothing', () => {
  const nested = (outer: number, inner: number): string => `const LIMIT: uint8 = ${outer}; class B { m(v: uint8): uint8 where return > LIMIT { return v; } } { const LIMIT: uint8 = ${inner}; class D extends B { m(v: uint8): uint8 where return < LIMIT { return v; } } 'fine'; }`;
  accepted(nested(3, 10));
  // The same name for the same binding is one value.
  refused('const LIMIT: uint8 = 5; class B { m(v: uint8): uint8 where return > LIMIT { return v; } } class D extends B { m(v: uint8): uint8 where return < LIMIT { return v; } }', OVERRIDE);
});

test('a contract of an imported declaration is read where that is written', async () => {
  const base = `const LIMIT = 10; type Low = uint8 where this < 5; export interface I<N: uint8> { m(v: uint8): uint8 where return > N; }
    export class B { ${m('> 10')} low(v: any): uint8 where return is Low { return v; } bounded(v: uint8): uint8 where return > LIMIT { return v; } }`;
  const ruleOf = async (source: string): Promise<string | undefined> => {
    const realm = realmWithPreprocessors({ base });
    const completion = EnsureCompletion(await new Promise<unknown>((resolve) => realm.evaluateModule(`import { B, I } from "base"; ${source}`, 'main', resolve)) as never) as { Type: string, Value: { PromiseState?: string, PromiseResult?: unknown } };
    const error = completion.Type === 'throw' ? completion.Value : completion.Value.PromiseState === 'rejected' ? completion.Value.PromiseResult : undefined;
    return error && TypeDiagnosticOf(error as never)?.rule;
  };
  expect(await ruleOf(`class D extends B { ${m('< 5')} }`)).toBe(OVERRIDE);
  expect(await ruleOf(`class D implements I.<10> { ${m('< 5')} }`)).toBe(IMPLEMENTS);
  expect(await ruleOf(`class D extends B implements I.<5> { ${m('< 50')} }`)).toBeUndefined();
  // A name of the importing module that is spelled the same is another declaration.
  const low = (clause: string): string => `type Low = uint8 where this > 100; class D extends B { low(v: any): uint8 where ${clause} { return v; } }`;
  expect(await ruleOf(low('return < 3'))).toBeUndefined();
  expect(await ruleOf(low('return is Low'))).toBe(OVERRIDE);
  expect(await ruleOf('const LIMIT = 50; class D extends B { bounded(v: uint8): uint8 where return < 20 { return v; } }')).toBeUndefined();
});

test('the type of the result takes part', () => {
  const low = 'type Low = uint8 where this < 5; ';
  refused(`${low}class B { m(v: any): uint8 where return > 10 { return v; } } class D extends B { m(v: any): Low { return v; } }`, OVERRIDE, 'no "Low" satisfies "where return > 10" of "B"');
  accepted(`${low}class B { m(v: any): uint8 where return > 3 { return v; } } class D extends B { m(v: any): Low { return v; } }`);
  refused("class B { m(v: any): 'a' | 'b' where return === 'b' { return v; } } class D extends B { m(v: any): 'a' { return v; } }", OVERRIDE);
  // So does a test of the bare result, for a type whose values are true or false.
  const flag = (first: string, second: string): string => `class B { m(v: boolean): boolean where ${first} { return v; } } class D extends B { m(v: boolean): boolean where ${second} { return v; } }`;
  refused(flag('return', '!return'), OVERRIDE);
  refused(flag('!return', 'return === true'), OVERRIDE);
  accepted(flag('return', 'return !== false'));
  refused(`${low}interface I { m(v: any): Low; } interface J { m(v: any): uint8 where return > 10; } interface K extends I, J {}`, HERITAGE);
  refused(`${low}type T = { m(v: any): Low; } & { m(v: any): uint8 where return > 10; };`, INTERSECTION);
  // The promise of an async method is fulfilled with the result.
  refused("class B { async m(v: any): Promise.<'a' | 'b', any> where return === 'b' { return v; } } class D extends B { async m(v: any): Promise.<'a', any> { return v; } }", OVERRIDE);
  // One that never returns breaks no result clause.
  accepted("class B { m(v: any): uint8 where return > 10 { return v; } } class D extends B { m(v: any): never { throw new Error('no'); } }");
});

test('only the member that keeps both contracts is judged', () => {
  // Overloads are members of their own, and so are a static and an instance method of one name.
  accepted(`class B { ${m('> 10')} } class D extends B { m(v: string): string where return !== '' { return v; } }`);
  accepted(`class B { ${m('> 10')} } class D extends B { static ${m('< 5')} }`);
  accepted("class B { m(a: uint8): uint8 where return > 10 { return a; } m(a: string): uint8 where return < 5 { return 1; } } class D extends B { m(a: string): uint8 where return < 3 { return 1; } }");
  // What another subclass implements with a method of the base is no contract of this one.
  const base = `class B { ${m('')} } interface J { ${m('> 10', ';')} } class C extends B implements J {} `;
  accepted(`${base}class D extends B { ${m('< 5')} }`);
  refused(`${base}class D extends C { ${m('< 5')} }`, OVERRIDE);
  expect(evaluated(`${base}class D extends B { ${m('< 5')} } String(new D().m(3));`)).toBe('3');
});

test('a constant decides a contract that a partial class keeps', () => {
  refused(`class B { ${m('> 3')} } class D extends B {} partial class D { m(v: uint8): uint8 { return 1; } }`, 'rt-return-contract');
  expect(evaluated('class B { m(v: uint8): uint8 where v > 3 { return v; } } class D extends B {} partial class D { m(v: uint8): uint8 { return v; } } String(new D().m(5));')).toBe('5');
  // An abstract member is answered for by the class.
  accepted('abstract class B { abstract m(v: uint8): uint8; n(): uint8 { return 1; } } class D extends B { m(v: uint8): uint8 { return v; } } partial class D { n(): uint8 { return 2; } }');
});

test('generated members are refused as an exhaustive search answers', () => {
  let state = 31;
  const random = (n: number): number => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 16) % n;
  };
  const pick = <T,>(items: readonly T[]): T => items[random(items.length)]!;
  type Call = { result: number, argument: number, low: number, bound: number };
  type Operand = { text: string, of: (call: Call) => number };
  type Clause = { text: string, holds: (call: Call) => boolean };
  const compare: Record<string, (a: number, b: number) => boolean> = {
    '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '===': (a, b) => a === b, '!==': (a, b) => a !== b,
  };
  const limits = [3, 5, 8];
  const constant = (): Operand => {
    const value = pick(limits);
    return { text: String(value), of: () => value };
  };
  // Each declaration names the parameter as it likes, and one that is generic its own parameter.
  const operand = (parameter: string, generic?: Operand): Operand => pick<() => Operand>([
    constant, constant, constant, constant, () => ({ text: parameter, of: ({ argument }) => argument }), () => ({ text: 'this.low', of: ({ low }) => low }), () => generic ?? constant(),
  ])();
  const atom = (parameter: string, generic?: Operand): Clause => {
    const op = pick(Object.keys(compare));
    const { text, of } = operand(parameter, generic);
    return { text: `return ${op} ${text}`, holds: (call) => compare[op]!(call.result, of(call)) };
  };
  const clauseOf = (parameter: string, generic?: Operand): Clause => {
    const [a, b] = [atom(parameter, generic), atom(parameter, generic)];
    const [op, limit] = [pick(Object.keys(compare)), pick(limits)];
    const guard = (call: Call): boolean => compare[op]!(call.argument, limit);
    return pick<() => Clause>([
      () => a, () => a, () => a,
      () => ({ text: `${a.text} || ${b.text}`, holds: (call) => a.holds(call) || b.holds(call) }),
      () => ({ text: `if (${parameter} ${op} ${limit}) { ${a.text} } else { ${b.text} }`, holds: (call) => (guard(call) ? a : b).holds(call) }),
    ])();
  };
  // Two values below, between and above the limits stand for every value there, since each comparison has the result on one side.
  const numbers = [0, 2, 3, 4, 5, 6, 7, 8, 9, 255];
  const calls = numbers.flatMap((result) => numbers.flatMap((argument) => numbers.flatMap((low) => numbers.map((bound) => ({ result, argument, low, bound })))));
  let contradictory = 0;
  for (let n = 0; n < 80; n += 1) {
    const kept: Clause[] = [];
    const method = (generic?: Operand): string => {
      const parameter = pick(['x', 'y', 'z']);
      const clause = clauseOf(parameter, generic);
      if (random(5) === 0) return `m(${parameter}: uint8): uint8`;
      kept.push(clause);
      return `m(${parameter}: uint8): uint8 where ${clause.text}`;
    };
    /** A generic declaration applied to a constant or to the parameter of the class. */
    const generic = (): { argument: string, bound: Operand } => {
      const value = constant();
      return random(2) === 0 ? { argument: 'M', bound: { text: 'N', of: ({ bound }) => bound } } : { argument: value.text, bound: { text: 'N', of: value.of } };
    };
    const [base, first, second] = [generic(), generic(), generic()];
    const extended = random(2) === 0;
    const program = [
      ...(extended ? [`class B<N: uint8> { low: uint8 = 3; ${method(base.bound)} { return this.low; } }`] : []),
      `interface I<N: uint8> { ${method(first.bound)}; }`,
      `interface J<N: uint8> { ${method(second.bound)}; }`,
      `class D<M: uint8>${extended ? ` extends B.<${base.argument}>` : ''} implements I.<${first.argument}>, J.<${second.argument}> { ${extended ? '' : 'low: uint8 = 3; '}${method({ text: 'M', of: ({ bound }) => bound })} { return this.low; } }`,
    ].join(' ').replace(/interface (.)<N: uint8> \{/g, 'interface $1<N: uint8> { low: uint8;');
    const satisfiable = calls.some((call) => kept.every(({ holds }) => holds(call)));
    const observed = observeScript(program);
    // A clause that is wrong by itself is another error.
    if (observed.diagnostic?.rule === 'rt-impossible-test') continue;
    if (satisfiable) expect(observed, program).toMatchObject({ completion: { Type: 'normal' } });
    else {
      contradictory += 1;
      expect(observed, program).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
    }
  }
  expect(contradictory).toBeGreaterThan(15);
});

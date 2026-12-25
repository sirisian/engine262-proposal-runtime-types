import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: an application owes what the types of its declaration's
 * header owe, with its arguments in the place of the parameters: the heritage,
 * the interfaces and the member types of a class, the bases and the members of
 * an interface, the type that an alias names, and the parameters and the result
 * of a callable. The error is at the application whose argument is wrong, and
 * a body, which runs after it if at all, owes nothing there.
 */
const refused = (source: string, rule = 'rt-where-unsatisfied'): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
const throws = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};
const messageOf = (source: string): string => {
  const value = observeScript(source).completion.Value as { properties?: Iterable<[{ stringValue?(): string }, { Value?: { stringValue?(): string } }]> } | undefined;
  for (const [key, descriptor] of value?.properties ?? []) if (key?.stringValue?.() === 'message') return descriptor?.Value?.stringValue?.() ?? '';
  return '';
};
const A = 'class A<N: uint8> where N > 100 {}';

/** Each declaration `D`, over a parameter `M`, whose header applies `A` to it. */
const headers: readonly string[] = [
  'class D<M: uint8> extends A.<M> {}',
  'class D<M: uint8> { a: A.<M> | null = null; }',
  'class D<M: uint8> { static a: A.<M> | null = null; }',
  'class D<M: uint8> { accessor a: A.<M> | null = null; }',
  'class D<M: uint8> { #a: A.<M> | null = null; }',
  'class D<M: uint8> { get a(): A.<M> | null { return null; } }',
  'class D<M: uint8> { set a(value: A.<M> | null) {} }',
  'class D<M: uint8> { m(a: A.<M>): void {} }',
  'class D<M: uint8> { m(): A.<M> | null { return null; } }',
  'class D<M: uint8> { static m(a: A.<M>): void {} }',
  'class D<M: uint8> { constructor(a?: A.<M>) {} }',
  'class D<M: uint8> { a: [A.<M>, uint8] | null = null; }',
  'class D<M: uint8> { a: { b: A.<M> } | null = null; }',
  'class D<M: uint8> { a: ((x: A.<M>) => void) | null = null; }',
  'class D<M: uint8> { a: [].<A.<M>> = []; }',
  'type D<M: uint8> = A.<M>;',
  'type D<M: uint8> = { a: A.<M> | null };',
  'type D<M: uint8> = { m(a: A.<M>): void };',
  'type D<M: uint8> = (a: A.<M>) => void;',
  'interface D<M: uint8> { a: A.<M> | null; }',
  'interface D<M: uint8> { m(a: A.<M>): void; }',
  'interface D<M: uint8> { [key: string]: A.<M>; }',
];

test('an application in a type owes the clauses of what the header applies', () => {
  for (const header of headers) {
    refused(`${A} ${header} function f(d: D.<5>): void {}`);
    accepted(`${A} ${header} function f(d: D.<200>): void {}`);
    refused(`${A} ${header} function f<K: uint8>(d: D.<K>): void where K < 50 {}`);
    accepted(`${A} ${header} function f<K: uint8>(d: D.<K>): void where K < 150 {}`);
  }
});

test('a construction, a static member and a heritage owe them as a type does', () => {
  for (const header of headers.filter((source) => source.startsWith('class'))) {
    refused(`${A} ${header} new D.<5>();`);
    accepted(`${A} ${header} new D.<200>();`);
    refused(`${A} ${header} class E extends D.<5> {}`);
    refused(`${A} ${header} function f<K: uint8>(): void where K < 50 { new D.<K>(); }`);
  }
  refused(`${A} class D<M: uint8> { a: A.<M> | null = null; static s(): void {} } D.<5>.s();`);
  // #sec-class-value-origin-order: a later Script can replace a class of this one before the function runs.
  const late = `${A} class D<M: uint8> extends A.<M> {} function f(): void { new D.<5>(); }`;
  accepted(late);
  refused(`function g(): void { ${late} }`);
});

test('a call owes the clauses of the types of its parameters and its result', () => {
  for (const callee of ['function g<M: uint8>(a: A.<M> | null): void {}', 'function g<M: uint8>(a: null): A.<M> | null { return null; }', 'const g = function <M: uint8>(a: A.<M> | null): void {};']) {
    refused(`${A} ${callee} function f(): void { g.<5>(null); }`);
    accepted(`${A} ${callee} function f(): void { g.<200>(null); }`);
    refused(`${A} ${callee} function f<K: uint8>(): void where K < 50 { g.<K>(null); }`);
    accepted(`${A} ${callee} function f<K: uint8>(): void where K < 150 { g.<K>(null); }`);
  }
  refused(`${A} class X { g<M: uint8>(a: A.<M> | null): void {} } function f(x: X): void { x.g.<5>(null); }`);
});

test('an obligation passes through as many declarations as there are, renamed, reordered and with constants', () => {
  const P = 'class P<N: uint8, K: uint8> where N < K {}';
  const chain = `${P} class Q<X: uint8, Y: uint8> { p: P.<Y, X> | null = null; } type R<Z: uint8> = { q: Q.<Z, 5> | null }; interface S<W: uint8> { r: R.<W>; }`;
  refused(`${chain} function f(s: S.<5>): void {}`);
  refused(`${chain} function f<K: uint8>(s: S.<K>): void where K < 4 {}`);
  accepted(`${chain} function f(s: S.<6>): void {}`);
  expect(messageOf(`${chain} function f<K: uint8>(s: S.<K>): void where K < 4 {}`)).toBe('a "where" clause of "P", which this application applies, is not satisfied: "where N < K"');
});

test('the error is at the application whose argument is wrong, and names the clause that fails', () => {
  const D = `${A} class D<M: uint8> { a: A.<M> | null = null; }`;
  for (const [source, written, nodeType] of [
    [`${D} let d: D.<5> | null = null;`, 'D.<5>', 'TypeReference'],
    [`${D} new D.<5>();`, 'D.<5>', 'TypeArgumentsExpression'],
    [`${D} class E extends D.<5> {}`, 'D.<5>', 'TypeArgumentsExpression'],
    [`${D} function f<K: uint8>(d: D.<K>): void where K < 50 {}`, 'D.<K>', 'TypeReference'],
  ] as const) {
    expect(observeScript(source), source).toMatchObject({ diagnostic: {
      rule: 'rt-where-unsatisfied',
      location: { nodeType, start: source.lastIndexOf(written), end: source.lastIndexOf(written) + written.length },
      related: [{ role: 'origin', nodeType: 'WhereClause', start: source.indexOf('where N > 100') }],
    } });
    expect(messageOf(source)).toBe('a "where" clause of "A", which this application applies, is not satisfied: "where N > 100"');
  }
});

test('named arguments, defaults and packs bind the parameters of a header as anywhere else', () => {
  const P = 'class P<N: uint8, K: uint8 = 9> where N > K {}';
  refused(`${P} class D<M: uint8> { p: P.<M> | null = null; } let d: D.<5> | null = null;`);
  accepted(`${P} class D<M: uint8> { p: P.<M> | null = null; } let d: D.<10> | null = null;`);
  accepted(`${P} class D<M: uint8> { p: P.<K: 1, N: M> | null = null; } let d: D.<5> | null = null;`);
  refused(`${P} class D<M: uint8, J: uint8 = M> { p: P.<M, J> | null = null; } let d: D.<5> | null = null;`);
  accepted(`${P} class D<M: uint8, J: uint8 = M> { p: P.<M, J> | null = null; } let d: D.<5, 4> | null = null;`);
  const I = 'class I<...E: [].<uint8>> where E.length > 2 {}';
  refused(`${I} class D<...J: [].<uint8>> { i: I.<...J, 9> | null = null; } let d: D.<1> | null = null;`);
  accepted(`${I} class D<...J: [].<uint8>> { i: I.<...J, 9> | null = null; } let d: D.<1, 2> | null = null;`);
  refused(`${I} class D<...J: [].<uint8>> { i: I.<...J> | null = null; } function f<...K: [].<uint8>>(d: D.<...K>): void where K.length < 2 {}`);
});

test('a declaration that applies itself owes each application once, and a growing one as far as its type is followed', () => {
  refused(`${A} class Node<N: uint8> { a: A.<N> | null = null; next: Node.<N> | null = null; } let n: Node.<5> | null = null;`);
  accepted(`${A} class Node<N: uint8> { a: A.<N> | null = null; next: Node.<N> | null = null; } let n: Node.<200> | null = null;`);
  refused('class P<N: uint8, K: uint8> where N < 9 { swapped: P.<K, N> | null = null; } let p: P.<1, 200> | null = null;');
  accepted('class P<N: uint8, K: uint8> where N < 9 { swapped: P.<K, N> | null = null; } let p: P.<1, 2> | null = null;');
  const growing = (clause: string): string => `class G<...I: [].<uint8>>${clause} { next: G.<...I, 1> | null = null; }`;
  accepted(`${growing('')} let g: G.<1> | null = null;`);
  refused(`${growing(' where I.length < 3')} let g: G.<1> | null = null;`);
  expect(evaluated(`${growing(' where I.length < 9')} String(new G.<1>().next);`)).toBe('null');
  // Each level applies the one below it twice.
  const levels = Array.from({ length: 24 }, (_, i) => `class L${i + 1}<N: uint8> { a: L${i}.<N> | null = null; b: L${i}.<N> | null = null; }`).join(' ');
  refused(`class L0<N: uint8> where N > 100 {} ${levels} let l: L24.<5> | null = null;`);
  accepted(`class L0<N: uint8> where N > 100 {} ${levels} let l: L24.<200> | null = null;`);
});

test('an application passes on no argument that the parameter receiving it cannot hold', () => {
  const D = 'class A<N: uint8> {} class D<M: uint32> { a: A.<M> | null = null; }';
  refused(`${D} let d: D.<300> | null = null;`, 'rt-assignability');
  refused(`${D} function f<K: uint32>(d: D.<K>): void where K > 1000 {}`, 'rt-assignability');
  accepted(`${D} let d: D.<200> | null = null;`);
  accepted(`${D} function f<K: uint32>(d: D.<K>): void where K > 200 {}`);
});

/** A member's own clause can say for which arguments of its class the member is there. */
test('a member whose own clause refuses the arguments owes nothing for its signature', () => {
  const guarded = (clause: string): string => `${A} class D<M: uint8> { m(a: A.<M> | null): void where ${clause} {} n(): uint8 { return 1; } }`;
  expect(evaluated(`${guarded('M > 100')} String(new D.<5>().n());`)).toBe('1');
  accepted(`${guarded('M > 100')} function f(d: D.<5>): void {}`);
  refused(`${guarded('M > 100')} new D.<5>().m(null);`);
  for (const declaration of [
    guarded('M > 50'), `${A} interface D<M: uint8> { m(a: A.<M>): void where M > 50; }`, `${A} type D<M: uint8> = { m(a: A.<M>): void where M > 50 };`,
  ]) {
    accepted(`${declaration} let d: D.<5> | null = null;`);
    refused(`${declaration} let d: D.<60> | null = null;`);
    accepted(`${declaration} let d: D.<120> | null = null;`);
    // An argument that is not known owes the signature unless it can be one that the clause refuses.
    accepted(`${declaration} function f<K: uint8>(d: D.<K>): void where K < 90 {}`);
    refused(`${declaration} function f<K: uint8>(d: D.<K>): void where K > 50 && K < 90 {}`);
  }
  // A clause that a call decides says nothing for the class.
  refused(`${A} class D<M: uint8> { m(a: A.<M> | null, k: uint8): void where k > 3 {} } let d: D.<5> | null = null;`);
  // The clause of one member is none of another's.
  refused(`${A} class D<M: uint8> { m(): void where M > 50 {} n(a: A.<M> | null): void {} } let d: D.<5> | null = null;`);
});

test("a member's clause decides at run time what an application owes for an interface's signature", () => {
  const J = `${A} interface J<M: uint8> { m(a: A.<M> | null): void where M > 50; } function given(n: uint8): uint8 { return n; } const v: any = { m(a) {} };`;
  expect(evaluated(`${J} String(v is J.<given(5)>);`)).toBe('true');
  throws(`${J} v is J.<given(60)>;`);
  const K = `${J} interface K<M: uint8> { j: J.<M> | null; } const w: any = { j: null };`;
  expect(evaluated(`${K} String(w is K.<given(5)>);`)).toBe('true');
  throws(`${K} w is K.<given(60)>;`);
});

test('a body owes nothing at the application', () => {
  const G = 'function g<N: uint8>(): void where N > 100 {}';
  accepted(`${G} class D<M: uint8> { m(): void { g.<M>(); } } new D.<5>();`);
  throws(`${G} class D<M: uint8> { m(): void { g.<M>(); } } new D.<5>().m();`);
  accepted(`${A} function g<M: uint8>(): void { let a: A.<M> | null = null; } function f(): void { g.<5>(); }`);
  throws(`${A} class D<M: uint8> { a: any = new A.<M>(); } new D.<5>();`);
});

test('a body that chooses by its argument owes nothing for what the argument does not reach', () => {
  const L = 'type L<N: uint8> = uint8 where N > 100;';
  for (const body of [
    'if (M > 100) { let a: L.<M> = 1; }', 'if (M <= 100) return; let a: L.<M> = 1;', 'M > 100 ? (1 := L.<M>) : 0;', 'M > 100 && (1 := L.<M>);', 'M <= 100 || (1 := L.<M>);',
  ]) {
    accepted(`${L} function g<M: uint8>(): void { ${body} } g.<5>();`);
    accepted(`${L} function g<M: uint8>(): void { ${body} } g.<200>();`);
  }
  refused(`${L} function g<M: uint8>(): void { if (M < 50) { let a: L.<M> = 1; } } g.<5>();`);
});

/** What the types of a header owe together, every application of the declaration owes. */
test('a header whose types contradict each other is refused where it is written', () => {
  const pair = 'class Low<N: uint8> where N < 9 {} class High<N: uint8> where N > 20 {}';
  for (const header of [
    'class D<M: uint8> { a: Low.<M> | null = null; b: High.<M> | null = null; }',
    'class D<M: uint8> extends Low.<M> { b: High.<M> | null = null; }',
    'class D<M: uint8> { a: [Low.<M>, High.<M>] | null = null; }',
    'class D<M: uint8> { m(a: Low.<M>): void {} n(b: High.<M>): void {} }',
    'type D<M: uint8> = Low.<M> | High.<M>;',
    'type D<M: uint8> = { a: Low.<M>, b: High.<M> };',
    'interface D<M: uint8> { a: Low.<M>; b: High.<M>; }',
    'function d<M: uint8>(a: Low.<M>, b: High.<M>): void {}',
    'function d<M: uint8>(a: Low.<M>): High.<M> | null { return null; }',
  ]) refused(`${pair} ${header}`);
  expect(messageOf(`${pair} class D<M: uint8> { a: Low.<M> | null = null; b: High.<M> | null = null; }`))
    .toBe('a "where" clause of "High" is not satisfied by this application together with "Low.<M>": "where N > 20"');
  // They can be of two parameters, meet by way of a third type, or be of members that are never there together.
  accepted(`${pair} class D<M: uint8, K: uint8> { a: Low.<M> | null = null; b: High.<K> | null = null; }`);
  refused(`${pair} class Less<N: uint8, K: uint8> where N < K {} class D<M: uint8, K: uint8> { a: High.<M> | null = null; l: Less.<M, K> | null = null; b: Low.<K> | null = null; }`);
  accepted(`${pair} class D<M: uint8> { m(a: Low.<M>): void where M < 9 {} n(b: High.<M>): void where M > 20 {} }`);
  refused('class P<...I: [].<uint8>> where I.length > 2 {} class Q<...I: [].<uint8>> where I.length < 2 {} function f<...J: [].<uint8>>(p: P.<...J>, q: Q.<...J>): void {}');
});

test('a member that no application of its class can call is refused at its clause', () => {
  refused(`${A} class D<M: uint8> { a: A.<M> | null = null; m(): void where M < 50 {} }`, 'rt-impossible-test');
  refused(`${A} class D<M: uint8> { m(): void where M < 50 {} a: A.<M> | null = null; }`, 'rt-impossible-test');
  refused(`${A} interface D<M: uint8> { a: A.<M> | null; m(): void where M < 50; }`, 'rt-impossible-test');
  expect(messageOf(`${A} class D<M: uint8> { a: A.<M> | null = null; m(): void where M < 50 {} }`))
    .toBe('"where M < 50" can never succeed: no value satisfies it together with "A.<M>", which is applied around it');
  accepted(`${A} class D<M: uint8> { a: A.<M> | null = null; m(): void where M < 150 {} }`);
});

test('what a header owes states nothing, so a clause may state it as well, and a body may test it', () => {
  accepted(`${A} class D<M: uint8> { a: A.<M> | null = null; m(b: A.<M>): void where M > 100 {} }`);
  accepted(`${A} class D<M: uint8> where M > 100 { a: A.<M> | null = null; }`);
  accepted(`${A} function f<M: uint8>(a: A.<M>): uint8 { if (M < 50) return 1; return 2; }`);
  accepted(`${A} class Low<N: uint8> where N < 9 {} function f<M: uint8>(a: A.<M>): void { let b: Low.<M> | null = null; }`);
});

test('a default that a type of the header rejects can never be taken', () => {
  for (const header of [
    'class D<M: uint8 = 5> { a: A.<M> | null = null; }', 'class D<M: uint8 = 5> extends A.<M> {}', 'type D<M: uint8 = 5> = A.<M> | null;',
    'interface D<M: uint8 = 5> { a: A.<M> | null; }', 'function d<M: uint8 = 5>(a: A.<M>): void {}',
  ]) {
    refused(`${A} ${header}`, 'rt-unreachable-default');
    accepted(`${A} ${header.replace('= 5>', '= 200>')}`);
  }
  refused('class P<N: uint8, K: uint8> where N < K {} class D<M: uint8 = 5, J: uint8 = M> { p: P.<M, J> | null = null; }', 'rt-unreachable-default');
  refused('class B<N: uint8> {} class D<M: uint16 = 300> { b: B.<M> | null = null; }', 'rt-unreachable-default');
  // One that reads a parameter without a default is decided by each application.
  accepted('class P<N: uint8, K: uint8> where N < K {} class D<M: uint8, J: uint8 = 1> { p: P.<M, J> | null = null; }');
  accepted(`${A} class D<M: uint8 = 5> { m(a: A.<M>): void where M > 100 {} }`);
});

test('the constraint of a type parameter is of the header, and so is a default for an application that takes it', () => {
  const bounded = `${A} class D<M: uint8, T: type extends A.<M> | uint8> {}`;
  refused(`${bounded} let d: D.<5, uint8> | null = null;`);
  accepted(`${bounded} let d: D.<200, uint8> | null = null;`);
  for (const declaration of [
    'class D<M: uint8, T: type = A.<M>> {}', 'type D<M: uint8, T: type = A.<M>> = T;', 'interface D<M: uint8, T: type = A.<M>> { t: T; }', 'class D<M: uint8, T: type = [A.<M>, uint8]> {}',
  ]) {
    refused(`${A} ${declaration} let d: D.<5> | null = null;`);
    refused(`${A} ${declaration} let d: D.<M: 5> | null = null;`);
    accepted(`${A} ${declaration} let d: D.<200> | null = null;`);
    accepted(`${A} ${declaration} let d: D.<5, uint8> | null = null;`);
    accepted(`${A} ${declaration} let d: D.<T: uint8, M: 5> | null = null;`);
    refused(`${A} ${declaration} function f<K: uint8>(d: D.<K>): void where K < 50 {}`);
    accepted(`${A} ${declaration} function f<K: uint8>(d: D.<K, uint8>): void where K < 50 {}`);
  }
  refused(`${A} function g<M: uint8, T: type = A.<M>>(): void {} function f(): void { g.<5>(); }`);
  accepted(`${A} function g<M: uint8, T: type = A.<M>>(): void {} function f(): void { g.<5, uint8>(); }`);
  // The default of the first is right for whoever gives the second.
  const both = `${A} class D<M: uint8 = 5, T: type = A.<M>> {}`;
  accepted(`${both} let d: D.<T: uint8> | null = null;`);
  refused(`${both} let d: D.<> | null = null;`);
  refused(`${both} let d: D | null = null;`);
  // A default that the header contradicts can be taken by no application.
  refused(`${A} class Low<N: uint8> where N < 9 {} class D<M: uint8, T: type = A.<M>> { b: Low.<M> | null = null; }`);
});

/**
 * An application of a declaration is refused exactly where the evaluation of
 * the types of its header, or its own clause, fails for the argument.
 */
test('the early refusal of an application is the failure that its evaluation has', () => {
  const clauses = ['N > 2', 'N < 4', 'N === 3', 'N !== 3', 'N > 1 && N < 4', 'N < 1 || N > 4'];
  const members: readonly ((type: string) => string)[] = [(t) => `a: ${t} | null = null;`, (t) => `a: [${t}, ${t}] | null = null;`, (t) => `static a: { b: ${t} } | null = null;`];
  clauses.forEach((clause, i) => {
    const own = clauses[(i + 2) % clauses.length]!.replaceAll('N', 'M');
    const declarations = `class A<N: uint8> where ${clause} {} class D<M: uint8> where ${own} { ${members[i % members.length]!('A.<M>')} }`;
    const early: boolean[] = [];
    const late: boolean[] = [];
    // A declaration that no argument satisfies is refused itself.
    if (observeScript(`${declarations} 0;`).completion.Type !== 'normal') return;
    for (let n = 0; n < 7; n += 1) {
      early.push(observeScript(`${declarations} let d: D.<${n}> | null = null;`).completion.Type === 'normal');
      late.push(evaluated(`${declarations} const T: any = D; let ok = true; try { new T.<${n}>(); } catch (e) { ok = false; } String(ok);`) === 'true');
    }
    expect(early, declarations).toEqual(late);
  });
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-specialization: an application whose arguments name the
 * parameters of the generic declaration that writes it has no arguments to be
 * judged with until that declaration is applied. A class's fields, an
 * interface's members and what they are made of are written once, and each
 * application of the declaration completes them with its own arguments: it
 * binds, converts and judges what the declaration could only carry.
 */
const accepted = (source: string): void => {
  expect(observeScript(source)).toMatchObject({ completion: { Type: 'normal' } });
};
/** The failure of a specialization that no early judgment sees. */
const throws = (source: string): void => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
};
const A = 'class A<N: uint8> where N > 2 {}';
// A computed argument is known only where it runs.
const K = 'function five(): uint8 { return 5; } function one(): uint8 { return 1; }';

test('a field typed by a constrained class over the class parameter is declared, and completed by each application', () => {
  for (const field of [
    'a: A.<M> | null = null;', 'static a: A.<M> | null = null;', '#a: A.<M> | null = null; get a() { return this.#a; }', 'accessor a: A.<M> | null = null;',
    'a: [A.<M>, A.<M>] | null = null;', 'a: { b: A.<M> | null } | null = null;', 'a: ((x: A.<M>) => A.<M>) | null = null;',
  ]) {
    accepted(`${A} class B<M: uint8> { ${field} } 'declared';`);
    expect(evaluated(`${A} class B<M: uint8> { ${field} } String(${field.startsWith('static') ? 'B.<5>.a' : 'new B.<5>().a'});`)).toBe('null');
    throws(`${A} ${K} class B<M: uint8> { ${field} } new B.<one()>();`);
    accepted(`${A} ${K} class B<M: uint8> { ${field} } new B.<five()>();`);
  }
});

test('the field holds instances of the class that the argument selects', () => {
  const B = `${A} class B<M: uint8> { a: A.<M> | null = null; }`;
  expect(evaluated(`${B} const b = new B.<5>(); b.a = new A.<5>(); String(b.a instanceof A);`)).toBe('true');
  expect(evaluated(`${B} const b: any = new B.<5>(); try { b.a = new A.<6>(); 'stored'; } catch (e) { e.name; }`)).toBe('TypeError');
  expect(evaluated('class A<N: uint8> where N > 2 { n: uint8 = N; } class B<M: uint8> { a: A.<M> = new A.<M>(); } String(new B.<5>().a.n);')).toBe('5');
});

test('a class in a generic function, and one that extends another, completes its fields with the parameters around it', () => {
  expect(evaluated(`${A} function f<M: uint8>() { class C { a: A.<M> | null = null; } return new C(); } String(f.<5>().a);`)).toBe('null');
  throws(`${A} function f<M: uint8>() { class C { a: A.<M> | null = null; } return new C(); } f.<1>();`);
  expect(evaluated(`${A} class B<M: uint8> { a: A.<M> | null = null; } class C<K: uint8> extends B.<K> { b: A.<K> | null = null; } String(new C.<5>().b);`)).toBe('null');
  expect(evaluated(`class O<K: uint8> { static make() { class A<N: uint8> where N > K {} class B<M: uint8> { a: A.<M> | null = null; } return new B.<5>(); } } String(O.<3>.make().a);`)).toBe('null');
});

test('the members and the bases of an interface are judged by its application', () => {
  const J = `${A} interface J<M: uint8> { a: A.<M> | null; }`;
  accepted(`${J} 'declared';`);
  expect(evaluated(`${J} const v: any = { a: null }; String(v is J.<5>);`)).toBe('true');
  expect(evaluated(`${J} ${K} const v: any = { a: null }; String(v is J.<five()>);`)).toBe('true');
  throws(`${J} ${K} const v: any = { a: null }; v is J.<one()>;`);
  throws(`${J} interface L<M: uint8> { j: J.<M>; } ${K} const v: any = {}; v is L.<one()>;`);
  throws(`${J} interface L<M: uint8> extends J.<M> {} ${K} const v: any = {}; v is L.<one()>;`);
  expect(evaluated(`${J} const j: J.<5> = { a: new A.<5>() }; String(j.a instanceof A);`)).toBe('true');
  throws(`${J} const v: any = { a: new A.<6>() }; const j: J.<5> = v;`);
});

/** #sec-interface-declaration-identity: an interface has the members of its bases, whichever arguments they wait for. */
test('a base that a parameter determines gives an interface its members with each application', () => {
  const values = "const full: any = { a: 'a', b: 'b' }; const half: any = { a: 'a' };";
  for (const [declarations, applied] of [
    ['interface K<...I: [].<uint8>> { b: string; } interface J<...I: [].<uint8>> extends K.<...I> { a: string; }', 'J.<1, 2>'],
    ['interface K<...I: [].<uint8>> { b: string; } interface J<...I: [].<uint8>> extends K.<...I, 3> { a: string; }', 'J.<1, 2>'],
    ['interface K<T: type, ...I: [].<uint8>> { b: T; } interface J<...I: [].<uint8>> extends K.<string, ...I> { a: string; }', 'J.<1>'],
    ['interface K<N: uint8> { b: string; } interface J<M: uint16> extends K.<M> { a: string; }', 'J.<1>'],
    ['interface K<N: uint8> { b: string; } interface J<M: uint16> extends K.<M> {} interface L<P: uint32> extends J.<P> { a: string; }', 'L.<1>'],
    ['type K<...I: [].<uint8>> = { b: string }; interface J<...I: [].<uint8>> extends K.<...I> { a: string; }', 'J.<1>'],
  ]) {
    expect(evaluated(`${declarations} ${values} String(full is ${applied}) + String(half is ${applied});`), declarations).toBe('truefalse');
  }
  const J = 'interface K<N: uint8> { b: string; } interface J<M: uint16> extends K.<M> { a: string; }';
  expect(evaluated(`${J} function f(k: K.<1>): string { return k.b; } const j: J.<1> = { a: 'a', b: 'b' }; f(j);`)).toBe('b');
  expect(observeScript(`${J} function wide(): uint16 { return 300; } const v: any = { a: 'a', b: 'b' }; v is J.<wide()>;`)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
  // An own member stands in the place of the inherited one.
  expect(evaluated("interface K<...I: [].<uint8>> { b: string; } interface J<...I: [].<uint8>> extends K.<...I> { b: 'x' | 'y'; } const x: any = { b: 'x' }; const z: any = { b: 'z' }; String(x is J.<1>) + String(z is J.<1>);")).toBe('truefalse');
  expect(evaluated("interface F<...I: [].<uint8>> { (x: uint8): uint8; } interface J<...I: [].<uint8>> extends F.<...I> { a: string; } const f: any = (x: uint8): uint8 => x; f.a = 'a'; const o: any = { a: 'a' }; String(f is J.<1>) + String(o is J.<1>);")).toBe('truefalse');
});

test('an interface applies itself to the pack it is applied to', () => {
  const deep = (inner: string): string => `const v: any = { v: 'a', next: ${inner} };`;
  for (const next of ['G.<...I>', 'G.<...I, 1>']) {
    const G = `interface G<...I: [].<uint8>> { v: string; next: ${next} | null; }`;
    expect(evaluated(`${G} ${deep("{ v: 'b', next: null }")} String(v is G.<1>);`)).toBe('true');
    expect(evaluated(`${G} ${deep('{ v: 1, next: null }')} String(v is G.<1>);`)).toBe('false');
  }
  const J = 'interface K<...I: [].<uint8>> { b: string; } interface J<...I: [].<uint8>> extends K.<...I> { next: J.<...I> | null; }';
  expect(evaluated(`${J} const v: any = { b: 'b', next: { b: 'b', next: null } }; const w: any = { b: 'b', next: { next: null } }; String(v is J.<1>) + String(w is J.<1>);`)).toBe('truefalse');
});

test('a refinement and an alias over a parameter ask of a value what the argument makes them ask', () => {
  const L = 'type L<N: uint8> = uint8 where this < N;';
  expect(evaluated(`${L} class B<M: uint8> { a: L.<M> = 0; } const b = new B.<7>(); b.a = 6; String(b.a);`)).toBe('6');
  expect(evaluated(`${L} class B<M: uint8> { a: L.<M> = 0; } const b: any = new B.<7>(); try { b.a = 8; 'stored'; } catch (e) { e.name; }`)).toBe('TypeError');
  expect(evaluated(`${L} interface J<M: uint8> { a: L.<M>; } const v: any = { a: uint8(7) }; String(v is J.<5>) + String(v is J.<9>);`)).toBe('falsetrue');
  expect(evaluated(`${L} interface J<M: uint8> { a: L.<M>; next: J.<M> | null; } const v: any = { a: uint8(3), next: { a: uint8(9), next: null } }; String(v is J.<5>) + String(v is J.<10>);`)).toBe('falsetrue');
  expect(evaluated("type P<T: type> = T; type P<uint8> = string; interface J<M: type> { a: P.<M>; } const v: any = { a: 'y' }; String(v is J.<uint8>) + String(v is J.<uint16>);")).toBe('truefalse');
});

test('a call that computes a type over a parameter is evaluated once its argument is known', () => {
  const opt = 'function opt(t: type): type { return type t | null; }';
  expect(evaluated(`${opt} interface J<M: type> { a: opt(M); } const v: any = { a: null }; String(v is J.<uint8>);`)).toBe('true');
  expect(evaluated(`${opt} interface J<M: type> { a: opt(M); } const v: any = { a: 'x' }; String(v is J.<uint8>);`)).toBe('false');
  expect(evaluated('function twice(n: uint8): uint8 { return n * 2; } class A<N: uint8> {} interface J<M: uint8> { a: A.<twice(M)>; } const v: any = { a: new A.<10>() }; String(v is J.<5>) + String(v is J.<6>);')).toBe('truefalse');
  accepted("function bad(t: type): type { throw new Error('bad'); } interface J<M: type> { a: bad(M); } 'declared';");
});

test('a pack is passed on as it is, spread or by one of its elements', () => {
  const P = 'class A<...I: [].<uint8>> where I.length > 1 {}';
  expect(evaluated(`${P} class B<...J: [].<uint8>> { a: A.<...J> | null = null; } String(new B.<1, 2>().a);`)).toBe('null');
  expect(evaluated(`${P} class B<J: uint8> { a: A.<J, 3> | null = null; } String(new B.<1>().a);`)).toBe('null');
  expect(evaluated('class A<...I: [].<uint8>> {} interface K<...M: [].<uint8>> { a: A.<...M, 3> | null; } const v: any = { a: new A.<1, 2, 3>() }; String(v is K.<1, 2>) + String(v is K.<1>);')).toBe('truefalse');
  expect(evaluated('class A<...T: [].<type>> {} class B<...U: [].<type>> { a: A.<...U> | null = null; } String(new B.<uint8, string>().a);')).toBe('null');
});

test('an argument is converted to the domain of the parameter that receives it', () => {
  expect(evaluated('class A<N: uint8> {} interface J<M: uint32> { a: A.<M>; } const v: any = { a: new A.<5>() }; String(v is J.<5>) + String(v is J.<6>);')).toBe('truefalse');
  expect(evaluated('class A<N: uint8> {} class B<M: uint32> { a: A.<M> | null = null; } const b = new B.<5>(); b.a = new A.<5>(); String(b.a instanceof A);')).toBe('true');
});

/** #sec-parameter-kinds: a value parameter binds a value, whichever type of the call says what it is. */
test('a call binds a value parameter from the application that its argument is of', () => {
  const [one, two] = ['class A<N: uint8> {}', 'class A<N: uint8, K: uint8> {}'];
  for (const [declarations, formal, argument] of [
    [one, 'A.<N>', 'new A.<3>()'], [one, 'A.<N> | null', 'new A.<3>()'], [one, '[A.<N>]', '[new A.<3>()]'], [one, '{ a: A.<N> }', '{ a: new A.<3>() }'],
    ['class A<N: uint8> where N > 2 {}', 'A.<N>', 'new A.<3>()'], [two, 'A.<1, N>', 'new A.<1, 3>()'], [two, 'A.<K: N, N: 1>', 'new A.<1, 3>()'],
    [`${one} class B<M: uint8> { a: A.<M> | null = null; }`, 'B.<N>', 'new B.<3>()'], [`${one} type L<M: uint8> = A.<M>;`, 'L.<N>', 'new A.<3>()'],
    [`${one} class B<N: uint8> {}`, 'A.<N> | B.<N>', 'new B.<3>()'],
  ]) {
    expect(evaluated(`${declarations} function f<N: uint8>(x: ${formal}): uint8 { return N; } String(f(${argument}));`), formal).toBe('3');
  }
  // #sec-issubtype: an instance of a class is of each application that its declaration reaches.
  for (const [declarations, argument] of [
    ['class C extends A.<3> {}', 'new C()'], ['class C<N: uint8, M: uint8> extends A.<M> {}', 'new C.<4, 3>()'],
    ['class B<N: uint8> extends A.<N> {} class C<N: uint8> extends B.<N> {}', 'new C.<3>()'], ["class C implements J.<3> { a: string = ''; }", 'new C()'],
  ]) {
    const formal = declarations.includes('J.<3>') ? 'J.<N>' : 'A.<N>';
    const source = `${one} interface J<N: uint8> { a: string; } ${declarations} function f<N: uint8>(x: ${formal}): uint8 { return N; } const x = ${argument}; const y: any = x;`;
    expect(evaluated(`${source} String(f(x)) + String(f(y));`), declarations).toBe('33');
  }
  expect(evaluated('class A<T: type> {} class C<U: type> extends A.<uint8> {} function f<T: type>(x: A.<T>): string { return String(T); } f(new C.<string>());')).toBe('uint.<8>');
  // One that reaches two of them supplies both, as two arguments would.
  const twice = "interface J<N: uint8> { a: string; } class B implements J.<9> { a: string = ''; } class C extends B implements J.<3> {}";
  const f = `${twice} function f<N: uint8>(x: J.<N>): uint8 { return N; }`;
  expect(evaluated(`${f} const x: any = new C(); try { String(f(x)); } catch (e) { e.message + ', ' + f.<3>(x) + ', ' + f.<9>(x); }`)).toBe('"N" requires a value argument, 3, 9');
  expect(observeScript(`${f} f(new C());`)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-generic-argument' } });
  expect(evaluated('class A<N: uint8> {} function f<N: uint8 = 4>(x: A.<N>): uint8 { return N; } String(f(new A.<3>()));')).toBe('3');
  expect(evaluated("class A<N: uint8> {} function f<N: uint8>(x: A.<N>, y: A.<N>): uint8 { return N; } try { f(new A.<3>(), new A.<4>()); 'bound'; } catch (e) { e.name; }")).toBe('TypeError');
});

test("a class's clause reads the value of a parameter of any domain in an annotation, as it does in a construction", () => {
  accepted("class A<S: string> where S === 'ab' {} let a: A.<'ab'> | null = null;");
  accepted('enum E: uint8 { P = 1, Q = 5 } class A<N: E> where N === E.Q {} let a: A.<E.Q> | null = null;');
  accepted('class A<S: boolean> where !S {} let a: A.<false> | null = null;');
  accepted('class A<N: bigint> where N > 5n {} let a: A.<7n> | null = null;');
  accepted('class A<N: uint8, K: uint8> where N + K > 10 {} let a: A.<5, 6> | null = null;');
  accepted('class A<...I: [].<uint8>> where I.length > 1 {} let a: A.<1, 2> | null = null;');
  throws("class A<S: string> where S === 'ab' {} const T: any = A; T.<'cd'>;");
});

test('a default can compute from the parameters before it in an annotation, as it does in a construction', () => {
  const next = 'function next(n: uint8): uint8 { return n + 1; }';
  accepted(`${next} class A<N: uint8, K: uint8 = next(N)> where K > N {} let a: A.<5> | null = null;`);
  accepted('class A<N: uint8, T: type = [N].<uint8>> {} let a: A.<5> | null = null;');
  accepted(`${next} class A<N: uint8, K: uint8> where N < K {} class B<N: uint8, K: uint8 = next(N)> { a: A.<N, K> | null = null; } let b: B.<5> | null = null;`);
});

test('the layout of a value class is that of the fields its arguments give it', () => {
  expect(evaluated('function pick(n: uint8): type { return n > 4 ? type uint32 : type uint8; } value class V<M: uint8> { a: pick(M); b: uint8 = 1; } String(V.<5>.byteLength) + String(V.<3>.byteLength);')).toBe('82');
  expect(evaluated('type L<N: uint8> = [N].<uint8> where N > 2; value class B<M: uint8> { a: L.<M>; b: uint8 = 1; } String(B.<7>.byteLength);')).toBe('8');
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

/**
 * #sec-generic-where: an application of a refinement whose clauses no value can
 * satisfy with the arguments written is refused where it is written, and an
 * argument that names an enclosing value parameter reads as that parameter, so
 * the clauses of the application and of the declarations around it are read
 * together.
 */
const LT = 'type Lt<N: uint8> = uint8 where this < N; ';
const GE = 'type Ge<N: uint8> = uint8 where this >= N; ';
const BETWEEN = 'type Between<L: uint8, H: uint8> = uint8 where this > L where this < H; ';
type Observed = ReturnType<typeof observeScript>;
const refused = (source: string, rule = 'rt-where-unsatisfied'): Observed => {
  const observed = observeScript(source);
  expect(observed, source).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });
  return observed;
};
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};

test('an application that no value can be of is refused where it is written', () => {
  refused(`${BETWEEN}function f(x: Between.<10, 5>) {}`);
  refused(`${BETWEEN}function f(x: Between.<10, 11>) {}`);
  accepted(`${BETWEEN}function f(x: Between.<10, 12>) {}`);
  refused(`${LT}function f(x: Lt.<0>) {}`);
  accepted(`${LT}function f(x: Lt.<1>) {}`);
  refused("type Kind<K: 'a' | 'b'> = { k: 'a' } where this.k === K; function f(x: Kind.<'b'>) {}");
  accepted("type Kind<K: 'a' | 'b'> = { k: 'a' } where this.k === K; function f(x: Kind.<'a'>) {}");
  const pair = 'type Pair<N: uint8> = { a: uint8, b: uint8 } where this.a < N where this.b > this.a where this.b < N; ';
  refused(`${pair}function f(x: Pair.<1>) {}`);
  accepted(`${pair}function f(x: Pair.<2>) {}`);
});

test('an application is judged wherever a type is written', () => {
  for (const use of [
    'type T = Lt.<0>;', 'type T = [].<Lt.<0>>;', 'type T = { a: Lt.<0> };', 'type T = Lt.<0> | null;', 'let x: Lt.<0> = 1;', 'const x = 1 := Lt.<0>;',
    'function f(x: uint8) { return x is Lt.<0>; }', 'function f(): Lt.<0> { return 0; }', 'class C { x: Lt.<0> = 0; }', 'interface I { x: Lt.<0>; }',
    'class G<T: type> { m(x: T) {} } new G.<Lt.<0>>();',
  ]) {
    refused(LT + use);
    accepted(LT + use.replace('Lt.<0>', 'Lt.<2>'));
  }
});

test('a default is an argument', () => {
  const bounded = 'type Bounded<N: uint8 = 0> = uint8 where this < N; ';
  refused(`${bounded}function f(x: Bounded) {}`);
  refused(`${bounded}function f(x: Bounded.<>) {}`);
  accepted(`${bounded}function f(x: Bounded.<3>) {}`);
  const adult = 'type Adult<N: uint8 = 18> = { age: uint8 } where this.age >= N; ';
  refused(`${adult}function f(a: Adult) where a.age < 13 {}`, 'rt-impossible-test');
  accepted(`${adult}function f(a: Adult.<9>) where a.age < 13 {}`);
});

test('a refusal is at the application and names the clause', () => {
  const source = `${BETWEEN}function f(x: Between.<10, 5>) {}`;
  expect(refused(source)).toMatchObject({ diagnostic: {
    location: { start: source.indexOf('Between.<10, 5>'), end: source.indexOf('Between.<10, 5>') + 'Between.<10, 5>'.length },
    related: [{ role: 'origin', start: source.indexOf('where this < H') }],
  } });
});

test('a clause that every value satisfies is no contradiction', () => {
  accepted(`${GE}function f(x: Ge.<0>) {}`);
  accepted(`${LT}function f(x: Lt.<255>) {}`);
});

test('an alias that passes its arguments on is judged as what it names', () => {
  const index = `${LT}type Index<N: uint8> = Lt.<N>; type Next<N: uint8> = Index.<N>; `;
  refused(`${index}function f(x: Index.<0>) {}`);
  refused(`${index}function f(x: Next.<0>) {}`);
  accepted(`${index}function f(x: Next.<1>) {}`);
  refused(`${index}type Row<N: uint8> = { at: Lt.<N> }; function f(x: Row.<0>) {}`);
  accepted(`${index}type Row<N: uint8> = { at: Lt.<N> | null }; function f(x: Row.<0>) {}`);
  accepted(`${index}type Rows<N: uint8> = [].<Lt.<N>>; function f(x: Rows.<0>) {}`);
  const both = `${LT}${GE}type Both<N: uint8, M: uint8> = Lt.<N> & Ge.<M>; `;
  refused(`${both}function f(x: Both.<4, 4>) {}`);
  accepted(`${both}function f(x: Both.<5, 4>) {}`);
  refused(`${both}function f<K: uint8>(x: Both.<K, K>) {}`);
  accepted(`${both}function f<K: uint8, J: uint8>(x: Both.<K, J>) {}`);
  // A specialization selected for the argument is another type.
  accepted(`${LT}type Sel<N: uint8> = Lt.<N>; type Sel<0> = null; function f(x: Sel.<0>) {}`);
});

test('an argument that names an enclosing parameter reads as that parameter', () => {
  refused(`${BETWEEN}function f<N: uint8>(x: Between.<N, N>) {}`);
  refused(`${BETWEEN}type T<N: uint8> = Between.<N, N>;`);
  refused(`${BETWEEN}class C<N: uint8> { m(x: Between.<N, N>) {} }`);
  refused(`${BETWEEN}interface I { m<N: uint8>(x: Between.<N, N>): void; }`);
  accepted(`${BETWEEN}interface I { m<N: uint8, M: uint8>(x: Between.<N, M>): void; }`);
  refused(`${BETWEEN}function f<N: uint8>(x: Between.<N, 0>) {}`);
  accepted(`${BETWEEN}function f<N: uint8>(x: Between.<N, 9>) {}`);
  accepted(`${BETWEEN}function f<N: uint8, M: uint8>(x: Between.<N, M>) {}`);
  refused(`${LT}${GE}function f<N: uint8>(x: Lt.<N> & Ge.<N>) {}`, 'rt-empty-intersection');
  accepted(`${LT}${GE}function f<N: uint8, M: uint8>(x: Lt.<N> & Ge.<M>) {}`);
});

test('clauses beside an open application are read after its own', () => {
  for (const [refusedClause, nearest] of [['x >= N', 'x >= M'], ['x > N', 'x > 100'], ['x === N', 'x === M'], ['x < N', 'x < M']]) {
    refused(`${LT}function f<N: uint8, M: uint8>(x: Lt.<N>) where ${refusedClause} {}`, 'rt-impossible-test');
    accepted(`${LT}function f<N: uint8, M: uint8>(x: Lt.<N>) where ${nearest} {}`);
  }
  refused(`${LT}type T<N: uint8> = Lt.<N> where this >= N;`, 'rt-impossible-test');
  accepted(`${LT}type T<N: uint8> = Lt.<N> where this > 3;`);
  refused(`${LT}function f<N: uint8>(o: { a: Lt.<N> }) where o.a >= N {}`, 'rt-impossible-test');
  refused(`${LT}function f<N: uint8>(x: uint8): Lt.<N> where return >= N { return x := Lt.<N>; }`, 'rt-impossible-test');
  accepted(`${LT}function f<N: uint8>(x: uint8): Lt.<N> where return >= 3 { return x := Lt.<N>; }`);
});

test('the clauses of the declarations around an open application hold where it is written', () => {
  refused(`${LT}class C<N: uint8> where N < 1 { m(x: Lt.<N>) {} }`);
  accepted(`${LT}class C<N: uint8> where N < 2 { m(x: Lt.<N>) {} }`);
  refused(`${LT}class C<N: uint8> where N < 2 { m(x: Lt.<N>) where x > 0 {} }`, 'rt-impossible-test');
  accepted(`${LT}class C<N: uint8> where N < 3 { m(x: Lt.<N>) where x > 0 {} }`);
  refused(`${LT}type Index<N: uint8> = Lt.<N>; class C<N: uint8> where N < 1 { m(x: Index.<N>) {} }`);
  // One that a nearer declaration gives the same name is another parameter.
  accepted(`${LT}class C<N: uint8> where N < 1 { m<N: uint8>(x: Lt.<N>) {} }`);
  accepted(`${LT}class C<N: uint8> where N < 1 { m() { interface I { k<N: uint8>(x: Lt.<N>): void; } } }`);
});

test('a constant is read as it is where the application is written', () => {
  const bounded = 'const LIMIT = 200; { const LIMIT = 3; type Bounded<N: uint8> = uint8 where this > N where this < LIMIT; ';
  refused(`${bounded}type T = Bounded.<9>; }`);
  refused(`${bounded}function f(x: Bounded.<9>) {} }`);
  refused(`${bounded}interface I { x: Bounded.<9>; } }`);
  accepted(`${bounded}type T = Bounded.<1>; }`);
  accepted('const LIMIT = 3; { const LIMIT = 200; type Bounded<N: uint8> = uint8 where this > N where this < LIMIT; type T = Bounded.<9>; }');
});

test('a parameter is the one its name is bound to where the application is written', () => {
  accepted(`${LT}function f<N: uint8>(x: Lt.<N>) { function g<N: uint8>(y: uint8) where y > N {} }`);
  refused(`${LT}class C<N: uint8> { m<N: uint8>(x: Lt.<N>) where x >= N {} }`, 'rt-impossible-test');
  accepted(`${LT}class C<N: uint8> { m(x: Lt.<N>) {} n<N: uint8>(y: uint8) where y >= N {} }`);
});

test('a declaration that no argument helps is refused itself, once', () => {
  const source = `${LT}type Bad<N: uint8> = uint8 where this < N where this > N; function f(x: Bad.<3>) {}`;
  expect(refused(source, 'rt-impossible-test')).toMatchObject({ diagnostic: { location: { start: source.indexOf('this > N') } } });
  const row = `${LT}type Row<N: uint8> = { a: Lt.<0>, b: Lt.<N> }; function f(x: Row.<4>) {}`;
  expect(refused(row)).toMatchObject({ diagnostic: { location: { start: row.indexOf('Lt.<0>') } } });
});

test('a type that a specialization computes is left to the checks of its values', () => {
  expect(evaluated(`${LT}function f<N: uint8>(x: uint8) { return x is Lt.<N>; } String(f.<0>(0)) + String(f.<1>(0));`)).toBe('falsetrue');
  expect(evaluated(`${LT}function f<N: uint8>() { const xs: [].<Lt.<N>> = []; return xs.length; } String(f.<0>());`)).toBe('0');
});

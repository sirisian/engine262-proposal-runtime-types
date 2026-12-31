import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, observeScript } from '../harness.mts';

/**
 * #sec-intrinsic-array-contracts: what the callback of `filter`, `find` and
 * `findLast` tests of an element is known of the elements that it lets through.
 * The new array is of the type of the one that it comes from, by which every
 * later store is judged.
 */
const rule = (source: string) => observeScript(source).diagnostic?.rule;
const accepted = (source: string): void => {
  expect(observeScript(source), source).toMatchObject({ completion: { Type: 'normal' } });
};
/** A function over names that can be missing, in a block, where no other script can replace it. */
const names = (body: string, before = ''): string => `let out; { ${before} function f(xs: [].<string | null>): any { ${body} } out = f(['ab', null, 'c']); } String(out);`;
const kept = 'const ys = xs.filter((x) => x !== null);';
const lengths = 'return ys.map((x) => x.length);';
const Shape = "type Circle = { kind: 'circle', r: number | null }; type Square = { kind: 'square', w: number }; type Shape = Circle | Square; ";
const shapes = (body: string): string => `${Shape} function f(all: [].<Shape>): any { ${body} } String(f([{ kind: 'square', w: 2 }, { kind: 'circle', r: 3 }, { kind: 'circle', r: null }]));`;

test.each([
  '(x) => x !== null', '(x) => x != null', '(x) => null !== x', '(x) => !(x === null)', '(x) => x', '(x) => !!x', 'Boolean', "(x) => typeof x === 'string'", '(x) => x is string',
  '(x) => { return x !== null; }', '(x) => { if (x === null) return false; return true; }', '(x) => { if (x === null) { return false; } const n = x.length; return n > 0; }',
  '(x) => x !== null && x.length > 0', 'function (x) { return x !== null; }', '(x, i) => i >= 0 && x !== null', '(x): x is string => x !== null', '(x: string | null) => x !== null',
])('filter(%s) leaves the elements that are not null', (callback) => {
  expect(evaluated(names(`return xs.filter(${callback}).map((x) => x.length);`))).toBe('2,1');
  expect(evaluated(names(`let sum = 0; for (const x of xs.filter(${callback})) sum += x.length; return sum;`))).toBe('3');
  expect(evaluated(names(`return xs.find(${callback})?.length;`))).toBe('2');
  expect(evaluated(names(`return xs.findLast(${callback})?.length;`))).toBe('1');
  expect(evaluated(names(`const ys: [].<string> = xs.filter(${callback}); return ys.length;`))).toBe('2');
});

test('so does a function that is declared elsewhere', () => {
  for (const declared of ['function has(x: string | null): boolean { return x !== null; }', 'const has = (x: string | null) => x !== null;', 'function has(x: string | null): x is string { return x !== null; }', 'function has(x: any): x is string { return typeof x === "string"; }',
    'function has<T: type>(x: T | null | undefined): x is T { return x != null; }']) {
    expect(evaluated(names('return xs.filter(has).map((x) => x.length);', declared)), declared).toBe('2,1');
  }
  // One that can be given another value says nothing.
  expect(rule(names('return xs.filter(has).map((x) => x.length);', 'let has = (x: string | null) => x !== null; has = (x) => true;'))).toBe('rt-undeclared-member-use');
});

test('a callback that tests nothing of the element leaves the element type', () => {
  for (const callback of ['(x) => true', '(x, i) => i > 0', '(x) => x === null || x.length > 1', '() => true', '(x) => { if (x === null) { return true; } return x.length > 1; }']) {
    expect(rule(names(`return xs.filter(${callback}).map((x) => x.length);`)), callback).toBe('rt-undeclared-member-use');
    expect(rule(names(`return xs.find(${callback}).length;`)), callback).toBe('rt-undeclared-member-use');
  }
  expect(rule(names('return xs.filter((x) => x === null).map((x) => x.length);'))).toBe('rt-property-receiver');
});

test('the test can be of a member, of a tag or of the class', () => {
  expect(evaluated(shapes("return all.filter((s) => s.kind === 'circle').map((s) => s.r ?? 0);"))).toBe('3,0');
  expect(evaluated(shapes("return all.filter((s) => s.kind === 'circle' && s.r !== null).map((s) => s.r * 2);"))).toBe('6');
  expect(evaluated(shapes("return all.filter((s) => s.kind !== 'circle').map((s) => s.w);"))).toBe('2');
  expect(evaluated(shapes("return all.find((s) => s.kind === 'circle')?.r;"))).toBe('3');
  expect(evaluated(shapes('return all.filter((s) => s is Square).map((s) => s.w);'))).toBe('2');
  const User = 'class User { name: string; boss: User | null = null; constructor(name: string) { this.name = name; } } ';
  expect(evaluated(`${User} function f(users: [].<User>): any { return users.filter((u) => u.boss !== null).map((u) => u.boss.name); } const a = new User('a'); const b = new User('b'); b.boss = a; String(f([a, b]));`)).toBe('a');
  expect(evaluated(`${User} function f(users: [].<User>): any { return users.map((u) => u.boss).filter((b) => b !== null).map((b) => b.name); } const a = new User('a'); const b = new User('b'); b.boss = a; String(f([a, b]));`)).toBe('a');
  expect(evaluated('class A { a: uint8 = 1; } class B { b: uint8 = 2; } function f(xs: [].<A | B>): any { return xs.filter((x) => x instanceof A).map((x) => x.a); } String(f([new A(), new B()]));')).toBe('1');
  expect(rule(shapes("const s: Square | undefined = all.filter((s) => s.kind === 'circle')[0]; return s;"))).toBe('rt-assignability');
  expect(rule(shapes("return all.filter((s) => s.kind === 'circle').map((s) => s.r * 2);"))).toBe('rt-missing-operand');
});

test('the array stays of its type', () => {
  expect(evaluated(names(`${kept} return Reflect.typeOf(ys) === Reflect.typeOf(xs);`))).toBe('true');
  expect(evaluated(names('let ys: [].<string | null> = xs; ys = ys.filter((x) => x !== null); ys.push(null); return ys.length;'))).toBe('3');
  expect(evaluated("class Store { names: [].<string | null> = ['a', null]; tidy(): void { this.names = this.names.filter((x) => x !== null); } } const s = new Store(); s.tidy(); s.names.push(null); String(s.names.length);")).toBe('2');
  expect(evaluated(names(`${kept} function all(a: [].<string | null>): number { return a.length; } function some(a: [].<string>): number { return a.length; } return all(ys) + some(ys);`))).toBe('4');
  expect(rule(names(`${kept} const n: [].<uint8> = ys;`))).toBe('rt-assignability');
});

test('a value is taken by that type', () => {
  for (const use of ['ys.push(null);', 'ys.unshift(xs[1]);', 'ys.splice(0, 0, null);', 'ys.fill(null);', 'ys[0] = null;', 'ys.push(...xs);', 'ys.with(0, null);', 'ys.toSpliced(0, 0, null);', 'ys.includes(xs[1]);', 'ys.indexOf(null);', 'ys.lastIndexOf(null);', 'ys.concat(xs);', '[...ys, null];']) accepted(names(`${kept} ${use}`));
  for (const use of ['ys.push(1);', 'ys.splice(0, 0, 1);', 'ys[0] = 1;', 'ys.includes(1);', 'ys.with(0, 1);']) expectStaticTypeError(names(`${kept} ${use}`));
});

test('a store of another value ends what is known of the elements', () => {
  for (const store of ['ys.push(null);', 'ys.unshift(xs[1]);', 'ys.splice(0, 0, null);', 'ys.fill(null);', 'ys[0] = null;', 'ys.push(...xs);', "ys.push('a', null);", 'ys[xs.length] = xs[0];', 'for (const x of xs) ys.push(x);', 'if (xs.length > 1) { ys.push(null); }']) {
    expect(rule(names(`${kept} ${store} ${lengths}`)), store).toBe('rt-undeclared-member-use');
  }
  for (const store of ["ys.push('a');", "ys.unshift('a', 'b');", 'ys.splice(0, 1);', "ys.splice(0, 1, 'a');", "ys.fill('a');", "ys[0] = 'a';", 'ys[0] = ys[1];', 'ys.push(...ys);', 'ys.sort((a, b) => a.length - b.length);', 'ys.reverse();', 'ys.pop();', 'for (const x of xs) { if (x !== null) ys.push(x); }', 'for (let i = 0; i < ys.length; i += 1) { ys[i] = ys[i].trim(); }', 'xs.push(null);']) {
    accepted(names(`${kept} ${store} ${lengths}`));
  }
  // What was found of a member is asked of the value too.
  const circles = "const cs = all.filter((s) => s.kind === 'circle' && s.r !== null);";
  expect(evaluated(shapes(`${circles} cs.push({ kind: 'circle', r: 4 }); return cs.map((s) => s.r * 2);`))).toBe('6,8');
  expect(rule(shapes(`${circles} cs.push({ kind: 'circle', r: null }); return cs.map((s) => s.r * 2);`))).toBe('rt-undeclared-member-use');
  accepted(shapes(`${circles} for (const s of all) { if (s.kind === 'circle' && s.r !== null) cs.push(s); } return cs.map((s) => s.r * 2);`));
});

test('and so does a store in a loop or in a function that is called', () => {
  expect(rule(names(`${kept} for (let i = 0; i < 2; i += 1) { ys.map((x) => x.length); ys.push(null); }`))).toBe('rt-undeclared-member-use');
  expect(rule(names(`${kept} for (let i = 0; i < ys.length; i += 1) { ys[i].length; ys[i] = null; }`))).toBe('rt-undeclared-member-use');
  for (const store of ['a[0] = null;', 'a[i] = null;', 'a.push(null);', 'a.fill(null);']) {
    expect(rule(names(`${kept} spoil(ys, 0); ${lengths}`, `function spoil(a: [].<string | null>, i: uint8): void { ${store} }`)), store).toBe('rt-undeclared-member-use');
  }
  expect(evaluated(names(`${kept} count(ys); ${lengths}`, 'function count(a: [].<string | null>): number { return a.length; }'))).toBe('2,1');
  expect(rule("function f(t: [string | null, uint8], n: uint8): any { if (t is [string, uint8]) { for (let i: uint8 = 0; i < n; i += 1) { t[0].length; t[i] = null; } } } f(['a', 1], 0);")).toBe('rt-undeclared-member-use');
});

test('nothing is proved of the elements', () => {
  // A store through another name is seen by the check that a use makes.
  const spoiled = `${kept} const zs = ys; zs[0] = null;`;
  expectThrownKind(names(`${spoiled} const first: string = ys[0]; return first;`), 'TypeError');
  accepted(names(`${spoiled} return ys[0] === null;`));
  accepted("function f(xs: [].<uint8 | string>): any { const ys = xs.filter((x) => typeof x === 'string'); return ys.map((y) => (typeof y === 'number' ? 1 : 2)); } f(['a', 1]);");
});

test('a copy keeps what is known, unless it is given another value', () => {
  for (const copy of ['ys.slice(0)', 'ys.toSorted()', 'ys.toReversed()', "ys.with(0, 'x')", 'ys.with(0, ys[1])', "ys.toSpliced(0, 1, 'x')", 'ys.toSpliced(0, 1)', "ys.concat(['x'])", 'ys.concat(ys)', '[...ys]', 'ys.filter((x) => x.length > 1)']) accepted(names(`${kept} return ${copy}.map((x) => x.length);`));
  for (const copy of ['ys.with(0, null)', 'ys.toSpliced(0, 1, xs[1])', 'ys.concat(xs)']) expect(rule(names(`${kept} return ${copy}.map((x) => x.length);`)), copy).toBe('rt-undeclared-member-use');
});

test('it is known under each name, and in the literal that takes the array', () => {
  for (const [take, value] of [['const zs = ys;', 'zs'], ['const zs := ys;', 'zs'], ['let zs = ys;', 'zs'], ['const o = { ys };', 'o.ys'], ['const o = { list: { ys: xs.filter((x) => x !== null) } };', 'o.list.ys'], ['const o = [ys];', 'o[0]'], ['const { zs } = { zs: ys };', 'zs'], ['const [zs] = [ys];', 'zs']] as const) {
    expect(evaluated(names(`${kept} ${take} return ${value}.map((x) => x.length);`)), take).toBe('2,1');
  }
  expect(evaluated(names('return present(xs).map((x) => x.length);', 'function present(a: [].<string | null>) { return a.filter((x) => x !== null); }'))).toBe('2,1');
  expect(evaluated(names('return present(xs).ys.map((x) => x.length);', 'function present(a: [].<string | null>) { return { ys: a.filter((x) => x !== null) }; }'))).toBe('2,1');
  accepted(names(`${kept} const o = { ys }; o.ys = xs; o.ys.push(null);`));
  // A type that is written says what the elements can be.
  expect(rule(names(`const ys: [].<string | null> = xs.filter((x) => x !== null); ${lengths}`))).toBe('rt-undeclared-member-use');
  // A list that something is added to elsewhere is of its type.
  expect(rule(names('const o = { ys: xs.filter((x) => x !== null) }; o.ys = xs; return o.ys.map((x) => x.length);'))).toBe('rt-undeclared-member-use');
});

test('a type parameter stands for the type of the array', () => {
  const first = 'function first<T: type>(a: [].<T>): T { return a[0]; }';
  expect(evaluated(names(`${kept} const n: string = first(ys); return n;`, first))).toBe('ab');
  expect(evaluated(names(`${kept} return first.<string>(ys).length;`, first))).toBe('2');
  // Its type arguments are those of the value at run time.
  expect(rule(names(`${kept} return first(ys).length;`, first))).toBe('rt-undeclared-member-use');
  expect(evaluated(names(`${kept} return put(ys, null).length;`, 'function put<T: type>(a: [].<T>, v: T): [].<T> { a.push(v); return a; }'))).toBe('3');
});

test('a helper of an iterator lets the same through', () => {
  const walk = 'function* walk(xs: [].<string | null>): Generator.<string | null, void, void> { yield* xs; }';
  expect(evaluated(names('return walk(xs).filter((x) => x !== null).map((x) => x.length).toArray();', walk))).toBe('2,1');
  expect(evaluated(names('return walk(xs).find((x) => x !== null)?.length;', walk))).toBe('2');
  expect(rule(names('return walk(xs).filter((x) => true).map((x) => x.length).toArray();', walk))).toBe('rt-undeclared-member-use');
});

import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-type-parameters, where a source text without types uses typed code. It
 * can't write a type argument, so what nothing supplies is open there. What its
 * values and its functions are is found when the call runs.
 */
const plain = (typed: string, source: string): string => evaluatedSequence([typed, `String((() => { ${source} })());`]);
const failure = (source: string): string => `try { ${source} } catch (e) { return e.name; } return 'ran';`;

const Registry = 'class Registry<T: type> { all: [].<T> = []; add(x: T): Registry.<T> { this.all.push(x); return this; } } ';
const Table = 'class Table<R: type extends { id: uint32 }> { rows: [].<R> = []; add(r: R): uint32 { this.rows.push(r); return r.id; } } ';
const Store = 'class Store<S: type> { #s: S; constructor(s: S) { this.#s = s; } get(): S { return this.#s; } set(s: S): void { this.#s = s; } } ';

test('a parameter that nothing supplies takes any value', () => {
  expect(plain(Registry, "return new Registry().add(5).add('a').all.join();")).toBe('5,a');
  expect(plain('function make<T: type>(): [].<T> { return []; }', "const xs = make(); xs.push(5, 'a'); return xs.join();")).toBe('5,a');
  expect(plain('class Emitter<E: type> { #all: [].<(e: E) => void> = []; on(f: (e: E) => void): void { this.#all.push(f); } emit(e: E): void { for (const f of this.#all) f(e); } }',
    "const e = new Emitter(); const seen = []; e.on((x) => { seen.push(x); }); e.emit(1); e.emit('a'); return seen.join();")).toBe('1,a');
});

test('or one of its constraint, or its default', () => {
  expect(plain(Table, 'return new Table().add({ id: 5 });')).toBe('5');
  expect(plain(Table, failure('new Table().add(Object.create(null));'))).toBe('TypeError');
  const Cell = 'class Cell<T: type = uint8> { v: T; constructor(v?: T) { if (v !== undefined) this.v = v; } }';
  expect(plain(Cell, 'const c = new Cell(); c.v = 5; return c.v + 251;')).toBe('0');
  // The body would read a value.
  expect(plain('class Grid<N: uint32> { cells: [N].<uint8>; }', failure('new Grid();'))).toBe('TypeError');
});

test('so does a class that extends one', () => {
  expect(plain(Registry, "class S extends Registry { } return new S().add(5).add('a').all.join();")).toBe('5,a');
  expect(plain(Registry, "class S extends Registry { constructor(x) { super(); this.add(x); } } return new S('a').add(5).all.join();")).toBe('a,5');
  expect(plain(Table, 'class S extends Table { } return new S().add({ id: 5 });')).toBe('5');
});

const dep = `export ${Registry} export default Registry; export const Alias = Registry; export function make<T: type>(): [].<T> { return []; }`;
test.each([
  ['{ Registry }', 'Registry'], ['Registry', 'Registry'], ['* as all', 'all.Registry'], ['* as all', 'all.default'], ['{ Alias }', 'Alias'],
])('and a module that imports %s, for %s', async (imported, name) => {
  const holds = (made: string): string => `if (${made}.add(5).add('a').all.join() !== '5,a') throw new Error('other');`;
  const main = `import ${imported} from "dep"; ${holds(`new ${name}()`)} function make() { return new ${name}(); } ${holds('make()')} class S extends ${name} { } ${holds('new S()')}`;
  expect(await observeModuleGraph({ dep, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'main'] });
  // With a type in it, the module can write the argument.
  for (const use of [`new ${name}();`, `function make() { return new ${name}(); }`, `class S extends ${name} { }`]) {
    expect(await observeModuleGraph({ dep, main: `import ${imported} from "dep"; const n: uint8 = 1; ${use}` }), use).toMatchObject({ errorClass: 'StaticTypeError', bodyEntries: [] });
  }
});

test('and a call in one', async () => {
  const main = "import { make } from \"dep\"; function f() { return make(); } const xs = f(); xs.push(5, 'a'); if (xs.join() !== '5,a') throw new Error('other');";
  expect(await observeModuleGraph({ dep, main })).toMatchObject({ status: 'fulfilled' });
  expect(await observeModuleGraph({ dep, main: `${main} const n: uint8 = 1;` })).toMatchObject({ errorClass: 'StaticTypeError' });
});

test('a source text with types writes the argument', () => {
  expectStaticTypeError(`${Registry} new Registry();`);
  expectStaticTypeError(`${Registry} class S extends Registry { }`);
  expectStaticTypeError(`${Store} const s = new Store(null); s.set(5);`);
  expect(evaluated(`${Registry} new Registry.<string>().add('a').all.join();`)).toBe('a');
  expect(evaluated(`${Store} const s = new Store.<number | null>(null); s.set(5); String(s.get());`)).toBe('5');
});

test('a missing value says nothing of the ones that follow', () => {
  for (const missing of ['null', 'undefined', 'void 0', 'absent']) {
    expect(plain(Store, `const absent = {}.absent; const s = new Store(${missing}); s.set(5); return s.get();`), missing).toBe('5');
  }
  expect(plain('function useState<S: type>(initial: S): [() => S, (next: S) => void] { let s := initial; return [(): S => s, (next: S): void => { s = next; }]; }',
    "const [get, set] = useState(null); set('a'); return get();")).toBe('a');
  expect(plain('class Ref<T: type> { current: T; constructor(current: T) { this.current = current; } } function useRef<T: type>(x: T): Ref.<T> { return new Ref(x); }',
    'const r = useRef(null); r.current = 5; return r.current;')).toBe('5');
  expect(plain('class Option<T: type> { v: T | null; constructor(v: T | null) { this.v = v; } }', 'const o = new Option(null); o.v = 5; return o.v;')).toBe('5');
  // A value that is there does.
  expect(plain(Store, failure("new Store(5).set('a');"))).toBe('TypeError');
});

const fold = 'function fold<T: type, A: type>(xs: [].<T>, start: A, f: (acc: A, x: T) => A): A { let acc := start; for (const x of xs) acc = f(acc, x); return acc; } ';
const map = 'function map<T: type, U: type>(xs: [].<T>, f: (x: T) => U): [].<U> { const out: [].<U> = []; for (const x of xs) out.push(f(x)); return out; } ';
const group = 'function group<T: type, K: type>(xs: [].<T>, key: (x: T) => K): Map.<K, [].<T>> { const out = new Map.<K, [].<T>>();'
  + ' for (const x of xs) { const k = key(x); const g = out.get(k); if (g === undefined) out.set(k, [x]); else g.push(x); } return out; } ';

test('a function without types gives and takes what it does', () => {
  expect(plain(map, 'const r = map([1, 2], (x) => x * 2); return r.join();')).toBe('2,4');
  expect(plain(map, "function name(x) { return x.name; } const r = map([{ name: 'a' }], name); return r[0].length;")).toBe('1');
  expect(plain(fold, 'const r = fold([1, 2], 0, (acc, x) => acc + x); return r;')).toBe('3');
  expect(plain(fold, 'const r = fold([1, 3, 2], null, (best, x) => (best === null || x > best ? x : best)); return r;')).toBe('3');
  expect(plain(fold, 'function better(best, x) { return best === undefined || x > best ? x : best; } return fold([1, 3, 2], undefined, better);')).toBe('3');
  expect(plain(fold, "const r = fold(['a', 'b'], [], (acc, x) => { acc.push(x); return acc; }); return r.length;")).toBe('2');
  expect(plain(fold, "const r = fold(['a', 'b'], {}, (acc, x) => { acc[x] = 1; return acc; }); return Object.keys(r).join();")).toBe('a,b');
  expect(plain(group, "const r = group(['a', 'bc', 'd'], (x) => x.length); return [...r.keys()].join() + ' ' + r.get(1).join();")).toBe('1,2 a,d');
  expect(plain('function compose<A: type, B: type, C: type>(f: (x: A) => B, g: (x: B) => C): (x: A) => C { return (x: A): C => g(f(x)); }',
    "const h = compose((x) => x + 1, (x) => 'n' + x); return h(1);")).toBe('n2');
});

test('nothing is guessed from the arguments that are known', () => {
  const pick = 'function pick<T: type>(a: T, b: T | null): T { return b ?? a; } ';
  expect(plain(pick, 'const f = (v) => { const r = pick(v, null); return typeof r; }; return [f(5), f("a"), f(true)].join();')).toBe('number,string,boolean');
  const getOr = 'function getOr<K: type, V: type>(m: Map.<K, V>, k: K, d: V): V { return m.get(k) ?? d; } function ages(): Map.<string, uint8> { return new Map([["ann", 7]]); } ';
  expect(plain(getOr, 'const f = (m, k) => { const r = getOr(m, k, 0); return r; }; return [f(ages(), "ann"), f(ages(), "bob"), f(new Map([["ann", 1.5]]), "ann")].join();')).toBe('7,0,1.5');
  expect(plain(getOr, 'const f = (m, k) => String(getOr(m, k, null)); return [f(new Map([["a", 1]]), "a"), f(new Map([["a", 1]]), "b")].join();')).toBe('1,null');
  // Nor is a result that holds them checked against a guess.
  const Box = 'class Box<T: type> { v: T; constructor(v: T) { this.v = v; } } ';
  expect(plain(Box, 'const f = (v) => { const r = new Box(new Box(v)); return r.v.v; }; return [f(5), f("a")].join();')).toBe('5,a');
  expect(plain(group, "const f = (xs) => { const r = group(xs, (x) => x.length); return r.size; }; return f(['a', 'bc']);")).toBe('2');
});

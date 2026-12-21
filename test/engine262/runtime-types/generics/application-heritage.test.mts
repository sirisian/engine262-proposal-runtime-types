import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-class-value-origin-order, #sec-incomplete-nominal-ancestry.
// Good captures the original parent. R can therefore return a real W.<string>
// even when it is invoked as the superclass of W.<number>.
const base = 'class V {} ';
const replacement = 'class R { constructor() { return new Good(); } } ';
const family = 'class W<T: type> extends V {} ';
const head = base + replacement + family;
const good = 'const Good = W.<string>; ';
const save = 'const N = W.<number>; ';
const source = head + good;
const saved = source + save;
const receive = 'const x: W.<string> = ';
const make = 'new W.<number>()';
const different = receive + make + '; ';
const via = receive + 'new N(); ';
const end = 'eval("1"); "kept";';
const diagnostic = { phase: 'static', code: 'RT_ASSIGNABILITY', rule: 'rt-assignability' };
const refused = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic };

test.each([
  ['later eval', base + family, make, end],
  ['later write in eval', head, make, 'eval("V = R");'],
  ['uninvoked closure', head + 'function later() { eval("V = R"); } ', make, ''],
  ['parentheses', base + 'class W<T: type> extends (V) {} ', '(new ((W).<number>)())', end],
  ['omitted arguments', head, 'new W.<number>', end],
  ['family alias', head + 'const C = W; ', 'new C.<number>()', end],
  ['saved selection', head + save + 'const C = N; ', 'new C()', end],
  ['captured before rebinding', saved + 'V = R; ', 'new N()', end],
  ['cache hit', saved + 'V = R; ', make, end],
  ['restored parent', head + 'const Base = V; V = R; V = Base; ', make, end],
  ['negative argument', head, 'new W.<number>(-1)', end],
  ['rebinding in argument', source, 'new W.<number>(V = R)', end],
  ['base chain', 'class A {} class V extends A {} ' + family, make, end],
  ['explicit super', base + 'class W<T: type> extends V { constructor() { super(); return this; } } ', make, end],
  ['inert prologue', base + 'class W<T: type> extends V { constructor() { const k = 1; super(); } } ', make, ''],
  ['lexical read', base + 'class W<T: type> extends V { constructor() { const k = V; super(); } } ', make, end],
  ['independent parent proof', base + 'class W<T: type> extends V { constructor() { { super(); } } } ', make, ''],
  ['unselected replacement', head + 'class W<boolean> { constructor() { return new Good(); } } ' + good, make, end],
  ['later relink', saved, 'new N()', 'Object.setPrototypeOf(N, R);'],
  ['unrelated relink', saved + 'class Z {} Object.setPrototypeOf(Z, R); ', 'new N()', ''],
])('the mismatch is known at the initializer with %s', (_name, prefix, expression, suffix) => {
  const program = prefix + receive + expression + '; ' + suffix;
  const result = observeScript(program);
  expect(result).toMatchObject(refused);
  const at = result.diagnostic!.location!;
  expect(program.slice(at.start, at.end)).toBe(expression);
  expect(result.diagnostic!.arguments).toEqual(['"W.<number>"', '"W.<string>"']);
});

test.each([
  ['matching application', head + receive + 'new W.<string>(); '],
  ['compatible base', head + 'const x: V = new W.<number>(); '],
  ['fresh parent', source + 'V = R; ' + different],
  ['different key', saved + 'V = R; ' + receive + 'new W.<boolean>(); '],
  ['cached replacement', source + 'const Base = V; V = R; ' + save + 'V = Base; ' + different],
  ['saved replacement', source + 'const Base = V; V = R; ' + save + 'V = Base; ' + via],
  ['prior eval', source + 'eval("V = R"); ' + different],
  ['reentry', source + 'const Base = V; function seed() { V = R; const C = W.<number>; V = Base; } seed(); ' + different],
  ['static write', base + replacement + 'class W<T: type> extends V { static { V = R; } } ' + good + different],
  ['selected replacement', head + 'class W<number> { constructor() { return new Good(); } } ' + good + different],
  ['computed parent', base + replacement + 'function f() { return V; } class W<T: type> extends f() {} ' + good + 'V = R; ' + different],
])('actual construction admits the result for %s', (_name, program) => {
  expect(evaluated(program + end)).toBe('kept');
});

test.each([
  ['direct', 'Object.setPrototypeOf(N, R); ' + via],
  ['reflected', 'Reflect.setPrototypeOf(N, R); ' + via],
  ['legacy setter', 'N.__proto__ = R; ' + via],
  ['argument', receive + 'new W.<number>(Object.setPrototypeOf(N, R)); '],
  ['callback', 'function move() { Object.setPrototypeOf(N, R); } move(); ' + via],
])('the %s path can change the active superclass even without eval', (_name, use) => {
  expect(evaluated(saved + use + '"kept";')).toBe('kept');
});

test.each([
  'constructor() { Object.setPrototypeOf(N, R); super(); }',
  'constructor(a = Object.setPrototypeOf(N, R)) { super(); }',
])('a constructor can change its own parent before super in %s', (ctor) => {
  const program = base + replacement + `class W<T: type> extends V { ${ctor} } ` + good + save;
  expect(evaluated(program + via + end)).toBe('kept');
});

const stable = base + 'const Base = V; ' + replacement + 'class W<T: type> extends Base {} ' + good + save;
const move = 'Object.setPrototypeOf(N, R)';
test.each([
  ['earlier eval', `eval("${move}"); ` + via],
  ['argument eval', receive + `new N(eval("${move}")); `],
  ['argument helper', `function f() { ${move}; } ` + receive + 'new N(f()); '],
  ['argument helper with eval', `function f() { eval("${move}"); } ` + receive + 'new N(f()); '],
])('a constant parent binding allows a relink through %s', (_name, use) => {
  expect(evaluated(stable + use + '"kept";')).toBe('kept');
});

test('dynamic source is ordered at the superclass lookup without evaluating its text', () => {
  expect(observeScript(stable + 'eval("1"); ' + via)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(observeScript(stable + via + `eval("${move}");`)).toMatchObject(refused);
});

test('an intervening construction does not hide a relink before super', () => {
  const derived = 'class W<T: type> extends V { constructor() { Object.setPrototypeOf(N, R); super(); } } ';
  const setup = base + replacement + derived + good + save;
  expect(evaluated(setup + 'new V(); ' + via + '"kept";')).toBe('kept');
});

test('a base constructor can itself have a new superclass', () => {
  const setup = 'class Z {} class V extends Z {} class R { constructor() { return instance; } } ';
  const use = 'const instance = new Good(); Object.setPrototypeOf(V, R); ';
  expect(evaluated(setup + family + good + save + use + via + '"kept";')).toBe('kept');
});

test('a cache hit in a later Script retains the first parent', () => {
  const setup = source + 'const Base = V; V = R; ' + save + 'V = Base;';
  expect(evaluatedSequence([setup, different + end])).toBe('kept');
});

test.each([
  ['return from parent', 'class V { constructor() { return {}; } } ' + family + different],
  ['return from primary', base + 'class W<T: type> extends V { constructor() { return {}; } } ' + different],
  ['unresolved ancestry', head + 'class Z {} const z: Z = new W.<number>(); '],
])('the runtime checks %s', (_name, program) => {
  expect(observeScript(program + end)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('restoring the binding affects a fresh key independently of a completed key', () => {
  const setup = source + 'const Base = V; V = R; ' + save + 'V = Base; ';
  const result = observeScript(setup + receive + 'new W.<boolean>(); ' + end);
  expect(result).toMatchObject(refused);
  expect(result.diagnostic!.arguments).toEqual(['"W.<boolean>"', '"W.<string>"']);
  expect(evaluated(setup + different + end)).toBe('kept');
});

test('named and positional arguments can select the same cached constructor', () => {
  const pair = base + replacement + 'class W<T: type, U: type> extends V {} const Good = W.<string, boolean>; ';
  const select = 'const K = W.<U: boolean, T: number>; ';
  const use = 'const x: W.<string, boolean> = new W.<number, boolean>(); ' + end;
  expect(observeScript(pair + select + 'V = R; ' + use)).toMatchObject(refused);
  expect(evaluated(pair + 'const Base = V; V = R; ' + select + 'V = Base; ' + use)).toBe('kept');
});

test('distinct source literals can normalize to one value argument', () => {
  const floats = base + replacement + 'class W<N: float32> extends V {} const Good = W.<1.2>; ';
  const select = 'const Base = V; V = R; const K = W.<0.1>; V = Base; ';
  const use = 'const x: W.<1.2> = new W.<0.10000000149011612>(); ';
  expect(evaluated(floats + select + use + end)).toBe('kept');
});

test('Module checking uses the same evidence and still permits a replacement result', async () => {
  const rejected = await observeModuleGraph({ main: head + different + end });
  expect(rejected).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic });
  const admitted = await observeModuleGraph({ main: source + 'V = R; ' + different + end });
  expect(admitted).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
});

import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-class-value-origin-order and #sec-readonly-inline-values.
const value = 'value class K { n: uint8; s: string; } ';
const holder = 'class H { readonly k: K = new K(); } ';
const classes = value + holder;
const replacement = 'class R { k = { n: 0 }; } ';
const store = 'const h = new H(); h.k.n = 5; return String(h.k.n);';
const write = `function f() { ${store} } `;
const attempt = 'try { String(f()); } catch (e) { e.name; }';
const diagnostic = { phase: 'static', code: 'RT_READONLY_STORE', rule: 'rt-readonly-store' };
const refused = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic };

test.each([
  ['direct', 'new H().k.n = 5;', 'new H().k.n'],
  ['parentheses', '((new (H)()).k).n = 5;', '((new (H)()).k).n'],
  ['constructor capture', 'const C = H; const h = new C(); h.k.n = 5;', 'h.k.n'],
  ['instance capture', 'const a = new H(); { const h = a; h.k.n++; }', 'h.k.n'],
  ['field itself', 'const h = new H(); h.k = new K();', 'h.k'],
  ['compound', 'const h = new H(); h["k"]["n"] += 5;', 'h["k"]["n"]'],
  ['pattern', 'const h = new H(); [h.k.n] = [5];', 'h.k.n'],
  ['iteration', 'const h = new H(); for (h.k.n of [5]) {}', 'h.k.n'],
  ['skipped store', 'const h = new H(); if (false) h.k.n = 5;', 'h.k.n'],
])('a known invocation diagnoses the actual %s target', (_name, body, target) => {
  const source = classes + `function f() { ${body} } ` + attempt;
  const result = observeScript(source);
  expect(result).toMatchObject(refused);
  const at = result.diagnostic!.location!;
  expect(source.slice(at.start, at.end)).toBe(target);
  expect(result.diagnostic!.arguments).toEqual(['"k"']);
});

test.each([
  ['layout', classes.replace('s: string;', '')],
  ['no layout', classes],
  ['value holder', value + 'value ' + holder],
  ['inherited field', value + holder.replace('class H', 'class Base') + 'class H extends Base {}'],
])('a %s uses the same storage rule through a helper', (_name, source) => {
  expect(observeScript(source + write + 'function run() { f(); } run();')).toMatchObject(refused);
});

test.each([
  ['array', 'readonly xs: [2].<K> = [new K(), new K()];', 'h.xs[1].n++'],
  ['tuple', 'readonly xs: [K, string] = [new K(), ""];', 'h.xs[0].n = 1'],
  ['window', 'xs: ReadonlySpan.<uint8> = bytes;', 'h.xs[0] = 1'],
])('the store path includes a %s position', (_name, field, assignment) => {
  const source = value + 'const bytes: [].<uint8> = [1, 2]; ' + `class H { ${field} } function f() { const h = new H(); ${assignment}; } f();`;
  expect(observeScript(source)).toMatchObject(refused);
});

test('a later write cannot change an earlier invocation, but a second call can see a different constructor', () => {
  const source = classes + replacement + write;
  expect(observeScript(source + 'f(); H = R;')).toMatchObject(refused);
  expect(evaluated(source + 'H = R; f();')).toBe('5');
  expect(evaluated(source + 'let a; try { a = f(); } catch (e) { a = e.name; } H = R; a + "/" + f();')).toBe('TypeError/5');
});

test('a deferred read needs a proven invocation or an independent origin', async () => {
  const source = classes + write;
  expect(evaluatedSequence([source + '"ready";', attempt])).toBe('TypeError');
  expect(evaluatedSequence([source + '"ready";', attempt, replacement + 'H = R; ' + attempt])).toBe('5');
  expect(observeScript(classes + 'const Saved = H; ' + write.replace('new H', 'new Saved'))).toMatchObject(refused);
  expect(await observeModuleGraph({ main: source })).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic });
});

test.each([
  ['constructor', 'const C = H;', store.replace('new H', 'new C')],
  ['instance', 'const h = new H();', 'h.k.n = 5; return String(h.k.n);'],
])('a closure can capture another %s on the next invocation', (_name, init, body) => {
  const start = classes + `function make() { ${init} return () => { ${body} }; } const first = make(); "ready";`;
  const next = replacement + 'H = R; const second = make(); let a; try { first(); } catch (e) { a = e.name; } a + "/" + second();';
  expect(evaluatedSequence([start, next])).toBe('TypeError/5');
});

test('known calls publish neither inferred local nor result contracts for later activations', () => {
  const start = classes + 'function make() { const h = new H(); return h; } String(make().k.n);';
  expect(evaluatedSequence([start, 'H = class { k = { n: "next" }; }; make().k.n;'])).toBe('next');
});

test('ordinary target evaluation precedes the setter, while a pattern observes its source and preceding getters', () => {
  const target = 'new H().k.n';
  expect(observeScript('class H { constructor(x: uint8) {} } function f() { new H("s").n = 2; } f();'))
    .toMatchObject({ bodyEntered: false, diagnostic: { phase: 'static', code: 'RT_ASSIGNABILITY' } });
  const head = classes + replacement + 'function f() { ';
  expect(evaluated(head + `[${target}] = (H = R, [5]); return "ok"; } f();`)).toBe('ok');
  expect(evaluated(head + `let x; ({ x, y: ${target} } = { get x() { H = R; return 3; }, y: 4 }); return String(x); } f();`)).toBe('3');
  expect(evaluated(head + 'const box = { set x(v) { H = R; } }; box.x = 1; ' + store + '} f();')).toBe('5');
});

test('a default, direct eval, or generator resumption can precede the constructor read', () => {
  const head = classes + replacement;
  expect(evaluated(head + `function f(x = (H = R)) { ${store} } f();`)).toBe('5');
  expect(evaluated(head + `function f() { eval("H=R"); ${store} } f();`)).toBe('5');
  expect(evaluated(head + `function* f() { ${store} } const it = f(); H = R; it.next().value;`)).toBe('5');
});

test('erasure and mutable storage retain runtime checks, and a shadow names its own binding', () => {
  const head = classes + replacement + 'function f() { ';
  for (const init of ['const h: any = new H();', 'let h = new H();', 'const a = new H(); const h: any = a;']) {
    expect(evaluated(head + init + 'h.k.n = 5; } ' + attempt)).toBe('TypeError');
  }
  expect(evaluated(head + 'const h = new H(); { const h = new R(); h.k.n = 5; return String(h.k.n); } } f();')).toBe('5');
  expect(evaluated(head + 'let h = new H(); h = new R(); h.k.n = 5; return String(h.k.n); } f();')).toBe('5');
});

test('an inline copy, a reference field, and initialization by the declaring constructor stay writable', () => {
  expect(evaluated(classes + 'function f() { const h = new H(); const c = h.k; c.n = 5; return String(c.n) + String(h.k.n); } f();')).toBe('50');
  expect(evaluated(classes.replace('value class K', 'class K') + write + 'f();')).toBe('5');
  expect(evaluated(value + 'class H { readonly k: K = new K(); constructor() { this.k.n = 7; } } function f() { const h = new H(); return String(h.k.n); } f();')).toBe('7');
  expect(evaluated(classes + 'function f() { const h = new H(); let ref q = h.k; q.n = 5; } ' + attempt)).toBe('TypeError');
});

test('resolve type arguments at construction even if the store shadows their names', () => {
  const family = 'class H<T: type> { readonly k: T; constructor(x: T) { this.k = x; } } ';
  const start = family + 'function f() { const h = new H.<K>(new K()); { ';
  const finish = 'h.k.n = 5; return String(h.k.n); } } f();';
  expect(observeScript(value + start + 'class K { n: uint8; } ' + finish)).toMatchObject(refused);
  expect(evaluated('class K { n: uint8; } ' + start + value + finish)).toBe('5');
});

test('the selected case can add readonly storage or supply writable storage', async () => {
  const use = write.replace('new H()', 'new H.<uint8>()') + 'f();';
  const added = value + 'class H<T: type> {} class H<uint8> { readonly k: K = new K(); } ' + use;
  const writable = value + 'class H<T: type> { readonly k: K = new K(); } class H<uint8> { k: K = new K(); } ' + use;
  expect(observeScript(added)).toMatchObject(refused);
  expect(evaluated(writable)).toBe('5');
  expect(await observeModuleGraph({ main: added })).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic });
  expect(await observeModuleGraph({ main: writable })).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
});

test('a getter result breaks the inline path to an outer field', async () => {
  const middle = 'value class M { x: uint8; get v(): K { return new K(); } } ';
  const outer = 'class H { readonly k: M = new M(); } ';
  const use = 'function f() { const h = new H(); h.k.v.n = 5; return String(h.k.v.n); } f();';
  const source = value + middle + outer + use;
  expect(evaluated(source)).toBe('0');
  expect(await observeModuleGraph({ main: source })).toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
  expect(observeScript(value + 'value class M { v: K = new K(); } ' + outer + use)).toMatchObject(refused);
});

test('readonly paths use the actual Symbol key, including two Symbols with the same description', () => {
  const source = value + 'const a = Symbol("k"), b = Symbol("k"); class H { readonly [a]: K = new K(); [b]: K = new K(); } ';
  expect(observeScript(source + 'function f() { const h = new H(); h[a].n = 5; } f();')).toMatchObject(refused);
  expect(evaluated(source + 'function f() { const h = new H(); h[b].n = 5; return String(h[b].n); } f();')).toBe('5');
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';

const field = 'code: uint8 = 0;';
const closed = `class E extends Error { ${field} }`;
const write = 'class F extends E {} const f = new F(); f.extra = 1; String(f.extra);';
const choices = 'class Closed { code: uint8 = 0; } class Open {} let Selected = Closed;';
const changed = 'class F extends Selected {} const f = new F(); f.extra = 1; String(f.extra);';
const mutator = 'class Mutator { constructor() { Selected = Open; } }';
const early = { errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-undeclared-member' } };

function rejectsStore(source: string) {
  expect(observeScript(source), source).toMatchObject({ ...early, bodyEntered: false });
}

test.each(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'EvalError', 'URIError', 'StaticTypeError'])(
  '%s default construction preserves a sealed descendant at Script top level', (base) => {
    rejectsStore(`class E extends ${base} { ${field} } new E("message"); ${write}`);
  },
);

test('omitting, repeating or moving the construction into a block preserves the diagnosis', () => {
  for (const make of ['', 'new E;', 'new E(); new E("again");', 'const msg: string = "x"; new E(msg, null, 42);', 'let msg: string = "x"; msg = "y"; new E(msg);']) {
    rejectsStore(closed + make + write);
    rejectsStore('{' + closed + make + write + '}');
  }
  rejectsStore('sealed ' + closed + 'new E();' + write);
  expect(evaluated('class E extends Error {} new E();' + write)).toBe('1');
});

test('captured intrinsic and class aliases preserve both the effect and the member inventory', () => {
  for (const base of ['Error', 'globalThis.TypeError', 'globalThis["RangeError"]']) {
    rejectsStore(`const Base = ${base}; class E extends Base { ${field} } const C = E;
      class D extends C {} new D("m"); ${write}`);
  }
  rejectsStore('const Base = Error; Error = class Other {}; class E extends Base {' + field + '} new E();' + write);
  rejectsStore(closed + 'Error = class Other {}; new E();' + write);
});

test('a message conversion, cause lookup, spread or instance initializer can rebind the later heritage', () => {
  for (const make of [
    'new E({toString(){ Selected = Open; return "m"; }});',
    'new E("m", {get cause(){ Selected = Open; return 1; }});',
    'new E("m", new Proxy({}, {has(){ Selected = Open; return false; }}));',
    'new E(...{[Symbol.iterator](){ Selected = Open; return [][Symbol.iterator](); }});',
    'new E("m", null, (Selected = Open, 0));',
  ]) expect(evaluated(choices + closed + make + changed)).toBe('1');
  expect(evaluated(choices + 'class E extends Error { n: uint8 = (Selected = Open, 1); } new E();' + changed)).toBe('1');
  expect(evaluated(choices + 'class E extends Error { constructor(){ super(); Selected = Open; } } new E();' + changed)).toBe('1');
});

test('a derived constructor reads its current super link after argument evaluation', () => {
  for (const action of [
    'Object.setPrototypeOf(E, Mutator); Selected = Closed; new E();',
    'class D extends E {} Object.setPrototypeOf(E, Mutator); Selected = Closed; new D();',
    'new E(void (Object.setPrototypeOf(E, Mutator), Selected = Closed));',
    'new E("m", null, (Object.setPrototypeOf(E, Mutator), Selected = Closed));',
  ]) expect(evaluated(choices + mutator + closed + action + changed)).toBe('1');
});

test('a replaced, shadowed or accessor-backed Error can initialize a writable field', () => {
  const cls = 'class E extends Error { code: uint8 = 0; }';
  for (const replacement of [
    'Error = class { extra = 0; };',
    'class Error { extra = 0; }',
    'Object.defineProperty(globalThis, "Error", {get(){ return class { extra = 0; }; }});',
  ]) {
    expect(evaluated(replacement + cls + write)).toBe('1');
    expect(evaluated(replacement + cls + 'new E();' + write)).toBe('1');
  }
});

test('construction captures frames without invoking error formatting hooks', () => {
  expect(evaluated(`let log = ""; class E extends Error {
    get name() { log += "n"; return "N"; } get message() { log += "m"; return "M"; }
  } const e = new E(); const before = log; const first = e.stack.split("\\n")[0];
  const again = e.stack.split("\\n")[0]; const text = e.toString();
  [before, first, again, text, log].join("/");`)).toBe('/N: M/N: M/N: M/nmnm');
  expect(evaluated(`let hits = 0; class E extends Error { get name() { hits++; throw new RangeError(); } }
    const e = new E(); let kind; try { e.stack; } catch (err) { kind = err.name; }
    [kind, hits].join("/");`)).toBe('RangeError/1');
  expect(evaluated('const e = new TypeError("before"); e.message = "after"; [e.stack.split("\\n")[0], e.toString()].join("/");'))
    .toBe('TypeError: before/TypeError: after');
});

test('message, cause and AggregateError iteration keep their observable order', () => {
  expect(evaluated(`let log = ""; class E extends TypeError { get name(){ log += "n"; return "E"; } }
    const message = {toString(){ log += "m"; return "text"; }};
    const options = {get cause(){ log += "c"; return 7; }};
    const e = new E(message, options); [log, e.message, e.cause, e instanceof TypeError].join("/");`))
    .toBe('mc/text/7/true');
  expect(evaluated(`let log = ""; class E extends AggregateError { get name(){ log += "n"; return "E"; } }
    new E({[Symbol.iterator](){ log += "i"; return [][Symbol.iterator](); }}); log;`)).toBe('i');
});

test('imports preserve immutable heritage and observe a live exported replacement', async () => {
  expect(await observeModuleGraph({ lib: 'export ' + closed, relay: 'export {E} from "lib";',
    main: 'import {E} from "relay"; new E();' + write })).toMatchObject({ ...early, status: 'rejected', bodyEntries: [] });
  expect(await observeModuleGraph({ lib: 'export class Closed{code:uint8=0;} class Open{} export let Selected=Closed; export function change(){Selected=Open;}',
    main: 'import {Selected,change} from "lib";' + closed + 'new E("m",{get cause(){change();return 0;}});' + changed }))
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'main'] });
});

test('a changed super link can supply fields through a saved class, and a later change preserves existing fields', () => {
  const mutate = 'Object.setPrototypeOf(E, class { extra = 0; });';
  expect(evaluated(closed + 'const Saved = E;' + mutate + 'class F extends Saved {} const f = new F(); f.extra = 1; String(f.extra);')).toBe('1');
  rejectsStore(closed + 'class F extends E {} const f = new F();' + mutate + 'f.extra = 1;');
});

test('module evaluation order determines the captured member inventory', async () => {
  const sources = { lib: 'export ' + closed, mut: 'globalThis.Error = class { extra = 0; };',
    main: 'import {E} from "lib"; new E();' + write };
  expect(await observeModuleGraph({ ...sources, main: 'import "mut";' + sources.main }))
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['mut', 'lib', 'main'] });
  expect(await observeModuleGraph({ ...sources, main: sources.main + 'import "mut";' }))
    .toMatchObject({ ...early, status: 'rejected', bodyEntries: [] });
  expect((await observeModuleSequence(sources, ['lib', 'mut', 'main']))[2])
    .toMatchObject({ ...early, status: 'rejected', bodyEntries: [] });
  expect((await observeModuleSequence(sources, ['mut', 'lib', 'main']))[2])
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
});

test('a producer can relink an exported class before the consumer allocates a descendant', async () => {
  expect(await observeModuleGraph({
    lib: 'export ' + closed + 'export function relink(){ Object.setPrototypeOf(E, class { extra = 0; }); }',
    main: 'import {E,relink} from "lib"; relink(); new E();' + write,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'main'] });
});

test('ordinary own cause data is inert, while an inherited getter can rebind the heritage', () => {
  for (const options of ['{}', '{cause: 7}', '{cause: {}}']) rejectsStore(closed + 'new E("m",' + options + ');' + write);
  expect(evaluated(choices + closed + 'Object.defineProperty(Object.prototype,"cause",{get(){Selected=Open;return 7;}}); new E("m",{});' + changed))
    .toBe('1');
});

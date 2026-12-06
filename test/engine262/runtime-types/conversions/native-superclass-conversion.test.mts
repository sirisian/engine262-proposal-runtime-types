import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';

const field = 'code: uint8 = 0;';
const ctor = 'constructor(v: uint8) { super(); this.code = v; }';
const inbound = 'operator E(v: uint8) { const e = new E(); e.code = v; return e; }';
const early = { errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-explicit-conversion' } };
const rejectedModule = { ...early, status: 'rejected', bodyEntries: [] };
const forms = [
  { name: 'class call', cast: (target: string, value: string) => `${target}(${value})` },
  { name: 'conversion operator', cast: (target: string, value: string) => `(${value} := ${target})` },
];

for (const { name, cast } of forms) {
  const convert = (target = 'E') => `function convert(v: uint8) { return ${cast(target, 'v')}; }`;
  const missing = (src: string) => expect(observeScript(src), src).toMatchObject({ ...early, bodyEntered: false });

  test(`${name} checks a known scalar even in an uncalled function`, () => {
    for (const heritage of ['Error', 'TypeError', '((RangeError))', 'globalThis.Error', 'null']) {
      missing(`{ class E extends ${heritage} { ${field} } ${convert()} }`);
    }
    missing(`class E extends Error { ${field} } type V = E; function f(v: string | uint8) { return ${cast('V', 'v')}; }`);
  });

  test(`${name} requires a one-parameter declaration on the target`, () => {
    for (const body of [ctor, inbound, ctor.replace('v: uint8', 'v: uint8 = 3')]) {
      expect(evaluated(`class E extends Error { ${field} ${body} } ${convert()} String(convert(7).code);`)).toBe('7');
    }
    for (const body of ['constructor(a, b) { super(); }', 'constructor(...args) { super(); }']) {
      missing(`class E extends Error { ${field} ${body} } ${convert()}`);
    }
    missing(`class P extends Error { constructor(v: uint8) { super(); } } class E extends P { ${field} } ${convert()}`);
    missing(`class P extends Error { operator P(v: uint8) { return new P(); } } class E extends P { ${field} } ${convert()}`);
    expect(evaluated(`class E extends Error { ${field} } const e = new E("message");
      [e.message, ${cast('E', 'e')} === e].join("/");`)).toBe('message/true');
  });

  test(`${name} follows the native value at capture`, () => {
    missing(`const A = Error; const B = A; globalThis.Error = class {}; class E extends B { ${field} } ${convert()}`);
    for (const base of ['const B: any = Error;', 'let B = Error;', 'function choose() { return Error; } const B = choose();',
      'globalThis.Error = class {}; const B = Error;']) {
      expect(evaluated(`${base} class E extends B { ${field} } ${convert()} "ready";`)).toBe('ready');
    }
    expect(evaluated(`const B = Error; let reads = 0; with ({ get B() { reads++; return class Other {}; } }) {
      class E extends B { ${field} } ${convert()} } String(reads);`)).toBe('1');
    expect(evaluated(`let log = ""; class V { operator uint8() { globalThis.Error = class {}; log += "a"; return 1; } }
      const x: any = new V(); const n: uint8 = x; class E extends Error { ${field} } ${convert()} log;`)).toBe('a');
  });

  test(`${name} leaves dynamic lookup and operand effects at execution`, () => {
    for (const install of [
      'Object.defineProperty(globalThis, "Error", { get() { reads++; return B; } });',
      'globalThis.Error = new Proxy(B, { get(t, k, r) { if (k === "prototype") reads++; return Reflect.get(t, k, r); } });',
    ]) {
      expect(evaluated(`let reads = 0; const B = Error; ${install} class E extends Error { ${field} }
        ${convert()} String(reads);`)).toBe('1');
    }
    expect(evaluated(`let runs = 0, reads = 0; class E extends Error { ${field}
      constructor(v: uint8) { super(); runs++; this.code = v; } }
      function value(): uint8 { reads++; return 7; } let ok = 0;
      for (let i = 0; i < 16; i++) if (${cast('E', 'value()')}.code === 7) ok++;
      [ok, reads, runs].join("/");`)).toBe('16/16/16');
  });

  test(`${name} uses the closed specialization's declarations`, () => {
    for (const useAlias of [true, false]) {
      for (const operatorOnPrimary of [true, false]) {
        const declarations = `class E<T: type> extends Error { ${field} ${operatorOnPrimary ? inbound : ''} }
          class E<string> extends Error { ${field} ${operatorOnPrimary ? '' : inbound} }`;
        for (const [arg, present] of [['string', !operatorOnPrimary], ['number', operatorOnPrimary]] as const) {
          const target = `E.<${arg}>`;
          const source = declarations + (useAlias ? `type V = ${target};` : '') + convert(useAlias ? 'V' : target);
          if (present) expect(evaluated(source + 'String(convert(7).code);')).toBe('7');
          else missing(`{ ${source} }`);
        }
      }
    }
    expect(evaluated(`class E<T: type> extends Error { ${field} } function f<T: type>(v: uint8) {
      return ${cast('E.<T>', 'v')}; } "open";`)).toBe('open');
  });

  test(`${name} observes a registration at each conversion`, () => {
    const cls = `class E extends Error { ${field} }`;
    expect(evaluated(`${cls} ${convert()} let first; try { convert(7); } catch (e) { first = e.name; }
      const A: any = E; partial class A { ${inbound} } [first, convert(8).code].join("/");`)).toBe('TypeError/8');
    missing(`${cls} class Other {} partial class Other { operator Other(v: uint8) { return new Other(); } } ${convert()}`);
    expect(evaluated(`${cls} ${convert()} eval('partial class E { ${inbound} }'); String(convert(7).code);`)).toBe('7');
  });

  test(`${name} checks re-exports and respects earlier sibling effects`, async () => {
    const sources = { lib: `export class E extends Error { ${field} }`, relay: 'export {E} from "lib";',
      mut: 'globalThis.Error = class {};', main: 'import {E} from "relay";' + convert() };
    expect(await observeModuleGraph(sources)).toMatchObject(rejectedModule);
    expect(await observeModuleGraph({ ...sources, main: 'import "mut";' + sources.main }))
      .toMatchObject({ status: 'fulfilled', bodyEntries: ['mut', 'lib', 'relay', 'main'] });
    expect(await observeModuleGraph({ ...sources, main: sources.main + 'import "mut";' })).toMatchObject(rejectedModule);
    expect((await observeModuleSequence(sources, ['lib', 'main']))[1]).toMatchObject(rejectedModule);
  });

  test(`${name} resolves an imported immutable base at its producer`, async () => {
    const sources = { saved: 'export const B = Error;', change: 'globalThis.Error = class {};',
      lib: `import {B} from "saved"; export class E extends B { ${field} }`, main: 'import {E} from "lib";' + convert() };
    expect(await observeModuleGraph(sources)).toMatchObject(rejectedModule);
    expect((await observeModuleSequence(sources, ['saved', 'change', 'main']))[2]).toMatchObject(rejectedModule);
    for (const saved of ['export const B: any = Error;', 'export let B = Error;']) {
      expect(await observeModuleGraph({ ...sources, saved })).toMatchObject({ status: 'fulfilled', bodyEntries: ['saved', 'lib', 'main'] });
    }
  });

  test(`${name} allows an earlier external call to register a conversion`, async () => {
    const sources = {
      lib: `export class E extends Error { ${field} }`,
      prior: `import {E} from "lib"; globalThis.install = function(T) { partial class T { ${inbound} } };`,
      main: 'import {E} from "lib";' + convert() + 'let first; try { convert(4); } catch (e) { first = e.name; }'
        + 'globalThis.install(E); if (first !== "TypeError" || convert(8).code !== 8) throw new Error("order");',
    };
    for (const main of [sources.main, sources.main.replace('globalThis.install(E)', 'const save = globalThis.install; save(E)')]) {
      const steps = await observeModuleSequence({ ...sources, main }, ['prior', 'main']);
      expect(steps.map((step) => [step.status, step.bodyEntries])).toEqual([
        ['fulfilled', ['lib', 'prior']], ['fulfilled', ['main']],
      ]);
    }
  });

  test(`${name} sees independently installed providers and preserves an exported caller`, async () => {
    const cls = `export class E extends Error { ${field} }`;
    const part = `import {E} from "lib"; const A: any = E; partial class A { ${inbound} }`;
    const check = 'if (convert(7).code !== 7) throw new Error("value");';
    for (const sources of [
      { lib: cls, part, main: 'import {E} from "lib";' + convert() + check },
      { lib: cls + 'export ' + convert(), part, main: 'import {convert} from "lib";' + check },
    ]) {
      const steps = await observeModuleSequence(sources, ['lib', 'part', 'main']);
      expect(steps.map((step) => [step.status, step.bodyEntries])).toEqual([
        ['fulfilled', ['lib']], ['fulfilled', ['part']], ['fulfilled', ['main']],
      ]);
    }
  });
}

test('an optional call uses the same conversion when its target is present', () => {
  expect(observeScript(`class E extends Error { ${field} } function f(v: uint8) { return E?.(v); }`))
    .toMatchObject({ ...early, bodyEntered: false });
});

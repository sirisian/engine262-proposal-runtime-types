import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const pair = 'function Pair(): type { return type [1, 2]; } ';

for (const source of ['[1, 2]', 'Pair()']) {
  test(`a value pack from ${source} has the identity and element domains of the written run`, () => {
    const family = pair + `class C<...I: [].<uint8> = ${source}> { static lanes() { return I; } } `;
    for (const first of ['C.<>', 'C.<1, 2>']) {
      expect(evaluated(family + `const first = ${first}; const a = C.<>; const b = C.<1, 2>;
        const pack = Reflect.getReflection(a).generic.arguments[0];
        const firstElement = Reflect.getReflection(Reflect.getReflection(pack).elements[0].type);
        [first === a, a === b, b === C.<I: 1, 2>, b === C.<...[1, 2]>, b === C.<2, 1>,
         pack === Reflect.getReflection(b).generic.arguments[0], Reflect.makeType(Reflect.getReflection(pack)) === pack,
         String(Reflect.typeOf(firstElement.value)), Object.isFrozen(a.lanes()), a.lanes().join(",")].join("/");`))
        .toBe('true/true/true/true/false/true/true/uint.<8>/true/1,2');
    }
  });
}

test('the source tuple and a type pack keep their type arguments', () => {
  expect(evaluated(`type Raw = [1, 2]; class P<...I: [].<uint8> = Raw> {} class T<U: type = Raw> {}
    class Types<...Us: [].<type> = Raw> {}
    const a = P.<>; const pack = Reflect.getReflection(a).generic.arguments[0];
    const rawValue = Reflect.getReflection(Reflect.getReflection(Raw).elements[0].type).value;
    [pack === Raw, String(Reflect.typeOf(rawValue)), T.<> === T.<Raw>, Types.<> === Types.<1, 2>].join("/");`))
    .toBe('false/number/true/true');
});

test('identity compares admitted float32 values, including signed zero', () => {
  expect(evaluated(`class P<...I: [].<float32> = [16777217]> { static first() { return I[0]; } }
    class Z<...I: [].<float32> = [-0]> {}
    const a = P.<>; const z = Z.<>;
    [a === P.<16777216>, a === P.<16777218>, a.first(), z === Z.<-0>, z === Z.<0>].join("/");`))
    .toBe('true/false/16777216/true/false');
});

test('a fixed tuple, a finite spread and an annotated tuple supply constants in order', () => {
  expect(evaluated(`class P<...I: [uint8, string, uint16] = [1, "a", 3]> {
      static kinds() { return I.map(v => String(Reflect.typeOf(v))).join(","); }
    }
    class R<...I: [].<uint8> = [...[2].<1>]> {}
    class A<...I: [].<uint8> = [1 = 1, 2 = 2]> {}
    const p = P.<>, r = R.<>, a = A.<>;
    [p === P.<1, "a", 3>, p.kinds(), r === R.<1, 1>, a === A.<1, 2>].join("/");`))
    .toBe('true/uint.<8>,string,uint.<16>/true/true');
});

test('two rest positions use the domain of the run that actually receives each value', () => {
  expect(evaluated(`class P<...I: [...[].<uint8>, string, ...[].<uint16>] = [1, 2, "s", 3, 4]> {
      static kinds() { return I.map(v => String(Reflect.typeOf(v))).join(","); }
    }
    const a = P.<>; const b = P.<1, 2, "s", 3, 4>; [a === b, b.kinds()].join("/");`))
    .toBe('true/uint.<8>,uint.<8>,string,uint.<16>,uint.<16>');
});

test('a fixed extent rejects a short default and a later parameter sees the completed pack', () => {
  expect(observeScript('class P<...I: [3].<uint8> = [1, 2]> {} const p = P.<>;'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
  expect(evaluated(`class P<...I: [].<uint8> = [1, 2], N: uint32 = I.length> { static size() { return N; } }
    const p = P.<>; const q = P.<I: 1, 2, N: 2>; const r = P.<N: 3>;
    [p === q, p === r, p.size(), r.size()].join("/");`)).toBe('true/false/2/3');
});

test('a wide type is refused at binding, even when the body never reads the pack', () => {
  const family = 'class P<...I: [].<uint8> = [uint8]> {} ';
  expect(observeScript(family + 'const x = P.<>;')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-generic-argument' } });
  expect(observeScript(family + 'const x = P.<uint8>;')).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-generic-argument' } });
  expect(evaluated(family + `const family: any = P; let error = ""; try { const x = family.<>; } catch (e) { error = e.name; }
    const good = family.<1>; [error, good === P.<1>].join("/");`)).toBe('TypeError/true');
});

test('an empty, inferred or stored method application retains the value representation', () => {
  expect(evaluated(pair + `function f<...I: [].<uint8> = Pair()>() { return String(Reflect.typeOf(I[0])); }
    function g<...I: [].<uint8>>(...args: I) { return String(Reflect.typeOf(I[0])); }
    class O { m<...I: [].<uint8> = Pair()>() { return String(Reflect.typeOf(I[1])); } }
    const o = new O(); const a = o.m.<>; const b = o.m.<1, 2>;
    [f.<> === f.<1, 2>, f(), g(1, 2), g.<1, 2>(1, 2), a === b, a.call(o)].join("/");`))
    .toBe('true/uint.<8>/uint.<8>/uint.<8>/true/uint.<8>');
});

test('the same admitted pack selects the same fixed class and function cases', () => {
  expect(evaluated(`class C<T: type, ...I: [].<uint8> = [1, 2]> { tag() { return "primary"; } }
    class C<string, 1, 2> { tag() { return "case"; } }
    function f<T: type, ...I: [].<uint8> = [1, 2]>() { return "primary"; }
    function f<string, 1, 2>() { return "case"; }
    const a = C.<string>; const b = C.<string, 1, 2>; const c = C.<string, 2, 1>;
    const x = f.<string>; const y = f.<string, 1, 2>;
    [a === b, new a().tag(), new b().tag(), new c().tag(), x === y, x(), y(), f.<string, 2, 1>()].join("/");`))
    .toBe('true/case/case/primary/true/case/case/primary');
});

test('bare construction, stored constructors and a typed destination agree', () => {
  expect(evaluated(`class P<...I: [].<uint8> = [1, 2]> { first() { return I[0]; } }
    const P2 = P.<1, 2>; const a = new P(); const b = new P.<>(); const c = new P2();
    const d: P.<1, 2> = new P.<>(); const r: any = Reflect.construct(P, []);
    [a.constructor === P2, b.constructor === P2, c.constructor === P2, d.constructor === P2, r.constructor === P2,
     Reflect.typeOf(a) === Reflect.typeOf(c), String(Reflect.typeOf(a.first()))].join("/");`))
    .toBe('true/true/true/true/true/true/uint.<8>');
});

test('an interface application has one reflected type across a re-export', async () => {
  const steps = await observeModuleSequence({
    lib: pair + 'export interface P<...I: [].<uint8> = Pair()> {} export type A = P.<>;',
    relay: 'export {P, A} from "lib";',
    main: 'import {P, A} from "relay"; const b = type P.<1, 2>; if (A !== b || !Reflect.isAssignable(A, b)) throw Error();',
  }, ['lib', 'main']);
  expect(steps.map((step) => step.status)).toEqual(['fulfilled', 'fulfilled']);
});

test('a saved constructor uses the producer default after a consumer shadows its builder', async () => {
  for (const first of ['P.<>', 'P.<1, 2>']) {
    const steps = await observeModuleSequence({
      lib: pair + 'export class P<...I: [].<uint8> = Pair()> {}',
      relay: 'export {P} from "lib";',
      save: `import {P} from "relay"; export const saved = ${first};`,
      main: 'import {P} from "relay"; import {saved} from "save"; function Pair(): type {return type [2, 1];}'
        + 'const a = P.<>;if (a !== saved || a !== P.<1, 2>) throw Error();',
    }, ['lib', 'save', 'main']);
    expect(steps.map((step) => step.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled']);
  }
});

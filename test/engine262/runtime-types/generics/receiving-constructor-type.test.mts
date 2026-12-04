import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const box = 'class Box<T: type> { value: T; constructor(value: T) { this.value = value; } }';
const early = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-assignability' } };
const dynamic = { bodyEntered: true, errorClass: 'TypeError' };

test.each([['', 'Box'], ['let Selected = Box;', 'Selected'], ['const Saved = Box;', 'Saved']])(
  'an inert receiving application preserves the class read from %s %s', (setup, name) => {
    expect(observeScript(box + setup + `const x: Box.<uint16> = new ${name}.<uint8>(1);`)).toMatchObject(early);
    expect(evaluated(box + setup + `const x: Box.<uint8> = new ${name}.<uint8>(1); String(x.value);`)).toBe('1');
  },
);

test('a receiving application can change which constructor the initializer reads', () => {
  expect(evaluated(`let trace = ""; class Other<T: type> { static { trace += "O"; } }
    class Box<T: type> { static { trace += "B"; Selected = Other; } } let Selected = Box;
    try { const x: Box.<uint16> = new Selected.<uint8>(); } catch (e) {} trace;`)).toBe('BO');
});

test('annotation and expression applications share the same completed specialization', () => {
  const family = 'class A {} class B {} let Selected = A; class F<T: type> { static { Selected = B; } }';
  expect(observeScript(family + 'let x: F.<uint8>; const a: A = new Selected();')).toMatchObject(early);
  const warm = family + 'const applied = F.<uint8>; Selected = A; let x: F.<uint8>;';
  expect(evaluated(warm + 'const a: A = new Selected(); "ok";')).toBe('ok');
  expect(observeScript(warm + 'const b: B = new Selected();')).toMatchObject(early);
});

test('a type application can encounter an uninitialized binding before the receiving initializer', () => {
  expect(observeScript(`class A {} let Selected = A;
    class F<T: type> { static { Selected = Later; } } let x: F.<uint8>;
    class Later {} const v: Later = new Selected();`)).toMatchObject({ bodyEntered: true, errorClass: 'ReferenceError' });
});

test('plain constructor aliases and any views have different available evidence', () => {
  expect(observeScript(box + 'const C: any = Box; const x: Box.<uint16> = new C.<uint8>(1);')).toMatchObject(dynamic);
});

const alternate = `class Box<T: type> { constructor() { if (T === uint8) return new Box.<uint16>(); } }`;
test.each(['Box', 'Saved'])('receiving types check the actual object an ordinary generic %s constructor returns', (name) => {
  const body = alternate + 'const Saved = Box;';
  expect(evaluated(body + `const x: Box.<uint16> = new ${name}.<uint8>(); String(Reflect.typeOf(x));`)).toBe('Box.<uint.<16>>');
  expect(observeScript(body + `const x: Box.<uint8> = new ${name}.<uint8>();`)).toMatchObject(dynamic);
});

test('a primary with an ordinary base can inherit its replacement object', () => {
  expect(evaluated(`class Parent { constructor() { return {read() { return "actual"; }}; } }
    class Box<T: type> extends Parent { read() { return 7; } }
    const C = Box; const answer: string = new C.<uint8>().read(); answer;`)).toBe('actual');
});

test('a module with an independently established constructor mismatch rejects before its body', async () => {
  expect(await observeModuleGraph({ main: box + 'const x: Box.<uint16> = new Box.<uint8>(1);' }))
    .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-assignability' } });
});

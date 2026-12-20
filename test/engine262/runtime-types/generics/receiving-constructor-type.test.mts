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

const implemented = 'interface I<T: type> { x: T; } class C implements I.<uint8> { x: uint8 = 1; } ';

test('an interface application preserves the selected constructor through substitution', () => {
  expect(observeScript(implemented + 'let i: I.<T: string> = new C();')).toMatchObject({
    ...early, diagnostic: { code: 'RT_ASSIGNABILITY', rule: 'rt-assignability', phase: 'static' },
  });
  expect(evaluated(implemented + 'let i: I.<uint8> = new C(); String(i.x);')).toBe('1');
  expect(evaluated(implemented + 'C = class { x: string = "ok"; }; let i: I.<string> = new C(); i.x;')).toBe('ok');
});

test('the interface binding and its arguments can affect the constructor read', () => {
  expect(evaluated(implemented + `
    I = class<T: type> { static { C = class { x: string = "changed"; }; } };
    let result = "accepted";
    try { let i: I.<string> = new C(); } catch (e) { result = e.name; }
    result + "/" + new C().x;`)).toBe('TypeError/changed');
  expect(evaluated(implemented + `
    class G<T: type> { static { C = class { x: G.<string> = new G.<string>(); }; } }
    let i: I.<G.<string>> = new C(); String(i.x instanceof G.<string>);`)).toBe('true');
  expect(evaluated(`
    const Str = type string;
    Object.defineProperty(globalThis, "string", { get() { C = class { x: Str = "changed"; }; return Str; } });
    ${implemented} let i: I.<string> = new C(); i.x;`)).toBe('changed');
});

test('admission to the applied interface precedes the next constructor read', () => {
  expect(evaluated(`
    interface I<T: type> { readonly x: T; }
    class C implements I.<uint8> { x: uint8 = 1; }
    let i: I.<string> = { get x() { C = class { x: string = "changed"; }; return "first"; } };
    const next: string = new C().x; next;`)).toBe('changed');
});

test('a generic class reads its base at application, including through an alias', () => {
  expect(observeScript('class A {} const Base = A; class W<T: type> extends Base {} '
    + 'const v: W.<string> = new W.<number>();')).toMatchObject(early);
  expect(observeScript(`
    class Base {}
    class W<T: type> extends Base {}
    class Other<U: type = uint8> { static { W = class<T: type> {}; } }
    Base = Other;
    const v: W.<string> = new W.<number>();`)).toMatchObject(dynamic);
  expect(evaluated(`
    let log = "";
    class Base {}
    class W<T: type> extends Base {}
    class Other<U: type = uint8> { static { log += "applied/"; } }
    Base = Other;
    try { const v: W.<string> = new W.<number>(); } catch (e) { log += e.name; }
    log;`)).toBe('applied/TypeError');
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

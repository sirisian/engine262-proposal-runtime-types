import { test, expect } from 'vitest';
import { evaluated, expectEarlyError, expectThrownKind, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

// #sec-type-references and #sec-bindtypearguments. Builder calls supply
// their computed result. A saved integer constant supplies a value only
// when the receiving parameter expects one.

test('a builder call supplies a value parameter its computed value', () => {
  expect(evaluated('function Inc(n: uint32): uint32 { return n + 1; } function g<N: uint32>(): string { return String(N); } g.<Inc(150)>();')).toBe('151');
});

test('a computed value outside the parameter domain is refused', () => {
  expect(observeScript('function Big(): uint32 { return 300; } function g<N: uint8>(): string { return String(N); } g.<Big()>();').completion.Type).toBe('throw');
});

test('a builder call still supplies a type parameter its type', () => {
  expect(evaluated("function T(): type { return uint8; } function h<U: type>(): string { return 'ok'; } h.<T()>();")).toBe('ok');
});

test('a saved integer supplies a value parameter in positional and named applications', () => {
  const source = 'const K:uint32=151; function g<N:uint32>():string{return String(N);} ';
  expect(evaluated(`${source}g.<K>();`)).toBe('151');
  expect(evaluated(`${source}g.<N:(K)>();`)).toBe('151');
});

test('a saved argument still needs a constant source, a value parameter and a matching domain', () => {
  const g = 'function g<N:uint32>():string{return String(N);} g.<K>();';
  expectThrownKind(`let K:uint32=151;${g}`, 'TypeError');
  expectThrownKind(`const K=(()=>151)();${g}`, 'TypeError');
  expectThrownKind('const K:uint32=151;function g<T:type>():string{return String(T);}g.<K>();', 'TypeError');
  expectEarlyError('const K:uint32=300;function g<N:uint8>():string{return String(N);}g.<K>();', 'StaticTypeError');
});

const nine = 'function Nine(): uint8 { return 9; } ';
const family = 'class Box<N: uint8> { size(): uint8 { return N; } } ';

test('a computed class argument binds in the caller and keys the same specialization', () => {
  expect(evaluated(nine + family + 'const a = Box.<Nine()>; const b = Box.<9>; String(a === b);')).toBe('true');
  expect(evaluated(nine + family + '{ function Nine(): uint8 { return 4; } String(new Box.<Nine()>().size()); }')).toBe('4');
  expect(evaluated(nine + family + 'function size(x: Box.<Nine()>) { return x.size(); } String(size(new Box.<9>()));')).toBe('9');
});

test('computed superclass arguments complete before invariant admission and overload ranking', () => {
  const inherited = nine + family + 'class Child extends Box.<Nine()> {} ';
  const overload = 'function use(x: string): string { return "string"; } ';
  expect(evaluated(inherited + overload + 'function use(x: Box.<9>): string { return "box"; } use(new Child());')).toBe('box');
  expect(evaluated(inherited + 'function use(x: Box.<9> | null) { return "union"; } use(new Child());')).toBe('union');
  const result = observeScript(inherited + overload + 'function use(x: Box.<10>): string { return "box"; } use(new Child());');
  expect(result).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
});

test('a written result retains both enclosing and class value-parameter domains', () => {
  expect(evaluated(family + 'function Inc(x: uint8): uint8 { return x + 1; } '
    + 'function make<N: uint8>(): Box.<Inc(N)> { return new Box.<Inc(N)>(); } String(make.<8>().size());')).toBe('9');
});

test('computed type and value results go to their assigned slots after names and packs', () => {
  const prelude = nine + 'function Ty(): type { return string; } ';
  expect(evaluated(prelude + 'class Pair<T: type, N: uint8> {} const a = Pair.<N: Nine(), T: Ty()>; const b = Pair.<string, 9>; String(a === b);')).toBe('true');
  expect(evaluated(prelude + 'class Pack<...I: [].<uint8>, T: type> {} const a = Pack.<Nine(), Nine(), Ty()>; const b = Pack.<9, 9, string>; String(a === b);')).toBe('true');
  expect(evaluated(prelude + 'type Prefix = [string, boolean]; class Slots<T: type, U: type, N: uint8> {} '
    + 'const a = Slots.<...Prefix, Nine()>; const b = Slots.<string, boolean, 9>; String(a === b);')).toBe('true');
  expect(observeScript(prelude + family + 'new Box.<Ty()>();')).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(observeScript('function Big(): uint32 { return 300; } ' + family + 'type Bad = Box.<Big()>;'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
});

test('a live erased family supplies its argument kind when applied', () => {
  const src = nine + 'class V<N: uint8> {} class T<U: type> {} let family: any = V; const a = family.<Nine()>; '
    + 'family = T; let caught = false; try { const b = family.<Nine()>; } catch (e) { caught = true; } '
    + 'String(a === V.<9>) + "/" + String(caught);';
  expect(evaluated(src)).toBe('true/true');
});

test('a producer contract and a computed superclass agree across a re-export', async () => {
  const sources = {
    base: 'export class Box<N: uint8> {} export function use(x: Box.<9>) { return "base"; }',
    relay: 'export { Box as Family, use } from "base";',
    main: 'import { Family, use } from "relay"; ' + nine
      + 'class Child extends Family.<Nine()> {} if (use(new Child()) !== "base") throw Error("wrong result");',
  };
  const steps = await observeModuleSequence(sources, ['base', 'main']);
  expect(steps.map((step) => step.status)).toEqual(['fulfilled', 'fulfilled']);
});

test('inferred construction results carry the specialization from that evaluation', () => {
  const src = 'class Box<N:uint8>{n(){return N;}} function Succ(x:uint8):uint8{return x+1;} '
    + 'function make<N:uint8>(){return new Box.<Succ(N)>();} ';
  expect(evaluated(src + 'const a=make.<2>(); const b:Box.<9>=make.<8>(); String(a.n())+"/"+String(b.n());')).toBe('3/9');
  expect(observeScript(src + 'const wrong:Box.<6>=make.<8>();')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(evaluated('class P<...Ns:[].<uint8>>{size(){return Ns.length;}} function Inc(x:uint8):uint8{return x+1;} '
    + 'function f<N:uint8>(){return new P.<Inc(N),3>();} const p=f.<8>();const q:P.<9,3>=p;String(q.size());')).toBe('2');
  expect(evaluated('function outer<N:uint8>(){class Local<M:uint8>{n(){return M;}} function Add(x:uint8):uint8{return N+x;} '
    + 'return function<M:uint8>(){return new Local.<Add(M)>();};} const a=outer.<1>();const b=outer.<2>(); '
    + 'const x=a.<5>();const y=b.<5>();String(x.n())+"/"+String(y.n())+"/"+String(x.constructor===y.constructor);')).toBe('6/7/false');
});

test('a computed constructor argument cannot promise the allocated instance when the constructor replaces it', () => {
  const producer = 'class Other {} class Box<N:uint8> { constructor() { const other:any = new Other(); return other; } } '
    + 'function Succ(x:uint8):uint8 { return x + 1; } '
    + 'function computed<N:uint8>() { return new Box.<Succ(N)>(); } function written() { return new Box.<9>(); } ';
  expect(evaluated(producer + 'const a:Other = computed.<8>(); const b:Other = written(); String(a instanceof Other && b instanceof Other);'))
    .toBe('true');
  for (const call of ['computed.<8>()', 'written()']) {
    expect(observeScript(producer + `const wrong:Box.<9> = ${call};`)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  }
});

test('an imported inferred factory keeps its own builder and parameter bindings', async () => {
  const steps = await observeModuleSequence({
    base: 'class Box<N:uint8>{n(){return N;}} function Succ(x:uint8):uint8{return x+1;} '
      + 'export function make<N:uint8>(){return new Box.<Succ(N)>();}',
    relay: 'export {make} from "base";',
    main: 'import {make} from "relay";function Succ(x:uint8):uint8{return x+2;}const a=make.<2>();const b=make.<8>();'
      + 'if(a.n()!==3||b.n()!==9)throw new Error("wrong specialization");',
  }, ['base', 'main']);
  expect(steps.map((s) => s.status)).toEqual(['fulfilled', 'fulfilled']);
});

const singleton = 'function Single(): type { return type 9; } ';

test.each([
  ['interface', 'interface G<N: uint8> {}', 'G.<((Nine()))>', 'G.<9>'],
  ['alias', 'type G<N: uint8> = [N].<string>;', 'G.<((Nine()))>', 'G.<9>'],
  ['class', 'class G<N: uint8> {}', 'G.<((Nine()))>', 'G.<9>'],
  ['function', 'function G<N: uint8>(): uint8 { return N; }', 'G.<((Nine()))>()', '9'],
])('grouping keeps the computed argument kind for a %s', (_kind, declaration, use, expected) => {
  expect(evaluated(nine + declaration + ' String(' + use + ' === ' + expected + ');')).toBe('true');
  expect(observeScript(singleton + declaration + use.replace('Nine', 'Single') + ';'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-type-evaluation' } });
  expect(observeScript('function Big(): uint32 { return 300; } ' + declaration + use.replace('Nine', 'Big') + ';'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
});

test.each([
  'interface G<...N: [].<uint8>, T: type = string> {}',
  'type G<...N: [].<uint8>, T: type = string> = T;',
])('a value and its literal type stay distinct during pack assignment in %s', (declaration) => {
  const src = nine + singleton + declaration;
  expect(evaluated(src + 'const a = G.<Nine(), (Single())>; String(a === G.<9, Single()> && a !== G.<9, string>);')).toBe('true');
  expect(evaluated(src + 'let g: any = G; String(g.<Nine(), (Single())> === G.<9, Single()>);')).toBe('true');
  expect(observeScript(src + 'G.<Single(), (Nine())>;'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-generic-argument' } });
});

test.each([
  'interface G<T: type extends string> {}',
  'type G<T: type extends string> = T;',
  'class G<T: type extends string> {}',
  'function G<T: type extends string>() {}',
])('an erased %s tests a literal type without converting its value', (declaration) => {
  const src = singleton + declaration + 'let g: any = G; try { g.<(Single())>'
    + (declaration.startsWith('function') ? '()' : '') + '; throw 1; } catch (e) { if (!(e instanceof TypeError)) throw e; } "ok";';
  expect(evaluated(src)).toBe('ok');
});

test('an open argument completes with the current specialization', () => {
  const src = 'function inc(n: uint8): uint8 { return n + 1; } interface I<N: uint8> {} '
    + 'function f<M: uint8>() { return I.<(inc(M))>; } String(f.<8>() === I.<9> && f.<4>() === I.<5>);';
  expect(evaluated(src)).toBe('true');
});

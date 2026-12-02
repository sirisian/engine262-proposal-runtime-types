import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';

const early = (rule: string) => ({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });

test('adding an inherited arm preserves a base-admitted omission and the actual argument count', () => {
  const classes = `class Dog {}
    class A { f(a: any): string { return typeof a + "/" + arguments.length; } }
    class B extends A { f(a: Dog): string { return "dog"; } }`;
  expect(evaluated(classes + 'function use(v: A) { return v.f(); } use(new B());')).toBe('undefined/0');
  expect(evaluated(classes + 'const b: any = new B(); b.f(undefined);')).toBe('undefined/1');
  expect(evaluated(classes + 'new B().f(new Dog());')).toBe('dog');
});

test('declared arms precede the syntactic catch-all after contextual viability', () => {
  const declarations = ['function f(x) { return 3; }', 'function f(x?: string): string { return "optional"; }'];
  for (const defs of [declarations.join(' '), declarations.reverse().join(' ')]) {
    expect(evaluated(defs + 'f();')).toBe('optional');
    expect(evaluated(defs + 'const n: uint8 = f(); String(n);')).toBe('3');
  }
  expect(evaluated('class A { f(x) { return "A"; } } class B extends A { f(x?: string): string { return "B"; } } new B().f();')).toBe('B');
});

test('supplied arguments rank normally and fitting arities survive ties', () => {
  expect(evaluated('function f(x: uint8, tail: any): string { return "exact"; } function f(x: any): string { return "wide"; } f(1 := uint8);')).toBe('exact');
  expect(evaluated('function f(): string { return "zero"; } function f(x: any): string { return "plain"; } f();')).toBe('zero');
  const defs = 'function f(x: undefined): string { return "undefined"; } function f(x: any): uint8 { return 2; }';
  expect(observeScript(defs + 'f();')).toMatchObject(early('rt-ambiguous-call'));
  expect(evaluated(defs + 'const n: uint8 = f(); String(n);')).toBe('2');
  expect(evaluated(defs + 'f(undefined);')).toBe('undefined');
  const inherited = 'class A { f(x: any): uint8 { return 2; } } class B extends A { f(x: undefined): string { return "undefined"; } }';
  expect(evaluated(inherited + 'const n: uint8 = new B().f(); String(n);')).toBe('2');
  expect(evaluated(inherited + 'const s: string = new B().f(); s;')).toBe('undefined');
});

test('a provably ambiguous omitted tail is diagnosed at declaration', () => {
  expect(observeScript('function f(x: string, y: any): string { return "A"; } function f(x: string, y: undefined): string { return "B"; } "end";'))
    .toMatchObject(early('rt-overload-declaration'));
  expect(observeScript('class A { f(x: any): string { return "A"; } } class B extends A { f(x: undefined): string { return "B"; } } "end";'))
    .toMatchObject(early('rt-overload-declaration'));
});

test('ordinary exhaustion preserves reflection, forwarding, and constructor and static method entry', () => {
  const defs = 'function f(x: any): string { return "A" + arguments.length; } function f(x: uint8, y: uint8): string { return "N"; }';
  expect(evaluated(defs + 'String(f.length) + "/" + Reflect.apply(f, null, []) + "/" + f(...[]);')).toBe('1/A0/A0');
  expect(evaluated(defs + 'const saved: any = f.bind(null); saved();')).toBe('A0');
  expect(evaluated('class C { tag: string; constructor(x: any) { this.tag = typeof x + "/" + arguments.length; } constructor(x: uint8) { this.tag = "number"; } } (new C()).tag;')).toBe('undefined/0');
  expect(evaluated('class A { static f(x: any): string { return "A" + arguments.length; } } class B extends A { static f(x: uint8): string { return "B"; } } B.f();')).toBe('A0');
});

test('rest giveback is preserved and a failed distribution can consume the last argument', () => {
  const form = (tail: string) => `function f(...r: [].<uint8>, tail: ${tail}): string {
      return r.length + "/" + String(tail) + "/" + arguments.length; }
    function f(x: string): string { return x; }`;
  expect(evaluated(form('any') + 'f(1 := uint8);')).toBe('0/1/1');
  expect(evaluated(form('undefined') + 'f(1 := uint8);')).toBe('1/undefined/1');
  expect(evaluated(form('undefined') + 'const saved: any = f; saved();')).toBe('0/undefined/0');
});

test('an empty or populated reference run still belongs to a reference rest', () => {
  const defs = `function f(ref ...xs: [].<uint8>, tail: undefined): string { return typeof tail + "/" + arguments.length; }
    function f(x: boolean): string { return "other"; }
    function pass(ref ...ys: [].<uint8>) { return f(...ys); }`;
  expect(evaluated(defs + 'let n: uint8 = 1; pass(ref n);')).toBe('undefined/1');
  expect(evaluated(defs + 'pass();')).toBe('undefined/0');
  expect(observeScript('function f(ref ...xs: [uint8], tail: any): string { return "R"; } function f(x: uint8): string { return "N"; } f();'))
    .toMatchObject(early('rt-call-argument'));
});

test('omission cannot skip a supplied position, invent a reference, or fill a named gap', () => {
  const other = 'function f(x: boolean): string { return "B"; }';
  for (const [sig, call] of [
    ['x: string | undefined, y: uint8', 'f(1)'], ['x?: string, y: uint8, tail: any', 'f(1)'],
    ['ref x: any', 'f()'], ['a: uint8, b: undefined', 'f(a: 1)'], ['a: uint8, b: undefined', 'f(...{a: 1})'],
  ]) {
    expect(observeScript(`function f(${sig}): string { return "A"; } ${other} ${call};`)).toMatchObject(early('rt-call-argument'));
  }
});

test('only the selected initializer runs', () => {
  expect(evaluated('let n = 0; function f(x: string = (++n, "default")): string { return x + n; } function f(x: any): string { return "plain"; } f();')).toBe('default1');
  expect(evaluated('let n = 0; function f(x: uint8, tail: any): string { return "plain" + n; } function f(x: string, t: string = (++n, "unused")): string { return t; } f(1);')).toBe('plain0');
});

test('an optional positional prefix receives each supplied argument before a trailing rest', () => {
  const family = 'class Animal {} class Dog extends Animal {} ';
  const arms = `let broad = 0, narrow = 0;
    function f(label: string, ...xs: [].<Animal>): Animal { broad++; return xs[0]; }
    function f(first?: string, second?: string, ...xs: [].<Dog>): Dog { narrow++; return xs[0]; }
    const dog = new Dog(); const a: Animal = dog;`;
  for (const call of ['f("s", a)', 'Reflect.apply(f, null, ["s", a])', '(f.bind(null))("s", a)', 'f(...["s", a])']) {
    expect(evaluated(family + arms + `String(${call} === dog) + "/" + broad + "/" + narrow;`)).toBe('true/1/0');
  }
  for (const call of ['f("s", undefined, dog)', 'f("s", "t", dog)', 'f(first: "s", xs: dog)']) {
    expect(evaluated(family + arms + `String(${call} === dog) + "/" + broad + "/" + narrow;`)).toBe('true/0/1');
  }
  expect(evaluated(family + 'function f(s: string, ...as: [].<Animal>): string { return "wide"; }'
    + 'function f(x?: string, y?: string, ...ds: [].<Dog>): number { return 7; }'
    + 'const a: Animal = new Dog(); f("s", a);')).toBe('wide');
});

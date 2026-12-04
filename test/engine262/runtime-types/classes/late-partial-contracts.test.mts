import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const animals = 'class Animal {} class Dog extends Animal {}';
const roots = animals + ' class Base {} class Other {}';
const broad = 'n(x:Animal):number { return 7; }';
const narrow = 'n(x:Dog):string { return "dog"; }';
const child = 'class Derived extends Base {' + broad + '}';
const part = 'partial class Base {' + narrow + '}';
const early = (rule: string) => ({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });

for (const side of ['', 'static ']) {
  const label = side.trim() || 'instance';
  for (const [kind, own, inherited, rule] of [
    ['equal parameters', broad, 'n(x:Animal):string { return "dog"; }', 'rt-inherited-contract'],
    ['more specific inherited result', broad, narrow, 'rt-inherited-contract'],
    ['more specific derived result', narrow, broad, 'rt-inherited-contract'],
    ['omitted argument ambiguity', 'n(x?:string):string{return "d";}', 'n(x?:boolean):string{return "b";}', 'rt-overload-declaration'],
  ]) {
    test(label + ' ' + kind + ' is checked in either declaration order', () => {
      const derived = 'class Derived extends Base {' + side + own + '}';
      const extension = 'partial class Base {' + side + inherited + '}';
      for (const body of [derived + extension, extension + derived]) {
        expect(observeScript(roots + body)).toMatchObject(early(rule));
      }
    });
  }

  test(label + ' accepts disjoint and covariant arms in both orders', () => {
    for (const [own, signature] of [
      ['n(x:Animal):Animal{return x;}', 'n(x:string):string{return x;}'],
      ['n(x:Animal):Animal{return x;}', 'n(x:Dog):Dog{return x;}'],
      ['n(x:Animal):Dog{return new Dog();}', 'n(x:Animal):Animal{return x;}'],
    ]) {
      const derived = 'class Derived extends Base {' + side + own + '}';
      const extension = 'partial class Base {' + side + signature + '}';
      for (const body of [derived + extension, extension + derived]) expect(evaluated(roots + body + '"ok";')).toBe('ok');
    }
  });

  test(label + ' follows the nearest declaration for a late overload', () => {
    const derived = 'class Derived extends Middle {' + side + broad + '}';
    const extension = 'partial class Base {' + side + narrow + '}';
    for (const member of ['', side + 'n(s:string):string{return s;}']) {
      expect(observeScript(roots + 'class Middle extends Base {' + member + '}' + derived + extension)).toMatchObject(early('rt-inherited-contract'));
    }
    for (const mask of ['n = 1;', 'n(x){return x;}', '[getName()] = 1;']) {
      expect(evaluated(roots + 'function getName(){return "n";} class Middle extends Base {' + side + mask + '}' + derived + extension + '"ok";')).toBe('ok');
    }
  });

  test(label + ' exact override can return the derived class through an intermediate', () => {
    const hierarchy = 'class Base {} class Middle extends Base {}';
    const derived = 'class Derived extends Middle {' + side + 'n(x:uint8):Derived{return new Derived();}}';
    for (const result of ['Middle', 'Derived']) {
      const extension = 'partial class Base {' + side + 'n(x:uint8):' + result + '{return new ' + result + '();}}';
      for (const body of [derived + extension, extension + derived]) expect(evaluated(hierarchy + body + '"ok";')).toBe('ok');
    }
  });

  test(label + ' exact override uses published inferred returns', () => {
    expect(observeScript('class Base {' + side + 'n(x:uint8){const v:string="b";return v;}}'
      + 'class Derived extends Base {' + side + 'n(x:uint8){const v:number=7;return v;}}')).toMatchObject(early('rt-inherited-contract'));
  });
}

test('registration uses the actual heritage and target at their respective reads', () => {
  const saved = 'const Saved=Base;';
  expect(evaluated(roots + saved + child + 'Base=Other;' + part + '"ok";')).toBe('ok');
  expect(observeScript(roots + saved + child + 'Base=Other;' + part.replace('class Base', 'class Saved'))).toMatchObject(early('rt-inherited-contract'));
  expect(evaluated(roots + saved + 'Base=Other;' + part + child.replace('extends Base', 'extends Saved') + '"ok";')).toBe('ok');
  expect(evaluated(roots + child + '{class Base {}' + part + '}"ok";')).toBe('ok');
});

test('a retained callable view survives a failed registration and the next partial can install', () => {
  const source = roots + child + 'const d=new Derived();const view:(this:any,x:Animal)=>number=d.n;'
    + 'function choose(){return Base;}let T=choose(), reason="none";'
    + 'try {partial class T {fresh(){return 1;}' + narrow + '}} catch (e) {reason=e.constructor.name;}'
    + 'partial class T {other(){return 2;}}'
    + '[reason,Object.hasOwn(Base.prototype,"fresh"),Object.hasOwn(Base.prototype,"n"),d.other(),view.call(d,new Dog())].join("/");';
  expect(evaluated(source)).toBe('TypeError/false/false/2/7');
});

test('a pending registration uses the current lexical activation and crossed branch', () => {
  const source = 'function run(use){' + roots + child
    + 'function pick(){return use ? Base : Other;}let T=pick(); partial class T {' + narrow + '}'
    + 'return Object.hasOwn(Other.prototype,"n");} let first=run(false),reason;try{run(true);}catch(e){reason=e.constructor.name;}'
    + '[first,reason,run(false)].join("/");';
  expect(evaluated(source)).toBe('true/TypeError/true');
  expect(evaluated(roots + child + 'if(false){' + part + '}"ok";')).toBe('ok');
  expect(observeScript(roots + 'function install(){' + part + '}' + child + 'install();'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('fixed numeric selectors use the admitted tuple for both a known and an opaque target', () => {
  const base = animals + 'class Base<N:uint8>{} const Family=Base;';
  for (const opaque of [false, true]) {
    const target = opaque ? 'function pick(){return Family;} let T=pick();' : '';
    const extension = 'partial class ' + (opaque ? 'T' : 'Family') + '<9>{' + narrow + '}';
    const source = (n: number) => base + 'class Derived extends Family.<' + n + '>{' + broad + '}' + target + extension + '"ok";';
    expect(observeScript(source(9))).toMatchObject(opaque ? { bodyEntered: true, errorClass: 'TypeError' } : early('rt-inherited-contract'));
    expect(evaluated(source(8))).toBe('ok');
  }
});

test('an imported family and a re-export retain identity at an ordinary module declaration', async () => {
  const sources = { lib: 'export class Animal{} export class Dog extends Animal{} export class Base{}',
    bridge: 'export {Animal,Dog,Base as Family} from "lib";',
    main: 'import {Animal,Dog,Family as Base} from "bridge";' + child + part };
  expect(await observeModuleGraph(sources)).toMatchObject({ status: 'rejected', errorClass: 'StaticTypeError', bodyEntries: [],
    diagnostic: { rule: 'rt-inherited-contract' } });
});

test('a module can call a producer registration after the producer has exported its subclass', async () => {
  const lib = 'export ' + animals + ' export class Base{} export ' + child + ' export function install(){' + part + '}';
  const sources = { lib, bridge: 'export {install} from "lib";', main: 'import {install} from "bridge"; install();' };
  expect(await observeModuleGraph(sources)).toMatchObject({ status: 'rejected', errorClass: 'TypeError', bodyEntries: ['lib', 'bridge', 'main'] });
});

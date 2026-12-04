import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';

const animals = 'class Animal{} class Dog extends Animal{} ';
const roots = animals + 'class Base{} class Other{} ';
const broad = 'n(x:Animal):number{return 7;}';
const narrow = 'n(x:Dog):string{return "dog";}';
const child = (method: string) => 'function child(P){return class extends P{' + method + '};}';
const install = (method: string) => 'function install(T){partial class T{fresh(){return 1;}' + method + '}}';
const thrown = { bodyEntered: true, errorClass: 'TypeError' };
const lib = 'export class Base{} export class Other{} export class Animal{} export class Dog extends Animal{}';
const bridge = 'export {Base as Family,Other,Animal,Dog} from "lib";';

for (const side of ['', 'static ']) {
  const label = side.trim() || 'instance';
  for (const [name, own, added, unsafe] of [
    ['a narrower inherited result', broad, narrow, true],
    ['a narrower own result', narrow, broad, true],
    ['different results with identical parameters', broad, 'n(x:Animal):string{return "s";}', true],
    ['an ambiguous omission', 'n(x?:string):string{return "d";}', 'n(x?:boolean):string{return "b";}', true],
    ['a disjoint arm', broad, 'n(x:string):string{return x;}', false],
    ['a covariant result', 'n(x:Animal):Animal{return x;}', 'n(x:Dog):Dog{return x;}', false],
  ] as const) {
    test(label + ' checks ' + name + ' at the declaration that joins the two families', () => {
      const declarations = roots + child(side + own) + install(side + added);
      for (const order of ['const D=child(Base);install(Base);', 'install(Base);const D=child(Base);']) {
        const source = declarations + order + '"ok";';
        if (unsafe) expect(observeScript(source)).toMatchObject(thrown);
        else expect(evaluated(source)).toBe('ok');
      }
    });
  }

  test(label + ' tracks an inherited arm through intermediate methods and respects a replacement', () => {
    const cases = [['', true], [side + 'n(s:string):string{return s;}', true],
      [side + 'n=1;', false], [side + 'n(x){return x;}', false], [side + 'get n(){return 1;}', false],
      [side + '[key()]=1;', false]] as const;
    for (const [member, unsafe] of cases) {
      const source = roots + 'function key(){return "n";}function middle(P){return class extends P{' + member + '};}'
        + child(side + broad) + install(side + narrow) + 'const Mid=middle(Base), D=child(Mid);install(Base);"ok";';
      if (unsafe) expect(observeScript(source)).toMatchObject(thrown);
      else expect(evaluated(source)).toBe('ok');
    }
  });

  test(label + ' checks separately compiled modules in both load orders', async () => {
    const derived = 'import {Family,Animal} from "bridge"; export class D extends Family{' + side + broad + '}';
    for (const [first, last] of [['derived', 'extension'], ['extension', 'derived']]) {
      const main = 'import "' + first + '";import "' + last + '";';
      const extension = 'import {Family as T,Dog} from "bridge";partial class T{' + side + narrow + '}';
      expect(await observeModuleGraph({ lib, bridge, derived, extension, main })).toMatchObject({
        status: 'rejected', bodyEntries: ['lib', 'bridge', first, last], errorClass: 'TypeError',
      });
      expect(await observeModuleGraph({ lib, bridge, derived, extension: extension.replace('Family as T', 'Other as T'), main }))
        .toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'bridge', first, last, 'main'] });
    }
  });
}

test('a later evaluation graph observes the already published family without importing the subclass', async () => {
  const derived = 'import {Base,Animal} from "lib";export class D extends Base{' + broad + '}';
  const first = 'import "derived";';
  const extension = 'import {Base,Dog} from "lib";partial class Base{fresh(){return 1;}' + narrow + '}';
  const check = 'import {Base} from "lib";if(Object.hasOwn(Base.prototype,"fresh")||Object.hasOwn(Base.prototype,"n"))throw Error("published");';
  const results = await observeModuleSequence({ lib, derived, first, extension, check }, ['first', 'extension', 'check']);
  expect(results.map(({ status, bodyEntries, errorClass }) => [status, bodyEntries, errorClass])).toEqual([
    ['fulfilled', ['lib', 'derived', 'first'], undefined], ['rejected', ['extension'], 'TypeError'], ['fulfilled', ['check'], undefined],
  ]);
});

test('every matching cached application is checked before the first one changes', () => {
  const setup = animals + 'class Base<N:uint8>{}const First=Base.<8>,Second=Base.<9>;' + child(broad) + 'const D=child(Second);';
  for (const [selector, expected] of [['_', 'TypeError/false/false'], ['9', 'TypeError/false/false'], ['8', 'none/true/false']]) {
    const source = setup + 'function update(T){partial class T<' + selector + '>{fresh(){return 1;}' + narrow + '}}'
      + 'let why="none";try{update(Base);}catch(e){why=e.constructor.name;}[why,Object.hasOwn(First.prototype,"fresh"),Object.hasOwn(Second.prototype,"fresh")].join("/");';
    expect(evaluated(source)).toBe(expected);
  }
});

test('the actual application of a generic descendant carries the promise', () => {
  const setup = roots + 'class D<T:type> extends Base{n(x:T):number{return 7;}}' + install(narrow);
  expect(evaluated(setup + 'install(Base);"ok";')).toBe('ok');
  expect(evaluated(setup + 'const C=D.<string>;install(Base);"ok";')).toBe('ok');
  for (const order of ['const C=D.<Animal>;install(Base);', 'install(Base);const C=D.<Animal>;']) {
    expect(observeScript(setup + order)).toMatchObject(thrown);
  }
});

test('a failed partial preserves the old callable and permits a subsequent compatible registration', () => {
  const source = roots + child(broad) + install(narrow) + 'const D=child(Base),d=new D(), saved=d.n;let why="none";'
    + 'try{install(Base);}catch(e){why=e.constructor.name;}function good(T){partial class T{other(){return 2;}}}good(Base);'
    + '[why,Object.hasOwn(Base.prototype,"fresh"),Object.hasOwn(Base.prototype,"n"),d.other(),saved.call(d,new Dog())].join("/");';
  expect(evaluated(source)).toBe('TypeError/false/false/2/7');
});

test('two evaluations of the same class expression have independent families', () => {
  const source = animals + 'function family(){return class{};}const A=family(),B=family();' + child(broad) + install(narrow)
    + 'const D=child(A);install(B);let why="none";try{install(A);}catch(e){why=e.constructor.name;}'
    + '[Object.hasOwn(B.prototype,"n"),why,Object.hasOwn(A.prototype,"fresh")].join("/");';
  expect(evaluated(source)).toBe('true/TypeError/false');
});

test('failed class initialization leaves no obligations from an unpublished class', () => {
  const source = roots + install(narrow) + 'function make(P){return class extends P{' + broad + 'static{throw Error("stop");}};}'
    + 'try{make(Base);}catch(e){}install(Base);String(Object.hasOwn(Base.prototype,"fresh"));';
  expect(evaluated(source)).toBe('true');
});

test('an existing conflict rejects before static effects and a reentrant registration is seen at publication', () => {
  expect(evaluated(roots + install(narrow) + 'let runs=0,why="none";function make(P){return class extends P{' + broad + 'static{runs++;}};}'
    + 'install(Base);try{make(Base);}catch(e){why=e.constructor.name;}[why,runs].join("/");')).toBe('TypeError/0');
  expect(evaluated(roots + install(narrow) + 'let why="none";function make(P){return class extends P{' + broad + 'static{install(P);}};}'
    + 'try{make(Base);}catch(e){why=e.constructor.name;}[why,Object.hasOwn(Base.prototype,"n")].join("/");')).toBe('TypeError/true');
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const early = (rule: string) => ({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule } });

for (const side of ['instance', 'static']) {
  const prefix = side === 'static' ? 'static ' : '';
  const home = prefix ? 'Middle' : 'Middle.prototype';
  const receiver = prefix ? 'Target' : 'new Target()';
  const number = `${prefix}read(n:number):number { log+="N"; return n+4; }`;
  const string = `${prefix}read(s:string):string { log+="S"; return s+"!"; }`;
  const boolean = `${prefix}read(b:boolean):boolean { log+="B"; return !b; }`;
  const base = `let log=""; class Base { ${number} } class Middle extends Base {} const Target=Middle;`;

  test(side + ' first own ordinary overload keeps both call signatures and saved base functions', () => {
    const source = base + `const view=${receiver}, before:any=view.read;
      partial class Target { ${string} }
      const n:number=view.read(n:2), s:string=view.read(s:"q");
      let failure; try { before.call(view,"q"); } catch(e) { failure=e.name; }
      [Object.hasOwn(${home},"read"),before===view.read,before.call(view,1),n,s,failure,log].join("/");`;
    expect(evaluated(source)).toBe('true/false/5/6/q!/TypeError/NSN');
    for (const call of ['view.read(true)', 'view.read(other:2)', 'view.read(other:"q")']) {
      expect(observeScript(base + `partial class Target { ${string} } const view=${receiver}; ${call};`))
        .toMatchObject(early('rt-call-argument'));
    }
  });

  test(side + ' a partial can replace one arm, retain another and introduce a third', () => {
    const replacement = `${prefix}read(n:number):number { log+="P"; return super.read(n)+1; }`;
    const source = `let log=""; class Base { ${number} ${boolean} } class Middle extends Base {}
      const Target=Middle; partial class Target { ${replacement} ${string} }
      const v=${receiver}; [v.read(1),v.read(true),v.read("t"),log].join("/");`;
    expect(evaluated(source)).toBe('6/false/t!/PNBS');
  });

  test(side + ' an already-own descendant function sees a newly retained arm through its intermediate', () => {
    const source = base + `class Child extends Middle { ${boolean} }
      const v:any=${prefix ? 'Child' : 'new Child()'}, saved=v.read;
      function extend(K) { partial class K { ${string} } } extend(Middle);
      [saved===v.read,saved.call(v,2),saved.call(v,"x"),v.read(true),log].join("/");`;
    expect(evaluated(source)).toBe('true/6/x!/false/NSB');
  });

  test(side + ' incompatible ranked results and omitted-argument ambiguity diagnose the registration', () => {
    const animals = 'class Animal {} class Dog extends Animal {}';
    const compatible = `${animals} class Base { ${prefix}read(x:Animal):Animal { return x; } }
      class Middle extends Base {} const Target=Middle;
      partial class Target { ${prefix}read(x:Dog):Dog { return x; } }
      const view=${receiver}; [view.read(new Animal()).constructor.name,view.read(new Dog()).constructor.name].join("/");`;
    expect(evaluated(compatible)).toBe('Animal/Dog');
    const broad = 'read(x:Animal):number {return 5;}';
    const narrow = 'read(x:Dog):string {return "p";}';
    for (const [parent, part, rule] of [
      [broad,narrow,'rt-inherited-contract'], [narrow,broad,'rt-inherited-contract'],
      ['read(x?:string):string{return "a";}','read(x?:boolean):string{return "b";}','rt-overload-declaration'],
    ]) {
      const setup = `${animals} class Base {${prefix}${parent}} class Middle extends Base {}`;
      expect(observeScript(setup + `partial class Middle {${prefix}${part}}`)).toMatchObject(early(rule));
      expect(evaluated(setup + `function add(K) { partial class K {${prefix}tag(){} ${prefix}${part}} }
        let reason; try {add(Middle);} catch(e){reason=e.name;}
        [reason,Object.hasOwn(${home},"tag"),Object.hasOwn(${home},"read")].join("/");`)).toBe('TypeError/false/false');
    }
  });

  test(side + ' the first contribution occupies the key on each matching application', () => {
    const source = (prepare: string) => `let log=""; class A {${number}} class Family<T:type> extends A {}
      class Family<boolean> extends A {${number}} ${prepare}
      function add(K){partial class K<_>{${prefix}tag(){} ${string}}}
      let status;try{add(Family);status="ok";}catch(e){status=e.name;}
      function inspect(T){try{const Target=Family.<T>,v:any=${receiver};
        let s;try{s=v.read("x");}catch(e){s=e.name;}
        return [Object.hasOwn(${prefix ? 'Target' : 'Target.prototype'},"tag"),v.read(2),s].join(",");
      }catch(e){return e.name;}} [status,inspect(string),inspect(boolean),log].join("/");`;
    expect(evaluated(source('const one=Family.<string>,two=Family.<boolean>;')))
      .toBe('TypeError/false,6,TypeError/false,6,TypeError/NN');
    for (const prepare of ['', 'const one=Family.<string>;']) {
      expect(evaluated(source(prepare))).toBe('ok/true,6,x!/TypeError/SN');
    }
    expect(observeScript(base + `partial class Target {${string}} partial class Target {${boolean}}`))
      .toMatchObject(early('rt-duplicate-member'));
  });

  test(side + ' an inherited result predicate on a different call domain needs a separate proof', () => {
    const setup = `class Animal {} class Dog extends Animal {}
      class Root { ${prefix}read(x:Animal):number where return>3 {return 5;} }
      class Base extends Root { ${prefix}read(x:Animal):number {return 5;} }
      class Middle extends Base {}`;
    expect(observeScript(setup + `partial class Middle { ${prefix}read(x:Dog):number {return 2;} }`))
      .toMatchObject(early('rt-inherited-contract'));
  });

  test(side + ' separately evaluated modules expose retained overloads through a re-export', async () => {
    const modules = {
      lib: `export let log=""; export class Base {${number}} export class Middle extends Base {}`,
      bridge: 'export {Middle as Target} from "lib";',
      read: `import {Target} from "bridge"; export const v:any=${receiver},saved=v.read;`,
      plugin: `import {Target} from "bridge"; partial class Target {${prefix}read(s:string):string{return s+"!";}}`,
      use: `import {v,saved} from "read"; if(saved===v.read || saved.call(v,1)!==5 || v.read(2)!==6 || v.read("x")!=="x!") throw Error();`,
    };
    const steps = await observeModuleSequence(modules, ['read','plugin','use']);
    expect(steps.map(step => [step.status,step.bodyEntries])).toEqual([
      ['fulfilled',['lib','bridge','read']], ['fulfilled',['plugin']], ['fulfilled',['use']],
    ]);
  });
}

test('a callable accessor still occupies the name, and an interface result predicate remains visible', () => {
  expect(observeScript('class A {get m(){return x=>5;}}class B extends A{} partial class B{m(s:string):string{return s;}}'))
    .toMatchObject(early('rt-duplicate-member'));
  expect(observeScript('class Animal{} class Dog extends Animal{} interface I{m(x:Animal):number where return>3;}'
    + 'class A implements I{m(x:Animal):number{return 5;}}class B extends A{}'
    + 'partial class B{m(x:Dog):number{return 2;}}')).toMatchObject(early('rt-inherited-contract'));
});

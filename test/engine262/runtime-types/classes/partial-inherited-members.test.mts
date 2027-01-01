import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

for (const side of ['instance', 'static']) {
  const prefix = side === 'static' ? 'static ' : '';
  const home = side === 'static' ? 'Middle' : 'Middle.prototype';
  const receiver = side === 'static' ? 'Middle' : 'new Middle()';
  const base = `class Base {
    ${prefix}m<const N:number>(x:any):number where return>N { log+="B"; return 5; }
  }`;
  const covering = `${prefix}m<_>(x:any):number { log+="P"; return 9; }`;

  test(side + ' partial installs an own method without changing the function saved from its base', () => {
    const src = `let log=""; ${base} class Middle extends Base {}
      const view:any=${receiver}, oldLow=view.m.<4>, oldHigh=view.m.<10>;
      function apply(P) { partial class P { ${covering} } }
      apply(Middle);
      function call(fn) { try { return fn.call(view,0); } catch(e) { return e.name; } }
      [Object.hasOwn(${home},"m"),oldLow===view.m.<4>,call(oldLow),call(oldHigh),
       call(view.m.<4>),call(view.m.<10>),log].join("/");`;
    expect(evaluated(src)).toBe('true/false/5/TypeError/9/TypeError/BBPP');
  });

  test(side + ' known partial diagnoses a lost specialization, entry or result at its declaration', () => {
    const start = `let log=""; ${base} class Middle extends Base {} const Target=Middle;`;
    for (const member of ['m<string>(x:any):number{return 9;}', 'm<_>(x:any):string{return "s";}',
      'm<_>(x:any):number where x>2{return 9;}', 'get m(){return 9;}']) {
      expect(observeScript(start + `partial class Target { ${prefix}${member} }`))
        .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
    }
    expect(evaluated(start + `partial class Target { ${covering} } const view:any=${receiver}; String(view.m.<4>(0));`)).toBe('9');
  });

  test(side + ' equal ordinary method retains its super home and claims the key exactly once', () => {
    const src = `class Base { ${prefix}m(x:number):number { return x+5; } } class Middle extends Base {}
      const Target=Middle; partial class Target { ${prefix}m(x:number):number { return super.m(x)+1; } }
      function again(P) { partial class P { ${prefix}marker(){} ${prefix}m(x:number):number{return 12;} } }
      let why; try { again(Middle); why="ok"; } catch(e) { why=e.name; }
      const view:any=${receiver}; [why,Object.hasOwn(${home},"marker"),view.m(1)].join("/");`;
    expect(evaluated(src)).toBe('TypeError/false/7');
  });

  test(side + ' conditional partial distinguishes completed conflicting cases from future ones', () => {
    const src = (prepare: string) => `let log=""; ${base}
      class Middle<T:type> extends Base {} class Middle<uint8> extends Base { ${covering.replace('"P"','"C"')} }
      ${prepare}
      function add(P) { partial class P<_> { ${prefix}marker(){} ${covering} } }
      let status; try { add(Middle); status="ok"; } catch(e) { status=e.name; }
      function inspect(T) { try { const M=Middle.<T>,v:any=${side === 'static' ? 'M' : 'new M()'};
        return [Object.hasOwn(${side === 'static' ? 'M' : 'M.prototype'},"marker"),v.m.<4>(0)].join(","); } catch(e) {return e.name;} }
      [status,inspect(string),inspect(uint8),log].join("/");`;
    expect(evaluated(src('const first=Middle.<string>,second=Middle.<uint8>;'))).toBe('TypeError/false,5/false,9/BC');
    expect(evaluated(src('const first=Middle.<string>;'))).toBe('ok/true,9/TypeError/P');
    expect(evaluated(src(''))).toBe('ok/true,9/TypeError/P');
  });

  test(side + ' publication rechecks an own declaration installed while evaluating a key', () => {
    const src = `let log=""; ${base} class Middle extends Base {}
      function inner(P) { partial class P { ${prefix}m<_>(x:any):number {log+="I";return 8;} } }
      function key() {log+="K";inner(Middle);return "other";}
      function outer(P) { partial class P { ${prefix}[key()](){} ${covering} } }
      let status;try {outer(Middle);status="ok";}catch(e){status=e.name;}
      const view:any=${receiver};[status,Object.hasOwn(${home},"other"),view.m.<4>(0),log].join("/");`;
    expect(evaluated(src)).toBe('TypeError/false/8/KI');
  });

  test(side + ' independent module registration preserves an imported method and updates later lookup', async () => {
    const results = await observeModuleSequence({
      lib: `export const state={s:""}; export class Base {
        ${prefix}m<const N:number>(x:any):number where return>N{state.s+="B";return 5;}
      } export class Middle extends Base {}`,
      before: `import {Middle} from "lib"; export const view:any=${receiver}, old=view.m.<4>;`,
      plugin: `import {Middle as Target,state} from "lib"; partial class Target {
        ${prefix}m<_>(x:any):number {state.s+="P";return 9;} }`,
      after: `import {old,view} from "before"; import {state} from "lib";
        let high;try{high=view.m.<10>(0);}catch(e){high=e.name;}
        if(old===view.m.<4> || old.call(view,0)!==5 || view.m.<4>(0)!==9 || high!=="TypeError" || state.s!=="PBP")throw Error(state.s);`,
    }, ['before', 'plugin', 'after']);
    expect(results.map((step) => [step.status,step.bodyEntries])).toEqual([
      ['fulfilled',['lib','before']], ['fulfilled',['plugin']], ['fulfilled',['after']],
    ]);
  });
}

test('an interface lookup retains the inherited method and the replacement result obligation', () => {
  const src = (result: string) => `interface I { m(x:number):number where return<8; }
    class A {m(x:number):number{return 5;}} class B extends A implements I {}
    partial class B {m(x:number):number{return ${result};}}
    const a:any=new A(),b:any=new B();let bad;try{bad=b.m(0);}catch(e){bad=e.name;}
    [a.m(0),bad].join("/");`;
  expect(evaluated(src('x+9'))).toBe('5/TypeError');
  // A constant that breaks the obligation is refused where it is returned.
  expect(observeScript(src('9'))).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-return-contract' } });
});

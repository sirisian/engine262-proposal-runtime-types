import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

for (const baseFirst of [true, false]) {
  const order = baseFirst ? 'base first' : 'child first';
  const publish = (base: string, child: string) => baseFirst ? base + child : child + base;

  function contract(base: string, child: string, type: string, input: string): string {
    return evaluated(`
      let log = ""; class B {}
      function add(P) { partial class P { tag() {} n(y:${type}):${type} ${base} { return y; } } }
      function derive(P) { return class extends P {
        n(x:${type}):${type} ${child} { log += "D"; return x; } static { log += "S"; }
      }; }
      let D, why = "ok", value;
      try { ${publish('add(B);', 'D = derive(B);')} } catch (e) { why = e.name; }
      const phase = log;
      if (D) { const d:any = new D(); try { value = d.n(${input}); } catch (e) { value = e.name; } }
      [why, phase, Object.hasOwn(B.prototype, "tag"), value, log].join("/");
    `);
  }

  test(order + ' refuses a new entry condition at the declaration that establishes the override', () => {
    expect(contract('', 'where x > 0', 'uint8', '0')).toBe(baseFirst ? 'TypeError//true//' : 'TypeError/S/false/TypeError/S');
    expect(contract('where y > 3', 'where x >= 3', 'uint8', '3')).toBe('ok/S/true/3/SD');
  });

  test(order + ' uses the input domain and the inclusiveness of both bounds', () => {
    expect(contract('where y > 0', 'where x >= 1', 'uint8', '1')).toBe('ok/S/true/1/SD');
    expect(contract('where y > 0', 'where x >= 1', 'number', '0.5'))
      .toBe(baseFirst ? 'TypeError//true//' : 'TypeError/S/false/TypeError/S');
    expect(contract('where y > 0.5', 'where x >= 0.25', 'number', '0.3')).toBe('ok/S/true/0.3/SD');
    expect(contract('where y > 9007199254740993', 'where x >= 9007199254740994', 'number', '9007199254740994'))
      .toBe('ok/S/true/9007199254740994/SD');
    expect(contract('where y > 2 where y < 7', 'where x >= 3 where x <= 6', 'uint8', '5')).toBe('ok/S/true/5/SD');
  });

  test(order + ' detects a source-known partial conflict before the script body', () => {
    const base = 'partial class B { n(y:number):number where y > 0 { return y; } }';
    const child = 'class D extends B { n(x:number):number where x >= 1 { return x; } }';
    expect(observeScript('class B {}' + publish(base, child))).toMatchObject({
      bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-inherited-contract' },
    });
  });

  test(order + ' compares the actual binding when two evaluations share the same source', () => {
    const setup = `class B {}
      function rules(limit:uint8) { return {
        add(P) { partial class P { n(y:uint8):uint8 where y > limit { return y; } } },
        child(P) { return class extends P { n(x:uint8):uint8 where x > limit { return x; } }; }
      }; }
      const left = rules(2);`;
    for (const [right, result] of [['left', 'ok'], ['rules(7)', 'TypeError'], ['rules(2)', 'TypeError']]) {
      expect(evaluated(setup + 'const right = ' + right + '; let why="ok"; try {'
        + publish('left.add(B);', 'right.child(B);') + '} catch (e) { why=e.name; } why;')).toBe(result);
    }
  });

  test(order + ' compares specialization predicates by position', () => {
    for (const [operator, result] of [['>= 3', 'ok'], ['> 4', 'TypeError']]) {
      const setup = `class B {}
        function add(P) { partial class P { n<N:uint8>(y:uint8):uint8 where N > 3 { return y; } } }
        function child(P) { return class extends P { n<M:uint8>(x:uint8):uint8 where M ${operator} { return x; } }; }`;
      expect(evaluated(setup + 'let why="ok"; try {' + publish('add(B);', 'child(B);')
        + '} catch (e) { why=e.name; } why;')).toBe(result);
    }
  });

  test(order + ' resolves imported aliases to the binding they actually share', async () => {
    for (const imported of ['floor', 'other']) {
      const sources = {
        lib: 'export class B {} export const log={s:""};',
        limits: 'export let floor:uint8=2; export let other:uint8=7;',
        plugin: `import {B} from "lib"; import {floor as a} from "limits";
          function add(P) { partial class P { tag() {} n(y:uint8):uint8 where y > a { return y; } } } add(B);`,
        child: `import {B,log} from "lib"; import {${imported} as b} from "limits";
          function derive(P) { return class extends P { n(x:uint8):uint8 where x > b { return x; } static { log.s += "S"; } }; }
          export const D = derive(B);`,
        check: 'import {B,log} from "lib"; if ([Object.hasOwn(B.prototype,"tag"),log.s].join("/") !== "'
          + (imported === 'floor' ? 'true/S' : baseFirst ? 'true/' : 'false/S') + '") throw Error();',
      };
      const [first, second] = baseFirst ? ['plugin', 'child'] : ['child', 'plugin'];
      const results = await observeModuleSequence(sources, [first, second, 'check']);
      expect(results.map(({ status, errorClass, bodyEntries }) => [status, errorClass, bodyEntries])).toEqual([
        ['fulfilled', undefined, ['lib', 'limits', first]],
        imported === 'floor' ? ['fulfilled', undefined, [second]] : ['rejected', 'TypeError', [second]],
        ['fulfilled', undefined, ['check']],
      ]);
    }
  });
}

test('a known conflict precedes computed names and an evaluated symbol conflict rolls back before retry', () => {
  const setup = `let log=""; const s=Symbol("m"); class B {}
    function child(P) { return class extends P { [s](x:uint8):uint8 where x>3 { return x; } }; }
    const D=child(B), d:any=new D(), saved=d[s];
    function key() { log+="K"; return s; }
    function bad(P) { partial class P { tag() {} [key()](y:uint8):uint8 { return y; } } }
    function good(P) { partial class P { tag() {} [key()](y:uint8):uint8 where y>3 { return y; } } }`;
  expect(evaluated(setup + `let why="ok"; try { bad(B); } catch(e) { why=e.name; }
    const before=Object.hasOwn(B.prototype,"tag"); good(B);
    [why,before,log,Object.hasOwn(B.prototype,"tag"),saved===d[s],saved.call(d,4)].join("/");`))
    .toBe('TypeError/false/KK/true/true/4');
  expect(evaluated(`let keys=0; class B {}
    function child(P) { return class extends P { n(x:uint8):uint8 where x>0 { return x; } }; } child(B);
    function key() { keys++; return "other"; }
    function add(P) { partial class P { [key()]() {} n(y:uint8):uint8 { return y; } } }
    let why="ok"; try { add(B); } catch(e) { why=e.name; }
    [why,keys,Object.hasOwn(B.prototype,"other")].join("/");`)).toBe('TypeError/0/false');
});

test('every independently inherited entry alternative must fit the override', () => {
  const setup = `interface L { n(z:uint8):uint8 where z>3; } interface U { n(v:uint8):uint8; }`;
  function check(interfaces: string): string {
    return evaluated(setup + `class Root implements ${interfaces} { n(z:uint8):uint8 { return z; } }
      function child(P) { return class extends P { n(x:uint8):uint8 where x>=3 { return x; } }; }
      let why="ok"; try { child(Root); } catch(e) { why=e.name; } why;`);
  }
  expect(check('L')).toBe('ok');
  expect(check('L,U')).toBe('TypeError');
});

test('a pending ancestor checks a descendant before connecting its branch', () => {
  expect(evaluated(`class B {} let f,d:any,ready=false,why="ok";
    function child(P) { return class extends P { n(x:uint8):uint8 where x>0 { return x; } }; }
    function add(P) { partial class P { n(y:uint8):uint8 { return y; } } }
    function mid(P) { return class extends P { static { const D=child(this); d=new D(); f=d.n; add(P); ready=true; } }; }
    try { mid(B); } catch(e) { why=e.name; }
    [ready,why,Object.hasOwn(B.prototype,"n"),f.call(d,2)].join("/");`)).toBe('true/TypeError/true/2');
});

test('closed class arguments belong to the application that declares the bound', () => {
  expect(evaluated(`class B<N:uint8> { n(y:uint8):uint8 where y>N { return y; } }
    function child(P) { return class extends P { n(x:uint8):uint8 where x>=4 { return x; } }; }
    let a="ok", b="ok"; try { child(B.<2>); } catch(e) { a=e.name; }
    try { child(B.<5>); } catch(e) { b=e.name; } [a,b].join("/");`)).toBe('TypeError/ok');
});

test('a partial in a specialized factory sees the declaring application during preflight', () => {
  expect(evaluated(`class B {} class C {}
    function add<N:uint8>(P) { partial class P { n(y:uint8):uint8 where y>N { return y; } } }
    function child(P) { return class extends P { n(x:uint8):uint8 where x>=4 { return x; } }; }
    const D=child(B), E=child(C); let a="ok", b="ok";
    try { add.<5>(B); } catch(e) { a=e.name; } try { add.<2>(C); } catch(e) { b=e.name; }
    [a,b].join("/");`)).toBe('ok/TypeError');
});

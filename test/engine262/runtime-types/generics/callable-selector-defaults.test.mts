import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const family = 'function route<T:type,U:type=T>(a:T,b:U):string{return "p";}';
const diagonal = 'function route<const E>(a:E,b:E):"s"{return "s";}';
const expanded = 'function route<const E,E>(a:E,b:E):"s"{return "s";}';

test('an inferred, written, named or stored callable chooses the same equal-argument case', () => {
  for (const selector of [diagonal, expanded]) {
    const source = `${family} ${selector}
      const a = route.<boolean>;
      const b = route.<U:boolean,T:boolean>;
      const c = route.<boolean,string>;
      const direct:"s" = route.<boolean,boolean>(true,false);
      const inferred:"s" = route(true,false);
      direct + inferred + route(true,"x") + a(true,false) + c(true,"x") + String(a === b) + String(a === c);`;
    expect(evaluated(source)).toBe('sspsptruefalse');
  }
});

test('the default can provide an uninferred argument and a method retains its receiver', () => {
  expect(evaluated(`class Codec {
    tag="s";
    send<T:type,U:type=T>(x:T):string{return "p";}
    send<const E>(x:E):string{return this.tag;}
  }
  const c=new Codec();const f=c.send.<boolean>;
  c.send(true)+c.send.<boolean,number>(true)+f.call(c,true);`)).toBe('sps');
});

test('order and duplicate coverage use the relation between positions', () => {
  const primary = 'function f<T:type,U:type=T>():string{return "p";}';
  const short = 'function f<const X>():string{return "d";}';
  const column = 'function f<_,string>():string{return "c";}';
  const both = 'function f<string,string>():string{return "i";}';
  for (const cases of [[short, column], [column, short]]) {
    expect(observeScript(primary + cases.join('') + 'f.<string,string>();'))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-parameter-kind' } });
    expect(evaluated(primary + cases.join('') + both + 'f.<boolean>()+f.<boolean,string>()+f.<string>();')).toBe('dci');
  }
  for (const [tail, first, second] of [
    ['string', 'boolean', 'boolean,string'], ['T', '_', 'const Y,Y'], ['[].<T>', 'const X', 'const Y,[].<Y>'],
  ]) {
    const owner = `function f<T:type,U:type=${tail}>():string{return "p";}`;
    for (const [a, b] of [[first, second], [second, first]]) {
      expect(observeScript(owner + `function f<${a}>():string{return "a";}function f<${b}>():string{return "b";}`))
        .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-specialization-contract' } });
    }
  }
});

test('reflection and replacement return contracts use the owner instantiated at the short selector', () => {
  for (const selector of ['boolean', 'boolean,string']) {
    const owner = 'function f<T:type,U:type=string>(x:U):U{return x;}';
    expect(observeScript(owner + `function f<${selector}>(x:string):number{return 1;}`))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-specialization-contract' } });
    const other = `function f<${selector}>(x:number):number{return 1;}`;
    expect(evaluated(owner + other + 'Reflect.getReflection(f).signatures.map(s=>s.role).join(",");')).toBe('owner,additive');
  }
});

test('comparison uses the declared value domain and filters disjoint equal-coverage cases', () => {
  const primary = 'function f<N:uint8,M:uint8=N>():string{return "p";}';
  const left = 'function f<const X>():string where X < 3 {return "l";}';
  const right = 'function f<const Y,Y>():string where Y > 3 {return "h";}';
  for (const pair of [[left, right], [right, left]]) {
    expect(evaluated(primary + pair.join('') + 'f.<2>()+f.<4,4>()+f.<3>()+f.<2,4>();')).toBe('lhpp');
  }
});

test('computed defaults use earlier arguments and a failing selector prefix leaves the default cold', () => {
  const helper = 'function Stored(t:type):type{return t;}';
  const declarations = 'function f<T:type,U:type=Stored(T)>():string{return "p";}function f<const E>():"s"{return "s";}';
  expect(evaluated(helper + declarations + 'const a:"s"=f.<boolean,boolean>(); a+f.<boolean,number>();')).toBe('sp');
  expect(observeScript(helper + declarations + 'const bad:"wrong"=f.<boolean,boolean>();'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
  const throwing = 'function Bad():type{throw new RangeError("default");}function f<T:type,U:type=Bad()>():string{return "p";}function f<boolean>():string{return "s";}';
  expect(evaluated(throwing + 'f.<number,string>();')).toBe('p');
  expect(observeScript(throwing + 'f.<boolean,string>();'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-default-evaluation' } });
});

test('case selection keeps ordinary argument order and function identity within one evaluation', () => {
  const source = `${family} ${diagonal} let trace="";function item(s):boolean{ trace+=s;return true;}
    const selected=route.<boolean>;const same=route.<boolean,boolean>;
    const r=route.<U:boolean,T:boolean>(b:item("b"),a:item("a"));
    trace+r+String(selected===same);`;
  expect(evaluated(source)).toBe('bastrue');
});

test('a re-exported group retains the producing defaults and the selected result on direct and stored calls', async () => {
  for (const computed of [false, true]) {
    const lib = `type Tail=string; function Stored(t:type):type{return t;}
      function route<T:type,U:type=${computed ? 'Stored(T)' : 'Tail'}>():string{return "p";}
      function route<const E>():"s"{return "s";}export {route};`;
    for (const saved of [false, true]) {
      const applied = `choose.<U:${computed ? 'boolean' : 'string'},T:boolean>`;
      for (const wrong of [false, true]) {
        const sources = {
          lib, bridge: 'export {route as select} from "lib";',
          main: `import {select as choose} from "bridge"; type Tail=number;function Stored(t:type):type{return number;}
            ${saved ? 'const f='+applied+';' : ''}const result:${wrong ? '"wrong"' : '"s"'}=${saved ? 'f' : applied}();`,
        };
        expect(await observeModuleGraph(sources)).toMatchObject(wrong
          ? { status: 'rejected', bodyEntries: computed ? ['lib', 'bridge'] : [], diagnostic: { rule: 'rt-assignability' } }
          : { status: 'fulfilled', bodyEntries: ['lib', 'bridge', 'main'] });
      }
    }
  }
});

test('inferred calls filter matching replacements before selecting the result', () => {
  for (const list of ['const E', 'const E,E']) {
    const source = `function f<T:type,U:type=T>(x:T):string {return "p";}
      function f<${list}>(x:E):"s" where Reflect.isAssignable(E,boolean) {return "s";}`;
    expect(evaluated(source + 'const yes:"s"=f(true);yes+f("x");')).toBe('sp');
    expect(observeScript(source + 'const no:"s"=f("x");'))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
  }
});

test('capture relationships and reached computed defaults contribute to declaration contracts', () => {
  const owner = 'function f<T:type,U:type=T>(x:T,y:U):number{return 1;}';
  const bad = 'function f<const E>(x:E,y:E):"s"{return "s";}';
  const additive = 'function f<const E>(x:E,y:Date):string{return "other";}';
  expect(observeScript(owner + bad)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-specialization-contract' } });
  expect(evaluated(owner + additive + 'Reflect.getReflection(f).signatures.map(s=>s.role).join(",");')).toBe('owner,additive');
  expect(observeScript('function Stored():type{return string;}function f<T:type,U:type=Stored()>(x:U):U{return x;}function f<boolean>(x:string):number{return 1;}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-specialization-contract' } });
});

test('a parameter mismatch establishes an additive overload before a computed default is needed', () => {
  const helper = 'function Bad():type{throw new RangeError("cold");}';
  for (const [owner, additive] of [['tag:string,x:U', 'tag:number,x:string'], ['x:U,tag:string', 'x:string,tag:number'], ['tag:string', 'tag:number']]) {
    const source = helper + `function f<T:type,U:type=Bad()>(${owner}):U{throw "unused";}function f<boolean>(${additive}):number{return 1;}`;
    expect(evaluated(source + 'Reflect.getReflection(f).signatures.map(s=>s.role).join(",");')).toBe('owner,additive');
  }
  expect(observeScript(helper + 'function f<T:type,U:type=Bad()>(x:U):U{return x;}function f<boolean>(x:string):number{return 1;}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-default-evaluation' } });
});

test('reassignment preserves a live import and invalidates the old group as evidence', async () => {
  const lib = `function pick<T:type,U:type=string>():string{return "p";}function pick<const E>():"s"{return "s";}
    function replacement<T:type,U:type=string>():string{return "changed";}
    function swap(){const next:any=replacement;pick=next;}export {pick,swap};`;
  const start = 'import {pick,swap} from "lib";swap();';
  expect(await observeModuleGraph({ lib, main: start + 'const x:string=pick.<boolean,string>();if(x!=="changed")throw "stale group";' }))
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'main'] });
  expect(await observeModuleGraph({ lib, main: start + 'const x:"s"=pick.<boolean,string>();' }))
    .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-assignability' } });
});

test('a fixed selector uses its producer binding when the consumer shadows the same name', async () => {
  const lib = 'type Match=string;function pick<T:type,U:type=T>():string{return "p";}function pick<Match>():"s"{return "s";}export {pick};';
  const main = `import {pick} from "lib";type Match=number;
    function check(v:any){if(v!=="sp")throw "wrong selector";}
    check(pick.<string,string>()+pick.<number,number>());`;
  expect(await observeModuleGraph({ lib, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'main'] });
});

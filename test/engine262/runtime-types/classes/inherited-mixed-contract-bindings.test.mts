import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleSequence } from '../module-observer.mts';

const fixture = `let log="", open=true, fail="";
  const dual={
    get x():number{log+="G";if(fail==="get")throw RangeError("get");return open?4:10;},
    [Symbol.iterator]():any{
      log+="i";return {next():any{log+="n";return {done:false,value:5};},
        return():any{log+="c";open=false;if(fail==="close")throw SyntaxError("inner");return {};}};
    }
  };
  const outer={[Symbol.iterator]():any{
    log+="O";return {next():any{log+="N";return {done:false,value:dual};},
      return():any{log+="C";if(fail)throw URIError("outer");return {};}};
  }};
  const box={get p():any{log+="P";return dual;}};`;

function program(origins: readonly string[], selected: string, arg = 'outer', body = 'return 9;',
  setup = '', clause = 'where return>v') {
  const classes = origins.map((pattern, i) => `class C${i}${i ? ' extends C'+(i-1) : ''}{
    m(${pattern}:any):number ${clause}{return 9;}}`).join('\n');
  return fixture+setup+classes+`class D extends C${origins.length-1}{
    m(${selected}:any):number{log+="D";${body}}}
    const d:any=new D();let result;try{result=d.m(${arg});}catch(e){result=e.name;}
    [result,log].join("/");`;
}

const getter = '[{x:v}]', iterator = '[[v]]';

test.each([
  ['getter first', [iterator,getter], 'whole', '9/ONGincCD'],
  ['iterator first', [getter,iterator], 'whole', 'TypeError/ONincGCD'],
  ['selected object', [getter,iterator], '[{x:q}]', '9/ONGincCD'],
  ['selected iterator', [iterator,getter], '[[q]]', 'TypeError/ONincGCD'],
  ['selected elision', [getter], '[,]', '9/ONGCD'],
] as const)('%s follows the selected binding and effective contract order', (_label, origins, selected, expected) => {
  expect(evaluated(program(origins, selected))).toBe(expected);
});

test('a leading property read supplies one iterator including its additional positions', () => {
  for (const selected of ['input','{p:q}','{p:[q]}','{p:[q]=[99]}']) {
    expect(evaluated(program(['{p:[,v]}'],selected,'box'))).toBe('9/PinncD');
  }
});

test('a taken default binds its replacement and the inherited descent still reads the original', () => {
  const source = program(['{p:{q:[v]}}'],'{p:{q:[z]}=alt}','box','return 9;',
    'const alt={get q():any{log+="A";return dual;}};');
  expect(evaluated(source.replace('log+="P";return dual;', 'log+="P";return undefined;'))).toBe('TypeError/PAinc');
});

test.each([
  [getter, '[{x:q}]', 'outer', 'TypeError/ONGCD'],
  ['{p:[v]}', '{p:[q]}', 'box', 'TypeError/PincD'],
  [getter, '[{x:q}={x:99}]', 'outer', '9/ONGCD'],
])('a matching plain local stays live (%s, %s)', (origin, selected, arg, expected) => {
  expect(evaluated(program([origin],selected,arg,'q=12;return 9;'))).toBe(expected);
});

test('interleaved demands share the parent getter without moving a later child read earlier', () => {
  const setup = `const leaf={get x():number{log+="X";return 4;},get y():number{log+="Y";return open?4:10;}};
    Object.defineProperty(dual,"p",{get():any{log+="P";return leaf;}});`;
  const origins = ['[{p:{y:v}}]',iterator,'[{p:{x:v}}]'];
  expect(evaluated(program(origins,'whole','outer','return 9;',setup))).toBe('TypeError/ONPXincYCD');
  expect(evaluated(program(origins,'[{p:{y:b,x:a}}]','outer','return 9;',setup))).toBe('9/ONPYXincCD');
});

test('repeated fixed keys and computed selected reads have distinct occurrences', () => {
  expect(evaluated(program(['[{x:a,x:v}]'],'[{x:q}]'))).toBe('9/ONGGCD');
  expect(evaluated(program([getter],'[{["x"]:q}]'))).toBe('9/ONGGCD');
  expect(evaluated(program(['{p:a,p:[v]}'],'{p:q}','box'))).toBe('9/PPincD');
});

test('two property occurrences of one iterable open and close independently', () => {
  const setup = 'const b={get p():any{log+="P";return dual;},get q():any{log+="Q";return dual;}};';
  expect(evaluated(program(['{p:[v],q:[w]}'],'whole','b','return 9;',setup,'where return>v && return>w')))
    .toBe('9/PincQincD');
});

test.each([
  ['get', [iterator,getter], 'whole', 'RangeError/ONGC'],
  ['close', [getter,iterator], 'whole', 'SyntaxError/ONincC'],
  ['get', [iterator,getter], '[{x:q}]', 'RangeError/ONGC'],
  ['close', [iterator,getter], '[[q]]', 'SyntaxError/ONincC'],
] as const)('a throwing %s preserves the first error during cleanup (%s, %s)', (fail, origins, selected, expected) => {
  expect(evaluated(program(origins,selected,'outer','return 9;',`fail="${fail}";`))).toBe(expected);
});

test('a selected conversion reads the replacement and a missing field reads the original', () => {
  const types = `class Raw{get x():number{log+="A";return 4;}}
    class Target{operator Target(value:Raw){log+="T";return new Target();}
      get x():number{log+="B";return 6;}}const raw=new Raw();`;
  const source = program([getter],'[{x:q}:Target]','outer','return q===6?9:0;')
    .replace('const outer=',types+'const outer=').replace('value:dual','value:raw');
  expect(evaluated(source)).toBe('9/ONTBACD');
});

test('a mixed leaf takes its value copy before cleanup while a reference retains identity', () => {
  for (const [kind,result] of [['value class','9'],['class','TypeError']]) {
    const source = program([getter],'whole','outer','return 9;','','where return>v.n')
      .replace('const dual=',kind+' Point{n:number=4;}const point=new Point();const dual=')
      .replace('get x():number','get x():any').replace('return open?4:10;', 'return point;')
      .replace('log+="C";','log+="C";point.n=20;');
    expect(evaluated(source)).toBe(result+'/ONGCD');
  }
});

test('entry refusal avoids an unopened root and an open selected root finishes its current element', () => {
  for (const [selected, trace] of [['whole',''],['[q]','ONGC']]) {
    const source = fixture+`class B{m([{x:v}]:any,k:number):number where k>0 where return>v{return 9;}}
      class D extends B{m(${selected}:any,k:number):number{log+="D";return 9;}}
      const d:any=new D();let r;try{r=d.m(outer,0);}catch(e){r=e.name;}[r,log].join("/");`;
    expect(evaluated(source)).toBe('TypeError/'+trace);
  }
});

test('entry correspondence distinguishes property spelling, occurrence, and iterator ordinal', () => {
  const source = (pattern: string) => `class B{m([{0:v}]:any):number where v>0{return 9;}}
    class D extends B{m(${pattern}:any):number where q>0{return 9;}}
    const d:any=new D();String(d.m([[4]]));`;
  expect(evaluated(source('[{"0":q}]'))).toBe('9');
  for (const pattern of ['[[q]]','[{0:a,0:q}]','[,{0:q}]']) {
    expect(observeScript(source(pattern))).toMatchObject({bodyEntered:false,diagnostic:{rule:'rt-inherited-contract'}});
  }
});

test('saved methods observe effective ancestor order across opposite publication orders', async () => {
  const sources = {
    lib: 'export class B{} export class M extends B{}',
    child: `import {M} from "lib";function child(P){return class extends P{m(s:any):number{return 9;}};}
      const D=child(M);export const d:any=new D(),f=d.m;`,
    base: 'import {B} from "lib";function add(P){partial class P{m([[v]]:any):number where return>v{return 9;}}}add(B);',
    middle: 'import {M} from "lib";function add(P){partial class P{m([{x:v}]:any):number where return>v{return 9;}}}add(M);',
    use: 'import {d,f} from "child";'+fixture+'if(f.call(d,outer)!==9||f!==d.m||log!=="ONGincC")throw Error(log);',
  };
  for (const order of [['child','base','middle','use'],['middle','base','child','use']]) {
    const steps = await observeModuleSequence(sources,order);
    expect(steps.map((step) => step.status)).toEqual(order.map(() => 'fulfilled'));
  }
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const primary = 'class Packet<T: type, U: type = T> { kind() { return "primary"; } }';
const diagonal = 'class Packet<const E> { kind() { return "diagonal"; } }';
const column = 'class Packet<_, string> { kind() { return "column"; } }';
const intersection = 'class Packet<string, string> { kind() { return "intersection"; } }';
const selected = (args: string) => `new Packet.<${args}>().kind()`;

test('a short selector fixes the trailing default for implicit, explicit and named arguments', () => {
  const family = 'class Packet<T: type, U: type = string> { kind() { return "p"; } }';
  const short = 'class Packet<boolean> { kind() { return "s"; } }';
  const wide = 'class Packet<boolean, _> { kind() { return "w"; } }';
  const applications = ['boolean', 'boolean,string', 'U:string,T:boolean', 'boolean,number', 'string,string'];
  for (const cases of [[short, wide], [wide, short]]) {
    expect(evaluated([family, ...cases, applications.map(selected).join(' + ')].join('\n'))).toBe('ssswp');
  }
});

test('a repeated argument restricts the whole set of matching applications', () => {
  for (const cases of [[diagonal, column], [column, diagonal]]) {
    expect(observeScript([primary, ...cases, selected('string,string')].join('\n')))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-specialization-contract' } });
    const calls = ['boolean', 'boolean,string', 'string,string', 'string,boolean'].map(selected);
    expect(evaluated([primary, ...cases, intersection, calls.join(' + "/" + ')].join('\n')))
      .toBe('diagonal/column/intersection/primary');
  }
});

test('a structural first argument can narrow the equal-argument case', () => {
  for (const [pattern, arg] of [['[const I]', '[boolean]'], ['[].<const I>', '[].<boolean>']]) {
    const family = 'class D<T:type,U:type=T>{} class D<const X,X>{kind(){return "d";}}';
    const narrow = `class D<${pattern}>{kind(){return "s";}}`;
    expect(evaluated(`${family} ${narrow} new D.<${arg},${arg}>().kind() + new D.<string,string>().kind();`)).toBe('sd');
  }
});

test('dependent selectors and their expansions are duplicates before the family is used', () => {
  for (const [fallback, short, full] of [
    ['T', '_', 'const Y,Y'], ['T', 'boolean', 'boolean,boolean'],
    ['[].<T>', 'const X', 'const Y,[].<Y>'], ['Box.<T>', 'boolean', 'boolean,Box.<boolean>'],
    ['[T,string]', 'const X', 'const Y,[Y,string]'],
  ]) {
    const family = `class Box<T:type> {} class D<T:type,U:type=${fallback}> {}`;
    for (const [first, second] of [[short, full], [full, short]]) {
      expect(observeScript(`${family} class D<${first}> {} class D<${second}> {} "unused";`))
        .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-specialization-contract' } });
    }
  }
});

test('qualified defaults and nested structures compete without rerunning type formation for ordering', () => {
  for (const [defaultType, match, mismatch] of [
    ['Box.<T>', 'Box.<boolean>', 'Box.<string>'],
    ['[T,string]', '[boolean,string]', '[string,string]'],
    ['[].<T>', '[].<boolean>', '[].<string>'],
  ]) {
    const program = `
      class Box<T:type> {}
      class D<T:type,U:type=${defaultType}> {}
      class D<const X> { kind() { return "s"; } }
      class D<_,_> { kind() { return "w"; } }
      new D.<boolean,${match}>().kind() + new D.<boolean,${mismatch}>().kind();`;
    expect(evaluated(program)).toBe('sw');
  }
});

test('same-domain value defaults retain equality under disjoint or overlapping filters', () => {
  const family = 'class D<N:uint8,M:uint8=N> { kind() { return "p"; } }';
  const low = 'class D<const X> where X < 3 { kind() { return "l"; } }';
  const high = 'class D<const Y,Y> where Y > 3 { kind() { return "h"; } }';
  const calls = ['2', '4,4', '3', '4,5'].map((a) => `new D.<${a}>().kind()`).join(' + ');
  for (const parts of [[low, high], [high, low]]) {
    expect(evaluated([family, ...parts, calls].join('\n'))).toBe('lhpp');
  }
  expect(observeScript(family + low + high.replace('Y > 3', 'Y < 5')))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-specialization-contract' } });
});

test('a partial uses the primary scope and the checker reports a missing required selector slot', () => {
  expect(evaluated(`type Target = string;
    class D<T:type,U:type=Target>{}
    const a:any = new D.<boolean>();
    { type Target = number; partial class D<boolean>{ read():string { return "s"; } } }
    const b:any = new D.<boolean,number>();
    a.read() + "/" + typeof b.read;`)).toBe('s/undefined');
  expect(observeScript('class D<T:type,U:type>{} partial class D<boolean>{} "unused";'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-specialization-contract' } });
});

test('a preceding mismatch skips a throwing default and a failed class body can be retried', () => {
  const throwing = `function Bad():type { throw new RangeError("default"); }
    class D<T:type,U:type=Bad()>{} class D<boolean>{}`;
  expect(evaluated(throwing + 'D.<string,string>; "ok";')).toBe('ok');
  expect(evaluated(throwing + 'let result=""; try {D.<boolean,string>;} catch(e) {result=String(e);} result;'))
    .toBe('RangeError: default');
  expect(evaluated(`let trace = ""; let n = 0;
    class D<T:type,U:type=T>{}
    class D<boolean>{static {trace+="i"; if (++n === 1) throw "retry";}}
    try {D.<boolean,boolean>;} catch(e) {trace+="!";}
    const a=D.<boolean>; const b=D.<boolean,boolean>; trace + String(a === b);`)).toBe('i!itrue');
});

test('a module alias and a class select shortened cases across an imported rename', async () => {
  const types = `
    export type Result<T:type,U:type=T> = number;
    type Result<boolean> = string;
    export class D<T:type,U:type=T>{}
    class D<boolean> { kind():string {return "selected";} }`;
  for (const incompatible of [false, true]) {
    const sources = {
      types,
      bridge: 'export {D as Packet,Result as Kind} from "types";',
      main: `import {Packet,Kind} from "bridge";
        const result:Kind.<U:boolean,T:boolean> = ${incompatible ? '1' : '"selected"'};
        const value:any = new Packet.<boolean>();
        if (value.kind() !== result) throw "selection";`,
    };
    expect(await observeModuleGraph(sources)).toMatchObject(incompatible
      ? { status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-assignability' } }
      : { status: 'fulfilled', bodyEntries: ['types', 'bridge', 'main'] });
  }
});

test('a reached computed alias default is checked with the producing module and the earlier argument', async () => {
  for (const [argument, initializer, accepted] of [
    ['boolean', '"selected"', true], ['number', '1', true], ['boolean', '1', false],
  ] as const) {
    const sources = {
      types: `function Stored(t:type):type {return t;}
        export type Output<T:type,U:type=Stored(T)> = number;
        type Output<const E> = string;`,
      bridge: 'export {Output as Result} from "types";',
      main: `import {Result} from "bridge"; function Stored():type {return number;}
        const v:Result.<T:boolean,U:${argument}> = ${initializer};`,
    };
    expect(await observeModuleGraph(sources)).toMatchObject(accepted
      ? { status: 'fulfilled', bodyEntries: ['types', 'bridge', 'main'] }
      : { status: 'rejected', bodyEntries: ['types', 'bridge'], diagnostic: { rule: 'rt-assignability' } });
  }
  expect(evaluated(`function Bad():type {throw new RangeError("default");}
    type Output<T:type,U:type=Bad()> = number;
    type Output<boolean> = string;
    const v:Output.<string,string> = 1; String(v);`)).toBe('1');
});

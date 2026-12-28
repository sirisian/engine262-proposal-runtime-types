import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';

// #sec-typed-bindings and #sec-erased-overload-arguments. A successful
// dispatch alone does not tell us which contract the caller received.
const textArm = 'function pick(k:string):string{return "s";}';
const flagArm = 'function pick(k:boolean):boolean{return k;}';
const alias = 'const f=pick;';
const tag = 'function tag<T:type>(v:T):string{return String(T);}';
const input = 'const k:any="v";';
const defs = textArm + flagArm + alias + tag;
const setup = defs + input;
const both = 'boolean | string';
const read = 'const v=f(x);';
const inspect = read + 'String(v)+"/"+tag(v);';
const unsafe = read + 'const s:string=v;';
const early = (code = 'RT_CALL_ARGUMENT') => ({
  bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code, phase: 'static' },
});

for (const [label, copy] of [
  ['one copy', 'const x=k;'],
  ['two copies', 'const y=k;const x=(y);'],
  ['a property', 'const box:{k:any}={k};const x=box.k;'],
  ['a result', 'function get():any{return k;}const x=get();'],
  ['an unannotated literal', 'const x="v";'],
  ['a mutable binding', 'let x=k;'],
  ['a later assignment', 'let x;x=k;'],
  ['a hoisted binding', 'var x=k;'],
  ['a renamed element', 'const {k:x}={k};'],
  ['a nested pattern', 'const {a:{x}}={a:{x:k}};'],
  ['an array pattern', 'const [x]=[k];'],
  ['a mutable pattern', 'let {k:x}={k};'],
  ['a hoisted pattern', 'var {k:x}={k};'],
  ['a copied referent', 'let a:any=k;let ref p=a;const x=p;a=true;'],
]) {
  test(`a completed read through ${label} retains independent checks`, () => {
    const source = setup + copy;
    expect(evaluated(source + inspect)).toBe('s/' + both);
    expect(observeScript(source + 'f(x,2);')).toMatchObject(early());
    expect(observeScript(source + unsafe)).toMatchObject(early('RT_ASSIGNABILITY'));
  });
}

for (const [first, group] of [['String', textArm + flagArm], ['Boolean', flagArm + textArm]]) {
  const source = group + alias + tag + input + 'const x=k;';
  test(`placement and the result context survive a copy with ${first} first`, () => {
    for (const args of ['k:x', '...{k:x}', '(true,x)', 'k:true,k:x']) {
      expect(evaluated(source + inspect.replace('f(x)', `f(${args})`))).toBe('s/' + both);
    }
    expect(evaluated(source + inspect.replace('f(x)', 'f(k:x,k:true)'))).toBe('true/boolean');
    expect(evaluated(source + 'const v:string=f(x);v;')).toBe('s');
    expect(observeScript(source + 'const v:boolean=f(x);')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
    expect(observeScript(source + 'f(other:x);')).toMatchObject(early());
    expect(observeScript(source + 'const n:number=f(x);')).toMatchObject(early());
  });
}

test('an erased callee still needs runtime dispatch and a copied input supplies no storage contract', () => {
  const source = setup + 'const x=k;';
  expect(evaluated(source + 'const q:any=f;const v=q(x);tag(v);')).toBe('string');
  expect(observeScript(source + 'const q:any=f;q(x,1);')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(observeScript(source + 'const y:=x;')).toMatchObject(early('RT_DECLARATION_INFERENCE'));
  expect(observeScript(setup + 'const x:=k;f(x,2);')).toMatchObject(early('RT_DECLARATION_INFERENCE'));
});

test('a getter runs once and a later write can change dispatch', () => {
  const source = setup + 'let log="";const o={get value():any{log+="g";return k;}};let x=o.value;'
    + 'const v=f((log+="a",x));x=true;const q=f(x);log+"/"+String(v)+"/"+String(q)+"/"+tag(q);';
  expect(evaluated(source)).toBe('ga/s/true/' + both);
});

test('a guard, an inferred contract and a shadowing binding each apply at their own source position', () => {
  expect(evaluated(setup + 'let x=k;if(x is string){' + inspect + '}')).toBe('s/string');
  expect(evaluated(setup + 'let x=k;if(x is string){x=true;' + inspect + '}')).toBe('true/' + both);
  expect(evaluated(setup + 'const s:string="v";const x=s;' + inspect)).toBe('s/string');
  expect(evaluated(setup + 'let x=k;{const x:string="v";' + inspect + '}')).toBe('s/string');
  expect(evaluated(setup + 'const x:string="v";function run({x}){const v=f(x);return tag(v);}run({x:true});')).toBe(both);
  expect(observeScript(setup + 'const x:string="v";{let x=k;' + unsafe + '}')).toMatchObject(early('RT_ASSIGNABILITY'));
  expect(observeScript(setup + 'try{throw k;}catch(x){f(x,2);}')).toMatchObject(early());
});

test('a later declaration can complete the input of a captured call', () => {
  const source = setup + 'function read(){return f(x);}const x=k;const result=read();';
  expect(evaluated(source + 'tag(result);')).toBe(both);
  expect(observeScript(source + 'const s:string=result;')).toMatchObject(early('RT_ASSIGNABILITY'));
  expect(observeScript(setup + 'function run(){f(x,2);}const x=k;')).toMatchObject(early());
  expect(evaluated(setup + 'function run(){const v=f(x);return tag(v);}const s:string="v";const x=s;run();')).toBe('string');
  expect(observeScript(setup + 'f(x);const x=k;')).toMatchObject({ bodyEntered: true, errorClass: 'ReferenceError' });
  expect(observeScript(setup + 'f(x,2);')).toMatchObject({ bodyEntered: true, errorClass: 'ReferenceError' });
});

test('a recursive input needs independent evidence to complete', () => {
  const source = setup + 'function outer(){const x=h();function h(){return x;}' + unsafe + '}"ok";';
  expect(evaluated(source)).toBe('ok');
  expect(evaluated(source.replace('h(){', 'h():string{'))).toBe('ok');
  expect(observeScript(source.replace('h(){', 'h():any{'))).toMatchObject(early('RT_ASSIGNABILITY'));
  expect(observeScript(setup + 'const x=f(x);f(x,2);')).toMatchObject({ bodyEntered: true, errorClass: 'ReferenceError' });
});

test('constant evidence survives beside a gradual input', () => {
  const digits = '9007199254740993';
  const numeric = 'function num(k:string,x:uint64):string{return String(x);}function num(k:boolean,x:boolean):boolean{return x;}';
  expect(evaluated(setup + numeric + `const a=${digits};const b=a;const x=k;num(x,b);`)).toBe(digits);
  expect(observeScript(setup + 'const x=2;f(x);')).toMatchObject(early());
  expect(evaluated(setup + 'const x="v";const y=x;const v=y+"s";tag(v);')).toBe('string');
});

test('a copy grants no reference permission and cannot extend the life of a sibling argument', () => {
  const source = input + 'const x=k;let hits=0;function read(ref t:uint8,k:string):string{hits++;return k;}'
    + 'function read(ref t:uint16,k:string):string{hits++;return k;}';
  expect(observeScript(source + 'read(x,x);')).toMatchObject(early());
  expect(observeScript(source + 'let a:uint32=2;read(ref a,x);')).toMatchObject(early());
  expect(evaluated(source + 'let a:[].<uint8>=[2];let out="";'
    + 'try{out=read(ref a[0],(a.reserve(64),x));}catch(e){out=e.name;}out+"/"+hits;')).toBe('TypeError/0');
});

const rejected = (code: string) => ({
  status: 'rejected', bodyEntries: [], diagnostic: { code, phase: 'static' },
});
const ok = { status: 'fulfilled' };
const linked = (entry: string, imports: string, argument: string, body: string, producer: string) => ({
  main: `import "${entry}";import {run} from "consumer";run();`,
  consumer: imports + defs + 'export function run(){' + body.replaceAll('ARG', argument) + '}',
  relay: 'export * as ns from "producer";',
  producer: 'import "consumer";' + producer,
  seed: 'export const k:any="v";',
});
const copied = 'import {k} from "seed";export const x=k;';
for (const entry of ['producer', 'consumer']) {
  for (const [kind, imports, argument, setupCode] of [
    ['named', 'import {x as item} from "producer";', 'item', ''],
    ['copied', 'import {x as source} from "producer";', 'copy', 'const copy=source;'],
    ['namespace', 'import * as ns from "producer";', 'ns.x', ''],
    ['nested namespace', 'import * as api from "relay";', 'api.ns.x', ''],
  ]) {
    test(`${kind} import waits for the producer when entering through ${entry}`, async () => {
      const graph = (body: string) => linked(entry, imports, argument, setupCode + body, copied);
      const use = 'const v=f(ARG);const s:string=v;';
      expect(await observeModuleGraph(graph('f(ARG,2);'))).toMatchObject(rejected('RT_CALL_ARGUMENT'));
      expect(await observeModuleGraph(graph(use))).toMatchObject(rejected('RT_ASSIGNABILITY'));
      expect(await observeModuleGraph({ ...graph(use), seed: 'export const k:string="v";' })).toMatchObject(ok);
      // Read imported values only after the component has initialized.
      const source = graph(`const v=f(ARG);if(tag(v)!=="${both}"||v!=="s")throw Error("result");`);
      const [first, again] = await observeModuleSequence(source, ['main', 'main']);
      expect(first).toMatchObject(ok);
      expect(again).toMatchObject({ ...ok, bodyEntries: [] });
    });
  }

  test(`a renamed cyclic import only supplies any with independent evidence through ${entry}`, async () => {
    const graph = (annotation: string, local = '') => linked(entry,
      'import {x as item} from "producer";export const y=item;', 'item',
      local + 'const copy=ARG;const v=f(copy);const s:string=v;',
      `import {y} from "consumer";export const x${annotation}=y;`);
    const pending = await observeModuleGraph(graph(''));
    expect(pending).toMatchObject({
      status: 'rejected', errorClass: 'ReferenceError', bodyEntries: [entry === 'producer' ? 'consumer' : 'producer'],
    });
    expect(pending.diagnostic).toBeUndefined();
    expect(await observeModuleGraph(graph(':any'))).toMatchObject(rejected('RT_ASSIGNABILITY'));
    expect(await observeModuleGraph(graph('', 'const item:any="s";'))).toMatchObject(rejected('RT_ASSIGNABILITY'));
  });

  for (const [kind, imports, id] of [
    ['named', 'import {x} from "producer";', 'x'],
    ['namespace', 'import * as ns from "producer";', 'ns.x'],
  ]) {
    test(`an unresolved ${kind} cycle cannot supply its own input through ${entry}`, async () => {
      const graph = linked(entry, imports + `export const y=${id};`, id,
        'const copy=ARG;const v=f(copy);const s:string=v;', 'import {y} from "consumer";export const x=y;');
      const result = await observeModuleGraph(graph);
      expect(result).toMatchObject({ status: 'rejected', errorClass: 'ReferenceError' });
      expect(result.bodyEntries.length).toBeGreaterThan(0);
      expect(result.diagnostic).toBeUndefined();
    });
  }
}

test('completed and unresolved locals in the same producer stay distinct', async () => {
  const producer = input + 'export const x=k;export const y=y;';
  const main = 'import {x,y} from "producer";' + defs;
  expect(await observeModuleGraph({ producer, main: main + 'f(x,2);' })).toMatchObject(rejected('RT_CALL_ARGUMENT'));
  expect(await observeModuleGraph({ producer, main: main + 'f(y,2);' })).toMatchObject({ status: 'rejected', errorClass: 'ReferenceError' });
});

test('an exported mutable binding stays live after a local copy and through a renamed re-export', async () => {
  const producer = 'export let x="v";export function change(){x=true;}';
  const relay = 'export {x as item,change} from "producer";';
  const main = 'import {item,change} from "relay";' + defs + 'const copy=item;change();';
  const body = `const a=f(item);const b=f(copy);if(tag(a)!=="${both}"||tag(b)!=="${both}"||a!==true||b!=="s")throw Error("live");`
    + 'if(tag(a)!=="boolean"||tag(b)!=="string")throw Error("narrow");';
  expect(await observeModuleGraph({ main: main + body, relay, producer })).toMatchObject(ok);
  expect(await observeModuleGraph({ main: main + 'f(item,2);', relay, producer })).toMatchObject(rejected('RT_CALL_ARGUMENT'));
});

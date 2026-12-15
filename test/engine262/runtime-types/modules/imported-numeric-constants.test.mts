import { expect, test } from 'vitest';
import { observeModuleGraph, observeModuleSequence } from '../module-observer.mts';

// #sec-literal-propagation. These integers collapse to the same stored Number.
// Inspect the actual value as well as admission and the phase of a refusal.
const exact = '9007199254740993';
const rounded = '9007199254740992';
const producer = `export const x=${exact};`;
const read = 'function read(q:uint64):string{return String(q);}function read(q:boolean):string{return "bool";}';
const check = (expression: string, wanted = exact) => `if(String(${expression})!=="${wanted}")throw Error("value");`;
const ok = { status: 'fulfilled' };
const early = (code = 'RT_CALL_ARGUMENT') => ({ status: 'rejected', bodyEntries: [], diagnostic: { code, phase: 'static' } });
const forms = [
  ['named', 'import {x} from "producer";', 'x'],
  ['namespace', 'import * as ns from "producer";', 'ns.x'],
];

for (const [label, imports, value] of [
  ...forms,
  ['renamed', 'import {x as item} from "producer";', 'item'],
  ['re-exported', 'import {wide} from "relay";', 'wide'],
  ['default re-export', 'import item from "relay";', 'item'],
  ['nested namespace', 'import * as api from "relay";', 'api.values.x'],
  ['namespace alias', 'import * as ns from "producer";const a=ns;', 'a["x"]'],
  ['two copies', 'import {x} from "producer";const a=x;const b=(a);', 'b'],
  ['copied member', 'import * as ns from "producer";const a=ns.x;const b=a;', 'b'],
]) {
  const run = (body: string) => observeModuleGraph({
    producer, relay: 'export {x as wide,x as default} from "producer";export * as values from "producer";',
    main: imports + read + body.replaceAll('ARG', value),
  });
  test(`${label} keeps the digits for each destination and the Number elsewhere`, async () => {
    expect(await run(check('ARG', rounded) + 'const v:uint64=ARG;' + check('v')
      + check('read(ARG)') + check('uint64(ARG)') + check('ARG', rounded))).toMatchObject(ok);
  });
  test(`${label} rejects bad arity and a narrow store before evaluation`, async () => {
    expect(await run('read(ARG,0);')).toMatchObject(early());
    expect(await run('const v:uint8=ARG;')).toMatchObject(early('RT_ASSIGNABILITY'));
  });
}

for (const [label, imports, value] of forms) {
  const run = (body: string, source = producer) => observeModuleGraph({ main: imports + read + body.replaceAll('ARG', value), producer: source });

  test(`${label} works with result context, names, overwrites and literal spread`, async () => {
    expect(await run('const f=read;const r:string=f(ARG);' + check('r') + check('f(q:ARG)') + check('f(q:0,q:ARG)')
      + check('f(...{q:1,q:ARG})') + check('f(q:ARG,q:2)', '2') + check('f(...{q:ARG,q:3})', '3'))).toMatchObject(ok);
  });

  test(`${label} uses the producer scope and respects a nearer shadow`, async () => {
    const shadow = value === 'x' ? 'const x=2;' : 'const ns={x:2};';
    expect(await run('const base=42;function capture(){const a=ARG;return read(a);}'
      + `{${shadow}${check('read(ARG)', '2')}}` + check('capture()') + check('read(ARG)'),
    `const base=${rounded};const one=1;export const x=(base+one);`)).toMatchObject(ok);
  });

  test(`${label} preserves signs, arithmetic, operand adoption and equality`, async () => {
    expect(await run('const v:int64=-ARG;const copy=ARG+2;const a:uint64=2;let b:any=a;'
      + check('v', '-' + exact) + check('read(copy)', '9007199254740995') + check('read(2+ARG)', '9007199254740995')
      + check('a+ARG', '9007199254740995') + check('b+ARG', '9007199254740995')
      + `const w:uint64=${exact};if(w!==ARG)throw Error("comparison");`)).toMatchObject(ok);
  });

  test(`${label} specializes the same expression independently at each use`, async () => {
    expect(await run('const a:uint64=ARG;const b:rational64=ARG;const c:decimal128=ARG;'
      + check('a', '3') + check('b', '7/2') + check('c', '3.5') + check('ARG', '3.5'), 'export const x=7/2;')).toMatchObject(ok);
    for (const [expression, type, result] of [
      ['1.50', 'decimal128', '1.50'], ['0.1', 'rational64', '1/10'], ['16777217.0000000001', 'float32', '16777218'],
      ['1<<40', 'uint64', '1099511627776'], [exact, 'bigint', exact],
    ]) {
      expect(await run(`const v:${type}=ARG;` + check('v', result), `export const x=${expression};`), type).toMatchObject(ok);
    }
  });

  test(`${label} cannot look through erasure, a fixed width, mutable storage, a call or a getter`, async () => {
    for (const declaration of [
      `export const x:any=${exact};`, `export let x=${exact};`,
      `function make(){return ${exact};}export const x=make();`, `const k=${exact};export const ref x=k;`,
    ]) expect(await run(check('read(ARG)', rounded), declaration), declaration).toMatchObject(ok);
    expect(await run('read(ARG);', `export const x:number=${exact};`)).toMatchObject(early());
    expect(await run(check('read(ARG)'), `export const x:uint64=${exact};`)).toMatchObject(ok);
    expect(await run('const a:any=ARG;const ref b=ARG;let count=0;const box={get v(){++count;return ARG;}};'
      + check('read(a)', rounded) + check('read(b)', rounded) + check('read(box.v)', rounded) + 'if(count!==1)throw Error();')).toMatchObject(ok);
  });

  test(`${label} still reads a live export and checks an expired reference`, async () => {
    const use = 'import {change} from "producer";change();';
    expect(await run(use + check('read(ARG)', 'bool'), `export let x=${exact};export function change(){x=true;}`)).toMatchObject(ok);
    const source = 'const a:[].<uint64>=[1];export const ref x=a[0];export function change(){a.reserve(64);}';
    expect(await run('const v:uint64=ARG;' + check('v', '1'), source)).toMatchObject(ok);
    const failed = await run(use + 'const v:uint64=ARG;', source);
    expect(failed).toMatchObject({ status: 'rejected', bodyEntries: ['producer', 'main'], errorClass: 'TypeError' });
    expect(failed.diagnostic).toBeUndefined();
  });

  for (const entry of ['consumer', 'producer']) {
    test(`${label} in a cycle entered through ${entry} waits for an independent source`, async () => {
      const sources = {
        main: `import "${entry}";import {run} from "consumer";run();`,
        producer: 'import "consumer";import {k} from "seed";export const x=k+1;',
        seed: `export const k=${rounded};`,
        consumer: imports + read + `export function run(){const a=${value};const b=a;${check('read(b)')}}`,
      };
      const [first, again] = await observeModuleSequence(sources, ['main', 'main']);
      expect(first).toMatchObject(ok);
      expect(again).toMatchObject({ ...ok, bodyEntries: [] });
      expect(await observeModuleGraph({ ...sources, consumer: sources.consumer.replace('read(b)', 'read(b,1)') })).toMatchObject(early());
      const unresolved = await observeModuleGraph({ ...sources, producer: 'import {y} from "consumer";export const x=y;',
        consumer: sources.consumer + `export const y=${value};` });
      expect(unresolved).toMatchObject({ status: 'rejected', errorClass: 'ReferenceError' });
      expect(unresolved.bodyEntries.length).toBeGreaterThan(0);
    });
  }

  test(`${label} reads in a cycle keep initialization checks even inside a fold or a discarded argument`, async () => {
    for (const [type, expression] of [
      ['uint64', 'ARG'], ['uint64', 'ARG+1'], ['int64', '-ARG'], ['uint64', 'ARG<<1'], ['uint64', 'ARG|1'],
      ['decimal128', 'ARG+0.5'], ['string', 'read(ARG)'], ['uint64', 'uint64(ARG)'], ['string', 'read(q:ARG,q:1)'],
    ]) {
      const sources = { producer: 'import "consumer";export const x=3;',
        consumer: imports + read + `const v:${type}=${expression.replace('ARG', value)};` };
      const before = await observeModuleGraph(sources, 'producer');
      expect(before, expression).toMatchObject({ status: 'rejected', errorClass: 'ReferenceError', bodyEntries: ['consumer'] });
      expect(before.diagnostic).toBeUndefined();
      expect(await observeModuleGraph(sources, 'consumer'), expression).toMatchObject(ok);
    }
  });
}

test('a folded namespace access evaluates each key once in order and a copy never replays it', async () => {
  const main = 'import * as ns from "producer";let log="";function key():"x"{log+="b";return "x";}'
    + 'const v:uint64=ns[(log+="a","x")]+ns[key()];const a=ns[(log+="c","x")];const b:uint64=a;'
    + check('v', '18014398509481986') + check('b') + 'if(log!=="abc")throw Error(log);';
  expect(await observeModuleGraph({ main, producer })).toMatchObject(ok);
});

test('the first uninitialized namespace access stops a fold before the next computed key', async () => {
  const sources = {
    producer: 'import "consumer";export const x=1;',
    consumer: 'import * as ns from "producer";function stop():"x"{throw Error("second");}const v:uint64=ns.x+ns[stop()];',
  };
  expect(await observeModuleGraph(sources, 'producer')).toMatchObject({ errorClass: 'ReferenceError', bodyEntries: ['consumer'] });
  expect(await observeModuleGraph(sources, 'consumer')).toMatchObject({ errorClass: 'Error', bodyEntries: ['producer', 'consumer'] });
});

test('a failed numeric link cannot contaminate an independent graph in the same realm', async () => {
  const sources = {
    producer: 'import "bad";import {k} from "seed";export const x=k+1;',
    seed: `export const k=${rounded};`,
    bad: 'import * as ns from "producer";' + read + 'function fail(){read(ns.x,1);}',
    good: 'import {x} from "other";' + read + check('read(x)', rounded),
    other: `export const x:any=${exact};`,
  };
  const [failed, retry, independent] = await observeModuleSequence(sources, ['bad', 'bad', 'good'], { hostSpecifier: () => 'same' });
  expect(failed).toMatchObject(early());
  expect(retry).toMatchObject(early());
  expect(independent).toMatchObject(ok);
});

test('ordinary JavaScript keeps the stored Number with the extension disabled', async () => {
  expect(await observeModuleGraph({ producer, main: 'import {x} from "producer";' + check('x', rounded) },
    'main', { runtimeTypes: false })).toMatchObject(ok);
});

for (const [label, imports, value] of forms) {
  test(`${label} lets a visible concrete overload use the source before erasure`, async () => {
    const main = imports + 'function pick<T:type>(v:T):string{return "generic "+String(T)+" "+String(v);}'
      + 'function pick(v:uint64):string{return "wide "+String(v);}const erased:any=pick;'
      + check(`pick(${value})`, 'wide ' + exact) + check(`erased(${value})`, 'generic number ' + rounded)
      + check(`erased(uint64(${value}))`, 'wide ' + exact);
    expect(await observeModuleGraph({ main, producer })).toMatchObject(ok);
  });

  test(`${label} follows a copy computed from another module's export`, async () => {
    for (const definition of [
      'import {x as seed} from "seed";export const x=seed;',
      'import * as ns from "seed";const a=ns.x;export const x=a+0;',
    ]) {
      const main = imports + read + check(`read(${value})`);
      expect(await observeModuleGraph({ main, producer: definition, seed: producer })).toMatchObject(ok);
    }
  });

  test(`${label} keeps ordinary Math constants separate from the importer's Math`, async () => {
    const main = imports + '{const Math={get PI(){throw Error("wrong receiver");}};const a:float32=1;'
      + `const v:float32=${value};const box=Composite.<{v:float32}>({v:${value}});`
      + check('v', String(Math.fround(2 * Math.PI))) + check(`a*${value}`, String(Math.fround(2 * Math.PI)))
      + check('box.v', String(Math.fround(2 * Math.PI))) + '}';
    const source = 'const p=Math.PI;export const x=2*p;';
    expect(await observeModuleGraph({ main, producer: source })).toMatchObject(ok);
    expect(await observeModuleGraph({ main: imports + `const d:decimal128=1;d*${value};`, producer: source }))
      .toMatchObject(early('RT_NUMERIC_OPERATOR'));
  });

  test(`${label} leaves imported extents subject to pre-evaluation availability`, async () => {
    const other = imports + `export type V=[${value}+1].<uint8>;`;
    const dep = 'export const x=2;';
    expect(await observeModuleGraph({ producer: dep, other }, 'other')).toMatchObject(ok);
    expect(await observeModuleGraph({ producer: 'import "other";' + dep, other }, 'producer')).toMatchObject({
      status: 'rejected', bodyEntries: [], diagnostic: { code: 'RT_TYPE_EVALUATION', phase: 'pre-evaluation',
        location: { nodeType: value === 'x' ? 'TypeAliasDeclaration' : 'ArrayType' } },
    });
  });
}

test('the key of a captured namespace alias resolves at its declaration', async () => {
  const main = 'import * as ns from "relay";const k="values";const alias=ns[k];' + read
    + 'function run(){const k="other";return read(alias.x);}' + check('run()');
  expect(await observeModuleGraph({
    main, producer, relay: 'export * as values from "producer";export * as other from "other";', other: 'export const x=3;',
  })).toMatchObject(ok);
});

test('a store through alternate references reads each namespace key once for the actual destination', async () => {
  const main = 'import * as ns from "producer";let a:uint64=1;let b:uint128=1;let log="";'
    + 'function x():ref uint64{return ref a;}function y():ref uint128{return ref b;}'
    + 'function f(g:(()=>ref uint64)|(()=>ref uint128)){let ref p=g();p=ns[(log+="a","x")]+ns[(log+="b","x")];}'
    + 'f(x);f(y);' + check('a', '18014398509481986') + check('b', '18014398509481986') + check('log', 'abab');
  expect(await observeModuleGraph({ main, producer })).toMatchObject(ok);
});

test('a key that removes and replaces the referenced element leaves the original destination stale', async () => {
  const main = 'import * as ns from "producer";let a:[].<uint64>=[1];let b:uint128=1;'
    + 'function x():ref uint64{return ref a[0];}function f(g:(()=>ref uint64)|(()=>ref uint128)){'
    + 'let ref p=g();p=ns[(a.pop(),a.push(7),"x")];}let err="";try{f(x);}catch(e){err=e.name;}'
    + check('err', 'TypeError') + check('a[0]', '7') + check('b', '1');
  expect(await observeModuleGraph({ main, producer })).toMatchObject(ok);
});

import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

const family = 'export class Dog{}';
const familyImport = 'import {Dog} from "family";';

for (const base of ['new Dog()', '7', 'globalThis.input']) {
  const f = `export const f:=b=>b?${base}:g(true);`;
  const g = 'export const g:=b=>f(b);';
  const client = 'function dormant(){const s:string=g(true);}';
  for (const order of ['together', 'left', 'right']) {
    test(`explicitly inferred closures with base ${base} through ${order}`, async () => {
      const sources: Record<string, string> = order === 'together'
        ? { family, main: familyImport + f + g + client }
        : { family, left: familyImport + 'import {g} from "right";' + f,
          right: 'import {f} from "left";' + g, main: `import "${order}";import {g} from "right";` + client };
      const result = await observeModuleGraph(sources);
      if (base === 'new Dog()') expect(result).toMatchObject({ diagnostic: { rule: 'rt-return-contract' }, bodyEntries: [] });
      else expect(result.status).toBe('fulfilled');
    });
  }
}

test('storage can infer an untyped callable while its call result has no static type', async () => {
  const source = 'const f:=function(x){return x;};const g:=globalThis.flag?(()=>7):(()=>7);';
  expect((await observeModuleGraph({ main: source + 'if(f("ok",2)!=="ok"||g(1,2)!==7)throw Error();' })).status).toBe('fulfilled');
  for (const expr of ['f(1)', 'g()', '((x=>x),globalThis.value)']) {
    expect(await observeModuleGraph({ main: source + `function dormant(){const bad:=${expr};}` })).toMatchObject({
      bodyEntries: [], diagnostic: { rule: 'rt-declaration-inference' },
    });
  }
});

test('a forwarded result uses its imported constructor when the binding asks for its type', async () => {
  const main = familyImport + 'const f:=b=>b?new Dog():g(true);const g:=b=>f(b);const value:=g(true);';
  expect(await observeModuleGraph({ family, main })).toMatchObject({ status: 'fulfilled', bodyEntries: ['family', 'main'] });
});

test('an imported call with a completed unknown result fails during linking', async () => {
  expect(await observeModuleGraph({ dep: 'export const read:=()=>7;', main: 'import {read} from "dep";const value:=read();' })).toMatchObject({
    loaded: ['main', 'dep'], bodyEntries: [], diagnostic: { rule: 'rt-declaration-inference' },
  });
});

for (const source of ['const v:=globalThis.unknown;', 'function check(read){const v:=read();}',
  'function loose(x){return globalThis.unknown;}const v:=loose(read);']) {
  test(`an independent unknown is diagnosed while parsing ${source}`, async () => {
    expect(await observeModuleGraph({ dep: 'export function read():number{return 3;}', main: 'import {read} from "dep";' + source })).toMatchObject({
      loaded: ['main'], bodyEntries: [], diagnostic: { rule: 'rt-declaration-inference' },
    });
  });
}

test('a re-exported namespace retains the identity of its class in inferred storage', async () => {
  const sources = { first: family, second: family, api: 'export * as a from "first";export * as b from "second";',
    main: 'import * as api from "api";let d:=new api.a.Dog();const replacement:any=new api.b.Dog();d=replacement;' };
  expect(await observeModuleGraph(sources)).toMatchObject({ errorClass: 'TypeError', status: 'rejected', bodyEntries: ['first', 'second', 'api', 'main'] });
});

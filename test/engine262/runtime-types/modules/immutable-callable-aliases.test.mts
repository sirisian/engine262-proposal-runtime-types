import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';
import { Agent, EnsureCompletion, ManagedRealm, setSurroundingAgent, TypeDiagnosticOf } from '#self';

const family = 'export class Dog{}export class Cat{}';
const imported = 'import {Dog,Cat} from "family";';

for (const layout of ['local', 'named import', 'namespace']) {
  for (const [label, body, use, rule] of [
    ['identity', 'x', 'if(f("ok",2)!=="ok")throw Error();', ''],
    ['literal', '7', 'function dormant(){const v:=f(1);}', 'rt-declaration-inference'],
    ['nominal', 'new Dog()', 'function dormant(){const s:string=f(1);}', 'rt-return-contract'],
  ]) {
    test(`an immutable callable copied through ${layout} carries its ${label} result evidence`, async () => {
      const source = `export const raw=x=>${body};export const copy=(raw);`;
      const sources: Record<string, string> = layout === 'local'
        ? { family, main: imported + source + 'const f:=copy;' + use }
        : { family, dep: imported + source, bridge: 'export {copy as fn} from "dep";export * as ns from "dep";',
          main: (layout === 'namespace' ? 'import {ns} from "bridge";const f:=ns.copy;' : 'import {fn} from "bridge";const f:=fn;') + use };
      const outcome = await observeModuleGraph(sources);
      if (rule) expect(outcome).toMatchObject({ errorClass: 'StaticTypeError', bodyEntries: [], diagnostic: { rule } });
      else expect(outcome.status).toBe('fulfilled');
    });
  }
}

for (const source of ['const raw:any=x=>x;', 'let raw=x=>x;', 'var raw=x=>x;', 'const box:any={get f(){throw Error();}};const raw=box.f;']) {
  test(`the source needs immutable callable evidence in ${source}`, async () => {
    expect(await observeModuleGraph({ main: source + 'const f:=raw;' })).toMatchObject({
      errorClass: 'StaticTypeError', bodyEntries: [], diagnostic: { rule: 'rt-declaration-inference' },
    });
  });
}

test('a published result leaves ordinary JavaScript argument passing and identity intact', async () => {
  const main = imported + 'const raw=x=>new Dog();const f:=raw;if(f!==raw||!(raw(1,2) instanceof Dog)||!(f(1,2) instanceof Dog))throw Error();';
  expect((await observeModuleGraph({ family, main })).status).toBe('fulfilled');
});

test.each(['x=>new Dog()', 'function(x){return new Dog();}'])('a checked call consumes the known result of %s', async (fn) => {
  const main = imported + `const raw=${fn};function dormant(){const s:string=raw(1);}`;
  expect(await observeModuleGraph({ family, main })).toMatchObject({
    bodyEntries: [], errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-return-contract' },
  });
});

test('preparing a callable does not initialize its value', async () => {
  expect(await observeModuleGraph({ main: 'const f:=raw;const raw=x=>x;' })).toMatchObject({ bodyEntries: ['main'], errorClass: 'ReferenceError' });
});

test('an erased write to a callable alias rejects and preserves the previous function', async () => {
  expect((await observeModuleGraph({ main: 'const raw=x=>x;let f:=raw;const bad:any=7;let caught=false;try{f=bad;}catch(e){caught=e instanceof TypeError;}if(!caught||f!==raw||f("ok",2)!=="ok")throw Error();' })).status).toBe('fulfilled');
});

for (const order of ['left', 'right', 'same module']) {
  test(`immutable aliases retain recursive result dependencies in ${order}`, async () => {
    const left = 'export const raw=b=>b?new Dog():g(true);export const f:=raw;';
    const right = 'export const g:=b=>f(b);';
    const use = 'function dormant(){const s:string=g(true);}';
    const sources: Record<string, string> = order === 'same module' ? { family, main: imported + left + right + use }
      : { family, left: imported + 'import {g} from "right";' + left, right: 'import {f} from "left";' + right,
        main: `import "${order}";import {g} from "right";` + use };
    expect(await observeModuleGraph(sources)).toMatchObject({ bodyEntries: [], diagnostic: { rule: 'rt-return-contract' } });
  });
}

for (const second of ['x', '7', 'new Cat()']) {
  for (const viaCopy of [false, true]) {
    test(`a choice with ${second} preserves every possible result, via immutable copy ${viaCopy}`, async () => {
      const choice = 'globalThis.flag?a:b;';
      const main = imported + `const a=x=>new Dog();const b=x=>${second};`
        + (viaCopy ? 'const raw=' + choice + 'const f:=raw;' : 'const f:=' + choice);
      const read = await observeModuleGraph({ family, main: main + 'function dormant(){const r:=f(1);}' });
      const wrong = await observeModuleGraph({ family, main: main + 'function dormant(){const s:string=f(1);}' });
      if (second === 'new Cat()') {
        expect(read.status).toBe('fulfilled');
        expect(wrong).toMatchObject({ bodyEntries: [], diagnostic: { rule: 'rt-return-contract' } });
      } else {
        expect(read).toMatchObject({ bodyEntries: [], diagnostic: { rule: 'rt-declaration-inference' } });
        expect(wrong.status).toBe('fulfilled');
      }
    });
  }
}

test('a subsequent Script can use evidence only after the source binding initialized', () => {
  for (const initialized of [false, true]) {
    setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
    const realm = new ManagedRealm();
    const raw = 'const raw=x=>x;';
    const first = EnsureCompletion(realm.evaluateScriptSkipDebugger(initialized ? raw + 'throw Error();' : 'throw Error();' + raw));
    expect(first.Type).toBe('throw');
    const result = EnsureCompletion(realm.evaluateScriptSkipDebugger('const f:=raw;if(f(1,2)!==1)throw Error();'));
    if (initialized) expect(result.Type).toBe('normal');
    else expect(TypeDiagnosticOf(result.Value as never)).toMatchObject({ rule: 'rt-declaration-inference' });
  }
});

test('a selection retains JavaScript arity and routes named arguments by the actual formal list', async () => {
  const main = 'const a=(x,y)=>x;const b=(y,x)=>x;const f:=globalThis.flag?a:b;'
    + 'if(f(0,1,2)!==1||f(x:1,y:0)!==1)throw Error();';
  expect((await observeModuleGraph({ main })).status).toBe('fulfilled');
});

test('a short-circuit condition can stay gradual while its selected value supplies a callable', async () => {
  const main = 'const a=x=>x;const b=x=>x;const f:=a||b;const copy=true&&a;const g:=copy;'
    + 'if(f!==a||g!==a||f(1,2)!==1)throw Error();';
  expect((await observeModuleGraph({ main })).status).toBe('fulfilled');
});

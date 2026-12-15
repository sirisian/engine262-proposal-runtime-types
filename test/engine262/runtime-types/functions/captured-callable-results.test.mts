import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-callable-value-publication. Reading the wrapper as a value must see
// the same completed result as a call, even when no call precedes the read.
const pick = 'function pick(k:string):string{return k;}';
const inferred = 'function pick(k:string){return k;}';
const alias = 'const read=pick;';
const forward = 'function forward(k:string){return read(k);}';
const wrong = 'const cb:(k:string)=>boolean=forward;';
const use = 'function take(fn:(k:string)=>boolean){}take(forward);';
const invoke = 'return String(cb("v"));';
const replace = 'pick=function(k){return true;};';
const scope = (body: string) => `function scope(){${body}}scope();`;
const mismatch = { bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' } };

for (const [name, copy] of [
  ['simple', alias],
  ['parenthesized', 'const read=((pick));'],
  ['second copy', 'const one=pick;const read=one;'],
  ['terminal comma operand', 'const read=(0,pick);'],
  ['inferred storage', 'const read:=pick;'],
]) {
  for (const [kind, wrapper] of [
    ['declaration', forward],
    ['arrow', 'const forward=(k:string)=>read(k);'],
    ['expression', 'const forward=function(k:string){return read(k);};'],
    ['two wrappers', 'function run(k:string){return read(k);}function forward(k:string){return run(k);}'],
  ]) {
    test(`${name} and ${kind} reject a mismatched callback before entry`, () => {
      expect(observeScript(scope(pick + copy + wrapper + wrong + invoke))).toMatchObject(mismatch);
    });
  }
}

for (const [name, declaration, copy] of [
  ['declared', pick, alias],
  ['inferred', inferred, alias],
  ['specialized', 'function pick<T:type>(k:T):T{return k;}', 'const read=pick.<string>;'],
  ['overloaded', pick + 'function pick(k:boolean):boolean{return k;}', alias],
]) {
  for (const [position, body] of [
    ['before any call', declaration + copy + forward + wrong],
    ['after a call', declaration + copy + forward + 'forward("v");' + wrong],
    ['before the initializer', forward + wrong + copy + declaration],
    ['argument before the initializer', use + forward + copy + declaration],
    ['argument after the initializer', declaration + copy + forward + use],
  ]) {
    test(`${name} result checked ${position}`, () => {
      expect(observeScript(scope(body))).toMatchObject(mismatch);
    });
  }
}

test('a valid callback can precede initialization but executing it still reads the binding', () => {
  const prelude = pick + forward + 'const cb:(k:string)=>string=forward;';
  expect(evaluated(scope(prelude + alias + invoke))).toBe('v');
  expect(observeScript(scope(prelude + invoke + alias))).toMatchObject({ bodyEntered: true, errorClass: 'ReferenceError' });
});

test('the alias initializer executes once and only when reached', () => {
  expect(evaluated(scope('let count=0;' + pick + 'const read=(++count,pick);' + forward
    + 'const cb:(k:string)=>string=forward;return cb("a")+cb("b")+String(count);'))).toBe('ab1');
});

test('the callback argument may be the first read of a wrapper over a parameter', () => {
  expect(observeScript('function scope(pick:(k:string)=>string){' + alias + forward + use + '}')).toMatchObject(mismatch);
});

test('a local shadow owns its result and unrelated writes do not erase the original', () => {
  const shadow = 'function forward(k:string){function read(k:string):boolean{return true;}return read(k);}';
  expect(evaluated(scope(pick + alias + shadow + wrong + invoke))).toBe('true');
  expect(observeScript(scope(inferred + 'function other(){let pick;pick=0;}' + alias + forward + wrong))).toMatchObject(mismatch);
});

test('generic activations keep separate capture contracts', () => {
  const make = 'function make<T:type>(v:T){function pick(k:T):T{return k;}const read=pick;function forward(k:T){return read(k);}return forward;}';
  expect(evaluated(make + 'const a=make.<string>("a"), b=make.<boolean>(true);a("v")+String(b(false));')).toBe('vfalse');
  expect(observeScript(make + 'const cb:(k:string)=>boolean=make.<string>("a");')).toMatchObject(mismatch);
});

for (const wrapper of [forward, 'const forward=(k:string)=>read(k);']) {
  test(`recursive group reaches its string result through ${wrapper}`, () => {
    const body = 'function pick(k:string){return k?forward(""):"done";}' + alias + wrapper;
    expect(evaluated(scope(body + 'return forward("v");'))).toBe('done');
    expect(observeScript(scope(body + wrong))).toMatchObject(mismatch);
  });
}

test('returning the callable itself is a value edge', () => {
  expect(evaluated('function make(){function pick(k:string){return read;}const read=pick;return read;}String(typeof make()("v"));')).toBe('function');
});

for (const order of ['shaped', 'fallback']) {
  test(`Composite overloads with ${order} first keep both successful results`, () => {
    const shaped = 'function pick(k:Composite.<{x:number}>):string{return "s";}';
    const broad = 'function pick(k:Composite):boolean{return false;}';
    const body = (order === 'shaped' ? shaped + broad : broad + shaped) + alias + 'function forward(k:Composite){return read(k);}';
    expect(observeScript(scope(body + 'const cb:(k:Composite)=>boolean=forward;'))).toMatchObject(mismatch);
    expect(evaluated(scope(body + 'const cb:(k:Composite)=>boolean|string=forward;return String(cb(Composite({x:3})))+String(cb(Composite({x:"s"})));'))).toBe('sfalse');
  });
}

for (const [name, source] of [
  ['an erased alias', pick + 'const read:any=pick;'],
  ['an unanchored helper', 'function pick(k){return "v";}' + alias],
  ['an any join', 'function pick(k:string){const x:any=k;return x;}' + alias],
  ['an explicit any passed through a call', 'function pick(k:string):any{return k;}' + alias],
  ['direct eval', pick + 'eval("");' + alias],
]) {
  test(`${name} supplies no result to publish on the wrapper`, () => {
    expect(evaluated(scope(source + forward + wrong + invoke))).toBe('v');
  });
}

test('an explicit any result on the compared function is still a written contract', () => {
  expect(observeScript(scope('function forward(k:string):any{return k;}' + wrong))).toMatchObject(mismatch);
});

for (const [name, change] of [
  ['direct', replace],
  ['captured', 'function change(){' + replace + '}change();'],
  ['through eval', 'eval("pick=function(k){return true;};");'],
]) {
  test(`${name} replacement cannot inherit a previous inferred result`, () => {
    expect(evaluated(scope(inferred + change + alias + forward + wrong + invoke))).toBe('true');
    expect(evaluated(scope(inferred + change + alias + forward + 'forward("v");' + wrong + invoke))).toBe('true');
  });
}

test('a possible write before the copy preserves both execution paths', () => {
  const body = inferred + 'if(flag){' + replace + '}' + alias + forward + 'return String(forward("v"));';
  expect(evaluated('function scope(flag:boolean){' + body + '}scope(true)+scope(false);')).toBe('truev');
});

test('an earlier iteration can replace the next copy', () => {
  expect(evaluated(scope(inferred + 'let result="";for(let i=0;i<2;i++){' + alias + forward
    + 'result+=String(forward("v"));' + replace + '}return result;'))).toBe('vtrue');
});

test('a later assignment leaves the earlier copy intact', () => {
  expect(observeScript(scope(inferred + alias + replace + forward + wrong))).toMatchObject(mismatch);
  expect(evaluated(scope(inferred + alias + replace + forward + 'return forward("v");'))).toBe('v');
});

test('a write through the global object can replace the declaration before capture', () => {
  expect(evaluated(inferred + 'globalThis.' + replace + scope(alias + forward + wrong + invoke))).toBe('true');
});

test('a ref argument still requires a live location at invocation', () => {
  const body = 'let a:[].<uint8>=[1];const ref slot=a[0];function pick(ref k:uint8):uint8{return k;}'
    + alias + 'function forward(){return read(ref slot);}';
  expect(observeScript(scope(body + 'const cb:()=>boolean=forward;'))).toMatchObject(mismatch);
  const checked = body + 'const cb:()=>uint8=forward;';
  expect(evaluated(scope(checked + 'return String(cb());'))).toBe('1');
  expect(observeScript(scope(checked + 'a.reserve(64);return String(cb());'))).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('a linked declaration supplies the same result to the local copy', async () => {
  const dep = 'export ' + pick;
  const main = 'import {pick} from "dep";';
  expect(await observeModuleGraph({ dep, main: main + scope(alias + forward + wrong) }))
    .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { code: 'RT_ASSIGNABILITY' } });
  expect(await observeModuleGraph({ dep, main: main + scope(alias + forward + 'const cb:(k:string)=>string=forward;' + invoke) }))
    .toMatchObject({ status: 'fulfilled' });
});

for (const [kind, declaration, copy, parameter] of [
  ['callback parameter', '', alias, 'pick:(k:string)=>string'],
  ['inferred specialization', 'function pick<T:type>(k:T){return k;}', 'const read=pick.<string>;', ''],
  ['conditional choice', pick, 'const read=true?pick:pick;', ''],
]) {
  for (const [mode, argument] of [['positional', 'forward'], ['named', 'fn:forward']]) {
    test(`${mode} callback before a ${kind} initializer uses the completed result`, () => {
      const call = `function take(fn:(k:string)=>boolean){}take(${argument});`;
      expect(observeScript(`function scope(${parameter}){${declaration + forward + call + copy}}`)).toMatchObject(mismatch);
      expect(observeScript(`function scope(${parameter}){${declaration + forward + call.replace('boolean', 'string') + copy}}`))
        .toMatchObject({ bodyEntered: true, completion: { Type: 'normal' } });
    });
  }
}

for (const [name, change] of [
  ['a local reference', 'let ref f=pick;f=function(k){return true;};'],
  ['a reference argument', 'function update(ref f:(k:string)=>any){f=function(k){return true;};}update(ref pick);'],
  ['a rebound reference', 'function other(k:string){return k;}let ref f=other;ref f=pick;f=function(k){return true;};'],
]) {
  test(`replacement through ${name} keeps the binding's written contract`, () => {
    expect(evaluated(scope(inferred + change + alias + forward + 'return String(forward("v"));'))).toBe('true');
  });
}

test('a copy made before exposing the source location remains independent', () => {
  const body = inferred + alias + 'let ref f=pick;f=function(k){return true;};' + forward;
  expect(evaluated(scope(body + 'return String(forward("v"));'))).toBe('v');
  expect(observeScript(scope(body + wrong))).toMatchObject(mismatch);
});

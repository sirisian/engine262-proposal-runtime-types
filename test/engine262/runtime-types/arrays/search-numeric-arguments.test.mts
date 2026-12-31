import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';
import { Agent, ManagedRealm, EnsureCompletion, setSurroundingAgent, type Value as EngineValue } from '#self';

// #sec-intrinsic-array-contracts. These integers are indistinguishable as Numbers.
const exact = '9007199254740993';
const rounded = '9007199254740992';
const local = `const x=${exact};`;
const owned = local + 'const a:[].<uint64>=[x];';
const hidden = owned + 'const b:any=a;';
const replacement = 'function(v){return typeof v+"/"+String(v);}';

for (const name of ['includes', 'indexOf', 'lastIndexOf']) {
  const hit = name === 'includes' ? 'true' : '0';
  // #sec-searches: a search that finds nothing gives *undefined* to checked code.
  const miss = name === 'includes' ? 'false' : 'undefined';
  const plainMiss = name === 'includes' ? 'false' : '-1';
  const search = (arg: string, target = `a.${name}`) => `String(${target}(${arg}));`;

  for (const input of [exact, 'x', '(0,x)', '2**53+1', 'true?x:1', '...[x]', '...[],...(true?[x]:[1])', 'uint64(x)']) {
    test(`${name} takes the selected input ${input} through any`, () => {
      expect(evaluated(hidden + search(input, `b.${name}`))).toBe(hit);
    });
  }
  for (const target of [`a.${name}`, `a["${name}"]`, `(a["${name}"])`, `a?.${name}`, `a.${name}?.`, `a?.["${name}"]?.`]) {
    test(`${target} takes the original comparison type`, () => {
      expect(evaluated(owned + search('x', target))).toBe(hit);
    });
  }

  test(`${name} follows the selected function across renaming, lookup and argument effects`, () => {
    expect(evaluated(owned + `a.m=a.${name};` + search('x', 'a.m'))).toBe(hit);
    expect(evaluated(owned + `let n=0;function key():string{n++;return "${name}";}String(a[key()](x))+"/"+n;`)).toBe(`${hit}/1`);
    expect(evaluated(owned + `const f=a.${name};let n=0;Object.defineProperty(a,"${name}",{configurable:true,get(){n++;return f;}});`
      + `String(a.${name}((delete a.${name},x)))+"/"+n;`)).toBe(`${hit}/1`);
    expect(evaluated(owned + `let n=0;Object.defineProperty(a,"${name}",{get(){n++;throw 1;}});try{a.${name}((n+=10,x));}catch{}String(n);`)).toBe('1');
    expect(evaluated(owned + `let n=0;const b:any=null;b?.${name}((n++,x));String(n);`)).toBe('0');
  });

  test(`${name} leaves replacements their own arguments and declared contracts`, () => {
    for (const input of ['x', exact, '...[x]']) {
      expect(evaluated(owned + `a.${name}=${replacement};a.${name}(${input});`)).toBe(`number/${rounded}`);
    }
    expect(evaluated(owned + `Array.prototype.${name}=${replacement};a.${name}(1e-900);`)).toBe('number/0');
    expect(evaluatedSequence([`Array.prototype.${name}=${replacement};"ready";`, owned + `a.${name}(x);`])).toBe(`number/${rounded}`);
    expect(evaluated(owned + `a.${name}=function(v:number){return String(v);};a.${name}(x);`)).toBe(rounded);
    expectThrownKind(owned + `a.${name}=function(v:uint8){return v;};a.${name}(300);`, 'RangeError');
    expect(evaluated(owned + `a.${name}=${replacement};a["${name}"]("s");`)).toBe('string/s');
  });

  for (const [kind, init, value] of [
    ['any', 'const v:any=x;', 'v'], ['let', 'let v=x;', 'v'],
    ['stored spread', 'const v=[x];', '...v'], ['getter', 'const v={get x(){return x;}};', 'v.x'],
    ['ordinary call', 'function f(){return x;}', 'f()'],
  ]) {
    test(`${name} preserves the value from ${kind}`, () => {
      expect(evaluated(owned + init + search(value))).toBe(miss);
    });
  }

  test(`${name} checks a declared number statically and keeps its rounded value through any`, () => {
    const input = 'const v:number=x;';
    expectStaticTypeError(owned + input + search('v'));
    expect(evaluated(hidden + input + search('v', `b.${name}`))).toBe(miss);
  });

  test(`${name} respects forwarding and ordinary receivers`, () => {
    expect(evaluated(owned + `String(a.${name}.call(a,x))+"/"+String(a.${name}.bind(a)(x))+"/"+String(Reflect.apply(a.${name},a,[x]));`))
      .toBe(`${miss}/${miss}/${miss}`);
    expect(evaluated(local + `const a={length:1,0:uint64(x),m:Array.prototype.${name}};` + search('x', 'a.m'))).toBe(plainMiss);
    expect(evaluated(local + 'const a:any=[uint64(x)];' + search('x'))).toBe(miss);
  });

  for (const [kind, start] of [
    ['tuple', local + 'const w:[uint64,string]=[x,""];'],
    ['rest', local + 'const w:[...[].<uint64>,string]=[x,""];'],
    ['span', owned + 'const w:Span.<uint64>=a;'],
    ['readonly', owned + 'const w:ReadonlySpan.<uint64>=a;'],
    ['widened', owned + 'const w:ReadonlySpan.<uint64|string>=a;'],
    ['view', local + 'const w=Span.<uint64>(new ArrayBuffer(8));w[0]=x;'],
  ]) {
    test(`${name} uses the comparison type exposed by a ${kind}`, () => {
      expect(evaluated(start + `const b:any=w;` + search('x', `b.${name}`))).toBe(hit);
      expect(evaluated(start + search('x', `w["${name}"]`))).toBe(hit);
      expect(evaluated(start + `Object.getPrototypeOf(w).${name}=${replacement};w.${name}(1e-900);`)).toBe('number/0');
    });
  }

  test(`${name} takes one union context, including a Number arm`, () => {
    expect(evaluated(local + 'const a:[uint64,number]=[x,1];' + search('x'))).toBe(miss);
    expect(evaluated(owned + 'const w:ReadonlySpan.<uint64|number>=a;' + search('x', `w.${name}`))).toBe(miss);
    expect(evaluated(local + 'const a:[uint8,...[].<uint64>,string]=[2,x,""];const b:any=a;' + search('x', `b.${name}`)))
      .toBe(name === 'includes' ? hit : '1');
  });

  test(`${name} keeps the checked literal context only for the original`, () => {
    const start = local + 'const v:uint64=x;';
    expect(evaluated(start + search('...[x]', `[v]["${name}"]`))).toBe(hit);
    expect(evaluated(start + search('x', `[v]?.${name}?.`))).toBe(hit);
    expect(evaluated(start + 'const a=[v];' + search('x'))).toBe(hit);
    expect(evaluated(start + `Array.prototype.${name}=${replacement};[v].${name}(x);`)).toBe(`number/${rounded}`);
    expect(evaluated('let checked:number=0;' + search('1', `[1n].${name}`))).toBe(hit);
    expect(evaluated(search('1', `[1n].${name}`))).toBe(plainMiss);
  });

  test(`${name} takes its argument checks from the type of the receiver`, () => {
    expectStaticTypeError(`if(false){${owned}a.${name}(1e-900);}`);
    expectStaticTypeError(`if(false){${owned}a["${name}"]("bad");}`);
    expectStaticTypeError(`if(false){const a:[uint64,string]=[1,""];a["${name}"](true);}`);
    expectStaticTypeError(`if(false){${owned}const w:ReadonlySpan.<uint64>=a;w["${name}"]("bad");}`);
    expectStaticTypeError(`function f(a:[].<uint64>){if(false)a.${name}("bad");}`);
    expectStaticTypeError(`function f(a:[].<uint64>){return a.${name}(1e-900);}`);
    expect(ok(`function f(a:any){if(false)a.${name}("bad");}`)).toBe(true);
    expectThrownKind(`function f(a:any){return a.${name}(1e-900);}const b:[].<uint64>=[1];f(b);`, 'RangeError');
  });

  test(`${name} takes the needle after all arguments and before length and fromIndex coercion`, () => {
    const early = 'let n=0;function fail(){n++;throw "argument";}';
    expect(evaluated(hidden + early + `try{b.${name}(1e-900,fail());}catch(e){n+"/"+e;}`)).toBe('1/argument');
    expect(evaluated(hidden + `let n=0;try{b.${name}(1e-900,(n++,{valueOf(){n++;return 0;}}));}catch(e){n+"/"+e.name;}`)).toBe('1/RangeError');
    expect(evaluated(hidden + `let n=0;String(b.${name}(x,{valueOf(){n++;return 0;}}))+"/"+n;`)).toBe(`${hit}/1`);
    const empty = 'const a:[].<uint64>=[];const b:any=a;';
    expect(evaluated(empty + `let n=0;try{b.${name}("bad",{valueOf(){n++;return 0;}});}catch(e){n+"/"+e.name;}`)).toBe('0/TypeError');
    expectThrownKind(empty + `b.${name}(1e-900);`, 'RangeError');
    expectThrownKind(empty + `b.${name}();`, 'TypeError');
    expect(evaluated(empty + `let n=0;b.${name}(0,{valueOf(){n++;return 0;}});String(n);`)).toBe('0');
  });

  test(`${name} observes backing acquired by an argument and snapshots before index coercion`, () => {
    const start = local + 'const a:any=[uint64(x)];function attach(){const t:[].<uint64>=a;}';
    expect(evaluated(start + search('x,(attach(),0)'))).toBe(hit);
    expect(evaluated(start + search('x,{valueOf(){attach();return 0;}}'))).toBe(miss);
    expect(evaluated(hidden + search('x,1e-900,1e-900', `b.${name}`))).toBe(hit);
  });

  test(`${name} keeps the actual iterator contribution and outer argument across reentry`, () => {
    expect(evaluated(owned + 'const iter=Array.prototype.values;Array.prototype[Symbol.iterator]=function(){const cur=iter.call(this);cur.next();return cur;};'
      + search('...[2,x]'))).toBe(hit);
    const yielding = hidden + 'Array.prototype[Symbol.iterator]=function*(){yield this[0];};';
    expect(evaluated(yielding + search('...[x]', `b.${name}`))).toBe(miss);
    // The signature gives the literal its type where it is written, and the iterator yields that value.
    expect(evaluated(yielding + search('...[x]'))).toBe(hit);
    for (const [edit, result] of [['Object.freeze(this)', hit], ['this[0]=this[0]', miss]]) {
      expect(evaluated(hidden + `const iter=Array.prototype.values;Array.prototype[Symbol.iterator]=function(){${edit};return iter.call(this);};`
        + search('...[x]', `b.${name}`))).toBe(result);
    }
    expect(evaluated(owned + `let n=0;function f(c){return a.${name}(c?x:1,c?(n++,f(false),0):0);}String(f(true))+"/"+n;`)).toBe(`${hit}/1`);
  });

  test(`${name} never revives a stale reference or window`, () => {
    expect(evaluated(owned + `let ref r=a[0];a.${name}(x);String(r);`)).toBe(exact);
    expectThrownKind(owned + `let ref r=a[0];a.${name}(x,(a.reserve(24),r));`, 'TypeError');
    const moved = owned + 'const w:Span.<uint64>=a;a.reserve(24);';
    expectThrownKind(moved + `w.${name}(x);`, 'TypeError');
    expectThrownKind(moved + `const v:any=w;v.${name}(1e-900);`, 'RangeError');
    expectThrownKind(`const a:[].<uint64>=[1];a.${name}(x);${local}`, 'ReferenceError');
  });

  test(`${name} keeps a computed namespace read and named import`, async () => {
    expect(await observeModuleGraph({
      source: `export const id=${exact};`,
      main: `import * as ns from "source";import {id as x} from "source";const a:[].<uint64>=[x];const b:any=a;let n=0;`
        + `if(String(b.${name}(ns[(n++,"id")]))!=="${hit}"||String(b.${name}(x))!=="${hit}"||n!==1)throw Error("digits");`,
    })).toMatchObject({ status: 'fulfilled' });
  });

  test(`native TypedArray ${name} retains its validation and value semantics`, () => {
    expect(evaluated('const a=new BigInt64Array([1n]);' + search('1'))).toBe(plainMiss);
    expect(evaluated('const a=new Uint8Array([0]);' + search('1e-900'))).toBe(hit);
    expectThrownKind(`const a=new Uint8Array([0]);a.buffer.transfer();a.${name}(1e-900);`, 'TypeError');
  });
}

for (const [type, input] of [
  ['uint64', '7/2*2'], ['uint64', '1<<40'], ['uint8', '300-255'], ['float32', '16777217.0000000001'],
  ['decimal128', '0.1+0.2'], ['rational64', '1/3'], ['bigint', exact], ['uint64|uint8', '1<<40'], ['float128', '1<<40'],
]) {
  test(`a search for ${input} agrees with its indexed ${type} store`, () => {
    expect(evaluated(`const a:[].<${type}>=[0];a[0]=${input};const b:any=a;`
      + `String(b.includes(${input}))+"/"+String(b.indexOf(${input}))+"/"+String(b.lastIndexOf(${input}));`)).toBe('true/0/0');
  });
}

test('index methods distinguish a missing start, undefined, negative starts and duplicate matches', () => {
  expect(evaluated(local + 'const a:[].<uint64>=[x,1,x];const b:any=a;'
    + 'b.indexOf(x,-2)+"/"+b.lastIndexOf(x)+"/"+b.lastIndexOf(x,undefined)+"/"+b.lastIndexOf(x,-2);')).toBe('2/2/0/0');
});

test('includes reads holes and finds NaN while index methods skip holes and use strict equality', () => {
  expect(evaluated('const a:any=[,NaN];String(a.includes())+"/"+a.indexOf()+"/"+a.lastIndexOf()+"/"'
    + '+a.includes(NaN)+"/"+a.indexOf(NaN)+"/"+a.lastIndexOf(NaN);')).toBe('true/undefined/undefined/true/undefined/undefined');
});

test('a foreign original and foreign window retain the selected input', async () => {
  const { CreateDataPropertyOrThrow, Value, X } = await import('#self');
  const agent = new Agent({ features: ['runtime-types'] });
  setSurroundingAgent(agent);
  const foreign = new ManagedRealm();
  const realm = new ManagedRealm();
  for (const [name, source] of [['other', 'Array.prototype.includes;'], ['w', owned + 'const s:Span.<uint64>=a;s;']]) {
    const entry = EnsureCompletion(foreign.evaluateScriptSkipDebugger(source));
    expect(entry.Type).toBe('normal');
    X(CreateDataPropertyOrThrow(realm.GlobalObject, Value(name), entry.Value as EngineValue));
  }
  const result = EnsureCompletion(realm.evaluateScriptSkipDebugger(owned + 'a.m=other;String(a.m(x))+"/"+w.indexOf(x)+"/"+w.lastIndexOf(x);'));
  expect(result.Type).toBe('normal');
  expect((result.Value as { stringValue: () => string }).stringValue()).toBe('true/0/0');
});

test('feature off retains ordinary comparisons', () => {
  const agent = new Agent();
  setSurroundingAgent(agent);
  const result = EnsureCompletion(new ManagedRealm().evaluateScriptSkipDebugger(local
    + 'const a=[x,1n];String(a.includes(9007199254740992))+"/"+a.indexOf(1)+"/"+a.lastIndexOf(1);'));
  expect(result.Type).toBe('normal');
  expect((result.Value as { stringValue: () => string }).stringValue()).toBe('true/-1/-1');
});

test('primitive consumers preserve proved diagnostics on literal arrays and unions', () => {
  expectStaticTypeError('let checked:number=0;String(["s"].includes(1));');
  expectStaticTypeError('let checked:number=0;if(false)String([1].indexOf("s"));');
  expectStaticTypeError('const t:[].<uint64|string>=[""];if(false)t.includes(1e-900);');
  expectStaticTypeError('const t:[...[uint8,string],boolean]=[1,"",true];if(false)t.lastIndexOf(null);');
  expectStaticTypeError('const t:[...[0].<uint8>,string]=[""];if(false)t.includes(2);');
});

test('a replacement can reside on the window prototype before the checked script', () => {
  expect(evaluatedSequence([
    'const a:[].<uint64>=[1];const w:Span.<uint64>=a;Object.getPrototypeOf(w).includes=' + replacement + ';"ready";',
    'const t:[].<uint64>=[1];const s:Span.<uint64>=t;s.includes(1e-900);',
  ])).toBe('number/0');
});

test('an eligible input cannot override a newly acquired backing type', () => {
  expect(evaluated('const a=[1];function attach(){const b:[].<uint64>=a;return 0;}String(a.includes(1,attach()));')).toBe('true');
  expect(evaluated('const a:any=[1];function attach(){const b:[].<uint64>=a;return 0;}String(a.includes(1,attach()));')).toBe('true');
});

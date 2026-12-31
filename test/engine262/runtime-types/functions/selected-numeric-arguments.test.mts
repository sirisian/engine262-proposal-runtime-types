import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-numeric-value-provenance, #sec-literal-overload-ranking, #sec-resolveoverload.
const pre = 'let log="";function flag(x:boolean):boolean{return x;}const c=flag(true);const d=flag(false);';
const direct = 'function f<T:type>(v:T):T{log+=String(T);return v;}';
const other = 'function f(v:boolean):boolean{return false;}';
const group = pre + direct + other;
const concrete = (t: string) => `function f(v:${t}):string{return "${t}/"+String(v);}`;
const byte = concrete('uint8');
const fallback = 'function f(v):string{return "A/"+String(v);}';
const site = (v: string, t = 'uint8', name = 'f') => `const y:${t}=${name}(${v});log+"/"+String(y);`;
const refused = { bodyEntered: false, diagnostic: { rule: 'rt-call-argument' } };
const late = { bodyEntered: true, errorClass: 'TypeError' };

test.each([
  ['c?2:3', 'uint8', 'uint.<8>/2'],
  ['d?2:3', 'uint8', 'uint.<8>/3'],
  ['c?uint8(2):3', 'uint8', 'uint.<8>/2'],
  ['d?uint8(2):3', 'uint8', 'uint.<8>/3'],
  ['v:(log+="a",c?(log+="b",2):(log+="c",3))', 'uint8', 'abuint.<8>/2'],
  ['c?(d?1:2):3', 'uint8', 'uint.<8>/2'],
  ['c?1+2:3+1', 'uint8', 'uint.<8>/3'],
  ['c?9007199254740993:2', 'uint64', 'uint.<64>/9007199254740993'],
  ['d?2:2**53+1', 'uint64', 'uint.<64>/9007199254740993'],
  ['c?9007199254740993:2n', 'bigint', 'bigint/9007199254740993'],
  ['d?2:2n**8n', 'bigint', 'bigint/256'],
  ['c?2n:3', 'uint8', 'uint.<8>/2'],
  ['d?2n:3n', 'float32', 'float32/3'],
  ['c?0.1:0.2', 'rational8', 'rational8/1/10'],
  ['c?0.1:0.2', 'decimal32', 'decimal32/0.1'],
  ['-128n', 'int8', 'int.<8>/-128'],
  ['2n', 'number', 'number/2'],
  ['2049n', 'float16', 'float16/2048'],
  ['2n**60n+2n**36n+1n', 'float32', 'float32/1152921642045800400'],
  ['2n**60n+1n', 'float64', 'float64/1152921504606847000'],
  ['2n**64n+1n', 'float128', 'float128/18446744073709551617'],
])('the result checks %s at %s with and without a sibling', (v, t, expected) => {
  for (const arms of [direct, direct + other, other + direct]) {
    expect(evaluated(pre + arms + site(v, t))).toBe(expected);
  }
  expect(evaluated(group + site(v, t, `f.<${t}>`))).toBe(expected);
});

test.each([
  ['c?2:256', 'uint8'], ['d?2:256', 'uint8'], ['c?2:1+255', 'uint8'], ['c?2:2n**8n', 'uint8'],
  ['c?2:1.5', 'uint8'], ['c?2:n', 'uint8'], ['c?2:a', 'uint8'], ['c?2:b', 'uint8'],
  ['c?2:uint16(3)', 'uint8'], ['c?2:18446744073709551616', 'uint64'], ['-129n', 'int8'],
  ['300n', 'uint8'], ['65520n', 'float16'], ['2n**128n', 'float32'], ['2n**1024n', 'number'],
  ['2n**1024n', 'float64'], ['2n**16384n', 'float128'],
])('a failed source trial excludes the declaration before entry for %s at %s', (v, t) => {
  const bindings = 'let n:number=2;const a=n;let b:bigint=2n;';
  expect(observeScript(group + bindings + site(v, t))).toMatchObject(refused);
  expect(observeScript(pre + concrete(t) + other + bindings + `f(${v});`)).toMatchObject(refused);
});

test('short circuit contexts preserve the stored domain of the left operand', () => {
  const maybe = 'function read(x:boolean):uint8|undefined{return x?uint8(5):undefined;}';
  expect(evaluated(group + maybe + site('read(false)??3'))).toBe('uint.<8>/3');
  expect(evaluated(group + maybe + site('read(true)??3'))).toBe('uint.<8>/5');
  expect(evaluated(group + site('false||3'))).toBe('uint.<8>/3');
  expect(observeScript(group + maybe.replace('uint8|', 'number|').replace('uint8(5)', '5')
    + site('read(false)??3'))).toMatchObject(refused);
});

test('a losing trial leaves neither a diagnostic nor an argument construction', () => {
  const defs = pre + byte + fallback + 'const g:any=f;let n:number=2;let b:bigint=2n;const q:2|3=c?2:3;';
  for (const v of ['c?2:256', 'c?2:1+255', 'c?2:256n', 'c?2:n', 'c?2:b', 'q', 'n', 'b']) {
    expect(evaluated(defs + `f(${v})+"|"+g(${v});`)).toBe('A/2|uint8/2');
  }
  // A number that is written beside a `uint16` is one, before any call.
  expect(evaluated(defs + 'f(c?2:uint16(3))+"|"+g(c?2:uint16(3));')).toBe('A/2|A/2');
  expect(evaluated(defs + 'const o={get x():number{log+="g";return 2;}};f(c?o.x:3)+"/"+log;')).toBe('A/2/g');
  expect(evaluated(defs + 'f(d?2:256);')).toBe('A/256');
  expect(evaluated(defs + 'f(300n)+"|"+g(300n)+"|"+f(uint8(300n));')).toBe('A/300|A/300|uint8/44');
});

test('exact domains and an exact union remain available before numeric adaptation', () => {
  const generic = 'function f<T:type>(v:T):string{return "G/"+String(v);}';
  for (const parts of [[byte, generic], [generic, byte]]) {
    expect(evaluated(pre + parts.join('') + 'f(c?2:3)+"|"+f(c?2:256)+"|"+f(c?2n:3n);')).toBe('uint8/2|G/2|G/2');
  }
  expect(evaluated(pre + byte + concrete('2|3') + 'f(c?2:3);')).toBe('2|3/2');
  expect(evaluated(pre + concrete('float32') + concrete('bigint') + 'f(c?2n:3n);')).toBe('bigint/2');
});

test('fit precedes ranking for checked and erased BigInts', () => {
  for (const [a, b, expected] of [['uint8', 'float32', 'float32'], ['float32', 'number', 'number'],
    ['float64', 'number', 'number'], ['uint8', 'number', 'number'], ['bigint', 'float32', 'bigint']]) {
    for (const arms of [concrete(a) + concrete(b), concrete(b) + concrete(a)]) {
      expect(evaluated(pre + arms + 'const g:any=f;f(2n)+"|"+f(c?2n:3n)+"|"+g(2n);'))
        .toBe(Array(3).fill(expected + '/2').join('|'));
    }
  }
  expect(evaluated(pre + byte + concrete('float32') + 'f(c?2:256n);')).toBe('float32/2');
  expect(evaluated(pre + byte + concrete('uint16') + 'f(300n);')).toBe('uint16/300');
  expect(observeScript(pre + byte + other + 'const g:any=f;g(300n);')).toMatchObject(late);
});

test('round an exact BigInt once at the selected float width and refuse an infinite result', () => {
  const defs = pre + concrete('float32') + fallback + 'const g:any=f;';
  const last = '2n**128n-2n**103n';
  for (const fn of ['f', 'g']) {
    expect(evaluated(defs + `${fn}(${last}-1n);`)).toBe('float32/3.4028234663852886e+38');
    expect(evaluated(defs + `${fn}(${last});`)).toBe('A/340282356779733661637539395458142568448');
    expect(evaluated(defs + `${fn}(2n**60n+2n**36n+1n);`)).toBe('float32/1152921642045800400');
    expect(evaluated(group + 'const g:any=f;' + site('2n**64n+1n', 'float128', fn))).toBe('float128/18446744073709551617');
  }
  expect(observeScript('const v:any=2n**16384n;const a:float128=v;')).toMatchObject({ bodyEntered: true, errorClass: 'RangeError' });
  expect(observeScript('const b:bigint=2n;const f:float32=b;')).toMatchObject({ bodyEntered: false });
});

test('a dynamic arm must cross a checked boundary even when the other arm fits', () => {
  const source = pre + 'let n:any=300;';
  expect(observeScript(source + byte + 'f(c?n:3);')).toMatchObject({ bodyEntered: true, errorClass: 'RangeError' });
  expect(observeScript(source + byte + other + 'f(c?n:3);')).toMatchObject(late);
  expect(evaluated(source + byte + fallback + 'f(c?n:3);')).toBe('A/300');
});

test('a checked argument reaches a later method group at its selected precision', () => {
  const defs = 'class A{p(v:float32):string{return "float/"+String(v);}}class B extends A{p(v:bigint):string{return "big";}}';
  expect(evaluated(pre + defs + 'function run(a:A){return a.p(2n)+"|"+a.p(c?2n:3n);}'
    + 'const x=new B();const g:any=x;run(x)+"|"+g.p(2n);')).toBe('float/2|float/2|big');
  const saved = 'const g=f;globalThis.f=v=>uint8(9);';
  expect(evaluated(group + saved + site('c?2:3', 'uint8', 'g'))).toBe('uint.<8>/2');
  expect(evaluated(group + saved + site('c?2:3'))).toBe('/9');
});

test('a pending sibling preserves only a common destination and never recovers lost digits', () => {
  const defs = 'function f(v:uint64,t:boolean):string{return String(v);}function f(v:uint64,t:string):string{return "S";}';
  const call = 'const t:any=true;f(c?9007199254740993:2,t);';
  expect(evaluated(pre + defs + call)).toBe('9007199254740993');
  expect(evaluated(group + 'const g:any=f;' + site('c?9007199254740993:0', 'uint64', 'g'))).toBe('uint.<64>/9007199254740992');
});

test('a fresh key uses an independent companion and neither of two plausible shapes', () => {
  const first = 'function f(k:Composite.<{x:uint8}>,v:float32):string{return "F"+k.x;}';
  const second = 'function f(k:Composite.<{x:uint16}>,v:uint8):string{return "U"+k.x;}';
  for (const arms of [first + second, second + first]) {
    const defs = pre + arms;
    expect(evaluated(defs + 'f(Composite({x:300}),300n);')).toBe('F44');
    expect(evaluated(defs + 'f(Composite({x:300}),c?2:300);')).toBe('F44');
    expect(observeScript(defs + 'f(Composite({x:300}),2n);')).toMatchObject(refused);
  }
  const nested = 'function f<T:type>(k:Composite.<{x:T}>,v:T):T{log+=String(T)+"/"+v;return k.x;}'
    + 'function f(k:Composite.<{x:uint16}>,v:boolean):boolean{return false;}';
  const arg = 'v:(log+="v",c?2:3),k:Composite({get x(){log+="k";return 300;}})';
  expect(evaluated(pre + nested + site(arg))).toBe('vkuint.<8>/2/44');
});

test('a trial never adapts a location or preserves it past a later argument effect', () => {
  const defs = pre + 'function f<T:type>(ref v:T,x:T):T{log+=String(T);return v;}' + other;
  expect(evaluated(defs + 'let x:uint8=2;' + site('ref x,c?2:3'))).toBe('uint.<8>/2');
  expect(observeScript(defs + 'let x:uint16=2;' + site('ref x,c?2:3'))).toMatchObject(refused);
  expect(evaluated(defs + 'let a:[].<uint8>=[2];try{' + site('ref a[0],c?(a.reserve(64),2):3')
    + '}catch(e){log+=e.name;}log;')).toBe('TypeError');
});

test('a re-export carries the signature and the caller supplies each source occurrence', async () => {
  expect(await observeModuleGraph({
    api: group + 'export {f};',
    bridge: 'export {f} from "api";',
    main: 'import {f} from "bridge";function flag():boolean{return true;}'
      + 'const a:uint64=f(flag()?9007199254740993:0);const b:float32=f(2n);'
      + 'if(String(a)!=="9007199254740993"||String(b)!=="2")throw Error("precision");',
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['api', 'bridge', 'main'] });
});

test('each result operand selects its own union member in the chosen signature', () => {
  for (const arms of ['uint8|uint16', 'uint16|uint8']) {
    const defs = pre + concrete(arms) + other + 'const g:any=f;';
    for (const fn of ['f', 'g']) {
      expect(evaluated(defs + `${fn}(c?2:300n)+"|"+${fn}(d?2:300n);`))
        .toBe(arms + '/2|' + arms + '/300');
    }
  }
  const typed = (t: string) => `function f(v:${t}):string{return String(Reflect.typeOf(v))+"/"+String(v);}` + other;
  const union = pre + typed('uint8|uint16');
  expect(evaluated(union + 'f(c?2:300n)+"|"+f(d?2:300n)+"|"+f(2n);')).toBe('uint.<8>/2|uint.<16>/300|uint.<8>/2');
  expect(evaluated(pre + typed('uint64|undefined') + 'f(c?9007199254740993:1);')).toBe('uint.<64>/9007199254740993');
  expect(evaluated(pre + typed('uint8|bigint') + 'const g:any=f;f(2n)+"|"+g(300);')).toBe('bigint/2|bigint/300');
  expect(observeScript(pre + typed('uint8|undefined') + 'f(c?2:300n);')).toMatchObject(refused);
});

test('the exact binary union member can be wider than a Number', () => {
  const defs = pre + 'function f(v:float64|float128):string{return String(Reflect.typeOf(v));}' + other + 'const g:any=f;';
  for (const name of ['f', 'g']) {
    expect(evaluated(defs + `${name}(2n)+"|"+${name}(2n**64n+1n)+"|"+${name}(2n**1024n);`))
      .toBe('float64|float128|float128');
  }
});

test('a pending call with only a fallback for a checked selection retains that exclusion', () => {
  const defs = pre + 'function f(v:uint8,t:boolean):string{return "byte";}function f(v:any,t:any):string{return "any";}const t:any=true;';
  expect(evaluated(defs + 'f(c?2:300,t)+"|"+f(c?2:3,t);')).toBe('any|byte');
});

test('a deferred call with distinct viable targets keeps a disproved adaptation excluded', () => {
  const byteArm = 'function f(v:uint8,t:boolean):string{return "byte";}';
  const realArm = 'function f(v:float32,t:string):string{return "float";}';
  const anyArm = 'function f(v:any,t:any):string{return "other";}';
  for (const arms of [byteArm + realArm + anyArm, anyArm + realArm + byteArm]) {
    const defs = pre + arms + 'const a:any=true;const b:any="a";const g:any=f;';
    expect(evaluated(defs + 'f(c?2:256,a)+"|"+f(d?2:256,a)+"|"+f(c?2:256,b)+"|"+f(c?2:3,a);'))
      .toBe('other|other|float|byte');
    expect(evaluated(defs + 'f(t:a,v:c?2:2n**8n)+"|"+f(t:b,v:c?2:2n**8n)+"|"+g(c?2:256,a);'))
      .toBe('other|float|byte');
  }
  expect(observeScript(pre + byteArm + realArm + 'const a:any=true;f(c?2:256,a);')).toMatchObject(late);
});

test('only surviving named and spread contributions carry a failed trial', () => {
  const defs = pre + 'function f(v:uint8,t:boolean):string{return "byte";}'
    + 'function f(v:float32,t:string):string{return "float";}function f(v:any,t:any):string{return "other";}'
    + 'const a:any=true;const b:any="s";';
  expect(evaluated(defs + 'f(...{t:a},v:c?2:256)+"|"+f(t:a,...{v:c?2:256})+"|"+f(...{t:b},v:c?2:256);'))
    .toBe('other|other|float');
  expect(evaluated(defs + 'f(v:c?2:256,t:a,v:2)+"|"+f(v:2,t:a,v:c?2:256);')).toBe('byte|other');
});

test('BigInt singleton union membership uses the payload before checked or erased conversion', () => {
  const defs = pre + 'function f(v:2n|3n):string{return "hit";}function f(v):string{return "other";}const g:any=f;';
  for (const name of ['f', 'g']) {
    expect(evaluated(defs + `let b:bigint=2n;${name}(2n)+"|"+${name}(b)+"|"+${name}(4n);`)).toBe('hit|hit|other');
  }
});

test('a failed folded BigInt keeps its own type at a single union boundary', () => {
  const mismatch = { bodyEntered: false, diagnostic: { rule: 'rt-assignability' } };
  for (const [t, v] of [['uint8|undefined', '2n**8n'], ['float32|undefined', '2n**128n'], ['2n|3n', '2n**8n']]) {
    for (const value of [v, `c?2n:${v}`, `d?2n:${v}`]) {
      expect(observeScript(pre + concrete(t) + `f(${value});`)).toMatchObject(mismatch);
      expect(observeScript(pre + `const y:${t}=${value};`)).toMatchObject(mismatch);
    }
  }
});

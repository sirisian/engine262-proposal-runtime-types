import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-computed-constraints, #sec-numeric-value-provenance, #sec-resolveoverload.
// Record the selected type inside the body, before the result boundary.
const log = 'let log="";';
const direct = 'function f<T:type>(v:T):T{log+=String(T);return v;}';
const sibling = 'function f(v:boolean):boolean{return false;}';
const group = log + direct + sibling;
const nested = 'function f<T:type>(k:Composite.<{x:T}>,v:T):T{log+=String(T)+"/"+v;return k.x;}';
const other = 'function f(k:Composite.<{x:uint16}>,v:boolean):boolean{return false;}';
const both = log + nested + other;
const key = 'Composite({x:300})';
const typed = 'Composite.<{x:uint8}>({x:300})';
const site = (args: string, type = 'uint8', fn = 'f') => `const y:${type}=${fn}(${args});log+"/"+String(y);`;
const simple = site('2');
const use = site(key + ',2');
const byte = 'uint.<8>/2';
const field = byte + '/44';
const refused = { bodyEntered: false, diagnostic: { rule: 'rt-call-argument' } };
const failed = { bodyEntered: true, errorClass: 'TypeError' };

for (const [name, generic, rival, call, expected] of [
  ['direct', direct, sibling, simple, byte],
  ['nested', nested, other, use, field],
]) {
  test(`${name} input sees the declared result alone and in either declaration order`, () => {
    for (const arms of [generic, generic + rival, rival + generic]) {
      expect(evaluated(log + arms + call)).toBe(expected);
      expect(evaluated(log + arms + call.replace('2);', 'uint8(2));'))).toBe(expected);
    }
    expect(evaluated(log + generic + rival + call.replace('=f(', '=f.<uint8>('))).toBe(expected);
    expect(evaluated(log + generic.replace('T:type', 'T:type extends uint8') + rival + call)).toBe(expected);
  });

  test(`${name} input must fit before entry, including with a known Number payload`, () => {
    const pre = 'let n:number=2;const a=n;const o={get x():number{log+="g";return 2;}};';
    for (const arg of ['256', 'n', 'a', 'o.x', '(2:=number)', 'uint16(2)']) {
      expect(observeScript(log + generic + rival + pre + call.replace('2);', arg + ');'))).toMatchObject(refused);
    }
  });
}

test.each([
  ['int8', '-2', 'int.<8>/-2'],
  ['uint.<24>', '1+2', 'uint.<24>/3'],
  ['uint64', 'v:9007199254740993', 'uint.<64>/9007199254740993'],
  ['uint64', '18446744073709551615', 'uint.<64>/18446744073709551615'],
  ['float16', '0.1', 'float16/0.0999755859375'],
  ['float32', '0.1', 'float32/0.10000000149011612'],
  ['float64', '0.1', 'float64/0.1'],
  ['float128', '0.1', 'float128/0.1'],
  ['decimal32', '0.1', 'decimal32/0.1'],
  ['decimal64', '0.1', 'decimal64/0.1'],
  ['decimal128', '0.1', 'decimal128/0.1'],
  ['rational8', '0.1', 'rational8/1/10'],
  ['rational.<bigint>', '0.5', 'rational.<bigint>/1/2'],
  ['complex64', '1.5', 'complex64/1.5+0i'],
  ['bigint', '9007199254740993', 'bigint/9007199254740993'],
])('a %s result supplies the receiving domain for %s', (type, input, expected) => {
  expect(evaluated(group + site(input, type))).toBe(expected);
});

test('fit uses the receiving domain and the eligible constant expression', () => {
  expect(evaluated(group + 'const x=2;' + site('x'))).toBe(byte);
  expect(evaluated(group + site('9007199254740992+1', 'uint64'))).toBe('uint.<64>/9007199254740993');
  for (const [input, type] of [['18446744073709551616', 'uint64'], ['1e100', 'float16'], ['1.5', 'bigint']]) {
    expect(observeScript(group + site(input, type))).toMatchObject(refused);
  }
});

test('each direct input is checked against the result and its own source position', () => {
  const pair = group.replace('v:T', 'v:T,w:T');
  expect(evaluated(pair + site('2,uint8(3)'))).toBe(byte);
  expect(evaluated(pair + site('w:uint8(3),v:2'))).toBe(byte);
  for (const args of ['2,uint16(3)', '2,256', 'w:256,v:2']) {
    expect(observeScript(pair + site(args))).toMatchObject(refused);
  }
  expect(evaluated(both + site(key + ',v:300,v:2'))).toBe(field);
  expect(observeScript(both + site(key + ',v:2,v:300'))).toMatchObject(refused);
});

test('a Number result preserves literal rank and the written specificity of a competitor', () => {
  for (const t of ['uint8', 'uint16', 'float32', 'bigint']) {
    const concrete = `function f(v:${t}):number{log+="C";return 7;}`;
    for (const arms of [direct + concrete, concrete + direct]) {
      expect(evaluated(log + arms + site('2', 'number'))).toBe('C/7');
      expect(evaluated(log + arms + 'const n:number=2;' + site('n', 'number'))).toBe('number/2');
      expect(evaluated(log + arms + 'const g:any=f;' + site('2', 'number', 'g'))).toBe('number/2');
    }
  }
});

test('a written bigint parameter also receives an integer, checking the actual Number at erased calls', () => {
  const concrete = log + 'function f(v:bigint):bigint{log+=typeof v;return v;}' + sibling;
  for (const scope of [concrete, group]) {
    expect(evaluated(scope + site('9007199254740993', 'bigint'))).toBe('bigint/9007199254740993');
    expect(observeScript(scope + 'const n:number=2;' + site('n', 'bigint'))).toMatchObject(refused);
    const erased = scope + 'const g:any=f;';
    expect(evaluated(erased + site('9007199254740993', 'bigint', 'g'))).toBe('bigint/9007199254740992');
    expect(evaluated(erased + site('-0', 'bigint', 'g'))).toBe('bigint/0');
    for (const value of ['1.5', 'Infinity', 'NaN', 'uint8(2)']) {
      expect(observeScript(erased + site(value, 'bigint', 'g'))).toMatchObject(failed);
    }
  }
});

test('a fallback stays available when adaptation would change an established domain', () => {
  const pre = log + direct + 'function f(v):uint8{log+="C";return 7;}';
  expect(evaluated(pre + simple)).toBe(byte);
  for (const input of ['n', '300', 'uint16(2)']) {
    expect(evaluated(pre + 'const n:number=2;' + site(input))).toBe('C/7');
  }
  expect(evaluated(pre + 'const o={get v():number{log+="g";return 2;}};' + site('o.v'))).toBe('gC/7');
  const loose = log + nested + 'function f(k,v):uint8{log+="C";return 7;}';
  expect(evaluated(loose + use)).toBe('C/7');
  expect(evaluated(loose + use.replace(key, typed))).toBe(field);
});

test('no destination, an inferred return and a union view cannot supply this binding', () => {
  expect(evaluated(group + simple.replace(':uint8', ''))).toBe('number/2');
  expect(evaluated(group.replace('):T{', '){') + simple)).toBe('number/2');
  expect(observeScript(group + site('2', 'uint8|uint16'))).toMatchObject(refused);
  expect(observeScript(group + site('2', 'uint8', 'f.<uint16>'))).toMatchObject({ bodyEntered: false });
});

test('a specialization may be excluded, and an executable predicate is judged for the one selected', () => {
  const guard = (condition: string) => group.replace('):T{', `):T where ${condition} {`);
  expect(evaluated(guard('T===uint8') + simple)).toBe(byte);
  expect(observeScript(guard('T===uint16') + simple)).toMatchObject(refused);
  expect(evaluated(guard('T===uint16').replace(sibling, 'function f(v):uint8{log+="C";return 7;}') + simple)).toBe('C/7');
  const executable = guard('Reflect.isAssignable(T,uint16)');
  expect(observeScript(executable + simple)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-where-unsatisfied' } });
  // Through a value of any type the predicate runs on entry.
  expect(observeScript(`${executable}const g:any=f;g((2:=uint8));`)).toMatchObject(failed);
});

test('the declared location is invariant and the result cannot keep an element alive', () => {
  const pair = group.replace('v:T', 'v:T,ref w:T');
  const call = site('2,ref n');
  expect(evaluated(pair + 'let n:uint8=2;' + call)).toBe(byte);
  expect(observeScript(pair + 'let n:uint16=2;' + call)).toMatchObject(refused);
  const later = group.replace('v:T', 'ref v:T,x:number');
  expect(evaluated(later + 'let a:[].<uint8>=[2];try{' + site('ref a[0],(a.reserve(64),1)')
    + '}catch(e){log+=e.name;}log;')).toBe('TypeError');
});

test('named arguments evaluate once in written order', () => {
  const source = 'Composite({get x(){log+="k";return 300;}})';
  const value = '(log+="v",2)';
  expect(evaluated(both + site(`${source},${value}`))).toBe('kv' + field);
  expect(evaluated(both + site(`v:${value},k:${source}`))).toBe('vk' + field);
});

test.each(['Array', 'Object'])('a later pin fixes a fresh %s spread while iteration supplies the actual key', (kind) => {
  const source = kind === 'Array' ? `[${key}]` : `{k:${key}}`;
  const call = site(`...${source},v:2`);
  expect(evaluated(both + call)).toBe(field);
  const iterator = `${kind}.prototype[Symbol.iterator]=function*(){log+="i";yield Composite.<{x:uint8}>({x:19});};`;
  expect(evaluated(both + iterator + call.replace('x:300', 'get x(){log+="g";return 300;}'))).toBe('gi' + byte + '/19');
});

test('a saved group and a replaced global use their own contracts and argument precision', () => {
  const replace = 'globalThis.f=n=>uint8(n===2?9:4);';
  expect(evaluated(group + 'const g=f;' + replace + site('2', 'uint8', 'g'))).toBe(byte);
  expect(evaluated(group + replace + simple)).toBe('/9');
  expect(evaluated(group + 'const g:any=f;' + site('9007199254740993', 'uint64', 'g'))).toBe('uint.<64>/9007199254740992');
  expect(observeScript(both + 'const g:any=f;' + use.replace('=f(', '=g('))).toMatchObject(failed);
  expect(evaluated(both + 'const g:any=f;' + site(typed + ',2', 'uint8', 'g'))).toBe(field);
});

test('a method, a return, another argument and a same-named outer parameter use the local declaration', () => {
  expect(evaluated(log + 'class A{' + (direct + sibling).replaceAll('function f', 'f') + '}const a=new A();'
    + site('2', 'uint8', 'a.f'))).toBe(byte);
  expect(evaluated(group + 'function read():uint8{return f(2);}const y=read();log+"/"+y;')).toBe(byte);
  expect(evaluated(group + 'function read(x:uint8){return x;}const y=read(f(2));log+"/"+y;')).toBe(byte);
  expect(evaluated(group + 'function run<T:type>(){' + simple.replace('log+"/"', 'return String(T)+"/"+log+"/"')
    + '}run.<uint16>();')).toBe('uint.<16>/' + byte);
});

test('a re-export preserves the declared result and independently bound inputs', async () => {
  expect(await observeModuleGraph({
    api: both + 'export {f};',
    bridge: 'export {f} from "api";',
    main: 'import {f} from "bridge";' + use.replace('log+"/"+String(y);', 'if(y!==44)throw Error("wrong field");'),
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['api', 'bridge', 'main'] });
});

// #table-literal-ranking-completion. A new bigint destination cannot
// displace an existing written destination for an unsuffixed literal.
test.each(['uint8', 'uint.<24>', 'float32', 'number', 'decimal64', 'rational8', 'complex64'])(
  'bigint is a fallback to a written %s destination for an ordinary integer',
  (domain) => {
    const exact = 'function pick(x:bigint):string{return "big";}';
    const rival = `function pick(x:${domain}):string{return "other";}`;
    for (const arms of [exact + rival, rival + exact]) {
      expect(evaluated(arms + 'pick(2);')).toBe('other');
      expect(evaluated(arms + 'pick(2n);')).toBe('big');
    }
  },
);

test('the bigint fallback still needs an integer and a viable receiving position', () => {
  const arms = 'function pick(x:bigint):string{return String(x);}function pick(x:uint8):string{return "byte";}';
  expect(evaluated(arms + 'pick(9007199254740993);')).toBe('9007199254740993');
  expect(evaluated(arms + 'pick(uint8(2));')).toBe('byte');
  expect(observeScript(arms + 'pick(2.5);')).toMatchObject(refused);
});

test('the bigint fallback is compared pointwise and does not order unrelated complex destinations', () => {
  const left = 'function pick(x:bigint,y:uint8):string{return "a";}';
  const right = 'function pick(x:uint8,y:bigint):string{return "b";}';
  const ambiguous = { bodyEntered: false, diagnostic: { rule: 'rt-ambiguous-call' } };
  for (const arms of [left + right, right + left]) {
    expect(observeScript(arms + 'pick(2,3);')).toMatchObject(ambiguous);
    expect(evaluated(arms + 'pick(2n,3);')).toBe('a');
    expect(evaluated(arms + 'pick(2,3n);')).toBe('b');
  }
  expect(observeScript('function f(x:complex64){}function f(x:uint8){}f(2);')).toMatchObject(ambiguous);
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-independent-result-bindings, #sec-independent-composite-arguments.
// Observe the actual binding in the selected body as well as the converted field.
const key = 'Composite({x:300})';
const typed = 'Composite.<{x:uint8}>({x:300})';
const first = 'function f<T:type>(k:Composite.<{x:T}>,t:string):Composite.<{x:T}>{log+=String(T);return k;}';
const other = 'function f(k:Composite.<{x:uint16}>,t:boolean):boolean{return false;}';
const byte = 'Composite.<{x:uint8}>';
const call = `const y:${byte}=f(${key},"ok");log+"/"+y.x;`;
const log = 'let log="";';
const group = log + first + other;
const result = 'uint.<8>/44';
const refused = { bodyEntered: false, diagnostic: { rule: 'rt-call-argument' } };
const failed = { bodyEntered: true, errorClass: 'TypeError' };
const bounded = (s: string) => s.replace('T:type', 'T:type extends uint8');

const forms = [
  ['Composite', 'Composite.<{x:T}>', 'k', 'x'],
  ['object', '{v:T}', '{v:k.x}', 'v'],
  ['array', '[].<T>', '[k.x]', '0'],
  ['tuple', '[T]', '[k.x]', '0'],
  ['nested', '{v:Composite.<{x:T}>}', '{v:k}', 'v.x'],
  ['repeated', '{a:T,b:T}', '{a:k.x,b:k.x}', 'a'],
  ['companion', '{v:T,s:string}', '{v:k.x,s:"ok"}', 'v'],
  ['alias', 'K.<T>', 'k', 'x', 'type K<U:type>=Composite.<{x:U}>;'],
];

for (const [label, shape, value, read, pre = ''] of forms) {
  for (const bound of [false, true]) {
    test(`${label} fixes an input field in either declaration order (bounded ${bound})`, () => {
      const generic = (bound ? bounded(first) : first).replace('):Composite.<{x:T}>', '):' + shape).replace('return k;', `return ${value};`);
      const target = shape.replaceAll('T', 'uint8');
      const use = `const y:${target}=f(${key},"ok");log+"/"+y${read === '0' ? '[0]' : '.' + read};`;
      const scope = pre + log;
      for (const arms of [generic, generic + other, other + generic]) {
        expect(evaluated(scope + arms + use)).toBe(result);
      }
      expect(evaluated(scope + generic + other + use.replace('=f(', '=f.<uint8>('))).toBe(result);
      expect(evaluated(scope + generic + other + use.replace(key, typed))).toBe(result);
    });
  }
}

const record = first.replace('):Composite.<{x:T}>', '):{v:T}').replace('return k;', 'return {v:k.x};');
const use = `const y:{v:uint8}=f(${key},"ok");log+"/"+y.v;`;

test('a repeated parameter must agree by key, with no first-field preference or union of conflicting widths', () => {
  const arms = log + record.replace('{v:T}', '{v:T,a:T}').replace('{v:k.x}', '{v:k.x,a:k.x}') + other;
  const read = (fields: string) => arms + use.replace('v:uint8', fields);
  expect(evaluated(read('a:uint8,v:uint8'))).toBe(result);
  for (const fields of ['a:uint8,v:uint16', 'v:uint8,a:uint16', 'a:uint16,v:uint8', 'v:uint8']) {
    expect(observeScript(read(fields))).toMatchObject(refused);
  }
});

test('a full result preserves optionality, readonly status, extents and companion fields', () => {
  const check = (formal: string, value: string, expected: string) => log
    + record.replace('{v:T}', formal).replace('{v:k.x}', value) + other + use.replace('{v:uint8}', expected);
  expect(evaluated(check('{readonly v:T}', '{v:k.x}', '{readonly v:uint8}'))).toBe(result);
  expect(evaluated(check('{v?:T}', '{v:k.x}', '{v?:uint8}'))).toBe(result);
  expect(evaluated(check('[1].<T>', '[k.x]', '[1].<uint8>').replace('y.v', 'y[0]'))).toBe(result);
  for (const target of ['{readonly v:uint8}', '{v?:uint8}', '{v:uint8,a:string}', '{v:any}', '{v:44}']) {
    expect(observeScript(check('{v:T}', '{v:k.x}', target))).toMatchObject(refused);
  }
  for (const target of ['{v:uint8}', '{v:uint8,a:boolean}']) {
    expect(observeScript(check('{v:T,a:string}', '{v:k.x,a:"ok"}', target))).toMatchObject(refused);
  }
  expect(observeScript(check('[1].<T>', '[k.x]', '[].<uint8>').replace('y.v', 'y[0]'))).toMatchObject(refused);
});

test('the same default can confirm the construction and a different one leaves it open', () => {
  const arm = record.replace('{v:T}', '{v:T,s?:string="a"}');
  const same = use.replace('{v:uint8}', '{v:uint8,s?:string="a"}');
  const different = same.replace('="a"', '="b"');
  for (const arms of [arm + other, other + arm]) {
    expect(evaluated(log + arms + same)).toBe(result);
    expect(observeScript(log + arms + different)).toMatchObject(refused);
    expect(evaluated(log + arms + different.replace('=f(', '=f.<uint8>('))).toBe(result);
  }
});

test('a closed class leaf fixes the declared domain and preserves the identity of a subclass instance', () => {
  const classes = 'class A{}class B extends A{}const b=new B();';
  const arm = 'function p<T:type>(v:T,x:string):{v:T}{log+=String(T===A);return {v};}';
  const rival = 'function p(v:boolean,x:boolean):boolean{return false;}';
  const read = 'const y:{v:A}=p(b,"ok");log+"/"+(y.v===b);';
  for (const arms of [arm, arm + rival, rival + arm]) {
    expect(evaluated(log + classes + arms + read)).toBe('true/true');
  }
  expect(observeScript(log + classes + arm + rival + read.replace('v:A', 'v:B').replace('p(b,', 'p(new A(),'))).toMatchObject(refused);
});

test('a whole leaf union is one type, while a choice of outer constructions gives no width', () => {
  expect(evaluated(log + record + other + use.replace('v:uint8', 'v:uint8|uint16'))).toBe('uint.<16> | uint.<8>/300');
  expect(observeScript(group + call.replace(byte, byte + '|Composite.<{x:uint16}>'))).toMatchObject(refused);
  expect(observeScript(group + call.replace(':' + byte, ''))).toMatchObject(refused);
  expect(observeScript(group.replace('):Composite.<{x:T}>', ')') + call)).toMatchObject(refused);
  expect(observeScript(bounded(group) + call.replace('uint8', 'uint16'))).toMatchObject(refused);
  expect(observeScript(group + call.replace('=f(', '=f.<uint16>('))).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
});

test('computed, recursive and locally bound positions cannot supply a key', () => {
  const rec = 'type L<A:type>={v:A,n?:[].<L.<A>>};' + log + record.replace('{v:T}', 'L.<T>') + other + use.replace('{v:uint8}', 'L.<uint8>');
  expect(observeScript(rec)).toMatchObject(refused);
  expect(evaluated(rec.replace('=f(', '=f.<uint8>('))).toBe(result);
  expect(observeScript('function wrap(T){return T;}' + log + record.replace('v:T', 'v:wrap(T)') + other + use)).toMatchObject(refused);
  const body = record.replace('{v:T}', '{v:T,h:<T:type>(x:T)=>T}').replace('{v:k.x}', '{v:k.x,h:function<U:type>(x:U):U{return x;}}');
  expect(observeScript(log + body + other + use.replace('{v:uint8}', '{v:uint8,h:<T:type>(x:T)=>T}'))).toMatchObject(refused);
});

test.each([false, true])('two bindings are established together, in member order independent of the declaration (bounded %s)', (bound) => {
  const pair = 'function f<T:type,U:type>(k:Composite.<{x:T,z:U}>,t:string):{a:U,v:T}{'
    + 'log+=String(T)+"/"+String(U)+"/"+k.z;return {v:k.x,a:k.z};}';
  const read = 'const y:{v:uint8,a:uint16}=f(Composite({x:300,z:301}),"ok");log+"/"+y.v;';
  const arm = bound ? bounded(pair) : pair;
  for (const arms of [arm, arm + other, other + arm]) {
    expect(evaluated(log + arms + read)).toBe('uint.<8>/uint.<16>/301/44');
  }
  const separate = (bound ? bounded(first) : first).replace('>(k:', ',U:type>(k:').replace('t:string', 't:U');
  expect(evaluated(log + separate + other + call)).toBe(result);
});

test.each([false, true])('direct values still need admission under the confirmed result (bounded %s)', (bound) => {
  const body = (bound ? bounded(record) : record).replace('t:string', 't:T');
  const read = (arg: string) => log + body + other + use.replace('"ok"', arg);
  expect(evaluated(read('2'))).toBe(result);
  expect(evaluated(read('uint8(2)'))).toBe(result);
  for (const bad of ['300', 'uint16(2)']) expect(observeScript(read(bad))).toMatchObject(refused);
  const onlyDirect = (bound ? bounded('function p<T:type>') : 'function p<T:type>') + '(v:T):{x:T}{log+=String(T);return {x:v};}'
    + 'function p(v:boolean):boolean{return false;}';
  const script = log + onlyDirect + 'const y:{x:uint8}=p(2);log+"/"+y.x;';
  expect(evaluated(script)).toBe('uint.<8>/2');
  expect(observeScript(script.replace('p(2)', 'p(300)'))).toMatchObject(refused);
  expect(observeScript(script.replace('const y:', 'let n:number=2;const y:').replace('p(2)', 'p(n)'))).toMatchObject(refused);
});

test('a stored key keeps its representation and a fresh wide integer keeps its source digits', () => {
  expect(evaluated(group + call.replace('uint8', 'uint64').replace('300', '9007199254740993'))).toBe('uint.<64>/9007199254740993');
  expect(evaluated(group + call.replace('uint8', 'uint16'))).toBe('uint.<16>/300');
  expect(evaluated(group + call + `String(y===${typed});`)).toBe('true');
  for (const existing of [key, typed.replace('uint8', 'uint16')]) {
    expect(observeScript(group + `const saved=${existing};` + call.replace(key, 'saved'))).toMatchObject(refused);
  }
});

test.each([false, true])('a result binding supplies no preference over a competitor (reverse %s)', (reverse) => {
  const sibling = 'function f(k:Composite.<{x:uint16}>,t:string):Composite.<{x:uint8}>{return Composite.<{x:uint8}>({x:9});}';
  const arms = (arm: string, decl = bounded(first)) => log + (reverse ? arm + decl : decl + arm);
  expect(observeScript(arms(sibling) + call)).toMatchObject(refused);
  const fallback = sibling.replace('k:Composite.<{x:uint16}>', 'k');
  expect(evaluated(arms(fallback) + call)).toBe('/9');
  expect(evaluated(arms(fallback) + call.replace(key, typed))).toBe(result);
  const predicate = bounded(first).replace('>{log', '> where T===uint16 {log');
  expect(evaluated(arms(fallback, predicate) + call.replace(key, typed))).toBe('/9');
});

test('an executable predicate is judged where the call is known, and at entry otherwise', () => {
  const guard = (type: string) => group.replace('>{log', `> where Reflect.isAssignable(T,${type}) {log`);
  expect(evaluated(guard('uint8') + call)).toBe(result);
  expect(observeScript(guard('uint16') + call)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-where-unsatisfied' } });
  expect(observeScript(`${guard('uint16')}const g:any=f;g(${typed},"ok");`)).toMatchObject(failed);
});

test('reference evidence checks the declared slot and cannot keep an element alive', () => {
  const arms = log + record.replace('t:string', 'ref t:T') + other;
  const site = use.replace('uint8', 'string').replace('300', '"ok"').replace(',"ok"', ',ref v');
  expect(evaluated(arms + 'let v:string="ok";' + site)).toBe('string/ok');
  for (const type of ['"ok"', '"ok"|"no"', 'string|number']) {
    expect(observeScript(arms + `let v:${type}="ok";` + site)).toMatchObject(refused);
  }
  const later = group.replace('t:string', 'ref el:uint8,t:string');
  expect(evaluated(later + 'let a:[].<uint8>=[1];try{' + call.replace('"ok"', 'ref a[0],(a.reserve(64),"ok")')
    + '}catch(e){log+=e.name;}log;')).toBe('TypeError');
});

test('callee replacement, erased dispatch and a same-named enclosing parameter keep their own evidence', () => {
  const replace = 'globalThis.f=k=>Composite.<{x:uint8}>({x:k.x===300?8:4});';
  const saved = call.replace('=f(', '=g(');
  expect(evaluated(group + 'const g=f;' + replace + saved)).toBe(result);
  expect(evaluated(group + replace + call)).toBe('/8');
  expect(observeScript(group + 'const g:any=f;' + saved)).toMatchObject(failed);
  expect(evaluated(bounded(group) + 'const g:any=f;' + saved.replace(key, typed))).toBe(result);
  expect(evaluated(group + 'function run<T:type>(){' + call.replace('log+"/"', 'return String(T)+"/"+log+"/"')
    + '}run.<uint16>();')).toBe('uint.<16>/' + result);
});

test('a method, a receiving argument and a declared return provide the same independent expectation', () => {
  expect(evaluated(log + 'class A{' + (first + other).replaceAll('function f', 'f') + '}const a=new A();'
    + call.replace('=f(', '=a.f('))).toBe(result);
  expect(evaluated(group + `function read(x:${byte}){return String(x.x);}read(f(${key},"ok"));`)).toBe('44');
  expect(evaluated(group + `function read():${byte}{return f(${key},"ok");}String(read().x);`)).toBe('44');
});

test('a re-export preserves the declaration and its bound through an alias', async () => {
  const api = bounded(group).replaceAll('Composite.<{x:T}>', 'K.<T>');
  expect(await observeModuleGraph({
    api: 'type K<U:type>=Composite.<{x:U}>;' + api + 'export {f};',
    bridge: 'export {f} from "api";',
    main: 'import {f} from "bridge";' + call.replace('log+"/"+y.x;', 'if(y.x!==44)throw Error("wrong width");'),
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['api', 'bridge', 'main'] });
});

test('named arguments evaluate once in source order before the body', () => {
  const source = 'Composite({get x(){log+="k";return 300;}})';
  const label = '(log+="t","ok")';
  const run = (args: string) => evaluated(group + call.replace(key + ',"ok"', args));
  expect(run(`${source},${label}`)).toBe('kt' + result);
  expect(run(`t:${label},k:${source}`)).toBe('tk' + result);
});

test.each(['Array', 'Object'])('the result supplies context for a fresh %s spread without predicting iterator contributions', (kind) => {
  const arm = 'function f(k:Composite.<{x:uint16}>,t:boolean):Composite.<{x:uint8}>{return Composite.<{x:uint8}>({x:9});}';
  const pair = log + bounded(first) + arm;
  const source = kind === 'Array' ? `[${key}]` : `{k:${key}}`;
  const site = call.replace(key + ',"ok"', `...${source},t:"ok"`);
  expect(evaluated(pair + site)).toBe(result);
  expect(observeScript(pair + call.replace(key + ',"ok"', `t:"ok",...${source}`))).toMatchObject(failed);
  const iterator = `${kind}.prototype[Symbol.iterator]=function*(){log+="i";yield Composite.<{x:uint8}>({x:19});};`;
  expect(evaluated(pair + iterator + site.replace('x:300', 'get x(){log+="g";return 300;}'))).toBe('giuint.<8>/19');
});

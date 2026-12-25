import { expect, test } from 'vitest';
import { evaluated, expectThrown, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-callable-overload-contracts, #sec-independent-composite-arguments,
// #sec-resolveoverload. The shape and the binding are both observable.
const types = 'type K=Composite.<{x:uint8}>;type W=Composite.<{x:uint16}>;';
const generic = 'function f<T:type>(k:Composite.<{x:T}>,t:T){return String(T)+"/"+String(k.x);}';
const explicit = generic.replace('t:T', 't:string');
const other = 'function f(k:W,t:boolean){return "wide";}';
const fallback = 'function f(k,t){return "catch";}';
const fresh = 'Composite({x:300})';
const typed = 'Composite.<{x:uint8}>({x:300})';
const group = types + generic + other;
const small = 'uint.<8>/44';
const refused = { bodyEntered: false, diagnostic: { rule: 'rt-call-argument' } };

for (const key of [fresh, typed]) {
  for (const reversed of [false, true]) {
    const arms = types + (reversed ? other + generic : generic + other);
    test(`direct evidence closes the nested input (${key}, reversed declarations ${reversed})`, () => {
      expect(evaluated(arms + `f(${key},uint8(2));`)).toBe(small);
      expect(evaluated(arms + `f(t:uint8(2),k:${key});`)).toBe(small);
      expect(evaluated(arms.replace('k:Composite.<{x:T}>,t:T', 't:T,k:Composite.<{x:T}>')
        .replace('k:W,t:boolean', 't:boolean,k:W') + `f(uint8(2),${key});`)).toBe(small);
    });
  }
  test(`explicit arguments survive free function selection and storage (${key})`, () => {
    const arms = types + explicit + other;
    expect(evaluated(arms + `f.<uint8>(${key},"ok");`)).toBe(small);
    expect(evaluated(arms + `const y=f.<T:uint8>;String(y===f.<uint8>)+"/"+y(t:"ok",k:${key});`)).toBe('true/' + small);
    expect(evaluated(arms.replace('k:Composite.<{x:T}>', 'k:K') + `f.<uint8>(${key},"ok");`)).toBe(small);
  });
  test(`two generic owners evaluate the named arguments once in source order (${key})`, () => {
    const arms = types + explicit.replace('return', 'log+="f";return')
      + 'function f<U:type>(k:Composite.<{x:U}>,t:boolean){log+="b";return "wide";}';
    expect(evaluated('let log="";' + arms + `
      const v=f.<uint8>(t:(log+="t","ok"),k:(log+="k",${key}));v+"/"+log;`)).toBe(small + '/tkf');
    expect(evaluated('let log="";' + arms + `const y=f.<T:uint8>;y(${key},"ok");`)).toBe(small);
  });
}

test('a stored application must identify one declaration before receiving values', () => {
  const arms = types + explicit + 'function f<U:type>(k:K,t:boolean){return true;}';
  expectThrown(arms + 'const g=f.<uint8>;', 'ambiguous');
  expectThrown(arms + 'const q:any=f;const g=q.<uint8>;', 'ambiguous');
  expect(evaluated(arms + `f.<uint8>(${fresh},"ok");`)).toBe(small);
});

test('a stored signature closes both sides of an object contract and preserves inner generic scope', () => {
  expect(evaluated('function f<T:type>(x:{k:T}):{k:T}{return x;}function f(x:boolean){return x;}'
    + 'const y=f.<uint8>;String(Reflect.typeOf(y));')).toBe('(x: { k: uint.<8> }) => { k: uint.<8> }');
  expect(evaluated(types + 'function f<T:type>(x:T,cb:<T:type>(y:T)=>T):T{return x;}'
    + other + 'String(Reflect.typeOf(f.<uint8>));')).toBe('(x: uint.<8>, cb: <T: type>(y: T) => T) => uint.<8>');
});

test('a false specialization predicate leaves an independent fallback eligible', () => {
  const arms = types + generic.replace('){', ') where T===uint16 {') + fallback;
  expect(evaluated(arms + `f(${typed},uint8(2));`)).toBe('catch');
  expect(evaluated(arms + `const q:any=f;q(${typed},uint8(2));`)).toBe('catch');
  expect(evaluated(arms.replace('===', '!==') + `f(${typed},uint8(2));`)).toBe(small);
});

test('an explicit bound or predicate can eliminate an owner before storing it', () => {
  for (const arm of ['function f<U:type extends uint16>(k:W,t:boolean){return "bad";}',
    'function f<U:type>(k:W,t:boolean) where U===uint16 {return "bad";}']) {
    expect(evaluated(types + explicit + arm + `const y=f.<uint8>;y(${fresh},"ok");`)).toBe(small);
  }
  const bound = group.replace('T:type', 'T:type extends uint8');
  expect(observeScript(bound + `f.<uint16>(${fresh},uint16(1));`)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expectThrown(bound + `const y:any=f;y.<uint16>(${typed},uint16(2));`, 'not assignable');
});

test('an erased callee or discriminator can use an established key, without re-creating a bare one', () => {
  for (const prefix of ['const q:any=f;', 'function q(k:K,t:any){return f(k,t);}']) {
    expect(evaluated(group + prefix + `q(${typed},uint8(2));`)).toBe(small);
  }
  expect(evaluated(group + `function run(t:any){return f(${typed},t);}run(uint8(2));`)).toBe(small);
  expectThrown(group + `const q:any=f;q(${fresh},uint8(2));`, 'no overload');
  expectThrown(group + `function run(t:any){return f(${fresh},t);}run(uint8(2));`, 'no overload');
  expect(observeScript(group + `const k=${fresh};f(k,uint8(2));`)).toMatchObject(refused);
});

test('an erased call retains the winner’s declaration even inside an unrelated same-named activation', () => {
  expect(evaluated(group + `function outer<T:type>(){const q:any=f;return q(${typed},uint8(2));}outer.<uint16>();`)).toBe(small);
  expect(evaluated(types + `function outer<T:type>(){${explicit}${other}
    const y=f.<uint8>;return y(${typed},"ok");}outer.<uint16>();`)).toBe(small);
});

test('an alias keeps the binder identity used for the final construction', () => {
  const arms = types + 'type Q<X:type>=Composite.<{x:X}>;' + generic.replace('Composite.<{x:T}>', 'Q.<T>') + other;
  expect(evaluated(arms + `f(${fresh},uint8(2));`)).toBe(small);
  expect(evaluated(arms + `const y=f.<uint8>;y(${fresh},uint8(2));`)).toBe(small);
});

test('either the inherited or the local declaration can supply the independent shape', () => {
  const method = (s: string) => s.replace('function ', '');
  for (const [base, derived] of [[generic, other], [other, generic], [generic.replace('Composite.<{x:T}>', 'K'), other]]) {
    const arms = types + `class Base{${method(base)}}class Child extends Base{${method(derived)}}`;
    expect(evaluated(arms + `new Child().f(${fresh},uint8(2));`)).toBe(small);
  }
});

test('repeated occurrences join, including when the marker order changes', () => {
  const arms = group.replace('t:T', 't:T,u:T');
  for (const args of ['uint8(1),uint16(2)', 'uint16(2),uint8(1)']) {
    expect(evaluated(arms + `f(${fresh},${args});`)).toBe('uint.<16> | uint.<8>/300');
    expect(evaluated(arms + `const q:any=f;q(${typed},${args});`)).toBe('uint.<16> | uint.<8>/44');
  }
  expect(evaluated(group + `f(${fresh},2);`)).toBe('number/300');
});

test('one source site can receive different domains, and exact source digits reach the chosen width', () => {
  expect(evaluated(group + `const a=f(${fresh},uint8(1));a+"/"+f(${fresh},uint16(2));`)).toBe(small + '/uint.<16>/300');
  expect(evaluated(group + 'f(Composite({x:9007199254740993}),uint64(2));')).toBe('uint.<64>/9007199254740993');
  expect(evaluated(types + 'function f<T:type>(k:Composite.<{x:T}>,t:T){return k;}' + other
    + `String(f(${fresh},uint8(2))===Composite.<{x:uint8}>({x:44}));`)).toBe('true');
});

test('a losing or overwritten source has no vote on the binding', () => {
  expect(evaluated(group + `let log="";
    const out=f(t:(log+="A",uint16(7)),t:(log+="B",uint8(2)),k:(log+="K",${fresh}));out+"/"+log;`)).toBe(small + '/ABK');
  expect(evaluated(types + generic + fallback + `f(${fresh},uint8(2));`)).toBe('catch');
  expect(evaluated(types + generic + fallback + `f(${typed},uint16(2));`)).toBe('catch');
  expect(evaluated(types + generic + fallback + `f(${typed},uint8(2));`)).toBe(small);
});

test('concrete specificity breaks a tie only after construction is independently established', () => {
  const arms = types + generic + 'function f(k:K,t:uint8){return "fixed";}';
  expect(observeScript(arms + `f(${fresh},uint8(2));`)).toMatchObject(refused);
  expect(evaluated(arms + `f(${typed},uint8(2));`)).toBe('fixed');
  expect(observeScript(arms.replace('k:K', 'k:W') + `f(${fresh},uint8(2));`)).toMatchObject(refused);
});

test('several variables and recursive data positions close independently', () => {
  expect(evaluated(types + 'function f<T:type,U:type>(k:Composite.<{x:T,y:U}>,t:T,u:U){return String(k.x)+"/"+String(k.y);}'
    + other + 'f(Composite({x:300,y:400}),uint8(2),uint16(2));')).toBe('44/400');
  expect(evaluated(types + 'function f<T:type>(k:Composite.<{x:{y:T}}>,t:T){return String(k.x.y);}'
    + other + 'f(Composite({x:{y:300}}),uint8(2));')).toBe('44');
});

test('fixed positions beside an omitted default or a trailing rest supply evidence', () => {
  expect(evaluated(group.replace('t:T', 't:T,z:number=2') + `f(k:${fresh},t:uint8(2));`)).toBe(small);
  expect(evaluated(group.replace('t:T', 't:T,...s:[].<boolean>') + `f(${fresh},uint8(2),true);`)).toBe(small);
  expect(evaluated(group.replace('t:T', 't:T,ref ...u:[].<uint8>') + `
    let v:uint8=1;function r(ref ...u:[].<uint8>){return f(${typed},uint8(2),...u);}r(ref v);`)).toBe(small);
});

test('an invariant borrow supplies its location type, even at an erased call', () => {
  const arms = group.replace('t:T', 'ref t:T');
  expect(evaluated(arms + `let x:uint8=3;f(${fresh},ref x);`)).toBe(small);
  expect(evaluated(arms + `let x:uint8|uint16=uint8(2);const q:any=f;q(${typed},ref x);`)).toBe('uint.<16> | uint.<8>/44');
  expect(observeScript(arms + `let x:uint16=2;f(${typed},ref x);`)).toMatchObject(refused);
  expect(evaluated(arms.replace('ref t:T', 'ref t:T,u:T').replace(other, fallback)
    + `let x:uint8=2;const q:any=f;q(${typed},ref x,uint16(2));`)).toBe('catch');
});

test('inference leaves liveness checks in place after a later argument invalidates the borrow', () => {
  const arms = group.replace('t:T', 'ref t:T,b:number').replace('return String(T)', '++n;return String(T)');
  expect(evaluated(arms + `let n=0;let a:[].<uint8>=[3];let out="";
    try{out=f(${fresh},ref a[0],(a.reserve(64),1));}catch(e){out=e.name;}out+"/"+n;`)).toBe('TypeError/0');
});

test('structural evidence comes from an established argument, and takes precedence over a closed default', () => {
  const arms = types + explicit + other;
  expect(evaluated(arms + `f(${typed},"ok");`)).toBe(small);
  expect(observeScript(arms + `f(${fresh},"ok");`)).toMatchObject(refused);
  expect(evaluated(arms.replace('T:type', 'T:type=uint16') + `const a=f(${fresh},"ok");a+"/"+f(${typed},"ok");`))
    .toBe('uint.<16>/300/' + small);
  expect(evaluated(arms.replace('t:string', 't:Composite.<{x:T}>') + `f(${fresh},${typed});`)).toBe(small);
});

test('data properties and array elements support nested inference without invoking getters', () => {
  for (const tag of ['t:T', 't:string']) {
    const marker = tag === 't:T' ? 'uint8(2)' : '"ok"';
    const arm = explicit.replace('Composite.<{x:T}>', '{x:T}').replace('t:string', tag);
    expect(evaluated(types + arm + other + `f({x:uint8(3)},${marker});`)).toBe('uint.<8>/3');
    expect(evaluated(types + arm + fallback + `let n=0;const q:any=f;
      const r=q({get x(){n++;return uint8(1);}},${marker});r+"/"+n;`)).toBe('catch/0');
    expect(evaluated(types + `function f<T:type>(k:[].<T>,${tag}){return String(k[0]);}` + other
      + `const a:[].<uint8>=[3];f(a,${marker});`)).toBe('3');
  }
});

test('a result uses the same binding in declared and published inferred returns', () => {
  for (const annotation of [':T', '']) {
    const arms = types + `function f<T:type>(k:Composite.<{x:T}>,t:T)${annotation}{return t;}` + other;
    expect(evaluated(arms + `const x:uint8=f(${fresh},uint8(2));String(x);`)).toBe('2');
    expect(observeScript(arms + `const x:boolean=f(${fresh},uint8(2));`)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  }
});

const classes = types + 'class A{}class B extends A{}';
const wide = 'function p<T:type>(v:A,k:Composite.<{x:T}>,t:T):string{return "s";}';
const specific = 'function p(v:B,k:K,t:uint8):boolean{return true;}';
const second = 'function p<U:type>(v:B,k:Composite.<{x:U}>,t:U):boolean{return true;}';
const conflict = { bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } };

test.each([false, true])('a change of winner preserves the broader result (reverse %s)', (reverse) => {
  for (const [a, b] of [[wide, specific], [wide, second],
    [wide.replace('string{return "s"', 'T{return t'), specific],
    [wide.replace('string{return "s"', 'Composite.<{x:T}>{return k'), specific],
    [wide.replace('t:T', 't:string'), second.replace('t:U', 't:string')],
    [wide.replace('Composite.<{x:T}>', '{x:T}'), second.replace('Composite.<{x:U}>', '{x:U}')],
    [wide.replace('Composite.<{x:T}>', '[].<T>'), second.replace('Composite.<{x:U}>', '[].<U>')]]) {
    expect(observeScript(classes + (reverse ? b + a : a + b))).toMatchObject(conflict);
  }
});

test('disjoint, empty and covariant companions remain valid', () => {
  for (const arms of [wide + specific.replace('k:K', 'k:W'),
    wide + second.replace('boolean{return true', 'string{return "ok"'),
    wide.replace('string{return "s"', 'T{return t') + second.replace('boolean{return true', 'U{return t'),
    wide.replace('Composite.<{x:T}>', '{x:T,s:never}') + second.replace('Composite.<{x:U}>', '{x:U,s:never}')]) {
    expect(evaluated(classes + arms + '"ok";')).toBe('ok');
  }
});

test('an inherited overload cannot invalidate the inherited result at a witnessed call', () => {
  for (const arm of [specific, second]) {
    expect(observeScript(classes + `class Base{${wide.replace('function ', '')}}class Child extends Base{${arm.replace('function ', '')}}`))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-inherited-contract' } });
  }
});

test('module checking catches a displaced generic result before either body runs', async () => {
  expect(await observeModuleGraph({
    api: classes + wide + second + 'export {p};', main: 'import {p} from "api";export const q=p;',
  })).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-overload-declaration' } });
});

test('a re-exported overload retains the declaring type environment', async () => {
  expect(await observeModuleGraph({
    api: types + generic + other + 'export {f};', bridge: 'export {f} from "api";',
    main: `import {f} from "bridge";if(f(${fresh},uint8(2))!=="${small}")throw Error("wrong binding");`,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['api', 'bridge', 'main'] });
});

// #sec-computed-constraints. A declared result fixes the whole scalar
// domain before any proposed creation supplies an argument.
const bounded = 'function f<T:type extends uint8>(k:Composite.<{x:T}>,tag:string):T{seen=String(T);return k.x;}';
const rival = 'function f(k:Composite.<{x:uint16}>,tag:boolean):boolean{return false;}';
const boundedGroup = 'let seen="";' + bounded + rival;
const readResult = (args: string, domain = 'uint8') => `const y:${domain}=f(${args});seen+"/"+y;`;
const readSmall = readResult(`${fresh},"ok"`);

for (const [form, input] of [['fresh', fresh], ['applied', typed], ['stored', 'stored']]) {
  test.each([false, true])('a constrained result fixes a ' + form + ' key (reverse %s)', (reverse) => {
    const declarations = reverse ? rival + bounded : bounded + rival;
    const script = 'let seen="";' + declarations + (form === 'stored' ? `const stored=${typed};` : '');
    expect(evaluated(script + readResult(`${input},"ok"`))).toBe(small);
    expect(evaluated(script + readResult(`tag:"ok",k:${input}`))).toBe(small);
  });
}

test.each([
  ['uint.<24>', '16777217', 'uint.<24>/1'],
  ['uint64', '9007199254740993', 'uint.<64>/9007199254740993'],
  ['int8', '255', 'int.<8>/-1'],
  ['float16', '1.5', 'float16/1.5'],
  ['float32', '16777217', 'float32/16777216'],
  ['float64', '1.5', 'float64/1.5'],
  ['number', '300', 'number/300'],
  ['string', '"abc"', 'string/abc'],
  ['boolean', 'true', 'boolean/true'],
  ['bigint', '2n', 'bigint/2'],
])('the declaration and the body agree on %s', (domain, value, expected) => {
  const declarations = boundedGroup.replace('extends uint8', 'extends ' + domain);
  expect(evaluated(declarations + readResult(`Composite({x:${value}}),"ok"`, domain))).toBe(expected);
});

test('aliases, a default and a separate type parameter preserve the result binding', () => {
  expect(evaluated('type A=uint8;' + boundedGroup.replace('extends uint8', 'extends A') + readSmall)).toBe(small);
  expect(evaluated(boundedGroup.replace('extends uint8', 'extends uint8=uint8') + readSmall)).toBe(small);
  const pair = boundedGroup.replace('extends uint8', 'extends uint8,U:type').replace('x:T', 'x:T,z:U').replace('tag:string', 'tag:U');
  expect(evaluated(pair + readSmall.replace('x:300', 'x:300,z:"other"'))).toBe(small);
});

test('the result context is independent of the input site and the specific caller', () => {
  expect(evaluated(boundedGroup + `function read():uint8{return f(${fresh},"ok");}String(read());`)).toBe('44');
  expect(evaluated(boundedGroup + `let a:uint8;a=f(${fresh},"ok");String(a);`)).toBe('44');
  const method = 'let seen="";class C{' + (bounded + rival).replaceAll('function f', 'f') + '}const obj=new C();';
  expect(evaluated(method + readSmall.replace('=f(', '=obj.f('))).toBe(small);
});

test('the bound alone, an inferred return and an incompatible expectation cannot direct construction', () => {
  expect(observeScript(boundedGroup + `f(${fresh},"ok");`)).toMatchObject(refused);
  expect(observeScript(boundedGroup.replace('):T{', '){') + readSmall)).toMatchObject(refused);
  expect(observeScript(boundedGroup.replace('extends uint8', 'extends uint16') + readSmall)).toMatchObject(refused);
  expect(observeScript(boundedGroup + readResult(`${fresh},"ok"`, 'uint16'))).toMatchObject(refused);
  expect(observeScript(boundedGroup + readResult(`${fresh},"ok"`, 'uint8|uint16'))).toMatchObject(refused);
  expect(observeScript(boundedGroup.replace('extends uint8', 'extends string')
    + readResult('Composite({x:"v"}),"ok"', '"v"'))).toMatchObject(refused);
});

test('existing keys retain their representation even under an exact result', () => {
  expect(observeScript(boundedGroup + `const stored=${fresh};` + readResult('stored,"ok"'))).toMatchObject(refused);
  expect(observeScript(boundedGroup + readResult('Composite.<{x:uint16}>({x:300}),"ok"'))).toMatchObject(refused);
  expect(observeScript(boundedGroup + readSmall.replace('x:300', '(x:uint8):300')))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('a direct scalar occurrence still checks its own literal and fixed domain', () => {
  const paired = boundedGroup.replace('tag:string', 'tag:T');
  expect(evaluated(paired + readResult(`${fresh},2`))).toBe(small);
  for (const arg of ['300', 'uint16(2)']) {
    expect(observeScript(paired + readResult(`${fresh},${arg}`))).toMatchObject(refused);
  }
});

test('invariant storage must agree with the result even when its current value fits', () => {
  const borrowing = boundedGroup.replace('tag:string', 'ref tag:T');
  expect(evaluated(borrowing + 'let v:uint8=3;' + readResult(`${fresh},ref v`))).toBe(small);
  expect(observeScript(borrowing + 'let v:uint16=3;' + readResult(`${fresh},ref v`))).toMatchObject(refused);
  const words = borrowing.replace('extends uint8', 'extends string');
  const use = readResult('Composite({x:"ok"}),ref word', 'string');
  expect(evaluated(words + 'let word:string="ok";' + use)).toBe('string/ok');
  expect(observeScript(words + 'let word:"ok"="ok";' + use)).toMatchObject(refused);
});

test('a fixed result cannot revive a borrow invalidated by a later argument', () => {
  const script = boundedGroup.replace('tag:string', 'ref a:uint8,tag:string');
  expect(evaluated(script + `let ar:[].<uint8>=[1];try{
    const y:uint8=f(${fresh},ref ar[0],(ar.reserve(64),"ok"));
  }catch(e){seen+=e.name;}seen;`)).toBe('TypeError');
});

test('closed and executable specialization predicates keep their own checks', () => {
  const guarded = (clause: string) => boundedGroup.replace('):T{', `):T where ${clause} {`);
  expect(evaluated(guarded('T===uint8') + readSmall)).toBe(small);
  expect(observeScript(guarded('T===uint16') + readSmall)).toMatchObject(refused);
  expect(evaluated(guarded('T===uint16').replace(rival, 'function f(k,tag):uint8{return 3;}')
    + readResult(`${typed},"ok"`))).toBe('/3');
  expect(evaluated(guarded('Reflect.isAssignable(T,uint8)') + readSmall)).toBe(small);
  expect(observeScript(guarded('Reflect.isAssignable(T,uint16)') + readSmall)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-where-unsatisfied' } });
  expect(evaluated(`${guarded('Reflect.isAssignable(T,uint16)')}const g:any=f;try{g(${typed},"ok");}catch(e){seen+=e.name;}seen;`)).toBe('TypeError');
});

test('the original group is available through an earlier copy and unavailable after replacement', () => {
  const replace = 'globalThis.f=(k,tag)=>uint8(k.x===300?7:5);';
  expect(evaluated(boundedGroup + 'const g=f;' + replace + readSmall.replace('=f(', '=g('))).toBe(small);
  expect(evaluated(boundedGroup + replace + readSmall)).toBe('/7');
  expect(evaluated(boundedGroup + 'const g:any=f;' + readResult(`${typed},"ok"`).replace('=f(', '=g('))).toBe(small);
  expect(observeScript(boundedGroup + 'const g:any=f;' + readSmall.replace('=f(', '=g(')))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('a re-export keeps the producer’s result parameter and bound', async () => {
  expect(await observeModuleGraph({
    api: boundedGroup + 'export {f};',
    bridge: 'export {f} from "api";',
    main: `import {f} from "bridge";const y:uint8=f(${fresh},"ok");if(y!==44)throw Error("wrong width");`,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['api', 'bridge', 'main'] });
});

test.each([false, true])('a guarded key cannot rescue an independent reference conflict (reverse %s)', (reverse) => {
  const read = 'function read<T:type extends string>(k:Composite.<{x:T}>,ref v:T):T{return k.x;}';
  const otherWidth = 'function read(k:Composite.<{x:uint16}>,v:boolean):boolean{return false;}';
  const possible = 'function read(k:Composite,ref v:"ok"|"no"):string{return "fallback";}';
  const pair = (arm: string) => reverse ? arm + read : read + arm;
  const slot = 'let v:"ok"|"no"="ok";';
  const use = 'const y:string=read(Composite({x:"ok"}),ref v);String(y);';
  expect(observeScript(pair(otherWidth) + slot + use)).toMatchObject(refused);
  expect(evaluated(pair(otherWidth) + 'let v:string="ok";' + use)).toBe('ok');
  expect(evaluated(pair(possible) + slot + use)).toBe('fallback');
  expect(observeScript(pair(otherWidth) + 'const q:any=read;' + slot + use.replace('=read(Composite(', '=q(Composite.<{x:string}>(')))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

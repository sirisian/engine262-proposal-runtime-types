import { expect, test } from 'vitest';
import { evaluated, expectThrown, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-computed-constraints, #sec-resolveoverload, #sec-reference-parameters-and-arguments.
// Observe the binding itself. A scalar's value can look identical at several widths.
const f = 'function f<T:type extends uint8>(x:T){return String(T)+"/"+String(Reflect.typeOf(x));}';
const other = 'function f(x:boolean){return "bool";}';
const fallback = 'function f(x){return "catch";}';
const erased = 'const q:any=f;';
const tag = '2/uint.<8>';
const early = { bodyEntered: false, errorClass: 'StaticTypeError' };

for (const [label, extra] of [['single', ''], ['overloaded', other], ['reversed', other]]) {
  const arms = label === 'reversed' ? other + f : f + extra;

  test(`${label} direct values retain their admitted literal and domain`, () => {
    for (const argument of ['2', 'uint8(2)', '(2 := uint8)', 'uint8(258)']) {
      expect(evaluated(arms + `f(${argument});`)).toBe(tag);
      expect(evaluated(arms + erased + `q(${argument});`)).toBe(tag);
    }
    expect(evaluated(arms + 'const x:uint8=2;f(x);')).toBe(tag);
    expect(evaluated(arms + 'f(1+1);')).toBe(tag);
    expect(evaluated(arms + 'f.<uint8>(uint8(2));')).toBe('uint.<8>/uint.<8>');
  });

  test(`${label} an unknown value keeps its runtime binding across activations`, () => {
    expect(evaluated(arms + 'function g(x:uint8){return f(x);}g(2)+" "+g(3);')).toBe(tag + ' 3/uint.<8>');
    expect(evaluated(arms + 'function g(x:any){return f(x);}g(uint8(2))+" "+g(uint8(3));')).toBe(tag + ' 3/uint.<8>');
  });

  test(`${label} a bound cannot wrap or retype an established value`, () => {
    for (const bad of ['256', '-1', 'uint16(2)']) {
      expect(observeScript(arms + `f(${bad});`)).toMatchObject(early);
      expectThrown(arms + erased + `q(${bad});`, label === 'single' ? 'not assignable' : 'no overload');
    }
  });
}

test('failure of a constraint leaves the ordinary fallback eligible', () => {
  for (const arms of [f + fallback, fallback + f]) {
    expect(evaluated(arms + 'f(256)+"/"+f(uint16(2))+"/"+f(uint8(2));')).toBe('catch/catch/' + tag);
    expect(evaluated(arms + erased + 'q(256)+"/"+q(uint16(2))+"/"+q(uint8(2));')).toBe('catch/catch/' + tag);
  }
});

test('constraint evidence follows the surviving named occurrence in source order', () => {
  for (const call of ['f', 'const q:any=f;const out=q']) {
    const begin = call === 'f' ? 'const out=f' : call;
    expect(evaluated(f + fallback + `let log="";${begin}(x:(log+="a",uint16(5)),x:(log+="b",uint8(2)));out+"/"+log;`)).toBe(tag + '/ab');
  }
});

test('repeated constrained arguments join after admission at each occurrence', () => {
  const pair = f.replace('x:T', 'x:T,y:T');
  for (const arms of [pair, pair + 'function f(x,y){return "catch";}']) {
    for (const args of ['1,2', 'uint8(2),uint8(1)', '1,uint8(2)']) {
      expect(evaluated(arms + `f(${args});`)).toBe('1 | 2/uint.<8>');
      expect(evaluated(arms + erased + `q(${args});`)).toBe('1 | 2/uint.<8>');
    }
  }
  expect(evaluated(pair + 'function g(y:uint8){return f(1,y);}g(2);')).toBe('1 | 2/uint.<8>');
});

test('a pending direct argument blocks the type default and binds after evaluation', () => {
  const arms = f.replace('extends uint8', 'extends uint8=uint8');
  expect(evaluated(arms + 'function g(x:uint8){return f(x);}g(2)+" "+g(3);')).toBe(tag + ' 3/uint.<8>');
});

test('late string and Boolean evidence does not publish the whole parameter domain', () => {
  for (const [domain, args, result] of [['string', '"a","b"', "'a'/'b'"], ['boolean', 'true,false', 'true/false']]) {
    expect(evaluated(`function f<T:type extends ${domain}>(x:T){return String(T);}
      function g(a:${domain},b:${domain}){return f(a)+"/"+f(b);}g(${args});`)).toBe(result);
  }
});

const simple = 'function f<T:type>(k:Composite.<{x:T}>,t:T){return String(T)+"/"+String(k.x);}';
const width = 'function f(k:Composite.<{x:uint16}>,t:boolean){return "wide";}';
const big = 'Composite.<{x:uint16}>({x:300})';
const small = 'Composite.<{x:uint8}>({x:300})';

test('an established nested field cannot widen a direct binding', () => {
  for (const arms of [simple, simple + width, width + simple]) {
    expect(observeScript(arms + `f(${big},uint8(2));`)).toMatchObject(early);
    expect(observeScript(arms + `f(t:uint8(2),k:${big});`)).toMatchObject(early);
    expect(evaluated(arms + `f(${small},uint8(2));`)).toBe('uint.<8>/44');
    expect(evaluated(arms + 'f(Composite({x:300}),uint8(2));')).toBe('uint.<8>/44');
  }
  expectThrown(simple + erased + `q(${big},uint8(2));`, 'not assignable');
});

test('direct evidence takes priority in both parameter orders and all structural positions', () => {
  const data = 'function f<T:type>(k:{x:T},t:T){return String(T);}';
  expect(observeScript(data + 'f({x:uint16(3)},uint8(2));')).toMatchObject(early);
  expect(observeScript(data.replace('k:{x:T},t:T', 't:T,k:{x:T}') + 'f(uint8(2),{x:uint16(3)});')).toMatchObject(early);
  expect(observeScript(data.replace('{x:T}', '[].<T>') + 'const a:[].<uint16>=[3];f(a,uint8(2));')).toMatchObject(early);
  expect(evaluated(data.replace('k:{x:T},t:T', 'k:{x:T}') + 'f({x:uint16(3)});')).toBe('uint.<16>');
});

test('nested positions still infer missing parameters and check subtypes', () => {
  expect(evaluated('function f<T:type,U:type>(k:{x:T,y:U},t:T){return String(T)+"/"+String(U);}'
    + 'f({x:uint8(2),y:uint16(300)},uint8(2));')).toBe('uint.<8>/uint.<16>');
  expect(evaluated('class A{}class B extends A{}function f<T:type>(k:{readonly x:T},t:T){return String(T===A);}'
    + 'f({x:new B()},new A());')).toBe('true');
});

test('all direct positions still contribute to the join', () => {
  expect(evaluated('function f<T:type>(k:{readonly x:T},a:T,b:T){return String(T);}'
    + 'f({x:uint16(3)},uint8(2),uint16(3));')).toBe('uint.<16> | uint.<8>');
});

test('an existing key cannot be retyped to a constrained singleton', () => {
  const constrained = simple.replace('T:type', 'T:type extends uint8');
  for (const arms of [constrained, constrained + width]) {
    expect(observeScript(arms + `f(${small},uint8(2));`)).toMatchObject(early);
    expect(evaluated(arms + `f.<uint8>(${small},uint8(2));`)).toBe('uint.<8>/44');
  }
  expect(evaluated(constrained + 'function f(k,t){return "fallback";}' + `f(${small},uint8(2));`)).toBe('fallback');
});

test('by-value decay and invariant borrowing use different evidence', () => {
  const byRef = f.replace('x:T', 'ref x:T');
  for (const extra of ['', other]) {
    const script = 'let x:uint8=2;' + extra;
    expect(evaluated(byRef + script + 'f(ref x);')).toBe('uint.<8>/uint.<8>');
    expect(evaluated(byRef + script + erased + 'q(ref x);')).toBe('uint.<8>/uint.<8>');
    expect(evaluated(f + script + 'f(ref x);')).toBe(tag);
    expect(evaluated(f + script + erased + 'q(ref x);')).toBe(tag);
  }
});

test('the location at erased entry supplies the invariant union and preserves write-through', () => {
  expect(evaluated('function f<T:type>(ref x:T){return String(T);}let x:uint8|uint16=uint8(2);'
    + erased + 'q(ref x);')).toBe('uint.<16> | uint.<8>');
  expect(evaluated('function f<T:type>(ref x:T,y:T){x=y;return String(T);}let x:uint8=2;'
    + erased + 'q(ref x,uint8(3))+"/"+String(x);')).toBe('uint.<8>/3');
});

test('borrow inference cannot bypass a constraint or revive an invalidated element', () => {
  expectThrown(f.replace('x:T', 'ref x:T') + 'let a:uint16=2;' + erased + 'q(ref a);', 'not assignable');
  expect(evaluated('let n=0;function f<T:type extends uint8>(ref x:T,y:number){++n;return String(T);}'
    + 'let a:[].<uint8>=[2];' + erased + 'let v="";try{v=q(ref a[0],(a.reserve(100),1));}catch(e){v=e.name;}v+"/"+String(n);'))
    .toBe('TypeError/0');
});

test('a module consumer checks the direct binding before either body runs', async () => {
  expect(await observeModuleGraph({ api: simple + 'export {f};', main: `import {f} from "api";f(${big},uint8(2));` }))
    .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-assignability' } });
});

test('the context fixes the declared result before constrained direct inference', () => {
  const first = 'function f<T:type extends uint8>(x:T):T{log+=String(T);return x;}';
  const second = 'function f(x:boolean):boolean{return x;}';
  for (const arms of [first, first + second, second + first]) {
    for (const arg of ['2', 'uint8(2)']) {
      expect(evaluated(arms + `let log="";const y:uint8=f(${arg});log;`)).toBe('uint.<8>');
    }
  }
});

test('an independent result type can determine a fresh shape after placement', () => {
  const read = 'function f(k:Composite.<{x:uint16}>,s:boolean):boolean{return false;}';
  const generic = 'function f<T:type>(k:Composite.<{x:T}>,s:string):T{return k.x;}';
  for (const arms of [generic, generic + read, read + generic]) {
    expect(evaluated(arms + 'const y:uint8=f(Composite({x:300}),"ok");String(y);')).toBe('44');
    expect(observeScript(arms + `const y:uint8=f(${big},"ok");`)).toMatchObject(early);
  }
});

test('wide literal types keep exact integer digits through inference and display', () => {
  const wide = 'function f<T:type extends uint64>(x:T){return String(T)+"/"+String(x)+"/"+String(x is T);}';
  const n = '9007199254740993';
  for (const arms of [wide, wide + other]) {
    expect(evaluated(arms + `f(${n});`)).toBe(n + '/' + n + '/true');
    expect(evaluated(arms + `f(uint64(${n}));`)).toBe(n + '/' + n + '/true');
    expect(evaluated(arms + erased + `q(uint64(${n}));`)).toBe(n + '/' + n + '/true');
    expect(evaluated(arms + erased + `q(${n});`)).toBe('9007199254740992/9007199254740992/true');
  }
});

test('known bad contributions stay decisive beside an unknown value', () => {
  const pair = f.replace('x:T', 'x:T,y:T');
  const second = 'function f(x:boolean,y:boolean){return "other";}';
  for (const args of ['n,256', '256,n', 'n,uint16(2)', 'uint16(2),n']) {
    const run = `function g(n:uint8){return f(${args});}g(2);`;
    for (const extra of ['', second]) expect(observeScript(pair + extra + run)).toMatchObject(early);
    expect(evaluated(pair + 'function f(x,y){return "catch";}' + run)).toBe('catch');
  }
  const siblings = f.replace('x:T', 'x:T,t:string') + 'function f(x:boolean,t:number){return "other";}';
  expect(observeScript(siblings + 'function g(n:uint8){return f(n,false);}g(2);')).toMatchObject(early);
});

test('a checked Number stays fixed through a fallback with no numeric annotation', () => {
  const typed = 'function f<T:type extends uint8>(x:T):string{return String(T);}';
  const loose = 'function f(x):boolean{return true;}';
  for (const arms of [typed + loose, loose + typed]) {
    expect(evaluated(arms + 'const x:number=2;const output=f(x);String(output);')).toBe('true');
    expect(evaluated(arms + 'function g(n:number){const out=f(n);return String(out);}g(2);')).toBe('true');
    expect(evaluated(arms + 'const n:number=2;const q:any=f;q(n);')).toBe('2');
    expect(evaluated(arms + 'f((1,2));')).toBe('2');
  }
});

test('inherited arms and forwarding preserve scalar evidence with one getter read', () => {
  const api = 'class A{f<T:type extends uint8>(x:T){return String(T);}}class B extends A{f(x:boolean){return "bool";}}';
  expect(evaluated(api + 'const b=new B();const e:any=b;b.f(2)+"/"+e.f(uint8(2));')).toBe('2/2');
  for (const extra of ['', other]) {
    expect(evaluated(f + extra + 'let reads=0;let o={get x():uint8 {++reads;return 2;}};f(o.x)+"/"+String(reads);')).toBe(tag + '/1');
    expect(evaluated(f + extra + 'function g<T:type extends uint8>(v:T){return f(v);}g(2);')).toBe(tag);
  }
});

test('scalar base and exact value agree for folded and rounded inputs', () => {
  for (const extra of ['', other]) {
    expect(evaluated(f + extra + 'const n=1+1;f(n);')).toBe(tag);
    expect(evaluated(f.replace('uint8', 'uint64') + extra + 'f(9007199254740992+1);')).toBe('9007199254740993/uint.<64>');
    expect(evaluated(f.replace('uint8', 'float32') + extra + 'f(16777217);')).toBe('16777216/float32');
    expect(evaluated(f.replace('uint8', 'bigint') + extra + 'f(2n);')).toBe('2n/bigint');
  }
});

test('a direct invariant location fixes the domain for a value sibling in either order', () => {
  for (const bound of ['', ' extends uint8']) {
    const first = `function f<T:type${bound}>(ref x:T,y:T){x=y;return String(T);}`;
    const reverse = first.replace('ref x:T,y:T', 'y:T,ref x:T');
    for (const [decl, args] of [[first, 'ref x,3'], [reverse, '3,ref x'], [first, 'ref x,y:3']]) {
      const call = decl + 'let x:uint8=2;';
      expect(evaluated(call + `f(${args})+"/"+String(x);`)).toBe('uint.<8>/3');
      expect(evaluated(call + erased + `q(${args})+"/"+String(x);`)).toBe('uint.<8>/3');
    }
    for (const bad of ['uint16(2)', '256', 'false']) {
      const setup = first + 'let x:uint8=2;';
      expect(observeScript(setup + `f(ref x,${bad});`)).toMatchObject(early);
      const loose = 'function f(x,y){return "fallback";}';
      expect(evaluated(setup + loose + `f(ref x,${bad})+"/"+String(x);`)).toBe('fallback/2');
      expect(evaluated(setup + loose + erased + `q(ref x,${bad})+"/"+String(x);`)).toBe('fallback/2');
    }
  }
});

test('two incompatible locations cannot infer a writable union', () => {
  const pair = 'function f<T:type>(ref x:T,ref y:T){return String(T);}';
  const args = 'let x:uint8=2;let y:uint16=2;';
  expect(observeScript(pair + args + 'f(ref x,ref y);')).toMatchObject(early);
  expectThrown(pair + args + erased + 'q(ref x,ref y);', 'same storage type');
  const grouped = pair + 'function f(x,y){return "fallback";}';
  expect(evaluated(grouped + args + 'f(ref x,ref y);')).toBe('fallback');
  expect(evaluated(grouped + args + erased + 'q(ref x,ref y);')).toBe('fallback');
});

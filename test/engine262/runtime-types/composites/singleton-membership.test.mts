import { expect, test } from 'vitest';
import { evaluated, expectThrownKind, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-canonicalizecompositevalue, #sec-compositematch, #sec-compositemembership.
// Every observation uses a new registry. Check the first result again after the hit.
for (const [literal, domain] of [['"a"', 'string'], ['2', 'number'], ['true', 'boolean'], ['2n', 'bigint'], ['NaN', 'number']]) {
  for (const tuple of [false, true]) {
    const shape = (v: string) => tuple ? `[${v}]` : `{x:${v}}`;
    const read = tuple ? '[0]' : '.x';
    const contract = `Composite.<${shape(literal)}>`;
    const bare = `const a=Composite(${shape(literal)});`;
    const typed = `const b=${contract}(${shape(literal)});`;
    for (const first of ['bare', 'typed']) {
      test(`${shape(literal)} with ${first} creation first`, () => {
        const firstKey = first === 'bare' ? 'a' : 'b';
        const before = `const t=Reflect.typeOf(${firstKey}); const m=new Map(); m.set(${firstKey}, "found");`;
        expect(evaluated((first === 'bare' ? bare + before + typed : typed + before + bare) + `
          [a===b, t===Reflect.typeOf(a), t===type Composite.<${shape(domain)}>, Reflect.typeOf(b${read})===type ${domain},
            a is ${contract}, b instanceof ${contract}, ${contract}(a)===a, m.get(${first === 'bare' ? 'b' : 'a'})].join("/");
        `)).toBe('true/true/true/true/true/true/true/found');
      });
    }
  }
}

test('a singleton annotation on the incoming string is temporary', () => {
  expect(evaluated('const s:"a"="a";const a=Composite({s});const b=Composite({s:"a"});'
    + 'String(a===b)+"/"+String(Reflect.typeOf(a.s))+"/"+String(Reflect.typeOf(s));')).toBe("true/string/'a'");
});

for (const [domain, value, other] of [['string', '"a"', '"b"'], ['bigint', '1n', '2n'], ['boolean', 'true', 'false']]) {
  test(`${domain} refinements retain their identity through an exact check`, () => {
    const types = `type A=${domain}.<{brand:"A"}>;type B=${domain}.<{brand:"B"}>; const x=A(${value});`;
    const plain = `const a=Composite([${value}]);`;
    const branded = `const b=Composite.<[${value}]>([x]);`;
    for (const order of [plain + branded, branded + plain]) {
      expect(evaluated(types + order + `
        [a!==b, b===Composite([A(${value})]), b!==Composite([B(${value})]), b!==Composite([A(${other})]),
          b is Composite.<[A]>, a is Composite.<[A]>, Reflect.typeOf(b[0])===type A].join("/");
      `)).toBe('true/true/true/true/true/false/true');
    }
  });
}

test('distinct primitive payloads cannot share a registry entry', () => {
  expect(evaluated(`
    const values=[false,true,null,undefined,1n,2n,"1","2",1,2,uint8(1),uint16(1)];
    const keys=new Set();
    for(const x of values){keys.add(Composite({x}));keys.add(Composite([x]));}
    String(keys.size);
  `)).toBe('24');
});

test('canonical positive zero is tested after storage, including in a typed float', () => {
  for (const [a, b] of [['-0', '0'], ['0', '-0']]) {
    expect(evaluated(`
      const n=Composite([${a},float32(${a})]);const p=Composite([${b},float32(${b})]);
      [n===p, Object.is(n[0],0), Object.is(p[1],float32(0)), n is Composite.<[0,float32]>,
        n is Composite.<[-0,float32]>, n is Composite.<[0,0]>].join("/");
    `)).toBe('true/true/true/true/false/false');
  }
  expectThrownKind('Composite.<{x:-0}>({x:-0});', 'TypeError');
});

test('a key can establish a view without establishing assignability of its type', () => {
  expect(evaluated(`
    const a=Composite.<{x:number}>({x:2});
    const v:Composite.<{x:2}> = a;
    interface R {readonly x:2;}
    interface W {x:2;}
    const r:R=a;
    [a===v, a===r, a is R, a is W, a is Composite.<{x:3}>,
      Reflect.isAssignable(type Composite.<{x:number}>,type Composite.<{x:2}>),
      Reflect.isAssignable(type Composite.<{x:2}>,type Composite.<{x:number}>)].join("/");
  `)).toBe('true/true/true/false/false/false/true');
  expect(observeScript('const a=Composite.<{x:number}>({x:3}); const v:Composite.<{x:2}> = a;'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
  expectThrownKind('const k:any=Composite({x:uint8(2)}); Composite.<{x:2}>(k);', 'TypeError');
});

test('nested records and sequences keep required presence, length, order and permissions', () => {
  expect(evaluated(`
    const a=Composite({p:Composite([Composite({x:2}),"a"])});
    const b=Composite.<{p:[{x:2},"a"]}>({p:[{x:2},"a"]});
    [a===b, a is Composite.<{p:[{x?:1|2},"a"]}>, a is Composite.<{p:[{x:3},"a"]}>,
      a.p is [{readonly x:2},"a"], a.p is [{x:2},"a"], a.p is Composite.<["a"]>,
      Composite({}) is Composite.<{x?:2}>, Composite({}) is Composite.<{x:2}>,
      Composite({a:2,b:3}) is Composite.<{[k:string]:2}>, Composite({a:2,b:2}) is Composite.<{[k:string]:2}>].join("/");
  `)).toBe('true/true/false/true/false/false/true/false/false/true');
});

test('each element is checked, even in a homogeneous run or a sequence of ordered rests', () => {
  expect(evaluated(`
    const a=Composite([2,2]); const b=Composite([2,3]); const c=Composite([1,1,2,2]);
    type Runs = Composite.<[...[].<1>,...[].<2>]>;
    [a is Composite.<[].<2>>, b is Composite.<[].<2>>, a is [].<2>, a is [2,2],
      c is Runs, Composite([1,2,1]) is Runs, Runs([1,1,2,2])===c].join("/");
  `)).toBe('true/false/false/true/true/false/true');
  expectThrownKind('function f(k:Composite.<[].<number>>){const v:Composite.<[].<2>> = k;}f(Composite([2,3]));', 'TypeError');
});

test('checking a stored key never calls a source getter twice or examines an opaque leaf', () => {
  expect(evaluated(`
    let n=0;
    const p=new Proxy({x:2},{get(){throw 1;},ownKeys(){throw 2;},getOwnPropertyDescriptor(){throw 3;}});
    const a=Composite.<{x:number,p:any}>({get x(){++n;return 2;},p});
    function f(k:Composite.<{x:2,p:{x:2}}>){return "bad";}
    function f(k:Composite.<{x:2,p:any}>){return "tag";}
    const q:any=f;
    [q(a), a is Composite.<{p:{x:2}}>, a is Composite.<{x:2}>, a.p===p, n].join("/");
  `)).toBe('tag/false/true/true/1');
});

const constrained = 'function f<T:type extends uint8>(k:Composite.<{x:T}>,t:T){return String(T)+"/"+String(k.x);}';
const fallback = 'function f(k,t){return "fallback";}';
const other = 'function f(k:Composite.<{x:uint16}>,t:boolean){return "wide";}';
const exact = 'Composite.<{x:uint8}>({x:258})';
const conflict = 'Composite.<{x:uint8}>({x:300})';
for (const arms of [constrained, constrained + other, other + constrained, constrained + fallback, fallback + constrained]) {
  test(`a direct singleton checks the stored width and wrapped value in ${arms}`, () => {
    const script = arms + 'const q:any=f;';
    expect(evaluated(script + `const k=${exact}; f(k,uint8(2))+"/"+q(k,uint8(2));`)).toBe('2/2/2/2');
    if (arms.includes(fallback)) {
      expect(evaluated(script + `f(${conflict},uint8(2))+"/"+q(${conflict},uint8(2))+"/"+q(Composite({x:uint16(2)}),uint8(2));`))
        .toBe('fallback/fallback/fallback');
    } else {
      expect(observeScript(script + `f(${conflict},uint8(2));`)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
      expectThrownKind(script + `q(${conflict},uint8(2));`, 'TypeError');
    }
  });
}

test('a pending payload is checked at each crossing without changing the direct binding', () => {
  expect(evaluated(constrained + fallback + `
    function run(v:number,t:uint8){const k=Composite.<{x:uint8}>({x:v});return f(k,t);}
    run(2,uint8(2))+"/"+run(3,uint8(2));
  `)).toBe('2/2/fallback');
  const check = 'function g(k:Composite.<{x:number}>){const x:Composite.<{x:2}> = k;return x===k;}';
  expect(evaluated(check + 'String(g(Composite({x:2})));')).toBe('true');
  expectThrownKind(check + 'g(Composite({x:3}));', 'TypeError');
});

test('a matched exact contract wins over its domain in either order', () => {
  const two = 'function f(k:Composite.<{x:2}>){return "two";}';
  for (const base of ['Composite.<{x:number}>', 'Composite', 'any']) {
    const broad = `function f(k:${base}){return "other";}`;
    for (const group of [two + broad, broad + two]) {
      expect(evaluated(group + `
        const q:any=f;
        function run(n:number){const k=Composite.<{x:number}>({x:n});const a:any=k;return [f(k),f(a),q(k)].join("/");}
        run(2)+"/"+run(3);
      `)).toBe('two/two/two/other/other/other');
    }
  }
});

test('incomparable matching contracts stay ambiguous', () => {
  expectThrownKind(`
    function f(k:Composite.<{x:2,y:number}>){return 1;}
    function f(k:Composite.<{x:number,y:2}>){return 2;}
    const q:any=f; q(Composite({x:2,y:2}));
  `, 'TypeError');
});

test('no singleton test can narrow a borrowed slot or revive a stale one', () => {
  expect(observeScript('let a:Composite.<{x:number}> = Composite({x:2});function f(ref k:Composite.<{x:2}>){return "x";}f(ref a);'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_REFERENCE_ARGUMENT' } });
  expect(evaluated(`
    let n=0;function f(k:Composite.<{x:2}>,a:number){++n;return "tag";}function f(k,a){++n;return "none";}
    let a:[].<Composite.<{x:number}>>=[Composite({x:2})];const q:any=f;let v="";
    try{v=q(ref a[0],(a.reserve(100),1));}catch(e){v=e.name;}v+"/"+String(n);
  `)).toBe('TypeError/0');
});

for (const first of ['bare', 'typed']) {
  test(`modules share the canonical key with ${first} first`, async () => {
    const bare = 'import {a} from "bare";';
    const typed = 'import {b} from "typed";';
    expect(await observeModuleGraph({
      bare: 'export const a=Composite({x:"a"});',
      typed: 'export const b=Composite.<{x:"a"}>({x:"a"});',
      main: (first === 'bare' ? bare + typed : typed + bare)
        + 'if(a!==b || Reflect.typeOf(a)!==(type Composite.<{x:string}>) || !(a is Composite.<{x:"a"}>))throw 1;',
    })).toMatchObject({ status: 'fulfilled', bodyEntries: [first, first === 'bare' ? 'typed' : 'bare', 'main'] });
  });
}

test('a string singleton survives erased inference exactly once', () => {
  expect(evaluated(`
    function f<T:type extends string>(k:Composite.<{x:T}>,t:T){return String(T);}
    const x:"a"="a"; const k=Composite.<{x:string}>({x}); const q:any=f;
    f(k,x)+"/"+q(k,x)+"/"+q(Composite({x}),x);
  `)).toBe("'a'/'a'/'a'");
});

test('a branded tag requires the corresponding stored domain', () => {
  expect(evaluated(`
    type A=string.<{brand:"A"}>; type B=string.<{brand:"B"}>;
    function f<T:type extends string>(k:Composite.<{x:T}>,t:T){return "yes";}
    function f(k,t){return "fb";}
    const x=A("a"); const q:any=f;
    q(Composite({x}),x)+"/"+q(Composite({x:B("a")}),x)+"/"+q(Composite({x:"a"}),x);
  `)).toBe('yes/fb/fb');
});

test('a direct wide tag keeps all digits during the payload check', () => {
  expect(evaluated(`
    function f<T:type extends uint64>(k:Composite.<{x:T}>,t:T){return String(T)+"/"+String(k.x);}
    function f(k,t){return "fb";}
    const k=Composite.<{x:uint64}>({x:9007199254740993});
    f(k,uint64(9007199254740993))+"/"+f(k,uint64(9007199254740992));
  `)).toBe('9007199254740993/9007199254740993/fb');
});

test('erased float tags test the stored zero sign', () => {
  expect(evaluated(`
    function tag<T:type extends float32>(k:Composite.<[T]>,t:T){return String(T);}
    function tag(k,t){return "fb";}
    const k=Composite([float32(-0)]); const q:any=tag;
    q(k,float32(-0))+"/"+q(k,float32(0));
  `)).toBe('fb/0');
});

test('a stored key with no declared shape needs an explicit check', () => {
  const key = 'const k=Composite({x:2});';
  expect(observeScript(key + 'const v:Composite.<{x:2}> = k;'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
  expect(evaluated(key + 'const v:Composite.<{x:2}> = Composite.<{x:2}>(k); String(v===k);')).toBe('true');
  expect(evaluated(key + `
    function h(p:Composite){
      if(p is Composite.<{x:2}>){const v:Composite.<{x:2}> = p;return String(v.x);}
      return "other";
    }
    h(k);
  `)).toBe('2');
});

test('a homogeneous source is not implicitly made a tuple', () => {
  expect(observeScript(`
    let a:Composite.<[].<number>> = Composite([3,4]);
    let b:Composite.<[...[].<number>]> = a;
  `)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('a static dictionary obligation checks every concrete field', () => {
  const check = (y: number) => `
    const Dict=Composite.<{[key:string]:number}>;
    const k=Dict({x:2,y:${y}}); const v:Composite.<{[key:string]:2}> = k; String(k===v);
  `;
  expect(evaluated(check(2))).toBe('true');
  expectThrownKind(check(3), 'TypeError');
});

test('a known incompatible stored return is rejected before evaluation', () => {
  expect(observeScript('function f():Composite.<{x:2}>{return Composite.<{x:number}>({x:3});} f();'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('a recursive shape still checks the child payload', () => {
  const check = (x: number) => `
    interface I {x:number;child?:Composite.<I>;}
    interface J {x:2;child?:Composite.<J>;}
    function h(p:Composite.<I>){const j:Composite.<J> = p;return String(p===j);}
    h(Composite({x:2,child:Composite({x:${x}})}));
  `;
  expect(evaluated(check(2))).toBe('true');
  expectThrownKind(check(3), 'TypeError');
});

test('record and tuple defaults are canonicalized like supplied fields', () => {
  expect(evaluated(`
    const v=Composite.<{x?:"a"="a"}>({});
    String(v===Composite({x:"a"}))+"/"+String(Reflect.typeOf(v.x));
  `)).toBe('true/string');
  expect(evaluated(`
    const v=Composite.<["a"="a"]>([]);
    String(v===Composite(["a"]))+"/"+String(Reflect.typeOf(v[0]));
  `)).toBe('true/string');
});

test('typed JSON shares the key built by the explicit constructor', () => {
  expect(evaluated(`
    const k=Composite.<{x:2}>({x:2});
    const b=JSON.parse.<Composite.<{x:2}>>('{"x":2}'); String(k===b);
  `)).toBe('true');
});

test('membership cannot acquire a field by constructor conversion', () => {
  expect(evaluated(`
    let n=0; class A{} class B{constructor(v:A){n++;}}
    const a=Composite({x:new A()}); const b=a is Composite.<{x:B}>; String(b)+"/"+String(n);
  `)).toBe('false/0');
});

test('constructor dispatch reads the original getter only at creation', () => {
  expect(evaluated(`
    let x=0; class M{constructor(k:Composite.<{x:2}>){x++;}constructor(k){x+=2;}}
    let n=0; const a=Composite.<{x:number}>({get x(){n++;return 2;}});
    new M(a); String(n)+"/"+String(x);
  `)).toBe('1/1');
});

test('an erased borrow can supply a copy but cannot acquire a narrower location type', () => {
  expect(evaluated(`
    let k:Composite.<{x:number}> = Composite({x:2});
    function f(k:Composite.<{x:2}>){return "data";}
    function f(ref k:Composite.<{x:2}>){return "ref";}
    const q:any=f; q(ref k);
  `)).toBe('data');
});

for (const [domain, literal] of [['string', '"a"'], ['bigint', '2n']]) {
  test(`an enumerator used as a ${domain} value parameter gives the primitive key`, () => {
    const bare = `const bare=Composite({x:${literal}});`;
    const typed = 'const typed=Composite({x:T});';
    for (const order of [bare + typed, typed + bare]) {
      expect(evaluated(`
        enum E:${domain}{A=${literal}};
        function f<T:${domain}>(x:T){
          ${order}
          const named=Composite({x:E.A});
          return [bare===typed, bare!==named, typed!==named, named is Composite.<{x:E}>,
            typed is Composite.<{x:E}>, Reflect.typeOf(typed.x)===type ${domain}].join("/");
        }
        f(E.A);
      `)).toBe('true/true/true/true/false/true');
    }
  });
}

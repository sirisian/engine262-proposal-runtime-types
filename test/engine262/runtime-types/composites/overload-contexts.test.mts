import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-contextual-types, #sec-resolveoverload, #sec-composite-arg
const types = 'type K=Composite.<{x:uint8}>;type W=Composite.<{x:uint16}>;';
const small = 'function f(k:K,t:string):string{return String(k.x);}';
const wide = 'function f(k:W,t:boolean):string{return "w"+k.x;}';
const defs = types + small + wide;
const key = 'Composite({x:300})';
const call = 'f(Composite({x:300}),"ok");';

for (const reversed of [false, true]) {
  for (const second of [wide, wide.replace('k:W', 'k:K')]) {
    const group = types + (reversed ? second + small : small + second);
    for (const source of [call, 'f(t:"ok",k:Composite({x:300}));',
      'const word:string="ok"; f(Composite({x:300}),word);']) {
      test(`an independent argument establishes the width (${reversed}, ${second}, ${source})`, () => {
        expect(evaluated(group + source)).toBe('44');
      });
    }
  }
}

test('the discriminator can come first and the selected key has the same width and identity as an explicit key', () => {
  expect(evaluated(types + `
    function f(t:string,k:K){return k;}
    function f(t:boolean,k:W){return k;}
    const a=f("ok",${key}), b=f(true,${key});
    String(a===Composite.<{x:uint8}>({x:44}))+"/"+(b===Composite.<{x:uint16}>({x:300}))
      +"/"+(Reflect.typeOf(a.x)===uint8)+"/"+(Reflect.typeOf(b.x)===uint16);
  `)).toBe('true/true/true/true');
  expect(observeScript(types + `
    function f(k:K,t:string){return k;}function f(k:W,t:boolean){return k;}
    const a=f(${key},"ok");const wrong:boolean=a.x;`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('lexical aliases, parentheses, comma and the selected branch preserve exact source digits', () => {
  expect(evaluated(types + `
    type P=Composite.<{x:uint64}>;
    function f(k:P,t:string){return String(k.x);}${wide}
    const make=Composite, again=(make), g=f;
    let n=0;
    const result=g((n++,true ? (again)({x:9007199254740993}) : Composite({x:(n++,1)})),"ok");
    result+"/"+n;`)).toBe('9007199254740993/1');
  expect(evaluated(defs + `f(true?${key}:Composite.<{x:uint8}>({x:1}),"ok");`)).toBe('44');
  expect(observeScript(defs + `f(true?${key}:Composite.<{x:uint16}>({x:1}),"ok");`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
});

test('counts, names, modes and exhausted defaults can each leave a single declaration', () => {
  for (const second of ['function f(k:W){return "short";}', 'function f(k:W,t:string,u:boolean){return "long";}',
    'function f(ref k:W,t:string){return "ref";}', 'function f(k:boolean,t:string){return "boolean";}']) {
    expect(evaluated(types + small + second + call)).toBe('44');
  }
  expect(evaluated(types + small + 'function f(k:W,u:string){return "u";}' + `f(t:"ok",k:${key});`)).toBe('44');
  expect(evaluated(types + small.replace('t:string', 't:string="ok"') + wide + `f(${key});`)).toBe('44');
});

test('declared result viability can establish a destination, inferred body results cannot', () => {
  const group = 'function f(k:K):string{return String(k.x);} function f(k:W):boolean{return k.x===300;}';
  expect(evaluated(types + group + `const n:boolean=f(${key});String(n);`)).toBe('true');
  expect(observeScript(types + group.replace(':string', '').replace(':boolean', '') + `const n:boolean=f(${key});`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
});

test('use the effective tuple position and array rest, including pinned and overwritten names', () => {
  expect(evaluated(types + `
    function f(t:string,...ks:[K,W]){return ks[0].x+"/"+ks[1].x;}
    function f(t:boolean,...ks:[].<W>){return "wide";}
    f("ok",${key},${key});`)).toBe('44/300');
  expect(evaluated(types + `
    function f(t:string,...ks:[].<K>){return String(ks[0].x);}
    function f(t:boolean,...ks:[].<W>){return "wide";}
    f(t:"ok",ks:${key});`)).toBe('44');
  expect(evaluated(defs + `
    let log="";
    const v=f(k:Composite({get x(){log+="1";return 300;}}),k:Composite({get x(){log+="2";return 7;}}),t:(log+="3","ok"));
    v+"/"+log;`)).toBe('7/123');
  expect(observeScript(defs + 'f(k:Composite({(x:uint8):300}),k:Composite({x:7}),t:"ok");'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('selected applications retain their own defaults, nested context and dictionary widths', () => {
  expect(evaluated(`
    function f(k:Composite.<{x?:uint8=3}>,t:string){return String(k.x);}
    function f(k:Composite.<{x?:uint8=4}>,t:boolean){return String(k.x);}
    f(Composite({}),"ok")+"/"+f(Composite({}),true);`)).toBe('3/4');
  expect(evaluated(types + 'function f(k:Composite.<{y:K}>,t:string){return String(k.y.x);}' + wide
    + `f(Composite({y:${key}}),"ok");`)).toBe('44');
  expect(evaluated(types + 'function f(k:Composite.<{[key:string]:uint8}>,t:string){return String(k.x);}' + wide + call)).toBe('44');
});

test('numeric admission can refute a placement, numeric preference cannot', () => {
  const group = types + small.replace('t:string', 't:uint16') + wide.replace('t:boolean', 't:uint8');
  expect(evaluated(group + `f(${key},300);`)).toBe('44');
  expect(evaluated(group + `f(${key},uint8(3));`)).toBe('w300');
  expect(observeScript(group + `f(${key},3);`)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
});

test('a conversion is retained as a possibility and only a selected conversion executes', () => {
  const start = types + 'let n=0;class A{} class D{constructor(v:A){++n;}}' + small.replace('t:string', 't:D');
  const run = `function run(v:A){return f(${key},v);} run(new A())+"/"+n;`;
  expect(evaluated(start + wide + run)).toBe('44/1');
  expect(evaluated(start + wide.replace('t:boolean', 't:A') + `
    function run(v:A){return f(${key},v);}let out="";
    try{out=run(new A());}catch(e){out=e.name;}out+"/"+n;`)).toBe('TypeError/0');
});

test('a closed location is invariant and a later argument can still invalidate the borrow', () => {
  expect(evaluated(types + `
    function f(k:K,ref t:string){t="done";return String(k.x);}
    function f(k:W,ref t:boolean){return "wide";}
    let word:string="ok";f(${key},ref word)+"/"+word;`)).toBe('44/done');
  expect(evaluated(types + `
    let n=0;let a:[].<uint8>=[7];
    function f(ref x:uint8,k:K,t:string){++n;return String(k.x);}
    function f(ref x:uint8,k:W,t:boolean){++n;return "wide";}
    let out="";try{out=f(ref a[0],${key},(a.reserve(64),"ok"));}catch(e){out=e.name;}
    String(n)+"/"+out;`)).toBe('0/TypeError');
  const ref = 'let a:[].<uint8>=[7];let ref r=a[0];';
  expect(evaluated(defs + ref + 'f(Composite({x:r}),(a.reserve(64),"ok"));')).toBe('7');
  expect(observeScript(defs + ref + 'f(Composite({get x(){return r;}},a.reserve(64)),"ok");'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('the captured callee, argument effects, getter and selected predicate run at their own boundaries', () => {
  expect(evaluated(defs + `
    let log="";
    const v=f(Composite((log+="s",{get x(){log+="x";return 300;}}),log+="a"),(log+="t","ok"));
    log+"/"+v;`)).toBe('saxt/44');
  expect(evaluated(defs + 'f(Composite({x:300},globalThis.Composite=()=>0),"ok");')).toBe('44');
  expect(evaluated(defs + `
    let seen;const real=Composite;
    globalThis.Composite=o=>{seen=String(Reflect.typeOf(o.x));return real({x:uint8(7)});};
    const v=${call}seen+"/"+v;`)).toBe('number/7');
  expect(observeScript(types + small.replace('):string', '):string where k.x===45') + wide + call))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(evaluated(types + small + wide.replace('):string', '):string where false') + call)).toBe('44');
});

test('a stored composite and a written application retain their original representation', () => {
  for (const source of ['const prior=Composite({x:300}); f(prior,"ok");', 'f(Composite.<{x:uint16}>({x:300}),"ok");']) {
    expect(observeScript(defs + source)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
  }
  expect(observeScript(defs + 'const prior=Composite({x:uint16(300)});f(Composite(prior),"ok");'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(observeScript(defs + 'let make=Composite;f(make({x:300}),"ok");')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('competing receivers keep the uncontextualized argument and catch-alls keep ordinary Number', () => {
  for (const signature of ['k:W,t:string', 'k:W,t:string|boolean', 'k:K,t:any', 'k:W,t:string,v?:string',
    'k:Composite.<{[name:string]:uint8}>,t:string']) {
    expect(observeScript(types + small + `function f(${signature}){return "wide";}` + call))
      .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
  }
  for (const signature of ['k:Composite,t:string', 'k:any,t:string', 'k,t']) {
    expect(evaluated(types + small + `function f(${signature}){return String(Reflect.typeOf(k.x));}` + call)).toBe('number');
  }
  expect(observeScript(types + `
    function f(...a:[].<K>,...b:[].<W>){return String(a.length);}
    function f(v:boolean){return "b";} f(${key});`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
});

test('a fresh source receives no rival shape from an unknown discriminator or erased callee', () => {
  expect(observeScript(defs + `const tag:any="ok";f(${key},tag);`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
  expect(observeScript(defs + `const g:any=f;g(${key},"ok");`)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(evaluated(defs + `const g:any=f;g(Composite.<{x:uint8}>({x:300}),"ok");`)).toBe('44');
});

test('enclosing generic activations, methods and constructors retain their selected contracts', () => {
  expect(evaluated(types + `
    function run<T:type>() {
      function f(k:Composite.<{x:T}>,t:string){return String(k.x);} ${wide}
      return ${call}
    }
    run.<uint8>()+"/"+run.<uint16>()+"/"+run.<uint8>();`)).toBe('44/300/44');
  expect(evaluated(types + `class A<T:type>{
    f(k:Composite.<{x:T}>,t:string){return String(k.x);}f(k:W,t:boolean){return "b";}
  }new A.<uint8>().${call}`)).toBe('44');
  expect(evaluated(types + `class A{
    constructor(k:K,t:string){this.s=String(k.x);}constructor(k:W,t:boolean){this.s="b";}
  }new A(${key},"ok").s;`)).toBe('44');
});

test('fixed tuple-composite positions establish the discriminator, mutable array storage does not', () => {
  expect(evaluated(defs + `const a=Composite.<[string]>(["ok"]);f(${key},...a);`)).toBe('44');
  for (const [setup, value] of [['Array.prototype[Symbol.iterator]=function*(){i++;yield true;};', '["ok"]'],
    ['const a:[string]=["ok"];Object.defineProperty(a,Symbol.iterator,{value:function*(){i++;yield true;}});', 'a']]) {
    expect(evaluated(defs + `
      let i=0,n=0,out="";${setup}
      try{out=f(Composite({x:(n++,300)}),...${value});}catch(e){out=e.name;}
      out+"/"+i+"/"+n;`)).toBe('TypeError/1/1');
  }
  expect(evaluated(defs + `
    let i=0,out="";const o={get t(){i++;return "ok";}};
    try{out=f(k:${key},...o);}catch(e){out=e.name;}out+"/"+i;`)).toBe('TypeError/1');
});

for (const [kind, value, item] of [['Array', '[C]', 'this[0]'], ['Object', '{k:C}', 'this.k']]) {
  test(`a final written label directs the ${kind} spread source without predicting its iterator`, () => {
    for (const [yielded, result] of [[item, '44'], ['Composite.<{x:uint8}>({x:19})', '19']]) {
      expect(evaluated(defs + `
        let i=0,n=0;
        ${kind}.prototype[Symbol.iterator]=function*(){i++;yield ${yielded};};
        const out=f(...${value.replace('C', 'Composite({x:(n++,300)})')},t:"ok");out+"/"+i+"/"+n;`))
        .toBe(result + '/1/1');
    }
  });
}

test('an overload imported through a re-export retains its parameter contexts', async () => {
  expect(await observeModuleGraph({
    api: types + small + wide + 'export {f};',
    bridge: 'export {f} from "api";',
    main: `import {f} from "bridge"; if(f(t:"ok",k:${key})!=="44")throw Error("wrong key");`,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['api', 'bridge', 'main'] });
});

test('a written positional disjoint from every rival input directs a later array element', () => {
  expect(evaluated(types + `
    function f(t:string,k:K){return String(k.x);}
    function f(t:boolean,k:W){return "wide";}
    let n=0;Array.prototype[Symbol.iterator]=function*(){n++;yield this[0];};
    const v=f("ok",...[${key}]);v+"/"+n;`)).toBe('44/1');
});

test('the spread itself supplies neither a known label nor a discriminator', () => {
  expect(evaluated(defs + `
    let count=0;
    Object.prototype[Symbol.iterator]=function*(){count++;yield Composite.<{x:uint16}>({x:33});yield true;};
    const value=f(...{k:${key},t:"ok"});value+"/"+count;`)).toBe('w33/1');
  expect(evaluated(defs + `
    let n=0,out="";
    try{out=f(k:${key},t:"ok",...{t:(n++,true)});}catch(e){out=e.name;}
    const v=f(k:${key},...{t:(n++,true)},t:"ok");out+"/"+v+"/"+n;`)).toBe('TypeError/44/2');
});

test('a lexical shadow is an ordinary function even at a uniquely determined parameter', () => {
  expect(evaluated(defs + `
    {const Composite=o=>({x:4});let out="";try{out=${call}}catch(e){out=e.name;}out;}`)).toBe('TypeError');
});

test('deferral preserves known failures of the written inputs and single-signature checks', () => {
  const array = `function only(v:boolean){return "x";}only(...[${key}]);`;
  expect(observeScript(array)).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  expect(evaluated('Array.prototype[Symbol.iterator]=function*(){yield true;};' + array)).toBe('x');
  for (const code of [
    'function only(v:boolean){}function g(s:{[Symbol.iterator]:()=>Generator.<string,void,void>}){only(...s);}',
    defs + `f(...{k:${key}},unknown:3);`,
    defs + `f(...{k:${key}},t:3);`,
    defs + `f(...[${key}],t:3);`,
  ]) expect(observeScript(code)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
});

test('a fresh data initializer receives a shape independently of other properties', () => {
  for (const [fields, count] of [
    ['k:C,*[Symbol.iterator](){n++;yield this.k;}', 1],
    ['k:C,get t(){n++;return true;}', 1],
    ['["k"]:C', 0],
    ['k:C,...{}', 0],
  ] as const) {
    expect(evaluated(defs + `let n=0;const x=f(...{${fields.replace('C', key)}},t:"ok");x+"/"+n;`)).toBe('44/' + count);
  }
  expect(evaluated(defs + `
    let n=0,out="";
    try{out=f(...{get k(){n++;return ${key};}},t:"ok");}catch(e){out=e.name;}
    out+"/"+n;`)).toBe('TypeError/1');
});

test('a generic tag can be bound separately from a closed key parameter', () => {
  expect(evaluated(types + `
    function f<T:type>(k:K,t:T){return String(k.x);}
    ${wide} f(${key},uint8(2));`)).toBe('44');
});

// #sec-independent-composite-arguments. A result binding supplies a type
// within a declaration. Determining which declaration survives is separate.
const withBound = 'function f<T:type extends uint8>(k:Composite.<{x:T}>,t:string):T{return k.x;}';
const competitor = 'function f(k:Composite.<{x:uint16}>,t:boolean):uint8{return 9;}';
const together = withBound + competitor;
const intoByte = (args: string) => `const y:uint8=f(${args});String(y);`;
const freshCall = intoByte(`${key},"ok"`);
const noMatch = { bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } };

test.each([false, true])('all competing declarations still participate (reverse %s)', (reverse) => {
  const pair = (other: string) => reverse ? other + withBound : withBound + other;
  const sameTag = competitor.replace('t:boolean', 't:string');
  expect(evaluated(pair(competitor) + freshCall)).toBe('44');
  expect(observeScript(pair(sameTag) + freshCall)).toMatchObject(noMatch);
  expect(evaluated(pair(sameTag.replace('):uint8', '):uint16')) + freshCall)).toBe('44');
  const broad = pair('function f(k,t:string):uint8{return 3;}');
  expect(evaluated(broad + freshCall)).toBe('3');
  expect(evaluated(broad + intoByte('Composite.<{x:uint8}>({x:300}),"ok"'))).toBe('44');
});

test('two fresh keys take an independent width together and each getter runs once', () => {
  // Exclude the rival by its declared result. The first getter could
  // replace the global Composite before the second lookup.
  const pair = together.replace('t:string', 't:Composite.<{x:T}>').replace('return k.x;', 'log+="f";return k.x;')
    .replace('):uint8{return 9;', '):boolean{return false;');
  const source = (letter: string) => `Composite({get x(){log+="${letter}";return 300;}})`;
  expect(evaluated('let log="";' + pair + intoByte(`t:${source('t')},k:${source('k')}`) + 'log+"/"+y;')).toBe('tkf/44');
  expect(evaluated('let log="";' + pair + intoByte(`${source('k')},${source('t')}`) + 'log+"/"+y;')).toBe('ktf/44');
});

test('a guarded second lookup keeps a competitor that can receive the replacement result', () => {
  const pair = together.replace('t:string', 't:Composite.<{x:T}>');
  const first = 'Composite({get x(){log+="k";globalThis.Composite=o=>{log+="r";return true;};return uint16(300);}})';
  const last = 'Composite({get x(){log+="t";return 300;}})';
  expect(evaluated('let log="";' + pair + intoByte(`${first},${last}`) + 'log+"/"+y;')).toBe('kr/9');
  const stable = 'let log="";const C=Composite;';
  expect(evaluated(stable + pair + intoByte(`${first},${last.replace('Composite', 'C')}`) + 'log+"/"+y;')).toBe('kt/44');
});

test('the final named contribution can exclude a rival and earlier expressions still run', () => {
  expect(evaluated('let log="";' + together + intoByte(`t:(log+="a",true),k:Composite({get x(){log+="b";return 300;}}),t:(log+="c","ok")`)
    + 'log+"/"+y;')).toBe('abc/44');
  expect(evaluated(together + intoByte(`k:${key},t:true`))).toBe('9');
});

for (const [kind, source, yielded] of [['Array', '[C]', 'this[0]'], ['Object', '{k:C}', 'this.k']]) {
  test(`a final tag determines the ${kind} spread source while dispatch consumes its iterator`, () => {
    for (const [item, value] of [[yielded, '44'], ['Composite.<{x:uint8}>({x:19})', '19']]) {
      const spread = source.replace('C', 'Composite({get x(){log+="g";return 300;}})');
      const code = `let log="";${kind}.prototype[Symbol.iterator]=function*(){log+="i";yield ${item};};`;
      expect(evaluated(together + code + intoByte(`...${spread},t:"ok"`) + 'log+"/"+y;')).toBe('gi/' + value);
    }
  });
}

test('a spread cannot supply the discriminator through its storage or an overwritten name', () => {
  const use = (args: string) => `let out="";try{${intoByte(args)}out=String(y);}catch(e){out=e.name;}out;`;
  expect(evaluated(together + use(`...[${key},"ok"]`))).toBe('TypeError');
  expect(evaluated(together + use(`t:"ok",...{k:${key}}`))).toBe('TypeError');
  expect(evaluated(together + use(`...{k:${key}},t:"ok"`))).toBe('44');
  expect(evaluated(together + `const args=Composite.<[string]>(["ok"]);` + intoByte(`${key},...args`))).toBe('44');
});

test('the declared result alone can exclude an incompatible rival around a spread', () => {
  const different = together.replace('):uint8{return 9;', '):boolean{return false;');
  expect(evaluated(different + intoByte(`...[${key},"ok"]`))).toBe('44');
  expect(evaluated(different + intoByte(`...{k:${key},t:"ok"}`))).toBe('44');
  expect(evaluated(different.replace('t:string', 't:T') + intoByte(`...[${key}],t:2`))).toBe('44');
  expect(evaluated(different.replace(' extends uint8', '') + intoByte(`...[${key}],t:"ok"`))).toBe('44');
});

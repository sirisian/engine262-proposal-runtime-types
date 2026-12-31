import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-composite-overload-results. The alias is stable even at script scope.
// Inspect both the value actually returned and the type offered to a consumer.
const tag = 'function tag<T:type>(v:T):string{return String(T);}';
const top = 'const k=Composite({x:2});';
const value = 'const v=f(k);String(v)+"/"+tag(v);';
const narrow = 'function pick(k:Composite.<{x:number}>):string{return "s";}';
const broad = 'function pick(k:Composite):boolean{return false;}';
const alias = 'const f=pick;';
const group = narrow + broad + alias;
const saved = tag + group + top;
const both = 's/boolean | string';

for (const parameter of ['number', '2']) {
  for (const first of ['shaped', 'fallback']) {
    const shaped = narrow.replace('x:number', `x:${parameter}`);
    const defs = tag + (first === 'shaped' ? shaped + broad : broad + shaped) + alias;
    const source = defs + top;
    test(`${parameter} with ${first} first keeps the saved call independent of its use`, () => {
      expect(evaluated(source + value)).toBe(both);
      expect(evaluated(source + 'const g:any=f;String(f(k))+"/"+String(g(k))+"/"+tag(f(k));')).toBe('s/s/boolean | string');
      expect(evaluated(source + 'const v=f(k);if(v is string){String(v.length);}else{"no";}')).toBe('1');
      expect(evaluated(defs + 'const k=Composite({x:"no"});' + value)).toBe('false/boolean | string');
    });

    test(`${parameter} with ${first} first preserves dispatch across an inferred return`, () => {
      expect(evaluated(source + 'function h(key:Composite){return f(key);}String(h(k));')).toBe('s');
      expect(evaluated(source + 'function h(key:Composite):boolean{return f(key);}String(h(k));')).toBe('false');
    });

    test(`${parameter} with ${first} first still filters declared results before admission`, () => {
      expect(evaluated(source + 'const v:boolean=f(k);String(v);')).toBe('false');
      expect(observeScript(source + 'const v:string=f(k);'))
        .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
    });
  }
}

for (const [contract, input] of [
  ['Composite.<[number]>', 'Composite([2])'],
  ['[number]', 'Composite([2])'],
  ['Composite.<[].<number>>', 'Composite([2])'],
  ['{readonly x:number}', 'Composite({x:2})'],
  ['I', 'Composite({x:2})'],
  ['Composite.<{x:number}>|null', 'Composite({x:2})'],
  ['Composite.<{x:number,y:string}>', 'Composite.<{x:number,y?:string}>({x:2,y:"ok"})'],
]) {
  test(`a stored shape can still satisfy ${contract}`, () => {
    const defs = contract === 'I' ? 'interface I{readonly x:number;}' : '';
    expect(evaluated(tag + defs + narrow.replace('Composite.<{x:number}>', contract)
      + broad.replace('k:Composite', 'k:any') + alias + `const k=${input};` + value)).toBe(both);
  });
}

test('a Composite arm of a union can select the shaped overload', () => {
  expect(evaluated(tag + narrow + broad.replace('k:Composite', 'k:any') + alias + top
    + 'function read(k:Composite|null){const v=f(k);return String(v)+"/"+tag(v);}read(k);')).toBe(both);
});

for (const [contract, input] of [
  ['{x:number}', 'Composite({x:2})'],
  ['Composite.<[number]>', 'Composite.<{x:number}>({x:2})'],
  ['Composite.<[number,number]>', 'Composite.<[number]>([2])'],
  ['Composite.<{x:uint8}>', 'Composite.<{x:uint16}>({x:2})'],
  ['Composite.<{x:string}>', 'Composite.<{x:number}>({x:2})'],
  ['Composite.<{x:2}>', 'Composite.<{x:number}>({x:3})'],
]) {
  test(`${contract} cannot match ${input}`, () => {
    expect(evaluated(tag + narrow.replace('Composite.<{x:number}>', contract) + broad + alias
      + `const k=${input};` + value)).toBe('false/boolean');
  });
}

test('an established match retains its precise result', () => {
  expect(evaluated(tag + group + 'const k=Composite.<{x:number}>({x:2});' + value)).toBe('s/string');
  expect(evaluated(saved + `if(k is Composite.<{x:number}>){${value}}else{"no";}`)).toBe('s/string');
  expect(evaluated(saved.replace('x:number', 'x:2').replace(top, 'const k=Composite.<{x:number}>({x:2});') + value)).toBe('s/string');
});

test('a deferred payload retains both possible results', () => {
  const defs = tag + group.replace('x:number', 'x:2');
  expect(evaluated(defs + 'const k:Composite.<{x:number}> = Composite({x:2});' + value)).toBe(both);
  expect(evaluated(defs + 'const k:Composite.<{x:number}> = Composite({x:3});' + value)).toBe('false/boolean | string');
});

for (const [suffix, code] of [
  ['const a:boolean=v;', 'RT_ASSIGNABILITY'],
  ['const b:string=v;', 'RT_ASSIGNABILITY'],
  ['const c:uint8=v;', 'RT_ASSIGNABILITY'],
  ['const one:uint8=1;String(v.length);', 'RT_UNDECLARED_MEMBER'],
  ['function g(a:boolean):string{return "b";}function g(a:string):string{return "s";}g(v);', 'RT_CALL_ARGUMENT'],
]) {
  test(`an unguarded later use needs the whole result for ${suffix}`, () => {
    expect(observeScript(saved + 'const v=f(k);' + suffix)).toMatchObject({ bodyEntered: false, diagnostic: { code } });
  });
}

test('a possible match cannot admit an argument or an assignment', () => {
  expect(observeScript(saved.replace('k:Composite)', 'k:boolean)') + 'f(k);'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_CALL_ARGUMENT' } });
  expect(observeScript(saved + 'const z:Composite.<{x:number}> = k;'))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('a wrapper cannot promise the fallback return to a callback consumer', () => {
  expect(observeScript(`${group}function scope(){function h(k:Composite){return f(k);}const g:(k:Composite)=>boolean=h;}scope();`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('a predicate on the fallback cannot narrow a sibling argument', () => {
  expect(observeScript(`
    function pick(k:Composite.<{x:number}>,v:number|string):boolean{return true;}
    function pick(k:Composite,v:number|string):v is string{return v is string;}
    const f=pick;
    function read(k:Composite,v:number|string){if(f(k,v)){const s:string=v;}return "ok";}
  `)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('an incompatible sibling excludes a rival in either source order', () => {
  const defs = tag + narrow.replace('}>)', '}>,t:string)') + broad.replace('k:Composite)', 'k:Composite,t:boolean)') + alias + top;
  expect(evaluated(defs + value.replace('f(k)', 'f(k,true)'))).toBe('false/boolean');
  expect(evaluated(defs + value.replace('f(k)', 'f(t:true,k:k)'))).toBe('false/boolean');
});

test('named, default and rest arguments follow the existing placement', () => {
  expect(evaluated(saved + value.replace('f(k)', 'f(k:k)'))).toBe(both);
  expect(evaluated(saved.replace('}>)', '}>,t:string="ok")') + value)).toBe(both);
  expect(evaluated(saved.replace('k:Composite.<{x:number}>', '...k:[].<Composite.<{x:number}>>') + value)).toBe(both);
});

test('inferred results, repeated results and three distinct results', () => {
  expect(evaluated(saved.replace('):string{return "s"', '){return "s"').replace('):boolean', ')') + value)).toBe(both);
  expect(evaluated(saved.replace(':boolean{return false;', ':string{return "b";') + value)).toBe('s/string');
  expect(evaluated('function pick(k:Composite.<{x:string}>):uint8{return 1;}' + saved + value)).toBe('s/boolean | string | uint.<8>');
});

test('the original contexts of a fresh or explicitly applied value are retained', () => {
  expect(evaluated(saved + value.replace('f(k)', 'f(Composite({x:2}))'))).toBe('s/string');
  expect(evaluated(saved + value.replace('f(k)', 'f(Composite.<{x:number}>({x:2}))'))).toBe('s/string');
});

test('copying a referent can inspect its shape, borrowing cannot narrow the slot', () => {
  const defs = tag + group + 'let k:Composite=Composite({x:2});';
  const use = value.replace('f(k)', 'f(ref k)');
  expect(evaluated(defs + use)).toBe(both);
  expect(evaluated(defs.replace('pick(k:', 'pick(ref k:') + use)).toBe('false/boolean');
});

test('a later argument that invalidates a reference prevents both calls', () => {
  expect(evaluated(`
    let n=0;
    function pick(k:Composite.<{x:number}>,v:number):string{n++;return "s";}
    function pick(k:Composite,v:number):boolean{n++;return false;}
    const f=pick;let xs:[].<Composite>=[Composite({x:2})];let r="";
    try{const v=f(ref xs[0],(xs.reserve(100),1));r=String(v);}catch(e){r=e.name;}r+"/"+String(n);
  `)).toBe('TypeError/0');
});

test('an imported result survives a module boundary', async () => {
  expect(await observeModuleGraph({
    lib: group + 'export function read(k:Composite){return f(k);}',
    main: 'import {read} from "lib";' + top + 'const v=read(k);if(String(v)!=="s")throw 1;',
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'main'] });
});

test('a non-Composite arm has its own result even when the shaped path also survives', () => {
  const defs = tag + 'function pick(k:null):uint8{return 1;}' + narrow + broad.replace('k:Composite', 'k:any') + alias
    + 'function read(k:Composite|null){const v=f(k);return String(v)+"/"+tag(v);}';
  expect(evaluated(defs + 'read(null);')).toBe('1/boolean | string | uint.<8>');
  expect(evaluated(defs + 'read(Composite({x:2}));')).toBe('s/boolean | string | uint.<8>');
});

test('a union at another supplied position preserves its possible placements', () => {
  const defs = tag + `
    function pick(k:Composite.<{x:number}>,v:string):string{return "s";}
    function pick(k:Composite,v:number):uint8{return 1;}
    function pick(k:Composite,v:any):boolean{return false;}
    const f=pick;
    function read(k:Composite,v:number|string){const r=f(k,v);return String(r)+"/"+tag(r);}
  `;
  expect(evaluated(defs + 'read(Composite({x:2}),"a");')).toBe('s/boolean | string | uint.<8>');
  expect(evaluated(defs + 'read(Composite({x:2}),1);')).toBe('1/boolean | string | uint.<8>');
});

test('an independently bound direct parameter establishes a generic result', () => {
  expect(evaluated(tag + `
    function pick<T:type>(k:Composite.<{x:number}>,v:T):T{return v;}
    function pick(k:any,v:any):boolean{return false;}
    const f=pick;
  ` + top + value.replace('f(k)', 'f(k,"s")'))).toBe(both);
});

test('an untyped body prevents publication of a result inferred solely from the shaped body', () => {
  const defs = tag + narrow + 'function pick(k){return false;}' + alias + 'function h(k:Composite){return f(k);}';
  expect(evaluated(defs + 'String(h(Composite({x:2})));')).toBe('s');
  expect(evaluated(defs + 'String(h(Composite({x:"a"})));')).toBe('false');
});

test('a local function declaration used directly has the same result as a captured alias', () => {
  const declarations = (narrow + broad).replaceAll('pick(', 'f(');
  expect(observeScript(`function scope(){${declarations}function h(k:Composite){return f(k);}const g:(k:Composite)=>boolean=h;}scope();`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY' } });
});

test('reading an overloaded method once preserves its result alternatives', () => {
  expect(evaluated(tag + `
    const c={pick(k:Composite.<{x:number}>):string{return "s";},pick(k:Composite):boolean{return false;}};
  ` + top + value.replace('f(k)', 'c.pick(k)'))).toBe(both);
});

test('no extra argument evaluation or membership effects are needed', () => {
  expect(evaluated(tag + group + `
    let log="";
    const key=Composite({get x(){log+="x";return 2;}});
    const v=f((log+="k",key));
    log+"/"+String(v)+"/"+tag(v);
  `)).toBe('xk/s/boolean | string');
});

test('an enclosing generic identity cannot redirect dispatch to the fallback', () => {
  expect(evaluated(saved + 'function id<T:type>(v:T):T{return v;}' + value.replace('f(k)', 'id(f(k))'))).toBe(both);
});

test('the final occurrence of a fixed name supplies its evidence', () => {
  const defs = saved + 'const wrong=Composite.<{x:string}>({x:"no"});';
  expect(evaluated(defs + value.replace('f(k)', 'f(k:k,k:wrong)'))).toBe('false/boolean');
  expect(evaluated(defs + value.replace('f(k)', 'f(k:wrong,k:k)'))).toBe(both);
});

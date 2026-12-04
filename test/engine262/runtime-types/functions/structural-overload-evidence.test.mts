import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const iface = 'interface I { readonly x: string; }';
const early = { bodyEntered: false, diagnostic: { rule: 'rt-assignability' } };

test('class values contribute their public getter at a direct interface parameter', () => {
  const code = `let log = ""; ${iface}
    class S { get x(): string { log += "g"; return "s"; } }
    function pick(v:I): "match" { log += "w"; return "match"; }
    function pick(v:any): string { log += "f"; return "fallback"; }
    const run:any = pick; const s = new S();`;
  expect(evaluated(code + 'const tag:"match" = pick(s); run(s); log;')).toBe('gwgw');
  expect(evaluated(code + 'String(Reflect.isAssignable(S, I));')).toBe('false');
});

test('closed class cases and generic interface arguments select the checked result', () => {
  const code = `interface Read<T:type> { readonly x:T; }
    class S<T:type> {} class S<boolean> { x:string = "s"; }
    function choose(v:Read.<string>):"match" { return "match"; }
    function choose(v:any):string { return "fallback"; }
    const K = S.<boolean>; const field = new K();`;
  expect(evaluated(code + 'const tag:"match"=choose(field); tag;')).toBe('match');
  expect(observeScript(code + 'const invalid:Read.<boolean>=field;')).toMatchObject(early);
});

test('value admission respects writable member types, public access and reference identity', () => {
  const base = `${iface} class S { x:string = "s"; }`;
  for (const code of [
    'interface Wide { x:string|boolean; } const v:Wide=new S();',
    'class P { protected x:string="s"; } const v:I=new P();',
    'class P { #x:string="s"; } const v:I=new P();',
    'function g<T:type extends I>(){} g.<S>();',
    'const ss:[S]=[new S()]; const ii:[I]=ss;',
  ]) expect(observeScript(base + code)).toMatchObject(early);
  expect(observeScript(base + 'function g(ref v:I){} let s:S=new S(); g(ref s);'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-reference-argument' } });
  expect(evaluated(base + 'let s:I=new S(); let ref r=s; r=new S(); s.x;')).toBe('s');
});

test('a receiving union admits each viable arm and retains the obligations of the others', () => {
  const base = `${iface} class S{x:string="ok";} class Bad{x:boolean=true;}`;
  expect(evaluated(base + 'function enter(v:S|boolean):I|boolean{return v;} String(enter(new S()) is I);')).toBe('true');
  expect(observeScript(base + 'function enter(v:S|Bad):I{return v;}')).toMatchObject(early);
});

test('an opaque Proxy supplies its object category to overload comparison', () => {
  const base = `let log=""; ${iface} interface Empty{} class D{constructor(i:I){log+="c";}}
    const p=new Proxy({x:"s"},{get(t,k){log+="g";return t[k];},
      has(t,k){log+="h";return k in t;},getPrototypeOf(t){log+="p";return Reflect.getPrototypeOf(t);}});`;
  for (const [type, result] of [
    ['I', 'f'], ['D', 'f'], ['boolean', 'f'], ['{readonly x?:string}', 'f'], ['I|boolean', 'f'],
    ['object', 'w'], ['Empty', 'w'], ['object|string', 'w'],
  ]) {
    expect(evaluated(base + `function f(v:${type}):string{log+="w";return "w";}function f(v){log+="f";}
      const route:any=f; route(p); log;`)).toBe(result);
  }
  expect(evaluated(base + 'function only(v:I){log+="w";}const route:any=only;route(p);log;')).toBe('hgw');
});

test('an explicitly typed Proxy contributes its carried interface without a speculative trap', () => {
  const base = `let log=""; ${iface} const p=new Proxy.<I>({x:"s"},{get(t,k){log+="g";return t[k];}});
    function f(v:I):string{log+="w";return v.x;}function f(v){log+="f";}const route:any=f;
    log="";route(p);log;`;
  expect(evaluated(base)).toBe('wg');
});

test('a matching property does not displace a declared source conversion hidden behind a class parameter', () => {
  for (const [clause, trace] of [['', 'ow'], ['implements I', 'cw']]) {
    const code = `let log=""; ${iface} class D{constructor(i:I){log+="c";}}
      class S ${clause}{get x():string{log+="g";return "ok";}operator D(){log+="o";return Object.create(D.prototype);}}
      function f(v:D):string{log+="w";return "w";}function f(v){log+="f";}const route:any=f;`;
    expect(evaluated(code + 'f(new S());route(new S());log;')).toBe(trace.repeat(2));
  }
});

test('selection observes arguments after expression evaluation and checks members during parameter binding', () => {
  const base = `let log=""; ${iface} const obj:any={x:"ok"};class Start{}
    class First{constructor(v:Start){log+="c";Object.defineProperty(obj,"x",{get(){log+="g";throw "changed";}});}}
    function a(v){log+="a";return v;}function b(v){log+="b";return v;}
    function pick(a:First,b:I):string{log+="w";return "w";}function pick(a,b){log+="f";}const route:any=pick;`;
  for (const [args, trace] of [['a(new Start()),b(obj)', 'abcg'], ['b:b(obj),a:a(new Start())', 'bacg']]) {
    for (const name of ['pick', 'route']) expect(evaluated(base + `try{${name}(${args});}catch(e){log+=":"+e;}log;`)).toBe(trace + ':changed');
  }
  const evaluation = `let log=""; ${iface} const obj:any={x:"ok"};
    function remove(){delete obj.x; log+="d"; return true;}
    function pick(v:I,flag:boolean):string{log+="w";return "w";}function pick(v,flag){log+="f";}
    const route:any=pick;route(obj,remove()); log;`;
  expect(evaluated(evaluation)).toBe('df');
});

test('checked consumers use a re-exported member contract and reject an incompatible field before module entry', async () => {
  const bridge = 'export {I,S,choose} from "lib";';
  for (const [field, expected] of [['string="s"', 'fulfilled'], ['boolean=true', 'rejected']]) {
    const lib = `${iface} class S{x:${field};} function choose(v:I):"match"{return "match";}
      function choose(v:any):string{return "fallback";}export {I,S,choose};`;
    const main = 'import {I,S,choose} from "bridge";const v:I=new S();const tag:"match"=choose(v);';
    expect(await observeModuleGraph({ lib, bridge, main })).toMatchObject(expected === 'fulfilled'
      ? { status: expected, bodyEntries: ['lib', 'bridge', 'main'] }
      : { status: expected, bodyEntries: [], diagnostic: { rule: 'rt-assignability' } });
  }
});

test('ordinary accessors and redefined data properties can yield different inferred call results', () => {
  const group = `${iface} function f(v:I):"match"{return "match";}function f(v:any):string{return "fallback";}
    const o={get x():string{throw "unexpected getter";}};`;
  expect(evaluated(group + 'const v=f(o); v;')).toBe('fallback');
  expect(evaluated(group + 'const v=f({get x():string{throw "unexpected getter";}}); v;')).toBe('fallback');
  expect(evaluated(group + 'Object.defineProperty(o,"x",{value:"s",enumerable:true});const v=f(o);v;')).toBe('match');
  expect(observeScript(group + 'const n:boolean=f(o);'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-call-argument' } });
});

test('ordinary enumerable data contributes a Symbol key by identity', () => {
  const group = `const key=Symbol("x"), other=Symbol("x");interface Keyed{readonly [key]:string;}
    function f(v:Keyed):string{return "match";}function f(v){return "fallback";}const run:any=f;`;
  for (const call of ['f', 'run']) {
    expect(evaluated(group + call + '({[key]:"s"});')).toBe('match');
    expect(evaluated(group + call + '({[other]:"s"});')).toBe('fallback');
    expect(evaluated(group + call + '({get [key]():string{throw "unexpected getter";}});')).toBe('fallback');
  }
});

test('a default that runs before a structural formal can invalidate its selected argument', () => {
  const group = `let log="";${iface} const obj:any={x:"s"};
    function change(){log+="d";Object.defineProperty(obj,"x",{get(){log+="g";throw "changed";}});return true;}
    function choose(a:boolean=change(),b:I):string{log+="w";return "w";}function choose(a,b){log+="f";}
    const run:any=choose;`;
  for (const args of ['undefined,obj', 'b:obj']) {
    expect(evaluated(group + `try{run(${args});}catch(e){log+=":"+e;}log;`)).toBe('dg:changed');
  }
});

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const classes = 'class A{} class B extends A{} class Good{} class Better extends Good{} class Other{} ';
const early = { bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } };
const simple = 'function p<T:type>(v:T):string{return "G/"+String(T)+"/"+String(v);}'
  + 'function p(v:uint8):string{return "C/"+String(v);}';

test.each([false, true])('established numeric companions can witness a broken written result: %s', (reverse) => {
  for (const t of ['number', 'bigint', 'uint8', 'uint.<24>', 'int16', 'float32', 'decimal64', 'rational32', 'rational.<bigint>', 'complex64']) {
    const arms = ['function p<T:type>(x:A,a:T,b:'+t+'):Good{return new Good();}',
      'function p<U:type>(x:B,a:'+t+',b:U):Other{return new Other();}'];
    const pair = (reverse ? arms.reverse() : arms).join('');
    expect(observeScript(classes + pair)).toMatchObject(early);
    expect(observeScript(classes + 'function unused(){' + pair + '}')).toMatchObject(early);
  }
});

test('a joined numeric result admits its members and rejects an unrelated class', () => {
  const wide = 'function p<T:type>(x:A,a:T,b:T):T {return a;}';
  expect(observeScript(classes + wide + 'function p(x:B,a:uint8,b:number):Other{return new Other();}')).toMatchObject(early);
  expect(evaluated(classes + wide + 'function p(x:B,a:uint8,b:number):uint8{return a;}'
    + 'const f:any=p;const n=f(new B(),(3:=uint8),(2:=number));String(Reflect.typeOf(n));')).toBe('uint.<8>');
});

test('a required argument must have an inhabitant to witness a change of body', () => {
  const group = (t: string) => classes + 'function p<T:type>(x:A,t:T):Good{return new Good();}'
    + 'function p(x:B,t:'+t+'):Other{return new Other();} "loaded";';
  for (const t of ['never', 'rational.<1>', 'never|rational.<1>']) expect(evaluated(group(t))).toBe('loaded');
  for (const t of ['rational.<2>', 'rational.<1>|string']) expect(observeScript(group(t))).toMatchObject(early);
});

test('a source literal can construct a written numeric target and an established Number infers its own domain', () => {
  expect(evaluated(simple + 'const K=2; const typed:number=3; const alias=typed; const f:any=p;'
    + 'p(K+1)+"|"+p(alias)+"|"+p(256)+"|"+f(3)+"|"+f((3:=uint8));'))
    .toBe('C/3|G/number/3|G/number/256|G/number/3|C/3');
  expect(evaluated(simple + 'let hits=0;const obj={get x(){hits++;return 3;}};'
    + 'function read():number{hits++;return 3;}p(obj.x)+"|"+p(read())+"|"+hits;')).toBe('G/number/3|G/number/3|2');
});

test('only the selected source context can retain digits beyond the Number precision', () => {
  const wide = 'function p<T:type>(v:T):string{return "G/"+String(T)+"/"+String(v);}'
    + 'function p(v:uint64):string{return "C/"+String(v);}';
  expect(evaluated(wide + 'let hits=0;function tick(){hits++;}const f:any=p;'
    + 'p(v:(tick(),9007199254740993))+"|"+f(9007199254740993)+"|"+f((9007199254740993:=uint64))+"|"+hits;'))
    .toBe('C/9007199254740993|G/number/9007199254740992|C/9007199254740993|1');
});

test('an inferred numeric result filters by context and a shared default cannot hide a written literal rank', () => {
  expect(evaluated(classes + 'let log="";function p<T:type>(v:T):T{log+="G";return v;}'
    + 'function p(v:uint8):Good{log+="C";return new Good();}const n:number=p(3);const g:Good=p(3);String(n)+log;')).toBe('3GC');
  for (const first of [false, true]) for (const reverse of [false, true]) {
    const params = (t: string, n: string) => first ? 'a:'+t+',b:'+n : 'b:'+n+',a:'+t;
    const arms = ['function p<T:type>('+params('T','uint8')+'):string{return "I";}',
      'function p<U:type>('+params('U','float32')+'):string{return "F";}'];
    expect(evaluated((reverse ? arms.reverse() : arms).join('') + 'p(1,1);')).toBe('F');
  }
});

test('a checked singleton retains its domain beside a class argument after positional or named placement', () => {
  const api = classes + 'class Wide{p(x:A,n:uint8|1):string{return "W/"+String(Reflect.typeOf(n));}}'
    + 'class Narrow extends Wide{p(x:B,n:float32):string{return "F/"+String(Reflect.typeOf(n));}}';
  expect(evaluated(api + 'function run(w:Wide,x:A){return w.p(x,1)+"|"+w.p(n:1,x:x);}'
    + 'const w=new Narrow();const f:any=w;run(w,new B())+"|"+f.p(new B(),1);')).toBe('W/number|W/number|F/float32');
});

test('checked numeric membership follows optional, defaulted and type-dependent rest placement', () => {
  for (const [parameters, inputs] of [
    ['x:A,n:uint8|1,t?:boolean','n:1,x:new B()'],
    ['x:A,n:uint8|1,t:boolean=true','new B(),1'],
    ['x:A,...ns:[].<uint8|1>','new B(),1'],
    ['...left:[].<boolean>,x:A,n:uint8|1,...right:[].<symbol>','new B(),1'],
  ]) {
    const group = classes + 'class Wide{p('+parameters+'):string{return "W";}}class Narrow extends Wide{p(x:B,n:float32):string{return "F";}}';
    expect(evaluated(group + 'function run(w:Wide){return w.p('+inputs+');}run(new Narrow());')).toBe('W');
  }
});

test('a group with a specialization also respects the checked Number singleton', () => {
  const api = 'class Wide{p(n:uint8|1):string{return "W";}} class Narrow extends Wide{'
    + 'p(n:uint8|1):string{return "S/"+String(Reflect.typeOf(n));} p(n:float32):string{return "F";}'
    + 'p<T:type>(n:T,b:boolean):string{return "G";} p<uint16>(n:uint16,b:boolean):string{return "C";}}';
  expect(evaluated(api + 'function run(w:Wide){return w.p(1);} const w=new Narrow();const f:any=w;'
    + 'run(w)+"|"+f.p(1)+"|"+f.p((3:=uint16),true);')).toBe('S/number|F|C');
});

test('separately imported numeric companions are checked before any module body', async () => {
  const graph = {
    types: 'export class A{} export class B extends A{} export class Good{} export class Other{} export type Tag=uint8;',
    api: 'import {A,B,Good,Other,Tag} from "types"; function p<T:type>(x:A,a:T,b:Tag):Good{return new Good();}'
      + 'function p<U:type>(x:B,a:Tag,b:U):Other{return new Other();} export {p};',
    main: 'import {p} from "api"; export const f=p;',
  };
  expect(await observeModuleGraph(graph)).toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-overload-declaration' } });
});

test('an established Number keeps its exact and union ranks at checked and erased calls', () => {
  for (const union of ['number|string', '1|uint8']) {
    const group = 'function p<T:type>(v:T):string{return "G";} function p(v:'+union+'):string{return "U";}';
    expect(evaluated(group + 'let n:number=1;const f:any=p;p(n)+f(n);')).toBe('GG');
  }
  expect(evaluated('function p(v:number):string{return "N";}function p(v:number|string):string{return "U";}'
    + 'let n:number=1;const f:any=p;p(n)+f(n);')).toBe('NN');
});

test('a checked Number beside a more specific class cannot be contextually constructed a second time', () => {
  const api = classes + 'function p<T:type>(x:A,v:T,tag:T):string{return "W";}function p(x:B,v:uint8,tag:string):string{return "N";}';
  expect(evaluated(api + 'let n:number=3;const b=new B();const f:any=p;function run(a:A,v:number){return p(a,v,"s");}'
    + 'p(b,3,"s")+p(b,n,"s")+p(b,(3:=number),"s")+run(b,n)+f(b,n,"s")+f(b,256,"s");')).toBe('NWWWNW');
});

test('an erased scalar candidate must admit the evaluated magnitude before it can win', () => {
  const group = (t: string) => classes + 'function p<T:type>(x:A,v:T,tag:T):string{return "W";}'
    + 'function p(x:B,v:'+t+',tag:string):string{return "N";} const f:any=p;const b=new B();';
  for (const [type, inside, outside] of [['uint8','255','256'],['float16','1.5','1e100'],['decimal32','0.1','1e300'],
    ['rational8','0.125','0.1'],['rational8','127','128'],['complex64','1.5','1e300'],['rational.<bigint>','0.1','Infinity']]) {
    expect(evaluated(group(type) + 'f(b,'+inside+',"s")+f(b,'+outside+',"s");')).toBe('NW');
  }
  expect(evaluated(group('rational.<1>') + 'f(b,0,"s");')).toBe('W');
});

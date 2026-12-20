import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-indexsignatureacceptskey, #sec-isobjectsubtype, #sec-typed-storage.
// Check both the receiving phase and the resulting value or storage.
const run = (main: string) => observeModuleGraph({ main });
const accepted = { status: 'fulfilled', bodyEntries: ['main'] };
const refused = { status: 'rejected', bodyEntries: ['main'], errorClass: 'TypeError' };
const early = (code: string) => ({
  status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError', diagnostic: { code, phase: 'static' },
});
const dict = 'type I={[i:uint32]:uint8};';
const empty = dict + 'const o:any={};const x:I=o;let b:any="bad";';
const check = (expression: string) => 'if(!(' + expression + '))throw new Error("wrong observation");';
const mustFail = (operation: string) => 'try{' + operation + ';throw new Error("succeeded");}'
  + 'catch(e){if(!(e instanceof TypeError))throw e;}';

test.each(['"0"', '0', '-0', '(0:=uint32)', '"42"', '4294967294', '"4294967295"'])(
  'one property key for %s', async (key) => {
    const literal = 'const x:I={[' + key + ']:(7:=uint8)};';
    expect(await run(dict + literal + check('Reflect.typeOf(x[' + key + '])===uint8'))).toMatchObject(accepted);
    expect(await run(empty + 'x[' + key + ']="bad";')).toMatchObject(early('RT_ASSIGNABILITY'));
    expect(await run(dict + 'const o:any={[' + key + ']:"bad"};' + check('!(o is I)'))).toMatchObject(accepted);
    expect(await run(dict + 'const o:any={[' + key + ']:"bad"};const x:I=o;')).toMatchObject(refused);
  },
);

test.each(['00', '01', '-0', '-1', '1.0', '1e2', ' 1', '4294967296', '10000000000', '\uFF11', 'x'])(
  'distinct ordinary name %s', async (key) => {
    const k = JSON.stringify(key);
    expect(await run(dict + 'const x:I={' + k + ':1};')).toMatchObject(early('RT_UNDECLARED_MEMBER'));
    expect(await run(empty + 'o[' + k + ']=b;' + check('o is I') + check('o[' + k + ']===b'))).toMatchObject(accepted);
  },
);

test.each([
  ['String', 'string', '"k"'],
  ['Symbol', 'symbol', 'Symbol("k")'],
  ['upper endpoint', 'uint32', '"4294967295"'],
  ['union number', 'symbol|uint32', '0'],
  ['union Symbol', 'symbol|uint32', 'Symbol("0")'],
])('%s first write and subsequent backing', async (_label, domain, key) => {
  const setup = 'type I={[p:' + domain + ']:uint8};const k=' + key + ';const o:any={};const x:I=o;let b:any="bad";';
  for (const operation of ['x[k]=b', 'o[k]=b', 'Reflect.set(o,k,b)',
    'Reflect.defineProperty(o,k,{value:b,enumerable:true})', 'Object.assign(o,{[k]:b})']) {
    expect(await run(setup + operation + ';'), operation).toMatchObject(refused);
  }
  expect(await run(setup + mustFail('o[k]=b') + check('!Object.hasOwn(o,k)')
    + 'o[k]=7;' + check('Reflect.typeOf(o[k])===uint8 && Object.getOwnPropertyDescriptor(o,k).type===uint8')
    + mustFail('o[k]=b') + mustFail('Reflect.deleteProperty(o,k)') + check('String(o[k])==="7"'))).toMatchObject(accepted);
});

test.each([
  ['no value membership coercion', 'const k:any="0";' + check('!(k is uint32)')],
  ['index imposes no presence', empty + check('!Object.hasOwn(o,"0") && x[0]===undefined')],
  ['default on absence', empty + check('(x[0]??"none")==="none"')],
  ['default store', empty + 'x[0]??=7;' + check('Reflect.typeOf(o[0])===uint8')],
  ['saved lookup', empty + 'const v=x[0];if(v!==undefined){let n:uint8=v;}else{o[0]=1;}' + check('String(o[0])==="1"')],
  ['pattern', empty + 'const {0:n}=x;' + check('(n??"none")==="none"')],
  ['separate literal identities', dict + 'const a:I={0:7};const b:I={};const n:uint8=a[0];'
    + check('b[0]===undefined && String(n)==="7"')],
  ['present borrow', empty + 'function f(ref v:uint8):void{v=2;}x[0]=1;f(ref x[0]);' + check('String(o[0])==="2"')],
  ['one key evaluation', empty + 'let n=0;const k:any={toString(){n++;return "0";}};'
    + mustFail('o[k]=b') + check('n===1')],
  ['one read across signatures', 'type J={[s:string]:uint8|string,[i:uint32]:uint8};let n=0;'
    + 'const o:any={get 0(){n++;return (1:=uint8);}};const x:J=o;' + check('n===1')],
  ['one conversion', dict + 'const o:any={"0":1};const x:I=o;' + check('x===o && Reflect.typeOf(o[0])===uint8')],
  ['exact wide write', 'type J={[i:uint32]:uint64};const o:any={};const x:J=o;x[0]=9007199254740993;'
    + check('String(o[0])==="9007199254740993"')],
  ['parsed alias', dict + 'const x=JSON.parse.<I>("{}");const o:any=x;o[0]=1;' + check('Reflect.typeOf(o[0])===uint8')],
  ['JSON untyped', 'const o:any=JSON.parse(\'{"0":1}\');o[0]="bad";' + check('o[0]==="bad"')],
  ['typed JSON', dict + check('Reflect.typeOf(JSON.parse.<I>(\'{"0":3}\')[0])===uint8')],
  ['typed Composite', dict + check('Reflect.typeOf(Composite.<I>({"0":3})[0])===uint8')],
  ['named exception', 'type J={"0":string,[i:uint32]:uint8};const x:J={"0":"ok",1:2};'
    + check('x[0]==="ok" && Reflect.typeOf(x[1])===uint8')],
  ['source exception', dict + check('!Reflect.isAssignable(type {"0":string,[i:uint32]:uint8},type I)')],
  ['noncanonical source', dict + check('Reflect.isAssignable(type {"01":string},type I)')],
  ['compatible overlaps', 'type J={[p:string]:string|boolean,[n:uint32]:string};const o:any={};const x:J=o;'
    + 'o[0]=true;o.a=true;' + check('o[0]==="true" && o.a===true')],
  ['independent overlapping boundaries', empty + 'const y:{[s:string]:string}=o;'
    + mustFail('o[0]=1') + 'o.a="ok";' + check('o.a==="ok" && !Object.hasOwn(o,"0")')],
  ['unselected union arm', dict + 'const o:any={0:"bad"};const x:I|{0:string}=o;o[1]="bad";' + check('o[1]==="bad"')],
  ['pure membership', dict + 'const o:any={};const match=o is I;o[0]="bad";' + check('match') + check('o[0]==="bad"')],
  ['inferred view', 'const o:any={};const x=o;o[0]="bad";' + check('x[0]==="bad"')],
  ['failed admission', dict + 'const o:any={0:"bad"};' + mustFail('const x:I=o') + 'o[1]="bad";' + check('o[1]==="bad"')],
  ['setter consumes value', empty + 'let seen="";Object.setPrototypeOf(o,{set 0(v){seen=typeof v;}});x[0]=b;'
    + check('seen==="string" && !Object.hasOwn(o,"0")')],
  ['different receiver', empty + 'const p:any={};Reflect.set(o,0,b,p);' + check('p[0]===b && !Object.hasOwn(o,"0")')],
  ['no-op trap', empty + 'let n=0;const p:any=new Proxy(o,{set(){n++;return true;}});p[0]=b;'
    + check('n===1 && !Object.hasOwn(o,"0")')],
  ['nonextensible refusal', empty + 'Object.preventExtensions(o);'
    + check('!Reflect.defineProperty(o,"0",{value:b,enumerable:true})')],
  ['hidden then exposed', empty + 'Object.defineProperty(o,"0",{value:b,configurable:true});'
    + mustFail('Object.defineProperty(o,"0",{enumerable:true})') + check('Object.keys(o).length===0 && o[0]===b')
    + 'Object.defineProperty(o,"0",{value:2,enumerable:true});' + check('Reflect.typeOf(o[0])===uint8')],
  ['attribute-only conversion', empty + 'Object.defineProperty(o,"0",{value:1,configurable:true});'
    + 'Object.defineProperty(o,"0",{enumerable:true});' + check('Reflect.typeOf(o[0])===uint8')],
  ['explicit default', empty + 'Object.defineProperty(o,"0",{type:uint8,enumerable:true});' + check('String(o[0])==="0"')],
  ['hidden accessor never sampled', empty + 'let n=0;Object.defineProperty(o,"0",{get(){n++;return 1;},configurable:true});'
    + mustFail('Object.defineProperty(o,"0",{enumerable:true})') + check('n===0 && Object.keys(o).length===0')],
  ['new key during admission', dict + 'let n=0;const o:any={get 0(){n++;this[1]="bad";return (1:=uint8);}};'
    + mustFail('const x:I=o') + 'o[2]="free";' + check('n===1 && o[1]==="bad" && o[2]==="free"')],
  ['self replacement', dict + 'let n=0;const o:any={get 0(){n++;Object.defineProperty(this,"0",{value:"bad"});return (1:=uint8);}};'
    + mustFail('const x:I=o') + check('n===1 && o[0]==="bad"')],
  ['nested definition survives', 'type J={[n:uint32]:{v:string}};const o:any={};const x:J=o;let n=0;'
    + 'const u:any={get v(){n++;o[0]={v:"inner"};return "outer";}};' + mustFail('o[0]=u') + check('n===1 && o[0].v==="inner"')],
  ['admitted inside explicit definition', dict + 'const o:any={};let n=0;const u:any={get v(){n++;const x:I=o;return "ok";}};'
    + mustFail('Object.defineProperty(o,"0",{type:type {v:string},value:u,enumerable:true})')
    + check('n===1 && !Object.hasOwn(o,"0")') + mustFail('o[0]="bad"')],
  ['backing for reference', 'type J={[i:uint32]:uint8|string};const o:any={};const x:J=o;o[0]=(1:=uint8);'
    + 'let n=0;function f(ref ...xs:[uint8]):void{n++;xs[0]=2;}const call:any=f;'
    + mustFail('call(ref o[0])') + check('n===0 && String(o[0])==="1"')],
])('%s', async (_name, source) => {
  expect(await run(source)).toMatchObject(accepted);
});

test.each([
  ['parsed empty object', dict + 'const o:any=JSON.parse.<I>("{}");o[0]="bad";'],
  ['parsed indexed data', dict + 'const o:any=JSON.parse.<I>(\'{"0":2}\');o[0]="bad";'],
  ['parsed named data', 'type J={x:uint8};const o:any=JSON.parse.<J>(\'{"x":2}\');o.x="bad";'],
  ['parsed default', 'interface J { a: uint8; b?: uint8 = 9 }const o:any=JSON.parse.<J>(\'{"a":1}\');'
    + check('String(o.b)==="9"') + 'o.b="bad";'],
  ['parsed nested object', dict + 'type J={v:I};const o:any=JSON.parse.<J>(\'{"v":{}}\');o.v[1]="bad";'],
  ['missing borrow', empty + 'function f(ref v:uint8):void{v=2;}f(ref x[0]);'],
  ['receiver owns admission', empty + 'Reflect.set({},0,b,o);'],
  ['forwarding trap', empty + 'const p:any=new Proxy(o,{});p[0]=b;'],
  ['existing key', dict + 'const o:any={0:(1:=uint8)};const x:I=o;o[0]="bad";'],
  ['nested admission', dict + 'const o:any={};const a:any={v:o};const x:{v:I}=a;o[0]="bad";'],
  ['ordinary class', dict + 'class C{}const o:any=new C();const x:I=o;o[0]="bad";'],
  ['generic', dict + 'type D<K:type>={[i:K]:uint8};const o:any={};const x:D.<uint32>=o;o[0]="bad";'],
  ['unchecked accessor', empty + 'Object.defineProperty(o,"0",{get(){return 1;},enumerable:true});'],
  ['incompatible explicit type', empty + 'Object.defineProperty(o,"0",{value:1,type:any,enumerable:true});'],
  ['descriptor without value', empty + 'Object.defineProperty(o,"0",{enumerable:true});'],
  ['invalid reflected domain', 'Reflect.makeType({kind:"object",properties:[],indexSignatures:[{key:float64,value:uint8}]});'],
])('%s', async (_name, source) => {
  expect(await run(source)).toMatchObject(refused);
});

test.each([
  ['missing read', empty + 'const n:uint8=x[0];'],
  ['missing return value', dict + 'function f(x:I):uint8{return x[0];}'],
  ['wrong value for present storage', empty + 'x[0]=undefined;'],
  ['finite alternatives', dict + 'function f(x:I,k:"0"|"1"){const v:uint8=x[k];}'],
  ['rebound let', dict + 'let x:I={0:1};x={};const v:uint8=x[0];'],
  ['captured write', dict + 'let x:I={0:1};function clear(){x={};}clear();const v:uint8=x[0];'],
  ['opaque spread', dict + 'const o:any={};const x:I={0:1,...o};const v:uint8=x[0];'],
  ['open spread source', dict + 'function f(o:{0:uint8}){const x:I={...o};const v:uint8=x[0];}'],
  ['separate const bindings', dict + 'const a:I={0:7};const y:I={};const v:uint8=y[0];'],
  ['unrelated Symbol', 'const k=Symbol("k"),j=Symbol("k");const a:{[s:symbol]:uint8}={[k]:7};const n:uint8=a[j];'],
])('static refusal for %s', async (_name, source) => {
  expect(await run(source)).toMatchObject(early('RT_ASSIGNABILITY'));
});

test.each(['[p:string]:uint8|string,[i:uint32]:uint8', '[i:uint32]:uint8,[p:string]:uint8|string'])(
  'a single conversion context for %s', async (members) => {
    const head = 'type J={' + members + '};';
    expect(await run(head + check('Reflect.typeOf(JSON.parse.<J>(\'{"0":5}\')[0])===uint8')
      + check('Reflect.typeOf(Composite.<J>({"0":5})[0])===uint8'))).toMatchObject(accepted);
  },
);

test('no constructor or alias may select only the first matching signature', async () => {
  const head = 'type J={[s:string]:string,[i:uint32]:uint8};const o:any={"0":5};';
  for (const operation of ['Composite.<J>(o);', 'JSON.parse.<J>(\'{"0":5}\');', 'const x:J=o;']) {
    expect(await run(head + operation), operation).toMatchObject(refused);
  }
});

test('an impossible indexed JSON value names its path and the empty union', async () => {
  const head = 'type J={[s:string]:string,[i:uint32]:uint8};let message="";';
  expect(await run(head + 'try{JSON.parse.<J>(\'{"0":5}\');}catch(e){message=e.message;}'
    + check('message.includes("at .0: expected never, got 5")'))).toMatchObject(accepted);
});

test('the read must still reach the supplied literal in a Script', () => {
  const init = dict + 'let x:I={0:1};';
  const read = 'const v:uint8=x[0];';
  expect(evaluated(init + read + 'String(v);')).toBe('1');
  expectStaticTypeError(init + 'function later(){' + read + '}');
  expectStaticTypeError(init + 'Function("x={}")();' + read);
});

test('a proved explicit Composite keeps only its own supplied keys', () => {
  const head = 'interface Table { [key:string]: { x:uint8 } }';
  const create = 'Composite.<Table>({row:{x:300}})';
  expect(evaluated(head + 'String(' + create + '.row.x);')).toBe('44');
  expect(evaluated(head + 'const c=' + create + ';String(c.row.x);')).toBe('44');
  expectStaticTypeError(head + 'const c=' + create + ';const d=Composite.<Table>({});String(d.row.x);');
  expectStaticTypeError(head + 'function read(c:Composite.<Table>){String(c.row.x);}');
  expect(evaluated(head + 'const c=Composite.<Table>({});String(c.row?.x);')).toBe('undefined');
});

test('imported identity reaches the selected domain', async () => {
  expect(await observeModuleGraph({
    dep: 'export const k=Symbol("0");',
    main: 'import {k} from "dep";const o:any={};const x:{[p:uint32|symbol]:uint8}=o;let b:any="bad";x[k]=b;',
  })).toMatchObject({ ...refused, bodyEntries: ['dep', 'main'] });
});

// #sec-canonicalizetype. An exception in one arm cannot exempt a key
// from another arm's own-enumerable check, or require that it be own.
test.each(['uint32', 'string', 'symbol'])('an indexed intersection retains its %s arm', (domain) => {
  const key = domain === 'symbol' ? '[k]' : '"0"';
  const source = (domain === 'symbol' ? 'const k=Symbol();' : 'const k="0";')
    + 'type A={' + key + ':string};type B={[p:' + domain + ']:uint8};'
    + 'type M={' + key + ':string,[p:' + domain + ']:uint8};'
    + 'type C=A&B;type D=B&A;'
    + 'const own:any={[k]:"s"};const hidden:any=Object.defineProperty({},k,{value:"s"});'
    + 'const inherited:any=Object.create(own);';
  expect(evaluated(source + 'String(C===D && C!==M && (own is M) && !(own is C) && !(own is D)'
    + ' && (hidden is C) && (inherited is C));')).toBe('true');
});

test('an optional named arm still checks inherited values and future own definitions', async () => {
  const source = 'type A={"0"?:string};type B={[i:uint32]:uint8};type C=A&B;'
    + 'const o:any={};const bad:any=Object.create({0:(4:=uint8)});';
  expect(evaluated(source + 'String((o is C) && !(bad is C));')).toBe('true');
  expect(await run(source + 'const x:C=o;o[0]="s";')).toMatchObject(refused);
});

test('equal value contracts merge without losing the residual signature', async () => {
  const source = 'type A={a:uint8};type B={[k:string]:uint8};type M={a:uint8,[k:string]:uint8};'
    + 'type C=A&B;const o:any={a:(1:=uint8)};';
  expect(evaluated(source + 'String(C===M && C!==A && (o is C));')).toBe('true');
  expect(await run(source + 'const x:C=o;o.extra="bad";')).toMatchObject(refused);
});

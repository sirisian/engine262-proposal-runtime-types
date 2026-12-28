import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-literal-freshness, #sec-object-callable-contributions. The key may
// become available only after a module has evaluated. Observe which bodies ran.
const local = 'const k=Symbol("m");';
const dep = 'export ' + local;
const load = 'import {k} from "dep";';
const view = 'interface V{[k]():string;}';
const wrong = '[k]():number{return 2;}';
const good = '[k]():string{return "ok";}';
const field = '[k]:function():string{return "ok";}';
const call = 'if(x[k]()!=="ok")throw new Error("dispatch");';
const literal = (members: string) => 'const x:V={' + members + '};';
const bad = literal(wrong);
const failure = (code: string, ...bodyEntries: string[]) => ({
  status: 'rejected', bodyEntries, errorClass: 'StaticTypeError',
  diagnostic: { code, phase: bodyEntries.length ? 'pre-evaluation' : 'static' },
});
const early = failure('RT_ASSIGNABILITY');
const runtime = { status: 'rejected', bodyEntries: ['main'], errorClass: 'TypeError' };
const ok = (...bodyEntries: string[]) => ({ status: 'fulfilled', bodyEntries });
const run = (main: string) => observeModuleGraph({ main });

test.each([
  ['direct', local + view + bad],
  ['unused', local + view + 'function f(){' + bad + '}'],
  ['well-known', (view + bad).replaceAll('[k]', '[Symbol.iterator]')],
  ['copy', local + view + 'const j=k;' + bad.replace('[k]', '[j]')],
  ['String', (view + bad).replaceAll('[k]', 'm')],
  ['computed String', (view + bad).replaceAll('[k]', '["m"]')],
  ['base', local + 'interface B{[k]():string;}interface V extends B{}' + bad],
  ['partial', local + 'interface V{}partial interface V{[k]():string;}' + bad],
  ['optional', local + 'interface V{[k]?():string;}' + bad],
  ['readonly', local + 'interface V{readonly [k]:()=>string;}' + bad],
  ['field', local + view + literal('[k]:function():number{return 2;}')],
  ['return', local + 'function make():{[k]():string}{return {' + wrong + '};}'],
  ['argument', local + 'function take(v:{[k]():string}){}take({' + wrong + '});'],
  ['nested', local + 'const y:{x:{[k]():string}}={x:{' + wrong + '}};'],
  ['parameter', local + 'interface V{[k](v:string):string;}' + literal('[k](v:number):string{return "x";}')],
  ['reference required', local + 'interface V{[k](ref v:string):void;}' + literal('[k](v:string):void{}')],
  ['value required', local + 'interface V{[k](v:string):void;}' + literal('[k](ref v:string):void{}')],
  ['widened reference', local + 'interface V{[k](ref v:string):void;}' + literal('[k](ref v:string|number):void{}')],
  ['generic result', local + 'interface V{[k]<T:type>(v:T):T;}' + literal('[k](v):string{return "x";}')],
  ['async', local + view + literal('async [k]():Promise.<number>{return 1;}')],
  ['generator', local + view + literal('*[k]():number{yield 1;}')],
  ['async generator', local + view + literal('async *[k]():number{yield 1;}')],
])('known mismatch before entry for %s', async (_name, main) => {
  expect(await run(main)).toMatchObject(early);
});

test('the consumer, producer and a re-export can own the key or interface', async () => {
  const prefix = 'import {V,k} from "owner";';
  const owner = 'import {j as k} from "dep";export {k};export ' + view;
  expect(await observeModuleGraph({ dep, main: load + view + bad })).toMatchObject(failure('RT_ASSIGNABILITY', 'dep'));
  expect(await observeModuleGraph({ owner: dep + 'export ' + view, main: prefix + bad }))
    .toMatchObject(failure('RT_ASSIGNABILITY', 'owner'));
  const graph = { dep: dep + 'export {k as j};', owner };
  expect(await observeModuleGraph({ ...graph, main: prefix + bad })).toMatchObject(failure('RT_ASSIGNABILITY', 'dep', 'owner'));
  expect(await observeModuleGraph({ ...graph, main: prefix + literal(good) + call })).toMatchObject(ok('dep', 'owner', 'main'));
});

test('a registered key is available through an initialized immutable export', async () => {
  const source = 'export const k=Symbol.for("m");';
  expect(await observeModuleGraph({ dep: source, main: load + view + bad })).toMatchObject(failure('RT_ASSIGNABILITY', 'dep'));
  expect(await observeModuleGraph({ dep: source, main: load + view + literal(good) + call })).toMatchObject(ok('dep', 'main'));
  // A registry lookup in the same source supplies no fresh declaration proof.
  expect(await run(source + view + bad)).toMatchObject(failure('RT_COMPUTED_MEMBER_NAME'));
});

test.each(['m', 'other'])('fresh keys are distinct even with description %s', async (description) => {
  const source = local + 'const j=Symbol("' + description + '");type V={[k]():string};';
  expect(await run(source + literal(good + ',[j]():number{return 1;}'))).toMatchObject(failure('RT_UNDECLARED_MEMBER'));
});

const generic = 'interface V{[k]<T:type>(v:T):T;}';
const fn = 'interface V{[k]:<T:type>(v:T)=>T;}';
const invoke = 'if(x[k].<string>("ok")!=="ok")throw 0;';
const adopted = generic + literal('[k](v:T):T{return v;}') + invoke;
test.each([
  ['method', adopted],
  ['function', fn + literal('[k]:function(v:T):T{return v;}') + invoke],
  ['arrow', fn + literal('[k]:(v:T):T=>v') + invoke],
  ['index', 'const x:{[p:symbol]:<T:type>(v:T)=>T}={[k](v){return v;}};' + invoke],
  ['shadow', 'function run<T:type>(){' + adopted + '}run.<number>();'],
  ['own binder', generic + literal('[k]<U:type>(v:U):U{return v;}') + invoke],
  ['selected arm', 'const x:{tag:"g",[k]<T:type>(v:T):T}|{tag:"s",[k](v:string):number}'
    + '={tag:"g",[k](v:T):T{return v;}};' + invoke],
])('creation and first specialization agree for %s', async (_name, body) => {
  expect(await run(local + body)).toMatchObject(ok('main'));
  expect(await observeModuleGraph({ dep, main: load + body })).toMatchObject(ok('dep', 'main'));
});

test('reference arguments still write through and check liveness', async () => {
  expect(await run(local + 'interface V{[k](ref v:string):void;}' + literal('[k](ref v:string):void{v="ok";}')
    + 'let u:string="";x[k](ref u);if(String(u)!=="ok")throw 0;')).toMatchObject(ok('main'));
  expect(await run(local + 'interface V{[k](ref v:uint8):void;}' + literal('[k](ref v:uint8):void{v=1;}')
    + 'const a:[].<uint8>=[1];let ref t=a[0];a.reserve(64);x[k](ref t);')).toMatchObject(runtime);
});

test('a producer-owned generic method has a usable binder at creation', async () => {
  const main = 'import {V,k} from "dep";' + literal('[k](v:T):T{return v;}') + invoke;
  expect(await observeModuleGraph({ dep: dep + 'export ' + generic, main })).toMatchObject(ok('dep', 'main'));
});

test.each([
  ['method, data', wrong + ',' + field],
  ['data, method', '[k]:1,' + good],
  ['callable data, method', '[k]:function():number{return 2;},' + good],
  ['two ordinary methods', '[k](){return 1;},[k](){return "ok";}'],
  ['getter, method', 'get [k]():number{throw 0;},' + good],
  ['displaced arrow', '[k]:()=>2,' + good],
  ['displaced inferred method', '[k](){return 2;},' + field],
])('only the effective member receives context for %s', async (_name, members) => {
  expect(await run(local + view + literal(members) + call)).toMatchObject(ok('main'));
});

test.each([
  ['data', good + ',[k]:1'],
  ['method', field + ',' + wrong],
  ['spread', '...{' + good + '},' + wrong],
  ['getter', 'get [k]():number{return 1;}'],
  ['setter', good + ',set [k](v:string){}'],
  ['invalid displaced body', '[k]():string{return 1;},' + field],
])('a conflict still fails for %s', async (_name, members) => {
  expect(await run(local + view + literal(members))).toMatchObject(early);
});

test('a typed group survives until a data definition replaces it', async () => {
  const group = '[k](v:string):string{return v;},[k](v:number):number{return v;}';
  expect(await run(local + 'const x={' + group + '};if(x[k]("ok")!=="ok"||x[k](42)!==42)throw 0;')).toMatchObject(ok('main'));
  expect(await run(local + 'interface V{[k](v:string):string;}'
    + literal(group + ',[k]:1,[k](v:string):string{return v;}') + 'if(x[k]("ok")!=="ok")throw 0;')).toMatchObject(ok('main'));
});

test('an unknown spread withdraws prior certainty and preserves later evidence', async () => {
  const start = local + view + 'const r:any={};';
  expect(await run(start + literal('...r,' + wrong))).toMatchObject(early);
  expect(await run(start + literal(wrong + ',...r'))).toMatchObject(runtime);
  expect(await run(local + view + 'const r:any={' + good + '};' + literal(wrong + ',...r') + call)).toMatchObject(ok('main'));
  expect(await run(local + view + 'function f(o:{[k]?:number}){' + literal(good + ',...o') + call + '}f({});'))
    .toMatchObject(ok('main'));
});

test('keys, coercions and displaced initializers retain source order and count', async () => {
  const start = local + view + 'let n=0;';
  expect(await run(start + literal('[(++n,k)]:(++n,1),[(++n,k)]():string{return "ok";}') + call + 'if(n!==3)throw 0;'))
    .toMatchObject(ok('main'));
  const obj = 'const obj:any={[Symbol.toPrimitive](){n++;return k;}};';
  expect(await run(start + obj + literal(wrong + ',[obj]:function():string{return "ok";}') + call + 'if(n!==1)throw 0;'))
    .toMatchObject(ok('main'));
  expect(await run(start + obj + literal('[obj]:1,' + wrong))).toMatchObject(early);
});

test('an own conflict differs from an uncertain or inherited member', async () => {
  const start = local + view;
  expect(await run(start + 'function unused(){const x:V={};}')).toMatchObject(ok('main'));
  expect(await run(start + 'Object.prototype[k]=function(){return "ok";};const x:V={};' + call)).toMatchObject(ok('main'));
  const inherited = '__proto__:{' + good + '}';
  expect(await run(start + literal(inherited) + call)).toMatchObject(ok('main'));
  expect(await run(start + literal(inherited + ',' + wrong))).toMatchObject(early);
  expect(await run((view + literal(inherited) + call).replaceAll('[k]', '["m"]'))).toMatchObject(ok('main'));
  expect(await run(start + literal(good + ',["__proto__"]:1'))).toMatchObject(failure('RT_UNDECLARED_MEMBER'));
});

test.each([['named', 'm'], ['computed', '[k]']])('accessor capabilities for %s members', async (_name, key) => {
  const writable = 'interface V{[k]:string;}';
  const read = 'interface V{readonly [k]:string;}';
  const getter = 'get [k]():string{return "ok";}';
  const check = (target: string, members: string) => run(local + (target + literal(members)).replaceAll('[k]', key));
  expect(await check(writable, getter)).toMatchObject(early);
  expect(await check(read, getter)).toMatchObject(ok('main'));
  expect(await check(writable, getter + ',set [k](v:string){}')).toMatchObject(ok('main'));
  expect(await check(writable, 'set [k](v:string){},' + getter)).toMatchObject(ok('main'));
  expect(await check(writable, '[k]:"ok",set [k](v:string){}')).toMatchObject(early);
  expect(await check(writable, 'get [k]():any{return "ok";},set [k](v:number){}')).toMatchObject(early);
});

test('checking never samples a getter', async () => {
  expect(await run(local + 'let n=0;interface V{readonly [k]:string;}'
    + literal('get [k]():string{n++;return "ok";}') + 'if(n!==1||x[k]!=="ok"||n!==2)throw 0;')).toMatchObject(ok('main'));
});

test('named members take precedence over residual Symbol contracts', async () => {
  expect(await run(local + 'type V={[k]():string,[p:symbol]:number};' + literal(good) + call)).toMatchObject(ok('main'));
  expect(await run(local + 'type V={[p:symbol|string]:()=>string};' + literal(good) + call)).toMatchObject(ok('main'));
  expect(await run(local + 'type V={[p:symbol|string]:()=>string};' + bad)).toMatchObject(early);
  expect(await run(local + 'type V={[p:symbol]:string};const o:{[k]:number}={[k]:1};function f(){const x:V=o;}'))
    .toMatchObject(early);
});

test('residual membership and conversion check actual keys', async () => {
  const start = local + 'type V={[p:symbol]:()=>string};const o:any={' + wrong + '};';
  expect(await run(start + 'if(o is V)throw 0;')).toMatchObject(ok('main'));
  expect(await run(start + 'const x:V=o;')).toMatchObject(runtime);
  expect(await run(local + 'type V={[p:symbol]:uint8|string,[q:symbol]:uint8};' + literal('[k]:1')
    + 'if(Reflect.typeOf(x[k])!==uint8)throw 0;')).toMatchObject(ok('main'));
});

test.each(['if(!(o is V))throw 0;', 'const x:V=o;'])('one read for overlapping domains in %s', async (operation) => {
  const source = local + 'type V={[p:symbol]:string,[q:symbol|string]:string};'
    + 'let n=0;const o:any={get [k](){n++;return "ok";}};';
  expect(await run(source + operation + 'if(n!==1)throw 0;')).toMatchObject(ok('main'));
  expect(await run(local + 'type V={[p:symbol]:string};const o:any={};Object.defineProperty(o,k,{get(){throw 0;}});'
    + operation)).toMatchObject(ok('main'));
  expect(await run(local + 'type V={[p:string]:string};const o:any={get [k](){throw 0;}};' + operation)).toMatchObject(ok('main'));
});

test.each(['get [k]():string{return "s";},...r,set [k](v:string){}',
  'set [k](v:string){},...r,get [k]():string{return "s";}'])('a spread can preserve an accessor half in %s', async (members) => {
  const body = 'interface V{[k]:string;}' + literal(members) + 'if(x[k]!=="s")throw 0;';
  expect(await run(local + 'const r:any={};' + body)).toMatchObject(ok('main'));
  expect(await run(local + 'function f(r:{[k]?:number}){' + body + '}f({});')).toMatchObject(ok('main'));
});

test('a spread can also replace the getter with data before the setter', async () => {
  const source = local + 'const r:any={[k]:"s"};interface V{[k]:string;}';
  expect(await run(source + literal('get [k]():string{return "s";},...r,set [k](v:string){}'))).toMatchObject(runtime);
  expect(await run(source + literal('...r,get [k]():string{return "s";}'))).toMatchObject(early);
});

test.each([generic + literal('[k](v:T):T{return v;},...r'), fn + literal('[k]:(v:T):T=>v,...r')])(
  'an uncertain replacement preserves binder scope in %s', async (body) => {
    expect(await run(local + 'const r:any={};' + body + invoke)).toMatchObject(ok('main'));
  },
);

test.each(['[k](v:T):T{return v;}', '[k]:((v:T):T=>v)', '[k]:function(v:T):T{return v;}'])(
  'a definite data write after an uncertain write displaces %s', async (member) => {
    const prefix = local + 'const r:any={};' + fn;
    const last = '[k]:function<U:type>(v:U):U{return v;}';
    expect(await run(prefix + literal(member + ',...r') + invoke)).toMatchObject(ok('main'));
    for (const replacement of [last, '...{' + last + '}']) {
      const body = literal(member + ',...r,' + replacement) + invoke;
      expect(await run(prefix + body)).toMatchObject({
        status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError',
        diagnostic: { code: 'RT_TYPE_EVALUATION', phase: 'pre-evaluation' },
      });
      expect(await run('type T=number;' + prefix + body)).toMatchObject(ok('main'));
    }
  },
);

test.each([
  ['V', '(0,{[k](v:T):T{return v;}})', ''],
  ['V', 'do { ({[k](v:T):T{return v;}}); }', ''],
  ['V', 'false || {[k](v:T):T{return v;}}', ''],
  ['V', 'b ? {[k](v:T):T{return v;}} : {[k](v:T):T{return v;}}', ''],
  ['[].<V>', '[{[k](v:T):T{return v;}}]', '[0]'],
  ['[string,V]', '["s",{[k](v:T):T{return v;}}]', '[1]'],
  ['[V,...[].<string>]', '[{[k](v:T):T{return v;}},...["s"]]', '[0]'],
  ['[string,V]', '[...["s"],{[k](v:T):T{return v;}}]', '[1]'],
  ['[...[].<V>]', '[...[],{[k](v:T):T{return v;}},...[]]', '[0]'],
])('a possible writer retains nested creation scope through %s in %s', async (type, value, path) => {
  const body = local + 'const b:any=true;const r:any={};' + fn
    + `const box:{child:${type}}={child:${value},...r};const x=box.child${path};` + invoke;
  expect(await run(body)).toMatchObject(ok('main'));
});

test('an uncertain tuple alignment cannot borrow the suffix binder', async () => {
  const body = local + 'const r:any={};const tail:any=[];' + fn
    + 'const box:{child:[...[].<string>,V]}={child:[{[k](v:T):T{return v;}},...tail],...r};';
  expect(await run(body)).toMatchObject({
    status: 'rejected', bodyEntries: [], errorClass: 'StaticTypeError', diagnostic: { code: 'RT_TYPE_EVALUATION' },
  });
});

test('only the surviving nested value must satisfy the receiving property', async () => {
  const body = 'const box:{child:{x:number}}={child:{x:"s"},...r};if(box.child.x!==3)throw 0;';
  expect(await run('const r:any={child:{x:3}};' + body)).toMatchObject(ok('main'));
  expect(await run('const r:any={};' + body)).toMatchObject(runtime);
});

test('residual value checks do not require a named writable slot', async () => {
  const source = local + 'type V={[p:symbol]:string};';
  expect(await run(source + literal('get [k]():string{return "ok";}'))).toMatchObject(ok('main'));
  expect(await run(source + literal('get [k]():number{return 1;}'))).toMatchObject(early);
  expect(await run(source + 'const o:any={};Object.defineProperty(o,k,{value:1,enumerable:true});const x:V=o;'))
    .toMatchObject(runtime);
});

test.each(['const x:V=o;', 'if(!(o is V))throw 0;'])('a matching Proxy key uses one ordered read in %s', async (op) => {
  const source = local + 'type V={[p:symbol]:string,[q:string|symbol]:string};let t="";'
    + 'const o:any=new Proxy({[k]:"s"},{ownKeys(v){t+="K";return Reflect.ownKeys(v);},'
    + 'getOwnPropertyDescriptor(v,key){t+="D";return Reflect.getOwnPropertyDescriptor(v,key);},'
    + 'get(v,key){t+="G";return v[key];}});' + op + 'if(t!=="KDG")throw 0;';
  expect(await run(source)).toMatchObject(ok('main'));
});

test('an explicit null prototype cannot supply a missing named method', async () => {
  expect(await run('const x:{m():string}={__proto__:null};')).toMatchObject(failure('RT_REQUIRED_MEMBER'));
});

test('a fresh spread preserves unaffected methods and accessor pairs', async () => {
  const withTag = 'interface V{tag:string;[k]():string;}';
  expect(await run(local + view + 'function f(){' + literal(wrong + ',...{}') + '}')).toMatchObject(early);
  expect(await run(local + withTag + literal(wrong + ',...({tag:"s"})'))).toMatchObject(early);
  expect(await run(local + 'interface V{[k]:string;}' + literal('get [k]():string{return "s";},...{},set [k](v:string){}')))
    .toMatchObject(ok('main'));
  expect(await run(local + view + literal(wrong + ',...{' + good + '}') + call)).toMatchObject(ok('main'));
});

test('a structural spread can have extra own keys', async () => {
  expect(await run(local + 'function f(o:{tag:string}){const x:{tag:string,[k]():string}={'
    + wrong + ',...o};' + call + '}const v={tag:"t",' + good + '};f(v);')).toMatchObject(ok('main'));
});

test('an excess Symbol copied by spread produces a source diagnostic', async () => {
  expect(await run(local + view + 'const j=Symbol("other");' + literal('...{[j]:42},' + good)))
    .toMatchObject(failure('RT_UNDECLARED_MEMBER'));
});

// #sec-typed-storage. Inspect the representation through the original alias.
// String(value) alone would mask an unconverted Boolean.
test.each(['o[k]=b', 'Reflect.set(o,k,b)'])('a Symbol index acquires storage for %s', async (write) => {
  const store = 'let b:any=true;' + write + ';';
  const source = local + 'type V={[p:symbol]:string};const o:any={[k]:"ok"};';
  expect(await run(source + 'const x:V=o;' + store + 'if(x!==o||o[k]!=="true")throw 0;')).toMatchObject(ok('main'));
  expect(await run(source + 'const match=o is V;' + store + 'if(o[k]!==true||!match)throw 0;')).toMatchObject(ok('main'));
  const numeric = local + 'const o:any={[k]:(1:=uint8)};const x:{[p:symbol]:uint8}=o;';
  expect(await run(numeric + 'let b:any="bad";' + write + ';')).toMatchObject(runtime);
});

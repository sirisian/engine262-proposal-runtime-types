import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const parent = 'class Parent<N:uint8>{m(text:string){return text;}}';
const other = 'class Other<N:uint8>{m(next:boolean){return "other";}}';
const child = (name: string, base: string) => `class ${name} extends ${base}{m(local:uint8){return "local";}}`;
const siblings = child('First', 'Selected.<9>') + child('Second', 'Selected.<9>');
const result = 'new First().m(text:"first")+"/"+new Second().m(next:true);';

test.each([
  ['', 'Selected.<9>'],
  ['partial class Parent { extra(){return this;} }', 'Selected.<N:9>'],
  ['class Parent<9>{m(text:string){return text;}}', '(Selected).<9>'],
  ['class Parent<9>{m(text:string){return text;}} partial class Parent<9>{extra(){}}', 'Selected.<10>'],
])('both siblings inherit the parent labels across %s with %s', (contribution, base) => {
  const source = parent + 'let Selected=Parent;' + contribution + child('First', base) + child('Second', base);
  expect(evaluated(source + 'new First().m(text:"one")+"/"+new Second().m(text:"two");')).toBe('one/two');
  expectStaticTypeError(source + 'new Second().m(missing:false);');
});

test.each([
  ['static block', 'class Parent<N:uint8>{m(text:string){return text;}static{Selected=Other;}}', ''],
  ['static field', 'class Parent<N:uint8>{m(text:string){return text;}static chosen=(Selected=Other);}', ''],
  ['partial key', parent, 'partial class Parent {[(Selected=Other,"side")](){}}'],
])('a fresh application transfers the actual %s write after capturing its operand', (_name, family, contribution) => {
  const source = other + family + 'let Selected=Parent;' + contribution + siblings;
  expect(evaluated(source + result)).toBe('first/other');
  expectStaticTypeError(source + 'new Second().m(text:"stale");');
});

const ordinary = 'class A{m(text:string){return text;}}class B{m(flag:boolean){return "changed";}}let Selected=A;';
test.each([
  ['case', 'class Family<9>{static{Selected=B;}}'],
  ['partial', 'partial class Family {[(Selected=B,"side")](){}}'],
])('the %s has no member effects before its first application', (_name, body) => {
  const source = ordinary + 'class Family<N:uint8>{}' + body + child('Before', 'Selected')
    + 'const applied=Family.<9>;' + child('After', 'Selected') + 'const after:any=new After();';
  expect(evaluated(source + 'new Before().m(text:"before")+"/"+after.m(flag:true);')).toBe('before/changed');
});

test('a case declared after its application was already eligible for selection', () => {
  expect(evaluated(ordinary + 'class Family<N:uint8>{} const app=Family.<9>;'
    + 'class Family<9>{static{Selected=B;}}const after:any=new Selected();after.m(flag:true);')).toBe('changed');
});

test('a partial registration visits matching completed constructors and each future application once', () => {
  expect(evaluated('let hits=0;class F<N:uint8>{}const old=F.<1>;const cached=F.<1>;'
    + 'partial class F<1>{[(hits++,"side")](){return "ok";}}const other=F.<2>;'
    + 'partial class F{[(hits++,"all")](){}}const future=F.<3>;const again=F.<3>;'
    + 'String(hits)+"/"+new old().side()+"/"+String(old===cached && future===again);')).toBe('4/ok/true');
});

test('a completed tuple preserves a reset binding, including through named arguments', () => {
  const src = ordinary + 'class F<N:uint8>{static{Selected=B;}}const first=F.<9>;'
    + 'Selected=A;const again=F.<N:9>;' + child('Derived', 'Selected');
  expect(evaluated(src + 'new Derived().m(text:"still A");')).toBe('still A');
  expectStaticTypeError(src + 'new Derived().m(flag:true);');
});

test('different written numbers may reuse a rounded tuple', () => {
  const src = ordinary + 'class F<N:float32>{static{Selected=B;}}const first=F.<0.1>;'
    + 'Selected=A;const again=F.<0.10000000149011612>;class Derived extends Selected{}const d:any=new Derived();';
  expect(evaluated(src + 'd.m(text:"still A")+"/"+String(first===again);')).toBe('still A/true');
});

test('unknown re-entry can populate the cache and install a partial through a saved family', () => {
  const src = ordinary + 'class F<N:uint8>{}const Saved=F;'
    + 'function install(){const first=F.<1>;partial class F{[(Selected=B,"side")](){}}}install();'
    + 'Selected=A;const second=Saved.<2>;class Derived extends Selected{}const d:any=new Derived();';
  expect(evaluated(src + 'd.m(flag:true);')).toBe('changed');
});

test('a later Script can extend an earlier family without changing its saved constructor', () => {
  expect(evaluatedSequence([ordinary + 'class F<N:uint8>{}const Saved=F;const Closed=F.<1>;',
    'partial class F {[(Selected=B,"side")](){}}Selected=A;const again=Saved.<1>;',
    'const before=Selected;const fresh=Saved.<2>;String(Closed===again)+"/"+String(before===A)+"/"+String(Selected===B);']))
    .toBe('true/true/true');
});

test('a local binding written by a selected case can change on application', () => {
  const src = 'function run(){' + ordinary + 'class F<N:uint8>{}class F<9>{static{Selected=B;}}'
    + 'const x=F.<9>;class After extends Selected{}const d:any=new After();return d.m(flag:true);}run();';
  expect(evaluated(src)).toBe('changed');
});

test.each([
  ['Late=B;S=B;', 'let Late;'],
  ['S=Late;S=B;', 'class Late{}'],
])('a TDZ failure precedes subsequent writes in the initializer: %s', (body, later) => {
  const src = 'class A{}class B{}let S=A;class F<N:uint8>{static{' + body + '}}const app=F.<9>;'
    + 'class Derived extends S{}const ok:A=new Derived();' + later;
  expect(observeScript(src)).toMatchObject({ bodyEntered: true, errorClass: 'ReferenceError' });
});

test('a throwing initialization leaves its visible effects and does not complete the specialization', () => {
  expect(evaluated('let hits=0;class F<N:uint8>{static{hits++;if(hits===1)throw "retry";}}'
    + 'try{F.<9>;}catch(e){}const fresh=F.<9>;const again=F.<9>;String(hits)+"/"+String(fresh===again);')).toBe('2/true');
});

test('a producer and a re-export expose the established inherited member to the consumer', async () => {
  const dep = parent + 'let Selected=Parent;' + child('First', 'Selected.<9>') + 'export ' + child('Second', 'Selected.<9>');
  const modules = { dep, relay: 'export {Second} from "dep";' };
  const start = 'import {Second} from "relay";';
  expect(await observeModuleGraph({ ...modules, main: start + 'if(new Second().m(text:"ok")!=="ok")throw "wrong";' }))
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['dep', 'relay', 'main'] });
  const invalid = await observeModuleGraph({ ...modules, main: start + 'new Second().m(missing:false);' });
  expect(invalid.status).toBe('rejected');
  expect(invalid.bodyEntries).not.toContain('main');
});

test('a partial field is refused before the script runs', () => {
  expect(observeScript(parent + 'partial class Parent {static changed=1;}'))
    .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
});

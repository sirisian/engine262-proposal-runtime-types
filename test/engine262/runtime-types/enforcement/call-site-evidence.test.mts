import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const generic = 'class C<T: type> { constructor(x: T) {} } ';
const delayed = 'function f() { new C.<uint8>("s"); }';
const replacement = 'class R<T:type>{constructor(x:string){}}';
const tryCall = 'try{f();"called"}catch(e){e.name;}';
const derived = 'class B{n(y:uint8):uint8 where y>3 where return>4{return y;}}class D extends B{n(x:uint8):uint8 where return>0{return x;}}';

test('a later Script can replace the lexical constructor, even in an explicit application', () => {
  const start = generic + delayed;
  expect(observeScript(start)).toMatchObject({ bodyEntered: true, completion: { Type: 'normal' } });
  expect(evaluatedSequence([start + '"ready";', replacement + 'globalThis.C=R;' + tryCall])).toBe('TypeError');
  expect(evaluatedSequence([start + '"ready";', replacement + 'C=R;' + tryCall])).toBe('called');
  expect(evaluatedSequence([start + 'const Original=C;"ready";', replacement + 'C=R;' + tryCall, 'C=Original;' + tryCall])).toBe('TypeError');
});

test.each([
  generic + delayed + 'f();',
  generic + 'if(false){new C.<uint8>("s");}',
  generic + 'const Saved=C;function f(){new Saved.<uint8>("s");}',
  'function f(){' + generic + 'new C.<uint8>("s");}',
])('a known constructor checks the supplied argument before execution in %s', (source) => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: { phase: 'static', code: 'RT_ASSIGNABILITY' } });
});

test('module scope closes the constructor origin only while the binding is stable', async () => {
  expect(await observeModuleGraph({ main: generic + delayed })).toMatchObject({
    status: 'rejected', bodyEntries: [], diagnostic: { phase: 'static', code: 'RT_ASSIGNABILITY' },
  });
  expect(await observeModuleGraph({ main: 'export ' + generic + delayed + 'export function set(x){C=x;}' }))
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
});

test('the inherited entry uses the method reached when the deferred body runs', async () => {
  const source = derived + 'function never(){new D().n(2);}';
  expect(observeScript(source)).toMatchObject({ bodyEntered: true, completion: { Type: 'normal' } });
  expect(await observeModuleGraph({ main: source })).toMatchObject({
    status: 'rejected', bodyEntries: [], diagnostic: { phase: 'pre-evaluation', code: 'RT_WHERE_UNSATISFIED' },
  });
  const start = derived + 'function f(){return new D().n(2);}"ready";';
  expect(evaluatedSequence([start, tryCall])).toBe('TypeError');
  expect(evaluatedSequence([start, 'class R{n(x:uint8){return 7;}}D=R;String(f());'])).toBe('7');
  expect(evaluatedSequence([start, 'let reads=0;Object.defineProperty(D.prototype,"n",{get(){reads++;return x=>7;}});String(f())+"/"+reads;'])).toBe('7/1');
});

const array = 'let a:[].<uint8>=[(1:=uint8)];';
test.each([
  array + 'a.includes("s");',
  array + 'a["indexOf"]("s");',
  array + 'const b=a;b.lastIndexOf("s");',
  array + 'a.includes((2:=uint16));',
  array + 'a.push("s");',
  'let a:[].<uint8>=[(((1):=uint8)),2];a.includes("s");',
  'let a:[].<uint8>=[(1n:=uint8)];a.includes("s");',
  'let a:[].<uint8>=[];a.includes((1:=uint16));',
])('an intrinsic numeric conversion preserves Array checking in unreachable code in %s', (source) => {
  expect(observeScript('if(false){' + source + '}')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' },
  });
});

test('a proven conversion preserves the operation and the extent contract', async () => {
  expect(evaluated(array + 'String(a.includes((1:=uint8),(0:=uint64)));')).toBe('true');
  expect(observeScript('let a:[1].<uint8>=[(1:=uint8)];a.push(2);')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_FIXED_EXTENT_STORE', phase: 'static' },
  });
  expect(await observeModuleGraph({ main: array + 'a.includes("s");' })).toMatchObject({
    status: 'rejected', bodyEntries: [], diagnostic: { code: 'RT_ASSIGNABILITY', phase: 'static' },
  });
});

test.each([
  array + 'a.includes=x=>x;',
  array + 'const b=a;b.includes=x=>x;',
  array + 'function change(b){b.includes=x=>x;}change(a);',
  'Array.prototype.includes=x=>x;' + array,
  array + 'Object.defineProperty(a,"includes",{get(){return x=>x;}});',
])('a converted element leaves replacement methods observable in %s', (prefix) => {
  expect(evaluated(prefix + 'a.includes("s");')).toBe('s');
});

test('the proof cannot inspect a getter, assume a prior binding or freeze a later lookup', () => {
  expect(evaluatedSequence(['Array.prototype.includes=x=>x;"ready";', array + 'a.includes("s");'])).toBe('s');
  expect(evaluatedSequence(['const uint8=uint16;"ready";', 'if(false){' + array + 'a.includes("s");}"ok";'])).toBe('ok');
  expect(evaluatedSequence(['let reads=0;Object.defineProperty(globalThis,"uint8",{get(){reads++;return uint16;}});"ready";',
    'if(false){' + array + 'a.includes(1);}String(reads);'])).toBe('0');
  expect(evaluatedSequence([array + 'function read(){return a.includes(1);}"ready";', 'a.includes=x=>"s";read();'])).toBe('s');
});

const installer = 'class Wrap{constructor(n:number){Array.prototype.includes=x=>x;}}"ready";';
const typeGetter = 'Object.defineProperty(globalThis,"Byte",{get(){Array.prototype.includes=x=>x;return uint16;}});"ready";';
test.each([array, 'let a:[].<uint8>=[1];'])('a separate conversion can replace the method of %s', (decl) => {
  // #sec-intrinsic-array-contracts: the type gives the signature, and proves nothing about what the call returns.
  const kind = 'typeof found==="number"?"replaced":"original";';
  expect(evaluatedSequence([installer, decl + '(1:=Wrap);const found=a.includes(2);' + kind])).toBe('replaced');
  expect(evaluatedSequence([typeGetter, decl + '(1:=Byte);const found=a.includes(2);' + kind])).toBe('replaced');
  // A getter needed for type evaluation can run before the Script body.
  expect(evaluatedSequence([typeGetter, decl + 'const found=a.includes(2);(1:=Byte);' + kind])).toBe('replaced');
  expect(evaluated(decl + '(1:=uint8);const found=a.includes(2);' + kind)).toBe('original');
  expectStaticTypeError(decl + '(1:=uint8);a.includes("s");');
});

import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript, ok } from '../harness.mts';

// #table-narrowing-forms. The right operand starts after the left one has
// been read. An allocation on the left must also stay private.
test.each([
  "function f(a: [].<uint8>) { if (a === []) {} }",
  "function f(o: object) { if (o !== {}) {} }",
  "function f(g: () => void) { if (g === (() => {})) {} }",
  "function f(o: object) { switch (o) { case {}: return 1; } return 0; }",
  'function f(o:object){ if (o === /x/) {} }',
  'function f(o:object){ if (o === function(){}) {} }',
  'function f(o:object){ if (o === class {}) {} }',
  'function f(c:object){ class R{} if (c === (new R())) {} }',
  'class R{} function f(){const o:uint8=1; if (o === new R()) {} } f();',
  'class R{} const X=R; function f(c:R){ if (new X() !== c) {} }',
  'class R{} const X=R; function f(c:R){ switch (c) {default:break; case new X():return;} }',
  'class R{} const X=R; function f(c:R){ switch (new X()) {case c:return;} }',
  'function f(o:object){ class K<T:type>{} switch (o) {case new K.<string>():return;} }',
  'function f(o:object){ class R{constructor(){return this;}} if (o === new R()) {} }',
  'function f(o:object){ class R{constructor(){return 1;}} if (o === new R()) {} }',
  'function f(o:object){ class R{constructor(){function g(){return o;}}} if (o === new R()) {} }',
  'let saved:object={}; class R{constructor(){saved=this;}} if (saved === new R()) {}',
  'const o:object={}; class R{} const X=R; R=class {constructor(){return o;}}; if (o === new X()) {}',
])('a strict comparison with a distinct identity is refused: %s', (source) => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError',
    diagnostic: { rule: 'rt-impossible-test', phase: 'static', arguments: ['"a fresh value"'] } });
});

test.each([
  "value class C { x: uint8 = 1; } function f(c: C) { if (c === new C()) {} }",
  'class R{} const X=R; function f(x:any){if (x === new X()) {}}',
  "function f(c: Composite.<{ x: uint8 }>) { if (c === Composite.<{ x: uint8 }>({ x: (1 := uint8) })) {} } 'ok';",
  "class D { constructor() { return {}; } } function f(d: D) { if (d === new D()) {} } 'ok';",
  "function f(x) { return x === []; } 'ok';",
])("a comparison with a value that may already exist is accepted: %s", (source) => expect(ok(source)).toBe(true));

test('a value class compares by fields in either order and in a switch', () => {
  const head = 'value class C{x:uint8=1;} const V=C; ';
  for (const guard of ['if (c === new V()) return "same";', 'if (new V() === c) return "same";',
    'switch (c) {case new V():return "same";}']) {
    expect(evaluated(head + `function f(c:C){${guard} return "different";}`
      + 'const x:C=new V(); let s=f(x); x.x=2; s+"/"+f(x);')).toBe('same/different');
  }
  expect(evaluated('type K=Composite.<{x:uint8}>; const a:K=Composite({x:1});'
    + 'if (a === Composite.<{x:uint8}>({x:1})) {"same";} else {"different";}')).toBe('same');
});

test.each([
  'class R{constructor(){saved=this;}} if (new R() === saved)',
  'class R{x=(saved=this);} if (new R() === saved)',
  'if (class {static {saved=this;}} === saved)',
  'function mark(c){saved=c.objectContext;} if (({@mark x:1}) === saved)',
  'class R{constructor(){return saved;}} if (saved === new R())',
  'class B{constructor(){return saved;}} class R extends B{} if (saved === new R())',
  'class B{} class R extends B{} const X=R; Object.setPrototypeOf(R,class {constructor(){return saved;}}); if (saved === new X())',
  'class R{} R=class {constructor(){return saved;}}; if (saved === new R())',
  'class K<T:type>{} class K<string>{constructor(){return saved;}} const X=K; if (saved === new X.<string>())',
  'function replace(c){return class extends c.type{constructor(){super();return saved;}};} @replace class R{} if (saved === new R())',
])('an identity can be published or reused: %s', (body) => {
  expect(evaluated('let saved:object={}; ' + body + ' {"yes";} else {"no";}')).toBe('yes');
});

test('a fresh result is still an ordinary value outside a guard', () => {
  expect(evaluated('class R{} const X=R; function f(o:object){return o===new X();} String(f(new X()));')).toBe('false');
});

test('a shadow or a later Script can supply a different constructor', () => {
  expect(evaluated('class R{} function f(R:any,o:object){if(o===new R())return "yes";return "no";}'
    + 'const a={}; f(class{constructor(){return a;}},a);')).toBe('yes');
  expect(evaluatedSequence(['class R{} function f(o:object){if(o===new R())return "yes";return "no";} "ready";',
    'const a={}; R=class{constructor(){return a;}}; f(a);'])).toBe('yes');
});

test('selection observes the captured discriminant and the whole case-block scope', () => {
  expect(evaluated('let saved:object={}; class R{constructor(){saved=this;}}'
    + 'switch (new R()){case saved:"yes";break;default:"no";}')).toBe('yes');
  expect(evaluated('class R{} const X=R; function f(c:R){switch(c){case new X():return;default:let X:any;}}'
    + 'let out="";try{f(new R());}catch(e){out=e.name;}out;')).toBe('ReferenceError');
});

test('the later reference reads once and a grown array still invalidates its location', () => {
  expect(evaluated('let saved:object={};let reads=0;const obj={get x(){reads++;return saved;}};let ref r=obj.x;'
    + 'class C{constructor(){saved=this;}} if(new C()===r){String(reads);}else{"fail";}')).toBe('1');
  expect(evaluated('let a:[].<uint8>=[9];let ref r=a[0];value class V{x:uint8=9;constructor(v:uint8){this.x=v;}}'
    + 'const K=V;let out="";try{if(new K(9)===new K((a.reserve(64),r)))out="yes";}catch(e){out=e.name+"/"+e.message;}out;'))
    .toMatch(/^TypeError\/.*array.*grown/);
});

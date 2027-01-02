import { expect, test } from 'vitest';
import { evaluated, expectEarlyError, expectThrownKind } from '../harness.mts';

test('a computed constructor property is an ordinary method', () => {
  expect(evaluated("class C { ['constructor'](a:uint8):uint8{return a;} } const c=new C(); String(c['constructor'](3));")).toBe('3');
});

test('an input to allocation is outside the covariant instance contract', () => {
  expect(evaluated(`
    class Some<out T:type>{readonly value:T; constructor(value:T){this.value=value;}}
    String(new Some(1).value);
  `)).toBe('1');
  expectEarlyError("class C<out T:type> { ['constructor'](input:T):void{} }", 'SyntaxError');
  expectEarlyError('class C<out T:type> { update(input:T):void{} }', 'SyntaxError');
});

test('absence is compared before dispatch even when the signature allows null', () => {
  expect(evaluated(`
    let calls = 0;
    class P { operator==(p:P|null):boolean { calls++;return true; } }
    function eq(p:P|null,q:P|null):boolean { return p == q; }
    const p = new P();
    [eq(p,null),eq(null,p),eq(null,null),p!=null,undefined==p,eq(p,p),calls].join();
  `)).toBe('false,false,true,true,false,true,1');
});

test('a generator operator installs a non-enumerable iterator using its receiver', () => {
  expect(evaluated(`
    class C { n:uint8=2; *operator...():uint8{yield 1;yield this.n;} }
    const c=new C();
    String(Object.getOwnPropertyDescriptor(C.prototype, Symbol.iterator).enumerable) + [...c].join() + [...c].join();
  `)).toBe('false1,21,2');
});

test('both generator spellings check the yield boundary after erasure', () => {
  expect(evaluated('function* g():Generator.<1,void,void>{yield 1;} String(g().next().value);')).toBe('1');
  expectThrownKind('function* g():Generator.<1,void,void>{const n:any=2;yield n;} g().next();', 'TypeError');
  expectThrownKind("class C{ *operator...():uint8{const n:any='bad';yield n;} } [...new C()];", 'TypeError');
});

test('a buffer-backed span cannot be proxied, ordinary arrays still can', () => {
  expectThrownKind('new Proxy(Span.<uint8>(new ArrayBuffer(2)),{});', 'TypeError');
  expect(evaluated("new Proxy(['ok'], {})[0];")).toBe('ok');
});

test('a static compound operator updates the class without replacing the binding', () => {
  expect(evaluated(`
    class A { static n:number=0; static operator+=(v:number) {this.n += v;} }
    const same = A;
    A += 5;
    String(A === same) + String(A.n);
  `)).toBe('true5');
});

test('untyped iteration selects the first declared yield overload', () => {
  expect(evaluated("class C { *operator...():uint8{yield 1;} *operator...():string{yield 'x';} } [...new C()].join();")).toBe('1');
});

test('a lane preference is a readonly width usable in a vector type', () => {
  expect(evaluated('String(float32.preferredLanes);')).toBe('1');
  expect(evaluated('String(type vector.<float32, float32.preferredLanes>);')).toBe('vector.<float32, 1>');
  expect(evaluated('String(string.preferredLanes);')).toBe('undefined');
  expectEarlyError('float32.preferredLanes = 32;', 'StaticTypeError');
});

const sequences = `
  let log="";
  class C {
    *operator...():uint8 { log+="X";yield 1; }
    *operator...():string { try { log+="Y";yield "y";yield "z"; } finally { log+="!"; } }
  }
  const c=new C();
`;

test('a spread uses the requested element type and leaves protocol calls unchanged', () => {
  expect(evaluated(`${sequences}
    class D extends C {}
    const a:[].<string>=[...new D()];
    const b:[].<any>=[...c];
    [log,a.join(""),b.join(),c[Symbol.iterator]().next().value].join();
  `)).toBe('Y!X,yz,1,1');
  expect(evaluated(`${sequences}for(const x:string of c){log+=x;break;}log;`)).toBe('Yy!');
});

test('typed iteration can request a tuple with a closed binding pattern or an array element type', () => {
  expect(evaluated(`
    class Grid {
      *operator...():int32 { yield* [1,2,3]; }
      *operator...():[int32,int32] { yield* [[0,1],[1,2],[2,3]]; }
    }
    const g=new Grid();
    let out="";
    for (const [x:int32,y:int32] of g) out+=String(x)+String(y);
    const pairs:[].<[int32,int32]>=[...g];
    [out,pairs.join(":"),[...g].join("")].join();
  `)).toBe('011223,0,1:1,2:2,3,123');
});

test('iteration reads the actual protocol method once, even after replacement', () => {
  expect(evaluated(`${sequences}
    Object.defineProperty(c,Symbol.iterator,{get(){log+="*";return function*(){yield "other";};}});
    const a:[].<string>=[...c]; log+a.join();
  `)).toBe('*other');
  expect(evaluated(`${sequences}
    let output="";
    for (const x of c) output+=String(x);
    output+log;
  `)).toBe('1X');
});

test('ambiguous and incompatible destinations fail before any iterator body runs', () => {
  for (const target of ['uint8|string', 'boolean']) {
    expect(evaluated(`${sequences}
      try { const a:[].<${target}>=[...c]; } catch(e) { log+=e.name; }
      log;
    `)).toBe('TypeError');
  }
});

test('iteration uses declaration bindings and rechecks the selected yield after erasure', () => {
  expect(evaluated(`
    type Label=string;
    class C { *operator...():uint8 {yield 1;} *operator...():Label {yield "B";} }
    function read(){type Label=boolean;const a:[].<string>=[...new C()];return a.join();}
    read();
  `)).toBe('B');
  expect(evaluated(`
    class C<T:type> { *operator...():uint8 {yield 1;} *operator...():T {let v:any="g";yield v;} }
    const a:[].<string>=[...new C.<string>()];a.join();
  `)).toBe('g');
  expectThrownKind(`
    class C { *operator...():string {yield "x";} *operator...():uint8 {let v:any="bad";yield v;} }
    const a:[].<uint8>=[...new C()];
  `, 'TypeError');
});

test('Proxy.revocable checks the same storage brands without consulting traps', () => {
  expect(evaluated(`
    let calls=0;
    const s=Span.<uint8>(new ArrayBuffer(2));
    const handler={get(){calls++;}};
    try { Proxy.revocable(s,handler); } catch(e) { [e.name,calls].join(); }
  `)).toBe('TypeError,0');
});

import { expect, test } from 'vitest';
import { expectStaticTypeError, ok, evaluated, expectThrown } from '../harness.mts';

// #sec-interfaces-semantics
test("rejects interface index bad", () => {
  expectStaticTypeError("interface I { [key: string]: uint8; }\nvalue class C implements I { x: string = \"s\"; }");
});

test("rejects interface index generic bad", () => {
  expectStaticTypeError("interface I<T:type>{[k:string]:T;} value class C implements I.<uint8>{x:string=\"s\";}");
});

test("rejects interface index inherited bad", () => {
  expectStaticTypeError("interface I {[k:string]:uint8;} value class A {x:string=\"s\";} value class B extends A implements I {}");
});

test("rejects interface alias bad", () => {
  expectStaticTypeError("interface I { x: uint8; }\ntype Alias = I;\nclass C implements Alias {}");
});

test("rejects interface alias chain bad", () => {
  expectStaticTypeError("interface I{x:uint8;} type A=I;type B=A;class C implements B{}");
});

test("rejects interface alias bad type", () => {
  expectStaticTypeError("interface I {x:uint8;} type A=I; value class C implements A {x:string=\"s\";}");
});

test("rejects interface generic named", () => {
  expectStaticTypeError("interface I<A: type, B: type> { x: A; y: B; }\nvalue class C implements I.<B: string, A: uint8> {\n  x: string = \"s\";\n  y: uint8 = 1;\n}");
});

test("rejects interface generic named bad bound", () => {
  expectStaticTypeError("interface I<T:type extends uint8>{x:T;} value class C implements I.<T:string>{x:string=\"s\";}");
});

test("rejects interface generic missing", () => {
  expectStaticTypeError("interface I<T:type>{} class C implements I {}");
});

test("accepts interface index good", () => {
  expect(ok("interface I{[k:string]:uint8;} value class C implements I{x:uint8=1;}")).toBe(true);
});

test("accepts interface index symbol good", () => {
  expect(ok("interface I{[k:symbol]:uint8;} value class C implements I{x:string=\"s\";}")).toBe(true);
});

test("accepts interface index exempt", () => {
  expect(ok("interface I{x:string;[k:string]:uint8;} value class C implements I{x:string=\"s\";}")).toBe(true);
});

test("accepts interface index method", () => {
  expect(ok("interface I{[k:string]:uint8;} class C implements I{x():void{}}")).toBe(true);
});

test("accepts interface index method exempt good", () => {
  expect(ok("interface I{m():void;[k:string]:uint8;} class C implements I{m():void{}}")).toBe(true);
});

test("accepts interface alias good", () => {
  expect(ok("interface I{x:uint8;} type Alias=I; value class C implements Alias{x:uint8=1;} let x:I=new C();")).toBe(true);
});

test("accepts interface alias good declaration", () => {
  expect(ok("interface I{x:uint8;} type Alias=I; value class C implements Alias{x:uint8=1;}")).toBe(true);
});

test("accepts interface generic positional good", () => {
  expect(ok("interface I<A:type,B:type>{x:A;y:B;} value class C implements I.<uint8,string>{x:uint8=1;y:string=\"s\";}")).toBe(true);
});

test("accepts interface generic named good", () => {
  expect(ok("interface I<A:type,B:type>{x:A;y:B;} value class C implements I.<B:string,A:uint8>{x:uint8=1;y:string=\"s\";}")).toBe(true);
});

test("accepts interface default good", () => {
  expect(ok("interface I<T:type=uint8>{x:T;} value class C implements I{x:uint8=1;}")).toBe(true);
});

test("index method assignment", () => {
  expect(ok("interface I{[k:string]:uint8;}class C implements I{m():string{return 's';}}const c:I=new C();")).toBe(true);
});

test("index symbol bad", () => {
  expectStaticTypeError("const k=Symbol();interface I{[k:symbol]:uint8;}value class C implements I{[k]:string='s';}");
});

test("index symbol exempt", () => {
  expect(ok("const k=Symbol();interface I{[k]:string;[key:symbol]:uint8;}value class C implements I{[k]:string='s';}")).toBe(true);
});

test("alias reflection", () => {
  expect(evaluated("interface I{x:uint8;}type Alias=I;value class C implements Alias{x:uint8=1;}String(Reflect.isAssignable(type C,type I));")).toBe("true");
});

test("alias generic", () => {
  expect(ok("interface I<T:type>{x:T;}type Alias<T:type>=I.<T>;value class C implements Alias.<uint8>{x:uint8=1;}let i:I.<uint8>=new C();")).toBe(true);
});

test("alias shadow good", () => {
  expect(ok("interface I{x:uint8;}function unused(){interface I{y:string;}type Alias=I;value class C implements Alias{y:string='s';}let i:I=new C();}")).toBe(true);
});

test("alias shadow bad", () => {
  expectStaticTypeError("interface I{x:uint8;}type Outer=I;function unused(){interface I{y:string;}value class C implements Outer{x:uint8=1;}let i:I=new C();}");
});

test("implements noninterface", () => {
  expectStaticTypeError("type Alias={x:uint8};value class C implements Alias{x:uint8=1;}");
});

test("implements primitive", () => {
  expectStaticTypeError("type Alias=uint8;class C implements Alias{}");
});

test("generic dependent default", () => {
  expect(ok("interface I<A:type=uint8,B:type=A>{x:B;}value class C implements I{x:uint8=1;}let i:I=new C();")).toBe(true);
});

test("generic class implements", () => {
  expect(ok("interface I<T:type>{x:T;}value class C<T:type extends value> implements I.<T>{x:T;constructor(x:T){this.x=x;}}let i:I.<uint8>=new C.<uint8>(1);")).toBe(true);
});

test('an empty generic interface admits a value while its declared application retains its identity', () => {
  const head = 'interface I<T:type>{} class C implements I.<uint8>{} ';
  expect(evaluated(head + 'let i:I.<string>=new C(); '
    + '[i instanceof C, Reflect.isAssignable(type C,type I.<uint8>), Reflect.isAssignable(type C,type I.<string>)].join("/");')).toBe('true/true/false');
  expectStaticTypeError('interface I<T:type>{x:T;} class C implements I.<uint8>{x:uint8=1;} let i:I.<string>=new C();');
});

test("generic index inherited", () => {
  expectStaticTypeError("interface I{[k:string]:uint8;}value class B<T:type extends value>{x:T;constructor(x:T){this.x=x;}}value class C extends B.<string> implements I{}");
});

test("alias same spelling", () => {
  expect(ok("interface Outer{x:uint8;}type Alias=Outer;function unused(){interface Inner{y:string;}type Alias=Inner;value class C implements Alias{y:string=\"s\";}let i:Inner=new C();}")).toBe(true);
});

test("interface generic named alias", () => {
  expect(ok("interface I<A:type,B:type>{x:A;y:B;}type Alias=I.<B:string,A:uint8>;value class C implements Alias{x:uint8=1;y:string=\"s\";}" )).toBe(true);
});

test("interface invalid default", () => {
  expectStaticTypeError("interface I<T:type extends uint8=string>{x:T;}value class C implements I{x:string=\"s\";}");
});

test('a closed generic alias keeps its supplied arguments', () => {
  expectStaticTypeError('interface I<T:type>{x:T;}type Alias=I.<uint8>;value class C implements Alias{x:string="s";}');
  expect(ok('interface I<T:type>{x:T;}type Alias=I.<uint8>;value class C implements Alias{x:uint8=1;}let i:I.<uint8>=new C();')).toBe(true);
});

test('a selected interface case includes its operator obligations', () => {
  const family = 'interface I<T:type>{}interface I<boolean>{operator<(rhs:boolean):boolean;}';
  expectStaticTypeError(family + 'class C implements I.<T:boolean>{}');
  expect(ok(family + 'class C implements I.<T:boolean>{operator<(rhs:boolean):boolean{return true;}}')).toBe(true);
});

test('named arguments specialize operator contracts', () => {
  const head = 'interface I<A:type,B:type>{operator<(rhs:A):B;}';
  expectStaticTypeError(head + 'class C implements I.<B:boolean,A:uint8>{operator<(rhs:string):boolean{return true;}}');
  expect(ok(head + 'class C implements I.<B:boolean,A:uint8>{operator<(rhs:uint8):boolean{return true;}}')).toBe(true);
});

test('public accessor backing contributes no key to an interface index signature', () => {
  const head = 'interface I { [key: string]: string; } ';
  expect(evaluated(head + 'class B { accessor x: uint8 = 1; } class D extends B implements I {} '
    + 'String(Reflect.ownKeys(new D()).length);')).toBe('0');
  expect(evaluated('const key = Symbol(); interface I { [k: symbol]: string; } '
    + 'class C<T: type> implements I { accessor [key]: T; } String(Reflect.ownKeys(new C.<uint8>()).length);')).toBe('0');
  for (const body of ['accessor x: uint8 = 1; x: uint8 = 1;', 'x: uint8 = 1; accessor x: uint8 = 1;']) {
    expectStaticTypeError(head + 'class C implements I {' + body + '}');
  }
});

test('a named interface property uses the effective declaration for both strings and symbols', () => {
  for (const key of ['x', '[k]']) {
    const head = 'const k = Symbol(); interface I { ' + key + '(): string; } ';
    const method = key + '(): string { return "method"; }';
    const accessor = 'accessor ' + key + ': uint8 = 1;';
    expect(evaluated(head + 'class C implements I {' + accessor + method + '} const c: I = new C(); '
      + (key === 'x' ? 'c.x();' : 'c[k]();'))).toBe('method');
    expectStaticTypeError(head + 'class C implements I {' + method + accessor + '}');
  }
});

test('closed interface checks use a computed key once and still check real own storage', () => {
  const head = 'const k = Symbol(); let calls = 0; function key() { calls++; return k; } interface I { [k: symbol]: string; } ';
  expect(evaluated(head + 'class C implements I { accessor [key()]: uint8 = 1; } String(calls);')).toBe('1');
  expectThrown(head + 'class C implements I { [key()]: uint8 = 1; }', 'incompatible field');
});

test('a computed name can supply or replace a named interface member at class definition', () => {
  const head = 'let calls = 0; function key(k) { calls++; return k; } interface I { x: uint8; } ';
  expect(evaluated(head + 'class B { accessor [key("x")]: uint8 = 1; } class C extends B implements I {} '
    + 'String(calls);')).toBe('1');
  expect(evaluated(head + 'class C implements I { x(): string { return "method"; } accessor [key("x")]: uint8 = 2; } '
    + 'const c: I = new C(); String(c.x);')).toBe('2');
  expectThrown(head + 'class C implements I { accessor x: uint8 = 2; [key("x")](): string { return "method"; } }', 'incompatible member x');
  expectThrown(head + 'class C implements I { accessor [key("z")]: uint8 = 1; }', 'missing member x');
  expectStaticTypeError(head + 'class C implements I { accessor [key("x")]: uint8 = 1; x(): uint8 { return 1; } }');
  expectStaticTypeError(head + 'class B { x: string = "bad"; } class C extends B implements I { get [key("x")](): uint8 { return 1; } }');
  expectStaticTypeError(head + 'const choice: any = true; class C implements I { accessor [choice ? "a" : "b"]: uint8 = 1; }');
  expectStaticTypeError('interface I { readonly x: uint8; } function key() { return "x"; } '
    + 'class C implements I { get x(): string { return "bad"; } set [key()](v: any) {} }');
});

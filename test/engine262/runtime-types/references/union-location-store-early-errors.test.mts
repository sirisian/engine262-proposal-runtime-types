import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';

test("direct unused", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){g()=\"bad\";}");
});

test("direct executed", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){g()=\"bad\";}f(a);");
});

test("grouped unused", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){(g())=\"bad\";}");
});

test("grouped executed", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){(g())=\"bad\";}f(a);");
});

test("destructuring unused", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){[g()]=[\"bad\"];}");
});

test("destructuring executed", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){[g()]=[\"bad\"];}f(a);");
});

test("alias unused", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){let ref r=g();r=\"bad\";}");
});

test("alias executed", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){let ref r=g();r=\"bad\";}f(a);");
});

test("same program happens to select writable String arm", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){g()=\"bad\";}f(b);");
});

test("same referent type alternatives", () => {
  expect(ok("let n:uint8=1;function a():ref uint8{return ref n;}function f(g:(()=>ref uint8)|((x?:number)=>ref uint8)){g()=2;}f(a);")).toBe(true);
});

test("actual union-typed location", () => {
  expect(ok("type Either=uint8|string;let n:Either=uint8(1);function a():ref Either{return ref n;}function f(g:()=>ref Either){g()=\"ok\";}f(a);")).toBe(true);
});

test("reads join referent types", () => {
  expect(ok("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){const value:uint8|string=g();}f(a);f(b);")).toBe(true);
});

test("dynamic callee retains runtime", () => {
  expectThrownKind("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:any){g()=\"bad\";}f(a);", "TypeError");
});

test("existing all arms bad", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:(()=>ref uint8)|(()=>ref uint16)){g()=\"bad\";}");
});

test("existing single ref check", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(){a()=\"bad\";}");
});

test("existing mixed location eligibility", () => {
  expectStaticTypeError("function f(g:(()=>ref uint8)|(()=>number)){g()=2;}");
});

test("same reference union no write", () => {
  expect(ok("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:( (()=>ref uint8) | (()=>ref string) )){g();}f(a);")).toBe(true);
});

test("logical call store", () => {
  expectStaticTypeError("function f(g:(()=>ref uint8)|(()=>ref string)){g() ||= \"bad\";}");
});

test("logical alias store", () => {
  expectStaticTypeError("function f(g:(()=>ref uint8)|(()=>ref string)){let ref p=g();p ||= \"bad\";}");
});

test("iteration call store", () => {
  expectStaticTypeError("function f(g:(()=>ref uint8)|(()=>ref string)){for(g() of [\"bad\"]){}}");
});

test("iteration alias store", () => {
  expectStaticTypeError("function f(g:(()=>ref uint8)|(()=>ref string)){let ref p=g();for(p of [\"bad\"]){}}");
});

test("alias chain retains all destinations", () => {
  expectStaticTypeError("function f(g:(()=>ref uint8)|(()=>ref string)){let ref p=g();const ref q=p;q=\"bad\";}");
});

test("stable captured alias retains destinations", () => {
  expectStaticTypeError("function f(g:(()=>ref uint8)|(()=>ref string)){let ref p=g();const write=()=>{p=\"bad\";};}");
});

test("rebinding introduces heterogeneous destinations", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:(()=>ref uint8)|(()=>ref string)){let u:uint8|string=\"\";let ref p=u;ref p=g();p=\"bad\";}");
});

test("branch retains rejecting destination", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:(()=>ref uint8)|(()=>ref string),c:boolean){let ref p=g();if(c){ref p=s;}p=\"bad\";}");
});

test("loop back edge retains rejecting destination", () => {
  expectStaticTypeError("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:(()=>ref uint8)|(()=>ref string),c:boolean){let u:uint8|string=\"\";let ref p=u;while(c){p=\"bad\";ref p=g();}}");
});

test("rebinding updates alias chains", () => {
  expect(evaluated("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:(()=>ref uint8)|(()=>ref string)){let ref p=g();let ref q=p;ref p=s;q=\"ok\";}f(a);s;")).toBe("ok");
});

test("both branches replace destinations", () => {
  expect(evaluated("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:(()=>ref uint8)|(()=>ref string),c:boolean){let ref p=g();if(c){ref p=s;}else{ref p=s;}p=\"ok\";}f(a,true);s;")).toBe("ok");
});

test("abrupt invalid branch is not a later destination", () => {
  expect(ok("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:(()=>ref uint8)|(()=>ref string),c:boolean){let u:uint8|string=\"\";let ref p=u;if(c){ref p=g();return;}p=\"ok\";}f(a,false);")).toBe(true);
});

test("captured rebinding invalidates source destinations", () => {
  expect(evaluated("let n:uint8=1;function a():ref uint8{return ref n;}let s:string=\"\";function b():ref string{return ref s;}function f(g:(()=>ref uint8)|(()=>ref string)){let ref p=g();function redirect(){ref p=s;}redirect();p=\"ok\";}f(a);s;")).toBe("ok");
});

test("shadowing preserves lexical identity", () => {
  expect(ok("function f(g:(()=>ref uint8)|(()=>ref string)){let ref p=g();{let p:string=\"\";p=\"ok\";}}")).toBe(true);
});

test("numeric literals use each destination context", () => {
  expect(evaluated("let a:uint8=1;let b:uint16=1;function x():ref uint8{return ref a;}function y():ref uint16{return ref b;}function f(g:(()=>ref uint8)|(()=>ref uint16)){let ref p=g();p=2;}f(x);f(y);String(a)+\",\"+String(b);")).toBe("2,2");
});

const numericLocations = `
  let a:uint8=1; let b:uint16=1;
  function x():ref uint8{return ref a;}
  function y():ref uint16{return ref b;}
  function f(g:(()=>ref uint8)|(()=>ref uint16), c:boolean){let ref p=g();`;
const both = '} f(y,true); f(x,false); String(a)+","+String(b);';

test('only the selected numeric producer runs, at the current location', () => {
  expect(evaluated(numericLocations + 'p = c ? 2 : 1 + 2;' + both)).toBe('3,2');
  expect(evaluated('const K=3;' + numericLocations + 'p = do { const K=4; K; };' + both)).toBe('4,4');
  expect(evaluated('let n=0;' + numericLocations + 'p &&= (n++, c ? 2 : 3);'
    + '} a=0; f(y,true); f(x,false); String(a)+","+String(b)+"/"+String(n);')).toBe('0,2/1');
  expectStaticTypeError(numericLocations + 'p = uint8(2);' + both);
});

test('a reference follows rebinding before and during the right operand', () => {
  expect(evaluated(numericLocations + 'ref p=b; p=2;' + both)).toBe('1,2');
  expect(evaluated(numericLocations + 'function redirect(){ref p=b;} p=(redirect(),2);' + both)).toBe('1,2');
  expect(evaluated('let n:uint8|uint16=uint16(1);let ref p=n;p=2;String(n is uint8);')).toBe('true');
});

test.each(['p', 'g()'])('wide constants keep their digits and assignment result through %s', (target) => {
  expect(evaluated(`
    let a:uint64=1; let b:uint128=1;
    function x():ref uint64{return ref a;}
    function y():ref uint128{return ref b;}
    function f(g:(()=>ref uint64)|(()=>ref uint128)){
      let ref p=g(); const result=(${target}=9007199254740993+1); return String(result);
    }
    [f(y),f(x),String(a),String(b)].join("/");`)).toBe(Array(4).fill('9007199254740994').join('/'));
});

test('alternative typed fields select their own numeric reading', () => {
  expect(evaluated(`
    class A{x:uint64=1;} class B{x:uint128=1;}
    function f(o:A|B){o.x=9007199254740993;}
    let a=new A();let b=new B();f(a);f(b);String(a.x)+","+String(b.x);`)).toBe('9007199254740993,9007199254740993');
});

test('choosing a literal representation does not revive a removed element', () => {
  expect(evaluated(`
    let a:[].<uint8>=[1]; let b:uint16=1;
    function x():ref uint8{return ref a[0];}
    function f(g:(()=>ref uint8)|(()=>ref uint16)){let ref p=g();p=(a.pop(),a.push(7),2);}
    let err=""; try{f(x);}catch(e){err=e.name;}
    err+"/"+String(a[0])+","+String(b);`)).toBe('TypeError/7,1');
});

test("literal exceeds one destination", () => {
  expectStaticTypeError("function f(g:(()=>ref uint8)|(()=>ref uint16)){let ref p=g();p=300;}");
});

test("fresh object uses each destination context", () => {
  expect(evaluated("type A={x:uint8};type B={x:uint16};let a:A={x:1};let b:B={x:1};function x():ref A{return ref a;}function y():ref B{return ref b;}function f(g:(()=>ref A)|(()=>ref B)){let ref p=g();p={x:2};}f(x);f(y);String(a.x)+\",\"+String(b.x);")).toBe("2,2");
});

test("fresh object exceeds one destination", () => {
  expectStaticTypeError("function f(g:(()=>ref {x:uint8})|(()=>ref {x:uint16})){let ref p=g();p={x:300};}");
});

test("member borrow preserves destination alternatives", () => {
  expectStaticTypeError("function f(o:{x:uint8}|{x:string}){let ref p=o.x;p=\"bad\";}");
});

test("single union target stays one obligation", () => {
  expect(evaluated("type U=uint8|string;let n:U=uint8(1);function g():ref U{return ref n;}let ref p=g();p=\"ok\";n;")).toBe("ok");
});

test("updates retain incompatible write target", () => {
  expectStaticTypeError("function f(g:(()=>ref number)|(()=>ref boolean)){let ref p=g();p++;}");
});

test("contextual union-call callback retains alias destinations", () => {
  expectStaticTypeError("type G=(()=>ref uint8)|(()=>ref string);function f(use:((cb:(g:G)=>void)=>void)|((cb:(g:G)=>void,n?:number)=>void)){use(g=>{let ref p=g();p=\"bad\";});}");
});

test("contextual union-call alternatives stay separate", () => {
  expect(ok("function f(use:((cb:(g:()=>ref uint8,x:uint8)=>void)=>void)|((cb:(g:()=>ref string,x:string)=>void,n?:number)=>void)){use((g,x)=>{let ref p=g();p=x;});}")).toBe(true);
});

test("direct contextual callback alias", () => {
  expectStaticTypeError("type G=(()=>ref uint8)|(()=>ref string);function use(cb:(g:G)=>void):void{}use(g=>{let ref p=g();p=\"bad\";});");
});

test("numeric compound stores preserve actual values", () => {
  expect(evaluated("let a:uint8=1;let b:uint16=1;function x():ref uint8{return ref a;}function y():ref uint16{return ref b;}function f(g:(()=>ref uint8)|(()=>ref uint16)){let ref p=g();p+=1;}f(x);f(y);String(a)+\",\"+String(b);")).toBe("2,2");
});

test("rebinding redirects alias in RHS", () => {
  expect(evaluated("let n:uint8=1;let s:string=\"\";function a():ref uint8{return ref n;}function f(g:(()=>ref uint8)|(()=>ref string)){let ref p=g();function redirect(){ref p=s;return \"ok\";}p=redirect();}f(a);s;")).toBe("ok");
});

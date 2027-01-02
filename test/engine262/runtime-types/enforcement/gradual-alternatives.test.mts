import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript, ok } from '../harness.mts';

// #sec-contextual-types. Only alternatives that can produce the result
// contribute. A dynamic alternative keeps its own runtime check.
test('a gradual alternative does not obscure an incompatible producer', () => {
  for (const expression of [
    'c ? v : n', 'c ? n : v', 'c ? v : [1]', 'c ? v : { ...v }',
    'v ?? n', 'v || n', 'v && n', 'n && v', '(c ? v : (c || n))',
  ]) {
    expectStaticTypeError(`function f(c:boolean, v:any, n:uint8):string { return ${expression}; }`);
  }
  expectStaticTypeError('function f(c:boolean, a:any, n:uint8){const s:string = c ? n : a;}');
  expectStaticTypeError('function f(c:boolean, a:any, n:uint8){let s:string; s = c ? a : n;}');
  expectStaticTypeError('const f = (c:boolean, a:any, n:uint8):string => c ? n : a;');
});

test('preserve narrowing, dead arms, literal adoption and awaited values', () => {
  expect(ok('function f(v:any, n:uint8):string { return true ? v : n; }')).toBe(true);
  expect(ok('function f(s:string|number,v:any):string {return typeof s === "string" ? s : v;}')).toBe(true);
  expect(ok('function f(v:any, c:boolean):uint8 { return c ? v : 1; }')).toBe(true);
  expect(ok('async function f(v:any,c:boolean,p:Promise.<string>):Promise.<string>{return c ? p : v;}')).toBe(true);
  expect(evaluated('function f(c:boolean, a:any):string{return c ? a : "ok";} f(false, 5);')).toBe('ok');
  expect(observeScript('function f(c:boolean, a:any):string{return c ? a : "ok";} f(true, {});'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

test('spread members do not obscure the category of the literal', () => {
  expectStaticTypeError('function f(o:any):string{return {...o};}');
  expectStaticTypeError('function f(o:{x:number}):string{return {...o};}');
  expect(ok('function f(o:any):object{return {...o};} f({a:1});')).toBe(true);
  expect(ok('function f(o:any):string|object{return {...o};}')).toBe(true);
  expect(ok('function f(x:any):{n:uint8}{return {n:x};} f(3);')).toBe(true);
  expectStaticTypeError('function f(x:any):{n:string}{return {n:{...x}};}');
  expectStaticTypeError('function f(o:any):uint8{return o instanceof Map;}');
  expectStaticTypeError('function f(o:any):uint8{return "x" in o;}');
});

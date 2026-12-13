import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, observeScript, ok } from '../harness.mts';

test.each([
  ['replaced Proxy', 'Proxy=function(){};', 'function f(a:[].<uint8>){new Proxy(a,{});}f([1]);"ok";'],
  ['lexical Proxy', 'const Proxy=function(){};', 'function f(a:[].<uint8>){new Proxy(a,{});}f([1]);"ok";'],
  ['replaced revocable', 'Proxy.revocable=function(){return {};};', 'function f(a:[].<uint8>){Proxy.revocable(a,{});}f([1]);"ok";'],
  ['revocable getter is not run by checking', 'globalThis.calls=0;Object.defineProperty(Proxy,"revocable",{get(){calls++;return function(){};}});', 'function f(a:[].<uint8>){Proxy.revocable(a,{});}String(calls);', '0'],
  ['global getter is not run by checking', 'globalThis.calls=0;Object.defineProperty(globalThis,"Proxy",{get(){calls++;return function(){};}});', 'function f(a:[].<uint8>){new Proxy(a,{});}String(calls);', '0'],
  ['replaced Map adder', 'Map.prototype.set=function(){return this;};', 'new Map.<string,uint8>([["x","bad"]]);"ok";'],
  ['replaced Set adder', 'Set.prototype.add=function(){return this;};', 'new Set.<uint8>(["bad"]);"ok";'],
  ['replaced array iterator', 'Array.prototype[Symbol.iterator]=function*(){yield ["x",1];};', 'new Map.<string,uint8>([["x","bad"]]);"ok";'],
  ['replaced iterator next', 'Object.getPrototypeOf([][Symbol.iterator]()).next=function(){return {done:true};};', 'new Set.<uint8>(["bad"]);"ok";'],
  ['unknown free call', 'function replace(){Proxy=function(){};}', 'replace();function f(a:[].<uint8>){new Proxy(a,{});}f([1]);"ok";'],
  ['free global getter', 'Object.defineProperty(globalThis,"trigger",{get(){Proxy=function(){};return 1;}});', 'trigger;function f(a:[].<uint8>){new Proxy(a,{});}f([1]);"ok";'],
  ['coercive free value', 'globalThis.value={valueOf(){Proxy=function(){};return 1;}};', '+value;function f(a:[].<uint8>){new Proxy(a,{});}f([1]);"ok";'],
])('%s from an earlier script retains runtime resolution', (_name, setup, source, result = 'ok') => {
  expect(evaluatedSequence([setup, source])).toBe(result);
});

test('an eval checks against its real outer lexical binding', () => {
  expect(ok('function outer(){const Proxy=function(){};eval("function f(a:[].<uint8>){new Proxy(a,{});}f([1]);");}outer();')).toBe(true);
});

test('a canonical unused constructor alias is still known', () => {
  expectStaticTypeError('const P=Proxy;function f(a:[].<uint8>){new P(a,{});}');
});

test.each([
  ['Proxy.revocable(new C(),{});', 'rt-proxy-storage'],
  ['const b=new ArrayBuffer(64);new C(b,0);', 'rt-call-argument'],
])('a proved intrinsic operation keeps the constructor at the following read: %s', (operation, rule) => {
  expect(observeScript('value class C{n:uint8=1;}' + operation)).toMatchObject({
    bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule, phase: 'static' },
  });
});

test.each([
  'Object.defineProperty(Proxy,"revocable",{get(){calls++;C=class{};return function(){};}});Proxy.revocable(new C(),{});',
  'const Proxy={get revocable(){calls++;C=class{};return ()=>{};}};Proxy.revocable(new C(),{});',
  'const ArrayBuffer=class {constructor(){calls++;C=class{constructor(b,i){}};}};const b=new ArrayBuffer(1);new C(b,0);',
  'const b=new ArrayBuffer({valueOf(){calls++;C=class{constructor(b,i){}};return 1;}});new C(b,0);',
  'const b=new ArrayBuffer(1,{get maxByteLength(){calls++;C=class{constructor(b,i){}};return 8;}});new C(b,0);',
  'const s=new WeakSet.<object>();Object.defineProperty(s,"add",{get(){calls++;C=class{};return ()=>{};}});s.add(new C());',
  'Object.defineProperty(WeakMap.prototype,"set",{get(){calls++;C=class{};return ()=>{};}});const m=new WeakMap.<object,uint8>();m.set(new C(),1);',
  'Object.defineProperty(FinalizationRegistry.prototype,"unregister",{get(){calls++;C=class{};return ()=>{};}});'
    + 'const m=new FinalizationRegistry.<uint32>((h)=>{});m.unregister(new C());',
  'const seed={*[Symbol.iterator](){calls++;C=class{};yield {};}};const s=new WeakSet.<object>(seed);s.add(new C());',
])('a getter, shadow, coercion or iterator can replace the later constructor once: %s', (source) => {
  expect(evaluated('let calls=0;value class C{n:uint8=1;}' + source + 'String(calls);')).toBe('1');
});

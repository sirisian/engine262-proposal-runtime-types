import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, observeScript } from '../harness.mts';

// #sec-collection-construction. The receiving type can specialize the
// matching intrinsic but cannot substitute a different collection.
test('a bare keyed construction must have the right internal slots', () => {
  expectStaticTypeError('const m:Map.<string,uint8>=new Set();');
  expectStaticTypeError('const s:Set.<uint8>=new Map();');
  expectStaticTypeError('const s:WeakSet.<object>=new WeakMap();');
  expectStaticTypeError('const m:WeakMap.<object,string>=new Map();');
  expectStaticTypeError('const S=Set; const m:Map.<string,uint8>=new S();');
  expect(evaluated('const m:Map.<string,uint8>=new Map(); String(m.size);')).toBe('0');
});

test('a binding name alone does not establish the constructor', () => {
  const use = 'const m:Map.<string,uint8>=new Set(); String(m.size);';
  expect(evaluated('{class Set{constructor(){return new Map();}}' + use + '}')).toBe('0');
  expect(evaluated('globalThis.Set=Map;' + use)).toBe('0');
  expect(evaluatedSequence(['globalThis.Set=Map;', use])).toBe('0');
  expect(evaluated('function f():Map.<string,uint8>{return new Set();} globalThis.Set=Map; String(f().size);')).toBe('0');
  expect(observeScript('function f():Map.<string,uint8>{return new Set();} f();'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

// #sec-overloading-of-the-standard-library. BigInt does not provide
// the explicit numeric conversion performed by the bigint type object.
test('BigInt rejects typed numeric operands only at a proved intrinsic call', () => {
  const source = 'const n:uint32=5; String(BigInt(n));';
  expectStaticTypeError('const n:uint32=5; BigInt(n);');
  expectStaticTypeError('const n:float32=5; BigInt(n);');
  expect(evaluated('const n:number=5; String(BigInt(n));')).toBe('5');
  expect(evaluated('const n:uint32=5; String(bigint(n));')).toBe('5');
  expect(evaluated('const BigInt=x=>7n;' + source)).toBe('7');
  expect(evaluatedSequence(['globalThis.BigInt=x=>8n;', source])).toBe('8');
  expect(evaluated('globalThis.BigInt=x=>9n;' + source)).toBe('9');
  expect(observeScript('function f(n:uint32){return BigInt(n);} f(5);'))
    .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

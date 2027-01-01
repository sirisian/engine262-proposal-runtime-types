import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, observeScript } from '../harness.mts';

const box = `
  class Box<T:type>{value:T;constructor(value:T){this.value=value;}}
  function box<T:type>(v:T):Box.<T>{return new Box.<T>(v);}
`;

test.each(['Box.<uint8>|null', 'undefined|Box.<uint8>', 'null|Box.<uint8>|undefined'])(
  'one present destination %s supplies the type argument of a nominal result', (target) => {
    expect(evaluated(box + `const v:${target}=box(1);String(v is Box.<uint8>);`)).toBe('true');
    expectStaticTypeError(box + `const v:${target}=box(300);`);
  });

test.each(['Box.<uint8>|Box.<uint16>', 'Box.<uint16>|Box.<uint8>'])(
  'a call or construction cannot choose by the order of %s', (target) => {
    for (const value of ['new Box(1)', 'box(1)']) {
      expect(observeScript(box + `const v:${target}=${value};`).errorClass).toMatch(/^(?:StaticTypeError|TypeError)$/);
    }
    expect(evaluated(box + `const v:${target}=new Box.<uint16>(1);String(v is Box.<uint16>);`)).toBe('true');
  });

test.each(['new Box(1)', 'box(1)'])('a fresh producer %s receives the collection element position', (expr) => {
  expect(evaluated(box + `const s=new Set.<Box.<uint8>>([${expr}]);String([...s][0] is Box.<uint8>);`)).toBe('true');
  expect(evaluated(box + `const s:Set.<Box.<uint8>>=new Set([${expr}]);String([...s][0] is Box.<uint8>);`)).toBe('true');
});

test('the key and value of a Map have independent positions', () => {
  expect(evaluated(box + `
    const m=new Map.<Box.<uint8>,Box.<uint16>>([[new Box(1),box(2)]]);
    const pair=[...m][0];
    String(pair[0] is Box.<uint8>)+String(pair[1] is Box.<uint16>);
  `)).toBe('truetrue');
});

test.each(['new Box.<number>(1)', 'box.<number>(1)', 'v'])('a position cannot relabel %s', (value) => {
  expectThrownKind(box + `const v=new Box.<number>(1);new Set.<Box.<uint8>>([${value}]);`, 'TypeError');
});

test('the bound object leaves actual members available to a dependent key', () => {
  const prop = 'function prop<T:type extends object,K:type extends keyof T>(o:T,k:K):T[K]{return o[k];}';
  expect(evaluated(prop + 'prop({name:"Ann"},"name");')).toBe('Ann');
  expect(observeScript(prop + 'prop({name:"Ann"},"age");')).toMatchObject({
    bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-assignability' },
  });
  expectStaticTypeError('function need<T:type extends {id:string}>(v:T){}need({name:"Ann"});');
});

const optional = 'type Q={a?:uint8};const q:Q={};';
test.each([
  'new Set.<Box.<uint8>>([carry(1,q,"a")])',
  'new Map.<string,Box.<uint8>>([["k",carry(1,q,"a")]])',
  'new Set.<any>([carry(1,q,"a")])',
])('a collection position leaves unrelated declared inputs intact in %s', (make) => {
  const carry = `
    function carry<T:type,U:type,K:type extends keyof U>(v:T,o:U,key:K):Box.<T>{
      return new Box.<T>(v);
    }
  `;
  expect(evaluated(box + optional + carry + `const c=${make};String(c.size);`)).toBe('1');
});

test('a wildcard does not overwrite an inferred constructor argument', () => {
  expect(evaluated(optional + `
    let seen="";
    class Crate<T:type,U:type>{constructor(x:T,y:U){seen=String(U);}}
    new Set.<Crate.<uint8,any>>([new Crate(1,q)]);
    String(seen===String(Q));
  `)).toBe('true');
});

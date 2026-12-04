import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const elem = 'function Elem<T:type>():type{return T;}';
const inc = 'function Inc<N:uint8>():uint8{return N+1;}';
const family = 'class D<T:type,U:type=Elem.<T>()>{}';
const numeric = 'class D<N:uint8,M:uint8=Inc.<N>()>{}';
const early = (source: string, rule: string) => {
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: { rule } });
};

test('a type builder binds its explicit arguments in the caller and its default in the producer', () => {
  expect(evaluated(elem + family + 'function f<T:type>(){function Elem<A:type>():type{return number;}return D.<T>===D.<T,T>;}String(f.<string>());')).toBe('true');
  expect(evaluated('function E<A:type,B:type=A>():type{return B;}type A=E.<A:string>();String(A===string);')).toBe('true');
  expect(evaluated(elem + 'function f<T:type>(x:Elem.<T>()):Elem.<T>(){return x;}f.<string>("ok");')).toBe('ok');
});

test('omission, explicit arguments and named arguments have one value specialization', () => {
  expect(evaluated(inc + numeric + 'class D<const X>{chosen():string{return "s";}}'
    + 'String(D.<4>===D.<M:5,N:4>)+"/"+String(D.<4>===D.<4,6>)+"/"+new D.<4,5>().chosen();')).toBe('true/false/s');
  early(inc + numeric + 'class D<const X>{chosen():string{return "s";}}const bad:number=new D.<4>().chosen();', 'rt-assignability');
  expect(evaluated(inc + 'class D<N:uint8=4,M:uint8=Inc.<N>()>{v(){return M;}}String(new D().v());')).toBe('5');
});

test('scalar domains distinguish a singleton Type Object and its member', () => {
  const lit = 'function Lit():type{return type 3;}';
  expect(evaluated(lit + 'class D<T:type,U:type=Lit()>{}String(D.<string>===D.<string,3>);')).toBe('true');
  early(lit + 'class D<T:type,U:uint8=Lit()>{}new D.<string>();', 'rt-default-evaluation');
  early('function V():uint8{return 3;}class D<T:type,U:type=V()>{}new D.<string>();', 'rt-default-evaluation');
  early('function Big():uint32{return 300;}class D<T:type,U:uint8=Big()>{}new D.<string>();', 'rt-assignability');
  expect(evaluated('function Big():uint32{return 300;}class D<T:type,U:uint8=Big()>{}String(D.<string,3>===D.<string,3>);')).toBe('true');
});

test('explicit builder selection checks value arguments, lexical evaluability and where clauses', () => {
  const pick = 'function Pick<T:type>(v:any):type{return T;}function Pick<boolean>(v:string):type{return string;}';
  expect(evaluated(pick + 'type A=Pick.<boolean>("v");type B=Pick.<boolean>(false);String(A===string)+"/"+String(B===boolean);')).toBe('true/true');
  early('function F<N:uint8>():type where N<5{return string;}type R=F.<6>();', 'rt-type-evaluation');
  early('let x=string;function F<T:type>():type{return x;}type R=F.<boolean>();', 'rt-compile-time-evaluability');
});

test('the checker prepares the actual builder group before publishing selected members', () => {
  const pick = 'function Elem<boolean>():type{return string;}';
  const cases = family + 'class D<const X>{chosen():string{return "s";}}';
  for (const group of [elem + pick, pick + elem]) {
    expect(evaluated(group + cases + 'const s:string=new D.<boolean,string>().chosen();s;')).toBe('s');
    early(group + cases + 'const s:number=new D.<boolean,string>().chosen();', 'rt-assignability');
  }
});

test('cast bounds compare their converted integer values for a complete predicate', () => {
  const owner = 'class C<N:uint8,M:uint8=N>{k(){return "p";}}';
  const low = 'class C<const X:uint8> where X < (259 := uint8){k(){return "a";}}';
  const high = 'class C<const Y:uint8,Y> where uint8(3) < Y{k(){return "b";}}';
  for (const cases of [low + high, high + low]) {
    expect(evaluated(owner + cases + 'new C.<2>().k()+new C.<4>().k()+new C.<3>().k();')).toBe('abp');
  }
  early(owner + low + 'class C<const Y:uint8,Y> where Y > (3 := uint8) || Y < 2 {}', 'rt-specialization-contract');
  early(owner + 'class C<const X:uint8> where X < (5 := uint8) {}'
    + 'class C<const Y:uint8,Y> where Y > (259 := uint8) {}', 'rt-specialization-contract');
});

test('checked and stored callable applications select the same casted interval', () => {
  const group = 'function f<N:uint8>():string{return "p";}function f<const X:uint8>():string where X < (259 := uint8){return "a";}'
    + 'function f<const Y:uint8>():string where Y > uint8(3){return "b";}';
  expect(evaluated(group + 'const high=f.<4>;f.<2>()+high()+f.<3>();')).toBe('abp');
});

test('re-exported builders and producer defaults retain their lexical inputs', async () => {
  const result = await observeModuleGraph({
    lib: 'export function Elem<T:type>():type{return T;}' + inc + 'export ' + numeric,
    relay: 'export {D,Elem} from "lib";',
    main: 'import * as ns from "relay";function Inc<N:uint8>():uint8{return 6;}'
      + 'type R=ns.Elem.<string>();if(R!==string || ns.D.<4>!==ns.D.<4,5>)throw "identity";',
  });
  expect(result).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'relay', 'main'] });
});

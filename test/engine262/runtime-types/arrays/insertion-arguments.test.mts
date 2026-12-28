import { expect, test } from 'vitest';
import { evaluated, expectThrownKind } from '../harness.mts';

// #sec-prepare-array-insertion-arguments. Compare the error and the published
// contents. Several old paths threw the right error after changing the array.
const bytes = 'const a:[].<uint8>=[1,2,3];const raw:any=a;';
const bad = 'const bad:any="no";';
const observe = (call: string, extra = '') => `let error="ok";try{${call};}catch(e){error=e.name;}error+"/"+a.join(",")${extra};`;

for (const call of [
  'a.push(4,bad)', 'a.unshift(4,bad)', 'a.splice(1,1,4,bad)', 'a.splice(0,2,4,bad)',
  'raw["splice"](0,0,4,bad)', 'a.push.call(a,4,bad)', 'a.unshift.apply(a,[4,bad])',
  'const insert=a.splice.bind(a);insert(0,0,4,bad)', 'raw.put=a.push;raw.put(4,bad)',
]) {
  test(`${call} checks the whole item list before the first outer change`, () => {
    expect(evaluated(bytes + bad + observe(call))).toBe('TypeError/1,2,3');
  });
}

test('a bad spread item leaves capacity, values and references intact', () => {
  expect(evaluated(bytes + 'a.shrinkToFit();let ref last=a[2];const input:any=[4,"bad"];'
    + observe('a.splice(1,1,...input)', '+"/"+last+"/"+a.capacity'))).toBe('TypeError/1,2,3/3/3');
});

test('an overridden typed iterator supplies actual items and runs only once', () => {
  expect(evaluated(bytes + 'const input:[].<uint8>=[4,5];const obj:any=input;let n=0;'
    + 'obj[Symbol.iterator]=function*(){n++;yield 7;yield "bad";};'
    + observe('a.splice(1,1,...input)', '+"/"+n'))).toBe('TypeError/1,2,3/1');
});

test('a throw while collecting arguments precedes a bad yield and keeps its effects', () => {
  expect(evaluated(bytes + 'function* items(){yield "bad";a[0]=5;throw new RangeError();}'
    + observe('a.splice(1,1,...items())'))).toBe('RangeError/5,2,3');
});

test('self spread uses the collected values', () => {
  expect(evaluated(bytes + 'a.splice(1,1,...a);a.join(",");')).toBe('1,1,2,3,3');
});

test('index coercion and the pure movement plan precede item conversion', () => {
  expect(evaluated(bytes + bad + 'const i={valueOf(){a[2]=6;throw new Error();}};'
    + observe('a.splice(i,0,bad)'))).toBe('Error/1,2,6');
  expect(evaluated('const a:[2].<uint8>=[1,2];const raw:any=a;' + observe('raw.push(1e-900)'))).toBe('TypeError/1,2');
  expect(evaluated('const a:[uint8,boolean]=[1,true];const raw:any=a;' + observe('raw.unshift(1e-900)'))).toBe('TypeError/1,true');
});

test('a change during index coercion does not replace the captured length', () => {
  expect(evaluated(bytes + 'a.splice({valueOf(){a.push(4);return 0;}},1,6);a.join(",");')).toBe('6,2,3');
});

test('the planned tuple position supplies each item type', () => {
  const tuple = 'const a:[uint8,uint16]=[1,4];const x:any=2;';
  expect(evaluated(tuple + 'const y:any=500;' + observe('a.splice(0,2,x,y)'))).toBe('ok/2,500');
  expect(evaluated(tuple + 'const y:any=70000;' + observe('a.splice(0,2,x,y)'))).toBe('RangeError/1,4');
});

test('the argument boundary precedes species lookup and descriptor checks', () => {
  expect(evaluated(bytes + 'Object.defineProperty(raw,"constructor",{get(){a[0]=7;throw new Error();}});'
    + observe('raw.splice(0,2,999)'))).toBe('RangeError/1,2,3');
  expect(evaluated(bytes + 'Object.freeze(a);' + observe('raw.splice(1,1,999)'))).toBe('RangeError/1,2,3');
});

test('later write refusal still exposes completed writes', () => {
  expect(evaluated(bytes + 'Object.defineProperty(a,"2",{writable:false});'
    + observe('raw.splice(1,2,4,5)'))).toBe('TypeError/1,4,3');
});

const classes = (body: string) => `let log="";let active=false;
  class C{v;constructor(v:any){this.v=v;if(active){log+=v;${body}}}}
  const a:[].<C>=[new C(1),new C(2)];const raw:any=a;active=true;
  raw.constructor={[Symbol.species]:function(){log+="S";return [];}};
  let error="ok";try{raw.splice(0,2,3,4);}catch(e){error=e.name;}
  error+"/"+log+"/"+a.map(i=>i.v).join(",");`;

test('construct once in order before species creation, observing only earlier argument effects', () => {
  expect(evaluated(classes('if(v===4)this.v+=a[0].v;'))).toBe('ok/34S/3,5');
  expect(evaluated(classes('if(v===3)a[0].v=7;if(v===4)this.v+=a[0].v;'))).toBe('ok/34S/3,11');
  expect(evaluated(classes('if(v===3)a.reserve(64);'))).toBe('ok/34S/3,4');
});

test('a reentrant resize stops preparation, but the constructor error takes priority', () => {
  expect(evaluated(classes('if(v===3)a.push(new C(6));'))).toBe('TypeError/36/1,2,6');
  expect(evaluated(classes('if(v===3){a.push(new C(6));throw new RangeError();}'))).toBe('RangeError/36/1,2,6');
});

const structural = 'const a:[].<{x:number}>=[];const raw:any=a;let reads=0;'
  + 'const item:any={get x(){reads++;return 1;}};';
for (const call of ['raw.push(item)', 'raw.unshift(item)', 'raw.splice(0,0,item)']) {
  test(`${call} shares one uninterrupted structural admission with the definition`, () => {
    expect(evaluated(structural + call + ';String(reads);')).toBe('1');
  });
}

test('later conversion or species code invalidates earlier structural evidence', () => {
  const mutable = 'const a:[].<{x:number}>=[];const raw:any=a;const item:any={x:1};';
  expectThrownKind(mutable + 'raw.push(item,{get x(){item.x="bad";return 1;}});', 'TypeError');
  expectThrownKind(mutable + 'raw.constructor={[Symbol.species]:function(){item.x="bad";return [];}};'
    + 'raw.splice(0,0,item);', 'TypeError');
});

test('a generic function is materialized for the selected parameter type', () => {
  expect(evaluated('function id<T:type>(v:T):T{return v;}const a:[].<(v:string)=>string>=[];'
    + 'const raw:any=a;raw.push(id);String(raw[0]===id.<string>);')).toBe('true');
});

test('a covering primitive pattern still checks every argument before mutation', () => {
  const guards = 'type T=[...[].<uint8>,...[].<string>];type U=[...[].<boolean>,...[].<uint8>];'
    + 'const t:T=raw;const u:U=raw;';
  expect(evaluated(bytes + guards + bad + observe('raw.splice(0,0,4,bad)'))).toBe('TypeError/1,2,3');
});

test('ordered rests on a union keep their priority and the original numeric occurrence', () => {
  const body = 'const id=9007199254740993;const a:[].<uint64|string>=[];const raw:any=a;'
    + 'const guard:T=raw;raw.push(id);String(raw[0])+"/"+typeof raw[0]+"/"+String(guard===a);';
  expect(evaluated('type T=[...[].<string>,...[].<uint64>];' + body)).toBe('9007199254740992/string/true');
  expect(evaluated('type T=[...[].<uint64>,...[].<string>];' + body)).toBe('9007199254740993/number/true');
});

test('an untyped destination or proxy keeps its usual write sequence', () => {
  expect(evaluated('const a:any=[1,2,3];' + bad + observe('a.push(4,bad)'))).toBe('ok/1,2,3,4,no');
  // The proxy predates acquisition. Its traps still precede each backing check.
  expect(evaluated('const a:any=[uint8(1),uint8(2),uint8(3)];let log="";'
    + 'const p:any=new Proxy(a,{set(t,k,v,r){log+=k;return Reflect.set(t,k,v,r);}});'
    + 'const b:[].<uint8>=a;' + bad + observe('p.push(4,bad)', '+"/"+log'))).toBe('TypeError/1,2,3,4/34');
});

test('a contract first acquired in species code still applies at the store', () => {
  expect(evaluated('const a:any=[uint8(1),uint8(2),uint8(3)];a.constructor={[Symbol.species]:function(){const b:[].<uint8>=a;return [];}};'
    + observe('a.splice(0,2,4,999)'))).toBe('RangeError/4,2,3');
});

test('a new guard changes the plan but reacquiring the same one does not', () => {
  const setup = bytes + 'type T=[...[].<uint8>,...[].<string>];'
    + 'class S{operator uint8(){const t:T=raw;return (4 := uint8);}}const item:any=new S();';
  expect(evaluated(setup + observe('raw.push(item)'))).toBe('TypeError/1,2,3');
  expect(evaluated(setup + 'const b:T=raw;' + observe('raw.push(item)'))).toBe('ok/1,2,3,4');
});

test('an ordered guard first installed by index coercion selects the representation', () => {
  expect(evaluated('type T=[...[].<string>,...[].<uint8>];const a:[].<uint8|string>=[];const raw:any=a;'
    + 'const i={valueOf(){const t:T=raw;return 0;}};raw.splice(i,0,2);typeof raw[0];')).toBe('string');
});

test('prepared values have parameter copy semantics while growable arrays preserve identity', () => {
  const replace = 'raw.constructor={[Symbol.species]:function(){item.x=8;return [];}};'
    + 'raw.splice(0,0,item);String(raw[0].x)+"/"+item.x;';
  expect(evaluated('value class P{x:uint8=1;}const a:[].<P>=[];const raw:any=a;const item:any=new P();'
    + replace)).toBe('1/8');
  expect(evaluated('const rows:[].<[2].<uint8>>=[];const x:[2].<uint8>=[1,2];const item:any=x;const raw:any=rows;'
    + 'raw.constructor={[Symbol.species]:function(){item[0]=9;return [];}};'
    + 'raw.splice(0,0,item);String(rows[0][0])+"/"+item[0];')).toBe('1/9');
  expect(evaluated('const rows:[].<[].<uint8>>=[];const x:[].<uint8>=[];rows.push(x);String(rows[0]===x);')).toBe('true');
});

test('metadata conversion supplies the stored value and a later invalid argument prevents both writes', () => {
  const units = `type D={m:int32,ratio:float64};
    meta D {
      default={m:0,ratio:1};
      subtype(a:D,b:D):boolean{return a.m===b.m;}
      conversionFactor(a:D,b:D):float64{return a.ratio/b.ratio;}
    }
    type M=float64.<{m:1,ratio:1}>;type K=float64.<{m:1,ratio:1000}>;
    const a:[].<M>=[];const raw:any=a;const item:K=(2 := K);`;
  expect(evaluated(units + observe('raw.push(item)'))).toBe('ok/2000');
  expect(evaluated(units + observe('raw.push(item,"bad")'))).toBe('TypeError/');
});

test('a structural check after a callback observes fresh data exactly once', () => {
  expect(evaluated(structural + 'raw.constructor={[Symbol.species]:function(){return [];}};'
    + 'raw.splice(0,0,item);String(reads);')).toBe('2');
  expect(evaluated(structural + 'raw.push(item);raw.push(item);String(reads);')).toBe('2');
});

test('independent growth invalidates an earlier borrow even when the insertion fails', () => {
  expect(evaluated(bytes + 'let ref r=a[0];const i={valueOf(){a.reserve(16);return 0;}};let result="";'
    + 'try{raw.splice(i,0,"bad");}catch(e){result+=e.name;}try{result+=r;}catch(e){result+="/"+e.name;}'
    + 'result+"/"+a.join(",");')).toBe('TypeError/TypeError/1,2,3');
});

test('a borrowed intrinsic cannot turn a window into an owned array', () => {
  expect(evaluated(bytes + bad + 'const s:Span.<uint8>=a;'
    + observe('Array.prototype.splice.call(s,1,2,4,bad)'))).toBe('TypeError/1,4,3');
});

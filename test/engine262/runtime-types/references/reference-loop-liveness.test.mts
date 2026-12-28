import { expect, test } from 'vitest';
import { evaluated, expectThrownKind } from '../harness.mts';

// #sec-reference-iteration and #sec-reference-liveness. An eventual exception
// cannot distinguish refusal at the operation from a resize followed by a poll.
const bytes = 'const a:[].<uint8>=[1,2,3];a.reserve(12);const raw:any=a;';
const caught = (operation: string) => `try { ${operation}; log+="miss"; } catch(e) { log+=e.name; }`;

test('the caller can catch a reserved push in the body and keep using the same borrow', () => {
  expect(evaluated(`
    const a:[].<uint8>=[1,2]; a.reserve(10);
    let inner=false, outer=false;
    try {
      for(let ref p of a) {
        try { a.push(3); } catch(e) { inner=e instanceof TypeError; }
        p=7; break;
      }
    } catch { outer=true; }
    String([inner,outer,a.length,a.capacity,a]);
  `)).toBe('true,false,2,10,7,2');
});

for (const operation of [
  'raw.push(4);raw.pop()', 'raw.pop()', 'raw.shift()', 'raw.unshift(0)',
  'raw.splice(0,2,9)', 'raw.splice(1,1,8,9)', 'raw.length=1', 'raw.length=8',
  'raw[5]=6', 'Reflect.set(raw,"3",4)', 'Reflect.set({}, "4", 7, raw)',
  'Object.defineProperty(raw,"5",{value:6})', 'Reflect.defineProperty(raw,"length",{value:1})',
  'Reflect.apply(Array.prototype.shift,raw,[])', 'const cut=a.splice.bind(raw);cut(0,1)',
]) {
  test(`${operation} leaves length, capacity, contents and element identity intact`, () => {
    expect(evaluated(bytes + `
      let log=""; const ref last=a[2];
      for(const ref p of a){${caught(operation)} break;}
      String([log,a.length,a.capacity,last,a,5 in a]);
    `)).toBe('TypeError,3,12,3,1,2,3,false');
  });
}

test('typed rest tuples and ordinary arrays share the rule even for transient growth', () => {
  for (const declaration of ['const a:[uint8,...[].<uint8>]=[1,2];', 'const a=[1,2];']) {
    expect(evaluated(declaration + `
      let log=""; const raw:any=a;
      for(const ref v of a){${caught('raw.push(3);raw.pop()')} ${caught('raw.shift()')} break;}
      String([log,a.join(","),raw.pop()]);
    `)).toBe('TypeErrorTypeError,1,2,2');
  }
});

test('same-length writes and independent storage are allowed', () => {
  expect(evaluated(bytes + `
    let b=[7];
    for(let ref p of a) {
      a.push(); a.unshift(); a.splice(0,1,8); a.length=a.length;
      Reflect.defineProperty(raw,"length",{value:3}); raw[1]=4;
      b.push(9); p++; break;
    }
    String([a,b]);
  `)).toBe('9,4,3,7,9');
});

test('argument effects and index coercion precede refusal, insertion checks and species follow it', () => {
  expect(evaluated(bytes + `
    let log="";
    raw.constructor={[Symbol.species]:function(){log+="species";return [];}};
    const start={valueOf(){log+="index";a[0]=7;return 1;}};
    function* items(){log+="args";yield 999;}
    for(const ref p of a){
      ${caught('raw.splice(start,0,...items())')}
      ${caught('raw.splice(0,1,999)')}
      ${caught('raw.splice({valueOf(){throw new RangeError();}},1)')}
      break;
    }
    String([log,a]);
  `)).toBe('argsindexTypeErrorRangeErrorRangeError,7,2,3');
});

test('the ordinary array path rejects before a getter, movement, deletion or truncation', () => {
  expect(evaluated(`
    const a=[1,2,3]; let log="";
    Object.defineProperty(a,"2",{get(){log+="get";return 3;}});
    for(const ref p of a){
      ${caught('a.pop()')} ${caught('a.shift()')} ${caught('a.unshift(0)')}
      ${caught('a.length=0')} ${caught('a[4]=9')} break;
    }
    String([log,a.length,a[0],a[1],2 in a,4 in a]);
  `)).toBe('TypeError'.repeat(5) + ',3,1,2,true,false');
});

test('one observable length read, original receiver for stores, shared target for pins', () => {
  expect(evaluated(`
    const a=[1,2]; let log="";
    const alias=new Proxy(a,{get(t,k,r){if(k==="length")log+="L";return Reflect.get(t,k,r);},
      set(t,k,v,r){log+="S";return Reflect.set(t,k,v,r);}});
    for(let ref x of alias){${caught('a.pop()')} x++;}
    for(const ref p of a){${caught('Array.prototype.shift.call(alias)')} break;}
    String([log,a]);
  `)).toBe('LTypeErrorSTypeErrorSLTypeError,2,3');
  expectThrownKind('const p=Proxy.revocable([1],{});p.revoke();for(let ref x of p.proxy){}', 'TypeError');
});

test('inner exit, rebinding and labelled continue preserve the outer loop until return', () => {
  expect(evaluated(`
    const a=[1,2]; const b=[3]; let log="";
    function f(){
      outer: for(let ref p of a){
        for(const ref q of a){if(p===1)continue outer;break;}
        ref p=b[0]; p=8;
        ${caught('a.push(3)')} return 5;
      }
    }
    const result=f(); a.push(4); String([log,result,a,b]);
  `)).toBe('TypeError,5,1,2,4,8');
});

test('an abrupt body preserves its completion, including finally, and releases on exit', () => {
  expect(evaluated(bytes + `
    let log=""; const marker={};
    try{for(const ref p of a){try{throw marker;}finally{${caught('a.pop()')}}}}
    catch(e){log+=e===marker;}
    String([log,a.pop(),a]);
  `)).toBe('TypeErrortrue,3,1,2');
});

test('relocation invalidates the current location only, and keeps the loop pin', () => {
  expect(evaluated(bytes + `
    let log=""; let i=0;
    for(let ref x of a){
      if(i++===0){a.reserve(32);}else if(i===2){a.shrinkToFit();}else{x=7;break;}
      ${caught('String(x)')} ${caught('x=4')} ${caught('a.pop()')}
    }
    String([log,a]);
  `)).toBe('TypeError'.repeat(6) + ',1,2,7');
});

test('suspended loops close out of order and keep their pins through generator cleanup', () => {
  expect(evaluated(bytes + `
    let log="";
    function* walk(){for(const ref p of a){try{yield p;}finally{${caught('a.pop()')}}}}
    const first=walk(), second=walk(); first.next(); second.next();
    ${caught('a.shift()')} first.return(); ${caught('a.shift()')}
    try{second.throw(42);}catch(e){log+=e;}
    String([log,a.push(4),a]);
  `)).toBe('TypeError'.repeat(4) + '42,4,1,2,3,4');
});

test('a pin acquired by a trap blocks a later length trap even without forwarding', () => {
  for (const [operation, key] of [['p.push(3)', '2'], ['p.pop()', '1'], ['p.shift()', '0'], ['p.unshift(9)', '2']] as const) {
    expect(evaluated(`
      const a=[1,2]; let log="";
      function* walk(){for(const ref x of a)yield x;}
      const g=walk();
      function trap(t,k){log+=k;g.next();return true;}
      const p=new Proxy(a,{set:trap,deleteProperty:trap});
      ${caught(operation)} g.return(); String([log,a.push(3),a]);
    `)).toBe(`${key}TypeError,3,1,2,3`);
  }
});

test('a proxy length report cannot redefine the physical length protected by a pin', () => {
  expect(evaluated(`
    const a=[1,2]; let log="";
    const p=new Proxy(a,{get(t,k){return k==="length"?3:t[k];},set(t,k){log+=k;return true;}});
    for(const ref x of a){${caught('p.unshift()')} break;}
    String([log,a]);
  `)).toBe('TypeError,1,2');
});

test('a pin acquired in species creation prevents result writes, movement and removal', () => {
  expect(evaluated(`
    const a=[1,2,3]; let log="";
    function* walk(){for(const ref x of a)yield x;}
    const g=walk();
    a.constructor={[Symbol.species]:function(){
      g.next();return new Proxy([],{defineProperty(t,k){log+=k;return true;}});
    }};
    ${caught('a.splice(0,1)')} g.return(); String([log,a.push(4),a]);
  `)).toBe('TypeError,4,1,2,3,4');
});

const rows = 'value class Row{x:uint8;}const a=SoA.withCapacity.<Row>(1);a.push({x:1});';
test('SoA rejects push before relocation or scatter and pop before identity loss', () => {
  expect(evaluated(rows + `
    const ref before=a[0]; let log=""; const raw:any=a;
    for(let ref p of a) {
      ${caught('raw.push({get x(){log+="get";return 2;}})')}
      ${caught('raw.pop()')} p={x:7};
    }
    const result=String([log,a.length,a.capacity,before.x]); a.pop(); result+"/"+a.length;
  `)).toBe('TypeErrorTypeError,1,1,7/0');
});

test('SoA relocation invalidates the whole loop borrow and the next iteration borrows anew', () => {
  expect(evaluated(rows + `
    a.push({x:2}); let log=""; let first=true;
    for(let ref p of a){
      if(first){first=false;a.reserve(64);${caught('p.x=7')} ${caught('p={x:9}')} continue;}
      p.x=8;
    }
    String([log,a[0].x,a[1].x]);
  `)).toBe('TypeErrorTypeError,1,8');
});

test('conversion can pin a pending insertion or relocate a borrowed destination', () => {
  const init = `
    let log="";let active=false;
    class C{v;constructor(v:any){this.v=v;if(active){log+=v; if(v===3)g.next();else a.reserve(64);}}}
    const a:[].<C>=[new C(1),new C(2)];const raw:any=a;
    function* walk(){for(const ref x of a)yield 1;}
    const g=walk();active=true;
  `;
  expect(evaluated(init + `
    ${caught('raw.push(3,4)')} g.return(); String([log,a.length,a[0].v]);
  `)).toBe('3TypeError,2,1');
  expect(evaluated(init + `
    const item:any=4; for(let ref x of a){${caught('x=item')}break;}
    String([log,a[0].v,a.capacity]);
  `)).toBe('4TypeError,1,64');
});

test('a setter can consume a store without defining an own element', () => {
  expect(evaluated(bytes + `
    let log="";
    const proto=Object.create(Array.prototype);
    Object.defineProperty(proto,"3",{set(v){log+=v;}});
    Object.setPrototypeOf(raw,proto);
    for(const ref x of a){raw[3]=5; ${caught('raw[4]=9')} break;}
    String([log,a.length,a,raw.hasOwnProperty(3)]);
  `)).toBe('5TypeError,3,1,2,3,false');
});

test('length conversion retains the ordinary effects and abrupt completion', () => {
  expect(evaluated(`
    const a=[1,2]; let log="";
    for(const ref p of a){
      ${caught('a.length={valueOf(){log+=1;return 1;}}')}
      ${caught('a.length=1.5')} break;
    }
    String([log,a]);
  `)).toBe('11TypeErrorRangeError,1,2');
});

test('a captured loop binding outlives the pin but keeps the original removal identity', () => {
  expectThrownKind(bytes + 'let f;for(let ref x of a){f=()=>x;}a.pop();a.push(4);f();', 'TypeError');
  expect(evaluated(bytes + 'let f;for(let ref x of a){f=()=>x;break;}a.push(4);a[0]=5;String(f());')).toBe('5');
});

test('a standalone borrow and ordinary iteration impose no loop pin', () => {
  expect(evaluated(bytes + `
    const ref first=a[0];
    for(const v of a){a.push(4);break;}
    String([first,a]);
  `)).toBe('1,1,2,3,4');
});

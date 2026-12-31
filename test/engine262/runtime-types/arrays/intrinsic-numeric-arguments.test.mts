import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';
import { Agent, ManagedRealm, EnsureCompletion, setSurroundingAgent, type Value as EngineValue } from '#self';

// #sec-intrinsic-array-contracts. These two integers become the same Number.
const exact = '9007199254740993';
const rounded = '9007199254740992';
const local = `const x=${exact};`;
const empty = local + 'const a:[].<uint64>=[];';
const single = local + 'const a:[].<uint64>=[0];';
const read = 'String(a[0]);';
const tuple = local + 'const a:[number,uint64]=[0,0];';
const pair = 'String(a[0])+"/"+String(a[1]);';

for (const method of ['push', 'unshift', 'splice', 'fill']) {
  const start = method === 'fill' ? single : empty;
  const index = method === 'splice' ? 2 : 0;
  const call = (input: string, target = `a.${method}`) => `${target}(${index ? '0,0,' : ''}${input});`;
  const replace = `function(){const v=arguments[${index}];return String(Reflect.typeOf(v))+"/"+String(v);}`;

  for (const input of [exact, 'x', '2**53+1', 'true?x:1', '...[x]']) {
    test(`${method} stores the digits of ${input}`, () => {
      expect(evaluated(start + call(input) + read)).toBe(exact);
    });
  }

  for (const target of [`a["${method}"]`, `a?.${method}`, `a.${method}?.`, '(a.' + method + ')']) {
    test(`${target} uses the selected method`, () => {
      expect(evaluated(start + call('x', target) + read)).toBe(exact);
    });
  }

  test(`${method} through an unknown computed key evaluates the key once`, () => {
    expect(evaluated(start + `let n=0;function key():string{n++;return "${method}";}`
      + call('x', 'a[key()]') + 'n+"/"+' + read)).toBe(`1/${exact}`);
  });

  test(`${method} reads an inherited getter once and keeps its result across argument effects`, () => {
    expect(evaluated(start + `let n=0;const original=a.${method};Object.defineProperty(Array.prototype,"${method}",`
      + '{configurable:true,get(){n++;return original;}});'
      + call(`(delete Array.prototype.${method},x)`) + 'n+"/"+' + read)).toBe(`1/${exact}`);
  });

  test(`${method} on an erased receiver still uses its actual storage`, () => {
    expect(evaluated(start + 'function put(b:any){' + call('x', `b.${method}`) + '}put(a);' + read)).toBe(exact);
  });

  test(`${method} in a generic function uses the closed element type`, () => {
    expect(evaluated(start + 'function put<T:type>(b:[].<T>){const c:any=b;' + call('x', `c.${method}`) + '}put.<uint64>(a);' + read)).toBe(exact);
    // The element type is not known where the function is written, so it takes no number, as `b[0] = x` takes none.
    expectStaticTypeError(start + 'function put<T:type>(b:[].<T>){' + call('x', `b.${method}`) + '}put.<uint64>(a);');
  });

  test(`${method} with an own replacement uses ordinary arguments`, () => {
    expect(evaluated(start + `a.${method}=${replace};` + call('x'))).toBe(`number/${rounded}`);
    expect(evaluated(start + `a.${method}=${replace};` + call('...[x]'))).toBe(`number/${rounded}`);
  });

  test(`${method} observes a prototype replacement from an earlier script`, () => {
    expect(evaluatedSequence([`Array.prototype.${method}=${replace};`, start + call('x')])).toBe(`number/${rounded}`);
  });

  for (const [kind, imports, argument] of [
    ['direct', 'import {x} from "source";', 'x'],
    ['namespace', 'import * as ns from "source";let n=0;', 'ns[(n++,"x")]'],
  ]) {
    test(`${method} stores a ${kind} import with one source read`, async () => {
      expect(await observeModuleGraph({
        source: 'export ' + local,
        main: imports + start.slice(local.length) + call(argument) + `if(String(a[0])!=="${exact}")throw Error("digits");`
          + (kind === 'namespace' ? 'if(n!==1)throw Error("reads");' : ''),
      })).toMatchObject({ status: 'fulfilled' });
    });
  }
}

for (const [label, setup, argument] of [
  ['let', 'let v=x;', 'v'], ['any', 'const v:any=x;', 'v'],
  ['return', 'function f(){return x;}', 'f()'], ['getter', 'const b={get n(){return x;}};', 'b.n'],
  ['stored spread', 'const v=[x];', '...v'],
]) {
  test(`an ordinary ${label} value has no digits to recover`, () => {
    expect(evaluated(empty + setup + `a.push(${argument});` + read)).toBe(rounded);
  });
}

test('a declared number is refused, as an indexed store refuses it, and keeps its rounded value through any', () => {
  const start = empty + 'const v:number=x;';
  expectStaticTypeError(start + 'a.push(v);');
  expectStaticTypeError(start + 'a[0]=v;');
  expect(evaluated(start + 'const b:any=a;b.push(v);' + read)).toBe(rounded);
});

test('an alias of another intrinsic takes its own input positions', () => {
  expect(evaluated(single + 'a.push=a.fill;a.push(x);' + read)).toBe(exact);
  expect(evaluated(empty + 'a.put=Array.prototype.push;a.put(x);' + read)).toBe(exact);
});

test('a throwing method lookup prevents argument evaluation', () => {
  expect(evaluated(single + 'let n=0;Object.defineProperty(a,"fill",{get(){n++;throw 1;}});'
    + 'try{a.fill((n+=10,x));}catch{}String(n);')).toBe('1');
});

test('a replacement can declare its own parameter contract', () => {
  expect(evaluated(single + 'a.fill=function(v:number){return String(v);};a.fill(x);')).toBe(rounded);
  expect(evaluated(single + 'a.fill=function(v){return v;};a.fill("other");')).toBe('other');
});

test('an ordinary array-like has no element destination', () => {
  expect(evaluated(local + 'const a={length:0,push:Array.prototype.push};a.push(x);' + read)).toBe(rounded);
});

test('call and bound forwarding pass already evaluated Numbers', () => {
  expect(evaluated(empty + 'Array.prototype.push.call(a,x);' + read)).toBe(rounded);
  expect(evaluated(empty + 'const put=a.push.bind(a);put(x);' + read)).toBe(rounded);
});

test('an original from another realm specializes at the receiver', async () => {
  const { CreateDataPropertyOrThrow, Value, X } = await import('#self');
  const agent = new Agent({ features: ['runtime-types'] });
  setSurroundingAgent(agent);
  const foreign = new ManagedRealm();
  const selected = EnsureCompletion(foreign.evaluateScriptSkipDebugger('Array.prototype.push;'));
  expect(selected.Type).toBe('normal');
  const realm = new ManagedRealm();
  X(CreateDataPropertyOrThrow(realm.GlobalObject, Value('foreignPush'), selected.Value as EngineValue));
  const result = EnsureCompletion(realm.evaluateScriptSkipDebugger(empty + 'a.put=foreignPush;a.put(x);' + read));
  expect(result.Type).toBe('normal');
  expect((result.Value as { stringValue: () => string }).stringValue()).toBe(exact);
});

test('feature off preserves ordinary argument evaluation', () => {
  const agent = new Agent();
  setSurroundingAgent(agent);
  const result = EnsureCompletion(new ManagedRealm().evaluateScriptSkipDebugger(local + 'const a=[];a.push(...[x]);' + read));
  expect(result.Type).toBe('normal');
  expect((result.Value as { stringValue: () => string }).stringValue()).toBe(rounded);
});

test('recursive selection is captured before a later argument reenters the same site', () => {
  expect(evaluated(empty + 'function f(flag){a.push(flag?x:0,flag?f(false):3);return 4;}f(true);a.join("/");')).toBe(`0/3/${exact}/4`);
});

test('ordinary spread length determines placement of subsequent values', () => {
  expect(evaluated(empty + 'function values(){return [3,4];}a.push(...values(),...[x],x+2);a.join("/");')).toBe(`3/4/${exact}/9007199254740995`);
  expect(evaluated(empty + 'a.push(...[...[x],x]);' + pair)).toBe(`${rounded}/${exact}`);
});

test('a resumed intrinsic iterator supplies its actual key', () => {
  expect(evaluated(empty + 'const iter=Array.prototype.values;Array.prototype[Symbol.iterator]=function(){'
    + 'const cur=iter.call(this);cur.next();return cur;};a.push(...[2,x]);' + read)).toBe(exact);
});

test('a custom iterator yielding the same Number supplies an ordinary value', () => {
  const setup = empty + 'Array.prototype[Symbol.iterator]=function*(){yield this[0];};const b:any=a;';
  expect(evaluated(setup + 'b.push(...[x]);' + read)).toBe(rounded);
  // The signature gives the literal its type where it is written, and the iterator yields that value.
  expect(evaluated(setup + 'a.push(...[x]);' + read)).toBe(exact);
});

for (const [edit, wanted] of [['this[0]=this[0]', rounded], ['Object.freeze(this)', exact]]) {
  test(`the descriptor decides which contribution survives ${edit}`, () => {
    expect(evaluated(empty + `const iter=Array.prototype.values;Array.prototype[Symbol.iterator]=function(){${edit};return iter.call(this);};`
      + 'const b:any=a;b.push(...[x]);' + read)).toBe(wanted);
  });
}

test('splice separates count coercion from heterogeneous replacement positions', () => {
  expect(evaluated(tuple + 'a.splice(0,2,x,x);' + pair)).toBe(`${rounded}/${exact}`);
  expect(evaluated(tuple + 'a.splice(...[0,2,x,x]);' + pair)).toBe(`${rounded}/${exact}`);
  expect(evaluated(tuple + 'let n=0;a.splice({valueOf(){n++;return -1;}},1,x);n+"/"+' + pair)).toBe(`1/0/${exact}`);
});

test('splice uses the captured length across a reentrant coercion', () => {
  expect(evaluated(single + 'let n=0;const k={valueOf(){n++;a.push(1);return 0;}};a.splice(k,1,x);n+"/"+a.join("/");')).toBe(`1/${exact}`);
});

test('fill uses the reached range and skips empty ranges after coercion', () => {
  expect(evaluated(tuple + 'a.fill(x,1);' + pair)).toBe(`0/${exact}`);
  expect(evaluated(tuple + 'a.fill(x,0,1);' + pair)).toBe(`${rounded}/0`);
  expect(evaluated(tuple + 'a.fill(1e-900,2);' + pair)).toBe('0/0');
  expectThrownKind(tuple + 'const b:any=a;b.fill(x);', 'TypeError');
});

test('the extent check precedes conversion at an unresolved insertion', () => {
  expectThrownKind('const a:[1].<uint8>=[1];function g(a:any){a.push(256);}g(a);', 'TypeError');
  expectStaticTypeError('if(false){const a:[1].<uint8>=[1];a.push(1);}');
});

test('the method proof controls early errors and numeric index calls stay checked', () => {
  expectStaticTypeError('if(false){const a:[].<uint8>=[];a["push"]("bad");}');
  expectStaticTypeError('if(false){const a:[].<uint8>=[1];a["0"](1);}');
  expectStaticTypeError('function f(a:[].<uint8>){if(false)a.fill("bad");}');
  expectStaticTypeError('function f(a:[].<uint8>){a.push(1e-900);}');
  expect(ok('function f(a:any){if(false)a.fill("bad");}')).toBe(true);
  expectThrownKind('function f(a:any){a.push(1e-900);}const b:[].<uint8>=[];f(b);', 'RangeError');
});

test('unsupported names do not acquire positional rights', () => {
  expectStaticTypeError(empty + 'a.push(value:x);');
  expectThrownKind(empty + 'const b:any=a;b.push(value:x);', 'TypeError');
});

test('argument effects finish before insertion checks and a failed item prevents all appends', () => {
  expect(evaluated('const a:[].<uint8>=[];const c:any=a;let log="";try{c.push(1,1e-900,(log+="b",2));}catch(e){log+=e.name;}log+"/"+a.join("/");')).toBe('bRangeError/');
});

test('ordinary reads, reference decay and growth retain their checks', () => {
  expectThrownKind('const a:[].<uint64>=[];a.push(x);' + local, 'ReferenceError');
  expectThrownKind(single + 'let ref v=a[0];a.push(x,(a.reserve(64),v));', 'TypeError');
  expectThrownKind(single + 'let ref v=a[0];a.push(x);String(v);', 'TypeError');
  expect(evaluated(single + 'const b:[].<uint64>=[];let ref v=a[0];b.push(x,v);b.join("/");')).toBe(`${exact}/0`);
});

for (const [type, input, wanted] of [
  ['uint64', '1<<40', '1099511627776'], ['uint64', '7/2*2', '6'], ['int64', '-9007199254740993', '-' + exact],
  ['uint8', '300-255', '45'], ['uint64|uint8', '1<<40', '1099511627776'], ['uint64|number', exact, rounded],
  ['bigint', exact, exact], ['decimal128', '1.50', '1.50'], ['decimal128', '0.1+0.2', '0.3'],
  ['decimal128', '1/3*3', '0.9999999999999999999999999999999999'], ['decimal128', '(1<<40)/2', '128'],
  ['rational64', '0.1', '1/10'], ['rational64', '1/3', '1/3'], ['rational64', '1<<40', '256'],
  ['float32', '16777217.0000000001', '16777218'], ['float32', '0.1/0.3', '0.3333333432674408'],
  ['float128', '1<<40', '256'],
]) {
  test(`${type} insertion agrees with the indexed result for ${input}`, () => {
    const source = `const a:[].<${type}>=[0];`;
    expect(evaluated(source + `a[0]=${input};` + read)).toBe(wanted);
    expect(evaluated(source + `a.pop();a.push(${input});` + read)).toBe(wanted);
  });
}

for (const [type, input] of [
  ['uint64', '1e-900'], ['uint64', '9007199254740993.1'], ['uint64', '18446744073709551616'],
  ['uint64', '1<<64'], ['uint8', '255+1'], ['uint64|uint8', '1/10'],
]) {
  test(`${input} cannot round or wrap into ${type} at a dynamic write`, () => {
    expectThrownKind(`const a:[].<${type}>=[];const b:any=a;b.push(${input});`, 'RangeError');
  });
}

test('a write through a live window sees its backing and a replacement sees its own input', () => {
  const span = single + 'const w:Span.<uint64>=a;';
  expect(evaluated(span + 'const b:any=w;b.fill(x);' + read)).toBe(exact);
  expect(evaluated(span + 'Object.getPrototypeOf(w).fill=function(v){return String(v);};w.fill(x);')).toBe(rounded);
  expectThrownKind(span + 'a.reserve(64);const b:any=w;b.fill(1e-900);', 'TypeError');
});

test('a computed key whose type is erased still selects a method', () => {
  expect(evaluated(single + 'function g(k:any){a[k](x);}g("fill");' + read)).toBe(exact);
  expect(evaluated(single + 'let n=0;function key(){n++;return "push";}a[key()](x);n+"/"+String(a[1]);')).toBe(`1/${exact}`);
  expect(evaluated(single + 'a["add"]=a.push;a["add"](x);String(a[1]);')).toBe(exact);
});

test('a getter returning a replacement does not inherit fill context', () => {
  expect(evaluated(single + 'let n=0;Object.defineProperty(a,"fill",{get(){n++;return function(v){return String(v)+"/"+n;};}});a.fill(x);')).toBe(`${rounded}/1`);
});

test('a selected fresh spread and a fixed-length replacement keep the input', () => {
  expect(evaluated(single + 'a.fill(...(true?[x]:[2]));' + read)).toBe(exact);
  expect(evaluated(local + 'const a:[1].<uint64>=[1];a.splice(0,1,x);' + read)).toBe(exact);
});

test('a proved tuple replacement still checks the actual slot', () => {
  expectStaticTypeError('if(false){const a:[uint64,number]=[1,2];a.splice(0,1,1e-900);}');
  expectStaticTypeError('if(false){const a:[number,uint64]=[1,2];a.fill(1e-900,1);}');
});

test('a finite expression cannot become an infinity at a dynamic destination', () => {
  expectThrownKind('const a:[].<float64>=[];const b:any=a;b.push(1e308*10);', 'RangeError');
  expectThrownKind('const a:[].<float128>=[0];const b:any=a;b.fill(1e4900*1e4900);', 'RangeError');
});

test('bigint uses the integral fraction when an exponent prevents integer folding', () => {
  expect(evaluated('const a:[].<bigint>=[];const b:any=a;b.push(1e18+1);' + read)).toBe('1000000000000000001');
});

const guards = local + 'type A=[...[].<uint64>,...[].<string>];type B=[...[].<string>,...[].<uint64>];const raw:any=[];';
const numericFirst = guards + 'const a:A=raw;const b:B=raw;';
const stringFirst = guards + 'const b:B=raw;const a:A=raw;const again:B=raw;';
const stored = 'String(raw[0])+"/"+typeof raw[0]+"/"+String(raw is A)+"/"+String(raw is B);';

for (const call of ['raw.push(x);', 'raw.unshift(x);', 'raw.splice(0,0,x);']) {
  test(`${call} converts at the first acquired scalar rest guard`, () => {
    expect(evaluated(numericFirst + call + stored)).toBe(`${exact}/number/true/true`);
    expect(evaluated(stringFirst + call + stored)).toBe(`${rounded}/string/true/true`);
  });
}

test('a failed integral scalar rest candidate still permits a later string candidate', () => {
  expect(evaluated(numericFirst + 'raw.push(1e-900);' + stored)).toBe('0/string/true/true');
});

for (const call of ['a.unshift(x,1e-900);', 'a.splice(0,0,x,1e-900);']) {
  test(`${call} makes no writes on a later item range failure`, () => {
    expect(evaluated(single + `const b:any=a;let error="";try{${call.replace('a.', 'b.')}}catch(e){error=e.name;}error+"/"+a.join("/");`)).toBe('RangeError/0');
  });
}

test('fill on a frozen destination rejects writes before dynamic numeric conversion', () => {
  expectThrownKind(single + 'Object.freeze(a);const b:any=a;b.fill(1e-900);', 'TypeError');
});

const buffer = local + 'const buf=new ArrayBuffer(16,{maxByteLength:32});const a=Span.<uint64>(buf,0,2,8);const b:any=a;';

test('a buffer view encodes the input at each reached element', () => {
  expect(evaluated(buffer + 'b.fill(x);' + pair)).toBe(`${exact}/${exact}`);
  expectThrownKind(buffer + 'b.fill(1e-900);', 'RangeError');
});

test('a resize during index coercion takes precedence over numeric conversion', () => {
  expectThrownKind(buffer + 'b.fill(1e-900,{valueOf(){buf.resize(0);return 0;}});', 'TypeError');
});

const late = local + 'const a:any=[];function attach(){const b:[].<uint64>=a;}';
for (const call of [
  'a.push((attach(),x));',
  'a.push(x,(attach(),1));',
  'a.push(...[x],(attach(),1));',
  'a.unshift(x,(attach(),1));',
  'a.splice((attach(),0),0,x);',
  'a.splice({valueOf(){attach();return 0;}},0,x);',
  'a.push(uint64(0));a.fill(x,{valueOf(){attach();return 0;}});',
]) {
  test(`a contract acquired after lookup applies when ${call} takes its value`, () => {
    expect(evaluated(late + call + 'String(a[0])+"/"+String(Reflect.typeOf(a[0]));')).toBe(`${exact}/uint.<64>`);
  });
}

test('a later argument can acquire the first ordered scalar rest guard', () => {
  expect(evaluated(guards + 'function attach(){const a:A=raw;}raw.push(x,(attach(),1));' + stored)).toBe(`${exact}/number/true/true`);
});

test('an ordinary array does not acquire a context from the selected method', () => {
  expect(evaluated(late + 'a.push(x);String(a[0])+"/"+String(Reflect.typeOf(a[0]));')).toBe(`${rounded}/number`);
});

test('admission that converts into a separate array gives the original no context', () => {
  const src = local + 'const a:any=[0];let same=true;function attach(){const b:[].<uint64>=a;same=b===a;}';
  expect(evaluated(src + 'a.fill(x,{valueOf(){attach();return 0;}});String(same)+"/"+String(a[0])+"/"+String(Reflect.typeOf(a[0]));')).toBe(`false/${rounded}/number`);
});

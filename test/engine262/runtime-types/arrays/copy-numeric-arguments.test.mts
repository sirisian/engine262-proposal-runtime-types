import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, expectStaticTypeError, expectThrownKind, ok } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';
import { Agent, ManagedRealm, EnsureCompletion, setSurroundingAgent, type Value as EngineValue } from '#self';

// #sec-intrinsic-array-contracts. Both inputs below have the same Number value.
const exact = '9007199254740993';
const rounded = '9007199254740992';
const local = `const x=${exact};`;
const one = 'const a:[].<uint64>=[1];';
const owned = local + one;
const hidden = owned + 'const c:any=a;';
const span = owned + 'const s:Span.<uint64>=a;';
const readonly = owned + 'const s:ReadonlySpan.<uint64>=a;';
const viewed = local + 'const buf=new ArrayBuffer(8,{maxByteLength:16});const s=Span.<uint64>(buf,0,1,8);';
const repeated = 'const a:[...[2].<uint64>,string]=[1,2,"s"];';
const read = 'String(b[0]);';
const typed = 'String(b[0])+"/"+String(Reflect.typeOf(b[0]));';
const later = 'let result="";try{b[0]=-1;}catch(e){result=e.name;}result+"/"+String(b[0]);';

for (const name of ['with', 'toSpliced']) {
  const index = name === 'with' ? 1 : 2;
  const head = name === 'with' ? '0,' : '0,1,';
  const call = (arg: string, target = `a.${name}`) => `${target}(${head}${arg})`;
  const copy = (arg: string, target?: string) => `const b:any=${call(arg, target)};`;
  const replacement = `function(){const v=arguments[${index}];return String(Reflect.typeOf(v))+"/"+String(v);}`;

  for (const input of [exact, 'x', '(0,x)', '2**53+1', 'true?x:1', '...[x]', '...(true?[x]:[2])']) {
    test(`${name} uses the selected input ${input}`, () => {
      expect(evaluated(owned + copy(input) + typed)).toBe(`${exact}/uint.<64>`);
    });
  }

  for (const target of [`a["${name}"]`, `(a["${name}"])`, `a?.${name}`, `a.${name}?.`, `a?.["${name}"]?.`]) {
    test(`${target} uses the selected original`, () => {
      expect(evaluated(owned + copy('x', target) + read)).toBe(exact);
    });
  }

  for (const [label, initial] of [['owned', owned], ['span', span], ['readonly', readonly], ['view', viewed]]) {
    const obj = label === 'owned' ? 'a' : 's';
    test(`${name} selects a computed ${label} method once`, () => {
      expect(evaluated(initial + `let n=0;function key():string{n++;return "${name}";}`
        + copy('x', `${obj}[key()]`) + 'n+"/"+' + read)).toBe(`1/${exact}`);
      expect(evaluated(initial + copy('x', `${obj}["${name}"]`) + typed)).toBe(`${exact}/uint.<64>`);
    });
    test(`${name} uses the ${label} contract even through any`, () => {
      expect(evaluated(initial + `const c:any=${obj};` + copy('x', `c.${name}`) + later)).toBe(`RangeError/${exact}`);
      expectThrownKind(initial + `const c:any=${obj};` + call('1e-900', `c.${name}`) + ';', 'RangeError');
    });
    test(`${name} on ${label} keeps the chosen method after argument effects`, () => {
      expect(evaluated(initial + `let n=0;const p=Object.getPrototypeOf(${obj});const orig=${obj}.${name};`
        + `Object.defineProperty(p,"${name}",{configurable:true,get(){n++;return orig;}});`
        + copy(`(delete p.${name},x)`, `${obj}.${name}`) + 'n+"/"+' + read)).toBe(`1/${exact}`);
    });
    test(`${name} on ${label} does not contextualize a replacement`, () => {
      expect(evaluated(initial + `Object.getPrototypeOf(${obj}).${name}=${replacement};`
        + call('x', `${obj}.${name}`) + ';')).toBe(`number/${rounded}`);
    });
  }

  for (const [label, start, input] of [
    ['any', 'const v:any=x;', 'v'], ['let', 'let v=x;', 'v'],
    ['stored spread', 'const v=[x];', '...v'], ['getter', 'const v={get x(){return x;}};', 'v.x'],
    ['call result', 'function f(){return x;}', 'f()'],
  ]) {
    test(`${name} respects the ${label} boundary`, () => {
      expect(evaluated(owned + start + copy(input) + read)).toBe(rounded);
    });
  }

  for (const [label, imports, argument] of [
    ['named', 'import {id as x} from "source";', 'x'],
    ['namespace', 'import * as ns from "source";let n=0;', 'ns[(n++,"id")]'],
  ]) {
    test(`${name} preserves the selected ${label} import`, async () => {
      expect(await observeModuleGraph({
        source: `export const id=${exact};`,
        main: imports + one + copy(argument) + `if(String(b[0])!=="${exact}")throw Error("digits");`
          + (label === 'namespace' ? 'if(n!==1)throw Error("reads");' : ''),
      })).toMatchObject({ status: 'fulfilled' });
    });
  }

  test(`${name} preserves an explicit conversion and ordinary forwarding`, () => {
    expect(evaluated(owned + copy('uint64(x)') + read)).toBe(exact);
    expect(evaluated(owned + `const b=Array.prototype.${name}.call(a,${head}x);` + read)).toBe(rounded);
    expect(evaluated(owned + `const f=a.${name}.bind(a);` + copy('x', 'f') + read)).toBe(rounded);
  });

  test(`${name} under another name on an array and on an ordinary object`, () => {
    expect(evaluated(owned + `a.copy=a.${name};` + copy('x', 'a.copy') + read)).toBe(exact);
    expect(evaluated(local + `const a={length:1,0:1,copy:Array.prototype.${name}};` + copy('x', 'a.copy') + read)).toBe(rounded);
  });

  test(`${name} under another prototype and an own replacement`, () => {
    expect(evaluated(owned + `a.${name}=${replacement};` + call('x') + ';')).toBe(`number/${rounded}`);
    expect(evaluatedSequence([`Array.prototype.${name}=${replacement};"ready";`, owned + call('x') + ';'])).toBe(`number/${rounded}`);
  });

  test(`${name} reads a throwing getter before arguments and short circuits optional calls`, () => {
    expect(evaluated(owned + `let n=0;Object.defineProperty(a,"${name}",{get(){n++;throw 1;}});try{${call('(n+=10,x)')};}catch{}String(n);`)).toBe('1');
    expect(evaluated(owned + `let n=0;const t:any=null;${call('(n++,x)', `t?.${name}`)};String(n);`)).toBe('0');
  });

  test(`${name} respects the number boundary`, () => {
    expectStaticTypeError(owned + 'const v:number=x;' + copy('v'));
    expect(evaluated(hidden + 'const v:number=x;' + copy('v', `c.${name}`) + read)).toBe(rounded);
  });

  test(`${name} keeps its operand across reentry and skips unsupported names`, () => {
    expect(evaluated(hidden + `function f(d){const b=${call('d?x:0,d?(f(false),2):1', `c.${name}`)};return String(b[0]);}f(true);`)).toBe(exact);
    expectStaticTypeError(owned + call('value:x') + ';');
    expectThrownKind(hidden + call('value:x', `c.${name}`) + ';', 'TypeError');
  });

  test(`${name} checks proved replacements and defers unresolved ones`, () => {
    expectStaticTypeError(`if(false){${one}${call('1e-900')};}`);
    expectStaticTypeError(`if(false){${one}${call('"bad"', `a["${name}"]`)};}`);
    expectStaticTypeError(`function f(a:[].<uint64>){if(false)${call('"bad"')};}`);
    expectStaticTypeError(`function f(a:[].<uint64>){return ${call('1e-900')};}`);
    expect(ok(`function f(a:any){if(false)${call('"bad"')};}`)).toBe(true);
    expectThrownKind(`function f(a:any){return ${call('1e-900')};}const b:[].<uint64>=[1];f(b);`, 'RangeError');
  });
}


test('the normalized index selects the actual tuple position', () => {
  const tuple = local + 'const a:[number,uint64]=[1,2];';
  expect(evaluated(tuple + 'String(a.with(0,x)[0])+"/"+String(a.with(-1,x)[1]);')).toBe(`${rounded}/${exact}`);
  expect(evaluated(tuple + 'let n=0;const b=a.with({valueOf(){n++;return -1;}},x);n+"/"+String(b[1]);')).toBe(`1/${exact}`);
  expect(evaluated(tuple + 'const b=a.with(...[1,x]);String(b[1]);')).toBe(exact);
});

test('a finite run supplies each occupied position, including relative indices', () => {
  for (const at of ['1', '-2', '"1"', '1.8']) {
    expect(ok(`if(false){${repeated}a.with(${at},2);}`)).toBe(true);
    expectStaticTypeError(`if(false){${repeated}a.with(${at},"bad");}`);
    expect(evaluated(local + repeated + `const b:any=a.with(${at},x);String(b[1]);`)).toBe(exact);
  }
  expectStaticTypeError(`if(false){${repeated}a.with(2,2);}`);
  expectThrownKind(local + repeated + 'const b:any=a.with(1,x);b.push("s");', 'TypeError');
});

test('a relative index in an anchored suffix skips unrelated rest types', () => {
  const start = 'const a:[...[].<string>,uint64]=["s",2];';
  expect(ok(`if(false){${start}a.with(-1,2);}`)).toBe(true);
  expectStaticTypeError(`if(false){${start}a.with(-1,"bad");}`);
  expect(evaluated(local + start + 'const b:any=a.with(-1,x);b[0]=true;String(b[1])+"/"+typeof b[0];')).toBe(`${exact}/boolean`);
});

test('a numeric source can fit several possible positions independently', () => {
  const start = 'const a:[uint64,uint8=1]=[1];';
  expect(ok(`if(false){${start}a.with(-1,5);}`)).toBe(true);
  expectStaticTypeError(`if(false){${start}a.with(-1,300);}`);
  expect(ok('if(false){const a:[...[].<uint64>,uint8]=[1];a.with(0,5);}')).toBe(true);
  expectStaticTypeError('if(false){const a:[...[].<uint64>,uint8]=[1];a.with(0,300);}');
});

test('with skips a replacement if its index is outside the fixed domain', () => {
  expectThrownKind('const a:[1].<uint64>=[1];a.with(1,1e-900);', 'RangeError');
  expectThrownKind('const a:[uint64]=[1];a.with(-2,"bad");', 'RangeError');
  expect(evaluated(hidden + 'let n=0;try{c.with({valueOf(){n++;throw "first";}},1e-900);}catch(e){n+"/"+e;}')).toBe('1/first');
});

test('a tuple alone gives toSpliced no insertion or result contract', () => {
  expect(ok('if(false){const a:[uint64]=[1];a.toSpliced(0,1,"ok");}')).toBe(true);
  expect(ok('if(false){const a:[uint64]=[1];a.toSpliced(0,1,1e-900);}')).toBe(true);
  expect(evaluated(local + 'const a:[uint64]=[1];const b:any=a.toSpliced(0,1,x);' + typed)).toBe(`${rounded}/number`);
  expect(evaluated(local + 'const a:[uint64]=[1];const b:any=a.toSpliced(0,1,x);b[0]=-1;b.push(true);b.join("/");')).toBe('-1/true');
});

test('an unbounded ordered tuple checks the replacement without giving its copy a guard', () => {
  const start = local + 'const a:[...[].<string>,...[].<uint64>]=["s"];const b:any=a.with(0,x);';
  expect(evaluated(start + typed)).toBe(`${exact}/uint.<64>`);
  expect(evaluated(start + 'b[0]=true;String(b[0])+"/"+a[0];')).toBe('true/s');
});

test('fixed and placed arrays retain extent in with and lose it in toSpliced', () => {
  for (const setup of ['const a:[1].<uint64>=[1];', 'const a=new(new ArrayBuffer(8),0,8) [1].<uint64>();']) {
    const base = local + setup;
    expect(evaluated(base + 'const b:any=a.with(-1,x);' + typed)).toBe(`${exact}/uint.<64>`);
    expectThrownKind(base + 'const b:any=a.with(-1,x);b.push(1);', 'TypeError');
    expect(evaluated(base + 'const b:any=a.toSpliced(0,1,x);b.push(x);b.join("/");')).toBe(`${exact}/${exact}`);
  }
});

test('index and count coercions run once, after arguments and before item conversion', () => {
  const setup = local + 'const a:[].<uint64>=[1,2];let log="";';
  expect(evaluated(setup + 'const b=a.toSpliced({valueOf(){log+="s";return -1;}},{valueOf(){log+="c";return 1;}},'
    + '(log+="i",x),x+2);log+"/"+b.join("/");')).toBe(`isc/1/${exact}/9007199254740995`);
  expect(evaluated(setup + 'const c:any=a;try{c.toSpliced(0,{valueOf(){log+="c";throw "bad";}},1e-900);}catch(e){log+"/"+e;}')).toBe('c/bad');
});

test('spread iteration decides the first inserted item and later positions', () => {
  expect(evaluated(owned + 'function start(){return [0,1];}const b=a.toSpliced(...start(),...[x],x+2);b.join("/");')).toBe(`${exact}/9007199254740995`);
  expect(evaluated(owned + 'const b=a.toSpliced(...[0,1,x,x+2]);b.join("/");')).toBe(`${exact}/9007199254740995`);
  expect(evaluated(owned + 'const iter=Array.prototype.values;Array.prototype[Symbol.iterator]=function(){const it=iter.call(this);it.next();return it;};'
    + 'const b=a.with(...[2,0,x]);' + read)).toBe(exact);
  const iterated = hidden + 'Array.prototype[Symbol.iterator]=function*(){yield this[0];};';
  expect(evaluated(iterated + 'const b=c.with(0,...[x]);' + read)).toBe(rounded);
  // The signature gives the literal its type where it is written, and the iterator yields that value.
  expect(evaluated(iterated + 'const b=a.with(0,...[x]);' + read)).toBe(exact);
});

test('the selected intrinsic determines positions under an alias', () => {
  expect(evaluated(owned + 'a.with=a.toSpliced;const b=a.with(0,1,x);' + read)).toBe(exact);
  expect(evaluated(owned + 'a.toSpliced=a.with;const b=a.toSpliced(0,x,1e-900);' + read)).toBe(exact);
});

test('the contract can be established by an argument after lookup', () => {
  const setup = local + 'const a:any=[uint64(1)];function attach(){const b:[].<uint64>=a;}';
  expect(evaluated(setup + 'const b=a.with((attach(),0),x);' + typed)).toBe(`${exact}/uint.<64>`);
  expect(evaluated(setup + 'const b=a.toSpliced(0,{valueOf(){attach();return 1;}},x);' + typed)).toBe(`${exact}/uint.<64>`);
});

test('copies leave source references live and respect earlier invalidation', () => {
  expect(evaluated(owned + 'let ref r=a[0];const b=a.with(0,x);b.reserve(64);String(r)+"/" + ' + read)).toBe(`1/${exact}`);
  expectThrownKind(owned + 'let ref r=a[0];a.toSpliced(0,1,x,(a.reserve(64),r));', 'TypeError');
  expectThrownKind(one + 'a.with(0,x);' + local, 'ReferenceError');
});

test('a foreign original and a foreign window use the exposed element type', async () => {
  const { CreateDataPropertyOrThrow, Value, X } = await import('#self');
  const agent = new Agent({ features: ['runtime-types'] });
  setSurroundingAgent(agent);
  const foreign = new ManagedRealm();
  const realm = new ManagedRealm();
  for (const [name, source] of [['foreignWith', 'Array.prototype.with;'], ['foreignSpan', span + 's;']]) {
    const entry = EnsureCompletion(foreign.evaluateScriptSkipDebugger(source));
    expect(entry.Type).toBe('normal');
    X(CreateDataPropertyOrThrow(realm.GlobalObject, Value(name), entry.Value as EngineValue));
  }
  const result = EnsureCompletion(realm.evaluateScriptSkipDebugger(owned + 'a.other=foreignWith;'
    + 'const b=a.other(0,x);const c:any=foreignSpan.toSpliced(0,1,x);let e="";try{c[0]=-1;}catch(err){e=err.name;}'
    + 'String(b[0])+"/"+String(c[0])+"/"+e;'));
  expect(result.Type).toBe('normal');
  expect((result.Value as { stringValue: () => string }).stringValue()).toBe(`${exact}/${exact}/RangeError`);
});

test('feature off retains plain JavaScript inputs and copies', () => {
  const agent = new Agent();
  setSurroundingAgent(agent);
  const result = EnsureCompletion(new ManagedRealm().evaluateScriptSkipDebugger(local
    + 'const a=[1];String(a.with(0,x)[0])+"/"+String(a.toSpliced(0,1,x)[0]);'));
  expect(result.Type).toBe('normal');
  expect((result.Value as { stringValue: () => string }).stringValue()).toBe(`${rounded}/${rounded}`);
});

const borrowed = 'const a:any=[uint64(1),uint64(2),uint64(3)];const s:Span.<uint64>=a;';
const wide = owned + 'const s:ReadonlySpan.<uint64|string>=a;';
const resizable = 'const buf=new ArrayBuffer(16,{maxByteLength:32});const s=Span.<uint64>(buf);';
const getter = 'let n=0;Object.defineProperty(a,"0",{get(){n++;return uint64(4);}});';
const calls = ['with(0,x)', 'toSpliced(0,1,x)', 'slice()', 'filter(()=>true)', 'toSorted()', 'toReversed()'];
for (const call of calls) {
  const make = `const b:any=s.${call};`;
  for (const [label, start] of [['span', span], ['readonly', readonly], ['view', viewed]]) {
    test(`${label}.${call} gives independent growable typed storage`, () => {
      const source = label === 'view' ? '0' : '1';
      const initial = call.includes(',x') ? exact : source;
      expect(evaluated(start + make + later)).toBe(`RangeError/${initial}`);
      expect(evaluated(start + make + 'b.push(x);String(s[0])+"/"+String(b[1]);')).toBe(`${source}/${exact}`);
    });
  }

  test(`${call} keeps the type exposed by a widened readonly window`, () => {
    expect(evaluated(wide + make + 'b[0]="s";String(b[0])+"/"+String(a[0])+"/"+String(Reflect.typeOf(b));'))
      .toBe('s/1/[].<string | uint.<64>>');
  });

  test(`${call} reads a contributing accessor just once and checks a changed alias`, () => {
    const start = local + borrowed;
    const action = make.replace('(0,', '(1,');
    expect(evaluated(start + getter + action + 'String(n);')).toBe('1');
    expectThrownKind(start + 'a[0]="bad";' + action, 'TypeError');
  });
}

test('a window result keeps its element contract when empty', () => {
  for (const call of ['slice(1)', 'toSpliced(0)', 'filter(()=>false)']) {
    expectThrownKind(readonly + `const b:any=s.${call};b.push(-1);`, 'RangeError');
  }
  expect(evaluated(readonly + 'const b:any=s.map(()=>true);b[0]="s";b[0];')).toBe('s');
});

test('a copied inline element belongs to the new array', () => {
  const start = 'value class P{x:uint8;}const a:[].<P>=[new P()];a[0].x=3;const s:ReadonlySpan.<P>=a;';
  for (const call of ['slice()', 'with(0,s[0])', 'toSpliced(0,1,s[0])']) {
    expect(evaluated(start + `const b:any=s.${call};b[0].x=7;String(b[0].x)+"/"+String(a[0].x);`)).toBe('7/3');
  }
});

test('with and toSpliced never read a replaced or removed element', () => {
  const start = local + borrowed + 'Object.defineProperty(a,"0",{get(){throw Error("unreachable");}});';
  for (const call of ['with(0,x)', 'toSpliced(0,1,x)']) {
    expect(evaluated(start + `const b=s.${call};` + read)).toBe(exact);
    expect(evaluated(local + borrowed + 'a[0]="bad";' + `const b=s.${call};` + read)).toBe(exact);
  }
});

test('abrupt completions distinguish replacement, prefix, insertions and suffix', () => {
  const run = (index: number, call: string) => evaluated(borrowed + 'let log="";'
    + `Object.defineProperty(a,"${index}",{get(){log+="r";throw Error("read");}});`
    + `try{s.${call};}catch(e){log+=e.name;}log;`);
  expect(run(0, 'with(1,1e-900)')).toBe('RangeError');
  expect(run(0, 'toSpliced(1,1,1e-900)')).toBe('rError');
  expect(run(2, 'toSpliced(1,1,1e-900)')).toBe('RangeError');
  expect(run(2, 'toSpliced(1,1,42)')).toBe('rError');
});

test('omission, explicit undefined and excess arguments preserve their ordinary roles', () => {
  expect(evaluated(span + 's.toSpliced().join("/")+"|"+s.toSpliced(0).join("/")+"|"+s.toSpliced(0,undefined,x).join("/");'))
    .toBe(`1||${exact}/1`);
  expectThrownKind(span + 's.with(0);', 'TypeError');
  expect(evaluated(span + 'const b=s.with(0,x,1e-900);' + read)).toBe(exact);
});

test('skipped elements cannot grant access to a relocated source', () => {
  const start = span + 'a.reserve(64);';
  for (const call of ['with(0,x)', 'toSpliced(0,1,x)']) {
    const copy = start + `const b:any=s.${call};`;
    expect(evaluated(copy + later)).toBe(`RangeError/${exact}`);
    expectThrownKind(copy + 's[0];', 'TypeError');
  }
  expectThrownKind(start + 's.toSpliced(0,0,x);', 'TypeError');
  expectThrownKind(local + 'const a:[].<uint64>=[1,2];const s:Span.<uint64>=a;'
    + 's.with({valueOf(){a.reserve(64);return 0;}},x);', 'TypeError');
});

test('buffer checks use current bounds at reached reads and end at a completed copy', () => {
  expect(evaluated(viewed + 'const b:any=s.with({valueOf(){buf.resize(0);return 0;}},x);' + later)).toBe(`RangeError/${exact}`);
  expect(evaluated(viewed + 'const b:any=s.toSpliced(0,0,x);buf.resize(0);b.join("/");')).toBe(`${exact}/0`);
  expectThrownKind(viewed + 's.toSpliced(0,{valueOf(){buf.resize(0);return 0;}},x);', 'TypeError');
  expectThrownKind(resizable + 's.slice({valueOf(){buf.resize(0);return 0;}});', 'RangeError');
  expect(evaluated(resizable + 'let n=0;const b:any=s.filter(()=>{n++;buf.resize(0);return true;});n+"/"+String(b.length);')).toBe('1/1');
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
  test(`${type} copies agree with the indexed result for ${input}`, () => {
    const start = `const a:[].<${type}>=[0];`;
    expect(evaluated(start + `const b=a.with(0,${input});` + read)).toBe(wanted);
    expect(evaluated(start + `const b=a.toSpliced(0,1,${input});` + read)).toBe(wanted);
  });
}

for (const [type, input] of [
  ['uint64', '1e-900'], ['uint64', '9007199254740993.1'], ['uint64', '18446744073709551616'],
  ['uint64', '1<<64'], ['uint8', '255+1'], ['uint64|uint8', '1/10'],
]) {
  test(`${input} cannot round or wrap into a ${type} copy`, () => {
    const start = `const a:[].<${type}>=[0];const b:any=a;`;
    expectThrownKind(start + `b.with(0,${input});`, 'RangeError');
    expectThrownKind(start + `b.toSpliced(0,1,${input});`, 'RangeError');
  });
}

const attach = local + 'const a:any=[uint64(1),uint64(2)];function attach(){const b:[].<uint64>=a;}';
const late = attach + 'let n=0;Object.defineProperty(a,"0",{configurable:true,get(){n++;'
  + 'Object.defineProperty(a,"0",{value:uint64(1),writable:true,enumerable:true,configurable:true});'
  + 'attach();return "bad";}});';

for (const call of ['with(1,x)', 'toSpliced(1,1,x)', 'toSpliced(0,0,x)', 'slice()', 'filter(()=>true)', 'toSorted()', 'toReversed()']) {
  test(`${call} does not adopt storage acquired while copying source elements`, () => {
    const start = late + `const b:any=a.${call};`;
    expect(evaluated(start + 'b[0]="ok";String(n)+"/"+String(b[0])+"/"+String(a[0]);')).toBe('1/ok/1');
    if (call.includes(',x')) {
      const index = call === 'toSpliced(0,0,x)' ? 0 : 1;
      expect(evaluated(start + `String(b[${index}]);`)).toBe(rounded);
    }
  });
}

test('storage acquired while coercing an index is visible before copying begins', () => {
  const start = attach + 'const i={valueOf(){attach();return 0;}};';
  for (const call of ['with(i,x)', 'toSpliced(i,1,x)', 'slice(i)']) {
    expectThrownKind(start + `const b:any=a.${call};b[0]=-1;`, 'RangeError');
  }
});

test('a window presence check does not fetch the value', () => {
  expect(evaluated(borrowed + getter + 'const present=0 in s;String(present)+"/"+n+"/"+String(s[0])+"/"+n;')).toBe('true/0/4/1');
  expect(evaluated(borrowed + getter + 'const b=s.concat(s);String(n)+"/"+String(b[0])+"/"+String(b[3]);')).toBe('2/4/4');
  expectThrownKind(span + 'a.reserve(64);0 in s;', 'TypeError');
  expectThrownKind(borrowed + 'Object.defineProperty(a,"0",{get(){return 1;}});s.slice();', 'TypeError');
  expect(evaluated(borrowed + 'a[0]="bad";const b=s.filter(()=>false);String(b.length);')).toBe('0');
});

for (const call of ['with', 'toSpliced']) {
  test(`${call} through optional computed selection uses the widened type`, () => {
    const args = call === 'with' ? '0,"s"' : '0,1,"s"';
    expect(evaluated(wide + `const b:any=s?.["${call}"]?.(${args});b.push(x);`
      + 'let t="";try{b[0]=Symbol();}catch(e){t=e.name;}t+"/"+b.join("/");')).toBe(`TypeError/s/${exact}`);
  });
}

test('a computed read of a withheld method still gets the readonly diagnostic', () => {
  expectStaticTypeError(readonly + 's["fill"](1);');
});

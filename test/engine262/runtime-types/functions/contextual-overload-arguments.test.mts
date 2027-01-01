import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind, observeScript } from '../harness.mts';

const arm = (t: string, result: string) => `function send(x:${t}):string{return ${result};}`;
const bytes = arm('[].<uint8>', '"bytes"');
const text = arm('string', '"text"');
const words = arm('[].<uint16>', '"words"');

test.each([
  ['[].<uint8>', '[1,2,3]', 'String(x[0] is uint8)', 'true'],
  ['[].<uint8>', '[]', 'String(x.length)', '0'],
  ['[].<uint8>', '[1+2]', 'String(x[0])', '3'],
  ['[uint8,string]', '[1,"row"]', 'String(x[0])+x[1]', '1row'],
  ['{n:uint8}', '{n:1}', 'String(x.n is uint8)', 'true'],
  ['{n:[].<uint8>}', '{n:[2]}', 'String(x.n[0] is uint8)', 'true'],
  ['(x:uint8)=>uint8', 'x=>x', 'String(x(3))', '3'],
  ['(x:uint8)=>uint8', 'function(v){return v;}', 'String(x(3))', '3'],
  ['Map.<string,uint8>', 'new Map([["id",1]])', 'String(x.size)', '1'],
  ['Set.<uint8>', 'new Set([1])', 'String(x.size)', '1'],
])('a fresh %s argument %s takes the unique destination in either order', (type, source, result, expected) => {
  const specific = arm(type, result);
  for (const group of [specific + text, text + specific]) {
    expect(evaluated(group + `send(${source});`)).toBe(expected);
  }
});

test.each([
  ['[].<uint8>', '[].<uint16>', '[300]'],
  ['{x:uint8}', '{x:uint16}', '{x:300}'],
  ['(x:string)=>uint8', '(x:uint8)=>uint8', 'x=>x'],
  ['Map.<string,uint8>', 'Map.<string,uint16>', 'new Map([["a",300]])'],
  ['Set.<uint8>', 'Set.<uint16>', 'new Set([300])'],
])('a failed %s trial leaves no marks on the %s candidate', (bad, good, arg) => {
  const miss = arm(bad, '"miss"');
  const hit = arm(good, '"hit"');
  for (const group of [miss + hit, hit + miss]) {
    expect(evaluated(group + `send(${arg});`)).toBe('hit');
  }
});

test.each([
  ['[].<uint8>', '[].<uint16>', '[1]'],
  ['[].<uint8>', '[].<uint16>', '[]'],
  ['{n:uint8}', '{n:uint16}', '{n:1}'],
  ['(v:uint8)=>uint8', '(v:string)=>string', 'v=>v'],
])('two equally good contexts %s and %s stay ambiguous', (a, b, arg) => {
  for (const pair of [[a, b], [b, a]]) {
    expect(observeScript(arm(pair[0], '"a"') + arm(pair[1], '"b"') + `send(${arg});`)).toMatchObject({
      bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-ambiguous-call' },
    });
  }
});

test('an ordinary exact type beats adaptation, which beats a catch-all', () => {
  expect(evaluated(bytes + arm('[].<number>', '"numbers"') + 'send([1]);')).toBe('numbers');
  expect(evaluated(bytes + arm('any', '"other"') + 'send([1]);')).toBe('bytes');
  expect(evaluated(bytes + words + 'send([1]:=[].<uint16>);')).toBe('words');
});

test('each named argument evaluates once, even with a failed candidate', () => {
  expect(evaluated('let ticks=0;' + words + bytes + 'send(x:[(++ticks,300)])+String(ticks);')).toBe('words1');
});

test('arity excludes an otherwise equally good context', () => {
  expect(evaluated(bytes + 'function send(x:[].<uint16>,y:string):string{return y;}send([1]);')).toBe('bytes');
});

test('an overloaded constructor and a method receive the selected literal', () => {
  expect(evaluated(`
    class C{
      n:number=0;
      constructor(x:[].<uint8>){this.n=x.length;}
      constructor(x:string){this.n=0;}
      send(x:[].<uint8>):string{return String(this.n+x.length);}
      send(x:string):string{return x;}
    }
    new C([1]).send([2,3]);
  `)).toBe('3');
});

test.each([
  ['[uint8,string]', '[1,"a"]'],
  ['Map.<string,uint8>', 'new Map([["a",1]])'],
  ['Set.<uint8>', 'new Set([1])'],
])('both views of an implementation receive %s', (type, source) => {
  const defs = `
    abstract class Shape{abstract scale(by:${type}):number;}
    class Dot extends Shape{scale(by:${type}):number{return 2;}}
  `;
  expect(evaluated(defs + `String(new Dot().scale(${source}));`)).toBe('2');
  expect(evaluated(defs + `const s:Shape=new Dot();String(s.scale(${source}));`)).toBe('2');
});

test('no trial relabels a stored value, an erased value, a reference or a fixed operand', () => {
  expectStaticTypeError(bytes + text + 'const a:[].<number>=[1];send(a);');
  expectThrownKind(bytes + text + 'const a:any=[1];send(a);', 'TypeError');
  expectStaticTypeError('function send(ref x:[].<uint8>):string{return "r";}' + text + 'send([1]);');
  expectStaticTypeError(bytes + text + 'send([1:=uint16]);');
  expectStaticTypeError(bytes + text + 'send([300]);');
});

test('runtime admission still rejects a bad erased element before entry', () => {
  expect(evaluated(`
    let entered=false;
    function send(x:[].<uint8>):string{entered=true;return "bytes";}
    ${text}
    const x:any="bad";
    try{send([x]);}catch(e){if(!(e instanceof TypeError))throw e;}
    String(entered);
  `)).toBe('false');
});

test.each(['()=>new Dog()', '()=>{return new Dog();}', 'function(){return new Dog();}'])(
  'an immediate call of %s uses a stable class at this site', (fn) => {
    expect(observeScript(`class Dog{age:uint8=1;}const make=${fn};const s:string=make();`)).toMatchObject({
      bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-assignability' },
    });
  });

test('a different constructor, replaceable closure or erased closure supplies no fixed Dog result', () => {
  expectThrownKind('class Dog{}const make=()=>new Dog();Dog=class{};const s:string=make();', 'TypeError');
  expect(evaluated('class Dog{}let make=()=>new Dog();make=()=>"ok";const s:string=make();s;')).toBe('ok');
  expectThrownKind('class Dog{}const make:any=()=>new Dog();const s:string=make();', 'TypeError');
  expect(evaluated('const f=()=>1;const n:string=f();n;')).toBe('1');
});

test('nested array arguments keep the result and check the innermost call', () => {
  const defs = `
    function f(v:[].<uint8>):uint8{return v[0];}
    function f(v:string):string{return v;}
  `;
  const nest = (arg: string) => defs + 'String(' + 'f(['.repeat(10) + arg + '])'.repeat(10) + ');';
  expect(evaluated(nest('1'))).toBe('1');
  expectStaticTypeError(nest('300'));
});

test.each(['object', 'any'])('a known destination outranks the broad %s fallback for an empty array', (fallback) => {
  const other = arm(fallback, '"other"');
  for (const pair of [other + bytes, bytes + other]) {
    expect(evaluated(pair + 'send([]);')).toBe('bytes');
    expect(evaluated(pair + 'send({});')).toBe('other');
  }
});

test.each([
  ['[].<uint8>|null', '[1]'],
  ['undefined|[].<uint8>', '[1]'],
  ['{n:uint8}|null', '{n:1}'],
])('a fresh input can take the only present member of %s', (target, source) => {
  expect(evaluated(text + arm(target, '"ok"') + `send(${source});`)).toBe('ok');
});

test('an enclosing call has not yet run, but an earlier invocation may have changed the constructor', () => {
  const source = `
    function send(x:Map.<string,uint8>):string{return String(x.size);}
    function send(x:string):string{globalThis.Map=class{};return "changed";}
  `;
  expect(evaluated(source + 'send(new Map([["key",1]]));')).toBe('1');
  expectThrownKind(source + 'send("replace");send(new Map([["key",1]]));', 'TypeError');
});

test('a duplicate key discards the overwritten value before typed admission', () => {
  const read = arm('Map.<string,uint8>', 'String(x.get("key"))');
  expect(evaluated(text + read + 'send(new Map([["key",300],["key",1]]));')).toBe('1');
});

test('one immutable result survives parentheses and ordinary arguments', () => {
  expectStaticTypeError('class Dog{}const make=x=>new Dog();const s:string=(make(1,2));');
  expectStaticTypeError('class Dog{}const make=function(x){return new Dog();};const s:string=(0,make(1));');
  expectThrownKind('class Dog{constructor(){return {};}}const make=()=>new Dog();const s:Dog=make();', 'TypeError');
});

test.each([
  ['Map.<string,uint8>', 'new Map([["k",2]])'],
  ['Set.<uint8>', 'new Set([2])'],
  ['WeakMap.<object,uint8>', 'new WeakMap([[{},2]])'],
  ['WeakSet.<object>', 'new WeakSet([{}])'],
])('a guarded %s position survives an unrelated effect or a later assertion', (type, source) => {
  const specific = arm(type, '"ok"');
  for (const group of [specific + text, text + specific]) {
    expect(evaluated(group + `if(send(${source})!=="ok")throw Error();"done";`)).toBe('done');
    expect(evaluated(group + `function invoke(){return send(${source});}invoke();`)).toBe('ok');
    expect(evaluated(group + `Object.create(null);send(x:(0,${source}));`)).toBe('ok');
  }
});

test('a method can use the intrinsic captured during argument evaluation', () => {
  expect(evaluated(`
    class Sender {
      send(x:Map.<string,uint8>):string{return String(x.size);}
      send(x:string):string{return x;}
    }
    new Sender().send(new Map([["key",3]]));
  `)).toBe('1');
});

test('a replacement returning a pre-existing Map cannot donate a construction to this call', () => {
  expectThrownKind(text + arm('Map.<string,uint8>', '"wrong"') + `
    const saved=new Map([["key",1]]);
    globalThis.Map=class{constructor(){return saved;}};
    send(new Map());
  `, 'TypeError');
});

test('a guard does not select between two distinct collection contracts', () => {
  const bytesOnly = arm('Map.<string,uint8>', '"bytes"');
  const wordsOnly = arm('Map.<string,uint16>', '"words"');
  for (const group of [bytesOnly + wordsOnly, wordsOnly + bytesOnly]) {
    expectThrownKind(group + 'Object.create(null);send(new Map([["key",1]]));', 'TypeError');
  }
});

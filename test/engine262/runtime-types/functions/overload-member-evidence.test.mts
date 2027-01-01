import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, expectThrownKind } from '../harness.mts';

test.each([
  ["'r'", "'w'", "'r'", ''],
  ["'r'", "'w'", 'v', "const v:'r'='r';"],
  ["'r'", "'w'", 'v', "const v:any='r';"],
  ['true', 'false', 'true', ''],
  ['1', '2', '1', ''],
  ['E.a', 'E.b', 'E.a', 'enum E : uint8 {a,b}'],
  ['Date', 'string', 'new Date(0)', ''],
  ['TypeError', 'string', 'new TypeError()', ''],
  ['Error', 'string', 'new RangeError()', ''],
  ['ArrayBuffer', 'string', 'new ArrayBuffer(4)', ''],
  ['DataView', 'string', 'new DataView(new ArrayBuffer(4))', ''],
  ['WeakRef.<object>', 'string', 'new WeakRef({})', ''],
  ['WeakRef', 'string', 'v', 'const v:any=new WeakRef({});'],
  ['Generator.<number,void,void>', 'string', 'g()', 'function* g():Generator.<number,void,void>{yield 1;}'],
  ['[number,string]', 'string', 'v', "const v:[number,string]=[1,'x'];"],
  ['[number,string]', 'string', 'v', "const t:[number,string]=[1,'x']; const v:any=t;"],
])('an argument with evidence for %s selects that parameter before or after erasure', (a, b, argument, prefix) => {
  const source = prefix + ` function label(x:${b}):string{return 'other';} function label(x:${a}):string{return 'selected';}`;
  expect(evaluated(source + `label(${argument});`)).toBe('selected');
  expect(evaluated(source + `const erased:any=${argument};label(erased);`)).toBe('selected');
});

test('an unrelated object does not meet a library overload', () => {
  expectThrownKind("function f(x:Date){} function f(x:string){} const x:any={}; f(x);", 'TypeError');
});

test('singleton selection still refuses an unrelated literal', () => {
  expectStaticTypeError("function f(x:'r'){} function f(x:'w'){} f('x');");
});

test('overlapping abstract and concrete views agree on the literal context', () => {
  expect(evaluated(`
    abstract class Shape{abstract scale(by:[].<uint8>):number;}
    class Dot extends Shape{scale(by:[].<uint8>):number{return by.length;}}
    String(new Dot().scale([1,2]));
  `)).toBe('2');
});

test('trying a library overload does not query the prototype of a Proxy', () => {
  expect(evaluated(`
    function f(x: Date) { return 'date'; }
    function f(x: string) { return 'text'; }
    let hits = 0;
    const p: any = new Proxy({}, { getPrototypeOf() { hits++; return Date.prototype; } });
    try { f(p); } catch {}
    String(hits);
  `)).toBe('0');
});

test.each([
  ['string', '"r"', '"w"'],
  ['number', '3', '4'],
  ['boolean', 'true', 'false'],
])('the exact singleton beats its %s base in either order', (base, tag, other) => {
  const specific = `function f(x:${tag}):string{return "tag";}`;
  const general = `function f(x:${base}):string{return "base";}`;
  for (const group of [specific + general, general + specific]) {
    expect(evaluated(group + `f(${tag}) + f(${other});`)).toBe('tagbase');
    expect(evaluated(group + `const erased:any=${tag}; f(erased);`)).toBe('tag');
    expect(evaluated(group + `const known:${tag}=${tag}; f(known);`)).toBe('tag');
  }
});

test('different singleton preferences at two positions do not break the tie', () => {
  expectStaticTypeError(`
    function f(x:"a",y:string):string{return "left";}
    function f(x:string,y:"b"):string{return "right";}
    f("a","b");
  `);
});

test('a tuple and an open object are distinct, while identical storage declarations collide', () => {
  const row = 'function f(x:[uint8,string]):string{return "row";}';
  const other = 'function f(x:object):string{return "object";}';
  for (const pair of [row + other, other + row]) {
    expect(evaluated(pair + 'f([1,"a"]);')).toBe('row');
  }
  expectStaticTypeError(row + row);
  expectStaticTypeError('function f(x:[].<uint8>){} function f(x:[].<uint8>){}');
});

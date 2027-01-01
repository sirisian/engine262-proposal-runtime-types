import { expect, test } from 'vitest';
import { evaluated, expectEarlyError, expectStaticTypeError, expectThrown } from '../harness.mts';

test.each([
  ["function text(e: Error|string|undefined): string { if(typeof e === 'string') return e; return e?.message ?? 'none'; } text('ok') + text(new Error('!')) + text(undefined);", 'ok!none'],
  ["function f(x: Date|uint32): Date { if(typeof x === 'number') return new Date(0); return x; } String(f(new Date(1)).getTime());", '1'],
  ["interface A {x:string} function f(x:A|(()=>void)):string {if(typeof x==='function')return 'fn';return x.x;} f({x:'ok'}) + f(()=>{});", 'okfn'],
  ["function f(x: {s:string}|string|null):string { if (typeof x==='string') return x; return x?.s ?? 'empty'; } f(null);", 'empty'],
  ["function f(e:Map.<string,string>|string):string { if('string' === typeof e) return e;return 'map'; } f('ok');", 'ok'],
  ["function f(v:float32x4|null):string { if(v)return 'vector'; const n:null=v; return String(n); } f(null);", 'null'],
  ["function f(s:'a'|'b'):uint8 { switch(s) {case 'a':return 1;case 'b':return 2;} } String(f('b'));", '2'],
  ['function f(s:boolean):number {switch(s){case true:return 2;case false:return 1;}}String(f(false));', '1'],
  ["type E={t:'k',z:string}|{t:'v',y:string};function f(e:E):string{switch(e.t){case 'k':return 'k';case 'v':return 'v';}}f({t:'k',z:'ok'});", 'k'],
  ["function f(s:'a'|'b'):number { switch(s){case 'a':return 1;case 'b':return 2;default:return 0;} } String(f('a'));", '1'],
  ["function f(x:number|uint16):uint16 { if(x is uint16)return x;return 3;} String(f(uint16(4)));", '4'],
])('retains precisely the feasible alternatives in %s', (source, result) => {
  expect(evaluated(source)).toBe(result);
});

test.each([
  "function f(s:'a'|'b'):string {switch(s){case 'a':return 'a';}}",
  "function f(s:string):string {switch(s){case 'a':return 'a';case 'b':return 'b';}}",
  'function f(s:boolean):string {switch(s){case true:break;case false:return "no";}}',
])('a possible fallthrough still needs a return in %s', (source) => expectEarlyError(source, 'SyntaxError'));

test.each([
  "function f(x:Error|string):string { if(typeof x !== 'string') return x; return x; }",
  "function f(x:number|uint16):uint16 {if(typeof x==='number')return x;return 3;}",
  'function f(x:any):uint8 {return x instanceof Map;}',
])('an unproved result is rejected in %s', expectStaticTypeError);

test('an impossible typeof tag is independent of the operand domain in checked code', () => {
  expectStaticTypeError("function f(x: any) { if (typeof x === 'strng') return 3; }");
  expect(evaluated("function f(x: any) { if (typeof x === 'string') return x; } f('yes');")).toBe('yes');
  expect(evaluated("function f(x) { if (typeof x === 'strng') return 3; return 'ok'; } f('hi');")).toBe('ok');
});

test('a guard following a typed binding sees its name and only runs on a match', () => {
  expect(evaluated(`
    let calls = 0;
    function f(x: any): string {
      return match (x) {
        when let s: string if (++calls && s !== ''): s;
        default: 'no';
      };
    }
    [f('hi'), f(''), f(1), calls].join();
  `)).toBe('hi,no,no,2');
});

test.each(['float32x4', 'Composite.<{ a: uint8 }>'])('the false branch of %s or null holds only null', (type) => {
  expect(evaluated(`
    function f(v: ${type} | null): null {
      if (v) return null;
      const absent: null = v;
      return absent;
    }
    String(f(null));
  `)).toBe('null');
});

test('mixed range endpoints explain the incompatible pair', () => {
  expectThrown('let n: bigint = 2n; 0..<n;', 'range endpoints must be ordered with one another');
});

const tags = [
  ['string', 'string'], ['number', 'uint32'], ['boolean', 'boolean'],
  ['symbol', 'symbol'], ['bigint', 'bigint'], ['undefined', 'undefined'],
] as const;
const receivers = ['Date', 'Error', 'Map.<string, string>', 'RecordType', '{ name: string }', 'Holder'];
const forms = ['positive', 'negative', 'reversed', 'switch'] as const;

for (const objectType of receivers) {
  for (const [tag, primitive] of tags) {
    test.each(forms)(`%s typeof ${tag} separates ${primitive} from ${objectType}`, (form) => {
      const declarations = 'interface RecordType { name: string } class Holder {} ';
      const extra = tag === 'undefined' ? 'null' : 'undefined';
      const branch = (index: number, wrong = false) => {
        const domain = index % 2 ? [objectType, primitive] : [primitive, objectType];
        if (index >= 2) domain.push(extra);
        const hit = `const a: ${wrong ? objectType : primitive} = x;`;
        const miss = `const b: ${objectType}${index >= 2 ? ` | ${extra}` : ''} = x;`;
        const body = {
          positive: `if (typeof x === '${tag}') { ${hit} } else { ${miss} }`,
          negative: `if (typeof x !== '${tag}') { ${miss} } else { ${hit} }`,
          reversed: `if ('${tag}' === typeof x) { ${hit} } else { ${miss} }`,
          switch: `switch (typeof x) { case '${tag}': { ${hit} break; } default: { ${miss} } }`,
        };
        return `function check${index}(x: ${domain.join(' | ')}): void { ${body[form]} }`;
      };
      const sources = [0, 1, 2, 3].map((index) => branch(index));
      expect(evaluated(declarations + sources.join(' ') + " 'ok';")).toBe('ok');
      expectStaticTypeError(declarations + branch(2, true));
    });
  }
}

import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

test('forming a case with its own inbound conversion reuses the application', () => {
  for (const target of ['D', 'D.<string>', 'D.<T:string>']) {
    const program = `let log = "";
      class S {}
      class D<T:type = boolean> { static { log += "primary"; } }
      class D<string> {
        static { log += "d"; }
        operator ${target}(source:S) { log += "i"; return new D(); }
      }`;
    expect(evaluated(program + 'log;')).toBe('');
    expect(evaluated(program + 'let x:D.<string>; D.<string>; const y:D.<string>=new S(); log+"/"+(y instanceof D.<string>);')).toBe('di/true');
    const group = 'function p(v:D.<string>){log+="p";} function p(v:boolean){log+="b";} const f:any=p;';
    expect(evaluated(program + group + 'p(new S()); f(new S()); log;')).toBe('dipip');
  }
});

test('bare construction and explicit self agree for captures, value arguments and wildcards', () => {
  const forms = [
    ['T:type', 'Box.<const E>', 'Box.<A>', 'Box.<E>'],
    ['T:type', '[].<const E>', '[].<A>', '[].<E>'],
    ['T:type', 'const E:type extends Base', 'A', 'E'],
    ['N:uint32', '3', '3', '3'],
    ['N:uint32', 'const N', '3', 'N'],
    ['T:type', '_', 'A', ''],
  ];
  for (const [params, pattern, actual, explicit] of forms) {
    const names = explicit ? ['D', `D.<${explicit}>`] : ['D'];
    for (const result of names) {
      const program = `let log=""; class Base {} class A extends Base {} class S {} class Box<T:type> {}
        class D<${params}> {} class D<${pattern}> {
          operator ${result}(v:S) { log += "i"; return new D(); }
        }
        function p(v:D.<${actual}>) { log += "p"; } function p(x) { log += "a"; }
        const f:any=p; p(new S()); f(new S()); log;`;
      expect(evaluated(program)).toBe('ipip');
    }
  }
});

test('case fields, methods, and constructors use the same self and retain the case members', () => {
  const head = `class S {} class D<T:type> {} class D<string> {
    value:D|null=null;
    static pick(x:D):D { return x; }
    operator D(x:S) { const copy=new D(); copy.value=copy; return copy; }
  }`;
  expect(evaluated(head+'const raw:any=new S(); const x:D.<string>=raw; const c:any=D.<string>; String(c.pick(x).value===x);')).toBe('true');
  for (const body of [
    'm():D { return new D.<boolean>(); }',
    'm():D.<boolean> { return new D(); }',
    'operator D(x:S) { return new D.<boolean>(); }',
    'x:string=""; m():string { this.x=true; return this.x; }',
  ]) {
    expect(observeScript(`class S {} class D<T:type> {} class D<string> { ${body} }`))
      .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
  }
});

test('separate activations, a saved method and inner shadows retain their own bindings', () => {
  const code = `let log="";
    function make() {
      class S {} class D<T:type> {} class D<string> {
        operator D(v:S) { log+="i"; return new D(); }
        static fresh():D { return new D(); }
        static shadow<D:type>(x:D):D { return x; }
        static local() { class D {} const x:D=new D(); return x instanceof D; }
      }
      function p(v:D.<string>) { log+="p"; } function p(v) { log+="a"; }
      return [S,D.<string>,p];
    }
    const a:any=make(); const b:any=make(); const sa:any=a[0]; const sb:any=b[0];
    const first:any=a[1]; const second:any=b[1]; const f:any=a[2]; const saved:any=first.fresh;
    f(new sa()); f(new sb());
    log+"/"+(saved() instanceof first)+"/"+(saved() instanceof second)+"/"+first.shadow.<boolean>(true)+"/"+first.local();`;
  expect(evaluated(code)).toBe('ipa/true/false/true/true');
});

test('an exact match and competing case destinations leave losing operator bodies untouched', () => {
  const types = `let log=""; class S {} class D<T:type> {}
    class D<string> { static { log+="s"; } operator D(v:S) { log+="i"; return new D(); } }
    class D<boolean> { static { log+="b"; } operator D(v:S) { log+="j"; return new D(); } }`;
  expect(evaluated(types + `function p(v:D.<string>){log+="p";} function p(v:S){log+="x";}
    const f:any=p; f(new S()); f(new S()); log;`)).toBe('sxx');
  expect(evaluated(types + `function p(v:D.<string>):string{return "s";} function p(v:D.<boolean>):boolean{return true;}
    const f:any=p; try { f(new S()); } catch(e) { log += e.message.includes("ambiguous")?"a":"n"; }
    const a:string=p(new S()); const b:boolean=p(new S()); log+a+String(b);`)).toBe('sbaijstrue');
});

test('failed initialization permits a retry without caching the incomplete application', () => {
  const program = `let n=0; let log=""; class S {} class D<T:type> {}
    class D<string> {
      operator D.<string>(x:S) { log+="i"; return new D(); }
      static { log+="d"; if (++n===1) throw new RangeError("first"); }
    }
    for(let i=0;i<3;i++) try { D.<string>; } catch(e) { log+=e.name; }
    const x:any=new S(); const y:D.<string>=x; log+"/"+(y instanceof D.<string>);`;
  expect(evaluated(program)).toBe('dRangeErrordi/true');
});

test('an imported class family keeps its primary and rejects an incompatible case return before module entry', async () => {
  for (const wrong of [false,true]) for (const reverse of [false,true]) {
    const primary='export class D<T:type> {}';
    const kase=`class D<string> {
      static { calls+="d"; }
      operator D.<T:string>(v:S) { calls+="i"; return ${wrong?'new D.<boolean>()':'new D()'}; }
    }`;
    const types='export class S {} export let calls="";'+(reverse?kase+primary:primary+kase);
    const api='import {D} from "types"; function p(v:D.<string>):string{return "p";} function p(v:boolean):string{return "b";} export {p};';
    const main='import {S,calls} from "types"; import {p} from "api"; const f:any=p; if(p(new S())!=="p"||f(new S())!=="p"||calls!=="dii")throw "wrong";';
    const result=await observeModuleGraph({types,api,main});
    expect(result).toMatchObject(wrong ? {status:'rejected',bodyEntries:[],diagnostic:{rule:'rt-assignability'}}
      : {status:'fulfilled',bodyEntries:['types','api','main']});
  }
});

test('a case constructor alias retains the selected arguments until explicitly reapplied', () => {
  const primary = 'class D<T:type=boolean>{}';
  for (const reverse of [false, true]) {
    const family = (members: string) => {
      const body = 'class D<string>{' + members + '}';
      return reverse ? body + primary : primary + body;
    };
    for (const expr of ['new (D)()', 'new Alias()']) {
      expect(observeScript(family(`m():D.<boolean>{const Alias=D;return ${expr};}`)))
        .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability', arguments: ['"D.<string>"', '"D.<boolean>"'] } });
    }
    expect(evaluated(family('static make():D{const A=D;return new A();} static other():D.<boolean>{const A=D;return new A.<boolean>();}')
      + 'const K=D.<string>; D=class{}; String(Reflect.typeOf(K.make()))+"/"+String(Reflect.typeOf(K.other()));'))
      .toBe('D.<string>/D.<boolean>');
  }
});

test('self evidence reaches nested calls and constructor arguments and respects nearer bindings', () => {
  const family = 'class D<T:type=boolean>{}class D<string>';
  expect(observeScript(family + '{m():D.<boolean>{const Alias=D;function g():D.<boolean>{return new Alias();}return g();}}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability' } });
  expect(observeScript('class D<T:type=boolean>{constructor(v:T){}}class D<string>{constructor(v:string){} static m(){const X=D;return new X(true);}}'))
    .toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-assignability', arguments: ['"true"', '"string"'] } });
  expect(evaluated(family + '{static m(D:any){return new D();}}const other=class Other{};String(D.<string>.m(other) instanceof other);')).toBe('true');
});

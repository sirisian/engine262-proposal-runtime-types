import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-erased-overload-arguments. Observe the phase separately from the
// value chosen at dispatch and the value type available to a caller.
const stringArm = 'function pick(k:string):string{return "s";}';
const booleanArm = 'function pick(k:boolean):boolean{return k;}';
const fallback = 'function pick(k:any):boolean{return false;}';
const arms = stringArm + booleanArm;
const alias = 'const f=pick;';
const input = 'const k:any="v";';
const tag = 'function tag<T:type>(x:T):string{return String(T);}';
const value = 'const v=f(k);String(v)+"/"+tag(v);';
const both = 'boolean | string';
const early = (code = 'RT_CALL_ARGUMENT') => ({
  bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { phase: 'static', code },
});
const runtime = (message: string) => ({
  bodyEntered: true, errorClass: 'TypeError', completion: { Value: { HostDefinedMessageString: expect.stringContaining(message) } },
});
const tied = stringArm + 'function pick(k:string):boolean{return false;}';
const recordArm = 'function pick(k:{readonly x:2}):string{return "struct";}';
const frozenArm = 'function pick(k:Composite.<{x:number}>):boolean{return false;}';

for (const reverse of [false, true]) {
  const group = reverse ? booleanArm + stringArm : arms;
  const source = tag + group + alias + input;
  for (const call of ['pick(k)', 'pick(k:k)', 'f(k)', 'f(k:k)', 'f(...{k})']) {
    test(`dispatches ${call} with a known group and erased input (reverse ${reverse})`, () => {
      expect(evaluated(source + 'String(' + call + ');')).toBe('s');
      expect(evaluated(source.replace('="v"', '=true') + 'String(' + call + ');')).toBe('true');
      expect(observeScript(source.replace('="v"', '=1') + call + ';')).toMatchObject(runtime('no overload'));
    });
  }
  test(`a checked alias preserves all established returns (reverse ${reverse})`, () => {
    expect(evaluated(source + value)).toBe('s/' + both);
    expect(evaluated(source + value.replace('f(k)', 'f(k:k)'))).toBe('s/' + both);
    expect(evaluated(source + 'const q:any=pick;String(q(k));')).toBe('s');
    expect(evaluated(source + 'const v=f(k);if(v is string){String(v.length);}else{"miss";}')).toBe('1');
    expect(observeScript(source + 'const v=f(k);const t:string=v;')).toMatchObject(early('RT_ASSIGNABILITY'));
  });
  test(`a catch-all can win even when the apparent match has a better rank (reverse ${reverse})`, () => {
    const defs = tag + (reverse ? fallback + stringArm : stringArm + fallback) + alias;
    expect(evaluated(defs + 'const k:any=1;' + value)).toBe('false/' + both);
    expect(evaluated(defs + input + value)).toBe('s/' + both);
    expect(evaluated(defs + input + 'const v:boolean=f(k);String(v);')).toBe('false');
    expect(evaluated(defs + input + 'const v:string=f(k);String(v);')).toBe('s');
  });
  test(`inferred results contribute without filtering (reverse ${reverse})`, () => {
    const inferred = source.replace('):string{return "s"', '){return "s"').replace('):boolean', ')');
    expect(evaluated(inferred + value)).toBe('s/' + both);
    expect(observeScript(inferred + 'const v:boolean=f(k);')).toMatchObject(early('RT_ASSIGNABILITY'));
  });
  test(`the call context filters declarations before dispatch (reverse ${reverse})`, () => {
    expect(evaluated(source + 'const v:string=f(k);v;')).toBe('s');
    expect(observeScript(source + 'const v:boolean=f(k);')).toMatchObject(runtime('no overload'));
    expect(observeScript(source + 'const v:number=f(k);')).toMatchObject(early());
  });
  test(`numeric and nominal inputs dispatch on the value (reverse ${reverse})`, () => {
    for (const [left, right, a, b] of [['uint8', 'uint16', 'uint8(1)', 'uint16(1)'], ['A', 'B', 'new A()', 'new B()']]) {
      const defs = 'class A{}class B{}' + group.replace('k:string', 'k:' + left).replace('k:boolean', 'k:' + right)
        .replace('return k;', 'return false;') + alias;
      expect(evaluated(defs + `function run(k:any){return String(f(k))+"/"+String(f(k:k));}run(${a})+"/"+run(${b});`))
        .toBe('s/s/false/false');
    }
  });
  test(`the structural and frozen views compete only at dispatch (reverse ${reverse})`, () => {
    const defs = tag + (reverse ? frozenArm + recordArm : recordArm + frozenArm) + alias;
    const key = 'const k:any=Composite({x:2});';
    expect(evaluated(defs + key + value)).toBe('false/' + both);
    expect(evaluated(defs + key + 'const q:any=f;String(q(k));')).toBe('false');
    expect(evaluated(defs + key + 'const x:boolean=f(k);String(x);')).toBe('false');
    expect(evaluated(defs + 'const k=Composite.<{x:number}>({x:2});String(f(k));')).toBe('false');
    expect(observeScript(defs + 'const k=Composite({x:2});f(k);')).toMatchObject(early());
    expect(observeScript(defs + key + 'f(k,1);')).toMatchObject(early());
    expect(observeScript(defs + 'const k:any=Composite({y:1});f(k);')).toMatchObject(runtime('no overload'));
  });
}
for (const mode of ['automatic', 'forced'] as const) {
  test(`a real tie needs the matching value in ${mode} checking`, () => {
    expect(observeScript(tied + input + 'pick(k);', mode)).toMatchObject(runtime('ambiguous'));
    expect(observeScript(tied + input + 'pick(k:k);', mode)).toMatchObject(runtime('ambiguous'));
    expect(observeScript(tied + 'const k:any=true;pick(k);', mode)).toMatchObject(runtime('no overload'));
    expect(observeScript(tied + 'pick("v");', mode)).toMatchObject(early('RT_AMBIGUOUS_CALL'));
    expect(observeScript(stringArm + stringArm + input + 'pick(k);', mode)).toMatchObject(early('RT_OVERLOAD_DECLARATION'));
    expect(evaluated(tied + input + 'const v:boolean=pick(k);String(v);')).toBe('false');
  });
}
for (const header of ['function run(k:any)', 'function run(k)', 'const run=(k)=>']) {
  test(`${header} keeps the same obligations between calls`, () => {
    const defs = tag + arms + alias + header;
    expect(evaluated(defs + '{const v=f(k);return String(v)+"/"+tag(v);};run("v")+"/"+run(true);'))
      .toBe('s/' + both + '/true/' + both);
    expect(observeScript(defs + '{return f(k,1);}')).toMatchObject(early());
  });
}
for (const call of ['pick(k,1)', 'pick(k,k:k)', 'pick(x:k)', 'pick(k:k,k:1)', 'pick(...{k},k:1)']) {
  test(`placement rules independently exclude ${call}`, () => {
    expect(observeScript(arms + input + call + ';')).toMatchObject(early());
  });
}

test('a replaced fixed name is evaluated but contributes neither erasure nor a rank', () => {
  const defs = tag + arms + alias + input + 'let log="";';
  expect(evaluated(defs + 'const v=f(k:(log+="a",k),k:(log+="b",true));log+"/"+String(v)+"/"+tag(v);')).toBe('ab/true/boolean');
  expect(evaluated(defs + value.replace('f(k)', 'f(k:true,k:k)'))).toBe('s/' + both);
  expect(observeScript(tied + input + 'pick(k:k,k:"s");')).toMatchObject(early('RT_AMBIGUOUS_CALL'));
});

test('a rest keeps every supplied occurrence and a default runs only for the chosen arm', () => {
  const rest = 'function pick(...k:[].<string>):string{return k.join("");}function pick(k:boolean):string{return "b";}';
  expect(evaluated(rest + input + 'pick(k:k,k:"x");')).toBe('vx');
  expect(observeScript(rest + 'const k:any=true;pick(k:k,k:"x");')).toMatchObject(runtime('no overload'));
  expect(observeScript(rest + input + 'pick(k,true,"x");')).toMatchObject(early());
  const defaults = 'let log="";function pick(k:string,v:string=(log+="a","ok")):string{return v;}'
    + 'function pick(k:boolean,v:string=(log+="b","bad")):string{return v;}';
  expect(evaluated(defaults + input + 'pick(k)+"/"+log;')).toBe('ok/a');
});

test('independent constraints survive an erased input on either side', () => {
  const defs = 'function pick<T:type extends uint8>(x:T,y:T){return "u";}function pick(x:boolean,y:boolean){return "b";}';
  for (const args of ['k,256', '256,k', 'x:k,y:256', 'y:k,x:256']) {
    expect(observeScript(defs + input + `pick(${args});`)).toMatchObject(early());
  }
  const nested = 'function pick<T:type>(x:Composite.<{a:T}>,y:T):string{return "u";}function pick(x:boolean,y:boolean):boolean{return false;}';
  expect(observeScript(nested + input + 'pick("bad",k);')).toMatchObject(early());
});

test('a closed by-value argument can establish a generic result independently', () => {
  const defs = 'function pick<T:type>(v:T,k:string):T{return v;}function pick(v:any,k:any):boolean{return false;}';
  expect(evaluated(tag + defs + alias + input + value.replace('f(k)', 'f("v",k)'))).toBe('v/' + both);
});

test('an open or erased result prevents a promise based on the other arm', () => {
  for (const unknown of ['function pick(k:any):any{return false;}', 'function pick<T:type>(k:T):T{return k;}']) {
    expect(evaluated(tag + stringArm + unknown + alias + 'const k:any=true;' + value))
      .toBe((unknown.includes('<T') ? 'true' : 'false') + '/boolean');
  }
});

test('a predicate requires a selected declaration even if all returns are Boolean', () => {
  expect(observeScript('function pick(k:string,v:number|string):v is string{return v is string;}'
    + 'function pick(k:any,v:number|string):boolean{return true;}' + alias
    + 'function run(k:any,v:number|string){if(f(k,v)){const s:string=v;}return "ok";}'))
    .toMatchObject(early('RT_ASSIGNABILITY'));
});

test('a wrapper cannot promise a particular result to a callback consumer', () => {
  expect(observeScript(arms + alias + 'function wrap(k:any){return f(k);}const cb:(k:any)=>string=wrap;'))
    .toMatchObject(early('RT_ASSIGNABILITY'));
});

test('the value of an erased key supplies no construction context for another argument', () => {
  const narrow = 'function pick(x:Composite.<{x:uint8}>,k:string):string{return String(x.x);}';
  const wide = 'function pick(x:Composite.<{x:uint16}>,k:boolean):boolean{return false;}';
  const call = 'pick(Composite({x:300}),k)';
  expect(observeScript(narrow + wide + input + call + ';')).toMatchObject(early());
  expect(evaluated(narrow + wide + input + 'const x:string=' + call + ';x;')).toBe('44');
  expect(evaluated(narrow + wide.replace('k:boolean', 'k:boolean,z:number') + input + call + ';')).toBe('44');
});

test('a singleton requirement competes on each evaluated Composite', () => {
  const defs = 'function pick(k:Composite.<{x:2}>):string{return "two";}function pick(k:Composite):boolean{return false;}';
  const run = 'function run(k:any){const v=f(k);return String(v)+"/"+tag(v);}';
  expect(evaluated(tag + defs + alias + run + 'run(Composite({x:2}))+"/"+run(Composite({x:3}));'))
    .toBe('two/' + both + '/false/' + both);
});

test('a unique independent numeric destination preserves the original digits', () => {
  const wide = 'function pick(x:uint64,k:string):string{return String(x);}function pick(x:boolean,k:boolean):string{return "b";}';
  const digits = '9007199254740993';
  expect(evaluated(wide + input + `pick(${digits},k)+"/"+pick(k:k,x:${digits});`)).toBe(digits + '/' + digits);
  expect(evaluated(wide + input + `const q:any=pick;q(${digits},k);`)).toBe('9007199254740992');
  expect(observeScript(wide.replace('uint64', 'uint8') + input + 'pick(300,k);')).toMatchObject(early());
});

for (const arm of ['pick(x:uint8,k:string)', 'pick(x:uint8|undefined,k:string)', 'pick<T:type extends uint8>(x:T,k:string)']) {
  test(`a stored Number keeps its domain beside an erased argument at ${arm}`, () => {
    const defs = tag + `function ${arm}:string{return "u";}function pick(x:any,k:any):boolean{return false;}` + alias + input;
    for (const args of ['n,k', 'k:k,x:n', 'x:n,k:k', 'x:k,x:n,k:k']) {
      expect(evaluated(defs + 'let n:number=2;' + value.replace('f(k)', 'f(' + args + ')'))).toBe('false/boolean');
    }
    expect(evaluated(defs + 'let n:any=2;String(f(n,k));')).toBe('u');
    expect(evaluated(defs + 'let n:number=2;const q:any=f;String(q(n,k));')).toBe('u');
    expect(evaluated(defs + 'let n:number=2;String(f(n,"v"));')).toBe('false');
  });
}

test('a named spread preserves the exact numeric destination, including the positional prefix', () => {
  const defs = 'function pick(x:uint64,k:string):string{return String(x);}function pick(x:boolean,k:boolean):string{return "b";}';
  const digits = '9007199254740993';
  for (const args of [`${digits},...{k}`, `...{k,x:${digits}}`, `...{x:${digits}},k:k`, `...{x:1,x:${digits},k}`]) {
    expect(evaluated(defs + alias + input + `pick(${args})+"/"+f(${args});`)).toBe(digits + '/' + digits);
  }
});

test('one object supplies its last value for a repeated key even to a named rest', () => {
  const defs = 'function pick(...k:[].<string>):string{return k.join("");}function pick(k:boolean):string{return "b";}';
  expect(evaluated(defs + input + 'let log="";pick(...{k:(log+="a",1),k:(log+="b","x")},k:k)+"/"+log;')).toBe('xv/ab');
  expect(evaluated(defs + 'pick(...{k:1,k:"x"});')).toBe('x');
  expect(observeScript(defs + 'pick(...{k:1},...{k:"x"});')).toMatchObject(early());
  // Only the fixed Boolean arm survives. Its last occurrence is erased.
  const separate = 'pick(...{k:1},...{k:"x"},k:k);';
  expect(observeScript(defs + input + separate)).toMatchObject(runtime('no overload'));
  expect(evaluated(defs + 'const k:any=true;' + separate)).toBe('b');
});

test('an unresolved constrained binding can still have a closed declared return', () => {
  const defs = tag + 'function pick<T:type extends uint8>(k:T):string{return "u";}' + fallback + alias;
  expect(evaluated(defs + 'const k:any=uint8(2);' + value)).toBe('u/' + both);
  expect(evaluated(defs + 'const k:any=false;' + value)).toBe('false/' + both);
});

for (const name of ['pick', 'f']) {
  const defs = tag + 'function pick(x:uint8,k:string):string{return "u";}function pick(x:any,k:any):boolean{return false;}'
    + alias + input + 'let n:number=2;';
  test(`a stored Number follows actual spread contributions through ${name}`, () => {
    for (const args of ['...{k},x:n', 'x:n,...{k}', '...{x:n},k:k', '...{x:n,k}', '...{x:2},x:n,k:k',
      '...{x:2,x:n},k:k', '...{k:k,k:k},x:n', '...t,k']) {
      expect(evaluated(defs + 'const t=Composite.<[number]>([n]);' + value.replace('f(k)', name + '(' + args + ')'))).toBe('false/boolean');
    }
    for (const args of ['...{x:n},x:2,k:k', '...{x:n,x:2},k:k']) {
      expect(evaluated(defs + 'String(' + name + '(' + args + '));')).toBe('u');
    }
  });
  test(`a replaceable iterator contributes its own values once through ${name}`, () => {
    const iter = defs + 'let hits=0;const a:any=[n];a[Symbol.iterator]=function*(){++hits;';
    expect(evaluated(iter + 'yield 2;};String(' + name + '(...a,k))+"/"+hits;')).toBe('u/1');
    expect(evaluated(iter + '};String(' + name + '(...a,n,k))+"/"+hits;')).toBe('false/1');
    expect(evaluated(iter + '};String(' + name + '(n,...a,k))+"/"+hits;')).toBe('false/1');
  });
}

test('admission and result evidence stay separate for union, class and Composite siblings', () => {
  for (const [base, specific, actual] of [['number|string', 'string', '"s"'], ['A', 'B', 'new B()'],
    ['Composite', 'Composite.<{x:number}>', 'Composite({x:2})']]) {
    const defs = tag + 'class A{}class B extends A{}' + input + `function pick(x:${specific},k:string):string{return "s";}`;
    const run = `function run(x:${base},k:any){const v=f(x,k);return String(v)+"/"+tag(v);}run(${actual},k);`;
    expect(evaluated(defs + 'function pick(x:any,k:any):boolean{return false;}' + alias + run)).toBe('s/' + both);
    expect(observeScript(defs + 'function pick(x:null,k:boolean):boolean{return false;}' + alias + run)).toMatchObject(early());
  }
});

const borrowed = 'function pick(ref x:uint8,k:string):string{x++;return "u";}'
  + 'function pick(ref x:uint16,k:string):string{x++;return "w";}';
test('an erased value cannot supply a borrow or change the invariant location type', () => {
  const defs = borrowed + input;
  for (const tail of ['pick(k,k);', 'let a:uint32=2;pick(ref a,k);', 'let a:uint8|uint16=uint8(2);pick(ref a,k:k);']) {
    expect(observeScript(defs + tail)).toMatchObject(early());
  }
  expect(evaluated(defs + 'let a:uint8=2;pick(ref a,k:k)+"/"+String(a);')).toBe('u/3');
  expect(evaluated(defs + 'let a:any=uint16(2);pick(ref a,"v")+"/"+String(a);')).toBe('w/3');
  expect(evaluated(tag + arms + alias + 'let a:any="v";' + value.replace('f(k)', 'f(ref a)'))).toBe('s/' + both);
});

test('later growth invalidates a borrowed or copied element before either body can run', () => {
  for (const defs of [borrowed, borrowed.replaceAll('ref x:', 'x:')]) {
    const source = 'let hits=0;' + defs.replaceAll('x++;', '++hits;') + input + 'let a:[].<uint8>=[2];let out="";';
    expect(evaluated(source + 'try{out=pick(ref a[0],(a.reserve(64),k));}catch(e){out=e.name;}out+"/"+hits;')).toBe('TypeError/0');
  }
});

test('a declared class conversion runs once for the actual winner', () => {
  const defs = 'let log="";class Source{}class Target{constructor(x:Source){log+="c";}}'
    + 'function pick(k:Target):string{log+="t";return "x";}function pick(k:string):string{log+="s";return k;}';
  expect(evaluated(defs + 'const k:any=new Source();pick((log+="a",k))+"/"+log;')).toBe('x/act');
});

const graph = (defs: string, program: string) => observeModuleGraph({
  api: defs + 'export {pick};', main: 'import {pick} from "api";' + tag + alias + input + program,
});
const linked = { status: 'fulfilled', bodyEntries: ['api', 'main'] };
const rejected = { status: 'rejected', bodyEntries: [], diagnostic: { code: 'RT_CALL_ARGUMENT' } };
const atDispatch = { status: 'rejected', bodyEntries: ['api', 'main'], errorClass: 'TypeError' };

test('linked calls retain the checked group and distinguish independent errors from dispatch failures', async () => {
  for (const call of ['pick(k)', 'f(k:k)']) {
    expect(await graph(arms, `const v=${call};if(tag(v)!=="${both}"||v!=="s")throw new Error("result");`)).toMatchObject(linked);
    expect(await graph(arms, `const v:boolean=${call};`)).toMatchObject(atDispatch);
    expect(await graph(tied, `${call};`)).toMatchObject(atDispatch);
  }
  expect(await graph(arms, 'pick(k,1);')).toMatchObject(rejected);
  expect(await graph(arms, 'pick(x:k);')).toMatchObject(rejected);
  expect(await graph(arms, 'const v=f(k);const s:string=v;')).toMatchObject({
    status: 'rejected', bodyEntries: [], diagnostic: { code: 'RT_ASSIGNABILITY' },
  });
  expect(await graph(tied, 'pick("v");')).toMatchObject({
    status: 'rejected', bodyEntries: [], diagnostic: { code: 'RT_AMBIGUOUS_CALL' },
  });
});

test('linked calls preserve value domains, names and defaults', async () => {
  const defs = 'let hits=0;function pick(x:uint8,t:string=(++hits,"ok")):string{return t+"/"+hits;}'
    + 'function pick(x:uint16,t:string=(++hits,"other")):string{return t+"/"+hits;}';
  expect(await graph(defs, 'const a:any=uint8(2),b:any=uint16(3);'
    + 'if(f(a)!=="ok/1"||f(x:b)!=="other/2")throw new Error("default");')).toMatchObject(linked);
  const classes = 'class A{}class B{}export const obj:any=new A();'
    + 'function pick(k:A):string{return "A";}function pick(k:B):string{return "B";}';
  expect(await graph(classes, 'import {obj} from "api";if(pick(obj)!=="A"||f(k:obj)!=="A")throw new Error("class");')).toMatchObject(linked);
  expect(await graph(recordArm + frozenArm, 'const a:any=Composite({x:2});const q:any=f;'
    + 'if(f(a)!==false||f(k:a)!==false||q(a)!==false)throw new Error("key");')).toMatchObject(linked);
  expect(await graph(recordArm + frozenArm, 'const a=Composite({x:2});pick(a);')).toMatchObject(rejected);
});

test('a linked borrow retains its contract and its ordinary liveness boundary', async () => {
  expect(await graph(borrowed, 'let x:uint8=2;if(f(ref x,k:k)!=="u"||x!==uint8(3))throw new Error("ref");')).toMatchObject(linked);
  expect(await graph(borrowed, 'let x:uint32=2;f(ref x,k);')).toMatchObject(rejected);
  expect(await graph(borrowed, 'let a:[].<uint8>=[2];f(ref a[0],(a.reserve(64),k));')).toMatchObject(atDispatch);
});

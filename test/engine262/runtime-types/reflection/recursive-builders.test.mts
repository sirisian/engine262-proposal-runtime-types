import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';
import { Agent, EnsureCompletion, ManagedRealm, setSurroundingAgent, TypeDiagnosticOf, Value } from '#self';

// #sec-evaluatebuildercall, #sec-reflect-maketype. Use the public kit
// operations so calls through both a helper and Array.prototype.map count.
const kit = `
function reflect(T: type) {
  return Reflect.getReflection.<Reflect.Type>(T);
}
function union(armList: [].<type>): type {
  return Reflect.makeType({ kind: 'union', members: armList });
}
function objectOf(properties: [].<any>, indexSignatures: [].<any> = []): type {
  return Reflect.makeType({ kind: 'object', properties, indexSignatures });
}
function arrayOf(element: type, extent: uint32 | undefined = undefined): type {
  return Reflect.makeType({ kind: 'array', element, extent });
}
function deepPartial(T: type): type {
  const node = reflect(T);
  switch (node.kind) {
    case 'object':
      return objectOf(
        node.properties.map(p => ({ ...p, optional: true, type: deepPartial(p.type) })),
        node.indexSignatures.map(s => ({ ...s, value: deepPartial(s.value) })));
    case 'array': return arrayOf(deepPartial(node.element), node.extent);
    case 'tuple': return Reflect.makeType({ ...node, elements: node.elements.map(e => ({ ...e, type: deepPartial(e.type) })) });
    case 'union': return union(node.members.map(deepPartial));
    default: return T;
  }
}`;

test('deepPartial preserves a finite leaf, closes a nullable parent and reflects the interned result', () => {
  expect(evaluated(kit + `
    type Leaf = { name: string };
    type Category = { name: string, parent: Category | null };
    type Draft = deepPartial(Category);
    type Written = { name?: string, parent?: Written | null };
    type PartialLeaf = deepPartial(Leaf);
    type Again = deepPartial(Category);
    const shape = reflect(Draft);
    const parent = shape.properties.find(p => p.name === 'parent');
    const draft: Draft = { parent: { parent: null } };
    String(PartialLeaf === type { name?: string } && Leaf !== PartialLeaf &&
      Category !== Draft && Draft === Written && Draft === Again &&
      parent.optional && reflect(parent.type).members.includes(Draft) &&
      Reflect.makeType(shape) === Draft);
  `)).toBe('true');
});

const array = (elem: string) => `Reflect.makeType({ kind: 'array', element: ${elem} })`;
const recursive = `type X = build(uint8); String(Reflect.getReflection(X).element === X);`;
const build = (expr: string) => `function build(T: type): type { return ${expr}; } `;

test.each([
  ['direct', build(array('build(T)'))],
  ['root without annotation', `function build(T) { return ${array('build(T)')}; }`],
  ['concise body', `const build = (T: type): type => ${array('build(T)')};`],
  ['mutual', `function next(T: type): type { return ${array('build(T)')}; }` + build('next(T)')],
  ['callback', build(array('[T].map(x => build(x))[0]'))],
  ['nested', `function build(T: type): type { function inner(U: type): type { return ${array('inner(U)')}; } return inner(T); }`],
  ['result contract', `function build(T: type): type where Reflect.getReflection(return).kind === 'array' { return ${array('build(T)')}; }`],
  ['compound argument', build('step(T, { a: [T, 1], b: /x/gi })') +
    `function step(T: type, input): type { return ${array('step(T, { b: /x/ig, a: [T, 1] })')}; }`],
])('%s closes a dynamic array before public reflection', (_name, source) => {
  expect(evaluated(source + recursive)).toBe('true');
});

test.each([
  ['tuple', `{ kind: 'tuple', elements: [{ type: ${array('build(T)')} }] }`, 'elements[0].type'],
  ['index value', `{ kind: 'object', properties: [], indexSignatures: [{ key: string, value: ${array('build(T)')} }] }`, 'indexSignatures[0].value'],
])('a %s can lead back through an array', (_name, node, position) => {
  expect(evaluated(build(`Reflect.makeType(${node})`) + `type X = build(uint8);
    String(Reflect.getReflection(Reflect.getReflection(X).${position}).element === X);`)).toBe('true');
});

test('a signature returning itself provides both a structural position and indirection', () => {
  expect(evaluated(build("Reflect.makeType({ kind: 'function', signatures: [{ parameters: [], return: { type: build(T) } }] })")
    + 'type X = build(uint8); String(Reflect.getReflection(X).signatures[0].return.type === X);')).toBe('true');
});

test.each([
  ['union alone', "Reflect.makeType({ kind: 'union', members: [build(T), type null] })"],
  ['fixed array', "Reflect.makeType({ kind: 'array', extent: 1, element: build(T) })"],
  ['optional inline field', "Reflect.makeType({ kind: 'object', properties: [{ name: 'tail', optional: true, type: build(T) }] })"],
  ['second inline edge', `Reflect.makeType({ kind: 'object', properties: [{ name: 'a', type: ${array('build(T)')} }, { name: 'b', type: build(T) }] })`],
  ['reflection', 'Reflect.getReflection(build(T)).kind ? T : string'],
  ['partial construction', `Reflect.getReflection(${array('build(T)')}).kind ? T : string`],
  ['assignability', 'Reflect.isAssignable(build(T), T) ? T : string'],
  ['prototype', 'Reflect.getPrototypeOf(build(T)) === null ? T : string'],
  ['extensibility', 'Object.isExtensible(build(T)) ? T : string'],
  ['layout', 'build(T).size ? T : string'],
  ['value type query', 'Reflect.typeOf(build(T))'],
  ['default conversion', "Reflect.makeType({ kind: 'object', properties: [{ name: 'n', type: build(T), optional: true, initial: {} }] })"],
])('%s cannot produce a completed type', (_name, expr) => {
  expect(observeScript(build(expr) + 'type X = build(uint8);')).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_TYPE_EVALUATION', phase: 'pre-evaluation' },
  });
});

test('every cycle has to cross its own reference position even with two unfinished results', () => {
  const program = (child: string) => build('inner(T)') + `function inner(T: type): type {
    return Reflect.makeType({ kind: 'tuple', elements: [{ type: ${array('build(T)')} }, { type: ${child} }] });
  } type X = build(uint8);`;
  expect(observeScript(program('inner(T)'))).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_TYPE_EVALUATION' } });
  expect(evaluated(program(array('inner(T)')) + 'type Y = [[].<Y>, [].<Y>]; String(X === Y);')).toBe('true');
});

test.each([
  ['capture', `function wrap(n: number) {
    return function inner(T: type): type { if (n === 0) return T; return wrap(n - 1)(T); };
  }` + build('wrap(3)(T)')],
  ['generic', 'function step<A: type>(): type { if (A === string) return step.<uint8>(); return A; }' + build('step.<string>()')],
  ['receiver', `function build(T: type): type {
    const a = { n: 0, f: step };
    const b = { n: 1, f: step };
    function step(U: type): type { if (this.n === 1) return U; return b.f(U); }
    return a.f(T);
  }`],
  ['receiver mutation', `function build(T: type): type {
    const o = { n: 2, f: step };
    function step(U: type): type { if (this.n === 0) return U; --this.n; return this.f(U); }
    return o.f(T);
  }`],
  ['captured helper progress', `function build(T: type): type {
    let count = 3;
    function dec() { return --count; }
    function step(U: type): type { if (dec() === 0) return U; return step(U); }
    return step(T);
  }`],
  ['captured local progress', `function build(T: type): type {
    let count = 3;
    function step(U: type): type { if (count === 0) return U; --count; return step(U); }
    return step(T);
  }`],
  ['signed zero', 'function step(T: type, n: number): type { return 1 / n === Infinity ? step(T, -0) : T; }' + build('step(T, 0)')],
  ['local mutation', 'function step(T: type, o): type { if (o.n === 0) return T; o.n = 0; return step(T, o); }' + build('step(T, { n: 1 })')],
  ['distinct regexp flags', `function step(T: type, r): type {
    if (r.ignoreCase) return T;
    return step(T, /x/i);
  }` + build('step(T, /x/)')],
  ['getter', 'function step(T: type, o): type { return T; }' + build('step(T, { get bad() { throw 1; } })')],
  ['numeric helper', 'function count(n: number): number { return n === 0 ? n : count(n - 1); }' + build('count(5) === 0 ? T : string')],
])('key formation respects %s', (_name, source) => {
  expect(evaluated(source + 'type X = build(uint8); String(X === uint8);')).toBe('true');
});

test('abandonment releases active calls and leaves the next evaluation in this realm usable', () => {
  setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
  const realm = new ManagedRealm({ typeEvaluationBudget: { depth: 24 } } as never);
  const run = (source: string) => EnsureCompletion(realm.evaluateScriptSkipDebugger(source));
  const bad = run(`function build(T: type): type {
    if (T === string) return build(T);
    return ${array('build(T)')};
  } type Broken = build(string);`);
  expect(TypeDiagnosticOf(bad.Value)?.code).toBe('RT_TYPE_EVALUATION');
  const exhausted = run('function grow(n: number): type { return grow(n + 1); } type TooDeep = grow(0);');
  expect(TypeDiagnosticOf(exhausted.Value)?.code).toBe('RT_TYPE_EVALUATION_LIMIT');
  const ok = run('type Good = build(uint8); Reflect.getReflection(Good).element === Good;');
  expect(ok.Type).toBe('normal');
  expect(ok.Value).toBe(Value.true);
});

test.each(['array', 'object'])('a helper checks its completed %s result contract in its original scope', (expected) => {
  const source = `function wrap(T: type, kind: string): type where Reflect.getReflection(return).kind === kind {
    return ${array('T')};
  }` + build(`wrap(build(T), '${expected}')`);
  if (expected === 'array') expect(evaluated(source + recursive)).toBe('true');
  else expect(observeScript(source + recursive)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_TYPE_EVALUATION' } });
});

test('the imported builder and its recursive reference share the producer binding', async () => {
  expect(await observeModuleGraph({
    helper: `export ${build(array('build(T)'))}`,
    main: `import { build as recur } from 'helper';
      type X = recur(uint8);
      if (Reflect.getReflection(X).element !== X) throw 1;`,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['helper', 'main'] });
});

test('a deferred result check reads a completed type through its original argument', () => {
  expect(evaluated(`function wrap(X: type): type where Reflect.getReflection(return).element === X {
    return ${array('X')};
  }` + build('wrap(build(T))') + recursive)).toBe('true');
});

test('a helper that fails before returning leaves no checks on an ancestor edge', () => {
  const source = `function side(X: type): type where Reflect.getReflection(return).kind === 'object' {
    return ${array('X')};
  }
  function abort(X: type): type { side(X); throw 1; }
  function build(T: type): type { try { return abort(build(T)); } catch (e) { return ${array('build(T)')}; } }`;
  expect(evaluated(source + recursive)).toBe('true');
});

test('a discarded helper that returned normally still owes its check', () => {
  const source = `function side(X: type): type where Reflect.getReflection(return).kind === 'object' {
    return ${array('X')};
  }
  function build(T: type): type { side(build(T)); return T; } type X = build(uint8);`;
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_TYPE_EVALUATION' } });
});

test('a computed member call keeps its actual receiver', () => {
  expect(evaluated(`const o = { n: 1, build(T: type): type { return this.n === 1 ? T : string; } };
    type X = o.build(uint8); String(X === uint8);`)).toBe('true');
});

test('a type return annotation alone leaves ordinary function calls alone', () => {
  expect(evaluated(`let n = 0;
    function build(T: type): type { if (++n === 4) return T; return build(T); }
    String(build(uint8) === uint8 && n === 4);`)).toBe('true');
});

test.each([
  ['tuple rest', "Reflect.makeType({ kind: 'tuple', elements: [{ type: build(T), rest: true }] });"],
  ['nested inline cycle', `function inner(X: type): type {
    return Reflect.makeType({ kind: 'tuple', elements: [{ type: inner(X) }, { type: build(X) }] });
  } inner(T);`],
])('a discarded construction must still validate its %s', (_name, body) => {
  const source = `function build(T: type): type { ${body} return T; } type X = build(uint8);`;
  expect(observeScript(source)).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_TYPE_EVALUATION' } });
});

test('a result check cannot extend the lifetime of a borrowed argument', () => {
  const source = (operand: string, clause: string) => `function wrap(ref a, X: type): type ${clause} {
    return ${array('X')};
  }
  function build(T: type): type { let x = 3; return wrap(ref x, ${operand}); }
  type X = build(uint8); String(Reflect.getReflection(X).kind);`;
  const clause = "where Reflect.getReflection(return).kind === 'array' && a === 3";
  expect(evaluated(source('T', clause))).toBe('array');
  expect(evaluated(source('build(T)', ''))).toBe('array');
  const bad = observeScript(source('build(T)', clause));
  expect(bad).toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_TYPE_EVALUATION' } });
  expect(bad.diagnostic?.arguments[0]).toContain('borrowed argument');
});

test('a repeated explicit specialization closes on its own result', () => {
  expect(evaluated(`function build<A: type>(T: type): type { return ${array('build.<A>(T)')}; }
    type X = build.<string>(uint8); String(Reflect.getReflection(X).element === X);`)).toBe('true');
});

import { expect, test } from 'vitest';
import { evaluated, evaluatedSequence, observeScript, realmWithPreprocessors } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';
import {
  Agent, Descriptor, EnsureCompletion, FirstEvaluabilityViolation, ManagedRealm, ObjectValue, Parser, runJobOn, setSurroundingAgent, Value,
} from '#self';

// #sec-iscompiletimeevaluable, #sec-fragment-library. A known binding
// can be refused before evaluation, even in an uncalled signature.
function refused(source: string, rule = 'rt-compile-time-evaluability') {
  const { bodyEntered, errorClass, diagnostic } = observeScript(source);
  expect({ bodyEntered, errorClass, rule: diagnostic?.rule }).toEqual({ bodyEntered: false, errorClass: 'StaticTypeError', rule });
}

test.each([
  'Atomics.notify;',
  'const l = new Lock(); l.hold(() => 1);',
  'const c = new Condition(); c.notify();',
  'const t = new ThreadLocal.<uint8>(); const v = t.value;',
  'Thread.parallelFor(0, 1, () => {});',
  'Thread.parallelReduce(0, 1, 0, (a, i) => a, (x, y) => x);',
  'let x: shared int32 = 0; Atomics.waitAsync(ref x, 0);',
  'function unrelated(Lock) {} if (false) new Lock();',
])('a builder cannot use the threading intrinsic in %s', (body) => {
  refused(`function b() { ${body} return uint8; } type T = b();`);
});

test.each([
  'const L = Lock; function b() { new L(); return uint8; } type T = b();',
  'const { parallelFor: run } = Thread; function b() { run(0, 1, () => {}); return uint8; } type T = b();',
  'function helper() { if (false) Condition; } function b() { helper(); return uint8; } function never(x: b()) {}',
  'function b<T: type>() { if (false) Lock; return T; } type X = b.<uint8>();',
  'function b(x = new Lock()) { return uint8; } type T = b();',
  'function b(x) { return uint8; } type T = b(Thread);',
  'type T = [uint8 = (new Lock(), 1)];',
  'interface T { x?: any = new Condition() }',
  'value class Z { static default = (new Lock(), new Z()); }',
])('refuse the read before entering the script in %s', (source) => {
  refused(source);
});

test.each([
  'enum E { A = (new Condition(), 1) }',
  'enum E { A = (Thread, 1) }',
  'enum E { A = (Atomics, 1) }',
  'const t = Thread; enum E { A = (t.parallelFor(0, 1, () => {}), 1) }',
  'const run = Thread.parallelFor; enum E { A = (run(0, 1, () => {}), 1) }',
  'const run = Thread["parallelFor"]; enum E { A = (run(0, 1, () => {}), 1) }',
])('proved enum reach uses the enum diagnostic in %s', (source) => {
  refused(source, 'rt-enum-initializer');
});

test.each([
  'function b(Thread) { return Thread.parallelFor(); } type T = b({ parallelFor() { return uint8; } });',
  'const Thread = { parallelFor() { return uint8; } }; function b() { return Thread.parallelFor(); } type T = b();',
  'const { parallelFor: run } = { parallelFor() { return uint8; } }; function b() { return run(); } type T = b();',
  'function Lock() { return uint8; } function b() { return Lock(); } type T = b();',
  'const Atomics = { notify() {} }; function b() { Atomics.notify(); return uint8; } type T = b();',
  'function b() { return { callThread() { return uint8; } }.callThread(); } type T = b();',
  'function b() { return { get Lock() { return uint8; } }.Lock; } type T = b();',
  'const Lock = 1; value class Z { static default = (Lock, new Z()); }',
  'class Z { static other = new Lock(); static default = new Z(); }',
  'function b() { function f() {} f.callThread = () => uint8; return f.callThread(); } type T = b();',
  'function f(x = new Lock()) {} f(); function g(x) where ((new Condition(), x > 0)) { return x; } g(1);',
])('ordinary code and unrelated declarations stay legal in %s', (source) => {
  expect(evaluated(`${source} "ok";`)).toBe('ok');
});

test('a previous script can shadow a namespace or replace a method', () => {
  expect(evaluatedSequence(['const Thread = { parallelFor() { return 3; } };',
    'enum E { A = Thread.parallelFor() } String(E.A);'])).toBe('3');
  expect(evaluatedSequence(['globalThis.Thread = { parallelFor() { return uint8; } };',
    'function b() { return Thread.parallelFor(); } type X = b(); "ok";'])).toBe('ok');
});

test('a new global binding in another script is distinct from the original constructor', () => {
  for (const source of ['const Lock = function() {};', 'globalThis.Lock = function() {};']) {
    expect(evaluatedSequence([source, 'function b() { new Lock(); return uint8; } type T = b(); "ok";'])).toBe('ok');
  }
});

test('standalone parsing can check the standard bindings without a running realm', () => {
  setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
  const check = (source: string) => FirstEvaluabilityViolation(new Parser({ source, specifier: 't' }).parseModule())?.name;
  expect(check('export function m() { return new Lock(); }')).toBe('Lock');
  expect(check('const Lock = 1; export function m() { return Lock; }')).toBeUndefined();
  expect(check('export function m() { function f(Lock) {} return Lock; }')).toBe('Lock');
});

test('an imported builder is judged in the exporting scope', async () => {
  const main = 'import { b } from "dep"; type T = b();';
  const builder = 'export function b() { if (false) Lock; return uint8; }';
  const bad = await observeModuleGraph({ dep: builder, main });
  expect(bad.status).toBe('rejected');
  expect(bad.errorClass).toBe('StaticTypeError');
  expect(bad.bodyEntries).not.toContain('main');
  const good = await observeModuleGraph({ dep: `const Lock = 1; ${builder}`, main });
  expect(good.status).toBe('fulfilled');
});

// A second script sees the value, without a declaration to follow. Test
// the actual failing operation and its observable state, including after
// the abrupt completion. A TypeError from a bad receiver would be too late.
function session() {
  const agent = new Agent({ features: ['runtime-types'], eventLoopRunType: 'manual' });
  setSurroundingAgent(agent);
  const realm = new ManagedRealm();
  const evaluate = (source: string) => EnsureCompletion(realm.evaluateScriptSkipDebugger(source));
  const normal = (source: string) => {
    const result = evaluate(source);
    expect(result.Type, (result.Value as { HostDefinedMessageString?: string }).HostDefinedMessageString).toBe('normal');
    return (result.Value as { stringValue?(): string }).stringValue?.();
  };
  const blocked = (source: string) => {
    const jobs = agent.jobQueue.length;
    const result = evaluate(source);
    expect(result.Type).toBe('throw');
    const error = result.Value;
    expect(error instanceof ObjectValue && 'Prototype' in error && error.Prototype === realm.Intrinsics['%TypeError.prototype%']).toBe(true);
    expect((error as { HostDefinedMessageString?: string }).HostDefinedMessageString).toContain('outside the compile-time-evaluable fragment');
    expect(agent.hostDefinedOptions.threadCluster).toBeUndefined();
    expect(agent.jobQueue.length).toBe(jobs);
  };
  return { agent, realm, normal, blocked };
}

test.each([
  'new api.L()', 'new api.C()', 'new api.TL()', 'l.hold(() => 7)', 'l.acquire()', 'l.asyncHold()',
  'c.wait(l)', 'c.asyncWait(l)', 'c.notify()', 'c.notifyAll()', 't.value', 't.value = 2',
  'api.run(0, 1, () => {})', 'api.reduce(0, 1, 0, (a, i) => a, (x, y) => x)',
  'api.launch.call(f)', 'f["callThread"]()', 'Reflect.apply(api.launch, f, [])',
])('late reach blocks %s before it can act', (expression) => {
  const { normal, blocked } = session();
  normal(`
    function f() {}
    const l = new Lock(), c = new Condition(), t = new ThreadLocal(1);
    const api = { L: Lock, C: Condition, TL: ThreadLocal, run: Thread.parallelFor,
      reduce: Thread.parallelReduce, launch: f.callThread };
  `);
  blocked(`type X = [uint8 = (${expression}, 1)];`);
  expect(normal('String(l.hold(() => t.value));')).toBe('1');
});

test('the checker does not invoke a getter to discover the current global binding', () => {
  const { normal } = session();
  normal('globalThis.seen = 0; Object.defineProperty(globalThis, "Lock", { get() { ++seen; return function() {}; } });');
  expect(normal('function b() { if (false) Lock; return uint8; } type Y = b(); String(seen);')).toBe('0');
});

test('a foreign realm retains the exclusions on its own functions and accessors', () => {
  const { realm, blocked, normal } = session();
  const foreign = new ManagedRealm();
  const api = EnsureCompletion(foreign.evaluateScriptSkipDebugger(`
    ({ L: Lock, tls: new ThreadLocal(3), l: new Lock(), run: Thread.parallelFor, launch: Function.prototype.callThread });
  `));
  expect(api.Type).toBe('normal');
  realm.GlobalObject.properties.set(Value('other'), Descriptor({ Value: api.Value, Configurable: Value.true }));
  const expressions = [
    'new other.L()', 'other.tls.value', 'other.tls.value = 9', 'other.l.hold(() => 1)',
    'other.run(0, 1, () => {})', 'other.launch.call(() => {})',
  ];
  expressions.forEach((expr, i) => blocked(`type X${i} = [uint8 = (${expr}, 1)];`));
  expect(normal('String(other.l.hold(() => other.tls.value));')).toBe('3');
});

test('an excluded constructor cannot leave type arguments on the next ThreadLocal', () => {
  const { normal, blocked } = session();
  normal('globalThis.TL = ThreadLocal;');
  blocked('type T = [uint8 = (new TL.<uint8>(), 1)];');
  expect(normal('String(new ThreadLocal().value);')).toBe('undefined');
  expect(normal('String(new TL.<uint8>().value);')).toBe('0');
});

test('an excluded async wait never parks a reference', () => {
  const { normal, blocked } = session();
  normal('let x: shared int32 = 0; globalThis.wait = Atomics.waitAsync;');
  blocked('type T = [uint8 = (wait(ref x, 0), 1)];');
  expect(normal('String(Atomics.notify(ref x, 1));')).toBe('0');
});

test('guard disposal belongs to ordinary code even after the failed default', () => {
  const { normal, blocked } = session();
  normal('const l = new Lock(), guard = l.acquire();');
  blocked('type T = [uint8 = (guard[Symbol.dispose](), 1)];');
  expect(normal('guard[Symbol.dispose](); String(l.hold(() => 7));')).toBe('7');
});

test('a returned release stays live until its owner calls it', () => {
  const { agent, normal, blocked } = session();
  normal('const l = new Lock(); let release; l.asyncHold().then(r => { release = r; });');
  for (let i = 0; i < 10 && agent.jobQueue.length; i += 1) runJobOn(agent, agent.jobQueue.shift()!);
  expect(normal('typeof release;')).toBe('function');
  blocked('type T = [uint8 = (release(), 1)];');
  expect(normal('release(); String(l.hold(() => 7));')).toBe('7');
});

test('a saved function stays excluded after its property changes, and its replacement stays usable', () => {
  const { normal, blocked } = session();
  normal('const api = { run: Thread.parallelFor }; Thread.parallelFor = () => 7;');
  blocked('enum E { A = (api.run(0, 1, () => {}), 1) }');
  expect(normal('enum F { A = Thread.parallelFor() } String(F.A);')).toBe('7');
});

test('a declared zero cannot launch work, even through a computed property', () => {
  const { normal, blocked } = session();
  normal('function f() {}');
  blocked('value class Z { static default = (f["callThread"](), new Z()); }');
  expect(normal('String(typeof new Lock());')).toBe('object');
});

test('a generic zero runs inside the fragment when the class is specialized', () => {
  const { normal, blocked } = session();
  normal('function f() {}');
  blocked('value class Z<T: type> { x: uint8; static default = (f.callThread(), new Z.<T>()); } let z: Z.<uint8>;');
});

test('a closed constant block cannot launch work through a local function', () => {
  const { normal, blocked } = session();
  normal('function read() { return constant { const f = () => {}; f.callThread(); 1; }; }');
  blocked('read();');
  blocked('read();');
  expect(normal('String(typeof new Lock());')).toBe('object');
});

test('a builder catching the guard still cannot start a thread', () => {
  const { agent, normal } = session();
  normal('function b() { try { function f() {} f.callThread(); } catch {} return uint8; } type T = b();');
  expect(agent.hostDefinedOptions.threadCluster).toBeUndefined();
  expect(agent.jobQueue).toHaveLength(0);
});

const importer = 'import { m } from "dep" with { preprocessor: "true" }; @m class C {}';
test.each([
  'const x = new Lock(); export function m(t) { return t; }',
  'const run = Thread.parallelFor; export function m(t) { run(0, 1, () => {}); return t; }',
  'function f() {} f.callThread(); export function m(t) { return t; }',
  'export function m(t) { function f() {} f.callThread(); return t; }',
])('a preprocessor may not use threading during initialization or expansion in %s', (source) => {
  const realm = realmWithPreprocessors({ dep: source });
  for (let i = 0; i < 2; i += 1) {
    const result = realm.compileModule(importer);
    expect(result.Type).toBe('throw');
    const error = result.Value;
    expect(error instanceof ObjectValue && 'Prototype' in error && error.Prototype === realm.Intrinsics['%SyntaxError.prototype%']).toBe(true);
    expect((error as { HostDefinedMessageString?: string }).HostDefinedMessageString).toContain('not compile-time evaluable');
  }
});

test('a replacement decorator retains its enclosing bindings', () => {
  const realm = realmWithPreprocessors({ dep: 'const Lock = 1; export function m(t) { return Lock ? t : t; }' });
  expect(realm.compileModule(importer).Type).toBe('normal');
});

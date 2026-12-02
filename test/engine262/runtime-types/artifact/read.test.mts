import { test, expect } from 'vitest';
import {
  Agent, ManagedRealm, setSurroundingAgent, FinishLoadingImportedModule, EnsureCompletion, ExportedAliasesOf,
  ProduceArtifact, ReadArtifact, GraphKey, Sha256, ResolveInitializedBinding, surroundingAgent, ExecutionContext, Value, type EnvironmentRecord,
} from '#self';

/**
 * #sec-expansion-artifact's consumer: "A consumer verifies the hash and reads the
 * types out of it rather than evaluating them; on a mismatch it evaluates, and
 * determinism is what makes the two agree."
 *
 * Nothing had ever read a produced artifact. The table round-tripped in a test
 * that assembled its roots by hand; the thing the producer emits had never been
 * read by anything, which is what this covers.
 *
 * The key is SHA-256 over a canonical encoding of the graph inventory. The clause
 * leaves the digest open and is silent on the hash's INPUT, which is where
 * interoperability lives: two producers serializing one inventory differently get
 * different keys, and a consumer then reads every current artifact as stale.
 */

const GRAPH: Record<string, string> = {
  'user.mts': 'export value class User { name: string; }\n',
  'main.mts': 'import { User } from "user.mts";\ntype Page = { u: User };\ntype Secret = { k: string };\nexport { Page };\n',
};

/** Evaluate the graph in a FRESH agent and return its entry module. */
async function evaluateGraph(sources = GRAPH, hostName = (request: string) => request) {
  const held: { realm?: ManagedRealm } = {};
  const cache = new Map<string, unknown>();
  setSurroundingAgent(new Agent({
    features: ['runtime-types'],
    hostHooks: {
      HostLoadImportedModule(referrer: unknown, request: { Specifier: string }, _h: unknown, payload: unknown) {
        const realm = held.realm as ManagedRealm;
        let compiled = cache.get(request.Specifier);
        if (compiled === undefined) {
          compiled = realm.compileModule(sources[request.Specifier]!, { specifier: hostName(request.Specifier) } as never);
          cache.set(request.Specifier, compiled);
        }
        FinishLoadingImportedModule(referrer as never, request as never, payload as never, compiled as never);
      },
    },
  } as never));
  held.realm = new ManagedRealm();
  const parsed = held.realm.compileModule(sources['main.mts']!, { specifier: 'main.mts' });
  if (parsed.Type !== 'normal') throw new Error(String(parsed.Value));
  const realm = held.realm;
  await new Promise<void>((resolve, reject) => {
    realm.evaluateModule(parsed.Value, undefined, (result) => {
      const settled = EnsureCompletion(result);
      if (settled.Type !== 'normal' || settled.Value.PromiseState !== 'fulfilled') reject(new Error('Fixture module failed to evaluate'));
      else resolve();
    });
  });
  return {
    module: parsed.Value,
    realm,
    resolve(name: { name?: string, source?: string }) {
      const selected = name.source === 'main.mts' ? parsed : cache.get(String(name.source));
      const module = (selected as { Value?: { Environment?: EnvironmentRecord } } | undefined)?.Value;
      return ResolveInitializedBinding(module?.Environment, String(name.name))?.value as object | undefined;
    },
  };
}

test('an artifact produced in one agent reads in another', async () => {
  const produced = ProduceArtifact((await evaluateGraph()).module)!;
  const wire = JSON.parse(JSON.stringify(produced));

  // A different agent, which has never seen the producer's Type Objects.
  const second = await evaluateGraph();
  const read = ReadArtifact(wire, second.resolve, second.realm);
  expect(read).toBeTruthy();
  expect([...read!.keys()]).toEqual(['Page']);

  // Both operations must intern to the consumer's evaluated Type Object.
  const own = second.resolve({ source: 'main.mts', name: 'Page' });
  expect(read!.get('Page')).toBe(own);
});

test('the key is the same for the same graph, and different for a changed one', async () => {
  const first = ProduceArtifact((await evaluateGraph()).module)!;
  const again = ProduceArtifact((await evaluateGraph()).module)!;
  expect(first.key).toBe(again.key);
  expect(first.key.startsWith('sha256:')).toBe(true);

  const edited = first.graph.map((e) => (e.specifier === 'user.mts'
    ? { specifier: e.specifier, source: `${e.source}// touched\n` }
    : e));
  expect(GraphKey(edited)).not.toBe(first.key);
});

test('the encoding is length-prefixed, so no two graphs encode alike', () => {
  // `{a, bc}` and `{ab, c}` are different graphs, and would be one byte string
  // under any separator a specifier or a source could itself contain.
  expect(GraphKey([{ specifier: 'a', source: 'bc' }]))
    .not.toBe(GraphKey([{ specifier: 'ab', source: 'c' }]));
});

test('an artifact that does not describe its own graph is declined', async () => {
  const graph = await evaluateGraph();
  const produced = ProduceArtifact(graph.module)!;
  const tampered = { ...produced, key: `sha256:${'0'.repeat(64)}` };
  expect(ReadArtifact(tampered, graph.resolve, graph.realm)).toBe(undefined);
});

test('a version or a semantics it does not know is declined, not misread', async () => {
  const graph = await evaluateGraph();
  const produced = ProduceArtifact(graph.module)!;
  expect(ReadArtifact({ ...produced, semantics: 'something/else' }, graph.resolve, graph.realm)).toBe(undefined);
  const newer = { ...produced, table: { ...produced.table, version: 999 } };
  expect(ReadArtifact(newer, graph.resolve, graph.realm)).toBe(undefined);
});

test('an unresolvable nominal is declined', async () => {
  const graph = await evaluateGraph();
  const produced = ProduceArtifact(graph.module)!;
  expect(ReadArtifact(produced, () => undefined, graph.realm)).toBe(undefined);
});

test('SHA-256 matches the published vectors', () => {
  const bytes = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
  expect(Sha256(bytes(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  expect(Sha256(bytes('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  expect(Sha256(bytes('a'.repeat(1000000))))
    .toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
});

test('artifact operations restore the host context, including resolver failures', async () => {
  const graph = await evaluateGraph();
  const stack = surroundingAgent.executionContextStack;
  const saved = [...stack];
  const artifact = ProduceArtifact(graph.module)!;
  expect(stack).toEqual(saved);
  expect(ReadArtifact(artifact, graph.resolve, graph.realm)?.get('Page'))
    .toBe(graph.resolve({ source: 'main.mts', name: 'Page' }));
  expect(stack).toEqual(saved);
  const failure = new Error('resolver failed');
  expect(() => ReadArtifact(artifact, () => {
    throw failure;
  }, graph.realm)).toThrow(failure);
  expect(stack).toEqual(saved);
  expect(() => ReadArtifact(artifact, graph.resolve)).toThrow('requires a consumer realm');
  const context = new ExecutionContext();
  context.Function = Value.null;
  context.ScriptOrModule = Value.null;
  context.Realm = graph.realm;
  stack.push(context);
  try {
    expect(ReadArtifact(artifact, graph.resolve)?.get('Page'))
      .toBe(graph.resolve({ source: 'main.mts', name: 'Page' }));
    expect(stack.at(-1)).toBe(context);
  } finally {
    stack.pop(context);
  }
  expect(stack).toEqual(saved);
});

test('an artifact operation cannot borrow a realm from another agent', async () => {
  const producer = await evaluateGraph();
  const artifact = ProduceArtifact(producer.module)!;
  const consumer = await evaluateGraph();
  const saved = [...surroundingAgent.executionContextStack];
  expect(() => ProduceArtifact(producer.module)).toThrow('agent');
  expect(() => ReadArtifact(artifact, consumer.resolve, producer.realm)).toThrow('agent');
  expect(surroundingAgent.executionContextStack).toEqual(saved);
});

test('nested artifact operations select their realm and preserve same-agent interning', async () => {
  const graph = await evaluateGraph();
  const consumer = new ManagedRealm();
  const restore = consumer.pushTopContext();
  try {
    const parent = surroundingAgent.runningExecutionContext;
    const artifact = ProduceArtifact(graph.module)!;
    expect(surroundingAgent.runningExecutionContext).toBe(parent);
    const read = ReadArtifact(artifact, (name) => {
      expect(surroundingAgent.runningExecutionContext.Realm).toBe(consumer);
      expect(ProduceArtifact(graph.module)?.key).toBe(artifact.key);
      expect(surroundingAgent.runningExecutionContext.Realm).toBe(consumer);
      return graph.resolve(name);
    }, consumer);
    expect(read?.get('Page')).toBe(graph.resolve({ source: 'main.mts', name: 'Page' }));
    expect(surroundingAgent.runningExecutionContext).toBe(parent);
    const unsupported = { ...artifact, table: {
      version: artifact.table.version,
      types: [{ Kind: 'tuple', Elements: [{ Type: { $ref: 0 }, Initial: { $type: 0 }, Rest: false }] }],
      exports: { T: 0 },
    } };
    expect(ReadArtifact(unsupported, graph.resolve, consumer)).toBeUndefined();
    expect(surroundingAgent.runningExecutionContext).toBe(parent);
  } finally {
    restore?.();
  }
});

test('closed applications retain their declaring family and exact arguments in another agent', async () => {
  const sources = {
    'animals': 'export class Animal {} export class Dog extends Animal {}',
    'boxes': 'export class Box<T: type> { item: T; constructor(v: T) {this.item = v;} }',
    'main.mts': 'import {Animal, Dog} from "animals"; import {Box} from "boxes"; '
      + 'export type Pets = Box.<Animal>; export type Dogs = Box.<Dog>; '
      + 'function pick(x: Box.<Animal>): Box.<Animal> {return x;} '
      + 'function pick(x: Box.<Dog>): Box.<Dog> {return x;} export {pick};',
  };
  const producer = await evaluateGraph(sources);
  const wire = JSON.parse(JSON.stringify(ProduceArtifact(producer.module)!)) as NonNullable<ReturnType<typeof ProduceArtifact>>;
  const consumer = await evaluateGraph(sources);
  expect(wire.skipped).toEqual({});
  const named = wire.table.types.flatMap((entry) => entry.nominal ? [entry.nominal] : []);
  expect(named).toContainEqual({ name: 'Box', source: 'boxes' });
  const read = ReadArtifact(wire, consumer.resolve, consumer.realm);
  for (const name of ['Pets', 'Dogs']) {
    expect(read?.get(name)).toBeTruthy();
    expect(read?.get(name)).toBe(consumer.resolve({ name, source: 'main.mts' }));
  }
  expect(read?.get('Pets')).not.toBe(read?.get('Dogs'));
  expect(read?.get('pick')).toBeTruthy();
  const wrong = ReadArtifact(wire, (name) => name.name === 'Box'
    ? consumer.resolve({ name: 'Pets', source: 'main.mts' }) : consumer.resolve(name), consumer.realm);
  expect(wrong).toBeUndefined();
  expect(ReadArtifact({ ...wire, semantics: 'proposal-runtime-types/2' }, consumer.resolve, consumer.realm)).toBeUndefined();
  expect(ReadArtifact({ ...wire, table: { ...wire.table, version: 2 } }, consumer.resolve, consumer.realm)).toBeUndefined();
  const cold = await evaluateGraph({ ...sources, 'main.mts': 'import "animals"; import "boxes";' });
  expect(ReadArtifact(wire, cold.resolve, cold.realm)).toBeUndefined();
});

test('a portable source name must identify one module record in the graph', async () => {
  const source = 'export class Pet {}';
  const graph = await evaluateGraph({
    "left": source, "right": source,
    'main.mts': 'import {Pet as A} from "left"; import {Pet as B} from "right"; export type Pair = {a: A, b: B};',
  }, () => 'package');
  expect(ProduceArtifact(graph.module)).toBeUndefined();

  const diamond = await evaluateGraph({
    "base": source, "left": 'export {Pet} from "base";', "right": 'export {Pet} from "base";',
    'main.mts': 'import {Pet as A} from "left"; import {Pet as B} from "right"; export type Pair = {a: A, b: B};',
  });
  const artifact = ProduceArtifact(diamond.module)!;
  expect(ReadArtifact(artifact, diamond.resolve, diamond.realm)?.get('Pair'))
    .toBe(diamond.resolve({ source: 'main.mts', name: 'Pair' }));
  const duplicate = [...artifact.graph, artifact.graph[0]!];
  expect(ReadArtifact({ ...artifact, graph: duplicate, key: GraphKey(duplicate) }, diamond.resolve, diamond.realm)).toBeUndefined();
});

test('a later source under the same host name cannot change an existing value artifact', async () => {
  const first = await evaluateGraph({ 'main.mts': 'export let count: number = 7;' });
  const count = () => {
    const table = ProduceArtifact(first.module)!.table;
    return table.types[table.exports.count!]!.Name;
  };
  expect(count()).toBe('number');
  expect(first.realm.compileModule('export type count = string;', { specifier: 'main.mts' }).Type).toBe('normal');
  expect(count()).toBe('number');
  expect(first.realm.compileModule('export type leak = number; const s: string = 7;', { specifier: 'main.mts' }).Type).toBe('throw');
  expect(count()).toBe('number');
  expect([...ExportedAliasesOf('main.mts')!.keys()]).toEqual(['count']);
});

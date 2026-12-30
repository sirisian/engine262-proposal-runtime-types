import { deepStrictEqual } from 'node:assert';
import { readFileSync } from 'node:fs';
import { observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';
import { Agent, EnsureCompletion, FinishLoadingImportedModule, ManagedRealm, runJobOn, setSurroundingAgent } from '#self';

type Mode = 'disabled' | 'automatic';
type Scenario = {
  id: string;
  clause: string;
  modes: Mode[];
  expected: Record<string, unknown>;
} & ({ comparison: 'script'; source: string } | { comparison: 'module'; sources: Record<string, string> });

export const corpus = JSON.parse(readFileSync(new URL('../conformance/reactivity.json', import.meta.url), 'utf8')) as {
  version: number;
  cases: Scenario[];
};

export function fixture(file: string) {
  return readFileSync(new URL('fixtures/' + file, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
}

export async function observe(input: Scenario, mode: Mode) {
  if (input.comparison === 'module') {
    const result = await observeModuleGraph(input.sources, 'main', { runtimeTypes: mode === 'automatic' });
    return { ...result, diagnostic: result.diagnostic ?? null, errorClass: result.errorClass ?? null };
  }
  const { completion, bodyEntered, errorClass, diagnostic } = observeScript(input.source, mode);
  const value = completion.Value as { stringValue?(): string };
  return {
    completion: completion.Type,
    bodyEntered,
    errorClass: errorClass ?? null,
    diagnostic: diagnostic ?? null,
    result: completion.Type === 'normal' ? JSON.parse(value.stringValue!()) : null,
  };
}

// Keep repetitions, failed actions and intermediate states. An equality check on
// the last render alone would miss changes to any of these.
export function compare(actual: unknown, expected: unknown) {
  deepStrictEqual(actual, expected);
}

type Callback = () => void;
type Listener = (text: string) => void;

/** Private deterministic host. No hooks into reads, stores or reactive syntax. */
export class TestHost {
  readonly events: string[] = [];
  readonly errors: unknown[] = [];
  readonly counters = { reads: 0, edges: 0, retained: 0, rows: 0, requests: 0, disposals: 0 };
  readonly agent = new Agent({ features: ['runtime-types'], eventLoopRunType: 'manual' });
  readonly realm: ManagedRealm;
  private now = 0;
  private readonly timers = new Map<Callback, number>();
  private readonly feeds = new Map<string, Set<Listener>>();
  private readonly replies = new Map<number, Callback>();
  private nextReply = 0;
  private pending?: object;
  private allowed = true;

  constructor() {
    setSurroundingAgent(this.agent);
    this.realm = new ManagedRealm();
    this.agent.hostDefinedOptions.uncaughtExceptionTrackers = new Set([(error) => this.errors.push(error)]);
  }

  evaluate(source: string) {
    setSurroundingAgent(this.agent);
    return EnsureCompletion(this.realm.evaluateScriptSkipDebugger(source));
  }

  /** Stop at module settlement, before dequeuing the first delivery. */
  load(source: string, dependencies: Record<string, string> = {}, entry = 'main', realm = this.realm) {
    setSurroundingAgent(this.agent);
    const sources: Record<string, string> = { './reactivity.js': fixture('reactivity.js.txt'), ...dependencies, [entry]: source };
    const modules = new Map<string, ReturnType<ManagedRealm['compileModule']>>();
    const compile = (key: string) => {
      const cached = modules.get(key);
      if (cached) return cached;
      if (!Object.hasOwn(sources, key)) throw new Error('Unexpected host request for ' + key);
      const compiled = realm.compileModule(sources[key], { specifier: key });
      modules.set(key, compiled);
      return compiled;
    };
    this.agent.hostDefinedOptions.hostHooks ??= {};
    this.agent.hostDefinedOptions.hostHooks.HostLoadImportedModule = (referrer, request, _options, payload) => {
      FinishLoadingImportedModule(referrer, request, payload, compile(request.Specifier));
    };
    const main = compile(entry);
    if (main.Type === 'throw') throw new Error((main.Value as { HostDefinedMessageString?: string }).HostDefinedMessageString ?? String(main.Value));
    let complete = false;
    let error;
    // Keep the embedding context until evaluateModule returns. Its automatic
    // runOnce then leaves bootstrap and application jobs for our manual loop.
    const pop = realm.pushTopContext();
    try {
      realm.evaluateModule(main.Value, undefined, (outcome) => {
        const c = EnsureCompletion(outcome);
        complete = true;
        if (c.Type === 'throw') error = c.Value;
        else if (c.Value.PromiseState === 'rejected') error = c.Value.PromiseResult;
        else if (c.Value.PromiseState !== 'fulfilled') throw new Error('Unsettled module');
      });
    } finally {
      pop?.();
    }
    for (let i = 0; !complete && i < 1000 && this.step(); i += 1) { /* stop before delivery */ }
    if (!complete) throw new Error('No module completion');
    if (error) throw new Error((error as { HostDefinedMessageString?: string }).HostDefinedMessageString ?? String(error));
    return this;
  }

  command(source: string) {
    const c = this.evaluate(source);
    if (c.Type === 'throw') throw new Error(String(c.Value) + ' in ' + source);
  }

  sample(expression = 'out'): unknown {
    const c = this.evaluate('JSON.stringify(' + expression + ');');
    if (c.Type === 'throw') throw new Error(String(c.Value) + ' in ' + expression);
    return JSON.parse((c.Value as { stringValue(): string }).stringValue());
  }

  step(): boolean {
    const job = this.agent.jobQueue.shift();
    if (!job) return false;
    runJobOn(this.agent, job);
    return true;
  }

  drain(limit = 1000) {
    for (let i = 0; i < limit; i += 1) if (!this.step()) return;
    if (this.agent.jobQueue.length) throw new Error('Job limit exceeded');
  }

  private invoke(callback: Callback) {
    try {
      callback();
    } catch (error) {
      this.errors.push(error);
    }
  }

  clock() {
    return this.now;
  }

  after(delay: number, callback: Callback) {
    if (!Number.isFinite(delay) || delay < 0) throw new RangeError();
    const timer = () => callback();
    this.timers.set(timer, this.now + delay);
    return () => this.timers.delete(timer);
  }

  // One wake per due timer. Reentrant registrations wait for the next tick.
  tick(delta: number) {
    if (!Number.isFinite(delta) || delta < 0) throw new RangeError();
    this.now += delta;
    const due = [...this.timers].filter(([, time]) => time <= this.now).sort((a, b) => a[1] - b[1]);
    for (const [timer] of due) if (this.timers.delete(timer)) this.invoke(timer);
  }

  listen(channel: string, listener: Listener, onConnect?: Callback) {
    const listeners = this.feeds.get(channel) ?? new Set<Listener>();
    const entry = (text: string) => listener(text);
    listeners.add(entry);
    this.feeds.set(channel, listeners);
    this.counters.edges += 1;
    if (onConnect) this.invoke(onConnect);
    return () => {
      if (!listeners.delete(entry)) return;
      if (!listeners.size) this.feeds.delete(channel);
      this.counters.edges -= 1;
      this.counters.disposals += 1;
    };
  }

  message(channel: string, text: string) {
    const listeners = this.feeds.get(channel);
    if (!listeners) return;
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) this.invoke(() => listener(text));
    }
  }

  enqueue(callback: Callback) {
    this.counters.retained += 1;
    const id = this.nextReply++;
    this.replies.set(id, callback);
    return id;
  }

  reply(id = this.replies.keys().next().value) {
    if (id === undefined) throw new RangeError();
    const callback = this.replies.get(id);
    if (!callback) throw new RangeError();
    this.replies.delete(id);
    this.counters.retained -= 1;
    this.invoke(callback);
  }

  // Count host-side extraction only. Engine reads need their own hooks once
  // collection exists. A virtual source lets us exercise large offsets now.
  page<T>(length: number, start: number, width: number, read: (index: number) => T): T[] {
    if (![length, start, width].every((n) => Number.isSafeInteger(n) && n >= 0)) throw new RangeError();
    const rows: T[] = [];
    for (let i = start; i < length && rows.length < width; i += 1) {
      this.counters.reads += 1;
      rows.push(read(i));
      this.counters.rows += 1;
    }
    return rows;
  }

  retire() {
    this.pending = undefined;
  }

  permit(allowed: boolean) {
    this.allowed = allowed;
    if (!allowed) this.retire();
  }

  // A request is local to this owner and one revision. Invalidate it before
  // publication, including when the callback synchronously opens another one.
  request() {
    if (!this.allowed) throw new Error('Permission denied');
    this.counters.requests += 1;
    const ticket = {};
    this.pending = ticket;
    return (accept: Callback) => {
      if (!this.allowed || ticket !== this.pending) return false;
      this.pending = undefined;
      this.invoke(accept);
      return true;
    };
  }
}

export function mount(body: string, setup = '') {
  const host = new TestHost();
  host.command('globalThis.out = []; globalThis.host = {};' + setup);
  return host.load('import { memo, effect, Changes, isCycle, view } from "std:reactivity";\n' + body);
}

import { historyMethod } from './history.mts';
import { Reader, type Fact } from './graph.mts';
import { Query, sameRow, type Rows } from './queries.mts';
import { begin, collecting, end, refused, sharedDomain } from './collector.mts';
import { scheduler } from './scheduler.mts';
import {
  Call, CreateBuiltinFunction, DefinePropertyOrThrow, Descriptor, EnsureCompletion, IsCallable,
  OrdinaryObjectCreate, SameValue, Throw, Value, X, type GCMarker, type ObjectValue, type PlainEvaluator,
  type ValueEvaluator, type NativeSteps, surroundingAgent,
} from '#self';

function method(target: ObjectValue, name: string, arity: number, steps: NativeSteps) {
  const fn = CreateBuiltinFunction(steps, arity, name, []);
  X(DefinePropertyOrThrow(target, Value(name), Descriptor({ Value: fn, Configurable: Value.false, Writable: Value.false })));
}

function invalid() {
  return Throw.TypeError('$1', Value('Invalid reactive callback or argument count'));
}

function* release(fn: Value): PlainEvaluator {
  const result = EnsureCompletion(yield* Call(fn, Value.undefined));
  if (result.Type === 'throw') scheduler().report(result.Value);
}

class Scope {
  closed = false;
  private releases: Value[] = [];
  readonly handle = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));

  constructor() {
    const run = this;
    const get = CreateBuiltinFunction(() => Value(run.closed), 0, 'get closed', []);
    X(DefinePropertyOrThrow(run.handle, Value('closed'), Descriptor({ Getter: get, Configurable: Value.false })));
    method(run.handle, 'defer', 1, function* defer(args): ValueEvaluator {
      if (collecting()) return refused();
      if (args.length !== 1 || !IsCallable(args[0]!)) return invalid();
      if (run.closed) yield* release(args[0]!);
      else run.releases.push(args[0]!);
      return Value.undefined;
    });
  }

  mark(m: GCMarker) {
    m(this.handle);
    this.releases.forEach(m);
  }

  * close(): PlainEvaluator {
    if (this.closed) return;
    this.closed = true;
    const pending = this.releases;
    this.releases = [];
    while (pending.length) yield* release(pending.pop()!);
  }
}

class Effect extends Reader {
  readonly realm = surroundingAgent.currentRealmRecord;
  readonly agent = surroundingAgent;
  active = true;
  private readonly selector: Value;
  private readonly sink: Value;
  private readonly scoped: boolean;
  private run?: Scope;
  private baseline?: Value;
  private candidate?: Value;
  private failure?: Value;

  constructor(selector: Value, sink: Value, scoped: boolean) {
    super();
    this.selector = selector;
    this.sink = sink;
    this.scoped = scoped;
  }

  mark(m: GCMarker) {
    m(this.realm);
    this.inputs.forEach((_, input) => m(input));
    m(this.selector);
    m(this.sink);
    m(this.candidate);
    m(this.failure);
    m(this.baseline);
    this.run?.mark(m);
  }

  // Validate stale sequence dependencies before executing arbitrary selector
  // code. This preserves ordinary SameValue delivery (even for a selector
  // allocating fresh objects) when the projected sequence never changed.
  private readonly changed = new Set<Fact>();
  private readonly accepted = new Map<Query, Rows>();
  private settled = false;

  override notified(input: Fact) {
    this.changed.add(input);
  }

  private * unchanged(): PlainEvaluator<boolean> {
    if (!this.settled || !this.changed.size) return false;
    // Check every cause first. An independent control can switch away
    // from a failing query and must be allowed to do so without a pull.
    const queries: Query[] = [];
    for (const fact of this.changed) {
      if (!(fact instanceof Query) || !this.accepted.has(fact)) return false;
      queries.push(fact);
    }
    for (const query of queries) {
      const before = this.accepted.get(query)!;
      const outcome = EnsureCompletion(yield* query.pull());
      if (outcome.Type === 'throw') return false;
      const { rows } = outcome.Value;
      if (rows.length !== before.length || !before.every((row, i) => sameRow(row, rows[i]))) return false;
    }
    return true;
  }

  override invalidate() {
    super.invalidate();
    this.candidate = undefined;
    this.failure = undefined;
    if (this.active) scheduler().enqueue(this);
  }

  * select(): PlainEvaluator {
    if (sharedDomain()) {
      this.candidate = undefined;
      yield* this.stop();
      scheduler().report(refused().Value);
      return;
    }
    const unchanged = yield* this.unchanged();
    this.changed.clear();
    if (unchanged === true) {
      this.stale = false;
      return;
    }
    this.settled = false;
    this.accepted.clear();
    const saved = begin(this);
    try {
      const result = EnsureCompletion(yield* Call(this.selector, Value.undefined));
      if (result.Type === 'throw') this.failure = result.Value;
      else if (result.Value.type === 'Object' && 'PromiseState' in result.Value) this.failure = refused().Value;
      else this.candidate = result.Value;
    } finally {
      end(this, saved);
    }
    for (const fact of this.inputs.keys()) {
      if (fact instanceof Query && fact.accepted) this.accepted.set(fact, fact.accepted);
    }
  }

  private * retire(): PlainEvaluator {
    const old = this.run;
    this.run = undefined;
    this.baseline = undefined;
    if (old) yield* old.close();
  }

  * deliver(): PlainEvaluator {
    const chosen = this.candidate;
    this.candidate = undefined;
    if (this.failure !== undefined) {
      scheduler().report(this.failure);
      this.failure = undefined;
      yield* this.retire();
      return;
    }
    if (chosen === undefined) return;
    if (this.baseline !== undefined && SameValue(this.baseline, chosen)) {
      this.settled = true;
      return;
    }
    if (this.scoped) {
      yield* this.retire();
      if (!this.active || this.stale) return;
      this.run = new Scope();
    }
    const args = this.run ? [chosen, this.run.handle] : [chosen];
    const result = EnsureCompletion(yield* Call(this.sink, Value.undefined, args));
    if (result.Type === 'throw') {
      scheduler().report(result.Value);
      if (this.scoped) yield* this.retire();
    } else if (this.active) {
      this.baseline = chosen;
      this.settled = true;
    }
  }

  * stop(): ValueEvaluator {
    if (collecting() || this.agent !== surroundingAgent) return refused();
    if (this.active) {
      this.active = false;
      scheduler().owners.delete(this);
      scheduler().pending.delete(this);
      this.detach();
      this.changed.clear();
      this.accepted.clear();
      this.candidate = undefined;
      this.failure = undefined;
      yield* this.retire();
    }
    return Value.undefined;
  }
}

function register(scoped: boolean): NativeSteps {
  return (args) => {
    if (collecting() || sharedDomain()) return refused();
    if (args.length !== 2 || !IsCallable(args[0]!) || !IsCallable(args[1]!)) return invalid();
    let owner: Effect | undefined = new Effect(args[0]!, args[1]!, scoped);
    scheduler().owners.add(owner);
    scheduler().enqueue(owner);
    return CreateBuiltinFunction(() => {
      if (!owner) return Value.undefined;
      if (collecting() || owner.agent !== surroundingAgent) return refused();
      const current = owner;
      owner = undefined;
      return current.stop();
    }, 0, 'stop', []);
  };
}

export function createEffects() {
  const effect = CreateBuiltinFunction(register(false), 2, 'effect', []);
  method(effect, 'scoped', 2, register(true));
  const changes = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
  method(changes, 'open', 1, historyMethod(false));
  method(changes, 'observe', 2, historyMethod(true));
  method(changes, 'group', 1, function* group(args): ValueEvaluator {
    if (collecting()) return refused();
    if (args.length !== 1 || !IsCallable(args[0]!)) return invalid();
    const queue = scheduler();
    queue.enter();
    try {
      return yield* Call(args[0]!, Value.undefined);
    } finally {
      queue.leave();
    }
  });
  return { effect, changes };
}

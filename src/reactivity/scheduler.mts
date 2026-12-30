import { reportJobError } from '../host-defined/job-queue.mts';
import { beginHistoryGroup, endHistoryGroup, markHistory, shareHistory } from './history.mts';
import { markShared } from './collector.mts';
import { type Reader } from './graph.mts';
import { type Agent, ExecutionContext, type GCMarker, HostEnqueuePromiseJob, type PlainEvaluator, type Realm, surroundingAgent, type Value } from '#self';

export interface Subscription extends Reader {
  realm: Realm;
  active: boolean;
  select(): PlainEvaluator;
  deliver(): PlainEvaluator;
  mark(m: GCMarker): void;
}

// One checkpoint per agent. Run the owner-specific parts of a job in
// its own realm, including validation, setup, cleanup and error creation.
function* visit(owner: Subscription, phase: 'select' | 'deliver'): PlainEvaluator {
  if (owner.realm === surroundingAgent.currentRealmRecord) return yield* owner[phase]();
  const context = new ExecutionContext();
  context.Realm = owner.realm;
  surroundingAgent.executionContextStack.push(context);
  try {
    return yield* owner[phase]();
  } finally {
    surroundingAgent.executionContextStack.pop(context);
  }
}

export class Scheduler {
  readonly owners = new Set<Subscription>();
  readonly pending = new Set<Subscription>();
  private readonly errors: Value[] = [];
  private depth = 0;
  private scheduled = false;
  private draining = false;

  mark(m: GCMarker) {
    this.owners.forEach((owner) => owner.mark(m));
    this.errors.forEach(m);
  }

  enter() {
    if (!this.depth) beginHistoryGroup();
    this.depth += 1;
  }

  leave() {
    this.depth -= 1;
    if (!this.depth) endHistoryGroup();
    this.request();
  }

  enqueue(owner: Subscription) {
    this.pending.add(owner);
    this.request();
  }

  report(error: Value) {
    this.errors.push(error);
    this.request();
  }

  private request() {
    if (this.depth || this.scheduled || this.draining || (!this.pending.size && !this.errors.length)) return;
    if (surroundingAgent.debugger_isPreviewing || surroundingAgent.threadClosed) return;
    this.scheduled = true;
    const first = this.pending.values().next().value;
    HostEnqueuePromiseJob(() => this.flush(), first?.realm ?? surroundingAgent.currentRealmRecord);
  }

  private * flush(): PlainEvaluator {
    this.scheduled = false;
    if (this.draining || this.depth) return;
    this.draining = true;
    try {
      // A write by an earlier sink can invalidate any staged selection. Do
      // another pass in a new job, never recursively during a user callback.
      const batch = [...this.pending];
      this.pending.clear();
      for (const owner of batch) if (owner.active) yield* visit(owner, 'select');
      for (const owner of batch) if (owner.active && !owner.stale) yield* visit(owner, 'deliver');
      const errors = this.errors.splice(0);
      for (const error of errors) {
        reportJobError(surroundingAgent, error);
      }
    } finally {
      this.draining = false;
      this.request();
    }
  }
}

const queues = new WeakMap<Agent, Scheduler>();
export function scheduler() {
  let queue = queues.get(surroundingAgent);
  if (!queue) {
    queue = new Scheduler();
    queues.set(surroundingAgent, queue);
  }
  return queue;
}

export function markScheduler(agent: Agent, m: GCMarker) {
  markHistory(agent, m);
  queues.get(agent)?.mark(m);
}

// Retire active runs through normal delivery. Crossing the boundary cannot
// revive a cached outcome, even if the worker has exited by the next pull.
export function shareDomain(main: Agent, worker: Agent) {
  shareHistory(main);
  shareHistory(worker);
  markShared(main);
  markShared(worker);
  const queue = queues.get(main);
  if (queue) {
    for (const owner of queue.owners) {
      owner.stale = true;
      queue.enqueue(owner);
    }
  }
}

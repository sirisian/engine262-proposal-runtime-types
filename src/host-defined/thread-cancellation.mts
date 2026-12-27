import { OnAbort, type AbortSignalObject } from '../intrinsics/AbortController.mts';
import {
  HostEnqueuePromiseJob, RunSuspendedContext, ThrowCompletion, surroundingAgent,
  type Agent, type ExecutionContext, type PromiseObject, type PlainEvaluator, type Value,
} from '#self';

// The reaction pair belongs to one Await. A promise may also be observed
// by unrelated code, including another agent with its own cancellation.
class Suspension {
  readonly result: PromiseObject | undefined;

  private reactions?: readonly [Value, Value];

  private abrupt?: ThrowCompletion;

  constructor(
    private readonly pending: Set<Suspension>,
    private readonly context: ExecutionContext,
    readonly input: PromiseObject,
  ) {
    const generator = context.Generator;
    this.result = generator && 'AsyncGeneratorQueue' in generator
      ? generator.AsyncGeneratorQueue[0]?.Capability.Promise : context.promiseCapability?.Promise;
  }

  attach(fulfilled: Value, rejected: Value): void {
    this.reactions = [fulfilled, rejected];
  }

  detach(batch: Map<PromiseObject, Set<Value>>): void {
    if (this.input.PromiseState !== 'pending' || !this.reactions) return;
    let handlers = batch.get(this.input);
    if (!handlers) {
      handlers = new Set();
      batch.set(this.input, handlers);
    }
    for (const reaction of this.reactions) handlers.add(reaction);
  }

  resume(): ThrowCompletion | undefined {
    this.pending.delete(this);
    return this.abrupt;
  }

  interrupt(agent: Agent, reason: Value, batch: Map<PromiseObject, Set<Value>>): void {
    this.abrupt = ThrowCompletion(reason);
    // Settlement has already posted the unique reaction. It will resume
    // with this abrupt completion in its existing place in the queue.
    if (this.input.PromiseState !== 'pending') {
      return;
    }
    this.detach(batch);
    const suspension = this;
    const { context } = this;
    HostEnqueuePromiseJob(function* abortAwait(): PlainEvaluator {
      yield* RunSuspendedContext(context, { resume: 'await', value: suspension.resume()! });
    }, context.Realm, agent);
  }
}

// Compact each input's lists once, even for many siblings sharing an input.
// Preserve the order and handled status of unrelated observers.
function unlinkReactions(batch: Map<PromiseObject, Set<Value>>): void {
  for (const [promise, handlers] of batch) {
    for (const list of [promise.PromiseFulfillReactions!, promise.PromiseRejectReactions!]) {
      let remaining = 0;
      for (const reaction of list) {
        if (!reaction.Handler || !handlers.has(reaction.Handler.Callback)) {
          list[remaining] = reaction;
          remaining += 1;
        }
      }
      list.length = remaining;
    }
  }
}

/** #sec-thread-cancellation. Only a worker with a signal needs these records. */
export class ThreadCancellation {
  private readonly pending = new Set<Suspension>();

  // A native resolving function can forward an async result without an
  // explicit Await. Only follow actual intrinsic adoption on this worker.
  private readonly adoptions = new WeakMap<PromiseObject, PromiseObject>();

  // The result promise identifies a body or the current generator request.
  // Its settlement can be much later than the end of the interrupted body.
  private unwinding?: Set<PromiseObject>;

  get isUnwinding(): boolean {
    return !!this.unwinding?.size;
  }

  complete(result: PromiseObject): void {
    this.unwinding?.delete(result);
  }

  private readonly unsubscribe: () => void;

  private closed = false;

  private requested = false;

  constructor(
    private readonly agent: Agent,
    private readonly signal: AbortSignalObject,
    private readonly abandon: () => void,
  ) {
    this.unsubscribe = OnAbort(signal, () => {
      this.requested = true;
      if (surroundingAgent !== agent) {
        this.checkpoint();
      }
    });
  }

  adopt(result: PromiseObject, input: PromiseObject): void {
    this.adoptions.set(result, input);
  }

  suspend(context: ExecutionContext, promise: PromiseObject): Suspension | undefined {
    if (this.agent.threadAbortDelivered) {
      return undefined;
    }
    const suspension = new Suspension(this.pending, context, promise);
    this.pending.add(suspension);
    return suspension;
  }

  checkpoint(): void {
    if (!this.requested || this.closed) {
      return;
    }
    this.requested = false;
    const { agent } = this;
    // Once the result is recorded, an abort can still wake pending waits.
    // It cannot replace that result or discard the rest of the queue.
    if (!agent.threadOnDrain && this.pending.size === 0 && !agent.threadPendingWaits && !agent.threadAbortDelivered) {
      this.abandon();
      return;
    }
    // A direct caller awaits the completion of the inner async body,
    // including any catch, disposal or asynchronous finally in that body.
    const producers = new Map<PromiseObject, Suspension>();
    for (const wait of this.pending) {
      if (wait.result) producers.set(wait.result, wait);
    }
    // Interruption can reach several independent bodies. A combinator can
    // settle before a branch finishes its asynchronous cleanup. Keep each
    // body alive through return, throw or completion of this request only.
    this.unwinding = new Set(producers.keys());
    agent.threadAbortDelivered = true;
    const visited = new Set<Suspension>();
    const batch = new Map<PromiseObject, Set<Value>>();
    for (const start of this.pending) {
      const path = new Set<Suspension>();
      let wait = start;
      while (!visited.has(wait)) {
        visited.add(wait);
        path.add(wait);
        let input = wait.input;
        const forwarded = new Set<PromiseObject>();
        while (input.PromiseState === 'pending' && !forwarded.has(input)) {
          const source = this.adoptions.get(input);
          if (!source) break;
          forwarded.add(input);
          input = source;
        }
        if (agent.threadWaitingOn?.has(input)) break;
        const child = producers.get(input);
        if (!child || path.has(child)) {
          wait.interrupt(agent, this.signal.AbortSignalReason, batch);
          break;
        }
        wait = child;
      }
    }
    unlinkReactions(batch);
  }

  close(): void {
    this.closed = true;
    this.unsubscribe();
    const batch = new Map<PromiseObject, Set<Value>>();
    for (const wait of this.pending) wait.detach(batch);
    unlinkReactions(batch);
    this.pending.clear();
    this.unwinding = undefined;
  }
}

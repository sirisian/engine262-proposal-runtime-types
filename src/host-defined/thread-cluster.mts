import { shareDomain } from '../reactivity/scheduler.mts';
import { reportJobError } from './job-queue.mts';
import {
  Agent,
  Assert,
  ExecutionContext,
  HostEnqueuePromiseJob,
  type Job,
  type PlainEvaluator,
  type Realm,
  runSingleJobInQueue,
  setSurroundingAgent,
  surroundingAgent,
  type Value,
} from '#self';

/**
 * #sec-threading-scheduling. A child result or an atomic notification has
 * already been decided. Its promise can have observers on other agents.
 * Only the internal settlement can move if this queue closes or is abandoned.
 */
export function enqueueThreadSettlement(target: Agent, realm: Realm, settle: () => void): void {
  const main = target.hostDefinedOptions.threadCluster?.mainAgent;
  const forward = main && main !== target ? () => HostEnqueuePromiseJob(settleJob, realm, main) : undefined;
  function* settleJob(): PlainEvaluator {
    if (forward) target.threadPendingSettlements?.delete(forward);
    settle();
  }
  if (forward) {
    if (target.threadClosed) {
      forward();
      return;
    }
    target.threadPendingSettlements ??= new Set();
    target.threadPendingSettlements.add(forward);
  }
  HostEnqueuePromiseJob(settleJob, realm, target);
}

/**
 * proposal-runtime-types #sec-threading-agent-cluster: the threads of one program
 * are the agents of one agent cluster that share a heap - one realm, one global
 * object, one already-executed module graph, one intern table. Nothing is copied
 * between them.
 *
 * This is a SIMULATED cluster. Agents take turns rather than running at once, and
 * a turn is one job, so an interleaving is deterministic and reproducible. What
 * that buys is the ability to test the rules that say WHERE something runs - which
 * agent's queue a promise reaction lands on, which agent a continuation resumes on
 * - since those rules are observable in a simulation and are the rules the
 * specification actually states. What it cannot test is anything whose content is
 * a race: a torn multi-field copy never happens here, because nothing interleaves
 * below a job boundary.
 */
export class ThreadCluster {
  /** The agent that evaluated the program. It is a thread like the others. */
  readonly mainAgent: Agent;

  /**
   * Whether this cluster drives itself from the main agent's job queue,
   * which is the case when no host configured one. A cluster the host owns is
   * driven by the host, and this is false.
   */
  selfDriven = false;

  pumpScheduled = false;

  #threads: Agent[] = [];

  // Slot zero is the main agent. Freeze the end of each pass so an
  // unbounded sequence of spawns cannot keep earlier agents from running.
  // Idle agents keep their place. Neither cursor holds an exited agent.
  #next = 0;
  #end = 0;

  readonly #order?: Agent[];

  constructor(mainAgent: Agent, { trace = false } = {}) {
    this.mainAgent = mainAgent;
    if (trace) this.#order = [];
  }

  /** Every agent of the cluster, main thread first, in creation order. */
  get agents(): readonly Agent[] {
    return [this.mainAgent, ...this.#threads];
  }

  addThread(agent: Agent): void {
    shareDomain(this.mainAgent, agent);
    agent.threadWaitWithdrawals = new Set();
    agent.threadUnusedGrants = new Map();
    this.#threads.push(agent);
  }

  removeThread(agent: Agent, realm?: Realm): void {
    const index = this.#threads.indexOf(agent);
    if (index < 0) return;
    this.#threads.splice(index, 1);
    // Compact both boundaries before withdrawal can cause another exit.
    const slot = index + 1;
    if (slot < this.#next) this.#next -= 1;
    if (slot < this.#end) this.#end -= 1;
    // Seal the queue before withdrawal can reject a promise with a local
    // reaction. Observers on other agents must still receive that rejection.
    agent.threadClosed = true;
    agent.threadOnDrain = undefined;
    agent.threadCancellation?.close();
    if (agent.threadWaitWithdrawals?.size) {
      // The last job has already popped its context. Withdrawal constructs
      // TypeErrors in the worker's realm and may enqueue foreign reactions.
      const context = new ExecutionContext();
      context.Realm = realm ?? surroundingAgent.currentRealmRecord;
      surroundingAgent.executionContextStack.push(context);
      try {
        agent.threadWaitWithdrawals.forEach((withdraw) => withdraw());
      } finally {
        surroundingAgent.executionContextStack.pop(context);
      }
    }
    agent.threadUnusedGrants?.forEach((release) => release());
    agent.threadUnusedGrants?.clear();
    // Forward outstanding internal publications before discarding this
    // agent. User reactions remain bound to the original agent.
    agent.threadPendingSettlements?.forEach((forward) => forward());
    agent.threadPendingSettlements?.clear();
  }

  /** Whether any agent of the cluster has a job waiting. */
  get hasWork(): boolean {
    return this.mainAgent.jobQueue.length > 0 || this.hasThreadWork;
  }

  /**
   * Run one job, on the agent whose turn it is. Round-robin over the agents that
   * have work, so a thread that is busy cannot starve one that is not, and the
   * order a job runs in is a function of the program rather than of the host.
   *
   * Returns false when no agent had work.
   */
  runOneJob(): boolean {
    return this.#runOneJob(true);
  }

  /** Whether any SPAWNED thread has a job waiting; the main agent is not one. */
  get hasThreadWork(): boolean {
    return this.#threads.some((a) => a.jobQueue.length > 0);
  }

  /**
   * Run one job of one spawned thread, round-robin, and answer whether there was
   * one. Distinct from runOneJob, which includes the main agent: a self-driven
   * cluster is pumped FROM the main agent's queue, so running the main agent's
   * own jobs here would re-enter it.
   */
  runOneThreadJob(): boolean {
    return this.#runOneJob(false);
  }

  #runOneJob(includeMain: boolean): boolean {
    // Finish the current pass, then try a complete pass. Advance before
    // dispatch, since running the job can remove this or another worker.
    for (let pass = 0; pass < 2; pass += 1) {
      if (pass === 1) {
        this.#next = 0;
        this.#end = this.#threads.length + 1;
      }
      if (!includeMain && this.#next === 0) this.#next = 1;
      while (this.#next < this.#end) {
        const slot = this.#next;
        this.#next += 1;
        const agent = slot === 0 ? this.mainAgent : this.#threads[slot - 1];
        if (agent.jobQueue.length === 0) continue;
        this.#order?.push(agent);
        const job = agent.jobQueue.shift()!;
        // Suspended code observes cancellation through its own resumption.
        // Only an idle agent with no delivery in progress abandons its queue.
        if (agent.threadAbortSignal?.AbortSignalAborted === true && agent.threadAbortDelivered !== true) {
          agent.jobQueue.clearForAbort?.();
        } else {
          runJobOn(agent, job);
        }
        return true;
      }
    }
    return false;
  }

  /**
   * Run jobs until every agent of the cluster is idle. `limit` bounds the run so a
   * program that schedules forever fails a test rather than hanging it.
   */
  runUntilIdle(limit = 100_000): void {
    let n = 0;
    while (this.hasWork) {
      n += 1;
      Assert(n <= limit);
      this.runOneJob();
    }
  }

  /** With { trace: true }, retain the agents in dispatch order for tests. */
  get executionOrder(): readonly Agent[] {
    return this.#order ?? [];
  }
}

/**
 * Run one job with `agent` installed as the surrounding agent, and restore
 * whatever was surrounding before. This is the whole of what a thread is here: an
 * agent holding its own execution context stack and its own queue, executed one
 * job at a time by whoever is driving.
 */
export function runJobOn(agent: Agent, job: Job): void {
  const previous = surroundingAgent;
  setSurroundingAgent(agent);
  try {
    runSingleJobInQueue(job, (error: Value) => {
      reportJobError(agent, error);
    }, () => {
      // A self-abort cannot tear down the job that is still registering its await.
      agent.threadCancellation?.checkpoint();
      // This is the single empty-queue check for both cluster drivers.
      // No marker job can sit ahead of work posted by an earlier reaction.
      if (agent.threadOnDrain && agent.jobQueue.length === 0 && !agent.threadCancellation?.isUnwinding) {
        agent.threadOnDrain();
      }
    });
  } finally {
    setSurroundingAgent(previous);
  }
}

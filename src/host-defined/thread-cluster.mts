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

  #order: Agent[] = [];

  constructor(mainAgent: Agent) {
    this.mainAgent = mainAgent;
  }

  /** Every agent of the cluster, main thread first, in creation order. */
  get agents(): readonly Agent[] {
    return [this.mainAgent, ...this.#threads];
  }

  addThread(agent: Agent): void {
    agent.threadWaitWithdrawals = new Set();
    agent.threadUnusedGrants = new Map();
    this.#threads.push(agent);
  }

  removeThread(agent: Agent, realm?: Realm): void {
    const index = this.#threads.indexOf(agent);
    if (index < 0) return;
    this.#threads.splice(index, 1);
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
    return this.agents.some((a) => a.jobQueue.length > 0);
  }

  /**
   * Run one job, on the agent whose turn it is. Round-robin over the agents that
   * have work, so a thread that is busy cannot starve one that is not, and the
   * order a job runs in is a function of the program rather than of the host.
   *
   * Returns false when no agent had work.
   */
  runOneJob(): boolean {
    const ready = this.agents.filter((a) => a.jobQueue.length > 0);
    if (ready.length === 0) {
      return false;
    }
    // Continue past whoever ran last, so the turn moves on even when the agent
    // that just ran queued more work for itself.
    const last = this.#order[this.#order.length - 1];
    const startAt = last === undefined ? 0 : (ready.indexOf(last) + 1) % ready.length;
    const agent = ready[startAt === -1 ? 0 : startAt];
    this.#order.push(agent);
    const job = agent.jobQueue.shift()!;
    // Suspended code observes cancellation through its own resumption.
    // Only an idle agent with no delivery in progress abandons its queue.
    if (agent.threadAbortSignal?.AbortSignalAborted === true && agent.threadAbortDelivered !== true) {
      agent.jobQueue.clearForAbort?.();
      return true;
    }
    runJobOn(agent, job);
    return true;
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
    const ready = this.#threads.filter((a) => a.jobQueue.length > 0);
    if (ready.length === 0) {
      return false;
    }
    const last = this.#order[this.#order.length - 1];
    const at = last === undefined ? 0 : Math.max(0, (ready.indexOf(last) + 1) % ready.length);
    const agent = ready[at];
    this.#order.push(agent);
    const job = agent.jobQueue.shift()!;
    if (agent.threadAbortSignal?.AbortSignalAborted === true && agent.threadAbortDelivered !== true) {
      agent.jobQueue.clearForAbort?.();
      return true;
    }
    runJobOn(agent, job);
    return true;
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

  /** The order jobs ran in, by agent, for a test that asserts on interleaving. */
  get executionOrder(): readonly Agent[] {
    return this.#order;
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
      agent.hostDefinedOptions.uncaughtExceptionTrackers?.forEach((tracker) => tracker(error));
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

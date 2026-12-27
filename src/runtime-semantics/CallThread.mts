import { ThreadCancellation } from '../host-defined/thread-cancellation.mts';
import { IsOfType, TypeNodeToTypeRecord } from '../type-system/runtime.mts';
import type { TypeRecord } from '../type-system/records.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { AnnotatedFunction } from '../abstract-ops/runtime-types.mts';
import { DispatchSignaturesOf } from '../abstract-ops/runtime-types.mts';
import { enqueueThreadSettlement, ThreadCluster } from '../host-defined/thread-cluster.mts';
import {
  AbortReasonOf, IsAborted, isAbortSignal, type AbortSignalObject,
} from '../intrinsics/AbortController.mts';
import {
  Agent,
  BasicJobQueue,
  AbruptCompletion,
  Call,
  EnsureCompletion,
  Get,
  HostEnqueuePromiseJob,
  IsCallable,
  FulfillPromise,
  NewPromiseCapability,
  ObjectValue,
  Q,
  Throw,
  ThrowCompletion,
  NormalCompletion,
  PromiseResolve,
  PerformPromiseThen,
  CreateBuiltinFunction,
  Value,
  X,
  isFunctionObject,
  setSurroundingAgent,
  surroundingAgent,
  type Arguments,
  type FunctionObject,
  type PlainEvaluator,
  type PromiseCapabilityRecord,
  type ValueCompletion,
  type ValueEvaluator,
} from '#self';

/**
 * proposal-runtime-types #sec-classifythreadarguments: decide whether the first
 * argument is the options bag or the first forwarded argument.
 *
 * The bag is recognized by the BRAND of the value it carries - an actual
 * AbortSignal under `signal` - and not by the shape of the object carrying it,
 * because a brand is the stronger evidence. A declared first parameter that admits
 * the object overrides the brand, which is the step no untyped resolution can
 * perform: this is the ambiguity untyped JavaScript cannot resolve and a type
 * annotation can. Argument count plays no part, since rest parameters and
 * overloads make a declared length useless for it.
 */
export function* ClassifyThreadArguments(func: FunctionObject, args: Arguments): PlainEvaluator<{ options: ObjectValue | undefined, callArgs: Arguments }> {
  const none = { options: undefined, callArgs: args };
  if (args.length === 0) {
    return none;
  }
  const first = args[0];
  if (!(first instanceof ObjectValue)) {
    return none;
  }
  if (Q(yield* FirstParameterAdmits(func, first))) {
    return none;
  }
  const rest = args.slice(1) as Arguments;
  const keys = X(first.OwnPropertyKeys());
  if (keys.length === 0) {
    // An explicit empty bag.
    return { options: first, callArgs: rest };
  }
  const signal = Q(yield* Get(first, Value('signal')));
  if (isAbortSignal(signal)) {
    return { options: first, callArgs: rest };
  }
  return none;
}

/**
 * proposal-runtime-types #sec-classifythreadarguments step 4: "If the declared
 * type of func has a signature whose first parameter admits first, return the
 * pair (~empty~, args)."
 *
 * This is the step no untyped resolution can perform, and the reason the bag rule
 * is stated the way it is. The brand test below is a heuristic - a good one, since
 * an object carrying a real AbortSignal under `signal` is an options bag in every
 * program not built to look like one - but a heuristic is all it can be without a
 * signature. Where there IS a signature, it is not a heuristic at all: a function
 * that declares its first parameter as admitting the object is asking for the
 * object, whatever the object carries, and no guess is needed or wanted.
 *
 * ANY signature suffices, not only a sole one. An overloaded callee is a callee
 * that can receive the object in at least one of its shapes, and forwarding it is
 * what the program meant. Overload resolution then picks among the shapes at the
 * call, which is its job and not this operation's.
 *
 * A parameter whose type cannot be resolved yet - a generic's unbound `T` - is
 * treated as not admitting rather than as admitting. Both answers are defensible;
 * this one keeps the bag reachable on a generic function, and a program that wants
 * the other reading annotates concretely.
 */
function* FirstParameterAdmits(func: FunctionObject, value: ObjectValue): PlainEvaluator<boolean> {
  for (const type of Q(yield* FirstParameterTypes(func))) {
    const admits = EnsureCompletion(yield* IsOfType(value, type));
    if (admits.Type === 'normal' && admits.Value === true) {
      return true;
    }
  }
  return false;
}

/** The resolvable declared types of the callee's first parameter, over every signature it has. */
function* FirstParameterTypes(func: FunctionObject): PlainEvaluator<TypeRecord[]> {
  const types: TypeRecord[] = [];
  // An overloaded function's signatures are resolved on first use, so they are
  // read through SignaturesOf rather than off the slot - #sec-classifythreadarguments
  // runs before any call has forced them. A method that adds to its base's set
  // has the base's arms it keeps as well, the ones a call resolves among.
  const overloaded = (func as unknown as { OverloadFunctions?: readonly Value[] }).OverloadFunctions !== undefined;
  if (overloaded) {
    const declared = Q(yield* DispatchSignaturesOf(func));
    for (const signature of declared) {
      const first = signature.Parameters[0];
      if (first !== undefined && first.Type.Kind !== 'parameter') {
        types.push(first.Type);
      }
    }
    return types;
  }
  const formals = (func as AnnotatedFunction).FormalParameters as readonly ParseNode[] | undefined;
  const first = formals?.[0] as { TypeAnnotation?: ParseNode.TypeAnnotation | null } | undefined;
  if (first?.TypeAnnotation) {
    // Resolved without propagating a failure, as soleSignatureParameterTypes does
    // and for the same reason: an unbound type parameter reports "T is not
    // defined", and that error must not escape an operation that is classifying
    // an argument rather than checking one.
    const attempted = EnsureCompletion(yield* TypeNodeToTypeRecord(first.TypeAnnotation.Type));
    if (attempted.Type === 'normal' && (attempted.Value as TypeRecord).Kind !== 'parameter') {
      types.push(attempted.Value as TypeRecord);
    }
  }
  return types;
}

/**
 * proposal-runtime-types #sec-createthread: create an agent of the surrounding
 * agent's cluster, call `func` on it, and return a promise for the result.
 *
 * The spawner creates the capability. SettleFromThread publishes the
 * result there while the spawner is live. Each observer still runs on the
 * agent where it attached its reaction (#sec-threading-scheduling).
 */
export function CreateThread(func: FunctionObject, args: Arguments, signal: AbortSignalObject | undefined): Value {
  const capability = X(NewPromiseCapability(surroundingAgent.currentRealmRecord.Intrinsics['%Promise%']));
  if (signal !== undefined && IsAborted(signal)) {
    X(Call(capability.Reject, Value.undefined, [AbortReasonOf(signal)]));
    return capability.Promise;
  }

  // #sec-threading-agent-cluster: every agent is an agent of a cluster, possibly
  // of one, so a host that has not configured a cluster is not a host without
  // threads - it is a host that has not been asked for one yet. Asserting here
  // made callThread crash the engine outright in any embedder that had not wired
  // a driver, which is every embedder but the tests.
  const cluster = GetOrCreateThreadCluster();

  const thread = new Agent({
    ...surroundingAgent.hostDefinedOptions,
    // A thread of a cluster whose embedder forbids blocking on the main thread
    // may still block; #sec-threading-agent-cluster leaves [[CanBlock]] to the
    // host, and permitting it on a spawned thread is the usual host choice.
    threadCluster: cluster,
    // The cluster drives this agent. Never share a host-supplied main
    // queue or let a second event loop take jobs past its checkpoints.
    jobQueue: new BasicJobQueue(),
    startEventLoop: false,
  });
  cluster.addThread(thread);

  // The call, adoption and any trailing jobs run on the worker.
  const realm = surroundingAgent.currentRealmRecord;
  const spawner = surroundingAgent;
  if (cluster.selfDriven) {
    // An abort or a later promise settlement can wake a completely idle
    // cluster. The driver belongs to its main agent, even for a nested spawn.
    thread.jobQueue.onNewJob.add(() => SchedulePump(cluster, realm));
  }
  const publish = (completion: ValueCompletion) => {
    cluster.removeThread(thread, realm);
    SettleFromThread(spawner, realm, capability, completion);
  };
  if (signal !== undefined) {
    thread.threadAbortSignal = signal;
    thread.threadWaitingOn = new WeakSet();
    thread.threadCancellation = new ThreadCancellation(thread, signal, () => {
      thread.jobQueue.clearForAbort?.();
      publish(ThrowCompletion(AbortReasonOf(signal)));
    });
  }
  const record = (completion: ValueCompletion) => {
    thread.threadOnDrain = () => publish(completion);
  };
  enqueueOn(thread, realm, function* threadBody(): PlainEvaluator {
    const result = EnsureCompletion(yield* Call(func, Value.undefined, args));
    if (result instanceof AbruptCompletion || !(result.Value instanceof ObjectValue)) {
      record(result);
      return;
    }
    if (result.Value === capability.Promise) {
      record(Throw.TypeError('Cannot resolve a promise $1 with itself', result.Value));
      return;
    }
    // Normalize once, on the worker. A preliminary Get of "then" would
    // run user code twice. PromiseResolve itself can throw on "constructor".
    const inner = EnsureCompletion(yield* PromiseResolve(realm.Intrinsics['%Promise%'] as ObjectValue, result.Value));
    if (inner instanceof AbruptCompletion) {
      record(inner);
      return;
    }
    const onSettled = (settle: (value: Value) => ValueCompletion) => CreateBuiltinFunction(function* reaction([value = Value.undefined]: Arguments): ValueEvaluator {
      record(settle(value));
      return Value.undefined;
    }, 1, Value(''), [], realm);
    PerformPromiseThen(inner.Value, onSettled(NormalCompletion), onSettled(ThrowCompletion));
  });

  return capability.Promise;
}

/**
 * The handle belongs to an intrinsic capability created by CreateThread.
 * The worker has already adopted its result. Resolving the handle again
 * could execute a getter on the spawner and change the recorded outcome.
 */
function SettleFromThread(spawner: Agent, realm: Agent['currentRealmRecord'], capability: PromiseCapabilityRecord, result: ValueCompletion): void {
  enqueueThreadSettlement(spawner, realm, () => {
    if (result instanceof AbruptCompletion) {
      X(Call(capability.Reject, Value.undefined, [result.Value]));
    } else {
      FulfillPromise(capability.Promise, EnsureCompletion(result).Value);
    }
  });
}

/**
 * The cluster the surrounding agent belongs to, created on first use.
 *
 * A cluster created here has no external driver - the tests drive theirs - so it
 * is pumped from the main agent's own job queue: each pump runs one job of
 * one thread and re-schedules itself while any thread still has work. The threads
 * are therefore interleaved by the host's existing event loop rather than by a
 * scheduler the host has to know about, and `callThread` works in an embedder
 * that has done nothing to enable it.
 */
function GetOrCreateThreadCluster(): ThreadCluster {
  const existing = surroundingAgent.hostDefinedOptions.threadCluster;
  if (existing !== undefined) {
    return existing;
  }
  const cluster = new ThreadCluster(surroundingAgent);
  cluster.selfDriven = true;
  surroundingAgent.hostDefinedOptions.threadCluster = cluster;
  return cluster;
}

/**
 * Keep a self-driven cluster moving on its main agent's queue. One job per
 * pump, so a thread cannot starve the agent that is pumping it, and no pump is
 * scheduled once every thread is idle.
 */
function SchedulePump(cluster: ThreadCluster, realm: Agent['currentRealmRecord']): void {
  if (cluster.pumpScheduled) {
    return;
  }
  cluster.pumpScheduled = true;
  HostEnqueuePromiseJob(function* pump(): PlainEvaluator {
    cluster.runOneThreadJob();
    cluster.pumpScheduled = false;
    if (cluster.hasThreadWork) {
      SchedulePump(cluster, realm);
    }
  }, realm, cluster.mainAgent);
}

function enqueueOn(agent: Agent, realm: ReturnType<() => Agent['currentRealmRecord']>, job: () => PlainEvaluator): void {
  const previous = surroundingAgent;
  setSurroundingAgent(agent);
  try {
    HostEnqueuePromiseJob(job, realm, agent);
  } finally {
    setSurroundingAgent(previous);
  }
}

/** proposal-runtime-types #sec-function.prototype.callthread */
export function* FunctionProto_callThread(args: Arguments, { thisValue }: { thisValue: Value }): ValueEvaluator {
  const func = thisValue;
  if (!IsCallable(func) || !isFunctionObject(func)) {
    return Throw.TypeError('$1 is not a function', func);
  }
  const { options, callArgs } = Q(yield* ClassifyThreadArguments(func, args));
  let signal: AbortSignalObject | undefined;
  if (options !== undefined) {
    const s = Q(yield* Get(options, Value('signal')));
    if (s !== Value.undefined) {
      if (!isAbortSignal(s)) {
        return Throw.TypeError('$1 is not assignable to $2', s, Value('AbortSignal'));
      }
      signal = s;
    }
  }
  return CreateThread(func, callArgs, signal);
}

import { ExcludeFromFragment } from '../type-system/fragment-library.mts';
import { NoDefaultValueError } from '../type-system/intern.mts';
import { DefaultValueOf } from '../type-system/runtime.mts';
import { RequireType } from '../abstract-ops/runtime-types.mts';
import type { TypeRecord } from '../type-system/records.mts';
import type { Realm } from '../execution-context/Realm.mts';
import { FulfillPromise } from '../abstract-ops/promise-operations.mts';
import { EnsureCompletion, AbruptCompletion } from '../completion.mts';
import { assignProps, bootstrapConstructor } from './bootstrap.mts';
import { OnAbort, type AbortSignalObject } from './AbortController.mts';
import {
  Assert,
  Call,
  CreateBuiltinFunction,
  HostEnqueuePromiseJob,
  NewPromiseCapability,
  ObjectValue,
  OrdinaryObjectCreate,
  Q,
  Throw,
  Value,
  X,
  surroundingAgent,
  wellKnownSymbols,
  type Agent,
  type Arguments,
  type FunctionCallContext,
  type PlainEvaluator,
  type PromiseCapabilityRecord,
  type ValueEvaluator,
} from '#self';

/**
 * proposal-runtime-types #sec-threading-synchronization.
 *
 * Atomics covers a single location. These three objects cover what it cannot: a
 * multi-field update, a shared collection, a handoff between threads.
 *
 * WHAT IS SIMULATED. An agent of the simulated cluster does not block - a job
 * runs to completion before the driver runs anything else - so the BLOCKING forms
 * cannot be honoured here and throw, as Atomics.wait does. The async forms are
 * what this engine can run, and they are what a thread whose embedder forbids
 * blocking has to use anyway. Recorded in the test file as a divergence of the
 * simulation rather than of the clause.
 */

interface LockHolding {
  readonly agent: Agent;
  release?: Value;
}

interface LockObject extends ObjectValue {
  LockOwner: LockHolding | undefined;
  LockWaiters: LockWaiter[];
}

interface LockWaiter {
  readonly lock: LockObject;
  readonly holding: LockHolding;
  readonly realm: Realm;
  readonly capability: PromiseCapabilityRecord;
  // A Condition restores the original holding, even on an abrupt wakeup.
  readonly condition?: ConditionObject;
  state: 'parked' | 'queued' | 'selected' | 'settled';
  abortReason?: Value;
  cancelAbort?: () => void;
  withdrawOnExit?: () => void;
}

interface ConditionObject extends ObjectValue {
  ConditionWaiters: LockWaiter[];
}

function isLock(value: Value): value is LockObject {
  return value instanceof ObjectValue && 'LockOwner' in value;
}

function isCondition(value: Value): value is ConditionObject {
  return value instanceof ObjectValue && 'ConditionWaiters' in value;
}

/**
 * #sec-threading-synchronization: the blocking forms throw where [[CanBlock]] is
 * false, "rather than quietly becoming their async counterparts: an operation
 * returning T on one thread and Promise.<T> on another would have a return type
 * that depends on which thread is running it".
 *
 * Here they throw unconditionally, the simulation having no blocking to offer.
 */
function refuseBlocking(name: string) {
  return Throw.TypeError('$1 is not assignable to $2', Value(name), Value('an agent that can block; use the async form'));
}

// -- Lock ----------------------------------------------------------------------

function* LockConstructor(_args: Arguments, { NewTarget }: FunctionCallContext): ValueEvaluator {
  if (NewTarget === Value.undefined) {
    return Throw.TypeError('$1 requires new', Value('Lock'));
  }
  const realm = surroundingAgent.currentRealmRecord;
  const lock = OrdinaryObjectCreate(realm.Intrinsics['%Lock.prototype%'], ['LockOwner', 'LockWaiters']) as unknown as LockObject;
  lock.LockOwner = undefined;
  lock.LockWaiters = [];
  return lock;
}

/**
 * #sec-lock-objects: "it is a TypeError exception for an agent to acquire a Lock
 * it already owns through hold or acquire". Those forms block, so the agent that
 * would have to release is the agent now parked - a certain deadlock, and the
 * owner is known because Condition.wait must check it anyway.
 */
function selfAcquireCheck(lock: LockObject) {
  if (lock.LockOwner?.agent === surroundingAgent) {
    return Throw.TypeError('$1 is not assignable to $2', Value('this Lock'), Value('a Lock the calling agent does not already own'));
  }
  return undefined;
}

function* Lock_hold(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  if (!isLock(thisValue)) {
    return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a Lock'));
  }
  const refused = selfAcquireCheck(thisValue);
  if (refused !== undefined) {
    return refused;
  }
  if (thisValue.LockOwner !== undefined || thisValue.LockWaiters.length !== 0) {
    return refuseBlocking('Lock.prototype.hold');
  }
  const callback = args[0] ?? Value.undefined;
  const holding = { agent: surroundingAgent };
  thisValue.LockOwner = holding;
  // "If callback returns an abrupt completion, the Lock is released and the
  // completion propagates, so the release has the force of a finally."
  const result = EnsureCompletion(yield* Call(callback, Value.undefined, []));
  if (thisValue.LockOwner === holding) {
    thisValue.LockOwner = undefined;
    grantNextWaiter(thisValue);
  }
  if (result instanceof AbruptCompletion) {
    return result;
  }
  // "returns what callback returned"
  return result.Value;
}

function* Lock_acquire(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  if (!isLock(thisValue)) {
    return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a Lock'));
  }
  const refused = selfAcquireCheck(thisValue);
  if (refused !== undefined) {
    return refused;
  }
  if (thisValue.LockOwner !== undefined || thisValue.LockWaiters.length !== 0) {
    return refuseBlocking('Lock.prototype.acquire');
  }
  const holding = { agent: surroundingAgent };
  thisValue.LockOwner = holding;
  return CreateLockGuard(thisValue, holding);
}

/**
 * #sec-lock.prototype.acquire: a lock guard, "an object with a [Symbol.dispose]
 * method that releases it", so `using guard = lock.acquire()` holds the Lock for
 * the enclosing block. Disposing twice is a TypeError, as releasing twice is.
 */
function CreateLockGuard(lock: LockObject, holding: LockHolding): ObjectValue {
  const realm = surroundingAgent.currentRealmRecord;
  const guard = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%'], []);
  let disposed = false;
  const dispose = CreateBuiltinFunction(function* disposeGuard(): ValueEvaluator {
    if (disposed) {
      return Throw.TypeError('$1 is not assignable to $2', Value('this lock guard'), Value('an undisposed lock guard'));
    }
    if (lock.LockOwner !== holding) {
      return Throw.TypeError('$1 is not assignable to $2', Value('this lock guard'), Value('an active holding'));
    }
    disposed = true;
    lock.LockOwner = undefined;
    grantNextWaiter(lock);
    return Value.undefined;
  } as never, 0, Value('[Symbol.dispose]'), [], realm);
  ExcludeFromFragment(dispose);
  X(guard.DefineOwnProperty(wellKnownSymbols.dispose, {
    Value: dispose,
    Writable: Value.true,
    Enumerable: Value.false,
    Configurable: Value.true,
  } as never));
  return guard;
}

function* Lock_asyncHold(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  if (!isLock(thisValue)) {
    return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a Lock'));
  }
  const realm = surroundingAgent.currentRealmRecord;
  const capability = X(NewPromiseCapability(realm.Intrinsics['%Promise%']));
  const waiter: LockWaiter = {
    lock: thisValue, holding: { agent: surroundingAgent }, realm, capability, state: 'queued',
  };
  thisValue.LockWaiters.push(waiter);
  registerWait(waiter);
  grantNextWaiter(thisValue);
  return capability.Promise;
}

function registerWait(waiter: LockWaiter): void {
  const { agent } = waiter.holding;
  if (agent.threadWaitWithdrawals !== undefined) {
    waiter.withdrawOnExit = () => {
      withdrawWait(waiter);
      const reason = Throw.TypeError('$1 is not assignable to $2', Value('an ended thread'), Value('a live Lock requester')).Value;
      X(Call(waiter.capability.Reject, Value.undefined, [reason]));
    };
    agent.threadWaitWithdrawals.add(waiter.withdrawOnExit);
  }
  const signal = agent.threadAbortSignal;
  if (signal === undefined) {
    return;
  }
  // Registration may deliver an already pending abort synchronously.
  agent.threadWaitingOn?.add(waiter.capability.Promise);
  agent.threadPendingWaits = (agent.threadPendingWaits ?? 0) + 1;
  waiter.cancelAbort = OnAbort(signal as unknown as AbortSignalObject, () => {
    if (waiter.state === 'settled') {
      return;
    }
    agent.threadAbortDelivered = true;
    if (waiter.condition !== undefined) {
      // Even an abrupt completion needs the original holding. If notify
      // already queued reacquisition, keep that single position in the queue.
      waiter.abortReason = signal.AbortSignalReason;
      if (waiter.state === 'parked') {
        unlinkWaiter(waiter.condition.ConditionWaiters, waiter);
        reacquire(waiter);
      }
      return;
    }
    withdrawWait(waiter);
    HostEnqueuePromiseJob(function* rejectJob(): PlainEvaluator {
      X(Call(waiter.capability.Reject, Value.undefined, [signal.AbortSignalReason]));
    }, waiter.realm, agent);
  });
}

function unlinkWaiter(queue: LockWaiter[], waiter: LockWaiter): void {
  const index = queue.indexOf(waiter);
  Assert(index !== -1);
  queue.splice(index, 1);
}

function finishWait(waiter: LockWaiter): void {
  const { agent } = waiter.holding;
  waiter.state = 'settled';
  waiter.cancelAbort?.();
  if (agent.threadAbortSignal !== undefined) {
    Assert(agent.threadPendingWaits !== undefined && agent.threadPendingWaits > 0);
    agent.threadWaitingOn?.delete(waiter.capability.Promise);
    agent.threadPendingWaits -= 1;
  }
  if (waiter.withdrawOnExit !== undefined) {
    agent.threadWaitWithdrawals!.delete(waiter.withdrawOnExit);
  }
}

function withdrawWait(waiter: LockWaiter): void {
  const { lock, condition } = waiter;
  if (condition !== undefined && waiter.state === 'parked') {
    unlinkWaiter(condition.ConditionWaiters, waiter);
  } else {
    unlinkWaiter(lock.LockWaiters, waiter);
  }
  finishWait(waiter);
  grantNextWaiter(lock);
}

function createRelease(lock: LockObject, holding: LockHolding, realm: Realm): Value {
  let released = false;
  const release = CreateBuiltinFunction(function* releaseFn(): ValueEvaluator {
    if (released || lock.LockOwner !== holding) {
      return Throw.TypeError('$1 is not assignable to $2', Value('this release function'), Value('an active holding'));
    }
    if (surroundingAgent !== holding.agent) {
      return Throw.TypeError('$1 is not assignable to $2', Value('this release function'), Value('the agent that received it'));
    }
    holding.agent.threadUnusedGrants?.delete(holding.release!);
    released = true;
    lock.LockOwner = undefined;
    grantNextWaiter(lock);
    return Value.undefined;
  } as never, 0, Value('release'), [], realm);
  ExcludeFromFragment(release);
  return release;
}

function grantNextWaiter(lock: LockObject): void {
  // A selected waiter stays at the head until its job runs. It reserves
  // the Lock without becoming an owner that can start a Condition wait.
  const next = lock.LockWaiters[0];
  if (lock.LockOwner !== undefined || next === undefined || next.state !== 'queued') {
    return;
  }
  next.state = 'selected';
  const { holding, realm, capability } = next;
  const { agent } = holding;
  HostEnqueuePromiseJob(function* grantJob(): PlainEvaluator {
    if (next.state !== 'selected') {
      return;
    }
    Assert(lock.LockOwner === undefined && lock.LockWaiters[0] === next);
    lock.LockWaiters.shift();
    finishWait(next);
    lock.LockOwner = holding;
    if (next.condition === undefined) {
      const release = createRelease(lock, holding, realm);
      holding.release = release;
      agent.threadUnusedGrants?.set(release, () => {
        if (lock.LockOwner === holding) {
          lock.LockOwner = undefined;
          grantNextWaiter(lock);
        }
      });
      // Direct fulfillment prevents a lookup of Function.prototype.then.
      FulfillPromise(capability.Promise, release);
    } else if (next.abortReason !== undefined) {
      X(Call(capability.Reject, Value.undefined, [next.abortReason]));
    } else {
      FulfillPromise(capability.Promise, Value.undefined);
    }
  }, realm, agent);
}

// -- Condition -----------------------------------------------------------------

function* ConditionConstructor(_args: Arguments, { NewTarget }: FunctionCallContext): ValueEvaluator {
  if (NewTarget === Value.undefined) {
    return Throw.TypeError('$1 requires new', Value('Condition'));
  }
  const realm = surroundingAgent.currentRealmRecord;
  const condition = OrdinaryObjectCreate(realm.Intrinsics['%Condition.prototype%'], ['ConditionWaiters']) as unknown as ConditionObject;
  condition.ConditionWaiters = [];
  return condition;
}

function* Condition_wait(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const checked = validateConditionCall(thisValue, args[0] ?? Value.undefined);
  if (checked === undefined) {
    return refuseBlocking('Condition.prototype.wait');
  }
  return checked;
}

/** Returns undefined when the call is well-formed, or the completion that refuses it. */
function validateConditionCall(thisValue: Value, lockValue: Value) {
  if (!isCondition(thisValue)) {
    return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a Condition'));
  }
  if (!isLock(lockValue)) {
    return Throw.TypeError('$1 is not assignable to $2', lockValue, Value('a Lock'));
  }
  // "It is a TypeError exception if lock is not a Lock owned by the surrounding
  // agent."
  if (lockValue.LockOwner?.agent !== surroundingAgent) {
    return Throw.TypeError('$1 is not assignable to $2', lockValue, Value('a Lock held by the calling agent'));
  }
  return undefined;
}

function* Condition_asyncWait(args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  const lockValue = args[0] ?? Value.undefined;
  if (!isCondition(thisValue)) {
    return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a Condition'));
  }
  if (!isLock(lockValue)) {
    return Throw.TypeError('$1 is not assignable to $2', lockValue, Value('a Lock'));
  }
  if (lockValue.LockOwner?.agent !== surroundingAgent) {
    return Throw.TypeError('$1 is not assignable to $2', lockValue, Value('a Lock held by the calling agent'));
  }
  const realm = surroundingAgent.currentRealmRecord;
  const capability = X(NewPromiseCapability(realm.Intrinsics['%Promise%']));
  const waiter: LockWaiter = {
    lock: lockValue, holding: lockValue.LockOwner, realm, capability, condition: thisValue, state: 'parked',
  };
  // Release and park in one step. A pending abort can then move this
  // exact waiter to the Lock queue without losing the original holding.
  if (waiter.holding.release !== undefined) {
    surroundingAgent.threadUnusedGrants?.delete(waiter.holding.release);
  }
  lockValue.LockOwner = undefined;
  thisValue.ConditionWaiters.push(waiter);
  registerWait(waiter);
  grantNextWaiter(lockValue);
  return capability.Promise;
}

function reacquire(waiter: LockWaiter): void {
  waiter.state = 'queued';
  waiter.lock.LockWaiters.push(waiter);
  grantNextWaiter(waiter.lock);
}

function* Condition_notify(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  if (!isCondition(thisValue)) {
    return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a Condition'));
  }
  const waiter = thisValue.ConditionWaiters.shift();
  if (waiter !== undefined) {
    reacquire(waiter);
    return Value(1);
  }
  return Value(0);
}

function* Condition_notifyAll(_args: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
  if (!isCondition(thisValue)) {
    return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a Condition'));
  }
  const waiters = thisValue.ConditionWaiters.splice(0);
  for (const waiter of waiters) {
    reacquire(waiter);
  }
  return Value(waiters.length);
}

// -- ThreadLocal ---------------------------------------------------------------

interface ThreadLocalObject extends ObjectValue {
  ThreadLocalStorage: WeakMap<Agent, Value>;
  ThreadLocalDefault: Value;
  /**
   * proposal-runtime-types #sec-threadlocal-objects: the _T_ of
   * `ThreadLocal.<`_T_`>`, kept so a write can be checked against it and an
   * unwritten read can answer DefaultValueOf(_T_). Absent for the untyped
   * `new ThreadLocal()` form, which has no _T_ to keep.
   */
  ThreadLocalType?: TypeRecord;
  /**
   * Whether [[ThreadLocalDefault]] is a value the TYPE gave, as against the
   * absence of one. `undefined` is a legitimate stored value and also what a
   * type with no default leaves behind, so the two cases cannot be told apart
   * by the default alone - and they answer an unwritten read differently.
   */
  ThreadLocalHasDefault?: boolean;
}

function isThreadLocal(value: Value): value is ThreadLocalObject {
  return value instanceof ObjectValue && 'ThreadLocalStorage' in value;
}

/** The type arguments a construction supplied, set by the NewExpression intercept. */
let pendingThreadLocalTypeArguments: readonly TypeRecord[] | undefined;

export function SetPendingThreadLocalTypeArguments(args: readonly TypeRecord[] | undefined): void {
  pendingThreadLocalTypeArguments = args;
}

function* ThreadLocalConstructor(args: Arguments, { NewTarget }: FunctionCallContext): ValueEvaluator {
  if (NewTarget === Value.undefined) {
    return Throw.TypeError('$1 requires new', Value('ThreadLocal'));
  }
  const realm = surroundingAgent.currentRealmRecord;
  // Taken and CLEARED first, as SoA's constructor does with its own: the channel
  // is module-level, so a construction that threw between the intercept setting
  // it and this reading it would otherwise leave a stale type for the next one.
  const typeArgs = pendingThreadLocalTypeArguments;
  pendingThreadLocalTypeArguments = undefined;
  const tl = OrdinaryObjectCreate(realm.Intrinsics['%ThreadLocal.prototype%'], ['ThreadLocalStorage', 'ThreadLocalDefault', 'ThreadLocalType']) as unknown as ThreadLocalObject;
  tl.ThreadLocalStorage = new WeakMap();
  tl.ThreadLocalType = typeArgs?.[0];
  // #sec-threadlocal-objects: "An agent that has not written the storage reads
  // DefaultValueOf(_T_)." An explicit initial value still wins where one is
  // given, which is what the untyped `new ThreadLocal(7)` form has always meant
  // and what the clause leaves alone.
  if (args[0] !== undefined) {
    tl.ThreadLocalDefault = args[0];
  } else if (tl.ThreadLocalType !== undefined) {
    const fromType = Q(yield* DefaultValueOf(tl.ThreadLocalType));
    // A type with NO default reads as `none` here. The declaration of such a
    // type is refused (#sec-defaultvalueof, and the rule that a declaration of
    // it needs an initializer), but the CONSTRUCTION is not the read: an agent
    // that writes before it reads uses the storage exactly as intended, so the
    // error belongs to the unwritten read rather than to this line.
    tl.ThreadLocalDefault = fromType === undefined ? Value.undefined : fromType as Value;
    tl.ThreadLocalHasDefault = fromType !== undefined;
  } else {
    tl.ThreadLocalDefault = Value.undefined;
  }
  return tl;
}

export function bootstrapSynchronization(realmRec: Realm) {
  const lockProto = OrdinaryObjectCreate(realmRec.Intrinsics['%Object.prototype%'], []);
  assignProps(realmRec, lockProto, [
    ['hold', Lock_hold as never, 1],
    ['acquire', Lock_acquire as never, 0],
    ['asyncHold', Lock_asyncHold as never, 0],
  ]);
  realmRec.Intrinsics['%Lock.prototype%'] = lockProto;
  realmRec.Intrinsics['%Lock%'] = bootstrapConstructor(realmRec, LockConstructor as never, 'Lock', 0, lockProto, []);

  const conditionProto = OrdinaryObjectCreate(realmRec.Intrinsics['%Object.prototype%'], []);
  assignProps(realmRec, conditionProto, [
    ['wait', Condition_wait as never, 1],
    ['asyncWait', Condition_asyncWait as never, 1],
    ['notify', Condition_notify as never, 0],
    ['notifyAll', Condition_notifyAll as never, 0],
  ]);
  realmRec.Intrinsics['%Condition.prototype%'] = conditionProto;
  realmRec.Intrinsics['%Condition%'] = bootstrapConstructor(realmRec, ConditionConstructor as never, 'Condition', 0, conditionProto, []);

  const threadLocalProto = OrdinaryObjectCreate(realmRec.Intrinsics['%Object.prototype%'], []);
  assignProps(realmRec, threadLocalProto, [
    ['value', [function* getValue(_a: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
      if (!isThreadLocal(thisValue)) {
        return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a ThreadLocal'));
      }
      // "reading its value reads the storage of the surrounding agent"
      const stored = thisValue.ThreadLocalStorage.get(surroundingAgent);
      if (stored !== undefined) {
        return stored;
      }
      // "An agent that has not written the storage reads DefaultValueOf(_T_)."
      // Where _T_ HAS no default there is nothing to hand back, and the read is
      // the error rather than the construction: an agent that writes before it
      // reads uses the storage exactly as intended, so refusing `new` would
      // refuse a program the clause permits.
      if (thisValue.ThreadLocalType !== undefined && thisValue.ThreadLocalHasDefault === false) {
        return NoDefaultValueError(thisValue.ThreadLocalType);
      }
      return thisValue.ThreadLocalDefault;
    } as never, function* setValue(a: Arguments, { thisValue }: FunctionCallContext): ValueEvaluator {
      if (!isThreadLocal(thisValue)) {
        return Throw.TypeError('$1 is not assignable to $2', thisValue, Value('a ThreadLocal'));
      }
      // The storage has a type, so a write crosses it: a propagated literal
      // converts and a value the type forbids is refused, exactly as a write to
      // a typed binding or an array element does. Without this a
      // `ThreadLocal.<uint32>` handed back a plain Number for what it stored.
      let written = a[0] ?? Value.undefined;
      if (thisValue.ThreadLocalType !== undefined) {
        written = Q(yield* RequireType(written, thisValue.ThreadLocalType));
      }
      thisValue.ThreadLocalStorage.set(surroundingAgent, written);
      return Value.undefined;
    } as never]],
  ]);
  realmRec.Intrinsics['%ThreadLocal.prototype%'] = threadLocalProto;
  realmRec.Intrinsics['%ThreadLocal%'] = bootstrapConstructor(realmRec, ThreadLocalConstructor as never, 'ThreadLocal', 1, threadLocalProto, []);
  Assert(realmRec.Intrinsics['%Lock%'] !== undefined);
}

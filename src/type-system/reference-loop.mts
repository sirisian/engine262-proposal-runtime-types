import type { ExecutionContext } from '../execution-context/ExecutionContext.mts';
import type { Agent } from '../execution-context/Agent.mts';

// One lease per dynamic loop, independent of element count. The running or
// suspended continuation owns release. Neither the storage nor its weak
// reverse links keep a discarded generator and its frame alive.
type Release = () => void;
type Lease = WeakRef<Release>;
const pins = new WeakMap<object, Set<Lease>>();
const loops = new WeakMap<ExecutionContext, Set<Release>>();
const discarded = new FinalizationRegistry<{ leases: Set<Lease>, lease: Lease }>(
  ({ leases, lease }) => leases.delete(lease),
);

export function PinReferenceLoop(owner: object, context: ExecutionContext): Release {
  let active = loops.get(context);
  if (!active) {
    active = new Set();
    loops.set(context, active);
  }
  let leases = pins.get(owner);
  if (!leases) {
    leases = new Set();
    pins.set(owner, leases);
  }
  const release = () => {
    if (!active.delete(release)) return;
    if (!active.size) loops.delete(context);
    leases.delete(lease);
    if (!leases.size) pins.delete(owner);
    discarded.unregister(lease);
  };
  const lease = new WeakRef(release);
  leases.add(lease);
  active.add(release);
  discarded.register(release, { leases, lease }, lease);
  return release;
}

export function IsLengthPinned(owner: object): boolean {
  const leases = pins.get(owner);
  if (!leases) return false;
  // Never depend on the timing of a finalizer. One live loop suffices.
  for (const lease of leases) {
    if (lease.deref()) return true;
    leases.delete(lease);
  }
  pins.delete(owner);
  return false;
}

// Only Await ties a suspended continuation to a worker's queue. A generator
// parked at yield can escape to another agent and must keep its own pins.
export function RegisterAwaitedLoops(context: ExecutionContext, agent: Agent): (() => void) | undefined {
  const exits = agent.threadWaitWithdrawals;
  if (!exits) return undefined;
  const active = loops.get(context);
  if (!active) return undefined;
  const pending = new WeakRef(active);
  const abandon = () => {
    exits.delete(abandon);
    pending.deref()?.forEach((release) => release());
  };
  exits.add(abandon);
  return () => exits.delete(abandon);
}

import { surroundingAgent, Throw, BigIntValue, JSStringValue, NumberValue, ObjectValue, Value } from '#self';
import type { PropertyKeyValue, Realm } from '#self';

/**
 * proposal-runtime-types #annex-evaluable-fragment, the LIBRARY half of the
 * fragment:
 *
 *   "A built-in is within the fragment when its result is determined by its
 *   arguments, it performs no observable mutation outside values the call
 *   created, and it depends on no host or ambient state."
 *
 * The syntactic half is `evaluable-fragment.mts` - the grammar less a rejection
 * list, decided by walking the parse tree. This half cannot be decided that way.
 * A name in the source is not the built-in it reaches: `Math.random`, a binding
 * holding it, and a computed member access all reach the same function, and a
 * denylist over source text sees only the first. So the rule is enforced where
 * the built-in is CALLED, which is also how C++ marks `constexpr` and Rust
 * `const fn` - the mark is on the function, never on the call syntax.
 *
 * The annex enumerates both sides and names its arbiter: "The conformance suite
 * fixes the exact enumeration." What is listed below is the annex's named
 * exclusions, so it is a denylist that GROWS - an impure built-in nobody has
 * named is accepted until someone names it.
 */

/**
 * The paths the annex excludes, as (intrinsic, property) pairs. An entry naming
 * no property excludes the intrinsic itself, for the ones reached by
 * construction rather than by call.
 */
const EXCLUDED: readonly (readonly [keyof Realm['Intrinsics'], string?])[] = [
  // "Excluded by the same rule: `Math.random` ..."
  ['%Math%', 'random'],
  // "... Date ...": the constructor, its own methods, and the reading methods of
  // its prototype. A Date is host state read as a value.
  ['%Date%'],
  ['%Date%', 'now'],
  ['%Date.prototype%', 'getTime'],
  ['%Date.prototype%', 'valueOf'],
  ['%Date.prototype%', 'toISOString'],
  ['%Date.prototype%', 'toString'],
  // "... every locale-sensitive method ..."
  ['%String.prototype%', 'toLocaleUpperCase'],
  ['%String.prototype%', 'toLocaleLowerCase'],
  ['%String.prototype%', 'localeCompare'],
  ['%Number.prototype%', 'toLocaleString'],
  ['%BigInt.prototype%', 'toLocaleString'],
  ['%Array.prototype%', 'toLocaleString'],
  ['%Object.prototype%', 'toLocaleString'],
  ['%Date.prototype%', 'toLocaleString'],
  ['%Date.prototype%', 'toLocaleDateString'],
  ['%Date.prototype%', 'toLocaleTimeString'],
  // "... Atomics and shared memory ..."
  ['%Atomics%', 'load'],
  ['%Atomics%', 'store'],
  ['%Atomics%', 'add'],
  ['%Atomics%', 'sub'],
  ['%Atomics%', 'and'],
  ['%Atomics%', 'or'],
  ['%Atomics%', 'xor'],
  ['%Atomics%', 'exchange'],
  ['%Atomics%', 'compareExchange'],
  ['%Atomics%', 'wait'],
  ['%Atomics%', 'waitAsync'],
  ['%Atomics%', 'notify'],
  ['%Atomics%', 'isLockFree'],
  ['%SharedArrayBuffer%'],
  // #sec-threading: construction, operations on existing objects, and
  // scheduling work on other agents are all outside the fragment.
  ['%Lock%'],
  ['%Lock.prototype%', 'hold'],
  ['%Lock.prototype%', 'acquire'],
  ['%Lock.prototype%', 'asyncHold'],
  ['%Condition%'],
  ['%Condition.prototype%', 'wait'],
  ['%Condition.prototype%', 'asyncWait'],
  ['%Condition.prototype%', 'notify'],
  ['%Condition.prototype%', 'notifyAll'],
  ['%ThreadLocal%'],
  ['%ThreadLocal.prototype%', 'value'],
  ['%Thread%', 'parallelFor'],
  ['%Thread%', 'parallelReduce'],
  ['%Function.prototype%', 'callThread'],
  // "... and weak references and finalization."
  ['%WeakRef%'],
  ['%FinalizationRegistry%'],
];

// Remember each original before program code can replace a property.
// Weak membership also recognizes a function passed between realms.
const excluded = new WeakSet<ObjectValue>();

/** A release or disposer is created for one holding, after bootstrap. */
export function ExcludeFromFragment(fn: ObjectValue): void {
  excluded.add(fn);
}

function rememberExcludedBuiltIns(realm: Realm): void {
  // Resolved from the realm's intrinsics rather than from its global object, so
  // a program that reassigns `Math` does not change what the rule decides.
  for (const [intrinsic, property] of EXCLUDED) {
    const holder = realm.Intrinsics[intrinsic];
    if (!(holder instanceof ObjectValue)) {
      continue;
    }
    if (property === undefined) {
      excluded.add(holder);
      continue;
    }
    // Reading the descriptor invokes neither half of ThreadLocal.value.
    const d = holder.properties.get(Value(property) as PropertyKeyValue);
    if (d) {
      for (const value of [d.Value, d.Getter, d.Setter]) {
        if (value instanceof ObjectValue) excluded.add(value);
      }
    }
  }
}

const threadingGlobals = new Map<string, keyof Realm['Intrinsics']>([
  ['Lock', '%Lock%'], ['Condition', '%Condition%'], ['ThreadLocal', '%ThreadLocal%'],
  ['Thread', '%Thread%'], ['Atomics', '%Atomics%'],
]);

/** Only after lexical resolution has ruled out a source binding. */
export function IsThreadingGlobal(name: string): boolean {
  const key = threadingGlobals.get(name);
  if (!key) return false;
  // The standalone parser's syntax check has no execution context. Its
  // environment is the standard set of globals for the enabled features.
  if (!surroundingAgent.hasRunningExecutionContext) return name === 'Atomics' || surroundingAgent.feature('runtime-types');
  const realm = surroundingAgent.currentRealmRecord;
  const id = Value(name);
  return !!realm.Intrinsics[key] && !realm.GlobalEnv.DeclarativeRecord.bindings.has(id)
    && realm.GlobalObject.properties.get(id)?.Value === realm.Intrinsics[key];
}

/**
 * The excluded built-in a global name, or a named member of it, holds in
 * _realm_ now, as the display the diagnostic names (`Math.random`, `Date`), or
 * undefined. The answer is by identity against the excluded intrinsics, as
 * IsExcludedFromFragment's is, so a replaced global or member answers for what
 * it now holds rather than for its name; the caller supplies the proof that the
 * program does not replace it before the reach is evaluated.
 */
export function ExcludedGlobalReach(realm: Realm, name: string, member?: string): string | undefined {
  if (realm.GlobalEnv.DeclarativeRecord.bindings.has(Value(name))) return undefined;
  const global = realm.GlobalObject.properties.get(Value(name) as PropertyKeyValue)?.Value;
  if (!(global instanceof ObjectValue)) {
    return undefined;
  }
  const target = member === undefined ? global : global.properties.get(Value(member) as PropertyKeyValue)?.Value;
  if (!(target instanceof ObjectValue) || !excluded.has(target)) {
    return undefined;
  }
  return member === undefined ? name : `${name}.${member}`;
}

/**
 * The scope the rule applies in: an expression the fragment restricts is being
 * evaluated.
 *
 * Its own counter rather than the budget's frame. `BeginTypeEvaluation` is
 * opened by three operations - InstantiateGenericAlias, ApplyMetaHook and the
 * pre-evaluation check pass - and the ordinary member-default path is not one of
 * them: instrumenting a plain `type S = { p?: any = Math.max(1, 2) }` shows the
 * fragment check running twice, once with a frame open and once without. A rule
 * keyed on that frame would have missed the site that runs without one.
 */
const fragmentDepths = new WeakMap<object, number>();

export function BeginFragmentEvaluation(): void {
  fragmentDepths.set(surroundingAgent, (fragmentDepths.get(surroundingAgent) ?? 0) + 1);
}

export function EndFragmentEvaluation(): void {
  fragmentDepths.set(surroundingAgent, Math.max(0, (fragmentDepths.get(surroundingAgent) ?? 0) - 1));
}

/** For synchronous evaluation, including expansion before the importer is parsed. */
export function WithFragmentEvaluation<T>(run: () => T): T {
  BeginFragmentEvaluation();
  try {
    return run();
  } finally {
    EndFragmentEvaluation();
  }
}

export function InFragmentEvaluation(): boolean {
  return (fragmentDepths.get(surroundingAgent) ?? 0) > 0;
}

/**
 * Whether `F` is a built-in the fragment excludes. False outside a fragment
 * evaluation, so an ordinary program's `Math.random()` is untouched - the rule
 * restricts what a type may be computed from, not what a program may do.
 */
export function IsExcludedFromFragment(F: ObjectValue): boolean {
  if (!InFragmentEvaluation()) {
    return false;
  }
  return excluded.has(F);
}

// An expansion can propagate this failure as a syntax error without treating
// a decorator's deliberate throw or a missing module as a library violation.
const exclusions = new WeakSet<ObjectValue>();

export function FragmentExclusionError(fn: ObjectValue) {
  const error = Throw.TypeError('$1 is outside the compile-time-evaluable fragment, so a type cannot be computed from it', fn);
  if (error.Value instanceof ObjectValue) exclusions.add(error.Value);
  return error;
}

export function IsFragmentExclusionError(value: unknown): boolean {
  return value instanceof ObjectValue && exclusions.has(value);
}

/**
 * #sec-fragment-library: the fragment's built-ins are the originals, "the pure
 * methods and functions of String, Number, BigInt, Math, Array, Object, and
 * JSON", captured here before program code can replace one. A call that
 * reaches a built-in's name and finds a replacement reaches outside the
 * fragment, which is the TypeError the fragment's evaluation raises
 * (#sec-enums), so a `where` clause's outcome never depends on the
 * replacement (#sec-generic-where).
 */
const FRAGMENT_HOLDERS = ['%String%', '%String.prototype%', '%Number%', '%Number.prototype%', '%BigInt%', '%BigInt.prototype%',
  '%Math%', '%Array%', '%Array.prototype%', '%Object%', '%Object.prototype%', '%JSON%'];
const originalsByRealm = new WeakMap<object, WeakMap<ObjectValue, Map<string, Value>>>();

export function RememberFragmentBuiltIns(realm: Realm): void {
  rememberExcludedBuiltIns(realm);
  const originals = new WeakMap<ObjectValue, Map<string, Value>>();
  for (const key of FRAGMENT_HOLDERS) {
    const holder = (realm.Intrinsics as unknown as Record<string, ObjectValue | undefined>)[key];
    if (!(holder instanceof ObjectValue)) {
      continue;
    }
    const members = new Map<string, Value>();
    for (const [name, descriptor] of holder.properties) {
      if (name instanceof JSStringValue && descriptor.Value instanceof ObjectValue) {
        members.set(name.stringValue(), descriptor.Value);
      }
    }
    originals.set(holder, members);
  }
  originalsByRealm.set(realm as unknown as object, originals);
}

/**
 * The name of the fragment built-in that `base`'s `key` reaches a replacement
 * of, or undefined: the property is found on one of the fragment's holders,
 * and the function found there is not the one captured for the realm.
 */
export function ReplacedFragmentReach(base: Value, key: Value, found: Value): string | undefined {
  if (!InFragmentEvaluation() || !(key instanceof JSStringValue)) {
    return undefined;
  }
  const realm = surroundingAgent.currentRealmRecord;
  const originals = realm && originalsByRealm.get(realm as unknown as object);
  if (!originals) {
    return undefined;
  }
  const intrinsics = realm.Intrinsics as unknown as Record<string, ObjectValue | undefined>;
  let holder: Value | undefined = base instanceof ObjectValue ? base
    : base instanceof JSStringValue ? intrinsics['%String.prototype%']
      : base instanceof NumberValue ? intrinsics['%Number.prototype%']
        : base instanceof BigIntValue ? intrinsics['%BigInt.prototype%'] : undefined;
  for (let depth = 0; holder instanceof ObjectValue && depth < 64; depth += 1) {
    if (holder.properties.has(key)) {
      const original = originals.get(holder)?.get(key.stringValue());
      return original !== undefined && original !== found ? key.stringValue() : undefined;
    }
    holder = (holder as unknown as { Prototype?: Value }).Prototype;
  }
  return undefined;
}

/** The original built-in captured for _realm_ under a holder intrinsic and a member name, whatever the program installs there later. */
export function OriginalFragmentFunction(realm: Realm, holderKey: string, name: string): Value | undefined {
  const holder = (realm.Intrinsics as unknown as Record<string, ObjectValue | undefined>)[holderKey];
  return holder ? originalsByRealm.get(realm as unknown as object)?.get(holder)?.get(name) : undefined;
}

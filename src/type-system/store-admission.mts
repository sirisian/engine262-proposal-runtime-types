import type { ValueEvaluator } from '../evaluator.mts';
import { RecheckPreparedValue } from '../abstract-ops/runtime-types.mts';
import { SameType } from './relations.mts';
import type { TypeRecord } from './records.mts';
import type { ConstructionSelections } from './result-dependencies.mts';
import { surroundingAgent, JSStringValue, RequireType, Q, type Value, type PropertyKeyValue, type PlainEvaluator } from '#self';

/** A closed numeric operand supplied to one intrinsic argument check. Computing
 * its representation cannot read a binding, invoke user code or admit it. */
export type NumericStoreInput = (target: TypeRecord) => ValueEvaluator;

/** Successful evidence belongs to one internal store continuation. It is never
 * attached to a value, descriptor, receiver or ambient execution context. */
export type StoreAdmission = Readonly<{
  receiver: Value, key: PropertyKeyValue, value: Value, type: TypeRecord,
  // Nested call count immediately after preparation of a mutable item.
  preparedAt?: number,
}>;

/** An intrinsic either supplies a deferred numeric operand or has already
 * admitted the occurrence to its own destination. Never do both. */
export type ArrayStoreInput = NumericStoreInput | StoreAdmission;

export function* AdmitStoreValue(receiver: Value, key: PropertyKeyValue, value: Value, type: TypeRecord,
  previous?: StoreAdmission, choices?: ConstructionSelections): PlainEvaluator<StoreAdmission> {
  const sameKey = previous && (previous.key === key || (previous.key instanceof JSStringValue
    && key instanceof JSStringValue && previous.key.stringValue() === key.stringValue()));
  if (previous?.receiver === receiver && sameKey && previous.value === value && SameType(previous.type, type)) {
    if (previous.preparedAt !== undefined && previous.preparedAt !== surroundingAgent.runningExecutionContext.nestedCalls) {
      Q(yield* RecheckPreparedValue(value, type));
      return { receiver, key, value, type };
    }
    return previous;
  }
  // A different receiving check may execute user code. Do not retain an earlier
  // check alongside this one, or treat a construction choice as accepted proof.
  const converted = Q(yield* RequireType(value, type, undefined, choices));
  return { receiver, key, value: converted, type };
}

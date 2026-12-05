import { EnsureCompletion, NormalCompletion, Q } from '../completion.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { Value, ReferenceRunValue } from '../value.mts';
import { Throw } from '../host-defined/error-messages.mts';
import { DecayReferenceValue } from './reference-operations.mts';
import { CopyValueClassInstance } from './testing-comparison.mts';
import { IteratorStep, IteratorStepValue, type IteratorRecord } from './iterator-operations.mts';

/** A single argument occurrence contributes at most one finite prefix. Only
 * demanded values survive a step, even when the iterator reuses a result object. */
export type ContractIteratorPrefix = {
  next: number;
  last: number;
  needed: Set<number>;
  values: Map<number, Value>;
};

export function BindingStepValue(record: IteratorRecord, prefix?: ContractIteratorPrefix) {
  if (!prefix) return IteratorStepValue(record);
  const index = prefix.next++;
  return prefix.needed.has(index) ? captureBindingValue(record, prefix, index) : IteratorStepValue(record);
}

function* captureBindingValue(record: IteratorRecord, prefix: ContractIteratorPrefix, index: number): PlainEvaluator<Value | 'done'> {
  const result = EnsureCompletion(yield* IteratorStepValue(record));
  if (result.Type !== 'normal' || result.Value === 'done') return result;
  if (result.Value instanceof ReferenceRunValue) {
    return Throw.TypeError('$1', Value('a ref rest binds no array: forward it with `...`, or index it with a constant'));
  }
  const value = Q(yield* DecayReferenceValue(result.Value));
  prefix.values.set(index, Q(yield* CopyValueClassInstance(value)));
  // Preserve the original completion and its argument/construction evidence
  // for the selected binding, including its own default or conversion.
  return result;
}

export function SkipBindingElement(record: IteratorRecord, prefix?: ContractIteratorPrefix) {
  if (prefix?.needed.has(prefix.next)) return BindingStepValue(record, prefix);
  if (prefix) prefix.next++;
  return IteratorStep(record);
}

export function* FinishContractIterator(record: IteratorRecord, prefix: ContractIteratorPrefix): PlainEvaluator {
  while (record.Done === Value.false && prefix.next <= prefix.last) {
    Q(yield* SkipBindingElement(record, prefix));
  }
  return NormalCompletion(undefined);
}

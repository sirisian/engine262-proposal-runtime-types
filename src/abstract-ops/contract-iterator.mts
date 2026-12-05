import { EnsureCompletion, NormalCompletion, Q } from '../completion.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { ObjectValue, Value, ReferenceRunValue } from '../value.mts';
import { Throw } from '../host-defined/error-messages.mts';
import type { ContractPatternSubject } from '../type-system/contract-patterns.mts';
import { Assert } from './notational-conventions.mts';
import { DecayReferenceValue } from './reference-operations.mts';
import { CopyValueClassInstance, SameValue } from './testing-comparison.mts';
import { IteratorClose, IteratorStep, IteratorStepValue, type IteratorRecord } from './iterator-operations.mts';
import { GetIteratorForDestructuring } from './runtime-types.mts';

export type ContractIteratorPosition = {
  capture?: boolean;
  value?: Value;
  input?: Value;
  nested?: ContractIteratorPrefix;
};

export class ContractIteratorPrefix {
  next = 0;
  last = -1;
  readonly positions = new Map<number, ContractIteratorPosition>();

  takePosition() {
    return this.positions.get(this.next++);
  }
}

/** Each path is relative to one argument occurrence. Equal object identities
 * at two different positions do not share iteration. */
export class ContractIteratorPlan {
  readonly root = new ContractIteratorPrefix();
  readonly positions = new Map<string, ContractIteratorPosition>();

  require(subject: ContractPatternSubject): ContractIteratorPosition {
    const known = this.positions.get(subject.path);
    if (known) return known;
    let prefix = this.root;
    if (subject.parent) {
      const parent = this.require(subject.parent);
      prefix = parent.nested ??= new ContractIteratorPrefix();
    }
    Assert(typeof subject.key === 'number');
    const position: ContractIteratorPosition = {};
    this.positions.set(subject.path, position);
    prefix.positions.set(subject.key, position);
    prefix.last = Math.max(prefix.last, subject.key);
    return position;
  }
}

export function BindingStepValue(record: IteratorRecord, position?: ContractIteratorPosition) {
  return position ? captureBindingValue(record, position) : IteratorStepValue(record);
}

function* captureBindingValue(record: IteratorRecord, position: ContractIteratorPosition): PlainEvaluator<Value | 'done'> {
  const result = EnsureCompletion(yield* IteratorStepValue(record));
  if (result.Type !== 'normal' || result.Value === 'done') return result;
  if (result.Value instanceof ReferenceRunValue) {
    return Throw.TypeError('$1', Value('a ref rest binds no array: forward it with `...`, or index it with a constant'));
  }
  const value = Q(yield* DecayReferenceValue(result.Value));
  position.input = value;
  if (position.capture) position.value = Q(yield* CopyValueClassInstance(value));
  // Keep the original completion and its argument/construction evidence for
  // the selected element's own default, conversion or reference binding.
  return result;
}

/** A selected nested array can supply observations only from the same input.
 * Taking the prefix here leaves no second traversal for the enclosing step. */
export function TakeNestedContractIterator(position: ContractIteratorPosition | undefined, input: Value) {
  if (!position?.nested) return undefined;
  const raw = position.input ?? Value.undefined;
  // Two converted objects can compare equal by value while providing
  // different iterator methods or distinct resources.
  if (raw !== input && (raw instanceof ObjectValue || input instanceof ObjectValue || !SameValue(raw, input))) return undefined;
  const nested = position.nested;
  position.nested = undefined;
  return nested;
}

export function SkipBindingElement(record: IteratorRecord, position?: ContractIteratorPosition) {
  return position ? BindingStepValue(record, position) : IteratorStep(record);
}

export function* FinishContractPosition(position: ContractIteratorPosition): PlainEvaluator {
  if (position.nested) {
    Q(yield* ObserveContractIterator(position.input ?? Value.undefined, position.nested));
    position.nested = undefined;
  }
  position.input = undefined;
  return NormalCompletion(undefined);
}

export function* FinishContractIterator(record: IteratorRecord, prefix: ContractIteratorPrefix): PlainEvaluator {
  while (record.Done === Value.false && prefix.next <= prefix.last) {
    const position = prefix.takePosition();
    Q(yield* SkipBindingElement(record, position));
    if (position) Q(yield* FinishContractPosition(position));
  }
  // Exhaustion supplies undefined to a leaf. Destructuring a missing branch
  // still attempts to obtain its iterator. Gaps need no further steps.
  if (record.Done === Value.true && prefix.next <= prefix.last) {
    const missing = [...prefix.positions].filter(([index, position]) => index >= prefix.next && position.nested);
    missing.sort(([left], [right]) => left - right);
    for (const [, position] of missing) {
      Q(yield* FinishContractPosition(position));
    }
  }
  return NormalCompletion(undefined);
}

export function* ObserveContractIterator(input: Value, prefix: ContractIteratorPrefix): PlainEvaluator {
  const record = Q(yield* GetIteratorForDestructuring(input));
  const result = EnsureCompletion(yield* FinishContractIterator(record, prefix));
  if (record.Done === Value.false) return yield* IteratorClose(record, result);
  return result;
}

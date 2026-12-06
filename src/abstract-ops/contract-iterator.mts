import { EnsureCompletion, NormalCompletion, Q } from '../completion.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { ObjectValue, Value, ReferenceRunValue } from '../value.mts';
import { Throw } from '../host-defined/error-messages.mts';
import type { ContractPatternSubject } from '../type-system/contract-patterns.mts';
import { GetV } from './object-operations.mts';
import { Assert } from './notational-conventions.mts';
import { DecayReferenceValue } from './reference-operations.mts';
import { CopyValueClassInstance, SameValue } from './testing-comparison.mts';
import { IteratorClose, IteratorStep, IteratorStepValue, type IteratorRecord } from './iterator-operations.mts';
import { GetIteratorForDestructuring } from './runtime-types.mts';

type PendingObservation =
  | { from: ContractIteratorPosition, key: string, into: ContractIteratorPosition }
  | { from: ContractIteratorPosition }
  | { observe: () => PlainEvaluator };

export type ContractIteratorPosition = {
  capture?: boolean;
  tail?: Value[];
  value?: Value;
  input?: Value;
  nested?: ContractIteratorPrefix;
  properties?: Map<string, ContractIteratorPosition>;
  // A property's outstanding actions run before its nearest iterator element
  // is released. Registering actions separately preserves interleaved demands.
  owner?: ContractIteratorPosition;
  pending?: PendingObservation[];
};

export class ContractIteratorPrefix {
  next = 0;
  last = -1;
  readonly positions = new Map<number, ContractIteratorPosition>();

  tail?: { start: number, values: Value[] };

  currentPosition() {
    const position = this.positions.get(this.next);
    if (!this.tail || this.next < this.tail.start) return position;
    const current = position ?? {};
    current.tail = this.tail.values;
    return current;
  }

  takePosition() {
    const position = this.currentPosition();
    this.next++;
    return position;
  }
}

/** Each path is relative to one argument occurrence. Equal object identities
 * at two different positions do not share iteration. */
export class ContractIteratorPlan {
  readonly root = new ContractIteratorPrefix();
  readonly positions = new Map<string, ContractIteratorPosition>();

  constructor(private readonly rootPath: string) {}

  require(subject: ContractPatternSubject): ContractIteratorPosition {
    const known = this.positions.get(subject.path);
    if (known) return known;
    const parent = subject.parent && subject.parent.path !== this.rootPath ? this.require(subject.parent) : undefined;
    const position: ContractIteratorPosition = {};
    if (typeof subject.key === 'number') {
      let prefix = this.root;
      if (parent) {
        if (!parent.nested) {
          parent.nested = new ContractIteratorPrefix();
          const owner = parent.owner ?? parent;
          (owner.pending ??= []).push({ from: parent });
        }
        prefix = parent.nested;
      }
      prefix.positions.set(subject.key, position);
      prefix.last = Math.max(prefix.last, subject.key);
    } else {
      Assert(parent !== undefined && subject.parent !== undefined);
      if (subject.previous) this.require(subject.previous);
      const segment = subject.path.slice(subject.parent.path.length);
      (parent.properties ??= new Map()).set(segment, position);
      position.owner = parent.owner ?? parent;
      (position.owner.pending ??= []).push({ from: parent, key: subject.key, into: position });
    }
    this.positions.set(subject.path, position);
    return position;
  }
}

export function* RecordContractInput(position: ContractIteratorPosition, value: Value): PlainEvaluator {
  position.input = value;
  if (position.capture) position.value = Q(yield* CopyValueClassInstance(value));
  return NormalCompletion(undefined);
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
  Q(yield* RecordContractInput(position, value));
  if (position.tail) {
    const copied = position.value ?? Q(yield* CopyValueClassInstance(value));
    position.tail.push(copied);
  }
  // Keep the original completion and its argument/construction evidence for
  // the selected element's own default, conversion or reference binding.
  return result;
}

// A converted object may compare equal by value and still own a different
// iterator or getter. Only the same input supplies a selected observation.
export function SameContractInput(raw: Value, input: Value): boolean {
  return raw === input || (!(raw instanceof ObjectValue) && !(input instanceof ObjectValue) && SameValue(raw, input));
}

export function TakeNestedContractIterator(position: ContractIteratorPosition | undefined, input: Value) {
  if (!position?.nested || !SameContractInput(position.input ?? Value.undefined, input)) return undefined;
  const nested = position.nested;
  position.nested = undefined;
  return nested;
}

export function SkipBindingElement(record: IteratorRecord, position?: ContractIteratorPosition) {
  return position ? BindingStepValue(record, position) : IteratorStep(record);
}

export function* FinishContractPosition(position: ContractIteratorPosition): PlainEvaluator {
  if (position.pending) {
    for (const action of position.pending) {
      if ('observe' in action) Q(yield* action.observe());
      else if ('key' in action) {
        if (action.into.input === undefined) {
          const raw = Q(yield* GetV(action.from.input ?? Value.undefined, Value(action.key)));
          Q(yield* RecordContractInput(action.into, raw));
        }
      } else if (action.from.nested) {
        Q(yield* ObserveContractIterator(action.from.input ?? Value.undefined, action.from.nested));
        action.from.nested = undefined;
      }
    }
    for (const action of position.pending) {
      if ('key' in action) action.into.input = undefined;
    }
    position.pending = undefined;
  }
  position.input = undefined;
  return NormalCompletion(undefined);
}

export function* FinishContractIterator(record: IteratorRecord, prefix: ContractIteratorPrefix): PlainEvaluator {
  while (record.Done === Value.false && (prefix.tail || prefix.next <= prefix.last)) {
    const position = prefix.takePosition();
    Q(yield* SkipBindingElement(record, position));
    if (position) Q(yield* FinishContractPosition(position));
  }
  // Exhaustion supplies undefined to a leaf. Destructuring a missing branch
  // still attempts its first property or iterator operation. Gaps need no steps.
  if (record.Done === Value.true && prefix.next <= prefix.last) {
    const missing = [...prefix.positions].filter(([index, position]) => index >= prefix.next && position.pending?.length);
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

import type { ParseNode } from '../parser/ParseNode.mts';
import type { FunctionObject } from '../abstract-ops/function-operations.mts';
import { Q } from '../completion.mts';
import { Throw } from '../host-defined/error-messages.mts';
import { ObjectValue, type Value, type PropertyKeyValue } from '../value.mts';
import { Call } from '../abstract-ops/object-operations.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import type { IteratorRecord } from '../abstract-ops/iterator-operations.mts';
import { generatorDeclaredType, generatorParameters, mentionsTypeParameter, type TypeRecord } from './records.mts';
import { TypeNodeToTypeRecordInContext, type CapturedTypeContext } from './runtime.mts';
import { resolveOverload, type OverloadSignature } from './overloads.mts';
import {
  CheckedArrayResult, ProjectResultDependency, type ArraySpreadInputs, SpreadConstructionOf, CaptureSpreadDataResult, ConstructionSelectionsOf, TransferResultDependency,
} from './result-dependencies.mts';

// #sec-operator-declarations. Key by the ordinary protocol method. A getter,
// override or replacement still gets the one ordinary Symbol.iterator lookup.
interface IterationMethod {
  method: FunctionObject;
  annotation: ParseNode.TypeAnnotation | null;
  context: CapturedTypeContext;
}

const iterations = new WeakMap<FunctionObject, IterationMethod[]>();

export function RegisterIterationMethod(first: FunctionObject, method: FunctionObject,
  annotation: ParseNode.TypeAnnotation | null, context: CapturedTypeContext): void {
  const entries = iterations.get(first);
  const entry = { method, annotation, context };
  if (entries) entries.push(entry);
  else iterations.set(first, [entry]);
}

export function* SelectIterationMethod(first: FunctionObject, target: TypeRecord): PlainEvaluator<FunctionObject> {
  const entries = iterations.get(first);
  if (!entries || entries.length === 1 || target.Kind === 'any' || mentionsTypeParameter(target)) return first;
  const candidates: OverloadSignature[] = [];
  for (const { method, annotation, context } of entries) {
    const declared = annotation && Q(yield* TypeNodeToTypeRecordInContext(annotation.Type, context));
    const result = declared && generatorParameters(generatorDeclaredType(declared, false));
    candidates.push({ Parameters: [], Function: method, ReturnType: result?.Yield, Untyped: !annotation });
  }
  const choice = resolveOverload(candidates, [], target);
  if (choice.Kind === 'ambiguous') return Throw.TypeError('ambiguous iteration operator for this element type');
  if (choice.Kind === 'none') return Throw.TypeError('no iteration operator yields the requested element type');
  return choice.Signature.Function as FunctionObject;
}

const intrinsicNextMethods = new WeakSet<ObjectValue>();
type Capture = {
  iterator: ObjectValue, previous?: Capture,
  source: ReturnType<typeof SpreadConstructionOf>,
  capture?: ReturnType<typeof ArraySpreadInputs>,
  view?: object,
  result?: { Value: Value },
  operand?: object,
};
// A frame belongs only to this iterator's direct intrinsic step. User code and
// independent iterators cannot acquire the producing spread's selections.
const captures = new WeakMap<ObjectValue, Capture>();
// The same iterator can be received through different aliases. Associate the
// view with this iteration and install it only around a verified intrinsic
// step on the actual source. Custom next methods supply their own results.
const arrayReads = new WeakMap<IteratorRecord, { owner: Value, source: object }>();
export function RetainIteratorSource(record: IteratorRecord, owner: Value, source?: object): void {
  if (source && CheckedArrayResult(source)) arrayReads.set(record, { owner, source });
}

export function CallIteratorNext(record: IteratorRecord): ValueEvaluator {
  const read = arrayReads.get(record);
  if (!read) return Call(record.NextMethod, record.Iterator);
  return callArrayNext(record, read.owner, read.source);
}

function* callArrayNext(record: IteratorRecord, owner: Value, source: object): ValueEvaluator {
  const frame = BeginIteratorConstruction(record, owner, undefined, undefined, source);
  try {
    return yield* Call(record.NextMethod, record.Iterator);
  } finally {
    EndIteratorConstruction(frame);
  }
}

export function RegisterArrayIteratorNext(method: ObjectValue): void {
  intrinsicNextMethods.add(method);
}
export function BeginIteratorConstruction(record: IteratorRecord, source: Value,
  selections: ReturnType<typeof SpreadConstructionOf>, capture?: ReturnType<typeof ArraySpreadInputs>, view?: object): Capture | undefined {
  if (!selections?.size && !capture && !view) return undefined;
  let method = record.NextMethod;
  let receiver: Value = record.Iterator;
  // Built-in bound forwarding invokes no user wrapper. Inner bound receivers
  // override outer ones; use the iterator that the intrinsic actually resumes.
  while (method instanceof ObjectValue && 'BoundTargetFunction' in method) {
    const bound = method as ObjectValue & { BoundTargetFunction: Value, BoundThis: Value };
    receiver = bound.BoundThis;
    method = bound.BoundTargetFunction;
  }
  if (!(method instanceof ObjectValue) || !intrinsicNextMethods.has(method) || !(receiver instanceof ObjectValue)
      || (receiver as ObjectValue & { HostCapturedValues?: readonly Value[] }).HostCapturedValues?.[0] !== source) return undefined;
  const frame: Capture = { iterator: receiver, source: selections, capture, view, previous: captures.get(receiver) };
  captures.set(receiver, frame);
  return frame;
}
/** Called only by CreateArrayIterator's value branch, at the actual Get result. */
export function CaptureArrayIteratorValue(iterator: ObjectValue, key: PropertyKeyValue, result: { Value: Value }): void {
  const frame = captures.get(iterator);
  if (!frame || frame.result) return;
  if (frame.view) ProjectResultDependency(frame.view, key, result);
  if (frame.source) CaptureSpreadDataResult(frame.source, key, result.Value, result);
  frame.operand = frame.capture?.(key, result);
  frame.result = result;
}
export function CompleteIteratorConstruction(frame: Capture | undefined, value: Value, result: object): object | undefined {
  if (frame?.result?.Value === value && (frame.capture || ConstructionSelectionsOf(frame.result)?.length)) {
    TransferResultDependency(frame.result, result);
    return frame.operand;
  }
  return undefined;
}
export function EndIteratorConstruction(frame: Capture | undefined): void {
  if (!frame) return;
  if (frame.previous) captures.set(frame.iterator, frame.previous);
  else captures.delete(frame.iterator);
}

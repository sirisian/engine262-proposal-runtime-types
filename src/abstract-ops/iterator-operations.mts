import type { TypeRecord } from '../type-system/records.mts';
import { CallIteratorNext, SelectIterationMethod } from '../type-system/iteration-construction.mts';
import { ArgumentResultOf, RetainIteratorArgument, TakeIteratorArgument } from '../type-system/result-dependencies.mts';
import {
  BooleanValue,
  JSStringValue,
  ObjectValue,
  UndefinedValue,
  Value,
  wellKnownSymbols,
  type Arguments,
} from '../value.mts';
import {
  Completion,
  EnsureCompletion,
  IfAbruptRejectPromise,
  Q, X,
  Await,
  NormalCompletion,
  type ValueEvaluator,
  ThrowCompletion,
  AbruptCompletion,
} from '../completion.mts';
import { __ts_cast__, type Mutable } from '../utils/language.mts';
import type { AsyncFromSyncIteratorObject } from '../intrinsics/AsyncFromSyncIteratorPrototype.mts';
import type {
  Evaluator, PlainEvaluator, YieldEvaluator,
} from '../evaluator.mts';
import { IsComposite } from '../intrinsics/Composite.mts';
import {
  Assert,
  Call,
  CreateBuiltinFunction,
  Get,
  GetMethod,
  PromiseResolve,
  OrdinaryObjectCreate,
  PerformPromiseThen,
  ToBoolean,
  CreateIteratorFromClosure,
  type FunctionObject,
  PromiseCapabilityRecord,
  CreateDataPropertyOrThrow,
  GeneratorYield,
  Yield,
  type GeneratorObject,
} from './all.mts';
import { CreateArrayIterator } from './array-objects.mts';
import { IsArray } from './testing-comparison.mts';
import { surroundingAgent } from '#self';
import {
  type ValueCompletion, type PromiseObject, type OrdinaryObject, Throw,
  ReturnCompletion,
  IfAbruptCloseIterators,
} from '#self';

// This file covers abstract operations defined in
/** https://tc39.es/ecma262/#sec-operations-on-iterator-objects */
// and
/** https://tc39.es/ecma262/#sec-iteration */

export interface IteratorRecord {
  readonly Iterator: ObjectValue;
  readonly NextMethod: Value;
  Done: BooleanValue;
}

export interface IteratorObject extends OrdinaryObject {
  Iterated: IteratorRecord;
}

/** https://tc39.es/ecma262/#sec-getiteratordirect */
export function* GetIteratorDirect(obj: ObjectValue): PlainEvaluator<IteratorRecord> {
  const nextMethod = Q(yield* Get(obj, Value('next')));
  const iteratorRecord: IteratorRecord = {
    Iterator: obj,
    NextMethod: nextMethod,
    Done: Value.false,
  };
  return iteratorRecord;
}

/** https://tc39.es/ecma262/#sec-getiteratorfrommethod */
export function* GetIteratorFromMethod(obj: Value, method: FunctionObject): PlainEvaluator<IteratorRecord> {
  const iterator = Q(yield* Call(method, obj));
  if (!(iterator instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', iterator);
  }
  return yield* GetIteratorDirect(iterator);
}

/** https://tc39.es/ecma262/#sec-getiterator */
export function* GetIterator(obj: Value, kind: 'sync' | 'async', elementType?: TypeRecord): PlainEvaluator<IteratorRecord> {
  // proposal-runtime-types `sec-composite-getiterator`: a TUPLE COMPOSITE is
  // iterated BY KIND rather than through a `Symbol.iterator`. Its prototype is
  // deliberately *null*, so there is nowhere for the method to live - which is
  // one of the three prototype objections the design answers by dissolving
  // rather than accepting: "iteration stops being a prototype lookup".
  if (surroundingAgent.feature('runtime-types') && IsComposite(obj) && IsArray(obj) === Value.true) {
    const iterator = X(CreateArrayIterator(obj as ObjectValue, 'value'));
    const nextMethod = Q(yield* Get(iterator, Value('next')));
    const iteratorRecord = { Iterator: iterator, NextMethod: nextMethod, Done: Value.false } as unknown as IteratorRecord;
    if (kind === 'async') {
      return CreateAsyncFromSyncIterator(iteratorRecord);
    }
    return iteratorRecord;
  }
  // proposal-runtime-types #sec-vector-types: a vector is a value type and not
  // an iterable, so destructuring or spreading one reports rather than
  // succeeding. It is answered before GetMethod because that boxes through
  // ToObject, which asserts on a vector - so the refusal crashed the host
  // instead of being reported, where a typed number in the same position
  // already reported correctly.
  //
  // Whether a vector SHOULD iterate its lanes is not this engine's to decide:
  // simd.md gives lanes an index and a permutation and no iterator, so the
  // refusal follows the design rather than anticipating it.
  if (obj.type === 'Vector') {
    return Throw.TypeError('$1 is not iterable', obj);
  }
  let method;
  if (kind === 'async') {
    method = Q(yield* GetMethod(obj, wellKnownSymbols.asyncIterator));
    if (method === Value.undefined) {
      const syncMethod = Q(yield* GetMethod(obj, wellKnownSymbols.iterator));
      if (syncMethod instanceof UndefinedValue) {
        return Throw.TypeError('$1 is not iterable', obj);
      }
      const syncIteratorRecord = Q(yield* GetIteratorFromMethod(obj, syncMethod));
      return CreateAsyncFromSyncIterator(syncIteratorRecord);
    }
  } else {
    method = Q(yield* GetMethod(obj, wellKnownSymbols.iterator));
  }
  if (method instanceof UndefinedValue) {
    return Throw.TypeError('$1 is not iterable', obj);
  }
  if (kind === 'sync' && elementType) method = Q(yield* SelectIterationMethod(method, elementType));
  return yield* GetIteratorFromMethod(obj, method);
}

export type PrimitiveHanding = 'iterate-string-primitives' | 'reject-primitives'
export function* GetIteratorFlattenable(obj: Value, primitiveHandling: PrimitiveHanding): PlainEvaluator<IteratorRecord> {
  if (!(obj instanceof ObjectValue)) {
    if (primitiveHandling === 'reject-primitives') {
      return Throw.TypeError('$1 is not an object', obj);
    }
    Assert(primitiveHandling === 'iterate-string-primitives');
    if (!(obj instanceof JSStringValue)) {
      return Throw.TypeError('$1 is not a string', obj);
    }
  }
  const method = Q(yield* GetMethod(obj, wellKnownSymbols.iterator));
  let iterator;
  if (method instanceof UndefinedValue) {
    iterator = obj;
  } else {
    iterator = Q(yield* Call(method, obj));
  }
  if (!(iterator instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', iterator);
  }
  return yield* GetIteratorDirect(iterator);
}

/** https://tc39.es/ecma262/#sec-iteratornext */
export function* IteratorNext(iteratorRecord: IteratorRecord, value?: Value): ValueEvaluator<ObjectValue> {
  let result;
  if (!value) {
    result = EnsureCompletion(yield* CallIteratorNext(iteratorRecord));
  } else {
    result = EnsureCompletion(yield* Call(iteratorRecord.NextMethod, iteratorRecord.Iterator, [value]));
  }
  if (result instanceof ThrowCompletion) {
    iteratorRecord.Done = Value.true;
    return Q(result);
  }
  result = X(result);
  if (!(result instanceof ObjectValue)) {
    iteratorRecord.Done = Value.true;
    return Throw.TypeError('$1 is not an object', result);
  }
  return result;
}

/** https://tc39.es/ecma262/#sec-iteratorcomplete */
export function* IteratorComplete(iteratorResult: ObjectValue): ValueEvaluator<BooleanValue> {
  return ToBoolean(Q(yield* Get(iteratorResult, Value('done'))));
}

/** https://tc39.es/ecma262/#sec-iteratorvalue */
export function IteratorValue(iterResult: ObjectValue): ValueEvaluator {
  return Get(iterResult, Value('value'));
}

/** https://tc39.es/ecma262/#sec-iteratorstep */
export function* IteratorStep(iteratorRecord: IteratorRecord): PlainEvaluator<ObjectValue | 'done'> {
  const result = Q(yield* IteratorNext(iteratorRecord));
  let done: ValueCompletion = EnsureCompletion(yield* IteratorComplete(result));
  if (done instanceof ThrowCompletion) {
    iteratorRecord.Done = Value.true;
    return done;
  }
  done = X(done);
  if (done === Value.true) {
    iteratorRecord.Done = Value.true;
    return 'done';
  }
  return result;
}

/** https://tc39.es/ecma262/#sec-iteratorstepvalue */
export function* IteratorStepValue(iteratorRecord: IteratorRecord): PlainEvaluator<Value | 'done'> {
  const result = Q(yield* IteratorStep(iteratorRecord));
  if (result === 'done') {
    RetainIteratorArgument(iteratorRecord, undefined);
    return 'done';
  }
  const value = EnsureCompletion(yield* IteratorValue(result));
  if (value instanceof ThrowCompletion) {
    iteratorRecord.Done = Value.true;
  }
  return TakeIteratorArgument(iteratorRecord, value);
}

/** https://tc39.es/ecma262/#sec-iteratorclose */
export function* IteratorClose<T, C extends Completion<T>>(iteratorRecord: IteratorRecord, completion: C): Evaluator<C | ThrowCompletion> {
  Assert(iteratorRecord.Iterator instanceof ObjectValue);
  const iterator = iteratorRecord.Iterator;
  let innerResult: ValueCompletion = EnsureCompletion(yield* GetMethod(iterator, Value('return')));
  if (innerResult instanceof NormalCompletion) {
    const ret = innerResult.Value;
    if (ret === Value.undefined) {
      return completion;
    }
    innerResult = EnsureCompletion(yield* Call(ret, iterator));
  }
  if (completion instanceof ThrowCompletion) {
    return completion;
  }
  if (innerResult instanceof ThrowCompletion) {
    return innerResult;
  }
  if (!(innerResult.Value instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', innerResult.Value);
  }
  return completion;
}

/** https://tc39.es/ecma262/#sec-iteratorcloseall */
export function* IteratorCloseAll<C>(iters: Iterable<IteratorRecord>, completion: Completion<C>): Evaluator<Completion<C>> {
  for (const iter of [...iters].reverse()) {
    completion = yield* IteratorClose(iter, completion);
  }
  return completion;
}

/** https://tc39.es/ecma262/#sec-asynciteratorclose */
export function* AsyncIteratorClose<T, C extends Completion<T>>(iteratorRecord: IteratorRecord, completion: C | T) {
  Assert(iteratorRecord.Iterator instanceof ObjectValue);
  const iterator = iteratorRecord.Iterator;
  let innerResult: NormalCompletion<Value> | ThrowCompletion = EnsureCompletion(yield* GetMethod(iterator, Value('return')));
  if (innerResult instanceof NormalCompletion) {
    const ret = innerResult.Value;
    if (ret instanceof UndefinedValue) {
      return completion;
    }
    innerResult = EnsureCompletion(yield* Call(ret, iterator));
    if (innerResult instanceof NormalCompletion) {
      innerResult = EnsureCompletion(yield* Await(innerResult.Value));
    }
  }
  if (completion instanceof ThrowCompletion) {
    return completion;
  }
  if (innerResult instanceof ThrowCompletion) {
    return innerResult;
  }
  if (!(innerResult.Value instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', innerResult.Value);
  }
  return completion;
}

/** https://tc39.es/ecma262/#sec-createiterresultobject */
export function CreateIteratorResultObject(value: Value, done: BooleanValue) {
  const obj = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
  X(CreateDataPropertyOrThrow(obj, Value('value'), value));
  X(CreateDataPropertyOrThrow(obj, Value('done'), done));
  return obj;
}

/** https://tc39.es/ecma262/#sec-createlistiteratorRecord */
export function CreateListIteratorRecord(list: Iterable<Value>): IteratorRecord {
  const closure = function* closure(): YieldEvaluator {
    let index = 0;
    for (const E of list) {
      RetainIteratorArgument(record, Array.isArray(list) ? ArgumentResultOf(list, index) : undefined);
      index += 1;
      Q(yield* GeneratorYield(CreateIteratorResultObject(E, Value.false)));
    }
    return NormalCompletion(Value.undefined);
  };
  const iterator = CreateIteratorFromClosure(closure, undefined, surroundingAgent.intrinsic('%Iterator.prototype%'));
  const record: IteratorRecord = {
    Iterator: iterator,
    NextMethod: surroundingAgent.intrinsic('%GeneratorFunction.prototype.prototype.next%'),
    Done: Value.false,
  };
  return record;
}

/** https://tc39.es/ecma262/#sec-iteratortolist */
export function* IteratorToList(iteratorRecord: IteratorRecord): PlainEvaluator<Value[]> {
  const list: Value[] = [];
  while (true) {
    const next = Q(yield* IteratorStepValue(iteratorRecord));
    if (next === 'done') {
      return list;
    }
    list.push(next);
  }
}

/** https://tc39.es/ecma262/#sec-createasyncfromsynciterator */
export function CreateAsyncFromSyncIterator(syncIteratorRecord: IteratorRecord): IteratorRecord {
  const asyncIterator = OrdinaryObjectCreate(surroundingAgent.intrinsic('%AsyncFromSyncIteratorPrototype%'), [
    'SyncIteratorRecord',
  ]) as Mutable<AsyncFromSyncIteratorObject>;
  asyncIterator.SyncIteratorRecord = syncIteratorRecord;
  const nextMethod = X(Get(asyncIterator, Value('next')));
  return {
    Iterator: asyncIterator,
    NextMethod: nextMethod,
    Done: Value.false,
  };
}

/** https://tc39.es/ecma262/#sec-asyncfromsynciteratorcontinuation */
export function* AsyncFromSyncIteratorContinuation(result: ObjectValue, promiseCapability: PromiseCapabilityRecord, syncIteratorRecord: IteratorRecord, closeOnRejection: BooleanValue): ValueEvaluator<PromiseObject> {
  const done = yield* IteratorComplete(result);
  IfAbruptRejectPromise(done, promiseCapability);
  __ts_cast__<BooleanValue>(done);
  const value = yield* IteratorValue(result);
  IfAbruptRejectPromise(value, promiseCapability);
  __ts_cast__<Value>(value);
  let valueWrapper = yield* PromiseResolve(surroundingAgent.intrinsic('%Promise%'), value);
  if (valueWrapper instanceof AbruptCompletion && done === Value.false && closeOnRejection === Value.true) {
    valueWrapper = yield* IteratorClose(syncIteratorRecord, valueWrapper);
  }
  IfAbruptRejectPromise(valueWrapper, promiseCapability);
  __ts_cast__<PromiseObject>(valueWrapper);
  const unwrap = ([v = Value.undefined]: Arguments) => CreateIteratorResultObject(v, done);
  const onFullfilled = CreateBuiltinFunction(unwrap, 1, Value(''), []);
  let onRejected;
  if (done === Value.true || closeOnRejection === Value.false) {
    onRejected = Value.undefined;
  } else {
    const closeIterator = ([error = Value.undefined]: Arguments) => IteratorClose(syncIteratorRecord, ThrowCompletion(error));
    onRejected = CreateBuiltinFunction(closeIterator, 1, Value(''), []);
  }
  PerformPromiseThen(valueWrapper, onFullfilled, onRejected, promiseCapability);
  return promiseCapability.Promise;
}
export type IteratorZipMode = 'shortest' | 'longest' | 'strict';
/** https://tc39.es/ecma262/#sec-IteratorZip */
export function IteratorZip(
  _iters: readonly IteratorRecord[],
  mode: IteratorZipMode,
  padding: readonly Value[],
  finishResults: (results: readonly Value[]) => Value,
) {
  const iters: (null | IteratorRecord)[] = [..._iters];
  const iterCount = iters.length;
  const openIters = [..._iters];
  const closure = function* IteratorZipClosure(): YieldEvaluator {
    if (iterCount === 0) {
      return ReturnCompletion(Value.undefined);
    }
    while (true) {
      const results: Value[] = [];
      Assert(openIters.length !== 0);
      for (let i = 0; i < iterCount; i += 1) {
        const iter = iters[i];
        let result: Value | 'done';
        if (iter === null) {
          Assert(mode === 'longest');
          result = padding[i];
        } else {
          const _result = yield* IteratorStepValue(iter);
          if (_result instanceof AbruptCompletion) {
            // Remove iter from openIters.
            openIters.splice(openIters.indexOf(iter), 1);
            return Q(yield* IteratorCloseAll(openIters, _result));
          }
          result = X(_result);
          if (result === 'done') {
            // Remove iter from openIters.
            openIters.splice(openIters.indexOf(iter), 1);
            if (mode === 'shortest') {
              return Q(yield* IteratorCloseAll(openIters, ReturnCompletion(Value.undefined)));
            } else if (mode === 'strict') {
              if (i !== 0) {
                return Q(yield* IteratorCloseAll(openIters, Throw.TypeError('Iterator.zip strict mode requires all iterators to end together')));
              }
              for (let k = 1; k < iterCount; k += 1) {
                const itersK = iters[k];
                Assert(itersK !== null);
                const _open = yield* IteratorStep(itersK);
                if (_open instanceof AbruptCompletion) {
                  // Remove itersK from openIters.
                  openIters.splice(openIters.indexOf(itersK), 1);
                  return Q(yield* IteratorCloseAll(openIters, _open));
                }
                const open = X(_open);
                if (open === 'done') {
                  // Remove itersK from openIters.
                  openIters.splice(openIters.indexOf(itersK), 1);
                } else {
                  return Q(yield* IteratorCloseAll(openIters, Throw.TypeError('Iterator.zip strict mode requires all iterators to end together')));
                }
              }
              return ReturnCompletion(Value.undefined);
            }
            Assert(mode === 'longest');
            if (openIters.length === 0) {
              return ReturnCompletion(Value.undefined);
            }
            iters[i] = null;
            result = padding[i];
          }
        }
        results.push(result);
      }
      const _results = finishResults(results);
      const completion = yield* Yield(_results);
      IfAbruptCloseIterators(completion, openIters);
    }
  };
  const gen = CreateIteratorFromClosure(
    closure,
    Value('Iterator Helper'),
    surroundingAgent.intrinsic('%IteratorHelperPrototype%'),
    ['UnderlyingIterators'],
  ) as GeneratorObject;
  gen.UnderlyingIterators = openIters;
  return gen;
}

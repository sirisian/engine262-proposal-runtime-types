import { collecting, refused } from '../reactivity/collector.mts';
import { AdmitGeneratorReturn, EnforceYieldType, EnforceDelegatedYield, IsAdmittedGeneratorReturn } from '../abstract-ops/runtime-types.mts';
import { ObjectValue, Value } from '../value.mts';
import {
  Await,
  NormalCompletion,
  Q,
  ReturnCompletion,
  ThrowCompletion,
  type ValueCompletion,
} from '../completion.mts';
import { Evaluate, type YieldEvaluator } from '../evaluator.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { surroundingAgent,
  Assert,
  Call,
  EnsureCompletion,
  GeneratorYield,
  GetGeneratorKind,
  GetIterator,
  GetMethod,
  GetValue,
  IteratorClose,
  IteratorComplete,
  IteratorValue,
  AsyncGeneratorYield,
  AsyncIteratorClose,
  Throw,
  Yield,
} from '#self';

/** https://tc39.es/ecma262/#sec-generator-function-definitions-runtime-semantics-evaluation */
//   YieldExpression :
//     `yield`
//     `yield` AssignmentExpression
//     `yield` `*` AssignmentExpression
export function* Evaluate_YieldExpression({ hasStar, AssignmentExpression }: ParseNode.YieldExpression): YieldEvaluator {
  // A fresh local generator may yield to its synchronous caller. Suspending
  // the captured declaration itself would leave the reader stack installed.
  if (collecting() && !surroundingAgent.runningExecutionContext.Generator) return refused();
  if (hasStar) {
    // 1. Let generatorKind be GetGeneratorKind().
    const generatorKind = GetGeneratorKind();
    // 2. Assert: generatorKind is either sync or async.
    Assert(generatorKind === 'async' || generatorKind === 'sync');
    // 2. Let exprRef be ? Evaluation of AssignmentExpression.
    const exprRef = Q(yield* Evaluate(AssignmentExpression!));
    // 3. Let value be ? GetValue(exprRef).
    const value = Q(yield* GetValue(exprRef));
    // 4. Let iteratorRecord be ? GetIterator(value, generatorKind).
    const iteratorRecord = Q(yield* GetIterator(value, generatorKind));
    // 5. Let iterator be iteratorRecord.[[Iterator]].
    const iterator = iteratorRecord.Iterator;
    // 6. Let received be NormalCompletion(undefined).
    let received: ValueCompletion | ReturnCompletion = NormalCompletion(Value.undefined);
    // 7. Repeat,
    while (true) {
      // a. If received is a normal completion, then
      if (received instanceof NormalCompletion) {
        // i. Let innerResult be ? Call(iteratorRecord.[[NextMethod]], iteratorRecord.[[Iterator]], « received.[[Value]] »).
        let innerResult: Value = Q(yield* Call(iteratorRecord.NextMethod, iteratorRecord.Iterator, [received.Value]));
        // ii. If generatorKind is async, then set innerResult to ? Await(innerResult).
        if (generatorKind === 'async') {
          innerResult = Q(yield* Await(innerResult));
        }
        // iii. If Type(innerResult) is not Object, throw a TypeError exception.
        if (!(innerResult instanceof ObjectValue)) {
          return Throw.TypeError('The return value ($1) of the next() on an iterator ($2) must be an object', innerResult, iterator);
        }
        // iv. Let done be ? IteratorComplete(innerResult).
        const done = Q(yield* IteratorComplete(innerResult));
        // v. If done is true, then
        if (done === Value.true) {
          // 1. Return ? IteratorValue(innerResult).
          return Q(yield* IteratorValue(innerResult));
        }
        // vi. If generatorKind is async, then set received to AsyncGeneratorYield(? IteratorValue(innerResult)).
        if (generatorKind === 'async') {
          let outgoing: Value = Q(yield* IteratorValue(innerResult));
          if (surroundingAgent.feature('runtime-types')) {
            outgoing = Q(yield* EnforceYieldType(outgoing, true));
          }
          received = EnsureCompletion(yield* AsyncGeneratorYield(outgoing));
        } else { // vii. Else, set received to GeneratorYield(innerResult).
          let outgoing: ObjectValue = innerResult;
          if (surroundingAgent.feature('runtime-types')) {
            outgoing = Q(yield* EnforceDelegatedYield(outgoing));
          }
          received = EnsureCompletion(yield* GeneratorYield(outgoing));
        }
      } else if (received instanceof ThrowCompletion) { // b. Else if received is a throw completion, then
        // i. Let throw be ? GetMethod(iterator, "throw").
        const thr = Q(yield* GetMethod(iterator, Value('throw')));
        // ii. If throw is not undefined, then
        if (thr !== Value.undefined) {
          // 1. Let innerResult be ? Call(throw, iterator, « received.[[Value]] »).
          let innerResult: Value = Q(yield* Call(thr, iterator, [received.Value]));
          // 2. If generatorKind is async, then set innerResult to ? Await(innerResult).
          if (generatorKind === 'async') {
            innerResult = Q(yield* Await(innerResult));
          }
          // 3. NOTE: Exceptions from the inner iterator throw method are propagated. Normal completions from an inner throw method are processed similarly to an inner next.
          // 4. If Type(innerResult) is not Object, throw a TypeError exception.
          if (!(innerResult instanceof ObjectValue)) {
            return Throw.TypeError('The return value ($1) of the throw() on an iterator ($2) must be an object', innerResult, iterator);
          }
          // 5. Let done be ? IteratorComplete(innerResult).
          const done = Q(yield* IteratorComplete(innerResult));
          // 6. If done is true, then
          if (done === Value.true) {
            // a. Return ? IteratorValue(innerResult).
            return Q(yield* IteratorValue(innerResult));
          }
          // 7. If generatorKind is async, then set received to AsyncGeneratorYield(? IteratorValue(innerResult)).
          if (generatorKind === 'async') {
            let outgoing: Value = Q(yield* IteratorValue(innerResult));
            if (surroundingAgent.feature('runtime-types')) {
              outgoing = Q(yield* EnforceYieldType(outgoing, true));
            }
            received = EnsureCompletion(yield* AsyncGeneratorYield(outgoing));
          } else { // 8. Else, set received to GeneratorYield(innerResult).
            let outgoing: ObjectValue = innerResult;
            if (surroundingAgent.feature('runtime-types')) {
              outgoing = Q(yield* EnforceDelegatedYield(outgoing));
            }
            received = EnsureCompletion(yield* GeneratorYield(outgoing));
          }
        } else { // iii. Else,
          // 1. NOTE: If iterator does not have a throw method, this throw is going to terminate the yield* loop. But first we need to give iterator a chance to clean up.
          // 2. Let closeCompletion be NormalCompletion(empty).
          const closeCompletion = NormalCompletion(undefined);
          // 3. If generatorKind is async, perform ? AsyncIteratorClose(iteratorRecord, closeCompletion).
          // 4. Else, perform ? IteratorClose(iteratorRecord, closeCompletion).
          if (generatorKind === 'async') {
            Q(yield* AsyncIteratorClose(iteratorRecord, closeCompletion));
          } else {
            Q(yield* IteratorClose(iteratorRecord, closeCompletion));
          }
          // 5. NOTE: The next step throws a TypeError to indicate that there was a yield* protocol violation: iterator does not have a throw method.
          // 6. Throw a TypeError exception.
          return Throw.TypeError('The iterator $1 does not provide a throw method', iterator);
        }
      } else { // c. Else,
        // i. Assert: received is a return completion.
        Assert(received instanceof ReturnCompletion);
        // ii. Let return be ? GetMethod(iterator, "return").
        const ret = Q(yield* GetMethod(iterator, Value('return')));
        // iii. If return is undefined, then
        if (ret === Value.undefined) {
          // Sync delegation without a return method propagates the external
          // completion itself, including its admission provenance.
          if (generatorKind === 'sync') return received;
          let receivedValue = received.Value;
          // 1. If generatorKind is async, then set receivedValue to ? Await(received.[[Value]]).
          if (generatorKind === 'async') {
            receivedValue = Q(yield* Await(receivedValue));
          }
          const generator = surroundingAgent.runningExecutionContext.Generator;
          if (surroundingAgent.feature('runtime-types') && generator && IsAdmittedGeneratorReturn(generator, received)) {
            // Keep the native second Await, then admit its actual result. A
            // mutable thenable can change between the two assimilation stages.
            const admitted = Q(yield* AdmitGeneratorReturn(generator, receivedValue));
            return admitted;
          }
          // 2. Return ReturnCompletion(receivedValue).
          return ReturnCompletion(receivedValue);
        }
        // iv. Let innerReturnResult be ? Call(return, iterator, « received.[[Value]] »).
        let innerReturnResult: Value = Q(yield* Call(ret, iterator, [received.Value]));
        // v. If generatorKind is async, then set innerReturnResult to ? Await(innerReturnResult).
        if (generatorKind === 'async') {
          innerReturnResult = Q(yield* Await(innerReturnResult));
        }
        // vi. If Type(innerReturnResult) is not Object, throw a TypeError exception.
        if (!(innerReturnResult instanceof ObjectValue)) {
          return Throw.TypeError('The return value ($1) of the return() on an iterator ($2) must be an object', innerReturnResult, iterator);
        }
        // vii. Let done be ? IteratorComplete(innerReturnResult).
        const done = Q(yield* IteratorComplete(innerReturnResult));
        // viii. If done is true, then
        if (done === Value.true) {
          // 1. Set returnedValue to ? IteratorValue(innerReturnResult).
          const returnedValue = Q(yield* IteratorValue(innerReturnResult));
          const generator = surroundingAgent.runningExecutionContext.Generator;
          if (surroundingAgent.feature('runtime-types') && generator
            && IsAdmittedGeneratorReturn(generator, received)) {
            // A delegate supplies a new external-result payload. Admit it
            // separately; equal primitive values do not transfer provenance.
            // Async yield* awaits the result object, not this done-true value.
            const admitted = Q(yield* AdmitGeneratorReturn(generator, returnedValue));
            return admitted;
          }
          // 2. Return ReturnCompletion(value).
          return ReturnCompletion(returnedValue);
        }
        // ix. If generatorKind is async, then set received to AsyncGeneratorYield(? IteratorValue(innerResult)).
        if (generatorKind === 'async') {
          let outgoing: Value = Q(yield* IteratorValue(innerReturnResult));
          if (surroundingAgent.feature('runtime-types')) {
            outgoing = Q(yield* EnforceYieldType(outgoing, true));
          }
          received = EnsureCompletion(yield* AsyncGeneratorYield(outgoing));
        } else { // ixx. Else, set received to GeneratorYield(innerResult).
          let outgoing: ObjectValue = innerReturnResult;
          if (surroundingAgent.feature('runtime-types')) {
            outgoing = Q(yield* EnforceDelegatedYield(outgoing));
          }
          received = EnsureCompletion(yield* GeneratorYield(outgoing));
        }
      }
    }
  }
  if (AssignmentExpression) {
    // 1. Let exprRef be the result of evaluating AssignmentExpression.
    const exprRef = Q(yield* Evaluate(AssignmentExpression));
    // 2. Let value be ? GetValue(exprRef).
    let value = Q(yield* GetValue(exprRef));
    // sec-generator-types: "a
    // generator's annotation types the values the iterator YIELDS". Nothing
    // checked them, so `function* g(): uint8 { yield 'nope'; }` ran and
    // `.next().value` was the String.
    if (surroundingAgent.feature('runtime-types')) {
      value = Q(yield* EnforceYieldType(value, GetGeneratorKind() === 'async'));
    }
    // 3. Return ? Yield(value).
    return Q(yield* Yield(value));
  }
  // 1. Return ? Yield(undefined).
  return Q(yield* Yield(Value.undefined));
}

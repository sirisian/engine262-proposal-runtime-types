import { currentTypeParameterFrame, popTypeParameterFrame, pushTypeParameterFrame } from '../type-system/runtime.mts';
import { begin, end, session, sharedDomain, refused } from './collector.mts';
import { Reader } from './graph.mts';
import {
  EnsureCompletion, Throw, Value, ObjectValue, surroundingAgent, CreateDataProperty, X,
  type GCMarker, type ValueEvaluator, type NormalCompletion, type ThrowCompletion,
} from '#self';

const cycles = new WeakSet<object>();
export function isCycle(value: Value) {
  return cycles.has(value);
}

export function cycle() {
  const failure = Throw.TypeError('$1', Value('Cyclic memo evaluation'));
  cycles.add(failure.Value);
  if (failure.Value instanceof ObjectValue) X(CreateDataProperty(failure.Value, Value('name'), Value('ReactiveCycleError')));
  return failure;
}

// Retain the declaration's lexical activation, receiver and specialization.
// No suspended evaluator, promise capability or caller-owned generator is saved.
export class Memo extends Reader {
  private readonly context = surroundingAgent.runningExecutionContext.copy();
  private readonly frame = currentTypeParameterFrame();
  private readonly agent = surroundingAgent;
  private readonly evaluate: () => ValueEvaluator;
  private outcome?: NormalCompletion<Value> | ThrowCompletion;

  constructor(evaluate: () => ValueEvaluator) {
    super();
    this.evaluate = evaluate;
    this.context.CodeEvaluationState = undefined;
    this.context.promiseCapability = undefined;
  }

  mark(m: GCMarker) {
    this.inputs.forEach((_, input) => m(input));
    m(this.context);
    m(this.outcome?.Value);
    this.frame?.forEach((value) => m(value));
  }

  override invalidate() {
    super.invalidate();
    this.outcome = undefined;
    this.detach();
  }

  * pull(): ValueEvaluator {
    if (sharedDomain()) return refused();
    if (this.agent !== surroundingAgent || this.context.Realm !== surroundingAgent.currentRealmRecord) {
      return Throw.TypeError('$1', Value('A memo cannot cross its owner boundary'));
    }
    session().graph.read(this);
    if (!this.stale) return this.outcome ?? cycle();

    const saved = begin(this);
    const entry = this.context.copy();
    entry.TypeParameterFrame = this.frame;
    surroundingAgent.executionContextStack.push(entry);
    if (this.frame) pushTypeParameterFrame(this.frame);
    let cyclic;
    try {
      this.outcome = EnsureCompletion(yield* this.evaluate());
      if (this.outcome.Type === 'normal' && 'PromiseState' in this.outcome.Value) this.outcome = refused();
    } finally {
      if (this.frame) popTypeParameterFrame();
      surroundingAgent.executionContextStack.pop(entry);
      cyclic = end(this, saved);
    }
    if (cyclic && this.outcome.Type === 'normal') this.outcome = cycle();
    return this.outcome;
  }
}

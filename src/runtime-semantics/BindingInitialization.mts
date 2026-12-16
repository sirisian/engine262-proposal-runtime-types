import { RetainIteratorSource } from '../type-system/iteration-construction.mts';
import { SameContractInput, TakeNestedContractIterator, type ContractIteratorPosition } from '../abstract-ops/contract-iterator.mts';
import { SelectedContractIterator } from '../abstract-ops/runtime-types.mts';
import { JSStringValue, Value } from '../value.mts';
import {
  EnsureCompletion,
  EnvironmentRecord, StringValue, UndefinedValue,
} from '../index.mts';
import { NormalCompletion, Q } from '../completion.mts';
import { OutOfRange } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import {
  IteratorBindingInitialization_ArrayBindingPattern,
  PropertyBindingInitialization,
  RestBindingInitialization,
} from './all.mts';
import {
  Assert,
  PutValue,
  ResolveBinding,
  RequireObjectCoercible,
  GetIteratorForDestructuring,
  IteratorClose,
} from '#self';

/** https://tc39.es/ecma262/#sec-initializeboundname */
export function* InitializeBoundName(name: JSStringValue, value: Value, environment: EnvironmentRecord | UndefinedValue): PlainEvaluator {
  // 1. Assert: Type(name) is String.
  Assert(name instanceof JSStringValue);
  // 2. If environment is not undefined, then
  if (!(environment instanceof UndefinedValue)) {
    // a. Perform environment.InitializeBinding(name, value).
    yield* environment.InitializeBinding(name, value);
    // b. Return NormalCompletion(undefined).
    return NormalCompletion(undefined);
  } else {
    // a. Let lhs be ResolveBinding(name).
    const lhs = Q(yield* ResolveBinding(name, undefined, false));
    // b. Return ? PutValue(lhs, value).
    return Q(yield* PutValue(lhs, value));
  }
}

// ObjectBindingPattern :
//   `{` `}`
//   `{` BindingPropertyList `}`
//   `{` BindingRestProperty `}`
//   `{` BindingPropertyList `,` BindingRestProperty `}`
function* BindingInitialization_ObjectBindingPattern({ BindingPropertyList, BindingRestProperty }: ParseNode.ObjectBindingPattern, value: Value, environment: EnvironmentRecord | UndefinedValue, sourceResult?: object, position?: ContractIteratorPosition): PlainEvaluator {
  // 1. Perform ? PropertyBindingInitialization for BindingPropertyList using value and environment as the arguments.
  const excludedNames = Q(yield* PropertyBindingInitialization(BindingPropertyList, value, environment, sourceResult, position));
  if (BindingRestProperty) {
    Q(yield* RestBindingInitialization(BindingRestProperty, value, environment, excludedNames, sourceResult));
  }
  // 2. Return NormalCompletion(empty).
  return NormalCompletion(undefined);
}

export function* BindingInitialization(node: ParseNode.ForBinding | ParseNode.ForDeclaration | ParseNode.BindingIdentifier | ParseNode.ObjectBindingPattern | ParseNode.ArrayBindingPattern | ParseNode.BindingPattern, value: Value, environment: EnvironmentRecord | UndefinedValue, sourceResult?: object, position?: ContractIteratorPosition): PlainEvaluator {
  switch (node.type) {
    case 'ForBinding':
      if (node.BindingIdentifier) {
        return yield* BindingInitialization(node.BindingIdentifier, value, environment, sourceResult);
      }
      return yield* BindingInitialization(node.BindingPattern!, value, environment, sourceResult);
    case 'ForDeclaration':
      return yield* BindingInitialization(node.ForBinding, value, environment, sourceResult);
    case 'BindingIdentifier': {
      // 1. Let name be StringValue of Identifier.
      const name = StringValue(node);
      // 2. Return ? InitializeBoundName(name, value, environment).
      return Q(yield* InitializeBoundName(name, value, environment));
    }
    case 'ObjectBindingPattern': {
      // 1. Perform ? RequireObjectCoercible(value).
      Q(RequireObjectCoercible(value));
      // 2. Return the result of performing BindingInitialization for ObjectBindingPattern using value and environment as arguments.
      const observed = position && SameContractInput(position.input ?? Value.undefined, value) ? position : undefined;
      return yield* BindingInitialization_ObjectBindingPattern(node, value, environment, sourceResult, observed);
    }
    case 'ArrayBindingPattern': {
      // Preserve the captured iterator method across the tuple-conversion
      // fallback; acquiring it twice could repeat a getter or change targets.
      const iteratorRecord = Q(yield* GetIteratorForDestructuring(value));
      RetainIteratorSource(iteratorRecord, value, sourceResult);
      // 2. Let result be IteratorBindingInitialization of ArrayBindingPattern with arguments iteratorRecord and environment.
      const prefix = TakeNestedContractIterator(position, value) ?? SelectedContractIterator(environment, node);
      const result = EnsureCompletion(yield* IteratorBindingInitialization_ArrayBindingPattern(node, iteratorRecord, environment, prefix));
      // 3. If iteratorRecord.[[Done]] is false, return ? IteratorClose(iteratorRecord, result).
      if (iteratorRecord.Done === Value.false) {
        return Q(yield* IteratorClose(iteratorRecord, result));
      }
      // 4. Return ? result.
      return result;
    }
    default:
      throw OutOfRange.exhaustive(node);
  }
}

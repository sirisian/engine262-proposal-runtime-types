import { RecordContractInput, type ContractIteratorPosition } from '../abstract-ops/contract-iterator.mts';
import { ContractPropertySegment } from '../type-system/contract-patterns.mts';
import { EnforceInferredBinding } from '../type-system/inferred-binding.mts';
import { Value, ObjectValue, ReferenceRecord } from '../value.mts';
import { EnforceAnnotation, IsOfTypeNode, RetainContractPattern, RetainContractDefault } from '../abstract-ops/runtime-types.mts';
import { CreateRefBinding, RefBindingHolder } from '../execution-context/Environment.mts';
import { Throw } from '../host-defined/error-messages.mts';
import { NormalCompletion } from '../completion.mts';
import { StringValue, IsAnonymousFunctionDefinition } from '../static-semantics/all.mts';
import { Q } from '../completion.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { recordDeclaredType } from './LexicalDeclaration.mts';
import { SoAElementLocationFor } from './RefExpression.mts';
import {
  NamedEvaluation,
  BindingInitialization,
} from './all.mts';
import { EnsureCompletion, EvaluateResultValue, RetainBindingResult, ProjectResultDependency } from '#self';
import {
  GetV,
  GetValue,
  PutValue,
  ResolveBinding,
  InitializeReferencedBinding,
  CopyValueClassInstance,
} from '#self';
import type {
  EnvironmentRecord, FunctionDeclaration, PropertyKeyValue, UndefinedValue,
} from '#self';

/** https://tc39.es/ecma262/#sec-runtime-semantics-keyedbindinginitialization */
export function* KeyedBindingInitialization(node: ParseNode.BindingElement | ParseNode.SingleNameBinding, value: Value, environment: EnvironmentRecord | UndefinedValue, propertyName: PropertyKeyValue, sourceResult?: object, parent?: ContractIteratorPosition) {
  const position = parent?.properties?.get(ContractPropertySegment(node) ?? '');
  if (node.type === 'BindingElement') {
    // 1. Let v be ? GetV(value, propertyName).
    let valueResult = EnsureCompletion(yield* GetV(value, propertyName));
    if (valueResult.Type !== 'normal') return valueResult;
    if (position) Q(yield* RecordContractInput(position, valueResult.Value));
    RetainContractPattern(environment, node, valueResult.Value);
    ProjectResultDependency(sourceResult, propertyName, valueResult);
    let v = valueResult.Value;
    // 2. If Initializer is present and v is undefined, then
    if (node.Initializer && v === Value.undefined) {
      // a. Let defaultValue be the result of evaluating Initializer.
      valueResult = EnsureCompletion(yield* EvaluateResultValue(node.Initializer));
      if (valueResult.Type !== 'normal') return valueResult;
      v = valueResult.Value;
      if (v !== Value.undefined) RetainContractDefault(environment, node);
    }
    // 2. Return the result of performing BindingInitialization for BindingPattern passing v and environment as arguments.
    return yield* BindingInitialization(node.BindingPattern, v, environment, valueResult, position);
  } else {
    // 1. Let bindingId be StringValue of BindingIdentifier.
    const bindingId = StringValue(node.BindingIdentifier);
    // 2. Let lhs be ? ResolveBinding(bindingId, environment).
    const lhs = Q(yield* ResolveBinding(bindingId, environment, node.BindingIdentifier.strict));
    // 3. Let v be ? GetV(value, propertyName).
    let valueResult = EnsureCompletion(yield* GetV(value, propertyName));
    if (valueResult.Type !== 'normal') return valueResult;
    if (position) Q(yield* RecordContractInput(position, valueResult.Value));
    RetainContractPattern(environment, node, valueResult.Value);
    ProjectResultDependency(sourceResult, propertyName, valueResult);
    let v = valueResult.Value;
    const usedDefault = !!node.Initializer && v === Value.undefined;
    if (node.Initializer && v === Value.undefined) {
      // a. If IsAnonymousFunctionDefinition(Initializer) is true, then
      if (IsAnonymousFunctionDefinition(node.Initializer)) {
        // i. Set v to the result of performing NamedEvaluation for Initializer with argument bindingId.
        valueResult = EnsureCompletion(yield* NamedEvaluation(node.Initializer as FunctionDeclaration, bindingId));
        if (valueResult.Type !== 'normal') return valueResult;
        v = valueResult.Value;
      } else { // b. Else,
        // i. Let defaultValue be the result of evaluating Initializer.
        valueResult = EnsureCompletion(yield* EvaluateResultValue(node.Initializer));
        if (valueResult.Type !== 'normal') return valueResult;
        v = valueResult.Value;
      }
    }
    // proposal-runtime-types #sec-typed-destructuring: a `ref` member borrows
    // the LOCATION of the property on the object being destructured, rather
    // than taking its value. The borrow is of the object's own storage, which
    // is why `g(o)` suffices and `g(ref o)` is not required - lending the
    // caller's variable would be a different thing entirely, and a pattern
    // parameter decays a reference argument before the pattern is applied.
    if (node.Ref === true) {
      if (!(value instanceof ObjectValue)) {
        return Throw.TypeError('cannot take a ref of a property of a primitive');
      }
      const location = new ReferenceRecord({
        Base: value,
        ReferencedName: propertyName,
        Strict: Value.true,
        ThisValue: undefined,
        IndexOperator: undefined,
        IndexSetOperator: undefined,
        SoAElement: undefined,
      });
      if (node.TypeAnnotation) {
        const referent = Q(yield* GetValue(location));
        const ok = Q(yield* IsOfTypeNode(referent, node.TypeAnnotation.Type));
        if (!ok) {
          return Throw.TypeError('the value bound by ref to $1 does not satisfy its type annotation', bindingId);
        }
      }
      // The holder is found the way a `ref` lexical binding finds it, so a
      // pattern at the top level of a script reaches the same binding the
      // declaration created rather than being refused for the shape of its
      // environment.
      const holder = lhs.Base !== 'unresolvable' && typeof (lhs.Base as { HasBinding?: unknown }).HasBinding === 'function'
        ? RefBindingHolder(lhs.Base as EnvironmentRecord, bindingId)
        : undefined;
      if (holder === undefined) {
        return Throw.TypeError('$1 cannot be bound by ref here', bindingId);
      }
      const mutable = holder.bindings.get(bindingId)?.mutable !== false;
      CreateRefBinding(holder, bindingId, Q(yield* SoAElementLocationFor(location)), mutable);
      return NormalCompletion(undefined);
    }
    // proposal-runtime-types #sec-typed-destructuring: a member's annotation is
    // enforced at the binding boundary, as an annotated binding's is - except
    // where the member is marked OPTIONAL and the property was absent, which is
    // the rule an optional parameter already follows: the marker says the value
    // may not be there, so binding `undefined` is what it asks for.
    //
    // The marker was parsed and then ignored here, so `let { (x?: uint8) } = {}`
    // failed its annotation against the absent property's undefined - the very
    // failure the marker exists to prevent.
    const absentAndOptional = node.Optional === true && v === Value.undefined;
    if (node.TypeAnnotation && !absentAndOptional) {
      v = Q(yield* EnforceAnnotation(node.TypeAnnotation, v, valueResult));
    }
    const inferred = Q(yield* EnforceInferredBinding(node, v, usedDefault ? node.Initializer : undefined, valueResult));
    v = inferred.value;
    // 5. If environment is undefined, return ? PutValue(lhs, v).
    if (environment === Value.undefined) {
      return Q(yield* PutValue(lhs, Q(yield* CopyValueClassInstance(v))));
    }
    // #sec-value-type-copying: a destructuring pattern BINDS a name to a value
    // read out of an object, and "a read of a field or an element into any of
    // those positions is one of them". `const { p } = _o_` is `const _p_ = _o_.p`
    // written shorter and copies for the same reason.
    //
    // Unconditional here, unlike at a lexical binding: `v` came from `GetV` or
    // from a DEFAULT, and a default follows the same form rule - a name or a
    // read copies, a construction does not - which `defaultCopies` applies
    // above. There is no construction that reaches this line uncopied.
    // 6. Return InitializeReferencedBinding(lhs, v).
    const initialized = Q(yield* InitializeReferencedBinding(lhs, Q(yield* CopyValueClassInstance(v))));
    if (inferred.type) recordDeclaredType(lhs, inferred.type);
    if (node.TypeAnnotation || inferred.type) RetainBindingResult(lhs, valueResult);
    return initialized;
  }
}

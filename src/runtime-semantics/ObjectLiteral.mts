import { contextualTypeFor, evaluateTypeInitializer, RuntimeTypeOf, publishedReturnTypeOfFunction } from '../type-system/runtime.mts';
import { Value } from '../value.mts';
import { Q, X, EnsureCompletion } from '../completion.mts';
import { EvaluateResultValue } from '../type-system/result-dependencies.mts';
import { FreshObjectLiteralTarget, IntegerDefaultValue } from '../type-system/check.mts';
import { ConvertValue } from '../abstract-ops/runtime-types.mts';
import { propertyKeyValue } from '../type-system/records.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { ValueEvaluator } from '../evaluator.mts';
import { IsComposite } from '../intrinsics/Composite.mts';
import { OverloadSignatureOf } from '../abstract-ops/runtime-types.mts';
import { ObjectMemberDecoratorContext } from './PropertyDefinitionEvaluation.mts';
import { ApplyDecorators } from './ClassDefinitionEvaluation.mts';
import {
  PropertyDefinitionEvaluation_PropertyDefinitionList,
} from './all.mts';
import { FunctionDecoratorContext } from './FunctionDeclaration.mts';
import { BeginObjectResult, EndObjectResult, CompleteObjectResult, type ObjectValue, surroundingAgent, OrdinaryObjectCreate, IsArray, HasProperty, CreateDataProperty } from '#self';

/**
 * The value an unfolded member default evaluated to, keyed by its property
 * record, so the default is a constant of the program rather than a fresh value
 * per object literal. See the fill below.
 */
const evaluatedDefaults = new WeakMap<object, Value>();

/** https://tc39.es/ecma262/#sec-object-initializer-runtime-semantics-evaluation */
//   ObjectLiteral :
//     `{` `}`
//     `{` PropertyDefinitionList `}`
//     `{` PropertyDefinitionList `,` `}`
export function* Evaluate_ObjectLiteral(node: ParseNode.ObjectLiteral): ValueEvaluator {
  // 1. Let obj be OrdinaryObjectCreate(%Object.prototype%).
  const obj = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
  BeginObjectResult(obj);
  try {
    return yield* PopulateObjectLiteral(node, obj);
  } finally {
    EndObjectResult(obj);
  }
}

function* PopulateObjectLiteral(node: ParseNode.ObjectLiteral, obj: ObjectValue): ValueEvaluator {
  const { PropertyDefinitionList, Decorators } = node;
  if (PropertyDefinitionList.length > 0) {
    // 2. Perform ? PropertyDefinitionEvaluation of PropertyDefinitionList with arguments obj and true.
    Q(yield* PropertyDefinitionEvaluation_PropertyDefinitionList(PropertyDefinitionList, obj, Value.true));
  }
  // proposal-runtime-types #sec-object-types: "an object literal written AT the
  // position is fresh and is being built there, so the type supplies what the
  // literal omits". The checker marked this literal with the object type it is
  // being built at, and only when that type declares a default (#sec-object-types).
  //
  // AFTER the members, so a supplied value always wins and a default only fills
  // what the literal left out - the same order a typed composite creation uses.
  if (surroundingAgent.feature('runtime-types')) {
    const target = FreshObjectLiteralTarget(node as object);
    if (target?.Kind === 'object') {
      // The checker decides freshness. A resolved runtime context already
      // carries the converted defaults of this specialization. In particular,
      // a default referring to T must not be evaluated in the caller's scope.
      const context = contextualTypeFor(node);
      const properties = context?.Kind === 'object' ? context.Properties : undefined;
      for (const p of target.Properties) {
        if (p.initial === undefined && !p.InitializerNode) continue;
        const key = propertyKeyValue(p.key);
        if (Q(yield* HasProperty(obj, key)) === Value.true) continue;
        const formed = properties?.find((member) => member.key === p.key && member.initial !== undefined);
        let initial = formed?.initial ?? evaluatedDefaults.get(p);
        if (initial === undefined) {
          // A literal can have only static context. Close any pending
          // constant at this property type, once per property record.
          initial = IntegerDefaultValue(p.InitializerNode, p.type) ?? p.initial;
          if (initial === undefined && p.InitializerNode) {
            initial = Q(yield* evaluateTypeInitializer(p.InitializerNode, p.type, 'an object member default'));
          }
          if (initial !== undefined) evaluatedDefaults.set(p, initial);
        }
        if (initial === undefined) {
          continue;
        }
        X(CreateDataProperty(obj, key, Q(yield* ConvertValue(initial, formed?.type ?? p.type))));
      }
    }
  }
  // 3. Return obj.
  // proposal-runtime-types decorators.md "Order": members apply before their
  // container and the container last, so an object literal's own decorators run
  // once its members are in place - the same rule, and the same placement, as a
  // class and its members.
  if (surroundingAgent.feature('runtime-types') && Decorators?.length) {
    Q(yield* ApplyDecorators(Decorators, Q(yield* ObjectMemberDecoratorContext('Object', Value.undefined, obj as Value))));
  }
  const context = contextualTypeFor(node, false);
  const member = contextualTypeFor(node);
  return CompleteObjectResult(obj, context?.Kind === 'union' && member && member !== context
    ? { value: obj, context, member } : undefined);
}

/**
 * proposal-runtime-types decorators.md: `const e = @f Composite([0]);` gives
 * `Reflect.Tuple`, `const d = @f Composite({ a: 1 });` gives `Reflect.Record`.
 *
 * The decorated thing is an ordinary expression, so WHICH CONTEXT FIRES is
 * decided by the VALUE rather than by the syntax - and the array/object split
 * is exactly the one a composite's KIND already makes, which is why the intern
 * key carries it. A decorated expression that is neither reports `Object`,
 * since that is what it is.
 */
export function* Evaluate_DecoratedExpression({ Decorators, Expression }: ParseNode.DecoratedExpression): ValueEvaluator {
  const result = EnsureCompletion(yield* EvaluateResultValue(Expression as ParseNode.AssignmentExpressionOrHigher));
  if (result.Type !== 'normal') return result;
  const value = result.Value;
  if (surroundingAgent.feature('runtime-types') && Decorators?.length) {
    let target: ParseNode = Expression;
    while (target.type === 'ParenthesizedExpression') target = target.Expression;
    if (['FunctionExpression', 'ArrowFunction', 'AsyncFunctionExpression',
      'AsyncArrowFunction', 'GeneratorExpression', 'AsyncGeneratorExpression'].includes(target.type)) {
      const name = (target as { BindingIdentifier?: { name: string } }).BindingIdentifier?.name;
      // Resolve reflection through the created closure, whose effective own
      // binders and captured frame are available; the bare syntax has neither.
      const signature = Q(yield* OverloadSignatureOf(value));
      const context = Q(yield* FunctionDecoratorContext(name === undefined ? Value.undefined : Value(name), value, target, {
        ...signature, ReturnType: signature.ReturnType ?? publishedReturnTypeOfFunction(value),
      }));
      const replacement = Q(yield* ApplyDecorators(Decorators, context, true, RuntimeTypeOf(value)));
      // Only the original producing completion owns its construction choice.
      // Even returning the same value as a replacement is a new contribution.
      return replacement ?? result;
    }
    let kind = 'Object';
    if (IsComposite(value)) {
      kind = IsArray(value) === Value.true ? 'Tuple' : 'Record';
    }
    Q(yield* ApplyDecorators(Decorators, Q(yield* ObjectMemberDecoratorContext(kind, Value.undefined, value))));
  }
  return result;
}

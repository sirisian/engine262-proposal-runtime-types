import { Value } from '../value.mts';
import { Q } from '../completion.mts';
import { StringValue } from '../static-semantics/all.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { ValueEvaluator } from '../evaluator.mts';
import { CompleteClassType } from '../abstract-ops/runtime-types.mts';
import { AssociateDeclaredClass } from './RuntimeTypesDeclarations.mts';
import { ClassDefinitionEvaluation, DecoratorListEvaluation } from './all.mts';
import { ApplyDecorators, ClassDecoratorContext, type ClassAssociation } from './ClassDefinitionEvaluation.mts';
import { surroundingAgent } from '#self';

/** https://tc39.es/ecma262/#sec-class-definitions-runtime-semantics-evaluation */
// ClassExpression :
//   `class` ClassTail
//   `class` BindingIdentifier ClassTail
export function* Evaluate_ClassExpression(ClassExpression: ParseNode.ClassExpression): ValueEvaluator {
  const { BindingIdentifier, ClassTail, Decorators } = ClassExpression;
  const sourceText = ClassExpression.sourceText;
  // Runtime-types decorators apply to the completed class, as they do for a declaration
  // (decorators.md "Order"), and the reserved layout controls among them are read by the class
  // definition and never evaluated. The separate TC39 decorators feature evaluates its list
  // before the class is formed. A decorator written on a class expression never reached here,
  // the parser having dropped the list; now that it does, evaluating it the second way read
  // `@packed` as a reference to a binding named `packed`.
  const runtimeTypes = surroundingAgent.feature('runtime-types');
  const decorators = Decorators && !runtimeTypes ? Q(yield* DecoratorListEvaluation(Decorators)) : [];
  const associate: ClassAssociation | undefined = runtimeTypes ? (F, statics) => AssociateDeclaredClass(ClassExpression, F, statics) : undefined;
  let value;
  if (!BindingIdentifier) {
    // 1. Let value be ? ClassDefinitionEvaluation of ClassTail with arguments undefined and ''
    value = Q(yield* ClassDefinitionEvaluation(ClassTail, Value.undefined, Value(''), sourceText, decorators, undefined, undefined, undefined, associate));
  } else {
    // 1. Let className be StringValue of BindingIdentifier.
    const className = StringValue(BindingIdentifier);
    // 2. Let value be ? ClassDefinitionEvaluation of ClassTail with arguments className and className.
    value = Q(yield* ClassDefinitionEvaluation(ClassTail, className, className, sourceText, decorators, undefined, undefined, undefined, associate));
  }
  if (runtimeTypes) {
    Q(CompleteClassType(value));
    if (Decorators?.length) {
      const name = BindingIdentifier ? StringValue(BindingIdentifier) : Value.undefined;
      const replacement = Q(yield* ApplyDecorators(Decorators, Q(yield* ClassDecoratorContext(name, value))));
      if (replacement !== undefined) {
        return replacement;
      }
    }
  }
  return value;
}

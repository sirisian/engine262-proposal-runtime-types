import type { TypeRecord } from '../type-system/records.mts';
import { InstallTypeObjectSurface } from '../intrinsics/TypePrototype.mts';
import { RegisterStampedClass } from '../type-system/intern.mts';
import { Value } from '../value.mts';
import { PublishedClassTypeOf } from '../type-system/check.mts';
import { Q } from '../completion.mts';
import { StringValue } from '../static-semantics/all.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { ValueEvaluator } from '../evaluator.mts';
import { GetTypeObject } from '../type-system/intern.mts';
import { AssociateClassType } from '../abstract-ops/runtime-types.mts';
import { ResolveImplementedInterfaces, RuntimeClassBaseOf } from './RuntimeTypesDeclarations.mts';
import { ClassDefinitionEvaluation, DecoratorListEvaluation } from './all.mts';
import { ApplyDecorators, ClassDecoratorContext } from './ClassDefinitionEvaluation.mts';
import { ClassFamilyIdentityOf, surroundingAgent } from '#self';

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
  let value;
  if (!BindingIdentifier) {
    // 1. Let value be ? ClassDefinitionEvaluation of ClassTail with arguments undefined and ''
    value = Q(yield* ClassDefinitionEvaluation(ClassTail, Value.undefined, Value(''), sourceText, decorators));
  } else {
    // 1. Let className be StringValue of BindingIdentifier.
    const className = StringValue(BindingIdentifier);
    // 2. Let value be ? ClassDefinitionEvaluation of ClassTail with arguments className and className.
    value = Q(yield* ClassDefinitionEvaluation(ClassTail, className, className, sourceText, decorators));
  }
  // proposal-runtime-types: associate the class type with its constructor.
  if (surroundingAgent.feature('runtime-types')) {
    const published = PublishedClassTypeOf(ClassExpression as unknown as object);
    const runtimeRecord: TypeRecord = {
      Kind: 'nominal',
      Declaration: ClassExpression,
      Arguments: [],
      Constructor: value,
      DeclarationIdentity: ClassFamilyIdentityOf(value),
      // As at ClassDeclaration: the relation
      // reads these two and this record carried neither.
      Implements: Q(yield* ResolveImplementedInterfaces(ClassExpression, value)),
      InstanceFieldKeys: published?.Kind === 'nominal' ? published.InstanceFieldKeys : undefined,
      LookupOnlyMemberKeys: published?.Kind === 'nominal' ? published.LookupOnlyMemberKeys : undefined,
      Base: RuntimeClassBaseOf(value) ?? (published?.Kind === 'nominal' ? published.Base : undefined),
      Structure: published?.Kind === 'nominal' ? published.Structure : undefined,
    };
    const typeObject = GetTypeObject(runtimeRecord);
    if (!ClassExpression.TypeParameters?.TypeParameterList.length) {
      (value as unknown as { TypeRecord?: TypeRecord }).TypeRecord = runtimeRecord;
      Q(yield* InstallTypeObjectSurface(surroundingAgent.currentRealmRecord, value));
      Q(AssociateClassType(value, value));
      RegisterStampedClass(ClassExpression, value);
    } else {
      Q(AssociateClassType(value, typeObject));
    }
    if (Decorators?.length) {
      const name = BindingIdentifier ? StringValue(BindingIdentifier) : Value.undefined;
      const replacement = Q(yield* ApplyDecorators(Decorators, Q(yield* ClassDecoratorContext(name, value)), true));
      if (replacement !== undefined) {
        return replacement;
      }
    }
  }
  return value;
}

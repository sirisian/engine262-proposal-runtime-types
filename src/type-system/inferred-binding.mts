import { Q } from '../completion.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { ObjectValue, Value } from '../value.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { ClassTypeContextOf, InterfaceTypeContextOf } from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import { LookupClassType, RequireType } from '../abstract-ops/runtime-types.mts';
import { HasCompletedSequence } from './result-dependencies.mts';
import { type StructuralValueObservations, type SequenceObservation, IsOfType, BindTypeArgumentRecords, EvaluateRefinementApplication, currentTypeParameterFrame, InCapturedTypeContext, instantiateTypeInFrame } from './runtime.mts';
import { InferredConstTypeOf } from './check.mts';
import { SameArgumentList } from './relations.mts';
import { WithClassesOf, WithFoundParts } from './repeated-classes.mts';
import { makePrimitive, type TypeRecord } from './records.mts';
import { InstantiateReturnDependency, ForwardResultDependency, RetainCheckedResult, CheckedPropertyKeyOf, InstantiateCheckedBindings, InstantiateInferredType, CompleteCreatedFunctionResult, surroundingAgent } from '#self';

/** Reify the checker's compact numeric arguments before runtime admission. */
export function* NormalizeInferredClassArguments(target: TypeRecord): PlainEvaluator<TypeRecord> {
  if (target.Kind === 'nominal' && !target.LibraryName) {
    if (target.ConstructionArguments && target.Constructor instanceof Value) {
      const applied = (LookupClassType(target.Constructor) as { TypeRecord?: TypeRecord } | undefined)?.TypeRecord;
      // The constructor's arguments already went through the parameter binder.
      // In particular, its variadic slot is one bound tuple, not a new input.
      if (applied?.Kind === 'nominal' && SameArgumentList(target.Arguments, applied.Arguments, [])) return target;
    }
    const typeParameters = (target.Declaration as ParseNode.ClassDeclaration | undefined)?.TypeParameters?.TypeParameterList;
    if (typeParameters?.length && target.Arguments.length) {
      // Reification can need source constraints even when every argument was
      // inferred. Complete the declared identity before choosing that context;
      // the initializer's value must not choose its own admission target.
      target = InstantiateCheckedBindings(new Map([['target', target]]),
        surroundingAgent.runningExecutionContext.LexicalEnvironment).get('target')!;
      if (target.Kind !== 'nominal') return target;
      const captured = target.Declaration.type === 'InterfaceDeclaration' ? InterfaceTypeContextOf(target)
        : target.Constructor instanceof Value ? ClassTypeContextOf(target.Constructor) : undefined;
      const argumentsAsTypes = target.Arguments.map((arg) => typeof arg === 'number'
        ? { Kind: 'literal', Value: Value(arg), Base: makePrimitive('number') } as TypeRecord : arg);
      const bind = () => BindTypeArgumentRecords(typeParameters, argumentsAsTypes, [], 'inferred const');
      const bound = Q(yield* (captured ? InCapturedTypeContext(captured, bind) : bind()));
      target = { ...target, Arguments: bound };
    }
  }
  return target;
}

/** The type the checker inferred, with the dependencies that the running context gives it. */
export function* CompleteCheckedType(target: TypeRecord): PlainEvaluator<TypeRecord> {
  const environment = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  const unevaluated: Extract<TypeRecord, { Kind: 'nominal' }>[] = [];
  const completed = InstantiateInferredType(target, environment, unevaluated);
  if (!unevaluated.length) return completed;
  // A function evaluates its annotations when its type is first asked for, so
  // an alias that is applied only in one of them may have no evaluated type yet.
  for (const application of unevaluated) {
    Q(yield* EvaluateRefinementApplication(application, environment));
  }
  return InstantiateInferredType(target, environment);
}

/**
 * #sec-inferred-return-types: excluding a fresh accessor from eager inferred
 * object admission, by its literal name or its established computed key. The
 * declaration on a fresh accessor checks its result when called, so inferring
 * the object's type must not call that accessor now.
 */
export function WithoutFreshAccessors(target: TypeRecord, literal: ParseNode | null | undefined): TypeRecord {
  let written = literal;
  while (written?.type === 'ParenthesizedExpression') written = written.Expression;
  if (target.Kind !== 'object' || written?.type !== 'ObjectLiteral') return target;
  const accessors = new Set<ReturnType<typeof CheckedPropertyKeyOf>>();
  for (const member of written.PropertyDefinitionList) {
    const keyNode = member.type === 'PropertyDefinition' ? member.PropertyName
      : 'ClassElementName' in member ? member.ClassElementName : member;
    if (!keyNode) continue;
    const key = CheckedPropertyKeyOf(keyNode)
      ?? ('name' in keyNode ? keyNode.name : 'value' in keyNode ? String(keyNode.value) : undefined);
    if (key === undefined) continue;
    if (member.type === 'MethodDefinition' && !member.UniqueFormalParameters) accessors.add(key);
    else accessors.delete(key); // A later data property or method replaces it.
  }
  if (!accessors.size) return target;
  return { ...target, Properties: target.Properties.filter((property) => !accessors.has(property.keyDependency ?? property.key)) };
}

/** The type that a counter takes from its tests (#sec-static-type-of-an-expression), with the type arguments that are in force. */
export function CounterTypeOf(node: object): TypeRecord | null {
  const counter = InferredConstTypeOf(node);
  const parameters = currentTypeParameterFrame();
  const type = counter && parameters ? instantiateTypeInFrame(counter, parameters) : counter;
  return type?.Kind === 'primitive' ? type : null;
}

/** The inferred initialization boundary, shared by plain and extracted bindings. */
export function* EnforceInferredBinding(node: object, value: Value, initializer?: ParseNode | null, completion?: object): PlainEvaluator<{ value: Value, type?: TypeRecord }> {
  const inferred = InferredConstTypeOf(node);
  if (!inferred) return { value };
  const parameters = currentTypeParameterFrame();
  // This is the enclosing environment, not an application of any generic
  // callable stored inside the binding. Retain its own binders and substitute
  // captured inputs in both declared and published result positions.
  let target = parameters ? instantiateTypeInFrame(inferred, parameters) : inferred;
  // Preserve the checked initializer's nested nominal dependency before
  // normalization completes an outer family from the receiving environment.
  // Knowing P does not establish the local C in an inferred P<C> result.
  if (completion) target = InstantiateReturnDependency(target, ForwardResultDependency(completion, completion, initializer));
  target = Q(yield* NormalizeInferredClassArguments(target));
  target = Q(yield* CompleteCheckedType(target));
  // Const stabilizes its destination, not a replaceable callee or property
  // used by the initializer. Keep the initialization boundary.
  let writtenInitializer = initializer;
  while (writtenInitializer?.type === 'ParenthesizedExpression') writtenInitializer = writtenInitializer.Expression;
  target = CompleteCreatedFunctionResult(target, value, writtenInitializer ?? undefined);
  // Fresh accessors enforce their own results when read. Skip them only for
  // this initialization; replacements must satisfy the complete storage type.
  const admission = WithoutFreshAccessors(target, writtenInitializer);
  // Inference preserves an existing value. Do not promote an already
  // conforming plain aggregate into typed storage merely to check it.
  // Membership and its conversion fallback are one receiving operation.
  // In particular, do not ask an array getter for a second candidate.
  const sequence: SequenceObservation | undefined = (admission.Kind === 'array' || HasCompletedSequence(admission)) && value instanceof ObjectValue
    ? { object: value, elements: new Map() } : undefined;
  const observations: StructuralValueObservations | undefined = sequence ? new Map() : undefined;
  if (!Q(yield* IsOfType(value, admission, undefined, undefined, sequence, undefined, observations))) {
    const found = WithFoundParts(admission, value);
    let admitted = false;
    if (found !== admission) admitted = Q(yield* IsOfType(value, found));
    if (!admitted) value = Q(yield* RequireType(value, admission, sequence, undefined, observations));
  }
  // The completion certifies only fields admitted here. A later accessor
  // read obtains its own result and its own captured declaration identity.
  RetainCheckedResult(completion, admission);
  return { value, type: WithClassesOf(target, value) };
}

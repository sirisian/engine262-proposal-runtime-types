import { isOrdinaryObject } from '../abstract-ops/objects.mts';
import { CreateBuiltinFunction, InstallValueClassPrivateMethods, RecordClassConstructors } from '../abstract-ops/function-operations.mts';
import type { ExecutionContext } from '../execution-context/ExecutionContext.mts';
import { Assert } from '../abstract-ops/notational-conventions.mts';
import { GenericMapTypeOf } from '../abstract-ops/generic-map.mts';
import type { PrivateEnvironmentRecord } from '../execution-context/PrivateEnvironment.mts';
import { EnvironmentRecord, DeclarativeEnvironmentRecord, FunctionEnvironmentRecord, RefBindingHolder, DeclarativeBindingIdentity, UninitializedBindingIdentity } from '../execution-context/Environment.mts';
import { TypeNameEnvironmentFor } from '../execution-context/TypeNames.mts';
import { isRationalObject, rationalWidthOf } from '../intrinsics/Rational.mts';
import { ApplyClassToRecords, ExtendAppliedInterface, FamilyCasesOf, InterfaceOpenApplicationsOf, InterfaceOpenBasesOf, SpecializedClassConstructor, ResolveInterfaceDeclaration, InterfaceTypeContextOf, IsPendingInterfaceShape } from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import { sourceTextOf } from '../parser/TokensOf.mts';
import { FirstEvaluabilityViolation } from '../static-semantics/PreprocessorEvaluability.mts';
import { OutOfRange } from '../utils/language.mts';
import { StampTypedArray } from '../abstract-ops/array-view.mts';
import { SoAStorageOf, SoAElementBackingOf } from '../intrinsics/SoA.mts';
import { PlacementBackingOf } from '../abstract-ops/placement.mts';
import { ArraySpanBackingOf, ArrayViewBackingOf } from '../abstract-ops/array-view.mts';
import {
  BigIntValue, BooleanValue, JSStringValue, NumberValue, ObjectValue, SymbolValue, Value,
  TypedNumberValue, TypedStringValue, TypedBigIntValue, TypedSymbolValue, TypedBooleanValue, ReferenceValue, isTypedNumber, unwrapToNumber,
  TypedString, TypedBigInt,
  Descriptor, type PropertyKeyValue, type PrivateName } from '../value.mts';
import { VectorValue } from '../value.mts';
import { CreateDecimalValue, isDecimalObject } from '../intrinsics/Decimal.mts';
import { CreateComplexValue, isComplexObject } from '../intrinsics/Complex.mts';
import { isRangeObject } from '../intrinsics/Range.mts';
import { CreateFloat128Value, isFloat128Object } from '../intrinsics/Float128.mts';
import { CreateRationalValue } from '../intrinsics/Rational.mts';
import { Q, X , ThrowCompletion } from '../completion.mts';
import { Evaluate, type Evaluator, type PlainEvaluator, type ValueEvaluator } from '../evaluator.mts';
import { CallEvaluator } from '../evaluator-trampoline.mts';
import { ArrayCreate, CreateDataPropertyOrThrow, OrdinaryObjectCreate, OrdinaryGetPrototypeOf, CreateArrayFromList, SetIntegrityLevel, PrivateFieldAdd, IsArray, LengthOfArrayLike } from '../abstract-ops/all.mts';
import { EnsureCompletion } from '../completion.mts';
import { isArrayExoticObject } from '../abstract-ops/array-objects.mts';
import { CopyValueClassInstance, ValueAggregateOf } from '../abstract-ops/testing-comparison.mts';
import { ConvertValue, DeclaredInverseOf, classFrameOfObject, OverloadSignatureOf, DispatchSignaturesOf, functionTypeParameters, AdoptedTypeParametersOf, MetadataAsObject, RequireType, ApplyMetaHook, MetadataShape, MetadataRangeElementShape, MetadataSatisfiesShape, NormalizeMetadataRecord, CheckMetadataRecord, SnapshotMetadataValue, IsMetadataAtom } from '../abstract-ops/runtime-types.mts';
import { PrepareExplicitCall } from '../runtime-semantics/CallExpression.mts';
import { SelectClassCase, SelectionOfValue, WithSelectedInvocation } from '../abstract-ops/callable-selection.mts';
import { metadataAsObjectRecord } from '../runtime-semantics/ApplyStringOrNumericBinaryOperator.mts';
import { skipDebugger } from '../evaluator.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { Intrinsics } from '../abstract-ops/realms.mts';
import { FreeReferences } from '../static-semantics/PreprocessorEvaluability.mts';
import { ApplyValidateHook, HasMetaHooks, MetaTypeClaiming, CheckedConvertValue, CrossBareValueIntoParameterization, GoverningMetaTypes, LookupClassType, MetaTypeGoverns, MetadataPortion, RefinedType, RegisteredEnumOf } from '../abstract-ops/runtime-types.mts';
import { CompositeTypeRecordOf } from '../intrinsics/Composite.mts';
import { isTokenStream } from '../intrinsics/TokenStream.mts';
import { MetadataObjectFor } from '../runtime-semantics/ClassDefinitionEvaluation.mts';
import { ResolveConstructorOperand, GenericClassDeclarationOf, MaterializeSpecialization, ClassTypeEnvironmentOf, ClassTypeContextOf, ClassCaseApplication } from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import {
  CollectOpenApplications, CompleteOpenApplication, OpenApplicationRecord, OpenArgumentHasDomain, RetainOpenApplication,
  type OpenBinding, type OpenCallee, type OpenGuard,
} from './open-applications.mts';
import { CompositeMembership } from './composite-membership.mts';
import { BuilderOperand, WithBuilderCalls } from './recursive-builders.mts';
import { PrimitiveDeclaresParameters } from './specialization-patterns.mts';
import { evaluatedNumberFits, type OverloadSignature } from './overloads.mts';
import { IsIntegerConstantBinding, DefaultInitializerFor, EvaluatedDefaultValue, IntegerDefaultValue, PublishedReturnTypeOf, SelectedObjectLiteralContext, TypePatternLiteralOf } from './check.mts';
import { EvaluateGenericSource } from './check-pass.mts';
import type { GenericTypeCapture, TypeParameterRecord } from './records.mts';
import { FirstNonEvaluableValue } from './evaluable-fragment.mts';
import { BuilderEvaluabilityViolation } from './builder-evaluability.mts';
import { HasFixedInteger } from './published-constants.mts';
import { DecidingClauses, ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { BeginFragmentEvaluation, EndFragmentEvaluation } from './fragment-library.mts';
import type { ParameterRecord, SignatureRecord, TupleElementRecord, TypeRecord } from './records.mts';
import { joinTypes } from './logical-types.mts';
import { literalFitsNumericType, scalarContribution, scalarDomain, keyAdmittedBy, isNumericValueType } from './literal-fit.mts';
import { InjectedClassOf, instantiateClassBodySelf, CanonicalWidthArgument, numericArgumentValue, orderKey, typeParameterRecordsOf, setCompositeInterfaceForm, compositeTreeShape, ArgumentWeight, GROWING_APPLICATION_LIMIT, setDeferredOperatorImpl, isOpenType, mentionsTypeParameter, substituteFreeTypeParameters } from './records.mts';
import {
  ConsumeEvaluationSteps, IsBudgetExhausted, BeginTypeEvaluation, EndTypeEvaluation, EnterTypeComputation, ExitTypeComputation, EvaluateWithTypeBudget,
} from './budget.mts';
import { SequenceAssignment } from './sequence-assignment.mts';
import { libraryTypeParameterNames, needsComputedArgumentKinds, typeArgumentCore, writtenArgumentParameter, typeArgumentNameOf, assignTypeArguments } from './type-argument-order.mts';
import { FirstInvalidAliasCycle, IsReferenceClass, IsSharableValueType, IsValueType, LayoutOf, setLayoutSubstituter, SubclassAddsStorageOver } from './layout.mts';
import { type MetadataRecord, restElementType, UnderlyingOf } from './records.mts';
import { inferRegExpLiteralType } from './regexp-inference.mts';
import {
  protocolInterfaceRecord, identityRecord, getParsedIdentityDeclaration, isIterationInterfaceName,
} from './iteration-types.mts';
import {
  anyType, builtinTypeRecord, badKindedArgument, libraryTypeRecord, makePrimitive, voidType, displayType, validateVectorType, namedNumericLiteralRecord, propertyKeyValue, parameter } from './records.mts';
import { CanonicalizeType, FlattenUnionMembers, GetTypeObject, isTypeObject, isClassTypeObject, TypeObjectOfDenotation } from './intern.mts';
import { invalidTupleRest } from './tuple-rests.mts';
import { CompletionGroup, HasCompletedSequence, IsWrittenNumberArgument, PreferredConstructionAlternative, type ConstructionSelections } from './result-dependencies.mts';
import { RegisterSourceWherePredicate, BeginWhereDefaultObservation, EndWhereDefaultObservation, IsAdmittedWherePredicate, AdmitWherePredicate } from './where-predicates.mts';
import { TupleStorageShapeOf, TupleFixedPositions, TupleSequenceLengthRange, TupleLengthRange, TupleStorageTypeAt, TuplePrefixLength, TupleSuffixLength, TuplePrefixElement, TupleDefaultPlacementError, type TupleStorageShape } from './tuple-storage.mts';
import { MetadataStorageKey, MetadataKey, MetadataEntries } from './metadata-keys.mts';
import { GenericWhereVerified } from './generic-where.mts';
import { CreateGenericAliasRecord, GenericAliasContextOf } from './generic-alias-context.mts';
import { AliasFormationFor, BeginAliasFormation, EndAliasFormation, MatchingAliasExpansion, CompleteAliasFormation, type AliasExpansion } from './alias-formation.mts';
import { bindLibraryTypeArguments, libraryTypeParameters } from './library-type-arguments.mts';
import { ClassBodySelfOwner, MergePartialStructures, RuntimePartialContributions, IsPartialDeclaration } from './partial-types.mts';
import { wrapToType } from './arithmetic.mts';
import { isFloatTypeName } from './numeric-signatures.mts';
import { bindFromWithin, IsMissing, receivedAt, unifyTypeParameters, mentionsParameterNamed, KeepsLiteral, ElementFormalOf, ShapeOf, unsupplied, type ArgumentValues } from './unify.mts';
import { IsInTypedSource } from './checked-code.mts';
import { InstantiateCheckedBindings, InstantiateLexicalSymbolKeys } from './checked-bindings.mts';
import { ClassTypeOfPrototype, WithClassesByDeclaration, WithClassesOf } from './repeated-classes.mts';
import { beginResolvingAlias, endResolvingAlias, resolvingAlias, tieAliasKnot, resolvedAliasContext, resolvedNamespaceAliasContext, resolvedDeclaration, declarationModuleEnvironment } from './resolving-aliases.mts';
import { PublishedClassDenotation, NamespaceClassDenotation } from './class-denotation.mts';
import { TypeResultContextOf } from './type-result-context.mts';
import { ReflectionContextRecordOf } from './reflection-contexts.mts';
import { isRangeShapeName, rangeMatchesBoundArguments, rangeShapeMatches } from './range-bounds-match.mts';
import { IsAssignable, COLLECTION_LIBRARY_NAMES, RefinedBaseOf } from './relations.mts';
import { SelfThisTypeRecord } from './check.mts';
import { SameType } from './relations.mts';
import { IsConstructViewSubtype, IsSubtype } from './relations.mts';
import { CloseInferredNominal } from './inferred-nominals.mts';
import { intrinsicDeclarationRecord, intrinsicDeclarationName } from './records.mts';
import { prepareFamilyPattern, finishFamilyPattern, FamilyWildcardName, FamilyPatternError, enterFamilyPattern, leaveFamilyPattern, deferredFamilyDefault, deferredDeclarationDefault, deferredOverUnboundParameter } from './family-patterns.mts';
import { bindIntrinsicArguments, intrinsicParameters, isHigherKindedArgument, isWidthArgument, isIntrinsicNamespace } from './intrinsic-generics.mts';
import { rememberDeclaredConstraint } from './records.mts';
import { matchesFamilyPattern } from './family-patterns.mts';
import { SameTypeStructural } from './relations.mts';
import { MethodContractDeclaration, operationBody, appendOperations, constructAlternatives, constructResult, type OperationSlots, type FunctionRecord, type ConstructContract } from './records.mts';
import {
  LexicalClassFamily, ClassDeclarationIdentity, ClassFamilyOf, ClassFamilyIdentityOf, ClassFamilyConstructorOf, DeclaredReferenceLocationType, OrdinaryRestsOf, ScalarRestsOf, ScalarRestShape, type ScalarRestPattern, type ScalarRestStorage,
  Call, Get, GetValue, HasProperty, IsCallable, IsConstructor, IsDataDescriptor, OrdinaryFunctionCreate, R, ResolveBinding, SameValue, surroundingAgent, Throw, ToBoolean, SymbolKeyDependencyOf,
  NormalCompletion, RetainCheckedResult,
} from '#self';

/**
 * proposal-runtime-types #sec-isoftype
 * Determines whether a value is a value of the type. Until the numeric value
 * types exist as distinct values, a Number within the
 * range of an integer type counts as a member; the divergence is deliberate
 * and temporary.
 */
// proposal-runtime-types: type parameter substitution. Instantiating a
// generic alias pushes a frame mapping each parameter name to its argument's
// record and evaluates the alias body; identical instantiations therefore
// produce the same record and intern to the same Type Object.
const typeParameterFrames: Map<string, TypeRecord>[] = [];

/**
 * proposal-runtime-types #sec-overloading-on-return-type: the contextual type
 * of a call is "the type its position requires", and the resolver needs it
 * WHILE the call is evaluated rather than after - by the time a binding
 * boundary converts the result, the overload has already been chosen.
 *
 * A stack rather than a single value, because an initializer may contain
 * another call: `const a: string = f(g())` gives `f` the string context and
 * `g` whatever `f`'s parameter says, and the inner one must not see the outer's.
 * Modelled on typeParameterFrames above, which solves the same shape of
 * problem for generic parameters.
 */
const contextualTypes: { type: TypeRecord | null, node: object | undefined, storeType?: () => TypeRecord | null }[] = [];

/**
 * Bracket an evaluation whose position requires _t_, or nothing where it does
 * not. _node_ is the expression AT that position - the initializer, the return
 * operand, the right operand, the element - and a consumer that names its own
 * node (contextualTypeFor) reads the type only for that node: #sec-contextual-
 * types lists POSITIONS, and "any other position" has none. Without the tag a
 * push applied to every expression nested under the position, so a `new
 * Box("s");` statement inside `function g(): Box.<uint8>` read g's return type
 * as its own and refused the String. A push with no node keeps the older,
 * leaky reading for the consumers that still use currentContextualType.
 */
export function pushContextualType(t: TypeRecord | null, node?: object, storeType?: () => TypeRecord | null): void {
  contextualTypes.push({ type: t, node, storeType });
}

/**
 * #sec-contextual-types: the type that a conversion converts to, as its operand
 * has it. The operand is evaluated on its own, and only a call that has a
 * signature for each of several results takes the one of that type.
 */
const conversionTargets = new WeakSet<TypeRecord>();
export function ConversionTargetContext(t: TypeRecord): TypeRecord {
  const target = { ...t };
  conversionTargets.add(target);
  return target;
}
export function IsConversionTargetContext(t: TypeRecord | undefined): boolean {
  return t !== undefined && conversionTargets.has(t);
}

/** A reference can be rebound before a selected constant is evaluated. */
export function currentStoreType(): (() => TypeRecord | null) | undefined {
  return contextualTypes[contextualTypes.length - 1]?.storeType;
}

export function popContextualType(): void {
  contextualTypes.pop();
}

/** The type the innermost bracketed position requires, or undefined - whatever node it was pushed for. */
export function currentContextualType(): TypeRecord | undefined {
  const top = contextualTypes[contextualTypes.length - 1];
  return top?.type ?? undefined;
}

/**
 * The type _node_'s own position requires, or undefined. The innermost push
 * answers when it was made for _node_, or for an ancestor reached from _node_
 * through the forms the checker's staticTypeIn is transparent to: a
 * parenthesized expression, an arm of a conditional, an operand of `&&`, `||`
 * or `??`, the last expression of a comma. A push with no node answers for any
 * node, as it always did.
 */
function selectedLiteralContext(node: object | undefined, context: TypeRecord | null): TypeRecord | undefined {
  const selected = node && SelectedObjectLiteralContext(node);
  if (!selected || context?.Kind !== 'union') return context ?? undefined;
  const frame = currentTypeParameterFrame() ?? new Map<string, TypeRecord>();
  const substituted = substituteFreeTypeParameters(selected, frame, undefined, declarationBindings.get(frame) ?? new Map())!;
  // The selected syntax owns checking identities. Match the actual alternative
  // with the keys of this activation, without rewriting the shared template.
  const closed = InstantiateLexicalSymbolKeys(substituted, surroundingAgent.runningExecutionContext.LexicalEnvironment);
  const matches = new Set<TypeRecord>();
  const seen = new Set<TypeRecord>();
  const find = (type: TypeRecord): void => {
    if (seen.has(type)) return;
    seen.add(type);
    if (type.Kind === 'union') {
      type.Members.forEach(find); return;
    }
    // A source interface template has no evaluated declaration identity yet.
    // Match it in the current runtime context, retaining that context's actual
    // identity and captured arguments. Multiple matching instances are not a
    // basis for selecting whichever one appeared first.
    const template = closed.Kind === 'nominal' && type.Kind === 'nominal'
      && closed.DeclarationIdentity === undefined && closed.Declaration === type.Declaration
      ? { ...closed, DeclarationIdentity: type.DeclarationIdentity } : closed;
    if (SameType(template, type)) matches.add(type);
  };
  find(context);
  return matches.size === 1 ? [...matches][0] : context;
}

export function contextualTypeFor(node: object | undefined, selectLiteral = true): TypeRecord | undefined {
  const top = contextualTypes[contextualTypes.length - 1];
  if (!top) {
    return undefined;
  }
  if (top.node === undefined) {
    return selectLiteral ? selectedLiteralContext(node, top.type) : top.type ?? undefined;
  }
  let n: object | undefined = node;
  while (n) {
    if (n === top.node) {
      return selectLiteral ? selectedLiteralContext(node, top.type) : top.type ?? undefined;
    }
    const parent = (n as { parent?: object }).parent;
    if (!parent) {
      break;
    }
    const pt = (parent as { type?: string }).type;
    const p = parent as { ShortCircuitExpression?: object, Expression?: object, ExpressionList?: readonly object[] };
    // #sec-completiontypeof: context reaches only the value-producing tails.
    const completion = parent as { Expression?: object, StatementList?: readonly ParseNode[],
      Statement_a?: object, Statement_b?: object, LabelledItem?: object, Block?: object,
      Catch?: object, CatchClauses?: readonly object[], CaseBlock?: object,
      CaseClauses_a?: readonly object[], CaseClauses_b?: readonly object[], DefaultClause?: object, star?: boolean };
    const statements = completion.StatementList;
    const last = statements?.at(-1);
    const label = (parent as { parent?: ParseNode.LabelledStatement }).parent;
    const consumedBreak = last?.type === 'BreakStatement'
      && (!last.LabelIdentifier || label?.type === 'LabelledStatement' && label.LabelledItem === parent
        && label.LabelIdentifier.name === last.LabelIdentifier.name);
    const tail = consumedBreak ? statements?.at(-2) : last;
    const completionChild = pt === 'ExpressionStatement' && completion.Expression === n
      || (pt === 'Block' || pt === 'CaseClause' || pt === 'DefaultClause') && tail === n
      || pt === 'IfStatement' && (completion.Statement_a === n || completion.Statement_b === n)
      || pt === 'LabelledStatement' && completion.LabelledItem === n
      || pt === 'TryStatement' && (completion.Block === n || completion.Catch === n || completion.CatchClauses?.includes(n))
      || pt === 'Catch' && completion.Block === n
      || pt === 'SwitchStatement' && completion.CaseBlock === n
      || pt === 'CaseBlock' && (completion.DefaultClause === n || completion.CaseClauses_a?.includes(n) || completion.CaseClauses_b?.includes(n))
      || pt === 'DoExpression' && !completion.star && completion.Block === n;
    const transparent = completionChild || pt === 'ParenthesizedExpression'
      || (pt === 'DecoratedExpression' && p.Expression === n)
      || (pt === 'ConditionalExpression' && n !== p.ShortCircuitExpression)
      || pt === 'LogicalANDExpression' || pt === 'LogicalORExpression' || pt === 'CoalesceExpression'
      || (pt === 'CommaOperator' && p.ExpressionList !== undefined && p.ExpressionList[p.ExpressionList.length - 1] === n);
    if (!transparent) {
      break;
    }
    n = parent;
  }
  return undefined;
}

/**
 * The contextual type a CALL or a CONSTRUCTION hands to its callee. EvaluateCall
 * and EvaluateNew have the expression node and read its position
 * (contextualTypeFor); the callee's [[Call]] or [[Construct]] does not, and the
 * bindings are made there. Set immediately before the call and taken at the
 * callee's entry - by FunctionCallSlot for the body's inference, by
 * SpecializationForConstruction for a generic class, and discarded by any other
 * entry - and cleared by the caller after the call returns, so nothing stale
 * survives the expression.
 */
let pendingCalleeContext: TypeRecord | undefined;
export function SetPendingCalleeContext(t: TypeRecord | undefined): void {
  pendingCalleeContext = t;
}
export function TakePendingCalleeContext(): TypeRecord | undefined {
  const t = pendingCalleeContext;
  pendingCalleeContext = undefined;
  return t;
}
/**
 * The call's context, carried from FunctionCallSlot (which takes the pending
 * one at the callee's entry) to EvaluateBody (which reads it FIRST, before the
 * parameters' defaults run any code that could set another).
 */
let bodyContext: TypeRecord | undefined;
export function SetBodyContext(t: TypeRecord | undefined): void {
  bodyContext = t;
}
export function TakeBodyContext(): TypeRecord | undefined {
  const t = bodyContext;
  bodyContext = undefined;
  return t;
}

/**
 * proposal-runtime-types: make a set of type-parameter bindings
 * active while some evaluation runs (a generic function call evaluates its
 * parameter types, body, and return type over its inferred bindings). Mirrors the
 * frame InstantiateGenericAlias pushes for an alias body.
 */
/** The nesting depth of type-parameter frames: the specialization depth a body is running at. */
export function typeParameterFrameDepth(): number {
  return typeParameterFrames.length;
}

/**
 * #sec-evaluation-budget: a declaration that specializes ITSELF without end - `grow.<...Ts, uint8>`
 * inside `grow` - must be stopped by the budget with a diagnostic, never by the
 * host's stack. Nested specialized calls each push a frame, so the frame depth
 * is the specialization depth; beyond this limit the application is refused.
 */
const SPECIALIZATION_DEPTH_LIMIT = 100;
export function specializationDepthExhausted(): ThrowCompletion | null {
  if (typeParameterFrames.length > SPECIALIZATION_DEPTH_LIMIT) {
    return Throw.TypeError('$1', Value('the evaluation budget is exhausted: a declaration specializes itself without end'));
  }
  return null;
}

// A capture frame alone loses wildcard inputs and uncaptured components.
// The original selection is active during call setup. Suspended invocations
// retain their own declaring bindings before this frame is popped.
const callableCaseInputs = new WeakMap<ReadonlyMap<string, TypeRecord>, { fn: object, args: readonly TypeRecord[] }>();

export function RetainCallableCaseInputs(fn: object, frame: ReadonlyMap<string, TypeRecord>, args: readonly TypeRecord[]): void {
  callableCaseInputs.set(frame, { fn, args });
}

export function CallableCaseInputs(fn: object, frame?: ReadonlyMap<string, TypeRecord>): readonly TypeRecord[] | undefined {
  if (frame) {
    const selected = callableCaseInputs.get(frame);
    return selected?.fn === fn ? selected.args : undefined;
  }
  for (let i = typeParameterFrames.length - 1; i >= 0; i--) {
    const selected = callableCaseInputs.get(typeParameterFrames[i]);
    if (selected?.fn === fn) return selected.args;
  }
  return undefined;
}

export function pushTypeParameterFrame(frame: Map<string, TypeRecord>): void {
  typeParameterFrames.push(frame);
}

export function popTypeParameterFrame(): void {
  typeParameterFrames.pop();
}

// #sec-computed-constraints: a call binds the type parameters of its callee from
// what belongs to this call, and a caller can have a parameter of the same name.
// So each call says which frames are its own.
const framesOfCalls = new WeakMap<object, object>();
let entered: { readonly call: object | undefined, readonly frames: number } | undefined;
/** Record that a frame holds the type arguments of one call, written there or established by the checker. */
export function MarkCallFrame(frame: object, call: object): void {
  framesOfCalls.set(frame, call);
}
/** The arguments of a call have run and its callee comes next. The caller still runs here, which a tail call leaves. */
export function EnterCallee(call: object | undefined): void {
  entered = { call, frames: surroundingAgent.runningExecutionContext.TypeFramesAtStart };
}
/** No function is being entered for a call any more: it has returned, or a built-in runs that calls others itself. */
export function LeaveCallee(): void {
  entered = undefined;
}
/** Evaluate the arguments of a call. They belong to the caller, and don't see the type arguments of the callee. */
export function* WithoutCallFrame<T>(call: object | undefined, work: () => Evaluator<T>): Evaluator<T> {
  const top = typeParameterFrames[typeParameterFrames.length - 1];
  if (!top || !call || framesOfCalls.get(top) !== call) return yield* work();
  typeParameterFrames.pop();
  try {
    return yield* work();
  } finally {
    typeParameterFrames.push(top);
  }
}
/** The code of a context begins with the frames that are there now. */
export function StartTypeFrames(context: ExecutionContext): void {
  context.TypeFramesAtStart = typeParameterFrames.length;
}
/** The first frame that belongs to the function being entered. Those below it are its callers'. */
export function TakeFramesOfCall(): number {
  const from = entered;
  entered = undefined;
  const { length } = typeParameterFrames;
  const top = typeParameterFrames[length - 1];
  const call = top && framesOfCalls.get(top);
  if (call) return call === from?.call ? length - 1 : length;
  // A built-in calls without an expression. What came after the start of the
  // code that calls was pushed for the callee, as the frame of its class is.
  return Math.min(from ? from.frames : surroundingAgent.executionContextStack.at(-2)?.TypeFramesAtStart ?? 0, length);
}
/** Take a binding back, by name and by declaration. */
export function UnbindTypeParameter(frame: Map<string, TypeRecord>, parameter: ParseNode.TypeParameter): void {
  frame.delete(parameter.BindingIdentifier.name);
  declarationBindings.get(frame)?.delete(parameter);
}
/** Whether a frame binds this very declaration of a type parameter. */
export function FrameBindsDeclaration(frame: ReadonlyMap<string, TypeRecord>, parameter: ParseNode.TypeParameter): boolean {
  return !!declarationBindings.get(frame)?.has(parameter);
}

/**
 * proposal-runtime-types #sec-generics: the bindings currently in scope, or
 * undefined where none are.
 *
 * A specialized declaration's parameters are in scope "within the body and
 * signatures of its declaration", and a body runs long after the declaration
 * was evaluated - so a function created while a specialization's frame is
 * active captures it here and pushes it again at each call. That is what
 * carries `W` into a method body rather than only into the heritage clause.
 */
/**
 * proposal-runtime-types #sec-generics: the bindings a declaration takes when
 * it is used with NO argument list, or undefined where it needs one.
 *
 * A declaration every one of whose parameters has a default has a meaning
 * without arguments - `class C<T = uint8>` used as `new C()`, and `type A<T =
 * uint8>` used as `A`. One parameter without a default is enough to need an
 * application, since nothing would bind it.
 *
 * Each default resolves with the bindings made so far in scope, so a later
 * default may name an earlier parameter.
 */
export function* AllDefaultsFrame(declaration: unknown): PlainEvaluator<Map<string, TypeRecord> | undefined> {
  const params = (declaration as { TypeParameters?: { TypeParameterList?: readonly ParseNode.TypeParameter[] } | null })
    ?.TypeParameters?.TypeParameterList;
  if (!params || params.length === 0) {
    return undefined;
  }
  if (!params.every((p) => (p as unknown as { TypeParameterDefault?: unknown }).TypeParameterDefault)) {
    return undefined;
  }
  const frame = new Map<string, TypeRecord>();
  Q(yield* BindTypeArgumentRecordsInto(params, [], [], frame, 'the default application'));
  return frame;
}

// Frames whose bindings no program wrote: what the checker found for a call, and
// what the location of a reference declares. The call judges them against the
// bounds when it binds its parameters, and they leave this map then.
const foundFrames = new WeakMap<ReadonlyMap<string, TypeRecord>, 'checker' | 'reference'>();
export function MarkFoundFrame(frame: ReadonlyMap<string, TypeRecord>, by: 'checker' | 'reference'): void {
  foundFrames.set(frame, by);
}
/** The frames from an index on that hold bindings still to be judged. */
export function UnjudgedFrames(from: number): readonly ReadonlyMap<string, TypeRecord>[] {
  return typeParameterFrames.slice(from).filter((frame) => foundFrames.has(frame));
}

// Name lookup and capture identity are distinct: an inner T shadows reads of
// T, but cannot replace a capture of an outer declaration. Keep identities on
// frames, never on interned Type Records, and preserve them when copying.
const declarationBindings = new WeakMap<ReadonlyMap<string, TypeRecord>, Map<ParseNode.TypeParameter | ParseNode.CaptureBinding, TypeRecord>>();
// Newly parsed source (direct eval) has no syntax edge to its outer generic
// declarations. The selected arguments belong to the actual lexical activation,
// not an equal Type Object, caller frame or another use of the same declaration.
const environmentTypeParameters = new WeakMap<EnvironmentRecord, ReadonlyMap<string, TypeRecord>>();

const additionalFunctionParameters = new WeakMap<object, readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[]>();

/** Meta hooks and primitive operators bind their header parameters per call. */
export function RegisterFunctionTypeParameterScope(fn: object, parameters: readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[]): void {
  additionalFunctionParameters.set(fn, parameters);
}

export function FunctionTypeParameterDeclarations(fn: object): readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[] {
  const declaration = (fn as { ECMAScriptCode?: { parent?: { TypeParameters?: ParseNode.TypeParameters } } }).ECMAScriptCode?.parent;
  return [...functionTypeParameters(fn as never) ?? [], ...declaration?.TypeParameters?.Captures ?? [], ...additionalFunctionParameters.get(fn) ?? []];
}

export function TypeParametersOfEnvironment(environment: EnvironmentRecord): readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[] {
  return environment.TypeParameterList ?? (environment instanceof FunctionEnvironmentRecord
    ? FunctionTypeParameterDeclarations(environment.FunctionObject) : []);
}

export function TypeParameterArgumentAt(environment: EnvironmentRecord, name: string): TypeRecord | undefined {
  const parameter = TypeParametersOfEnvironment(environment).find((entry) => entry.BindingIdentifier.name === name);
  const frame = environmentTypeParameters.get(environment);
  return parameter && frame ? frame.get(name) : undefined;
}

/** The caller supplies this declaration's own argument frame. Its slots may
 * still be filled left to right; an unavailable slot does not borrow a caller. */
export function NewTypeParameterEnvironment(outer: EnvironmentRecord,
  parameters: readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[],
  frame: ReadonlyMap<string, TypeRecord>): DeclarativeEnvironmentRecord {
  const environment = new DeclarativeEnvironmentRecord(outer);
  environment.TypeParameterList = parameters;
  environmentTypeParameters.set(environment, frame);
  return environment;
}

export function* TypeParameterValue(bound: TypeRecord): PlainEvaluator<Value> {
  if (isValueParameterBinding(bound)) {
    if (bound.Kind === 'literal') return bound.Value;
    if (bound.Kind === 'tuple') return Q(yield* ValuePackView(bound));
    if (bound.Kind === 'object') return Q(yield* MetadataCaptureView(bound));
  }
  return GetTypeObject(bound);
}

export function RetainTypeParameterEnvironment(environment: EnvironmentRecord,
  frame: ReadonlyMap<string, TypeRecord> | undefined = currentTypeParameterFrame()): void {
  if (!frame) return;
  const parameters = TypeParametersOfEnvironment(environment);
  if (parameters?.length) environmentTypeParameters.set(environment, TypeParameterBindingsFor(parameters, frame));
}

export function RetainFunctionTypeParameterEnvironment(fn: object): void {
  if (FunctionTypeParameterDeclarations(fn).length === 0) return;
  for (let environment: EnvironmentRecord | null = surroundingAgent.runningExecutionContext.LexicalEnvironment; environment; environment = environment.OuterEnv) {
    if (environment instanceof FunctionEnvironmentRecord) {
      if (environment.FunctionObject === fn) RetainTypeParameterEnvironment(environment);
      return;
    }
  }
}

/** Read declaration evidence only: no HasBinding, GetBindingValue, getter or
 * type computation. A nearer binding or opaque environment blocks fallback. */
export function LexicalTypeParameterArgument(environment: EnvironmentRecord | undefined, name: string): TypeRecord | undefined {
  const key = Value(name);
  for (let at: EnvironmentRecord | null | undefined = environment; at; at = at.OuterEnv) {
    if (!(at instanceof DeclarativeEnvironmentRecord) || at.bindings.has(key)) return undefined;
    const parameters = TypeParametersOfEnvironment(at);
    const parameter = parameters?.find((entry) => entry.BindingIdentifier.name === name);
    if (parameter) {
      const frame = environmentTypeParameters.get(at);
      return frame?.get(name);
    }
  }
  return undefined;
}
// Adopted binders occupy the literal's lexical scope, although their source
// declarations belong to its supplying signature. Keep this correspondence
// with each value's captured context, never on the shared source tree.
const adoptedParameterScopes = new WeakMap<ReadonlyMap<string, TypeRecord>, Map<ParseNode, readonly ParseNode.TypeParameter[]>>();

export function retainAdoptedParameterScope(fn: object, parameters: readonly ParseNode.TypeParameter[]): void {
  const callable = fn as { ECMAScriptCode?: ParseNode | null, TypeParameterFrame?: Map<string, TypeRecord> };
  const owner = callable.ECMAScriptCode?.parent;
  if (!owner || parameters.length === 0) return;
  const frame = copyTypeParameterFrame(callable.TypeParameterFrame ?? new Map());
  let scopes = adoptedParameterScopes.get(frame);
  if (!scopes) adoptedParameterScopes.set(frame, scopes = new Map());
  scopes.set(owner, parameters);
  callable.TypeParameterFrame = frame;
}
// A partial can execute for multiple evaluated families and applications. Its
// self type belongs to the captured frame, not a source-node singleton or an
// ordinary name binding that could change value-position lookup.
const partialSelfBindings = new WeakMap<ReadonlyMap<string, TypeRecord>, Map<ParseNode.ClassDeclaration, TypeRecord>>();

export function BindPartialClassSelf(frame: ReadonlyMap<string, TypeRecord>, declaration: ParseNode.ClassDeclaration, type: TypeRecord): void {
  let bindings = partialSelfBindings.get(frame);
  if (!bindings) partialSelfBindings.set(frame, bindings = new Map());
  bindings.set(declaration, type);
}

export function copyTypeParameterFrame(frame: ReadonlyMap<string, TypeRecord>,
  excluding: readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[] = []): Map<string, TypeRecord> {
  const copy = new Map(frame);
  const scopes = adoptedParameterScopes.get(frame);
  if (scopes) adoptedParameterScopes.set(copy, new Map(scopes));
  const partials = partialSelfBindings.get(frame);
  if (partials) partialSelfBindings.set(copy, new Map(partials));
  const declarations = declarationBindings.get(frame);
  if (declarations) {
    declarationBindings.set(copy, new Map([...declarations]
      .filter(([declaration]) => !excluding.includes(declaration))));
  }
  return copy;
}

/** Keep only active arguments of these declarations, never same-named caller
 * parameters. Offering a callee context must preserve its already bound own
 * arguments without importing the rest of the caller's generic environment. */
export function TypeParameterBindingsFor(parameters: readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[],
  frame: ReadonlyMap<string, TypeRecord> | undefined): Map<string, TypeRecord> {
  const selected = new Map<string, TypeRecord>();
  const identities = frame && declarationBindings.get(frame);
  for (const parameter of parameters) {
    const bound = identities?.get(parameter);
    if (bound) bindTypeParameter(selected, parameter.BindingIdentifier.name, bound, parameter);
  }
  return selected;
}

/** Substitute an enclosing runtime frame while preserving nested callable binders.
 * Nominal member captures carry declaration identities, not just names. */
export function instantiateTypeInFrame(type: TypeRecord, frame: ReadonlyMap<string, TypeRecord>): TypeRecord {
  return substituteFreeTypeParameters(type, frame, undefined, declarationBindings.get(frame) ?? new Map())!;
}

export function instantiateGenericCapture(capture: GenericTypeCapture,
  frame: ReadonlyMap<string, TypeRecord> | undefined): TypeRecord {
  const bound = frame && declarationBindings.get(frame)?.get(capture.Declaration);
  return bound ? substituteFreeTypeParameters(capture.Type,
    new Map([[capture.Declaration.BindingIdentifier.name, bound]]))! : capture.Type;
}

/** Instantiate a closure's publication before applying this call's own binders. */
export function publishedReturnTypeOfFunction(value: unknown, application?: ReadonlyMap<string, TypeRecord>): TypeRecord | undefined {
  const published = instantiatePublishedReturn(value, application);
  return published && CloseInferredNominal(published, value, instantiatePublishedReturn);
}

/** A newly created callable can close its own inferred result declaration.
 * The syntax check excludes an arbitrary replacement supplied by an initializer.
 * Only retained lexical dependencies are read; no body or property is evaluated.
 */
export function CompleteCreatedFunctionResult(type: TypeRecord, value: Value, syntax?: ParseNode): TypeRecord {
  if (type.Kind !== 'function' || type.Signatures.length !== 1
    || (syntax?.type !== 'ArrowFunction' && syntax?.type !== 'FunctionExpression')) return type;
  const fn = value as { ECMAScriptCode?: { parent?: object } | null };
  if (fn.ECMAScriptCode?.parent !== syntax) return type;
  const signature = type.Signatures[0];
  const result = signature.Return && CloseInferredNominal(signature.Return, value, instantiatePublishedReturn);
  const inferred = signature.InferredReturn && CloseInferredNominal(signature.InferredReturn, value, instantiatePublishedReturn);
  if (result === signature.Return && inferred === signature.InferredReturn) return type;
  return { ...type, Signatures: [{ ...signature, Return: result,
    ...(inferred ? { InferredReturn: inferred } : {}) }] };
}

function instantiatePublishedReturn(value: unknown, application?: ReadonlyMap<string, TypeRecord>): TypeRecord | undefined {
  const fn = value as { ECMAScriptCode?: { parent?: object } | null, TypeParameterFrame?: ReadonlyMap<string, TypeRecord> };
  const declaration = fn.ECMAScriptCode?.parent as { TypeParameters?: ParseNode.TypeParameters } | undefined;
  let published = declaration && PublishedReturnTypeOf(declaration);
  if (published && fn.TypeParameterFrame) {
    for (const [partial, self] of partialSelfBindings.get(fn.TypeParameterFrame) ?? []) {
      if (self.Kind === 'nominal') published = instantiateClassBodySelf(published, partial, self)!;
    }
  }
  if (!published || !mentionsTypeParameter(published)) return published;
  // A case's captures belong to this application, just as an owner's parameters do.
  const own = [...functionTypeParameters(fn as never) ?? [], ...declaration?.TypeParameters?.Captures ?? []];
  const captured = fn.TypeParameterFrame ? copyTypeParameterFrame(fn.TypeParameterFrame, own) : new Map<string, TypeRecord>();
  for (const parameter of own) captured.delete(parameter.BindingIdentifier.name);
  const closed = substituteFreeTypeParameters(published, captured, undefined,
    declarationBindings.get(captured) ?? new Map())!;
  if (!application) return closed;
  const bindings = new Map<string, TypeRecord>();
  for (const parameter of own) {
    const bound = application.get(parameter.BindingIdentifier.name);
    if (bound) bindings.set(parameter.BindingIdentifier.name, bound);
  }
  return substituteFreeTypeParameters(closed, bindings, own)!;
}

export function currentTypeParameterFrame(from = 0): Map<string, TypeRecord> | undefined {
  if (typeParameterFrames.length <= from) {
    return undefined;
  }
  // Flattened innermost-last, so a nested specialization shadows an outer one.
  const merged = new Map<string, TypeRecord>();
  const declarations = new Map<ParseNode.TypeParameter | ParseNode.CaptureBinding, TypeRecord>();
  const scopes = new Map<ParseNode, readonly ParseNode.TypeParameter[]>();
  for (const frame of from ? typeParameterFrames.slice(from) : typeParameterFrames) {
    for (const [name, record] of frame) {
      merged.set(name, record);
    }
    for (const [declaration, record] of declarationBindings.get(frame) ?? []) declarations.set(declaration, record);
    for (const [owner, parameters] of adoptedParameterScopes.get(frame) ?? []) scopes.set(owner, parameters);
    for (const [declaration, record] of partialSelfBindings.get(frame) ?? []) BindPartialClassSelf(merged, declaration, record);
  }
  declarationBindings.set(merged, declarations);
  if (scopes.size) adoptedParameterScopes.set(merged, scopes);
  return merged;
}

/** The environment and substitutions belonging to a registered declaration. */
export interface CapturedTypeContext {
  readonly Environment: EnvironmentRecord;
  readonly PrivateEnvironment: PrivateEnvironmentRecord | null;
  readonly TypeParameterFrame?: ReadonlyMap<string, TypeRecord>;
  /** Parameters supplied by the declaration operation, before a call exists. */
  readonly TypeParameterList?: readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[];
  readonly Realm?: ExecutionContext['Realm'];
  readonly ScriptOrModule?: ExecutionContext['ScriptOrModule'];
}

/** Resolve a signature without inheriting a caller's same-spelled generic inputs. */
export function* TypeNodeToTypeRecordInContext(
  node: ParseNode.Type, captured: CapturedTypeContext, bindings?: ReadonlyMap<string, TypeRecord>,
): PlainEvaluator<TypeRecord> {
  return yield* InCapturedTypeContext(captured, () => TypeNodeToTypeRecord(node), bindings);
}

/** Instantiated captures close a signature formed before its enclosing application. */
function TypeParameterSourceContext(record: TypeParameterRecord | undefined): CapturedTypeContext | undefined {
  const context = record?.SourceContext;
  if (!context) return undefined;
  const frame = context.TypeParameterFrame ? copyTypeParameterFrame(context.TypeParameterFrame) : new Map<string, TypeRecord>();
  for (const capture of record.Captures ?? []) {
    if (!mentionsTypeParameter(capture.Type)) {
      bindTypeParameter(frame, capture.Declaration.BindingIdentifier.name, capture.Type, capture.Declaration);
    }
  }
  return { ...context, TypeParameterFrame: frame };
}

/** Read an adopted bound/default in its signature context with preceding own bindings. */
function* TypeParameterSourceRecord(parameter: ParseNode.TypeParameter, node: ParseNode.Type,
  bindings: ReadonlyMap<string, TypeRecord>, records?: readonly TypeParameterRecord[]): PlainEvaluator<TypeRecord> {
  const captured = TypeParameterSourceContext(records?.find((record) => record.Declaration === parameter));
  const resolve = () => ResolveTypeParameterSource(node, parameter);
  return yield* (captured ? InCapturedTypeContext(captured, resolve, bindings) : resolve());
}

/** Run declaration work with isolated captured bindings, restoring on failure. */
export function* InCapturedTypeContext<T>(captured: CapturedTypeContext, action: () => PlainEvaluator<T>,
  bindings?: ReadonlyMap<string, TypeRecord>): PlainEvaluator<T> {
  const context = surroundingAgent.runningExecutionContext;
  const environment = context.LexicalEnvironment;
  const variableEnvironment = context.VariableEnvironment;
  const privateEnvironment = context.PrivateEnvironment;
  const realm = context.Realm;
  const scriptOrModule = context.ScriptOrModule;
  const frames = typeParameterFrames.splice(0);
  const framesAtStart = context.TypeFramesAtStart;
  context.TypeFramesAtStart = 0;
  context.LexicalEnvironment = bindings && captured.TypeParameterList
    ? NewTypeParameterEnvironment(captured.Environment, captured.TypeParameterList, bindings)
    : captured.Environment;
  context.VariableEnvironment = captured.Environment;
  context.PrivateEnvironment = captured.PrivateEnvironment;
  if (captured.Realm) context.Realm = captured.Realm;
  if (captured.ScriptOrModule) context.ScriptOrModule = captured.ScriptOrModule;
  if (captured.TypeParameterFrame) pushTypeParameterFrame(copyTypeParameterFrame(captured.TypeParameterFrame));
  if (bindings) pushTypeParameterFrame(copyTypeParameterFrame(bindings));
  const endCollection = CollectOpenApplications(undefined);
  try {
    return yield* action();
  } finally {
    endCollection();
    typeParameterFrames.splice(0, typeParameterFrames.length, ...frames);
    context.TypeFramesAtStart = framesAtStart;
    context.LexicalEnvironment = environment;
    context.VariableEnvironment = variableEnvironment;
    context.PrivateEnvironment = privateEnvironment;
    context.Realm = realm;
    context.ScriptOrModule = scriptOrModule;
  }
}

/**
 * The bindings that belong to a VALUE parameter.
 *
 * A binding's record cannot say which kind of parameter it belongs to - a
 * literal argument to a TYPE parameter is a literal record just the same - so
 * the declaration is carried alongside. A side table rather than a field
 * because Type Records are interned: a flag on one would be a flag on every
 * structurally identical type in the realm.
 *
 * Every site that binds from a |TypeParameterList| must mark its value
 * parameters. Marking one and not the others is worse than marking none: an
 * unmarked value parameter reads as a Type Object and breaks arithmetic that
 * was working, which is what a partial attempt at this measured.
 */
/**
 * The bindings that belong to a VALUE parameter.
 *
 * Keyed on the RECORD, and that choice was made against the
 * alternative rather than by default.
 *
 * Keying on the (frame, name) pair is the more principled shape - a frame is
 * fresh per specialization, so it does not depend on any record's identity.
 * **Measured, it is worse**: 18 generics tests fail, because a frame is
 * COPIED in several places - `currentTypeParameterFrame` flattens the stack,
 * and a suspended body captures a merged frame - and a copy carries the
 * binding without carrying the mark. Record-keying survives those copies for
 * free, since the copy holds the same record object.
 *
 * What record-keying depends on: a value parameter's record must not be the
 * interned one, or the mark would apply to every binding of that literal in
 * the realm. It is not - `Evaluate_CallExpression` rebuilds a value
 * parameter's record as `{ ...record, Value: converted }` when converting the
 * argument to the declared type, so the record reaching this function is
 * already this binding's own.
 *
 * That dependency is real and is not visible from here, so it is asserted by
 * test: a literal used as BOTH a value-parameter argument and a type-parameter
 * argument in one program must read as its value in the first and as a type in
 * the second. If the conversion is ever removed, that test fails rather than a
 * brand of unrelated types quietly changing meaning.
 *
 * An earlier attempt freshened the record here instead, to avoid depending on
 * that. It broke interning: `where I < N`, reading two value parameters from
 * two frames, reported *"a value of the number type and a uint.<32> are
 * different numeric types"*.
 */
const valueParameterBindings = new WeakSet<object>();

// A capture's canonical record is used for identity and matching. Reading it
// as a value must instead satisfy the capture's written domain. Keeping these
// views separate preserves the declared domain after canonicalization.
const metadataCaptureDomains = new WeakMap<object, TypeRecord>();
const metadataCaptureViews = new WeakMap<object, Value>();

export function SetMetadataCaptureDomain(record: TypeRecord, domain: TypeRecord): void {
  metadataCaptureDomains.set(record, domain);
}

export function* MetadataCaptureView(record: TypeRecord): ValueEvaluator {
  const cached = metadataCaptureViews.get(record);
  if (cached) return cached;
  const domain = metadataCaptureDomains.get(record);
  const materialize = function* (snapshot: MetadataRecord, shape: TypeRecord | undefined): ValueEvaluator {
    if (shape?.Kind !== 'object') return MetadataAsObject(snapshot);
    const fields: Record<string | symbol, Value> = Object.create(null);
    for (const [key, raw] of MetadataEntries<Value>(snapshot)) {
      const property = shape.Properties.find((p) => p.key === MetadataKey(key));
      if (!property) {
        fields[key] = MetadataAsObject(raw as unknown as MetadataRecord);
      } else if (raw !== null && typeof raw === 'object' && !(raw instanceof Value)
          && property.type.Kind === 'object') {
        fields[key] = Q(yield* materialize(raw as MetadataRecord, property.type));
      } else {
        fields[key] = Q(yield* RequireType(MetadataAsObject(raw as unknown as MetadataRecord), property.type));
      }
    }
    return MetadataAsObject(Object.freeze(fields) as unknown as MetadataRecord);
  };
  const snapshot = NormalizeMetadataRecord(Q(MetadataObjectFromType(record)), domain);
  if (domain) {
    if (!Q(yield* MetadataSatisfiesShape(snapshot, domain))) return Throw.TypeError('a metadata capture must satisfy its declared shape');
  }
  const value = Q(yield* materialize(snapshot, domain));
  metadataCaptureViews.set(record, value);
  return value;
}

/** Binds _record_ to _name_ in _frame_, marking it if _param_ was declared with `:`. */
/**
 * #sec-generics: a VALUE parameter keeps its
 * declared type wherever it is read - in a type-level expression as in a body
 * - so `[(S + B / 8 - 1) / (B / 8)]` divides as `uint32` does (Rust's const
 * parameters, C++'s non-type template parameters). A written literal binds as
 * a value of the parameter's DOMAIN (`S: uint32`), as a function's explicit
 * binding already did. Only the FRAME binding changes: a class record keeps its
 * canonical argument, so type identity is unchanged.
 */
export function* BindTypeParameterTyped(
  frame: Map<string, TypeRecord>,
  name: string,
  record: TypeRecord,
  param: unknown,
): PlainEvaluator<void> {
  const p = param as { IsValueParameter?: boolean, TypeParameterDomain?: ParseNode.Type | null, TypeParameterConstraint?: ParseNode.Type | null } | undefined;
  let bound = record;
  // The declared type is the domain (`S: uint32`) or, as some forms record
  // it, the constraint; a value already of a typed kind is not converted twice.
  const declaredNode = p?.TypeParameterDomain ?? p?.TypeParameterConstraint ?? undefined;
  // An enumerator is typed, but a value of its enum rather than of the domain,
  // and is converted as `f(E.A)`'s binding is (ValueAtUnderlyingType).
  if (p?.IsValueParameter && declaredNode && record.Kind === 'literal'
    && (!((record as { Value?: unknown }).Value instanceof TypedNumberValue) || IsEnumeratorValue((record as { Value: Value }).Value))) {
    pushTypeParameterFrame(frame);
    let domain;
    try {
      domain = EnsureCompletion(yield* TypeNodeToTypeRecord(declaredNode));
    } finally {
      popTypeParameterFrame();
    }
    if (domain.Type === 'normal') {
      const converted = EnsureCompletion(yield* CheckedConvertValue((record as { Value: Value }).Value, domain.Value as never));
      if (converted.Type === 'normal') {
        const at = domain.Value as TypeRecord;
        bound = { ...record, Value: at.Kind === 'primitive' ? ValueAtUnderlyingType(converted.Value as Value, at) : converted.Value as Value, Base: at } as TypeRecord;
      }
    }
  }
  bindTypeParameter(frame, name, bound, param);
}

/** Interpret a standalone capture as its written domain, including a
 * singleton type whose payload also represents a possible value argument. */
export function* CallableCaptureAtDomain(record: TypeRecord, domain: TypeRecord, variadic: boolean): PlainEvaluator<TypeRecord> {
  if (domain.Kind === 'primitive' && domain.Name === 'type') return isValueParameterBinding(record) ? { ...record } : record;
  if (variadic && record.Kind === 'tuple') {
    const elements = [];
    for (const element of record.Elements) {
      const value = Q(yield* CallableCaptureAtDomain(element.Type, domain, false));
      elements.push({ ...element, Type: value });
    }
    return markValueParameterBinding({ ...record, Elements: elements });
  }
  if (record.Kind !== 'literal') return markValueParameterBinding({ ...record });
  const converted = Q(yield* CheckedConvertValue(record.Value, domain));
  const value = domain.Kind === 'primitive' ? ValueAtUnderlyingType(converted, domain) : converted;
  return markValueParameterBinding({ ...record, Value: value, Base: domain });
}

export function bindTypeParameter(
  frame: Map<string, TypeRecord>,
  name: string,
  record: TypeRecord,
  param: unknown,
): void {
  if ((param as { IsValueParameter?: boolean } | undefined)?.IsValueParameter) {
    valueParameterBindings.add(record as unknown as object);
  } else {
    // A parameter stands for a type, so a class is compared there as the type says.
    record = WithClassesByDeclaration(record);
  }
  frame.set(name, record);
  if (param && typeof param === 'object') {
    let declarations = declarationBindings.get(frame);
    if (!declarations) {
      declarations = new Map();
      declarationBindings.set(frame, declarations);
    }
    declarations.set(param as ParseNode.TypeParameter, record);
  }
}

/** Whether _record_ is a value parameter's binding. */
/** The array a value pack reads as, one per binding record (a specialization's constant). */
const packValueViews = new WeakMap<object, Value>();

/**
 * #sec-variadic-parameters: a VALUE pack reads as a frozen fixed-extent array of
 * its literal elements' values, the same array on every read of one
 * specialization. Shared by GetValue (a body's `I`) and by the qualified type
 * name path (`I.length` in a computed default or constraint).
 */
export function* ValuePackView(bound: TypeRecord): ValueEvaluator {
  const cached = packValueViews.get(bound as unknown as object);
  if (cached) {
    return cached;
  }
  const values: Value[] = [];
  for (const e of (bound as { Elements: readonly { Type: TypeRecord }[] }).Elements) {
    if (e.Type.Kind !== 'literal') {
      return Throw.TypeError('$1', Value('a value pack reads as an array only when every element is a value'));
    }
    values.push(e.Type.Value as Value);
  }
  const view = CreateArrayFromList(values);
  Q(yield* SetIntegrityLevel(view, 'frozen'));
  packValueViews.set(bound as unknown as object, view);
  return view;
}

/**
 * Marks _record_ as the binding of a VALUE parameter: a metadata capture
 * (`const X: Dimensions`) or an operator's metadata parameter (`D2:
 * Dimensions`), which an expression reads as the metadata object - the design's
 * `multiplyDimensions(D, D2)` passes them to a function - rather than as a
 * Type Object.
 */
export function markValueParameterBinding<T extends TypeRecord>(record: T): T {
  valueParameterBindings.add(record as unknown as object);
  return record;
}

export function isValueParameterBinding(record: TypeRecord): boolean {
  return valueParameterBindings.has(record as unknown as object);
}

/**
 * proposal-runtime-types: the Type Record bound to a type parameter
 * of the given name in the active frames, innermost first, or null if none. A
 * type parameter referenced as a builder-call argument (`joinResult(P, d)`)
 * resolves to its bound type through this, since it is not a value binding.
 * Source-aware annotation reads first exclude nearer lexical declarations.
 */
export function lookupTypeParameter(name: string, reference?: ParseNode): TypeRecord | null {
  if (reference && FamilyWildcardName(reference) !== name) {
    const binding = ResolveBindingDeclaration(reference, name, (scope, parameterName) => {
      for (let i = typeParameterFrames.length - 1; i >= 0; i -= 1) {
        const parameters = adoptedParameterScopes.get(typeParameterFrames[i])?.get(scope);
        if (parameters) return parameters.some((parameter) => parameter.BindingIdentifier.name === parameterName);
      }
      return false;
    });
    if (!binding) {
      // A partial declaration with no parameter list of its own names its
      // primary's parameters (`partial class C { static id(x: T): T }`): they
      // are bound in the active frames by the specialization that reached it,
      // not in its lexical environment. Only a reference inside such a partial
      // reads the frames first; eval and Function code, separately parsed,
      // keeps lexical resolution (runtime-generic-scope).
      let inPartial = false;
      for (let at = (reference as { parent?: ParseNode }).parent; at; at = (at as { parent?: ParseNode }).parent) {
        const t = (at as { type?: string }).type;
        if ((t === 'ClassDeclaration' || t === 'ClassExpression' || t === 'InterfaceDeclaration') && IsPartialDeclaration(at)) {
          inPartial = true; break;
        }
      }
      if (inPartial) {
        for (let i = typeParameterFrames.length - 1; i >= 0; i -= 1) {
          const bound = typeParameterFrames[i].get(name);
          if (bound !== undefined) return bound;
        }
      }
      return LexicalTypeParameterArgument(surroundingAgent.runningExecutionContext.LexicalEnvironment, name) ?? null;
    }
    if (binding.kind !== 'type-parameter') return null;
  }
  for (let i = typeParameterFrames.length - 1; i >= 0; i -= 1) {
    const bound = typeParameterFrames[i].get(name);
    if (bound !== undefined) {
      return bound;
    }
  }
  return null;
}

/** The elements a spread type argument contributes: a tuple's, or an extent-many copies of an array's; null where the length is not static. */
export function spreadElementsOf(t: TypeRecord): readonly TypeRecord[] | null {
  if (t.Kind === 'tuple') {
    if (t.Elements.some((e) => e.Rest)) {
      const shape = TupleStorageShapeOf(t);
      return shape ? TupleFixedPositions(shape) ?? null : null;
    }
    return t.Elements.map((e) => e.Type);
  }
  if (t.Kind === 'array') {
    const extent = (t as { Extent?: number | null }).Extent;
    if (typeof extent === 'number') {
      return Array.from({ length: extent }, () => t.Element);
    }
  }
  return null;
}

/** The element type a variadic parameter's constraint admits per argument; null where the constraint is not a collection. */
export function packElementTypeOf(constraint: TypeRecord): TypeRecord | null {
  if (constraint.Kind === 'tuple' && constraint.Elements.some((e) => e.Rest)) {
    return CanonicalizeType({ Kind: 'union', Members: constraint.Elements.map((e) => e.Rest ? packElementTypeOf(e.Type) ?? e.Type : e.Type) });
  }
  if (constraint.Kind === 'array' || constraint.Kind === 'tuple') {
    return restElementType(constraint);
  }
  return null;
}

/**
 * Whether a pack's element bound admits an argument for the SPLIT: assignable,
 * or a literal the element type can hold (#sec-literal-propagation - a literal
 * takes the type of its position, so `0` joins a `[].<uint32>` run as it fills
 * a `uint32` parameter; the binding's conversion is the exact judgment after).
 */
export function packElementAdmits(record: TypeRecord, elementBound: TypeRecord): boolean {
  if (IsAssignable(record, elementBound) || (elementBound.Kind === 'union' && literalFitsNumericType(record, elementBound))) {
    return true;
  }
  if (record.Kind === 'literal' && elementBound.Kind === 'primitive') {
    const v = record.Value as { numberValue?(): number, bigintValue?(): bigint };
    const mv = typeof v.numberValue === 'function' ? v.numberValue() : (typeof v.bigintValue === 'function' ? v.bigintValue() : null); // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
    if (mv === null) {
      return false;
    }
    return elementBound.Name === 'number' || fitsNumericType(mv, elementBound.Name, (elementBound as { Arguments?: readonly (TypeRecord | number)[] }).Arguments ?? []);
  }
  return false;
}

/**
 * Whether a bound pack fails its constraint (#sec-bindtypearguments step 8 for
 * a variadic parameter): an array constraint with a stated extent fixes the
 * length, a tuple constraint fixes length and typing position by position, and
 * every element must be admitted by the element type - by the same literal
 * rule the split used, so a converted value element passes as its scalar twin
 * does. A constraint that is no collection at all is a type error
 * (#sec-variadic-parameters).
 */
export function packConstraintRefuses(elements: readonly TypeRecord[], constraint: TypeRecord, open?: OpenBinding): boolean {
  const refuses = (e: TypeRecord, bound: TypeRecord): boolean => {
    if (packElementAdmits(e, bound)) return false;
    if (!open || !isOpenType(e)) return true;
    open.Unjudged = true;
    return false;
  };
  if (constraint.Kind === 'array') {
    const extent = (constraint as { Extent?: number | null }).Extent;
    if (typeof extent === 'number' && elements.length !== extent) {
      return true;
    }
    return elements.some((e) => refuses(e, constraint.Element));
  }
  if (constraint.Kind === 'tuple') {
    if (constraint.Elements.some((e) => e.Rest)) {
      const element = restElementType(constraint);
      return elements.some((e) => refuses(e, element));
    }
    if (elements.length !== constraint.Elements.length) {
      return true;
    }
    return elements.some((e, i) => refuses(e, constraint.Elements[i]!.Type));
  }
  return true;
}

/** Place a concrete value pack in its collection domain before converting its
 * elements. A tuple can give two identical source literals different domains. */
export function valuePackDomains(values: readonly TypeRecord[], constraint: TypeRecord,
  admits: (value: TypeRecord, domain: TypeRecord) => boolean = packElementAdmits): readonly TypeRecord[] | null {
  if (constraint.Kind === 'array') {
    if (typeof constraint.Extent === 'number' && constraint.Extent !== values.length) return null;
    return values.every((value) => admits(value, constraint.Element))
      ? values.map(() => constraint.Element) : null;
  }
  if (constraint.Kind !== 'tuple') return null;
  const shape = TupleStorageShapeOf(constraint);
  if (shape) {
    const { min, max } = TupleLengthRange(shape);
    if (values.length < min || values.length > max) return null;
    const targets: TypeRecord[] = [];
    for (const [i, value] of values.entries()) {
      const target = TupleStorageTypeAt(shape, i, values.length);
      if (!target || !admits(value, target)) return null;
      targets.push(target);
    }
    return targets;
  }
  const segments = constraint.Elements;
  const counts = SequenceAssignment(segments.map((e) => ({ Rest: e.Rest, Optional: e.Initial !== 'none' })), values.length,
    (i, k) => segments[k].Rest || admits(values[i], segments[k].Type),
    (start, count, k) => !segments[k].Rest || valuePackDomains(values.slice(start, start + count), segments[k].Type, admits) !== null);
  if (counts === 'unmatched') return null;
  const targets: TypeRecord[] = [];
  for (const [i, count] of counts.entries()) {
    if (!count) continue;
    const segment = segments[i];
    if (segment.Rest) {
      const nested = valuePackDomains(values.slice(targets.length, targets.length + count), segment.Type, admits);
      if (!nested) return null;
      for (const target of nested) targets.push(target);
    } else targets.push(segment.Type);
  }
  return targets;
}

/** A default supplies tuple elements just as a written spread does. Store the
 * admitted constants in a plain argument tuple, before any consumer keys it. */
function* AdmitValuePack(pack: TypeRecord, constraint: TypeRecord | null, name: string, open?: OpenBinding): PlainEvaluator<TypeRecord> {
  const values = pack.Kind === 'tuple' ? spreadElementsOf(pack) : null;
  if (!values || values.some((v) => v.Kind !== 'literal' && !(open && isOpenType(v)))) {
    return Throw.TypeError('$1 requires a fixed tuple of value arguments', Value(name));
  }
  // An element that is a parameter without an argument holds its place, and
  // is judged when specialization supplies the argument.
  const targets = constraint ? valuePackDomains(values, constraint, (value, domain) => isOpenType(value) || packElementAdmits(value, domain)) : null;
  if (constraint && !targets) return Throw.TypeError('$1 is not assignable to $2', Value(displayType(pack)), Value(displayType(constraint)));
  for (const [i, value] of targets ? values.entries() : []) {
    if (!isOpenType(value)) continue;
    const unconverted = Q(yield* OpenArgumentHasDomain(value, targets![i]));
    if (!unconverted) open!.Unjudged = open!.Undetermined = true;
  }
  return yield* AdmittedValuePackElements(values, targets);
}

function* AdmittedValuePackElements(values: readonly TypeRecord[], targets: readonly TypeRecord[] | null): PlainEvaluator<TypeRecord> {
  const elements: TupleElementRecord[] = [];
  for (const [i, v] of values.entries()) {
    const admitted = targets && v.Kind === 'literal' ? Q(yield* AdmitPackConstant(v, targets[i])) : v;
    elements.push({ Type: admitted, Rest: false, Initial: 'none' });
  }
  return CanonicalizeType({ Kind: 'tuple', Elements: elements });
}

function* AdmitPackConstant(literal: TypeRecord & { Kind: 'literal' }, target: TypeRecord): PlainEvaluator<TypeRecord> {
  const converted = Q(yield* CheckedConvertValue(literal.Value, target));
  return { ...literal, Base: target, Value: target.Kind === 'primitive' ? ValueAtUnderlyingType(converted, target) : converted };
}

/** Describe only closed primitive conversions. Binding an unevaluated
 * expression or running a user-defined hook is not a static comparison. */
export function describeValuePack(pack: TypeRecord, domain: TypeRecord | null | undefined): TypeRecord {
  if (pack.Kind !== 'tuple' || !domain || mentionsTypeParameter(pack) || mentionsTypeParameter(domain)) return pack;
  const values = spreadElementsOf(pack);
  if (!values || values.some((v) => v.Kind !== 'literal' || v.Value instanceof ObjectValue)) return pack;
  const targets = valuePackDomains(values, domain);
  if (!targets?.every(plainPackDomain)) return pack;
  const result = EnsureCompletion(skipDebugger(AdmittedValuePackElements(values, targets)));
  return result.Type === 'normal' ? result.Value as TypeRecord : pack;
}

function plainPackDomain(type: TypeRecord): boolean {
  return type.Kind === 'primitive' || (type.Kind === 'union' && type.Members.every(plainPackDomain));
}

/** Judge a fixed selector at the value pack position it actually matches. */
export function sameValuePackElement(subject: TypeRecord, pattern: TypeRecord): boolean {
  if (SameType(subject, pattern)) return true;
  if (subject.Kind !== 'literal' || pattern.Kind !== 'literal' || pattern.Value instanceof ObjectValue
      || !plainPackDomain(subject.Base) || !packElementAdmits(pattern, subject.Base)) return false;
  const result = EnsureCompletion(skipDebugger(AdmitPackConstant(pattern, subject.Base)));
  return result.Type === 'normal' && SameType(subject, result.Value as TypeRecord);
}

function typeArgumentBindingError(kind: string, applied: string, name?: string): ThrowCompletion {
  switch (kind) {
    case 'positional-after-named':
      return Throw.TypeError('a positional type argument cannot follow a named one in $1', Value(applied));
    case 'unknown-name':
      return Throw.TypeError('$1 does not name a type parameter of $2', Value(name ?? ''), Value(applied));
    case 'supplied-twice':
      return Throw.TypeError('the type parameter $1 of $2 is supplied twice', Value(name ?? ''), Value(applied));
    case 'missing':
      return Throw.TypeError('the type parameter $1 of $2 has no argument and no default', Value(name ?? ''), Value(applied));
    default:
      return Throw.TypeError('$1', Value(`no assignment of the type arguments of ${applied} satisfies its parameter list`));
  }
}

/**
 * #sec-bindtypearguments: the engine's BindTypeArguments for an application whose parameters include a
 * VARIADIC one or whose arguments include a SPREAD. Expands spreads, resolves
 * every argument, distributes the positional prefix by SequenceAssignment with
 * the pack's element bound as the admits (a bound that cannot be evaluated
 * before binding is OPEN and admits everything for the split), then binds left
 * to right under the frame: a pack to the ~tuple~ of its run - each element of a
 * VALUE pack converted to the element type as a scalar value argument is - or
 * to its tuple default, or to the empty tuple; a scalar exactly as the
 * pack-free path binds it. Every binding lands in `frame` (marking value
 * parameters, so the body reads a value pack as its array), and the records are
 * returned in parameter order for the caller's specialization key.
 */
export function* BindTypeArgumentsInto(
  params: readonly ParseNode.TypeParameter[],
  argNodes: readonly ParseNode.Type[],
  frame: Map<string, TypeRecord>,
  applied: string,
  declarationContext?: { Environment?: EnvironmentRecord, TypeParameterFrame?: ReadonlyMap<string, TypeRecord> },
): PlainEvaluator<TypeRecord[]> {
  const exhausted = specializationDepthExhausted();
  if (exhausted) {
    return exhausted;
  }
  const kinds: (boolean | undefined)[] | undefined = needsComputedArgumentKinds(params, argNodes) ? [] : undefined;
  type Entry = { record: TypeRecord, name: string | undefined };
  const entries: Entry[] = [];
  for (const a of argNodes) {
    pushTypeParameterFrame(frame);
    let t: TypeRecord;
    try {
      const p = writtenArgumentParameter(params, a, entries.length);
      t = Q(yield* ResolveWrittenTypeArgument(a, p, kinds && ((value) => {
        kinds[entries.length] = value;
      })));
    } finally {
      popTypeParameterFrame();
    }
    if ((a as { IsSpread?: boolean }).IsSpread) {
      const elements = spreadElementsOf(t);
      if (!elements) {
        return Throw.TypeError('$1', Value(`a spread type argument of ${applied} must be a tuple or an array of stated extent`));
      }
      for (const e of elements) {
        entries.push({ record: e, name: undefined });
      }
    } else {
      entries.push({ record: t, name: typeArgumentNameOf(a) });
    }
  }
  // Written arguments resolve in the caller above. Only constraints and
  // defaults use the function's declaring environment and captured bindings.
  const context = surroundingAgent.runningExecutionContext;
  const savedEnvironment = context.LexicalEnvironment;
  const captured = declarationContext?.TypeParameterFrame ? copyTypeParameterFrame(declarationContext.TypeParameterFrame, params) : null;
  if (captured) {
    for (const parameter of params) captured.delete(parameter.BindingIdentifier.name);
    pushTypeParameterFrame(captured);
  }
  if (declarationContext?.Environment) context.LexicalEnvironment = declarationContext.Environment;
  try {
    return yield* BindTypeArgumentRecordsInto(params, entries.map((e) => e.record), entries.map((e) => e.name), frame, applied, undefined, declarationContext && AdoptedTypeParametersOf(declarationContext), kinds);
  } finally {
    context.LexicalEnvironment = savedEnvironment;
    if (captured) popTypeParameterFrame();
  }
}

/** Bind already evaluated arguments with the same defaults, constraints and packs as a written application. */
export function* BindTypeArgumentRecordsInto(
  params: readonly ParseNode.TypeParameter[],
  records: readonly TypeRecord[],
  names: readonly (string | undefined)[],
  frame: Map<string, TypeRecord>,
  applied: string,
  interfaceIdentity?: object,
  parameterRecords?: readonly TypeParameterRecord[],
  computedKinds?: readonly (boolean | undefined)[],
  defaulted?: Set<ParseNode.TypeParameter>,
  open?: OpenBinding,
): PlainEvaluator<TypeRecord[]> {
  const context = surroundingAgent.runningExecutionContext;
  const savedEnvironment = context.LexicalEnvironment;
  const parameterEnvironment = NewTypeParameterEnvironment(savedEnvironment, params, frame);
  context.LexicalEnvironment = parameterEnvironment;
  try {
    return yield* BindTypeArgumentRecordsInParameterEnvironment(params, records, names, frame, applied, interfaceIdentity, parameterRecords, computedKinds, defaulted, open);
  } finally {
    context.LexicalEnvironment = savedEnvironment;
  }
}

/** A permitted self-reference needs the argument before the bound can be read
 * (#sec-computed-constraints). FreeReferences respects inner binders. */
const selfBounds = new WeakMap<ParseNode.TypeParameter, boolean>();
function hasSelfBound(parameter: ParseNode.TypeParameter): boolean {
  if (parameter.IsValueParameter || parameter.IsVariadic || !parameter.TypeParameterConstraint) return false;
  let result = selfBounds.get(parameter);
  if (result === undefined) {
    result = FreeReferences(parameter.TypeParameterConstraint).some((reference) => reference.name === parameter.BindingIdentifier.name);
    selfBounds.set(parameter, result);
  }
  return result;
}

function* BindTypeArgumentRecordsInParameterEnvironment(
  params: readonly ParseNode.TypeParameter[],
  records: readonly TypeRecord[],
  names: readonly (string | undefined)[],
  frame: Map<string, TypeRecord>,
  applied: string,
  interfaceIdentity?: object,
  parameterRecords?: readonly TypeParameterRecord[],
  computedKinds?: readonly (boolean | undefined)[],
  defaulted?: Set<ParseNode.TypeParameter>,
  open: OpenBinding = { Unjudged: false, Undetermined: false },
): PlainEvaluator<TypeRecord[]> {
  const entries = records.map((record, i) => ({ record, name: names[i], value: computedKinds?.[i], open: isOpenType(record) }));
  // Which pack an open element joins depends on the element.
  if (entries.some((e) => e.open) && params.filter((q) => q.IsVariadic).length > 1) open.Unjudged = open.Undetermined = true;
  const elementBounds: (TypeRecord | null)[] = [];
  for (const q of params) {
    let bound: TypeRecord | null = null;
    if (q.IsVariadic && q.TypeParameterConstraint) {
      pushTypeParameterFrame(frame);
      let c;
      try {
        c = EnsureCompletion(yield* TypeParameterSourceRecord(q, q.TypeParameterConstraint, frame, parameterRecords));
      } finally {
        popTypeParameterFrame();
      }
      if (c.Type === 'normal') {
        bound = packElementTypeOf(c.Value as TypeRecord);
      }
    }
    elementBounds.push(bound);
  }
  const assigned = assignTypeArguments(
    params.map((q) => ({ Name: q.BindingIdentifier?.name ?? '', Variadic: q.IsVariadic === true, HasDefault: !!q.TypeParameterDefault })),
    entries,
    entries.map((e) => e.name),
    (j, e) => (e.value === undefined || e.value === !!params[j].IsValueParameter)
      && (!elementBounds[j] || e.open || packElementAdmits(e.record, elementBounds[j]!)),
  );
  if (!assigned.ok) {
    return typeArgumentBindingError(assigned.kind, applied, (assigned as { name?: string }).name);
  }
  const bound: TypeRecord[] = [];
  for (let j = 0; j < params.length; j += 1) {
    const q = params[j]!;
    const run = assigned.runs[j]!;
    if (computedKinds && run.some((e) => e.value !== undefined && e.value !== !!q.IsValueParameter)) {
      return Throw.TypeError('$1 requires a $2 argument', Value(q.BindingIdentifier.name), Value(q.IsValueParameter ? 'value' : 'type'));
    }
    const name = q.BindingIdentifier?.name;
    let constraint: TypeRecord | null = null;
    let selfArgument: TypeRecord | undefined;
    if (hasSelfBound(q)) {
      selfArgument = run[0]?.record;
      if (!selfArgument && q.TypeParameterDefault) {
        pushTypeParameterFrame(frame);
        try {
          selfArgument = Q(yield* TypeParameterSourceRecord(q, q.TypeParameterDefault, frame, parameterRecords));
        } finally {
          popTypeParameterFrame();
        }
      }
    }
    if (q.TypeParameterConstraint) {
      const constraintFrame = copyTypeParameterFrame(frame);
      if (selfArgument && name) bindTypeParameter(constraintFrame, name, selfArgument, q);
      pushTypeParameterFrame(constraintFrame);
      try {
        if (parameterRecords) {
          constraint = Q(yield* TypeParameterSourceRecord(q, q.TypeParameterConstraint, constraintFrame, parameterRecords));
        } else {
          constraint = Q(yield* ResolveInterfaceArgumentConstraint(q, constraintFrame, selfArgument ?? run[0]?.record, interfaceIdentity));
        }
      } finally {
        popTypeParameterFrame();
      }
    }
    let record: TypeRecord;
    if (q.IsVariadic) {
      if (run.length === 0 && q.TypeParameterDefault) {
        pushTypeParameterFrame(frame);
        try {
          record = Q(yield* TypeParameterSourceRecord(q, q.TypeParameterDefault, frame, parameterRecords));
          defaulted?.add(q);
        } finally {
          popTypeParameterFrame();
        }
        if (record.Kind !== 'tuple') {
          return Throw.TypeError('$1', Value(`the default of the variadic parameter ${name ?? String(j)} of ${applied} must be a tuple`));
        }
      } else {
        record = { Kind: 'tuple', Elements: run.map((e) => ({ Type: e.record, Rest: false, Initial: 'none' })) };
      }
      if (q.IsValueParameter) {
        record = Q(yield* AdmitValuePack(record, constraint, name ?? applied, open));
      } else if (constraint && packConstraintRefuses(record.Elements.map((e) => e.Type), constraint, open)) {
        return Throw.TypeError('$1 is not assignable to $2', Value(displayType(record)), Value(displayType(constraint)));
      }
    } else {
      if (selfArgument) {
        record = selfArgument;
      } else if (run.length === 0) {
        if (!q.TypeParameterDefault) {
          return Throw.TypeError('the type parameter $1 of $2 has no argument and no default', Value(name ?? String(j)), Value(applied));
        }
        pushTypeParameterFrame(frame);
        try {
          record = Q(yield* TypeParameterSourceRecord(q, q.TypeParameterDefault, frame, parameterRecords));
          defaulted?.add(q);
        } finally {
          popTypeParameterFrame();
        }
      } else {
        record = run[0]!.record;
      }
      // A literal type supplied for T: type extends U must satisfy U
      // unchanged. Only a value parameter converts the literal's value.
      if (constraint && (isOpenType(record) || isOpenType(constraint))) {
        // #sec-bindtypearguments: an argument that is a parameter without an
        // argument of its own is judged when specialization supplies one.
        if (q.IsValueParameter) {
          const unconverted = Q(yield* OpenArgumentHasDomain(record, constraint));
          if (!unconverted) open.Unjudged = open.Undetermined = true;
        } else {
          open.Unjudged ||= constraint.Kind === 'family-pattern' || !IsAssignable(record, constraint);
        }
      } else if (q.IsValueParameter && record.Kind === 'literal' && constraint) {
        const converted = EnsureCompletion(yield* CheckedConvertValue(record.Value as Value, constraint));
        if (converted.Type !== 'normal') {
          return Throw.TypeError('$1 is not assignable to $2', Value(displayType(record)), Value(displayType(constraint)));
        }
        // Base moves with the value (see SpecializeGenericClass): a `uint32`
        // 4 over a `number` base failed its own formal's boundary.
        record = { ...record, Value: converted.Value as Value, Base: constraint } as TypeRecord;
      } else if (constraint && !Q(yield* ConstraintAdmits(record, constraint))) {
        return Throw.TypeError('$1 is not assignable to $2', Value(displayType(record)), Value(displayType(constraint)));
      }
    }
    // Canonical before it binds or keys anything: a spliced tuple, `[...Ts, T]`,
    // must key the same specialization as the tuple it spells.
    record = CanonicalizeType(record);
    if (name) {
      bindTypeParameter(frame, name, record, q);
    }
    bound.push(record);
  }
  return bound;
}

// These entries describe an unfinished constraint, never a completed admission.
// Only the same evaluated interface, parameter and preceding/own bindings may
// close the description cycle. The outer application still checks its argument.
let interfaceConstraintComputation = {};
const activeInterfaceConstraints = new WeakMap<object, {
  parameter: ParseNode.TypeParameter, argument: TypeRecord,
  bindings: ReadonlyMap<string, TypeRecord>, computation: object,
}[]>();
function* ResolveInterfaceArgumentConstraint(parameter: ParseNode.TypeParameter,
  bindings: ReadonlyMap<string, TypeRecord>, argument?: TypeRecord, identity?: object): PlainEvaluator<TypeRecord | null> {
  if (!identity || !argument) {
    return yield* TypeNodeToTypeRecord(parameter.TypeParameterConstraint!);
  }
  const active = activeInterfaceConstraints.get(identity) ?? [];
  if (active.some((entry) => entry.computation === interfaceConstraintComputation && entry.parameter === parameter && SameType(entry.argument, argument) && entry.bindings.size === bindings.size
    && [...bindings].every(([name, value]) => entry.bindings.has(name) && SameType(value, entry.bindings.get(name)!)))) return null;
  const entry = { parameter, argument, bindings, computation: interfaceConstraintComputation };
  active.push(entry);
  activeInterfaceConstraints.set(identity, active);
  try {
    return yield* TypeNodeToTypeRecord(parameter.TypeParameterConstraint!);
  } finally {
    active.pop();
    if (active.length === 0) activeInterfaceConstraints.delete(identity);
  }
}

/**
 * The record-based twin for TYPE position, where the arguments arrive already
 * resolved: the same distribution and tuple binding, defaults filled, no frame
 * a body reads. Returns the full list, one record per parameter.
 */
export function* BindTypeArgumentRecords(
  params: readonly ParseNode.TypeParameter[],
  argRecords: readonly TypeRecord[],
  argNames: readonly (string | undefined)[],
  applied: string,
): PlainEvaluator<TypeRecord[]> {
  return yield* BindTypeArgumentRecordsInto(params, argRecords, argNames, new Map(), applied);
}

/**
 * Orders type arguments by the parameters they name.
 *
 * sec-type-expressions: "Each parameter takes, in order: its positional argument
 * where one was supplied, otherwise the named argument bearing its name,
 * otherwise its TypeParameterDefault."
 *
 * Returns a list in PARAMETER order with a hole where nothing was supplied, so
 * the existing default-filling loop below sees exactly the shape it already
 * handles - a shorter list, filled from the left. An application with no named
 * argument returns the list unchanged and takes the same path it does today,
 * which is the point: the cost of the feature falls only on those using it.
 */
export function* OrderNamedTypeArguments(
  params: readonly ParseNode.TypeParameter[],
  argRecords: readonly TypeRecord[],
  argNames: readonly (string | undefined)[],
  typeName: string,
  open?: OpenBinding,
): PlainEvaluator<readonly TypeRecord[]> {
  // A list with a VARIADIC parameter distributes by the pack rule.
  if (params.some((q) => (q as { IsVariadic?: boolean }).IsVariadic === true)) {
    return yield* BindTypeArgumentRecordsInto(params, argRecords, argNames, new Map(), typeName, undefined, undefined, undefined, undefined, open);
  }
  if (!argNames.some((n) => n !== undefined)) {
    return argRecords;
  }
  // Positional arguments are exactly the leading ones; a positional after a
  // named one is refused, so a positional argument's meaning never depends on
  // the names used after it.
  const firstNamed = argNames.findIndex((n) => n !== undefined);
  for (let i = firstNamed; i < argNames.length; i += 1) {
    if (argNames[i] === undefined) {
      return Throw.TypeError('a positional type argument cannot follow a named one in $1', Value(typeName));
    }
  }
  const filled: (TypeRecord | undefined)[] = params.map((_, i) => (i < firstNamed ? argRecords[i] : undefined));
  for (let i = firstNamed; i < argNames.length; i += 1) {
    const name = argNames[i]!;
    const at = params.findIndex((p) => p.BindingIdentifier?.name === name);
    if (at === -1) {
      // Refused rather than ignored: a name matching nothing would otherwise be
      // discarded and the parameter would take its default, so a misspelling
      // would change what the program means without a diagnostic. This also
      // carries the array forms, which take type arguments and declare no
      // parameters at all, so there is no name for one to match.
      return Throw.TypeError('$1 does not name a type parameter of $2', Value(name), Value(typeName));
    }
    if (filled[at] !== undefined) {
      return Throw.TypeError('the type parameter $1 of $2 is supplied twice', Value(name), Value(typeName));
    }
    filled[at] = argRecords[i];
  }
  // Trim to the last supplied parameter: the loop below fills the rest from
  // their defaults, and a hole before a supplied one is a parameter with no
  // argument and no default, which that loop already reports.
  let last = -1;
  for (let i = 0; i < filled.length; i += 1) {
    if (filled[i] !== undefined) {
      last = i;
    }
  }
  const ordered: TypeRecord[] = [];
  for (let i = 0; i <= last; i += 1) {
    const r = filled[i];
    if (r === undefined) {
      const missing = params[i]?.BindingIdentifier?.name ?? String(i);
      if (!(params[i] as unknown as { TypeParameterDefault?: unknown }).TypeParameterDefault) {
        return Throw.TypeError('the type parameter $1 of $2 has no argument and no default', Value(missing), Value(typeName));
      }
      // A default is a TypeParameterDefault node whose type may sit under `Type`
      // or be the node itself, depending on the production - reaching for the
      // wrong one throws before the type is ever resolved.
      const def = (params[i] as unknown as { TypeParameterDefault?: { Type?: ParseNode.Type } }).TypeParameterDefault!;
      ordered.push(Q(yield* TypeNodeToTypeRecord((def.Type ?? def) as ParseNode.Type)));
      continue;
    }
    ordered.push(r);
  }
  return ordered;
}

/** Whether any clause reads `this`, which makes it the dependent-record form. */
function mentionsThis(clauses: readonly ParseNode.WhereClause[]): boolean {
  for (const clause of clauses) {
    try {
      if (/\bthis\b/.test(sourceTextOf(clause as never) ?? '')) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

/** A meta declaration claims its keys before any base is supplied. */
export function* GenericAliasDeclarationShape(
  declaration: ParseNode.TypeAliasDeclaration, descriptor: TypeRecord,
): PlainEvaluator<TypeRecord> {
  const captured = GenericAliasContextOf(descriptor);
  const context = surroundingAgent.runningExecutionContext;
  const parameters = new Map<string, TypeRecord>();
  for (const parameter of declaration.TypeParameters?.TypeParameterList ?? []) {
    const name = parameter.BindingIdentifier.name;
    Q(yield* BindTypeParameterTyped(parameters, name,
      { Kind: 'parameter', Name: name, Declaration: parameter } as TypeRecord, parameter));
  }
  // These are binders, not supplied arguments. In particular, an F-bound
  // such as Ordered.<T> cannot be tested as a closed application here.
  // Actual applications still use InstantiateGenericAlias and its admission.
  BeginTypeEvaluation();
  try {
    ConsumeEvaluationSteps(1);
    if (IsBudgetExhausted()) return Throw.TypeError('the type evaluation budget was exhausted at $1', Value(declaration.BindingIdentifier.name));
    return yield* TypeNodeToTypeRecordInContext(declaration.Type, {
      Environment: captured?.Environment ?? context.LexicalEnvironment,
      PrivateEnvironment: context.PrivateEnvironment,
      TypeParameterFrame: captured?.Bindings,
    }, parameters);
  } finally {
    EndTypeEvaluation();
  }
}

/** Resolve written arguments in the caller. Keep each builder result's kind
 * through pack assignment, before applying the declaration's own context. */
export function* ApplyGenericTypeDeclaration(record: TypeRecord, argumentsList: readonly ParseNode.Type[]): PlainEvaluator<TypeRecord> {
  const records: TypeRecord[] = [];
  const names: (string | undefined)[] = [];
  Assert(record.Kind === 'nominal' && (record.Declaration.type === 'InterfaceDeclaration'
    || record.Declaration.type === 'TypeAliasDeclaration'));
  const parameters = record.Declaration.TypeParameters?.TypeParameterList ?? [];
  const kinds: (boolean | undefined)[] | undefined = needsComputedArgumentKinds(parameters, argumentsList) ? [] : undefined;
  const spreads: boolean[] = [];
  for (const argument of argumentsList) {
    if ((argument as { IsSpread?: boolean }).IsSpread) {
      const spread = Q(yield* TypeNodeToTypeRecord(argument));
      const elements = spreadElementsOf(spread);
      if (!elements && isOpenType(spread)) {
        spreads[records.length] = true;
        records.push(openSpreadOperand(spread));
        names.push(undefined);
        continue;
      }
      if (!elements) return Throw.TypeError('$1', Value('a spread type argument must be a tuple or an array of stated extent'));
      records.push(...elements);
      names.push(...elements.map(() => undefined));
    } else {
      const parameter = writtenArgumentParameter(parameters, argument, records.length);
      records.push(Q(yield* ResolveWrittenTypeArgument(argument, parameter, kinds && ((value) => {
        kinds[records.length] = value;
      }))));
      names.push(typeArgumentNameOf(argument));
    }
  }
  if (spreads.length) {
    const application = OpenApplicationRecord(openCalleeOf(record), records, names, spreads);
    RetainOpenApplication(application);
    return application;
  }
  if (record.Declaration.type === 'TypeAliasDeclaration') {
    return yield* InstantiateGenericAlias(record.Declaration, records, record, names, kinds);
  }
  return yield* InstantiateGenericInterface(record, records, names, kinds);
}

/** `...J` where nothing has bound the pack `J`: a tuple of whatever it holds, spliced once it is known. */
function openSpreadOperand(pack: TypeRecord): TypeRecord {
  return { Kind: 'tuple', Elements: [{ Type: pack, Rest: true, Initial: 'none' }] };
}

/** How an application of a generic alias or interface is bound when its open arguments are known. */
function openCalleeOf(record: TypeRecord): OpenCallee {
  Assert(record.Kind === 'nominal' && (record.Declaration.type === 'InterfaceDeclaration' || record.Declaration.type === 'TypeAliasDeclaration'));
  const { Declaration } = record;
  return { Identity: record.DeclarationIdentity ?? Declaration, Name: Declaration.BindingIdentifier.name, Record: record,
    Apply: Declaration.type === 'TypeAliasDeclaration' ? (args, names) => InstantiateGenericAlias(Declaration, args, record, names)
      : (args, names) => InstantiateGenericInterface(record, args, names) };
}

/** The parameters that an application's arguments leave open. */
function openParametersOf(frame: ReadonlyMap<string, TypeRecord>): ReadonlySet<string> {
  return new Set([...frame].filter(([, bound]) => isOpenType(bound)).map(([name]) => name));
}

/** Whether a clause reads a parameter whose argument is not known yet. */
function clauseIsOpen(clause: ParseNode.WhereClause, open: ReadonlySet<string>): boolean {
  return open.size > 0 && FreeReferences(clause.RefinementPredicate as never).some((reference) => open.has(reference.name));
}

/** Bind an interface application in the context of its actual declaration binding. */
export function* InstantiateGenericInterface(
  record: TypeRecord,
  argumentsList: readonly TypeRecord[],
  names: readonly (string | undefined)[],
  computedKinds?: readonly (boolean | undefined)[],
): PlainEvaluator<TypeRecord> {
  Assert(record.Kind === 'nominal' && record.Declaration.type === 'InterfaceDeclaration');
  // #sec-iteration-types: a built-in protocol is applied by its own rule,
  // which completes `R` and `N` with their defaults. It has no declaration
  // context of its own to bind in.
  const protocol = (record.Declaration as { ProtocolName?: string }).ProtocolName;
  if (protocol !== undefined) return protocolInterfaceRecord(protocol, argumentsList.length > 0 ? argumentsList : record.Arguments)!;
  const declaration = record.Declaration;
  const captured = InterfaceTypeContextOf(record);
  Assert(captured !== undefined);
  const open: OpenBinding = { Unjudged: false, Undetermined: false };
  const parameters = declaration.TypeParameters?.TypeParameterList ?? [];
  const apply = function* (): PlainEvaluator<TypeRecord> {
    const bound = Q(yield* BindTypeArgumentRecordsInto(parameters,
      argumentsList, names, new Map(), declaration.BindingIdentifier.name, record.DeclarationIdentity, undefined, computedKinds, undefined, open));
    const bad = badKindedArgument(record, bound);
    if (bad) {
      return bad.kind === 'not-generic'
        ? Throw.TypeError('$1 is not a generic declaration; $2 expects one taking $3 type arguments',
          Value(displayType(bad.argument)), Value(bad.parameter), Value(String(bad.wanted)))
        : Throw.TypeError('$1 takes $2 type arguments; $3 expects one taking $4',
          Value(displayType(bad.argument)), Value(String(bad.supplied)), Value(bad.parameter), Value(String(bad.wanted)));
    }
    return { ...record, Arguments: bound };
  };
  const applied = Q(yield* InCapturedTypeContext(captured, () => EvaluateWithTypeBudget(declaration.BindingIdentifier.name, apply())));
  Assert(applied.Kind === 'nominal');
  if (open.Unjudged) {
    const application = OpenApplicationRecord(openCalleeOf(record), argumentsList, names);
    RetainOpenApplication(application);
    if (open.Undetermined) return application;
  }
  // The interface was evaluated once, with its parameters standing for
  // themselves. What its members and its heritage could not judge then is
  // judged with these arguments.
  const bindings = new Map(parameters.map((parameter, i) => [parameter.BindingIdentifier.name, applied.Arguments[i] as TypeRecord]));
  const bind = (type: TypeRecord): TypeRecord => substituteFreeTypeParameters(type, bindings, parameters)!;
  for (const { Application, Guards } of InterfaceOpenApplicationsOf(record)) {
    const application = { ...Application, Operands: Application.Operands.map((operand) => bind(operand as TypeRecord)) };
    const undecided: OpenGuard[] = [];
    let owed = true;
    for (const guard of Guards) {
      const held = { ...guard, Bindings: new Map([...guard.Bindings].map(([name, bound]) => [name, bind(bound)])) };
      if (clauseIsOpen(guard.Clause, openParametersOf(held.Bindings))) {
        undecided.push(held);
      } else {
        const holds = Q(yield* GuardHolds(held));
        owed &&= holds;
      }
    }
    if (!owed) continue;
    if (undecided.length > 0 || application.Operands.some((operand) => isOpenType(operand))) {
      RetainOpenApplication(application, undecided);
    } else if (openApplicationDepth < GROWING_APPLICATION_LIMIT) {
      openApplicationDepth += 1;
      try {
        Q(yield* CompleteOpenApplication(application));
      } finally {
        openApplicationDepth -= 1;
      }
    }
  }
  const bases: TypeRecord[] = [];
  for (const base of InterfaceOpenBasesOf(record)) {
    const application = { ...base, Operands: base.Operands.map((operand) => bind(operand as TypeRecord)) };
    if (application.Operands.some((operand) => isOpenType(operand))) {
      const outer = OpenApplicationRecord(openCalleeOf(record), argumentsList, names);
      RetainOpenApplication(outer);
      return outer;
    }
    const completed = Q(yield* CompleteOpenApplication(application));
    if (completed) bases.push(completed);
  }
  if (bases.length === 0) return applied;
  return ExtendAppliedInterface(applied, bases)
    ?? Throw.TypeError('$1 cannot extend $2: it is not an interface or a type with a structural form', Value(declaration.BindingIdentifier.name), Value(bases.map((base) => displayType(base)).join(', ')));
}

// An application of an interface whose members apply it to growing arguments
// is completed as far as a program reads it.
let openApplicationDepth = 0;

const memberClauses = new WeakMap<ParseNode, readonly ParseNode.WhereClause[]>();
/** The clauses of the members that the type of an alias writes which decide, for the alias's arguments, whether a member can be called at all. */
function memberClausesOf(declaration: ParseNode.TypeAliasDeclaration): readonly ParseNode.WhereClause[] {
  let known = memberClauses.get(declaration);
  if (!known) {
    const found: ParseNode.WhereClause[] = [];
    const visit = (node: ParseNode): void => {
      if (node.type === 'MethodSignature') found.push(...DecidingClauses(node, declaration.TypeParameters?.TypeParameterList ?? []));
      for (const [key, child] of Object.entries(node)) {
        if (key === 'parent' || key === 'location') continue;
        for (const part of Array.isArray(child) ? child : [child]) if (part && typeof part === 'object' && 'type' in part) visit(part as ParseNode);
      }
    };
    visit(declaration.Type);
    memberClauses.set(declaration, known = found);
  }
  return known;
}

/** #sec-generic-where: whether the clauses of a member of an object type let it be called for the arguments of the declarations around it. */
function* MemberIsOffered(member: ParseNode.MethodSignature): PlainEvaluator<boolean> {
  const parameters: ParseNode.TypeParameter[] = [];
  for (let at: ParseNode | undefined = member.parent; at; at = at.parent) {
    parameters.push(...((at as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters?.TypeParameterList ?? []));
  }
  const open = openParametersOf(currentTypeParameterFrame() ?? new Map());
  for (const clause of DecidingClauses(member, parameters)) {
    if (clauseIsOpen(clause, open)) continue;
    const holds = Q(yield* EvaluateRefinementPredicate(clause.RefinementPredicate, Value.undefined));
    if (!holds) return false;
  }
  return true;
}

/** #sec-generic-where: whether a member can be called at all for the arguments of the declaration around it. */
function* GuardHolds({ Clause, Parameters, Bindings, Context }: OpenGuard): PlainEvaluator<boolean> {
  const frame = new Map<string, TypeRecord>();
  for (const parameter of Parameters) {
    const { name } = parameter.BindingIdentifier;
    const bound = Bindings.get(name);
    if (bound && !isOpenType(bound)) Q(yield* BindTypeParameterTyped(frame, name, bound, parameter));
  }
  return yield* InCapturedTypeContext(Context, () => {
    const context = surroundingAgent.runningExecutionContext;
    context.LexicalEnvironment = NewTypeParameterEnvironment(context.LexicalEnvironment, Parameters, frame);
    return EvaluateRefinementPredicate(Clause.RefinementPredicate, Value.undefined);
  }, frame);
}

export function* InstantiateGenericAlias(
  declaration: ParseNode.TypeAliasDeclaration,
  argRecords: readonly TypeRecord[],
  descriptor?: TypeRecord,
  argNames: readonly (string | undefined)[] = argRecords.map(() => undefined),
  computedKinds?: readonly (boolean | undefined)[],
): PlainEvaluator<TypeRecord> {
  const captured = GenericAliasContextOf(descriptor);
  const context = surroundingAgent.runningExecutionContext;
  const savedEnvironment = context.LexicalEnvironment;
  // Written arguments have already evaluated in the caller. Alias defaults,
  // constraints and expansion cannot read the caller's generic bindings.
  const savedFrames = captured ? typeParameterFrames.splice(0) : undefined;
  if (captured) {
    context.LexicalEnvironment = captured.Environment;
    pushTypeParameterFrame(new Map(captured.Bindings));
  }
  try {
    return yield* InstantiateGenericAliasInContext(declaration, argRecords, argNames, captured?.Bindings ?? currentTypeParameterFrame() ?? new Map(), computedKinds, descriptor);
  } finally {
    context.LexicalEnvironment = savedEnvironment;
    if (savedFrames) typeParameterFrames.splice(0, typeParameterFrames.length, ...savedFrames);
  }
}

function* InstantiateGenericAliasInContext(
  declaration: ParseNode.TypeAliasDeclaration,
  argRecords: readonly TypeRecord[],
  argNames: readonly (string | undefined)[],
  captures: ReadonlyMap<string, TypeRecord>,
  computedKinds?: readonly (boolean | undefined)[],
  descriptor?: TypeRecord,
): PlainEvaluator<TypeRecord> {
  const params = declaration.TypeParameters?.TypeParameterList ?? [];
  // proposal-runtime-types #sec-evaluation-budget: instantiating an alias is
  // type-level evaluation and must be metered. Without this a self-referential
  // alias - `type R<T> = R.<T>` - recursed until the HOST stack overflowed,
  // which is not an engine262 completion at all: no program could observe it
  // and the diagnostic the clause requires never appeared. The clause says
  // exhaustion is "not an abrupt completion the evaluated code can observe" and
  // that the evaluation is "abandoned"; a stack overflow is neither.
  // The budget is opened here when nothing has opened one. check-pass brackets
  // the CHECKING pass, and a `const` annotation is resolved at run time on a
  // path that never entered it - so ConsumeEvaluationSteps found no frame and
  // silently returned, which is why metering alone did not stop the recursion.
  // BeginTypeEvaluation joins an enclosing frame when there is one, so opening
  // it here does not reset a budget that is already running.
  // The budget frame must SPAN the recursive instantiation, not just the check
  // before it. Opening and closing it around the check alone let each level
  // open a fresh frame, so every recursion started from zero steps and the
  // stack overflowed exactly as before. BeginTypeEvaluation joins an enclosing
  // frame rather than opening a new one, which is what makes the span work.
  BeginTypeEvaluation();
  try {
    ConsumeEvaluationSteps(1);
    if (IsBudgetExhausted()) {
      return Throw.TypeError(
        'the type evaluation budget was exhausted at $1',
        Value(declaration.BindingIdentifier.name),
      );
    }
    const frame = new Map<string, TypeRecord>();
    const open: OpenBinding = { Unjudged: false, Undetermined: false };
    const written = argRecords;
    argRecords = Q(yield* BindTypeArgumentRecordsInto(params, argRecords, argNames, frame, declaration.BindingIdentifier.name, undefined, undefined, computedKinds, undefined, open));
    // A value generic binds as a value of its domain, as a function's or a
    // class's does, so a clause reading it compares like with like.
    for (const parameter of params) {
      const name = parameter.BindingIdentifier?.name;
      const bound = name ? frame.get(name) : undefined;
      if (name && bound && (parameter as { IsValueParameter?: boolean }).IsValueParameter) Q(yield* BindTypeParameterTyped(frame, name, bound, parameter as never));
    }
    // #sec-specialization-lists: an application of an alias family with CASES selects
    // its right-hand side as a class application selects its body - by the
    // function rule, once its arguments are closed, as they are here - and the
    // selected case's captures join the frame.
    let selectedType: ParseNode.Type = declaration.Type;
    let caseFrame: Map<string, TypeRecord> | undefined;
    const aliasCases = FamilyCasesOf(declaration);
    const openParameters = openParametersOf(frame);
    if (descriptor && openParameters.size > 0) {
      // Which case applies, what a refinement asks of a value and which members
      // can be called are settled by the arguments; a clause over the
      // parameters alone leaves the type as it is written.
      const clauses = declaration.WhereClauses ?? [];
      const settled = aliasCases.length > 0 || clauses.some((clause) => mentionsThis([clause]))
        || memberClausesOf(declaration).some((clause) => clauseIsOpen(clause, openParameters));
      open.Undetermined ||= settled;
      open.Unjudged ||= settled || clauses.some((clause) => clauseIsOpen(clause, openParameters));
      if (open.Unjudged) {
        const application = OpenApplicationRecord(openCalleeOf(descriptor), written, argNames);
        RetainOpenApplication(application);
        if (open.Undetermined) return application;
      }
    }
    if (aliasCases.length > 0) {
      const selected = Q(yield* SelectClassCase(declaration as never, aliasCases as never, argRecords));
      if (selected) {
        selectedType = (selected.Declaration as unknown as ParseNode.TypeAliasDeclaration).Type;
        caseFrame = selected.Frame;
      }
    }
    for (const [captured, record] of caseFrame ?? []) {
      frame.set(captured, record);
    }
    const context = surroundingAgent.runningExecutionContext;
    const region = typeResolutionPaths.get(context)?.region ?? context;
    const enclosing = AliasFormationFor(region);
    const formation = enclosing ?? BeginAliasFormation(region);
    const repeated = MatchingAliasExpansion(formation, declaration, context.LexicalEnvironment, captures, argRecords);
    if (repeated) return repeated.placeholder;
    const expansion: AliasExpansion = {
      declaration, environment: context.LexicalEnvironment, captures, arguments: argRecords,
      placeholder: { Kind: 'object', Properties: [], IndexSignatures: [] },
    };
    formation.active.push(expansion);
    formation.entries.push(expansion);
    const priorEnvironment = context.LexicalEnvironment;
    const selectedDeclaration = selectedType.parent as { TypeParameters?: ParseNode.TypeParameters } | undefined;
    context.LexicalEnvironment = NewTypeParameterEnvironment(priorEnvironment,
      [...params, ...selectedDeclaration?.TypeParameters?.Captures ?? []], frame);
    typeParameterFrames.push(frame);
    try {
      let body = Q(yield* TypeNodeToTypeRecord(selectedType));
      expansion.result = body;
      if (!formation.entries.some((entry) => entry.placeholder === body)) tieAliasKnot(expansion.placeholder, body);
      // The BACKSTOP. #sec-generic-where:
      // a `where` clause is "checked at each specialization once its parameters
      // are bound. Where the expression is *false* for an application's
      // bindings, that application is a type error."
      //
      // The clauses were DROPPED here: a generic alias binds as a nominal record
      // carrying its Declaration, but instantiation returned the resolved body
      // and nothing carried them forward - so `Pos.<0>` was admitted while the
      // same alias written bare, `Deflt`, refused.
      //
      // Checked with the parameter frame still pushed, which is the only place
      // the bindings exist. The early check is what a developer should
      // usually meet; this catches an application the checker did not see.
      // Only a generic TYPE ALIAS. A dependent-record declaration also carries
      // `WhereClauses`, and its predicates read `this` - evaluating one here,
      // with no value to read, answers the wrong question rather than none.
      const clauses = (declaration as { type?: string, WhereClauses?: readonly ParseNode.WhereClause[] | null }).type === 'TypeAliasDeclaration'
        ? (declaration as { WhereClauses?: readonly ParseNode.WhereClause[] | null }).WhereClauses
        : null;
      if (clauses && clauses.length > 0) {
        for (const clause of clauses) {
          if (mentionsThis([clause]) || clauseIsOpen(clause, openParameters)) continue;
          if (GenericWhereVerified(clause, frame)) continue;
          const holds = Q(yield* EvaluateRefinementPredicate(clause.RefinementPredicate, Value.undefined));
          if (holds === false) {
            // #sec-generic-where: the
            // error is "reported against the CLAUSE'S SOURCE" - not against the
            // application that failed it. Measured, the function form already
            // does this and the alias form did not: a violated `Pos.<0>` pointed
            // at the assignment on the use line, where `g.<0>()` points at
            // `where N > 0` on the declaration.
            //
            // One clause of one sentence, and the two positions had drifted
            // apart because each site reported wherever it happened to be.
            surroundingAgent.runningExecutionContext.callSite.setLocation(clause as never);
            return Throw.TypeError('a $1 clause is not satisfied by this application', Value('where'));
          }
        }
      }
      const refinements = clauses?.filter((clause) => mentionsThis([clause]));
      if (refinements?.length) {
        // Tie recursive edges to the refined type, not only to its bare shape.
        // Keep the body separate from its placeholder so the wrapper's base
        // does not accidentally become the wrapper itself.
        body = Q(yield* SourceWhereType(body, refinements, priorEnvironment));
        expansion.result = body;
        tieAliasKnot(expansion.placeholder, body);
      }
      if (!enclosing) {
        const unproductive = CompleteAliasFormation(formation);
        if (unproductive) return Throw.TypeError('$1 is defined as itself, so it denotes no type', Value(unproductive.declaration.BindingIdentifier.name));
        for (const entry of formation.entries) {
          const cycle = FirstInvalidAliasCycle(entry.placeholder);
          if (!cycle) continue;
          const name = Value(entry.declaration.BindingIdentifier.name);
          if (cycle.kind === 'unproductive') return Throw.TypeError('$1 is defined as itself, so it denotes no type', name);
          return Throw.TypeError('$1 contains itself through field $2, so it has no finite layout', name, Value(cycle.member));
        }
      }
      return enclosing ? body : expansion.placeholder;
    } finally {
      typeParameterFrames.pop();
      context.LexicalEnvironment = priorEnvironment;
      formation.active.pop();
      if (!enclosing) EndAliasFormation(region);
    }
  } finally {
    EndTypeEvaluation();
  }
}

/**
 * proposal-runtime-types (spec sec-computed-constraints): infer the
 * bindings of a generic function's type parameters from the actual argument values
 * at a call. Parameters bind left to right; each parameter's constraint is
 * evaluated over the bindings so far (computed constraints), then the parameter is
 * inferred from the arguments and checked. Where a parameter's evaluated constraint
 * is a literal type or a union/tuple of literal types, the inferred binding is the
 * LITERAL type of the argument's value, not the widened base (spec line 928); this
 * is what the return-type transform reads back. Returns the frame of bindings.
 *
 * The inference matches a type parameter to a formal parameter whose annotation IS
 * that parameter: `x: T` infers T from x's argument, and a rest `...parts: S`
 * infers S as the tuple of the trailing arguments' (literal, under constraint)
 * types. A parameter with no inferable argument falls back to its default, if any.
 */
/**
 * Rung three (#sec-inference-through-results, #sec-declared-inverses): the name of the
 * BUILDER - a computed type in a parameter annotation - through which a type
 * parameter is reached but not bound, or null where no annotation mentions the
 * parameter inside a computed type. A parameter reached only through a builder
 * binds through that builder's declared inverse and never by search; a call
 * that supplies no explicit argument for it is refused naming the builder,
 * rather than binding it silently to `any` and letting the builder run over
 * nothing.
 */
function builderMentioning(formals: readonly ParseNode[], paramName: string): string | null {
  const mentions = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') {
      return false;
    }
    const n = node as { type?: string, name?: string, TypeName?: { IdentifierReference?: { name?: string }, MemberNames?: readonly unknown[] } };
    if (n.type === 'TypeReference' && n.TypeName?.IdentifierReference?.name === paramName && (n.TypeName.MemberNames?.length ?? 0) === 0) {
      return true;
    }
    // A computed type's arguments are EXPRESSIONS: `T` in `wrapOf(T)` is an
    // IdentifierReference naming the parameter.
    if (n.type === 'IdentifierReference' && n.name === paramName) {
      return true;
    }
    for (const key of Object.keys(n)) {
      if (key === 'parent' || key === 'location') {
        continue;
      }
      const child = (n as Record<string, unknown>)[key];
      if (Array.isArray(child) ? child.some(mentions) : (child && typeof child === 'object' && mentions(child))) {
        return true;
      }
    }
    return false;
  };
  const builderIn = (node: unknown): string | null => {
    if (!node || typeof node !== 'object') {
      return null;
    }
    const n = node as { type?: string, Callee?: { TypeName?: { IdentifierReference?: { name?: string } } }, Arguments?: readonly unknown[] };
    if (n.type === 'ComputedType' && (n.Arguments ?? []).some(mentions)) {
      return n.Callee?.TypeName?.IdentifierReference?.name ?? 'the builder';
    }
    for (const key of Object.keys(n)) {
      if (key === 'parent' || key === 'location') {
        continue;
      }
      const child = (n as Record<string, unknown>)[key];
      const found = Array.isArray(child) ? child.map(builderIn).find((x) => x !== null) ?? null : (child && typeof child === 'object' ? builderIn(child) : null);
      if (found) {
        return found;
      }
    }
    return null;
  };
  for (const f of formals) {
    const annotation = (f as { TypeAnnotation?: { Type?: unknown } | null }).TypeAnnotation;
    const found = builderIn(annotation?.Type);
    if (found) {
      return found;
    }
  }
  return null;
}

/**
 * Rung two (#sec-inference-through-results): the inhabitants of a CLOSED
 * constraint - `boolean`, a literal, a union of those, an enumeration by its
 * members, and a stated-extent array of any of these (the pack case, as
 * tuples) - or null where the constraint is open.
 *
 * The cap is 64, and it is #sec-inference-through-results' OWN ceiling rather
 * than a host choice: "Trials are counted against a ceiling of 64, which is this
 * clause's own and not the host-defined budget ... because the ceiling is fixed
 * rather than host-tunable, whether a program's inference succeeds is a fact
 * about the program." A candidate set's size is a sum over the parameters
 * trialed, and each size is fixed by a declaration the program contains, so this
 * number is one a reader can compute and every implementation can honour -
 * unlike the evaluation budget, which meters arbitrary evaluation and is
 * host-defined for that reason.
 */
const TRIAL_CEILING = 64;
function closedInhabitants(constraint: TypeRecord, cap = TRIAL_CEILING): TypeRecord[] | null {
  if (constraint.Kind === 'primitive' && constraint.Name === 'boolean') {
    return [{ Kind: 'literal', Value: Value.true, Base: constraint } as TypeRecord, { Kind: 'literal', Value: Value.false, Base: constraint } as TypeRecord];
  }
  if (constraint.Kind === 'literal') {
    return [constraint];
  }
  // #sec-trial-specialization: "an enum of types ... whose candidates are ...
  // the enumerators in declaration order". An enum whose enumerators are not
  // all Type Objects - a numeric or string enum - is not an enum of types and
  // proposes nothing.
  if (constraint.Kind === 'nominal' && constraint.EnumMembers !== undefined) {
    const records = constraint.EnumMembers.map((m) => (isTypeObject(m) ? m.TypeRecord : null));
    if (records.length === 0 || records.some((r) => !r)) {
      return null;
    }
    return records.length <= cap ? records as TypeRecord[] : null;
  }
  if (constraint.Kind === 'union') {
    // #sec-trial-specialization: "a union of types ... whose candidates are the
    // members in declaration order". The candidates are the MEMBER TYPES, not
    // the members' own inhabitants: `T: type extends uint8 | string` trials
    // `uint8` and `string`. Flattening each member's inhabitants refused every
    // union with a member that is not itself enumerable, which is most of them,
    // and then reported "declares no inverse" for a call one candidate fits.
    // For a union of literals the two readings agree, a literal's one
    // inhabitant being itself.
    const members = (constraint as { Members: readonly TypeRecord[] }).Members;
    if (members.some((m) => m.Kind === 'any' || m.Kind === 'parameter' || m.Kind === 'deferred')) {
      return null;
    }
    return members.length <= cap ? [...members] : null;
  }
  if (constraint.Kind === 'array') {
    const extent = (constraint as { Extent?: number | string }).Extent;
    if (typeof extent !== 'number') {
      return null;
    }
    const element = closedInhabitants(constraint.Element, cap);
    if (!element || element.length ** extent > cap) {
      return null;
    }
    let tuples: TypeRecord[][] = [[]];
    for (let k = 0; k < extent; k += 1) {
      tuples = tuples.flatMap((t) => element.map((e) => [...t, e]));
    }
    return tuples.map((t) => CanonicalizeType({ Kind: 'tuple', Elements: t.map((e) => ({ Type: e, Rest: false, Initial: 'none' })) } as TypeRecord));
  }
  return null;
}

/** One inverse call per (computed-type site, argument type), the spec's memoization. */
const inverseProposals = new WeakMap<object, Map<string, Value>>();

/** The computed-type node in `formals` whose arguments mention `paramName`, with the index of the formal that carries it. */
function builderSiteMentioning(formals: readonly ParseNode[], paramName: string): { node: object, formalIndex: number } | null {
  const mentions = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') {
      return false;
    }
    const n = node as { type?: string, name?: string, TypeName?: { IdentifierReference?: { name?: string }, MemberNames?: readonly unknown[] } };
    if (n.type === 'TypeReference' && n.TypeName?.IdentifierReference?.name === paramName && (n.TypeName.MemberNames?.length ?? 0) === 0) {
      return true;
    }
    if (n.type === 'IdentifierReference' && n.name === paramName) {
      return true;
    }
    return Object.keys(n).some((key) => {
      if (key === 'parent' || key === 'location') {
        return false;
      }
      const child = (n as Record<string, unknown>)[key];
      return Array.isArray(child) ? child.some(mentions) : (!!child && typeof child === 'object' && mentions(child));
    });
  };
  const siteIn = (node: unknown): object | null => {
    if (!node || typeof node !== 'object') {
      return null;
    }
    const n = node as { type?: string, Arguments?: readonly unknown[] };
    if (n.type === 'ComputedType' && (n.Arguments ?? []).some(mentions)) {
      return n;
    }
    for (const key of Object.keys(n)) {
      if (key === 'parent' || key === 'location') {
        continue;
      }
      const child = (n as Record<string, unknown>)[key];
      const found = Array.isArray(child) ? child.map(siteIn).find((x) => x !== null) ?? null : (child && typeof child === 'object' ? siteIn(child) : null);
      if (found) {
        return found;
      }
    }
    return null;
  };
  for (let i = 0; i < formals.length; i += 1) {
    const annotation = (formals[i] as { TypeAnnotation?: { Type?: unknown } | null }).TypeAnnotation;
    const found = siteIn(annotation?.Type);
    if (found) {
      return { node: found, formalIndex: i };
    }
  }
  return null;
}

/**
 * proposal-runtime-types #sec-inference-through-results: the ARGUMENTS the shared inference core
 * reads, behind an oracle.
 *
 * One matching rule, two callers. The runtime binds a generic call's or
 * construction's parameters from VALUES; the checker binds the same
 * parameters from Static Types, so that `new Box(x)`'s static and runtime
 * types cannot disagree by being computed twice. The first rung of the ladder
 * needs only an argument's type, but the trial and declared-inverse rungs
 * VERIFY a candidate against the arguments (`IsOfType` on a value,
 * `IsAssignable` on a Static Type), and the literal rule needs a literal type -
 * so the core cannot be shared "as-is" over types; it is shared over this.
 *
 * `typeOf` reads through a reference to its referent, the rule the design
 * states for a `ref` argument ("a `ref` argument contributing its referent's").
 */
export interface InferenceArguments {
  readonly length: number;
  /** The type of argument _i_: its runtime type, or its Static Type. */
  typeOf(i: number): PlainEvaluator<TypeRecord>;
  /** The literal type of argument _i_, where the literal rule governs the parameter. */
  literalTypeOf(i: number): PlainEvaluator<TypeRecord>;
  /** Borrowed slots are invariant, including at a constrained direct formal. */
  locationType?(i: number): TypeRecord | undefined;
  /** Whether argument _i_ is of type _t_ - membership on a value, assignability on a Static Type. */
  satisfies(i: number, t: TypeRecord): PlainEvaluator<boolean>;
  /** The value of argument _i_, where there is one. */
  valueAt?(i: number): Value | undefined;
  /** Whether argument _i_ is a number that the call writes, without a type of its own. */
  isWrittenNumber?(i: number): boolean;
}

/** The runtime's oracle: values, read through references. */
export function valueArguments(args: readonly Value[]): InferenceArguments {
  const referent = function* (i: number): PlainEvaluator<Value> {
    const a = args[i] ?? Value.undefined;
    if (a instanceof ReferenceValue) {
      return Q(yield* GetValue(a.Location));
    }
    return a;
  };
  return {
    length: args.length,
    valueAt: (i) => (args[i] instanceof ReferenceValue ? undefined : args[i]),
    isWrittenNumber: (i) => IsWrittenNumberArgument(args, i),
    * typeOf(i) {
      // A callable argument's type is its signature, as RuntimeTypeOf now
      // answers at any depth (#sec-function-types); the case this once carried by
      // hand for a top-level callback is the same path.
      return RuntimeTypeOf(Q(yield* referent(i)));
    },
    locationType(i) {
      const value = args[i];
      return value instanceof ReferenceValue ? DeclaredReferenceLocationType(value.Location) : undefined;
    },
    * literalTypeOf(i) {
      return literalTypeOf(Q(yield* referent(i)));
    },
    * satisfies(i, t) {
      return Q(yield* IsOfType(Q(yield* referent(i)), t));
    },
  };
}

/**
 * The checker's oracle: the arguments' Static Types, for a trial run before the
 * program does (#sec-trial-specialization). A type is its own literal type
 * where it is one, and an argument satisfies a type where its Static Type is
 * assignable to it - the static reading the interface above names alongside
 * the run time's.
 */
export function staticArguments(types: readonly TypeRecord[]): InferenceArguments {
  return {
    length: types.length,
    * typeOf(i) {
      return types[i]!;
    },
    * literalTypeOf(i) {
      return types[i]!;
    },
    * satisfies(i, t) {
      return IsAssignable(types[i]!, t);
    },
  };
}

/**
 * Forward verification: every annotated formal, evaluated over the frame as it
 * stands, accepts the arguments it receives. The check an explicitly
 * specialized call faces, performed by the same operations, and shared by the
 * trial rung and the inverse rung.
 */
function* formalsAcceptArguments(formals: readonly ParseNode[], args: InferenceArguments): PlainEvaluator<boolean> {
  for (let i = 0; i < formals.length; i += 1) {
    const annotation = (formals[i] as { TypeAnnotation?: { Type?: ParseNode.Type } | null }).TypeAnnotation;
    if (!annotation?.Type) {
      continue;
    }
    const resolved = EnsureCompletion(yield* TypeNodeToTypeRecord(annotation.Type));
    if (resolved.Type !== 'normal') {
      return false;
    }
    const isRest = (formals[i] as { type?: string }).type === 'BindingRestElement';
    const wanted = isRest ? restElementType(resolved.Value as TypeRecord) : resolved.Value as TypeRecord;
    const indices: number[] = [];
    if (isRest) {
      for (let k = i; k < args.length; k += 1) {
        indices.push(k);
      }
    } else if (i < args.length) {
      indices.push(i);
    }
    for (const k of indices) {
      const fits = EnsureCompletion(yield* args.satisfies(k, wanted));
      if (fits.Type !== 'normal' || fits.Value !== true) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Rung three's positive half. Returns the verified binding, null where the
 * builder declares no inverse, or a throw completion where a proposal exists
 * and fails - naming the builder and the proposal.
 */
function* proposeThroughDeclaredInverse(
  builder: string,
  paramName: string,
  formals: readonly ParseNode[],
  args: InferenceArguments,
  typeParameters: readonly ParseNode.TypeParameter[],
  frame: Map<string, TypeRecord>,
): PlainEvaluator<TypeRecord | null> {
  const site = builderSiteMentioning(formals, paramName);
  if (!site) {
    return null;
  }
  // The builder's name resolves as the computed type's own callee does.
  const builderRef = EnsureCompletion(yield* ResolveTypeName(Value(builder)));
  if (builderRef.Type !== 'normal') {
    return null;
  }
  const builderFn = EnsureCompletion(yield* GetValue(builderRef.Value as never));
  if (builderFn.Type !== 'normal') {
    return null;
  }
  const inverse = DeclaredInverseOf(MetadataObjectFor(builderFn.Value as Value, undefined));
  if (inverse === undefined) {
    return null;
  }
  // The argument's type - a rest's is the tuple of what it collects.
  const formal = formals[site.formalIndex]! as { type?: string };
  let argType: TypeRecord;
  if (formal.type === 'BindingRestElement') {
    const elements: { Type: TypeRecord, Rest: boolean, Initial: 'none' }[] = [];
    for (let k = site.formalIndex; k < args.length; k += 1) {
      elements.push({ Type: Q(yield* args.typeOf(k)), Rest: false, Initial: 'none' });
    }
    argType = CanonicalizeType({ Kind: 'tuple', Elements: elements } as TypeRecord);
  } else {
    if (site.formalIndex >= args.length) {
      return null;
    }
    argType = Q(yield* args.typeOf(site.formalIndex));
  }
  // Memoized per site and argument type; metered.
  let table = inverseProposals.get(site.node);
  if (!table) {
    table = new Map<string, Value>();
    inverseProposals.set(site.node, table);
  }
  const key = orderKey(argType);
  let proposal = table.get(key);
  if (proposal === undefined) {
    BeginTypeEvaluation();
    EnterTypeComputation(`the inverse of ${builder}`);
    BeginFragmentEvaluation();
    try {
      ConsumeEvaluationSteps(1);
      if (IsBudgetExhausted()) {
        return Throw.TypeError('$1', Value(`the evaluation budget is exhausted evaluating the inverse of ${builder}`));
      }
      const called = EnsureCompletion(yield* Call(inverse, Value.undefined, [GetTypeObject(argType)]));
      // Never memoize a fallback returned by a catch after semantic exhaustion.
      if (IsBudgetExhausted()) {
        return Throw.TypeError('$1', Value(`the evaluation budget is exhausted evaluating the inverse of ${builder}`));
      }
      if (called.Type !== 'normal') {
        return called as never;
      }
      proposal = called.Value as Value;
      table.set(key, proposal);
    } finally {
      EndFragmentEvaluation();
      ExitTypeComputation();
      EndTypeEvaluation();
    }
  }
  // The proposal: a Type Object, or an object of Type Objects keyed by name.
  const recordOf = (v: Value): TypeRecord | null => ((v as { TypeRecord?: TypeRecord }).TypeRecord ?? null);
  const proposals = new Map<string, TypeRecord>();
  const own = recordOf(proposal);
  if (own) {
    proposals.set(paramName, own);
  } else if (proposal instanceof ObjectValue) {
    for (const tp of typeParameters) {
      const name = tp.BindingIdentifier?.name;
      if (!name) {
        continue;
      }
      const got = EnsureCompletion(yield* Get(proposal, Value(name)));
      if (got.Type === 'normal') {
        const r = recordOf(got.Value as Value);
        if (r) {
          proposals.set(name, r);
        }
      }
    }
  }
  if (!proposals.has(paramName)) {
    return Throw.TypeError('$1', Value(`${builder}'s inverse returned no proposal for ${paramName}; an inverse returns a type, or an object of types keyed by parameter name`));
  }
  // Forward verification - the check an explicitly specialized call faces.
  for (const [name, record] of proposals) {
    frame.set(name, record);
  }
  const accepts = Q(yield* formalsAcceptArguments(formals, args));
  if (!accepts) {
    for (const name of proposals.keys()) {
      frame.delete(name);
    }
    return Throw.TypeError('$1', Value(`${builder}'s inverse proposed ${displayType(proposals.get(paramName)!)}, which its forward evaluation does not accept for these arguments; supply explicit type arguments for ${paramName}`));
  }
  // The other named proposals stay in the frame for their own parameters' turn.
  frame.delete(paramName);
  return proposals.get(paramName)!;
}

// The source of an explicit generic call or construction decides whether
// type arguments could have been written. This is independent of searches.
let inferenceSource: ParseNode | undefined;
export function EnterCall(call: ParseNode): ParseNode | undefined {
  const before = inferenceSource;
  inferenceSource = call;
  return before;
}
export function LeaveCall(before: ParseNode | undefined): void {
  inferenceSource = before;
}

/**
 * The runtime's entry: bind a declaration's type parameters from a call's or a
 * construction's argument VALUES. A wrapper over `InferGenericBindingsFrom`
 * with the value oracle; the checker calls the core with its own.
 */
export function* InferGenericBindings(
  typeParameters: readonly ParseNode.TypeParameter[],
  formals: readonly ParseNode[],
  args: readonly Value[],
  preBound?: ReadonlyMap<string, TypeRecord>,
  parameterRecords?: readonly TypeParameterRecord[],
  effectiveInputs?: readonly ParameterRecord[],
  defaulted?: Set<ParseNode.TypeParameter>,
  plain = !!inferenceSource && !IsInTypedSource(inferenceSource),
): PlainEvaluator<Map<string, TypeRecord>> {
  return yield* InferGenericBindingsFrom(typeParameters, formals, valueArguments(args), preBound, parameterRecords, effectiveInputs, defaulted, plain);
}

/**
 * proposal-runtime-types #sec-computed-constraints, #sec-inference-through-results:
 * the shared matching core. Parameters bind left to right; each takes, in order,
 * a binding already made (`preBound` - an explicit argument, an enclosing
 * specialization's frame, or the CONTEXTUAL type of a construction), a binding
 * inferred from the argument a formal annotated with it receives, a binding
 * proposed by trial or by a declared inverse where the parameter is reached only
 * through a builder, or its declared default. The ladder is the one the
 * specification states and it is the same for a call and for a construction.
 */
/**
 * Whether every arm of a binding is a LITERAL that fits the constraint.
 *
 * A binding is the join of the arguments that contributed it, so two literals
 * to one parameter give a union - `add(200, 100)` for `add<T: uint8>` binds
 * `100 | 200`. Plain assignability refuses that union against `uint8`, since a
 * literal's widened base is not assignable to a sized type; the literal-fit
 * rule of #sec-literal-propagation is what admits `200` in a `uint8` position,
 * and it admits a union of such literals on the same terms.
 */
function literalArmsFit(bound: TypeRecord, constraint: TypeRecord): boolean {
  const fitsOne = (arm: TypeRecord, target: TypeRecord): boolean => arm.Kind === 'literal'
    && (IsAssignable(arm, target) || literalFitsNumericType(arm, target));
  // A PACK binds a tuple, and an array constraint is invariant - `['a','b','c']`
  // is assignable to no `[].<string>` - so the element type is what admits it,
  // each element on the same literal-fit terms as a scalar. The checker makes
  // the same judgment for the same binding; the two must agree.
  if (constraint.Kind === 'array' && bound.Kind === 'tuple') {
    return bound.Elements.every((entry) => !entry.Rest)
      && !packConstraintRefuses(bound.Elements.map((entry) => entry.Type), constraint);
  }
  // A TUPLE constraint against a tuple bound is element-wise for the reason the
  // array constraint above is: the bound is a tuple of the literals a program
  // wrote, and each position is admitted on the same terms as a scalar.
  if (constraint.Kind === 'tuple' && bound.Kind === 'tuple') {
    const wanted = (constraint as { Elements: readonly { Type: TypeRecord }[] }).Elements;
    const got = (bound as { Elements: readonly { Type: TypeRecord }[] }).Elements;
    return wanted.length === got.length
      && got.every((el, i) => fitsOne(el.Type, wanted[i]!.Type) || IsAssignable(el.Type, wanted[i]!.Type));
  }
  const arms = bound.Kind === 'union'
    ? (bound as { Members: readonly TypeRecord[] }).Members
    : [bound];
  return arms.length > 0 && arms.every((arm) => fitsOne(arm, constraint));
}

export function* InferGenericBindingsFrom(
  typeParameters: readonly ParseNode.TypeParameter[],
  formals: readonly ParseNode[],
  args: InferenceArguments,
  preBound?: ReadonlyMap<string, TypeRecord>,
  parameterRecords?: readonly TypeParameterRecord[],
  effectiveInputs?: readonly ParameterRecord[],
  defaulted?: Set<ParseNode.TypeParameter>,
  // A source text without types can't write a type argument.
  plain = false,
): PlainEvaluator<Map<string, TypeRecord>> {
  const frame = new Map<string, TypeRecord>();
  let structural: Map<string, TypeRecord> | null = null;
  let inputs: InferenceInputs | null | undefined;
  // Index the formal parameters: the ordinary ones by position, and the rest
  // element (if any) by the index at which trailing arguments begin.
  const ordinary: { name: string, annotationName: string | null }[] = [];
  let restName: string | null = null;
  let restAnnotationName: string | null = null;
  // The parameter that names the element type of a final rest. Each argument that the rest collects is received at it.
  let restElementName: string | null = null;
  const adoptedName = (index: number): string | null => {
    const type = effectiveInputs?.[index]?.Type;
    return type?.Kind === 'parameter' && typeParameters.some((p) =>
      type.CapturedDeclaration ? type.CapturedDeclaration === p : type.Name === p.BindingIdentifier.name) ? type.Name : null;
  };
  for (const [index, p] of formals.entries()) {
    const node = p as { type?: string, BindingIdentifier?: { name: string }, TypeAnnotation?: ParseNode.TypeAnnotation | null, BindingRestElement?: { BindingIdentifier?: { name: string }, TypeAnnotation?: ParseNode.TypeAnnotation | null } };
    if (node.type === 'BindingRestElement') {
      const rest = node as { BindingIdentifier?: { name: string }, TypeAnnotation?: ParseNode.TypeAnnotation | null };
      restName = rest.BindingIdentifier?.name ?? null;
      restAnnotationName = rest.TypeAnnotation ? annotationTypeName(rest.TypeAnnotation) : adoptedName(index);
      const collected = rest.TypeAnnotation?.Type;
      const element = collected?.type === 'ArrayType' && !collected.ArrayExtent ? collected.TypeArguments?.TypeArgumentList[0] : undefined;
      if (index === formals.length - 1 && element) restElementName = annotationTypeName({ Type: element } as ParseNode.TypeAnnotation);
    } else {
      ordinary.push({ name: node.BindingIdentifier?.name ?? '', annotationName: node.TypeAnnotation ? annotationTypeName(node.TypeAnnotation) : adoptedName(index) });
    }
  }

  const byReference = (i: number): boolean => {
    const at = Math.min(i, formals.length - 1);
    return !!(formals[at] as { Ref?: boolean }).Ref || !!effectiveInputs?.[at]?.Ref;
  };

  const context = surroundingAgent.runningExecutionContext;
  const outer = context.LexicalEnvironment;
  context.LexicalEnvironment = NewTypeParameterEnvironment(outer, typeParameters, frame);
  const unjudged = preBound ? [...UnjudgedFrames(context.TypeFramesOfCall), ...(foundFrames.has(preBound) ? [preBound] : [])] : [];
  const checkerSupplied = unjudged.some((entry) => foundFrames.get(entry) === 'checker');
  pushTypeParameterFrame(frame);
  try {
    for (const tp of typeParameters) {
      const paramName = tp.BindingIdentifier.name;
      // A parameter ALREADY
      // BOUND - by the explicit arguments of `d.<4, 1>()`, a specialization's
      // frame, or the contextual type of the construction - keeps that
      // binding, and the parameters after it evaluate their computed
      // constraints and defaults OVER it. Inferring here first, with `N`
      // falling back to `any`, evaluated `M: uint32 = N.foo` against a Type
      // Object and refused every call of such a declaration.
      // A flattened ambient frame can also contain an unrelated caller's U.
      // Its spelling is not a pre-binding of this declaration's own U.
      const identities = preBound && declarationBindings.get(preBound);
      let pre = identities && !checkerSupplied ? identities.get(tp) : preBound?.get(paramName);
      if (pre && checkerSupplied && args.valueAt) {
        // #sec-dependent-result-instantiation: the class itself is that of an argument which the parameter was worked out from.
        pre = WithClassesByDeclaration(pre);
        for (const [i, formal] of formals.entries()) {
          if (i < args.length && FreeReferences(formal).some((reference) => reference.name === paramName)) pre = WithClassesOf(pre, args.valueAt(i));
        }
      }
      if (pre) {
        // Checker/contextual seeds bind this declaration just as the inferred
        // argument rung does. Captured contracts retain declaration identity.
        bindTypeParameter(frame, paramName, pre, tp);
        if (tp.TypeParameterConstraint && (checkerSupplied || unjudged.some((entry) => declarationBindings.get(entry)?.get(tp) === pre))) {
          const preConstraint = Q(yield* TypeParameterSourceRecord(tp, tp.TypeParameterConstraint, frame, parameterRecords));
          if (tp.IsVariadic && tp.IsValueParameter) {
            bindTypeParameter(frame, paramName, Q(yield* AdmitValuePack(pre, preConstraint, paramName)), tp);
          } else if (preConstraint !== null && !Q(yield* ConstraintAdmits(pre, preConstraint))
              && !literalArmsFit(pre, preConstraint)) {
            return Throw.TypeError('$1 is not assignable to $2', Value(displayType(pre)), Value(displayType(preConstraint)));
          }
        }
        continue;
      }
      // A bound still cues literal inference even when its own argument is
      // needed to form it. Earlier bindings are available in either case.
      const selfBound = hasSelfBound(tp);
      let constraint: TypeRecord | null = null;
      if (tp.TypeParameterConstraint && !selfBound) {
        constraint = Q(yield* TypeParameterSourceRecord(tp, tp.TypeParameterConstraint, frame, parameterRecords));
      }
      const literalRule = !!tp.TypeParameterConstraint;
      // generics.md "Binding a value generic from an argument": a VALUE
      // parameter bound through a formal typed by it binds the LITERAL type of
      // the argument - `init(Component.Transform, ...)` binds C to that
      // enumerator, and `new G((4 := uint32))` binds N to 4 - and not the
      // argument's type, which is the constraint itself and says nothing. The
      // value is then converted to the constraint as a default's is below, so
      // `N: uint32` binds a `uint32` 4 and not the plain Number it arrived as.
      // Confined to a PRIMITIVE constraint, where the conversion is defined;
      // an enum-constrained value parameter keeps the binding it had.
      const valueRule = (tp as { IsValueParameter?: boolean }).IsValueParameter === true
        && constraint !== null && constraint.Kind === 'primitive';

      // Find an ordinary parameter annotated with exactly this type parameter.
      let bound: TypeRecord | null = null;
      // EVERY ordinary parameter annotated with this type parameter, joined -
      // not the first. `findIndex` bound from one argument and left the rest to
      // be checked against it, so `add(200, 100)` for `add<T: uint8>(a: T, b: T)`
      // was refused - `100` against the `200` the first argument fixed - and the
      // answer depended on which argument was written first. The checker joins
      // the same contributions; this is the run time's half of the same rule.
      const ordIndices: number[] = [];
      ordinary.forEach((o, i) => {
        if (o.annotationName === paramName && i < args.length) {
          ordIndices.push(i);
        }
      });
      if (restElementName === paramName) {
        for (let i = ordinary.length; i < args.length; i += 1) ordIndices.push(i);
      }
      if (ordIndices.length > 0) {
        // A number that the call writes has the type of the values beside it, where that type can hold it
        // (#sec-numbers-beside-values).
        const isWritten = (i: number): boolean => !tp.IsValueParameter && !byReference(i) && args.isWrittenNumber?.(i) === true;
        for (const i of [...ordIndices.filter((at) => !isWritten(at)), ...ordIndices.filter(isWritten)]) {
          if (bound !== null && bound.Kind !== 'any' && isWritten(i) && !ordIndices.every(isWritten) && holdsWrittenNumber(bound, args.valueAt!(i)!)) continue;
          // `Q` is a macro and may not appear in a conditional expression; the
          // ternary this replaced compiled under the test pipeline and broke the
          // rollup build, leaving a stale bundle that every later probe read.
          let contributed;
          // The literal rule needs a value that HAS a literal type.
          //
          // #sec-computed-constraints says the binding is "the LITERAL type of
          // the argument's value", and an Object has none: `literalTypeOf` would
          // wrap the object itself as a ~literal~ Type Record, which is not a
          // type any rule can read. It showed as a *TypeError* whose message was
          // the object's internal slots - `f({ a: 1 })` for
          // `f<T: { a: uint8 }>` reached through an `any`, where the checker
          // does not refuse first.
          //
          // The guard belongs on the VALUE rather than on the constraint:
          // applying the literal rule to any constraint is what
          // #sec-computed-constraints requires, and it is right for every
          // argument that is a literal. What it cannot do is make an Object one.
          const ref = byReference(i);
          const location = ref && args.locationType?.(i);
          if (location && location.Kind !== 'any') {
            contributed = location;
          } else if (!ref && (literalRule || valueRule)) {
            contributed = Q(yield* args.literalTypeOf(i));
          } else {
            contributed = Q(yield* args.typeOf(i));
          }
          // An OBJECT has no literal type, so the rule does not reach it and the
          // argument's own type is what it contributes.
          //
          // An ARRAY is the exception the PACK path already makes: "A PACK binds
          // a tuple of literals", and an array argument at a constrained
          // parameter is the same information in one value rather than spread
          // across trailing arguments. Its own type widens each element -
          // `RuntimeTypeOf([1])` is `[].<number>` - so the literal a program
          // wrote is gone before the constraint is asked, and `[1]` could not
          // satisfy `[].<uint8>` through an inferred binding though it satisfies
          // a plain `t: [].<uint8>` parameter. A tuple of the elements' literal
          // types keeps it, and `literalArmsFit` already reads exactly that
          // shape against an array constraint.
          if (contributed.Kind === 'literal'
            && (contributed as { Value?: unknown }).Value instanceof ObjectValue) {
            const asArray = Q(yield* arrayElementLiteralTuple((contributed as { Value: Value }).Value));
            contributed = asArray ?? Q(yield* args.typeOf(i));
          }
          // Infer the admitted literal at each direct occurrence before the
          // join. An out-of-range Number cannot wrap to satisfy a type bound.
          if (!ref && !tp.IsValueParameter && constraint && scalarDomain(constraint) && contributed.Kind === 'literal') {
            contributed = scalarContribution(contributed, constraint);
          } else if (!ref && !tp.IsValueParameter && constraint?.Kind === 'union' && contributed.Kind === 'literal'
              && contributed.Value instanceof NumberValue && !isTypedNumber(contributed.Value)) {
            // A Number is of the alternative that takes it, as it is at a place of the constraint's type.
            const taken = EnsureCompletion(yield* RequireType(contributed.Value, constraint));
            const type = taken.Type === 'normal' ? literalTypeOf(taken.Value) : null;
            if (type?.Kind === 'literal' && isNumericValueType(type.Base)) contributed = type;
          }
          bound = bound === null ? contributed : joinTypes(bound, contributed);
        }
        // What has the parameter within its type binds it where the values don't fit that and it fits all of them.
        const borrowed = ordIndices.some(byReference);
        if (bound && !borrowed && ((tp as { Arity?: number }).Arity ?? 0) === 0 && !tp.IsValueParameter
          && formals.some((formal, i) => i < args.length && !ordIndices.includes(i) && annotationMentions([formal], paramName))) {
          if (inputs === undefined) inputs = Q(yield* inferenceInputsOf(typeParameters, formals, args, frame, effectiveInputs, true));
          const into = new Map([[paramName, bound]]);
          if (inputs && bindFromWithin(receivedAt(inputs.shapes, args.length).map(({ Type, Rest }) => (Rest ? null : Type)), inputs.argumentTypes, inputs.names, [paramName], into, inputs.values).size > 0) {
            bound = into.get(paramName)!;
          }
        }
      } else if (restName !== null && restAnnotationName === paramName) {
        // `...parts: S` binds S to the tuple of the trailing arguments' types.
        const elements: { Type: TypeRecord, Rest: boolean, Initial: 'none' }[] = [];
        for (let i = ordinary.length; i < args.length; i += 1) {
          // A `ref` argument in the run contributes its REFERENT's type -
          // `apply2(cb, ref a, ref f)` binds Cs to [uint32, float32].
          let elementType: TypeRecord;
          if (literalRule) {
            elementType = Q(yield* args.literalTypeOf(i));
          } else {
            elementType = Q(yield* args.typeOf(i));
          }
          elements.push({ Type: elementType, Rest: false, Initial: 'none' });
        }
        bound = { Kind: 'tuple', Elements: elements };
      }

      // The STRUCTURAL rung (unify.mts, shared with the checker): a formal that
      // reaches the parameter through a shape - `items: [].<T>`, `m: Map.<K,
      // V>`, `cb: (x: T) => void`, `p: [T, ...Rest]`, `i: Iterable.<T>` - binds
      // it by matching the formal's type, the parameters still unbound left as
      // ~parameter~ records, against the argument's type. Computed once per
      // call at the first parameter that needs it, over the bindings so far,
      // and consulted by every later parameter it bound.
      if (bound === null && ((tp as { Arity?: number }).Arity ?? 0) === 0) {
        if (structural === null) {
          structural = Q(yield* structuralBindingsOf(typeParameters, formals, args, frame, effectiveInputs));
        }
        const found = structural.get(paramName);
        if (found !== undefined) {
          bound = found;
        }
      }
      // A value that is missing says nothing of the ones that aren't.
      const open = !tp.IsValueParameter && !tp.IsVariadic && !tp.Arity ? constraint ?? anyType : null;
      if (selfBound && bound && (bound.Kind === 'any' || (bound.Kind === 'literal' && IsMissing(bound.Base)))) bound = null;
      if (bound !== null && open && IsMissing(bound)) bound = selfBound ? null : open;

      if (bound === null && tp.TypeParameterDefault) {
        bound = Q(yield* TypeParameterSourceRecord(tp, tp.TypeParameterDefault, frame, parameterRecords));
        defaulted?.add(tp);
      }
      // #sec-type-parameters: a VALUE parameter's argument "is a value of the
      // named type", and a default or an inferred literal is an argument like
      // any other - so `H: uint32 = 2` and `n: N` receiving 4 both bind a
      // `uint32` and not the plain number they were spelled as. Both halves of
      // the literal move: its VALUE becomes one of the constraint's, and its
      // BASE becomes the constraint, without which the check below refused a
      // default against its own declared constraint.
      if (bound !== null && bound.Kind === 'literal' && constraint !== null && constraint.Kind === 'primitive'
          && (tp.IsValueParameter || !ordIndices.length || !scalarDomain(constraint))) {
        const converted = EnsureCompletion(yield* ConvertValue(bound.Value, constraint));
        if (converted.Type === 'normal') {
          bound = { ...bound, Value: ValueAtUnderlyingType(converted.Value as Value, constraint), Base: constraint } as never;
        }
      }
      if (bound === null) {
        // Rung three: a parameter reached only THROUGH A BUILDER binds
        // through that builder's declared inverse, never by search - and no
        // inverse mechanism exists here yet - so the call is refused naming the
        // builder, as the design's diagnostic contract requires. Binding `any`
        // here ran the builder over nothing and accepted every argument.
        const builder = builderMentioning(formals, paramName);
        if (builder) {
          // Rung two: a CLOSED constraint proposes its inhabitants, each
          // verified FORWARD - the builder evaluated over the candidate, the
          // arguments checked against the result - and exactly one must pass.
          const candidates = constraint === null ? null : closedInhabitants(constraint);
          if (candidates && candidates.length > 0) {
            const passing: TypeRecord[] = [];
            for (const candidate of candidates) {
              frame.set(paramName, candidate);
              const accepts = Q(yield* formalsAcceptArguments(formals, args));
              frame.delete(paramName);
              if (accepts) {
                passing.push(candidate);
              }
            }
            if (passing.length === 1) {
              bound = passing[0]!;
            } else if (passing.length === 0) {
              return Throw.TypeError('$1', Value(`no inhabitant of ${displayType(constraint!)} makes ${builder} accept the arguments; supply explicit type arguments for ${paramName}`));
            } else {
              return Throw.TypeError('$1', Value(`${passing.length} inhabitants of ${displayType(constraint!)} make ${builder} accept the arguments; supply explicit type arguments for ${paramName}`));
            }
          } else {
            // Rung three's POSITIVE half: the builder's
            // declared inverse - read from the function the builder's name
            // resolves to in this call's scope - proposes a binding from the
            // ARGUMENT'S type: for a rest, the tuple of the collected
            // arguments' types (a ref argument by its referent); for a scalar,
            // that argument's type. The proposal is a Type Object, or an object
            // of Type Objects keyed by parameter name (several slots proposed
            // together), and binds only after the forward verification rung
            // two performs. The call is memoized per site and argument type,
            // and metered.
            const proposed = Q(yield* proposeThroughDeclaredInverse(builder, paramName, formals, args, typeParameters, frame));
            if (proposed === null) {
              return Throw.TypeError('$1', Value(`${builder} declares no inverse, so ${paramName} cannot be inferred through it; supply explicit type arguments`));
            }
            bound = proposed;
          }
        }
        // Nothing binds it - no explicit or contextual binding, no formal
        // annotated with it, no builder, no default. #sec-bindtypearguments: "a
        // parameter left by all three is an error"; #sec-overload-resolution: a
        // signature "whose parameters cannot be bound is not viable";
        // generics.md: "a TypeError when the context fixes no type". Binding
        // `any` here instead gave `new Registry()` a `Registry.<any>` the
        // program never named and could not see it had - an unchecked
        // specialization by accident - and `f<A, B>(x: A)` a `B` that admitted
        // everything. (#sec-bindtypearguments). The message names the parameter and the
        // remedy.
        if (bound === null) {
          const kinded = ((tp as { Arity?: number }).Arity ?? 0) > 0;
          // A value parameter has a value or none, and the body would read
          // `any` as one.
          const single = tp.IsValueParameter && !tp.IsVariadic;
          const typed = single ? formals.findIndex((formal, i) => i < args.length && isTypedArray(args.valueAt?.(i)) && extentName(formal) === paramName) : -1;
          if (typed >= 0) {
            return Throw.TypeError('$1 is not assignable to $2; use a spread to copy it', args.valueAt!(typed)!, Value(sourceTextOf((formals[typed] as { TypeAnnotation: ParseNode.TypeAnnotation }).TypeAnnotation.Type)));
          }
          if (!selfBound && !kinded && !single && (annotationMentions(formals, paramName)
              || effectiveInputs?.some((input, index) => !(formals[index] as { TypeAnnotation?: unknown }).TypeAnnotation
                && mentionsParameterNamed(input.Type, new Set([paramName]))))) {
            // REACHED but UNTYPED: a formal mentions the parameter and an
            // argument arrived, but the argument's type says nothing about it -
            // an unannotated callback `(x) => x` at `cb: (x: T) => T`, an
            // untyped array at `[].<T>`. The structural rung above bound what
            // the shape offered; what it could not, the checker also reads as
            // ~any~ for an argument with no Static Type. "Unknown here" and
            // "reached by nothing" are different claims, and only the second
            // is the error below.
            bound = anyType;
          } else if (!kinded && (tp as { IsVariadic?: boolean }).IsVariadic === true) {
            // #sec-variadic-parameters: a pack no formal mentions and nothing
            // reaches is the EMPTY pack, a binding like any other -
            // `f<...I: [].<uint32>>()` called as `f()` binds I to `[]`. A pack a
            // tuple pattern mentions, `p: [T, ...Rest]`, is the case above.
            bound = { Kind: 'tuple', Elements: [] } as TypeRecord;
          } else if (plain && open && !selfBound) {
            bound = open;
          } else {
            const owner = ownerNameOfTypeParameters(typeParameters);
            return Throw.TypeError('the type parameter $1 of $2 is not determined by the arguments and has no default; supply it explicitly with $2.<...>', Value(paramName), Value(owner ?? 'the declaration'));
          }
        }
      }
      if (selfBound && tp.TypeParameterConstraint) {
        // Match explicit application. Only the bound sees the candidate until
        // admission succeeds, including when the declaration context is captured.
        const provisional = copyTypeParameterFrame(frame);
        bindTypeParameter(provisional, paramName, CanonicalizeType(bound), tp);
        pushTypeParameterFrame(provisional);
        try {
          constraint = Q(yield* TypeParameterSourceRecord(tp, tp.TypeParameterConstraint, provisional, parameterRecords));
        } finally {
          popTypeParameterFrame();
        }
      }
      // #sec-parameter-kinds: arguments that supply different values supply
      // none, and the call has to state it.
      if (tp.IsValueParameter && !tp.IsVariadic && bound.Kind === 'union') {
        return Throw.TypeError('$1 requires a value argument', Value(paramName));
      }
      // spec sec-computed-constraints: the binding is checked against its
      // evaluated constraint, as any binding is. A mismatched argument fails here
      // with the evaluated constraint available to the diagnostic. When the
      // literal rule inferred a tuple for an array constraint `[].<E>`, the check
      // is element-wise (each inferred element against E), since a fixed tuple of
      // the element type satisfies the array constraint.
      if (tp.IsVariadic && tp.IsValueParameter) {
        bound = Q(yield* AdmitValuePack(bound, constraint, paramName));
      } else if (constraint !== null) {
        if (constraint.Kind === 'array' && bound.Kind === 'tuple') {
          for (const el of bound.Elements) {
            // On LITERAL-FIT terms, as `literalArmsFit` judges the same pair -
            // a literal's widened base is assignable to no sized type, and
            // #sec-literal-propagation is what admits `1` in a `uint8`
            // position. Plain assignability here refused `[1]` against
            // `[].<uint8>` while the helper below would have admitted it, which
            // is the two-copies-drifted shape: this branch short-circuits
            // before the helper is ever consulted.
            if (!IsAssignable(el.Type, constraint.Element)
              && !(el.Type.Kind === 'literal' && literalFitsNumericType(el.Type, constraint.Element))) {
              return Throw.TypeError('$1 is not assignable to $2', Value(displayType(el.Type)), Value(displayType(constraint.Element)));
            }
          }
        } else if (tp.IsValueParameter && bound.Kind === 'literal' && RefinedType(constraint) !== constraint) {
          // #sec-where-clauses: a constant enters a refinement at the type it refines, a default as a written argument does.
          bound = { ...bound, Value: Q(yield* CheckedConvertValue(bound.Value as Value, constraint)), Base: constraint } as TypeRecord;
        } else if (!Q(yield* ConstraintAdmits(bound, constraint)) && !literalArmsFit(bound, constraint)) {
          return Throw.TypeError('$1 is not assignable to $2', Value(displayType(bound)), Value(displayType(constraint)));
        }
      }
      // Canonical BEFORE it binds, as the explicit application path does: the
      // frame's record and the specialization's stored argument must be one
      // object, since a frame later derived from an instance's [[Arguments]]
      // reads the value-parameter mark off that very record.
      bindTypeParameter(frame, paramName, CanonicalizeType(bound), tp);
    }
    for (const entry of unjudged) foundFrames.delete(entry);
  } finally {
    popTypeParameterFrame();
    context.LexicalEnvironment = outer;
  }
  return frame;
}

/**
 * Whether the parts of a value say more of a formal than the value's type does:
 * each position of a tuple, a value for a value parameter, and an extent.
 */
function readsParts(formal: TypeRecord | null | undefined, seen: Set<object> = new Set()): boolean {
  if (!formal || seen.has(formal)) return false;
  seen.add(formal);
  switch (formal.Kind) {
    case 'parameter': return KeepsLiteral(formal);
    case 'tuple': return true;
    case 'array': return typeof formal.Extent === 'object' || readsParts(formal.Element, seen);
    case 'union': return formal.Members.some((member) => readsParts(member, seen));
    case 'object': return formal.Properties.some((property) => readsParts(property.type, seen));
    case 'nominal': {
      const element = ElementFormalOf(formal);
      if (element) return readsParts(element, seen);
      if (formal.Declaration?.type !== 'InterfaceDeclaration' || seen.has(formal.Declaration)) return false;
      seen.add(formal.Declaration);
      return readsParts(ShapeOf(formal), seen);
    }
    default: return false;
  }
}

/**
 * #sec-computed-constraints: what a value supplies to the type parameters of a
 * formal, where its own type doesn't say it. An array without a type of its own
 * is converted where a formal gives it one, as the literal that made it is, so
 * it has a type for each position of a tuple, and an extent that the formal
 * leaves open is its number of elements.
 */
function suppliedType(type: TypeRecord, value: Value | undefined, formal: TypeRecord | null | undefined, within: readonly Value[] = []): TypeRecord {
  if (!value || !readsParts(formal) || within.includes(value)) return type;
  if (!(value instanceof ObjectValue)) return formal!.Kind === 'parameter' ? literalTypeOf(value) : type;
  const properties = (value as { properties?: ReadonlyMap<PropertyKeyValue, Descriptor> }).properties;
  const formals = formal!.Kind === 'union' ? formal!.Members : [formal!];
  const typeOfPart = (key: PropertyKeyValue, wanted: TypeRecord | null | undefined): TypeRecord | undefined => {
    const part = properties?.get(key)?.Value;
    return part && suppliedType(RuntimeTypeOf(part), part, wanted, [...within, value]);
  };
  if (isArrayExoticObject(value)) {
    const tuple = formals.find((member) => member.Kind === 'tuple');
    const wanted = formals.map(ElementFormalOf).find((element) => element !== null);
    if (type.Kind !== 'array' || isTypedArray(value) || !(tuple || wanted)) return type;
    const length = Number((properties!.get(Value('length'))!.Value as NumberValue).numberValue()); // eslint-disable-line @engine262/mathematical-value -- an Array length
    if (tuple?.Kind === 'tuple') {
      const rest = tuple.Elements.findIndex((element) => element.Rest);
      return { Kind: 'tuple', Elements: Array.from({ length }, (_, i) => ({
        Type: typeOfPart(Value(String(i)), rest < 0 || i < rest ? tuple.Elements[i]?.Type : null) ?? unsupplied, Rest: false, Initial: 'none' as const })) };
    }
    const Extent = formals.some((member) => member.Kind === 'array' && typeof member.Extent === 'object') ? length : type.Extent;
    if (length === 0 || !readsParts(wanted)) return { ...type, Extent };
    const parts: TypeRecord[] = [];
    for (let i = 0; i < length; i += 1) {
      const part = typeOfPart(Value(String(i)), wanted);
      if (!part || part.Kind === 'any') return { ...type, Extent };
      if (!parts.some((other) => SameType(other, part))) parts.push(part);
    }
    return { ...type, Element: parts.length === 1 ? parts[0]! : CanonicalizeType({ Kind: 'union', Members: parts }), Extent };
  }
  if (type.Kind !== 'object') return type;
  const shapes = formals.map(ShapeOf);
  return { ...type, Properties: type.Properties.map((property) => {
    for (const shape of shapes) {
      const wanted = shape?.Kind === 'object' ? shape.Properties.find((other) => other.key === property.key)?.type : undefined;
      const part = wanted && typeOfPart(typeof property.key === 'string' ? Value(property.key) : property.key, wanted);
      if (part) return { ...property, type: part };
    }
    return property;
  }) };
}

/** Whether a Number without a type of its own can be a value of a type, or of one of its alternatives. */
const numberFits = (value: Value, type: TypeRecord): boolean => value instanceof NumberValue && !isTypedNumber(value)
  && (type.Kind === 'union' ? type.Members : [type]).some((member) => member.Kind === 'primitive' && isNumericValueType(member) && evaluatedNumberFits(value, member as TypeRecord & { Kind: 'primitive' }));
/** Whether a type can hold a number that is written. Past the integers that a Number tells apart, its digits are not known. */
const holdsWrittenNumber = (type: TypeRecord, value: Value): boolean => numberFits(value, type)
  && (!Number.isInteger(R(value as NumberValue)) || Number.isSafeInteger(R(value as NumberValue)));

/** What the shared walk matches: the formals with the parameters in _names_ still open, and the types of the arguments. */
interface InferenceInputs {
  readonly shapes: readonly { Type?: TypeRecord | null, Rest?: boolean }[];
  readonly argumentTypes: readonly (TypeRecord | null)[];
  readonly names: ReadonlySet<string>;
  readonly values: ArgumentValues;
}

/**
 * Each ordinary formal's annotation resolved with the still-unbound parameters
 * as ~parameter~ records, beside the arguments' types. A formal whose
 * annotation does not resolve under placeholders (a value parameter read as an
 * extent, say) contributes nothing. A borrowed location is read only where
 * _ownValues_ is *false*.
 */
function* inferenceInputsOf(
  typeParameters: readonly ParseNode.TypeParameter[],
  formals: readonly ParseNode[],
  args: InferenceArguments,
  frame: ReadonlyMap<string, TypeRecord>,
  effectiveInputs?: readonly ParameterRecord[],
  ownValues = false,
): PlainEvaluator<InferenceInputs | null> {
  const placeholders = new Map<string, TypeRecord>();
  for (const tp of typeParameters) {
    const name = tp.BindingIdentifier?.name;
    if (name && !frame.has(name) && ((tp as { Arity?: number }).Arity ?? 0) === 0) {
      placeholders.set(name, { Kind: 'parameter', Name: name, Declaration: tp } as unknown as TypeRecord);
    }
  }
  if (placeholders.size === 0) {
    return null;
  }
  const names = new Set(placeholders.keys());
  const shapes: { Type?: TypeRecord | null, Rest?: boolean }[] = [];
  pushTypeParameterFrame(placeholders);
  try {
    // What names values keeps the literal types of what is passed (KeepsLiteral).
    for (const tp of typeParameters) {
      const name = tp.BindingIdentifier.name;
      const constraint = tp.TypeParameterConstraint;
      if (!placeholders.has(name) || !constraint || tp.IsValueParameter || hasSelfBound(tp)
        || !/^(Literal|Union|KeyOf|Parenthesized)Type$|^TypeReference$/.test(constraint.type)
        || containsComputedType(constraint)) continue;
      const domain = EnsureCompletion(yield* TypeNodeToTypeRecord(constraint));
      const constrained = domain.Type === 'normal' && { ...placeholders.get(name), Constraint: domain.Value } as TypeRecord;
      if (constrained && constrained.Kind === 'parameter' && KeepsLiteral(constrained)) placeholders.set(name, constrained);
    }
    for (const [index, f] of formals.entries()) {
      const node = f as { type?: string, TypeAnnotation?: { Type?: ParseNode.Type } | null };
      const annotation = node.TypeAnnotation?.Type;
      // A formal typed by a BUILDER over a parameter, `x: wrapOf(T)`, is rung
      // three's: it binds through the builder's declared inverse, with forward
      // verification, or is refused naming the builder - never by evaluating
      // the builder over a placeholder here, which would run it on a record
      // that is not a type and bind whatever fell out.
      const adopted = !annotation && effectiveInputs?.[index];
      if (adopted) {
        shapes.push({ Type: substituteFreeTypeParameters(adopted.Type,
          new Map([...placeholders, ...frame]), typeParameters), Rest: node.type === 'BindingRestElement' });
        continue;
      }
      if (!annotation || containsComputedTypeOver(annotation, names)) {
        shapes.push({ Type: null, Rest: node.type === 'BindingRestElement' });
        continue;
      }
      const resolved = EnsureCompletion(yield* TypeNodeToTypeRecord(annotation));
      shapes.push({ Type: resolved.Type === 'normal' ? resolved.Value as TypeRecord : null, Rest: node.type === 'BindingRestElement' });
    }
  } finally {
    popTypeParameterFrame();
  }
  if (!shapes.some((sh) => sh.Type && mentionsParameterNamed(sh.Type, names))) {
    return null;
  }
  const argumentTypes: (TypeRecord | null)[] = [];
  const received = receivedAt(shapes, args.length);
  for (let i = 0; i < args.length; i += 1) {
    if (ownValues && args.valueAt && !args.valueAt(i)) {
      argumentTypes.push(null);
      continue;
    }
    const t = EnsureCompletion(yield* args.typeOf(i));
    const formal = received[i]?.Rest ? null : received[i]?.Type;
    argumentTypes.push(t.Type === 'normal' ? suppliedType(t.Value as TypeRecord, args.valueAt?.(i), formal) : null);
  }
  return { shapes, argumentTypes, names, values: { evaluated: true, fits: (i, type) => {
    // A value without a type of its own is converted where it is passed.
    const value = args.valueAt?.(i);
    const kinds = (type.Kind === 'union' ? type.Members : [type]).map((member) => (ShapeOf(member) ?? member).Kind);
    return !!value && (value instanceof ObjectValue
      ? isArrayExoticObject(value) ? !isTypedArray(value) && kinds.some((kind) => kind === 'array' || kind === 'tuple')
        : argumentTypes[i]?.Kind === 'object' && kinds.includes('object')
      : numberFits(value, type) || literalFitsNumericType(literalTypeOf(value), type));
  } } };
}

/**
 * The structural rung's bindings, matched by the shared walk. It binds only
 * names in the placeholder set, so a parameter the frame already binds is never
 * overruled.
 */
function* structuralBindingsOf(
  typeParameters: readonly ParseNode.TypeParameter[],
  formals: readonly ParseNode[],
  args: InferenceArguments,
  frame: ReadonlyMap<string, TypeRecord>,
  effectiveInputs?: readonly ParameterRecord[],
): PlainEvaluator<Map<string, TypeRecord>> {
  const into = new Map<string, TypeRecord>();
  const inputs = Q(yield* inferenceInputsOf(typeParameters, formals, args, frame, effectiveInputs));
  if (!inputs) return into;
  unifyTypeParameters(inputs.shapes, inputs.argumentTypes, inputs.names, into, [], inputs.values);
  // A binding that is itself still a placeholder is no binding.
  for (const [name, record] of [...into]) {
    if (record.Kind === 'parameter' && inputs.names.has((record as { Name: string }).Name)) {
      into.delete(name);
    }
  }
  return into;
}

/** Whether _node_ contains a computed type (a builder application) at all. */
export function containsComputedType(node: unknown): boolean {
  if (!node || typeof node !== 'object') {
    return false;
  }
  if ((node as { type?: string }).type === 'ComputedType') {
    return true;
  }
  return Object.keys(node as object).some((key) => key !== 'parent' && key !== 'location' && (Array.isArray((node as Record<string, unknown>)[key])
    ? ((node as Record<string, unknown[]>)[key]).some(containsComputedType)
    : containsComputedType((node as Record<string, unknown>)[key])));
}

/** Whether _node_ contains a computed type (a builder application) whose arguments mention a parameter in _names_. */
function containsComputedTypeOver(node: unknown, names: ReadonlySet<string>): boolean {
  const mentionsAny = (n: unknown): boolean => [...names].some((name) => {
    const r = n as { type?: string, name?: string, TypeName?: { IdentifierReference?: { name?: string } } };
    if (r?.type === 'TypeReference' && r.TypeName?.IdentifierReference?.name === name) {
      return true;
    }
    if (r?.type === 'IdentifierReference' && r.name === name) {
      return true;
    }
    if (!n || typeof n !== 'object') {
      return false;
    }
    return Object.keys(n as object).some((key) => key !== 'parent' && key !== 'location' && (Array.isArray((n as Record<string, unknown>)[key])
      ? ((n as Record<string, unknown[]>)[key]).some(mentionsAny)
      : mentionsAny((n as Record<string, unknown>)[key])));
  });
  const walk = (n: unknown): boolean => {
    if (!n || typeof n !== 'object') {
      return false;
    }
    const r = n as { type?: string, Arguments?: readonly unknown[] };
    if (r.type === 'ComputedType' && (r.Arguments ?? []).some(mentionsAny)) {
      return true;
    }
    return Object.keys(n as object).some((key) => key !== 'parent' && key !== 'location' && (Array.isArray((n as Record<string, unknown>)[key])
      ? ((n as Record<string, unknown[]>)[key]).some(walk)
      : walk((n as Record<string, unknown>)[key])));
  };
  return walk(node);
}

/** Whether any formal's annotation mentions the type parameter _paramName_, however deeply. */
function annotationMentions(formals: readonly ParseNode[], paramName: string): boolean {
  const mentions = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') {
      return false;
    }
    const n = node as { type?: string, name?: string, TypeName?: { IdentifierReference?: { name?: string }, MemberNames?: readonly unknown[] } };
    if (n.type === 'TypeReference' && n.TypeName?.IdentifierReference?.name === paramName) {
      return true;
    }
    if (n.type === 'IdentifierReference' && n.name === paramName) {
      return true;
    }
    for (const key of Object.keys(n)) {
      if (key === 'parent' || key === 'location') {
        continue;
      }
      const child = (n as Record<string, unknown>)[key];
      if (Array.isArray(child) ? child.some(mentions) : (!!child && typeof child === 'object' && mentions(child))) {
        return true;
      }
    }
    return false;
  };
  return formals.some((f) => mentions((f as { TypeAnnotation?: unknown }).TypeAnnotation));
}

/** The declaration a type parameter list belongs to, by name, for a diagnostic; null where none is in reach. */
function ownerNameOfTypeParameters(typeParameters: readonly ParseNode.TypeParameter[]): string | null {
  const first = typeParameters[0] as { parent?: { parent?: { BindingIdentifier?: { name?: string }, ClassDeclaration?: unknown } } } | undefined;
  const list = first?.parent;
  const owner = list?.parent as { BindingIdentifier?: { name?: string } } | undefined;
  return owner?.BindingIdentifier?.name ?? null;
}

// Declaration instantiation binds a ref before the ordinary body inference
// pass. Prepare only the declared storage evidence for direct ref formals.
// Neither a getter nor a value argument may run early to supply a binding.
export function directReferenceBindings(parameters: readonly ParseNode.TypeParameter[], formals: readonly ParseNode[],
  args: readonly (Value | undefined)[]): Map<string, TypeRecord> | undefined {
  const frame = new Map<string, TypeRecord>();
  const bound = TypeParameterBindingsFor(parameters, currentTypeParameterFrame());
  for (const [i, p] of formals.entries()) {
    const value = args[i];
    if (p.type === 'BindingRestElement') break;
    if (!(value instanceof ReferenceValue) || p.type !== 'SingleNameBinding' || !p.Ref) continue;
    const name = annotationTypeName(p.TypeAnnotation);
    const tp = name && parameters.find((t) => t.BindingIdentifier.name === name);
    if (!tp || tp.IsValueParameter || tp.IsVariadic || tp.Arity || bound.has(name) || frame.has(name)) continue;
    const location = DeclaredReferenceLocationType(value.Location);
    if (location && location.Kind !== 'any') bindTypeParameter(frame, name, location, tp);
  }
  if (!frame.size) return undefined;
  MarkFoundFrame(frame, 'reference');
  return frame;
}

/** The type-parameter name a `: T` annotation names, or null if it is not a bare reference. */
/** The name that a formal's array type is written with for its extent: `N` in `[N].<T>`. */
function extentName(formal: ParseNode): string | null {
  const type = (formal as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation?.Type;
  return type?.type === 'ArrayType' && type.ArrayExtent?.type === 'IdentifierReference' ? type.ArrayExtent.name : null;
}

const isTypedArray = (value: Value | undefined): boolean => !!value && isArrayExoticObject(value)
  && (value as { TypedElement?: TypeRecord }).TypedElement !== undefined;

function annotationTypeName(annotation: ParseNode.TypeAnnotation | null | undefined): string | null {
  if (!annotation) {
    return null;
  }
  const type = annotation.Type as { type?: string, TypeName?: { MemberNames?: readonly unknown[], IdentifierReference?: { name?: string } }, TypeArguments?: unknown };
  if (type.type === 'TypeReference' && type.TypeName && (type.TypeName.MemberNames?.length ?? 0) === 0 && !type.TypeArguments) {
    return type.TypeName.IdentifierReference?.name ?? null;
  }
  return null;
}

/**
 * The tuple of element literal types of an Array value, or *null* where the
 * value is not an Array or an element has no literal type.
 *
 * The shape the PACK path binds, built from one array argument instead of from
 * trailing ones. An element that is itself an Object has no literal type
 * (#sec-computed-constraints binds "the LITERAL type of the argument's value"),
 * so such an array declines and contributes its own type as before.
 */
function* arrayElementLiteralTuple(value: Value): PlainEvaluator<TypeRecord | null> {
  if (!(value instanceof ObjectValue) || Q(IsArray(value)) !== Value.true) {
    return null;
  }
  const length = Q(yield* LengthOfArrayLike(value));
  const elements: TypeRecord[] = [];
  for (let i = 0; i < length; i += 1) {
    const element = Q(yield* Get(value, Value(String(i))));
    if (element instanceof ObjectValue) {
      return null;
    }
    elements.push(literalTypeOf(element));
  }
  return CanonicalizeType({
    Kind: 'tuple',
    Elements: elements.map((t) => ({ Type: t, Rest: false, Initial: 'none' as const })),
  } as TypeRecord);
}

/**
 * An enumerator read as a value of its enum's underlying type _t_. Converting
 * an enumerator to that type leaves it the enumerator, the enum being a subtype
 * (#sec-enums), so a value parameter of the underlying type bound from one held
 * a value of the enum, and a formal typed by the parameter refused the very
 * argument that bound it: `f(E.A)` for `f<N: uint8>(n: N)` and `enum E :
 * uint8`. The binding is a value of the parameter's own type, as `f(3)` binds.
 */
function IsEnumeratorValue(value: Value): boolean {
  const carried = CarriedTypeRecordOf(value);
  return carried?.Kind === 'nominal' && carried.EnumMembers !== undefined && carried.Underlying !== undefined;
}

function ValueAtUnderlyingType(value: Value, t: TypeRecord): Value {
  if (!IsEnumeratorValue(value)) return value;
  if (value instanceof TypedNumberValue) return new TypedNumberValue(value.value, t);
  if (value instanceof TypedStringValue) return TypedString(value.stringValue(), t);
  if (value instanceof TypedBigIntValue) return TypedBigInt(R(value) as bigint, t);
  return value;
}

/** The literal type of a value (its value with its widened base), used for literal inference. */
function literalTypeOf(value: Value): TypeRecord {
  const type = RuntimeTypeOf(value);
  // A string can already carry its singleton. Use the same contribution
  // as checked inference and dispatch, including for an erased single call.
  return type.Kind === 'literal' ? type : { Kind: 'literal', Value: value, Base: type };
}

/**
 * proposal-runtime-types: the run-time type of a value. Until the numeric
 * value types exist as distinct values, a Number's type is `number`.
 */
/**
 * proposal-runtime-types: the Type Record a VALUE carries, or undefined where it
 * carries none.
 *
 * Several value forms record the type they were produced at - a typed number, a
 * typed string, a typed bigint, a vector, and a decimal that is an enumerator -
 * and both RuntimeTypeOf and the enum membership test have to read the same set.
 * Reading them in two places is what let the two answers drift apart: an
 * enumerator of a numeric enum reported its enum while every other kind reported
 * its underlying type, and membership fell back to comparing CONTENT, so one
 * declaration's value satisfied another's enum.
 *
 * The carriers are named rather than duck-typed on the [[TypeRecord]] slot. A
 * TYPE OBJECT carries that slot too - it is how a Type Object holds the type it
 * denotes - so a slot test makes `Reflect.typeOf` of a Type Object answer with
 * the type it denotes instead of with Type. That is the same trap that made a
 * qualified `Color.Red` resolve to the whole enum, and it is worth stating twice.
 */
export function CarriedTypeRecordOf(value: unknown): TypeRecord | undefined {
  if (value instanceof TypedNumberValue || value instanceof TypedStringValue
      || value instanceof TypedBigIntValue || value instanceof TypedSymbolValue || value instanceof TypedBooleanValue
      || (value as Value)?.type === 'Vector') {
    return (value as { TypeRecord?: unknown }).TypeRecord as TypeRecord | undefined;
  }
  // An object or array carries its brand as a mark
  // on the value, the way an array's [[TypedElement]] and a tuple's record do -
  // "only a mark on the object itself can refuse a store that the narrow view
  // forbids", and a brand is the same kind of mark.
  //
  // The comment at the ~parameterized~ arm of IsOfType assumed "every value that
  // can be of a parameterized type is a primitive stamped at construction". That
  // was true while an object base silently discarded its parameterization
  // once; it is not now, and reading the mark here is what makes the arm's
  // first limb - "IsSubtype(RuntimeTypeOf(value), t)" - answer for an object
  // without going through the shape inference that a brand is invisible to.
  if ((value as { BrandTypeRecord?: unknown })?.BrandTypeRecord !== undefined) {
    return (value as { BrandTypeRecord?: unknown }).BrandTypeRecord as TypeRecord;
  }
  if (isDecimalObject(value as Value) || isFloat128Object(value as Value)
      || (value as { RationalNumerator?: bigint })?.RationalNumerator !== undefined) {
    return (value as unknown as { TypeRecord?: unknown }).TypeRecord as TypeRecord | undefined;
  }
  // A complex carries a type only once it has crossed into a
  // parameterization; otherwise its component alone says what it is.
  if ((value as { ComplexReal?: number })?.ComplexReal !== undefined) {
    return (value as unknown as { ComplexTypeRecord?: TypeRecord }).ComplexTypeRecord;
  }
  return undefined;
}

/**
 * A type name resolved as strict code resolves an identifier.
 *
 * ResolveBinding defaults `strict` to *false*, and a Module Environment Record
 * asserts that a read of it is strict - module code always is. Every resolution
 * below is the engine looking up a name a TYPE mentions (an alias, a library
 * name, a base, a meta declaration's shape), which is not a program's read at
 * all and carries no sloppy-mode meaning; resolving it non-strict brought the
 * HOST down on `type X = number; let d: X;` inside a module, an Assert failure
 * rather than a thrown error. The only observable difference strictness makes
 * to a resolution is for an unresolvable name, which throws a ReferenceError
 * either way once the reference is read.
 */
export function ResolveTypeName(name: JSStringValue) {
  // `ResolveBinding` with no environment reads the RUNNING execution context's
  // LexicalEnvironment, and a BUILTIN's context has none - so every path that
  // resolves a type name from inside a built-in function reached an Assert and
  // brought the host down. `Reflect.typeOf(m)` for any `m` annotated with a name
  // this resolver has to look up is the ordinary way to meet it:
  //
  //   function m(c: MyType): uint8 { … }   Reflect.typeOf(m)   AssertError
  //   function m(c: string): uint8 { … }   Reflect.typeOf(m)   fine
  //
  // The second answers only because `builtinTypeRecord` names the primitives
  // before the scope walk is reached, which is what made this look like a
  // problem with particular type names rather than with the CALLER.
  //
  // Falling back to the realm's global environment resolves what a type name
  // can be resolved to from a context that has no scope of its own. A name that
  // is not there is unresolvable, which throws a ReferenceError once the
  // reference is read - the same answer the paragraph above records for every
  // other unresolvable name, rather than an Assert.
  const running = surroundingAgent.runningExecutionContext;
  const env = running?.LexicalEnvironment ?? surroundingAgent.currentRealmRecord?.GlobalEnv;
  return ResolveBinding(name, env, true);
}

/**
 * #sec-generic-function-values: the instantiated type of a specialization
 * value - `Reflect.typeOf(id.<uint8>)` is `(uint8) => uint8` while the bare name
 * keeps `<T>(x: T) => T`.
 */
const specializedFunctionTypes = new WeakMap<object, TypeRecord>();
export function RegisterSpecializedFunctionType(fn: object, record: TypeRecord): void {
  specializedFunctionTypes.set(fn, record);
}

/** The successful application owns its selected declaration's contract.
 * This is called only by specialization evaluation, not by admission of an
 * arbitrary callable. Cache hits still produce a fresh completion dependency.
 */
export function CompleteSpecializationResult(value: Value): NormalCompletion<Value> {
  const result = NormalCompletion(value);
  const contract = value instanceof ObjectValue
    ? specializedFunctionTypes.get(value) ?? (SelectionOfValue(value)?.frame ? SignatureTypeOf(value) : undefined)
    : undefined;
  if (contract) RetainCheckedResult(result, contract);
  return result;
}

/** Read completed call metadata without deriving a type or evaluating annotations. */
export function SpecializedFunctionSignatureOf(value: Value): SignatureRecord | undefined {
  const record = value instanceof ObjectValue ? specializedFunctionTypes.get(value) : undefined;
  return record?.Kind === 'function' && record.Signatures.length === 1 ? record.Signatures[0] : undefined;
}

export function RuntimeTypeOf(value: Value): TypeRecord {
  const direct = directTypeOf(value);
  if (direct) return direct;
  Assert(value instanceof ObjectValue);
  return structuralTypeOf(value, new Set());
}

// Copy and equality need the same nominal answer as RuntimeTypeOf, including
// carried types and classes over arrays. Inferring element unions or record
// shapes cannot produce a nominal type. It can, however, visit an entire
// shared graph just to pass its root to an ordinary function.
export function RuntimeNominalTypeOf(value: ObjectValue) {
  const direct = directTypeOf(value);
  return direct?.Kind === 'nominal' ? direct : undefined;
}

function directTypeOf(value: Value): TypeRecord | undefined {
  const genericMap = GenericMapTypeOf(value);
  if (genericMap) return genericMap;
  if (value instanceof ObjectValue) {
    const specialized = specializedFunctionTypes.get(value as unknown as object);
    if (specialized) {
      return specialized;
    }
  }
  // proposal-runtime-types #sec-span-type: a WINDOW carries the Type Record it
  // was built at, for the reason a vector does - the type is not recoverable
  // from the value.
  //
  // A window has no own properties beyond the indices it reports, and it is not
  // an Array exotic, so inference read a SHAPE off it and produced the literal
  // type of `{}`. `f<T extends []>(window)` then failed its own bound while
  // `window is []` answered *true*, which is the two answers disagreeing that
  // #sec-instanceof-for-type-objects exists to prevent.
  // The stored mark wins over the structurally derived answer: an object's
  // runtime type is otherwise read from its shape, and a brand is deliberately
  // not structural. A brand records PROVENANCE, so a mutation that changes the
  // shape does not change where the value came from - a class instance behaves
  // the same way.
  {
    const stamped = (value as { BrandTypeRecord?: TypeRecord }).BrandTypeRecord;
    if (stamped !== undefined) {
      return stamped;
    }
  }
  // Endpoint-domain reflection uses both endpoints. Contextual construction
  // retains its chosen domain, including for a full range with no endpoints.
  if (isRangeObject(value)) {
    const r = value;
    const element = r.RangeElementType ?? (r.RangeStart !== undefined
      ? (r.RangeEnd !== undefined ? joinTypes(RuntimeTypeOf(r.RangeStart), RuntimeTypeOf(r.RangeEnd)) : RuntimeTypeOf(r.RangeStart))
      : r.RangeEnd !== undefined ? RuntimeTypeOf(r.RangeEnd) : anyType);
    if (r.RangeStart !== undefined && r.RangeEnd !== undefined) {
      return libraryTypeRecord('Range', [element, r.RangeStartBound === 'open' ? 1 : 0, r.RangeEndBound === 'open' ? 1 : 0])!;
    }
    if (r.RangeStart !== undefined) {
      return libraryTypeRecord('RangeFrom', [element, r.RangeStartBound === 'open' ? 1 : 0])!;
    }
    if (r.RangeEnd !== undefined) {
      return libraryTypeRecord('RangeTo', [element, r.RangeEndBound === 'open' ? 1 : 0])!;
    }
    return libraryTypeRecord('RangeFull', [element])!;
  }
  if (value instanceof ObjectValue) {
    // proposal-runtime-types #sec-keyed-collections and typeobjects.md: a TYPED
    // COLLECTION carries the Type Record it was built at, for the reason a
    // window and a vector do - the type is not recoverable from the value. A
    // `Map.<string, uint8>` and a `Map.<string, string>` are the same object
    // shape and the same prototype chain; only the stamp tells them apart.
    //
    // Without this, `Reflect.typeOf(new Map.<string, uint8>())` was neither the
    // specialization NOR the bare `Map` - the value fell through to the shape
    // branches below and reported the literal type of an object with no own
    // properties, which is what a `Map` looks like from the outside. The design
    // states the wanted answer directly: "Reflect.typeOf(new Map.<string,
    // uint8>()); // Map.<string, uint8>". The array control already passed, so
    // the collections were the family out of line.
    //
    // The stamp holds only the ARGUMENTS, so the library name comes from the
    // internal slot - which is also what makes an untyped collection report the
    // bare nominal rather than a shape.
    const collection = (value as { TypedCollection?: readonly (TypeRecord | number)[] }).TypedCollection;
    const slots = value as unknown as Record<string, unknown>;
    // A PROMISE, a GENERATOR and their async forms report their library type
    // rather than `{}`, by the same slot test the collections above use.
    //
    // `Reflect.typeOf(Promise.resolve(1))` answered `{}` while the CHECKER
    // answered `Promise.<uint.<8>>` for the same shape - two mechanisms
    // disagreeing about one value, which is what the regexp arm below fixed for
    // a fourth kind and what `Reflect_typeOf`'s own comment calls out for
    // callables.
    //
    // Typed construction records collection and Promise arguments. Untyped
    // values and generators retain only the intrinsic library identity.
    const library = slots.MapData !== undefined ? 'Map'
      : slots.SetData !== undefined ? 'Set'
        : slots.WeakMapData !== undefined ? 'WeakMap'
          : slots.WeakSetData !== undefined ? 'WeakSet'
            : slots.PromiseState !== undefined ? 'Promise'
              : slots.AsyncGeneratorState !== undefined ? 'AsyncGenerator'
                : slots.GeneratorState !== undefined ? 'Generator'
                  : undefined;
    if (library !== undefined) {
      const promiseTypes = library === 'Promise' ? (value as { PromiseTypeArguments?: readonly TypeRecord[] }).PromiseTypeArguments : undefined;
      const record = libraryTypeRecord(library, collection ?? promiseTypes ?? []);
      if (record) {
        return record;
      }
    }
    // A REGEXP reports `RegExp.<Captures, Groups>`, inferred from its own
    // pattern. It reported `{}` - an object with no structure - though the
    // CHECKER has always known the type: `RegExp.<[string], {}>` at `/(a)/` is
    // accepted and a wrong ARITY refused. Only REPORTING was missing.
    //
    // No stamp is needed, which is what makes this the one such kind the engine
    // can answer today: a capture count is derivable from the source,
    // and `[[OriginalSource]]`/`[[OriginalFlags]]` are on the object.
    // `inferRegExpLiteralType` is the SAME operation the checker uses, so the two
    // cannot disagree about a pattern.
    //
    const regexpSource = (value as unknown as { OriginalSource?: { stringValue(): string }, OriginalFlags?: { stringValue(): string } });
    if (regexpSource.OriginalSource !== undefined && regexpSource.OriginalFlags !== undefined) {
      const inferred = inferRegExpLiteralType(
        regexpSource.OriginalSource.stringValue(),
        regexpSource.OriginalFlags.stringValue(),
      );
      if (inferred) {
        return inferred;
      }
    }
    const spanBacking = ArraySpanBackingOf(value as unknown as object);
    if (spanBacking !== undefined) {
      return libraryTypeRecord(spanBacking.ReadOnly ? 'ReadonlySpan' : 'Span', [spanBacking.Element])!;
    }
    // Only a window is a `Span`. An ARRAY whose elements are a buffer's bytes -
    // an owned fixed array whose storage was materialized for `.buffer`, or one
    // placed on a buffer - is still an array of its type, and is answered by the
    // array arm below. It answered `Span.<uint8>` for a `[4].<uint8>` once
    // anything had asked for its buffer.
    const viewBacking = ArrayViewBackingOf(value as unknown as object);
    if (viewBacking !== undefined && !isArrayExoticObject(value)) {
      return libraryTypeRecord('Span', [viewBacking.Element])!;
    }
  }
  // proposal-runtime-types #sec-vector-types: a vector carries the Type Record
  // it was built at, so its runtime type is read rather than inferred - the
  // same as a TypedNumberValue, and for the same reason: the lane type and
  // count are not recoverable from the lanes alone, since `float32x4(1,2,3,4)`
  // and `int32x4(1,2,3,4)` hold equal lane values. It is answered first because
  // a vector is a primitive here, and the branches below narrow past it.
  if (value.type === 'Vector') {
    return (value as VectorValue).TypeRecord as TypeRecord;
  }
  // proposal-runtime-types #sec-decorator-application: a reflection object
  // REPORTS the context it reflects, which is what lets `@f`, `@f(0)` and
  // `@f('a')` "select among them the way any call does" - the ordinary overload
  // machinery types each argument through here. Only objects this engine BUILT
  // as reflections are stamped; a hand-made object still satisfies the context
  // structurally but reports the shape it has.
  if (value instanceof ObjectValue) {
    // A TokenStream answers its LIBRARY NOMINAL, not the `array` its backing
    // shape would give. `TokenStream` is in the library-nominal list precisely so
    // `function jsx(tokens: TokenStream)` can be written, and a value whose type
    // does not answer that name cannot be MATCHED against it by overload
    // resolution - which is what stopped one name carrying both a replacement
    // and an ordinary decorator.
    if (isTokenStream(value)) {
      const stream = libraryTypeRecord('TokenStream', []);
      if (stream) {
        return stream;
      }
    }
    const reflected = ReflectionContextRecordOf(value);
    if (reflected) {
      return reflected;
    }
    // proposal-runtime-types `sec-composite-types`: "`Reflect.typeOf` on a
    // composite returns the Type Object of its [[RuntimeType]], the same object
    // either spelling denotes" - so a composite reports its interned structural
    // composite type rather than the ordinary object shape it would otherwise
    // derive.
    const composite = CompositeTypeRecordOf(value);
    if (composite) {
      return composite;
    }
  }
  if (value instanceof ReferenceValue) {
    // proposal-runtime-types (references extension): a reference value never
    // reaches a type query; every read that could carry one dereferences first.
    throw OutOfRange.nonExhaustive(value);
  }
  // proposal-runtime-types: every value form that RECORDS the type it was
  // produced at is read through one accessor, so this and the enum membership
  // test cannot answer differently. Reading them separately is what let an
  // enumerator of a numeric enum report its enum while every other kind
  // reported its underlying type.
  const carried = CarriedTypeRecordOf(value);
  if (carried !== undefined) {
    return carried;
  }
  // #sec-enums: a value of an identity-compared underlying type carries its enum
  // OUTSIDE itself, since the enumerator is the value the program wrote. Read
  // after the reflection-context and composite arms above - a reflection object
  // is not an enumerator - and before the ordinary object type below.
  const claimed = RegisteredEnumOf(value);
  if (claimed !== undefined) {
    return claimed;
  }
  // proposal-runtime-types #sec-decimal-floating-point-types and #sec-complex-numbers: these
  // are VALUE TYPES, and a value of one reports its own type. Both fell through
  // to the shape branches below and answered the literal type of an object with
  // no own properties, so `Reflect.typeOf(decimal32("1"))` and
  // `Reflect.typeOf(decimal64("1"))` were the SAME `{}` - while
  // `decimal32("1") is decimal64` answered *false* and a `decimal32` annotation
  // refused a `decimal64`. Two answers disagreeing is what
  // #sec-instanceof-for-type-objects exists to prevent, and it is the gap the
  // range arm above closes for ranges.
  //
  // AFTER `RegisteredEnumOf`, for the reason that operation states about itself:
  // an enumerator "carries its enum OUTSIDE itself, since the enumerator is the
  // value the program wrote". A decimal-backed enumerator IS a decimal object,
  // so an arm keyed on the representation and placed earlier reports
  // `decimal64` where the program declared an enum - which is what a first
  // attempt at this did.
  //
  // Neither needs a stamp: a decimal carries [[DecimalWidth]] and a complex
  // carries the Type Record of its component, which names the pair's own width.
  // #sec-binary-floating-point-types: binary128's object representation still
  // denotes its numeric type when selecting an overloaded operator.
  if (isFloat128Object(value)) {
    return makePrimitive('float128');
  }
  if (isDecimalObject(value)) {
    const width = (value as unknown as { DecimalWidth?: 32 | 64 | 128 }).DecimalWidth;
    if (width === 32 || width === 64 || width === 128) {
      return makePrimitive(`decimal${width}`);
    }
  }
  if (isComplexObject(value)) {
    // A complex with NO recorded component is a `complex.<number>`.
    // `table-type-name-shorthands`: "`complex` is `complex.<number>`" - the bare
    // name IS the application, so there is no such thing as a complex without a
    // component, only one whose component was never written down.
    //
    // Falling through instead left the value with no type record at all, and
    // `Reflect.typeOf(1 + 2i)` rendered `{}` - an empty object type, which is
    // both wrong and unreadable. It made the three defects around it harder to
    // diagnose than they needed to be, since the type a value carried could not
    // be read off it.
    const component = (value as unknown as { ComplexComponent?: TypeRecord }).ComplexComponent;
    return makePrimitive('complex', [component ?? makePrimitive('number')]);
  }
  if (value instanceof TypedNumberValue) {
    return (value as TypedNumberValue).TypeRecord as TypeRecord;
  }
  // proposal-runtime-types: a String value carrying an inferred
  // literal/refined type reports that type, not the widened `string`. Checked
  // before the JSStringValue case below, since TypedStringValue is a subclass.
  if (value instanceof TypedStringValue) {
    return (value as TypedStringValue).TypeRecord as TypeRecord;
  }
  if (value instanceof NumberValue) {
    return makePrimitive('number');
  }
  if (value instanceof JSStringValue) {
    return makePrimitive('string');
  }
  if (value instanceof BooleanValue) {
    return makePrimitive('boolean');
  }
  if (value instanceof BigIntValue) {
    return makePrimitive('bigint');
  }
  if (value instanceof SymbolValue) {
    return makePrimitive('symbol');
  }
  if (value instanceof ObjectValue) {
    return directObjectType(value);
  }
  // proposal-runtime-types #sec-null-and-undefined-types: "These are the types
  // RuntimeTypeOf reports for *null* and *undefined*" - the `undefined` type,
  // not ~void~. Reporting ~void~ made a value whose runtime type is T fail to be
  // assignable to T, since no value is a value of the `void` type.
  if (value === Value.undefined) {
    return makePrimitive('undefined');
  }
  return makePrimitive('null');
}

/**
 * proposal-runtime-types #sec-runtimetypeof (Object case): the run-time type of an
 * Object. A Proxy constructed with a type argument carries a [[RuntimeType]] slot
 * and reports it; a class instance reports the ~nominal~ type of its class; every
 * other Object reports the structural ~object~ type describing its own enumerable
 * String-keyed properties and their types (spec: "the ~object~ Type Record whose
 * [[Properties]] describes the own properties of _value_ and their declared
 * types"). This is what lets `keyof` and `indexed` read a value's shape, so a
 * generic constrained by `keysOf(T)` can infer over the keys of a runtime object.
 *
 * `seen` breaks reference cycles: a property whose value is an Object already on
 * the path is given the `object` type rather than being expanded again.
 */
/**
 * The ~array~ Type Record for an Array, or null where the value is not one.
 *
 * The union stops at `any`: once an element admits everything there is nothing
 * a further element could add, which also bounds the walk over a large array
 * whose elements vary.
 */
function runtimeArrayType(value: ObjectValue, seen: Set<ObjectValue>): TypeRecord | null {
  if (!isArrayExoticObject(value)) {
    return null;
  }
  const stamped = (value as { TypedElement?: TypeRecord, TypedExtent?: number });
  if (stamped.TypedElement !== undefined) {
    return {
      Kind: 'array',
      Element: stamped.TypedElement,
      Extent: stamped.TypedExtent ?? 'dynamic',
    } as TypeRecord;
  }
  const lengthValue = (value as { properties?: Map<PropertyKeyValue, Descriptor> })
    .properties?.get(Value('length'))?.Value;
  const length = lengthValue instanceof NumberValue ? Number(lengthValue.numberValue()) : 0; // eslint-disable-line @engine262/mathematical-value -- an Array length, not a mathematical value in the spec sense
  // ON THE CYCLE BEING DESCRIBED. The walk below already declines to recurse into
  // an element it has seen - "an element on the cycle already being described,
  // admits anything as far as this type is concerned" - but nothing put THIS
  // array into `seen`, so an array holding itself was never recognised and the
  // walk recurred until the host stack went:
  //
  //   const s = [1]; s.push(s); s is [].<any>   // Maximum call stack size exceeded
  //
  // A host stack overflow escapes the engine, so no program observes it and the
  // surrounding call dies with it - which #sec-evaluation-budget rules out:
  // exhaustion "is not an abrupt completion the evaluated code can observe".
  //
  // `structuralTypeOf` adds itself for exactly this reason, which is why an
  // object holding itself has always been fine and an array holding itself was
  // not. The two walks share the set; only one was filling it.
  seen.add(value);
  const members: TypeRecord[] = [];
  for (let i = 0; i < length; i += 1) {
    const element = (value as { properties: Map<PropertyKeyValue, Descriptor> })
      .properties.get(Value(String(i)))?.Value;
    // A hole, or an element on the cycle already being described, admits
    // anything as far as this type is concerned.
    const elementType = element === undefined
      ? anyType
      : (element instanceof ObjectValue && seen.has(element) ? anyType : RuntimeTypeOf2(element, seen));
    if (elementType.Kind === 'primitive' && elementType.Name === 'any') {
      return { Kind: 'array', Element: anyType, Extent: 'dynamic' } as TypeRecord;
    }
    if (!members.some((m) => SameType(m, elementType))) {
      members.push(elementType);
    }
  }
  const Element = members.length === 0
    ? anyType
    : (members.length === 1 ? members[0]! : CanonicalizeType({ Kind: 'union', Members: members } as TypeRecord));
  return { Kind: 'array', Element, Extent: 'dynamic' } as TypeRecord;
}

function directObjectType(value: ObjectValue): TypeRecord | undefined {
  // A Proxy (or any Object) carrying an explicit runtime type reports it.
  const carried = (value as { RuntimeType?: TypeRecord }).RuntimeType;
  if (carried) {
    return carried;
  }
  // #sec-runtimetypeof, the callable step: "If value is callable and is not a
  // Type Object, return the ~function~ Type Record whose [[Signatures]] are its
  // declared signatures" - a step OF RuntimeTypeOf, so it holds at every depth
  // (#sec-function-types): `{ f: (x: uint8) => 1 }` is `{ f: (x: uint8) => … }`,
  // an array of callbacks is an array of their signatures, and a generic call
  // binds through a callable property as it binds through a callback argument.
  // Walking a function's own enumerable properties instead answered `{}` for
  // every callable inside a structure, and `{ f: fn }` was `{ f: {} }`. A
  // CLASS type object is the one Type Object that is also a function and is
  // asked what it IS (Reflect_typeOf's own predicate); an enum's binding and
  // every other Type Object keep the path below.
  if (IsCallable(value) && (!isTypeObject(value) || isClassTypeObject(value))) {
    return SignatureTypeOf(value);
  }
  // proposal-runtime-types #sec-runtimetypeof: an Array reports an ~array~ Type
  // Record, not the ~object~ Type Record describing its indices as properties.
  //
  // Membership walks a value's elements (#sec-array-membership), so `['a'] is
  // [].<string>` is true - but everything that RANKS types instead of walking
  // values went through here and saw an object type, which no array type
  // relates to. Overload resolution is the visible case: with `f(x:
  // [].<int32>)` and `f(s: [].<string>)` declared, NO argument could select
  // either, however it was written, because the comparison was between an
  // object type and an array type. Generic inference and `Reflect.typeOf` read
  // the same answer.
  //
  // A typed array reports the type it carries; an untyped one reports the
  // element type its contents support, which is the union of their types and is
  // exactly what membership asks of every element.
  // An instance of a class over an array is an Array too, and its type is its class
  // (#sec-runtimetypeof: "a class instance reports the ~nominal~ type of its class"). The array
  // answer came first, so `Reflect.typeOf(new Grid())` was the type of the base and
  // `Reflect.typeOf(g) === (type Grid)` was *false* for a value that `g is Grid` held of.
  if (isArrayExoticObject(value)) {
    const ofClass = classInstanceType(value);
    const declared = ofClass?.Kind === 'nominal' ? (ofClass.Declaration as { type?: string } | undefined)?.type : undefined;
    if (ofClass && (declared === 'ClassDeclaration' || declared === 'ClassExpression')) {
      return ofClass;
    }
    return undefined;
  }
  // A Proxy WITHOUT one is `any`, read AFTER the callable step above. #sec-reflection-and-declared-types: "A Proxy
  // constructed without one has no such slot and is of the `any` type." It fell
  // through to the shape walk below, which derives an object type from the
  // value's own internal property map - a map a proxy never populates, its
  // properties living on the target behind traps - so every untyped proxy
  // reported the EMPTY object type. `{}` is not a weaker answer than `any`, it
  // is a wrong one: it says the value has no members, where `any` says nothing
  // is known about them.
  //
  // After the callable step because that step is stated generally - "if value is
  // callable and is not a Type Object, return the ~function~ Type Record" - and
  // a callable proxy is callable: placing this first made every proxy over a
  // function report `any` instead of its signatures.
  if ('ProxyHandler' in value) {
    return anyType;
  }
  // A class instance reports its class's nominal type, found by walking the
  // prototype chain to a constructor with an associated class Type Object.
  return classInstanceType(value) ?? undefined;
}

function structuralTypeOf(value: ObjectValue, seen: Set<ObjectValue>): TypeRecord {
  const arrayType = runtimeArrayType(value, seen);
  if (arrayType) return arrayType;
  // The empty object type (`object`) if there are no own properties to describe.
  const properties: { key: string | SymbolValue, type: TypeRecord, optional: boolean, readonly: boolean }[] = [];
  seen.add(value);
  for (const [key, desc] of (value as { properties: Map<PropertyKeyValue, Descriptor> }).properties) {
    // Data descriptors expose their values without executing user code.
    // Preserve a Symbol key by identity, including two with the same description.
    if (desc.Enumerable !== Value.true || desc.Value === undefined) {
      continue;
    }
    const propValue = desc.Value;
    const propType = propValue instanceof ObjectValue && seen.has(propValue)
      ? makeObjectType()
      : RuntimeTypeOf2(propValue, seen);
    properties.push({ key: key instanceof JSStringValue ? key.stringValue() : key, type: propType, optional: false, readonly: desc.Writable === Value.false });
  }
  seen.delete(value);
  return { Kind: 'object', Properties: properties, IndexSignatures: [] };
}

/** The `object` type: an object type with no required properties. */
function makeObjectType(): TypeRecord {
  return { Kind: 'object', Properties: [], IndexSignatures: [] };
}

/**
 * #sec-function-type-identity-and-subtyping: a callable's ~function~ Type Record, derived on
 * first demand and cached on the function object.
 *
 * Deriving a signature needs the evaluator - an annotation resolves through
 * TypeNodeToTypeRecord - and RuntimeTypeOf is synchronous, so the derivation
 * is driven to completion with skipDebugger, the engine's way of running an
 * evaluator inside a synchronous operation (modules.mts, Composite.mts). It
 * runs in the function's OWN scope: the running context's LexicalEnvironment
 * is set to the function's [[Environment]] for the duration, so an annotation
 * naming an alias local to the declaring scope resolves there and not at
 * whatever site asked, and OverloadSignatureOf pushes the frame the
 * function captured. It runs no user code: a formal whose annotation
 * contains a computed type reads `any` (computedAsAny), and a derivation that
 * fails - an annotation naming nothing in scope - yields the all-`any`
 * signature marked [[Untyped]], the catch-all of #sec-issignaturesubtype step
 * 1, so a callable whose types cannot be read is admitted rather than refused.
 *
 * A class constructor's return is the class - the self-instantiation for a
 * generic declaration (`<T>(v: T) => Box.<T>`) - and a signature whose return
 * was not written reports the return the checker PUBLISHED for it
 * (#sec-inferred-return-types), both as Reflect.typeOf has always reported
 * them; this is that construction, moved to where every reader shares it.
 *
 * A closure's captured environment is fixed. An inherited dispatcher can
 * acquire different arms when an ordinary prototype descriptor changes.
 */
export function SignatureTypeOf(value: ObjectValue): TypeRecord {
  const slot = value as { SignatureTypeRecord?: TypeRecord };
  if (slot.SignatureTypeRecord) {
    return slot.SignatureTypeRecord;
  }
  // Re-entrancy: deriving a METHOD's signature asks its class frame through
  // its HomeObject (classFrameOfMethod → RuntimeTypeOf of the home), and a
  // method of an object literal has the literal as its home - whose
  // properties include the method. The slot holds the untyped catch-all while
  // the derivation runs, so the nested ask answers at once and the real
  // signature replaces it on the way out.
  slot.SignatureTypeRecord = { Kind: 'function', Signatures: [{ Parameters: [], Return: null, Untyped: true }] } as unknown as TypeRecord;
  let record: TypeRecord | undefined;
  try {
    record = deriveSignatureType(value);
    return record;
  } finally {
    if (record && (value as { InheritedFrom?: unknown }).InheritedFrom === undefined) slot.SignatureTypeRecord = record;
    else delete slot.SignatureTypeRecord;
  }
}

/** Membership observes only internal capabilities and declaration metadata. */
function* AdmitsConstructOperation(value: ObjectValue, view: FunctionRecord): PlainEvaluator<boolean> {
  const target = Q(yield* ResolveConstructorOperand(value));
  if (!IsConstructor(target) || (target as { IsAbstract?: boolean }).IsAbstract) return false;
  const declared = SignatureTypeOf(target);
  if (declared.Kind !== 'function') return false;
  const family = GenericClassDeclarationOf(target);
  const familyParameters = typeParameterRecordsOf(family?.TypeParameters?.TypeParameterList);
  return view.Signatures.every((wanted) => {
    if (wanted.TypeParameters?.length && !familyParameters.length) return false;
    const candidates = declared.Signatures.flatMap((actual) => {
      if (wanted.TypeParameters?.length) {
        const parameters = actual.TypeParameters ?? familyParameters;
        if (parameters.length !== wanted.TypeParameters.length || parameters.some((p, i) =>
          p.Kind !== wanted.TypeParameters![i].Kind || p.Arity !== wanted.TypeParameters![i].Arity
          || p.Variadic !== wanted.TypeParameters![i].Variadic || p.Name !== wanted.TypeParameters![i].Name)) return [];
        return [{ ...actual, TypeParameters: parameters, Return: null, InferredReturn: null }];
      }
      return [{ ...actual, Return: null, InferredReturn: null }];
    });
    return IsConstructViewSubtype(candidates, [{ ...wanted, Return: null, InferredReturn: null, ConstructContract: undefined }]);
  });
}

/** The all-`any` catch-all: the parameters the function takes, untyped, from the nodes alone. */
function untypedSignatureOf(value: ObjectValue): TypeRecord {
  const shape = skipDebugger(OverloadSignatureOf(value, false));
  const completion = EnsureCompletion(shape as never);
  const parameters = completion.Type === 'normal'
    ? (completion.Value as unknown as OverloadSignature).Parameters
    : [];
  return { Kind: 'function', Signatures: [{ Parameters: parameters, Return: null, Untyped: true }] } as unknown as TypeRecord;
}

/** Class method values keep the receiver marker carried by their static view. */
export function ClassMethodThisTypeOf(value: ObjectValue): TypeRecord | undefined {
  const fn = value as { ECMAScriptCode?: { parent?: ParseNode }, IsClassConstructor?: Value };
  return fn.IsClassConstructor !== Value.true && fn.ECMAScriptCode?.parent?.parent?.type === 'ClassTail'
    ? SelfThisTypeRecord : undefined;
}

const reflectedInheritedMethods = new WeakMap<ObjectValue, { arms: readonly OverloadSignature[], type: TypeRecord }>();

function deriveSignatureType(value: ObjectValue, application?: Map<string, TypeRecord>): TypeRecord {
  // A selected case's value has the case's signature with its
  // captures bound - `(v: uint.<12>) => string`, never exposing `N`.
  const selection = SelectionOfValue(value);
  if (selection?.frame) {
    pushTypeParameterFrame(selection.frame);
    try {
      // Only the registered selection supplies application bindings here. An
      // unrelated caller's frame must not instantiate an unapplied function.
      return deriveSignatureType(selection.fn as ObjectValue, selection.frame);
    } finally {
      popTypeParameterFrame();
    }
  }
  const F = value as unknown as {
    Environment?: unknown,
    TypeParameterFrame?: Map<string, TypeRecord>,
    FormalParameters?: readonly ParseNode[],
    ECMAScriptCode?: { parent?: object } | null,
    OverloadFunctions?: unknown,
    OverloadSignatures?: unknown,
  };
  // A built-in declares nothing here (its prelude signature, where it has one,
  // is what SignaturesOf reads through [[OverloadSignatures]]), and while the
  // realm is being built there is no execution context to resolve anything in:
  // both take the syntactic, all-`any` shape below without evaluation.
  const context = surroundingAgent.runningExecutionContext as { LexicalEnvironment?: unknown } | undefined;
  const hasCode = F.ECMAScriptCode !== undefined && F.ECMAScriptCode !== null;
  const overloaded = F.OverloadFunctions !== undefined || F.OverloadSignatures !== undefined;
  // A class's DEFAULT constructor is a built-in with no code of its own; it
  // takes the syntactic shape and still returns its class, below.
  const classType = context !== undefined ? LookupClassType(value as unknown as object) : undefined;
  if (context === undefined || (!hasCode && !overloaded && classType === undefined)) {
    return untypedSignatureOf(value);
  }
  const savedLexical = context.LexicalEnvironment;
  if (F.Environment !== undefined) {
    context.LexicalEnvironment = F.Environment as never;
  }
  let declared: readonly OverloadSignature[] | null = null;
  try {
    // A group holding cases and an owner has its OWNER's generic function
    // value (#sec-callable-overload-contracts): a replacement is reached through that
    // contract, and an additive case never is, so neither is listed beside it
    // (a replacement's signature may even name its captures). A group of
    // standalone cases alone stays an ordinary overload set (rule 5).
    const listOf = (fn: unknown) => (fn as { ECMAScriptCode?: { parent?: { TypeParameters?: { ListKind?: string } | null } } }).ECMAScriptCode?.parent?.TypeParameters?.ListKind;
    const isCase = (fn: unknown) => listOf(fn) === 'specialization' || listOf(fn) === 'mixed';
    const members = (F.OverloadFunctions ?? []) as readonly unknown[];
    const ownerContract = members.some(isCase) && members.some((fn) => listOf(fn) === 'parameters');
    // A method that adds to its base's set has the base's arms it keeps as
    // well as its own (README "Methods and Inheritance").
    const outcome = overloaded
      ? skipDebugger(DispatchSignaturesOf(value, ownerContract ? (fn) => !isCase(fn) : undefined))
      : skipDebugger((function* one(): PlainEvaluator<readonly OverloadSignature[]> {
        return [Q(yield* OverloadSignatureOf(value, hasCode, { computedAsAny: true, applicationBindings: application }))];
      }()));
    const completion = EnsureCompletion(outcome as never);
    declared = completion.Type === 'normal' ? (completion.Value as unknown as readonly OverloadSignature[]) : null;
  } catch {
    declared = null;
  } finally {
    context.LexicalEnvironment = savedLexical;
  }
  if (declared === null || declared.length === 0) {
    return untypedSignatureOf(value);
  }
  const live = !application && (value as { InheritedFrom?: unknown }).InheritedFrom !== undefined;
  if (live) {
    const prior = reflectedInheritedMethods.get(value);
    if (prior && prior.arms.length === declared.length && declared.every((arm, index) => arm === prior.arms[index])) return prior.type;
  }
  // A class constructor returns the class; a generic declaration's, the class
  // over its own parameters.
  let constructedType: TypeRecord | undefined;
  if (classType !== undefined && isTypeObject(classType)) {
    constructedType = classType.TypeRecord;
    const genericDeclaration = GenericClassDeclarationOf(value);
    if (constructedType.Kind === 'nominal' && genericDeclaration !== undefined) {
      const params = genericDeclaration.TypeParameters?.TypeParameterList ?? [];
      constructedType = CanonicalizeType({
        ...constructedType,
        Arguments: params.map((q) => ({ Kind: 'parameter', Name: (q as { BindingIdentifier?: { name?: string } }).BindingIdentifier?.name ?? '', Declaration: q } as unknown as TypeRecord)),
      } as TypeRecord);
    }
  }
  const Signatures = declared.map((o) => ({
    Parameters: o.Parameters,
    ...(ClassMethodThisTypeOf(o.Function as ObjectValue) ? { ThisType: SelfThisTypeRecord } : {}),
    ...(o.Narrows ? { Narrows: o.Narrows } : {}),
    // Each overload retains its own declaration and captured result context.
    Return: constructedType ?? o.ReturnType ?? publishedReturnTypeOfFunction(o.Function, application) ?? null,
    // A class constructor's signature is not the catch-all: its return is
    // determined (the class) whether or not it wrote a parameter type.
    ...(o.Untyped && constructedType === undefined ? { Untyped: true } : {}),
    ...((o as { TypeParameters?: readonly unknown[] }).TypeParameters?.length
      ? { TypeParameters: (o as { TypeParameters?: readonly unknown[] }).TypeParameters }
      : {}),
  }));
  const type = { Kind: 'function', Signatures } as unknown as TypeRecord;
  if (live) reflectedInheritedMethods.set(value, { arms: declared, type });
  return type;
}

/**
 * proposal-runtime-types: RuntimeTypeOf threading the cycle-guard set, so a nested
 * Object property's type is computed with the outer objects on the path recorded.
 * Non-Object values ignore the set and go through the ordinary RuntimeTypeOf.
 */
/** The prototypes of the built-in types that have no global constructor. What `values()` of a collection and the iterator helpers return is an `IteratorHelper`. */
const intrinsicPrototypes: Readonly<Record<string, keyof Intrinsics | undefined>> = {
  __proto__: null as never,
  Generator: '%GeneratorFunction.prototype.prototype%',
  AsyncGenerator: '%AsyncGeneratorFunction.prototype.prototype%',
  IteratorHelper: '%Iterator.prototype%',
  AsyncIteratorHelper: '%AsyncIteratorPrototype%',
};

// Overload ranking may read an ordinary prototype link but must not
// invoke a trap, getter or iterator for a losing candidate. Restrict this
// evidence to library types whose membership is a prototype test alone.
// Stamped collections, ranges and views require additional checks.
const prototypeOnly = new Set([
  'Date', 'Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'AggregateError',
  'ArrayBuffer', 'SharedArrayBuffer', 'DataView', 'WeakRef', 'Generator', 'AsyncGenerator',
]);

export function OrdinaryLibraryEvidence(value: ObjectValue, name: string): boolean {
  if (!prototypeOnly.has(name)) return false;
  const key = intrinsicPrototypes[name] ?? `%${name}.prototype%` as keyof Intrinsics;
  const expected = surroundingAgent.currentRealmRecord.Intrinsics[key];
  const seen = new Set<ObjectValue>();
  let current = value;
  while (!seen.has(current) && current.GetPrototypeOf === ObjectValue.prototype.GetPrototypeOf) {
    seen.add(current);
    const parent = (current as { Prototype?: Value }).Prototype;
    if (!(parent instanceof ObjectValue)) return false;
    if (parent === expected) return true;
    current = parent;
  }
  return false;
}

function RuntimeTypeOf2(value: Value, seen: Set<ObjectValue>): TypeRecord {
  if (value instanceof ObjectValue) {
    return directObjectType(value) ?? structuralTypeOf(value, seen);
  }
  return RuntimeTypeOf(value);
}

/**
 * proposal-runtime-types: the ~nominal~ type of the class an Object is an instance
 * of, or null if it is a plain Object. Walks the prototype chain synchronously and
 * returns the class Type Record of the first prototype whose constructor has an
 * associated class Type Object.
 */
function classInstanceType(value: ObjectValue): TypeRecord | null {
  let proto: Value = (value as { Prototype?: Value }).Prototype ?? Value.null;
  const guard = new Set<Value>();
  while (proto instanceof ObjectValue && !guard.has(proto)) {
    guard.add(proto);
    const ctorDesc = (proto as { properties: Map<PropertyKeyValue, Descriptor> }).properties.get(Value('constructor'));
    const ctor = ctorDesc?.Value;
    if (ctor instanceof ObjectValue) {
      const classType = LookupClassType(ctor);
      if (classType && isTypeObject(classType)) {
        return classType.TypeRecord;
      }
    }
    proto = (proto as { Prototype?: Value }).Prototype ?? Value.null;
  }
  return null;
}

/**
 * proposal-runtime-types #sec-default-values: DefaultValueOf.
 * The value a binding or field of type `t` holds before assignment, or undefined
 * (standing for the spec's ~none~) when `t` has no default. Callers distinguish
 * "no default" by receiving the JS `undefined` sentinel, never a Value.
 *
 * any -> undefined; a numeric type -> its 0; String -> ''; Boolean -> false;
 * bigint -> 0n; the null/undefined types -> null/undefined; a union -> null or
 * undefined only if it admits them; a dynamic array -> an empty array; a fixed
 * array/tuple -> filled with element defaults; otherwise none (symbol, object,
 * function, non-nullable unions, and value-type classes without a field default).
 */
/**
 * A class's declared zero, evaluated ONCE and held.
 *
 * #sec-declared-zero: the |AssignmentExpression| "must be compile-time evaluable
 * and it is a type error otherwise, and it is evaluated ONCE, when the class is
 * declared" - because a type is interned, "so one Type Object serves every use
 * of it, and a zero that allocated per binding would either hand every value the
 * same object or make the type's identity depend on when it was read".
 *
 * The snapshot is held per DECLARATION rather than per Type Record, so two
 * applications of one generic class share the one evaluation.
 */
/** The argument list a declared zero was registered for, as a comparable key. */
function declaredZeroKey(args: readonly (TypeRecord | number)[] | undefined): string {
  return (args ?? []).map((a) => (
    a && typeof a === 'object' ? displayType(a as TypeRecord) : String(a)
  )).join(',');
}

// Keyed on the DECLARATION and the ARGUMENTS,
// not the declaration alone: one declaration serves every application, so a
// single-key map let `Bx.<string>` pick up whatever `Bx.<uint8>` had registered
// and report "[object Object] is not assignable to Bx.<string>". A zero that
// reads `T` is a different value per application, which is the whole reason the
// class body may name `Bx.<T>` at all.
const declaredZeros = new WeakMap<object, Map<string, Value>>();

export function RegisterDeclaredZero(
  declaration: object,
  value: Value,
  args?: readonly (TypeRecord | number)[],
): void {
  let byArgs = declaredZeros.get(declaration);
  if (byArgs === undefined) {
    byArgs = new Map();
    declaredZeros.set(declaration, byArgs);
  }
  byArgs.set(declaredZeroKey(args), value);
}

function DeclaredZeroOf(t: { Declaration?: object }): Value | undefined {
  if (t.Declaration === undefined) {
    return undefined;
  }
  return declaredZeros.get(t.Declaration)?.get(declaredZeroKey(
    (t as { Arguments?: readonly (TypeRecord | number)[] }).Arguments,
  ));
}

export function* DefaultValueOf(t: TypeRecord): PlainEvaluator<Value | undefined> {
  switch (t.Kind) {
    case 'parameter':
      // A generic parameter has no default, because nothing is known about what
      // an application will bind. Returning undefined here is what leaves an
      // uninitialized field of a parameter type alone, the same as a type with
      // no default - without it the field was checked against the parameter and
      // "undefined is not assignable to parameter" was reported for a
      // declaration a concrete type accepts.
      return undefined;
    case 'any':
      return Value.undefined;
    case 'primitive': {
      // #sec-null-and-undefined-types: each is the type of its one value, so
      // that value is its default. They were literal types before, and the
      // ~literal~ case below answered for them; naming them as the clause does
      // moved them here.
      if ((t as { Name?: string }).Name === 'null') {
        return Value.null;
      }
      if ((t as { Name?: string }).Name === 'undefined') {
        return Value.undefined;
      }
      const name = t.Name;
      if (name === 'number') {
        // `number` was stamped here
        // alongside the value types, and it is the one name in that list whose
        // values are NOT the stamped ones: primitiveMembership answers
        // `value instanceof NumberValue && !(value instanceof TypedNumberValue)`
        // for it, because #sec-value-types gives the value types their own
        // values and "a plain Number is not a member of a numeric value type".
        // So the default of `number` was not a member of `number`, and the
        // contradiction surfaced one level up: DefaultValueOf's ~parameterized~
        // arm asks IsOfType(_d_, _t_), whose base check refused the stamped
        // zero, so `number.<{ ... }>` had NO default while the identical
        // `float64.<{ ... }>` had one. (Measured: `inBase= false` over `number`
        // against `inBase= true` over float64.)
        //
        // #sec-defaultvalueof step 2 is "if _t_ is a numeric type, return the
        // value of _t_ representing 0", and #sec-numeric-types-of-this-proposal is explicit that
        // ECMAScript "defines Number and BigInt that way" ALREADY, the new
        // types being numeric "in that sense". The value of the Number type
        // representing 0 is the Number +0. `bigint` below was always plain for
        // the same reason; `number` is now consistent with it.
        return Value(+0);
      }
      // #table-primitive-defaults gives `rational` zero, and it is an OBJECT
      // rather than a TypedNumber, so it answers before the numeric arm below.
      // The branch keyed on `LibraryName === 'rational'` further down answered
      // this while rational records were nominal; once they were built as
      // primitives that test stopped matching and the type lost its default.
      if (name === 'rational') {
        return CreateRationalValue(0n, 1n, surroundingAgent.currentRealmRecord, t);
      }
      if (name === 'int' || name === 'uint' || name === 'float16' || name === 'float32' || name === 'float64') {
        return new TypedNumberValue(0, t);
      }
      if (name === 'string') {
        return Value('');
      }
      if (name === 'boolean') {
        return Value.false;
      }
      if (name === 'bigint') {
        return Value(0n);
      }
      // #sec-defaultvalueof step 2 is "if _t_ is a numeric type, return the
      // value of _t_ representing 0", and the numeric types are broader than
      // the widths above: "Each integer, binary floating-point, DECIMAL
      // floating-point, rational, complex, and VECTOR type is a numeric type in
      // that sense."
      if (name === 'decimal32' || name === 'decimal64' || name === 'decimal128') {
        // Significand 0 at exponent 0, which is the cohort member `0` rather
        // than `0.00`: #sec-decimal-floating-point-types remembers precision, so
        // the zero has to be a particular member and the natural one is the
        // shortest. The record is carried so the value is of THIS width rather
        // than of a bare decimal.
        const width = name === 'decimal32' ? 32 : name === 'decimal64' ? 64 : 128;
        return CreateDecimalValue(0n, 0, width, surroundingAgent.currentRealmRecord, t);
      }
      if (name === 'complex') {
        // #sec-defaultvalueof: "If _t_ is a numeric type, return the value of
        // _t_ representing 0", and a complex type is a numeric type
        // (#sec-numeric-types-of-this-proposal names the complex family). Its
        // zero is the pair of its component's zeros - a row that had to be left
        // open, since the type objects did not exist to default.
        const component = (t.Arguments[0] as TypeRecord | undefined) ?? makePrimitive('number');
        return CreateComplexValue(0, 0, component, surroundingAgent.currentRealmRecord);
      }
      if (name === 'vector') {
        // "an array or an aggregate whose storage is zero-filled" - a vector's
        // storage is its lanes, so its zero is the zero of the lane type in
        // every lane. The bit-vector masks need no separate branch: `boolean8`
        // is a vector of `uint.<1>` with eight lanes, so the lane zero is the
        // integer zero and the result is the all-false mask `boolean8(0)`
        // builds.
        const laneType = t.Arguments[0] as TypeRecord | undefined;
        const laneCount = t.Arguments[1];
        if (!laneType || typeof laneCount !== 'number') {
          return undefined;
        }
        const lanes: Value[] = [];
        for (let i = 0; i < laneCount; i += 1) {
          // A lane is a value type and could be shared, but this is written as
          // the array and tuple cases above are so that a reader does not have
          // to work out why one aggregate differs.
          const lane = Q(yield* DefaultValueOf(laneType));
          if (lane === undefined) {
            return undefined;
          }
          lanes.push(lane);
        }
        return new VectorValue(lanes, t);
      }
      // #sec-defaultvalueof: "If _t_ is a numeric type, return the value of _t_
      // representing 0." float128 has values now, so it has a zero like every
      // other numeric type.
      if (name === 'float128') {
        return CreateFloat128Value(0n, 0, surroundingAgent.currentRealmRecord);
      }
      // `symbol` has no meaningful zero, which is a fact about the type rather
      // than about this engine.
      return undefined;
    }
    case 'literal':
      // The one value of a literal type is its default.
      return t.Value as Value;
    case 'union': {
      // A union defaults to null or undefined only when it admits one. Both are
      // now PRIMITIVE types named for their value (#sec-null-and-undefined-types),
      // so the member is recognized by name; the literal form is still accepted,
      // since a union may be built from either.
      //
      // A ~void~ member contributes NOTHING here. #sec-void-type: "`void` is the
      // type with no values ... No value is a value of the `void` type, so no
      // binding may have it", so a default of *undefined* for it is a value the
      // boundary then refuses - `let u: uint8 | void;` reported "undefined is
      // not assignable" where the clause's answer is that the type has no
      // default at all. `undefined` itself is a ~primitive~ named "undefined"
      // and is matched below.
      for (const m of t.Members) {
        if ((m.Kind === 'literal' && (m.Value as Value) === Value.null)
            || (m.Kind === 'primitive' && (m as { Name?: string }).Name === 'null')) {
          return Value.null;
        }
      }
      for (const m of t.Members) {
        if (m.Kind === 'primitive' && (m as { Name?: string }).Name === 'undefined') {
          return Value.undefined;
        }
      }
      return undefined;
    }
    case 'array': {
      // #sec-defaultvalueof: a DYNAMIC extent defaults to a new empty array of
      // the type, and a FIXED one to an array of that many copies of the
      // element's default, or ~none~ where the element has none. "Every default
      // above is a zero: ... an array or an aggregate whose storage is
      // zero-filled", and the clause is explicit that zero-filling is part of
      // the semantics rather than an optimization - the reason given is
      // security, since an allocation exposing a previous one's bytes leaks
      // whatever was there.
      const out = X(ArrayCreate(0));
      StampTypedArray(out as ObjectValue, t.Element);
      if (t.Extent === 'dynamic') {
        return out;
      }
      if (typeof t.Extent !== 'number') {
        return undefined;
      }
      // A ZERO extent has nothing to fill, so the element's default is not
      // consulted and its absence is not a reason to have none. `[0].<never>`
      // is the array of no elements, which exists and is the same value
      // `[].<never>` defaults to; asking `never` for a default first made a
      // zero-length array of an element type that has one behave differently
      // from a zero-length array of one that does not.
      if (t.Extent === 0) {
        (out as ObjectValue & { TypedExtent?: number }).TypedExtent = 0;
        return out;
      }
      for (let i = 0; i < t.Extent; i += 1) {
        // Each element is its own instance, not the same one shared: a class
        // default is an object, and `d[0].a = 1` must not be visible at `d[1]`.
        const each = Q(yield* DefaultValueOf(t.Element));
        if (each === undefined) {
          return undefined;
        }
        X(CreateDataPropertyOrThrow(out, Value(String(i)), each));
      }
      (out as ObjectValue & { TypedExtent?: number }).TypedExtent = t.Extent;
      return out;
    }
    case 'tuple': {
      const shape = TupleStorageShapeOf(t);
      const scalar = !shape && ScalarRestsOf(t);
      if (scalar) {
        const length = scalar.reduce((n, run) => n + run.Min, 0);
        const out = Q(ArrayCreate(length));
        let index = 0;
        for (const run of scalar) {
          for (let count = 0; count < run.Min; count += 1) {
            const value = Q(yield* DefaultValueOf(run.Type));
            if (value === undefined) return undefined;
            X(CreateDataPropertyOrThrow(out, Value(String(index++)), value));
          }
        }
        (out as { TypedTuple?: TupleStorageShape }).TypedTuple = ScalarRestShape(scalar);
        (out as ScalarRestStorage).ScalarRestGuards = [scalar];
        return out;
      }
      if (shape?.Runs) {
        const length = TuplePrefixLength(shape) + TupleSuffixLength(shape);
        const out = Q(ArrayCreate(length));
        for (let i = 0; i < length; i += 1) {
          const type = TupleStorageTypeAt(shape, i, length)!;
          const initial = TuplePrefixElement(t, i)?.Initial ?? 'none';
          let value: Value | undefined;
          if (initial === 'none') value = Q(yield* DefaultValueOf(type));
          else value = Q(yield* CheckedConvertValue(initial, type));
          if (value === undefined) return undefined;
          X(CreateDataPropertyOrThrow(out, Value(String(i)), value));
        }
        (out as { TypedTuple?: TupleStorageShape }).TypedTuple = shape;
        return out;
      }
      // #sec-defaultvalueof: "For each element _e_ of _t_.[[Elements]], do: if
      // _e_.[[Rest]] is *false* and _e_.[[Initial]] is ~none~ and
      // DefaultValueOf(_e_.[[Type]]) is ~none~, return ~none~. Return a new
      // tuple of the type _t_ whose elements are, for each element ... whose
      // [[Rest]] is *false* and in order, its [[Initial]] where that is not
      // ~none~ and the default value of its [[Type]] otherwise."
      //
      // A rest position contributes nothing: it is empty by default, which is
      // why the clause walks only the [[Rest]]-false elements.
      const positions = t.Elements.filter((e) => !e.Rest);
      const out = X(ArrayCreate(positions.length));
      for (let i = 0; i < positions.length; i += 1) {
        const e = positions[i]!;
        // Each position is allocated on its own rather than sharing one
        // instance, for the reason the fixed-extent array above gives: a class
        // default is an object, and `d[0].a = 1` must not be visible at `d[1]`.
        let value;
        if (e.Initial === 'none') {
          value = Q(yield* DefaultValueOf(e.Type));
        } else {
          // The [[Initial]] is the initializer's value as written, not yet of
          // the position's type, so it is converted here exactly as the
          // boundary of #sec-array-defaults-and-stores converts a supplied one.
          value = Q(yield* CheckedConvertValue(e.Initial, e.Type));
        }
        if (value === undefined) {
          // A position with neither an initial nor a defaulting type: the
          // tuple has no default, and the refusal is the whole tuple's.
          return undefined;
        }
        X(CreateDataPropertyOrThrow(out, Value(String(i)), value));
      }
      // A default is already a value of its declared type. Retain its backing
      // even when no later conversion boundary visits this fresh aggregate.
      const rest = t.Elements.find((e) => e.Rest);
      (out as { TypedTuple?: TupleStorageShape }).TypedTuple = TupleStorageShapeOf(t) ?? {
        Positions: positions.map((e) => e.Type),
        Rest: rest === undefined ? undefined : restElementType(rest.Type),
      };
      return out;
    }
    case 'shared':
      // #sec-defaultvalueof: "If _t_.[[Kind]] is ~shared~, return
      // ? DefaultValueOf(_t_.[[Target]])." The modifier decides where the
      // storage lives and nothing about the value (#sec-shared-storage), so
      // `let a: shared [4].<uint8>;` begins as four zeros the way the unmarked
      // declaration does. Without the arm every `shared` declaration needed an
      // initializer, which the design's own samples do not write.
      return yield* DefaultValueOf(t.Target);
    case 'parameterized': {
      // #sec-defaultvalueof, the ~parameterized~ step: "Let _d_ be
      // DefaultValueOf(_t_.[[Base]]) ... Let _e_ be a new empty Object, which is
      // the metadata of a value of _t_.[[Base]] that carries none. Let
      // _crossed_ be Completion(ConvertParameterization(_d_, _e_,
      // _t_.[[Metadata]])). If _crossed_ is an abrupt completion, return
      // ~none~. Return _crossed_.[[Value]]."
      //
      // This tested MEMBERSHIP, which
      // secured the operation's contract but answered a different question than
      // the declaration beside it: `let w: T;` succeeded where `let w: T = 0;`
      // failed, because a bare zero is a MEMBER of a parameterization whose
      // `validate` admits it while CROSSING into one still wants a cast. The
      // clause now says the default is the base's zero having crossed, so the
      // two spellings of one declaration agree - and a brand keeps a zero
      // exactly where its base declares the cast that lets one in, which is
      // what keeps a unit type zero-fillable and `let d: [10].<A>;` working for
      // a class holding one.
      //
      // CrossBareValueIntoParameterization is this engine's spelling of the
      // clause's call: its ConvertParameterization takes two parameterized
      // records, and the bare-value case wants a _from_ whose every portion is
      // its meta type's `default`. It is deliberately NOT CheckedConvertValue,
      // which is a boundary and admits whatever is already a member - so a bare
      // zero would pass it with no cast declared, and the two spellings of one
      // declaration would go on disagreeing.
      const d = Q(yield* DefaultValueOf(t.Base));
      if (d === undefined) {
        return undefined;
      }
      const whereOutcome = { abrupt: new Set<Value>() };
      BeginWhereDefaultObservation(whereOutcome);
      let crossed;
      try {
        crossed = EnsureCompletion(yield* CrossBareValueIntoParameterization(d, t, whereOutcome));
      } finally {
        EndWhereDefaultObservation();
      }
      if (crossed.Type === 'throw') {
        if (whereOutcome.abrupt.has(crossed.Value)) return crossed;
        // "If _crossed_ is an abrupt completion, return ~none~": a type whose
        // zero cannot cross has no default, and the caller reports THAT - a
        // declaration needing an initializer - rather than the crossing's own
        // error, which names a boundary the program never wrote.
        return undefined;
      }
      return crossed.Value;
    }
    case 'nominal': {
      // #sec-defaultvalueof, as amended:
      // "If _t_.[[Kind]] is ~nominal~ and _t_.[[Declaration]] has a declared
      // zero _z_, return A COPY OF _z_." Ahead of every derived rule, because
      // #sec-declared-zero makes it a REPLACEMENT: "a class that declares one is
      // stating that the field-by-field value does not describe it".
      //
      // A class that declares none falls straight through, which is what keeps
      // the memberwise zero working for almost every class.
      const zero = DeclaredZeroOf(t as { Declaration?: object });
      if (zero !== undefined) {
        return yield* CopyValueClassInstance(zero);
      }
      // #sec-rational-types is a numeric type too, but it resolves through the
      // library type names rather than as a ~primitive~ record, so its zero is
      // answered here rather than beside the decimals. Zero is 0/1, which is
      // what canonicalization gives any zero numerator.
      if ((t as { LibraryName?: string }).LibraryName === 'rational') {
        return CreateRationalValue(0n, 1n, surroundingAgent.currentRealmRecord, t);
      }
      // A REFERENCE CLASS has no memberwise zero. A bare field of a reference
      // type is a non-null reference and a default has nothing to point at, so
      // `class H { r: R; }` was filled with a fabricated `R` that never ran its
      // constructor - `R`'s own `x = 1` never happened and the byte read 0.
      // Answering *undefined* routes it to the refusal a `Span` field and a
      // `dynamic` class field already get.
      //
      // The clause's own condition is "denotes A VALUE TYPE CLASS", and gating
      // on `IsValueTypeClass` is what this first did. That predicate is
      // STRICTLY NARROWER than the phrase: `IsValueType` requires at least one
      // typed field, so an EMPTY class is not one, and `class B<W<_>> {}` lost
      // the default it has always had. A class holding a nullable reference
      // lost one too, though every field of it has a default. Excluding the
      // reference class is what the defect actually calls for.
      if (IsReferenceClass(t)) {
        return undefined;
      }
      // #sec-defaultvalueof: "If _t_.[[Kind]] is ~nominal~ and _t_ denotes a
      // value type class, return the instance of _t_ each of whose fields,
      // PUBLIC AND PRIVATE, holds the default of the field's type AS THAT TYPE
      // STANDS FOR _t_, or ~none~ if any field's type has no default."
      //
      // The instance comes into existence WITHOUT its constructor running,
      // which #sec-typed-classes endorses rather than tolerates: "a value type
      // class is a shape with a zero, not an object with an invariant its
      // constructor establishes", and a class that needs its constructor states
      // that by holding a field whose type has no default, which makes this
      // return ~none~ and the declaration a type error.
      //
      // Field-wise regardless of LAYOUT: a class holding a `string` field has
      // no layout and still has a default, so this reads the field list rather
      // than the layout walk's result.
      // proposal-runtime-types (#sec-type-references): an INSTANTIATION's default is an
      // instance of the specialization, with its prototype. The annotation record
      // for `A.<uint8>` carries the declaration's constructor until the
      // specialization exists, and a default built on that prototype reported
      // bare `A` - the two spellings of one type giving two answers.
      let ctorValue = t.Constructor as Value | undefined;
      const appliedEarly = (t as { Arguments?: readonly (TypeRecord | number)[] }).Arguments ?? [];
      if (ctorValue !== undefined && appliedEarly.length > 0 && GenericClassDeclarationOf(ctorValue) !== undefined) {
        const specialized = Q(yield* MaterializeSpecialization((t as { Declaration: ParseNode.ClassDeclaration }).Declaration, appliedEarly, ctorValue));
        if (specialized !== undefined) {
          ctorValue = specialized;
        }
      }
      // A value class over a fixed-length array (#sec-value-classes) declares no field: its
      // default is its base's, each element the default of the element type, as an instance
      // of the class. The field-wise rule below made an ordinary object with no element.
      const arrayBase = (ctorValue as unknown as { ValueArrayBase?: TypeRecord | null } | undefined)?.ValueArrayBase;
      if (arrayBase) {
        const elements = Q(yield* DefaultValueOf(arrayBase));
        const classPrototype = (ctorValue as unknown as { properties?: Map<unknown, { Value?: Value }> })
          .properties?.get(Value('prototype'))?.Value;
        if (elements instanceof ObjectValue && classPrototype instanceof ObjectValue) {
          X(elements.SetPrototypeOf(classPrototype));
          RecordClassConstructors(elements, ctorValue);
          InstallValueClassPrivateMethods(elements);
        }
        return elements;
      }
      const constructor = ctorValue as unknown as {
        Fields?: readonly { Name?: unknown, TypeObject?: { TypeRecord?: TypeRecord } }[],
        prototypeForDefault?: unknown,
      } | undefined;
      if (!constructor || !Array.isArray(constructor.Fields)) {
        return undefined;
      }
      // #sec-typed-classes: "A typed class is a VALUE TYPE CLASS when every one
      // of its fields has a type that is a value type", and the field-wise rule
      // above is gated on _t_ denoting one. The gate was missing: any class
      // whose fields all happened to have defaults got an instance, so `class
      // Node { next: Node | null; v: uint8 }` - the linked-list node the same
      // clause uses as its example of a class that is NOT one - answered a
      // zero-filled instance for `let n: Node;`.
      //
      // The clause names the disqualifying form itself: "A field that closes
      // such a cycle is written `T | null`, WHICH IS A REFERENCE." So a field
      // whose type is a nullable union of a non-value member is a reference
      // position and its class is not a value type class, whatever defaults its
      // other fields have. The author's remedy is an initializer, or `Node |
      // null` at the binding, which has `null` for its default and says what it
      // means.
      //
      // Value-type-ness is NOT read off the layout here. A nullable union is
      // given a layout by LayoutOf (the reference slot a class holding one
      // needs), so a layout test would admit exactly the case this refuses.
      //
      // Deliberately narrow: an ~object~, ~function~, or dynamic-array field is
      // arguably a reference position too, but the clause states only this form,
      // and an instance of a value type class "REMAINS AN OBJECT" - so being an
      // Object does not by itself disqualify a field's type. The wider question
      // is recorded rather than guessed at here.
      // Only a field whose nullable union is a REFERENCE disqualifies the class
      // from having a zero. This refused EVERY class holding a nullable-union
      // field, on the rule that `T | null` "is a reference" - which was true
      // while the optional was the indirection and is not now that it is laid
      // out inline (#sec-optional-values). A class of optional value-class
      // fields has a zero, every discriminant of it reading *null*, and without
      // this `[1024].<Node>` would not allocate for exactly the pools the
      // optional was made cheap for.
      const referenceField = constructor.Fields.find((f) => {
        const r = f.TypeObject?.TypeRecord;
        if (!r || r.Kind !== 'union') {
          return false;
        }
        const members = (r as { Members: readonly TypeRecord[] }).Members;
        const nullish = (m: TypeRecord) => (m.Kind === 'void')
          || (m.Kind === 'primitive' && ((m as { Name?: string }).Name === 'null' || (m as { Name?: string }).Name === 'undefined'))
          || (m.Kind === 'literal' && (m as { Value?: Value }).Value === Value.null);
        if (!(members.some(nullish) && members.some((m) => !nullish(m)))) {
          return false;
        }
        const payload = members.find((m) => !nullish(m))!;
        // A payload is a REFERENCE when it is a reference class or has no inline
        // layout of its own. Testing `Kind !== 'nominal'` instead disqualified a
        // PARAMETERIZED payload, so a class of `NodeIndex | null` fields had no
        // zero and `[1024].<Node>` would not allocate - the pool the declared
        // niche exists to make cheap.
        return IsReferenceClass(payload) || LayoutOf(payload) === null;
      });
      if (referenceField !== undefined) {
        return undefined;
      }
      const proto = (constructor as unknown as { properties?: Map<unknown, { Value?: Value }> })
        .properties?.get(Value('prototype'))?.Value;
      const instance = OrdinaryObjectCreate(proto instanceof ObjectValue ? proto : Value.null);
      const typed = new Map<unknown, { TypeRecord: TypeRecord }>();
      // A field type mentioning a type PARAMETER is substituted with this
      // application's arguments before its default is taken.
      //
      // `G.<4>`'s field `b: [N].<uint8>` is read from the DECLARATION, where the
      // extent is still `N` - a Type Record rather than a number - so the array
      // had no default and the class inherited none. The layout path already
      // recomputes per application for exactly this reason; this arm read the
      // declaration's fields directly and did not.
      const applied = (t as { Arguments?: readonly (TypeRecord | number)[] }).Arguments ?? [];
      const declaration = (t as { Declaration?: unknown }).Declaration;
      // INHERITED FIELDS TOO. `Constructor.Fields` is built from "each
      // ClassElement of elements" - this class's own body - so for a subclass it
      // holds only what the subclass declared. The LAYOUT holds the base's
      // fields as well, and so does the value-type copy that walks it, and the
      // two disagreed: the default instance of `class B extends A` defined `y`
      // and left `x` absent, the copy then read *undefined* for `x`, and
      // `DefineOwnProperty` refused it with "undefined is not assignable to
      // uint32" - an internal assertion, so `[4].<B>` aborted the engine rather
      // than reporting anything.
      //
      // Walked base-first, so a field the subclass redeclares wins, which is the
      // order the layout uses.
      // The ENGINE's [[Prototype]], not JavaScript's: a subclass constructor's
      // [[Prototype]] is its superclass constructor, and `Object.getPrototypeOf`
      // reads the host object's prototype instead, which finds nothing.
      const chain: { Fields?: readonly unknown[] }[] = [];
      for (let c: unknown = constructor; c !== undefined && c !== null;) {
        const asCtor = c as { Fields?: readonly unknown[] };
        if (!Array.isArray(asCtor.Fields)) {
          break;
        }
        chain.unshift(asCtor);
        c = OrdinaryGetPrototypeOf(c as never) as unknown;
      }
      // The instance is its class's, though no constructor ran: recorded so
      // that what recognises an instance of a typed class recognises a default
      // (RecordClassConstructors).
      RecordClassConstructors(instance, constructor);
      InstallValueClassPrivateMethods(instance);
      // A field the class declares `readonly` is `readonly` in a default too,
      // recorded with the constructor that declares it, as
      // InitializeInstanceElements records it for an instance a constructor
      // builds (#sec-typed-classes: "Every other assignment is a type error...
      // through reflection is a *TypeError*"). No constructor ran, so the
      // record was never made, and a default's `readonly` field was written by
      // any store the checking pass did not see: `let d: B; u.k = 9` through a
      // name typed `any`, and `Reflect.set`.
      const declaredReadonly = new Map<unknown, unknown>();
      const allFields = chain.flatMap((c) => ((c.Fields ?? []) as typeof constructor.Fields).map((field) => ({ field, declaring: c })));
      for (const { field, declaring } of allFields) {
        let record = field.TypeObject?.TypeRecord;
        if (record && applied.length > 0 && declaration !== undefined) {
          record = CanonicalizeType(SubstituteTypeArguments(record, declaration, applied));
        }
        if (!record) {
          // An untyped field has no declared default to fill.
          return undefined;
        }
        const value = Q(yield* DefaultValueOf(record));
        if (value === undefined) {
          return undefined;
        }
        // A field with a computed SYMBOL key is a property, defaulted as one.
        // It fell to the private arm below, which gave the instance a private
        // element under the symbol and no property: `d[Symbol.dispose]` on a
        // default read *undefined*.
        if (field.Name instanceof SymbolValue) {
          X(CreateDataPropertyOrThrow(instance, field.Name, value));
          typed.set(field.Name, { TypeRecord: record });
          if ((field as { Readonly?: boolean }).Readonly === true) {
            declaredReadonly.set(field.Name, declaring);
          }
          continue;
        }
        const name = field.Name as { stringValue?: () => string } | undefined;
        if (typeof name?.stringValue === 'function') {
          X(CreateDataPropertyOrThrow(instance, Value(name.stringValue()), value));
          typed.set(name.stringValue(), { TypeRecord: record });
          if ((field as { Readonly?: boolean }).Readonly === true) {
            declaredReadonly.set(name.stringValue(), declaring);
          }
          continue;
        }
        // A PRIVATE field is filled too. Its [[Name]] is a Private Name rather
        // than a String, and the guard above used to test `stringValue` and
        // return ~none~ for anything without one - so a single `#x: uint8` gave
        // its whole class no default, and `class P { #x: uint8 = 0; }` could not
        // be declared without an initializer.
        //
        // This is the conflation ClassDefinitionEvaluation already records making
        // and fixing for the LAYOUT: a private typed field "used to be the same
        // branch as an untyped one - so a single `#x: uint8` gave its whole class
        // no layout", against the README's "Private fields participate in the
        // memory layout EXACTLY AS PUBLIC FIELDS DO". Only the absence of a TYPE
        // disqualifies, which is why the type check above now stands alone.
        if (field.Name !== undefined) {
          Q(yield* PrivateFieldAdd(instance, field.Name as PrivateName, value));
          continue;
        }
        return undefined;
      }
      // The instance carries its field types, so a store into a defaulted
      // instance is checked exactly as one into a constructed instance is.
      (instance as { TypedProperties?: Map<unknown, { TypeRecord: TypeRecord }> }).TypedProperties = typed;
      if (declaredReadonly.size > 0) {
        (instance as { ReadonlyFields?: Map<unknown, unknown> }).ReadonlyFields = declaredReadonly;
      }
      // Sealed as a constructed instance is.
      if ((constructor as { SealInstances?: boolean }).SealInstances) {
        Q(yield* SetIntegrityLevel(instance, 'sealed'));
      } else {
        X(instance.PreventExtensions());
      }
      return instance;
    }
    default:
      // object, function, tuple, intersection, parameterized, reference: no
      // default is materialized here, so a binding of such a type without an
      // initializer is a type error rather than silently undefined.
      return undefined;
  }
}

/**
 * proposal-runtime-types (dependentrecordtypes.md): a `where` clause is a
 * predicate over a value, evaluated at a typed boundary with `this` bound to the
 * value. The design describes the predicate as a function value, and it is
 * realized as one here: the predicate expression becomes the body of a
 * non-lexical-this function, so calling that function with the value as the
 * this-argument evaluates the predicate against the value. This reuses the same
 * machinery a class field initializer uses to evaluate an expression with `this`
 * bound to the instance.
 */
/** The scopes the pre-evaluation binds type parameters into by name, a value generic among them. */
export const typeParameterBindingScopes = new WeakSet<object>();

/** The `match` expressions written as a refinement predicate, which answer `false` where no clause matches. */
export const implicitFalseDefaultMatches = new WeakSet<object>();

function* EvaluatePredicateExpression(expression: ParseNode.AssignmentExpressionOrHigher, value: Value): PlainEvaluator<Value> {
  const scope = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  const privateScope = surroundingAgent.runningExecutionContext.PrivateEnvironment;
  const fn = X(OrdinaryFunctionCreate(
    surroundingAgent.intrinsic('%Function.prototype%'),
    '',
    [] as unknown as ParseNode.FormalParameters,
    expression as unknown as ParseNode.AsyncConciseBody,
    'non-lexical-this',
    scope,
    privateScope,
  ));
  // Evaluating an expression body asserts a class-field initializer name is
  // present. A dummy satisfies it; it is read only when the body is an anonymous
  // function definition, which a boolean predicate is not.
  (fn as { ClassFieldInitializerName: Value }).ClassFieldInitializerName = Value('');
  // #sec-where-clauses: the predicate reads the tested value itself as
  // `this`, never a boxed copy, whatever the strictness of the code around it.
  (fn as unknown as { ThisMode: string }).ThisMode = 'strict';
  (fn as unknown as { Strict: boolean }).Strict = true;
  return Q(yield* EvaluateWithTypeBudget('a refinement predicate', Call(fn, value, [])));
}

/**
 * A `RefinementPredicate` is either a boolean expression or an
 * `if (test) { ... } else { ... }` over further predicates. The conditional is
 * control flow: its test selects the branch to check, and an `if` with no `else`
 * imposes no constraint when the test is false.
 */
export function* EvaluateRefinementPredicate(predicate: ParseNode.RefinementPredicate, value: Value): PlainEvaluator<boolean> {
  if (predicate.type === 'ConditionalRefinement') {
    const testResult = Q(yield* EvaluatePredicateExpression(predicate.Test, value));
    const testHolds = ToBoolean(testResult) === Value.true;
    if (testHolds) {
      return Q(yield* EvaluateRefinementPredicate(predicate.Consequent, value));
    }
    if (predicate.Alternate) {
      return Q(yield* EvaluateRefinementPredicate(predicate.Alternate, value));
    }
    return true;
  }
  // #sec-where-clauses: a `match` in this position carries an implicit
  // `default: false;`, so a value no clause matches is not of the type.
  let core = predicate as ParseNode;
  while (core.type === 'ParenthesizedExpression') core = (core as unknown as { Expression: ParseNode }).Expression;
  if (core.type === 'MatchExpression') implicitFalseDefaultMatches.add(core);
  const result = Q(yield* EvaluatePredicateExpression(predicate, value));
  return ToBoolean(result) === Value.true;
}

/** Source predicates capture declaration activation, private environment and
 * generic arguments. Re-resolving one application reuses its callback; another
 * activation or argument list gets its own identity. No callback is evaluated
 * while the type is being constructed. */
const sourceWhereCache = new WeakMap<EnvironmentRecord, Map<ParseNode.WhereClause, {
  frame: ReadonlyMap<string, TypeRecord>, predicate: ObjectValue,
}[]>>();
const sourceWhereOrigins = new WeakMap<ObjectValue, {
  clause: ParseNode.WhereClause, bindings: ReadonlyMap<string, TypeRecord>,
}>();
/** Private source provenance for static projection. Ordinary builder callbacks
 * remain opaque, and this evidence never participates in type identity. */
export function SourceWhereOrigin(predicate: unknown) {
  return predicate instanceof ObjectValue ? sourceWhereOrigins.get(predicate) : undefined;
}
export function* SourceWhereType(base: TypeRecord, clauses: readonly ParseNode.WhereClause[],
  identityEnvironment: EnvironmentRecord = surroundingAgent.runningExecutionContext.LexicalEnvironment): PlainEvaluator<TypeRecord> {
  const context = surroundingAgent.runningExecutionContext;
  const environment = context.LexicalEnvironment;
  const privateEnvironment = context.PrivateEnvironment;
  const frame = new Map(currentTypeParameterFrame());
  let cache = sourceWhereCache.get(identityEnvironment);
  if (!cache) {
    cache = new Map(); sourceWhereCache.set(identityEnvironment, cache);
  }
  for (const clause of clauses) {
    const entries = cache.get(clause) ?? [];
    let predicate = entries.find((entry) => entry.frame.size === frame.size
      && [...frame].every(([name, record]) => entry.frame.has(name) && SameType(entry.frame.get(name)!, record)))?.predicate;
    if (!predicate) {
      predicate = X(CreateBuiltinFunction(function* ([candidate = Value.undefined]): ValueEvaluator {
        const running = surroundingAgent.runningExecutionContext;
        const savedEnvironment = running.LexicalEnvironment;
        const savedPrivate = running.PrivateEnvironment;
        const savedFrames = typeParameterFrames.splice(0);
        running.LexicalEnvironment = environment;
        running.PrivateEnvironment = privateEnvironment;
        pushTypeParameterFrame(new Map(frame));
        try {
          const holds = Q(yield* EvaluateRefinementPredicate(clause.RefinementPredicate, candidate));
          return holds ? Value.true : Value.false;
        } finally {
          running.LexicalEnvironment = savedEnvironment;
          running.PrivateEnvironment = savedPrivate;
          typeParameterFrames.splice(0, typeParameterFrames.length, ...savedFrames);
        }
      }, 1, Value('where'), [], context.Realm));
      const invalid = RegisterSourceWherePredicate(predicate, clause, environment, context.Realm);
      if (invalid) return invalid;
      sourceWhereOrigins.set(predicate, { clause, bindings: frame });
      entries.push({ frame, predicate });
      cache.set(clause, entries);
    } else {
      Q(yield* AdmitWherePredicate(predicate));
    }
    base = { Kind: 'parameterized', Base: base, Metadata: Object.freeze({ where: predicate }) };
  }
  return base;
}

type NamedType = Extract<TypeRecord, { Kind: 'nominal' }>;
/** What the declaration of an alias is in an environment, or where the alias was imported from. */
const publishedAlias = (declaration: ParseNode.TypeAliasDeclaration, environment: EnvironmentRecord): TypeRecord | undefined => {
  const published = resolvedDeclaration(environment, declaration);
  if (published) return published;
  const home = declarationModuleEnvironment(environment, declaration);
  return home && resolvedDeclaration(home, declaration);
};
/**
 * The type that a refinement named by its alias has in an environment. The
 * checker knows it by the alias alone. A declaration that mentions it there has
 * made its predicates already, so this finds them and evaluates nothing.
 * Undefined is an application that nothing has evaluated yet.
 */
export function EvaluatedRefinement(type: NamedType, environment: EnvironmentRecord,
  instantiate: (base: TypeRecord) => TypeRecord): TypeRecord | undefined {
  const declaration = type.Declaration as ParseNode.TypeAliasDeclaration;
  const published = publishedAlias(declaration, environment);
  if (!declaration.TypeParameters) return published;
  const made = sourceWhereCache.get(GenericAliasContextOf(published)?.Environment ?? environment);
  const parameters = declaration.TypeParameters.TypeParameterList;
  let refined = instantiate(RefinedBaseOf(type)!);
  for (const clause of declaration.WhereClauses!.filter((each) => mentionsThis([each]))) {
    const entry = made?.get(clause)?.find(({ frame }) => parameters.every((parameter, i) => {
      const bound = frame.get(parameter.BindingIdentifier.name);
      const argument = type.Arguments[i];
      if (!bound || argument === undefined) return false;
      const value = numericArgumentValue(argument);
      return value === undefined ? typeof argument !== 'number' && SameType(instantiate(argument), bound) : String(value) === String(numericArgumentValue(bound));
    }));
    if (!entry) return undefined;
    refined = { Kind: 'parameterized', Base: refined, Metadata: Object.freeze({ where: entry.predicate }) };
  }
  return refined;
}
/** Evaluate such an application, as a declaration that mentions it does. */
export function* EvaluateRefinementApplication(type: NamedType, environment: EnvironmentRecord): PlainEvaluator<TypeRecord> {
  const declaration = type.Declaration as ParseNode.TypeAliasDeclaration;
  return yield* InstantiateGenericAlias(declaration, type.Arguments.map((argument) => typeof argument === 'number'
    ? { Kind: 'literal', Value: Value(argument), Base: makePrimitive('number') } as TypeRecord : argument), publishedAlias(declaration, environment));
}

/**
 * A dependent record type holds when every `where` clause's predicate holds of
 * the value. Multiple clauses compose as a conjunction.
 */
export function* EvaluateWhereClauses(value: Value, whereClauses: readonly ParseNode.WhereClause[]): PlainEvaluator<boolean> {
  for (const clause of whereClauses) {
    const holds = Q(yield* EvaluateRefinementPredicate(clause.RefinementPredicate, value));
    if (!holds) {
      return false;
    }
  }
  return true;
}

/**
 * A structure with a declaration's type parameters replaced by an application's
 * arguments, positionally.
 *
 * A structure that mentions no parameter is returned UNCHANGED, so an interface
 * with an unused parameter still admits every application - the case a rule
 * phrased as "the argument must match" gets backwards.
 */
export function SubstituteTypeArguments(
  structure: TypeRecord,
  declaration: unknown,
  args: readonly (TypeRecord | number)[] | undefined,
): TypeRecord {
  const params = (declaration as { TypeParameters?: { TypeParameterList?: readonly ParseNode[] } } | undefined)
    ?.TypeParameters?.TypeParameterList;
  if (!params || params.length === 0 || !args || args.length === 0) {
    return structure;
  }
  const byName = new Map<string, TypeRecord>();
  for (let i = 0; i < params.length && i < args.length; i += 1) {
    const name = (params[i] as { BindingIdentifier?: { name?: string } })?.BindingIdentifier?.name;
    const arg = args[i];
    if (typeof name === 'string' && arg && typeof arg === 'object') {
      byName.set(name, arg as TypeRecord);
    }
  }
  if (byName.size === 0) {
    return structure;
  }
  // A visited map, because a generic interface may be recursive -
  // `interface Rec<T> { x: T; next: Rec.<T> | null; }` parses today - and the
  // walk would otherwise not terminate. CanonicalizeType carries one for the
  // same hazard.
  const seen = new Map<TypeRecord, TypeRecord>();
  const walk = (r: TypeRecord): TypeRecord => {
    if (!r || typeof r !== 'object') {
      return r;
    }
    const already = seen.get(r);
    if (already !== undefined) {
      return already;
    }
    if (r.Kind === 'parameter') {
      return substituteFreeTypeParameters(r, byName, params as readonly ParseNode.TypeParameter[])!;
    }
    // A DEFERRED operator - `keyof T`, `T[K]` - waits on the parameters it
    // names, and this walk had no arm for it: an interface instantiated at `P`
    // substituted `t: T` to `t: P` and left `k: keyof T` as written, so a
    // literal adopting that shape and the target it was checked against named
    // different types for one parameter. `substituteTypeParameters` already
    // substitutes into a deferred record's operands and evaluates once they
    // close; this walk hands the record to it.
    if (r.Kind === 'deferred') {
      return substituteFreeTypeParameters(r, byName, params as readonly ParseNode.TypeParameter[])!;
    }
    if (r.Kind === 'primitive' && r.Name === 'Composite' && mentionsTypeParameter(r)) {
      const out = { ...r };
      seen.set(r, out);
      Object.assign(out, builtinTypeRecord(r.Name, r.Arguments.map((a) => typeof a === 'number' ? a : walk(a))));
      return out;
    }
    // The width of `uint.<N>` and the lanes of `vector.<T, N>`.
    if (r.Kind === 'primitive' && mentionsTypeParameter(r)) return substituteFreeTypeParameters(r, byName, params as readonly ParseNode.TypeParameter[])!;
    if (r.Kind === 'reference' || r.Kind === 'shared') {
      if (!mentionsTypeParameter(r)) return r;
      const out = { ...r };
      seen.set(r, out);
      out.Target = walk(r.Target);
      return out;
    }
    if (r.Kind === 'object') {
      const out = { Kind: 'object', Properties: r.Properties, IndexSignatures: r.IndexSignatures } as TypeRecord;
      seen.set(r, out);
      if (r.Call) Object.assign(out, { Call: walk(r.Call) });
      if (r.ConstructFamilies) Object.assign(out, { ConstructFamilies: r.ConstructFamilies.map(walk) });
      if (r.Construct) Object.assign(out, { Construct: walk(r.Construct) });
      (out as { Properties: unknown }).Properties = r.Properties.map((prop) => {
        const type = walk(prop.type);
        const initial = IntegerDefaultValue(prop.InitializerNode, type);
        return { ...prop, type, ...(initial ? { initial } : {}),
          ...(prop.writeType ? { writeType: walk(prop.writeType) } : {}),
          ...(prop.declared ? { declared: { ...prop.declared, type: walk(prop.declared.type) } } : {}) };
      });
      // [[IndexSignatures]] was copied VERBATIM beside a [[Properties]] that is
      // walked, so a NOMINAL target kept its parameter:
      // `interface Box<T> { [k: string]: T }` at `Box.<uint8>` was satisfied by
      // nothing, an exact `{ [k: string]: uint8 }` source included.
      //
      // The ALIAS spelling reaches `substituteTypeParameters` in `check.mts`
      // instead, which had no signature arm at all - two walks, the same gap,
      // and both needed. The KEY is walked as well as the value, since
      // `{ [k: K]: V }` may parameterise either.
      (out as { IndexSignatures: unknown }).IndexSignatures = r.IndexSignatures.map((ix) => ({
        ...ix,
        Key: walk(ix.Key as TypeRecord),
        Value: walk(ix.Value as TypeRecord),
      }));
      return out;
    }
    // Interface/class application substitutes only a method's free inputs.
    // Use the shared signature walk so its effective constraints, receiver,
    // published result and repeated parameter records agree with its fields.
    if (r.Kind === 'function') {
      const out = substituteFreeTypeParameters(r, byName, params as readonly ParseNode.TypeParameter[])!;
      seen.set(r, out);
      return out;
    }
    if (r.Kind === 'tuple') {
      // Carry pending defaults through a generic interface, including
      // tuples nested in a member's type. Never mutate the open template.
      const out = { ...r };
      seen.set(r, out);
      out.Elements = r.Elements.map((el) => {
        const Type = walk(el.Type);
        const Initial = IntegerDefaultValue(el.InitializerNode, Type) ?? el.Initial;
        return { ...el, Type, Initial };
      });
      if (r.declared) out.declared = walk(r.declared);
      return out;
    }
    // An ARRAY's element, and its EXTENT where that is a Type Record.
    //
    // This walk dispatches on [[Kind]] and had five arms - parameter, object,
    // function, tuple, union/intersection - where `substituteTypeParameters` in
    // `check.mts` dispatches on FIELDS. A kind with no arm here reaches
    // `return r` at the tail and comes back UNSUBSTITUTED, in silence, which is
    // why `interface B<T> { n: [].<T> }` was satisfied by nothing while the
    // ALIAS spelling of the same thing worked.
    //
    // [[Extent]] is "a non-negative integer or ~dynamic~" per #sec-types-and-type-objects
    // and may also be a Type Record for a VALUE parameter, which the alias
    // walk already reads that way - so it is walked rather than assumed numeric.
    if (r.Kind === 'array') {
      const out = { ...r } as TypeRecord;
      seen.set(r, out);
      const withArray = r as unknown as { Element?: TypeRecord, Extent?: number | 'dynamic' | TypeRecord };
      if (withArray.Element) {
        (out as unknown as { Element: unknown }).Element = walk(withArray.Element);
      }
      if (withArray.Extent && typeof withArray.Extent === 'object') {
        (out as unknown as { Extent: unknown }).Extent = CanonicalWidthArgument(walk(withArray.Extent as TypeRecord));
      }
      if (r.declared) (out as unknown as { declared: unknown }).declared = walk(r.declared);
      return out;
    }
    // A nested NOMINAL's arguments. `Outer<T>` carrying `Inner.<T>` is
    // ordinary generic code and was refused, while `Inner.<uint8>` - a CONCRETE
    // argument, needing no substitution - passed. That difference is what says
    // this is [[Arguments]].
    //
    // [[Structure]] is NOT walked: it is populated from the declaration rather
    // than rewritten in place, and the reading side is handled separately.
    if (r.Kind === 'nominal') {
      const withArguments = r as unknown as { Arguments?: readonly (TypeRecord | number)[] };
      if (withArguments.Arguments && withArguments.Arguments.length > 0) {
        const out = { ...r } as TypeRecord;
        seen.set(r, out);
        const substitutedArguments = withArguments.Arguments.map((a) => (typeof a === 'number'
          ? a
          : walk(a as TypeRecord)));
        (out as unknown as { Arguments: unknown }).Arguments = substitutedArguments;
        // Substituted arguments name a DIFFERENT specialization than the
        // one whose [[Constructor]] this record carried (`Box.<T>`'s is not
        // `Box.<uint8>`'s); the slot is dropped and re-resolved where the
        // record is used, rather than pointing `Box.<uint8>` at `Box.<T>`'s
        // constructor.
        if ('Constructor' in (out as object) && substitutedArguments.some((a, i) => a !== withArguments.Arguments![i])) {
          delete (out as unknown as { Constructor?: unknown }).Constructor;
        }
        return out;
      }
    }
    if (r.Kind === 'union' || r.Kind === 'intersection') {
      const out = { Kind: r.Kind, Members: r.Members } as TypeRecord;
      seen.set(r, out);
      (out as { Members: unknown }).Members = r.Members.map((m) => walk(m as TypeRecord));
      return out;
    }
    return r;
  };
  return walk(structure);
}

/** Complete captured, closed bounds for the callable comparison that needs them. */
export function* CompleteCallableConstraints(type: TypeRecord, runtimeEnvironment = false): PlainEvaluator<TypeRecord> {
  if (type.Kind !== 'function' || !type.Signatures.some((signature) =>
    signature.TypeParameters?.some((parameter) => parameter.ConstraintNode
      && (!parameter.Constraint || parameter.Constraint.Kind === 'deferred')))) return type;
  // The relation itself stays pure. A comparison may require a captured bound
  // whose source description was deferred while the producer was generic.
  // Reuse the declaration-aware preparation path; it refuses inputs that still
  // need an own parameter or unavailable runtime value. Do not bind defaults,
  // enter the producer's body, or write a result onto its shared declaration.
  const Signatures: SignatureRecord[] = [];
  BeginTypeEvaluation();
  try {
    for (const signature of type.Signatures) {
      const parameters = signature.TypeParameters;
      if (!parameters) {
        Signatures.push(signature);
        continue;
      }
      const TypeParameters: TypeParameterRecord[] = [];
      for (const parameter of parameters) {
        let Constraint = parameter.Constraint;
        if (parameter.ConstraintNode && (!Constraint || Constraint.Kind === 'deferred')) {
          const complete = () => EvaluateGenericSource({ node: parameter.ConstraintNode!,
            parameters, bindings: new Map(), captures: parameter.Captures }, runtimeEnvironment || !!parameter.SourceContext);
          let completed: TypeRecord | undefined;
          const sourceContext = TypeParameterSourceContext(parameter);
          if (sourceContext) {
            completed = Q(yield* InCapturedTypeContext(sourceContext, complete));
          } else {
            completed = Q(yield* complete());
          }
          if (completed) Constraint = completed;
        }
        TypeParameters.push({ ...parameter, Constraint });
      }
      Signatures.push({ ...signature, TypeParameters });
    }
    return { ...type, Signatures };
  } finally {
    EndTypeEvaluation();
  }
}

/** A data read and the ordinary lookup path which actually supplied it.
 * Path includes the receiver and ends at the supplying data holder. */
export type OrdinaryDataObservation = { path: readonly ObjectValue[], value: Value };

/** Successful structural membership can supply boundary-owned storage evidence.
 * Pure membership callers omit the collector and never acquire contracts. */
export type StructuralStorageAdmission = {
  kind: 'property' | 'element',
  object: ObjectValue, key: string | SymbolValue, type: TypeRecord,
  value: Value, admittedType: TypeRecord, construction?: TupleDefaultConstruction,
  defaultCheck?: boolean, optional?: boolean, descendants?: readonly StructuralStorageAdmission[],
  /** An indexed own getter can replace or remove itself during Get. */
  indexedAccessor?: Descriptor,
  /** Present only for a proven ordinary data read, never an accessor/Proxy. */
  data?: OrdinaryDataObservation,
} | {
  kind: 'object', object: ObjectValue, type: TypeRecord & { Kind: 'object' },
} | {
  kind: 'array', object: ObjectValue, element: TypeRecord, extent: number | 'dynamic',
} | {
  kind: 'tuple', object: ObjectValue, shape: TupleStorageShape, scalarRest?: ScalarRestPattern,
} | {
  kind: 'sequence', object: ObjectValue, length: number,
  positions: readonly { own: boolean, value: Value }[],
};

/**
 * The applications of generic nominals a walk over substituted structures has
 * entered. Substitution builds a new record for a member's type at every step,
 * so the identity of a record never closes `interface Rec<T> { next: Rec.<T> |
 * null }`: the walk has to know the application, its declaration and arguments.
 */
type EnteredApplications = Map<unknown, (readonly (TypeRecord | number)[])[]>;

/** How many applications of one declaration such a walk enters before it answers without looking further. */
const ENTERED_APPLICATION_LIMIT = 8;

/**
 * ~seen~ for an application already entered, ~deep~ for one past the limit -
 * a member that applies its declaration to a growing argument,
 * `deeper: G.<[].<T>> | null`, names a new application at every step - and
 * ~new~ otherwise, having recorded it.
 */
function enterApplication(t: TypeRecord & { Kind: 'nominal' }, entered: EnteredApplications): 'new' | 'seen' | 'deep' {
  const key = t.Declaration ?? t;
  const lists = entered.get(key) ?? [];
  const same = (a: TypeRecord | number, b: TypeRecord | number | undefined) => a === b
    || (typeof a === 'object' && typeof b === 'object' && SameType(a, b));
  if (lists.some((args) => args.length === t.Arguments.length && args.every((a, i) => same(a, t.Arguments[i])))) return 'seen';
  if (lists.length >= ENTERED_APPLICATION_LIMIT) return 'deep';
  lists.push(t.Arguments);
  entered.set(key, lists);
  return 'new';
}

/** A backing contract can prove membership without proving materialization. */
export function MayRequireCallableMaterialization(source: TypeRecord, target: TypeRecord): boolean {
  function contains(t: TypeRecord, generic: boolean, seen = new Set<TypeRecord>(), entered: EnteredApplications = new Map()): boolean {
    if (seen.has(t)) return false;
    seen.add(t);
    switch (t.Kind) {
      case 'any': case 'parameter': case 'deferred': return generic;
      case 'function': return t.Signatures.some((s) => generic ? Boolean(s.TypeParameters?.length || (s as { Untyped?: boolean }).Untyped) : !s.TypeParameters?.length);
      case 'union': case 'intersection': return t.Members.some((m) => contains(m, generic, seen, entered));
      case 'object': return t.Properties.some((p) => contains(p.type, generic, seen, entered))
        || t.IndexSignatures.some((i) => contains(i.Value, generic, seen, entered));
      case 'array': return contains(t.Element, generic, seen, entered);
      case 'tuple': return t.Elements.some((e) => contains(e.Type, generic, seen, entered));
      case 'nominal': {
        if (t.Structure === undefined) return false;
        // An application met again adds nothing, and one past the limit is
        // answered as what cannot be ruled out.
        const state = enterApplication(t, entered);
        if (state !== 'new') return state === 'deep';
        return contains(SubstituteTypeArguments(t.Structure, t.Declaration, t.Arguments), generic, seen, entered);
      }
      case 'shared': return contains(t.Target, generic, seen, entered);
      case 'parameterized': return contains(t.Base, generic, seen, entered);
      default: return false;
    }
  }
  return contains(source, true) && contains(target, false);
}

/** A type-only backing proof cannot establish that an optional tuple tail is
 * currently supplied. Keep these receiving boundaries available at runtime. */
export function MayRequireTupleDefaults(t: TypeRecord, seen = new Set<TypeRecord>(), entered: EnteredApplications = new Map()): boolean {
  if (seen.has(t)) return false;
  seen.add(t);
  switch (t.Kind) {
    case 'tuple': return t.Elements.some((e) => e.Initial !== 'none' || e.DeclaredDefault || MayRequireTupleDefaults(e.Type, seen, entered));
    case 'array': return MayRequireTupleDefaults(t.Element, seen, entered);
    case 'object': return t.Properties.some((p) => MayRequireTupleDefaults(p.type, seen, entered))
      || t.IndexSignatures.some((p) => MayRequireTupleDefaults(p.Value, seen, entered));
    case 'union': case 'intersection': return t.Members.some((m) => MayRequireTupleDefaults(m, seen, entered));
    case 'shared': return MayRequireTupleDefaults(t.Target, seen, entered);
    case 'nominal': {
      if (t.Structure === undefined) return false;
      // `let r: Rec.<uint8> | null = null` for a recursive generic interface
      // never returned from here: each step substituted a new record for
      // `next`, which the set of records above had not seen, until the host
      // stack was exhausted. An application met again adds nothing, and one
      // past the limit keeps the boundary, which is the answer that assumes
      // nothing.
      const state = enterApplication(t, entered);
      if (state !== 'new') return state === 'deep';
      return MayRequireTupleDefaults(SubstituteTypeArguments(t.Structure, t.Declaration, t.Arguments), seen, entered);
    }
    default: return false;
  }
}

/** Receiving operations retain a choice for this value, never its children. */
export type TupleDefaultConstruction = {
  plans: readonly { object: ObjectValue, type: TypeRecord & { Kind: 'tuple' }, length: number, values: readonly Value[] }[],
  storage: readonly StructuralStorageAdmission[],
};
export type UnionMemberAdmission = { member?: TypeRecord, construction?: TupleDefaultConstruction };

// A repeated input alone says nothing about a different contract. Keep
// ancestors only, so siblings and reentrant checks have independent proofs.
export interface StructuralPath {
  readonly value: ObjectValue;
  readonly type: TypeRecord;
  readonly parent?: StructuralPath;
}

export function OnStructuralPath(value: ObjectValue, type: TypeRecord, path?: StructuralPath): boolean {
  for (let p = path; p; p = p.parent) {
    if (p.value === value && (p.type === type || SameTypeStructural(p.type, type))) return true;
  }
  return false;
}

/** Input observations survive failed membership, but establish no admission,
 * backing or reference authority. One receiving operation owns this graph. */
type StructuralInput = { value: Value, data?: OrdinaryDataObservation, accessor?: Descriptor };
export type StructuralValueObservations = Map<ObjectValue, Map<string | SymbolValue, StructuralInput>> & { checked?: StructuralPath, explicit?: StructuralPath };

export function* ObserveStructuralValue(object: ObjectValue, key: PropertyKeyValue,
  observations?: StructuralValueObservations): PlainEvaluator<StructuralInput> {
  const name = key instanceof JSStringValue ? key.stringValue() : key;
  const retained = observations?.get(object)?.get(name);
  if (retained) {
    if (retained.data && !OrdinaryDataObservationValid(retained.data, key)) {
      return Throw.TypeError('structural data changed after its receiving observation');
    }
    return retained;
  }
  const before = ordinaryDataObservation(object, key);
  const own = !before && isOrdinaryObject(object) ? object.properties.get(key) : undefined;
  const value = Q(yield* Get(object, key));
  const entry = { value, data: before && SameValue(before.value, value) ? before : undefined,
    accessor: own && !IsDataDescriptor(own) ? own : undefined };
  if (observations) {
    let entries = observations.get(object);
    if (!entries) observations.set(object, entries = new Map());
    entries.set(name, entry);
  }
  return entry;
}

/** Only this operation's verified data write advances its input observation.
 * A setter/Proxy result must be observed afresh during final validation. */
export function AdvanceStructuralValue(object: ObjectValue, key: PropertyKeyValue, value: Value,
  observations?: StructuralValueObservations): ThrowCompletion | undefined {
  const name = key instanceof JSStringValue ? key.stringValue() : key;
  const entries = observations?.get(object);
  const old = entries?.get(name);
  if (!old) return undefined;
  if (old.data) {
    if (old.data.path.length > 1 && !OrdinaryDataObservationValid(old.data, key, true)) {
      return Throw.TypeError('inherited data changed during structural conversion');
    }
    const data = ordinaryDataObservation(object, key);
    if (!data || data.path.length !== 1 || !SameValue(data.value, value)) {
      return Throw.TypeError('structural conversion did not publish its expected data value');
    }
    entries!.set(name, { value, data });
  } else entries!.delete(name);
  return undefined;
}

/** Reads belong to one receiving operation, independently of whether its
 * membership attempt succeeds. They establish no backing or liveness fact. */
export type SequenceObservation = {
  object: ObjectValue,
  length?: Value,
  conversionLength?: number,
  elements: Map<number, { own: boolean, value: Value }>,
  children?: Map<number | string | SymbolValue | symbol, SequenceObservation>,
  completion?: boolean,
};

// A single inferred element obligation can have several completions.
// Descend by occurrence (including named fields), never by object identity
// alone. An independent union arm or a reentrant check gets its own reads.
function observedChild(parent: SequenceObservation | undefined, key: number | string | SymbolValue | symbol,
  object: ObjectValue): SequenceObservation {
  const previous = parent?.children?.get(key);
  if (previous?.object === object) return previous;
  const child = { object, elements: new Map(), completion: true };
  if (parent) (parent.children ??= new Map()).set(key, child);
  return child;
}

export function ElementSequenceObservation(parent: SequenceObservation | undefined, key: number | string | SymbolValue,
  value: Value, type: TypeRecord): SequenceObservation | undefined {
  if (!(value instanceof ObjectValue)) return undefined;
  if (!(parent?.completion && (type.Kind === 'array' || type.Kind === 'object')) && !HasCompletedSequence(type)) return undefined;
  return observedChild(parent, key, value);
}

export function UnionSequenceObservation(parent: SequenceObservation | undefined, member: TypeRecord): SequenceObservation | undefined {
  const group = parent && CompletionGroup(member);
  return parent && group ? observedChild(parent, group, parent.object) : undefined;
}

export function* ObserveSequenceLength(object: ObjectValue, observation?: SequenceObservation): ValueEvaluator {
  if (observation?.object === object && observation.length !== undefined) return observation.length;
  const length = Q(yield* Get(object, Value('length')));
  if (observation?.object === object) observation.length = length;
  return length;
}

export function* ObserveSequenceElement(object: ObjectValue, index: number, observation?: SequenceObservation): PlainEvaluator<{ own: boolean, value: Value }> {
  const retained = observation?.object === object ? observation.elements.get(index) : undefined;
  if (retained) return retained;
  const key = Value(String(index));
  const own = object.properties.has(key);
  const value = Q(yield* Get(object, key));
  const entry = { own, value };
  if (observation?.object === object) observation.elements.set(index, entry);
  return entry;
}

/**
 * Whether a type is a `where` refinement, at any depth, of an enum: the
 * parameterization the run time builds, or the declared alias a published
 * contract names.
 */
function refinesAnEnum(t: TypeRecord): boolean {
  let base = t;
  let refined = false;
  for (;;) {
    if (base.Kind === 'parameterized' && Object.hasOwn(base.Metadata, 'where')) {
      base = base.Base;
      refined = true;
      continue;
    }
    const alias = base as unknown as { Declaration?: { type?: string, WhereClauses?: readonly unknown[] | null }, Structure?: TypeRecord, EnumMembers?: unknown };
    if (base.Kind === 'nominal' && alias.EnumMembers === undefined && alias.Declaration?.type === 'TypeAliasDeclaration'
        && (alias.Declaration.WhereClauses?.length ?? 0) > 0 && alias.Structure) {
      base = alias.Structure;
      refined = true;
      continue;
    }
    break;
  }
  return refined && base.Kind === 'nominal' && (base as { EnumMembers?: unknown }).EnumMembers !== undefined;
}

export function* IsOfType(value: Value, t: TypeRecord, storage?: StructuralStorageAdmission[], selection?: UnionMemberAdmission, sequence?: SequenceObservation, choices?: ConstructionSelections, observations?: StructuralValueObservations, path?: StructuralPath): PlainEvaluator<boolean> {
  if (value instanceof ObjectValue && (t.Kind === 'object' || t.Kind === 'array' || t.Kind === 'tuple')) {
    // #sec-isoftype. Only the recursive edge is discharged. Its ancestor
    // still checks every sibling and owns any resulting storage evidence.
    if (OnStructuralPath(value, t, path)) return true;
    path = { value, type: t, parent: path };
  }
  if (!storage && !selection) return yield* IsOfTypeWithStorage(value, t, storage, selection, sequence, choices, observations, path);
  const checkpoint = storage?.length;
  const previousMember = selection?.member;
  const previousConstruction = selection?.construction;
  let admitted = false;
  try {
    admitted = Q(yield* IsOfTypeWithStorage(value, t, storage, selection, sequence, choices, observations, path));
    if (admitted && storage && selection?.construction) {
      // A copying value boundary owns its evidence. Do not acquire storage on
      // its source while the receiving operation is still choosing a result.
      selection.construction = { plans: selection.construction.plans,
        storage: [...selection.construction.storage, ...storage.splice(checkpoint!)] };
    }
    return admitted;
  } finally {
    // Failed alternatives and abrupt checks publish no speculative contracts.
    if (!admitted) {
      if (storage) storage.length = checkpoint!;
      if (selection) {
        selection.member = previousMember;
        selection.construction = previousConstruction;
      }
    }
  }
}

/** Inspect only representation and internal ordinary slots, never call a
 * method to discover provenance. Base Get also implements non-property reads. */
export function OrdinaryDataReadSupported(object: ObjectValue): boolean {
  if (object.Get !== ObjectValue.prototype.Get || object.GetOwnProperty !== ObjectValue.prototype.GetOwnProperty
      || PlacementBackingOf(object) !== undefined || SoAElementBackingOf(object) !== undefined
      || SoAStorageOf(object) !== undefined || ArraySpanBackingOf(object) !== undefined
      || ArrayViewBackingOf(object) !== undefined) return false;
  return true;
}

/** Inspect ordinary slots only. An accessor or exotic step has an unknown
 * answer. Missing and present-undefined are distinct. A receiving observation
 * additionally retains the traversed path for subsequent data validation. */
export function OrdinaryMemberEvidence(object: ObjectValue, key: PropertyKeyValue,
  path?: ObjectValue[]): Value | 'missing' | 'unknown' {
  const seen = new Set<ObjectValue>();
  let current: ObjectValue = object;
  while (!seen.has(current)) {
    seen.add(current);
    if (!OrdinaryDataReadSupported(current)) return 'unknown';
    path?.push(current);
    const own = current.properties.get(key);
    if (own) return IsDataDescriptor(own) ? own.Value! : 'unknown';
    if (current.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf) return 'unknown';
    const parent = (current as { Prototype?: Value }).Prototype;
    if (!(parent instanceof ObjectValue)) return 'missing';
    current = parent;
  }
  return 'unknown';
}

function ordinaryDataObservation(object: ObjectValue, key: PropertyKeyValue): OrdinaryDataObservation | undefined {
  const path: ObjectValue[] = [];
  const value = OrdinaryMemberEvidence(object, key, path);
  return value instanceof Value ? { path, value } : undefined;
}

/** Read only ordinary data descriptors, including inherited ones. */
export function OrdinaryDataValue(object: ObjectValue, key: PropertyKeyValue): Value | undefined {
  return ordinaryDataObservation(object, key)?.value;
}

/** No observable lookup. An admission's own verified shadowing write may
 * ignore the new receiver property while checking the old inherited path. */
export function OrdinaryDataObservationValid(observation: OrdinaryDataObservation, key: PropertyKeyValue, ownWrite = false): boolean {
  const { path, value } = observation;
  for (let i = 0; i < path.length; i += 1) {
    const object = path[i]!;
    if (!OrdinaryDataReadSupported(object)) return false;
    const own = object.properties.get(key);
    if (i === path.length - 1) return own !== undefined && IsDataDescriptor(own) && SameValue(own.Value!, value);
    if (own !== undefined && !(ownWrite && i === 0)) return false;
    if (object.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf
        || (object as { Prototype?: Value }).Prototype !== path[i + 1]) return false;
  }
  return false;
}

function* IsOfTypeWithStorage(value: Value, t: TypeRecord, storage?: StructuralStorageAdmission[], selection?: UnionMemberAdmission, sequence?: SequenceObservation, choices?: ConstructionSelections, observations?: StructuralValueObservations, path?: StructuralPath): PlainEvaluator<boolean> {
  const isMember = (value: Value, type: TypeRecord, retained?: StructuralStorageAdmission[],
    selected?: UnionMemberAdmission, observed?: SequenceObservation): PlainEvaluator<boolean> =>
    IsOfType(value, type, retained, selected, observed, choices, observations, path);
  // proposal-runtime-types #sec-references-and-borrowing: a Reference Value is
  // of a `ref T` when the storage it borrows currently holds a T. The check
  // reads through to the referent rather than testing the reference itself,
  // which is the same rule a `ref` parameter's annotation applies - a borrow is
  // checked against what it aliases and never converts it.
  //
  // Without this a reference type had no membership rule at all, so a function
  // declared `: ref uint32` failed its OWN return check the moment it returned
  // a borrow, which made an annotated `ref` return unusable and left a
  // location-consuming call (#sec-location-consuming-contexts) with no
  // well-typed callee to consume.
  if (t.Kind === 'reference') {
    if (value instanceof ReferenceValue) {
      const referent = Q(yield* GetValue(value.Location));
      // All known backing contracts are invariant, including reference-typed
      // parameters and returns as well as the `ref` parameter spelling.
      const locationType = DeclaredReferenceLocationType(value.Location);
      if (locationType && locationType.Kind !== 'any' && t.Target.Kind !== 'any' && !SameType(locationType, t.Target)) return false;
      return Q(yield* isMember(referent, t.Target));
    }
    // A value that reached here already decayed, and the absence of observable
    // identity means a program cannot ask whether something IS a reference,
    // only what it refers to - so a decayed value is tested against the
    // borrowed type, which is what this case did before a borrow could arrive.
    return Q(yield* isMember(value, t.Target));
  }
  // proposal-runtime-types #sec-threading-shared-modifier: "A value of type T is
  // assignable to storage of type `shared T` ... and a read of that storage yields
  // a value of T. The modifier is therefore not observable in the value." So
  // membership is membership in the target, in BOTH directions: it is how a value
  // is published into shared storage, and how one read out of it is still a T.
  if (t.Kind === 'shared') {
    return Q(yield* isMember(value, t.Target, storage, selection));
  }
  // proposal-runtime-types `sec-composite-types`: the top composite type "is the
  // type of every composite", and a composite type over a shape is satisfied by
  // a composite whose own type is a subtype of it. Membership is answered
  // through the value's RUNTIME type and IsSubtype rather than by a rule here,
  // which is what keeps the covariance-in-the-shape judgment in one place.
  //
  // Without this, `let c: Composite = Composite({x: 1})` was accepted - the
  // assignment goes through IsSubtype - while `Composite({x: 1}) is Composite`
  // answered *false*. One relation said yes and the other no about the same
  // pair, which a pattern form made visible.
  // proposal-runtime-types: a decimal value belongs to
  // the decimal type of its own WIDTH. The value is an object carrying a
  // significand and an exponent - the structural test is written out here for
  // the reason the rational one beside it is, so the type system does not depend
  // on an intrinsic module.
  // proposal-runtime-types #sec-vector-types: a vector is a value of `vector.<T,
  // N>` when it was built at that type. The lanes are already of T - the
  // construction converted each - so the check is the type's identity, not a
  // walk. SameType rather than reference equality, since a record reaching here
  // may be an equal one built elsewhere.
  // A TYPE OBJECT is of `Reflect.TypeObject`. `Reflect.typeOf` returns one, and
  // its row was once WITHDRAWN because `Reflect.Type` - the type of a reflection
  // NODE - was the only name available and is the wrong one.
  //
  // Placed HERE and not at the top of this operation: the ~reference~ and
  // ~shared~ arms above DEREFERENCE first, and an early return before them tests
  // the reference rather than what it borrows. An earlier attempt did exactly
  // that and turned `c is Reflect.ClassField` FALSE for a decorator context,
  // though its guard could not match that name.
  //
  // A class constructor also denotes its associated type. This is membership
  // only: retain the constructor value and its function runtime type. A carried
  // record on a numeric value is still not a type denotation.
  if (t.Kind === 'nominal' && (t as { LibraryName?: string }).LibraryName === 'Reflect.TypeObject') {
    return TypeObjectOfDenotation(value) !== undefined || BuilderOperand(value) !== undefined;
  }
  if (t.Kind === 'primitive' && t.Name === 'vector') {
    if (value.type !== 'Vector') {
      return false;
    }
    const own = (value as VectorValue).TypeRecord as TypeRecord;
    if (SameType(own, t)) {
      return true;
    }
    // #sec-vector-types: lanes carrying metadata are judged as lanes, by their
    // meta types, as a scalar of the lane type is - a lane whose metadata a
    // builder computed, `float32.<mulDim(D, D2)>`, is the same lane type as
    // one written `float32.<{ m: 3 }>`, though the two records need not be
    // identical. The count must agree, and every lane must belong.
    const targetLane = t.Arguments?.[0] as TypeRecord | undefined;
    if (own.Kind !== 'primitive' || own.Arguments?.[1] !== t.Arguments?.[1] || targetLane?.Kind !== 'parameterized') {
      return false;
    }
    for (const lane of (value as VectorValue).lanes) {
      if (!Q(yield* isMember(lane as Value, targetLane))) {
        return false;
      }
    }
    return true;
  }
  // proposal-runtime-types #sec-enums: "membership in `int32` follows from
  // `Count` being a subtype of it, not from a second runtime type". An
  // enumerator's runtime type is its ENUM, so a test against the underlying
  // type has to go through the subtype relation - without this, tagging
  // enumerators with the enum made `E.A is uint8` false for a `uint8` enum.
  if (value instanceof TypedNumberValue) {
    const valueRecord = (value as TypedNumberValue).TypeRecord as TypeRecord | undefined;
    if (valueRecord?.Kind === 'nominal' && valueRecord.EnumMembers !== undefined
        && valueRecord.Underlying !== undefined
        && !(t.Kind === 'nominal' && t.EnumMembers !== undefined)
        // Each of these asks the types that it is made of, which an enum can be.
        && t.Kind !== 'union' && t.Kind !== 'intersection'
        // #sec-where-clauses: a refinement of an enum admits the enum's own
        // values where its predicate holds of them. Read at the underlying
        // type, an enumerator is no value of the enum the refinement is over,
        // so `E.b` was refused by `E where this > E.a` at every boundary but a
        // conversion.
        && !refinesAnEnum(t)
        // A qualified member such as `Color.Red` denotes the ENUMERATOR, and is
        // a literal type over the enum. Reading the value at its underlying type
        // before that test would compare an int32 against an enum-tagged member
        // and answer false for the enumerator the type names.
        && !(t.Kind === 'literal' && t.Base !== undefined && UnderlyingOf(t.Base) !== t.Base)) {
      return yield* isMember(new TypedNumberValue((value as TypedNumberValue).value, valueRecord.Underlying), t);
    }
  }
  // A rational VALUE is a member of a rational type, on the same terms the decimal
  // arm below states for a decimal: the value is an object carrying its parts, and
  // membership is the type's identity rather than a walk.
  //
  // Without this arm the type had no members at all once `rational` became a
  // primitive record: `const v = rational(1, 10); let r: rational = v` refused,
  // and so did every literal, since the literal machinery produces exactly such an
  // object.
  //
  // #sec-rational-types: each width is its own type, and the bare `rational` IS
  // `rational.<64>` - one width, not every width. This let a bare `rational`
  // admit any width, so a `rational.<8>` reaching a `rational` annotation through
  // `any` passed; and it read the width from a `RationalWidth` no value has, so
  // an applied width admitted nothing. A value carries the type it was built at.
  if (t.Kind === 'primitive' && t.Name === 'rational') {
    return isRationalObject(value)
      && rationalWidthOf((value as { TypeRecord?: unknown }).TypeRecord) === rationalWidthOf(t);
  }
  if (t.Kind === 'primitive' && (t.Name === 'decimal32' || t.Name === 'decimal64' || t.Name === 'decimal128')) {
    if (value instanceof ObjectValue && 'DecimalSignificand' in value) {
      const width = (value as unknown as { DecimalWidth: number }).DecimalWidth;
      return t.Name === `decimal${width}`;
    }
    return false;
  }
  if (t.Kind === 'primitive' && t.Name === 'Composite') {
    return CompositeMembership(value, t);
  }
  switch (t.Kind) {
    case 'any':
      return true;
    case 'void':
      return false;
    case 'union': {
      const preferred = (storage || selection) && PreferredConstructionAlternative(value, t, choices);
      for (const m of preferred ? [preferred] : t.Members) {
        const nested: UnionMemberAdmission | undefined = selection ? {} : undefined;
        if (Q(yield* isMember(value, m, storage, nested, UnionSequenceObservation(sequence, m)))) {
          if (selection) {
            selection.member = nested?.member ?? m;
            selection.construction = nested?.construction;
          }
          return true;
        }
      }
      return false;
    }
    case 'intersection': {
      const constructions: TupleDefaultConstruction[] = [];
      for (const m of t.Members) {
        const nested: UnionMemberAdmission | undefined = selection ? {} : undefined;
        if (!Q(yield* isMember(value, m, storage, nested))) return false;
        if (nested?.construction) constructions.push(nested.construction);
      }
      if (selection && constructions.length) selection.construction = {
        plans: constructions.flatMap((part) => part.plans), storage: constructions.flatMap((part) => part.storage),
      };
      return true;
    }
    case 'parameterized': {
      // #sec-isoftype, the arm's FIRST step: "If IsSubtype(RuntimeTypeOf(value),
      // _t_, « ») is *true*, return *true*." It was absent, and the absence only
      // becomes visible once a brand can be crossed into: a value that crossed
      // through an implicit cast is
      // stamped AT the target - "its result is taken AT the target rather than
      // checked against it" - and yet every later boundary asked the judgment
      // again and answered *false* for a meta type defining no `validate`. The
      // binding would hold a `Velocity` that `v is Velocity` denied and that no
      // `Velocity` parameter would accept.
      //
      // The carried record is read rather than calling RuntimeTypeOf, which for
      // an Object infers a shape: every value that can be of a parameterized
      // type is a primitive stamped at construction, so the carried record IS
      // what RuntimeTypeOf would answer, and reading it keeps this arm off the
      // inference path. The enum arm below reads it the same way and for the
      // same reason.
      const carried = CarriedTypeRecordOf(value);
      if (carried !== undefined && IsSubtype(carried, t, [])) {
        return true;
      }
      // #sec-isoftype: a value belongs to a parameterized type when it belongs
      // to the base and the meta type's validate judgment holds of the
      // metadata. The base's Type Object carries the hook.
      if (!Q(yield* isMember(value, t.Base, storage))) {
        return false;
      }
      // #sec-primitive-metadata: the metadata's own keys select the meta types
      // that govern it, and those supply the validation judgment. A hook declared
      // against the BASE is consulted too, which is how `meta float32 { validate }`
      // works, but the design's own form declares against the METADATA type and
      // reaches the parameterization through the claim rather than by naming it.
      // #sec-primitive-metadata, the validation judgment: it holds "when, for
      // every meta type M whose portion is not M's default, M DEFINES `validate`
      // and it holds of v and that portion". Both halves matter. A meta type that
      // constrains and defines no `validate` therefore admits NO bare value of
      // the base, "which is what makes a brand a brand": a brand's whole purpose
      // is that its base cannot arrive at it except through the construction
      // boundary, and admitting bare values would make it a comment.
      const { types: governing } = GoverningMetaTypes(t.Metadata);
      for (const metaType of governing) {
        if (!MetaTypeGoverns(t.Metadata, metaType, t.Base)) {
          // Default admission is about the source's effective portion too.
          // Testing only the target admitted metres as dimensionless scalars.
          if (carried?.Kind === 'parameterized' && MetaTypeGoverns(carried.Metadata, metaType, carried.Base)) {
            if (Q(yield* ApplyMetaHook(metaType, 'subtype', [
              MetadataPortion(carried.Metadata, metaType), MetadataPortion(t.Metadata, metaType),
            ], t.Base)) !== Value.true) return false;
          }
          continue;
        }
        // "it holds of v and THAT PORTION": each meta type judges its own
        // portion, completed from its default, never the whole metadata. This
        // call site bypassed MetadataPortion entirely at first - an audit named
        // three call sites and this was the unlisted fourth, which is why a
        // two-key `validate` saw undefined where the defaulted key should be.
        const verdict = Q(yield* ApplyValidateHook(metaType, value, MetadataPortion(t.Metadata, metaType), t.Base));
        if (verdict === undefined) {
          // The meta type claims a key here and offers no judgment, so it
          // constrains without admitting. This is the brand case.
          return false;
        }
        if (verdict === false) {
          return false;
        }
      }
      const baseObject = GetTypeObject(t.Base);
      const verdict = Q(yield* ApplyValidateHook(baseObject, value, t.Metadata, t.Base));
      return verdict === undefined ? true : verdict;
    }
    case 'literal':
      return SameValue(value, t.Value);
    case 'primitive':
      return primitiveMembership(value, t.Name, t.Arguments);
    case 'array':
    case 'tuple': {
      if (!(value instanceof ObjectValue)) {
        return false;
      }
      // proposal-runtime-types soa.md: "`SoA.<T>` and `[].<T>` are DISTINCT TYPES
      // WITH DISTINCT LAYOUTS, and NEITHER IS ASSIGNABLE TO THE OTHER."
      //
      // The judgment below is structural - a `length` and elements of the right
      // type - and an SoA has both, so it satisfied an array type by duck
      // typing. That is exactly what the design refuses: "making the two
      // silently interchangeable, as Julia's StructArrays does, reads well until
      // a function needs the concrete layout, and then the abstraction has to be
      // undone. Keeping the layout in the type means every call site knows which
      // it has."
      if (t.Kind === 'array' && SoAStorageOf(value as unknown as object) !== undefined) {
        return false;
      }
      // #sec-composite-types, the same refusal for the same reason: a composite
      // "is a subtype of no ~array~ type, because an ~array~ type describes a
      // mutable container and every mutating operation on a composite throws".
      // The judgment below reads a tuple composite as the exotic array it is, so
      // one reached a `[].<uint8>` parameter and the function's first `push`
      // threw where the clause says the binding itself is the error. The
      // checker refuses it where the type is known; this is the run time's half.
      // A ~tuple~ target is not refused here: the clause says a tuple composite
      // IS a subtype of the tuple types its shape is a subtype of.
      if (CompositeTypeRecordOf(value)) return t.Kind === 'tuple' && CompositeMembership(value, t);
      const lenValue = Q(yield* ObserveSequenceLength(value, sequence));
      // proposal-runtime-types: a TYPED array reports a typed `length` - a
      // `uint32` rather than a plain Number - so testing for NumberValue alone
      // rejected every typed array against its own array type. `[].<uint32>`
      // answered *false* for `a is [].<uint32>`, and, because every typed
      // boundary consults this membership before deciding whether to convert,
      // an array that already satisfied its type was rebuilt instead of passed
      // through: a typed array parameter COPIED its argument, so writes through
      // it never reached the caller. Reading the length through the one named
      // unwrap admits both spellings of the same number.
      if (!(lenValue instanceof NumberValue) && !isTypedNumber(lenValue)) {
        return false;
      }
      const len = R(unwrapToNumber(lenValue as NumberValue | TypedNumberValue));
      // Admission retains own-presence separately from Get's value. A hole or
      // inherited element can supply a value without supplying owned storage.
      // Pure membership omits this evidence and never initializes positions.
      const positions: { own: boolean, value: Value }[] | undefined = storage && isArrayExoticObject(value) ? [] : undefined;
      const sequenceObject = value;
      function* observe(index: number): ValueEvaluator {
        const entry = Q(yield* ObserveSequenceElement(sequenceObject, index, sequence));
        positions?.push(entry);
        return entry.value;
      }
      const retainSequence = () => {
        if (positions) storage!.push({ kind: 'sequence', object: value, length: len, positions });
      };

      // #sec-array-membership: an array or tuple that carries its own element
      // or position types is laid out as THOSE types. Where one of them is a
      // value type class that adds storage over the class the target names at
      // that place, the value is not a member: its elements are longer than the
      // target's, and a store of the base through the target type would be
      // refused where it is made. This is the run-time half of the rule
      // IsSubtype applies to an array's element and a tuple's position, and
      // the one a field of class type already applies to the value itself. A
      // subclass that adds nothing has the base's layout and is a member.
      // The same judgment of each element of an array or tuple that carries
      // no types of its own, a literal with a spread among them: `[...cs]` at
      // a `[].<Base>` is a store of each element of `cs`, and one of a
      // subclass that adds storage is refused as `[c]` is. Membership looked
      // at each element, found a `Base`, and admitted the array with a
      // subclass's value in base storage.
      const addsStorageAt = (element: Value, at: TypeRecord): boolean => element instanceof ObjectValue && at.Kind === 'nominal'
        && SubclassAddsStorageOver(RuntimeTypeOf(element), at);
      const laidOut = value as unknown as { TypedElement?: TypeRecord, TypedTuple?: { Positions?: readonly TypeRecord[] } };
      if (t.Kind === 'array' && laidOut.TypedElement !== undefined && SubclassAddsStorageOver(laidOut.TypedElement, t.Element)) {
        return false;
      }
      // #sec-array-membership: an array of fixed length of a value type is a
      // VALUE of the type it carries, and IsSubtype holds an array invariant
      // in its element. So such an array is of an array type _t_ only where
      // its element type is _t_'s: a `[2].<uint8>` that reaches a
      // `[2].<uint8 | string]` through `any` is refused there as it is where
      // the checker sees it, and `u is [2].<uint8 | string]` answers what the
      // checker answers. An array whose element is `any` is the family's top.
      // A tuple is not judged here: its positions are covariant in the type
      // relation, and the position that RECEIVES one judges it (RequireType).
      const aggregate = ValueAggregateOf(value);
      if (aggregate !== undefined && t.Kind === 'array' && t.Element.Kind !== 'any'
          && ('Positions' in aggregate || !SameType(aggregate.Element, t.Element))) {
        return false;
      }

      if (t.Kind === 'array') {
        // An extent RECORD: a parameter's is its binding in
        // the running frames, where bound; an opaque one - a construction's
        // run-time extent, `new [n].<T>()` - and an unbound parameter's are
        // unknown statically, so the value's own fixed length stands.
        let extent: unknown = t.Extent;
        if (typeof extent === 'object' && extent !== null) {
          const record = extent as { Kind?: string, Name?: string, Opaque?: boolean };
          const bound = record.Kind === 'parameter' && !record.Opaque && record.Name ? lookupTypeParameter(record.Name) : null;
          const value = (bound as { Value?: unknown } | null)?.Value;
          extent = value instanceof NumberValue ? R(value)
            : typeof (value as { value?: unknown } | undefined)?.value === 'number' ? (value as { value: number }).value
              : len;
        }
        if (extent !== 'dynamic' && extent !== len) {
          return false;
        }
        // #sec-intrinsic-array-contracts: a growable typed copy is not fixed
        // storage merely because its current length equals the target extent.
        const arrayStorage = value as { TypedElement?: TypeRecord, TypedExtent?: number };
        if (extent !== 'dynamic' && arrayStorage.TypedElement !== undefined && arrayStorage.TypedExtent !== extent) return false;

        // The run-time half of #sec-array-and-tuple-types' extent rule. A FIXED
        // array is not a member of a dynamic array type: it cannot be grown and
        // that type says it can. The static and dynamic answers have to agree,
        // because `match` dispatches on membership - without this a pattern
        // could select a branch the checker calls impossible.
        //
        // The FAMILY BOUND is excepted. Bare `[]` is `[].<any>`, and
        // #sec-array-and-tuple-types makes it the top of the array and tuple
        // family - "satisfied by any array or tuple" - so a fixed array is a
        // member of it. Without this exception the two clauses contradicted
        // each other: `a is []` answered *false* for a `[4].<T>` while a
        // parameter typed `[]` accepted one, and it accepted one by COPYING,
        // since membership failing sent the value to the conversion. The
        // family bound is not a promise of growth; it is the statement that
        // the element type is not being constrained.
        if (t.Extent === 'dynamic' && t.Element.Kind !== 'any'
            && (value as unknown as { TypedExtent?: number }).TypedExtent !== undefined) {
          return false;
        }
        for (let i = 0; i < len; i += 1) {
          const el = Q(yield* observe(i));
          const admitted: UnionMemberAdmission | undefined = storage ? {} : undefined;
          const childStart = storage?.length;
          const child = ElementSequenceObservation(sequence, i, el, t.Element);
          if (addsStorageAt(el, t.Element) || !Q(yield* isMember(el, t.Element, storage, admitted, child))) {
            return false;
          }
          storage?.push({ kind: 'element', object: value, key: String(i), type: t.Element,
            value: el, admittedType: admitted?.member ?? t.Element, construction: admitted?.construction, descendants: storage.slice(childStart) });
        }
        // Retain the container even when empty. Extent resolution and element
        // observations belong to this admission, not a later Get walk.
        storage?.push({ kind: 'array', object: value, element: t.Element, extent: extent as number | 'dynamic' });
        retainSequence();
        return true;
      }
      // Per #sec-array-membership.
      //
      // A tuple with no rest, or a fixed defaulted prefix and one trailing
      // dynamic array rest, is positional and reads each element once. Other
      // rest shapes go through
      // SequenceAssignment: which element receives which run is its answer, and
      // hand-rolling the mapping is what left two defects here. The length
      // check ignored elements AFTER a rest, so `[1]` satisfied
      // `[number, ...[].<string>, boolean]` with the required boolean missing;
      // and a rest element's Type is the ARRAY it stands for, so comparing an
      // element against it directly meant no rest ever matched anything.
      const tupleShape = TupleStorageShapeOf(t);
      const ordinaryPattern = storage && isArrayExoticObject(value) ? OrdinaryRestsOf(t) : undefined;
      const nominalPattern = ordinaryPattern?.some((run) => run.Type.Kind === 'nominal') ? ordinaryPattern : undefined;
      const sequenceRange = TupleSequenceLengthRange(t);
      if (sequenceRange && (len < sequenceRange.min || len > sequenceRange.max)) return false;
      if (tupleShape?.Runs) {
        const range = TupleLengthRange(tupleShape);
        if (len < range.min || len > range.max) return false;
        const values: Value[] = [];
        for (let i = 0; i < len; i += 1) {
          const el = Q(yield* observe(i));
          values.push(el);
          const type = TupleStorageTypeAt(tupleShape, i, len)!;
          const admitted: UnionMemberAdmission | undefined = storage ? {} : undefined;
          const childStart = storage?.length;
          if (addsStorageAt(el, type) || !Q(yield* isMember(el, type, storage, admitted))) return false;
          storage?.push({ kind: 'element', object: value, key: String(i), type,
            value: el, admittedType: admitted?.member ?? type, construction: admitted?.construction, descendants: storage.slice(childStart) });
        }
        storage?.push({ kind: 'tuple', object: value, shape: tupleShape, scalarRest: nominalPattern });
        retainSequence();
        const length = TuplePrefixLength(tupleShape);
        if (storage && selection && tupleShape.MinimumLength !== undefined && len < length && Q(IsArray(value)) === Value.true) {
          selection.construction = { plans: [{ object: value, type: t, length, values }], storage: [] };
        }
        return true;
      }
      const restCount = t.Elements.filter((e) => e.Rest).length;
      const defaultedPrefix = tupleShape?.MinimumLength !== undefined && tupleShape.Rest !== undefined;
      if (restCount === 0 || defaultedPrefix) {
        // #sec-array-membership: an element's slot "is optional exactly when its
        // [[Initial]] is not ~none~", so a value may stop short of the trailing
        // positions that carry a default. The exact-length test could never see
        // one, because [[Initial]] was always ~none~ - which is what made the
        // design's "a shorter array satisfies a longer tuple return"
        // unreachable.
        const fixed = defaultedPrefix ? t.Elements.filter((e) => !e.Rest) : t.Elements;
        const requiredLength = fixed.filter((e) => e.Initial === 'none').length;
        if (len < requiredLength || (restCount === 0 && len > fixed.length)) {
          return false;
        }
        const values: Value[] = [];
        for (let i = 0; i < len; i += 1) {
          const el = Q(yield* observe(i));
          values.push(el);
          const admitted: UnionMemberAdmission | undefined = storage && tupleShape ? {} : undefined;
          const type = i < fixed.length ? fixed[i].Type : tupleShape!.Rest!;
          const childStart = storage?.length;
          if (addsStorageAt(el, type) || !Q(yield* isMember(el, type, storage, admitted))) {
            return false;
          }
          if (tupleShape) storage?.push({ kind: 'element', object: value, key: String(i), type,
            value: el, admittedType: admitted?.member ?? type, construction: admitted?.construction, descendants: storage.slice(childStart) });
        }
        if (tupleShape) storage?.push({ kind: 'tuple', object: value, shape: tupleShape, scalarRest: nominalPattern });
        retainSequence();
        if (storage && selection && tupleShape && len < fixed.length && Q(IsArray(value)) === Value.true) {
          // The construction plan contains the positions to fill. The retained
          // tuple evidence above carries the complete domain, including rest.
          selection.construction = { plans: [{ object: value, type: { ...t, Elements: fixed }, length: fixed.length, values }], storage: [] };
        }
        return true;
      }
      // The predicate SequenceAssignment takes is synchronous and IsOfType is
      // not, so the admissions are computed first: one Get per position, and one
      // IsOfType per (position, element). A rest is asked about its ELEMENT
      // type, which is what one item reaching it must be.
      const items: Value[] = [];
      for (let i = 0; i < len; i += 1) {
        items.push(Q(yield* observe(i)));
      }
      const admitted: boolean[][] = [];
      const evidence: StructuralStorageAdmission[][][] = [];
      for (let i = 0; i < len; i += 1) {
        const row: boolean[] = [];
        const records: StructuralStorageAdmission[][] = [];
        for (const e of t.Elements) {
          const candidate: StructuralStorageAdmission[] | undefined = storage ? [] : undefined;
          const type = e.Rest ? restElementType(e.Type) : e.Type;
          const selection: UnionMemberAdmission | undefined = candidate && tupleShape ? {} : undefined;
          const ok = Q(yield* isMember(items[i], type, candidate, selection));
          row.push(ok);
          if (ok && tupleShape) candidate?.push({ kind: 'element', object: value, key: String(i), type,
            value: items[i], admittedType: selection?.member ?? type, construction: selection?.construction, descendants: candidate.slice() });
          records.push(candidate ?? []);
        }
        admitted.push(row);
        evidence.push(records);
      }
      const slots = t.Elements.map((e) => ({ Rest: e.Rest, Optional: e.Initial !== 'none' }));
      // A finite rest constrains its whole collected run, not merely each
      // item's type. Check this during greedy giveback, so a rejected count
      // can still leave a valid shorter assignment for the remaining slots.
      const ranges = t.Elements.map((element) => element.Rest ? TupleSequenceLengthRange(element.Type) : undefined);
      const counts = SequenceAssignment(slots, len, (i, k) => admitted[i][k], (start, count, k) => {
        const range = ranges[k];
        if (range && (count < range.min || count > range.max)) return false;
        // Defaults omit an unsupplied trailing prefix position; they cannot
        // skip a present incompatible item so a later rest can receive it.
        return !slots[k].Optional || count !== 0 || start === len;
      });
      if (counts === 'unmatched') return false;
      if (storage) {
        let at = 0;
        for (let k = 0; k < counts.length; k += 1) {
          for (let n = 0; n < counts[k]; n += 1) {
            for (const record of evidence[at++][k]) storage.push(record);
          }
        }
        if (tupleShape) storage.push({ kind: 'tuple', object: value, shape: tupleShape, scalarRest: nominalPattern });
        else if (isArrayExoticObject(value)) {
          const scalar = ordinaryPattern;
          if (scalar) storage.push({ kind: 'tuple', object: value,
            shape: ScalarRestShape(scalar), scalarRest: scalar });
        }
      }
      retainSequence();
      return true;
    }
    case 'nominal': {
      if (t.Structure?.Kind === 'object' && (t.Structure.Construct || t.Structure.Call)) {
        if (!(value instanceof ObjectValue)) return false;
        if (t.Structure.Construct) {
          if (!Q(yield* AdmitsConstructOperation(value, t.Structure.Construct))) return false;
        }
        if (t.Structure.Call) {
          if ((value as { IsClassConstructor?: Value }).IsClassConstructor === Value.true) return false;
          if (!Q(yield* isMember(value, t.Structure.Call))) return false;
        }
      }
      if (t.EnumMembers) {
        // #sec-enums: an enum is "a ~nominal~ type whose values are its
        // enumerators", so a value is of this enum only where THIS declaration
        // produced it - which is what the carried Type Record records. Comparing
        // CONTENT against the member list cannot tell one declaration's "s" from
        // another's, so a value of one enum satisfied an unrelated enum, passed
        // its parameters, and selected its case labels.
        const carriedByValue = CarriedTypeRecordOf(value);
        if (carriedByValue !== undefined) {
          // A refinement question, not an equality one.
          return IsSubtype(carriedByValue, t, []);
        }
        // An identity-compared value carries its enum outside itself.
        const claimedByValue = RegisteredEnumOf(value);
        if (claimedByValue !== undefined) {
          return IsSubtype(claimedByValue, t, []);
        }
        // A value carrying nothing can only be an enumerator of an enum whose
        // members carry nothing either. Without this guard a bare "x" matches a
        // tagged enumerator by content and `"x" is S` stays true - the answer
        // the one-way rule already refuses for a numeric enum, where `0 is N` is
        // false and `N(0)` is the way in.
        return t.EnumMembers.some((m) => CarriedTypeRecordOf(m) === undefined
          && RegisteredEnumOf(m) === undefined
          && SameValue(value, m));
      }
      // A CLASS type is not satisfied
      // structurally: "a class states a construction and an identity as well as
      // a shape, and it is the identity that its type is for"
      // (#sec-object-types). Membership follows the prototype chain, which the
      // [[Constructor]] arm below decides.
      //
      // The guard exists because a runtime class record was given a
      // [[Structure]] for SUBTYPING - the relation needs it to decide that a
      // class satisfies an interface it implements - and this operation would
      // otherwise have read the same field as a membership rule, which made
      // `{} instanceof (type A)` true for any class `A` with no members and let
      // `f({})` through for `function f(a: A)`. Subtyping and membership are
      // different questions of the same record.
      const isClassType = (t.Declaration as { type?: string } | undefined)?.type === 'ClassDeclaration'
        || (t.Declaration as { type?: string } | undefined)?.type === 'ClassExpression';
      if (t.Structure && !isClassType) {
        // The structure carries ~parameter~ records (in the checker AND the
        // runtime - each builds its own), so an application's arguments can
        // replace them. Without this the parameters would reach a membership
        // test that cannot compare them; without the records there would be
        // nothing here to replace. The edits are one fix.
        //
        // Substituted rather than STORED, because [[Structure]] is read for
        // subtyping too - `relations.mts` at 833 and 837 - and the comment above
        // says why that matters: "Subtyping and membership are different
        // questions of the same record."
        // #sec-iteration-types: a String iterates its code points, each a
        // String, so a String value is an `Iterable.<string>`, as the relation
        // says of the string type.
        if ((t.Declaration as { ProtocolName?: string } | undefined)?.ProtocolName === 'Iterable' && value instanceof JSStringValue) {
          const element = t.Arguments[0];
          return element !== undefined && typeof element !== 'number' && (element.Kind === 'any' || (element.Kind === 'primitive' && element.Name === 'string'));
        }
        // "A class that declares an interface is checked once at its
        // declaration and by brand afterwards": an instance of a class that
        // declares this interface is of it, and no member is walked. The walk
        // is for a value whose class declared nothing. It also cannot answer
        // where an argument is `any`, which sits inside a method's result in
        // the structural form.
        if (value instanceof ObjectValue) {
          const own = RuntimeTypeOf(value);
          if (own.Kind === 'nominal' && /^Class/.test((own.Declaration as { type?: string } | undefined)?.type ?? '') && IsSubtype(own, t, [])) return true;
        }
        const substituted = CompositeTypeRecordOf(value) && t.Declaration.type === 'InterfaceDeclaration'
          ? AppliedInterfaceStructure(t)! : SubstituteTypeArguments(t.Structure, t.Declaration, t.Arguments);
        const structurallyMatches = Q(yield* isMember(value, substituted, storage, selection));
        if (!structurallyMatches) {
          return false;
        }
        // proposal-runtime-types (dependentrecordtypes.md): a dependent record
        // type's `where` clauses ride on its declaration. They are the boundary
        // check: the value is of the type only when every predicate holds. A
        // declaration with no `where` clauses (an interface, a plain alias) skips
        // this and costs nothing.
        const whereClauses = (t.Declaration as { WhereClauses?: readonly ParseNode.WhereClause[] | null }).WhereClauses;
        if (whereClauses && whereClauses.length > 0) {
          // A generic refinement's clauses may read its type parameters,
          // bound here to the application's arguments (#sec-where-clauses).
          const parameters = (t.Declaration as { TypeParameters?: { TypeParameterList?: readonly ParseNode.TypeParameter[] } | null }).TypeParameters?.TypeParameterList ?? [];
          const applied = (t as { Arguments?: readonly TypeRecord[] }).Arguments ?? [];
          if (parameters.length > 0 && applied.length > 0) {
            // Bound as the instantiation binds them: in the frame, and as an
            // environment a value parameter is read through.
            const frame = new Map(parameters.flatMap((parameter, index) => (applied[index] ? [[parameter.BindingIdentifier.name, applied[index]] as const] : [])));
            // Converted here as well, whoever built the record, so a value
            // parameter is read as a value of its domain.
            for (const parameter of parameters) {
              const name = parameter.BindingIdentifier.name;
              const bound = frame.get(name);
              if (bound && (parameter as { IsValueParameter?: boolean }).IsValueParameter) Q(yield* BindTypeParameterTyped(frame, name, bound, parameter as never));
            }
            const context = surroundingAgent.runningExecutionContext;
            const prior = context.LexicalEnvironment;
            pushTypeParameterFrame(frame);
            context.LexicalEnvironment = NewTypeParameterEnvironment(prior, parameters, frame);
            try {
              return Q(yield* EvaluateWhereClauses(value, whereClauses));
            } finally {
              context.LexicalEnvironment = prior;
              typeParameterFrames.pop();
            }
          }
          return Q(yield* EvaluateWhereClauses(value, whereClauses));
        }
        return true;
      }
      // #sec-isoftype nominal: a class type's members are the instances whose
      // prototype chain reaches the constructor bound by [[Declaration]]. A
      // built-in class type (a Temporal class) carries its resolved [[Constructor]]
      // and no source ClassDeclaration, so the presence of a constructor is the
      // general signal that membership is the prototype-chain test.
      if ((t.Constructor as Value | undefined) !== undefined || t.Declaration.type === 'ClassDeclaration' || t.Declaration.type === 'ClassExpression') {
        if (!(value instanceof ObjectValue)) {
          return false;
        }
        let ctor: Value | null = t.ByDeclaration ? null : (t.Constructor as Value | undefined)
          ?? (t.DeclarationIdentity && ClassFamilyConstructorOf(t.DeclarationIdentity)) ?? null;
        // The scope tells which class is meant, by its declaration and never by its name.
        if (!ctor && !t.ByDeclaration) ctor = LexicalClassFamily(t.Declaration, surroundingAgent.runningExecutionContext.LexicalEnvironment) ?? null;
        if (!ctor) {
          // A written name whose class is not initialized yet has no instances.
          const { BindingIdentifier: name } = t.Declaration as ParseNode.ClassDeclaration;
          if (t.DeclarationIdentity && !t.ByDeclaration && name) Q(yield* GetValue(Q(yield* ResolveTypeName(Value(name.name)))));
          // #sec-dependent-result-instantiation: every class that the declaration makes with these arguments.
          let prototype = Q(yield* value.GetPrototypeOf());
          while (prototype instanceof ObjectValue) {
            const own = ClassTypeOfPrototype(prototype);
            if (own && IsSubtype(own, t.ByDeclaration ? t : { ...t, ByDeclaration: true }, [])) return true;
            prototype = Q(yield* prototype.GetPrototypeOf());
          }
          return false;
        }
        if (!(ctor instanceof ObjectValue)) {
          return false;
        }
        // A runtime check may receive a symbolic method/partial contract.
        // Complete its family from the declaration binding, never from the
        // value being tested, and find only that family's requested application.
        if (t.Arguments.length && GenericClassDeclarationOf(ClassFamilyOf(ctor))) {
          const identity = ClassFamilyIdentityOf(ctor);
          if (t.DeclarationIdentity !== undefined && t.DeclarationIdentity !== identity) return false;
          const application = SpecializedClassConstructor(t.Declaration, t.Arguments, ctor) ?? ClassFamilyOf(ctor);
          if (!(application instanceof ObjectValue)) return false;
          ctor = application;
          t = { ...t, DeclarationIdentity: identity, Constructor: ctor };
        }
        const protoValue = Q(yield* Get(ctor, Value('prototype')));
        if (!(protoValue instanceof ObjectValue)) {
          return false;
        }
        let proto = Q(yield* value.GetPrototypeOf());
        while (proto instanceof ObjectValue) {
          if (proto === protoValue) {
            return true;
          }
          proto = Q(yield* proto.GetPrototypeOf());
        }
        // A SPECIALIZED class has two constructors here - one from the
        // expression-position route (`Box.<t>`, the constructor) and one from
        // the type-position route (`type Box.<t>`) - and the interned record
        // carries whichever came first, so the prototype walk can miss an
        // instance of the other. Identity is by declaration and arguments, so
        // the instance's OWN class type answers membership as a subtype test,
        // including the instantiated base chain of a derived class.
        if (((t.Arguments as readonly unknown[] | undefined)?.length ?? 0) > 0) {
          const own = classInstanceType(value) ?? RuntimeTypeOf(value);
          if (own.Kind === 'nominal') {
            return IsSubtype(own, t, []);
          }
        }
        return false;
      }
      // proposal-runtime-types #sec-decorator-contexts: a REFLECTION CONTEXT
      // is a nominal type whose values are the reflection objects that context
      // names - what `Reflect.getReflection` returns and what a decoration
      // supplies as its last argument. decorators.md writes each one as an
      // object shape (`type ClassFieldReflection = { ... }`, and the
      // `Reflect.Class` interface extending it), so membership is STRUCTURAL,
      // and the structure carries its own discriminant: every reflection object
      // this engine builds sets `kind` to the context's name.
      //
      // This branch has to come before the library one below, and that ordering
      // IS the bug it fixes. A context's [[LibraryName]] is a DOTTED name
      // ("Reflect.ClassField"), and the library branch resolves a
      // [[LibraryName]] as a global BINDING - which is right for `Map` and
      // `Error` and a ReferenceError for every context. The symptom was that
      // annotating a decorator's last parameter with its context, the form
      // #sec-decorator-application defines and every example in decorators.md
      // is written in, threw as soon as the decorator ran; only an UNTYPED
      // parameter worked, so overload resolution BY CONTEXT TYPE could never be
      // reached.
      {
        const contextDeclaration = t.Declaration as unknown as { type?: string, name?: string };
        if (contextDeclaration?.type === 'ReflectionContext') {
          if (!(value instanceof ObjectValue)) {
            return false;
          }
          const kind = Q(yield* Get(value, Value('kind')));
          if (!(kind instanceof JSStringValue)) {
            return false;
          }
          // `Reflect.Type` is the exception, and it is the one the design
          // already names: it "is the one reflection target that is not also a
          // decorator context". Its reflection is discriminated by the
          // STRUCTURE it reports - ~primitive~, ~union~, ~array~, and the rest
          // - so the context's own name never appears in one, and the test is
          // that the value is a discriminated reflection at all.
          if (contextDeclaration.name === 'Type') {
            return true;
          }
          return kind.stringValue() === contextDeclaration.name;
        }
      }
      // proposal-runtime-types (README Global Objects): a library nominal named
      // for a global constructor (Error and its subclasses, Map, Set, Date, and
      // the rest) tests membership by the prototype chain of that global, the same
      // instanceof relation a class type uses. This is what lets `let e: Error`,
      // `catch (e: TypeError)`, and the other global-object types work.
      if (t.LibraryName) {
        if (!(value instanceof ObjectValue)) {
          return false;
        }
        // proposal-runtime-types (#sec-ranges): a range's BOUNDS are part of its
        // type - "the four intervals of a two-endpoint range ... are the four
        // pairs and nothing further is expressible" - so a parameterization that
        // names them must distinguish them. The prototype chain below cannot:
        // every range has one prototype, so without this every range satisfied
        // every `Range.<...>`, and two spellings that name different intervals
        // were the same type.
        if (isRangeShapeName(t.LibraryName)) {
          if (!rangeShapeMatches(value, t.LibraryName)
              || !rangeMatchesBoundArguments(value, t.LibraryName, t.Arguments)) return false;
          const element = t.Arguments[0];
          if (element === undefined || typeof element === 'number' || element.Kind === 'any'
              || element.Kind === 'parameter') return true;
          const range = value as import('../intrinsics/Range.mts').RangeObject;
          // RangeBounds is an endpoint-reading interface. A concrete shape
          // additionally retains the invariant domain of its specialization.
          if (t.LibraryName !== 'RangeBounds') {
            const actual = RuntimeTypeOf(value) as Extract<TypeRecord, { Kind: 'nominal' }>;
            const domain = actual.Arguments[0];
            if (typeof domain === 'number' || !domain || !SameType(domain, element)) return false;
          }
          for (const endpoint of [range.RangeStart, range.RangeEnd]) {
            if (endpoint === undefined) continue;
            if (!Q(yield* isMember(endpoint, element))) return false;
          }
          return true;
        }
        // #sec-span-type: a window's membership is NOT a prototype-chain
        // question — there is no `Span` global and no window prototype, a
        // window being a way of viewing storage rather than a class of object.
        //
        // Nor is it "does this coerce". An owned array is ASSIGNABLE to
        // `Span.<T>` and is not one, exactly as the literal 5 is assignable to
        // `uint8` while `5 is uint8` is *false*: the boundary converts, and
        // #sec-span-coercion says that conversion MATERIALIZES. Answering true
        // here would mean no conversion was needed, so no window would ever be
        // built and the liveness rule would have nothing to attach to.
        //
        // So the test is: is this value a window, and is it a window of T.
        if (t.LibraryName === 'Span') {
          const element = (t.Arguments.length > 0 ? t.Arguments[0] : { Kind: 'any' as const }) as TypeRecord;
          const spanBacking = ArraySpanBackingOf(value as unknown as object);
          // An array whose elements are a buffer's bytes is an array, which
          // coerces to a window rather than being one.
          const viewBacking = isArrayExoticObject(value) ? undefined : ArrayViewBackingOf(value as unknown as object);
          const backingElement = spanBacking?.Element ?? viewBacking?.Element;
          // A read-only window is not a `Span`: a `Span` may be written through.
          if (backingElement === undefined || spanBacking?.ReadOnly) {
            return false;
          }
          return element.Kind === 'any' || SameType(backingElement, element);
        }
        // #sec-readonly-span-type: is this value a read-only window, and does it
        // carry exactly T. A window that carries a narrower type is not a MEMBER
        // of `ReadonlySpan.<T>`; it COERCES to one, and the coercion makes the
        // window that carries T - as an array is not a member of `Span.<T>` and
        // coerces to it.
        if (t.LibraryName === 'ReadonlySpan') {
          const element = (t.Arguments.length > 0 ? t.Arguments[0] : { Kind: 'any' as const }) as TypeRecord;
          const spanBacking = ArraySpanBackingOf(value as unknown as object);
          if (spanBacking === undefined || !spanBacking.ReadOnly) {
            return false;
          }
          return element.Kind === 'any' || SameType(spanBacking.Element, element);
        }
        let protoValue: Value;
        const intrinsic = intrinsicPrototypes[t.LibraryName];
        if (intrinsic) {
          protoValue = surroundingAgent.currentRealmRecord.Intrinsics[intrinsic];
        } else {
          const ref = Q(yield* ResolveTypeName(Value(t.LibraryName)));
          const ctor = Q(yield* GetValue(ref));
          if (!(ctor instanceof ObjectValue)) return false;
          protoValue = Q(yield* Get(ctor, Value('prototype')));
        }
        if (!(protoValue instanceof ObjectValue)) {
          return false;
        }
        let proto = Q(yield* value.GetPrototypeOf());
        let onChain = false;
        while (proto instanceof ObjectValue) {
          if (proto === protoValue) {
            onChain = true;
            break;
          }
          proto = Q(yield* proto.GetPrototypeOf());
        }
        if (!onChain) {
          return false;
        }
        // proposal-runtime-types #sec-issubtype: "a generic class is invariant
        // in its arguments, so `Map.<string, uint8>` is a subtype of no other
        // instantiation of `Map`" - which names `Map` as its own example. The
        // prototype walk above cannot tell two instantiations apart: every Map
        // has one prototype, so without this every Map satisfied every
        // `Map.<...>`, and `new Map() is Map.<string, uint8>` was *true* for a
        // collection carrying no types at all. Exactly the defect the range and
        // window cases above exist to prevent, one family along.
        //
        // Decided by the STAMP rather than by inspecting the contents, which is
        // the choice worth recording. Inspecting would be the array's answer -
        // `[1,2,3] is [].<uint8>` walks elements - and it is wrong here for
        // three reasons. It is O(n) per test, in the positions `is` is read
        // from: narrowing, a `when` arm, a `catch` match, each of which can sit
        // in a loop. Its answer is invalidated by the next `set`, so a narrowing
        // cannot be relied on downstream. And it would licence the unsoundness
        // invariance exists to prevent: what a container will ACCEPT NEXT is not
        // a function of what it currently holds, so an untyped map whose entries
        // happen to fit is not a `Map.<string, uint8>` - it will take anything
        // on its next store.
        //
        // An argument written `any` admits any instantiation, matching the
        // family top the relations give (`Set.<any>`, `Map.<any, any>`) and the
        // window's treatment of `Span.<any>` above.
        if (COLLECTION_LIBRARY_NAMES.has(t.LibraryName) && t.Arguments.length > 0) {
          const stamped = (value as { TypedCollection?: readonly (TypeRecord | number)[] }).TypedCollection;
          if (stamped === undefined || stamped.length !== t.Arguments.length) {
            return false;
          }
          return t.Arguments.every((want, i) => {
            if (typeof want !== 'number' && (want as TypeRecord).Kind === 'any') {
              return true;
            }
            const have = stamped[i];
            if (typeof want === 'number' || typeof have === 'number') {
              return want === have;
            }
            return SameType(have as TypeRecord, want as TypeRecord);
          });
        }
        return true;
      }
      return false;
    }
    case 'object': {
      // A composite has an immutable content-derived type. Admission is
      // check-only, including through an interface's structural form.
      // Never collect backing stores or perform an observable member read.
      if (CompositeTypeRecordOf(value)) return CompositeMembership(value, t);
      // #sec-isoftype: structural membership reads the value's properties.
      if (!(value instanceof ObjectValue)) {
        return false;
      }
      if (t.Construct) {
        if (!Q(yield* AdmitsConstructOperation(value, t.Construct))) return false;
      }
      if (t.Call) {
        if ((value as { IsClassConstructor?: Value }).IsClassConstructor === Value.true) return false;
        if (!Q(yield* isMember(value, t.Call))) return false;
      }
      // FIRST, the step the ~parameterized~ arm below already applies: "If
      // IsSubtype(RuntimeTypeOf(value), _t_, << >>) is *true*, return *true*."
      // A value that already carries a runtime type satisfying the target needs
      // no structural walk, and for a PROXY the walk is not merely redundant but
      // wrong: reading each member runs the `get` trap, so binding
      // `const p: P = new Proxy.<P>(...)` called every trap eagerly, and a
      // handler answering for one key answered for all of them. The proxy's type
      // is the one it was given, which is what the slot says.
      const carriedRuntime = (value as { RuntimeType?: TypeRecord }).RuntimeType;
      if (carriedRuntime && !(t.IndexSignatures.length && isOrdinaryObject(value)) && IsSubtype(carriedRuntime, t, [])
          && (!storage || (!MayRequireCallableMaterialization(carriedRuntime, t) && !MayRequireTupleDefaults(t)))) {
        return true;
      }
      for (const p of t.Properties) {
        const key = propertyKeyValue(p.key);
        const present = Q(yield* HasProperty(value, key));
        if (present === Value.false) {
          if (!p.optional) {
            return false;
          }
          continue;
        }
        let pv: Value;
        let data: OrdinaryDataObservation | undefined;
        if (observations) {
          const input = Q(yield* ObserveStructuralValue(value, key, observations));
          pv = input.value;
          data = input.data;
        } else {
          const observedData = storage ? ordinaryDataObservation(value, key) : undefined;
          pv = Q(yield* Get(value, key));
          data = observedData && SameValue(observedData.value, pv) ? observedData : undefined;
        }
        const childStart = storage?.length;
        const admitted = storage ? {} as UnionMemberAdmission : undefined;
        const child = ElementSequenceObservation(sequence, p.key, pv, p.type);
        if (!Q(yield* isMember(pv, p.type, storage, admitted, child))) {
          return false;
        }
        storage?.push({ kind: 'property', object: value, key: p.key, type: p.type, value: pv, admittedType: admitted?.member ?? p.type, construction: admitted?.construction, optional: p.optional, descendants: storage.slice(childStart), data });
      }
      // Index signatures constrain every own enumerable key not already named.
      if (t.IndexSignatures.length > 0) {
        const named = new Set(t.Properties.map((p) => p.key));
        const keys = Q(yield* value.OwnPropertyKeys());
        for (const k of keys) {
          const name = k instanceof JSStringValue ? k.stringValue() : k;
          if (named.has(name)) continue;
          const matching = [];
          for (const ix of t.IndexSignatures) {
            if (keyAdmittedBy(name, ix.Key)) matching.push(ix.Value);
          }
          if (!matching.length) continue;
          const desc = Q(yield* value.GetOwnProperty(k));
          if (!(desc instanceof Descriptor) || desc.Enumerable !== Value.true) continue;
          // Overlapping signatures constrain the same observation, even for
          // a standalone membership test without an admission journal.
          let kv: Value;
          let data: OrdinaryDataObservation | undefined;
          let accessor: Descriptor | undefined;
          if (storage || observations) {
            const input = Q(yield* ObserveStructuralValue(value, k, observations));
            kv = input.value;
            data = input.data;
            accessor = input.accessor;
          } else {
            kv = Q(yield* Get(value, k));
          }
          for (const contract of matching) {
            const childStart = storage?.length;
            const admitted = storage ? {} as UnionMemberAdmission : undefined;
            const child = ElementSequenceObservation(sequence, name, kv, contract);
            if (!Q(yield* isMember(kv, contract, storage, admitted, child))) return false;
            storage?.push({ kind: 'property', object: value, key: name, type: contract, value: kv, admittedType: admitted?.member ?? contract, construction: admitted?.construction, optional: true, descendants: storage.slice(childStart), data, indexedAccessor: accessor });
          }
        }
      }
      if (t.Properties.length || t.IndexSignatures.length) {
        const keyed = t.Call || t.Construct ? { Kind: 'object' as const, Properties: t.Properties, IndexSignatures: t.IndexSignatures } : t;
        storage?.push({ kind: 'object', object: value, type: keyed });
      }
      return true;
    }
    case 'function': {
      // #sec-isoftype, the ~function~ case: "the check confirms only that the
      // value is callable and that the signature it declares is assignable to
      // the target, which admits `any`" - the declared signature being what
      // RuntimeTypeOf now answers for a callable, and the admission of an
      // untyped one being #sec-issignaturesubtype step 1 (an [[Untyped]]
      // signature is the catch-all). Callability alone admitted a
      // `(x: string) => string` at a `(x: uint8) => uint8` slot; the checker
      // refused the same where it could see it.
      if (!IsCallable(value)) {
        return false;
      }
      const target = Q(yield* CompleteCallableConstraints(t));
      let declared = RuntimeTypeOf(value);
      const context = surroundingAgent.runningExecutionContext;
      const savedEnvironment = context.LexicalEnvironment;
      const environment = (value as { Environment?: typeof savedEnvironment }).Environment;
      const capturedFrame = (value as { TypeParameterFrame?: Map<string, TypeRecord> }).TypeParameterFrame;
      if (environment) context.LexicalEnvironment = environment;
      if (capturedFrame) pushTypeParameterFrame(capturedFrame);
      try {
        declared = Q(yield* CompleteCallableConstraints(declared, environment !== undefined));
      } finally {
        if (capturedFrame) popTypeParameterFrame();
        context.LexicalEnvironment = savedEnvironment;
      }
      if (IsAssignable(declared, target)) {
        return true;
      }
      // The function's own scope says which class its signature means.
      if (environment) {
        declared = InstantiateCheckedBindings(new Map([['result', declared]]), environment).get('result')!;
        if (IsAssignable(declared, target)) return true;
      }
      // #sec-this-adoption at the boundary: a NON-ARROW function whose signature
      // declares no `this` adopts the target's [[ThisType]] - an interface's
      // method member carries `this`, and a plain function stored there IS
      // called with that `this`. The checker reads the same way (a method
      // literal, a `function` expression, or a function reference at the
      // member all pass; an arrow is refused, having no `this` of its own).
      // Read here rather than stamped at creation, because the checker adopts
      // for a reference as readily as for a literal.
      if (declared.Kind === 'function' && (value as { ThisMode?: string }).ThisMode !== 'lexical') {
        const targetSignatures = (t as { Signatures: readonly { ThisType?: TypeRecord }[] }).Signatures;
        const wantedThis = targetSignatures.find((g) => g.ThisType !== undefined)?.ThisType;
        if (wantedThis !== undefined) {
          const adopted = {
            ...declared,
            Signatures: (declared as { Signatures: readonly { ThisType?: TypeRecord }[] }).Signatures
              .map((g) => (g.ThisType === undefined ? { ...g, ThisType: wantedThis } : g)),
          } as unknown as TypeRecord;
          return IsAssignable(adopted, target);
        }
      }
      return false;
    }
    default:
      return false;
  }
}

export function primitiveMembership(value: Value, name: string, args: readonly (TypeRecord | number)[]): boolean {
  // proposal-runtime-types #sec-vector-types: a vector's membership is decided
  // by the Type Record it carries and nothing else, which RuntimeTypeOf and
  // IsOfType already do before reaching here. A value that is not a vector is
  // not a MEMBER of a vector type - it may CONVERT to one by the broadcast of
  // #sec-vector-lanes, which is a different question and is
  // CheckedConvertValue's.
  //
  // Answering it here is what breaks a cycle: without this case the name fell
  // to a default that asked CheckedConvertValue, whose broadcast branch asks
  // IsOfType, which came back here. The stack overflowed rather than reporting.
  if (name === 'vector') {
    return false;
  }
  // proposal-runtime-types #sec-the-type-type: the values of `type` are the
  // Type Objects. `type` is itself a type, so the Type Object FOR `type` is
  // among them - the clause's own recursive case, which follows from asking
  // what the value is rather than what it names.
  if (name === 'type') {
    return TypeObjectOfDenotation(value) !== undefined || BuilderOperand(value) !== undefined;
  }
  // proposal-runtime-types #sec-complex-types: the values of `complex.<T>` are
  // "the ordered pairs of a real part and an imaginary part, each a value of
  // _T_", so membership is being such a pair over the same component type. A
  // pair carries the component its constructor gave it; one built by the bare
  // `complex(re, im)` constructor carries none and is a `complex.<number>`,
  // since "the bare name `complex` is `complex.<number>`".
  // #sec-binary-floating-point-types: a float128's values are the format's, and
  // this engine carries them as software pairs, so membership is being one.
  if (name === 'float128') {
    return isFloat128Object(value);
  }
  // proposal-runtime-types #sec-rational-types: "For each positive integer N,
  // `rational.<N>` is a value type" - each width a type of its own, the bare
  // `rational` being `rational.<64>`. A rational carries the type it was built
  // at, so membership is carrying this width. Without this case the name fell to
  // the default, which knew only the bare type: a `rational.<8>` value failed a
  // `rational.<8>` annotation and passed a `rational` one.
  if (name === 'rational') {
    return isRationalObject(value)
      && rationalWidthOf((value as { TypeRecord?: unknown }).TypeRecord) === rationalWidthOf({ Arguments: args });
  }
  if (name === 'complex') {
    if (!isComplexObject(value)) {
      return false;
    }
    const component = (args[0] as TypeRecord | undefined) ?? makePrimitive('number');
    const carried = ((value as { ComplexComponent?: TypeRecord }).ComplexComponent) ?? makePrimitive('number');
    return SameType(carried, component);
  }
  switch (name) {
    // proposal-runtime-types #sec-null-and-undefined-types: `undefined` is "the
    // type whose one value is *undefined*", so membership is exactly that one
    // value. Without this case the name fell to the default below, which asks
    // whether the value CONVERTS, and *undefined* converts to nothing - so a
    // value was not a member of the very type RuntimeTypeOf reports for it.
    case 'undefined':
      return value === Value.undefined;
    case 'null':
      return value === Value.null;
    case 'uint':
    case 'int':
    case 'float16':
    case 'float32':
    case 'float64': {
      // #sec-value-types: numeric value types have their own values; a plain
      // Number is not a member of a numeric value type, and a typed number is a
      // member only of its own type (#sec-value-types gives these values distinct identity).
      if (!(value instanceof TypedNumberValue)) {
        return false;
      }
      let r = (value as TypedNumberValue).TypeRecord as TypeRecord;
      // #sec-primitive-metadata, the branding rule: a parameterized type is a
      // subtype of its base, so a value carrying `float64.<{ min: 0 }>` IS a
      // float64 — which is what lets a constructed value satisfy its own
      // type's base check, and what the construction boundary produces.
      if (r.Kind === 'parameterized') {
        r = r.Base;
      }
      return r.Kind === 'primitive' && r.Name === name
        && r.Arguments.length === args.length
        && r.Arguments.every((a, i) => a === args[i]);
    }
    case 'number': {
      // A plain Number is `number` and
      // a value type's value is not, which is what this arm existed to say. But
      // it said it by excluding EVERY carried value, and a value of
      // `number.<M>` is necessarily carried - the parameterization is what the
      // value carries - so a value of a `number` parameterization was not a
      // value of `number`. That contradicts the branding rule of
      // #sec-parameterized-types, "a parameterized type is a subtype of its
      // base, so the brand is shed freely on the way up", which the numeric
      // value types' arm above already implements by shedding [[Base]] before
      // comparing.
      //
      // It surfaced through the cast: with a cast declared on `number`, the
      // crossing's stamped result failed the base check of the boundary that
      // received it, so DECLARING a cast broke assignments that had worked
      // without one. Shedding here is the same rule the arm above applies, and
      // it still refuses a float64 or a uint8, whose shed name is not `number`.
      if (value instanceof TypedNumberValue) {
        let r = (value as TypedNumberValue).TypeRecord as TypeRecord;
        if (r.Kind === 'parameterized') {
          r = r.Base;
        }
        return r.Kind === 'primitive' && r.Name === 'number';
      }
      return value instanceof NumberValue;
    }
    case 'string':
      return value instanceof JSStringValue;
    case 'boolean':
      return value instanceof BooleanValue;
    case 'bigint':
      return value instanceof BigIntValue;
    case 'symbol':
      return value instanceof SymbolValue;
    case 'object':
      return value instanceof ObjectValue;
    default:
      return false;
  }
}

function literalBase(kind: ParseNode.LiteralType['kind']): TypeRecord {
  switch (kind) {
    case 'number': return makePrimitive('number');
    case 'string': return makePrimitive('string');
    case 'boolean': return makePrimitive('boolean');
    case 'bigint': return makePrimitive('bigint');
    default: return anyType;
  }
}

/**
 * A type argument as the record wants it: a numeric literal type is a WIDTH or a
 * LANE COUNT rather than a type - `int.<8>` carries the number 8, not a literal
 * type of 8 - so it is unwrapped here. Exported because an application in
 * EXPRESSION position resolves its arguments the same way, and a family record
 * built with a literal type where a number belongs has no layout at all.
 */
export function toNumericArgument(record: TypeRecord): TypeRecord | number {
  if (record.Kind === 'literal' && record.Value instanceof NumberValue) {
    return R(record.Value);
  }
  return record;
}

/**
 * Evaluates a Type parse node to a Type Record. Computed types, qualified
 * names, generic aliases, and the remaining forms are not handled here; they
 * throw a TypeError for now.
 */

/**
 * proposal-runtime-types (primitivemetadata.md): the metadata VALUE a metadata
 * parameterization carries, built from the object type written as its argument.
 * Each field's type is a literal, and the value is that literal's value, so
 * `{ unit: "m" }` yields an object with a `unit` of `"m"`. The object is frozen and
 * null-prototyped: a meta type's hooks read it, and the specification requires them
 * to be pure functions of their arguments.
 */
/** Projection never publishes a partial record after an invalid or pending leaf. */
export type MetadataProjection = { status: 'complete'; value: unknown }
  | { status: 'pending' }
  | { status: 'invalid'; type: TypeRecord };

export function ProjectMetadataValueFromType(t: TypeRecord, shape?: TypeRecord): MetadataProjection {
  if (shape?.Kind === 'nominal') shape = shape.Structure ?? shape;
  if (t.Kind === 'parameter' || t.Kind === 'deferred') return { status: 'pending' };
  // The null singleton is represented as a primitive type, not a literal.
  if (t.Kind === 'primitive' && t.Name === 'null') return { status: 'complete', value: Value.null };
  if (t.Kind === 'literal') {
    const value = t.Value;
    if (value === Value.undefined || value instanceof ObjectValue
        && !isRationalObject(value) && !isDecimalObject(value) && !isFloat128Object(value) && !isComplexObject(value)) {
      return { status: 'invalid', type: t };
    }
    return { status: 'complete', value: NormalizeMetadataRecord(value, shape, undefined, false, t.SourceText) };
  }
  if (t.Kind === 'pattern') {
    return { status: 'complete', value: Object.freeze(Object.assign(Object.create(null), {
      __pattern: true, source: t.Source, flags: t.Flags,
    })) };
  }
  if (t.Kind === 'range') {
    if (t.Start !== undefined && !IsMetadataAtom(t.Start) || t.End !== undefined && !IsMetadataAtom(t.End)) {
      return { status: 'invalid', type: t };
    }
    return { status: 'complete', value: Object.freeze(Object.assign(Object.create(null), {
      __range: true,
      start: t.Start === undefined ? undefined : NormalizeMetadataRecord(t.Start, MetadataRangeElementShape(shape), undefined, false, t.StartSource),
      end: t.End === undefined ? undefined : NormalizeMetadataRecord(t.End, MetadataRangeElementShape(shape), undefined, false, t.EndSource),
      startBound: t.StartBound, endBound: t.EndBound,
    })) };
  }
  if (t.Kind === 'object' || t.Kind === 'tuple') {
    const result: Record<string | symbol, unknown> | unknown[] = t.Kind === 'object' ? Object.create(null) : [];
    let pending = false;
    const entries = t.Kind === 'object'
      ? t.Properties.map((p) => ({ key: MetadataStorageKey(p.key), type: p.type,
        shape: shape?.Kind === 'object' ? shape.Properties.find((q) => q.key === p.key)?.type : undefined }))
      : t.Elements.map((e, i) => ({ key: String(i), type: e.Type,
        shape: shape?.Kind === 'tuple' ? shape.Elements[i]?.Type : shape?.Kind === 'array' ? shape.Element : undefined }));
    for (const entry of entries) {
      const projected = ProjectMetadataValueFromType(entry.type, entry.shape);
      if (projected.status === 'invalid') return projected;
      if (projected.status === 'pending') pending = true;
      else (result as Record<string | symbol, unknown>)[entry.key] = projected.value;
    }
    return pending ? { status: 'pending' } : { status: 'complete', value: Object.freeze(result) };
  }
  return { status: 'invalid', type: t };
}

/** A family names the registered constraint shape, not merely one owned key.
 * Structural identity is required: gradual mutual subtyping through `any`
 * does not identify a declaration's shape or erase supplied nested values.
 */
export function MetaTypeNamedByArgument(t: TypeRecord, base?: TypeRecord): object | undefined {
  if (t.Kind !== 'object' || t.Properties.some((p) => p.type.Kind === 'literal')) return undefined;
  // Owning one key does not make every nonliteral record that meta type.
  // A named family denotes the registered constraint shape itself.
  for (const property of t.Properties) {
    const owner = MetaTypeClaiming(property.key);
    const shape = owner && MetadataShape(owner, base);
    if (shape && SameTypeStructural(t, shape)) return owner;
  }
  return undefined;
}

/** The metadata record of a metadata object computed by a builder: its own string-keyed data, nested objects as nested records. */
function* MetadataRecordFromObjectValue(value: ObjectValue): PlainEvaluator<MetadataRecord> {
  return NormalizeMetadataRecord(Q(yield* SnapshotMetadataValue(value, true)));
}

export function ProjectMetadataObjectFromType(t: TypeRecord, base?: TypeRecord): MetadataProjection {
  if (t.Kind === 'parameter' || t.Kind === 'deferred') return { status: 'pending' };
  if (t.Kind !== 'object') return { status: 'invalid', type: t };
  const fields: Record<string | symbol, unknown> = Object.create(null);
  let pending = false;
  for (const property of t.Properties) {
    if (property.key === 'where' && property.type.Kind === 'literal' && IsAdmittedWherePredicate(property.type.Value)) {
      fields.where = property.type.Value;
      continue;
    }
    const owner = MetaTypeClaiming(property.key);
    let shape = owner ? MetadataShape(owner, base) : undefined;
    if (shape?.Kind === 'nominal') shape = shape.Structure ?? shape;
    const projected = ProjectMetadataValueFromType(property.type,
      shape?.Kind === 'object' ? shape.Properties.find((q) => q.key === property.key)?.type : undefined);
    if (projected.status === 'invalid') return projected;
    if (projected.status === 'pending') pending = true;
    else fields[MetadataStorageKey(property.key)] = projected.value;
  }
  return pending ? { status: 'pending' } : { status: 'complete', value: NormalizeMetadataRecord(fields) };
}

export function MetadataObjectFromType(t: TypeRecord, base?: TypeRecord): MetadataRecord | ThrowCompletion {
  if (MetaTypeNamedByArgument(t, base)) return Object.freeze(Object.create(null)) as MetadataRecord;
  const projected = ProjectMetadataObjectFromType(t, base);
  if (projected.status !== 'complete') {
    return Throw.TypeError(projected.status === 'pending'
      ? 'the metadata value is not yet available' : 'the written value is not in the metadata value language');
  }
  return projected.value as MetadataRecord;
}

/**
 * proposal-runtime-types #sec-compile-time-evaluability: "Evaluation is confined
 * to checking and READS DECLARATIONS RATHER THAN RUN-TIME BINDINGS."
 *
 * A type annotation naming a class reads that class's DECLARATION. The engine
 * resolved it through ResolveBinding and GetValue, which is the run-time
 * binding, so a name in its temporal dead zone was refused - and a class's own
 * binding is in its dead zone for the whole of its declaration. That made
 * `class N { next: N | null; }` a ReferenceError, along with a forward
 * reference to a class declared later and a self-referential alias, while a
 * METHOD signature naming the same class worked, because a signature is not
 * resolved at declaration and a field's type is.
 *
 * This finds the declaration by walking the parse tree the annotation sits in.
 * The nominal record it builds is keyed on the DECLARATION node, which is what
 * SameType compares, so the record built here and the one built after the class
 * is initialized are the same type.
 */
function declarationNamed(from: ParseNode, name: string): ParseNode | null {
  const seen = new Set<ParseNode>();
  let node: ParseNode | undefined = from;
  while (node && !seen.has(node)) {
    seen.add(node);
    if ((node.type === 'ClassDeclaration' || node.type === 'ClassExpression') && node.BindingIdentifier?.name === name) return node;
    const lists = [
      (node as { StatementList?: readonly ParseNode[] }).StatementList,
      (node as { ScriptBody?: { StatementList?: readonly ParseNode[] } }).ScriptBody?.StatementList,
      (node as { ModuleBody?: { ModuleItemList?: readonly ParseNode[] } }).ModuleBody?.ModuleItemList,
      (node as { FunctionStatementList?: readonly ParseNode[] }).FunctionStatementList,
    ];
    for (const list of lists) {
      for (const item of list ?? []) {
        const declared = item as {
          type?: string,
          BindingIdentifier?: { name?: string },
          Declaration?: { type?: string, BindingIdentifier?: { name?: string } },
        };
        const inner = declared.type === 'ExportDeclaration' ? declared.Declaration : declared;
        if (!inner) {
          continue;
        }
        if ((inner.type === 'ClassDeclaration' || inner.type === 'TypeAliasDeclaration' || inner.type === 'InterfaceDeclaration' || inner.type === 'FunctionDeclaration')
            && inner.BindingIdentifier?.name === name) {
          return inner as unknown as ParseNode;
        }
      }
    }
    node = (node as { parent?: ParseNode }).parent;
  }
  return null;
}

const openComputedTypes = new WeakMap<EnvironmentRecord, WeakMap<ParseNode, object>>();
/** A call that reads a parameter without an argument is carried, and evaluated by _resolve_ once each parameter it reads has one. */
function pendingComputedType(node: ParseNode.ComputedType,
  resolve: () => PlainEvaluator<TypeRecord> = () => TypeNodeToTypeRecord(node)): TypeRecord | undefined {
  const context = surroundingAgent.runningExecutionContext;
  const Environment = context.LexicalEnvironment;
  const family = deferredFamilyDefault(node, lookupTypeParameter);
  if (family) return { ...family, DefaultEnvironment: Environment } as TypeRecord;
  const record = deferredOverUnboundParameter(node, lookupTypeParameter);
  if (record?.Kind !== 'deferred') return undefined;
  let identities = openComputedTypes.get(Environment);
  if (!identities) openComputedTypes.set(Environment, identities = new WeakMap());
  let Identity = identities.get(node);
  if (!Identity) identities.set(node, Identity = {});
  const parameters = record.OperandNames!.map((name) => typeParameterDeclaredAs(name, node));
  const captured: CapturedTypeContext = { Environment, PrivateEnvironment: context.PrivateEnvironment, TypeParameterFrame: currentTypeParameterFrame(),
    TypeParameterList: parameters.filter((parameter) => parameter !== undefined), Realm: context.Realm, ScriptOrModule: context.ScriptOrModule };
  const application = OpenApplicationRecord({ Identity, Name: node.sourceText, Record: record,
    * Apply(args) {
      const bindings = new Map<string, TypeRecord>();
      for (const [i, name] of record.OperandNames!.entries()) {
        Q(yield* BindTypeParameterTyped(bindings, name, args[i]!, parameters[i]));
      }
      return yield* InCapturedTypeContext(captured, resolve, bindings);
    } }, record.Operands as readonly TypeRecord[]);
  RetainOpenApplication(application);
  return application;
}

/** The type parameter that _name_ denotes where _node_ is written. */
function typeParameterDeclaredAs(name: string, node: ParseNode): ParseNode.TypeParameter | undefined {
  for (let at: ParseNode | undefined = node; at; at = at.parent) {
    const list = (at as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters?.TypeParameterList;
    const declared = Array.isArray(list) ? list.find((parameter) => parameter.BindingIdentifier.name === name) : undefined;
    if (declared) return declared;
  }
  return undefined;
}

/** A scalar default is an argument at its declared kind. A constraint or pack default denotes a type. */
export function ResolveTypeParameterSource(node: ParseNode.Type,
  parameter = node.parent?.type === 'TypeParameter' ? node.parent : undefined): PlainEvaluator<TypeRecord> {
  return parameter && parameter.TypeParameterDefault === node && !parameter.IsVariadic
    ? ResolveWrittenTypeArgument(node, parameter) : TypeNodeToTypeRecord(node);
}

// Read a saved constant from its actual binding, without re-evaluating
// its initializer. A type parameter still requires a type denotation.
function* integerArgument(node: ParseNode.Type): PlainEvaluator<TypeRecord | undefined> {
  if (node.type !== 'TypeReference' || node.TypeArguments || node.TypeName.MemberNames.length) return undefined;
  const head = node.TypeName.IdentifierReference;
  const declaration = ResolveBindingDeclaration(head, head.name);
  if (declaration?.kind !== 'const') return undefined;
  const name = Value(head.name);
  const ref = Q(yield* ResolveTypeName(name));
  if (!(ref.Base instanceof EnvironmentRecord)) return undefined;
  const binding = RefBindingHolder(ref.Base, name)?.bindings.get(name);
  if (!binding || binding.mutable || binding.indirect || binding.refLocation
      || !(IsIntegerConstantBinding(declaration.node) || HasFixedInteger(binding))) return undefined;
  const value = Q(yield* GetValue(ref));
  if (!(value instanceof NumberValue || value instanceof TypedNumberValue)) return undefined;
  return literalTypeOf(value);
}

/** Evaluate the written argument in its caller. When distribution is pending,
 * record the builder result's kind and let the actual receiving slot check it. */
export function* ResolveWrittenTypeArgument(argument: ParseNode.Type, parameter?: ParseNode.TypeParameter,
  recordKind?: (value: boolean) => void): PlainEvaluator<TypeRecord> {
  const core = typeArgumentCore(argument);
  if (parameter?.IsValueParameter) {
    const saved = Q(yield* integerArgument(core));
    if (saved) return saved;
  }
  if (parameter && core.type === 'TypeReference' && !core.TypeArguments) {
    // An erased receiver can select either role. A false answer must also
    // override a same-spelled declaration at the use site.
    return yield* TypeNodeToTypeRecord(argument, (parameter.Arity ?? 0) > 0);
  }
  if ((recordKind || parameter?.IsValueParameter) && core.type === 'ComputedType' && !(argument as { IsSpread?: boolean }).IsSpread) {
    const deferred = pendingComputedType(core, () => ResolveWrittenTypeArgument(argument, parameter));
    if (deferred) return deferred;
    const completion = EnsureCompletion(yield* evaluateComputedType(core, true));
    if (completion.Type !== 'normal') return completion;
    const value = completion.Value;
    if (BuilderOperand(value)) return Throw.TypeError('a generic argument requires a completed type');
    recordKind?.(!isTypeObject(value));
    if (isTypeObject(value)) {
      if (!recordKind) return Throw.TypeError('$1 is not a value of the declared parameter domain', value);
      return TypeResultContextOf(completion) ?? value.TypeRecord;
    }
    return { Kind: 'literal', Value: value, Base: RuntimeTypeOf(value) };
  }
  return yield* TypeNodeToTypeRecord(argument);
}

const typeResolutionPaths = new WeakMap<object, { nodes: ParseNode.Type[], region: object }>();

export function TypeNodeToTypeRecord(node: ParseNode.Type, asDeclaration?: boolean): PlainEvaluator<TypeRecord> {
  return CallEvaluator(TypeNodeToTypeRecordScoped(node, asDeclaration));
}

/** #sec-patternmatches. Resolve names with normal type precedence, retaining
 * a RegExp value for the pattern operation without reading the binding twice. */
export function ResolvePatternType(node: ParseNode.Type): PlainEvaluator<TypeRecord> {
  return CallEvaluator(TypeNodeToTypeRecordScoped(node, undefined, true));
}

function* TypeNodeToTypeRecordScoped(node: ParseNode.Type, asDeclaration?: boolean, pattern = false): PlainEvaluator<TypeRecord> {
  // #sec-value-classes: the bound a value class implies for a type parameter that a field's type
  // mentions. It is the type `value` itself and not the name, so no binding called `value` in
  // scope of the class can stand in for it.
  if ((node as { ImpliedValueBound?: boolean }).ImpliedValueBound === true) {
    return makePrimitive('value', []);
  }
  const context = surroundingAgent.runningExecutionContext;
  const enclosing = typeResolutionPaths.get(context);
  const path = enclosing ?? { nodes: [], region: {} };
  typeResolutionPaths.set(context, path);
  const parent = path.nodes[path.nodes.length - 1];
  const region = path.region;
  // A structural back edge cannot supply an unfinished type as an input to
  // another computation or application. Such dependencies keep their budget.
  if (['ComputedType', 'KeyOfType', 'IndexedAccessType', 'ParameterizedType'].includes(node.type)
      || parent?.type === 'TypeReference' && parent.TypeArguments?.TypeArgumentList.includes(node)
      || node.parent?.type === 'TypeOperatorExpression') path.region = {};
  path.nodes.push(node);
  try {
    return yield* TypeNodeToTypeRecordBody(node, asDeclaration, pattern);
  } finally {
    path.nodes.pop();
    path.region = region;
    if (!enclosing) typeResolutionPaths.delete(context);
  }
}

function* TypeNodeToTypeRecordBody(node: ParseNode.Type, asDeclaration?: boolean, pattern = false): PlainEvaluator<TypeRecord> {
  const parent = node.parent;
  asDeclaration ??= isHigherKindedArgument(node, (name) => declarationNamed(node, name) ?? undefined)
    || parent?.type === 'TypeParameter' && parent.TypeParameterDefault === node && (parent.Arity ?? 0) > 0;
  // An executable type computation cannot be discharged by an enclosing
  // structural constraint cycle, including one reached through an alias.
  if (node.type === 'ComputedType') interfaceConstraintComputation = {};
  let type = Q(yield* TypeNodeToTypeRecordUnchecked(node, asDeclaration, pattern));
  if (type.Kind === 'nominal') {
    let conflict: ReturnType<typeof Throw.TypeError> | undefined;
    type = MergePartialStructures(type, RuntimePartialContributions(type.DeclarationIdentity ?? type.Declaration), (key, unproved) => {
      conflict ??= Throw.TypeError(unproved ? 'cannot establish the inherited overload obligations of $1' : '$1 is already declared on this type', propertyKeyValue(key));
    });
    if (conflict) return conflict;
  }
  const invalidRest = invalidTupleRest(type);
  if (invalidRest) return Throw.TypeError('$1', Value(`a tuple rest operand must be an array or tuple type, got ${displayType(invalidRest)}`));
  if (type.Kind !== 'parameterized') return type;
  return { ...type, Metadata: Q(yield* CheckMetadataRecord(type.Metadata, type.Base)) };
}

function* TypeNodeToTypeRecordUnchecked(node: ParseNode.Type, asDeclaration: boolean, pattern = false): PlainEvaluator<TypeRecord> {
  // #sec-matchspecializationpattern: expose the constructor without applying
  // defaults or materializing a specialization merely to inspect a pattern.
  if ((node as ParseNode).type === 'TypeName') {
    const name = node as unknown as ParseNode.TypeName;
    const ref = Q(yield* ResolveTypeName(Value(name.IdentifierReference.name)));
    let value = Q(yield* GetValue(ref));
    for (const member of name.MemberNames) {
      value = Q(yield* Get(value as ObjectValue, Value(member.name)));
    }
    const type = isTypeObject(value) ? value : value instanceof ObjectValue ? LookupClassType(value) : undefined;
    if (type && isTypeObject(type)) return type.TypeRecord;
    if (name.MemberNames.length === 0) {
      const library = libraryTypeRecord(name.IdentifierReference.name);
      if (library && (value === (surroundingAgent.currentRealmRecord.Intrinsics as unknown as Record<string, unknown>)[`%${name.IdentifierReference.name}%`]
        || Q(yield* UsesIntrinsicDeclaration({ TypeName: name } as ParseNode.TypeReference, name.IdentifierReference.name)))) return library;
    }
    return Throw.TypeError('$1 does not expose nominal type arguments', Value(name.IdentifierReference.name));
  }
  const pendingDeclarationDefault = deferredDeclarationDefault(node, (name) => lookupTypeParameter(name, node));
  if (pendingDeclarationDefault) {
    return { ...pendingDeclarationDefault, DefaultEnvironment: surroundingAgent.runningExecutionContext.LexicalEnvironment } as TypeRecord;
  }
  if (node.type === 'TypeReference' && !node.TypeArguments && node.TypeName.MemberNames.length === 0
      && asDeclaration) {
    const intrinsic = intrinsicDeclarationRecord(node.TypeName.IdentifierReference.name);
    if (intrinsic && Q(yield* UsesIntrinsicDeclaration(node, node.TypeName.IdentifierReference.name))) return intrinsic;
  }

  try {
    const prepared = prepareFamilyPattern(node, (name) => declarationNamed(node, name) ?? undefined);
    if (prepared) {
      pushTypeParameterFrame(new Map(prepared.Wildcards.map((Name) => [Name, { Kind: 'parameter', Name } as TypeRecord])));
      enterFamilyPattern();
      try {
        const pattern = finishFamilyPattern(Q(yield* TypeNodeToTypeRecord(prepared.Node)), prepared.Wildcards);
        rememberDeclaredConstraint(node, pattern);
        return pattern;
      } finally {
        leaveFamilyPattern(); popTypeParameterFrame();
      }
    }
  } catch (error) {
    if (!(error instanceof FamilyPatternError)) throw error;
    return Throw.TypeError('$1', Value(error.message));
  }
  const selfOwner = node.type === 'TypeReference' && !node.TypeName.MemberNames.length
    ? ClassBodySelfOwner(node, node.TypeName.IdentifierReference.name) : undefined;
  const caseSelf = selfOwner && !IsPartialDeclaration(selfOwner)
    ? ClassCaseApplication(selfOwner, surroundingAgent.runningExecutionContext.LexicalEnvironment) : undefined;
  if (selfOwner && node.type === 'TypeReference' && !node.TypeArguments) {
    if (caseSelf) {
      const completed = LookupClassType(caseSelf.Constructor);
      return isTypeObject(completed) ? completed.TypeRecord : caseSelf;
    }
    for (let i = typeParameterFrames.length - 1; i >= 0; --i) {
      const self = partialSelfBindings.get(typeParameterFrames[i])?.get(selfOwner);
      if (self) return self;
    }
  }
  // A non-generic class also needs its actual self candidate while its
  // implements graph is formed, before its constructor has a published type.
  // Match both the source declaration and this lexical activation's family;
  // an unrelated same-named frame entry cannot make a class binding available.
  if (node.type === 'TypeReference' && !node.TypeArguments && node.TypeName.MemberNames.length === 0) {
    const declaration = ResolveBindingDeclaration(node, node.TypeName.IdentifierReference.name)?.node;
    if ((declaration?.type === 'ClassDeclaration' || declaration?.type === 'ClassExpression')
      && !declaration.TypeParameters?.TypeParameterList.length) {
      const family = LexicalClassFamily(declaration, surroundingAgent.runningExecutionContext.LexicalEnvironment);
      const formation = family && pendingClassInterfaceChecks.findLast(({ candidate }) => candidate.Kind === 'nominal'
        && candidate.Declaration === declaration && candidate.DeclarationIdentity === ClassFamilyIdentityOf(family));
      if (formation) return formation.candidate;
    }
  }
  // A generic class's bare name in its own body is the class over its own
  // parameters: here, their bindings in the running frames.
  const injected = InjectedClassOf(node);
  if (injected) {
    // Implements formation supplies this activation's actual self candidate.
    // Rebuilding it from syntax alone would lose its family identity and its
    // in-progress interface graph, including recursive specialization bounds.
    const self = lookupTypeParameter(injected.name);
    if (self?.Kind === 'nominal' && self.Declaration === injected.classNode) return self;
    const bound = injected.params.map((name) => lookupTypeParameter(name));
    // Built from the declaration, not the class's binding, which is still
    // uninitialized while the class is defined (a field's `next: N`).
    if (bound.every((b) => b !== null)) {
      // The record names this activation's family, as an application written
      // `W.<T>` does, so the two are one type.
      const family = LexicalClassFamily(injected.classNode as ParseNode, surroundingAgent.runningExecutionContext.LexicalEnvironment);
      const identity = family instanceof ObjectValue ? ClassFamilyIdentityOf(family) : undefined;
      return CanonicalizeType({
        Kind: 'nominal', Declaration: injected.classNode, Arguments: bound as TypeRecord[], ...(identity ? { DeclarationIdentity: identity } : {}),
      } as unknown as TypeRecord);
    }
  }
  switch (node.type) {
    case 'TypeReference': {
      if (!node.TypeArguments && !node.TypeName.MemberNames.length
          && isWidthArgument(node, (head) => !!ResolveBindingDeclaration(head, head.name))) {
        const saved = Q(yield* integerArgument(node));
        if (saved) return saved;
      }
      let qualifiedClass: ReturnType<typeof NamespaceClassDenotation>;
      // proposal-runtime-types #sec-higher-kinded-parameters: "Within the
      // declaration that introduces it, a higher-kinded parameter may appear
      // only applied. It is not a type." An unapplied reference to one is
      // refused HERE rather than allowed to resolve to a record that would then
      // behave as a type everywhere downstream.
      // proposal-runtime-types #sec-higher-kinded-parameters: `W.<T>` where `W`
      // is a bound higher-kinded parameter. The parameter resolves to the
      // DECLARATION an application bound to it, and that is then applied - so
      // `W.<X>` means the same as writing the bound declaration applied to X.
      if (node.TypeName.MemberNames.length === 0 && node.TypeArguments) {
        const appliedName = node.TypeName.IdentifierReference.name;
        const boundDecl = lookupTypeParameter(appliedName, node);
        if (boundDecl && boundDecl.Kind !== 'parameter') {
          if (boundDecl.Kind === 'nominal' && (boundDecl.Declaration.type === 'InterfaceDeclaration'
            || (boundDecl.Declaration.type === 'TypeAliasDeclaration' && boundDecl.Declaration.TypeParameters))) {
            return yield* ApplyGenericTypeDeclaration(boundDecl, node.TypeArguments.TypeArgumentList);
          }
          const argRecords: TypeRecord[] = [];
          const argNames: (string | undefined)[] = [];
          for (const argNode of node.TypeArguments.TypeArgumentList) {
            argNames.push((argNode as { ArgumentName?: string }).ArgumentName);
            argRecords.push(Q(yield* TypeNodeToTypeRecord(argNode)));
          }
          const intrinsic = intrinsicDeclarationName(boundDecl);
          if (intrinsic) {
            const bound = bindIntrinsicArguments(intrinsic, argRecords.map(toNumericArgument), argNames)!;
            if ('Error' in bound) return Throw.TypeError('$1', Value(bound.Error));
            return (builtinTypeRecord(intrinsic, bound.Arguments) ?? libraryTypeRecord(intrinsic, bound.Arguments))!;
          }
          if (boundDecl.Kind === 'nominal') {
            return { ...boundDecl, Arguments: argRecords };
          }
        }
      }
      if (node.TypeName.MemberNames.length === 0 && !node.TypeArguments) {
        const kindedName = node.TypeName.IdentifierReference.name;
        const bound = lookupTypeParameter(kindedName, node);
        if (bound && bound.Kind === 'parameter' && (bound.Arity ?? 0) > 0) {
          return Throw.TypeError(
            '$1 takes $2 type arguments and cannot be used unapplied',
            Value(kindedName),
            Value(String(bound.Arity)),
          );
        }
      }
      if (node.TypeName.MemberNames.length > 0) {
        // A qualified type name accesses a member of a namespace-like type. The
        // reachable case today is an enum member, whose type is the literal
        // type of that member's value.
        const baseName = node.TypeName.IdentifierReference.name;
        // #sec-computed-constraints: a head that is a VALUE parameter
        // reads as its value - the literal, or a pack's array - so `I.length`
        // in a default or a constraint is the pack's length. ResolveTypeName
        // answered with the Type Object, whose `length` is nothing.
        const boundHead = lookupTypeParameter(baseName, node);
        let base: Value;
        if (boundHead && isValueParameterBinding(boundHead) && boundHead.Kind === 'literal') {
          base = boundHead.Value as Value;
        } else if (boundHead && isValueParameterBinding(boundHead) && boundHead.Kind === 'tuple') {
          base = Q(yield* ValuePackView(boundHead));
        } else {
          const baseRef = Q(yield* ResolveTypeName(Value(baseName)));
          base = Q(yield* GetValue(baseRef));
        }
        let aliasContext: TypeRecord | undefined;
        for (const part of node.TypeName.MemberNames) {
          if (!(base instanceof ObjectValue)) {
            return Throw.TypeError('$1 is not a type', Value(`${baseName}.${part.name}`));
          }
          const namespace = base;
          qualifiedClass = NamespaceClassDenotation(namespace, part.name);
          base = qualifiedClass?.constructor ?? Q(yield* Get(namespace, Value(part.name)));
          aliasContext = resolvedNamespaceAliasContext(namespace, part.name);
        }
        // proposal-runtime-types (temporal.md): the accessed value may itself be a
        // Type Object (a namespaced enum such as Temporal.Unit used as a type), in
        // which case it denotes that type; or a class constructor with an
        // associated class type (a Temporal class such as Temporal.Instant), in
        // which case it denotes that class type. Otherwise it is an enum member and
        // denotes the literal type of its value.
        // A Type Object is an ObjectValue. Since an enumerator became a value
        // TAGGED with its enum's Type Record, `isTypeObject` - which tests for
        // the [[TypeRecord]] slot alone - answers true for one, and a numeric
        // `Color.Red` in type position resolved to the whole enum: every
        // enumerator was then a value of `type R = Color.Red`. A string enum's
        // member, carrying no slot, took the literal path and behaved. The
        // member denotes the ENUMERATOR, so only a real Type Object may take
        // this branch.
        if (!qualifiedClass && base instanceof ObjectValue && isTypeObject(base)) {
          const record = aliasContext ?? base.TypeRecord;
          if (record.Kind === 'nominal' && record.Declaration.type === 'TypeAliasDeclaration'
            && record.Declaration.TypeParameters) {
            if (asDeclaration && !node.TypeArguments) return record;
            return Q(yield* ApplyGenericTypeDeclaration(record, node.TypeArguments?.TypeArgumentList ?? []));
          }
          if (record.Kind === 'nominal' && record.Declaration.type === 'InterfaceDeclaration'
            && record.Declaration.TypeParameters?.TypeParameterList.length
            && (node.TypeArguments || record.Arguments.length === 0
              && !asDeclaration)) {
            return Q(yield* ApplyGenericTypeDeclaration(record, node.TypeArguments?.TypeArgumentList ?? []));
          }
          return record;
        }
        if (!qualifiedClass && base instanceof ObjectValue) {
          const classType = LookupClassType(base);
          if (classType && isTypeObject(classType)) {
            return classType.TypeRecord;
          }
        }
        // The accessed value becomes a literal type of its own base type.
        if (!qualifiedClass) return { Kind: 'literal', Value: base, Base: RuntimeTypeOf(base) };
        // A source class export uses the same argument/default/specialization
        // path as an unqualified declaration, retaining its producer family.
      }
      const name = node.TypeName.IdentifierReference.name;
      const lexicalClassBinding = qualifiedClass ? undefined : ResolveBindingDeclaration(node, name);
      const publishedClass = qualifiedClass ?? PublishedClassDenotation(surroundingAgent.runningExecutionContext.LexicalEnvironment, name);
      // Syntax may describe a nearer binding whose body has not run yet.
      // Never use an outer publication to bypass that ordinary shadow.
      const classDenotation = caseSelf ? { declaration: caseSelf.Declaration, constructor: ClassFamilyOf(caseSelf.Constructor) }
        : !lexicalClassBinding || lexicalClassBinding.kind === 'import' || lexicalClassBinding.node === publishedClass?.declaration ? publishedClass : undefined;
      {
        const bound = qualifiedClass ? null : lookupTypeParameter(name, node);
        if (bound) {
          // The DEFERRED reading.
          //
          // `T.<{ brand: 'B' }>` cannot be read where it is written: whether the
          // arguments are types or metadata depends on what `T` turns out to be,
          // and at the declaration `T` is a parameter. The reading is therefore
          // deferred with the application, and decided HERE, where the binding
          // is in hand.
          //
          // The arguments were simply DROPPED: this returned the bound type and
          // ignored `node.TypeArguments`, so `type F<T> = T.<{ brand: 'B' }>`
          // instantiated at `string` was `string` exactly - `F.<string> === type
          // string` answered *true* - and the brand guaranteed nothing. That is
          // the failure #sec-parameterized-types calls the worst shape this can
          // fail in, because a brand that becomes its own base type-checks
          // everywhere.
          // Narrowly: only the METADATA reading is taken here. A bound parameter
          // may still be abstract (~parameter~), or may be a generic declaration
          // standing for a HIGHER-KINDED argument - `class C<W<_>> { v: W.<uint8>; }`
          // - and both of those are applications this arm must leave to the
          // paths that already handle them. Anything not decidable as metadata
          // returns the binding unchanged, exactly as before.
          const boundParams = (bound.Kind === 'nominal'
            ? (bound.Declaration as { TypeParameters?: { TypeParameterList?: readonly unknown[] } } | undefined)
              ?.TypeParameters?.TypeParameterList?.length ?? 0
            : 0);
          if (!node.TypeArguments || bound.Kind === 'parameter' || boundParams > 0) {
            return bound;
          }
          const boundArgs: TypeRecord[] = [];
          for (const argNode of node.TypeArguments.TypeArgumentList) {
            boundArgs.push(Q(yield* TypeNodeToTypeRecord(argNode)));
          }
          if (boundArgs.length === 1 && boundArgs[0]!.Kind === 'object') {
            return CanonicalizeType({
              Kind: 'parameterized',
              Base: bound,
              Metadata: Q(MetadataObjectFromType(boundArgs[0]!, bound)),
            } as TypeRecord);
          }
          return bound;
        }
      }
      // An initialized interface or alias supplies the argument roles even
      // when its receiver was imported or forwarded under another name. The
      // later path retains declaration/TDZ handling for unavailable bindings.
      if (node.TypeArguments) {
        const reference = EnsureCompletion(yield* ResolveTypeName(Value(name)));
        const value = reference.Type === 'normal'
          ? classDenotation ? EnsureCompletion(classDenotation.constructor) : EnsureCompletion(yield* GetValue(reference.Value)) : reference;
        if (value.Type === 'normal' && isTypeObject(value.Value)) {
          const alias = reference.Type === 'normal' && reference.Value.Base instanceof EnvironmentRecord
            ? resolvedAliasContext(reference.Value.Base, name) : undefined;
          const record = alias ?? value.Value.TypeRecord;
          if (record.Kind === 'nominal' && (record.Declaration.type === 'InterfaceDeclaration' || record.Declaration.type === 'TypeAliasDeclaration')
              && record.Declaration.TypeParameters?.TypeParameterList.length) {
            return yield* ApplyGenericTypeDeclaration(record, node.TypeArguments.TypeArgumentList);
          }
        }
      }
      const sourceDeclaration = classDenotation?.declaration ?? declarationNamed(node, name);
      const sourceClass = sourceDeclaration?.type === 'ClassDeclaration' || sourceDeclaration?.type === 'ClassExpression';
      const parameters = (sourceDeclaration as { TypeParameters?: ParseNode.TypeParameters | null } | undefined)?.TypeParameters?.TypeParameterList;
      const computedKinds: (boolean | undefined)[] | undefined = parameters && node.TypeArguments
        && needsComputedArgumentKinds(parameters, node.TypeArguments.TypeArgumentList) ? [] : undefined;
      const argRecords: TypeRecord[] = [];
      const argNames2: (string | undefined)[] = [];
      const openSpreads: boolean[] = [];
      if (node.TypeArguments) {
        for (const argNode of node.TypeArguments.TypeArgumentList) {
          // #sec-type-references: a SPREAD argument splices its tuple's elements
          // into the list before anything binds.
          if ((argNode as { IsSpread?: boolean }).IsSpread) {
            const spreadRecord = Q(yield* TypeNodeToTypeRecord(argNode));
            const spreadElements = spreadElementsOf(spreadRecord);
            if (!spreadElements && (sourceClass || sourceDeclaration?.type === 'InterfaceDeclaration') && isOpenType(spreadRecord)) {
              openSpreads[argRecords.length] = true;
              argNames2.push(undefined);
              argRecords.push(openSpreadOperand(spreadRecord));
              continue;
            }
            if (!spreadElements) {
              return Throw.TypeError('$1', Value(`a spread type argument of ${name} must be a tuple or an array of stated extent`));
            }
            for (const e of spreadElements) {
              argNames2.push(undefined);
              argRecords.push(e);
            }
            continue;
          }
          const argName = typeArgumentNameOf(argNode);
          argNames2.push(argName);
          // #sec-primitive-metadata: the one argument of a primitive that
          // declares no parameters is its METADATA, so a computed argument may
          // yield the metadata itself - the design's
          // `float32.<multiplyDimensions(D, D2)>` returns a Dimensions object -
          // which is the type's metadata, not a type. Handled before the
          // declaration probe, so the builder is evaluated once here.
          if (!sourceClass && argNode.type === 'ComputedType' && node.TypeArguments.TypeArgumentList.length === 1
              && builtinTypeRecord(name, []) !== null && !PrimitiveDeclaresParameters(name)) {
            const computed = Q(yield* evaluateComputedType(argNode as never, true));
            if (isTypeObject(computed)) {
              argRecords.push(computed.TypeRecord as TypeRecord);
              continue;
            }
            if (computed instanceof ObjectValue) {
              argRecords.push(metadataAsObjectRecord(Q(yield* MetadataRecordFromObjectValue(computed))));
              continue;
            }
            return Throw.TypeError('$1', Value(`the computed argument of ${name} is neither a type nor a metadata object`));
          }
          const parameter = parameters && writtenArgumentParameter(parameters, argNode, argRecords.length);
          argRecords.push(Q(yield* ResolveWrittenTypeArgument(argNode, parameter, computedKinds ? ((value) => {
            computedKinds[argRecords.length] = value;
          }) : undefined)));
        }
      }
      let intrinsicAvailable = true;
      // #sec-type-expressions: primitive names are ordinary, shadowable identifiers too.
      if (builtinTypeRecord(name) || libraryTypeRecord(name) || intrinsicParameters(name) || libraryTypeParameters(name)) {
        intrinsicAvailable = Q(yield* UsesIntrinsicDeclaration(node, name));
      }
      if (node.TypeArguments && libraryTypeParameters(name) && intrinsicAvailable) {
        const bound = bindLibraryTypeArguments(name, argRecords, argNames2)!;
        if ('Error' in bound) return Throw.TypeError('$1', Value(bound.Error));
        argRecords.splice(0, argRecords.length, ...bound.Arguments);
        argNames2.length = 0;
      }
      if (intrinsicParameters(name) && intrinsicAvailable) {
        const bound = bindIntrinsicArguments(name, argRecords.map(toNumericArgument), argNames2)!;
        if ('Error' in bound) return Throw.TypeError('$1', Value(bound.Error));
        return (builtinTypeRecord(name, bound.Arguments) ?? libraryTypeRecord(name, bound.Arguments))!;
      }
      // proposal-runtime-types (primitivemetadata.md, the metadata protocol): a
      // primitive given an OBJECT type argument is a metadata parameterization,
      // `float32.<{ unit: "m" }>`, not an argument to the primitive itself. The
      // metadata is carried on a ~parameterized~ record wrapping the base, which is
      // what lets the validate judgment of IsOfType see it and what keeps two
      // different metadata apart. Without this the argument was dropped and every
      // parameterization interned back to its bare base.
      // #sec-composite-types: "A Type Record is a composite type when its
      // [[Kind]] is ~primitive~ and its [[Name]] is *"Composite"*. The composite
      // type over a shape S ... has [[Arguments]] << S >>."
      //
      // A SHAPE, not metadata. `Composite.<K>` arrives as a type name applied to
      // one object-kind argument, which is the shape of a METADATA
      // parameterization too, and the branch below read every such application as
      // metadata. So the shape went into [[Metadata]] while `#sec-issubtype`
      // looks for it in [[Arguments]]: it found none, treated the type as the TOP
      // composite, and every composite satisfied every shape.
      if (name === 'Composite' && argRecords.length === 1
          && (argRecords[0]!.Kind === 'object' || argRecords[0]!.Kind === 'tuple' || argRecords[0]!.Kind === 'array')) {
        // The shape's members are READONLY, whatever the annotation wrote.
        // "A composite object is frozen from its creation", and CompositeShape
        // marks every field of a stamped value readonly to match - so a mutable
        // member here describes a type NO composite can satisfy, which is a trap
        // rather than a distinction. It is also what makes the covariance the
        // clause grants sound: "a composite type is covariant in its shape, which
        // the frozenness of every composite makes sound ... depth subtyping
        // through a `readonly` one".
        // ...and the shape is read as a COMPOSITE TREE. "Nested composites are
        // trees terminating in non-composite leaves" (composites.md): the values
        // a composite holds at its structural positions are themselves
        // composites, so a structural member type in the shape - an ~object~,
        // ~tuple~ or ~array~ type - denotes the composite type over it, and the
        // top's own members are readonly. Reading `Composite.<{ endpoints:
        // [].<E> }>` with a plain, writable `[].<E>` inside described a type no
        // composite tree could satisfy - the same trap one level down - and is
        // also what let a nested `[].<E>` be a mutable array to the checker where
        // the value is a frozen tuple composite. `[].<T>` is admitted as a shape
        // as composites.md's "a homogeneous `Composite.<[].<T>>` covers the
        // variable-length case" says; it was refused as a shape outright.
        // The tree reading itself lives in `builtinTypeRecord`'s Composite case,
        // so every construction of the type agrees; this arm only routes the
        // shape there.
        const composite = builtinTypeRecord(name, [argRecords[0]!]);
        if (composite) {
          return composite;
        }
      }
      // THE BASE DECIDES, NOT THE ARGUMENT.
      //
      // `X.<{ a: uint8 }>` has two readings - a generic application whose one
      // type argument is an object type, and a metadata parameterization whose
      // record is that object - and they are written alike BECAUSE A METADATA
      // RECORD IS WRITTEN AS AN OBJECT TYPE. No rule that reads the ARGUMENT can
      // separate them, which is what the rule below used to do: "one argument of
      // kind ~object~ is metadata", base never consulted.
      //
      // That made every generic alias applied to one object type unreachable
      // (`Box.<{ a: uint8 }>`, `Id.<{ a: uint8 }>`, and so `Box.<Box.<uint8>>`,
      // the nesting only being what PRODUCES an object in argument position),
      // along with `Composite.<Shape>` - written in #sec-composite-types - and
      // `Iterable.<ObjectType>`. It was also arity-dependent: `Pair.<{a},{b}>`
      // worked only because two arguments cannot be one record.
      //
      // The specification already decides two neighbouring ambiguities in this
      // very bracket by the DECLARATION: whether an argument is a type or a
      // value ("the clause on generics decides which a given parameter
      // expects"), and which parameter a named argument supplies ("a
      // TypeParameter of the type or function being applied"). This is that
      // rule, applied to the one case it had not been.
      const declaresTypeParameters = ((): boolean => {
        // A user declaration - a generic alias or a generic class - states its
        // parameters in the parse tree the annotation sits in.
        const decl = declarationNamed(node, name) as {
          TypeParameters?: { TypeParameterList?: readonly unknown[] } | null,
        } | null;
        if ((decl?.TypeParameters?.TypeParameterList?.length ?? 0) > 0) {
          return true;
        }
        // A builtin family declares its parameters in `builtinTypeRecord`
        // rather than in source, so it is asked the same question by applying
        // it: a family ANSWERS DIFFERENTLY with arguments than without, while a
        // plain builtin such as `string` ignores them and answers the same. This
        // keeps the rule from carrying a list of builtin names that would go
        // stale as families are added.
        if (argRecords.length === 0) {
          return false;
        }
        // An ITERATION INTERFACE is a structural record rather than a nominal
        // one (#sec-iteration-types), so its parameters are in neither of the
        // places above - they appear inside its members. The engine already
        // needs a predicate for these to carry their arguments at all, and it
        // answers this question too. Without it `Iterable.<{ a: uint8 }>` read
        // the iterator's whole structural type as a base and reported that `a`
        // is claimed by no meta type, naming a structure the program never
        // wrote.
        if (isIterationInterfaceName(name)) {
          return true;
        }
        const applied = intrinsicAvailable ? builtinTypeRecord(name, argRecords) : null;
        if (!applied) {
          return false;
        }
        const bare = builtinTypeRecord(name);
        return !bare || !SameType(bare, applied);
      })();
      const metadataRecord = !declaresTypeParameters
        && argRecords.length === 1 && argRecords[0]!.Kind === 'object'
        ? argRecords[0]!
        : null;
      if (metadataRecord) {
        // The base was looked up as a BUILTIN
        // only, so `Base.<{ brand: 'B' }>` where `Base` is a user alias found
        // nothing, fell past this branch, and the parameterization was never
        // built - `T` interned as `Base` itself, kind `object` rather than
        // `parameterized`.
        //
        // Nothing downstream was wrong: `isAssignable(Base, T)` answered true
        // because they were ONE TYPE, a bare object "acquired the brand"
        // because there was no brand, and two object brands crossed freely
        // because both were the base. A brand that silently becomes its own
        // base type-checks everywhere and guarantees nothing, which is the
        // worst shape this can fail in - every primitive kept its
        // parameterization, so it looked like a working feature.
        let base = intrinsicAvailable ? builtinTypeRecord(name) : null;
        if (!base) {
          const aliasRef = EnsureCompletion(yield* ResolveTypeName(Value(name)));
          if (aliasRef.Type === 'normal') {
            const aliasValue = EnsureCompletion(yield* GetValue(aliasRef.Value as never));
            if (aliasValue.Type === 'normal' && isTypeObject(aliasValue.Value)) {
              base = (aliasValue.Value as unknown as { TypeRecord: TypeRecord }).TypeRecord;
            }
          }
        }
        // The second source of parameters. A
        // LIBRARY generic - `Iterable`, and its neighbours in the standard types
        // - declares its parameters neither in this source text nor in
        // `builtinTypeRecord`, so the two tests above cannot see them. It is
        // only once the name is resolved that the declaration is in hand.
        //
        // Without this, `Iterable.<{ a: uint8 }>` read the ITERABLE's whole
        // structural type as a base and the argument as metadata, and reported
        // that `a` is claimed by no meta type - naming a structure the program
        // never wrote.
        if (base && base.Kind === 'nominal'
          && ((base.Declaration as { TypeParameters?: { TypeParameterList?: readonly unknown[] } } | undefined)
            ?.TypeParameters?.TypeParameterList?.length ?? 0) > 0) {
          base = null;
        }
        if (base) {
          // THE META TYPE THE ARGUMENT NAMES, kept on the record. Both
          // `float32.<Dimensions>` and `float32.<{ m: 1 }>` reduce to a metadata
          // object, and for the first that object is EMPTY - `Dimensions`'s
          // members are types, not values - so the two records were
          // indistinguishable. Cast selection compares a cast's target to a
          // crossing's target, and a family is never the same type as one of its
          // members, so the form `primitivemetadata.md` documents matched
          // nothing: declaring it changed no program, and a `Vector3` of `Meter`
          // fields had no zero-filled form.
          const namedMetaType = MetaTypeNamedByArgument(metadataRecord, base);
          const record = {
            Kind: 'parameterized',
            Base: base,
            Metadata: Q(MetadataObjectFromType(metadataRecord, base)),
            ...(namedMetaType === undefined ? {} : { MetaType: namedMetaType }),
          } as TypeRecord;
          // #sec-metadata-decomposition: "A metadata object whose own key no meta type
          // claims is a type error at the parameterization that writes it."
          //
          // The CHECKER enforced this and the runtime did not, so
          // `type float32.<{ p: 1 }>` was accepted here while
          // `(1 := float32) is float32.<{ p: 1 }>` was refused there - one rule,
          // two answers.
          //
          // This could not be added until a SHAPE parameterization stopped
          // arriving in this branch: `Composite.<{ x: uint8 }>` reached it too,
          // and the check refused `x` as an unclaimed metadata key. A composite
          // is now built above, where the clause says it belongs, so everything
          // still here is genuinely metadata.
          //
          // The base-form waiver is the checker's, for its reason: a meta
          // registered against the BASE receives the whole metadata object, so it
          // speaks for every key of a parameterization of that base, which is how
          // a brand is written.
          if (!HasMetaHooks(GetTypeObject(base) as unknown as object)) {
            for (const prop of (metadataRecord as { Properties?: readonly { key?: unknown }[] }).Properties ?? []) {
              const key = prop.key;
              const keyName = typeof key === 'string'
                ? key
                : (key as { stringValue?: () => string })?.stringValue?.();
              if (typeof keyName === 'string' && MetaTypeClaiming(keyName) === undefined) {
                return Throw.TypeError(
                  '$1 is not claimed by any meta type, in $2',
                  Value(keyName),
                  Value(displayType(record)),
                );
              }
            }
          }
          return record;
        }
      }
      // The builtin/library branches below resolve BEFORE the
      // declaration-backed path the other ordering sites cover, so
      // `Map.<V: uint8, K: string>` bound positionally here while the checker's
      // site ordered - the two resolvers disagreed about what one annotation
      // meant, each enforcing its own reading. Names are ordered here, by the
      // table, and a
      // name the table does not know on a base these branches WOULD resolve is
      // refused rather than silently positional - the same rule a misspelling
      // gets. A user declaration's name falls through untouched; the
      // declaration-backed sites below order it against the real parameters.
      if (!sourceClass && intrinsicAvailable && argNames2.some((n) => n !== undefined)) {
        const earlyLibNames = libraryTypeParameterNames(name);
        if (earlyLibNames) {
          const orderedEarly = Q(yield* OrderNamedTypeArguments(
            earlyLibNames.map((n2) => ({ BindingIdentifier: { name: n2 } } as unknown as ParseNode.TypeParameter)),
            argRecords,
            argNames2,
            name,
          ));
          argRecords.length = 0;
          argRecords.push(...orderedEarly);
        } else if (builtinTypeRecord(name, argRecords.map(toNumericArgument)) || libraryTypeRecord(name, argRecords.map(toNumericArgument))) {
          return Throw.TypeError('$1 does not name a type parameter of $2', Value(argNames2.find((n) => n !== undefined)!), Value(name));
        }
      }
      const builtin = sourceClass || !intrinsicAvailable ? null : builtinTypeRecord(name, argRecords.map(toNumericArgument));
      if (builtin) {
        // proposal-runtime-types (spec sec-vector-types): a `vector.<T, N>` is
        // well-formed only when T is a lane type and N a positive integer. A
        // malformed vector is a type error at the point its type is formed.
        //
        // Except where it MENTIONS A TYPE PARAMETER, which is not yet the type
        // it will be. `class B<T> { v: vector.<T, 4> | null }` and `class G<N:
        // uint32> { v: vector.<uint8, N> | null }` were both refused at the
        // declaration - the first because a parameter is not a lane type, the
        // second because a value parameter is not a number - so a generic could
        // not carry a vector field at all. #sec-evaluatetotypeobject defers a
        // type that reads a generic parameter that is not bound instead of
        // failing it, and #sec-higher-kinded-parameters says why a declaration
        // is "checked once rather than once per application". The application
        // resolves the parameters and is judged there.
        const vectorProblem = mentionsTypeParameter(builtin) ? null : validateVectorType(builtin);
        if (vectorProblem !== null) {
          return Throw.TypeError('$1', Value(vectorProblem));
        }
        return builtin;
      }
      // proposal-runtime-types: a library generic type (Promise, Record) resolves
      // to a nominal type carrying its arguments, distinguished by name. Bare
      // `Promise` is the same nominal with no arguments, so it reflects as the
      // base of an applied `Promise.<T>` and compares equal to it only when both
      // are unapplied.
      // A number in a type position is a literal Type Record, including
      // Generator.<1> and Promise.<0>. Only the length of SoA is a value
      // parameter here. Widths and range bounds were bound above.
      const library = sourceClass || !intrinsicAvailable ? null : libraryTypeRecord(name,
        name === 'SoA' ? argRecords.map((a, i) => i === 1 ? toNumericArgument(a) : a) : argRecords);
      if (library) {
        return library;
      }
      // proposal-runtime-types #sec-null-and-undefined-types: `undefined` in type
      // position denotes the type of the `undefined` value, which that clause
      // states is a PRIMITIVE type named *"undefined"* and "distinct from the
      // `void` type". Resolving it to ~void~ kept the name and RuntimeTypeOf in
      // agreement only by making both wrong: `void` is the type with NO values,
      // so `let x: undefined = undefined;` and every `T | undefined` union was a
      // TypeError at the binding. RuntimeTypeOf is corrected to match (the
      // `undefined` value reports the `undefined` type), which keeps the two in
      // agreement at the type the clause specifies.
      if (name === 'undefined') {
        return makePrimitive('undefined');
      }
      const ref = Q(yield* ResolveTypeName(Value(name)));
      // A source class type denotes its declaration's evaluated family, even
      // after assignment changes the ordinary value binding. Aliases and
      // unevaluated declarations retain the existing resolution/TDZ path.
      const familyDeclaration = ResolveBindingDeclaration(node, name)?.node;
      const lexicalFamily = familyDeclaration?.type === 'ClassDeclaration' && familyDeclaration === sourceDeclaration
        ? LexicalClassFamily(sourceDeclaration, surroundingAgent.runningExecutionContext.LexicalEnvironment) : undefined;
      const family = classDenotation?.constructor ?? (lexicalFamily && ref.Base instanceof EnvironmentRecord
        && ClassDeclarationIdentity(ref.Base, name) === ClassFamilyIdentityOf(lexicalFamily) ? lexicalFamily : undefined);
      // Registration precedes field-type evaluation. Until the family has a
      // published class type, self-references still use the forward/TDZ path.
      const familyType = family && LookupClassType(family);
      const resolved = family && isTypeObject(familyType) ? EnsureCompletion(family) : EnsureCompletion(yield* GetValue(ref));
      let declared;
      let declarationRecord: TypeRecord | undefined;
      if (resolved.Type === 'throw') {
        const declaration = declarationNamed(node, name);
        // #sec-type-alias-declarations: an alias may refer to itself. Its
        // binding is in its dead zone for the whole of its own initializer, so
        // the reference resolves to the record the declaration published before
        // it started resolving, which that declaration fills in place once the
        // Type is known. Returning the record directly is right here where it
        // is wrong for a class below: an alias is transparent, so the reference
        // denotes the expansion itself rather than a type named by a
        // declaration, and a Type Object over it would both intern an
        // unfinished record and give the alias a nominal identity the clause
        // says it does not have.
        if (declaration && (declaration as { type?: string }).type === 'TypeAliasDeclaration') {
          const inProgress = resolvingAlias(declaration);
          if (inProgress !== undefined) {
            return inProgress;
          }
          // #sec-type-alias-declarations: the cycle may run "through other
          // aliases", so `type A = { b: B | null }; type B = { a: A | null };`
          // has to work in both orders. B's own declaration has not run yet
          // when A names it, so it is resolved here on demand - publishing B's
          // placeholder first, which is what A's reference from inside B then
          // lands on. B's declaration resolves its Type again when it is
          // reached; that produces a structurally identical record, which
          // interns to the same Type Object, and it is what initializes B's
          // binding. Nothing is marked pre-evaluated, so B's dead zone in
          // EXPRESSION position is untouched: only type positions read
          // declarations this way.
          const aliasDeclaration = declaration as ParseNode.TypeAliasDeclaration;
          const binding = ResolveBindingDeclaration(node, name);
          if (aliasDeclaration.TypeParameters && binding?.node === aliasDeclaration
              && ref.Base instanceof EnvironmentRecord && UninitializedBindingIdentity(resolved.Value) !== undefined
              && UninitializedBindingIdentity(resolved.Value) === DeclarativeBindingIdentity(ref.Base, Value(name))) {
            const descriptor = CreateGenericAliasRecord(aliasDeclaration, ref.Base, currentTypeParameterFrame());
            if (asDeclaration && !node.TypeArguments) return descriptor;
            return Q(yield* InstantiateGenericAlias(aliasDeclaration, argRecords, descriptor, argNames2, computedKinds));
          }
          if (!aliasDeclaration.TypeParameters) {
            const placeholder = { Kind: 'object', Properties: [], IndexSignatures: [] } as unknown as TypeRecord;
            beginResolvingAlias(aliasDeclaration, placeholder);
            let forward;
            try {
              forward = Q(yield* TypeNodeToTypeRecord(aliasDeclaration.Type));
            } finally {
              endResolvingAlias(aliasDeclaration);
            }
            if (forward !== placeholder) {
              tieAliasKnot(placeholder, forward);
              if (aliasDeclaration.WhereClauses?.length) return Q(yield* SourceWhereType(placeholder, aliasDeclaration.WhereClauses, ref.Base instanceof EnvironmentRecord ? ref.Base : undefined));
              return placeholder;
            }
          }
        }
        const lexical = ResolveBindingDeclaration(node, name);
        const uninitialized = UninitializedBindingIdentity(resolved.Value);
        if (lexical?.node.type === 'InterfaceDeclaration' && !lexical.node.Partial
          && ref.Base instanceof EnvironmentRecord && uninitialized !== undefined
          && uninitialized === DeclarativeBindingIdentity(ref.Base, Value(name))) {
          declarationRecord = Q(yield* ResolveInterfaceDeclaration(lexical.node, ref.Base));
        }
        if (declaration && (declaration.type === 'ClassDeclaration' || declaration.type === 'ClassExpression')) {
          // A Type Object over the declaration, so the resolution continues
          // down the SAME path an initialized binding takes - including the
          // single attach point for type arguments below. Returning the record
          // directly from here would drop them, and a `Box.<uint32>` would
          // intern as a bare `Box`.
          declared = GetTypeObject({ Kind: 'nominal', Declaration: declaration, Arguments: [],
            DeclarationIdentity: ref.Base instanceof EnvironmentRecord
              ? ClassDeclarationIdentity(ref.Base, name) : undefined });
        }
      }
      let value: Value;
      if (declarationRecord) value = Value.undefined;
      else if (declared !== undefined) value = declared as unknown as Value;
      else value = Q(resolved);
      // proposal-runtime-types: resolve the name to a base Type Record. The name
      // is either bound to a Type Object, or it is a class constructor whose
      // associated class type we look up. A generic type alias is expanded eagerly
      // here; every other nominal (class, interface, library) carries its type
      // arguments through the single attach point below, so a name that resolves
      // as a Type Object and a name that resolves as a constructor instantiate
      // consistently.
      let baseRecord: TypeRecord | null = declarationRecord ?? null;
      if (isTypeObject(value)) {
        // GetValue above retains TDZ/import checks. Only the actual published
        // alias binding supplies a declaration context; an equal Type Object
        // read from an unrelated value binding cannot supply that provenance.
        const aliasContext = node.TypeName.MemberNames.length === 0 && ref.Base instanceof EnvironmentRecord
          ? resolvedAliasContext(ref.Base, name) : undefined;
        const record = aliasContext ?? value.TypeRecord;
        if (record.Kind === 'nominal' && record.Declaration.type === 'TypeAliasDeclaration' && (record.Declaration as ParseNode.TypeAliasDeclaration).TypeParameters) {
          if (asDeclaration && !node.TypeArguments) return record;
          const decl2 = record.Declaration as ParseNode.TypeAliasDeclaration;
          return Q(yield* InstantiateGenericAlias(decl2, argRecords, record, argNames2, computedKinds));
        }
        baseRecord = record;
      } else if (value instanceof ObjectValue) {
        // proposal-runtime-types: a class name denotes its class type.
        const classType = LookupClassType(value);
        if (classType && isTypeObject(classType)) {
          baseRecord = classType.TypeRecord;
        }
      }
      if (baseRecord) {
        const denoted = baseRecord;
        const written = [...argRecords];
        const openApplication = () => {
          const application = OpenApplicationRecord(!sourceClass && denoted.Kind === 'nominal' && denoted.Declaration.type === 'InterfaceDeclaration' ? openCalleeOf(denoted) : {
            Identity: denoted.Kind === 'nominal' && denoted.DeclarationIdentity || denoted, Name: name, Record: denoted,
            * Apply(args, argNames) {
              // The class can have been evaluated since the application was written.
              let current = classDenotation?.constructor;
              if (!current) current = Q(yield* GetValue(ref));
              return Q(yield* ApplyClassToRecords(current, args, argNames)) ?? { ...denoted, Arguments: args } as TypeRecord;
            } }, written, argNames2, openSpreads);
          RetainOpenApplication(application);
          return application;
        };
        if (openSpreads.length > 0) return openApplication();
        if (asDeclaration && !node.TypeArguments) return baseRecord;
        // #sec-type-references: an alias of a completed application already has
        // its arguments. A bare alias does not apply the family a second time.
        if (!node.TypeArguments && baseRecord.Kind === 'nominal' && baseRecord.Arguments.length > 0) return baseRecord;
        if (baseRecord.Kind === 'nominal' && baseRecord.Declaration.type === 'InterfaceDeclaration'
          && baseRecord.Declaration.TypeParameters?.TypeParameterList.length
          && (node.TypeArguments || !asDeclaration)) {
          return Q(yield* InstantiateGenericInterface(baseRecord, argRecords, argNames2));
        }
        // Named type arguments are ordered into PARAMETER order here, at the single
        // attach point, so a class, an interface, and a library nominal honour
        // a name the way a generic alias already does. Ordering runs before the
        // iteration-interface and nominal branches so both see the positional
        // shape they always saw; a name matching nothing is refused rather than
        // dropped into position 0.
        const declParamsEarly = baseRecord.Kind === 'nominal'
          ? (baseRecord.Declaration as unknown as { TypeParameters?: { TypeParameterList?: readonly ParseNode.TypeParameter[] } })?.TypeParameters?.TypeParameterList
          : undefined;
        const open: OpenBinding = { Unjudged: false, Undetermined: false };
        // A declaration with a VARIADIC parameter distributes its
        // arguments by the pack rule whether or not any is named.
        if (computedKinds || argNames2.some((n) => n !== undefined) || (declParamsEarly?.some((q) => (q as { IsVariadic?: boolean }).IsVariadic === true) ?? false)) {
          const declParams = declParamsEarly;
          const params2 = declParams
            ?? libraryTypeParameterNames(name)?.map((n2) => ({ BindingIdentifier: { name: n2 } } as unknown as ParseNode.TypeParameter));
          if (!params2) {
            return Throw.TypeError('$1 does not name a type parameter of $2', Value(argNames2.find((n) => n !== undefined)!), Value(name));
          }
          const context = surroundingAgent.runningExecutionContext;
          const savedEnvironment = context.LexicalEnvironment;
          const declarationEnvironment = ClassTypeEnvironmentOf(value);
          if (declarationEnvironment) context.LexicalEnvironment = declarationEnvironment;
          try {
            const ordered2 = Q(yield* (computedKinds
              ? BindTypeArgumentRecordsInto(params2, argRecords, argNames2, new Map(), name, undefined, undefined, computedKinds, undefined, open)
              : OrderNamedTypeArguments(params2, argRecords, argNames2, name, open)));
            argRecords.length = 0;
            argRecords.push(...ordered2);
          } finally {
            context.LexicalEnvironment = savedEnvironment;
          }
        }
        // A VALUE parameter's argument in TYPE position stayed the plain
        // literal it was written as, while `SpecializeGenericClass` converts it
        // to the constraint's type - so `let c: B.<uint8, 9> = new B.<uint8, 9>()`
        // compared a plain 9 against a uint32 9 and refused its own value. The
        // conversion (and the frame the constraint resolves under,
        // #sec-computed-constraints) mirror the specialization loop.
        if (baseRecord.Kind === 'nominal') {
          const declParamsC = (baseRecord.Declaration as unknown as { TypeParameters?: { TypeParameterList?: readonly ParseNode.TypeParameter[] } })?.TypeParameters?.TypeParameterList;
          // proposal-runtime-types #sec-parameterized-types, #sec-type-references
          // (#sec-type-references): a parameter no argument reaches "takes its
          // |TypeParameterDefault|; it is a type error where a parameter has
          // none". That is one rule for three spellings - a trailing position
          // left empty (`Grid.<8>` is `Grid.<8, 4>`), the empty list `A.<>`, and
          // the BARE name `A` - and `new Grid.<8>()` already binds the default
          // (SpecializeGenericClass), so an annotation that did not named a
          // different type from the value it was written for. A bare name is
          // left as the declaration in one place only: as a type ARGUMENT, where
          // it may be binding a higher-kinded parameter and is a declaration
          // rather than a type; badKindedArgument decides that position.
          const isTypeArgumentPosition = isHigherKindedArgument(node, (declName) => declarationNamed(node, declName) ?? undefined);
          if (declParamsC && argRecords.length > declParamsC.length && !declParamsC.some((q) => q.IsVariadic)) {
            return Throw.TypeError('$1', Value(`${name} takes ${declParamsC.length} type arguments`));
          }
          const bindsDefaults = declParamsC !== undefined && declParamsC.length > 0
            && !declParamsC.some((q) => (q as { IsVariadic?: boolean }).IsVariadic === true)
            && (argRecords.length > 0 || node.TypeArguments != null || !isTypeArgumentPosition);
          const frameC = new Map<string, TypeRecord>();
          if (declParamsC && bindsDefaults) {
            const sourceContext = ClassTypeContextOf(value) ?? (baseRecord.Constructor && ClassTypeContextOf(baseRecord.Constructor));
            // Written arguments have already resolved in the caller. Defaults
            // and value domains see the family that owns this application, and
            // the parameters that are bound before theirs.
            const parameterType = function* (source: ParseNode.Type): PlainEvaluator<TypeRecord> {
              const context = surroundingAgent.runningExecutionContext;
              const resolve = () => {
                context.LexicalEnvironment = NewTypeParameterEnvironment(context.LexicalEnvironment, declParamsC, frameC);
                return ResolveTypeParameterSource(source);
              };
              if (sourceContext) return yield* InCapturedTypeContext(sourceContext, resolve, frameC);
              const saved = context.LexicalEnvironment;
              context.LexicalEnvironment = ClassTypeEnvironmentOf(value) ?? saved;
              pushTypeParameterFrame(frameC);
              try {
                return yield* resolve();
              } finally {
                popTypeParameterFrame();
                context.LexicalEnvironment = saved;
              }
            };
            const reach = declParamsC.length;
            for (let i = 0; i < reach; i += 1) {
              const paramC = declParamsC[i]!;
              if (argRecords[i] === undefined) {
                const defC = paramC.TypeParameterDefault;
                if (!defC) {
                  return Throw.TypeError('the type parameter $1 of $2 has no argument and no default', Value(paramC.BindingIdentifier?.name ?? String(i)), Value(name));
                }
                argRecords[i] = Q(yield* parameterType(defC));
              }
              let recordC = argRecords[i]!;
              if (recordC.Kind === 'literal' && paramC.TypeParameterConstraint) {
                const declaredC = Q(yield* parameterType(paramC.TypeParameterConstraint));
                if (paramC.IsValueParameter) {
                  // This may be the first domain check for an imported
                  // annotation. Wrapping would admit an invalid key.
                  const admitted = Q(yield* CheckedConvertValue(recordC.Value as Value, declaredC));
                  recordC = { ...recordC, Value: admitted, Base: declaredC };
                  argRecords[i] = recordC;
                } else if (!Q(yield* ConstraintAdmits(recordC, declaredC))) {
                  return Throw.TypeError('$1 is not assignable to $2', Value(displayType(recordC)), Value(displayType(declaredC)));
                }
              } else if (paramC.IsValueParameter && paramC.TypeParameterConstraint && isOpenType(recordC)) {
                const declaredC = Q(yield* parameterType(paramC.TypeParameterConstraint));
                const unconverted = Q(yield* OpenArgumentHasDomain(recordC, declaredC));
                if (!unconverted) open.Unjudged = open.Undetermined = true;
              }
              // A clause reads a value parameter as its value, as the
              // specialization's does; the record is this binding's own.
              if (paramC.BindingIdentifier?.name) bindTypeParameter(frameC, paramC.BindingIdentifier.name, { ...recordC }, paramC);
            }
          } else if (declParamsC?.length === argRecords.length && node.TypeArguments) {
            // The pack rule has bound every parameter already.
            for (const [i, paramC] of declParamsC!.entries()) {
              bindTypeParameter(frameC, paramC.BindingIdentifier.name, { ...argRecords[i]! }, paramC);
            }
          }
          // A class's own `where` clauses hold of every application, an
          // annotation's included (round 5 follow-up, Q22): a type position
          // in a later script, eval or Function code is judged here, as an
          // expression application is when the class is specialized.
          const classDeclaration = baseRecord.Declaration as unknown as { type?: string, ClassTail?: { WhereClauses?: readonly ParseNode.WhereClause[] | null } };
          const classClauses = (classDeclaration?.type === 'ClassDeclaration' || classDeclaration?.type === 'ClassExpression')
            ? classDeclaration.ClassTail?.WhereClauses : undefined;
          if (classClauses?.length && frameC.size === declParamsC?.length) {
            const openParameters = openParametersOf(frameC);
            const context = surroundingAgent.runningExecutionContext;
            const savedEnvironment = context.LexicalEnvironment;
            const scope = new DeclarativeEnvironmentRecord(ClassTypeEnvironmentOf(value) ?? savedEnvironment);
            for (const [parameterName, bound] of frameC) {
              if (openParameters.has(parameterName)) continue;
              const parameterValue = Q(yield* TypeParameterValue(bound));
              X(scope.CreateImmutableBinding(Value(parameterName), Value.true));
              X(scope.InitializeBinding(Value(parameterName), parameterValue));
            }
            context.LexicalEnvironment = scope;
            try {
              for (const clause of classClauses) {
                if (clauseIsOpen(clause, openParameters)) {
                  open.Unjudged = true;
                  continue;
                }
                const reference = Q(yield* Evaluate(clause.RefinementPredicate as never));
                const verdict = Q(yield* GetValue(reference as never));
                if (ToBoolean(verdict) === Value.false) {
                  return Throw.TypeError('a $1 clause is not satisfied by this application', Value('where'));
                }
              }
            } finally {
              context.LexicalEnvironment = savedEnvironment;
            }
          }
          if (open.Unjudged) {
            const application = openApplication();
            if (open.Undetermined) return application;
          }
        }
        // proposal-runtime-types #sec-iteration-types: an iteration interface is
        // a STRUCTURAL record rather than a nominal one - its members are the
        // shape, and its type arguments appear inside them - so the
        // nominal-instantiation branch below, which is what carries
        // [[Arguments]], cannot see it and the resolution fell through to the
        // BARE interface.
        //
        // The arguments were therefore dropped: `type Iterable.<uint8>`,
        // `type Iterable.<string>` and `type Iterable` all interned to ONE type
        // object, so a program could not tell an iterable of numbers from an
        // iterable of strings through a type expression. The annotation path
        // resolves the same name through the checker, which does pass its
        // arguments, so the two disagreed about what one spelling meant.
        //
        // This is the interning half. The RELATION half is separate and
        // still open: nothing is assignable to these records through
        // `Reflect.isAssignable` even now that they carry their arguments, while
        // the checker accepts the same pairs at a parameter position. Both
        // records look right - the source is `~array~` or a nominal carrying its
        // [[LibraryName]], the target is the interface with its member - so the
        // remaining fault is in how the two are compared rather than in how
        // either is built.
        if (isIterationInterfaceName(name) && argRecords.length > 0) {
          const applied = protocolInterfaceRecord(name, argRecords);
          if (applied) {
            return applied;
          }
        }
        // proposal-runtime-types: a generic class/interface referenced with type
        // arguments is a nominal instantiation carrying those arguments (spec
        // ~nominal~ [[Arguments]]). Identity is the declaration plus the arguments
        // (folded into the intern key by orderKey), and reflection exposes them as
        // a `generic` view. Bare `T` and `T.<...>` are therefore distinct interned
        // types, and two `T.<A>` are one.
        if (baseRecord.Kind === 'nominal' && argRecords.length > 0) {
          // proposal-runtime-types #sec-higher-kinded-parameters: an argument
          // bound to a higher-kinded parameter must be a generic declaration of
          // matching arity. The two failures are told apart by one helper the
          // checker uses too, so the diagnostics cannot drift between the two
          // resolvers that attach arguments.
          const bad = badKindedArgument(baseRecord, argRecords);
          if (bad) {
            return bad.kind === 'not-generic'
              ? Throw.TypeError(
                '$1 is not a generic declaration; $2 expects one taking $3 type arguments',
                Value(displayType(bad.argument)), Value(bad.parameter), Value(String(bad.wanted)),
              )
              : Throw.TypeError(
                '$1 takes $2 type arguments; $3 expects one taking $4',
                Value(displayType(bad.argument)), Value(String(bad.supplied)),
                Value(bad.parameter), Value(String(bad.wanted)),
              );
          }
          // A type-position application needs the completed specialization's
          // contract, not the family's deliberately deferred Implements list.
          // Reuse the same application and publication path as value syntax.
          let specializedCtor = SpecializedClassConstructor(baseRecord.Declaration, argRecords, baseRecord.Constructor as Value | undefined);
          if (specializedCtor === undefined) {
            specializedCtor = Q(yield* MaterializeSpecialization(baseRecord.Declaration as ParseNode.ClassDeclaration,
              argRecords, baseRecord.Constructor as Value | undefined));
          }
          if (specializedCtor !== undefined) {
            const specialized = LookupClassType(specializedCtor);
            if (isTypeObject(specialized)) return specialized.TypeRecord;
            // A recursive application may still be under construction.
            return { ...baseRecord, Arguments: argRecords, Constructor: specializedCtor };
          }
          return { ...baseRecord, Arguments: argRecords };
        }
        return baseRecord;
      }
      // A library generic that resolves BELOW the class attach point - `Map`,
      // `Set`, the iteration interfaces reached by name - orders its named
      // arguments here, by the names the specification writes. An unknown name is
      // refused rather than silently positional.
      if (argNames2.some((n) => n !== undefined)) {
        const libNames = libraryTypeParameterNames(name);
        if (!libNames) {
          return Throw.TypeError('$1 does not name a type parameter of $2', Value(argNames2.find((n) => n !== undefined)!), Value(name));
        }
        const orderedLib = Q(yield* OrderNamedTypeArguments(
          libNames.map((n2) => ({ BindingIdentifier: { name: n2 } } as unknown as ParseNode.TypeParameter)),
          argRecords,
          argNames2,
          name,
        ));
        argRecords.length = 0;
        argRecords.push(...orderedLib);
      }
      const named = namedNumericLiteralRecord(name);
      if (named) {
        return named;
      }
      // proposal-runtime-types #sec-iteration-types. This is the RUNTIME
      // resolver, separate from the checker's in check.mts: a `const`
      // annotation is enforced here where a parameter annotation is answered
      // statically, so wiring only one makes a type resolve in some positions
      // and not others.
      // proposal-runtime-types: `Identity.<T>` reduces to T. It is consulted
      // ahead of the interfaces because it is an ALIAS - it answers with its
      // argument rather than with a record named Identity - and only when
      // applied, so a bare `Identity` stays a declaration a higher-kinded
      // parameter can bind. This is the runtime resolver; the checker has the
      // same branch, and a rule in one and not the other holds in some
      // positions only, which is how this feature has failed four times.
      if (name === 'Identity') {
        if (argRecords.length > 0) {
          const reduced = identityRecord(argRecords);
          if (reduced) {
            return reduced;
          }
        } else {
          // Unapplied: the parsed declaration, which a higher-kinded parameter
          // binds. Null before a prelude has run, in which case the ordinary
          // resolution continues.
          const declared = getParsedIdentityDeclaration();
          if (declared) {
            return declared;
          }
        }
      }
      const iteration = protocolInterfaceRecord(name, argRecords);
      if (iteration) {
        return iteration;
      }
      if (pattern && !node.TypeArguments && value instanceof ObjectValue && 'RegExpMatcher' in value) {
        return { Kind: 'literal', Value: value, Base: RuntimeTypeOf(value) };
      }
      return Throw.TypeError('$1 is not a type', Value(name));
    }
    case 'ParenthesizedType':
      return Q(yield* TypeNodeToTypeRecord(node.Type, asDeclaration));
    case 'PredefinedType':
      if (node.keyword === 'void') {
        return voidType;
      }
      return makePrimitive('null');
    case 'UnionType': {
      const Members: TypeRecord[] = [];
      for (const m of node.Types) {
        Members.push(Q(yield* TypeNodeToTypeRecord(m)));
      }
      // A written UNION's arms are ORDERED.
      //
      // `Members` is built by walking `node.Types` in SOURCE order, and this is
      // the record the BOUNDARY receives: `ConvertValueToUnion` iterates the
      // [[Members]] it is handed. So `{ x: int32 } | { x: uint8 }` and its
      // reverse were the same interned type, displayed identically and compared
      // `===`, and a value crossing into them selected a DIFFERENT arm - which
      // #sec-union-boundary-selection names as what its canonical ordering
      // exists to prevent: "a rule that read the order of the members would
      // therefore give one type two behaviours".
      //
      // The SCALAR case hid it, because `ConvertValueToUnion` ranks numeric
      // members by width and signedness and so does not depend on the order it
      // receives. An OBJECT arm has no ranking and the raw order showed through.
      //
      // Flatten and order the alternatives here. Full canonicalization
      // would also copy alias placeholders before the declaration fills them.
      const ordered = FlattenUnionMembers(Members);
      const armKeys = new Map(ordered.map((m) => [m, orderKey(m)]));
      ordered.sort((a, b) => ((armKeys.get(a) ?? '') < (armKeys.get(b) ?? '') ? -1 : 1));
      return { Kind: 'union', Members: ordered };
    }
    case 'IntersectionType': {
      const Members: TypeRecord[] = [];
      for (const m of node.Types) {
        Members.push(Q(yield* TypeNodeToTypeRecord(m)));
      }
      return { Kind: 'intersection', Members };
    }
    case 'ArrayType': {
      // sec-type-expressions: a named type argument must name a declared
      // parameter. An array type takes TypeArguments and declares NONE - the
      // grammar names neither its extent nor its element - so a name here can
      // match nothing and is refused rather than silently ignored.
      for (const argNode of node.TypeArguments?.TypeArgumentList ?? []) {
        const named = (argNode as { ArgumentName?: string }).ArgumentName;
        if (named !== undefined) {
          return Throw.TypeError('$1 does not name a type parameter of $2', Value(named), Value('an array type'));
        }
      }
      // The arity half of the same rule, kept HERE as well as in the checker's
      // resolveType because the two resolvers must agree on what an annotation
      // means - a rule enforced in one and not the other is a rule that holds
      // in some positions. An array type's one argument is its element; a
      // second was read as the length type in an early draft and never wired
      // to anything, so extra arguments were silently discarded.
      if (node.TypeArguments && node.TypeArguments.TypeArgumentList.length > 1) {
        return Throw.TypeError('an array type takes a single type argument');
      }
      const Element = node.TypeArguments && node.TypeArguments.TypeArgumentList.length > 0
        ? Q(yield* TypeNodeToTypeRecord(node.TypeArguments.TypeArgumentList[0]))
        : anyType;
      let Extent: number | 'dynamic' = 'dynamic';
      if (node.ArrayExtent) {
        if (node.ArrayExtent.type === 'NumericLiteral') {
          Extent = (node.ArrayExtent as { value: number }).value;
        } else {
          // An extent naming an UNBOUND type parameter is carried as that
          // parameter and substituted at the application, not evaluated here.
          // Evaluating it is too early in a class or interface FIELD, where the
          // annotation resolves when the declaration does and the arguments
          // arrive later; the checker's ArrayType arm already carries it, and
          // its own comment says why the two must agree - "a rule enforced in
          // one and not the other is a rule that holds in some positions".
          //
          // Only where the parameter is UNBOUND. Where a frame has bound it -
          // which is every specialization, `f.<4, 2>` binding `N` to 4 - the
          // extent evaluates as it always did, and carrying the binding instead
          // broke exactly that case. [[Extent]] is
          // `number | ~dynamic~ | a Type Record`, so the unbound form needs no
          // new representation.
          if (node.ArrayExtent.type === 'IdentifierReference') {
            const extentName = (node.ArrayExtent as { name?: string }).name;
            const bound = extentName === undefined ? null : lookupTypeParameter(extentName, node.ArrayExtent);
            if (bound !== null && bound.Kind === 'parameter') {
              return { Kind: 'array', Element, Extent: bound };
            }
            // A type parameter of the declaration that is unbound here, or
            // bound to the unapplied `any` of a declaration-time reading, is an
            // open extent, not a value to evaluate: the signature of
            // `g<N: uint32>(x: [N].<uint8>)` is read before any application
            // binds `N`, and evaluating `N` then yielded the `any` Type Object
            // and "[Function] is not a type" on every plain call (round 5, Q8).
            if (extentName !== undefined && (bound === null || bound.Kind === 'any')
                && ResolveBindingDeclaration(node.ArrayExtent, extentName)?.kind === 'type-parameter') {
              return { Kind: 'array', Element, Extent: { Kind: 'parameter', Name: extentName } as unknown as TypeRecord };
            }
          }
          // A computed extent evaluates; #sec-compile-time-evaluability's
          // budget joins later.
          // An extent that names an OPEN parameter - `[S * 2]` where `S` is not
          // yet bound, as a generic declaration's own evaluation has it - is
          // itself open until specialization, as a bare `[S]` is above; it is
          // not computed from the placeholder (which read as NaN, or as the
          // name: `[S + 1]` was "S1").
          if (ExtentNamesOpenParameter(node.ArrayExtent)) {
            return {
              Kind: 'array', Element,
              Extent: { Kind: 'parameter', Name: (node.ArrayExtent as { sourceText?: string }).sourceText ?? 'extent' } as unknown as TypeRecord,
            } as unknown as TypeRecord;
          }
          const v = Q(yield* evaluateTypeInitializer(node.ArrayExtent, anyType, 'an array extent'));
          // A TYPED number counts. A value generic binds the value its
          // constraint admits - `f.<4, 2>` over `<N: uint32, I: uint32>` binds a
          // `uint32` 4, not a Number 4, and the two are never SameValue under
          // this proposal - so requiring a plain Number rejected `[N].<T>` with
          // a value-generic extent, which is the very shape #sec-check-elision
          // is written about. The unwrap admits both spellings of one number,
          // as the array membership rule already does for a length.
          const numeric = v instanceof NumberValue ? R(v)
            : (isTypedNumber(v) ? Number(v.numberValue()) : undefined); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
          if (typeof numeric !== 'number' || !Number.isInteger(numeric) || numeric < 0) {
            return Throw.TypeError('$1 is not a type', v);
          }
          Extent = numeric;
        }
      }
      return { Kind: 'array', Element, Extent };
    }
    case 'TupleType': {
      const Elements: TupleElementRecord[] = [];
      for (const e of node.TupleElementList) {
        const Type = Q(yield* TypeNodeToTypeRecord(e.Type));
        let Initial: Value | 'none' = 'none';
        if (e.Initializer) {
          // The default's VALUE, evaluated once for the type. A tuple type is
          // interned, so this value is shared by every use of the type; the
          // compile-time restriction is what makes that unobservable, since a
          // value type or a string is copied rather than aliased.
          //
          // #sec-array-and-tuple-types states that restriction in the same words
          // as #sec-object-types states it of a member: "The |Initializer| must
          // be compile-time evaluable ... and it is a type error otherwise." It
          // was enforced for a member and not here, so a tuple default could
          // call `eval` or read the clock, and the shared value the note above
          // relies on being unobservable was neither.
          const outsideElement = FirstNonEvaluableValue(e.Initializer as never);
          if (outsideElement !== undefined) {
            return Throw.TypeError('a tuple element default must be compile-time evaluable, and $1 is not', Value(outsideElement));
          }
          Initial = Q(yield* evaluateTypeInitializer(e.Initializer, Type, 'a tuple element default'));
        }
        if (e.Rest && Type.Kind === 'tuple') Elements.push(...Type.Elements);
        else Elements.push({ Type, Rest: e.Rest, Initial,
          ...(e.Initializer && mentionsTypeParameter(Type) ? { InitializerNode: e.Initializer } : {}) });
      }
      const type = { Kind: 'tuple' as const, Elements };
      const placement = TupleDefaultPlacementError(type);
      if (placement) return Throw.TypeError('$1 is not a type', Value(placement));
      return type;
    }
    case 'PatternType':
      // table-metadata-values: source and flags, never a RegExp object.
      return { Kind: 'pattern', Source: node.Source, Flags: node.Flags };
    case 'RangeType': {
      // table-metadata-values: the endpoints and their bounds, never a Range
      // object. An endpoint is a compile-time constant, so it is read straight
      // off the literal node.
      const endpoint = (lit: ParseNode.LiteralType | null): Value | undefined => {
        if (lit === null) {
          return undefined;
        }
        const raw = lit.negated && typeof lit.value === 'number' ? -lit.value : lit.value;
        return Value(raw as never);
      };
      return {
        Kind: 'range',
        Start: endpoint(node.RangeTypeStart),
        End: endpoint(node.RangeTypeEnd),
        StartSource: node.RangeTypeStart?.SourceText,
        EndSource: node.RangeTypeEnd?.SourceText,
        StartBound: node.RangeTypeStartBound ?? undefined,
        EndBound: node.RangeTypeEndBound ?? undefined,
      };
    }
    case 'LiteralType': {
      // #sec-match-patterns: in a type pattern, the literal of its position's
      // numeric type, as the checker resolved it.
      const positioned = TypePatternLiteralOf(node);
      if (positioned) return positioned;
      const raw = node.negated && typeof node.value === 'number' ? -node.value : node.value;
      if (node.kind === 'imaginary') {
        return Throw.TypeError('$1 is not supported yet', Value('an imaginary literal type'));
      }
      return { Kind: 'literal', Value: Value(raw as never), Base: literalBase(node.kind), SourceText: node.SourceText };
    }
    case 'ObjectType': {
      const slots = Q(yield* operationSlotsFromMembers(node.TypeMemberList));
      const Properties = [];
      const IndexSignatures = [];
      for (const member of node.TypeMemberList) {
        if (member.type === 'IndexSignature') {
          IndexSignatures.push({
            Key: Q(yield* TypeNodeToTypeRecord(member.KeyTypeAnnotation.Type)),
            Value: Q(yield* TypeNodeToTypeRecord(member.ValueTypeAnnotation.Type)),
          });
          continue;
        }
        if (!member.PropertyName) continue;
        const rawName = member.PropertyName as { name?: string, value?: string | number | bigint };
        // A numeric or string property name contributes its value; a numeric key
        // canonicalizes to its string form, as an object key does in JavaScript
        // (`{ 1: x }` has key `"1"`).
        const rawKey = rawName.name ?? rawName.value;
        let key: string | SymbolValue;
        if (typeof rawKey === 'number' || typeof rawKey === 'bigint') {
          key = String(rawKey);
        } else if (typeof rawKey === 'string') {
          key = rawKey;
        } else {
          // proposal-runtime-types: |TypeMember| takes a |PropertyName|, which
          // includes a |ComputedPropertyName|, so the grammar has always
          // admitted `{ [`Symbol.iterator`]: T }` - the evaluation refused it.
          // A Property Type Record's [[Key]] is a property key, a String or a
          // Symbol, and this is where it becomes one.
          //
          // The expression is evaluated under #sec-compile-time-evaluability,
          // which confines evaluation to checking and reads declarations rather
          // than run-time bindings: `Symbol.iterator` resolves, and a binding
          // whose value is only known at run time does not.
          const computed = (member.PropertyName as { ComputedPropertyName?: ParseNode }).ComputedPropertyName;
          if (!computed) {
            return Throw.TypeError('$1 is not supported yet', Value('a computed member name'));
          }
          const reference = Q(EnsureCompletion(yield* Evaluate(computed as never)));
          const evaluated = Q(yield* GetValue(reference as never));
          if (evaluated instanceof SymbolValue) {
            key = evaluated;
          } else if (evaluated instanceof JSStringValue) {
            key = evaluated.stringValue();
          } else {
            // ToPropertyKey would accept anything; a member key that came from
            // coercing a number or an object is a key the program did not
            // write, so it is refused rather than guessed at.
            return Throw.TypeError('$1 is not a valid member key', evaluated);
          }
        }
        let type: TypeRecord;
        if (member.TypeAnnotation) {
          type = Q(yield* TypeNodeToTypeRecord(member.TypeAnnotation.Type));
        } else if (member.MethodSignature) {
          // A METHOD member carries the
          // self marker as its [[ThisType]], here as in an interface and as in a
          // class. Method syntax means "expects a receiver", and [[ThisType]] is
          // where that is said; a member written `m: () => uint8` says the
          // opposite and is left unmarked, which is the distinction the syntax
          // draws.
          // A method's OWN type parameters are in scope across its signature and
          // nowhere else. #sec-type-membership:
          // `MethodSignature : TypeParameters? '(' … ')' TypeAnnotation?`, and
          // `TypeMember` is the production an object type and an interface body
          // SHARE - so `{ m<T>(v: T): T }` is as grammatical as the interface
          // spelling and must resolve.
          //
          // Without the frame `T` fell through to a BINDING lookup here, and
          // `type G = { m<T>(v: T): T }` raised `ReferenceError: "T" is not
          // defined` on the declaration alone. The CHECKER resolved it correctly
          // once its own scope was pushed - measured, params ["T"] return T - so
          // this half is what remained.
          //
          // Bound to ~any~: nothing supplies an argument for a method's
          // parameter at this point, and the frame exists to stop the name being
          // read as a value. Pushed per MEMBER, so a sibling `n: T` still fails.
          const methodTypeParameters = (member.MethodSignature as unknown as {
            TypeParameters?: { TypeParameterList?: readonly ParseNode[] } | null,
          }).TypeParameters?.TypeParameterList ?? [];
          const methodFrame = new Map<string, TypeRecord>();
          for (const q of methodTypeParameters) {
            const pname = (q as unknown as { BindingIdentifier?: { name?: string } }).BindingIdentifier?.name;
            if (pname) {
              methodFrame.set(pname, { Kind: 'any' } as TypeRecord);
            }
          }
          if (methodFrame.size > 0) {
            pushTypeParameterFrame(methodFrame);
          }
          let attempt;
          try {
            attempt = EnsureCompletion(yield* functionRecordFromSignature(
              member.MethodSignature.FunctionTypeParameterList,
              member.MethodSignature.TypeAnnotation,
              (member.MethodSignature as unknown as { TypeParameters?: { TypeParameterList?: readonly ParseNode.TypeParameter[] } }).TypeParameters?.TypeParameterList,
            ));
          } finally {
            if (methodFrame.size > 0) {
              popTypeParameterFrame();
            }
          }
          if (attempt.Type !== 'normal') {
            // No caller reaches a member that its own clauses refuse for these
            // arguments, and nothing is asked of what its signature names.
            const offered = Q(yield* MemberIsOffered(member.MethodSignature));
            if (!offered) attempt = EnsureCompletion(anyType);
          }
          const built = Q(attempt);
          type = built.Kind === 'function'
            ? { Kind: 'function', Signatures: built.Signatures.map((sig) => ({ ...sig, ThisType: SelfThisTypeRecord })) }
            : built;
        } else {
          type = anyType;
        }
        // The DECLARED DEFAULT of `page?: uint8 = 0` (#sec-object-types), read
        // the same way and at the same point an INTERFACE member's is, because
        // an object type "is the inline form of an interface" and the two
        // spellings must mean one thing. Without it a structural type parsed a
        // default and dropped it, so `Composite.<S>({id: 7})` and
        // `Composite.<S>({id: 7, page: 0})` were two objects where the clause
        // promises one, and a typed parse filled nothing.
        let initial;
        const memberInitializer = (member as { Initializer?: ParseNode | null }).Initializer;
        if (memberInitializer) {
        // #sec-object-types: "The |Initializer| must be compile-time evaluable
          // (#sec-compile-time-evaluability) and it is a type error otherwise."
          // The syntactic half of that, checked before evaluating: a form outside
          // #annex-evaluable-fragment is refused by name rather than by whatever
          // its evaluation happens to do.
          const outsideMember = FirstNonEvaluableValue(memberInitializer as never);
          if (outsideMember !== undefined) {
            return Throw.TypeError('a member default must be compile-time evaluable, and $1 is not', Value(outsideMember));
          }
          // Refused rather than dropped, and for the same reason the interface
          // walk refuses it: #sec-object-types requires the |Initializer| to be
          // compile-time evaluable "and it is a type error otherwise", and the
          // two spellings mean one thing.
          // The library half of the fragment applies to what this evaluation
          // REACHES, so the scope is opened around it: an excluded built-in is
          // refused at the call, wherever the call came from.
          initial = Q(yield* evaluateTypeInitializer(memberInitializer, type, 'an object member default'));
        }
        const keyDependency = member.PropertyName ? SymbolKeyDependencyOf(member.PropertyName) : undefined;
        Properties.push({ key, keyDependency, type, optional: member.Optional, readonly: !!member.MethodSignature || member.Readonly, initial,
          ...(memberInitializer && mentionsTypeParameter(type) ? { InitializerNode: memberInitializer } : {}) });
      }
      return operationBody({ Kind: 'object', Properties, IndexSignatures, ...slots });
    }
    case 'FunctionType': {
      const fn = Q(yield* functionRecordFromSignature(node.FunctionTypeParameterList,
        { Type: node.ReturnType } as ParseNode.TypeAnnotation, node.TypeParameters?.TypeParameterList)) as FunctionRecord;
      if (!node.Construct) return fn;
      const signature = fn.Signatures[0];
      const result = constructResult(signature.Return!);
      if (!result) return Throw.TypeError('$1', Value('a construct signature requires an object result'));
      return { Kind: 'object', Properties: [], IndexSignatures: [], Construct: { Kind: 'function', Signatures: [{ ...signature, Return: result }] } };
    }
    case 'ReferenceType': {
      // proposal-runtime-types (references extension; spec ~reference~ kind): a
      // `ref T` type is a reference to a storage location holding a T. Its Type
      // Record is { Kind: 'reference', Target: <T's record> }; interning and
      // reflection over the reference kind are already provided.
      const Target = Q(yield* TypeNodeToTypeRecord(node.Type));
      return { Kind: 'reference', Target };
    }
    case 'SharedType': {
      // proposal-runtime-types #sec-threading-shared-modifier: `shared T` is the
      // Type Record { Kind: 'shared', Target: <T's record> }.
      //
      // The admission rule is the value types: it is a type error if the operand
      // is not one. `shared` decides WHERE storage lives, and the only storage
      // whose placement is in question is the storage that would otherwise sit in
      // a register, a stack slot, or a thread-local nursery. An object is already
      // shared - there is one heap, so a thread that reaches a reference reaches
      // the object - which is why `shared Map` is refused rather than accepted as
      // a no-op: accepting it would suggest a CONCURRENT map, when what the
      // design offers is the ordinary one under a Lock.
      //
      // Nested `shared` is an error (the core states it at #sec-array-and-tuple-
      // types), and so is `shared ref T`: a reference denotes a location, not a
      // value, and a location is already reachable from wherever the thread that
      // holds it can reach.
      const Target = Q(yield* TypeNodeToTypeRecord(node.Type));
      if (Target.Kind === 'shared') {
        return Throw.TypeError('$1 is not a valid type', Value('shared of a shared type'));
      }
      if (Target.Kind === 'reference') {
        return Throw.TypeError('$1 is not a valid type', Value('shared of a reference type'));
      }
      // #sec-threading-shared-modifier: "An open operand retains this formation
      // obligation ... An unresolved generic operand or class layout retains the
      // existing deferral." A field `s: shared [N].<T>` of a generic class is
      // formed here once for the class, with `T` and `N` still open, and the
      // operand cannot be judged until an application closes it - which the
      // checking pass does, for every application it sees. Judging the open
      // operand here refused every generic class that holds shared storage.
      // The two refusals are told apart: the type that is not a value type,
      // and the value type with no layout, a `string` or a value class with a
      // field of one. The message said "which is not a value type" of both,
      // and of the second it is false (#sec-value-types).
      if (!mentionsTypeParameter(Target) && !IsSharableValueType(Target)) {
        if (!IsValueType(Target)) {
          return Throw.TypeError('$1 is not a valid type: $2 is not a value type, and an object is reached from every thread already', Value(`shared ${displayType(Target)}`), Value(displayType(Target)));
        }
        return Throw.TypeError('$1 is not a valid type: $2 has no layout, and shared storage holds a value of a fixed size', Value(`shared ${displayType(Target)}`), Value(displayType(Target)));
      }
      return { Kind: 'shared', Target };
    }
    case 'KeyOfType': {
      // proposal-runtime-types #sec-keyof: keyof denotes GetTypeObject of the
      // Type Record KeyTypesOf returns for the operand.
      //
      // A type with no keys answers with the EMPTY type rather than throwing. It
      // is not an unknown answer - a type with no keys has an empty key set - and
      // an empty object type already answered that way, so `keyof {}` and
      // `keyof uint8` disagreed for no reason a reader could give. It also
      // composes: a helper written over `keyof T` works for a T that happens to
      // have nothing to map, where a throw made every caller special-case it.
      const operand = Q(yield* TypeNodeToTypeRecord(node.Type));
      return KeyTypesOf(CanonicalizeType(operand));
    }
    case 'ParameterizedType': {
      // A parameterization whose operand
      // is any |PostfixType| rather than a bare |TypeName|.
      //
      // The record it builds is the one an alias spelling already produces:
      // `type E = string.<{brand}>; type N = E.<{brand}>` and
      // `string.<{brand}>.<{brand}>` intern to the same type, which is the check
      // that this adds SYNTAX and not semantics.
      const baseRecord = Q(yield* TypeNodeToTypeRecord(node.BaseType));
      // Intern the BASE's Type Object, not only the parameterization's.
      //
      // The inline form builds its base as an intermediate record and never
      // asked for a Type Object, so nothing was interned for it. A later
      // `type A = [].<uint8>` then found the only Type Object whose record
      // matched closely enough - this parameterization's - and bound to THAT,
      // so `A` reported the brand `T` declared. Declaring `A` first hid it,
      // because then the array had a Type Object of its own to sit under.
      //
      // Only arrays showed it: every other base in the six operand shapes is
      // either a builtin with a pre-existing Type Object or reached through a
      // path that interns one.
      GetTypeObject(baseRecord);
      const args = node.TypeArguments.TypeArgumentList;
      const argRecords: TypeRecord[] = [];
      for (const a of args) {
        // A computed argument in this METADATA position may yield the metadata
        // itself - the design's `float32.<multiplyDimensions(D, D2)>` returns
        // a Dimensions object - which is the metadata of the type, not a type.
        if (args.length === 1 && (a as { type?: string }).type === 'ComputedType') {
          const computed = Q(yield* evaluateComputedType(a as never, true));
          if (isTypeObject(computed)) {
            argRecords.push(computed.TypeRecord as TypeRecord);
            continue;
          }
          if (computed instanceof ObjectValue) {
            argRecords.push(metadataAsObjectRecord(Q(yield* MetadataRecordFromObjectValue(computed))));
            continue;
          }
        }
        argRecords.push(Q(yield* TypeNodeToTypeRecord(a)));
      }
      const metadataRecord = argRecords.length === 1 && argRecords[0]!.Kind === 'object'
        ? argRecords[0]!
        : null;
      if (!metadataRecord) {
        return Throw.TypeError(
          '$1 takes a metadata record',
          Value(displayType(baseRecord)),
        );
      }
      // A META TYPE named as the argument makes the application a family, as
      // the unchained form does: `complex.<E>.<P>` in a cast's target is every
      // P-parameterization, and a family is never the same type as a member.
      const namedMetaType = MetaTypeNamedByArgument(metadataRecord, baseRecord);
      if (namedMetaType !== undefined) {
        return { Kind: 'parameterized', Base: baseRecord, Metadata: Q(MetadataObjectFromType(metadataRecord, baseRecord)), MetaType: namedMetaType } as TypeRecord;
      }
      // CanonicalizeType is what makes the inline spelling and the alias
      // spelling the SAME type rather than two equal ones. The neighbouring
      // TypeReference path reaches it through its own caller; this arm returns
      // a freshly built record and has to intern it itself.
      return CanonicalizeType({
        Kind: 'parameterized',
        Base: baseRecord,
        Metadata: Q(MetadataObjectFromType(metadataRecord, baseRecord)),
      } as TypeRecord);
    }
    case 'IndexedAccessType': {
      // proposal-runtime-types (typeprogramming.md 4.1): `T[K]` is the union, over
      // each arm _t_ of `T` and each literal key _k_ of `K`, of the type of _t_'s
      // property named _k_; an optional property's access admits `undefined`
      // (whose type is `void`). This is the operator form of the kit's `indexed`.
      const objectType = CanonicalizeType(Q(yield* TypeNodeToTypeRecord(node.ObjectType)));
      const indexType = Q(yield* TypeNodeToTypeRecord(node.IndexType));
      // Where a type PARAMETER is involved
      // the access is deferred rather than refused, and the two resolvers have to
      // agree about that: `#sec-indexedtypeof` states one operation, and a
      // checker that defers while the runtime raises is exactly the drift the
      // shared record was extracted to prevent.
      //
      // It was not prevented. `IndexedAccessTypeRecord` had two callers, both in
      // the checker, while this arm kept its own copy of the walk - so
      // `class Box<T, K: keyof T> { v: T[K]; }` was refused here and deferred
      // there. The deferred case now comes from the one implementation; the walk
      // below still runs for everything else, because it raises three DISTINCT
      // errors where the shared helper answers a single null.
      const access = IndexedAccessTypeRecord(objectType, indexType);
      if (access && (access.Kind === 'deferred' || access.Kind === 'any')) {
        return access;
      }
      const arms = objectType.Kind === 'union' ? objectType.Members : [objectType];
      const keys = indexType.Kind === 'union' ? indexType.Members : [indexType];
      const results: TypeRecord[] = [];
      for (const armRaw of arms) {
        // See through a nominal structure (an interface or dependent record) and a
        // metadata-parameterized type to the underlying object.
        let arm = armRaw;
        while ((arm.Kind === 'nominal' && arm.Structure) || arm.Kind === 'parameterized') {
          arm = arm.Kind === 'parameterized' ? arm.Base : arm.Structure!;
        }
        if (arm.Kind !== 'object') {
          return Throw.TypeError('$1 is not a type', Value('indexed access of a type with no properties'));
        }
        for (const key of keys) {
          if (key.Kind !== 'literal' || !(key.Value instanceof JSStringValue)) {
            return Throw.TypeError('$1', Value('an indexed access key must be a string literal type'));
          }
          const keyName = key.Value.stringValue();
          const prop = arm.Properties.find((p) => p.key === keyName);
          if (!prop) {
            return Throw.TypeError('$1', Value(`property '${keyName}' does not exist on the indexed type`));
          }
          // proposal-runtime-types #sec-null-and-undefined-types: an optional
          // property's access admits `undefined`, which is now the `undefined`
          // TYPE. This previously had to spell that admission as a literal over
          // ~void~, because the `undefined` name resolved to ~void~ and ~void~
          // has empty membership; with the name resolving to the primitive the
          // clause specifies, the type says what it means directly.
          const undefinedType: TypeRecord = makePrimitive('undefined');
          results.push(prop.optional
            ? CanonicalizeType({ Kind: 'union', Members: [prop.type, undefinedType] })
            : prop.type);
        }
      }
      return CanonicalizeType({ Kind: 'union', Members: results });
    }
    case 'ComputedType': {
      const pending = pendingComputedType(node);
      if (pending) return pending;
      // #sec-evaluatebuildercall: the callee evaluates and is called with the
      // evaluated arguments; the result must be a Type Object.
      const completion = EnsureCompletion(yield* evaluateComputedType(node));
      if (completion.Type !== 'normal') return completion;
      const result = completion.Value;
      if (isTypeObject(result)) {
        return TypeResultContextOf(completion) ?? result.TypeRecord;
      }
      // A repeated builder call can supply a graph edge. Resolving this
      // type position needs a completed type, even inside an alias.
      if (BuilderOperand(result)) return Throw.TypeError('the recursive type is not complete');
      return Throw.TypeError('$1 is not a type', result);
    }
    default:
      // Exhaustive over the type nodes; kept as a defensive branch for a node
      // shape the parser could not have produced.
      return Throw.TypeError('$1 is not supported yet', Value(`a type of kind ${(node as ParseNode).type}`));
  }
}

/**
 * proposal-runtime-types #sec-keytypesof: the type of the keys of `t`, or the
 * sentinel `empty` where `t` has no keys. `keyof` denotes GetTypeObject of this
 * Record; it is a type error when this returns empty. These are also the rules
 * of the kit's `keysOf`, so operator and helper cannot drift.
 */
/**
 * `T[K]` over resolved operands: the union, over each arm of _T_ and each literal
 * key of _K_, of the type of that arm's property, with an optional property's
 * access admitting `undefined`.
 *
 * Shared by the runtime resolver and the checker's `resolveType`. It returns
 * ~null~ where the
 * runtime raises a type error, so the checker can answer "no type" without
 * throwing while the runtime keeps reporting which of the three ways it failed.
 * Extracted rather than copied because a second copy of this walk is how the
 * two resolvers diverge.
 */

/**
 * The name of the deferred indexed access of _objectType_ by _indexType_, or
 * null where the access can be computed instead.
 *
 * Deferred exactly when a parameter is involved on either side, which is the
 * only case in which the walk below cannot proceed for a reason that is not an
 * error.
 */
function deferredIndexedName(objectType: TypeRecord, indexType: TypeRecord): string | null {
  const mentionsParameter = (t: TypeRecord): boolean => {
    if (t.Kind === 'parameter') {
      return true;
    }
    if (t.Kind === 'union' || t.Kind === 'intersection') {
      return (t.Members as readonly TypeRecord[]).some(mentionsParameter);
    }
    return false;
  };
  if (!mentionsParameter(objectType) && !mentionsParameter(indexType)) {
    return null;
  }
  // A parameter contributes its NAME, not its display: `displayType` renders a
  // constrained parameter as `K: keyof T`, which would put the constraint inside
  // the composed name. That reads badly in an error - `T[K: never]` - and, worse,
  // makes IDENTITY depend on the constraint being resolved identically on both
  // sides. The name is the identity, so it has to be the one thing about the
  // parameter that cannot vary.
  const part = (t: TypeRecord): string => (t.Kind === 'parameter' ? t.Name : displayType(t));
  return `${part(objectType)}[${part(indexType)}]`;
}

export function IndexedAccessTypeRecord(objectType: TypeRecord, indexType: TypeRecord): TypeRecord | null {
  // Where either side is a type PARAMETER
  // the access cannot be computed - within the declaration nothing is known
  // about `T` - but it is not an error either, and answering null made it one
  // by omission: the annotation `T[K]` resolved to nothing, so `return 5` from
  // it was accepted for want of anything to check against.
  //
  // It answers a DEFERRED type instead, opaque like the parameters it is
  // composed from: it relates to itself and to nothing concrete. It is spelled
  // as a ~parameter~ record with a composed [[Name]] rather than as a new kind,
  // which is what makes `o[k]` and the annotation `T[K]` agree - both reach
  // here, both build the same name, and the existing parameter relation gives
  // identity for free. A composed name cannot collide with a declared one,
  // since `T["n"]` is not an identifier.
  const deferredName = deferredIndexedName(objectType, indexType);
  if (deferredName !== null) {
    // WITH ITS OPERANDS, so that a call can get out of the deferral. The opaque
    // record was right inside the declaration and had no exit: it carried no
    // operands, so when a call bound `T` to `P` and `K` to `'a'`,
    // `substituteTypeParameters` saw a parameter named "T[K]" matching no
    // binding and left it alone, and #sec-indexed-access-types' own worked
    // example did not compile. The substitution now reaches into `Deferred`,
    // and evaluates the access here once neither operand mentions a parameter.
    return { Kind: 'deferred', Operator: 'indexed', Operands: [objectType, indexType] };
  }
  const arms = objectType.Kind === 'union' ? objectType.Members : [objectType];
  const keys = indexType.Kind === 'union' ? indexType.Members : [indexType];
  const results: TypeRecord[] = [];
  for (const armRaw of arms) {
    let arm = armRaw;
    while ((arm.Kind === 'nominal' && arm.Structure) || arm.Kind === 'parameterized') {
      arm = arm.Kind === 'parameterized' ? arm.Base : arm.Structure!;
    }
    if (arm.Kind === 'any') return arm;
    if (arm.Kind !== 'object') {
      return null;
    }
    for (const key of keys) {
      if (key.Kind !== 'literal' || !(key.Value instanceof JSStringValue)) {
        return null;
      }
      const keyName = key.Value.stringValue();
      const prop = arm.Properties.find((p) => p.key === keyName);
      if (!prop) {
        return null;
      }
      const undefinedType: TypeRecord = makePrimitive('undefined');
      results.push(prop.optional
        ? CanonicalizeType({ Kind: 'union', Members: [prop.type, undefinedType] })
        : prop.type);
    }
  }
  return CanonicalizeType({ Kind: 'union', Members: results });
}

export function KeyTypesOf(t: TypeRecord): TypeRecord {
  // #sec-keyof, the step before every other: an operand that involves an
  // unbound parameter has keys that are UNKNOWN rather than absent, so the
  // operator is carried as a ~deferred~ record and applied once a
  // specialization binds it. This is the one implementation of `keyof`; the
  // checker's `KeyOfType` arm calls it, and the run time's annotation path
  // does too, so `type F = <T>(o: T) => keyof T` reads the same in both -
  // where before the checker deferred here and the run time reached the
  // "anything else has no keys" step below and answered `never`.
  if (mentionsTypeParameter(t)) {
    return { Kind: 'deferred', Operator: 'keyof', Operands: [t] } as TypeRecord;
  }
  // A value of ~any~ may have any key.
  if (t.Kind === 'any') {
    return CanonicalizeType({ Kind: 'union', Members: [makePrimitive('string'), makePrimitive('symbol'), makePrimitive('uint', [32])] });
  }
  if (t.Kind === 'object') {
    const keys: TypeRecord[] = [];
    for (const p of t.Properties) {
      // proposal-runtime-types #sec-keytypesof: "If _p_.[[Key]] is a String, let
      // _base_ be the Type Record of the String type. Else, let _base_ be the
      // Type Record of the Symbol type."
      //
      // The comment this replaces said Symbol keys were not yet representable in
      // object types. They are: a Property Type Record's [[Key]] is `string |
      // SymbolValue` (records.mts) and `propertyKeyValue` below already returns
      // either. Giving a Symbol key the `string` base made `keyof { [s]: uint8 }`
      // report a literal type OF STRING for a key that is not one, so a consumer
      // reading the base to decide how to index read the wrong answer.
      keys.push({
        Kind: 'literal',
        Value: propertyKeyValue(p.key),
        Base: makePrimitive(typeof p.key === 'string' ? 'string' : 'symbol'),
      });
    }
    for (const x of t.IndexSignatures) {
      keys.push(x.Key);
    }
    return CanonicalizeType({ Kind: 'union', Members: keys });
  }
  // proposal-runtime-types: a CLASS type's keys are its declared instance
  // members. An interface answers already, because its Type Record carries a
  // [[Structure]] that this operation reads; a class type carries none - it is
  // { Kind: nominal, Declaration, Constructor } - so `keyof C` reported a type
  // with no keys while `keyof I` for an interface of the same shape answered.
  //
  // Derived from the declaration rather than by giving a class a [[Structure]]:
  // the structure is read by overload viability to decide that an INTERFACE
  // parameter is structural, and a class must stay nominal by declaration.
  if (t.Kind === 'nominal' && t.Structure === undefined && t.Declaration !== undefined
      && ((t.Declaration as { type?: string }).type === 'ClassDeclaration'
        || (t.Declaration as { type?: string }).type === 'ClassExpression')) {
    const body = (t.Declaration as unknown as {
      ClassTail?: { ClassBody?: readonly unknown[] },
    }).ClassTail?.ClassBody ?? [];
    const keys: TypeRecord[] = [];
    for (const element of body) {
      const el = element as {
        static?: boolean,
        ClassElementName?: { type?: string, name?: string },
      };
      // A static belongs to the constructor, reached through `keyof Reflect.typeOf(C)`.
      // A private name is not a property key and cannot be written as one. A
      // computed name is not known here, so it contributes nothing rather than
      // a guess.
      if (el.static || el.ClassElementName?.type !== 'IdentifierName') {
        continue;
      }
      const name = el.ClassElementName.name;
      if (typeof name !== 'string') {
        continue;
      }
      keys.push({ Kind: 'literal', Value: Value(name), Base: makePrimitive('string') });
    }
    return CanonicalizeType({ Kind: 'union', Members: keys });
  }
  if (t.Kind === 'intersection') {
    // An intersection has every key its members have, so a member with none
    // contributes none rather than voiding the whole: `keyof (A & uint8)` is
    // `keyof A`. It answered with no keys at all while the sentinel existed,
    // which is a behaviour CHANGE rather than a simplification.
    const keys: TypeRecord[] = [];
    for (const m of t.Members) {
      keys.push(KeyTypesOf(m));
    }
    return CanonicalizeType({ Kind: 'union', Members: keys });
  }
  if (t.Kind === 'union') {
    if (t.Members.length === 0) {
      return t;
    }
    // A union's keys are the keys common to every member. Of two members each
    // gives those of its keys that the other one's admit, so that `'a'` is a key
    // of `{ [key: string]: T } | { a: T }` in either order. A member with no keys
    // needs no special case: nothing is assignable to the empty type.
    const keysOf = (member: TypeRecord): readonly TypeRecord[] => {
      const keys = KeyTypesOf(member);
      return keys.Kind === 'union' ? keys.Members : [keys];
    };
    const [first, ...others] = t.Members.map(keysOf);
    const admitted = (keys: readonly TypeRecord[], by: readonly TypeRecord[]) => keys.filter((key) => by.some((other) => IsAssignable(key, other)));
    const kept = others.reduce((common, keys) => [...admitted(common, keys), ...admitted(keys, common)], first!);
    return CanonicalizeType({ Kind: 'union', Members: kept });
  }
  if (t.Kind === 'parameterized') {
    return KeyTypesOf(t.Base);
  }
  // proposal-runtime-types (dependentrecordtypes.md, keyof): a dependent record
  // type and an interface are nominal types with a resolved structure; keyof
  // sees through to that structure's keys, as it sees through a refinement to
  // its base.
  if (t.Kind === 'nominal' && t.Structure) {
    return KeyTypesOf(t.Structure);
  }
  // Anything else has no keys, which is a definite answer - the empty type -
  // rather than an unknown one.
  return CanonicalizeType({ Kind: 'union', Members: [] });
}

/** Whether a mathematical value fits a numeric value type. */
export function fitsNumericType(v: number | bigint, name: string, args: readonly (TypeRecord | number)[]): boolean {
  // A width may reach here as a numeric literal record (a value parameter's
  // binding, typed or not) from a record no constructor canonicalized: read it
  // as its number, or every value falls outside the range.
  // Some callers pass a record's absent Arguments (a float's); they read none.
  args = (args ?? []).map(CanonicalWidthArgument);
  if (name === 'uint' || name === 'int') {
    const bits = args[0];
    // The width of `uint.<N>` is open where `N` is declared. What only some
    // widths hold is judged when it is built, at the width that `N` has then.
    if (typeof bits !== 'number') return (typeof v === 'bigint' || Number.isInteger(v)) && (name === 'int' || v >= 0);
    // #sec-integer-types: the values are "the integers from -2**(N-1) through
    // 2**(N-1) - 1" and from "0 through 2**N - 1", and both bounds are exact
    // integers. Comparing them as doubles is why a type could not admit its own
    // MAXIMUM: 2**63 - 1 and 2**64 - 1 round up when converted, so the value
    // tested as though it were one past the end.
    if (typeof v === 'bigint') {
      const width = BigInt(bits);
      return name === 'uint'
        ? v >= 0n && v < 2n ** width
        : v >= -(2n ** (width - 1n)) && v < 2n ** (width - 1n);
    }
    if (!Number.isInteger(v)) {
      return false;
    }
    if (bits > 53) {
      // A Number reaching a wide type is exact only to 53 bits, so the bound is
      // compared in the exact integers too rather than at the type's edge.
      const exact = BigInt(v);
      const width = BigInt(bits);
      return name === 'uint'
        ? exact >= 0n && exact < 2n ** width
        : exact >= -(2n ** (width - 1n)) && exact < 2n ** (width - 1n);
    }
    return name === 'uint' ? v >= 0 && v < 2 ** bits : v >= -(2 ** (bits - 1)) && v < 2 ** (bits - 1);
  }
  if (name === 'bigint') {
    // A plain integer literal fits `bigint`, so `let x: bigint = 65` works and
    // the `n` suffix is redundant where a type is written - but only up
    // to 2**53. #sec-literalvalueintype converts from "the mathematical value
    // denoted by the literal", which is EXACT, and this engine cannot honour
    // that: the lexer turns a NumericLiteral into a double at scan time, so by
    // the time a contextual type is known the digits beyond 2**53 are already
    // gone.
    //
    // THE LITERAL PATH NO LONGER REACHES HERE: a numeric literal at a
    // `bigint` contextual position is read from its SOURCE TEXT by the
    // checker, which is where the exact value still exists, so the whole range
    // now works and the suffix is redundant wherever a type is written. What
    // still reaches here is a Number that is NOT a literal - one arriving
    // through `any`, or computed - and for those the bound is not a limitation
    // but the truth: the information is genuinely gone by the time the value
    // exists, so admitting it would report a value the source never wrote.
    return Number.isSafeInteger(v);
  }
  // Every finite Number is a float128 value: the format is strictly wider than
  // binary64 in both significand and exponent, so nothing a double can hold
  // falls outside it.
  // A rational holds any finite Number, so the fit question is representability
  // rather than rounding. The VALUE it ends up with comes from the literal's
  // digits where there are any - see `rationalLiterals` in check.mts.
  if (name === 'rational') {
    return Number.isFinite(v as number);
  }
  // A float holds the value where ROUNDING TO THE WIDTH keeps it - which every
  // finite Number satisfies at `float128`, the format being strictly wider than
  // binary64 in both significand and exponent, and which a narrow width does
  // not: no `float16` holds 1e300, the rounding overflowing to an infinity.
  //
  // This answered *true* for every float name, so the predicate was a no-op on
  // the family and its callers each had to catch the overflow themselves or
  // silently not: `float16.parse('1e300')` returned a value tagged `float16`
  // that no `float16` holds, and `JSON.parse.<float16>('1e300')` the same.
  // Those two now round before tagging, and the boundary has always had its own
  // check, so this brings the predicate into line with what its callers mean by
  // "fits" rather than changing any of their verdicts.
  //
  // An infinity and a NaN ARE values of every float width, so they fit: the
  // question is only whether a FINITE value survives the rounding.
  if (isFloatTypeName(name)) {
    if (typeof v !== 'number') {
      return fitsNumericType(Number(v), name, args);
    }
    if (!Number.isFinite(v)) {
      return true;
    }
    const rounded = wrapToType(v, { Kind: 'primitive', Name: name, Arguments: args } as TypeRecord);
    return typeof rounded === 'number' && Number.isFinite(rounded);
  }
  return false;
}

const constructContracts = new WeakMap<EnvironmentRecord, WeakMap<ParseNode.MethodSignature, ConstructContract[]>>();
const staticConstructContracts = new WeakMap<ParseNode.MethodSignature, ConstructContract>();

/** Resolve a symbolic checking record through the actual alias/interface
 * binding. A different activation of the same syntax cannot supply its scope. */
export function PublishedConstructContract(contract: ConstructContract, environment: EnvironmentRecord): ConstructContract | undefined {
  if (contract.Context) return contract;
  let owner: ParseNode | undefined = contract.Declaration.parent;
  while (owner && owner.type !== 'TypeAliasDeclaration' && owner.type !== 'InterfaceDeclaration') owner = owner.parent;
  if (!owner) return undefined;
  let record = resolvedDeclaration(environment, owner);
  if (!record) {
    const source = declarationModuleEnvironment(environment, owner);
    if (source) record = resolvedDeclaration(source, owner);
  }
  return constructAlternatives(record)?.flat(2).flatMap((family) => family.Signatures)
    .find((signature) => signature.ConstructContract?.Declaration === contract.Declaration)?.ConstructContract;
}

export function ConstructContractOf(declaration: ParseNode.MethodSignature, context?: CapturedTypeContext): ConstructContract | undefined {
  if (!declaration.WhereClauses?.length) return undefined;
  if (!context) {
    let contract = staticConstructContracts.get(declaration);
    if (!contract) staticConstructContracts.set(declaration, contract = { Declaration: declaration });
    return contract;
  }
  // Generic application records are fresh on each evaluation. Their outer
  // activation and closed frame identify the contract; retain the actual
  // application environment to evaluate it.
  let activation = context.Environment;
  while (activation instanceof DeclarativeEnvironmentRecord && activation.OuterEnv && !activation.bindings.size
      && Object.getPrototypeOf(activation) === DeclarativeEnvironmentRecord.prototype && environmentTypeParameters.has(activation)) {
    activation = activation.OuterEnv;
  }
  let sites = constructContracts.get(activation);
  if (!sites) constructContracts.set(activation, sites = new WeakMap());
  let applications = sites.get(declaration);
  if (!applications) sites.set(declaration, applications = []);
  const frame = context.TypeParameterFrame;
  const found = applications.find(({ Context }) => Context!.PrivateEnvironment === context.PrivateEnvironment
    && (Context!.TypeParameterFrame?.size ?? 0) === (frame?.size ?? 0)
    && [...frame ?? []].every(([name, arg]) => {
      const previous = Context!.TypeParameterFrame?.get(name);
      return previous !== undefined && SameTypeStructural(previous, arg);
    }));
  if (found) return found;
  const contract = { Declaration: declaration, Context: context };
  applications.push(contract);
  return contract;
}

/** Operation members have no property key. Ordinary methods retain their receiver. */
export function* operationSlotsFromMembers(members: readonly ParseNode[]): PlainEvaluator<OperationSlots> {
  const slots: OperationSlots = {};
  for (const member of members) {
    if (member.type !== 'TypeMember' || member.PropertyName || !member.MethodSignature) continue;
    const sig = member.MethodSignature;
    const fn = Q(yield* functionRecordFromSignature(sig.FunctionTypeParameterList, sig.TypeAnnotation, sig.TypeParameters?.TypeParameterList)) as FunctionRecord;
    if (!member.Construct) {
      appendOperations(slots, fn);
      continue;
    }
    const signature = fn.Signatures[0];
    const result = sig.TypeAnnotation ? constructResult(signature.Return!) : makePrimitive('object');
    if (!result) return Throw.TypeError('$1', Value('a construct signature requires an object result'));
    const context = surroundingAgent.runningExecutionContext;
    const contract = sig.WhereClauses?.length && ConstructContractOf(sig, {
      Environment: context.LexicalEnvironment, PrivateEnvironment: context.PrivateEnvironment,
      Realm: context.Realm, ScriptOrModule: context.ScriptOrModule, TypeParameterFrame: currentTypeParameterFrame(),
    });
    appendOperations(slots, { Kind: 'object', Properties: [], IndexSignatures: [],
      Construct: { Kind: 'function', Signatures: [{ ...signature, Return: result, [MethodContractDeclaration]: sig,
        ...(contract && { ConstructContract: contract }) }] } });
  }
  return slots;
}

export function* functionRecordFromSignature(params: readonly ParseNode.FunctionTypeParameter[], returnAnnotation: ParseNode.TypeAnnotation | null, typeParameters?: readonly ParseNode.TypeParameter[] | null): PlainEvaluator<TypeRecord> {
  // A GENERIC
  // signature's own parameters are in scope for its parameter and return
  // types, each resolving to a ~parameter~ record, and the signature record
  // carries their Type Parameter Records - the interface-member site passed
  // neither, so a generic method signature dropped its parameters on the
  // floor and `T` in `on<T>(h: (e: T) => void)` had nothing to resolve to.
  const capturedFrame = currentTypeParameterFrame();
  const context = surroundingAgent.runningExecutionContext;
  const sourceFrame = capturedFrame && copyTypeParameterFrame(capturedFrame, typeParameters ?? []);
  for (const parameter of typeParameters ?? []) sourceFrame?.delete(parameter.BindingIdentifier.name);
  const SourceContext: CapturedTypeContext = {
    Environment: context.LexicalEnvironment, PrivateEnvironment: context.PrivateEnvironment,
    Realm: context.Realm, ScriptOrModule: context.ScriptOrModule, TypeParameterFrame: sourceFrame,
  };
  let pushedTypeParameterFrame = false;
  let tpFrame: Map<string, TypeRecord> | null = null;
  if (typeParameters && typeParameters.length > 0) {
    tpFrame = new Map<string, TypeRecord>();
    for (const tp of typeParameters) {
      const tpName = tp.BindingIdentifier?.name;
      if (tpName) {
        tpFrame.set(tpName, { Kind: 'parameter', Name: tpName } as TypeRecord);
      }
    }
    pushTypeParameterFrame(tpFrame);
    pushedTypeParameterFrame = true;
  }
  try {
  if (tpFrame && typeParameters) {
    Q(yield* FillGenericConstraintFrame(typeParameters, tpFrame));
  }
  const Parameters: ParameterRecord[] = [];
  let ThisType: TypeRecord | null = null;
  for (const p of params) {
    const annotation = (p as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation;
    // A parameter in a function type is a type, optionally introduced by a name
    // and a colon: `(uint8) => uint8` stores the bare type in [[Type]], while
    // `(x: uint8) => uint8` stores it in a [[TypeAnnotation]] behind the name.
    // Read whichever the parser produced; a leading `this` parameter is handled
    // just below and is not an ordinary parameter.
    const bareType = (p as { Type?: ParseNode.Type | null }).Type;
    const t = annotation ?? (bareType ? ({ Type: bareType } as ParseNode.TypeAnnotation) : null);
    // A leading `this` parameter supplies the signature's this type and is not an
    // ordinary parameter.
    if ((p as { IsThis?: boolean }).IsThis) {
      if (t) {
        ThisType = Q(yield* TypeNodeToTypeRecord(t.Type));
      } else {
        ThisType = anyType;
      }
      continue;
    }
    let paramType: TypeRecord = anyType;
    if (t) {
      paramType = Q(yield* TypeNodeToTypeRecord(t.Type));
    }
    // A parameter DEFAULT in the type - `(string = '5', named: uint32)` - is
    // evaluated once for the type, as a tuple element's is (`[uint8, uint32 =
    // 10]`), and converted at the parameter's type so the value a call receives
    // for a skipped position is of that type. It is what a named-argument call
    // through a value of this type fills the skipped position with
    // (#sec-named-arguments, reading the signature in view). A parameter
    // with a default may be omitted.
    let Initial: Value | undefined;
    const initializer = (p as { Initializer?: ParseNode.Expression | null }).Initializer;
    if (initializer) Initial = Q(yield* evaluateTypeInitializer(initializer, paramType, 'a parameter default'));
    // A signature's parameters are records.
    Parameters.push(parameter(paramType, {
      Name: (p as { BindingIdentifier?: { name?: string } }).BindingIdentifier?.name ?? '',
      // A FunctionTypeParameter carries its own `Rest` flag (TypeParser sets it
      // from the ELLIPSIS); a declaration's rest is a BindingRestElement node.
      // Both spellings reach here, so both are read.
      Rest: (p as { Rest?: boolean }).Rest === true || (p as { type?: string }).type === 'BindingRestElement',
      Ref: (p as { Ref?: boolean }).Ref === true,
      Optional: (p as { Optional?: boolean }).Optional === true || Initial !== undefined,
      ...(Initial !== undefined ? { Initial } : {}),
    }));
  }
  let Return: TypeRecord | null = null;
  if (returnAnnotation) {
    Return = Q(yield* TypeNodeToTypeRecord(returnAnnotation.Type));
  }
  return {
    Kind: 'function',
    Signatures: [
      typeParameters && typeParameters.length > 0
        ? { Parameters, Return, ThisType, TypeParameters: typeParameterRecordsOf(typeParameters).map((r) => ({ ...r, SourceContext,
          Constraint: (tpFrame!.get(r.Name) as { Constraint?: TypeRecord })?.Constraint ?? r.Constraint,
          Captures: r.Captures?.map((capture) => ({ ...capture,
            Type: instantiateGenericCapture(capture, capturedFrame) })),
          Parameter: tpFrame!.get(r.Name) })) }
        : { Parameters, Return, ThisType },
    ],
  };
  } finally {
    if (pushedTypeParameterFrame) {
      popTypeParameterFrame();
    }
  }
}

export function* evaluateTypeInitializer(node: ParseNode, type: TypeRecord, subject: string): PlainEvaluator<Value> {
  BeginFragmentEvaluation();
  try {
    return Q(yield* EvaluateWithTypeBudget(subject, (function* (): PlainEvaluator<Value> {
      const value = Q(yield* GetValue(Q(yield* Evaluate(DefaultInitializerFor(node, type)))));
      if (mentionsTypeParameter(type)) return value;
      const exact = EvaluatedDefaultValue(node, type);
      if (exact === null) return Throw.TypeError('a default is not convertible to $1', Value(displayType(type)));
      return Q(yield* CheckedConvertValue(exact ?? value, type));
    })()));
  } finally {
    EndFragmentEvaluation();
  }
}

function* evaluateComputedType(node: ParseNode.ComputedType, argumentResult = false): PlainEvaluator<Value> {
  BeginFragmentEvaluation();
  try {
    return yield* EvaluateWithTypeBudget(node.sourceText || 'a computed type', evaluateComputedTypeBody(node, argumentResult));
  } finally {
    EndFragmentEvaluation();
  }
}

function* evaluateComputedTypeBody(node: ParseNode.ComputedType, argumentResult: boolean): PlainEvaluator<Value> {
  let callee: Value;
  let receiver: Value | undefined;
  if (node.Callee.type === 'ComputedType') {
    callee = Q(yield* evaluateComputedType(node.Callee, true));
  } else {
    const ref = Q(yield* ResolveTypeName(Value(node.Callee.TypeName.IdentifierReference.name)));
    let v = Q(yield* GetValue(ref));
    for (const part of node.Callee.TypeName.MemberNames) {
      receiver = v;
      v = Q(yield* Get(v as ObjectValue, Value(part.name)));
    }
    callee = v;
  }
  const typeArgs = node.Callee.type === 'TypeReference' && node.Callee.TypeArguments;
  const violation = BuilderEvaluabilityViolation(node, callee);
  if (violation !== undefined) return Throw.TypeError('a builder is not compile-time evaluable: $1', Value(violation));
  if (!typeArgs) {
    const args = Q(yield* evaluateBuilderArguments(node));
    return yield* callBuilder(callee, args, receiver, argumentResult);
  }
  const name = node.Callee.type === 'TypeReference' ? node.Callee.TypeName.sourceText : 'the builder';
  const choice = Q(yield* PrepareExplicitCall(callee, typeArgs.TypeArgumentList, name, () => classFrameOfObject(receiver),
    function* readArguments(): PlainEvaluator<{ value: Value }[]> {
      const values = Q(yield* evaluateBuilderArguments(node));
      return values.map((value) => ({ value }));
    }));
  if (!choice.frame) return Throw.TypeError('$1 does not accept explicit type arguments', Value(name));
  if (choice.fn !== callee) {
    const selectedViolation = BuilderEvaluabilityViolation(node, choice.fn);
    if (selectedViolation !== undefined) return Throw.TypeError('a builder is not compile-time evaluable: $1', Value(selectedViolation));
  }
  const args = choice.arguments ?? Q(yield* evaluateBuilderArguments(node));
  pushTypeParameterFrame(choice.frame);
  try {
    const invoke = () => callBuilder(choice.fn, args, receiver, argumentResult, choice.invoke);
    return yield* (choice.selected ? WithSelectedInvocation(choice.fn, invoke) : invoke());
  } finally {
    popTypeParameterFrame();
  }
}

function* evaluateBuilderArguments(node: ParseNode.ComputedType): PlainEvaluator<Value[]> {
  const args: Value[] = [];
  for (const a of node.Arguments) {
    if (a.type === 'AssignmentRestElement') {
      return Throw.TypeError('$1 is not supported yet', Value('a spread builder argument'));
    }
    if (a.type === 'NamedArgument') {
      return Throw.TypeError('$1 is not supported yet', Value('a named builder argument'));
    }
    // Builder arguments are expressions. Ordinary lexical resolution preserves
    // value-parameter views, type-parameter Type Objects, and local shadows.
    const ref = Q(yield* Evaluate(a));
    args.push(Q(yield* GetValue(ref)));
  }
  return args;
}

function* callBuilder(callee: Value, args: readonly Value[], receiver: Value | undefined, argumentResult: boolean, invoke = Call): ValueEvaluator {
  // Keep the declaration's original lexical and module context. Reparsing
  // source text here loses captured bindings and can reject a local homonym.
  const declaration = (callee as { ECMAScriptCode?: { parent?: ParseNode } }).ECMAScriptCode?.parent;
  const violation = declaration && FirstEvaluabilityViolation(declaration);
  if (violation) {
    return Throw.TypeError('a builder is not compile-time evaluable: it names $1 ($2)', Value(violation.name), Value(violation.why));
  }
  return yield* WithBuilderCalls(callee, argumentResult, invoke(callee as never, receiver ?? Value.undefined, args));
}

// CANONICALIZED, not merely substituted. A value argument arrives as the
// argument's ~literal~ record and [[Extent]] is canonically a number; the layout
// walk reads a number, so an uncanonicalized substitution produces a field with
// no layout and therefore a class with none.
setLayoutSubstituter((structure, declaration, args) => CanonicalizeType(SubstituteTypeArguments(structure, declaration, args)));

type InterfaceApplication = Extract<TypeRecord, { Kind: 'nominal' }>;

/** Preserve declaration-owned defaults and captures in either reading
 * of an interface, as an ordinary view or as the argument of Composite. */
export function AppliedInterfaceStructure(t: InterfaceApplication): TypeRecord | undefined {
  let form = t.Structure;
  if (!form) return undefined;
  if (t.CapturedBindings?.length) {
    const captures = t.CapturedBindings;
    form = substituteFreeTypeParameters(form,
      new Map(captures.map((c) => [c.Declaration.BindingIdentifier.name, c.Type])),
      captures.map((c) => c.Declaration),
      new Map(captures.map((c) => [c.Declaration, c.Type])))!;
  }
  return SubstituteTypeArguments(form, t.Declaration, t.Arguments);
}

// A recursive Composite.<Node.<T>> refers to the same frozen shape. A
// declaration's unfinished, empty structure is never a completed shape.
// The stack belongs to this synchronous projection only.
const projecting: { application: InterfaceApplication, shape: TypeRecord }[] = [];
setCompositeInterfaceForm((t) => {
  if (!t.Structure || IsPendingInterfaceShape(t.Structure)) return undefined;
  const siblings = projecting.filter(({ application }) => application.Declaration === t.Declaration);
  const active = siblings.find(({ application }) => SameTypeStructural(application, t));
  if (active) return active.shape;
  if (siblings.length >= GROWING_APPLICATION_LIMIT) {
    const weight = ArgumentWeight(t.Arguments);
    if (siblings.filter(({ application }) => ArgumentWeight(application.Arguments) <= weight).length >= GROWING_APPLICATION_LIMIT) return undefined;
  }
  const shape: TypeRecord = { Kind: 'object', Properties: [], IndexSignatures: [] };
  projecting.push({ application: t, shape });
  try {
    const form = AppliedInterfaceStructure(t);
    if (form?.Kind !== 'object') return undefined;
    tieAliasKnot(shape, compositeTreeShape(form));
    return shape;
  } finally {
    projecting.pop();
  }
});

// The evaluator for a deferred type operator whose operands have all closed -
// `keyof T` and `T[K]` once a call has bound what they mention. Registered here
// because `records.mts`, where the substitution lives and every type-system
// file reaches, cannot import this file back; see `setDeferredOperatorImpl`.
setDeferredOperatorImpl((operator, operands) => (operator === 'keyof'
  ? KeyTypesOf(operands[0]!)
  : IndexedAccessTypeRecord(operands[0]!, operands[1]!)));

/** Whether _expression_ names a type parameter bound, where it is evaluated, to an OPEN parameter. */
function ExtentNamesOpenParameter(expression: unknown): boolean {
  let open = false;
  const seen = new Set<unknown>();
  const visit = (v: unknown): void => {
    if (open || !v || typeof v !== 'object' || seen.has(v)) return;
    // Walk the SYNTAX TREE only - arrays, and parse nodes, which carry a
    // `location` - never a cached non-AST property (a node's ContextualType,
    // a type record, a value), which reaches much of the engine.
    if (!Array.isArray(v) && !('location' in (v as object))) return;
    seen.add(v);
    if (Array.isArray(v)) {
      v.forEach(visit);
      return;
    }
    const n = v as { type?: string, name?: string };
    if (n.type === 'IdentifierReference' && n.name) {
      const bound = lookupTypeParameter(n.name, v as ParseNode);
      if (bound !== null && bound.Kind === 'parameter') {
        open = true;
        return;
      }
    }
    for (const [k, c] of Object.entries(v)) {
      if (k !== 'parent' && k !== 'location') visit(c);
    }
  };
  visit(expression);
  return open;
}

const pendingClassInterfaceChecks: { candidate: TypeRecord, checks: TypeRecord[] }[] = [];

/** Complete the class's actual interface graph before judging a self bound. */
export function* WithClassInterfaceChecks(candidate: TypeRecord,
  action: () => PlainEvaluator<readonly TypeRecord[]>): PlainEvaluator<readonly TypeRecord[]> {
  const formation = { candidate, checks: [] as TypeRecord[] };
  pendingClassInterfaceChecks.push(formation);
  let result: readonly TypeRecord[];
  try {
    result = Q(yield* action());
  } finally {
    pendingClassInterfaceChecks.pop();
  }
  for (const constraint of formation.checks) {
    if (!Q(yield* ConstraintAdmits(candidate, constraint))) {
      return Throw.TypeError('$1 is not assignable to $2', Value(displayType(candidate)), Value(displayType(constraint)));
    }
  }
  return result;
}

/** Evaluate a default in the binder, never in a pure subtype/inclusion query. */
export function* ConstraintAdmits(candidate: TypeRecord, constraint: TypeRecord | null): PlainEvaluator<boolean> {
  if (!constraint) return true;
  if (constraint.Kind === 'nominal' && constraint.Declaration.type === 'InterfaceDeclaration') {
    const formation = pendingClassInterfaceChecks.findLast((entry) => SameType(entry.candidate, candidate));
    if (formation) {
      formation.checks.push(constraint);
      return true;
    }
  }
  if (constraint.Kind !== 'family-pattern') return IsAssignable(candidate, constraint);
  let failure: ThrowCompletion | undefined;
  const admitted = matchesFamilyPattern(candidate, constraint, SameTypeStructural, (record) => {
    if (failure) return undefined;
    const frame = new Map((record.OperandNames ?? []).map((name, i) => [name, record.Operands[i] as TypeRecord]));
    pushTypeParameterFrame(frame);
    BeginTypeEvaluation();
    // The evaluator's step meter is shared with pure metadata hooks.
    EnterTypeComputation('a family declaration default');
    const context = surroundingAgent.runningExecutionContext;
    const savedEnvironment = context.LexicalEnvironment;
    if (record.DefaultEnvironment) {
      let declaration: ParseNode | undefined = record.DefaultNode;
      while (declaration && declaration.type !== 'TypeParameter') declaration = declaration.parent;
      const parameters = declaration?.parent?.type === 'TypeParameters' ? declaration.parent.TypeParameterList : undefined;
      // Computed defaults evaluate ordinary expressions as well as type names.
      // The candidate's completed operands must therefore inhabit the lexical
      // parameter environment, not only the type-record substitution frame.
      const environment = record.DefaultEnvironment as typeof savedEnvironment;
      context.LexicalEnvironment = parameters ? NewTypeParameterEnvironment(environment, parameters, frame) : environment;
    }
    try {
      const result = EnsureCompletion(skipDebugger(ResolveTypeParameterSource(record.DefaultNode!)));
      if (result.Type !== 'normal') {
        failure = result as ThrowCompletion;
        return undefined;
      }
      if (IsBudgetExhausted()) {
        failure = Throw.TypeError('$1', Value('the type evaluation budget was exhausted in a family default'));
        return undefined;
      }
      return result.Value as TypeRecord;
    } finally {
      context.LexicalEnvironment = savedEnvironment;
      ExitTypeComputation();
      EndTypeEvaluation();
      popTypeParameterFrame();
    }
  });
  if (failure) {
    familyConstraintEvaluationFailures.add(failure.Value);
    return failure;
  }
  return admitted;
}

const familyConstraintEvaluationFailures = new WeakSet<object>();
export function IsFamilyConstraintEvaluationFailure(value: object): boolean {
  return familyConstraintEvaluationFailures.has(value);
}

export function* FillGenericConstraintFrame(params: readonly ParseNode.TypeParameter[], frame: Map<string, TypeRecord>, records?: readonly TypeParameterRecord[]): PlainEvaluator<void> {
  for (const parameter of params) {
    const node = parameter.TypeParameterConstraint;
    if (node && !containsComputedType(node)) {
      const Constraint = Q(yield* TypeParameterSourceRecord(parameter, node, frame, records));
      const Name = parameter.BindingIdentifier.name;
      // Runtime instantiation must not replace the declaration's symbolic
      // description with the concrete bound of one activation.
      frame.set(Name, { Kind: 'parameter', Name, Constraint });
    }
  }
}

/** Scope lookup precedes an intrinsic application, including ordinary value bindings. */
function* UsesIntrinsicDeclaration(node: ParseNode, name: string): PlainEvaluator<boolean> {
  if (declarationNamed(node, name)) return false;
  const reference = Q(yield* ResolveTypeName(Value(name)));
  if (reference.Base === 'unresolvable' || reference.Base === TypeNameEnvironmentFor(surroundingAgent.currentRealmRecord)) return true;
  const intrinsic = (surroundingAgent.currentRealmRecord.Intrinsics as unknown as Record<string, Value>)[`%${name}%`];
  if (intrinsic !== undefined) {
    const value = Q(yield* GetValue(reference));
    if (value === intrinsic) return true;
  }
  if (name !== 'Range') return false;
  const value = Q(yield* GetValue(reference));
  return isIntrinsicNamespace(surroundingAgent.currentRealmRecord, name, value);
}

export type { TupleStorageShape } from './tuple-storage.mts';

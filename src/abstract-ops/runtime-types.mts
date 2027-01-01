import { storageChanged } from '../reactivity/collector.mts';
import { AcquireIndexDomains } from '../type-system/indexed-storage.mts';
import { keyAdmittedBy, propertyContract } from '../type-system/literal-fit.mts';
import { BindingInitialization } from '../runtime-semantics/BindingInitialization.mts';
import { BoundNames } from '../static-semantics/BoundNames.mts';
import { DeclaringPatternsOf, type DeclaringPattern, ContractSubjectsOf, ContractPatternLayout, CorrespondingContractName, PotentialContractSubjects, ObservedContractElements, type ContractPatternSubject } from '../type-system/contract-patterns.mts';
import { BuilderOperand, DeferBuilderContract } from '../type-system/recursive-builders.mts';
import { FixedResultPositions } from '../type-system/named-arguments.mts';
import { classResultPrefix, resultParameterSubtype } from '../type-system/inherited-method-contracts.mts';
import { ContractPartsOf, ContractTypeParameters } from '../type-system/predicate-implication.mts';
import { ResultPredicateBindings, SameResultPredicate } from '../type-system/entry-predicate-contracts.mts';
import { PublishClassMethodFamily } from '../type-system/partial-method-families.mts';
import { SettleTypeObjectSurface } from '../intrinsics/TypePrototype.mts';
import { ContractFormalName, ContractFormals, ContractReadsCall, PredicateNamesReturn } from '../type-system/contract-parameters.mts';
import { ClassFamilyConstructorOf, ClassFamilyIdentityOf, ClassTypeContextOf, InterfaceTypeContextOf, LexicalClassFamily } from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import { IsRepeatedClass, MentionsClassByDeclaration, WithFoundParts } from '../type-system/repeated-classes.mts';
import { GeneratorTypeOfProtocol } from '../type-system/iteration-types.mts';
import { AdmitWherePredicate, EvaluateWherePredicate } from '../type-system/where-predicates.mts';
import { IsWhereMetaType } from '../intrinsics/Where.mts';
import { WithoutFreshAccessors } from '../type-system/inferred-binding.mts';
import { CallableCaseInputs, InCapturedTypeContext, copyTypeParameterFrame, FunctionTypeParameterDeclarations, bindTypeParameter, markValueParameterBinding, implicitFalseDefaultMatches } from '../type-system/runtime.mts';
import { metadataAsObjectRecord } from '../runtime-semantics/ApplyStringOrNumericBinaryOperator.mts';
import { PrimitiveParameterDefault } from '../type-system/specialization-patterns.mts';
import { HasCompletedSequence, CopyArgumentResults, TakeParameterConstruction, ConstructionSelectionsOf, PreferredConstructionAlternative, type ConstructionSelections } from '../type-system/result-dependencies.mts';
import { contextualParameters } from '../type-system/contextual-parameters.mts';
import { TupleStorageShapeOf, TupleSequenceLengthRange, TupleLengthRange, TupleStorageTypeAt, TuplePrefixLength, TuplePrefixElement, TupleFixedPositions, TupleBackingLength, type TupleStorageShape } from '../type-system/tuple-storage.mts';
import { MetadataStorageKey, MetadataKey, MetadataKeys, MetadataEntries } from '../type-system/metadata-keys.mts';
import { isRegExpObject } from '../intrinsics/RegExp.mts';
import type { CapturedTypeContext } from '../type-system/runtime.mts';
import { RawOperatorResultType } from '../type-system/operator-result.mts';
import { ElementSequenceObservation, UnionSequenceObservation, OnStructuralPath, ObserveStructuralValue, AdvanceStructuralValue, type StructuralValueObservations, OrdinaryDataReadSupported, OrdinaryDataObservationValid, type OrdinaryDataObservation, publishedReturnTypeOfFunction, instantiateGenericCapture, SubstituteTypeArguments, MayRequireCallableMaterialization, MayRequireTupleDefaults, ObserveSequenceLength, ObserveSequenceElement, type SequenceObservation, type StructuralStorageAdmission, type TupleDefaultConstruction, type UnionMemberAdmission } from '../type-system/runtime.mts';
import { primitiveMembership } from '../type-system/runtime.mts';
import { currentTypeParameterFrame, NewTypeParameterEnvironment, instantiateTypeInFrame, SpecializedFunctionSignatureOf, retainAdoptedParameterScope, RetainFunctionTypeParameterEnvironment } from '../type-system/runtime.mts';
import { BeginFragmentEvaluation, EndFragmentEvaluation } from '../type-system/fragment-library.mts';
import { GenericWhereVerified, MarkGenericWhereVerified } from '../type-system/generic-where.mts';
import { sourceTextOf } from '../parser/TokensOf.mts';
import { DeclarativeEnvironmentRecord, FunctionEnvironmentRecord, InheritedContractEnvironment, GlobalEnvironmentRecord, CreateRefBinding, RefBindingHolder, type EnvironmentRecord } from '../execution-context/Environment.mts';
import { ResolveBindingDeclaration } from '../type-system/compile-time-evaluability.mts';
import { Q, X, EnsureCompletion, isEvaluator, Await, Completion, NormalCompletion, ReturnCompletion, type PlainCompletion, type ThrowCompletion } from '../completion.mts';
import { SoAStorageOf, RequireSoAReferenceLive } from '../intrinsics/SoA.mts';
import { ConsumeEvaluationSteps, IsBudgetExhausted, EnterTypeComputation, ExitTypeComputation, BeginTypeEvaluation, EndTypeEvaluation } from '../type-system/budget.mts';
import { CanonicalizeType, GetTypeObject, isTypeObject, ConvertToDecimal } from '../type-system/intern.mts';
import { TypedBooleanValue, TypedBoolean, TypedSymbolValue, TypedSymbol, TypedBigIntValue, TypedBigInt, NumberValue, SymbolValue, TypedNumberValue, isTypedNumber, JSStringValue, TypedStringValue, TypedString, Value, ObjectValue, BigIntValue, BooleanValue, UndefinedValue, type NativeSteps, type Arguments, type FunctionCallContext, Descriptor } from '../value.mts';
import { VectorValue } from '../value.mts';
import { ReferenceRunValue, ReferenceValue } from '../value.mts';
import { isBitLaneType, vectorShape } from '../type-system/vector-ops.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import { skipDebugger } from '../evaluator.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { binaryFloatHoldsExactly, IsCheckElided, PublishedReturnTypeOf, PublishedNarrowingOf, DirectWhereDeclarationsOf, InheritedResultDeclarationsOf, InheritedWhereDeclarationOf, InheritedWhereDeclarationsOf, InterfaceOfSignature } from '../type-system/check.mts';
import { indexTypeRecord } from '../type-system/index-type.mts';
import { CanonicalWidthArgument, AbstractMethodDeclaration, generatorDeclaredType, generatorParameters, anyType, displayType, makePrimitive, builtinTypeRecord, UnderlyingOf, type TypeRecord, type TypeParameterRecord, type SignatureRecord, type ParameterRecord, substituteFreeTypeParameters, type MetadataRecord, propertyKeyValue, mentionsTypeParameter, typeParameterRecordsOf } from '../type-system/records.mts';
import { IsAssignable, IsSubtype, SameMetadata, SameType, SameTypeStructural, TuplePositionsAre, COLLECTION_LIBRARY_NAMES, InterfaceApplicationsOf } from '../type-system/relations.mts';
import { IsReferenceClass, IsValueTypeClass, LayoutOf, SubclassAddsStorageOver, IsValueType, ValueFieldsOf } from '../type-system/layout.mts';
import { BinaryFloatWidthOf, wrapToType } from '../type-system/arithmetic.mts';
import { isFloatTypeName, isIntegerTypeName } from '../type-system/numeric-signatures.mts';
import { CreateRationalValue, isRationalObject, ToRational } from '../intrinsics/Rational.mts';
import { fitsNumericType, IsOfType, RuntimeTypeOf, TypeNodeToTypeRecord, TypeNodeToTypeRecordInContext, TypeParameterBindingsFor, InferGenericBindings, pushTypeParameterFrame, popTypeParameterFrame } from '../type-system/runtime.mts';
import { resultInferenceTarget, unifyTypeParameters, mentionsParameterNamed, substituteParametersNamed } from '../type-system/unify.mts';
import { containsComputedType } from '../type-system/runtime.mts';
import { BindCallArgumentItems } from '../runtime-semantics/ArgumentListEvaluation.mts';
import { TakeBodyContext, TakePendingCalleeContext, SetPendingCalleeContext, IsConversionTargetContext } from '../type-system/runtime.mts';
import { ClassFamilyOf, GenericClassDeclarationOf, MaterializeSpecialization } from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import { classConstructorOfNode, ImplementedAbstractSignature } from '../runtime-semantics/ClassDefinitionEvaluation.mts';
import { describeParameters, minimumArity, resolveOverloadChecked, resolveOverloadByTypes, type OverloadResolution, type OverloadParameter, type OverloadSignature, type PlacedOverload, operatorTableKey } from '../type-system/overloads.mts';
import { CreateRangeObject, isRangeObject } from '../intrinsics/Range.mts';
import { isDecimalObject, DoubleFromDecimal, CreateDecimalValue, CreateDecimalSpecial, ParseDecimalDigits, DecimalFromRational, DecimalFromResult } from '../intrinsics/Decimal.mts';
import { CreateComplexValue, isComplexObject } from '../intrinsics/Complex.mts';
import {
  Float128FromNumber, isFloat128Object, Float128ToBinary128, Binary128ToFloat128,
} from '../intrinsics/Float128.mts';
import {
  finite as float128Finite, fromDecimal as float128FromDecimal, fromRational as float128FromRational,
  truncate as float128Truncate, toBinaryFloat as float128ToBinaryFloat,
} from '../intrinsics/Float128Arithmetic.mts';
import { roundRationalToBinaryFloat } from '../intrinsics/BinaryFloatRounding.mts';
import { rationalPartsFitWidth } from '../intrinsics/Rational.mts';
import { FillGenericConstraintFrame, FrameBindsDeclaration, StartTypeFrames, UnbindTypeParameter, UnjudgedFrames } from '../type-system/runtime.mts';
import { IsCheckedCode } from '../type-system/checked-code.mts';
import { DecayReferenceValue } from './reference-operations.mts';
import { ObserveContractIterator, ContractIteratorPlan } from './contract-iterator.mts';
import { isOrdinaryObject } from './objects.mts';
import { FunctionCallSlot, isECMAScriptFunctionObject, type FunctionObject } from './function-operations.mts';
import { Construct, IsCallable, IsConstructor, PrivateFieldAdd, PrivateMethodOrAccessorAdd, RecordClassConstructors, SealTypedInstance, ToLength, SameValue } from './all.mts';
import { CopyValueClassInstance, DeclaredReadonlyFieldsOf, ValueAggregateOf, exactNumericValue, exactNumericEquals } from './testing-comparison.mts';
import { IsSelectedInvocation, DispatchCaseGroup, SelectInheritedCase, MatchInheritedCallableList, OrderedCallableInputs } from './callable-selection.mts';
import { ArraySpanBackingOf, ArrayViewBackingOf, MakeArraySpan, StampTypedArray, ReadonlyElementTargetOf } from './array-view.mts';
import { MaterializeGenericCallable } from './generic-callable-boundary.mts';
import { AbstractMethodCallOf, CheckedNumberViewOf, CasePlacementOf, NamedCallItemsOf, SelectedNamedArguments } from './named-call.mts';
import {
  PlanOrdinaryNominalConversion, OrdinaryRestsOf, ScalarRestsAccept, ScalarRestShape, ScalarRestValues, type ScalarRestStorage, type ScalarRestPattern, type ScalarRestType, ConvertScalarRestItems,
  wellKnownSymbols, InstantiateReturnDependency, RetainCheckedResult, CompleteCheckedType, NormalizeInferredClassArguments,
  SetArrayAdmission, OrdinaryGetOwnProperty, ValidateAndApplyPropertyDescriptor, IsDataDescriptor, Assert, type OrdinaryObject,
  GetIterator, GetIteratorFromMethod, GetMethod, type IteratorRecord,
  Call, R, Throw, WithoutMetadata, ToNumber, ToString, ToBoolean, CreateBuiltinFunction, ExecutionContext, surroundingAgent, Get, HasProperty, Set as SetProperty, IsArray, ArrayCreate, CreateDataPropertyOrThrow, OrdinaryObjectCreate, RegExpCreate, GetValue, Evaluate,
  IsComposite, CompositeFromShape, GetThisEnvironment, GetV, DefinePropertyOrThrow } from '#self';
import { AcquireInheritedStorage, CheckInheritedDefinitions, CheckInheritedArrayAcquisition } from '#self';
import { AcquireNominalPrototype, RefreshNominalRestDependencies } from '#self';

/**
 * proposal-runtime-types: the run-time enforcement operations. RequireType is
 * the check inserted at the ~any~ boundary of the gradual system, and
 * ConvertValue is the conversion rule applied by `:=`.
 */

/**
 * The primitive a parameterization ultimately refines, looking through a literal
 * base and through nested parameterizations.
 *
 * A carrier is chosen by the base's PRIMITIVE, and
 * a parameterization's base need not be one: `true.<{ brand }>` has a ~literal~
 * base, and `U.<{ brand }>` over an already-branded `U` has a ~parameterized~
 * one. Testing `Base.Kind === 'primitive'` directly missed both, so a branded
 * literal carried nothing and a nested brand carried its inner layer's record.
 */
function underlyingPrimitiveName(t: TypeRecord): string | undefined {
  let cur: TypeRecord = t;
  const visited = new Set<TypeRecord>();
  while (!visited.has(cur)) {
    visited.add(cur);
    if (cur.Kind === 'primitive') {
      return cur.Name;
    }
    if (cur.Kind === 'literal' || cur.Kind === 'parameterized') {
      cur = cur.Base;
      continue;
    }
    // An INTERSECTION of parameterizations over one base is itself a
    // refinement of that base, and a value crossing into it needs the base's
    // carrier - without this a layered String brand had nowhere to be recorded
    // and the boundary that declared it refused the value it had just made.
    if (cur.Kind === 'intersection' && cur.Members.length > 0
      && cur.Members.every((m) => m.Kind === 'parameterized')) {
      cur = cur.Members[0]!;
      continue;
    }
    return undefined;
  }
  return undefined;
}

/**
 * proposal-runtime-types (Capability B): when a String value is given a literal
 * (or otherwise refined) string type at a typed boundary, carry that type on the
 * value so RuntimeTypeOf reports it rather than the widened `string`. Returns a
 * TypedStringValue carrying `t` when `t` narrows `string` and `value` is a plain
 * string; otherwise returns `value` unchanged. A value already carrying the same
 * type, or a non-string, is returned as-is.
 */
function carryStringType(value: Value, t: TypeRecord): Value {
  // A BigInt has a carrier too -
  // `TypedBigIntValue`, recognised by `RuntimeTypeOf` already - and the crossing
  // was not using it, so a branded BigInt was a bare BigInt for the same reason
  // a branded String was. The same operation on the same shape of value.
  // And a Boolean. `ToBoolean` normalizes to the singleton, so a carried
  // boolean is truthy where it should be - the failure that ruled this out
  // before was at that funnel rather than here.
  if (value instanceof BooleanValue && !(value instanceof TypedBooleanValue)
    && (t.Kind === 'parameterized' || t.Kind === 'intersection')
    && underlyingPrimitiveName(t) === 'boolean') {
    return TypedBoolean(value.booleanValue(), t);
  }
  // A Symbol carries one too. Unlike a Boolean it has no singleton to fail to
  // be - every `Symbol()` is already a fresh object - so the carrier that broke
  // `boolean` is sound here.
  if (value instanceof SymbolValue && !(value instanceof TypedSymbolValue)
    && (t.Kind === 'parameterized' || t.Kind === 'intersection')
    && underlyingPrimitiveName(t) === 'symbol') {
    return TypedSymbol(value.Description, t);
  }
  if (value instanceof BigIntValue && !(value instanceof TypedBigIntValue)
    && (t.Kind === 'parameterized' || t.Kind === 'intersection')
    && underlyingPrimitiveName(t) === 'bigint') {
    return TypedBigInt(R(value) as bigint, t);
  }
  // A value already carrying a record is RE-STAMPED when the target is a
  // different type: a nested brand crosses a value that already carries its
  // inner layer, and returning it unchanged left it reporting the inner type.
  // Only an identical target is a no-op.
  if (!(value instanceof JSStringValue)) {
    return value;
  }
  if (value instanceof TypedStringValue
    && (value as { TypeRecord?: unknown }).TypeRecord === t) {
    return value;
  }
  // A literal type whose base is `string`, i.e. a specific string value's type.
  if (t.Kind === 'literal' && t.Value instanceof JSStringValue) {
    return TypedString(value.stringValue(), t);
  }
  // A PARAMETERIZATION of `string` is a
  // refinement of it too, and the same carrier serves: a brand on a String had
  // nowhere to be recorded, so a branded string WAS a bare string, `IsOfType`
  // correctly answered false at every boundary that declared the brand, and a
  // value from the brand's own constructor could not be passed anywhere.
  //
  // The carrier already existed and this function already used it - for a
  // literal type only. Carrying a parameterization is the same operation on the
  // same value, and it makes the three non-carrying primitives carry.
  if ((t.Kind === 'parameterized' || t.Kind === 'intersection')
    && underlyingPrimitiveName(t) === 'string') {
    return TypedString(value.stringValue(), t);
  }
  return value;
}

/** Defaults are chosen by the already selected value boundary. Conflicting
 * constructions cannot be resolved by whichever structural path ran last. */
function ValidateTupleDefaultConstruction(parts: readonly TupleDefaultConstruction[]): ThrowCompletion | undefined {
  const plans = parts.flatMap((part) => part.plans);
  const first = plans[0]!;
  const length = first.length;
  for (const plan of plans) {
    if (plan.object !== first.object || plan.values.length !== first.values.length || plan.length !== length) {
      return Throw.TypeError('the retained tuple constructions have incompatible lengths');
    }
    for (let i = plan.values.length; i < length; i += 1) {
      const initial = TuplePrefixElement(plan.type, i)!.Initial;
      const expected = TuplePrefixElement(first.type, i)!.Initial;
      if (initial === 'none' || expected === 'none' || !SameValue(initial, expected)) {
        return Throw.TypeError('the retained tuple constructions have conflicting defaults');
      }
    }
  }
  for (const entry of parts.flatMap((part) => part.storage)) {
    if (entry.object !== first.object) continue;
    if (entry.kind === 'array' && entry.extent !== 'dynamic' && entry.extent !== length) {
      return Throw.TypeError('tuple default construction violates an acquired extent');
    }
    if (entry.kind === 'tuple') {
      const range = TupleLengthRange(entry.shape);
      if (length < range.min || length > range.max) return Throw.TypeError('tuple default construction violates an acquired length domain');
    }
  }
  return undefined;
}

/** Construct from retained observations, then finish this nested boundary
 * before its result can escape through an enclosing ordinary Set. */
function* CompleteTupleDefaultConstruction(parts: readonly TupleDefaultConstruction[], observations?: StructuralValueObservations): ValueEvaluator {
  Q(ValidateTupleDefaultConstruction(parts));
  const plans = parts.flatMap((part) => part.plans);
  const first = plans[0]!;
  const source = first.object;
  const length = first.length;
  const supplied = first.values.length;
  const entries = parts.flatMap((part) => part.storage);
  const values = [...plans[plans.length - 1]!.values];
  for (let i = supplied; i < length; i += 1) values.push(TuplePrefixElement(first.type, i)!.Initial as Value);
  const out = X(ArrayCreate(length));
  for (let i = 0; i < length; i += 1) {
    X(CreateDataPropertyOrThrow(out, Value(String(i)), values[i]!));
  }
  const storage: StructuralStorageAdmission[] = [];
  const omitted = new Set<StructuralStorageAdmission>();
  const replacements = new Map<StructuralStorageAdmission, StructuralStorageAdmission[]>();
  // An additional object contract is checked on the new Array's own/prototype
  // properties, not by reading the source again. Reuse unchanged observations.
  for (const entry of entries) {
    if (entry.object !== source || entry.kind !== 'property') continue;
    const key = propertyKeyValue(entry.key);
    if (Q(yield* HasProperty(out, key)) === Value.false) {
      if (!entry.optional) return Throw.TypeError('tuple construction cannot retain a required property');
      omitted.add(entry);
      for (const child of entry.descendants ?? []) omitted.add(child);
      continue;
    }
    const value = Q(yield* Get(out, key));
    if (SameValue(value, entry.value)) continue;
    for (const child of entry.descendants ?? []) omitted.add(child);
    const children: StructuralStorageAdmission[] = [];
    const selection: UnionMemberAdmission = {};
    if (!Q(yield* IsOfType(value, entry.type, children, selection, undefined, undefined, observations))) {
      return Throw.TypeError('tuple construction does not satisfy a retained property contract');
    }
    replacements.set(entry, [...children, { ...entry, object: out, value,
      admittedType: selection.member ?? entry.type, construction: selection.construction }]);
  }
  for (const entry of entries) {
    if (entry.object !== source || entry.kind !== 'object') continue;
    const contracts: { key: string | SymbolValue, type: TypeRecord, optional: boolean }[] = [];
    for (const property of entry.type.Properties) {
      if (!entries.some((other) => other.object === source && other.kind === 'property'
          && other.key === property.key && other.type === property.type)) {
        if (Q(yield* HasProperty(out, propertyKeyValue(property.key))) === Value.true) {
          contracts.push({ key: property.key, type: property.type, optional: property.optional });
        }
      }
    }
    for (let i = supplied; i < length; i += 1) {
      const key = String(i);
      if (entry.type.Properties.some((property) => property.key === key)) continue;
      for (const index of entry.type.IndexSignatures) {
        if (keyAdmittedBy(key, index.Key)) contracts.push({ key, type: index.Value, optional: true });
      }
    }
    for (const contract of contracts) {
      const value = Q(yield* Get(out, propertyKeyValue(contract.key)));
      const selection: UnionMemberAdmission = {};
      const start = storage.length;
      if (!Q(yield* IsOfType(value, contract.type, storage, selection, undefined, undefined, observations))) {
        return Throw.TypeError('a constructed tuple property does not satisfy its acquired contract');
      }
      storage.push({ kind: 'property', object: out, ...contract, value,
        admittedType: selection.member ?? contract.type, construction: selection.construction, descendants: storage.slice(start) });
    }
  }
  for (const entry of entries) {
    if (omitted.has(entry)) continue;
    const replacement = replacements.get(entry);
    if (replacement) {
      storage.push(...replacement);
      continue;
    }
    if (entry.object !== source) {
      storage.push(entry);
      continue;
    }
    if (entry.kind === 'sequence') continue;
    storage.push({ ...entry, object: out });
  }
  for (let i = supplied; i < length; i += 1) {
    const types: TypeRecord[] = [];
    for (const entry of storage) {
      if (entry.object !== out) continue;
      if (entry.kind === 'array') types.push(entry.element);
      else if (entry.kind === 'tuple') types.push(TupleStorageTypeAt(entry.shape, i, length)!);
    }
    const type = types.length === 1 ? types[0]! : CanonicalizeType({ Kind: 'intersection', Members: types });
    storage.push({ kind: 'element', object: out, key: String(i), type, admittedType: type, value: values[i]!,
      defaultCheck: !plans.every((plan) => SameType(TuplePrefixElement(plan.type, i)!.Type, type)) });
  }
  storage.push({ kind: 'sequence', object: out, length, positions: values.map((value) => ({ own: true, value })) });
  Q(yield* CompleteStructuralAdmission(storage, observations));
  return out;
}

/** Complete retained structural admission without replaying a Get. Existing
 * backing contracts remain authoritative; ordinary Set owns write effects. */
function* CompleteStructuralAdmission(retained: readonly StructuralStorageAdmission[], inputs?: StructuralValueObservations): PlainEvaluator<void> {
  // A construction selected on one path also owns non-copying evidence for
  // the same receiving location and observed value. Otherwise that path would
  // stamp the old source while publishing a replacement that violates it.
  type Entry = Extract<StructuralStorageAdmission, { kind: 'property' | 'element' }>;
  const locations = new Map<ObjectValue, Map<string | SymbolValue, Map<Value, Entry[]>>>();
  for (const entry of retained) {
    if (entry.kind !== 'property' && entry.kind !== 'element') continue;
    let properties = locations.get(entry.object);
    if (!properties) locations.set(entry.object, properties = new Map());
    let observations = properties.get(entry.key);
    if (!observations) properties.set(entry.key, observations = new Map());
    const entries = observations.get(entry.value) ?? [];
    entries.push(entry);
    observations.set(entry.value, entries);
  }
  const captured = new Set<StructuralStorageAdmission>();
  const constructions = new Map<Entry, TupleDefaultConstruction>();
  const merged = new Set<Entry>();
  for (const properties of locations.values()) {
    for (const observations of properties.values()) {
      for (const entries of observations.values()) {
        if (!entries.some((entry) => entry.construction)) continue;
        const parts: TupleDefaultConstruction[] = [];
        for (const entry of entries) {
          if (entry.construction) parts.push(entry.construction);
          else parts.push({ plans: [], storage: entry.descendants ?? [] });
          for (const child of entry.descendants ?? []) captured.add(child);
          merged.add(entry);
        }
        constructions.set(entries[0]!, { plans: parts.flatMap((part) => part.plans), storage: parts.flatMap((part) => part.storage) });
      }
    }
  }
  const storage = retained.filter((entry) => !captured.has(entry)).map((entry) => {
    if (entry.kind !== 'property' && entry.kind !== 'element') return entry;
    return merged.has(entry) ? { ...entry, construction: constructions.get(entry) } : entry;
  });
  // Membership can run a later getter which independently changes an already
  // observed data location. Retained evidence must still describe that place;
  // replaying its Get or overwriting the nested operation's result is not a
  // successful admission. Own materialization writes advance only this ledger.
  const data = new Map<ObjectValue, Map<string | SymbolValue, OrdinaryDataObservation>>();
  const checkData = (key: string | SymbolValue, observation: OrdinaryDataObservation, ownWrite = false): ThrowCompletion | undefined => {
    if (!OrdinaryDataObservationValid(observation, propertyKeyValue(key), ownWrite)) {
      return Throw.TypeError('an observed data property or lookup path changed during structural admission');
    }
    return undefined;
  };
  for (const entry of storage) {
    if ((entry.kind !== 'property' && entry.kind !== 'element') || !entry.data) continue;
    Q(checkData(entry.key, entry.data));
    let properties = data.get(entry.object);
    if (!properties) data.set(entry.object, properties = new Map());
    properties.set(entry.key, { ...entry.data });
  }
  type SequenceStorage = ObjectValue & { TypedElement?: TypeRecord, TypedExtent?: number, TypedTuple?: TupleStorageShape };
  type SequenceGroup = { elements: TypeRecord[], type?: TypeRecord, extent?: number,
    shapes: TupleStorageShape[], shape?: TupleStorageShape, acquire: boolean,
    scalarRests: ScalarRestPattern[],
    observations: Extract<StructuralStorageAdmission, { kind: 'sequence' }>[] };
  type Group = { types: TypeRecord[], targets: TypeRecord[], constructions: Map<Value, TupleDefaultConstruction[]>, property: boolean, copy: boolean, checkDefault: boolean,
    type?: TypeRecord, target?: TypeRecord, previous?: Value };
  const sequences = new Map<ObjectValue, SequenceGroup>();
  const groups = new Map<ObjectValue, Map<string | SymbolValue, Group>>();
  const together = (types: TypeRecord[]): TypeRecord => types.length === 1 ? types[0]!
    : CanonicalizeType({ Kind: 'intersection', Members: types });
  for (const entry of storage) {
    if (entry.kind !== 'array' && entry.kind !== 'tuple' && entry.kind !== 'sequence') continue;
    let sequence = sequences.get(entry.object);
    if (!sequence) {
      const target = entry.object as SequenceStorage;
      sequence = { elements: [], shapes: [], scalarRests: [], observations: [], acquire: Q(IsArray(target)) === Value.true
        && target.TypedElement === undefined && target.TypedTuple === undefined };
      sequences.set(entry.object, sequence);
    }
    if (entry.kind === 'array') {
      sequence.elements.push(entry.element);
      if (entry.extent !== 'dynamic') {
        if (sequence.extent !== undefined && sequence.extent !== entry.extent) {
          return Throw.TypeError('the admitted sequence contracts have incompatible length domains');
        }
        sequence.extent = entry.extent;
      }
    } else if (entry.kind === 'tuple') {
      sequence.shapes.push(entry.shape);
      if (entry.scalarRest) sequence.scalarRests.push(entry.scalarRest);
    } else sequence.observations.push(entry);
  }
  for (const entry of storage) {
    if (entry.kind !== 'property' && entry.kind !== 'element') continue;
    let properties = groups.get(entry.object);
    if (!properties) groups.set(entry.object, properties = new Map());
    let group = properties.get(entry.key);
    if (!group) properties.set(entry.key, group = { types: [], targets: [], constructions: new Map(), property: false, copy: false, checkDefault: false });
    group.types.push(entry.type);
    group.targets.push(entry.admittedType);
    if (entry.construction) {
      const parts = group.constructions.get(entry.value) ?? [];
      parts.push(entry.construction);
      group.constructions.set(entry.value, parts);
    }
    group.property ||= entry.kind === 'property';
    group.checkDefault ||= entry.defaultCheck === true;
    // Acquiring owned element storage is a copy position. Passing already
    // typed sequence storage through another view is not a fresh store of all its values.
    group.copy ||= entry.kind === 'element' && sequences.get(entry.object)?.acquire === true;
  }
  for (const properties of groups.values()) {
    for (const group of properties.values()) {
      group.type = together(group.types);
      group.target = together(group.targets);
      for (const parts of group.constructions.values()) {
        Q(ValidateTupleDefaultConstruction(parts));
      }
    }
  }
  for (const sequence of sequences.values()) {
    if (sequence.elements.length) sequence.type = together(sequence.elements);
    if (!sequence.shapes.length) continue;
    const parts = [...sequence.shapes];
    if (sequence.type) parts.push({ Positions: [], Rest: sequence.type });
    const shape: TupleStorageShape = parts.length === 1 ? parts[0]!
      : { Positions: [], Rest: undefined, Conjuncts: parts };
    const range = TupleLengthRange(shape);
    const fixed = sequence.extent ?? (range.min === range.max ? range.max : undefined);
    if (range.min > range.max || (fixed !== undefined && (fixed < range.min || fixed > range.max))) {
      return Throw.TypeError('the admitted sequence contracts have incompatible length domains');
    }
    // Only an exact length can flatten the domain. A defaulted tuple's finite
    // maximum still admits shorter lengths; suffixes remain end-aligned.
    sequence.shape = fixed === undefined ? shape : {
      Positions: Array.from({ length: fixed }, (_, i) => TupleStorageTypeAt(shape, i, fixed)!), Rest: undefined,
    };
  }
  type Initialization = { length: number, positions: Map<string, { own: boolean, value: Value }> };
  const initialization = new Map<ObjectValue, Initialization>();
  const checkLength = (object: ObjectValue, plan: Initialization): ThrowCompletion | undefined => {
    if (TupleBackingLength(object) !== plan.length) return Throw.TypeError('array length changed during storage admission');
    return undefined;
  };
  for (const [object, sequence] of sequences) {
    if (!sequence.acquire || !sequence.observations.length) continue;
    const plan: Initialization = { length: sequence.observations[0]!.length, positions: new Map() };
    Q(checkLength(object, plan));
    for (const observation of sequence.observations) {
      if (observation.length !== plan.length) return Throw.TypeError('array length changed between admission observations');
      for (let i = 0; i < observation.positions.length; i += 1) {
        const position = observation.positions[i]!;
        const key = String(i);
        if (object.properties.has(Value(key)) !== position.own) {
          return Throw.TypeError('array own presence changed during storage admission');
        }
        if (!position.own && (object as OrdinaryObject).Extensible === Value.false) {
          return Throw.TypeError('a nonextensible array cannot initialize missing own elements');
        }
        // Retained observations can contain a view that became stale before
        // admission. Validate it before a value comparison or copy reads fields.
        Q(RequireSoAReferenceLive(position.value));
        let value = position.value;
        if (!position.own) {
          value = Q(yield* CopyValueClassInstance(value));
        }
        plan.positions.set(key, { own: position.own, value });
      }
    }
    for (const [key, position] of plan.positions) {
      const desc = OrdinaryGetOwnProperty(object as OrdinaryObject, Value(key));
      if (!(desc instanceof UndefinedValue)) {
        if (!IsDataDescriptor(desc)) return Throw.TypeError('owned array admission requires own data elements');
        if (!SameValue(desc.Value!, position.value)) {
          return Throw.TypeError('an independent definition conflicts with element admission');
        }
      }
    }
    initialization.set(object, plan);
  }
  // Preserve observation order; repeated equal observations of a location share
  // its materialization/write even when other locations intervene.
  for (const entry of storage) {
    if (entry.kind !== 'property' && entry.kind !== 'element') continue;
    const { object, key, value } = entry;
    const group = groups.get(object)!.get(key)!;
    const datum = data.get(object)?.get(key);
    if (datum) {
      Q(checkData(key, datum));
    }
    if (group.previous === value) continue;
    group.previous = value;
    const plan = initialization.get(object);
    if (plan) Q(checkLength(object, plan));
    if (group.checkDefault) {
      if (!Q(yield* IsOfType(value, group.type!, undefined, undefined, undefined, undefined, inputs))) {
        return Throw.TypeError('a tuple default does not satisfy all acquired position contracts');
      }
    }
    const constructions = group.constructions.get(value);
    let converted: Value;
    if (constructions) converted = Q(yield* CompleteTupleDefaultConstruction(constructions, inputs));
    else converted = Q(yield* MaterializeGenericCallable(value, group.target!));
    if (group.copy) {
      converted = Q(yield* CopyValueClassInstance(converted));
    }
    if (plan) Q(checkLength(object, plan));
    const position = typeof key === 'string' ? plan?.positions.get(key) : undefined;
    if (position) position.value = converted;
    if (datum) {
      Q(checkData(key, datum));
    }
    if (converted !== value) {
      const property = propertyKeyValue(key);
      const own = object.properties.has(property);
      const before = plan ? OrdinaryGetOwnProperty(object as OrdinaryObject, property) : Value.undefined;
      const check = (): ThrowCompletion | undefined => {
        const conflict = checkLength(object, plan!);
        if (conflict) return conflict;
        if (object.properties.has(property) !== own) return Throw.TypeError('array own presence changed during admission write');
        if (!(before instanceof UndefinedValue) && IsDataDescriptor(before)) {
          const current = OrdinaryGetOwnProperty(object as OrdinaryObject, property);
          if (current instanceof UndefinedValue || !IsDataDescriptor(current) || !SameValue(current.Value!, before.Value!)) {
            return Throw.TypeError('array data changed during admission write');
          }
        }
        return undefined;
      };
      const written = Q(yield* (plan && property instanceof JSStringValue
        ? SetArrayAdmission(object, property, converted, check)
        : SetProperty(object, property, converted, Value.false)));
      if (written === Value.false) {
        return Throw.TypeError('$1 cannot be converted to $2 in place, because it is not writable', property, Value(displayType(group.type!)));
      }
      if (plan) Q(checkLength(object, plan));
      if (datum) {
        // A successful ordinary Set of inherited data creates an own value.
        // It cannot excuse an unrelated change to the old supplying path.
        if (datum.path.length > 1) {
          Q(checkData(key, datum, true));
        }
        const writtenData = { path: [object], value: converted };
        Q(checkData(key, writtenData));
        datum.path = writtenData.path;
        datum.value = converted;
      }
      Q(AdvanceStructuralValue(object, property, converted, inputs));
    }
  }
  // No getter/trap is invoked to validate retained data or its lookup path. Earlier effects,
  // including independently completed admissions, survive a refusal here.
  for (const properties of data.values()) {
    for (const [key, datum] of properties) {
      Q(checkData(key, datum));
    }
  }
  const missing: { object: OrdinaryObject, key: JSStringValue, value: Value }[] = [];
  for (const [object, plan] of initialization) {
    Q(checkLength(object, plan));
    const target = object as SequenceStorage;
    const independentlyEstablished = target.TypedElement !== undefined || target.TypedTuple !== undefined;
    for (const [key, position] of plan.positions) {
      const property = Value(key);
      const desc = OrdinaryGetOwnProperty(object as OrdinaryObject, property);
      if (desc instanceof UndefinedValue) {
        if (position.own || independentlyEstablished) return Throw.TypeError('an admitted own element was removed before publication');
        if ((object as OrdinaryObject).Extensible === Value.false) return Throw.TypeError('a nonextensible array cannot initialize missing own elements');
        missing.push({ object: object as OrdinaryObject, key: property, value: position.value });
      } else if (!IsDataDescriptor(desc) || (!independentlyEstablished && !SameValue(desc.Value!, position.value))) {
        return Throw.TypeError('an independent definition conflicts with element initialization');
      }
    }
  }
  // No user code between revalidation, missing-element initialization, and
  // contract publication. Defaults, getters, and inherited setters are not replayed.
  for (const [object, sequence] of sequences) {
    if (!sequence.scalarRests.length) continue;
    for (const observation of sequence.observations) {
      if (TupleBackingLength(object) !== observation.length) return Throw.TypeError('scalar rest length changed during admission');
      const values = ScalarRestValues(object, observation.length);
      // Fresh sparse admission supplies its retained missing own values below.
      const admitted = initialization.get(object);
      const current = admitted ? Array.from({ length: observation.length }, (_, i) => {
        const position = admitted.positions.get(String(i))!;
        return object.properties.get(Value(String(i)))?.Value ?? position.value;
      }) : values;
      if (!current || observation.positions.some((entry, i) => !SameValue(entry.value, current[i]!))
          || !sequence.scalarRests.every((pattern) => ScalarRestsAccept(pattern, current))) {
        return Throw.TypeError('scalar rest data changed during admission');
      }
    }
  }
  for (const [object, sequence] of sequences) {
    const target = object as SequenceStorage;
    if (sequence.acquire && target.TypedElement === undefined && target.TypedTuple === undefined) {
      Q(CheckInheritedArrayAcquisition(object, sequence.type));
    }
  }
  // The snapshot for an index signature can become incomplete if a later
  // getter adds a key. Validate ordinary own slots without repeating Get,
  // OwnPropertyKeys, or any trap before publishing even the first contract.
  const domains: Extract<StructuralStorageAdmission, { kind: 'object' }>[] = [];
  for (const entry of storage) {
    if (entry.kind === 'property' && entry.indexedAccessor
        && entry.object.properties.get(propertyKeyValue(entry.key)) !== entry.indexedAccessor) {
      return Throw.TypeError('an indexed accessor changed during structural admission');
    }
    if (entry.kind !== 'object' || !entry.type.IndexSignatures.length
        || !isOrdinaryObject(entry.object) || !OrdinaryDataReadSupported(entry.object)) continue;
    domains.push(entry);
    const { object, type } = entry;
    const named = new Set(type.Properties.map((member) => member.key));
    const properties = groups.get(object);
    for (const key of object.properties.keys()) {
      const name = key instanceof JSStringValue ? key.stringValue() : key;
      if (named.has(name) || object.properties.get(key)?.Enumerable !== Value.true) continue;
      for (const ix of type.IndexSignatures) {
        if (keyAdmittedBy(name, ix.Key) && !properties?.get(name)?.types.includes(ix.Value)) {
          return Throw.TypeError('an indexed property was introduced during structural admission');
        }
      }
    }
  }
  const missingDefinitions = new Map<ObjectValue, { key: JSStringValue, desc: Descriptor }[]>();
  for (const { object, key, value } of missing) {
    const entries = missingDefinitions.get(object) ?? [];
    entries.push({ key, desc: Descriptor({ Value: value, Writable: Value.true, Enumerable: Value.true, Configurable: Value.true }) });
    missingDefinitions.set(object, entries);
  }
  for (const [object, entries] of missingDefinitions) {
    Q(CheckInheritedDefinitions(object, entries));
  }
  for (const { object, key, value } of missing) {
    Assert(ValidateAndApplyPropertyDescriptor(object, key, object.Extensible,
      Descriptor({ Value: value, Writable: Value.true, Enumerable: Value.true, Configurable: Value.true }), Value.undefined) === Value.true);
    Q(AdvanceStructuralValue(object, key, value, inputs));
  }
  // A failure publishes none of this admission's new contracts. Earlier
  // ordinary effects and independently completed nested boundaries survive.
  for (const { object, type } of domains) AcquireIndexDomains(object, type);
  for (const [object, properties] of groups) {
    const target = object as ObjectValue & { TypedProperties?: Map<unknown, { TypeRecord: TypeRecord }> };
    for (const [key, group] of properties) {
      if (!group.property) continue;
      const typed = (target.TypedProperties ??= new Map());
      if (!typed.has(key)) typed.set(key, { TypeRecord: group.type! });
      const datum = data.get(object)?.get(key);
      if (datum) AcquireInheritedStorage(object, propertyKeyValue(key), datum.value, datum.path);
    }
  }
  for (const [object, sequence] of sequences) {
    const target = object as SequenceStorage;
    // Publish this admission's combined obligations together. A setter may
    // instead have established independent backing since planning; retain it.
    if (sequence.acquire && target.TypedElement === undefined && target.TypedTuple === undefined) {
      if (sequence.shape) {
        target.TypedTuple = sequence.shape;
        storageChanged(target);
      }
      if (sequence.type) StampTypedArray(target, sequence.type);
      if (sequence.extent !== undefined) target.TypedExtent = sequence.extent;
    }
    if (sequence.scalarRests.length) {
      const guarded = target as ScalarRestStorage;
      const patterns = [...guarded.ScalarRestGuards ?? []];
      for (const pattern of sequence.scalarRests) {
        if (!patterns.some((old) => old.length === pattern.length && old.every((run, i) => run.Min === pattern[i]!.Min && run.Max === pattern[i]!.Max && SameType(run.Type, pattern[i]!.Type)))) patterns.push(pattern);
      }
      if (patterns.length !== guarded.ScalarRestGuards?.length) guarded.ScalarRestGuards = patterns;
      RefreshNominalRestDependencies(target);
    }
  }
}

/** User code intervened between argument preparation and this store. Check
 * membership and acquire any newly reached storage without retrying the
 * original conversion, constructing a second copy or selecting new defaults. */
export function* RecheckPreparedValue(value: Value, type: TypeRecord): PlainEvaluator<void> {
  const storage: StructuralStorageAdmission[] = [];
  const observations: StructuralValueObservations = new Map();
  if (!Q(yield* IsOfType(value, type, storage, undefined, undefined, undefined, observations))) {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(type)));
  }
  Q(yield* CompleteStructuralAdmission(storage, observations));
}

/** Elision can retain its no-evaluation behavior when storage already carries
 * every required contract. This inspects internal descriptors, never getters. */
export function StructuralStorageEstablished(value: Value, type: TypeRecord): boolean {
  if (MayRequireTupleDefaults(type)) return false;
  if (!(value instanceof ObjectValue)) return true;
  if (type.Kind === 'reference' || type.Kind === 'any') return true;
  if (type.Kind === 'shared') return StructuralStorageEstablished(value, type.Target);
  if (type.Kind === 'parameterized' && Object.hasOwn(type.Metadata, 'where')) return StructuralStorageEstablished(value, type.Base);
  if (type.Kind === 'intersection') return type.Members.every((member) => StructuralStorageEstablished(value, member));
  if (type.Kind === 'union') {
    const current = RuntimeTypeOf(value);
    // Compatibility does not prove that the selected generic body was retained.
    // Admission must choose in canonical order, even if another arm could keep
    // the original callable unchanged.
    if (current.Kind === 'function' && current.Signatures.some((signature) => signature.TypeParameters?.length)) return false;
    return type.Members.some((member) => IsSubtype(current, member, []) && StructuralStorageEstablished(value, member));
  }
  if (type.Kind === 'nominal' && type.Structure) {
    return StructuralStorageEstablished(value, SubstituteTypeArguments(type.Structure, type.Declaration, type.Arguments));
  }
  if (type.Kind === 'array' || type.Kind === 'tuple') {
    const storage = value as { TypedElement?: TypeRecord, TypedTuple?: TupleStorageShape };
    if (type.Kind === 'array') return storage.TypedElement !== undefined && IsSubtype(storage.TypedElement, type.Element, [])
      && !MayRequireCallableMaterialization(storage.TypedElement, type.Element);
    const positions = storage.TypedTuple && TupleFixedPositions(storage.TypedTuple);
    return positions !== undefined && type.Elements.every((element, i) => !element.Rest
      && positions[i] !== undefined && IsSubtype(positions[i], element.Type, [])
      && !MayRequireCallableMaterialization(positions[i], element.Type));
  }
  if (type.Kind !== 'object') return true;
  const carried = (value as { RuntimeType?: TypeRecord }).RuntimeType;
  if (type.IndexSignatures.length && isOrdinaryObject(value)) return false;
  if (carried && IsSubtype(carried, type, []) && !MayRequireCallableMaterialization(carried, type)) return true;
  const typed = (value as { TypedProperties?: Map<unknown, { TypeRecord: TypeRecord }> }).TypedProperties;
  for (const property of type.Properties) {
    const own = value.properties.get(propertyKeyValue(property.key));
    const backing = typed?.get(property.key)?.TypeRecord;
    if (!backing) {
      if (property.optional && !own && 'Prototype' in value && value.Prototype === Value.null) continue;
      return false;
    }
    if (!IsSubtype(backing, property.type, []) || MayRequireCallableMaterialization(backing, property.type)) return false;
  }
  // An unrecorded index-domain property needs the ordinary membership walk;
  // no key-domain matcher or property getter runs just to decide elision.
  if (type.IndexSignatures.length > 0) return false;
  return true;
}

/** #sec-requiretype */
/** The specification's last step of #sec-requiretype, and the last step of the
 * checked conversion: a value already of the type passes, anything else is a
 * TypeError. Kept private so that RequireType has exactly one meaning. */
function* requireMembership(value: Value, t: TypeRecord, storage?: StructuralStorageAdmission[], sequence?: SequenceObservation, observations?: StructuralValueObservations, source?: ConversionSource): ValueEvaluator {
  const ok = Q(yield* IsOfType(value, t, storage, undefined, sequence, undefined, observations));
  if (!ok) {
    // proposal-runtime-types #sec-vector-lanes: the broadcast. A value of the
    // lane type is not a MEMBER of the vector type - it converts to one - so
    // this path has to attempt the conversion rather than refuse. Without it
    // the annotation enforcement rejected `let b: float32x4 = s` before
    // CheckedConvertValue was ever reached.
    if (t.Kind === 'primitive' && t.Name === 'vector' && value.type !== 'Vector') {
      return Q(yield* CheckedConvertValue(value, t));
    }
    // proposal-runtime-types #sec-span-coercion, and here for the reason the
    // broadcast above is here: an owned array is not a MEMBER of `Span.<T>`,
    // it COERCES to one, exactly as the literal 5 is assignable to `uint8`
    // while `5 is uint8` is *false*. The coercion MATERIALIZES, so this is
    // where the window is built - membership having just answered no is
    // precisely the condition that means one is needed.
    // #sec-readonly-span-type: every array, tuple and window coerces to a
    // read-only window, a window included - a `Span` lent as read-only, and a
    // read-only window that carries a narrower type than the one asked for.
    const readonlyWindow = t.Kind === 'nominal' && (t as { LibraryName?: string }).LibraryName === 'ReadonlySpan'
      && value instanceof ObjectValue;
    if (readonlyWindow || (t.Kind === 'nominal' && (t as { LibraryName?: string }).LibraryName === 'Span'
        && value instanceof ObjectValue
        && ArraySpanBackingOf(value as unknown as object) === undefined
        && ArrayViewBackingOf(value as unknown as object) === undefined)) {
      // #sec-span-coercion: a window of T is a window over a run OF T, so the
      // elements have to be checked before one is built. A statically typed
      // source is caught by the checker, but anything reaching here as ~any~ -
      // a `Uint8Array`, a plain array, an object with a `length` - is not, and
      // without this every one of them coerced to `Span.<`ANY`>`.
      //
      // That was unsound rather than merely permissive: a `Uint8Array` became a
      // `Span.<uint32>` that answered *true* to `is`, and a store of 300
      // through it landed as 44, the underlying storage having wrapped it. The
      // window would have been promising an element type its storage does not
      // hold.
      // The ELEMENTS are checked, not "is this a dynamic array of T": that
      // question now answers *false* for a fixed array (#sec-array-and-tuple-
      // types), and a fixed array is exactly one of the things that must reach
      // a window. What a window promises is a run of T, and the extent is the
      // part it does not promise.
      const spanElement = (t as { Arguments?: readonly TypeRecord[] }).Arguments?.[0] as TypeRecord | undefined;
      if (spanElement !== undefined && spanElement.Kind !== 'any') {
        const lengthValue = Q(yield* Get(value, Value('length')));
        const count = R(Q(yield* ToLength(lengthValue)));
        for (let i = 0; i < count; i += 1) {
          const element = Q(yield* Get(value, Value(String(i))));
          if (!Q(yield* IsOfType(element, spanElement))) {
            return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
          }
        }
      }
      return Q(yield* ConvertValue(value, t));
    }
    // A value that IS already a window and did not satisfy the membership test
    // is a window of the WRONG element type, and there is no conversion for
    // that: a window does not own its storage, so it cannot restate what that
    // storage holds. It is refused here rather than falling through.
    //
    // Falling through was an infinite loop, not a wrong answer. The declared
    // conversion search re-entered the membership test, which re-entered the
    // search, and the stack overflowed inside the diagnostic being built for
    // the failure - which is why it read as a `displayType` bug.
    if (t.Kind === 'nominal' && (t as { LibraryName?: string }).LibraryName === 'Span'
        && value instanceof ObjectValue) {
      return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
    }
    // Share the ordinary nominal planner with rest boundaries. Applicability
    // is resolved before invoking user code; unknown evidence retains the
    // existing general path rather than being mistaken for inapplicability.
    const planned = Q(yield* PlanOrdinaryNominalConversion(value, t));
    if (planned && 'failure' in planned) return planned.failure;
    if (planned && 'candidate' in planned) {
      if (planned.candidate.error) return planned.candidate.error;
      return Q(yield* planned.candidate.execute!());
    }
    if (planned === undefined) return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
    // sec-user-defined-conversions form 1: "A constructor taking one parameter
    // of type S ... A converting constructor, so `let t: MyType = 1;` is legal
    // when MyType's constructor takes a float32."
    //
    // Beside the broadcast above, and for the same reason it sits here: a value
    // of the source type is not a MEMBER of the target - it CONVERTS to one - so
    // the path that has just failed membership is where the conversion belongs.
    // Reached only after IsOfType fails, which is the clause's ordering and the
    // ranking it needs: a value that already fits never routes through a user
    // conversion, so declaring a constructor changes no program that runs today.
    const constructed = Q(yield* ConstructThroughConvertingConstructor(value, t, source));
    if (constructed !== undefined) {
      return constructed;
    }
    // sec-user-defined-conversions form 2: `operator` T `()` declared on the
    // SOURCE class, converting the receiver. The same fallback position as the
    // converting constructor above and for the same reason - the value is not a
    // MEMBER of the target, it converts to one - so the two forms are two
    // candidate sources at one boundary rather than two boundaries.
    const viaOperator = Q(yield* ConvertThroughDeclaredOperator(value, t));
    if (viaOperator !== undefined) {
      return viaOperator;
    }
    // Form 3, declared on the TARGET and taking the value as a parameter.
    const viaInbound = Q(yield* ConvertThroughInboundOperator(value, t, source));
    if (viaInbound !== undefined) {
      return viaInbound;
    }
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  return value;
}

/**
 * #sec-requiretype: "It enforces the type _t_ on _value_ at a boundary,
 * RETURNING THE VALUE OF THE TYPE _t_ TO BE USED." The specification's steps
 * are: return the value where it is already of the type; convert it where the
 * target is numeric and the value is numeric, throwing a RangeError where that
 * conversion would wrap, truncate, or round to an infinity; convert it where
 * the target is `string` or `boolean`; and otherwise throw a TypeError.
 *
 * That is exactly CheckedConvertValue, which is why this operation delegates
 * rather than reimplementing. It did NOT at first: this function was a bare
 * membership test, so the two sites wired to it - the typed-property store and
 * the typed defineProperty - refused `o.x = 7` for a uint8 property while the
 * binding boundary two lines away converted the same 7, and both sites
 * DISCARDED the return value the operation is defined to produce. One
 * operation at every boundary is the invariant here; the engine had two.
 */
/**
 * Give a collection its type arguments, refusing the entries it already holds
 * that do not fit.
 *
 * WHY VALIDATE RATHER THAN STAMP EARLIER. A collection built with a seed -
 * `new Set.<uint8>(["a"])` - had every seeded entry go unchecked, because the
 * stamp is applied to the RESULT of Construct and the constructor has already
 * consumed the seed by then. The obvious fix is to stamp first, and it is not
 * available: there is no object to stamp until the construction produces one,
 * so the type arguments would have to be threaded INTO construction through a
 * channel that does not exist.
 *
 * Validating on the way in reaches further than that fix would have. It also
 * covers the ANNOTATION path, `let s: Set.<uint8> = new Set(["a"])`, where the
 * construction carries no type arguments at all and there is nothing to thread;
 * and it gives the ADOPTION rule its missing half - a collection adopts
 * a target's arguments only where its contents support the claim, which is what
 * "adopting" ought to have meant.
 *
 * The rule stated once: a collection is of `Map.<K, V>` when every entry it
 * holds is, so acquiring the type is exactly the check that it already was.
 */
export function* StampTypedCollection(value: ObjectValue, args: readonly (TypeRecord | number)[]): PlainEvaluator<void> {
  const slots = value as unknown as Record<string | symbol, unknown>;
  const key = args[0];
  const second = args[1];
  const entries = (slots.MapData ?? slots.WeakMapData) as
    { Key?: Value, Value?: Value }[] | undefined;
  //
  // The CONVERTED value is written back, not merely checked. A boundary
  // converts, so `new Set.<uint8>([1])` must hold a `uint8` and not the Number
  // the literal arrived as - otherwise a seeded element and an added one would
  // differ, and `Reflect.typeOf([...s][0])` would answer `number` for the first
  // and `uint8` for the second. `add` and `set` already carry their values
  // through the conversion; this is the same step for the entries a constructor
  // put in.
  if (entries !== undefined) {
    for (const p of entries) {
      if (p.Key === undefined) {
        continue;
      }
      if (typeof key !== 'number') {
        p.Key = Q(yield* RequireIdentityType(p.Key, key as TypeRecord));
      }
      if (p.Value !== undefined && typeof second !== 'number') {
        p.Value = Q(yield* RequireType(p.Value, second as TypeRecord));
      }
    }
  } else {
    const elements = (slots.SetData ?? slots.WeakSetData) as (Value | undefined)[] | undefined;
    if (elements !== undefined && typeof key !== 'number') {
      for (let i = 0; i < elements.length; i += 1) {
        const e = elements[i];
        if (e !== undefined) {
          elements[i] = Q(yield* RequireIdentityType(e, key as TypeRecord));
        }
      }
    }
  }
  (value as { TypedCollection?: readonly (TypeRecord | number)[] }).TypedCollection = args;
}

/**
 * proposal-runtime-types #sec-collection-key-positions: a KEY or ELEMENT
 * position CHECKS where a value position converts.
 *
 * `table-string-conversion-sources` admits a numeric or Boolean source at a
 * `string` target, converting with ToString, and argues the case: ToString is
 * total and lossless, so nothing is lost - `5` is `'5'` and reads back as `5`.
 * That reasoning is about a STORE, a slot holding one value. A key is a store
 * whose value is also an IDENTITY, and a conversion that loses nothing as a
 * value can still lose an identity by mapping two distinct sources onto one key:
 *
 *     const m = new Map.<string, uint8>();
 *     m.set(numberOne, 1); m.set("1", 2);   // one entry, not two
 *     const u = new Map();
 *     u.set(1, 1); u.set("1", 2);           // two entries
 *
 * So typing a collection MERGED two keys that were distinct - silently, and only
 * when both spellings happened to occur, which is a data-dependent failure that
 * survives every test exercising one of them.
 *
 * THE NUMERIC TARGET ALREADY HAS THIS PROPERTY, which makes this a consistency
 * fix rather than a new rule: RequireType admits an `any` numeric source only
 * where the target represents it exactly and raises a RangeError otherwise, so a
 * `Map.<uint8, V>` could never merge two keys. The `string` target is the one
 * boundary in the language admitting a conversion that does not preserve
 * identity, and it is the outlier.
 *
 * NARROW ON PURPOSE. Only the string conversion is withheld, and only at an
 * identity-bearing position. A value position keeps the conversion rule in full,
 * so `m.set("a", someNumber)` on a `Map.<string, uint8>` converts as it did.
 * Literal propagation is untouched, a literal taking the target's type rather
 * than converting to it.
 *
 * Every identity-bearing position routes through here - the four prototypes'
 * key and element arguments, and the constructor seed by way of
 * StampTypedCollection - because a rule enforced at some of them is a rule a
 * program can walk around. The seed was exactly that hole: `new Map.<string,
 * uint8>([[1, 2]])` bypassed the prototype path entirely.
 */
/**
 * proposal-runtime-types #value-type-class: "Instances of a value type class are
 * values ... and ASSIGNING ONE COPIES IT."
 *
 * WHERE THE COPY HAPPENS is the boundaries of #table-check-sites, which is to
 * say inside RequireType - a binding's initializer or assigned value, an
 * argument, a `return` operand, a store to a field or an array element, and a
 * value crossing in through reflection. That table is not chosen for
 * convenience: it is "where a value acquires a type it did not have", and a
 * value type acquiring its type IS the copy.
 *
 * The table's own note says why a value type class differs from an OBJECT type
 * here, which converts in place rather than copying: "an object may carry
 * properties the type does not declare and keeps them under width subtyping,
 * which a copy assembled from the declared members alone would discard." A value
 * type class has a layout and no undeclared properties, so nothing is discarded
 * and the reasoning that forbids copying there is absent here.
 *
 * WHAT IS NOT COVERED, and is filed rather than guessed: reading an element OUT
 * of an array, `const e = arr[0]`. Rust, C++ and C# all copy there and this does
 * not, because a read is not a boundary in #table-check-sites and copying at
 * every read would allocate on the hot path - `p.x` in a loop. The rule for it
 * has to be written before it can be implemented.
 *
 * NO USER CODE RUNS. #sec-typed-classes has a value type class be "a shape with
 * a zero, not an object with an invariant its constructor establishes", and the
 * threading clause states plainly that "a value type is copied by assignment,
 * and that copy is not atomic" - a description of a memcpy, not of a
 * constructor. The copy is field by field over the layout, which is the same
 * walk `sec-default-values` makes for a derived default.
 *
 * A `ref` does NOT come through here. A reference "reads and writes through to
 * the original rather than to a copy", which is the whole of the references
 * extension, and its parameters and returns take the location rather than the
 * value.
 */
export function* CopyValueTypeInstance(value: ObjectValue, t: TypeRecord, useTargetPrototype = false): PlainEvaluator<ObjectValue> {
  // The fields of the value, by its layout where it has one and as declared where it has none:
  // a class with a `string` field is copied field by field all the same (ValueFieldsOf).
  const fields = ValueFieldsOf(t);
  if (fields === null) {
    return value;
  }
  const layout = { fields };
  // The VALUE's prototype, not the type's constructor's.
  //
  // They differ for a GENERIC class, which is evaluated once per application as
  // well as at its declaration - measured: `class G<N> {} new G.<4>(); new
  // G.<8>();` runs ClassDefinitionEvaluation THREE times where a non-generic
  // class runs it once. Each evaluation mints its own Private Names and its own
  // prototype, so taking the prototype from `t`'s constructor while the private
  // elements come from the value gave a copy whose getter resolved `this.#b` to
  // one name and whose element sat under another: `G.<4>` lost its private field
  // at every class-field boundary, and the non-generic case worked only because
  // there was one evaluation and nothing to disagree with.
  //
  // A copy of a value is the same kind of thing as the value, so its prototype
  // is the value's; the type's constructor remains the fallback for anything not
  // built by one.
  const ctor = (t as { Constructor?: ObjectValue }).Constructor;
  const ownProto = (value as { Prototype?: Value }).Prototype;
  let proto: Value = Value.null;
  // A WIDENING asks for the TARGET's prototype. Everywhere else the value's own
  // is right - a copy of a `C` is a `C` - but `r := P` must produce a genuine
  // `P`. Keeping the source's prototype is what left the conversion's result
  // answering `instanceof R`, dispatching to `R`'s overrides, and being refused
  // by every `P`-typed store: the fields were already the base's, and only the
  // identity was wrong.
  if (useTargetPrototype && ctor) {
    proto = Q(yield* Get(ctor, Value('prototype')));
  } else if (ownProto instanceof ObjectValue) {
    proto = ownProto;
  } else if (ctor) {
    proto = Q(yield* Get(ctor, Value('prototype')));
  }
  const copy = OrdinaryObjectCreate(proto instanceof ObjectValue ? proto : Value.null);
  // [[ConstructedBy]], which CopyValueClassInstance lists first among what a
  // copy must carry and this copy left empty (RecordClassConstructors says
  // what that cost). A copy of a value is built by what built the value. A
  // WIDENING is a genuine instance of the target, so it takes the target's
  // constructors, as it takes the target's prototype; so does a copy of a
  // value that has none of its own, a view onto storage.
  if (!useTargetPrototype && value.ConstructedBy.length > 0) {
    (copy.ConstructedBy as unknown[]).push(...value.ConstructedBy);
  } else {
    RecordClassConstructors(copy, ctor);
  }
  const typed = new Map<unknown, { TypeRecord: TypeRecord }>();
  for (const field of layout.fields) {
    // A PRIVATE field is copied too. Its key is a Private Name rather than a
    // string, and skipping those left the copy without the field at all: a value
    // type class with private state lost it at every typed boundary, so
    // `function f(o: C) { return o.v; }` raised "does not exist" for a getter
    // that reads `this.#v`, while the same class passed to an untyped parameter
    // was fine.
    //
    // The layout already places it - a private typed field is laid out like any
    // other, which is why `hasLayout` is *true* for a class whose only field is
    // private - so the copy was dropping a field the type says it has.
    // A field with a computed symbol key is a property, and is copied here
    // with the string-keyed ones (CopyValueClassInstance does the same).
    const fieldKey = field.key as unknown;
    if (typeof fieldKey !== 'string' && !(fieldKey instanceof SymbolValue)) {
      // Copied from the value's OWN elements, in the loop after this one.
      continue;
    }
    const key = typeof fieldKey === 'string' ? Value(fieldKey) : fieldKey;
    let held = Q(yield* Get(value, key));
    // A nested value type field is itself a value, so it copies too - otherwise
    // the outer copy would share the inner instance and a write through one
    // would be visible through the other, which is the aliasing this exists to
    // prevent one level down.
    if (held instanceof ObjectValue && IsValueTypeClass(field.type)) {
      held = Q(yield* CopyValueTypeInstance(held, field.type));
    } else if (held instanceof ObjectValue) {
      // A fixed array or a tuple laid out inside the instance is part of it.
      held = Q(yield* CopyValueClassInstance(held));
    }
    X(CreateDataPropertyOrThrow(copy, key, held));
    typed.set(fieldKey, { TypeRecord: field.type });
  }
  // PRIVATE fields, taken from the value's own elements rather than looked up by
  // the layout's Private Name - which for a generic class belongs to a different
  // evaluation, as above. Whatever name the instance carries is the name the copy
  // gets. Private methods/accessors also need an entry on each instance even
  // though their function values are shared. Preserve those entries without
  // calling a getter or constructing a new function.
  for (const element of value.PrivateElements) {
    if (element.Kind !== 'field') {
      Q(yield* PrivateMethodOrAccessorAdd(copy, element));
      continue;
    }
    let held = element.Value as Value;
    const declared = layout.fields.find((f) => f.key === element.Key);
    if (held instanceof ObjectValue && declared && IsValueTypeClass(declared.type)) {
      held = Q(yield* CopyValueTypeInstance(held, declared.type));
    } else if (held instanceof ObjectValue) {
      held = Q(yield* CopyValueClassInstance(held));
    }
    Q(yield* PrivateFieldAdd(copy, element.Key, held));
  }
  (copy as { TypedProperties?: Map<unknown, { TypeRecord: TypeRecord }> }).TypedProperties = typed;
  // Typed-boundary copies preserve each retained field's declaring constructor.
  // Widening copies keep only the target layout; discarded derived fields must
  // not leave permission metadata on the base value.
  //
  // The declared fields only, and not a freeze: a copy of a frozen value is
  // another value (DeclaredReadonlyFieldsOf).
  const readonly = DeclaredReadonlyFieldsOf((value as { ReadonlyFields?: Map<unknown, unknown> }).ReadonlyFields);
  if (readonly) {
    const retained = [...readonly].filter(([key]) => typed.has(key) || layout.fields!.some((field) => field.key === key));
    if (retained.length > 0) {
      (copy as { ReadonlyFields?: Map<unknown, unknown> }).ReadonlyFields = new Map(retained);
    }
  }

  // Sealed, as the original is. A value type class has a layout with no room for
  // a property it did not declare, so its instances are not extensible - and a
  // copy that forgot this would be a value of the type that accepts what the
  // type cannot hold. Caught by the zero-filled-defaults test, which asserts
  // `Object.isExtensible(d[0])` is *false* for an element of a `[2].<A>`; the
  // SoA gather already did the same for the same reason. Sealed as
  // `Object.seal` seals, as a constructed instance is.
  if ((copy as { ConstructedBy?: readonly { SealInstances?: boolean }[] }).ConstructedBy?.some((c) => c.SealInstances)) {
    Q(yield* SealTypedInstance(copy));
  } else {
    X(copy.PreventExtensions());
  }
  return copy;
}

export function* RequireIdentityType(value: Value, t: TypeRecord): ValueEvaluator {
  const target = t as { Kind?: string, Name?: string };
  if (target.Kind === 'primitive' && target.Name === 'string' && !(value instanceof JSStringValue)) {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  return Q(yield* RequireType(value, t));
}

/**
 * #sec-conversions: the run time applies the
 * checker's rule to a value's actual type. A TYPED number - a value of a
 * numeric type this proposal adds - never implicitly becomes another numeric
 * type, statically or at run time: the checker refuses even `uint8` to
 * `uint16`, and a boundary checks a value rather than coercing it. So where
 * the target is a scalar numeric primitive (or a union of primitives) and the
 * value's own type is a different scalar numeric primitive, the value is
 * refused and the explicit conversion named. A Number or BigInt carries no
 * numeric type and still converts with a range check, as a literal does. Other
 * targets keep their own rules: a literal type's membership, a class's
 * converting constructor, enumerators, brands, and a vector's broadcast (the
 * README's declared conversion at an annotation). C#'s `dynamic` applies its
 * static rules at run time the same way; Swift, Kotlin, Dart and Rust check a
 * typed value's cast and never convert it.
 */
function TypedNumericMismatch(value: Value, record: TypeRecord): ThrowCompletion | undefined {
  // A Number or BigInt carries no numeric type: it converts, as a literal does.
  // Every other value's own type is its run-time type - a typed integer or
  // float, and equally a rational, decimal or complex value (the numeric types
  // this proposal adds, whatever value class holds them).
  if (value instanceof NumberValue || value instanceof BigIntValue) {
    return undefined;
  }
  // A `ref` names a location, not a value of a numeric type; its referent is
  // checked where it is read or stored, and RuntimeTypeOf does not take it.
  if (value instanceof ReferenceValue) {
    return undefined;
  }
  // Composite has a primitive Type Record but denotes a frozen Object.
  // Its final membership may depend on a canonical scalar in that Object.
  const scalarNumeric = (t: TypeRecord | undefined) => t?.Kind === 'primitive'
    && !['string', 'boolean', 'symbol', 'undefined', 'null', 'void', 'never', 'object', 'vector', 'Composite'].includes(t.Name);
  const target = scalarNumeric(record)
    || (record.Kind === 'union' && (record as { Members: readonly TypeRecord[] }).Members.every((m) => m.Kind === 'primitive' && (m as { Name: string }).Name !== 'vector'));
  const source = value instanceof TypedNumberValue || value instanceof TypedBigIntValue
    ? (value as unknown as { TypeRecord?: TypeRecord }).TypeRecord
    : RuntimeTypeOf(value);
  // An enumerator is a value of its underlying type (#sec-enums), and is refused
  // where that type is: `function f(i) { const n: number = i; } f(E.A)` for an
  // `enum E : uint8` converted the enumerator to a Number, where `const n:
  // number = E.A` is refused before running.
  if (target && source && scalarNumeric(UnderlyingOf(source)) && !IsAssignable(source, record)) {
    return Throw.TypeError('$1 is not assignable to $2: $3', Value(displayType(source)), Value(displayType(record)),
      Value(record.Kind === 'union'
        ? 'convert it explicitly to one of its members'
        : `convert it explicitly, as ${displayType(record)}(v) or v := ${displayType(record)}`)) as ThrowCompletion;
  }
  return undefined;
}

export function* RequireType(value: Value, t: TypeRecord, sequence?: SequenceObservation, choices?: ConstructionSelections, observations?: StructuralValueObservations, source?: ConversionSource): ValueEvaluator {
  // proposal-runtime-types: an UNSUBSTITUTED generic parameter admits any
  // value. At the point a field of type `T` is defined, the application has
  // bound `T` - `new B.<uint8>()` means uint8 - and substituting that binding
  // is the specialization work. Until it exists, checking against the opaque
  // parameter refuses everything, which is stricter than correct rather than
  // looser: it rejects `class B<T> { v: T; }` at `new B.<uint8>()`, a
  // declaration the design's opening example depends on.
  if (t.Kind === 'parameter') {
    return value;
  }
  // The checker's rule, at run time, for a field or property (TypedNumericMismatch).
  const typedMismatch = TypedNumericMismatch(value, t);
  if (typedMismatch) {
    return typedMismatch;
  }
  // A SUBCLASS MAY NOT BE STORED IN A BASE VALUE TYPE CLASS POSITION.
  //
  // The base's storage is `Base.byteLength` wide and a subclass does not fit,
  // so storing one kept `instanceof Sub` while the subclass's own fields read
  // *undefined* - a method declared `(): uint32` returned *undefined*.
  //
  // The rule lives HERE, at the store, and not on the subtype relation.
  // `IsSubtype` answers two questions with one edge: *is a `B` an `A`* - which
  // a bound, `is` and `instanceof` ask and which stays TRUE - and *may a `B` be
  // stored in an `A`-sized slot*, which is this one. Gating the relation broke
  // `g<T extends A>` at `B`, the bounded generic that replaces the base-typed
  // parameter, so the two must stay separate.
  //
  // A REFERENCE TYPE target is unaffected: a class that is not a value class
  // holds a subclass by pointer, which is the documented way to be polymorphic.
  if (t.Kind === 'nominal' && t.EnumMembers === undefined && !IsReferenceClass(t)) {
    const targetDeclaration = (t as { Declaration?: unknown }).Declaration;
    const sourceType = value instanceof ObjectValue ? RuntimeTypeOf(value) : undefined;
    if (targetDeclaration !== undefined && sourceType !== undefined
      && sourceType.Kind === 'nominal'
      && (sourceType as { Declaration?: unknown }).Declaration !== targetDeclaration) {
      // Walk the source's base chain by DECLARATION IDENTITY. `SameTypeRecord`
      // re-enters the subtype walk and recursing from a store check aborts.
      let walked: TypeRecord | undefined = (sourceType as { Base?: TypeRecord }).Base;
      for (let depth = 0; walked !== undefined && depth < 1000; depth += 1) {
        if ((walked as { Declaration?: unknown }).Declaration === targetDeclaration) {
          // ...AND ONLY IF THE SUBCLASS ADDS STORAGE. `class Q extends P {}`
          // has `P`'s layout exactly, so storing a `Q` into a `P` loses
          // nothing and must stay legal; refusing it was a defect of its own.
          //
          // Compared by BYTE LENGTH rather than field count: the question is
          // whether the value fits the target's storage, which is what the
          // widths answer directly. Where either layout is missing there is no
          // fixed storage to overflow, so nothing is lost either.
          const sourceLayout = LayoutOf(sourceType) as { byteLength?: number } | null;
          const targetLayout = LayoutOf(t) as { byteLength?: number } | null;
          const sourceWidth = sourceLayout?.byteLength;
          const targetWidth = targetLayout?.byteLength;
          if (sourceWidth === undefined || targetWidth === undefined) {
            // No layout to measure by. A value type class with a `string` field has none
            // and is copied field by field all the same, so a subclass that declares a
            // field of its own would be cut down to the base's: the question is put of
            // the fields. A target that is not a value type class holds any subclass.
            if (!SubclassAddsStorageOver(sourceType, t)) {
              break;
            }
          } else if (sourceWidth <= targetWidth) {
            break;
          }
          return Throw.TypeError('$1 is not assignable to $2',
            Value(displayType(sourceType)), Value(displayType(t)));
        }
        walked = (walked as { Base?: TypeRecord }).Base;
      }
    }
  }
  return Q(yield* CheckedConvertValue(value, t, sequence, choices, observations, source));
}

/** #sec-the-conversion-rule */
/**
 * proposal-runtime-types #sec-conversions: the numeric conversions are keyed on
 * NUMERIC families, so a numeric target has a conversion available only when the
 * value is itself numeric. Anything else is not a conversion this specification
 * describes, and reading a number out of it is a different operation with a
 * different name (`uint8.parse` for a string).
 */
function isNumericConversionSource(value: Value): boolean {
  return value instanceof NumberValue || value instanceof TypedNumberValue;
}

/**
 * proposal-runtime-types: which values convert to a `string`. The rule splits by
 * SOURCE rather than by primitiveness, because primitiveness is not what makes a
 * conversion safe here.
 *
 * A Number, a BigInt, and a Boolean each have exactly one canonical text, and
 * ToString of them is total and loses nothing: `5` is `'5'` and round-trips. That
 * is worth having implicitly, and it is why this is not simply the mirror of the
 * numeric rule (ToNumber of a string is partial and lossy, so it is refused; a
 * ToString of a number is neither).
 *
 * *undefined*, *null*, an object, and a Symbol are refused. They have no
 * canonical text, only a diagnostic one, and the results are the classic silent
 * failures: `'undefined'` reaching a user interface, `'[object Object]'`, and an
 * array quietly becoming its comma-joined elements. A program that wants those
 * writes `String(v)` and says so.
 */
function isStringConversionSource(value: Value): boolean {
  return value instanceof JSStringValue
    || value instanceof TypedStringValue
    || value instanceof NumberValue
    || value instanceof TypedNumberValue
    || value instanceof BigIntValue
    || value instanceof BooleanValue;
}

/**
 * proposal-runtime-types #table-implicit-conversions, the `any`-in-a-typed-
 * position row: "the value is checked at the boundary and, if it is a NUMERIC
 * VALUE the target represents exactly, converted; a value the target cannot
 * represent raises a *RangeError*, and one of the WRONG TYPE a *TypeError*."
 *
 * The engine called ToNumber unconditionally, so every value of the wrong type
 * reached a `number` position as whatever ToNumber makes of it: `"s"` as NaN,
 * *undefined* as NaN, an object as NaN, *null* as 0, `[]` as 0. Those are the
 * classic silent failures, and they are exactly what the `string` target is
 * gated against by isStringConversionSource - the same reasoning, at the target
 * that had no gate. A program that wants ToNumber's answer writes `Number(v)`
 * and says so.
 *
 * A typed numeric value passes: it IS a numeric value and `number` represents
 * it exactly, which is the clause's own condition. That is a conversion within
 * the numeric types rather than an admission of a foreign one.
 */
function isNumberConversionSource(value: Value): boolean {
  return value instanceof NumberValue || value instanceof TypedNumberValue;
}

/**
 * proposal-runtime-types #sec-primitiveconvert: what a `boolean` BOUNDARY
 * admits, which is a Boolean and nothing else.
 *
 * ToBoolean is total, which is the reason this reads as tempting and the reason
 * it is wrong: #sec-requiretype's own rule for the numeric targets is that
 * coercing first "would make an annotation a coercion rather than a check", and
 * that a conversion which "could not fail at all" lets "a missing field become
 * a NaN that surfaces far from the annotation that admitted it". At a `boolean`
 * target that failure is reachable twice over - a missing field became *false*,
 * and the string `'false'` became *true* - at the very position a program
 * annotated in order to catch it.
 *
 * A boundary is a STORE and not a question. `if (v)` interrogates a value in
 * place; a boundary mints a durable answer that no longer carries what it was
 * made from. A program that means the truthiness writes `Boolean(v)`, and a
 * CAST still converts: `v := boolean` is an explicit instruction, and
 * ConvertValue leaves it alone for the same reason it leaves `v := number`
 * alone.
 */
function isBooleanConversionSource(value: Value): boolean {
  return value instanceof BooleanValue;
}

/** Applicability only: this must not invoke a class conversion while searching. */
export function ScalarRestConversionApplicable(value: Value, t: ScalarRestType, explicit = false): boolean {
  if (t.Kind !== 'primitive') return false;
  if (!explicit && IsCallable(LookupClassOperator(value, `convert ${displayType(t)}`) ?? Value.undefined)) return true;
  if (t.Name === 'boolean') return explicit || isBooleanConversionSource(value);
  if (t.Name === 'string') return isStringConversionSource(value);
  return isBoundaryNumericTarget(t.Name) && isBoundaryNumericSource(value) && !isComplexObject(value);
}

/**
 * proposal-runtime-types #sec-union-boundary-selection: the member of a union a
 * value crosses into.
 *
 * Taking the first member that accepts made the choice depend on where a member
 * was WRITTEN, which a canonical union cannot express: CanonicalizeType orders
 * members and Type Objects are interned on the canonical record, so
 * `uint8 | uint32` and `uint32 | uint8` are the same type, and a boundary may
 * meet that type as a Type Object with no source spelling at all. The
 * observable cost was worse than the inconsistency: at `string | uint32` a
 * Number crossed into `string`, so the boundary silently textified it - the
 * failure the string rule's refuse-list exists to prevent, reachable through
 * nothing but member order.
 *
 * The rungs, in order:
 *   1. A member the value is ALREADY of, which crosses unchanged.
 *   2. A numeric member that represents the value exactly, narrowest first,
 *      with integers before floats for an integer-valued source.
 *   3. Any remaining member, which is where the canonical-text rung of the
 *      string rule and every non-numeric conversion land.
 *
 * _convert_ is the conversion the caller performs, so the checked and unchecked
 * boundaries share one selection rule rather than drifting apart.
 */
/**
 * How a numeric union arm ranks for selection: narrower first, integers before
 * floats. Exported so the CHECKER's member-adaptation path uses this rule rather
 * than a copy of it - the two positions cannot then disagree.
 */
export function NumericArmRank(m: TypeRecord): number | null {
  if (m.Kind !== 'primitive') return null;
  const name = m.Name;
  if (name === 'uint' || name === 'int') {
    const bits = CanonicalWidthArgument(m.Arguments[0]!);
    if (typeof bits !== 'number') return null;
    // An integer member of N bits ranks by width, signed after unsigned of the
    // same width so a non-negative value takes the tighter of the two.
    return bits * 2 + (name === 'int' ? 1 : 0);
  }
  // Every supported integer, through int.<65536>, precedes the floats.
  const afterIntegers = 2 * 65536 + 2;
  if (name === 'float16') {
    return afterIntegers;
  }
  if (name === 'float32') {
    return afterIntegers + 1;
  }
  if (name === 'float64' || name === 'number') {
    return afterIntegers + 2;
  }
  if (name === 'float128') {
    return afterIntegers + 3;
  }
  if (name === 'decimal32') {
    return afterIntegers + 10;
  }
  if (name === 'decimal64') {
    return afterIntegers + 11;
  }
  if (name === 'decimal128') {
    return afterIntegers + 12;
  }
  return null;
}

/** Select an integer arm before any loss of precision in a Number. */
export function ExactIntegerMember(integer: number | bigint, members: readonly TypeRecord[]): TypedNumberValue | undefined {
  let best: TypeRecord | undefined;
  let rank = Infinity;
  for (const m of members) {
    if (m.Kind !== 'primitive' || (m.Name !== 'int' && m.Name !== 'uint')) continue;
    const width = CanonicalWidthArgument(m.Arguments[0]!);
    if (typeof width !== 'number' || !Number.isInteger(width) || width < 1 || width > 65536) continue;
    const order = NumericArmRank(m);
    if (order !== null && order < rank && fitsNumericType(integer, m.Name, m.Arguments)) {
      best = m;
      rank = order;
    }
  }
  if (!best || best.Kind !== 'primitive') return undefined;
  const bits = CanonicalWidthArgument(best.Arguments[0]!);
  Assert(typeof bits === 'number');
  const exact = BigInt(integer);
  return new TypedNumberValue(bits > 53 ? exact : Number(exact), best);
}

/**
 * Do the values of the numeric type _m_ include _v_ EXACTLY?
 *
 * #sec-selectunionmember builds its second rung from "the members ... that are
 * numeric types whose values include the mathematical value of _value_
 * EXACTLY", and its note names the three rungs: "is the value already of a
 * member, does a member REPRESENT IT EXACTLY as a number, and does any member
 * admit it at all".
 *
 * `fitsNumericType` answers a different question - whether the value CONVERTS -
 * and for a float it answers *true* unconditionally, rounding being what a
 * float conversion does. Reading it as the exact test made every float member
 * qualify for the second rung, so the narrowest won by rank and quietly lost
 * precision a wider member would have kept: `let u: float16 | float64 = 0.1`
 * bound a `float16` 0.0999755859375, where `float64` represents that double
 * exactly and the rung exists to choose it.
 *
 * The two questions are named apart rather than merged: the boundary below
 * still wants "does it convert", and this rung wants "is it already this".
 */
export function representsExactly(v: number | bigint, m: TypeRecord & { Kind: 'primitive', Name: string, Arguments: readonly (TypeRecord | number)[] }): boolean {
  if (isFloatTypeName(m.Name) || m.Name === 'number') {
    // Going through Number loses exact binary128 integers and can turn
    // a finite BigInt into Infinity before the membership test.
    if (typeof v === 'bigint') return binaryFloatHoldsExactly(v, 1n, BinaryFloatWidthOf(m)!);
    // NaN and the infinities are values of every float width, and a round trip
    // through `wrapToType` compares unequal for NaN, so they are answered
    // first.
    if (!Number.isFinite(v)) {
      return true;
    }
    const rounded = wrapToType(v, m);
    return typeof rounded === 'number' && rounded === v;
  }
  return fitsNumericType(v, m.Name, m.Arguments);
}

export function* ConvertValueToUnion(value: Value, t: TypeRecord & { Members: readonly TypeRecord[] }, convert: (v: Value, m: TypeRecord, sequence?: SequenceObservation) => ValueEvaluator,
  observations?: StructuralValueObservations, sequence?: SequenceObservation): ValueEvaluator {
  const members = t.Members;
  for (const m of members) {
    const selection: UnionMemberAdmission = {};
    const storage: StructuralStorageAdmission[] = [];
    if (Q(yield* IsOfType(value, m, storage, selection, UnionSequenceObservation(sequence, m), undefined, observations))) {
      // Selection is complete. A declaration-check failure propagates rather
      // than selecting another body from a later member.
      let converted: Value;
      if (selection.construction) converted = Q(yield* CompleteTupleDefaultConstruction([selection.construction], observations));
      else converted = Q(yield* MaterializeGenericCallable(value, selection.member ?? m));
      Q(yield* CompleteStructuralAdmission(storage, observations));
      return converted;
    }
  }
  const numericRank = NumericArmRank;
  const numericValue: number | bigint | null = value instanceof NumberValue
    ? value.numberValue() // eslint-disable-line @engine262/mathematical-value -- the stored payload is the Number, and R would normalize a negative zero away
    : (isTypedNumber(value) ? (value as TypedNumberValue).numberValue() // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
      : (value instanceof BigIntValue ? (value as BigIntValue).bigintValue() : null)); // eslint-disable-line @engine262/mathematical-value -- the exact value of an unbounded integer
  if (numericValue !== null) {
    const exact = members
      .map((m) => ({ m, rank: numericRank(m) }))
      .filter((e): e is { m: TypeRecord & { Kind: 'primitive', Name: string, Arguments: readonly (TypeRecord | number)[] }, rank: number } => e.rank !== null
        && e.m.Kind === 'primitive'
        && representsExactly(numericValue, e.m))
      .sort((a, b) => a.rank - b.rank);
    for (const e of exact) {
      const attempt = EnsureCompletion(yield* convert(value, e.m));
      if (attempt.Type === 'normal') {
        return attempt.Value;
      }
    }
  }
  for (const m of members) {
    const attempt = EnsureCompletion(yield* convert(value, m, UnionSequenceObservation(sequence, m)));
    if (attempt.Type === 'normal') {
      return attempt.Value;
    }
  }
  return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
}

/**
 * proposal-runtime-types #sec-vector-comparisons: the WIDE MASK from a compact
 * one. A comparison gives "a vector of the boolean type of the same width as
 * the compared element" where its expected type is that mask, and this engine
 * evaluates the comparison to the compact mask and converts it: each lane
 * becomes a bit vector of the target width, all-set where the bit was 1.
 * Undefined where _value_ is no compact mask or _t_ no wide mask of its lane
 * count. Shared by the boundary conversion and the written one, since the
 * README has an explicit conversion settle the form as an annotation does.
 */
function* WidenCompactMask(value: Value, t: TypeRecord): PlainEvaluator<Value | undefined> {
  if (!(value.type === 'Vector' && t.Kind === 'primitive' && t.Name === 'vector' && t.Arguments.length === 2)) return undefined;
  const fromShape = vectorShape(value as VectorValue);
  const toLane = t.Arguments[0] as TypeRecord;
  const toCount = t.Arguments[1];
  if (!fromShape || !isBitLaneType(fromShape.laneType) || typeof toCount !== 'number'
      || toCount !== fromShape.laneCount || isBitLaneType(toLane)
      || toLane.Kind !== 'primitive' || toLane.Name !== 'vector') return undefined;
  const innerCount = (toLane as { Arguments: readonly unknown[] }).Arguments[1];
  const innerLane = (toLane as { Arguments: readonly unknown[] }).Arguments[0] as TypeRecord;
  if (typeof innerCount !== 'number' || !isBitLaneType(innerLane)) return undefined;
  const wide: Value[] = [];
  for (let i = 0; i < fromShape.laneCount; i += 1) {
    const set = ((value as VectorValue).lanes[i] as { numberValue?(): number }).numberValue?.() === 1; // eslint-disable-line @engine262/mathematical-value -- a lane is a TypedNumberValue, which R does not accept
    const bits: Value[] = [];
    for (let b = 0; b < innerCount; b += 1) {
      bits.push(Q(yield* CheckedConvertValue(Value(set ? 1 : 0), innerLane)) as Value);
    }
    wide.push(new VectorValue(bits, toLane));
  }
  return new VectorValue(wide, t);
}

// #sec-structural-receiving-observations. Membership can prove a cycle,
// but a conversion that needs its own unfinished result cannot. Fail just
// that attempt. A checked boundary and a written conversion have distinct
// rules and may delegate to each other.
function* FinishConversion(value: Value, t: TypeRecord, mode: 'checked' | 'explicit',
  observations: StructuralValueObservations | undefined, conversion: ValueEvaluator): ValueEvaluator {
  const path = observations?.[mode];
  const structural = observations && value instanceof ObjectValue
    && (t.Kind === 'object' || t.Kind === 'array' || t.Kind === 'tuple'
      || (t.Kind === 'nominal' && t.Declaration.type === 'InterfaceDeclaration'));
  if (structural) {
    if (OnStructuralPath(value, t, path)) return Throw.TypeError('cyclic structural conversion');
    observations[mode] = { value, type: t, parent: path };
  }
  try {
    const result = Q(yield* conversion);
    Q(AcquireNominalPrototype(result, t));
    return result;
  } finally {
    if (structural) observations[mode] = path;
  }
}

export function* ConvertValue(value: Value, t: TypeRecord, observations?: StructuralValueObservations, source?: ConversionSource): ValueEvaluator {
  if (value instanceof ObjectValue) observations ??= new Map();
  return yield* FinishConversion(value, t, 'explicit', observations,
    ConvertValueUnbacked(value, t, observations, source));
}

/**
 * Gives a fresh copy of a value aggregate the position or element types of
 * _t_, for the written conversion (ConvertValueUnbacked). The copy already
 * belongs to _t_; this is what makes it OF _t_.
 *
 * A position that is itself a tuple or an array of fixed length is storage of
 * the copy, so it takes its type from the target's position in turn. Where
 * the target's position is a union, the element takes the one tuple or array
 * member of its own length, if there is exactly one; otherwise it keeps the
 * type it has, which is a member of the union as it stands.
 */
function CarryAggregateType(copy: ObjectValue, t: TypeRecord): void {
  const held = copy as unknown as { TypedTuple?: TupleStorageShape, TypedElement?: TypeRecord, TypedExtent?: number };
  const elementAt = (index: number): Value | undefined => {
    const own = OrdinaryGetOwnProperty(copy as never, Value(String(index)));
    return own instanceof UndefinedValue ? undefined : own.Value;
  };
  const inner = (element: Value | undefined, target: TypeRecord | undefined): void => {
    if (!(element instanceof ObjectValue) || target === undefined || ValueAggregateOf(element) === undefined) {
      return;
    }
    const shaped = element as unknown as { TypedTuple?: TupleStorageShape, TypedExtent?: number };
    const fits = (candidate: TypeRecord): boolean => (candidate.Kind === 'tuple' && shaped.TypedTuple !== undefined
        && candidate.Elements.length === shaped.TypedTuple.Positions.length && candidate.Elements.every((e) => !e.Rest))
      || (candidate.Kind === 'array' && shaped.TypedTuple === undefined && candidate.Extent === shaped.TypedExtent);
    if (target.Kind === 'union') {
      const members = target.Members.filter(fits);
      if (members.length === 1) {
        CarryAggregateType(element, members[0]);
      }
    } else if (fits(target)) {
      CarryAggregateType(element, target);
    }
  };
  if (t.Kind === 'tuple' && held.TypedTuple !== undefined) {
    const shape = TupleStorageShapeOf(t);
    if (shape === undefined || shape.Rest !== undefined || shape.Positions.length !== held.TypedTuple.Positions.length) {
      return;
    }
    held.TypedTuple = shape;
    shape.Positions.forEach((position, index) => inner(elementAt(index), position));
  } else if (t.Kind === 'array' && held.TypedTuple === undefined && held.TypedElement !== undefined
      && typeof held.TypedExtent === 'number' && t.Extent === held.TypedExtent) {
    StampTypedArray(copy, t.Element);
    for (let index = 0; index < held.TypedExtent; index += 1) {
      inner(elementAt(index), t.Element);
    }
  }
}

/**
 * #sec-vector-lanes: "lane i of a `vector.<uint.<1>, N>` is bit i of an N-bit
 * integer, counting from the least significant", and the conversion between
 * such a vector and an integer type "is that correspondence read in each
 * direction". Both directions are read exactly, in BigInt. A 32-bit shift
 * counts modulo 32, so a `boolean64` read from an integer repeated the low
 * word in its high lanes, and read back it set bit i - 32 for lane i.
 *
 * The integer a bit vector spells, as a Number where a Number holds it and a
 * BigInt otherwise; undefined where the value is not a bit vector.
 */
function BitVectorInteger(value: Value): Value | undefined {
  const shape = value.type === 'Vector' ? vectorShape(value as VectorValue) : null;
  if (!shape || !isBitLaneType(shape.laneType)) return undefined;
  let bits = 0n;
  for (let i = 0; i < shape.laneCount; i += 1) {
    const lane = (value as VectorValue).lanes[i] as { numberValue?(): number };
    if (lane?.numberValue?.() === 1) { // eslint-disable-line @engine262/mathematical-value -- a lane is a TypedNumberValue, which R does not accept
      // eslint-disable-next-line no-bitwise
      bits |= 1n << BigInt(i);
    }
  }
  return bits <= BigInt(Number.MAX_SAFE_INTEGER) ? Value(Number(bits)) : Value(bits);
}

/**
 * The exact value of an integer the bit-vector conversion reads bits from: a
 * Number or typed number holding an integer, or a BigInt. Undefined otherwise.
 */
function ExactIntegerOf(value: Value): bigint | undefined {
  if (value instanceof BigIntValue && !(value instanceof TypedBigIntValue)) {
    return R(value) as bigint;
  }
  if (isTypedNumber(value)) {
    const record = value.TypeRecord as TypeRecord;
    if (record.Kind === 'primitive' && (record.Name === 'int' || record.Name === 'uint')) {
      return value.bigintValue(); // eslint-disable-line @engine262/mathematical-value -- the exact value of a wide integer; R is reachable only through ToNumber, which rounds an int64 above 2**53
    }
  }
  const asNumber = (value as { numberValue?(): number }).numberValue?.(); // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
  return typeof asNumber === 'number' && Number.isInteger(asNumber) ? BigInt(asNumber) : undefined;
}

function* ConvertValueUnbacked(value: Value, t: TypeRecord, observations?: StructuralValueObservations, source?: ConversionSource): ValueEvaluator {
  value = Q(yield* MaterializeGenericCallable(value, t));
  // #sec-composite-typeobject-call: the typed creation "is the CONSTRUCTION
  // BOUNDARY of the composite types, as calling any parameterized Type Object is
  // its type's". A conversion to a composite type over a shape is that boundary:
  // an ordinary object or array reaching a composite position is built into the
  // composite by CompositeFromShape, and a value that is already a composite is
  // passed through (the typed creation is idempotent on one). This is what makes
  // the composite-tree reading of a shape (#sec-composite-types) an operation
  // and not only a type: `Composite.<S>(source)` with a nested object in
  // `source` builds the nested composite here, at the member's type, so the
  // direct typed creation interns with the parse of the same data. Before this
  // the conversion left the inner object plain and recorded its member as
  // `any`.
  if (t.Kind === 'primitive' && t.Name === 'Composite' && t.Arguments.length > 0
      && value instanceof ObjectValue && !IsComposite(value)) {
    return Q(yield* CompositeFromShape(t.Arguments[0] as TypeRecord, value));
  }
  // proposal-runtime-types #sec-span-coercion: a coercion to `Span.<T>`
  // MATERIALIZES. The window is a value distinct from the array coerced, so
  // that one static type does not stand for two different kinds of value —
  // which is the confusion the type exists to end. A window reaching a window
  // position is already one and is passed through.
  if (t.Kind === 'nominal' && (t as { LibraryName?: string }).LibraryName === 'Span'
      && value instanceof ObjectValue
      && ArraySpanBackingOf(value as unknown as object) === undefined
      && ArrayViewBackingOf(value as unknown as object) === undefined) {
    const element = (t as { Arguments?: readonly TypeRecord[] }).Arguments?.[0] ?? { Kind: 'any' as const };
    const lenValue = Q(yield* Get(value, Value('length')));
    const len = R(Q(yield* ToLength(lenValue)));
    return MakeArraySpan(element as TypeRecord, value, len);
  }
  // #sec-readonly-span-type: a coercion to `ReadonlySpan.<T>` materializes a
  // read-only window that CARRIES T. Over an array, a tuple or a writable
  // window it is a window onto that value. Over a read-only window it is a
  // window onto the same run, restated at T: the first carried a narrower
  // type, or it would have been a member and not reached a conversion.
  if (t.Kind === 'nominal' && (t as { LibraryName?: string }).LibraryName === 'ReadonlySpan' && value instanceof ObjectValue) {
    const element = ((t as { Arguments?: readonly TypeRecord[] }).Arguments?.[0] ?? { Kind: 'any' as const }) as TypeRecord;
    const existing = ArraySpanBackingOf(value as unknown as object);
    if (existing?.ReadOnly) {
      return MakeArraySpan(element, existing.Source, existing.Length, existing.Offset, existing.TakenAtGeneration, true);
    }
    const lenValue = Q(yield* Get(value, Value('length')));
    const len = R(Q(yield* ToLength(lenValue)));
    return MakeArraySpan(element, value, len, 0, undefined, true);
  }
  // proposal-runtime-types (simd.md): a vector converts to another vector of the
  // same lane COUNT by converting each lane, which is the target's
  // `cvtdq2ps`/`scvtf`/`f32x4.convert_i32x4_s`. The scalar rule decides the
  // spelling: an implicit `const b: float32 = someInt32` is refused and
  // `(a := float32)` converts, so a vector does the same and no lane-type
  // conversion happens silently.
  //
  // The lane count must match. Changing it is packing or unpacking - a
  // different instruction with a different result shape - and is not this.
  if (value.type === 'Vector' && t.Kind === 'primitive' && t.Name === 'vector' && t.Arguments.length === 2) {
    // A compact mask converted to the wide mask is the comparison's other
    // form, as it is at an annotation, not a conversion of each lane.
    const widened = Q(yield* WidenCompactMask(value, t));
    if (widened !== undefined) return widened;
    const fromShape = vectorShape(value as VectorValue);
    const toLane = t.Arguments[0] as TypeRecord;
    const toCount = t.Arguments[1];
    if (fromShape && typeof toCount === 'number' && toCount === fromShape.laneCount
        && !SameType(fromShape.laneType, toLane)
        && toLane.Kind === 'primitive' && toLane.Name !== 'vector'
        && !isBitLaneType(fromShape.laneType)) {
      const converted: Value[] = [];
      for (let i = 0; i < fromShape.laneCount; i += 1) {
        converted.push(Q(yield* ConvertValue((value as VectorValue).lanes[i] as Value, toLane)) as Value);
      }
      return new VectorValue(converted, t);
    }
  }
  // #sec-vector-lanes: "a value of the vector type converted to an integer type
  // gives the integer whose bit i is lane i". The annotation's conversion read
  // a bit vector so and this one did not, so `m := uint8` and `uint8(m)` were
  // refused where `const n: uint8 = m` converted. The integer the lanes spell
  // is converted on explicitly, so a narrower target wraps it as any integer.
  if (value.type === 'Vector' && t.Kind === 'primitive'
      && (t.Name === 'int' || t.Name === 'uint' || t.Name === 'bigint')) {
    const integer = BitVectorInteger(value);
    if (integer !== undefined) {
      return Q(yield* ConvertValue(integer, t, observations));
    }
  }

  // #sec-where-clauses: a conversion to a refinement converts to the type it
  // refines and checks the predicates, which are no part of the value: it
  // carries what it carries across any other boundary.
  const refined = RefinedType(t);
  if (refined !== t) return Q(yield* RequireRefined(Q(yield* ConvertValue(value, refined, observations, source)), t, undefined, observations));
  // Explicit numeric construction is a provenance boundary. Membership may
  // validate a bare payload without giving it the requested runtime type.
  // Handle carried metadata before either membership or base-family conversion.
  if (isBoundaryNumericSource(value)) {
    const from = RuntimeTypeOf(value);
    if (from.Kind === 'parameterized') {
      if (SameType(from, t)) return value;
      if (t.Kind === 'parameterized' && SameType(from.Base, t.Base)) {
        return Q(yield* ConvertParameterization(value, from, t));
      }
      if (SameType(from.Base, t)) {
        return Q(StampNumericType(value, t))!;
      }
    }
  }
  const targetPrimitive = t.Kind === 'parameterized' ? underlyingPrimitiveName(t) : undefined;
  if (t.Kind === 'parameterized' && targetPrimitive !== undefined && isBoundaryNumericTarget(targetPrimitive)) {
    // A source declaration targets the complete metadata type, before an
    // intrinsic cast decomposes it into its numeric base and metadata.
    if (!isBoundaryNumericSource(value)) {
      const declared = Q(yield* ConvertThroughDeclaredOperator(value, t));
      if (declared !== undefined) return declared;
    }
    const atBase = Q(yield* ConvertValue(value, t.Base));
    // Defined judgments run once over the base result; an absent validate hook
    // does not prevent explicit brand construction. No source is stamped.
    Q(yield* RequireTypeAfterCast(atBase, t));
    return Q(StampNumericType(atBase, t))!;
  }

  // proposal-runtime-types: a DECIMAL TARGET converts through ConvertToDecimal,
  // the function calling the type uses - so `x := decimal128` and
  // `decimal128(x)` are one operation, as #sec-conversions says the two spellings
  // are. The operator refused every value that was not a literal.
  if (surroundingAgent.feature('runtime-types') && t.Kind === 'primitive'
      && (t.Name === 'decimal32' || t.Name === 'decimal64' || t.Name === 'decimal128')) {
    const converted = ConvertToDecimal(value, t.Name === 'decimal32' ? 32 : t.Name === 'decimal64' ? 64 : 128, t.Name);
    if (converted !== undefined) {
      return converted;
    }
  }
  // proposal-runtime-types: a RATIONAL or a BIGINT out to a binary float or a Number
  // is its EXACT value rounded once - the table's rows: *"the exact quotient rounded
  // to the nearest value of the target"*, and a BigInt *"rounded to the nearest
  // value of the target"*, an infinity outside its range. `rational := number` and
  // `bigint := number` were refused though both rows exist.
  if (surroundingAgent.feature('runtime-types') && t.Kind === 'primitive'
      && (isRationalObject(value) || value instanceof BigIntValue)
      && (t.Name === 'number' || t.Name === 'float64' || t.Name === 'float32' || t.Name === 'float16')) {
    const width = t.Name === 'float32' ? 32 : t.Name === 'float16' ? 16 : 64;
    const n = value instanceof BigIntValue
      ? roundRationalToBinaryFloat(R(value), 1n, width)
      : roundRationalToBinaryFloat(
        (value as unknown as { RationalNumerator: bigint }).RationalNumerator,
        (value as unknown as { RationalDenominator: bigint }).RationalDenominator, width);
    if (t.Name === 'number') {
      return Value(n);
    }
    // `n` is already a value of `t`, so this conversion is exact.
    return Q(yield* ConvertValue(Value(n), t));
  }
  // proposal-runtime-types: a FLOAT128 out to a narrower binary float or a Number
  // rounds ONCE, from the exact value, to the target's precision - #sec-conversions,
  // the binary-float row. Through a double and then to a float32 would round
  // twice. Out to an integer or a BigInt, the EXACT value is truncated and then
  // takes the target's own rule: a float128 holds integers past 2**53 exactly,
  // which a Number would round. NaN and the infinities take a Number's path, and
  // its rule for them. These conversions were refused: nothing handled a float128
  // source.
  if (surroundingAgent.feature('runtime-types') && isFloat128Object(value) && t.Kind === 'primitive') {
    const v = Float128ToBinary128(value);
    if (t.Name === 'number' || t.Name === 'float64' || t.Name === 'float32' || t.Name === 'float16') {
      const n = float128ToBinaryFloat(v, t.Name === 'float32' ? 32 : t.Name === 'float16' ? 16 : 64);
      if (t.Name === 'number') {
        return Value(n);
      }
      // `n` is already a value of `t`, so this conversion is exact.
      return Q(yield* ConvertValue(Value(n), t));
    }
    if (t.Name === 'int' || t.Name === 'uint' || t.Name === 'bigint') {
      const whole = float128Truncate(v);
      const source = whole === undefined ? Value(float128ToBinaryFloat(v, 64)) : Value(whole);
      return Q(yield* ConvertValue(source, t));
    }
  }
  // proposal-runtime-types: a DECIMAL out to a binary
  // float or a Number is the ordinary direction of loss - the nearest double to
  // the decimal's value - and needs no rule of its own, unlike the direction in.
  //
  // The asymmetry is the point. Binary to decimal had to CHOOSE a cohort member
  // and the choice is visible; decimal to binary has one answer and rounds to
  // it, as every narrowing conversion does.
  if (surroundingAgent.feature('runtime-types') && isDecimalObject(value)) {
    // #sec-explicit-conversion: "decimal -> integer of width M: The source
    // truncated toward zero, then modulo 2**M" - and "decimal ->
    // `bigint`: the source truncated toward zero". The `:=` spelling refused the
    // first, which the call spelling already ran, and crashed on the second.
    if (t.Kind === 'primitive' && (t.Name === 'int' || t.Name === 'uint' || t.Name === 'bigint')) {
      // A decimal NaN or infinity has no integer value.
      if (value.DecimalSpecial !== undefined) {
        return Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)));
      }
      const e = value.DecimalExponent;
      const truncated = e >= 0 ? value.DecimalSignificand * 10n ** BigInt(e) : value.DecimalSignificand / 10n ** BigInt(-e);
      if (t.Name === 'bigint') {
        return Value(truncated);
      }
      return Q(yield* ConvertValue(Value(truncated), t));
    }
    if (t.Kind === 'primitive' && (t.Name === 'float64' || t.Name === 'float32' || t.Name === 'float16' || t.Name === 'number')) {
      const asNumber = Value(DoubleFromDecimal(value));
      if (t.Name === 'number') {
        return asNumber;
      }
      return Q(yield* ConvertValue(asNumber, t));
    }
  }
  // #sec-parameterized-types: the crossing between two parameterizations of one
  // base is ConvertParameterization, which each meta type gates independently —
  // and it must be consulted BEFORE the value-level membership shortcut below,
  // because `is` is deliberately provenance-blind (a raw value the validation
  // judgment admits IS of the target), while the crossing is exactly the
  // provenance question: `Kilometer` to `Velocity` refuses on `subtype` and
  // `Kilometer` to `Meter` scales by the factor, even though `validate` would
  // wave the raw value through either. Shedding a parameterization UPWARD to
  // its base needs no gate at all, since a parameterized type is a subtype of
  // its base, which is the branding rule.
  // THE CONSTRUCTION BOUNDARY for a layered
  // brand.
  //
  // `ConvertValue` had no ~intersection~ case, so calling `(Email & Verified)(x)`
  // fell past every branch. The only intersection handling lives in
  // `CheckedConvertValue`, which is the MEMBERSHIP path - and membership is what
  // a brand's absent `validate` is designed to refuse, so routing a crossing
  // through it refused every value. That is the same question one level up: the
  // rule about BARE values applied at the boundary that exists to let a value
  // stop being bare.
  //
  // Crossing each member in turn is what an intersection means here - "a value
  // belongs to it if it belongs to every member" - and each member's crossing is
  // already written, in the ~parameterized~ arm below.
  //
  // GUARDED to an intersection whose members are ALL parameterizations of ONE
  // base. An intersection of an object type and a brand has no single value to
  // cross, and keeps refusing: there is nothing for `{ a: uint8 } & Email` to do
  // with a String. The guard is what keeps this rule definable rather than a
  // special case that happens to work for brands.
  if (t.Kind === 'intersection' && t.Members.length > 0
    && t.Members.every((m) => m.Kind === 'parameterized')
    && t.Members.every((m) => SameType(
      (m as TypeRecord & { Kind: 'parameterized' }).Base,
      (t.Members[0] as TypeRecord & { Kind: 'parameterized' }).Base,
    ))) {
    // Cross from the BASE once, run every
    // member's judgments over the result, then stamp the INTERSECTION.
    //
    // Threading the value through each member in turn was the first shape and
    // it is wrong twice over. The value ends up carrying the LAST member's
    // record rather than the intersection's - `typeOf(EV(x)) === EV` was false,
    // it was a `V` - and on a base whose values carry their type, member 2
    // receives a value already stamped as member 1 and refuses it: crossing
    // `A & B` reported "a meta type does not admit converting A to B".
    //
    // A crossing is from a BARE value, and an intersection of parameterizations
    // over one base has exactly one bare form: the base's. So the base is
    // crossed once, each member's `validate` is consulted over that result -
    // which is what makes `(E & Pattern)` still validate - and the value is
    // stamped with `t` rather than with any member.
    const base = (t.Members[0] as TypeRecord & { Kind: 'parameterized' }).Base;
    const atBase = Q(yield* ConvertValue(value, base));
    for (const m of t.Members) {
      const mp = m as TypeRecord & { Kind: 'parameterized' };
      const { types: governing } = GoverningMetaTypes(mp.Metadata);
      for (const metaType of governing) {
        if (!MetaTypeGoverns(mp.Metadata, metaType, mp.Base)) {
          continue;
        }
        const verdict = Q(yield* ApplyValidateHook(
          metaType, atBase, MetadataPortion(mp.Metadata, metaType), mp.Base,
        ));
        if (verdict === false) {
          return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
      }
    }
    if (t.Members.every((m) => RefinedType(m) !== m)) return atBase;
    const numeric = Q(StampNumericType(atBase, t));
    if (numeric !== undefined) return numeric;
    if (atBase instanceof ObjectValue) {
      Object.defineProperty(atBase, 'BrandTypeRecord', {
        value: t, enumerable: false, configurable: true,
      });
      return atBase;
    }
    return carryStringType(atBase, t);
  }
  // A collection with NO type arguments adopts the target's, at the boundary,
  // before membership is asked.
  //
  // This is the conversion an annotation means: `let m: Map.<string, uint8> =
  // new Map()` takes a fresh untyped Map and makes it a typed one, exactly as
  // `let a: [].<uint8> = []` does for the empty array a few lines below. It has
  // to happen HERE rather than in the `already` branch, because membership on a
  // collection specialization now compares the type arguments against the stamp
  // (#sec-issubtype) - so an unstamped Map is NOT a `Map.<string, uint8>`,
  // and asking first would refuse the annotation that was about to give it one.
  //
  // The previous arrangement leaned on membership being the bare prototype
  // walk: any Map passed, the branch below stamped it, and the looseness was
  // load-bearing. That is also why `new Map() is Map.<string, uint8>` answered
  // *true* - one test doing duty for two different questions, "is this value
  // already of type T" at a boundary and "does this value claim to be T" for
  // `is`. Splitting them is what this does.
  //
  // Only an UNSTAMPED collection is adopted. One already carrying arguments
  // keeps them and is judged against the target on their merits, so
  // `let m: Map.<string, uint8> = someMapOfStrings` is refused rather than
  // silently re-stamped into a claim its contents do not support.
  if (t.Kind === 'nominal' && t.Arguments.length > 0 && value instanceof ObjectValue
      && COLLECTION_LIBRARY_NAMES.has(t.LibraryName ?? '')
      && (value as { TypedCollection?: readonly unknown[] }).TypedCollection === undefined) {
    const bare = { ...t, Arguments: [] } as unknown as TypeRecord;
    if (Q(yield* IsOfType(value, bare))) {
      Q(yield* StampTypedCollection(value, t.Arguments));
    }
  }
  const storage: StructuralStorageAdmission[] = [];
  const selection: UnionMemberAdmission = {};
  const sequenceObservation: SequenceObservation | undefined = (t.Kind === 'array' || t.Kind === 'tuple') && value instanceof ObjectValue
    ? { object: value, elements: new Map() } : undefined;
  const already = Q(yield* IsOfType(value, t, storage, selection, sequenceObservation, undefined, observations));
  if (already) {
    // A frozen tuple never acquires defaults or writable backing storage.
    if (t.Kind === 'tuple' && IsComposite(value)) return value;
    if (selection.construction) value = Q(yield* CompleteTupleDefaultConstruction([selection.construction], observations));
    else if (selection.member) value = Q(yield* MaterializeGenericCallable(value, selection.member));
    Q(yield* CompleteStructuralAdmission(storage, observations));
    // A typed COLLECTION needs the same stamp for the same reason, and needs it
    // more: an array acquires its element type from the conversion that builds
    // it, but `new Set()` is a CONSTRUCTION rather than a conversion, so
    // nothing ever gave a `Set.<uint8>` its type. Its membership test is the
    // prototype chain, which any Set passes, so this shortcut returned it
    // unstamped and every method went unchecked - `s.add(300)` was accepted and
    // stored a plain Number.
    if (t.Kind === 'nominal' && t.Arguments.length > 0 && value instanceof ObjectValue
        && (t.LibraryName === 'Set' || t.LibraryName === 'Map'
          || t.LibraryName === 'WeakSet' || t.LibraryName === 'WeakMap')) {
      Q(yield* StampTypedCollection(value, t.Arguments));
    }
    // #value-type-class: "assigning one copies it". The value already satisfies
    // the type, and for a value type that is exactly when the copy is taken -
    // a boundary is "where a value acquires a type it did not have", and a
    // value type acquiring its type IS the copy. See CopyValueTypeInstance for
    // why this is the right set of sites and what it does not cover.
    if (value instanceof ObjectValue && IsValueTypeClass(t)) {
      const from = RuntimeTypeOf(value);
      const widening = from !== undefined && SubclassAddsStorageOver(from, t);
      return Q(yield* CopyValueTypeInstance(value, t, widening));
    }
    // #sec-conversions: this is the WRITTEN conversion, `a := T`, and what it
    // gives is a value of the type written. A tuple of value types, or an
    // array of fixed length of them, converted to another tuple or array type
    // that its elements already belong to is a copy that carries the target's
    // position or element types - so `(a := [uint8 | string])[0] = "s"`
    // stores. A boundary does not do this: there the two types must be the
    // same (#sec-issubtype), which is why the conversion is written.
    if (value instanceof ObjectValue && (t.Kind === 'array' || t.Kind === 'tuple')) {
      const aggregate = ValueAggregateOf(value);
      if (aggregate !== undefined) {
        const copied = Q(yield* CopyValueClassInstance(value));
        if (copied instanceof ObjectValue && copied !== value) {
          CarryAggregateType(copied, t);
        }
        return copied;
      }
    }
    // proposal-runtime-types (Capability B): even when the value already
    // satisfies the type, a literal string type is carried on the value.
    return carryStringType(value, t);
  }
  if (t.Kind !== 'nominal') {
    const declared = Q(yield* ConvertThroughDeclaredOperator(value, t));
    if (declared !== undefined) return declared;
  }
  if (t.Kind === 'parameterized') {
    // "The base is not a subtype of the parameterization, so the way down is a
    // crossing: calling the Type Object, as `UserId(7)`, is the construction
    // boundary, and the metadata's validation judgment runs there." A meta type
    // that defines no `validate` therefore admits nothing here, which is what
    // makes a brand reachable only by construction.
    const atBase = Q(yield* ConvertValue(value, t.Base));
    // The gate was `IsOfType(atBase, t)`, and IsOfType
    // answers *false* for a meta type defining no `validate` - THAT BEING THE
    // BRAND RULE. So the rule about BARE values was applied at the boundary
    // that exists to let a value stop being bare, and a brand refused its own
    // construction: `UserId(7)` threw with the same diagnostic as
    // `let x: UserId = 7`, which is not a brand but a type nothing can
    // inhabit.
    //
    // The same correction was already made for the CAST path, and
    // RequireTypeAfterCast records it: "a meta type offering no judgment now
    // admits, rather than refusing on the strength of a rule about BARE values
    // that a cast result is no longer one of." A construction result is no
    // longer one either. So the boundary runs the DEFINED judgments and treats
    // an absent one as nothing to check - a pattern still validates here, a
    // brand admits, and that asymmetry is what makes the two spellings mean
    // different things.
    const { types: governing } = GoverningMetaTypes(t.Metadata);
    for (const metaType of governing) {
      if (!MetaTypeGoverns(t.Metadata, metaType, t.Base)) {
        continue;
      }
      const verdict = Q(yield* ApplyValidateHook(metaType, atBase, MetadataPortion(t.Metadata, metaType), t.Base));
      if (verdict === false) {
        return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
      }
    }
    // THE CROSSING STAMPS THE VALUE, and it stamped
  // only a typed number - every other value came back unchanged, so a branded
  // String was a bare String and `IsOfType(bare, E)` correctly answered false at
  // every boundary that declared the brand. A value from the brand's own
  // constructor could not be passed anywhere: the crossing produced something
  // the receiving boundary could not recognise.
  //
  // A String has a carrier - `TypedStringValue`, which `carryStringType` already
  // uses for a literal string type - so the fix is to use it here for a
  // parameterization of `string` as well.
  if (isTypedNumber(atBase)) {
    return new TypedNumberValue(atBase.value, t);
  }
  // An object or array carries the brand as a mark, read back by
  // `CarriedTypeRecordOf` and `RuntimeTypeOf`.
  if (atBase instanceof ObjectValue) {
    Object.defineProperty(atBase, 'BrandTypeRecord', {
      value: t, enumerable: false, configurable: true,
    });
    return atBase;
  }
  return carryStringType(atBase, t);
  }
  if (t.Kind === 'union') {
    return yield* ConvertValueToUnion(value, t, (v, m) => ConvertValue(v, m, observations), observations);
  }
  if (t.Kind === 'primitive') {
    // proposal-runtime-types #sec-binary-floating-point-types: a float128's
    // values are the format's, and every binary64 value is one of them - the
    // format is strictly wider in both significand and exponent - so a Number
    // converts into it EXACTLY and needs no rounding mode. The reverse rounds,
    // which is what makes float128 the wider type rather than a relabelling of
    // a double.
    if (t.Name === 'float128') {
      if (isFloat128Object(value)) {
        return value;
      }
      if (value instanceof NumberValue) {
        // numberValue() rather than R(): R answers the MATHEMATICAL value, in
        // which negative zero does not exist. IEEE 754 distinguishes the two
        // zeroes, so reading through R would lose one of the format's values.
        return Float128FromNumber(value.numberValue(), surroundingAgent.currentRealmRecord); // eslint-disable-line @engine262/mathematical-value -- the stored payload is the Number, and R would normalize a negative zero away
      }
      if (isTypedNumber(value)) {
        return Float128FromTypedNumber(value);
      }
      // A BigInt, a decimal and a rational are exact values, rounded ONCE to 113
      // bits. They went through a Number, so each was rounded to 53 bits first.
      if (value instanceof BigIntValue) {
        return Binary128ToFloat128(float128Finite(R(value), 0), surroundingAgent.currentRealmRecord);
      }
      if (isDecimalObject(value)) {
        // A decimal NaN or infinity is the float128's.
        if (value.DecimalSpecial !== undefined) {
          const special = value.DecimalSpecial === 'NaN'
            ? { cls: 'nan', sign: 1, sig: 0n, exp: 0 }
            : { cls: 'infinity', sign: value.DecimalSpecial === 'Infinity' ? 1 : -1, sig: 0n, exp: 0 };
          return Binary128ToFloat128(special as Parameters<typeof Binary128ToFloat128>[0], surroundingAgent.currentRealmRecord);
        }
        return Binary128ToFloat128(float128FromDecimal(value.DecimalSignificand, value.DecimalExponent), surroundingAgent.currentRealmRecord);
      }
      if (isRationalObject(value)) {
        const rv = value as unknown as { RationalNumerator: bigint, RationalDenominator: bigint };
        return Binary128ToFloat128(float128FromRational(rv.RationalNumerator, rv.RationalDenominator), surroundingAgent.currentRealmRecord);
      }
    }
    // proposal-runtime-types #sec-complex-numbers: "`complex64` and
    // `complex128` convert to and from `complex` explicitly and not
    // implicitly, exactly as `float32` and `float64` convert to and from
    // `number`, and the treatment of a value outside the component type's
    // range is [the same clause]'s as it is for that component."
    //
    // So the conversion is componentwise and delegates: each part crosses
    // the boundary of the COMPONENT type, which is what makes a complex64's
    // parts float32s and gives an out-of-range part the float rule rather
    // than a rule of its own.
    // proposal-runtime-types #sec-literal-propagation: a numeric literal in a
    // complex position takes the complex type, "with the literal as its real
    // component and zero as its imaginary one", so `let r: complex = 5` is
    // `complex(5, 0)`. The literal's representability is the COMPONENT type's,
    // which the delegation below gives for free: a literal no `float32` can
    // hold is no `complex64` either.
    //
    // A real VALUE still does not convert on its own - that is the same
    // no-implicit-widening rule that holds between any two numeric types - so
    // this reaches only where a literal is being placed.
    // A real with no Number value - a decimal, a rational, a float128 - has no lift
    // onto the plane: `complex(x)` refuses it ("a decimal has no Number value"),
    // and `x := complex` is the same operation. It fell past every branch here
    // and crashed.
    if (t.Name === 'complex' && (isDecimalObject(value) || isRationalObject(value) || isFloat128Object(value))) {
      return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
    }
    if (t.Name === 'complex' && !isComplexObject(value)
        && (value instanceof NumberValue || isTypedNumber(value) || value instanceof BigIntValue)) {
      const component = (t.Arguments[0] as TypeRecord | undefined) ?? builtinTypeRecord('number', []) as TypeRecord;
      const lifted = Q(yield* ConvertValue(value, component));
      const liftedPart = isTypedNumber(lifted) ? lifted.numberValue() : Number(R(lifted as NumberValue)); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
      return CreateComplexValue(liftedPart, 0, component, surroundingAgent.currentRealmRecord);
    }
    // Each part by the EXPLICIT float conversion - "the treatment of a value
    // outside the component type's range is [the conversion clause]'s as it is
    // for that component", and an explicit `float64` to `float32` overflow is an
    // infinity. This ran the boundary's CheckedConvertValue, whose RangeError is
    // the boundary's rule, not the explicit one; the boundary refuses an
    // overflowing part itself (BoundaryNumericConvert).
    if (t.Name === 'complex' && isComplexObject(value)) {
      const component = (t.Arguments[0] as TypeRecord | undefined) ?? builtinTypeRecord('number', []) as TypeRecord;
      const re = Q(yield* ConvertValue(Value(value.ComplexReal), component));
      const im = Q(yield* ConvertValue(Value(value.ComplexImaginary), component));
      // The converted part is a value OF the component type, so a float32
      // component comes back as a typed number rather than a plain one; both
      // read as Numbers here, which is how the pair carries its parts.
      const partOf = (v: Value) => (isTypedNumber(v) ? v.numberValue() : Number(R(v as NumberValue))); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
      return CreateComplexValue(partOf(re), partOf(im), component, surroundingAgent.currentRealmRecord);
    }
    switch (t.Name) {
      case 'string':
        // Split by source rather than by primitiveness: a Number, a BigInt, and a
        // Boolean each have one canonical text and lose nothing, while *undefined*,
        // *null*, an object, and a Symbol have only a diagnostic text and produce
        // the classic silent failures. A program that wants those writes String(v).
        if (!isStringConversionSource(value)) {
          return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
        return Q(yield* ToString(value));
      case 'number':
        // A cast is not a boundary: `v := number` is an explicit conversion the
        // program wrote, so a NUMERIC source converts and discards what it must,
        // where the annotated binding would throw. A non-numeric source is not a
        // conversion's at all. #sec-convertvalue has no step for one - a string,
        // a boolean, *null*, *undefined*, a symbol or an object reaches none and
        // throws - and #sec-parsing: "A `string` is deliberately not a conversion
        // source for a numeric type". This was ToNumber for every source, so
        // `'' := number` was 0, `'12abc' := number` NaN and `[5] := number` 5,
        // where `float64` refuses all three; `number.parse` is the way from a
        // string, and JavaScript's own `Number(x)` is untouched.
        if (value instanceof JSStringValue || value instanceof TypedStringValue) {
          return Throw.TypeError('a string is not a conversion source for $1; use its parse or tryParse', Value(displayType(t)));
        }
        if (!(value instanceof NumberValue || isTypedNumber(value) || value instanceof BigIntValue
            || isDecimalObject(value) || isRationalObject(value) || isFloat128Object(value) || isComplexObject(value))) {
          return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
        return Q(yield* ToNumber(value));
      case 'boolean':
        return ToBoolean(value);
      case 'rational':
        // `v := rational` is `rational(v)` - #sec-conversions: "The two are the
        // same operation." This had no case, so it fell to the checked
        // conversion below, which threw a TypeError for NaN and refused a typed
        // float or a `decimal` the call form converts.
        return ToRational(value, surroundingAgent.currentRealmRecord, t);
      case 'bigint': {
        // An integral Number is exactly a BigInt, so it converts. This is what
        // lets typed code write `65` where a `bigint` is wanted rather than
        // `65n`: the suffix exists because BigInt predates a type system that
        // could take a literal's type from its context.
        //
        // #sec-conversions: an explicit conversion "is an instruction to discard
        // information ... and does not fail merely because information is lost".
        // So a FINITE value with a fraction truncates toward zero, as it does
        // into every other integer target - `5.5 := bigint` is `5n`, while
        // JavaScript's own `BigInt(5.5)`, a separate operation, still throws.
        //
        // NaN and the infinities are REFUSED. Discarding information needs a
        // value to discard it from, and neither has an integer part to keep. A
        // fixed-width target gives them 0 because its conversion is total - a
        // reduction modulo 2**M must send every input somewhere, and the ToInt32
        // shape sends these to 0. `bigint` has no width to reduce modulo and no
        // maximum to saturate an infinity to, so any integer chosen would be
        // arbitrary. Rust's big integer refuses them for the same reason
        // (`num-bigint`'s `from_f64` returns `None` for a non-finite input, while
        // truncating "to match the rounding of casting from float to int"), as
        // Python's `int` does.
        //
        // Every numeric source is handled HERE. This handled only a Number and
        // sent every other source to the CHECKED conversion, which refuses a lost
        // fraction by design - so `(5.5 := float32) := bigint` and a `rational`
        // 5.5 threw where a Number 5.5 truncated. And the Number path crashed
        // the host on NaN: `Math.trunc(NaN)` is NaN, and the host's own
        // `BigInt(NaN)` threw from outside the engine.
        const refuse = () => Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)));
        if (value instanceof NumberValue) {
          const n = R(value) as number;
          if (!Number.isFinite(n)) {
            return refuse();
          }
          return Value(BigInt(Math.trunc(n)));
        }
        if (isTypedNumber(value)) {
          const record = value.TypeRecord as TypeRecord;
          if (record.Kind === 'primitive' && isIntegerTypeName(record.Name)) {
            return Value(value.bigintValue()); // eslint-disable-line @engine262/mathematical-value -- the exact value of a wide integer; R is reachable only through ToNumber, which rounds an int64 above 2**53
          }
          if (record.Kind === 'primitive' && isFloatTypeName(record.Name)) {
            // The MATHEMATICAL value: the question is which integer the value
            // truncates to, where a signed zero is immaterial.
            const f = R(Q(yield* ToNumber(value))) as number;
            if (!Number.isFinite(f)) {
              return refuse();
            }
            return Value(BigInt(Math.trunc(f)));
          }
        }
        if (isRationalObject(value)) {
          // A BigInt quotient truncates toward zero, as the table's rational
          // row gives.
          const rn = (value as unknown as { RationalNumerator: bigint }).RationalNumerator;
          const rd = (value as unknown as { RationalDenominator: bigint }).RationalDenominator;
          return Value(rn / rd);
        }
        break;
      }
      case 'uint':
      case 'int':
      case 'float16':
      case 'float32':
      case 'float64': {
        // proposal-runtime-types #sec-conversions: an explicit conversion (the
        // `:=` operator and the `T(v)` call form) discards information. When the
        // source is a numeric value it truncates, wraps, or rounds as the target
        // requires and does not fail merely because information is lost, so
        // `uint8(300)` is 44. The conversion table is keyed on numeric families,
        // so a non-numeric source (a String, an object) is not a family the wrap
        // covers and takes the checked path, which throws when it cannot fit.
        // #sec-requiretype: "If _t_ is a numeric type and RuntimeTypeOf(_value_)
        // is a numeric type", convert, "except that a conversion that would
        // wrap, truncate toward zero, or round a finite value to an infinity
        // instead yields ~unrepresentable~" and throws a RangeError. A BigInt is
        // a numeric type - #sec-numeric-types defines Number and BigInt that way
        // and this proposal's families join them - so it converts to an integer
        // type, exactly where the width admits the value.
        //
        // This is the only spelling that expresses a wide value in an UNTYPED
        // position, which is the position the `n` suffix exists for.
        if (value instanceof BigIntValue && isIntegerTypeName(t.Name)) {
          const exact = R(value) as bigint;
          const bits = typeof t.Arguments[0] === 'number' ? t.Arguments[0] : 0;
          // #table-numeric-conversions, integer to integer of width _M_: "The
          // mathematical value of the source modulo 2**_M_ ... Signed targets
          // wrap in two's complement." A BigInt is a numeric source like any
          // other at an EXPLICIT conversion, so it wraps.
          //
          // It refused instead, quoting #sec-requiretype's "a conversion that
          // would wrap ... instead yields ~unrepresentable~" - which is the
          // BOUNDARY's rule, and this operation is the explicit conversion the
          // proposal distinguishes it from. `uint8(300)`, `uint8(someUint16)`
          // and `uint8(someFloat64)` all gave 44 while `uint8(300n)` alone was
          // a *RangeError*: one spelling, five numeric families, four answers
          // agreeing and one not.
          //
          // A boundary still refuses, `RequireType` applying its own rule and
          // never reaching here - `let x: uint8 = 300n` is unchanged, which is
          // the case the `n` suffix's exactness argument was about.
          //
          // Wrapped on the BigInt rather than through a double: `Number(exact)`
          // first would round a wide value before the modulo that defines the
          // answer.
          const wrapped = bits > 0
            ? (t.Name === 'int' ? BigInt.asIntN(bits, exact) : BigInt.asUintN(bits, exact))
            : exact;
          // Narrower than 54 bits keeps the Number representation, so the two
          // carriers stay exactly where the rest of the engine expects them.
          return new TypedNumberValue(bits > 53 ? wrapped : Number(wrapped), t);
        }
        if (value instanceof BigIntValue && isFloatTypeName(t.Name)) {
          // #sec-conversions: a BigInt is a numeric family, and the float rule
          // is the one that has an answer for it — round to the width, overflow
          // to an infinity. (An INTEGER target stays refused below: exactness at
          // the wide widths is the pinned prerequisite.)
          const payload = Number(R(value) as bigint);
          return new TypedNumberValue(wrapToType(payload, t), t);
        }
        // A RATIONAL SOURCE. rational.md: "To a float: `float64(r)` is
        // `numerator / denominator` rounded to the nearest `float64`. This is
        // the lossy step, and it is visible. To an integer: `int64(r)` truncates
        // toward zero."
        //
        // Without it a rational converted to NOTHING - every numeric target
        // refused it - so a program could compute exactly and never get a value
        // back out. The document names both directions and only the inbound one
        // existed. `ToNumber` is no use here: a rational deliberately has no
        // Number value, which is its own error message.
        if (isRationalObject(value)) {
          const rn = (value as unknown as { RationalNumerator: bigint }).RationalNumerator;
          const rd = (value as unknown as { RationalDenominator: bigint }).RationalDenominator;
          if (isFloatTypeName(t.Name)) {
            return new TypedNumberValue(wrapToType(Number(rn) / Number(rd), t), t);
          }
          // The row #sec-explicit-conversion gained, "the exact quotient truncated toward
          // zero, then modulo 2**M" - the bigint row's modulo, exactly, at any
          // width. It truncated and then REFUSED what did not fit, where every
          // sibling row to a fixed-width integer wraps.
          return Q(yield* ConvertValue(Value(rn / rd), t));
        }
        if (isNumericConversionSource(value)) {
          const n = Q(yield* ToNumber(value));
          // The payload stored on a typed value is the NUMBER, not its
          // mathematical value: R maps a negative zero to positive zero, which is
          // right for arithmetic over the reals and wrong for a value that has to
          // be handed back as it was given. A float type has a signed zero and the
          // specification makes the distinction observable through SameValue.
          const payload = n.numberValue(); // eslint-disable-line @engine262/mathematical-value -- the stored payload is the Number, and R would normalize a negative zero away
          return new TypedNumberValue(wrapToType(payload, t), t);
        }
        // A cast means "discard information from a numeric value", so a source
        // that is not numeric has no cast to perform. Reading a number out of a
        // string is a PARSE, a different operation with its own name and its own
        // two failures, and the Parsing clause says so: a string is deliberately
        // not a conversion source for a numeric type.
        if (value instanceof JSStringValue || value instanceof TypedStringValue) {
          return Throw.TypeError('a string is not a conversion source for $1; use its parse or tryParse', Value(displayType(t)));
        }
        return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
      }
      default:
        break;
    }
  }
  // proposal-runtime-types: an EXPLICIT conversion of an array or tuple converts
  // each element EXPLICITLY. #sec-explicit-conversion: a conversion "truncates,
  // wraps, or rounds as the target requires, and does not fail merely because
  // information is lost"; and typed creation converts an array member
  // "element-wise: each element is converted to the type of the position it
  // occupies". This conversion had no array case, so an array fell through to
  // the implicit one below and each element was converted implicitly: `[300] :=
  // [].<uint8>` refused the 300 that `uint8(300)` wraps, every decimal element
  // was refused, and a typed array of another element type was refused
  // outright where an explicit conversion copies. An array already of the type
  // returned above as itself; an SoA is left to the refusal below.
  if (surroundingAgent.feature('runtime-types') && (t.Kind === 'array' || t.Kind === 'tuple')
      && value instanceof ObjectValue && Q(IsArray(value)) === Value.true
      && SoAStorageOf(value as unknown as object) === undefined) {
    if (t.Kind === 'array') {
      return Q(yield* ConvertArrayElementwise(value, t, (v, m) => ConvertValue(v, m, observations), sequenceObservation));
    }
    return Q(yield* ConvertTupleElementwise(value, t, (v, m) => ConvertValue(v, m, observations), sequenceObservation, true));
  }
  // The explicit structural-object step of ConvertValue converts each member
  // explicitly, in place. Reuse the observation/write/admission path while
  // retaining that operation instead of falling into checked member admission.
  if ((t.Kind === 'object' || (t.Kind === 'nominal' && t.Declaration.type === 'InterfaceDeclaration'))
      && value instanceof ObjectValue && Q(IsArray(value)) === Value.false) {
    return Q(yield* CheckedConvertValueUnbacked(value, t, sequenceObservation, undefined, (v, m) => ConvertValue(v, m, observations), observations));
  }
  return Q(yield* RequireType(value, t, sequenceObservation, undefined, observations, source));
}

/** Enforces a binding's TypeAnnotation, if any, at initialization. */
export function* EnforceAnnotation(annotation: ParseNode.TypeAnnotation | null | undefined, value: Value, completion?: object, source?: ConversionSource): ValueEvaluator {
  if (!annotation) {
    return value;
  }
  // #sec-check-elision: the checker proved this boundary cannot fail and cannot
  // convert, so the check is not inserted. The value is returned as it
  // stands, which is what the boundary would have done anyway - the difference
  // is that no user code runs, which is how the elision is observable at all.
  const choices = ConstructionSelectionsOf(completion);
  if (!source && IsCheckElided(annotation) && !choices?.length) {
    // Elision needs both the storage contract and completed materialization.
    // Unstamped arrays take the retained-admission path, including value copies.
    const elided = Q(yield* TypeNodeToTypeRecord(annotation.Type));
    value = Q(yield* MaterializeGenericCallable(value, elided));
    if (!StructuralStorageEstablished(value, elided)) {
      const result = Q(yield* RequireType(value, elided));
      RetainCheckedResult(completion, elided);
      return result;
    }
    // A VALUE TYPE CLASS instance is copied on the elided path too.
    //
    // #sec-elision-stability requires the copy even when checking is elided:
    // "eliding a check must not change what a value IS". A returned instance
    // that aliases its source is a different value from one that is a copy, by
    // exactly that argument.
    //
    // `returning` is one of the positions #sec-value-type-copying lists, and it
    // was the ONLY one that did not copy: a binding, an assignment, a typed
    // field, a typed array element and an argument all did. `function f(): P {
    // return a; }` handed back `a` itself, so mutating `a` afterwards was
    // visible through the result.
    //
    // The same test `ConvertValue` uses - a ~nominal~ with a layout - so this is
    // not a new rule, only the existing one said on the path that skipped it.
    // An ORDINARY class instance has no layout and is untouched, keeping the
    // identity a return must preserve.
    // A fixed-length array of a value type and a tuple of value types are
    // value types too, and `returning` copies one as it copies an instance.
    if (value instanceof ObjectValue && (IsValueTypeClass(elided)
        || ((elided.Kind === 'array' || elided.Kind === 'tuple') && IsValueType(elided)))) {
      const copied = Q(yield* CopyValueClassInstance(value));
      // Nothing was copied, so the value is not of a value type: an instance of
      // a class that is not a value class, which the checking pass admitted
      // here. A position of a value type holds a copy or refuses the
      // value; it never aliases one. The parameter, field and element
      // boundaries already refuse it, and this one bound the object itself, so
      // `const b: Base = d; b.x = 9` wrote `d`. The unelided check decides it,
      // as it does there.
      if (copied === value && IsValueTypeClass(elided) && ReadonlyElementTargetOf(value as unknown as object) === undefined) {
        const result = Q(yield* RequireType(value, elided));
        RetainCheckedResult(completion, elided);
        return result;
      }
      value = copied;
    }
    Q(AcquireNominalPrototype(value, elided));
    RetainCheckedResult(completion, elided);
    return value;
  }
  // #sec-contextual-types: the binding boundary applies the CHECKED conversion
  // rule. An in-range Number becomes the annotated numeric value type's value; a
  // value of the `any` type that does not fit throws rather than silently
  // wrapping, since nothing in the source said to discard information (a cast
  // does; that is ConvertValue). An out-of-range literal is already an Early
  // Error caught by the checker before this runs.
  const record = Q(yield* TypeNodeToTypeRecord(annotation.Type));
  // All annotation boundaries retain RequireType's storage-admission rules.
  const result = Q(yield* RequireType(value, record, undefined, choices, undefined, source));
  RetainCheckedResult(completion, record);
  return result;
}

/**
 * proposal-runtime-types #sec-the-conversion-rule (RequireType): the checked
 * conversion used at a typed boundary. Identical to ConvertValue except that a
 * numeric conversion which would wrap, truncate, or round to an infinity throws
 * (a RangeError in the spec) rather than discarding information.
 */
/**
 * proposal-runtime-types #sec-type-annotations: "the ELEMENT TYPE of a rest is
 * the [[Element]] of an ~array~ type and the union of the [[Type]] fields of a
 * ~tuple~ type's elements". A rest's own [[Type]] is the type of what it
 * COLLECTS, so converting a position against it compared one value to the whole
 * collection.
 */
function restElementType(collected: TypeRecord): TypeRecord {
  if (collected.Kind === 'array') {
    return collected.Element;
  }
  if (collected.Kind === 'tuple') {
    const members = collected.Elements.map((e) => e.Type);
    return members.length === 1
      ? members[0]!
      : CanonicalizeType({ Kind: 'union', Members: members } as TypeRecord);
  }
  return collected;
}

/**
 * The constructor a class type's record names: its [[Constructor]], or, for a
 * record resolved before its class was evaluated, the class that its scope has
 * for the declaration. A type alias of an application, `type B8 = Box.<uint8>`,
 * is resolved where it is declared, and its record carried no constructor, so
 * `{ v: 1 } := B8` converted nothing while `{ v: 1 } := Box.<uint8>` filled a
 * `Box.<uint8>`. A type that names a class by its declaration alone has none.
 */
export function ClassRecordConstructor(t: TypeRecord): Value | undefined {
  if (t.Kind !== 'nominal') return undefined;
  const own = (t as unknown as { Constructor?: Value }).Constructor;
  if (own) return own;
  const declaration = (t as unknown as { Declaration?: { type?: string } }).Declaration;
  if (declaration?.type !== 'ClassDeclaration' && declaration?.type !== 'ClassExpression' || t.ByDeclaration) return undefined;
  const family = t.DeclarationIdentity ? ClassFamilyConstructorOf(t.DeclarationIdentity)
    : LexicalClassFamily(declaration as ParseNode, surroundingAgent.runningExecutionContext.LexicalEnvironment);
  if (family || IsRepeatedClass(declaration as ParseNode)) return family;
  const evaluated = classConstructorOfNode.get(declaration);
  return evaluated ? ClassFamilyOf(evaluated) : undefined;
}

/** Both target-side conversion forms belong to the target's specialization. */
export function* ConversionTargetConstructor(t: TypeRecord): PlainEvaluator<Value | undefined> {
  if (t.Kind !== 'nominal') {
    return undefined;
  }
  let ctor = ClassRecordConstructor(t);
  if (!ctor || !IsConstructor(ctor)) {
    return undefined;
  }
  // proposal-runtime-types: the converting constructor is
  // the TARGET's. An annotation record for `Box.<uint8>` carries the
  // declaration's constructor, and constructing through THAT built a `Box` of
  // whatever arrived - a `Box.<uint16>`, a String - and called it the
  // conversion, which is how a value of one instantiation reached a binding
  // of another by being copied into a fresh unchecked instance. A generic
  // declaration has no converting constructor of its own; its specialization
  // at the target's arguments does, and its parameter `v: uint8` decides what
  // converts. A bare generic target names no specialization and converts
  // nothing.
  if (GenericClassDeclarationOf(ctor) !== undefined) {
    const args = (t as unknown as { Arguments?: readonly (TypeRecord | number)[] }).Arguments ?? [];
    if (args.length === 0) {
      return undefined;
    }
    const specialized = Q(yield* MaterializeSpecialization((t as unknown as { Declaration: ParseNode.ClassDeclaration }).Declaration, args, ctor));
    if (specialized === undefined || !IsConstructor(specialized)) {
      return undefined;
    }
    ctor = specialized;
  }
  return ctor;
}

// The input of a declared conversion can have source digits (typed JSON).
// Keep these on this invocation only. Neither object identity, a later call
// with the same argument nor an ordinary property read confers that source.
export interface ConversionSource {
  readonly value: Value;
  member(key: string | number): ConversionSource | undefined;
  integer(type: TypeRecord): ValueEvaluator;
  integerMember(members: readonly TypeRecord[]): TypedNumberValue | undefined;
}
const conversionSources = new WeakMap<Arguments, ConversionSource>();

function conversionArguments(value: Value, source?: ConversionSource): Arguments {
  const args = [value];
  if (source) conversionSources.set(args, source);
  return args;
}

/** sec-user-defined-conversions, form 1. */
function* ConstructThroughConvertingConstructor(value: Value, t: TypeRecord, source?: ConversionSource): PlainEvaluator<Value | undefined> {
  const ctor = Q(yield* ConversionTargetConstructor(t));
  if (ctor === undefined) {
    return undefined;
  }
  // One parameter EXACTLY: the clause says a constructor "taking one parameter",
  // and a constructor of two is reached through target-typed construction.
  const fn = ctor as unknown as { FormalParameters?: readonly unknown[] };
  if ((fn.FormalParameters?.length ?? -1) !== 1) {
    return undefined;
  }
  return Q(yield* Construct(ctor as never, conversionArguments(value, source)));
}

/**
 * sec-user-defined-conversions, form 2. Keyed by the target's display, which
 * ClassDefinitionEvaluation derives the same way from the declaration's type
 * node, so both sides agree without sharing a record.
 */
/**
 * sec-user-defined-conversions, form 3: `operator T(value: S)` declared on the
 * TARGET, "the form a type declares when its constructor is already spoken for".
 * Reached from the target's prototype rather than the source value's, because
 * that is where the declaration lives.
 */
function* ConvertThroughInboundOperator(value: Value, t: TypeRecord, source?: ConversionSource): PlainEvaluator<Value | undefined> {
  if (t.Kind !== 'nominal') {
    return undefined;
  }
  // A nominal's [[Constructor]] is absent for a type with no class behind it -
  // an intrinsic interface such as `ClassMetadata` - and `Get` asserts on a
  // non-object, so the guard is the object test and not merely presence.
  const ctor = Q(yield* ConversionTargetConstructor(t));
  if (!(ctor instanceof ObjectValue)) {
    return undefined;
  }
  const proto = Q(yield* Get(ctor, Value('prototype')));
  if (!(proto instanceof ObjectValue)) {
    return undefined;
  }
  // The table directly, not LookupClassOperator: that walks from a VALUE's
  // prototype, so handing it the prototype itself would start one link too high
  // and miss the class that declares the conversion.
  const fn = classOperatorTables.get(proto as object)?.get('convert-from');
  if (!fn || !IsCallable(fn)) {
    return undefined;
  }
  return Q(yield* Call(fn, Value.undefined, conversionArguments(value, source)));
}

function* ConvertThroughDeclaredOperator(value: Value, t: TypeRecord): PlainEvaluator<Value | undefined> {
  const fn = LookupClassOperator(value, `convert ${displayType(t)}`);
  if (!fn || !IsCallable(fn)) {
    return undefined;
  }
  return Q(yield* Call(fn, value, []));
}

const BOUNDARY_NUMERIC_TARGETS = new Set(['int', 'uint', 'bigint', 'float16', 'float32', 'float64', 'float128', 'number',
  'decimal32', 'decimal64', 'decimal128', 'rational', 'complex']);
const isBoundaryNumericTarget = (name: string) => BOUNDARY_NUMERIC_TARGETS.has(name);
const isBoundaryFamilyTarget = (name: string) => name === 'decimal32' || name === 'decimal64' || name === 'decimal128' || name === 'rational' || name === 'complex';
const isBoundaryNumericSource = (v: Value) => v instanceof NumberValue || v instanceof BigIntValue || isTypedNumber(v)
  || isDecimalObject(v) || isRationalObject(v) || isFloat128Object(v) || isComplexObject(v);

/**
 * The numeric step of #sec-requiretype for a value at a numeric type: the explicit
 * conversion, refused where it would wrap or truncate an integer, overflow a
 * float to an infinity, or lose NaN or an infinity - judged on the exact values
 * of the source and the result, the same exact values `==` compares. A real
 * lifts into a complex and is judged as the complex it becomes; no conversion
 * takes a complex to a real.
 */
function* BoundaryNumericConvert(value: Value, t: TypeRecord & { Kind: 'primitive' }): ValueEvaluator {
  if (primitiveMembership(value, t.Name, t.Arguments)) {
    return value;
  }
  if (isComplexObject(value) && t.Name !== 'complex') {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  const converted = Q(yield* ConvertValue(value, t));
  let source = exactNumericValue(value);
  if (t.Name === 'complex' && source && source.kind !== 'complex') {
    source = { kind: 'complex', re: source, im: { kind: 'finite', n: 0n, d: 1n } };
  }
  const result = exactNumericValue(converted);
  if (source && result) {
    const refuse = () => Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)));
    if (t.Name === 'int' || t.Name === 'uint' || t.Name === 'bigint') {
      if (source.kind !== 'finite' || !exactNumericEquals(source, result)) {
        return refuse();
      }
    } else if (source.kind === 'complex' && result.kind === 'complex') {
      if ((source.re.kind === 'finite' && result.re.kind === 'infinity') || (source.im.kind === 'finite' && result.im.kind === 'infinity')) {
        return refuse();
      }
    } else if (source.kind === 'finite' && result.kind === 'infinity') {
      return refuse();
    }
  }
  return converted;
}

export function* CheckedConvertValue(value: Value, t: TypeRecord, sequenceObservation?: SequenceObservation, choices?: ConstructionSelections, observations?: StructuralValueObservations, source?: ConversionSource): ValueEvaluator {
  if (value instanceof ObjectValue) observations ??= new Map();
  t = PreferredConstructionAlternative(value, t, choices) ?? t;
  if (source && !SameValue(value, source.value)) source = undefined;
  if (source && value instanceof NumberValue && t.Kind === 'primitive' && isIntegerTypeName(t.Name)) {
    return Q(yield* source.integer(t));
  }
  return yield* FinishConversion(value, t, 'checked', observations,
    CheckedConvertValueUnbacked(value, t, sequenceObservation, choices, undefined, observations, source));
}

/** The type that a refinement refines at its innermost base, or the type itself for any other (#sec-where-clauses). */
export function RefinedType(t: TypeRecord): TypeRecord {
  let refined = t;
  while (refined.Kind === 'parameterized' && Object.hasOwn(refined.Metadata, 'where')) refined = refined.Base;
  return refined;
}

/** The value whose predicates each refinement in progress is evaluating. */
const refinedConversionsInProgress = new Map<TypeRecord, Value>();
/** Check the predicates of a refinement for a value of the type it refines. The check converts once more, which is then no second entry. */
function* RequireRefined(value: Value, t: TypeRecord, choices?: ConstructionSelections, observations?: StructuralValueObservations): ValueEvaluator {
  const outer = refinedConversionsInProgress.get(t);
  refinedConversionsInProgress.set(t, value);
  try {
    return Q(yield* RequireType(value, t, undefined, choices, observations));
  } finally {
    if (outer) refinedConversionsInProgress.set(t, outer);
    else refinedConversionsInProgress.delete(t);
  }
}
const entersRefinement = (value: Value, t: TypeRecord): boolean => {
  const checked = refinedConversionsInProgress.get(t);
  return !checked || !SameValue(checked, value);
};
function* CheckedConvertValueUnbacked(value: Value, t: TypeRecord, sequenceObservation?: SequenceObservation,
  choices?: ConstructionSelections, objectMemberConversion?: ElementConversion, observations?: StructuralValueObservations, source?: ConversionSource): ValueEvaluator {
  const convertChecked = (value: Value, target: TypeRecord, observed?: SequenceObservation): ValueEvaluator =>
    CheckedConvertValue(value, target, observed, choices, observations, source);
  // Composite members are receiving boundaries in their own right, including
  // the carried-numeric and value-class guards before checked conversion.
  const requireMember = objectMemberConversion
    ?? ((member: Value, target: TypeRecord, key?: string | number, child?: SequenceObservation): ValueEvaluator =>
      RequireType(member, target, child, choices, observations, key === undefined ? undefined : source?.member(key)));
  value = Q(yield* MaterializeGenericCallable(value, t));
  // #sec-where-clauses: a value enters a refinement at the innermost type it
  // refines, converted to that type before a predicate reads it, as the number
  // of `(5 := P)` for `type P = uint8 where this > 2` is. The members of an
  // object are converted as its membership is judged.
  const refined = RefinedType(t);
  if (refined !== t && entersRefinement(value, t)
      && (refined.Kind === 'primitive' ? !(value instanceof ObjectValue) : ['union', 'array', 'tuple'].includes(refined.Kind))) {
    return Q(yield* RequireRefined(Q(yield* convertChecked(value, refined, sequenceObservation)), t, choices, observations));
  }
  if (t.Kind === 'nominal') {
    const refined = t as unknown as { Declaration?: { type?: string, WhereClauses?: readonly unknown[] | null }, Structure?: TypeRecord };
    if (refined.Declaration?.type === 'TypeAliasDeclaration' && (refined.Declaration.WhereClauses?.length ?? 0) > 0
        && refined.Structure?.Kind === 'primitive' && !(value instanceof ObjectValue) && entersRefinement(value, t)) {
      return Q(yield* RequireRefined(Q(yield* convertChecked(value, refined.Structure)), t, choices, observations));
    }
  }
  // Nominal conversion selection follows membership and considers the
  // target's constructor before the source and inbound declarations. Other
  // target families retain their existing conversion path.
  if (t.Kind !== 'nominal') {
    const declared = Q(yield* ConvertThroughDeclaredOperator(value, t));
    if (declared !== undefined) return declared;
  }
  // #sec-the-boundary-check: a numeric value at a numeric type through the boundary converts by its
  // conversion row, as #sec-requiretype specifies, refused where the conversion
  // would wrap, truncate toward zero, round a finite value to an infinity, or lose
  // NaN or an infinity. Routed here for the families that refused it outright or
  // lost a value silently - a decimal, a rational or a complex on either side;
  // the integers and floats already convert so.
  //
  // A real at a complex type lifts, as `complex(x)` does: #sec-complex-numbers
  // keeps a real VALUE from converting on its own in arithmetic, "which is the
  // rule that holds between any two numeric types here" - and between any two
  // numeric types the boundary converts. A complex has no conversion to a real.
  if (surroundingAgent.feature('runtime-types') && t.Kind === 'primitive' && isBoundaryNumericTarget(t.Name)
      && isBoundaryNumericSource(value)
      && (isDecimalObject(value) || isRationalObject(value) || isComplexObject(value) || isBoundaryFamilyTarget(t.Name)
        // ConvertValue rounds the exact integer once, including at float128.
        || (value instanceof BigIntValue && isFloatTypeName(t.Name)))) {
    return Q(yield* BoundaryNumericConvert(value, t));
  }
  // proposal-runtime-types #sec-threading-shared-modifier: "The modifier is
  // therefore not observable in the value; it is observable in where the value is
  // kept and in what may be assumed about it between two reads." So a boundary
  // enforcing `shared T` enforces T: publishing a value into shared storage is
  // the same check and the SAME CONVERSION as storing it in unmarked storage of
  // that type, and a value read back out is a value of T.
  //
  // The unwrap belongs here rather than in RequireType because this is the
  // operation every enforcement path reaches, and because the conversion is the
  // part that matters: without it a `shared uint32` annotation fell through to
  // the final membership step with a plain Number in hand, and a plain Number is
  // not a MEMBER of uint32 - it converts to one. So `let a: shared uint32 = 5`
  // was rejected while `let a: uint32 = 5` was accepted, which no rule of the
  // clause asks for.
  if (t.Kind === 'shared') {
    return Q(yield* convertChecked(value, t.Target));
  }
  // #sec-literal-propagation, reaching one layer further in: a bare numeric
  // literal at a ~literal~ position whose [[Base]] is a numeric value type is
  // CONVERTED AT THAT BASE before membership is asked.
  //
  // #sec-literal-types gives such a type - "a literal type over another numeric
  // type, the `uint8` 3 as a type" - a [[Value]] that is a value OF the base,
  // and #sec-isoftype decides a ~literal~ by SameValue against it. A plain
  // Number is never SameValue with a `uint8` 3, so no literal a program could
  // write satisfied such a type: it was nameable and not fillable, and only a
  // cast reached it.
  //
  // This is the reasoning the `shared` arm above gives for its own unwrap - "a
  // plain Number is not a MEMBER of uint32 - it converts to one" - applied at
  // the other refinement of a numeric type.
  //
  // The reach is ONE LAYER and deliberately so. A literal whose base is `number`
  // is untouched, its [[Value]] already being a plain Number, and nothing here
  // gives a literal a base it was not constructed with: `{ a: uint32 } & { a: 5 }`
  // stays empty, because the type `5` still has base `number`
  // (#sec-literal-types, "the base of a numeric literal is `number` however the
  // literal will be used").
  if (t.Kind === 'literal' && t.Base !== undefined && t.Base.Kind === 'primitive'
      && (isIntegerTypeName(t.Base.Name) || isFloatTypeName(t.Base.Name))
      && value instanceof NumberValue && !isTypedNumber(value)) {
    // The conversion is the BASE's, so a literal the base cannot represent is
    // refused by the base's own range rule rather than by one stated here.
    const atBase = Q(yield* convertChecked(value, t.Base));
    const ok = Q(yield* IsOfType(atBase, t));
    if (ok) {
      return atBase;
    }
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  // proposal-runtime-types #sec-vector-lanes: "`vector.<T, N>` declares a cast
  // operator from T, so a value of the lane type converts to a vector by
  // filling every lane with it." The broadcast is one of the user-defined casts
  // rather than a rule of its own, which is why it is answered here and not in
  // the subtype relation - a `float32` is not a `float32x4`, it converts to one.
  //
  // The refusal the clause states follows from the same rule: a value whose
  // type is not the lane type does not convert, so a `float32` reaches
  // `float32x4` and not `float64x2`, and a design wanting the second casts to
  // `float64` first.
  // proposal-runtime-types #sec-vector-comparisons: the WIDE MASK. The clause
  // gives a comparison three result forms chosen by the expected type, and
  // names the wide mask as "a vector of the boolean type of the same width as
  // the compared element, so a `float32x4` comparison yields a `boolean32x4` of
  // lanes all-set or all-clear".
  //
  // A compact mask converts to it: each lane becomes a bit vector of the target
  // width, all-set where the bit was 1. This is the CONVERSION half of the
  // clause's rule - the selection half needs return-type overloading, which
  // this engine does not have - so an annotated binding reaches the wide mask
  // while an unannotated expression still yields the compact one.
  {
    const widened = Q(yield* WidenCompactMask(value, t));
    if (widened !== undefined) return widened;
  }
  // The reverse of the bit-vector conversion: "a value of the vector type
  // converted to an integer type gives the integer whose bit i is lane i"
  // (#sec-vector-lanes). Stated in each direction by the clause and needed in
  // each, since a bit vector is a bitfield a program reads back as a number.
  if (value.type === 'Vector' && t.Kind === 'primitive' && t.Name !== 'vector') {
    const integer = BitVectorInteger(value);
    if (integer !== undefined) {
      return Q(yield* convertChecked(integer, t));
    }
  }
  if (t.Kind === 'primitive' && t.Name === 'vector' && t.Arguments.length === 2) {
    const laneType = t.Arguments[0] as TypeRecord;
    const laneCount = t.Arguments[1];
    // proposal-runtime-types #sec-vector-lanes: the bit-vector conversion.
    // "Lane i of a `vector.<uint.<1>, N>` is bit i of an N-bit integer, counting
    // from the least significant", and the conversion is that correspondence
    // read in each direction. An integer converted to the vector gives the
    // vector whose lane i is bit i of the value.
    //
    // It is answered before the broadcast because it is the more specific rule:
    // a `uint.<1>` IS a lane type, so `boolean8 = 2` would otherwise broadcast
    // 2 into every lane rather than reading its bits - and 2 is not even a
    // value of `uint.<1>`, so it would then be refused.
    if (typeof laneCount === 'number' && value.type !== 'Vector' && isBitLaneType(laneType)) {
      const exact = ExactIntegerOf(value);
      if (exact !== undefined && exact >= 0n) {
        const lanes: Value[] = [];
        for (let i = 0; i < laneCount; i += 1) {
          // eslint-disable-next-line no-bitwise
          lanes.push(Q(yield* convertChecked(Value(Number((exact >> BigInt(i)) & 1n)), laneType)) as Value);
        }
        return new VectorValue(lanes, t);
      }
    }
    if (typeof laneCount === 'number' && value.type !== 'Vector') {
      // The lane value is CONVERTED, not merely tested. A plain Number is not a
      // member of `float32` - it becomes one - so testing membership here left
      // the branch un-taken, the conversion fell through to the general rule,
      // and that asked to convert to the vector type again: the loop.
      //
      // Converting once and reusing the result also gives the broadcast its
      // meaning, since every lane must hold the same value of the lane type
      // rather than N separately-converted copies.
      const lane = Q(yield* convertChecked(value, laneType));
      const lanes: Value[] = [];
      for (let i = 0; i < laneCount; i += 1) {
        lanes.push(lane);
      }
      return new VectorValue(lanes, t);
    }
  }
  // The crossing between two parameterizations gates and scales here exactly as
  // at the cast: the checked rule differs from ConvertValue only in what a
  // LOSSY numeric conversion does, and a crossing is a conversion, not a loss.
  const carried = isBoundaryNumericSource(value) ? RuntimeTypeOf(value) : undefined;
  if (carried?.Kind === 'parameterized') {
    if (t.Kind === 'parameterized' && SameType(carried.Base, t.Base) && !SameType(carried, t)) {
      return Q(yield* ConvertParameterization(value, carried, t));
    }
    if (t.Kind === 'parameterized' && SameType(carried, t)) {
      // Already at the target, so there is nothing to cross. ConvertParameterization
      // reaches the same answer the long way - every meta type's `subtype` holds
      // of a portion and itself, so each "admits the crossing, and requires
      // nothing of the value" - but falling through to the cast branch below
      // would APPLY the cast operator a second time to a value that has already
      // crossed. Harmless for the identity body the design writes and not for a
      // body that computes, and the crossing model made it
      // reachable: a default now arrives at its annotation already stamped.
      return value;
    }
    if (t.Kind !== 'parameterized' && SameType(carried.Base, t)) {
      // A bare annotation accepts every parameterization; it is not an
      // explicit request to erase the value's runtime metadata.
      return value;
    }
  }
  // #sec-primitive-operator-blocks: a BARE value reaching a parameterization
  // crosses through an implicit cast where the primitive declares one. This is
  // ConvertParameterization's second arm from the outside - the value carries
  // nothing of the meta types the target constrains, and the cast supplies what
  // it lacks - and "its absence is why such a boundary is otherwise a type
  // error". Tried before the membership test, since a bare value that already
  // satisfies the target needs no cast and one that does not would otherwise be
  // refused here.
  if (surroundingAgent.feature('runtime-types') && t.Kind === 'parameterized') {
    const cast = Q(yield* ApplyImplicitCast(value, t));
    if (cast !== undefined) {
      // The cast's result crosses the boundary as any other value does, so a
      // `validate` hook still runs over it: a cast is a way IN, not a way past.
      return Q(yield* RequireTypeAfterCast(cast, t));
    }
  }
  // proposal-runtime-types #sec-array-and-tuple-types: a tuple whose trailing
  // positions carry defaults admits a SHORTER value, so membership calls such a
  // value already of the type - and returning it unchanged would skip filling
  // the defaults it was admitted without. The conversion below is what supplies
  // them, so the shortcut steps aside for exactly that case.
  //
  // Only HERE, in the converting operation. RequireType checks and never
  // converts, so the same guard there sent a value it should have accepted down
  // a path that rebuilds one - which is what 481 failing tests were saying.
  sequenceObservation ??= (t.Kind === 'array' || t.Kind === 'tuple' || HasCompletedSequence(t)) && value instanceof ObjectValue
    ? { object: value, elements: new Map() } : undefined;
  let shortOfADefault = false;
  if (t.Kind === 'tuple' && t.Elements.some((e) => e.Initial !== 'none')
      // Supported domains use retained construction evidence below.
      && !TupleStorageShapeOf(t)
      && value instanceof ObjectValue && Q(IsArray(value)) === Value.true) {
    const lengthNow = Q(yield* SequenceConversionLength(value, sequenceObservation));
    shortOfADefault = lengthNow < t.Elements.length;
  }
  // The same adoption as at the other boundary above, and for the same reason:
  // membership on a collection specialization compares the type arguments
  // against the stamp, so an unstamped collection has to acquire the
  // target's arguments BEFORE it is asked whether it has them. This is the
  // annotation path - `let m: Map.<string, uint8> = new Map()` - and it is the
  // one a program actually writes; the site above is reached by a different
  // caller, and patching only one of the two left every annotation refused.
  if (t.Kind === 'nominal' && t.Arguments.length > 0 && value instanceof ObjectValue
      && COLLECTION_LIBRARY_NAMES.has(t.LibraryName ?? '')
      && (value as { TypedCollection?: readonly unknown[] }).TypedCollection === undefined) {
    const bare = { ...t, Arguments: [] } as unknown as TypeRecord;
    if (Q(yield* IsOfType(value, bare))) {
      Q(yield* StampTypedCollection(value, t.Arguments));
    }
  }
  const storage: StructuralStorageAdmission[] = [];
  const selection: UnionMemberAdmission = {};
  const already = shortOfADefault ? false : Q(yield* IsOfType(value, t, storage, selection, sequenceObservation, choices, observations));
  if (already) {
    // A frozen tuple never acquires defaults or writable backing storage.
    if (t.Kind === 'tuple' && IsComposite(value)) return value;
    if (selection.construction) value = Q(yield* CompleteTupleDefaultConstruction([selection.construction], observations));
    else if (selection.member) value = Q(yield* MaterializeGenericCallable(value, selection.member));
    Q(yield* CompleteStructuralAdmission(storage, observations));
    // Stable tuple domains are acquired with the retained admission, including
    // nested and union-selected tuples. Preserve existing backing for every
    // view. General rest storage retains its separate legacy path.
    if (t.Kind === 'tuple' && !TupleStorageShapeOf(t) && value instanceof ObjectValue
        && (value as { TypedElement?: unknown }).TypedElement === undefined
        && (value as { TypedTuple?: unknown }).TypedTuple === undefined && Q(IsArray(value)) === Value.true) {
      const rest = t.Elements.find((e) => e.Rest);
      storageChanged(value);
      (value as { TypedTuple?: TupleStorageShape }).TypedTuple = {
        Positions: t.Elements.filter((e) => !e.Rest).map((e) => e.Type),
        Rest: rest !== undefined ? restElementType(rest.Type) : undefined,
      };
    }
    // A typed COLLECTION needs the same stamp for the same reason, and needs it
    // more: an array acquires its element type from the conversion that builds
    // it, but `new Set()` is a CONSTRUCTION rather than a conversion, so
    // nothing ever gave a `Set.<uint8>` its type. Its membership test is the
    // prototype chain, which any Set passes, so this shortcut returned it
    // unstamped and every method went unchecked - `s.add(300)` was accepted and
    // stored a plain Number.
    if (t.Kind === 'nominal' && t.Arguments.length > 0 && value instanceof ObjectValue
        && (t.LibraryName === 'Set' || t.LibraryName === 'Map'
          || t.LibraryName === 'WeakSet' || t.LibraryName === 'WeakMap')) {
      Q(yield* StampTypedCollection(value, t.Arguments));
    }
    // #value-type-class: "assigning one copies it". The value already satisfies
    // the type, and for a value type that is exactly when the copy is taken -
    // a boundary is "where a value acquires a type it did not have", and a
    // value type acquiring its type IS the copy. See CopyValueTypeInstance for
    // why this is the right set of sites and what it does not cover.
    if (value instanceof ObjectValue && IsValueTypeClass(t)) {
      const from = RuntimeTypeOf(value);
      const widening = from !== undefined && SubclassAddsStorageOver(from, t);
      return Q(yield* CopyValueTypeInstance(value, t, widening));
    }
    // #sec-value-type-copying: a position of a tuple type holds a tuple OF
    // that type. A tuple of value types is a value, laid out as the positions
    // it carries, and it belongs to a wider tuple type only in the way a
    // subclass belongs to its base: it can be read as one, and it does not
    // fit where one is stored. Admitted, the copy kept its own positions -
    // `const w: [uint8 | string] = a` bound a `[uint8]`, and `w[0] = "s"`
    // threw on a tuple nothing else held. The checker refuses it where it
    // sees the two types; this is the same refusal for a value that arrives
    // through `any`. The widening is written: `[...a]`, or `a := T`.
    if (value instanceof ObjectValue && t.Kind === 'tuple') {
      const held = ValueAggregateOf(value);
      if (held !== undefined) {
        // The positions as the storage has them, a run of fixed extent
        // written out. A shape with no one length is not judged.
        const shape = (value as { TypedTuple?: TupleStorageShape }).TypedTuple;
        const positions = shape === undefined ? undefined : TupleFixedPositions(shape);
        if (!('Positions' in held) || (positions !== undefined && !TuplePositionsAre(positions, t))) {
          return Throw.TypeError('$1 is not assignable to $2; use a spread to copy it', value, Value(displayType(t)));
        }
      }
    }
    // #sec-value-type-copying: a fixed-length array of a value type and a tuple
    // of value types are value types, so a boundary at one copies as a
    // boundary at a value type class does.
    if (value instanceof ObjectValue && (t.Kind === 'array' || t.Kind === 'tuple') && IsValueType(t)
        && ValueAggregateOf(value) !== undefined) {
      return Q(yield* CopyValueClassInstance(value));
    }
    // A bare BigInt admitted at an explicit default requirement stays bare.
    // Its carrier helper is also used by explicit brand construction, which
    // must not turn this ordinary admission into that construction boundary.
    if (value instanceof BigIntValue && t.Kind === 'parameterized'
        && !GoverningMetaTypes(t.Metadata).types.some((m) => MetaTypeGoverns(t.Metadata, m, t.Base))) {
      return value;
    }
    // proposal-runtime-types (Capability B): even when the value already
    // satisfies the type, a literal string type is carried on the value.
    return carryStringType(value, t);
  }
  if (t.Kind === 'union') {
    // Membership has already had priority. The retained decimal can fit
    // an integer even when its Number projection is outside that width.
    if (source && value instanceof NumberValue) {
      const exact = source.integerMember(t.Members);
      if (exact) return exact;
    }
    return yield* ConvertValueToUnion(value, t, convertChecked, observations, HasCompletedSequence(t) ? sequenceObservation : undefined);
  }
  // sec-type-membership: "A value belongs to an intersection if it belongs to
  // EVERY member" - the opposite quantifier to the union above, which is why the
  // two cannot share a loop.
  //
  // There was no branch at all, so an intersection record fell past every case to
  // the terminal refusal below and NO value could satisfy one:
  // `type C = A & B; let c: C = { a: 1, b: 2 }` was a TypeError.
  //
  // Threading the result through each member is safe because conversion to an
  // object type coerces IN PLACE and returns the same object - measured:
  // `let x: A = raw` gives `x === raw` with `x.a` now a `uint8`. So each member
  // contributes its own coercion and the value's identity is preserved, which is
  // what an intersection of object types should mean. A member that refuses
  // makes the whole intersection refuse, carrying that member's error rather
  // than a generic one, since it says which half was not satisfied.
  if (t.Kind === 'intersection') {
    let current = value;
    for (const m of t.Members) {
      // Q would propagate the MEMBER's own error, which names the member and
      // not the intersection it came from - so `A & B` reported only that the
      // value did not fit `B`, leaving the reader to work out where `B` came
      // from. The loop knows which member rejected, so it says both.
      const attempt = EnsureCompletion(yield* convertChecked(current, m));
      if (attempt.Type !== 'normal') {
        return Throw.TypeError(
          '$1 is not assignable to $2: it does not satisfy $3',
          value,
          Value(displayType(t)),
          Value(displayType(m)),
        );
      }
      current = attempt.Value;
    }
    return current;
  }
  if (t.Kind === 'primitive') {
    switch (t.Name) {
      // proposal-runtime-types #sec-binary-floating-point-types: every binary64
      // value is exactly a binary128 value - the format is strictly wider in
      // both significand and exponent - so a Number crosses this boundary
      // WITHOUT ROUNDING, and a float128 arriving at its own type is already
      // one. What rounds is the other direction.
      case 'float128': {
        if (isFloat128Object(value)) {
          return value;
        }
        if (value instanceof NumberValue) {
          // numberValue() rather than R(): R answers the MATHEMATICAL value, in
          // which negative zero does not exist - it maps -0 to 0 deliberately.
          // IEEE 754 distinguishes the two zeroes and so does SameValue, so a
          // format that reads its input through R cannot represent one of its
          // own values.
          return Float128FromNumber(value.numberValue(), surroundingAgent.currentRealmRecord); // eslint-disable-line @engine262/mathematical-value -- the stored payload is the Number, and R would normalize a negative zero away
        }
        if (isTypedNumber(value)) {
          return Float128FromTypedNumber(value);
        }
        return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
      }
      case 'string':
        // Split by source rather than by primitiveness: a Number, a BigInt, and a
        // Boolean each have one canonical text and lose nothing, while *undefined*,
        // *null*, an object, and a Symbol have only a diagnostic text and produce
        // the classic silent failures. A program that wants those writes String(v).
        if (!isStringConversionSource(value)) {
          return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
        return Q(yield* ToString(value));
      case 'number':
        // A BigInt into `number` rounds to the nearest double, exactly as it does
        // into `float64`, and is refused only where it would overflow to an
        // infinity - #sec-requiretype's exception names a rounding "to an
        // infinity", not every rounding. `number` and `float64` are one
        // double-precision type; a BigInt was refused for the first and
        // accepted for the second. `ToNumber` cannot be used: it throws for a
        // BigInt by design, which is the operator rule and not this boundary.
        if (value instanceof BigIntValue) {
          const rounded = Number(R(value) as bigint);
          if (!Number.isFinite(rounded)) {
            return Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)));
          }
          return Value(rounded);
        }
        if (!isNumberConversionSource(value)) {
          return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
        return Q(yield* ToNumber(value));
      case 'boolean':
        if (!isBooleanConversionSource(value)) {
          return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
        return ToBoolean(value);
      case 'bigint': {
        // The other direction of the same rule: an integer type's values ARE
        // mathematical integers, so every one of them is a BigInt exactly, and
        // #sec-requiretype converts between two numeric types. A wide type
        // carries its value as a BigInt already; a narrow one carries a Number
        // that is an integer by construction.
        if (isTypedNumber(value)) {
          const record = value.TypeRecord as TypeRecord;
          if (record.Kind === 'primitive' && isIntegerTypeName(record.Name)) {
            return Value(value.bigintValue()); // eslint-disable-line @engine262/mathematical-value -- R asserts instanceof NumberValue, which a typed number is not
          }
          // A typed FLOAT converts where it holds an integer, as a Number does
          // below and as a float converts into a sized integer: `float32` 5.0
          // into `int32` is 5, and was refused into `bigint` alone. A fraction,
          // NaN or an infinity would truncate or has no integer, so it is a
          // RangeError - the conversion exists and this value does not survive
          // it - rather than the TypeError it was.
          if (record.Kind === 'primitive' && isFloatTypeName(record.Name)) {
            // The MATHEMATICAL value, since the question is whether it is an
            // integer and what integer it is - a signed zero is immaterial
            // there, unlike a stored payload, which keeps its sign.
            const f = R(Q(yield* ToNumber(value))) as number;
            if (!Number.isInteger(f)) {
              return Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)));
            }
            return Value(BigInt(f));
          }
        }
        // An integer-valued RATIONAL converts, as it does into a sized integer;
        // a rational with a fractional part would truncate, so it is refused.
        if (isRationalObject(value)) {
          const rn = (value as unknown as { RationalNumerator: bigint }).RationalNumerator;
          const rd = (value as unknown as { RationalDenominator: bigint }).RationalDenominator;
          if (rn % rd !== 0n) {
            return Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)));
          }
          return Value(rn / rd);
        }
        // The checked rule for the same source: exact where the Number is an
        // integer, a RangeError where it is not, since a BigInt has no
        // fraction to round into.
        if (value instanceof NumberValue) {
          const bn = R(value) as number;
          // Every finite integer-valued double is exactly one BigInt, so the
          // test is whether the Number IS an integer, not whether it is a SAFE
          // one. This refused beyond 2**53, reasoning that a Number there may
          // not be the integer the source wrote. That is true, but the loss
          // happened where the literal became a Number, before this boundary,
          // which receives a value and not source text: `uint64` accepts the
          // same Number here, and JavaScript's own `BigInt(2 ** 60)` answers it
          // exactly. The one boundary where the digits ARE available - JSON -
          // refuses for both types, and keeps doing so.
          if (!Number.isInteger(bn)) {
            return Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)));
          }
          return Value(BigInt(bn));
        }
        break;
      }
      // A NUMBER converts to a rational by its exact value - a finite double IS a
      // dyadic rational - so nothing rounds.
      //
      // The NON-LITERAL path deliberately. A literal written in a rational
      // position never arrives here: the checker records its digits and
      // `NumericValue` builds 1/10 from them. A Number that was never in a
      // rational position is a double by then, so its exact value is right for it.
      case 'rational': {
        // The boundary runs the one conversion the call form and `:=` run. The
        // checked and explicit conversions can share it here because the row
        // loses nothing: a float, an integer or a `decimal` becomes its exact
        // value, or it is refused. This was a third copy that handled only a
        // plain Number and threw a TypeError for NaN - where #sec-requiretype
        // makes a numeric value that fails a numeric conversion "a question of
        // range: hence the RangeError", and the row names that error too.
        // A rational already of this width IS a value of the type. It fell to the
        // refusal below, which assumed every caller had asked membership first -
        // and a binding's boundary had not, so a `rational.<8>` value failed a
        // `rational.<8>` annotation. Another width is a different type: it does
        // not convert implicitly, and is refused below.
        if (isRationalObject(value)) {
          if (primitiveMembership(value, 'rational', t.Arguments)) {
            return value;
          }
          break;
        }
        // A `bigint` converts here too: the boundary runs the conversion the call
        // and `:=` run, and that conversion has a `bigint` row.
        if (!(value instanceof NumberValue) && !isTypedNumber(value) && !isDecimalObject(value) && !(value instanceof BigIntValue)) {
          break;
        }
        return ToRational(value, surroundingAgent.currentRealmRecord, t);
      }
      case 'uint':
      case 'int':
      case 'float16':
      case 'float32':
      case 'float64': {
        // #sec-requiretype separates the two ways a checked conversion fails, and
        // they are different errors. Step 2 applies only when the value is ITSELF
        // numeric: a conversion is available and the only question is one of
        // RANGE, so an unrepresentable value is a RangeError. Step 3 is everything
        // else, where there is no numeric conversion to attempt at all, and that
        // is a TypeError raised before any coercion is tried.
        //
        // Reaching for ToNumber first, as this once did, made the annotation a
        // coercion rather than a check: it accepted a string, a Boolean, *null*,
        // and any object with a `valueOf`, and at a float width it could not even
        // fail, so a missing field became a NaN that surfaced somewhere else.
        // A RATIONAL SOURCE. rational.md: "To a float: `float64(r)` is
        // `numerator / denominator` rounded to the nearest `float64`. This is
        // the lossy step, and it is visible. To an integer: `int64(r)`
        // truncates toward zero."
        //
        // Without it a rational converted to NOTHING - `float64(r)`, `int64(r)`
        // and every other numeric target refused it - so a program could compute
        // exactly and never get a value back out. The document names both
        // directions and only the inbound one existed.
        if (isRationalObject(value)) {
          const rn = (value as unknown as { RationalNumerator: bigint }).RationalNumerator;
          const rd = (value as unknown as { RationalDenominator: bigint }).RationalDenominator;
          if (isFloatTypeName(t.Name)) {
            // Rounded, and the rounding is the point: the step the document
            // calls lossy and visible.
            return new TypedNumberValue(wrapToType(Number(rn) / Number(rd), t), t);
          }
          // The row #sec-explicit-conversion gained, "the exact quotient truncated toward
          // zero, then modulo 2**M" - the bigint row's modulo, exactly, at any
          // width. It truncated and then REFUSED what did not fit, where every
          // sibling row to a fixed-width integer wraps.
          return Q(yield* ConvertValue(Value(rn / rd), t));
        }
        // A BigInt into a SIZED INTEGER converts where it is in range, as every
        // other integer does, and is a RangeError where it would wrap. It was a
        // TypeError outright: a BigInt is not an `isNumericConversionSource`,
        // so `5n` never reached `uint8` - and a union such as `uint8 | string`
        // then skipped its exact numeric member and stored `5n` as the string
        // "5", the textification #sec-selectunionmember exists to prevent.
        if (value instanceof BigIntValue && isIntegerTypeName(t.Name)) {
          const b = R(value) as bigint;
          if (!fitsNumericType(b, t.Name, t.Arguments)) {
            return Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)));
          }
          return new TypedNumberValue(wrapToType(b, t), t);
        }
        if (!isNumericConversionSource(value)) {
          if (value instanceof JSStringValue || value instanceof TypedStringValue) {
            return Throw.TypeError('a string is not a conversion source for $1; use its parse or tryParse', Value(displayType(t)));
          }
          return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
        const sourceIsNumeric = true;
        const n = Q(yield* ToNumber(value));
        const math = R(n) as number;
        // The range check asks a question about the mathematical value, where a
        // signed zero is immaterial; the payload keeps the Number as given.
        if (!fitsNumericType(math, t.Name, t.Arguments)) {
          return sourceIsNumeric
            ? Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)))
            : Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
        const payload = n.numberValue(); // eslint-disable-line @engine262/mathematical-value -- the stored payload is the Number, and R would normalize a negative zero away
        const converted = wrapToType(payload, t);
        // A float width rounds, and rounding a FINITE value to an infinity loses
        // the value rather than approximating it, which #sec-requiretype calls
        // unrepresentable. (This is the checked boundary; a Math function's
        // declared return applies float arithmetic's own rule and does overflow
        // to an infinity, which is the same checked-versus-cheap split the
        // operators have.)
        // A BigInt result is the exact value of a wide integer type and is
        // finite by construction; `Number.isFinite` answers *false* for one, so
        // testing it without this read a successful conversion as an overflow.
        if (typeof converted !== 'bigint' && Number.isFinite(math) && !Number.isFinite(converted)) {
          return sourceIsNumeric
            ? Throw.RangeError('$1 is not in the range of $2', value, Value(displayType(t)))
            : Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
        }
        return new TypedNumberValue(converted, t);
      }
      default:
        break;
    }
  }
  // An INTERFACE reaches here as a ~nominal~ whose [[Structure]] is the object
  // record, since its identity is its declaration and its shape is structural.
  // Both spell the same boundary, so both take the same conversion; without
  // this an interface-annotated binding failed where the equivalent object type
  // succeeded, which is a distinction neither the design nor the specification
  // draws.
  // A class's Structure supports type relations, not structural conversion.
  // Reading its fields here can invoke unrelated source getters or mutate the
  // source before its declared conversion is selected. As in IsOfType, class
  // identity goes through nominal admission; interfaces retain this shape path.
  // A refinement of an interface has the interface's shape
  // (#sec-where-clauses), as one of an object type has that type's.
  const isClassType = (type: TypeRecord) => type.Kind === 'nominal'
    && (type.Declaration.type === 'ClassDeclaration' || type.Declaration.type === 'ClassExpression');
  let resolvedShape: TypeRecord = t;
  for (;;) {
    if (resolvedShape.Kind === 'parameterized' && Object.hasOwn(resolvedShape.Metadata, 'where')) resolvedShape = resolvedShape.Base;
    else if (resolvedShape.Kind === 'nominal' && resolvedShape.Structure && !isClassType(resolvedShape)) {
      resolvedShape = SubstituteTypeArguments(resolvedShape.Structure, resolvedShape.Declaration, resolvedShape.Arguments);
    } else break;
  }
  const objectShape = resolvedShape.Kind === 'object' ? resolvedShape : null;
  if (objectShape !== null && value instanceof ObjectValue && Q(IsArray(value)) === Value.false) {
    // Membership already failed. A shared composite can never acquire
    // the missing contract by converting its properties in place.
    if (IsComposite(value)) return Throw.TypeError('a frozen composite is not assignable to $1', Value(displayType(t)));
    // proposal-runtime-types #table-check-sites: "a boundary is where a value
    // acquires a type it did not have". An object type's boundary TESTED
    // membership where it had to CONVERT, so a plain object never satisfied a
    // type with a value-type member - `let o: { x: uint8 } = { x: 5 }` threw,
    // because the literal's `5` is a Number and nothing made it a uint8, while
    // `{ x: number }` passed. That made object types with numeric members close
    // to unusable. It is the same shape at a second boundary: a conversion that
    // stops at the surface.
    //
    // CONVERTED IN PLACE, which is where this parts company with the array
    // arm above, and the reason is width subtyping. The array arm builds a new
    // array from indices 0..len-1, which is total: an array has nothing else.
    // An object may carry properties the type does not declare and legitimately
    // keeps them (`let o: { x: uint8 } = objWithMore`), so building a new object
    // from the declared members alone would DISCARD them. Converting in place
    // keeps the identity, the prototype, and the undeclared properties, and the
    // declared members become values of their declared types - which is what
    // the sentence above asks a boundary to do.
    for (const prop of objectShape.Properties) {
      const key = propertyKeyValue(prop.key);
      const has = Q(yield* HasProperty(value, key));
      if (has === Value.false) {
        if (prop.optional) {
          continue;
        }
        return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
      }
      const input = Q(yield* ObserveStructuralValue(value, key, observations));
      const current = input.value;
      const child = ElementSequenceObservation(sequenceObservation, prop.key, current, prop.type);
      const converted = Q(yield* requireMember(current, prop.type, key instanceof JSStringValue ? key.stringValue() : undefined, child));
      if (input.data && !OrdinaryDataObservationValid(input.data, key)) {
        return Throw.TypeError('structural data changed during member conversion');
      }
      if (converted !== current) {
        // CONVERTING IN
        // PLACE ASSUMES THE PROPERTY CAN BE WRITTEN, and nothing checked.
        //
        // The write faulted for any member that is not writable and holds a
        // value needing conversion - a frozen object, an accessor with no
        // setter, a `writable: false` descriptor - and the fault was
        // `Cannot set property "n" on [object Object]`: a property-assignment
        // error standing in for a type judgment, naming neither the type nor
        // the reason, and reaching the program at run time.
        //
        // Refusing is chosen over copying because the callee receives
        // the SAME object today - `f(o) === o` answers *true* - and undeclared
        // properties survive the crossing; a copy would break the first and
        // make sharing depend on the argument's property descriptors.
        //
        // `Set` with *false* answers whether the write SUCCEEDED rather than
        // throwing, so the refusal is decided by trying it on the value itself.
        // That is exact where a descriptor walk would not be: the property may
        // be inherited, and `Map.prototype.size` is an accessor two links up.
        const wrote = Q(yield* SetProperty(value, key, converted, Value.false));
        if (wrote === Value.false) {
          return Throw.TypeError(
            '$1 cannot be converted to $2 in place, because it is not writable',
            key,
            Value(displayType(prop.type)),
          );
        }
        Q(AdvanceStructuralValue(value, key, converted, observations));
      }
    }
    // A property the type admits through an INDEX SIGNATURE crosses the same
    // boundary as a declared one. #sec-literal-freshness speaks of a property
    // the expected type "neither declares nor admits through an index
    // signature", so an admitted one is as much a member of the shape as a
    // declared one - and it needs converting for the same reason the declared
    // ones do: the loop above stopped at the DECLARED members, so a literal
    // `{ x: 1, other: 2 }` at `{ x: uint8, [string]: uint8 }` left `other` a
    // plain Number and then failed the membership test that follows, refusing a
    // literal the clause admits.
    if (objectShape.IndexSignatures.length > 0) {
      const declared = new Set(objectShape.Properties.map((prop) => prop.key));
      for (const own of Q(yield* value.OwnPropertyKeys())) {
        const name = own instanceof JSStringValue ? own.stringValue() : own;
        if (declared.has(name)) continue;
        const target = propertyContract(objectShape, name)?.type;
        if (!target) continue;
        const desc = Q(yield* value.GetOwnProperty(own));
        if (!(desc instanceof Descriptor) || desc.Enumerable !== Value.true) continue;
        const input = Q(yield* ObserveStructuralValue(value, own, observations));
        const current = input.value;
        const child = ElementSequenceObservation(sequenceObservation, name, current, target);
        const converted = Q(yield* requireMember(current, target, typeof name === 'string' ? name : undefined, child));
        if (input.data && !OrdinaryDataObservationValid(input.data, own)) {
          return Throw.TypeError('indexed data changed during member conversion');
        }
        if (converted !== current) {
          // The same refusal as the declared-member loop above. A property
          // admitted through an INDEX SIGNATURE crosses the same boundary and
          // is converted the same way, so it fails the same way when it cannot
          // be written - and this write was left throwing `Cannot set property`
          // when the declared one was fixed.
          //
          // Found by writing the rule into the specification: stating that an
          // index-signature member "crosses by the same steps" made it a claim
          // to check, and it was not yet true.
          const wroteIx = Q(yield* SetProperty(value, own, converted, Value.false));
          if (wroteIx === Value.false) {
            return Throw.TypeError(
              '$1 cannot be converted to $2 in place, because it is not writable',
              own,
              Value(displayType(target)),
            );
          }
          Q(AdvanceStructuralValue(value, own, converted, observations));
        }
      }
    }
    // Membership can still reject a dependent predicate after member
    // conversion. Publish this object's contracts only after that succeeds.
    const checked = Q(yield* requireMembership(value, t, storage, undefined, observations));
    Q(yield* CompleteStructuralAdmission(storage, observations));
    return checked;
  }
  // proposal-runtime-types #sec-array-and-tuple-types: a plain array in a TUPLE
  // position converts POSITION-WISE, as one in an array position converts
  // element-wise. Only the array form converted, so a tuple of value types
  // could not be written from a literal at all - `const a: [uint8] = [1]` was
  // refused where `const a: [1].<uint8> = [1]` was accepted, and the design's
  // "a tuple of value types is itself a value type laid out contiguously" had
  // no way to be built.
  //
  // A boundary converts everywhere in this proposal except a `ref` binding,
  // which checks and never converts because converting a borrow would rewrite
  // the caller's storage. A tuple literal builds a NEW array, so there is no
  // aliased storage to protect and the array rule applies unchanged.
  if (t.Kind === 'tuple' && value instanceof ObjectValue && Q(IsArray(value)) === Value.true) {
    // Conversion is for an array that carries no types of its own. A tuple of
    // value types, or an array of fixed length of them, is a value of the
    // type it carries, and membership has just said that is not _t_: a
    // boundary checks such a value and does not rebuild it as another type
    // (#sec-issubtype, #sec-array-membership). The array arm below says the
    // same of an array that already has an element type. The conversion is
    // written: `[...a]`, or `a := T`.
    if (ValueAggregateOf(value) !== undefined) {
      return Throw.TypeError('$1 is not assignable to $2; use a spread to copy it', value, Value(displayType(t)));
    }
    return Q(yield* ConvertTupleElementwise(value, t, requireMember, sequenceObservation));
  }
  if (t.Kind === 'array') {
    // proposal-runtime-types soa.md: "`SoA.<T>` and `[].<T>` are DISTINCT TYPES
    // WITH DISTINCT LAYOUTS, and NEITHER IS ASSIGNABLE TO THE OTHER. Conversion
    // is explicit and copies." The other direction is already an early error;
    // this one was not, because an SoA is an ordinary object and nothing here
    // asked whether it was one. Refused explicitly rather than by falling
    // through to a membership test that would report something less useful.
    if (surroundingAgent.feature('runtime-types') && value instanceof ObjectValue
        && SoAStorageOf(value as unknown as object) !== undefined) {
      return Throw.TypeError('an SoA is not assignable to $1; convert with toArray()', Value(displayType(t)));
    }
    // proposal-runtime-types (spec sec-contextual-types, README "Typed Array
    // Propagation"): a plain array in a `[].<T>` position propagates the element
    // type. Each element is converted to the element type by the same checked
    // conversion, so `let a: [].<uint8> = [1, 2, 3]` yields an array whose elements
    // are uint8 values and whose stores wrap. A fixed extent must match the length.
    if (value instanceof ObjectValue) {
      const isArr = Q(IsArray(value));
      // proposal-runtime-types: propagation is for an array that has NO element
      // type - a literal, or a plain array reaching here as `~any~`. An array
      // that already has one and still failed the membership test above means
      // the two types genuinely disagree, and rebuilding it silently answers a
      // disagreement with a COPY.
      //
      // The case that reached here was a fixed array against a dynamic target,
      // and it reached here BECAUSE #sec-array-and-tuple-types made membership
      // answer *false* for that pair: the early return stopped firing, so an
      // already-typed array fell into the branch meant for literals. Assignment
      // aliases everywhere else, including through `~any~` and including fixed
      // to fixed, so this one case silently allocated and disconnected - and
      // `b === a` was the only way to find out which had happened.
      const alreadyTyped = (value as unknown as { TypedElement?: unknown }).TypedElement !== undefined;
      if (isArr === Value.true && alreadyTyped) {
        // #sec-array-membership: an array of a subclass that adds storage is
        // not an array of its base, and a copy would not be one either - each
        // element would be refused in turn - so the advice to spread is left
        // out of the message.
        const held = (value as unknown as { TypedElement: TypeRecord }).TypedElement;
        if (SubclassAddsStorageOver(held, t.Element)) {
          return Throw.TypeError('$1 is not assignable to $2: its elements are $3, which adds fields to $4', value, Value(displayType(t)), Value(displayType(held)), Value(displayType(t.Element)));
        }
        return Throw.TypeError('$1 is not assignable to $2; use a spread to copy it', value, Value(displayType(t)));
      }
      if (isArr === Value.true) {
        return Q(yield* ConvertArrayElementwise(value, t, requireMember, sequenceObservation));
      }
    }
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  // The specification's final step: a target this rule has no conversion for
  // admits only a value already of the type, and otherwise is a TypeError.
  // (This must NOT call RequireType, which delegates here.)
  return Q(yield* requireMembership(value, t, undefined, sequenceObservation, observations, source));
}

export function* IsOfTypeNode(value: Value, node: ParseNode.Type): PlainEvaluator<boolean> {
  const record = Q(yield* TypeNodeToTypeRecord(node));
  return Q(yield* IsOfType(value, record));
}

// proposal-runtime-types: class operator tables. Operators registered at
// class definition are keyed by the prototype object, and binary evaluation
// consults the table before the numeric machinery, only when the left operand
// is an Object, keeping the untyped path unaffected.
const classOperatorTables = new WeakMap<object, Map<string, Value>>();
/** Own entries distinguish a prior declaration from an inherited operator. */
export function OwnClassOperators(owner: Value): ReadonlyMap<string, Value> | undefined {
  return classOperatorTables.get(owner);
}

export function RegisterClassOperator(proto: Value, opText: string, fn: Value): void {
  let table = classOperatorTables.get(proto as object);
  if (!table) {
    table = new Map();
    classOperatorTables.set(proto as object, table);
  }
  table.set(opText, fn);
}

/** #sec-user-defined-operators: typed declarations sharing a key form an overload set. */
export function* AddClassOperator(proto: Value, key: string, fn: Value): PlainEvaluator<void> {
  const previous = classOperatorTables.get(proto)?.get(key);
  if (previous) {
    const functions = (previous as unknown as OverloadSlots).OverloadFunctions ?? [previous];
    const typed = (value: Value) => {
      const declaration = ((value as unknown as AnnotatedFunction).ECMAScriptCode as { parent?: ParseNode.OperatorDefinition } | undefined)?.parent;
      return !!declaration?.TypeAnnotation || (declaration?.FormalParameters ?? []).some((p) => (p as { TypeAnnotation?: unknown }).TypeAnnotation);
    };
    if (functions.some(typed) || typed(fn)) {
      const overloaded = Q(yield* MakeOverloadedFunction(Value(key), [...functions, fn]));
      RegisterClassOperator(proto, key, overloaded);
      return undefined;
    }
  }
  RegisterClassOperator(proto, key, fn);
  return undefined;
}

/**
 * proposal-runtime-types #sec-primitive-operator-blocks: the operators a
 * `primitive` block declares, keyed by the primitive the block names and then
 * by the operator. A class operator table is keyed by a PROTOTYPE, which a
 * primitive has no useful equivalent of, so this is its own table - the two
 * declaration forms "differ only in what the receiver is", and the receiver is
 * what the key has to be.
 *
 * The declaration was PARSED AND DISCARDED before this: `primitive float64 {
 * ... }` evaluated to *undefined* and registered nothing, so a program could
 * declare an operator, get no error, and get no behaviour either - the worst of
 * the three outcomes.
 */
export interface PrimitiveOperatorEntry {
  readonly block?: ParseNode.PrimitiveOperatorDeclaration,
  readonly context?: CapturedTypeContext,
  readonly fn: Value,
  readonly parameterType: TypeRecord | null,
  readonly returnType?: TypeRecord,
  readonly deferred?: DeferredOperatorTypes,
  /** The OperatorDefinition that declared it, so a re-check of the same source does not meet itself. */
  readonly node?: object,
}

/**
 * Each operator of a primitive holds a LIST of definitions, one per parameter
 * type. #sec-operator-declarations keys the global table by the PAIR of types -
 * "two definitions for one pair of types is a type error at the second
 * declaration" - so `primitive number { operator *(rhs: A) ... operator *(rhs:
 * B) ... }` declares two entries. Keying by the operator text alone made the
 * second overwrite the first, and `2 * new A()` fell through to the primitive
 * multiplication and produced NaN.
 */
const primitiveOperatorTables = new WeakMap<object, Map<string, Map<string, PrimitiveOperatorEntry[]>>>();

function primitiveTablesForAgent(): Map<string, Map<string, PrimitiveOperatorEntry[]>> {
  const agent = surroundingAgent as unknown as object;
  let table = primitiveOperatorTables.get(agent);
  if (!table) {
    table = new Map();
    primitiveOperatorTables.set(agent, table);
  }
  return table;
}

/**
 * proposal-runtime-types #sec-primitive-operator-blocks: a PARAMETERIZED block,
 * `primitive` _T_ _P_ `{` ... `}`, "declares operators on _T_ FOR EACH
 * PARAMETERIZATION ITS PARAMETERS ADMIT". Its parameter stands for the
 * receiver's metadata, so neither the operand type nor the return type can be
 * resolved at declaration - `float64.<D>` names a D that does not exist until
 * an invocation supplies one.
 *
 * So a parameterized block registers its NODES and the environment they were
 * written in, and the dispatch resolves them with the parameter bound. That is
 * the one place this proposal resolves a type at use rather than at
 * declaration, and it is not the earlier mistake of resolving a name that was
 * already fixed, while this is a parameter whose value IS the
 * invocation.
 */
export interface DeferredOperatorTypes {
  readonly parameterNames: readonly string[];
  /** The OPERATOR's own type parameters, which name the argument's metadata. */
  readonly operatorParameterNames?: readonly string[];
  /** Each operator parameter's written domain or constraint, the meta type whose portion it binds. */
  readonly operatorParameterConstraints?: readonly (unknown | null)[];
  readonly parameterConstraints?: readonly unknown[];
  /**
   * #sec-primitive-operator-blocks: the block's COMPONENT captures, `E` of
   * `primitive complex<const E><...>`, and the position of the primitive's
   * parameter each stands for. Bound from the receiver's own arguments.
   */
  readonly componentNames?: readonly string[];
  readonly componentIndices?: readonly number[];
  /**
   * The block's component list where it holds a nested pattern -
   * `vector<float32.<const D: Dimensions>, const N: uint32>` - bound by the
   * specialization matcher, with the primitive's name and the list's type
   * nodes resolved when the block was evaluated.
   */
  readonly componentList?: unknown;
  readonly componentPrimitive?: string;
  readonly componentResolved?: ReadonlyMap<object, TypeRecord>;
  /**
   * Every capture the block's header declares, and the fixed parts of the
   * operand annotation resolved when the block was evaluated: an operand that
   * names a capture is admitted by the specialization matcher, judging only
   * the portions the block's captures speak for.
   */
  readonly captureDeclarations?: readonly unknown[];
  readonly operandResolved?: ReadonlyMap<object, TypeRecord>;
  readonly parameterTypeNode: unknown;
  readonly returnTypeNode: unknown;
}

export function RegisterPrimitiveOperator(typeName: string, opText: string, fn: Value, parameterType: TypeRecord | null, deferred?: DeferredOperatorTypes, node?: object, returnType?: TypeRecord, block?: ParseNode.PrimitiveOperatorDeclaration, context?: CapturedTypeContext): void {
  const tables = primitiveTablesForAgent();
  let ops = tables.get(typeName);
  if (!ops) {
    ops = new Map();
    tables.set(typeName, ops);
  }
  let entries = ops.get(opText);
  if (!entries) {
    entries = [];
    ops.set(opText, entries);
  }
  // One definition is registered once. A block is evaluated by the check
  // pass, for what the checker needs to know of its casts, and again when the
  // program runs, and each evaluation registered the definition anew: harmless
  // while the first admitting entry won, and a false ambiguity once the most
  // specific is chosen among all that admit. The first registration is kept,
  // which is the one dispatch has always used.
  if (node !== undefined && entries.some((e) => e.node === node)) {
    return;
  }
  entries.push({ fn, parameterType, deferred, node, returnType, block, context });
}

/**
 * The definitions already registered for _typeName_'s _opText_, for the
 * checker's duplicate rule (#sec-operator-declarations). A block evaluated by an
 * earlier Script or by a dependency Module is in the table by the time a later
 * source text is checked, which is what makes "the second declaration" well
 * defined across source texts.
 */
export function RegisteredPrimitiveOperators(typeName: string, opText: string): readonly PrimitiveOperatorEntry[] {
  return primitiveTablesForAgent().get(typeName)?.get(opText) ?? [];
}

/**
 * The operator a `primitive` block declares for this value, or *null*.
 *
 * The receiver's primitive is read from the value: a typed numeric value names
 * its own base, and a plain Number is `number`, which is the declaration the
 * design uses to close the scalar-on-the-left case - `2 * v` dispatches
 * because the LEFT operand is a number and `number` declares the operator.
 */
/**
 * #sec-primitive-operator-blocks: "An operator body evaluates on raw values: no
 * operator declared by any block is re-entered within one, so `return this +
 * rhs;` inside `operator+` is the primitive addition rather than itself."
 *
 * Without this the first `primitive number { operator *(rhs: V) }` written
 * turned every multiplication inside any operator body into a dispatch, so a
 * class operator whose body multiplied two plain numbers called the block and
 * failed on its parameter type. The clause states the rule in the sentence
 * above; the counter is how it is kept.
 */
let operatorBodyDepth = 0;

export function EnterOperatorBody(): void {
  operatorBodyDepth += 1;
}

export function LeaveOperatorBody(): void {
  operatorBodyDepth -= 1;
}

export function IsInsideOperatorBody(): boolean {
  return operatorBodyDepth > 0;
}

export function LookupPrimitiveOperator(value: Value, opText: string): readonly PrimitiveOperatorEntry[] {
  if (operatorBodyDepth > 0) {
    return [];
  }
  const tables = primitiveTablesForAgent();
  if (tables.size === 0) {
    return [];
  }
  // The blocks that may speak for _value_, most specific first: a block over
  // its exact primitive, `primitive uint8`, and then one over the FAMILY that
  // primitive belongs to, `primitive uint<const W>`. A fixed width is a fixed
  // slot, which is more specific than a capture (#sec-matching-specialization-lists), so the
  // exact block is consulted first whatever order the two were declared in.
  const names: string[] = [];
  if (isTypedNumber(value)) {
    const record = (value as TypedNumberValue).TypeRecord as TypeRecord;
    const base = record.Kind === 'parameterized' ? record.Base : record;
    if (base.Kind === 'primitive') {
      if (base.Arguments && base.Arguments.length > 0) {
        names.push(`${base.Name}${base.Arguments[0]}`);
      }
      names.push(base.Name);
    }
  } else if (value instanceof NumberValue) {
    names.push('number');
  } else if (isComplexObject(value)) {
    // A complex is an object, and was never looked up at all, so a block over
    // `complex` declared operators that no complex receiver reached.
    names.push('complex');
  } else if (isRationalObject(value)) {
    names.push('rational');
  }
  return names.flatMap((name) => tables.get(name)?.get(opText) ?? []);
}

/**
 * #sec-primitive-operator-blocks: the definitions of LookupPrimitiveOperator
 * grouped by the specificity of their block, most specific first - the
 * receiver's exact primitive, then its family - so that a dispatch chooses
 * within one level before it looks at the next.
 */
export function LookupPrimitiveOperatorLevels(value: Value, opText: string): readonly (readonly PrimitiveOperatorEntry[])[] {
  if (operatorBodyDepth > 0) {
    return [];
  }
  const tables = primitiveTablesForAgent();
  if (tables.size === 0) {
    return [];
  }
  const names: string[] = [];
  if (isTypedNumber(value)) {
    const record = (value as TypedNumberValue).TypeRecord as TypeRecord;
    const base = record.Kind === 'parameterized' ? record.Base : record;
    if (base.Kind === 'primitive') {
      if (base.Arguments && base.Arguments.length > 0) {
        names.push(`${base.Name}${base.Arguments[0]}`);
      }
      names.push(base.Name);
    }
  } else if (value instanceof JSStringValue) {
    // Literal/refined String carriers have the same primitive receiver.
    names.push('string');
  } else if (value instanceof NumberValue) {
    names.push('number');
  } else if (isComplexObject(value)) {
    names.push('complex');
  } else if (isRationalObject(value)) {
    names.push('rational');
  } else if (isDecimalObject(value) || isFloat128Object(value)) {
    const record = RuntimeTypeOf(value);
    const base = record.Kind === 'parameterized' ? record.Base : record;
    if (base.Kind === 'primitive') names.push(base.Name);
  } else if (value.type === 'Vector') {
    // A vector's blocks are over the family, `primitive vector<...>`.
    names.push('vector');
  }
  return names.map((name) => tables.get(name)?.get(opText) ?? []);
}

/** Acquire an iterator once, using a declared tuple conversion only when absent. */
export function* GetIteratorForDestructuring(value: Value): PlainEvaluator<IteratorRecord> {
  // Composite tuples iterate by kind; primitive handling remains GetIterator's.
  if (!(value instanceof ObjectValue) || IsComposite(value) && IsArray(value) === Value.true) {
    return Q(yield* GetIterator(value, 'sync'));
  }
  // Retain the actual first method read. A throwing or non-callable method is
  // an abrupt completion, not an invitation to retry or try a conversion.
  const iteratorFn = Q(yield* GetMethod(value, wellKnownSymbols.iterator));
  if (!(iteratorFn instanceof UndefinedValue)) return Q(yield* GetIteratorFromMethod(value, iteratorFn));
  const fn = LookupTupleConversion(value);
  if (!fn || !IsCallable(fn)) return Throw.TypeError('$1 is not iterable', value);
  const converted = Q(yield* Call(fn, value, []));
  return Q(yield* GetIterator(converted, 'sync'));
}

/**
 * The conversion a class declares to a TUPLE type, or *null* where it declares
 * none.
 *
 * sec-user-defined-conversions: "a conversion to a tuple type is what makes a
 * class destructurable". Destructuring has no target type to look one up by -
 * it is defined over the ITERATION protocol, and a destructuring pattern cannot
 * be annotated - so the table is searched for a conversion whose target renders
 * as a tuple rather than being asked for a named one.
 *
 * A tuple's display begins with `[` and is not an array's `[].<T>` or `[3].<T>`,
 * which is what distinguishes the two here.
 */
export function LookupTupleConversion(value: Value): Value | null {
  let proto: unknown = (value as { Prototype?: unknown }).Prototype;
  while (proto && proto instanceof Object && !(proto as { type?: string, constructor: unknown } instanceof Array)) {
    const table = classOperatorTables.get(proto as object);
    if (table) {
      for (const [key, fn] of table) {
        if (key.startsWith('convert [') && !key.startsWith('convert [].<') && !/^convert \[\d+\]\.</.test(key)) {
          return fn;
        }
      }
    }
    proto = (proto as { Prototype?: unknown }).Prototype;
  }
  return null;
}

/** Raw registration evidence for static effect analysis; performs no lookup
 * through user properties and does not invoke an operator. */
export function HasOwnClassOperator(prototype: ObjectValue, opText: string): boolean {
  return classOperatorTables.get(prototype)?.has(opText) ?? false;
}

/** A bare intrinsic receiving type has no inbound user conversion; source
 * conversion registrations still prevent a transparent admission summary. */
export function HasOwnClassConversion(prototype: ObjectValue): boolean {
  return [...classOperatorTables.get(prototype)?.keys() ?? []].some((key) => key.startsWith('convert '));
}

export function LookupClassOperator(value: Value, opText: string): Value | null {
  // Static operators live on the constructor itself. An instance starts
  // at its prototype, even when the instance is itself a class prototype.
  let proto: unknown = (value as { IsClassConstructor?: Value }).IsClassConstructor === Value.true
    ? value : (value as { Prototype?: unknown }).Prototype;
  while (proto && proto instanceof Object && !(proto as { type?: string, constructor: unknown } instanceof Array)) {
    const table = classOperatorTables.get(proto as object);
    const fn = table?.get(opText);
    if (fn) {
      return fn;
    }
    proto = (proto as { Prototype?: unknown }).Prototype;
  }
  return null;
}

/**
 * ToIndexType ( _value_ ) - #sec-toindextype. A count is checked and not
 * coerced: it is a Number, and an integer from 0 to 2**53 - 1.
 */
export function* ToIndexType(value: Value): PlainEvaluator<number> {
  const count = R(Q(yield* RequireType(value, indexTypeRecord())) as NumberValue);
  if (!Number.isSafeInteger(count) || count < 0) {
    return Throw.RangeError('$1 is not a count, which is an integer from 0 to $2', value, Value('2**53 - 1'));
  }
  return count;
}

/**
 * proposal-runtime-types (operatoroverloading.md): operator dispatch keys on the
 * LEFT operand, so a class operator declared by the value on the RIGHT is never
 * reached when the left operand is not an Object. The design closes this with a
 * `primitive` block on the number type, which belongs to the primitive metadata
 * extension and is not implemented. Until it is, such an expression falls through
 * to the ordinary coercion path and quietly produces a value the program did not
 * ask for: a NaN for most operators, a concatenated String for `+`, and, where the
 * class also has a `valueOf`, a plain Number in place of the instance the operator
 * would have returned. Reporting it is better than any of those, so the binary
 * evaluation sites consult this and throw.
 *
 * A String on the left is deliberately excluded: concatenation and string
 * comparison are the defined meanings there and a program may well want them.
 */
export function RightOperandDeclaresOperator(lval: Value, rval: Value, opText: string): boolean {
  return surroundingAgent.feature('runtime-types')
    && !(lval instanceof ObjectValue)
    && !(lval instanceof JSStringValue)
    && rval instanceof ObjectValue
    && LookupClassOperator(rval, opText) !== null;
}

// proposal-runtime-types #sec-meta-declarations: the `default` hook. A meta
// declaration registers the type's default, and an annotated binding without
// an initializer takes it. The method hooks (subtype, validate, narrow,
// conversionFactor) parse and are name-checked; their judgments join later.
const typeDefaults = new WeakMap<object, Value>();

export function RegisterTypeDefault(typeObject: object, value: Value): void {
  typeDefaults.set(typeObject, value);
}

export function LookupTypeDefault(typeObject: object): Value | undefined {
  return typeDefaults.get(typeObject);
}

/** Immutable atoms of the closed metadata language, independent of storage. */
export function IsMetadataAtom(value: Value): boolean {
  return value === Value.null || value instanceof NumberValue || value instanceof TypedNumberValue
    || value instanceof BigIntValue || value instanceof JSStringValue || value instanceof BooleanValue || value instanceof SymbolValue
    || isRationalObject(value) || isDecimalObject(value) || isFloat128Object(value) || isComplexObject(value);
}

/** Admit the closed metadata language while taking one ordered snapshot.
 * A worklist prevents host recursion; active ancestors detect cycles without
 * confusing a shared child with a cycle or caching observable getter reads.
 */
export function* SnapshotMetadataValue(value: Value, recordRoot = false, recordDescription = 'the outer metadata value'): PlainEvaluator<Value> {
  type Store = (snapshot: unknown) => void;
  type Task = { kind: 'value'; value: Value; store: Store; endpoint?: boolean }
    | { kind: 'range'; out: Record<string, unknown>; store: Store }
    | { kind: 'record'; value: ObjectValue; out: Record<string | symbol, unknown>; keys: readonly (JSStringValue | SymbolValue)[]; index: number; store: Store }
    | { kind: 'list'; value: ObjectValue; out: unknown[]; length: number; index: number; store: Store };
  let result: unknown;
  const tasks: Task[] = [{ kind: 'value', value, store: (snapshot) => {
    result = snapshot;
  } }];
  const active = new Set<ObjectValue>();
  BeginTypeEvaluation();
  try {
    while (tasks.length > 0) {
      const task = tasks.pop()!;
      ConsumeEvaluationSteps(1);
      if (IsBudgetExhausted()) return Throw.TypeError('the type evaluation budget was exhausted while snapshotting metadata');
      if (task.kind === 'range') {
        task.store(Object.freeze(task.out));
        continue;
      }
      if (task.kind !== 'value') {
        const length = task.kind === 'list' ? task.length : task.keys.length;
        if (task.index === length) {
          active.delete(task.value);
          task.store(Object.freeze(task.out));
          continue;
        }
        const index = task.index++;
        tasks.push(task);
        if (task.kind === 'list') {
          // Lists preserve length and indexed Get order, irrespective of index
          // enumerability. Named properties do not become extra elements.
          const child = Q(yield* Get(task.value, Value(String(index))));
          tasks.push({ kind: 'value', value: child, store: (snapshot) => {
            task.out[index] = snapshot;
          } });
        } else {
          const key = task.keys[index]!;
          const desc = Q(yield* task.value.GetOwnProperty(key));
          if (!(desc instanceof Descriptor) || desc.Enumerable !== Value.true) continue;
          const child = Q(yield* Get(task.value, key));
          if (recordRoot && task.value === value && key instanceof JSStringValue && key.stringValue() === 'where') {
            task.out.where = Q(yield* AdmitWherePredicate(child));
            continue;
          }
          tasks.push({ kind: 'value', value: child, store: (snapshot) => {
            task.out[MetadataStorageKey(key instanceof JSStringValue ? key.stringValue() : key)] = snapshot;
          } });
        }
        continue;
      }
      const current = task.value;
      if (recordRoot && current === value && active.size === 0
          && (!(current instanceof ObjectValue) || isRationalObject(current) || isDecimalObject(current)
            || isFloat128Object(current) || isComplexObject(current) || isRangeObject(current)
            || isRegExpObject(current) || Q(IsArray(current)) === Value.true)) {
        return Throw.TypeError('$1 must be a record', Value(recordDescription));
      }
      if (task.endpoint && !IsMetadataAtom(current)) {
        return Throw.TypeError('a metadata range endpoint must be an admitted metadata atom');
      }
      if (IsMetadataAtom(current)) {
        task.store(current);
      } else if (!(current instanceof ObjectValue)) {
        return Throw.TypeError('the value is not in the metadata value language');
      } else if (isRangeObject(current)) {
        // Endpoints are values too. A Range wrapper must not carry live class
        // instances past admission. Visit start then end without public Get,
        // coercion or ordering calls; publish the marker only after both pass.
        const marker: Record<string, unknown> = Object.assign(Object.create(null), { __range: true,
          start: undefined, end: undefined,
          startBound: current.RangeStartBound, endBound: current.RangeEndBound });
        tasks.push({ kind: 'range', out: marker, store: task.store });
        if (current.RangeEnd !== undefined) tasks.push({ kind: 'value', value: current.RangeEnd, endpoint: true, store: (snapshot) => {
          marker.end = snapshot;
        } });
        if (current.RangeStart !== undefined) tasks.push({ kind: 'value', value: current.RangeStart, endpoint: true, store: (snapshot) => {
          marker.start = snapshot;
        } });
      } else if (isRegExpObject(current)) {
        task.store(Object.freeze(Object.assign(Object.create(null), { __pattern: true,
          source: current.OriginalSource.stringValue(), flags: current.OriginalFlags.stringValue() })));
      } else {
        // No user property, prototype traversal, coercion or Proxy trap decides
        // whether an unsupported object can impersonate a record or an atom.
        if (IsComposite(current) || ArraySpanBackingOf(current) !== undefined || ArrayViewBackingOf(current) !== undefined
            || IsCallable(current) || current.ConstructedBy.length > 0 || current.PrivateElements.length > 0
            || current.internalSlotsList.some((slot) => slot !== 'Prototype' && slot !== 'Extensible')
            || current.Get !== ObjectValue.prototype.Get || current.GetOwnProperty !== ObjectValue.prototype.GetOwnProperty
            || current.OwnPropertyKeys !== ObjectValue.prototype.OwnPropertyKeys) {
          return Throw.TypeError('the object is not in the metadata value language');
        }
        if (active.has(current)) return Throw.TypeError('a cyclic value is not in the metadata value language');
        active.add(current);
        if (Q(IsArray(current)) === Value.true) {
          const length = Q(yield* ToLength(Q(yield* Get(current, Value('length')))));
          tasks.push({ kind: 'list', value: current, out: [], length: R(length), index: 0, store: task.store });
        } else {
          const keys = Q(yield* current.OwnPropertyKeys());
          tasks.push({ kind: 'record', value: current, out: Object.create(null), keys, index: 0, store: task.store });
        }
      }
    }
    return result as Value;
  } finally {
    EndTypeEvaluation();
  }
}

const metaDefaultSnapshots = new WeakMap<object, Value>();
const metaShapes = new WeakMap<object, TypeRecord>();
export function RegisterMetaShape(owner: object, shape: TypeRecord): void {
  metaShapes.set(owner, shape);
}
export function MetadataShape(owner: object, base?: TypeRecord): TypeRecord | undefined {
  const shape = metaShapes.get(owner) ?? (owner as { TypeRecord?: TypeRecord }).TypeRecord;
  const parameter = LookupMetaTypeParameterName(owner);
  return shape && base && parameter ? substituteParametersNamed(shape, new Map([[parameter, base]])) ?? shape : shape;
}

/** A range field supplies its endpoint domain; the host only substitutes a
 * declared meta parameter. An ambiguous union supplies no numeric context.
 */
export function MetadataRangeElementShape(shape?: TypeRecord): TypeRecord | undefined {
  if (shape?.Kind === 'union') {
    const present = shape.Members.filter((member) => !(member.Kind === 'primitive' && member.Name === 'undefined'));
    if (present.length !== 1) return undefined;
    [shape] = present;
  }
  if (shape?.Kind !== 'nominal') return undefined;
  if (!['Range', 'RangeFrom', 'RangeTo', 'RangeFull', 'RangeBounds'].includes(shape.LibraryName ?? '')) {
    return shape.Structure ? MetadataRangeElementShape(shape.Structure) : undefined;
  }
  const element = shape.Arguments[0];
  return typeof element === 'object' ? element : undefined;
}

/** Check stored endpoint domains as well as ordinary shape membership. Range
 * iteration's produced-element fit is a different judgment: a metadata bound
 * is itself a stored value of the declared domain, including an open bound.
 * This reads only admitted snapshots and never public endpoint accessors.
 */
export function* MetadataSatisfiesShape(value: MetadataRecord, shape: TypeRecord): PlainEvaluator<boolean> {
  if (!Q(yield* IsOfType(MetadataAsObject(value), shape))) return false;
  return Q(yield* MetadataRangeDomainsMatch(value, shape));
}

function* MetadataRangeDomainsMatch(value: MetadataRecord, shape: TypeRecord): PlainEvaluator<boolean> {
  if (shape.Kind === 'union') {
    for (const member of shape.Members) {
      if (Q(yield* MetadataSatisfiesShape(value, member))) return true;
    }
    return false;
  }
  if (value === null || typeof value !== 'object' || value instanceof Value) return true;
  if ((value as { __range?: boolean }).__range === true) {
    const element = MetadataRangeElementShape(shape);
    if (!element || mentionsTypeParameter(element)) return true;
    const range = value as unknown as { start?: Value; end?: Value };
    for (const endpoint of [range.start, range.end]) {
      if (endpoint === undefined) continue;
      if (!Q(yield* IsOfType(endpoint, element))) return false;
    }
    return true;
  }
  if (shape.Kind === 'nominal') shape = shape.Structure ?? shape;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const itemShape = shape.Kind === 'tuple' ? shape.Elements[i]?.Type : shape.Kind === 'array' ? shape.Element : undefined;
      if (!itemShape) continue;
      if (!Q(yield* MetadataRangeDomainsMatch(value[i], itemShape))) return false;
    }
  } else if (shape.Kind === 'object') {
    for (const [key, leaf] of MetadataEntries(value)) {
      const field = shape.Properties.find((property) => property.key === MetadataKey(key));
      if (!field) continue;
      if (!Q(yield* MetadataRangeDomainsMatch(leaf as MetadataRecord, field.type))) return false;
    }
  }
  return true;
}

/** Normalize logical metadata values, independently of the engine's storage.
 * Only literal numeric leaves acquire a declared numeric domain here. Invalid
 * leaves remain invalid and are rejected by the checked shape boundary; this
 * operation never invokes a user cast or turns a typed value into another type.
 */
export function NormalizeMetadataRecord(value: unknown, shape?: TypeRecord, base?: TypeRecord, claimed = true, literalSource?: string): MetadataRecord {
  if (shape?.Kind === 'nominal') shape = shape.Structure ?? shape;
  if (shape?.Kind === 'union') {
    // Prefer an already matching arm; numeric literal adoption is unambiguous
    // only when the shape has one numeric arm (e.g. int32 | undefined).
    const numeric = shape.Members.filter((m) => m.Kind === 'primitive' && ['number', 'bigint', 'int', 'uint', 'float16', 'float32', 'float64', 'float128', 'rational', 'decimal32', 'decimal64', 'decimal128', 'complex'].includes(m.Name));
    if (numeric.length === 1) shape = numeric[0];
  }
  // Written numeric metadata is a contextual literal. Read its digits before
  // the lexer-rounded Number can lose a wide integer, rational, or decimal.
  // Runtime Number values from builders/reflection retain their actual value.
  if (literalSource !== undefined && value instanceof NumberValue && shape?.Kind === 'primitive') {
    const text = literalSource.replace(/_/g, '');
    const negative = text.startsWith('-');
    const unsigned = negative ? text.slice(1) : text;
    const digits = /^0[xXoObB]/.test(unsigned)
      ? { significand: BigInt(unsigned) * (negative ? -1n : 1n), exponent: 0 }
      : ParseDecimalDigits(text);
    if (digits !== undefined) {
      const { significand: sig, exponent: exp } = digits;
      if (shape.Name.startsWith('decimal')) {
        value = CreateDecimalValue(sig, exp, Number(shape.Name.slice(7)) as 32 | 64 | 128, surroundingAgent.currentRealmRecord);
      } else if (shape.Name === 'float128' && sig !== 0n) {
        value = Binary128ToFloat128(float128FromDecimal(sig, exp), surroundingAgent.currentRealmRecord);
      } else if (sig !== 0n && ['int', 'uint', 'bigint', 'rational', 'float16', 'float32', 'float64'].includes(shape.Name)) {
        const n = exp >= 0 ? sig * 10n ** BigInt(exp) : sig;
        const d = exp < 0 ? 10n ** BigInt(-exp) : 1n;
        if (shape.Name === 'rational') {
          const rational = EnsureCompletion(CreateRationalValue(n, d, surroundingAgent.currentRealmRecord, shape));
          value = rational.Type === 'normal' ? rational.Value : Value(NaN);
        } else if (shape.Name.startsWith('float')) {
          value = Value(roundRationalToBinaryFloat(n, d, Number(shape.Name.slice(5)) as 16 | 32 | 64));
        } else {
          value = n % d === 0n ? Value(n / d) : Value(NaN);
        }
      }
    }
  }
  if (value instanceof Value) {
    if (shape?.Kind === 'primitive' && (value instanceof NumberValue || value instanceof BigIntValue)
        && ['int', 'uint', 'float16', 'float32', 'float64', 'float128', 'decimal32', 'decimal64', 'decimal128', 'rational', 'complex'].includes(shape.Name)) {
      const exact = exactNumericValue(value);
      const fits = !['int', 'uint', 'float16', 'float32', 'float64'].includes(shape.Name)
        || fitsNumericType(R(value), shape.Name, shape.Arguments);
      if (exact && fits) {
        const converted = EnsureCompletion(skipDebugger(ConvertValue(value, shape)));
        if (converted.Type === 'normal') return converted.Value as unknown as MetadataRecord;
      }
    }
    return value as unknown as MetadataRecord;
  }
  if (value === null || typeof value !== 'object') return value as MetadataRecord;
  if ((value as { __pattern?: unknown }).__pattern) return value as MetadataRecord;
  if ((value as { __range?: unknown }).__range) {
    const element = MetadataRangeElementShape(shape);
    if (!element) return value as MetadataRecord;
    const range = value as { start?: Value; end?: Value };
    return Object.freeze(Object.assign(Object.create(null), value, {
      start: range.start === undefined ? undefined : NormalizeMetadataRecord(range.start, element, base, false),
      end: range.end === undefined ? undefined : NormalizeMetadataRecord(range.end, element, base, false),
    })) as MetadataRecord;
  }
  if (Array.isArray(value)) {
    return Object.freeze(value.map((v, i) => NormalizeMetadataRecord(v,
      shape?.Kind === 'tuple' ? shape.Elements[i]?.Type : shape?.Kind === 'array' ? shape.Element : undefined, base, false))) as unknown as MetadataRecord;
  }
  const out: Record<string | symbol, unknown> = Object.create(null);
  for (const [key, leaf] of MetadataEntries(value)) {
    const owner = shape === undefined && claimed ? MetaTypeClaiming(MetadataKey(key)) : undefined;
    let domain = shape ?? (owner ? MetadataShape(owner, base) : undefined);
    if (domain?.Kind === 'nominal') domain = domain.Structure ?? domain;
    out[key] = NormalizeMetadataRecord(leaf, domain?.Kind === 'object' ? domain.Properties.find((p) => p.key === MetadataKey(key))?.type : undefined, base, false);
  }
  return Object.freeze(out) as unknown as MetadataRecord;
}

/** A construction boundary validates the completed, normalized claimed shape. */
export function* CheckMetadataRecord(metadata: MetadataRecord, base: TypeRecord): PlainEvaluator<MetadataRecord> {
  const normalized = NormalizeMetadataRecord(metadata, undefined, base);
  const governing = GoverningMetaTypes(normalized);
  if (governing.unclaimed.length > 0 && !HasMetaHooks(GetTypeObject(base))) {
    return Throw.TypeError('$1 is not claimed by any meta type', propertyKeyValue(governing.unclaimed[0]));
  }
  for (const owner of governing.types) {
    const shape = MetadataShape(owner, base);
    if (shape?.Kind !== 'object') continue;
    const portion = NormalizeMetadataRecord(MetadataPortion(normalized, owner), shape, base);
    if (!Q(yield* MetadataSatisfiesShape(portion, shape))) {
      return Throw.TypeError('$1', `${LookupMetaTypeName(owner) ?? 'a meta type'}'s metadata must satisfy its declared shape`);
    }
  }
  return normalized;
}

/** The declaration-time snapshot of a meta type's `default`. */
export function RegisterMetaDefaultSnapshot(typeObject: object, snapshot: Value): void {
  metaDefaultSnapshots.set(typeObject, NormalizeMetadataRecord(snapshot, (typeObject as { TypeRecord?: TypeRecord }).TypeRecord) as unknown as Value);
}

export function LookupMetaDefaultSnapshot(typeObject: object): Value | undefined {
  return metaDefaultSnapshots.get(typeObject);
}

const EMPTY_METADATA_RECORD: Value = Object.freeze(Object.create(null)) as unknown as Value;

/**
 * The participation rule's predicate: a
 * meta type GOVERNS a metadata value when MetadataPortion of it differs from
 * the meta type's `default`, compared STRUCTURALLY via SameMetadata; identity
 * cannot be meant, since MetadataPortion returns a fresh copy every call, so
 * an identity test would make every meta type participate always and a brand
 * refuse its own default. A meta type with no snapshot claims no keys, so its
 * portion is always empty and it governs nothing, which the empty record makes
 * literal.
 */
export function MetaTypeGoverns(metadata: MetadataRecord, metaType: object, base?: TypeRecord): boolean {
  const snapshot = LookupMetaDefaultSnapshot(metaType) ?? EMPTY_METADATA_RECORD;
  return !SameMetadata(MetadataPortion(metadata, metaType, base), NormalizeMetadataRecord(snapshot, MetadataShape(metaType, base), base));
}

// proposal-runtime-types #sec-meta-declarations: the meta-type method hooks are
// user closures registered per Type Object. `validate` is the meta type's half
// of the validation judgment, consulted from the ~parameterized~ arm of
// IsOfType; the remaining hooks register here for their consumers.
const metaHooks = new WeakMap<object, Map<string, Value>>();

/**
 * Whether any meta hooks are registered against a type object. The
 * unclaimed-key adjudication uses this for the BASE-FORM WAIVER: a meta
 * registered against the base itself receives the whole
 * metadata, so it speaks for every key of a parameterization of that base,
 * and without the waiver the unclaimed-key sentence would outlaw the very
 * route the judgment's base fallback consults. The base-form route is an
 * engine affordance the specification does not yet describe; this predicate
 * is part of that same pin.
 */
export function HasMetaHooks(typeObject: object): boolean {
  return metaHooks.has(typeObject);
}

/**
 * proposal-runtime-types (spec, the metadata protocol): "A meta type claims the
 * property keys of its constraint shape. Claiming is global and flat: it is an
 * early error, reported at the second MetaDeclaration rather than at any use, for
 * two meta types to claim one key. A metadata object whose own key no meta type
 * claims is a type error at the parameterization that writes it."
 *
 * This registry is that claim. It is what selects a GOVERNING meta type for a
 * metadata value: a parameterization's metadata carries keys, each key is claimed
 * by at most one meta type, and that meta type's hooks judge the parameterization.
 * Without it a hook could only be declared against the BASE, which is not what the
 * design writes: `meta Dimensions { ... }` is declared against the metadata type
 * and is meant to govern every `float32.<{ m, s }>` that uses those keys.
 *
 * "Global" is the specification's word about the KEY SPACE, not about process
 * lifetime: two meta types may not claim one key within a program. The registry is
 * therefore held per agent, so that one agent's declarations cannot decide another
 * agent's judgments. Holding it in a module-level Map instead made a claim outlive
 * the program that wrote it, which showed up immediately as one test's meta type
 * governing the next test's parameterization.
 */
const metaKeyClaimsByAgent = new WeakMap<object, Map<string | SymbolValue, object>>();

function claimsForAgent(): Map<string | SymbolValue, object> {
  const agent = surroundingAgent as unknown as object;
  let claims = metaKeyClaimsByAgent.get(agent);
  if (!claims) {
    claims = new Map();
    metaKeyClaimsByAgent.set(agent, claims);
  }
  return claims;
}

/** Record a meta type's claim over a key. Returns the prior claimant, if any. */
export function ClaimMetaKey(key: string | SymbolValue, typeObject: object): object | undefined {
  const claims = claimsForAgent();
  const existing = claims.get(key);
  if (existing !== undefined && existing !== typeObject) {
    return existing;
  }
  claims.set(key, typeObject);
  return undefined;
}

/** The meta type claiming a key, or *undefined* where none does. */
export function MetaTypeClaiming(key: string | SymbolValue): object | undefined {
  return claimsForAgent().get(key);
}

const metaTypeNames = new WeakMap<object, string>();

/**
 * The declared NAME of a meta type. #sec-primitive-metadata requires the
 * TypeError of a refused crossing to "name _M_", and nothing recorded the name
 * to give.
 */
export function RegisterMetaTypeName(typeObject: object, name: string): void {
  metaTypeNames.set(typeObject, name);
}

export function LookupMetaTypeName(typeObject: object): string | undefined {
  return metaTypeNames.get(typeObject);
}

/**
 * The NAME of a meta type's type parameter, where it declares one.
 *
 * A type-parameter frame maps a NAME to
 * a record, so binding the parameter at a hook invocation needs the name the
 * declaration wrote - and nothing kept it. #sec-meta-declarations: the parameter
 * "is bound to the base at each parameterization the meta type governs … the
 * name of what the base IS".
 *
 * Registered beside the meta type's own name, for the same reason: both are
 * facts about the declaration that an invocation far away needs.
 */
const metaTypeParameterNames = new WeakMap<object, string>();

export function RegisterMetaTypeParameterName(typeObject: object, name: string): void {
  metaTypeParameterNames.set(typeObject, name);
}

export function LookupMetaTypeParameterName(typeObject: object): string | undefined {
  return metaTypeParameterNames.get(typeObject);
}

/**
 * A meta type's own description of a portion, where it defines `describe`.
 * The clause asks for it in both failure messages, and the hook has been
 * declarable for a long time with no consumer at all: the engine threw its
 * generic "$1 is not assignable to $2" and never called it.
 */
export function* DescribePortion(metaType: object, portion: MetadataRecord): PlainEvaluator<string | undefined> {
  if (metaHooks.get(metaType)?.get('describe') === undefined) {
    return undefined;
  }
  // No crossing is in progress - this builds a message about one - so there is
  // no base to bind and an annotation naming the parameter admits.
  const described = Q(yield* ApplyMetaHook(metaType, 'describe', [portion], undefined));
  return described instanceof JSStringValue ? described.stringValue() : undefined;
}

export function RegisterMetaHook(typeObject: object, name: string, fn: Value): void {
  let table = metaHooks.get(typeObject);
  if (!table) {
    table = new Map();
    metaHooks.set(typeObject, table);
  }
  table.set(name, fn);
}

export function LookupMetaHook(typeObject: object, name: string): Value | undefined {
  return metaHooks.get(typeObject)?.get(name);
}

/** The metadata of a type carrying none: the empty record. */
const EMPTY_METADATA = Object.freeze(Object.create(null) as Record<string, never>) as MetadataRecord;

/**
 * The meta types governing a metadata value: one per own key, deduplicated. A key
 * no meta type claims is reported by the caller, since the specification places
 * that error at the parameterization rather than here.
 */
export function GoverningMetaTypes(metadata: MetadataRecord): { types: object[], unclaimed: (string | SymbolValue)[] } {
  const types: object[] = [];
  const unclaimed: (string | SymbolValue)[] = [];
  if (!metadata || typeof metadata !== 'object') {
    return { types, unclaimed };
  }
  const claims = claimsForAgent();
  for (const key of MetadataKeys(metadata)) {
    const claimant = claims.get(MetadataKey(key));
    if (claimant === undefined) {
      unclaimed.push(MetadataKey(key));
    } else if (!types.includes(claimant)) {
      types.push(claimant);
    }
  }
  return { types, unclaimed };
}

/**
 * #sec-primitive-metadata: MetadataPortion(_m_, _M_), the part of a metadata
 * value that a meta type governs, being its own keys that _M_ claims. Every
 * judgment of the protocol is stated over portions rather than over whole
 * metadata, because a metadata value may be governed by several meta types at
 * once and each must see only what it claims.
 */
export function MetadataPortion(metadata: MetadataRecord, metaType: object, base?: TypeRecord): MetadataRecord {
  // sec-metadataportion, as written: start from a copy of the meta type's
  // `default` and overwrite with the metadata's own claimed keys, so every
  // judgment of the protocol sees a COMPLETE portion. The missing completion
  // was a live defect: a { min, max } meta type parameterized
  // as `<{ min: 0 }>` handed `validate` a portion whose `max` was undefined,
  // and the units suite noticed nothing because undefined === undefined is
  // the right verdict for the wrong reason. A meta type with no snapshot
  // (declared over a non-object shape, or never declared) starts empty, the
  // old behaviour, right for a type that claims no keys.
  const portion: Record<string | symbol, unknown> = Object.create(null);
  const snapshot = metaDefaultSnapshots.get(metaType);
  if (snapshot && typeof snapshot === 'object') {
    for (const [key, v] of MetadataEntries(snapshot)) {
      portion[key] = v;
    }
  }
  if (metadata && typeof metadata === 'object') {
    for (const [key, v] of MetadataEntries(metadata)) {
      if (MetaTypeClaiming(MetadataKey(key)) === metaType) {
        portion[key] = v;
      }
    }
  }
  return NormalizeMetadataRecord(portion, MetadataShape(metaType, base), base);
}

/** Apply a named hook of a meta type, or *undefined* where it defines none. */
/**
 * `args` admits a `MetadataRecord` as well as a
 * `Value` because a hook's arguments ARE metadata portions at four of the five
 * call shapes, and the conversion to an ECMAScript object happens below, at the
 * `Call` - not at the callers.
 *
 * This is the widening rather than a conversion at each site because the
 * alternative was tried: the callers duly wrapped their arguments
 * in `MetadataAsObject`, and it changed nothing, because this function was
 * already mapping it over every argument. A mutation test caught the redundancy.
 * Widening here says what is true - a hook argument may be either form, and
 * this is the one place that reconciles them.
 */
export function* ApplyMetaHook(typeObject: object, name: string, args: readonly (Value | MetadataRecord)[], base: TypeRecord | undefined): PlainEvaluator<Value | undefined> {
  const fn = metaHooks.get(typeObject)?.get(name);
  if (!fn) {
    return undefined;
  }
  // A hook may annotate its parameters
  // with the meta type's type parameter, and #sec-meta-declarations says what
  // that parameter is: "bound to the base at each parameterization the meta type
  // governs … the name of what the base IS". So it is bound HERE, per
  // invocation, from the base the caller is deciding about - not at the
  // declaration, where the base is not yet known.
  //
  // The frame is pushed around the Call rather than inside the hook because
  // EvaluateBody pushes one only from the FUNCTION's own type parameters
  // (InferGenericCallBindings), and a hook function has none - the parameter
  // belongs to the |MetaDeclaration|. currentTypeParameterFrame flattens the
  // whole stack, so a frame pushed here is visible to EnforceParameterTypes
  // inside the call.
  //
  // Where the caller has no base - `describe` building a diagnostic, with no
  // crossing in progress - nothing is pushed and the annotation fails to
  // resolve, which ADMITS. That is what the parameter distribution already does
  // with an out-of-scope substitution, and a `describe` that threw would turn a
  // vague diagnostic into none.
  const parameterName = base === undefined ? undefined : LookupMetaTypeParameterName(typeObject);
  if (parameterName !== undefined && base !== undefined) {
    const frame = new Map<string, TypeRecord>();
    const parameter = FunctionTypeParameterDeclarations(fn as object).find((entry) => entry.BindingIdentifier.name === parameterName);
    bindTypeParameter(frame, parameterName, base, parameter);
    pushTypeParameterFrame(frame);
  }
  try {
    // Join an enclosing type computation, or open one for a runtime boundary.
    BeginTypeEvaluation();
    // The subject the diagnostic will name: the meta type's declared name where
    // one is registered, and the hook that was running. #sec-evaluation-budget
    // forbids an evaluation "no diagnostic names".
    EnterTypeComputation(`${LookupMetaTypeName(typeObject) ?? 'a meta type'}'s ${name} hook`);
    try {
      ConsumeEvaluationSteps(1);
      if (IsBudgetExhausted()) {
        return Throw.TypeError('the type evaluation budget was exhausted at $1', Value(`${LookupMetaTypeName(typeObject) ?? 'a meta type'}'s ${name} hook`));
      }
      const shape = MetadataShape(typeObject, base);
      const values: Value[] = [];
      for (const argument of args) {
        // A generic default is stored once before a host exists. Complete its
        // portion at the actual hook host, preserving already typed atoms.
        let supplied = argument;
        if (!(argument instanceof Value) && shape?.Kind === 'object') {
          supplied = NormalizeMetadataRecord(argument, shape, base);
          if (!Q(yield* MetadataSatisfiesShape(supplied as MetadataRecord, shape))) {
            return Throw.TypeError('a metadata hook argument must satisfy its declared shape');
          }
        }
        values.push(MetadataAsObject(supplied));
      }
      if ((name === 'validate' || name === 'quantize') && values.length > 0) values[0] = WithoutMetadata(values[0]);
      const result = EnsureCompletion(yield* Call(fn as never, Value.undefined, values));
      if (IsBudgetExhausted()) {
        return Throw.TypeError('the type evaluation budget was exhausted at $1', Value(`${LookupMetaTypeName(typeObject) ?? 'a meta type'}'s ${name} hook`));
      }
      return Q(result);
    } finally {
      ExitTypeComputation();
      EndTypeEvaluation();
    }
  } finally {
    if (parameterName !== undefined && base !== undefined) {
      popTypeParameterFrame();
    }
  }
}

/**
 * proposal-runtime-types #sec-primitive-operator-blocks: the IMPLICIT CAST
 * operator, "written as an operator whose name is a parameterization of the
 * primitive, which supplies the conversion ... from the bare primitive into a
 * parameterization".
 *
 * Keyed by the primitive the block names. A block may declare several, one per
 * parameterization it can produce, and the boundary picks the ones it needs:
 * "At a boundary, one is invoked FOR EACH META TYPE the required metadata
 * constrains and the supplied value's does not, and its absence is why such a
 * boundary is otherwise a type error."
 *
 * That sentence is the whole feature. `const v: Velocity = 10` is a type error
 * today not because 10 is unfit but because nothing supplies the crossing from
 * a bare `number` into the dimensions meta type; a cast declared on `number` is
 * what supplies it.
 */
export type PrimitiveCastCapture = {
  readonly Declaration: ParseNode.CaptureBinding,
  readonly FromDestination: boolean,
} & ({ readonly Kind: 'component', readonly Index: number } | { readonly Kind: 'metadata', readonly Domain: TypeRecord });

interface PrimitiveCast {
  readonly order: number;
  readonly declaration: object;
  readonly environment: object;
  readonly target: TypeRecord;
  readonly fn: Value;
  readonly captures: readonly PrimitiveCastCapture[];
}

const primitiveCasts = new WeakMap<object, Map<string, PrimitiveCast[]>>();
const nextPrimitiveCastOrder = new WeakMap<object, number>();

function castsForAgent(): Map<string, PrimitiveCast[]> {
  const agent = surroundingAgent as unknown as object;
  let table = primitiveCasts.get(agent);
  if (!table) {
    table = new Map();
    primitiveCasts.set(agent, table);
  }
  return table;
}

export function RegisterPrimitiveCast(typeName: string, target: TypeRecord, fn: Value, declaration: object, environment: object, captures: readonly PrimitiveCastCapture[] = []): void {
  const table = castsForAgent();
  const list = table.get(typeName) ?? [];
  // Checking and evaluation can prepare the same declaration again. That is
  // one candidate, not an ambiguous pair, and retains its original position.
  if (list.some((cast) => cast.declaration === declaration && cast.environment === environment)) return;
  const order = nextPrimitiveCastOrder.get(surroundingAgent) ?? 0;
  nextPrimitiveCastOrder.set(surroundingAgent, order + 1);
  list.push({ order, declaration, environment, target, fn, captures });
  table.set(typeName, list);
}

/** The casts a primitive declares, in declaration order. */
export function PrimitiveCastsFor(typeName: string): readonly PrimitiveCast[] {
  return castsForAgent().get(typeName) ?? [];
}

/** Read only the already established source/target descriptors. No type
 * producer, ordinary getter or body is evaluated to recover capture arguments. */
function PrimitiveCastBindings(cast: PrimitiveCast, source: TypeRecord, target: TypeRecord): Map<string, TypeRecord> {
  const frame = new Map<string, TypeRecord>();
  for (const capture of cast.captures) {
    const subject = capture.FromDestination ? target : source;
    const base = subject.Kind === 'parameterized' ? subject.Base : subject;
    let bound: TypeRecord | undefined;
    if (capture.Kind === 'component' && base.Kind === 'primitive') {
      const argument = base.Arguments?.[capture.Index] ?? PrimitiveParameterDefault(base.Name, capture.Index);
      bound = typeof argument === 'number'
        ? markValueParameterBinding({ Kind: 'literal', Value: Value(argument), Base: makePrimitive('number') }) : argument;
    } else if (capture.Kind === 'metadata') {
      const owner = MetaTypeForConstraint(capture.Domain);
      if (owner) {
        const metadata = subject.Kind === 'parameterized' ? subject.Metadata : {} as MetadataRecord;
        bound = markValueParameterBinding(metadataAsObjectRecord(MetadataPortion(metadata, owner, base),
          MetadataShape(owner, base) ?? capture.Domain));
      }
    }
    if (bound) bindTypeParameter(frame, capture.Declaration.BindingIdentifier.name, bound, capture.Declaration);
  }
  return frame;
}

/**
 * The crossing from a BARE primitive value into a parameterization, which is
 * ConvertParameterization's second arm seen from the outside: the value carries
 * nothing of the meta types the target constrains, and a cast supplies what it
 * lacks. Returns *undefined* where no cast applies, so the caller reports the
 * ordinary type error and nothing about an undeclared crossing changes.
 */
/**
 * Does a cast declared with target _castTarget_ cover a crossing into _target_?
 *
 * Exactly when they are the same type, OR when the cast names a META TYPE and
 * _target_ is a parameterization of the same base whose metadata that meta type
 * governs. `primitive float32 { operator float32.<Dimensions>() { … } }` is how
 * `primitivemetadata.md` declares the crossing, and it means every dimensioned
 * `float32` rather than one of them.
 *
 * `SameType` alone was the test, so the documented form matched NOTHING: a cast
 * target of `float32.<Dimensions>` is never the same type as a crossing target
 * of `float32.<{ m: 1 }>`. Declaring the cast therefore changed nothing, and a
 * `Vector3` of `Meter` fields had no zero-filled form - which
 * `primitivemetadata.md` names as what the memory-layout extension depends on.
 *
 * Coverage follows the meta type and does NOT become a blanket match: a cast
 * written against one parameterization, `float32.<{ m: 1 }>`, still covers only
 * that one, so `float32.<{ m: 2 }>` does not acquire a zero from it.
 */
/**
 * #sec-primitive-operator-blocks: a cast's base written with a component
 * capture, `complex.<E>`, covers the base of every parameterization of that
 * primitive: an open parameter stands for any argument in its position, and
 * every other argument must be the same.
 */
function OpenComponentsCover(castBase: TypeRecord, base: TypeRecord): boolean {
  if (castBase.Kind !== 'primitive' || base.Kind !== 'primitive' || castBase.Name !== base.Name) {
    return false;
  }
  const open = castBase.Arguments ?? [];
  const actual = base.Arguments ?? [];
  const isOpen = (a: unknown) => typeof a === 'object' && (a as TypeRecord).Kind === 'parameter';
  // Closed applications carry every argument, including declared defaults.
  if (actual.length !== open.length || !open.some(isOpen)) {
    return false;
  }
  return open.every((a, i) => {
    if (isOpen(a)) {
      return true;
    }
    if (i >= actual.length) {
      return false;
    }
    const b = actual[i];
    return typeof a === 'object' && typeof b === 'object' ? SameType(a as TypeRecord, b as TypeRecord) : a === b;
  });
}

export function CastCoversTarget(castTarget: TypeRecord, target: TypeRecord): boolean {
  if (SameType(castTarget, target)) {
    return true;
  }
  const metaType = (castTarget as { MetaType?: object }).MetaType;
  if (metaType === undefined || castTarget.Kind !== 'parameterized' || target.Kind !== 'parameterized') {
    return false;
  }
  if (!SameType(castTarget.Base, target.Base) && !OpenComponentsCover(castTarget.Base, target.Base)) {
    return false;
  }
  const metadata = (target as { Metadata?: MetadataRecord }).Metadata;
  if (metadata === undefined) {
    return false;
  }
  return MetaTypeGoverns(metadata, metaType, target.Base);
}

interface ImplicitCastPlan {
  readonly casts: readonly PrimitiveCast[];
  readonly failure?: 'missing' | 'ambiguous';
}

/** Select providers only for the owners the receiving operation requires. */
function PlanImplicitCastsForOwners(target: TypeRecord, fromNumber: boolean, owners: readonly (object | undefined)[]): ImplicitCastPlan {
  if (owners.length === 0) return { casts: [] };
  if (target.Kind !== 'parameterized' || target.Base.Kind !== 'primitive') {
    return { casts: [], failure: 'missing' };
  }
  const base = target.Base;
  const first = base.Arguments?.[0];
  const name = typeof first === 'number' ? `${base.Name}${first}` : base.Name;
  const keys = [...new Set(fromNumber ? ['number', name, base.Name] : [name, base.Name])];
  const candidates = keys.map((key) => PrimitiveCastsFor(key).filter((cast) => CastCoversTarget(cast.target, target)));
  const selected = new Set<PrimitiveCast>();
  let missing = false;
  for (const owner of owners) {
    let matches: PrimitiveCast[] = [];
    for (const bucket of candidates) {
      matches = bucket.filter((cast) => SameType(cast.target, target)
        || owner !== undefined && (cast.target as { MetaType?: object }).MetaType === owner);
      if (matches.length > 0) {
        const exact = matches.filter((cast) => SameType(cast.target, target));
        if (exact.length > 0) matches = exact;
        break;
      }
    }
    if (matches.length > 1) return { casts: [], failure: 'ambiguous' };
    if (matches.length === 0) missing = true;
    else selected.add(matches[0]);
  }
  // An exact declaration supplies the complete destination. It cannot be
  // sliced into a missing owner's contribution beside another selected body.
  if (selected.size > 1 && [...selected].some((cast) => SameType(cast.target, target))) {
    return { casts: [], failure: 'ambiguous' };
  }
  // A whole-target declaration may cover several owners; invoke that body once.
  const casts = [...selected].sort((a, b) => a.order - b.order);
  return { casts, ...(missing ? { failure: 'missing' as const } : {}) };
}

/** Select a complete bare crossing before running any cast body. */
export function PlanBareImplicitCasts(target: TypeRecord, fromNumber: boolean): ImplicitCastPlan {
  if (target.Kind !== 'parameterized' || target.Base.Kind !== 'primitive') return { casts: [] };
  const governing = GoverningMetaTypes(target.Metadata);
  const owners: (object | undefined)[] = governing.types.filter((owner) => MetaTypeGoverns(target.Metadata, owner, target.Base));
  // Unclaimed/base-form metadata needs an exact declaration. A written default
  // needs no per-owner cast, but retains the existing exact-target route.
  if (governing.unclaimed.length > 0 || owners.length === 0) owners.push(undefined);
  return PlanImplicitCastsForOwners(target, fromNumber, owners);
}

/** A body sees an advancing raw payload, but the original capture subjects. */
function* InvokePrimitiveCast(value: Value, cast: PrimitiveCast, source: TypeRecord, target: TypeRecord): ValueEvaluator {
  const frame = PrimitiveCastBindings(cast, source, target);
  pushTypeParameterFrame(frame);
  EnterOperatorBody();
  try {
    const raw: Value = Q(yield* Call(cast.fn as never, WithoutMetadata(value), []));
    const primitive: Value = raw instanceof ObjectValue && 'NumberData' in raw
      ? (raw as unknown as { NumberData: Value }).NumberData : raw;
    return Q(yield* RequireType(WithoutMetadata(primitive), RawOperatorResultType(target)));
  } finally {
    LeaveOperatorBody();
    popTypeParameterFrame();
  }
}

/** Retain an admitted numeric payload without mutating a source carrier. */
function StampNumericType(value: Value, t: TypeRecord): Value | ThrowCompletion | undefined {
  if (isTypedNumber(value)) {
    return t.Kind === 'primitive' && t.Name === 'number' ? Value(value.value) : new TypedNumberValue(value.value, t);
  }
  if (value instanceof NumberValue) {
    // Preserve the representation's negative zero, which R() erases.
    // eslint-disable-next-line @engine262/mathematical-value
    return new TypedNumberValue(value.numberValue(), t);
  }
  if (value instanceof BigIntValue) {
    return t.Kind === 'primitive' && t.Name === 'bigint' ? Value(R(value)) : TypedBigInt(R(value), t);
  }
  return StampFamilyValue(value, t);
}

/**
 * A fresh value of an object-represented numeric family carrying _t_.
 */
export function StampFamilyValue(value: Value, t: TypeRecord): Value | ThrowCompletion | undefined {
  const realm = surroundingAgent.currentRealmRecord;
  if (isComplexObject(value)) {
    const c = value as unknown as { ComplexReal: number, ComplexImaginary: number, ComplexComponent: unknown };
    const base = t.Kind === 'parameterized' ? t.Base : t;
    const component = base.Kind === 'primitive' && typeof base.Arguments?.[0] === 'object' ? base.Arguments[0] : c.ComplexComponent;
    return CreateComplexValue(c.ComplexReal, c.ComplexImaginary, component, realm, t);
  }
  if (isRationalObject(value)) {
    const r = value as unknown as { RationalNumerator: bigint, RationalDenominator: bigint };
    return CreateRationalValue(r.RationalNumerator, r.RationalDenominator, realm, t);
  }
  if (isDecimalObject(value)) {
    return value.DecimalSpecial === undefined
      ? CreateDecimalValue(value.DecimalSignificand, value.DecimalExponent, value.DecimalWidth, realm, t)
      : CreateDecimalSpecial(value.DecimalSpecial, value.DecimalWidth, realm, t);
  }
  if (isFloat128Object(value)) {
    const copy = Binary128ToFloat128(Float128ToBinary128(value), realm);
    (copy as { TypeRecord?: TypeRecord }).TypeRecord = t;
    return copy;
  }
  return undefined;
}

export function* ApplyImplicitCast(value: Value, t: TypeRecord): PlainEvaluator<Value | undefined> {
  // The raw-body rule reaches the CAST too, and not only the binary operators:
  // a cast body returning `this` has its return checked against the cast's own
  // target, which would invoke the cast it is defining. Suppressing it here is
  // what makes the body see a raw value, exactly as the clause says.
  if (IsInsideOperatorBody()) {
    return undefined;
  }
  // A DECIMAL, COMPLEX or RATIONAL SOURCE reaches a cast too. The guard admitted
  // only a typed number or a Number, which are the representations of the
  // integer and float families - so a value of a family with its OWN object
  // representation could not cross into a parameterization of its own base.
  //
  // `const d: decimal128 = 19.9; const p: Cents = d;` was refused for that
  // reason, falling past the cast arm to `CheckedConvertValue`'s membership
  // step, while `d := Cents` succeeded by another route and `const f: float32 =
  // 5; const m: Meter = f;` succeeded because a float IS a typed number.
  const hasOwnRepresentation = isDecimalObject(value) || isRationalObject(value) || isComplexObject(value);
  if (t.Kind !== 'parameterized'
    || !isTypedNumber(value) && !(value instanceof NumberValue) && !hasOwnRepresentation) {
    return undefined;
  }
  const base = t.Base;
  if (base.Kind !== 'primitive') {
    return undefined;
  }
  const plan = PlanBareImplicitCasts(t, value instanceof NumberValue);
  if (plan.failure === 'ambiguous') {
    return Throw.TypeError('more than one implicit cast supplies $1', Value(displayType(t)));
  }
  if (plan.casts.length === 0) return undefined;
  if (plan.failure === 'missing') {
    return Throw.TypeError('no implicit cast supplies every constrained meta type of $1', Value(displayType(t)));
  }
  const source = RuntimeTypeOf(value);
  let result: Value = value;
  for (const cast of plan.casts) {
    result = Q(yield* InvokePrimitiveCast(result, cast, source, t));
  }
  // Every intermediate result has its actual base representation. Attach the
  // destination only after the complete pipeline; the caller validates it.
  return StampNumericType(result, t) ?? result;
}

/**
 * #sec-primitive-metadata: ConvertParameterization. The crossing between two
 * parameterizations of one base.
 *
 * Each meta type gates the crossing independently, and the clause gives exactly
 * two ways through: `subtype` admits it, or the value carries nothing of that
 * meta type and a cast supplies what it lacks. `Meter` reaches `Kilometer` by the
 * first, the exponents agreeing and only the ratio differing; a bare value
 * reaches a bounds meta type only by the second, which is where a bound is
 * actually enforced, since `subtype` cannot prove an unconstrained value
 * non-negative.
 *
 * NOTE that `subtype` IS callable here, unlike from IsSubtype. A conversion is
 * already an effectful operation, so running a hook inside it costs nothing
 * structurally; it is the synchronous subtype RELATION that cannot call one.
 */
/**
 * The check a cast's result still faces, which a cast does not bypass.
 *
 * This asked MEMBERSHIP, and membership
 * is the wrong question here by exactly one arm. #sec-primitive-metadata's
 * ConvertParameterization runs, at its second way through, only
 * "If _M_ defines `validate` and it does not hold of _v_ and _tp_, throw" - the
 * hook, CONDITIONED ON DEFINEDNESS. IsOfType answers *false* for a meta type
 * that defines none, because that is the brand rule, "which is what makes a
 * brand a brand" - so asking membership here re-applied the very gate the cast
 * had just satisfied, and refused the crossing the clause sanctions:
 * `const v: Velocity = 10;` "compiles exactly where `number` declares a cast
 * into the dimensions meta type", and the design's `Dimensions` declares no
 * `validate` at all ("dimensions constrain type compatibility, not value
 * ranges"). The engine's own fixture hid this by giving its meta type a
 * `validate` returning *true*, which the design's does not have.
 *
 * The intent the old comment recorded is right and is kept: a cast is a way IN,
 * not a way past. `validate` still judges the result, which is where a bound is
 * enforced - a cast into a bounds meta type still refuses an out-of-range
 * value. What changed is that a meta type offering no judgment now admits,
 * rather than refusing on the strength of a rule about BARE values that a cast
 * result is no longer one of.
 */
export function* RequireTypeAfterCast(value: Value, t: TypeRecord): ValueEvaluator {
  if (t.Kind !== 'parameterized') {
    const ok = Q(yield* IsOfType(value, t));
    return ok ? value : Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  // The value must still be one of the BASE: a cast supplies metadata, not a
  // different primitive.
  if (!Q(yield* IsOfType(value, t.Base))) {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  const { types: governing } = GoverningMetaTypes(t.Metadata);
  for (const metaType of governing) {
    if (!MetaTypeGoverns(t.Metadata, metaType, t.Base)) {
      // The judgment's sit-out: a portion equal to the default constrains
      // nothing, so the meta type takes no part in the crossing either.
      continue;
    }
    const verdict = Q(yield* ApplyValidateHook(metaType, value, MetadataPortion(t.Metadata, metaType), t.Base));
    // *undefined* is "this meta type defines no `validate`", which the clause's
    // step reads as nothing to check rather than as a refusal.
    if (verdict === false) {
      const named = LookupMetaTypeName(metaType) ?? 'a meta type';
      const described = Q(yield* DescribePortion(metaType, MetadataPortion(t.Metadata, metaType)));
      if (described !== undefined) {
        return Throw.TypeError('$1 does not admit $2', Value(named), Value(described));
      }
      return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
    }
  }
  // A hook declared against the BASE judges the whole metadata, as it does in
  // IsOfType's parameterized arm.
  const baseVerdict = Q(yield* ApplyValidateHook(GetTypeObject(t.Base), value, t.Metadata, t.Base));
  if (baseVerdict === false) {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  return value;
}

/**
 * The crossing of a value carrying NO metadata into a parameterization, which
 * is the algorithm of #sec-metadata-conversion applied with a _from_ whose
 * every portion is its meta type's `default`.
 *
 * The crossing model needs it separately from
 * CheckedConvertValue. That operation is a BOUNDARY, and a boundary reached at
 * run time admits a value that is already of the target
 * (#table-check-sites defers to RequireType, which is membership), so a bare
 * zero passes it wherever `validate` says the zero is in range - with or
 * without a cast. A DEFAULT is not a boundary crossing of a value the program
 * produced; it is the clause's own ConvertParameterization call, and the clause
 * offers "exactly two ways through: `subtype` admits it, or the value carries
 * nothing of that meta type and a cast supplies what it lacks". Membership is
 * not among them, which is what makes `let w: T;` and `let w: T = 0;` agree.
 */
export function* CrossBareValueIntoParameterization(value: Value, t: TypeRecord & { Kind: 'parameterized' }, whereOutcome?: { abrupt: globalThis.Set<Value> }): ValueEvaluator {
  // The second way through, tried first because it is the one that can supply
  // what the value lacks; RequireTypeAfterCast then runs `validate` over the
  // result, which is what the cast costs.
  const cast = Q(yield* ApplyImplicitCast(value, t));
  if (cast !== undefined) {
    return Q(yield* RequireTypeAfterCast(cast, t));
  }
  // The first way: every meta type the target constrains must admit the
  // crossing from its own `default`, which is the portion a value carrying
  // nothing has. MetadataPortion of *undefined* is that copy of the default.
  const { types: governing } = GoverningMetaTypes(t.Metadata);
  for (const metaType of governing) {
    if (!MetaTypeGoverns(t.Metadata, metaType, t.Base)) {
      continue;
    }
    // "No metadata" is the EMPTY RECORD. `Value.undefined` spelled it only
    // because the parameter was `Value` and the body tests
    // `typeof metadata !== 'object'`; both mean absence, and this one says so
    // in the slot's own language.
    if (IsWhereMetaType(metaType)) {
      const predicate = (t.Metadata as { where?: ObjectValue }).where;
      if (predicate) {
        const verdict = EnsureCompletion(yield* EvaluateWherePredicate(predicate, value));
        if (verdict.Type !== 'normal') {
          if (whereOutcome) whereOutcome.abrupt.add(verdict.Value);
          return verdict;
        }
        if (!verdict.Value) return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
      }
      continue;
    }
    const fp = MetadataPortion(EMPTY_METADATA, metaType);
    const tp = MetadataPortion(t.Metadata, metaType);
    const admits = Q(yield* ApplyMetaHook(metaType, 'subtype', [fp, tp], t.Base));
    if (admits !== Value.true) {
      const named = LookupMetaTypeName(metaType) ?? 'a meta type';
      const described = Q(yield* DescribePortion(metaType, tp));
      if (described !== undefined) {
        return Throw.TypeError('$1 does not admit $2', Value(named), Value(described));
      }
      return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
    }
  }
  // Every meta type admitted, so the value has crossed and is AT the target -
  // which this engine says by carrying the record, as ApplyImplicitCast does
  // for the other way through. Returning it unstamped left the caller holding a
  // bare zero that its own annotation then refused, which is the very shape of
  // failure this records.
  if (isTypedNumber(value)) {
    return new TypedNumberValue(value.value, t);
  }
  if (value instanceof NumberValue) {
    return new TypedNumberValue(R(value) as number, t);
  }
  return value;
}

/** Scaling is an abstract numeric-domain operation, not mixed-language `*`.
 * Keep the exact fraction until the target's single rounding step.
 */
export function* ScaleMetadataValue(value: Value, n: bigint, d: bigint, base: TypeRecord, negativeFactorZero = false): ValueEvaluator {
  if (n === d) return value;
  if (base.Kind !== 'primitive') return Throw.TypeError('metadata scaling requires a numeric base');
  const x = exactNumericValue(value);
  if (!x) return Throw.TypeError('metadata scaling requires a numeric value');
  if (x.kind === 'complex' && isComplexObject(value)) {
    const component = value.ComplexComponent as TypeRecord;
    const width = component.Kind === 'primitive' && component.Name === 'float32' ? 32 : 64;
    const scale = (part: number): number => {
      const exact = exactNumericValue(Value(part));
      if (!exact || exact.kind !== 'finite') return part * roundRationalToBinaryFloat(n, d, 64);
      const result = roundRationalToBinaryFloat(exact.n * n, exact.d * d, width);
      return result === 0 && ((part < 0 || Object.is(part, -0)) !== (n < 0n || negativeFactorZero)) ? -0 : result;
    };
    return CreateComplexValue(scale(value.ComplexReal), scale(value.ComplexImaginary), component, surroundingAgent.currentRealmRecord, base);
  }
  if (x.kind === 'complex') return Throw.TypeError('metadata scaling requires a real factor');
  if (x.kind !== 'finite') {
    const scaled = x.kind === 'nan' || n === 0n ? NaN : (x.sign * (n < 0n ? -1 : 1)) * Infinity;
    return Q(yield* ConvertValue(Value(scaled), base));
  }
  const numerator = x.n * n;
  const denominator = x.d * d;
  const negativeInput = x.n < 0n || (isFloat128Object(value) && value.Float128Sign < 0)
    || ((value instanceof NumberValue || isTypedNumber(value)) && Object.is(value instanceof NumberValue ? R(value) : value.value, -0));
  const negativeZero = numerator === 0n && (negativeInput !== (n < 0n || negativeFactorZero));
  const realm = surroundingAgent.currentRealmRecord;
  if (base.Name === 'rational') return Q(CreateRationalValue(numerator, denominator, realm, base));
  if (base.Name === 'float128') return Binary128ToFloat128(negativeZero ? { cls: 'finite', sign: -1, sig: 0n, exp: 0 } : float128FromRational(numerator, denominator), realm);
  if (base.Name.startsWith('decimal')) {
    const width = Number(base.Name.slice(7)) as 32 | 64 | 128;
    return Q(DecimalFromResult({ parts: DecimalFromRational(numerator, denominator, width), width }, realm));
  }
  if (base.Name === 'bigint') return Value(numerator / denominator);
  if (isIntegerTypeName(base.Name)) return new TypedNumberValue(wrapToType(numerator / denominator, base), base);
  if (base.Name === 'number' || isFloatTypeName(base.Name)) {
    const width = base.Name === 'number' ? 64 : Number(base.Name.slice(5)) as 16 | 32 | 64;
    let scaled = roundRationalToBinaryFloat(numerator, denominator, width);
    if (negativeZero) scaled = -0;
    return base.Name === 'number' ? Value(scaled) : new TypedNumberValue(scaled, base);
  }
  return Throw.TypeError('metadata scaling is unavailable for $1', Value(displayType(base)));
}

/** Operand admission is not repeated-capture equality. Only written portions
 * constrain the operand; unrelated metadata is transported by conversion.
 * `knownValue` distinguishes a plain value from the broad bare type in ranking.
 */
export function* MetadataOperandAdmits(from: TypeRecord, to: TypeRecord, knownValue = true): PlainEvaluator<boolean> {
  if (SameType(from, to)) return true;
  if (from.Kind === 'primitive' && to.Kind === 'primitive' && from.Name === 'vector' && to.Name === 'vector') {
    return from.Arguments[1] === to.Arguments[1]
      && (yield* MetadataOperandAdmits(from.Arguments[0] as TypeRecord, to.Arguments[0] as TypeRecord, knownValue));
  }
  if (to.Kind !== 'parameterized') return IsSubtype(from, to, []);
  const base = from.Kind === 'parameterized' ? from.Base : from;
  if (!SameType(base, to.Base) || (!knownValue && from.Kind !== 'parameterized')) return false;
  const source = from.Kind === 'parameterized' ? from.Metadata : EMPTY_METADATA;
  for (const metaType of GoverningMetaTypes(to.Metadata).types) {
    const fp = MetadataPortion(source, metaType);
    const tp = MetadataPortion(to.Metadata, metaType);
    if (!SameMetadata(fp, tp)) {
      const admits = Q(yield* ApplyMetaHook(metaType, 'subtype', [fp, tp], to.Base));
      if (admits !== Value.true) return false;
    }
  }
  return GoverningMetaTypes(to.Metadata).unclaimed.length === 0 || SameMetadata(source, to.Metadata);
}

/** Exactness compares only the requirements a parameter actually pins. */
export function MetadataOperandExact(from: TypeRecord, to: TypeRecord): boolean {
  if (from.Kind === 'primitive' && to.Kind === 'primitive' && from.Name === 'vector' && to.Name === 'vector') {
    return from.Arguments[1] === to.Arguments[1] && MetadataOperandExact(from.Arguments[0] as TypeRecord, to.Arguments[0] as TypeRecord);
  }
  if (to.Kind !== 'parameterized') return SameType(from.Kind === 'parameterized' ? from.Base : from, to);
  if (!SameType(from.Kind === 'parameterized' ? from.Base : from, to.Base)) return false;
  const source = from.Kind === 'parameterized' ? from.Metadata : EMPTY_METADATA;
  const pinned = GoverningMetaTypes(to.Metadata);
  return pinned.types.every((m) => SameMetadata(MetadataPortion(source, m), MetadataPortion(to.Metadata, m)))
    && (pinned.unclaimed.length === 0 || SameMetadata(source, to.Metadata));
}

/** Combine independent pinned requirements; a conflicting owner has no plan. */
export function MergeMetadataOperandRequirements(a: TypeRecord, b: TypeRecord): TypeRecord | undefined {
  if (SameType(a, b)) return a;
  if (a.Kind === 'primitive' && b.Kind === 'primitive' && a.Name === 'vector' && b.Name === 'vector' && a.Arguments[1] === b.Arguments[1]) {
    const lane = MergeMetadataOperandRequirements(a.Arguments[0] as TypeRecord, b.Arguments[0] as TypeRecord);
    return lane ? { ...a, Arguments: [lane, a.Arguments[1]] } : undefined;
  }
  if (a.Kind !== 'parameterized' || b.Kind !== 'parameterized' || !SameType(a.Base, b.Base)) return undefined;
  const owners = GoverningMetaTypes(a.Metadata).types;
  for (const m of GoverningMetaTypes(b.Metadata).types) {
    if (owners.includes(m) && !SameMetadata(MetadataPortion(a.Metadata, m), MetadataPortion(b.Metadata, m))) return undefined;
  }
  const merged = { ...a.Metadata, ...b.Metadata };
  return { ...a, Metadata: Object.freeze(merged) };
}

/** Convert the selected argument once, including vector lanes. */
export function* ConvertMetadataOperand(value: Value, target: TypeRecord): ValueEvaluator {
  const source = RuntimeTypeOf(value);
  if (value instanceof VectorValue && target.Kind === 'primitive' && target.Name === 'vector') {
    const lanes: Value[] = [];
    for (const lane of (value as VectorValue).lanes) {
      lanes.push(Q(yield* ConvertMetadataOperand(lane, target.Arguments[0] as TypeRecord)));
    }
    return new VectorValue(lanes, target);
  }
  if (target.Kind !== 'parameterized' || SameType(source, target)) return value;
  if (source.Kind !== 'parameterized') return Q(yield* CheckedConvertValue(value, target));
  return Q(yield* ConvertParameterization(value, source, target));
}

interface ParameterizationConversionPlan {
  readonly participating: readonly object[];
  readonly quantizing: readonly object[];
  readonly required: readonly object[];
  readonly casts: readonly PrimitiveCast[];
  readonly failure?: 'missing' | 'ambiguous' | 'incompatible';
  readonly refusedOwner?: object;
}

/** Decide admission and providers without invoking a conversion body. Subtype
 * hooks use the original portions; a declared conversion is not a subtype. */
export function* PlanParameterizationConversion(from: TypeRecord & { Kind: 'parameterized' }, to: TypeRecord & { Kind: 'parameterized' }): PlainEvaluator<ParameterizationConversionPlan> {
  const empty = { participating: [], quantizing: [], required: [], casts: [] };
  if (!SameType(from.Base, to.Base)) return { ...empty, failure: 'incompatible' };
  const mentioned = new Set([
    ...GoverningMetaTypes(from.Metadata).types,
    ...GoverningMetaTypes(to.Metadata).types,
  ]);
  // Protocol order follows established declarations, not metadata key order.
  const governing = [...new Set(claimsForAgent().values())].filter((owner) => mentioned.has(owner));
  const pinned = new Set(GoverningMetaTypes(to.Metadata).types);
  const participating = governing.filter((owner) => pinned.has(owner)
    && (MetaTypeGoverns(from.Metadata, owner, from.Base) || MetaTypeGoverns(to.Metadata, owner, to.Base)));
  const quantizing = governing.filter((owner) => MetaTypeGoverns(to.Metadata, owner, to.Base));
  const required: object[] = [];
  for (const owner of participating) {
    const fp = MetadataPortion(from.Metadata, owner, from.Base);
    const tp = MetadataPortion(to.Metadata, owner, to.Base);
    const admits = Q(yield* ApplyMetaHook(owner, 'subtype', [fp, tp], to.Base));
    if (admits === Value.true) continue;
    if (MetaTypeGoverns(from.Metadata, owner, from.Base)) {
      return { participating, quantizing, required, casts: [], failure: 'incompatible', refusedOwner: owner };
    }
    required.push(owner);
  }
  // A base-form judgment is additional; a key-owner cast cannot bypass it.
  const baseOwner = GetTypeObject(to.Base);
  const baseVerdict = Q(yield* ApplyMetaHook(baseOwner, 'subtype', [from.Metadata, to.Metadata], to.Base));
  if (baseVerdict !== undefined && baseVerdict !== Value.true) {
    return { participating, quantizing, required, casts: [], failure: 'incompatible', refusedOwner: baseOwner };
  }
  const plan = PlanImplicitCastsForOwners(to, false, required);
  return { participating, quantizing, required, ...plan };
}

export function* ConvertParameterization(value: Value, from: TypeRecord, to: TypeRecord): ValueEvaluator {
  if (from.Kind !== 'parameterized' || to.Kind !== 'parameterized') {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(to)));
  }
  const plan = Q(yield* PlanParameterizationConversion(from, to));
  if (plan.failure === 'ambiguous') {
    return Throw.TypeError('more than one implicit cast supplies $1', Value(displayType(to)));
  }
  if (plan.failure) {
    const owner = plan.refusedOwner;
    if (owner) {
      const named = LookupMetaTypeName(owner) ?? 'a meta type';
      const fd = Q(yield* DescribePortion(owner, MetadataPortion(from.Metadata, owner, from.Base)));
      const td = Q(yield* DescribePortion(owner, MetadataPortion(to.Metadata, owner, to.Base)));
      if (fd !== undefined && td !== undefined) {
        return Throw.TypeError('$1 does not admit converting $2 to $3', Value(named), Value(fd), Value(td));
      }
      return Throw.TypeError('$1 does not admit converting $2 to $3', Value(named), Value(displayType(from)), Value(displayType(to)));
    }
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(to)));
  }
  if (plan.casts.length > 0 && IsInsideOperatorBody()) {
    return Throw.TypeError('an implicit cast cannot re-enter an operator body');
  }
  let converted: Value = value;
  for (const cast of plan.casts) {
    converted = Q(yield* InvokePrimitiveCast(converted, cast, from, to));
    // This protocol retains its cast-stage check as well as final validation
    // after scaling, quantization and source-portion transport.
    for (const owner of plan.required) {
      if (!SameType(cast.target, to) && (cast.target as { MetaType?: object }).MetaType !== owner) continue;
      const portion = MetadataPortion(to.Metadata, owner, to.Base);
      const verdict = Q(yield* ApplyValidateHook(owner, converted, portion, to.Base));
      if (verdict === false) {
        const named = LookupMetaTypeName(owner) ?? 'a meta type';
        const described = Q(yield* DescribePortion(owner, portion));
        if (described !== undefined) return Throw.TypeError('$1 does not admit $2', Value(named), Value(described));
        return Throw.TypeError('$1 is not assignable to $2', converted, Value(displayType(to)));
      }
    }
  }
  const { participating, quantizing } = plan;
  const pinned = new Set(GoverningMetaTypes(to.Metadata).types);
  // The factor is the product over every meta type that defines one, so two
  // independent scalings compose rather than one winning.
  let numerator = 1n;
  let denominator = 1n;
  let exactFactor = false;
  let negativeFactor = false;
  for (const metaType of participating) {
    const f = Q(yield* ApplyMetaHook(metaType, 'conversionFactor', [
      MetadataPortion(from.Metadata, metaType),
      MetadataPortion(to.Metadata, metaType),
    ], to.Base));
    if (f === undefined) continue;
    const ratio = exactNumericValue(f);
    if (!ratio || ratio.kind !== 'finite') return Throw.TypeError('$1', `${LookupMetaTypeName(metaType) ?? 'a meta type'}'s conversionFactor hook must return a finite real numeric value`);
    numerator *= ratio.n;
    denominator *= ratio.d;
    negativeFactor = negativeFactor !== (ratio.n < 0n || (isFloat128Object(f) && f.Float128Sign < 0)
      || ((f instanceof NumberValue || isTypedNumber(f)) && Object.is(f instanceof NumberValue ? R(f) : f.value, -0)));
    const factorType = RuntimeTypeOf(f);
    const factorBase = factorType.Kind === 'parameterized' ? factorType.Base : factorType;
    exactFactor ||= !(f instanceof NumberValue)
      && !(factorBase.Kind === 'primitive' && ['float16', 'float32', 'float64'].includes(factorBase.Name));
  }
  const identityFactor = numerator === denominator;
  // The protocol explicitly presents rational64 where the exact product fits.
  // Keep that bounded presentation when it fits, otherwise use the unbounded
  // rational domain. The payload calculation itself uses the exact fraction.
  let factorValue: Value;
  if (exactFactor) {
    const presentation = rationalPartsFitWidth(numerator, denominator, 64)
      ? makePrimitive('rational', [64]) : makePrimitive('rational', [makePrimitive('bigint')]);
    factorValue = Q(CreateRationalValue(numerator, denominator, surroundingAgent.currentRealmRecord, presentation));
  } else {
    factorValue = Value(numerator === 0n && negativeFactor ? -0 : roundRationalToBinaryFloat(numerator, denominator, 64));
  }
  converted = Q(yield* ScaleMetadataValue(converted, numerator, denominator, to.Base, numerator === 0n && negativeFactor));
  for (const metaType of quantizing) {
    const q = Q(yield* ApplyMetaHook(metaType, 'quantize', [
      converted,
      MetadataPortion(to.Metadata, metaType),
    ], to.Base));
    if (q !== undefined) {
      if (!Q(yield* IsOfType(q, to.Base))) return Throw.TypeError('$1', `${LookupMetaTypeName(metaType) ?? 'a meta type'}'s quantize hook must return a value of the numeric base`);
      converted = q;
    }
  }
  // A portion the TARGET does not constrain is carried through the source meta
  // type's `rescale` with the conversion's factor, and DROPPED where the meta
  // type defines none.
  //
  // The conversion site needs its own rule and had none. The merge rule beside
  // it contributes a default for an unmentioned meta type because "carrying the
  // receiver's other portions through instead would silently keep a bound the
  // operation may have invalidated" - but that reasons about an operation that
  // computes a NEW quantity. A conversion RE-EXPRESSES the same one: 5 km is
  // 5000 m, and a bound of `0..=10` kilometres is `0..=10000` metres, so the
  // constraint is not invalidated but translated. `rescale` is the hook written
  // to translate it.
  //
  // Absence means "cannot say", not "unchanged": carrying a bound through
  // unscaled would keep `0..=10` on a value that is now 5000, which `validate`
  // then rejects for a constraint the program never wrote. A meta type whose
  // constraint IS factor-invariant, like a non-zero flag, says so by defining
  // `rescale` as the identity.
  // Annotated as the slot's own type, not
  // `Value`: this local is compared against `to.Metadata` by IDENTITY below, to
  // ask whether the rescale loop replaced it. An over-narrow annotation made
  // that comparison span two types and reported as TS2367, "comparison appears
  // to be unintentional" - a false alarm from the annotation, not a defect in
  // the comparison, which is exactly the check it looks like.
  let targetMetadata: MetadataRecord = to.Metadata;
  {
    const carriedOver: Record<string | symbol, unknown> = Object.create(null);
    const source = to.Metadata as unknown as Record<string | symbol, unknown>;
    for (const key of MetadataKeys(source)) {
      carriedOver[key] = source[key];
    }
    let carriedAny = false;
    for (const metaType of GoverningMetaTypes(from.Metadata).types) {
      if (pinned.has(metaType)) {
        continue; // the target constrains it; the target's portion wins
      }
      if (!identityFactor && LookupMetaHook(metaType, 'rescale') === undefined) {
        continue; // declined to say, so the portion is dropped
      }
      const rescaled = identityFactor ? MetadataAsObject(MetadataPortion(from.Metadata, metaType)) : Q(yield* ApplyMetaHook(metaType, 'rescale', [
        MetadataPortion(from.Metadata, metaType), factorValue,
      ], to.Base));
      if (rescaled === undefined) return Throw.TypeError('a required rescale hook produced no result');
      const shape = MetadataShape(metaType, to.Base);
      const portion = NormalizeMetadataRecord(Q(yield* SnapshotMetadataValue(rescaled, true, 'a rescale hook result')), shape, to.Base) as unknown as Record<string | symbol, unknown>;
      if (shape) {
        const valid = Q(yield* MetadataSatisfiesShape(portion as MetadataRecord, shape));
        if (!valid) return Throw.TypeError('$1', `${LookupMetaTypeName(metaType) ?? 'a meta type'}'s rescale hook must return its metadata shape`);
      }
      if (portion && typeof portion === 'object') {
        for (const key of MetadataKeys(portion)) {
          carriedOver[key] = portion[key];
          carriedAny = true;
        }
      }
    }
    if (carriedAny) {
      targetMetadata = Object.freeze(carriedOver) as unknown as MetadataRecord;
    }
  }
  const carriedType = targetMetadata === to.Metadata
    ? to
    : { Kind: 'parameterized', Base: to.Base, Metadata: targetMetadata } as unknown as typeof to;
  // The result is a value of the target parameterization and CARRIES it, so a
  // chained crossing still has a `from` to gate on and `is` sees the
  // parameterization; membership treats the carried record as its base (the
  // branding rule), so the value is a value of the base everywhere the base is
  // asked for.
  converted = Q(StampNumericType(converted, carriedType)) ?? converted;
  return Q(yield* RequireTypeAfterCast(converted, carriedType));
}

/**
 * This looked the hook up itself and
 * called it, so a hook was invoked from TWO operations rather than one - and
 * `validate` is among the hooks most likely to carry an annotation, so anything
 * placed in ApplyMetaHook missed exactly the hook a reader would test with.
 *
 * It also missed the EVALUATION BUDGET. ApplyMetaHook meters it, with a comment
 * saying why - "this is where the type machinery runs USER CODE, so it is where
 * the meter belongs" - and this path had neither the exhaustion check nor the
 * step consumption, so a `validate` hook ran unmetered. Delegating closes that
 * as a side effect rather than as a second change.
 *
 * What stays here is the only thing that differed: the return conversion, since
 * `validate` answers a Boolean where the other hooks answer a Value.
 */
export function* ApplyValidateHook(typeObject: object, value: Value, metadata: MetadataRecord, base: TypeRecord | undefined): PlainEvaluator<boolean | undefined> {
  // CORRECTED. `ApplyMetaHook` already maps
  // `MetadataAsObject` over every argument at its `Call` (see above), so
  // converting here as well would be a second, redundant conversion. The cast
  // is what the site actually needs: `ApplyMetaHook` takes `readonly Value[]`
  // because it serves every hook, most of which never see metadata, and the
  // record becomes an object inside it.
  //
  // An earlier reading chose "convert at the call sites" over "widen the shared
  // signature", having found `MetadataAsObject` and read it as a converter the
  // CALLERS should apply. It is one the callee already applies. A mutation test
  // caught it: removing the call-site conversion changed nothing, because the
  // conversion downstream was doing the work.
  const result = Q(yield* ApplyMetaHook(typeObject, 'validate', [value, metadata as unknown as Value], base));
  if (result === undefined) {
    return undefined;
  }
  return result === Value.true;
}

/**
 * proposal-runtime-types: a parameterization's metadata is STORED as a host
 * record, a frozen null-prototype object whose values are ECMAScript values, so
 * that SameMetadata can compare two parameterizations structurally without
 * allocating an object or running user code on an interning path.
 *
 * A hook is user code and must receive an ECMAScript object instead. Handing it
 * the host record put a non-Value into an argument list, which failed Call's own
 * assertion and brought the engine down rather than throwing: `(1 := float32) is
 * float32.<{ a: 1 }>` with a `validate` hook declared crashed the host. The
 * conversion belongs here, at the one boundary where the record reaches a
 * program, and not in the storage, which the comparison path depends on.
 */
export function MetadataAsObject(metadata: Value | MetadataRecord): Value {
  if (metadata === null || typeof metadata !== 'object') {
    return metadata as Value;
  }
  // An engine Value is a host object too, so the two are told apart by shape
  // rather than by typeof: a nested metadata record is built with a null
  // prototype and a list is a real Array, and everything else reaching here is
  // already a Value and is handed over untouched. Recursing into a Value instead
  // would rebuild it out of its own internal fields.
  // table-metadata-values: a pattern is carried as source and flags, and a hook
  // that reads one is handed a RegExp built from those. Materializing here, at
  // the one boundary where metadata reaches a program, is what keeps the carried
  // form structural and therefore comparable. The test precedes the shape guard
  // below because a pattern IS one of the host records that guard lets through.
  const pattern = metadata as unknown as { __pattern?: boolean, source?: string, flags?: string };
  if (pattern.__pattern === true) {
    return X(RegExpCreate(Value(pattern.source ?? ''), Value(pattern.flags ?? '')));
  }
  // table-metadata-values: a range is carried as its endpoints and their bounds,
  // and a hook that reads one is handed a Range built from those. Materialized
  // here for the same reason a pattern is: the carried form stays structural, so
  // one range written in two modules is one type, while a hook still receives a
  // value with the operations `RangeBounds` gives it.
  const range = metadata as unknown as {
    __range?: boolean, start?: NumberValue, end?: NumberValue,
    startBound?: 'closed' | 'open', endBound?: 'closed' | 'open',
  };
  if (range.__range === true) {
    return CreateRangeObject(range.start, range.end, range.startBound, range.endBound, surroundingAgent.currentRealmRecord);
  }
  if (!Array.isArray(metadata) && Object.getPrototypeOf(metadata) !== null) {
    // Already a Value - an engine object is a host object too, so the guard
    // above tells them apart by prototype rather than by typeof.
    return metadata as Value;
  }
  // A metadata value nests (table-metadata-values), so the conversion must too.
  // Converting only the top level left host records and host arrays sitting in
  // the properties, and the first thing a hook did with one, even `typeof`,
  // reached a value the engine has no case for.
  if (Array.isArray(metadata)) {
    const arr = X(ArrayCreate(metadata.length));
    for (let i = 0; i < metadata.length; i += 1) {
      X(CreateDataPropertyOrThrow(arr, Value(String(i)), MetadataAsObject(metadata[i] as Value)));
    }
    return arr;
  }
  const obj = OrdinaryObjectCreate(surroundingAgent.currentRealmRecord.Intrinsics['%Object.prototype%']);
  for (const [key, v] of MetadataEntries<Value>(metadata)) {
    X(CreateDataPropertyOrThrow(obj, propertyKeyValue(MetadataKey(key)), MetadataAsObject(v)));
  }
  return obj;
}

// proposal-runtime-types: parameter and return boundaries. Both read the
// annotations off the function's code node and are complete no-ops when none
// are present, so an unannotated function keeps its exact behaviour and cost.
export interface AnnotatedFunction {
  readonly FormalParameters?: unknown;
  readonly ECMAScriptCode?: unknown;
}

/** A conversion target is also the operator's result contract. Keep the
 * original type node so resolution uses the active declaration/capture frame. */
export function ConversionResultTypeNode(fn: AnnotatedFunction): ParseNode.Type | undefined {
  const declaration = (fn.ECMAScriptCode as { parent?: ParseNode } | undefined)?.parent;
  return declaration?.type === 'OperatorDefinition' && !declaration.OperatorName
    ? declaration.Type ?? undefined : undefined;
}

function returnAnnotationOf(fn: AnnotatedFunction): ParseNode.TypeAnnotation | null | undefined {
  // The return annotation sits on the declaration, which is the code node's
  // parent (the body is the child that carries no annotation).
  const code = fn.ECMAScriptCode as { parent?: { TypeAnnotation?: ParseNode.TypeAnnotation | null } } | null | undefined;
  const annotation = code?.parent?.TypeAnnotation;
  // A NARROWING PREDICATE annotates what a *true* answer PROVES, not what the
  // function returns (#sec-declared-narrowing): `function isFish(pet: Pet): pet
  // is Fish` returns a `boolean`. Reading its `Type` as the return type made
  // every such function throw at its own `return`, since `false` is not a
  // `Fish`. The boundary has nothing of its own to check here - a `boolean`
  // return needs no conversion - so the annotation is dropped.
  if (annotation && (annotation as { NarrowsTarget?: string }).NarrowsTarget !== undefined) {
    return null;
  }
  return annotation;
}

const contextualGeneratorFunctions = new WeakMap<object, TypeRecord>();

/** #sec-do-generator-expressions: keep the instantiated contextual protocol per closure. */
export function SetContextualGeneratorType(fn: object, type: TypeRecord): void {
  contextualGeneratorFunctions.set(fn, type);
}

const generatorProtocolTypes = new WeakMap<object, TypeRecord>();

/** #sec-generator-types: resolve the protocol while the generator's bindings are in scope. */
export function SetGeneratorProtocolType(generator: ObjectValue, declared: TypeRecord | null, isAsync: boolean): void {
  const protocol = declared ? generatorDeclaredType(declared, isAsync) : null;
  if (protocol) generatorProtocolTypes.set(generator, protocol);
}

/** #sec-iteration-types: next has an optional N argument, checked before resumption. */
export function* EnforceGeneratorNextArgument(generator: Value, value: Value): ValueEvaluator {
  const protocol = generatorProtocolTypes.get(generator);
  const nextType = protocol ? generatorParameters(protocol)?.Next : null;
  if (!nextType || nextType.Kind === 'any' || value === Value.undefined) return value;
  return Q(yield* RequireType(value, nextType));
}

// An admitted external completion belongs to one generator. Its identity,
// rather than its payload or a per-generator flag, survives normal finally
// blocks and suspension without excusing a replacement body return.
const generatorReturnCompletions = new WeakMap<ReturnCompletion, object>();

/** #sec-generator-return-admission: optional R is an input, not the body return. */
export function* AdmitGeneratorReturn(generator: Value, value: Value): PlainEvaluator<ReturnCompletion> {
  const protocol = generatorProtocolTypes.get(generator);
  const target = protocol ? generatorParameters(protocol)?.Return : null;
  if (target && target.Kind !== 'any' && value !== Value.undefined) {
    value = Q(yield* RequireType(value, target));
  }
  const completion = new Completion({ Type: 'return', Value: value, Target: undefined });
  generatorReturnCompletions.set(completion, generator);
  return NormalCompletion(completion);
}

export function IsAdmittedGeneratorReturn(generator: Value, completion: object): boolean {
  return completion instanceof ReturnCompletion && generatorReturnCompletions.get(completion) === generator;
}

/**
 * Checks a yielded value against the enclosing generator's declared YIELD type.
 *
 * `sec-generator-types`: "a
 * generator's annotation types the values the iterator YIELDS". Nothing checked
 * them - `function* g(): uint8 { yield 'nope'; }` ran and `.next().value` was
 * the String.
 *
 * The declared type is read from the RUNNING function rather than passed in,
 * because a `yield` is an expression and has no other route to its generator.
 * `generatorDeclaredType` turns the annotation into `Generator.<Y, R, N>` -
 * that mapping already existed - and _Y_ is the first argument.
 */
export function* EnforceYieldType(value: Value, isAsync: boolean): ValueEvaluator {
  const fn = surroundingAgent.runningExecutionContext.Function;
  if (!fn) {
    return value;
  }
  const declared = Q(yield* returnTypeRecordOf(fn));
  if (!declared) return value;
  // The async flag matters: `generatorDeclaredType` builds `AsyncGenerator` for
  // an async generator and `Generator` otherwise, and passing the wrong one
  // finds no _Y_ - which silently skipped the check for `async function*`.
  const asGenerator = generatorDeclaredType(declared, isAsync);
  const Y = (asGenerator as { Arguments?: readonly TypeRecord[] })?.Arguments?.[0];
  if (!Y) {
    return value;
  }
  if (isAsync && value instanceof ObjectValue) {
    value = Q(yield* Await(value));
  }
  return Q(yield* RequireType(value, Y));
}

/** A sync delegate yields a result object; its `.value` crosses the Y boundary. */
export function* EnforceDelegatedYield(result: ObjectValue): ValueEvaluator<ObjectValue> {
  const fn = surroundingAgent.runningExecutionContext.Function;
  if (!fn) return result;
  const declared = Q(yield* returnTypeRecordOf(fn));
  if (!declared) return result;
  const value = Q(yield* Get(result, Value('value')));
  const converted = Q(yield* EnforceYieldType(value, false));
  if (SameValue(value, converted)) {
    return result;
  }
  // Do not mutate a delegate's possibly frozen result object.
  const output = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
  X(CreateDataPropertyOrThrow(output, Value('value'), converted));
  X(CreateDataPropertyOrThrow(output, Value('done'), Value.false));
  return output;
}

/** The value returned by a resumable BODY, distinct from its call's result. */
export function* ResumableReturnTypeOf(fn: Value, kind: 'async' | 'generator' | 'async-generator'): PlainEvaluator<TypeRecord | null> {
  const declared = Q(yield* returnTypeRecordOf(fn));
  if (!declared) {
    return null;
  }
  if (kind === 'async') {
    const result = declared.Kind === 'nominal' && declared.LibraryName === 'Promise' ? declared.Arguments[0] : undefined;
    return result && typeof result !== 'number' ? result : null;
  }
  return generatorParameters(generatorDeclaredType(declared, kind === 'async-generator'))?.Return ?? null;
}

/** Keep the dynamic backstop for an `any` contribution to resolve T / return R. */
export function* EnforceResumableReturn(fn: Value, value: Value, kind: 'async' | 'generator' | 'async-generator'): ValueEvaluator {
  const target = Q(yield* ResumableReturnTypeOf(fn, kind));
  if (!target || target.Kind === 'any') {
    return value;
  }
  // Async return assimilates thenables before its resolution is checked.
  if (kind !== 'generator' && value instanceof ObjectValue) {
    value = Q(yield* Await(value));
  }
  if (target.Kind === 'void' && value === Value.undefined) {
    return value;
  }
  return Q(yield* RequireType(value, target));
}

export function functionHasAnnotations(fn: AnnotatedFunction): boolean {
  if (ConversionResultTypeNode(fn) || returnAnnotationOf(fn)) {
    return true;
  }
  // A PUBLISHED inferred return type is a boundary as much as a written one
  // (#sec-inferred-return-types), and this predicate is what decides whether a
  // function's body is evaluated with boundaries at all. A function whose only
  // type is inferred has no annotation to find, so without this it took the
  // fast path and its return was never checked - which is the difference
  // between publishing a type and publishing a claim.
  const code = fn.ECMAScriptCode as { parent?: object } | null | undefined;
  if (code?.parent && (PublishedReturnTypeOf(code.parent) || verifiedMethodViews.has(code.parent as ParseNode))) {
    return true;
  }
  // A `where` clause is a contract on the function's parameters or result
  // (#sec-generic-where), so a function that writes one is evaluated with
  // boundaries whatever else it annotates; `function f() where return > 10`
  // used to take the fast path and its contract was never checked (round 5,
  // Gap 7, Q3).
  const clauses = functionWhereClauses(fn);
  if (clauses && clauses.length > 0) {
    return true;
  }
  return ((fn.FormalParameters as readonly ParseNode[] | undefined) ?? []).some((p) => (p as { TypeAnnotation?: unknown }).TypeAnnotation);
}

/**
 * proposal-runtime-types (Capability B): the type parameters a generic function
 * declares, or null when it is not generic. Like the return annotation, they sit
 * on the declaration, the code node's parent.
 */
/**
 * The `where` clauses of a function's declaration, which
 * #sec-checked-contracts places "between its return annotation and its
 * body" and #sec-where-clauses has checked "at each specialization once its
 * parameters are bound".
 */
export function functionWhereClauses(fn: AnnotatedFunction): readonly ParseNode[] | null {
  const code = fn.ECMAScriptCode as { parent?: { WhereClauses?: readonly ParseNode[] | null } } | null | undefined;
  const list = code?.parent?.WhereClauses;
  if (list && list.length > 0) return list;
  const actual = methodContracts.get(fn);
  if (actual) return actual.stating;
  // A member that states no clause keeps the clauses of the member it
  // overrides or implements (round 5 follow-up, Q21), so a call that reaches it
  // through `any` is held to them as a typed call is.
  const inherited = code?.parent ? (InheritedWhereDeclarationOf(code.parent) as { WhereClauses?: readonly ParseNode[] | null } | undefined)?.WhereClauses : undefined;
  if (inherited?.length) return inherited;
  const result = code?.parent && InheritedResultDeclarationsOf(code.parent as ParseNode)[0];
  return result ? ContractPartsOf(result).results : null;
}

/**
 * The frame of a specialized class's bindings, derived from an object that is an
 * INSTANCE (its run-time type is the nominal record with [[Arguments]]) or a
 * PROTOTYPE (its own `constructor` is the specialized class). A method's
 * `where`, a method's annotations, and a call through `V4.prototype.m.<…>`
 * all need it; `RuntimeTypeOf` alone answered only for instances.
 */
export function classFrameOfObject(obj: unknown): Map<string, TypeRecord> | null {
  if (!obj || typeof obj !== 'object') {
    return null;
  }
  const fromRecord = (record: unknown): Map<string, TypeRecord> | null => {
    const r = record as { Kind?: string, Arguments?: readonly TypeRecord[], Declaration?: { TypeParameters?: { TypeParameterList?: readonly { BindingIdentifier?: { name?: string } }[] } } } | null | undefined;
    const args = r?.Arguments;
    const params = r?.Declaration?.TypeParameters?.TypeParameterList;
    if (r?.Kind !== 'nominal' || !args || !params || args.length === 0 || params.length === 0) {
      return null;
    }
    const frame = new Map<string, TypeRecord>();
    for (let i = 0; i < params.length && i < args.length; i += 1) {
      const name = params[i]?.BindingIdentifier?.name;
      if (typeof name === 'string' && args[i]) {
        frame.set(name, args[i]!);
      }
    }
    return frame.size === 0 ? null : frame;
  };
  const asInstance = fromRecord(RuntimeTypeOf(obj as Value));
  if (asInstance) {
    return asInstance;
  }
  const ctor = (obj as { properties?: Map<unknown, { Value?: unknown }> }).properties?.get?.('constructor')?.Value;
  if (ctor && typeof ctor === 'object') {
    const classType = LookupClassType(ctor as object);
    const record = classType && (classType as { TypeRecord?: unknown }).TypeRecord;
    return fromRecord(record);
  }
  return null;
}

/** The class frame a METHOD's body and annotations read: derived from its [[HomeObject]]. */
export function classFrameOfMethod(fn: unknown): Map<string, TypeRecord> | null {
  const home = (fn as { HomeObject?: unknown }).HomeObject;
  return home ? classFrameOfObject(home) : null;
}

/**
 * #sec-declared-inverses: the INVERSE a
 * builder declares - an
 * internal association from the builder's function object to the inverse
 * function, never a property, so nothing observable but reflection and no shape
 * effect. Recorded by `Reflect.declareInverse(context, inverse)`, which is not
 * a registry: it requires the LIVE decoration context of the declaration being
 * decorated, so it can be called only from inside the decorator applied to
 * that declaration - one author, no timeline, as #sec-declared-inverses requires.
 */
const declaredInverses = new WeakMap<object, Value>();
const openDecorationContexts = new WeakSet<object>();

export function OpenDecorationContext(context: Value): void {
  if (context instanceof ObjectValue) {
    openDecorationContexts.add(context as unknown as object);
  }
}
export function CloseDecorationContext(context: Value): void {
  if (context instanceof ObjectValue) {
    openDecorationContexts.delete(context as unknown as object);
  }
}
export function IsDecorationContextOpen(context: Value): boolean {
  return context instanceof ObjectValue && openDecorationContexts.has(context as unknown as object);
}
export function DeclareInverse(builder: Value, inverse: Value): void {
  declaredInverses.set(builder as unknown as object, inverse);
}

export function DeclaredInverseOf(builder: Value): Value | undefined {
  return declaredInverses.get(builder as unknown as object);
}

/**
 * The type parameters a function value ADOPTED from a generic contextual
 * signature, keyed by the function object.
 *
 * #sec-annotations-on-the-remaining-function-forms: "a method keeps its
 * declarations; context supplies only positions without annotations". A
 * literal `{ map(x) { return x; } }` written against `interface J { map<T>(x:
 * T): T; }` declares no type parameters, so the position is one context
 * supplies - and the checker's signature for it is `<T>(x: T) => T`. The
 * VALUE the literal creates has to be that too, or the boundary check's promise
 * (#sec-the-boundary-check: a value entering a typed position IS of that type)
 * is broken for exactly one kind of value: `o.map.<uint8>(x)` passed the check
 * and was refused at run time as a non-generic callable. TypeScript's
 * contextual signature instantiation is the same commitment.
 */
const adoptedTypeParameters = new WeakMap<object, {
  Records: readonly TypeParameterRecord[], Declarations: readonly ParseNode.TypeParameter[], Inputs: readonly ParameterRecord[],
}>();
export function AdoptTypeParameters(fn: object, signature: SignatureRecord): void {
  // Close enclosing captures as a whole signature so its own binders stay open.
  const closed = instantiateTypeInFrame({ Kind: 'function', Signatures: [signature] },
    currentTypeParameterFrame() ?? new Map()) as Extract<TypeRecord, { Kind: 'function' }>;
  const effective = closed.Signatures[0];
  const list = effective.TypeParameters!;
  const declarations = list.map((parameter) => parameter.Declaration);
  const formals = (fn as { FormalParameters?: readonly ParseNode[] }).FormalParameters ?? [];
  adoptedTypeParameters.set(fn, { Records: list, Declarations: declarations,
    Inputs: contextualParameters(formals, effective.Parameters) });
  retainAdoptedParameterScope(fn, declarations);
}

/** Effective records retain the source context of their bounds and defaults. */
export function AdoptedTypeParametersOf(fn: object): readonly TypeParameterRecord[] | undefined {
  return adoptedTypeParameters.get(fn)?.Records;
}

export function functionTypeParameters(fn: AnnotatedFunction): readonly ParseNode.TypeParameter[] | null {
  // Its own declaration first; a function that declares type parameters keeps
  // them (`#sec-annotations-on-the-remaining-function-forms`).
  const code = fn.ECMAScriptCode as { parent?: { TypeParameters?: { TypeParameterList?: readonly ParseNode.TypeParameter[] } | null } } | null | undefined;
  const list = code?.parent?.TypeParameters?.TypeParameterList;
  if (list && list.length > 0) {
    return list;
  }
  const adopted = adoptedTypeParameters.get(fn as unknown as object)?.Declarations;
  return adopted?.length ? adopted : null;
}

/**
 * proposal-runtime-types (Capability B): whether a generic function's type
 * parameters can be inferred and, if so, the frame of bindings inferred from the
 * call arguments. A non-generic function returns null; the caller then does not
 * push a frame.
 */
export function* InferGenericCallBindings(fn: AnnotatedFunction, args: readonly (Value | undefined)[], preBound?: ReadonlyMap<string, TypeRecord>, callContext?: TypeRecord, defaulted?: Set<ParseNode.TypeParameter>): PlainEvaluator<Map<string, TypeRecord> | null> {
  const typeParameters = functionTypeParameters(fn);
  if (!typeParameters) {
    // proposal-runtime-types: a METHOD of a generic class has no type
    // parameters of its own and its signature names the CLASS's, so `m(v: T)`
    // resolved to nothing at the call and reported "T is not defined".
    //
    // Two things this has to get right, both learned by getting them wrong.
    // The walk stops at a CLASS: walking to any enclosing declaration carrying
    // type parameters caught a parameterized `primitive` block's operators and
    // broke operator declaration per parameterization. And each parameter binds
    // to `any` rather than to an opaque parameter record: at the call the
    // parameter HAS a binding, and substituting it is the specialization work -
    // an opaque parameter would resolve the name and then refuse every
    // argument, which is stricter than correct rather than looser.
    const owner = enclosingClassTypeParameters(fn.ECMAScriptCode as ParseNode | undefined);
    if (owner && owner.length > 0) {
      const frame = new Map<string, TypeRecord>();
      for (const tp of owner) {
        const name = (tp as unknown as { BindingIdentifier?: { name: string } }).BindingIdentifier?.name;
        if (name) {
          frame.set(name, anyType);
        }
      }
      return frame;
    }
    return null;
  }
  const formals = (fn.FormalParameters as readonly ParseNode[] | undefined) ?? [];
  const values = CopyArgumentResults(args, args.map((a) => a ?? Value.undefined));
  // proposal-runtime-types #sec-constructing-a-generic-class, the same ladder
  // for a call: the CONTEXTUAL type of the call binds, before the arguments,
  // the parameters its declared return type mentions - `const r: uint8 = f(1)`
  // for `f<T>(x: T): T` binds T to uint8 and the literal takes it, as the
  // checker's arm reads it. A seed is kept only where the arguments the
  // positional rule sees accept it (contextualCallSeeds), so a context that
  // reached the wrong call - which a position-precise stack should not let
  // happen, but a pending slot might - costs nothing.
  let seeded = preBound;
  if (callContext !== undefined) {
    const seeds = Q(yield* contextualCallSeeds(fn, typeParameters, formals, values, callContext, preBound));
    if (seeds.size > 0) {
      const merged = new Map<string, TypeRecord>(preBound ?? []);
      for (const [name, record] of seeds) {
        if (!merged.has(name)) {
          merged.set(name, record);
        }
      }
      seeded = merged;
    }
  }
  return Q(yield* InferGenericBindings(typeParameters, formals, values, seeded, AdoptedTypeParametersOf(fn as object), adoptedTypeParameters.get(fn)?.Inputs, defaulted));
}

/**
 * #sec-computed-constraints: bind what a function declares to what this call
 * gives it, before the function runs: the written type arguments, those the
 * checker found, the type its position wants, the arguments and the defaults.
 * A parameter that a frame of the call binds already keeps that type. Answers
 * whether a frame was pushed, which the caller of this pops.
 */
export function* BindTypeParameters(fn: AnnotatedFunction, args: readonly (Value | undefined)[], callContext: TypeRecord | undefined): PlainEvaluator<boolean> {
  const declared = functionTypeParameters(fn);
  const { runningExecutionContext: context } = surroundingAgent;
  // The parameters of an enclosing class are bound by whatever frame has them.
  const bound = currentTypeParameterFrame(declared ? context.TypeFramesOfCall : 0);
  if (bound && declared?.every((parameter) => FrameBindsDeclaration(bound, parameter)) && !UnjudgedFrames(context.TypeFramesOfCall).length) return false;
  const bindings = Q(yield* InferGenericCallBindings(fn, args, bound, callContext));
  if (!bindings) return false;
  if (declared) {
    for (const parameter of bound ? declared : []) {
      // The arguments can tell the class that a type which the checker found names by its declaration.
      const completed = bindings.get(parameter.BindingIdentifier.name);
      if (FrameBindsDeclaration(bound!, parameter) && !(completed && MentionsClassByDeclaration(completed))) UnbindTypeParameter(bindings, parameter);
    }
  } else {
    // `any` stands for a class's parameter only where nothing better is known.
    for (const name of bound?.keys() ?? []) bindings.delete(name);
  }
  pushTypeParameterFrame(bindings);
  StartTypeFrames(context);
  return true;
}

/**
 * The bindings a call's contextual type makes: the declared return type,
 * resolved with the unbound parameters as ~parameter~ records, matched by the
 * shared walk (unify.mts) against the context. Each seed is then VERIFIED
 * against the argument any formal annotated with exactly that parameter
 * receives, by the parameter boundary's own test (CheckedConvertValue): a seed
 * the argument would not convert to is dropped, and the argument binds instead.
 */
function* contextualCallSeeds(
  fn: AnnotatedFunction,
  typeParameters: readonly ParseNode.TypeParameter[],
  formals: readonly ParseNode[],
  args: readonly Value[],
  callContext: TypeRecord,
  preBound?: ReadonlyMap<string, TypeRecord>,
): PlainEvaluator<Map<string, TypeRecord>> {
  const seeds = new Map<string, TypeRecord>();
  const annotation = returnAnnotationOf(fn);
  if (!annotation?.Type) {
    return seeds;
  }
  const placeholders = new Map<string, TypeRecord>();
  for (const tp of typeParameters) {
    const name = tp.BindingIdentifier?.name;
    if (name && !preBound?.has(name) && ((tp as { Arity?: number }).Arity ?? 0) === 0) {
      placeholders.set(name, { Kind: 'parameter', Name: name, Declaration: tp } as unknown as TypeRecord);
    }
  }
  if (placeholders.size === 0) {
    return seeds;
  }
  const names = new Set(placeholders.keys());
  pushTypeParameterFrame(placeholders);
  let shape: TypeRecord | null = null;
  try {
    const resolved = EnsureCompletion(yield* TypeNodeToTypeRecord(annotation.Type));
    shape = resolved.Type === 'normal' ? resolved.Value as TypeRecord : null;
  } finally {
    popTypeParameterFrame();
  }
  if (!shape || !mentionsParameterNamed(shape, names)) {
    return seeds;
  }
  unifyTypeParameters([{ Type: shape }], [resultInferenceTarget(shape, callContext)], names, seeds);
  for (const [name, record] of [...seeds]) {
    if (record.Kind === 'parameter' || record.Kind === 'any') {
      seeds.delete(name);
    }
  }
  if (seeds.size === 0) {
    return seeds;
  }
  if (IsConversionTargetContext(callContext)) {
    // #sec-contextual-types: the operand of a conversion is typed on its own,
    // so a parameter that an argument supplies is left to it.
    for (const f of formals.slice(0, args.length) as { TypeAnnotation?: { Type?: ParseNode.Type } | null }[]) {
      for (const name of [...seeds.keys()]) if (annotationMentionsName(f.TypeAnnotation?.Type, name)) seeds.delete(name);
    }
    if (seeds.size === 0) return seeds;
  }
  // Verification: every formal that mentions a seeded parameter, resolved with
  // the seeds (and the parameters they leave open as placeholders), must accept
  // its argument by the parameter boundary's own test. A formal still
  // mentioning an open parameter is not decidable yet and does not vote.
  const trial = new Map<string, TypeRecord>(placeholders);
  for (const [name, record] of seeds) {
    trial.set(name, record);
  }
  const contradicted = new Set<string>();
  pushTypeParameterFrame(trial);
  try {
    for (let i = 0; i < formals.length && i < args.length; i += 1) {
      const f = formals[i] as { type?: string, TypeAnnotation?: { Type?: ParseNode.Type } | null };
      const annotation = f.TypeAnnotation?.Type;
      if (!annotation || f.type === 'BindingRestElement') {
        continue;
      }
      const mentioned = [...seeds.keys()].filter((n) => annotationMentionsName(annotation, n));
      if (mentioned.length === 0) {
        continue;
      }
      const resolved = EnsureCompletion(yield* TypeNodeToTypeRecord(annotation));
      if (resolved.Type !== 'normal') {
        continue;
      }
      const shape = resolved.Value as TypeRecord;
      const open = new Set([...placeholders.keys()].filter((n) => !seeds.has(n)));
      if (open.size > 0 && mentionsParameterNamed(shape, open)) {
        continue;
      }
      const converted = EnsureCompletion(yield* CheckedConvertValue(args[i]!, shape));
      if (converted.Type !== 'normal') {
        for (const n of mentioned) {
          contradicted.add(n);
        }
      }
    }
  } finally {
    popTypeParameterFrame();
  }
  for (const n of contradicted) {
    seeds.delete(n);
  }
  return seeds;
}

/** Whether a type annotation node mentions the type parameter _name_. */
function annotationMentionsName(node: unknown, name: string): boolean {
  if (!node || typeof node !== 'object') {
    return false;
  }
  const n = node as { type?: string, name?: string, TypeName?: { IdentifierReference?: { name?: string } } };
  if ((n.type === 'TypeReference' && n.TypeName?.IdentifierReference?.name === name) || (n.type === 'IdentifierReference' && n.name === name)) {
    return true;
  }
  return Object.keys(n).some((key) => key !== 'parent' && key !== 'location' && (Array.isArray((n as Record<string | symbol, unknown>)[key])
    ? ((n as Record<string, unknown[]>)[key]).some((c) => annotationMentionsName(c, name))
    : annotationMentionsName((n as Record<string | symbol, unknown>)[key], name)));
}

/** Converts each annotated parameter's bound value in place at entry. */
export function* EnforceParameterTypes(fn: AnnotatedFunction, env: { HasBinding(n: Value): PlainEvaluator<import('../value.mts').BooleanValue>, GetBindingValue(n: Value, s: import('../value.mts').BooleanValue): ValueEvaluator, SetMutableBinding(n: Value, v: Value, s: import('../value.mts').BooleanValue): PlainEvaluator }, args?: Arguments): PlainEvaluator {
  RetainFunctionTypeParameterEnvironment(fn);
  // #sec-callable-overload-contracts: a specialized case's body, and a
  // bodyless owner, run only through a selection, so reaching one without it
  // is refused rather than run as an ordinary overload. The checker refuses
  // such calls statically.
  const deferral = SpecializedCaseDeferral(fn);
  if (deferral !== undefined) {
    return Throw.TypeError('$1', Value(deferral));
  }
  // #sec-primitive-operator-blocks: a primitive block operator's operand was
  // admitted by dispatch, judging only the portions its captures speak for -
  // `rhs: float32.<Y>` of a Dimensions operator admits a value that also
  // carries bounds. Re-checking the parameter's whole type here would refuse
  // what dispatch admitted, as enforcing its return would re-stamp what
  // dispatch stamps (EnforceReturnType stands down for the same reason).
  if ((fn as { IsPrimitiveOperator?: boolean }).IsPrimitiveOperator === true) {
    return undefined;
  }
  for (const p of (fn.FormalParameters as readonly ParseNode[] | undefined) ?? []) {
    // A rest element binds the collected trailing arguments as an array. Its
    // annotation is an array type describing the element type; checking each
    // element is the array-value runtime deferred to the memory-layout extension,
    // so the rest binding passes through here rather than being converted (which
    // would fail on the array type). Ordinary parameters below are enforced.
    if ((p as { type?: string }).type === 'BindingRestElement') {
      continue;
    }
    const sb = p as { BindingIdentifier?: { name: string }, TypeAnnotation?: ParseNode.TypeAnnotation | null, Optional?: boolean, Ref?: boolean };
    if (!sb.TypeAnnotation || !sb.BindingIdentifier) {
      continue;
    }
    // proposal-runtime-types (references extension): a ref parameter borrows
    // the caller's storage location, and its annotation was already checked
    // against the referent at binding, without conversion. Converting here
    // would write a changed value back through the borrow into the caller's
    // storage, which a borrow must never do.
    if (sb.Ref === true) {
      continue;
    }
    const name = Value(sb.BindingIdentifier.name);
    // A NON-SIMPLE parameter list - one with a default, a rest element, or a
    // destructuring pattern - binds its parameters in a separate parameter
    // environment, and FunctionDeclarationInstantiation then makes the
    // VariableEnvironment a NEW record whose outer is that one. An environment
    // record's HasBinding is not recursive, so asking the variable environment
    // found nothing and every parameter of such a function was skipped
    // SILENTLY: `f(0.1)` converted for `f(x: float32)` and did not for
    // `f(x: float32 = 0.1)`, and the same held for rest and pattern parameters.
    //
    // So walk outward for the record that actually holds the binding, which is
    // the variable environment itself when the list is simple.
    let holder: typeof env | undefined = env;
    while (holder) {
      if (Q(yield* holder.HasBinding(name)) === Value.true) {
        break;
      }
      holder = (holder as unknown as { OuterEnv?: typeof env }).OuterEnv;
    }
    if (!holder) {
      continue;
    }
    // #sec-typed-bindings: a parameter IS a typed binding, "checked against its
    // initializer and against every later assignment". This is the boundary
    // that enforces the annotation on entry, so this is where the binding is
    // STAMPED with its declared type - after the write below, so the write is
    // not itself re-checked (the value it writes was converted at exactly that
    // type, and the one-read invariant on a Proxy argument holds). From here on
    // an assignment in the body is checked as one to a `let` is; before this
    // `a = g()` in `function f(a: uint8)` with an untyped `g` was enforced
    // nowhere at run time. The declared type is also what a CALL through the
    // parameter reads as the signature in view (#sec-named-arguments).
    // A type that cannot resolve here - a generic parameter whose substitution
    // is not in scope - leaves the binding unstamped, as it was.
    const stamp = function* (): PlainEvaluator {
      const resolved = EnsureCompletion(yield* TypeNodeToTypeRecord(sb.TypeAnnotation!.Type));
      if (resolved.Type === 'normal') {
        const binding = (holder as unknown as { bindings?: { get(n: unknown): { declaredType?: unknown } | undefined } }).bindings?.get(name);
        if (binding) {
          binding.declaredType = resolved.Value;
        }
      }
      return undefined;
    };
    const current = Q(yield* holder.GetBindingValue(name, Value.true));
    // proposal-runtime-types: an optional parameter whose argument was omitted
    // holds undefined and is not checked against its type (README "Optional
    // Parameters": `function f(a: uint32, b?: uint32)` may be called `f(1)`). A
    // provided argument, even to an optional parameter, is still enforced.
    if (sb.Optional && current === Value.undefined) {
      yield* stamp();
      continue;
    }
    const binding = (holder as unknown as { bindings?: { get(n: unknown): object | undefined } }).bindings?.get(name);
    const result = TakeParameterConstruction(binding, current);
    const source = args?.length === 1 && args[0] === current ? conversionSources.get(args) : undefined;
    if (source) conversionSources.delete(args!);
    const converted = Q(yield* EnforceAnnotation(sb.TypeAnnotation, current, result, source));
    Q(yield* holder.SetMutableBinding(name, converted, Value.false));
    yield* stamp();
  }
  return undefined;
}

/** Applies the return annotation to a return value. */
/**
 * The value a contract's `return` denotes, for the innermost evaluation.
 *
 * #sec-checked-contracts: a contract "is VERIFIED:
 * at every concrete evaluation of the builder, once [it] has a result, each
 * clause is evaluated with `return` bound to it". The binding is a stack rather
 * than a field on the function, because a clause may CALL the builder - or
 * another one - while being checked, and the inner evaluation's `return` must
 * not displace the outer's.
 */
const contractReturnValues: Value[] = [];

export function CurrentContractReturn(): Value | undefined {
  return contractReturnValues.length === 0 ? undefined : contractReturnValues[contractReturnValues.length - 1];
}

export function PushContractReturn(value: Value): void {
  contractReturnValues.push(value);
}

export function PopContractReturn(): void {
  contractReturnValues.pop();
}

/**
 * The VERIFIED half of a checked contract.
 *
 * #sec-checked-contracts: "at every concrete
 * evaluation of the builder, once [it] has a result, each clause is evaluated
 * with `return` bound to it, and a clause that is falsy is a type error naming
 * the builder, the arguments it was given, and the clause. A contract is never
 * trusted."
 *
 * Only clauses that NAME `return` are contracts. A `where` over generic
 * parameters alone is the compile-time bound, already checked at the
 * application, and evaluating it again here would run it twice and report the
 * second failure at the wrong site.
 */
function safeDisplay(v: Value): string {
  try {
    if (v === Value.undefined || v === Value.null) {
      return String(v === Value.null ? 'null' : 'undefined');
    }
    const s2 = (v as { stringValue?: () => string }).stringValue?.();
    if (typeof s2 === 'string') {
      return JSON.stringify(s2);
    }
    const n = (v as { numberValue?: () => number }).numberValue?.(); // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
    if (typeof n === 'number') {
      return String(n);
    }
    const t = (v as { value?: unknown }).value;
    return t === undefined ? 'a value' : String(t);
  } catch {
    return 'a value';
  }
}

/** The clause AS WRITTEN, which is the third thing the diagnostic must name. */
function clauseSourceText(clause: object): string | undefined {
  try {
    const text = sourceTextOf(clause as never);
    return typeof text === 'string' && text.trim() !== '' ? text.trim() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The FACTS a builder's contract states about a deferred call of it.
 *
 * #sec-checked-contracts, the ASSUMED half: "before specialization, where the
 * application is deferred and no result exists, the checker takes each clause as
 * a known fact about the ~application~ Type Record."
 *
 * Only one clause shape carries an edge - `Reflect.isAssignable(X, return)`,
 * which states `X <: thisApplication`, the LOWER bound a generic body producing
 * the result needs. A clause asserting a kind carries none and
 * yields no fact; it is verified at each evaluation instead.
 *
 * `resolveArgument` maps a clause's argument expression to a Type Record where
 * it can; the caller supplies it, because what a name means differs between the
 * checker and the evaluator.
 */
export function ContractFactsOf(
  fn: object,
  resolveArgument: (node: object) => TypeRecord | undefined,
): readonly { readonly LowerBound?: TypeRecord }[] {
  // A function OBJECT carries its clauses at `ECMAScriptCode.parent`; a
  // DECLARATION NODE carries them directly. The checker only ever has the node -
  // it never touches the realm's global - so both routes are read here rather
  // than making the caller know which it holds.
  const clauses = functionWhereClauses(fn as never)
    ?? (fn as { WhereClauses?: readonly ParseNode[] | null }).WhereClauses
    ?? null;
  if (!clauses || clauses.length === 0) {
    return [];
  }
  const facts: { readonly LowerBound?: TypeRecord }[] = [];
  for (const clause of clauses) {
    const predicate = (clause as unknown as { RefinementPredicate?: object }).RefinementPredicate;
    const call = predicate as {
      type?: string,
      CallExpression?: { MemberExpression?: unknown },
      Arguments?: readonly object[],
    } | undefined;
    if (!call || call.type !== 'CallExpression' || !Array.isArray(call.Arguments)
        || call.Arguments.length !== 2) {
      continue;
    }
    if (!calleeIsReflectIsAssignable(call)) {
      continue;
    }
    const [source, target] = call.Arguments as readonly object[];
    // The edge points from the FIRST argument to `return`, and only where the
    // second IS `return`: `isAssignable(X, return)` is a lower bound, while
    // `isAssignable(return, X)` is an upper one and is not read here.
    if ((target as { type?: string })?.type !== 'ContractReturn') {
      continue;
    }
    const lower = resolveArgument(source);
    if (lower) {
      facts.push({ LowerBound: lower });
    }
  }
  return facts;
}

function calleeIsReflectIsAssignable(call: object): boolean {
  const text = (() => {
    try {
      return sourceTextOf(call as never) ?? '';
    } catch {
      return '';
    }
  })();
  return /\bReflect\s*\.\s*isAssignable\s*\(/.test(text);
}

/**
 * #sec-where-clauses: the conditional form evaluates its test and then the
 * predicate of the branch taken, and holds where the test fails and no `else`
 * is written. A `match` that is a whole predicate or a whole branch carries
 * the implicit `default: false`.
 */
export function* EvaluateContractPredicate(predicate: ParseNode): ValueEvaluator {
  if (predicate.type === 'ConditionalRefinement') {
    const test = Q(yield* GetValue(Q(yield* Evaluate(predicate.Test as never))));
    if (ToBoolean(test) === Value.true) return Q(yield* EvaluateContractPredicate(predicate.Consequent as ParseNode));
    if (predicate.Alternate) return Q(yield* EvaluateContractPredicate(predicate.Alternate as ParseNode));
    return Value.true;
  }
  let core: ParseNode = predicate;
  while (core.type === 'ParenthesizedExpression') core = core.Expression as ParseNode;
  if (core.type === 'MatchExpression') implicitFalseDefaultMatches.add(core);
  return Q(yield* GetValue(Q(yield* Evaluate(predicate as never))));
}

/**
 * #sec-generic-where, #sec-checked-contracts: a clause over a call's own
 * values is checked before the body, where the parameters still hold what
 * was passed; a clause that names `return` is checked once a result exists,
 * whether a `return` produced it or the body ended without one.
 */
export function* VerifyContracts(fn: object, result: Value, args: readonly Value[] = [], phase: 'entry' | 'result' | 'all' = 'all'): ValueEvaluator {
  const implementation = (fn as { ECMAScriptCode?: { parent?: ParseNode } }).ECMAScriptCode?.parent;
  const invocation = contractActivation(surroundingAgent.runningExecutionContext.LexicalEnvironment);
  if (!invocation) {
    const clauses = (implementation as { WhereClauses?: readonly ParseNode[] } | undefined)?.WhereClauses ?? null;
    return yield* VerifyContractClauses(fn, clauses, result, args, phase);
  }
  // A clause written on this body reads the ordinary activation, including
  // locals introduced by destructuring. Other readings use positional bindings.
  const scope = (reading: ContractReading) => !reading.positions && reading.captured === fn && reading.declaration === implementation ? undefined : reading;
  if (phase !== 'result') {
    let refusal: ThrowCompletion | undefined;
    for (const entry of invocation.entries) {
      const { clauses, reading } = entry;
      if (scope(reading)) Q(yield* PrepareContractSubjects(fn, invocation, clauses, reading));
      const attempt = EnsureCompletion(yield* VerifyContractClauses(fn, clauses, result, args, 'entry', scope(reading)));
      invocation.projection?.iteratorSubjects?.delete(entry);
      invocation.projection?.iteratorRests?.delete(entry);
      if (attempt.Type !== 'throw') {
        refusal = undefined;
        break;
      }
      refusal ??= attempt as ThrowCompletion;
    }
    if (refusal) return refusal;
    // An unopened position no longer needs subjects of bypassed alternatives.
    for (const entry of invocation.entries) {
      invocation.projection?.iteratorSubjects?.delete(entry);
      invocation.projection?.iteratorRests?.delete(entry);
    }
    // A projected result operand is a parameter binding. Capture it on entry,
    // even when fulfillment or final iterator completion is much later.
    for (const { clauses, reading } of invocation.results) {
      if (scope(reading)) Q(yield* PrepareContractSubjects(fn, invocation, clauses, reading));
    }
    if (invocation.projection) {
      invocation.projection.iteratorRests = undefined;
      invocation.projection.iteratorSubjects = undefined;
      invocation.projection.iterators = undefined;
    }
  }
  if (phase !== 'entry') {
    for (const { clauses, reading } of invocation.results) {
      Q(yield* VerifyContractClauses(fn, clauses, result, args, 'result', scope(reading)));
    }
  }
  return Value.undefined;
}

type ContractReading = {
  declaration: ParseNode,
  // Indexed by the displaced declaration's formal, independent of argument value identity.
  positions?: readonly number[],
  projectedFormals?: readonly ParseNode[],
  projectedBindings?: ResultBindings,
  omissions?: OmittedContractParameters,
  patternPrograms?: Map<number, DeclaringPattern>,
  selectorBindings?: ReadonlyMap<string, TypeRecord>,
  application?: Extract<TypeRecord, { Kind: 'nominal' }>,
  captured?: CapturedTypeContext,
  home?: ObjectValue,
};
type MethodSource = CapturedTypeContext & { HomeObject?: Value, ECMAScriptCode?: { parent?: ParseNode } };
// Each intervening selector has to admit the same inputs before a more
// distant declaration can supply a promise. Its method preserves its scope.
type ContractOrigin = { declaration: ParseNode, method: object, through?: readonly MethodSource[] };
type ReadContract = { method: object, through?: readonly MethodSource[], reading: ContractReading, clauses: readonly ParseNode.WhereClause[] };
type MethodContracts = { entries: readonly ContractOrigin[], results: readonly ContractOrigin[], stating: readonly ParseNode[] | null, revision: symbol };
const methodContracts = new WeakMap<object, MethodContracts>();

// A class can first establish which method fulfils an interface when its
// superclass expression has run. A shared base must not retain its descendants
// or acquire the promises of a subclass on calls with another receiver.
export type InterfaceMethodClaim = { body: ParseNode, view: ParseNode, application: Extract<TypeRecord, { Kind: 'nominal' }> };
const verifiedMethodViews = new WeakMap<ParseNode, WeakMap<object, InterfaceMethodClaim[]>>();
const verifiedMethodResults = new WeakSet<ParseNode>();
const inheritedEntryMethods = new WeakSet<ParseNode>();
export function HasInheritedMethodEntry(source: ParseNode): boolean {
  return inheritedEntryMethods.has(source) || InheritedWhereDeclarationsOf(source).some((entry) => ContractPartsOf(entry).entries.length > 0);
}
export function PublishInterfaceMethodClaims(ctor: Value, claims: readonly InterfaceMethodClaim[]): void {
  for (const claim of claims) {
    let receivers = verifiedMethodViews.get(claim.body);
    if (!receivers) verifiedMethodViews.set(claim.body, receivers = new WeakMap());
    const views = receivers.get(ctor) ?? [];
    if (views.some((v) => v.view === claim.view && SameType(v.application, claim.application))) continue;
    receivers.set(ctor, [...views, claim]);
    if (ContractPartsOf(claim.view).entries.length || InheritedWhereDeclarationsOf(claim.view).some((source) => ContractPartsOf(source).entries.length)) inheritedEntryMethods.add(claim.body);
    if (ContractPartsOf(claim.view).results.length || InheritedResultDeclarationsOf(claim.view).length) verifiedMethodResults.add(claim.body);
  }
}

function interfaceViewsForReceiver(method: object): InterfaceMethodClaim[] {
  const body = (method as MethodSource).ECMAScriptCode?.parent;
  const claims = body && verifiedMethodViews.get(body);
  if (!claims) return [];
  const environment = GetThisEnvironment();
  const receiver = environment && EnsureCompletion(environment.GetThisBinding());
  if (!receiver || receiver.Type === 'throw') return [];
  const views: InterfaceMethodClaim[] = [];
  const seen = new Set<object>();
  for (let type: TypeRecord | undefined = RuntimeTypeOf(receiver.Value); type?.Kind === 'nominal' && !seen.has(type); type = type.Base) {
    seen.add(type);
    if (type.Constructor) views.push(...claims.get(type.Constructor) ?? []);
  }
  return views;
}

const inheritedCaseGroups = new WeakMap<object, readonly Value[]>();
export function HasInheritedCaseGroup(method: Value): boolean {
  return inheritedCaseGroups.has(method);
}
export function SetInheritedCaseGroup(method: Value, group: readonly Value[]): void {
  inheritedCaseGroups.set(method, group);
}


/** A cached specialization can keep its identity across compatible publications. */
export function MethodContractRevision(fn: object): symbol | undefined {
  return methodContracts.get(fn)?.revision;
}

function originsOf(method: object, declaration: ParseNode, phase: 'entries' | 'results'): ContractOrigin[] {
  if (phase === 'results') {
    const sources = InheritedResultDeclarationsOf(declaration);
    return [...(ContractPartsOf(declaration).results.length ? [declaration] : []), ...sources].map((source) => ({ declaration: source, method }));
  }
  const inherited = InheritedWhereDeclarationsOf(declaration);
  return (inherited.length ? inherited : [declaration]).map((source) => ({ declaration: source, method }));
}

function sameRoute(a: readonly MethodSource[] | undefined, b: readonly MethodSource[] | undefined): boolean {
  return a === b || (!!a && !!b && a.length === b.length && a.every((method, i) => method === b[i]));
}

function sameOrigins(a: readonly ContractOrigin[], b: readonly ContractOrigin[]): boolean {
  return a.length === b.length && a.every((origin, i) => origin.method === b[i].method && origin.declaration === b[i].declaration && sameRoute(origin.through, b[i].through));
}

/** Publication installs separate immutable entry alternatives and result
 * obligations. An invocation snapshots both before formal initialization. */
export function InheritMethodContracts(method: object, parent: object, intersects = true): void {
  const declaration = (method as MethodSource).ECMAScriptCode?.parent;
  const base = (parent as MethodSource).ECMAScriptCode?.parent;
  if (!declaration || !base) return;
  const own = ContractPartsOf(declaration);
  const actual = methodContracts.get(parent);
  const list = (base as { TypeParameters?: ParseNode.TypeParameters }).TypeParameters;
  const inherited = (phase: 'entries' | 'results'): readonly ContractOrigin[] => {
    if (!intersects) return [];
    const sources = actual?.[phase] ?? originsOf(parent, base, phase);
    if (!list || list.ListKind === 'parameters') return sources;
    return sources.map((origin) => origin.method === parent && origin.declaration === base ? origin
      : { ...origin, through: [parent as MethodSource, ...origin.through ?? []] });
  };
  const entries = own.entries.length ? [{ declaration, method }] : [...inherited('entries')];
  const results = [...(own.results.length ? [{ declaration, method }] : []), ...inherited('results')];
  for (const source of DirectWhereDeclarationsOf(declaration)) {
    if (enclosingContractOwner(source)?.type !== 'InterfaceDeclaration') continue;
    if (!own.entries.length) entries.push(...originsOf(method, source, 'entries'));
    results.push(...originsOf(method, source, 'results'));
  }
  // Retain a path to a receiver-specific promise even when the base method
  // itself states no result clause. Its applicability is decided on invocation.
  if (intersects && verifiedMethodViews.has(base) && !results.some((origin) => origin.method === parent)) {
    results.push({ declaration: base, method: parent });
  }
  if (entries.some((origin) => ContractPartsOf(origin.declaration).entries.length || inheritedEntryMethods.has(origin.declaration))) {
    inheritedEntryMethods.add(declaration);
  }
  const previous = methodContracts.get(method);
  if (previous && sameOrigins(entries, previous.entries) && sameOrigins(results, previous.results)) return;
  const stating = entries.map((origin) => ContractPartsOf(origin.declaration).entries).find((list) => list.length)
    ?? (results.length ? ContractPartsOf(results[0].declaration).results : null);
  if (stating || results.some((origin) => verifiedMethodViews.has(origin.declaration))
      || InheritedWhereDeclarationOf(declaration) || InheritedResultDeclarationsOf(declaration).length) {
    methodContracts.set(method, { entries, results, stating, revision: Symbol() });
  } else methodContracts.delete(method);
}

function sameReading(prior: ReadContract, method: object, reading: ContractReading): boolean {
  const other = prior.reading;
  return other.positions === reading.positions && other.declaration === reading.declaration && other.home === reading.home
    && (method === prior.method || (!!reading.application && other.captured === reading.captured))
    && (other.application === reading.application || (!!other.application && !!reading.application && SameType(other.application, reading.application)));
}

function readOrigins(fn: object, phase: 'entries' | 'results', atCall: boolean): ReadContract[] {
  const declaration = (fn as MethodSource).ECMAScriptCode?.parent;
  if (!declaration) return [];
  const origins = methodContracts.get(fn)?.[phase] ?? originsOf(fn, declaration, phase);
  const readings: ReadContract[] = [];
  for (const { declaration: source, method, through } of origins) {
    for (const reading of ContractApplications(method, source, atCall)) {
      if (readings.some((prior) => sameRoute(prior.through, through) && sameReading(prior, method, reading))) continue;
      readings.push({ method, through, reading, clauses: ContractPartsOf(source)[phase] });
    }
  }
  if (atCall && (verifiedMethodViews.has(declaration) || origins.some((origin) =>
    verifiedMethodViews.has((origin.method as MethodSource).ECMAScriptCode!.parent!)))) {
    const routes: { method: object, through?: readonly MethodSource[] }[] = [{ method: fn }];
    for (const origin of origins) if (!routes.some((r) => r.method === origin.method && sameRoute(r.through, origin.through))) routes.push(origin);
    for (const { method, through } of routes) {
      const implementation = (method as MethodSource).ECMAScriptCode?.parent;
      if (!implementation || phase === 'entries' && ContractPartsOf(declaration).entries.length) continue;
      const claims = interfaceViewsForReceiver(method);
      for (const { view, application } of claims) {
        const sources = originsOf(method, view, phase);
        for (const source of sources) for (const reading of ContractApplications(method, source.declaration, true)) {
          const owner = enclosingContractOwner(source.declaration);
          if (!reading.application || !owner || !InterfaceApplicationsOf(application, owner).some((item) => SameType(item, reading.application!))) continue;
          // A clause-free body's implicit default is replaced by its actual
          // interface alternatives. Independent declarations keep their choices.
          if (phase === 'entries') {
            const implicit = readings.findIndex((prior) => prior.method === method && sameRoute(prior.through, through) && prior.reading.declaration === implementation && !prior.clauses.length);
            if (implicit >= 0) readings.splice(implicit, 1);
          }
          if (!readings.some((prior) => sameRoute(prior.through, through) && sameReading(prior, method, reading))) {
            readings.push({ method, through, reading, clauses: ContractPartsOf(source.declaration)[phase] });
          }
        }
      }
    }
  }
  return readings;
}

type ContractOrigins = { entries: ReadContract[], results: ReadContract[] };
type ContractPositions = Pick<ContractReading, 'positions' | 'omissions'>;

function displacedBindings(method: Value, types: readonly ParameterRecord[], slots: readonly number[] | undefined, allocate: () => number): ContractPositions {
  if (!slots?.includes(-1)) return { positions: slots };
  const positions = slots.map((slot) => slot < 0 ? allocate() : slot);
  const owner = (method as { ECMAScriptCode?: { parent?: ParseNode } }).ECMAScriptCode!.parent!;
  const source = ContractApplications(method, owner, true)[0];
  const omissions: OmittedContractParameters = { source, types, values: new Map() };
  Object.assign(source, { positions, omissions });
  return { positions, omissions };
}

function* caseContractOrigins(fn: object, inputs: readonly TypeRecord[], args: readonly (Value | undefined)[]): PlainEvaluator<ContractOrigins> {
  const declarationOf = (method: object) => (method as MethodSource).ECMAScriptCode!.parent!;
  const root = ContractFormals(declarationOf(fn));
  const placement = CasePlacementOf(args as Value[]);
  const items = placement?.items ?? NamedCallItemsOf(args as Value[]) ?? args.map((v) => ({ value: v ?? Value.undefined }));
  const positional = (width: number) => Array.from({ length: width }, (_, i) => i < items.length ? [i] : []);
  const pair = FixedResultPositions(placement?.groups ?? positional(root.length));
  let virtual = root.length;
  function* visit(method: object, positions?: ContractPositions, frame?: ReadonlyMap<string, TypeRecord>): PlainEvaluator<ContractOrigins> {
    const group = inheritedCaseGroups.get(method), declaration = declarationOf(method);
    const local = (phase: 'entries' | 'results') => {
      const origins = readOrigins(method, phase, true).filter(({ reading }) =>
        !group || reading.declaration === declaration || enclosingContractOwner(reading.declaration)?.type === 'InterfaceDeclaration');
      const clauses = ContractPartsOf(declaration)[phase];
      if (clauses.length && !origins.some((origin) => origin.reading.declaration === declaration)) {
        origins.unshift({ method, reading: ContractApplications(method, declaration, true)[0], clauses });
      }
      for (const origin of origins) {
        if (positions) Object.assign(origin.reading, positions);
        if (frame && origin.method === method && origin.reading.declaration === declaration) origin.reading.selectorBindings = frame;
      }
      return origins;
    };
    const entries = local('entries'), results = local('results');
    if (!group) return { entries, results };
    const old = Q(yield* SelectInheritedCase(group, inputs, items));
    if (!old) return { entries, results };
    let bindings: ContractPositions | undefined;
    if (old.parameters && old.parameters.every((p) => !p.Rest) && root.every((p) => p.type !== 'BindingRestElement')) {
      const oldPlacement = old.arguments && CasePlacementOf(old.arguments);
      const slots = pair(oldPlacement?.groups ?? positional(old.parameters.length));
      if (slots.length !== root.length || slots.some((slot, i) => slot !== i)) {
        bindings = displacedBindings(old.fn, old.parameters, slots, () => virtual++);
      }
    }
    const inherited = Q(yield* visit(old.fn, bindings, old.frame));
    results.push(...inherited.results);
    if (ContractPartsOf(declaration).entries.length) return { entries, results };
    return { entries: [...inherited.entries, ...entries.filter((entry) => entry.clauses.length)], results };
  }
  return yield* visit(fn);
}

// Matching a declaring selector depends on its evaluated scope and on the
// complete selected inputs. A saved application can encounter a new partial.
type SelectorBindings = Map<string, TypeRecord> | false;
const selectorMatches = new WeakMap<readonly TypeRecord[], WeakMap<object, WeakMap<object, WeakMap<ParseNode, SelectorBindings>>>>();

function contractInputs(fn: object, origins: readonly ReadContract[], additional: readonly ReadContract[] = [],
  actualFrame?: ReadonlyMap<string, TypeRecord>): readonly TypeRecord[] | undefined {
  const implementation = (fn as MethodSource).ECMAScriptCode?.parent;
  const selected = (implementation as { TypeParameters?: ParseNode.TypeParameters } | undefined)?.TypeParameters;
  if (selected && selected.ListKind !== 'parameters') return CallableCaseInputs(fn);
  const isSelector = (origin: ReadContract) => {
    const list = (origin.reading.declaration as { TypeParameters?: ParseNode.TypeParameters }).TypeParameters;
    return origin.through?.length || list && list.ListKind !== 'parameters';
  };
  if (!origins.some(isSelector) && !additional.some(isSelector)) return undefined;
  return methodTypeInputs(fn, actualFrame);
}

function methodTypeInputs(fn: object, actualFrame?: ReadonlyMap<string, TypeRecord>): readonly TypeRecord[] | undefined {
  const parameters = functionTypeParameters(fn);
  const own = TypeParameterBindingsFor(parameters ?? [], actualFrame ?? currentTypeParameterFrame());
  if (!parameters?.length || !parameters.every((p) => own.has(p.BindingIdentifier.name))) return undefined;
  return OrderedCallableInputs(parameters, parameters.map((p) => own.get(p.BindingIdentifier.name)!));
}

function* matchContractSelector(fn: object, reading: ContractReading, inputs: readonly TypeRecord[]): PlainEvaluator<SelectorBindings> {
  const captured = reading.captured ?? fn as MethodSource;
  const application = reading.application ?? captured;
  let scopes = selectorMatches.get(inputs);
  if (!scopes) selectorMatches.set(inputs, scopes = new WeakMap());
  let applications = scopes.get(captured);
  if (!applications) scopes.set(captured, applications = new WeakMap());
  let declarations = applications.get(application);
  if (!declarations) applications.set(application, declarations = new WeakMap());
  let match = declarations.get(reading.declaration);
  if (match === undefined) {
    const outer = copyTypeParameterFrame(captured.TypeParameterFrame ?? new Map());
    if (reading.application) ContractTypeParameters(reading.application.Declaration as ParseNode).forEach((parameter, i) => {
      const argument = reading.application!.Arguments[i];
      if (argument !== undefined && typeof argument !== 'number') bindTypeParameter(outer, parameter.BindingIdentifier.name, argument, parameter);
    });
    const result = Q(yield* InCapturedTypeContext(captured, () => MatchInheritedCallableList(reading.declaration, inputs), outer));
    match = result ?? false;
    declarations.set(reading.declaration, match);
  }
  return match;
}

function* applyContractSelectors(fn: object, origins: ReadContract[], inputs: readonly TypeRecord[] | undefined): PlainEvaluator<ReadContract[]> {
  if (!inputs) return origins;
  const implementation = (fn as MethodSource).ECMAScriptCode?.parent;
  const selected = (implementation as { TypeParameters?: ParseNode.TypeParameters } | undefined)?.TypeParameters;
  const active: ReadContract[] = [];
  for (const origin of origins) {
    let reachable = true;
    for (const method of origin.through ?? []) {
      const gate = { declaration: method.ECMAScriptCode!.parent!, captured: method };
      if (Q(yield* matchContractSelector(fn, gate, inputs)) === false) {
        reachable = false;
        break;
      }
    }
    if (!reachable) continue;
    const { reading } = origin;
    const list = (reading.declaration as { TypeParameters?: ParseNode.TypeParameters }).TypeParameters;
    if (reading.selectorBindings || !list || reading.captured === fn && reading.declaration === implementation
        || list.ListKind === 'parameters' && selected?.ListKind === 'parameters') {
      active.push(origin);
      continue;
    }
    const match = Q(yield* matchContractSelector(fn, reading, inputs));
    if (match !== false) {
      reading.selectorBindings = match;
      active.push(origin);
    }
  }
  return active;
}

// Applications and method objects own their proof facts weakly. Rechecking a
// saved function cannot retain a previous class or a borrowed receiver.
type ResultBindings = ReturnType<typeof ResultPredicateBindings>;
const resultBindings = new WeakMap<object, WeakMap<object, WeakMap<ParseNode, ResultBindings>>>();
function bindingsOf(origin: ReadContract): ResultBindings {
  const { method, reading } = origin;
  let byApplication = resultBindings.get(method);
  if (!byApplication) resultBindings.set(method, byApplication = new WeakMap());
  const application = reading.application ?? method;
  let byDeclaration = byApplication.get(application);
  if (!byDeclaration) byApplication.set(application, byDeclaration = new WeakMap());
  let bindings = byDeclaration.get(reading.declaration);
  if (!bindings) {
    const frame = new Map(reading.captured?.TypeParameterFrame);
    if (reading.application) ContractTypeParameters(reading.application.Declaration as ParseNode).forEach((parameter, i) => {
      const value = reading.application!.Arguments[i];
      if (value && typeof value !== 'number') bindTypeParameter(frame, parameter.BindingIdentifier.name, value, parameter);
    });
    bindings = ResultPredicateBindings(reading.declaration, { ...reading.captured, TypeParameterFrame: frame, HomeObject: reading.home });
    byDeclaration.set(reading.declaration, bindings);
  }
  if (!reading.positions) return bindings;
  if (!reading.projectedBindings) {
    const positions = reading.positions;
    const offset = ContractTypeParameters(reading.declaration).length;
    const names = bindings.names.slice(0, offset);
    positions.forEach((slot, i) => {
      names[offset + slot] = bindings.names[offset + i] ?? '';
    });
    reading.projectedBindings = { ...bindings, names, positions };
  }
  return reading.projectedBindings;
}

// A pair of views has a fixed syntax and environment. Hot calls reuse its
// comparisons without retaining a previous receiver application or method.
const resultComparisons = new WeakMap<ResultBindings, WeakMap<ResultBindings, Map<ParseNode, Map<ParseNode, boolean>>>>();
function repeatedResult(left: ReadContract, clause: ParseNode.WhereClause, right: ReadContract, other: ParseNode.WhereClause): boolean {
  if (left.reading.captured?.Realm !== right.reading.captured?.Realm) return false;
  const a = bindingsOf(left), b = bindingsOf(right);
  let pairs = resultComparisons.get(a);
  if (!pairs) resultComparisons.set(a, pairs = new WeakMap());
  let clauses = pairs.get(b);
  if (!clauses) pairs.set(b, clauses = new Map());
  let matches = clauses.get(clause);
  if (!matches) clauses.set(clause, matches = new Map());
  let same = matches.get(other);
  if (same === undefined) {
    same = SameResultPredicate(clause, a, other, b);
    matches.set(other, same);
  }
  return same;
}

/** Keep the first occurrence of an obligation across origins. Matching is
 * one-to-one, preserving explicit duplicate clauses within a declaration. */
function distinctResults(origins: ReadContract[]): ReadContract[] {
  if (origins.length < 2) return origins;
  const results: ReadContract[] = [];
  for (const origin of origins) {
    const earlier = results.flatMap((prior) => prior.clauses.map((clause) => ({ prior, clause })));
    const clauses = origin.clauses.filter((clause) => {
      const i = earlier.findIndex((item) => repeatedResult(origin, clause, item.prior, item.clause));
      if (i < 0) return true;
      earlier.splice(i, 1);
      return false;
    });
    if (clauses.length) results.push({ ...origin, clauses });
  }
  return results;
}

function enclosingContractOwner(declaration: ParseNode): ParseNode | undefined {
  const known = InterfaceOfSignature(declaration);
  if (known) return known;
  for (let node = declaration.parent; node; node = node.parent) {
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression' || node.type === 'InterfaceDeclaration') return node as ParseNode;
  }
  return undefined;
}

/** Each reading retains its own declaring activation, including when several
 * concrete receiver applications reach a single interface declaration. */
export function ContractApplications(fn: object, declaration: ParseNode, atCall: boolean): ContractReading[] {
  const method = fn as MethodSource;
  if (method.ECMAScriptCode?.parent === declaration) {
    // A partial method can close over bindings entirely outside the primary
    // class. Its closure also carries the applied frame and private names.
    const home = method.HomeObject;
    return [{ declaration, captured: method, home: home instanceof ObjectValue ? home : undefined }];
  }
  const owner = enclosingContractOwner(declaration);
  if (!owner) return [{ declaration }];
  const receiverEnvironment = atCall ? GetThisEnvironment() : undefined;
  const receiver = receiverEnvironment && EnsureCompletion(receiverEnvironment.GetThisBinding());
  const nominalOf = (value: Value) => {
    const type = LookupClassType(value);
    return isTypeObject(type) ? type.TypeRecord : RuntimeTypeOf(value);
  };
  const methodOwner = method.ECMAScriptCode?.parent && enclosingContractOwner(method.ECMAScriptCode.parent);
  const family = methodOwner && LexicalClassFamily(methodOwner, method.Environment);
  const homeObject = method.HomeObject;
  const homeCtor = homeObject instanceof ObjectValue
    ? (LookupClassType(homeObject) ? homeObject : homeObject.properties.get(Value('constructor'))?.Value) : undefined;
  const identity = family && ClassFamilyIdentityOf(family);
  const declaringCtor = homeCtor && (!identity || ClassFamilyIdentityOf(homeCtor) === identity) ? homeCtor : family;
  let type = receiver?.Type === 'normal' ? nominalOf(receiver.Value) : undefined;
  // Borrowing the method of another factory activation changes this, while
  // the method's retained interface and its lexical captures stay fixed.
  if (!type || (identity && methodOwner && !InterfaceApplicationsOf(type, methodOwner).some((item) =>
    item.Kind === 'nominal' && item.DeclarationIdentity === identity))) {
    type = declaringCtor && nominalOf(declaringCtor);
  }
  const reached = type ? InterfaceApplicationsOf(type, owner)
    .filter((item): item is Extract<TypeRecord, { Kind: 'nominal' }> => item.Kind === 'nominal') : [];
  const sourceClass = owner.type !== 'InterfaceDeclaration' && LexicalClassFamily(owner, method.Environment);
  const reading = (application?: Extract<TypeRecord, { Kind: 'nominal' }>): ContractReading => {
    const ctor = application?.Constructor ?? (sourceClass || undefined);
    const captured = application && owner.type === 'InterfaceDeclaration' ? InterfaceTypeContextOf(application)
      : ctor && ClassTypeContextOf(ctor);
    const home = ctor instanceof ObjectValue
      ? (method.HomeObject && LookupClassType(method.HomeObject) ? ctor : ctor.properties.get(Value('prototype'))?.Value) : undefined;
    return { declaration, application, captured, home: home instanceof ObjectValue ? home : undefined };
  };
  if (reached.length) return reached.map(reading);
  // A subclass can claim an interface with an inherited function. That claim
  // reaches invocations on the subclass, while the declaring home's own
  // applications continue to apply when its function is borrowed.
  if (atCall && type && owner.type === 'InterfaceDeclaration') return [];
  return [reading()];
}

type ContractLocal = Value | NonNullable<ReturnType<DeclarativeEnvironmentRecord['bindings']['get']>>;
type ContractSlot = ParseNode | Value;
type ObservedSlot = {
  formal?: ContractSlot;
  position: number;
  actual?: ReadonlyMap<string, ContractPatternSubject>;
  raw: Map<string, Value>;
  copies: Map<string, Value>;
};
type ContractProjection = {
  implementation: ReturnType<typeof ContractPatternLayout>,
  iteratorSubjects?: Map<ReadContract, Set<ContractPatternSubject>>,
  iteratorRests?: Map<ReadContract, DeclaringPattern[]>,
  iterators?: Map<ParseNode | number, Map<string, ContractIteratorPlan>>,
  diverted?: Set<ParseNode>,
  slots: Map<ParseNode | number, ObservedSlot>,
  names: Map<ContractReading, Map<string, ContractLocal>>,
};

type ContractActivation = {
  fn: object,
  entries: readonly ReadContract[],
  results: readonly ReadContract[],
  environment: DeclarativeEnvironmentRecord,
  args: readonly (Value | undefined)[],
  formals: readonly ParseNode[],
  patterns: Map<ParseNode, Value | undefined>,
  projection?: ContractProjection,
  // A fixed inherited signature can be implemented by a variadic body.
  // Retain the admitted occurrences for this case before that body can edit its array.
  runs?: Map<ParseNode, readonly Value[]>,
  fixed?: readonly (ParseNode | Value)[],
};
const contractActivations = new WeakMap<EnvironmentRecord, ContractActivation>();
// Only the fresh argument list delivered to the winning call carries its sources.
type OmittedContractParameters = {
  source: ContractReading;
  types: readonly ParameterRecord[];
  values: Map<number, Value>;
};
type DisplacedResultSource = { method: Value, positions?: readonly number[], types: readonly ParameterRecord[] };
const displacedResults = new WeakMap<readonly (Value | undefined)[], { target: Value, sources: readonly DisplacedResultSource[] }>();

/** Keep only activations that must supply an inherited contract. In
 * particular, async completion and iterator completion carry no argument list. */
export function* RetainContractActivation(fn: object, declaration: ParseNode, environment: EnvironmentRecord, args: readonly (Value | undefined)[]): PlainEvaluator<void> {
  const displaced = displacedResults.get(args);
  const sources = displaced?.target === fn ? displaced.sources : undefined;
  if (sources) displacedResults.delete(args);
  if ((sources || inheritedCaseGroups.has(fn) || methodContracts.has(fn) || verifiedMethodViews.has(declaration) || DirectWhereDeclarationsOf(declaration).length)
      && environment instanceof DeclarativeEnvironmentRecord) {
    const groupInputs = inheritedCaseGroups.has(fn) && (CallableCaseInputs(fn) ?? methodTypeInputs(fn));
    const selected = groupInputs ? Q(yield* caseContractOrigins(fn, groupInputs, args)) : undefined;
    const entryOrigins = selected?.entries ?? readOrigins(fn, 'entries', true);
    const resultOrigins = selected?.results ?? readOrigins(fn, 'results', true);
    // Unique virtual positions give distinct omitted bindings distinct identities
    // when comparing predicates from different displaced winners.
    let virtual = ContractFormals(declaration).length;
    for (const { method, positions, types } of sources ?? []) {
      const origins = readOrigins(method, 'results', true);
      const projected = displacedBindings(method, types, positions, () => virtual++);
      for (const { reading } of origins) Object.assign(reading, projected);
      resultOrigins.push(...origins);
    }
    const inputs = contractInputs(fn, entryOrigins, resultOrigins);
    const entries = Q(yield* applyContractSelectors(fn, entryOrigins, inputs));
    const matched = Q(yield* applyContractSelectors(fn, resultOrigins, inputs));
    const results = distinctResults(matched);
    if (!results.length && !entries.some((item) => item.clauses.length)) return;
    const formals = ContractFormals(declaration);
    const rests = formals.filter((p) => p.type === 'BindingRestElement');
    const fixedView = rests.length > 0 && [...entries, ...results].some(({ reading }) =>
      ContractFormals(reading.declaration).every((p) => p.type !== 'BindingRestElement' && !(p.type === 'FunctionTypeParameter' && p.Rest)));
    const patterns = new Map<ParseNode, Value | undefined>(formals.filter((p) => 'BindingPattern' in p && p.BindingPattern).map((p) => [p, undefined]));
    let projection: ContractProjection | undefined;
    for (const source of [...entries, ...results]) {
      const { reading, clauses } = source;
      if (!reading.positions && reading.captured === fn && reading.declaration === declaration) continue;
      for (const clause of clauses) {
        const subjects = PotentialContractSubjects(clause);
        const programs = DeclaringPatternsOf(clause);
        for (const program of programs) if (!program.rest) {
          (reading.patternPrograms ??= new Map()).set(program.position, program);
          if (program.leaf) {
            const slot = reading.positions?.[program.position] ?? program.position;
            const observed = ContractPatternLayout(declaration).formals.get(formals[slot])?.get(program.leaf.path);
            if (observed) patterns.set(observed.element, undefined);
          }
        }
        if (!subjects.length && !programs.length) continue;
        projection ??= { implementation: ContractPatternLayout(declaration), slots: new Map(), names: new Map() };
        for (const program of programs) if (program.rest) {
          const rests = projection.iteratorRests ??= new Map();
          rests.set(source, [...rests.get(source) ?? [], program]);
        }
        for (const subject of subjects) {
          if (subject.iteratorRoot === undefined) continue;
          const sources = projection.iteratorSubjects ??= new Map();
          let required = sources.get(source);
          if (!required) sources.set(source, required = new Set());
          required.add(subject);
        }
        for (const element of ObservedContractElements(declaration, clause)) patterns.set(element, undefined);
      }
    }
    if (projection) {
      // A reached entry and a retained result from the same origin share one
      // initialized fallback. Two factory evaluations of one AST do not.
      for (const result of results) {
        const entry = entries.find((item) => sameReading(item, result.method, result.reading));
        if (entry) {
          for (const [position, program] of result.reading.patternPrograms ?? []) (entry.reading.patternPrograms ??= new Map()).set(position, program);
          result.reading = entry.reading;
        }
      }
    }
    const runs = fixedView ? new Map<ParseNode, readonly Value[]>(rests.map((p) => [p, []])) : undefined;
    contractActivations.set(environment, { fn, environment, formals, args, patterns, projection, runs, entries, results });
  }
}

export function RetainContractPattern(environment: EnvironmentRecord | UndefinedValue, pattern: ParseNode, value: Value): void {
  const patterns = environment instanceof DeclarativeEnvironmentRecord && contractActivations.get(environment)?.patterns;
  if (patterns && patterns.has(pattern)) patterns.set(pattern, value);
}

// A selected nested property default can destructure a replacement while the
// inherited contract still needs the original property at this occurrence.
export function RetainContractDefault(environment: EnvironmentRecord | UndefinedValue, element: ParseNode): void {
  const activation = environment instanceof DeclarativeEnvironmentRecord && contractActivations.get(environment);
  if (activation && activation.projection && activation.patterns.has(element)) {
    (activation.projection.diverted ??= new Set()).add(element);
  }
}

function divertedContractPath(projection: ContractProjection, part?: ContractPatternSubject): boolean {
  if (projection.diverted) {
    for (let step = part; step; step = step.parent) {
      if (projection.diverted.has(step.element)) return true;
    }
  }
  return false;
}

export function RetainContractRest(environment: EnvironmentRecord | UndefinedValue, formal: ParseNode, values: readonly Value[] | ObjectValue, count: number): void {
  const runs = environment instanceof DeclarativeEnvironmentRecord && contractActivations.get(environment)?.runs;
  if (!runs || !runs.has(formal)) return;
  // Fresh rest storage has ordinary indexed data properties. Reading those
  // slots here invokes no user getters, and reference occurrences stay borrowed.
  const items = values instanceof ObjectValue
    ? Array.from({ length: count }, (_, i) => values.properties.get(Value(String(i)))?.Value ?? Value.undefined) : values;
  runs.set(formal, items);
}

function contractActivation(environment: EnvironmentRecord): ContractActivation | undefined {
  for (let scope: EnvironmentRecord | null = environment; scope; scope = scope.OuterEnv) {
    const activation = contractActivations.get(scope);
    if (activation) return activation;
    if (scope instanceof FunctionEnvironmentRecord) break;
  }
  return undefined;
}

function contractTypeScope(fn: object, reading: ContractReading, outer: EnvironmentRecord, actualFrame: ReadonlyMap<string, TypeRecord> | undefined) {
  const owner = enclosingContractOwner(reading.declaration);
  const parametersOf = (node: ParseNode | undefined) =>
    (node as { TypeParameters?: ParseNode.TypeParameters } | undefined)?.TypeParameters?.TypeParameterList ?? [];
  const ownerParameters = parametersOf(owner);
  const sourceParameters = parametersOf(reading.declaration);
  const captures = (reading.declaration as { TypeParameters?: ParseNode.TypeParameters }).TypeParameters?.Captures ?? [];
  const frame = new Map(reading.captured?.TypeParameterFrame ?? []);
  ownerParameters.forEach((parameter, i) => {
    const argument = reading.application?.Arguments[i];
    if (argument !== undefined && typeof argument !== 'number') bindTypeParameter(frame, parameter.BindingIdentifier.name, argument, parameter);
  });
  if (reading.selectorBindings) {
    const parameters = [...sourceParameters, ...captures];
    for (const parameter of parameters) {
      const name = parameter.BindingIdentifier.name;
      const value = reading.selectorBindings.get(name);
      if (value) bindTypeParameter(frame, name, value, parameter);
    }
    return { environment: NewTypeParameterEnvironment(outer, [...ownerParameters, ...parameters], frame), frame };
  }
  const actual = functionTypeParameters(fn);
  sourceParameters.forEach((parameter, i) => {
    const counterpart = actual?.[i];
    const argument = counterpart && actualFrame?.get(counterpart.BindingIdentifier.name);
    if (argument) bindTypeParameter(frame, parameter.BindingIdentifier.name, argument, parameter);
  });
  const parameters = [...ownerParameters, ...sourceParameters, ...captures];
  return { environment: parameters.length ? NewTypeParameterEnvironment(outer, parameters, frame) : outer, frame };
}

// A factory can evaluate the same declaring syntax in several lexical activations.
const inheritedVerification = new WeakMap<object, WeakMap<ParseNode, object>>();
function inheritedVerificationKey(fn: object, clause: ParseNode, reading: ContractReading): object {
  const owner = reading.captured?.Environment ?? fn;
  let clauses = inheritedVerification.get(owner);
  if (!clauses) inheritedVerification.set(owner, clauses = new WeakMap());
  let key = clauses.get(clause);
  if (!key) clauses.set(clause, key = {});
  return key;
}

/** Check only the part of each call alternative that can be decided without
 * entering a call. A runtime subject is decided after argument initialization.
 * All clauses of one alternative share its stating scope and applied types. */
export function* SpecializationWhereHolds(fn: object, frame: Map<string, TypeRecord>, argumentFrame = frame): PlainEvaluator<boolean> {
  const declaration = (fn as MethodSource).ECMAScriptCode?.parent;
  const inherited = declaration && (methodContracts.has(fn) || DirectWhereDeclarationsOf(declaration).length) ? readOrigins(fn, 'entries', false) : [];
  const active = Q(yield* applyContractSelectors(fn, inherited, contractInputs(fn, inherited, [], argumentFrame)));
  if (inherited.length && !active.length) return true;
  const alternatives = active.length ? active : [{ reading: undefined, clauses: functionWhereClauses(fn) }];
  const context = surroundingAgent.runningExecutionContext;
  const outer = context.LexicalEnvironment;
  const savedPrivate = context.PrivateEnvironment;
  const savedRealm = context.Realm;
  const savedScript = context.ScriptOrModule;
  for (const { reading: origin, clauses } of alternatives) {
    const reading = origin?.captured === fn && origin?.declaration === declaration ? undefined : origin;
    if (!clauses?.length) return true;
    const scope = reading && contractTypeScope(fn, reading, reading.captured?.Environment ?? (fn as MethodSource).Environment, frame);
    if (scope) {
      context.LexicalEnvironment = scope.environment;
      if (reading?.captured) {
        context.PrivateEnvironment = reading.captured.PrivateEnvironment;
        context.Realm = reading.captured.Realm ?? savedRealm;
        context.ScriptOrModule = reading.captured.ScriptOrModule ?? savedScript;
      }
      pushTypeParameterFrame(scope.frame);
    }
    try {
      let admitted = true;
      for (const clause of clauses) {
        if (clause.type !== 'WhereClause' || ContractReadsCall(clause)) continue;
        const inputs = scope?.frame ?? frame;
        const key = reading ? inheritedVerificationKey(fn, clause, reading) : clause;
        if (GenericWhereVerified(key, inputs)) continue;
        BeginFragmentEvaluation();
        let verdict;
        try {
          verdict = Q(yield* EvaluateContractPredicate(clause.RefinementPredicate));
        } finally {
          EndFragmentEvaluation();
        }
        if (ToBoolean(verdict) === Value.false) {
          admitted = false;
          break;
        }
        MarkGenericWhereVerified(key, inputs);
      }
      if (admitted) return true;
    } finally {
      if (scope) popTypeParameterFrame();
      context.LexicalEnvironment = outer;
      context.PrivateEnvironment = savedPrivate;
      context.Realm = savedRealm;
      context.ScriptOrModule = savedScript;
    }
  }
  return false;
}

function contractSlots(activation: ContractActivation, reading: ContractReading, initialized = true): readonly ContractSlot[] {
  if (reading.positions) return reading.projectedFormals ??= reading.positions.map((i) => activation.formals[i]);
  const sourceFormals = ContractFormals(reading.declaration);
  if (!activation.runs || sourceFormals.some((p) => p.type === 'BindingRestElement' || (p.type === 'FunctionTypeParameter' && p.Rest))) {
    return activation.formals;
  }
  if (activation.fixed) return activation.fixed;
  const fixed = activation.formals.flatMap<ContractSlot>((p) => activation.runs!.get(p) ?? [p]);
  // During formal initialization a later rest run may still be empty.
  if (initialized) activation.fixed = fixed;
  return fixed;
}

function contractSlotId(formal: ContractSlot | undefined, position: number): ParseNode | number {
  return !formal || formal instanceof Value ? position : formal;
}

/** Compute the finite demand at the moment this occurrence begins iteration.
 * A fixed source can address a trailing implementation formal after a rest
 * run. Only preceding runs have to be initialized to locate that formal. */
function beginContractIterator(activation: ContractActivation, id: ParseNode | number, rootPath: string, initialized: boolean): ContractIteratorPlan | undefined {
  const projection = activation.projection;
  if (!projection?.iteratorSubjects?.size && !projection?.iteratorRests?.size) return undefined;
  const actual = typeof id === 'number' ? undefined : projection.implementation.formals.get(id);
  let plan: ContractIteratorPlan | undefined;
  for (const [source, subjects] of projection.iteratorSubjects ?? []) {
    const slots = contractSlots(activation, source.reading, initialized);
    for (const subject of subjects) {
      if (contractSlotId(slots[subject.position], subject.position) !== id
          || (subject.iteratorRoot?.path ?? '') !== rootPath || CorrespondingContractName(actual?.get(subject.path), subject)) continue;
      if (source.reading.patternPrograms?.has(subject.position)) continue;
      plan ??= new ContractIteratorPlan(rootPath);
      const observation = plan.require(subject);
      observation.capture = true;
      if (subject.fallbackName) {
        const reading = source.reading;
        const owner = observation.owner ?? observation;
        (owner.pending ??= []).push({ observe: function* (): PlainEvaluator {
          let names = projection.names.get(reading);
          if (!names) projection.names.set(reading, names = new Map());
          if (!names.has(subject.name!) && (observation.value ?? Value.undefined) === Value.undefined) {
            if (subject.earlierBinding) {
              Q(yield* prepareContractSubject(activation.fn, activation, reading, slots, names, subject.earlierBinding));
            }
            const value = Q(yield* readContractDefaultName(activation.fn, reading, subject.fallbackName!, subject.beforeInitialization, activation));
            names.set(subject.name!, Q(yield* CopyValueClassInstance(value)));
          }
          return undefined;
        } });
      }
    }
  }
  if (!rootPath) for (const [source, programs] of projection.iteratorRests ?? []) {
    const slots = contractSlots(activation, source.reading, initialized);
    for (const program of programs) {
      const formal = slots[program.position], start = program.rest!.start;
      if (contractSlotId(formal, program.position) !== id || matchingRest(formal, start)) continue;
      plan ??= new ContractIteratorPlan(rootPath);
      const prior = plan.root.tail;
      if (!prior || start < prior.start) plan.root.tail = { start, values: [] };
    }
  }
  if (plan) {
    const bySlot = projection.iterators ??= new Map();
    let roots = bySlot.get(id);
    if (!roots) bySlot.set(id, roots = new Map());
    roots.set(rootPath, plan);
  }
  return plan;
}

export function SelectedContractIterator(environment: EnvironmentRecord | UndefinedValue, pattern: ParseNode.ArrayBindingPattern) {
  const activation = environment instanceof DeclarativeEnvironmentRecord && contractActivations.get(environment);
  if (!activation || !activation.projection || !activation.projection.iteratorSubjects && !activation.projection.iteratorRests) return undefined;
  const leading = activation.projection.implementation.leadingArrays.get(pattern);
  if (!leading || divertedContractPath(activation.projection, leading.container)) return undefined;
  return beginContractIterator(activation, leading.formal, leading.container?.path ?? '', false)?.root;
}

// The empty path is the admitted whole parameter. Keeping that observation
// also prevents two leaves from dereferencing a borrowed argument twice.
function* readContractProperty(activation: ContractActivation, slot: ObservedSlot, part?: ContractPatternSubject): ValueEvaluator {
  const path = part?.path ?? '';
  const cached = slot.raw.get(path);
  if (cached !== undefined) return cached;
  let value: Value;
  if (part) {
    const step = slot.actual?.get(path);
    const actual = step && !divertedContractPath(activation.projection!, step.parent)
      ? activation.patterns.get(step.element) : undefined;
    if (actual !== undefined) value = actual;
    else {
      const object = Q(yield* readContractProperty(activation, slot, part.parent));
      if (part.previous) Q(yield* readContractProperty(activation, slot, part.previous));
      Assert(typeof part.key === 'string');
      value = Q(yield* GetV(object, Value(part.key)));
    }
  } else {
    const formal = slot.formal;
    if (formal instanceof ReferenceValue) value = Q(yield* DecayReferenceValue(formal));
    else if (formal instanceof Value) value = formal;
    else {
      const name = ContractFormalName(formal);
      if (name) value = Q(yield* activation.environment.GetBindingValue(Value(name), Value.true));
      else value = (formal && activation.patterns.get(formal)) ?? activation.args[slot.position] ?? Value.undefined;
    }
  }
  slot.raw.set(path, value);
  return value;
}

/** Actual parameter bindings stay live. A missing by-value leaf takes one
 * parameter copy, while intermediate objects keep their ordinary identity. */
function* PrepareContractSubjects(fn: object, activation: ContractActivation, clauses: readonly ParseNode.WhereClause[], reading: ContractReading): ValueEvaluator {
  const projection = activation.projection;
  if (!projection || !clauses.length) return Value.undefined;
  const slots = contractSlots(activation, reading);
  let names = projection.names.get(reading);
  if (!names) projection.names.set(reading, names = new Map());
  for (const clause of clauses) {
    for (const program of DeclaringPatternsOf(clause)) {
      Q(yield* prepareDeclaringPattern(fn, activation, reading, slots, names, program));
    }
    for (const property of ContractSubjectsOf(clause)) {
      const program = reading.patternPrograms?.get(property.position);
      if (program) Q(yield* prepareDeclaringPattern(fn, activation, reading, slots, names, program));
      else Q(yield* prepareContractSubject(fn, activation, reading, slots, names, property));
    }
  }
  return Value.undefined;
}

function matchingRest(formal: ContractSlot, start: number) {
  const pattern = formal && !(formal instanceof Value) && 'BindingPattern' in formal && formal.BindingPattern;
  const rest = pattern && pattern.type === 'ArrayBindingPattern' && pattern.BindingElementList.length === start && pattern.BindingRestElement;
  return rest && !rest.TypeAnnotation && !(rest as { Ref?: boolean }).Ref && rest.BindingIdentifier?.name;
}

// A general initializer or computed key is a binding program in its own
// declaring closure. Run it once on an admitted whole input. A selected
// destructuring traversal cannot be restarted to manufacture a second input.
function* prepareDeclaringPattern(fn: object, activation: ContractActivation, reading: ContractReading, slots: readonly ContractSlot[],
  names: Map<string, ContractLocal>, program: DeclaringPattern): ValueEvaluator {
  const formal = slots[program.position];
  if (program.rest) {
    const { name, start } = program.rest;
    if (names.has(name)) return Value.undefined;
    const actual = matchingRest(formal, start);
    const binding = actual && activation.environment.bindings.get(Value(actual));
    if (binding) {
      names.set(name, binding);
      return Value.undefined;
    }
    const id = contractSlotId(formal, program.position);
    let plan = activation.projection?.iterators?.get(id)?.get('');
    if (!plan) {
      plan = beginContractIterator(activation, id, '', true);
      Assert(plan?.root.tail !== undefined);
      const input = Q(yield* readContractProperty(activation, { formal, position: program.position, raw: new Map(), copies: new Map() }));
      Q(yield* ObserveContractIterator(input, plan.root));
    }
    const tail = plan.root.tail!;
    const length = Math.max(0, tail.values.length - (start - tail.start));
    const array = X(ArrayCreate(length));
    for (let i = 0; i < length; i++) {
      X(CreateDataPropertyOrThrow(array, Value(String(i)), tail.values[i + start - tail.start]));
    }
    names.set(name, array);
    return Value.undefined;
  }
  if (program.names.every((name) => names.has(name))) return Value.undefined;
  const id = contractSlotId(formal, program.position);
  const projection = activation.projection!;
  let slot = projection.slots.get(id);
  if (!slot) {
    slot = { formal, position: program.position, actual: typeof id === 'number' ? undefined : projection.implementation.formals.get(id), raw: new Map(), copies: new Map() };
    projection.slots.set(id, slot);
  }
  let input: Value;
  if (formal && !(formal instanceof Value) && 'BindingPattern' in formal && formal.BindingPattern) {
    if (!program.leaf || typeof program.leaf.key !== 'string') {
      return Throw.TypeError('$1', Value('the selected binding does not supply the inherited pattern without a second traversal'));
    }
    // Reuse the observed property. The carrier cannot escape a single fixed
    // by-value leaf. The old initializer still sees the original arguments.
    const raw = Q(yield* readContractProperty(activation, slot, program.leaf));
    const carrier = OrdinaryObjectCreate(Value.null);
    X(CreateDataPropertyOrThrow(carrier, Value(program.leaf.key), raw));
    input = carrier;
  } else input = Q(yield* readContractProperty(activation, slot));
  const inherited = inheritContractScope(fn, reading, activation.environment, activation, program.position);
  const scope = inherited.environment;
  Assert(scope instanceof InheritedContractEnvironment);
  // The ordinary binding algorithm initializes these cells in source order.
  for (const name of program.names) {
    scope.bindings.delete(Value(name));
    Q(yield* scope.CreateMutableBinding(Value(name), Value.false));
  }
  const captured = { ...reading.captured!, Environment: scope };
  Q(yield* InCapturedTypeContext(captured, () => BindingInitialization(program.pattern, input, scope), inherited.frame));
  for (const name of program.names) names.set(name, scope.bindings.get(Value(name))!);
  // A closure created in an initializer may read a later parameter after
  // initialization. Direct reads during the program have already met the TDZ.
  const complete = inheritContractScope(fn, reading, activation.environment, activation).environment;
  if (complete instanceof InheritedContractEnvironment) {
    scope.readOmitted = complete.readOmitted;
    for (const [key, binding] of complete.bindings) {
      if (!program.names.includes(key.stringValue())) scope.bindings.set(key, binding);
    }
  }
  return Value.undefined;
}

function* prepareContractSubject(fn: object, activation: ContractActivation, reading: ContractReading, slots: readonly ContractSlot[],
  names: Map<string, ContractLocal>, property: ContractPatternSubject): ValueEvaluator {
  if (names.has(property.name!)) return Value.undefined;
  const projection = activation.projection!;
  const position = property.position;
  const formal = slots[position];
  // A fixed view of a rest parameter distinguishes occurrences even when
  // two arguments refer to the same object.
  const id = contractSlotId(formal, position);
  let slot = projection.slots.get(id);
  if (!slot) {
    const actual = typeof id === 'number' ? undefined : projection.implementation.formals.get(id);
    slot = { formal, position, actual, raw: new Map(), copies: new Map() };
    projection.slots.set(id, slot);
  }
  const name = CorrespondingContractName(slot.actual?.get(property.path), property);
  const binding = name && activation.environment.bindings.get(Value(name));
  if (binding) {
    names.set(property.name!, binding);
    return Value.undefined;
  }
  // Share the observed input across declaring defaults. The choice made
  // for one missing operand must never supply another origin's fallback.
  let value = slot.copies.get(property.path);
  if (value === undefined) {
    if (property.iteratorRoot !== undefined) {
      const rootPath = property.iteratorRoot?.path ?? '';
      let plan = projection.iterators?.get(id)?.get(rootPath);
      if (!plan) {
        plan = beginContractIterator(activation, id, rootPath, true);
        Assert(plan !== undefined);
        const input = Q(yield* readContractProperty(activation, slot, property.iteratorRoot ?? undefined));
        Q(yield* ObserveContractIterator(input, plan.root));
      }
      if (names.has(property.name!)) return Value.undefined;
      value = plan.positions.get(property.path)?.value ?? Value.undefined;
    } else {
      const raw = Q(yield* readContractProperty(activation, slot, property));
      value = Q(yield* CopyValueClassInstance(raw));
    }
    slot.copies.set(property.path, value);
  }
  if (value === Value.undefined) {
    if (property.fallbackName) {
      let earlier: ContractLocal | undefined;
      if (property.earlierBinding) {
        Q(yield* prepareContractSubject(fn, activation, reading, slots, names, property.earlierBinding));
        earlier = names.get(property.earlierBinding.name!);
      }
      // A captured by-value operand already is the result of reading that
      // binding. Live aliases and free names still need ordinary resolution.
      if (earlier instanceof Value) value = earlier;
      else value = Q(yield* readContractDefaultName(fn, reading, property.fallbackName, property.beforeInitialization));
      value = Q(yield* CopyValueClassInstance(value));
    } else if (property.fallback !== undefined) value = Value(property.fallback);
  }
  names.set(property.name!, value);
  return Value.undefined;
}

function* readContractDefaultName(fn: object, reading: ContractReading, reference: ParseNode.IdentifierReference, beforeInitialization = false, activation?: ContractActivation): ValueEvaluator {
  const context = surroundingAgent.runningExecutionContext;
  const prior = context.LexicalEnvironment;
  const inherited = inheritContractScope(fn, reading, prior, activation ?? contractActivation(prior));
  const privateEnvironment = context.PrivateEnvironment;
  const realm = context.Realm;
  const script = context.ScriptOrModule;
  context.LexicalEnvironment = inherited.environment;
  if (reading.captured) {
    context.PrivateEnvironment = reading.captured.PrivateEnvironment;
    context.Realm = reading.captured.Realm ?? realm;
    context.ScriptOrModule = reading.captured.ScriptOrModule ?? script;
  }
  pushTypeParameterFrame(inherited.frame);
  try {
    if (beforeInitialization) return Throw.ReferenceError('$1 cannot be used before initialization', Value(reference.name));
    return Q(yield* GetValue(Q(yield* Evaluate(reference))));
  } finally {
    popTypeParameterFrame();
    context.LexicalEnvironment = prior;
    context.PrivateEnvironment = privateEnvironment;
    context.Realm = realm;
    context.ScriptOrModule = script;
  }
}

function inheritContractScope(fn: object, reading: ContractReading, prior: EnvironmentRecord,
  activation = contractActivation(prior), initializing?: number) {
  const call = GetThisEnvironment();
  const source = reading.captured?.Environment ?? (fn as MethodSource).Environment;
  const typeScope = contractTypeScope(fn, reading, source, currentTypeParameterFrame());
  if (!(call instanceof FunctionEnvironmentRecord)) return typeScope;
  const scope = new InheritedContractEnvironment(call, typeScope.environment, reading.home);
  const impl = (fn as MethodSource).ECMAScriptCode?.parent;
  if (activation && impl) {
    const sourceFormals = ContractFormals(reading.declaration);
    const slots = contractSlots(activation, reading);
    sourceFormals.forEach((formal, i) => {
      const name = ContractFormalName(formal);
      if (!name) return;
      const key = Value(name);
      if (initializing !== undefined && i >= initializing) {
        scope.CreateImmutableBinding(key, Value.true);
        return;
      }
      if (reading.omissions && reading.positions![i] >= activation.formals.length) {
        scope.CreateImmutableBinding(key, Value.true);
        return;
      }
      const counterpart = slots[i];
      if (counterpart instanceof ReferenceValue) {
        CreateRefBinding(scope, Value(name), counterpart.Location, true);
        return;
      }
      if (counterpart instanceof Value) {
        scope.CreateImmutableBinding(Value(name), Value.true);
        X(scope.InitializeBinding(Value(name), counterpart));
        return;
      }
      const actualName = ContractFormalName(counterpart);
      const binding = actualName && activation.environment.bindings.get(Value(actualName));
      if (binding) scope.bindings.set(Value(name), binding);
      else {
        scope.CreateImmutableBinding(Value(name), Value.true);
        X(scope.InitializeBinding(Value(name), activation.patterns.get(counterpart) ?? activation.args[i] ?? Value.undefined));
      }
    });
    if (reading.omissions) {
      const omitted = reading.omissions;
      scope.readOmitted = (key) => {
        const index = sourceFormals.findIndex((formal) => ContractFormalName(formal) === key.stringValue());
        if (index < 0 || reading.positions![index] < activation.formals.length || (initializing !== undefined && index >= initializing)) return undefined;
        return readOmittedContractParameter(fn, activation, omitted, index);
      };
    }
    const later = initializing === undefined ? undefined : new Set(sourceFormals.slice(initializing).flatMap((p) =>
      'BindingPattern' in p && p.BindingPattern ? BoundNames(p.BindingPattern).map((v) => v.stringValue()) : []));
    const projected = activation.projection?.names.get(reading);
    for (const name of ContractPatternLayout(reading.declaration).boundNames) {
      const key = Value(name), local = !later?.has(name) ? projected?.get(name) : undefined;
      if (local && !(local instanceof Value)) scope.bindings.set(key, local);
      else {
        // Even an unavailable pattern local shadows names in the outer scope.
        scope.CreateImmutableBinding(key, Value.true);
        if (local) X(scope.InitializeBinding(key, local));
      }
    }
    if (initializing !== undefined && activation.projection) {
      const omitted = scope.readOmitted;
      const layout = ContractPatternLayout(reading.declaration);
      scope.readOmitted = (key) => {
        const name = key.stringValue(), subject = layout.names.get(name);
        if (!subject || subject.position >= initializing || scope.bindings.get(key)?.initialized) return omitted?.(key);
        return (function* (): ValueEvaluator {
          const projection = activation.projection!;
          let names = projection.names.get(reading);
          if (!names) projection.names.set(reading, names = new Map());
          Q(yield* prepareContractSubject(fn, activation, reading, slots, names, subject));
          const binding = names.get(name)!;
          if (binding instanceof Value) return binding;
          scope.bindings.set(key, binding);
          return yield* DeclarativeEnvironmentRecord.prototype.GetBindingValue.call(scope, key, Value.true);
        })();
      };
    }
    const argsBinding = activation.environment.bindings.get(Value('arguments'));
    if (argsBinding && !scope.bindings.has(Value('arguments'))) scope.bindings.set(Value('arguments'), argsBinding);
  }
  return { environment: scope, frame: typeScope.frame };
}

function* readOmittedContractParameter(fn: object, activation: ContractActivation, omitted: OmittedContractParameters, index: number): ValueEvaluator {
  const known = omitted.values.get(index);
  if (known !== undefined) return known;
  const formal = ContractFormals(omitted.source.declaration)[index];
  let value: Value = Value.undefined;
  if (formal.type === 'SingleNameBinding' && formal.Initializer) {
    const inherited = inheritContractScope(fn, omitted.source, activation.environment, activation, index);
    const captured = { ...omitted.source.captured!, Environment: inherited.environment };
    value = Q(yield* InCapturedTypeContext(captured, function* () {
      const raw = Q(yield* GetValue(Q(yield* Evaluate(formal.Initializer!))));
      return yield* CheckedConvertValue(raw, omitted.types[index].Type);
    }, inherited.frame));
  }
  omitted.values.set(index, value);
  return value;
}

function* VerifyContractClauses(fn: object, clauses: readonly ParseNode[] | null, result: Value, args: readonly Value[], phase: 'entry' | 'result' | 'all',
  reading?: ContractReading): ValueEvaluator {
  if (!clauses || clauses.length === 0) {
    return Value.undefined;
  }
  for (const clause of clauses) {
    if (!reading && GenericWhereVerified(clause, currentTypeParameterFrame() ?? new Map())) continue;
    const predicate = (clause as unknown as { RefinementPredicate?: object }).RefinementPredicate;
    if (!predicate) {
      continue;
    }
    if (phase !== 'all' && PredicateNamesReturn(predicate) !== (phase === 'result')) continue;
    // #sec-evaluatebuildercall: do not expose a helper's open graph to a
    // predicate, or silently drop its check. Preserve this activation's
    // lexical and generic inputs until all of the result's edges close.
    if (phase === 'result' && BuilderOperand(result)) {
      if (args.some((arg) => arg instanceof ReferenceValue || arg instanceof ReferenceRunValue)) {
        return Throw.TypeError('a recursive result check cannot retain a borrowed argument');
      }
      const context = surroundingAgent.runningExecutionContext;
      const captured: CapturedTypeContext = {
        Environment: context.LexicalEnvironment, PrivateEnvironment: context.PrivateEnvironment,
        Realm: context.Realm, ScriptOrModule: context.ScriptOrModule, TypeParameterFrame: currentTypeParameterFrame(),
      };
      DeferBuilderContract(result, (type) => InCapturedTypeContext(captured,
        () => VerifyContractClauses(fn, [clause], type, args, 'result', reading)));
      continue;
    }
    // EVERY clause, with `return` bound for every one. #sec-checked-contracts:
    // "at every concrete evaluation of the builder ... each clause is evaluated
    // with `return` bound to it, and a clause that is falsy is a type error".
    //
    // A clause that did not mention `return` was skipped, so one constraining
    // only the arguments - `where by > 0`, the ordinary shape of a precondition
    // and the one Eiffel's `require`, Dafny's `requires` and Ada's `Pre` all
    // take - was accepted at every application and checked nowhere. It read as a
    // guarantee and was inert.
    //
    // The guard decided TWO things and should have decided one: when to push the
    // binding, which is cheap enough to do unconditionally, and whether to
    // evaluate, which was never its business. A specialization predicate is
    // evaluated with its bound parameters; a result contract likewise needs
    // the result binding for every clause.
    PushContractReturn(result);
    let verdict;
    // A clause reads the function's type parameters, value generics among
    // them, as the application bound them (#sec-generic-where).
    const contractContext = surroundingAgent.runningExecutionContext;
    const priorEnvironment = contractContext.LexicalEnvironment;
    const contractParameters = functionTypeParameters(fn as never);
    const contractFrame = currentTypeParameterFrame();
    const savedPrivate = contractContext.PrivateEnvironment;
    const savedRealm = contractContext.Realm;
    const savedScript = contractContext.ScriptOrModule;
    if (reading) {
      const inherited = inheritContractScope(fn, reading, priorEnvironment);
      if (!ContractReadsCall(clause) && GenericWhereVerified(inheritedVerificationKey(fn, clause, reading), inherited.frame)) {
        PopContractReturn();
        continue;
      }
      contractContext.LexicalEnvironment = inherited.environment;
      if (reading.captured) {
        contractContext.PrivateEnvironment = reading.captured.PrivateEnvironment;
        contractContext.Realm = reading.captured.Realm ?? savedRealm;
        contractContext.ScriptOrModule = reading.captured.ScriptOrModule ?? savedScript;
      }
      pushTypeParameterFrame(inherited.frame);
    } else if (contractParameters?.length && contractFrame) {
      contractContext.LexicalEnvironment = NewTypeParameterEnvironment(priorEnvironment, contractParameters, contractFrame);
    }
    try {
      verdict = Q(yield* EvaluateContractPredicate(predicate as ParseNode));
    } finally {
      if (reading) popTypeParameterFrame();
      contractContext.LexicalEnvironment = priorEnvironment;
      contractContext.PrivateEnvironment = savedPrivate;
      contractContext.Realm = savedRealm;
      contractContext.ScriptOrModule = savedScript;
      PopContractReturn();
    }
    if (ToBoolean(verdict) === Value.false) {
      // #sec-checked-contracts: "a clause that is falsy is a type error naming
      // THE BUILDER, THE ARGUMENTS IT WAS GIVEN, AND THE CLAUSE" - three things,
      // and a different requirement from the generic bound's, which is "reported
      // against the clause's source". Reusing the bound's message named none of
      // them.
      const name = (fn as { properties?: Map<unknown, { Value?: Value }> }).properties === undefined
        ? 'the builder' : 'the builder';
      // A method has no BindingIdentifier; its own `name` property is the
      // name it was defined with, so the message names `m` rather than
      // "the builder" (round 5, Q7).
      const ownName = (fn as { properties?: Map<unknown, { Value?: Value }> }).properties?.get(Value('name'))?.Value;
      const declared = (fn as { ECMAScriptCode?: { parent?: { BindingIdentifier?: { name?: string } } } })
        .ECMAScriptCode?.parent?.BindingIdentifier?.name
        ?? (ownName instanceof JSStringValue && ownName.stringValue() !== '' ? ownName.stringValue() : undefined);
      const shown = args.length === 0 ? '()' : `(${args.map((a) => safeDisplay(a)).join(', ')})`;
      return Throw.TypeError(
        'the contract of $1 is not satisfied by $2: $3',
        Value(declared ?? name),
        Value(shown),
        Value(clauseSourceText(clause as object) ?? 'the clause'),
      );
    }
  }
  return Value.undefined;
}
/** The object literal a function returns, where its body is that one expression or one top-level return. */
function returnedLiteralOf(fn: AnnotatedFunction): ParseNode | undefined {
  const code = fn.ECMAScriptCode as ParseNode | undefined;
  if (code?.type === 'ConciseBody' || code?.type === 'AsyncConciseBody') return code.ExpressionBody.AssignmentExpression;
  const statements = (code as { FunctionStatementList?: readonly ParseNode[] } | undefined)?.FunctionStatementList;
  const returns = statements?.filter((statement) => statement.type === 'ReturnStatement') ?? [];
  return returns.length === 1 && statements!.length === 1 ? (returns[0] as ParseNode.ReturnStatement).Expression ?? undefined : undefined;
}

export function* EnforceReturnType(fn: AnnotatedFunction, value: Value, completion?: object): ValueEvaluator {
  // Primitive dispatch admits the raw result at the resolved base type while
  // its selected capture frame is active. It then composes result metadata.
  // Re-resolving this full annotation here would re-enter a metadata cast.
  if ((fn as { IsPrimitiveOperator?: boolean }).IsPrimitiveOperator === true) {
    return value;
  }
  const conversionTarget = ConversionResultTypeNode(fn);
  if (conversionTarget) {
    // An explicitly written return annotation remains an additional contract.
    // In particular, :any cannot erase the declared conversion target.
    const written = returnAnnotationOf(fn);
    if (written) {
      const record = Q(yield* TypeNodeToTypeRecord(written.Type));
      if (record.Kind !== 'void') {
        value = Q(yield* EnforceAnnotation(written, value));
      }
    }
    const target = Q(yield* TypeNodeToTypeRecord(conversionTarget));
    // Nominal conversion plans already require the selected operation itself
    // to produce a member. Result admission must not retry through a target
    // constructor or inbound operator after receiving a nonmember.
    if (target.Kind === 'nominal' && !Q(yield* IsOfType(value, target))) {
      return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(target)));
    }
    return Q(yield* RequireType(value, target));
  }
  const annotation = returnAnnotationOf(fn);
  if (!annotation) {
    // #sec-inferred-return-types: a function that declares no return type may
    // PUBLISH one, and the check-site table treats the two alike. Without this
    // the published type is a claim nothing verifies: the checker hands it to
    // every caller and no boundary ever tests that the value leaving the
    // function is of it.
    let published = publishedReturnTypeOfFunction(fn, currentTypeParameterFrame());
    if (published) {
      published = InstantiateReturnDependency(published, completion);
      published = Q(yield* NormalizeInferredClassArguments(published));
      published = Q(yield* CompleteCheckedType(published));
    }
    if (published && published.Kind !== 'void') {
      // `void` is vacuous here for the reason #sec-void-type gives for a
      // declared one: it constrains the consumer, not the value leaving.
      // A fresh object literal's own accessors are not called to admit it.
      const target = WithoutFreshAccessors(published, returnedLiteralOf(fn));
      const found = WithFoundParts(target, value);
      let result = value;
      let admitted = false;
      if (found !== target) admitted = Q(yield* IsOfType(value, found));
      if (!admitted) result = Q(yield* RequireType(value, target, undefined, ConstructionSelectionsOf(completion)));
      RetainCheckedResult(completion, published);
      return result;
    }
    return value;
  }
  // proposal-runtime-types #sec-void-type: "A call of a function whose return
  // type is `void` evaluates to *undefined*, as a call of a function with no
  // `return` statement does today. The `void` type is the statement that a
  // program must not depend on that result, not a claim that no result exists."
  // A `void` annotation therefore constrains the CONSUMER (no binding may hold
  // the result), not the value leaving the function: checking *undefined*
  // against a type with no values made `function f(): void { return; }` a
  // TypeError while the identical `function f(): void { }` passed, which is the
  // same function written two ways.
  const annotationRecord = Q(yield* TypeNodeToTypeRecord(annotation.Type));
  if (annotationRecord.Kind === 'void') {
    return value;
  }
  return Q(yield* EnforceAnnotation(annotation, value, completion));
}

/**
 * proposal-runtime-types (standardlibrary.md and temporal.md): the runtime half
 * of a typed signature on a built-in function. Where a built-in's signature gives
 * it a value-type return, this wraps its native steps so the result is carried at
 * that value type, through the same checked conversion a typed binding uses (so
 * `Temporal.Instant.compare` returns an int32 rather than a plain number). With
 * the feature off, or when the type name does not resolve, the wrapper returns the
 * built-in's own result unchanged, so a program that does not use the type system
 * sees the built-in exactly as before. This covers a fixed value-type return only;
 * the generic, element-type-flowing signatures of standardlibrary.md (a mapped
 * result's element type, a callback's inferred parameter) are compile-time and are
 * not part of this.
 */
export function withValueTypeReturn(steps: NativeSteps, typeName: string): NativeSteps {
  const wrapped: NativeSteps = function* withValueTypeReturn(this: ThisParameterType<NativeSteps>, args: Arguments, context: FunctionCallContext) {
    let result = steps.call(this, args, context);
    if (isEvaluator(result)) {
      result = yield* result;
    }
    if (!surroundingAgent.feature('runtime-types')) {
      return result;
    }
    const record = builtinTypeRecord(typeName);
    if (record === null) {
      return result;
    }
    const value = Q(result);
    if (!value) {
      return value;
    }
    return Q(yield* CheckedConvertValue(value, record));
  };
  return wrapped;
}

// proposal-runtime-types: class Type Objects. Each class constructor is
// associated at definition with the interned nominal Type Object of its class
// type; a type reference to the class name resolves to it, and membership uses
// the stored constructor directly.
/**
 * proposal-runtime-types #sec-enums: the enum an identity-compared value has
 * been claimed by, as its enumerator.
 *
 * A symbol, a class instance, and a function are compared by IDENTITY, so an
 * enumerator of an enum over one of them IS the value the program wrote - which
 * is what keeps `A.X === k`, `A.X.v`, and `A.X instanceof K` true, and is also
 * why the enum cannot be carried ON the value: one object, two enums, one slot.
 * Wrapping would carry it at the cost of every one of those three.
 *
 * So the claim is recorded here instead, outside the value, and a value may be
 * claimed by at most one enum - see the refusal at the declaration. Without that
 * rule `Reflect.typeOf` would have no single answer for a doubly-claimed value,
 * which #sec-value-types requires it to have.
 */
/**
 * Agent.enumeratorClaims belongs to the shared heap. Independent heaps
 * may each claim the same host-provided well-known symbol.
 */
function claimTable(): WeakMap<object, unknown> | undefined {
  // RuntimeTypeOf is reachable from host code, where there may be no agent yet.
  // "Unclaimed" is the answer then, rather than a throw.
  return surroundingAgent?.enumeratorClaims;
}

/**
 * Records _t_ as the enum of _value_, and returns the enum that already claimed
 * it, if any. Re-claiming for the SAME enum is not a conflict: two enumerators
 * of one declaration may share a value, as they already may for any other
 * underlying type.
 */
export function ClaimEnumerator(value: Value, t: TypeRecord): TypeRecord | undefined {
  const table = claimTable();
  if (table === undefined) {
    return undefined;
  }
  const key = value as unknown as object;
  const existing = table.get(key);
  if (existing !== undefined) {
    return existing as TypeRecord;
  }
  table.set(key, t);
  return undefined;
}

/** The enum that claimed _value_ as an enumerator, or undefined. */
export function RegisteredEnumOf(value: Value): TypeRecord | undefined {
  if (value === null || typeof value !== 'object') {
    return undefined;
  }
  const table = claimTable();
  return table?.get(value as unknown as object) as TypeRecord | undefined;
}

const classTypeObjects = new WeakMap<object, Value>();

/** Makes a class value the type that _typeObject_ stands for. */
export function AssociateClassType(ctor: object, typeObject: Value): void {
  classTypeObjects.set(ctor, typeObject);
}

/** The definition of a class has completed, and binds the parts and the subclasses that follow. */
export function CompleteClassType(ctor: ObjectValue): PlainCompletion<void> {
  SettleTypeObjectSurface(ctor);
  Q(PublishClassMethodFamily(ctor));
  const groups = formingMethodGroups.get(ctor);
  if (groups) {
    for (const group of groups) delete group.InitialInherited;
    formingMethodGroups.delete(ctor);
  }
  return undefined;
}

export function LookupClassType(ctor: object): Value | undefined {
  return classTypeObjects.get(ctor);
}

/**
 * Builds the signature of one concrete function declaration for overload
 * resolution: its parameter descriptions, with each annotated type resolved now
 * (annotation evaluation is deferred, so it is done here at declaration time and
 * the resolved types are read synchronously at each call). The rest/optional/
 * default arity is read from the parameter nodes.
 */
export function* OverloadSignatureOf(fn: Value, resolveAnnotations = true, options: { computedAsAny?: boolean, applicationBindings?: Map<string, TypeRecord> } = {}): PlainEvaluator<OverloadSignature> {
  const formals = ((fn as AnnotatedFunction).FormalParameters as readonly ParseNode[] | undefined) ?? [];
  // A caller that must not run user code (RuntimeTypeOf's
  // signature derivation) reads a formal whose annotation contains a computed
  // type - a builder call, which evaluates - as `any`, and the return likewise.
  const computedAsAny = options.computedAsAny === true;
  // Resolve each parameter's annotation to a type record up front. describeParameters
  // wants a synchronous typeOf, so pre-resolve into a map keyed by node.
  //
  // With _resolveAnnotations_ false the annotations are recorded but NOT
  // resolved: the caller wants only what the parameter nodes say - arity, rest,
  // and optional, all syntactic - and resolving reads type bindings that are not
  // initialized yet. See MakeOverloadedFunction.
  // A GENERIC
  // member's parameter and return annotations name its own type parameters,
  // which resolved here with no frame in scope - so `r(1)` against
  // `{ r(uint8), r<T>(T) }` died with "'T' is not defined" before the concrete
  // member could be chosen. The parameters bind to ~parameter~ records for the
  // resolution, and the signature carries their Type Parameter Records, so the
  // resolver can infer and rank direct receiving types. The selected function
  // binds its parameters on entry as any generic call does.
  // A generic CLASS's constructor is a generic signature over the CLASS's
  // parameters: `Reflect.typeOf(Box)` for `class Box<T> { constructor(v: T) }`
  // is `<T>(v: T) => Box.<T>`, as `Reflect.typeOf(f)` for `function f<T>(x: T):
  // T` is `<T>(x: T) => T`. Read without them the formal's `T` was not defined.
  // A SPECIALIZATION's constructor resolves under its own frame
  // (classFrameOfMethod) and is not this.
  // The frames are for RESOLUTION; the syntactic read (resolveAnnotations
  // false) looks up none of them - classFrameOfMethod types the HomeObject,
  // which for a method of an object literal is the literal holding it.
  const methodClassFrame = resolveAnnotations ? classFrameOfMethod(fn) : null;
  const constructorOfGeneric = resolveAnnotations && methodClassFrame === null ? GenericClassDeclarationOf(fn as unknown as Value) : undefined;
  // A METHOD of a generic DECLARATION: its HomeObject is the
  // declaration's prototype (or, for a static method, the declaration), whose
  // record carries no arguments, so classFrameOfMethod answers nothing and
  // `m(y: T): T` read `T` as undefined. The class's parameters are put in
  // scope as ~parameter~ records, as they are for the declaration's own
  // constructor above, and reported as the signature's where the method
  // declares none of its own.
  const declarationOfMethod = (() => {
    if (!resolveAnnotations || methodClassFrame !== null || constructorOfGeneric !== undefined) {
      return undefined;
    }
    const home = (fn as { HomeObject?: Value }).HomeObject;
    if (!home) {
      return undefined;
    }
    const asStatic = GenericClassDeclarationOf(home);
    if (asStatic !== undefined) {
      return asStatic;
    }
    const ctor = (home as unknown as { properties?: Map<unknown, { Value?: Value }> }).properties?.get(Value('constructor'))?.Value;
    return ctor ? GenericClassDeclarationOf(ctor) : undefined;
  })();
  const classParameters = constructorOfGeneric?.TypeParameters?.TypeParameterList
    ?? declarationOfMethod?.TypeParameters?.TypeParameterList;
  // A contextual method's adopted parameters belong to the function value
  // even though its source has no written type-parameter list.
  const ownTypeParameters = functionTypeParameters(fn as AnnotatedFunction);
  const genericTypeParameters = ownTypeParameters ?? classParameters;
  // A METHOD's annotations may name its CLASS's parameters (`[].<T>` on a
  // method of `vec<T, N>`); they resolve under the specialized class's frame.
  if (methodClassFrame) {
    pushTypeParameterFrame(methodClassFrame);
  }
  // A CLOSURE over a generic body captured its frame at creation
  // (`F.TypeParameterFrame`): `(y: T): T => y` returned from
  // `mk<T>` means the T that mk was called at, and resolves under that frame.
  const capturedFrame = resolveAnnotations ? ((fn as { TypeParameterFrame?: Map<string, TypeRecord> }).TypeParameterFrame ?? null) : null;
  if (capturedFrame) {
    pushTypeParameterFrame(capturedFrame);
  }
  // The class's parameters as placeholders under a method's OWN, where both exist.
  let classPlaceholders: Map<string, TypeRecord> | null = null;
  if (resolveAnnotations && ownTypeParameters && ownTypeParameters.length > 0 && classParameters && classParameters.length > 0) {
    classPlaceholders = new Map<string, TypeRecord>();
    for (const tp of classParameters) {
      const tpName = tp.BindingIdentifier?.name;
      if (tpName) {
        classPlaceholders.set(tpName, { Kind: 'parameter', Name: tpName } as TypeRecord);
      }
    }
    pushTypeParameterFrame(classPlaceholders);
  }
  let genericFrame: Map<string, TypeRecord> | null = null;
  if (resolveAnnotations && genericTypeParameters && genericTypeParameters.length > 0) {
    genericFrame = new Map<string, TypeRecord>();
    for (const tp of genericTypeParameters) {
      const tpName = tp.BindingIdentifier?.name;
      if (tpName) {
        genericFrame.set(tpName, { Kind: 'parameter', Name: tpName } as TypeRecord);
      }
    }
    pushTypeParameterFrame(genericFrame);
  }
  // A registered selection's own bindings shadow its captured outer frame.
  // The caller supplies these explicitly; an arbitrary ambient frame is not
  // evidence that this function value has been applied.
  const applicationFrame = resolveAnnotations ? options.applicationBindings : undefined;
  if (applicationFrame) {
    pushTypeParameterFrame(applicationFrame);
  }
  try {
  if (genericFrame && genericTypeParameters) {
    Q(yield* FillGenericConstraintFrame(genericTypeParameters, genericFrame, AdoptedTypeParametersOf(fn)));
  }
  const resolved = new Map<ParseNode, TypeRecord>();
  for (const p of formals) {
    const ann = (p as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation;
    if (ann) {
      if (resolveAnnotations && !(computedAsAny && containsComputedType(ann.Type))) {
        resolved.set(p, Q(yield* TypeNodeToTypeRecord(ann.Type)));
      } else {
        resolved.set(p, { Kind: 'any' } as TypeRecord);
      }
    }
  }
  const adoptedInputs = resolveAnnotations ? adoptedTypeParameters.get(fn)?.Inputs : undefined;
  const params = describeParameters(formals, (annotation) => {
    for (const [node, rec] of resolved) {
      if ((node as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation === annotation) {
        return rec;
      }
    }
    return resolved.values().next().value ?? ({ Kind: 'any' } as TypeRecord);
  });
  if (adoptedInputs) {
    const ownBindings = new Map([...(genericFrame ?? []), ...(applicationFrame ?? [])]);
    params.forEach((record, index) => {
      const adopted = adoptedInputs[index];
      if (!adopted || (formals[index] as { TypeAnnotation?: unknown }).TypeAnnotation) return;
      params[index] = { ...record,
        Type: substituteFreeTypeParameters(adopted.Type, ownBindings, ownTypeParameters ?? undefined)!,
        Optional: record.Optional || adopted.Optional,
        ...(adopted.Initial !== undefined ? { Initial: adopted.Initial } : {}),
        DeclaredDefault: record.DeclaredDefault || adopted.DeclaredDefault };
    });
  }
  // [[Untyped]]: no parameter annotation and no return annotation anywhere.
  // The return annotation belongs to the declaration, not the function object.
  // Read its syntax even when annotation resolution is deliberately disabled.
  const declaration = (fn as { ECMAScriptCode?: { parent?: { TypeAnnotation?: ParseNode.TypeAnnotation } } }).ECMAScriptCode?.parent;
  const untyped = !adoptedInputs && resolved.size === 0
    && !declaration?.TypeAnnotation
    && !((fn as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation);
  // #sec-overloading-on-return-type: the signature carries its return type so
  // the resolver can FILTER on it after ranking. The function's own
  // TypeAnnotation is its return annotation - the same one `untyped` above
  // consults to decide whether the signature is a catch-all.
  // Through returnAnnotationOf, which reaches it via ECMAScriptCode.parent. The
  // annotation is on the function's PARSE NODE and not on the function object -
  // reading `fn.TypeAnnotation` finds nothing, which is why the first attempt
  // at this produced signatures with no return type at all.
  let returnAnnotation: ReturnType<typeof returnAnnotationOf> | null = null;
  if (resolveAnnotations) {
    returnAnnotation = returnAnnotationOf(fn as AnnotatedFunction);
  }
  let ReturnType: TypeRecord | undefined;
  if (returnAnnotation) {
    // Resolved directly rather than looked up in `resolved`, which is keyed on
    // the FORMALS alone - the return annotation is never in it, so the lookup
    // this replaced could not have found anything.
    if (computedAsAny && containsComputedType(returnAnnotation.Type)) {
      ReturnType = { Kind: 'any' } as TypeRecord;
    } else {
      ReturnType = Q(yield* TypeNodeToTypeRecord(returnAnnotation.Type));
    }
  }
  const predicate = resolveAnnotations ? declaration?.TypeAnnotation : undefined;
  let Narrows: OverloadSignature['Narrows'];
  if (predicate?.NarrowsTarget && !(computedAsAny && containsComputedType(predicate.Type))) {
    Narrows = [{ Target: predicate.NarrowsTarget, Type: Q(yield* TypeNodeToTypeRecord(predicate.Type)) }];
    ReturnType = makePrimitive('boolean');
  } else if (resolveAnnotations && declaration && !declaration.TypeAnnotation) {
    const adopted = PublishedNarrowingOf(declaration);
    if (adopted) {
      Narrows = adopted.Narrows;
      ReturnType = adopted.Return ?? undefined;
      // A generator literal that adopted an iteration protocol returns a
      // generator of that protocol's element, not one that yields iterators.
      const body = (fn as { ECMAScriptCode?: { type?: string } }).ECMAScriptCode?.type;
      if (ReturnType && (body === 'GeneratorBody' || body === 'AsyncGeneratorBody')) {
        ReturnType = GeneratorTypeOfProtocol(ReturnType, body === 'AsyncGeneratorBody') ?? ReturnType;
      }
    }
  }
  const code = (fn as { ECMAScriptCode?: { type?: string } }).ECMAScriptCode;
  if (ReturnType && (code?.type === 'GeneratorBody' || code?.type === 'AsyncGeneratorBody')) {
    // #sec-generator-types: the callable returns the protocol, not a yielded value.
    ReturnType = generatorDeclaredType(ReturnType, code.type === 'AsyncGeneratorBody') ?? undefined;
  }
  return {
    Parameters: params,
    Function: fn,
    Untyped: untyped,
    ReturnType,
    ...(Narrows ? { Narrows } : {}),
    ...(genericTypeParameters && genericTypeParameters.length > 0
      ? { TypeParameters: (AdoptedTypeParametersOf(fn) ?? typeParameterRecordsOf(genericTypeParameters)).map((r) => ({ ...r,
        Constraint: (genericFrame?.get(r.Name) as { Constraint?: TypeRecord } | undefined)?.Constraint ?? r.Constraint,
        Captures: r.Captures?.map((capture) => ({ ...capture,
          Type: instantiateGenericCapture(capture, capturedFrame ?? undefined) })),
        Parameter: genericFrame?.get(r.Name) })) }
      : {}),
  };
  } finally {
    if (applicationFrame) {
      popTypeParameterFrame();
    }
    if (genericFrame) {
      popTypeParameterFrame();
    }
    if (classPlaceholders) {
      popTypeParameterFrame();
    }
    if (capturedFrame) {
      popTypeParameterFrame();
    }
    if (methodClassFrame) {
      popTypeParameterFrame();
    }
  }
}

/**
 * Given the concrete function objects declared under one name, in declaration
 * order, returns a single function object that performs overload resolution at the
 * call site. Its `length` is the smallest minimum arity among the signatures and
 * its `name` is the shared name; a call resolves the arguments to one signature
 * and calls that signature's function, throwing a TypeError where no signature is
 * viable or more than one is equally best. Because the result is an ordinary
 * function object, `call`, `apply`, and `bind` route through the same resolution.
 */
interface DeclaringContext {
  readonly LexicalEnvironment: unknown;
  readonly VariableEnvironment: unknown;
  readonly PrivateEnvironment: unknown;
  readonly Realm: unknown;
  readonly ScriptOrModule: unknown;
}

interface OverloadSlots {
  OverloadSignatures?: readonly OverloadSignature[];
  OverloadFunctions?: readonly Value[];
  OverloadContext?: DeclaringContext;
  /**
   * README "Methods and Inheritance": the home object and key of a method
   * that adds its arms to the set its base declares, whose inherited arms
   * are read through the home object's prototype chain at each call, as
   * `super` reads them (MergeInheritedOverloads).
   */
  InheritedFrom?: { readonly Home: ObjectValue, readonly Key: import('../value.mts').PropertyKeyValue };
  /** Until its class completes, a method sees only the inherited groups
   * available at formation. A static initializer can leak even a failed class. */
  InitialInherited?: {
    methods: readonly Value[];
    signatures?: readonly OverloadSignature[];
    views?: readonly (readonly OverloadSignature[])[];
  };
  /** The inherited method last read for InheritedFrom, with its signatures. */
  InheritedCache?: { readonly Method: Value, readonly Signatures: readonly OverloadSignature[] };
}

/**
 * The signatures of an overloaded function, resolved on FIRST USE and against
 * the environment the declarations were written in.
 *
 * Resolving at hoist time - which is where this used to happen - reads a `type`,
 * `interface`, or `enum` binding while it is still in the temporal dead zone,
 * since hoisting runs before any statement that initializes one. Every
 * user-declared type but a class was therefore unusable in an overloaded
 * signature, a class surviving only because its annotation resolves through
 * LookupClassType rather than through the binding.
 *
 * Deferring alone is not enough: the dispatcher is a BUILTIN, and a builtin has
 * no lexical environment for a named type to resolve against - the same thing
 * recorded for a default constructor's field types. So the declaring
 * context is captured when the overloaded function is made and pushed around the
 * resolution, which makes a name resolve exactly as it would have where it was
 * written, only later. The result is cached: the types a signature names do not
 * change.
 */
export function* SignaturesOf(overloaded: Value, only?: (fn: Value) => boolean): PlainEvaluator<readonly OverloadSignature[]> {
  const slots = overloaded as unknown as OverloadSlots;
  // _only_ selects members (a replacement, whose signature
  // names captures bound only by a selection, is left out); such a subset is
  // not the group's cached list.
  if (slots.OverloadSignatures && !only) {
    return slots.OverloadSignatures;
  }
  if (slots.OverloadFunctions?.length === 1 && slots.OverloadFunctions[0] === overloaded) {
    if (only && !only(overloaded)) return [];
    const own = [Q(yield* LoneSignatureOf(overloaded))];
    if (!only) slots.OverloadSignatures = own;
    return own;
  }
  const declaring = slots.OverloadContext;
  const context = new ExecutionContext();
  context.Function = Value.null;
  context.Realm = declaring?.Realm as never;
  context.ScriptOrModule = declaring?.ScriptOrModule as never;
  context.LexicalEnvironment = declaring?.LexicalEnvironment as never;
  context.VariableEnvironment = declaring?.VariableEnvironment as never;
  context.PrivateEnvironment = declaring?.PrivateEnvironment as never;
  surroundingAgent.executionContextStack.push(context);
  try {
    const built: OverloadSignature[] = [];
    for (const fn of slots.OverloadFunctions ?? []) {
      if (only && !only(fn)) {
        continue;
      }
      built.push(Q(yield* OverloadSignatureOf(fn)));
    }
    if (!only) {
      slots.OverloadSignatures = built;
    }
    return built;
  } finally {
    surroundingAgent.executionContextStack.pop(context);
  }
}

/**
 * The refusal for a specialized case's function, or a bodyless owner's, until
 * selection is implemented; *undefined* for any other function.
 */
export function SpecializedCaseDeferral(fn: unknown): string | undefined {
  // A case a direct explicit call selected runs.
  if (IsSelectedInvocation(fn)) {
    return undefined;
  }
  const declaration = (fn as { ECMAScriptCode?: { parent?: {
    TypeParameters?: { ListKind?: string } | null, BodylessOwner?: boolean,
    BindingIdentifier?: { name?: string }, ClassElementName?: { name?: string },
  } } })?.ECMAScriptCode?.parent;
  if (!declaration) {
    return undefined;
  }
  // A function's name, or a method's.
  const name = declaration.BindingIdentifier?.name ?? declaration.ClassElementName?.name ?? 'this function';
  if (declaration.BodylessOwner) {
    return `${name} is a bodyless owner, which only its specialized cases implement, and selecting a specialized case is not supported yet`;
  }
  const kind = declaration.TypeParameters?.ListKind;
  if (kind === 'specialization' || kind === 'mixed') {
    return `${name} belongs to a group with a specialized case, and selecting a specialized case is not supported yet`;
  }
  // A class operator is dispatched from the class's operator table, not an
  // overload set, so an owner beside a case is refused by its siblings.
  const operator = declaration as unknown as ParseNode.OperatorDefinition & { parent?: object };
  if (operator.type === 'OperatorDefinition' && operator.OperatorName && operator.parent) {
    const key = operatorTableKey(operator);
    const siblings = Object.values(operator.parent).find((v) => Array.isArray(v) && v.includes(operator)) as ParseNode[] | undefined;
    if (siblings?.some((s) => s !== operator && s.type === 'OperatorDefinition' && (s as ParseNode.OperatorDefinition).OperatorName
        && operatorTableKey(s as ParseNode.OperatorDefinition) === key && !!(s as { static?: boolean }).static === !!(operator as { static?: boolean }).static
        && ((s as ParseNode.OperatorDefinition).TypeParameters?.ListKind === 'specialization' || (s as ParseNode.OperatorDefinition).TypeParameters?.ListKind === 'mixed'))) {
      return `operator ${key} belongs to a group with a specialized case, and selecting a specialized case is not supported yet`;
    }
  }
  return undefined;
}

/** A fixed abstract call can enter a shorter implementing body with the
 * caller's entire argument list. Ordinary successful or ambiguous dispatch
 * has already been decided before this lookup. */
function abstractCallImplementation(overloaded: Value, signatures: readonly OverloadSignature[], args: readonly Value[], context?: TypeRecord): OverloadResolution {
  const call = AbstractMethodCallOf(args, overloaded);
  const declaration = call?.signature[AbstractMethodDeclaration];
  if (!call || !declaration || call.signature.Parameters.some((p) => p.Rest || p.Ref) || args.length > call.signature.Parameters.length
      || !call.signature.Parameters.slice(args.length).every((p) => p.Optional)
      || args.some((v) => v instanceof ReferenceValue)) return { Kind: 'none' };
  const types = args.map((value) => RuntimeTypeOf(value));
  const candidates = signatures.filter((sig) => {
    if (sig.Parameters.length >= args.length || sig.Parameters.some((p) => p.Rest || p.Ref)
        || (context && sig.ReturnType && !IsAssignable(sig.ReturnType, context))) return false;
    // Use the evaluated declaration. Two evaluations of the same class source
    // can resolve its parameter annotations to different runtime types.
    const required = ImplementedAbstractSignature(sig.Function, call.key, declaration);
    if (!required) return false;
    // A surplus value has no concrete parameter to check it at entry.
    return args.every((value, i) => (value === Value.undefined && required.Parameters[i].Optional) || IsAssignable(types[i], required.Parameters[i].Type)
      || (!(value instanceof ObjectValue) && IsAssignable({ Kind: 'literal', Base: types[i], Value: value }, required.Parameters[i].Type)));
  });
  if (!candidates.length) return { Kind: 'none' };
  if (candidates.length === 1) return { Kind: 'resolved', Signature: candidates[0] };
  const width = candidates[0].Parameters.length;
  if (candidates.some((sig) => sig.Parameters.length !== width)) return { Kind: 'ambiguous' };
  return resolveOverloadByTypes(candidates, types.slice(0, width), context);
}

/** Invoke the ranked declaration directly. Its function can also be the public
 * method, so calling its dispatcher again would rank the same arms twice. */
export function* CallOverloadBody(fn: Value, receiver: Value, args: Arguments = []): ValueEvaluator {
  if (isECMAScriptFunctionObject(fn) && fn.Call === InheritedMethodCall) {
    const items = NamedCallItemsOf(args);
    if (items) {
      const signature = Q(yield* LoneSignatureOf(fn));
      args = Q(yield* BindCallArgumentItems(items, fn, signature));
    }
    return yield* FunctionCallSlot.call(fn, receiver, args);
  }
  return yield* Call(fn, receiver, args);
}

function* DispatchOrdinaryOverload(overloaded: Value, receiver: Value, args: readonly Value[], name: Value,
  callContext: TypeRecord | undefined): ValueEvaluator {
  const slots = overloaded as unknown as OverloadSlots;
  const views: (readonly OverloadSignature[])[] | undefined = slots.InheritedFrom ? [] : undefined;
  const signatures = Q(yield* DispatchSignaturesOf(overloaded, undefined, undefined, views));
  // A method made a set with its base's arms whose own arm overrides every
  // one the base has when it is called is that one function, and is called
  // as it is alone, with the call's position handed on: a missing argument
  // binds *undefined* as it does in any call, where resolution would not
  // count the function among those that take the arguments.
  if (slots.InheritedFrom !== undefined && slots.OverloadFunctions?.length === 1 && signatures.length === 1) {
    const fn = slots.OverloadFunctions[0];
    const items = NamedCallItemsOf(args);
    const placed = items ? Q(yield* BindCallArgumentItems(items, fn, signatures[0])) : args;
    SetPendingCalleeContext(callContext);
    return yield* CallOverloadBody(fn, receiver, placed);
  }
  const promisedViews = views?.filter((view) => view.some(hasDisplacedClassResult)).reverse();
  let resolution = Q(yield* resolveOverloadChecked(signatures, args, callContext, NamedCallItemsOf(args), undefined,
    { checkedView: CheckedNumberViewOf(args, overloaded), inheritedViews: promisedViews }));
  if (resolution.Kind === 'none') resolution = abstractCallImplementation(overloaded, signatures, args, callContext);
  if (resolution.Kind === 'none') {
    return Throw.TypeError('no overload of $1 matches these arguments', name);
  }
  if (resolution.Kind === 'ambiguous') {
    return Throw.TypeError('the call to $1 is ambiguous between overloads', name);
  }
  let selectedArgs = resolution.Groups
    ? SelectedNamedArguments(resolution.Signature.Function, resolution.Signature.Parameters, args, resolution.Groups) : args;
  if (resolution.Displaced) {
    const sources = Q(displacedClassResults(resolution, resolution.Displaced));
    if (sources.length) {
      if (selectedArgs === args) selectedArgs = CopyArgumentResults(args, [...args]);
      displacedResults.set(selectedArgs, { target: resolution.Signature.Function, sources });
    }
  }
  // Retain the winning declaration's bindings through parameter setup.
  // Re-inferring from a current referent can narrow its storage contract,
  // and a same-named parameter in a caller belongs to another declaration.
  if (resolution.Bindings) {
    const frame = new Map<string, TypeRecord>();
    for (const p of resolution.Signature.TypeParameters ?? []) {
      const binding = resolution.Bindings.get(p.Name);
      if (binding) bindTypeParameter(frame, p.Name, binding, p.Declaration);
    }
    pushTypeParameterFrame(frame);
    try {
      return yield* CallOverloadBody(resolution.Signature.Function, receiver, selectedArgs);
    } finally {
      popTypeParameterFrame();
    }
  }
  // The selected invocation owns its checked result dependency. Unwrapping
  // and recreating its completion would lose that context at the dispatcher.
  return yield* CallOverloadBody(resolution.Signature.Function, receiver, selectedArgs);
}

/** Preserve the method object, home, function kind, source and property descriptors. */
function* InheritedMethodCall(this: FunctionObject, receiver: Value, args: Arguments): ValueEvaluator {
  const key = (this as unknown as OverloadSlots).InheritedFrom!.Key;
  return yield* DispatchOrdinaryOverload(this, receiver, args as readonly Value[], key, TakePendingCalleeContext());
}

/** Registration changes internal dispatch only. It cannot evaluate a type
 * annotation or touch a JavaScript property of the saved function. */
export function EnableInheritedMethod(method: Value, key: import('../value.mts').PropertyKeyValue): void {
  const slots = method as unknown as OverloadSlots & { SignatureTypeRecord?: TypeRecord };
  if (slots.InheritedFrom) return;
  const first = slots.OverloadFunctions?.[0] ?? method;
  const home = (first as { HomeObject?: Value }).HomeObject;
  if (!(home instanceof ObjectValue) || MethodArmsOf(method).some(IsCaseArm)) return;
  const parent = InheritedMethodOf(home, key);
  if (!parent || MethodArmsOf(parent).some(IsCaseArm)) return;
  slots.InheritedFrom = { Home: home, Key: key };
  delete slots.SignatureTypeRecord;
  if (isECMAScriptFunctionObject(method)) {
    slots.OverloadFunctions = [method];
    method.Call = InheritedMethodCall;
  }
}

export function* MakeOverloadedFunction(name: JSStringValue, functions: readonly Value[]): ValueEvaluator {
  // Only the parameter NODES are read here: `length` is the smallest arity among
  // the signatures, and arity, rest, and optional are syntactic. The types wait
  // for SignaturesOf, which resolves them against the context captured below.
  let length = Infinity;
  for (const fn of functions) {
    const shape = Q(yield* OverloadSignatureOf(fn, false));
    length = Math.min(length, minimumArity(shape.Parameters));
  }
  const declaringContext = surroundingAgent.runningExecutionContext;
  const declaring: DeclaringContext = {
    LexicalEnvironment: declaringContext.LexicalEnvironment,
    VariableEnvironment: declaringContext.VariableEnvironment,
    PrivateEnvironment: declaringContext.PrivateEnvironment,
    Realm: declaringContext.Realm,
    ScriptOrModule: declaringContext.ScriptOrModule,
  };
  if (!Number.isFinite(length)) {
    length = 0;
  }
  const caseMember = functions.find((fn) => SpecializedCaseDeferral(fn) !== undefined);
  const behaviour = function* overloadDispatch(args: readonly Value[], context: { thisValue: Value }): ValueEvaluator {
    // An implicit call into a group holding a specialized case selects through
    // value resolution and its owner's inferred binding
    // (#sec-callable-overload-contracts).
    if (caseMember !== undefined) {
      return yield* DispatchCaseGroup(overloaded, args, context.thisValue, name.stringValue(), TakeBodyContext() ?? undefined);
    }
    return yield* DispatchOrdinaryOverload(overloaded, context.thisValue, args, name, TakeBodyContext());
  };
  const overloaded = CreateBuiltinFunction(behaviour as never, length, name, []);
  // The signatures are readable from the dispatcher, because a DECORATION binds
  // its context to each candidate's LAST PARAMETER and so has to see them
  // before resolution rather than after (DecoratorArgumentPlacement below).
  const slots = overloaded as unknown as OverloadSlots;
  slots.OverloadFunctions = functions;
  slots.OverloadContext = declaring;
  return overloaded;
}

/**
 * README "Methods and Inheritance", #sec-typed-classes: "A derived class adds
 * its signatures to the set inherited from the base rather than hiding them,
 * so overload resolution on a derived instance considers both, and `super`
 * restricts resolution to the base's set." A method whose parameter types
 * are an inherited arm's overrides that arm; any other arm is an overload.
 *
 * The run time hid the base's set: `B.prototype.f` held `B`'s arms alone, so
 * a call that the checker typed against `A`'s `f(a: uint8)` ran `B`'s
 * `f(a: string)` on a converted argument, or threw where no conversion
 * applied. A class's own arms were merged in DefineMethodProperty, and the
 * chain's were not, on the ground that an override replaces; an override
 * replaces one arm, which is what the parameter types decide.
 *
 * The method _home_'s prototype chain holds for _key_, where it is one a
 * program declares: an ordinary function or an overload set, found as a data
 * property along the chain's ordinary objects, as `super` would find it. A
 * built-in's method answers *undefined*: it is one function rather than a
 * declared set, and a subclass that declares `toString` or `then` replaces
 * it as in JavaScript. So do an accessor and a Proxy in the chain, since
 * reading through either would run code. And so does an enumerable property:
 * a class defines its methods as properties that are not, and its fields as
 * properties that are, so a static field that holds a function masks what it
 * masks rather than being a set, as a field is to the checker.
 */
export function InheritedMethodOf(home: ObjectValue, key: import('../value.mts').PropertyKeyValue): Value | undefined {
  let at = (home as unknown as { Prototype?: Value }).Prototype;
  for (let depth = 0; at instanceof ObjectValue && depth < 100000; depth += 1) {
    if ('ProxyHandler' in at) return undefined;
    const property = at.properties.get(key);
    if (property) {
      if (property.Getter !== undefined || property.Setter !== undefined) return undefined;
      if (property.Enumerable === Value.true) return undefined;
      const value = property.Value;
      if (value === undefined || !IsCallable(value)) return undefined;
      const declared = (value as unknown as OverloadSlots).OverloadFunctions !== undefined
        || !!(value as { ECMAScriptCode?: unknown }).ECMAScriptCode;
      return declared ? value : undefined;
    }
    at = (at as unknown as { Prototype?: Value }).Prototype;
  }
  return undefined;
}

/** The functions a method value dispatches over: an overload set's, or the one. */
function MethodArmsOf(method: Value): readonly Value[] {
  return (method as unknown as OverloadSlots).OverloadFunctions ?? [method];
}

/**
 * The groups currently supplying inherited declarations, nearest first.
 * Capture only the functions during formation. Signature evaluation and
 * comparisons between arms remain in the declarations' calling contexts.
 */
function methodLineage(method: Value): Value[] {
  const seen = new Set<Value>();
  let at: Value | undefined = method;
  while (at && !seen.has(at) && !MethodArmsOf(at).some(IsCaseArm)) {
    seen.add(at);
    const slots: OverloadSlots = at as OverloadSlots;
    if (slots.InitialInherited) {
      for (const group of slots.InitialInherited.methods) seen.add(group);
      break;
    }
    at = slots.InheritedFrom && InheritedMethodOf(slots.InheritedFrom.Home, slots.InheritedFrom.Key);
  }
  return [...seen];
}

// Weak ownership lets a method escape a failed class with its original calls,
// without retaining the constructor merely to discharge this initialization.
const formingMethodGroups = new WeakMap<object, OverloadSlots[]>();

function resultDeclaration(fn: Value): ParseNode | undefined {
  const declaration = (fn as { ECMAScriptCode?: ParseNode }).ECMAScriptCode?.parent;
  return declaration && (methodContracts.get(fn)?.results.length || ContractPartsOf(declaration).results.length
    || verifiedMethodResults.has(declaration) || InheritedResultDeclarationsOf(declaration).length) ? declaration : undefined;
}

function hasDisplacedClassResult(signature: OverloadSignature): boolean {
  return classResultPrefix(signature.Parameters, resultDeclaration(signature.Function)) > 0;
}

function displacedClassResults(winner: PlacedOverload, previous: readonly PlacedOverload[]): DisplacedResultSource[] | ThrowCompletion {
  const chosen = winner.Signature;
  const declaration = (chosen.Function as { ECMAScriptCode?: ParseNode }).ECMAScriptCode?.parent;
  if (!classResultPrefix(chosen.Parameters, declaration)) return [];
  const pairPositions = winner.Groups && FixedResultPositions(winner.Groups);
  const sources: DisplacedResultSource[] = [];
  for (const old of previous) {
    const base = old.Signature;
    if (SameParameterTypes(chosen, base) || !hasDisplacedClassResult(base)) continue;
    let positions = old.Groups && pairPositions?.(old.Groups);
    if (!positions && base.Parameters.length !== chosen.Parameters.length) {
      positions = base.Parameters.map((_, i) => i < chosen.Parameters.length ? i : -1);
    }
    const incompatible = base.Parameters.find((p, i) => {
      const slot = positions?.[i] ?? i;
      return slot >= 0 && !resultParameterSubtype(p, chosen.Parameters[slot]);
    });
    if (incompatible) return Throw.TypeError('incompatible binding for inherited result parameter $1', Value(incompatible.Name));
    if (positions?.length === chosen.Parameters.length && positions.every((slot, i) => slot === i)) positions = undefined;
    sources.push({ method: base.Function, positions, types: base.Parameters });
  }
  return sources;
}

function mergedSignatures(own: readonly OverloadSignature[], inherited: readonly OverloadSignature[], views?: (readonly OverloadSignature[])[]): readonly OverloadSignature[] {
  const kept = inherited.filter((signature) => !own.some((mine) => SameParameterTypes(mine, signature)));
  // Even if every old arm is overridden by an equal one, another new arm
  // can displace the winner of the old view on this particular call.
  if (views && inherited.length) views.push(inherited);
  return kept.length === 0 ? own : [...own, ...kept];
}

/** Free functions and methods use the same explicit selector. Inherited
 * declarations participate through DispatchSignaturesOf. */
export function IsOrdinaryOverloadGroup(group: Value): boolean {
  const own = (group as OverloadSlots).OverloadFunctions;
  return !!own?.length && !own.some(IsCaseArm);
}

function* ownMethodSignatures(method: Value): PlainEvaluator<readonly OverloadSignature[]> {
  if ((method as OverloadSlots).OverloadFunctions) return Q(yield* SignaturesOf(method));
  return [Q(yield* LoneSignatureOf(method))];
}

/**
 * Whether _fn_ is a specialized case or a bodyless owner. A group holding one
 * selects through its owners (#sec-callable-overload-contracts) rather than by
 * ranking its arms, so it is not made a set with a base's arms, and a base's
 * is not made one with a subclass's: a method of the name replaces it, or it
 * replaces one, as in JavaScript.
 */
function IsCaseArm(fn: Value): boolean {
  const source = (fn as { ECMAScriptCode?: { parent?: { BodylessOwner?: boolean, TypeParameters?: ParseNode.TypeParameters } } }).ECMAScriptCode?.parent;
  const kind = source?.TypeParameters?.ListKind;
  return !!source?.BodylessOwner || kind === 'specialization' || kind === 'mixed';
}

/**
 * Whether _fn_ writes a signature: a parameter or a return annotation. An
 * unannotated method declares none, and is JavaScript's override of every
 * arm of its name, as the checker reads it (classMemberWalk's [[Untyped]]).
 */
function DeclaresSignature(fn: Value): boolean {
  const annotated = fn as AnnotatedFunction;
  if (!annotated.ECMAScriptCode) return false;
  return !!returnAnnotationOf(annotated)
    || ((annotated.FormalParameters as readonly ParseNode[] | undefined) ?? []).some((p) => !!(p as { TypeAnnotation?: unknown }).TypeAnnotation);
}

/** A qualified name on an immutable binding can follow permanent own data properties without invoking accessors. */
function ImmutableTypePath(value: Value | undefined, members: readonly ParseNode.IdentifierName[]): boolean {
  for (const member of members) {
    if (!(value instanceof ObjectValue) || !OrdinaryDataReadSupported(value)) return false;
    const desc = value.properties.get(Value(member.name));
    if (!desc || desc.Writable !== Value.false || desc.Configurable !== Value.false || desc.Value === undefined) return false;
    value = desc.Value;
  }
  return true;
}

/** Compare captured bindings without evaluating annotations or reading uninitialized aliases. */
function WrittenTypeBindings(fn: Value, type: ParseNode.Type): readonly object[] | undefined {
  const method = fn as { Environment?: EnvironmentRecord, TypeParameterFrame?: Map<string, TypeRecord> };
  const bindings: object[] = [];
  const visit = (t: ParseNode.Type): boolean => {
    switch (t.type) {
      case 'PredefinedType': case 'LiteralType': case 'PatternType': case 'RangeType':
        return true;
      case 'UnionType': case 'IntersectionType':
        return t.Types.every(visit);
      case 'ParenthesizedType': case 'ReferenceType': case 'SharedType': case 'KeyOfType':
        return visit(t.Type);
      case 'IndexedAccessType':
        return visit(t.ObjectType) && visit(t.IndexType);
      case 'ArrayType':
        return (!t.ArrayExtent || t.ArrayExtent.type === 'NumericLiteral') && (t.TypeArguments?.TypeArgumentList.every(visit) ?? true);
      case 'TupleType':
        return t.TupleElementList.every((e) => !e.Initializer && visit(e.Type));
      case 'FunctionType':
        return !t.TypeParameters && t.FunctionTypeParameterList.every((p) => {
          const parameterType = p.TypeAnnotation?.Type ?? p.Type;
          return !p.Initializer && (!parameterType || visit(parameterType));
        }) && visit(t.ReturnType);
      case 'ObjectType':
        return t.TypeMemberList.every((m) => m.type === 'IndexSignature'
          ? visit(m.KeyTypeAnnotation.Type) && visit(m.ValueTypeAnnotation.Type)
          : !m.MethodSignature && !m.Initializer && m.PropertyName?.type !== 'PropertyName'
            && !!m.TypeAnnotation && visit(m.TypeAnnotation.Type));
      case 'TypeReference': {
        const ref = t.TypeName.IdentifierReference;
        const name = ref.name;
        const declaration = ResolveBindingDeclaration(ref, name);
        if (declaration?.kind === 'type-parameter' || method.TypeParameterFrame?.has(name)) return false;
        const key = Value(name);
        for (let env = method.Environment; env; env = env.OuterEnv ?? undefined) {
          if (!(env instanceof DeclarativeEnvironmentRecord || env instanceof GlobalEnvironmentRecord)) return false;
          if (env.TypeParameterList?.some((p) => p.BindingIdentifier.name === name)) return false;
          const binding = RefBindingHolder(env, key)?.bindings.get(key);
          if (binding) {
            if (binding.refLocation || (t.TypeArguments && declaration?.kind !== 'class' && declaration?.kind !== 'type')) return false;
            if (t.TypeName.MemberNames.length && (binding.mutable || binding.indirect || !binding.initialized
                || !ImmutableTypePath(binding.value, t.TypeName.MemberNames))) return false;
            bindings.push(binding);
            return t.TypeArguments?.TypeArgumentList.every(visit) ?? true;
          }
          if (env instanceof GlobalEnvironmentRecord && !declaration && !t.TypeName.MemberNames.length && builtinTypeRecord(name)) {
            // An object-backed name can run a getter. Only use the intrinsic
            // shortcut when the global object's prototype chain has no such lookup.
            for (let obj: Value = env.ObjectRecord.BindingObject; obj instanceof ObjectValue;) {
              if (obj.HasProperty !== ObjectValue.prototype.HasProperty || obj.GetOwnProperty !== ObjectValue.prototype.GetOwnProperty
                  || obj.Get !== ObjectValue.prototype.Get || obj.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf) return false;
              const desc = obj.properties.get(key);
              if (desc) {
                if (desc.Value === undefined) return false;
                break;
              }
              obj = (obj as OrdinaryObject).Prototype;
            }
            bindings.push(env);
            return t.TypeArguments?.TypeArgumentList.every(visit) ?? true;
          }
        }
        return false;
      }
      default:
        // Computed types and other unproved forms are compared at dispatch.
        return false;
    }
  };
  return visit(type) ? bindings : undefined;
}

/** A plain override needs the same written types in the same captured bindings. */
function SameWrittenParameters(a: Value, b: Value): boolean {
  const pa = ((a as AnnotatedFunction).FormalParameters as readonly ParseNode[] | undefined) ?? [];
  const pb = ((b as AnnotatedFunction).FormalParameters as readonly ParseNode[] | undefined) ?? [];
  if (pa.length !== pb.length) return false;
  return pa.every((p, i) => {
    const x = (p as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation;
    const y = (pb[i] as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation;
    if (!x || !y) return !x && !y;
    const tx = sourceTextOf(x);
    if (tx === undefined || tx !== sourceTextOf(y)) return false;
    const left = WrittenTypeBindings(a, x.Type);
    const right = WrittenTypeBindings(b, y.Type);
    return !!left && !!right && left.length === right.length && left.every((binding, j) => binding === right[j]);
  });
}

/** #sec-typed-classes: one arm overrides another by parameter types alone. */
function SameParameterTypes(a: OverloadSignature, b: OverloadSignature): boolean {
  return a.Parameters.length === b.Parameters.length
    && a.Parameters.every((p, i) => SameType(p.Type ?? anyType, b.Parameters[i]!.Type ?? anyType));
}

/**
 * The signature of one function that is not an overload set, resolved where
 * it was written: its own environment names the types its annotations do.
 */
function* LoneSignatureOf(fn: Value): PlainEvaluator<OverloadSignature> {
  const f = fn as unknown as { Environment?: unknown, Realm?: unknown, ScriptOrModule?: unknown, PrivateEnvironment?: unknown };
  const context = new ExecutionContext();
  context.Function = Value.null;
  context.Realm = f.Realm as never;
  context.ScriptOrModule = f.ScriptOrModule as never;
  context.LexicalEnvironment = f.Environment as never;
  context.VariableEnvironment = f.Environment as never;
  context.PrivateEnvironment = f.PrivateEnvironment as never;
  surroundingAgent.executionContextStack.push(context);
  try {
    return Q(yield* OverloadSignatureOf(fn));
  } finally {
    surroundingAgent.executionContextStack.pop(context);
  }
}

/**
 * The signatures a call of _overloaded_ resolves among: its own, those _only_
 * selects where it is given, as SignaturesOf reads them, and for a method that
 * adds to its base's set, the base's current arms it does not override, each
 * resolved where its function was written. The base's method is read at the
 * call, as `super` reads it, and its signatures are kept for as long as the
 * chain holds the same method.
 */
export function* DispatchSignaturesOf(overloaded: Value, only?: (fn: Value) => boolean, visited?: Set<Value>, views?: (readonly OverloadSignature[])[]): PlainEvaluator<readonly OverloadSignature[]> {
  const own = Q(yield* SignaturesOf(overloaded, only));
  const slots = overloaded as unknown as OverloadSlots;
  if (!slots.InheritedFrom) return own;
  const initial = slots.InitialInherited;
  if (initial) {
    if (!initial.signatures) {
      const earlier: (readonly OverloadSignature[])[] = [];
      let inherited: readonly OverloadSignature[] = [];
      for (let i = initial.methods.length - 1; i >= 0; i -= 1) {
        inherited = mergedSignatures(Q(yield* ownMethodSignatures(initial.methods[i])), inherited, earlier);
      }
      initial.signatures = inherited;
      initial.views = earlier;
    }
    if (views && initial.views) views.push(...initial.views);
    return mergedSignatures(own, initial.signatures, views);
  }
  const inherited = InheritedMethodOf(slots.InheritedFrom.Home, slots.InheritedFrom.Key);
  if (inherited === undefined || inherited === overloaded || visited?.has(inherited) || MethodArmsOf(inherited).some(IsCaseArm)) return own;
  let signatures: readonly OverloadSignature[];
  if ((inherited as unknown as OverloadSlots).InheritedFrom !== undefined) {
    // A set its own class made with its base's reads that base at the call
    // too, so what it has is not kept here.
    const seen = visited ?? new Set<Value>();
    seen.add(overloaded);
    signatures = Q(yield* DispatchSignaturesOf(inherited, undefined, seen, views));
  } else if (slots.InheritedCache?.Method === inherited) {
    signatures = slots.InheritedCache.Signatures;
  } else {
    signatures = Q(yield* ownMethodSignatures(inherited));
    slots.InheritedCache = { Method: inherited, Signatures: signatures };
  }
  return mergedSignatures(own, signatures, views);
}

/**
 * Whether the method _key_ of the prototype of _ctor_ is a set that
 * MergeInheritedOverloads made with its base's arms. Read from the
 * properties themselves, so no getter or Proxy trap runs: a class's
 * `prototype` is a data property its definition made.
 */
export function MergesInheritedArms(ctor: Value, key: string | SymbolValue): boolean {
  const proto = (ctor as unknown as { properties?: Map<unknown, { Value?: Value }> }).properties?.get(Value('prototype'))?.Value;
  if (!(proto instanceof ObjectValue) || 'ProxyHandler' in proto) return false;
  const method = proto.properties.get(typeof key === 'string' ? Value(key) : key)?.Value;
  return method !== undefined && (method as unknown as OverloadSlots).InheritedFrom !== undefined;
}

/**
 * README "Methods and Inheritance": each method _home_ declares, a class's
 * prototype or the class itself for its statics, that writes a signature and
 * whose name its base declares as a method, becomes a set of its own arms
 * and the base's arms it does not override. Run once the class's methods are
 * defined and before any of its static elements run, so a static block sees
 * the set the class declares.
 *
 * A lone exact override keeps its ordinary call slot. A multi-arm group may
 * need the previous winner's result even when it overrides every inherited arm.
 * Types spelled through an alias are compared at the call.
 */
export function* MergeInheritedOverloads(home: ObjectValue, ctor: ObjectValue): PlainEvaluator<void> {
  for (const [key, property] of [...home.properties]) {
    if (!(key instanceof JSStringValue) && !(key instanceof SymbolValue)) continue;
    if (key instanceof JSStringValue && key.stringValue() === 'constructor') continue;
    if (property.Getter !== undefined || property.Setter !== undefined) continue;
    const value = property.Value;
    if (value === undefined || !IsCallable(value)) continue;
    const own = MethodArmsOf(value);
    if (!own.every((arm) => (arm as { HomeObject?: Value }).HomeObject === home)) continue;
    if (!own.some(DeclaresSignature)) continue;
    const inherited = InheritedMethodOf(home, key);
    if (inherited === undefined) continue;
    if (own.some(IsCaseArm) || MethodArmsOf(inherited).some(IsCaseArm)) continue;
    // Every arm of the inherited set, its own base's among them.
    const lineage = methodLineage(inherited);
    const inheritedArms = lineage.flatMap(MethodArmsOf);
    const overridesAll = inheritedArms.every((arm) => own.some((mine) => SameWrittenParameters(mine, arm)));
    if (overridesAll && (own.length === 1 || !inheritedArms.some(resultDeclaration))) continue;
    EnableInheritedMethod(value, key);
    const slots = value as OverloadSlots;
    slots.InitialInherited = { methods: lineage };
    const forming = formingMethodGroups.get(ctor);
    if (forming) forming.push(slots);
    else formingMethodGroups.set(ctor, [slots]);
    // #sec-overload-resolution: an overloaded name's `length` is the smallest
    // parameter count among its signatures, the inherited arms among them.
    let length = Infinity;
    for (const arm of [...own, ...inheritedArms]) {
      const shape = Q(yield* OverloadSignatureOf(arm, false));
      length = Math.min(length, minimumArity(shape.Parameters));
    }
    Q(yield* DefinePropertyOrThrow(value as ObjectValue, Value('length'), Descriptor({
      Value: Value(Number.isFinite(length) ? length : 0), Writable: Value.false, Enumerable: Value.false, Configurable: Value.true,
    })));
  }
}

/**
 * proposal-runtime-types #sec-decorator-application: the argument list a
 * DECORATION calls its decorator with, for one candidate signature.
 *
 * A decoration does not append its context to the arguments; it binds the
 * context to the signature's LAST PARAMETER - "a decorator is an ordinary
 * function whose LAST PARAMETER is annotated with a reflection context" - and
 * the written arguments fill from the front. A parameter left between them
 * takes its own default, which is what makes the clause's preference rule
 * sayable at all: "a signature taking the context alone is PREFERRED over one
 * whose remaining parameters are SATISFIED BY DEFAULTS" describes a signature
 * that is a candidate for a bare `@f` while having parameters before the
 * context.
 *
 * A REST parameter in last position absorbs the context as its final element,
 * which is the same rule read on a signature whose last parameter happens to
 * take many: `@f(1, 2)` on `f(...all)` gives `[1, 2, context]`, and `@f` on
 * `f(n = 5, ...rest)` gives `n` its default and `rest` the context alone.
 *
 * Returns the placed arguments and how many defaults it had to reach past, or
 * null where the signature cannot take this decoration at all - a gap it would
 * have to leave at a parameter with no default.
 */
export function DecoratorArgumentPlacement(parameters: readonly OverloadParameter[], written: readonly Value[], context: Value): { Arguments: Value[], Gaps: readonly number[] } | null {
  const last = parameters.length - 1;
  // Where the context lands: the last parameter's position, or - for a rest -
  // one past the arguments already written into it.
  const restLast = last >= 0 && parameters[last]!.Rest;
  const contextAt = restLast
    ? Math.max(written.length, last)
    : Math.max(written.length, last < 0 ? 0 : last);
  const args: Value[] = [];
  const gaps: number[] = [];
  for (let i = 0; i < contextAt; i += 1) {
    if (i < written.length) {
      args.push(written[i]!);
      continue;
    }
    // A gap. Only a parameter that can supply its own value may be skipped, and
    // the argument passed for it is `undefined` - which is what makes the
    // callee's own default run, exactly as `f(undefined)` does in an ordinary
    // call. The positions are carried so the type judgment below can tell a gap
    // from a written `undefined`.
    const p = parameters[i];
    if (!p || !p.Optional) {
      return null;
    }
    gaps.push(i);
    args.push(Value.undefined);
  }
  args.push(context);
  return { Arguments: args, Gaps: gaps };
}

/**
 * proposal-runtime-types #sec-decorator-application: call a decorator with the
 * written arguments and the context, selecting among the decorator's
 * declarations "the way any call does" but with the context bound to each
 * candidate's last parameter first.
 *
 * The ranking is the clause's own, and it is why this cannot simply hand a flat
 * argument list to the ordinary dispatcher: FEWER DEFAULTS WINS, so a signature
 * taking the context alone beats one that reaches past a default to it, and two
 * signatures reaching past the same number of defaults are AMBIGUOUS - "two
 * signatures satisfied only by defaults is a TypeError at the decorated
 * declaration". Within one number of defaults the ordinary tier ranking decides,
 * so the type rules stay in one place.
 */
export function* CallDecorator(fn: Value, written: readonly Value[], context: Value): ValueEvaluator {
  const declared = (fn as unknown as OverloadSlots).OverloadFunctions !== undefined;
  let signatures: readonly OverloadSignature[];
  if (declared) {
    signatures = Q(yield* DispatchSignaturesOf(fn));
  } else {
    signatures = [Q(yield* OverloadSignatureOf(fn))];
  }
  const placed: { sig: OverloadSignature, args: Value[], defaulted: number }[] = [];
  for (const sig of signatures) {
    // An untyped signature has nothing to place against and nothing to judge:
    // it is the catch-all, and it takes the flat list.
    const placement = sig.Untyped
      ? { Arguments: [...written, context], Gaps: [] as readonly number[] }
      : DecoratorArgumentPlacement(sig.Parameters, written, context);
    if (!placement) {
      continue;
    }
    if (!sig.Untyped) {
      // Judged over TYPES rather than values, because a gap has no value to
      // type: a position the callee's own default will fill is satisfied by
      // construction, so it contributes the PARAMETER'S type. Typing the gap as
      // `undefined` instead would make every defaulted signature non-viable,
      // which is the whole case this exists to admit.
      const argumentTypes = placement.Arguments.map((value, i) => (
        placement.Gaps.includes(i) ? (sig.Parameters[i]?.Type ?? ({ Kind: 'any' } as TypeRecord)) : RuntimeTypeOf(value)
      ));
      if (resolveOverloadByTypes([sig], argumentTypes).Kind !== 'resolved') {
        continue;
      }
    }
    placed.push({ sig, args: placement.Arguments, defaulted: placement.Gaps.length });
  }
  if (placed.length === 0) {
    // No candidate: fall back to the flat call so that the ordinary machinery
    // reports the mismatch in its own words, and so that a callee this
    // operation cannot describe (a builtin, a bound function) still runs.
    return EnsureCompletion(Q(yield* Call(fn, Value.undefined, [...written, context] as Value[])));
  }
  let best = placed[0]!;
  for (const candidate of placed) {
    if (candidate.defaulted < best.defaulted) {
      best = candidate;
    }
  }
  const tied = placed.filter((c) => c.defaulted === best.defaulted);
  if (tied.length > 1) {
    return Throw.TypeError('the call is ambiguous between two declared signatures');
  }
  const target = declared ? best.sig.Function : fn;
  return EnsureCompletion(Q(yield* Call(target, Value.undefined, best.args)));
}

/**
 * A function-like declaration whose name may be one of several overloads.
 */
interface OverloadableDeclaration { readonly type: string; }

/**
 * From a list of declarations, the names that have more than one plain function
 * declaration (`function f`), each typed, in declaration order. These are the
 * names that resolve to an overloaded function; a name with a single declaration,
 * or whose declarations are generators or async functions, is left to bind
 * ordinarily. Returns a Map from name to the declarations in source order.
 */
export function collectOverloadGroups(declarations: readonly OverloadableDeclaration[], boundName: (d: OverloadableDeclaration) => string): Map<string, OverloadableDeclaration[]> {
  const byName = new Map<string, OverloadableDeclaration[]>();
  for (const d of declarations) {
    if (d.type !== 'FunctionDeclaration') {
      continue;
    }
    const name = boundName(d);
    const list = byName.get(name);
    if (list) {
      list.push(d);
    } else {
      byName.set(name, [d]);
    }
  }
  for (const [name, list] of [...byName]) {
    // #sec-checked-code: a set forms only where at least one declaration of the
    // name is in checked code; an untyped declaration then joins it as a
    // fallback. Duplicates that are all outside checked code keep ECMAScript's
    // rule that the later one wins, as they do in every engine today.
    if (list.length < 2 || !list.some((d) => IsCheckedCode(d as unknown as ParseNode))) {
      byName.delete(name);
    }
  }
  return byName;
}

/**
 * A comparable map key for a field's property key. A String key uses its string
 * value and a Symbol key uses the Symbol itself, so a readonly field is found by
 * the same key whether it is written as a String or a Symbol.
 */
export function readonlyFieldKey(key: import('../value.mts').PropertyKeyValue): unknown {
  return key instanceof JSStringValue ? key.stringValue() : key;
}

/**
 * Whether a write of property `key` on `receiver` is a forbidden assignment to a
 * `readonly` field. A readonly field, recorded on the instance with the
 * constructor that declares it (spec sec-typed-classes), may be assigned only in
 * its own initializer and in a body of that declaring constructor. The write is
 * permitted exactly when the function currently running is the declaring
 * constructor, so an assignment from a method the constructor calls, from a
 * subclass, through a reference, or through reflection is forbidden. Returns true
 * when the write must be rejected.
 */
export function IsForbiddenReadonlyWrite(receiver: Value, key: import('../value.mts').PropertyKeyValue): boolean {
  const map = (receiver as { ReadonlyFields?: Map<unknown, unknown> }).ReadonlyFields;
  if (map === undefined) {
    return false;
  }
  const declaringConstructor = map.get(readonlyFieldKey(key));
  if (declaringConstructor === undefined) {
    return false;
  }
  const running = surroundingAgent.executionContextStack.at(-1)?.Function;
  return running !== declaringConstructor;
}

/** Explain a failed numeric operation without running subtype/conversion hooks. */
export function MetadataMismatchDescription(left: TypeRecord, right: TypeRecord): string | undefined {
  const baseOf = (t: TypeRecord) => t.Kind === 'parameterized' ? t.Base : t;
  if (!SameType(baseOf(left), baseOf(right))) return undefined;
  const lm = left.Kind === 'parameterized' ? left.Metadata : {} as MetadataRecord;
  const rm = right.Kind === 'parameterized' ? right.Metadata : {} as MetadataRecord;
  const owners = new Set([...GoverningMetaTypes(lm).types, ...GoverningMetaTypes(rm).types]);
  const differing = [...owners].filter((owner) => !SameMetadata(MetadataPortion(lm, owner), MetadataPortion(rm, owner)));
  if (differing.length === 0) return undefined;
  const names = differing.map((owner) => LookupMetaTypeName(owner) ?? 'a meta type').join(', ');
  return `no applicable operator for differing ${names} metadata: ${displayType(left)} and ${displayType(right)}`;
}

/**
 * proposal-runtime-types #sec-primitive-operator-blocks: "the portions the
 * matching return types evaluate to are merged into one flat metadata object,
 * EACH META TYPE CONTRIBUTING ITS `default` WHERE NO MATCHING DEFINITION
 * MENTIONS IT."
 *
 * That last clause is the whole of why a merge exists rather than a
 * pass-through. A block constrained by one meta type speaks only for that meta
 * type; every other governing meta type falls back to its default, "which is
 * the correct answer for a constraint that the operation does not preserve".
 * Carrying the receiver's other portions through instead would silently keep a
 * bound the operation may have invalidated.
 */
export function MergeOperatorResultMetadata(
  contributed: readonly { metaType: object, portion: MetadataRecord }[],
  governing: readonly object[],
): MetadataRecord | ThrowCompletion {
  const merged: Record<string | symbol, unknown> = Object.create(null);
  const said = new Map<object, MetadataRecord>();
  for (const { metaType, portion } of contributed) {
    const completed = MetadataPortion(portion, metaType);
    const prior = said.get(metaType);
    if (prior !== undefined && !SameMetadata(prior, completed)) {
      return Throw.TypeError('$1', `conflicting operator result metadata for ${LookupMetaTypeName(metaType) ?? 'a meta type'}`);
    }
    said.set(metaType, completed);
    if (completed && typeof completed === 'object') {
      for (const key of MetadataKeys(completed)) {
        merged[key] = (completed as unknown as Record<string | symbol, unknown>)[key];
      }
    }
  }
  for (const metaType of governing) {
    if (said.has(metaType)) {
      continue;
    }
    const dflt = LookupMetaDefaultSnapshot(metaType);
    if (dflt && typeof dflt === 'object') {
      for (const key of MetadataKeys(dflt)) {
        merged[key] = (dflt as unknown as Record<string | symbol, unknown>)[key];
      }
    }
  }
  return Object.freeze(merged) as unknown as MetadataRecord;
}

/**
 * The meta type a block parameter's constraint names, or *undefined* where the
 * constraint is not a meta type. A meta type is identified by its interned Type
 * Object, which is what the claim registry and the hooks are keyed on.
 */
export function MetaTypeForConstraint(constraint: TypeRecord, base?: TypeRecord): object | undefined {
  const typeObject = GetTypeObject(constraint) as unknown as object;
  if (LookupMetaTypeName(typeObject) !== undefined) return typeObject;
  // A concrete generic constraint has a different Type Object from its
  // declaration's binder shape. Match the complete instantiated shape, never
  // just possession of one claimed key or gradual assignability through any.
  if (base && constraint.Kind === 'object') {
    for (const property of constraint.Properties) {
      const owner = MetaTypeClaiming(property.key);
      const shape = owner && MetadataShape(owner, base);
      if (shape && SameTypeStructural(constraint, shape)) return owner;
    }
  }
  return undefined;
}

/**
 * The type parameters of the nearest enclosing CLASS, or undefined.
 *
 * Stops at a class deliberately. Any declaration may carry type parameters -
 * a `primitive` block's operators among them - and binding those would change
 * what an operator declaration means.
 */
function enclosingClassTypeParameters(node: ParseNode | undefined): readonly ParseNode[] | undefined {
  let n = node;
  while (n) {
    if (n.type === 'ClassDeclaration' || n.type === 'ClassExpression') {
      return (n as unknown as { TypeParameters?: { TypeParameterList?: readonly ParseNode[] } })
        .TypeParameters?.TypeParameterList;
    }
    n = (n as unknown as { parent?: ParseNode }).parent;
  }
  return undefined;
}

/**
 * The parameter types of a callee that has exactly one signature, or null.
 *
 * proposal-runtime-types #sec-overloading-on-return-type: an argument position
 * takes its contextual type from the callee's parameter. Where the callee is
 * itself overloaded there is no single parameter to take it from, and the
 * clause resolves that circularity by REJECTING rather than guessing - so this
 * answers null and the inner call reports its own ambiguity.
 */
export function* soleSignatureParameterTypes(func: Value): PlainEvaluator<(TypeRecord | null)[] | null> {
  // Read the already bound types of a stored specialization. Re-reading its
  // source annotations here would lose the producer's generic environment.
  const specialized = SpecializedFunctionSignatureOf(func);
  if (specialized) return specialized.Parameters.map((p) => p.Type);
  // Even one local method can retain inherited overloads. Its own
  // annotation cannot override a checked destination from the whole set.
  // Do not look up the parent or evaluate annotations to count the arms.
  const { OverloadFunctions: overloadFns, InheritedFrom } = func as OverloadSlots;
  if (InheritedFrom || (overloadFns && overloadFns.length !== 1)) {
    return null;
  }
  const formals = ((func as AnnotatedFunction).FormalParameters as readonly ParseNode[] | undefined);
  if (!formals || formals.length === 0) {
    return null;
  }
  const bindings = TypeParameterBindingsFor(functionTypeParameters(func as never) ?? [], currentTypeParameterFrame());
  const types: (TypeRecord | null)[] = [];
  for (const p of formals) {
    const ann = (p as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation;
    if (!ann) {
      types.push(null);
      continue;
    }
    // Resolved WITHOUT propagating a failure. A generic function's parameter
    // annotation names a type parameter that is not bound until the call binds
    // it, so resolving `T` here reports "T is not defined" - and that error
    // must not escape, because this operation is offering a contextual type and
    // not checking anything. A first attempt let it propagate and turned every
    // generic call into an error.
    // The supplying declaration owns aliases/captures. A same-spelled type in
    // the caller is not a replacement for the callee's environment.
    const captured = func as unknown as Partial<CapturedTypeContext>;
    const attempted = EnsureCompletion(captured.Environment
      ? yield* TypeNodeToTypeRecordInContext(ann.Type, captured as CapturedTypeContext, bindings)
      : yield* TypeNodeToTypeRecord(ann.Type));
    if (attempted.Type !== 'normal') {
      types.push(null);
      continue;
    }
    const record = attempted.Value as TypeRecord;
    // Only a CONCRETE parameter type supplies a contextual type. A type
    // PARAMETER is what a generic call is about to infer, and offering it as
    // context changes what the inference sees - a first attempt at this pushed
    // every parameter type and broke ten generic-inference tests. A parameter
    // whose type is still open contributes nothing, which is the same answer
    // the circularity rule gives for an overloaded callee: no context rather
    // than a guessed one.
    types.push(record.Kind === 'parameter' ? null : record);
  }
  return types;
}

/**
 * The Type Record of a function's return annotation, or null where it has none
 * or the annotation cannot be resolved yet.
 *
 * proposal-runtime-types #sec-overloading-on-return-type: a `return` position
 * requires the enclosing function's return type, so this is what a body's
 * contextual type is. It answers null rather than failing for the reason the
 * argument position does - offering a contextual type is not checking one, and
 * a generic function's annotation names a parameter that is not bound yet.
 */
export function* returnTypeRecordOf(fn: Value): PlainEvaluator<TypeRecord | null> {
  const contextual = contextualGeneratorFunctions.get(fn);
  if (contextual) return contextual;
  const annotation = returnAnnotationOf(fn as AnnotatedFunction);
  const typeNode = annotation?.Type ?? ConversionResultTypeNode(fn as AnnotatedFunction);
  if (!typeNode) {
    // A CONCISE arrow body never produces a `return` completion, so the return
    // boundary of one is not EnforceReturnType but the contextual type pushed
    // around its body - which is read from here. A published inferred type has
    // to be visible at this point too, or `() => f()` enforces nothing while
    // `() => { return f(); }` enforces, which is the same function written two
    // ways (#sec-inferred-return-types).
    const instantiated = publishedReturnTypeOfFunction(fn, currentTypeParameterFrame());
    return instantiated && instantiated.Kind !== 'void' && instantiated.Kind !== 'parameter' ? instantiated : null;
  }
  const attempted = EnsureCompletion(yield* TypeNodeToTypeRecord(typeNode));
  if (attempted.Type !== 'normal') {
    return null;
  }
  const record = attempted.Value as TypeRecord;
  return record.Kind === 'parameter' ? null : record;
}

/**
 * A typed number into float128. An INTEGER arrives exactly: int64 and uint64 hold
 * values past 2**53, which numberValue() rounds - `(2**60 + 1 as uint64) :=
 * float128` lost its last digit. A float16, float32 or float64 is exactly a Number,
 * and every Number is exactly a binary128 value.
 */
function Float128FromTypedNumber(value: TypedNumberValue): Value {
  const name = (value.TypeRecord as { Name?: string }).Name;
  if (name === 'int' || name === 'uint') {
    return Binary128ToFloat128(float128Finite(value.bigintValue(), 0), surroundingAgent.currentRealmRecord); // eslint-disable-line @engine262/mathematical-value -- the exact integer, which a Number would round past 2**53
  }
  return Float128FromNumber(value.numberValue(), surroundingAgent.currentRealmRecord); // eslint-disable-line @engine262/mathematical-value -- the stored payload is the Number, and R would normalize a negative zero away
}

/** A conversion of one element to its element or position type - the implicit or the explicit one. */
type ElementConversion = (v: Value, t: TypeRecord, key?: string | number, child?: SequenceObservation) => ValueEvaluator;

/**
 * #sec-value-type-copying: "a value of _Sub_ may not be placed in a position
 * whose declared type is _Base_: not a field, an array element, a tuple
 * position...". A conversion of an element finds a subclass's value to be of
 * the base and answers it unchanged, so the element is asked here as the store
 * `arr[0] = c` asks it: an array or tuple built from a literal, a spread or an
 * untyped array is built by storing each element.
 */
function RefuseAddedStorage(element: Value, at: TypeRecord): ThrowCompletion | undefined {
  if (element instanceof ObjectValue && at.Kind === 'nominal') {
    const held = RuntimeTypeOf(element);
    if (SubclassAddsStorageOver(held, at)) {
      return Throw.TypeError('$1 is not assignable to $2', Value(displayType(held)), Value(displayType(at)));
    }
  }
  return undefined;
}

/** Convert the retained length once, including an observable coercion. */
function* SequenceConversionLength(value: ObjectValue, observation?: SequenceObservation): PlainEvaluator<number> {
  if (observation?.object === value && observation.conversionLength !== undefined) return observation.conversionLength;
  const length = Q(yield* ObserveSequenceLength(value, observation));
  const count = R(Q(yield* ToNumber(length))) as number;
  if (observation?.object === value) observation.conversionLength = count;
  return count;
}

/**
 * An array converted to an array type, element by element, by `convertElement`:
 * the implicit conversion passes CheckedConvertValue, the explicit one passes
 * ConvertValue. One array-building path for both, so an explicit
 * conversion of an array is by construction the explicit conversion of each
 * element - `[x] := [].<T>` holds what `[x := T]` holds. The fixed extent is a
 * matter of shape, checked in both modes.
 */
function* ConvertArrayElementwise(value: ObjectValue, t: TypeRecord & { Kind: 'array' }, convertElement: ElementConversion, observation?: SequenceObservation): ValueEvaluator {
  const len = Q(yield* SequenceConversionLength(value, observation));
  if (t.Extent !== 'dynamic' && t.Extent !== len) {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  const out = X(ArrayCreate(len));
  for (let i = 0; i < len; i += 1) {
    const el = Q(yield* ObserveSequenceElement(value, i, observation)).value;
    const child = ElementSequenceObservation(observation, i, el, t.Element);
    const converted = Q(yield* convertElement(el, t.Element, i, child));
    const refused = RefuseAddedStorage(converted, t.Element);
    if (refused) return refused;
    X(CreateDataPropertyOrThrow(out, Value(String(i)), converted));
  }
  // #table-check-sites, row "a value stored to an element of an array of
  // element type t": the store check reads the element type off the
  // array, so the array must carry it. Without this the elements were
  // converted once at the boundary and every later store went unchecked,
  // so a `[].<uint8>` accepted a string and degraded to plain Numbers as
  // it was written to.
  // proposal-runtime-types #sec-array-and-tuple-types: a FIXED extent is
  // part of the type, so the array carries it as it carries the element
  // type. Without it the extent was dropped at the boundary and nothing
  // enforced it afterwards: a `[4].<float32>` accepted `push`, a `length`
  // assignment, and a store past the end, growing a type whose extent the
  // layout rules and the array views both treat as a compile-time
  // constant.
  StampTypedArray(out as ObjectValue, t.Element);
  if (t.Extent !== 'dynamic') {
    (out as { TypedExtent?: number }).TypedExtent = t.Extent as number;
  }
  return out;
}

/**
 * A tuple converted position by position, by `convertElement` - as for an array,
 * the implicit and the explicit conversion share this one path. The arity - the
 * required positions, and no more than the declared ones without a rest - is a
 * matter of shape, checked in both modes; an unsupplied position takes its
 * default, converted as a supplied value would be.
 */
function* ConvertTupleElementwise(value: ObjectValue, t: TypeRecord & { Kind: 'tuple' }, convertElement: ElementConversion,
  observation?: SequenceObservation, explicit = false): ValueEvaluator {
  const len = Q(yield* SequenceConversionLength(value, observation));
  const elements = t.Elements;
  const shape = TupleStorageShapeOf(t);
  const scalar = !shape && OrdinaryRestsOf(t);
  if (scalar) {
    const range = TupleLengthRange(ScalarRestShape(scalar));
    if (len < range.min || len > range.max) return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
    const items = [];
    for (let i = 0; i < len; i += 1) {
      items.push({ value: Q(yield* ObserveSequenceElement(value, i, observation)).value, convert: true });
    }
    // The caller supplies the semantic operation, including a checked member's
    // RequireType guards. Its callback may carry construction choices, so do
    // not infer admission mode by comparing function identities.
    const values = Q(yield* ConvertScalarRestItems([scalar], items, convertElement, undefined, explicit));
    const out = X(ArrayCreate(len));
    for (let i = 0; i < len; i += 1) {
      X(CreateDataPropertyOrThrow(out, Value(String(i)), values[i]!));
    }
    (out as { TypedTuple?: TupleStorageShape }).TypedTuple = ScalarRestShape(scalar);
    (out as ScalarRestStorage).ScalarRestGuards = [scalar];
    RefreshNominalRestDependencies(out);
    return out;
  }
  const rest = elements.find((e) => e.Rest);
  const fixedCount = shape ? TuplePrefixLength(shape) : elements.filter((e) => !e.Rest).length;
  // #sec-array-and-tuple-types: a trailing position with a default may be
  // omitted, which is what lets a shorter array satisfy a longer tuple. The
  // floor is therefore the count of positions carrying NEITHER a rest nor a
  // default, and the supplied length may fall anywhere from there to the
  // position count.
  const requiredCount = elements.filter((e) => !e.Rest && e.Initial === 'none').length;
  const range = TupleSequenceLengthRange(t);
  if (range ? len < range.min || len > range.max : len < requiredCount || (rest === undefined && len > fixedCount)) {
    return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
  }
  // An unsupplied position takes its default, converted to that position's
  // type as a supplied value would be.
  const filled = Math.max(len, rest === undefined || shape?.MinimumLength !== undefined ? fixedCount : len);
  const out = X(ArrayCreate(filled));
  for (let i = 0; i < filled; i += 1) {
    if (i >= len) {
      const position = shape ? TuplePrefixElement(t, i)! : elements[i]!;
      const declaredDefault = position.Initial;
      if (declaredDefault === 'none') {
        return Throw.TypeError('$1 is not assignable to $2', value, Value(displayType(t)));
      }
      const convertedDefault = Q(yield* convertElement(declaredDefault, position.Type));
      X(CreateDataPropertyOrThrow(out, Value(String(i)), convertedDefault));
      continue;
    }
    // A position past the declared ones belongs to the rest, whose [[Type]]
    // is the type of what it collects.
    const declared = shape ? TupleStorageTypeAt(shape, i, filled) : i < elements.length && !elements[i]!.Rest
      ? elements[i]!.Type
      : (rest !== undefined ? restElementType(rest.Type) : undefined);
    const el = Q(yield* ObserveSequenceElement(value, i, observation)).value;
    const converted = declared === undefined ? el : Q(yield* convertElement(el, declared, i));
    const refused = declared === undefined ? undefined : RefuseAddedStorage(converted, declared);
    if (refused) return refused;
    X(CreateDataPropertyOrThrow(out, Value(String(i)), converted));
  }
  // #sec-array-defaults-and-stores: "A store to an element of an array of
  // element type _t_ checks the value against _t_." A tuple has a type PER
  // POSITION rather than one element type, and nothing recorded them, so a
  // tuple's positions were checked when it was built and never again:
  // `let t: [uint8, string] = [1, 's']; t[0] = 'wrong';` was accepted.
  //
  // The record travels with the ARRAY, as an array's [[TypedElement]] does,
  // which is what makes the store check independent of the view a write
  // arrives through. That matters because #sec-issubtype makes a tuple
  // covariant position-wise, so a narrow tuple may be seen as a wider one and
  // the boundary between them may be ELIDED (#sec-check-elision) - the two
  // views are then the same object, and only a mark on the object itself can
  // refuse a store that the narrow view forbids.
  // The positions are resolved here rather than at the store: value.mts holds
  // the store check and has no business unwrapping a rest element's collected
  // type, and resolving once per boundary is cheaper than once per write.
  (out as { TypedTuple?: TupleStorageShape }).TypedTuple = shape ?? {
    Positions: elements.filter((e) => !e.Rest).map((e) => e.Type),
    Rest: rest !== undefined ? restElementType(rest.Type) : undefined,
  };
  return out;
}

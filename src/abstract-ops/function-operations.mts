import { endMutation, mutationBarrier } from '../reactivity/publication.mts';
import { collecting, forbiddenNative, refused, session } from '../reactivity/collector.mts';
import type { SearchCaller } from '../type-system/searches.mts';
import { IsDefaultArraySpeciesFunction } from '../type-system/array-intrinsics.mts';
import { CallEvaluator } from '../evaluator-trampoline.mts';
import { BeginTypeEvaluation, EndTypeEvaluation, InTypeComputation, IsBudgetExhausted, CurrentTypeComputationSubject } from '../type-system/budget.mts';
import { FragmentExclusionError, InFragmentEvaluation, IsExcludedFromFragment } from '../type-system/fragment-library.mts';
import { TransferTypeResultContext } from '../type-system/type-result-context.mts';
import { directReferenceBindings, RetainFunctionTypeParameterEnvironment, FunctionTypeParameterDeclarations, LeaveCallee, StartTypeFrames, TakeFramesOfCall } from '../type-system/runtime.mts';
import { AdoptedReceiverTypeOf, SelfThisTypeRecord } from '../type-system/check.mts';
import { SameType } from '../type-system/relations.mts';
import { NoDefaultValueError } from '../type-system/intern.mts';
import { ExecutionContext } from '../execution-context/ExecutionContext.mts';
import {
  Descriptor,
  SymbolValue,
  ObjectValue,
  UndefinedValue,
  Value,
  PrivateName,
  type Arguments,
  BooleanValue, type PropertyKeyValue, NullValue, JSStringValue,
  type NativeSteps,
  NumberValue, ReferenceValue,
} from '../value.mts';
import {
  EnsureCompletion,
  NormalCompletion,
  AbruptCompletion,
  Completion,
  Q, X,
  type PlainCompletion,
  ReturnCompletion,
  ThrowCompletion,
} from '../completion.mts';
import { ExpectedArgumentCount } from '../static-semantics/all.mts';
import {
  ClassFieldDefinitionRecord, EvaluateBody, PrivateElementRecord,
  GenericClassDeclarationOf, SpecializationForConstruction,
} from '../runtime-semantics/all.mts';
import { type Mutable } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { DefaultValueOf, IsOfType, SpecializedFunctionSignatureOf } from '../type-system/runtime.mts';
import { substituteTypeParameters, type TypeRecord } from '../type-system/records.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import { ForwardArgumentResults, ForwardConstructView } from '../type-system/result-dependencies.mts';
import { Reflect_apply, Reflect_construct } from '../intrinsics/Reflect.mts';
import { FunctionProto_apply, FunctionProto_call, FunctionProto_toString, type BoundFunctionObject } from '../intrinsics/FunctionPrototype.mts';
import {
  currentTypeParameterFrame, copyTypeParameterFrame, pushTypeParameterFrame, popTypeParameterFrame,
  pushContextualType, popContextualType, contextualTypeFor, SubstituteTypeArguments, TakePendingCalleeContext, SetPendingCalleeContext, SetBodyContext, TakeBodyContext,
} from '../type-system/runtime.mts';
import { resolveOverloadChecked } from '../type-system/overloads.mts';
import { AdoptTypeParameters, AdoptedTypeParametersOf, BindTypeParameters, functionTypeParameters, InferGenericCallBindings, SignaturesOf } from './runtime-types.mts';
import { DecayReferenceValue } from './reference-operations.mts';
import { LookupTypeDefault, RequireType } from './runtime-types.mts';
import { PlacementBackingOf, TakePendingPlacement, WritePlacedField } from './placement.mts';
import { SuppliedFieldOf, ConvertSuppliedField } from './literal-fill.mts';
import {
  Assert,
  Call,
  Construct,
  CreateDataPropertyOrThrow,
  DefinePropertyOrThrow,
  HasOwnProperty,
  IsConstructor,
  IsExtensible,
  MakeBasicObject,
  SetIntegrityLevel,
  OrdinaryObjectCreate,
  OrdinaryGetPrototypeOf,
  OrdinaryCreateFromConstructor,
  ToObject,
  PrivateMethodOrAccessorAdd,
  PrivateFieldAdd,
  type UninitializedField,
  UninitializedFieldsOf,
  IsPropertyKey,
  isNonNegativeInteger,
  isStrictModeCode,
  F as toNumberValue,
  type OrdinaryObject,
  NewPromiseCapability,
  AsyncFunctionStart,
  Get,
  R,
  ToIntegerOrInfinity,
  InitializePrivateMethods,
  getActiveScriptId,
} from './all.mts';
import { CheckedNumberViewOf, NamedCallItemsOf, SelectedNamedArguments } from './named-call.mts';
import {
  GetActiveScriptOrModule, TransferResultDependency, SelectionOfValue, ConstructionSelectionsOf, type ConstructionSelections,
  Realm,
  EnvironmentRecord,
  FunctionEnvironmentRecord,
  GlobalEnvironmentRecord,
  ClassElementDefinitionRecord,
  type AbstractModuleRecord, type CanBeNativeSteps, type DefaultConstructorBuiltinFunction, type DescriptorInit, type FunctionCallContext, type ModuleRecord, type PrivateEnvironmentRecord, type ScriptRecord,
  Throw,
  isEvaluator,
  surroundingAgent,
} from '#self';

export interface BaseFunctionObject extends OrdinaryObject {
  readonly Realm: Realm;
  InitialName: JSStringValue | NullValue;
  readonly Async: boolean;
  // https://github.com/tc39/ecma262/pull/3212/
  readonly IsClassConstructor: BooleanValue;
  Call(thisValue: Value, args: Arguments, caller?: SearchCaller): ValueEvaluator;
  Construct(args: Arguments, newTarget: FunctionObject | UndefinedValue, fields?: ConstructionFields): ValueEvaluator<ObjectValue>;
}
export type Body = ParseNode.AsyncGeneratorBody | ParseNode.GeneratorBody | ParseNode.AsyncBody | ParseNode.FunctionBody | ParseNode.AsyncConciseBodyLike | ParseNode.ConciseBodyLike | ParseNode.ClassStaticBlockBody | ParseNode.AssignmentExpressionOrHigher;
export interface ECMAScriptFunctionObject extends BaseFunctionObject {
  readonly Environment: EnvironmentRecord;
  readonly PrivateEnvironment: PrivateEnvironmentRecord | null;
  readonly FormalParameters: ParseNode.FormalParameters;
  readonly ECMAScriptCode: Body | null;
  readonly ConstructorKind: 'base' | 'derived';
  readonly ScriptOrModule: ScriptRecord | AbstractModuleRecord;
  readonly scriptId?: string;
  readonly ThisMode: 'lexical' | 'strict' | 'global';
  readonly Strict: boolean;
  readonly HomeObject: ObjectValue | UndefinedValue;
  readonly SourceText: string;
  // -decorator
  readonly Fields: readonly ClassFieldDefinitionRecord[];
  readonly PrivateMethods: readonly PrivateElementRecord[];
  // +decorator (Fields => Elements, PrivateMethods => Initializers)
  readonly Elements: readonly ClassElementDefinitionRecord[];
  readonly Initializers: readonly FunctionObject[];
  readonly ClassFieldInitializerName: undefined | PropertyKeyValue | PrivateName;
  /**
   * Note: this is different than InitialName, which is used and observable in Function.prototype.toString.
   * This is only used in the inspector.
   */
  HostInitialName: PropertyKeyValue | PrivateName;
}
export interface BuiltinFunctionObject extends BaseFunctionObject {
  readonly nativeFunction: NativeSteps;
  // NON-SPEC
  HostCapturedValues?: readonly Value[];
}
export type FunctionObject = ECMAScriptFunctionObject | BuiltinFunctionObject | BoundFunctionObject;
// This file covers abstract operations defined in
/** https://tc39.es/ecma262/#sec-ecmascript-function-objects */
/** https://tc39.es/ecma262/#sec-built-in-function-objects */
// and
/** https://tc39.es/ecma262/#sec-tail-position-calls */

export function hasSourceTextInternalSlot(O: undefined | null | Value): O is FunctionObject & { readonly SourceText:string } {
  return !!O && 'SourceText' in O && typeof O.SourceText === 'string';
}

export function isECMAScriptFunctionObject(O: undefined | null | Value): O is ECMAScriptFunctionObject {
  return !!O && 'ECMAScriptCode' in O;
}

export function isBuiltinFunctionObject(O: undefined | null | Value): O is BuiltinFunctionObject {
  return !!O && 'nativeFunction' in O;
}

// The implicit derived constructor forwards the original argument list to
// the actual superclass. It has no parameter list of its own to bind.
export function IsDefaultDerivedConstructor(F: FunctionObject): boolean {
  return isBuiltinFunctionObject(F) && 'ConstructorKind' in F && F.ConstructorKind === 'derived'
    && F.IsClassConstructor === Value.true;
}

export function isFunctionObject(O: Value): O is FunctionObject {
  return 'Call' in O;
}

/** https://tc39.es/ecma262/#sec-prepareforordinarycall */
export function PrepareForOrdinaryCall(F: ECMAScriptFunctionObject, newTarget: ObjectValue | UndefinedValue) {
  // 1. Assert: Type(newTarget) is Undefined or Object.
  Assert(newTarget instanceof UndefinedValue || newTarget instanceof ObjectValue);
  // 2. Let callerContext be the running execution context.
  const callerContext = surroundingAgent.runningExecutionContext;
  mutationBarrier(callerContext);
  if (callerContext?.nestedCalls !== undefined) callerContext.nestedCalls += 1;
  // 3. Let calleeContext be a new ECMAScript code execution context.
  const calleeContext = new ExecutionContext();
  // 4. Set the Function of calleeContext to F.
  calleeContext.Function = F;
  // 5. Let calleeRealm be F.[[Realm]].
  const calleeRealm = F.Realm;
  // 6. Set the Realm of calleeContext to calleeRealm.
  calleeContext.Realm = calleeRealm;
  // 7. Set the ScriptOrModule of calleeContext to F.[[ScriptOrModule]].
  calleeContext.ScriptOrModule = F.ScriptOrModule;
  // #sec-type-names: a function built by `Function` has no Script or Module to
  // carry the answer, so it carries its own (see CreateDynamicFunction).
  const dynamicAdmits = (F as { AdmitsTypeNames?: boolean }).AdmitsTypeNames;
  if (dynamicAdmits !== undefined) {
    (calleeContext as { AdmitsTypeNames?: boolean }).AdmitsTypeNames = dynamicAdmits;
  }
  calleeContext.HostDefined ??= {};
  calleeContext.HostDefined.scriptId = F.scriptId;
  // 8. Let localEnv be NewFunctionEnvironment(F, newTarget).
  const localEnv = new FunctionEnvironmentRecord(F, newTarget);
  // 9. Set the LexicalEnvironment of calleeContext to localEnv.
  calleeContext.LexicalEnvironment = localEnv;
  // 10. Set the VariableEnvironment of calleeContext to localEnv.
  calleeContext.VariableEnvironment = localEnv;
  // 11. Set the PrivateEnvironment of calleeContext to F.[[PrivateEnvironment]].
  calleeContext.PrivateEnvironment = F.PrivateEnvironment;
  // 12. Push calleeContext onto the execution context stack; calleeContext is now the running execution context.
  surroundingAgent.executionContextStack.push(calleeContext);
  // 13. NOTE: Any exception objects produced after this point are associated with calleeRealm.
  // 14. Return calleeContext.
  return calleeContext;
}

const adoptedReceiverTypes = new WeakMap<object, TypeRecord>();

/** https://tc39.es/ecma262/#sec-ordinarycallbindthis */
export function OrdinaryCallBindThis(F: ECMAScriptFunctionObject, calleeContext: ExecutionContext, thisArgument: Value): PlainCompletion<void> {
  // 1. Let thisMode be F.[[ThisMode]].
  const thisMode = F.ThisMode;
  // 2. If thisMode is lexical, return NormalCompletion(undefined).
  if (thisMode === 'lexical') {
    return NormalCompletion(undefined);
  }
  // 3. Let calleeRealm be F.[[Realm]].
  const calleeRealm = F.Realm;
  // 4. Let localEnv be the LexicalEnvironment of calleeContext.
  const localEnv = calleeContext.LexicalEnvironment;
  let thisValue;
  // 5. If thisMode is strict, let thisValue be thisArgument.
  if (thisMode === 'strict') {
    thisValue = thisArgument;
  } else { // 6. Else,
    // a. If thisArgument is undefined or null, then
    if (thisArgument === Value.undefined || thisArgument === Value.null) {
      // i. Let globalEnv be calleeRealm.[[GlobalEnv]].
      const globalEnv = calleeRealm.GlobalEnv;
      // ii. Assert: globalEnv is a global Environment Record.
      Assert(globalEnv instanceof GlobalEnvironmentRecord);
      // iii. Let thisValue be globalEnv.[[GlobalThisValue]].
      thisValue = globalEnv.GlobalThisValue;
    } else { // b. Else,
      // i. Let thisValue be ! ToObject(thisArgument).
      thisValue = X(ToObject(thisArgument));
      // ii. NOTE: ToObject produces wrapper objects using calleeRealm.
    }
  }
  // 7. Assert: localEnv is a function Environment Record.
  Assert(localEnv instanceof FunctionEnvironmentRecord);
  // 8. Assert: The next step never returns an abrupt completion because localEnv.[[ThisBindingStatus]] is not initialized.
  Assert(localEnv.ThisBindingStatus !== 'initialized');
  // 10. Return localEnv.BindThisValue(thisValue).
  Q(localEnv.BindThisValue(thisValue));
}

/** https://tc39.es/ecma262/#sec-ordinarycallevaluatebody */
export function* OrdinaryCallEvaluateBody(F: ECMAScriptFunctionObject, argumentsList: Arguments): ReturnType<typeof ordinaryCallEvaluateBody> {
  if (!InTypeComputation() && !InFragmentEvaluation()) return yield* ordinaryCallEvaluateBody(F, argumentsList);
  // #sec-type-evaluation-accounting: ordinary calls made by a computation also
  // consume nesting allowance, including recursion through callbacks.
  BeginTypeEvaluation();
  try {
    if (IsBudgetExhausted()) {
      return Throw.TypeError('the type evaluation budget was exhausted at $1', Value(CurrentTypeComputationSubject()));
    }
    // Suspend the caller at each logical level. A callback or a builder
    // with changing inputs can otherwise exhaust the host stack first.
    return yield* CallEvaluator(ordinaryCallEvaluateBody(F, argumentsList));
  } finally {
    EndTypeEvaluation();
  }
}

function* ordinaryCallEvaluateBody(F: ECMAScriptFunctionObject, argumentsList: Arguments) {
  const context = surroundingAgent.runningExecutionContext;
  context.TypeFramesOfCall = TakeFramesOfCall();
  // proposal-runtime-types #sec-generics: a body declared inside a
  // specialization sees that specialization's bindings. The frame captured when
  // the function was created is pushed HERE, at the single point every body
  // dispatch passes through, rather than in each body evaluator.
  //
  // It was in two of them, and the three it was not in were exactly the bodies
  // that failed: a field initializer runs through EvaluateBody_AssignmentExpression
  // and a generator method through EvaluateBody_GeneratorBody, and both reported
  // that the parameter was not defined while a method and a constructor read it
  // correctly. One push cannot be forgotten by a body evaluator added later.
  const captured = surroundingAgent.feature('runtime-types')
    ? (F as { TypeParameterFrame?: Map<string, TypeRecord> }).TypeParameterFrame
    : undefined;
  let toPush = captured;
  if (captured !== undefined) {
    // proposal-runtime-types #sec-generics: a method's OWN parameters shadow
    // the enclosing specialization's. The class frame is pushed here, after a
    // call site has already pushed any explicit arguments, so pushing a name
    // the method itself declares would let the class's binding win - and
    // `class C<T> { m<T>() {} }` applied as `C.<uint8>().m.<uint16>()` read the
    // class's `T`. The name a method declares is left to the method.
    // A selected case's captures are its own binders as well. Preserve the
    // selection frame instead of restoring a same-named outer parameter.
    const own = FunctionTypeParameterDeclarations(F);
    if (own.length > 0) {
      const filtered = copyTypeParameterFrame(captured, own);
      for (const p of own) {
        const name = (p as { BindingIdentifier?: { name?: string } }).BindingIdentifier?.name;
        if (name) {
          filtered.delete(name);
        }
      }
      // Hidden declarations still supply retained captures when no name is visible.
      toPush = filtered;
    }
  }
  if (toPush !== undefined) {
    pushTypeParameterFrame(toPush);
  }
  let earlyBindings = 0;
  try {
    StartTypeFrames(context);
    if (AdoptedTypeParametersOf(F)?.length) {
      // Collected/destructured inputs enforce their retained contracts during
      // declaration instantiation, before EvaluateBody's later entry checks.
      // An erased invocation must therefore infer the adopted binders first.
      const callContext = TakeBodyContext();
      const bindings = Q(yield* InferGenericCallBindings(F, argumentsList, currentTypeParameterFrame(context.TypeFramesOfCall), callContext));
      SetBodyContext(callContext);
      if (bindings) {
        pushTypeParameterFrame(bindings);
        earlyBindings += 1;
      }
    } else {
      const parameters = surroundingAgent.feature('runtime-types') ? functionTypeParameters(F) : null;
      const byReference = F.FormalParameters?.some((p) => p.type === 'SingleNameBinding' && p.Ref);
      const bindings = parameters && byReference && directReferenceBindings(parameters, F.FormalParameters, argumentsList);
      if (bindings) {
        pushTypeParameterFrame(bindings);
        earlyBindings += 1;
      }
      // An async function binds the others itself, since a failure rejects its
      // promise, and one with a `ref` parameter after it has bound that.
      const { type } = F.ECMAScriptCode!;
      const later = type === 'AsyncBody' || type === 'AsyncConciseBody' || (byReference && (type === 'FunctionBody' || type === 'ConciseBody'));
      if (parameters && !later) {
        const callContext = TakeBodyContext();
        if (Q(yield* BindTypeParameters(F, argumentsList, callContext))) earlyBindings += 1;
        SetBodyContext(callContext);
      }
    }
    RetainFunctionTypeParameterEnvironment(F);
    StartTypeFrames(context);
    // 1. Return the result of EvaluateBody of the parsed code that is F.[[ECMAScriptCode]] passing F and argumentsList as the arguments.
    return EnsureCompletion(yield* (EvaluateBody(F.ECMAScriptCode!, F, argumentsList)));
  } finally {
    for (; earlyBindings; earlyBindings -= 1) popTypeParameterFrame();
    if (toPush !== undefined) {
      popTypeParameterFrame();
    }
  }
}

/** A public field that a class declares with a type, as a read before its definition needs it. */
type AwaitedField = {
  readonly key: unknown,
  readonly type: { TypeRecord: TypeRecord },
  readonly initialized: boolean,
  /** The first initializer can read its own field as well as the fields that follow. */
  readonly visibleDuringInitialization: boolean,
};
const awaitedFields = new WeakMap<readonly ClassFieldDefinitionRecord[], readonly AwaitedField[]>();

function awaitedFieldsOf(fields: readonly ClassFieldDefinitionRecord[]): readonly AwaitedField[] {
  let awaited = awaitedFields.get(fields);
  if (awaited === undefined) {
    const first = fields.findIndex((field) => field.Initializer !== undefined);
    awaited = fields.flatMap((field, index) => {
      const type = ((field as { StorageType?: object }).StorageType ?? (field as { TypeObject?: object }).TypeObject) as { TypeRecord: TypeRecord } | undefined;
      const name = field.Name;
      return !type || name instanceof PrivateName ? [] : [{ key: name instanceof JSStringValue ? name.stringValue() : name, type,
        initialized: field.Initializer !== undefined, visibleDuringInitialization: first >= 0 && first <= index }];
    });
    awaitedFields.set(fields, awaited);
  }
  return awaited;
}

/**
 * #sec-typed-classes: until a class defines a field that it declares with a
 * type, a read of the field gives the default of the type, and a store to it is
 * checked against the type.
 */
function awaitField(O: ObjectValue, owner: ObjectValue, { key, type, initialized }: AwaitedField): UninitializedField {
  const awaited = ((O as { UninitializedFields?: Map<unknown, UninitializedField> }).UninitializedFields ??= new Map());
  const record = { owner, display: typeof key === 'string' ? key : 'a symbol-keyed field', type, initialized, ofInstance: O !== owner };
  awaited.set(key, record);
  const types = ((O as { TypedProperties?: Map<unknown, object> }).TypedProperties ??= new Map());
  types.set(key, type);
  return record;
}

/** The static fields of a class, before its static initializers and blocks run. */
export function AwaitStaticFields(F: ObjectValue, fields: readonly ClassFieldDefinitionRecord[]): void {
  for (const field of awaitedFieldsOf(fields)) awaitField(F, F, field);
}

/** The fields of an instance that its base _F_ is about to initialize, of the classes that define theirs after _F_ has returned. */
export function AwaitDerivedFields(O: ObjectValue, F: ObjectValue, newTarget: Value, fields?: ConstructionFields): void {
  if (newTarget === F || !surroundingAgent.feature('runtime-types') || PlacementBackingOf(O as unknown as object) !== undefined) return;
  for (let at = newTarget as { Fields?: readonly ClassFieldDefinitionRecord[], Prototype?: Value }; at !== F && at?.Fields; at = at.Prototype as typeof at) {
    for (const field of awaitedFieldsOf(at.Fields)) {
      if (UninitializedFieldsOf(O)?.has(field.key)) continue;
      const entry = awaitField(O, at as unknown as ObjectValue, field);
      fields?.push({ receiver: O, key: field.key, entry });
    }
  }
}

/** Register fields before a class runs its first initializer. */
function awaitInstanceFields(O: ObjectValue, constructor: ECMAScriptFunctionObject | DefaultConstructorBuiltinFunction): void {
  if (!surroundingAgent.feature('runtime-types') || !O.properties || PlacementBackingOf(O as unknown as object) !== undefined) return;
  for (const field of awaitedFieldsOf(constructor.Fields)) {
    const key = typeof field.key === 'string' ? Value(field.key) : field.key as PropertyKeyValue;
    if (field.visibleDuringInitialization && !UninitializedFieldsOf(O)?.has(field.key) && !O.properties.has(key)) awaitField(O, constructor, field);
  }
}

// A chain of super calls shares one list. Nested constructions have their
// own lists even when their constructors return the same object.
export type ConstructionFields = { receiver: ObjectValue, key: unknown, entry: UninitializedField }[];

/** Discard only reservations still owned by this construction. A definition
 * or an early store has already removed or replaced its pending entry. */
export function ForgetAwaitedFields(fields: ConstructionFields): void {
  for (const { receiver, key, entry } of fields) {
    const pending = UninitializedFieldsOf(receiver);
    if (pending?.get(key) !== entry) continue;
    pending.delete(key);
    const types = (receiver as { TypedProperties?: Map<unknown, object> }).TypedProperties;
    if (types?.get(key) === entry.type) types?.delete(key);
  }
  fields.length = 0;
}

// -decorator (removed in the decorator proposal)
/** https://tc39.es/ecma262/#sec-definefield */
export function* DefineField(receiver: ObjectValue, fieldRecord: ClassFieldDefinitionRecord, owner?: object): PlainEvaluator {
  // 1. Let fieldName be fieldRecord.[[Name]].
  const fieldName = fieldRecord.Name;
  // proposal-runtime-types (#table-check-sites, row "a value stored to a
  // property or field of declared type t"): the store check reads the declared
  // type off the object, and only the reflection route (a defineProperty
  // descriptor carrying a type) ever recorded it, so every write to a DECLARED
  // typed field went unchecked - `c.x = "str"` on a `x: uint8` field stored the
  // string. Recording it here is what closes that, since the ordinary
  // [[Set]] already performs the check for anything it finds.
  const fieldAnnotation = (fieldRecord as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation;
  const fieldTypeObject = (fieldRecord as { TypeObject?: object }).TypeObject;
  const storageType = (fieldRecord as { StorageType?: { TypeRecord: TypeRecord } }).StorageType ?? fieldTypeObject as { TypeRecord: TypeRecord } | undefined;
  // 2. Let initializer be fieldRecord.[[Initializer]].
  const initializer = fieldRecord.Initializer;
  // 3. If initializer is not empty, then
  let initValue;
  let choices: ConstructionSelections | undefined;
  // decorators.md's replacement table: a `Reflect.ClassField` decorator's
  // return replaces "THE FIELD'S INITIAL VALUE", of type T - not an initializer
  // FUNCTION, which is what a TC39 field decorator returns. A decorator runs
  // ONCE at class definition while a field initializer runs per INSTANCE, so
  // the returned value is captured there and used for every instance here, in
  // place of running the initializer at all.
  const replaced = (fieldRecord as { ReplacedInitial?: Value }).ReplacedInitial;
  // #sec-object-literal-conversion: an instance filled from an object literal
  // takes each field the literal names from it, converted to the field's type,
  // and the field's initializer does not run; the rest initialize as `new`
  // initializes them.
  const supplied = surroundingAgent.feature('runtime-types') ? SuppliedFieldOf(receiver, fieldName) : undefined;
  if (supplied !== undefined) {
    initValue = Q(yield* ConvertSuppliedField(supplied, storageType?.TypeRecord));
  } else if (replaced !== undefined) {
    // Still checked against the field's declared type: "the return type must be
    // compatible with the original", and a replacement is a store like any
    // other.
    if (fieldTypeObject) {
      initValue = Q(yield* RequireType(replaced, storageType!.TypeRecord));
    } else {
      initValue = replaced;
    }
  } else if (initializer !== undefined) {
    // a. Let initValue be ? Call(initializer, receiver).
    // proposal-runtime-types #sec-contextual-types: a field initializer is a
    // position whose type the field's annotation declares, and the initializer
    // is evaluated with it as the contextual type - the same push a declaration's
    // initializer gets in LexicalDeclaration, so `b: Box.<uint8> = new Box(1)`
    // constructs the `Box.<uint8>` the RequireType below then checks.
    let initializerResult;
    if (surroundingAgent.feature('runtime-types') && fieldTypeObject) {
      // Tagged with the initializer expression, which is the function's code.
      // Type Object identity ignores bound-parameter renaming. Construction
      // needs this field's own binder declarations and captured source context.
      pushContextualType(fieldRecord.InitializerContext ?? (fieldTypeObject as { TypeRecord: TypeRecord }).TypeRecord,
        (initializer as { ECMAScriptCode?: object }).ECMAScriptCode);
      try {
        initializerResult = EnsureCompletion(yield* Call(initializer, receiver));
      } finally {
        popContextualType();
      }
    } else {
      initializerResult = EnsureCompletion(yield* Call(initializer, receiver));
    }
    choices = ConstructionSelectionsOf(initializerResult);
    initValue = Q(initializerResult);
  } else if (fieldAnnotation) {
    // proposal-runtime-types (spec sec-typed-classes): a typed field declared
    // without an initializer takes its type's default rather than undefined, the
    // same rule a typed binding follows (#sec-default-values). A registered
    // meta-type default wins; otherwise the structural default. A type with no
    // default leaves the field undefined.
    // Resolved at class definition time, not here: this runs inside the
    // constructor, which for a default constructor is a builtin with no
    // lexical environment to resolve a named type against.
    const record = storageType!.TypeRecord;
    let dflt = LookupTypeDefault(fieldTypeObject!);
    if (dflt === undefined) {
      dflt = Q(yield* DefaultValueOf(record));
    }
    if (dflt === undefined) {
      if (record.Kind !== 'parameter' && owner !== undefined) {
        // #sec-typed-classes: an INSTANCE field with no initializer whose type has no
        // default is UNINITIALIZED, and the constructor that declares it assigns it. It is
        // not defined here: its type is recorded, so the store that defines it is checked,
        // and it is recorded as uninitialized, so a read before that store throws and its
        // constructor cannot return without it (RequireFieldsInitialized). This was a
        // TypeError where the field was defined, so `class Session { conn: Conn;
        // constructor(c: Conn) { this.conn = c; } }` could not be written for any type that
        // has no zero - a reference class, an object, a function, an interface.
        const pending = ((receiver as { UninitializedFields?: Map<unknown, UninitializedField> }).UninitializedFields ??= new Map());
        if (fieldName instanceof PrivateName) {
          pending.set(fieldName, { owner, display: `#${String((fieldName as { Description?: { stringValue?(): string } }).Description?.stringValue?.() ?? '')}`.replace(/^##/, '#') });
          (fieldName as { TypeObject?: object }).TypeObject = storageType;
        } else {
          const key = fieldName instanceof JSStringValue ? fieldName.stringValue() : fieldName;
          pending.set(key, { owner, display: fieldName instanceof JSStringValue ? fieldName.stringValue() : 'a symbol-keyed field' });
          const map = ((receiver as { TypedProperties?: Map<unknown, object> }).TypedProperties ??= new Map());
          map.set(key, storageType!);
        }
        return;
      }
      if (record.Kind !== 'parameter') {
        // The same rule as a binding's, and reporting it here replaces the
        // "undefined is not assignable" the RequireType below used to raise -
        // which named the symptom rather than the reason.
        return NoDefaultValueError(record);
      }
      initValue = Value.undefined;
    } else {
      // Against the RESOLVED record, not the annotation node. EnforceAnnotation
      // re-resolves the node, which calls ResolveBinding - and this runs inside
      // the constructor, which for a default constructor is a builtin with no
      // lexical environment to resolve against. That was recorded for the
      // field's own type and fixed by resolving at class definition;
      // this call kept re-resolving and was latent only because no field type
      // had named a binding before. A `next: N | null` names one.
      initValue = Q(yield* RequireType(dflt, record));
    }
  } else { // 4. Else, let initValue be undefined.
    initValue = Value.undefined;
  }
  // A private (including auto-accessor backing) field also admits a written
  // initializer before publication. Its replacement/default paths already
  // admitted above; do not add a second check to those paths.
  const needsAdmission = !(fieldName instanceof PrivateName)
    || (initializer !== undefined && replaced === undefined);
  let stored = initValue;
  if (surroundingAgent.feature('runtime-types') && fieldTypeObject && needsAdmission) {
    stored = Q(yield* RequireType(initValue, storageType!.TypeRecord, undefined, choices));
  }
  // 5. If fieldName is a Private Name, then
  if (fieldName instanceof PrivateName) {
    // a. Perform ? PrivateFieldAdd(fieldName, receiver, initValue).
    Q(yield* PrivateFieldAdd(receiver, fieldName, stored));
    // A private field with a declared type is a typed field: the same row of
    // #table-check-sites, stored elsewhere. PrivateSet reads the type from the
    // Private Name, which is per-class and so shared by every instance.
    if (surroundingAgent.feature('runtime-types') && fieldTypeObject) {
      (fieldName as { TypeObject?: object }).TypeObject = storageType;
    }
  } else { // 6. Else,
    // a. Assert: ! IsPropertyKey(fieldName) is true.
    Assert(X(IsPropertyKey(fieldName)));
    // proposal-runtime-types: on a PLACED instance a field's storage is the
    // buffer, so its definition writes bytes rather than creating a property.
    // This is a define rather than a set, so it does not pass through [[Set]]
    // and needs the branch of its own; without it the field would be defined as
    // a property AND written to the buffer, which is the stale copy the
    // construct-then-move implementation left behind.
    const placedBacking = surroundingAgent.feature('runtime-types') && fieldTypeObject
      ? PlacementBackingOf(receiver as unknown as object)
      : undefined;
    if (placedBacking !== undefined && fieldName instanceof JSStringValue) {
      Q(yield* WritePlacedField(placedBacking, fieldName.stringValue(), storageType!.TypeRecord, stored));
      const map = ((receiver as { TypedProperties?: Map<unknown, object> }).TypedProperties ??= new Map());
      map.set(fieldName.stringValue(), storageType!);
      return;
    }
    // The value is admitted, with the choices that its construction made. The
    // type that the field was waiting with doesn't admit it again.
    const key = fieldName instanceof JSStringValue ? fieldName.stringValue() : fieldName;
    const awaited = UninitializedFieldsOf(receiver);
    if (awaited?.get(key)?.type !== undefined) {
      (receiver as { TypedProperties?: Map<unknown, object> }).TypedProperties?.delete(key);
      awaited.delete(key);
    }
    // b. Perform ? CreateDataPropertyOrThrow(receiver, fieldName, initValue).
    Q(yield* CreateDataPropertyOrThrow(receiver, fieldName, stored));
    if (surroundingAgent.feature('runtime-types') && fieldTypeObject) {
      const map = ((receiver as { TypedProperties?: Map<unknown, object> }).TypedProperties ??= new Map());
      map.set(fieldName instanceof JSStringValue ? fieldName.stringValue() : fieldName, storageType!);
    }
  }
}

/** https://tc39.es/ecma262/#sec-initializeinstanceelements */
/** https://arai-a.github.io/ecma262-compare/snapshot.html?pr=2417#sec-initializeinstanceelements */
export function* InitializeInstanceElements(O: ObjectValue, constructor: ECMAScriptFunctionObject | DefaultConstructorBuiltinFunction): PlainEvaluator {
  if (surroundingAgent.feature('decorators')) {
    const elements = constructor.Elements;
    Q(yield* InitializePrivateMethods(O, elements));
    for (const initializer of constructor.Initializers) {
      Q(yield* Call(initializer, O));
    }
    for (const e of elements) {
      if (e instanceof ClassElementDefinitionRecord && (e.Kind === 'field' || e.Kind === 'accessor')) {
        Q(yield* InitializeFieldOrAccessor(O, e));
      }
    }
  } else {
    // 1. Let methods be the value of constructor.[[PrivateMethods]].
    const methods = constructor.PrivateMethods;
    // 2. For each PrivateElement method of methods, do
    for (const method of methods) {
      // a. Perform ? PrivateMethodOrAccessorAdd(method, O).
      Q(yield* PrivateMethodOrAccessorAdd(O, method));
    }
    // 3. Let fields be the value of constructor.[[Fields]].
    const fields = constructor.Fields;
    awaitInstanceFields(O, constructor);
    // 4. For each element fieldRecord of fields, do
    for (const fieldRecord of fields) {
      // a. Perform ? DefineField(O, fieldRecord).
      Q(yield* DefineField(O, fieldRecord, constructor));
      // proposal-runtime-types (spec sec-typed-classes): record a `readonly`
      // field with the constructor that declares it, so a later write can be
      // rejected unless that constructor is the one executing. The field has just
      // been initialized (its own initializer is the one permitted assignment
      // outside a constructor); every assignment after this is checked.
      recordReadonlyField(O, constructor, fieldRecord);
    }
  }
  // https://tc39.es/proposal-pattern-matching/#sec-initializeinstance
  // 5. Append constructor to O.[[ConstructedBy]].
  O.ConstructedBy.push(constructor);
}

/**
 * proposal-runtime-types #sec-typed-classes: an instance the ENGINE builds is
 * an instance of its class as much as one a constructor built.
 *
 * A value type class "defaults field by field, without running its field
 * initializers or its constructor" (#sec-default-values), and a copy at a typed
 * boundary is assembled from the layout (#sec-value-type-copying), so neither
 * passes through InitializeInstanceElements and neither had a
 * [[ConstructedBy]]. That list is how `Object.freeze`, `Proxy`, a typed
 * `defineProperty` and CanBeHeldWeakly recognise an instance of a typed class,
 * so each took a default or a copy for an ordinary object:
 *
 *   - `function f(x: B) { Object.freeze(x); x.p.a = 4; }` stored to a frozen
 *     value, where the same on `new B()` is a TypeError;
 *   - `new WeakRef(x)` and `new Proxy(x, {})`, reached through `any`, were
 *     accepted for a parameter's copy and for `let x: A;`, and refused for
 *     `new A()`.
 *
 * The constructors are the class's own and its superclasses', base first, the
 * order InitializeInstanceElements appends them in. The walk is over the
 * ENGINE's [[Prototype]] of each constructor, and stops at the first that is
 * not a class constructor with fields of its own to initialise.
 */
export function RecordClassConstructors(O: ObjectValue, constructor: unknown): void {
  const chain: unknown[] = [];
  for (let c: unknown = constructor; c !== undefined && c !== null && chain.length < 1000;) {
    if (!Array.isArray((c as { Fields?: unknown }).Fields)) {
      break;
    }
    chain.unshift(c);
    c = OrdinaryGetPrototypeOf(c as never) as unknown;
  }
  (O.ConstructedBy as unknown[]).push(...chain);
}

function recordReadonlyField(instance: ObjectValue, constructor: ObjectValue, field: ClassFieldDefinitionRecord): void {
  if (!(field as { Readonly?: boolean }).Readonly || field.Name instanceof PrivateName) return;
  const key = field.Name as PropertyKeyValue;
  const map = ((instance as { ReadonlyFields?: Map<unknown, unknown> }).ReadonlyFields ??= new Map());
  map.set(key instanceof JSStringValue ? key.stringValue() : key, constructor);
}

/** A gathered or placed value bypasses field initialization, but retains its store permissions. */
export function RecordLayoutClass(instance: ObjectValue, constructor: unknown): void {
  RecordClassConstructors(instance, constructor);
  for (const owner of instance.ConstructedBy) {
    for (const field of owner.Fields) recordReadonlyField(instance, owner, field);
  }
}

/** Install the declared methods and accessors on a fresh value built without InitializeInstanceElements. */
export function InstallValueClassPrivateMethods(instance: ObjectValue): void {
  for (const constructor of instance.ConstructedBy) {
    for (const method of constructor.PrivateMethods ?? []) {
      instance.PrivateElements.push(method);
    }
  }
}

/** https://arai-a.github.io/ecma262-compare/snapshot.html?pr=2417#sec-initializefieldoraccessor */
export function* InitializeFieldOrAccessor(receiver: ObjectValue, elementRecord: ClassElementDefinitionRecord): PlainEvaluator<void> {
  Assert(elementRecord.Kind === 'field' || elementRecord.Kind === 'accessor');
  const fieldName = elementRecord.Kind === 'accessor' ? elementRecord.BackingStorageKey : elementRecord.Key;
  let initValue: Value;
  // TODO(decorator): spec bug. ApplyDecoratorsToElementDefinition unshift decorator initializers into this array, but read it in order, so the spec order is wrong (be like [decorator2, decorator1, syntaxInit], but the correct order should be [syntaxInit, decorator2, decorator1])
  if (!surroundingAgent.feature('decorators.no-bugfix.1') && elementRecord.Initializers[-1]) {
    initValue = Q(yield* Call(elementRecord.Initializers[-1], receiver));
  } else {
    initValue = Value.undefined;
  }

  for (const initializer of elementRecord.Initializers) {
    initValue = Q(yield* Call(initializer, receiver, [initValue]));
  }
  if (fieldName instanceof PrivateName) {
    Q(yield* PrivateFieldAdd(receiver, fieldName, initValue));
  } else {
    Assert(IsPropertyKey(fieldName));
    Q(yield* CreateDataPropertyOrThrow(receiver, fieldName, initValue));
  }
  for (const initializer of elementRecord.ExtraInitializers) {
    Q(yield* Call(initializer, receiver));
  }
}

/** https://tc39.es/ecma262/#sec-ecmascript-function-objects-call-thisargument-argumentslist */
export function* FunctionCallSlot(this: FunctionObject, thisArgument: Value, argumentsList: Arguments, caller?: SearchCaller): ValueEvaluator {
  const F = this;

  // 1. Assert: F is an ECMAScript function object.
  Assert(isECMAScriptFunctionObject(F));
  if (collecting() && (F.Realm !== session().realm || F.ECMAScriptCode?.type.startsWith('Async')
    || F.ECMAScriptCode?.parent?.type.startsWith('Async'))) return refused();
  // proposal-runtime-types #sec-contextual-types: the call's contextual type,
  // handed over by EvaluateCall, is taken at the callee's entry and carried to
  // its body, whose inference reads it before the arguments.
  if (surroundingAgent.feature('runtime-types')) {
    SetBodyContext(TakePendingCalleeContext());
  }
  // 2. Let callerContext be the running execution context.
  // 3. Let calleeContext be PrepareForOrdinaryCall(F, undefined).
  const receiverType = surroundingAgent.feature('runtime-types') ? adoptedReceiverTypes.get(F) : undefined;
  if (receiverType && receiverType !== SelfThisTypeRecord && !SameType(receiverType, SelfThisTypeRecord)) {
    if (!Q(yield* IsOfType(thisArgument, receiverType))) {
      return Throw.TypeError('the receiver does not satisfy the declared this type');
    }
  }
  const calleeContext = PrepareForOrdinaryCall(F, Value.undefined);
  calleeContext.CalledFromCheckedCode = caller === 'checked' || caller === 'tested';
  // 4. Assert: calleeContext is now the running execution context.
  Assert(surroundingAgent.runningExecutionContext === calleeContext);
  // 5. If F.[[IsClassConstructor]] is true, then
  if (F.IsClassConstructor === Value.true) {
    // a. Let error be a newly created TypeError object.
    const error = Throw.TypeError('$1 cannot be invoked without new', F);
    // b. NOTE: _error_ is created in _calleeContext_ with _F_'s associated Realm Record.
    // c. Remove _calleeContext_ from the execution context stack and restore _callerContext_ as the running execution context.
    surroundingAgent.executionContextStack.pop(calleeContext);
    // d. Return ThrowCompletion(_error_).
    return error;
  }
  // 6. Perform OrdinaryCallBindThis(F, calleeContext, thisArgument).
  OrdinaryCallBindThis(F, calleeContext, thisArgument);
  // 7. Let result be OrdinaryCallEvaluateBody(F, argumentsList).
  const result = yield* OrdinaryCallEvaluateBody(F, argumentsList);
  // 8. Remove calleeContext from the execution context stack and restore callerContext as the running execution context.
  surroundingAgent.executionContextStack.pop(calleeContext);
  // 9. If result.[[Type]] is return, return NormalCompletion(result.[[Value]]).
  if (result.Type === 'return') {
    return TransferResultDependency(result, NormalCompletion(result.Value));
  }
  Q(result);
  // 11. Return NormalCompletion(undefined).
  return NormalCompletion(Value.undefined);
}

/** https://tc39.es/ecma262/#sec-ecmascript-function-objects-construct-argumentslist-newtarget */
/** Execute a retained converting-constructor body with the class's allocation,
 * fields, private environment and new.target. Selection is not repeated after
 * field initializers or earlier conversions have performed effects. */
export function* ConstructSelectedOrdinaryConstructor(ctor: FunctionObject, argumentsList: Arguments, body: Value): ValueEvaluator<ObjectValue> {
  Assert(ctor.Construct === FunctionConstructSlot && isECMAScriptFunctionObject(body));
  return Q(yield* FunctionConstructSlot.call(ctor, argumentsList, ctor, undefined, body));
}

function* FunctionConstructSlot(this: FunctionObject, argumentsList: Arguments, newTarget: FunctionObject, fields?: ConstructionFields, selectedBody?: ECMAScriptFunctionObject): ValueEvaluator<ObjectValue> {
  const F = this;

  // 1. Assert: F is an ECMAScript function object.
  Assert(isECMAScriptFunctionObject(F));
  // 2. Assert: Type(newTarget) is Object.
  Assert(newTarget instanceof ObjectValue);
  // proposal-runtime-types (spec sec-abstract-classes): an abstract class cannot
  // be instantiated. Its [[Construct]] throws when NewTarget is the abstract
  // constructor itself (a direct `new`), while super() from a concrete subclass
  // arrives with a concrete NewTarget and runs the abstract constructor body.
  if ((F as { IsAbstract?: boolean }).IsAbstract && (F as FunctionObject) === newTarget) {
    return Throw.TypeError('$1 is an abstract class and cannot be instantiated', F);
  }
  // proposal-runtime-types #sec-typed-classes, "the class is the type a
  // construction yields" - for a GENERIC class, a specialization is. The
  // declaration's own constructor has no body that can run: `T` is bound in no
  // frame there, so a bare `new Box(x)` produced an instance whose `v: T` checked
  // nothing and whose type no annotation could name. Three routes arrive here
  // and `newTarget` tells them apart:
  //   1. newTarget is F - a direct `new Box(...)`, `Reflect.construct(Box,
  //      args)`, or `new C(...)` through an alias. The bindings come from the
  //      contextual type, the arguments, and the defaults (one ladder, shared
  //      with a generic call), and the SPECIALIZATION is constructed with
  //      itself as newTarget: its body runs under its frame, the instance takes
  //      its prototype, and `new.target` names it as `new Box.<uint8>(...)` does.
  //   2. newTarget is a subclass of a specialization - `super()` from `class S
  //      extends Box.<uint8>`. That never reaches this function; the heritage
  //      evaluated to the specialization and `super` calls its constructor.
  //   3. Anything else - `Reflect.construct(Box, args, Unrelated)` - would run
  //      the open body against a foreign prototype, which is the unchecked
  //      instance by another route, and is refused.
  if (surroundingAgent.feature('runtime-types')) {
    const declaration = GenericClassDeclarationOf(F);
    if (declaration !== undefined) {
      if ((F as FunctionObject) !== newTarget) {
        return Throw.TypeError('$1 is a generic class; it is constructed through a specialization, not through its declaration', F);
      }
      const specialization = Q(yield* SpecializationForConstruction(declaration, F, argumentsList as readonly Value[]));
      if (specialization !== undefined && specialization !== (F as Value)) {
        return Q(yield* Construct(specialization as FunctionObject, argumentsList, specialization as FunctionObject));
      }
    } else {
      // A context handed to a construction of anything else is consumed here,
      // so no body that runs below - and no construction nested in it - sees it.
      TakePendingCalleeContext();
    }
  }
  // 3. Let callerContext be the running execution context.
  // 4. Let kind be F.[[ConstructorKind]].
  const kind = F.ConstructorKind;
  let thisArgument;
  // 5. If kind is base, then
  if (kind === 'base') {
    // a. Let thisArgument be ? OrdinaryCreateFromConstructor(newTarget, "%Object.prototype%").
    thisArgument = Q(yield* OrdinaryCreateFromConstructor(newTarget, '%Object.prototype%'));
    // proposal-runtime-types: a placement allocation binds HERE, between the
    // instance being created and its fields being initialized, so that every
    // field write of the initialization and of the constructor body lands in
    // the buffer. See the pending placement in placement.mts.
    if (surroundingAgent.feature('runtime-types')) {
      TakePendingPlacement(thisArgument);
      AwaitDerivedFields(thisArgument, F, newTarget, fields);
    }
  }
  // 6. Let calleeContext be PrepareForOrdinaryCall(F, newTarget).
  const calleeContext = PrepareForOrdinaryCall(F, newTarget);
  if (fields && kind === 'derived') (calleeContext.LexicalEnvironment as FunctionEnvironmentRecord).ConstructionFields = fields;
  // 7. Assert: calleeContext is now the running execution context.
  Assert(surroundingAgent.runningExecutionContext === calleeContext);
  surroundingAgent.runningExecutionContext.callSite.constructCall = true;
  // 8. If kind is base, then
  if (kind === 'base') {
    // a. Perform OrdinaryCallBindThis(F, calleeContext, thisArgument).
    OrdinaryCallBindThis(F, calleeContext, thisArgument!);
    // b. Let initializeResult be InitializeInstanceElements(thisArgument, F).
    const initializeResult = yield* InitializeInstanceElements(thisArgument!, F);
    // c. If initializeResult is an abrupt completion, then
    if (initializeResult instanceof AbruptCompletion) {
      // i. Remove calleeContext from the execution context stack and restore callerContext as the running execution context.
      surroundingAgent.executionContextStack.pop(calleeContext);
      // ii. Return Completion(initializeResult).
      return Completion(initializeResult);
    }
  }
  // 9. Let constructorEnv be the LexicalEnvironment of calleeContext.
  const constructorEnv = calleeContext.LexicalEnvironment;
  // 10. Let result be OrdinaryCallEvaluateBody(F, argumentsList).
  // proposal-runtime-types: a class declaring more than one constructor chooses
  // which body runs, here.
  //
  // `OrdinaryCallEvaluateBody` takes the function as a PARAMETER, so the context
  // prepared from `F` above is kept - `this`, `new.target`, the private
  // environment, the field initializers - and only the body and its parameter
  // binding come from the chosen overload. Nothing readonly is swapped.
  //
  // The resolution is `resolveOverload`, the same operation an overloaded
  // FUNCTION call uses, over signatures `SignaturesOf` builds from each closure's
  // own annotations. The checker asks `resolveOverloadByTypes` - its type-based
  // sibling - of the same table, so both sides answer one question with one rule.
  let bodyFunction = selectedBody ?? F;
  let bodyArguments = argumentsList;
  const ctorOverloads = (F as { OverloadFunctions?: readonly Value[] }).OverloadFunctions;
  if (!selectedBody && surroundingAgent.feature('runtime-types') && ctorOverloads && ctorOverloads.length > 1) {
    const signatures = Q(yield* SignaturesOf(F as unknown as Value));
    const resolution = Q(yield* resolveOverloadChecked(signatures, argumentsList as readonly Value[], undefined, NamedCallItemsOf(argumentsList),
      undefined, { checkedView: CheckedNumberViewOf(argumentsList, F) }));
    if (resolution.Kind === 'none') {
      surroundingAgent.executionContextStack.pop(calleeContext);
      return Throw.TypeError('no overload of $1 matches these arguments', F);
    }
    if (resolution.Kind === 'ambiguous') {
      surroundingAgent.executionContextStack.pop(calleeContext);
      return Throw.TypeError('the call to $1 is ambiguous between overloads', F);
    }
    bodyFunction = resolution.Signature.Function as typeof F;
    if (resolution.Groups) bodyArguments = SelectedNamedArguments(bodyFunction as unknown as Value, resolution.Signature.Parameters, argumentsList, resolution.Groups);
  }
  const result = yield* OrdinaryCallEvaluateBody(bodyFunction, bodyArguments);
  // 11. Remove calleeContext from the execution context stack and restore callerContext as the running execution context.
  surroundingAgent.executionContextStack.pop(calleeContext);
  // 12. If result.[[Type]] is return, then
  if (result.Type === 'return') {
    // a. If Type(result.[[Value]]) is Object, return NormalCompletion(result.[[Value]]).
    if (result.Value instanceof ObjectValue) {
      return TransferTypeResultContext(result, NormalCompletion(result.Value));
    }
    // b. If kind is base, return NormalCompletion(thisArgument).
    if (kind === 'base') {
      Q(yield* maybeSealTypedInstance(F, newTarget, thisArgument!));
      return NormalCompletion(thisArgument!);
    }
    // c. If result.[[Value]] is not undefined, throw a TypeError exception.
    if (result.Value !== Value.undefined) {
      return Throw.TypeError('Return value $1 of a derived constructor is not an object or undefined', result.Value);
    }
  } else {
    Q(result);
  }
  // 14. Return ? constructorEnv.GetThisBinding().
  const thisBinding = Q((constructorEnv as FunctionEnvironmentRecord).GetThisBinding() as ObjectValue);
  Q(yield* maybeSealTypedInstance(F, newTarget, thisBinding));
  return thisBinding;
}

/**
 * #sec-typed-classes: "The constructor that declares the field must initialize it." Asked when
 * [[Construct]] of the class _F_ would return normally: a field _F_ declares that is still
 * uninitialized makes that a TypeError. A constructor of a subclass runs after this and is too late,
 * as it is for a `readonly` field, so every class answers for its own fields.
 */
export function RequireFieldsInitialized(F: object, O: ObjectValue) {
  const pending = (O as { UninitializedFields?: Map<unknown, UninitializedField> }).UninitializedFields;
  if (pending === undefined) {
    return undefined;
  }
  for (const [, field] of pending) {
    if (field.owner === F) {
      return Throw.TypeError('the constructor returned without assigning $1, whose type has no default', Value(field.display));
    }
  }
  if (pending.size === 0) {
    delete (O as { UninitializedFields?: unknown }).UninitializedFields;
  }
  return undefined;
}

/**
 * proposal-runtime-types (spec sec-typed-classes): seal the fully-constructed
 * instance of a class with a typed field. This runs only at the outermost
 * construct frame (F is newTarget), after every base and derived field has been
 * initialized, so a subclass may still append its own fields during super before
 * the whole instance is sealed once. The decision is the most-derived class's:
 * `newTarget.SealInstances` was set at class definition (typed field, not
 * `dynamic`). The instance is sealed (`SealTypedInstance`), so a field may be
 * written but a property may not be added, removed or redefined.
 */
function* maybeSealTypedInstance(F: FunctionObject, newTarget: FunctionObject | UndefinedValue, O: ObjectValue): PlainEvaluator<void> {
  Q(RequireFieldsInitialized(F, O));
  if (F !== newTarget) {
    return undefined;
  }
  if ((newTarget as { SealInstances?: boolean }).SealInstances) {
    Q(yield* SealTypedInstance(O));
  }
  return undefined;
}

/**
 * AL2 (spec sec-typed-storage): an instance of a class with a
 * typed field is sealed as `Object.seal` seals it, SetIntegrityLevel(_O_,
 * ~sealed~): it is made non-extensible and each own property non-configurable.
 * So `Object.isSealed` answers *true*, as the README's "As if Object.seal was
 * called on it" says, and no field can be made non-enumerable or redefined,
 * which would change what `Object.keys` and `JSON.stringify` see of one
 * instance of a fixed layout. A field stays writable. Every path that makes an
 * instance seals it here: construction, a literal fill, a default, a copy.
 */
export function* SealTypedInstance(O: ObjectValue): PlainEvaluator<void> {
  Q(yield* SetIntegrityLevel(O, 'sealed'));
  return undefined;
}

/** https://tc39.es/ecma262/#sec-functionallocate */
export function OrdinaryFunctionCreate(functionPrototype: ObjectValue, sourceText: string, ParameterList: ParseNode.FormalParameters, Body: Body, thisMode: 'lexical-this' | 'non-lexical-this', Scope: EnvironmentRecord, PrivateEnv: PrivateEnvironmentRecord | null) {
  // 1. Assert: Type(functionPrototype) is Object.
  Assert(functionPrototype instanceof ObjectValue);
  // 2. Let internalSlotsList be the internal slots listed in Table 33.
  const internalSlotsList = [
    'Environment',
    'PrivateEnvironment',
    'FormalParameters',
    'ECMAScriptCode',
    'ConstructorKind',
    'Realm',
    'ScriptOrModule',
    'ThisMode',
    'Strict',
    'HomeObject',
    'SourceText',
    surroundingAgent.feature('decorators') ? 'Elements' : 'Fields',
    surroundingAgent.feature('decorators') ? 'Initializers' : 'PrivateMethods',
    'ClassFieldInitializerName',
    'IsClassConstructor',
    'HostInitialName',
  ];
  // 3. Let F be ! OrdinaryObjectCreate(functionPrototype, internalSlotsList).
  const F = X(OrdinaryObjectCreate(functionPrototype, internalSlotsList)) as Mutable<ECMAScriptFunctionObject> & { TypeParameterFrame?: unknown };
  // proposal-runtime-types #sec-generics: a function created while a
  // specialization's bindings are in scope carries them, so its body sees the
  // same `W` the declaration did however much later it is called. This is the
  // one place every function shape passes through - a method, an accessor, a
  // field initializer, a static block, and the constructor alike.
  if (surroundingAgent.feature('runtime-types')) {
    const frame = currentTypeParameterFrame();
    if (frame !== undefined) {
      F.TypeParameterFrame = frame;
    }
  }
  // 4. Set F.[[Call]] to the definition specified in 10.2.1.
  F.Call = FunctionCallSlot;
  // 5. Set F.[[SourceText]] to sourceText.
  F.SourceText = sourceText;
  // 6. Set F.[[FormalParameters]] to ParameterList.
  F.FormalParameters = ParameterList;
  // 7. Set F.[[ECMAScriptCode]] to Body.
  F.ECMAScriptCode = Body;
  // 8. If the source text matching Body is strict mode code, let Strict be true; else let Strict be false.
  const Strict = isStrictModeCode(Body);
  // 9. Set F.[[Strict]] to Strict.
  F.Strict = Strict;
  // 10. If thisMode is lexical-this, set F.[[ThisMode]] to lexical.
  if (thisMode === 'lexical-this') {
    F.ThisMode = 'lexical';
  } else if (Strict) { // 11. Else if Strict is true, set F.[[ThisMode]] to strict.
    F.ThisMode = 'strict';
  } else { // 12. Else, set F.[[ThisMode]] to global.
    F.ThisMode = 'global';
  }
  // 13. Set F.[[IsClassConstructor]] to false.
  F.IsClassConstructor = Value.false;
  // 14. Set F.[[Environment]] to Scope.
  F.Environment = Scope;
  // 15. Set F.[[PrivateEnvironment]] to PrivateScope.
  F.PrivateEnvironment = PrivateEnv;
  // 16. Set F.[[ScriptOrModule]] to GetActiveScriptOrModule().
  F.ScriptOrModule = GetActiveScriptOrModule() as ScriptRecord | ModuleRecord;
  F.scriptId = getActiveScriptId();
  // 17. Set F.[[Realm]] to the current Realm Record.
  F.Realm = surroundingAgent.currentRealmRecord;
  // 18. Set F.[[HomeObject]] to undefined.
  F.HomeObject = Value.undefined;
  // 19. Set F.[[ClassFieldInitializerName]] to empty.
  F.ClassFieldInitializerName = undefined;
  if (surroundingAgent.feature('decorators')) {
    F.Initializers = [];
    F.Elements = [];
  } else {
    F.PrivateMethods = [];
    F.Fields = [];
  }
  // 20. Let len be the ExpectedArgumentCount of ParameterList.
  const len = ExpectedArgumentCount(ParameterList);
  // 21. Perform ! SetFunctionLength(F, len).
  X(SetFunctionLength(F, len));
  if (surroundingAgent.feature('runtime-types') && Body.parent
      && !(Body.parent as { TypeParameters?: ParseNode.TypeParameters }).TypeParameters?.TypeParameterList?.length) {
    const context = contextualTypeFor(Body.parent);
    const shape = context?.Kind === 'nominal' && context.Structure
      ? SubstituteTypeArguments(context.Structure, context.Declaration, context.Arguments) : context;
    if (shape?.Kind === 'function' && shape.Signatures.length === 1) {
      const parameters = shape.Signatures[0].TypeParameters;
      if (parameters?.length) AdoptTypeParameters(F, shape.Signatures[0]);
    }
  }
  // #sec-this-adoption: retain the contextual receiver contract at entry,
  // including calls through an erased alias or Function.prototype.call.
  if (surroundingAgent.feature('runtime-types') && thisMode !== 'lexical-this' && Body.parent) {
    const receiverType = AdoptedReceiverTypeOf(Body.parent);
    if (receiverType) adoptedReceiverTypes.set(F, substituteTypeParameters(receiverType, currentTypeParameterFrame() ?? new Map())!);
  }
  // 22. Return F.
  return F;
}

/** https://tc39.es/ecma262/#sec-makeconstructor */
export function MakeConstructor(F: Mutable<ECMAScriptFunctionObject> | BuiltinFunctionObject, writablePrototype?: BooleanValue, prototype?: ObjectValue): void {
  Assert(isECMAScriptFunctionObject(F) || F.Call === BuiltinFunctionCall);
  if (isECMAScriptFunctionObject(F)) {
    // Assert(!IsConstructor(F)); but not applying type assertion
    Assert(![IsConstructor(F)][0]);
    Assert(X(IsExtensible(F)) === Value.true && X(HasOwnProperty(F, Value('prototype'))) === Value.false);
    F.Construct = FunctionConstructSlot;
  }
  (F as Mutable<ECMAScriptFunctionObject>).ConstructorKind = 'base';
  if (writablePrototype === undefined) {
    writablePrototype = Value.true;
  }
  if (prototype === undefined) {
    prototype = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
    X(DefinePropertyOrThrow(prototype, Value('constructor'), Descriptor({
      Value: F,
      Writable: writablePrototype,
      Enumerable: Value.false,
      Configurable: Value.true,
    })));
  }
  X(DefinePropertyOrThrow(F, Value('prototype'), Descriptor({
    Value: prototype,
    Writable: writablePrototype,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
}

/** https://tc39.es/ecma262/#sec-makeclassconstructor */
export function MakeClassConstructor(F: Mutable<FunctionObject>): void {
  Assert(F.IsClassConstructor === Value.false);
  F.IsClassConstructor = Value.true;
}

/** https://tc39.es/ecma262/#sec-makemethod */
export function MakeMethod(F: Mutable<ECMAScriptFunctionObject>, homeObject: ObjectValue): void {
  Assert(isECMAScriptFunctionObject(F));
  Assert(homeObject instanceof ObjectValue);
  F.HomeObject = homeObject;
}

/** https://arai-a.github.io/ecma262-compare/snapshot.html?pr=2417#sec-definemethodproperty */
export function* DefineMethodProperty(homeObject: ObjectValue, methodDefinition: ClassElementDefinitionRecord, enumerable: boolean): PlainEvaluator<void> {
  // TODO(decorator): spec bug or our bug?
  // Assert(isOrdinaryObject(homeObject) && homeObject.Extensible === Value.true && [...homeObject.properties.values()].every((desc) => desc.Configurable === Value.true));
  Assert(methodDefinition.Kind === 'method' || methodDefinition.Kind === 'getter' || methodDefinition.Kind === 'setter' || methodDefinition.Kind === 'accessor');
  const key = methodDefinition.Key;
  if (!(key instanceof PrivateName)) {
    const desc: Mutable<DescriptorInit> = { Enumerable: Value(enumerable), Configurable: Value.true };
    if (methodDefinition.Kind === 'getter' || methodDefinition.Kind === 'accessor') {
      desc.Getter = methodDefinition.Get;
    }
    if (methodDefinition.Kind === 'setter' || methodDefinition.Kind === 'accessor') {
      desc.Setter = methodDefinition.Set;
    }
    if (methodDefinition.Kind === 'method') {
      desc.Value = methodDefinition.Value;
      desc.Writable = Value.true;
    }
    Q(yield* DefinePropertyOrThrow(homeObject, key, new Descriptor(desc)));
  }
}

/** https://tc39.es/ecma262/#sec-setfunctionname */
export function SetFunctionName(func: FunctionObject, name: PropertyKeyValue | PrivateName, prefix?: JSStringValue): void {
  Assert(X(IsExtensible(func)) === Value.true && X(HasOwnProperty(func, Value('name'))) === Value.false);
  if (name instanceof SymbolValue) {
    const description = name.Description;
    if (description === Value.undefined) {
      name = Value('');
    } else {
      name = Value(`[${(description as JSStringValue).stringValue()}]`);
    }
  } else if (name instanceof PrivateName) {
    name = name.Description;
  }
  if ('InitialName' in func) {
    func.InitialName = name;
  }

  // non-spec
  if ('HostInitialName' in func) {
    func.HostInitialName = name;
  }

  if (prefix !== undefined) {
    // a. Set name to the string-concatenation of prefix, the code unit 0x0020 (SPACE), and name.
    name = Value(`${prefix.stringValue()} ${name.stringValue()}`);
    if ('InitialName' in func) {
      // i. NOTE: The choice in the following step is made independently each time this Abstract Operation is invoked.
      // i. Set _func_.[[InitialName]] to an implementation-defined choice of either _name_ or _prefixedName_.
      func.InitialName = name;
    }
  }
  X(DefinePropertyOrThrow(func, Value('name'), Descriptor({
    Value: name,
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.true,
  })));
}

/** https://tc39.es/ecma262/#sec-setfunctionlength */
export function SetFunctionLength(F: FunctionObject, length: number): void {
  Assert(isNonNegativeInteger(length) || length === Infinity);
  // 1. Assert: F is an extensible object that does not have a "length" own property.
  Assert(X(IsExtensible(F)) === Value.true && X(HasOwnProperty(F, Value('length'))) === Value.false);
  // 2. Return ! DefinePropertyOrThrow(F, "length", PropertyDescriptor { [[Value]]: 𝔽(length), [[Writable]]: false, [[Enumerable]]: false, [[Configurable]]: true }).
  X(DefinePropertyOrThrow(F, Value('length'), Descriptor({
    Value: toNumberValue(length),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.true,
  })));
}

function BuiltinFunctionCall(this: BuiltinFunctionObject, thisArgument: Value, argumentsList: Arguments, caller?: SearchCaller): ValueEvaluator {
  return BuiltinCallOrConstruct(this, thisArgument, argumentsList, Value.undefined, caller);
}

function BuiltinFunctionConstruct(this: BuiltinFunctionObject, argumentsList: Arguments, newTarget: FunctionObject, fields?: ConstructionFields): ValueEvaluator<ObjectValue> {
  // Assert in the BuiltinCallOrConstruct
  return BuiltinCallOrConstruct(this, 'uninitialized', argumentsList, newTarget, undefined, fields) as ValueEvaluator<ObjectValue>;
}

const { apply } = Reflect;
/** https://tc39.es/ecma262/#sec-builtincallorconstruct */
function* BuiltinCallOrConstruct(F: BuiltinFunctionObject, thisArgument: Value | 'uninitialized', argumentsListInput: Arguments, newTarget: FunctionObject | UndefinedValue, searchCaller?: SearchCaller, fields?: ConstructionFields): ValueEvaluator {
  if (forbiddenNative(F, thisArgument, argumentsListInput)) return refused();
  let argumentsList = argumentsListInput;
  // A context handed to a built-in is consumed and dropped, so a user function
  // the built-in calls in turn (`arr.map(f)`) does not read the position of
  // the built-in's call as its own. The one built-in that IS the consumer is
  // a class's default constructor (ClassDefinitionEvaluation's closure), whose
  // construction of a generic class takes it; that keeps it.
  if (surroundingAgent.feature('runtime-types')) {
    const caller = surroundingAgent.runningExecutionContext;
    mutationBarrier(caller);
    if (caller?.nestedCalls !== undefined && !IsDefaultArraySpeciesFunction(F.Realm, F)) caller.nestedCalls += 1;
    const handed = TakePendingCalleeContext();
    if (thisArgument === 'uninitialized' && (F as { IsClassConstructor?: unknown }).IsClassConstructor === Value.true) {
      SetPendingCalleeContext(handed);
    } else {
      // A built-in that IS a position's consumer - the overload dispatcher,
      // which selects by the call's contextual type - reads it from the body
      // slot at its entry, as an ECMAScript function's body does; any other
      // built-in leaves it there and the next function entry overwrites it.
      SetBodyContext(handed);
    }
  }
  const calleeContext = new ExecutionContext();
  calleeContext.Function = F;
  calleeContext.CalledFromCheckedCode = searchCaller === 'checked' || searchCaller === 'tested';
  const calleeRealm = F.Realm;
  calleeContext.Realm = calleeRealm;
  calleeContext.ScriptOrModule = Value.null;
  // The dispatcher of an overload set enters the function that it chooses for the same call.
  if (!(F as { OverloadFunctions?: unknown }).OverloadFunctions) LeaveCallee();
  StartTypeFrames(calleeContext);
  surroundingAgent.executionContextStack.push(calleeContext);

  // proposal-runtime-types #annex-evaluable-fragment, the library half: "A
  // built-in is within the fragment when its result is determined by its
  // arguments ... and it depends on no host or ambient state." Checked on the
  // FUNCTION rather than on the call syntax, so a binding holding `Math.random`
  // and a computed member access reach the same refusal as the plain spelling.
  // Outside a fragment evaluation this is a depth test that returns at once.
  if (IsExcludedFromFragment(F)) {
    surroundingAgent.executionContextStack.pop(calleeContext);
    return FragmentExclusionError(F);
  }

  const isNew = thisArgument === 'uninitialized';
  const thisValue = thisArgument === 'uninitialized' ? Value.undefined : thisArgument;
  // Perform any necessary implementation-defined initialization of calleeContext.
  surroundingAgent.runningExecutionContext.callSite.constructCall = isNew;
  const functionCallContext: FunctionCallContext = {
    searchCaller,
    fields,
    thisValue,
    NewTarget: newTarget,
  };
  // proposal-runtime-types (references extension): a built-in function has no
  // `ref` parameters unless it says so, so every one of its parameters consumes
  // a value and a ref argument decays at this boundary.
  //
  // #sec-atomics-reference-arguments needs the exception: `Atomics.add(ref a, v)`
  // has to reach the operation as a Reference Record, since operating on the
  // BINDING is the whole point and its value would be a copy. A built-in declares
  // the positions it takes by reference in RefParameterIndices, and those do not
  // decay. Everything else is unchanged, including the reflective call paths -
  // `f.call(null, ref x)` still decays here, %Function.prototype.call% declaring
  // no such position. This is also what makes the
  // reflective call paths decay channels: `f.call(null, ref x)` decays HERE,
  // on entry to %Function.prototype.call%, so the list it forwards to its
  // target carries values, and `bind` stores values in [[BoundArguments]]
  // rather than references.
  // A specialization wrapper, overload dispatcher or default derived
  // constructor leaves distribution and reference handling to the callee.
  const forwardsResult = SpecializedFunctionSignatureOf(F) !== undefined
    || (F as { OverloadFunctions?: readonly Value[] }).OverloadFunctions !== undefined;
  const forwardsArguments = forwardsResult || (isNew && IsDefaultDerivedConstructor(F));
  let decayed: Value[] | null = null;
  for (let i = 0; i < argumentsList.length; i += 1) {
    const arg = argumentsList[i]!;
    if (arg instanceof ReferenceValue && !forwardsArguments && !(F as { RefParameterIndices?: readonly number[] }).RefParameterIndices?.includes(i)) {
      if (decayed === null) {
        decayed = [...argumentsList] as Value[];
      }
      // A later argument can have invalidated this location. Restore the
      // caller even when no native body is entered.
      const read = EnsureCompletion(yield* DecayReferenceValue(arg));
      if (read.Type !== 'normal') {
        surroundingAgent.executionContextStack.pop(calleeContext);
        return read;
      }
      decayed[i] = read.Value;
    }
  }
  if (decayed !== null) {
    ForwardArgumentResults(argumentsList, decayed, 0);
    argumentsList = decayed as Arguments;
  }
  if (F.Async) {
    const promiseCapability = X(NewPromiseCapability(surroundingAgent.intrinsic('%Promise%')));
    const resultClosure = function* asyncFunctionPrologue() {
      let result = apply(F.nativeFunction, F, [argumentsList, functionCallContext]);
      if (isEvaluator(result)) {
        result = yield* result;
      }
      return ReturnCompletion(Q(result) || Value.undefined);
    };
    yield* AsyncFunctionStart(promiseCapability, resultClosure);
    surroundingAgent.executionContextStack.pop(calleeContext);
    return NormalCompletion(promiseCapability.Promise);
  } else {
    let result = apply(F.nativeFunction, F, [argumentsList, functionCallContext]);
    if (isEvaluator(result)) {
      result = yield* result;
    }
    if (result instanceof Completion) {
      Assert(result instanceof NormalCompletion || result instanceof ThrowCompletion);
    }

    surroundingAgent.executionContextStack.pop(calleeContext);
    const completion = EnsureCompletion(result || Value.undefined);
    endMutation(calleeContext, completion.Type === 'normal');
    if (completion.Type !== 'normal') return completion;
    if (isNew) Assert(completion.Value instanceof ObjectValue);
    const returned = NormalCompletion(completion.Value || Value.undefined);
    // Dispatch/specialization wrappers forward the selected invocation's
    // checked result. The built-in call frame is not another value boundary.
    if (forwardsResult || SelectionOfValue(F) !== undefined) return TransferResultDependency(completion, returned);
    // Reflect.construct publishes a checked result only for direct
    // construction. Preserve its admission through the native return frame.
    if (F.nativeFunction === Reflect_construct) return TransferResultDependency(completion, returned, false);
    // A genuine call adapter returns the target's checked constructor view.
    // This result grants no reference permission and carries no fresh literal.
    if (F.nativeFunction === FunctionProto_call || F.nativeFunction === FunctionProto_apply || F.nativeFunction === Reflect_apply) {
      ForwardConstructView(completion, returned);
    }
    TransferTypeResultContext(completion, returned);
    return returned;
  }
}

/** https://tc39.es/ecma262/#sec-createbuiltinfunction */
export function CreateBuiltinFunction(behaviour: NativeSteps, length: number, name: string | PropertyKeyValue | PrivateName, additionalInternalSlotsList: readonly string[], realm?: Realm, prototype?: ObjectValue | NullValue, prefix?: JSStringValue, async = false): BuiltinFunctionObject {
  if (typeof name === 'string') {
    name = Value(name);
  }
  // 1. Assert: steps is either a set of algorithm steps or other definition of a function's behaviour provided in this specification.
  Assert(typeof behaviour === 'function');
  // 2. If realm is not present, set realm to the current Realm Record.
  if (realm === undefined) {
    realm = surroundingAgent.currentRealmRecord;
  }
  // 3. Assert: realm is a Realm Record.
  Assert(realm instanceof Realm);
  // 4. If prototype is not present, set prototype to realm.[[Intrinsics]].[[%Function.prototype%]].
  if (prototype === undefined) {
    prototype = realm.Intrinsics['%Function.prototype%'];
  }
  // 5. Let func be a new built-in function object that when called performs the action described by steps. The new function object has internal slots whose names are the elements of internalSlotsList.
  const func = X(MakeBasicObject(['Prototype', 'Extensible', 'Realm', 'ScriptOrModule', 'InitialName', 'IsClassConstructor'].concat(additionalInternalSlotsList))) as Mutable<BuiltinFunctionObject>;
  func.Call = BuiltinFunctionCall;
  if (behaviour.isConstructor) {
    func.Construct = BuiltinFunctionConstruct;
  }
  func.nativeFunction = behaviour;
  func.Async = async;
  // 6. Set func.[[Realm]] to realm.
  func.Realm = realm;
  // 7. Set func.[[Prototype]] to prototype.
  func.Prototype = prototype;
  // 8. Set func.[[Extensible]] to true.
  func.Extensible = Value.true;
  // 10. Set func.[[InitialName]] to null.
  func.InitialName = Value.null;
  // https://github.com/tc39/ecma262/pull/3212/
  func.IsClassConstructor = Value.false;
  // 11. Perform ! SetFunctionLength(func, length).
  X(SetFunctionLength(func, length));
  // 12. If prefix is not present, then
  if (prefix === undefined) {
    // a. Perform ! SetFunctionName(func, name).
    X(SetFunctionName(func, name));
  } else { // 13. Else
    // a. Perform ! SetFunctionName(func, name, prefix).
    X(SetFunctionName(func, name, prefix));
  }
  // 13. Return func.
  return func;
}

/** This is a helper function to define non-spec host functions. */
CreateBuiltinFunction.from = (steps: CanBeNativeSteps, name = steps.name, async = false) => CreateBuiltinFunction(Reflect.apply.bind(null, steps, null), steps.length, name, [], surroundingAgent.currentRealmRecord, undefined, undefined, async);

export function markBuiltinFunctionAsConstructor(steps: NativeSteps) {
  steps.isConstructor = true;
  return steps;
}

/** https://tc39.es/ecma262/#sec-preparefortailcall */
export function PrepareForTailCall() {
  // 1. Let leafContext be the running execution context.
  const leafContext = surroundingAgent.runningExecutionContext;
  // 2. Suspend leafContext.
  // 3. Pop leafContext from the execution context stack. The execution context now on the top of the stack becomes the running execution context.
  surroundingAgent.executionContextStack.pop(leafContext);
  // 4. Assert: leafContext has no further use. It will never be activated as the running execution context.
  leafContext.poppedForTailCall = true;
}

/** https://tc39.es/proposal-shadowrealm/#sec-copynameandlength */
export function* CopyNameAndLength(F: FunctionObject, Target: FunctionObject, prefix?: string, argCount = 0): PlainEvaluator {
  let L = 0;
  const targetHasLength = Q(yield* HasOwnProperty(Target, Value('length')));
  if (targetHasLength === Value.true) {
    const targetLen = Q(yield* Get(Target, Value('length')));
    if (targetLen instanceof NumberValue) {
      if (R(targetLen) === Infinity) {
        L = Infinity;
      } else if (R(targetLen) === -Infinity) {
        L = 0;
      } else {
        const targetLenAsInt = X(ToIntegerOrInfinity(targetLen));
        Assert(Number.isFinite(targetLenAsInt));
        L = Math.max(targetLenAsInt - argCount, 0);
      }
    }
  }
  SetFunctionLength(F, L);
  let targetName = Q(yield* Get(Target, Value('name')));
  if (!(targetName instanceof JSStringValue)) {
    targetName = Value('');
  }
  if (prefix !== undefined) {
    SetFunctionName(F, targetName, Value(prefix));
  } else {
    SetFunctionName(F, targetName);
  }
}

/** NON-SPEC */
export function IntrinsicsFunctionToString(F: FunctionObject) {
  return X(FunctionProto_toString([], { thisValue: F, NewTarget: Value.undefined })).stringValue();
}

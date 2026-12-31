import { validIndexDomain } from '../type-system/literal-fit.mts';
import { BuilderOperand, PendingBuilderType, type BuilderEdges } from '../type-system/recursive-builders.mts';
import { MetadataEntries } from '../type-system/metadata-keys.mts';
import { registerIntrinsicEffectOrigins } from '../type-system/intrinsic-effect-origin.mts';
import { ResolveConstructorOperand, SelectedDeclarationOf } from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import { JSStringValue, ObjectValue, ReferenceRunValue, ReferenceValue, Value, type Arguments } from '../value.mts';
import { NormalCompletion, Q } from '../completion.mts';
import {
  IsDecorationContextOpen, DeclareInverse } from '../abstract-ops/runtime-types.mts';
import { type ClassLayout, IsValueType } from '../type-system/layout.mts';
import { CopyValueClassInstance } from '../abstract-ops/testing-comparison.mts';
import { TupleDefaultPlacementError } from '../type-system/tuple-storage.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { ValueCompletion } from '../completion.mts';
import { GetTypeObject, isTypeObject, TypeObjectOfDenotation, type TypeObject } from '../type-system/intern.mts';
import { matchTypeStructurally, HasSlotInsideApplication } from '../type-system/relations.mts';
import { CaseGroupMembers, SelectionOfValue } from '../abstract-ops/callable-selection.mts';
import { SpecializationPatternsOf } from '../type-system/specialization-patterns.mts';
import { CheckedConvertValue, ConvertValue, SnapshotMetadataValue, CheckMetadataRecord, MetadataAsObject } from '../abstract-ops/runtime-types.mts';
import { MetadataSubtypeJudgment } from '../type-system/check-pass.mts';
import type { DeferredMetadataCheck } from '../type-system/check.mts';
import { MemberDeclarationOf } from '../runtime-semantics/ClassDefinitionEvaluation.mts';
import { RegisterReflectionContexts } from '../type-system/reflection-contexts.mts';
import { operationBody, constructResult, makePrimitive, type FunctionRecord, type OperationSlots, type MetadataRecord, propertyKeyValue, parameter, type ParameterRecord, type NarrowingRecord, displayType } from '../type-system/records.mts';
import { RuntimeTypeOf } from '../type-system/runtime.mts';
import { invalidTupleRest } from '../type-system/tuple-rests.mts';
import { bindLibraryTypeArguments, libraryTypeParameters } from '../type-system/library-type-arguments.mts';
import { IsAssignable, SameTypeStructural } from '../type-system/relations.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import type {
  IndexSignatureRecord, PropertyTypeRecord, SignatureRecord, TupleElementRecord, TypeRecord,
} from '../type-system/records.mts';
import { builtinTypeRecord, libraryTypeRecord, type TypeParameterRecord } from '../type-system/records.mts';
import { bindIntrinsicArguments, intrinsicParameters } from '../type-system/intrinsic-generics.mts';
import { finishFamilyPattern, type FamilyPatternRecord } from '../type-system/family-patterns.mts';
import { SameValue } from '../abstract-ops/testing-comparison.mts';
import { familyOfRecord } from './TypePrototype.mts';
import { bootstrapPrototype } from './bootstrap.mts';
import {
  Call,
  Construct,
  CreateArrayFromList,
  CreateListFromArrayLike,
  Descriptor,
  EnsureCompletion,
  ForgetAwaitedFields,
  FromPropertyDescriptor,
  CreateDataProperty,
  Get,
  IsCallable,
  IsConstructor,
  LengthOfArrayLike,
  ToString,
  PrepareForTailCall,
  OrdinaryObjectCreate,
  R,
  Realm,
  Throw,
  ToNumber,
  ToPropertyDescriptor,
  ToPropertyKey,
  X,
  type FunctionObject,
  surroundingAgent,
} from '#self';
import { CallArgumentItems } from '../abstract-ops/named-call.mts';
import { ArgumentResultOf, ConstructViewOfResult } from '../type-system/result-dependencies.mts';
import { BindConstructView, CheckConstructResult, ConstructGroupsInFrame } from '../runtime-semantics/ConstructView.mts';

/** https://tc39.es/ecma262/#sec-reflect.apply */
export function* Reflect_apply(inputs: Arguments) {
  const [target = Value.undefined, thisArgument = Value.undefined, argumentsList = Value.undefined] = inputs;
  // 1. If IsCallable(target) is false, throw a TypeError exception.
  if (!IsCallable(target)) {
    return Throw.TypeError('$1 is not a function', target);
  }
  // 2. Let args be ? CreateListFromArrayLike(argumentsList).
  const args = Q(yield* CreateListFromArrayLike(argumentsList, 'arguments', ArgumentResultOf(inputs, 2)));
  // 3. Perform PrepareForTailCall().
  PrepareForTailCall();
  // 4. Return ? Call(target, thisArgument, args).
  return yield* Call(target, thisArgument, args);
}

/** https://tc39.es/ecma262/#sec-reflect.construct */
export function* Reflect_construct(inputs: Arguments) {
  let [target = Value.undefined, argumentsList = Value.undefined, newTarget] = inputs;
  const view = surroundingAgent.feature('runtime-types') ? ConstructGroupsInFrame(ConstructViewOfResult(ArgumentResultOf(inputs, 0))) : undefined;
  if (surroundingAgent.feature('runtime-types')) target = Q(yield* ResolveConstructorOperand(target));
  // 1. If IsConstructor(target) is false, throw a TypeError exception.
  if (!IsConstructor(target)) {
    return Throw.TypeError('$1 is not a constructor', target);
  }
  // 2. If newTarget is not present, set newTarget to target.
  if (newTarget === undefined) {
    newTarget = target;
  } else {
    if (surroundingAgent.feature('runtime-types')) newTarget = Q(yield* ResolveConstructorOperand(newTarget));
    if (!IsConstructor(newTarget)) return Throw.TypeError('$1 is not a constructor', newTarget);
  }
  // 4. Let args be ? CreateListFromArrayLike(argumentsList).
  const args = Q(yield* CreateListFromArrayLike(argumentsList, 'arguments', ArgumentResultOf(inputs, 1)));
  // 5. Return ? Construct(target, args, newTarget).
  if (!view) {
    // The completion keeps what the construction says of its result.
    const constructed = EnsureCompletion(yield* Construct(target, args, newTarget as FunctionObject));
    if (constructed.Type === 'normal' && target !== newTarget) ForgetAwaitedFields(constructed.Value);
    return constructed;
  }
  const contract = Q(yield* BindConstructView(view, target, CallArgumentItems(args)));
  const result = Q(yield* Construct(target, contract.args, newTarget as FunctionObject));
  if (target === newTarget) return yield* CheckConstructResult(NormalCompletion(result), contract.result);
  ForgetAwaitedFields(result);
  return result;
}

/** https://tc39.es/ecma262/#sec-reflect.defineproperty */
function* Reflect_defineProperty([target = Value.undefined, propertyKey = Value.undefined, attributes = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Let key be ? ToPropertyKey(propertyKey).
  const key = Q(yield* ToPropertyKey(propertyKey));
  // 3. Let desc be ? ToPropertyDescriptor(attributes).
  const desc = Q(yield* ToPropertyDescriptor(attributes));
  // 4. Return ? target.[[DefineOwnProperty]](key, desc).
  return Q(yield* target.DefineOwnProperty(key, desc));
}

/** https://tc39.es/ecma262/#sec-reflect.deleteproperty */
function* Reflect_deleteProperty([target = Value.undefined, propertyKey = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Let key be ? ToPropertyKey(propertyKey).
  const key = Q(yield* ToPropertyKey(propertyKey));
  // 3. Return ? target.[[Delete]](key).
  return Q(yield* target.Delete(key));
}

/** https://tc39.es/ecma262/#sec-reflect.get */
function* Reflect_get([target = Value.undefined, propertyKey = Value.undefined, receiver]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Let key be ? ToPropertyKey(propertyKey).
  const key = Q(yield* ToPropertyKey(propertyKey));
  // 3. If receiver is not present, then
  if (receiver === undefined) {
    // a. Set receiver to target.
    receiver = target;
  }
  // 4. Return ? target.[[Get]](key, receiver).
  return Q(yield* target.Get(key, receiver));
}

/** https://tc39.es/ecma262/#sec-reflect.getownpropertydescriptor */
function* Reflect_getOwnPropertyDescriptor([target = Value.undefined, propertyKey = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Let key be ? ToPropertyKey(propertyKey).
  const key = Q(yield* ToPropertyKey(propertyKey));
  // 3. Let desc be ? target.[[GetOwnProperty]](key).
  const desc = Q(yield* target.GetOwnProperty(key));
  // 4. Return FromPropertyDescriptor(desc).
  return FromPropertyDescriptor(desc);
}

/** https://tc39.es/ecma262/#sec-reflect.getprototypeof */
function* Reflect_getPrototypeOf([target = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Return ? target.[[GetPrototypeOf]]().
  return Q(yield* target.GetPrototypeOf());
}

/** https://tc39.es/ecma262/#sec-reflect.has */
function* Reflect_has([target = Value.undefined, propertyKey = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Let key be ? ToPropertyKey(propertyKey).
  const key = Q(yield* ToPropertyKey(propertyKey));
  // 3. Return ? target.[[HasProperty]](key).
  return Q(yield* target.HasProperty(key));
}

/** https://tc39.es/ecma262/#sec-reflect.isextensible */
function* Reflect_isExtensible([target = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Return ? target.[[IsExtensible]]().
  return Q(yield* target.IsExtensible());
}

/** https://tc39.es/ecma262/#sec-reflect.ownkeys */
function* Reflect_ownKeys([target = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Let keys be ? target.[[OwnPropertyKeys]]().
  const keys = Q(yield* target.OwnPropertyKeys());
  // 3. Return CreateArrayFromList(keys).
  return CreateArrayFromList(keys);
}

/** https://tc39.es/ecma262/#sec-reflect.preventextensions */
function* Reflect_preventExtensions([target = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Return ? target.[[PreventExtensions]]().
  return Q(yield* target.PreventExtensions());
}

/** https://tc39.es/ecma262/#sec-reflect.set */
function* Reflect_set([target = Value.undefined, propertyKey = Value.undefined, V = Value.undefined, receiver]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. Let key be ? ToPropertyKey(propertyKey).
  const key = Q(yield* ToPropertyKey(propertyKey));
  // 3. If receiver is not present, then
  if (receiver === undefined) {
    receiver = target;
  }
  // 4. Return ? target.[[Set]](key, V, receiver).
  return Q(yield* target.Set(key, V, receiver));
}

/** https://tc39.es/ecma262/#sec-reflect.setprototypeof */
function* Reflect_setPrototypeOf([target = Value.undefined, proto = Value.undefined]: Arguments) {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', target);
  }
  // 2. If Type(proto) is not Object and proto is not null, throw a TypeError exception.
  if (!(proto instanceof ObjectValue) && proto !== Value.null) {
    return Throw.TypeError('Object prototype must be an object or null');
  }
  // 3. Return ? target.[[SetPrototypeOf]](proto).
  return Q(yield* target.SetPrototypeOf(proto));
}

/** https://sirisian.github.io/proposal-runtime-types/#sec-reflect-typeof */
/**
 * `Reflect.declareInverse(context, inverse)` - the primitive the
 * kit's `inverse` decorator calls. It accepts only a LIVE `Reflect.Function`
 * decoration context (open while its decorator runs), records the inverse on
 * the decorated function, and mirrors it into the function's metadata as
 * `inverse` for reflection. Called anywhere else it is refused, which is what
 * makes it a declaration-site fact and not a registry.
 */
function* Reflect_declareInverse([context = Value.undefined, inverse = Value.undefined]: Arguments): ValueEvaluator {
  if (!IsDecorationContextOpen(context)) {
    return Throw.TypeError('$1', Value('Reflect.declareInverse accepts only the decoration context of the declaration being decorated'));
  }
  if (!IsCallable(inverse)) {
    return Throw.TypeError('$1 is not a function', inverse);
  }
  // The context's `type` is the function's Type Object; the engine-created
  // object that identifies the decorated FUNCTION is its metadata object, which
  // `MetadataObjectFor(fn)` returns again at inference time. The slot keys on
  // it; the `inverse` property written on it is the reflection mirror only.
  const metadata = Q(yield* Get(context as ObjectValue, Value('metadata')));
  if (!(metadata instanceof ObjectValue)) {
    return Throw.TypeError('$1', Value('an inverse is declared on a function'));
  }
  DeclareInverse(metadata, inverse);
  X(CreateDataProperty(metadata, Value('inverse'), inverse));
  return Value.undefined;
}

/**
 * `Reflect.inferSlot(name)` - #sec-structural-matching: "returns a fresh slot, a
 * Type Object standing for a position a match is to bind."
 *
 * A slot is a ~parameter~ record, which is what the unification walk already
 * binds, so a slot and a generic signature's parameter are one thing rather than
 * two that behave alike. Interned by name, so a slot used twice in one pattern
 * IS one slot - "a slot occurring twice binds once and must bind alike".
 */
function* Reflect_inferSlot([name = Value.undefined]: Arguments): ValueEvaluator {
  const key = Q(yield* ToString(name));
  return GetTypeObject({ Kind: 'parameter', Name: key.stringValue() } as never);
}

/**
 * `Reflect.matchType(pattern, subject)` - one-sided structural unification:
 * "where every slot in _pattern_ can be bound consistently so that the pattern
 * becomes _subject_, it returns an object mapping each slot's name to the Type
 * Object bound there, and otherwise it returns *null*."
 *
 * A constraint on a binding is not expressed here: "A constraint on a binding is
 * an ordinary check of the result afterwards, so `Reflect.isAssignable` supplies
 * what an `infer S extends string` says."
 */
function* Reflect_matchType([pattern = Value.undefined, subject = Value.undefined]: Arguments): ValueEvaluator {
  const patternType = TypeObjectOfDenotation(pattern);
  if (patternType === undefined) return Throw.TypeError('$1 is not a type', pattern);
  const subjectType = TypeObjectOfDenotation(subject);
  if (subjectType === undefined) return Throw.TypeError('$1 is not a type', subject);
  const patternRecord = patternType.TypeRecord;
  const subjectRecord = subjectType.TypeRecord;
  if (HasSlotInsideApplication(patternRecord)) {
    return Throw.TypeError('$1', Value('a slot inside a deferred application cannot be matched, because no operation inverts a builder'));
  }
  const bindings = new Map();
  if (!matchTypeStructurally(patternRecord, subjectRecord, bindings)) {
    return Value.null;
  }
  const result = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
  for (const [slot, bound] of bindings) {
    const named = slot as unknown as { Name?: string };
    if (typeof named.Name !== 'string') {
      continue;
    }
    X(CreateDataProperty(result, Value(named.Name), GetTypeObject(bound as never)));
  }
  return result;
}

function* Reflect_typeOf([value = Value.undefined]: Arguments) {
  if (BuilderOperand(value)) return Throw.TypeError('the recursive type is not complete');
  // proposal-runtime-types #sec-runtimetypeof: "If _value_ is callable and has
  // declared signatures, return the ~function~ Type Record whose [[Signatures]]
  // are those signatures."
  //
  // A callable reached the object step and reported an ~object~ Type Record, so
  // `Reflect.typeOf(f)` was unrelated to the function type `f is F` already
  // answered true for - two mechanisms disagreeing about one value. The step is
  // taken here rather than in RuntimeTypeOf because deriving a signature
  // resolves parameter annotations, which needs an evaluator, and RuntimeTypeOf
  // is synchronous; every other caller of it ranks types that are already built.
  //
  // A callable that declares NO signature falls through unchanged: an
  // unannotated declaration stays unannotated, and synthesising all-`any`
  // parameters would be inference the program did not ask for.
  // The callable branch below runs BEFORE
  // `RuntimeTypeOf`, which hoists #sec-runtimetypeof's step 10 above steps 5-9.
  // That was harmless only while the `declared` filter below meant the branch
  // almost never fired; removing the filter exposed it, and three tests caught
  // it - an enum's names through `keyof Reflect.typeOf`, an enum member claimed
  // from elsewhere, and `keyof` of a keyless type.
  //
  // The engine's `IsCallable` is true for values the JS-visible `typeof` calls
  // objects: a TYPE OBJECT has [[Call]] because calling it is the construction
  // boundary (`UserId(7)`), and an ENUM OBJECT has one too. Both have EARLIER,
  // more specific steps - step 5 reports `type` for a Type Object, step 7
  // reports a value's [[RuntimeType]], which is how an enum member reports its
  // enum - and those must win.
  //
  // So the branch is gated on `RuntimeTypeOf` having reached its LAST step: it
  // substitutes a function type only where the answer would otherwise have been
  // the fall-through ~object~ Type Record. That is exactly the position step 10
  // occupies in the clause, and it restores the order without moving the
  // signature derivation, which needs an evaluator and cannot live in the
  // synchronous `RuntimeTypeOf`.
  // A TYPE OBJECT is callable and is not a function: calling it is a conversion,
  // `uint8(v)`. `typeof` already draws exactly this line and says why - "a Type
  // Object is `object` even though it is callable" - and the callable branch
  // needs the same exclusion, because an ENUM OBJECT is a Type Object too. An
  // enum reports its enumerator names as an object type, which is what
  // `keyof Reflect.typeOf(C)` reads, and a function type has no properties to
  // read. The `declared` filter was silently doing this job as well; removing
  // it made the second job visible.
  // proposal-runtime-types #sec-runtimetypeof, the callable step: a callable
  // that is not a Type Object (a CLASS type object included - the one that is
  // also a function) reports its declared signatures, with a class
  // constructor's return being the class and a signature whose return was not
  // written reporting the return the checker published. That construction
  // lived here, for the top level alone; it is RuntimeTypeOf's now
  // (SignatureTypeOf), so a callable inside a structure
  // reports the same signature it reports alone.
  // proposal-runtime-types: the interned Type Object of the value's run-time type.
  return GetTypeObject(RuntimeTypeOf(value));
}

/**
 * Is _record_ the canonical `[[Metadata]]` form - a plain record whose
 * containers are plain records and whose leaves are engine `Value`s?
 *
 * Cheap, and it names the invariant that
 * three findings violated in turn at three different depths.
 */
function isCanonicalMetadata(record: unknown): boolean {
  if (record === null || typeof record !== 'object' || record instanceof ObjectValue) {
    return false;
  }
  return MetadataEntries(record).map(([, value]) => value).every(
    // A PRIMITIVE is a leaf too. The markers this form carries for a pattern and
    // a range - `{ __pattern: true, source, flags }` and `{ __range: true, ... }`
    // - hold JS primitives, because that is what `metadataValueFromType` and
    // `SnapshotMetadataValue` both build. Requiring every leaf to be a `Value`
    // refused them, so a metadata value that had been through the canonical
    // producer failed the check meant to catch values that had NOT.
    //
    // What the check is for is unchanged: "a container left as an `ObjectValue`
    // fails here rather than surviving to make `makeType(getReflection(T)) === T`
    // false much later", and an ObjectValue is still refused.
    (v) => v instanceof Value || (v !== null && typeof v === 'object' ? isCanonicalMetadata(v) : true),
  );
}

/**
 * proposal-runtime-types #sec-reflect-maketype: read a reflection-node object as
 * a description and produce the Type Record it describes. A Type Object anywhere
 * within the node contributes its [[TypeRecord]]; every node property that
 * denotes a type holds a Type Object, so this recurses by reading that object's
 * record. Canonicalization and interning happen at GetTypeObject in the caller,
 * so structurally equal descriptions produce the same Type Object (the round
 * trip makeType(getReflection(T)) === T).
 */
// Declaration context retains deferred constraints/defaults without turning
// them into concrete types. It is an opaque, per-description capability.
const reflectedFamilyDefaults = new WeakMap<ObjectValue, TypeRecord>();
const reflectedParameterContexts = new WeakMap<ObjectValue, TypeParameterRecord>();
const reflectedConstructContracts = new WeakMap<ObjectValue, SignatureRecord>();

function reflectionRecord(fields: Record<string, Value>, realm = surroundingAgent.currentRealmRecord): ObjectValue {
  const result = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
  for (const [name, value] of Object.entries(fields)) {
    X(CreateDataProperty(result, Value(name), value));
  }
  return result;
}

function familyPatternNode(pattern: FamilyPatternRecord, realm: Realm): ObjectValue {
  const entry = (argument: TypeRecord | number): Value => {
    if (typeof argument !== 'number' && argument.Kind === 'deferred' && argument.DefaultNode) {
      const context = reflectionRecord({}, realm);
      reflectedFamilyDefaults.set(context, argument);
      return reflectionRecord({ kind: Value('declaration-default'), context }, realm);
    }
    if (typeof argument === 'number') return reflectionRecord({ kind: Value('fixed'), value: Value(argument) }, realm);
    if (argument.Kind === 'parameter' && pattern.Wildcards.includes(argument.Name)) {
      return reflectionRecord({ kind: Value('wildcard'), index: Value(pattern.Wildcards.indexOf(argument.Name)) }, realm);
    }
    if ((argument.Kind === 'primitive' || argument.Kind === 'nominal') && argument.Arguments.length > 0) {
      const head = argument.Kind === 'primitive' ? Value(argument.Name)
        : argument.LibraryName ? Value(argument.LibraryName) : GetTypeObject({ ...argument, Arguments: [] }, realm);
      return reflectionRecord({ kind: Value('application'), head, arguments: CreateArrayFromList(argument.Arguments.map(entry)) }, realm);
    }
    return reflectionRecord({ kind: Value('fixed'), type: GetTypeObject(argument, realm) }, realm);
  };
  return reflectionRecord({ kind: Value('family-pattern'), application: entry(pattern.Template) }, realm);
}

function* readFamilyPattern(node: ObjectValue): PlainEvaluator<TypeRecord> {
  const holes = new Set<number>();
  const entry = function* (value: Value): PlainEvaluator<TypeRecord | number> {
    if (!(value instanceof ObjectValue)) return Throw.TypeError('$1', Value('a family-pattern argument must be a description'));
    const kind = Q(yield* Get(value, Value('kind')));
    const tag = kind instanceof JSStringValue ? kind.stringValue() : '';
    if (tag === 'declaration-default') {
      const context = Q(yield* Get(value, Value('context')));
      const record = context instanceof ObjectValue && reflectedFamilyDefaults.get(context);
      if (!record) return Throw.TypeError('$1', Value('a declaration default requires its reflected declaration context'));
      return record;
    }
    if (tag === 'wildcard') {
      const index = R(Q(yield* ToNumber(Q(yield* Get(value, Value('index'))))));
      if (!Number.isSafeInteger(index) || index < 0) return Throw.TypeError('$1', Value('a wildcard index must be a nonnegative integer'));
      holes.add(index);
      return { Kind: 'parameter', Name: `#family${index}` };
    }
    if (tag === 'fixed') {
      const type = Q(yield* Get(value, Value('type')));
      if (type !== Value.undefined) {
        return Q(yield* nodeToTypeRecord(type));
      }
      return R(Q(yield* ToNumber(Q(yield* Get(value, Value('value'))))));
    }
    if (tag !== 'application') return Throw.TypeError('$1', Value('unknown family-pattern argument kind'));
    const head = Q(yield* Get(value, Value('head')));
    const list = Q(yield* CreateListFromArrayLike(Q(yield* Get(value, Value('arguments'))) as ObjectValue));
    const args: (TypeRecord | number)[] = [];
    for (const child of list) {
      args.push(Q(yield* entry(child)));
    }
    if (head instanceof JSStringValue) {
      const name = head.stringValue();
      const normalized = bindIntrinsicArguments(name, args);
      if (normalized && 'Error' in normalized) return Throw.TypeError('$1', Value(normalized.Error));
      const record = builtinTypeRecord(name, normalized?.Arguments ?? args) ?? libraryTypeRecord(name, normalized?.Arguments ?? args);
      if (!record) return Throw.TypeError('$1', Value('unknown intrinsic family-pattern head'));
      return record;
    }
    const base = Q(yield* nodeToTypeRecord(head));
    if (base.Kind !== 'nominal' || base.Declaration.type === 'InterfaceDeclaration') return Throw.TypeError('$1', Value('a family pattern requires a nominal declaration'));
    const parameters = (base.Declaration as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters?.TypeParameterList ?? [];
    if (parameters.some((p) => p.IsVariadic)) return Throw.TypeError('$1', Value('wildcard applications of variadic declarations are not supported'));
    if (args.length !== parameters.length) return Throw.TypeError('$1', Value('a reflected family application requires its complete argument list'));
    return { ...base, Arguments: args };
  };
  const template = Q(yield* entry(Q(yield* Get(node, Value('application')))));
  if (typeof template === 'number' || (template.Kind !== 'primitive' && template.Kind !== 'nominal')) return Throw.TypeError('$1', Value('a family pattern requires an application'));
  return finishFamilyPattern(template, [...holes].sort((a, b) => a - b).map((i) => `#family${i}`));
}

// #sec-reflect-maketype. Reflection carries values, never initializer
// source. An explicit undefined is distinct from a missing default.
function* reflectedDefault(node: ObjectValue, type: TypeRecord, allowed: boolean, parameterDefault = false, pending = false): PlainEvaluator<Value | undefined> {
  const initial = Q(yield* Get(node, Value('initial')));
  const hasDefault = Q(yield* Get(node, Value('hasDefault')));
  if (initial === Value.undefined && hasDefault !== Value.true) return undefined;
  if (pending || BuilderOperand(initial)) return Throw.TypeError('a default requires a completed type');
  if (!allowed) return Throw.TypeError('a rest or required property cannot declare a default');
  if (initial instanceof ReferenceValue || initial instanceof ReferenceRunValue) {
    return Throw.TypeError('a reference cannot be a type default');
  }
  const converted = Q(yield* (parameterDefault ? ConvertValue(initial, type) : CheckedConvertValue(initial, type)));
  if (!(converted instanceof ObjectValue)) return converted;
  if (!IsValueType(type)) return Throw.TypeError('a type default must be a copying value');
  const copy = Q(yield* CopyValueClassInstance(converted));
  if (copy === converted && !IsValueType(RuntimeTypeOf(copy))) return Throw.TypeError('a type default must be a copying value');
  return copy;
}

function* nodeToTypeRecord(node: Value, constructSlot = false, edges?: BuilderEdges): PlainEvaluator<TypeRecord> {
  // Only recursive alias positions can carry unfinished types. For example,
  // a default conversion or a generic constraint needs a completed type.
  const operand = BuilderOperand(node);
  if (operand) {
    if (!edges) return Throw.TypeError('this position requires a completed type');
    for (const edge of operand.edges) edges.add(edge);
    return operand.record;
  }
  const type = TypeObjectOfDenotation(node);
  if (type !== undefined) return type.TypeRecord;
  if (!(node instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not a type node', node);
  }
  // A generic constructor's association denotes the declaration base; the
  // lookup above does not apply defaults or form a new specialization.
  const obj = node;
  const kindValue = Q(yield* Get(obj, Value('kind')));
  if (!(kindValue instanceof JSStringValue)) {
    return Throw.TypeError('$1 is not a type node', node);
  }
  const kind = kindValue.stringValue();

  // Default conversion needs this position's complete type, even if a
  // sibling has already contributed an unfinished edge to the same node.
  function* positionType(input: ObjectValue): PlainEvaluator<{ type: TypeRecord, pending: boolean }> {
    const child = edges && new Set<TypeRecord>();
    const type = Q(yield* nodeToTypeRecord(Q(yield* Get(input, Value('type'))), false, child));
    if (child) for (const edge of child) edges!.add(edge);
    return { type, pending: !!child?.size };
  }
  // Read a required type-valued property as a Type Record.
  function* typeProp(name: string, nested?: BuilderEdges): PlainEvaluator<TypeRecord> {
    const v = Q(yield* Get(obj, Value(name)));
    return Q(yield* nodeToTypeRecord(v, false, nested));
  }
  // Read a List-valued property into a JS array of its element Values.
  function* listProp(name: string): PlainEvaluator<Value[]> {
    const v = Q(yield* Get(obj, Value(name)));
    if (!(v instanceof ObjectValue)) {
      return Throw.TypeError('$1 is not a list', v);
    }
    const arr = v;
    const len = Q(yield* LengthOfArrayLike(arr));
    const out: Value[] = [];
    for (let i = 0; i < len; i += 1) {
      out.push(Q(yield* Get(arr, Value(String(i)))));
    }
    return out;
  }

  switch (kind) {
    case 'primitive':
    case 'reference':
      // A named leaf or a ref borrow: its `type`/`target` Type Object carries the
      // record directly. (Generic decomposition is not reconstructed here; the
      // interned leaf is authoritative.)
      //
      // ~shared~ is NOT one of these, though it was grouped here and reads as
      // though it were. #table-reflection-nodes gives it a `target` like a
      // borrow, but records.mts gives the record as
      // `{ Kind: 'shared', Target }` - a wrapper AROUND a target rather than a
      // name FOR one - so returning the target discarded the marker and
      // `makeType(getReflection(type shared uint32))` was `uint32`. That is a
      // different type: #sec-threading-memory-model has `shared T` and `T`
      // distinct, and the sharing is the whole of what the marker says.
      return Q(yield* typeProp(kind === 'primitive' ? 'type' : 'target', edges));
    case 'shared':
      // The target is always a leaf - `shared` takes a numeric type or an alias
      // to one, and rejects an object, a class and an array - so there is no
      // recursion to do here. What was missing is the wrapper, not the walk.
      return { Kind: 'shared', Target: Q(yield* typeProp('target')) };
    case 'literal': {
      const value = Q(yield* Get(node, Value('value')));
      if (BuilderOperand(value)) return Throw.TypeError('a literal requires a completed value');
      const base = Q(yield* typeProp('base'));
      return { Kind: 'literal', Value: value, Base: base };
    }
    case 'union': {
      const arms = Q(yield* listProp('members'));
      const members: TypeRecord[] = [];
      for (const a of arms) {
        members.push(Q(yield* nodeToTypeRecord(a, false, edges)));
      }
      return { Kind: 'union', Members: members };
    }
    case 'intersection': {
      const ms = Q(yield* listProp('members'));
      const members: TypeRecord[] = [];
      for (const m of ms) {
        members.push(Q(yield* nodeToTypeRecord(m, false, edges)));
      }
      return { Kind: 'intersection', Members: members };
    }
    case 'tuple': {
      const elements = Q(yield* listProp('elements'));
      const out: TupleElementRecord[] = [];
      for (const el of elements) {
        if (!(el instanceof ObjectValue)) {
          return Throw.TypeError('$1 is not a tuple element', el);
        }
        const { type, pending } = Q(yield* positionType(el));
        const restV = Q(yield* Get(el, Value('rest')));
        const initial = Q(yield* reflectedDefault(el, type, restV !== Value.true, false, pending));
        out.push({ Type: type, Rest: restV === Value.true, Initial: initial ?? 'none' });
      }
      const record: TypeRecord = { Kind: 'tuple', Elements: out };
      const invalidRest = edges?.size ? null : invalidTupleRest(record);
      if (invalidRest) return Throw.TypeError('$1', Value(`a tuple rest operand must be an array or tuple type, got ${displayType(invalidRest)}`));
      const placement = TupleDefaultPlacementError(record);
      if (placement) return Throw.TypeError('$1', Value(placement));
      return record;
    }
    case 'array': {
      const element = Q(yield* typeProp('element', edges));
      const extentV = Q(yield* Get(node, Value('extent')));
      const Extent = extentV === Value.undefined ? 'dynamic' : R(Q(yield* ToNumber(extentV)));
      return { Kind: 'array', Element: element, Extent: Extent as number | 'dynamic' };
    }
    case 'generic': {
      // proposal-runtime-types: build a generic instantiation from its base and
      // arguments (the write half of the reflected `generic` view). The base must
      // be a nominal type (a library type such as Promise/Record, or a generic
      // class/interface); its arguments are replaced with the given ones.
      const baseValue = Q(yield* Get(node, Value('base')));
      const intrinsicName = baseValue instanceof JSStringValue ? baseValue.stringValue() : undefined;
      let baseRec: TypeRecord | null = null;
      if (!intrinsicName) {
        baseRec = Q(yield* nodeToTypeRecord(baseValue));
      }
      if (!intrinsicName && baseRec?.Kind !== 'nominal') {
        return Throw.TypeError('$1 is not a generic type', Value('the base'));
      }
      const argsV = Q(yield* Get(node, Value('arguments')));
      const Arguments: (TypeRecord | number)[] = [];
      if (argsV instanceof ObjectValue) {
        const len = Q(yield* LengthOfArrayLike(argsV));
        for (let i = 0; i < len; i += 1) {
          const a = Q(yield* Get(argsV, Value(String(i))));
          if (a instanceof ObjectValue) {
            Arguments.push(Q(yield* nodeToTypeRecord(a)));
          } else {
            Arguments.push(R(Q(yield* ToNumber(a))));
          }
        }
      }
      if (intrinsicName) {
        const bound = bindIntrinsicArguments(intrinsicName, Arguments);
        if (!bound || 'Error' in bound) return Throw.TypeError('$1', Value(bound && 'Error' in bound ? bound.Error : 'unknown intrinsic generic family'));
        return (builtinTypeRecord(intrinsicName, bound.Arguments) ?? libraryTypeRecord(intrinsicName, bound.Arguments))!;
      }
      // #sec-library-type-parameters: reflection binds the same arguments and
      // defaults as a written application before its Type Object is interned.
      if (baseRec?.Kind === 'nominal' && baseRec.LibraryName && libraryTypeParameters(baseRec.LibraryName)) {
        if (Arguments.some((argument) => typeof argument === 'number')) {
          return Throw.TypeError('$1', Value('a library type argument must be a Type Object'));
        }
        const bound = bindLibraryTypeArguments(baseRec.LibraryName, Arguments as TypeRecord[])!;
        if ('Error' in bound) return Throw.TypeError('$1', Value(bound.Error));
        return libraryTypeRecord(baseRec.LibraryName, bound.Arguments)!;
      }
      return { ...baseRec!, Arguments } as TypeRecord;
    }
    case 'family-pattern': return Throw.TypeError('$1', Value('a family pattern is a constraint, not a concrete type'));
    case 'object': {
      const props = Q(yield* listProp('properties'));
      const Properties: PropertyTypeRecord[] = [];
      for (const p of props) {
        if (!(p instanceof ObjectValue)) {
          return Throw.TypeError('$1 is not a property', p);
        }
        const nameV = Q(yield* Get(p, Value('name')));
        if (!(nameV instanceof JSStringValue)) {
          // Symbol-keyed properties are not yet representable in object records.
          return Throw.TypeError('$1 is not supported yet', Value('a symbol property key'));
        }
        const { type, pending } = Q(yield* positionType(p));
        const optionalV = Q(yield* Get(p, Value('optional')));
        const readonlyV = Q(yield* Get(p, Value('readonly')));
        // The other half of the round trip: a default read back is a default
        // written back, or #sec-reflect-maketype's identity fails for every
        // object type carrying one.
        const initialV = Q(yield* reflectedDefault(p, type, optionalV === Value.true, false, pending));
        Properties.push({
          key: nameV.stringValue(),
          type,
          optional: optionalV === Value.true,
          readonly: readonlyV === Value.true,
          ...(initialV === undefined ? {} : { initial: initialV }),
        });
      }
      const IndexSignatures: IndexSignatureRecord[] = [];
      const ixV = Q(yield* Get(node, Value('indexSignatures')));
      if (ixV instanceof ObjectValue) {
        const ixs = Q(yield* listProp('indexSignatures'));
        for (const ix of ixs) {
          if (!(ix instanceof ObjectValue)) {
            return Throw.TypeError('$1 is not an index signature', ix);
          }
          const Key = Q(yield* nodeToTypeRecord(Q(yield* Get(ix, Value('key')))));
          const ValueRec = Q(yield* nodeToTypeRecord(Q(yield* Get(ix, Value('value'))), false, edges));
          if (!validIndexDomain(Key)) return Throw.TypeError('an index signature key must be string, symbol, uint32 or a union of these');
          IndexSignatures.push({ Key, Value: ValueRec });
        }
      }
      const slots: OperationSlots = {};
      for (const [key, slot] of [['call', 'Call'], ['construct', 'Construct']] as const) {
        const value = Q(yield* Get(obj, Value(key)));
        if (value === Value.undefined) continue;
        const fn = Q(yield* nodeToTypeRecord(value, slot === 'Construct', edges));
        if (fn.Kind !== 'function') return Throw.TypeError('$1 must describe signatures', Value(key));
        if (slot === 'Construct') {
          const signatures: SignatureRecord[] = [];
          for (const signature of fn.Signatures) {
            const result = constructResult(signature.Return ?? makePrimitive('object'));
            if (!result || signature.ThisType) return Throw.TypeError('invalid construct signature');
            signatures.push({ ...signature, Return: result });
          }
          slots.Construct = { Kind: 'function', Signatures: signatures };
        } else slots.Call = fn;
      }
      const families = Q(yield* Get(obj, Value('constructFamilies')));
      if (families !== Value.undefined) {
        if (!(families instanceof ObjectValue) || !slots.Construct) return Throw.TypeError('invalid construct families');
        const forms = Q(yield* CreateListFromArrayLike(families));
        const records: FunctionRecord[] = [];
        for (const form of forms) {
          const record = Q(yield* nodeToTypeRecord(form, true, edges));
          if (record.Kind !== 'function') return Throw.TypeError('invalid construct family');
          records.push(record);
        }
        const combined: FunctionRecord = { Kind: 'function', Signatures: records.flatMap((family) => family.Signatures) };
        if (records.length < 2 || !SameTypeStructural(combined, slots.Construct)) return Throw.TypeError('inconsistent construct families');
        slots.ConstructFamilies = records;
      }
      return operationBody({ Kind: 'object', Properties, IndexSignatures, ...slots });
    }
    case 'function': {
      const sigs = Q(yield* listProp('signatures'));
      const Signatures: SignatureRecord[] = [];
      for (const sig of sigs) {
        if (!(sig instanceof ObjectValue)) {
          return Throw.TypeError('$1 is not a signature', sig);
        }
        const paramsV = Q(yield* Get(sig, Value('parameters')));
        const Parameters: ParameterRecord[] = [];
        if (paramsV instanceof ObjectValue) {
          const len = Q(yield* LengthOfArrayLike(paramsV));
          for (let i = 0; i < len; i += 1) {
            const p = Q(yield* Get(paramsV, Value(String(i))));
            if (!(p instanceof ObjectValue)) {
              return Throw.TypeError('$1 is not a parameter', p);
            }
            // A reflected parameter node
            // carries its own flags, so the record is built rather than the
            // bare type pushed.
            const restV = Q(yield* Get(p, Value('rest')));
            const optionalV = Q(yield* Get(p, Value('optional')));
            const nameV = Q(yield* Get(p, Value('name')));
            const { type, pending } = Q(yield* positionType(p));
            const input = parameter(type, {
              Name: nameV instanceof JSStringValue ? nameV.stringValue() : '',
              Rest: restV === Value.true,
              Optional: optionalV === Value.true,
            });
            if (constructSlot) {
              const ref = Q(yield* Get(p, Value('ref')));
              const hasDefault = Q(yield* Get(p, Value('hasDefault')));
              const initial = Q(yield* Get(p, Value('initial')));
              if (BuilderOperand(initial) || (pending && (initial !== Value.undefined || hasDefault === Value.true))) {
                return Throw.TypeError('a default requires a completed type');
              }
              Parameters.push({ ...input, Ref: ref === Value.true, DeclaredDefault: hasDefault === Value.true,
                Initial: initial !== Value.undefined || hasDefault === Value.true ? initial : undefined });
            } else {
              const initial = Q(yield* reflectedDefault(p, type, !input.Rest, true, pending));
              Parameters.push(initial === undefined ? input
                : { ...input, Optional: true, DeclaredDefault: true, Initial: initial });
            }
          }
        }
        const returnV = Q(yield* Get(sig, Value('return')));
        let Return: TypeRecord | null = null;
        if (returnV instanceof ObjectValue) {
          Return = Q(yield* nodeToTypeRecord(Q(yield* Get(returnV, Value('type'))), false, edges));
        }
        // The signature's `thisType` supplies its [[ThisType]]. *undefined*
        // there is the absence, which is why the slot may be emitted uniformly
        // (#table-reflection-nodes types it "a Type Object or *undefined*").
        const thisV = Q(yield* Get(sig, Value('thisType')));
        let ThisType: TypeRecord | null = null;
        if (thisV instanceof ObjectValue) {
          ThisType = Q(yield* nodeToTypeRecord(thisV, false, edges));
        }
        // #sec-declared-narrowing: an optional `narrows` list, each entry a
        // { target, type } naming a parameter of the signature or "this".
        // Neither this nor `this` has a source spelling - "a signature acquires
        // them by construction" - so this is the only route by which either
        // reaches a signature.
        const narrowsV = Q(yield* Get(sig, Value('narrows')));
        let Narrows: NarrowingRecord[] | undefined;
        if (narrowsV instanceof ObjectValue) {
          Narrows = [];
          const n = Q(yield* LengthOfArrayLike(narrowsV));
          for (let i = 0; i < n; i += 1) {
            const entry = Q(yield* Get(narrowsV, Value(String(i))));
            if (!(entry instanceof ObjectValue)) {
              continue;
            }
            const targetV = Q(yield* Get(entry, Value('target')));
            if (!(targetV instanceof JSStringValue)) {
              continue;
            }
            const type = Q(yield* nodeToTypeRecord(Q(yield* Get(entry, Value('type')))));
            Narrows.push({ Target: targetV.stringValue(), Type: type });
          }
        }
        // "Where the [[Return]] is any other type, a non-empty [[Narrows]] is a
        // type error: nothing would consume it." Only `boolean` and ~void~ have
        // a reading, so a signature that would establish something nothing can
        // observe is refused where it is built.
        if (Narrows !== undefined && Narrows.length > 0) {
          const returnsBoolean = Return !== null && Return.Kind === 'primitive' && Return.Name === 'boolean';
          const returnsVoid = Return === null;
          if (!returnsBoolean && !returnsVoid) {
            return Throw.TypeError('$1 is not a valid type node', Value('a signature that narrows must return boolean or void'));
          }
        }
        const typeParametersV = Q(yield* Get(sig, Value('typeParameters')));
        const TypeParameters: TypeParameterRecord[] = [];
        if (typeParametersV instanceof ObjectValue) {
          const entries = Q(yield* CreateListFromArrayLike(typeParametersV));
          for (const value of entries) {
            if (!(value instanceof ObjectValue)) return Throw.TypeError('$1', Value('invalid type parameter description'));
            const context = Q(yield* Get(value, Value('context')));
            const original = context instanceof ObjectValue ? reflectedParameterContexts.get(context) : undefined;
            if (!original) return Throw.TypeError('$1', Value('a reflected generic parameter requires its declaration context'));
            for (const [field, expected] of Object.entries({ name: original.Name, kind: original.Kind, variance: original.Variance, arity: original.Arity, variadic: original.Variadic })) {
              const got = Q(yield* Get(value, Value(field)));
              if (!SameValue(got, Value(expected))) return Throw.TypeError('$1', Value(`the reflected ${field} disagrees with its generic declaration context`));
            }
            const constraint = Q(yield* Get(value, Value('constraint')));
            let Constraint = original.Constraint;
            if (constraint instanceof ObjectValue) {
              const kind = Q(yield* Get(constraint, Value('kind')));
              if (kind instanceof JSStringValue && kind.stringValue() === 'family-pattern') {
                Constraint = Q(yield* readFamilyPattern(constraint));
              } else {
                Constraint = Q(yield* nodeToTypeRecord(constraint));
              }
            }
            TypeParameters.push({ ...original, Constraint });
          }
        }
        const signature: SignatureRecord = { Parameters, Return, ThisType, Narrows, ...(TypeParameters.length ? { TypeParameters } : {}) };
        const token = constructSlot ? Q(yield* Get(sig, Value('constructContract'))) : Value.undefined;
        if (token === Value.undefined) Signatures.push(signature);
        else {
          const source = token instanceof ObjectValue ? reflectedConstructContracts.get(token) : undefined;
          if (!source || !SameTypeStructural({ Kind: 'function', Signatures: [{ ...source, ConstructContract: undefined }] },
            { Kind: 'function', Signatures: [signature] }) || !Parameters.every((p, i) => p.Name === source.Parameters[i].Name)) {
            return Throw.TypeError('invalid construct signature contract');
          }
          Signatures.push({ ...signature, ConstructContract: source.ConstructContract });
        }
      }
      return { Kind: 'function', Signatures };
    }
    case 'parameterized': {
      // proposal-runtime-types. The read side has
      // always emitted this kind and the write side rejected it, so
      // `makeType(getReflection(T)) === T` was false for every parameterized
      // type, and `brand` - which IS a parameterized node - could not be built
      // at all. It is the one blocked export of the 71 in `std:types`.
      //
      // The metadata is read out into a PLAIN RECORD rather than stored as the
      // ObjectValue it arrives as. Syntactic construction stores a frozen plain
      // record and SameMetadata walks it with Object.keys; handed an
      // ObjectValue instead, Object.keys returns the ENGINE's own fields, which
      // are identical for every metadata object - so every parameterization
      // compared equal to every other and `brand(uint32, 'UserId')` interned to
      // the same type as `brand(uint32, 'OrderId')`. A brand that does not
      // distinguish its tag is not a brand, so this conversion is the whole of
      // that obligation and not an incidental detail.
      const Base = Q(yield* typeProp('base'));
      const metadataV = Q(yield* Get(node, Value('metadata')));
      if (!(metadataV instanceof ObjectValue)) {
        return Throw.TypeError('$1 is not a valid type node', Value('a parameterized type node without metadata'));
      }
      // SnapshotMetadataValue, not a second walk of the same shape. It is the
      // producer of the canonical metadata form the declaration path uses, and
      // it knows the LEAVES: #sec-primitive-metadata says the `StringPattern` meta type
      // "carries a pattern as metadata, a source and flags rather than a RegExp
      // object", and a range likewise. Walked as an ordinary object instead, a
      // RegExp flattened to its own properties, so
      // `makeType({ kind: 'parameterized', base: string, metadata: { pattern:
      // /^a+$/ } })` produced `string.<{ pattern: { lastIndex: 0 } }>` and was
      // not the type the annotation produces - the round trip this operation
      // exists to keep.
      const record = Q(yield* CheckMetadataRecord(Q(yield* SnapshotMetadataValue(metadataV, true)) as unknown as MetadataRecord, Base));
      // The entry check. The slot's canonical form is a plain record with
      // plain containers (see `MetadataRecord` in records.mts), and nothing in
      // the type system enforces it - the slot is declared `Value` and holds
      // something else behind a cast. This asserts on the way IN, which is the
      // one boundary a rebuilt record passes through, and it is where the
      // container mismatch would have been caught: a container left as an
      // `ObjectValue` fails here rather than surviving to make
      // `makeType(getReflection(T)) === T` false much later.
      //
      // On the `makeType` path, not the interning path, so its cost is paid
      // once per construction rather than once per type comparison.
      if (!isCanonicalMetadata(record)) {
        return Throw.TypeError('$1 is not a valid type node', Value('a parameterized type node whose metadata is not a plain record'));
      }
      return { Kind: 'parameterized', Base, Metadata: record as unknown as MetadataRecord };
    }
    default:
      return Throw.TypeError('$1 is not supported yet', Value(`a type node of kind ${kind}`));
  }
}

/**
 * proposal-runtime-types #sec-reflect-getreflection: build the reflection node object
 * that describes a Type Record. The node has a `kind` naming the record's Kind
 * and the further properties of the node-shape table; every property that
 * denotes a type holds a Type Object, so a walker recurses by reflecting it in
 * turn. This is the inverse of nodeToTypeRecord: makeType(getReflection(T)) is T.
 */

/**
 * The structure of a type as the `Type` context of #sec-decorator-contexts describes
 * it, discriminated by `kind`. Exported so the context form of
 * `Reflect.getReflection` can ask for the same thing the value form does.
 */
export function* TypeStructureReflection(t: TypeRecord, realm: Realm): PlainEvaluator<ObjectValue> {
  if (t.Kind === 'tuple' && t.Elements.some((e) => e.Initial instanceof ObjectValue)) {
    const Elements: TupleElementRecord[] = [];
    for (const e of t.Elements) {
      let { Initial } = e;
      if (Initial instanceof ObjectValue) Initial = Q(yield* CopyValueClassInstance(Initial));
      Elements.push({ ...e, Initial });
    }
    return recordToNode({ ...t, Elements }, realm);
  }
  if (t.Kind === 'object' && t.Properties.some((p) => p.initial instanceof ObjectValue)) {
    const Properties: PropertyTypeRecord[] = [];
    for (const p of t.Properties) {
      let { initial } = p;
      if (initial instanceof ObjectValue) initial = Q(yield* CopyValueClassInstance(initial));
      Properties.push({ ...p, initial });
    }
    return recordToNode({ ...t, Properties }, realm);
  }
  if (t.Kind === 'function' && t.Signatures.some((s) => s.Parameters.some((p) => p.Initial instanceof ObjectValue))) {
    const Signatures: SignatureRecord[] = [];
    for (const signature of t.Signatures) {
      const Parameters: ParameterRecord[] = [];
      for (const p of signature.Parameters) {
        let { Initial } = p;
        if (Initial instanceof ObjectValue) Initial = Q(yield* CopyValueClassInstance(Initial));
        Parameters.push({ ...p, Initial });
      }
      Signatures.push({ ...signature, Parameters });
    }
    return recordToNode({ ...t, Signatures }, realm);
  }
  return recordToNode(t, realm);
}

function recordToNode(t: TypeRecord, realm: Realm, constructSlot = false): ObjectValue {
  const node = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
  const set = (key: string, value: Value): void => {
    X(CreateDataProperty(node, Value(key), value));
  };
  const typeObj = (r: TypeRecord): TypeObject => GetTypeObject(r, realm);
  const list = (rs: readonly TypeRecord[]): ObjectValue => CreateArrayFromList(rs.map(typeObj));

  switch (t.Kind) {
    case 'any':
    case 'void':
    case 'primitive':
    case 'nominal':
      // The named leaves share the "primitive" node; the payload is the interned
      // Type Object itself, so a leaf stays opaque to a walker.
      set('kind', Value('primitive'));
      set('type', typeObj(t));
      // #table-reflection-nodes: the node "also carries `family`, the String the
      // Type Object's own `family` reports ... so a walker holding a node need
      // not return to the Type Object to ask which of those a leaf is". It is
      // the same `familyOfRecord` the Type Object's getter answers with, so the
      // two cannot disagree.
      set('family', Value(familyOfRecord(t)));
      // A nominal type's node exposes nothing of its declaration
      // (#table-type-families). What an interface extends and what its
      // members are is read from its own record, `Reflect.Interface`, as a
      // class's are from `Reflect.Class`.
      // An enum needs no node kind of its own. #table-reflection-nodes lists ten
      // kinds and says the "primitive" node covers "the built-in primitives,
      // classes, interfaces, enums", and `family` above answers ~enum~ for one,
      // which is the distinction a walker needs. The enumeration itself is read
      // from the Type Object - `keys`, `values`, `entries`, and `underlying`
      // (#sec-enums) - which is where a nominal type's surface belongs and what
      // keeps the leaf opaque (#sec-type-object-opacity).
      //
      // An "enum" kind was emitted here instead, before `family` existed. It
      // was a kind no specification defined, so a walker written from the table
      // met a kind it could not handle, and `makeType` had no case for it, so
      // #sec-reflect-maketype's round-trip law threw on every enum.
      // #sec-reflect-getreflection: intrinsic applications expose their
      // declaration's String name and complete arguments. Other nominal
      // applications expose the declaration Type Object as their base.
      const intrinsicName = t.Kind === 'primitive' ? t.Name : t.Kind === 'nominal' ? t.LibraryName : undefined;
      if ((t.Kind === 'primitive' || t.Kind === 'nominal') && intrinsicName && intrinsicParameters(intrinsicName)) {
        const parameters = intrinsicParameters(intrinsicName)!;
        const args = t.Arguments.map((a) => typeof a === 'number' ? Value(a) : typeObj(a));
        const declarations = parameters.map((p) => reflectionRecord({ name: Value(p.Name), domain: Value(p.Domain),
          default: p.Default === undefined ? Value.undefined : typeof p.Default === 'number' ? Value(p.Default) : typeObj(p.Default) }, realm));
        set('generic', reflectionRecord({ base: Value(intrinsicName), arguments: CreateArrayFromList(args), parameters: CreateArrayFromList(declarations) }, realm));
      } else if (t.Kind === 'nominal' && t.Arguments.length > 0) {
        const nominalT = t;
        const genericView = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
        X(CreateDataProperty(genericView, Value('base'), typeObj({ ...nominalT, Arguments: [] })));
        const args = nominalT.Arguments.map((a) => (typeof a === 'number' ? Value(a) : typeObj(a)) as Value);
        X(CreateDataProperty(genericView, Value('arguments'), CreateArrayFromList(args)));
        // The SELECTED declaration is discoverable - the
        // case whose complete body this application runs, or the primary.
        const selected = SelectedDeclarationOf((nominalT as { Constructor?: unknown }).Constructor);
        if (selected !== undefined) {
          X(CreateDataProperty(genericView, Value('selected'), Value(selected)));
        }
        set('generic', genericView);
      }
      break;
    case 'literal':
      set('kind', Value('literal'));
      set('value', t.Value);
      set('base', typeObj(t.Base));
      break;
    case 'parameterized':
      set('kind', Value('parameterized'));
      set('base', typeObj(t.Base));
      // Reuse the hook materializer: lists, patterns and ranges retain their
      // language forms; public marker properties never stand in for atoms.
      set('metadata', MetadataAsObject(t.Metadata));
      break;
    case 'union':
      set('kind', Value('union'));
      // `members`, not `arms`: every other
      // reflection field is its slot lowercased - [[Elements]] to `elements`,
      // [[Base]] to `base`, [[Properties]] to `properties` - and a union's
      // parts come from [[Members]], the same slot an intersection and an
      // object read. `arms` was the single exception to that rule, and reading
      // `members` on a union returned *undefined* rather than throwing, which
      // is indistinguishable from a broken graph.
      set('members', list(t.Members));
      break;
    case 'intersection':
      set('kind', Value('intersection'));
      set('members', list(t.Members));
      break;
    case 'tuple': {
      set('kind', Value('tuple'));
      const elements = t.Elements.map((e) => {
        const el = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
        X(CreateDataProperty(el, Value('type'), typeObj(e.Type)));
        X(CreateDataProperty(el, Value('rest'), e.Rest ? Value.true : Value.false));
        X(CreateDataProperty(el, Value('initial'), e.Initial === 'none' ? Value.undefined : e.Initial));
        X(CreateDataProperty(el, Value('hasDefault'), Value(e.Initial !== 'none')));
        return el as Value;
      });
      set('elements', CreateArrayFromList(elements));
      break;
    }
    case 'array':
      set('kind', Value('array'));
      set('element', typeObj(t.Element));
      // [[Extent]] may be a NUMBER, ~dynamic~, or a Type Record for a value
      // parameter that fixes it. A reflection reports the parameter as a
      // Type Object, the way every other type-valued field here does, rather
      // than trying to pass a record to `Value`.
      set('extent', t.Extent === 'dynamic'
        ? Value.undefined
        : (typeof t.Extent === 'object' ? typeObj(t.Extent as TypeRecord) : Value(t.Extent)));
      break;
    case 'reference':
      set('kind', Value('reference'));
      set('target', typeObj(t.Target));
      break;
    // #sec-threading-shared-modifier: reflects as its own kind with a target,
    // the same shape ~reference~ takes, so a consumer walks one level to the
    // value type underneath.
    case 'shared':
      set('kind', Value('shared'));
      set('target', typeObj(t.Target));
      break;
    case 'object': {
      set('kind', Value('object'));
      const properties = t.Properties.map((p) => {
        const pr = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
        X(CreateDataProperty(pr, Value('name'), propertyKeyValue(p.key)));
        X(CreateDataProperty(pr, Value('type'), typeObj(p.type)));
        X(CreateDataProperty(pr, Value('optional'), p.optional ? Value.true : Value.false));
        X(CreateDataProperty(pr, Value('readonly'), p.readonly ? Value.true : Value.false));
        // #table-reflection-nodes gives a property record an `initial`, the
        // member's declared default (#sec-object-types). Emitted uniformly, so
        // the record has one shape, with *undefined* where none is declared.
        //
        // Without it a builder that rebuilds an object type dropped every
        // default it carried, since `mapProperties` spreads what reflection
        // emitted: `partial(T)` and `readonly(T)` would strip a default while
        // appearing to preserve the member - the failure mode typeprogramming.md
        // names for `readonly`, on the same record.
        X(CreateDataProperty(pr, Value('initial'), p.initial ?? Value.undefined));
        X(CreateDataProperty(pr, Value('hasDefault'), Value(p.initial !== undefined)));
        return pr as Value;
      });
      set('properties', CreateArrayFromList(properties));
      const indexSignatures = t.IndexSignatures.map((ix) => {
        const ir = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
        X(CreateDataProperty(ir, Value('key'), typeObj(ix.Key)));
        X(CreateDataProperty(ir, Value('value'), typeObj(ix.Value)));
        return ir as Value;
      });
      set('indexSignatures', CreateArrayFromList(indexSignatures));
      if (t.Call) set('call', typeObj(t.Call));
      if (t.Construct) set('construct', recordToNode(t.Construct, realm, true));
      if (t.ConstructFamilies) set('constructFamilies', CreateArrayFromList(t.ConstructFamilies.map((family) => recordToNode(family, realm, true))));
      break;
    }
    case 'function': {
      set('kind', Value('function'));
      const signatures = t.Signatures.map((sig) => {
        const sr = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
        const params = sig.Parameters.map((pr, i) => {
          const p = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
          X(CreateDataProperty(p, Value('type'), typeObj(pr.Type)));
          X(CreateDataProperty(p, Value('index'), Value(i)));
          // `rest` on a parameter record, which the
          // node model needs and which the parameter record makes available to report.
          X(CreateDataProperty(p, Value('rest'), pr.Rest ? Value.true : Value.false));
          X(CreateDataProperty(p, Value('optional'), pr.Optional ? Value.true : Value.false));
          if (constructSlot) X(CreateDataProperty(p, Value('ref'), Value(!!pr.Ref)));
          // A function declaration's executable initializer is not a
          // default stored on a function type.
          X(CreateDataProperty(p, Value('hasDefault'), Value((constructSlot && !!pr.DeclaredDefault) || pr.Initial !== undefined)));
          X(CreateDataProperty(p, Value('initial'), pr.Initial ?? Value.undefined));
          if (pr.Name) {
            X(CreateDataProperty(p, Value('name'), Value(pr.Name)));
          }
          return p as Value;
        });
        X(CreateDataProperty(sr, Value('parameters'), CreateArrayFromList(params)));
        if (constructSlot && sig.ConstructContract) {
          const token = OrdinaryObjectCreate(Value.null);
          reflectedConstructContracts.set(token, sig);
          X(CreateDataProperty(sr, Value('constructContract'), token));
        }
        // spec.emu reflection: a GENERIC signature reflects its type parameters - the
        // declared data of the Type Parameter Record, in declaration order -
        // which is what lets a tool complete a named type argument at an
        // application site. `constraint` and `default` type objects (or their
        // deferred applications) follow once resolution under the signature's
        // own frame is available here.
        const tpRecords = sig.TypeParameters;
        if (tpRecords && tpRecords.length > 0) {
          const tps = tpRecords.map((tp) => {
            const o = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
            X(CreateDataProperty(o, Value('name'), Value(tp.Declaration.BindingIdentifier.name)));
            X(CreateDataProperty(o, Value('kind'), Value(tp.Kind)));
            X(CreateDataProperty(o, Value('variadic'), tp.Variadic ? Value.true : Value.false));
            X(CreateDataProperty(o, Value('variance'), Value(tp.Variance)));
            X(CreateDataProperty(o, Value('arity'), Value(tp.Arity)));
            const context = OrdinaryObjectCreate(Value.null);
            reflectedParameterContexts.set(context, tp);
            X(CreateDataProperty(o, Value('context'), context));
            X(CreateDataProperty(o, Value('constraint'), tp.Constraint?.Kind === 'family-pattern'
              ? familyPatternNode(tp.Constraint, realm) : tp.Constraint ? typeObj(tp.Constraint) : Value.undefined));

            return o as Value;
          });
          X(CreateDataProperty(sr, Value('typeParameters'), CreateArrayFromList(tps)));
        }
        const ret = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
        X(CreateDataProperty(ret, Value('type'), typeObj(sig.Return ?? { Kind: 'void' })));
        X(CreateDataProperty(sr, Value('return'), ret));
        // `thisType` and `narrows` are the declarative checker facts of
        // #sec-declarative-checker-facts, and they hold TYPE OBJECTS like every
        // other type-valued slot on a node: "Every property of a node that
        // denotes a type holds a Type Object, so a walker recurses by reflecting
        // it in turn" (#sec-reflect-getreflection). They were emitted as nodes,
        // which made `sig.thisType === (type string)` answer *false* for a
        // signature declaring `string` - a silently wrong answer to the one
        // comparison this proposal's interning exists to make meaningful.
        //
        // Both are emitted UNCONDITIONALLY. #table-reflection-nodes types
        // `thisType` as "a Type Object or *undefined*", a property that is
        // present and may hold *undefined*, and `narrows` as "a List" with no
        // absent alternative. Emitting them only when populated also gave a
        // signature record two hidden shapes, varying with a property of the
        // type being reflected.
        X(CreateDataProperty(sr, Value('thisType'), sig.ThisType ? typeObj(sig.ThisType) : Value.undefined));
        {
          const entries = (sig.Narrows ?? []).map((nw) => {
            const e = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
            X(CreateDataProperty(e, Value('target'), Value(nw.Target)));
            X(CreateDataProperty(e, Value('type'), typeObj(nw.Type)));
            return e as Value;
          });
          X(CreateDataProperty(sr, Value('narrows'), X(CreateArrayFromList(entries))));
        }
        return sr as Value;
      });
      set('signatures', CreateArrayFromList(signatures));
      break;
    }
    case 'deferred': {
      // A deferred computation reflects as what it is: an operator waiting on
      // operands. One shape for a core operator and a builder call, so a tool
      // that renders `keyof T` renders `omit(T, 'a')` with the same code; the
      // operator is the tag for a core one and the builder function for a call.
      // Before this arm both fell to the default below and reported
      // `kind: "primitive"`, which is a leaf, and a deferred record is not one.
      set('kind', Value('deferred'));
      // An application over a parameter reflects the declaration it applies. A
      // call that waits for its arguments has no function to show yet.
      const operator = t.Operator as { type?: string, Callee?: TypeRecord };
      set('operator', typeof t.Operator === 'string' ? Value(t.Operator)
        : operator.type === 'OpenApplication' && operator.Callee!.Kind === 'nominal' ? typeObj(operator.Callee!)
          : t.Operator instanceof Value ? t.Operator : Value.undefined);
      set('operands', CreateArrayFromList(t.Operands.map((a) => (
        a && typeof a === 'object' && 'Kind' in a ? typeObj(a as TypeRecord) : a as Value))));
      break;
    }
    default:
      set('kind', Value('primitive'));
      set('type', typeObj(t));
  }
  return node;
}

/**
 * proposal-runtime-types decorators.md: `Reflect.getMetadata.<`_Context_`, `_T_`>()`
 * reads back the metadata object a decorator wrote to. The CONTEXT and the
 * target ride on the callee as type arguments, so every real call is
 * intercepted at the call expression - reaching this body means no type
 * arguments were written, which cannot name a context and so cannot name a
 * metadata object.
 */
/**
 * proposal-runtime-types decorators.md:
 * `Reflect.getReflectionByIndex.<`_Context_`, `_T_`>(`_member_`)` returns a
 * member's PARAMETERS as a list indexed by position. Declared only for the
 * parameter contexts, so it belongs with the sub-target reads rather than the
 * member ones. Reaching this body means no type arguments were written.
 */
function Reflect_getReflectionByIndex() {
  return Throw.TypeError('$1 requires a reflection context as a type argument', Value('Reflect.getReflectionByIndex'));
}

function Reflect_getMetadata() {
  return Throw.TypeError('$1 requires a reflection context as a type argument', Value('Reflect.getMetadata'));
}

/**
 * A function value's DECLARATIONS. A group's type is its owner's contract
 * (#sec-callable-overload-contracts), and a type's
 * reflection must round-trip, so the declarations are reflected from the
 * value: one entry per declaration with its role and its generic slots (a
 * label - the owner's, a mixed case's binder's, or none - a kind, and the
 * pattern's text); a specialization value names the entry it selected.
 */
function DeclarationReflection(value: ObjectValue, realm: Realm): ObjectValue | undefined {
  const selection = SelectionOfValue(value);
  const group = selection ? selection.group : value;
  const members = CaseGroupMembers(group);
  if (!members) return undefined;
  const make = () => OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
  const set = (o: ObjectValue, k: string, v: Value): void => {
    X(CreateDataProperty(o, Value(k), v));
  };
  const owner = members.find((m) => m.declaration.TypeParameters?.ListKind === 'parameters');
  const ownerLabels = (owner?.declaration.TypeParameters?.TypeParameterList ?? []).map((tp) => tp.BindingIdentifier.name);
  let selected: Value = Value.undefined;
  const entries = members.map((m) => {
    const d = m.declaration as typeof m.declaration & { CaseRole?: string };
    const list = d.TypeParameters;
    const entry = make();
    const role = !list || list.ListKind === 'parameters' ? (list ? 'owner' : 'plain') : (d.CaseRole ?? 'standalone');
    set(entry, 'role', Value(role));
    const slots: Value[] = [];
    if (list?.ListKind === 'parameters') {
      for (const tp of list.TypeParameterList ?? []) {
        const slot = make();
        set(slot, 'name', Value(tp.BindingIdentifier.name));
        set(slot, 'kind', Value(tp.IsValueParameter ? 'value' : 'type'));
        slots.push(slot);
      }
    } else if (list) {
      const patterns = SpecializationPatternsOf(list);
      const kinds = (list as { EntryKinds?: readonly string[] }).EntryKinds ?? patterns.map(() => 'argument');
      let argument = 0;
      let binder = 0;
      kinds.forEach((k, i) => {
        const slot = make();
        if (k === 'parameter') {
          const tp = (list.TypeParameterList ?? [])[binder]!;
          binder += 1;
          set(slot, 'name', Value(tp.BindingIdentifier.name));
          set(slot, 'kind', Value(tp.IsValueParameter ? 'value' : 'type'));
        } else {
          const pattern = patterns[argument] as { sourceText?: string } | undefined;
          argument += 1;
          // An attached case borrows its owner's label; a standalone case's
          // selector position has none (positional only). A capture's name is
          // never a label.
          set(slot, 'name', role === 'standalone' || ownerLabels[i] === undefined ? Value.undefined : Value(ownerLabels[i]!));
          set(slot, 'pattern', Value(pattern?.sourceText ?? ''));
        }
        slots.push(slot);
      });
    }
    set(entry, 'typeParameters', CreateArrayFromList(slots));
    if (selection && selection.fn === m.fn) selected = entry;
    return entry as Value;
  });
  const out = make();
  set(out, 'kind', Value('function'));
  set(out, 'signatures', CreateArrayFromList(entries));
  set(out, 'selected', selected);
  return out;
}

function* Reflect_getReflection([type = Value.undefined]: Arguments): ValueEvaluator {
  if (BuilderOperand(type)) return Throw.TypeError('the recursive type is not complete');
  // A function value holding specialized declarations, or a specialization of
  // one, reflects its declarations; a type reflects its structure.
  if (!isTypeObject(type) && type instanceof ObjectValue && IsCallable(type)) {
    const declarations = DeclarationReflection(type, surroundingAgent.currentRealmRecord);
    if (declarations) return declarations;
  }
  // Structural reflection uses the same denotation as the type relations.
  // Resolving a constructor here does not change its value-level behavior.
  const target = TypeObjectOfDenotation(type);
  if (target === undefined) {
    return Throw.TypeError('$1 is not a type', type);
  }
  return yield* TypeStructureReflection(target.TypeRecord, surroundingAgent.currentRealmRecord);
}

/** https://sirisian.github.io/proposal-runtime-types/#sec-reflection */
function* Reflect_makeType([node = Value.undefined]: Arguments): ValueEvaluator {
  // proposal-runtime-types #sec-reflect-maketype.
  const edges: BuilderEdges = new Set();
  const record = Q(yield* nodeToTypeRecord(node, false, edges));
  if (edges.size) return PendingBuilderType(record, edges);
  const invalidRest = invalidTupleRest(record);
  if (invalidRest) return Throw.TypeError('$1', Value(`a tuple rest operand must be an array or tuple type, got ${displayType(invalidRest)}`));
  // GetTypeObject canonicalizes and interns; canonicalization is where any
  // invalidity is caught, matching the equivalent source declaration.
  return GetTypeObject(record);
}

function* Reflect_isAssignable([source = Value.undefined, target = Value.undefined]: Arguments): ValueEvaluator {
  if (BuilderOperand(source) || BuilderOperand(target)) return Throw.TypeError('the recursive type is not complete');
  // proposal-runtime-types #sec-reflect-isassignable: the checker's own
  // assignability judgment, exposed unchanged - "so what a builder branches on
  // and what the checker enforces cannot disagree".
  //
  // They disagreed. IsAssignable is SYNCHRONOUS and a `subtype` hook is USER
  // CODE, so the checker answers the structural half here and DEFERS the
  // metadata half to a pass; a reflection call never reached that pass and this
  // operation returned the structural answer alone. A narrower bounded type was
  // reported as unassignable to a wider one that an ordinary assignment accepts,
  // and a builder written on this - which the same clause says is how "the
  // conditional types of an erased system are written" - took the wrong branch
  // for every metadata-bearing type.
  //
  // The deferral is mirrored rather than reimplemented: the condition below is
  // the checker's own, and the judgment is the one its pass runs.
  const sourceType = TypeObjectOfDenotation(source);
  if (sourceType === undefined) return Throw.TypeError('$1 is not a type', source);
  const targetType = TypeObjectOfDenotation(target);
  if (targetType === undefined) return Throw.TypeError('$1 is not a type', target);
  const s = sourceType.TypeRecord;
  const t = targetType.TypeRecord;
  if (IsAssignable(s, t)) {
    return Value.true;
  }
  // A parameterization meeting its BARE base is the construction boundary and
  // stays outside this, which is what the checker's condition says too.
  if (s.Kind === 'parameterized' && t.Kind === 'parameterized'
    && displayType(s.Base) === displayType(t.Base)) {
    const admits = Q(yield* MetadataSubtypeJudgment({ source: s, target: t } as DeferredMetadataCheck));
    return admits ? Value.true : Value.false;
  }
  return Value.false;
}

export function bootstrapReflect(realmRec: Realm) {
  const reflect = bootstrapPrototype(realmRec, [
    ['apply', Reflect_apply, 3],
    ['construct', Reflect_construct, 2],
    ['defineProperty', Reflect_defineProperty, 3],
    ['deleteProperty', Reflect_deleteProperty, 2],
    ['get', Reflect_get, 2],
    ['getOwnPropertyDescriptor', Reflect_getOwnPropertyDescriptor, 2],
    ['getPrototypeOf', Reflect_getPrototypeOf, 1],
    ['has', Reflect_has, 2],
    ['isExtensible', Reflect_isExtensible, 1],
    ['ownKeys', Reflect_ownKeys, 1],
    ['preventExtensions', Reflect_preventExtensions, 1],
    ['set', Reflect_set, 3],
    ['setPrototypeOf', Reflect_setPrototypeOf, 2],
    // proposal-runtime-types
    ...(surroundingAgent.feature('runtime-types') ? [
      ['typeOf', Reflect_typeOf, 1] as [string, typeof Reflect_typeOf, number],
      ['declareInverse', Reflect_declareInverse, 2] as [string, typeof Reflect_declareInverse, number],
      ['inferSlot', Reflect_inferSlot, 1] as [string, typeof Reflect_inferSlot, number],
      ['matchType', Reflect_matchType, 2] as [string, typeof Reflect_matchType, number],
      ['getReflection', Reflect_getReflection, 1] as [string, typeof Reflect_getReflection, number],
      ['getMetadata', Reflect_getMetadata, 1] as [string, typeof Reflect_getMetadata, number],
      ['getReflectionByIndex', Reflect_getReflectionByIndex, 1] as [string, typeof Reflect_getReflectionByIndex, number],
      ['makeType', Reflect_makeType, 1] as [string, typeof Reflect_makeType, number],
      ['isAssignable', Reflect_isAssignable, 2] as [string, typeof Reflect_isAssignable, number],
    ] : []),
  ], realmRec.Intrinsics['%Object.prototype%'], 'Reflect');

  registerIntrinsicEffectOrigins(reflect, { getOwnPropertyDescriptor: 'reflect-getOwnPropertyDescriptor', set: 'set', defineProperty: 'reflect-defineProperty', deleteProperty: 'deleteProperty', setPrototypeOf: 'reflect-setPrototypeOf' });
  realmRec.Intrinsics['%Reflect%'] = reflect;
}

/**
 * proposal-runtime-types: a REFLECTION CONTEXT. `Reflect.getReflection.<`
 * `Reflect.ClassField`, T`>(`_name_`)` names the context in TYPE position, so a
 * context has to be a type for the call to resolve at all. It is a nominal with
 * a sentinel declaration and a LibraryName, which is the same shape the library
 * generics use and which makes it interned and comparable.
 *
 * Only ClassField is declared here. The full context table belongs to the
 * decorators and metadata extension, which is what reads most of them; this one
 * is declared because #sec-layout-properties routes a field's OFFSET through it
 * - "a field's offset is read through the reflection of its declaration rather
 * than from the type, because it belongs to the field".
 */
/**
 * proposal-runtime-types #sec-decorator-contexts: `Reflect.Type` reflects a
 * type's own structure, and the table there says of it: "This is the ONE
 * CONTEXT THIS SPECIFICATION DEFINES; the rest are the decorators extension's."
 *
 * It is also, per decorators.md, "the one reflection target that is not also a
 * decorator context - a bare type expression carries no decorator" - so it
 * appears in the reflection signatures and nowhere in the replacement,
 * `addInitializer`, or decorator-context tables.
 *
 * The structure it produces already existed: `Reflect.getReflection(`_T_`)`
 * over a type object walks unions, intersections, tuples, arrays, objects,
 * functions, literals, parameterizations, and references. What was missing was
 * the NAME - the context by which `Reflect.getReflection.<Reflect.Type, T>()`
 * asks for it, which is the form every other context uses and the form the
 * specification writes.
 */
const typeContextDeclaration = { type: 'ReflectionContext', name: 'Type' } as unknown as ParseNode;

export function typeContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: typeContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Type',
  };
}

/**
 * `Reflect.TypeObject` - the type of a TYPE OBJECT.
 *
 * NOT a synonym for `Reflect.Type`, which is the type of a reflection NODE.
 * The two sit on opposite sides of the reflection relationship: a Type Object
 * IS a type reified as a value, and a node DESCRIBES one. Measured, a node's
 * `kind` is `"union"` and its `members` decompose, while a Type Object exposes
 * only `family` and `members` is *undefined* - and a node's members are
 * themselves Type Objects, so walking alternates between the two.
 *
 * `Reflect.typeOf` returns a Type Object, which is why its row was once
 * WITHDRAWN: naming `Reflect.Type` there would claim it returns a node.
 * #sec-reflection states the consequence - "the signature would name a type its
 * own result does not satisfy" - and the failure is a RUN-TIME one, since
 * `typeOf` being untyped makes its result `any` and assignable to anything. So
 * the row type-checked everywhere and threw at every boundary that ran.
 *
 * Registered like `Reflect.Type` and for the same reason: it is a type a
 * program may write and is NOT a decorator context, so it must reach
 * `RegisterBoundTypeRecord` ahead of the context filter.
 */
const typeObjectDeclaration = { type: 'ReflectionContext', name: 'TypeObject' } as unknown as ParseNode;

export function typeObjectRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: typeObjectDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.TypeObject',
  };
}

/**
 * proposal-runtime-types decorators.md, the CLASS family of decorator contexts.
 *
 * Each is a nominal type in the `Reflect` namespace naming a kind of
 * declaration, built the same way `ClassField` is: a sentinel declaration so
 * every writing of the name interns as one type, and a `LibraryName` the
 * decoration dispatch matches on.
 */
const classContextDeclaration = { type: 'ReflectionContext', name: 'Class' } as unknown as ParseNode;

export function classContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Class',
  };
}

const classAccessorContextDeclaration = { type: 'ReflectionContext', name: 'ClassAccessor' } as unknown as ParseNode;

export function classAccessorContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classAccessorContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassAccessor',
  };
}

const classGetterContextDeclaration = { type: 'ReflectionContext', name: 'ClassGetter' } as unknown as ParseNode;

export function classGetterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classGetterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassGetter',
  };
}

const classSetterContextDeclaration = { type: 'ReflectionContext', name: 'ClassSetter' } as unknown as ParseNode;

export function classSetterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classSetterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassSetter',
  };
}

const classMethodContextDeclaration = { type: 'ReflectionContext', name: 'ClassMethod' } as unknown as ParseNode;

export function classMethodContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classMethodContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassMethod',
  };
}

const classOperatorContextDeclaration = { type: 'ReflectionContext', name: 'ClassOperator' } as unknown as ParseNode;

export function classOperatorContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classOperatorContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassOperator',
  };
}

const classMethodParameterContextDeclaration = { type: 'ReflectionContext', name: 'ClassMethodParameter' } as unknown as ParseNode;

export function classMethodParameterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classMethodParameterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassMethodParameter',
  };
}

const classMethodReturnContextDeclaration = { type: 'ReflectionContext', name: 'ClassMethodReturn' } as unknown as ParseNode;

export function classMethodReturnContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classMethodReturnContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassMethodReturn',
  };
}

const classGetterReturnContextDeclaration = { type: 'ReflectionContext', name: 'ClassGetterReturn' } as unknown as ParseNode;

export function classGetterReturnContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classGetterReturnContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassGetterReturn',
  };
}

const classSetterParameterContextDeclaration = { type: 'ReflectionContext', name: 'ClassSetterParameter' } as unknown as ParseNode;

export function classSetterParameterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classSetterParameterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassSetterParameter',
  };
}

const classOperatorParameterContextDeclaration = { type: 'ReflectionContext', name: 'ClassOperatorParameter' } as unknown as ParseNode;

/**
 * proposal-runtime-types decorators.md: `ClassOperatorReturn`. Every other
 * callable member has a return context - ClassGetterReturn, ClassMethodReturn,
 * FunctionReturn, ObjectGetterReturn, ObjectMethodReturn - and the operator was
 * the only one without, so its return borrowed `ClassMethodReturn`. That made
 * "decorate method returns but not operator returns" unwriteable, since a
 * context IS the dispatch. An operator's return is also the one return position
 * that takes part in overload resolution: ClassOperatorReflection's `signatures`
 * are where "return-type overloads appear as multiple entries".
 */
const classOperatorReturnContextDeclaration = { type: 'ReflectionContext', name: 'ClassOperatorReturn' } as unknown as ParseNode;

export function classOperatorReturnContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classOperatorReturnContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassOperatorReturn',
  };
}

export function classOperatorParameterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classOperatorParameterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassOperatorParameter',
  };
}

const functionContextDeclaration = { type: 'ReflectionContext', name: 'Function' } as unknown as ParseNode;

export function functionContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: functionContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Function',
  };
}

const functionParameterContextDeclaration = { type: 'ReflectionContext', name: 'FunctionParameter' } as unknown as ParseNode;

export function functionParameterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: functionParameterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.FunctionParameter',
  };
}

const functionReturnContextDeclaration = { type: 'ReflectionContext', name: 'FunctionReturn' } as unknown as ParseNode;

export function functionReturnContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: functionReturnContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.FunctionReturn',
  };
}

const letContextDeclaration = { type: 'ReflectionContext', name: 'Let' } as unknown as ParseNode;

export function letContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: letContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Let',
  };
}

const constContextDeclaration = { type: 'ReflectionContext', name: 'Const' } as unknown as ParseNode;

export function constContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: constContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Const',
  };
}

const objectContextDeclaration = { type: 'ReflectionContext', name: 'Object' } as unknown as ParseNode;

export function objectContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Object',
  };
}

const objectFieldContextDeclaration = { type: 'ReflectionContext', name: 'ObjectField' } as unknown as ParseNode;

export function objectFieldContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectFieldContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ObjectField',
  };
}

const objectGetterContextDeclaration = { type: 'ReflectionContext', name: 'ObjectGetter' } as unknown as ParseNode;

export function objectGetterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectGetterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ObjectGetter',
  };
}

const objectGetterReturnContextDeclaration = { type: 'ReflectionContext', name: 'ObjectGetterReturn' } as unknown as ParseNode;

export function objectGetterReturnContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectGetterReturnContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ObjectGetterReturn',
  };
}

const objectSetterContextDeclaration = { type: 'ReflectionContext', name: 'ObjectSetter' } as unknown as ParseNode;

export function objectSetterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectSetterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ObjectSetter',
  };
}

const objectSetterParameterContextDeclaration = { type: 'ReflectionContext', name: 'ObjectSetterParameter' } as unknown as ParseNode;

export function objectSetterParameterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectSetterParameterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ObjectSetterParameter',
  };
}

const objectMethodContextDeclaration = { type: 'ReflectionContext', name: 'ObjectMethod' } as unknown as ParseNode;

export function objectMethodContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectMethodContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ObjectMethod',
  };
}

const objectMethodParameterContextDeclaration = { type: 'ReflectionContext', name: 'ObjectMethodParameter' } as unknown as ParseNode;

export function objectMethodParameterContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectMethodParameterContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ObjectMethodParameter',
  };
}

const objectMethodReturnContextDeclaration = { type: 'ReflectionContext', name: 'ObjectMethodReturn' } as unknown as ParseNode;

export function objectMethodReturnContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: objectMethodReturnContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ObjectMethodReturn',
  };
}

const blockContextDeclaration = { type: 'ReflectionContext', name: 'Block' } as unknown as ParseNode;

export function blockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: blockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Block',
  };
}

/**
 * proposal-runtime-types: a CAPTURED REGION.
 *
 * The one context that is not also a reflection: nothing reflects on a region at
 * run time, because a region does not survive to run time - it is replaced by
 * whatever its decorator returns. It exists so a replacement decorator can
 * declare that it applies to one, which is how every other position declares
 * applicability.
 */

const ifBlockContextDeclaration = { type: 'ReflectionContext', name: 'IfBlock' } as unknown as ParseNode;

export function ifBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: ifBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.IfBlock',
  };
}

const elseIfBlockContextDeclaration = { type: 'ReflectionContext', name: 'ElseIfBlock' } as unknown as ParseNode;

export function elseIfBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: elseIfBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ElseIfBlock',
  };
}

const elseBlockContextDeclaration = { type: 'ReflectionContext', name: 'ElseBlock' } as unknown as ParseNode;

export function elseBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: elseBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ElseBlock',
  };
}

const whileBlockContextDeclaration = { type: 'ReflectionContext', name: 'WhileBlock' } as unknown as ParseNode;

export function whileBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: whileBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.WhileBlock',
  };
}

const doWhileBlockContextDeclaration = { type: 'ReflectionContext', name: 'DoWhileBlock' } as unknown as ParseNode;

export function doWhileBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: doWhileBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.DoWhileBlock',
  };
}

const forBlockContextDeclaration = { type: 'ReflectionContext', name: 'ForBlock' } as unknown as ParseNode;

export function forBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: forBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ForBlock',
  };
}

const forInBlockContextDeclaration = { type: 'ReflectionContext', name: 'ForInBlock' } as unknown as ParseNode;

export function forInBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: forInBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ForInBlock',
  };
}

const forOfBlockContextDeclaration = { type: 'ReflectionContext', name: 'ForOfBlock' } as unknown as ParseNode;

export function forOfBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: forOfBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ForOfBlock',
  };
}

// proposal-runtime-types #sec-do-expression-modifications: a `do` block and a
// `do *` block are blocks, so each takes a block decorator, and each has its own
// context. Two rather than one with a flag, because what the block IS differs -
// a block in one case and a generator body in the other - which is the same
// reason `ForBlock` and `ForOfBlock` are two.
//
// They are also the first block contexts that COULD admit a return replacement,
// since every other block produces nothing and these two produce a value and a
// generator. The exclusion of blocks from replacement was never about their
// being structural positions; it was about their having nothing to replace.
const doBlockContextDeclaration = { type: 'ReflectionContext', name: 'DoBlock' } as unknown as ParseNode;

export function doBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: doBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.DoBlock',
  };
}

const doGeneratorBlockContextDeclaration = { type: 'ReflectionContext', name: 'DoGeneratorBlock' } as unknown as ParseNode;

export function doGeneratorBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: doGeneratorBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.DoGeneratorBlock',
  };
}

// proposal-runtime-types: decorators.md's `MatchArmBlockReflection`, the twelfth
// block context. It was the one member of the family with no context object
// while the other eleven had one - the `match` expression is implemented, so
// this was a missing reflection rather than a missing feature.
//
// It carries more than its siblings: `subject`, `pattern` and `guard` beside
// `block`. A PATTERN is the interesting one, because it is the only member of
// any reflection that has no runtime form at all - a pattern is not a value, so
// tokens are the only way a decorator could ever see one.
const matchArmBlockContextDeclaration = { type: 'ReflectionContext', name: 'MatchArmBlock' } as unknown as ParseNode;

export function matchArmBlockContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: matchArmBlockContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.MatchArmBlock',
  };
}

const interfaceContextDeclaration = { type: 'ReflectionContext', name: 'Interface' } as unknown as ParseNode;

/**
 * #sec-reflection-shape-interface: the target that reflects an interface
 * declaration, as `Reflect.Class` reflects a class and `Reflect.Enum` an enum.
 */
export function interfaceContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: interfaceContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Interface',
  };
}

const enumContextDeclaration = { type: 'ReflectionContext', name: 'Enum' } as unknown as ParseNode;

export function enumContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: enumContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Enum',
  };
}

const enumEnumeratorContextDeclaration = { type: 'ReflectionContext', name: 'EnumEnumerator' } as unknown as ParseNode;

export function enumEnumeratorContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: enumEnumeratorContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.EnumEnumerator',
  };
}

const tupleContextDeclaration = { type: 'ReflectionContext', name: 'Tuple' } as unknown as ParseNode;

export function tupleContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: tupleContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Tuple',
  };
}

const recordContextDeclaration = { type: 'ReflectionContext', name: 'Record' } as unknown as ParseNode;

export function recordContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: recordContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.Record',
  };
}

const classFieldContextDeclaration = { type: 'ReflectionContext', name: 'ClassField' } as unknown as ParseNode;

export function classFieldContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classFieldContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassField',
  };
}

/**
 * proposal-runtime-types #sec-reflection-shape-class-field-layout: the LAYOUT
 * view of a field, which is a different reflection from the declaration one and
 * now has a different name to be reached by.
 *
 * Both were `Reflect.ClassField` - memorylayout.md reached the placement through
 * it and decorators.md named its decorator context by it - so one retrieval
 * expression answered two shapes depending on which document a reader had open.
 * Like Reflect.Type this is a reflection context and NOT a decorator context:
 * nothing decorates a placement.
 */
const classFieldLayoutContextDeclaration = { type: 'ReflectionContext', name: 'ClassFieldLayout' } as unknown as ParseNode;

export function classFieldLayoutContextRecord(): TypeRecord {
  return {
    Kind: 'nominal',
    Declaration: classFieldLayoutContextDeclaration,
    Arguments: [],
    LibraryName: 'Reflect.ClassFieldLayout',
  };
}

export function bootstrapReflectClassField(realmRec: Realm) {
  if (!surroundingAgent.feature('runtime-types')) {
    return;
  }
  const reflect = realmRec.Intrinsics['%Reflect%'];
  X(reflect.DefineOwnProperty(Value('Type'), Descriptor({
    Value: GetTypeObject(typeContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('TypeObject'), Descriptor({
    Value: GetTypeObject(typeObjectRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Class'), Descriptor({
    Value: GetTypeObject(classContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassAccessor'), Descriptor({
    Value: GetTypeObject(classAccessorContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassGetter'), Descriptor({
    Value: GetTypeObject(classGetterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassSetter'), Descriptor({
    Value: GetTypeObject(classSetterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassMethod'), Descriptor({
    Value: GetTypeObject(classMethodContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassOperator'), Descriptor({
    Value: GetTypeObject(classOperatorContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassMethodParameter'), Descriptor({
    Value: GetTypeObject(classMethodParameterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassMethodReturn'), Descriptor({
    Value: GetTypeObject(classMethodReturnContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassGetterReturn'), Descriptor({
    Value: GetTypeObject(classGetterReturnContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassSetterParameter'), Descriptor({
    Value: GetTypeObject(classSetterParameterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassOperatorReturn'), Descriptor({
    Value: GetTypeObject(classOperatorReturnContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassOperatorParameter'), Descriptor({
    Value: GetTypeObject(classOperatorParameterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Function'), Descriptor({
    Value: GetTypeObject(functionContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('FunctionParameter'), Descriptor({
    Value: GetTypeObject(functionParameterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('FunctionReturn'), Descriptor({
    Value: GetTypeObject(functionReturnContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Let'), Descriptor({
    Value: GetTypeObject(letContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Const'), Descriptor({
    Value: GetTypeObject(constContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Object'), Descriptor({
    Value: GetTypeObject(objectContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ObjectField'), Descriptor({
    Value: GetTypeObject(objectFieldContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ObjectGetter'), Descriptor({
    Value: GetTypeObject(objectGetterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ObjectGetterReturn'), Descriptor({
    Value: GetTypeObject(objectGetterReturnContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ObjectSetter'), Descriptor({
    Value: GetTypeObject(objectSetterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ObjectSetterParameter'), Descriptor({
    Value: GetTypeObject(objectSetterParameterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ObjectMethod'), Descriptor({
    Value: GetTypeObject(objectMethodContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ObjectMethodParameter'), Descriptor({
    Value: GetTypeObject(objectMethodParameterContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ObjectMethodReturn'), Descriptor({
    Value: GetTypeObject(objectMethodReturnContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Block'), Descriptor({
    Value: GetTypeObject(blockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('IfBlock'), Descriptor({
    Value: GetTypeObject(ifBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ElseIfBlock'), Descriptor({
    Value: GetTypeObject(elseIfBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ElseBlock'), Descriptor({
    Value: GetTypeObject(elseBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('WhileBlock'), Descriptor({
    Value: GetTypeObject(whileBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('DoWhileBlock'), Descriptor({
    Value: GetTypeObject(doWhileBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ForBlock'), Descriptor({
    Value: GetTypeObject(forBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ForInBlock'), Descriptor({
    Value: GetTypeObject(forInBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ForOfBlock'), Descriptor({
    Value: GetTypeObject(forOfBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('DoBlock'), Descriptor({
    Value: GetTypeObject(doBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('DoGeneratorBlock'), Descriptor({
    Value: GetTypeObject(doGeneratorBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('MatchArmBlock'), Descriptor({
    Value: GetTypeObject(matchArmBlockContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Interface'), Descriptor({
    Value: GetTypeObject(interfaceContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Enum'), Descriptor({
    Value: GetTypeObject(enumContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('EnumEnumerator'), Descriptor({
    Value: GetTypeObject(enumEnumeratorContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Tuple'), Descriptor({
    Value: GetTypeObject(tupleContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('Record'), Descriptor({
    Value: GetTypeObject(recordContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassField'), Descriptor({
    Value: GetTypeObject(classFieldContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  X(reflect.DefineOwnProperty(Value('ClassFieldLayout'), Descriptor({
    Value: GetTypeObject(classFieldLayoutContextRecord(), realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  // The value side of the same table: register every context under the name it
  // was just bound to, so that a reflection object can REPORT its context type
  // and the ordinary overload machinery can select on it.
  RegisterReflectionContexts(reflect);
}

/**
 * #sec-layout-properties: the reflection of a class FIELD reports an `offset`
 * and a `byteLength`, "the `offsetof` a serializer, a placement construction, or
 * a vertex attribute descriptor needs". The placement is already computed - the
 * class layout walk records every field's offset at declaration - so this reads
 * what is there rather than walking again.
 */
export function ClassFieldReflection(classRecord: TypeRecord, name: string, realmRec: Realm): ValueCompletion {
  const constructor = (classRecord as { Constructor?: { InstanceLayout?: ClassLayout | null } }).Constructor;
  // #sec-value-classes: only a value class carries a layout, so a class held by reference has
  // none here, as it has none for `hasLayout`, a placement `new` or a decorator's `offset`.
  const layout = constructor?.InstanceLayout ?? null;
  const placement = layout ? layout.fields.find((f) => f.key === name) : undefined;
  // TWO SOURCES, ONE READ. The DECLARATION record says what the field was
  // declared as - and reaches a field on a class with no layout, which is every
  // class carrying an untyped one. The LAYOUT says where it sits, and only a
  // laid-out class has that to say. Reading one without the other is what left
  // these as two paths that disagreed: a declared field on a `dynamic`-shaped
  // class was unreflectable although the record held it.
  const declaration = MemberDeclarationOf(constructor as unknown as Value, name);
  if (!placement && declaration === undefined) {
    return Throw.TypeError('$1 is not a field of this type', Value(name));
  }
  const obj = OrdinaryObjectCreate(realmRec.Intrinsics['%Object.prototype%']);
  // proposal-runtime-types #sec-reflection-shape-rules: `kind` names the CONTEXT
  // that produced the reflection. This read `'field'`, the one place a shape
  // reported something other than its context name.
  X(CreateDataProperty(obj, Value('kind'), Value('ClassFieldLayout')));
  // #sec-reflection-shape-class-field-layout: this carries no `static`,
  // `private`, or `protected`. Those are facts about the DECLARATION and the
  // ClassField reflection reports them; duplicating them here is what let the
  // two shapes look like variants of one thing rather than answers to different
  // questions.
  if (!placement) {
    // #sec-reflection-shape-class-field-layout: "It is a *TypeError* exception where _T_ has no
    // layout: asking a class with none for a field's placement is the mistake, as reading
    // `byteLength` from a `string` is." This returned the reflection with its placement absent,
    // so `.offset` read *undefined* and a serializer went on with it. A class not declared
    // `value` has no layout (#sec-value-classes), which makes this the answer for the ordinary
    // class and no longer only for one with an untyped field.
    return Throw.TypeError('this type has no layout, so its field $1 has no placement', Value(name));
  }
  // The field this describes. Redundant when fetched BY name and necessary when
  // the whole set is enumerated, which is the form that reads a layout out.
  X(CreateDataProperty(obj, Value('name'), Value(name)));
  X(CreateDataProperty(obj, Value('offset'), Value(placement.offset)));
  X(CreateDataProperty(obj, Value('byteLength'), Value(placement.layout.byteLength)));
  X(CreateDataProperty(obj, Value('bitLength'), Value(placement.layout.bitLength)));
  X(CreateDataProperty(obj, Value('alignment'), Value(placement.layout.alignment)));
  // #sec-layout-control: `offsetBit` "places it that many bits from the start
  // of the allocation, which is what fixes bit order exactly". A bit-field has
  // no byte address of its own - which is why a reference to one is refused -
  // so the bit position is the placement a wire format actually needs, and
  // `offset` beside it names the byte that contains it.
  X(CreateDataProperty(obj, Value('offsetBit'), Value(placement.offsetBit)));
  X(CreateDataProperty(obj, Value('isBitField'), placement.isBitField ? Value.true : Value.false));
  return obj;
}

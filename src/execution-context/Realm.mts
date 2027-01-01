import { rememberOperations } from '../reactivity/collector.mts';
import { bootstrapWhere } from '../intrinsics/Where.mts';
import { RememberWhereLibrary } from '../type-system/where-predicates.mts';
import { RememberFragmentBuiltIns } from '../type-system/fragment-library.mts';
import { RememberLibraryOperations } from '../type-system/library-operation-origin.mts';
import { AddRestrictedFunctionProperties, type Intrinsics } from '../abstract-ops/realms.mts';
import { RegisterGenericBuiltin } from '../type-system/generic-builtins.mts';
import { IsArraySearch, IsStringSearch, RegisterSearch } from '../type-system/searches.mts';
import { bootstrapAggregateError } from '../intrinsics/AggregateError.mts';
import { bootstrapAggregateErrorPrototype } from '../intrinsics/AggregateErrorPrototype.mts';
import { bootstrapAbstractModuleSource } from '../intrinsics/AbstractModuleSource.mts';
import { bootstrapArray } from '../intrinsics/Array.mts';
import { bootstrapArrayBuffer } from '../intrinsics/ArrayBuffer.mts';
import { bootstrapArrayBufferPrototype } from '../intrinsics/ArrayBufferPrototype.mts';
import { bootstrapArrayIteratorPrototype } from '../intrinsics/ArrayIteratorPrototype.mts';
import { bootstrapArrayPrototype } from '../intrinsics/ArrayPrototype.mts';
import { bootstrapAsyncFromSyncIteratorPrototype } from '../intrinsics/AsyncFromSyncIteratorPrototype.mts';
import { bootstrapAsyncFunction } from '../intrinsics/AsyncFunction.mts';
import { bootstrapAsyncFunctionPrototype } from '../intrinsics/AsyncFunctionPrototype.mts';
import { bootstrapAsyncGeneratorFunction } from '../intrinsics/AsyncGeneratorFunction.mts';
import { bootstrapAsyncGeneratorFunctionPrototype } from '../intrinsics/AsyncGeneratorFunctionPrototype.mts';
import { bootstrapAsyncGeneratorFunctionPrototypePrototype } from '../intrinsics/AsyncGeneratorFunctionPrototypePrototype.mts';
import { bootstrapAsyncIteratorPrototype } from '../intrinsics/AsyncIteratorPrototype.mts';
import { bootstrapAsyncDisposableStack } from '../intrinsics/AsyncDisposableStack.mts';
import { bootstrapAsyncDisposableStackPrototype } from '../intrinsics/AsyncDisposableStackPrototype.mts';
import { bootstrapBigInt } from '../intrinsics/BigInt.mts';
import { bootstrapBigIntPrototype } from '../intrinsics/BigIntPrototype.mts';
import { bootstrapBoolean } from '../intrinsics/Boolean.mts';
import { bootstrapBooleanPrototype } from '../intrinsics/BooleanPrototype.mts';
import { bootstrapDataView } from '../intrinsics/DataView.mts';
import { bootstrapDataViewPrototype } from '../intrinsics/DataViewPrototype.mts';
import { bootstrapDate } from '../intrinsics/Date.mts';
import { bootstrapDatePrototype } from '../intrinsics/DatePrototype.mts';
import { bootstrapDisposableStack } from '../intrinsics/DisposableStack.mts';
import { bootstrapDisposableStackPrototype } from '../intrinsics/DisposableStackPrototype.mts';
import { bootstrapError } from '../intrinsics/Error.mts';
import { bootstrapErrorPrototype } from '../intrinsics/ErrorPrototype.mts';
import { bootstrapEval } from '../intrinsics/eval.mts';
import { bootstrapFinalizationRegistry } from '../intrinsics/FinalizationRegistry.mts';
import { bootstrapFinalizationRegistryPrototype } from '../intrinsics/FinalizationRegistryPrototype.mts';
import { bootstrapForInIteratorPrototype } from '../intrinsics/ForInIteratorPrototype.mts';
import { bootstrapRangePrototype, bootstrapRangeIteratorPrototype } from '../intrinsics/Range.mts';
import { bootstrapRational, bootstrapRationalPrototype } from '../intrinsics/Rational.mts';
import { bootstrapComplex, bootstrapComplexPrototype } from '../intrinsics/Complex.mts';
import { bootstrapFloat128, bootstrapFloat128Prototype } from '../intrinsics/Float128.mts';
import { bootstrapDecimal, bootstrapDecimalPrototype } from '../intrinsics/Decimal.mts';
import { bootstrapTokenStream, bootstrapTokenStreamPrototype } from '../intrinsics/TokenStream.mts';
import { bootstrapFunction } from '../intrinsics/Function.mts';
import { bootstrapFunctionPrototype } from '../intrinsics/FunctionPrototype.mts';
import { bootstrapGeneratorFunction } from '../intrinsics/GeneratorFunction.mts';
import { bootstrapGeneratorFunctionPrototype } from '../intrinsics/GeneratorFunctionPrototype.mts';
import { bootstrapGeneratorFunctionPrototypePrototype } from '../intrinsics/GeneratorFunctionPrototypePrototype.mts';
import { bootstrapIsFinite } from '../intrinsics/isFinite.mts';
import { bootstrapIsNaN } from '../intrinsics/isNaN.mts';
import { bootstrapIterator } from '../intrinsics/Iterator.mts';
import { bootstrapIteratorHelperPrototype } from '../intrinsics/IteratorHelperPrototype.mts';
import { bootstrapIteratorPrototype } from '../intrinsics/IteratorPrototype.mts';
import { bootstrapJSON } from '../intrinsics/JSON.mts';
import { bootstrapMap } from '../intrinsics/Map.mts';
import { bootstrapMapIteratorPrototype } from '../intrinsics/MapIteratorPrototype.mts';
import { RememberIterationIntrinsics } from '../type-system/array-intrinsics.mts';
import { bootstrapMapPrototype } from '../intrinsics/MapPrototype.mts';
import { bootstrapMath } from '../intrinsics/Math.mts';
import { bootstrapNativeError } from '../intrinsics/NativeError.mts';
import { bootstrapStaticTypeErrorPrototype } from '../intrinsics/StaticTypeErrorPrototype.mts';
import { bootstrapStaticTypeError } from '../intrinsics/StaticTypeError.mts';
import { bootstrapNumber } from '../intrinsics/Number.mts';
import { bootstrapNumberPrototype } from '../intrinsics/NumberPrototype.mts';
import { bootstrapObject } from '../intrinsics/Object.mts';
import { makeObjectPrototype, bootstrapObjectPrototype } from '../intrinsics/ObjectPrototype.mts';
import { bootstrapParseFloat } from '../intrinsics/parseFloat.mts';
import { bootstrapStructuredClone } from '../intrinsics/structuredClone.mts';
import { bootstrapParseInt } from '../intrinsics/parseInt.mts';
import { bootstrapPromise } from '../intrinsics/Promise.mts';
import { bootstrapPromisePrototype } from '../intrinsics/PromisePrototype.mts';
import { bootstrapProxy } from '../intrinsics/Proxy.mts';
import { bootstrapReflect, bootstrapReflectClassField } from '../intrinsics/Reflect.mts';
import { bootstrapComposite } from '../intrinsics/Composite.mts';
import { bootstrapAbortController } from '../intrinsics/AbortController.mts';
import { bootstrapAtomics } from '../intrinsics/Atomics.mts';
import { bootstrapSynchronization } from '../intrinsics/Synchronization.mts';
import { bootstrapThread } from '../intrinsics/Thread.mts';
import { bootstrapStringPattern } from '../intrinsics/StringPattern.mts';
import { bootstrapBrand } from '../intrinsics/Brand.mts';
import { bindRangeEnumGlobals } from '../intrinsics/RangeEnums.mts';
import { bindMetadataInterfaceGlobals } from '../intrinsics/MetadataInterfaces.mts';
import { builtinTypeRecord } from '../type-system/records.mts';
import { GetTypeObject } from '../type-system/intern.mts';
import { iterationInterfaceRecord, protocolDeclarationRecord, getParsedIdentityDeclaration } from '../type-system/iteration-types.mts';
import { bootstrapEnumPrototype } from '../intrinsics/EnumPrototype.mts';
import { bootstrapTypePrototype } from '../intrinsics/TypePrototype.mts';
import { bootstrapRegExp } from '../intrinsics/RegExp.mts';
import { bootstrapRegExpPrototype } from '../intrinsics/RegExpPrototype.mts';
import { bootstrapRegExpStringIteratorPrototype } from '../intrinsics/RegExpStringIteratorPrototype.mts';
import { bootstrapSet } from '../intrinsics/Set.mts';
import { bootstrapSetIteratorPrototype } from '../intrinsics/SetIteratorPrototype.mts';
import { bootstrapSetPrototype } from '../intrinsics/SetPrototype.mts';
import { bootstrapShadowRealm } from '../intrinsics/ShadowRealm.mts';
import { bootstrapShadowRealmPrototype } from '../intrinsics/ShadowRealmPrototype.mts';
import { bootstrapString } from '../intrinsics/String.mts';
import { bootstrapStringIteratorPrototype } from '../intrinsics/StringIteratorPrototype.mts';
import { bootstrapStringPrototype } from '../intrinsics/StringPrototype.mts';
import { bootstrapSymbol } from '../intrinsics/Symbol.mts';
import { bootstrapSymbolPrototype } from '../intrinsics/SymbolPrototype.mts';
import { bootstrapSuppressedError } from '../intrinsics/SuppressedError.mts';
import { bootstrapSuppressedErrorPrototype } from '../intrinsics/SuppressedErrorPrototype.mts';
import { bootstrapThrowTypeError } from '../intrinsics/ThrowTypeError.mts';
import { bootstrapTypedArray } from '../intrinsics/TypedArray.mts';
import { bootstrapUint8Array } from '../intrinsics/TypedArray_Uint8Array.mts';
import { bootstrapTypedArrayConstructors } from '../intrinsics/TypedArrayConstructors.mts';
import { bootstrapTypedArrayPrototype } from '../intrinsics/TypedArrayPrototype.mts';
import { bootstrapTypedArrayPrototypes } from '../intrinsics/TypedArrayPrototypes.mts';
import { bootstrapURIHandling } from '../intrinsics/URIHandling.mts';
import { bootstrapWeakMap } from '../intrinsics/WeakMap.mts';
import { bootstrapWeakMapPrototype } from '../intrinsics/WeakMapPrototype.mts';
import { bootstrapSoA } from '../intrinsics/SoA.mts';
import { bootstrapSoAPrototype } from '../intrinsics/SoAPrototype.mts';
import { bootstrapWeakRef } from '../intrinsics/WeakRef.mts';
import { bootstrapWeakRefPrototype } from '../intrinsics/WeakRefPrototype.mts';
import { bootstrapWeakSet } from '../intrinsics/WeakSet.mts';
import { bootstrapWeakSetPrototype } from '../intrinsics/WeakSetPrototype.mts';
import { bootstrapWrapForValidIteratorPrototype } from '../intrinsics/WrapForValidIteratorPrototype.mts';
import { bootstrapTemporal } from '../intrinsics/Temporal/Temporal.mts';
import { RegisterTemporalTypeSources } from '../intrinsics/Temporal/type-sources.mts';
import { registerIntrinsicNamespace } from '../type-system/intrinsic-generics.mts';
import { BindTypeName } from './TypeNames.mts';
import {
  type ObjectValue, type GlobalEnvironmentRecord, type ParseNode, type LoadedModuleRequestRecord, type ManagedRealmHostDefined, type GCMarker,
  ManagedRealm,
  type Mutable,
  DefinePropertyOrThrow,
  Descriptor,
  F as toNumberValue,
  JSStringValue,
  Value,
  wellKnownSymbols,
  X,
  OrdinaryObjectCreate,
  surroundingAgent,
} from '#self';

/** https://tc39.es/ecma262/#sec-code-realms */
export abstract class Realm {
  abstract readonly AgentSignifier: unknown;

  abstract readonly Intrinsics: Intrinsics;

  abstract readonly GlobalObject: ObjectValue;

  abstract readonly GlobalEnv: GlobalEnvironmentRecord;

  abstract readonly TemplateMap: { Site: ParseNode.TemplateLiteral; Array: ObjectValue; }[];

  /**
   * proposal-runtime-types: the value each |ConstantExpression| site has been
   * evaluated to, in this realm.
   *
   * The same shape as [[TemplateMap]] and for the same reason: a construct
   * whose value belongs to its SITE rather than to an evaluation of it. A
   * tagged template's strings array is one; `constant { }` generalizes it from
   * a frozen List of Strings to the value of a Block.
   */
  abstract readonly ConstantMap: { Site: ParseNode; Value: Value; }[];

  readonly LoadedModules: LoadedModuleRequestRecord[] = [];

  abstract readonly HostDefined: ManagedRealmHostDefined;

  // NON-SPEC
  abstract randomState: undefined | BigUint64Array;

  mark(m: GCMarker) {
    m(this.GlobalObject);
    m(this.GlobalEnv);
    for (const v of Object.values(this.Intrinsics)) {
      m(v);
    }
    for (const v of Object.values(this.TemplateMap)) {
      m(v);
    }
    for (const v of this.LoadedModules) {
      m(v.Module);
    }
  }
}

/** https://tc39.es/ecma262/pr/3728/#sec-makerealm */
export function MakeRealm(...args: ConstructorParameters<typeof ManagedRealm>) {
  return new ManagedRealm(...args).topContext;
}

/** https://tc39.es/ecma262/#sec-createintrinsics */
export function CreateIntrinsics(realmRec: Realm) {
  const intrinsics = Object.create(null);
  (realmRec as Mutable<Realm>).Intrinsics = intrinsics;
  makeObjectPrototype(realmRec);

  bootstrapFunctionPrototype(realmRec);
  bootstrapObjectPrototype(realmRec);
  bootstrapThrowTypeError(realmRec);

  bootstrapEval(realmRec);
  bootstrapIsFinite(realmRec);
  bootstrapIsNaN(realmRec);
  bootstrapParseFloat(realmRec);
  bootstrapStructuredClone(realmRec);
  bootstrapParseInt(realmRec);
  bootstrapURIHandling(realmRec);

  bootstrapObject(realmRec);

  bootstrapErrorPrototype(realmRec);
  bootstrapError(realmRec);
  bootstrapNativeError(realmRec);
  bootstrapAggregateErrorPrototype(realmRec);
  bootstrapAggregateError(realmRec);
  // AFTER `bootstrapNativeError`, which creates `%SyntaxError%` and
  // `%SyntaxError.prototype%` - both are this pair's [[Prototype]].
  bootstrapStaticTypeErrorPrototype(realmRec);
  bootstrapStaticTypeError(realmRec);
  bootstrapSuppressedErrorPrototype(realmRec);
  bootstrapSuppressedError(realmRec);

  bootstrapFunction(realmRec);
  bootstrapAbstractModuleSource(realmRec);

  bootstrapIteratorPrototype(realmRec);
  bootstrapIterator(realmRec);
  bootstrapIteratorHelperPrototype(realmRec);
  bootstrapWrapForValidIteratorPrototype(realmRec);

  bootstrapAsyncIteratorPrototype(realmRec);
  bootstrapDisposableStackPrototype(realmRec);
  bootstrapDisposableStack(realmRec);
  bootstrapAsyncDisposableStackPrototype(realmRec);
  bootstrapAsyncDisposableStack(realmRec);
  bootstrapArrayIteratorPrototype(realmRec);
  bootstrapMapIteratorPrototype(realmRec);
  bootstrapSetIteratorPrototype(realmRec);
  bootstrapStringIteratorPrototype(realmRec);
  bootstrapRegExpStringIteratorPrototype(realmRec);
  bootstrapForInIteratorPrototype(realmRec);

  bootstrapStringPrototype(realmRec);
  bootstrapString(realmRec);

  bootstrapArrayPrototype(realmRec);
  bootstrapArray(realmRec);

  bootstrapBooleanPrototype(realmRec);
  bootstrapBoolean(realmRec);

  bootstrapNumberPrototype(realmRec);
  bootstrapNumber(realmRec);

  bootstrapBigIntPrototype(realmRec);
  bootstrapBigInt(realmRec);

  bootstrapSymbolPrototype(realmRec);
  bootstrapSymbol(realmRec);

  bootstrapPromisePrototype(realmRec);
  bootstrapPromise(realmRec);

  bootstrapProxy(realmRec);

  bootstrapReflect(realmRec);
  // proposal-runtime-types (composites.md): a global, feature-gated.
  if (surroundingAgent.feature('runtime-types')) {
    bootstrapComposite(realmRec);
    // proposal-runtime-types #sec-thread-cancellation: AbortSignal is WHATWG and
    // not 262, so the clause refers to it rather than defining it. A host running
    // the threading extension has to supply one; this is the minimum that lets the
    // cancellation rules run, and a real host's object replaces it unchanged.
    bootstrapAbortController(realmRec);
    // proposal-runtime-types #sec-threading-atomics: the Atomics operations over
    // typed values. Feature-gated, and only the reference shape so far.
    bootstrapAtomics(realmRec);
    // proposal-runtime-types #sec-threading-synchronization: Lock, Condition,
    // and ThreadLocal.
    bootstrapSynchronization(realmRec);
    // proposal-runtime-types #sec-threading-parallel-iteration.
    bootstrapThread(realmRec);
  }
  bootstrapTypePrototype(realmRec);
  // proposal-runtime-types: an enum's Type Object gets %Enum.prototype%, which
  // inherits from %Type.prototype%, so it follows it.
  bootstrapEnumPrototype(realmRec);
  // proposal-runtime-types: needs %Type.prototype%, so it follows it.
  // proposal-runtime-types: the ClassField reflection context, a type, so it
  // follows %Type.prototype% for the same reason the `never` Type Object does.
  bootstrapReflectClassField(realmRec);
  // proposal-runtime-types (soa.md): the structure-of-arrays container.
  bootstrapSoAPrototype(realmRec);
  bootstrapSoA(realmRec);
  // proposal-runtime-types: a meta type this specification declares rather than
  // a program. Needs %Type.prototype% too, so it follows it.
  bootstrapStringPattern(realmRec);
  bootstrapWhere(realmRec);
  bootstrapBrand(realmRec);

  bootstrapMath(realmRec);

  bootstrapDatePrototype(realmRec);
  bootstrapDate(realmRec);

  bootstrapRegExpPrototype(realmRec);
  bootstrapRegExp(realmRec);

  bootstrapSetPrototype(realmRec);
  bootstrapSet(realmRec);

  bootstrapMapPrototype(realmRec);
  bootstrapMap(realmRec);

  bootstrapGeneratorFunctionPrototypePrototype(realmRec);
  bootstrapGeneratorFunctionPrototype(realmRec);
  bootstrapGeneratorFunction(realmRec);

  bootstrapAsyncFunctionPrototype(realmRec);
  bootstrapAsyncFunction(realmRec);

  bootstrapAsyncGeneratorFunctionPrototypePrototype(realmRec);
  bootstrapAsyncGeneratorFunctionPrototype(realmRec);
  bootstrapAsyncGeneratorFunction(realmRec);

  bootstrapAsyncFromSyncIteratorPrototype(realmRec);

  bootstrapArrayBufferPrototype(realmRec);
  bootstrapArrayBuffer(realmRec);

  bootstrapTypedArrayPrototype(realmRec);
  bootstrapTypedArray(realmRec);
  bootstrapTypedArrayPrototypes(realmRec);
  bootstrapTypedArrayConstructors(realmRec);
  bootstrapUint8Array(realmRec);

  bootstrapDataViewPrototype(realmRec);
  bootstrapDataView(realmRec);

  bootstrapJSON(realmRec);

  bootstrapWeakMapPrototype(realmRec);
  bootstrapWeakMap(realmRec);
  bootstrapWeakSetPrototype(realmRec);
  bootstrapWeakSet(realmRec);

  bootstrapWeakRefPrototype(realmRec);
  bootstrapWeakRef(realmRec);

  bootstrapFinalizationRegistryPrototype(realmRec);
  bootstrapFinalizationRegistry(realmRec);

  bootstrapShadowRealmPrototype(realmRec);
  bootstrapShadowRealm(realmRec);

  if (surroundingAgent.feature('temporal')) {
    bootstrapTemporal(realmRec);
  }

  AddRestrictedFunctionProperties(intrinsics['%Function.prototype%'], realmRec);

  RememberLibraryOperations(realmRec);
  RememberWhereLibrary(realmRec);
  RememberFragmentBuiltIns(realmRec);
  return intrinsics;
}

/** https://tc39.es/ecma262/#sec-setdefaultglobalbindings */
/**
 * Bind `Identity` for a realm whose prelude has just run.
 *
 * `SetDefaultGlobalBindings` binds it from the parsed-declaration registry, but
 * runs BEFORE the prelude that fills the registry, so the first realm in a
 * process bound nothing. Every later realm worked only because the first realm's
 * prelude had left the registry populated - the realm that paid did not benefit,
 * and the ones that benefited were reading another realm's parsed node.
 *
 * Re-binding after the prelude fixes the first half of that. The registry being
 * shared across realms at all is the second half and is not addressed here.
 */
export function BindParsedIdentityGlobal(realmRec: Realm) {
  const record = getParsedIdentityDeclaration(realmRec as object);
  if (!record) {
    return;
  }
  const global = realmRec.GlobalObject;
  if (!global) {
    return;
  }
  X(global.DefineOwnProperty(Value('Identity'), Descriptor({
    Value: GetTypeObject(record, realmRec),
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.true,
  })));
}

export function SetDefaultGlobalBindings(realmRec: Realm) {
  const global = realmRec.GlobalObject;

  // proposal-runtime-types #sec-value-types: the type names are global
  // bindings of their interned Type Objects.
  if (surroundingAgent.feature('runtime-types')) {
    // proposal-runtime-types (ranges.md): the Range value type's prototypes, and
    // a minimal global `Range` whose `prototype` is %Range.prototype% so that
    // `Range` is usable as a type (IsOfType walks the prototype chain of the named
    // global). The full Range class (its `Range.<T, I>` generics, the Interval
    // enum, the static `of`, and the `uint8.<1..=6>` bounds desugaring) is the
    // extension's deferred remainder.
    bootstrapRangeIteratorPrototype(realmRec);
    bootstrapRangePrototype(realmRec);
    rememberOperations(realmRec);
    // proposal-runtime-types (rational.md): the rational value type and its global.
    bootstrapRationalPrototype(realmRec);
    bootstrapRational(realmRec);
    bootstrapComplexPrototype(realmRec);
    bootstrapComplex(realmRec);
    bootstrapFloat128Prototype(realmRec);
    bootstrapFloat128(realmRec);
    bootstrapDecimalPrototype(realmRec);
    bootstrapDecimal(realmRec);
    bootstrapTokenStreamPrototype(realmRec);
    bootstrapTokenStream(realmRec);
    X(global.DefineOwnProperty(Value('TokenStream'), Descriptor({
      Value: realmRec.Intrinsics['%TokenStream%'],
      Writable: Value.true,
      Enumerable: Value.false,
      Configurable: Value.true,
    })));
    const rangeGlobal = OrdinaryObjectCreate(realmRec.Intrinsics['%Object.prototype%']);
    X(rangeGlobal.DefineOwnProperty(Value('prototype'), Descriptor({
      Value: realmRec.Intrinsics['%Range.prototype%'],
      Writable: Value.false,
      Enumerable: Value.false,
      Configurable: Value.false,
    })));
    registerIntrinsicNamespace(realmRec, 'Range', rangeGlobal);
    X(global.DefineOwnProperty(Value('Range'), Descriptor({
      Value: rangeGlobal,
      Writable: Value.true,
      Enumerable: Value.false,
      Configurable: Value.true,
    })));
    // proposal-runtime-types (#sec-ranges): `Bound` and `Interval`, bound both
    // globally and on `Range`, which is how ranges.md writes them.
    bindRangeEnumGlobals(realmRec);
    for (const name of [
      'any', 'never', 'boolean1',
      // proposal-runtime-types #sec-the-type-type: `type` binds too, so a Type
      // Object is nameable where a value is expected - `m.set(type, ...)`, and
      // the clause's own recursive case that `type` is a value of `type`.
      'type',
      // proposal-runtime-types: the primitive type names bind as global
      // type-values too, so `HelloWorld === string` and the like work in
      // expression position, not only the numeric value types.
      'string', 'number', 'boolean', 'bigint', 'symbol', 'object',
      // The two bound types, so `T extends value` and `T extends plain` name
      // something in a type position and `Reflect.isAssignable(T, value)` in an
      // expression one.
      'value', 'plain',
      'int8', 'int16', 'int32', 'int64', 'int128',
      'uint8', 'uint16', 'uint32', 'uint64', 'uint128',
      'float16', 'float32', 'float64', 'float128',
      'decimal32', 'decimal64', 'decimal128',
      // proposal-runtime-types #sec-complex-numbers: the width-named complex
      // shorthands bind like the other numeric type names, so `complex64(z)`
      // names something to call - "`complex64` and `complex128` convert to and
      // from `complex` explicitly and not implicitly, exactly as `float32` and
      // `float64` convert to and from `number`".
      'complex32', 'complex64', 'complex128', 'complex256',
      // Rational widths are explicit aliases; complex retains its declared
      // number default. Every binding is the canonical concrete Type Object.
      'rational8', 'rational16', 'rational32', 'rational64', 'rational128', 'complex',
      // proposal-runtime-types #sec-vector-types: the SIMD shorthands, so
      // `float32x4(1, 2, 3, 4)` names something to call. They are GENERATED
      // rather than listed because builtinTypeRecord decides which exist by
      // regex - a name exists exactly where the lanes fill a register - and a
      // hand-written list here would drift from that rule the first time a
      // width was added.
      ...['int', 'uint', 'float'].flatMap((base) => [8, 16, 32, 64].flatMap(
        (width) => [2, 4, 8, 16, 32].map((lanes) => `${base}${width}x${lanes}`),
      )),
      'boolean2', 'boolean4', 'boolean8', 'boolean16', 'boolean32', 'boolean64',
      ...[8, 16, 32, 64].flatMap((width) => [2, 4, 8, 16].map((lanes) => `boolean${width}x${lanes}`)),
    ]) {
      const record = builtinTypeRecord(name);
      if (record) {
        // proposal-runtime-types #sec-type-names: into the realm's type-name
        // environment, NOT onto the global object. A global property is shared by
        // every source text of the realm, and the clause makes admitting a
        // property of the source text - see `TypeNames.mts`.
        BindTypeName(realmRec, name, GetTypeObject(record, realmRec));
      }
    }

    // proposal-runtime-types #sec-iteration-types: the iteration interfaces are
    // bound for the same reason the numeric type names are - a type is a value,
    // and an annotation on an object-literal initializer is RESOLVED AS ONE,
    // because the type has to be in hand before the literal is checked against
    // it. Without a binding, `const r: IteratorResult.<uint8, void> = { … }`
    // reports the name undefined while the same annotation on a parameter
    // resolves through a resolver and works.
    //
    // `Iterator` is already a global - iterator helpers made it one - and was
    // the control that identified this: it is the one name of the family that
    // worked in that position, and it differed in nothing else.
    for (const name of [
      // `Identity` is bound for the same reason its neighbours are - a `const`
      // annotation is EVALUATED, so the name must be a value - but its record
      // comes from identityRecord rather than the interface builder, because it
      // reduces to its argument rather than describing a shape.
      'Identity',
      'IteratorResult', 'PromiseSettledResult', 'Iterable', 'IterableIterator',
      // `AsyncIterator` is bound here and `Iterator` is not, because iterator
      // helpers made `Iterator` a global already and the async proposal has not
      // shipped. Omitting it was an oversight caught by asserting that the two
      // families' shorthands intern alike.
      'AsyncIterator', 'AsyncIterable', 'AsyncIterableIterator',
    ]) {
      // `Identity` binds the PARSED declaration the prelude captured. It is the
      // one built-in type name passed AS an argument rather than only used as a
      // type, and a kinded position asks whether its argument is a generic
      // declaration - which a stand-in is not.
      //
      // Before a prelude has run it falls through to the stand-in, and the
      // comment here used to add "so realm setup order does not matter". It
      // does. This runs BEFORE the realm's prelude, so the FIRST realm in a
      // process built its globals against an empty registry and never bound
      // `Identity` at all - `typeof Identity` was *undefined* in realm A and
      // "object" in every realm after it, and a program using `Identity` threw
      // in the first realm only. `BindParsedIdentityGlobal` below is called once
      // the prelude has run, so the realm that captures the declaration is the
      // realm that gets it.
      const record = name === 'Identity'
        ? getParsedIdentityDeclaration() ?? iterationInterfaceRecord(name)
        : protocolDeclarationRecord(name);
      if (record) {
        X(global.DefineOwnProperty(Value(name), Descriptor({
          Value: GetTypeObject(record, realmRec),
          Writable: Value.false,
          Enumerable: Value.false,
          Configurable: Value.true,
        })));
      }
    }

    // proposal-runtime-types #sec-decorator-metadata: the intrinsic metadata
    // interfaces bind as globals the same way, `ClassMetadata` through
    // `EnumEnumeratorMetadata` - each an interface declaring nothing, whose
    // whole vocabulary is what a program's `partial interface` declarations
    // contribute.
    bindMetadataInterfaceGlobals(realmRec);
    RememberIterationIntrinsics(realmRec);

    // proposal-runtime-types (temporal.md): when Temporal is present, its classes
    // and enums become types. This runs after the Temporal intrinsics exist and
    // before the Temporal global is bound below.
    if (surroundingAgent.feature('temporal')) {
      RegisterTemporalTypeSources(realmRec);
    }
  }

  // Value Properties of the Global Object
  for (const [name, value] of [
    ['Infinity', toNumberValue(Infinity)],
    ['NaN', toNumberValue(NaN)],
    ['undefined', Value.undefined],
  ] as const) {
    X(DefinePropertyOrThrow(global, Value(name), Descriptor({
      Value: value,
      Writable: Value.false,
      Enumerable: Value.false,
      Configurable: Value.false,
    })));
  }

  X(DefinePropertyOrThrow(global, Value('globalThis'), Descriptor({
    Value: realmRec.GlobalEnv.GlobalThisValue,
    Writable: Value.true,
    Enumerable: Value.false,
    Configurable: Value.true,
  })));

  for (const name of [
    // Function Properties of the Global Object
    'eval',
    'isFinite',
    'isNaN',
    'parseFloat',
    // A HTML function rather than an
    // ECMAScript one, provided so that the typed signature
    // `standardlibrary.md` states for it can be given - a signature is a claim
    // that the function exists.
    'structuredClone',
    'parseInt',
    'decodeURI',
    'decodeURIComponent',
    'encodeURI',
    'encodeURIComponent',

    // Constructor Properties of the Global Object
    'AggregateError',
    // proposal-runtime-types #sec-type-errors: reachable so a loader can
    // tell a failed TYPE check from a failed parse.
    'StaticTypeError',
    'AsyncDisposableStack',
    'Array',
    'ArrayBuffer',
    'Boolean',
    'BigInt',
    'BigInt64Array',
    'BigUint64Array',
    'DataView',
    'Date',
    'DisposableStack',
    'Error',
    'EvalError',
    'FinalizationRegistry',
    'Float16Array',
    'Float32Array',
    'Float64Array',
    'Function',
    'Int8Array',
    'Int16Array',
    'Int32Array',
    'Iterator',
    'Map',
    'Number',
    'Object',
    'Promise',
    'Proxy',
    'RangeError',
    'ReferenceError',
    'RegExp',
    'Set',
    'ShadowRealm',
    // 'SharedArrayBuffer',
    'String',
    'Symbol',
    'SuppressedError',
    'SyntaxError',
    'Temporal',
    'TypeError',
    'Uint8Array',
    'Uint8ClampedArray',
    'Uint16Array',
    'Uint32Array',
    'URIError',
    'WeakMap',
    'WeakRef',
    'WeakSet',
    // proposal-runtime-types (soa.md): the structure-of-arrays container, a
    // built-in exotic in the same way `[].<T>` is.
    'SoA',
    // proposal-runtime-types (composites.md): the interned frozen object.
    'Composite',
    // proposal-runtime-types #sec-thread-cancellation: host-supplied, feature-gated.
    'AbortController',

    // Other Properties of the Global Object
    'Atomics',
    // proposal-runtime-types #sec-threading-synchronization.
    'Lock',
    'Condition',
    'ThreadLocal',
    'Thread',
    'JSON',
    'Math',
    'Reflect',
  ] as const) {
    const value = realmRec.Intrinsics[`%${name}%`];
    if (!value) {
      continue;
    }
    X(DefinePropertyOrThrow(global, Value(name), Descriptor({
      Value: value,
      Writable: Value.true,
      Enumerable: Value.false,
      Configurable: Value.true,
    })));
  }
  if (surroundingAgent.feature('runtime-types')) {
    // `Proxy` takes a type argument too. #sec-reflection-and-declared-types: "A
    // Proxy constructed with a type argument _T_ has a [[RuntimeType]] internal
    // slot", so `new Proxy.<T>(target, handler)` is a construction the run time
    // must admit. Without the registration the application path refused it with
    // "type arguments require a generic function", which made every typed proxy
    // unconstructable and the whole clause unreachable.
    // #sec-type-arguments-and-placement-new-in-expression-position: "The value
    // must be generic: a generic function, a generic class, or A PARAMETERIZED
    // TYPE". This list is how the run time recognizes the built-in members of
    // that set, and it is hand-maintained, so it drifts: every name missing
    // from it refused `T.<...>` with "type arguments require a generic
    // function" - not a diagnosis of the program but of this list.
    //
    // `Iterator` is a parameterized type by #sec-generator-types, and was
    // absent, which is why `Iterator.<uint8>` threw where `Iterable.<uint8>`
    // (reached as a Type Object rather than as this constructor) did not.
    // `rational` and `complex` are the numeric families' constructors, and were
    // absent for the same reason. An application of either denotes a TYPE,
    // though, as `int.<8>` does: `complex.<float32>` in expression position is
    // its Type Object (RuntimeTypesDeclarations, #sec-complex-numbers), and only
    // the default application, `complex.<number>`, is the constructor itself.
    //
    // Typed as `string[]` rather than `as const`, because several of these are
    // installed as intrinsics without appearing in the `Intrinsics` interface -
    // `%Generator%` and `%rational%` among them - and indexing with a literal
    // union of those names is a type error even though the lookup succeeds at
    // run time. The `if (constructor)` below is what makes a name that is
    // absent harmless, and it already did that work for the original list.
    for (const name of ['Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'FinalizationRegistry', 'Promise', 'Proxy', 'SoA', 'Composite', 'ThreadLocal',
      'Iterator', 'AsyncIterator', 'Generator', 'AsyncGenerator', 'rational', 'complex'] as readonly string[]) {
      const constructor = (realmRec.Intrinsics as unknown as Record<string, ObjectValue | undefined>)[`%${name}%`];
      if (constructor) RegisterGenericBuiltin(constructor);
    }
    for (const [owner, names] of [
      ['JSON', ['parse']], ['Math', ['random']], ['Promise', ['withResolvers', 'resolve', 'reject', 'all', 'allSettled', 'race', 'any']],
      ['Array', ['of', 'from']],
      // `getByIndex` names nothing: the method is `getReflectionByIndex`
      // (#sec-reflection-shapes), so every `Reflect.getReflectionByIndex.<K, T>`
      // was refused - the name in this list and the name on the object had
      // simply drifted apart.
      ['Reflect', ['getReflection', 'getReflectionByIndex', 'getMetadata']], ['SoA', ['withCapacity']],
    ] as const) {
      const object = realmRec.Intrinsics[`%${owner}%`];
      for (const name of names) {
        const fn = object?.properties.get(Value(name))?.Value;
        if (fn) RegisterGenericBuiltin(fn as ObjectValue);
      }
    }
    for (const [owner, isSearch] of [['Array', IsArraySearch], ['TypedArray', IsArraySearch], ['String', IsStringSearch]] as const) {
      for (const [key, { Value: method }] of realmRec.Intrinsics[`%${owner}.prototype%`].properties) {
        if (key instanceof JSStringValue && isSearch(key.stringValue())) RegisterSearch(method as ObjectValue);
      }
    }
    RegisterSearch(realmRec.Intrinsics['%RegExp.prototype%'].properties.get(wellKnownSymbols.search)!.Value as ObjectValue);
  }
}

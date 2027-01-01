import { CheckWhereCall } from '../type-system/where-predicates.mts';
import { Evaluate, type ValueEvaluator } from '../evaluator.mts';
import { SetPendingPlacement, ValidatePlacement } from '../abstract-ops/placement.mts';
import { PlaceConstructedArray, ValidateArrayPlacement, type ArrayPlacement } from '../abstract-ops/array-view.mts';
import { SetPendingProxyRuntimeType } from '../intrinsics/Proxy.mts';
import { SetPendingSoATypeArguments } from '../intrinsics/SoA.mts';
import { SetPendingThreadLocalTypeArguments } from '../intrinsics/Synchronization.mts';
import { SetPendingPromiseTypes } from '../type-system/promise-contracts.mts';
import { Q, EnsureCompletion, NormalCompletion } from '../completion.mts';
import { CaptureFreshArgument, ConstructViewOfResult, RetainCheckedResult } from '../type-system/result-dependencies.mts';
import { TransferTypeResultContext } from '../type-system/type-result-context.mts';
import { AbstractCallSignaturesOf, FreshArgumentDestination, ConstructOperandView, ComputedConstructionOf, InferredConstructionOf, TargetTypedNewType } from '../type-system/check.mts';
import { InstantiateCheckedBindings, InstantiateInferredType } from '../type-system/checked-bindings.mts';
import { GetTypeObject } from '../type-system/intern.mts';
import { CollectionSeedContext } from '../type-system/argument-construction.mts';
import { libraryConstructParameters } from '../type-system/std-signatures.mts';
import { displayType, mentionsTypeParameter } from '../type-system/records.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { isArray } from '../utils/language.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { EnterCall, LeaveCall, currentTypeParameterFrame, instantiateTypeInFrame, contextualTypeFor, SetPendingCalleeContext, TypeNodeToTypeRecord, spreadElementsOf } from '../type-system/runtime.mts';
import { LookupClassType, StampTypedCollection, soleSignatureParameterTypes, RequireType } from '../abstract-ops/runtime-types.mts';
import { NumberValue, ObjectValue, Value } from '../value.mts';
import { bindLibraryTypeArguments, TakeLibraryApplication } from '../type-system/library-type-arguments.mts';
import { typeArgumentNameOf } from '../type-system/type-argument-order.mts';
import { NamedCallItemsOf, SetCheckedNumberView } from '../abstract-ops/named-call.mts';
import { ResolveBinding } from '../execution-context/ExecutionContext.mts';
import { DeclaredReferenceLocationType } from '../abstract-ops/argument-distribution.mts';
import { ArgumentListEvaluation } from './all.mts';
import { ArgumentNumbers, ForwardedNumbers, ArgumentListEvaluationItems, BindCallArgumentItems, ArgumentContexts, parameterInfo } from './ArgumentListEvaluation.mts';
import { ClassFamilyOf, ClassTypeContextOf, ConstructArrayOfType, GenericClassDeclarationOf, ResolveConstructorOperand, SpecializationForConstruction } from './RuntimeTypesDeclarations.mts';
import { BindConstructView, CheckConstructResult, ConstructGroupsInFrame, type ConstructResultContract } from './ConstructView.mts';
import { isOrdinaryObject, surroundingAgent } from '#self';
import {
  Assert,
  Call,
  Construct,
  GetValue,
  IsCallable,
  IsConstructor,
  Throw,
} from '#self';
import { ReferenceRecord } from '#self';

/** The type arguments that the checker found for a construction that writes none. One that it doesn't know is that of the value. */
function foundArguments({ Declaration, Arguments }: Extract<TypeRecord, { Kind: 'nominal' }>): ReadonlyMap<string, TypeRecord> {
  const around = currentTypeParameterFrame();
  const found = new Map<string, TypeRecord>();
  (Declaration as ParseNode.ClassDeclaration).TypeParameters!.TypeParameterList.forEach((parameter, i) => {
    const argument = Arguments[i];
    if (!argument || typeof argument === 'number' || argument.Kind === 'any' || parameter.IsValueParameter) return;
    const closed = around ? instantiateTypeInFrame(argument, around) : argument;
    if (!mentionsTypeParameter(closed)) found.set(parameter.BindingIdentifier.name, closed);
  });
  return InstantiateCheckedBindings(found, surroundingAgent.runningExecutionContext.LexicalEnvironment);
}

/** https://tc39.es/ecma262/#sec-evaluatenew */
function* EvaluateNew(constructExpr: ParseNode.LeftHandSideExpression, args: undefined | ParseNode.Arguments, placementArgs?: readonly ParseNode.AssignmentExpressionOrHigher[] | null, newExpression?: ParseNode.NewExpression) {
  // 1. Assert: constructExpr is either a NewExpression or a MemberExpression.
  // 2. Assert: arguments is either empty or an Arguments.
  Assert(args === undefined || isArray(args));
  // The construction's own position, read before its arguments push theirs
  // (#sec-constructing-a-generic-class).
  let constructionContext = surroundingAgent.feature('runtime-types') ? contextualTypeFor(newExpression) : undefined;
  // 3. Let ref be the result of evaluating constructExpr.
  // Refused BEFORE the callee is evaluated. `Span` is deliberately not a global
  // binding, so evaluating it first raises `"Span" is not defined` and the
  // refusal below never runs - the same ordering trap the view constructor has.
  if (surroundingAgent.feature('runtime-types') && constructExpr.type === 'TypeArgumentsExpression'
      && (constructExpr as unknown as { Expression?: { type?: string, name?: string } }).Expression?.type === 'IdentifierReference'
      && (constructExpr as unknown as { Expression: { name?: string } }).Expression.name === 'Span') {
    // proposal-runtime-types #sec-span-type: `new Span.<T>()` is refused because
    // there is nothing for such a construction to ALLOCATE - a window is a view
    // of storage someone else owns. `Span.<T>(buffer)` is a call rather than a
    // construction for the same reason: it reinterprets bytes that exist.
    //
    // Refused HERE so it says that. `Span` is deliberately not a global binding
    // - a window is a way of viewing storage rather than a class of object - so
    // without this the evaluation reached identifier resolution and reported
    // `"Span" is not defined`, telling an author the type does not exist when it
    // does and works in every other position.
    return Throw.TypeError('a window is a view of existing storage; use `Span.<T>(buffer, ...)`');
  }
  const operand = EnsureCompletion(yield* Evaluate(constructExpr));
  if (operand.Type !== 'normal') return operand;
  const ref = operand.Value;
  const view = surroundingAgent.feature('runtime-types')
    ? ConstructGroupsInFrame(ref instanceof ReferenceRecord ? DeclaredReferenceLocationType(ref) : ConstructViewOfResult(operand))
      ?? ConstructGroupsInFrame(ConstructOperandView(constructExpr))
    : undefined;
  // 4. Let constructor be ? GetValue(ref).
  let constructor = Q(yield* GetValue(ref as never));
  if (surroundingAgent.feature('runtime-types')) constructor = Q(yield* ResolveConstructorOperand(constructor));
  // #sec-literal-overload-ranking. The constructor operand is now
  // captured. A replacement returning an actual Map has no such evidence.
  let fresh: TypeRecord | undefined;
  if (newExpression && surroundingAgent.feature('runtime-types')) {
    const target = FreshArgumentDestination(newExpression);
    const family = target?.Kind === 'nominal' ? target.LibraryName : undefined;
    if (target && (family === 'Map' || family === 'Set' || family === 'WeakMap' || family === 'WeakSet')
        && constructor === surroundingAgent.currentRealmRecord.Intrinsics[`%${family}%`]) {
      fresh = InstantiateInferredType(target, surroundingAgent.runningExecutionContext.LexicalEnvironment);
      constructionContext ??= fresh;
    }
  }
  let appliedLibraryTypes: readonly TypeRecord[] | undefined;
  let appliedLibraryName: string | undefined;
  if (surroundingAgent.feature('runtime-types') && constructExpr.type === 'TypeArgumentsExpression') {
    const intrinsics = surroundingAgent.currentRealmRecord.Intrinsics as unknown as Record<string, Value>;
    appliedLibraryName = ['Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'WeakRef', 'FinalizationRegistry', 'Proxy']
      .find((name) => intrinsics[`%${name}%`] === constructor);
    if (appliedLibraryName) {
      appliedLibraryTypes = TakeLibraryApplication(constructExpr, appliedLibraryName);
    }
    if (appliedLibraryName && !appliedLibraryTypes) {
      const types: TypeRecord[] = [];
      const names: (string | undefined)[] = [];
      for (const argument of constructExpr.TypeArguments.TypeArgumentList) {
        const type = Q(yield* TypeNodeToTypeRecord(argument));
        if ((argument as { IsSpread?: boolean }).IsSpread) {
          const elements = spreadElementsOf(type);
          if (!elements) return Throw.TypeError('a spread type argument must have a stated extent');
          types.push(...elements);
          names.push(...elements.map(() => undefined));
        } else {
          types.push(type);
          names.push(typeArgumentNameOf(argument));
        }
      }
      const bound = bindLibraryTypeArguments(appliedLibraryName, types, names)!;
      if ('Error' in bound) return Throw.TypeError('$1', Value(bound.Error));
      appliedLibraryTypes = bound.Arguments;
    }
  }
  let libraryParameters: ReturnType<typeof libraryConstructParameters> = null;
  if (surroundingAgent.feature('runtime-types')) {
    const intrinsics = surroundingAgent.currentRealmRecord.Intrinsics;
    const name = constructor === intrinsics['%WeakRef%'] ? 'WeakRef'
      : constructor === intrinsics['%FinalizationRegistry%'] ? 'FinalizationRegistry' : null;
    if (name) {
      libraryParameters = libraryConstructParameters(name, appliedLibraryTypes ?? []);
    }
  }
  const numbers = args && ArgumentNumbers(args);
  let numberView = numbers?.view;
  let argList;
  let resultContract: ConstructResultContract | undefined;
  // 5. If arguments is empty, let argList be a new empty List.
  if (view) {
    const sole = view[0][0].Signatures.length === 1 ? view[0][0].Signatures[0] : undefined;
    const checkedCall = args && AbstractCallSignaturesOf(args);
    const contexts = checkedCall?.contexts ?? (args && sole ? ArgumentContexts(args, sole.Parameters) : undefined);
    const items = args ? Q(yield* ArgumentListEvaluationItems(args, contexts, checkedCall?.numericInputs, numbers?.spread, false, 'declared')) : [];
    const forwarded = ForwardedNumbers(numberView?.numericEvidence);
    const checked = Q(yield* BindConstructView(view, constructor, items, checkedCall?.numericInputs, forwarded));
    numberView = forwarded && { numericEvidence: forwarded.placed };
    argList = checked.args;
    resultContract = checked.result;
  } else if (args === undefined) {
    argList = [];
  } else { // 6. Else,
    // A constructor supplies its parameter contexts by the same established
    // positional/named correspondence as a call. Its first parameter cannot
    // supply context to every argument or to an enclosing construction.
    let contexts: ReadonlyMap<object, TypeRecord> = new Map();
    if (surroundingAgent.feature('runtime-types') && constructor instanceof ObjectValue) {
      const family = appliedLibraryName ?? (constructionContext?.Kind === 'nominal' ? constructionContext.LibraryName : undefined);
      const types = appliedLibraryTypes ?? (constructionContext?.Kind === 'nominal' ? constructionContext.Arguments : undefined);
      if (args.length && types && (family === 'Set' || family === 'Map' || family === 'WeakSet' || family === 'WeakMap')
          && constructor === surroundingAgent.currentRealmRecord.Intrinsics[`%${family}%`]
          && args[0].type !== 'AssignmentRestElement' && args[0].type !== 'NamedArgument') {
        const seed = CollectionSeedContext(args[0], types, family === 'Map' || family === 'WeakMap');
        if (seed) contexts = new Map([[args[0], seed]]);
      } else if (libraryParameters) {
        contexts = ArgumentContexts(args, libraryParameters);
      } else {
        const types = Q(yield* soleSignatureParameterTypes(constructor));
        const info = parameterInfo(constructor);
        if (types) contexts = ArgumentContexts(args, info.names.map((Name, i) => ({ Name, Rest: info.rests[i], Ref: info.refs[i], Optional: info.omittable[i], Type: types[i] })));
      }
    }
    argList = Q(yield* ArgumentListEvaluation(args, contexts, numbers?.spread, false, constructor));
  }
  if (libraryParameters) {
    const items = NamedCallItemsOf(argList);
    if (items) argList = Q(yield* BindCallArgumentItems(items, constructor, { Parameters: libraryParameters }));
    const checked = [...argList];
    for (const [index, parameter] of libraryParameters.entries()) {
      checked[index] = Q(yield* RequireType(checked[index] ?? Value.undefined, parameter.Type));
    }
    argList = checked;
  }
  // 7. If IsConstructor(constructor) is false, throw a TypeError exception.
  if (!IsConstructor(constructor)) {
    return Throw.TypeError('$1 is not a constructor', constructor);
  }
  // proposal-runtime-types (soa.md): `new SoA.<T, N>()` carries its element type
  // and extent as TYPE arguments, and the constructor needs them before it can
  // size anything - the columns ARE the type argument. Resolved here, where the
  // callee node is in hand, and handed over as a pending value for the same
  // reason the placement backing is: a constructor takes value arguments, and
  // these are not values.
  let threadLocalTypes: TypeRecord[] | undefined;
  if (surroundingAgent.feature('runtime-types') && constructExpr.type === 'TypeArgumentsExpression') {
    const spec = constructExpr as unknown as ParseNode.TypeArgumentsExpression;
    const baseName = spec.Expression.type === 'IdentifierReference'
      ? (spec.Expression as unknown as { name: string }).name
      : undefined;
    if (baseName === 'SoA') {
      const soaArgs: TypeRecord[] = [];
      for (const argNode of spec.TypeArguments.TypeArgumentList) {
        const record = Q(yield* TypeNodeToTypeRecord(argNode));
        // The extent arrives as a literal record wrapping a Number, as every
        // numeric type argument does; the constructor wants the number.
        soaArgs.push(record.Kind === 'literal' && record.Value instanceof NumberValue
          ? (Number((record.Value as unknown as { value: number }).value) as unknown as TypeRecord)
          : record);
      }
      SetPendingSoATypeArguments(soaArgs);
    }
    // proposal-runtime-types #sec-reflection-and-declared-types: `new
    // Proxy.<T>(target, handler)` carries T into the [[RuntimeType]] slot, which
    // is what makes `Reflect.typeOf` report T and the trap checks meaningful.
    if (appliedLibraryName === 'Proxy') {
      SetPendingProxyRuntimeType(appliedLibraryTypes?.[0]);
    }
    // proposal-runtime-types #sec-threadlocal-objects: `ThreadLocal.<T>` needs
    // its T for the same reason - "an agent that has not written the storage
    // reads DefaultValueOf(_T_)", and the constructor cannot ask for a default
    // of a type it was never given. Check the constructor itself so a saved
    // binding works and an unrelated constructor named ThreadLocal is ignored.
    if (constructor === surroundingAgent.currentRealmRecord.Intrinsics['%ThreadLocal%']) {
      const tlArgs: TypeRecord[] = [];
      for (const argNode of spec.TypeArguments.TypeArgumentList) {
        tlArgs.push(Q(yield* TypeNodeToTypeRecord(argNode)));
      }
      threadLocalTypes = tlArgs;
    }
  }
  // The placement is VALIDATED before the constructor runs: the extent depends
  // only on the arguments and the type's layout, and checking it afterwards
  // would let a constructor with side effects run for a placement that can
  // never happen.
  let placementBacking;
  let arrayPlacement: ArrayPlacement | undefined;
  if (surroundingAgent.feature('runtime-types') && placementArgs !== undefined && placementArgs !== null) {
    const placementValues: Value[] = [];
    for (const argNode of placementArgs) {
      placementValues.push(Q(yield* GetValue(Q(yield* Evaluate(argNode)))));
    }
    // An ARRAY type, `new(buffer, byteOffset, byteElementLength) [N].<T>()`,
    // or a value class over one. Its elements are what the construction
    // makes, stored at their positions once it has made them; a class
    // instance is bound to the buffer as it is created instead (below).
    arrayPlacement = Q(yield* ValidateArrayPlacement(constructor, placementValues));
    if (arrayPlacement === undefined) {
      placementBacking = Q(yield* ValidatePlacement(constructor as ObjectValue, placementValues));
    }
    // The instance takes the placement as it is CREATED, before its fields are
    // initialized, so the constructor writes into the buffer rather than into
    // properties that would then have to be moved and could not be deleted.
  }
  const invalidWhereCall = CheckWhereCall(newExpression, constructor);
  if (invalidWhereCall) return invalidWhereCall;
  if (placementBacking !== undefined) SetPendingPlacement(placementBacking);
  // 8. Return ? Construct(constructor, argList).
  let actualConstructor = constructor;
  let completion;
  let entered = false;
  let outerCall: ParseNode | undefined;
  // The context is handed to [[Construct]] as the placement is: set just
  // before, taken at the constructor's entry, cleared whatever happened.
  if (surroundingAgent.feature('runtime-types')) {
    // Use the actual constructor identity; a shadowed spelling or user
    // constructor does not receive the intrinsic Promise contract.
    if (constructor === surroundingAgent.currentRealmRecord.Intrinsics['%Promise%']) {
      let types: TypeRecord[] | undefined;
      if (appliedLibraryTypes) {
        types = [...appliedLibraryTypes];
      } else if (constructionContext?.Kind === 'nominal' && constructionContext.LibraryName === 'Promise') {
        types = constructionContext.Arguments.filter((type): type is TypeRecord => typeof type === 'object');
      }
      SetPendingPromiseTypes(types);
    }
    SetPendingCalleeContext(constructionContext);
  }
  try {
    if (surroundingAgent.feature('runtime-types')) {
      outerCall = EnterCall(constructExpr);
      entered = true;
    }
    // Retain the constructor chosen by inference for the result boundary.
    // An explicit application already supplies that constructor directly.
    if (newExpression && ComputedConstructionOf(newExpression)) {
      const declaration = GenericClassDeclarationOf(constructor);
      if (declaration?.TypeParameters?.TypeParameterList.some((p) => p.IsValueParameter && p.IsVariadic)) {
        const selected = Q(yield* SpecializationForConstruction(declaration, constructor, argList as readonly Value[]));
        if (selected && IsConstructor(selected)) actualConstructor = selected;
      }
    } else {
      // The type of a value can be narrower than the one that its expression has.
      const inferred = newExpression && InferredConstructionOf(newExpression);
      if (inferred && GenericClassDeclarationOf(constructor) === inferred.Declaration) {
        const selected = Q(yield* SpecializationForConstruction(inferred.Declaration as ParseNode.ClassDeclaration, constructor, argList as readonly Value[], foundArguments(inferred)));
        if (selected && IsConstructor(selected)) actualConstructor = selected;
      }
    }
    if (numberView) SetCheckedNumberView(argList, actualConstructor, numberView);
    // An excluded constructor can fail before its body takes these inputs.
    if (threadLocalTypes) SetPendingThreadLocalTypeArguments(threadLocalTypes);
    completion = EnsureCompletion(yield* Construct(actualConstructor, argList));
    if (completion.Type !== 'normal') return completion;
  } finally {
    // Cleared whatever happened, so a failed construction cannot leave a
    // placement waiting for the next unrelated one.
    if (entered) LeaveCall(outerCall);
    if (threadLocalTypes) SetPendingThreadLocalTypeArguments(undefined);
    SetPendingPlacement(undefined);
    if (surroundingAgent.feature('runtime-types')) {
      SetPendingCalleeContext(undefined);
      SetPendingPromiseTypes(undefined);
    }
  }
  let constructed = completion.Value;
  if (arrayPlacement !== undefined) {
    constructed = Q(yield* PlaceConstructedArray(arrayPlacement, constructed));
  }
  // proposal-runtime-types, the PLACEMENT forms: `new(buffer, byteOffset,
  // byteLength) Type(args)`. The parser has built these arguments since the
  // form was added and NOTHING consumed them, so a placement construction
  // allocated fresh storage and silently discarded the buffer it was handed -
  // which reads as support.
  //
  // The instance is constructed first and then BOUND to the buffer, so the
  // constructor body runs exactly as it does for a fresh allocation and its
  // field writes land in the buffer through the same store path. The
  // alternative - binding before construction - would need the constructor to
  // know it is being placed.

  // proposal-runtime-types: `new Set.<uint8>()` carries its type arguments on
  // the construction, and nothing was carrying them to the object - the
  // specialization form handles a generic ALIAS and returns the plain
  // constructor for a library generic, so the collection came back unstamped
  // and every method went unchecked. An annotation happens to make this
  // unnecessary, since the binding's boundary stamps instead, which is why the
  // common spelling worked and the direct one did not.
  if (surroundingAgent.feature('runtime-types')
      && constructExpr.type === 'TypeArgumentsExpression'
      && constructed instanceof ObjectValue) {
    if (appliedLibraryName && ['Set', 'Map', 'WeakSet', 'WeakMap'].includes(appliedLibraryName)) {
      const argRecords = appliedLibraryTypes!;
      // Through StampTypedCollection, which REFUSES the entries a seed already
      // put in that do not fit: `new Set.<uint8>(["a"])` used to build a
      // `Set.<uint8>` holding the String "a", because the stamp lands on the
      // RESULT of Construct and the constructor consumed the seed before it.
      // Stamping earlier is not available - there is no object until the
      // construction makes one - so the check happens on the way in instead.
      Q(yield* StampTypedCollection(constructed, argRecords));
    }
  }
  // A SUBCLASS of a specialization. `class M extends Map.<string, uint8> {}`
  // followed by `new M()` reaches neither stamping path - the construction is a
  // plain IdentifierReference, so the branch above does not fire, and there is
  // no annotation whose boundary would adopt it - so the instance came back
  // unstamped and every method went unchecked, the same defect one level along.
  //
  // The arguments are recorded on the class constructor when its heritage is
  // evaluated, and read back here off the constructor that was actually called.
  //
  // Walked up the constructor's [[Prototype]] chain rather than read directly,
  // so `class N extends M {}` inherits from `M`. An earlier attempt read the
  // field off the called constructor alone, on the assumption that ordinary
  // property lookup would do the walking - it does not: this is an INTERNAL
  // field on the object record, not a JS-visible property, so nothing inherits
  // it without being asked to. The grandchild silently came back untyped.
  if (surroundingAgent.feature('runtime-types')
      && constructed instanceof ObjectValue && constructor instanceof ObjectValue
      && (constructed as { TypedCollection?: readonly unknown[] }).TypedCollection === undefined) {
    let ctor: Value = constructor;
    let inherited: readonly TypeRecord[] | undefined;
    while (ctor instanceof ObjectValue) {
      const found = (ctor as { CollectionTypeArguments?: readonly TypeRecord[] }).CollectionTypeArguments;
      if (found !== undefined) {
        inherited = found;
        break;
      }
      // `Prototype` is declared on ~OrdinaryObject~, not on every ObjectValue -
      // an exotic object need not have the slot - so the walk has to check
      // before reading it, and stops at anything that does not.
      if (!isOrdinaryObject(ctor)) {
        break;
      }
      ctor = ctor.Prototype;
    }
    if (inherited !== undefined) {
      Q(yield* StampTypedCollection(constructed, inherited));
    }
  }
  const result = TransferTypeResultContext(completion, NormalCompletion(constructed));
  if (fresh) CaptureFreshArgument(result, fresh);
  if (resultContract) return yield* CheckConstructResult(result, resultContract);
  const description = newExpression && ComputedConstructionOf(newExpression);
  if (description && actualConstructor instanceof ObjectValue) {
    const applied = (LookupClassType(actualConstructor) as { TypeRecord?: TypeRecord } | undefined)?.TypeRecord;
    const frame = currentTypeParameterFrame();
    const site = frame ? instantiateTypeInFrame(description, frame) : description;
    if (site.Kind === 'nominal' && applied?.Kind === 'nominal' && site.Declaration === applied.Declaration) {
      // The evaluated constructor supplies the expected specialization even
      // when its body returns a different object. Admission still checks it.
      const captured = ClassTypeContextOf(ClassFamilyOf(actualConstructor))?.TypeParameterFrame;
      const captures = captured ? applied.CapturedBindings?.map((c) => ({ ...c, Type: instantiateTypeInFrame(c.Type, captured) })) : applied.CapturedBindings;
      RetainCheckedResult(result, { ...applied, CapturedBindings: captures, ConstructionArguments: site.Arguments });
    }
  }
  return result;
}

/** https://tc39.es/ecma262/#sec-new-operator-runtime-semantics-evaluation */
//   NewExpression :
//     `new` NewExpression
//     `new` MemberExpression Arguments
export function* Evaluate_NewExpression(node: ParseNode.NewExpression): ValueEvaluator {
  const { MemberExpression, Arguments } = node;
  const placementArgs = (node as { PlacementArguments?: readonly ParseNode.AssignmentExpressionOrHigher[] | null }).PlacementArguments;
  return yield* EvaluateNew(MemberExpression, Arguments ?? undefined, placementArgs, node);
}

/**
 * proposal-runtime-types sec-type-arguments-and-placement-new-in-expression-position: `new` `.` Arguments - target-typed
 * construction.
 *
 * The checker recorded the position's contextual type against this node, because
 * only it knows what a position requires. That record is a STATIC description
 * whose [[Constructor]] is empty - the constructor is installed when the class
 * definition runs - so the class is reached instead through the binding its
 * declaration introduces, which is live by the time this evaluates.
 */
export function* Evaluate_TargetTypedNew(node: ParseNode.TargetTypedNew): ValueEvaluator {
  // The checker's record where it has one, and the RUNTIME contextual type where
  // it has not.
  //
  // A type may be named by an ordinary BINDING holding a type object -
  // `const MyT = C` - and the checker does not resolve those: `const MyT =
  // uint8; let a: MyT = "s"` is a runtime TypeError where `let a: uint8 = "s"`
  // is a static one. Every other spelling copes, because the binding boundary
  // resolves the annotation when the declaration evaluates; `new.()` did not,
  // being the one construct that needs its type BEFORE the value exists, so a
  // valid program was refused STATICALLY:
  //
  //   class C { x: uint8 = 0; } const MyT = C; let a: MyT = new.();
  //
  // The declaration already resolves its annotation and pushes it for exactly
  // this reason - "the type has to be in scope WHILE the initializer runs" - so
  // the answer was on the stack and was not being read.
  const t = TargetTypedNewType(node as object) ?? contextualTypeFor(node as object);
  if (!t) {
    return Throw.SyntaxError('$1 requires a contextual type', Value('new.()'));
  }
  // A target that is not a class is built through its TYPE OBJECT, which is how
  // every one of them is built when written out: `[4].<uint8>` is constructed
  // and a vector is called. The form was nominal-only and reported a
  // non-nominal target as though the contextual type were missing, which sent a
  // reader looking at the annotation rather than at the feature.
  if (t.Kind === 'array') {
    // An ARRAY is built as the written form builds it, since the two spellings
    // of one construction must not differ: `new.()` is `new [4].<uint8>()`, the
    // value a bare `let a: [4].<uint8>` holds, and `new.(source)` is
    // `new [4].<uint8>(source)`, the elements of its source
    // (#sec-array-and-tuple-types). Both dropped every argument before.
    const args = Q(yield* ArgumentListEvaluation(node.Arguments)) as readonly Value[];
    if (t.Extent !== 'dynamic' && typeof t.Extent !== 'number') {
      return Throw.TypeError('$1 is not constructible', Value(displayType(t)));
    }
    return Q(yield* ConstructArrayOfType(t, args[0] ?? Value.undefined));
  }
  if (t.Kind !== 'nominal') {
    // A VECTOR is built by CALLING its Type Object - `float32x4(1, 2, 3, 4)` -
    // which is also how it is written out. It is not a constructor: `new
    // float32x4(...)` is refused.
    const typeObject = GetTypeObject(t) as unknown as Value;
    const args = Q(yield* ArgumentListEvaluation(node.Arguments)) as readonly Value[];
    if (IsConstructor(typeObject)) {
      return Q(yield* Construct(typeObject as never, args));
    }
    if (IsCallable(typeObject)) {
      return Q(yield* Call(typeObject, Value.undefined, args));
    }
    return Throw.TypeError('$1 is not constructible', Value(displayType(t)));
  }
  let ctor = (t as unknown as { Constructor?: Value }).Constructor;
  if (!ctor || !IsConstructor(ctor)) {
    const name = (t.Declaration as unknown as { BindingIdentifier?: { name?: string } })?.BindingIdentifier?.name;
    if (typeof name === 'string') {
      const ref = Q(yield* ResolveBinding(Value(name), undefined, false));
      ctor = Q(yield* GetValue(ref as never));
    }
  }
  if (!ctor || !IsConstructor(ctor)) {
    return Throw.TypeError('$1 is not a constructor', Value(displayType(t)));
  }
  const argList = Q(yield* ArgumentListEvaluation(node.Arguments));
  // The target type IS the construction's context: a generic declaration's
  // [[Construct]] binds its parameters from it (#sec-constructing-a-generic-class).
  SetPendingCalleeContext(t);
  try {
    return Q(yield* Construct(ctor as never, argList as readonly Value[]));
  } finally {
    SetPendingCalleeContext(undefined);
  }
}

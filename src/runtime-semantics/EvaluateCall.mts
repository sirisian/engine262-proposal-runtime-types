import { IsArrayStoreIntrinsic } from '../type-system/array-intrinsics.mts';
import { InstantiateCheckedBindings } from '../type-system/checked-bindings.mts';
import { CheckWhereCall } from '../type-system/where-predicates.mts';
import { OriginalFragmentFunction, ReplacedFragmentReach } from '../type-system/fragment-library.mts';
import { AdoptLiteralOperand } from '../type-system/arithmetic.mts';
import { SameType } from '../type-system/relations.mts';
import {
  JSStringValue, SymbolValue, NumberValue, ObjectValue, ReferenceRecord, ReferenceValue, TypedNumberValue, Value, isTypedNumber,
} from '../value.mts';
import { Q, Completion, AbruptCompletion } from '../completion.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { wrapToType } from '../type-system/arithmetic.mts';
import { isTypeObject } from '../type-system/intern.mts';
import { CompositeArgumentContexts } from '../type-system/argument-construction.mts';
import { AbstractMethodDeclaration, compositeShapeOf, substituteTypeParameters, type SignatureRecord, type TypeRecord } from '../type-system/records.mts';
import { TakeStaticCallResolution, SearchLiteralTypeOf, AbstractCallSignaturesOf, CallReceiverTypeOf, SelfThisTypeRecord, DeferredConversionLiteral } from '../type-system/check.mts';
import { DeferredLiteralValue, SelectedIntegerConversion } from '../static-semantics/NumericValue.mts';
import { fitsNumericType } from '../type-system/runtime.mts';
import { DeclaredReferenceLocationType } from '../abstract-ops/argument-distribution.mts';
import { CheckedNumberCallView, type CallNumericInputs } from '../type-system/check.mts';
import { CallArgumentItems, NamedCallArguments, CasePlacementOf, SetCasePlacement, NamedCallItemsOf, SetCheckedNumberView, SetAbstractMethodCall } from '../abstract-ops/named-call.mts';
import { DecayReferenceValue } from '../abstract-ops/reference-operations.mts';
import { contextualTypeFor, SetPendingCalleeContext, currentTypeParameterFrame, instantiateTypeInFrame, IsOfType } from '../type-system/runtime.mts';
import { soleSignatureParameterTypes, LookupClassType, ClassRecordConstructor } from '../abstract-ops/runtime-types.mts';
import { CopyArgumentResults } from '../type-system/result-dependencies.mts';
import { ConvertOperandValue } from '../abstract-ops/literal-fill.mts';
import { Evaluate } from '../evaluator.mts';
import { signaturesInView, SelectCallView, BindCallArgumentItems, ArgumentListEvaluationItems, ArgumentContexts, parameterInfo } from './ArgumentListEvaluation.mts';
import { AbstractViewWithDefaults } from './ClassDefinitionEvaluation.mts';
import { ArgumentListEvaluation, GenericClassDeclarationOf } from './all.mts';
import { isNumericLiteralOperand, isSelectingOperand } from './EvaluateStringOrNumericBinaryExpression.mts';
import {
  Assert,
  IsPropertyReference,
  IsCallable,
  GetThisValue,
  PrepareForTailCall,
  Call,
  EnvironmentRecord,
  GetValue,
  surroundingAgent,
  Throw,
  R,
} from '#self';

/** https://tc39.es/ecma262/#sec-evaluatecall */
/** The two arguments of an `Object.is` call with a numeric literal adopted into its peer's type, or undefined where neither adopts. */
function AdoptSameValueLiteral(a: Value, b: Value, nodes: ParseNode.Arguments): Value[] | undefined {
  // The arguments were evaluated before either is read here, so an argument
  // that selects one of its operands is not asked which it selected: the
  // other's evaluation may have evaluated it again.
  const literal = (node: ParseNode) => !isSelectingOperand(node) && isNumericLiteralOperand(node);
  const adopted = AdoptLiteralOperand(a, b, {
    left: literal(nodes[0] as ParseNode), right: literal(nodes[1] as ParseNode),
    leftNode: nodes[0] as ParseNode, rightNode: nodes[1] as ParseNode,
  });
  return adopted ? [adopted.left, adopted.right] : undefined;
}

/**
 * The class a call converts its one argument to, where _func_ denotes a class
 * called as a type is (#sec-explicit-conversion): a constructor of a class that
 * participates in the typed-source judgments, a typed class among them
 * (Question BV, BV2), a specialization of a generic one, or a Type Object whose
 * type is one of those (Question AI, AI1). A generic class's own constructor is
 * the family's, and denotes no class a value can be converted to.
 */
function TypedClassConversionTarget(func: ObjectValue): TypeRecord | undefined {
  if ((func as { IsClassConstructor?: Value }).IsClassConstructor === Value.true) {
    if ((func as { ConvertingCall?: boolean }).ConvertingCall !== true || GenericClassDeclarationOf(func) !== undefined) return undefined;
    const record = (func as { TypeRecord?: TypeRecord }).TypeRecord
      ?? (LookupClassType(func) as { TypeRecord?: TypeRecord } | undefined)?.TypeRecord;
    return record?.Kind === 'nominal' ? record : undefined;
  }
  if (!isTypeObject(func)) return undefined;
  const record = (func as { TypeRecord?: TypeRecord }).TypeRecord;
  const ctor = record ? ClassRecordConstructor(record) : undefined;
  if (!(ctor instanceof ObjectValue) || (ctor as { ConvertingCall?: boolean }).ConvertingCall !== true) return undefined;
  const applied = ((record as { Arguments?: readonly unknown[] }).Arguments ?? []).length > 0;
  return applied || GenericClassDeclarationOf(ctor) === undefined ? record : undefined;
}

// Runtime arguments carry evaluated nominal identities. Close deferred
// method views in this activation, never from an argument's constructor.
// Re-key exact literal evidence when a receiving union is instantiated.
function deferredMethodViews(views: readonly SignatureRecord[], inputs?: CallNumericInputs) {
  const frame = currentTypeParameterFrame();
  const type: TypeRecord = { Kind: 'function', Signatures: views };
  const closed = InstantiateCheckedBindings(new Map([['method', frame ? instantiateTypeInFrame(type, frame) : type]]),
    surroundingAgent.runningExecutionContext.LexicalEnvironment).get('method')!;
  Assert(closed.Kind === 'function');
  const signatures = closed.Signatures;
  if (!inputs?.size) return { signatures, inputs };
  const targets = new Map<TypeRecord, TypeRecord>();
  views.forEach((view, i) => view.Parameters.forEach((p, k) => targets.set(p.Type, signatures[i].Parameters[k].Type)));
  const numeric = new Map([...inputs].map(([source, input]) => [source, {
    literal: input.literal,
    destinations: new Map([...input.destinations].map(([target, destination]) => [targets.get(target) ?? target, destination])),
  }]));
  return { signatures, inputs: numeric };
}

export function* EvaluateCall(func: Value, ref: ReferenceRecord | Value, args: ParseNode.TemplateLiteral | ParseNode.Arguments, tailPosition: boolean, callExpression?: ParseNode.CallExpression | ParseNode.OptionalExpression, evaluatedArguments?: readonly Value[], invoke = Call) {
  // The call expression's own position, read before its arguments push theirs.
  const callContext = surroundingAgent.feature('runtime-types') ? contextualTypeFor(callExpression) : undefined;
  // 1. If Type(ref) is Reference, then
  let thisValue;
  if (ref instanceof ReferenceRecord) {
    // a. If IsPropertyReference(ref) is true, then
    if (IsPropertyReference(ref) === Value.true) {
      // i. Let thisValue be GetThisValue(ref).
      thisValue = GetThisValue(ref);
      // #sec-fragment-library: within the fragment a built-in's name reaches
      // the original; a replacement is a reach outside the fragment.
      const replaced = ReplacedFragmentReach(ref.Base as Value, ref.ReferencedName as Value, func);
      if (replaced !== undefined) return Throw.TypeError('the fragment reaches $1, a built-in the program replaced', Value(replaced));
    } else {
      // i. Let refEnv be ref.[[Base]].
      const refEnv = ref.Base;
      // proposal-runtime-types #sec-type-object-opacity: "a type may be applied to an
      // argument as `T(v)`", and a type parameter is "a compile-time constant
      // whose value is a type". Its reference names no Environment Record, so
      // the call has no this value: undefined, as for a non-Reference callee
      // (`LengthType(n)` in the binary packet writer asserted).
      if (!(refEnv instanceof EnvironmentRecord)) {
        thisValue = Value.undefined;
      } else {
        // ii. Assert: refEnv is an Environment Record.
        Assert(refEnv instanceof EnvironmentRecord);
        // iii. Let thisValue be refEnv.WithBaseObject().
        thisValue = refEnv.WithBaseObject();
      }
    }
  } else {
    // a. Let thisValue be undefined.
    thisValue = Value.undefined;
  }
  // Question AE, AE1: a call on a typed class with one argument is the explicit
  // conversion of the argument to the class, `argument := C`, and is evaluated
  // as that is (#sec-explicit-conversion). Question AI, AI1: whatever spells the
  // class - its name or a value alias of it, a type alias, an application of a
  // generic class or an alias of one - and in an optional call. A call with no
  // argument, with several, with a spread or a named argument, and a tagged
  // template keep the behaviour they had, as a call on any other class does.
  if (surroundingAgent.feature('runtime-types') && !evaluatedArguments
      && (callExpression?.type === 'CallExpression' || callExpression?.type === 'OptionalExpression')
      && Array.isArray(args) && args.length === 1 && func instanceof ObjectValue) {
    const operand = args[0] as ParseNode;
    const record = operand.type !== 'AssignmentRestElement' && operand.type !== 'NamedArgument' ? TypedClassConversionTarget(func) : undefined;
    if (record) {
      const value = Q(yield* GetValue(Q(yield* Evaluate(operand as ParseNode.AssignmentExpressionOrHigher))));
      return Q(yield* ConvertOperandValue(operand, value, record));
    }
  }
  // 3. Let argList be ? ArgumentListEvaluation of arguments.
  // The declared view supplies names/defaults after argument evaluation. Spread
  // mode is selected from each value, never from its expression's syntax.
  let signature: ReturnType<typeof signaturesInView> | undefined;
  if (surroundingAgent.feature('runtime-types') && Array.isArray(args) && ref instanceof ReferenceRecord) {
    // A typed property can carry the same callable view as a lexical binding.
    // Read its declared storage contract without another property Get.
    signature = signaturesInView(DeclaredReferenceLocationType(ref));
  }
  const methodKey = !signature && surroundingAgent.feature('runtime-types') && ref instanceof ReferenceRecord && IsPropertyReference(ref) === Value.true
    ? ref.ReferencedName : undefined;
  const key = methodKey instanceof JSStringValue ? methodKey.stringValue() : methodKey instanceof SymbolValue ? methodKey : undefined;
  const checked = key !== undefined ? AbstractCallSignaturesOf(args) : undefined;
  let methodView: SignatureRecord | undefined;
  if (checked) signature = checked.signatures;
  const needsViewDefaults = !checked && signature?.some((view) => view.Parameters.some((p) => p.Initial !== undefined));
  // proposal-runtime-types #sec-conversions: a call whose callee is a TYPE OBJECT
  // is a conversion, and its argument is evaluated IN that type's context.
  //
  // The runtime has its own contextual-type stack, pushed by a binding
  // declaration, a property definition, a field initializer and a return
  // position - but not by a conversion. So `const a: string = f()` resolved an
  // overloaded `f` at run time and `uint32(f())` did not, though the type is
  // written down in both. The checker learned this separately; this is the other
  // half.
  const conversionContext = surroundingAgent.feature('runtime-types')
    && func instanceof ObjectValue && isTypeObject(func)
    ? (func as { TypeRecord?: TypeRecord }).TypeRecord
    : undefined;
  let numberView = surroundingAgent.feature('runtime-types') ? CheckedNumberCallView(args) : undefined;
  let argList;
  if (evaluatedArguments) {
    const items = NamedCallItemsOf(evaluatedArguments);
    argList = items ? NamedCallArguments(items) : CopyArgumentResults(evaluatedArguments, [...evaluatedArguments]);
    const placement = CasePlacementOf(evaluatedArguments);
    if (placement) SetCasePlacement(argList, placement);
  } else if (conversionContext !== undefined && Array.isArray(args)) {
    // Keyed on the ARGUMENT EXPRESSION, because `contextualTypeFor` is asked for
    // a call node: the inner `f()` in `uint32(f())` looks itself up, not the
    // argument list that holds it.
    const only = (args as readonly ParseNode[])[0];
    const contexts = compositeShapeOf(conversionContext) ? CompositeArgumentContexts(args as ParseNode.Arguments, conversionContext)
      : new Map([[only, conversionContext]]);
    argList = Q(yield* ArgumentListEvaluation(args as ParseNode.Arguments, contexts));
    // `T(9007199254740993)` for a type parameter `T` converts the literal's
    // exact value, as `9007199254740993 := T` does (Evaluate_TypedConversionExpression).
    const deferred = only !== undefined && argList.length === 1 ? DeferredConversionLiteral(only) : undefined;
    const exact = deferred !== undefined ? DeferredLiteralValue(deferred, conversionContext)
      : only && argList.length === 1 && argList[0] instanceof NumberValue ? SelectedIntegerConversion(only, conversionContext) : undefined;
    if (exact !== undefined) {
      argList = CopyArgumentResults(argList, [Q(exact)]) as typeof argList;
    }
  } else {
    // Each source expression receives its own statically known parameter
    // destination; no first-parameter context surrounds the entire argument list.
    let contexts: ReadonlyMap<object, TypeRecord> = new Map();
    if (surroundingAgent.feature('runtime-types') && Array.isArray(args)) {
      if (checked?.contexts) contexts = checked.contexts;
      else if (signature?.length === 1) {
        contexts = ArgumentContexts(args, signature[0].Parameters.map((p) => ({ ...p, Optional: p.Optional || p.Initial !== undefined, Type: p.Type as TypeRecord | undefined })));
      } else if (!signature) {
        const types = Q(yield* soleSignatureParameterTypes(func));
        const info = parameterInfo(func);
        if (types) contexts = ArgumentContexts(args, info.names.map((Name, i) => ({ Name, Rest: info.rests[i], Ref: info.refs[i], Optional: info.omittable[i], Type: types[i] })));
      }
    }
    if (checked?.deferred && Array.isArray(args)) {
      const items = Q(yield* ArgumentListEvaluationItems(args as ParseNode.Arguments, contexts, checked.numericInputs));
      argList = NamedCallArguments(items);
    } else {
      const numbers = numberView?.numberSources && { sources: numberView.numberSources, placed: [] as number[] };
      // Lookup fixes the callable. A later argument or index coercion can
      // still give an ordinary array its first backing contract. Only the
      // reached store can decide whether to use the closed source.
      const arrayStore = !signature && surroundingAgent.feature('runtime-types') && IsArrayStoreIntrinsic(func);
      argList = Q(yield* ArgumentListEvaluation(args, contexts, numbers, arrayStore));
      if (numberView && numbers) numberView = { ...numberView, fixedNumberInputs: numbers.placed };
    }
    // proposal-runtime-types #sec-overload-resolution: the checking side
    // resolved this call to a numeric value family from its CONTEXT
    // (TakeStaticCallResolution records only calls whose every argument is a
    // numeric literal proven to fit), so the literal arguments take the chosen
    // parameter type here and the dispatch wrapper of the numeric library
    // selects that family's row. An unrecorded call, the ~any~ path included,
    // dispatches on its runtime argument types exactly as before.
    if (surroundingAgent.feature('runtime-types') && callExpression) {
      const resolved = TakeStaticCallResolution(callExpression);
      if (resolved) {
        argList = CopyArgumentResults(argList, argList.map((arg) => (arg instanceof NumberValue && !isTypedNumber(arg)
          ? new TypedNumberValue(wrapToType(R(arg) as number, resolved), resolved)
          : arg))) as typeof argList;
      }
    }
  }
  // 4. If Type(func) is not Object, throw a TypeError exception.
  // 5. If IsCallable(func) is false, throw a TypeError exception.
  if (!(func instanceof ObjectValue) || !IsCallable(func)) {
    if (callExpression) {
      const source = callExpression.sourceText;
      const arg0StartIndex = args.location.startIndex;
      if (source.length < 100) {
        return Throw.TypeError('$1 is not a function. (In "$2", it is $3)', source.slice(0, arg0StartIndex - callExpression.location.startIndex), source, func);
      }
    }
    return Throw.TypeError('$1 is not a function', func);
  }
  // #sec-array-defaults-and-stores: a literal search element of `includes`,
  // `indexOf` or `lastIndexOf` takes the receiver's element type, which the
  // checker read from its Static Type (#sec-array-literal-static-type).
  if (surroundingAgent.feature('runtime-types') && Array.isArray(args) && args.length >= 1 && argList && argList.length >= 1) {
    const searchType = SearchLiteralTypeOf(args[0] as object);
    const first = argList[0] as Value;
    if (searchType && first instanceof NumberValue && !isTypedNumber(first)
        && fitsNumericType(R(first) as number, searchType.Name as string, searchType.Arguments ?? [])) {
      argList = CopyArgumentResults(argList, [new TypedNumberValue(wrapToType(R(first) as number, searchType), searchType), ...argList.slice(1)]) as typeof argList;
    }
  }
  // #sec-arithmetic-never-promotes: the literal rule reaches the original
  // `Object.is`, so a numeric literal argument takes the other argument's
  // numeric type, as a literal operand of `===` does; a binding adopts
  // nothing, and a literal the type cannot represent stays a Number.
  if (surroundingAgent.feature('runtime-types') && Array.isArray(args) && args.length === 2 && argList && argList.length === 2
      && func === OriginalFragmentFunction(surroundingAgent.currentRealmRecord, '%Object%', 'is')) {
    const adopted = AdoptSameValueLiteral(argList[0] as Value, argList[1] as Value, args as ParseNode.Arguments);
    if (adopted) argList = CopyArgumentResults(argList, adopted) as typeof argList;
  }
  if (signature && argList) {
    const items = NamedCallItemsOf(argList);
    if (checked && key !== undefined) {
      let selected;
      let numeric = checked.numericInputs;
      if (checked.deferred) {
        const active = deferredMethodViews(checked.signatures, numeric);
        numeric = active.inputs;
        selected = Q(yield* SelectCallView(active.signatures, items ?? CallArgumentItems(argList), func, callContext, numeric));
      }
      methodView = AbstractViewWithDefaults(selected?.signature ?? checked.signatures[0], thisValue, key);
      if (items || methodView.Parameters.some((p) => p.Initial !== undefined) || selected) {
        argList = Q(yield* BindCallArgumentItems(items ?? CallArgumentItems(argList), func, methodView, callContext, selected?.groups, numeric));
      }
    } else if (items || needsViewDefaults) {
      const numbers = numberView?.fixedNumberInputs && { source: new Set(numberView.fixedNumberInputs), placed: [] as number[] };
      argList = Q(yield* BindCallArgumentItems(items ?? CallArgumentItems(argList), func, signature, callContext,
        undefined, undefined, undefined, numbers));
      if (numberView && numbers) numberView = { ...numberView, fixedNumberInputs: numbers.placed };
    }
  }
  // #sec-this-adoption: enforce a typed call's receiver view even when the
  // function value reached that view through an erased boundary.
  const expectedThis = surroundingAgent.feature('runtime-types') ? CallReceiverTypeOf(args) : undefined;
  if (expectedThis && expectedThis !== SelfThisTypeRecord && !SameType(expectedThis, SelfThisTypeRecord)) {
    const closed = substituteTypeParameters(expectedThis, currentTypeParameterFrame() ?? new Map())!;
    if (!Q(yield* IsOfType(thisValue, closed))) return Throw.TypeError('the receiver does not satisfy the declared this type');
  }
  const invalidWhereCall = CheckWhereCall(callExpression, func);
  if (invalidWhereCall) return invalidWhereCall;
  // 6. If tailPosition is true, perform PrepareForTailCall().
  if (tailPosition) {
    PrepareForTailCall();
  }
  // 7. Let result be Call(func, thisValue, argList).
  // proposal-runtime-types #sec-contextual-types: the call's own contextual
  // type - read from its position, which this expression node names - is
  // handed to the callee, whose body binds its type parameters from it before
  // the arguments (#sec-constructing-a-generic-class, the same ladder for a
  // call). Set here, after the arguments have run, and cleared after the call.
  let result;
  if (surroundingAgent.feature('runtime-types')) {
    if ((func as { OverloadFunctions?: readonly Value[] }).OverloadFunctions) {
      const view = numberView ?? (checked?.deferred ? methodView : undefined);
      if (view) SetCheckedNumberView(argList, func, view);
    }
    if (methodView?.[AbstractMethodDeclaration] && key !== undefined && (func as { OverloadFunctions?: readonly Value[] }).OverloadFunctions) {
      SetAbstractMethodCall(argList, { target: func, key, signature: methodView });
    }
    SetPendingCalleeContext(callContext);
    try {
      result = yield* invoke(func, thisValue, argList);
    } finally {
      SetPendingCalleeContext(undefined);
    }
  } else {
    result = yield* invoke(func, thisValue, argList);
  }
  // 8. Assert: If tailPosition is true, the above call will not return here but instead
  //    evaluation will continue as if the following return has already occurred.
  // 9. Assert: If result is not an abrupt completion, then Type(result) is an ECMAScript language type.
  if (!(result instanceof AbruptCompletion)) {
    Assert(result instanceof Value || result instanceof Completion);
  }
  // proposal-runtime-types (references extension): a `ref` return decays to
  // the referent's current value at an ordinary call boundary, so a caller
  // that consumes the call as a value observes the referent and never the
  // reference. (Consuming a returned reference as a location is a matter for
  // the assignment-target forms.) The result of Call arrives wrapped in a
  // normal completion from the evaluator, so the check unwraps before it
  // looks; testing the completion object itself made this a dead branch, and
  // a returned reference then reached member bases and typeof raw.
  const callValue = result instanceof Completion ? result.Value : result;
  if (callValue instanceof ReferenceValue && !(result instanceof AbruptCompletion)) {
    // proposal-runtime-types #sec-location-consuming-contexts: a call marked by
    // the parser occupies a position that consumes a LOCATION - the operand of
    // `++`/`--`, or of a `ref` argument - so the reference survives the
    // boundary and the consuming form writes through it. Everywhere else the
    // reference decays here, which is what gives it no observable identity.
    if (callExpression?.type === 'CallExpression' && callExpression.LocationConsuming === true) {
      return callValue;
    }
    return Q(yield* DecayReferenceValue(callValue));
  }
  // 10. Return result.
  return result;
}

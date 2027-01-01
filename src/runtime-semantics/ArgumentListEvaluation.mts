import {
  Value, Descriptor, ObjectValue, JSStringValue, wellKnownSymbols, type Arguments,
  ReferenceValue, ReferenceRunValue, UndefinedValue,
} from '../value.mts';
import { Evaluate, type PlainEvaluator } from '../evaluator.mts';
import { EnsureCompletion, Q, X } from '../completion.mts';
import { ConvertValue, LookupClassType, soleSignatureParameterTypes } from '../abstract-ops/runtime-types.mts';
import { IsCheckedCode } from '../type-system/checked-code.mts';
import { isTypeObject } from '../type-system/intern.mts';
import { OutOfRange, isArray } from '../utils/language.mts';
import { registerTemplateArgument } from '../type-system/template-argument.mts';
import { TemplateStrings } from '../static-semantics/all.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { admitsMissingValue } from '../type-system/reference-rest.mts';
import { InstantiateInferredType } from '../type-system/checked-bindings.mts';
import { FreshArgumentDestination, CheckedNumberCallView, type CallNumericInputs, type NumberSources } from '../type-system/check.mts';
import { DeferredLiteralValue } from '../static-semantics/NumericValue.mts';
import { PrepareNamedArguments, CompleteNamedArguments, PositionalReferenceRuns, ReferenceRunsAdmitted, SetEmptyReferenceRuns, EmptyReferenceRunsOf, type ArgumentItem } from '../type-system/named-arguments.mts';
import { NamedCallArguments, NamedCallItemsOf, SetNamedParameterCounts, BuiltinNamedParametersOf } from '../abstract-ops/named-call.mts';
import { assignArguments, resolveOverloadChecked, type NumericEvidence, type NumericInputs, type CheckedNumberView } from '../type-system/overloads.mts';
import { AssignRuntimeArguments } from '../abstract-ops/argument-distribution.mts';
import { RuntimeTypeOf, SpecializedFunctionSignatureOf, pushContextualType, popContextualType } from '../type-system/runtime.mts';
import { CaptureFreshArgument, ArraySpreadInputs, CaptureArrayInput, CaptureWrittenNumber, EvaluateResultValue, RetainArgumentResult, TransferResultDependency, SpreadConstructionOf, CaptureSpreadDataResult } from '../type-system/result-dependencies.mts';
import { anyType, type SignatureRecord, type TypeRecord } from '../type-system/records.mts';
export { ArgumentContexts } from '../type-system/argument-construction.mts';
import { BeginIteratorConstruction, CompleteIteratorConstruction, EndIteratorConstruction } from '../type-system/iteration-construction.mts';
import {
  surroundingAgent,
  Assert,
  ArrayCreate,
  SetIntegrityLevel,
  ToString,
  GetIterator,
  GetIteratorFromMethod,
  IsComposite,
  IsArray,
  GetValue,
  Get,
  GetMethod,
  Throw,
  F,
  IteratorStepValue,
} from '#self';

/** https://tc39.es/ecma262/#sec-gettemplateobjec */
function GetTemplateObject(templateLiteral: ParseNode.TemplateLiteral) {
  // 1. Let realm be the current Realm Record.
  const realm = surroundingAgent.currentRealmRecord;
  // 2. Let templateRegistry be realm.[[TemplateMap]].
  const templateRegistry = realm.TemplateMap;
  // 3. For each element e of templateRegistry, do
  for (const e of templateRegistry) {
    // a. If e.[[Site]] is the same Parse Node as templateLiteral, then
    if (e.Site === templateLiteral) {
      // b. Return e.[[Array]].
      return e.Array;
    }
  }
  // 4. Let rawStrings be TemplateStrings of templateLiteral with argument true.
  const rawStrings = TemplateStrings(templateLiteral, true);
  // 5. Let cookedStrings be TemplateStrings of templateLiteral with argument false.
  const cookedStrings = TemplateStrings(templateLiteral, false);
  // 6. Let count be the number of elements in the List cookedStrings.
  const count = cookedStrings.length;
  // 7. Assert: count ≤ 232 - 1.
  Assert(count < (2 ** 32) - 1);
  // 8. Let template be ! ArrayCreate(count).
  const template = X(ArrayCreate(count));
  // 9. Let template be ! ArrayCreate(count).
  const rawObj = X(ArrayCreate(count));
  // 10. Let index be 0.
  let index = 0;
  // 11. Repeat, while index < count
  while (index < count) {
    // a. Let prop be ! ToString(𝔽(index)).
    const prop = X(ToString(F(index)));
    // b. Let cookedValue be the String value cookedStrings[index].
    const cookedValue = cookedStrings[index];
    // c. Call template.[[DefineOwnProperty]](prop, PropertyDescriptor { [[Value]]: cookedValue, [[Writable]]: false, [[Enumerable]]: true, [[Configurable]]: false }).
    X(template.DefineOwnProperty(prop, Descriptor({
      Value: cookedValue,
      Writable: Value.false,
      Enumerable: Value.true,
      Configurable: Value.false,
    })));
    // d. Let rawValue be the String value rawStrings[index].
    const rawValue = rawStrings[index];
    // e. Call rawObj.[[DefineOwnProperty]](prop, PropertyDescriptor { [[Value]]: rawValue, [[Writable]]: false, [[Enumerable]]: true, [[Configurable]]: false }).
    X(rawObj.DefineOwnProperty(prop, Descriptor({
      Value: rawValue,
      Writable: Value.false,
      Enumerable: Value.true,
      Configurable: Value.false,
    })));
    // f. Call rawObj.[[DefineOwnProperty]](prop, PropertyDescriptor { [[Value]]: rawValue, [[Writable]]: false, [[Enumerable]]: true, [[Configurable]]: false }).
    index += 1;
  }
  // 12. Perform SetIntegrityLevel(rawObj, frozen).
  X(SetIntegrityLevel(rawObj, 'frozen'));
  // 13. Perform SetIntegrityLevel(rawObj, frozen).
  X(template.DefineOwnProperty(Value('raw'), Descriptor({
    Value: rawObj,
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  // 14. Perform SetIntegrityLevel(template, frozen).
  X(SetIntegrityLevel(template, 'frozen'));
  // 15. Append the Record { [[Site]]: templateLiteral, [[Array]]: template } to templateRegistry.
  templateRegistry.push({ Site: templateLiteral, Array: template });
  if (surroundingAgent.feature('runtime-types')) registerTemplateArgument(template, cookedStrings);
  // 16. Return template.
  return template;
}

/** https://tc39.es/ecma262/#sec-template-literals-runtime-semantics-argumentlistevaluation */
//   TemplateLiteral : NoSubstitutionTemplate
//
// https://github.com/tc39/ecma262/pull/1402
//   TemplateLiteral : SubstitutionTemplate
function* ArgumentListEvaluation_TemplateLiteral(TemplateLiteral: ParseNode.TemplateLiteral): PlainEvaluator<Arguments> {
  switch (true) {
    case TemplateLiteral.TemplateSpanList.length === 1: {
      const templateLiteral = TemplateLiteral;
      const siteObj = GetTemplateObject(templateLiteral);
      return [siteObj] as Arguments;
    }

    case TemplateLiteral.TemplateSpanList.length > 1: {
      const templateLiteral = TemplateLiteral;
      const siteObj = GetTemplateObject(templateLiteral);
      const restSub = [];
      for (const Expression of TemplateLiteral.ExpressionList) {
        const subRef = Q(yield* Evaluate(Expression));
        const subValue = Q(yield* GetValue(subRef));
        restSub.push(subValue);
      }
      return [siteObj, ...restSub] as Arguments;
    }

    default:
      throw OutOfRange.nonExhaustive(TemplateLiteral);
  }
}

type SpreadNumbers = { sources: NumberSources, placed: Map<number, NumericEvidence> };

// #sec-spread-argument-contexts. Allocate indices for this evaluation only.
// Re-entry and replacement of an earlier name must not change the call site.
type ArgumentNumberView = { view?: CheckedNumberView, spread?: SpreadNumbers };
const noNumbers: ArgumentNumberView = {};
export function ArgumentNumbers(args: object): ArgumentNumberView {
  const view = surroundingAgent.feature('runtime-types') ? CheckedNumberCallView(args) : undefined;
  if (!view) return noNumbers;
  if (!view.numberSources) return { view };
  const placed = new Map<number, NumericEvidence>();
  return { view: { ...view, numericEvidence: placed }, spread: { sources: view.numberSources, placed } };
}

export function ForwardedNumbers(source?: NumericInputs) {
  return source && { source, placed: new Map<number, NumericEvidence>() };
}

/** https://tc39.es/ecma262/#sec-argument-lists-runtime-semantics-argumentlistevaluation */
//   Arguments : `(` `)`
//   ArgumentList :
//     AssignmentExpression
//     `...` AssignmentExpression
//     ArgumentList `,` AssignmentExpression
//     ArgumentList `,` `...` AssignmentExpression
//
// (implicit)
//   Arguments :
//     `(` ArgumentList `)`
//     `(` ArgumentList `,` `)`
function* ArgumentListEvaluation_Arguments(Arguments: ParseNode.Arguments, contexts?: ReadonlyMap<object, TypeRecord>, numbers?: SpreadNumbers, arrayInput = false,
  callee?: ArgumentCallee): PlainEvaluator<Arguments> {
  // Runtime spread mode depends on the evaluated value, including variables,
  // calls and properties. Keep the base-language/no-spread path allocation-light.
  if (surroundingAgent.feature('runtime-types')
      && Arguments.some((element) => element.type === 'AssignmentRestElement' || element.type === 'NamedArgument')) {
    const items = Q(yield* ArgumentListEvaluationItems(Arguments, contexts, undefined, numbers, arrayInput, callee));
    if (items.some((item) => item.name !== undefined || item.referenceRun) || EmptyReferenceRunsOf(items).length) {
      return NamedCallArguments(items);
    }
    const values = items.map((item) => item.value);
    items.forEach((item, index) => RetainArgumentResult(values, index, item));
    return values as Arguments;
  }
  const precedingArgs: Value[] = [];
  let forwardedIndices: Set<number> | undefined;
  const emptyRuns: number[] = [];
  for (const element of Arguments) {
    if (element.type === 'AssignmentRestElement') {
      const { AssignmentExpression } = element;
      // 2. Let spreadRef be the result of evaluating AssignmentExpression.
      const spreadRef = Q(yield* Evaluate(AssignmentExpression));
      // 3. Let spreadObj be ? GetValue(spreadRef).
      const spreadObj = Q(yield* GetValue(spreadRef));
      // `...refs` FORWARDS a ref run - each location becomes a ref argument
      // of this call, the one way a run moves without any reference escaping.
      if (spreadObj instanceof ReferenceRunValue) {
        forwardedIndices ??= new Set();
        if (spreadObj.Locations.length === 0) emptyRuns.push(precedingArgs.length);
        for (const location of spreadObj.Locations) {
          const value = new ReferenceValue(location);
          precedingArgs.push(value);
          forwardedIndices.add(precedingArgs.length - 1);
        }
        continue;
      }
      // 4. Let iteratorRecord be ? GetIterator(spreadObj).
      const iteratorRecord = Q(yield* GetIterator(spreadObj, 'sync'));
      // 5. Repeat,
      while (true) {
        // a. Let next be ? IteratorStepValue(iteratorRecord).
        const next = Q(yield* IteratorStepValue(iteratorRecord));
        // b. If next is false, return list.
        if (next === 'done') {
          break;
        }
        // d. Append next as the last element of list.
        precedingArgs.push(next);
      }
    } else if ((element as { type?: string }).type === 'NamedArgument') {
      // A named argument does not reach the positional path: a call with named
      // arguments is evaluated by ArgumentListEvaluationNamed against the callee's
      // parameters. This branch keeps the positional evaluation total.
      Assert(false, 'named argument in positional argument evaluation');
    } else {
      const AssignmentExpression = element as ParseNode.AssignmentExpressionOrHigher;
      const result = EnsureCompletion(yield* EvaluateArgument(AssignmentExpression, contexts));
      if (result.Type !== 'normal') return result;
      if (arrayInput) CaptureArrayInput(AssignmentExpression, result);
      if (surroundingAgent.feature('runtime-types')) CaptureWrittenNumber(AssignmentExpression, result);
      precedingArgs.push(result.Value);
      RetainArgumentResult(precedingArgs, precedingArgs.length - 1, result);
      // 5. Return precedingArgs.
    }
  }
  if (forwardedIndices) {
    const items = precedingArgs.map((value, i) => ({ value, referenceRun: forwardedIndices.has(i) }));
    SetEmptyReferenceRuns(items, emptyRuns);
    return NamedCallArguments(items);
  }
  return precedingArgs as Arguments;
}

export function ArgumentListEvaluation(ArgumentsOrTemplateLiteral: ParseNode.TemplateLiteral | ParseNode.Arguments, contexts?: ReadonlyMap<object, TypeRecord>, numbers?: SpreadNumbers, arrayInput = false,
  callee?: ArgumentCallee) {
  switch (true) {
    case isArray(ArgumentsOrTemplateLiteral):
      return ArgumentListEvaluation_Arguments(ArgumentsOrTemplateLiteral, contexts, numbers, arrayInput, callee);
    case ('type' in ArgumentsOrTemplateLiteral && ArgumentsOrTemplateLiteral.type === 'TemplateLiteral'):
      return ArgumentListEvaluation_TemplateLiteral(ArgumentsOrTemplateLiteral);
    default:
      throw OutOfRange.nonExhaustive(ArgumentsOrTemplateLiteral);
  }
}

/**
 * Intrinsic interceptions without a named binding contract must not erase names
 * or forwarding provenance by reading the raw value array as positional input.
 * Their ordinary positional behavior remains unchanged.
 */
export function* PositionalArgumentListEvaluation(args: ParseNode.Arguments, contexts?: ReadonlyMap<object, TypeRecord>): PlainEvaluator<Arguments> {
  const values = Q(yield* ArgumentListEvaluation_Arguments(args, contexts));
  if (NamedCallItemsOf(values)) return Throw.TypeError('this call requires positional arguments');
  return values;
}

/**
 * The parameters of a function as named-argument resolution reads them: each
 * parameter's name and whether it may be omitted (it is optional, has a default,
 * or is the rest parameter), with the index of a rest parameter where present. A
 * named or object-spread call may omit a parameter only where it may be omitted;
 * a required parameter left unfilled is an error, since named arguments skip
 * defaulted parameters rather than required ones.
 */
export function parameterInfo(func: Value): { names: string[], omittable: boolean[], rests: boolean[], refs: boolean[], restIndex: number } {
  // A specialization is a builtin wrapper, not an ECMAScript closure with
  // FormalParameters. Its completed signature preserves names and omissions;
  // the original callee still owns ordinary parameter-default evaluation.
  const specialized = SpecializedFunctionSignatureOf(func);
  if (specialized) return parameterInfoOfSignature(specialized);
  const builtin = BuiltinNamedParametersOf(func);
  if (builtin) return {
    names: builtin.map((p) => p.Name), omittable: builtin.map((p) => p.Optional === true),
    rests: builtin.map(() => false), refs: builtin.map(() => false), restIndex: -1,
  };
  const formals = ((func as { FormalParameters?: readonly ParseNode[] }).FormalParameters ?? []);
  const names: string[] = [];
  const omittable: boolean[] = [];
  const rests: boolean[] = [];
  const refs: boolean[] = [];
  let restIndex = -1;
  formals.forEach((p, i) => {
    const node = p as {
      type?: string,
      BindingIdentifier?: { name?: string },
      Optional?: boolean,
      Ref?: boolean,
      Initializer?: unknown,
      TypedInitializer?: unknown,
    };
    rests.push(node.type === 'BindingRestElement');
    refs.push(node.Ref === true);
    if (node.type === 'BindingRestElement') {
      restIndex = i;
      names.push(node.BindingIdentifier?.name ?? '');
      omittable.push(true);
    } else {
      names.push(node.BindingIdentifier?.name ?? '');
      const hasDefault = (node.Initializer !== undefined && node.Initializer !== null)
        || (node.TypedInitializer !== undefined && node.TypedInitializer !== null);
      omittable.push(node.Optional === true || hasDefault);
    }
  });
  return { names, omittable, rests, refs, restIndex };
}

/**
 * The same, read off a SIGNATURE in view rather than the callee's own parameter
 * list. #sec-named-arguments: a call is bound "to the parameters of the
 * selected signature"; where the callee is reached through a binding whose
 * declared type is a function type or an interface of call signatures, that type's
 * signature is the declaration the call site reads - the callee's own names are
 * not in view and need not agree (README, "Function Interfaces": "if an interface
 * is used then the name can be changed in the passed in function"). Its defaults
 * are what fill a skipped position, so the callee receives a full positional
 * list and its own defaults never engage. Several signatures are judged
 * against the same evaluated argument items before one mapping is selected.
 */
type SignatureInView = { Parameters: readonly { Name: string, Type: TypeRecord, Optional: boolean, Rest: boolean, Ref?: boolean, Initial?: Value }[] };

function parameterInfoOfSignature(sig: SignatureInView): { names: string[], omittable: boolean[], rests: boolean[], refs: boolean[], restIndex: number, initials: (Value | undefined)[], types: unknown[] } {
  const names: string[] = [];
  const omittable: boolean[] = [];
  const rests: boolean[] = [];
  const refs: boolean[] = [];
  const initials: (Value | undefined)[] = [];
  const types: unknown[] = [];
  let restIndex = -1;
  sig.Parameters.forEach((p, i) => {
    names.push(p.Name);
    rests.push(p.Rest);
    refs.push(p.Ref === true);
    if (p.Rest) {
      restIndex = i;
    }
    omittable.push(p.Rest || p.Optional || p.Initial !== undefined);
    initials.push(p.Initial);
    types.push(p.Type);
  });
  return { names, omittable, rests, refs, restIndex, initials, types };
}

/** Callable views supply candidate names/defaults, never a replacement callee. */
export function signaturesInView(declaredType: unknown): readonly SignatureRecord[] | undefined {
  type ViewType = { Kind?: string, Name?: string, Structure?: ViewType, Call?: ViewType, Members?: readonly ViewType[], Signatures?: readonly SignatureRecord[] };
  let t = declaredType as ViewType | undefined;
  const seen = new Set<ViewType>();
  while (t && !seen.has(t)) {
    seen.add(t);
    if (t.Kind === 'nominal') t = t.Structure;
    else if (t.Kind === 'object') t = t.Call;
    else if (t.Kind === 'union') {
      // Nullish members cannot supply a callable. The sole remaining view
      // still owns names/defaults after the caller proves it is present.
      // Several callable alternatives are not an overload group.
      const members = t.Members?.filter((m) => !(m.Kind === 'primitive' && (m.Name === 'undefined' || m.Name === 'null')));
      if (members?.length !== 1) return undefined;
      [t] = members;
    } else break;
  }
  return t?.Kind === 'function' && t.Signatures?.length ? t.Signatures : undefined;
}


function* EvaluateArgument(node: ParseNode.AssignmentExpressionOrHigher, contexts?: ReadonlyMap<object, TypeRecord>) {
  // A collection construction records its own occurrence after the
  // constructor identity check in EvaluateNew.
  const template = node.type === 'NewExpression' ? undefined : FreshArgumentDestination(node);
  const fresh = template && InstantiateInferredType(template, surroundingAgent.runningExecutionContext.LexicalEnvironment);
  if (!fresh && contexts === undefined) return yield* EvaluateResultValue(node);
  pushContextualType(contexts?.get(node) ?? fresh ?? null, node);
  try {
    const result = EnsureCompletion(yield* EvaluateResultValue(node));
    if (fresh && result.Type === 'normal' && result.Value instanceof ObjectValue) CaptureFreshArgument(result, fresh);
    return result;
  } finally {
    popContextualType();
  }
}

/** What a call reaches: the called value, or a declared type that the call goes through. */
export type ArgumentCallee = Value | 'declared';

/**
 * #sec-named-arguments: a call outside checked code of a function that is
 * outside it too keeps the argument lists of the pinned edition, where an
 * object without an iterator is no source of arguments.
 */
function suppliesNames(element: ParseNode, callee: ArgumentCallee | undefined): boolean {
  if (callee === 'declared' || IsCheckedCode(element)) return true;
  if (!(callee instanceof ObjectValue)) return false;
  const { ECMAScriptCode, OverloadFunctions } = callee as { ECMAScriptCode?: ParseNode | null, OverloadFunctions?: readonly Value[] };
  // A class with no constructor of its own has no code. Its type leads to it.
  const type = LookupClassType(callee);
  const record = type && isTypeObject(type) ? type.TypeRecord : undefined;
  const declaration = record?.Kind === 'nominal' && record.LibraryName === undefined ? record.Declaration : ECMAScriptCode;
  return !!OverloadFunctions || !!SpecializedFunctionSignatureOf(callee) || !!declaration && IsCheckedCode(declaration);
}

/** Evaluate source-order argument items once, before an overload binds their names. */
export function* ArgumentListEvaluationItems(args: ParseNode.Arguments, contexts?: ReadonlyMap<object, TypeRecord>, numericInputs?: CallNumericInputs,
  numbers?: SpreadNumbers, arrayInput = false, callee?: ArgumentCallee): PlainEvaluator<ArgumentItem<Value>[]> {
  const items: ArgumentItem<Value>[] = [];
  const emptyRuns: number[] = [];

  for (const element of args) {
    const input = numbers?.sources.get(element);
    let spread: ReadonlyMap<object | number, NumericEvidence> | undefined;
    if (input && input !== 'fixed' && 'spread' in input) spread = input.spread;
    else if (input) numbers!.placed.set(items.length, input);
    if ((element as { type?: string }).type === 'NamedArgument') {
      const named = element as ParseNode.NamedArgument;
      const result = EnsureCompletion(yield* EvaluateArgument(named.AssignmentExpression, contexts));
      if (result.Type !== 'normal') return result;
      CaptureWrittenNumber(named.AssignmentExpression, result);
      items.push(TransferResultDependency(result, { name: named.Name, value: result.Value,
        ...(numericInputs?.has(named.AssignmentExpression) ? { source: named.AssignmentExpression } : {}) }));
    } else if ((element as { type?: string }).type === 'AssignmentRestElement') {
      const { AssignmentExpression } = element as ParseNode.AssignmentRestElement;
      const spreadResult = EnsureCompletion(yield* EvaluateArgument(AssignmentExpression, contexts));
      if (spreadResult.Type !== 'normal') return spreadResult;
      const spreadObj = spreadResult.Value;
      if (spreadObj instanceof ReferenceRunValue) {
        if (spreadObj.Locations.length === 0) emptyRuns.push(items.length);
        for (const location of spreadObj.Locations) items.push({ value: new ReferenceValue(location), referenceRun: true });
        continue;
      }
      // Tuple composites iterate by kind without an observable method lookup.
      // Other objects select exactly once; a nullish hook chooses named keys,
      // and a present non-callable hook throws rather than changing protocols.
      const tupleComposite = IsComposite(spreadObj) && IsArray(spreadObj) === Value.true;
      const method = spreadObj instanceof ObjectValue && !tupleComposite
        ? Q(yield* GetMethod(spreadObj, wellKnownSymbols.iterator))
        : Value.undefined;
      const capture = (arrayInput || spread) && spreadObj instanceof ObjectValue ? ArraySpreadInputs(spreadResult, spreadObj) : undefined;
      if (spreadObj instanceof ObjectValue && !tupleComposite && method === Value.undefined && suppliesNames(element, callee)) {
        const construction = SpreadConstructionOf(spreadResult, spreadObj);
        const keys = Q(yield* spreadObj.OwnPropertyKeys());
        for (const key of keys) {
          if (!(key instanceof JSStringValue)) continue;
          const desc = Q(yield* spreadObj.GetOwnProperty(key));
          if (!(desc instanceof Descriptor) || desc.Enumerable !== Value.true) continue;
          const result = EnsureCompletion(yield* Get(spreadObj, key));
          if (result.Type !== 'normal') return result;
          CaptureSpreadDataResult(construction, key, result.Value, result);
          const name = key.stringValue();
          const operand = capture?.(key, result);
          const evidence = operand && spread?.get(operand);
          if (evidence && desc.Value === result.Value) numbers!.placed.set(items.length, evidence);
          items.push(TransferResultDependency(result, { name, value: result.Value }));
        }
      } else {
        let iteratorRecord;
        if (!(method instanceof UndefinedValue)) iteratorRecord = Q(yield* GetIteratorFromMethod(spreadObj, method));
        else if (spreadObj instanceof ObjectValue && !tupleComposite) return Throw.TypeError('$1 is not iterable', spreadObj);
        else iteratorRecord = Q(yield* GetIterator(spreadObj, 'sync'));
        const construction = spreadObj instanceof ObjectValue ? SpreadConstructionOf(spreadResult, spreadObj) : undefined;
        const start = items.length;
        while (true) {
          const frame = BeginIteratorConstruction(iteratorRecord, spreadObj, construction, capture);
          try {
            const next = EnsureCompletion(yield* IteratorStepValue(iteratorRecord));
            if (next.Type !== 'normal') return next;
            if (next.Value === 'done') break;
            const operand = CompleteIteratorConstruction(frame, next.Value, next);
            // Only a tuple Composite guarantees a source by ordinal.
            const evidence = tupleComposite ? spread?.get(items.length - start) : operand && spread?.get(operand);
            if (evidence) numbers!.placed.set(items.length, evidence);
            items.push(TransferResultDependency(next, { value: next.Value }));
          } finally {
            EndIteratorConstruction(frame);
          }
        }
      }
    } else {
      const result = EnsureCompletion(yield* EvaluateArgument(element as ParseNode.AssignmentExpressionOrHigher, contexts));
      if (result.Type !== 'normal') return result;
      if (arrayInput) CaptureArrayInput(element, result);
      CaptureWrittenNumber(element, result);
      items.push(TransferResultDependency(result, { value: result.Value, ...(numericInputs?.has(element) ? { source: element } : {}) }));
    }
  }

  SetEmptyReferenceRuns(items, emptyRuns);
  return items;
}

/** Rank visible declarations with the original names and already evaluated values. */
export function* SelectCallView(views: readonly SignatureRecord[], items: readonly ArgumentItem<Value>[], func: Value, context?: TypeRecord,
  numericInputs?: CallNumericInputs, numericEvidence?: NumericInputs) {
  const match = Q(yield* TrySelectCallView(views, items, context, numericInputs, false, numericEvidence));
  if (match.Kind === 'none') return Throw.TypeError('no overload of $1 matches these arguments', func);
  if (match.Kind === 'ambiguous') return Throw.TypeError('the call to $1 is ambiguous between overloads', func);
  return { signature: match.Signature.View!, groups: match.Groups };
}

export function* TrySelectCallView(views: readonly SignatureRecord[], items: readonly ArgumentItem<Value>[], context?: TypeRecord,
  numericInputs?: CallNumericInputs, construct = false, numericEvidence?: NumericInputs) {
  const candidates = views.map((View) => ({ View, Parameters: View.Parameters, ReturnType: View.Return ?? undefined,
    Untyped: (View as SignatureRecord & { Untyped?: boolean }).Untyped, Function: Value.undefined }));
  const source = numericInputs?.size ? {
    literalAt: (i: number) => {
      const input = items[i].source;
      return input !== undefined && numericInputs.has(input);
    },
    admits: (i: number, target: TypeRecord) => {
      const input = items[i].source;
      const destination = input && numericInputs.get(input)?.destinations.get(target);
      return destination === undefined ? undefined : destination !== null;
    },
  } : undefined;
  const checkedView = numericEvidence && { numericEvidence };
  const values = items.map((item) => item.value);
  items.forEach((item, i) => RetainArgumentResult(values, i, item));
  return yield* resolveOverloadChecked(candidates, values, context, items, source, { construct, checkedView });
}

/** Bind once-evaluated named contributions or reference forwarding occurrences. */
export function* BindCallArgumentItems(items: readonly ArgumentItem<Value>[], func: Value, signatureOrViews?: SignatureInView | readonly SignatureRecord[], contextualType?: TypeRecord,
  selectedGroups?: readonly number[][], numericInputs?: CallNumericInputs,
  receive?: (index: number, value: Value) => PlainEvaluator<Value>,
  numbers?: ReturnType<typeof ForwardedNumbers>): PlainEvaluator<Arguments> {
  let signature: SignatureInView | undefined;
  if (Array.isArray(signatureOrViews)) {
    if (signatureOrViews.length === 1) signature = signatureOrViews[0];
    else ({ signature, groups: selectedGroups } = Q(yield* SelectCallView(signatureOrViews, items, func, contextualType,
      numericInputs, numbers?.source)));
  } else signature = signatureOrViews as SignatureInView | undefined;
  if (!signature && (func as { OverloadFunctions?: readonly Value[] }).OverloadFunctions?.length) {
    return NamedCallArguments(items);
  }
  const info = signature ? parameterInfoOfSignature(signature) : { ...parameterInfo(func), initials: [] as (Value | undefined)[], types: [] as unknown[] };
  const { names, omittable, rests, refs, initials } = info;
  const types = signature ? info.types : (Q(yield* soleSignatureParameterTypes(func)) ?? []);

  const parameters = names.map((Name, i) => ({
    Name, Rest: rests[i], Ref: refs[i], Optional: omittable[i], Type: (types[i] ?? anyType) as TypeRecord,
  }));
  const placement = items.some((item) => item.name !== undefined) ? 'named' : 'positional';
  const plan = PrepareNamedArguments(parameters, items);
  let counts: readonly number[] | null = null;
  if (!plan.error && !selectedGroups) {
    const slots = plan.remaining.map(({ p }) => p);
    if (plan.positional.some((value) => value instanceof ReferenceValue) || slots.some((p) => p.Ref || p.Type.Kind === 'reference')) {
      counts = Q(yield* AssignRuntimeArguments(slots, plan.positional, PositionalReferenceRuns(items), placement));
    } else {
      const argumentTypes = plan.positional.map((value): TypeRecord => {
        const type = RuntimeTypeOf(value);
        return value instanceof ObjectValue ? type : { Kind: 'literal', Base: type, Value: value };
      });
      counts = assignArguments(slots, argumentTypes, placement);
    }
  }
  const placed = selectedGroups ? { groups: selectedGroups.map((group) => group.map((i) => items[i].value)), error: undefined } : CompleteNamedArguments(plan, counts);
  if (placed.error === 'unknown-name') {
    return Throw.TypeError('no parameter named $1 for this call', Value(placed.name!));
  }
  if (placed.error) {
    return Throw.TypeError('the named arguments do not satisfy the signature in view');
  }
  const indexPlan = PrepareNamedArguments(parameters, items.map((item, i) => ({ ...item, value: i })));
  const indexGroups = selectedGroups ?? CompleteNamedArguments(indexPlan, counts).groups;
  if (!ReferenceRunsAdmitted(parameters, items, indexGroups)) {
    return Throw.TypeError('$1', Value('a ref rest binds no array: forward it into a ref rest parameter'));
  }
  const result: Value[] = [];
  const lastEffective = placed.groups.findLastIndex((group, i) => group.length > 0 || initials[i] !== undefined);
  for (let i = 0; i < names.length; i += 1) {
    const values = placed.groups[i];
    if (values.length === 0 && !rests[i]) {
      if (!omittable[i] && (placement === 'named' || !admitsMissingValue(parameters[i]))) {
        return Throw.TypeError('no argument for the required parameter $1', Value(names[i]));
      }
      if (i > lastEffective) continue;
      if (placement === 'named' || (signature && omittable[i])) values.push(initials[i] ?? Value.undefined);
    }
    for (let offset = 0; offset < values.length; offset += 1) {
      let value = values[offset];
      const type = types[i] as TypeRecord | undefined;
      const sourceIndex = indexGroups[i][offset];
      if (receive && sourceIndex !== undefined) value = Q(yield* receive(sourceIndex, value));
      const source = sourceIndex === undefined ? undefined : items[sourceIndex].source;
      const numeric = source && numericInputs?.get(source);
      const destination = type && numeric?.destinations.get(type);
      if (numeric && destination) {
        const exact = DeferredLiteralValue(numeric.literal, destination);
        if (exact !== undefined) value = Q(exact);
      }
      if (signature && !rests[i] && type && type.Kind !== 'any'
          && !(value instanceof ObjectValue) && !(value instanceof ReferenceValue) && value !== Value.undefined) {
        value = Q(yield* ConvertValue(value, type));
      }
      // A view can reorder, overwrite or fill positions before forwarding
      // to the implementation. Only a surviving value keeps its evidence.
      result.push(value);
      if (sourceIndex !== undefined && items[sourceIndex].value === value) {
        const input = numbers?.source.get(sourceIndex);
        if (input) numbers!.placed.set(result.length - 1, input);
        RetainArgumentResult(result, result.length - 1, items[sourceIndex]);
      }
    }
  }
  if (!signature) SetNamedParameterCounts(result, func, placed.groups.map((group) => group.length));
  return result as Arguments;
}

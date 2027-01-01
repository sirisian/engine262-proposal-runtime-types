/**
 * #sec-callable-overload-contracts, #sec-matching-specialization-lists: selecting a callable's
 * specialized case for a DIRECT EXPLICIT call, `f.<A>(x)`.
 *
 * The group's roles are rebuilt with the same `GroupCallableDeclarations` the
 * checker runs, over a host whose written types were resolved first (the
 * matcher is synchronous), so the run time and the checker agree on owners,
 * attachment, and standalone cases. Then:
 *   1. the most specific attached case the arguments match (`SelectSpecialization`);
 *   2. otherwise a standalone case they match - a fixed position is more
 *      specific than one an owner's parameter reaches (rule 8);
 *   3. otherwise the owner's body, bound as any generic call is;
 *   4. otherwise no viable overload.
 * Two applicable cases neither more specific than the other are an ambiguity
 * naming both and the arguments.
 */

import { BeginFragmentEvaluation, EndFragmentEvaluation } from '../type-system/fragment-library.mts';
import { DeclarationGroup } from '../type-system/check.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { GetTypeObject } from '../type-system/intern.mts';
import { CallableCaptureAtDomain, CallableCaseInputs, RetainCallableCaseInputs, InCapturedTypeContext, type CapturedTypeContext, NewTypeParameterEnvironment, bindTypeParameter, TypeNodeToTypeRecord, markValueParameterBinding, pushTypeParameterFrame, popTypeParameterFrame, BindTypeParameterTyped, BindTypeArgumentRecordsInto, RuntimeTypeOf, valueArguments as argumentTypeOracle } from '../type-system/runtime.mts';
import { resolveOverloadChecked, resolveOverloadByTypes, describeParameters, assignArguments, type OverloadSignature } from '../type-system/overloads.mts';
import { displayType, builtinTypeRecord, makePrimitive, anyType, restElementType, type ParameterRecord, type TypeRecord } from '../type-system/records.mts';
import { IsSubtype } from '../type-system/relations.mts';
import { substituteFreeTypeParameters } from '../type-system/records.mts';
import { MatchSpecializationListWithDefaults, SpecializationPatternsOf, type PatternSlotParameter, type CaptureBindingRecord } from '../type-system/specialization-patterns.mts';
import { GroupCallableDeclarations, SelectSpecialization, SelectApplicableSpecialization, OwnerClausesRejected } from '../type-system/specialization-selection.mts';
import { CallableGroupHostFor, FixedTypeSubtrees, MatchStandaloneCase } from '../type-system/component-patterns.mts';
import { BindNamedArguments, type ArgumentItem } from '../type-system/named-arguments.mts';
import { ReferenceValue } from '../value.mts';
import { assignTypeArguments } from '../type-system/type-argument-order.mts';
import { Evaluate } from '../evaluator.mts';
import { IsFamilyConstraintEvaluationFailure } from '../type-system/runtime.mts';
import { DispatchSignaturesOf, classFrameOfMethod, SignaturesOf, InferGenericCallBindings, functionTypeParameters, functionWhereClauses, SpecializationWhereHolds, classFrameOfObject, CheckedConvertValue } from './runtime-types.mts';
import { SetCasePlacement, NamedCallArguments, NamedCallItemsOf, CheckedNumberViewOf, SelectedNamedArguments } from './named-call.mts';
import {
  Throw, Value, Q, Call, CreateBuiltinFunction, EnsureCompletion, GetValue, ToBoolean, ExecutionContext, surroundingAgent, type PlainEvaluator, type ValueEvaluator,
} from '#self';

type Argument = TypeRecord | number;
type Declaration = ParseNode & {
  TypeParameters?: ParseNode.TypeParameters | null, BodylessOwner?: boolean,
  BindingIdentifier?: { name?: string }, FormalParameters?: readonly ParseNode[],
};

export interface CaseChoice {
  /** The function to call: a case's, or the owner's for the fallback. */
  readonly fn: Value;
  /** The case's capture bindings, or the owner's completed parameter bindings. */
  readonly frame: Map<string, TypeRecord> | undefined;
  readonly owner?: boolean;
  readonly arguments?: readonly Value[];
  readonly parameters?: readonly ParameterRecord[];
}

const isCase = (d: Declaration | undefined) => d?.TypeParameters?.ListKind === 'specialization' || d?.TypeParameters?.ListKind === 'mixed';

/** The members of a group holding a specialized case, or *undefined* for any other callee. */
export function CaseGroupMembers(func: Value): readonly { fn: Value, declaration: Declaration }[] | undefined {
  const functions = (func as { OverloadFunctions?: readonly Value[] }).OverloadFunctions ?? [func];
  const members = functions
    .map((fn) => ({ fn, declaration: (fn as { ECMAScriptCode?: { parent?: Declaration } }).ECMAScriptCode?.parent }))
    .filter((m): m is { fn: Value, declaration: Declaration } => !!m.declaration);
  return members.some((m) => isCase(m.declaration)) ? members : undefined;
}

/**
 * Rule 4: a case takes part in ordinary overload resolution too, so one whose
 * value parameters cannot receive _count_ arguments does not apply - an
 * additive `f<uint8>(x: uint8, extra: string)` is not `f.<uint8>(3)`'s case,
 * and the owner's body runs. An unknown count (a spread) filters nothing.
 */
export function ValueArityAdmits(declaration: unknown, count: number | undefined): boolean {
  if (count === undefined) return true;
  // A function declares `FormalParameters`; a method, `UniqueFormalParameters`.
  const declared = declaration as { FormalParameters?: readonly { type?: string, Initializer?: unknown }[], UniqueFormalParameters?: readonly { type?: string, Initializer?: unknown }[] } | null;
  const formals = declared?.FormalParameters ?? declared?.UniqueFormalParameters ?? [];
  const rest = formals.some((p) => p.type === 'FunctionRestParameter' || p.type === 'BindingRestElement');
  const fixed = formals.filter((p) => p.type !== 'FunctionRestParameter' && p.type !== 'BindingRestElement');
  const required = fixed.filter((p) => !p.Initializer).length;
  return count >= required && (rest || count <= fixed.length);
}

export function* ResolvePatternTypes(list: ParseNode.TypeParameters | ParseNode.MatchExtendsPattern, resolved: Map<object, TypeRecord>): PlainEvaluator<void> {
  const resolveAll = function* resolveAll(nodes: readonly ParseNode[]): PlainEvaluator<void> {
    for (const node of nodes) {
      if (resolved.has(node)) continue;
      const completion = EnsureCompletion(yield* TypeNodeToTypeRecord(node as never));
      if (completion.Type === 'normal') {
        resolved.set(node, completion.Value as unknown as TypeRecord);
        if (node.type === 'TypeName' && completion.Value.Kind === 'nominal') {
          const parameters = (completion.Value.Declaration as Declaration).TypeParameters?.TypeParameterList ?? [];
          Q(yield* resolveAll(parameters.flatMap((p) => [p.TypeParameterDomain, p.TypeParameterDefault].filter(Boolean) as ParseNode[])));
        }
      }
    }
  };
  const written: ParseNode[] = [];
  const captureNames = new Set((list.Captures ?? []).map((c) => c.BindingIdentifier.name));
  if (list.type === 'MatchExtendsPattern') {
    written.push(...FixedTypeSubtrees(list.Type, captureNames));
  } else if (list.ListKind === 'parameters') {
    written.push(...(list.TypeParameterList ?? []).flatMap((tp) => [tp.TypeParameterDomain, tp.TypeParameterConstraint].filter(Boolean) as unknown as ParseNode[]));
  } else {
    for (const entry of SpecializationPatternsOf(list)) {
      written.push(...FixedTypeSubtrees(entry, captureNames));
    }
    // A mixed list's binders: their domains, bounds, and defaults.
    written.push(...(list.TypeParameterList ?? []).flatMap((tp) => [tp.TypeParameterDomain, tp.TypeParameterConstraint, tp.TypeParameterDefault].filter(Boolean) as unknown as ParseNode[]));
  }
  // Resolve a capture's bound as well as its domain before matching.
  const bounds = (list.Captures ?? []).flatMap((c) => [c.TypeParameterDomain, c.TypeParameterConstraint]).filter(Boolean) as ParseNode[];
  written.push(...bounds.flatMap((bound) => [...FixedTypeSubtrees(bound, captureNames), bound]));
  return yield* resolveAll(written);
}

/**
 * The group's roles at run time: every written type its lists name resolved
 * first (the matcher is synchronous), then the checker's `GroupCallableDeclarations`
 * over the resolved host, so both agree on owners, attachment, and standalone
 * cases.
 */
function* AnalyzeGroupAtRuntime(members: readonly { fn: Value, declaration: Declaration }[], name: string, classFrame: Map<string, TypeRecord> | null = null): PlainEvaluator<{
  analysis: ReturnType<typeof GroupCallableDeclarations<Argument>>, host: ReturnType<typeof CallableGroupHostFor>, resolve: (node: ParseNode) => TypeRecord | null,
}> {
  const resolved = new Map<object, TypeRecord>();
  for (const { fn, declaration } of members) {
    const list = declaration.TypeParameters;
    if (!list) continue;
    const resolve = () => ResolvePatternTypes(list, resolved);
    if (fn === Value.undefined) Q(yield* resolve());
    else Q(yield* InCallableDeclarationContext(fn, new Map(), classFrame, resolve));
  }
  const resolve = (node: ParseNode) => resolved.get(node) ?? null;
  const host = CallableGroupHostFor(resolve, (a, b) => IsSubtype(a, b, []));
  // A case is labelled by its declared name, whatever the callee was called.
  const labelOf = (d: Declaration) => `\`${d.BindingIdentifier?.name ?? name}${(d.TypeParameters as { sourceText?: string } | null)?.sourceText ?? ''}\``;
  const ownerParameters = (d: Declaration) => (d.TypeParameters?.TypeParameterList ?? []).map((tp) => {
    const written = tp.IsValueParameter ? (tp.TypeParameterDomain ?? tp.TypeParameterConstraint) : undefined;
    const domain = written ? resolve(written as unknown as ParseNode) : null;
    return {
      Name: tp.BindingIdentifier.name, Variadic: !!tp.IsVariadic, HasDefault: !!tp.TypeParameterDefault,
      Kind: tp.IsValueParameter ? 'value' : 'type', Binder: tp, DefaultSource: tp.TypeParameterDefault ?? undefined, ...(domain ? { Domain: domain } : {}),
    };
  });
  const declarations = members.map((m) => ({
    Node: m.declaration, List: m.declaration.TypeParameters ?? null, Label: labelOf(m.declaration),
    Parameters: m.declaration.TypeParameters?.ListKind === 'parameters' ? ownerParameters(m.declaration) : undefined,
  }));
  const analysis = GroupCallableDeclarations(declarations as never, host);
  // Fixed value patterns take their owner's domain just as explicit values and
  // defaults do. Otherwise the bound uint32 4 would not match the written 4.
  for (const { Owner, Case } of analysis.Attached) {
    const parameters = Owner.Parameters ?? [];
    const patterns = SpecializationPatternsOf(Case.List!);
    const assigned = assignTypeArguments(parameters, patterns, patterns.map(() => undefined), () => true);
    if (!assigned.ok) continue;
    for (let i = 0; i < parameters.length; i += 1) {
      const parameter = parameters[i] as { Kind?: string, Domain?: TypeRecord, Variadic?: boolean };
      if (parameter.Kind !== 'value' || !parameter.Domain) continue;
      const domain = parameter.Variadic ? restElementType(parameter.Domain) : parameter.Domain;
      for (const pattern of assigned.runs[i]!) {
        const record = resolve(pattern);
        if (record?.Kind !== 'literal') continue;
        const value = Q(yield* CheckedConvertValue(record.Value, domain));
        resolved.set(pattern, { Kind: 'literal', Value: value, Base: domain });
      }
    }
  }
  return { analysis, host, resolve };
}

/** A case's capture bindings as a type-parameter frame, values marked as value parameters. */
/**
 * #sec-generics, for a selected case: a value
 * binder keeps its declared type where it is read - `maximum: float32` bound
 * from `write.<float32, -1024, 1024, 18>` is a `float32`, so `value / maximum`
 * divides two `float32`s. The binder's literal binds through
 * `BindTypeParameterTyped`, as a declaration's defaults and a class
 * specialization's arguments do.
 */
function* TypedFrameOfBindings(declaration: unknown, bindings: readonly { Capture: { Name: string, Declaration?: ParseNode.CaptureBinding }, Value: Argument }[], standalone = false): PlainEvaluator<Map<string, TypeRecord>> {
  const frame = FrameOfBindings(bindings);
  const parameters = (declaration as { TypeParameters?: ParseNode.TypeParameters } | undefined)?.TypeParameters;
  const list = [...parameters?.TypeParameterList ?? [], ...parameters?.Captures ?? []];
  for (const tp of list) {
    const name = tp.BindingIdentifier?.name;
    const bound = name ? frame.get(name) : undefined;
    if (name && bound) {
      // A selected owner's type arguments also need declaration identity.
      // A name-only frame loses explicit bindings when body inference filters
      // out same-named parameters belonging to unrelated declarations.
      Q(yield* BindTypeParameterTyped(frame, name, bound, tp));
    }
  }
  if (standalone && parameters) {
    for (const capture of SpecializationPatternsOf(parameters)) {
      if (capture.type !== 'CaptureBinding' || !capture.TypeParameterDomain) continue;
      const name = capture.BindingIdentifier.name;
      const bound = frame.get(name);
      if (!bound) continue;
      const domain = Q(yield* TypeNodeToTypeRecord(capture.TypeParameterDomain));
      const value = Q(yield* CallableCaptureAtDomain(bound, domain, capture.IsVariadic));
      bindTypeParameter(frame, name, value, capture);
    }
  }
  return frame;
}

function FrameOfBindings(bindings: readonly { Capture: { Name: string, Declaration?: ParseNode.CaptureBinding }, Value: Argument }[]): Map<string, TypeRecord> {
  const frame = new Map<string, TypeRecord>();
  for (const b of bindings) {
    const record = typeof b.Value === 'number'
      ? markValueParameterBinding({ Kind: 'literal', Value: Value(b.Value), Base: makePrimitive('number') } as unknown as TypeRecord)
      : b.Value.Kind === 'object' || b.Value.Kind === 'literal' ? markValueParameterBinding({ ...b.Value }) : b.Value;
    bindTypeParameter(frame, b.Capture.Name, record, b.Capture.Declaration);
  }
  return frame;
}

/** Reuse selection's structural matcher and typed bindings in the source
 * declaration's environment. A structural miss carries no contract for this application. */
export function* MatchInheritedCallableList(declaration: ParseNode, inputs: readonly TypeRecord[]): PlainEvaluator<Map<string, TypeRecord> | undefined> {
  const list = (declaration as Declaration).TypeParameters!;
  if (list.ListKind === 'parameters') {
    const frame = new Map<string, TypeRecord>();
    const bound = EnsureCompletion(yield* BindTypeArgumentRecordsInto(list.TypeParameterList, inputs, inputs.map(() => undefined), frame, 'the method'));
    if (bound.Type !== 'normal') {
      if (IsFamilyConstraintEvaluationFailure(bound.Value)) return bound;
      return undefined;
    }
    return Q(yield* TypedFrameOfBindings(declaration, list.TypeParameterList.map((p, i) =>
      ({ Capture: { Name: p.BindingIdentifier.name }, Value: bound.Value[i] }))));
  }
  // An attached selector's omitted entries test its original owner's
  // defaults. Matching it as a standalone shorter list would drop a promise.
  const owners = DeclarationGroup(declaration).filter((node) => (node as Declaration).TypeParameters?.ListKind === 'parameters');
  if (owners.length) {
    const group = [...owners, declaration].map((node) => ({ declaration: node as Declaration, fn: Value.undefined }));
    const { analysis, host } = Q(yield* AnalyzeGroupAtRuntime(group, 'the method'));
    const owner = analysis.Attached.find((pair) => pair.Case.Node === declaration)?.Owner;
    if (owner) {
      const params = (owner.Node as Declaration).TypeParameters!.TypeParameterList;
      const defaulted = new Set<ParseNode.TypeParameter>();
      const bound = EnsureCompletion(yield* BindTypeArgumentRecordsInto(params, inputs, inputs.map(() => undefined),
        new Map(), 'the method', undefined, undefined, undefined, defaulted));
      if (bound.Type !== 'normal') {
        if (IsFamilyConstraintEvaluationFailure(bound.Value)) return bound;
        return undefined;
      }
      const matched = Q(yield* CompleteOwnerMatch(MatchOwnerCase(owner, list, bound.Value, host, new Map(), defaulted),
        (request) => EvaluateSelectorDefault(request, 'the method')));
      if (matched === 'no-match') return undefined;
      return Q(yield* TypedFrameOfBindings(declaration, matched));
    }
  }
  const resolved = new Map<object, TypeRecord>();
  Q(yield* ResolvePatternTypes(list, resolved));
  const match = MatchStandaloneCase(list, inputs, (node) => resolved.get(node) ?? null, (a, b) => IsSubtype(a, b, []), displayType);
  if (match.Kind !== 'match') return undefined;
  return Q(yield* TypedFrameOfBindings(declaration, match.Bindings.map((b) => ({ Capture: { Name: b.Name }, Value: b.Value })), true));
}

/** An owner's variadic binding occupies one slot in its frame but supplies
 * the separate ordered inputs examined by a standalone method selector. */
export function OrderedCallableInputs(parameters: readonly ParseNode.TypeParameter[], bound: readonly TypeRecord[]): readonly TypeRecord[] {
  return bound.flatMap((value, i) => parameters[i]?.IsVariadic && value.Kind === 'tuple'
    ? value.Elements.map((element) => element.Type) : [value]);
}

interface SelectorDefaultRequest {
  readonly Owner: Declaration;
  readonly Index: number;
  readonly Arguments: readonly Argument[];
}

type CaseReply = boolean | Argument | undefined;
type Owner = { readonly Node: ParseNode, readonly Parameters?: readonly PatternSlotParameter<Argument>[] };

/** An application default already used by the owner is the witness for that
 * slot. An explicitly supplied argument needs the owner's default only after
 * the preceding selector entries have matched. Each owner has its own cache. */
function* MatchOwnerCase(owner: Owner, list: ParseNode.TypeParameters, args: readonly Argument[],
  host: ReturnType<typeof CallableGroupHostFor>, defaults: Map<number, Argument | undefined>,
  defaulted?: ReadonlySet<ParseNode.TypeParameter>): Generator<SelectorDefaultRequest, CaptureBindingRecord<Argument>[] | 'no-match', CaseReply> {
  const steps = MatchSpecializationListWithDefaults(list, owner.Parameters ?? [], args, host);
  const declaration = owner.Node as Declaration;
  let step = steps.next();
  while (!step.done) {
    const index = step.value;
    if (!defaults.has(index)) {
      const value = defaulted?.has(declaration.TypeParameters!.TypeParameterList[index])
        ? args[index] : (yield { Owner: declaration, Index: index, Arguments: args }) as Argument | undefined;
      defaults.set(index, value);
    }
    step = steps.next(defaults.get(index));
  }
  return step.value;
}

/** Run in the owner's declaration context, with preceding arguments bound in
 * parameter order. Ordinary binding applies the declared value domain too. */
function* EvaluateSelectorDefault(request: SelectorDefaultRequest, name: string): PlainEvaluator<TypeRecord> {
  const binders = request.Owner.TypeParameters!.TypeParameterList;
  const earlier = binders.slice(0, request.Index);
  const frame = new Map<string, TypeRecord>();
  earlier.forEach((binder, i) => {
    const arg = request.Arguments[i];
    bindTypeParameter(frame, binder.BindingIdentifier.name, typeof arg === 'number'
      ? { Kind: 'literal', Value: Value(arg), Base: makePrimitive('number') } : arg, binder);
  });
  const context = surroundingAgent.runningExecutionContext;
  const previous = context.LexicalEnvironment;
  context.LexicalEnvironment = NewTypeParameterEnvironment(previous, earlier, frame);
  try {
    const values = Q(yield* BindTypeArgumentRecordsInto([binders[request.Index]], [], [], frame, name));
    return values[0];
  } finally {
    context.LexicalEnvironment = previous;
  }
}

function* CompleteOwnerMatch(steps: ReturnType<typeof MatchOwnerCase>,
  read: (request: SelectorDefaultRequest) => PlainEvaluator<TypeRecord>): PlainEvaluator<CaptureBindingRecord<Argument>[] | 'no-match'> {
  let step = steps.next();
  while (!step.done) {
    const value = Q(yield* read(step.value));
    step = steps.next(value);
  }
  return step.value;
}

/**
 * #sec-specialization-lists: the case of a CLASS family an application selects - the
 * unique most specific case whose list matches the application's arguments,
 * by the same rule function cases use (SelectSpecialization), so declaration
 * order never decides - with the frame binding its captures; *undefined* when
 * no case applies and the primary's body runs. Two maximal cases are a
 * TypeError naming both.
 */
export function* SelectClassCase(primary: Declaration, cases: readonly Declaration[], args: readonly Argument[], primaryContext?: CapturedTypeContext):
  PlainEvaluator<{ Declaration: Declaration, Frame: Map<string, TypeRecord> } | undefined> {
  if (cases.length === 0) return undefined;
  const name = primary.BindingIdentifier?.name ?? '';
  const members = [primary, ...cases].map((declaration) => ({ fn: Value.undefined as Value, declaration }));
  const { analysis, host } = Q(yield* AnalyzeGroupAtRuntime(members, name));
  const owner = analysis.Owners.find((o) => o.Node === primary);
  if (!owner) return undefined;
  const defaults = new Map<number, Argument | undefined>();
  const read = (request: SelectorDefaultRequest) => primaryContext
    ? InCapturedTypeContext(primaryContext, () => EvaluateSelectorDefault(request, name)) : EvaluateSelectorDefault(request, name);
  const attached = [];
  for (const a of analysis.Attached) {
    if (a.Owner !== owner) continue;
    const matched = Q(yield* CompleteOwnerMatch(MatchOwnerCase(owner, a.Case.List!, args, host, defaults), read));
    if (matched === 'no-match') continue;
    // #sec-generic-where: a specialization's `where` clauses are its
    // selection filter. One whose clauses do not all hold for the
    // application is not applicable to it, and selection proceeds among the rest.
    const node = a.Case.Node as { WhereClauses?: readonly ParseNode[] | null, ClassTail?: { WhereClauses?: readonly ParseNode[] | null }, TypeParameters?: { Captures?: readonly ParseNode.CaptureBinding[] } | null };
    const clauses = node.WhereClauses ?? node.ClassTail?.WhereClauses ?? [];
    if (clauses.length > 0) {
      const frame = Q(yield* TypedFrameOfBindings(a.Case.Node, matched as never));
      const context = surroundingAgent.runningExecutionContext;
      const prior = context.LexicalEnvironment;
      context.LexicalEnvironment = NewTypeParameterEnvironment(prior as never, (node.TypeParameters?.Captures ?? []) as never, frame) as never;
      pushTypeParameterFrame(frame);
      let holds = true;
      try {
        for (const clause of clauses) {
          const predicate = (clause as unknown as { RefinementPredicate?: ParseNode }).RefinementPredicate;
          if (!predicate) continue;
          BeginFragmentEvaluation();
          let verdict;
          try {
            verdict = Q(yield* GetValue(Q(yield* Evaluate(predicate as never))));
          } finally {
            EndFragmentEvaluation();
          }
          if (ToBoolean(verdict) === Value.false) {
            holds = false;
            break;
          }
        }
      } finally {
        popTypeParameterFrame();
        context.LexicalEnvironment = prior;
      }
      if (!holds) continue;
    }
    attached.push({ c: { List: a.Case.List!, Declaration: a.Case.Node, Label: a.Case.Label }, b: matched });
  }
  const result = SelectApplicableSpecialization(attached, owner.Parameters as never, host, (q) => defaults.get(q));
  if (result.Kind === 'ambiguous') {
    return Throw.TypeError('$1 both apply to this application of $2, and neither is more specific; declare a case for it',
      Value(result.Cases.map((c) => c.Label).join(' and ')), Value(name));
  }
  if (result.Kind !== 'selected') return undefined;
  const bindings = result.Bindings as unknown as readonly { Capture: { Name: string, Declaration?: ParseNode.CaptureBinding }, Value: Argument }[];
  const frame = Q(yield* TypedFrameOfBindings(result.Case.Declaration, bindings));
  return { Declaration: result.Case.Declaration as Declaration, Frame: frame };
}

/**
 * #sec-callable-overload-contracts: an IMPLICIT call, `f(x)`, into a
 * group holding a case. Ordinary value resolution chooses among the owner (its
 * binding inferred, as any generic call's), the additive cases, and the
 * standalone cases - a replacement is reached only through its owner. When the
 * owner wins, its inferred binding selects among its attached replacements
 * (as an explicit call's arguments would), else its body runs; a bodyless
 * owner no replacement matches is no viable overload.
 */
export function* DispatchCaseGroup(
  overloaded: Value,
  args: readonly Value[],
  thisValue: Value,
  name: string,
  callContext: TypeRecord | undefined,
): ValueEvaluator {
  const members = CaseGroupMembers(overloaded) ?? [];
  const classFrame = classFrameOfObject(thisValue);
  const { analysis, host } = Q(yield* AnalyzeGroupAtRuntime(members, name, classFrame));
  const declarationOf = (fn: Value) => members.find((m) => m.fn === fn)?.declaration;
  // The checker records each attached case's role; unrecorded is a replacement.
  const replacements = new Set<object>(analysis.Attached
    .filter((a) => (a.Case.Node as { CaseRole?: string }).CaseRole !== 'additive')
    .map((a) => a.Case.Node as object));
  const signatures = Q(yield* SignaturesOf(overloaded, (fn) => !replacements.has(declarationOf(fn) as object))) as readonly OverloadSignature[];
  // Overloading on return type (the contextual type) must not filter out an
  // owner that routes to replacements: its own return is not the call's when a
  // replacement is chosen (`const c: 'u' = f(x)` with `f<uint8>(x: uint8): 'u'`).
  // The chosen declaration's return is checked where the result is bound.
  const routes = analysis.Owners.some((o) => analysis.Attached.some((a) => a.Owner === o && replacements.has(a.Case.Node as object)));
  const resolution = Q(yield* resolveOverloadChecked(signatures, args, routes ? undefined : callContext, NamedCallItemsOf(args), undefined, { checkedView: CheckedNumberViewOf(args, overloaded) }));
  if (resolution.Kind === 'none') {
    return Throw.TypeError('no overload of $1 matches these arguments', Value(name));
  }
  if (resolution.Kind === 'ambiguous') {
    return Throw.TypeError('the call to $1 is ambiguous between overloads', Value(name));
  }
  const chosen = resolution.Signature.Function;
  if (resolution.Groups) args = SelectedNamedArguments(chosen, resolution.Signature.Parameters, args, resolution.Groups);
  const chosenDeclaration = declarationOf(chosen);
  const owner = analysis.Owners.find((o) => o.Node === chosenDeclaration);
  if (owner) {
    const attached = analysis.Attached
      .filter((a) => a.Owner === owner && replacements.has(a.Case.Node as object) && ValueArityAdmits(a.Case.Node, args.length))
      .map((a) => ({ List: a.Case.List!, Declaration: a.Case.Node, Label: a.Case.Label }));
    if (attached.length > 0) {
      const defaulted = new Set<ParseNode.TypeParameter>();
      const inferred = Q(yield* InCallableDeclarationContext(chosen, new Map(), classFrame, () =>
        InferGenericCallBindings(chosen as never, args, undefined, undefined, defaulted)));
      const ownerArgs = (owner.Parameters ?? []).map((p) => inferred?.get(p.Name));
      if (ownerArgs.every((a) => a !== undefined)) {
        const defaults = new Map<number, Argument | undefined>();
        const read = (request: SelectorDefaultRequest) => InCallableDeclarationContext(chosen, new Map(), classFrame, () => EvaluateSelectorDefault(request, name));
        const remaining = [];
        for (const candidate of attached) {
          const matched = Q(yield* CompleteOwnerMatch(MatchOwnerCase(owner, candidate.List, ownerArgs as TypeRecord[], host, defaults, defaulted), read));
          if (matched === 'no-match') continue;
          const fn = members.find((m) => m.declaration === candidate.Declaration)!.fn;
          const frame = Q(yield* TypedFrameOfBindings(candidate.Declaration, matched as never));
          RetainCallableCaseInputs(fn, frame, OrderedCallableInputs((owner.Node as Declaration).TypeParameters!.TypeParameterList, ownerArgs as TypeRecord[]));
          if (Q(yield* CaseFilterHolds(fn, frame, classFrame))) remaining.push({ c: candidate, b: matched });
        }
        const result = SelectApplicableSpecialization(remaining, owner.Parameters as never, host, (q) => defaults.get(q));
        if (result.Kind === 'ambiguous') {
          return Throw.TypeError('$1', Value(`${result.Cases.map((c) => c.Label).join(' and ')} both apply to this call, and neither is more specific than the other`));
        }
        if (result.Kind === 'selected') {
          const fn = members.find((m) => m.declaration === result.Case.Declaration)!.fn;
          const dispatchFrame = Q(yield* TypedFrameOfBindings((result as { Case?: { Declaration?: unknown } }).Case?.Declaration, result.Bindings as never));
          RetainCallableCaseInputs(fn, dispatchFrame, OrderedCallableInputs((owner.Node as Declaration).TypeParameters!.TypeParameterList, ownerArgs as TypeRecord[]));
          pushTypeParameterFrame(dispatchFrame);
          try {
            return yield* WithSelectedInvocation(fn, function* callCase() {
              return yield* Call(fn, thisValue, args as Value[]);
            });
          } finally {
            popTypeParameterFrame();
          }
        }
      }
    }
    if ((owner.Node as Declaration).BodylessOwner) {
      return Throw.TypeError('$1', Value(`no overload of \`${name}\` applies to this call: no case matches, and its owner has no body`));
    }
    // The owner's body, chosen by this selection: a class operator's owner is
    // otherwise refused beside its cases (the step-1 sibling guard).
    return yield* WithSelectedInvocation(chosen, function* callOwner() {
      return yield* Call(chosen, thisValue, args as Value[]);
    });
  }
  // An additive or standalone case, chosen by its own value signature.
  return yield* WithSelectedInvocation(chosen, function* callChosen() {
    return yield* Call(chosen, thisValue, args as Value[]);
  });
}

/**
 * #sec-generic-where: whether a case's `where` filters hold for
 * its bindings, evaluated before any call as a generic application's clauses
 * are (#sec-generic-where), with the receiver's class bindings - a method's
 * filter reads its class's parameters. A case whose filter does not hold is
 * not applicable. Verdicts are memoized by class and case bindings together,
 * so one class specialization's verdict never answers for another's.
 */
export function* CaseFilterHolds(fn: Value, frame: Map<string, TypeRecord>, classFrame: Map<string, TypeRecord> | null): PlainEvaluator<boolean> {
  const clauses = functionWhereClauses(fn as never);
  if (!clauses) return true;
  const key = new Map<string, TypeRecord>([...(classFrame ?? new Map()), ...frame]);
  // Evaluated in the case's own declaring context, where its names were
  // written: a call may reach here from a built-in (the overload dispatch),
  // whose context has no environment.
  const declared = fn as unknown as { Environment?: unknown, PrivateEnvironment?: unknown, Realm?: unknown, ScriptOrModule?: unknown };
  const context = new ExecutionContext();
  context.Function = Value.null;
  context.Realm = declared.Realm as never;
  context.ScriptOrModule = declared.ScriptOrModule as never;
  const declaration = (fn as { ECMAScriptCode?: { parent?: Declaration } }).ECMAScriptCode?.parent;
  const parameters = [...functionTypeParameters(fn as never) ?? [], ...declaration?.TypeParameters?.Captures ?? []];
  context.LexicalEnvironment = NewTypeParameterEnvironment(declared.Environment as never, parameters, frame);
  context.VariableEnvironment = declared.Environment as never;
  context.PrivateEnvironment = declared.PrivateEnvironment as never;
  surroundingAgent.executionContextStack.push(context);
  if (classFrame) pushTypeParameterFrame(classFrame);
  pushTypeParameterFrame(frame);
  try {
    return yield* SpecializationWhereHolds(fn, key, frame);
  } finally {
    popTypeParameterFrame();
    if (classFrame) popTypeParameterFrame();
    surroundingAgent.executionContextStack.pop(context);
  }
}

export interface CaseCandidate {
  readonly Declaration: ParseNode;
  readonly Inputs?: readonly (TypeRecord | undefined)[];
  readonly Bindings: readonly { readonly Name: string, readonly Value: Argument }[];
}

export function CaseFormals(declaration: unknown): readonly ParseNode[] {
  const d = declaration as { FormalParameters?: readonly ParseNode[], UniqueFormalParameters?: readonly ParseNode[] };
  return d.FormalParameters ?? d.UniqueFormalParameters ?? [];
}

export function CaseParameters(declaration: unknown, resolve: (annotation: ParseNode.TypeAnnotation) => TypeRecord): ParameterRecord[] {
  const formals = CaseFormals(declaration);
  return describeParameters(formals, resolve).map((p, i) => ({ ...p, Ref: !!(formals[i] as { Ref?: boolean }).Ref }));
}

/** Use ordinary named-argument binding for each instantiated candidate. */
export function PlaceCaseArguments<T>(parameters: readonly ParameterRecord[], items: readonly ArgumentItem<T>[],
  typeOf: (value: T) => TypeRecord, omitted: T): T[] | null {
  const placed = BindNamedArguments(parameters, items, (slots, values) => assignArguments(slots, values.map(typeOf)));
  if (placed.error) return null;
  return placed.groups.flatMap((group, i) => group.length === 0 && !parameters[i]!.Rest ? [omitted] : group);
}

export function CaseArgumentsAdmit(parameters: readonly ParameterRecord[], types: readonly TypeRecord[], refs: readonly boolean[]): boolean {
  // This caller carries borrow mode separately from its referent types. Restore
  // the contribution before the shared resolver judges receiving contracts.
  const admitted: TypeRecord[] = types.map((type, i) => {
    if (refs[i]) return { Kind: 'reference', Target: type };
    // A written undefined and a named-placement gap trigger the same default.
    return type.Kind === 'literal' && type.Value === Value.undefined ? type.Base : type;
  });
  return resolveOverloadByTypes([{ Parameters: parameters, Function: Value.undefined }], admitted).Kind === 'resolved';
}

/** Resolve a declaration's types in its lexical environment, under this binding. */
export function* InCallableDeclarationContext<T>(fn: Value, frame: Map<string, TypeRecord>, classFrame: Map<string, TypeRecord> | null,
  body: () => PlainEvaluator<T>): PlainEvaluator<T> {
  const declared = fn as unknown as { Environment?: unknown, PrivateEnvironment?: unknown, Realm?: unknown, ScriptOrModule?: unknown, TypeParameterFrame?: Map<string, TypeRecord> };
  const context = new ExecutionContext();
  context.Function = Value.null;
  context.Realm = declared.Realm as never;
  context.ScriptOrModule = declared.ScriptOrModule as never;
  const declaration = (fn as { ECMAScriptCode?: { parent?: Declaration } }).ECMAScriptCode?.parent;
  const parameters = [...functionTypeParameters(fn as never) ?? [], ...declaration?.TypeParameters?.Captures ?? []];
  context.LexicalEnvironment = NewTypeParameterEnvironment(declared.Environment as never, parameters, frame);
  context.VariableEnvironment = declared.Environment as never;
  context.PrivateEnvironment = declared.PrivateEnvironment as never;
  surroundingAgent.executionContextStack.push(context);
  if (declared.TypeParameterFrame) pushTypeParameterFrame(declared.TypeParameterFrame);
  if (classFrame) pushTypeParameterFrame(classFrame);
  pushTypeParameterFrame(frame);
  try {
    return yield* body();
  } finally {
    popTypeParameterFrame();
    if (classFrame) popTypeParameterFrame();
    if (declared.TypeParameterFrame) popTypeParameterFrame();
    surroundingAgent.executionContextStack.pop(context);
  }
}

/** The outcome of `SelectCase`. */
export type CaseSelection =
  | { readonly Kind: 'case', readonly Declaration: ParseNode, readonly Bindings: readonly { readonly Name: string, readonly Value: TypeRecord | number }[] }
  | { readonly Kind: 'owner', readonly Declaration: ParseNode }
  | { readonly Kind: 'error', readonly Message: string, readonly noMatch?: boolean };

type Ordered = { ok: true, ordered: (TypeRecord | undefined)[] } | { ok: false, unknown?: string };

/**
 * #sec-callable-overload-contracts: the arguments in a candidate's own
 * positions. A positional argument fills the next position; a named one the
 * position its label names. An unlabeled position (a selector, a pattern-only
 * case's entry) takes no name, and a capture's name is never a label.
 */
function OrderByLabels(labels: readonly (string | undefined)[], args: readonly TypeRecord[], names: readonly (string | undefined)[]): Ordered {
  const ordered: (TypeRecord | undefined)[] = [];
  let seenNamed = false;
  for (let i = 0; i < args.length; i += 1) {
    const label = names[i];
    if (label === undefined) {
      if (seenNamed || ordered.length >= labels.length) return { ok: false };
      ordered.push(args[i]);
      continue;
    }
    seenNamed = true;
    const at = labels.indexOf(label);
    if (at === -1) return { ok: false, unknown: label };
    if (ordered[at] !== undefined) return { ok: false };
    while (ordered.length <= at) ordered.push(undefined);
    ordered[at] = args[i];
  }
  return { ok: true, ordered };
}

/**
 * #sec-callable-overload-contracts, #sec-matching-specialization-lists: the choice for a direct explicit call, for
 * the checker and the run time alike. Each candidate orders the arguments by
 * its own labels - an attached case by its owner's, a mixed case by its
 * binders', a pattern-only case by none - and then: the most specific attached
 * case; otherwise a matching standalone case (rule 8); otherwise the owner's
 * body; otherwise no viable overload. A label no candidate knows is named.
 * Each structural match yields its bindings for signature/filter admission
 * before ranking. The checker answers synchronously; runtime may evaluate a
 * filter. Both use the same ordering without selecting an inapplicable winner.
 */
export function* SelectCase(
  analysis: ReturnType<typeof GroupCallableDeclarations<Argument>>,
  args: readonly TypeRecord[],
  names: readonly (string | undefined)[],
  valueCount: number | undefined,
  host: ReturnType<typeof CallableGroupHostFor>,
  resolve: (node: ParseNode) => TypeRecord | null,
  isSubtype: (sub: TypeRecord, sup: TypeRecord) => boolean,
  describe: (t: TypeRecord) => string,
  name: string,
  boundOwners: ReadonlyMap<ParseNode, readonly TypeRecord[]>,
  defaulted: ReadonlySet<ParseNode.TypeParameter>,
): Generator<CaseCandidate | SelectorDefaultRequest, CaseSelection, CaseReply> {
  const tuple = `(${args.map((a, i) => `${names[i] !== undefined ? `${names[i]}: ` : ''}${describe(a)}`).join(', ')})`;
  const unknown = new Set<string>();
  // Whether some candidate took the labels: then a label is not what failed.
  let labelsTaken = false;
  const ownerLabels = (o: { Parameters?: readonly { Name: string }[] }) => (o.Parameters ?? []).map((p) => p.Name);
  for (const owner of analysis.Owners) {
    const filled = boundOwners.get(owner.Node);
    if (!filled) {
      for (const label of names) if (label !== undefined && !ownerLabels(owner).includes(label)) unknown.add(label);
      continue;
    }
    labelsTaken = true;
    const defaults = new Map<number, Argument | undefined>();
    const attached = [];
    for (const a of analysis.Attached) {
      if (a.Owner !== owner || !ValueArityAdmits(a.Case.Node, valueCount)) continue;
      const matched = yield* MatchOwnerCase(owner, a.Case.List!, filled, host, defaults, defaulted);
      if (matched === 'no-match') continue;
      const bindings = (matched as readonly { Capture: { Name: string, Declaration?: ParseNode.CaptureBinding }, Value: Argument }[])
        .map((b) => ({ Name: b.Capture.Name, Value: b.Value }));
      if (yield { Declaration: a.Case.Node, Bindings: bindings, Inputs: OrderedCallableInputs((owner.Node as Declaration).TypeParameters!.TypeParameterList, filled) }) {
        attached.push({ c: { List: a.Case.List!, Declaration: a.Case.Node, Label: a.Case.Label }, b: matched });
      }
    }
    const result = SelectApplicableSpecialization(attached, owner.Parameters as never, host, (q) => defaults.get(q));
    if (result.Kind === 'selected') {
      return { Kind: 'case', Declaration: result.Case.Declaration!, Bindings: (result.Bindings as readonly { Capture: { Name: string, Declaration?: ParseNode.CaptureBinding }, Value: TypeRecord | number }[]).map((b) => ({ Name: b.Capture.Name, Value: b.Value })) };
    }
    if (result.Kind === 'ambiguous') {
      return { Kind: 'error', Message: `${result.Cases.map((c) => c.Label).join(' and ')} both apply to ${tuple}, and neither is more specific than the other; declare a case for their intersection` };
    }
  }
  const matching: { d: ParseNode, list: ParseNode.TypeParameters, ordered: readonly (TypeRecord | undefined)[], bindings: readonly { Name: string, Value: TypeRecord }[], label: string }[] = [];
  for (const d of analysis.Standalone) {
    if (!d.List || d.List.ListKind === 'parameters' || !ValueArityAdmits(d.Node, valueCount)) continue;
    const kinds = (d.List as { EntryKinds?: readonly string[] }).EntryKinds ?? SpecializationPatternsOf(d.List).map(() => 'argument');
    let binder = 0;
    const labels = kinds.map((k) => (k === 'parameter' ? (d.List!.TypeParameterList ?? [])[binder++]?.BindingIdentifier.name : undefined));
    // A pattern list with a spread entry (`<const T, ...const Rest>`) called
    // positionally takes its arguments as given - the spread covers a run
    // longer than one - as a variadic owner does (steps 9n and 9p).
    const spreadList = d.List.ListKind === 'specialization' && names.every((n) => n === undefined)
      && SpecializationPatternsOf(d.List).some((e) => (e as { IsSpread?: boolean }).IsSpread === true
        || ((e as { type?: string }).type === 'CaptureBinding' && (e as { IsVariadic?: boolean }).IsVariadic === true));
    const order = spreadList ? { ok: true as const, ordered: [...args] } : OrderByLabels(labels, args, names);
    if (!order.ok) {
      if (order.unknown) unknown.add(order.unknown);
      continue;
    }
    labelsTaken = true;
    const result = MatchStandaloneCase(d.List, order.ordered, resolve, isSubtype, describe);
    if (result.Kind === 'bound') return { Kind: 'error', Message: `${d.Label} applies to ${tuple}, but ${result.Message}` };
    if (result.Kind === 'match' && (yield { Declaration: d.Node, Bindings: result.Bindings, Inputs: order.ordered })) {
      matching.push({ d: d.Node, list: d.List, ordered: order.ordered, bindings: result.Bindings, label: d.Label });
    }
  }
  if (matching.length === 1) return { Kind: 'case', Declaration: matching[0]!.d, Bindings: matching[0]!.bindings };
  if (matching.length > 1) {
    // Pattern-only standalone cases of one arity rank by specificity, as an
    // owner's attached cases do (section 6.1; rule 8): `write<uint8>` is more
    // specific than `write<uint.<const N>>` at `uint8`.
    const arity = SpecializationPatternsOf(matching[0]!.list).length;
    if (matching.every((m) => m.list.ListKind === 'specialization' && SpecializationPatternsOf(m.list).length === arity)
        && matching[0]!.ordered.every((a) => a !== undefined)) {
      const positions = Array.from({ length: arity }, (_e, i) => ({ Name: `#${i}`, Variadic: false, HasDefault: false }));
      const ranked = SelectSpecialization(matching.map((m) => ({ List: m.list, Declaration: m.d, Label: m.label })), positions as never, matching[0]!.ordered as TypeRecord[], host as never);
      if (ranked.Kind === 'selected') {
        return { Kind: 'case', Declaration: ranked.Case.Declaration!, Bindings: (ranked.Bindings as readonly { Capture: { Name: string, Declaration?: ParseNode.CaptureBinding }, Value: TypeRecord | number }[]).map((b) => ({ Name: b.Capture.Name, Value: b.Value })) };
      }
    }
    return { Kind: 'error', Message: `${matching.map((m) => m.label).join(' and ')} both apply to ${tuple}, and neither is more specific than the other` };
  }
  for (const owner of analysis.Owners) {
    const bound = boundOwners.get(owner.Node);
    if (!bound || (owner.Node as Declaration).BodylessOwner || !ValueArityAdmits(owner.Node, valueCount)) continue;
    const bindings = (owner.Parameters ?? []).map((p, i) => ({ Name: p.Name, Value: bound[i]! }));
    if (yield { Declaration: owner.Node, Bindings: bindings }) return { Kind: 'owner', Declaration: owner.Node };
  }
  if (unknown.size > 0 && !labelsTaken) {
    const label = [...unknown][0];
    return { Kind: 'error', noMatch: true, Message: `\`${label}\` names no type parameter of \`${name}\` that the arguments reach; a capture's name is not a label, and a pattern-only case's positions take none` };
  }
  // Why the owner's body is not the fallback: there is none, it has no body,
  // or it does not take these arguments (their count or labels).
  const why = analysis.Owners.length === 0 ? 'it has no owner'
    : analysis.Owners.every((o) => (o.Node as { BodylessOwner?: boolean }).BodylessOwner) ? 'its owner has no body'
      : 'its owner does not take these arguments';
  return { Kind: 'error', noMatch: true, Message: `no overload of \`${name}\` applies to ${tuple}: no case matches, and ${why}` };
}

/**
 * #sec-generic-function-values: a stored application's case as a callable:
 * each call runs the case in its captures' frame, as a selected invocation.
 * One value per case function and binding, so `f.<T: uint8> === f.<uint8>`,
 * while a case function of another closure's evaluation is another.
 */
interface StoredCaseNode {
  readonly next: Map<string | object, StoredCaseNode>;
  value?: Value;
}
const storedCaseValues = new WeakMap<object, StoredCaseNode>();
/**
 * What a specialization value selected - its group, the chosen
 * declaration's function, and a case's capture frame - for its reflected type
 * and its declaration reflection.
 */
const selections = new WeakMap<object, { group: Value, fn: Value, frame: Map<string, TypeRecord> | undefined }>();
export function RecordSelection(value: Value, group: Value, fn: Value, frame: Map<string, TypeRecord> | undefined): void {
  selections.set(value as object, { group, fn, frame });
}
export function SelectionOfValue(value: unknown): { group: Value, fn: Value, frame: Map<string, TypeRecord> | undefined } | undefined {
  return value && typeof value === 'object' ? selections.get(value) : undefined;
}
export function StoredCaseValue(fn: Value, frame: Map<string, TypeRecord>, name: string, group?: Value): Value {
  let cache: StoredCaseNode = storedCaseValues.get(fn as object) ?? { next: new Map() };
  storedCaseValues.set(fn as object, cache);
  // Interned Type Objects preserve SameType/SameValue, including signed zero
  // and nominal declarations that happen to have the same display name.
  for (const input of CallableCaseInputs(fn, frame) ?? []) {
    const key = GetTypeObject(input);
    let next: StoredCaseNode | undefined = cache.next.get(key);
    if (!next) cache.next.set(key, next = { next: new Map() });
    cache = next;
  }
  for (const [name, record] of [...frame].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    for (const key of [name, GetTypeObject(record)]) {
      let next: StoredCaseNode | undefined = cache.next.get(key);
      if (!next) {
        next = { next: new Map() };
        cache.next.set(key, next);
      }
      cache = next;
    }
  }
  if (cache.value) return cache.value;
  const behaviour = function* storedCase(args: readonly Value[], context: { thisValue: Value }): ValueEvaluator {
    pushTypeParameterFrame(frame);
    try {
      return yield* WithSelectedInvocation(fn, function* callStored() {
        return yield* Call(fn, context.thisValue, args as Value[]);
      });
    } finally {
      popTypeParameterFrame();
    }
  };
  const length = ((fn as { FormalParameters?: readonly unknown[] }).FormalParameters ?? []).length;
  const stored = CreateBuiltinFunction(behaviour as never, length, Value(name), []);
  cache.value = stored;
  if (group) RecordSelection(stored, group, fn, frame);
  return stored;
}

/** Functions a selection chose, whose case body may run (the step-1 guard stands down for them). */
const selectedInvocations = new WeakSet<object>();
export function IsSelectedInvocation(fn: unknown): boolean {
  return !!fn && typeof fn === 'object' && selectedInvocations.has(fn);
}
export function* WithSelectedInvocation(fn: Value, body: () => ValueEvaluator): ValueEvaluator {
  const had = selectedInvocations.has(fn as object);
  selectedInvocations.add(fn as object);
  try {
    // Preserve the selected invocation's checked result completion.
    return yield* body();
  } finally {
    if (!had) selectedInvocations.delete(fn as object);
  }
}

/**
 * The choice for `f.<typeArguments>(...)` over the group _members_, or a throw
 * completion when no overload applies or the applicable cases are ambiguous.
 */
/** The bodyless owner method declared beside _declaration_ in its class body, if any. */
function bodylessOwnerMethodOf(declaration: unknown): Declaration | undefined {
  const d = declaration as { type?: string, parent?: object, static?: boolean, ClassElementName?: { name?: string } | null };
  const name = d.ClassElementName?.name;
  if (d.type !== 'MethodDefinition' || !d.parent || name === undefined) return undefined;
  const siblings = Object.values(d.parent).find((v) => Array.isArray(v) && v.includes(declaration)) as readonly unknown[] | undefined;
  return siblings?.find((s) => {
    const o = s as { type?: string, BodylessOwner?: boolean, static?: boolean, ClassElementName?: { name?: string } | null };
    return o.type === 'AbstractMethodDefinition' && !!o.BodylessOwner && o.ClassElementName?.name === name && !!o.static === !!d.static;
  }) as Declaration | undefined;
}

function* explicitTypeList(typeArguments: readonly ParseNode[], name: string, preparedTypes?: readonly TypeRecord[]):
PlainEvaluator<{ names: (string | undefined)[], args: TypeRecord[] }> {
  const names: (string | undefined)[] = preparedTypes?.map(() => undefined) ?? [];
  const args: TypeRecord[] = preparedTypes ? [...preparedTypes] : [];
  for (const node of typeArguments) {
    const record = Q(yield* TypeNodeToTypeRecord(node as never)) as TypeRecord;
    if ((node as { IsSpread?: boolean }).IsSpread) {
      const tuple = record as { Kind?: string, Elements?: readonly { Type: TypeRecord, Rest?: boolean }[] };
      if (tuple.Kind !== 'tuple' || !tuple.Elements || tuple.Elements.some((e) => e.Rest)) {
        return Throw.TypeError('$1', Value(`a spread application of \`${name}\` spreads ${displayType(record)}, which is not a tuple of known length`));
      }
      for (const e of tuple.Elements) {
        args.push(e.Type);
        names.push(undefined);
      }
      continue;
    }
    args.push(record);
    names.push((node as { ArgumentName?: string }).ArgumentName);
  }
  return { names, args };
}

/** Explicit arguments constrain the owner. Only value arguments of surviving
 * ordinary generic declarations compete under normal overload ranking. */
export function* ExplicitOrdinaryOverload(group: Value, typeArgs: readonly ParseNode.Type[], name: string,
  evaluateArguments?: () => PlainEvaluator<readonly ArgumentItem<Value>[]>, context?: TypeRecord): PlainEvaluator<CaseChoice> {
  const owners = (Q(yield* DispatchSignaturesOf(group))).filter((arm) => functionTypeParameters(arm.Function as never)?.length);
  if (!owners.length) return Throw.TypeError('$1 does not accept explicit type arguments', Value(name));
  // Bind a sole owner's arguments through the ordinary single-declaration
  // path. It also handles higher-kinded parameters and contextual defaults.
  if (owners.length === 1) return { fn: owners[0].Function, frame: undefined, owner: true };
  const { names, args } = Q(yield* explicitTypeList(typeArgs, name));
  const candidates: OverloadSignature[] = [];
  const frames = new Map<Value, Map<string, TypeRecord>>();
  for (const arm of owners) {
    const fn = arm.Function;
    const params = functionTypeParameters(fn as never)!;
    const frame = new Map<string, TypeRecord>();
    const classFrame = classFrameOfMethod(fn);
    const bound = EnsureCompletion(yield* InCallableDeclarationContext(fn, frame, classFrame, function* bind(): PlainEvaluator<TypeRecord[]> {
      const bindings = Q(yield* BindTypeArgumentRecordsInto(params, args, names, frame, name));
      for (const [index, parameter] of params.entries()) {
        if (parameter.IsValueParameter) Q(yield* BindTypeParameterTyped(frame, parameter.BindingIdentifier.name, bindings[index]!, parameter));
      }
      return bindings;
    }));
    if (bound.Type !== 'normal') {
      if (IsFamilyConstraintEvaluationFailure(bound.Value)) return bound;
      continue;
    }
    if (!Q(yield* InCallableDeclarationContext(fn, frame, classFrame, () => SpecializationWhereHolds(fn, frame)))) continue;
    const placed = arm.Parameters.map((p) => ({ ...p, Type: substituteFreeTypeParameters(p.Type, frame, params)! }));
    const result = arm.ReturnType && substituteFreeTypeParameters(arm.ReturnType, frame, params);
    candidates.push({ Function: fn, Parameters: placed, ReturnType: result ?? undefined });
    frames.set(fn, frame);
  }
  if (!candidates.length) return Throw.TypeError('no overload of $1 accepts these type arguments', Value(name));
  if (candidates.length === 1) {
    const fn = candidates[0].Function;
    return { fn, frame: frames.get(fn), owner: true };
  }
  if (!evaluateArguments) return Throw.TypeError('the specialization of $1 is ambiguous', Value(name));
  const items = Q(yield* evaluateArguments());
  const values = NamedCallArguments(items) as Value[];
  const chosen = Q(yield* resolveOverloadChecked(candidates, values, context, items));
  if (chosen.Kind !== 'resolved') return Throw.TypeError(chosen.Kind === 'ambiguous'
    ? 'the call to $1 is ambiguous between overloads' : 'no overload of $1 matches these arguments', Value(name));
  const fn = chosen.Signature.Function;
  return { fn, frame: frames.get(fn), owner: true, arguments: chosen.Groups
    ? SelectedNamedArguments(fn, chosen.Signature.Parameters, values, chosen.Groups) : values };
}

// Store values after placement and domain admission. In particular the
// selected frame has no binding for a wildcard, while an ancestor can name it.
function standaloneInputs(list: ParseNode.TypeParameters, ordered: readonly (TypeRecord | undefined)[],
  frame: ReadonlyMap<string, TypeRecord>): readonly TypeRecord[] {
  const inputs = [...ordered];
  const patterns = SpecializationPatternsOf(list);
  const kinds = list.EntryKinds ?? patterns.map(() => 'argument');
  let binder = 0, argument = 0, index = 0;
  for (const [position, kind] of kinds.entries()) {
    if (kind === 'parameter') {
      inputs[index++] = frame.get(list.TypeParameterList[binder++].BindingIdentifier.name);
      continue;
    }
    const pattern = patterns[argument++];
    if ((pattern as { IsSpread?: boolean }).IsSpread || (pattern.type === 'CaptureBinding' && pattern.IsVariadic)) {
      const end = inputs.length - (kinds.length - position - 1);
      const run = pattern.type === 'CaptureBinding' && frame.get(pattern.BindingIdentifier.name);
      if (run && run.Kind === 'tuple') run.Elements.forEach((e, i) => {
        inputs[index + i] = e.Type;
      });
      index = end;
    } else {
      if (pattern.type === 'CaptureBinding') inputs[index] = frame.get(pattern.BindingIdentifier.name);
      index++;
    }
  }
  return inputs as TypeRecord[];
}

export function* SelectExplicitCase(
  members: readonly { fn: Value, declaration: Declaration }[],
  typeArguments: readonly ParseNode[],
  name: string,
  evaluateArguments?: () => PlainEvaluator<readonly ArgumentItem<Value>[]>,
  classFrame: Map<string, TypeRecord> | null = null,
  preparedTypes?: readonly TypeRecord[],
): PlainEvaluator<CaseChoice> {
  return Q(yield* selectCaseForCall(members, typeArguments, name, evaluateArguments, classFrame, preparedTypes))!;
}

/** Consult a previous method group without entering a body. No-match means
 * the child admits a new call. A genuine ambiguity or abrupt gate propagates. */
export function* SelectInheritedCase(methods: readonly Value[], inputs: readonly TypeRecord[], items: readonly ArgumentItem<Value>[]): PlainEvaluator<CaseChoice | undefined> {
  const members = methods.map((fn) => ({ fn, declaration: (fn as unknown as { ECMAScriptCode: { parent: Declaration } }).ECMAScriptCode.parent }));
  return yield* selectCaseForCall(members, [], 'inherited method', function* () {
    return items;
  }, classFrameOfMethod(methods[0]), inputs, true);
}

function* selectCaseForCall(
  members: readonly { fn: Value, declaration: Declaration }[],
  typeArguments: readonly ParseNode[],
  name: string,
  evaluateArguments?: () => PlainEvaluator<readonly ArgumentItem<Value>[]>,
  classFrame: Map<string, TypeRecord> | null = null,
  preparedTypes?: readonly TypeRecord[],
  inherited = false,
): PlainEvaluator<CaseChoice | undefined> {
  // A named argument's label, ordered per candidate by SelectCase.
  // The arguments, and every written type the group's lists name, resolved now.
  // A spread argument - `f.<...Rest>()` from a case that captured `...const
  // Rest` - contributes the elements of the tuple it is bound to, each
  // positional: the pack a `...` capture binds is that tuple.
  const { names, args } = Q(yield* explicitTypeList(typeArguments, name, preparedTypes));
  const { analysis, host, resolve } = Q(yield* AnalyzeGroupAtRuntime(members, name, classFrame));
  const fnOf = (node: ParseNode) => members.find((m) => m.declaration === node)!.fn;
  const boundOwners = new Map<ParseNode, readonly TypeRecord[]>();
  const defaulted = new Set<ParseNode.TypeParameter>();
  for (const owner of analysis.Owners) {
    const fn = fnOf(owner.Node);
    const bound = EnsureCompletion(yield* InCallableDeclarationContext(fn, new Map(), classFrame, function* bindOwner() {
      return yield* BindTypeArgumentRecordsInto((owner.Node as Declaration).TypeParameters?.TypeParameterList ?? [], args as TypeRecord[], names, new Map(), name, undefined, undefined, undefined, defaulted);
    }));
    if (bound.Type === 'normal') boundOwners.set(owner.Node, bound.Value as readonly TypeRecord[]);
    else if (IsFamilyConstraintEvaluationFailure(bound.Value)) return bound;
  }
  const items = evaluateArguments ? Q(yield* evaluateArguments()) : undefined;
  const values = items?.map((a) => a.value);
  const namedArguments = items?.some((a) => a.name !== undefined) ? items : undefined;
  const selection = SelectCase(analysis as never, args as TypeRecord[], names, namedArguments ? undefined : values?.length, host, resolve,
    (a, b) => IsSubtype(a, b, []), displayType, name, boundOwners, defaulted);
  const types = new Map<Value, TypeRecord>();
  if (values) {
    const oracle = argumentTypeOracle(values);
    for (let i = 0; i < values.length; i += 1) {
      const type = Q(yield* oracle.typeOf(i));
      types.set(values[i]!, type);
    }
  }
  const typeOf = (v: Value) => types.get(v) ?? RuntimeTypeOf(v);
  const placedArguments = new Map<ParseNode, readonly Value[]>();
  const parameterLists = new Map<ParseNode, readonly ParameterRecord[]>();
  const ownerOfCase = new Set(analysis.Attached.map((a) => a.Case.Node));
  const candidateFrames = new Map<ParseNode, Map<string, TypeRecord>>();
  let step = selection.next();
  while (!step.done) {
    const candidate = step.value;
    if ('Owner' in candidate) {
      const value = Q(yield* InCallableDeclarationContext(fnOf(candidate.Owner), new Map(), classFrame, () => EvaluateSelectorDefault(candidate, name)));
      step = selection.next(value);
      continue;
    }
    const fn = fnOf(candidate.Declaration);
    const frame = Q(yield* InCallableDeclarationContext(fn, new Map(), classFrame, () =>
      TypedFrameOfBindings(candidate.Declaration, candidate.Bindings.map((b) => ({ Capture: { Name: b.Name }, Value: b.Value })),
        !ownerOfCase.has(candidate.Declaration))));
    if (candidate.Inputs) {
      const inputs = ownerOfCase.has(candidate.Declaration) ? candidate.Inputs as readonly TypeRecord[]
        : standaloneInputs((candidate.Declaration as Declaration).TypeParameters!, candidate.Inputs, frame);
      RetainCallableCaseInputs(fn, frame, inputs);
    }
    candidateFrames.set(candidate.Declaration, frame);
    const accepted = Q(yield* InCallableDeclarationContext(fn, frame, classFrame, function* admitCase() {
      if (values) {
        const resolved = new Map<ParseNode.TypeAnnotation, TypeRecord>();
        for (const formal of CaseFormals(candidate.Declaration)) {
          const annotation = (formal as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation;
          if (annotation) resolved.set(annotation, Q(yield* TypeNodeToTypeRecord(annotation.Type)));
        }
        const parameters = CaseParameters(candidate.Declaration, (annotation) => resolved.get(annotation) ?? anyType);
        let args = values;
        if (namedArguments) {
          const occurrences = namedArguments.map((item, i) => ({ ...item, value: i }));
          const placed = BindNamedArguments(parameters, occurrences, (slots, indices) =>
            assignArguments(slots, indices.map((i) => typeOf(namedArguments[i].value))));
          if (placed.error) return false;
          args = placed.groups.flatMap((g, i) => !g.length && !parameters[i].Rest ? [Value.undefined] : g.map((index) => namedArguments[index].value));
          SetCasePlacement(args, { items: namedArguments, groups: placed.groups });
        }
        if (!args || !CaseArgumentsAdmit(parameters, args.map(typeOf), args.map((v) => v instanceof ReferenceValue))) return false;
        placedArguments.set(candidate.Declaration, args);
        if (inherited) parameterLists.set(candidate.Declaration, parameters);
      }
      return yield* CaseFilterHolds(fn, frame, classFrame);
    }));
    step = selection.next(accepted);
  }
  const choice = step.value;
  if (choice.Kind === 'error') return inherited && choice.noMatch ? undefined : Throw.TypeError('$1', Value(choice.Message));
  // #sec-callable-overload-contracts: an owner's `where` clauses are part of
  // the contract its attached declarations keep, so an application is held
  // to them whichever declaration it selects.
  const ownerNode = choice.Kind === 'owner' ? choice.Declaration
    : (analysis as { Attached?: readonly { Owner: { Node: ParseNode }, Case: { Node: ParseNode } }[] }).Attached
      ?.find((attached) => attached.Case.Node === choice.Declaration)?.Owner.Node;
  const ownerBound = ownerNode ? boundOwners.get(ownerNode) : undefined;
  if (ownerNode && ownerBound && ((ownerNode as { WhereClauses?: readonly unknown[] | null }).WhereClauses?.length ?? 0) > 0) {
    const ownerParameters = (ownerNode as Declaration).TypeParameters?.TypeParameterList ?? [];
    const ownerFrame = Q(yield* TypedFrameOfBindings(ownerNode, ownerParameters.map((p, i) => ({ Capture: { Name: p.BindingIdentifier.name }, Value: ownerBound[i]! }))));
    if (!Q(yield* CaseFilterHolds(fnOf(ownerNode), ownerFrame, classFrame))) {
      return Throw.TypeError('a $1 clause is not satisfied by this application', Value('where'));
    }
  }
  // A bodyless owner METHOD has no body to make a function of, so it is never
  // a run-time member of its family's group; it is found beside the selected
  // declaration in its class body, and the application held to it there.
  if (!ownerNode && choice.Kind !== 'owner') {
    const owner = bodylessOwnerMethodOf(choice.Declaration);
    const ownerClauses = (owner as { WhereClauses?: readonly unknown[] | null } | undefined)?.WhereClauses ?? [];
    // A case the owner's clauses reject is a standalone case, not one of its attached declarations.
    if (owner && ownerClauses.length > 0 && !OwnerClausesRejected(choice.Declaration, owner)) {
      const caseFn = fnOf(choice.Declaration) as unknown as Record<string, unknown>;
      const ownerParameters = owner.TypeParameters?.TypeParameterList ?? [];
      const bound = EnsureCompletion(yield* InCallableDeclarationContext(caseFn as unknown as Value, new Map(), classFrame, function* bindOwner() {
        return yield* BindTypeArgumentRecordsInto(ownerParameters, args as TypeRecord[], names, new Map(), name);
      }));
      if (bound.Type === 'normal') {
        const values = bound.Value as readonly TypeRecord[];
        const ownerFrame = Q(yield* TypedFrameOfBindings(owner, ownerParameters.map((p, i) => ({ Capture: { Name: p.BindingIdentifier.name }, Value: values[i]! }))));
        const ownerContext = {
          ECMAScriptCode: { parent: owner }, Environment: caseFn.Environment, PrivateEnvironment: caseFn.PrivateEnvironment,
          Realm: caseFn.Realm, ScriptOrModule: caseFn.ScriptOrModule,
        };
        if (!Q(yield* CaseFilterHolds(ownerContext as unknown as Value, ownerFrame, classFrame))) {
          return Throw.TypeError('a $1 clause is not satisfied by this application', Value('where'));
        }
      }
    }
  }
  if (choice.Kind === 'owner') {
    const bound = boundOwners.get(choice.Declaration)!;
    const params = (choice.Declaration as Declaration).TypeParameters?.TypeParameterList ?? [];
    const frame = Q(yield* TypedFrameOfBindings(choice.Declaration, params.map((p, i) => ({ Capture: { Name: p.BindingIdentifier.name }, Value: bound[i]! }))));
    return { fn: fnOf(choice.Declaration), frame, owner: true, arguments: placedArguments.get(choice.Declaration), parameters: parameterLists.get(choice.Declaration) };
  }
  const frame = candidateFrames.get(choice.Declaration)!;
  return { fn: fnOf(choice.Declaration), frame, arguments: placedArguments.get(choice.Declaration), parameters: parameterLists.get(choice.Declaration) };
}

void builtinTypeRecord;

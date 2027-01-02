import type { ECMAScriptFunctionObject } from '../abstract-ops/function-operations.mts';
import { isNumericLiteralOperand } from '../runtime-semantics/EvaluateStringOrNumericBinaryExpression.mts';
import { DeclaredPropertyLocationType, DeclaredReferenceLocationType } from '../abstract-ops/argument-distribution.mts';
import { constructGroups, FunctionStorageDeclaration, anyType, neverType, makePrimitive, mentionsTypeParameter, type TypeRecord, type FunctionRecord, type PropertyTypeRecord, type SignatureRecord } from './records.mts';
import { FlattenUnionMembers } from './intern.mts';
import { SameArgumentList, SameType } from './relations.mts';
import { HasOpenComputation, IsRepeatedClass } from './repeated-classes.mts';
import { ReadTypeResultContext, TransferTypeResultContext } from './type-result-context.mts';
import { currentTypeParameterFrame, instantiateTypeInFrame, SignatureTypeOf, TypeParameterBindingsFor } from './runtime.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { ProducingOperand } from './numeric-constants.mts';
import { type ArrayNumericInput, ArrayNumericSourceOf, ConstructOperandView, IsSpreadNumberSource, PublishedReturnTypeOf } from './check.mts';
import { ObjectValue, ReferenceRecord, JSStringValue, EnvironmentRecord, RefBindingHolder,
  surroundingAgent, EnsureCompletion, Evaluate, GetValue, isArrayIndex, IsDataDescriptor, type PropertyKeyValue, SymbolValue, NormalCompletion, type Value,
  type ValueEvaluator, type ParseNode, IsSymbolicPropertyKey, InitializedSymbolKey,
  ClassFamilyOf, NumberValue, isTypedNumber, Value as MakeValue } from '#self';

// These keys are internal completions, immutable bindings or data descriptors, never returned values,
// function values or shared syntax. A forwarded dependency is only a candidate
// until the receiving function's own result admission succeeds.
const constructViews = new WeakMap<object, TypeRecord>();
export function ConstructViewOfResult(result: object | undefined): TypeRecord | undefined {
  return result && constructViews.get(result);
}

export function ForwardConstructView(from: object, to: object): void {
  const view = constructViews.get(from);
  if (view) constructViews.set(to, view);
}

// The supplying slot or admitted accessor/trap result belongs to this Get. A plain data descriptor's
// initializer does not, by itself, declare an array-like argument slot.
const readConstructViews = new WeakMap<object, TypeRecord>();
export function RetainReadConstructView(result: object, declared = ConstructViewOfResult(result)): void {
  if (declared && constructGroups(declared)) readConstructViews.set(result, declared);
  else readConstructViews.delete(result);
}

const accepted = new WeakMap<object, TypeRecord>();
const forwarded = new WeakMap<object, TypeRecord>();
const creations = new WeakMap<TypeRecord, ObjectValue>();
const receivers = new WeakMap<ReferenceRecord, TypeRecord>();
// Construction evidence is a ledger of source contributions, not a snapshot of
// current member values. A decorator can change backing before admission.
const constructions = new WeakMap<ObjectValue, Map<string | SymbolValue, { type?: TypeRecord, keyDependency?: SymbolValue }>>();
// A construction can supply a key without supplying a value contract, notably
// for an accessor. This is distinct from a checked member whose target is any.
const keyOnly = new WeakSet<PropertyTypeRecord>();

/** A construction choice is a request for admission, never evidence that it
 * succeeded. It belongs to an evaluation result, not to the returned value. */
type ConstructionPath = { object: ObjectValue, key: PropertyKeyValue, descriptor: object, value: Value };
export type ConstructionSelection = {
  value: ObjectValue, context: TypeRecord, member: TypeRecord, path?: readonly ConstructionPath[],
};
export type ConstructionSelections = readonly ConstructionSelection[];
const constructionSelections = new WeakMap<object, ConstructionSelections>();
type AggregateEntry = {
  key: PropertyKeyValue, descriptor: object, value: Value, selections?: ConstructionSelections, argument?: object, operand?: ParseNode,
};
type AggregateEntries = Map<string | SymbolValue, AggregateEntry> & {
  elements?: Set<TypeRecord>,
};
const aggregateSelections = new WeakMap<ObjectValue, AggregateEntries>();
// This private description groups the contributions of a fresh list. Until
// admission it supplies no homogeneous view for reads of arbitrary indices.
const freshArrays = new WeakMap<TypeRecord, ReadonlySet<TypeRecord>>();
// A literal element is the same contribution across attribute-only changes.
// A new value definition, even for SameValue, starts another contribution.
const literalPropertySources = new WeakMap<object, object>();
// Capture only the contribution identity, never the text or a read permission.
// Keep the identity across attribute changes by the same rule as arguments.
export function CaptureLiteralPropertySource(descriptor: object): object {
  literalPropertySources.set(descriptor, descriptor);
  return descriptor;
}
export function IsLiteralPropertySource(descriptor: object | undefined, source: object): boolean {
  return descriptor !== undefined && literalPropertySources.get(descriptor) === source;
}
export function PreserveLiteralPropertySource(previous: object, committed: object): void {
  const source = literalPropertySources.get(previous);
  if (source) literalPropertySources.set(committed, source);
}
export function ForgetLiteralPropertySource(committed: object): void {
  literalPropertySources.delete(committed);
}
// A fresh list's evidence travels only with the result of its evaluation.
const literalArguments = new WeakMap<object, { owner: ObjectValue, entries: Map<string | SymbolValue, AggregateEntry> }>();
export function ConstructionSelectionsOf(result: object | undefined): ConstructionSelections | undefined {
  return result && constructionSelections.get(result);
}
export function PreferredConstructionAlternative(value: Value, context: TypeRecord,
  selections?: ConstructionSelections): TypeRecord | undefined {
  if (context.Kind !== 'union') return undefined;
  const choice = selections?.find((entry) => entry.value === value && SameType(entry.context, context)
    && entry.path?.every((step) => {
      const current = step.object.properties.get(step.key);
      return current === step.descriptor && IsDataDescriptor(current) && current.Value === step.value;
    }) !== false);
  return choice?.member;
}
export function BeginConstructionSelections(object: ObjectValue): void {
  aggregateSelections.set(object, new Map());
}
export function EndConstructionSelections(object: ObjectValue): void {
  aggregateSelections.delete(object);
}
export function CompleteConstructionSelections<T extends object>(object: ObjectValue, result: T,
  own?: ConstructionSelection): T {
  const selections: ConstructionSelection[] = own ? [own] : [];
  let args: Map<string | SymbolValue, AggregateEntry> | undefined;
  const entries = aggregateSelections.get(object);
  if (entries?.elements) {
    // An ordered list of checked inputs and verified creations. Only an
    // actual receiving boundary can turn this into an element contract.
    const source: TypeRecord = { Kind: 'array', Element: neverType, Extent: 'dynamic' };
    freshArrays.set(source, entries.elements);
    accepted.set(result, source);
  }
  for (const entry of entries?.values() ?? []) {
    const current = object.properties.get(entry.key);
    // Ordinary replacement/deletion or a decorator cannot attach a child
    // construction's choice to a different receiving descriptor/value.
    if (!current || !IsDataDescriptor(current) || current.Value !== entry.value) continue;
    if ((entry.argument || entry.operand) && IsLiteralPropertySource(current, entry.descriptor)) {
      (args ??= new Map()).set(propertyIdentity(entry.key), entry);
    }
    if (entry.selections && current === entry.descriptor) {
      const step = { object, key: entry.key, descriptor: entry.descriptor, value: entry.value };
      selections.push(...entry.selections.map((selection) => ({ ...selection, path: [...(selection.path ?? []), step] })));
    }
  }
  if (args) literalArguments.set(result, { owner: object, entries: args });
  if (selections.length) constructionSelections.set(result, selections);
  return result;
}

/** Index only this producing result's direct data contributions. Building the
 * index performs no property reads and avoids scanning every choice per key. */
export function SpreadConstructionOf(source: object, object: ObjectValue): ReadonlyMap<string | SymbolValue, ConstructionSelections> | undefined {
  const selections = constructionSelections.get(source);
  if (!selections?.length) return undefined;
  const byKey = new Map<string | SymbolValue, ConstructionSelection[]>();
  for (const selection of selections) {
    const edge = selection.path?.at(-1);
    if (edge?.object !== object) continue;
    const key = propertyIdentity(edge.key);
    const group = byKey.get(key) ?? [];
    group.push(selection);
    byKey.set(key, group);
  }
  return byKey;
}

/** A call spread captures one live data contribution into an argument.
 * The consumed source edge is no longer between that argument and its value;
 * nested edges inside the captured value remain live until admission. */
export function CaptureSpreadDataResult(source: ReturnType<typeof SpreadConstructionOf>, key: PropertyKeyValue,
  value: Value, result: object): void {
  const selections: ConstructionSelection[] = [];
  for (const selection of source?.get(propertyIdentity(key)) ?? []) {
    const path = selection.path!;
    if (path.at(-1)!.value !== value || !path.every((step) => {
      const current = step.object.properties.get(step.key);
      return current === step.descriptor && IsDataDescriptor(current) && current.Value === step.value;
    })) continue;
    selections.push({ ...selection, path: path.slice(0, -1) });
  }
  if (selections.length) constructionSelections.set(result, selections);
  else constructionSelections.delete(result);
}

// Numeric evidence belongs to this evaluated argument, never to a shared
// Number. Only a selected intrinsic takes it at its receiving type.
const arrayInputs = new WeakMap<object, ArrayNumericInput>();
export function CaptureArrayInput(node: ParseNode, result: { Value: Value }): void {
  if (!(result.Value instanceof NumberValue) || isTypedNumber(result.Value)) return;
  const source = ArrayNumericSourceOf(node);
  if (source) arrayInputs.set(result, source);
}
// Argument evaluation can establish a receiving view before the binder
// admits the object. Keep it on this occurrence only, including name placement.
const freshArguments = new WeakMap<object, TypeRecord>();
export function CaptureFreshArgument(result: object, target: TypeRecord): void {
  freshArguments.set(result, target);
}
export function FreshArgumentOf(args: readonly Value[], index: number): TypeRecord | undefined {
  const result = ArgumentResultOf(args, index);
  return result && freshArguments.get(result);
}
// A number that is written as an argument has the type of the values beside it
// (#sec-numbers-beside-values), also where only the call shows which they are.
const writtenNumbers = new WeakSet<object>();
export function CaptureWrittenNumber(node: ParseNode, result: { Value: Value }): void {
  if (result.Value instanceof NumberValue && !isTypedNumber(result.Value) && isNumericLiteralOperand(node)) writtenNumbers.add(result);
}
export function IsWrittenNumberArgument(args: readonly (Value | undefined)[], index: number): boolean {
  const result = ArgumentResultOf(args, index);
  return !!result && writtenNumbers.has(result);
}
export function ArrayInputOf(args: readonly (Value | undefined)[], index: number) {
  const result = ArgumentResultOf(args, index);
  return result && arrayInputs.get(result);
}

// A fresh spread contributes only the data initializer actually read by
// name or by the intrinsic iterator. A new definition breaks identity even
// if its value is the same. The caller checks the source against this call.
export function ArraySpreadInputs(result: object, owner: ObjectValue) {
  const literal = literalArguments.get(result);
  if (literal?.owner !== owner) return undefined;
  return (key: PropertyKeyValue, read: { Value: Value }): ParseNode | undefined => {
    const entry = literal.entries.get(propertyIdentity(key));
    if (!entry || entry.value !== read.Value || !IsLiteralPropertySource(owner.properties.get(key), entry.descriptor)) return;
    const source = entry.argument && arrayInputs.get(entry.argument);
    if (source) arrayInputs.set(read, source);
    return entry.operand;
  };
}

// Argument and parameter receipts belong to a particular invocation. Ordinary
// reads of the same value never consult these tables.
const argumentResults = new WeakMap<readonly (Value | undefined)[], Map<number, { value: Value, result: object }>>();
const iteratorResults = new WeakMap<object, object>();
const parameterResults = new WeakMap<object, { value: Value | undefined, result: object }>();

export function RetainArgumentResult(args: readonly (Value | undefined)[], index: number, result: object | undefined): void {
  const value = args[index];
  if (!value || !result || (!ConstructionSelectionsOf(result)?.length && !constructViews.has(result) && !literalArguments.has(result) && !arrayInputs.has(result) && !writtenNumbers.has(result) && !freshArguments.has(result))) return;
  let entries = argumentResults.get(args);
  if (!entries) argumentResults.set(args, entries = new Map());
  entries.set(index, { value, result });
}
export function ArgumentResultOf(args: readonly (Value | undefined)[], index: number): object | undefined {
  const entry = argumentResults.get(args)?.get(index);
  return entry?.value === args[index] ? entry?.result : undefined;
}
export function CopyArgumentResults<T extends readonly (Value | undefined)[]>(from: readonly (Value | undefined)[], to: T,
  indices?: readonly number[]): T {
  if (!indices) {
    ForwardArgumentResults(from, to, 0);
    return to;
  }
  for (let index = 0; index < to.length; index += 1) {
    const source = indices[index] ?? index;
    if (source >= 0 && from[source] === to[index]) RetainArgumentResult(to, index, ArgumentResultOf(from, source));
  }
  return to;
}
/** A native forwarding operation copies occurrences by position. Its newly
 * built list may have dropped the receiver or prepended a bound prefix. */
export function ForwardArgumentResults(from: readonly (Value | undefined)[], to: readonly (Value | undefined)[], offset: number): void {
  const entries = argumentResults.get(from);
  if (!entries) return;
  for (const [index, entry] of entries) {
    const dest = index + offset;
    if (dest >= 0 && from[index] === entry.value && to[dest] === entry.value) RetainArgumentResult(to, dest, entry.result);
  }
}

/** Capture the one indexed Get after it succeeds. A stored list needs a
 * declared slot or an admitted getter return. A fresh list can also supply
 * the evaluated occurrence for a still-current own data property. */
export function RetainArrayLikeArgument(args: Value[], index: number, object: ObjectValue, key: JSStringValue,
  read: object, source?: object): void {
  const declared = DeclaredPropertyLocationType(object, key);
  if (!declared) {
    const literal = source && literalArguments.get(source);
    const entry = literal?.owner === object ? literal.entries.get(key.stringValue()) : undefined;
    if (entry?.argument && entry.value === args[index]) {
      const current = object.properties.get(key);
      if (IsLiteralPropertySource(current, entry.descriptor)) {
        RetainArgumentResult(args, index, entry.argument);
        return;
      }
    }
  }
  const view = declared ? (constructGroups(declared) ? declared : undefined) : readConstructViews.get(read);
  if (view) {
    const occurrence = {};
    constructViews.set(occurrence, view);
    RetainArgumentResult(args, index, occurrence);
  }
}

export function RetainIteratorArgument(record: object, result: object | undefined): void {
  if (result) iteratorResults.set(record, result);
  else iteratorResults.delete(record);
}
export function TakeIteratorArgument<T extends { Type: string }>(record: object, result: T): T {
  const source = iteratorResults.get(record);
  iteratorResults.delete(record);
  return source && result.Type === 'normal'
    ? TransferResultDependency(source, result) : result;
}
export function RetainParameterConstruction(reference: ReferenceRecord, result: object): void {
  if (!(reference.Base instanceof EnvironmentRecord) || !(reference.ReferencedName instanceof JSStringValue)) return;
  const binding = RefBindingHolder(reference.Base, reference.ReferencedName)?.bindings.get(reference.ReferencedName);
  if (binding && !binding.refLocation && ConstructionSelectionsOf(result)?.length) {
    parameterResults.set(binding, { value: binding.value, result });
  }
}
// FunctionDeclarationInstantiation alone moves this initialization into its
// separate body-variable binding; an ordinary read never performs this move.
export function MoveParameterConstruction(from: object | undefined, to: object | undefined): void {
  if (!from || !to) return;
  const receipt = parameterResults.get(from);
  parameterResults.delete(from);
  if (receipt) parameterResults.set(to, receipt);
}
export function InvalidateParameterConstruction(binding: object): void {
  parameterResults.delete(binding);
}
export function TakeParameterConstruction(binding: object | undefined, value: Value): object | undefined {
  if (!binding) return undefined;
  const receipt = parameterResults.get(binding);
  parameterResults.delete(binding);
  return receipt?.value === value ? receipt?.result : undefined;
}

function propertyIdentity(key: PropertyKeyValue): string | SymbolValue {
  return key instanceof JSStringValue ? key.stringValue() : key;
}

function sourceNominal(type: TypeRecord | undefined): type is Extract<TypeRecord, { Kind: 'nominal' }> {
  return type?.Kind === 'nominal'
    && (type.Declaration.type === 'ClassDeclaration' || type.Declaration.type === 'ClassExpression');
}

/** Limit creation evidence to signatures with unresolved construct predicates.
 * A predicate may be nested in another callable or in a recursive type. */
function pendingConstruct(type: TypeRecord, seen = new Set<TypeRecord>()): boolean {
  if (seen.has(type)) return false;
  seen.add(type);
  const pending = (part: TypeRecord | number | null | undefined): boolean =>
    !!part && typeof part !== 'number' && pendingConstruct(part, seen);
  switch (type.Kind) {
    case 'function':
      return type.Signatures.some((signature) => (signature.ConstructContract && !signature.ConstructContract.Context)
        || signature.Parameters.some((p) => pending(p.Type)) || pending(signature.Return) || pending(signature.InferredReturn)
        || pending(signature.ThisType) || signature.Narrows?.some((rule) => pending(rule.Type))
        || signature.TypeParameters?.some((p) => pending(p.Constraint)));
    case 'object':
      return pending(type.Construct) || pending(type.Call)
        || type.Properties.some((p) => pending(p.type) || pending(p.writeType))
        || type.IndexSignatures.some((i) => pending(i.Key) || pending(i.Value));
    case 'nominal': return pending(type.Structure) || type.Arguments.some(pending);
    case 'parameter': return pending(type.Constraint);
    case 'family-pattern': return pending(type.Template);
    case 'tuple': return type.Elements.some((element) => pending(element.Type));
    case 'array': return pending(type.Element);
    case 'reference': case 'shared': return pending(type.Target);
    case 'parameterized': return pending(type.Base);
    case 'union': case 'intersection': return type.Members.some(pending);
    default: return false;
  }
}

// One private group per source element alternative. Record substitution
// preserves it, type identity and reflection ignore it. Never group two
// independently written union members just because both are arrays.
const sequenceGroup = Symbol('sequenceGroup');
// Keep the path through a named wrapper to a completed array, even
// when its element is a single function with no structural alternatives.
const containsSequence = Symbol('containsSequence');
export function CompletionGroup(type: TypeRecord): symbol | undefined {
  return (type as TypeRecord & { [sequenceGroup]?: symbol })[sequenceGroup];
}
export function HasCompletedSequence(type: TypeRecord): boolean {
  if (containsSequence in type) return true;
  return type.Kind === 'union' ? type.Members.some(CompletionGroup) : !!CompletionGroup(type);
}

function effectiveType(type: TypeRecord): TypeRecord {
  if (type.Kind !== 'function' || !type.Signatures.some((entry) => !entry.Return && entry.InferredReturn)) return type;
  return { ...type, Signatures: type.Signatures.map((entry) => ({ ...entry, Return: entry.Return ?? entry.InferredReturn ?? null })) };
}

// A homogeneous array joins whole completed element descriptions. Never
// distribute this operation into a tuple, a signature parameter or a type
// argument. Keep every unrelated static arm (including elisions) intact.
function completeAlternatives(target: TypeRecord, source: TypeRecord,
  complete: (type: TypeRecord, evidence: TypeRecord) => TypeRecord): TypeRecord {
  const inputs = source.Kind === 'union' ? new Set(FlattenUnionMembers(source.Members)) : [source];
  const members = target.Kind === 'union' ? target.Members : [target];
  const joined: TypeRecord[] = [];
  let changed = false;
  for (const member of members) {
    const matches: TypeRecord[] = [];
    for (const input of inputs) {
      if (member.Kind !== input.Kind) continue;
      const candidate = complete(member, input);
      if (candidate === member) continue;
      const effective = effectiveType(candidate);
      if (SameArgumentList([effective], [effectiveType(member)], [])) continue;
      if (!matches.some((prior) => SameArgumentList([effective], [effectiveType(prior)], []))) matches.push(candidate);
    }
    if (matches.length) {
      changed = true;
      if (member.Kind === 'array' || member.Kind === 'object') {
        const group = Symbol();
        for (const match of matches) {
          const grouped = { ...match, [sequenceGroup]: group };
          joined.push(grouped);
        }
      } else {
        for (const match of matches) joined.push(match);
      }
    } else joined.push(member);
  }
  if (!changed) return target;
  if (joined.length === 1) return joined[0];
  return { Kind: 'union', Members: joined };
}

// Verify the producing occurrence before finalizers. Delay resolving any
// signature until a matching target needs it. Discarded results do no work.
function creationSource(value: ObjectValue): FunctionRecord {
  const source: FunctionRecord = { Kind: 'function', Signatures: [] };
  creations.set(source, value);
  return source;
}

// An immutable copy can carry a verified creator through an intervening
// admission. This fact belongs to the completed description alone.
const verifiedCreator = Symbol('verifiedCreator');
type VerifiedFunction = FunctionRecord & { [verifiedCreator]?: ParseNode.FunctionDeclaration };

function publishedDeclaration(fn: ObjectValue): ParseNode.FunctionDeclaration | undefined {
  const declaration = (fn as Partial<ECMAScriptFunctionObject>).ECMAScriptCode?.parent;
  return declaration?.type === 'FunctionDeclaration' && !declaration.TypeAnnotation
    && PublishedReturnTypeOf(declaration) ? declaration : undefined;
}

function creationContract(target: TypeRecord, source: VerifiedFunction): FunctionRecord {
  const fn = creations.get(source);
  if ((!fn && !source[verifiedCreator]) || !pendingConstruct(target)) return source;
  const actual = fn ? SignatureTypeOf(fn) : source;
  if (actual.Kind !== 'function') return source;
  // #sec-effectivesignaturereturn. Compare only the omitted publication of
  // this particular declaration in its storage view. Keep the ordinary
  // result for every other comparison and for reflection.
  if (target.Kind !== 'function' || target.Signatures.length !== 1 || actual.Signatures.length !== 1) return actual;
  const [to] = target.Signatures;
  const declaration = to[FunctionStorageDeclaration];
  if (!declaration || to.Return || to.InferredReturn
    || declaration !== (fn ? publishedDeclaration(fn) : source[verifiedCreator])) return actual;
  return { ...actual, Signatures: [{ ...actual.Signatures[0], Return: null, InferredReturn: undefined }] };
}

/** Complete matching declaration and Symbol-key dependencies in a private view. */
export function InstantiateReturnDependency(type: TypeRecord, completion?: object): TypeRecord {
  const dependency = completion && forwarded.get(completion);
  const seen = new Map<TypeRecord, Map<TypeRecord | undefined, TypeRecord>>();
  const signatureSeen = new Map<TypeRecord, Map<TypeRecord | undefined, TypeRecord>>();
  const argumentSeen = new Map<TypeRecord, Map<TypeRecord | undefined, TypeRecord>>();
  const argumentSignatureSeen = new Map<TypeRecord, Map<TypeRecord | undefined, TypeRecord>>();
  const complete = (target: TypeRecord, evidence: TypeRecord | undefined, signature = false, argument = false): TypeRecord => {
    // A class that can be made more than once is compared by its declaration, so which
    // one it was says nothing. What was computed for its arguments says what they are.
    const repeated = sourceNominal(evidence) && IsRepeatedClass(evidence.Declaration);
    if (repeated && !(sourceNominal(target) && target.Arguments.some(HasOpenComputation))) evidence = undefined;
    if (!argument && target.Kind !== 'object' && target.Kind !== 'function' && target.Kind !== 'union' && target.Kind !== 'array' && !sourceNominal(target)) return target;
    const memo = argument ? (signature ? argumentSignatureSeen : argumentSeen) : (signature ? signatureSeen : seen);
    let alternatives = memo.get(target);
    if (!alternatives) memo.set(target, alternatives = new Map());
    const prior = alternatives.get(evidence);
    if (prior) return prior;
    const copy = { ...target };
    alternatives.set(evidence, copy);
    if (!argument && evidence?.Kind === 'union') {
      // Projection of a checked element can itself supply alternatives. None
      // of them can change the receiving contract by inspecting the value.
      const joined = completeAlternatives(target, evidence, complete);
      alternatives.set(evidence, joined);
      return joined;
    }
    if (!argument && copy.Kind === 'array' && evidence?.Kind === 'array') {
      const inputs = freshArrays.get(evidence);
      const source: TypeRecord = inputs ? { Kind: 'union', Members: [...inputs] } : evidence.Element;
      const element = completeAlternatives(copy.Element, source, complete);
      if (element !== copy.Element) Object.assign(copy, { [containsSequence]: true });
      copy.Element = element;
      return copy;
    }
    if (!argument && target.Kind === 'union' && evidence?.Kind === 'function') {
      // Distinct literals may contribute distinct predicate declarations.
      // Only an exact, unique callable contribution identifies an arm.
      const matches = target.Members.filter((member) => member.Kind === 'function' && pendingConstruct(member))
        .flatMap((member) => {
          const supplied = creationContract(member, evidence);
          const match = complete(member, evidence, signature);
          return SameArgumentList([effectiveType(match)], [effectiveType(supplied)], []) ? [match] : [];
        });
      const selected = matches.length === 1 ? matches[0] : target;
      alternatives.set(evidence, selected);
      return selected;
    }
    if (!argument && target.Kind === 'union' && sourceNominal(evidence)) {
      // An admitted producer result can complete the selected contribution's
      // local family. Other arms may belong to activations that never ran.
      // This is evidence from a checked boundary, never from the returned value;
      // the receiving boundary still checks the value against the completed arm.
      for (const member of target.Members) {
        const completed = complete(member, evidence, signature);
        if (sourceNominal(completed) && completed.Constructor === evidence.Constructor
          && completed.DeclarationIdentity === evidence.DeclarationIdentity
          && SameArgumentList([completed], [evidence], [])) {
          alternatives.set(evidence, completed);
          return completed;
        }
      }
      alternatives.set(evidence, target);
      return target;
    }
    if (sourceNominal(target) && sourceNominal(copy)) {
      const parameters = (target.Declaration as ParseNode.ClassDeclaration).TypeParameters?.TypeParameterList ?? [];
      if (!signature) {
        // A compact number in a TYPE parameter position already means the
        // literal Number type. Its domain cannot come from a replacement.
        copy.Arguments = target.Arguments.map((argument, i) => typeof argument === 'number' && parameters[i] && !parameters[i].IsValueParameter
          ? { Kind: 'literal', Value: MakeValue(argument), Base: makePrimitive('number') } : argument);
      }
      const unresolved = copy.Arguments.some((argument, i) => argument !== target.Arguments[i]) ? copy : target;
      // A known generic family is not yet a completed application: its
      // arguments can still contain a producer-local declaration dependency.
      // Retain that family as an authority check before completing arguments.
      const familyOnly = target.Constructor instanceof ObjectValue && target.Arguments.length > 0
        && ClassFamilyOf(target.Constructor) === target.Constructor;
      if ((target.Constructor && !familyOnly) || !sourceNominal(evidence)
        || evidence.Declaration !== target.Declaration || !(evidence.Constructor instanceof ObjectValue)
        || (familyOnly && ClassFamilyOf(evidence.Constructor) !== target.Constructor)
        || (target.DeclarationIdentity && target.DeclarationIdentity !== evidence.DeclarationIdentity)
        || (!signature && target.Arguments.some((argument) => typeof argument !== 'number' && mentionsTypeParameter(argument)))) {
        alternatives.set(evidence, unresolved);
        return unresolved;
      }
      // Complete nested declaration dependencies before comparing arguments.
      // Equal source syntax alone never replaces an already completed argument.
      // Match the producing expression and its instantiated operands before
      // taking the constructor's admitted arguments, including a variadic run.
      const constructed = !signature && evidence.ConstructionArguments && SameArgumentList(copy.Arguments, evidence.ConstructionArguments, []);
      const arguments_ = constructed ? evidence.Arguments : copy.Arguments.map((argument, i) => {
        const supplied = evidence.Arguments[i];
        // An explicit application can retain an unconverted Number literal
        // where construction uses a compact number. Both describe this exact
        // value; only a VALUE parameter's checked domain can reify the literal.
        const literalNumber = typeof argument !== 'number' && parameters[i]?.IsValueParameter
          && argument.Kind === 'literal' && argument.Value instanceof NumberValue && !isTypedNumber(argument.Value);
        if (typeof argument !== 'number' && !literalNumber) return complete(argument, typeof supplied === 'number' ? undefined : supplied, signature, true);
        // eslint-disable-next-line @engine262/mathematical-value -- compare the exact checking-time Number, including negative zero
        const number = typeof argument === 'number' ? argument : ((argument as Extract<TypeRecord, { Kind: 'literal' }>).Value as NumberValue).numberValue();
        // A compact checking-time number denotes this exact argument, not an
        // untyped substitute for a value parameter's admitted numeric domain.
        // Reify it only from the same declaration position's checked binding.
        if (typeof supplied === 'number' || supplied?.Kind !== 'literal') return argument;
        const value = supplied.Value;
        if (isTypedNumber(value)) {
          if (!parameters[i]?.IsValueParameter) return argument;
          const same = typeof value.value === 'bigint'
            ? Number.isInteger(number) && BigInt(number) === value.value : Object.is(number, value.value);
          return same ? supplied : argument;
        }
        // eslint-disable-next-line @engine262/mathematical-value -- compare the exact stored numeric argument, including negative zero
        return value instanceof NumberValue && Object.is(number, value.numberValue()) ? supplied : argument;
      });
      if (!SameArgumentList(arguments_, evidence.Arguments, [])) {
        alternatives.set(evidence, unresolved);
        return unresolved;
      }
      if (target.CapturedBindings?.length) {
        const captures = target.CapturedBindings.map((capture, i) => {
          const supplied = evidence.CapturedBindings?.[i];
          if (!supplied || capture.Declaration !== supplied.Declaration) return capture;
          const type = complete(capture.Type, supplied.Type, signature, true);
          // A captured value parameter has the same declared numeric domain
          // as a directly written class argument. Reify an exact Number only
          // from that declaration's independently checked captured input.
          if (capture.Declaration.IsValueParameter && type.Kind === 'literal'
            && type.Value instanceof NumberValue && !isTypedNumber(type.Value)
            && supplied.Type.Kind === 'literal' && isTypedNumber(supplied.Type.Value)) {
            // eslint-disable-next-line @engine262/mathematical-value -- compare the exact source Number
            const number = type.Value.numberValue();
            const value = supplied.Type.Value.value;
            const same = typeof value === 'bigint' ? Number.isInteger(number) && BigInt(number) === value : Object.is(number, value);
            if (same) return { ...capture, Type: supplied.Type };
          }
          return { ...capture, Type: type };
        });
        if (captures.length !== evidence.CapturedBindings?.length
          || captures.some((capture, i) => capture.Declaration !== evidence.CapturedBindings![i].Declaration
            || !SameArgumentList([capture.Type], [evidence.CapturedBindings![i].Type], []))) {
          alternatives.set(evidence, unresolved);
          return unresolved;
        }
        copy.CapturedBindings = captures;
      }
      copy.Arguments = arguments_;
      copy.ConstructionArguments = evidence.ConstructionArguments;
      copy.Constructor = signature ? ClassFamilyOf(evidence.Constructor) : evidence.Constructor;
      copy.DeclarationIdentity = evidence.DeclarationIdentity;
      if (repeated) Object.assign(copy, { ByDeclaration: true });
      return copy;
    }
    // These are type-argument descriptions, not evidence about array contents
    // or arbitrary result values. Preserve the target's shape and require the
    // enclosing nominal's exact argument comparison after completing leaves.
    if (argument) {
      if (copy.Kind === 'parameter' && evidence?.Kind === 'parameter'
        && copy.Name === evidence.Name && copy.CapturedDeclaration === evidence.CapturedDeclaration) {
        if (copy.Constraint) copy.Constraint = complete(copy.Constraint, evidence.Constraint, signature, true);
        return copy;
      }
      if (copy.Kind === 'family-pattern' && evidence?.Kind === 'family-pattern') {
        copy.Template = complete(copy.Template, evidence.Template, signature, true);
        return copy;
      }
      if (copy.Kind === 'nominal' && evidence?.Kind === 'nominal'
        && copy.Declaration === evidence.Declaration && copy.LibraryName === evidence.LibraryName
        && (copy.DeclarationIdentity === evidence.DeclarationIdentity
          || (signature && !copy.DeclarationIdentity && copy.Declaration.type === 'InterfaceDeclaration'))) {
        copy.Arguments = copy.Arguments.map((entry, i) => {
          const supplied = evidence.Arguments[i];
          return typeof entry === 'number' ? entry : complete(entry,
            typeof supplied === 'number' ? undefined : supplied, signature, true);
        });
        // Local interfaces have a distinct identity per declaration evaluation.
        // Only a corresponding checked signature can supply a missing one.
        if (copy.Declaration.type === 'InterfaceDeclaration' && !copy.DeclarationIdentity
          && evidence.DeclarationIdentity && SameArgumentList(copy.Arguments, evidence.Arguments, [])) {
          copy.DeclarationIdentity = evidence.DeclarationIdentity;
          if (copy.Structure && evidence.Structure) copy.Structure = complete(copy.Structure, evidence.Structure, true, true);
        }
        return copy;
      }
      if (copy.Kind === 'array' && evidence?.Kind === 'array') {
        copy.Element = complete(copy.Element, evidence.Element, signature, true);
        if (typeof copy.Extent === 'object') copy.Extent = complete(copy.Extent,
          typeof evidence.Extent === 'object' ? evidence.Extent : undefined, signature, true);
        return copy;
      }
      if (copy.Kind === 'tuple' && evidence?.Kind === 'tuple' && copy.Elements.length === evidence.Elements.length) {
        copy.Elements = copy.Elements.map((entry, i) => ({ ...entry,
          Type: complete(entry.Type, evidence.Elements[i].Type, signature, true) }));
        return copy;
      }
      if ((copy.Kind === 'union' || copy.Kind === 'intersection') && evidence?.Kind === copy.Kind) {
        copy.Members = copy.Members.map((member) => {
          // Set order is immaterial. Ambiguous matches cannot choose an
          // activation; the surrounding exact comparison will reject it.
          const matches = evidence.Members.map((supplied) => ({ supplied,
            completed: complete(member, supplied, signature, true) }))
            .filter(({ supplied, completed }) => SameArgumentList([completed], [supplied], []));
          return matches.length === 1 ? matches[0].completed : member;
        });
        return copy;
      }
      if ((copy.Kind === 'reference' || copy.Kind === 'shared') && evidence?.Kind === copy.Kind) {
        copy.Target = complete(copy.Target, evidence.Target, signature, true);
        return copy;
      }
      if (copy.Kind === 'parameterized' && evidence?.Kind === 'parameterized') {
        copy.Base = complete(copy.Base, evidence.Base, signature, true);
        return copy;
      }
    }
    if (target.Kind === 'function' && copy.Kind === 'function') {
      if (evidence?.Kind !== 'function') return target;
      const suppliedContract = creationContract(target, evidence);
      // Match descriptions, never the candidate callable's observed value.
      // Inferred results participate even though they are not written returns.
      const contract = (entry: SignatureRecord): TypeRecord => ({ Kind: 'function',
        Signatures: [{ ...entry, Return: entry.Return ?? entry.InferredReturn ?? null }] });
      copy.Signatures = target.Signatures.map((to) => {
        const matches: SignatureRecord[] = [];
        for (const from of suppliedContract.Signatures) {
          const parameters = to.TypeParameters ?? [], supplied = from.TypeParameters ?? [];
          if (parameters.length !== supplied.length
            || !!(to as SignatureRecord & { Untyped?: boolean }).Untyped !== !!(from as SignatureRecord & { Untyped?: boolean }).Untyped
            || parameters.some((parameter, i) => parameter.Declaration !== supplied[i].Declaration)) continue;
          // A predicate is an unresolved declaration until its activation is
          // supplied. Keep closed contracts and require the same construct
          // labels as well as the usual exact signature comparison below.
          const predicate = to.ConstructContract;
          if (predicate && to.Parameters.some((parameter, i) => parameter.Name !== from.Parameters[i]?.Name)) continue;
          const suppliedPredicate = from.ConstructContract;
          if (predicate?.Inputs && suppliedPredicate?.Context) {
            const frame = suppliedPredicate.Context.TypeParameterFrame;
            if (!predicate.Inputs.every(({ Declaration, Type }) => {
              const bound = TypeParameterBindingsFor([Declaration], frame).get(Declaration.BindingIdentifier.name);
              return bound && SameArgumentList([Type], [bound], []);
            })) continue;
          }
          const candidate: SignatureRecord = { ...to,
            ...(predicate && !predicate.Context && suppliedPredicate?.Context
              && predicate.Declaration === suppliedPredicate.Declaration ? { ConstructContract: suppliedPredicate } : {}),
            ...(to.TypeParameters ? { TypeParameters: to.TypeParameters.map((parameter, i) => ({ ...parameter,
              Constraint: parameter.Constraint && complete(parameter.Constraint, supplied[i]?.Constraint, true, true) })) } : {}),
            Parameters: to.Parameters.map((parameter, i) => ({ ...parameter,
              Type: complete(parameter.Type, from.Parameters[i]?.Type, true, true) })),
            // A signature result is a type description, including protocol
            // arguments; it is not evidence about an arbitrary returned value.
            Return: to.Return ? complete(to.Return, from.Return ?? from.InferredReturn ?? undefined, true, true) : to.Return,
            InferredReturn: to.InferredReturn ? complete(to.InferredReturn, from.InferredReturn ?? from.Return ?? undefined, true, true) : to.InferredReturn,
            ...(to.ThisType ? { ThisType: complete(to.ThisType, from.ThisType ?? undefined, true, true) } : {}),
            ...(to.Narrows ? { Narrows: to.Narrows.map((narrow, i) => ({ ...narrow,
              Type: complete(narrow.Type, from.Narrows?.[i]?.Type, true, true) })) } : {}),
          };
          // Exact identity checks modes, defaults, receiver and narrowing
          // obligations as well as types. Own binders remain declarations.
          if (SameArgumentList([contract(candidate)], [contract(from)], [])) matches.push(candidate);
        }
        // Declaration order cannot select an activation. Multiple candidates
        // are usable only when they establish the same completed contract.
        return matches.length && matches.every((match) => SameArgumentList([contract(match)], [contract(matches[0])], []))
          ? matches[0] : to;
      });
      // Only an exact match that retained the inferred result can pass
      // this fact through a further checked copy or forwarding result.
      if (copy.Signatures.length === 1 && copy.Signatures[0].InferredReturn && copy.Signatures[0] !== target.Signatures[0]) {
        const creator = creations.get(evidence);
        const declaration = creator ? publishedDeclaration(creator) : (evidence as VerifiedFunction)[verifiedCreator];
        if (declaration) Object.assign(copy, { [verifiedCreator]: declaration });
      }
      return copy;
    }
    if (target.Kind !== 'object' || copy.Kind !== 'object') {
      alternatives.set(evidence, target);
      return target;
    }
    if (evidence?.Kind === 'object') {
      if (copy.Call && evidence.Call) copy.Call = complete(copy.Call, evidence.Call, true, true) as FunctionRecord;
      const source = evidence.Construct;
      if (copy.Construct && source) {
        // Match against all contributed signatures, retaining the target's
        // independent families and overload order in both representations.
        copy.Construct = complete(copy.Construct, source, true, true) as FunctionRecord;
        if (copy.ConstructFamilies && evidence.ConstructFamilies) {
          copy.ConstructFamilies = copy.ConstructFamilies.map((family) => complete(family, source, true, true) as FunctionRecord);
        }
      }
    }
    const contributed = evidence?.Kind === 'object' ? evidence.Properties : [];
    const properties = new Map(contributed.map((property) => [property.key, property]));
    const keys = new Map(contributed.filter((property) => property.keyDependency)
      .map((property) => [property.keyDependency!, property]));
    copy.Properties = target.Properties.map((property) => {
      let key = property.key;
      let keyDependency = property.keyDependency;
      if (IsSymbolicPropertyKey(key)) {
        // A selected contribution supplies its activation before a lexical
        // fallback. Recursive calls must not use the caller's own fresh key.
        const supplied = keys.get(key)?.key;
        const actual = supplied instanceof SymbolValue && !IsSymbolicPropertyKey(supplied)
          ? supplied : InitializedSymbolKey(key);
        if (actual) {
          keyDependency = key;
          key = actual;
        }
      }
      const supplied = properties.get(key);
      return { ...property, key, keyDependency, type: complete(property.type, supplied?.type, signature, argument),
        ...(argument && property.writeType ? { writeType: complete(property.writeType, supplied?.writeType, signature, true) } : {}) };
    });
    if (!argument && copy.Properties.some((property) => HasCompletedSequence(property.type))) {
      Object.assign(copy, { [containsSequence]: true });
    }
    if (argument && evidence?.Kind === 'object') {
      copy.IndexSignatures = copy.IndexSignatures.map((index) => {
        const matches = evidence.IndexSignatures.map((supplied) => ({ supplied,
          key: complete(index.Key, supplied.Key, signature, true) }))
          .filter(({ supplied, key }) => SameArgumentList([key], [supplied.Key], []));
        if (matches.length !== 1) return index;
        return { ...index, Key: matches[0].key, Value: complete(index.Value, matches[0].supplied.Value, signature, true) };
      });
    }
    return copy;
  };
  return complete(type, dependency);
}

/** Both spellings of explicit conversion establish the target's constructor
 * view on this result alone. An erased conversion starts with no view. */
export function ConversionResult(value: Value, type: TypeRecord): Value | NormalCompletion<Value> {
  if (!(value instanceof ObjectValue) || !constructGroups(type)) return value;
  const result = NormalCompletion(value);
  constructViews.set(result, type);
  return result;
}

/** Called after the ordinary boundary check, with that boundary's target. */
export function RetainCheckedResult(completion: object | undefined, type: TypeRecord): void {
  if (!completion) return;
  constructionSelections.delete(completion);
  literalArguments.delete(completion);
  freshArguments.delete(completion);
  arrayInputs.delete(completion);
  if (constructGroups(type)) constructViews.set(completion, type);
  else constructViews.delete(completion);
  if (type.Kind === 'object' || type.Kind === 'function' || type.Kind === 'array' || type.Kind === 'union'
    || (sourceNominal(type) && type.Constructor instanceof ObjectValue)) accepted.set(completion, type);
  else accepted.delete(completion);
}

/** Preserve an admitted contract when the interpreter wraps the same result. */
export function TransferResultDependency<T extends object>(from: object, to: T, construction = true): T {
  TransferTypeResultContext(from, to);
  const view = constructViews.get(from);
  if (view) constructViews.set(to, view);
  else constructViews.delete(to);
  const input = construction && arrayInputs.get(from);
  if (input) arrayInputs.set(to, input);
  else arrayInputs.delete(to);
  if (construction && writtenNumbers.has(from)) writtenNumbers.add(to);
  else writtenNumbers.delete(to);
  const fresh = construction && freshArguments.get(from);
  if (fresh) freshArguments.set(to, fresh);
  else freshArguments.delete(to);
  const args = construction && literalArguments.get(from);
  if (args) literalArguments.set(to, args);
  else literalArguments.delete(to);
  const selections = construction && constructionSelections.get(from);
  if (selections) constructionSelections.set(to, selections);
  else constructionSelections.delete(to);
  const type = accepted.get(from);
  if (type) accepted.set(to, type);
  else accepted.delete(to);
  return to;
}

/** A fresh data property's committed descriptor owns its initializer's evidence.
 * Replacing or deleting that descriptor cannot leave evidence on the new slot.
 * Call only after an ordinary literal/copy/iterator-result creation succeeds. */
export function RetainPropertyResult(object: ObjectValue, key: PropertyKeyValue, completion: object, initializer?: ParseNode): void {
  const descriptor = object.properties.get(key);
  if (descriptor && IsDataDescriptor(descriptor)) {
    TransferResultDependency(completion, descriptor, false);
    const selections = constructionSelections.get(completion);
    const pending = aggregateSelections.get(object);
    if (pending) {
      const argument = constructViews.has(completion) || literalArguments.has(completion) || arrayInputs.has(completion) ? completion : undefined;
      const operand = initializer && IsSpreadNumberSource(initializer) ? initializer : undefined;
      if (argument || operand) CaptureLiteralPropertySource(descriptor);
      if (selections?.length || argument || operand) pending.set(propertyIdentity(key), { key, descriptor, value: descriptor.Value!, selections, argument, operand });
      else pending.delete(propertyIdentity(key));
    }
    const construction = constructions.get(object);
    let type = accepted.get(completion);
    // Retain the verified occurrence on the original data contribution, so
    // direct reads, object paths and array elements use the same rule.
    if (pending && !type && initializer && descriptor.Value instanceof ObjectValue
      && surroundingAgent.feature('runtime-types') && createdCallable(initializer, descriptor.Value)) {
      type = creationSource(descriptor.Value);
      accepted.set(descriptor, type);
    }
    if (pending && !construction && type) (pending.elements ??= new Set()).add(type);
    const identity = propertyIdentity(key);
    const keyDependency = construction?.get(identity)?.keyDependency;
    if (type || keyDependency) construction?.set(identity, { type, keyDependency });
    else construction?.delete(identity);
  }
}

/** A later literal method/accessor replaces the earlier source contribution.
 * This does not apply to an arbitrary backing mutation by a decorator. */
export function ForgetObjectPropertyContribution(object: ObjectValue, key: PropertyKeyValue): void {
  constructions.get(object)?.delete(propertyIdentity(key));
}

/** Retain the already evaluated key's source identity, independently of data. */
export function RetainObjectPropertyKey(object: ObjectValue, key: PropertyKeyValue, keyDependency?: SymbolValue): void {
  const construction = constructions.get(object);
  const identity = propertyIdentity(key);
  const type = construction?.get(identity)?.type;
  if (key instanceof SymbolValue && keyDependency) construction?.set(identity, { type, keyDependency });
  else if (type) construction?.set(identity, { type });
  else construction?.delete(identity);
}

export function RetainCopiedPropertyKey(object: ObjectValue, key: PropertyKeyValue, source?: object): void {
  const type = source && accepted.get(source);
  const identity = propertyIdentity(key);
  const property = type?.Kind === 'object' ? type.Properties.find((entry) => entry.key === identity) : undefined;
  RetainObjectPropertyKey(object, key, property?.keyDependency);
}

export function BeginObjectResult(object: ObjectValue): void {
  constructions.set(object, new Map());
  BeginConstructionSelections(object);
}

export function EndObjectResult(object: ObjectValue): void {
  constructions.delete(object);
  EndConstructionSelections(object);
}

/** Finish a fresh object's contribution without reading any program value. */
export function CompleteObjectResult(object: ObjectValue, own?: ConstructionSelection): NormalCompletion<ObjectValue> {
  const result = NormalCompletion(object);
  const entries = constructions.get(object);
  if (entries?.size) accepted.set(result, {
    Kind: 'object', IndexSignatures: [],
    Properties: [...entries].map(([key, entry]): PropertyTypeRecord => {
      const property = { key, type: entry.type ?? anyType, keyDependency: entry.keyDependency, optional: false, readonly: false };
      if (!entry.type) keyOnly.add(property);
      return property;
    }),
  });
  return CompleteConstructionSelections(object, result, own);
}

/** Only a checked view supplies a contract independent of the backing. */
export function CheckedArrayResult(source: object): boolean {
  const type = accepted.get(source);
  if (type?.Kind !== 'union') return type?.Kind === 'array' && !freshArrays.has(type);
  return FlattenUnionMembers(type.Members).every((member) => member.Kind === 'array' && !freshArrays.has(member));
}

function projectedMember(type: TypeRecord, key: PropertyKeyValue): TypeRecord | undefined {
  if (type.Kind === 'array') return !freshArrays.has(type) && isArrayIndex(key) ? type.Element : undefined;
  if (type.Kind !== 'object') return undefined;
  const identity = propertyIdentity(key);
  const property = type.Properties.find((entry) => entry.key === identity);
  return property && !keyOnly.has(property) ? property.type : undefined;
}

function project(type: TypeRecord | undefined, key: PropertyKeyValue, result: object): void {
  if (!type) return;
  // A nested read may project a common path through several whole-element
  // alternatives. Missing paths supply no target. An erased view wins over
  // stronger evidence, including that of the backing descriptor.
  if (type.Kind === 'union') {
    const members: TypeRecord[] = [];
    for (const alternative of FlattenUnionMembers(type.Members)) {
      const member = projectedMember(alternative, key);
      if (!member) return;
      if (member.Kind === 'any') return RetainCheckedResult(result, member);
      members.push(member);
    }
    if (members.length) RetainCheckedResult(result, { Kind: 'union', Members: members });
    return;
  }
  const member = projectedMember(type, key);
  if (member) RetainCheckedResult(result, member);
}

/** Project the established source view, independently of replaceable backing. */
export function ProjectResultDependency(source: object | undefined, key: PropertyKeyValue, result: object): void {
  project(source && accepted.get(source), key, result);
}

/** Keep the base view until ordinary key conversion and reference checks finish. */
export function RetainPropertyReceiver(source: object, reference: ReferenceRecord): ReferenceRecord {
  const type = accepted.get(source);
  if (type?.Kind === 'object' || type?.Kind === 'array' || type?.Kind === 'union') receivers.set(reference, type);
  return reference;
}

export function ReadPropertyResult(reference: ReferenceRecord, key: PropertyKeyValue, result: object): void {
  project(receivers.get(reference), key, result);
}

/** Identify the selected literal or the function declaration in this activation.
 * A replacement from another evaluation of the same syntax cannot supply it.
 * Record the occurrence before a finalizer can evaluate the expression again.
 */
function createdCallable(expression: ParseNode, value: ObjectValue): boolean {
  const fn = value as Partial<ECMAScriptFunctionObject>;
  const declaration = fn.ECMAScriptCode?.parent;
  if (!declaration) return false;
  const source = ProducingOperand(expression);
  if (source.type === 'ArrowFunction' || source.type === 'FunctionExpression') return source === declaration;
  if (source.type !== 'IdentifierReference' || declaration.type !== 'FunctionDeclaration'
    || ResolveBindingDeclaration(source, source.name)?.node !== declaration) return false;
  for (let env: EnvironmentRecord | null = surroundingAgent.runningExecutionContext.LexicalEnvironment; env; env = env.OuterEnv) {
    if (env === fn.Environment) return true;
  }
  return false;
}

/** A returned call contributes evidence, not an exemption from admission. */
export function ForwardResultDependency<T extends object>(from: object, to: T, expression?: ParseNode | null): T {
  TransferTypeResultContext(from, to);
  const selections = constructionSelections.get(from);
  if (selections) constructionSelections.set(to, selections);
  else constructionSelections.delete(to);
  const type = accepted.get(from);
  if (type) forwarded.set(to, type);
  else if (expression && surroundingAgent.feature('runtime-types')) {
    const value = (from as { Value?: Value }).Value;
    if (value instanceof ObjectValue && value === (to as { Value?: Value }).Value && createdCallable(expression, value)) {
      forwarded.set(to, creationSource(value));
    }
  }
  return to;
}

/** Read once and preserve only the contract of the value actually obtained. */
export function* GetResultValue(result: NormalCompletion<ReferenceRecord | Value>, locationBase = false): ValueEvaluator {
  const read = EnsureCompletion(yield* GetValue(result.Value, locationBase));
  if (read.Type !== 'normal') return read;
  // A binding read supplies its own evidence after TDZ/reference checks. Do not
  // transfer metadata from a reference evaluated before the value was read.
  if (result.Value instanceof ReferenceRecord) {
    ReadTypeResultContext(result.Value, read);
    const declared = surroundingAgent.feature('runtime-types') ? DeclaredReferenceLocationType(result.Value) : undefined;
    if (declared && constructGroups(declared)) constructViews.set(read, declared);
    return read;
  }
  return TransferResultDependency(result, read);
}

/** Value-preserving expression evaluation, including ordinary GetValue. */
export function* EvaluateResultValue(node: ParseNode.AssignmentExpressionOrHigher, locationBase = false): ValueEvaluator {
  const result = EnsureCompletion(yield* Evaluate(node));
  if (result.Type !== 'normal') return result;
  const value = EnsureCompletion(yield* GetResultValue(result, locationBase));
  if (value.Type === 'normal' && value.Value instanceof ObjectValue && !constructViews.has(value)) {
    const view = ConstructOperandView(node);
    if (view) {
      // A bound argument can outlive the frame that narrowed it. Close free
      // parameters now, preserving a constructor's own generic binders.
      const frame = currentTypeParameterFrame();
      const closed = frame ? instantiateTypeInFrame(view, frame) : view;
      if (constructGroups(closed)) constructViews.set(value, closed);
    }
  }
  return value;
}

/** Only a successfully initialized immutable ordinary binding retains evidence. */
export function RetainBindingResult(reference: ReferenceRecord, completion: object): void {
  if (!(reference.Base instanceof EnvironmentRecord) || !(reference.ReferencedName instanceof JSStringValue)) return;
  const binding = RefBindingHolder(reference.Base, reference.ReferencedName)?.bindings.get(reference.ReferencedName);
  if (!binding?.initialized || binding.mutable !== false || binding.indirect || binding.refLocation) return;
  TransferResultDependency(completion, binding, false);
}

import type { ParseNode } from '../parser/ParseNode.mts';
import { EnsureCompletion, NormalCompletion, Q, X, type PlainCompletion } from '../completion.mts';
import { FirstFreeReference } from '../static-semantics/PreprocessorEvaluability.mts';
import { ModuleEnvironmentRecord, DeclarativeBindingIdentity, UninitializedBindingIdentity, RefBindingHolder, type EnvironmentRecord } from '../execution-context/Environment.mts';
import type { AbstractModuleRecord } from '../modules.mts';
import { BoundNames } from '../static-semantics/BoundNames.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { MakeOverloadedFunction, collectOverloadGroups, RequireType, PushContractReturn, PopContractReturn, CheckedConvertValue, ApplyMetaHook, GoverningMetaTypes, LookupMetaHook, SnapshotMetadataValue, HasMetaHooks, MetaTypeClaiming, MetaTypeGoverns, MetadataPortion, LookupTypeDefault, PlanBareImplicitCasts, PlanParameterizationConversion } from '../abstract-ops/runtime-types.mts';
import {
  Evaluate_MetaDeclaration, Evaluate_RuntimeTypesBindingDeclaration, preEvaluatedTypeDeclarations,
  BeginTypeDeclarationPreparation,
  type MetaDeclarationClaims,
} from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import { Evaluate_PrimitiveOperatorDeclaration } from '../runtime-semantics/PrimitiveOperatorDeclaration.mts';
import { classConstructorOfNode } from '../runtime-semantics/ClassDefinitionEvaluation.mts';
import { JSStringValue, ObjectValue, Value, type SymbolValue } from '../value.mts';
import { ImportedSymbolKey } from './published-constants.mts';
import { CreateTypeDiagnostic, TypeDiagnosticApplies, TypeDiagnosticOf } from './diagnostics.mts';
import type { TypeRecord } from './records.mts';
import {
  NewTypeParameterEnvironment, typeParameterBindingScopes, DefaultValueOf, ResolveTypeParameterSource, ResolveWrittenTypeArgument, TypeNodeToTypeRecord, TypeNodeToTypeRecordInContext, BindTypeParameterTyped, bindTypeParameter, pushTypeParameterFrame, popTypeParameterFrame,
  EvaluateRefinementPredicate, ValuePackView, InferGenericBindingsFrom, staticArguments, markValueParameterBinding } from './runtime.mts';
import { GenericWhereVerified, MarkGenericWhereVerified } from './generic-where.mts';
import { BeginRequiredModuleInputs, RequireModuleInputs, RequiredModuleInputFailure } from './required-module-inputs.mts';
import { PrimitiveDeclaresParameters } from './specialization-patterns.mts';
import { SetMetResolution, CanonicalizeType } from './intern.mts';
import { GetTypeObject } from './intern.mts';
import { propertyKeyValue, displayType, builtinTypeRecord, BoundTypeRecordForName, mentionsTypeParameter, neverType } from './records.mts';
import { isIntegerTypeName, isFloatTypeName } from './numeric-signatures.mts';
import {
  DeclarationGroup, RecheckAfterTypeEvaluation, HasDeferredGuardChecks, ImportedMemberKeysOf, HasDeferredStructuralKeys, HasPendingLiteralContexts, DeferredTypeChecksOf, SetComputedArgumentKind, SetEvaluatedTypeNode, SetEvaluatedEnum,
  TakeDeferredMetadataChecks, TakeDeferredCrossingChecks, TakeDeferredMeetChecks, TakeUnclaimedKeyChecks, TakeNarrowingRequests, SetNarrowingResolutions,
  SourceMetaClaimKeysOf,
  DefaultInitializerFor, EvaluatedDefaultValue, IntegerDefaultValue, TakeDefaultRequirements, GenericWhereChecksOf, DefaultConversionChecksOf, GenericDefaultChecksOf, SetEvaluatedGenericDefault,
  type DeferredTypeCheck, type DeferredMetadataCheck, type NarrowingRequest, type NarrowingResolution, type GenericDefaultCheck, type GenericWhereCheck, type EvaluatedConstant,
} from './check.mts';
import { BeginTypeEvaluation, BudgetExhaustionKind, EndTypeEvaluation, IsBudgetExhausted } from './budget.mts';
import { FirstNonEvaluableForm, FirstNonEvaluableValue } from './evaluable-fragment.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration, ModuleBindingDeclaration } from './compile-time-evaluability.mts';
import { TypeExpressionEvaluabilityViolation } from './builder-evaluability.mts';
import { ReachesCapturedObject } from './where-predicates.mts';
import { resolvedAlias } from './resolving-aliases.mts';
import { CreateGenericAliasRecord } from './generic-alias-context.mts';
import { BeginFragmentEvaluation, EndFragmentEvaluation } from './fragment-library.mts';
import { Evaluate, Get, GetValue, inspect, Throw, DeclarativeEnvironmentRecord, InstantiateFunctionObject, surroundingAgent } from '#self';

/**
 * The names the compile-time-evaluable fragment guarantees.
 *
 * #annex-evaluable-fragment, "The Library Surface": the floor is "the type
 * operations of #sec-types-and-type-objects, Type Object identity and `toString`, regular
 * expression construction and matching, `Map` and `Set`, whose keys Type Objects
 * serve as by interned identity, `Symbol` and its registry, and the pure methods
 * and functions of String, Number, BigInt, Math, Array, Object, and JSON."
 *
 * Naming it once, because the pass tests the same membership in two places and
 * they had drifted: the obligation path listed these inline and omitted `JSON`,
 * `Map` and `Set`, which the annex names explicitly.
 *
 * This is an ALLOWLIST of names an evaluation may READ, which is a different
 * question from whether a particular built-in is in the fragment - `Math` is
 * here and `Math.random` is excluded, and the exclusion is enforced on the
 * function at the call (`fragment-library.mts`), not by this set.
 */
/**
 * Is _name_ the base of a numeric type a bare numeric literal can reach?
 *
 * #sec-numeric-types-of-this-proposal: "Each integer, binary floating-point, decimal
 * floating-point, rational, complex, and vector type is a numeric type in that
 * sense." A VECTOR is left out here on purpose: #sec-literal-propagation states
 * its rule over "a position whose contextual type is a numeric VALUE type", and
 * a bare literal does not reach a vector position, so including it could only
 * refuse something the clause does not reach.
 */
function isNumericTypeName(name: string): boolean {
  return name === 'number'
    || isIntegerTypeName(name) || isFloatTypeName(name)
    || name.startsWith('decimal') || name === 'rational' || name === 'complex';
}

const FRAGMENT_FLOOR: readonly string[] = [
  'undefined', 'NaN', 'Infinity',
  'String', 'Number', 'BigInt', 'Boolean', 'Symbol', 'Object', 'Array', 'Math', 'JSON',
  'Map', 'Set', 'RegExp', 'Reflect',
];

// A BUILDER may also name the error constructors, which are deterministic: a
// builder that builds one to throw is the ordinary way it refuses its
// arguments. Leaving them out meant such a builder was never evaluated here,
// so its throw escaped at run time as the program's own exception - where
// #sec-computed-types makes "a call ... that completes abruptly" a type error,
// which the obligation's evaluation reports. Closed specialization predicates
// admit the same constructors; type defaults keep their existing admission rule.
const ERROR_CONSTRUCTORS: readonly string[] = [
  'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'EvalError', 'URIError', 'AggregateError', 'SuppressedError',
];

/** A class Type Object cannot expose its constructor or layout before class evaluation. */
function whereInputNeedsRuntimeValue(t: TypeRecord, seen = new Set<TypeRecord>()): boolean {
  if (seen.has(t)) return false;
  seen.add(t);
  const needs = (type: TypeRecord | null | undefined): boolean => !!type && whereInputNeedsRuntimeValue(type, seen);
  switch (t.Kind) {
    case 'parameter': case 'deferred': return true;
    case 'nominal':
      if (['ClassDeclaration', 'ClassExpression'].includes(t.Declaration?.type)
        && !classConstructorOfNode.has(t.Declaration)) return true;
      if (needs(t.Structure) || needs(t.Base) || needs(t.Underlying) || t.Implements?.some(needs)) return true;
      return t.Arguments.some((arg) => typeof arg !== 'number' && needs(arg));
    case 'primitive': return t.Arguments.some((arg) => typeof arg !== 'number' && needs(arg));
    case 'union': case 'intersection': return t.Members.some(needs);
    case 'literal': case 'parameterized': return needs(t.Base);
    case 'tuple': return t.Elements.some((element) => needs(element.Type));
    case 'array': return needs(t.Element) || (typeof t.Extent === 'object' && needs(t.Extent));
    case 'reference': case 'shared': return needs(t.Target);
    case 'object':
      return t.Properties.some((property) => needs(property.type) || needs(property.writeType))
        || t.IndexSignatures.some((signature) => needs(signature.Key) || needs(signature.Value));
    case 'function':
      return t.Signatures.some((signature) => needs(signature.Return) || needs(signature.ThisType)
        || signature.Parameters.some((parameter) => needs(parameter.Type))
        || signature.Narrows?.some((rule) => needs(rule.Type)));
    default: return false;
  }
}

/**
 * Does this type's default depend on a CLASS declared in this source text?
 *
 * A value type class's
 * default is "the instance of _t_ each of whose fields holds the default of the
 * field's type" - an object that only exists once the class has evaluated. The
 * pass pre-processes type aliases, interfaces, `meta` declarations and
 * `primitive` blocks; a CLASS DECLARATION is an ordinary declaration evaluated
 * with the body, so at check time there is nothing to instantiate and
 * `DefaultValueOf` answers ~none~ for a type that has a perfectly good default
 * at run time. `class P { a: uint8; } let d: [P, P];` is the case
 * `typed-bindings.test.mts` caught.
 *
 * Same shape as the nested-`meta` guard below and the same resolution: where the pass has not
 * processed what supplies the default, it does not answer, and the
 * evaluation-time site does.
 */
function defaultNeedsEvaluatedClass(t: TypeRecord, seen: Set<TypeRecord> = new Set()): boolean {
  if (seen.has(t)) {
    return false;
  }
  seen.add(t);
  if (t.Kind === 'nominal') {
    const declared = (t.Declaration as { type?: string } | undefined)?.type;
    return declared === 'ClassDeclaration' || declared === 'ClassExpression';
  }
  if (t.Kind === 'tuple') {
    return t.Elements.some((e) => defaultNeedsEvaluatedClass(e.Type, seen));
  }
  if (t.Kind === 'array') {
    return defaultNeedsEvaluatedClass(t.Element, seen);
  }
  if (t.Kind === 'union' || t.Kind === 'intersection') {
    return t.Members.some((m) => defaultNeedsEvaluatedClass(m, seen));
  }
  if (t.Kind === 'shared' || t.Kind === 'parameterized') {
    // A wrapper's default is its target's or its base's (#sec-defaultvalueof),
    // so it waits for the class the way the bare type does.
    return defaultNeedsEvaluatedClass(t.Kind === 'shared' ? t.Target : t.Base, seen);
  }
  return false;
}

/**
 * Type names named by a `meta` declaration this pass did NOT pre-process.
 *
 * The pre-evaluation loop scans a Script's or
 * Module's TOP-LEVEL items, so a `meta` declaration nested in a block is
 * invisible to it - and perfectly visible to the running program, which
 * registers its `default` when the block evaluates. This program works and must
 * keep working:
 *
 *   type T = uint8 | string;
 *   { meta T { subtype(a, b) { return true; } default = "d"; } }
 *   let s: T;                                   // "d"
 *
 * Answering "no default" for `T` here would reject it. So the names such a
 * declaration could supply a default for are collected, and the check stands
 * down for them; the evaluation-time site answers instead.
 *
 * Collected by scanning rather than from the walk: the checker has no
 * |MetaDeclaration| arm - meta hooks register when the declaration EVALUATES,
 * which is why the walk never needed one - and adding a walk arm for a set this
 * pass consumes would put the knowledge further from its only reader.
 */
function nestedMetaTypeNames(root: ParseNode): Set<string> {
  const names = new Set<string>();
  const visit = (node: ParseNode): void => {
    if (node.type === 'MetaDeclaration') {
      // Keyed on what the LOOP PROCESSED, not on what is top-level. A top-level
      // BLOCK is itself a top-level item, so skipping top-level items skipped
      // the block whose contents are the whole point - the scan found nothing
      // and the guard never fired.
      if (!preEvaluatedTypeDeclarations.has(node)) {
        const named = (node as unknown as { TypeName?: { IdentifierReference?: { name?: string } } })
          .TypeName?.IdentifierReference?.name;
        if (typeof named === 'string') {
          names.add(named);
        }
      }
      return;
    }
    for (const key of Object.keys(node)) {
      if (key === 'parent' || key === 'location' || key === 'strict' || key === 'sourceText') {
        continue;
      }
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child)) {
        for (const c of child) {
          if (c && typeof c === 'object' && 'type' in (c as object)) {
            visit(c as ParseNode);
          }
        }
      } else if (child && typeof child === 'object' && 'type' in (child as object)) {
        visit(child as ParseNode);
      }
    }
  };
  visit(root);
  return names;
}

function sourcePreparationItems(root: ParseNode.Script | ParseNode.Module): readonly ParseNode[] {
  const items = root.type === 'Script' ? root.ScriptBody?.StatementList : root.ModuleBody?.ModuleItemList;
  return (items ?? []).map((item) => {
    // #sec-exported-declaration-preparation: exports preserve scope and phase.
    // Keep the original node so preparation and body evaluation share identity.
    const declaration = item.type === 'ExportDeclaration' ? item.Declaration : undefined;
    return declaration?.type === 'TypeAliasDeclaration' || declaration?.type === 'InterfaceDeclaration'
      || declaration?.type === 'EnumDeclaration' && !(item as ParseNode.ExportDeclaration).Decorators?.length ? declaration : item;
  });
}

/**
 * proposal-runtime-types #sec-type-errors: the CHECKING PASS. It runs per
 * source text, after parsing and before that source text is evaluated, from
 * the phase where an effectful context exists: ScriptEvaluation drives it
 * before the script body, and ExecuteModule before the module body. A
 * rejection here rejects the source before its first statement runs, which is
 * the Early Error discipline ("a source text that contains one is rejected
 * rather than evaluated") applied from the one place a `subtype` hook, being
 * user code, is callable at all. The synchronous parse-time pass of check.mts
 * decides everything structural and DEFERS the pairs only this judgment can
 * decide; this pass takes them up.
 *
 * Two steps, in order, because the second reads what the first registers:
 *
 * 1. The source text's own top-level type declarations are processed, in
 *    source order: type aliases, interfaces, and `meta` declarations. This is
 *    what makes a `meta` declared in a source govern a judgment in the same
 *    source; without it the realm's meta registry at check time would hold
 *    only earlier source texts' declarations. Processing is tolerant: a
 *    declaration with an unavailable local dependency can be left unmarked
 *    for body order. For meta declarations, only internal evidence of an
 *    actual uninitialized binding read establishes that condition; completed
 *    failures are reported here. An uninitialized import remains a failure
 *    at the required module boundary. A successfully processed declaration
 *    is marked, and its body-position
 *    evaluation is a no-op, so registration happens exactly once.
 *
 * 2. The metadata subtype judgment of #sec-primitive-metadata is applied to
 *    every deferred pair: it holds of metadata s and t when `subtype` of every
 *    governing meta type holds of MetadataPortion(s, M) and
 *    MetadataPortion(t, M). Mirroring IsOfType's validation walk, a hook
 *    registered against the BASE type (`meta float32 { ... }`, the engine's
 *    base form) is consulted too, receiving the whole metadata, since the base
 *    form claims no keys and the portion notion is claim-relative. A pair some
 *    meta type refuses is a type error naming both parameterizations, thrown
 *    before the body runs.
 *
 * Enum declarations with runtime dependencies or decorators, and declarations
 * nested in blocks are left to body order. Closed enum declarations are
 * processed below. Metadata judgments are not memoized across passes.
 */

export function* RunPreEvaluationTypeCheck(root: ParseNode.Script | ParseNode.Module): PlainEvaluator {
  // #sec-evaluation-budget: this pass runs a source text's own type
  // declarations and then applies the metadata subtype judgment, both of which
  // call USER CODE - a builder, a `where`, a meta hook. It is therefore a
  // top-level type-position evaluation and is metered as one. Without this the
  // pass is an unbounded denial-of-service surface on any tool that runs it,
  // which is every tool that type-checks a file.
  BeginTypeEvaluation();
  const endRequiredInputs = BeginRequiredModuleInputs(surroundingAgent.runningExecutionContext.LexicalEnvironment);
  try {
    const items = sourcePreparationItems(root);
    const names = items.flatMap((item) => (
      item.type === 'TypeAliasDeclaration' || item.type === 'InterfaceDeclaration'
        ? [item.BindingIdentifier.name] : []
    ));
    const environment = surroundingAgent.runningExecutionContext.LexicalEnvironment;
    const keys = ImportedMemberKeysOf(root);
    const validateKey = function* validateKey(member: ParseNode): PlainEvaluator {
      const name = keys?.get(member);
      if (name === undefined) return;
      const key = ImportedSymbolKey(environment, name);
      if (key === 'uninitialized') {
        // Only a confirmed TDZ enters the ordinary required-input path.
        Q(yield* environment.GetBindingValue(Value(name), Value.true));
      } else if (!key) {
        return CreateTypeDiagnostic('rt-computed-member-name', member, 'pre-evaluation',
          'a computed member name must be a literal or a `const` bound to a Symbol');
      }
    };
    const endPreparation = BeginTypeDeclarationPreparation(environment, names, keys?.size ? validateKey : undefined);
    try {
      return yield* runPreEvaluationTypeCheckWithDiagnostics(root, validateKey);
    } finally {
      endPreparation();
    }
  } finally {
    endRequiredInputs();
    EndTypeEvaluation();
  }
}

/** Errors a check that followed evaluation found in the source. A Syntax Error among them has no diagnostic record, and is no failure to evaluate a type. */
const recheckErrors = new WeakSet<object>();
function recheckAfterTypeEvaluation(root: ParseNode.Script | ParseNode.Module): PlainCompletion<void> {
  const errors = RecheckAfterTypeEvaluation(root);
  if (errors.length === 0) return NormalCompletion(undefined);
  recheckErrors.add(errors[0]);
  return Throw(errors[0]);
}

function* runPreEvaluationTypeCheckWithDiagnostics(root: ParseNode.Script | ParseNode.Module,
  validateKey: (member: ParseNode) => PlainEvaluator): PlainEvaluator {
  const completed = EnsureCompletion(yield* runPreEvaluationTypeCheckMetered(root, validateKey));
  const result = completed.Type === 'throw' && TypeDiagnosticOf(completed.Value)
    ? completed : RequiredModuleInputFailure() ?? completed;
  // Exhaustion takes precedence over incidental completions from an abandoned hook.
  if (IsBudgetExhausted()) {
    return CreateTypeDiagnostic('rt-type-evaluation-limit', root, 'pre-evaluation',
      'the type evaluation budget was exhausted ($1) while checking this source text: $2',
      Value(BudgetExhaustionKind() ?? 'steps'), result.Type === 'throw' ? inspect(result.Value) : 'evaluation was abandoned');
  }
  if (result.Type === 'throw' && !TypeDiagnosticOf(result.Value) && !recheckErrors.has(result.Value as ObjectValue)) {
    return CreateTypeDiagnostic('rt-type-evaluation', root, 'pre-evaluation',
      'type evaluation could not complete: $1', inspect(result.Value));
  }
  return result;
}

function isUninitializedImportRead(error: unknown): boolean {
  const identity = UninitializedBindingIdentity(error);
  const environment = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  if (identity === undefined || !(environment instanceof ModuleEnvironmentRecord)) return false;
  for (const binding of environment.bindings.values()) {
    if (!binding.indirect) continue;
    const [target, name] = binding.target;
    if (target.Environment && DeclarativeBindingIdentity(target.Environment, name) === identity) return true;
  }
  return false;
}

/** Only this source's still-pending direct declarations can become available in its body. */
function isPendingDeclarationRead(error: unknown, items: readonly ParseNode[]): boolean {
  const identity = UninitializedBindingIdentity(error);
  if (identity === undefined) return false;
  const environment = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  for (const name of BoundNames(items)) {
    const binding = RefBindingHolder(environment, name)?.bindings.get(name);
    if (binding && !binding.initialized && !binding.indirect
        && DeclarativeBindingIdentity(environment, name) === identity) return true;
  }
  return false;
}

/** A source module binding is supplied by its actual environment, not a reconstructed closure. */
function isModuleBinding(reference: ParseNode & { name: string }): boolean {
  let source: ParseNode = reference;
  while (source.parent) source = source.parent;
  const binding = ResolveBindingDeclaration(reference, reference.name);
  return !!binding && source.type === 'Module' && ModuleBindingDeclaration(source, reference.name)?.node === binding.node;
}

/** Evaluate a required generic source with its original lexical declarations. */
export function* EvaluateGenericSource(check: Pick<GenericDefaultCheck, 'node' | 'parameters' | 'bindings' | 'captures' | 'sourceModule'>, runtimeEnvironment = false): PlainEvaluator<TypeRecord | undefined> {
  const inputs = new Map((check.captures ?? []).map((capture) => [capture.Declaration, capture.Type]));
  for (const parameter of check.parameters) {
    const bound = check.bindings.get(parameter.Name);
    if (bound) inputs.set(parameter.Declaration, bound);
  }
  const parameterOf = (owner: ParseNode, name: string): ParseNode.TypeParameter | undefined =>
    (owner as { TypeParameters?: { TypeParameterList?: readonly ParseNode.TypeParameter[] } })
      .TypeParameters?.TypeParameterList?.find((parameter) => parameter.BindingIdentifier.name === name);
  const families = new Map<ParseNode, readonly ParseNode[]>();
  const functionsOf = (node: ParseNode): readonly ParseNode[] => {
    const cached = families.get(node);
    if (cached) return cached;
    const siblings = DeclarationGroup(node);
    let group: readonly ParseNode[] = siblings.length ? siblings : [node];
    if (siblings.length > 1 && siblings.every((member) => member.type === 'FunctionDeclaration')) {
      const name = siblings[0]!.BindingIdentifier?.name;
      if (name && !collectOverloadGroups(siblings, () => name).has(name)) group = [siblings[siblings.length - 1]!];
    }
    for (const member of group) families.set(member, group);
    families.set(node, group);
    return group;
  };
  const checked = new Set<ParseNode>();
  const available = (source: ParseNode): boolean => {
    if (checked.has(source)) return true;
    checked.add(source);
    if (TypeExpressionEvaluabilityViolation(source, Value.undefined, (binding, reference) => {
      // Imports use the actual module environment and its initialization order.
      if (ResolveBindingDeclaration(reference, reference.name)?.kind === 'import') return false;
      if (binding.kind === 'type-parameter') {
        const parameter = parameterOf(binding.node, reference.name);
        const bound = parameter && inputs.get(parameter);
        return !bound || whereInputNeedsRuntimeValue(bound);
      }
      if (check.sourceModule && isModuleBinding(reference)) return false;
      if (binding.kind === 'function') return binding.node.type !== 'FunctionDeclaration';
      if (binding.node.type === 'TypeAliasDeclaration') return false;
      return true;
    }, check.sourceModule)) return false;
    for (const reference of LexicalFreeReferences(source)) {
      const binding = ResolveBindingDeclaration(reference, reference.name);
      if (!binding && !builtinTypeRecord(reference.name) && !BoundTypeRecordForName(reference.name)
        && !FRAGMENT_FLOOR.includes(reference.name) && !ERROR_CONSTRUCTORS.includes(reference.name)) return false;
      if (binding?.kind === 'function') {
        if (!functionsOf(binding.node).every((member) => member.type === 'FunctionDeclaration'
            && !member.Decorators?.length && available(member))) return false;
      }
      if (binding?.node.type === 'TypeAliasDeclaration'
          && !available(binding.node.TypeParameters ? binding.node : binding.node.Type)) return false;
    }
    return true;
  };
  if (!available(check.node)) return undefined;
  const context = surroundingAgent.runningExecutionContext;
  const outer = context.LexicalEnvironment;
  const producerEnvironment = check.sourceModule?.Environment;
  if (check.sourceModule && !producerEnvironment) return undefined;
  const declarationEnvironment = producerEnvironment ?? outer;
  const functions = new Map<ParseNode, Value>();
  const overloads = new Map<ParseNode, Value>();
  const aliases = new Map<ParseNode, Value>();
  const activeAliases = new Set<ParseNode>();
  // Each helper has its own environment and generic frame: spelling alone
  // cannot merge a helper's captured T with the caller's independent T.
  function* prepare(source: ParseNode): PlainEvaluator<{ scope: DeclarativeEnvironmentRecord, frame: Map<string, TypeRecord> } | undefined> {
    const scope = new DeclarativeEnvironmentRecord(declarationEnvironment);
    const frame = new Map<string, TypeRecord>();
    const parameters = [...inputs].filter(([parameter]) => {
      const name = parameter.BindingIdentifier.name;
      const binding = ResolveBindingDeclaration(source, name);
      return binding?.kind === 'type-parameter' && parameterOf(binding.node, name) === parameter;
    });
    for (const [parameter, bound] of parameters) bindTypeParameter(frame, parameter.BindingIdentifier.name, bound, parameter);
    const previous = context.LexicalEnvironment;
    context.LexicalEnvironment = scope;
    pushTypeParameterFrame(frame);
    try {
      const bind = (name: string, value: Value): void => {
        if (X(scope.HasBinding(Value(name))) === Value.true) return;
        typeParameterBindingScopes.add(scope);
        X(scope.CreateImmutableBinding(Value(name), Value.true));
        X(scope.InitializeBinding(Value(name), value));
      };
      for (const [parameter, bound] of parameters) {
        const name = parameter.BindingIdentifier.name;
        Q(yield* BindTypeParameterTyped(frame, name, bound, parameter));
        const type = frame.get(name)!;
        let value: Value;
        if (parameter.IsValueParameter && type.Kind === 'literal') value = type.Value;
        else if (parameter.IsValueParameter && type.Kind === 'tuple') value = Q(yield* ValuePackView(type));
        else value = GetTypeObject(type);
        bind(name, value);
      }
      // Cache the function before its dependencies, allowing mutual recursion.
      if (source.type === 'FunctionDeclaration') {
        const fn = X(InstantiateFunctionObject(source, scope, context.PrivateEnvironment));
        functions.set(source, fn);
        // LexicalFreeReferences omits the declaration's own name. A self
        // call must see the reconstructed function with these captures.
        if (source.BindingIdentifier && functionsOf(source).length === 1) bind(source.BindingIdentifier.name, fn);
      }
      if (source.type === 'TypeAliasDeclaration' && source.TypeParameters) {
        // A default may apply a generic alias, including itself. Capture its
        // declaration environment before following dependencies; ordinary
        // instantiation will bind its arguments under the shared budget.
        const descriptor = GetTypeObject(CreateGenericAliasRecord(source, scope, undefined));
        aliases.set(source, descriptor);
        bind(source.BindingIdentifier.name, descriptor);
      }
      for (const reference of LexicalFreeReferences(source)) {
        const binding = ResolveBindingDeclaration(reference, reference.name);
        if (check.sourceModule && isModuleBinding(reference)) continue;
        if (binding?.kind === 'function' && binding.node.type === 'FunctionDeclaration') {
          const declarations = functionsOf(binding.node);
          for (const member of declarations) {
            // Q is expanded before its containing statement. Keep the cache
            // guard separate so a recursive edge never prepares the helper again.
            if (functions.has(member)) continue;
            const prepared = Q(yield* prepare(member));
            if (!prepared) return undefined;
          }
          const first = declarations[0]!;
          if (declarations.length > 1 && !overloads.has(first)) {
            overloads.set(first, Q(yield* MakeOverloadedFunction(Value(reference.name), declarations.map((member) => functions.get(member)!))));
          }
          bind(reference.name, overloads.get(first) ?? functions.get(first)!);
        } else if (binding?.node.type === 'TypeAliasDeclaration') {
          const alias = binding.node;
          if (!aliases.has(alias) && alias.TypeParameters) {
            const prepared = Q(yield* prepare(alias));
            if (!prepared) return undefined;
          }
          if (!aliases.has(alias)) {
            if (activeAliases.has(alias)) return undefined;
            activeAliases.add(alias);
            const prepared = Q(yield* prepare(alias.Type));
            if (!prepared) return undefined;
            const saved = context.LexicalEnvironment;
            context.LexicalEnvironment = prepared.scope;
            pushTypeParameterFrame(prepared.frame);
            try {
              aliases.set(alias, GetTypeObject(Q(yield* TypeNodeToTypeRecord(alias.Type))));
            } finally {
              popTypeParameterFrame();
              context.LexicalEnvironment = saved;
              activeAliases.delete(alias);
            }
          }
          bind(reference.name, aliases.get(alias)!);
        }
      }
      return { scope, frame };
    } finally {
      popTypeParameterFrame();
      context.LexicalEnvironment = previous;
    }
  }
  const endRequiredInputs = check.sourceModule ? RequireModuleInputs() : () => {};
  BeginFragmentEvaluation();
  try {
    // A live callable already supplies its declaration environment and frame.
    // Keep its actual helper closures: rebuilding one from a flattened frame
    // can replace an outer capture with an intermediate same-named binder.
    if (runtimeEnvironment) return Q(yield* ResolveTypeParameterSource(check.node));
    const prepared = Q(yield* prepare(check.node));
    if (!prepared) return undefined;
    context.LexicalEnvironment = prepared.scope;
    pushTypeParameterFrame(prepared.frame);
    try {
      return Q(yield* ResolveTypeParameterSource(check.node));
    } finally {
      popTypeParameterFrame();
    }
  } finally {
    context.LexicalEnvironment = outer;
    EndFragmentEvaluation();
    endRequiredInputs();
  }
}

/** Reconstruct a closed obligation from each producer's lexical declarations. */
function* prepareDeferredTypeEnvironment(obligation: DeferredTypeCheck): PlainEvaluator<DeclarativeEnvironmentRecord | undefined> {
  const context = surroundingAgent.runningExecutionContext;
  const outer = context.LexicalEnvironment;
  const functions = new Map<ParseNode, Value>();
  const aliases = new Map<ParseNode, Value>();
  const activeAliases = new Set<ParseNode>();
  const sameBinding = (reference: ParseNode, name: string): boolean =>
    ResolveBindingDeclaration(reference, name)?.node === ResolveBindingDeclaration(obligation.node, name)?.node;
  const checked = new Set<ParseNode>();
  const available = (source: ParseNode): boolean => {
    if (checked.has(source)) return true;
    checked.add(source);
    for (const reference of LexicalFreeReferences(source)) {
      const name = reference.name;
      const binding = ResolveBindingDeclaration(reference, name);
      if (binding?.kind === 'function' && binding.node.type === 'FunctionDeclaration') {
        if (!available(binding.node)) return false;
      } else if (binding?.node.type === 'TypeAliasDeclaration') {
        if (resolvedAlias(outer, name, binding.node)) continue;
        if (!available(binding.node.TypeParameters ? binding.node : binding.node.Type)) return false;
      } else if (binding?.kind === 'import') {
        // Imports retain their actual target and required-boundary failure.
        continue;
      } else if ((binding && obligation.constants.has(binding.node))
          || (binding?.kind === 'type-parameter' && binding.node === obligation.trial?.declaration)
          || (sameBinding(reference, name) && (obligation.aliases.has(name) || obligation.computedAt?.bindings.has(name)))) {
        continue;
      } else if (binding) {
        // An unavailable nested binding is not a same-named outer value.
        return false;
      }
    }
    return true;
  };
  if (!available(obligation.node)) return undefined;
  function* prepare(source: ParseNode, formingAlias?: ParseNode): PlainEvaluator<DeclarativeEnvironmentRecord | undefined> {
    const scope = new DeclarativeEnvironmentRecord(outer);
    const previous = context.LexicalEnvironment;
    context.LexicalEnvironment = scope;
    try {
      const bind = (name: string, value: Value): void => {
        if (scope.bindings.has(Value(name))) return;
        typeParameterBindingScopes.add(scope);
        X(scope.CreateImmutableBinding(Value(name), Value.true));
        X(scope.InitializeBinding(Value(name), value));
      };
      // Publish the helper before following dependencies so mutual function
      // recursion reuses that helper and its own environment.
      if (source.type === 'FunctionDeclaration') {
        const fn = X(InstantiateFunctionObject(source, scope, context.PrivateEnvironment));
        functions.set(source, fn);
        // A declaration's own name is local to it for LexicalFreeReferences.
        // Falling through to the outer environment calls a different function.
        if (source.BindingIdentifier && DeclarationGroup(source).length <= 1) bind(source.BindingIdentifier.name, fn);
      }
      if (source.type === 'TypeAliasDeclaration' && source.TypeParameters) {
        const descriptor = GetTypeObject(CreateGenericAliasRecord(source, scope, undefined));
        aliases.set(source, descriptor);
        bind(source.BindingIdentifier.name, descriptor);
      }
      for (const reference of LexicalFreeReferences(source)) {
        const name = reference.name;
        const binding = ResolveBindingDeclaration(reference, name);
        // Alias formation supplies its own recursive placeholder. It is not
        // an independently completed dependency or an initialized binding.
        if (formingAlias && binding?.node === formingAlias) continue;
        if (binding?.kind === 'function' && binding.node.type === 'FunctionDeclaration') {
          if (!functions.has(binding.node)) {
            const prepared = Q(yield* prepare(binding.node));
            if (!prepared) return undefined;
          }
          bind(name, functions.get(binding.node)!);
        } else if (binding?.node.type === 'TypeAliasDeclaration') {
          const declaration = binding.node;
          const published = resolvedAlias(outer, name, declaration);
          if (published) {
            bind(name, GetTypeObject(published));
            continue;
          }
          if (!aliases.has(declaration) && declaration.TypeParameters) {
            const prepared = Q(yield* prepare(declaration));
            if (!prepared) return undefined;
          }
          if (!aliases.has(declaration)) {
            if (activeAliases.has(declaration)) return undefined;
            activeAliases.add(declaration);
            try {
              const prepared = Q(yield* prepare(declaration.Type, declaration));
              if (!prepared) return undefined;
              const saved = context.LexicalEnvironment;
              context.LexicalEnvironment = prepared;
              try {
                // Shape-only formation retains alias/refinement semantics
                // without initializing or publishing a program binding.
                Q(yield* Evaluate_RuntimeTypesBindingDeclaration(declaration, true, (record) => {
                  aliases.set(declaration, GetTypeObject(record));
                }));
              } finally {
                context.LexicalEnvironment = saved;
              }
            } finally {
              activeAliases.delete(declaration);
            }
          }
          bind(name, aliases.get(declaration)!);
        } else if (binding && obligation.constants.has(binding.node)) {
          bind(name, obligation.constants.get(binding.node)!);
        } else if (binding?.kind !== 'import' && sameBinding(reference, name)) {
          if (obligation.aliases.has(name)) bind(name, GetTypeObject(obligation.aliases.get(name)!));
        }
      }
      return scope;
    } finally {
      context.LexicalEnvironment = previous;
    }
  }
  BeginFragmentEvaluation();
  try {
    return Q(yield* prepare(obligation.node));
  } finally {
    EndFragmentEvaluation();
    context.LexicalEnvironment = outer;
  }
}

function* runPreEvaluationTypeCheckMetered(root: ParseNode.Script | ParseNode.Module,
  validateKey: (member: ParseNode) => PlainEvaluator): PlainEvaluator {
  const items = sourcePreparationItems(root);
  // Forward formation validates on demand. Also check unused, nested and
  // still-unformed declarations at their own place in the preparation order.
  const keys = ImportedMemberKeysOf(root);
  const pendingKeys = [...(keys?.keys() ?? [])].sort((a, b) => a.location.startIndex - b.location.startIndex);
  let nextKey = 0;
  const metaClaims: MetaDeclarationClaims = { owners: new Map(), keys: new Map() };
  const pendingMetaDeclarations = new Set<ParseNode.MetaDeclaration>();
  // A |ComputedType| alias -
  // `type G = makeG();` - resolves by EVALUATING, so the walk that runs at
  // PARSE time cannot know what it denotes: nothing has evaluated yet, the
  // annotation reads ~any~, and a bad value is left to the run-time boundary.
  // The loop below is where it becomes knowable, and the walk below THAT is
  // where it can be used - but that walk only runs when narrowing recorded
  // something, so an alias-annotated binding never reached it.
  let computedAliasResolved = false;
  let operatorInputsPrepared = false;
  for (const item of items ?? []) {
    while (nextKey < pendingKeys.length && pendingKeys[nextKey].location.startIndex < item.location.endIndex) {
      Q(yield* validateKey(pendingKeys[nextKey++]));
    }
    if (item.type === 'TypeAliasDeclaration' || item.type === 'InterfaceDeclaration') {
      const attempt = EnsureCompletion(yield* Evaluate_RuntimeTypesBindingDeclaration(item));
      if (attempt.Type === 'throw' && TypeDiagnosticOf(attempt.Value)?.rule === 'rt-computed-member-name') return attempt;
      if (attempt.Type === 'normal') {
        preEvaluatedTypeDeclarations.add(item);
        if (item.type === 'TypeAliasDeclaration'
          && (item as { Type?: { type?: string } }).Type?.type === 'ComputedType') {
          computedAliasResolved = true;
        }
      } else if (root.type === 'Module' && isUninitializedImportRead(attempt.Value)) {
        // #sec-module-type-checking-order: a required imported binding can
        // still be uninitialized in a cycle. Do not retry after body entry.
        return CreateTypeDiagnostic('rt-type-evaluation', item, 'pre-evaluation',
          'type evaluation could not complete: $1', inspect(attempt.Value));
      }
    } else if (item.type === 'PrimitiveOperatorDeclaration') {
      // Found by the suite. #sec-type-errors lists what the pass processes before applying a
      // judgment that consults it: "its type aliases, its interfaces, its
      // `meta` declarations, AND THE IMPLICIT CAST OPERATORS OF ITS `primitive`
      // BLOCKS". The loop had the first three.
      //
      // It mattered the moment a default was decided here: a parameterization's
      // default is its base's zero HAVING CROSSED, and a cast is one of the two
      // ways through - so `primitive float64 { operator float64.<{ m: 1 }>... }
      // let d: Meter;` has a default only if that operator has been processed.
      // Without this the pass answered "no default" and refused a program the
      // run time accepts, which `typed-bindings.test.mts` caught.
      const attempt = EnsureCompletion(yield* Evaluate_PrimitiveOperatorDeclaration(item));
      if (attempt.Type === 'normal') {
        preEvaluatedTypeDeclarations.add(item);
        operatorInputsPrepared = true;
      }
    } else if (item.type === 'MetaDeclaration') {
      const attempt = EnsureCompletion(yield* Evaluate_MetaDeclaration(item, metaClaims));
      if (attempt.Type === 'normal') {
        preEvaluatedTypeDeclarations.add(item);
        operatorInputsPrepared = true;
      } else if (!isPendingDeclarationRead(attempt.Value, items) || isUninitializedImportRead(attempt.Value)) {
        // A real uninitialized local dependency can remain for body order.
        // A completed refusal (including a user-thrown ReferenceError) is not
        // unavailable input. Imported TDZ reads retain their module boundary.
        return CreateTypeDiagnostic('rt-meta-declaration', item, 'pre-evaluation',
          'the meta declaration could not be completed: $1', Value(inspect(attempt.Value)));
      } else {
        pendingMetaDeclarations.add(item);
      }
    }
  }
  // Refresh obligations after their inputs become available. Besides operator
  // shapes/hooks, an alias or resolved import key can now supply a literal's
  // contextual binders. Refresh before treating their uses as closed types.
  if (operatorInputsPrepared || computedAliasResolved || HasPendingLiteralContexts(root)) {
    Q(recheckAfterTypeEvaluation(root));
  }
  // #sec-bindtypearguments: a default can read earlier bindings. Evaluate
  // closed defaults per application, then publish the instantiated signature.
  // Rechecking can expose a later default that depends on the one just filled.
  for (;;) {
    let resolved = false;
    for (const check of GenericDefaultChecksOf(root)) {
      const completed = EnsureCompletion(yield* EvaluateGenericSource(check));
      const result = RequiredModuleInputFailure() ?? completed;
      if (result.Type !== 'normal') {
        if (IsBudgetExhausted()) return result;
        if (check.constraint) return CreateTypeDiagnostic('rt-type-evaluation', check.node, 'pre-evaluation',
          'a generic constraint could not be evaluated: $1', Value(inspect(result.Value)));
        return CreateTypeDiagnostic('rt-default-evaluation', check.node, 'pre-evaluation', 'a generic default could not be evaluated: $1', Value(inspect(result.Value)));
      }
      if (result.Value === undefined) continue;
      SetEvaluatedGenericDefault(check, result.Value);
      resolved = true;
    }
    if (!resolved) break;
    Q(recheckAfterTypeEvaluation(root));
  }
  for (const check of DefaultConversionChecksOf(root)) {
    const context = surroundingAgent.runningExecutionContext;
    let value = check.value;
    if (value === undefined && check.initializer) {
      // Inlinable constants have a closed copy from the declaring scope.
      // It can be evaluated even in an uncalled function with no live frame.
      const initializer = DefaultInitializerFor(check.initializer, check.type, true);
      // The SYNTACTIC half of the fragment, and then what the initializer may
      // read. The allowed set was `new Set()` - empty - so any default naming a
      // global was skipped, and `Math` is a global. That skipped exactly the
      // population the LIBRARY half of the fragment exists to judge, which is
      // why `type T = [uint8 = Math.random()]` was diagnosed by the runtime
      // resolver when the declaration ran, and why the same default in a
      // parameter annotation - which that resolver never reaches - was not
      // diagnosed at all.
      //
      // The floor is the annex's, not an invention, and it is the set the
      // obligation path below already uses. A default naming anything else is
      // still skipped: #sec-evaluatetotypeobject only evaluates what it can read
      // at check time, and a name this pass cannot resolve is not one of them.
      if (FirstNonEvaluableValue(check.initializer)
        || FirstFreeReference(initializer, new Set([...FRAGMENT_FLOOR, ...(check.bindings?.keys() ?? [])]))) continue;
      const outer = context.LexicalEnvironment;
      if (check.bindings?.size) {
        const scope = new DeclarativeEnvironmentRecord(outer);
        typeParameterBindingScopes.add(scope);
        for (const [name, bound] of check.bindings) {
          X(scope.CreateImmutableBinding(Value(name), Value.true));
          X(scope.InitializeBinding(Value(name), bound.Kind === 'literal' ? bound.Value : GetTypeObject(bound)));
        }
        context.LexicalEnvironment = scope;
      }
      pushTypeParameterFrame(new Map(check.bindings));
      BeginFragmentEvaluation();
      let evaluated;
      try {
        const raw = EnsureCompletion(yield* Evaluate(initializer));
        evaluated = raw.Type === 'normal' ? EnsureCompletion(yield* GetValue(raw.Value)) : raw;
      } finally {
        EndFragmentEvaluation();
        popTypeParameterFrame();
        context.LexicalEnvironment = outer;
      }
      // #sec-evaluatetotypeobject: an abrupt completion makes the result
      // ~empty~, and ~empty~ in type position "is a type error" - an Early Error
      // by #sec-type-errors. This arm used to `continue`, discarding the
      // completion and the judgment with it. The generic-default arm above
      // already does exactly what this now does, budget check included.
      if (evaluated.Type !== 'normal') {
        if (IsBudgetExhausted()) break;
        return CreateTypeDiagnostic('rt-default-evaluation', check.initializer ?? root, 'pre-evaluation', 'a default could not be evaluated: $1', Value(evaluated.Value === undefined ? 'undefined' : inspect(evaluated.Value)));
      }
      if (evaluated.Value === undefined) continue;
      value = evaluated.Value;
    }
    if (value === undefined) continue;
    const exact = check.value === undefined && check.initializer
      ? EvaluatedDefaultValue(check.initializer, check.type)
      : IntegerDefaultValue(check.initializer, check.type);
    const converted = exact === null ? undefined : EnsureCompletion(yield* CheckedConvertValue(exact ?? value, check.type));
    if (converted?.Type !== 'normal') {
      if (IsBudgetExhausted()) break;
      return CreateTypeDiagnostic('rt-default-conversion', check.initializer ?? root, 'pre-evaluation', 'a default is not convertible to $1', Value(displayType(check.type)));
    }
  }
  const availableDeclarations = new Set<ParseNode>(items.flatMap((item) => {
    const declaration = item.type === 'ExportDeclaration' ? item.HoistableDeclaration : item;
    return declaration?.type === 'FunctionDeclaration' || declaration?.type === 'ImportDeclaration' ? [declaration] : [];
  }));
  // #sec-check-insertion: a clause reads a constant as the value its position
  // holds, which is the constant converted to the type of the position. One
  // that does not convert is refused as a value of that type.
  const asHeld = function* asHeld(constant: Value, type: TypeRecord | undefined): PlainEvaluator<Value> {
    if (!type) return constant;
    const converted = EnsureCompletion(yield* CheckedConvertValue(constant, type));
    return converted.Type === 'normal' ? converted.Value : constant;
  };
  /**
   * #sec-iscompiletimeevaluable: the value of a constant, or undefined where
   * something that it names cannot be read yet. It is evaluated as the program
   * evaluates it, in a scope of what its names hold. Each other name that it
   * reads is an enumeration's, in the source text that writes the constant.
   */
  const constantValue = function* constantValue(constant: TypeRecord, own: EnvironmentRecord, module: AbstractModuleRecord | undefined, copy?: ParseNode): PlainEvaluator<Value | undefined> {
    const { Source, Names, HeldAs, EvaluatedSource } = constant as TypeRecord & EvaluatedConstant;
    const raw = (constant as { Value: unknown }).Value;
    const source = copy ?? Source;
    let value = EvaluatedSource ? undefined : raw instanceof Value ? raw : Value(raw as string | number | boolean | bigint);
    if (source) {
      let text = source;
      while (text.parent) text = text.parent;
      const environment = text === root || text.type !== 'Module' ? own
        : module && 'ECMAScriptCode' in module && module.ECMAScriptCode === text ? module.Environment : undefined;
      if (!environment || LexicalFreeReferences(source).some((reference) => {
        const binding = Names?.has(reference.name) ? undefined : ResolveBindingDeclaration(reference, reference.name);
        return binding && !(binding.node.type === 'EnumDeclaration' && preEvaluatedTypeDeclarations.has(binding.node));
      })) return value;
      const context = surroundingAgent.runningExecutionContext;
      const outer = context.LexicalEnvironment;
      const scope = new DeclarativeEnvironmentRecord(environment);
      for (const [name, held] of Names ?? []) {
        const each = Q(yield* constantValue(held, own, module));
        if (each === undefined) return value;
        X(scope.CreateImmutableBinding(Value(name), Value.true));
        X(scope.InitializeBinding(Value(name), each));
      }
      context.LexicalEnvironment = scope;
      const reference = EnsureCompletion(yield* Evaluate(source as never));
      const built = reference.Type === 'normal' ? EnsureCompletion(yield* GetValue(reference.Value as never)) : reference;
      context.LexicalEnvironment = outer;
      if (built.Type === 'normal') value = built.Value as Value;
    }
    if (value === undefined || !HeldAs) return value;
    const held = EnsureCompletion(yield* CheckedConvertValue(value, HeldAs));
    return held.Type === 'normal' ? held.Value : undefined;
  };
  // #sec-type-errors: the clauses a constant decides are evaluated once the
  // enumerations of this source text have been processed, so that a clause
  // or a constant that names an enumerator can read it.
  const decideWhereChecks = function* decideWhereChecks(): PlainEvaluator {
    /** Fails where a clause of a check does, and otherwise answers whether each of them could be decided. */
    const decide = function* decide(check: GenericWhereCheck): PlainEvaluator<boolean> {
      let decided = true;
      const sourceContext = surroundingAgent.runningExecutionContext;
      const callerEnvironment = sourceContext.LexicalEnvironment;
      if (check.sourceModule) {
        if (!check.sourceModule.Environment) return false;
        sourceContext.LexicalEnvironment = check.sourceModule.Environment;
      }
      const endRequiredInputs = check.sourceModule ? RequireModuleInputs() : () => {};
      try {
        // The method's own parameters shadow its class's of the same name, and
        // each name is bound once.
        const parameters = check.closed ? [] : [...new Map([...(check.outerParameters ?? []), ...(check.declaration.TypeParameters?.TypeParameterList ?? [])]
          .map((parameter) => [parameter.BindingIdentifier.name, parameter] as const)).values()]
          // A constant argument or return can decide a clause without closing
          // every method parameter. Bind only the inputs this check established,
          // and leave a clause that reads one bound to an enclosing parameter to
          // the specialization that binds it.
          .filter((parameter) => {
            const bound = check.bindings.get(parameter.BindingIdentifier.name);
            return bound && !mentionsTypeParameter(bound);
          });
        const frame = new Map<string, TypeRecord>();
        for (const parameter of parameters) {
          const name = parameter.BindingIdentifier.name;
          // Use the ordinary binder's value domains for functions and aliases.
          // A checking-time number and its runtime uint32 value must not form
          // different verification keys for the same bound parameter.
          Q(yield* BindTypeParameterTyped(frame, name, check.bindings.get(name)!, parameter));
        }
        // A value parameter bound to a literal argument (round 5, Gap 1) is as
        // available to the predicate as a bound generic parameter.
        const available = new Set([...frame.keys(), ...(check.values?.keys() ?? [])]);
        for (const clause of check.clauses) {
          const predicate = clause.RefinementPredicate;
          if (GenericWhereVerified(clause, frame)) continue;
          if (FirstNonEvaluableForm(predicate)) {
            decided = false;
            continue;
          }
          // Free names must denote available source bindings, never a same-spelled
          // outer value in place of an uninstantiated nested declaration.
          const admitted = new Set(available);
          const references = LexicalFreeReferences(predicate);
          for (const reference of references) {
            if (admitted.has(reference.name)) continue;
            const binding = ResolveBindingDeclaration(reference, reference.name);
            if ((!binding && (builtinTypeRecord(reference.name) || FRAGMENT_FLOOR.includes(reference.name) || ERROR_CONSTRUCTORS.includes(reference.name)))
              || (check.sourceModule && isModuleBinding(reference))
              || ((binding?.kind === 'function' || binding?.kind === 'import') && availableDeclarations.has(binding.node))
                // An enumeration this pass has processed is an input it can read.
                || ((binding?.node as { type?: string } | undefined)?.type === 'EnumDeclaration' && preEvaluatedTypeDeclarations.has(binding!.node))) admitted.add(reference.name);
          }
          if (references.some((reference) => !admitted.has(reference.name)
            || (frame.has(reference.name) && whereInputNeedsRuntimeValue(frame.get(reference.name)!)))) {
            decided = false;
            continue;
          }
          // Inspect transitive lexical captures before calling helpers. A caught
          // premature TDZ read is no more evidence than an uncaught one. Imported
          // inputs retain the module boundary's required-failure rule.
          let importedInputs = false;
          if (TypeExpressionEvaluabilityViolation(predicate, Value.undefined, (binding, reference) => {
            if (check.values?.has(reference.name) && binding.kind === 'parameter') return false;
            let source: ParseNode = reference;
            while (source.parent) source = source.parent;
            if (ResolveBindingDeclaration(reference, reference.name)?.kind === 'import') {
              importedInputs = true;
              return false;
            }
            // A class parameter a method clause reads is available when the
            // receiver's class arguments bound it (round 5, Q7).
            if (binding.kind === 'type-parameter') return !(binding.node === check.declaration
              || (check.outerParameters?.some((parameter) => parameter.BindingIdentifier.name === reference.name) ?? false)) || !frame.has(reference.name);
            // A local clause may reach a foreign module through a helper. Its
            // module-level captures are required inputs too, even though the
            // clause itself has no foreign sourceModule. Evaluate the real read
            // so module initialization order and sticky input failure govern it.
            if ((check.sourceModule || source !== root) && isModuleBinding(reference)) return false;
            if (source !== root) return true;
            if (binding.kind === 'function') return !availableDeclarations.has(binding.node);
            if (binding.kind === 'type') return !preEvaluatedTypeDeclarations.has(binding.node);
            // An enumeration the pass has processed is readable, as an alias is.
            if ((binding.node as { type?: string } | undefined)?.type === 'EnumDeclaration') return !preEvaluatedTypeDeclarations.has(binding.node);
            return true;
          }, check.sourceModule)) {
            decided = false;
            continue;
          }
          if (check.sourceModule && (check.values || check.returnValue) && ReachesCapturedObject(predicate, check.sourceModule.Environment!)) {
            decided = false;
            continue;
          }
          // Runtime subjects and writes require their evaluation-time environment.
          const missingRuntimeSubject = (node: ParseNode): boolean => {
            if (node.type === 'SuperProperty') return true; // A receiver alone cannot supply the method's home.
            if (node.type === 'ThisExpression') return !check.thisConstant;
            if (node.type === 'ContractReturn') return !check.returnValue;
            if ((node.type === 'AssignmentExpression' || node.type === 'UpdateExpression' || (node.type === 'UnaryExpression' && node.operator === 'delete'))
              && !check.returnValue && !check.thisConstant) return true;
            return Object.entries(node).some(([key, child]) => {
              if (['parent', 'location', 'sourceText'].includes(key)) return false;
              return Array.isArray(child) ? child.some((part) => part && typeof part === 'object' && 'type' in part && missingRuntimeSubject(part))
                : child && typeof child === 'object' && 'type' in child && missingRuntimeSubject(child as ParseNode);
            });
          };
          if (missingRuntimeSubject(predicate)) {
            decided = false;
            continue;
          }
          const context = surroundingAgent.runningExecutionContext;
          const outer = context.LexicalEnvironment;
          const scope = new DeclarativeEnvironmentRecord(outer);
          for (const parameter of parameters) {
            const name = parameter.BindingIdentifier.name;
            const bound = frame.get(name)!;
            let value: Value;
            if (parameter.IsValueParameter && bound.Kind === 'literal') {
              value = bound.Value;
            } else if (parameter.IsValueParameter && bound.Kind === 'tuple') {
              value = Q(yield* ValuePackView(bound));
            } else {
              value = GetTypeObject(bound);
            }
            typeParameterBindingScopes.add(scope);
            X(scope.CreateImmutableBinding(Value(name), Value.true));
            X(scope.InitializeBinding(Value(name), value));
          }
          // A constant that cannot be read yet gives no verdict.
          let undecided = false;
          for (const [name, constant] of check.values ?? []) {
            // #sec-generic-where: a constant argument is the value the call
            // binds, built at its parameter's type as the call builds it.
            const value = Q(yield* constantValue(constant, callerEnvironment, check.sourceModule, check.sources?.get(name)));
            if (value === undefined) {
              undecided = true;
              break;
            }
            const held = Q(yield* asHeld(value, check.valueTypes?.get(name)));
            X(scope.CreateImmutableBinding(Value(name), Value.true));
            X(scope.InitializeBinding(Value(name), held));
          }
          let returned: Value | undefined;
          if (check.returnValue && !undecided) {
            returned = Q(yield* constantValue(check.returnValue, callerEnvironment, check.sourceModule));
            if (returned === undefined) undecided = true;
            else returned = Q(yield* asHeld(returned, check.returnType));
          }
          let self: Value | undefined = Value.undefined;
          if (check.thisConstant && !undecided) {
            self = Q(yield* constantValue(check.thisConstant, callerEnvironment, check.sourceModule));
            if (self === undefined) undecided = true;
            else self = Q(yield* asHeld(self, check.thisType));
          }
          if (undecided) {
            decided = false;
            continue;
          }
          context.LexicalEnvironment = scope;
          pushTypeParameterFrame(frame);
          // An imported helper can read this consumer again through a cycle.
          // That is a required imported input even when the binding's owning
          // environment is the checking scope's home. A catch cannot certify it.
          const endPredicateInputs = importedInputs ? RequireModuleInputs() : () => {};
          BeginFragmentEvaluation();
          let result;
          try {
            if (check.returnValue) PushContractReturn(returned!);
            try {
              result = EnsureCompletion(yield* EvaluateRefinementPredicate(predicate, self!));
            } finally {
              if (check.returnValue) PopContractReturn();
            }
            result = RequiredModuleInputFailure() ?? result;
          } finally {
            EndFragmentEvaluation();
            endPredicateInputs();
            popTypeParameterFrame();
            context.LexicalEnvironment = outer;
          }
          if (result.Type === 'throw') {
            if (IsBudgetExhausted()) return result;
            // An application of the same arguments reports the evaluation; the
            // specialization's declaration is given no verdict by it, and
            // neither is an application that has not all of them.
            if (check.unreachableSpecialization || check.open) {
              decided = false;
              continue;
            }
            return CreateTypeDiagnostic('rt-type-evaluation', clause, 'pre-evaluation',
              'a $1 clause could not be evaluated: $2', Value('where'), inspect(result.Value));
          }
          // #sec-generic-where: a closed clause is evaluated at its declaration. A
          // false one leaves the declaration unusable; a true one is a static
          // assertion about the declarations it reads, and stands.
          if (check.closed && !result.Value) {
            return CreateTypeDiagnostic('rt-impossible-test', clause, 'pre-evaluation',
              'this $1 clause does not depend on what it constrains and is always false, so nothing can satisfy it', Value('where'));
          }
          // #sec-specialization-lists: the primary binds first, so a list its
          // clause rejects reaches no application.
          if (check.unreachableSpecialization && !result.Value) {
            return CreateTypeDiagnostic('rt-specialization-contract', check.unreachableSpecialization.node as never, 'pre-evaluation', '$1',
              Value(`\`${check.unreachableSpecialization.label}\` fixes arguments that \`${(clause as { sourceText?: string }).sourceText ?? 'a where clause'}\` of the primary declaration rejects, so no application can select this specialization`));
          }
          // #sec-generic-where: a default its own clause rejects can never be taken.
          if (check.unreachableDefault && !result.Value) {
            return CreateTypeDiagnostic('rt-unreachable-default', clause, 'pre-evaluation', 'the default of $2 can never be taken: this $1 clause rejects it',
              Value('where'), Value(check.unreachableDefault.join(', ')));
          }
          if (check.appliedBy && !result.Value) {
            return CreateTypeDiagnostic('rt-where-unsatisfied', { owner: check.appliedBy, site: check.appliedBy, origin: clause }, 'pre-evaluation',
              'a $1 clause of $2, which this application applies, is not satisfied: $3', Value('where'),
              Value((check.declaration as { BindingIdentifier?: { name?: string } | null }).BindingIdentifier?.name ?? 'the declaration'), Value((clause as { sourceText?: string }).sourceText ?? 'the clause'));
          }
          if (!result.Value) {
            return check.values
              ? CreateTypeDiagnostic('rt-where-unsatisfied', check.calledBy ? { owner: check.calledBy, site: check.calledBy, origin: clause } : clause, 'pre-evaluation', 'a $1 clause is not satisfied by this call: $2', Value('where'), Value((clause as { sourceText?: string }).sourceText ?? 'the clause'))
              : check.returnValue
                ? CreateTypeDiagnostic('rt-return-contract', clause, 'pre-evaluation', 'a result contract is not satisfied by this return: $1', Value((clause as { sourceText?: string }).sourceText ?? 'the clause'))
              : check.missingDefault
                ? CreateTypeDiagnostic('rt-missing-default', clause, 'pre-evaluation', '$1 has no default value, so a declaration of it needs an initializer: the default of its base fails $2',
                  Value(check.targetName ?? 'the refined type'), Value((clause as { sourceText?: string }).sourceText ?? 'its predicate'))
              : check.thisConstant
                ? CreateTypeDiagnostic('rt-assignability', check.thisLiteral ? { owner: check.thisLiteral, site: check.thisLiteral, origin: clause } : clause, 'pre-evaluation', 'this value is not a $1: it fails the refinement $2', Value(check.targetName ?? 'refined type'), Value((clause as { sourceText?: string }).sourceText ?? 'the clause'))
              : CreateTypeDiagnostic('rt-where-unsatisfied', clause, 'pre-evaluation', 'a $1 clause is not satisfied by this application', Value('where'));
          }
          // The memo answers for every later use of the clause under this frame,
          // so only a verdict that holds for every use may enter it: a
          // specialization's bindings or a closed clause. A verdict for one
          // call's arguments, one return or one literal source, or for a
          // default, says nothing about the next one.
          if (!check.values && !check.returnValue && !check.thisConstant && !check.unreachableDefault) MarkGenericWhereVerified(clause, frame);
        }
      } finally {
        sourceContext.LexicalEnvironment = callerEnvironment;
        endRequiredInputs();
      }
      return decided;
    };
    for (const check of GenericWhereChecksOf(root)) {
      if (check.anyOf) {
        // A constant that a union takes is a value of one alternative of it.
        let refused = true;
        for (const alternative of check.anyOf) {
          let holds = true;
          for (const each of alternative) {
            const verdict = EnsureCompletion(yield* decide(each));
            if (IsBudgetExhausted()) return verdict.Type === 'normal' ? undefined : verdict;
            if (verdict.Type !== 'normal') holds = false;
          }
          if (holds) refused = false;
        }
        const constant = check.anyOf[0]?.[0]?.thisLiteral;
        if (refused) {
          return CreateTypeDiagnostic('rt-assignability', constant ? { owner: constant, site: constant } : check.declaration, 'pre-evaluation',
            'this value is of no alternative of $1: it fails the refinement of each that could take it', Value(check.targetName ?? 'the union'));
        }
        continue;
      }
      // #sec-generic-where: a member that its own clauses keep any caller from
      // owes nothing for its signature, and one they do not decide here leaves
      // it to the specialization.
      let owed = true;
      for (const guard of check.guards ?? []) {
        const verdict = EnsureCompletion(yield* decide(guard));
        if (IsBudgetExhausted()) return verdict.Type === 'normal' ? undefined : verdict;
        owed &&= verdict.Type === 'normal' && verdict.Value;
      }
      if (owed) Q(yield* decide(check));
    }
    return undefined;
  };
  // The unclaimed-key error, adjudicated HERE and not in the walk: claims
  // register when a MetaDeclaration evaluates, and the loop above has just
  // pre-evaluated this source text's own, so a parameterization written above
  // its meta type is legal while a key claimed nowhere in the agent is the
  // clause's type error, named at the parameterization that writes it.
  // Adjudicated BEFORE the pairwise judgment below, so a deferred pair riding
  // only on unclaimed keys is rejected earlier and for the right reason, which
  // closes the vacuous-admit case.
  const pendingClaimants = new Map<string | SymbolValue, ParseNode.MetaDeclaration>();
  for (const [declaration, keys] of SourceMetaClaimKeysOf(root)) {
    if (!pendingMetaDeclarations.has(declaration)) continue;
    for (const key of keys) {
      const prior = pendingClaimants.get(key);
      if (prior !== undefined && prior !== declaration) {
        return CreateTypeDiagnostic('rt-meta-declaration', declaration, 'pre-evaluation',
          '$1 is already claimed by another meta type', propertyKeyValue(key));
      }
      pendingClaimants.set(key, declaration);
    }
  }
  for (const check of TakeUnclaimedKeyChecks(root)) {
    if (HasMetaHooks(GetTypeObject(check.base) as unknown as object)) {
      // The base-form waiver: a meta
      // registered against the BASE receives the whole metadata, so it speaks
      // for every key of a parameterization of that base, and the brand and
      // where-shaped programs of the base-form route stay legal. The route
      // and its waiver are one engine affordance, pinned together.
      continue;
    }
    for (const key of check.keys) {
      if (MetaTypeClaiming(key) === undefined) {
        // A same-source Symbol initializer can be unavailable while its
        // declaration-bound key already establishes a pending owner's shape.
        // This evidence neither publishes hooks nor skips runtime admission.
        if (pendingClaimants.has(key)) continue;
        return CreateTypeDiagnostic('rt-unclaimed-metadata', check.node, 'pre-evaluation', '$1 is not claimed by any meta type, in $2', propertyKeyValue(key), Value(check.display));
      }
    }
  }
  // #sec-narrowing-flow: resolve the actual incoming edges, including false
  // branches and alternative joins, rather than assuming a lexical parent's
  // true result. Inputs for different bindings remain independent.
  const resolutions = new Map<object, NarrowingResolution>();
  const requests = TakeNarrowingRequests(root);
  const byKey = new Map(requests.map((request) => [request.key, request]));
  const resolving = new Set<object>();
  function* resolveNarrowing(request: NarrowingRequest): PlainEvaluator<NarrowingResolution> {
    const known = resolutions.get(request.key);
    if (known) return known;
    // A repeated query must not turn a provisional dependency into recursion.
    if (resolving.has(request.key)) return { whenTrue: request.subject, whenFalse: request.subject };
    resolving.add(request.key);
    const sources: TypeRecord[] = [];
    for (const input of request.inputs) {
      if ('type' in input) sources.push(input.type);
      else {
        const prior = byKey.get(input.key);
        const resolved = prior ? Q(yield* resolveNarrowing(prior)) : undefined;
        sources.push(resolved ? resolved[input.branch] : request.subject);
      }
    }
    const from = CanonicalizeType({ Kind: 'union', Members: sources.length ? sources : [request.subject] });
    const whenTrue = Q(yield* NarrowedMetadata(from, request.operator, request.constant));
    const negated = NEGATED_COMPARISON[request.operator] ?? request.operator;
    const whenFalse = Q(yield* NarrowedMetadata(from, negated, request.constant));
    const result = { whenTrue, whenFalse };
    resolving.delete(request.key);
    resolutions.set(request.key, result);
    return result;
  }
  for (const request of requests) {
    const completion = EnsureCompletion(yield* resolveNarrowing(request));
    const resolved = Q(completion);
    resolutions.set(request.key, resolved);
  }
  SetNarrowingResolutions(root, resolutions);
  // The SECOND walk. The first ran without any narrowing, so it both
  // over-reports (an un-narrowed binding failing an assignment narrowing would
  // admit) and under-reports (a diagnostic that needs the narrowed type). This
  // walk has strictly more information, so its errors are the answer - and it
  // reports by THROWING, because that is how this pass speaks, where the first
  // walk's errors joined the early error list.
  //
  // Only when something was recorded: a program that never compares a
  // bounded value must pay none of this, and must keep reporting at parse time.
  // ... or when this source text declared a call-form alias that has only just
  // become resolvable: the first walk read it as ~any~, and this one reads what
  // it denotes. Gated on that rather than run always, so a text with no such
  // alias pays nothing - the same discipline the narrowing gate applies.
  let obligations = DeferredTypeChecksOf(root);
  // Closed enums supply values needed by later type expressions, notably
  // `keyof Reflect.typeOf(E)`. Run only declarations whose initializer reads
  // are available here; class instances and ordinary value bindings are still
  // initialized in body order. Their statically known contributions were
  // checked by the ordinary walk, including uncalled sequential functions.
  if ((items ?? []).some((item) => item.type === 'EnumDeclaration')) {
    // The annex's floor, named once. This was a THIRD inline copy of it, and
    // like the obligation path's it had drifted: it omitted `JSON`, `Map` and
    // `Set`, so `enum E: object { A = JSON } enum F: object { B = JSON }` was
    // skipped here and its collision reported only when the declaration ran,
    // while the same program written with `Math` was refused before it.
    const available = new Set<string>(FRAGMENT_FLOOR);
    const typeNames = (node: ParseNode | readonly ParseNode[]): void => {
      if (Array.isArray(node)) {
        node.forEach(typeNames);
        return;
      }
      const n = node as ParseNode;
      if (n.type === 'TypeReference') {
        const name = n.TypeName.IdentifierReference.name;
        if (builtinTypeRecord(name)) {
          available.add(name);
        }
      }
      for (const key of Object.keys(n)) {
        if (['parent', 'location', 'sourceText'].includes(key)) continue;
        const child = (n as unknown as Record<string, unknown>)[key];
        if (Array.isArray(child) || (child && typeof child === 'object' && 'type' in child)) typeNames(child as ParseNode);
      }
    };
    typeNames(items ?? []);
    for (const item of items ?? []) {
      // An enumerator declared EARLIER is available to a later initializer, so
      // the set grows as the list is walked. #sec-enums already sequences these
      // - a later enumerator takes `operator++` of "the previous enumerator's
      // value" - and naming them is the same dependency written down.
      //
      // Without this, `enum E: uint8 { A = 1, B = A + 1 }` had a free reference
      // at `A`, which made the pass SKIP the enum and leave it to the run time,
      // where the name resolved to nothing. An initializer naming its own
      // enumerator or a later one still counts as free, so those stay refused.
      const enumScope = new Set(available);
      const freeInitializer = item.type === 'EnumDeclaration' && item.EnumMemberList.some((member) => {
        const free = member.Initializer
          && (FirstNonEvaluableValue(member.Initializer) || FirstFreeReference(member.Initializer, enumScope));
        enumScope.add(member.IdentifierName.name);
        return free;
      });
      if (item.type !== 'EnumDeclaration' || item.Decorators?.length || item.EnumMemberList.some((member) => member.Decorators?.length)
        || freeInitializer) {
        continue;
      }
      const underlying = item.TypeAnnotation ? EnsureCompletion(yield* TypeNodeToTypeRecord(item.TypeAnnotation.Type)) : undefined;
      if (underlying && (underlying.Type !== 'normal' || defaultNeedsEvaluatedClass(underlying.Value))) {
        continue;
      }
      BeginFragmentEvaluation();
      try {
        const attempt = EnsureCompletion(yield* Evaluate_RuntimeTypesBindingDeclaration(item));
        if (attempt.Type !== 'normal') {
          // The ORIGINATING error is carried, rather than replaced by this
          // one's summary. The declaration is refused for a reason the
          // evaluation already stated precisely - `"B" is already an enumerator
          // of "E"`, a duplicate enumerator name, a first enumerator with no
          // initializer under a non-numeric underlying type - and all of them
          // arrived as the same sentence, which named the enum's shape and not
          // the mistake. The object-member default path states the principle:
          // "WHY it was not evaluable is the useful half of the diagnostic".
          return CreateTypeDiagnostic('rt-enum-initializer', item, 'pre-evaluation', 'a closed enum initializer does not satisfy its declaration: $1', Value(inspect(attempt.Value)));
        }
        preEvaluatedTypeDeclarations.add(item);
        const value = Q(yield* surroundingAgent.runningExecutionContext.LexicalEnvironment.GetBindingValue(Value(item.BindingIdentifier.name), Value.true));
        const record = (value as unknown as { TypeRecord: TypeRecord }).TypeRecord;
        if (record?.Kind === 'nominal' && record.EnumMembers) SetEvaluatedEnum(item, record, record.EnumMembers);
      } finally {
        EndFragmentEvaluation();
      }
    }
  }
  {
    const refused = yield* decideWhereChecks();
    if (refused !== undefined) return refused;
  }
  // A completed result can close the captures of a containing operation.
  // Drain those dependencies before checking crossings, in the same budget.
  // A recheck synthesizes the type nodes of a metadata application afresh, so
  // an obligation keyed by its node came back as a new key each pass and the
  // loop never settled (meta-declarations' construction programs ran until
  // killed). Such a node is keyed by the source application it stands for.
  const synthesizedKeys = new Map<string, object>();
  const structuralText = (node: unknown): string => JSON.stringify(node, (field, value) => (
    field === 'parent' || field === 'location' || field === 'strict' ? undefined : value));
  const obligationKey = (o: { computedAt?: { site: object } | undefined, node: object }): object => {
    if (o.computedAt?.site) return o.computedAt.site;
    if ((o.node as { location?: unknown }).location) return o.node;
    const text = structuralText(o.node);
    let key = synthesizedKeys.get(text);
    if (!key) {
      key = {};
      synthesizedKeys.set(text, key);
    }
    return key;
  };
  const completed = new Set<object>();
  for (;;) {
    if (IsBudgetExhausted()) return undefined;
    const before = completed.size;
    for (const obligation of obligations) {
      const key = obligationKey(obligation);
      if (completed.has(key)) continue;
      const context = surroundingAgent.runningExecutionContext;
      const outer = context.LexicalEnvironment;
      if (obligation.operatorContext) {
        const bindings = new Map<string, TypeRecord>();
        for (const [name, value] of obligation.computedAt?.bindings ?? []) {
          bindings.set(name, typeof value === 'number'
            ? markValueParameterBinding({ Kind: 'literal', Value: Value(value), Base: builtinTypeRecord('number', []) } as TypeRecord)
            : value.Kind === 'object' ? markValueParameterBinding(value) : value);
        }
        BeginFragmentEvaluation();
        let result;
        try {
          result = EnsureCompletion(yield* TypeNodeToTypeRecordInContext(obligation.node, obligation.operatorContext, bindings));
        } finally {
          EndFragmentEvaluation();
        }
        if (result.Type !== 'normal') return CreateTypeDiagnostic('rt-type-evaluation', obligation.node, 'pre-evaluation',
          'a registered operator result could not be evaluated to a type: $1', Value(inspect(result.Value)));
        SetEvaluatedTypeNode(obligation.computedAt!.site, result.Value);
        completed.add(key);
        continue;
      }
      if (obligation.requiredInterface) {
        const { module, name } = obligation.requiredInterface;
        // A local class argument can postpone application formation, but cannot
        // make an imported interface's required binding read disappear. Resolve
        // the original producer binding; never initialize it from its shape.
        const imported = module.Environment
          ? EnsureCompletion(yield* module.Environment.GetBindingValue(Value(name), Value.true))
          : EnsureCompletion(Throw.ReferenceError('$1 is not defined', Value(name)));
        if (imported.Type !== 'normal') return CreateTypeDiagnostic('rt-type-evaluation', obligation.node, 'pre-evaluation',
          'a required imported interface is unavailable: $1', Value(inspect(imported.Value)));
      }
      const prepared = EnsureCompletion(yield* prepareDeferredTypeEnvironment(obligation));
      if (prepared.Type !== 'normal') {
        return CreateTypeDiagnostic('rt-type-evaluation', obligation.node, 'pre-evaluation', 'a closed type annotation could not be evaluated to a type: $1', Value(inspect(prepared.Value)));
      }
      if (!prepared.Value) continue;
      const scope = prepared.Value;
      // A computed operator result's captures are bound in a type-parameter
      // frame around its evaluation, as dispatch binds them: a count as a
      // literal value parameter, which a type position - `vector.<..., N>` -
      // reads as the count and an expression as the number; a metadata portion
      // as an object value parameter, which a builder reads as its metadata
      // object. Ordinary storage bindings would lose that distinction, so
      // retain the selected captures in a private parameter environment.
      const computedFrame = new Map<string, TypeRecord>();
      for (const [name, bound] of obligation.computedAt?.bindings ?? []) {
        computedFrame.set(name, typeof bound === 'number'
          ? markValueParameterBinding({ Kind: 'literal', Value: Value(bound), Base: builtinTypeRecord('number', []) } as unknown as TypeRecord)
          : bound.Kind === 'object' ? markValueParameterBinding(bound) : bound);
      }
      context.LexicalEnvironment = obligation.computedAt
        ? NewTypeParameterEnvironment(scope, obligation.computedAt.parameters, computedFrame) : scope;
      try {
        BeginFragmentEvaluation();
        if (obligation.trial) {
          // #sec-trial-specialization, run here over the arguments' Static Types
          // with the run time's own trial, ceiling and messages: a trial that
          // binds none, several, or more than the ceiling allows is a type error
          // asking for explicit arguments.
          const declaration = obligation.trial.declaration as unknown as {
            TypeParameters: { TypeParameterList: readonly ParseNode.TypeParameter[] }, FormalParameters: readonly ParseNode[],
          };
          let trialed;
          try {
            trialed = EnsureCompletion(yield* InferGenericBindingsFrom(
              declaration.TypeParameters.TypeParameterList, declaration.FormalParameters, staticArguments(obligation.trial.argumentTypes),
            ));
          } finally {
            EndFragmentEvaluation();
          }
          if (trialed.Type !== 'normal') {
            const thrown = trialed.Value;
            const message = thrown instanceof ObjectValue
              ? EnsureCompletion(yield* Get(thrown, Value('message')))
              : undefined;
            const raw = message && message.Type === 'normal' && message.Value instanceof JSStringValue
              ? message.Value.stringValue() : inspect(thrown);
            // The run time's message is itself a quoted value; quote it once.
            const text = raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
            return CreateTypeDiagnostic('rt-specialization', obligation.node, 'pre-evaluation', 'the call cannot be specialized: $1', Value(text));
          }
          completed.add(key);
          continue;
        }
        let result;
        if (computedFrame.size > 0) {
          pushTypeParameterFrame(computedFrame);
        }
        try {
          const parameter = obligation.argumentParameter;
          if (parameter === 'unassigned') result = EnsureCompletion(yield* ResolveWrittenTypeArgument(obligation.node, undefined,
            (value) => SetComputedArgumentKind(obligation.node, value)));
          else if (parameter) result = EnsureCompletion(yield* ResolveWrittenTypeArgument(obligation.node, parameter));
          else result = EnsureCompletion(yield* TypeNodeToTypeRecord((MetadataApplicationOf(obligation.node) ?? obligation.node) as typeof obligation.node));
        } finally {
          if (computedFrame.size > 0) {
            popTypeParameterFrame();
          }
          EndFragmentEvaluation();
        }
        if (result.Type !== 'normal') {
          return CreateTypeDiagnostic('rt-type-evaluation', obligation.node, 'pre-evaluation', 'a closed type annotation could not be evaluated to a type: $1', Value(inspect(result.Value)));
        }
        SetEvaluatedTypeNode(key, result.Value);
        completed.add(key);
      } finally {
        context.LexicalEnvironment = outer;
      }
    }
    if (requests.length > 0 || computedAliasResolved || HasDeferredGuardChecks(root) || obligations.length > 0
        || keys?.size || HasDeferredStructuralKeys(root)) {
      Q(recheckAfterTypeEvaluation(root));
    }
    const pending = DeferredTypeChecksOf(root).filter((o) => !completed.has(obligationKey(o)));
    const attempted = new Set(obligations.map(obligationKey));
    if (pending.length === 0 || (completed.size === before && pending.every((o) => attempted.has(obligationKey(o))))) break;
    obligations = pending;
  }
  let recordedAMeet = false;
  // #table-meta-hooks `meet`: what two constraints have in common, or a PROOF
  // that nothing does.
  //
  // The three answers are distinguished on purpose. A constraint is the meet; a
  // *null* says nothing satisfies both, and is reported here; anything else -
  // including a meta type that declares no `meet` at all - means the meta type
  // DECLINES to say, and the intersection stands as it does today. A regular
  // expression cannot generally decide whether two patterns share a string, and
  // a hook forced to choose between a meet and an emptiness would have to answer
  // one of them wrongly.
  //
  // Every governing meta type is asked, and one empty conjunct empties the
  // whole: a value satisfies a parameterized type when it satisfies EVERY
  // governing meta type's constraint, so nothing satisfying `Dimensions` means
  // nothing at all, whatever the bounds agree about.
  for (const pair of TakeDeferredMeetChecks(root)) {
    const a = pair.left.Metadata;
    const b = pair.right.Metadata;
    const governing = new Set<object>([...GoverningMetaTypes(a).types, ...GoverningMetaTypes(b).types]);
    for (const metaType of governing) {
      if (!MetaTypeGoverns(a, metaType, pair.left.Base) && !MetaTypeGoverns(b, metaType, pair.right.Base)) {
        continue;
      }
      const met = Q(yield* ApplyMetaHook(metaType, 'meet', [
        MetadataPortion(a, metaType),
        MetadataPortion(b, metaType),
      ], pair.left.Base));
      if (met !== undefined && met !== Value.null && met !== Value.undefined) {
        // A CONSTRAINT: the pair reduces to it. Recorded for CanonicalizeType,
        // which is synchronous and cannot call the hook that produced this.
        const snapshot = EnsureCompletion(yield* SnapshotMetadataValue(met as Value, true));
        if (snapshot.Type === 'normal') {
          SetMetResolution(pair.left, pair.right, {
            Kind: 'parameterized', Base: pair.left.Base, Metadata: snapshot.Value as unknown as Value,
          } as unknown as TypeRecord, metaType);
          recordedAMeet = true;
        }
      }
      if (met === Value.null) {
        // Named where the pair was written at a member, as the synchronous
        // member rule names it: a reader given two constraints still has to find
        // which of the arms' members they came from.
        if (pair.narrowing !== undefined) {
          SetMetResolution(pair.left, pair.right, neverType, metaType);
          recordedAMeet = true;
          if (!TypeDiagnosticApplies('rt-impossible-test', pair.node)) continue;
          return CreateTypeDiagnostic('rt-impossible-test', pair.node, 'pre-evaluation', pair.negated
            ? 'the $1 test can never fail, so the branch it guards is dead code'
            : 'the $1 test can never succeed, so the branch it guards is dead code', Value(pair.narrowing));
        }
        if (pair.member !== undefined) {
          return CreateTypeDiagnostic('rt-empty-intersection', pair.node, 'pre-evaluation', 'no value is of both $1 and $2 at member $3, so their intersection is never', Value(displayType(pair.left)), Value(displayType(pair.right)), Value(pair.member));
        }
        return CreateTypeDiagnostic('rt-empty-intersection', pair.node, 'pre-evaluation', 'no value is of both $1 and $2, so their intersection is never', Value(displayType(pair.left)), Value(displayType(pair.right)));
      }
    }
  }
  // Aliases rebuilt now that the meets are known. The loop far above built them
  // before any `meta` had registered a `meet`, which is an ordering the pass
  // cannot avoid - a meta names its constraint shape, so aliases come first.
  // Only where a meet was recorded, so a text with no metadata intersection
  // rebuilds nothing.
  if (recordedAMeet) {
    for (const item of items ?? []) {
      if (item.type === 'TypeAliasDeclaration' || item.type === 'InterfaceDeclaration') {
        EnsureCompletion(yield* Evaluate_RuntimeTypesBindingDeclaration(item, true));
      }
    }
  }
  // #sec-primitive-operator-blocks: a crossing into a parameterization is
  // decided by running it - a cast supplies what the value lacks, and the meta
  // types judge what it carries. Where the source is a literal the value is
  // known, so the crossing is run here rather than left to the binding.
  for (const crossing of TakeDeferredCrossingChecks(root)) {
    // An INTERSECTION target is decided against what it reduces to: after the
    // meets above, `CanonicalizeType` gives the meet, one parameterization, and the
    // rule below applies to it as to any other. Where a meta type declined to give
    // a meet the intersection stands - and a value carries ONE metadata record, so
    // it is not one of two different parameterizations at once. That is the run
    // time's answer, and the boundary check below gives it here too: splitting the
    // intersection into its members would admit before running what the binding
    // then refuses.
    const target = crossing.target.Kind === 'intersection' ? CanonicalizeType(crossing.target) : crossing.target;
    // #sec-literal-propagation draws a line inside this rule that the crossing
    // alone does not: "Nor does it reach a PARAMETERIZED numeric, which is
    // unreachable by a bare literal and reachable through an implicit cast the
    // program declares - so `uint32.<{ bounds: 5..=5 }>` refuses `5` until such
    // an operator is written, and admits it once one is."
    //
    // So for a parameterized NUMERIC the question is not what the metadata
    // admits but whether an operator was written, which is decidable from the
    // declarations alone - and the pass has them, #sec-type-errors listing "the
    // implicit cast operators of its `primitive` blocks" among what it
    // processes first. Running the crossing instead answers the wrong question:
    // a `subtype` hook that admits everything lets `const v: Velocity = 10`
    // through here, and the refusal then arrives when the binding runs.
    //
    // Every OTHER parameterization is value-decided - `suffixed("Id")` admits
    // "userId" and refuses "user" - and falls through to the crossing below.
    const parameterizedBase = (target as { Base?: TypeRecord }).Base;
    if (target.Kind === 'parameterized' && parameterizedBase && parameterizedBase.Kind === 'primitive' && isNumericTypeName(parameterizedBase.Name)) {
      // A single matching cast cannot authorize metadata owned by another
      // meta type. Selection is pure: no body runs during literal checking.
      const plan = PlanBareImplicitCasts(target, true);
      if (plan.failure || plan.casts.length === 0) {
        return CreateTypeDiagnostic('rt-assignability', crossing.node, 'pre-evaluation', '$1 is not assignable to $2', Value(inspect(crossing.value)), Value(displayType(target)));
      }
      continue;
    }
    // The BOUNDARY's question, not the conversion's. A binding is a store, and
    // #sec-requiretype is what a store performs; `ConvertValue` answers whether
    // the value could be converted, which is a different and weaker thing.
    //
    // The two part company exactly here. `string` admits a numeric source by
    // #table-sourceconversion - "ToString of the value" - so
    // `ConvertValue(5, string.<{ brand: 'P' }>)` succeeds with "5" and the pass
    // reported nothing, while the binding at run time refused: RequireType's
    // string step tests "If _t_ is `string`", and a ~parameterized~ record is
    // not that. So `let v: string.<{ brand: 'P' }> = 5` was a run-time
    // TypeError with no early error, and the same line in a function nothing
    // called raised nothing at all - which `decorators/resolver-parity` reports
    // as the checker failing to RESOLVE the annotation, though resolution was
    // never the problem: `number.<M>` and `string.<M>` resolve by the same arm.
    //
    // The bare spelling was already right - `let v: string = 5` is an early
    // error - so the parameterized one was the outlier among its own siblings.
    BeginFragmentEvaluation();
    let attempt;
    try {
      attempt = EnsureCompletion(yield* RequireType(crossing.value, target));
    } finally {
      EndFragmentEvaluation();
    }
    if (attempt.Type !== 'normal') {
      if (IsBudgetExhausted()) break;
      // The originating error, which says WHY the crossing failed - a meta type
      // that does not admit it, a `validate` that refused the value - rather
      // than a summary that names only the two types.
      return CreateTypeDiagnostic('rt-assignability', crossing.node, 'pre-evaluation', '$1 is not assignable to $2: $3', Value(inspect(crossing.value)), Value(displayType(target)), Value(inspect(attempt.Value)));
    }
  }
  for (const pair of TakeDeferredMetadataChecks(root)) {
    // Numeric receiving boundaries can admit a declared conversion without
    // making it a subtype or running its ordinary body during checking.
    const numeric = pair.source.Base.Kind === 'primitive' && isNumericTypeName(pair.source.Base.Name)
      && pair.target.Base.Kind === 'primitive' && isNumericTypeName(pair.target.Base.Name);
    let admits: boolean;
    if (numeric) {
      const plan = Q(yield* PlanParameterizationConversion(pair.source, pair.target));
      admits = !plan.failure;
    } else {
      admits = Q(yield* MetadataSubtypeJudgment(pair));
    }
    if (!admits) {
      return CreateTypeDiagnostic('rt-assignability', pair.node, 'pre-evaluation', '$1 is not assignable to $2', Value(displayType(pair.source)), Value(displayType(pair.target)));
    }
  }
  // #sec-default-values: "It is a type error to
  // declare a binding or a field with a type _t_ and no initializer when
  // DefaultValueOf(_t_) is ~none~", and #sec-type-errors makes a type error
  // determinable before the text runs an Early Error - so a source text
  // containing one is rejected rather than evaluated. The engine answered at
  // DECLARATION EVALUATION, which meant the error arrived after the program had
  // begun and a declaration in a branch that never ran was never checked.
  //
  // Adjudicated HERE for the reason the two channels above are: the answer
  // needs `DefaultValueOf`, an evaluator the synchronous walk cannot call, and
  // it needs this text's `meta` declarations processed, which the loop at the
  // top of this pass has just done. An older comment at the evaluation-time
  // site said a checking-pass test would refuse `type T = ...; meta T { default
  // = "d"; } let s: T;` - that was true before the pass pre-processed type
  // declarations and is not true now.
  const nestedMetaNames = nestedMetaTypeNames(root);
  for (const requirement of TakeDefaultRequirements(root)) {
    // The nested-`meta` guard: a `meta` declaration where this loop cannot see it -
    // the loop scans TOP-LEVEL items - may register a default for this very
    // type at run time, and `{ meta T { default = "d"; } } let s: T;` works
    // today. Where such a declaration names the type, the question is left to
    // the evaluation-time site rather than answered wrongly here.
    const namedByNestedMeta = requirement.annotationName !== undefined
      && nestedMetaNames.has(requirement.annotationName);
    if (namedByNestedMeta || nestedMetaNames.has(requirement.display) || defaultNeedsEvaluatedClass(requirement.type)) {
      continue;
    }
    let dflt = LookupTypeDefault(GetTypeObject(requirement.type));
    if (dflt === undefined) {
      const attempt = EnsureCompletion(yield* DefaultValueOf(requirement.type));
      if (attempt.Type !== 'normal') {
        return attempt;
      }
      dflt = attempt.Value as Value | undefined;
    }
    if (dflt === undefined) {
      // A budget exhaustion is NOT "no default": answering so would reject a
      // valid program for running out of steps, so the budget error below is
      // what reports, and this check stands down.
      if (IsBudgetExhausted()) {
        break;
      }
      // The same split the runtime makes (`NoDefaultValueError`): `never` has no
      // default because it has NO VALUES, so telling a program to add an
      // initializer names a remedy that cannot exist - there is no expression of
      // type `never` to write. The record is used rather than the precomputed
      // display, which is already canonical here.
      const req = requirement.type as TypeRecord | undefined;
      if (req && req.Kind === 'union' && req.Members.length === 0) {
        return CreateTypeDiagnostic('rt-uninhabited-declaration', requirement.node, 'pre-evaluation', '$1 has no values, so no declaration of it can be initialized', Value(requirement.display));
      }
      return CreateTypeDiagnostic('rt-missing-default', requirement.node, 'pre-evaluation', '$1 has no default value, so a declaration of it needs an initializer', Value(requirement.display));
    }
  }
  return undefined;
}

/**
 * #sec-primitive-metadata, the metadata subtype judgment, over one deferred
 * pair. Every governing meta type must admit its portions; a base-registered
 * hook, where one exists, must admit the whole metadata. A meta type is
 * required at declaration to define `subtype`, so a governing meta type with
 * no hook does not arise from a conforming declaration; were one reached, the
 * absent hook reads as a refusal, since a meta type that states no relation
 * between two of its parameterizations admits no crossing between them.
 */
/**
 * #sec-metadata-narrowing: "The false branch narrows by the negation of _op_,
 * pairing `>=` with `<`, `>` with `<=`, and `==` with `!=`, in both
 * directions." Six entries, because the pairing is symmetric.
 */
const NEGATED_COMPARISON: Record<string, string> = {
  '>=': '<', '<': '>=', '>': '<=', '<=': '>', '==': '!=', '!=': '==',
};

/**
 * #sec-metadata-narrowing: NarrowMetadata(_m_, _op_, _c_) - "the metadata whose
 * portion for each meta type _M_ defining `narrow` is the result of `narrow` of
 * _M_ ... and whose portion for each other meta type is UNCHANGED".
 *
 * Participation is by hook DEFINITION, not by portion, which is where this
 * differs from the subtype judgment below. A meta type defining no `narrow`
 * "learns nothing from a comparison and keeps the constraint it had".
 */
function* NarrowedMetadata(subject: TypeRecord, operator: string, constant: Value): PlainEvaluator<TypeRecord> {
  if (subject.Kind === 'union') {
    const members: TypeRecord[] = [];
    for (const member of subject.Members) {
      const narrowed = Q(yield* NarrowedMetadata(member, operator, constant));
      members.push(narrowed);
    }
    return CanonicalizeType({ Kind: 'union', Members: members });
  }
  if (subject.Kind !== 'parameterized') {
    return subject;
  }
  const merged: Record<string, unknown> = Object.create(null);
  const source = subject.Metadata as unknown as Record<string, unknown>;
  for (const key of Object.keys(source)) {
    merged[key] = source[key];
  }
  for (const metaType of GoverningMetaTypes(subject.Metadata).types) {
    if (LookupMetaHook(metaType, 'narrow') === undefined) {
      continue;
    }
    const portion = MetadataPortion(subject.Metadata, metaType);
    // #sec-metadata-narrowing: a `narrow` hook that THROWS leaves the binding un-narrowed rather than
    // failing the program. `subtype` answers a JUDGMENT, so one that cannot be
    // made must refuse; `narrow` produces KNOWLEDGE, and the clause already
    // sanctions the outcome of learning nothing - a meta type defining no
    // `narrow` "keeps the constraint it had, which costs a check at the next
    // boundary and nothing else". A hook that throws is that situation arrived
    // at differently.
    //
    // This is not hypothetical: the pass runs BEFORE evaluation, so a hook
    // touching anything the script initializes throws a TDZ ReferenceError, and
    // propagating it would fail every program whose meta type does so.
    const attempt = EnsureCompletion(yield* ApplyMetaHook(metaType, 'narrow', [portion, Value(operator), constant], subject.Base));
    if (attempt.Type !== 'normal') {
      continue;
    }
    // The hook returns a metadata object in the ENGINE's value space, so its own
    // enumerable keys are an ObjectValue's internals - reading them directly
    // produced `{ bounds: ..., properties: {...} }`. Snapshotting it through the
    // metadata value language is what a meta type's `default` gets, for the same
    // reason: a portion is CARRIED structurally, not read off an object whose
    // fields happen to be enumerable.
    const snapshot = EnsureCompletion(yield* SnapshotMetadataValue(attempt.Value as Value, true));
    if (snapshot.Type !== 'normal') {
      continue;
    }
    const n = snapshot.Value as unknown as Record<string, unknown>;
    if (n && typeof n === 'object') {
      for (const key of Object.keys(n)) {
        merged[key] = n[key];
      }
    }
  }
  return {
    Kind: 'parameterized', Base: subject.Base, Metadata: Object.freeze(merged) as unknown as Value,
  } as unknown as TypeRecord;
}

/**
 * Does the source's metadata admit it into the target?
 *
 * Exported because `Reflect.isAssignable` needs the same answer: the operation
 * is specified as "the checker's own judgment exposed unchanged, so what a
 * builder branches on and what the checker enforces cannot disagree"
 * (#sec-reflect-isassignable), and a synchronous IsAssignable cannot reach a
 * `subtype` hook, which is user code.
 */
export function* MetadataSubtypeJudgment(pair: DeferredMetadataCheck): PlainEvaluator<boolean> {
  const s = pair.source.Metadata;
  const t = pair.target.Metadata;
  const governing = new Set<object>([
    ...GoverningMetaTypes(s).types,
    ...GoverningMetaTypes(t).types,
  ]);
  for (const metaType of governing) {
    if (!MetaTypeGoverns(s, metaType, pair.source.Base) && !MetaTypeGoverns(t, metaType, pair.target.Base)) {
      // Participation: both portions at the default means no
      // part taken. `subtype(default, default)` is never consulted, so a
      // hostile or throwing hook cannot veto a crossing carrying none of its
      // metadata, and no hook need be reflexive at its own default.
      continue;
    }
    const verdict = Q(yield* ApplyMetaHook(metaType, 'subtype', [
      MetadataPortion(s, metaType),
      MetadataPortion(t, metaType),
    ], pair.source.Base));
    if (verdict !== Value.true) {
      return false;
    }
  }
  const baseObject = GetTypeObject(pair.source.Base);
  const verdict = Q(yield* ApplyMetaHook(baseObject as unknown as object, 'subtype', [s as unknown as Value, t as unknown as Value], pair.source.Base));
  if (verdict !== undefined && verdict !== Value.true) {
    return false;
  }
  return true;
}

/**
 * #sec-primitive-metadata: the application `float32.<multiplyDimensions(D, D2)>`
 * enclosing a computed argument in a METADATA position - the one argument of a
 * primitive that declares no parameters - or *undefined*. A computed metadata
 * argument yields the metadata itself, not a type, so it is evaluated as part
 * of its application rather than alone, where it is rightly "not a type".
 */
function MetadataApplicationOf(node: unknown): ParseNode | undefined {
  const computed = node as { type?: string, parent?: unknown };
  if (computed?.type !== 'ComputedType') {
    return undefined;
  }
  let up = computed.parent as { type?: string, parent?: unknown, TypeName?: { MemberNames?: readonly unknown[], IdentifierReference?: { name?: string } }, TypeArguments?: { TypeArgumentList?: readonly unknown[] } } | undefined;
  for (let i = 0; i < 2 && up && up.type !== 'TypeReference'; i += 1) {
    up = up.parent as typeof up;
  }
  const name = up?.TypeName?.IdentifierReference?.name;
  if (!up || up.type !== 'TypeReference' || !name || (up.TypeName?.MemberNames?.length ?? 0) !== 0
      || up.TypeArguments?.TypeArgumentList?.length !== 1 || builtinTypeRecord(name, []) === null || PrimitiveDeclaresParameters(name)) {
    return undefined;
  }
  return up as unknown as ParseNode;
}

import type { ParseNode } from '../parser/ParseNode.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { ContractReadsCall } from './contract-parameters.mts';
import { ContractPartsOf } from './predicate-implication.mts';
import { isNumericValueType, scalarDomain } from './literal-fit.mts';
import { SameType, SameTypeStructural } from './relations.mts';
import { intrinsicArgumentProblem } from './intrinsic-generics.mts';
import { joinTypes } from './logical-types.mts';
import { isFloatTypeName, isIntegerTypeName } from './numeric-signatures.mts';
import { bindTypeParametersFromArguments } from './type-parameters.mts';
import { bindFromWithin, type ArgumentValues } from './unify.mts';
import { builtinTypeRecord, compositeShapeOf, makePrimitive, mentionsTypeParameter, substituteFreeTypeParameters, type TypeParameterRecord, type TypeRecord } from './records.mts';

export function nominalClass(type: TypeRecord): type is Extract<TypeRecord, { Kind: 'nominal' }> {
  return type.Kind === 'nominal' && (type.Declaration.type === 'ClassDeclaration' || type.Declaration.type === 'ClassExpression');
}

/** A normalized rational needs a positive denominator. No positive integer
 * fits int.<1>. An empty union also supplies no argument at a required slot. */
export function knownEmptyInput(type: TypeRecord, known?: Map<TypeRecord, boolean>): boolean {
  if (type.Kind !== 'union' && type.Kind !== 'intersection') {
    return type.Kind === 'primitive' && type.Name === 'rational' && type.Arguments[0] === 1;
  }
  const cache = known ?? new Map<TypeRecord, boolean>();
  const prior = cache.get(type);
  if (prior !== undefined) return prior;
  cache.set(type, false); // A recursive edge supplies no evidence of emptiness.
  const empty = (member: TypeRecord) => knownEmptyInput(member, cache);
  const result = type.Kind === 'union' ? type.Members.every(empty) : type.Members.some(empty);
  cache.set(type, result);
  return result;
}

/** Inhabited, established types whose direct inference needs no construction,
 * structural projection, metadata test, or user conversion. */
export function directInferenceEvidence(type: TypeRecord): boolean {
  if (nominalClass(type)) return !type.UnresolvedHeritage && !type.PendingHeritageArguments && !mentionsTypeParameter(type);
  if (type.Kind === 'union') return type.Members.length > 0 && type.Members.every(directInferenceEvidence);
  if (type.Kind !== 'primitive') return false;
  const { Name, Arguments } = type;
  if (Arguments.length === 0) {
    return Name === 'boolean' || Name === 'string' || Name === 'symbol' || Name === 'number' || Name === 'bigint'
      || isFloatTypeName(Name) || Name === 'decimal32' || Name === 'decimal64' || Name === 'decimal128';
  }
  if (Arguments.length !== 1) return false;
  const [argument] = Arguments;
  if (typeof argument === 'number') {
    return (isIntegerTypeName(Name) || Name === 'rational') && !intrinsicArgumentProblem('width', argument) && !knownEmptyInput(type);
  }
  if (argument.Kind !== 'primitive' || argument.Arguments.length) return false;
  return (Name === 'rational' && argument.Name === 'bigint')
    || (Name === 'complex' && (argument.Name === 'number' || isFloatTypeName(argument.Name)));
}

// A false specialization predicate eliminates an owner, including when
// there will be no value arguments until after the application is stored.
// Only decide identities of closed primitive Type Objects here. Leave
// enclosing bindings, entry contracts and executable predicates alone.
export function excludedBySpecialization(parameters: readonly TypeParameterRecord[], bindings: ReadonlyMap<string, TypeRecord>): boolean {
  let owner: ParseNode | undefined = parameters[0]?.Declaration;
  while (owner && !(owner as { TypeParameters?: unknown }).TypeParameters) owner = owner.parent;
  if (owner?.type !== 'FunctionDeclaration') return false;
  const { entries } = ContractPartsOf(owner);
  if (!entries.length) return false;
  const unwrap = (n: ParseNode) => {
    while (n.type === 'ParenthesizedExpression') n = n.Expression;
    return n;
  };
  const primitive = (operand: ParseNode) => {
    const n = unwrap(operand);
    if (n.type !== 'IdentifierReference') return undefined;
    const binding = ResolveBindingDeclaration(n, n.name);
    if (binding && (binding.kind !== 'type-parameter' || binding.node !== owner
      || !parameters.some((p) => p.Name === n.name && p.Kind === 'type'))) return undefined;
    const t = binding ? bindings.get(n.name) : builtinTypeRecord(n.name);
    return t?.Kind === 'primitive' && directInferenceEvidence(t) ? t : undefined;
  };
  return entries.some((clause) => {
    if (ContractReadsCall(clause)) return false;
    const test = unwrap(clause.RefinementPredicate as ParseNode);
    if (test.type === 'BooleanLiteral') return !test.value;
    if (test.type !== 'EqualityExpression' || (test.operator !== '===' && test.operator !== '!==')) return false;
    const x = primitive(test.EqualityExpression), y = primitive(test.RelationalExpression);
    return !!x && !!y && SameType(x, y) !== (test.operator === '===');
  });
}

export function scalarConstraint(p: TypeParameterRecord): TypeRecord | undefined {
  return p.Kind === 'type' && !p.Arity && !p.Variadic && p.Constraint && scalarDomain(p.Constraint) ? p.Constraint : undefined;
}

/** #sec-computed-constraints. Only a declaration's own ordinary parameter
 * can use a closed result position. A resolved scalar constraint confirms
 * the whole domain, never an arbitrary subtype or a missing expectation. */
function acceptsResultBinding(owner: TypeParameterRecord, type: TypeRecord): boolean {
  if (owner.Kind !== 'type' || owner.Arity || owner.Variadic || !directInferenceEvidence(type)) return false;
  if (!owner.ConstraintNode && (!owner.Constraint || owner.Constraint.Kind === 'any')) return true;
  const bound = scalarConstraint(owner);
  return !!bound && SameType(type, bound);
}

function resultOwner(binders: readonly TypeParameterRecord[], result: Extract<TypeRecord, { Kind: 'parameter' }>, context: TypeRecord) {
  const owner = binders.find((p) => p.Name === result.Name
    && (!result.CapturedDeclaration || p.Declaration === result.CapturedDeclaration));
  return owner && acceptsResultBinding(owner, context) ? owner : undefined;
}

/** #sec-independent-result-bindings. A confirmed destination can be applied
 * before testing the inputs, including any direct occurrences of T. */
export function fixedResultBindings(binders: readonly TypeParameterRecord[], result: TypeRecord | null | undefined,
  context: TypeRecord | null | undefined): ReadonlyMap<string, TypeRecord> | undefined {
  if (!result || !context) return undefined;
  if (result.Kind === 'parameter') {
    if (!isNumericValueType(context)) return undefined;
    const owner = resultOwner(binders, result, context);
    // A constrained parameter retains its own singleton contribution rules.
    if (!owner || scalarConstraint(owner)) return undefined;
    return new Map([[owner.Name, context]]);
  }
  // For data, substitution must reproduce the whole expected construction,
  // including every repeated occurrence, companion member and storage mode.
  if (result.Kind !== context.Kind
      || !(result.Kind === 'object' || result.Kind === 'tuple' || result.Kind === 'array' || compositeShapeOf(result))
      || !mentionsTypeParameter(result)) return undefined;
  const names = new Map(binders.map((p) => [p.Name, p]));
  if (!dataPattern(result, names, true) || !dataPattern(context, new Map(), true)) return undefined;
  const proposed = new Map<string, TypeRecord>();
  bindTypeParametersFromArguments([{ Type: result }], [context], new Set(names.keys()), proposed);
  if (!proposed.size) return undefined;
  for (const [name, type] of proposed) {
    if (!acceptsResultBinding(names.get(name)!, type)) return undefined;
  }
  const applied = substituteFreeTypeParameters(result, proposed, binders.map((p) => p.Declaration))!;
  return SameTypeStructural(applied, context) ? proposed : undefined;
}

export function directResultBindings(binders: readonly TypeParameterRecord[], result: TypeRecord | null | undefined,
  context: TypeRecord | null | undefined, inputs: readonly TypeRecord[]): ReadonlyMap<string, TypeRecord> | undefined {
  if (!context || result?.Kind !== 'parameter') return undefined;
  const owner = resultOwner(binders, result, context);
  if (!owner) return undefined;
  // Outside the fixed cases, unconstrained direct inputs use their ordinary join.
  if (!scalarConstraint(owner) && inputs.some((t) => t.Kind === 'parameter' && t.Name === owner.Name)) return undefined;
  return new Map([[owner.Name, context]]);
}

/** Infer each candidate independently after placement. Each occurrence of a
 * direct formal contributes to the same union as ordinary parameter binding. */
export function directOverloadBindings(binders: readonly TypeParameterRecord[], written: readonly TypeRecord[],
  supplied: readonly (TypeRecord | null)[], dependent = false,
  fixed?: ReadonlyMap<string, TypeRecord>, values?: ArgumentValues): ReadonlyMap<string, TypeRecord> | undefined {
  if (binders.some((p) => !fixed?.has(p.Name) && (p.Kind !== 'type' || p.Arity || p.Variadic || p.ConstraintNode
      || (p.Constraint && p.Constraint.Kind !== 'any'))) || written.length !== supplied.length) return undefined;
  const names = new Map(binders.map((p) => [p.Name, p]));
  const bindings = new Map<string, TypeRecord>(fixed);
  const literals: [string, number][] = [];
  const contribute = (name: string, i: number): void => {
    const prior = bindings.get(name);
    bindings.set(name, prior ? joinTypes(prior, supplied[i]!) : supplied[i]!);
  };
  for (let i = 0; i < written.length; i += 1) {
    const formal = written[i];
    if (formal.Kind !== 'parameter') {
      if (!dependent && mentionsTypeParameter(formal)) return undefined;
      continue;
    }
    const binder = names.get(formal.Name), actual = supplied[i];
    if (!actual || !binder || (formal.CapturedDeclaration && formal.CapturedDeclaration !== binder.Declaration)) return undefined;
    if (fixed?.has(binder.Name)) continue;
    if (!directInferenceEvidence(actual)) return undefined;
    if (values?.literal?.(i)) literals.push([binder.Name, i]);
    else contribute(binder.Name, i);
  }
  // A literal is of the type that the values beside it have, where that type can hold it (#sec-numbers-beside-values).
  const typed = new Map(bindings);
  for (const [name, i] of literals) if (!typed.has(name) || !values!.fits(i, typed.get(name)!)) contribute(name, i);
  if (dependent) {
    // Structural inference uses only already formed data. A directly bound
    // variable is checked at every nested occurrence.
    const direct = [...bindings.keys()].filter((name) => !fixed?.has(name));
    const pending = new Set(binders.filter((b) => !bindings.has(b.Name)).map((b) => b.Name));
    const shapes = written.map((t, i) => ({
      Type: supplied[i] && t.Kind !== 'parameter' && mentionsTypeParameter(t) && dataPattern(t, names) ? t : null,
    }));
    if (pending.size > 0) bindTypeParametersFromArguments(shapes, supplied, pending, bindings);
    bindFromWithin(written.map((t, i) => (t.Kind === 'parameter' ? t : shapes[i].Type)), supplied, new Set(names.keys()), direct, bindings, values);
    for (const name of [...pending, ...direct]) if (bindings.has(name) && !directInferenceEvidence(bindings.get(name)!)) return undefined;
  }
  // Only an already resolved closed default supplies evidence here.
  for (const p of binders) {
    if (bindings.has(p.Name)) continue;
    if (!p.Default || !directInferenceEvidence(p.Default)) return undefined;
    bindings.set(p.Name, p.Default);
  }
  return bindings;
}

/** Only descend through data positions understood by ordinary structural
 * inference. Exclude recursion, nested scopes, builders and computed keys. */
function dataPattern(type: TypeRecord, names: ReadonlyMap<string, TypeParameterRecord>, result = false,
  seen = new Map<TypeRecord, boolean>()): boolean {
  if (type.Kind === 'parameter') {
    const binder = names.get(type.Name);
    return !!binder && (!type.CapturedDeclaration || type.CapturedDeclaration === binder.Declaration);
  }
  const known = seen.get(type);
  if (known !== undefined) return known;
  seen.set(type, false);
  const visit = (t: TypeRecord) => dataPattern(t, names, result, seen);
  let valid = false;
  if (type.Kind === 'object') {
    valid = !type.Call && !type.Construct && !type.ConstructFamilies?.length && !type.IndexSignatures.length
      && type.Properties.every((p) => typeof p.key === 'string' && !p.writeType
        && !(result && p.InitializerNode && !p.initial) && visit(p.type));
  } else if (type.Kind === 'array') valid = typeof type.Extent !== 'object' && visit(type.Element);
  else if (type.Kind === 'tuple') valid = type.Elements.every((e) => !e.Rest
    && !(result && e.DeclaredDefault && e.Initial === 'none') && visit(e.Type));
  else if (type.Kind === 'primitive' && type.Name === 'Composite' && typeof type.Arguments[0] === 'object') valid = visit(type.Arguments[0]);
  else valid = directInferenceEvidence(type);
  seen.set(type, valid);
  return valid;
}

/** Established companion types for a pair of fixed calls. A type parameter
 * directly opposite another receives the common representative. Keep only
 * closed, constructible data, with the same companion on both sides. */
export function dependentWitnesses(a: readonly TypeRecord[], b: readonly TypeRecord[],
  left: readonly TypeParameterRecord[], right: readonly TypeParameterRecord[]): [TypeRecord[], TypeRecord[]][] {
  if (a.length !== b.length || ![...a, ...b].some((t) => t.Kind !== 'parameter' && mentionsTypeParameter(t))) return [];
  const pairs: [TypeRecord[], TypeRecord[]][] = [];
  const closed = (t: TypeRecord) => t.Kind !== 'union' && !mentionsTypeParameter(t) && dataPattern(t, new Map());
  const shared = a.some((t, i) => mentionsTypeParameter(t) && mentionsTypeParameter(b[i]));
  for (const name of shared ? ['boolean', 'string'] : ['boolean']) {
    const representative = makePrimitive(name);
    const values = a.map((x, i): TypeRecord | null => {
      const y = b[i];
      if (x.Kind === 'parameter' && y.Kind === 'parameter') return representative;
      return !mentionsTypeParameter(x) ? x : !mentionsTypeParameter(y) ? y : null;
    });
    if (values.some((v, i) => !v && (a[i].Kind === 'parameter' || b[i].Kind === 'parameter'))) continue;
    const apply = (inputs: readonly TypeRecord[], params: readonly TypeParameterRecord[]) => {
      // With two open shapes there may be no direct occurrence at all.
      // Propose data for this proof only. Both actual calls must still infer
      // from the resulting arguments and win under ordinary resolution.
      const seeds = new Map(params.map((p) => [p.Name, representative]));
      const trial = values.map((v, i) => v ?? substituteFreeTypeParameters(inputs[i], seeds, params.map((p) => p.Declaration)));
      const bindings = directOverloadBindings(params, inputs, trial, true);
      if (!bindings) return undefined;
      const declarations = params.map((p) => p.Declaration);
      return inputs.map((t, i) => t.Kind === 'parameter' ? values[i]!
        : mentionsTypeParameter(t) ? substituteFreeTypeParameters(t, bindings, declarations)! : t);
    };
    const first = apply(a, left), second = apply(b, right);
    if (!first || !second || !first.every(closed) || !second.every(closed)) continue;
    pairs.push([first, second]);
  }
  return pairs;
}

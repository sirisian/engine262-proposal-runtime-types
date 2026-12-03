import { intrinsicArgumentProblem } from './intrinsic-generics.mts';
import { joinTypes } from './logical-types.mts';
import { isFloatTypeName, isIntegerTypeName } from './numeric-signatures.mts';
import { mentionsTypeParameter, type TypeParameterRecord, type TypeRecord } from './records.mts';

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

/** Infer each candidate independently after placement. Each occurrence of a
 * direct formal contributes to the same union as ordinary parameter binding. */
export function directOverloadBindings(binders: readonly TypeParameterRecord[], written: readonly TypeRecord[],
  supplied: readonly TypeRecord[]): ReadonlyMap<string, TypeRecord> | undefined {
  if (binders.some((p) => p.Kind !== 'type' || p.Arity || p.Variadic || p.ConstraintNode
      || (p.Constraint && p.Constraint.Kind !== 'any')) || written.length !== supplied.length) return undefined;
  const names = new Map(binders.map((p) => [p.Name, p]));
  const bindings = new Map<string, TypeRecord>();
  for (let i = 0; i < written.length; i += 1) {
    const formal = written[i];
    if (formal.Kind !== 'parameter') {
      if (mentionsTypeParameter(formal)) return undefined;
      continue;
    }
    const binder = names.get(formal.Name), actual = supplied[i];
    if (!binder || (formal.CapturedDeclaration && formal.CapturedDeclaration !== binder.Declaration)
        || !directInferenceEvidence(actual)) return undefined;
    const prior = bindings.get(binder.Name);
    bindings.set(binder.Name, prior ? joinTypes(prior, actual) : actual);
  }
  // Only an already resolved closed default supplies evidence here.
  for (const p of binders) {
    if (bindings.has(p.Name)) continue;
    if (!p.Default || !directInferenceEvidence(p.Default)) return undefined;
    bindings.set(p.Name, p.Default);
  }
  return bindings;
}

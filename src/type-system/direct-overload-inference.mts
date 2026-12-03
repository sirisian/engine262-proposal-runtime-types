import { joinTypes } from './logical-types.mts';
import { mentionsTypeParameter, type TypeParameterRecord, type TypeRecord } from './records.mts';

export function nominalClass(type: TypeRecord): type is Extract<TypeRecord, { Kind: 'nominal' }> {
  return type.Kind === 'nominal' && (type.Declaration.type === 'ClassDeclaration' || type.Declaration.type === 'ClassExpression');
}

/** Evidence with no literal construction, structural projection, or user conversion. */
export function directInferenceEvidence(type: TypeRecord): boolean {
  if (nominalClass(type)) return !type.UnresolvedHeritage && !type.PendingHeritageArguments && !mentionsTypeParameter(type);
  if (type.Kind === 'union') return type.Members.length > 0 && type.Members.every(directInferenceEvidence);
  return type.Kind === 'primitive' && (type.Name === 'boolean' || type.Name === 'string' || type.Name === 'symbol');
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

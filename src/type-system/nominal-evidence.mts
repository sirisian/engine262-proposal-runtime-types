import type { TypeRecord } from './records.mts';
import { IsAssignable, SameArgumentList } from './relations.mts';

type Evidence = 'compatible' | 'incompatible' | 'unknown' | 'pending';

function pendingConstructionArgument(argument: TypeRecord | number): boolean {
  return typeof argument !== 'number' && argument.Kind === 'deferred'
    && (argument.Operator as { type?: string }).type === 'ComputedType';
}

/**
 * #sec-incomplete-nominal-ancestry: whether an instance of one class type may
 * be an instance of the other because a superclass on the way is not known.
 */
export function MayShareInstances(a: TypeRecord, b: TypeRecord): boolean {
  const mayExtend = (source: TypeRecord, target: TypeRecord): boolean => {
    const visited = new Set<TypeRecord>();
    let pending = false;
    for (let current: TypeRecord | undefined = source; current?.Kind === 'nominal' && !visited.has(current); current = current.Base) {
      visited.add(current);
      if (target.Kind === 'nominal' && current.Declaration === target.Declaration && current.DeclarationIdentity === target.DeclarationIdentity) {
        // An application that is known has the arguments it has.
        return pending && target.Arguments.length > 0 || current.Arguments.some(pendingConstructionArgument);
      }
      pending ||= !!current.PendingHeritageArguments;
      if (current.UnresolvedHeritage && !current.Base) return true;
    }
    return false;
  };
  return mayExtend(a, b) || mayExtend(b, a);
}

/**
 * Evidence for a receiving judgment, not an extension of IsAssignable.
 * A missing superclass origin is not a known end of the superclass chain.
 * Unknown evidence must retain runtime admission and cannot license elision.
 */
export function NominalAssignmentEvidence(source: TypeRecord, target: TypeRecord): Evidence {
  if (IsAssignable(source, target)) return 'compatible';
  if (source.Kind === 'union') {
    const members = source.Members.map((member) => NominalAssignmentEvidence(member, target));
    return members.includes('incompatible') ? 'incompatible' : members.includes('pending') ? 'pending' : members.includes('unknown') ? 'unknown' : 'compatible';
  }
  if (target.Kind === 'union') {
    const members = target.Members.map((member) => NominalAssignmentEvidence(source, member));
    return members.includes('compatible') ? 'compatible' : members.includes('pending') ? 'pending' : members.includes('unknown') ? 'unknown' : 'incompatible';
  }
  if (target.Kind === 'intersection') {
    const members = target.Members.map((member) => NominalAssignmentEvidence(source, member));
    return members.includes('incompatible') ? 'incompatible' : members.includes('pending') ? 'pending' : members.includes('unknown') ? 'unknown' : 'compatible';
  }
  if (source.Kind !== 'nominal' || target.Kind !== 'nominal') return 'incompatible';
  const targetDeclaration = target.Declaration;
  if (targetDeclaration.type !== 'ClassDeclaration' && targetDeclaration.type !== 'ClassExpression') return 'incompatible';
  const visited = new Set<TypeRecord>();
  let pending = false;
  for (let current: TypeRecord | undefined = source; current?.Kind === 'nominal'; current = current.Base) {
    if (visited.has(current)) return 'unknown';
    visited.add(current);
    // An established application of this declaration already supplies its
    // arguments/identity. Missing ancestry cannot erase their incompatibility.
    if (current.Declaration === target.Declaration
        && current.DeclarationIdentity === target.DeclarationIdentity) {
      if (pending && target.Arguments.length) return 'pending';
      // Each written position remains invariant unless its own computation
      // is pending. A mismatch in a neighbouring position is already known.
      if (current.Arguments.length === target.Arguments.length && current.Arguments.some(pendingConstructionArgument)
        && current.Arguments.every((arg, i) => pendingConstructionArgument(arg) || SameArgumentList([arg], [target.Arguments[i]], []))) return 'pending';
      return 'incompatible';
    }
    pending ||= !!current.PendingHeritageArguments;
    if (current.UnresolvedHeritage && !current.Base) return 'unknown';
  }
  return 'incompatible';
}

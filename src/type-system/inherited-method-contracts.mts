import { Value } from '../value.mts';
import { sameConstructParameter } from './callable-shapes.mts';
import { admitsMissingValue } from './reference-rest.mts';
import { resolveOverloadByTypes, type OverloadResolution, type OverloadSignature } from './overloads.mts';
import { IsAssignable, IsSubtype, OverrideParametersSubtype, SameType, SignatureNarrowingsSubtype } from './relations.mts';
import { AbstractMethodDeclaration, ImplementedAbstractMethods, mentionsTypeParameter, type Known, type ParameterRecord, type SignatureRecord, type TypeRecord } from './records.mts';

/** #sec-typed-classes: one arm overrides another by its parameter types alone. */
export const sameParameterTypes = (x: SignatureRecord, y: SignatureRecord): boolean => x.Parameters.length === y.Parameters.length
  && (x.Parameters as readonly ParameterRecord[]).every((p, i) => sameConstructParameter(p.Type ?? null, (y.Parameters as readonly ParameterRecord[])[i]?.Type ?? null));

export const ambiguousOnOmittedTail = (a: readonly ParameterRecord[], b: readonly ParameterRecord[]): boolean => {
  if (!a.some(admitsMissingValue) || !b.some(admitsMissingValue)) return false;
  const requiredEnd = (params: readonly ParameterRecord[]) => params.findLastIndex((p) =>
    !p.Optional && !p.Rest && !admitsMissingValue(p)) + 1;
  const end = Math.max(requiredEnd(a), requiredEnd(b));
  if (!a.slice(end).some(admitsMissingValue) || !b.slice(end).some(admitsMissingValue)) return false;
  const candidates = [{ Parameters: a, Function: Value.undefined }, { Parameters: b, Function: Value.undefined }];
  return [a, b].some((params) => {
    const prefix = params.slice(0, end);
    if (prefix.some((p) => p.Rest || p.Type.Kind === 'any' || mentionsTypeParameter(p.Type))) return false;
    const witness = prefix.map((p): TypeRecord => p.Ref ? { Kind: 'reference', Target: p.Type } : p.Type);
    return resolveOverloadByTypes(candidates as never, witness).Kind === 'ambiguous';
  });
};

export function changesReferenceContract(sig: SignatureRecord, base: SignatureRecord): boolean {
  return sig.Parameters.some((p, i) => !!p.Ref !== !!base.Parameters[i].Ref) || !SignatureNarrowingsSubtype(sig, base);
}

export function losesArgumentLists(sig: SignatureRecord, base: SignatureRecord): boolean {
  return ![...sig.Parameters, ...base.Parameters].some((p) => mentionsTypeParameter(p.Type)) && !OverrideParametersSubtype(sig, base);
}

export function overrideReturnConflict(sig: SignatureRecord, base: SignatureRecord, owner?: object, bareBase?: Known) {
  const returned = sig.Return ?? sig.InferredReturn;
  const inheritedReturn = base.Return ?? base.InferredReturn;
  if (!returned || !inheritedReturn || returned.Kind === 'any' || inheritedReturn.Kind === 'any'
    || mentionsTypeParameter(returned) || mentionsTypeParameter(inheritedReturn)) {
    return undefined;
  }
  // The class being declared is not yet a registered subtype of its
  // base - its record is under construction - so a covariant return
  // naming the class itself (`f(): B` over `f(): A`) stands in for
  // the base it extends: `B <: bareBase` by construction, and if
  // `bareBase <: inherited` then so is `B`.
  if (!IsSubtype(returned, inheritedReturn, []) && !(returned.Kind === 'nominal' && returned.Declaration === owner
    && bareBase && IsSubtype(bareBase, inheritedReturn, []))) {
    return { won: returned, lost: inheritedReturn };
  }
  return undefined;
}

const plain = (signature: SignatureRecord) => !signature.Untyped && !(signature.TypeParameters?.length)
  && !(signature.Parameters as readonly ParameterRecord[]).some((p) => !p.Type || p.Type.Kind === 'any' || mentionsTypeParameter(p.Type));
const membersOf = (t: TypeRecord): readonly TypeRecord[] => (t.Kind === 'union' ? (t as { Members: readonly TypeRecord[] }).Members : [t]);

type Selection = (choices: readonly OverloadSignature[], types: readonly TypeRecord[], usableOnly?: boolean) => OverloadResolution;
type Conflict = { kind: 'ambiguous' } | { kind: 'result', derivedWins: boolean, won: TypeRecord, lost: TypeRecord };

/** Compare both winners using the language's ordinary overload ranking. */
export function inheritedArmConflict(mine: SignatureRecord, theirs: SignatureRecord,
  select: Selection = (choices, types) => resolveOverloadByTypes(choices, types)): Conflict | undefined {
  if (theirs[AbstractMethodDeclaration] && mine[ImplementedAbstractMethods]?.includes(theirs[AbstractMethodDeclaration])) return undefined;
  if (!mine.Untyped && !theirs.Untyped
      && !mine.TypeParameters?.length && !theirs.TypeParameters?.length
      && ((!mine.Return && !theirs.Return) || (mine.Return && theirs.Return && SameType(mine.Return, theirs.Return)))
      && [...mine.Parameters, ...theirs.Parameters].every((p) => p.Type)
      && ambiguousOnOmittedTail(mine.Parameters, theirs.Parameters)) {
    return { kind: 'ambiguous' };
  }
  if (!plain(mine) || !plain(theirs)) return undefined;
  const a = mine.Parameters as readonly ParameterRecord[];
  const b = theirs.Parameters as readonly ParameterRecord[];
  const witnesses: TypeRecord[][] = [];
  for (const params of [a, b]) {
    const fixed = params.filter((p) => !p.Rest);
    const required = fixed.filter((p) => !p.Optional).length;
    for (let count = required; count <= fixed.length; count += 1) witnesses.push(fixed.slice(0, count).map((p) => p.Type));
  }
  const count = Math.min(a.length, b.length);
  if (!a.some((p) => p.Rest) && !b.some((p) => p.Rest)) {
    const shared: TypeRecord[] = [];
    for (let i = 0; i < count; i += 1) {
      const common = [...membersOf(a[i]!.Type).filter((m) => IsAssignable(m, b[i]!.Type)), ...membersOf(b[i]!.Type).filter((m) => IsAssignable(m, a[i]!.Type))];
      if (common.length === 0) break;
      shared.push(common[0]!);
    }
    if (shared.length === count) witnesses.push(shared);
  }
  const left = { Parameters: a, Function: Value.undefined };
  const right = { Parameters: b, Function: Value.undefined };
  for (const witness of witnesses) {
    if (select([left], witness, true).Kind !== 'resolved' || select([right], witness, true).Kind !== 'resolved') continue;
    const chosen = select([left, right], witness);
    if (chosen.Kind === 'ambiguous') return { kind: 'ambiguous' };
    if (chosen.Kind !== 'resolved') continue;
    const winner = chosen.Signature === (left as never) ? mine : theirs;
    const loser = winner === mine ? theirs : mine;
    const won = winner.Return ?? winner.InferredReturn;
    const lost = loser.Return ?? loser.InferredReturn;
    if (!won || !lost || won.Kind === 'any' || lost.Kind === 'any' || mentionsTypeParameter(won) || mentionsTypeParameter(lost) || IsSubtype(won, lost, [])) continue;
    return { kind: 'result', derivedWins: winner === mine, won, lost };
  }
  return undefined;
}

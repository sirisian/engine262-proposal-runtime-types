import { displayPropertyKey, displayType, mentionsTypeParameter, voidType, type PropertyTypeRecord, type SignatureRecord } from './records.mts';
import { IsAssignable, IsCallableContractSubtype, IsConstructorSignatureSubtype } from './relations.mts';

type Member = Pick<PropertyTypeRecord, 'key' | 'type' | 'writeType' | 'protected' | 'mayBeMasked'> & { readonly?: boolean };
export type ReplacementConstructor = Pick<SignatureRecord, 'Parameters' | 'Untyped'>;

/** #sec-class-replacement-contracts. Both checking phases compare declaration
 * records. An open read leaves the independent write obligation intact. */
export function ReplacementMemberMismatch(member: Member, field: boolean, actual?: Member): string | undefined {
  // The public member walk has already excluded PrivateIdentifiers.
  // A string key beginning with '#' is still an ordinary public property.
  if (member.protected) return undefined;
  const key = displayPropertyKey(member.key);
  if (!actual || actual.protected) return `it has no \`${key}\``;
  // A public name remains required even if the unused primary's prototype
  // descriptor is not known to win ordinary instance lookup.
  if (member.mayBeMasked) return undefined;
  const wanted = member.type;
  if (!mentionsTypeParameter(wanted) && !mentionsTypeParameter(actual.type) && (!IsAssignable(actual.type, wanted)
    || (actual.type.Kind === 'function' && wanted.Kind === 'function' && !IsCallableContractSubtype(actual.type, wanted)))) {
    return `its \`${key}\` is ${displayType(actual.type)}, not assignable to ${displayType(wanted)}`;
  }
  const write = member.writeType ?? (!member.readonly && field ? member.type : undefined);
  const accepts = actual.writeType ?? (!actual.readonly ? actual.type : undefined);
  if (write && !mentionsTypeParameter(write) && (!accepts || !mentionsTypeParameter(accepts) && !IsAssignable(write, accepts))) {
    return `its \`${key}\` does not preserve the primary's writable contract`;
  }
  return undefined;
}

export function ReplacementConstructorMismatch(signature: ReplacementConstructor, replacements: readonly ReplacementConstructor[]): string | undefined {
  const wanted = { ...signature, Return: voidType };
  if (wanted.Parameters.some((q) => mentionsTypeParameter(q.Type))) return undefined;
  if (!replacements.length && wanted.Parameters.every((q) => q.Optional || q.Rest || q.DeclaredDefault)) return undefined;
  if (replacements.some((candidate) => IsConstructorSignatureSubtype({ ...candidate, Return: voidType }, wanted))) return undefined;
  return `its constructor does not accept (${wanted.Parameters.map((q) => displayType(q.Type)).join(', ')})`;
}

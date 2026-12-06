import type { ParseNode } from '../parser/ParseNode.mts';
import type { SymbolValue } from '../value.mts';
import { makePrimitive, generatorDeclaredType, mentionsTypeParameter, substituteTypeParameters, type Known, type SignatureRecord, type TypeRecord } from './records.mts';
import { MethodSelector } from './method-selectors.mts';
import { IsSubtype, IsAssignable, SameType } from './relations.mts';

export type MemberKind = 'method' | 'get' | 'set' | 'field';
export interface MemberContract {
  readonly key: string | SymbolValue;
  readonly Declaration?: ParseNode;
  readonly static: boolean;
  readonly kind: MemberKind;
  readonly abstract: boolean;
  readonly type: Known;
  readonly readonly?: boolean;
  readonly mixedMethodGroup?: boolean;
}

/** Case groups, accessors and plain JavaScript replacements end this lookup. */
export function ordinaryTypedMethod(declaration: ParseNode | undefined, evaluatedPartial = false): boolean {
  return !MethodSelector(declaration) && declaredFamilyMethod(declaration, evaluatedPartial);
}

/** A lone concrete selector can carry promises independently of executable
 * overload inheritance. An owner/case group needs its own group selection. */
export function declaredFamilyMethod(declaration: ParseNode | undefined, evaluatedPartial = false): boolean {
  const source = declaration as (ParseNode.MethodDefinition & { BodylessOwner?: boolean }) | undefined;
  if (!source || source.BodylessOwner || source.TypeParameters?.ListKind === 'mixed'
      || (!evaluatedPartial && source.Decorators?.length)) return false;
  const formals = source.UniqueFormalParameters ?? (source as { FormalParameters?: readonly ParseNode[] }).FormalParameters;
  return !!source.TypeAnnotation || !!formals?.some((p) => !!(p as { TypeAnnotation?: unknown }).TypeAnnotation);
}

/** #sec-abstract-classes: placement, property identity and member kind matter. */
export function memberKind(node: ParseNode): MemberKind | null {
  if (node.type === 'FieldDefinition') return 'field';
  if (node.type === 'AbstractMethodDefinition') return node.Accessor ?? 'method';
  if (node.type === 'MethodDefinition') return node.PropertySetParameterList ? 'set' : node.UniqueFormalParameters ? 'method' : 'get';
  return ['GeneratorMethod', 'AsyncMethod', 'AsyncGeneratorMethod'].includes(node.type) ? 'method' : null;
}

/** A generator method's call returns its carrier, including shorthand yields. */
export function normalizedMemberType(node: ParseNode, type: Known): Known {
  if (type?.Kind !== 'function' || (node.type !== 'GeneratorMethod' && node.type !== 'AsyncGeneratorMethod')) return type;
  return { ...type, Signatures: type.Signatures.map((signature) => ({ ...signature,
    Return: signature.Return ? generatorDeclaredType(signature.Return, node.type === 'AsyncGeneratorMethod') : null,
  })) };
}

export function addMemberContract(members: MemberContract[], member: MemberContract): void {
  const index = members.findIndex((prior) => prior.key === member.key && prior.static === member.static && prior.kind === member.kind);
  const prior = members[index];
  if (prior?.kind === 'method' && prior.type?.Kind === 'function' && member.type?.Kind === 'function') {
    members[index] = { ...member, mixedMethodGroup: prior.mixedMethodGroup || !ordinaryTypedMethod(prior.Declaration, true)
      || !ordinaryTypedMethod(member.Declaration, true), type: { Kind: 'function', Signatures: [...prior.type.Signatures, ...member.type.Signatures] } };
  } else if (index >= 0) members[index] = { ...prior, ...member };
  else members.push(member);
}

/** The function type of one signature, without the self `this` a class gives it. */
function armType(signature: SignatureRecord): TypeRecord {
  return { Kind: 'function', Signatures: [{ ...signature, ThisType: undefined }] } as unknown as TypeRecord;
}

/** Compare one implementing body with one abstract call contract. */
export function ImplementsMethodSignature(body: SignatureRecord, obligation: SignatureRecord): boolean {
  return IsSubtype(armType(body), armType(obligation), []);
}

/** #sec-typed-classes: one arm overrides another by its parameter types alone. */
function sameParameterTypes(a: { Parameters: readonly { Type?: Known }[] }, b: { Parameters: readonly { Type?: Known }[] }): boolean {
  return a.Parameters.length === b.Parameters.length
    && a.Parameters.every((p, i) => (!p.Type || !b.Parameters[i]!.Type ? !p.Type && !b.Parameters[i]!.Type : SameType(p.Type, b.Parameters[i]!.Type)));
}

/**
 * The chain is nearest first; unknown types defer signature compatibility.
 *
 * #sec-abstract-classes with README "Methods and Inheritance" (Question BX):
 * an abstract method's obligation is one per arm. An own arm with an abstract
 * arm's parameter types overrides it, and is refused where it does not accept
 * what the abstract arm accepts. An arm with other parameter types is an
 * overload beside it, not an implementation of it. A class not declared
 * `abstract` must discharge every abstract arm with a compatible arm declared
 * below it, a compatible full signature; an unannotated method declares
 * nothing, and discharges every arm of its name.
 */
export function abstractMemberViolation(chain: readonly (readonly MemberContract[])[], isAbstract: boolean): { kind: 'missing' | 'signature', key: string | SymbolValue } | null {
  const own = chain[0] ?? [];
  for (const member of own) {
    if (member.kind === 'field') continue;
    const inherited = chain.slice(1).flat().find((prior) => prior.key === member.key && prior.static === member.static && prior.kind === member.kind);
    if (!inherited?.abstract || !member.type || !inherited.type) continue;
    if (member.kind === 'method' && member.type.Kind === 'function' && inherited.type.Kind === 'function') {
      for (const arm of member.type.Signatures) {
        for (const obligation of inherited.type.Signatures) {
          if (sameParameterTypes(arm, obligation) && !IsSubtype(armType(arm), armType(obligation), [])) return { kind: 'signature', key: member.key };
        }
      }
    } else if (!IsSubtype(member.type, inherited.type, [])) {
      return { kind: 'signature', key: member.key };
    }
  }
  if (isAbstract) return null;
  for (const [index, level] of chain.entries()) {
    for (const obligation of level) {
      if (!obligation.abstract) continue;
      if (chain.some((members) => members.some((member) => member.kind === 'field'
        && member.key === obligation.key && member.static === obligation.static))) return { kind: 'missing', key: obligation.key };
      // The nearest declaration of the name decides its kind, and an abstract
      // redeclaration nearer than this one governs in its place.
      const nearer = chain.slice(0, index);
      if (nearer.some((members) => members.some((member) => member.abstract && member.key === obligation.key
        && member.static === obligation.static && member.kind === obligation.kind))) continue;
      let decided = false;
      for (const members of nearer) {
        const declarations = members.filter((member) => member.key === obligation.key && member.static === obligation.static);
        if (declarations.length === 0) continue;
        if (!declarations.some((member) => member.kind === obligation.kind)) return { kind: 'missing', key: obligation.key };
        decided = true;
        break;
      }
      if (!decided) return { kind: 'missing', key: obligation.key };
      const implementations = nearer.flat().filter((member) => member.key === obligation.key && member.static === obligation.static
        && member.kind === obligation.kind && !member.abstract);
      if (obligation.kind !== 'method' || obligation.type?.Kind !== 'function') {
        if (implementations.length === 0) return { kind: 'missing', key: obligation.key };
        continue;
      }
      for (const required of obligation.type.Signatures) {
        const discharged = implementations.some((member) => !member.type || member.type.Kind !== 'function'
          || member.type.Signatures.some((arm) => sameParameterTypes(arm, required) || ImplementsMethodSignature(arm, required)));
        if (!discharged) return { kind: 'missing', key: obligation.key };
      }
    }
  }
  return null;
}

export interface FieldContract {
  readonly type: NonNullable<Known>;
  readonly readonly: boolean;
  readonly protected: boolean;
  readonly controls?: import('./layout.mts').FieldControls;
}

/** Unknown layout controls defer; established storage types are invariant. */
export function sameFieldContract(a: FieldContract, b: FieldContract): boolean {
  return SameType(a.type, b.type) && a.readonly === b.readonly && a.protected === b.protected
    && (!a.controls || !b.controls || (['align', 'offset', 'offsetBit', 'endian'] as const)
      .every((key) => a.controls![key] === b.controls![key]));
}

/** Own storage wins over prototype declarations. Otherwise the final data
 * descriptor or accessor pair determines what an ordinary read obtains. */
export function instanceMemberParts(group: readonly MemberContract[]) {
  const fields = group.filter((m) => m.Declaration?.type === 'FieldDefinition' && !m.Declaration.accessor);
  const field = fields.find((m) => m.type) ?? fields.at(-1);
  if (field) return { field };
  const lastMethod = group.findLastIndex((m) => m.kind === 'method');
  const lastAccessor = group.findLastIndex((m) => m.kind !== 'method');
  if (lastMethod > lastAccessor) return { methods: group.slice(lastAccessor + 1) };
  const pair = group.slice(lastMethod + 1);
  return { getter: pair.findLast((m) => m.kind === 'get' || m.kind === 'field'),
    setter: pair.findLast((m) => m.kind === 'set' || (m.kind === 'field' && !m.readonly)) };
}

export function replacementRead(parts: ReturnType<typeof instanceMemberParts>): Known {
  if (parts.methods) return null;
  if (parts.field) return parts.field.type;
  if (!parts.getter) return parts.setter ? makePrimitive('undefined') : null;
  if (parts.getter.kind === 'field') return parts.getter.type;
  const signature = parts.getter.type?.Kind === 'function' ? parts.getter.type.Signatures[0] : undefined;
  return signature?.Return ?? signature?.InferredReturn ?? null;
}

/** Describe the actual member-call receiver for an explicit this contract. */
export function memberCallReceiver(chain: readonly (readonly MemberContract[])[], receiver?: Known): TypeRecord {
  // Runtime specialization has resolved the field records even when the
  // published declaration still names parameters. Rebuild only the read view
  // needed by an explicit receiver contract; no property is read from a value.
  const members = chain.flat().filter((member) => !member.static);
  const keys = new Set(members.map((member) => member.key));
  const shape: NonNullable<Known> = { Kind: 'object', IndexSignatures: [], Properties: [...keys].map((key) => {
    const declarations = members.filter((member) => member.key === key);
    const field = declarations.find((member) => member.kind === 'field');
    const member = field ?? declarations.find((member) => member.kind !== 'set') ?? declarations[0]!;
    const type = member.kind === 'get' && member.type?.Kind === 'function'
      ? member.type.Signatures[0]?.Return : member.type;
    return { key, type: type ?? { Kind: 'any' }, optional: false,
      readonly: field ? !!field.readonly : member.kind === 'method' || !declarations.some((part) => part.kind === 'set') };
  }) };
  return receiver?.Kind === 'nominal' ? { ...receiver, Structure: shape } : shape;
}

/** A member call supplies the actual receiver. Retain only the arms that
 * accept it, then compare their ordinary argument and result contracts. */
type MemberReceiver = Known | (() => Known) | undefined;

export function callableOnReceiver(type: TypeRecord, receiver: MemberReceiver): TypeRecord {
  if (type.Kind === 'union') return { ...type, Members: type.Members.map((arm) => callableOnReceiver(arm, receiver)) };
  if (type.Kind !== 'function' || !type.Signatures.some((arm) => arm.ThisType)) return type;
  return { ...type, Signatures: type.Signatures
    .filter(({ ThisType }) => {
      if (!ThisType || (ThisType.Kind === 'nominal' && ThisType.Declaration.type === ('SelfThisMarker' as string))) return true;
      const actual = typeof receiver === 'function' ? receiver() : receiver;
      return !actual || mentionsTypeParameter(ThisType) || mentionsTypeParameter(actual) || IsAssignable(actual, ThisType);
    })
    .map((arm) => ({ ...arm, ThisType: undefined })) };
}

/** Signature-local parameters are bound even before any particular method
 * call. Only a free class or enclosing parameter needs specialization here. */
function openMethodSignature(signature: SignatureRecord): boolean {
  const type = armType(signature);
  if (!signature.TypeParameters?.length) return mentionsTypeParameter(type);
  const locals = new Map<string, TypeRecord>(signature.TypeParameters.map((formal) => [formal.Name, { Kind: 'any' }]));
  return mentionsTypeParameter(substituteTypeParameters(type, locals));
}

/** A gradual input defers that position. It cannot discharge another arm's
 * concrete type. A union-valued read must meet the promise on every branch. */
export function replacementMethodMismatch(supplied: Known | undefined, method: Known, receiver?: MemberReceiver): boolean {
  if (!supplied || supplied.Kind === 'any' || method?.Kind !== 'function') return false;
  if (supplied.Kind === 'union') return supplied.Members.some((arm) => replacementMethodMismatch(arm, method, receiver));
  if (supplied.Kind === 'function' ? supplied.Signatures.some(openMethodSignature) : mentionsTypeParameter(supplied)) return false;
  const candidate = callableOnReceiver(supplied, receiver);
  return method.Signatures.some((signature) => {
    const promised = armType(signature);
    return !openMethodSignature(signature) && !IsSubtype(candidate, promised, []);
  });
}

/** For a dynamically discovered accessor, preserve the earlier field
 * read/write checks. The declaration-level field/accessor kind rule is separate. */
export function fieldAccessorMismatch(field: MemberContract, parts: ReturnType<typeof instanceMemberParts>): boolean {
  if (!field.type || field.type.Kind === 'any' || mentionsTypeParameter(field.type)) return false;
  const { getter, setter } = parts;
  const read = getter && replacementRead(parts);
  if (read && read.Kind !== 'any' && !mentionsTypeParameter(read) && !IsSubtype(field.type, read, [])) return true;
  const write = setter?.kind === 'field' ? setter.type : setter?.type?.Kind === 'function' ? setter.type.Signatures[0]?.Parameters[0]?.Type : null;
  return !!write && write.Kind !== 'any' && !mentionsTypeParameter(write) && (!!field.readonly || !IsSubtype(write, field.type, []));
}

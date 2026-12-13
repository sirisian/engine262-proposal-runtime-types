import { EntryContractImplied, type EntryPredicate } from './entry-predicate-contracts.mts';
import { RegisteredNominalConversion } from './ordinary-conversions.mts';
import { Value } from '../value.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { dependentWitnesses, directInferenceEvidence, directOverloadBindings } from './direct-overload-inference.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { joinTypes } from './logical-types.mts';
import { ContractFormals, ContractReadsCall } from './contract-parameters.mts';
import { HasMethodTypeInputs, MethodSelector, MethodSelectorCovers } from './method-selectors.mts';
import { sameConstructParameter } from './callable-shapes.mts';
import { admitsMissingValue } from './reference-rest.mts';
import { resolveOverloadByTypes, type OverloadResolution, type OverloadSignature } from './overloads.mts';
import { IsAssignable, IsSubtype, OverrideParametersSubtype, SameType, SignatureNarrowingsSubtype } from './relations.mts';
import { AbstractMethodDeclaration, ImplementedAbstractMethods, MethodContractDeclaration, builtinTypeRecord, makePrimitive, substituteFreeTypeParameters, mentionsTypeParameter, type Known, type ParameterRecord, type SignatureRecord, type TypeRecord } from './records.mts';

/** #sec-typed-classes: one arm overrides another by its parameter types alone. */
export const sameParameterTypes = (x: SignatureRecord, y: SignatureRecord): boolean => x.Parameters.length === y.Parameters.length
  && (x.Parameters as readonly ParameterRecord[]).every((p, i) => sameConstructParameter(p.Type ?? null, (y.Parameters as readonly ParameterRecord[])[i]?.Type ?? null));

/** Width of the simple required class prefix used by a displaced result.
 * Remaining fixed by-value parameters can be required, then optional/defaulted. */
export function classResultPrefix(parameters: readonly ParameterRecord[], declaration?: ParseNode): number {
  if (!declaration || HasMethodTypeInputs(declaration)) return 0;
  const formals = ContractFormals(declaration);
  if (formals.length !== parameters.length) return 0;
  let required = 0;
  let hasOptional = false;
  for (const [i, parameter] of parameters.entries()) {
    const formal = formals[i], type = parameter.Type;
    if (formal.type !== 'SingleNameBinding' || parameter.Rest || parameter.Ref || !type
        || type.Kind === 'reference' || type.Kind === 'any' || mentionsTypeParameter(type)) return 0;
    if (parameter.Optional || parameter.DeclaredDefault || parameter.Initial !== undefined || formal.Initializer) {
      hasOptional = true;
    } else {
      if (hasOptional) return 0;
      if (i === required && type.Kind === 'nominal'
          && (type.Declaration.type === 'ClassDeclaration' || type.Declaration.type === 'ClassExpression')) required++;
    }
  }
  return required;
}

const missingType = makePrimitive('undefined');
const liveParameterType = (p: ParameterRecord) => p.Optional && !p.DeclaredDefault && p.Initial === undefined
  ? joinTypes(p.Type, missingType) : p.Type;

/** Result clauses read the binding after initialization and body reassignment. */
export function resultParameterSubtype(base: ParameterRecord, next: ParameterRecord): boolean {
  return IsSubtype(liveParameterType(next), liveParameterType(base), []);
}

/** The isolated positional witness used when comparing inherited entries. */
export function requiredClassParameter(parameters: SignatureRecord['Parameters'], declaration?: ParseNode): Extract<TypeRecord, { Kind: 'nominal' }> | undefined {
  const type = parameters[0]?.Type;
  return parameters.length === 1 && type?.Kind === 'nominal' && classResultPrefix(parameters, declaration) === 1 ? type : undefined;
}

// Rank a concrete class witness in both complete fixed groups. A shadowed
// broad arm cannot establish a strengthening. Named calls can expose an old
// winner which the positional route hides.
export function preservesClassEntries(
  own: readonly { signature: SignatureRecord, effective: readonly EntryPredicate[], stated?: EntryPredicate }[],
  inherited: readonly { signature: SignatureRecord, effective: readonly EntryPredicate[] }[],
): boolean {
  if (!inherited.length || !own.some((arm) => arm.stated)) return true;
  const all = [...own, ...inherited];
  if (all.some(({signature: s}) => s.Untyped || HasMethodTypeInputs(s[MethodContractDeclaration])
      || s.Parameters.some((p) => p.Ref || p.Rest || !p.Type))) return true;
  const group = (rows: readonly {signature: SignatureRecord}[]) => rows.map(({signature}, i): OverloadSignature => ({
    Function: Value(i), Parameters: signature.Parameters, ReturnType: signature.Return ?? undefined,
  }));
  const effective = [...own, ...inherited.filter((old) => !own.some((arm) => sameParameterTypes(arm.signature, old.signature)))];
  const before = group(inherited), after = group(effective);
  for (const {signature} of all) {
    const witness = requiredClassParameter(signature.Parameters, signature[MethodContractDeclaration]);
    if (!witness || (witness.Declaration as ParseNode.ClassDeclaration).ClassModifiers?.includes('abstract')) continue;
    for (const name of new Set([undefined, ...all.map((arm) => arm.signature.Parameters[0]?.Name)])) {
      const choose = (candidates: OverloadSignature[]) => resolveOverloadByTypes(candidates, [witness], undefined, [witness], undefined,
        name === undefined ? undefined : [{name}], undefined, (_, target) => RegisteredNominalConversion(witness, target) === 'found');
      const prior = choose(before), now = choose(after);
      if (prior.Kind !== 'resolved' || now.Kind !== 'resolved') continue;
      const base = inherited[before.indexOf(prior.Signature)];
      const child = own[after.indexOf(now.Signature)];
      if (child?.stated && !sameParameterTypes(base.signature, child.signature)
          && base.effective.some((entry) => !EntryContractImplied(entry, child.stated!))) return false;
    }
  }
  return true;
}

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

export function coversPublishedSelector(replacement: SignatureRecord, inherited: SignatureRecord): boolean {
  const next = MethodSelector(replacement[MethodContractDeclaration]);
  return !!next && sameParameterTypes(replacement, inherited) && MethodSelectorCovers(next, MethodSelector(inherited[MethodContractDeclaration]));
}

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

/** A literal verdict or identity of two known Type Objects needs no call to
 * the predicate. Anything else must establish its own applicability. */
function admitsGenericWitness(arm: SignatureRecord, bindings: ReadonlyMap<string, TypeRecord>, intrinsic?: (arm: SignatureRecord) => boolean): boolean {
  const source = arm[MethodContractDeclaration] as { WhereClauses?: readonly ParseNode.WhereClause[] } | undefined;
  const unwrap = (node: ParseNode): ParseNode => {
    while (node.type === 'ParenthesizedExpression') node = node.Expression;
    return node;
  };
  const typeOf = (operand: ParseNode) => {
    const node = unwrap(operand);
    if (node.type !== 'IdentifierReference') return undefined;
    const binding = ResolveBindingDeclaration(node, node.name);
    if (binding) return binding.kind === 'type-parameter' ? bindings.get(node.name) : undefined;
    const builtin = builtinTypeRecord(node.name);
    return builtin?.Kind === 'primitive' && !builtin.Arguments.length ? builtin : undefined;
  };
  return (source?.WhereClauses ?? []).every((clause) => {
    if (ContractReadsCall(clause)) return true;
    const condition = unwrap(clause.RefinementPredicate as ParseNode);
    if (condition.type === 'BooleanLiteral') return condition.value;
    if (condition.type === 'CallExpression' && condition.Arguments.length === 2) {
      const callee = unwrap(condition.CallExpression);
      if (callee.type !== 'MemberExpression' || callee.MemberExpression?.type !== 'IdentifierReference'
          || callee.MemberExpression.name !== 'Reflect' || callee.IdentifierName?.name !== 'isAssignable'
          || ResolveBindingDeclaration(callee, 'Reflect') || !intrinsic?.(arm)) return false;
      const left = typeOf(condition.Arguments[0]), right = typeOf(condition.Arguments[1]);
      return !!left && !!right && IsAssignable(left, right);
    }
    if (condition.type !== 'EqualityExpression' || (condition.operator !== '===' && condition.operator !== '!==')) return false;
    const left = typeOf(condition.EqualityExpression), right = typeOf(condition.RelationalExpression);
    return !!left && !!right && SameType(left, right) === (condition.operator === '===');
  });
}

/** A concrete call domain of either independently callable arm can witness a
 * change of winner. Close each generic from the same supplied types before
 * comparing results. A specialization filter can exclude that binding. */
function directGenericConflict(mine: SignatureRecord, theirs: SignatureRecord, select: Selection, intrinsic?: (arm: SignatureRecord) => boolean): Conflict | undefined {
  const arms = [mine, theirs];
  if (arms.some((arm) => arm.Untyped || arm.Narrows?.length
      || arm.Parameters.some((p) => !p.Type || p.Optional || p.Rest || p.Ref || p.Initial !== undefined))) return undefined;
  const choices = arms.map((arm) => ({ Parameters: arm.Parameters, TypeParameters: arm.TypeParameters, Function: Value.undefined }));
  const inputs = arms.map((arm) => arm.Parameters.map((p) => p.Type));
  const dependent = dependentWitnesses(inputs[0], inputs[1], mine.TypeParameters ?? [], theirs.TypeParameters ?? []);
  for (const witness of [...inputs.filter((row) => row.every(directInferenceEvidence)), ...dependent.flat()]) {
    const closed = arms.map((arm) => {
      const result = arm.Return ?? arm.InferredReturn;
      if (!result || result.Kind === 'any') return undefined;
      if (!arm.TypeParameters?.length) return mentionsTypeParameter(result) ? undefined : result;
      const bindings = directOverloadBindings(arm.TypeParameters, arm.Parameters.map((p) => p.Type), witness, dependent.length > 0);
      if (!bindings || !admitsGenericWitness(arm, bindings, intrinsic)) return undefined;
      const type = substituteFreeTypeParameters(result, bindings, arm.TypeParameters.map((p) => p.Declaration));
      return type && !mentionsTypeParameter(type) ? type : undefined;
    });
    if (!closed[0] || !closed[1] || choices.some((arm) => select([arm], witness, true).Kind !== 'resolved')) continue;
    const winner = select(choices, witness);
    if (winner.Kind === 'ambiguous') return { kind: 'ambiguous' };
    if (winner.Kind !== 'resolved') continue;
    const derivedWins = winner.Signature === choices[0];
    const won = derivedWins ? closed[0] : closed[1], lost = derivedWins ? closed[1] : closed[0];
    if (!IsSubtype(won, lost, [])) return { kind: 'result', derivedWins, won, lost };
  }
  return undefined;
}

/** Compare both winners using the language's ordinary overload ranking. */
export function inheritedArmConflict(mine: SignatureRecord, theirs: SignatureRecord,
  select: Selection = (choices, types) => resolveOverloadByTypes(choices, types), intrinsic?: (arm: SignatureRecord) => boolean): Conflict | undefined {
  if (theirs[AbstractMethodDeclaration] && mine[ImplementedAbstractMethods]?.includes(theirs[AbstractMethodDeclaration])) return undefined;
  if (!mine.Untyped && !theirs.Untyped
      && !mine.TypeParameters?.length && !theirs.TypeParameters?.length
      && ((!mine.Return && !theirs.Return) || (mine.Return && theirs.Return && SameType(mine.Return, theirs.Return)))
      && [...mine.Parameters, ...theirs.Parameters].every((p) => p.Type)
      && ambiguousOnOmittedTail(mine.Parameters, theirs.Parameters)) {
    return { kind: 'ambiguous' };
  }
  if (mine.TypeParameters?.length || theirs.TypeParameters?.length) return directGenericConflict(mine, theirs, select, intrinsic);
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

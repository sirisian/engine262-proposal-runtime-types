import type { ParseNode } from '../parser/ParseNode.mts';
import { Value } from '../value.mts';
import { dependentWitnesses, directInferenceEvidence, directOverloadBindings, knownEmptyInput, nominalClass } from './direct-overload-inference.mts';
import { resolveOverloadByTypes } from './overloads.mts';
import { makePrimitive, mentionsTypeParameter, substituteFreeTypeParameters, substituteTypeParameters, type Known, type SignatureRecord, type TypeParameterRecord, type TypeRecord } from './records.mts';
import { IsAssignable, IsSubtype, SameType } from './relations.mts';
import { SubstituteTypeArguments } from './runtime.mts';

interface Declaration {
  parameters: readonly Known[];
  writtenReturn: boolean;
  returnType: Known;
  constraints: readonly Known[];
  defaults: readonly Known[];
  node: ParseNode;
}

interface Arm {
  inputs: readonly TypeRecord[];
  result: TypeRecord;
  binders: readonly TypeParameterRecord[];
  declaration: Declaration;
  signature: SignatureRecord;
}

interface Conflict {
  wider: TypeRecord;
  narrower: TypeRecord;
}

function fixedArm(signature: SignatureRecord, declaration: Declaration): Arm | undefined {
  const { parameters, returnType, writtenReturn, node } = declaration;
  if (!writtenReturn || !returnType || returnType.Kind === 'any' || signature.ThisType || signature.Narrows?.length
      || (node as { WhereClauses?: readonly unknown[] }).WhereClauses?.length
      || !parameters.length || !parameters.every((t): t is TypeRecord => !!t && t.Kind !== 'any' && !knownEmptyInput(t))
      || signature.Parameters.some((p) => p.Optional || p.Rest || p.Ref || p.Initial !== undefined)) return undefined;
  const binders = signature.TypeParameters ?? [];
  if (binders.some((p) => p.Kind !== 'type' || p.Variadic || p.Arity !== 0)) return undefined;
  return { inputs: parameters, result: returnType, binders, declaration, signature };
}

function isBinder(type: TypeRecord, binder: TypeParameterRecord): boolean {
  return type.Kind === 'parameter' && type.Name === binder.Name
    && (!type.CapturedDeclaration || type.CapturedDeclaration === binder.Declaration);
}

function candidate(arm: Arm, inputs: readonly TypeRecord[] = arm.inputs) {
  return { Parameters: arm.signature.Parameters.map((p, i) => ({ ...p, Type: inputs[i] })),
    TypeParameters: inputs === arm.inputs ? arm.binders : undefined, Function: Value.undefined };
}

/** On the wider call T is inferred from the ancestor. The concrete arm wins
 * on the subclass. Its result owes the promise of that wider instantiation. */
function fallbackConflict(generic: Arm, concrete: Arm): Conflict | undefined {
  if (generic.binders.length !== 1 || concrete.binders.length || mentionsTypeParameter(concrete.result)
      || concrete.inputs.some((t) => mentionsTypeParameter(t))) return undefined;
  const openResult = mentionsTypeParameter(generic.result);
  if (!openResult && IsSubtype(concrete.result, generic.result, [])) return undefined;
  const [binder] = generic.binders;
  const pivot = generic.inputs.findIndex((t) => isBinder(t, binder));
  if (pivot < 0 || !generic.inputs.every((t, i) => i === pivot || (!mentionsTypeParameter(t) && SameType(t, concrete.inputs[i])))) return undefined;
  const specific = concrete.inputs[pivot];
  if (!nominalClass(specific) || !specific.Base) return undefined;
  const bound = generic.declaration.constraints[0];
  if (binder.ConstraintNode && (!bound || !nominalClass(bound) || mentionsTypeParameter(bound))) return undefined;
  const wide = candidate(generic), narrow = candidate(concrete);
  const signatures = [wide, narrow];
  const selects = (args: readonly TypeRecord[], expected: typeof wide) => {
    const choice = resolveOverloadByTypes(signatures, args);
    return choice.Kind === 'resolved' && choice.Signature === expected;
  };
  if (!selects(concrete.inputs, narrow)) return undefined;
  const args = [...concrete.inputs];
  const seen = new Set([specific.Declaration]);
  let child = specific;
  while (child.Base && nominalClass(child.Base) && !child.UnresolvedHeritage && !child.PendingHeritageArguments) {
    const base = child.Base;
    if (seen.has(base.Declaration)) break;
    seen.add(base.Declaration);
    child = base;
    if (mentionsTypeParameter(base) || (bound && !IsSubtype(base, bound, []))) continue;
    args[pivot] = base;
    if (!selects(args, wide)) continue;
    const promise = openResult ? substituteTypeParameters(generic.result, new Map([[binder.Name, base]])) : generic.result;
    if (promise && promise.Kind !== 'any' && !mentionsTypeParameter(promise) && !IsSubtype(concrete.result, promise, [])) {
      return { wider: promise, narrower: concrete.result };
    }
  }
  return undefined;
}

// A direct inferred result can range over two disjoint inhabited types.
// Keep the actual types for the diagnostic. Equal binders always receive
// the same type on the two sides, even if their local names differ.
function sharedResultConflict(wide: Arm, narrow: Arm, bindings: ReadonlyMap<TypeParameterRecord, TypeRecord | Set<TypeParameterRecord>>): Conflict | undefined {
  const result = (arm: Arm): TypeRecord | Set<TypeParameterRecord> | undefined => {
    if (!mentionsTypeParameter(arm.result)) return arm.result;
    const i = arm.binders.findIndex((p) => isBinder(arm.result, p));
    if (i < 0) return undefined;
    return bindings.get(arm.binders[i]) ?? arm.declaration.defaults[i] ?? undefined;
  };
  const w = result(wide), n = result(narrow);
  if (w === undefined || n === undefined || w === n
      || (!(w instanceof Set) && w.Kind === 'any') || (!(n instanceof Set) && n.Kind === 'any')) return undefined;
  if (!(w instanceof Set) && !(n instanceof Set)) {
    return IsSubtype(n, w, []) ? undefined : { wider: w, narrower: n };
  }
  const fixed = w instanceof Set ? n : w;
  if (!(fixed instanceof Set) && fixed.Kind !== 'primitive' && !nominalClass(fixed)) return undefined;
  const boolean = makePrimitive('boolean'), string = makePrimitive('string');
  for (const [wideBinding, narrowBinding] of [[boolean, string], [string, boolean]]) {
    const wider = w instanceof Set ? wideBinding : w;
    const narrower = n instanceof Set ? narrowBinding : n;
    if (!IsSubtype(narrower, wider, [])) return { wider, narrower };
  }
  return undefined;
}

/** Shared generic inputs can take the same type at both calls. They contribute
 * identical fixed positions. A binder without an input needs an actual default
 * for these implicit calls. */
function sharedInputs(a: Arm, b: Arm) {
  if ([a, b].some((arm) => arm.binders.some((p) => p.ConstraintNode))) return undefined;
  const left = [...a.inputs], right = [...b.inputs];
  const groups = new Map<TypeParameterRecord, Set<TypeParameterRecord>>();
  const names = [a, b].map((arm) => new Map(arm.binders.map((p) => [p.Name, p])));
  const positions = new Map<number, TypeParameterRecord>();
  const anchors: { binder: TypeParameterRecord, type: TypeRecord, arm: Arm }[] = [];
  for (let i = 0; i < left.length; i += 1) {
    const l = left[i], r = right[i];
    const x = l.Kind === 'parameter' ? names[0].get(l.Name) : undefined;
    const y = r.Kind === 'parameter' ? names[1].get(r.Name) : undefined;
    if ((x ? !isBinder(l, x) : mentionsTypeParameter(l)) || (y ? !isBinder(r, y) : mentionsTypeParameter(r))) return undefined;
    const binder = x ?? y;
    if (!binder) continue;
    positions.set(i, binder);
    if (!x || !y) {
      if (!groups.has(binder)) groups.set(binder, new Set([binder]));
      anchors.push({ binder, type: x ? r : l, arm: x ? a : b });
      continue;
    }
    // A repeated occurrence connects the bindings at both receiving
    // positions. Merge the smaller group so each binder moves logarithmically.
    let xs = groups.get(x) ?? new Set([x]), ys = groups.get(y) ?? new Set([y]);
    if (xs !== ys) {
      if (xs.size < ys.size) [xs, ys] = [ys, xs];
      for (const p of ys) {
        xs.add(p);
        groups.set(p, xs);
      }
      groups.set(x, xs);
      groups.set(y, xs);
    }
  }
  if ([a, b].some((arm) => arm.binders.some((p, i) => !groups.has(p)
    && (!arm.declaration.defaults[i] || mentionsTypeParameter(arm.declaration.defaults[i]))))) return undefined;
  const known = new Map<Set<TypeParameterRecord>, TypeRecord>();
  for (const { binder, type } of anchors) {
    const group = groups.get(binder)!;
    const previous = known.get(group);
    if (previous && !SameType(previous, type)) return undefined;
    known.set(group, type);
  }
  const bindings = new Map<TypeParameterRecord, TypeRecord | Set<TypeParameterRecord>>();
  for (const [p, group] of groups) bindings.set(p, known.get(group) ?? group);
  const representative = makePrimitive('boolean');
  for (const [i, p] of positions) left[i] = right[i] = known.get(groups.get(p)!) ?? representative;
  return { left, right, bindings, anchoredArms: new Set(anchors.map((entry) => entry.arm)) };
}

function sharedInputConflict(a: Arm, b: Arm): Conflict | undefined {
  const evidence = sharedInputs(a, b);
  if (!evidence) return undefined;
  const { left, right, bindings, anchoredArms } = evidence;
  const rows = [candidate(a, left), candidate(b, right)];
  const winner = (args: readonly TypeRecord[]) => {
    const choice = resolveOverloadByTypes(rows, args);
    return choice.Kind === 'resolved' ? choice.Signature : undefined;
  };
  for (const [wide, narrow, ws, ns, w, n] of [[a, b, left, right, 0, 1], [b, a, right, left, 1, 0]] as const) {
    // The concrete arm has at least the generic arm's written specificity at
    // every companion position. The reverse arrangement can keep one winner.
    if (anchoredArms.has(narrow)) continue;
    let strict = false;
    const aligned = ns.every((type, i) => {
      const other = ws[i];
      if (SameType(type, other)) return true;
      if (!nominalClass(type) || !nominalClass(other) || type.Declaration === other.Declaration || !IsSubtype(type, other, [])) return false;
      strict = true;
      return true;
    });
    if (aligned && strict && winner(ws) === rows[w] && winner(ns) === rows[n]) return sharedResultConflict(wide, narrow, bindings);
  }
  return undefined;
}

function directResult(arm: Arm, args: readonly TypeRecord[], dependent = false): TypeRecord | undefined {
  const bindings = directOverloadBindings(arm.binders, arm.inputs, args, dependent);
  if (!bindings) return undefined;
  if (!mentionsTypeParameter(arm.result)) return arm.result;
  if (dependent) {
    const applied = substituteFreeTypeParameters(arm.result, bindings, arm.binders.map((p) => p.Declaration));
    return applied && !mentionsTypeParameter(applied) && applied.Kind !== 'any' ? applied : undefined;
  }
  if (arm.result.Kind === 'parameter' && arm.binders.some((p) => isBinder(arm.result, p))) return bindings.get(arm.result.Name);
  return undefined;
}

/** Hold the closed data inputs fixed across a genuine change of winner.
 * Use the original signatures so inferred positions retain their rank. */
function dependentInputConflict(a: Arm, b: Arm): Conflict | undefined {
  if (!a.inputs.some((t, i) => nominalClass(t) && nominalClass(b.inputs[i]) && t.Declaration !== b.inputs[i].Declaration)) return undefined;
  const rows = [candidate(a), candidate(b)];
  for (const [x, y] of dependentWitnesses(a.inputs, b.inputs, a.binders, b.binders)) {
    for (const [wide, narrow, first, second, w, n] of [[a, b, x, y, 0, 1], [b, a, y, x, 1, 0]] as const) {
      let strict = false;
      const aligned = first.every((t, i) => {
        const u = second[i];
        if (SameType(t, u)) return true;
        if (!nominalClass(t) || !nominalClass(u) || t.Declaration === u.Declaration || !IsSubtype(u, t, [])) return false;
        strict = true;
        return true;
      });
      if (!strict || !aligned) continue;
      const wider = directResult(wide, first, true), narrower = directResult(narrow, second, true);
      if (!wider || !narrower || IsSubtype(narrower, wider, [])) continue;
      const from = resolveOverloadByTypes(rows, first), to = resolveOverloadByTypes(rows, second);
      if (from.Kind === 'resolved' && from.Signature === rows[w] && to.Kind === 'resolved' && to.Signature === rows[n]) return { wider, narrower };
    }
  }
  return undefined;
}

/** Keep the supplied companion at each position. A repeated binder can
 * receive different types, and each arm computes its own join from that list. */
function anchoredInputConflict(wide: Arm, narrow: Arm): Conflict | undefined {
  const wider = [...wide.inputs], narrower = [...narrow.inputs];
  const free: number[] = [];
  let refined = false, anchored = false;
  for (let i = 0; i < wider.length; i += 1) {
    const w = wider[i], n = narrower[i];
    if (w.Kind === 'parameter' && n.Kind === 'parameter') {
      free.push(i);
      continue;
    }
    // A union can be inferred from several actual values. A union formal
    // alone supplies no runtime value having that union as its exact type.
    if ([w, n].some((t) => t.Kind !== 'parameter' && (t.Kind === 'union' || !directInferenceEvidence(t)))) return undefined;
    if (w.Kind === 'parameter' || n.Kind === 'parameter') {
      const anchor = w.Kind === 'parameter' ? n : w;
      wider[i] = narrower[i] = anchor;
      anchored = true;
    } else if (!SameType(w, n)) {
      if (!nominalClass(w) || !nominalClass(n) || w.Declaration === n.Declaration || !IsSubtype(n, w, [])) return undefined;
      refined = true;
    }
  }
  if (!anchored || !refined) return undefined;
  const rows = [candidate(wide), candidate(narrow)];
  for (const name of free.length ? ['boolean', 'string'] : ['boolean']) {
    const representative = makePrimitive(name);
    for (const i of free) wider[i] = narrower[i] = representative;
    const w = directResult(wide, wider), n = directResult(narrow, narrower);
    if (!w || !n || w.Kind === 'any' || n.Kind === 'any' || IsSubtype(n, w, [])) continue;
    const first = resolveOverloadByTypes(rows, wider), second = resolveOverloadByTypes(rows, narrower);
    if (first.Kind === 'resolved' && first.Signature === rows[0] && second.Kind === 'resolved' && second.Signature === rows[1]) {
      return { wider: w, narrower: n };
    }
  }
  return undefined;
}

type ClassConversion = (source: TypeRecord, target: TypeRecord) => 'none' | 'found' | 'ambiguous';

/** Widen one actual class argument, retaining every companion. A usable
 * conversion can establish the wider promise. Only actual winners incur it. */
function conversionInputConflict(wide: Arm, narrow: Arm, conversion: ClassConversion): Conflict | undefined {
  if (!mentionsTypeParameter(wide.result) && !mentionsTypeParameter(narrow.result) && IsSubtype(narrow.result, wide.result, [])) return undefined;
  if (!wide.inputs.some(nominalClass)) return undefined;
  const args = [...narrow.inputs], free: number[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const w = wide.inputs[i], n = args[i];
    if ([w, n].some((t) => t.Kind !== 'parameter' && (t.Kind === 'union' || !directInferenceEvidence(t)))) return undefined;
    if (n.Kind !== 'parameter') continue;
    if (w.Kind === 'parameter') free.push(i);
    else args[i] = w;
  }
  if (!args.some((t) => nominalClass(t) && t.Base)) return undefined;
  const rows = [candidate(wide), candidate(narrow)];
  const wins = (types: readonly TypeRecord[], row: typeof rows[number]) => {
    const selected = resolveOverloadByTypes(rows, types, undefined, types, undefined, undefined, undefined,
      (i, target) => conversion(types[i], target) !== 'none');
    return selected.Kind === 'resolved' && selected.Signature === row;
  };
  for (const name of free.length ? ['boolean', 'string'] : ['boolean']) {
    for (const i of free) args[i] = makePrimitive(name);
    const n = directResult(narrow, args);
    if (!n || n.Kind === 'any' || !wins(args, rows[1])) continue;
    for (let i = 0; i < args.length; i += 1) {
      const pivot = args[i];
      if (!nominalClass(pivot)) continue;
      const wider = [...args], seen = new Set([pivot.Declaration]);
      let child = pivot;
      while (child.Base) {
        const base = SubstituteTypeArguments(child.Base, child.Declaration, child.Arguments);
        if (!nominalClass(base) || seen.has(base.Declaration) || !directInferenceEvidence(base)) break;
        seen.add(base.Declaration);
        child = base;
        wider[i] = base;
        let converted = false;
        const usable = wide.inputs.every((target, k) => {
          if (target.Kind === 'parameter' || IsAssignable(wider[k], target)) return true;
          if (conversion(wider[k], target) !== 'found') return false;
          converted = true;
          return true;
        });
        if (!usable || !converted) continue;
        const w = directResult(wide, wider);
        if (w && w.Kind !== 'any' && !IsSubtype(n, w, []) && wins(wider, rows[0])) return { wider: w, narrower: n };
      }
    }
  }
  return undefined;
}

/** Ordinary calls only. Specialized replacements have their owner's distinct
 * contract. An absent witness supplies no result obligation here. */
export function fixedOverloadResultConflict(first: SignatureRecord, firstDeclaration: Declaration,
  second: SignatureRecord, secondDeclaration: Declaration, conversion: ClassConversion): Conflict | undefined {
  if (first.Parameters.length !== second.Parameters.length) return undefined;
  const a = fixedArm(first, firstDeclaration), b = fixedArm(second, secondDeclaration);
  if (!a || !b || (!mentionsTypeParameter(a.result) && !mentionsTypeParameter(b.result) && SameType(a.result, b.result))) return undefined;
  if (a.binders.length || b.binders.length) {
    if (!a.binders.length || !b.binders.length) {
      const conflict = a.binders.length ? fallbackConflict(a, b) : fallbackConflict(b, a);
      if (conflict) return conflict;
    }
    const conflict = sharedInputConflict(a, b) ?? anchoredInputConflict(a, b) ?? anchoredInputConflict(b, a) ?? dependentInputConflict(a, b);
    if (conflict) return conflict;
  }
  return conversionInputConflict(a, b, conversion) ?? conversionInputConflict(b, a, conversion);
}

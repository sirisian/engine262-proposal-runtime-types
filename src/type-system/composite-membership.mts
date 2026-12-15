import { SameValue } from '../abstract-ops/testing-comparison.mts';
import { CompositeTypeRecordOf } from '../intrinsics/Composite.mts';
import { ObjectValue, type Value } from '../value.mts';
import { SubclassAddsStorageOver } from './layout.mts';
import { scalarDomain } from './literal-fit.mts';
import { compositeShapeOf, makePrimitive, UnderlyingOf, type TypeRecord } from './records.mts';
import { AreDisjoint, IsObjectSubtype, IsSubtype } from './relations.mts';
import { AppliedInterfaceStructure } from './runtime.mts';
import { AssignScalarRests, ScalarRestsOf } from './scalar-rests.mts';
import { TupleStorageSatisfies, TupleStorageShapeOf } from './tuple-storage.mts';

/** Evidence from a particular explicit creation. It cannot supply the shape,
 * a context for a fresh call, a type argument or a location contract. */
export type CompositeInput = (key: string, domain: TypeRecord) => Value | CompositeInput | undefined;
type Evidence = Value | CompositeInput | undefined;
type Pair = { from: TypeRecord, to: TypeRecord };

/** #sec-compositemembership. Runtime evidence comes exclusively from an
 * interned object's own immutable data. Never read through a retained Object. */
export function CompositeMembership(value: Value, target: TypeRecord): boolean {
  const source = CompositeTypeRecordOf(value);
  return !!source && matches(source, target, value, []);
}

/** At a checked by-value position an unknown payload can keep a candidate
 * alive. Only the value boundary can discharge that remaining obligation. */
export function PossibleCompositeMembership(source: TypeRecord, target: TypeRecord, input?: CompositeInput, defer?: () => void): boolean {
  return !!compositeShapeOf(source) && HasCompositeSingleton(target) && matches(source, target, input, [], defer);
}

/** #sec-composite-overload-results. A frozen value can have a more
 * precise shape than its static view. This possibility cannot admit a
 * call, confer a rank or establish a type argument. */
export function MayMatchComposite(source: TypeRecord, target: TypeRecord): boolean {
  if (source.Kind !== 'primitive' || source.Name !== 'Composite') return false;
  if (target.Kind === 'primitive' && target.Name === 'Composite' && !target.Arguments.length) return true;
  if (target.Kind === 'union') return target.Members.some((arm) => MayMatchComposite(source, arm));
  if (target.Kind === 'intersection') return target.Members.every((arm) => IsSubtype(source, arm, []) || MayMatchComposite(source, arm));
  if (target.Kind === 'nominal' && !target.LibraryName && target.Declaration.type === 'InterfaceDeclaration') {
    const structure = AppliedInterfaceStructure(target);
    return !!structure && structure.Kind === 'object' && MayMatchComposite(source, structure);
  }
  if (target.Kind === 'object' || target.Kind === 'tuple') {
    if (target.Kind === 'object' && (target.Call || target.Construct || target.ConstructFamilies?.length
        || target.IndexSignatures.length || target.Properties.some((p) => !p.readonly || (!p.optional && typeof p.key !== 'string')))) return false;
    target = makePrimitive('Composite', [target]);
  }
  return !!compositeShapeOf(target) && !AreDisjoint(source, target);
}

// A constrained tag can itself carry a refined scalar domain. Keep the
// entire base for the subtype test even when the primitive payload agrees.
function scalarBase(type: TypeRecord): boolean {
  while (type.Kind === 'parameterized') type = type.Base;
  return scalarDomain(UnderlyingOf(type));
}

function matches(from: TypeRecord, to: TypeRecord, input: Evidence, active: readonly Pair[], defer?: () => void): boolean {
  if (IsSubtype(from, to, [])) return true;
  // A repeated pair in static recursion is an outstanding obligation.
  // No cyclic value can occur here because a composite is frozen at birth.
  if (active.some((p) => p.from === from && p.to === to)) {
    if (input instanceof ObjectValue) return false;
    defer?.();
    return true;
  }
  const next = [...active, { from, to }];
  if (to.Kind === 'union') return to.Members.some((arm) => matches(from, arm, input, next, defer));
  if (to.Kind === 'intersection') return to.Members.every((arm) => matches(from, arm, input, next, defer));
  if (to.Kind === 'literal' && scalarBase(to.Base) && IsSubtype(from, to.Base, [])) {
    if (from.Kind === 'literal') return SameValue(from.Value, to.Value);
    if (from.Kind === 'union') {
      defer?.();
      return from.Members.some((m) => matches(m, to, input, next, defer));
    }
    if (input === undefined) {
      defer?.();
      return true;
    }
    return typeof input !== 'function' && SameValue(input, to.Value);
  }
  const shape = compositeShapeOf(from);
  if (!shape) return false;
  if (to.Kind === 'nominal' && !to.LibraryName && to.Declaration.type === 'InterfaceDeclaration') {
    const form = AppliedInterfaceStructure(to);
    return !!form && matches(from, form, input, next, defer);
  }
  const frozen = compositeShapeOf(to);
  const target = frozen ?? to;
  const member = (key: string | undefined, have: TypeRecord, want: TypeRecord): boolean => {
    // An index signature is a static description. Actual composites
    // always supply concrete keys and every matching key is checked.
    if (key === undefined) return matches(have, want, undefined, next, defer);
    if (input instanceof ObjectValue) {
      const field = input.properties.get(key)?.Value;
      return field !== undefined && matches(have, want, field, next);
    }
    return matches(have, want, typeof input === 'function' ? input(key, have) : undefined, next, defer);
  };
  if (shape.Kind === 'object' && target.Kind === 'object') {
    if (!frozen && (target.IndexSignatures.length || target.Properties.some((p) => !p.readonly))) return false;
    return IsObjectSubtype(shape, target, [], member);
  }
  if (target.Kind !== 'tuple' && !(frozen && target.Kind === 'array')) return false;
  if (shape.Kind === 'array') {
    return target.Kind === 'array' && shape.Extent === target.Extent
      && HasCompositeSingleton(target.Element) && member(undefined, shape.Element, target.Element);
  }
  if (shape.Kind !== 'tuple') return false;
  const left = TupleStorageShapeOf(shape);
  const right = TupleStorageShapeOf(target.Kind === 'array'
    ? { Kind: 'tuple', Elements: [{ Type: target, Rest: true, Initial: 'none' }] } : target);
  if (!left) return false;
  if (!right) {
    const runs = frozen && ScalarRestsOf(target, true);
    if (!runs || shape.Elements.some((e) => e.Rest || e.Initial !== 'none' || e.DeclaredDefault)) return false;
    return !!AssignScalarRests([runs], shape.Elements.length, (i, want) => member(String(i), shape.Elements[i]!.Type, want));
  }
  // Only a fixed list has one source position per field. A static rest or
  // array run cannot use its first payload as proof about the entire run.
  const fixed = shape.Elements.every((e) => !e.Rest);
  return TupleStorageSatisfies(left, right, (have, want, i) => !SubclassAddsStorageOver(have, want)
    && member(fixed ? String(i) : undefined, have, want));
}

/** A type-erased argument cannot establish which literal-bearing contract
 * wins. Walk only the part of the target reachable as frozen fields. */
export function HasCompositeSingleton(type: TypeRecord, seen = new Set<TypeRecord>()): boolean {
  if (seen.has(type)) return false;
  seen.add(type);
  const visit = (t: TypeRecord) => HasCompositeSingleton(t, seen);
  const shape = compositeShapeOf(type) ?? type;
  switch (shape.Kind) {
    case 'literal': return scalarBase(shape.Base);
    case 'nominal': {
      if (shape.LibraryName || shape.Declaration.type !== 'InterfaceDeclaration') return false;
      // A prefilter can overestimate. Substitution here could create a
      // fresh record at every step through a recursive interface.
      return !!shape.Structure && (visit(shape.Structure)
        || shape.Arguments.some((arg) => typeof arg === 'object' && visit(arg))
        || !!shape.CapturedBindings?.some((binding) => visit(binding.Type)));
    }
    case 'union': case 'intersection': return shape.Members.some(visit);
    case 'object': return shape.Properties.some((p) => visit(p.type)) || shape.IndexSignatures.some((p) => visit(p.Value));
    case 'array': return visit(shape.Element);
    case 'tuple': return shape.Elements.some((e) => visit(e.Type));
    default: return false;
  }
}

import type { Arguments } from '../value.mts';
import { RationalConstructAt } from '../intrinsics/Rational.mts';
import { CreateComplexValue } from '../intrinsics/Complex.mts';
import { CheckedConvertValue, GoverningMetaTypes, NormalizeMetadataRecord, LookupClassType } from '../abstract-ops/runtime-types.mts';
import { exactNumericEquals, exactNumericValue } from '../abstract-ops/testing-comparison.mts';
import { VectorValue, ObjectValue, TypedStringValue } from '../value.mts';
import { JSStringValue } from '../value.mts';
import { CompositeFromShape } from '../intrinsics/Composite.mts';
import type { ValueEvaluator } from '../evaluator.mts';
import { Q, type ThrowCompletion } from '../completion.mts';
import { isFloat128Object } from '../intrinsics/Float128.mts';
import { isRationalObject } from '../intrinsics/Rational.mts';
import { CreateDecimalValue, ParseDecimalDigits, DecimalFromDouble, RoundDecimalToWidth, isDecimalObject, DecimalPartsInRange, RoundPartsToWidth, ReduceDecimal, DecimalFromRational, CreateDecimalSpecial } from '../intrinsics/Decimal.mts';
import { NumberValue, BigIntValue, isTypedNumber } from '../value.mts';
import { InstallTypeLayoutProperties } from './layout-properties.mts';
import { tieAliasKnot } from './resolving-aliases.mts';
import type { PropertyTypeRecord, TypeRecord } from './records.mts';
import { FunctionStorageDeclaration, anyType, mentionsTypeParameter, neverType, orderKey, propertiesInKeyOrder, displayType, CanonicalWidthArgument } from './records.mts';
import { CountTypeConstructionRequest } from './budget.mts';
import { AreDisjoint, IsSubtype, SameTypeObject, SameTypeStructural } from './relations.mts';
import { WithExactClasses } from './repeated-classes.mts';
import { keyAdmittedBy } from './literal-fit.mts';
import { ConversionResult } from './result-dependencies.mts';
import { appendOperations, type OperationSlots } from './records.mts';
import { OrdinaryObjectCreate, surroundingAgent, ConvertValue, SameValue, Throw, Value, R, X } from '#self';
import { RequireType } from '#self';

/**
 * proposal-runtime-types #sec-canonicalizetype and #sec-gettypeobject
 */
export type TypeObject = ObjectValue & { TypeRecord: TypeRecord };

/**
 * #sec-enums: the enumerator whose value _converted_ is, a value of the enum's
 * underlying type, or *undefined* where none has it. An enumerator's runtime
 * type is its ENUM, so it and the value carry different Type Records and
 * SameValue tells them apart. What they hold is compared, and exactly: two
 * integers that round to one Number are two values, and a decimal is a value of
 * its enum whatever its exponent.
 */
export function EnumeratorOfValue(enumerators: readonly Value[], converted: Value): Value | undefined {
  const wanted = exactNumericValue(converted);
  return enumerators.find((enumerator) => {
    const held = wanted && exactNumericValue(enumerator);
    return !!held && exactNumericEquals(held, wanted) || SameValue(converted, enumerator);
  });
}

/** #sec-enums: the reverse conversion, `E(v)` or `v := E`, which receives the value at the underlying type before comparing. */
export function* ConvertToEnum(value: Value, record: TypeRecord & { Kind: 'nominal' }): ValueEvaluator {
  const received = record.Underlying !== undefined ? Q(yield* CheckedConvertValue(value, record.Underlying)) : value;
  return EnumeratorOfValue(record.EnumMembers as readonly Value[], received) ?? Throw.TypeError('$1 is not a value of this enum', value);
}

/** A Type Object with the [[Call]] that makes `T(v)` a conversion. */
type CallableTypeObject = TypeObject & { Call(thisArgument: Value, argumentsList: Arguments): ValueEvaluator };

export function isTypeObject(value: unknown): value is TypeObject {
  // `TypeObject` is `ObjectValue & { TypeRecord }`, and BOTH halves are load
  // bearing. A typed primitive carries a [[TypeRecord]] too - that is how
  // `RuntimeTypeOf` reports the type of `(5 := uint8)` - so testing only for the
  // slot admitted every typed value here.
  //
  // The consequence was a language feature nobody wrote: a binding holding a
  // typed value could be used AS a type, so `const q: uint8 = 1; let v: q = 2;`
  // resolved `q` to `uint.<8>` while `const s: string = "a"; let v: s` did not,
  // the difference being whether the value happened to carry a record. It also
  // crashed the host for `decimal128`. A type position names a type; a value
  // that has one is reached with `Reflect.typeOf` or named with `type`.
  // The slot must also be FILLED. `'TypeRecord' in value` is true of a slot that
  // exists and holds nothing, which is how `decimal128` reached the walk below
  // and crashed the host on `record.Kind`.
  //
  // And a VALUE of a family represented as an object - a decimal or a
  // rational - carries a filled [[TypeRecord]] for the same reason a typed
  // primitive does, so the slot alone admitted it too: `const r: rational =
  // 1 / 3; let v: r = 2` resolved `r` as a type while the `uint8` form above
  // was refused. Those values are recognised by their own slots.
  return value instanceof ObjectValue
    && (value as { TypeRecord?: unknown }).TypeRecord !== undefined
    && !('DecimalSignificand' in value) && !('RationalNumerator' in value)
    && !('Float128Significand' in value) && !('ComplexReal' in value);
}

/** Resolve an existing type denotation without property access or user code. */
export function TypeObjectOfDenotation(value: unknown): TypeObject | undefined {
  if (isTypeObject(value)) return value;
  const associated = value instanceof ObjectValue ? LookupClassType(value) : undefined;
  return isTypeObject(associated) ? associated : undefined;
}

/**
 * Is _t_ the empty type?
 *
 * #sec-never-type: `never` is the empty union, so the test is on the Record's
 * shape rather than on a name.
 */
function isNeverRecord(t: TypeRecord): boolean {
  return t.Kind === 'union' && (t as { Members: readonly TypeRecord[] }).Members.length === 0;
}

// Flatten only adjacent unions. Reaching the same union through a property,
// element or signature starts a new position, with its own set of alternatives.
// Walk the original graph so a recursive member never reads a half-built list.
export function FlattenUnionMembers(members: readonly TypeRecord[]): TypeRecord[] {
  const result: TypeRecord[] = [];
  const seen = new Set<TypeRecord>();
  const visit = (member: TypeRecord): void => {
    if (member.Kind !== 'union') {
      result.push(member);
    } else if (!seen.has(member)) {
      seen.add(member);
      member.Members.forEach(visit);
    }
  };
  members.forEach(visit);
  return result;
}

// #sec-canonicalizetype. A call-only object is a function record. No object
// record need occur anywhere in a recursive type. Track the source records
// for this walk, independently of alias names and the public intern table.
type CanonicalCopies = Map<TypeRecord, TypeRecord | null> & { forInterning?: boolean };

export function CanonicalizeType(t: TypeRecord): TypeRecord {
  return canonicalize(t, new Map());
}

// The canonical forms of object types that tests narrow, each its own. What a
// narrowing leaves as it was is then one Record in all its alternatives, which
// tells them apart without reading it again.
const canonicalObjects = new WeakMap<TypeRecord, TypeRecord>();

/** The canonical form of an object type, the same Record for each time it is narrowed. */
export function CanonicalObjectOf(t: TypeRecord): TypeRecord {
  const known = canonicalObjects.get(t);
  return known ?? RememberCanonicalObject(CanonicalizeType(t), t);
}

/** Record that a type is in canonical form, and is that of another. */
export function RememberCanonicalObject(canonical: TypeRecord, of: TypeRecord = canonical): TypeRecord {
  canonicalObjects.set(canonical, canonical);
  canonicalObjects.set(of, canonical);
  return canonical;
}

function canonicalize(t: TypeRecord, copies: CanonicalCopies): TypeRecord {
  if (!copies.forInterning && canonicalObjects.get(t) === t) return t;
  const started = copies.get(t);
  if (started !== undefined) {
    if (started !== null) return started;
    // Only a back edge needs a provisional copy. It has the source fields
    // until the walk fills it, so a recursive comparison sees the contract.
    const edge = { ...t };
    copies.set(t, edge);
    return edge;
  }
  copies.set(t, null);
  const result = canonicalizeFields(t, copies);
  const edge = copies.get(t);
  if (edge) {
    // Reduction can even change the kind (e.g. a union with never).
    if (edge !== result) tieAliasKnot(edge, result);
    return edge;
  }
  copies.set(t, result);
  return result;
}

function canonicalizeFields(t: TypeRecord, copies: CanonicalCopies): TypeRecord {
  if (t.Kind === 'any') return anyType;
  if (t.Kind === 'union' || t.Kind === 'intersection') {
    // Canonicalize the members, but take the ordering keys from the
    // completed source graph, independent of the entry point into a cycle.
    const operands = t.Kind === 'union' && t.Members.some((m) => m.Kind === 'union')
      ? FlattenUnionMembers(t.Members) : t.Members;
    let members: { canonical: TypeRecord, source: TypeRecord }[] = [];
    for (const m of operands) {
      const c = canonicalize(m, copies);
      if (c.Kind === t.Kind) {
        // A reduction can expose another union or intersection. Its
        // canonical members already carry their own order.
        for (const nested of (c as { Members: readonly TypeRecord[] }).Members) {
          members.push({ canonical: nested, source: nested });
        }
      } else {
        members.push({ canonical: c, source: m });
      }
    }
    // Reduce by SUBSUMPTION, directionally, rather than by position.
    //
    // The old rule dropped any member a preceding one was `SameType` to, and
    // `SameType` is asymmetric for a literal against a non-literal - it answers
    // *true* for `SameType("a", string)` and *false* for `SameType(string, "a")`.
    // So `"a" | string` de-duplicated to just `"a"`, discarding the wider arm and
    // rejecting `"b"`, while `string | "a"` kept both. The same type written two
    // ways behaved differently.
    //
    // The direction matters and is opposite for the two kinds: a UNION keeps the
    // wider member, `"a" | string` being `string`; an INTERSECTION keeps the
    // narrower, `"a" & string` being `"a"`. A single "keep the wider" rule would
    // fix unions and break intersections, which today are right by accident.
    // #table-meta-hooks `meet`. BEFORE the subsumption filter, which would
    // otherwise collapse a containment pair to one member and exit without
    // asking.
    if (t.Kind === 'intersection' && members.length === 2) {
      const met = MetResolutionOf(members[0].canonical, members[1].canonical);
      if (met !== undefined) {
        return canonicalize(met, copies);
      }
    }
    // Structural assignability of the known fields cannot discharge a
    // constraint on future keys. Keep distinct indexed operands until the
    // merge, even for { a: uint8 } & { [k: string]: uint8 }.
    const indexed = t.Kind === 'intersection' && members.length > 1
      && members.every(({ canonical }) => canonical.Kind === 'object')
      && members.some(({ canonical }) => canonical.Kind === 'object' && canonical.IndexSignatures.length > 0);
    const subsumes = (keep: TypeRecord, drop: TypeRecord): boolean => {
      if (indexed) return SameTypeStructural(keep, drop);
      return t.Kind === 'union' ? IsSubtype(drop, keep, []) : IsSubtype(keep, drop, []);
    };
    members = members.filter((m, i) => !members.some((other, j) => {
      if (i === j) {
        return false;
      }
      if (!subsumes(other.canonical, m.canonical)) {
        return false;
      }
      // Mutually subsuming members are the same type; keep the first so that a
      // genuine duplicate still collapses to one.
      return !subsumes(m.canonical, other.canonical) || j < i;
    }));
    if (t.Kind === 'intersection' && members.some((m) => m.canonical.Kind === 'union' && m.canonical.Members.length === 0)) {
      return neverType;
    }
    // #sec-canonicalizetype: an intersection two of whose members are DISJOINT
    // has no values, and is the empty union.
    //
    // The step above is the special case where a member is ALREADY `never`; this
    // is the general one, and it is what makes `never` the single uninhabited
    // type rather than one of many. Without it `number & bigint` interned as its
    // own Type Object: uninhabited by #sec-narrowto's own reasoning, with no
    // default value and no assignable source, and yet not `never` and not even
    // assignable TO `never` - two empty types the relation could not equate.
    //
    // It also removes a dead arm from a union that contains one, since flattening
    // then drops the `never`: `string | (number & bigint)` is `string`, so a slot
    // of that type is monomorphic instead of a two-arm union an engine would tag.
    //
    // Disjointness is decided on the BASE (AreDisjoint), so the layered brands of
    // #sec-aredisjoint - two parameterizations of ONE primitive - are untouched.
    if (t.Kind === 'intersection'
      && members.some((m, i) => members.some((other, j) => i !== j && AreDisjoint(m.canonical, other.canonical)))) {
      return neverType;
    }
    // A name exempts a key only in the arm that declares it. A different
    // residual contract in another arm applies only to an enumerable own
    // property. Neither exempting that key everywhere nor imposing the
    // residual type on inherited and hidden values represents this meet.
    const separate = indexed && members.some(({ canonical: arm }) => arm.Kind === 'object'
      && arm.IndexSignatures.some((ix) => members.some(({ canonical: other }) => other.Kind === 'object'
        && other !== arm && other.Properties.some((p) => keyAdmittedBy(p.key, ix.Key)
          && !arm.Properties.some((q) => q.key === p.key) && !SameTypeStructural(p.type, ix.Value)))));
    // #sec-canonicalizetype: merge the other all-object intersections. A
    // member name more than one arm declares takes the intersection of the
    // types they give it. An
    // intersection requires every member, so a value's property must satisfy
    // every arm that declares it, and an intersection of those types is what
    // that means.
    //
    // Distribution reaches what whole-object subsumption cannot. `{ a: number }
    // & { a: 5 }` folds already, `{ a: 5 }` being a subtype of `{ a: number }`;
    // in `{ a: uint32 } & { a: string }` neither object is a subtype of the
    // other, so the pair survived as an intersection whose emptiness was
    // discovered at every use rather than stated once in the type.
    //
    // A member REQUIRED by any arm is required, an intersection requiring all
    // of them, and one `readonly` in any arm is readonly for the same reason.
    // Index signatures are carried across and re-sorted by the object arm.
    if (t.Kind === 'intersection' && members.length > 1 && !separate
      && members.every((m) => m.canonical.Kind === 'object')) {
      type ObjectRecord = Extract<TypeRecord, { Kind: 'object' }> & {
        Properties: readonly { key: string, type: TypeRecord, optional?: boolean, readonly?: boolean, declared?: PropertyTypeRecord | null }[],
        IndexSignatures: readonly { Key: TypeRecord, Value: TypeRecord }[],
      };
      const arms = members.map((m) => m.canonical as unknown as ObjectRecord);
      const Properties: { key: string, type: TypeRecord, optional?: boolean, readonly?: boolean, declared?: PropertyTypeRecord | null }[] = [];
      const IndexSignatures: { Key: TypeRecord, Value: TypeRecord }[] = [];
      const operations: OperationSlots = {};
      for (const arm of arms) {
        appendOperations(operations, arm, true);
        for (const property of arm.Properties) {
          const already = Properties.find((q) => q.key === property.key);
          if (!already) {
            Properties.push({ ...property });
            continue;
          }
          already.optional = already.optional === true && property.optional === true;
          already.readonly = already.readonly === true || property.readonly === true;
          if (already.declared === undefined && property.declared !== undefined) already.declared = property.declared;
          // Built as an intersection and handed back to this operation rather
          // than compared here: two identical types deduplicate, a subtype pair
          // subsumes, and a disjoint pair reduces to `never` - the three answers
          // this operation already gives, reached by asking it.
          already.type = canonicalize(
            { Kind: 'intersection', Members: [already.type, property.type] } as TypeRecord,
            copies,
          );
        }
        for (const ix of arm.IndexSignatures) {
          IndexSignatures.push({ Key: ix.Key, Value: ix.Value });
        }
      }
      return canonicalize(
        { Kind: 'object', Properties, IndexSignatures, ...operations } as unknown as TypeRecord,
        copies,
      );
    }
    if (members.length === 1) {
      return members[0].canonical;
    }
    const keys = new Map(members.map((m) => [m, orderKey(m.source)]));
    members.sort((a, b) => ((keys.get(a) ?? '') < (keys.get(b) ?? '') ? -1 : 1));
    return { Kind: t.Kind, Members: members.map((m) => m.canonical) };
  }

  if (t.Kind === 'tuple') {
    // #sec-canonicalizetype (spec.emu item 7): a REST element whose type
    // is itself a tuple is that tuple's elements in place - `[...[uint8,
    // string], T]` is `[uint8, string, T]` - which is what lets a spread of a
    // bound variadic parameter, `[...Ts, T]`, intern as the tuple it spells
    // rather than as a tuple holding a tuple.
    const Elements: (typeof t.Elements)[number][] = [];
    for (const e of t.Elements) {
      const c = canonicalize(e.Type, copies);
      if (e.Rest && c.Kind === 'tuple') {
        for (const n of c.Elements) {
          Elements.push({ ...n });
        }
      } else {
        Elements.push({ ...e, Type: c });
      }
    }
    // #sec-canonicalizetype: a tuple is a product, so a REQUIRED position of
    // `never` empties it, for the reason an object's required property does - a
    // value would have to hold a value of a type that has none.
    //
    // A REST position does not: it supplies no element, so `[...[].<never>]` is
    // satisfied by the empty tuple.
    //
    // The rule is the object arm's applied to the other product, and the two
    // must agree because a program can write the same shape either way. Where
    // they disagreed, `Pair.<uint8, never>` stood while
    // `Result.<uint8, never>` reduced - one shape, two spellings, two answers.
    if (Elements.some((e) => !e.Rest && isNeverRecord(e.Type))) {
      return neverType;
    }
    return { Kind: 'tuple', Elements, ...(!copies.forInterning && t.declared !== undefined && { declared: t.declared }) };
  }
  if (t.Kind === 'deferred') {
    // #sec-canonicalizetype, the ~deferred~ step: for each operand that is a
    // Type Record append CanonicalizeType of it, else append it as it is.
    //
    // Interning is what makes IDENTITY the relation the kind is compared by:
    // "two mentions of one deferred call are one type by interning, and two
    // different calls are unrelated until they evaluate". Without this the
    // subtype arm's `s.Operator === t.Operator` would hold while the operand
    // lists compared unequal for two spellings of the same computation.
    return {
      Kind: 'deferred',
      Operator: t.Operator,
      // The facts intern WITH the record, so two mentions of one contract call
      // carry one fact list rather than two equal ones.
      ...((t as { Facts?: unknown }).Facts !== undefined ? { Facts: (t as { Facts?: unknown }).Facts } : {}),
      Operands: t.Operands.map((a) => (
        a && typeof a === 'object' && 'Kind' in a
          ? canonicalize(a as TypeRecord, copies)
          : a
      )),
    } as TypeRecord;
  }
  if (t.Kind === 'array') {
    const Element = canonicalize(t.Element, copies);
    // [[Extent]] is canonically a NUMBER or ~dynamic~, and may arrive as a Type
    // Record: a value type parameter is carried until an application binds it,
    // and the binding substitutes the ARGUMENT'S record - for `F.<8>` the
    // literal type of 8 rather than the number 8. Everything downstream reads a
    // number, so left alone the type has neither a layout nor a default: the
    // substitution having happened and not having finished.
    if (t.Extent !== null && typeof t.Extent === 'object') {
      const extent = canonicalize(t.Extent as TypeRecord, copies);
      const held = (extent as { Kind?: string }).Kind === 'literal'
        ? (extent as { Value?: unknown }).Value as { numberValue?(): number, value?: unknown } | undefined
        : undefined;
      // eslint-disable-next-line @engine262/mathematical-value
      const n = held === undefined ? undefined : Number(held.numberValue?.() ?? held.value);
      return (typeof n === 'number' && Number.isInteger(n) && n >= 0)
        ? { Kind: 'array', Element, Extent: n }
        : { Kind: 'array', Element, Extent: extent };
    }
    // A FIXED array of a non-zero extent is the same product as a tuple of that
    // many positions, so it empties for the same reason.
    //
    // A VARIABLE-length `[].<never>` does NOT, and neither does `[0].<never>`:
    // both are inhabited by the empty array, there being no element to supply.
    // That boundary is the one #sec-defaultvalueof also draws, where a zero
    // extent is answered before the element is consulted.
    if (typeof t.Extent === 'number' && t.Extent > 0 && isNeverRecord(Element)) {
      return neverType;
    }
    return { Kind: 'array', Element, Extent: t.Extent, ...(!copies.forInterning && t.declared !== undefined && { declared: t.declared }) };
  }
  if (t.Kind === 'reference') {
    // A `ref` is a borrow of a location (references.md), so a reference to a
    // location of the empty type is itself empty: there is no location it could
    // name. `shared` is the same, its marker not being observable in the value.
    const Target = canonicalize(t.Target, copies);
    return isNeverRecord(Target) ? neverType : { Kind: 'reference', Target };
  }
  if (t.Kind === 'shared') {
    const Target = canonicalize(t.Target, copies);
    return isNeverRecord(Target) ? neverType : { Kind: 'shared', Target };
  }
  if (t.Kind === 'literal') {
    return { ...t, Base: canonicalize(t.Base, copies) };
  }
  if (t.Kind === 'parameterized') {
    // #sec-aredisjoint decides a parameterization on its BASE, so a refinement
    // of the empty type is empty: metadata narrows a type's values and cannot
    // add one. A where callback nevertheless retains its public identity and
    // reflection shape even when the base is empty.
    const Base = canonicalize(t.Base, copies);
    return isNeverRecord(Base) && !Object.hasOwn(t.Metadata, 'where')
      ? neverType : { ...t, Base, Metadata: NormalizeMetadataRecord(t.Metadata) };
  }
  if (t.Kind === 'primitive') {
    // A width or count is a plain number in canonical form, however it was
    // built: a numeric literal (a value parameter's binding, typed or not) is
    // that number, as `makePrimitive` makes it.
    return {
      Kind: 'primitive', Name: t.Name,
      Arguments: t.Arguments.map((a) => {
        const width = CanonicalWidthArgument(a);
        return typeof width === 'number' ? width : canonicalize(width, copies);
      }),
    } as TypeRecord;
  }
  // proposal-runtime-types: an object's property and index-signature types are
  // themselves canonicalized, so a union or intersection nested in a property is
  // sorted and deduplicated the same way a standalone one is. Without this, a
  // property union built by makeType and the same union written in source could
  // carry their members in different orders and, because SameType compares union
  // members position-wise over the canonical form, intern as distinct types.
  if (t.Kind === 'object') {
    const operations: OperationSlots = {};
    if (t.Call) Object.assign(operations, { Call: canonicalize(t.Call, copies) });
    if (t.ConstructFamilies) Object.assign(operations, { ConstructFamilies: t.ConstructFamilies.map((family) => canonicalize(family, copies)) });
    if (t.Construct) Object.assign(operations, { Construct: canonicalize(t.Construct, copies) });
    // #sec-sameobjecttype: "Canonicalization orders the [[Properties]] of an
    // ~object~ Type Record by key, which is what allows the interning of
    // #sec-gettypeobject to give them one Type Object, and orders the
    // [[IndexSignatures]] by the fixed total order on their [[KeyType]]s."
    //
    // What a program sees change is reflection, and the clause settles that
    // deliberately: "interning merges every spelling of a type into one object,
    // so a non-canonical order would be the first spelling's, an accident of
    // module load order ... A reflected object type lists its properties in key
    // order whatever order the source wrote."
    const Properties = propertiesInKeyOrder(
      // The record is REBUILT here, so every field it carries must be listed or
      // canonicalization silently drops it. `initial` - a member's declared
      // default (#sec-object-types) - and `protected` were dropped, which is why
      // storing a default where the type is resolved had no effect at all: the
      // value reached this map and did not leave it. `initial` is deliberately
      // NOT part of the order key below, so it does not affect identity; it
      // travels with the canonical record because a typed composite creation and
      // a typed parse read it off the interned type.
      t.Properties.map((p) => ({
        key: p.key,
        ...(!copies.forInterning && p.lookupOnly && { lookupOnly: p.lookupOnly }),
        ...(!copies.forInterning && p.declared !== undefined && { declared: p.declared }),
        type: canonicalize(p.type, copies),
        optional: p.optional,
        readonly: p.readonly,
        ...(p.protected !== undefined ? { protected: p.protected } : {}),
        ...(p.initial !== undefined ? { initial: p.initial } : {}),
        ...(p.InitializerNode && mentionsTypeParameter(p.type) ? { InitializerNode: p.InitializerNode } : {}),
      })),
    );
    const IndexSignatures = t.IndexSignatures
      .map((ix) => ({ Key: canonicalize(ix.Key, copies), Value: canonicalize(ix.Value, copies) }))
      .sort((a, b) => {
        const ka = orderKey(a.Key);
        const kb = orderKey(b.Key);
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      });
    // #sec-layout-finiteness: an ~object~ Type Record a REQUIRED property of
    // which is `never` has no values, a value of it having to hold a value of a
    // type that has none. An OPTIONAL property of `never` does NOT empty the
    // type: it declares a member that may never be present, which every value
    // omitting it satisfies.
    //
    // The test is one level deep and on the CANONICAL property types, which is
    // what makes it terminate: canonicalization is bottom-up, so
    // `{ a: { b: never } }` reduces because the inner record reduced first, and
    // no separate inhabitation walk or fixpoint is needed. A recursive type
    // closes its cycle through a reference position - an array, a nullable
    // union - and neither propagates, so a cycle cannot drive this to `never`.
    if (Properties.some((p) => p.optional !== true && isNeverRecord(p.type))) {
      return neverType;
    }
    return { Kind: 'object', Properties, IndexSignatures, ...operations };
  }
  // A function's parameter, return, and this types are canonicalized for the same
  // reason. [[ThisType]] is preserved as ~none~ (null) where absent.
  if (t.Kind === 'function') {
    return {
      Kind: 'function',
      Signatures: t.Signatures.map((g) => ({
        Parameters: g.Parameters.map((p) => ({ ...p, Type: canonicalize(p.Type, copies) })),
        ...(g.ConstructContract && { ConstructContract: g.ConstructContract }),
        // A conditional expression canonicalizes its arms before admission.
        // Keep the reason for the omitted result out of the identity key.
        ...(!copies.forInterning && g[FunctionStorageDeclaration] && { [FunctionStorageDeclaration]: g[FunctionStorageDeclaration] }),
        ...(g.RangeIntersectionReceiver ? { RangeIntersectionReceiver: canonicalize(g.RangeIntersectionReceiver, copies) } : {}),
        Return: g.Return === null ? null : canonicalize(g.Return, copies),
        ThisType: g.ThisType === undefined || g.ThisType === null ? g.ThisType : canonicalize(g.ThisType, copies),
        // #sec-declared-narrowing: a signature's [[Narrows]] is part of what it
        // IS, so it survives canonicalization as [[ThisType]] does. This rebuild
        // is field by field, so a field omitted here is silently dropped from
        // every interned type - which is what happened to a constructed
        // signature's narrowings: they were built, and then canonicalization
        // returned a copy without them.
        Narrows: g.Narrows === undefined ? undefined : g.Narrows.map((nw) => ({ Target: nw.Target, Type: canonicalize(nw.Type, copies) })),
        // #sec-signature-records: a GENERIC signature's [[TypeParameters]] are
        // part of what it is, and the same field-by-field hazard the note above
        // records dropped them here - so `<T>(x: T) => T` and `<T, U>(x: T) => T`
        // interned as ONE type (both "concrete" with a parameter named T) while
        // `<T>` and `<U>` interned as two, the reverse of identity up to
        // renaming. Carried through with each parameter's ~parameter~ record
        // canonicalized to the very record the parameter types reference, which
        // is what lets SameTypeWithAssumptions identify the two lists by pairs.
        ...(g.TypeParameters && g.TypeParameters.length > 0
          ? { TypeParameters: g.TypeParameters.map((r) => ({ ...r, Parameter: r.Parameter ? canonicalize(r.Parameter, copies) : undefined })) }
          : {}),
      })),
    };
  }
  return t;
}

// #sec-types-across-agents. Construction and partial completion consult
// the same table on every thread of this heap.
const internTables = new WeakMap<object, TypeObject[]>();

/** #sec-gettypeobject */
/**
 * Is _value_ a class's Type Object - which is to say, its CONSTRUCTOR?
 *
 * A class is the one type object that is also a value of another kind, so two
 * questions that are the same for every other type come apart for it: what a
 * class DENOTES is its class type, and what a class IS is a function.
 * `Reflect.typeOf` and `typeof` ask the second.
 */
/** Completed nongeneric constructors, keyed by their evaluated identity.
 * A source declaration alone cannot choose among its lexical activations.
 * Forward records carry the same binding identity as their later constructor.
 */
const stampedClasses = new WeakMap<object, ObjectValue>();

export function RegisterStampedClass(declaration: object, constructor: ObjectValue): void {
  const record = (constructor as TypeObject).TypeRecord;
  if (record.Kind === 'nominal' && record.Declaration === declaration && record.DeclarationIdentity) {
    stampedClasses.set(record.DeclarationIdentity, constructor);
  }
}

/** The definition of a class failed after its constructor was tied to it, so its declaration has no class. */
export function ForgetClassConstructor(identity: object): void {
  stampedClasses.delete(identity);
  for (const { TypeRecord: record } of internTables.get(surroundingAgent.heapIdentity) ?? []) {
    if (record.Kind === 'nominal' && record.DeclarationIdentity === identity) (record as { Constructor?: Value }).Constructor = undefined;
  }
}

// A meet belongs to the META TYPE whose `meet` hook computed it, and so to the
// program that declared that meta type: meta types are per agent
// (`claimsForAgent`). This was one module-level map keyed by the members' display
// alone, which outlived the program and named no meta type - so a program's result
// depended on unrelated programs run before it in the process, and one program's
// user-written `meet` was applied to another program's meta type. Keyed by the meta
// type now, which a WeakMap also lets go of with the program.
//
// Each record carries the order it was made in: where several governing meta types
// each give a meet for one pair, the last recorded is the one used, as before.
const metResolutions = new WeakMap<object, Map<string, { met: TypeRecord, order: number }>>();
let metOrder = 0;

function metKey(x: TypeRecord, y: TypeRecord): string {
  const a1 = displayType(x);
  const b1 = displayType(y);
  return a1 < b1 ? `${a1}\u0000${b1}` : `${b1}\u0000${a1}`;
}

/** A meet the checking pass computed, keyed by DISPLAY: a canonical record is computed structurally and is not identity-stable. */
export function SetMetResolution(left: TypeRecord, right: TypeRecord, met: TypeRecord, metaType: object): void {
  let byPair = metResolutions.get(metaType);
  if (byPair === undefined) {
    byPair = new Map();
    metResolutions.set(metaType, byPair);
  }
  metOrder += 1;
  byPair.set(metKey(left, right), { met, order: metOrder });
}

/** The recorded meet of two members, found through the meta types governing them. */
function MetResolutionOf(x: TypeRecord, y: TypeRecord): TypeRecord | undefined {
  const key = metKey(x, y);
  let found: { met: TypeRecord, order: number } | undefined;
  const asked = new Set<object>();
  for (const member of [x, y]) {
    if ((member as { Kind?: string }).Kind !== 'parameterized') {
      continue;
    }
    const metadata = (member as unknown as { Metadata: Parameters<typeof GoverningMetaTypes>[0] }).Metadata;
    for (const metaType of GoverningMetaTypes(metadata).types) {
      if (asked.has(metaType)) {
        continue;
      }
      asked.add(metaType);
      const hit = metResolutions.get(metaType)?.get(key);
      if (hit !== undefined && (found === undefined || hit.order > found.order)) {
        found = hit;
      }
    }
  }
  return found?.met;
}

export function isClassTypeObject(value: unknown): boolean {
  if (!isTypeObject(value)) {
    return false;
  }
  const record = value.TypeRecord as { Kind?: string, Constructor?: unknown };
  return record.Kind === 'nominal' && record.Constructor === value;
}

/** Existing applications retain identity when a partial interface is loaded. */
export function NominalRecordsOf(declaration: object): TypeRecord[] {
  return (internTables.get(surroundingAgent.heapIdentity) ?? []).map((object) => object.TypeRecord)
    .filter((record) => record.Kind === 'nominal' && record.Declaration === declaration);
}

/** Complete a forward nominal record without replacing an already published type object. */
export function completeNominalRecord(known: TypeRecord, supplied: TypeRecord): void {
  if (known.Kind !== 'nominal' || supplied.Kind !== 'nominal') return;
  // A forward class summary has symbolic interface declarations. Publication
  // supplies the actual bindings; a missing identity is never a wildcard.
  if (supplied.Constructor !== undefined
    && (known.Constructor === undefined || known.Constructor === supplied.Constructor)) {
    if (supplied.Implements !== undefined) (known as { Implements?: readonly TypeRecord[] }).Implements = supplied.Implements;
    if (supplied.Base !== undefined) (known as { Base?: TypeRecord }).Base = supplied.Base;
  }
  for (const key of ['Constructor', 'Structure', 'Implements', 'Base', 'InstanceFieldKeys', 'PossibleInstanceFieldKeys', 'OpenAncestorFields'] as const) {
    if (known[key] === undefined && supplied[key] !== undefined) {
      (known as unknown as Record<string, unknown>)[key] = supplied[key];
    }
  }
}

export function GetTypeObject(t: TypeRecord, realm?: { readonly Intrinsics: { readonly '%Type.prototype%': ObjectValue } }): TypeObject {
  CountTypeConstructionRequest();
  // A shared type object must never retain one contributor's storage origin.
  const copies: CanonicalCopies = new Map();
  copies.forInterning = true;
  const canonical = canonicalize(WithExactClasses(t), copies);
  // A bare NON-GENERIC class type IS its constructor.
  //
  // Not an application: `G.<8>` and `G.<2>` share a constructor and are
  // different types, so returning the constructor for either would collapse
  // them into one object.
  //
  // And not a GENERIC class's bare name either. `class One<T> {}` unapplied is a
  // type CONSTRUCTOR rather than a type - "a bare generic alias is still not a
  // type" - and it is what a higher-kinded position binds, so `B.<One>` needs it
  // to stay the record the kinded machinery compares rather than become the
  // constructor object.
  if (canonical.Kind === 'nominal') {
    const nominal = canonical as unknown as {
      Arguments?: readonly unknown[],
      Constructor?: ObjectValue,
      DeclarationIdentity?: object,
      Declaration?: { TypeParameters?: { TypeParameterList?: readonly unknown[] } | null },
    };
    const parameters = nominal.Declaration?.TypeParameters?.TypeParameterList?.length ?? 0;
    if ((nominal.Arguments?.length ?? 0) === 0
      && parameters === 0
      && nominal.Declaration !== undefined) {
      // Prefer the record's constructor; a forward record may find only the
      // completed constructor of its own identity, never the latest syntax use.
      const own = nominal.Constructor;
      const stamped = (own !== undefined && (own as unknown as { TypeRecord?: unknown }).TypeRecord !== undefined)
        ? own
        : nominal.DeclarationIdentity && stampedClasses.get(nominal.DeclarationIdentity);
      if (stamped !== undefined) {
        completeNominalRecord((stamped as TypeObject).TypeRecord, canonical);
        X(InstallTypeLayoutProperties(stamped, (stamped as TypeObject).TypeRecord));
        return stamped as TypeObject;
      }
    }
  }
  const { heapIdentity } = surroundingAgent;
  let table = internTables.get(heapIdentity);
  if (!table) {
    table = [];
    internTables.set(heapIdentity, table);
  }
  for (const existing of table) {
    // STRUCTURAL identity, not mutual assignability: two records that denote the
    // same values may still carry different metadata claims, and interning them
    // together loses one.
    if (SameTypeObject(existing.TypeRecord, canonical)) {
      // proposal-runtime-types: a class's type may be interned BEFORE the class
      // is initialized. A hoisted `type Alias = A;` resolves `A` through the
      // declaration (which #sec-compile-time-evaluability requires, since type
      // evaluation "reads declarations rather than run-time bindings"), and
      // that record carries no [[Constructor]] because the class has none yet.
      // Identity includes the lexical binding, so its own completion asks for
      // the SAME type and gets that earlier record back - stripping the class
      // of its constructor, and with it of its layout and its membership test.
      //
      // Verified as an ordinary-code bug, not a corner: `class A { x: float32 }`
      // followed by `type Alias = A;` left `A` with no byteLength at all.
      //
      // The later, more complete record COMPLETES the earlier one rather than
      // replacing it, so every reference already handed out stays valid - which
      // is what interning is for.
      completeNominalRecord(existing.TypeRecord, canonical);
      X(InstallTypeLayoutProperties(existing, existing.TypeRecord));
      return existing;
    }
  }
  // proposal-runtime-types (README "Enums"): "enumeration objects share a
  // common prototype, written here as %Enum.prototype%". It inherits from
  // %Type.prototype%, so an enum keeps everything a Type Object has and gains
  // the enumeration surface on top.
  const intrinsics = (realm ?? surroundingAgent.currentRealmRecord).Intrinsics as {
    readonly '%Type.prototype%': ObjectValue, readonly '%Enum.prototype%'?: ObjectValue,
  };
  const isEnum = canonical.Kind === 'nominal' && canonical.EnumMembers !== undefined;
  const proto = (isEnum && intrinsics['%Enum.prototype%']) || intrinsics['%Type.prototype%'];
  const obj = OrdinaryObjectCreate(proto, ['TypeRecord']) as unknown as TypeObject;
  obj.TypeRecord = canonical;
  // proposal-runtime-types (spec sec-conversions, sec-enums): a Type Object is
  // callable. A call on a plain type is an explicit conversion of the argument to
  // that type, `uint8(v)`, the same operation as `v := uint8`. A call on an enum
  // type is the reverse conversion: `Count(n)` returns the enumerator whose
  // underlying value is `n`, and is a TypeError when `n` is not one of them. The
  // conversion and the enum lookup are read from the barrel at call time, so the
  // interned object gains a [[Call]] without a load-time cycle, and its identity in
  // the intern table is unchanged.
  (obj as CallableTypeObject).Call = function* Call(_thisArgument: Value, argumentsList: Arguments): ValueEvaluator {
    const arg: Value = argumentsList[0] ?? Value.undefined;
    const record = (this as TypeObject).TypeRecord;
    // proposal-runtime-types `sec-composite-typeobject-call`: "Calling the Type
    // Object of a composite type over a shape S ... returns the result of
    // CompositeFromShape(S, source). This is the CONSTRUCTION BOUNDARY of the
    // composite types, as calling any parameterized Type Object is its type's."
    // So the typed creation is not a new call form - it is this one, given a
    // composite type.
    if (record.Kind === 'primitive' && record.Name === 'Composite' && record.Arguments.length > 0) {
      return Q(yield* CompositeFromShape(record.Arguments[0] as TypeRecord, arg));
    }
    // proposal-runtime-types #sec-vector-types: calling a vector Type Object
    // builds a vector, and it is the ONE call form here that reads more than
    // one argument - a vector's values are "the sequences of N values of T", so
    // the lanes arrive as N arguments. One argument is the broadcast cast of
    // #sec-vector-lanes and fills every lane; N arguments give the lanes in
    // order; any other count is refused.
    // A COMPLEX AT A NAMED WIDTH IS CONSTRUCTED FROM ITS PAIR, as the bare name
    // is. #sec-type-names lists `complex64(1, 2)` beside `decimal128("1.0")` and
    // `float32x4(1, 2, 3, 4)` as "how those values are CREATED".
    //
    // Only the bare `complex` was bound to the pair constructor; a width name is
    // bound to its Type Object, whose call is a CONVERSION and reads one
    // argument. So `complex128(1, 2)` silently returned `1+0i` - a well-formed
    // complex with the wrong value, no error and no warning, while
    // `complex(1, 2)` and `complex128.parse('1+2i')` both gave `1+2i`. Two ways
    // of building one value disagreed and the quiet one was wrong.
    //
    // One argument still converts, which is what `complex128(someComplex)` and
    // `complex128(5)` mean.
    // A RATIONAL TYPE OBJECT constructs at its width, as the bare constructor does
    // at 64: `rational.<8>(1, 3)` is one third of `rational.<8>`, and
    // `rational.<8>(128, 1)` a RangeError, since 128 is not an `int.<8>`.
    if (record.Kind === 'primitive' && record.Name === 'rational') {
      return Q(yield* RationalConstructAt(argumentsList as Arguments, record));
    }
    if (record.Kind === 'primitive' && record.Name === 'complex'
      && record.Arguments.length === 1 && argumentsList.length >= 2) {
      const componentType = record.Arguments[0] as TypeRecord;
      const real = Q(yield* RequireType(argumentsList[0] ?? Value.undefined, componentType)) as Value;
      const imaginary = Q(yield* RequireType(argumentsList[1] ?? Value.undefined, componentType)) as Value;
      return CreateComplexValue(
        Number((real as unknown as { numberValue(): number }).numberValue()), // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
        Number((imaginary as unknown as { numberValue(): number }).numberValue()), // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
        componentType,
        surroundingAgent.currentRealmRecord,
      );
    }
    if (record.Kind === 'primitive' && record.Name === 'vector' && record.Arguments.length === 2) {
      const laneType = record.Arguments[0] as TypeRecord;
      const laneCount = record.Arguments[1];
      if (typeof laneCount === 'number') {
        const supplied = argumentsList.length;
        // #sec-vector-lanes: "A single argument that is itself a vector is an
        // explicit conversion instead (#sec-explicit-conversion), and a single
        // argument to a vector of `uint.<1>` lanes is a bitmask." Both are the
        // conversion `:=` performs, which is the one #sec-explicit-conversion
        // says a call on the type is. The call broadcast every single argument,
        // so `float32x4(int32x4(1, 2, 3, 4))` was refused, a lane being no
        // vector, and `boolean32x4(a == b)` with it. A vector of the lane
        // type, where the lanes are vectors as a wide mask's are, still
        // broadcasts.
        if (supplied === 1) {
          const bitLane = laneType.Kind === 'primitive' && laneType.Name === 'uint'
            && laneType.Arguments.length === 1 && laneType.Arguments[0] === 1;
          const laneValue = arg instanceof VectorValue && laneType.Kind === 'primitive' && laneType.Name === 'vector'
            && SameTypeStructural(arg.TypeRecord as TypeRecord, laneType);
          if (bitLane || (arg instanceof VectorValue && !laneValue)) {
            return Q(yield* ConvertValue(arg, record));
          }
        }
        if (supplied !== laneCount && supplied !== 1) {
          return Throw.TypeError(
            '$1 lanes were supplied where $2 are wanted',
            Value(String(supplied)),
            Value(String(laneCount)),
          );
        }
        const lanes: Value[] = [];
        for (let i = 0; i < laneCount; i += 1) {
          const source = supplied === 1 ? arg : (argumentsList[i] ?? Value.undefined);
          lanes.push(Q(yield* RequireType(source, laneType)) as Value);
        }
        return new VectorValue(lanes, record);
      }
    }
    if (record.Kind === 'nominal' && record.EnumMembers !== undefined) {
      return Q(yield* ConvertToEnum(arg, record));
    }
    // Share the explicit conversion path, including metadata erasure, with :=.
    if (record.Kind === 'primitive' && (record.Name === 'decimal32' || record.Name === 'decimal64' || record.Name === 'decimal128')) {
      return Q(yield* ConvertValue(arg, record));
    }
    // decimal.md, "Conversions ... Explicit in every direction, and each names
    // its loss": "To an integer: `int64(d)` TRUNCATES TOWARD ZERO."
    //
    // `#table-numeric-conversions` leaves the decimal-to-binary row "Open", and
    // the note beside it explains why the other direction is hard - "which
    // cohort member results". That difficulty is one-sided: a binary type has
    // no cohorts, so there is nothing to choose here, and the design settles all
    // four outgoing directions. This is the one it states that the engine did
    // not have: `int64(d)` and `uint8(d)` were refused as "not assignable".
    //
    // Truncation is exact on the digits rather than through a double, so a
    // decimal with more significant digits than a double holds keeps them: the
    // significand scaled by its exponent, with BigInt division truncating
    // toward zero for either sign. The integer target's own width and wrapping
    // rules then apply unchanged, which is what delegating to `ConvertValue`
    // with the truncated value buys.
    if (isDecimalObject(arg) && record.Kind === 'primitive'
      && (record.Name === 'int' || record.Name === 'uint')) {
      // A decimal NaN or infinity has no integer value: the conversion refuses it.
      if ((arg as { DecimalSpecial?: string }).DecimalSpecial !== undefined) {
        return Q(yield* ConvertValue(arg, record));
      }
      const significand = (arg as { DecimalSignificand: bigint }).DecimalSignificand;
      const exponent = (arg as { DecimalExponent: number }).DecimalExponent;
      const truncated = exponent >= 0
        ? significand * (10n ** BigInt(exponent))
        : significand / (10n ** BigInt(-exponent));
      return Q(yield* ConvertValue(Value(truncated), record));
    }
    return ConversionResult(Q(yield* ConvertValue(arg, record)), record);
  };
  table.push(obj);
  X(InstallTypeLayoutProperties(obj, canonical));
  return obj;
}

/**
 * The refusal for `DefaultValueOf(_t_)` being ~none~: "It is a type error to
 * declare a binding or a field with a type _t_ and no initializer when
 * DefaultValueOf(_t_) is ~none~."
 *
 * Shared by the five sites that raise it, because both faults below were the
 * same expression written five times.
 *
 * It CANONICALIZES before displaying. An annotation resolved inline reaches
 * these sites as an un-interned record, so an empty intersection was named by
 * its members rather than by what it denotes: `let x: N & uint8` reported
 * `"string.<{ brand: "E" }>.<{ brand: "N" }> & uint.<8>"` while the same type
 * behind an alias reported `"never"`. One type, two spellings, two messages.
 *
 * And it does not tell a program to do the impossible. `never` has no default
 * because it has NO VALUES, so "a declaration of it needs an initializer" names
 * a remedy that cannot exist - there is no expression of type `never` to write.
 * The advice was actively wrong in exactly the case the empty-intersection rule
 * makes reachable, which is where a reader is most likely to meet it.
 */
export function NoDefaultValueError(record: TypeRecord) {
  const canonical = CanonicalizeType(record);
  const isNever = canonical.Kind === 'union' && canonical.Members.length === 0;
  if (isNever) {
    return Throw.TypeError('$1 has no values, so no declaration of it can be initialized', Value(displayType(canonical)));
  }
  return Throw.TypeError('$1 has no default value, so a declaration of it needs an initializer', Value(displayType(canonical)));
}

/**
 * A value converted to a decimal of the given width - #table-numeric-conversions,
 * whose row to a decimal is "any numeric type". The ONE implementation behind
 * both spellings of the conversion: calling the type, `decimal128(x)`, and the
 * operator, `x := decimal128`, which the specification calls the same
 * operation. The operator refused every source that was not a literal while the
 * call converted, and neither converted a rational.
 *
 * Undefined where the source is not one this conversion reads, so each caller
 * keeps its own answer for the rest.
 */
export function ConvertToDecimal(arg: Value, width: 32 | 64 | 128, typeName: string): Value | ThrowCompletion | undefined {
  // #sec-parsing: "A `string` is deliberately not a conversion source for a
  // numeric type ... it is enforced at the explicit conversion too", and
  // #sec-convertvalue agrees - a string source at a decimal target reaches none
  // of its steps and throws. This parsed the string instead, so `'5' :=
  // decimal128` and `decimal128('5')` converted where every other numeric type
  // refuses; `decimal128.parse` and `tryParse` are the way from a string, and
  // keep the cohort.
  if (arg instanceof JSStringValue || arg instanceof TypedStringValue) {
    return Throw.TypeError('a string is not a conversion source for $1; use its parse or tryParse', Value(typeName));
  }
  // A NUMBER converts by CARRYING WHAT THE FLOAT HOLDS, as decimal.md
  // settles it: the exact binary expansion, rounded to
  // the width's digits. `decimal128(0.1)` is therefore NOT
  // `decimal128('0.1')` - the first carries the binary approximation the
  // double already was, and the second is exactly one tenth.
  //
  // Making them equal would be the tempting choice and the wrong one: it
  // would launder a binary approximation into an exact-looking decimal and
  // hide the whole reason these types exist.
  // A value of ANY numeric type converts, which is what
  // `#table-numeric-conversions` says of the row - "any numeric type" - and
  // what decimal.md's own example asks for: "`decimal128(someFloat64)` //
  // carries the float's binary value, rounded to 34 digits". A `float64`
  // value arrives as a `TypedNumberValue` rather than a `NumberValue`, so
  // the branch missed it and refused the design's worked example while
  // converting the untyped Number beside it.
  //
  // A wide integer type carries a BigInt, whose value is exact; `Number` of
  // it would round before the conversion this operation exists to perform,
  // so it takes the string route into the digits instead.
  // A FLOAT128 carries its binary value the same way: its EXACT expansion -
  // significand x 2**exponent is significand x 5**-exponent x 10**exponent -
  // reduced where it fits and rounded to the width's digits where it does not,
  // DecimalFromDouble's rule applied to 113 bits instead of 53.
  if (isFloat128Object(arg)) {
    // A float128 NaN or infinity is the decimal's: #sec-explicit-conversion,
    // "The source's exact value if it is representable" - and NaN and the
    // infinities are values of every decimal type.
    if (arg.Float128Class === 'nan') {
      return CreateDecimalSpecial('NaN', width, surroundingAgent.currentRealmRecord);
    }
    if (arg.Float128Class === 'infinity') {
      return CreateDecimalSpecial(arg.Float128Sign < 0 ? '-Infinity' : 'Infinity', width, surroundingAgent.currentRealmRecord);
    }
    const q = arg.Float128Significand;
    const qe = arg.Float128Exponent;
    const exact = qe >= 0 ? { significand: q << BigInt(qe), exponent: 0 } : { significand: q * 5n ** BigInt(-qe), exponent: qe };
    const reduced = ReduceDecimal(exact.significand, exact.exponent);
    const parts = RoundPartsToWidth(reduced, width) === reduced ? reduced : RoundPartsToWidth(exact, width);
    if (!DecimalPartsInRange(parts, width)) {
      return Throw.RangeError('$1 is not in the range of $2', arg, Value(typeName));
    }
    return CreateDecimalValue(parts.significand, parts.exponent, width, surroundingAgent.currentRealmRecord);
  }
  const numericSource = arg instanceof NumberValue
    ? R(arg as NumberValue)
    : arg instanceof BigIntValue
      ? R(arg)
      // `.value` rather than `numberValue()`: a wide integer type carries a
      // BigInt, and `numberValue()` rounds it through a double first - which
      // turned `uint64` 9007199254740993 into ...992 on the way into a
      // `decimal128` that can hold every digit.
      : (isTypedNumber(arg) ? arg.value : undefined);
  if (typeof numericSource === 'bigint') {
    const digits = ParseDecimalDigits(numericSource.toString());
    if (digits) {
      // Rounded to the width like every other source: an exact integer with
      // more digits than the target holds is still an integer the target
      // cannot hold, and `decimal32` keeps seven.
      const rounded = RoundPartsToWidth(digits, width);
      if (!DecimalPartsInRange(rounded, width)) {
        return Throw.RangeError('$1 is not in the range of $2', arg, Value(typeName));
      }
      return CreateDecimalValue(rounded.significand, rounded.exponent, width, surroundingAgent.currentRealmRecord);
    }
  }
  if (typeof numericSource === 'number') {
    // A Number or float NaN or infinity is the decimal's
    // (#sec-decimal-floating-point-types).
    if (!Number.isFinite(numericSource)) {
      const kind = Number.isNaN(numericSource) ? 'NaN' : numericSource > 0 ? 'Infinity' : '-Infinity';
      return CreateDecimalSpecial(kind, width, surroundingAgent.currentRealmRecord);
    }
    const parts = DecimalFromDouble(numericSource, width);
    if (!parts) {
      return Throw.RangeError('$1 has no decimal value', arg);
    }
    // #table-numeric-conversions: "A *RangeError* if the source's exponent
    // is outside the target's range, since a decimal's range is a property
    // of the type rather than of the format."
    //
    // The precision was checked and the range was not, so `decimal32(1e300)`
    // produced a three-hundred-digit value - a significand of one at an
    // exponent no `decimal32` can hold - and said nothing. A decimal that
    // cannot represent its own exponent is not a value of the type.
    if (!DecimalPartsInRange(parts, width)) {
      return Throw.RangeError('$1 is not in the range of $2', arg, Value(typeName));
    }
    return CreateDecimalValue(parts.significand, parts.exponent, width, surroundingAgent.currentRealmRecord);
  }
  if (isDecimalObject(arg)) {
    // A decimal to a decimal of another WIDTH re-rounds to that width's
    // precision and keeps its cohort member where it fits.
    // A decimal NaN or infinity keeps its kind across widths.
    if (arg.DecimalSpecial !== undefined) {
      return CreateDecimalSpecial(arg.DecimalSpecial, width, surroundingAgent.currentRealmRecord);
    }
    const parts = RoundDecimalToWidth(arg, width);
    // The same range rule: a `decimal128` at an exponent no `decimal32`
    // holds is out of range however its digits round.
    if (!DecimalPartsInRange(parts, width)) {
      return Throw.RangeError('$1 is not in the range of $2', arg, Value(typeName));
    }
    return CreateDecimalValue(parts.significand, parts.exponent, width, surroundingAgent.currentRealmRecord);
  }
  // A RATIONAL: its exact value where that has a finite decimal expansion and
  // fits, otherwise its quotient rounded once to the width's digits.
  if (isRationalObject(arg)) {
    const rv = arg as unknown as { RationalNumerator: bigint, RationalDenominator: bigint };
    const parts = DecimalFromRational(rv.RationalNumerator, rv.RationalDenominator, width);
    if (!DecimalPartsInRange(parts, width)) {
      return Throw.RangeError('$1 is not in the range of $2', arg, Value(typeName));
    }
    return CreateDecimalValue(parts.significand, parts.exponent, width, surroundingAgent.currentRealmRecord);
  }
  return undefined;
}

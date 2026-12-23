import {
  makePrimitive, neverType, propertiesInKeyOrder, type ObjectRecord, type PropertyTypeRecord, type TypeRecord,
} from './records.mts';
import { AreDisjoint, HoldsClauses, IsAssignable, IsSubtype, RefinedBaseOf, SameTypeStrict } from './relations.mts';
import { CanonicalObjectOf, CanonicalizeType, RememberCanonicalObject } from './intern.mts';

/**
 * proposal-runtime-types (spec, narrowing): NarrowTo and NarrowFrom are the two
 * halves of every narrowing row. A test over a value of Static Type _s_ against a
 * type _t_ splits _s_ in two: NarrowTo(_s_, _t_) is what the value may be where the
 * test SUCCEEDS, and NarrowFrom(_s_, _t_) is what it may be where the test FAILS.
 * Either may come back ~empty~, meaning that branch is unreachable, and the
 * specification makes that a type error rather than narrowing to `never`: a branch
 * the program wrote and can never take is dead code, not a computation.
 *
 * The sentinel is the string 'empty' rather than a Type Record, deliberately, so a
 * caller cannot confuse it with the `never` type.
 */
export const empty = 'empty';
export type NarrowResult = TypeRecord | typeof empty;

/**
 * `null | undefined`, the type the nullish narrowing forms test against. Each is
 * the literal type of the one value it holds, the same records the checker builds
 * for a written `null` or `undefined` annotation.
 */
export function nullishType(): TypeRecord {
  return {
    Kind: 'union',
    Members: [
      makePrimitive('null'),
      // proposal-runtime-types #sec-null-and-undefined-types: the nullish half
      // is the `undefined` TYPE, not a literal over ~void~. Built over ~void~ it
      // shared no member with a `T | undefined` annotation, so `x ?? d` on the
      // very union the clause names as the optional position was reported as a
      // test that "can never succeed" - dead-code diagnosis of live code.
      makePrimitive('undefined'),
    ],
  } as TypeRecord;
}

function membersOf(t: TypeRecord): readonly TypeRecord[] {
  return t.Kind === 'union' ? (t as { Members: readonly TypeRecord[] }).Members : [t];
}

function isAny(t: TypeRecord): boolean {
  return t.Kind === 'any';
}

function fromMembers(kept: readonly TypeRecord[]): NarrowResult {
  if (kept.length === 0) {
    return empty;
  }
  if (kept.length === 1) {
    return kept[0]!;
  }
  return { Kind: 'union', Members: [...kept] } as TypeRecord;
}

/**
 * Whether a value whose type is _m_ could be one of _t_. Assignability in either
 * direction means the two overlap: _m_ within _t_ means every such value passes,
 * and _t_ within _m_ means some do. Anything involving ~any~ overlaps, since an
 * unknown type must not manufacture a diagnostic.
 */
/**
 * The names `typeof` answers *"number"* for.
 *
 * `sec-narrowing`: "`typeof` is unchanged: it
 * reports *number* for every numeric type, so `typeof v === "number"` narrows
 * `uint8 | string` to `uint8`".
 */
const typeofNumberNames = new Set([
  // The integers are named `uint` and `int` with a WIDTH ARGUMENT, not
  // `uint8`: a list of the spelled names matched the floats and missed every
  // integer, which is why the clause's own `uint8 | string` example still
  // failed after the floats were fixed.
  'number', 'uint', 'int',
  'float16', 'float32', 'float64', 'float128',
  'decimal32', 'decimal64', 'decimal128',
]);

/** Whether _t_ is the `number` type, which a `typeof` test names as a CATEGORY. */
function isNumberCategory(t: TypeRecord): boolean {
  return t.Kind === 'primitive' && t.Name === 'number';
}


/**
 * Whether _m_ and _t_ overlap only through the `typeof` CATEGORY rule, which is
 * not a subtype relation and so is invisible to the steps below.
 *
 * This superseded an `overlaps` that answered the whole question - assignability
 * in either direction, with ~any~ overlapping everything - which was left behind
 * unused when the steps below took that general half over directly. Why the
 * category half still needs stating is unchanged: a `typeof` test names a
 * CATEGORY of types rather than one type, and the specification makes `number`
 * disjoint from the sized numeric types, which is right for assignment and wrong
 * for a `typeof` narrowing.
 */
/**
 * The global constructors whose types are classes to #sec-narrowto and
 * #sec-narrowfrom: nominal types whose values are their instances by prototype
 * chain, with the single-inheritance identity a declared class has. `Symbol`
 * names primitive values, and a `Proxy` takes its target's prototype, so
 * neither is one, nor is `ProxyHandler`.
 */
export const libraryClassNames: ReadonlySet<string> = new Set([
  'AggregateError', 'ArrayBuffer', 'DataView', 'Date', 'Error', 'EvalError', 'FinalizationRegistry', 'Map',
  'RangeError', 'ReferenceError', 'RegExp', 'Set', 'SharedArrayBuffer', 'SyntaxError', 'TokenStream', 'TypeError',
  'URIError', 'WeakMap', 'WeakRef', 'WeakSet',
]);

/**
 * A ~nominal~ that is a class: one whose [[Declaration]] is a class
 * declaration (check.mts `classDeclarationOf`), or a global constructor's type
 * from `libraryClassNames`.
 */
export function isClassNominal(t: TypeRecord): boolean {
  if (t.Kind !== 'nominal') return false;
  if ((t as { Declaration?: { type?: string } }).Declaration?.type === 'ClassDeclaration') return true;
  const name = (t as { LibraryName?: unknown }).LibraryName;
  return typeof name === 'string' && libraryClassNames.has(name);
}

function categoryOverlap(m: TypeRecord, t: TypeRecord): boolean {
  const refined = RefinedBaseOf(m);
  if (refined) return categoryOverlap(refined, t);
  return (isNumberCategory(t) && m.Kind === 'primitive' && typeofNumberNames.has(m.Name))
    || (isNumberCategory(m) && t.Kind === 'primitive' && typeofNumberNames.has(t.Name));
}

/**
 * The part of _s_ that remains where a test against _t_ succeeds.
 *
 * #sec-narrowto, step for step. This was a member FILTER before: it kept every
 * member of _s_ that overlapped _t_ and never replaced one with the narrower
 * _t_, so four of the clause's answers were missing.
 *
 *   - An ~any~ source stayed `any` where step 1 returns _t_, so a checked value
 *     learned nothing from the check.
 *   - A union member WIDER than _t_ was kept whole where the third step keeps _t_:
 *     `if (s === "a")` over a `string | uint8` left `s` at `string`, and
 *     `let x: "a" = s` inside the branch was refused on the strength of the
 *     narrowing that had just succeeded.
 *   - A non-union source overlapping _t_ without either being a subtype came
 *     back ~empty~ where the final step returns their INTERSECTION, so
 *     `o is { b: string }` over an `o: { a: uint8 }` was reported as a test that
 *     can never succeed - dead-code diagnosis of live code, the same fault the
 *     nullish rows carried before.
 *   - A union member overlapping _t_ in the same way was dropped, where it
 *     keeps the values it shares with _t_ as it does alone: `o is { k: 'a' }`
 *     over `{ k: 'a' | 'b', y: string } | { k: 'a', x: uint8 }` left the second
 *     member, and `o.x` was read of a value that has none.
 *
 * The `typeof` category is carried through as a fourth way to keep a member.
 * It has to be: the clause's own example narrows `uint8 | string` by
 * `typeof v === "number"`, and #sec-numeric-types-of-this-proposal makes
 * `number` disjoint from every sized numeric type, so neither subtype test
 * above can see the overlap and the plain algorithm would drop both members.
 */
// #sec-narrowing-flow: the alternative of an object that each was narrowed from.
const narrowedFrom = new WeakMap<TypeRecord, TypeRecord>();
export const NarrowedFrom = (t: TypeRecord): TypeRecord | undefined => narrowedFrom.get(t);
/** Record what the parts of a narrowing of one type were narrowed from, and keep each the same Record in a union. */
export function RememberNarrowed(narrowed: TypeRecord, s: TypeRecord): TypeRecord {
  if (narrowed === s || (s.Kind !== 'object' && s.Kind !== 'nominal' && s.Kind !== 'tuple' && s.Kind !== 'intersection')) return narrowed;
  for (const part of narrowed.Kind === 'union' ? narrowed.Members : [narrowed]) {
    if (part !== s && ['object', 'tuple', 'intersection'].includes(part.Kind) && !narrowedFrom.has(part)) narrowedFrom.set(RememberCanonicalObject(part), s);
  }
  return narrowed;
}

/**
 * #sec-narrowing-flow: what a test finds of the members of an object of type
 * _s_, or of the elements of a tuple, each knowing how _s_ declares it. An
 * instance of a class or an interface is of its type and of what was found,
 * which declares nothing.
 */
function foundIn(narrowed: TypeRecord, s: TypeRecord): TypeRecord {
  if (narrowed === s) return narrowed;
  // What is left of a union is of one of its members.
  if (narrowed.Kind === 'union') return { ...narrowed, Members: narrowed.Members.map((member) => foundIn(member, s)) };
  if (s.Kind === 'union') {
    const of = s.Members.filter((member) => member.Kind === narrowed.Kind && IsSubtype(narrowed, member, []));
    return of.length === 1 ? foundIn(narrowed, of[0]!) : narrowed;
  }
  if (narrowed.Kind === 'intersection') {
    const own = s.Kind === 'intersection' ? s.Members : [s];
    const Members = narrowed.Members.map((member) => {
      if ((member.Kind !== 'object' && member.Kind !== 'tuple') || own.some((part) => part.Kind === member.Kind && SameTypeStrict(member, part, []))) return member;
      if (member.Kind === 'tuple') return member.declared === undefined ? { ...member, declared: null } : member;
      return { ...member, Properties: member.Properties.map((property) => (property.declared === undefined ? { ...property, declared: null } : property)) };
    });
    return { ...narrowed, Members };
  }
  if (narrowed.Kind === 'tuple' && s.Kind === 'tuple') {
    const fixed = narrowed.Elements.length === s.Elements.length && !s.Elements.some(({ Rest }) => Rest);
    const Elements = fixed ? narrowed.Elements.map((element, index) => ({ ...element, Type: foundIn(element.Type, s.Elements[index]!.Type) })) : narrowed.Elements;
    return { ...narrowed, Elements, declared: s.declared === undefined ? s : s.declared };
  }
  if (narrowed.Kind !== 'object' || s.Kind !== 'object') return narrowed;
  let found = false;
  const Properties = narrowed.Properties.map((property) => {
    const of = s.Properties.find(({ key }) => key === property.key);
    if (of && of.optional === property.optional && SameTypeStrict(property.type, of.type, [])) return property;
    found = true;
    const declared = property.declared === undefined && of ? of.declared === undefined ? of : of.declared : property.declared ?? null;
    return { ...property, type: of ? foundIn(property.type, of.type) : property.type, declared };
  });
  return found ? { ...narrowed, Properties } : narrowed;
}

/** The type of the values of both of two types, a member of a union by itself, what _t_ says more of _s_ knowing how _s_ declares it. */
function metType(s: TypeRecord, t: TypeRecord): TypeRecord {
  if (s.Kind === 'union') return CanonicalizeType({ Kind: 'union', Members: s.Members.map((member) => metType(member, t)) } as TypeRecord);
  return metMembers(s, t) ?? foundIn(CanonicalizeType({ Kind: 'intersection', Members: [s, t] } as TypeRecord), s);
}

/**
 * The object type of the values of both of two object types of properties, as
 * CanonicalizeType merges them, each member that _t_ says more of knowing how
 * _s_ declares it; undefined where either has more than properties.
 */
function metMembers(s: TypeRecord, t: TypeRecord): TypeRecord | undefined {
  const plain = (type: TypeRecord): type is ObjectRecord => type.Kind === 'object' && type.IndexSignatures.length === 0 && !type.Call && !type.Construct && !type.ConstructFamilies;
  if (!plain(s) || !plain(t)) return undefined;
  const [own, asked] = [CanonicalObjectOf(s), CanonicalObjectOf(t)];
  if (!plain(own) || !plain(asked)) return undefined;
  const named = new Map(asked.Properties.map((property) => [property.key, property]));
  const met = own.Properties.map((property): PropertyTypeRecord => {
    const other = named.get(property.key);
    if (!other) return property;
    named.delete(property.key);
    const type = metType(property.type, other.type);
    const optional = property.optional && other.optional;
    const readonly = property.readonly || other.readonly;
    if (optional === property.optional && readonly === property.readonly && SameTypeStrict(type, property.type, [])) return property;
    return { ...property, type, optional, readonly, declared: property.declared === undefined ? property : property.declared };
  });
  if (met.some(({ optional, type }) => !optional && type.Kind === 'union' && type.Members.length === 0)) return neverType;
  const Properties = named.size === 0 ? met : propertiesInKeyOrder([...met, ...[...named.values()].map((property) => ({ ...property, declared: property.declared ?? null }))]);
  return RememberCanonicalObject({ ...own, Properties } as TypeRecord);
}

/** Whether a member of an intersection is only what tests have found of its values. */
const declaresNothing = (t: TypeRecord): boolean => (t.Kind === 'tuple' && t.declared === null)
  || (t.Kind === 'object' && t.Properties.length > 0 && t.Properties.every(({ declared }) => declared === null));

/** A type without what tests have found of the members of its values. */
export function WithoutFound(t: TypeRecord): TypeRecord {
  if (t.Kind === 'union' || t.Kind === 'intersection') {
    const declaring = t.Kind === 'union' ? t.Members : t.Members.filter((member) => !declaresNothing(member));
    const Members = (declaring.length > 0 ? declaring : t.Members).map(WithoutFound);
    if (Members.length === t.Members.length && Members.every((member, index) => member === t.Members[index])) return t;
    return CanonicalizeType({ Kind: t.Kind, Members } as TypeRecord);
  }
  if (t.Kind === 'tuple') return t.declared ?? t;
  if (t.Kind !== 'object' || t.Properties.every(({ declared }) => declared === undefined)) return t;
  return { ...t, Properties: t.Properties.flatMap((property) => (property.declared === undefined ? [property] : property.declared ? [property.declared] : [])) };
}

export function NarrowTo(s: TypeRecord, t: TypeRecord): NarrowResult {
  if (isAny(s)) {
    return t;
  }
  // Not a step of its own: IsSubtype(_s_, ~any~) holds, so the second step would
  // return _s_ anyway. Written out because it is reached far more often than it
  // is derived.
  if (isAny(t)) {
    return s;
  }
  if (IsSubtype(s, t, [])) {
    return s;
  }
  // Before _t_ itself is asked for: a member of _s_ can say of an optional member
  // what _t_ leaves out, or overlap _t_ only through the `typeof` category,
  // which the subtype relation does not see.
  if (s.Kind === 'union') {
    const kept: TypeRecord[] = [];
    let met = false;
    for (const m of membersOf(s)) {
      const part = NarrowTo(m, t);
      if (part === empty || membersOf(part).length === 0) continue;
      kept.push(...membersOf(part));
      met ||= part !== m;
    }
    return met && kept.length > 1 ? CanonicalizeType({ Kind: 'union', Members: kept } as TypeRecord) : fromMembers(kept);
  }
  if (IsSubtype(t, s, [])) {
    return RememberNarrowed(foundIn({ ...CanonicalizeType(t) }, s), s);
  }
  // #sec-narrowto: a union target is taken member by member, since
  // CanonicalizeType does not distribute an intersection over a union and
  // `C & (A | B)` would otherwise stand for a type with no values.
  if (t.Kind === 'union') {
    const parts: TypeRecord[] = [];
    for (const m of (t as { Members: readonly TypeRecord[] }).Members) {
      const part = NarrowTo(s, m);
      if (part !== empty) parts.push(part as TypeRecord);
    }
    return parts.length === 0 ? empty : fromMembers(parts);
  }
  // Two ~nominal~ records whose declarations are
  // both CLASS declarations, neither a subtype of the other (both tests just
  // failed), have no common value - the judgment the Early Error of
  // #sec-intersection-type-early-errors makes of `P & Q`. It is made here and
  // not in AreDisjoint: #sec-aredisjoint declines it on purpose, sitting on the
  // interning path where deciding it costs a subtyping walk, and NarrowTo runs
  // only in the checking pass, which is already running IsSubtype. Interfaces
  // and enums stay overlapping, as they do for the intersection rule.
  if (isClassNominal(s) && isClassNominal(t)) {
    return empty;
  }
  if (categoryOverlap(s, t)) {
    return s;
  }
  if (AreDisjoint(s, t)) {
    return empty;
  }
  return RememberNarrowed(metMembers(s, t) ?? foundIn(CanonicalizeType({ Kind: 'intersection', Members: [s, t] } as TypeRecord), s), s);
}

/**
 * The part of _s_ that remains where a test against _t_ fails. A member wholly
 * within _t_ always passes the test and so contributes nothing here; a member that
 * merely overlaps _t_ survives, since some of its values fail.
 */
export function NarrowFrom(s: TypeRecord, t: TypeRecord): NarrowResult {
  if (isAny(s) || isAny(t)) {
    return s;
  }
  return fromMembers(membersOf(s).filter((m) => !(IsAssignable(m, t) && HoldsClauses(m, t))));
}

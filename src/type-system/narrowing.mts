import type { SymbolValue } from '../value.mts';
import {
  makePrimitive, neverType, propertiesInKeyOrder, type ObjectRecord, type PropertyTypeRecord, type TypeRecord,
} from './records.mts';
import { AreDisjoint, HoldsClauses, IsAssignable, IsSubtype, RefinedBaseOf, SameTypeStrict } from './relations.mts';
import { CanonicalObjectOf, CanonicalizeType, RememberCanonicalObject } from './intern.mts';
import { MayShareInstances } from './nominal-evidence.mts';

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
  'AggregateError', 'ArrayBuffer', 'AsyncDisposableStack', 'DataView', 'Date', 'DisposableStack', 'Error', 'EvalError', 'FinalizationRegistry', 'Map',
  'Promise', 'RangeError', 'ReferenceError', 'RegExp', 'Set', 'SharedArrayBuffer', 'SuppressedError', 'SyntaxError', 'TokenStream', 'TypeError',
  'URIError', 'WeakMap', 'WeakRef', 'WeakSet',
]);

/**
 * A ~nominal~ that is a class: one whose [[Declaration]] is a class
 * declaration (check.mts `classDeclarationOf`), or a global constructor's type
 * from `libraryClassNames`.
 */
export function isClassNominal(t: TypeRecord): boolean {
  if (t.Kind !== 'nominal') return false;
  const declared = (t as { Declaration?: { type?: string } }).Declaration?.type;
  if (declared === 'ClassDeclaration' || declared === 'ClassExpression') return true;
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

/** A type that a test found of an object, no member of which its declared type gave, nor any member of what those hold. */
function onlyFound(t: TypeRecord, within: readonly TypeRecord[] = []): TypeRecord {
  if (within.includes(t) || (t.Kind !== 'object' && t.Kind !== 'tuple' && t.Kind !== 'union')) return t;
  const inner = [...within, t];
  if (t.Kind === 'union') return { ...t, Members: t.Members.map((member) => onlyFound(member, inner)) };
  if (t.Kind === 'tuple') return t.declared !== undefined ? t : { ...t, Elements: t.Elements.map((element) => ({ ...element, Type: onlyFound(element.Type, inner) })), declared: null };
  return { ...t, Properties: t.Properties.map((property) => (property.declared !== undefined ? property : { ...property, type: onlyFound(property.type, inner), declared: null })) };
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
      return onlyFound(member);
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

/** The tuple type of the values of both of two tuple types of one length, element by element. */
function metElements(s: TypeRecord, t: TypeRecord): TypeRecord | undefined {
  if (s.Kind !== 'tuple' || t.Kind !== 'tuple' || s.Elements.length !== t.Elements.length || [...s.Elements, ...t.Elements].some(({ Rest }) => Rest)) return undefined;
  const Elements = s.Elements.map((element, index) => ({ ...element, Type: metType(element.Type, t.Elements[index]!.Type) }));
  if (Elements.some(({ Type }) => Type.Kind === 'union' && Type.Members.length === 0)) return neverType;
  if (Elements.every(({ Type }, index) => SameTypeStrict(Type, s.Elements[index]!.Type, []))) return s;
  return { ...s, Elements, declared: s.declared === undefined ? s : s.declared };
}

/**
 * The object type of the values of both of two object types of properties, as
 * CanonicalizeType merges them, each member that _t_ says more of knowing how
 * _s_ declares it, or the like of two tuple types; undefined where either has
 * more than properties.
 */
function metMembers(s: TypeRecord, t: TypeRecord): TypeRecord | undefined {
  if (s.Kind === 'tuple') return metElements(s, t);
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
  if (t.Kind === 'tuple' || t.Kind === 'array') return t.declared ?? t;
  if (t.Kind !== 'object' || t.Properties.every(({ declared }) => declared === undefined)) return t;
  return { ...t, Properties: t.Properties.flatMap((property) => (property.declared === undefined ? [property] : property.declared ? [property.declared] : [])) };
}

/** The keys that lead to a member of which tests found something, a number for an element of a tuple and EVERY_ELEMENT for those of an array. */
export type FoundPath = readonly (string | SymbolValue | number)[];
/** Stands for the elements of an array, of which tests find something of all or of none. */
export const EVERY_ELEMENT = -1;
export function FoundPaths(t: TypeRecord): FoundPath[] {
  if (t.Kind === 'union' || t.Kind === 'intersection') return t.Members.flatMap(FoundPaths);
  if (t.Kind === 'tuple' && t.declared) {
    const { Elements } = t.declared as typeof t;
    return t.Elements.flatMap(({ Type }, index) => (Type === Elements[index]?.Type ? [] : [[index], ...FoundPaths(Type).map((path) => [index, ...path])]));
  }
  if (t.Kind === 'array' && t.declared) return [[EVERY_ELEMENT], ...FoundPaths(t.Element).map((path) => [EVERY_ELEMENT, ...path])];
  if (t.Kind !== 'object') return [];
  return t.Properties.flatMap(({ key, type, declared }) => (declared === undefined ? [] : [[key], ...FoundPaths(type).map((path) => [key, ...path])]));
}

/** A type without what tests have found of one member, which leaves what they found of the others. */
export function WithoutFoundAt(t: TypeRecord, [key, ...rest]: FoundPath): TypeRecord {
  if (key === undefined) return WithoutFound(t);
  if (t.Kind === 'union' || t.Kind === 'intersection') {
    const Members = t.Members.map((member) => WithoutFoundAt(member, [key, ...rest]))
      .filter((member) => t.Kind === 'union' || member.Kind !== 'object' || member.Properties.length > 0 || t.Members.includes(member));
    return CanonicalizeType({ Kind: t.Kind, Members } as TypeRecord);
  }
  if (t.Kind === 'tuple') {
    const declared = t.declared as typeof t | null | undefined;
    if (!declared || typeof key !== 'number' || !declared.Elements[key] || !t.Elements[key]) return t;
    const Elements = t.Elements.map((element, index) => (index !== key ? element
      : rest.length ? { ...element, Type: WithoutFoundAt(element.Type, rest) } : declared.Elements[index]!));
    return Elements.every(({ Type }, index) => SameTypeStrict(Type, declared.Elements[index]!.Type, [])) ? declared : { ...t, Elements };
  }
  if (t.Kind === 'array') {
    const declared = t.declared as typeof t | undefined;
    if (!declared || key !== EVERY_ELEMENT) return t;
    const Element = rest.length ? WithoutFoundAt(t.Element, rest) : declared.Element;
    return SameTypeStrict(Element, declared.Element, []) ? declared : { ...t, Element };
  }
  if (t.Kind !== 'object') return t;
  return { ...t, Properties: t.Properties.flatMap((property) => {
    if (property.key !== key || property.declared === undefined) return [property];
    const type = rest.length ? WithoutFoundAt(property.type, rest) : undefined;
    if (type && !(property.declared && SameTypeStrict(type, property.declared.type, []))) return [{ ...property, type }];
    return property.declared ? [property.declared] : [];
  }) };
}

/** The type of the values of which the same was found: they are read as a test reads them, and nothing is stored through it. */
export function AsFound(t: TypeRecord): TypeRecord {
  if (FoundPaths(t).length === 0) return t;
  switch (t.Kind) {
    case 'union': case 'intersection': return { ...t, Members: t.Members.map(AsFound) };
    case 'array': return { Kind: 'array', Element: AsFound(t.Element), Extent: t.Extent };
    case 'tuple': return { ...t, Elements: t.Elements.map((element) => ({ ...element, Type: AsFound(element.Type) })), declared: undefined };
    case 'object': return { ...t, Properties: t.Properties.map((property) => (property.declared === undefined ? property
      : { ...property, type: AsFound(property.type), readonly: true, writeType: undefined, declared: undefined })) };
    default: return t;
  }
}

const tested = new WeakMap<TypeRecord, TypeRecord>();
/**
 * #sec-narrowto: a type as a test asks for it. The test reads the members of an
 * object and stores to none, so what a store may put there counts for nothing.
 */
export function AsTested(t: TypeRecord): TypeRecord {
  if (t.Kind !== 'object' && t.Kind !== 'union') return t;
  const known = tested.get(t);
  if (known) return known;
  // A type that holds itself is read as it is written where it does.
  tested.set(t, t);
  let result: TypeRecord = t;
  if (t.Kind === 'union') {
    const Members = t.Members.map(AsTested);
    if (Members.some((member, index) => member !== t.Members[index])) result = CanonicalizeType({ Kind: 'union', Members } as TypeRecord);
  } else if (!t.Properties.every((property) => property.readonly && !property.writeType && AsTested(property.type) === property.type)) {
    result = { ...t, Properties: t.Properties.map((property) => ({ ...property, readonly: true, writeType: undefined, type: AsTested(property.type) })) };
  }
  tested.set(t, result);
  return result;
}
/** Whether every value of a type is one of the type that a test asks for. */
const passes = (s: TypeRecord, t: TypeRecord): boolean => {
  if (IsSubtype(s, t, [])) return true;
  const asked = s.Kind === 'any' ? t : AsTested(t);
  return asked !== t && IsSubtype(s, asked, []);
};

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
  if (passes(s, t)) {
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
  // and enums stay overlapping, as they do for the intersection rule. A class
  // whose superclass is not known may extend the other one
  // (#sec-incomplete-nominal-ancestry), and then a value is of both.
  if (isClassNominal(s) && isClassNominal(t) && !MayShareInstances(s, t)) {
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
  return fromMembers(membersOf(s).filter((m) => !((IsAssignable(m, t) || passes(m, t)) && HoldsClauses(m, t))));
}

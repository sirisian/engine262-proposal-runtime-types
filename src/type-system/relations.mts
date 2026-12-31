import { SameValue, exactNumericEquals, exactNumericValue, R } from '../abstract-ops/all.mts';
import { NormalizeMetadataRecord } from '../abstract-ops/runtime-types.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { Value, ObjectValue, NumberValue, isTypedNumber } from '../value.mts';
import { TupleStorageShapeOf, TupleLengthRange, TupleStorageSatisfies, TupleFixedPositions } from './tuple-storage.mts';
import { keyAdmittedBy } from './literal-fit.mts';
import { MetadataKeys } from './metadata-keys.mts';
import type { ConstructContract, ParameterRecord, SignatureRecord, TypeRecord, TupleElementRecord, PropertyTypeRecord } from './records.mts';
import { IsFamilyRecord, ArgumentWeight, GROWING_APPLICATION_LIMIT, unknownType } from './records.mts';
import { IsPlainData, IsValueType, SubclassAddsStorageOver } from './layout.mts';
import { AssignScalarRests, ScalarRestsOf } from './scalar-rests.mts';
import { SequenceAssignment } from './sequence-assignment.mts';
import { DescribeEntryContract, EntryContractImplied, ResultPredicateBindings, SameResultPredicate, UnrestrictedMethodEntry } from './entry-predicate-contracts.mts';
import { ContractPartsOf } from './predicate-implication.mts';
import { fitsNumericType, SubstituteTypeArguments, AppliedInterfaceStructure } from './runtime.mts';
import {
  parameterArgumentType, restElementType, makePrimitive,
  substituteTypeParameters, substituteFreeTypeParameters, mentionsTypeParameter,
} from './records.mts';
import { builtinImplements, libraryExtends, iterationInterfaceRecord, IterationVariance, protocolNameOf, builtinDeclaredProtocols, protocolInterfaceRecord } from './iteration-types.mts';
import { isTemplateArgumentType, templateMembersType } from './template-argument.mts';
import { matchesFamilyPattern } from './family-patterns.mts';
import { CapturedTypesOf, IsOpenCapture } from './repeated-classes.mts';
import { isRangeFamilyName } from './std-signatures.mts';
import { unifyTypeParameters } from './unify.mts';

/**
 * proposal-runtime-types #sec-structural-identity and #sec-subtyping-and-assignability
 * Pure relations over Type Records, with assumption lists so that comparison
 * of recursive types terminates.
 */
interface Assumption { readonly First: TypeRecord, readonly Second: TypeRecord }

/** A tuple iterates as the union of its positions. */
function elementUnionOfTuple(t: TypeRecord): TypeRecord | undefined {
  const elements = (t as { Elements?: readonly { Type: TypeRecord }[] }).Elements;
  if (!elements || elements.length === 0) {
    return undefined;
  }
  if (elements.length === 1) {
    return elements[0].Type;
  }
  return { Kind: 'union', Members: elements.map((e) => e.Type) } as unknown as TypeRecord;
}


/**
 * The keyed collections, which have a family top written argument by argument.
 *
 * Named rather than inlined because the same four names appear in the checker's
 * member dispatch and in the runtime's stamping, and a fifth collection added to
 * one list and not the others is the way this drifts.
 */
export const COLLECTION_LIBRARY_NAMES: ReadonlySet<string> = new Set(['Map', 'Set', 'WeakMap', 'WeakSet']);

/**
 * Is this pair already assumed to hold?
 *
 * Identity alone is not enough for two
 * NOMINAL types. The assumption list exists so that a comparison of recursive
 * types terminates - "assume this pair holds and see whether that is
 * consistent" - and for a nominal pair the thing that recurs is the
 * DECLARATION, not the record: comparing two interfaces walks their structural
 * forms, whose member types reach the interfaces again through records built
 * along the way, and those are not the same objects. An identity compare
 * therefore never matched and the walk never ended, which is why the
 * interface-to-interface step could not be routed at all.
 *
 * Two records of one declaration with the SAME arguments are the same question.
 * The arguments matter: `Box.<uint8>` and `Box.<string>` share a declaration
 * and are not one question, and assuming they were would answer *true* for a
 * pair nothing has checked.
 */
function assumed(assumptions: readonly Assumption[], s: TypeRecord, t: TypeRecord): boolean {
  return assumptions.some((p) => {
    if (p.First === s && p.Second === t) {
      return true;
    }
    if (p.First.Kind !== 'nominal' || p.Second.Kind !== 'nominal'
      || s.Kind !== 'nominal' || t.Kind !== 'nominal') {
      return false;
    }
    return p.First.Declaration === s.Declaration && p.First.DeclarationIdentity === s.DeclarationIdentity
      && p.Second.Declaration === t.Declaration && p.Second.DeclarationIdentity === t.DeclarationIdentity
      && sameArguments(p.First.Arguments, s.Arguments)
      && sameArguments(p.Second.Arguments, t.Arguments);
  });
}

/** Argument lists that name the same instantiation, compared shallowly. */
function sameArguments(a: readonly (TypeRecord | number)[], b: readonly (TypeRecord | number)[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** #sec-sametype */

/**
 * proposal-runtime-types (primitivemetadata.md): two metadata parameterizations are
 * the same type when their metadata AGREE, field for field, rather than when they
 * are the same object. Comparing by identity would have made every written
 * `float32.<{ unit: "m" }>` a fresh type, which would defeat interning: the point of
 * an interned type is that two mentions of one shape are one object.
 */
export function SameMetadata(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (a instanceof Value && b instanceof Value) return SameValue(a, b);
  const ak = MetadataKeys(a);
  const bk = MetadataKeys(b);
  if (ak.length !== bk.length) {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) {
    return false;
  }
  // table-metadata-values: a pattern is equivalent to a pattern with identical
  // source and identical flags. This is why a pattern is carried structurally
  // rather than as a RegExp: two objects are never equal, so one pattern written
  // in two modules would otherwise be two types.
  const ap = a as { __pattern?: boolean, source?: string, flags?: string };
  const bp = b as { __pattern?: boolean, source?: string, flags?: string };
  if (ap.__pattern === true || bp.__pattern === true) {
    // `source` and `flags` reach here in one of two
    // representations - plain JS strings as `metadataValueFromType` builds
    // them, engine `JSStringValue`s when the record was rebuilt from a
    // reflected node - and a raw `===` never equates the two.
    const leaf = (x: unknown) => (typeof x === 'string' ? x
      : (x as { stringValue?(): string })?.stringValue?.());
    // `__pattern` is the marker's own discriminant and is subject to the same
    // two representations as its fields: a plain `true` as built, a
    // `BooleanValue` when rebuilt. Comparing it with `===` was the last leaf
    // keeping a pattern from round-tripping after the CONTAINER was fixed
    // was fixed - three layers of the same mismatch, each hidden by the one
    // above.
    const truthy = (x: unknown) => (x === true || (x as { booleanValue?(): boolean })?.booleanValue?.() === true);
    return truthy(ap.__pattern) === truthy(bp.__pattern)
      && leaf(ap.source) === leaf(bp.source) && leaf(ap.flags) === leaf(bp.flags);
  }
  // table-metadata-values: a range is equivalent to a range of the same shape,
  // with the same bound at each endpoint the shape has, and SameValue at each
  // endpoint's value. Carried structurally for the same reason a pattern is.
  const ar = a as { __range?: boolean, start?: Value, end?: Value, startBound?: string, endBound?: string };
  const br = b as { __range?: boolean, start?: Value, end?: Value, startBound?: string, endBound?: string };
  if (ar.__range === true || br.__range === true) {
    if (ar.__range !== br.__range || ar.startBound !== br.startBound || ar.endBound !== br.endBound) {
      return false;
    }
    const sameEnd = (x: Value | undefined, y: Value | undefined) => (x === undefined || y === undefined ? x === y : SameValue(x, y) === true);
    return sameEnd(ar.start, br.start) && sameEnd(ar.end, br.end);
  }
  return ak.every((k) => {
    if (!Object.hasOwn(b, k)) return false;
    const av = (a as Record<string | symbol, unknown>)[k];
    const bv = (b as Record<string | symbol, unknown>)[k];
    if (av === bv) {
      return true;
    }
    // table-metadata-values: a nested record compares by the same keys and
    // equivalent values without regard to order, and a list by length and by
    // each index in order. Object.keys gives a list's indices, so one recursion
    // serves both, with the array check above keeping the two forms apart.
    // An engine Value is compared as a VALUE, before the nested-record branch
    // below can swallow it. A SymbolValue is a JS object
    // with neither `numberValue` nor `stringValue`, so it fell into that branch
    // and was compared by `Object.keys` on the engine's own fields - identical
    // for any two symbols. Two distinct `Symbol('x')` tags therefore interned
    // to ONE type, and typeprogramming.md offers a symbol tag as precisely the
    // way to get a brand nobody else can forge.
    if (av instanceof Value && bv instanceof Value) {
      return SameValue(av, bv);
    }
    if (av && bv && typeof av === 'object' && typeof bv === 'object'
      && !('numberValue' in av) && !('stringValue' in av)) {
      return SameMetadata(av, bv);
    }
    // Field values are Values, whose sameness is their own; a literal String or
    // Number Value compares by the value it holds.
    const an = (av as { numberValue?(): number, stringValue?(): string });
    const bn = (bv as { numberValue?(): number, stringValue?(): string });
    /* eslint-disable @engine262/mathematical-value -- R asserts a NumberValue, and a metadata field may be a String or any other literal Value */
    if (an?.numberValue && bn?.numberValue) {
      return an.numberValue() === bn.numberValue();
    }
    if (an?.stringValue && bn?.stringValue) {
      return an.stringValue() === bn.stringValue();
    }
    /* eslint-enable @engine262/mathematical-value */
    return false;
  });
}

/**
 * Whether two types are the SAME type: mutual subtyping.
 *
 * sec-sametype defined this by an algorithm carrying three steps keyed on
 * _s_ alone - for an enum, a literal, and a parameterized type - with no mirror
 * for _t_, which made the relation ASYMMETRIC: `SameType("a", string)` answered
 * *true* where `SameType(string, "a")` answered *false*. A relation named for
 * equality that is not symmetric breaks every caller treating it as one, which
 * is how a union of a literal and its base came to discard the base.
 *
 * Mutual subtyping is symmetric BY CONSTRUCTION rather than by an algorithm that
 * must be kept symmetric, and inherits reflexivity and transitivity from
 * IsSubtype - both swept and confirmed - so it is a genuine equivalence. Scala
 * arrived at the same definition, `=:=` being mutual `<:<`.
 *
 * The refinement behaviour is not lost: it lives in IsSubtype, which is where a
 * caller asking "does this refine to that" should go. `SameTypeWithAssumptions`
 * remains the STRUCTURAL comparison IsSubtype uses internally, so this does not
 * recur through it.
 */
export function SameType(s: TypeRecord, t: TypeRecord): boolean {
  return withArgumentsOf(false, () => IsSubtype(s, t, []) && IsSubtype(t, s, []));
}

/**
 * #sec-isassignable: whether an `any` in a type argument or a member fits both ways,
 * as a whole type that is `any` does. It does so in a question of assignability, at
 * every depth. In subtyping, and so in the sameness of two types, `any` is the widest
 * type and no more.
 */
let anyArgumentFits = false;
/** How the applications of a declaration compare in one parameter. _Discarded_: a type that a `void` there asks nothing of, as the completion of an iterator. */
export interface VarianceOf { readonly Variance?: 'covariant' | 'contravariant' | string, readonly Discarded?: boolean }
function withArgumentsOf<T>(assignability: boolean, ask: () => T): T {
  const outer = anyArgumentFits;
  anyArgumentFits = assignability;
  try {
    return ask();
  } finally {
    anyArgumentFits = outer;
  }
}

/**
 * STRUCTURAL identity, for callers that need to know whether two records
 * describe the same type CONSTRUCTION rather than whether they denote the same
 * set of values.
 *
 * Interning is the case: two records that are mutually assignable may still
 * carry different metadata claims, and collapsing them loses the claim. This is
 * the relation the exported `SameType` used to be, kept under a name that says
 * what it does.
 */
/**
 * Set while the intern table is asking whether two records ARE the same, as
 * opposed to whether either refines the other. Dynamic rather than threaded
 * because the question is asked at one place and answered many levels down.
 */
let structuralOnly = false;

export function SameTypeStrict(s: TypeRecord, t: TypeRecord, assumptions: readonly Assumption[]): boolean {
  const outer = structuralOnly;
  structuralOnly = true;
  try {
    return SameTypeWithAssumptions(s, t, assumptions);
  } finally {
    structuralOnly = outer;
  }
}

/**
 * Whether two defaults are the same default, BY VALUE.
 *
 * `===` was the tuple path's test and it is wrong: two declarations of
 * `[uint8 = 7]` evaluate to two Value objects holding the same number, so
 * identity called them different and the two tuples never interned together.
 */
function sameDefault(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  const absent = (v: unknown) => v === undefined || v === 'none';
  if (absent(a) || absent(b)) {
    return absent(a) && absent(b);
  }
  // Reflecting a copying aggregate produces a fresh value. Its contents
  // still denote the same default when the type is reconstructed.
  if (a instanceof ObjectValue && b instanceof ObjectValue) return SameValue(a, b);
  const left = a as { value?: unknown, stringValue?(): string };
  const right = b as { value?: unknown, stringValue?(): string };
  if ('value' in left && 'value' in right) {
    return Object.is(left.value, right.value);
  }
  return false;
}

/** Whether two types are one Type Object. There, a type that names a class by its declaration is none that names the class itself. */
export function SameTypeObject(s: TypeRecord, t: TypeRecord): boolean {
  classesThemselves = true;
  try {
    return SameTypeStructural(s, t);
  } finally {
    classesThemselves = false;
  }
}

let classesThemselves = false;
type NominalType = Extract<TypeRecord, { Kind: 'nominal' }>;
/** Whether a declaration is one of the top level of its source text, which binds it once. */
const isBoundOnce = (declaration: ParseNode): boolean => {
  let at = declaration.parent;
  while (at && ['ExportDeclaration', 'ModuleBody', 'ScriptBody'].includes(at.type)) at = at.parent;
  return at?.type === 'Module' || at?.type === 'Script';
};
/**
 * #sec-dependent-result-instantiation: whether two types name one class or interface.
 * A type that was worked out names a class that can be made more than once by its
 * declaration and by what the type parameters around it are bound to.
 * #sec-interface-declaration-identity: the checker describes an interface that isn't
 * bound yet, and what a module that has run exports holds the bound one. Those are
 * one where the declaration is bound once.
 */
function sameDeclaration(s: NominalType, t: NominalType, assumptions: readonly Assumption[]): boolean {
  if (s.Declaration !== t.Declaration || (classesThemselves && s.ByDeclaration !== t.ByDeclaration)) return false;
  const byDeclaration = !classesThemselves && (s.ByDeclaration || t.ByDeclaration);
  if (!byDeclaration) {
    return s.DeclarationIdentity === t.DeclarationIdentity
      || (!sameRecords && !classesThemselves && (!s.DeclarationIdentity || !t.DeclarationIdentity) && s.Declaration.type === 'InterfaceDeclaration' && isBoundOnce(s.Declaration as ParseNode));
  }
  const wanted = (t.CapturedBindings?.length ? t : s).CapturedBindings ?? [];
  const other = CapturedTypesOf(t.CapturedBindings?.length ? s : t, wanted);
  return wanted.every((capture, index) => IsOpenCapture(capture.Type) || IsOpenCapture(other[index]) || SameTypeWithAssumptions(capture.Type, other[index]!, assumptions));
}

/** Set while the question is whether one record can stand for another. There, one that describes an interface is none that holds the evaluated one. */
let sameRecords = false;
export function SameTypeStructural(s: TypeRecord, t: TypeRecord): boolean {
  const outer = structuralOnly;
  const outerRecords = sameRecords;
  structuralOnly = true;
  sameRecords = true;
  try {
    return SameTypeWithAssumptions(s, t, []);
  } finally {
    structuralOnly = outer;
    sameRecords = outerRecords;
  }
}

function sameArgument(a: TypeRecord | number, b: TypeRecord | number, assumptions: readonly Assumption[]): boolean {
  if (typeof a === 'number' || typeof b === 'number') {
    return a === b;
  }
  // STRICTLY. #sec-issubtype: "A generic class is invariant in its arguments",
  // and #sec-sametypewithassumptions compares two arguments structurally - the
  // specification moved the refinement steps (a literal to its base, a
  // parameterization to its base) OUT of that operation because "that placement
  // made them unreachable".
  //
  // This engine keeps them, behind `structuralOnly`, for the paths that want a
  // refining comparison. An argument is not one of those paths: comparing
  // through the fold made `Map.<"a", uint8>` assignable to `Map.<string,
  // uint8>` and `Box.<"a">` to `Box.<string>`, so a write through the wider
  // binding could store a `string` where the narrower type promised the one
  // literal. Invariance is the whole reason the clause states it.
  //
  // Nothing natural is lost: inference already widens a literal argument to its
  // base, so `new Box("a")` produces `Box.<string>` and not `Box.<"a">`. Only
  // an explicitly written literal argument is affected, which is the case the
  // author asked to be held to.
  return SameTypeStrict(a, b, assumptions);
}

/** #sec-sameargumentlist */
export function SameArgumentList(a: readonly (TypeRecord | number)[], b: readonly (TypeRecord | number)[], assumptions: readonly Assumption[]): boolean {
  return a.length === b.length && a.every((x, i) => sameArgument(x, b[i], assumptions));
}

/** #sec-sametypelist */
export function SameTypeList(a: readonly TypeRecord[], b: readonly TypeRecord[], assumptions: readonly Assumption[]): boolean {
  return a.length === b.length && a.every((x, i) => SameTypeWithAssumptions(x, b[i], assumptions));
}

/**
 * Whether two member lists are the same SET of types.
 *
 * Every member of each must have a partner in the other. Both directions are
 * checked rather than one plus a length test, since a list holding a duplicate
 * would otherwise pair twice against a single member and pass.
 */
function sameMemberSet(a: readonly TypeRecord[], b: readonly TypeRecord[], assumptions: readonly Assumption[]): boolean {
  return a.length === b.length
    && a.every((x) => b.some((y) => SameTypeWithAssumptions(x, y, assumptions)))
    && b.every((y) => a.some((x) => SameTypeWithAssumptions(x, y, assumptions)));
}

function sameTupleElements(a: readonly TupleElementRecord[], b: readonly TupleElementRecord[], assumptions: readonly Assumption[]): boolean {
  return a.length === b.length && a.every((e, i) => e.Rest === b[i].Rest && sameDefault(e.Initial, b[i].Initial) && SameTypeWithAssumptions(e.Type, b[i].Type, assumptions));
}

/**
 * Whether the positions a tuple of value types CARRIES are the positions of
 * the tuple type _t_: as many, each of the same type. A rest of fixed extent
 * is so many positions, so `[uint8, ...[2].<uint8>]` and
 * `[uint8, uint8, uint8]` are one layout under two spellings. A target with a
 * rest of no extent has no one layout, and a tuple of fixed length is not one
 * of it. A target whose length a default leaves open is not judged.
 */
export function TuplePositionsAre(held: readonly TypeRecord[], t: TypeRecord & { Kind: 'tuple' }): boolean {
  const to = TupleStorageShapeOf(t);
  if (!to) {
    return true;
  }
  const positions = TupleFixedPositions(to);
  if (positions === undefined) {
    return to.Rest === undefined && !to.ScalarRuns && !to.Conjuncts;
  }
  return positions.length === held.length && held.every((position, index) => SameType(position, positions[index]));
}

/** Whether two tuple types describe the same storage (TuplePositionsAre). A source with no one length is not judged. */
export function SameTuplePositions(s: TypeRecord & { Kind: 'tuple' }, t: TypeRecord & { Kind: 'tuple' }): boolean {
  const from = TupleStorageShapeOf(s);
  const positions = from ? TupleFixedPositions(from) : undefined;
  return positions === undefined || TuplePositionsAre(positions, t);
}

/**
 * Whether two literal types are one enumerator. Until its enum is evaluated the
 * checker has the value as it is written, and from then on at the type that
 * underlies the enum (#sec-enums).
 */
function sameEnumerator(s: Extract<TypeRecord, { Kind: 'literal' }>, t: Extract<TypeRecord, { Kind: 'literal' }>): boolean {
  if (s.Base.Kind !== 'nominal' || t.Base.Kind !== 'nominal' || !s.Base.EnumMembers || s.Base.Declaration !== t.Base.Declaration) return false;
  const [x, y] = [exactNumericValue(s.Value), exactNumericValue(t.Value)];
  return x !== undefined && y !== undefined && exactNumericEquals(x, y);
}

/**
 * What one question has found of the types within its own, for each way of
 * asking. `type B = { l: A | null, r: A | null }` and the types over it would
 * ask of each part again and again otherwise, four times as often with each.
 * A yes that rests on an assumption (#sec-sametypewithassumptions) goes with
 * the pair that was assumed, and nothing is kept where two signatures are read
 * with their type parameters taken for each other.
 */
const answers: (Map<TypeRecord, Map<TypeRecord, boolean>> | undefined)[] = [];
const agreements: [Map<TypeRecord, boolean>, TypeRecord][] = [];
let askedWithin = 0;
const forgetAgreements = (since: number): void => {
  for (const [of, other] of agreements.splice(since)) of.delete(other);
};

/** #sec-sametypewithassumptions */
export function SameTypeWithAssumptions(s: TypeRecord, t: TypeRecord, assumptions: readonly Assumption[]): boolean {
  if (s === t) {
    return true;
  }
  if (assumed(assumptions, s, t)) {
    return true;
  }
  if (s.Kind === 'primitive' || t.Kind === 'primitive' || assumptions.some(({ First }) => First.Kind === 'parameter')) return compareTypes(s, t, assumptions);
  const way = (structuralOnly ? 1 : 0) + (anyArgumentFits ? 2 : 0) + (classesThemselves ? 4 : 0) + (sameRecords ? 8 : 0);
  const known = answers[way]?.get(s)?.get(t);
  if (known !== undefined) return known;
  const mark = agreements.length;
  askedWithin += 1;
  try {
    const same = compareTypes(s, t, assumptions);
    if (!same) forgetAgreements(mark);
    if (askedWithin > 1) {
      const found = answers[way] ??= new Map();
      let of = found.get(s);
      if (!of) found.set(s, of = new Map());
      of.set(t, same);
      if (same) agreements.push([of, t]);
    }
    return same;
  } finally {
    askedWithin -= 1;
    if (askedWithin === 0) answers.length = agreements.length = 0;
  }
}

function compareTypes(s: TypeRecord, t: TypeRecord, assumptions: readonly Assumption[]): boolean {
  // A literal refines its base and a parameterized type its [[Base]]; the
  // refinement steps of the specification fold those subtype paths in here.
  if (!structuralOnly && s.Kind === 'literal' && t.Kind !== 'literal') {
    // proposal-runtime-types #sec-literal-propagation: a numeric literal takes
    // the type of the position it is written in, and for a complex position
    // that is "the literal as its real component and zero as its imaginary
    // one". Falling back to the literal's base alone made `let r: complex = 5`
    // a `number` against a `complex` and refused it, where the rule is that the
    // literal becomes one.
    //
    // The literal must be representable as the COMPONENT type, which is the
    // same requirement the conversion then applies, so a literal no `float32`
    // holds is no `complex64` either.
    if (t.Kind === 'primitive' && t.Name === 'complex' && isNumericLiteralRecord(s)) {
      const component = t.Arguments?.[0] as TypeRecord | undefined;
      if (component === undefined) {
        // Bare `complex` has `number` components, and every numeric literal is
        // a `number`, so there is nothing further to check.
        return true;
      }
      // REPRESENTABILITY, not subtyping. A literal is not a subtype of
      // `float32` - `5 is float32` is *false*, the literal's own type being
      // `number` - and yet `let f: float32 = 5` is well formed, because a
      // literal takes the type of its position when that type can hold it.
      // Asking IsSubtype here refused every literal for a `complex64`, where
      // the question is the one LiteralValueInType asks: does the component
      // type have this value.
      if (component.Kind !== 'primitive') {
        return false;
      }
      if (component.Name === 'number') {
        // Every numeric literal is a `number`, which is what bare `complex`
        // has; `fitsNumericType` describes the SIZED types and does not name it.
        return true;
      }
      const literalValue = s.Value;
      let mv;
      if (literalValue instanceof NumberValue) {
        mv = R(literalValue);
      } else if (isTypedNumber(literalValue as Value)) {
        // A typed number carries its own value; R is defined over the language
        // types and does not take one.
        mv = (literalValue as { numberValue(): number }).numberValue(); // eslint-disable-line @engine262/mathematical-value -- R does not accept a TypedNumberValue
      } else {
        return false;
      }
      return fitsNumericType(mv, component.Name, component.Arguments ?? []);
    }
    return IsSubtype(s.Base, t, assumptions);
  }
  if (!structuralOnly && s.Kind === 'parameterized' && t.Kind !== 'parameterized') {
    return IsSubtype(s.Base, t, assumptions);
  }
  // proposal-runtime-types #sec-iteration-types: a built-in nominal may DECLARE
  // that it implements an interface. This is refinement rather than structural
  // comparison - the library types are opaque nominals whose members live in
  // side tables, so there is no structural form to compare - and it is placed
  // before the kind guard because the source is ~nominal~ and the target is
  // ~object~, which that guard would otherwise separate without looking.
  // NOT under `strict`, for the reason the refinement folds above are not: these
  // answer "does s satisfy t", a SUBTYPE question, and the intern table asks
  // whether two records ARE the same. A library nominal is not the object type
  // whose members it happens to implement.
  // The strings object of a tagged template is an array that also has `raw`.
  // Asked for an object type, it answers with that member.
  if (!structuralOnly && s.Kind === 'tuple' && isTemplateArgumentType(s)) {
    if (t.Kind === 'object') return IsSubtype(templateMembersType(), t, assumptions);
    // It is an array of its cooked strings, each a string or undefined.
    if (t.Kind === 'array') return s.Elements.every((element) => IsSubtype(element.Type, t.Element, assumptions));
  }
  // #sec-iteration-types: the protocols are interface types, "satisfied
  // structurally through their structural form". A library type, an array and
  // a tuple declare nothing and satisfy one through that form, by the two
  // rules below. A class or interface declared in source reaches one by
  // declaring it, which the nominal arm decides.
  // A string iterates its code points, each a string, so a string type is an
  // `Iterable.<string>` by the rule that makes an array one of its element.
  if (!structuralOnly && protocolNameOf(t) === 'Iterable'
      && ((s.Kind === 'primitive' && s.Name === 'string') || (s.Kind === 'literal' && s.Base.Kind === 'primitive' && s.Base.Name === 'string'))) {
    const element = (t as unknown as { Arguments: readonly (TypeRecord | number)[] }).Arguments[0];
    return element !== undefined && typeof element !== 'number'
      && (element.Kind === 'any' || SameType(element, { Kind: 'primitive', Name: 'string', Arguments: [] } as unknown as TypeRecord));
  }
  // A built-in declares the protocols that it implements (#sec-iteration-types),
  // and an application of one is compared by its declared variance: a
  // `Set.<Circle>` is an `Iterable.<Shape>`, and every iterable an `Iterable.<any>`.
  if (!structuralOnly && protocolNameOf(t) !== undefined && t.Kind === 'nominal') {
    const stringType = { Kind: 'primitive', Name: 'string', Arguments: [] } as unknown as TypeRecord;
    const iterableOf = (element: TypeRecord): TypeRecord[] => {
      const record = protocolInterfaceRecord('Iterable', [element]);
      return record ? [record] : [];
    };
    const declared = s.Kind === 'array' ? iterableOf(s.Element)
      : s.Kind === 'tuple' ? iterableOf(s.Elements.length === 1 ? s.Elements[0]!.Type : { Kind: 'union', Members: s.Elements.map((element) => element.Type) } as unknown as TypeRecord)
        : (s.Kind === 'primitive' && s.Name === 'string') || (s.Kind === 'literal' && s.Base.Kind === 'primitive' && s.Base.Name === 'string') ? iterableOf(stringType)
          : s.Kind === 'nominal' && s.LibraryName !== undefined ? builtinDeclaredProtocols(s.LibraryName, s.Arguments) : [];
    if (declared.some((application) => IsSubtype(application, t, assumptions))) return true;
  }
  if (!structuralOnly && protocolNameOf(t) !== undefined
      && (s.Kind === 'array' || s.Kind === 'tuple' || (s.Kind === 'nominal' && s.LibraryName !== undefined))) {
    const protocol = t as unknown as { Structure: TypeRecord, Declaration: unknown, Arguments: readonly (TypeRecord | number)[] };
    return IsSubtype(s, SubstituteTypeArguments(protocol.Structure, protocol.Declaration, protocol.Arguments), assumptions);
  }
  if (!structuralOnly && s.Kind === 'nominal' && t.Kind === 'object'
      && builtinImplements(s.LibraryName, s.Arguments, (declared) => IsSubtype(declared, t, [...assumptions, { First: s, Second: t }]))) {
    return true;
  }
  // An ARRAY implements `Iterable.<T>` over its element type, and did not,
  // because BUILTIN_IMPLEMENTS is keyed on a [[LibraryName]] and an array type
  // has none - it is ~array~, not ~nominal~, so the branch above could not see
  // it whatever the table said.
  //
  // The omission was invisible from the collections, which ARE in that table, and
  // it left the most obvious iterable in the language unable to reach an
  // `Iterable` parameter: `function f(i: Iterable.<uint8>)` refused a
  // `[].<uint8>` while `_a_ is Iterable.<uint8>` answered *true* for the same
  // value. A tuple reaches this too, every tuple being an array.
  // Likewise: a tuple or an array is not the object type its ITERATION
  // INTERFACE satisfies. Reached from the intern table this made an object
  // record match a tuple already in the table, so `Reflect.makeType({ kind:
  // 'object', ... })` handed back a tuple Type Object - the kit's `objectOf`
  // returning a tuple, which is how this was found.
  if (!structuralOnly && (s.Kind === 'array' || s.Kind === 'tuple') && t.Kind === 'object') {
    const element = s.Kind === 'array'
      ? (s as { Element?: TypeRecord }).Element
      : elementUnionOfTuple(s as TypeRecord);
    if (element) {
      const iterable = iterationInterfaceRecord('Iterable', [element]);
      if (iterable && IsSubtype(iterable, t, [...assumptions, { First: s, Second: t }])) {
        return true;
      }
    }
  }
  // proposal-runtime-types: a generic parameter is opaque within its own
  // declaration. It is a subtype of itself - which is what lets `m(v: T): T`
  // return its argument - and of its constraint, since a constrained parameter
  // is known to be at least that. Nothing else relates to it, because within
  // the declaration nothing else is known about it.
  if (s.Kind === 'parameter' || t.Kind === 'parameter') {
    if (s.Kind === 'parameter' && t.Kind === 'parameter') {
      // #sec-samefunctiontype: two generic signatures' parameters are
      // IDENTIFIED position by position through the assumptions. Where a pair
      // covers either name, the pair decides - `<T, U>(x: T)` against
      // `<U, T>(x: T)` must NOT fall back to "same letter" - and where no pair
      // mentions them the names compare as before.
      // THE SAME PARAMETER FIRST, before any assumption is consulted. A pair
      // added by the constraint rule below - `{ K, keyof T }` while proving
      // `K <: keyof T` through `K`'s constraint - covers the target's name on
      // one side, and consulting it here for `keyof T` against `keyof T` let it
      // DECIDE: its other side is `K`, not `keyof T`, so the pair said no. Two
      // references to one parameter relate whatever the assumptions say.
      // Distinct producer captures cannot collapse in a result join just
      // because both generic declarations spell their parameter T.
      const sameCapturedDeclaration = !s.CapturedDeclaration || !t.CapturedDeclaration
        || s.CapturedDeclaration === t.CapturedDeclaration;
      if (sameCapturedDeclaration && s.Name === t.Name && (s.Arity ?? 0) === (t.Arity ?? 0)) {
        return true;
      }
      const pairs = assumptions.filter((a) => a.First.Kind === 'parameter' && a.Second.Kind === 'parameter'
        && (!s.CapturedDeclaration || a.First.CapturedDeclaration === s.CapturedDeclaration)
        && (!t.CapturedDeclaration || a.Second.CapturedDeclaration === t.CapturedDeclaration));
      if (pairs.some((a) => (a.First as typeof s).Name === s.Name || (a.Second as typeof t).Name === t.Name)) {
        return pairs.some((a) => (a.First as typeof s).Name === s.Name && (a.Second as typeof t).Name === t.Name
          && ((a.First as typeof s).Arity ?? 0) === (s.Arity ?? 0) && ((a.Second as typeof t).Arity ?? 0) === (t.Arity ?? 0));
      }
      // Name AND arity: `W<_>` and `W<_, _>` are different parameters even
      // where a declaration reuses the name, since one stands for a
      // one-argument declaration and the other for a two-argument one.
      // NOT `return false` here. Two parameters with different names may still
      // relate through the source's CONSTRAINT - `K: keyof T` against a return
      // of `keyof T` is the case, `K`'s constraint being exactly the target -
      // and the constraint rule below is the specification's own next step:
      // "if _s_ is a parameter with a constraint, IsSubtype(constraint, _t_)".
      // Returning false short-circuited it whenever the target was also a
      // parameter, which never showed while `keyof T` resolved to nothing and
      // shows the moment it is a deferred parameter record of its own.
    }
    if (s.Kind === 'parameter' && s.Constraint) {
      return IsSubtype(s.Constraint, t, [...assumptions, { First: s, Second: t }]);
    }
    return false;
  }
  if (s.Kind !== t.Kind) {
    return false;
  }
  const next = [...assumptions, { First: s, Second: t }];
  switch (s.Kind) {
    case 'family-pattern': return t.Kind === 'family-pattern' && SameTypeWithAssumptions(s.Template, t.Template, next);
    case 'any':
    case 'void':
      return true;
    case 'deferred':
      // #sec-issubtype: "If _s_.[[Kind]] is ~application~ ... if _s_.[[Builder]]
      // and _t_.[[Builder]] are not the same function, return *false*; return
      // SameArgumentList(...)". And #sec-computed-types: "A deferred ~application~
      // is a subtype only of itself and of the `any` type. Before specialization
      // nothing finer than identity is known about its result, so nothing finer
      // is assumed: two mentions of one deferred call are one type by interning,
      // and two different calls are unrelated until they evaluate."
      //
      // `any` is handled by its own arm above, so identity is the whole of this.
      // `any` is handled by its own arm above, so identity is the whole of this
      // WHERE THERE ARE NO FACTS.
      //
      // #sec-checked-contracts: a contract "is ASSUMED: before specialization ...
      // the checker takes each clause as a known fact about the ~application~
      // Type Record. The second is sound because of the first: any
      // specialization that would falsify an assumption is stopped at the
      // builder, before the code that relied on it runs."
      //
      // So a deferred call carrying facts may relate to MORE than itself - that
      // is the whole purpose of a contract, and the reason `omit`'s caller can
      // learn that dropping properties widens. Consulting them is the remaining
      // step; until a fact is produced, `Facts` is absent and this reduces to
      // identity, which is the conservative reading the clause gives for a call
      // with no contract.
      // A LOWER bound licensed by a fact: `where Reflect.isAssignable(X, return)`
      // says every X value is a `return` value, so `X <: thisApplication`. That
      // is the direction `typeprogramming.md` 6.2 warns is easy to reverse -
      // "checking a generic body that PRODUCES the result needs a lower bound,
      // and for `omit` the true one is `T <: return`".
      if (t.Kind === 'deferred' && licensesLowerBound(t, s, assumptions)) {
        return true;
      }
      // One identity rule for every deferred computation: the same operator -
      // a core tag by spelling, a builder by identity - and pairwise the same
      // operands. This is the rule that used to be stated once here for a
      // builder call and once more, by composed NAME, for `keyof T` and
      // `T[K]` carried as parameters; a name is not an identity (two
      // declarations may both write `T[K]`), and now there is one rule.
      return t.Kind === 'deferred'
        && s.Operator === t.Operator
        && s.DefaultEnvironment === t.DefaultEnvironment
        && SameArgumentList(
          s.Operands as readonly (TypeRecord | number)[],
          t.Operands as readonly (TypeRecord | number)[],
          next,
        );
    case 'primitive':
      return t.Kind === 'primitive' && s.Name === t.Name && SameArgumentList(s.Arguments, t.Arguments, next);
    case 'literal':
      return t.Kind === 'literal' && (SameValue(s.Value, t.Value) || sameEnumerator(s, t)) && SameTypeWithAssumptions(s.Base, t.Base, next);
    case 'parameterized':
      return t.Kind === 'parameterized' && SameMetadata(NormalizeMetadataRecord(s.Metadata), NormalizeMetadataRecord(t.Metadata)) && SameTypeWithAssumptions(s.Base, t.Base, next);
    case 'nominal':
      // A library generic type is identified by [[LibraryName]] and arguments;
      // all library types share one sentinel [[Declaration]], so compare the name
      // when either side is a library type. Otherwise identity is by declaration.
      if (s.LibraryName !== undefined || (t.Kind === 'nominal' && t.LibraryName !== undefined)) {
        return t.Kind === 'nominal' && s.LibraryName === t.LibraryName && SameArgumentList(s.Arguments, t.Arguments, next);
      }
      return t.Kind === 'nominal' && sameDeclaration(s, t, next) && SameArgumentList(s.Arguments, t.Arguments, next)
        // Distinct open member environments must not collapse an inference
        // join. Evaluated nominal identity remains DeclarationIdentity.
        && (s.ByDeclaration || t.ByDeclaration || !s.CapturedBindings?.length || !t.CapturedBindings?.length
          || s.CapturedBindings.length === t.CapturedBindings.length
            && s.CapturedBindings.every((capture, index) => capture.Declaration === t.CapturedBindings![index].Declaration
              && SameTypeWithAssumptions(capture.Type, t.CapturedBindings![index].Type, next)));
    case 'union':
    case 'intersection':
      // Matched as a SET, not a sequence. A union is its members and nothing
      // about their order - `uint8 | string` and `string | uint8` are one type -
      // and comparing them position by position made two spellings of one union
      // different types.
      //
      // Invisible almost everywhere, because a union written in source is
      // canonicalised and two spellings arrive already in the same order. It
      // shows where a union is BUILT: `Promise.race` over a tuple joins its
      // positions in the order it reads them, and the result was not assignable
      // to the same union written the other way round. `Set.<string | uint8>`
      // against a `Set.<uint8 | string>` shows it with no promise involved.
      //
      // This is the same defect one container along - object PROPERTIES were compared
      // positionally for the same reason and were fixed the same way - and it
      // was found the same way, by an assertion that should have held in either
      // spelling and held in only one.
      return t.Kind === s.Kind && sameMemberSet(s.Members, (t as { Members: readonly TypeRecord[] }).Members, next);
    case 'tuple':
      return t.Kind === 'tuple' && sameTupleElements(s.Elements, t.Elements, next);
    case 'array':
      return t.Kind === 'array' && sameExtent(s.Extent, t.Extent, next) && SameTypeWithAssumptions(s.Element, t.Element, next);
    case 'reference':
      return t.Kind === 'reference' && SameTypeWithAssumptions(s.Target, t.Target, next);
    // #sec-threading-shared-modifier: invariant in Target, as ~reference~ is,
    // and for the same reason - the storage is read AND written, so a mismatch
    // in either direction is unsound.
    case 'shared':
      return t.Kind === 'shared' && SameTypeWithAssumptions(s.Target, t.Target, next);
    case 'object': {
      const to = t as Extract<TypeRecord, { Kind: 'object' }>;
      // Matched BY KEY, not by position. An object type is a set of members and
      // not a sequence of them - `{ x: uint8, y: string }` and
      // `{ y: string, x: uint8 }` are one type - and comparing
      // `s.Properties[i]` against `to.Properties[i]` made two records with the
      // same members in a different order unequal.
      //
      // Written source never showed it: the members reach the record in the
      // order they were written, so two spellings of one type were compared
      // position by position and agreed. It surfaces where a record is BUILT
      // rather than parsed, and where two builders happen to emit their members
      // in different orders - which is what `Reflect.isAssignable(type
      // [].<uint8>, type Iterable.<uint8>)` does. The iteration interfaces are
      // reached from two directions, one through the interned type expression
      // and one through `iterationInterfaceRecord` called from the subtype
      // rules, and their nested `IteratorResult` members came out in opposite
      // orders. Every source-level test of ordering passed, which is why this
      // took so long to see: the parser normalises, so only a programmatically
      // reversed record exposes it.
      const sameSlot = (left: TypeRecord | undefined, right: TypeRecord | undefined): boolean =>
        left && right ? SameTypeWithAssumptions(left, right, next) : left === right;
      return t.Kind === 'object' && sameSlot(s.Call, to.Call) && sameSlot(s.Construct, to.Construct)
        && (!s.Construct || s.Construct.Signatures.every((sig, i) => sig.Parameters.every((p, j) => p.Name === to.Construct?.Signatures[i].Parameters[j]?.Name)))
        && (s.ConstructFamilies?.length ?? 0) === (to.ConstructFamilies?.length ?? 0)
        && (!s.ConstructFamilies || s.ConstructFamilies.every((family) => to.ConstructFamilies?.some((other) => sameSlot(family, other))))
        && s.Properties.length === to.Properties.length
        && s.Properties.every((p) => {
          const q = to.Properties.find((other) => other.key === p.key);
          return q !== undefined
            && p.optional === q.optional
            && p.readonly === q.readonly
            // A default is part of what interns, so it is part of sameness. The
            // object path omitted it entirely, which made two types alike but for
            // a default into ONE type whose default was decided by load order.
            && sameDefault(p.initial, q.initial)
            && SameTypeStrict(p.type, q.type, next);
        })
        && s.IndexSignatures.length === to.IndexSignatures.length
        && s.IndexSignatures.every((ix, i) => SameTypeWithAssumptions(ix.Key, to.IndexSignatures[i].Key, next)
          && SameTypeWithAssumptions(ix.Value, to.IndexSignatures[i].Value, next));
    }
    case 'function': {
      const tf = t as Extract<TypeRecord, { Kind: 'function' }>;
      return t.Kind === 'function' && s.Signatures.length === tf.Signatures.length
        && s.Signatures.every((g, i) => {
          // #sec-samefunctiontype: two GENERIC signatures are the same up to
          // renaming. Their type parameters are identified position by position
          // through the assumptions list - the mechanism the recursive cases
          // already use - so `<T>(x: T) => T` and `<U>(x: U) => U` are one type
          // and [[Name]] is never read; kind, variadic marker, variance and
          // arity must agree (constraints and defaults are Parse Nodes here and
          // compare in the resolver-side check).
          const identified = identifyTypeParameters(g, tf.Signatures[i], next);
          if (identified === null) {
            return false;
          }
          const nextG = identified;
          return sameConstructContract(g.ConstructContract, tf.Signatures[i].ConstructContract, nextG)
          && g.Parameters.length === tf.Signatures[i].Parameters.length
          && g.Parameters.every((p, j) => {
            // Rest and Optional are part of a
            // signature's identity, not decoration on the type.
            const q = tf.Signatures[i].Parameters[j];
            // [[Initial]] too. #sec-signature-records: "A parameter's [[Initial]]
            // is ... part of the identity", and SameFunctionType compares it
            // with SameValue. It was omitted, so two function types differing
            // only in a parameter default interned as ONE record - the same
            // collapse the [[Narrows]] comment below describes, one field along.
            // `sameDefault` is the comparison the tuple elements already use.
            return p.Rest === q.Rest && p.Optional === q.Optional && !!p.Ref === !!q.Ref
              && (!!p.DeclaredDefault || p.Initial !== undefined) === (!!q.DeclaredDefault || q.Initial !== undefined)
              && sameDefault(p.Initial, q.Initial)
              && SameTypeWithAssumptions(p.Type, q.Type, nextG);
          })
          // [[ThisType]]: both ~none~ is equal; one ~none~ is unequal; both
          // present are compared as types (spec SameSignature).
          && ((g.ThisType ?? null) === null) === ((tf.Signatures[i].ThisType ?? null) === null)
          && (!g.ThisType || SameTypeWithAssumptions(g.ThisType, tf.Signatures[i].ThisType!, nextG))
          // [[Narrows]] likewise: #sec-declared-narrowing makes a signature's
          // narrowings part of what it establishes, so two signatures that
          // establish different things are different types. Interning compares
          // types with THIS operation rather than by the order key, so a field
          // omitted here makes the two collapse into one interned record - which
          // is what happened before: a constructed guard and a plain predicate
          // of the same shape were the same object.
          && (g.Narrows?.length ?? 0) === (tf.Signatures[i].Narrows?.length ?? 0)
          && (g.Narrows ?? []).every((nw, j) => {
            const other = tf.Signatures[i].Narrows![j]!;
            return nw.Target === other.Target && SameTypeWithAssumptions(nw.Type, other.Type, nextG);
          })
          && (g.Return === null) === (tf.Signatures[i].Return === null)
          && (!g.Return || SameTypeWithAssumptions(g.Return, tf.Signatures[i].Return!, nextG));
        });
    }
    default:
      return false;
  }
}

/**
 * The least length a tuple admits.
 *
 * Per #sec-array-membership: the count of the
 * elements carrying neither a rest nor a default, WHEREVER THEY SIT. This
 * stopped at the first rest, which undercounts the moment an element follows
 * one: `[...[].<uint8>, string]` requires one element and was reported as
 * requiring none.
 */
function tupleMinLength(t: readonly TupleElementRecord[]): number {
  let n = 0;
  for (const e of t) {
    if (!e.Rest && e.Initial === 'none') {
      n += 1;
    }
  }
  return n;
}

/**
 * The range of positions the element at `k` can receive, as [least, greatest].
 *
 * A rest before an element can take nothing, so the element's earliest position
 * is the number of NON-REST elements before it; and a rest at or before it can
 * take any number, so its latest position is unbounded. Where no rest precedes
 * it, an element receives exactly its own index.
 */
function positionRange(t: readonly { readonly Rest: boolean }[], k: number): [number, number] {
  let least = 0;
  let restBefore = false;
  for (let i = 0; i < k; i += 1) {
    if (t[i].Rest) {
      restBefore = true;
    } else {
      least += 1;
    }
  }
  const unbounded = restBefore || t[k].Rest;
  return [least, unbounded ? Infinity : k];
}

/**
 * The type a SOURCE tuple can put at position `i`: the union of the types of
 * every element that could receive it, or null where none can.
 *
 * With one rest at most this is the familiar single type. With several, a
 * position may be reachable by more than one element, and requiring EACH of
 * them to be within the target's position is what keeps the relation sound -
 * the source may put any of them there.
 */
function tupleSourceTypesAt(t: readonly TupleElementRecord[], i: number): TypeRecord[] {
  const types: TypeRecord[] = [];
  for (let k = 0; k < t.length; k += 1) {
    const [least, greatest] = positionRange(t, k);
    if (i >= least && i <= greatest) {
      // A rest element's Type is the ARRAY it stands for; what it puts at ONE
      // position is that array's element (`restElementType`, the same
      // unwrapping a rest parameter needs and for the same reason).
      types.push(t[k].Rest ? restElementType(t[k].Type) : t[k].Type);
    }
  }
  return types;
}

function tupleMaxLength(t: readonly TupleElementRecord[]): number {
  return t.some((e) => e.Rest) ? Infinity : t.length;
}

function tupleTypeAt(elements: readonly TupleElementRecord[], i: number): TypeRecord | null {
  let position = 0;
  for (const e of elements) {
    if (e.Rest) {
      return restElementType(e.Type);
    }
    if (position === i) {
      return e.Type;
    }
    position += 1;
  }
  return null;
}

/** #sec-issubtype */
/** Whether a Type Record is the `any` type, the element of the array family's top. */
function isAnyElement(t: TypeRecord): boolean {
  return t.Kind === 'any';
}

/**
 * #sec-span-type: `Span.<T>` is a library nominal, as `SoA.<T, N>` is, so it is
 * recognised by its LibraryName rather than by a Kind of its own. Keeping it a
 * nominal is deliberate: the window differs from the array types on ownership
 * and not on extent, and a Kind beside `array` would have suggested otherwise.
 */
function isSpanRecord(t: TypeRecord): boolean {
  return t.Kind === 'nominal' && (t as { LibraryName?: string }).LibraryName === 'Span';
}

/** #sec-readonly-span-type: the read-only window, a second library nominal beside `Span`. */
function isReadonlySpanRecord(t: TypeRecord): boolean {
  return t.Kind === 'nominal' && (t as { LibraryName?: string }).LibraryName === 'ReadonlySpan';
}

/**
 * #sec-span-type: the STATED LENGTH of a `Span.<T, N>`, or ~undefined~ where
 * the window's length is not stated.
 *
 * Optional rather than always present because the two cases differ: a view over
 * a resizable buffer cannot carry its length in its type, which is why the view
 * constructor takes a count as an ARGUMENT, while a window over a known run of
 * elements can - and something has to carry it for a bounds check to be elided.
 */
/**
 * Two array extents are the same: equal numbers, both dynamic, or the same
 * TYPE. A value parameter's extent - `[N]` in a generic - is a record, and two
 * mentions of `N` are two records of one type, which `===` called different:
 * `function f<N: uint32>(v: [N].<uint8>): [N].<uint8> { return v; }` refused
 * its own parameter.
 */
function sameExtent(
  a: number | 'dynamic' | TypeRecord,
  b: number | 'dynamic' | TypeRecord,
  assumptions: Parameters<typeof SameTypeWithAssumptions>[2],
): boolean {
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    return SameTypeWithAssumptions(a, b, assumptions);
  }
  return a === b;
}

function spanExtentOf(t: TypeRecord): number | undefined {
  const args = (t as { Arguments?: readonly (TypeRecord | number)[] }).Arguments;
  const second = args && args.length > 1 ? args[1] : undefined;
  return typeof second === 'number' ? second : undefined;
}

/** The element type of a `Span.<T>`, or ~undefined~ for a bare `Span`. */
function spanElementOf(t: TypeRecord): TypeRecord | undefined {
  const args = (t as { Arguments?: readonly TypeRecord[] }).Arguments;
  // A bare `Span`, or one whose argument did not resolve, has no element. It is
  // returned as ~undefined~ rather than defaulted, so a caller decides: the
  // subtype rules below refuse rather than guess, since guessing `any` would
  // make an unresolved argument silently permissive.
  const first = args && args.length > 0 ? args[0] : undefined;
  return first === undefined || first === null ? undefined : first;
}

/**
 * Does this class's declaration say it implements that interface's?
 *
 * #sec-issubtype relates a class to an
 * interface only where the class REFINES it - "a nominal type whose declaration
 * extends or implements that type's declaration" - and the arm below compared
 * STRUCTURES for any class against any interface, so a class that declared
 * nothing satisfied an interface it happened to match. That is the one place
 * this proposal is not structural: "a class states a construction and an
 * identity as well as a shape, and it is the identity that its type is for".
 *
 * Walked up [[Base]] as well, because a class implements what its superclass
 * implements.
 */
/**
 * #sec-issubtype: a type refines another when its declaration extends that
 * type's declaration. An interface declaration extends the interfaces its
 * `extends` list names (#sec-interface-declaration-identity), so an interface
 * refines each of them at the arguments its declaration gives, and each that
 * one extends in turn.
 */
export function InterfaceExtends(s: TypeRecord, interfaceDeclaration: ParseNode, target?: TypeRecord, seen: Set<TypeRecord> = new Set()): boolean {
  if (s.Kind !== 'nominal' || seen.has(s)) return false;
  seen.add(s);
  for (const extended of (s as { Extends?: readonly TypeRecord[] }).Extends ?? []) {
    const resolved = SubstituteTypeArguments(extended, s.Declaration, s.Arguments);
    if (resolved.Kind !== 'nominal') continue;
    // A base written as a generic application may be resolved without the
    // declaration identity its interface carries; it is that interface.
    const targetIdentity = (target as { DeclarationIdentity?: unknown } | undefined)?.DeclarationIdentity;
    const based = target && targetIdentity !== undefined && (resolved as { DeclarationIdentity?: unknown }).DeclarationIdentity === undefined
      ? { ...resolved, DeclarationIdentity: targetIdentity } as TypeRecord : resolved;
    if (resolved.Declaration === interfaceDeclaration && (!target || IsSubtype(based, target, []))) return true;
    if (InterfaceExtends(resolved, interfaceDeclaration, target, seen)) return true;
  }
  return false;
}

/**
 * The array part and the member parts of an array type with members: an
 * interface that extends an array type, or the intersection that spells the
 * same type (#sec-object-types). Null for any other type.
 */
export function ArrayWithMembers(type: TypeRecord): { array: Extract<TypeRecord, { Kind: 'array' }>, members: readonly TypeRecord[] } | null {
  const form = type.Kind === 'nominal' && (type.Declaration as { type?: string } | undefined)?.type === 'InterfaceDeclaration' && type.Structure
    ? SubstituteTypeArguments(type.Structure, type.Declaration, type.Arguments) : type;
  if (form.Kind !== 'intersection') return null;
  const arrays = form.Members.filter((member) => member.Kind === 'array');
  const members = form.Members.filter((member) => member.Kind !== 'array');
  return arrays.length === 1 && members.length > 0 && members.every((member) => member.Kind === 'object')
    ? { array: arrays[0] as Extract<TypeRecord, { Kind: 'array' }>, members } : null;
}

/**
 * The application of an interface that a class or an interface reaches by
 * declaration - through `implements`, `extends` and a superclass - with the
 * arguments each step gives. Undefined where it declares no such relation.
 */
export function InterfaceApplicationOf(s: TypeRecord, interfaceDeclaration: ParseNode): TypeRecord | undefined {
  return InterfaceApplicationsOf(s, interfaceDeclaration)[0];
}

/**
 * Every application of a declaration that a type reaches by declaration. A
 * class may reach one interface at two arguments - `class U extends T
 * implements Sized.<5>` where `T implements Sized.<10>` - and each is a
 * contract some caller holds it by.
 */
export function InterfaceApplicationsOf(s: TypeRecord, interfaceDeclaration: ParseNode, seen: Set<TypeRecord> = new Set(), found: TypeRecord[] = []): TypeRecord[] {
  let current: TypeRecord | undefined = s;
  while (current && current.Kind === 'nominal' && !seen.has(current)) {
    seen.add(current);
    if (current.Declaration === interfaceDeclaration) {
      const application = current;
      if (!found.some((earlier) => SameType(earlier, application))) found.push(application);
      return found;
    }
    const declared = [...(current.Implements ?? []), ...((current as { Extends?: readonly TypeRecord[] }).Extends ?? [])];
    for (const entry of declared) {
      InterfaceApplicationsOf(SubstituteTypeArguments(entry, current.Declaration, current.Arguments), interfaceDeclaration, seen, found);
    }
    current = current.Base ? SubstituteTypeArguments(current.Base, current.Declaration, current.Arguments) : undefined;
  }
  return found;
}

export function ClassImplements(s: TypeRecord, interfaceDeclaration: ParseNode, target?: TypeRecord): boolean {
  let current: TypeRecord | undefined = s;
  const seen = new Set<TypeRecord>();
  while (current && current.Kind === 'nominal' && !seen.has(current)) {
    seen.add(current);
    for (const implemented of current.Implements ?? []) {
      const resolved = SubstituteTypeArguments(implemented, current.Declaration, current.Arguments);
      if (resolved.Kind === 'nominal' && resolved.Declaration === interfaceDeclaration
          && (!target || IsSubtype(resolved, target, []))) return true;
      // A class that implements an interface refines each interface it extends.
      if (resolved.Kind === 'nominal' && InterfaceExtends(resolved, interfaceDeclaration, target)) return true;
    }
    current = current.Base && SubstituteTypeArguments(current.Base, current.Declaration, current.Arguments);
  }
  return false;
}

/**
 * The members a CLASS has, for comparison against an ~object~ type.
 *
 * Not `InterfaceStructureOf`: that is
 * named for what #sec-object-types defines - "The structural form of an
 * interface type ... Every interface has one. A class has none" - and widening
 * it would let the interface-to-interface step start matching classes. A class
 * has no structural FORM and it does have a SHAPE, and this is the one place
 * the difference matters: an object type asks what a value HAS.
 *
 * The shape is the class's [[Structure]], which is its own members merged under
 * the inherited ones and excludes private fields deliberately - a private
 * member is not reachable through a member expression, so no object type can
 * name it.
 */
function ClassShapeOf(t: TypeRecord): TypeRecord | undefined {
  if (t.Kind !== 'nominal' || t.LibraryName !== undefined) {
    return undefined;
  }
  const declared = (t.Declaration as { type?: string } | undefined)?.type;
  if (declared !== 'ClassDeclaration' && declared !== 'ClassExpression') {
    return undefined;
  }
  return t.Structure;
}

/**
 * The structural form of an interface type, where the type has one.
 *
 * #sec-object-types: "The structural form of
 * an interface type is the ~object~ Type Record whose [[Members]] are the
 * members the interface declares, taken together with those it inherits ...
 * Every interface has one. A class has none: a class states a construction and
 * an identity as well as a shape, and it is the identity that its type is for."
 *
 * A LIBRARY nominal is excluded for the reason the class-satisfies-interface arm
 * already gives: the reflection contexts are distinguished by kind, not by
 * shape, and one whose members are a superset of another's must not satisfy it.
 */
/**
 * A TYPE ALIAS's structure, where its nominal record carries one.
 *
 * A generic alias is registered as `{ Kind: 'nominal', Declaration, Arguments }`
 * so a HIGHER-KINDED argument reaches the declaration - `interface I<W<_> =
 * Identity>` binds the CONSTRUCTOR - and a type position was left refusing it.
 * Right for `type Identity<T> = T` bare, where nothing binds T; wrong once every
 * parameter has a default.
 *
 * Gated on the declaration KIND: a CLASS carries a structure too and must not
 * compare structurally - "it is the identity that its type is for".
 */
function AliasStructureOf(t: TypeRecord): TypeRecord | undefined {
  if (t.Kind !== 'nominal') {
    return undefined;
  }
  if ((t as { Declaration?: { type?: string } }).Declaration?.type !== 'TypeAliasDeclaration') {
    return undefined;
  }
  return t.Structure;
}

function InterfaceStructureOf(t: TypeRecord): TypeRecord | undefined {
  if (t.Kind !== 'nominal' || t.LibraryName !== undefined) {
    return undefined;
  }
  if ((t.Declaration as { type?: string } | undefined)?.type !== 'InterfaceDeclaration') {
    return undefined;
  }
  return t.Structure;
}

/** Extra receiving evidence for a class value at an object-member interface.
 * Keep nominal subtyping and writable-location compatibility independent. */
export function ClassValueFitsInterface(source: TypeRecord, target: TypeRecord,
  describe?: (type: TypeRecord) => TypeRecord | null, assumptions: readonly Assumption[] = []): boolean {
  if (source.Kind !== 'nominal' || source.LibraryName !== undefined
      || (source.Declaration.type !== 'ClassDeclaration' && source.Declaration.type !== 'ClassExpression')) return false;
  if (target.Kind === 'union') return target.Members.some((member) => ClassValueFitsInterface(source, member, describe, assumptions));
  if (target.Kind === 'intersection') {
    return target.Members.some((member) => ClassValueFitsInterface(source, member, describe, assumptions))
      && target.Members.every((member) => IsSubtype(source, member, assumptions) || ClassValueFitsInterface(source, member, describe, assumptions));
  }
  if (target.Kind !== 'nominal') return false;
  const required = InterfaceStructureOf(target);
  if (!required || ClassImplements(source, target.Declaration, target)) return false;
  const shape = describe ? describe(source) : source.Structure && SubstituteTypeArguments(source.Structure, source.Declaration, source.Arguments);
  const contract = describe ? describe(target) : SubstituteTypeArguments(required, target.Declaration, target.Arguments);
  if (shape?.Kind !== 'object' || contract?.Kind !== 'object') return false;
  const members = shape.Properties.some((property) => property.protected || property.lookupOnly)
    ? { ...shape, Properties: shape.Properties.filter((property) => !property.protected && !property.lookupOnly) } : shape;
  return IsSubtype(members, contract, [...assumptions, { First: source, Second: target }]);
}

/**
 * #sec-issignaturesubtype: what a call passes and returns is received by value,
 * where an interface takes an instance of a class for its members
 * (#sec-interfaces-semantics).
 */
const receivesValueOf = (s: TypeRecord, t: TypeRecord, assumptions: readonly Assumption[]): boolean => IsSubtype(s, t, assumptions)
  || (s.Kind === 'union' ? s.Members : [s]).every((member) => IsSubtype(member, t, assumptions) || ClassValueFitsInterface(member, t, undefined, assumptions));

/** A literal type whose value is a Number, which a complex position may lift. */
function isNumericLiteralRecord(s: TypeRecord & { Kind: 'literal' }): boolean {
  return s.Value instanceof NumberValue || isTypedNumber(s.Value as Value);
}

/**
 * Whether a deferred application's contract licenses `s <: t`.
 *
 * #sec-checked-contracts: before specialization "the checker takes each clause
 * as a known fact about the ~application~ Type Record". A fact is a SUBTYPE
 * EDGE, and the clause says which way it points: `Reflect.isAssignable(X, return)`
 * gives `X <: thisApplication`.
 *
 * Only that shape is read. A clause asserting a KIND - `reflect(return).kind ===
 * 'object'` - carries no edge and licenses nothing here; it is verified at every
 * evaluation instead, which is the half that already runs.
 */
function licensesLowerBound(
  t: TypeRecord & { Kind: 'deferred' },
  s: TypeRecord,
  assumptions: readonly Assumption[],
): boolean {
  const facts = (t as { Facts?: readonly unknown[] }).Facts;
  if (!facts || facts.length === 0) {
    return false;
  }
  for (const fact of facts) {
    const lower = (fact as { LowerBound?: TypeRecord }).LowerBound;
    if (lower && SameTypeWithAssumptions(s, lower, assumptions)) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a target's return position requires nothing of a source.
 *
 * #sec-issubtype states this beside the ~none~ step the engine already had:
 * "1. If _b_.[[Return]] is ~none~, return *true*. 1. If _b_.[[Return]].[[Kind]]
 * is ~void~, return *true*." The clause gives the reason in the same place - "a
 * caller that has declared it will not use the result" - and
 * #sec-void-type puts it as `void` constraining "the CONSUMER of the result
 * and not the value leaving the function".
 *
 * Without the ~void~ half, `() => string` was refused at `() => void`: every
 * callback whose body ends in an expression - `arr.forEach(x => other.push(x))`,
 * where `push` answers a length - had to be rewritten to discard its own
 * result. That is a VALID PROGRAM REFUSED, and the target's own declaration is
 * what says the result will not be read.
 */
function returnRequiredOfNothing(r: TypeRecord | null | undefined): boolean {
  return !r || r.Kind === 'void';
}

/** Both names admit Type Objects and associated class constructors. */
function isTypeDenotationDomain(t: TypeRecord): boolean {
  return (t.Kind === 'primitive' && t.Name === 'type' && t.Arguments.length === 0)
    || (t.Kind === 'nominal' && t.LibraryName === 'Reflect.TypeObject' && t.Arguments.length === 0);
}

/** The type that a refinement declared by an alias refines, or undefined for any other type (#sec-where-clauses). */
export function RefinedBaseOf(t: TypeRecord): TypeRecord | undefined {
  const refined = t as unknown as { Declaration?: { type?: string, WhereClauses?: readonly unknown[] | null } };
  return refined.Declaration?.type === 'TypeAliasDeclaration' && (refined.Declaration.WhereClauses?.length ?? 0) > 0 ? AliasStructureOf(t) : undefined;
}

/** Whether the check of a value against a type evaluates a clause, of the value or of a part that the check reads. */
function EvaluatesClause(t: TypeRecord, within: Set<TypeRecord> = new Set()): boolean {
  if (RefinedBaseOf(t)) return true;
  if (within.has(t)) return false;
  within.add(t);
  switch (t.Kind) {
    case 'union': case 'intersection': return t.Members.some((member) => EvaluatesClause(member, within));
    case 'object': return t.Properties.some(({ type }) => EvaluatesClause(type, within));
    case 'tuple': return t.Elements.some(({ Type }) => EvaluatesClause(Type, within));
    case 'array': return EvaluatesClause(t.Element, within);
    default: return false;
  }
}

/**
 * #sec-where-clauses: whether the type of a value says that every clause its
 * check against _t_ evaluates holds. It does where it is the refinement, or
 * refines it; a value of the type that is refined is assignable, by a crossing
 * that evaluates the clauses, and need not be of the refinement.
 */
export function HoldsClauses(s: TypeRecord, t: TypeRecord, pairs: readonly Assumption[] = []): boolean {
  if (s === t || pairs.some(({ First, Second }) => First === s && Second === t) || !EvaluatesClause(t)) return true;
  const next = [...pairs, { First: s, Second: t }];
  if (s.Kind === 'union') return s.Members.every((member) => HoldsClauses(member, t, next));
  if (t.Kind === 'union') return t.Members.some((member) => IsAssignable(s, member) && HoldsClauses(s, member, next));
  if (t.Kind === 'intersection') return t.Members.every((member) => HoldsClauses(s, member, next));
  if (s.Kind === 'intersection' && s.Members.some((member) => HoldsClauses(member, t, next))) return true;
  for (let refined: TypeRecord | undefined = s; refined; refined = RefinedBaseOf(refined)) {
    // SameType compares a refinement by its members as well.
    if (refined.Kind === 'nominal' && t.Kind === 'nominal' && RefinedBaseOf(refined) && refined.Declaration === t.Declaration
      && SameArgumentList(refined.Arguments, t.Arguments, [])) return true;
    if (RefinedBaseOf(t) || RefinedBaseOf(refined)) continue;
    if (t.Kind === 'object' && refined.Kind === 'object') {
      const { Properties } = refined;
      return t.Properties.every((wanted) => {
        const held = Properties.find(({ key }) => key === wanted.key);
        return held ? HoldsClauses(held.type, wanted.type, next) : !EvaluatesClause(wanted.type);
      });
    }
    if (t.Kind === 'tuple' && refined.Kind === 'tuple') {
      const { Elements } = refined;
      return t.Elements.length === Elements.length && t.Elements.every((wanted, index) => HoldsClauses(Elements[index]!.Type, wanted.Type, next));
    }
    if (t.Kind === 'array' && refined.Kind === 'array') return HoldsClauses(refined.Element, t.Element, next);
  }
  return false;
}

/**
 * What of _t_ a value of a refinement is of by the type it refines alone, or
 * undefined where that is nothing. A value reaches another refinement of that
 * type only by a crossing that evaluates its predicate (#sec-where-clauses).
 */
function ReachedByRefined(refined: TypeRecord, t: TypeRecord): TypeRecord | undefined {
  if (RefinedBaseOf(refined)) return t;
  if (RefinedBaseOf(t)) return undefined;
  if (t.Kind === 'intersection') return t.Members.some((member) => RefinedBaseOf(member)) ? undefined : t;
  if (t.Kind !== 'union' || !t.Members.some((member) => RefinedBaseOf(member))) return t;
  const Members = t.Members.filter((member) => !RefinedBaseOf(member));
  return Members.length ? { ...t, Members } : undefined;
}

export function IsSubtype(s: TypeRecord, t: TypeRecord, assumptions: readonly Assumption[]): boolean {
  const mark = agreements.length;
  const is = isSubtypeOf(s, t, assumptions);
  if (!is) forgetAgreements(mark);
  return is;
}

function isSubtypeOf(s: TypeRecord, t: TypeRecord, assumptions: readonly Assumption[]): boolean {
  if (s === unknownType || t === unknownType) return true;
  if (t?.Kind === 'family-pattern') return matchesFamilyPattern(s, t, SameTypeStructural);
  // A family bound (`extends uint`) admits every member of its family.
  if (IsFamilyRecord(t)) {
    return !!s && s.Kind === 'primitive' && s.Name === (t as { Name: string }).Name && !IsFamilyRecord(s);
  }
  // The two bound types, `value` and `plain`, admit a type by a predicate over it and not by its
  // structure (#sec-layout-properties), and they admit it as a bound wherever a bound is asked
  // for. A specialization is matched with this relation, so `class Cell<uint8>` beside `value
  // class Cell<T: type extends value>` was never selected: `uint8` is a value type and was no
  // subtype of `value`, and every application took the primary's body.
  if (t && t.Kind === 'primitive' && (t.Name === 'value' || t.Name === 'plain') && t.Arguments.length === 0
      && s && s.Kind !== 'any') {
    return IsAssignable(s, t);
  }
  // A record that is ABSENT relates to nothing. The recursions in
  // SameTypeWithAssumptions follow `s.Base` for a literal and `s.Constraint`
  // for a type parameter, and either can be missing - an unconstrained
  // parameter has no constraint to compare - so this is reached with nothing on
  // the left. Answering "not a subtype" is the meaning of that: there is no
  // type here to be one. It was a dereference instead, which turned a question
  // with an answer into a crash, and only surfaced when generic inference began
  // binding a parameter to a type whose own record has neither field.
  if (s === null || s === undefined || t === null || t === undefined) {
    return false;
  }
  // #sec-vector-types: a vector whose lanes are a parameterization is a
  // subtype of the vector of the same count over a supertype of its lane, as
  // the lane is a subtype of its base: `vector.<float32.<{ m: 1 }>, 3>` is
  // where a `float32x3` is expected, as a meter is where a `float32` is. The
  // left lane must be the parameterization - one representation throughout -
  // so numeric lane widening, which changes the representation, stays out.
  if (s.Kind === 'primitive' && t.Kind === 'primitive' && s.Name === 'vector' && t.Name === 'vector'
      && s.Arguments[1] === t.Arguments[1]
      && typeof s.Arguments[0] === 'object' && typeof t.Arguments[0] === 'object'
      && (s.Arguments[0] as TypeRecord).Kind === 'parameterized'
      && IsSubtype(s.Arguments[0] as TypeRecord, t.Arguments[0] as TypeRecord, assumptions)) {
    return true;
  }
  // #sec-published-return-types: declaration identity excludes inferred
  // results, so it cannot discharge a callable's result obligation.
  if (s.Kind === 'function' && t.Kind === 'function' && s !== t) {
    if (assumed(assumptions, s, t)) return true;
    return IsFunctionSubtype(s, t, [...assumptions, { First: s, Second: t }]);
  }
  if (SameTypeWithAssumptions(s, t, assumptions)) {
    return true;
  }
  // Equal admission domains imply subtyping in both directions, without
  // merging the distinct reflected records or changing constructor values.
  if (isTypeDenotationDomain(s) && isTypeDenotationDomain(t)) return true;
  if (assumed(assumptions, s, t)) {
    return true;
  }
  // A library nominal may be a SUBTYPE of another library nominal, which is the
  // built-in error hierarchy: `TypeError` is an `Error`, as `is` and
  // `instanceof` both already answered, while this relation refused it
  // Same shape as the user-class rule below -
  // "the run time walks a prototype chain and the checker had nothing to walk" -
  // and that fix landed for classes DECLARED IN SOURCE, leaving the built-ins
  // behind for want of a declaration to read.
  //
  // It belongs HERE and not in SameTypeWithAssumptions, where the neighbouring
  // `builtinImplements` clause sits. That operation folds refinement paths into
  // sameness on purpose, and interning compares with it (`GetTypeObject` ->
  // `SameTypeStructural`), so a subtype fact added there makes two DISTINCT
  // types one Type Object: `type RangeError === type Error` answered *true*, and
  // the collapse then showed up as an unrelated-looking bug where the second
  // argument of a two-type call became the first. Subtyping is asymmetric and
  // belongs in the asymmetric operation.
  if (s.Kind === 'nominal' && t.Kind === 'nominal'
      && libraryExtends(s.LibraryName, t.LibraryName)) {
    return true;
  }
  // #sec-ranges: each shape of range implements `RangeBounds`, an interface that
  // only reads the endpoints of a range.
  if (s.Kind === 'nominal' && t.Kind === 'nominal' && t.LibraryName === 'RangeBounds' && isRangeFamilyName(s.LibraryName)) {
    const [from] = s.Arguments;
    const [to] = t.Arguments;
    return typeof from !== 'object' || typeof to !== 'object' || (anyArgumentFits && from.Kind === 'any')
      || IsSubtype(from, to, [...assumptions, { First: s, Second: t }]);
  }
  // Two declarations compared inside their own comparison, each time at
  // arguments no smaller than before, are a proof that does not close: the
  // members of `A.<[].<T>>` against those of `B.<[].<T>>` ask for
  // `A.<[].<[].<T>>>` against `B.<[].<[].<T>>>`, and no assumption above ever
  // names the pair again. Past the limit the relation is not established, and
  // the answer is the one that claims nothing; an interface that is meant to
  // be another says so with `extends`, which needs no comparison of members.
  // It ran until the host stack gave out.
  if (s.Kind === 'nominal' && t.Kind === 'nominal' && s.LibraryName === undefined && t.LibraryName === undefined
      && s.Declaration !== undefined && t.Declaration !== undefined
      && (s.Arguments.length > 0 || t.Arguments.length > 0)) {
    const weight = ArgumentWeight(s.Arguments) + ArgumentWeight(t.Arguments);
    let growing = 0;
    for (const assumption of assumptions) {
      const { First: first, Second: second } = assumption;
      if (first.Kind === 'nominal' && second.Kind === 'nominal' && first.Declaration === s.Declaration && second.Declaration === t.Declaration
          && ArgumentWeight(first.Arguments) + ArgumentWeight(second.Arguments) <= weight) growing += 1;
    }
    if (growing >= GROWING_APPLICATION_LIMIT) return false;
  }
  const next = [...assumptions, { First: s, Second: t }];
  // The ASSUMED half. A checked contract's fact is a
  // LOWER bound on a deferred application - `T <: return` - so it is consulted
  // where the application is the TARGET. #sec-checked-contracts: "the checker
  // takes each clause as a known fact about the ~application~ Type Record", and
  // `typeprogramming.md` 6.2: "checking a generic body that PRODUCES the result
  // needs a lower bound, and for `omit` the true one is `T <: return`".
  //
  // Here rather than in the `case 'deferred':` arm of SameTypeWithAssumptions:
  // that arm fires when the application is the SOURCE, and it is reached only
  // after a kind-equality guard that a `~parameter~` source never passes.
  if (t.Kind === 'deferred' && licensesLowerBound(t, s, assumptions)) {
    return true;
  }
  if (t.Kind === 'any') {
    return true;
  }
  if (s.Kind === 'union') {
    return s.Members.every((m) => IsSubtype(m, t, next));
  }
  // #sec-narrowing-flow: a sequence of whose elements a test found more is still of the type it is declared with.
  if ((s.Kind === 'tuple' || s.Kind === 'array') && s.declared && IsSubtype(s.declared, t, next)) {
    return true;
  }
  // #sec-where-clauses: a refinement is a subtype of the type it refines.
  const refined = RefinedBaseOf(s);
  const reached = refined && ReachedByRefined(refined, t);
  if (reached && IsSubtype(refined, reached, next)) {
    return true;
  }
  if (t.Kind === 'union') {
    return t.Members.some((m) => IsSubtype(s, m, next));
  }
  // proposal-runtime-types `sec-composite-types`, the steps at #sec-issubtype:
  // "If _s_ is a composite type, then if _t_ is the top composite type, return
  // *true*; if _s_ is not the top composite type and _t_ is a composite type
  // that is not the top, return IsSubtype(sShape, the shape of t)."
  //
  // A composite type is COVARIANT IN ITS SHAPE, "which the frozenness of every
  // composite makes sound" - the usual reason width and depth subtyping is
  // unsound for objects is that a wider value can be written through a narrower
  // view, and a frozen object cannot be written at all.
  const sComposite = s.Kind === 'primitive' && s.Name === 'Composite';
  const tComposite = t.Kind === 'primitive' && t.Name === 'Composite';
  if (sComposite) {
    if (tComposite && t.Arguments.length === 0) {
      return true;
    }
    if (tComposite && s.Arguments.length > 0) {
      const sShape = s.Arguments[0] as TypeRecord;
      const tShape = t.Arguments[0] as TypeRecord;
      // composites.md: "a homogeneous `Composite.<[].<T>>` covers the
      // variable-length case". A tuple composite records a fixed ~tuple~ shape,
      // and between two COMPOSITE shapes - both frozen, so the container
      // argument against tuple-to-array subtyping does not arise - a tuple shape
      // is of the variable-length array shape when every element type is of the
      // element type. This is a rule about composite shapes only: a tuple
      // composite remains a subtype of no bare ~array~ TYPE, as the clause says.
      if (sShape.Kind === 'tuple' && tShape.Kind === 'array') {
        if (typeof tShape.Extent === 'number') {
          const shape = TupleStorageShapeOf(sShape);
          if (!shape) return false;
          const range = TupleLengthRange(shape);
          if (range.min !== tShape.Extent || range.max !== tShape.Extent) return false;
        }
        return sShape.Elements.every((e) => IsSubtype(e.Rest ? restElementType(e.Type) : e.Type, tShape.Element, next));
      }
      // A stored tuple supplies one finite list of types. Even a target
      // with several dynamic rests can check that list, without proving
      // inclusion between two variable-length languages or reading values.
      if (sShape.Kind === 'tuple' && tShape.Kind === 'tuple'
          && tShape.Elements.some((e) => e.Rest) && !TupleStorageShapeOf(tShape)
          && sShape.Elements.every((e) => !e.Rest && e.Initial === 'none' && !e.DeclaredDefault)) {
        const runs = ScalarRestsOf(tShape);
        if (runs) return !!AssignScalarRests([runs], sShape.Elements.length, (i, want) => IsSubtype(sShape.Elements[i]!.Type, want, next));
      }
      return IsSubtype(sShape, tShape, next);
    }
    // An ordinary interface keeps its declared capabilities. In particular
    // an absent optional writable property would allow insertion, and an
    // index signature would allow adding keys. Neither is a frozen view.
    if (t.Kind === 'nominal' && InterfaceStructureOf(t)) {
      return IsSubtype(s, AppliedInterfaceStructure(t)!, next);
    }
    if (t.Kind === 'object' && s.Arguments.length > 0) {
      const shape = s.Arguments[0];
      return typeof shape !== 'number' && shape?.Kind === 'object' && !t.IndexSignatures.length
        && t.Properties.every((p) => p.readonly)
        && IsObjectSubtype(shape, t, next);
    }
    // The TUPLE kind, as the clause's IsSubtype steps state: "If t.[[Kind]] is
    // ~tuple~ and sShape.[[Kind]] is ~tuple~, return IsSubtype(sShape, t)". The
    // step was absent here. NOT the ~array~ kind: "it is a subtype of no ~array~
    // type, because an ~array~ type describes a mutable container and every
    // mutating operation on a composite throws".
    if (t.Kind === 'tuple' && s.Arguments.length > 0 && (s.Arguments[0] as TypeRecord).Kind === 'tuple') {
      return IsSubtype(s.Arguments[0] as TypeRecord, t, next);
    }
  }
  // #sec-enums: "An enum type is a subtype of its underlying type, so a value
  // of an enum type is usable wherever the underlying type is required and no
  // conversion is written." The relation held nowhere, because the enum's
  // record did not carry the underlying type to relate it to. Placed
  // before the switch on `t` so it answers for any target the underlying type
  // is a subtype of, which is usually a primitive.
  if (s.Kind === 'nominal' && s.EnumMembers !== undefined && s.Underlying !== undefined) {
    if (IsSubtype(s.Underlying, t, next)) {
      return true;
    }
  }
  // proposal-runtime-types #sec-enums: a literal is NOT a subtype of an enum
  // type. The clause makes the reverse direction explicit - "calling the enum
  // type with a value of the underlying type returns the enumerator whose value
  // it is, and throws a TypeError when it is not one of them" - so an enum-typed
  // binding is initialized by an enumerator or by that call, and admitting a
  // bare literal here would leave the call nothing to validate.
  if (t.Kind === 'intersection') {
    return t.Members.every((m) => IsSubtype(s, m, next));
  }
  if (s.Kind === 'intersection') {
    return s.Members.some((m) => IsSubtype(m, t, next));
  }
  // proposal-runtime-types #sec-threading-shared-modifier: the modifier is not
  // observable in the VALUE. "A value of type T is assignable to storage of type
  // `shared T`, which is how a value is published, and a read of that storage
  // yields a value of T." So at a value boundary the modifier is transparent, and
  // unwraps on whichever side carries it.
  //
  // It unwraps only when the OTHER side is unmarked. Between two shared types the
  // switch below applies, which is invariance in the target, and that is what
  // keeps the distinction load-bearing where it has to be: a WRITABLE member is
  // invariant (IsObjectSubtype), so `{ x: shared uint32 }` is not viewable as
  // `{ x: uint32 }`, and the narrowing regime of a slot (#sec-shared-stability)
  // cannot be laundered by aliasing it through an object type that drops the
  // marker.
  if (s.Kind === 'shared' && t.Kind !== 'shared') {
    return IsSubtype(s.Target, t, next);
  }
  if (t.Kind === 'shared' && s.Kind !== 'shared') {
    return IsSubtype(s, t.Target, next);
  }
  // proposal-runtime-types #sec-issubtype: `[].<any>` is the top of the ARRAY
  // FAMILY - an array of some element type - so every array and every tuple is
  // one. `any` is already the type that accepts every value, and this is that
  // reading carried to the array types.
  //
  // Element invariance is untouched for every other element type: a
  // `[].<uint8>` is still not a `[].<number>`, for the reason the clause gives
  // for a generic class - the wider view would accept a Number into storage
  // typed `uint8`. What makes `any` safe where a general covariance would not
  // be is that a store to an element is checked against the ARRAY's own element
  // type at run time (#table-check-sites), so writing through the wider view is
  // refused whatever the static type said. Kotlin forbids writes through
  // `Array<*>` because it has no such check; this one does.
  //
  // Without this the bound the design writes, `T extends []`, admitted only an
  // array whose element type was literally `any` - which is to say nothing at
  // all, since no array is written that way - and the same was true of an
  // ordinary parameter typed `[].<any>`.
  if (t.Kind === 'array' && t.Extent === 'dynamic' && isAnyElement(t.Element)
      && (s.Kind === 'array' || s.Kind === 'tuple' || isSpanRecord(s))) {
    return true;
  }
  // The COLLECTION family top, by the same reasoning one step along:
  // `Set.<any>` is a set of some element type and `Map.<any, any>` a map of
  // some key and value types, and every specialization reaches its family's
  // top.
  //
  // What makes `any` admissible here is what makes it admissible for the array,
  // and it transfers without weakening: a store into a collection is checked
  // against the RECEIVER's own declared types at run time - `Set.prototype.add`
  // and `Map.prototype.set` route through the [[TypedCollection]] stamp - so
  // writing through the wider view is refused whatever the static type
  // permitted. Element invariance is untouched for every other argument: a
  // `Map.<string, uint8>` is still not a `Map.<string, number>`.
  //
  // Argument by argument rather than all-or-nothing, so `Map.<string, any>`
  // is the map-of-string-keys top and not only the fully-erased form. The
  // array has one argument and so never had to say this.
  //
  // The bound this gives a caller is the one the set operations need:
  // `union<U>(other: Set.<U>)` has no spelling in a checker that cannot say
  // "a Set of some element type", and `Set.<any>` is that spelling.
  //
  // proposal-runtime-types #sec-parameterized-types: the same rule for a USER generic
  // class. Once a bare construction yields a specialization, no value of the
  // bare type `Box` exists and the family needs a spelling; `Box.<any>` is the
  // one the collections already have, and it is sound for the same reason
  // theirs is - a store through the wider view is checked against the
  // INSTANCE's own field type (#sec-typed-storage, [[TypedProperties]]) at run
  // time, whatever the static type permitted. Two nominals of one declaration
  // relate here; a library nominal outside the collection families (`Promise`,
  // `RegExp`) keeps the rule its own clause states.
  const sameFamily = t.Kind === 'nominal' && s.Kind === 'nominal'
    && (t.LibraryName !== undefined
      ? (t.LibraryName === s.LibraryName && COLLECTION_LIBRARY_NAMES.has(t.LibraryName))
      : (s.LibraryName === undefined && t.Declaration !== undefined && sameDeclaration(s, t, next)));
  if (sameFamily && t.Kind === 'nominal' && s.Kind === 'nominal'
      && t.Arguments.length > 0 && t.Arguments.length === s.Arguments.length
      && t.Arguments.some((a) => typeof a !== 'number' && (a as TypeRecord).Kind === 'any')) {
    return t.Arguments.every((want, i) => {
      if (typeof want !== 'number' && (want as TypeRecord).Kind === 'any') {
        return true;
      }
      const have = s.Arguments[i];
      if (typeof want === 'number' || typeof have === 'number') {
        return want === have;
      }
      return SameTypeWithAssumptions(have as TypeRecord, want as TypeRecord, next);
    });
  }
  // #sec-span-coercion: `[].<T>` and `[N].<T>` are both assignable to
  // `Span.<T>`, and a tuple is assignable to it when EVERY position's type is
  // T. The reverse never holds - a window is not assignable to either array
  // type, since neither the storage nor the right to grow it is the window's to
  // give - and that falls out of this rule being one-directional rather than
  // needing a case of its own.
  // #sec-readonly-span-type: an array of either extent, a tuple, a `Span` and a
  // `ReadonlySpan` are each assignable to `ReadonlySpan.<T>` where their element
  // is a SUBTYPE of T. `Span` is invariant "for the reason the array types
  // are"; nothing is stored through this window, and the window made by the
  // coercion carries T, so the wider element is sound here. Nothing is
  // assignable the other way, which again is this rule being one-directional.
  if (isReadonlySpanRecord(t)) {
    const element = spanElementOf(t);
    if (element === undefined) {
      return false;
    }
    const wantExtent = spanExtentOf(t);
    // The wider element is sound because nothing is stored through the window.
    // It is not sound for a subclass that ADDS STORAGE to a value type class:
    // the run is laid out as the subclass, each element read through the
    // window is the subclass's value, and a copy of one into a position of the
    // base is refused when it runs (#sec-value-type-copying). An array of such
    // a subclass is not an array of its base, and is not a window of it either.
    const elementOk = (e: TypeRecord) => isAnyElement(element) || (IsSubtype(e, element, next) && !SubclassAddsStorageOver(e, element));
    if (s.Kind === 'array') {
      return (wantExtent === undefined || s.Extent === wantExtent) && elementOk(s.Element);
    }
    if (s.Kind === 'tuple') {
      return (wantExtent === undefined || s.Elements.length === wantExtent) && s.Elements.every((e) => elementOk(e.Type));
    }
    if (isSpanRecord(s) || isReadonlySpanRecord(s)) {
      const source = spanElementOf(s);
      return source !== undefined && (wantExtent === undefined || spanExtentOf(s) === wantExtent) && elementOk(source);
    }
    return false;
  }
  if (isSpanRecord(t)) {
    const element = spanElementOf(t);
    if (element === undefined) {
      return false;
    }
    // #sec-span-type: a source reaches `Span.<T, N>` only where its length is
    // KNOWN to be N. A `[N].<T>` and a tuple know theirs; a `[].<T>` does not,
    // its length being a run-time fact, so it reaches only the unstated form.
    const wantExtent = spanExtentOf(t);
    const elementOk = (e: TypeRecord) => isAnyElement(element) || SameTypeWithAssumptions(e, element, next);
    if (s.Kind === 'array') {
      if (wantExtent !== undefined && s.Extent !== wantExtent) {
        return false;
      }
      return elementOk(s.Element);
    }
    if (s.Kind === 'tuple') {
      if (wantExtent !== undefined && s.Elements.length !== wantExtent) {
        return false;
      }
      return s.Elements.every((e) => elementOk(e.Type));
    }
    if (isSpanRecord(s)) {
      const source = spanElementOf(s);
      if (source === undefined) {
        return false;
      }
      // Forgetting a length is always safe; inventing one is not. So
      // `Span.<T, N>` reaches `Span.<T>`, and the reverse is refused.
      if (wantExtent !== undefined && spanExtentOf(s) !== wantExtent) {
        return false;
      }
      return elementOk(source);
    }
    return false;
  }
  // #sec-issubtype: a callable value is an Object. Its signature guarantees
  // the empty object contract, without inventing any named member or indexer.
  if (s.Kind === 'function' && t.Kind === 'object' && t.Properties.length === 0 && t.IndexSignatures.length === 0) {
    return true;
  }
  // #sec-issubtype's two structural steps.
  // They come BEFORE the step that separates the kinds, which is the whole
  // point: #sec-object-types names the failure this prevents - "Without it the
  // rules would refuse `f({ a: 'a' })` for `interface IExample { a: string; }`,
  // since an interface is a ~nominal~ type and an object literal's type is
  // ~object~, and the step separating the kinds would answer before any member
  // was inspected." That was the engine's behaviour.
  //
  // Each step continues with `next`, the assumption list carrying this pair:
  // an interface whose member type mentions the interface itself makes the
  // structural comparison recursive, and the assumption list is what ends it.
  // Passing `assumptions` unchanged blew the stack on two interfaces.
  //
  // A CLASS source is deliberately not routed here. It has no structural form,
  // so a class that declares no `implements` must not satisfy an interface by
  // shape; the class-satisfies-interface arm below handles the declared case.
  {
    // A generic interface's [[Structure]]
    // carries ~parameter~ records, so an application's arguments have to be
    // substituted here as they are at the membership site - these are the two
    // consumers the same erasure damaged, and fixing membership alone left an
    // object type comparing against unsubstituted parameters and matching
    // nothing.
    //
    // The comment above says these are "different questions of the same record";
    // they are, and they need the same substitution to ask them of the right
    // structure.
    // An ALIAS carrying a resolved structure compares through it, as an
    // interface does, and for the same reason these steps come BEFORE the one
    // that separates the kinds.
    const targetAlias = AliasStructureOf(t);
    if (targetAlias && s.Kind === 'object') {
      return IsSubtype(s, targetAlias, next);
    }
    const sourceAlias = AliasStructureOf(s);
    if (sourceAlias && t.Kind === 'object') {
      return IsSubtype(sourceAlias, t, next);
    }
    // #sec-interfaces-semantics: an interface "may also type an object, an array, or a
    // function structurally", and #sec-object-types: an interface of call
    // signatures denotes a ~function~ record. A function source may also
    // satisfy an empty object structure; normalize the interface before
    // checking that relation. Gated on ~object~ alone, a function value
    // reaching a callable interface - `f((x) => {})` at `f(a: V)` for
    // `interface V { (uint32) }` - was refused, and the interface and object-type
    // spellings of one function type were not interchangeable.
    const targetStructure = InterfaceStructureOf(t);
    // #sec-object-types: the structural form of an interface that extends an
    // array or tuple type is the intersection of that base with the record of
    // its members, and an array or a tuple is compared with that form.
    if (targetStructure?.Kind === 'intersection' && (s.Kind === 'array' || s.Kind === 'tuple')) {
      return IsSubtype(s, SubstituteTypeArguments(targetStructure, (t as { Declaration?: unknown }).Declaration, (t as { Arguments?: readonly (TypeRecord | number)[] }).Arguments), next);
    }
    if (targetStructure && (s.Kind === 'object' || s.Kind === 'function')) {
      return IsSubtype(s, SubstituteTypeArguments(targetStructure, (t as { Declaration?: unknown }).Declaration, (t as { Arguments?: readonly (TypeRecord | number)[] }).Arguments), next);
    }
    const sourceStructure = InterfaceStructureOf(s);
    // #sec-interface-declaration-identity: "A base that is not an interface
    // type declares nothing; the interface is a subtype of it through its
    // structural form." An interface that extends an array or tuple type is
    // compared with an array or tuple through that form, the intersection of
    // the base with its members.
    if (sourceStructure?.Kind === 'intersection' && (t.Kind === 'array' || t.Kind === 'tuple')) {
      return IsSubtype(SubstituteTypeArguments(sourceStructure, (s as { Declaration?: unknown }).Declaration, (s as { Arguments?: readonly (TypeRecord | number)[] }).Arguments), t, next);
    }
    if (sourceStructure && (t.Kind === 'object' || (t.Kind === 'function' && sourceStructure.Kind === 'function'))) {
      return IsSubtype(SubstituteTypeArguments(sourceStructure, (s as { Declaration?: unknown }).Declaration, (s as { Arguments?: readonly (TypeRecord | number)[] }).Arguments), t, next);
    }
    // The rule: AN OBJECT TYPE ASKS WHAT A VALUE HAS. A class instance has its
    // members, so it reaches an object-typed position; what it does not reach
    // without saying so is an INTERFACE, which asks what a class promised.
    //
    // Without this a class could reach no structural position at all -
    // `function f(p: { x: uint8 })` refused `new Point()` while the same value
    // passed through `any` at run time, and `is` agreed with the run time. The
    // checker and the run time disagreed, which is the shape of gap this
    // closes.
    // A stamped reflection context is an Object even though its nominal record
    // deliberately has no structural member model. This category relation does
    // not make distinct reflection hosts interchangeable or invent their shape.
    if (t.Kind === 'object' && t.Properties.length === 0 && t.IndexSignatures.length === 0
      && s.Kind === 'nominal' && (s.Declaration as { type?: string })?.type === 'ReflectionContext') {
      return true;
    }
    const sourceClassShape = ClassShapeOf(s);
    if (sourceClassShape && t.Kind === 'object') {
      const { Declaration, Arguments } = s as Extract<TypeRecord, { Kind: 'nominal' }>;
      return IsSubtype(SubstituteTypeArguments(sourceClassShape, Declaration, Arguments), t, next);
    }
    // Interface to interface, where neither refines the other: both have a
    // structural form, so the question is width subtyping between them.
    //
    // Interface to interface, where neither refines the other: both have a
    // structural form, so the question is width subtyping between them.
    //
    // Routed at last, and NOT by task B alone. Two things had to change. The
    // assumption list had to key a nominal pair on its [[Declaration]], which
    // task B did and which a recursive interface needs. And this guard could
    // not call `SameType(s, t)`: instrumenting the pair showed the step being
    // re-entered with an assumption list of length ZERO every time, so nothing
    // was recursing THROUGH the list at all - `SameType` on two nominals
    // re-enters IsSubtype from the top, and the two called each other forever.
    // Identical types are already answered above by
    // `SameTypeWithAssumptions(s, t, assumptions)`, so the guard was redundant
    // as well as fatal.
    //
    // Two instantiations of ONE declaration are excluded, and that is not the
    // self-comparison the removed `SameType` guard was reaching for: they are
    // the DECLARATION-SITE VARIANCE question, which the nominal arm below
    // answers from the `in`/`out` modifiers. Comparing their structures here
    // made every generic interface covariant by inference and turned
    // `B.<uint8> <: B.<uint8 | string>` *true* for a declaration that carries
    // no modifier - "the conservative default" - which the generics suite
    // caught.
    const declarationOf = (r: TypeRecord): unknown => (r as { Declaration?: unknown }).Declaration;
    if (sourceStructure && targetStructure && declarationOf(s) !== declarationOf(t)) {
      // #sec-issubtype: "a type is a subtype of every type it refines". An
      // interface refines each interface its declaration extends, at the
      // arguments it gives, and that is decided before the two structural
      // forms are compared.
      if ((declarationOf(t) as { type?: string } | undefined)?.type === 'InterfaceDeclaration'
        && InterfaceExtends(s, declarationOf(t) as ParseNode, t)) return true;
      // The structural form of an application has its arguments substituted.
      // Compared as declared, `interface H extends G.<uint8>` did not reach
      // `G.<uint8>`, whose form still read `T`.
      const applied = (r: TypeRecord, structure: TypeRecord): TypeRecord => SubstituteTypeArguments(structure,
        declarationOf(r), (r as { Arguments?: readonly (TypeRecord | number)[] }).Arguments);
      return IsSubtype(applied(s, sourceStructure), applied(t, targetStructure), next);
    }
  }
  if (s.Kind !== t.Kind) {
    return false;
  }
  switch (s.Kind) {
    case 'array': {
      const ta = t as Extract<TypeRecord, { Kind: 'array' }>;
      // #sec-array-and-tuple-types: the extents must AGREE. A dynamic target
      // used to skip this check, which made `[4].<T>` assignable to `[].<T>` -
      // the unsoundness `Span.<T>` exists to replace, since a `[].<T>` may be
      // grown and a fixed array may not. `function f(p: [].<uint32>) {
      // p.push(9); }` accepted a `[4].<uint32>` and threw at the push.
      //
      // A function wanting "any array of T, however long" says `Span.<T>`
      // (#sec-span-type): the type that promises reading and writing elements
      // and says nothing about growth.
      if (!sameExtent(ta.Extent, s.Extent, next)) {
        return false;
      }
      // A fixed target with an `any` element still fixes the extent, and takes
      // any element type within it.
      if (isAnyElement(ta.Element)) {
        return true;
      }
      return SameTypeWithAssumptions(s.Element, ta.Element, next);
    }
    case 'tuple': {
      const tt = t as Extract<TypeRecord, { Kind: 'tuple' }>;
      // #sec-issubtype: a tuple's positions are covariant, with one exception.
      // A position of a value type class is laid out IN the tuple, so a tuple
      // whose position is of a subclass that adds storage is not a tuple of
      // the base: it is longer, and a store of the base through the wider type
      // would be refused where it is made. An array's element and a class
      // position already refuse such a subclass (SubclassAddsStorageOver); a
      // subclass that adds nothing has the base's layout and stays a subtype.
      const position = (source: TypeRecord, target: TypeRecord): boolean => IsSubtype(source, target, next)
        && !SubclassAddsStorageOver(source, target);
      const sourceShape = TupleStorageShapeOf(s);
      const targetShape = TupleStorageShapeOf(tt);
      if (sourceShape && targetShape) {
        return TupleStorageSatisfies(sourceShape, targetShape, position);
      }

      // An unresolved/general shape supplies no proof against a finite run.
      if (sourceShape?.Runs || targetShape?.Runs) return false;
      if (tupleMinLength(s.Elements) < tupleMinLength(tt.Elements)) {
        return false;
      }
      if (tupleMaxLength(s.Elements) > tupleMaxLength(tt.Elements)) {
        return false;
      }
      // Per #sec-issubtype. Where the TARGET
      // has more than one rest its positions are not determined by their index,
      // and the exact relation is inclusion between two regular languages - a
      // product construction, which a subtyping check cannot afford to run at
      // every use. The rule is conservative there and says so: the element
      // lists must correspond one for one, which is sound and is exact whenever
      // they do.
      if (tt.Elements.filter((e) => e.Rest).length > 1) {
        if (s.Elements.length !== tt.Elements.length) {
          return false;
        }
        return s.Elements.every((se, i) => se.Rest === tt.Elements[i].Rest
          && position(
            se.Rest ? restElementType(se.Type) : se.Type,
            tt.Elements[i].Rest ? restElementType(tt.Elements[i].Type) : tt.Elements[i].Type,
          ));
      }
      const count = Math.max(s.Elements.length, tt.Elements.length);
      for (let i = 0; i < count; i += 1) {
        const sourceTypes = tupleSourceTypesAt(s.Elements, i);
        if (sourceTypes.length === 0) {
          continue;
        }
        const ttI = tupleTypeAt(tt.Elements, i);
        if (ttI !== null && !sourceTypes.every((st) => position(st, ttI))) {
          return false;
        }
      }
      return true;
    }
    case 'reference':
      return SameTypeWithAssumptions(s.Target, (t as Extract<TypeRecord, { Kind: 'reference' }>).Target, next);
    case 'shared':
      return SameTypeWithAssumptions(s.Target, (t as Extract<TypeRecord, { Kind: 'shared' }>).Target, next);
    case 'object':
      return IsObjectSubtype(s, t as Extract<TypeRecord, { Kind: 'object' }>, next);
    case 'function':
      return IsFunctionSubtype(s, t as Extract<TypeRecord, { Kind: 'function' }>, next);
    case 'nominal': {
      // proposal-runtime-types (regexp.md and the library types generally): a raw
      // library type, written with no type arguments, is the supertype of every
      // parameterization of the same library type. This is what lets a bare
      // `RegExp` annotation hold a `RegExp.<Captures, Groups>` value inferred from
      // a literal, while `RegExp.<Captures, Groups>` itself remains invariant, so a
      // capture-shape mismatch between two written parameterizations is still an
      // error. Identity for same-argument nominals is handled by SameType above.
      const tn = t as Extract<TypeRecord, { Kind: 'nominal' }>;
      // proposal-runtime-types #sec-generic-variance: "where a parameter is
      // covariant, one instantiation is a subtype of another along that position
      // when the argument in the first is a subtype of the argument in the
      // second; where contravariant, when the reverse holds; where neither is
      // declared, the position is invariant".
      //
      // Only two instantiations of the SAME declaration relate this way, and
      // only where some parameter carries a modifier - so a declaration that
      // declares no variance behaves exactly as it did, which is the default the
      // clause calls conservative.
      // A BARE `RegExp` is the SUPERTYPE of every parameterization.
      // #sec-typed-regular-expressions: "A bare `RegExp`, the raw library type, is the supertype of
      // every such parameterization, so it holds a literal of any shape while a
      // written parameterization does not hold a value of another."
      //
      // Stated for RegExp ALONE, and deliberately: #sec-untyped-collections
      // notes that the rule is "stated per family rather than as a general rule
      // about an unparameterized built-in, because the families do not agree on
      // what an unparameterized use means". A bare `Map` is NOT this - it is the
      // untyped collection, whose typed and untyped forms "coexist in one
      // program without interacting" - so widening this to every library name
      // would decide a question the specification has not asked.
      if (s.LibraryName === 'RegExp' && tn.LibraryName === 'RegExp'
          && tn.Arguments.length === 0) {
        return true;
      }
      if (s.LibraryName === tn.LibraryName && sameDeclaration(s, tn, next)
        && s.Arguments.length === tn.Arguments.length
        && s.Arguments.length > 0) {
        // A LIBRARY type has no Declaration to carry a variance annotation - it
        // is a name in a set - so its declared variance is stated here.
        //
        // #sec-generic-variance: "A promise's two parameters are COVARIANT ...
        // Neither type is written through a promise - a promise is settled once,
        // by the code that created it, and every position either type is read
        // from is a HANDLER'S PARAMETER". So the mutable-container hazard that
        // makes `Map`'s parameters invariant does not arise, and `Map` is
        // deliberately absent from this table.
        //
        // The iteration types declare theirs with their parameters (#sec-iteration-types).
        const params: readonly VarianceOf[] | undefined = s.LibraryName === 'Promise' ? [{ Variance: 'covariant' }, { Variance: 'covariant' }]
          : (s.LibraryName && IterationVariance(s.LibraryName))
            || (s.Declaration as { TypeParameters?: { TypeParameterList?: readonly VarianceOf[] } } | undefined)?.TypeParameters?.TypeParameterList;
        if (params?.some((p) => p.Variance !== undefined)) {
          return s.Arguments.every((sa, i) => {
            const ta = tn.Arguments[i] as TypeRecord;
            const { Variance: variance, Discarded: discarded } = params[i] ?? {};
            // In a question of assignability an `any` fits both ways here as it
            // does as a whole type (#sec-isassignable). Every promise method
            // rejects with `any`, since anything may throw, and has to fit a
            // `Promise.<uint8, Error>`. An invariant parameter, as a mutable
            // container has, is compared exactly.
            const fits = (from: TypeRecord, to: TypeRecord): boolean => (anyArgumentFits && (from.Kind === 'any' || to.Kind === 'any'))
              || (to.Kind === 'void' && discarded === true) || IsSubtype(from, to, next);
            if (variance === 'covariant') return fits(sa as TypeRecord, ta);
            if (variance === 'contravariant') return fits(ta, sa as TypeRecord);
            return SameTypeWithAssumptions(sa as TypeRecord, ta, next);
          });
        }
      }
      // #sec-issubtype and #sec-interfaces-semantics: the resolved declared
      // hierarchy proves nominal refinement. Member compatibility is verified
      // at the declaration/application boundary, not again from a symbolic
      // member summary here. In particular, a recursive self result can still
      // be symbolic while the implements arguments carry runtime identities.
      if ((s.Declaration.type === 'ClassDeclaration' || s.Declaration.type === 'ClassExpression')
        && s.LibraryName === undefined && tn.Declaration.type === 'InterfaceDeclaration'
        && ClassImplements(s, tn.Declaration, tn)) return true;
      // An interface refines the interfaces its declaration extends.
      if (s.Declaration.type === 'InterfaceDeclaration' && s.LibraryName === undefined
        && tn.Declaration.type === 'InterfaceDeclaration' && InterfaceExtends(s, tn.Declaration, tn)) return true;
      // [[Base]] is declared on the record
      // now, so this reads a field rather than hoping for one.
      const { Base: base } = s;
      if (base) {
        // Forward the parameters owned by this declaration, including captured
        // value parameters, along this edge. Each successive base owns its own
        // binders even when it uses the same parameter names.
        const walked = s.Arguments.length && mentionsTypeParameter(base)
          ? SubstituteTypeArguments(base, s.Declaration, s.Arguments)
          : base;
        return IsSubtype(walked, t, next);
      }
      return false;
    }
    default:
      return false;
  }
}

/** Width subtyping: s has every property t requires, at a subtype. */
export function IsObjectSubtype(s: Extract<TypeRecord, { Kind: 'object' }>, t: Extract<TypeRecord, { Kind: 'object' }>, assumptions: readonly Assumption[],
  frozenMember?: (key: string | undefined, source: TypeRecord, target: TypeRecord) => boolean): boolean {
  const read = (key: PropertyTypeRecord['key'] | undefined, source: TypeRecord, target: TypeRecord) =>
    frozenMember && (key === undefined || typeof key === 'string') ? frozenMember(key, source, target) : IsSubtype(source, target, assumptions);
  if (t.Call && (!s.Call || !IsSubtype(s.Call, t.Call, assumptions))) return false;
  if (t.Construct && (!s.Construct || !IsConstructViewSubtype(s.Construct.Signatures, t.Construct.Signatures, assumptions))) return false;
  const holds = (tp: PropertyTypeRecord): boolean => {
    const sp = s.Properties.find((p) => p.key === tp.key);
    if (!sp) {
      // #sec-isobjectsubtype: an index signature constrains values, not presence.
      return tp.optional;
    }
    if (sp.optional && !tp.optional) {
      return false;
    }
    // proposal-runtime-types #sec-isobjectsubtype: "A writable member is
    // invariant, because covariance there is unsound." A single IsSubtype here
    // made every member covariant, so `{ x: uint8 }` satisfied
    // `{ x: uint8 | string }` and a String could be written through the wider
    // view into a slot the program believes holds a uint8.
    //
    // The TARGET's flag decides. A readonly target permits covariance for the
    // reason the clause gives - nothing can be written through it - and a
    // writable one demands the member types be the same.
    if (!tp.readonly) {
      // A READONLY SOURCE cannot satisfy a WRITABLE target either, and that is a
      // separate rule reading the same flag: the target's view permits writes
      // the source's declaration forbids, so admitting it would let a program
      // write through a member its own type says is immutable.
      if (sp.readonly) {
        return false;
      }
      // A member of ~any~ admits every type, as an element of a `[].<any>` does:
      // a store through the wider view is checked against the type that the
      // object has for the member. The other way round it fits in a question of
      // assignability alone (#sec-isassignable), so `{ x: any }` and
      // `{ x: uint8 }` are two types.
      if (tp.type.Kind === 'any' || sp.type === unknownType || (anyArgumentFits && sp.type.Kind === 'any')) {
        return true;
      }
      // A field without an annotation takes every store, so only what its
      // initializer puts there can be wrong for the target.
      if (sp.fromInitializer) return read(sp.key, sp.type, tp.type);
      if (SameTypeStrict(sp.type, tp.type, assumptions)) {
        return true;
      }
      // #sec-narrowing-flow: a member that a test narrowed is still declared as
      // it was, and what two tests found of one member are facts of its value.
      const declared = sp.declared?.type;
      return !!declared && (SameTypeStrict(declared, tp.type, assumptions)
        || (!!tp.declared && SameTypeStrict(declared, tp.declared.type, assumptions) && read(sp.key, sp.type, tp.type)));
    }
    return read(sp.key, sp.type, tp.type);
  };
  // What tests found tells the alternatives of one object apart, so it is read first.
  const propsOk = t.Properties.every((tp) => tp.declared === undefined || holds(tp))
    && t.Properties.every((tp) => tp.declared !== undefined || holds(tp));
  // #sec-isobjectsubtype. A source signature covers only residual keys.
  // Its own named exceptions still need checking unless the target names
  // them too. A source without signatures supplies only its known members.
  const indexOk = t.IndexSignatures.every((tx) => (s.IndexSignatures.length === 0
    || s.IndexSignatures.some((sx) => SameType(sx.Key, tx.Key) && read(undefined, sx.Value, tx.Value)))
    && s.Properties.every((sp) => !keyAdmittedBy(sp.key, tx.Key)
      || t.Properties.some((tp) => tp.key === sp.key)
      || read(sp.key, sp.type, tx.Value)));
  return propsOk && indexOk;
}

/**
 * Contravariant parameters, covariant return, over paired signatures.
 *
 * Per #sec-issignaturesubtype. Two defects
 * were live here and neither needed a rest to be DECLARED to bite, since a
 * function type may carry one:
 *
 * - A rest was compared by its own type, which is the ARRAY it collects into,
 *   against an argument's type. `IsSubtype(uint32, [].<uint32>)` is false, so
 *   `(...a: [].<uint32>) => void` was assignable to nothing that took a
 *   `uint32` - the comparison is against the rest's ELEMENT type.
 * - Arity was a parameter COUNT on both sides. A source whose extra parameters
 *   are optional or a rest requires fewer arguments than it declares, and a
 *   target carrying a rest may supply more, so counting rejected pairs that
 *   relate. The clause asks whether "a requires more arguments than b may
 *   supply", which is what is asked now.
 *
 * The positional walk also ran over the SOURCE's parameters, so a target
 * position past the source's length was never checked at all. It runs over the
 * target's - the arguments that will actually arrive - and asks which source
 * parameter receives each.
 */
function IsFunctionSubtype(s: Extract<TypeRecord, { Kind: 'function' }>, t: Extract<TypeRecord, { Kind: 'function' }>, assumptions: readonly Assumption[]): boolean {
  return t.Signatures.every((tg) => s.Signatures.some((sg) => IsSignatureSubtypeGeneric(sg, tg, assumptions)));
}

/**
 * Two Lists of Type Parameter Records identified position by position
 * (#sec-signature-records "the same up to renaming"): the assumptions extended
 * with a pair per position, or null where the shapes differ.
 */
function identifyTypeParameters(a: SignatureRecord, b: SignatureRecord, assumptions: readonly Assumption[], subtype = false): readonly Assumption[] | null {
  const ap = a.TypeParameters ?? [];
  const bp = b.TypeParameters ?? [];
  if (ap.length !== bp.length) {
    return null;
  }
  if (ap.length === 0) {
    return assumptions;
  }
  const out: Assumption[] = [...assumptions];
  for (let k = 0; k < ap.length; k += 1) {
    const u = ap[k]!;
    const w = bp[k]!;
    if (u.Kind !== w.Kind || u.Variadic !== w.Variadic || u.Variance !== w.Variance || u.Arity !== w.Arity) {
      return null;
    }
    // Pairs by RECORD where both signatures were built under a frame; pairs by
    // NAME otherwise (the checker mints a fresh ~parameter~ record per
    // reference, so its records have no stable identity to pair). The
    // Preserve binder declarations as well as names: inferred results carry
    // captures, which must match their own binder rather than a shadowing one.
    // The parameter-vs-parameter relation honours both forms.
    const pair = u.Parameter && w.Parameter
      ? { First: u.Parameter, Second: w.Parameter }
      : { First: { Kind: 'parameter', Name: u.Name, Arity: u.Arity, CapturedDeclaration: u.Declaration } as TypeRecord,
        Second: { Kind: 'parameter', Name: w.Name, Arity: w.Arity, CapturedDeclaration: w.Declaration } as TypeRecord };
    // Alpha-renaming identifies parameters in both comparison directions,
    // including contravariant inputs. Ordinary subtype assumptions stay directed.
    out.push(pair, { First: pair.Second, Second: pair.First });
  }
  for (let k = 0; k < ap.length; k += 1) {
    const u = ap[k].Constraint;
    const w = bp[k].Constraint;
    if (subtype ? u && (!w || !IsSubtype(w, u, out))
      : !!u !== !!w || (u && w && !SameTypeStrict(u, w, out))) return null;
  }
  return out;
}

/**
 * #sec-structural-matching, the walk the relation needs: binds the ~parameter~
 * records of a generic signature's `pattern` against a concrete `target`,
 * structurally, running no user code. Returns false where the concrete parts
 * disagree or a parameter would need two different bindings.
 */
/**
 * Whether a ~parameter~ record stands anywhere inside an ~application~ within
 * `pattern`.
 *
 * #sec-structural-matching: "A slot inside an ~application~ Type Record is a type
 * error at the match rather than *null*, because evaluating a builder against an
 * unbound slot is exactly the inversion no operation of this specification
 * performs." So this is asked before matching, and the caller throws rather than
 * reporting no match - the two answers mean different things, and a pattern
 * written against an application is a mistake rather than a shape that failed.
 */
export function HasSlotInsideApplication(pattern: TypeRecord): boolean {
  const seen = new Set<object>();
  const walk = (node: unknown, insideApplication: boolean): boolean => {
    if (!node || typeof node !== 'object' || seen.has(node as object)) {
      return false;
    }
    seen.add(node as object);
    if (Array.isArray(node)) {
      return node.some((child) => walk(child, insideApplication));
    }
    const record = node as { Kind?: string };
    if (insideApplication && record.Kind === 'parameter') {
      return true;
    }
    const within = insideApplication || record.Kind === 'deferred';
    return Object.entries(record).some(([key, child]) => key !== 'Builder' && walk(child, within));
  };
  return walk(pattern, false);
}

/** The result contract consulted by conformance, never by overload identity. */
export function signatureResult(signature: SignatureRecord): TypeRecord | null {
  // A completed any join publishes no contract. Keep it distinct from a
  // written any annotation, which is a declared result promise.
  return signature.Return ?? (signature.InferredReturn?.Kind === 'any' ? null : signature.InferredReturn) ?? null;
}

export function matchTypeStructurally(pattern: TypeRecord, target: TypeRecord, bindings: Map<TypeRecord, TypeRecord>): boolean {
  if (pattern.Kind === 'parameter') {
    const prior = bindings.get(pattern);
    if (prior) {
      return SameTypeWithAssumptions(prior, target, []);
    }
    bindings.set(pattern, target);
    return true;
  }
  if (pattern.Kind !== target.Kind) {
    return SameTypeWithAssumptions(pattern, target, []);
  }
  switch (pattern.Kind) {
    case 'array':
      return matchTypeStructurally(pattern.Element, (target as typeof pattern).Element, bindings);
    case 'tuple': {
      const te = (target as typeof pattern).Elements;
      return pattern.Elements.length === te.length
        && pattern.Elements.every((e, i) => e.Rest === te[i]!.Rest && matchTypeStructurally(e.Type, te[i]!.Type, bindings));
    }
    case 'function': {
      const tsigs = (target as typeof pattern).Signatures;
      return pattern.Signatures.length === tsigs.length && pattern.Signatures.every((g, i) => {
        const h = tsigs[i]!;
        const sourceResult = signatureResult(g);
        const targetResult = signatureResult(h);
        return g.Parameters.length === h.Parameters.length
          && g.Parameters.every((q, j) => matchTypeStructurally(q.Type, h.Parameters[j]!.Type, bindings))
          && (!sourceResult || !targetResult || matchTypeStructurally(sourceResult, targetResult, bindings));
      });
    }
    case 'nominal': {
      const tn = target as typeof pattern;
      return sameDeclaration(pattern, tn, [])
        && pattern.Arguments.length === tn.Arguments.length
        && pattern.Arguments.every((a, i) => {
          const b = tn.Arguments[i]!;
          return typeof a === 'object' && typeof b === 'object'
            ? matchTypeStructurally(a as TypeRecord, b as TypeRecord, bindings)
            : a === b;
        });
    }
    default:
      return SameTypeWithAssumptions(pattern, target, []);
  }
}

/** Replaces bound ~parameter~ records throughout `t`, structurally, for the relation's own use. */
/**
 * A nominal whose ARGUMENTS were substituted is a different
 * specialization from the one whose [[Constructor]] the record carried
 * (`Box.<T>`'s constructor is not `Box.<uint8>`'s), so the slot is dropped
 * and the specialization's own constructor is looked up where the record is
 * used (IsOfType's own-class-type membership; the type-position route's
 * cache lookup). Keeping it made `Box.<uint8>` name the wrong constructor.
 */
function dropConstructorIfChanged(original: TypeRecord, substituted: TypeRecord): TypeRecord {
  const before = (original as { Arguments?: readonly unknown[] }).Arguments ?? [];
  const after = (substituted as { Arguments?: readonly unknown[] }).Arguments ?? [];
  const changed = before.length !== after.length || before.some((a, i) => a !== after[i]);
  if (!changed || !('Constructor' in (substituted as object))) {
    return substituted;
  }
  const { Constructor: _dropped, ...rest } = substituted as TypeRecord & { Constructor?: unknown };
  return rest as TypeRecord;
}

export function substituteParameterRecords(t: TypeRecord, bindings: Map<TypeRecord, TypeRecord>): TypeRecord {
  if (t.Kind === 'parameter') {
    return bindings.get(t) ?? t;
  }
  switch (t.Kind) {
    case 'array':
      return { ...t, Element: substituteParameterRecords(t.Element, bindings) };
    case 'tuple':
      return { ...t, Elements: t.Elements.map((e) => ({ ...e, Type: substituteParameterRecords(e.Type, bindings) })) };
    case 'function':
      return {
        ...t,
        Signatures: t.Signatures.map((g) => ({
          ...g,
          Parameters: g.Parameters.map((q) => ({ ...q, Type: substituteParameterRecords(q.Type, bindings) })),
          Return: g.Return === null ? null : substituteParameterRecords(g.Return, bindings),
          ...(g.InferredReturn ? { InferredReturn: substituteParameterRecords(g.InferredReturn, bindings) } : {}),
          ...(g.ThisType ? { ThisType: substituteParameterRecords(g.ThisType, bindings) } : {}),
          ...(g.Narrows ? { Narrows: g.Narrows.map((n) => ({ ...n, Type: substituteParameterRecords(n.Type, bindings) })) } : {}),
          TypeParameters: undefined,
        })),
      } as TypeRecord;
    case 'nominal':
      return dropConstructorIfChanged(t, { ...t, Arguments: t.Arguments.map((a) => (typeof a === 'object' ? substituteParameterRecords(a as TypeRecord, bindings) : a)) } as TypeRecord);
    default:
      return t;
  }
}

/** The concrete-boundary binding plan, shared by conformance and materialization. */
export function InferSignatureInstantiation(sg: SignatureRecord, tg: SignatureRecord,
  assumptions: readonly Assumption[] = [], preserveReferences = true): Map<string, TypeRecord> | undefined {
  const sTP = sg.TypeParameters ?? [];
  if (!sTP.length || tg.TypeParameters?.length) return undefined;
  const bindings = new Map<TypeRecord, TypeRecord>();
  // The arguments that the position passes bind the parameters which take them.
  // A function ignores an argument that it declares no parameter for.
  const supplied = expandTupleRests(tg.Parameters);
  const elementOf = (parameter: ParameterRecord): TypeRecord => (parameter.Rest && parameter.Type.Kind === 'array' ? parameter.Type.Element : parameter.Type);
  const names = new Set(sTP.map(({ Name }) => Name));
  const byName = new Map<string, TypeRecord>();
  const collectBindings = (): boolean => {
    for (const [pattern, bound] of bindings) {
      if (pattern.Kind !== 'parameter') continue;
      const prior = byName.get(pattern.Name);
      if (prior && !SameTypeWithAssumptions(prior, bound, assumptions)) return false;
      byName.set(pattern.Name, bound);
    }
    return true;
  };
  for (const [j, parameter] of sg.Parameters.entries()) {
    const given = supplied[j] ?? (supplied.at(-1)?.Rest ? supplied.at(-1) : undefined);
    if (!given) break;
    const passed = parameter.Rest && !given.Rest ? supplied.slice(j) : [given];
    const known = new Map(bindings);
    const matched = !!parameter.Rest === !!given.Rest ? matchTypeStructurally(parameter.Type, given.Type, bindings)
      : passed.every((argument) => matchTypeStructurally(elementOf(parameter), elementOf(argument), bindings));
    if (matched) continue;
    // A parameter that is a union, or that takes its argument for its members,
    // is bound as in a call. What it then takes is compared below.
    bindings.clear();
    known.forEach((bound, pattern) => bindings.set(pattern, bound));
    if (!collectBindings()) return undefined;
    unifyTypeParameters(passed.map(() => ({ Type: elementOf(parameter) })), passed.map(elementOf), names, byName);
  }
  if (!collectBindings()) return undefined;
  const declarations = sTP.map((parameter) => parameter.Declaration);
  const sourceResult = substituteFreeTypeParameters(signatureResult(sg), byName, declarations);
  const targetResult = signatureResult(tg);
  // Inputs already fixed these parameters. A wider expected result must not
  // rebind them or turn result covariance into an equality constraint.
  if (sourceResult && targetResult && !returnRequiredOfNothing(targetResult)
      && mentionsTypeParameter(sourceResult)
      && !matchTypeStructurally(sourceResult, targetResult, bindings)) return undefined;
  if (!collectBindings()) return undefined;
  // Inference does not discharge bounds, including dependent constraints.
  for (const u of sTP) {
    const bound = (u.Parameter && bindings.get(u.Parameter)) ?? byName.get(u.Name);
    if (!bound) return undefined;
    if (u.Constraint) {
      const constraint = substituteFreeTypeParameters(u.Constraint, byName, declarations)!;
      if (!mentionsTypeParameter(constraint) && !IsAssignable(bound, constraint)) return undefined;
    }
  }
  const substituted = substituteTypeParameters({ Kind: 'function', Signatures: [sg] }, byName) as Extract<TypeRecord, { Kind: 'function' }>;
  return IsSignatureSubtypeCore(substituted.Signatures[0]!, tg, assumptions, preserveReferences) ? byName : undefined;
}

/**
 * #sec-issignaturesubtype, the four directions a generic signature can face,
 * decided before the concrete relation runs: a generic source is usable where a
 * concrete target is required by
 * INSTANTIATION - the bindings the structural match infers, then the concrete
 * relation on the substituted signature; a concrete source is NOT usable where a
 * generic target is required (`<T>(x: T) => T` promises every `T`), the untyped
 * catch-all excepted as everywhere; generic against generic identifies the
 * parameters position by position and requires the same shape. The inference
 * here runs no user code; a `where` on the source's declaration is not
 * consulted, a function type having none, and is checked at the specialization
 * the crossing performs (its interning).
 */
function IsSignatureSubtypeGeneric(sg: SignatureRecord, tg: SignatureRecord, assumptions: readonly Assumption[], preserveReferences = true): boolean {
  if ((sg as { Untyped?: boolean }).Untyped === true
      && !sg.Return
      && (!sg.InferredReturn || sg.InferredReturn.Kind === 'any')
      && !(tg.Narrows?.length)
      && (!preserveReferences || ![...sg.Parameters, ...tg.Parameters].some((p) => p.Ref))) {
    return true;
  }
  const sTP = sg.TypeParameters ?? [];
  const tTP = tg.TypeParameters ?? [];
  if (sTP.length > 0 && tTP.length === 0) {
    return InferSignatureInstantiation(sg, tg, assumptions, preserveReferences) !== undefined;
  }
  if (sTP.length === 0 && tTP.length > 0) {
    return false;
  }
  if (sTP.length > 0) {
    const identified = identifyTypeParameters(sg, tg, assumptions, true);
    if (identified === null) {
      return false;
    }
    return IsSignatureSubtypeCore(sg, tg, identified, preserveReferences);
  }
  return IsSignatureSubtypeCore(sg, tg, assumptions, preserveReferences);
}

/**
 * A rest parameter typed by a FIXED tuple - `...xs: [uint32, float32]`, which is
 * what a pack bound from two arguments reads as - takes exactly those
 * positions, so it is compared as the positional parameters it lists. Read as
 * a rest, its element type was the union of the elements and every position
 * was asked to accept the union, which refused the positional
 * `(x: uint32, y: float32) => void` at `(...xs: [uint32, float32]) => void`
 * (found by the function-typed boundary check). A reference
 * rest expands to reference elements. A tuple with a rest element, or an
 * array, is a rest as before.
 */
function expandTupleRests(params: readonly ParameterRecord[]): readonly ParameterRecord[] {
  if (!params.some((p) => p.Rest)) {
    return params;
  }
  const out: ParameterRecord[] = [];
  for (const p of params) {
    if (!p.Rest) {
      out.push(p);
      continue;
    }
    const asReference = p.Type.Kind === 'reference';
    const inner = asReference ? (p.Type as { Target?: TypeRecord }).Target : p.Type;
    if (!inner || inner.Kind !== 'tuple' || inner.Elements.some((e) => e.Rest)) {
      out.push(p);
      continue;
    }
    inner.Elements.forEach((e, i) => {
      const elementType = asReference ? { ...(p.Type as object), Target: e.Type } as TypeRecord : e.Type;
      out.push({ ...p, Name: `${p.Name}${i}`, Type: elementType, Rest: false,
        Optional: e.Initial !== 'none' || !!e.DeclaredDefault,
        DeclaredDefault: e.Initial !== 'none' || !!e.DeclaredDefault,
        Initial: e.Initial !== 'none' ? e.Initial : undefined } as ParameterRecord);
    });
  }
  return out;
}

/** Preserve the callable reference permissions a replacement publishes. */
export function IsCallableContractSubtype(source: Extract<TypeRecord, { Kind: 'function' }>, target: Extract<TypeRecord, { Kind: 'function' }>): boolean {
  return target.Signatures.every((wanted) => source.Signatures.some((actual) => IsSignatureSubtypeGeneric(actual, wanted, [], true)));
}

/** Closed contracts have canonical identities. Checking can expand the same
 * symbolic application several times, with separately substituted inputs. */
function sameConstructContract(a: ConstructContract | undefined, b: ConstructContract | undefined,
  assumptions: readonly Assumption[] = []): boolean {
  if (a === b) return true;
  if (!a?.Inputs || !b?.Inputs || a.Context || b.Context || a.Declaration !== b.Declaration) return false;
  const other = b.Inputs;
  return a.Inputs.length === other.length && a.Inputs.every((input, i) =>
    input.Declaration === other[i].Declaration && SameArgumentList([input.Type], [other[i].Type], assumptions));
}

/** The view's entry must imply the implementation's entry. A promised result
 * clause needs an actual result clause over the same inputs and captures. */
function constructEntriesCover(actual: SignatureRecord, wanted: SignatureRecord): boolean {
  const a = actual.ConstructContract, w = wanted.ConstructContract;
  if (!a || sameConstructContract(a, w) || !ContractPartsOf(a.Declaration).entries.length) return true;
  const entry = w ? DescribeEntryContract(w.Declaration, wanted, w.Context ?? {}) : UnrestrictedMethodEntry;
  return EntryContractImplied(entry, DescribeEntryContract(a.Declaration, actual, a.Context ?? {}));
}

function constructResultsCover(actual: SignatureRecord, wanted: SignatureRecord): boolean {
  const w = wanted.ConstructContract, a = actual.ConstructContract;
  if (!w || sameConstructContract(a, w) || !ContractPartsOf(w.Declaration).results.length) return true;
  if (!a) return false;
  const promised = ResultPredicateBindings(w.Declaration, w.Context ?? {});
  const supplied = ResultPredicateBindings(a.Declaration, a.Context ?? {});
  return ContractPartsOf(w.Declaration).results.every((clause) => ContractPartsOf(a.Declaration).results
    .some((other) => SameResultPredicate(clause, promised, other, supplied)));
}

/** Every exposed input needs coverage. A narrower winning overload can
 * invalidate the result a broader covering declaration advertises. */
export function IsConstructViewSubtype(actual: readonly SignatureRecord[], promised: readonly SignatureRecord[], assumptions: readonly Assumption[] = []): boolean {
  const inputs = (a: SignatureRecord, b: SignatureRecord) => IsConstructorSignatureSubtype(
    { ...a, Return: null, InferredReturn: null }, { ...b, Return: null, InferredReturn: null }, assumptions);
  const labels = (a: SignatureRecord, b: SignatureRecord) => b.Parameters.every((p, i) =>
    !p.Name || !a.Parameters.some((q, j) => q.Name === p.Name && i !== j));
  const covered = (wanted: SignatureRecord): boolean => {
    const covers = actual.filter((candidate) => labels(candidate, wanted) && inputs(candidate, wanted)
      && constructEntriesCover(candidate, wanted) && constructResultsCover(candidate, wanted)
      && IsConstructorSignatureSubtype(candidate, wanted, assumptions));
    if (!covers.length) {
      // Several overloads may jointly cover one promised union parameter.
      const i = wanted.Parameters.findIndex((p) => !p.Ref && !p.Rest && p.Type.Kind === 'union' && p.Type.Members.length > 1);
      const type = wanted.Parameters[i]?.Type;
      if (type?.Kind !== 'union') return false;
      return type.Members.every((member) => covered({ ...wanted,
        Parameters: wanted.Parameters.map((p, j) => j === i ? { ...p, Type: member } : p) }));
    }
    return actual.every((candidate) => {
      if (covers.includes(candidate) || (constructEntriesCover(candidate, wanted) && constructResultsCover(candidate, wanted)
          && (!wanted.Return || !candidate.Return || IsSubtype(candidate.Return, wanted.Return, assumptions)))) return true;
      if (covers.some((cover) => inputs(candidate, cover) && !inputs(cover, candidate))) return true;
      const fixed = (s: SignatureRecord) => s.Parameters.every((p) => !p.Optional && !p.Rest && !p.DeclaredDefault);
      if (!fixed(candidate) || !fixed(wanted)) return false;
      return candidate.Parameters.length !== wanted.Parameters.length
        || candidate.Parameters.some((p, i) => AreDisjoint(p.Type, wanted.Parameters[i].Type));
    });
  };
  return promised.every(covered);
}

/** #sec-class-replacement-contracts: constructor calls preserve omission and arity. */
export function IsConstructorSignatureSubtype(source: SignatureRecord, target: SignatureRecord, assumptions?: readonly Assumption[]): boolean {
  if ((source as SignatureRecord & { Untyped?: boolean }).Untyped) return !target.Parameters.some((p) => p.Ref);
  const sequenceCount = (type: TypeRecord, maximum: boolean): number => {
    if (type.Kind === 'array') return typeof type.Extent === 'number' ? type.Extent : maximum ? Infinity : 0;
    if (type.Kind === 'tuple') return type.Elements.reduce((count, element) => count + (element.Rest
      ? sequenceCount(element.Type, maximum) : maximum || (element.Initial === 'none' && !element.DeclaredDefault) ? 1 : 0), 0);
    return maximum ? Infinity : 0;
  };
  const count = (parameters: readonly ParameterRecord[], maximum: boolean): number => parameters.reduce((total, p) => total + (p.Rest
    ? sequenceCount(p.Type, maximum) : maximum || (!p.Optional && !p.DeclaredDefault && p.Initial === undefined
      && !parameterAccepts(makePrimitive('undefined'), p.Type, [])) ? 1 : 0), 0);
  if (count(source.Parameters, false) > count(target.Parameters, false)
    || count(source.Parameters, true) < count(target.Parameters, true)) return false;
  // A primary's default admits omission; it does not run before selecting the
  // replacement constructor. The selected constructor must handle that omission.
  const promised = { ...target, Parameters: target.Parameters.map((p) => ({
    ...p, Optional: p.Optional || !!p.DeclaredDefault || p.Initial !== undefined,
    DeclaredDefault: false, Initial: undefined,
  })) };
  return assumptions ? IsSignatureSubtypeGeneric(source, promised, assumptions, true) : IsSignatureSubtypeCore(source, promised, [], true);
}

/** #sec-typed-classes: the selected override binds its own defaults and rests. */
export function OverrideParametersSubtype(source: SignatureRecord, target: SignatureRecord): boolean {
  const parametersOnly = (signature: SignatureRecord): SignatureRecord => ({
    Parameters: signature.Parameters, Return: null,
  });
  return IsConstructorSignatureSubtype(parametersOnly(source), parametersOnly(target));
}

/** #sec-declared-narrowing: preserve the advertised continuation facts. */
export function SignatureNarrowingsSubtype(sg: SignatureRecord, tg: SignatureRecord, assumptions: readonly Assumption[] = []): boolean {
  // #sec-declared-narrowing: a Boolean guard promises both branches.
  // Assertions promise only their successful continuation. Parameter names
  // identify positions locally and need not agree across signatures.
  const assertion = (signature: SignatureRecord): boolean => !signature.Return || signature.Return.Kind === 'void';
  const targetPosition = (signature: SignatureRecord, name: string): number | 'this' => name === 'this'
    ? 'this' : signature.Parameters.findIndex((p) => p.Name === name);
  return !(tg.Narrows ?? []).some((wanted) => {
    const position = targetPosition(tg, wanted.Target);
    if (position === -1 || assertion(sg) !== assertion(tg)) return true;
    return !(sg.Narrows ?? []).some((actual) => targetPosition(sg, actual.Target) === position
      && (assertion(tg) ? IsSubtype(actual.Type, wanted.Type, assumptions)
        : SameTypeWithAssumptions(actual.Type, wanted.Type, assumptions)));
  });
}

function IsSignatureSubtypeCore(sgIn: SignatureRecord, tgIn: SignatureRecord, assumptions: readonly Assumption[], preserveReferences = true): boolean {
    const sg = { ...sgIn, Return: signatureResult(sgIn), Parameters: expandTupleRests(sgIn.Parameters) } as SignatureRecord;
    const tg = { ...tgIn, Return: signatureResult(tgIn), Parameters: expandTupleRests(tgIn.Parameters) } as SignatureRecord;
    // #sec-issignaturesubtype step 1: "If a.[[Untyped]] is true, return true."
    //
    // FIRST, before the arity and parameter steps, because an untyped signature
    // is a catch-all: [[Untyped]] is a syntactic property - *true* when the
    // signature "declares no parameter type and no return type", "however much
    // is inferred for it" - so there is nothing declared for those steps to
    // judge it against.
    //
    // Its absence was not cosmetic. Reaching the arity step, an untyped
    // `function f(x, y, z) {}` was REFUSED at `(x: number) => number` for
    // requiring more arguments than the position supplies, and an untyped
    // callback that names parameters the caller does not pass is the ordinary
    // shape of existing ECMAScript - the compatibility this proposal keeps by
    // making such a function a catch-all in the first place.
    //
    // AND publishing nothing. [[Untyped]] is syntactic, so it is *true* of
    // `function g() { return f(); }` - which declares neither - while `g` still
    // PARTICIPATES in inference, because a contribution of it is anchored by
    // `f`'s declared return, and so publishes one. #sec-inferred-return-types
    // says subtyping reads "the published one otherwise", and an unconditional
    // step 1 returns before that reading can happen: `g` would satisfy
    // `() => string` while publishing `uint32`.
    //
    // So the catch-all is for a signature with nothing to judge it BY, which is
    // what step 1 means and what [[Untyped]] alone does not establish.
    // RuntimeTypeOf places the effective published result in Return for its
    // reflected signature. It must obey the same rule as InferredReturn on a
    // declaration signature, including before generic signature comparison.
    if ((sg as { Untyped?: boolean }).Untyped === true
        && !sg.Return
        && (!sg.InferredReturn || sg.InferredReturn.Kind === 'any')
        && !(tg.Narrows?.length)
        && (!preserveReferences || ![...sg.Parameters, ...tg.Parameters].some((p) => p.Ref))) {
      return true;
    }
    if (!SignatureNarrowingsSubtype(sgIn, tgIn, assumptions)) return false;
    // proposal-runtime-types #sec-this-adoption: a signature's [[ThisType]] "is
    // contravariant, as a parameter is", so the SOURCE's `this` must be the
    // wider one - a body demanding more than the position promises would be
    // handed a value it cannot use.
    //
    // "A signature with none supplies no `this` rather than accepting any", so
    // the two absent cases are not a wildcard at either end: a signature with
    // none is usable nowhere a `this` is required, and one that HAS a
    // [[ThisType]] is usable nowhere a `this` is absent. That second half is
    // what makes a method extracted from its class an error at the boundary
    // that took it rather than a TypeError inside its body, which the clause
    // names as the case this rule decides.
    //
    // Where neither side has one - every ordinary function - nothing changes.
    const sThis = sg.ThisType ?? null;
    const tThis = tg.ThisType ?? null;
    if ((sThis === null) !== (tThis === null)) {
      // #sec-this-adoption: a signature that declares no `this` is usable
      // where the SELF [[ThisType]] is required. The self [[ThisType]] "stands
      // for the receiver the method is reached through", and a method "is
      // reached only through an object that has it", so a receiver is always
      // supplied and a function that declares none does not read it. This is
      // what lets a hand-written `{ next: () => ... }` have the member an
      // interface declares as `next()`, beside a class whose `next` is a
      // method.
      //
      // The other crossings stay refused. A method put where no `this` is
      // supplied is the extraction this clause exists to stop. And an explicit
      // `this: T` promises its body a `this`, which a signature that declares
      // none cannot take: "none is an absence rather than a wildcard" there.
      const selfReceiver = tThis !== null && tThis.Kind === 'nominal'
        && (tThis.Declaration as { type?: string } | undefined)?.type === 'SelfThisMarker';
      if (!(sThis === null && selfReceiver)) return false;
    }
    // `this` is contravariant "as a parameter is", so it takes the parameter
    // rule: the same asymmetry reached here too. `this: uint8` was refused where
    // `this: any` was declared while the mirror passed, for the same reason -
    // `IsSubtype` admits `any` only as the target. Found by checking whether
    // the defect was confined to the parameter loop; it was not.
    if (sThis !== null && tThis !== null && !parameterAccepts(tThis, sThis, assumptions)) {
      return false;
    }
    // #sec-issignaturesubtype: an optional target admits omission, not just its
    // maximum argument list. Defaults supplied by the target crossing still
    // contribute a value; a source default or undefined-admitting parameter
    // can safely bind an omitted argument.
    const undefinedType = makePrimitive('undefined');
    const hasDefault = (p: ParameterRecord): boolean => !!p.DeclaredDefault || p.Initial !== undefined;
    const acceptsOmission = (p: ParameterRecord): boolean => p.Rest || (!p.Ref && (p.Optional || hasDefault(p)
      || parameterAccepts(undefinedType, p.Type, assumptions)));
    const minimumRequired = sg.Parameters.filter((p) => !acceptsOmission(p)).length;
    const minimumSupplied = tg.Parameters.filter((p) => !p.Rest
      && (hasDefault(p) || !acceptsOmission(p))).length;
    const dynamicSupply = tg.Parameters.some((p) => parameterArgumentType(p).Kind === 'any');
    if (!dynamicSupply && minimumRequired > minimumSupplied) {
      return false;
    }
    if (!sg.Parameters.some((p) => p.Rest) && !tg.Parameters.some((p) => p.Rest)
        && sg.Parameters.some((source, i) => {
          if (acceptsOmission(source)) return false;
          const target = tg.Parameters[i];
          return !target || (target.Type.Kind !== 'any' && !hasDefault(target) && acceptsOmission(target));
        })) return false;
    const receives = (target: ParameterRecord, source: ParameterRecord): boolean => {
      if (preserveReferences) {
        if (!!target.Ref !== !!source.Ref) return false;
        if (target.Ref) return SameTypeWithAssumptions(parameterArgumentType(target), parameterArgumentType(source), assumptions);
      }
      const supplied = !target.Rest && target.Optional && !hasDefault(target)
        ? { Kind: 'union', Members: [target.Type, undefinedType] } as TypeRecord
        : parameterArgumentType(target);
      const accepted = !source.Rest && (source.Optional || hasDefault(source))
        ? { Kind: 'union', Members: [source.Type, undefinedType] } as TypeRecord
        : parameterArgumentType(source);
      return parameterAccepts(supplied, accepted, assumptions);
    };
    // Where the TARGET has several rests its
    // positions are not determined by their index and the exact relation is
    // regular-language inclusion, which is the same conservative case tuples
    // have: require the lists to correspond.
    if (tg.Parameters.filter((p) => p.Rest).length > 1) {
      if (sg.Parameters.length !== tg.Parameters.length) {
        return false;
      }
      return sg.Parameters.every((sp, i) => sp.Rest === tg.Parameters[i].Rest
        && receives(tg.Parameters[i], sp))
        && (!sg.Return || returnRequiredOfNothing(tg.Return) || receivesValueOf(sg.Return, tg.Return!, assumptions));
    }
    // Where the SOURCE has several rests and the target supplies a finite list,
    // the exact question is whether some assignment of that list to the source's
    // parameters admits it - which is the matcher's question, asked over types
    // instead of values. Requiring every parameter that COULD receive a position
    // to accept it is sound but refuses lists the source can plainly take.
    if (sg.Parameters.filter((p) => p.Rest).length > 1 && !tg.Parameters.some((p) => p.Rest)) {
      const slots = sg.Parameters.map((p) => ({ Rest: p.Rest, Optional: p.Optional }));
      const assigned = SequenceAssignment(slots, tg.Parameters.length, (j, k) => receives(tg.Parameters[j], sg.Parameters[k]));
      if (assigned === 'unmatched') {
        return false;
      }
      return !sg.Return || returnRequiredOfNothing(tg.Return) || receivesValueOf(sg.Return, tg.Return!, assumptions);
    }
    // Equal parameter contracts admit the same argument sequences, including a
    // rest before a fixed tail. Parameter indices are not argument positions
    // once a rest can consume more than one item. This proof does not bypass
    // receiver, narrowing, omission, reference or result compatibility.
    const identicalParameters = sg.Parameters.length === tg.Parameters.length
      && sg.Parameters.every((sp, i) => {
        const tp = tg.Parameters[i];
        return sp.Rest === tp.Rest && !!sp.Ref === !!tp.Ref && sp.Optional === tp.Optional
          && hasDefault(sp) === hasDefault(tp) && SameTypeWithAssumptions(sp.Type, tp.Type, assumptions);
      });
    const positionsOk = identicalParameters || tg.Parameters.every((tp, j) => {
      // A source with several rests may receive a position at more than one
      // parameter, and EACH of them must accept what the target supplies there.
      const candidates: ParameterRecord[] = [];
      for (let k = 0; k < sg.Parameters.length; k += 1) {
        const [least, greatest] = positionRange(sg.Parameters, k);
        if (j >= least && j <= greatest) {
          candidates.push(sg.Parameters[k]);
        }
      }
      if (candidates.length === 0) {
        // The source takes fewer arguments than the target supplies, which the
        // language ignores; the clause admits it.
        return !preserveReferences || !tp.Ref;
      }
      return candidates.every((sp) => receives(tp, sp));
    });
    if (!positionsOk) {
      return false;
    }
    // #sec-issignaturesubtype, the return steps. An ABSENT return here means the
    // signature declares none and publishes none, and that is a specified
    // outcome rather than a gap: "a function whose result is unknown is
    // indistinguishable from one that never participated"
    // (#sec-inferred-return-types), so it is required nothing in this position
    // exactly as an [[Untyped]] signature is.
    //
    // It is NOT the same as declaring `any`. `function f(x: uint8): any`
    // promises nothing and so does not satisfy a promise of `uint8` - the
    // comparison below refuses it, because IsSubtype(any, uint8) is false. The
    // unannotated function made no promise to break. The engine keeps the two
    // apart by leaving [[Return]] absent for the second, which is also what
    // makes them different signatures.
    //
    // What this must NOT absorb is a RESOLUTION FAILURE, and nothing in the
    // value distinguishes the two: a declared return the checker could not read
    // also arrives absent. An unresolvable annotation is that second meaning
    // masquerading as this one - `(x: number) => Token`
    // satisfied `(x: number) => number` for 75 type names, because `Token` was
    // unresolvable and so indistinguishable from undeclared here.
    //
    // Teaching the checker those names removed the failures at their source.
    // Guarding this step instead would be guarding a symptom: the resolvers
    // agreeing is the property that matters, and the parity test asserts it
    // directly, over every type-node kind, where a divergence is attributable.
    if (sg.Return && tg.Return) {
      // The MAIN path, and the one the earlier two do not cover.
      if (returnRequiredOfNothing(tg.Return)) {
        return true;
      }
      return receivesValueOf(sg.Return, tg.Return, assumptions);
    }
    return true;
}

/** #sec-isassignable */
/**
 * Does a parameter typed _target_ accept a function whose parameter is typed
 * _source_? Contravariant, so the target's type must reach the source's.
 *
 * This used to call `IsSubtype` directly,
 * and that is one-directional on `any`: `IsSubtype(s, t)` admits `any` as the
 * TARGET (everything is a subtype of `any`) and not as the SOURCE. `IsAssignable`
 * is bidirectional - it returns true where EITHER side is `any` - which is the
 * gradual-typing rule and the one a boundary uses.
 *
 * Using the strict relation inside a signature made `any` in a target's
 * parameter position refuse every specific source parameter:
 *
 *   (uint8) => void  ->  (uint8) => any    // true
 *   (uint8) => void  ->  (any) => any      // FALSE, though `any` accepts a uint8
 *
 * while the mirror held, because there `any` sat on the target side of the
 * IsSubtype call:
 *
 *   (any) => void    ->  (uint8) => any    // true
 *
 * So one direction of `any` was consulted and the other was not, and a function
 * could not be passed where an `any`-parameterised signature was declared. That
 * breaks gradual typing at the function boundary on its own; the visible symptom
 * was that the FUNCTION FAMILY had no writable bound, since every candidate
 * spelling for "any function" puts `any` in exactly this position.
 *
 * With this, `(...a: [].<any>) => any` is that bound, parallel to `[].<any>` for
 * arrays and `{}` for objects - no new type name and no Type Object exception,
 * because a Type Object has no call signature to match.
 */
function parameterAccepts(target: TypeRecord, source: TypeRecord, assumptions: readonly Assumption[]): boolean {
  if (target.Kind === 'any' || source.Kind === 'any') {
    return true;
  }
  return receivesValueOf(target, source, assumptions);
}

export function IsAssignable(s: TypeRecord, t: TypeRecord): boolean {
  if (s.Kind === 'any' || t.Kind === 'any') {
    return true;
  }
  // A known method across an unresolved superclass may satisfy a callable
  // boundary at execution. It cannot supply a receiver-free signature.
  if (s.Kind === 'function' && s.OpenMethod) {
    if (t.Kind === 'function') return t.Signatures.every((signature) => !!signature.ThisType);
    if (t.Kind === 'union') return t.Members.some((member) => IsAssignable(s, member));
    if (t.Kind === 'intersection') return t.Members.every((member) => IsAssignable(s, member));
  }
  // #sec-where-clauses: a value of a refinement is a value of the type it
  // refines, and is accepted wherever that is.
  const refined = s === t ? undefined : RefinedBaseOf(s);
  const reached = refined && ReachedByRefined(refined, t);
  if (reached && IsAssignable(refined, reached)) {
    return true;
  }
  // The two BOUND types are tops over a predicate rather than over a structure,
  // so they are answered here rather than by the subtype walk. `value` admits
  // every value type (#sec-value-types), which is what excludes a `dynamic`
  // class from a pool; `plain` admits every type that is plain data, which is
  // the stronger bound a pool actually needs - a class of `string` fields is a
  // value type with no layout, so `extends value` alone would pass it and the
  // contiguity the pool advertises would still be lost.
  if (t.Kind === 'primitive' && (t.Name === 'value' || t.Name === 'plain') && t.Arguments.length === 0) {
    if (s.Kind === 'primitive' && (s.Name === 'value' || s.Name === 'plain')) {
      // `plain` is the narrower of the two: everything plain is a value.
      return t.Name === 'value' || s.Name === 'plain';
    }
    // A type parameter is known to be at least its constraint (IsSubtype: "if _s_ is a parameter
    // with a constraint, IsSubtype(constraint, _t_)"), and the predicates below see only a
    // parameter. So `T: type extends value` satisfies a bound of `value` wherever it is forwarded,
    // and one with no constraint, or with a wider one, does not.
    if (s.Kind === 'parameter') {
      return s.Constraint !== undefined && s.Constraint !== null && IsAssignable(s.Constraint, t);
    }
    return t.Name === 'plain' ? IsPlainData(s) : IsValueType(s);
  }
  return withArgumentsOf(true, () => IsSubtype(s, t, []));
}

/**
 * proposal-runtime-types #sec-aredisjoint: whether no value can be of both _s_
 * and _t_.
 *
 * This is the predicate NarrowTo already spells in prose ("If _s_ and _t_ have
 * no common values, return ~empty~"), lifted to an operation so that
 * CanonicalizeType and the |IntersectionType| Early Error decide it the same
 * way the narrowing rows do. Everything it answers *true* for, the clause's own
 * note already committed to: "Two distinct ~primitive~ types have no common
 * values, since each value belongs to exactly one of them, and neither does a
 * ~primitive~ type share values with an ~object~ or ~function~ type. Two
 * ~object~ types, or two ~nominal~ types that are interfaces, may have common
 * values."
 *
 * It is deliberately CONSERVATIVE: an unknown answer is *false*, never *true*.
 * ~any~, a ~parameter~, and a not-yet-evaluated ~application~ therefore overlap
 * with everything, so a generic body cannot be diagnosed for a disjointness its
 * instantiation may not have.
 *
 * The one case that is easy to get wrong, and that the brand design depends on,
 * is ~parameterized~: two parameterizations of ONE base SHARE values, which is
 * what makes `string.<{ brand: 'E' }> & string.<{ pattern: /@/ }>` the layered
 * type of #sec-aredisjoint rather than an empty one. Disjointness is decided on the
 * BASE, never on the metadata, and never on a refinement's declaration. `ConvertValue` already carries the same rule as a
 * hand-written guard ("an intersection whose members are ALL parameterizations
 * of ONE base"), and this is that rule stated once.
 */
function baseOf(t: TypeRecord): TypeRecord {
  const base = t.Kind === 'parameterized' ? t.Base : RefinedBaseOf(t);
  return base ? baseOf(base) : t;
}

/** The kinds whose values are objects, and so share none with a ~primitive~. */
function isObjectLike(t: TypeRecord): boolean {
  if (t.Kind === 'object' || t.Kind === 'function' || t.Kind === 'array' || t.Kind === 'tuple') {
    return true;
  }
  // A ~nominal~ is object-like too - a class's instances, and a library type's,
  // are objects - with ONE exception. An ENUM is a nominal whose values are
  // those of its underlying type (#sec-enums, "an enum is a subtype of its
  // underlying type"), so its inhabitants are numbers rather than objects and
  // it overlaps every numeric type. The record carries `Underlying` for the
  // subtype relation, and that is what tells the two apart here.
  //
  // Without this every nominal fell through to "not disjoint", so a class
  // instance compared with a string, and an enum compared with a string, were
  // both silent where `uint8 === string` is refused - one rule reaching the
  // primitives and stopping there.
  return t.Kind === 'nominal' && (t as { Underlying?: unknown }).Underlying === undefined;
}

/** An enum's underlying type, or null where _t_ is not an enum. */
function enumUnderlying(t: TypeRecord): TypeRecord | null {
  return t.Kind === 'nominal'
    ? (((t as { Underlying?: TypeRecord }).Underlying) ?? null)
    : null;
}

/** Kinds whose inhabitants are not yet known, and which therefore overlap. */
function isUndecidable(t: TypeRecord): boolean {
  return t.Kind === 'any' || t.Kind === 'parameter' || t.Kind === 'deferred';
}

export function AreDisjoint(s: TypeRecord, t: TypeRecord): boolean {
  return areDisjoint(s, t, []);
}

/** Revisited pairs supply no negative proof; no values or user code are read. */
function areDisjoint(s: TypeRecord, t: TypeRecord, active: readonly Assumption[]): boolean {
  if (active.some((pair) => pair.First === s && pair.Second === t)) return false;
  const next = [...active, { First: s, Second: t }];
  if (isUndecidable(s) || isUndecidable(t)) {
    return false;
  }
  // A ~shared~ marker is not observable in the value (#sec-threading-shared-modifier),
  // so it neither creates nor removes an overlap.
  if (s.Kind === 'shared') {
    return areDisjoint(s.Target, t, next);
  }
  if (t.Kind === 'shared') {
    return areDisjoint(s, t.Target, next);
  }
  // An intersection is disjoint from _t_ when ANY member is: a value of the
  // intersection is a value of every member.
  if (s.Kind === 'intersection') {
    return s.Members.some((m) => areDisjoint(m, t, next));
  }
  if (t.Kind === 'intersection') {
    return t.Members.some((m) => areDisjoint(s, m, next));
  }
  // A union is disjoint from _t_ only when EVERY arm is. The empty union is
  // `never`, and the quantification over no arms holds, which is the
  // annihilation fact stated as disjointness.
  if (s.Kind === 'union') {
    return s.Members.every((m) => areDisjoint(m, t, next));
  }
  if (t.Kind === 'union') {
    return t.Members.every((m) => areDisjoint(s, m, next));
  }
  // ~void~ is the return type "no binding may hold" (#sec-void-type),
  // so it shares values with nothing but itself.
  if (s.Kind === 'void' || t.Kind === 'void') {
    return s.Kind !== t.Kind;
  }
  // Decide on the BASE, so that brand layering survives and a brand over one
  // primitive is still disjoint from another primitive.
  const sb = baseOf(s);
  const tb = baseOf(t);
  // Two literal types are disjoint unless they are the same value; a literal is
  // otherwise decided by its base, which subsumption has usually already folded.
  if (sb.Kind === 'literal' && tb.Kind === 'literal') {
    return !SameType(sb, tb) || !SameType(tb, sb);
  }
  const sPrim = sb.Kind === 'literal' ? sb.Base : sb;
  const tPrim = tb.Kind === 'literal' ? tb.Base : tb;
  if (isTypeDenotationDomain(sPrim) || isTypeDenotationDomain(tPrim)) {
    const other = isTypeDenotationDomain(sPrim) ? tPrim : sPrim;
    if (isTypeDenotationDomain(other)) return false;
    // A primitive record named `type` describes Objects, including callable
    // class constructors. Record kind alone cannot prove them disjoint.
    return other.Kind === 'primitive' && other.Name !== 'object';
  }
  // Composite uses a primitive Type Record but denotes frozen Objects, not
  // mutually exclusive scalar types. Its top contains every shaped Composite.
  const sComposite = sPrim.Kind === 'primitive' && sPrim.Name === 'Composite';
  const tComposite = tPrim.Kind === 'primitive' && tPrim.Name === 'Composite';
  if (sComposite && tComposite) {
    if (sPrim.Arguments.length === 0 || tPrim.Arguments.length === 0) return false;
    return compositeShapesDisjoint(sPrim.Arguments[0] as TypeRecord, tPrim.Arguments[0] as TypeRecord, next);
  }
  if (sComposite || tComposite) {
    const other = sComposite ? tPrim : sPrim;
    // A mutable array contract excludes composites. Structural objects and
    // interfaces can be satisfied by one; mere Type Record kind is no proof.
    return other.Kind === 'primitive' || other.Kind === 'array' || other.Kind === 'function'
      || enumUnderlying(other) !== null;
  }
  if (sPrim.Kind === 'primitive' && tPrim.Kind === 'primitive') {
    return !SameType(sPrim, tPrim);
  }
  // An ENUM against another type is decided by its UNDERLYING type: `E === s`
  // for a string is disjoint because no value of `E` is a string, and
  // `E === n` for a numeric type is not, the two being able to hold the same
  // number. Nor is an instance of a class a value of an enum over a primitive.
  const sUnder = enumUnderlying(sPrim);
  const tUnder = enumUnderlying(tPrim);
  if (sUnder && !tUnder) {
    return areDisjoint(sUnder, tPrim, next);
  }
  if (tUnder && !sUnder) {
    return areDisjoint(sPrim, tUnder, next);
  }
  if (sPrim.Kind === 'primitive' && isObjectLike(tPrim)) {
    return true;
  }
  if (tPrim.Kind === 'primitive' && isObjectLike(sPrim)) {
    return true;
  }
  // Everything else - two ~object~ types, two ~nominal~ types, a ~nominal~
  // against an ~object~ - is left OVERLAPPING. Two object types may share a
  // value, which is the case intersections exist for; whether two unrelated
  // nominal CLASSES are disjoint is a separate question this operation
  // deliberately does not answer.
  return false;
}

/** Sound shape contradictions, without converting membership into construction. */
function compositeShapesDisjoint(s: TypeRecord, t: TypeRecord, active: readonly Assumption[]): boolean {
  const sequence = (shape: TypeRecord) => shape.Kind === 'tuple' || shape.Kind === 'array';
  if ((s.Kind === 'object' && sequence(t)) || (t.Kind === 'object' && sequence(s))) return true;
  if (s.Kind === 'object' && t.Kind === 'object') {
    // Width subtyping permits extra keys. A shared key can conflict only if
    // at least one shape requires it; two optional keys may both be absent.
    const targets = new Map(t.Properties.map((p) => [p.key, p]));
    return s.Properties.some((p) => {
      const q = targets.get(p.key);
      return q !== undefined && (!p.optional || !q.optional) && areDisjoint(p.type, q.type, active);
    });
  }
  // An array shape admits the empty tuple, even when element types conflict.
  // Rest-containing tuple shapes retain an unresolved sequence judgment here.
  const fixedTuple = (shape: TypeRecord): Extract<TypeRecord, { Kind: 'tuple' }> | undefined =>
    shape.Kind === 'tuple' && !shape.Elements.some((e) => e.Rest) ? shape : undefined;
  const a = fixedTuple(s);
  const b = fixedTuple(t);
  const minimum = (shape: NonNullable<typeof a>): number => shape.Elements.reduce((n, e, i) =>
    e.Initial === 'none' && !e.DeclaredDefault ? i + 1 : n, 0);
  if (a && b) {
    const required = Math.max(minimum(a), minimum(b));
    if (required > Math.min(a.Elements.length, b.Elements.length)) return true;
    for (let i = 0; i < required; i += 1) {
      if (areDisjoint(a.Elements[i].Type, b.Elements[i].Type, active)) return true;
    }
  } else if (a && t.Kind === 'array') {
    return a.Elements.slice(0, minimum(a)).some((e) => areDisjoint(e.Type, t.Element, active));
  } else if (b && s.Kind === 'array') {
    return b.Elements.slice(0, minimum(b)).some((e) => areDisjoint(s.Element, e.Type, active));
  }
  return false;
}

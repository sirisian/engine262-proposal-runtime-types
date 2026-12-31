import type { PrivateName } from '../value.mts';
import type { TypeRecord } from './records.mts';
import { SameTypeStructural } from './relations.mts';

/**
 * proposal-runtime-types (memorylayout.md): the laid-out size of a type. A type
 * either has a layout or it does not, and asking a type that does not is an error
 * rather than a number, because a program asking for the size of a `string` has
 * made a mistake a returned number would hide.
 */
export interface Layout {
  /** Size in bits, which is what an arbitrary-width integer needs to describe itself. */
  readonly bitLength: number;
  /** Laid-out size in bytes, including any trailing padding the alignment requires. */
  readonly byteLength: number;
  /** Byte alignment of the type. */
  readonly alignment: number;
}

/**
 * A width no named type has aligns to the smallest power of two at least its byte
 * length, capped at eight: `uint.<4>` sits at alignment one and `uint.<24>` at four.
 */
/**
 * proposal-runtime-types #sec-layout-properties: a type's alignment is its byte
 * length rounded up to a power of two, and is NOT capped.
 *
 * The cap at 8 that this replaces made two 16-byte types disagree for no reason
 * a program could see: a `uint.<128>` aligned at 8 while a `float32x4` of the
 * same width aligned at 16, because the vector rule bypassed the cap. Rust,
 * which this layout follows, aligns each scalar to its own size - `u128` is
 * 16-byte aligned, matching C - and caps nothing; raising an alignment is
 * `#[repr(align(N))]`'s job, which is `@align` here. Removing the cap makes the
 * vector case fall out of the general rule instead of needing one of its own.
 */
/**
 * The integer an endpoint of a metadata range denotes, or *null* where it is not
 * an integer this can read.
 *
 * An endpoint is carried as a VALUE rather than as a bare number, and taken at
 * the type being parameterized rather than at the type its literal would
 * otherwise have (#sec-primitive-metadata), so `uint8.<{ bounds: 1..=6 }>` has
 * `uint8` endpoints. Converting one with `BigInt` directly threw
 * "Cannot convert [object Object] to a BigInt" on every closed bound.
 */
function endpointInteger(endpoint: unknown): bigint | null {
  if (typeof endpoint === 'bigint') {
    return endpoint;
  }
  if (typeof endpoint === 'number') {
    return Number.isInteger(endpoint) ? BigInt(endpoint) : null;
  }
  const holder = endpoint as { numberValue?: () => number, bigintValue?: () => bigint, value?: unknown };
  if (typeof holder?.bigintValue === 'function') {
    return holder.bigintValue(); // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
  }
  if (typeof holder?.numberValue === 'function') {
    const n = holder.numberValue(); // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
    return Number.isInteger(n) ? BigInt(n) : null;
  }
  if (typeof holder?.value === 'number') {
    return Number.isInteger(holder.value) ? BigInt(holder.value) : null;
  }
  if (typeof holder?.value === 'bigint') {
    return holder.value;
  }
  return null;
}

/** The least and greatest value an integer primitive holds, or *null* for anything else. */
function integerExtremes(t: TypeRecord): { low: bigint, high: bigint } | null {
  if (t.Kind !== 'primitive' || (t.Name !== 'uint' && t.Name !== 'int')) {
    return null;
  }
  const bits = Number(t.Arguments[0]);
  if (!Number.isInteger(bits) || bits < 1) {
    return null;
  }
  return t.Name === 'uint'
    ? { low: 0n, high: (1n << BigInt(bits)) - 1n }
    : { low: -(1n << BigInt(bits - 1)), high: (1n << BigInt(bits - 1)) - 1n };
}

/**
 * Whether a type's declaration excludes at least one value its base could hold,
 * leaving a bit pattern free to serve as an optional's discriminant.
 *
 * Only a DECLARED exclusion counts. An inferred niche, as Rust performs one,
 * would make `byteLength` depend on whether some nested field's range happened
 * to have a hole, so adding an enum member could resize a structure declared
 * elsewhere; `byteLength` is a compile-time constant a program computes with,
 * places in an array extent and asserts, so it must not move for a reason
 * written nowhere near it. A `bounds` range is written in the type and checked
 * at every boundary the value crosses, which is what makes the excluded pattern
 * genuinely unreachable rather than merely unused.
 *
 * Only an INTEGER base is read. A float has no next representable value this can
 * reason about without stepping into rounding, and the pool index the niche
 * exists for is an integer; a float base simply declares no niche.
 */
function hasDeclaredNiche(t: TypeRecord): boolean {
  if (t.Kind !== 'parameterized') {
    return false;
  }
  const bounds = (t.Metadata as Record<string, unknown> | undefined)?.bounds as {
    __range?: boolean, start?: unknown, end?: unknown,
    startBound?: 'closed' | 'open', endBound?: 'closed' | 'open',
  } | undefined;
  if (!bounds || bounds.__range !== true) {
    return false;
  }
  const extremes = integerExtremes(t.Base);
  if (extremes === null) {
    return false;
  }
  // A present bound that does not reach the base's own extreme leaves that end
  // free; an OPEN bound excludes its own endpoint and so leaves one free
  // wherever it sits. A full range (`..`) excludes nothing.
  const low = endpointInteger(bounds.start);
  const high = endpointInteger(bounds.end);
  const excludesLow = bounds.start !== undefined
    && (bounds.startBound === 'open' || (low !== null && low > extremes.low));
  const excludesHigh = bounds.end !== undefined
    && (bounds.endBound === 'open' || (high !== null && high < extremes.high));
  return excludesLow || excludesHigh;
}

/** The next multiple of `alignment` at or above `value`. */
function alignUp(value: number, alignment: number): number {
  return alignment <= 1 ? value : Math.ceil(value / alignment) * alignment;
}

function naturalAlignment(byteLength: number): number {
  let a = 1;
  while (a < byteLength) {
    a *= 2;
  }
  return a;
}

function fromBits(bitLength: number): Layout {
  const byteLength = Math.ceil(bitLength / 8);
  return { bitLength, byteLength, alignment: naturalAlignment(byteLength) };
}

/**
 * The layout of a type, or null where the type has none. Per memorylayout.md the
 * numeric types, `boolean`, the SIMD vectors, enums (their underlying type's), value
 * type classes, and a fixed-length array have layouts; `bigint`, `string`, `any`,
 * reference types, a `[].<T>` with no length, and a union of value types do not,
 * because their size is a property of the value rather than of the type.
 */
/**
 * Whether _t_ is the `null` or `undefined` type.
 *
 * #sec-null-and-undefined-types describes both as PRIMITIVE types named for
 * their one value. They were represented as literal types before, so the tests
 * below recognized them by their ~literal~ kind; a nullable union's default and
 * its finite layout both depend on spotting them, and both stopped working when
 * the representation caught up with the clause.
 */
function isNullOrUndefinedPrimitive(t: { Kind?: string, Name?: string }): boolean {
  return t.Kind === 'primitive' && (t.Name === 'null' || t.Name === 'undefined');
}

/**
 * proposal-runtime-types #sec-value-classes: a class is a VALUE TYPE CLASS when it is declared
 * `value`, and only then. The declaration decides; the fields do not. Its conditions - every field
 * of a value type, a base that is a value class - are what the declaration is checked against,
 * where it is checked and where it is evaluated, so a class that is declared one and exists is one.
 *
 * It was inferred: a typed class every field of which had a value type was a value type class. So
 * the last annotation added to a class, a field added later, a base, a type argument, and in
 * `class K extends pick(c)` a value computed while the program ran each decided whether `const b =
 * a` copied, and each of those edits changed a result somewhere else with no diagnostic.
 */
export function IsDeclaredValueClass(t: TypeRecord): boolean {
  if (t.Kind !== 'nominal' || t.EnumMembers !== undefined) {
    return false;
  }
  const declaration = (t as { Declaration?: ClassShape }).Declaration;
  return !!declaration?.ClassTail && !!declaration.ClassModifiers?.includes('value');
}

/**
 * Whether a class is TYPED (#sec-typed-classes): it is declared `value`, or one of its fields,
 * declared or inherited, carries a type annotation, and it is not `dynamic`. An evaluated class
 * says so itself; before that the declarations are walked, and a heritage the checking pass could
 * not resolve leaves the class's own fields to decide.
 */
export function isTypedClass(t: TypeRecord, depth = 0): boolean {
  if (t.Kind !== 'nominal' || t.EnumMembers !== undefined || depth > 1000) {
    return false;
  }
  const evaluated = (t as { Constructor?: { SealInstances?: boolean } }).Constructor;
  if (evaluated !== undefined && evaluated !== null && typeof evaluated === 'object' && typeof evaluated.SealInstances === 'boolean') {
    return evaluated.SealInstances;
  }
  const declaration = (t as { Declaration?: ClassShape }).Declaration;
  if (!declaration?.ClassTail || declaration.ClassModifiers?.includes('dynamic')) {
    return false;
  }
  if (declaration.ClassModifiers?.includes('value') || declaresInstanceField(declaration, true)) {
    return true;
  }
  const base = (t as { Base?: TypeRecord }).Base;
  return base !== undefined && isTypedClass(base, depth + 1);
}

/**
 * proposal-runtime-types #sec-typed-classes: a typed class that is not a value type class is a
 * REFERENCE TYPE. Its instances are held and passed by reference, so a field of its type is a
 * pointer rather than inline storage, assigning one aliases rather than copies, and a field of its
 * own type closes a cycle.
 *
 * This is every typed class that is not declared `value`, and a `sealed` or an `abstract` class
 * whether or not it declares a typed field: "A sealed class is a reference type: its instances are
 * held and passed by reference, which is what lets a `Node`-typed field ... hold any subclass".
 *
 * There was a modifier for it, `reference`, because a class of value-typed fields was a value
 * unless it said otherwise. A class now says when it IS a value, so the modifier restated the
 * default and is gone.
 *
 * `dynamic` is deliberately NOT here. It is already excluded everywhere this predicate is
 * consulted, and it makes a different claim - unsealed, no fixed layout - from being reached
 * through a reference. An untyped class is not here either: nothing declares what it holds.
 */
export function IsReferenceClass(t: TypeRecord): boolean {
  // The BASE CHAIN is walked for `sealed` and `abstract`, because the kind is inherited: "an
  // abstract class is never a value type and NEITHER IS A SUBCLASS REACHED THROUGH IT".
  let current: TypeRecord | undefined = t;
  for (let depth = 0; current !== undefined && depth < 1000; depth += 1) {
    if (current.Kind !== 'nominal' || current.EnumMembers !== undefined) {
      return false;
    }
    const declaration = (current as { Declaration?: { ClassModifiers?: readonly string[] | null } }).Declaration;
    const modifiers = declaration?.ClassModifiers;
    if (modifiers && (modifiers.includes('sealed') || modifiers.includes('abstract'))) {
      return true;
    }
    current = (current as { Base?: TypeRecord }).Base;
  }
  return !IsDeclaredValueClass(t) && isTypedClass(t);
}

type ClassShape = {
  ClassModifiers?: readonly string[] | null,
  ClassTail?: {
    ClassHeritage?: { type?: string } | null,
    ClassBody?: readonly unknown[] | null,
  } | null,
};

/** Whether a class declares an instance field with, or without, a type annotation. */
function declaresInstanceField(declaration: ClassShape, typed: boolean): boolean {
  for (const element of declaration.ClassTail?.ClassBody ?? []) {
    const el = element as { type?: string, static?: boolean, TypeAnnotation?: unknown };
    if (el.type !== 'FieldDefinition' || el.static) {
      continue;
    }
    if ((el.TypeAnnotation !== undefined && el.TypeAnnotation !== null) === typed) {
      return true;
    }
  }
  return false;
}

/** The layout a reference occupies: this implementation's 64-bit pointer. */
export const referenceLayout: Layout = { bitLength: 64, byteLength: 8, alignment: 8 };

/**
 * Whether a value of this type is PLAIN DATA: it has a layout, and no position
 * within it at any depth holds a reference. Only such a type may be reinterpreted
 * as bytes - viewed through a buffer, copied wholesale, overlapped at an explicit
 * offset, or written to a wire format by offset.
 *
 * This is the third of the three questions `hasLayout` was answering at once.
 * The other two are "does it stride", which `hasLayout` keeps, and "is it a
 * value", which `value` answers as a type. They are genuinely independent: a
 * class of `string` fields is a value type with no layout, and a class holding a
 * nullable `dynamic` class field has a layout (a pointer's) and is no value type
 * at all.
 *
 * Reading "no references" off `hasLayout` was the bug behind three guard sites.
 * The closest prior art is C#'s `where T : unmanaged` and Rust's `bytemuck::Pod`,
 * both of which exist for exactly this and in both of which it is separate from
 * the size question.
 */
/**
 * A class that is a VALUE TYPE CLASS: assigning one copies it, `===` compares its
 * fields, and it stores inline.
 *
 * This replaces five open-coded spellings of `t.Kind === 'nominal' && t.EnumMembers
 * === undefined && !IsReferenceClass(t) && LayoutOf(t) !== null`, which is how the
 * copy sites had been reading value-type-ness off "has a layout" and then patching
 * the reference-class case back out by hand. Both halves of that were the same
 * conflation, and naming the concept is what retires it.
 */
/**
 * Does this class declare storage of its OWN, beyond what it inherits?
 *
 * Answered from the DECLARATION where no layout exists yet, which is the whole
 * point: a layout is computed at evaluation, and the positions that need this
 * - a local, a `return`, a parameter - are checked before that.
 */
export function DeclaresOwnStorage(t: TypeRecord): boolean {
  // The fields of each, by its layout or, for a class with none, as it declares them
  // (ValueFieldsOf): a subclass of `class B { x: uint8; s: string; }` that adds a field adds
  // storage as one of a class of numbers does, and was not seen to.
  const fields = ValueFieldsOf(t);
  const base = (t as { Base?: TypeRecord }).Base;
  const baseFields = base ? ValueFieldsOf(base) : null;
  // BOTH lists are needed for the comparison to mean anything. Where only the
  // subclass has one, its field list already includes the inherited fields and
  // the missing base count reads as zero, so `class Q extends P {}` looked like
  // it had added `P`'s own field. The declaration answers exactly what is being
  // asked - what did THIS class declare - so it is the fallback whenever the
  // pair is incomplete.
  if (fields !== null && (base === undefined || baseFields !== null)) {
    return fields.length > (baseFields?.length ?? 0);
  }
  // The resolver is `inlineFieldsOf`, written for CYCLE DETECTION, and it
  // reports the base slice as a synthetic field keyed `[[Base]]` - which is
  // right for walking into a base and wrong for "what did THIS class declare".
  // Counting it made `class Q extends P {}` look like it had added storage.
  const declared = staticFieldsOfDeclaration?.(t);
  return Array.isArray(declared)
    && declared.some((f) => String((f as { key?: unknown }).key) !== '[[Base]]');
}

/**
 * Does _source_ reach _target_ through its base chain while ADDING STORAGE?
 *
 * The static counterpart of the run-time store check. A binding never stores
 * anything, so the run time cannot refuse `let p: P = new R()` - and accepting
 * it produces a STUCK VALUE, one whose declared type is `P` and which every
 * `P`-typed store then refuses. The error lands far from the line that caused
 * it, which is worse than refusing the line.
 *
 * `class Q extends P {}` adds nothing and stays assignable.
 */
export function SubclassAddsStorageOver(source: TypeRecord, target: TypeRecord): boolean {
  if (source.Kind !== 'nominal' || target.Kind !== 'nominal'
    || target.EnumMembers !== undefined || IsReferenceClass(target)
    || !IsValueType(target)) {
    return false;
  }
  const targetDeclaration = (target as { Declaration?: unknown }).Declaration;
  if (targetDeclaration === undefined
    || (source as { Declaration?: unknown }).Declaration === targetDeclaration) {
    return false;
  }
  let adds = DeclaresOwnStorage(source);
  let walked: TypeRecord | undefined = (source as { Base?: TypeRecord }).Base;
  for (let depth = 0; walked !== undefined && depth < 1000; depth += 1) {
    if ((walked as { Declaration?: unknown }).Declaration === targetDeclaration) {
      return adds;
    }
    adds = adds || DeclaresOwnStorage(walked);
    walked = (walked as { Base?: TypeRecord }).Base;
  }
  return false;
}

export function IsValueTypeClass(t: TypeRecord): boolean {
  // Asks IsValueType rather than `LayoutOf(t) !== null`. Reading value-ness off
  // the layout is the conflation the predicate split exists to undo, and it
  // survived here because a reference field's WIDTH gives its holder a layout:
  // `class R { o: object | null; }` has one, is not a value type, and was copied
  // and compared structurally by every one of the sites this gates.
  //
  // A layout is not asked for at all (#sec-layout-properties: "an array stride
  // needs a layout, an assignment needs value-ness, and a byte view needs plain
  // data"). It was, beside value-ness, and that made a class with a field of no
  // layout - a `string`, a `bigint`, a literal union, a union of value types -
  // a class that is assignable to `value` and is shared where it is bound:
  // `class K { n: uint8; s: string; }` was one object under two names, and two
  // of them were never `===`, while `[string, uint8]` was copied and compared
  // by its elements. What a copy and a comparison walk is ValueFieldsOf.
  return t.Kind === 'nominal'
    && t.EnumMembers === undefined
    && !IsReferenceClass(t)
    && IsValueType(t);
}

/**
 * The fields a value of a class is made of, the base's first, each with its type: what a copy, a
 * comparison and a default walk.
 *
 * Where the class has a layout these are the layout's fields. Where it has none - a field's size is
 * a property of its value, as a `string`'s is - they are the declared fields, which the class's
 * evaluation recorded with the same keys in the same order. A generic application substitutes its
 * arguments into the declaration's, as LayoutOf does.
 *
 * This answers for a class of any kind. Whether a class is a VALUE type class is IsValueTypeClass's
 * question, and a caller that copies asks it first.
 */
export function ValueFieldsOf(t: TypeRecord): readonly { readonly key: string | PrivateName, readonly type: TypeRecord }[] | null {
  if (t.Kind !== 'nominal' || t.EnumMembers !== undefined) {
    return null;
  }
  const layout = LayoutOf(t) as ClassLayout | null;
  if (layout !== null && layout.fields !== undefined) {
    return layout.fields;
  }
  type Evaluated = { DeclaredValueFields?: readonly { key: string | PrivateName, type: TypeRecord }[] | null, LayoutInputs?: LayoutInputs };
  const constructor = t.Constructor as Evaluated | undefined;
  if (constructor === undefined || constructor === null || typeof constructor !== 'object') {
    return null;
  }
  const args = (t as { Arguments?: readonly (TypeRecord | number)[] }).Arguments;
  if (args && args.length > 0 && caseSpecializationOf !== null) {
    const selected = caseSpecializationOf((t as { Declaration?: unknown }).Declaration, args, constructor) as Evaluated | undefined;
    if (selected) {
      return selected.DeclaredValueFields ?? null;
    }
  }
  const inputs = constructor.LayoutInputs;
  if (!args || args.length === 0 || !inputs || substituteForLayout === null) {
    return constructor.DeclaredValueFields ?? null;
  }
  if (inputs.baseFields === undefined || inputs.baseFields === null) {
    return null;
  }
  const declaration = (t as { Declaration?: unknown }).Declaration;
  return [
    ...inputs.baseFields,
    ...inputs.fields.map((f) => ({ key: f.key, type: substituteForLayout!(f.type, declaration, args) })),
  ];
}

/**
 * The layout a type REPORTS, as distinct from the storage a field of it occupies.
 *
 * `table-layout-by-type` gives a reference type - and a nullable union of a value
 * type class - NO layout: "a reference's width is the implementation's business".
 * A field of one still occupies eight bytes here, and `LayoutOf` answers that,
 * because field placement is what most of its callers want. Reading the same
 * function for `R.hasLayout` therefore reported *true* with a `byteLength` of 8
 * for a type the specification says has neither.
 *
 * Two questions, two functions. This one is the reflective answer and is read by
 * the Type Object properties; `LayoutOf` stays the storage answer.
 */
export function ReportedLayoutOf(t: TypeRecord): Layout | null {
  return reportsLayout(t, 0) ? LayoutOf(t) : null;
}

/**
 * Whether #table-layout-by-type gives _t_ a layout at all, read row by row; `LayoutOf` then
 * says what it is.
 *
 * - "A reference type, and a nullable union of one: No."
 * - "`T | null` where T is a value type with a layout: Yes, the inline optional."
 * - "A value type class, a fixed-length array or a tuple with a field, an element or a position
 *   of no layout: No."
 *
 * This stopped at the outermost type. So `[2].<Node | null>` reported the 16 bytes of two
 * references, a reference inside an array being as much the implementation's business as one
 * outside it; and `P | null` over a value class, and `uint8 | null`, reported no layout, every
 * union having been answered as the nullable reference, while `[2].<P | null>` reported the
 * inline optional's.
 */
function reportsLayout(t: TypeRecord, depth: number): boolean {
  if (depth > 1000) {
    return false;
  }
  if (t.Kind === 'parameterized') {
    return reportsLayout(t.Base, depth + 1);
  }
  if (IsReferenceClass(t)) {
    return false;
  }
  if (t.Kind === 'union') {
    const payload = t.Members.length === 2 && t.Members.some((m) => isNullOrUndefinedPrimitive(m))
      ? t.Members.find((m) => !isNullOrUndefinedPrimitive(m))
      : undefined;
    return payload !== undefined && IsValueType(payload) && reportsLayout(payload, depth + 1);
  }
  if (t.Kind === 'array') {
    return typeof t.Extent === 'number' && reportsLayout(t.Element, depth + 1);
  }
  if (t.Kind === 'tuple') {
    const elements = (t as { Elements?: readonly { Type: TypeRecord, Rest?: boolean }[] }).Elements ?? [];
    return elements.length > 0 && elements.every((element) => !element.Rest && reportsLayout(element.Type, depth + 1));
  }
  return true;
}

/**
 * Whether a type is a VALUE TYPE (#sec-value-types): its values have no identity,
 * two of them that are the same value being indistinguishable.
 *
 * This is NOT `IsValueTypeClass` and not `LayoutOf(t) !== null`. A class every one
 * of whose fields is typed `string` is a value type class with no layout, so a
 * layout test under-admits exactly the case that separates this question from the
 * other two. The walk is over the fields for that reason.
 */
export function IsValueType(t: TypeRecord): boolean {
  return valueTypeWalk(t, 0);
}

function valueTypeWalk(t: TypeRecord, depth: number): boolean {
  if (depth > 1000) {
    return false;
  }
  switch (t.Kind) {
    case 'primitive':
      // Every primitive is a value type, `string` and `bigint` included: "the
      // existing primitive types are value types in this sense". `object` is the
      // exception, naming values that are Objects.
      return t.Name !== 'object';
    case 'literal':
    case 'parameterized':
      return valueTypeWalk(t.Base as TypeRecord, depth + 1);
    case 'union':
      return (t as { Members: readonly TypeRecord[] }).Members.every((m) => valueTypeWalk(m, depth + 1));
    case 'array':
      // A fixed-length array of value types is laid out inline and copies with
      // its container; a dynamic-length one owns storage reached by reference.
      return typeof (t as { Extent?: unknown }).Extent === 'number'
        && valueTypeWalk((t as { Element: TypeRecord }).Element, depth + 1);
    case 'tuple': {
      // "A tuple of value types is itself a value type laid out contiguously,
      // and a tuple containing a reference position is a reference type." A
      // rest has no one length, so a tuple with one has no layout and is no
      // value: it is an array that owns storage, as a dynamic one is.
      const elements = (t as { Elements?: readonly { Type: TypeRecord, Rest?: boolean }[] }).Elements;
      return !!elements && elements.length > 0
        && elements.every((element) => !element.Rest && valueTypeWalk(element.Type, depth + 1));
    }
    case 'parameter': {
      // A type parameter is at least its constraint (#sec-issubtype), so one bounded by `value`,
      // by `plain`, or by a type that is a value type names only value types. This is what lets
      // `value class Box<T: type extends value> { value: T; }` state its field's type.
      const constraint = (t as { Constraint?: TypeRecord }).Constraint;
      return constraint !== undefined && constraint !== null && valueTypeWalk(constraint, depth + 1);
    }
    case 'nominal':
      break;
    default:
      return false;
  }
  if (t.EnumMembers !== undefined) {
    return true;
  }
  // #sec-value-classes: the declaration decides, and nothing else is asked. The fields, the base
  // and the type arguments are what a declared value class is CHECKED against - where it is
  // checked, and where it is evaluated - so they are not consulted again here, and the answer is
  // the same before a class is evaluated and after, for a generic class at every argument, and
  // for a class whose base is computed.
  return IsDeclaredValueClass(t);
}

export function IsPlainData(t: TypeRecord): boolean {
  return plainDataWalk(t, 0);
}

function plainDataWalk(t: TypeRecord, depth: number): boolean {
  // A class cannot contain itself inline, so this terminates on its own; the
  // bound is belt and braces against a malformed record rather than a real
  // cycle.
  if (depth > 1000) {
    return false;
  }
  if (t.Kind === 'parameterized') {
    // A parameterization is stored as its base is, so it is plain exactly when
    // the base is - the same reasoning that gives it the base's layout.
    return plainDataWalk(t.Base, depth + 1);
  }
  if (t.Kind === 'array') {
    // Only a FIXED extent is laid out inline; a dynamic one is a reference to
    // storage held elsewhere, and its elements are not this value's bytes.
    return typeof t.Extent === 'number' && plainDataWalk(t.Element, depth + 1);
  }
  if (t.Kind === 'union') {
    // A `T | null` over a value type is a discriminant and an inline payload, so
    // it is plain exactly when `T` is. Over a reference type it is a reference
    // and is not. The payload is selected the same way LayoutOf selects it -
    // whichever member is not the nullish one - since a scalar payload is as
    // plain as a class one and looking only for a ~nominal~ member reported a
    // pool of `NodeIndex | null` fields as holding references.
    const payload = t.Members.length === 2 && t.Members.some((m) => isNullOrUndefinedPrimitive(m))
      ? t.Members.find((m) => !isNullOrUndefinedPrimitive(m))
      : undefined;
    if (payload === undefined || IsReferenceClass(payload) || LayoutOf(payload) === null) {
      return false;
    }
    return plainDataWalk(payload, depth + 1);
  }
  if (t.Kind === 'nominal') {
    if (IsReferenceClass(t)) {
      return false;
    }
    if (t.EnumMembers !== undefined) {
      return t.Underlying ? plainDataWalk(t.Underlying, depth + 1) : false;
    }
    // A value class over a fixed-length array is plain exactly when its base is.
    const arrayBase = (t.Constructor as { ValueArrayBase?: TypeRecord | null } | undefined)?.ValueArrayBase;
    if (arrayBase) {
      return plainDataWalk(arrayBase, depth + 1);
    }
    const layout = LayoutOf(t) as ClassLayout | null;
    if (layout !== null && layout.fields !== undefined) {
      return layout.fields.every((field) => plainDataWalk(field.type, depth + 1));
    }
    // No layout computed yet: before the class is evaluated, which is when the
    // static constraint check asks. The declaration answers the same question -
    // *null* for a `dynamic` class or one with an untyped field, and otherwise
    // the field types to walk.
    const declared = staticFieldsOfDeclaration?.(t);
    if (!declared || declared.length === 0) {
      return false;
    }
    return declared.every((field) => plainDataWalk(field.type, depth + 1));
  }
  // Everything else is plain exactly when it is laid out at all: a numeric type,
  // `boolean` and a SIMD vector are, and `string`, `bigint`, `any`, an object
  // type and a function type are not.
  return LayoutOf(t) !== null;
}

export function LayoutOf(t: TypeRecord): Layout | null {
  if (t.Kind === 'tuple') {
    // A tuple of value types lays out as a class's fields do: each position at
    // the next offset its alignment allows, and the whole padded to the widest
    // alignment among them (#table-layout-by-type).
    const elements = (t as { Elements?: readonly { Type: TypeRecord, Rest?: boolean }[] }).Elements;
    if (!elements || elements.length === 0 || elements.some((element) => element.Rest)) {
      return null;
    }
    let offset = 0;
    let alignment = 1;
    for (const element of elements) {
      const layout = LayoutOf(element.Type);
      if (!layout || !IsValueType(element.Type)) {
        return null;
      }
      offset = Math.ceil(offset / layout.alignment) * layout.alignment + layout.byteLength;
      alignment = Math.max(alignment, layout.alignment);
    }
    const byteLength = Math.ceil(offset / alignment) * alignment;
    return { bitLength: byteLength * 8, byteLength, alignment };
  }
  if (t.Kind === 'array') {
    // A fixed-length array lays out as its element repeated; one with no length is
    // not a laid-out type, though its instances have a byteLength.
    const extent = (t as { Extent?: unknown }).Extent;
    const element = (t as { Element?: TypeRecord }).Element;
    if (typeof extent !== 'number' || !element) {
      return null;
    }
    const elementLayout = LayoutOf(element);
    if (!elementLayout) {
      return null;
    }
    const byteLength = elementLayout.byteLength * extent;
    return { bitLength: byteLength * 8, byteLength, alignment: elementLayout.alignment };
  }
  if (t.Kind === 'nominal' && t.LibraryName === 'SoA') {
    // proposal-runtime-types soa.md, and the layout table's row: "A fixed-length
    // `SoA.<T, N>` - Yes, but not `T`'s: EACH FIELD OF `T` IS A COLUMN OF N
    // ELEMENTS, PADDED AND ALIGNED ON ITS OWN, and the size is the sum of the
    // columns. An element's fields are not adjacent."
    //
    // The split is ONE LEVEL, not recursive to the leaves: a field that is
    // itself a value type stays one column, interleaved within itself. soa.md
    // makes that deliberate - "a consumer that wants `origin` as a contiguous
    // stream of Vec2 gets it", and flattening the class is how a program asks
    // for the other thing. So each column is a fixed array of the FIELD's type,
    // and the field's own layout is whatever the class walk already gave it.
    //
    // There is no interior padding between an element's fields, because an
    // element's fields are no longer adjacent. That is why a `T` whose
    // interleaved layout pads to a larger stride has a SMALLER byteLength here
    // than its `[].<T>` equivalent.
    const element = t.Arguments[0];
    const extent = t.Arguments[1];
    if (element === undefined || typeof element === 'number') {
      return null;
    }
    // A growable `SoA.<T>` has no layout as a TYPE, exactly as `[].<T>` has
    // none: its instances have a byteLength and the type does not.
    if (typeof extent !== 'number' || extent === 0) {
      return null;
    }
    const columns = SoAColumnsOf(element);
    if (columns === null) {
      return null;
    }
    let byteLength = 0;
    let alignment = 1;
    for (const column of columns) {
      // Each column is padded and aligned on its own, so the next column starts
      // at the next multiple of its own alignment.
      if (column.layout.alignment > 0 && byteLength % column.layout.alignment !== 0) {
        byteLength += column.layout.alignment - (byteLength % column.layout.alignment);
      }
      byteLength += column.layout.byteLength * extent;
      if (column.layout.alignment > alignment) {
        alignment = column.layout.alignment;
      }
    }
    if (alignment > 0 && byteLength % alignment !== 0) {
      byteLength += alignment - (byteLength % alignment);
    }
    return { bitLength: byteLength * 8, byteLength, alignment };
  }
  if (t.Kind === 'parameterized') {
    // #sec-memory-layout: a parameterization REFINES which values its base
    // admits and does not change how one is represented, so it has its base's
    // layout - the same reading the enum row below already takes, an enum being
    // the other refinement of an underlying type.
    //
    // This returned *null*, so `brand(uint32, 'NodeIndex').hasLayout` was
    // *false* and, worse, a field of a branded type took the containing class's
    // layout away with it: `class Node { left: NodeIndex; }` had none, and
    // `[1024].<Node>` would not allocate. typeprogramming.md states the
    // opposite in the same breath as recommending the pattern - "an array of
    // them has the base's footprint" - and the newtype-index idiom the design
    // documents reach for is unusable without it.
    //
    // A base with no layout still has none: `string.<{ pattern }>` is *null*
    // here because `LayoutOf(string)` is, so nothing needs to special-case it.
    return LayoutOf(t.Base);
  }
  if (t.Kind === 'nominal') {
    // A REFERENCE CLASS is reached through a pointer, so a field of its type
    // occupies a reference's width and the field walk below never runs - which
    // is also what stops the recursion for `class Node { next: Node | null; }`,
    // which is not a value class. This mirrors the nullable-union arm at the end of this
    // function, which already answers a reference's width for the same reason.
    //
    // This is the STORAGE answer: a field of `Node` costs eight bytes here.
    // `table-layout-by-type` gives a reference type no layout to REPORT, and
    // that answer is `ReportedLayoutOf`'s, which reads the table's rows through
    // an array, a tuple and an optional as well as at the type itself.
    if (IsReferenceClass(t)) {
      return referenceLayout;
    }
    // #sec-memory-layout's type table, row "an enum": "Yes, its underlying
    // type's." The pin this replaces said the Type Record carried no resolved
    // underlying type; [[Underlying]] was added for the enum subtype relation,
    // so the enum row costs one line now.
    if (t.EnumMembers !== undefined) {
      return t.Underlying ? LayoutOf(t.Underlying) : null;
    }
    // Row "a value type class": the natural-alignment walk over its fields,
    // computed at DECLARATION and carried on the constructor. Computing it here
    // would mean resolving each field's type at every read, which is a
    // generator's work, and #sec-layout-properties calls these compile-time
    // constants - so the walk runs once, where the field types are already
    // resolved, and this reads the answer.
    const constructor = t.Constructor as { InstanceLayout?: ClassLayout | null, LayoutInputs?: LayoutInputs, ValueArrayBase?: TypeRecord | null } | undefined;
    // A value class over a fixed-length array declares no field, so its layout is its base's.
    if (constructor?.ValueArrayBase) {
      return LayoutOf(constructor.ValueArrayBase);
    }
    const declared = constructor?.InstanceLayout ?? null;
    // A GENERIC class's layout depends on its ARGUMENTS: `G.<8>` and `G.<2>` are
    // different sizes, and the layout computed at the declaration - with the
    // parameters unbound - is the layout of neither. It is usually *null* there,
    // and expectedly so: an unbound extent is a Type Record rather than a
    // number, so the declaration-time walk has no size to give.
    //
    // The comment this replaces said computing a layout here "would mean
    // resolving each field's type at every read, which is a generator's work".
    // That is true of RESOLVING a field's type and not of substituting into one
    // already resolved: the substituter is an ordinary function, so the walk
    // stays synchronous and a compile-time constant stays one.
    const args = (t as { Arguments?: readonly (TypeRecord | number)[] }).Arguments;
    // #sec-specialization-lists: layout is derived AFTER selection. An application
    // whose selected body is a case has the case's own fields, not the
    // primary's with the arguments substituted, so its layout is the one its
    // own constructor computed from that body.
    if (args && args.length > 0 && caseSpecializationOf !== null) {
      const selected = caseSpecializationOf((t as { Declaration?: unknown }).Declaration, args, constructor) as
        { InstanceLayout?: ClassLayout | null } | undefined;
      if (selected) {
        return selected.InstanceLayout ?? null;
      }
    }
    const inputs = constructor?.LayoutInputs;
    if (!args || args.length === 0 || !inputs || substituteForLayout === null) {
      return declared;
    }
    if (inputs.baseUnlaid) {
      return null;
    }
    // The INPUTS rather than the placements. A FieldPlacement carries a type and
    // an offset but not its `controls`, so recomputing from the placements alone
    // would silently drop `@offset`, `@align` and the bit-field widths.
    const declaration = (t as { Declaration?: unknown }).Declaration;
    const fields = inputs.fields.map((f) => ({
      key: f.key, type: substituteForLayout!(f.type, declaration, args), controls: f.controls,
    }));
    const recomputed = ComputeClassLayout(inputs.baseLayout, fields, inputs.controls, inputs.parent);
    // `ComputeClassLayout` reports two NON-LAYOUTS beside a layout - a `cycle`
    // and an `overflow` - and only the first was filtered here, so the second
    // was returned as though it were a Layout. A caller reading `byteLength` off
    // it would have found nothing. Neither is a layout: a type whose fields
    // overrun the size its controls fix has none, exactly as one that contains
    // itself has none.
    if (recomputed !== null && ('cycle' in recomputed || 'overflow' in recomputed)) {
      return null;
    }
    return recomputed;
  }
  if (t.Kind === 'union') {
    // #sec-memory-layout's table, row "a reference type, INCLUDING A NULLABLE
    // UNION OF A VALUE TYPE CLASS": "No. A reference's width is the
    // implementation's business." So the union has no layout OF ITS OWN, and a
    // FIELD of that type still occupies a reference's width - which is what
    // #sec-layout-finiteness means by "a field written `T | null` closes a
    // cycle because it is a reference ... whose width is the implementation's;
    // the recursion stops there rather than descending, which is why a linked
    // list is expressible".
    //
    // Eight bytes at alignment eight is this implementation's choice, matching
    // a 64-bit pointer. The clause leaves it open deliberately, so nothing here
    // is normative beyond "it has one and the recursion stops".
    // The nullish member is a ~primitive~ named "null" or "undefined"
    // (#sec-null-and-undefined-types), and only that. This once also counted a
    // ~literal~ member and a ~void~ one, from when `null` was a literal type
    // over ~void~; both outlived that representation. A ~literal~ member made
    // `A | "x"` a reference position, so a union with a string literal in it
    // laid out as a pointer and closed an inline cycle that is not closed; a
    // ~void~ member named a type that has no values to be null-like with. The
    // third arm was the same call written twice.
    // The payload is whichever member is not the nullish one. Requiring it to be
    // ~nominal~ left `uint8 | null` and `NodeIndex | null` with no layout at all
    // while `A | null` had one, a split with nothing behind it once the optional
    // is inline: a discriminant and a payload work the same whatever the payload
    // is, and the pool index the declared niche exists for is a scalar.
    const payload = t.Members.length === 2 && t.Members.some((m) => isNullOrUndefinedPrimitive(m))
      ? t.Members.find((m) => !isNullOrUndefinedPrimitive(m))
      : undefined;
    if (payload === undefined) {
      return null;
    }
    // #sec-optional-values: a `T | null` over a REFERENCE type is a reference,
    // and over a value type class is laid out INLINE - a discriminant of one
    // byte, placed so the payload begins at T's alignment, then T's layout.
    //
    // The comment above describes what this used to do for both, and the reason
    // it gave was sound while the optional WAS the indirection that closed a
    // recursive cycle. It no longer is: a cycle is closed by a class that is not a
    // value class (#sec-value-classes), and the optional pays for storage it
    // does not need. A one-byte payload cost eight bytes and a separate
    // allocation with a header; it now costs two.
    if (IsReferenceClass(payload)) {
      return referenceLayout;
    }
    const inner = LayoutOf(payload);
    if (inner === null) {
      // #table-layout-by-type: "`T | null` where T is a value type WITH A
      // LAYOUT" is the inline optional, and "a union of value types" has no
      // layout. So a nullable `string`, a nullable `bigint` and a nullable value
      // type class that holds one have none, as their payloads have none. This
      // answered a reference's width for them, so `class K { s: string | null;
      // }` reported a `byteLength` of 16 and was laid out where `class K { s:
      // string; }` was not.
      if (IsValueType(payload)) {
        return null;
      }
      // A payload that is NOT a value type and has no inline layout of its own
      // is reached through a reference whatever its declaration says - a
      // `dynamic` class, or a class with an untyped field - so the optional is
      // a reference too. `IsReferenceClass` does not cover these: it answers a
      // question about the KIND a class was declared with, and this is a
      // question about whether there is anything to lay out inline.
      return referenceLayout;
    }
    // #sec-optional-values: the discriminant is a declared byte EXCEPT where the
    // payload's own declaration excludes a pattern, in which case that pattern
    // IS the discriminant and the optional is the width of the payload. This is
    // the DECLARED niche - Rust's `NonZeroU32` rather than Rust's inference -
    // and it is what lets a pool index reserving a sentinel keep the four bytes
    // the convention was already spending and gain a checked `| null`.
    if (hasDeclaredNiche(payload)) {
      return inner;
    }
    const payloadOffset = alignUp(1, inner.alignment);
    const byteLength = alignUp(payloadOffset + inner.byteLength, inner.alignment);
    return { bitLength: byteLength * 8, byteLength, alignment: inner.alignment };
  }
  if (t.Kind !== 'primitive') {
    // `any` and the remaining forms have no layout by design.
    return null;
  }
  const name = t.Name;
  if (name === 'int' || name === 'uint') {
    const bits = t.Arguments[0];
    return typeof bits === 'number' ? fromBits(bits) : null;
  }
  if (name === 'vector') {
    // A SIMD vector is its lane type repeated, aligned to its whole width.
    const lane = t.Arguments[0];
    const lanes = t.Arguments[1];
    if (typeof lanes !== 'number' || lane === undefined || typeof lane === 'number') {
      return null;
    }
    const laneLayout = LayoutOf(lane);
    if (!laneLayout) {
      return null;
    }
    // A vector's width is counted in BITS, not in whole lane bytes, so a bit
    // vector packs: `boolean8` is eight one-bit lanes in a single byte, which is
    // what makes it a usable bitfield rather than a name for a byte.
    const bitLength = laneLayout.bitLength * lanes;
    const byteLength = Math.ceil(bitLength / 8);
    // A SIMD vector aligns to its whole width - float32x4 is 16 bytes at
    // alignment 16, because the register it occupies is addressed that way -
    // and that is now what the general rule says, since a width that is already
    // a power of two rounds up to itself. It no longer needs a rule of its own.
    return { bitLength, byteLength, alignment: naturalAlignment(byteLength) };
  }
  switch (name) {
    case 'float16': return fromBits(16);
    case 'float32': return fromBits(32);
    case 'float64': return fromBits(64);
    case 'float128': return fromBits(128);
    case 'decimal32': return fromBits(32);
    case 'decimal64': return fromBits(64);
    case 'decimal128': return fromBits(128);
    // proposal-runtime-types #sec-complex-types: a complex value is a pair of
    // components, so it lays out as two of them - which is what the width-named
    // shorthands already say, since they "count total bits rather than component
    // bits", making `complex64` a pair of `float32` at 8 bytes. Being a value
    // type it "lies inline, so a `[].<complex128>` is the interleaved buffer an
    // FFT expects".
    case 'complex': {
      const component = t.Arguments[0] as TypeRecord | undefined;
      const inner = component ? LayoutOf(component) : null;
      if (!inner) {
        return null;
      }
      // The pair aligns as its component does rather than as its whole width:
      // the parts are addressed individually, which is what makes the buffer
      // interleaved rather than a sequence of padded records.
      return {
        bitLength: inner.bitLength * 2,
        byteLength: inner.byteLength * 2,
        alignment: inner.alignment,
      };
    }
    // rational.md: "`rational.<N>` is a value type holding two `int.<N>` fields,
    // a numerator and a denominator ... It occupies `2N` bits with the alignment
    // of `int.<N>`. The bare name `rational` is `rational.<64>` - two `int64`,
    // sixteen bytes."
    //
    // The same shape as `complex` above and for the same reason: a pair of
    // components laid out as two of them, aligned as one component rather than
    // as the whole width, so `[].<rational>` is the interleaved
    // numerator/denominator buffer the document describes.
    //
    // Without this `rational.byteLength` was *undefined* - the type reported no
    // layout at all, though the document gives its width and says it "lives
    // inline in a `[].<rational>`".
    case 'rational': {
      // `rational.<bigint>` has no layout, as `bigint` has none: its size is a
      // property of the value, not of the type.
      const argument = t.Arguments[0] as unknown;
      if (typeof argument === 'object' && argument !== null && (argument as { Name?: string }).Name === 'bigint') {
        return null;
      }
      // Two `int.<N>` fields, each laid out as `int.<N>` is. This computed bytes as
      // 2N / 8, which is two `int.<N>` only where N is a multiple of 8:
      // `rational.<7>` was 1.75 bytes, and `rational.<12>` 3 where two `int.<12>`
      // take 4.
      const width = t.Arguments[0] as number | undefined;
      const inner = LayoutOf({ Kind: 'primitive', Name: 'int', Arguments: [typeof width === 'number' ? width : 64] } as unknown as TypeRecord);
      if (!inner) {
        return null;
      }
      // Laid out BY the record layout, as a class of two `int.<N>` fields is - one
      // rule, so the pair can never drift from it: an `int.<24>` pair, 3 bytes
      // aligned to 4 each, is 8 bytes, and two `int.<2>` share a byte, since the
      // record cursor places sub-byte fields by the bit. The bit length is the
      // value's, 2N.
      const part = { Kind: 'primitive', Name: 'int', Arguments: [typeof width === 'number' ? width : 64] } as unknown as TypeRecord;
      const record = ComputeClassLayout(null, [{ key: 'numerator', type: part }, { key: 'denominator', type: part }]);
      if (!record || !('byteLength' in record)) {
        return null;
      }
      return {
        bitLength: inner.bitLength * 2,
        byteLength: record.byteLength,
        alignment: record.alignment,
      };
    }
    case 'boolean': return fromBits(8);
    // `number` is the type an untyped program computes with rather than a width
    // asked for by name, but its values are those of float64 and it lays out as one.
    case 'number': return fromBits(64);
    // `bigint`, `string`, and `symbol` size with the value, not the type.
    default: return null;
  }
}

/** One field's placement, which is what a reflection reports as its `offset`. */
export interface FieldPlacement {
  readonly key: string | PrivateName;
  /** The field's declared type, which a column of it needs (soa.md's `fields`). */
  readonly type: TypeRecord;
  /** The containing byte. A bit-field has no byte address of its own; this is where its byte begins. */
  readonly offset: number;
  /** The bit position, which is what fixes bit order exactly for a wire format. */
  readonly offsetBit: number;
  readonly isBitField: boolean;
  readonly layout: Layout;
  readonly endian?: 'little' | 'big';
}

export interface ClassLayout extends Layout {
  readonly fields: readonly FieldPlacement[];
}

export interface LayoutInputs {
  readonly baseLayout: ClassLayout | null;
  /** The base is a typed class with no layout, so this class has none whatever it declares. */
  readonly baseUnlaid?: boolean;
  /**
   * The fields this class inherits, or *null* where the whole list is not known: an untyped field,
   * or a base that is not a typed class. What ValueFieldsOf puts before `fields` for an
   * application of a class with no layout.
   */
  readonly baseFields?: readonly { key: string | PrivateName, type: TypeRecord }[] | null;
  readonly fields: readonly { key: string | PrivateName, type: TypeRecord, controls?: FieldControls }[];
  readonly controls: ClassControls;
  readonly parent: unknown;
}

/**
 * Field types read from a class DECLARATION, injected by the checker.
 *
 * Plainness is asked by the STATIC constraint check, which runs before any class
 * is evaluated, and `LayoutOf` answers from `Constructor.InstanceLayout`, which
 * only exists afterwards. Without this, `T extends plain` refused every class
 * while `Reflect.isAssignable(T, plain)` admitted the same one at run time - the
 * same type with two answers depending on when it was asked.
 *
 * The checker already resolves these field types for cycle detection and already
 * hands that resolver to `FirstClassInlineCycle` as a callback; this is the same
 * function reached from a place that has no argument to pass it through, wired
 * the way `setLayoutSubstituter` below already is.
 */
let staticFieldsOfDeclaration:
  | ((t: TypeRecord) => readonly { readonly type: TypeRecord }[] | null | undefined)
  | null = null;

export function setStaticFieldResolver(fn: typeof staticFieldsOfDeclaration): void {
  staticFieldsOfDeclaration = fn;
}

let substituteForLayout:
  | ((structure: TypeRecord, declaration: unknown, args: readonly (TypeRecord | number)[]) => TypeRecord)
  | null = null;

/**
 * The constructor an application of a class family built from a CASE body, or
 * *undefined* - set by the declaration runtime, which owns the specializations.
 */
let caseSpecializationOf: ((declaration: unknown, args: readonly (TypeRecord | number)[], constructor?: unknown) => unknown) | null = null;
export function setCaseSpecializationLookup(fn: typeof caseSpecializationOf): void {
  caseSpecializationOf = fn;
}

export function setLayoutSubstituter(fn: typeof substituteForLayout): void {
  substituteForLayout = fn;
}

/**
 * #sec-natural-alignment: "Each field is placed at the next offset that is a
 * multiple of its own alignment, a class's alignment is the largest alignment
 * among its fields, and its byteLength is rounded up to that alignment so that
 * every element of an array of the class is aligned too."
 *
 * Declaration order, never reordered - the clause is explicit that field order
 * is a performance decision the PROGRAM makes, because views, serialization,
 * and interop depend on the declared order. `{ a: uint8, b: float64, c: uint8 }`
 * is 24 bytes and the reordering a compiler would be tempted to do is 16; this
 * returns 24.
 *
 * Inheritance appends: the base's fields keep their offsets and the subclass's
 * follow under the same rule, so `class B extends A` lays out as the flattening
 * of both. That is what lets a B be passed where an A is expected.
 *
 * Returns *null* where the class has no layout - a field whose type has none
 * (a `string`, a reference, a union), which the table's rows "a class with an
 * untyped field" and "a union of value types" cover between them. One field
 * without a layout is enough: a class is laid out or it is not.
 */
/**
 * #sec-layout-control: the seven reserved names, three on a class and four on a
 * field. They are NOT decorators in the semantic sense of this proposal's
 * decorators extension - they take no context parameter and name no function -
 * they are reserved names that set property-descriptor keys and happen to share
 * the `@` spelling. That is why they are recognized syntactically and never
 * evaluated.
 *
 * `offsetBit` and `endian` are carried and have no effect on the byte walk:
 * the first places a BIT-field, and the second fixes a field's byte order,
 * which is a property of reading and writing rather than of placement.
 */
export interface ClassControls {
  readonly packed?: boolean;
  readonly alignAll?: number;
  readonly size?: number;
}

export interface FieldControls {
  readonly align?: number;
  readonly offset?: number;
  readonly offsetBit?: number;
  readonly endian?: string;
}

export function ComputeClassLayout(
  baseLayout: ClassLayout | null,
  fields: readonly { key: string | PrivateName, type: TypeRecord, controls?: FieldControls }[],
  controls: ClassControls = {},
  declaringClass?: unknown,
): ClassLayout | null | { cycle: string } | { overflow: { need: number, size: number } } {
  // #sec-natural-alignment states this as a BIT cursor, not a byte one, because
  // a sub-byte field advances by bits: "Let a bit cursor begin at 0, at the end
  // of the layout of the class it extends where it extends one and at 0
  // otherwise." Writing it in bytes and special-casing bit-fields is how the
  // rounding rules drift apart; in bits the two cases share one cursor.
  const placed: FieldPlacement[] = baseLayout ? [...baseLayout.fields] : [];
  let cursor = baseLayout ? baseLayout.bitLength : 0;
  // "The cursor's furthest extent" - tracked separately, because an explicit
  // `offset` may place a field behind the cursor (the C union) and must not
  // shrink the class.
  let furthest = cursor;
  let alignment = controls.packed ? 1 : (baseLayout ? baseLayout.alignment : 1);
  const ownKeys = new Set<string | PrivateName>();
  for (const field of fields) {
    // #sec-typed-classes: compatible repeats initialize one physical slot.
    if (ownKeys.has(field.key)) continue;
    ownKeys.add(field.key);
    // #sec-layout-finiteness: "a value type class may not contain itself,
    // directly or through a cycle of value type fields", and "the two are one
    // condition" with the layout being defined at all.
    //
    // This check had never had to work. A cyclic class was refused by the
    // ordinary temporal dead zone before any layout was computed, so the
    // condition held by accident; resolving a type-position name against its
    // DECLARATION (which #sec-compile-time-evaluability requires) removes that
    // accident and leaves the clause to be enforced properly.
    //
    // A field whose type is a class STILL UNDER DECLARATION is the cycle: its
    // nominal record carries no [[Constructor]] yet, because the class it names
    // has not finished being defined. A reference to the same class does not
    // reach here - `T | null` is a union, and the union arm above gives it a
    // reference's width without descending - which is exactly the distinction
    // the clause draws between a linked list and a class containing itself.
    if (field.type.Kind === 'nominal'
        && field.type.EnumMembers === undefined
        && field.type.Constructor === undefined) {
      // ONLY the class itself is a cycle here. A by-value field naming a class
      // declared LATER also has no [[Constructor]] yet, and that is a forward
      // reference rather than a cycle: its layout is simply not computable at
      // this declaration, so the class reports none rather than an error. Being
      // wrong in that direction costs precision; being wrong in the other would
      // refuse a program the clause admits.
      if (declaringClass !== undefined && field.type.Declaration === declaringClass) {
        return { cycle: typeof field.key === 'string' ? field.key : field.key.Description.stringValue() };
      }
      return null;
    }
    const layout = LayoutOf(field.type);
    if (!layout) {
      return null;
    }
    // "Where the field's type has a `bitLength` under 8, it is a bit-field."
    // The byte boundary is the line, not the type's name: a `uint.<12>` is not
    // a bit-field and occupies 2 bytes unless an `offsetBit` places it, which
    // is what a 12-bit wire format has anyway.
    const isBitField = layout.bitLength < 8;
    let offsetBits;
    if (isBitField) {
      offsetBits = field.controls?.offsetBit !== undefined ? field.controls.offsetBit : cursor;
      cursor = offsetBits + layout.bitLength;
    } else {
      // "Otherwise the cursor is first rounded up to a byte."
      if (cursor % 8 !== 0) {
        cursor += 8 - (cursor % 8);
      }
      const fieldAlignment = field.controls?.align !== undefined
        ? field.controls.align
        : (controls.packed ? 1 : layout.alignment);
      let byteOffset;
      if (field.controls?.offset !== undefined) {
        byteOffset = field.controls.offset;
      } else if (field.controls?.offsetBit !== undefined) {
        // An `offsetBit` on a field 8 bits or wider places it too: the clause
        // says a `uint.<12>` occupies 2 bytes "unless an `offsetBit` places
        // it", so the control reaches past the sub-byte case.
        byteOffset = undefined;
        offsetBits = field.controls.offsetBit;
      } else if (controls.packed) {
        byteOffset = cursor / 8;
      } else {
        const at = cursor / 8;
        byteOffset = fieldAlignment > 0 && at % fieldAlignment !== 0
          ? at + (fieldAlignment - (at % fieldAlignment))
          : at;
      }
      if (byteOffset !== undefined) {
        offsetBits = byteOffset * 8;
      }
      cursor = offsetBits! + layout.bitLength;
      if (!controls.packed && fieldAlignment > alignment) {
        alignment = fieldAlignment;
      }
    }
    placed.push({
      key: field.key,
      type: field.type,
      offset: Math.floor(offsetBits! / 8),
      offsetBit: offsetBits!,
      isBitField,
      layout,
      endian: field.controls?.endian === 'big' || field.controls?.endian === 'little'
        ? field.controls.endian : undefined,
    });
    if (cursor > furthest) {
      furthest = cursor;
    }
  }
  if (controls.alignAll !== undefined) {
    alignment = controls.alignAll;
  }
  // "Its `bitLength` is the cursor's furthest extent, and its `byteLength` is
  // the size its `size` names, or that extent rounded up to a byte and then to
  // the class's alignment." So bitLength is the UNROUNDED extent: a class of
  // one `uint.<5>` reports 5 bits in 1 byte, where before it reported 8.
  const bitLength = furthest;
  let byteLength = Math.ceil(bitLength / 8);
  if (alignment > 0 && byteLength % alignment !== 0) {
    byteLength += alignment - (byteLength % alignment);
  }
  if (controls.size !== undefined) {
    // #sec-natural-alignment: "It is a type error for a field to be PLACED
    // OUTSIDE THE SIZE A `size` FIXES." The size was applied by overwrite with
    // no check, so `size(2)` over a class whose fields reach byte 8 reported a
    // `byteLength` of 2 while six bytes of field lived past the end of it -
    // every array of that class then overlapped its neighbour.
    //
    // The cursor's furthest extent is in BITS, so the comparison rounds it up to
    // a byte before measuring it against the size, which is in bytes: a class of
    // one `uint.<5>` under `size(1)` fits.
    if (Math.ceil(furthest / 8) > controls.size) {
      return { overflow: { need: Math.ceil(furthest / 8), size: controls.size } };
    }
    byteLength = controls.size;
  }
  return { bitLength, byteLength, alignment, fields: placed };
}

/** One column per IMMEDIATE field of the element type, in declaration order. */
export interface SoAColumn {
  readonly key: string;
  readonly type: TypeRecord;
  readonly layout: Layout;
}

/**
 * The columns an `SoA.<T, N>` stores, or *null* where `T` cannot be split.
 *
 * soa.md: "`T` must be a value type class, since a class with a reference field
 * has nothing to split. A PRIMITIVE `T` IS PERMITTED and degenerates to a
 * single column, so generic code that may or may not be handed a primitive
 * needs no special case."
 */
export function SoAColumnsOf(element: TypeRecord): SoAColumn[] | null {
  if (element.Kind === 'primitive' || element.Kind === 'array') {
    const layout = LayoutOf(element);
    return layout ? [{ key: '0', type: element, layout }] : null;
  }
  if (element.Kind !== 'nominal') {
    return null;
  }
  // "`T` must be a value type class": a class that is not one is held by reference, and a
  // column of references to instances is not the instances split into columns. A typed class
  // is laid out whether or not it is a value, so the layout alone admitted every one of them.
  if (!IsDeclaredValueClass(element)) {
    return null;
  }
  const constructor = element.Constructor as { InstanceLayout?: ClassLayout | null } | undefined;
  const instance = constructor?.InstanceLayout;
  if (!instance) {
    // A class with no layout - an untyped field, a `dynamic` class, or a field
    // whose type has none - has nothing to split into columns.
    return null;
  }
  const columns: SoAColumn[] = [];
  for (const field of instance.fields) {
    if (field.isBitField) {
      // A bit-field is not byte-addressable, and a column of them would have to
      // be a bit-vector rather than an array. Refused rather than guessed at.
      return null;
    }
    if (typeof field.key !== 'string') {
      // A PRIVATE field. It occupies its slot in the instance layout (README:
      // private fields participate exactly as public ones do), but an SoA reads
      // and writes each column BY NAME, and a private slot has no name to reach
      // it by - so a class carrying one has no column form. Refused rather than
      // split into columns one of which nothing could ever fill.
      return null;
    }
    columns.push({ key: field.key, type: field.type, layout: field.layout });
  }
  return columns;
}

/** Why SoAColumnsOf declines _element_, for the message that names it. */
export type SoAColumnsRefusal =
  | { readonly kind: 'not-value-class' }
  | { readonly kind: 'no-layout' }
  | { readonly kind: 'bit-field', readonly field: string }
  | { readonly kind: 'private-field' };

export function SoAColumnsRefusalOf(element: TypeRecord): SoAColumnsRefusal {
  if (element.Kind === 'primitive' || element.Kind === 'array') {
    return { kind: 'no-layout' };
  }
  if (element.Kind !== 'nominal' || !IsDeclaredValueClass(element)) {
    return { kind: 'not-value-class' };
  }
  const instance = (element.Constructor as { InstanceLayout?: ClassLayout | null } | undefined)?.InstanceLayout;
  if (!instance) {
    return { kind: 'no-layout' };
  }
  for (const field of instance.fields) {
    if (field.isBitField) {
      return typeof field.key === 'string' ? { kind: 'bit-field', field: field.key } : { kind: 'private-field' };
    }
    if (typeof field.key !== 'string') {
      return { kind: 'private-field' };
    }
  }
  return { kind: 'no-layout' };
}

/**
 * proposal-runtime-types #sec-threading-shared-modifier: whether a type admits the
 * `shared` modifier. The admitted set is the value types - the sized numerics,
 * `boolean`, the vectors, an enum, a value type class, a fixed-length array of one,
 * and `SoA.<T>` - which is very nearly "has a layout", the one difference being that
 * a GROWABLE `SoA.<T>` has no layout as a type (its instances have a byteLength and
 * the type does not) yet is still storage a program shares, and shares by column.
 *
 * A type with no layout is refused, and that refusal is the interesting one: a
 * `string`, an `any`, a `bigint`, an object, or a `[].<T>` is refused not because
 * sharing it is impossible but because it is ALREADY shared. There is one heap, so
 * the modifier would claim of an object type nothing that is not already true of
 * every object type.
 */
export function IsSharableValueType(t: TypeRecord): boolean {
  if (t.Kind === 'nominal' && t.LibraryName === 'SoA') {
    // Growable or fixed: a column set is shared storage either way. A `SoA.<T>`
    // whose element has no layout is still refused, by the columns check below.
    const element = t.Arguments[0];
    if (element === undefined || typeof element === 'number') {
      return false;
    }
    return SoAColumnsOf(element) !== null;
  }
  // "The admitted set is the value types". A field of a reference type has a layout, a pointer's
  // width, so the layout alone admitted `shared C` for a class held by reference - which is
  // shared already, there being one heap.
  return IsValueType(t) && LayoutOf(t) !== null;
}

type AliasCycle = { kind: 'inline', member: string } | { kind: 'unproductive' };

/** The alternatives of a union, with those of the unions in it. `never` has none. */
const alternativesOf = (t: TypeRecord, met: readonly TypeRecord[] = []): readonly TypeRecord[] => (
  t.Kind !== 'union' || met.includes(t) ? [t] : t.Members.flatMap((m) => alternativesOf(m, [...met, t])));

/**
 * #sec-type-alias-declarations. An object alias need never reach class layout.
 * Check its cycles here, including those reachable through signatures.
 * `crossed` is the depth of the last out-of-line position. Only a position
 * deeper than the record revisited lies on this cycle. The cycle must also
 * describe a member, element or signature beyond the original subject.
 *
 * A union is such a position where it leaves a choice: `null` in the place of
 * the member, or another member. It has no single layout then, so it is held by
 * reference (#table-layout-by-type), and `type E = { v: uint8 } | { l: E, r: E }`
 * has values. An index signature is one as well. An object holds as many of its
 * properties as it has, none among them.
 */
export function FirstInvalidAliasCycle(t: TypeRecord): AliasCycle | null {
  const walk = (
    record: TypeRecord,
    stack: readonly TypeRecord[],
    crossed: number,
    memberName: string,
  ): AliasCycle | null => {
    const revisited = stack.indexOf(record);
    if (revisited !== -1) {
      // A cycle of refinement bases alone supplies no representation to
      // lay out. Keep its original unproductive-alias diagnostic.
      const cycle = stack.slice(revisited);
      if (cycle.every((node) => node.Kind === 'parameterized')) return { kind: 'unproductive' };
      if (crossed <= revisited) return { kind: 'inline', member: memberName };
      // An enclosing member cannot make a nested `type U = U | null` productive.
      if (cycle.some((node) => node.Kind === 'function' || node.Kind === 'object'
          || node.Kind === 'array' || node.Kind === 'tuple')) return null;
      return { kind: 'unproductive' };
    }
    const within = [...stack, record];
    const here = within.length;
    switch (record.Kind) {
      case 'object': {
        for (const p of record.Properties) {
          const found = walk(p.type, within, crossed, typeof p.key === 'string' ? p.key : String(p.key));
          if (found !== null) {
            return found;
          }
        }
        for (const ix of record.IndexSignatures) {
          const found = walk(ix.Value, within, here, memberName);
          if (found !== null) {
            return found;
          }
        }
        const operations = [record.Call, ...(record.ConstructFamilies ?? [record.Construct])];
        for (const operation of operations) {
          if (!operation) continue;
          const found = walk(operation, within, crossed, memberName);
          if (found !== null) return found;
        }
        return null;
      }
      case 'parameterized':
        return walk(record.Base, within, crossed, memberName);
      case 'union':
      case 'intersection': {
        const [first, ...others] = record.Kind === 'union' ? alternativesOf(record) : [];
        const chooses = others.some((m) => !SameTypeStructural(m, first!));
        for (const m of record.Members) {
          const found = walk(m, within, chooses ? here : crossed, memberName);
          if (found !== null) {
            return found;
          }
        }
        return null;
      }
      case 'array':
        // A dynamic array holds its elements out of line; a fixed extent lays
        // them inline and so keeps the cycle inline with it.
        return walk(record.Element, within, record.Extent === 'dynamic' ? here : crossed, memberName);
      case 'tuple': {
        for (let i = 0; i < record.Elements.length; i += 1) {
          // A tuple position has no key, so it is named by its INDEX - but only
          // where no outer member has already named the path. `type T = [uint8,
          // T]` reported `contains itself through field ""`, which names
          // nothing; `{ a: [uint8, L] }` should still name `a`, since that is
          // the member a reader would go and change.
          const found = walk(record.Elements[i]!.Type, within, crossed, memberName === '' ? String(i) : memberName);
          if (found !== null) {
            return found;
          }
        }
        return null;
      }
      case 'reference':
      case 'shared':
        return walk(record.Target, within, here, memberName);
      case 'function': {
        // A callable stores no inline parameter or return payload. Descend
        // nevertheless: an independent invalid cycle inside a signature is
        // still invalid, even though reaching this callable crossed a reference.
        for (const signature of record.Signatures) {
          const types = [signature.ThisType, ...signature.Parameters.map((p) => p.Type), signature.Return];
          for (const type of types) {
            if (!type) continue;
            const found = walk(type, within, here, memberName);
            if (found !== null) return found;
          }
        }
        return null;
      }
      default:
        // Everything else is either a leaf or, like a nominal, a type whose own
        // declaration owns this rule (#sec-typed-classes) and which is not
        // descended into from here.
        return null;
    }
  };
  return walk(t, [], 0, '');
}

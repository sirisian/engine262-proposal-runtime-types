/**
 * proposal-runtime-types #sec-primitive-operator-blocks: binding a primitive
 * block's COMPONENT list against a receiver.
 *
 * The component list of `primitive vector<float32.<const D: Dimensions>, const
 * N: uint32>` is a specialization list over `vector`'s own parameters, the
 * lane type and the lane count, so it is matched by the specialization matcher
 * (specialization-patterns.mts) rather than by rules of its own: the run time,
 * at each dispatch, and the checker, for a result's type, call this one
 * function with their own resolution of a written type, and neither keeps a
 * copy of what a pattern means.
 *
 * The positions a component list may hold (the parser enforces them): `_`, a
 * capture, a fixed type, and an application of a primitive declaring no
 * parameters with one metadata capture, `float32.<const D: Dimensions>`,
 * whose `.<...>` is a metadata position, so the capture binds the portion of
 * the lane's metadata its written meta type claims.
 */

import type { ParseNode } from '../parser/ParseNode.mts';
import { MetadataPortion, MetaTypeForConstraint, MetadataOperandAdmits } from '../abstract-ops/runtime-types.mts';
import { skipDebugger } from '../evaluator.mts';
import { EnsureCompletion } from '../completion.mts';
import { metadataAsObjectRecord } from '../runtime-semantics/ApplyStringOrNumericBinaryOperator.mts';
import { Value } from '../value.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { MetadataEntries, MetadataStorageKey } from './metadata-keys.mts';
import { builtinTypeRecord, displayType, declarationParameterCount, makePrimitive, CanonicalWidthArgument, declaredDefaultOf, substituteTypeParameters, type TypeRecord, type MetadataRecord } from './records.mts';
import { SameType, IsAssignable, IsSubtype } from './relations.mts';
import { literalFitsNumericType } from './literal-fit.mts';
import {
  MatchSpecializationList, MatchSpecializationPattern, PrimitiveDeclaresParameters, PrimitiveParameterKinds, PrimitiveParameterDefault,
  SpecializationPatternsOf, SpecializationPatternError, ValidateSpecializationList, type PatternSlotParameter, type SpecializationMatchHost,
} from './specialization-patterns.mts';
import type { CallableGroupHost } from './specialization-selection.mts';
import { MetadataObjectFromType, packElementTypeOf, packElementAdmits, sameValuePackElement, valuePackDomains } from './runtime.mts';
import { CanonicalizeType } from './intern.mts';
import { assignTypeArguments, libraryTypeParameterNames, orderTypeArguments, typeArgumentNameOf } from './type-argument-order.mts';
import { intrinsicParameters } from './intrinsic-generics.mts';

type Argument = TypeRecord | number;

/** #sec-matchtypepattern. Resolve a slot in its constructor's parameter
 * order, including named arguments. Use the same domains in both phases. */
export function TypeSubjectPattern(pattern: ParseNode.MatchExtendsPattern, resolve: (n: ParseNode) => TypeRecord | null) {
  const host = CallableGroupHostFor(resolve, (a, b) => IsSubtype(a, b, []));
  const slots = new Map<ParseNode.CaptureBinding, PatternSlotParameter<Argument>>();
  const diagnostics = ValidateSpecializationList(pattern, host, undefined, (r) => displayType(r as TypeRecord),
    builtinTypeRecord('uint32', [])!, {
      isTypeDomain: (d) => typeof d === 'object' && d.Kind === 'primitive' && d.Name === 'type',
      onSlot: (capture, slot) => {
        slots.set(capture, slot);
      },
    });
  const domainOf = (capture: ParseNode.CaptureBinding) => {
    if (capture.TypeParameterDomain) return resolve(capture.TypeParameterDomain);
    const domain = slots.get(capture)?.Domain;
    return typeof domain === 'object' ? domain : makePrimitive('type');
  };
  return { host, slots, diagnostics, domainOf };
}

const unknownMetadata = new WeakSet<object>();
export function IsUnknownMetadataCapture(value: Argument): boolean {
  return typeof value === 'object' && unknownMetadata.has(value);
}
function UnknownMetadataCapture(): TypeRecord {
  const record = { Kind: 'object', Properties: [], IndexSignatures: [] } as TypeRecord;
  unknownMetadata.add(record);
  return record;
}

/**
 * The bindings of _list_'s captures for a receiver of the primitive _name_
 * whose arguments are _args_, or *null* where the list does not match it.
 * _resolve_ is the caller's resolution of a written type: the checker's, or
 * the run time's table resolved when the block was evaluated.
 */
export function MatchComponentList(
  list: ParseNode.TypeParameters,
  name: string,
  args: readonly Argument[],
  resolve: (node: ParseNode) => TypeRecord | null,
): Map<string, TypeRecord> | null {
  const raw = MatchComponentListRaw(list, name, args, resolve);
  if (!raw) {
    return null;
  }
  const bindings = new Map<string, TypeRecord>();
  for (const [capture, value] of raw) {
    // A value component, the lane count, binds as the literal a written value
    // argument resolves to, as a width does.
    bindings.set(capture, typeof value === 'number'
      ? { Kind: 'literal', Value: Value(value), Base: makePrimitive('number') } as unknown as TypeRecord
      : value);
  }
  return bindings;
}

/** MatchComponentList's bindings as the matcher produced them: a value component as its number. */
export function MatchComponentListRaw(
  list: ParseNode.TypeParameters,
  name: string,
  args: readonly Argument[],
  resolve: (node: ParseNode) => TypeRecord | null,
): Map<string, Argument> | null {
  const primary: PatternSlotParameter<Argument>[] = PrimitiveParameterKinds(name).map((_kind, i) => ({
    Name: `#${i}`, Variadic: false, HasDefault: false,
  }));
  // Omitted primitive arguments still have their declared defaults, notably
  // rational's width. The component matcher sees the same arguments as the
  // direct component-binding path.
  const subjects = [...args];
  for (let i = subjects.length; i < primary.length; i += 1) {
    const fallback = PrimitiveParameterDefault(name, i);
    if (fallback === undefined) break;
    subjects.push(fallback);
  }
  let matched;
  try {
    matched = MatchSpecializationList(list, primary, subjects, componentHost(resolve));
  } catch {
    return null;
  }
  if (matched === 'no-match') {
    return null;
  }
  return new Map(matched.map((b) => [b.Capture.Name, b.Value]));
}

/**
 * Whether the operand annotation of a block definition, `vector.<float32.<D>,
 * N>`, admits _right_, with the block's component captures bound as
 * _bindings_: the annotation is matched as a pattern whose capture uses are
 * references, so a metadata capture compares metadata and a count compares
 * the count.
 */
export function ComponentOperandAdmits(
  operand: ParseNode,
  captures: readonly ParseNode.CaptureBinding[],
  bindings: ReadonlyMap<string, Argument>,
  right: TypeRecord,
  resolve: (node: ParseNode) => TypeRecord | null,
): boolean {
  return MatchComponentOperand(operand, captures, bindings, right, resolve) !== null;
}

/**
 * ComponentOperandAdmits with the bindings it produced: the seeded captures,
 * and any the operand binds on first use - an operator's own metadata
 * parameter, `Y` of `operator *.<Y: Dim>(rhs: float32.<Y>)`, binds the
 * right operand's portion for Y's meta type - or *null* where it does not
 * admit _right_.
 */
export function MatchComponentOperand(
  operand: ParseNode,
  captures: readonly (ParseNode.CaptureBinding | ParseNode.TypeParameter)[],
  bindings: ReadonlyMap<string, Argument>,
  right: TypeRecord,
  resolve: (node: ParseNode) => TypeRecord | null,
  unknownSubjects: ReadonlySet<TypeRecord> = new Set(),
): Map<string, Argument> | null {
  let matched;
  try {
    // Bind fresh operand captures structurally, then judge the original seeded
    // metadata requirements by admission. Repeated structural patterns elsewhere
    // continue to use equality.
    const structural = new Map([...bindings].filter(([, v]) => typeof v === 'number' || v.Kind !== 'object'));
    matched = MatchSpecializationPattern(operand, captures as readonly ParseNode.CaptureBinding[], right, componentHost(resolve, unknownSubjects), 'specialization', structural);
  } catch {
    return null;
  }
  if (matched === 'no-match') {
    const expected = InstantiateComponentType(operand, bindings, resolve);
    if (!expected || typeof expected !== 'object') return null;
    const admitted = EnsureCompletion(skipDebugger(MetadataOperandAdmits(right, expected)));
    return admitted.Type === 'normal' && admitted.Value ? new Map(bindings) : null;
  }
  const out = new Map(bindings);
  for (const b of matched) if (!out.has(b.Capture.Name)) out.set(b.Capture.Name, b.Value);
  const expected = InstantiateComponentType(operand, out, resolve);
  if (expected && typeof expected === 'object' && !unknownSubjects.has(right)
      && ![...out.values()].some(IsUnknownMetadataCapture)) {
    const verdict = EnsureCompletion(skipDebugger(MetadataOperandAdmits(right, expected)));
    // Before declarations are evaluated the metadata judgment is unresolved.
    const registered = expected.Kind !== 'parameterized' || captures.some((c) => {
      const domain = c.TypeParameterDomain && resolve(c.TypeParameterDomain as ParseNode); return domain && MetaTypeForConstraint(domain) !== undefined;
    });
    if (registered && (verdict.Type !== 'normal' || !verdict.Value)) return null;
  }
  return out;
}

/**
 * The type a block definition's annotation denotes with the block's component
 * captures substituted: `vector.<float32.<D>, N>` with D the lanes' metadata
 * and N the count. The checker's own resolution keeps a capture as a
 * constrained parameter, which drops a metadata argument (`float32.<D>` reads
 * as `float32`) and leaves a count opaque, so the annotation is instantiated
 * here from the bindings; anything else is left to _resolve_.
 */
export function InstantiateComponentType(
  node: ParseNode,
  bindings: ReadonlyMap<string, Argument>,
  resolve: (node: ParseNode) => TypeRecord | null,
): Argument | null {
  // The two-list form, `complex.<E>.<T>`: a parameterized primitive's component
  // list and then its metadata list. The base instantiates as any application
  // does; the one metadata argument, an object record, becomes the metadata -
  // as a parameterless primitive's single list does below.
  if (node.type === 'ParameterizedType') {
    const written = node as unknown as { BaseType?: ParseNode, TypeArguments?: { TypeArgumentList?: readonly unknown[] } };
    const items = (written.TypeArguments?.TypeArgumentList ?? []) as readonly ParseNode[];
    if (written.BaseType && items.length === 1) {
      const base = InstantiateComponentType(written.BaseType, bindings, resolve);
      const metadata = InstantiateComponentType(items[0], bindings, resolve);
      if (base !== null && typeof base === 'object' && metadata !== null && typeof metadata === 'object' && metadata.Kind === 'object') {
        if (IsUnknownMetadataCapture(metadata)) return base;
        const projected = EnsureCompletion(MetadataObjectFromType(metadata, base));
        return projected.Type === 'normal' ? { Kind: 'parameterized', Base: base, Metadata: projected.Value } as TypeRecord : null;
      }
    }
    return resolve(node);
  }
  if (node.type === 'TypeReference' && node.TypeArguments) {
    const family = resolve(node.TypeName as unknown as ParseNode);
    if (family?.Kind === 'nominal') {
      const parameters = (family.Declaration as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters?.TypeParameterList;
      const intrinsic = family.LibraryName ? intrinsicParameters(family.LibraryName) : undefined;
      const names = parameters?.map((p) => p.BindingIdentifier.name)
        ?? (family.LibraryName ? libraryTypeParameterNames(family.LibraryName) : null);
      if (names) {
        const written = node.TypeArguments.TypeArgumentList;
        const ordered = orderTypeArguments(names, written, written.map(typeArgumentNameOf));
        if (!ordered.ok) return null;
        const frame = new Map(bindings);
        const arguments_: Argument[] = [];
        for (let i = 0; i < names.length; i += 1) {
          const argument = ordered.ordered[i] ?? parameters?.[i]?.TypeParameterDefault;
          const value = argument ? InstantiateComponentType(argument as ParseNode, frame, resolve) : intrinsic?.[i]?.Default;
          if (value === null || value === undefined) return null;
          arguments_.push(value);
          frame.set(names[i], value);
        }
        const substitutions = new Map([...frame].map(([name, value]) => [name, typeof value === 'number'
          ? { Kind: 'literal', Value: Value(value), Base: makePrimitive('number') } as TypeRecord : value]));
        return { ...family, Arguments: arguments_,
          Structure: family.Structure ? substituteTypeParameters(family.Structure, substitutions) ?? undefined : undefined };
      }
    }
  }
  if (node.type === 'TypeReference' && node.TypeName.MemberNames.length === 0) {
    const name = node.TypeName.IdentifierReference.name;
    if (!node.TypeArguments && bindings.has(name)) {
      return bindings.get(name)!;
    }
    if (node.TypeArguments) {
      const args = (node.TypeArguments.TypeArgumentList as unknown as ParseNode[]).map((a) => InstantiateComponentType(a, bindings, resolve));
      if (args.every((a) => a !== null)) {
        if (PrimitiveDeclaresParameters(name)) {
          const type = builtinTypeRecord(name, args as (TypeRecord | number)[]);
          return type ? CanonicalizeType(type) : resolve(node);
        }
        const base = builtinTypeRecord(name, []);
        const metadata = args[0];
        if (base && args.length === 1 && typeof metadata === 'object' && metadata.Kind === 'object') {
          if (IsUnknownMetadataCapture(metadata)) return base;
          const projected = EnsureCompletion(MetadataObjectFromType(metadata, base));
          return projected.Type === 'normal' ? { Kind: 'parameterized', Base: base, Metadata: projected.Value } as TypeRecord : null;
        }
      }
    }
  }
  return resolve(node);
}

/** Describe an omitted selector slot using the primary's own default and the
 * actual arguments preceding it. The checker retains the declaration-scoped
 * description even when the part or consumer comes from another source. */
export function SelectorDefaultOf(parameters: readonly ParseNode.TypeParameter[], index: number,
  args: readonly (Argument | undefined)[], resolve: (node: ParseNode) => TypeRecord | null): TypeRecord | undefined {
  const source = parameters[index]?.TypeParameterDefault;
  if (!source) return undefined;
  const frame = new Map<string, TypeRecord>();
  for (let i = 0; i < index && i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;
    frame.set(parameters[i].BindingIdentifier.name, typeof arg === 'number'
      ? { Kind: 'literal', Value: Value(arg), Base: makePrimitive('number') } : arg);
  }
  const known = declaredDefaultOf(source) ?? resolve(source);
  if (!known) return undefined;
  return substituteTypeParameters(known, frame) ?? undefined;
}

/** The part of _metadata_ whose keys _shape_, an object type, declares; all of it where the shape is not an object type. */
function PortionByShape(metadata: MetadataRecord, shape: TypeRecord | null): MetadataRecord {
  const properties = (shape as { Kind?: string, Properties?: readonly { key?: unknown }[] } | null)?.Properties;
  if (!shape || shape.Kind !== 'object' || !properties) {
    return metadata;
  }
  const keys = new Set(shape.Properties.map((p) => MetadataStorageKey(p.key)));
  const out: Record<string | symbol, unknown> = Object.create(null);
  for (const [k, v] of MetadataEntries(metadata)) {
    if (keys.has(k)) out[k] = v;
  }
  return out as MetadataRecord;
}

/**
 * The bindings of a primitive block's METADATA captures, `X` of `primitive
 * float32<const X: D>`, for a receiver of type _receiver_: each the portion of
 * the receiver's metadata its written meta type claims, as dispatch binds it;
 * including the default where the receiver carries no metadata of that type.
 */
export function BindMetadataCaptures(
  captures: readonly ParseNode.CaptureBinding[],
  receiver: TypeRecord,
  resolve: (node: ParseNode) => TypeRecord | null,
  unknownSubjects: ReadonlySet<TypeRecord> = new Set(),
): Map<string, Argument> | null {
  const host = componentHost(resolve, unknownSubjects);
  const out = new Map<string, Argument>();
  for (const c of captures) {
    if (!c.TypeParameterDomain) continue;
    const value = host.metadataOf(receiver, c.TypeParameterDomain);
    if (value === null) return null;
    out.set(c.BindingIdentifier.name, value);
  }
  return out;
}

/**
 * A primitive's own parameters as pattern slots. A VALUE slot - a width of
 * `int`, `uint`, or `rational`, or `vector`'s lane count - has the domain
 * `uint32`: the spec states each as a positive integer, its range (1 to 2**16
 * for a width) being a bound apart from its type, as a const generic's type is
 * one integer type in Rust. A written capture domain is compared against it
 * (#sec-collectcaptures).
 */
export function PrimitiveSlotParameters(name: string): PatternSlotParameter<Argument>[] {
  // The spec's own parameter names: `vector.<T, N>`, `int.<N>`, `complex.<E>`.
  const names = name === 'vector' ? ['T', 'N'] : name === 'complex' ? ['E'] : ['N'];
  return PrimitiveParameterKinds(name).map((kind, i) => ({
    Name: names[i] ?? `#${i}`, Variadic: false, HasDefault: false,
    ...(kind === 'value' ? { Domain: builtinTypeRecord('uint32', []) as TypeRecord } : {}),
  }));
}

function componentHost(resolve: (node: ParseNode) => TypeRecord | null, unknownSubjects: ReadonlySet<TypeRecord> = new Set()): SpecializationMatchHost<Argument> {
  const same = (a: Argument, b: Argument) => (typeof a === 'number' || typeof b === 'number'
    ? CanonicalWidthArgument(a) === CanonicalWidthArgument(b) : SameType(a, b));
  return {
    resolveFixed: (node) => {
      // An array's EXTENT - `[4]` - is parsed as an expression, a
      // NumericLiteral, and the host's extent is a number, so it compares as
      // one. Only the extent: a top-level value entry (`f<4, 4>`) is a
      // LiteralType and keeps resolving to its literal type, the
      // representation value arguments have here.
      const literal = node as unknown as { type?: string, value?: unknown };
      if (literal.type === 'NumericLiteral' && typeof literal.value === 'number') {
        return literal.value as Argument;
      }
      const record = resolve(node);
      if (!record) {
        // Source resolution can fail while the checker is selecting a case.
        // Keep that failure in its diagnostic path, rather than escaping as
        // a host exception or treating an invalid pattern as a non-match.
        throw new SpecializationPatternError('unresolved-fixed', `the fixed pattern type \`${node.sourceText}\` could not be resolved`, node);
      }
      return record;
    },
    sameArgument: same,
    sameValuePackElement: (a, b) => typeof a === 'number' || typeof b === 'number' ? same(a, b) : sameValuePackElement(a, b),
    structuralMatch: same,
    // A primitive that declares no parameters takes its `.<...>` as METADATA:
    // one metadata parameter, whose argument is the parameterized type itself.
    constructorOf: (typeName, sample) => {
      const inner = typeName.IdentifierReference.name;
      // #sec-matchspecializationpattern: a nominal application exposes the
      // receiving declaration's parameters, with identity resolved lexically.
      // During ordering, an already matched default supplies the components of
      // its result, without repeating a computation to inspect a fixed leaf.
      const sampled = typeof sample === 'object' && sample.Kind === 'nominal' ? sample : null;
      const binding = sampled && ResolveBindingDeclaration(typeName, inner);
      const nominal = resolve(typeName as unknown as ParseNode)
        ?? (sampled && (!binding || binding.node === sampled.Declaration || binding.kind === 'import') ? sampled : null);
      if (nominal?.Kind === 'nominal') {
        const declared = (nominal.Declaration as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters?.TypeParameterList;
        const intrinsic = nominal.LibraryName ? intrinsicParameters(nominal.LibraryName) : undefined;
        const names = declared?.map((p) => p.BindingIdentifier.name)
          ?? (nominal.LibraryName ? libraryTypeParameterNames(nominal.LibraryName) : null);
        if (names?.length) {
          return {
            Name: inner,
            Parameters: names.map((Name, i) => ({
              Name, Variadic: !!declared?.[i]?.IsVariadic,
              HasDefault: !!declared?.[i]?.TypeParameterDefault || intrinsic?.[i]?.Default !== undefined,
              Arity: declared?.[i]?.Arity ?? 0,
              Domain: declared?.[i]?.TypeParameterDomain
                ? resolve(declared[i].TypeParameterDomain as ParseNode) ?? undefined
                : makePrimitive(intrinsic?.[i]?.Domain === 'bound' ? 'uint32' : 'type'),
            })),
            argumentsOf: (subject: Argument) => typeof subject === 'object' && subject.Kind === 'nominal'
              && subject.Declaration === nominal.Declaration && subject.LibraryName === nominal.LibraryName
              ? subject.Arguments.map((a, i) => declared?.[i]?.IsValueParameter || intrinsic?.[i]?.Domain === 'bound'
                ? CanonicalWidthArgument(a) : a) : null,
            defaultOf: (i: number, args: readonly Argument[]) => {
              const written = declared?.[i]?.TypeParameterDefault;
              return written ? InstantiateComponentType(written as ParseNode,
                new Map(names.slice(0, i).map((name, j) => [name, args[j]])), resolve) ?? undefined : intrinsic?.[i]?.Default;
            },
          };
        }
      }
      if (typeName.MemberNames.length !== 0) return null;
      // A primitive that declares parameters - `vector` - exposes them.
      if (PrimitiveDeclaresParameters(inner)) {
        return {
          Name: inner,
          Parameters: PrimitiveSlotParameters(inner),
          argumentsOf: (subject) => (typeof subject === 'object' && subject.Kind === 'primitive' && subject.Name === inner ? subject.Arguments ?? [] : null),
          defaultOf: (q) => PrimitiveParameterDefault(inner, q),
        };
      }
      const base = builtinTypeRecord(inner, []);
      if (!base) {
        return null;
      }
      return {
        Name: inner,
        Parameters: [{ Name: 'metadata', Variadic: false, HasDefault: false, Metadata: true }],
        argumentsOf: (subject) => (typeof subject === 'object'
          && SameType(subject.Kind === 'parameterized' ? subject.Base : subject, base) ? [subject] : null),
        defaultOf: () => undefined,
      };
    },
    // An array exposes its parts to a pattern: its element, and its extent -
    // `'dynamic'`, a number (a value argument, which `[const N]` binds and
    // `[4]` compares), or a record where the extent is still a parameter
    // (`[N]` in a generic body), which the checker's callers treat as open.
    // This returned null, so no array pattern ever matched: `[].<const E>`,
    // `[const N].<E>` and `[4].<const E>` fell through for every kind of case.
    arrayOf: (subject: Argument) => {
      const t = subject as TypeRecord | number;
      if (typeof t !== 'object' || t === null || t.Kind !== 'array') {
        return null;
      }
      const array = t as { Extent: number | 'dynamic' | TypeRecord, Element: TypeRecord };
      return { Extent: array.Extent as Argument | 'dynamic', Element: array.Element as Argument };
    },
    // A pack's binding - the tuple of its run - is the
    // sequence of its element types; any other subject has none.
    sequenceOf: (subject: Argument) => {
      const t = subject as { Kind?: string, Elements?: readonly { Type: TypeRecord, Rest?: boolean }[] } | number;
      return typeof t === 'object' && t?.Kind === 'tuple' && t.Elements && !t.Elements.some((e) => e.Rest)
        ? t.Elements.map((e) => e.Type as Argument)
        : null;
    },
    // What a `...` capture binds: the tuple of the elements its run covers.
    makeSequence: (elements: readonly Argument[]) => ({
      Kind: 'tuple',
      Elements: elements.map((e) => ({ Type: e as TypeRecord, Rest: false, Initial: 'none' as const })),
    } as unknown as Argument),
    metadataOf: (subject, meta) => {
      if (typeof subject !== 'object') {
        return null;
      }
      const domain = resolve(meta as unknown as ParseNode);
      if (unknownSubjects.has(subject) && (subject.Kind !== 'parameterized' || domain?.Kind !== 'object' || !domain.Properties.some((p) => Object.hasOwn(subject.Metadata, MetadataStorageKey(p.key))))) return UnknownMetadataCapture();
      const base = subject.Kind === 'parameterized' ? subject.Base : subject;
      const metaType = domain ? MetaTypeForConstraint(domain, base) : undefined;
      // Before the meta type is registered - statically, where the checker
      // resolves a result's type ahead of evaluation - the capture binds the
      // lane's whole metadata, which is its meta type's portion wherever one
      // meta type governs the lane (as the scalar result's checking assumes).
      if (metaType !== undefined) {
        return metadataAsObjectRecord(MetadataPortion(subject.Kind === 'parameterized' ? subject.Metadata : null as unknown as MetadataRecord, metaType, base), domain ?? undefined);
      }
      // Before the meta type is registered - statically - its portion is the
      // metadata's keys that its written shape declares: a portion by the
      // domain's own properties, as the run time's portion is by the keys the
      // meta type claims.
      return subject.Kind === 'parameterized' ? metadataAsObjectRecord(PortionByShape(subject.Metadata, domain), domain ?? undefined) : UnknownMetadataCapture();
    },
    // A FORWARD computation: the pattern's type with the captures substituted,
    // which the matcher compares with the subject. This always threw, and the
    // throw was caught as a refusal - so a pattern the matcher cannot take
    // apart, the two-list `complex.<E>.<T>` among them, admitted nothing, and a
    // block over `complex<const E><const T: P>` never applied, even to a
    // receiver carrying the metadata it names. Where the type cannot be built
    // from the bindings there is still no computation.
    evaluate: (node, env) => {
      const instantiated = InstantiateComponentType(node, env, resolve);
      if (instantiated === null) {
        throw new Error('a component pattern has no forward computation');
      }
      return instantiated;
    },
    satisfiesBound: () => true,
  };
}

/** The type nodes of a component list the matcher may resolve: its fixed entries and its captures' domains. */
export function ComponentListTypeNodes(list: ParseNode.TypeParameters): ParseNode[] {
  const nodes: ParseNode[] = [];
  for (const entry of list.SpecializationEntryList ?? []) {
    const pattern = entry.Pattern as unknown as ParseNode;
    const captures = (list.Captures ?? []).filter((c) => contains(pattern, c));
    if (captures.length === 0 && !(pattern.type === 'TypeReference' && pattern.TypeName.IdentifierReference.name === '_')) {
      nodes.push(pattern);
    }
  }
  for (const c of list.Captures ?? []) {
    if (c.TypeParameterDomain) {
      nodes.push(c.TypeParameterDomain as unknown as ParseNode);
    }
  }
  return nodes;
}

function contains(root: unknown, target: object): boolean {
  if (root === target) {
    return true;
  }
  if (!root || typeof root !== 'object') {
    return false;
  }
  if (Array.isArray(root)) {
    return root.some((r) => contains(r, target));
  }
  return Object.entries(root).some(([k, v]) => k !== 'parent' && k !== 'location' && contains(v, target));
}

/**
 * The maximal subtrees of the type node _node_ that name none of _names_ - the
 * fixed parts of an operand annotation, which the run time resolves once so the
 * synchronous matcher can read them.
 */
export function FixedTypeSubtrees(node: ParseNode, names: ReadonlySet<string>): ParseNode[] {
  const mentions = (n: unknown): boolean => {
    if (!n || typeof n !== 'object') return false;
    if (Array.isArray(n)) return n.some(mentions);
    const v = n as { type?: string, name?: string };
    // A capture's BINDING is a pattern part as much as a reference to it is,
    // as the matcher's hasPatternPart says; otherwise `[].<const E>` read as
    // fixed and its fixed leaves were never collected.
    if (v.type === 'TypeReference') {
      const ref = n as ParseNode.TypeReference;
      if (!ref.TypeArguments && !ref.TypeName.MemberNames.length && ref.TypeName.IdentifierReference.name === '_') return true;
    }
    if (v.type === 'CaptureBinding') return true;
    if (v.type === 'IdentifierReference' && typeof v.name === 'string' && names.has(v.name)) return true;
    return Object.entries(v).some(([k, x]) => k !== 'parent' && k !== 'location' && mentions(x));
  };
  const out: ParseNode[] = [];
  const visit = (n: ParseNode): void => {
    if (!mentions(n)) {
      out.push(n);
      return;
    }
    if (n.type === 'TypeReference' && n.TypeArguments) {
      out.push(n.TypeName as unknown as ParseNode);
      (n.TypeArguments.TypeArgumentList as unknown as ParseNode[]).forEach(visit);
    }
    // The structural patterns the matcher descends into, so each FIXED leaf
    // within them - an array's extent `4` or element, a tuple's `string` - is
    // resolved before matching reads it. Before, only an application's
    // arguments were descended, and matching `[4].<const E>` or
    // `[const E, string]` asked for a leaf no one had resolved.
    if (n.type === 'ArrayType') {
      const array = n as unknown as { ArrayExtent?: ParseNode | null, TypeArguments?: { TypeArgumentList: readonly ParseNode[] } | null };
      if (array.ArrayExtent) visit(array.ArrayExtent);
      array.TypeArguments?.TypeArgumentList.forEach(visit);
    }
    if (n.type === 'TupleType') {
      (n as unknown as { TupleElementList: readonly { Type: ParseNode }[] }).TupleElementList.forEach((e) => visit(e.Type));
    }
  };
  visit(node);
  return out;
}

// #sec-bindtypearguments. Resolve a case's fixed numeric literals in
// the same domain as the corresponding admitted arguments. Only direct
// value slots participate. Nested patterns and packs have their own rules.
export function FixedValuePatternResolver(parameters: readonly ParseNode.TypeParameter[], lists: readonly ParseNode.TypeParameters[],
  resolve: (node: ParseNode) => TypeRecord | null, admit?: (parameter: ParseNode.TypeParameter, pattern: TypeRecord) => TypeRecord) {
  if (!admit || !parameters.some((p) => p.IsValueParameter && !p.IsVariadic)) return resolve;
  const slots = parameters.map((p) => ({ Name: p.BindingIdentifier.name, Variadic: !!p.IsVariadic, HasDefault: !!p.TypeParameterDefault }));
  const fixed = new Map<ParseNode, ParseNode.TypeParameter>();
  for (const list of lists) {
    const patterns = SpecializationPatternsOf(list);
    const assigned = assignTypeArguments(slots, patterns, patterns.map(() => undefined), () => true);
    if (assigned.ok) parameters.forEach((p, i) => {
      if (p.IsValueParameter && !p.IsVariadic) for (const pattern of assigned.runs[i]) {
        if (pattern.type === 'LiteralType') fixed.set(pattern, p);
      }
    });
  }
  if (!fixed.size) return resolve;
  return (node: ParseNode): TypeRecord | null => {
    const written = resolve(node);
    const parameter = fixed.get(node);
    return written && parameter ? admit(parameter, written) : written;
  };
}

/**
 * #sec-callable-overload-contracts: the host the checker's callable group analysis
 * (`AnalyzeCallableGroup`) runs over. It matches and orders patterns as the
 * component host does, and judges whether an owner's slot admits a case's
 * entry: a type slot admits a type (within its `extends` bound), and a value
 * slot a literal of its domain.
 */
export function CallableGroupHostFor(
  resolve: (node: ParseNode) => TypeRecord | null,
  isSubtype: (sub: TypeRecord, sup: TypeRecord) => boolean,
): CallableGroupHost<Argument> {
  const base = componentHost(resolve);
  const slotOf = (parameter: unknown) => parameter as { Kind?: 'type' | 'value', Binder?: ParseNode.TypeParameter };
  return {
    ...base,
    boundIncludes: (wide, narrow) => {
      const w = resolve(wide as unknown as ParseNode);
      const n = resolve(narrow as unknown as ParseNode);
      return !!w && !!n && isSubtype(n, w);
    },
    // A capture's `extends` bound, over the captures bound so far: the argument
    // it binds must be a subtype of it. The component host's stub admitted
    // every argument, so a case over `const T: type extends [].<any>` was
    // selected for `string` - by functions and classes alike. A value capture
    // takes a domain, not a bound; a bound not yet computable cannot refuse.
    satisfiesBound: (value, bound, env) => {
      if (typeof value !== 'object' || value === null) return true;
      const record = env.size > 0
        ? InstantiateComponentType(bound as unknown as ParseNode, env as never, resolve)
        : resolve(bound as unknown as ParseNode);
      return !record || isSubtype(value as TypeRecord, record as TypeRecord);
    },
    admits: (entry, parameter) => {
      const slot = slotOf(parameter);
      const resolved = resolve(entry);
      if (!resolved) {
        return false;
      }
      if (slot.Kind === 'value') {
        const domain = slot.Binder?.TypeParameterDomain ?? slot.Binder?.TypeParameterConstraint;
        const domainRecord = domain ? resolve(domain as unknown as ParseNode) : null;
        if (parameter.Variadic && domainRecord) {
          const element = packElementTypeOf(domainRecord);
          if (element) return resolved.Kind === 'literal' && packElementAdmits(resolved, element);
        }
        return resolved.Kind === 'literal' && (!domainRecord || isSubtype(resolved, domainRecord) || literalFitsNumericType(resolved, domainRecord));
      }
      const bound = slot.Binder?.TypeParameterConstraint;
      if (bound && slot.Binder?.TypeParameterDomain) {
        const boundRecord = resolve(bound as unknown as ParseNode);
        return !boundRecord || isSubtype(resolved, boundRecord);
      }
      return true;
    },
    admitsValuePackRun: (entries, parameter) => {
      const domain = slotOf(parameter).Binder?.TypeParameterDomain;
      const bound = domain && resolve(domain);
      if (!bound || (bound.Kind !== 'array' && bound.Kind !== 'tuple')) return true;
      const fixed = entries.map((e) => resolve(e));
      return fixed.some((v) => !v || v.Kind !== 'literal') || valuePackDomains(fixed as TypeRecord[], bound) !== null;
    },
    admitsStructure: (_entry, parameter) => slotOf(parameter).Kind !== 'value',
  };
}

/** The outcome of matching a standalone case's list against explicit arguments. */
export type StandaloneMatch =
  | { readonly Kind: 'match', readonly Bindings: readonly { readonly Name: string, readonly Value: TypeRecord }[] }
  | { readonly Kind: 'no-match' }
  | { readonly Kind: 'bound', readonly Message: string };

/**
 * #sec-matching-specialization-lists: a STANDALONE case's list against a direct
 * explicit application's arguments, position by position, for the checker and
 * the run time alike.
 *
 * A pattern-only list matches as any specialization list does. A MIXED list -
 * `write<string, LengthType: type extends uint = uint16>` - declares an
 * overload of its own (the phase-3 matcher refuses it by contract): its
 * selectors match through the matcher, over a view of just their entries, so
 * a nested capture still binds; its binders bind their positions as a generic
 * function's parameters do, a missing argument taking the binder's default.
 * An argument outside a binder's bound or value domain is an error at that
 * application, not a fallback.
 */
export function MatchStandaloneCase(
  list: ParseNode.TypeParameters,
  // A hole is a position a named call left open.
  args: readonly (TypeRecord | undefined)[],
  resolve: (node: ParseNode) => TypeRecord | null,
  isSubtype: (sub: TypeRecord, sup: TypeRecord) => boolean,
  describe: (t: TypeRecord) => string,
): StandaloneMatch {
  const host = CallableGroupHostFor(resolve, isSubtype);
  const toBindings = (matched: readonly { Capture: { Name: string }, Value: Argument }[]) => matched.map((b) => ({
    Name: b.Capture.Name,
    Value: typeof b.Value === 'number'
      ? { Kind: 'literal', Value: Value(b.Value), Base: makePrimitive('number') } as unknown as TypeRecord
      : b.Value,
  }));
  if (list.ListKind === 'specialization') {
    // A standalone list with a spread entry - `<const T, ...const Rest>` with
    // no owner in reach, as a method group's bodyless owner is at run time -
    // takes the call's arguments as ONE variadic run: its patterns matched as a
    // sequence, the spread binding the tuple of the elements it covers, as a
    // class's variadic parameter is matched (#sec-variadic-parameters).
    const patterns = SpecializationPatternsOf(list);
    const spread = patterns.some((e) => (e as { IsSpread?: boolean }).IsSpread === true
      || ((e as { type?: string }).type === 'CaptureBinding' && (e as { IsVariadic?: boolean }).IsVariadic === true));
    if (args.some((a) => a === undefined)) return { Kind: 'no-match' };
    const positions = spread
      ? [{ Name: '#pack', Variadic: true, HasDefault: false }]
      : patterns.map((_e, i) => ({ Name: `#${i}`, Variadic: false, HasDefault: false }));
    const subjects = spread
      ? [{ Kind: 'tuple', Elements: (args as TypeRecord[]).map((t) => ({ Type: t, Rest: false, Initial: 'none' as const })) } as unknown as Argument]
      : args as Argument[];
    const matched = MatchSpecializationList(list, positions, subjects, host);
    if (matched === 'no-match') return { Kind: 'no-match' };
    const bindings = toBindings(matched);
    const byName = new Map(bindings.map((b) => [b.Name, b.Value]));
    for (const pattern of patterns) {
      if (pattern.type !== 'CaptureBinding' || !pattern.TypeParameterDomain) continue;
      const domain = resolve(pattern.TypeParameterDomain);
      const bound = byName.get(pattern.BindingIdentifier.name)!;
      const elements = pattern.IsVariadic && bound.Kind === 'tuple' ? bound.Elements.map((e) => e.Type) : [bound];
      if (pattern.Arity && elements.some((value) => value.Kind !== 'parameter' && declarationParameterCount(value) !== pattern.Arity)) {
        return { Kind: 'no-match' };
      }
      if (!domain || (domain.Kind === 'primitive' && domain.Name === 'type')) continue;
      if (elements.some((value) => (value.Kind !== 'literal' && value.Kind !== 'object' && value.Kind !== 'tuple')
          || (!IsAssignable(value, domain) && !literalFitsNumericType(value, domain)))) {
        return { Kind: 'no-match' };
      }
    }
    return { Kind: 'match', Bindings: bindings };
  }
  const kinds = (list as { EntryKinds?: readonly ('argument' | 'parameter')[] }).EntryKinds ?? [];
  if (args.length > kinds.length) return { Kind: 'no-match' };
  const selectorArgs: TypeRecord[] = [];
  const bindings: { Name: string, Value: TypeRecord }[] = [];
  let binderIndex = 0;
  for (let i = 0; i < kinds.length; i += 1) {
    if (kinds[i] === 'argument') {
      // A selector is positional: a hole there does not match.
      if (i >= args.length || args[i] === undefined) return { Kind: 'no-match' };
      selectorArgs.push(args[i]!);
      continue;
    }
    const binder = (list.TypeParameterList ?? [])[binderIndex];
    binderIndex += 1;
    if (!binder) return { Kind: 'no-match' };
    // A written domain, bound, or default this host cannot resolve - a bare
    // family such as `uint` - is refused, never skipped.
    for (const node of [binder.TypeParameterDomain, binder.TypeParameterConstraint, binder.TypeParameterDefault]) {
      const text = (node as { sourceText?: string } | null | undefined)?.sourceText;
      if (node && text !== 'type' && !resolve(node as unknown as ParseNode)) {
        return { Kind: 'bound', Message: `\`${text}\` in \`${binder.BindingIdentifier.name}\` is not supported yet` };
      }
    }
    const written = binder.TypeParameterDefault ? resolve(binder.TypeParameterDefault as unknown as ParseNode) : null;
    const arg = args[i] ?? written;
    if (!arg) return { Kind: 'no-match' };
    const name = binder.BindingIdentifier.name;
    if (binder.IsValueParameter) {
      const domainNode = binder.TypeParameterDomain ?? binder.TypeParameterConstraint;
      const domain = domainNode ? resolve(domainNode as unknown as ParseNode) : null;
      // A value binder's domain admits a literal that FITS it, as the ordinary
      // binding of `f<N: uint32>` admits `f.<1024>` and refuses `f.<-1>`: a
      // numeric literal is not a subtype of `uint32`.
      if (domain && !IsAssignable(arg, domain) && !literalFitsNumericType(arg, domain)) {
        return { Kind: 'bound', Message: `${describe(arg)} is not in the domain \`${(domainNode as { sourceText?: string }).sourceText}\` of \`${name}\`` };
      }
    } else if (binder.TypeParameterDomain && binder.TypeParameterConstraint) {
      const bound = resolve(binder.TypeParameterConstraint as unknown as ParseNode);
      if (bound && !isSubtype(arg, bound)) {
        return { Kind: 'bound', Message: `${describe(arg)} does not satisfy the bound \`${(binder.TypeParameterConstraint as { sourceText?: string }).sourceText}\` of \`${name}\`` };
      }
    }
    bindings.push({ Name: name, Value: arg });
  }
  const selectorView = {
    ...list, ListKind: 'specialization', TypeParameterList: [],
    EntryKinds: kinds.filter((k) => k === 'argument'),
  } as unknown as ParseNode.TypeParameters;
  const positions = selectorArgs.map((_a, i) => ({ Name: `#${i}`, Variadic: false, HasDefault: false }));
  let matched;
  try {
    matched = MatchSpecializationList(selectorView, positions, selectorArgs as Argument[], host);
  } catch {
    return { Kind: 'no-match' };
  }
  if (matched === 'no-match') return { Kind: 'no-match' };
  return { Kind: 'match', Bindings: [...toBindings(matched as never), ...bindings] };
}

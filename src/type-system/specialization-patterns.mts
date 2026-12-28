/**
 * proposal-runtime-types #sec-matching-specialization-lists: the bounded
 * structural matcher behind specialization lists, and behind the slotted form
 * of a type-subject pattern (#sec-pattern-matching), which shares it and
 * differs only in how a fixed leaf is compared.
 *
 * The matcher is PURE over its host. Selection will run in two places - the
 * checker, where arguments are static, and the run time, where they are
 * bound - and each resolves types its own way, so neither owns the matcher and
 * neither keeps a copy of it: a rule enforced in one and not the other would
 * hold in some positions only. That is the arrangement `type-argument-order`
 * already makes for named arguments, and this module reuses its
 * `assignTypeArguments` for the positional, named, and variadic rules of
 * BindTypeArguments rather than restating them.
 *
 * What the matcher decides by itself is everything the syntax decides: which
 * nodes are captures, capture references, and the wildcard; which positions
 * are structural and which are forward computations; the order in which they
 * are checked; and that a failed match binds nothing.
 */

import type { ParseNode } from '../parser/ParseNode.mts';
import { assignTypeArguments, typeArgumentNameOf, type TypeArgumentSlotParam } from './type-argument-order.mts';

/** #sec-matchspecializationpattern: how a fixed leaf is compared. */
export type SpecializationMatchMode = 'specialization' | 'type-subject';

/** #sec-collectcaptures */
export interface CaptureRecord {
  readonly Name: string;
  readonly Declaration: ParseNode.CaptureBinding;
  readonly Variadic: boolean;
}

export interface CaptureBindingRecord<S> {
  readonly Capture: CaptureRecord;
  readonly Value: S;
}

/** A parameter of a nested constructor, or of the primary declaration. */
export interface PatternSlotParameter<S> extends TypeArgumentSlotParam {
  readonly Kind?: 'type' | 'value';
  /** The parameter's resolved domain, where the caller knows it. */
  readonly Domain?: S;
  /** The primary declaration owns this expression, including its earlier parameters. */
  readonly DefaultSource?: ParseNode.Type;
  /** The count of `_` holes the parameter declares. */
  readonly Arity?: number;
  /** A metadata position, where a written capture domain selects the meta type. */
  readonly Metadata?: boolean;
}

/** What the matcher needs of the constructor a nested application names. */
export interface NestedConstructor<S> {
  readonly Name: string;
  readonly Parameters: readonly PatternSlotParameter<S>[];
  /**
   * The arguments _subject_ supplies, one per parameter (a variadic
   * parameter's as the sequence subject it binds), or *null* where _subject_
   * is not an application of this constructor.
   */
  argumentsOf(subject: S): readonly S[] | null;
  /** The default of parameter _q_, evaluated over the arguments before it. */
  defaultOf(q: number, args: readonly S[]): S | undefined;
}

/**
 * The relations and resolutions a caller supplies. _S_ is whatever the caller
 * binds a position to: a Type Record, or a scalar constant for a value slot.
 */
export interface SpecializationMatchHost<S> {
  /** The Type Record, or constant, a fixed |Type| or extent denotes. May throw. */
  resolveFixed(node: ParseNode): S;
  /** SameType for a type and SameValue for a value (#sec-matchspecializationpattern). */
  sameArgument(a: S, b: S): boolean;
  sameValuePackElement?(subject: S, pattern: S): boolean;
  /** #sec-structural-matching, for a fixed leaf in ~type-subject~ mode. */
  structuralMatch(subject: S, fixed: S): boolean;
  /** The constructor a nested application names, resolved in the capture scope; *null* if it names none. */
  constructorOf(name: ParseNode.TypeName, sample?: S): NestedConstructor<S> | null;
  /** An array subject's extent (a constant, or ~dynamic~) and element, or *null*. */
  arrayOf(subject: S): { readonly Extent: S | 'dynamic', readonly Element: S } | null;
  /** A tuple subject's elements, or *null*. */
  sequenceOf(subject: S): readonly S[] | null;
  /** The tuple subject of _elements_, which a variadic capture binds. */
  makeSequence(elements: readonly S[]): S;
  /** The metadata of meta type _meta_ that _subject_ carries, or *null*. */
  metadataOf(subject: S, meta: ParseNode.Type): S | null;
  /** A forward computation over the captures bound so far. May throw. */
  evaluate(node: ParseNode, env: ReadonlyMap<string, S>): S;
  /** Whether _value_ satisfies the capture's written bound. May throw. */
  satisfiesBound(value: S, bound: ParseNode.Type, env: ReadonlyMap<string, S>): boolean;
}

/**
 * An error in the PATTERN rather than a failed match: an unknown or repeated
 * label, a position that exposes no component, an unusable pack boundary. It
 * is the same for every subject, so it belongs to the declaration.
 */
export class SpecializationPatternError extends Error {
  readonly kind: string;

  readonly node: ParseNode | undefined;

  constructor(kind: string, message: string, node?: ParseNode) {
    super(message);
    this.kind = kind;
    this.node = node;
  }
}

/** #sec-collectcaptures, as Capture Records. A repeated name keeps its first declaration. */
export function CaptureRecordsOf(captures: readonly ParseNode.CaptureBinding[]): CaptureRecord[] {
  const records: CaptureRecord[] = [];
  const names = new Set<string>();
  for (const c of captures) {
    const Name = c.BindingIdentifier.name;
    if (names.has(Name)) {
      continue;
    }
    names.add(Name);
    records.push({ Name, Declaration: c, Variadic: c.IsVariadic });
  }
  return records;
}

type Walkable = Record<string, unknown> & { type?: string };

function children(node: Walkable): unknown[] {
  const out: unknown[] = [];
  for (const key of Object.keys(node)) {
    if (key !== 'parent' && key !== 'location' && key !== 'sourceText') {
      out.push(node[key]);
    }
  }
  return out;
}

/** The name a bare reference reads: a one-word |TypeReference| or an |IdentifierReference|. */
function bareName(node: ParseNode | undefined): string | undefined {
  const n = node as unknown as Walkable | undefined;
  if (!n) {
    return undefined;
  }
  if (n.type === 'TypeReference') {
    const ref = n as unknown as ParseNode.TypeReference;
    if (ref.TypeArguments === null && ref.TypeName.MemberNames.length === 0) {
      return ref.TypeName.IdentifierReference.name;
    }
    return undefined;
  }
  if (n.type === 'IdentifierReference') {
    return (n as unknown as ParseNode.IdentifierReference).name;
  }
  return undefined;
}

function isSpread(node: ParseNode): boolean {
  return (node as { IsSpread?: boolean }).IsSpread === true
    || (node.type === 'CaptureBinding' && node.IsVariadic);
}

/** One argument of a pattern's run: its node, and whether it spreads a sequence. */
interface RunItem {
  readonly pattern: ParseNode;
  readonly variadic: boolean;
}

class Matcher<S> {
  readonly env = new Map<CaptureRecord, S>();

  readonly deferred: { node: ParseNode, subject: S, same: (subject: S, pattern: S) => boolean }[] = [];

  private readonly byName: ReadonlyMap<string, CaptureRecord>;

  constructor(private readonly host: SpecializationMatchHost<S>, captures: readonly CaptureRecord[], private readonly mode: SpecializationMatchMode) {
    this.byName = new Map(captures.map((c) => [c.Name, c]));
  }

  envByName(): Map<string, S> {
    const out = new Map<string, S>();
    for (const [c, v] of this.env) {
      out.set(c.Name, v);
    }
    return out;
  }

  isWildcard(node: ParseNode): boolean {
    return bareName(node) === '_' && node.type === 'TypeReference' && !isSpread(node);
  }

  /** The Capture Record a |CaptureBinding| or capture reference stands for. */
  captureOf(node: ParseNode): CaptureRecord | undefined {
    if (node.type === 'CaptureBinding') {
      return this.byName.get(node.BindingIdentifier.name);
    }
    const name = bareName(node);
    return name === undefined ? undefined : this.byName.get(name);
  }

  /** Whether _node_ contains a capture, a capture reference, or the wildcard. */
  hasPatternPart(node: unknown): boolean {
    if (!node || typeof node !== 'object') {
      return false;
    }
    if (Array.isArray(node)) {
      return node.some((n) => this.hasPatternPart(n));
    }
    const n = node as Walkable;
    if (n.type === 'TypeParameters') {
      return false;
    }
    if (n.type === 'CaptureBinding' || (typeof n.type === 'string' && (this.captureOf(n as unknown as ParseNode) || this.isWildcard(n as unknown as ParseNode)))) {
      return true;
    }
    return children(n).some((c) => this.hasPatternPart(c));
  }

  /** #sec-matchspecializationpattern */
  match(pattern: ParseNode, subject: S, metadataSlot = false, same = this.host.sameArgument): boolean {
    const { host } = this;
    // 1. The wildcard matches anything and binds nothing.
    if (this.isWildcard(pattern)) {
      return true;
    }
    // 2. A capture binds the first time and compares every time after.
    const capture = this.captureOf(pattern);
    if (capture) {
      return this.bind(capture, pattern, subject, metadataSlot);
    }
    // 3. A nested application exposes its arguments.
    if (pattern.type === 'TypeReference' && pattern.TypeArguments && this.hasPatternPart(pattern.TypeArguments)) {
      return this.matchApplication(pattern, subject);
    }
    // 4. An array exposes its extent and element, a tuple its elements.
    if (pattern.type === 'ArrayType' && this.hasPatternPart([pattern.ArrayExtent, pattern.TypeArguments])) {
      const parts = host.arrayOf(subject);
      if (!parts) {
        return false;
      }
      // The same FORM: a pattern stating an extent matches only a fixed-extent
      // array, and `[].<E>` only a dynamic one.
      if (pattern.ArrayExtent === null) {
        if (parts.Extent !== 'dynamic') {
          return false;
        }
      } else if (parts.Extent === 'dynamic' || !this.match(pattern.ArrayExtent as unknown as ParseNode, parts.Extent)) {
        return false;
      }
      const element = pattern.TypeArguments?.TypeArgumentList[0];
      return element === undefined || this.match(element as unknown as ParseNode, parts.Element);
    }
    if (pattern.type === 'TupleType' && this.hasPatternPart(pattern.TupleElementList)) {
      const elements = host.sequenceOf(subject);
      if (!elements) {
        return false;
      }
      return this.matchSequence(pattern.TupleElementList.map((e) => ({
        pattern: e.Type as unknown as ParseNode,
        variadic: e.Rest,
      })), elements, pattern);
    }
    // 5. Anything else that reads a capture is a forward computation, checked
    //    once every structural position has bound what it reads.
    if (this.hasPatternPart(pattern)) {
      this.deferred.push({ node: pattern, subject, same });
      return true;
    }
    // 6. A fixed leaf: identity for a specialization, structural matching for
    //    a type-subject pattern.
    const fixed = host.resolveFixed(pattern);
    return this.mode === 'type-subject' ? host.structuralMatch(subject, fixed) : same(subject, fixed);
  }

  private bind(capture: CaptureRecord, _pattern: ParseNode, subject: S, metadataSlot: boolean): boolean {
    let value = subject;
    // A written domain in a metadata position selects the meta type whose
    // metadata the capture binds, `float32.<const D: Dimensions>`. A REPEATED
    // use in a metadata position, `float32.<D>`, compares that metadata too:
    // comparing the whole subject against the bound metadata could never
    // succeed, so the projection comes before the comparison, by the domain
    // the capture's declaration writes.
    const domain = capture.Declaration.TypeParameterDomain;
    if (metadataSlot && domain) {
      const metadata = this.host.metadataOf(subject, domain);
      if (metadata === null) {
        return false;
      }
      value = metadata;
    }
    const bound = this.env.get(capture);
    if (bound !== undefined) {
      return this.host.sameArgument(value, bound);
    }
    this.env.set(capture, value);
    return true;
  }

  private matchApplication(pattern: ParseNode.TypeReference, subject: S): boolean {
    const constructor = this.host.constructorOf(pattern.TypeName);
    if (!constructor) {
      throw new SpecializationPatternError('no-component', `\`${pattern.TypeName.sourceText}\` names no constructor whose arguments a pattern can expose`, pattern);
    }
    const args = constructor.argumentsOf(subject);
    if (!args) {
      return false;
    }
    const items = pattern.TypeArguments!.TypeArgumentList as unknown as ParseNode[];
    return finishMatch(this.matchRuns(constructor.Parameters, items, items.map(typeArgumentNameOf), args, constructor.Name, pattern),
      (q) => constructor.defaultOf(q, args));
  }

  /**
   * Assigns _items_ to _parameters_ by the rules of BindTypeArguments, without
   * evaluating any, and matches each parameter's run against its argument.
   */
  *matchRuns(
    parameters: readonly PatternSlotParameter<S>[],
    items: readonly ParseNode[],
    names: readonly (string | undefined)[],
    args: readonly S[],
    owner: string,
    at: ParseNode,
  ): Generator<number, boolean, S | undefined> {
    const runs = assignRuns(parameters, items, names, owner, at);
    for (let q = 0; q < parameters.length; q += 1) {
      const parameter = parameters[q];
      const run = runs[q];
      const argument = args[q];
      if (parameter.Variadic) {
        const elements = argument === undefined ? [] : this.host.sequenceOf(argument);
        if (!elements) {
          return false;
        }
        const same = parameter.Kind === 'value' ? this.host.sameValuePackElement ?? this.host.sameArgument : this.host.sameArgument;
        if (!this.matchSequence(run.map((pattern) => ({ pattern, variadic: isSpread(pattern) })), elements, at, same)) {
          return false;
        }
        continue;
      }
      if (run.length === 0) {
        // An omitted entry stands for the default, never for a wildcard.
        const fallback = yield q;
        if (fallback === undefined || argument === undefined || !this.host.sameArgument(argument, fallback)) {
          return false;
        }
        continue;
      }
      if (isSpread(run[0])) {
        throw new SpecializationPatternError('spread-into-scalar', `a spread cannot stand for \`${parameter.Name}\` of ${owner}, which is not variadic`, run[0]);
      }
      if (argument === undefined || !this.match(run[0], argument, parameter.Metadata === true)) {
        return false;
      }
    }
    return true;
  }

  /**
   * A run matched against a sequence: elementwise, with at most one spread
   * taking the middle. A repeated pack compares by length and elementwise.
   */
  private matchSequence(items: readonly RunItem[], elements: readonly S[], at: ParseNode, same = this.host.sameArgument): boolean {
    const spreads = items.filter((i) => i.variadic);
    if (spreads.length > 1) {
      throw new SpecializationPatternError('unusable-boundary', 'two spreads in one run leave no boundary between them', at);
    }
    if (spreads.length === 0) {
      return items.length === elements.length && items.every((item, i) => this.match(item.pattern, elements[i], false, same));
    }
    const at0 = items.indexOf(spreads[0]);
    const after = items.length - at0 - 1;
    if (elements.length < at0 + after) {
      return false;
    }
    for (let i = 0; i < at0; i += 1) {
      if (!this.match(items[i].pattern, elements[i], false, same)) {
        return false;
      }
    }
    for (let i = 0; i < after; i += 1) {
      if (!this.match(items[at0 + 1 + i].pattern, elements[elements.length - after + i], false, same)) {
        return false;
      }
    }
    const middle = elements.slice(at0, elements.length - after);
    const spread = spreads[0].pattern;
    const capture = this.captureOf(spread);
    if (capture) {
      const bound = this.env.get(capture);
      if (bound === undefined) {
        this.env.set(capture, this.host.makeSequence(middle));
        return true;
      }
      return this.sameSequence(bound, middle);
    }
    // A spread of a fixed tuple, `...[uint8, string]`.
    return this.sameSequence(this.host.resolveFixed(spread), middle, same);
  }

  private sameSequence(bound: S, middle: readonly S[], same = this.host.sameArgument): boolean {
    const elements = this.host.sequenceOf(bound);
    return elements !== null && elements.length === middle.length && elements.every((e, i) => same(middle[i], e));
  }

  /** The deferred computations, then the written bounds (#sec-matchspecializationlist). */
  finish(): boolean {
    const env = this.envByName();
    for (const { node, subject, same } of this.deferred) {
      if (!same(subject, this.host.evaluate(node, env))) {
        return false;
      }
    }
    for (const [capture, value] of this.env) {
      const bound = capture.Declaration.TypeParameterConstraint;
      if (bound && !this.host.satisfiesBound(value, bound, env)) {
        return false;
      }
    }
    return true;
  }

  result(captures: readonly CaptureRecord[]): CaptureBindingRecord<S>[] {
    const out: CaptureBindingRecord<S>[] = [];
    for (const c of captures) {
      const value = this.env.get(c);
      if (value !== undefined) {
        out.push({ Capture: c, Value: value });
      }
    }
    return out;
  }
}

function assignRuns<S>(
  parameters: readonly PatternSlotParameter<S>[],
  items: readonly ParseNode[],
  names: readonly (string | undefined)[],
  owner: string,
  at: ParseNode,
): (readonly ParseNode[])[] {
  const assigned = assignTypeArguments(parameters, items, names, () => true);
  if (assigned.ok) {
    return assigned.runs.map((r) => [...r]);
  }
  const labels = parameters.map((p) => p.Name).join(', ');
  switch (assigned.kind) {
    case 'unknown-name':
      throw new SpecializationPatternError('unknown-name', `${owner} has no parameter named \`${assigned.name}\`; its parameters are ${labels}`, at);
    case 'supplied-twice':
      throw new SpecializationPatternError('supplied-twice', `\`${assigned.name}\` of ${owner} is supplied twice`, at);
    case 'positional-after-named':
      throw new SpecializationPatternError('positional-after-named', `a positional argument of ${owner} follows a named one`, at);
    case 'missing':
      throw new SpecializationPatternError('missing', `the pattern supplies nothing for \`${assigned.name}\` of ${owner}, which has no default`, at);
    default:
      throw new SpecializationPatternError('unmatched', `the pattern's arguments cannot be assigned to the parameters of ${owner} (${labels})`, at);
  }
}

function finishMatch<S, R>(steps: Generator<number, R, S | undefined>, defaultOf: (q: number) => S | undefined): R {
  let step = steps.next();
  while (!step.done) step = steps.next(defaultOf(step.value));
  return step.value;
}

/** The arguments of a specialization list, in order. */
export function SpecializationPatternsOf(list: ParseNode.TypeParameters): ParseNode[] {
  return (list.SpecializationEntryList ?? []).map((e) => e.Pattern as unknown as ParseNode);
}

/**
 * #sec-matchspecializationlist. _bindings_ are the primary's canonical ordered
 * bindings, one per parameter of _primary_ (a variadic parameter's as the
 * sequence subject it binds). The list's entries are assigned to the primary's
 * parameters positionally, by the variadic rules, so an entry stands for one
 * parameter or, under a pack, for part of that pack's run. Returns the
 * capture bindings, or ~no-match~; a match that fails binds nothing, since
 * every call starts from an empty environment.
 */
export function MatchSpecializationList<S>(
  list: ParseNode.TypeParameters,
  primary: readonly PatternSlotParameter<S>[],
  bindings: readonly S[],
  host: SpecializationMatchHost<S>,
  defaultOf: (q: number, bindings: readonly S[]) => S | undefined = () => undefined,
): CaptureBindingRecord<S>[] | 'no-match' {
  return finishMatch(MatchSpecializationListWithDefaults(list, primary, bindings, host), (q) => defaultOf(q, bindings));
}

/** Runtime defaults are evaluated only when matching reaches the omitted slot. */
export function* MatchSpecializationListWithDefaults<S>(
  list: ParseNode.TypeParameters, primary: readonly PatternSlotParameter<S>[],
  bindings: readonly S[], host: SpecializationMatchHost<S>,
): Generator<number, CaptureBindingRecord<S>[] | 'no-match', S | undefined> {
  if (list.ListKind !== 'specialization') {
    throw new SpecializationPatternError('not-a-specialization', 'only a specialization list is matched; a mixed list declares an overload of its own', list);
  }
  const captures = CaptureRecordsOf(list.Captures ?? []);
  const matcher = new Matcher(host, captures, 'specialization');
  const items = SpecializationPatternsOf(list);
  if (!(yield* matcher.matchRuns(primary, items, items.map(() => undefined), bindings, 'the primary declaration', list))) {
    return 'no-match';
  }
  return matcher.finish() ? matcher.result(captures) : 'no-match';
}

/**
 * #sec-matchspecializationpattern as an entry point of its own, over one
 * pattern, one subject, and a relation mode. The slotted form of a
 * type-subject pattern, `when extends Map.<string, const V>`, is this call with
 * ~type-subject~; the pattern's own captures are its scope.
 */
export function MatchSpecializationPattern<S>(
  pattern: ParseNode,
  captures: readonly ParseNode.CaptureBinding[],
  subject: S,
  host: SpecializationMatchHost<S>,
  mode: SpecializationMatchMode,
  seed?: ReadonlyMap<string, S>,
): CaptureBindingRecord<S>[] | 'no-match' {
  const records = CaptureRecordsOf(captures);
  const matcher = new Matcher(host, records, mode);
  // Captures already bound elsewhere - a primitive block's component captures,
  // bound from the receiver - are references here, compared and not rebound.
  for (const record of records) {
    const value = seed?.get(record.Name);
    if (value !== undefined) {
      matcher.env.set(record, value);
    }
  }
  if (!matcher.match(pattern, subject)) {
    return 'no-match';
  }
  return matcher.finish() ? matcher.result(records) : 'no-match';
}

/** A declaration-time finding about a specialization list, independent of any subject. */
export interface SpecializationDiagnostic {
  readonly kind: string;
  readonly message: string;
  readonly node: ParseNode | undefined;
}

/**
 * #sec-capture-scope, the half that needs resolution: each nested application
 * must name a constructor and supply its labels correctly, and each capture
 * that writes a domain must restate its slot's (#sec-collectcaptures) unless the slot is a
 * metadata position; a capture with holes must occupy a slot of the same
 * arity. Checked once per declaration, before and independently of any match,
 * so an unused invalid declaration is refused too. _primary_, where the
 * caller has resolved the family, extends the checks to the top-level entries;
 * _extentDomain_, the index type, to a captured array extent.
 */
export function ValidateSpecializationList<S>(
  list: ParseNode.TypeParameters | ParseNode.MatchExtendsPattern,
  host: Pick<SpecializationMatchHost<S>, 'constructorOf' | 'resolveFixed' | 'sameArgument'>,
  primary?: readonly PatternSlotParameter<S>[],
  describe: (domain: S) => string = String,
  extentDomain?: S,
  options?: {
    /** Whether a slot's domain is `type`, so that a capture standing in it binds a type rather than a value. */
    readonly isTypeDomain?: (domain: S) => boolean,
    /** The matched position supplies the domain of an unannotated pattern slot. */
    readonly onSlot?: (capture: ParseNode.CaptureBinding, position: PatternSlotParameter<S>) => void,
    /**
     * #sec-specialization-lists: a FIXED entry of the list at the top level,
     * judged against the primary parameter at _index_. Answers a diagnostic
     * where the primary could not bind the entry, so that no application could
     * select the specialization, and *null* otherwise.
     */
    readonly fixedArgumentProblem?: (entry: ParseNode, index: number) => string | null,
  },
): SpecializationDiagnostic[] {
  const diagnostics: SpecializationDiagnostic[] = [];
  const records = CaptureRecordsOf(list.Captures ?? []);
  const probe = new Matcher(host as SpecializationMatchHost<S>, records, 'specialization');
  const checkSlot = (item: ParseNode, parameter: PatternSlotParameter<S>, owner: string): void => {
    if (item.type !== 'CaptureBinding') {
      return;
    }
    options?.onSlot?.(item, parameter);
    const name = item.BindingIdentifier.name;
    if ((item.Arity ?? 0) !== (parameter.Arity ?? 0)) {
      diagnostics.push({
        kind: 'arity',
        message: (parameter.Arity ?? 0) === 0
          ? `\`const ${name}\` captures a constructor, and \`${parameter.Name}\` of ${owner} holds a first-order argument`
          : `\`${parameter.Name}\` of ${owner} holds a constructor of ${parameter.Arity} parameters, and \`const ${name}\` declares ${item.Arity}`,
        node: item,
      });
      return;
    }
    // #sec-capture-scope: a capture standing where a VALUE belongs has no
    // `extends` bound, as a value parameter has none; its values are narrowed
    // by a `where` clause. The position's kind is known only once the primary
    // or the nested constructor is resolved, so this is a type error here and
    // not the Syntax Error the parameter's own rule is.
    if (item.TypeParameterConstraint && !parameter.Metadata && parameter.Domain !== undefined
      && options?.isTypeDomain && !options.isTypeDomain(parameter.Domain)) {
      diagnostics.push({
        kind: 'value-bound',
        message: `\`const ${name}\` captures the value of \`${parameter.Name}\` of ${owner}, and a value has no \`extends\` bound; narrow it with a \`where\` clause`,
        node: item,
      });
      return;
    }
    if (!item.TypeParameterDomain || parameter.Metadata || parameter.Domain === undefined) {
      return;
    }
    let written: S;
    try {
      written = host.resolveFixed(item.TypeParameterDomain);
    } catch {
      return; // an unresolvable annotation is reported where it is resolved
    }
    if (!host.sameArgument(written, parameter.Domain)) {
      diagnostics.push({
        kind: 'domain',
        message: `\`${name}\` occupies \`${parameter.Name}\` of ${owner}, whose domain is \`${describe(parameter.Domain)}\`, and \`const ${name}: ${item.TypeParameterDomain.sourceText}\` restates it as \`${describe(written)}\`; a written domain must match its slot's, and a bound is written \`const ${name} extends ...\``,
        node: item,
      });
    }
  };
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const n = node as Walkable;
    if (n.type === 'TypeParameters') {
      return;
    }
    const extent = n.type === 'ArrayType' ? (n as unknown as ParseNode.ArrayType).ArrayExtent as unknown as ParseNode | null : null;
    if (extent?.type === 'CaptureBinding' && extentDomain !== undefined) {
      checkSlot(extent, { Name: 'the extent', Variadic: false, HasDefault: false, Domain: extentDomain }, 'the array');
    }
    if (n.type === 'TypeReference' && (n as unknown as ParseNode.TypeReference).TypeArguments && probe.hasPatternPart((n as unknown as ParseNode.TypeReference).TypeArguments)) {
      const reference = n as unknown as ParseNode.TypeReference;
      const constructor = host.constructorOf(reference.TypeName);
      if (!constructor) {
        diagnostics.push({ kind: 'no-component', message: `\`${reference.TypeName.sourceText}\` names no constructor whose arguments a pattern can expose; bind the whole type and constrain it instead`, node: reference as unknown as ParseNode });
      } else {
        const items = reference.TypeArguments!.TypeArgumentList as unknown as ParseNode[];
        try {
          const runs = assignRuns(constructor.Parameters, items, items.map(typeArgumentNameOf), constructor.Name, reference as unknown as ParseNode);
          runs.forEach((run, q) => {
            if (!constructor.Parameters[q].Variadic && run.length === 1) {
              checkSlot(run[0], constructor.Parameters[q], constructor.Name);
            }
          });
        } catch (e) {
          if (!(e instanceof SpecializationPatternError)) {
            throw e;
          }
          diagnostics.push({ kind: e.kind, message: e.message, node: e.node });
        }
      }
    }
    children(n).forEach(visit);
  };
  const entries = list.type === 'MatchExtendsPattern' ? [list.Type] : SpecializationPatternsOf(list);
  if (primary && list.type !== 'MatchExtendsPattern' && list.ListKind === 'specialization') {
    try {
      const runs = assignRuns(primary, entries, entries.map(() => undefined), 'the primary declaration', list);
      runs.forEach((run, q) => {
        if (!primary[q].Variadic && run.length === 1) {
          checkSlot(run[0], primary[q], 'the primary declaration');
          if (options?.fixedArgumentProblem && run[0].type !== 'CaptureBinding' && !probe.hasPatternPart(run[0])) {
            const problem = options.fixedArgumentProblem(run[0], q);
            if (problem) diagnostics.push({ kind: 'unreachable', message: problem, node: run[0] });
          }
        }
      });
    } catch (e) {
      if (!(e instanceof SpecializationPatternError)) {
        throw e;
      }
      diagnostics.push({ kind: e.kind, message: e.message, node: e.node });
    }
  }
  entries.forEach(visit);
  return diagnostics;
}

/** A primitive block's capture, viewed as the parameter the block's readers bind. */
export interface MetadataCaptureView {
  readonly BindingIdentifier: ParseNode.BindingIdentifier;
  /** The written domain: the meta type whose portion of the metadata the capture binds. */
  readonly TypeParameterConstraint: ParseNode.Type | null;
  readonly TypeParameterDefault: null;
  readonly IsVariadic: false;
}

/**
 * #sec-primitive-operator-blocks: the captures of a primitive block's list,
 * `primitive float32<const D: Dimensions>`, each binding the receiver's
 * metadata of its written meta type (in a metadata position the written
 * domain selects the meta type, #sec-collectcaptures). The block has no parameters of its
 * own; this is the one place its readers - the checker's scope for its
 * operator bodies and the run time's frame - learn what it binds.
 */
export function MetadataCapturesOf(declaration: {
  readonly TypeParameters?: ParseNode.TypeParameters | null,
  readonly MetadataParameters?: ParseNode.TypeParameters | null,
} | null | undefined): MetadataCaptureView[] {
  // The block's METADATA list, which the parser chose by the primitive's own
  // parameters: the first list of `float32<const D: Dim>`, the second of
  // `complex<_><const T: P>`.
  const list = declaration && 'MetadataParameters' in declaration ? declaration.MetadataParameters : declaration?.TypeParameters;
  if (!list || list.ListKind !== 'specialization') {
    return [];
  }
  const views: MetadataCaptureView[] = [];
  for (const entry of list.SpecializationEntryList ?? []) {
    if (entry.Pattern.type === 'CaptureBinding') {
      views.push({
        BindingIdentifier: entry.Pattern.BindingIdentifier,
        TypeParameterConstraint: entry.Pattern.TypeParameterDomain,
        TypeParameterDefault: null,
        IsVariadic: false,
      });
    }
  }
  return views;
}

/**
 * #sec-intrinsic-type-parameters: whether the predefined primitive _name_ declares type
 * parameters, and so takes its components in the first `.<...>` applied to it
 * (#sec-type-references): `complex` its component type, `rational`, `int` and
 * `uint` a width, and `vector` its element and lane count. Every other
 * primitive declares none, so its first `.<...>` is metadata. The primitives
 * are predefined, so this is known wherever a block is read, without resolving
 * any name the program declares.
 */
export function PrimitiveDeclaresParameters(name: string): boolean {
  return PrimitiveParameterKinds(name).length > 0;
}

/**
 * The kinds of the predefined primitive _name_'s parameters, in order: a
 * component TYPE (`complex`'s, `vector`'s element) or a VALUE (a width, a
 * lane count). Empty for a primitive that declares none.
 */
export function PrimitiveParameterKinds(name: string): readonly ('type' | 'value')[] {
  switch (name) {
    case 'complex': return ['type'];
    case 'rational': case 'int': case 'uint': return ['value'];
    case 'vector': return ['type', 'value'];
    default: return [];
  }
}

/** A capture of a primitive block's component list, with the component it stands for. */
export interface ComponentCaptureView {
  readonly BindingIdentifier: ParseNode.BindingIdentifier;
  /** The position among the primitive's parameters. */
  readonly Index: number;
  readonly TypeParameterConstraint: null;
  readonly TypeParameterDefault: null;
  readonly IsVariadic: false;
}

/**
 * #sec-primitive-operator-blocks: the captures of a block's COMPONENT list,
 * `primitive complex<const E><const T: P>`, each standing for the receiver's
 * component at its position. In a cast's target a component capture ranges
 * over every component, so `operator complex.<E>.<T>()` covers the
 * P-parameterization of every complex.
 */
export function ComponentCapturesOf(declaration: { readonly ComponentParameters?: ParseNode.TypeParameters | null } | null | undefined): ComponentCaptureView[] {
  const list = declaration?.ComponentParameters;
  if (!list || list.ListKind !== 'specialization') {
    return [];
  }
  const views: ComponentCaptureView[] = [];
  (list.SpecializationEntryList ?? []).forEach((entry, Index) => {
    if (entry.Pattern.type === 'CaptureBinding' && !entry.Pattern.IsVariadic) {
      views.push({
        BindingIdentifier: entry.Pattern.BindingIdentifier, Index, TypeParameterConstraint: null, TypeParameterDefault: null, IsVariadic: false,
      });
    }
  });
  return views;
}

/**
 * The captures NESTED in a block's component list - `D` of
 * `vector<float32.<const D: Dimensions>, const N: uint32>` - which the
 * specialization matcher binds from the receiver's argument, each viewed with
 * its written domain.
 */
export function NestedComponentCapturesOf(declaration: { readonly ComponentParameters?: ParseNode.TypeParameters | null } | null | undefined): MetadataCaptureView[] {
  const list = declaration?.ComponentParameters;
  if (!list || list.ListKind !== 'specialization') {
    return [];
  }
  const topLevel = new Set((list.SpecializationEntryList ?? []).map((e) => e.Pattern));
  return (list.Captures ?? []).filter((c) => !topLevel.has(c)).map((c) => ({
    BindingIdentifier: c.BindingIdentifier,
    TypeParameterConstraint: c.TypeParameterDomain,
    TypeParameterDefault: null,
    IsVariadic: false,
  }));
}

/** Every name a primitive block's header binds: its component captures, nested ones included, then its metadata captures. */
export function BlockCapturesOf(declaration: {
  readonly TypeParameters?: ParseNode.TypeParameters | null,
  readonly ComponentParameters?: ParseNode.TypeParameters | null,
  readonly MetadataParameters?: ParseNode.TypeParameters | null,
} | null | undefined): (ComponentCaptureView | MetadataCaptureView)[] {
  return [...ComponentCapturesOf(declaration), ...NestedComponentCapturesOf(declaration), ...MetadataCapturesOf(declaration)];
}

/**
 * The default of the predefined primitive _name_'s parameter at _index_, where
 * its record may omit the argument: `rational.<64>` is recorded as `rational`.
 */
export function PrimitiveParameterDefault(name: string, index: number): number | undefined {
  return name === 'rational' && index === 0 ? 64 : undefined;
}

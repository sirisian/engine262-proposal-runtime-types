/**
 * proposal-runtime-types #sec-matching-specialization-lists and
 * #sec-callable-overload-contracts: choosing among specializations, and
 * assembling a callable's overload contracts.
 *
 * Like the matcher it builds on (specialization-patterns.mts), this module is
 * pure over a host: the checker, where arguments are static, and the run time,
 * where they are bound, will both call it, and neither keeps its own copy of
 * the rules. What it decides by itself is everything the patterns decide:
 *
 * - SPECIFICITY: whether every application one list matches is matched by
 *   another, over finite facts - fixed slots,
 *   matching constructors, wildcard and capture positions, repeated-binding
 *   equalities, and bounds whose inclusion the host's decidable relations
 *   establish. Alpha-renaming a capture changes nothing.
 * - SELECTION: the unique most specific applicable case, or none, or an
 *   ambiguity naming the incomparable survivors. Declaration order never
 *   decides.
 * - CALLABLE GROUPS (section 3.8): owners, attachment of pattern-only cases to
 *   the unique accepting owner, standalone cases, and the declaration errors
 *   those rules imply.
 */

import type { ParseNode } from '../parser/ParseNode.mts';
import {
  MatchSpecializationList, SpecializationPatternsOf, ValidateSpecializationList, SpecializationPatternError,
  type CaptureBindingRecord, type PatternSlotParameter, type SpecializationMatchHost, type SpecializationDiagnostic,
  type NestedConstructor,
} from './specialization-patterns.mts';
import { assignTypeArguments, typeArgumentNameOf } from './type-argument-order.mts';

/** What specificity needs of a host beyond matching. */
export interface SpecificityHost<S> extends SpecializationMatchHost<S> {
  /**
   * Whether every value satisfying _narrow_ satisfies _wide_, by the existing
   * decidable relations only; *false* where inclusion is not established.
   */
  boundIncludes(wide: ParseNode.Type, narrow: ParseNode.Type): boolean;
}

// ---------------------------------------------------------------------------
// Terms: a pattern position as specificity sees it.

type Term<S> =
  | { readonly t: 'wild' }
  | { readonly t: 'capture', readonly name: string, readonly bound: ParseNode.Type | null }
  | { readonly t: 'fixed', readonly value: S }
  | { readonly t: 'app', readonly ctor: string, readonly constructor: NestedConstructor<S>, readonly slots: readonly Slot<S>[] }
  | { readonly t: 'array', readonly extent: Term<S> | 'dynamic', readonly element: Term<S> }
  | { readonly t: 'seq', readonly items: readonly Item<S>[] }
  | { readonly t: 'computed', readonly node: ParseNode };

/** A parameter's run: one term, or a sequence for a variadic parameter. */
type RankingDefault<S> = (index: number, prefix?: readonly (S | undefined)[]) => S | undefined;

type Slot<S> = { readonly one: Term<S> } | { readonly run: readonly Item<S>[] };

interface Item<S> {
  readonly term: Term<S>;
  readonly spread: boolean;
}

function bareName(node: ParseNode): string | undefined {
  if (node.type === 'TypeReference' && node.TypeArguments === null && node.TypeName.MemberNames.length === 0) {
    return node.TypeName.IdentifierReference.name;
  }
  if (node.type === 'IdentifierReference') {
    return node.name;
  }
  return undefined;
}

function isSpread(node: ParseNode): boolean {
  return (node as { IsSpread?: boolean }).IsSpread === true || (node.type === 'CaptureBinding' && node.IsVariadic);
}

class TermBuilder<S> {
  private readonly captures: ReadonlyMap<string, ParseNode.CaptureBinding>;

  constructor(private readonly host: SpecificityHost<S>, list: ParseNode.TypeParameters | null,
    private readonly primaryTerms?: ReadonlyMap<string, Term<S>>) {
    this.captures = new Map((list?.Captures ?? []).map((c) => [c.BindingIdentifier.name, c]));
  }

  private capture(name: string): Term<S> {
    return { t: 'capture', name, bound: this.captures.get(name)?.TypeParameterConstraint ?? null };
  }

  mentions(node: unknown): boolean {
    if (!node || typeof node !== 'object') {
      return false;
    }
    if (Array.isArray(node)) {
      return node.some((n) => this.mentions(n));
    }
    const n = node as ParseNode;
    if ((n as { type?: string }).type === 'TypeParameters') {
      return false;
    }
    if (n.type === 'CaptureBinding') {
      return true;
    }
    const name = typeof n.type === 'string' ? bareName(n) : undefined;
    if (name !== undefined && (name === '_' || this.captures.has(name) || this.primaryTerms?.has(name))) {
      return true;
    }
    return Object.keys(n).some((k) => k !== 'parent' && k !== 'location' && k !== 'sourceText' && this.mentions((n as unknown as Record<string, unknown>)[k]));
  }

  term(node: ParseNode, sample?: S): Term<S> {
    const name = bareName(node);
    const primary = name === undefined ? undefined : this.primaryTerms?.get(name);
    if (primary) return primary;
    if (name === '_' && node.type === 'TypeReference') {
      return { t: 'wild' };
    }
    if (node.type === 'CaptureBinding') {
      return this.capture(node.BindingIdentifier.name);
    }
    if (name !== undefined && this.captures.has(name)) {
      return this.capture(name);
    }
    if (node.type === 'TypeReference' && node.TypeArguments && this.mentions(node.TypeArguments)) {
      const constructor = this.host.constructorOf(node.TypeName, sample);
      if (!constructor) {
        if (this.primaryTerms) return { t: 'computed', node };
        throw new SpecializationPatternError('no-component', `\`${node.TypeName.sourceText}\` names no constructor`, node);
      }
      const items = node.TypeArguments.TypeArgumentList as unknown as ParseNode[];
      return {
        t: 'app', ctor: constructor.Name, constructor, slots: this.slots(constructor.Parameters, items, items.map(typeArgumentNameOf), (q) => constructor.defaultOf(q, []),
          sample === undefined ? undefined : constructor.argumentsOf(sample) ?? undefined),
      };
    }
    if (node.type === 'ArrayType' && this.mentions([node.ArrayExtent, node.TypeArguments])) {
      const element = node.TypeArguments?.TypeArgumentList[0] as unknown as ParseNode | undefined;
      const array = sample === undefined ? null : this.host.arrayOf(sample);
      return {
        t: 'array',
        extent: node.ArrayExtent === null ? 'dynamic' : this.term(node.ArrayExtent as unknown as ParseNode, array?.Extent === 'dynamic' ? undefined : array?.Extent),
        element: element ? this.term(element, array?.Element) : { t: 'wild' },
      };
    }
    if (node.type === 'TupleType' && this.mentions(node.TupleElementList)) {
      const elements = sample === undefined || node.TupleElementList.some((e) => e.Rest) ? null : this.host.sequenceOf(sample);
      return { t: 'seq', items: node.TupleElementList.map((e, i) => ({ term: this.term(e.Type as unknown as ParseNode, elements?.[i]), spread: e.Rest })) };
    }
    if (this.mentions(node)) {
      return { t: 'computed', node };
    }
    return { t: 'fixed', value: sample ?? this.host.resolveFixed(node) };
  }

  slots(parameters: readonly PatternSlotParameter<S>[], items: readonly ParseNode[], names: readonly (string | undefined)[], defaults?: RankingDefault<S>, samples?: readonly S[]): Slot<S>[] {
    const assigned = assignTypeArguments(parameters, items, names, () => true);
    if (!assigned.ok) {
      throw new SpecializationPatternError(assigned.kind, 'the pattern cannot be assigned to the parameters', items[0]);
    }
    const preceding = new Map<string, Term<S>>();
    const hasSource = parameters.some((p) => p.DefaultSource);
    return assigned.runs.map((run, q): Slot<S> => {
      if (parameters[q].Variadic) {
        const itemsOfRun = run.map((n) => ({ term: this.term(n), spread: isSpread(n) }));
        preceding.set(parameters[q].Name, { t: 'seq', items: itemsOfRun });
        return { run: itemsOfRun };
      }
      let term: Term<S>;
      const source = parameters[q].DefaultSource;
      if (run.length) {
        term = this.term(run[0], samples?.[q]);
        // Give an anonymous argument an internal identity if a later default
        // repeats it. This name is never visible as a capture in a case body.
        if (term.t === 'wild' && hasSource) {
          term = { t: 'capture', name: '\u0000' + q, bound: null };
        }
      } else if (source) {
        const declaration = new TermBuilder(this.host, null, preceding);
        const reference = bareName(source);
        const prior = reference === undefined ? undefined : preceding.get(reference);
        if (prior) {
          term = prior;
        } else {
          const prefix = parameters.slice(0, q).map((p) => preceding.get(p.Name));
          const sample = defaults?.(q, prefix.map((t) => t?.t === 'fixed' ? t.value : undefined));
          const open = new Map([...preceding].filter(([, t]) => t.t !== 'fixed'));
          if (sample !== undefined && !new TermBuilder(this.host, null, open).mentions(source)) term = { t: 'fixed', value: sample };
          else if (declaration.mentions(source)) term = declaration.term(source, sample);
          else term = { t: 'computed', node: source };
        }
      } else {
        const fixed = defaults?.(q);
        term = fixed === undefined ? { t: 'wild' } : { t: 'fixed', value: fixed };
      }
      preceding.set(parameters[q].Name, term);
      return { one: term };
    });
  }
}

// ---------------------------------------------------------------------------
// Inclusion: does `general` match every application `specific` matches?

class Inclusion<S> {
  /** What each capture of the general list stands for in the specific one. */
  private readonly mapping = new Map<string, Term<S> | readonly Item<S>[]>();

  constructor(private readonly host: SpecificityHost<S>) {}

  private sameTerm(a: Term<S>, b: Term<S>): boolean {
    // A default repeating an earlier slot reuses its whole term, including
    // an array or tuple whose individual components are still open.
    if (a === b) return true;
    if (a.t !== b.t) {
      return false;
    }
    switch (a.t) {
      case 'wild': return false; // two wildcards need not agree
      case 'capture': return a.name === (b as typeof a).name;
      case 'fixed': return this.host.sameArgument(a.value, (b as typeof a).value);
      default: return false; // a repeated structure is not a finite fact
    }
  }

  term(general: Term<S>, specific: Term<S>): boolean {
    switch (general.t) {
      case 'wild':
        return true;
      case 'capture': {
        const seen = this.mapping.get(general.name);
        if (seen !== undefined) {
          // A repeated general capture is an equality the specific list must
          // guarantee: the same capture, or the same fixed argument.
          return !Array.isArray(seen) && this.sameTerm(seen as Term<S>, specific);
        }
        if (general.bound) {
          if (specific.t === 'fixed') {
            if (!this.host.satisfiesBound(specific.value, general.bound, new Map())) {
              return false;
            }
          } else if (specific.t !== 'capture' || !specific.bound || !this.host.boundIncludes(general.bound, specific.bound)) {
            return false;
          }
        }
        this.mapping.set(general.name, specific);
        return true;
      }
      case 'fixed':
        return specific.t === 'fixed' && this.host.sameArgument(specific.value, general.value);
      case 'app': {
        // A fixed application is compared by its arguments, as the matcher
        // compares a subject's.
        const other = specific.t === 'fixed' ? this.decompose(general.constructor, specific.value) : specific;
        return other !== null && other.t === 'app' && other.ctor === general.ctor
          && general.slots.every((slot, q) => this.slot(slot, other.slots[q]));
      }
      case 'array': {
        const parts = specific.t === 'fixed' ? this.host.arrayOf(specific.value) : null;
        const other: Term<S> | null = parts
          ? { t: 'array', extent: parts.Extent === 'dynamic' ? 'dynamic' : { t: 'fixed', value: parts.Extent }, element: { t: 'fixed', value: parts.Element } }
          : specific;
        return other.t === 'array'
          && (general.extent === 'dynamic' ? other.extent === 'dynamic' : other.extent !== 'dynamic' && this.term(general.extent, other.extent))
          && this.term(general.element, other.element);
      }
      case 'seq': {
        const elements = specific.t === 'fixed' ? this.host.sequenceOf(specific.value) : null;
        const other: Term<S> = elements ? { t: 'seq', items: elements.map((value) => ({ term: { t: 'fixed', value }, spread: false })) } : specific;
        return other.t === 'seq' && this.run(general.items, other.items);
      }
      case 'computed':
        // A forward computation is not among the finite facts: only the
        // identical node is known to agree.
        return specific.t === 'computed' && specific.node === general.node;
      default:
        return false;
    }
  }

  private decompose(constructor: NestedConstructor<S>, value: S): Term<S> | null {
    const args = constructor.argumentsOf(value);
    if (!args) {
      return null;
    }
    return {
      t: 'app',
      ctor: constructor.Name,
      constructor,
      slots: constructor.Parameters.map((p, q): Slot<S> => {
        if (!p.Variadic) {
          return { one: { t: 'fixed', value: args[q] } };
        }
        return { run: (this.host.sequenceOf(args[q]) ?? []).map((v) => ({ term: { t: 'fixed', value: v }, spread: false })) };
      }),
    };
  }

  slot(general: Slot<S>, specific: Slot<S> | undefined): boolean {
    if (!specific) {
      return false;
    }
    if ('one' in general) {
      return 'one' in specific && this.term(general.one, specific.one);
    }
    return 'run' in specific && this.run(general.run, specific.run);
  }

  private run(general: readonly Item<S>[], specific: readonly Item<S>[]): boolean {
    const spreadAt = general.findIndex((i) => i.spread);
    const specificSpreads = specific.filter((i) => i.spread).length;
    if (spreadAt < 0) {
      // A fixed-length general run includes only a fixed-length specific run.
      return specificSpreads === 0 && general.length === specific.length
        && general.every((g, i) => this.term(g.term, specific[i].term));
    }
    const after = general.length - spreadAt - 1;
    if (specific.length - specificSpreads < spreadAt + after && specificSpreads === 0) {
      return false;
    }
    const specificSpreadAt = specific.findIndex((i) => i.spread);
    // The ends must be fixed positions of the specific run, outside its own spread.
    if (specificSpreadAt >= 0 && (specificSpreadAt < spreadAt || specific.length - specificSpreadAt - 1 < after)) {
      return false;
    }
    for (let i = 0; i < spreadAt; i += 1) {
      if (!this.term(general[i].term, specific[i].term)) {
        return false;
      }
    }
    for (let i = 0; i < after; i += 1) {
      if (!this.term(general[spreadAt + 1 + i].term, specific[specific.length - after + i].term)) {
        return false;
      }
    }
    const middle = specific.slice(spreadAt, specific.length - after);
    const spread = general[spreadAt].term;
    if (spread.t === 'wild') {
      return true;
    }
    if (spread.t !== 'capture') {
      return false;
    }
    const seen = this.mapping.get(spread.name);
    if (seen !== undefined) {
      return Array.isArray(seen) && seen.length === middle.length && seen.every((s, i) => s.spread === middle[i].spread && this.sameTerm(s.term, middle[i].term));
    }
    this.mapping.set(spread.name, middle);
    return true;
  }
}

/** A specialization list with the primary it is read against. */
export interface SpecializationCase<S> {
  readonly List: ParseNode.TypeParameters;
  /** The declaration, reported with any diagnostic about the case. */
  readonly Declaration?: ParseNode;
  readonly Label?: string;
  readonly _slots?: Slot<S>[];
}

function slotsOf<S>(c: SpecializationCase<S>, primary: readonly PatternSlotParameter<S>[], host: SpecificityHost<S>, defaultOf?: RankingDefault<S>): Slot<S>[] {
  const entries = SpecializationPatternsOf(c.List);
  return new TermBuilder(host, c.List).slots(primary, entries, entries.map(() => undefined), defaultOf);
}

/**
 * Whether every application _specific_ matches is matched by _general_, over
 * the finite facts of specificity.
 */
export function PatternIncludes<S>(
  general: SpecializationCase<S>,
  specific: SpecializationCase<S>,
  primary: readonly PatternSlotParameter<S>[],
  host: SpecificityHost<S>,
  defaultOf?: RankingDefault<S>,
): boolean {
  const g = slotsOf(general, primary, host, defaultOf);
  const s = slotsOf(specific, primary, host, defaultOf);
  const inclusion = new Inclusion(host);
  return g.every((slot, q) => inclusion.slot(slot, s[q]));
}

export type Specificity = 'more' | 'less' | 'equal' | 'incomparable';

/** How _a_ compares with _b_: `more` specific, `less`, `equal` coverage, or `incomparable`. */
export function CompareSpecificity<S>(
  a: SpecializationCase<S>,
  b: SpecializationCase<S>,
  primary: readonly PatternSlotParameter<S>[],
  host: SpecificityHost<S>,
  defaultOf?: RankingDefault<S>,
): Specificity {
  const aInB = PatternIncludes(b, a, primary, host, defaultOf);
  const bInA = PatternIncludes(a, b, primary, host, defaultOf);
  if (aInB && bInA) {
    return 'equal';
  }
  if (aInB) {
    return 'more';
  }
  return bInA ? 'less' : 'incomparable';
}

export type SelectionResult<S> =
  | { readonly Kind: 'selected', readonly Case: SpecializationCase<S>, readonly Bindings: CaptureBindingRecord<S>[] }
  | { readonly Kind: 'none' }
  | { readonly Kind: 'ambiguous', readonly Cases: readonly SpecializationCase<S>[] };

/**
 * #sec-matching-specialization-lists: the unique most specific applicable case. A case
 * is chosen only when it is at least as specific as every other applicable
 * case; otherwise the maximal survivors are reported, so declaration order
 * never decides.
 */
export function SelectSpecialization<S>(
  cases: readonly SpecializationCase<S>[],
  primary: readonly PatternSlotParameter<S>[],
  bindings: readonly S[],
  host: SpecificityHost<S>,
  defaultOf?: (q: number, bindings: readonly S[]) => S | undefined,
): SelectionResult<S> {
  const applicable: { c: SpecializationCase<S>, b: CaptureBindingRecord<S>[] }[] = [];
  for (const c of cases) {
    const matched = MatchSpecializationList(c.List, primary, bindings, host, defaultOf);
    if (matched !== 'no-match') {
      applicable.push({ c, b: matched });
    }
  }
  return SelectApplicableSpecialization(applicable, primary, host, defaultOf && ((q) => defaultOf(q, bindings)));
}

/** Rank the matches remaining after declaration-specific filters have run. */
export function SelectApplicableSpecialization<S>(
  applicable: readonly { c: SpecializationCase<S>, b: CaptureBindingRecord<S>[] }[],
  primary: readonly PatternSlotParameter<S>[], host: SpecificityHost<S>, defaults?: RankingDefault<S>,
): SelectionResult<S> {
  if (applicable.length === 0) return { Kind: 'none' };
  const winner = applicable.find((x) => applicable.every((y) => x === y || CompareSpecificity(x.c, y.c, primary, host, defaults) === 'more'));
  if (winner) {
    return { Kind: 'selected', Case: winner.c, Bindings: winner.b };
  }
  const maximal = applicable.filter((x) => !applicable.some((y) => x !== y && CompareSpecificity(y.c, x.c, primary, host, defaults) === 'more'));
  return { Kind: 'ambiguous', Cases: maximal.map((x) => x.c) };
}

/**
 * Duplicate cases: two lists of equal coverage, by any capture names. A
 * replacement identical in coverage to another is a duplicate rather than a
 * fallback.
 */
export function FindDuplicateCases<S>(
  cases: readonly SpecializationCase<S>[],
  primary: readonly PatternSlotParameter<S>[],
  host: SpecificityHost<S>,
  defaultOf?: RankingDefault<S>,
): [SpecializationCase<S>, SpecializationCase<S>][] {
  const out: [SpecializationCase<S>, SpecializationCase<S>][] = [];
  for (let i = 0; i < cases.length; i += 1) {
    for (let j = i + 1; j < cases.length; j += 1) {
      if (CompareSpecificity(cases[i], cases[j], primary, host, defaultOf) === 'equal') {
        out.push([cases[i], cases[j]]);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Callable groups (#sec-callable-overload-contracts).

/** One declaration of a callable group: a function, method, or operator of one name. */
export interface CallableDeclaration<S> {
  readonly Node: ParseNode;
  readonly List: ParseNode.TypeParameters | null;
  readonly Label: string;
  /** The owner's parameters as slots, for a declaration whose list declares only parameters. */
  readonly Parameters?: readonly PatternSlotParameter<S>[];
  readonly DefaultOf?: RankingDefault<S>;
}

export interface CallableGroupHost<S> extends SpecificityHost<S> {
  /**
   * Whether a FIXED entry of a case may stand in _parameter_: the same kind,
   * and within its domain and bound: an owner accepts
   * only a case whose applications its contract admits.
   */
  admits(entry: ParseNode, parameter: PatternSlotParameter<S>): boolean;
  admitsValuePackRun?(entries: readonly ParseNode[], parameter: PatternSlotParameter<S>): boolean;
  /**
   * Whether some application of a STRUCTURAL entry - one containing a capture
   * or wildcard, `Box.<const E>` - could stand in _parameter_: at least its
   * kind. The entry is never evaluated.
   */
  admitsStructure(entry: ParseNode, parameter: PatternSlotParameter<S>): boolean;
}

export interface CallableGroup<S> {
  readonly Owners: readonly CallableDeclaration<S>[];
  /** Each attached pattern-only case, with the owner it attached to. */
  readonly Attached: readonly { readonly Case: CallableDeclaration<S>, readonly Owner: CallableDeclaration<S> }[];
  /** Pattern-only cases no owner accepts, and mixed lists, which never attach. */
  readonly Standalone: readonly CallableDeclaration<S>[];
  readonly Diagnostics: readonly SpecializationDiagnostic[];
}

/**
 * #sec-callable-overload-contracts: the callable cases an owner's `where`
 * clauses reject, as the checker decided them. Such a case does not attach:
 * it is a standalone case. The run time rebuilds a group's roles from the
 * same record, so both agree.
 */
const ownerClauseRejections = new WeakMap<object, WeakSet<object>>();
/**
 * #sec-specialization-lists: pairs of cases of one list whose clauses the
 * checker proved disjoint. No application satisfies both, so they are two
 * cases and not one declared twice.
 */
const disjointCases = new WeakMap<object, WeakSet<object>>();
export function RecordDisjointCases(a: object, b: object): void {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    let others = disjointCases.get(x);
    if (!others) {
      others = new WeakSet();
      disjointCases.set(x, others);
    }
    others.add(y);
  }
}
export function CasesAreDisjoint(a: object, b: object): boolean {
  return disjointCases.get(a)?.has(b) ?? false;
}
export function RecordOwnerClauseRejection(kase: object, owner: object): void {
  let owners = ownerClauseRejections.get(kase);
  if (!owners) {
    owners = new WeakSet();
    ownerClauseRejections.set(kase, owners);
  }
  owners.add(owner);
}
export function OwnerClausesRejected(kase: object, owner: object): boolean {
  return ownerClauseRejections.get(kase)?.has(owner) ?? false;
}

function accepts<S>(owner: CallableDeclaration<S>, declaration: CallableDeclaration<S>, host: CallableGroupHost<S>,
  ownerClausesReject?: (owner: CallableDeclaration<S>, declaration: CallableDeclaration<S>) => boolean): boolean {
  const list = declaration.List!;
  if (!acceptsStructure(owner, list, host)) return false;
  // The owner's clauses are part of its contract: a list they reject is no
  // more admitted than one its domain or bound rejects.
  return !(ownerClausesReject ? ownerClausesReject(owner, declaration) : OwnerClausesRejected(declaration.Node, owner.Node));
}

function acceptsStructure<S>(owner: CallableDeclaration<S>, list: ParseNode.TypeParameters, host: CallableGroupHost<S>): boolean {
  const terms = new TermBuilder(host, list);
  const parameters = owner.Parameters ?? [];
  const entries = SpecializationPatternsOf(list);
  const assigned = assignTypeArguments(parameters, entries, entries.map(() => undefined), () => true);
  if (!assigned.ok) {
    return false;
  }
  const capturedSlots = new Map<string, PatternSlotParameter<S>>();
  assigned.runs.forEach((run, q) => {
    for (const entry of run) {
      if (entry.type === 'CaptureBinding') capturedSlots.set(entry.BindingIdentifier.name, parameters[q]);
    }
  });
  for (const [q, run] of assigned.runs.entries()) {
    const slot = parameters[q];
    if (slot.Variadic && slot.Kind === 'value' && run.length && run.every((entry) => !isSpread(entry) && !terms.mentions(entry))
        && host.admitsValuePackRun && !host.admitsValuePackRun(run, slot)) return false;
  }
  return assigned.runs.every((run, q) => run.every((entry) => {
    // A capture or wildcard takes its slot's domain, so it fits any slot;
    // a nested application fits where its constructor's result could.
    if (entry.type === 'CaptureBinding' || bareName(entry) === '_') {
      return true;
    }
    const captured = capturedSlots.get(bareName(entry) ?? '');
    if (captured) {
      const slot = parameters[q];
      return captured.Kind === slot.Kind && (slot.Kind !== 'value' || captured.Domain === undefined
        || slot.Domain === undefined || host.sameArgument(captured.Domain, slot.Domain));
    }
    return terms.mentions(entry) ? host.admitsStructure(entry, parameters[q]) : host.admits(entry, parameters[q]);
  }));
}

/**
 * #sec-callable-overload-contracts, for the declarations of one name in one declaration
 * group. Owners are the declarations whose lists declare only parameters. A
 * pattern-only case attaches to the unique owner that accepts it; two
 * accepting owners are an error naming both; none leaves it standalone. A
 * mixed list carries its own labels and never attaches.
 */
export function GroupCallableDeclarations<S>(declarations: readonly CallableDeclaration<S>[], host: CallableGroupHost<S>, describe?: (domain: S) => string, isTypeDomain?: (domain: S) => boolean,
  ownerClausesReject?: (owner: CallableDeclaration<S>, declaration: CallableDeclaration<S>) => boolean): CallableGroup<S> {
  const owners = declarations.filter((d) => d.List?.ListKind === 'parameters');
  const attached: { Case: CallableDeclaration<S>, Owner: CallableDeclaration<S> }[] = [];
  const standalone: CallableDeclaration<S>[] = [];
  const diagnostics: SpecializationDiagnostic[] = [];
  for (const d of declarations) {
    if (d.List?.ListKind === 'mixed') {
      standalone.push(d);
      diagnostics.push(...ValidateSpecializationList(d.List, host, undefined, describe));
      continue;
    }
    if (d.List?.ListKind !== 'specialization') {
      continue;
    }
    const accepting = owners.filter((o) => accepts(o, d, host, ownerClausesReject));
    if (accepting.length > 1) {
      diagnostics.push({
        kind: 'two-owners',
        message: `${d.Label} is accepted by two owners, ${accepting[0].Label} and ${accepting[1].Label}; give it a distinct signature or name, since no rule chooses between them`,
        node: d.Node,
      });
      continue;
    }
    if (accepting.length === 1) {
      attached.push({ Case: d, Owner: accepting[0] });
      diagnostics.push(...ValidateSpecializationList(d.List, host, accepting[0].Parameters, describe, undefined, { isTypeDomain }));
      continue;
    }
    standalone.push(d);
    diagnostics.push(...ValidateSpecializationList(d.List, host, undefined, describe));
    // A capture's domain is inherited from its slot, and a standalone
    // case's top-level slots belong to no owner, so there is nothing to inherit.
    for (const entry of SpecializationPatternsOf(d.List)) {
      // #sec-capture-scope: a standalone case's top-level capture states its
      // domain, and one that states a value domain has no `extends` bound.
      if (entry.type === 'CaptureBinding' && entry.TypeParameterDomain && entry.TypeParameterConstraint) {
        const written = entry.TypeParameterDomain.sourceText.replace(/\s+/g, '');
        if (written !== 'type' && !(entry.IsVariadic && written === '[].<type>')) {
          const name = entry.BindingIdentifier.name;
          diagnostics.push({
            kind: 'value-bound',
            message: `\`const ${name}\` captures a value of \`${entry.TypeParameterDomain.sourceText}\`, and a value has no \`extends\` bound; narrow it with a \`where\` clause`,
            node: entry,
          });
        }
      }
      if (entry.type === 'CaptureBinding' && !entry.TypeParameterDomain) {
        const name = entry.BindingIdentifier.name;
        // A case its owner's clauses reject is told so: it has an owner, and
        // the clauses are why it stands alone.
        const refusing = owners.find((o) => acceptsStructure(o, d.List!, host));
        diagnostics.push({
          kind: 'no-slot-domain',
          message: refusing
            ? `\`const ${name}\` stands at the top of ${d.Label}, which the \`where\` clauses of ${refusing.Label} reject, so it is a standalone case and its slot has no domain to inherit; write a domain for \`const ${name}\`, or change a clause so that some application satisfies both`
            : `\`const ${name}\` stands at the top of ${d.Label}, which attaches to no owner, so its slot has no domain to inherit; write \`const ${name}: type\` or a value domain, or declare an owner`,
          node: entry,
        });
      }
    }
  }
  return { Owners: owners, Attached: attached, Standalone: standalone, Diagnostics: diagnostics };
}

/** Declaration checking can compare every pair. Application groups the same
 * declarations and ranks only the matches whose defaults have been reached. */
export function AnalyzeCallableGroup<S>(declarations: readonly CallableDeclaration<S>[], host: CallableGroupHost<S>, describe?: (domain: S) => string, isTypeDomain?: (domain: S) => boolean,
  ownerClausesReject?: (owner: CallableDeclaration<S>, declaration: CallableDeclaration<S>) => boolean,
  casesDisjoint?: (a: object, b: object) => boolean): CallableGroup<S> {
  const group = GroupCallableDeclarations(declarations, host, describe, isTypeDomain, ownerClausesReject);
  const diagnostics = [...group.Diagnostics];
  for (const owner of group.Owners) {
    const mine = group.Attached.filter((a) => a.Owner === owner).map((a) => ({ List: a.Case.List!, Declaration: a.Case.Node, Label: a.Case.Label }));
    for (const [a, b] of FindDuplicateCases(mine, owner.Parameters ?? [], host, owner.DefaultOf)) {
      // Two cases whose clauses no application satisfies together are not duplicates.
      // A case with no declaration is disjoint from nothing: none was recorded for it.
      const [first, second] = [a.Declaration, b.Declaration];
      if (first && second && (casesDisjoint ? casesDisjoint(first, second) : CasesAreDisjoint(first, second))) continue;
      diagnostics.push({ kind: 'duplicate', message: `${a.Label} and ${b.Label} specialize ${owner.Label} for the same applications`, node: b.Declaration });
    }
  }
  return { ...group, Diagnostics: diagnostics };
}

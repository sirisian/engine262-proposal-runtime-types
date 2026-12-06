import type { ParseNode } from '../parser/ParseNode.mts';
import { BoundNames } from '../static-semantics/BoundNames.mts';
import { TV } from '../static-semantics/TemplateStrings.mts';
import { PropName } from '../static-semantics/PropName.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { builtinTypeRecord } from './records.mts';
import { SpecializationPatternsOf } from './specialization-patterns.mts';
import { ContractFormalName, ContractFormals } from './contract-parameters.mts';

/** Fixed property occurrences and iterator ordinals are distinct steps in a binding path. */
export interface ContractPatternSubject {
  position: number;
  key: string | number;
  path: string;
  parent?: ContractPatternSubject;
  previous?: ContractPatternSubject;
  // The container of the first iterator, null for an iterator at the formal,
  // and absent for a path consisting solely of fixed properties.
  iteratorRoot?: ContractPatternSubject | null;
  element: ParseNode.BindingElementLike;
  name?: string;
  fallback?: string | number | bigint | boolean | null;
  fallbackName?: ParseNode.IdentifierReference;
  earlierBinding?: ContractPatternSubject;
  beforeInitialization?: boolean;
}

type Layout = {
  boundNames: string[];
  names: Map<string, ContractPatternSubject>;
  formals: Map<ParseNode, Map<string, ContractPatternSubject>>;
  leadingArrays: Map<ParseNode.ArrayBindingPattern, { formal: ParseNode, container?: ContractPatternSubject }>;
};

const layouts = new WeakMap<ParseNode, Layout>();
const propertySegments = new WeakMap<ParseNode.BindingElementLike, string>();
export function ContractPropertySegment(element: ParseNode.BindingElementLike): string | undefined {
  return propertySegments.get(element);
}

const nonliteral = Symbol('nonliteral default');

// A binding can compare these unannotated primitive defaults without a name
// lookup, a guest object allocation or a user call. The identifier undefined
// can be shadowed. The value of void applied to a literal is always undefined.
function literalFallback(node: ParseNode): ContractPatternSubject['fallback'] | typeof nonliteral {
  while (node.type === 'ParenthesizedExpression') node = node.Expression;
  switch (node.type) {
    case 'NullLiteral': return null;
    case 'BooleanLiteral':
    case 'StringLiteral': return node.value;
    case 'NumericLiteral': return node.Imaginary ? nonliteral : node.value;
    case 'TemplateLiteral':
      return node.ExpressionList.length === 0 ? TV(node.TemplateSpanList[0]) ?? nonliteral : nonliteral;
    case 'UnaryExpression': {
      if (node.operator !== 'void' && node.operator !== '-' && node.operator !== '+') return nonliteral;
      const value = literalFallback(node.UnaryExpression);
      if (value === nonliteral) return nonliteral;
      if (node.operator === 'void') return undefined;
      if (typeof value !== 'number' && typeof value !== 'bigint') return nonliteral;
      if (node.operator === '-') return -value;
      // Unary plus on a BigInt throws.
      return typeof value === 'number' ? value : nonliteral;
    }
    default: return nonliteral;
  }
}

/** A matching local has the same behavior on absence as well as presence.
 * SameValue distinguishes the signs of zero and the numeric domains. */
export function CorrespondingContractName(actual: ContractPatternSubject | undefined, subject: ContractPatternSubject) {
  return actual && !actual.fallbackName && !subject.fallbackName && Object.is(actual.fallback, subject.fallback)
    ? actual.name : undefined;
}

export function ContractPatternLayout(declaration: ParseNode): Layout {
  const known = layouts.get(declaration);
  if (known) return known;
  const layout: Layout = { boundNames: [], names: new Map(), formals: new Map(), leadingArrays: new Map() };
  ContractFormals(declaration).forEach((formal, position) => {
    if (!('BindingPattern' in formal) || !formal.BindingPattern) return;
    for (const bound of BoundNames(formal.BindingPattern)) layout.boundNames.push(bound.stringValue());
    const paths = new Map<string, ContractPatternSubject>();
    layout.formals.set(formal, paths);
    function add(subject: ContractPatternSubject, plainParent: boolean) {
      paths.set(subject.path, subject);
      const { element } = subject;
      const byValue = plainParent && !element.Ref && !element.TypeAnnotation;
      if (element.type === 'SingleNameBinding') {
        if (!byValue || element.TypedInitializer) return;
        if (element.Initializer) {
          const fallback = literalFallback(element.Initializer);
          if (fallback === nonliteral) {
            let source: ParseNode = element.Initializer;
            while (source.type === 'ParenthesizedExpression') source = source.Expression;
            if (source.type !== 'IdentifierReference') return;
            subject.fallbackName = source;
          } else subject.fallback = fallback;
        }
        subject.name = element.BindingIdentifier.name;
        layout.names.set(subject.name, subject);
      } else {
        visit(element.BindingPattern, subject, byValue && !element.Initializer);
      }
    }
    function visit(pattern: ParseNode.BindingPattern, parent?: ContractPatternSubject, plain = true) {
      const prefix = parent?.path ?? '';
      if (pattern.type === 'ArrayBindingPattern') {
        if (parent?.iteratorRoot === undefined) layout.leadingArrays.set(pattern, { formal, container: parent });
        const iteratorRoot = parent?.iteratorRoot === undefined ? parent ?? null : parent.iteratorRoot;
        pattern.BindingElementList.forEach((element, index) => {
          if (element.type !== 'Elision') {
            add({ position, key: index, path: prefix + '[' + index + ']', parent, iteratorRoot, element }, plain);
          }
        });
        return;
      }
      const seen = new Map<string, { property: ContractPatternSubject, count: number }>();
      for (const item of pattern.BindingPropertyList) {
        const element = item.type === 'BindingProperty' ? item.BindingElement : item;
        const key = item.type === 'SingleNameBinding' ? item.BindingIdentifier.name
          : item.PropertyName.type === 'NumericLiteral' ? String(item.PropertyName.value) : PropName(item.PropertyName);
        if (key === undefined) continue;
        const prior = seen.get(key);
        const count = (prior?.count ?? 0) + 1;
        // Length-prefix the key so punctuation in quoted keys remains unambiguous.
        const segment = '/' + key.length + ':' + key + '#' + count;
        propertySegments.set(element, segment);
        const property = { position, key, path: prefix + segment, parent, iteratorRoot: parent?.iteratorRoot,
          previous: prior?.property, element };
        seen.set(key, { property, count });
        add(property, plain);
      }
    }
    visit(formal.BindingPattern);
  });
  if ([...layout.names.values()].some((subject) => subject.fallbackName)) {
    const order = new Map<string, number>();
    const namedFormals = new Set<string>();
    for (const formal of ContractFormals(declaration)) {
      const name = ContractFormalName(formal);
      if (name) {
        namedFormals.add(name);
        order.set(name, order.size);
      } else if ('BindingPattern' in formal && formal.BindingPattern) {
        for (const bound of BoundNames(formal.BindingPattern)) order.set(bound.stringValue(), order.size);
      }
    }
    for (const [name, subject] of layout.names) {
      const reference = subject.fallbackName;
      if (!reference) continue;
      const binding = ResolveBindingDeclaration(reference, reference.name);
      if (binding?.kind !== 'parameter' || binding.node !== declaration) continue;
      if (order.get(reference.name)! >= order.get(name)!) subject.beforeInitialization = true;
      else if (!namedFormals.has(reference.name)) {
        const earlier = layout.names.get(reference.name);
        if (earlier) subject.earlierBinding = earlier;
        else {
          // The declaring expression needs a binding whose pattern has no
          // inherited projection. Keep the whole dependent operand opaque.
          layout.names.delete(name);
          subject.name = undefined;
        }
      }
    }
  }
  layouts.set(declaration, layout);
  return layout;
}

export interface DeclaringPattern {
  position: number;
  pattern: ParseNode.BindingPattern;
  rest?: { name: string, start: number };
  leaf?: ContractPatternSubject;
  names: readonly string[];
}

function byValuePattern(pattern: ParseNode.BindingPattern): boolean {
  const elements = pattern.type === 'ArrayBindingPattern'
    ? [...pattern.BindingElementList, pattern.BindingRestElement]
    : [...pattern.BindingPropertyList.map((p) => p.type === 'BindingProperty' ? p.BindingElement : p), pattern.BindingRestProperty];
  return elements.every((element) => !element || element.type === 'Elision' ||
    (!('Ref' in element && element.Ref) && !('TypeAnnotation' in element && element.TypeAnnotation)
      && !('TypedInitializer' in element && element.TypedInitializer)
      && (!('BindingPattern' in element) || !element.BindingPattern || byValuePattern(element.BindingPattern))));
}

const declaringPatterns = new WeakMap<ParseNode.WhereClause, readonly DeclaringPattern[]>();
export function DeclaringPatternsOf(clause: ParseNode.WhereClause): readonly DeclaringPattern[] {
  const known = declaringPatterns.get(clause);
  if (known) return known;
  const declaration = clause.parent as ParseNode;
  const layout = ContractPatternLayout(declaration);
  const result: DeclaringPattern[] = [];
  if (layout.boundNames.length > layout.names.size) {
    const used = new Set(LexicalFreeReferences(clause.RefinementPredicate).filter((ref) =>
      ResolveBindingDeclaration(ref, ref.name)?.node === declaration).map((ref) => ref.name));
    ContractFormals(declaration).forEach((formal, position) => {
      if (!('BindingPattern' in formal) || !formal.BindingPattern) return;
      const pattern = formal.BindingPattern;
      const names = BoundNames(pattern).map((key) => key.stringValue());
      const missing = names.filter((name) => used.has(name) && !layout.names.has(name));
      if (!missing.length || !byValuePattern(pattern)) return;
      const tail = pattern.type === 'ArrayBindingPattern' && pattern.BindingRestElement;
      const rest = tail && !tail.TypeAnnotation && !(tail as { Ref?: boolean }).Ref
        && missing.length === 1 && tail.BindingIdentifier?.name === missing[0]
        ? { name: missing[0], start: pattern.BindingElementList.length } : undefined;
      const paths = layout.formals.get(formal);
      const leaf = pattern.type === 'ObjectBindingPattern' && !pattern.BindingRestProperty && pattern.BindingPropertyList.length === 1
        && paths?.size === 1 ? paths.values().next().value : undefined;
      result.push({ position, pattern, names, rest, leaf: leaf?.element.type === 'SingleNameBinding' && !leaf.element.Ref && !leaf.element.TypeAnnotation ? leaf : undefined });
    });
  }
  declaringPatterns.set(clause, result);
  return result;
}

const clauseSubjects = new WeakMap<ParseNode.WhereClause, readonly ContractPatternSubject[]>();
export function ContractSubjectsOf(clause: ParseNode.WhereClause): readonly ContractPatternSubject[] {
  const known = clauseSubjects.get(clause);
  if (known) return known;
  const owner = clause.parent as ParseNode;
  const { names } = ContractPatternLayout(owner);
  let found: ContractPatternSubject[] = [];
  if (names.size) {
    const used = new Set(LexicalFreeReferences(clause.RefinementPredicate).filter((ref) =>
      names.has(ref.name) && ResolveBindingDeclaration(ref, ref.name)?.node === owner).map((ref) => ref.name));
    found = [...names.values()].filter((property) => used.has(property.name!));
  }
  clauseSubjects.set(clause, found);
  return found;
}

// A selected traversal might have to retain an earlier input before it is
// known whether a later default will read it. An unopened input stays lazy.
const possibleObservations = new WeakMap<ParseNode.WhereClause, readonly ContractPatternSubject[]>();
export function PotentialContractSubjects(clause: ParseNode.WhereClause): readonly ContractPatternSubject[] {
  const direct = ContractSubjectsOf(clause);
  if (!direct.some((subject) => subject.earlierBinding)) return direct;
  const known = possibleObservations.get(clause);
  if (known) return known;
  const subjects = new Set<ContractPatternSubject>();
  for (const subject of direct) {
    for (let part: ContractPatternSubject | undefined = subject; part && !subjects.has(part); part = part.earlierBinding) {
      subjects.add(part);
    }
  }
  const result = [...subjects];
  possibleObservations.set(clause, result);
  return result;
}

// Determine which reads of the selected pattern can supply this inherited
// clause. Planning depends only on syntax. Unrelated getter results need no
// extra reference in a suspended invocation.
const observedElements = new WeakMap<ParseNode, WeakMap<ParseNode.WhereClause, readonly ParseNode[]>>();
export function ObservedContractElements(implementation: ParseNode, clause: ParseNode.WhereClause): readonly ParseNode[] {
  let clauses = observedElements.get(implementation);
  if (!clauses) observedElements.set(implementation, clauses = new WeakMap());
  const known = clauses.get(clause);
  if (known) return known;
  const layout = ContractPatternLayout(implementation);
  const elements = new Set<ParseNode>();
  if (layout.formals.size) {
    const formals = ContractFormals(implementation);
    const variadic = formals.some((formal) => formal.type === 'BindingRestElement');
    for (const subject of PotentialContractSubjects(clause)) {
      // Iterator values come from the traversal, including positions the
      // selected method elides or collects into its rest array.
      const leading = subject.iteratorRoot === undefined ? subject : subject.iteratorRoot;
      if (!leading) continue;
      // Rest partitioning can move a trailing parameter to a different
      // argument position. The actual occurrence is selected during the call.
      const possible = variadic ? layout.formals.values() : [layout.formals.get(formals[subject.position])];
      for (const paths of possible) {
        if (!paths) continue;
        for (let part: ContractPatternSubject | undefined = leading; part; part = part.parent) {
          for (let occurrence: ContractPatternSubject | undefined = part; occurrence; occurrence = occurrence.previous) {
            const recorded = paths.get(occurrence.path);
            if (recorded) elements.add(recorded.element);
          }
        }
      }
    }
  }
  const result = [...elements];
  clauses.set(clause, result);
  return result;
}

const subjectReferences = new WeakMap<ParseNode.IdentifierReference, ContractPatternSubject | null>();
function subjectReference(ref: ParseNode.IdentifierReference): ContractPatternSubject | undefined {
  const known = subjectReferences.get(ref);
  if (known !== undefined) return known ?? undefined;
  const binding = ResolveBindingDeclaration(ref, ref.name);
  let property: ContractPatternSubject | undefined;
  if (binding?.kind === 'parameter') {
    let clause = ref.parent;
    while (clause && clause.type !== 'WhereClause') clause = clause.parent;
    // A method factory can close over an outer method's pattern binding.
    // Only a formal of the declaration stating this clause is positional.
    if (clause?.parent === binding.node) property = ContractPatternLayout(binding.node).names.get(ref.name);
  }
  subjectReferences.set(ref, property ?? null);
  return property;
}

// A capture is identified by the input it projects. For proofs, keep only
// paths and domains whose interpretation is fixed in both declarations.
const selectorPaths = new WeakMap<ParseNode.TypeParameters, Map<string, string | undefined>>();

function selectorPathsOf(list: ParseNode.TypeParameters) {
  const known = selectorPaths.get(list);
  if (known) return known;
  const paths = new Map<string, string | undefined>((list.Captures ?? []).map((p) => [p.BindingIdentifier.name, undefined]));
  const intrinsic = (node: ParseNode.TypeName) => {
    const ref = node.IdentifierReference;
    return !node.MemberNames.length && !ResolveBindingDeclaration(ref, ref.name) ? ref.name : undefined;
  };
  function visit(node: ParseNode, path: string, nested: boolean) {
    if (node.type === 'CaptureBinding') {
      const domain = node.TypeParameterDomain;
      const name = domain?.type === 'TypeReference' && !domain.TypeArguments ? intrinsic(domain.TypeName) : undefined;
      // A top-level capture without its own domain receives its owner's.
      if ((!domain && nested) || (name && builtinTypeRecord(name))) {
        paths.set(node.BindingIdentifier.name, JSON.stringify([path, name ?? null, node.Arity]));
      }
    } else if (node.type === 'ArrayType') {
      if (node.ArrayExtent) visit(node.ArrayExtent, path + '/extent', true);
      node.TypeArguments?.TypeArgumentList.forEach((item, i) => visit(item, path + '/element' + i, true));
    } else if (node.type === 'TypeReference' && node.TypeArguments) {
      const name = intrinsic(node.TypeName);
      if (!name || !['Map', 'Set', 'vector', 'int', 'uint', 'complex'].includes(name)) return;
      const items = node.TypeArguments.TypeArgumentList;
      // Named placement needs the constructor's declared parameter order.
      // A lone positional path never assumes an unknown label's position.
      if (items.some((p) => (p as { ArgumentName?: string, IsSpread?: boolean }).ArgumentName || (p as { IsSpread?: boolean }).IsSpread)) return;
      items.forEach((item, i) => visit(item, path + '/' + name + '/' + i, true));
    } else if (node.type === 'TupleType' && !node.TupleElementList.some((e) => e.Rest)) {
      node.TupleElementList.forEach((e, i) => visit(e.Type, path + '/tuple' + i, true));
    }
  }
  const patterns = SpecializationPatternsOf(list);
  let argument = 0, parameter = 0;
  const entries = (list.EntryKinds ?? patterns.map(() => 'argument')).map((kind) =>
    kind === 'argument' ? patterns[argument++] : list.TypeParameterList[parameter++]);
  const spread = entries.findIndex((e) => (e as { IsSpread?: boolean, IsVariadic?: boolean }).IsSpread || (e as { IsVariadic?: boolean }).IsVariadic);
  entries.forEach((item, i) => {
    const address = i === spread ? 'run' + i + '/' + (entries.length - 1 - i)
      : spread >= 0 && i > spread ? 'back' + (entries.length - i) : 'front' + i;
    visit(item, address, false);
  });
  selectorPaths.set(list, paths);
  return paths;
}

function selectorSubject(ref: ParseNode.IdentifierReference) {
  const binding = ResolveBindingDeclaration(ref, ref.name);
  if (binding?.kind !== 'type-parameter') return;
  const list = (binding.node as { TypeParameters?: ParseNode.TypeParameters }).TypeParameters;
  if (!list?.Captures?.length) return;
  let clause = ref.parent;
  while (clause && clause.type !== 'WhereClause') clause = clause.parent;
  if (clause?.parent !== binding.node) return;
  const paths = selectorPathsOf(list);
  if (paths.has(ref.name)) return { path: paths.get(ref.name) };
  return undefined;
}

export function SameContractSubject(a: ParseNode.IdentifierReference, b: ParseNode.IdentifierReference,
  leftPositions?: readonly number[], rightPositions?: readonly number[]): boolean | undefined {
  const left = subjectReference(a), right = subjectReference(b);
  if (!left && !right) {
    const x = selectorSubject(a), y = selectorSubject(b);
    if (x || y) return x?.path !== undefined && x.path === y?.path;
    return undefined;
  }
  return !!left && !!right && (leftPositions?.[left.position] ?? left.position) === (rightPositions?.[right.position] ?? right.position) && left.path === right.path
    && !left.fallbackName && !right.fallbackName && Object.is(left.fallback, right.fallback);
}

import type { ParseNode } from '../parser/ParseNode.mts';
import { BoundNames } from '../static-semantics/BoundNames.mts';
import { PropName } from '../static-semantics/PropName.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { ContractFormals } from './contract-parameters.mts';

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
      const plain = plainParent && !element.Initializer && !element.Ref && !element.TypeAnnotation;
      if (element.type === 'SingleNameBinding') {
        if (plain && !element.TypedInitializer) {
          subject.name = element.BindingIdentifier.name;
          layout.names.set(subject.name, subject);
        }
      } else {
        visit(element.BindingPattern, subject, plain);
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
  layouts.set(declaration, layout);
  return layout;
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
    for (const subject of ContractSubjectsOf(clause)) {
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

export function SameContractSubject(a: ParseNode.IdentifierReference, b: ParseNode.IdentifierReference): boolean | undefined {
  const left = subjectReference(a), right = subjectReference(b);
  if (!left && !right) return undefined;
  return !!left && !!right && left.position === right.position && left.path === right.path;
}

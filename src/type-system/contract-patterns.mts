import type { ParseNode } from '../parser/ParseNode.mts';
import { BoundNames } from '../static-semantics/BoundNames.mts';
import { PropName } from '../static-semantics/PropName.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { ContractFormals } from './contract-parameters.mts';

/** A positional subject is an object property path or an iterator element.
 * Numeric iterator positions and string property keys have disjoint paths. */
export interface ContractPatternSubject {
  position: number;
  key: string | number;
  path: string;
  parent?: ContractPatternSubject;
  previous?: ContractPatternSubject;
  element: ParseNode.BindingElementLike;
  name?: string;
}

type Layout = {
  boundNames: string[];
  names: Map<string, ContractPatternSubject>;
  formals: Map<ParseNode, Map<string, ContractPatternSubject>>;
};

const layouts = new WeakMap<ParseNode, Layout>();
export function ContractPatternLayout(declaration: ParseNode): Layout {
  const known = layouts.get(declaration);
  if (known) return known;
  const layout: Layout = { boundNames: [], names: new Map(), formals: new Map() };
  ContractFormals(declaration).forEach((formal, position) => {
    if (!('BindingPattern' in formal) || !formal.BindingPattern) return;
    for (const bound of BoundNames(formal.BindingPattern)) layout.boundNames.push(bound.stringValue());
    const paths = new Map<string, ContractPatternSubject>();
    layout.formals.set(formal, paths);
    if (formal.BindingPattern.type === 'ArrayBindingPattern') {
      const visit = (pattern: ParseNode.ArrayBindingPattern, parent?: ContractPatternSubject): void => {
        pattern.BindingElementList.forEach((element, index) => {
          if (element.type === 'Elision' || element.Initializer || element.Ref || element.TypeAnnotation) return;
          const path = (parent?.path ?? '') + '[' + index + ']';
          const subject: ContractPatternSubject = { position, key: index, path, parent, element };
          if (element.type === 'SingleNameBinding') {
            if (element.TypedInitializer) return;
            subject.name = element.BindingIdentifier.name;
            paths.set(path, subject);
            layout.names.set(subject.name, subject);
          } else if (element.BindingPattern.type === 'ArrayBindingPattern') {
            visit(element.BindingPattern, subject);
          }
        });
      };
      visit(formal.BindingPattern);
      return;
    }
    const visit = (pattern: ParseNode.ObjectBindingPattern, parent?: ContractPatternSubject): void => {
      const seen = new Map<string, { property: ContractPatternSubject, count: number }>();
      for (const item of pattern.BindingPropertyList) {
        const element = item.type === 'BindingProperty' ? item.BindingElement : item;
        const key = item.type === 'SingleNameBinding' ? item.BindingIdentifier.name
          : item.PropertyName.type === 'NumericLiteral' ? String(item.PropertyName.value) : PropName(item.PropertyName);
        if (key === undefined) continue;
        const prior = seen.get(key);
        const count = (prior?.count ?? 0) + 1;
        // Length-prefixing the key keeps delimiters in quoted property names unambiguous.
        const path = (parent?.path ?? '') + '/' + key.length + ':' + key + '#' + count;
        const property: ContractPatternSubject = { position, key, path, parent, previous: prior?.property, element };
        seen.set(key, { property, count });
        paths.set(path, property);
        // A default, conversion or borrow can produce a different local from
        // the observed property value. The raw observation still has this path.
        if (element.Initializer || element.Ref || element.TypeAnnotation) continue;
        if (element.type === 'SingleNameBinding') {
          if (element.TypedInitializer) continue;
          property.name = element.BindingIdentifier.name;
          layout.names.set(property.name, property);
        } else if (element.BindingPattern.type === 'ObjectBindingPattern') {
          visit(element.BindingPattern, property);
        }
      }
    };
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
      if (typeof subject.key === 'number') continue;
      // Rest partitioning can move a trailing parameter to a different
      // argument position. The actual occurrence is selected during the call.
      const possible = variadic ? layout.formals.values() : [layout.formals.get(formals[subject.position])];
      for (const paths of possible) {
        if (!paths) continue;
        for (let part: ContractPatternSubject | undefined = subject; part; part = part.parent) {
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

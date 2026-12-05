import type { ParseNode } from '../parser/ParseNode.mts';
import { BoundNames } from '../static-semantics/BoundNames.mts';
import { PropName } from '../static-semantics/PropName.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { ContractFormals } from './contract-parameters.mts';

/** A by-value object binding can name the same property observation in several
 * declarations. Keep its position, every key, and repeated uses of one key. */
export interface ContractProperty {
  position: number;
  key: string;
  path: string;
  parent?: ContractProperty;
  previous?: ContractProperty;
  element: ParseNode.BindingElementLike;
  name?: string;
}

type Layout = {
  boundNames: string[];
  names: Map<string, ContractProperty>;
  formals: Map<ParseNode, Map<string, ContractProperty>>;
};

const layouts = new WeakMap<ParseNode, Layout>();
export function ContractPropertyLayout(declaration: ParseNode): Layout {
  const known = layouts.get(declaration);
  if (known) return known;
  const layout: Layout = { boundNames: [], names: new Map(), formals: new Map() };
  ContractFormals(declaration).forEach((formal, position) => {
    if (!('BindingPattern' in formal) || !formal.BindingPattern) return;
    for (const bound of BoundNames(formal.BindingPattern)) layout.boundNames.push(bound.stringValue());
    if (formal.BindingPattern.type !== 'ObjectBindingPattern') return;
    const paths = new Map<string, ContractProperty>();
    layout.formals.set(formal, paths);
    const visit = (pattern: ParseNode.ObjectBindingPattern, parent?: ContractProperty): void => {
      const seen = new Map<string, { property: ContractProperty, count: number }>();
      for (const item of pattern.BindingPropertyList) {
        const element = item.type === 'BindingProperty' ? item.BindingElement : item;
        const key = item.type === 'SingleNameBinding' ? item.BindingIdentifier.name
          : item.PropertyName.type === 'NumericLiteral' ? String(item.PropertyName.value) : PropName(item.PropertyName);
        if (key === undefined) continue;
        const prior = seen.get(key);
        const count = (prior?.count ?? 0) + 1;
        // Length-prefixing the key keeps delimiters in quoted property names unambiguous.
        const path = (parent?.path ?? '') + '/' + key.length + ':' + key + '#' + count;
        const property: ContractProperty = { position, key, path, parent, previous: prior?.property, element };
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

const clauseProperties = new WeakMap<ParseNode.WhereClause, readonly ContractProperty[]>();
export function ContractPropertiesOf(clause: ParseNode.WhereClause): readonly ContractProperty[] {
  const known = clauseProperties.get(clause);
  if (known) return known;
  const owner = clause.parent as ParseNode;
  const { names } = ContractPropertyLayout(owner);
  let found: ContractProperty[] = [];
  if (names.size) {
    const used = new Set(LexicalFreeReferences(clause.RefinementPredicate).filter((ref) =>
      names.has(ref.name) && ResolveBindingDeclaration(ref, ref.name)?.node === owner).map((ref) => ref.name));
    found = [...names.values()].filter((property) => used.has(property.name!));
  }
  clauseProperties.set(clause, found);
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
  const layout = ContractPropertyLayout(implementation);
  const elements = new Set<ParseNode>();
  if (layout.formals.size) {
    const formals = ContractFormals(implementation);
    const variadic = formals.some((formal) => formal.type === 'BindingRestElement');
    for (const subject of ContractPropertiesOf(clause)) {
      // Rest partitioning can move a trailing parameter to a different
      // argument position. The actual occurrence is selected during the call.
      const possible = variadic ? layout.formals.values() : [layout.formals.get(formals[subject.position])];
      for (const paths of possible) {
        if (!paths) continue;
        for (let part: ContractProperty | undefined = subject; part; part = part.parent) {
          for (let occurrence: ContractProperty | undefined = part; occurrence; occurrence = occurrence.previous) {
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

const propertyReferences = new WeakMap<ParseNode.IdentifierReference, ContractProperty | null>();
function propertyReference(ref: ParseNode.IdentifierReference): ContractProperty | undefined {
  const known = propertyReferences.get(ref);
  if (known !== undefined) return known ?? undefined;
  const binding = ResolveBindingDeclaration(ref, ref.name);
  let property: ContractProperty | undefined;
  if (binding?.kind === 'parameter') {
    let clause = ref.parent;
    while (clause && clause.type !== 'WhereClause') clause = clause.parent;
    // A method factory can close over an outer method's pattern binding.
    // Only a formal of the declaration stating this clause is positional.
    if (clause?.parent === binding.node) property = ContractPropertyLayout(binding.node).names.get(ref.name);
  }
  propertyReferences.set(ref, property ?? null);
  return property;
}

export function SameContractProperty(a: ParseNode.IdentifierReference, b: ParseNode.IdentifierReference): boolean | undefined {
  const left = propertyReference(a), right = propertyReference(b);
  if (!left && !right) return undefined;
  return !!left && !!right && left.position === right.position && left.path === right.path;
}

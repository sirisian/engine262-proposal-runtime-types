import type { ParseNode } from '../parser/ParseNode.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration } from './compile-time-evaluability.mts';

/** Value parameter positions exclude a signature's leading receiver annotation. */
const formalLists = new WeakMap<ParseNode, readonly ParseNode[]>();
export function ContractFormals(declaration: ParseNode): readonly ParseNode[] {
  const known = formalLists.get(declaration);
  if (known) return known;
  const method = declaration as {
    UniqueFormalParameters?: readonly ParseNode[], FormalParameters?: readonly ParseNode[], FunctionTypeParameterList?: readonly ParseNode[],
  };
  const formals = (method.UniqueFormalParameters ?? method.FormalParameters ?? method.FunctionTypeParameterList ?? [])
    .filter((p) => p.type !== 'FunctionTypeParameter' || !p.IsThis);
  formalLists.set(declaration, formals);
  return formals;
}

export function ContractFormalName(formal: ParseNode | undefined): string | undefined {
  if (formal?.type === 'SingleNameBinding' || formal?.type === 'FunctionTypeParameter' || formal?.type === 'BindingRestElement') {
    return formal.BindingIdentifier?.name;
  }
  return undefined;
}

/** Consult the clause's own declaration, including in a stored specialization. */
const valueClauses = new WeakMap<ParseNode, boolean>();
export function ContractReadsCall(clause: ParseNode): boolean {
  const cached = valueClauses.get(clause);
  if (cached !== undefined) return cached;
  if (clause.type !== 'WhereClause') return false;
  const names = new Set(ContractFormals(clause.parent as ParseNode).map(ContractFormalName));
  const predicate = clause.RefinementPredicate;
  const containsReceiverOrResult = (node: unknown): boolean => {
    if (Array.isArray(node)) return node.some(containsReceiverOrResult);
    if (!node || typeof node !== 'object' || !('type' in node)) return false;
    if (node.type === 'ThisExpression' || node.type === 'ContractReturn' || node.type === 'SuperProperty') return true;
    return Object.entries(node).some(([key, value]) => key !== 'parent' && containsReceiverOrResult(value));
  };
  const reads = LexicalFreeReferences(predicate).some((reference) => {
    const binding = ResolveBindingDeclaration(reference, reference.name);
    return names.has(reference.name) || reference.name === 'arguments' || (binding?.kind === 'parameter' && binding.node === clause.parent);
  })
    || containsReceiverOrResult(predicate);
  valueClauses.set(clause, reads);
  return reads;
}

export type ContractCaptureComparison = (left: ParseNode.IdentifierReference, right: ParseNode.IdentifierReference) => boolean;

/** Compare syntax and binding identities together. A selector, literal or
 * nested local keeps its meaning when a surrounding method parameter is renamed. */
export function SameContractPredicate(left: ParseNode, right: ParseNode,
  leftNames: readonly string[], rightNames: readonly string[], sameCapture: ContractCaptureComparison,
  sameContext?: (left: ParseNode, right: ParseNode) => boolean): boolean {
  const leftFree = new Set<ParseNode>(LexicalFreeReferences(left));
  const rightFree = new Set<ParseNode>(LexicalFreeReferences(right));
  const skip = new Set(['parent', 'sourceText', 'strict', 'location']);
  const same = (a: unknown, b: unknown): boolean => {
    if (Object.is(a, b) && (!a || typeof a !== 'object')) return true;
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(b)) return false;
    const x = a as ParseNode;
    const y = b as ParseNode;
    if (x.type !== y.type) return false;
    if (sameContext && (x.type === 'PrivateIdentifier' || x.type === 'SuperProperty' || x.type === 'SuperCall')
      && !sameContext(x, y)) return false;
    if (x.type === 'IdentifierReference' && y.type === 'IdentifierReference') {
      if (!leftFree.has(x) || !rightFree.has(y)) return leftFree.has(x) === rightFree.has(y) && x.name === y.name;
      if (x.parent?.type === 'PropertyDefinition' && !x.parent.PropertyName && x.name !== y.name) return false;
      const i = leftNames.indexOf(x.name);
      const j = rightNames.indexOf(y.name);
      if (i >= 0 || j >= 0) return i === j;
      return sameCapture(x, y);
    }
    const keys = Object.keys(a).filter((k) => !skip.has(k));
    return keys.length === Object.keys(b).filter((k) => !skip.has(k)).length
      && keys.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)));
  };
  return same(left, right);
}

export function SameContractCapture(source: ParseNode.IdentifierReference, target: ParseNode.IdentifierReference,
  ownerRenames: ReadonlyMap<string, string>): boolean {
  const from = ResolveBindingDeclaration(source, source.name);
  const to = ResolveBindingDeclaration(target, target.name);
  if (from?.kind === 'type-parameter' && to?.kind === 'type-parameter' && ownerRenames.get(source.name) === target.name) return true;
  return source.name === target.name && from?.node === to?.node;
}

/** Whether a clause's predicate names `return`, so that it can be judged only once a result exists. */
const predicatesNamingReturn = new WeakMap<object, boolean>();
export function PredicateNamesReturn(predicate: object): boolean {
  const known = predicatesNamingReturn.get(predicate);
  if (known !== undefined) return known;
  let found = false;
  const visit = (value: unknown): void => {
    if (found || !value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const node = value as { type?: unknown };
    if (typeof node.type !== 'string') return;
    if (node.type === 'ContractReturn') {
      found = true;
      return;
    }
    for (const [key, child] of Object.entries(node)) if (!['parent', 'location', 'sourceText', 'strict'].includes(key)) visit(child);
  };
  visit(predicate);
  predicatesNamingReturn.set(predicate, found);
  return found;
}

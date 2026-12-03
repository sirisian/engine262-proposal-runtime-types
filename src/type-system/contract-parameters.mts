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

/** Compare syntax and binding identities together. A selector, literal or
 * nested local keeps its meaning when a surrounding method parameter is renamed. */
export function SameContractPredicate(left: ParseNode, right: ParseNode,
  leftNames: readonly string[], rightNames: readonly string[], ownerRenames: ReadonlyMap<string, string>): boolean {
  const leftFree = new Set<ParseNode>(LexicalFreeReferences(left));
  const rightFree = new Set<ParseNode>(LexicalFreeReferences(right));
  const skip = new Set(['parent', 'sourceText', 'strict', 'location']);
  const same = (a: unknown, b: unknown): boolean => {
    if (Object.is(a, b)) return true;
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(b)) return false;
    const x = a as ParseNode;
    const y = b as ParseNode;
    if (x.type !== y.type) return false;
    if (x.type === 'IdentifierReference' && y.type === 'IdentifierReference') {
      if (!leftFree.has(x) || !rightFree.has(y)) return leftFree.has(x) === rightFree.has(y) && x.name === y.name;
      if (x.parent?.type === 'PropertyDefinition' && !x.parent.PropertyName && x.name !== y.name) return false;
      const i = leftNames.indexOf(x.name);
      const j = rightNames.indexOf(y.name);
      if (i >= 0 || j >= 0) return i === j;
      return SameContractCapture(x, y, ownerRenames);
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

import type { ParseNode } from '../parser/ParseNode.mts';
import { ReferenceFunction } from './reference-permissions.mts';

/**
 * The bindings that a source text doesn't show: those of an object that a `with`
 * statement names, and those that code run by a direct `eval` adds to the
 * function around the call, where that is sloppy mode code.
 */
type AnyNode = ParseNode & Record<string, unknown>;
const isNode = (value: unknown): value is AnyNode => !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';

const dynamicScopes = new WeakMap<ParseNode, ReadonlySet<ParseNode | null>>();
/** The `with` statements of a source text, and the functions that a direct `eval` in sloppy mode code can add variables to. */
function dynamicScopesOf(root: ParseNode): ReadonlySet<ParseNode | null> {
  const known = dynamicScopes.get(root);
  if (known) return known;
  const found = new Set<ParseNode | null>();
  const pending: AnyNode[] = [root as AnyNode];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.type === 'WithStatement') found.add(node);
    if (node.type === 'CallExpression') {
      let callee = node.CallExpression as ParseNode;
      while (callee.type === 'ParenthesizedExpression') callee = callee.Expression;
      if (callee.type === 'IdentifierReference' && callee.name === 'eval' && !callee.strict) found.add(ReferenceFunction(callee));
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent' || key === 'location' || key === 'sourceText') continue;
      for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) pending.push(child);
    }
  }
  dynamicScopes.set(root, found);
  return found;
}

/**
 * Whether evaluation can find a nearer binding of the name that _reference_ reads
 * than _declaration_, which the source text gives it.
 */
export function MayFindNearerBinding(reference: ParseNode, declaration: ParseNode | undefined): boolean {
  let root = reference;
  while (root.parent) root = root.parent;
  const dynamic = dynamicScopesOf(root);
  if (dynamic.size === 0) return false;
  const around = new Set<ParseNode>();
  for (let at = declaration; at; at = at.parent) around.add(at);
  for (let child = reference, scope = reference.parent; scope && !around.has(scope); child = scope, scope = scope.parent) {
    if (dynamic.has(scope) && (scope.type !== 'WithStatement' || child === scope.Statement)) return true;
  }
  return false;
}

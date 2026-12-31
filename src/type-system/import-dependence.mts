import type { ParseNode } from '../parser/ParseNode.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { IsPartialDeclaration } from './partial-types.mts';

/**
 * proposal-runtime-types #sec-module-type-checking-order: a judgment that needs what an
 * import gives waits until the module is linked. What an import gives reaches a judgment
 * through names: those that a top-level item mentions, and those that the items which
 * declare them mention. An item that stores to a variable can give it such a value too.
 * An item that reaches no import this way is judged before linking.
 */
export function DependsOnImports(module: ParseNode.Module): (node: ParseNode) => boolean {
  const itemOf = (node: ParseNode): ParseNode | undefined => {
    let at: ParseNode | undefined = node;
    while (at?.parent && at.parent.type !== 'ModuleBody' && at.parent !== module) at = at.parent;
    return at?.parent ? at : undefined;
  };
  const dependent = new Set<ParseNode>();
  /** The items that depend on an item where it depends on an import. */
  const followers = new Map<ParseNode, Set<ParseNode>>();
  const pending: ParseNode[] = [];
  const mark = (item: ParseNode): void => {
    if (dependent.has(item)) return;
    dependent.add(item);
    pending.push(item);
  };
  for (const item of (module.ModuleBody?.ModuleItemList ?? []) as readonly ParseNode[]) {
    if (item.type === 'ImportDeclaration') continue;
    for (const reference of LexicalFreeReferences(item)) {
      const binding = ResolveBindingDeclaration(reference, reference.name);
      if (binding?.kind === 'import') mark(item);
      const declaring = binding && itemOf(binding.node);
      if (!declaring || declaring === item) continue;
      const follow = (from: ParseNode, to: ParseNode): void => {
        if (!followers.has(from)) followers.set(from, new Set());
        followers.get(from)!.add(to);
      };
      follow(declaring, item);
      if (binding.kind === 'let' || binding.kind === 'var') follow(item, declaring);
    }
  }
  while (pending.length > 0) followers.get(pending.pop()!)?.forEach(mark);
  // A `meta` or `primitive` block and a `partial` declaration say something of a type wherever it is used.
  const reachesAll = [...dependent].some((item) => {
    const declaration = item.type === 'ExportDeclaration' ? item.Declaration ?? item.ClassDeclaration ?? item : item;
    return declaration.type === 'MetaDeclaration' || declaration.type === 'PrimitiveOperatorDeclaration' || IsPartialDeclaration(declaration);
  });
  return (node) => {
    const item = itemOf(node);
    return item && !reachesAll ? dependent.has(item) : dependent.size > 0;
  };
}

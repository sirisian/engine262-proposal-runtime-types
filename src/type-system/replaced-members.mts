import type { ParseNode } from '../parser/ParseNode.mts';

type AnyNode = ParseNode & Record<string, unknown>;
/** A member of an object that code replaces, where the source names its key. */
export interface ReplacedMember { readonly object: ParseNode, readonly key: string }
/** How the keys `Symbol.hasInstance` and `Symbol.iterator` are written here. No other key starts with two `@`. */
export const HasInstanceKey = '@@hasInstance';
export const IteratorKey = '@@iterator';

const isNode = (value: unknown): value is AnyNode => !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';
const unwrap = (node: ParseNode): ParseNode => {
  while (node.type === 'ParenthesizedExpression') node = node.Expression;
  return node;
};
const symbolHook = (node: ParseNode): string | null => {
  const holder = node.type === 'MemberExpression' ? unwrap(node.MemberExpression) : undefined;
  if (holder?.type !== 'IdentifierReference' || holder.name !== 'Symbol') return null;
  const { IdentifierName: name } = node as ParseNode.MemberExpression;
  return name?.name === 'hasInstance' ? HasInstanceKey : name?.name === 'iterator' ? IteratorKey : null;
};
const keyOf = (node: ParseNode | undefined): string | null => {
  const key = node && unwrap(node);
  if (key?.type === 'StringLiteral') return key.value;
  return key ? symbolHook(key) : null;
};

/** The calls that replace a member of their first argument, and whether the second names it or is an object with the members. */
const replacing: Record<string, Record<string, 'key' | 'object'>> = {
  Object: { defineProperty: 'key', defineProperties: 'object', assign: 'object' },
  Reflect: { defineProperty: 'key', set: 'key', deleteProperty: 'key' },
};

/** The members that a source text is seen to replace, by a store, a deletion, or a call of a built-in that defines one. */
export function ReplacedMembers(root: ParseNode): readonly ReplacedMember[] {
  const found: ReplacedMember[] = [];
  const replace = (object: ParseNode, key: string | null): void => {
    if (key !== null) found.push({ object, key });
  };
  const store = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(store);
      return;
    }
    if (!isNode(value)) return;
    const node = unwrap(value);
    switch (node.type) {
      case 'MemberExpression':
        replace(node.MemberExpression, node.IdentifierName ? node.IdentifierName.name : keyOf(node.Expression ?? undefined));
        break;
      case 'AssignmentExpression': store(node.LeftHandSideExpression); break;
      case 'ArrayLiteral': store(node.ElementList); break;
      case 'ObjectLiteral': store(node.PropertyDefinitionList); break;
      case 'PropertyDefinition': case 'SpreadElement': case 'AssignmentRestElement': store((node as unknown as AnyNode).AssignmentExpression); break;
      default: break;
    }
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!isNode(value)) return;
    if (value.type === 'AssignmentExpression' || value.type === 'ForInStatement' || value.type === 'ForOfStatement' || value.type === 'ForAwaitStatement') {
      store(value.LeftHandSideExpression);
    } else if (value.type === 'UpdateExpression') store(value.LeftHandSideExpression ?? value.UnaryExpression);
    else if (value.type === 'UnaryExpression' && value.operator === 'delete') store(value.UnaryExpression);
    else if (value.type === 'CallExpression') {
      const callee = unwrap(value.CallExpression as ParseNode);
      const object = callee.type === 'MemberExpression' ? unwrap(callee.MemberExpression) : undefined;
      const named = object?.type === 'IdentifierReference' && callee.type === 'MemberExpression' ? replacing[object.name]?.[callee.IdentifierName?.name ?? ''] : undefined;
      const [target, second] = value.Arguments as readonly ParseNode[];
      if (named === 'key' && target) replace(target, keyOf(second));
      else if (named && target && second && unwrap(second).type === 'ObjectLiteral') {
        for (const member of (unwrap(second) as unknown as { PropertyDefinitionList: readonly AnyNode[] }).PropertyDefinitionList) {
          const name = (member.PropertyName ?? member.ClassElementName) as { type?: string, name?: string, value?: unknown, ComputedPropertyName?: ParseNode } | null | undefined;
          replace(target, name?.type === 'IdentifierName' ? name.name! : name?.type === 'StringLiteral' ? String(name.value) : keyOf(name?.ComputedPropertyName));
        }
      }
    }
    for (const [key, child] of Object.entries(value)) if (!['parent', 'location', 'strict', 'sourceText'].includes(key)) visit(child);
  };
  visit(root);
  return found;
}

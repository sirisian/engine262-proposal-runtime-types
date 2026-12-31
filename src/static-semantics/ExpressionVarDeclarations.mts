import type { ParseNode } from '../parser/ParseNode.mts';
import { VarScopedDeclarations, type VarScopedDeclaration } from './all.mts';

type Node = ParseNode & Record<string, unknown>;
const skipped = new Set(['parent', 'location', 'strict', 'sourceText']);
const found = new WeakMap<ParseNode, readonly VarScopedDeclaration[]>();

/** The expression in the name of a class element or method, which is evaluated around it. */
const computedKey = (node: Node): unknown => {
  const name = (node.ClassElementName ?? node.PropertyName) as Node | null | undefined;
  return name?.ComputedPropertyName;
};

/**
 * #sec-do-expressions: the `var` declarations that stand in the expressions of
 * _code_, in the block of a `do` expression or of an arm of a `match`. They
 * belong to the code around the expression, up to the function, the field
 * initializer or the static block that contains it. A `do *` has a body of its
 * own, and a `constant` block a scope of its own. _code_ is a body, a program
 * or a block, or the expression that initializes a field.
 */
export function ExpressionVarDeclarations(code: ParseNode, initializer = false): readonly VarScopedDeclaration[] {
  const known = found.get(code);
  if (known) return known;
  const declarations: VarScopedDeclaration[] = [];
  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const node = value as Node;
    if (typeof node.type !== 'string' || node.type === 'ConstantExpression') return;
    if (/Function|Generator|Method(Definition)?$|^ClassStaticBlock$|^FieldDefinition$/.test(node.type)) {
      visit(node.Decorators);
      visit(computedKey(node));
      return;
    }
    if (node.type === 'DoExpression') {
      if (node.star) return;
      declarations.push(...VarScopedDeclarations(node.Block as ParseNode));
    } else if (node.type === 'MatchClause' && node.IsBlock) {
      declarations.push(...VarScopedDeclarations(node.Body as ParseNode));
    }
    visitParts(node);
  };
  const visitParts = (node: Node): void => {
    for (const key of Object.keys(node)) {
      if (!skipped.has(key)) visit(node[key]);
    }
  };
  if (initializer) visit(code);
  else visitParts(code as Node);
  found.set(code, declarations);
  return declarations;
}

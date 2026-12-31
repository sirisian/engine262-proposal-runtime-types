import type { ParseNode } from '../parser/ParseNode.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { IsLexicalDeclaration } from './resource-declarations.mts';

type AnyNode = ParseNode & Record<string, unknown>;
const isNode = (value: unknown): value is AnyNode => !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';
const unwrap = (node: ParseNode): ParseNode => {
  while (node.type === 'ParenthesizedExpression') node = node.Expression;
  return node;
};
const operators = new Set(['AdditiveExpression', 'MultiplicativeExpression', 'ExponentiationExpression', 'ShiftExpression', 'BitwiseANDExpression', 'BitwiseORExpression',
  'BitwiseXORExpression', 'RelationalExpression', 'EqualityExpression', 'LogicalANDExpression', 'LogicalORExpression', 'CoalesceExpression', 'ConditionalExpression']);

/**
 * Whether an expression without a type can still only be a primitive: a
 * literal, the result of an operator on primitives, or a variable of this source
 * text that gets nothing else, as the counter of `for (let i = 0; i < n; i += 1)`
 * does. _plain_ answers for an expression with a type.
 */
export function PlainValues(root: ParseNode): (expression: ParseNode, plain: (expression: ParseNode) => boolean) => boolean {
  // What each variable gets, by its declaration, with *null* where that is not one expression.
  let stores: Map<ParseNode, Map<string, (ParseNode | null)[]>> | undefined;
  let open = false;
  const collect = (): Map<ParseNode, Map<string, (ParseNode | null)[]>> => {
    const found = new Map<ParseNode, Map<string, (ParseNode | null)[]>>();
    const add = (name: ParseNode & { name: string }, value: ParseNode | null): void => {
      const node = ResolveBindingDeclaration(name, name.name)?.node;
      if (!node) return;
      const names = found.get(node) ?? new Map<string, (ParseNode | null)[]>();
      found.set(node, names);
      names.set(name.name, [...names.get(name.name) ?? [], value]);
    };
    const unknown = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(unknown);
      else if (isNode(value)) {
        if (value.type === 'IdentifierReference') add(value as ParseNode.IdentifierReference, null);
        for (const [key, child] of Object.entries(value)) if (!['parent', 'location', 'sourceText'].includes(key)) unknown(child);
      }
    };
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(visit);
        return;
      }
      if (!isNode(value)) return;
      if (value.type === 'AssignmentExpression' || value.type === 'UpdateExpression') {
        const target = unwrap((value.LeftHandSideExpression ?? value.UnaryExpression) as ParseNode);
        if (target.type === 'IdentifierReference') add(target, value);
        else if (target.type !== 'MemberExpression') unknown(target);
      } else if (value.type === 'ForInStatement' || value.type === 'ForOfStatement' || value.type === 'ForAwaitStatement') unknown(value.LeftHandSideExpression);
      else if (value.type === 'CallExpression' && unwrap(value.CallExpression as ParseNode).type === 'IdentifierReference'
        && (unwrap(value.CallExpression as ParseNode) as ParseNode.IdentifierReference).name === 'eval') open = true;
      for (const [key, child] of Object.entries(value)) if (!['parent', 'location', 'sourceText', 'strict'].includes(key)) visit(child);
    };
    visit(root);
    return found;
  };
  /** A variable that another Script can store to is not one of this source text. */
  const local = (declaration: ParseNode): boolean => {
    if (root.type !== 'Script') return true;
    for (let at = declaration.parent; at && at !== root; at = at.parent) {
      if (/^(Block|For|CaseBlock|Catch|FunctionBody|ConciseBody|GeneratorBody|AsyncBody|AsyncGeneratorBody|ClassStaticBlockBody)/.test(at.type)) return true;
    }
    return false;
  };
  const judge = (expression: ParseNode, plain: (expression: ParseNode) => boolean, seen: Set<string>): boolean => {
    const node = unwrap(expression) as AnyNode;
    const of = (value: unknown): boolean => !value || (isNode(value) && judge(value, plain, seen));
    if (['NumericLiteral', 'BigIntLiteral', 'StringLiteral', 'BooleanLiteral', 'NullLiteral', 'TemplateLiteral'].includes(node.type)) return true;
    if (node.type === 'UnaryExpression') return ['typeof', 'void', '!'].includes(node.operator as string) || (['+', '-', '~'].includes(node.operator as string) && of(node.UnaryExpression));
    if (node.type === 'UpdateExpression') return of(node.LeftHandSideExpression ?? node.UnaryExpression);
    if (node.type === 'AssignmentExpression') return of(node.AssignmentExpression) && (node.AssignmentOperator === '=' || of(node.LeftHandSideExpression));
    if (node.type === 'CommaOperator') return of((node.ExpressionList as readonly ParseNode[]).at(-1));
    if (node.type === 'RelationalExpression' && (node.operator === 'instanceof' || node.operator === 'in')) return true;
    if (operators.has(node.type)) {
      return Object.entries(node).every(([key, child]) => ['parent', 'location', 'sourceText'].includes(key) || !isNode(child)
        || (node.type === 'ConditionalExpression' && key === 'ShortCircuitExpression') || of(child));
    }
    if (node.type !== 'IdentifierReference') return plain(node);
    const declaration = ResolveBindingDeclaration(node, node.name as string);
    if (!declaration) return node.name === 'undefined' || plain(node);
    // The head of a `for` declares its variables together.
    const binding = (IsLexicalDeclaration(declaration.node) ? declaration.node.BindingList.find((each) => each.BindingIdentifier?.name === node.name) ?? declaration.node
      : declaration.node) as AnyNode;
    if (!['const', 'let', 'var'].includes(declaration.kind) || (binding.type !== 'LexicalBinding' && binding.type !== 'VariableDeclaration')
      || binding.TypeAnnotation || binding.TypedInitializer || binding.Ref || !binding.BindingIdentifier || !local(binding)) return plain(node);
    const key = `${node.name}:${(binding.location as { startIndex?: number } | undefined)?.startIndex ?? ''}`;
    if (seen.has(key)) return true;
    seen.add(key);
    stores ??= collect();
    if (open) return plain(node);
    const values = [binding.Initializer as ParseNode | null | undefined, ...stores.get(declaration.node)?.get(node.name as string) ?? []];
    return values.every((value, index) => (index === 0 ? of(value) : !!value && of(value)));
  };
  return (expression, plain) => judge(expression, plain, new Set());
}

import type { ParseNode } from '../parser/ParseNode.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';

// #sec-specialization-lists: a constructor can return an object other than the
// one it was called for. The source shows that what it returns is an instance of
// its class all the same where that is `this`, a proxy of an instance, or a place
// that is only ever given instances, as the variable of a singleton is.

/** The object that the constructor was called for, which a class that extends this one makes its own, or an instance of the class. */
export type ReturnedInstance = 'receiver' | 'instance';

type Class = ParseNode.ClassDeclaration | ParseNode.ClassExpression;
type AnyNode = ParseNode & Record<string, unknown>;

/** The nodes that give `this` a meaning of their own. */
const ownReceiver = /(?:Function|Generator)(?:Declaration|Expression)$|^(?:MethodDefinition|OperatorDefinition|ClassStaticBlock|FieldDefinition)$/;
const skipped = new Set(['parent', 'location', 'strict', 'sourceText', 'TypeAnnotation', 'TypeParameters', 'TypeArguments']);
const isNode = (value: unknown): value is AnyNode => !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';
const unwrap = (node: ParseNode): AnyNode => {
  while (node.type === 'ParenthesizedExpression') node = node.Expression;
  return node as AnyNode;
};
const elementsOf = (cls: Class): readonly AnyNode[] => (cls.ClassTail.ClassBody ?? []) as readonly AnyNode[];
const privateName = (node: AnyNode | undefined): string | undefined => (node?.PrivateIdentifier as { name: string } | null | undefined)?.name;
const declaredPrivate = (element: AnyNode): string | undefined => {
  const key = element.ClassElementName as { type: string, name?: string } | null | undefined;
  return key?.type === 'PrivateIdentifier' ? key.name : undefined;
};

/** Whether some node of a tree answers yes. */
function someNode(value: unknown, test: (node: AnyNode) => boolean): boolean {
  if (Array.isArray(value)) return value.some((child) => someNode(child, test));
  if (!isNode(value)) return false;
  return test(value) || Object.entries(value).some(([key, child]) => !skipped.has(key) && someNode(child, test));
}

/** What `this` is at a position within a class: an instance, the class itself, or something that a caller chooses. */
function receiverAt(node: ParseNode, cls: Class): 'instance' | 'class' | undefined {
  for (let at = node.parent as AnyNode | undefined; at; at = at.parent as AnyNode | undefined) {
    if (at.type === 'ArrowFunction' || at.type === 'AsyncArrowFunction') continue;
    const element = at.parent as unknown === cls || (at.parent as { type?: string } | undefined)?.type === 'ClassTail' && at.parent!.parent === cls;
    if (element && at.type === 'ClassStaticBlock') return 'class';
    if (element && at.type === 'FieldDefinition') return at.static ? 'class' : 'instance';
    if (element && at.type === 'MethodDefinition') {
      if (at.static) return 'class';
      return (at.ClassElementName as { name?: string } | null)?.name === 'constructor' ? 'instance' : undefined;
    }
    if (ownReceiver.test(at.type)) return undefined;
  }
  return undefined;
}

const nullish = (node: AnyNode): boolean => node.type === 'NullLiteral' || (node.type === 'UnaryExpression' && node.operator === 'void')
  || (node.type === 'IdentifierReference' && node.name === 'undefined' && !ResolveBindingDeclaration(node, 'undefined'));

/** Whether every value that a place is given is an instance or stands for none. */
function givenInstances(place: AnyNode, cls: Class, asking: ReadonlySet<ParseNode>): boolean {
  const accepts = (value: unknown): boolean => {
    if (value === undefined || value === null) return true;
    const node = unwrap(value as ParseNode);
    return nullish(node) || !!InstanceReturned(node, cls, asking);
  };
  const hidden = privateName(place);
  let region: ParseNode;
  let named: (node: AnyNode) => boolean;
  if (hidden !== undefined) {
    const declared = elementsOf(cls).filter((element) => declaredPrivate(element) === hidden);
    if (declared.length !== 1 || declared[0]!.type !== 'FieldDefinition' || !accepts(declared[0]!.Initializer)) return false;
    region = cls;
    named = (node) => node.type === 'MemberExpression' && privateName(node) === hidden;
    // A class inside this one can have a member of the same name.
    if (someNode(elementsOf(cls), (node) => (node.type === 'ClassDeclaration' || node.type === 'ClassExpression')
      && elementsOf(node as unknown as Class).some((element) => declaredPrivate(element) === hidden))) return false;
  } else {
    const { name } = place as unknown as ParseNode.IdentifierReference;
    const declaration = ResolveBindingDeclaration(place, name);
    if (!declaration || (declaration.kind !== 'let' && declaration.kind !== 'var')) return false;
    const { Initializer, BindingPattern, TypeAnnotation } = declaration.node as unknown as AnyNode;
    if (BindingPattern || TypeAnnotation || (declaration.node as { Ref?: boolean }).Ref || !accepts(Initializer)) return false;
    region = cls;
    while (region.parent) region = region.parent;
    // Another Script can store to a variable that is declared at the top of this one.
    let scope = declaration.node.parent as AnyNode | undefined;
    while (scope && scope.type !== 'Block' && !/Function|Method|Generator|ClassStaticBlock/.test(scope.type) && scope !== region) scope = scope.parent as AnyNode | undefined;
    if (region.type === 'Script' && scope === region) return false;
    named = (node) => node.type === 'IdentifierReference' && node.name === name && ResolveBindingDeclaration(node, name)?.node === declaration.node;
  }
  return !someNode(region, (node) => {
    if (node.type === 'CallExpression' && hidden === undefined) return node.CallExpression.type === 'IdentifierReference' && node.CallExpression.name === 'eval';
    if (node.type === 'RefExpression') return named(unwrap(node.Expression));
    if (node.type === 'UpdateExpression') return named(unwrap((node.LeftHandSideExpression ?? node.UnaryExpression) as ParseNode));
    if (node.type === 'AssignmentExpression') {
      const target = unwrap(node.LeftHandSideExpression);
      if (named(target)) return !['=', '??=', '||=', '&&='].includes(node.AssignmentOperator) || !accepts(node.AssignmentExpression);
      return ['ArrayLiteral', 'ObjectLiteral', 'ArrayAssignmentPattern', 'ObjectAssignmentPattern'].includes(target.type) && someNode(target, named);
    }
    return ['ForInStatement', 'ForOfStatement', 'ForAwaitStatement'].includes(node.type) && !!node.LeftHandSideExpression && someNode(node.LeftHandSideExpression, named);
  });
}

/** Which instance of the class a construction gives where a constructor returns this expression, or *undefined* for any other object. */
export function InstanceReturned(expression: ParseNode, cls: Class, asking: ReadonlySet<ParseNode> = new Set()): ReturnedInstance | undefined {
  const node = unwrap(expression);
  // A store of a place to itself adds nothing.
  if (asking.has(node)) return 'receiver';
  const kept = (...parts: readonly unknown[]): ReturnedInstance | undefined => {
    const all = parts.map((part) => InstanceReturned(part as ParseNode, cls, new Set([...asking, node])));
    return all.includes(undefined) ? undefined : all.includes('instance') ? 'instance' : 'receiver';
  };
  switch (node.type) {
    case 'ThisExpression': return receiverAt(node, cls) === 'instance' ? 'receiver' : undefined;
    // The construction gives `this` where a constructor returns a primitive.
    case 'NullLiteral': case 'BooleanLiteral': case 'NumericLiteral': case 'StringLiteral': return 'receiver';
    case 'UnaryExpression': return ['void', 'typeof', '!'].includes(node.operator) ? 'receiver' : undefined;
    case 'CommaOperator': return kept(node.ExpressionList.at(-1));
    case 'ConditionalExpression': return kept(node.AssignmentExpression_a, node.AssignmentExpression_b);
    case 'CoalesceExpression': return kept(node.CoalesceExpressionHead, node.BitwiseORExpression);
    case 'LogicalORExpression': return kept(node.LogicalORExpression, node.LogicalANDExpression);
    case 'LogicalANDExpression': return kept(node.LogicalANDExpression, node.BitwiseORExpression);
    case 'AssignmentExpression': {
      if (node.AssignmentOperator === '=') return kept(node.AssignmentExpression);
      return ['??=', '||=', '&&='].includes(node.AssignmentOperator) ? kept(node.LeftHandSideExpression, node.AssignmentExpression) : undefined;
    }
    case 'NewExpression': {
      const target = unwrap(node.MemberExpression);
      if (target.type === 'ThisExpression') return receiverAt(target, cls) === 'class' ? 'instance' : undefined;
      if (target.type !== 'IdentifierReference') return undefined;
      const declaration = ResolveBindingDeclaration(target, target.name);
      if (!declaration) return target.name === 'Proxy' && node.Arguments?.length === 2 ? kept(node.Arguments[0]) : undefined;
      return declaration.node === cls ? 'instance' : undefined;
    }
    case 'IdentifierReference':
      if (nullish(node)) return 'receiver';
      return givenInstances(node, cls, new Set([...asking, node])) ? 'instance' : undefined;
    case 'MemberExpression':
      return privateName(node) !== undefined && givenInstances(node, cls, new Set([...asking, node])) ? 'instance' : undefined;
    default: return undefined;
  }
}

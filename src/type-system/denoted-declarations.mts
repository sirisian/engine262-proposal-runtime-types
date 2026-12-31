import type { ParseNode } from '../parser/ParseNode.mts';
import { DefaultExportOf, OuterNamesOf, PlacesIn, type ModuleBinding } from './checked-dependencies.mts';
import {
  ModuleBindingDeclaration, ResolveBindingDeclaration, ScriptBindingDeclaration, type BindingDeclaration,
} from './compile-time-evaluability.mts';
import { MayFindNearerBinding } from './dynamic-scopes.mts';

/**
 * proposal-runtime-types #sec-denoted-declarations: which declaration an
 * expression denotes.
 *
 * A declaration is reached through a name, and through each step that cannot
 * change: a `const`, a name that a `const` pattern takes, an import, a member of
 * a module namespace, a type alias, and a `readonly` static member. So
 * `const K = Color` makes `K` denote the enum `Color`, and `K.Red` its
 * enumerator, however many steps there are. A step that can change ends the
 * search, and so does a name that a `with` statement or a direct `eval` can give
 * another meaning. The expression then denotes nothing.
 */

type AnyNode = ParseNode & Record<string, unknown>;
export interface Denotation {
  /** The declaration, or the expression that no step leads on from. */
  readonly node: ParseNode;
  /** The name of the enumerator, where the expression denotes one of an enum's. */
  readonly enumerator?: string;
}
/** Whether an enum or a class is what its declaration says, and what the name that reads it holds. */
export type KeepsBinding = (declaration: ParseNode, reference?: ParseNode.IdentifierReference) => boolean;

type Path = readonly string[];
const isClass = (node: ParseNode): node is ParseNode.ClassDeclaration | ParseNode.ClassExpression => node.type === 'ClassDeclaration' || node.type === 'ClassExpression';
const rootOf = (node: ParseNode): ParseNode => {
  while (node.parent) node = node.parent;
  return node;
};

/** Whether an annotation leaves a class, or any other type, as it is: there is none, or it is `type`. */
export function KeepsTypeValue(annotation: ParseNode.TypeAnnotation | null | undefined): boolean {
  const type = annotation?.Type;
  return !type || type.type === 'TypeReference' && type.TypeName.IdentifierReference.name === 'type' && !type.TypeName.MemberNames.length && !type.TypeArguments;
}

/** The key of a member access where the syntax fixes it. */
function keyOf(node: ParseNode.MemberExpression): string | undefined {
  if (node.PrivateIdentifier) return undefined;
  if (node.IdentifierName) return node.IdentifierName.name;
  let key = node.Expression as ParseNode | null | undefined;
  while (key?.type === 'ParenthesizedExpression') key = key.Expression;
  if (key?.type === 'StringLiteral') return key.value;
  return key?.type === 'NumericLiteral' && typeof key.value === 'number' ? String(key.value) : undefined;
}

/** The binding of another module that an imported name reads, or the member of a module namespace that the name begins in _whole_. */
export function ImportedBindingDeclaration(name: ParseNode.IdentifierReference, whole: ParseNode): BindingDeclaration | undefined {
  const binding = ResolveBindingDeclaration(name, name.name);
  if (binding?.kind !== 'import' || MayFindNearerBinding(name, binding.node)) return undefined;
  let target = OuterNamesOf(rootOf(name))?.imported?.(name.name);
  for (let at: ParseNode = name; typeof target === 'function' && at !== whole && at.parent; at = at.parent) {
    const { parent } = at;
    if (parent.type === 'ParenthesizedExpression') continue;
    const key = parent.type === 'MemberExpression' && parent.MemberExpression === at ? keyOf(parent) : undefined;
    if (key === undefined) return undefined;
    target = target(key);
  }
  if (!target || typeof target === 'function') return undefined;
  const value = target.name === '*default*' ? DefaultExportOf(target.module) : undefined;
  return ModuleBindingDeclaration(target.module, target.name) ?? (value && { kind: 'const', node: value, initializer: value });
}

/** The declaration that an expression, or a name in a type, denotes. */
export function DenotedDeclaration(expression: ParseNode, keeps: KeepsBinding): Denotation | undefined {
  const seen = new Set<ParseNode>();

  /** What _path_ takes of an enum: the enum itself, or an enumerator by its name or its position. */
  const enumerator = (declaration: ParseNode.EnumDeclaration, path: Path): Denotation | undefined => {
    if (path.length === 0) return { node: declaration };
    const [key] = path;
    const members = declaration.EnumMemberList;
    const found = members.find((member) => member.IdentifierName.name === key) ?? (/^(0|[1-9]\d*)$/.test(key!) ? members[Number(key)] : undefined);
    return found && path.length === 1 ? { node: declaration, enumerator: found.IdentifierName.name } : undefined;
  };

  const staticMember = (cls: ParseNode.ClassDeclaration | ParseNode.ClassExpression, path: Path): Denotation | undefined => {
    const [key, ...rest] = path;
    const nameOf = (element: AnyNode) => element.ClassElementName as { name?: string, value?: unknown, ComputedPropertyName?: unknown } | null | undefined;
    // A computed name may be any.
    const named = ((cls.ClassTail.ClassBody ?? []) as unknown as readonly AnyNode[]).filter((element) => {
      const name = nameOf(element);
      return element.static && name && (name.ComputedPropertyName ? true : (name.name ?? String(name.value)) === key);
    });
    if (named.length > 0) {
      const [field] = named;
      return named.length === 1 && field!.type === 'FieldDefinition' && !nameOf(field!)!.ComputedPropertyName
        && field!.readonly && !field!.accessor && !(field!.Decorators as readonly unknown[] | null | undefined)?.length
        && field!.Initializer && KeepsTypeValue(field!.TypeAnnotation as ParseNode.TypeAnnotation | null | undefined)
        ? denote(field!.Initializer as ParseNode, rest) : undefined;
    }
    const heritage = cls.ClassTail.ClassHeritage as ParseNode | null | undefined;
    const base = heritage ? denote(heritage, []) : undefined;
    return base && isClass(base.node) ? denote(base.node, path) : undefined;
  };

  const fromDeclaration = (binding: BindingDeclaration, name: string, path: Path, reference?: ParseNode.IdentifierReference): Denotation | undefined => {
    const node = binding.node as AnyNode;
    switch (binding.kind) {
      case 'class': case 'type':
        return denote(node, path, reference);
      case 'const': {
        if (node.type !== 'LexicalBinding' || node.Ref || !KeepsTypeValue(node.TypeAnnotation as unknown as ParseNode.TypeAnnotation | null | undefined)) return undefined;
        if (binding.initializer) return denote(binding.initializer, path);
        const value = node.Initializer as ParseNode | null | undefined;
        if (!value || !node.BindingPattern) return undefined;
        const places = [...PlacesIn(node.BindingPattern as unknown as ParseNode)].filter(({ place }) => (place as { name?: string }).name === name);
        // A default, or an element that an iterator gives, is no fixed member.
        const [place] = places;
        return places.length === 1 && place && 'path' in place && !place.path.includes('[]') ? denote(value, [...place.path, ...path]) : undefined;
      }
      case 'import': {
        let target = OuterNamesOf(rootOf(node))?.imported?.(name);
        let rest = path;
        for (; typeof target === 'function' && rest.length > 0; rest = rest.slice(1)) target = target(rest[0]!);
        return target && typeof target !== 'function' ? fromModule(target, rest) : undefined;
      }
      default: return undefined;
    }
  };

  const fromModule = ({ module, name }: ModuleBinding, path: Path): Denotation | undefined => {
    const binding = ModuleBindingDeclaration(module, name);
    if (binding) return fromDeclaration(binding, name, path);
    const value = name === '*default*' ? DefaultExportOf(module) : undefined;
    return value ? denote(value, path) : undefined;
  };

  const denote = (node: ParseNode, path: Path, reference?: ParseNode.IdentifierReference): Denotation | undefined => {
    while (node.type === 'ParenthesizedExpression') node = node.Expression;
    if (seen.has(node) || seen.size > 256) return undefined;
    seen.add(node);
    try {
      switch (node.type) {
        case 'EnumDeclaration': return keeps(node, reference) ? enumerator(node, path) : undefined;
        case 'ClassDeclaration': case 'ClassExpression':
          if (!keeps(node, reference)) return undefined;
          return path.length > 0 ? staticMember(node, path) : { node };
        case 'InterfaceDeclaration': return path.length > 0 ? undefined : { node };
        case 'TypeAliasDeclaration': {
          const aliased = node.TypeParameters ? undefined : denoteType(node.Type);
          // An alias of an enumerator's type is that type, and not the enumerator.
          if (aliased && aliased.enumerator === undefined) return denote(aliased.node, path);
          return path.length > 0 ? undefined : { node };
        }
        case 'TypeOperatorExpression': {
          const denoted = denoteType(node.Type);
          return denoted && denoted.enumerator === undefined ? denote(denoted.node, path) : undefined;
        }
        case 'MemberExpression': {
          const key = keyOf(node);
          return key === undefined ? undefined : denote(node.MemberExpression, [key, ...path]);
        }
        case 'IdentifierReference': {
          const binding = ResolveBindingDeclaration(node, node.name);
          if (MayFindNearerBinding(node, binding?.node)) return undefined;
          if (binding) return fromDeclaration(binding, node.name, path, node);
          const script = OuterNamesOf(rootOf(node))?.script?.(node.name);
          const earlier = script && ScriptBindingDeclaration(script, node.name);
          return earlier?.kind === 'const' ? fromDeclaration(earlier, node.name, path) : undefined;
        }
        default: return undefined;
      }
    } finally {
      seen.delete(node);
    }
  };
  /** What a written type names, read as the expression that it is spelled as. */
  const denoteType = (type: ParseNode): Denotation | undefined => {
    if (type.type === 'ParenthesizedType') return denoteType((type as unknown as { Type: ParseNode }).Type);
    if (type.type === 'TypeReference' && !type.TypeArguments) return denoteType(type.TypeName);
    return type.type === 'TypeName' ? denote(type.IdentifierReference, type.MemberNames.map((member) => member.name)) : undefined;
  };
  return expression.type === 'TypeReference' || expression.type === 'TypeName' ? denoteType(expression) : denote(expression, []);
}

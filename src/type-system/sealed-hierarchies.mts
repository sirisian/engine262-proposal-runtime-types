import type { ParseNode } from '../parser/ParseNode.mts';
import { isClassCase } from './class-application-effects.mts';
import { DenotedDeclaration } from './denoted-declarations.mts';
import { IsPartialDeclaration } from './partial-types.mts';

/**
 * #sec-sealed-classes: the classes that extend a sealed class directly. The source text that declares the sealed class
 * holds them all, so the text says which there are: wherever in it they stand, a function included, and by whatever
 * route they name their base.
 */
type AnyNode = ParseNode & Record<string, unknown>;
export type ClassNode = ParseNode.ClassDeclaration | ParseNode.ClassExpression;

export interface DirectSubclass {
  readonly declaration: ClassNode;
  /** The name that the source text gives it, where it has one. */
  readonly name: string | undefined;
}

const isNode = (value: unknown): value is AnyNode => !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';
export const IsClassNode = (node: ParseNode | undefined): node is ClassNode => node?.type === 'ClassDeclaration' || node?.type === 'ClassExpression';
export const IsSealedClass = (node: ParseNode | undefined): node is ClassNode => IsClassNode(node) && !!node.ClassModifiers?.includes('sealed');

const nameOf = (node: ClassNode): string | undefined => {
  if (node.BindingIdentifier) return node.BindingIdentifier.name;
  let at: ParseNode = node;
  while (at.parent?.type === 'ParenthesizedExpression') at = at.parent;
  const holder = at.parent as AnyNode | undefined;
  if (holder?.type === 'LexicalBinding' && holder.BindingIdentifier) return (holder.BindingIdentifier as unknown as { name: string }).name;
  return holder?.type === 'ExportDeclaration' ? 'default' : undefined;
};

/** What the heritage of a class denotes, as far as the source text shows it. */
function baseOf(declaration: ClassNode): ParseNode | undefined {
  let heritage = declaration.ClassTail.ClassHeritage as ParseNode | null | undefined;
  while (heritage && (heritage.type === 'ParenthesizedExpression' || heritage.type === 'TypeArgumentsExpression')) heritage = heritage.Expression;
  return heritage ? DenotedDeclaration(heritage, () => true)?.node : undefined;
}

/** A class and the classes that the source text shows it to extend, directly or not. */
export function ClassWithBases(declaration: ClassNode): ReadonlySet<ClassNode> {
  const classes = new Set<ClassNode>();
  for (let at: ParseNode | undefined = declaration; IsClassNode(at) && !classes.has(at); at = baseOf(at)) classes.add(at);
  return classes;
}

function* classesIn(node: AnyNode): Generator<ClassNode> {
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || key === 'location' || key === 'sourceText') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (!isNode(child)) continue;
      if (IsClassNode(child)) yield child;
      yield* classesIn(child);
    }
  }
}

const hierarchies = new WeakMap<ParseNode, Map<ClassNode, DirectSubclass[]>>();
function hierarchiesOf(root: ParseNode): Map<ClassNode, DirectSubclass[]> {
  let known = hierarchies.get(root);
  if (known) return known;
  hierarchies.set(root, known = new Map());
  for (const declaration of classesIn(root as AnyNode)) {
    if (IsPartialDeclaration(declaration) || isClassCase(declaration)) continue;
    const base = baseOf(declaration);
    if (IsSealedClass(base)) NoteDirectSubclass(base, declaration, known);
  }
  return known;
}

/** Record a class whose base is known to be a sealed class by what the checker follows and the text alone doesn't show. */
export function NoteDirectSubclass(base: ClassNode, declaration: ClassNode, known: Map<ClassNode, DirectSubclass[]> = hierarchiesOf(rootOf(base))): void {
  const subclasses = known.get(base);
  if (!subclasses) known.set(base, [{ declaration, name: nameOf(declaration) }]);
  else if (!subclasses.some((entry) => entry.declaration === declaration)) subclasses.push({ declaration, name: nameOf(declaration) });
}

const rootOf = (node: ParseNode): ParseNode => {
  while (node.parent) node = node.parent;
  return node;
};

/** The direct subclasses of a sealed class, in source order. */
export const DirectSubclassesOf = (declaration: ClassNode): readonly DirectSubclass[] => hierarchiesOf(rootOf(declaration)).get(declaration) ?? [];

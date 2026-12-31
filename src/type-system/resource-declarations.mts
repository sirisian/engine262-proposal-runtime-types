import type { ParseNode } from '../parser/ParseNode.mts';
import { IsAwaitUsingDeclaration } from '../static-semantics/IsAwaitUsingDeclaration.mts';
import { IsUsingDeclaration } from '../static-semantics/IsUsingDeclaration.mts';

/** Whether a node is a |LexicalDeclaration|, a `using` or `await using` declaration among them. */
export const IsLexicalDeclaration = (node: ParseNode | null | undefined): node is ParseNode.LexicalDeclarationLike =>
  node?.type === 'LexicalDeclaration' || node?.type === 'UsingDeclaration' || node?.type === 'AwaitUsingDeclaration';

/** #sec-typed-resource-management: whether a declaration, or the head of a loop, acquires what it binds as a resource. */
export const AcquiresResources = (node: ParseNode | null | undefined): boolean => !!node && (IsUsingDeclaration(node) || IsAwaitUsingDeclaration(node));

/** Whether a declaration, or the head of a loop, declares variables that can be assigned again. */
export const DeclaresVariables = (node: ParseNode | null | undefined): boolean =>
  !!node && 'LetOrConst' in node && node.LetOrConst === 'let';

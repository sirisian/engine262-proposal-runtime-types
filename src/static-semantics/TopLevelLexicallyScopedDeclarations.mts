import { isArray } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { PatternNamesAfter, type PatternBindingNode } from '../type-system/pattern-scopes.mts';

export function TopLevelLexicallyScopedDeclarations(node: ParseNode | readonly ParseNode[]): LexicallyScopedDeclaration[] {
  if (isArray(node)) {
    const declarations = [];
    for (const item of node) {
      declarations.push(...TopLevelLexicallyScopedDeclarations(item));
    }
    return declarations;
  }
  switch (node.type) {
    case 'ClassDeclaration':
    case 'LexicalDeclaration':
    case 'UsingDeclaration':
    case 'AwaitUsingDeclaration':
    // proposal-runtime-types
    case 'TypeAliasDeclaration':
    case 'InterfaceDeclaration':
    case 'EnumDeclaration':
    case 'MetaDeclaration':
    case 'PrimitiveOperatorDeclaration':
      return [node];
    // #sec-is-pattern: the names that a test leaves to the statements after it.
    case 'IfStatement':
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'ForStatement':
    case 'LabelledStatement':
      return [...PatternNamesAfter(node)];
    default:
      return [];
  }
}

export type LexicallyScopedDeclaration =
  | ParseNode.ClassDeclaration
  | ParseNode.LexicalDeclaration
  | ParseNode.UsingDeclaration
  | ParseNode.AwaitUsingDeclaration
  // proposal-runtime-types
  | ParseNode.TypeAliasDeclaration
  | ParseNode.InterfaceDeclaration
  | ParseNode.EnumDeclaration
  | ParseNode.MetaDeclaration
  | ParseNode.PrimitiveOperatorDeclaration
  | PatternBindingNode;

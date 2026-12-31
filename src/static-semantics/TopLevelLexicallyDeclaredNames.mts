import { isArray } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { JSStringValue } from '../value.mts';
import { PatternNamesAfter } from '../type-system/pattern-scopes.mts';
import { BoundNames } from './all.mts';

export function TopLevelLexicallyDeclaredNames(node: ParseNode | readonly ParseNode[]): JSStringValue[] {
  if (isArray(node)) {
    const names = [];
    for (const StatementListItem of node) {
      names.push(...TopLevelLexicallyDeclaredNames(StatementListItem));
    }
    return names;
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
      return BoundNames(node);
    // #sec-is-pattern: the names that a test leaves to the statements after it.
    case 'IfStatement':
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'ForStatement':
    case 'LabelledStatement':
      return BoundNames(PatternNamesAfter(node));
    default:
      return [];
  }
}

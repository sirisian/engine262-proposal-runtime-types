import { isArray } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { ExpressionVarDeclarations } from './ExpressionVarDeclarations.mts';
import { TopLevelVarScopedDeclarations, type VarScopedDeclaration } from './all.mts';

export function VarScopedDeclarations(node: ParseNode | readonly ParseNode[]): VarScopedDeclaration[] {
  if (isArray(node)) {
    const declarations = [];
    for (const item of node) {
      declarations.push(...VarScopedDeclarations(item));
    }
    return declarations;
  }
  switch (node.type) {
    case 'VariableStatement':
      return VarScopedDeclarations(node.VariableDeclarationList);
    case 'VariableDeclaration':
      return [node];
    case 'Block':
      return VarScopedDeclarations(node.StatementList);
    case 'IfStatement': {
      const declarations = VarScopedDeclarations(node.Statement_a);
      if (node.Statement_b) {
        declarations.push(...VarScopedDeclarations(node.Statement_b));
      }
      return declarations;
    }
    case 'WhileStatement':
      return VarScopedDeclarations(node.Statement);
    case 'DoWhileStatement':
      return VarScopedDeclarations(node.Statement);
    case 'ForStatement': {
      const names = [];
      if (node.VariableDeclarationList) {
        names.push(...VarScopedDeclarations(node.VariableDeclarationList));
      }
      names.push(...VarScopedDeclarations(node.Statement));
      return names;
    }
    case 'ForInStatement':
    case 'ForOfStatement':
    case 'ForAwaitStatement': {
      const declarations = [];
      if (node.ForBinding) {
        declarations.push(node.ForBinding);
      }
      declarations.push(...VarScopedDeclarations(node.Statement));
      return declarations;
    }
    case 'WithStatement':
      return VarScopedDeclarations(node.Statement);
    case 'SwitchStatement':
      return VarScopedDeclarations(node.CaseBlock);
    case 'CaseBlock': {
      const names = [];
      if (node.CaseClauses_a) {
        names.push(...VarScopedDeclarations(node.CaseClauses_a));
      }
      if (node.DefaultClause) {
        names.push(...VarScopedDeclarations(node.DefaultClause));
      }
      if (node.CaseClauses_b) {
        names.push(...VarScopedDeclarations(node.CaseClauses_b));
      }
      return names;
    }
    case 'CaseClause':
    case 'DefaultClause':
      if (node.StatementList) {
        return VarScopedDeclarations(node.StatementList);
      }
      return [];
    case 'LabelledStatement':
      return VarScopedDeclarations(node.LabelledItem);
    case 'TryStatement': {
      const declarations = VarScopedDeclarations(node.Block);
      if (node.CatchClauses) {
        // proposal-runtime-types: every clause contributes.
        for (const clause of node.CatchClauses) {
          declarations.push(...VarScopedDeclarations(clause));
        }
      } else if (node.Catch) {
        declarations.push(...VarScopedDeclarations(node.Catch));
      }
      if (node.Finally) {
        declarations.push(...VarScopedDeclarations(node.Finally));
      }
      return declarations;
    }
    case 'Catch':
      return VarScopedDeclarations(node.Block);
    case 'ExportDeclaration':
      if (node.VariableStatement) {
        return VarScopedDeclarations(node.VariableStatement);
      }
      return [];
    case 'Script':
      if (node.ScriptBody) {
        return VarScopedDeclarations(node.ScriptBody);
      }
      return [];
    case 'ScriptBody':
      return [...TopLevelVarScopedDeclarations(node.StatementList), ...ExpressionVarDeclarations(node)];
    case 'Module':
      if (node.ModuleBody) {
        return VarScopedDeclarations(node.ModuleBody);
      }
      return [];
    case 'ModuleBody':
      return [...VarScopedDeclarations(node.ModuleItemList), ...ExpressionVarDeclarations(node)];
    case 'FunctionBody':
    case 'GeneratorBody':
    case 'AsyncBody':
    case 'AsyncGeneratorBody':
      return [...TopLevelVarScopedDeclarations(node.FunctionStatementList), ...ExpressionVarDeclarations(node)];
    case 'ClassStaticBlockBody':
      return [...TopLevelVarScopedDeclarations(node.ClassStaticBlockStatementList), ...ExpressionVarDeclarations(node)];
    // #sec-do-expressions: code that is one expression has the `var`s of the blocks in it.
    case 'ConciseBody':
    case 'AsyncConciseBody':
      return [...ExpressionVarDeclarations(node)];
    // A `constant` block has a scope of its own.
    case 'ConstantExpression':
      return [...VarScopedDeclarations(node.Block), ...ExpressionVarDeclarations(node.Block)];
    default:
      return [];
  }
}

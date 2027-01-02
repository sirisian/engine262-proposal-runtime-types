import type { ParseNode } from '../parser/ParseNode.mts';
import { canCompleteNormally, containsBreak } from './control-flow.mts';

/** What binds a name in a pattern: `let n` or `const n`, or a capture of an `extends` pattern. */
export type PatternBindingNode = ParseNode.MatchBindingPattern | ParseNode.CaptureBinding;
export type PatternBindingName = Pick<ParseNode.MatchBindingPattern, 'Name' | 'IsConst'> & { readonly Node: PatternBindingNode };

/** #sec-is-pattern: binding sites, including the bindings of structural patterns. */
export function PatternBindingNames(pattern: ParseNode.MatchPattern | null): PatternBindingName[] {
  if (!pattern) return [];
  switch (pattern.type) {
    case 'MatchBindingPattern': return [{ Name: pattern.Name, IsConst: pattern.IsConst, Node: pattern }];
    case 'MatchExtendsPattern':
      return pattern.Captures.map((capture) => ({ Name: capture.BindingIdentifier.name, IsConst: true, Node: capture }));
    case 'MatchAndPattern':
    case 'MatchOrPattern': return [...PatternBindingNames(pattern.Left), ...PatternBindingNames(pattern.Right)];
    case 'MatchNotPattern': return PatternBindingNames(pattern.Operand);
    case 'MatchObjectPattern': return [...pattern.Properties.flatMap((property) => PatternBindingNames(property.Pattern)),
      ...PatternBindingNames(pattern.Rest ?? null)];
    case 'MatchArrayPattern': return [...pattern.Elements.flatMap(PatternBindingNames),
      ...PatternBindingNames(pattern.Rest ?? null)];
    case 'MatchRegExpPattern': return PatternBindingNames(pattern.Shape);
    case 'MatchExtractorPattern': return pattern.Elements.flatMap(PatternBindingNames);
    // A juxtaposition binds whatever its SHAPE binds; the head is a type and
    // binds nothing. Without this the bindings were never declared and
    // `when P { x: let n }` brought the engine down rather than binding `n`.
    case 'MatchJuxtapositionPattern': return PatternBindingNames(pattern.Shape);
    default: return [];
  }
}

type Sites = readonly ParseNode.IsExpression[];
export function ForPatternPositions(node: ParseNode.ForStatement) {
  return node.LexicalDeclaration || node.VariableDeclarationList
    ? { test: node.Expression_a, update: node.Expression_b }
    : { test: node.Expression_b, update: node.Expression_c };
}
const outcomes = new WeakMap<ParseNode, [Sites, Sites]>();
const scopes = new WeakMap<ParseNode, Sites>();
const union = (a: Sites, b: Sites): Sites => [...new Set([...a, ...b])];
const intersection = (a: Sites, b: Sites): Sites => a.filter((site) => b.includes(site));

/** The successful matches guaranteed by a Boolean path, without executing it. */
export function PatternBindingsWhen(test: ParseNode, truth: boolean): Sites {
  let pair = outcomes.get(test);
  if (!pair) {
    switch (test.type) {
      case 'ParenthesizedExpression':
        pair = [PatternBindingsWhen(test.Expression, false), PatternBindingsWhen(test.Expression, true)];
        break;
      case 'UnaryExpression':
        pair = test.operator === '!'
          ? [PatternBindingsWhen(test.UnaryExpression, true), PatternBindingsWhen(test.UnaryExpression, false)] : [[], []];
        break;
      case 'IsExpression':
        pair = [[], PatternBindingNames(test.Pattern ?? null).length ? [test] : []];
        break;
      case 'LogicalANDExpression': {
        const leftTrue = PatternBindingsWhen(test.LogicalANDExpression, true);
        pair = [intersection(PatternBindingsWhen(test.LogicalANDExpression, false),
          union(leftTrue, PatternBindingsWhen(test.BitwiseORExpression, false))),
        union(leftTrue, PatternBindingsWhen(test.BitwiseORExpression, true))];
        break;
      }
      case 'LogicalORExpression': {
        const leftFalse = PatternBindingsWhen(test.LogicalORExpression, false);
        pair = [union(leftFalse, PatternBindingsWhen(test.LogicalANDExpression, false)),
          intersection(PatternBindingsWhen(test.LogicalORExpression, true),
            union(leftFalse, PatternBindingsWhen(test.LogicalANDExpression, true)))];
        break;
      }
      default: pair = [[], []];
    }
    outcomes.set(test, pair);
  }
  return pair[truth ? 1 : 0];
}

const after = new WeakMap<ParseNode, Sites>();
/**
 * #sec-is-pattern: the matches that have succeeded wherever a statement
 * completes normally. Only the statement's syntax decides, so a name is in
 * scope whatever the types say, in checked and in plain code alike.
 */
export function PatternBindingsAfter(statement: ParseNode): Sites {
  const known = after.get(statement);
  if (known) return known;
  let sites: Sites = [];
  switch (statement.type) {
    case 'IfStatement': {
      const taken = canCompleteNormally(statement.Statement_a);
      const other = !statement.Statement_b || canCompleteNormally(statement.Statement_b);
      if (taken !== other) sites = PatternBindingsWhen(statement.Expression, taken);
      break;
    }
    case 'WhileStatement':
    case 'DoWhileStatement':
      if (!containsBreak(statement.Statement)) sites = PatternBindingsWhen(statement.Expression, false);
      break;
    case 'ForStatement': {
      const { test } = ForPatternPositions(statement);
      if (test && !containsBreak(statement.Statement)) sites = PatternBindingsWhen(test, false);
      break;
    }
    case 'LabelledStatement':
      if (!containsBreak(statement.LabelledItem, statement.LabelIdentifier.name)) sites = PatternBindingsAfter(statement.LabelledItem);
      break;
    default: break;
  }
  after.set(statement, sites);
  return sites;
}

/** The nodes that bind the names of each of some patterns, one for each name: the alternatives of an `or` bind the same ones. */
export function PatternNamesOf(sites: readonly { readonly Pattern?: ParseNode.MatchPattern | null }[]): readonly PatternBindingNode[] {
  return sites.flatMap((site) => {
    const names = new Set<string>();
    return PatternBindingNames(site.Pattern ?? null).filter(({ Name }) => !names.has(Name) && names.add(Name)).map(({ Node }) => Node);
  });
}

/** The names that a statement of a statement list declares there. */
export function PatternNamesAfter(statement: ParseNode): readonly PatternBindingNode[] {
  return PatternNamesOf(PatternBindingsAfter(statement));
}

const STATEMENT_LIST_OWNERS = new Set(['Block', 'CaseClause', 'DefaultClause', 'ScriptBody', 'ModuleBody', 'FunctionBody', 'GeneratorBody',
  'AsyncBody', 'AsyncGeneratorBody', 'ClassStaticBlockBody']);
/** The names that a statement declares in the statement list around it, or none where it stands in no list. */
export function DeclaredPatternBindings(statement: ParseNode): Sites {
  if (statement.type !== 'IfStatement' && statement.type !== 'LabelledStatement' && statement.type !== 'ForStatement'
    && statement.type !== 'WhileStatement' && statement.type !== 'DoWhileStatement') return [];
  return statement.parent && STATEMENT_LIST_OWNERS.has(statement.parent.type) ? PatternBindingsAfter(statement) : [];
}

/** #sec-narrowing: positions entered only after a particular test outcome. */
export function PatternScopeOf(node: ParseNode): Sites {
  const cached = scopes.get(node);
  if (cached) return cached;
  const parent = node.parent;
  let sites: Sites = [];
  if (parent) {
    switch (parent.type) {
      case 'IfStatement':
        if (node === parent.Statement_a || node === parent.Statement_b) sites = PatternBindingsWhen(parent.Expression, node === parent.Statement_a);
        break;
      case 'WhileStatement':
        if (node === parent.Statement) sites = PatternBindingsWhen(parent.Expression, true);
        break;
      case 'ForStatement': {
        const { test, update } = ForPatternPositions(parent);
        if (test && (node === parent.Statement || node === update)) sites = PatternBindingsWhen(test, true);
        break;
      }
      case 'ConditionalExpression':
        if (node === parent.AssignmentExpression_a || node === parent.AssignmentExpression_b) {
          sites = PatternBindingsWhen(parent.ShortCircuitExpression, node === parent.AssignmentExpression_a);
        }
        break;
      case 'LogicalANDExpression':
        if (node === parent.BitwiseORExpression) sites = PatternBindingsWhen(parent.LogicalANDExpression, true);
        break;
      case 'LogicalORExpression':
        if (node === parent.LogicalANDExpression) sites = PatternBindingsWhen(parent.LogicalORExpression, false);
        break;
      default: break;
    }
  }
  scopes.set(node, sites);
  return sites;
}

const enclosing = new WeakMap<ParseNode, readonly ParseNode[]>();
/**
 * The positions from a statement down to _node_, _node_ included and the
 * outermost first, that a test in the same statement governs.
 */
export function EnclosingPatternScopes(node: ParseNode): readonly ParseNode[] {
  const known = enclosing.get(node);
  if (known) return known;
  const own = PatternScopeOf(node).length > 0;
  const { parent } = node;
  const outer = parent && !/Statement$|Declaration$|^Script|^Module|^CaseClause|^DefaultClause|Body$|^Block$|Function|Method|^Class/.test(parent.type) ? EnclosingPatternScopes(parent) : [];
  const result = own ? [...outer, node] : outer;
  enclosing.set(node, result);
  return result;
}

export function PatternHasGovernedPosition(site: ParseNode.IsExpression): boolean {
  for (let parent = site.parent; parent; parent = parent.parent) {
    const positions: ParseNode[] = [];
    if (DeclaredPatternBindings(parent).includes(site)) return true;
    switch (parent.type) {
      case 'IfStatement': positions.push(parent.Statement_a, ...(parent.Statement_b ? [parent.Statement_b] : [])); break;
      case 'WhileStatement': positions.push(parent.Statement); break;
      case 'ForStatement': {
        const { update } = ForPatternPositions(parent);
        positions.push(parent.Statement, ...(update ? [update] : []));
        break;
      }
      case 'ConditionalExpression': positions.push(parent.AssignmentExpression_a, parent.AssignmentExpression_b); break;
      case 'LogicalANDExpression': positions.push(parent.BitwiseORExpression); break;
      case 'LogicalORExpression': positions.push(parent.LogicalANDExpression); break;
      case 'ParenthesizedExpression': break;
      case 'UnaryExpression': if (parent.operator !== '!') return false; break;
      default: return false;
    }
    if (positions.some((position) => PatternScopeOf(position).includes(site))) return true;
  }
  return false;
}

import type { ParseNode } from '../parser/ParseNode.mts';
import { IsThreadingGlobal } from './fragment-library.mts';
import { FirstNonEvaluableForm } from './evaluable-fragment.mts';
import { DeclaredPatternBindings, PatternBindingNames, PatternScopeOf, type PatternBindingNode } from './pattern-scopes.mts';

/**
 * proposal-runtime-types #sec-iscompiletimeevaluable, the BINDING half.
 *
 * `FirstNonEvaluableForm` is the syntactic floor: it rejects forms the fragment
 * excludes outright (`await`, `yield`, classes, `eval`, ...) and never looks at
 * what a name refers to. The operation the specification states is stricter:
 *
 *   If _expr_ is a reference to a binding, then
 *     If the binding is a parameter of the function under evaluation, or a
 *       local binding of that function, return *true*.
 *     If the binding is immutable and its initializer is compile-time
 *       evaluable, return *true*.
 *     If the binding is a value generic parameter or a type generic parameter,
 *       return *true*.
 *     If the binding is an enumerator of the enum under evaluation that is
 *       declared before the enumerator whose initializer is being evaluated,
 *       return *true*.
 *     Return *false*.
 *
 * and a call is evaluable only where its callee "denotes a compile-time-
 * evaluable function": one "whose body reads only its parameters, its own local
 * bindings, immutable bindings whose initializers are compile-time evaluable,
 * and other compile-time-evaluable functions".
 *
 * Without this, `let k = 5; type T = [uint8 = k];` was accepted and snapshotted
 * whatever `k` held when the declaration ran, and a default calling a function
 * that assigned module state ran that assignment once, at declaration.
 *
 * The judgment is LEXICAL and independent of when the checker's walk reaches
 * the declaration: a type default is resolved during the pre-scan, before the
 * walk has declared the bindings around it, so the frames cannot answer. Each
 * reference is resolved by climbing the Parse Node's parents to the scope that
 * declares it.
 *
 * The library boundary also checks actual built-in identities on invocation.
 * A known threading global is already an inadmissible read, including in
 * an uncalled signature or an untaken branch of a builder.
 */

export type BindingDeclaration =
  | { readonly kind: 'const', readonly node: ParseNode, readonly initializer: ParseNode | null }
  | { readonly kind: 'function', readonly node: ParseNode }
  | { readonly kind: 'pattern', readonly node: PatternBindingNode }
  | { readonly kind: 'let' | 'var' | 'parameter' | 'catch' | 'import' | 'class' | 'type' | 'type-parameter', readonly node: ParseNode };

const FUNCTION_DECLARATIONS = new Set([
  'FunctionDeclaration', 'GeneratorDeclaration', 'AsyncFunctionDeclaration', 'AsyncGeneratorDeclaration',
]);
const TYPE_DECLARATIONS = new Set([
  'EnumDeclaration', 'TypeAliasDeclaration', 'InterfaceDeclaration', 'MetaDeclaration',
]);
const FOR_STATEMENTS = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'ForAwaitStatement']);
const PARAMETER_KEYS = ['FormalParameters', 'ArrowParameters', 'UniqueFormalParameters', 'PropertySetParameterList'] as const;

const skipKey = (key: string) => key === 'parent' || key === 'location' || key === 'sourceText' || key === 'strict';

type AnyNode = ParseNode & Record<string, unknown> & { type: string, name?: string };

const isNode = (value: unknown): value is AnyNode => !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';

const isFunctionLike = (node: AnyNode): boolean => PARAMETER_KEYS.some((key) => key in node);

/** The names a binding target binds, without entering initializers or nested functions. */
const boundNamesMemo = new WeakMap<object, readonly string[]>();
function boundNamesOf(target: unknown, into?: string[]): string[] {
  if (into === undefined && target && typeof target === 'object') {
    const known = boundNamesMemo.get(target);
    if (known) return known as string[];
    const computed = boundNamesOfUncached(target, []);
    boundNamesMemo.set(target, computed);
    return computed;
  }
  return boundNamesOfUncached(target, into ?? []);
}
function boundNamesOfUncached(target: unknown, into: string[] = []): string[] {
  if (Array.isArray(target)) {
    target.forEach((t) => boundNamesOf(t, into));
    return into;
  }
  if (!isNode(target)) return into;
  if (target.type === 'BindingIdentifier' && typeof target.name === 'string') {
    into.push(target.name);
    return into;
  }
  if (isFunctionLike(target)) return into;
  for (const key of Object.keys(target)) {
    if (skipKey(key) || key === 'Initializer' || key === 'TypeAnnotation' || key === 'Decorators') continue;
    boundNamesOf(target[key], into);
  }
  return into;
}

function unwrapExport(item: AnyNode): AnyNode {
  if (item.type !== 'ExportDeclaration') return item;
  for (const key of ['Declaration', 'HoistableDeclaration', 'ClassDeclaration', 'VariableStatement']) {
    if (isNode(item[key])) return item[key] as AnyNode;
  }
  return item;
}

/** A name that the pattern of an `is` or of a `match` clause binds (#sec-is-pattern). */
function patternBinding(sites: readonly { readonly Pattern?: ParseNode.MatchPattern | null }[], name: string): BindingDeclaration | undefined {
  for (const site of sites) {
    const found = PatternBindingNames(site.Pattern ?? null).find((binding) => binding.Name === name);
    if (found) return { kind: 'pattern', node: found.Node };
  }
  return undefined;
}

/** A declaration of _name_ among the items of one statement list. */
// Round 5 follow-up, Q19: the source tree does not change while it is checked,
// so a statement list's answer for a name, and a resolution's static walk, are
// computed once. Profiling a long program put binding resolution at about half
// the checking time, the same lists scanned again for every reference.
const declarationInListMemo = new WeakMap<readonly unknown[], Map<string, BindingDeclaration | undefined>>();
function declarationInList(items: readonly unknown[], name: string): BindingDeclaration | undefined {
  let byName = declarationInListMemo.get(items);
  if (!byName) {
    byName = new Map();
    declarationInListMemo.set(items, byName);
  } else if (byName.has(name)) {
    return byName.get(name);
  }
  const found = declarationInListUncached(items, name);
  byName.set(name, found);
  return found;
}
function declarationInListUncached(items: readonly unknown[], name: string): BindingDeclaration | undefined {
  for (const raw of items) {
    if (!isNode(raw)) continue;
    const item = unwrapExport(raw);
    switch (item.type) {
      case 'LexicalDeclaration': case 'UsingDeclaration': case 'AwaitUsingDeclaration': {
        for (const binding of (item.BindingList as readonly AnyNode[] | undefined) ?? []) {
          if (!boundNamesOf(binding.BindingIdentifier ?? binding.BindingPattern).includes(name)) continue;
          if (item.LetOrConst === 'const') {
            return {
              kind: 'const',
              node: binding,
              initializer: binding.BindingIdentifier ? (binding.Initializer as ParseNode | null | undefined)
                ?? (binding.TypedInitializer as ParseNode.TypedInitializer | null | undefined)?.AssignmentExpression ?? null : null,
            };
          }
          return { kind: 'let', node: binding };
        }
        break;
      }
      case 'VariableStatement':
        if (boundNamesOf(item.VariableDeclarationList).includes(name)) return { kind: 'var', node: item };
        break;
      case 'ClassDeclaration':
        // Only the primary declares the family binding, in either source order.
        if ((item.ClassModifiers as readonly string[] | null)?.includes('partial')
          || ((item.TypeParameters as ParseNode.TypeParameters | null)?.ListKind ?? 'parameters') !== 'parameters') break;
        if ((item.BindingIdentifier as { name?: string } | null)?.name === name) return { kind: 'class', node: item };
        break;
      case 'ImportDeclaration':
        if (boundNamesOf(item).includes(name)) return { kind: 'import', node: item };
        break;
      default:
        if (FUNCTION_DECLARATIONS.has(item.type) && (item.BindingIdentifier as { name?: string } | null)?.name === name) {
          return { kind: 'function', node: item };
        }
        if (TYPE_DECLARATIONS.has(item.type) && !item.Partial && (item.BindingIdentifier as { name?: string } | null)?.name === name) {
          return { kind: 'type', node: item };
        }
        {
          const bound = patternBinding(DeclaredPatternBindings(item), name);
          if (bound) return bound;
        }
    }
  }
  return undefined;
}

/**
 * Every `var` hoisted into _root_ (a function body, a Script or a Module),
 * outside nested functions, by name, each name to the first declaration in
 * source order. Built once per root and kept: the binding-resolution path asks
 * for a hoisted `var` for every identifier it cannot place lexically, which is
 * every reference to a global, and a walk of the whole body per reference made
 * a 13 KB untyped script take two minutes to check (the test262 `deepEqual.js`
 * harness file, imported at playground start-up, held the console for that
 * long). The walk is now one per root.
 */
const hoistedVarsByRoot = new WeakMap<object, Map<string, AnyNode>>();

/** Code within a body that has `var` declarations of its own, though no parameters (#sec-do-expressions). */
const ownsVars = (node: AnyNode): boolean => node.type === 'ConstantExpression' || node.type === 'ClassStaticBlock' || node.type === 'DoExpression' && node.star === true;

function collectHoistedVars(root: unknown, into: Map<string, AnyNode>): void {
  if (Array.isArray(root)) {
    for (const r of root) collectHoistedVars(r, into);
    return;
  }
  if (!isNode(root)) return;
  if (isFunctionLike(root) || ownsVars(root)) return;
  // A field's initializer is code of its own, and its name is not.
  if (root.type === 'FieldDefinition') {
    collectHoistedVars(root.ClassElementName, into);
    return;
  }
  if (root.type === 'VariableStatement' || root.type === 'VariableDeclaration') {
    for (const name of boundNamesOf(root)) if (!into.has(name)) into.set(name, root);
  }
  if (FOR_STATEMENTS.has(root.type)) {
    if (isNode(root.VariableDeclarationList) || Array.isArray(root.VariableDeclarationList)) {
      for (const name of boundNamesOf(root.VariableDeclarationList)) if (!into.has(name)) into.set(name, root);
    }
    if (isNode(root.ForBinding)) {
      for (const name of boundNamesOf(root.ForBinding)) if (!into.has(name)) into.set(name, root);
    }
  }
  for (const key of Object.keys(root)) {
    if (skipKey(key)) continue;
    collectHoistedVars(root[key], into);
  }
}

/** A `var` of _name_ anywhere in _root_ outside nested functions: the hoisted binding. */
function hoistedVarIn(root: unknown, name: string): AnyNode | undefined {
  if (root === null || typeof root !== 'object') return undefined;
  let vars = hoistedVarsByRoot.get(root);
  if (!vars) {
    vars = new Map();
    collectHoistedVars(root, vars);
    hoistedVarsByRoot.set(root, vars);
  }
  return vars.get(name);
}

/**
 * The declaration a reference to _name_ at _reference_ resolves to, or
 * *undefined* where no enclosing scope declares it.
 * A caller can supply effective adopted binders at their lexical owner;
 * nearer written declarations retain precedence over that supplied scope.
 */
const resolutionMemo = new WeakMap<object, Map<string, { consulted: readonly ParseNode[], result: BindingDeclaration | undefined }>>();
export function ResolveBindingDeclaration(reference: ParseNode, name: string,
  additionalTypeParameter?: (scope: ParseNode, name: string) => boolean): BindingDeclaration | undefined {
  let byName = resolutionMemo.get(reference);
  let entry = byName?.get(name);
  if (!entry) {
    const consulted: ParseNode[] = [];
    const result = resolveBindingDeclarationWalk(reference, name, (scope) => {
      consulted.push(scope);
      return false;
    });
    entry = { consulted, result };
    if (!byName) {
      byName = new Map();
      resolutionMemo.set(reference, byName);
    }
    byName.set(name, entry);
  }
  // The walk consults the callback at exactly these ancestors, in this order,
  // and only the callback can differ between calls (an adopted contextual
  // parameter): the first ancestor it claims the name at is the answer, as the
  // walk itself would have found.
  if (additionalTypeParameter) {
    for (const scope of entry.consulted) {
      if (additionalTypeParameter(scope, name)) return { kind: 'type-parameter', node: scope };
    }
  }
  return entry.result;
}
function resolveBindingDeclarationWalk(reference: ParseNode, name: string,
  additionalTypeParameter: (scope: ParseNode, name: string) => boolean): BindingDeclaration | undefined {
  let child: ParseNode = reference;
  for (let at = (reference as { parent?: ParseNode }).parent as AnyNode | undefined; at; child = at, at = at.parent as AnyNode | undefined) {
    const matched = patternBinding(PatternScopeOf(child), name)
      ?? (at.type === 'MatchClause' || at.type === 'IsExpression' && child === at.Pattern ? patternBinding([at], name) : undefined);
    if (matched) return matched;
    for (const key of Object.keys(at)) {
      if (skipKey(key)) continue;
      const value = at[key];
      if (Array.isArray(value) && value.some(isNode)) {
        const found = declarationInList(value, name);
        if (found) return found;
      }
    }
    // All labels and statements share the CaseBlock's lexical environment.
    // A declaration in another clause shadows the outer name even in a label.
    if (at.type === 'CaseBlock') {
      for (const clause of [...(at.CaseClauses_a ?? []), ...(at.DefaultClause ? [at.DefaultClause] : []), ...(at.CaseClauses_b ?? [])]) {
        const found = clause.StatementList && declarationInList(clause.StatementList, name);
        if (found) return found;
      }
    }
    // Only a signature's predicate has value-parameter bindings. Parameter
    // and result type annotations still resolve names in the enclosing type scope.
    if (at.type === 'MethodSignature' && child?.type === 'WhereClause'
        && (at.FunctionTypeParameterList.some((formal) => formal.BindingIdentifier?.name === name)
          || (name === 'arguments' && at.parent?.type === 'TypeMember' && at.parent.Construct))) {
      return { kind: 'parameter', node: at };
    }
    const typeList = at.TypeParameters as { TypeParameterList?: readonly AnyNode[], Captures?: readonly AnyNode[] } | null | undefined;
    // Specialization captures bind in the same declaration scope as ordinary
    // parameters; a same-spelled outer type cannot replace a capture reference.
    const typeParameters = [...(typeList?.TypeParameterList ?? []), ...(typeList?.Captures ?? [])];
    if (typeParameters.some((tp) => (tp.BindingIdentifier as { name?: string } | undefined)?.name === name)
        || additionalTypeParameter(at as ParseNode, name)) {
      return { kind: 'type-parameter', node: at };
    }
    if (isFunctionLike(at)) {
      for (const key of PARAMETER_KEYS) {
        if (key in at && boundNamesOf(at[key]).includes(name)) return { kind: 'parameter', node: at };
      }
      // Body var declarations are not in the environment of a parameter
      // initializer, including a closure created by that initializer.
      const body = at.FunctionBody ?? at.ConciseBody ?? at.GeneratorBody ?? at.AsyncBody ?? at.AsyncGeneratorBody ?? at.AsyncConciseBody;
      const hoisted = child === body ? hoistedVarIn(body, name) : undefined;
      if (hoisted) return { kind: 'var', node: hoisted };
      // The own name of a function expression is bound outside its body, so a
      // `var` of that name, in a nested block too, is nearer.
      if ((at.type === 'FunctionExpression' || at.type === 'GeneratorExpression' || at.type === 'AsyncFunctionExpression'
        || at.type === 'AsyncGeneratorExpression') && (at.BindingIdentifier as { name?: string } | null)?.name === name) {
        return { kind: 'function', node: at };
      }
    }
    if (at.type === 'Catch' && isNode(at.CatchParameter) && boundNamesOf(at.CatchParameter).includes(name)) {
      return { kind: 'catch', node: at };
    }
    if (FOR_STATEMENTS.has(at.type)) {
      const head = at.LexicalDeclaration ?? at.ForDeclaration;
      if (isNode(head) && boundNamesOf(head).includes(name)) {
        return (head as AnyNode).LetOrConst === 'const' ? { kind: 'const', node: head, initializer: null } : { kind: 'let', node: head };
      }
    }
    if ((at.type === 'ClassExpression') && (at.BindingIdentifier as { name?: string } | null)?.name === name) {
      return { kind: 'class', node: at };
    }
    const within = at.type === 'Script' || at.type === 'Module' ? at
      : at.type === 'ConstantExpression' ? at.Block
        : at.type === 'ClassStaticBlock' ? at.ClassStaticBlockBody
          : at.type === 'DoExpression' && at.star ? at.GeneratorBody
            : at.type === 'FieldDefinition' && child === at.Initializer ? child : undefined;
    if (within) {
      const hoisted = hoistedVarIn(within, name);
      if (hoisted) return { kind: 'var', node: hoisted };
    }
  }
  return undefined;
}

/** The declaration of a name at the top of a Script. */
export function ScriptBindingDeclaration(script: ParseNode.Script, name: string): BindingDeclaration | undefined {
  const declared = declarationInList(script.ScriptBody?.StatementList ?? [], name);
  const hoisted = declared ? undefined : hoistedVarIn(script, name);
  return declared ?? (hoisted && { kind: 'var', node: hoisted });
}

/** Resolve a linked module's local binding without reading its value. */
export function ModuleBindingDeclaration(module: ParseNode.Module, name: string): BindingDeclaration | undefined {
  return declarationInList(module.ModuleBody?.ModuleItemList ?? [], name);
}

/** Availability is a proof: an unrelated inner binding cannot hide an external read. */
export function LexicalFreeReferences(root: ParseNode): readonly (ParseNode & { name: string })[] {
  const references: (ParseNode & { name: string })[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!isNode(value)) return;
    if (value.type === 'IdentifierReference' && typeof value.name === 'string') {
      const declaration = ResolveBindingDeclaration(value, value.name);
      for (let at: ParseNode | undefined = declaration?.node; at; at = at.parent) {
        if (at === root) return;
      }
      references.push(value as ParseNode & { name: string });
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (!skipKey(key)) visit(child);
    }
  };
  visit(root);
  return references;
}

export interface EvaluabilityContext {
  /** Whether the source text assigns to _name_ anywhere; a reassigned function is not the one read. */
  readonly assigned: (name: string, reference: ParseNode) => boolean;
  /** Enum initializers have a separate source-stability proof for built-ins. */
  readonly enumInitializer?: boolean;
  /** A linked evaluator may follow imports to their original declarations. */
  readonly resolve?: (reference: ParseNode, name: string) => BindingDeclaration | undefined;
  /** An admitted declaration can still require an environment not yet instantiated. */
  readonly unavailable?: (declaration: BindingDeclaration, reference: ParseNode & { name: string }) => boolean;
}

const IN_PROGRESS = Symbol('in progress');

/**
 * The first reason _expr_ is not compile-time evaluable, phrased to complete
 * "... must be compile-time evaluable, and $1 is not", or *undefined*.
 *
 * _bound_ names bindings the caller supplies - the earlier enumerators of the
 * enum under evaluation. Judgments of a `const` initializer and of a function
 * body are memoized per declaration; a function being judged is assumed
 * evaluable while its own body is judged, so recursion terminates and a
 * recursive builder is judged by what it reads.
 */
export function CompileTimeEvaluabilityChecker(context: EvaluabilityContext) {
  const memo = new Map<object, string | undefined | typeof IN_PROGRESS>();
  const judged = (key: object, compute: () => string | undefined): string | undefined => {
    const prior = memo.get(key);
    if (prior === IN_PROGRESS) return undefined;
    if (memo.has(key)) return prior as string | undefined;
    memo.set(key, IN_PROGRESS);
    const result = compute();
    memo.set(key, result);
    return result;
  };
  const violation = (expr: ParseNode, bound: ReadonlySet<string> = new Set()): string | undefined => {
    const floor = FirstNonEvaluableForm(expr);
    if (floor !== undefined) return floor;
    // A binding in a sibling scope cannot hide an ambient read.
    for (const reference of LexicalFreeReferences(expr)) {
      const name = reference.name;
      if (bound.has(name)) continue;
      const declaration = (context.resolve ?? ResolveBindingDeclaration)(reference, name);
      if (!declaration) {
        if (!context.enumInitializer && IsThreadingGlobal(name)) return `a read of the threading intrinsic ${name}`;
        continue;
      }
      if (context.unavailable?.(declaration, reference)) return `a read of the unavailable binding ${name}`;
      switch (declaration.kind) {
        case 'let':
        case 'var':
          return `a read of the mutable binding ${name}`;
        case 'const': {
          let initializer = declaration.initializer;
          while (initializer?.type === 'ParenthesizedExpression') {
            initializer = (initializer as unknown as { Expression: ParseNode }).Expression;
          }
          if (!initializer) {
            // A pattern binds a projection, so its RHS is not the value of
            // any one binding. Its evaluation (including computed keys and
            // defaults) is still required to establish the binding.
            if (declaration.node.type === 'LexicalBinding' && declaration.node.BindingPattern) {
              const inner = judged(declaration.node, () => violation(declaration.node));
              if (inner !== undefined) return `a read of ${name}, whose binding pattern holds ${inner}`;
            }
            continue;
          }
          // `const C = class {}` names a class exactly as a class declaration
          // does. The floor excludes a class EXPRESSION because a builder that
          // evaluated one would mint a new nominal type per evaluation; reading
          // a binding that already holds one mints nothing.
          if (initializer.type === 'ClassExpression') continue;
          const inner = judged(declaration.node, () => violation(initializer));
          if (inner !== undefined) return `a read of ${name}, whose initializer holds ${inner}`;
          continue;
        }
        case 'function': {
          if (context.assigned(name, reference)) return `a use of ${name}, which the program reassigns`;
          const inner = judged(declaration.node, () => violation(declaration.node));
          if (inner !== undefined) return `a use of ${name}, whose body holds ${inner}`;
          continue;
        }
        default:
          continue;
      }
    }
    return undefined;
  };
  return violation;
}

/** Whether a predicate reads a receiver or a result, which only a call has. */
const readsCallSubject = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(readsCallSubject);
  if (!isNode(value) || /Function|Method|Class/.test(value.type)) return false;
  return ['ThisExpression', 'SuperProperty', 'SuperCall', 'ContractReturn'].includes(value.type)
    || Object.entries(value).some(([key, child]) => !['parent', 'location', 'sourceText'].includes(key) && readsCallSubject(child));
};

/**
 * #sec-generic-where: the clauses of a member that read no generic parameters
 * but those among _bound_, and nothing that only a call has. They answer alike
 * for every call, so for one application of the declaration around the member
 * they decide whether it can be called at all.
 */
export function DecidingClauses(member: ParseNode, bound: readonly ParseNode.TypeParameter[]): readonly ParseNode.WhereClause[] {
  const clauses = (member as { WhereClauses?: readonly ParseNode.WhereClause[] | null }).WhereClauses ?? [];
  return clauses.filter(({ RefinementPredicate }) => !readsCallSubject(RefinementPredicate) && LexicalFreeReferences(RefinementPredicate as ParseNode).every((reference) => {
    const binding = ResolveBindingDeclaration(reference, reference.name);
    const list = (binding?.node as { TypeParameters?: { TypeParameterList?: readonly ParseNode.TypeParameter[], Captures?: readonly ParseNode.TypeParameter[] } | null } | undefined)?.TypeParameters;
    return binding?.kind !== 'parameter' && (binding?.kind !== 'type-parameter'
      || [...(list?.TypeParameterList ?? []), ...(list?.Captures ?? [])].some((parameter) => parameter.BindingIdentifier.name === reference.name && bound.includes(parameter)));
  }));
}

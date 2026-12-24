import type { ParseNode } from '../parser/ParseNode.mts';
import { ForPatternPositions } from './pattern-scopes.mts';

/**
 * #sec-derived-constructor-initialization: whether `super()` has been called at
 * each point of a derived constructor, over the paths of #sec-divergence.
 *
 * A state is the set of answers the paths to a point give. It holds `BEFORE`
 * where some path has not called `super()`, `AFTER` where some path has, and
 * nothing where no path arrives.
 */
type State = number;
const BEFORE = 1;
const AFTER = 2;

export interface InitializationFault {
  /** The constructor can end uninitialized, uses `this` too early, or initializes it a second time. */
  readonly kind: 'unfinished' | 'early' | 'repeated';
  /** The use, the second call or the `return`, or the constructor where control runs off its end. */
  readonly node: ParseNode;
  /** Whether no path to the node has called `super()`, and not only some. */
  readonly certain: boolean;
}

/** The states control leaves a statement with, other than by completing it. */
interface Exits {
  readonly break: Map<string, State>;
  readonly continue: Map<string, State>;
  readonly return: Map<ParseNode, State>;
  throw: State;
}

const FUNCTION = /^(?:Async)?(?:Function|Generator)(?:Declaration|Expression)$|^(?:Async)?ArrowFunction$/;
const METHOD = /^(?:Async)?(?:Generator)?Method$|^MethodDefinition$/;
/** Fields of a node that are not evaluated with it. */
const UNEVALUATED = new Set(['parent', 'location', 'sourceText', 'strict', 'Type', 'TypeAnnotation', 'TypeParameters', 'TypeArguments']);

const children = (node: ParseNode): ParseNode[] => Object.entries(node)
  .flatMap(([key, value]) => (UNEVALUATED.has(key) ? [] : value as unknown))
  .filter((child): child is ParseNode => !!child && typeof child === 'object' && typeof (child as { type?: unknown }).type === 'string')
  .sort((a, b) => (a.location?.startIndex ?? 0) - (b.location?.startIndex ?? 0));

/** Whether `super()` may be called at a time the text does not show, by an arrow function or a direct `eval`. */
const initializesElsewhere = (node: ParseNode, deferred = false): boolean => {
  if (node.type === 'SuperCall' && deferred) return true;
  if (node.type === 'CallExpression') {
    let callee: ParseNode = node.CallExpression;
    while (callee.type === 'ParenthesizedExpression') callee = callee.Expression;
    if (callee.type === 'IdentifierReference' && callee.name === 'eval') return true;
  }
  const arrow = node.type.endsWith('ArrowFunction') || (node.type === 'DoExpression' && (node.star || node.async));
  if (!arrow && FUNCTION.test(node.type)) return false;
  return evaluatedParts(node).some((part) => initializesElsewhere(part, deferred || arrow));
};

/** The parts of a node that see the `this` it is written in. A method and a class body have their own, except in decorators and computed names. */
const evaluatedParts = (node: ParseNode): ParseNode[] => {
  if (node.type === 'InterfaceDeclaration' || node.type === 'TypeAliasDeclaration') return [];
  if (METHOD.test(node.type)) {
    const { Decorators, ClassElementName } = node as ParseNode.MethodDefinition;
    return [...(Decorators ?? []), ClassElementName];
  }
  if (node.type !== 'ClassDeclaration' && node.type !== 'ClassExpression') return children(node);
  const { ClassHeritage, ClassBody } = node.ClassTail;
  return [...(node.Decorators ?? []), ...(ClassHeritage ? [ClassHeritage] : []), ...(ClassBody ?? []).flatMap((element) => {
    const { Decorators, ClassElementName } = element as Partial<ParseNode.FieldDefinition>;
    return [...(Decorators ?? []), ...(ClassElementName ? [ClassElementName] : [])];
  })];
};

export function InitializationFaults(
  constructor: ParseNode.MethodDefinition,
  covers: (node: ParseNode) => boolean,
  nonReturning: (node: ParseNode) => boolean,
): readonly InitializationFault[] {
  const parameters = constructor.UniqueFormalParameters ?? [];
  const { FunctionStatementList } = constructor.FunctionBody;
  if ([...parameters, ...FunctionStatementList].some((node) => initializesElsewhere(node))) return [];

  const faults: InitializationFault[] = [];
  // A loop and a `finally` block are followed more than once. Only one of the
  // passes, made with every state that can arrive, reports.
  let reporting = true;
  const fault = (kind: InitializationFault['kind'], node: ParseNode, state: State): void => {
    if (reporting) faults.push({ kind, node, certain: !(state & AFTER) });
  };

  const none = (): Exits => ({ break: new Map(), continue: new Map(), return: new Map(), throw: 0 });
  let exits = none();
  const add = <K,>(to: Map<K, State>, key: K, state: State): void => {
    if (state) to.set(key, (to.get(key) ?? 0) | state);
  };
  const take = (from: Map<string, State>, label: string): State => {
    const state = from.get(label) ?? 0;
    from.delete(label);
    return state;
  };
  const leave = (by: Exits, through = (state: State): State => state): void => {
    by.break.forEach((state, label) => add(exits.break, label, through(state)));
    by.continue.forEach((state, label) => add(exits.continue, label, through(state)));
    by.return.forEach((state, node) => add(exits.return, node, through(state)));
    exits.throw |= through(by.throw);
  };
  const collect = (action: () => State): [State, Exits] => {
    const outer = exits;
    exits = none();
    try {
      return [action(), exits];
    } finally {
      exits = outer;
    }
  };
  /** Follow a statement for its result alone. */
  const quietly = (action: () => State): State => {
    const outer = reporting;
    reporting = false;
    try {
      return collect(action)[0];
    } finally {
      reporting = outer;
    }
  };

  const sequence = (nodes: Iterable<ParseNode>, state: State): State => {
    for (const node of nodes) state = expression(node, state);
    return state;
  };

  /** A declaration, or an expression, whose parts are evaluated in the order they are written unless the form says otherwise. */
  const expression = (node: ParseNode | null | undefined, state: State): State => {
    // Whatever is evaluated here may throw, but for the `true` of an endless loop.
    if (!node || !state || node.type === 'BooleanLiteral') return state;
    exits.throw |= state;
    switch (node.type) {
      case 'ThisExpression':
      case 'SuperProperty':
        if (state & BEFORE) fault('early', node, state);
        // The paths that have not called `super()` end here, in an exception.
        return node.type === 'SuperProperty' ? expression(node.Expression, state & AFTER) : state & AFTER;
      case 'SuperCall': {
        const called = sequence(node.Arguments, state);
        if (called === AFTER) fault('repeated', node, called);
        if (!(called & BEFORE)) return 0;
        // The field initializers run with `this` initialized, and may throw.
        exits.throw |= AFTER;
        return AFTER;
      }
      case 'ConditionalExpression': {
        const tested = expression(node.ShortCircuitExpression, state);
        return expression(node.AssignmentExpression_a, tested) | expression(node.AssignmentExpression_b, tested);
      }
      case 'LogicalANDExpression':
      case 'LogicalORExpression':
      case 'CoalesceExpression':
      case 'OptionalExpression': {
        const [first, second] = children(node);
        const tested = expression(first, state);
        return tested | expression(second, tested);
      }
      case 'AssignmentExpression': {
        const target = node.LeftHandSideExpression;
        if (node.AssignmentOperator === '=' && (target.type === 'ObjectLiteral' || target.type === 'ArrayLiteral')) {
          return assigned(target, expression(node.AssignmentExpression, state));
        }
        const read = expression(target, state);
        const stored = expression(node.AssignmentExpression, read);
        return ['??=', '||=', '&&='].includes(node.AssignmentOperator) ? read | stored : stored;
      }
      case 'LexicalBinding':
      case 'VariableDeclaration':
        return expression(node.BindingPattern, expression(node.TypedInitializer ?? node.Initializer, state));
      case 'SingleNameBinding':
        return state | expression(node.TypedInitializer ?? node.Initializer, state);
      case 'BindingElement':
        return expression(node.BindingPattern, state | expression(node.Initializer, state));
      case 'NewExpression':
        return sequence([node.MemberExpression, ...(node.Arguments ?? []), ...(node.PlacementArguments ?? [])], state);
      case 'DoExpression':
        return node.star || node.async || !node.Block ? state : statement(node.Block, state);
      case 'MatchExpression': {
        let reached = expression(node.Expression, state);
        let matched = 0;
        for (const clause of node.Clauses) {
          const bound = expression(clause.Pattern, reached);
          const entered = expression(clause.Guard, bound);
          const result = clause.IsBlock ? statement(clause.Body, entered) : expression(clause.Body, entered);
          reached |= bound | entered;
          if (clause.IsThrow) continue;
          if (node.All) reached |= result;
          else matched |= result;
        }
        // A value no clause matches throws.
        return node.All ? reached : matched;
      }
      default: {
        if (FUNCTION.test(node.type)) return state;
        const result = sequence(evaluatedParts(node), state);
        return (node.type === 'CallExpression' || node.type === 'TaggedTemplateExpression') && nonReturning(node) ? 0 : result;
      }
    }
  };

  /** A target of a destructuring assignment. Its default is evaluated only if it is needed. */
  const assigned = (node: ParseNode, state: State): State => {
    switch (node.type) {
      case 'AssignmentExpression': {
        const target = assigned(node.LeftHandSideExpression, state);
        return target | expression(node.AssignmentExpression, target);
      }
      case 'CoverInitializedName':
        return state | expression(node.Initializer, state);
      case 'ObjectLiteral':
      case 'ArrayLiteral':
      case 'PropertyDefinition':
      case 'SpreadElement':
        return children(node).reduce((at, part) => assigned(part, at), state);
      default:
        return expression(node, state);
    }
  };

  /** What following a statement quietly gives, by the state it is entered with. */
  const followed = new WeakMap<ParseNode, Map<State, [State, Exits]>>();
  const statement = (node: ParseNode, state: State): State => {
    if (!state || reporting) return state && follow(node, state);
    let results = followed.get(node);
    if (!results) followed.set(node, results = new Map());
    let result = results.get(state);
    if (!result) results.set(state, result = collect(() => follow(node, state)));
    leave(result[1]);
    return result[0];
  };
  const statements = (list: readonly ParseNode[], state: State): State => list.reduce((at, node) => statement(node, at), state);

  const follow = (node: ParseNode, state: State): State => {
    switch (node.type) {
      case 'EmptyStatement':
      case 'DebuggerStatement':
        return state;
      case 'Block':
        return statements(node.StatementList, sequence(node.Decorators ?? [], state));
      case 'IfStatement': {
        const tested = expression(node.Expression, state);
        return statement(node.Statement_a, tested) | (node.Statement_b ? statement(node.Statement_b, tested) : tested);
      }
      case 'ReturnStatement':
        // An expression may give back another object. A typed class returns only
        // `this`, which is a use of it.
        if (node.Expression) expression(node.Expression, state);
        else add(exits.return, node, state);
        return 0;
      case 'ThrowStatement':
        exits.throw |= expression(node.Expression, state);
        return 0;
      case 'BreakStatement':
        add(exits.break, node.LabelIdentifier?.name ?? '', state);
        return 0;
      case 'ContinueStatement':
        add(exits.continue, node.LabelIdentifier?.name ?? '', state);
        return 0;
      case 'LabelledStatement': {
        const [end, inner] = collect(() => statement(node.LabelledItem, state));
        const left = take(inner.break, node.LabelIdentifier.name);
        leave(inner);
        return end | left;
      }
      case 'SwitchStatement': {
        const { CaseClauses_a = [], DefaultClause, CaseClauses_b = [] } = node.CaseBlock;
        // The labels are tested in turn, and a clause is entered from its own.
        let tested = expression(node.Expression, state);
        const entries = new Map<ParseNode, State>();
        for (const clause of [...CaseClauses_a, ...CaseClauses_b]) {
          tested = expression(clause.Expression, tested);
          entries.set(clause, tested);
        }
        if (DefaultClause) entries.set(DefaultClause, tested);
        const [end, inner] = collect(() => [...CaseClauses_a, ...(DefaultClause ? [DefaultClause] : []), ...CaseClauses_b]
          .reduce((at, clause) => statements(clause.StatementList ?? [], at | entries.get(clause)!), 0));
        const left = take(inner.break, '');
        leave(inner);
        return end | left | (DefaultClause || covers(node) ? 0 : tested);
      }
      case 'TryStatement': {
        const [completed, attempt] = collect(() => statement(node.Block, state));
        const raised = attempt.throw;
        const handlers = node.CatchClauses ?? (node.Catch ? [node.Catch] : []);
        // An exception no typed handler takes goes on.
        if (handlers.some((handler) => !handler.TypeAnnotation)) attempt.throw = 0;
        const [end, inner] = collect(() => {
          leave(attempt);
          return handlers.reduce((at, handler) => at | statement(handler.Block, expression(handler.CatchParameter, raised)), completed);
        });
        const last = node.Finally;
        if (!last) {
          leave(inner);
          return end;
        }
        // Every path out goes through the `finally` block, and goes on from
        // there unless the block itself leaves.
        statement(last, [end, inner.throw, ...inner.break.values(), ...inner.continue.values(), ...inner.return.values()]
          .reduce((all, at) => all | at));
        const through = (at: State): State => quietly(() => statement(last, at));
        leave(inner, through);
        return through(end);
      }
      case 'ForStatement':
      case 'ForInStatement':
      case 'ForOfStatement':
      case 'WhileStatement':
      case 'DoWhileStatement':
        return loop(node, state);
      default:
        return expression(node, state);
    }
  };

  const loop = (node: ParseNode.ForStatement | ParseNode.ForInStatement | ParseNode.ForOfStatement
    | ParseNode.WhileStatement | ParseNode.DoWhileStatement, state: State): State => {
    let entry = state;
    let target: ParseNode | undefined;
    let test: ParseNode | undefined;
    let update: ParseNode | undefined;
    if (node.type === 'ForStatement') {
      ({ test, update } = ForPatternPositions(node));
      entry = sequence(node.VariableDeclarationList ?? (node.LexicalDeclaration ? [node.LexicalDeclaration] : node.Expression_a ? [node.Expression_a] : []), state);
    } else if (node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
      entry = expression(node.type === 'ForInStatement' ? node.Expression : node.AssignmentExpression, state);
      target = node.LeftHandSideExpression ?? node.ForDeclaration ?? node.ForBinding;
    } else {
      test = node.Expression;
    }
    const labels = [''];
    for (let at = node.parent; at?.type === 'LabelledStatement'; at = at.parent) labels.push(at.LabelIdentifier.name);
    const bodyFirst = node.type === 'DoWhileStatement';
    const turn = (head: State): { tested: State, next: State, left: State } => {
      const tested = bodyFirst ? head : expression(test, head);
      const [end, inner] = collect(() => statement(node.Statement, target ? assigned(target, tested) : tested));
      const again = labels.reduce((at, label) => at | take(inner.continue, label), end);
      const left = take(inner.break, '');
      leave(inner);
      return { tested, next: expression(bodyFirst ? test : update, again), left };
    };
    let head = entry;
    for (let before = 0; before !== head;) {
      before = head;
      head |= quietly(() => turn(before).next);
    }
    // Asking an iterator for its next value may throw.
    if (target) exits.throw |= head;
    const { tested, next, left } = turn(head);
    const endless = test ? test.type === 'BooleanLiteral' && test.value : node.type === 'ForStatement';
    return left | (endless ? 0 : bodyFirst ? next : tested);
  };

  const end = statements(FunctionStatementList, sequence(parameters, BEFORE));
  exits.return.forEach((state, node) => {
    if (state & BEFORE) fault('unfinished', node, state);
  });
  if (end & BEFORE) fault('unfinished', constructor, end);
  return faults;
}

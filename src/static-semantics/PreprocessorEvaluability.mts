import type { ParseNode } from '../parser/ParseNode.mts';
import { setNodeParent } from '../parse.mts';
import { ResolveBindingDeclaration } from '../type-system/compile-time-evaluability.mts';
import { IsThreadingGlobal } from '../type-system/fragment-library.mts';

/**
 * The bindings a preprocessor module may not name.
 *
 * Each is here because naming it makes expansion NON-DETERMINISTIC, which is a
 * narrower and sharper test than "impure". `Date` and `Math` are ECMA-262, not
 * host additions - an earlier draft of the design drew the line at
 * "262 versus host-defined" and that line admits both.
 */
const FORBIDDEN = new Map<string, string>([
  ['Date', 'the wall clock'],
  ['Temporal', 'the wall clock'],
  ['Math', 'randomness (Math.random)'],
  ['WeakRef', 'observable garbage collection'],
  ['FinalizationRegistry', 'observable garbage collection'],
  ['SharedArrayBuffer', 'cross-agent state'],
  ['Intl', "the host's locale data"],
  ['fetch', 'the network'],
  ['XMLHttpRequest', 'the network'],
  ['setTimeout', 'timers'],
  ['setInterval', 'timers'],
  ['queueMicrotask', 'timers'],
  ['globalThis', 'ambient state'],
  ['eval', 'ambient state'],
]);

export interface EvaluabilityViolation {
  readonly name: string;
  readonly why: string;
  readonly node: ParseNode;
}

/**
 * The first name a `constant` Block reads from OUTSIDE itself, or *undefined*.
 *
 * A different question from FirstEvaluabilityViolation below, and reusing that
 * one here was wrong in both directions.
 *
 * It tests NON-DETERMINISM, by a blocklist of names whose use would make an
 * expansion irreproducible across builds. A `constant` Block needs something
 * else: its value is computed once per site and reused, so what must be
 * impossible is DEPENDING ON ANYTHING THAT VARIES BETWEEN EVALUATIONS. Measured,
 * the blocklist is
 *
 *   - too lax: `function f(x) { return constant { x + 1 }; }` passes it, and
 *     that is the exact hazard - the first call's `x` is cached and answered
 *     for every later one;
 *   - too strict: `constant { Math.max(1, 2) }` fails it, because `Math` is
 *     listed for `Math.random`, though `Math.max` cannot observe how many times
 *     it ran.
 *
 * The sound rule is that the Block is CLOSED: it reads nothing from outside
 * itself. Then its value is a property of the site and of nothing else, which is
 * exactly what "evaluated once" needs to be unobservable. It also subsumes the
 * blocklist, since `globalThis` and `Date` are free references too - one rule
 * instead of two.
 *
 * The cost is real and worth stating: `constant { buildTable() }` calling a
 * module-scope helper is refused. Admitting a reference to a module-scope
 * `const` would relax it soundly and needs scope resolution this walk does not
 * have; it is a later decision, not a gap in this one.
 */
export function FirstFreeReference(root: ParseNode, available: ReadonlySet<string> = new Set()): EvaluabilityViolation | undefined {
  let found: EvaluabilityViolation | undefined;
  const bound = new Set<string>(available);

  // Two passes: a binding may be used before its declaration is walked - a
  // function declaration is hoisted, and `const a = 1; a;` reads in source order
  // but `f(); function f() {}` does not.
  const collect = (node: unknown): void => {
    if (node === null || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(collect);
      return;
    }
    const n = node as ParseNode & { type?: string, name?: string };
    if (typeof n.type !== 'string') return;
    if (n.type === 'BindingIdentifier' && typeof n.name === 'string') {
      bound.add(n.name);
    }
    for (const key of Object.keys(n)) {
      if (key === 'location' || key === 'sourceText' || key === 'strict' || key === 'parent') {
        continue;
      }
      collect((n as unknown as Record<string, unknown>)[key]);
    }
  };

  const visit = (node: unknown): void => {
    if (found || node === null || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const n = node as ParseNode & { type?: string, name?: string };
    if (typeof n.type !== 'string') return;
    if (n.type === 'IdentifierReference' && typeof n.name === 'string' && !bound.has(n.name)) {
      found = { name: n.name, why: 'a binding outside the block', node: n };
      return;
    }
    for (const key of Object.keys(n)) {
      if (key === 'location' || key === 'sourceText' || key === 'strict' || key === 'parent') {
        continue;
      }
      visit((n as unknown as Record<string, unknown>)[key]);
    }
  };

  collect(root);
  visit(root);
  return found;
}

/** First forbidden ambient read. A declared zero is parsed before its
 * enclosing bindings are known, so the checker resolves threading names there. */
export function FirstEvaluabilityViolation(root: ParseNode, { deferThreading = false } = {}): EvaluabilityViolation | undefined {
  // A standalone Parser.parseModule() has no parent links yet.
  if (root.type === 'Module' || root.type === 'Script') setNodeParent(root, undefined);
  let found: EvaluabilityViolation | undefined;
  const shadowed = new Set<string>();

  const visit = (node: unknown): void => {
    if (found || node === null || typeof node !== 'object') {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const n = node as ParseNode & { type?: string, name?: string };
    if (typeof n.type !== 'string') return;
    // Standalone parser clients can supply a tree before parent links
    // exist. On linked trees use the actual declaration, including one
    // outside a builder or a replacement decorator.
    if (!n.parent && n.type === 'BindingIdentifier' && typeof n.name === 'string') {
      shadowed.add(n.name);
    }
    if (n.type === 'IdentifierReference' && typeof n.name === 'string') {
      const why = FORBIDDEN.get(n.name) ?? (!deferThreading && IsThreadingGlobal(n.name) ? 'cross-agent state' : undefined);
      if (why && !(n.parent ? ResolveBindingDeclaration(n, n.name) : shadowed.has(n.name))) {
        found = { name: n.name, why, node: n };
        return;
      }
    }
    for (const key of Object.keys(n)) {
      // `parent` points back up the tree: a node from a whole program, as the
      // checker passes, would otherwise be walked from its ancestors again.
      if (key === 'location' || key === 'sourceText' || key === 'strict' || key === 'parent') {
        continue;
      }
      visit((n as unknown as Record<string, unknown>)[key]);
    }
  };
  visit(root);
  return found;
}

/**
 * Every identifier reference in _root_ that no binding within _root_ declares,
 * in source order.
 *
 * The same COARSE scoping as FirstFreeReference: a name bound anywhere inside
 * _root_ - a parameter, a local, a nested function's own declaration - counts
 * as bound throughout it. That errs toward reporting nothing, which is the
 * right direction for a rule that turns a reference into an early error: a
 * shadowed name is never reported, and an unshadowed one always is.
 */
export function FreeReferences(root: ParseNode): readonly (ParseNode & { name: string })[] {
  const bound = new Set<string>();
  const found: (ParseNode & { name: string })[] = [];
  const skip = (key: string) => key === 'location' || key === 'sourceText' || key === 'strict' || key === 'parent';
  const collect = (node: unknown): void => {
    if (node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(collect);
      return;
    }
    const n = node as ParseNode & { type?: string, name?: string };
    if (typeof n.type !== 'string') return;
    if (n.type === 'BindingIdentifier' && typeof n.name === 'string') bound.add(n.name);
    for (const key of Object.keys(n)) {
      if (!skip(key)) collect((n as unknown as Record<string, unknown>)[key]);
    }
  };
  const visit = (node: unknown): void => {
    if (node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const n = node as ParseNode & { type?: string, name?: string };
    if (typeof n.type !== 'string') return;
    if (n.type === 'IdentifierReference' && typeof n.name === 'string' && !bound.has(n.name)) {
      found.push(n as ParseNode & { name: string });
      return;
    }
    for (const key of Object.keys(n)) {
      if (!skip(key)) visit((n as unknown as Record<string, unknown>)[key]);
    }
  };
  collect(root);
  visit(root);
  return found;
}

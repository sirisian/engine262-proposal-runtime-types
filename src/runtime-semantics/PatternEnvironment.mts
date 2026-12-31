import { InitializeReferencedBinding } from '../abstract-ops/reference-operations.mts';
import { Q } from '../completion.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { ResolveBinding, type ExecutionContext } from '../execution-context/ExecutionContext.mts';
import { DeclarativeEnvironmentRecord, RefBindingHolder } from '../execution-context/Environment.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { PatternBindingNames, PatternBindingsAfter, PatternScopeOf } from '../type-system/pattern-scopes.mts';
import { RetainBindingResult } from '../type-system/result-dependencies.mts';
import { Value } from '../value.mts';

/** #sec-is-pattern: expose the successful matches governing this position. */
export function PatternEnvironmentFor(node: ParseNode, context: ExecutionContext): DeclarativeEnvironmentRecord | undefined {
  const sites = PatternScopeOf(node);
  if (!sites.length) return undefined;
  const environment = new DeclarativeEnvironmentRecord(context.LexicalEnvironment);
  for (const site of sites) {
    const captured = context.PatternEnvironments?.get(site);
    if (!captured) continue;
    for (const binding of PatternBindingNames(site.Pattern ?? null)) {
      const name = Value(binding.Name);
      const cell = captured.bindings.get(name);
      if (cell) environment.bindings.set(name, cell);
    }
  }
  // Share the immutable cells, while retaining the current outer environment:
  // a for-loop updater runs after CreatePerIterationEnvironment copies its locals.
  return environment;
}

/** #sec-is-pattern: a statement that has completed normally initializes the names that its test leaves to the statements after it. */
export function* InitializePatternNames(statement: ParseNode, context: ExecutionContext): PlainEvaluator<void> {
  for (const site of PatternBindingsAfter(statement)) {
    const captured = context.PatternEnvironments?.get(site);
    for (const name of new Set(PatternBindingNames(site.Pattern ?? null).map((binding) => binding.Name))) {
      const cell = captured?.bindings.get(Value(name));
      if (!cell?.value) continue;
      const reference = Q(yield* ResolveBinding(Value(name), undefined, true));
      Q(yield* InitializeReferencedBinding(reference, cell.value));
      const binding = RefBindingHolder(reference.Base as DeclarativeEnvironmentRecord, Value(name))?.bindings.get(Value(name));
      if (binding) binding.declaredType = cell.declaredType;
      RetainBindingResult(reference, cell);
    }
  }
}

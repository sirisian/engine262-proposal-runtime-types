import type { ModuleRequestRecord } from '../static-semantics/ModuleRequests.mts';
import type { HostLoadImportedModulePayloadOpaque } from '../host-defined/engine.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { createEffects } from './effects.mts';
import { allowRead } from './collector.mts';
import { isCycle } from './memo.mts';
import { createView } from './views.mts';
import {
  SyntheticModuleRecord, FinishLoadingImportedModule, surroundingAgent, type Realm, type ScriptRecord, type CyclicModuleRecord,
  ResolveInitializedBinding, isModuleNamespaceObject, CreateBuiltinFunction, Value, Q, Throw, type PlainEvaluator,
} from '#self';

const modules = new WeakMap<Realm, SyntheticModuleRecord>();
const identities = new WeakSet<object>();
export function isReactivityModule(module: object) {
  return module === modules.get(surroundingAgent.currentRealmRecord);
}

// Inspect the actual binding without executing getters or reading a memo.
// Only simple aliases and real namespace exports carry declaration privilege.
export function memoDecorator(decorator: ParseNode.Decorator) {
  const realm = surroundingAgent.currentRealmRecord;
  if (!modules.has(realm)) return false;
  let expr: ParseNode | undefined = decorator.MemberExpression ?? decorator.ParenthesizedExpression ?? decorator.CallExpression?.CallExpression;
  while (expr?.type === 'ParenthesizedExpression') expr = expr.Expression;
  const env = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  if (expr?.type === 'IdentifierReference') {
    const value = ResolveInitializedBinding(env, expr.name)?.value;
    return !!value && identities.has(value);
  }
  if (expr?.type === 'MemberExpression' && expr.MemberExpression.type === 'IdentifierReference' && expr.IdentifierName) {
    const ns = ResolveInitializedBinding(env, expr.MemberExpression.name)?.value;
    if (ns && isModuleNamespaceObject(ns)) {
      const resolution = ns.Module.ResolveExport(Value(expr.IdentifierName.name));
      if (resolution && resolution !== 'ambiguous' && typeof resolution.BindingName !== 'string') {
        const binding = ResolveInitializedBinding(resolution.Module.Environment, resolution.BindingName.stringValue());
        return !!binding?.value && identities.has(binding.value);
      }
    }
  }
  return false;
}

export function LoadReactivityModule(referrer: CyclicModuleRecord | ScriptRecord | Realm, request: ModuleRequestRecord,
  payload: HostLoadImportedModulePayloadOpaque): boolean {
  if (request.Specifier !== 'std:reactivity' || request.Phase !== 'evaluation' || !surroundingAgent.feature('runtime-types')) return false;
  const realm = 'Realm' in referrer ? referrer.Realm : referrer;
  let module = modules.get(realm);
  if (!module) {
    let initialized = false;
    module = new SyntheticModuleRecord({
      Realm: realm, Environment: undefined, Namespace: undefined, HostDefined: { specifier: request.Specifier },
      ExportNames: ['memo', 'effect', 'Changes', 'isCycle', 'view'].map((name) => Value(name)),
      * EvaluationSteps(record): PlainEvaluator {
        if (initialized) return;
        const memo = CreateBuiltinFunction(() => Throw.TypeError('$1', Value('Expected @memo const with one simple initializer')), 0, 'memo', []);
        identities.add(memo);
        const identify = CreateBuiltinFunction(([value = Value.undefined]) => Value(isCycle(value)), 1, 'isCycle', []);
        allowRead(identify);
        const { effect, changes } = createEffects();
        Q(yield* record.SetSyntheticExport(Value('memo'), memo));
        Q(yield* record.SetSyntheticExport(Value('effect'), effect));
        Q(yield* record.SetSyntheticExport(Value('Changes'), changes));
        Q(yield* record.SetSyntheticExport(Value('isCycle'), identify));
        Q(yield* record.SetSyntheticExport(Value('view'), createView()));
        initialized = true;
      },
    });
    // A second graph in the same realm must not replace the environment that
    // the first graph's import entries already reference.
    const link = module.Link.bind(module);
    const singleton = module;
    module.Link = () => (singleton.Environment ? undefined : link());
    modules.set(realm, module);
  }
  FinishLoadingImportedModule(referrer, request, payload, module);
  return true;
}

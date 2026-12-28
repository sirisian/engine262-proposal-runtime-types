import { LoadReactivityModule } from '../reactivity/module.mts';
import { Value } from '../value.mts';
import {
  EnsureCompletion,
  NormalCompletion,
  ThrowCompletion,
  Q, X,
  type PlainCompletion,
} from '../completion.mts';
import { GlobalDeclarationInstantiation } from '../runtime-semantics/all.mts';
import {
  Evaluate, type PlainEvaluator, type ValueEvaluator,
} from '../evaluator.mts';
import { kInternal } from '../utils/internal.mts';
import {
  AbstractModuleRecord, CyclicModuleRecord, ObjectValue, type ValueCompletion, type ModuleRecordHostDefined, type ParseScriptHostDefined, type ScriptRecord,
  ManagedRealm,
  SourceTextModuleRecord,
  type ModuleRequestRecord,
  Realm,
  isEvaluator,
  type EpochNanoseconds,
  type ArrayBufferObject,
  type Intrinsics,
  type JobQueue,
  type EventLoop,
  type EventLoopRunType,
  Agent,
} from '../index.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { PromiseObject } from '../intrinsics/Promise.mts';
import type { FinalizationRegistryObject } from '../intrinsics/FinalizationRegistry.mts';
import type { ShadowRealmObject } from '../intrinsics/ShadowRealm.mts';
import { ExecutionContext } from '../execution-context/ExecutionContext.mts';
import { RunPreEvaluationTypeCheck } from '../type-system/check-pass.mts';
import { LoadStandardKitModule } from '../type-system/std-types.mts';
import type { ThreadCluster } from './thread-cluster.mts';
import {
  FinishLoadingImportedModule,
  type FunctionObject,
  GraphLoadingState,
  PromiseCapabilityRecord,
  surroundingAgent,
  Throw,
} from '#self';

export interface Engine262Feature {
  name: string;
  flag: string;
  url: string;
  enableInPlayground?: boolean;
}

// unflag a feature when it reaches stage 3.
export const FEATURES = ([
  // stage 3, but too big
  {
    name: 'Decorators',
    flag: 'decorators',
    url: 'https://github.com/tc39/proposal-decorators',
    enableInPlayground: false,
  },
  {
    name: 'Skip bugfix for field initializers in decorator',
    flag: 'decorators.no-bugfix.1',
    url: '',
  },
  {
    name: 'Runtime Types',
    flag: 'runtime-types',
    url: 'https://github.com/sirisian/proposal-runtime-types',
    enableInPlayground: true,
  },
  {
    name: 'Temporal',
    flag: 'temporal',
    url: 'https://github.com/tc39/proposal-temporal',
    enableInPlayground: true,
  },
  // stage 2.7
  {
    name: 'Iterator#join',
    flag: 'iterator.join',
    url: 'https://github.com/tc39/proposal-iterator-join',
    enableInPlayground: false,
  },
  {
    name: 'Promise.allKeyed',
    flag: 'promise.allkeyed',
    url: 'https://github.com/tc39/proposal-await-dictionary',
    enableInPlayground: false,
  },
  // stage 2
  {
    name: 'FinalizationRegistry#cleanupSome',
    flag: 'cleanup-some',
    url: 'https://github.com/tc39/proposal-cleanup-some',
    enableInPlayground: false,
  },
  {
    name: 'RegExp Buffer Boundaries',
    flag: 'regexp-buffer-boundaries',
    url: 'https://github.com/tc39/proposal-regexp-buffer-boundaries',
    enableInPlayground: false,
  },
  {
    name: 'Deferred Re-exports',
    flag: 'export-defer',
    url: 'https://github.com/tc39/proposal-deferred-reexports',
    enableInPlayground: false,
  },
]) as const satisfies Engine262Feature[];
Object.freeze(FEATURES);
FEATURES.forEach(Object.freeze);
export type Feature = typeof FEATURES[number]['flag'];

/** https://tc39.es/ecma262/#sec-host-promise-rejection-tracker */
export type HostPromiseRejectionTracker = (promise: PromiseObject, operation: 'reject' | 'handle') => void;
export interface HostHooks {
  /** https://tc39.es/ecma262/#sec-host-cleanup-finalization-registry */
  HostEnqueueFinalizationRegistryCleanupJob?(finalizationRegistry: FinalizationRegistryObject): void;
  /** https://tc39.es/ecma262/#sec-hostensurecancompilestrings */
  HostEnsureCanCompileStrings?(calleeRealm: Realm, parameterStrings: readonly string[], bodyString: string, direct: boolean): PlainEvaluator | PlainCompletion<void>;
  /** https://tc39.es/ecma262/#sec-hosthassourcetextavailable */
  HostHasSourceTextAvailable?(func: FunctionObject): boolean;
  /** https://tc39.es/proposal-shadowrealm/#sec-hostinitializeshadowrealm */
  HostInitializeShadowRealm?(realmRec: Realm, innerContext: ExecutionContext, O: ShadowRealmObject): PlainEvaluator | PlainCompletion<void>;
  /** https://tc39.es/ecma262/#sec-hostgetmodulesourcemodulerecord */
  HostGetModuleSourceModuleRecord?(specifier: ObjectValue): AbstractModuleRecord | 'not-a-source';
  /** https://tc39.es/ecma262/#sec-#sec-HostLoadImportedModule */
  HostLoadImportedModule?(referrer: CyclicModuleRecord | ScriptRecord | Realm, moduleRequest: ModuleRequestRecord, hostDefined: ModuleRecordHostDefined | undefined, payload: HostLoadImportedModulePayloadOpaque): void;
  /** https://tc39.es/ecma262/#sec-host-promise-rejection-tracker */
  HostPromiseRejectionTrackers?: Set<HostPromiseRejectionTracker>;
  /** https://tc39.es/ecma262/#sec-hostresizearraybuffer */
  HostResizeArrayBuffer?(buffer: ArrayBufferObject, newByteLength: number): 'handled' | 'unhandled';
  /** https://tc39.es/proposal-temporal/#sec-hostsystemutcepochnanoseconds */
  HostSystemUTCEpochNanoseconds?(global: ObjectValue): EpochNanoseconds;
}

export interface DebuggerPauseReason {
  readonly reason: 'debugCommand' | 'other';
  readonly hitBreakpoints?: readonly string[];
}

export interface AgentHostDefined {
  errorStackAttachNativeStack?: boolean;
  features?: readonly string[];
  hostHooks?: HostHooks;
  jobQueue?: JobQueue;
  eventLoop?: (agent: Agent) => EventLoop;
  eventLoopRunType?: EventLoopRunType;
  startEventLoop?: boolean;
  /**
   * proposal-runtime-types #sec-relationship-to-typed-arrays: reported once per
   * agent when a DEPRECATED feature is first used.
   *
   * Once per agent rather than per use: a diagnostic that fires inside a loop
   * over binary data is noise, and noise is ignored. The purpose is to tell an
   * author that the family they are using has a successor, which needs saying
   * one time.
   *
   * Nothing about it is observable to an ECMAScript program - no property, no
   * altered result, no thrown completion - and an implementation that does not
   * install it is conforming. `replacement` is required rather than optional
   * because a notice that says only "deprecated" leaves the reader to search.
   */
  onDeprecation?(feature: string, replacement: string): void;
  onDebugger?(reason?: DebuggerPauseReason): void;
  onNodeEvaluation?(node: ParseNode, realm: Realm): void;
  onRealmCreated?(realm: ManagedRealm): void;
  onScriptParsed?(script: ScriptRecord | SourceTextModuleRecord | DynamicParsedCodeRecord, scriptId: string): void;
  resizableArrayBufferMaxByteLength?: number;
  supportedImportAttributes?: readonly string[];
  /** Promise rejection is standardized, but uncaught exception is not. */
  uncaughtExceptionTrackers?: Set<(error: Value) => void>;
  /**
   * proposal-runtime-types #sec-threading-agent-cluster: the cluster this agent is
   * a thread of. Present when the embedder has opted into threads; callThread adds
   * the agents it creates to it, and the driver runs them.
   */
  threadCluster?: ThreadCluster;
}

export interface ResumeEvaluateOptions {
  noBreakpoint?: boolean;
  pauseAt?: 'step-over' | 'step-in' | 'step-out';
  debuggerStatementCompletion?: ValueCompletion;
}

// NON-SPEC, only used in the inspector
export class DynamicParsedCodeRecord {
  constructor(public Realm: Realm, sourceText: string | ParseNode.Script | ParseNode.Expression) {
    this.ECMAScriptCode = typeof sourceText === 'string' ? { sourceText } : sourceText;
  }

  public HostDefined = {
    scriptId: undefined as string | undefined,
    specifier: undefined,
    isInspectorEval: false,
  };

  public ECMAScriptCode: { sourceText: string } | ParseNode.Script | ParseNode.Expression;
}

/** https://tc39.es/ecma262/#sec-well-known-intrinsic-objects */
export function intrinsics(): Intrinsics {
  return surroundingAgent.executionContextStack.at(-1)!.Realm.Intrinsics;
}

export interface ExecutionContextHostDefined {
  readonly [kInternal]?: ParseScriptHostDefined[typeof kInternal];
  scriptId?: string;
}

/** https://tc39.es/ecma262/#sec-runtime-semantics-scriptevaluation */
export function* ScriptEvaluation(scriptRecord: ScriptRecord): ValueEvaluator {
  const globalEnv = scriptRecord.Realm.GlobalEnv;
  const scriptContext = new ExecutionContext();
  scriptContext.Function = Value.null;
  scriptContext.Realm = scriptRecord.Realm;
  scriptContext.ScriptOrModule = scriptRecord;
  scriptContext.VariableEnvironment = globalEnv;
  scriptContext.LexicalEnvironment = globalEnv;
  scriptContext.PrivateEnvironment = null;
  if (scriptRecord.HostDefined[kInternal]) {
    scriptContext.HostDefined = {
      [kInternal]: scriptRecord.HostDefined[kInternal],
    };
  }
  // Suspend runningExecutionContext
  surroundingAgent.executionContextStack.push(scriptContext);
  const scriptBody = scriptRecord.ECMAScriptCode;
  let result: NormalCompletion<void | Value> | ThrowCompletion = EnsureCompletion(yield* GlobalDeclarationInstantiation(scriptBody, globalEnv));

  // proposal-runtime-types #sec-type-errors: the checking pass runs after parse
  // and before the source text is evaluated. A rejection here rejects the
  // script before its first statement, the Early Error discipline applied from
  // the phase where a `subtype` hook is callable.
  if (result.Type === 'normal' && surroundingAgent.feature('runtime-types')) {
    result = EnsureCompletion(yield* RunPreEvaluationTypeCheck(scriptBody)) as NormalCompletion<void | Value> | ThrowCompletion;
  }

  if (result.Type === 'normal') {
    result = EnsureCompletion(yield* (Evaluate(scriptBody))) as NormalCompletion<void | Value>;

    if (result.Type === 'normal' && !result.Value) {
      result = NormalCompletion(Value.undefined);
    }
  }

  // Suspend scriptCtx
  surroundingAgent.executionContextStack.pop(scriptContext);
  // Resume(surroundingAgent.runningExecutionContext);

  return result as ValueCompletion;
}

export function* HostEnsureCanCompileStrings(calleeRealm: Realm, parameterStrings: readonly string[], bodyString: string, direct: boolean): PlainEvaluator {
  const completion = surroundingAgent.hostDefinedOptions.hostHooks?.HostEnsureCanCompileStrings?.(calleeRealm, parameterStrings, bodyString, direct);
  if (!completion) {
    return NormalCompletion(undefined);
  }
  if (isEvaluator(completion)) {
    Q(yield* completion);
  } else {
    Q(completion);
  }
}

export function HostPromiseRejectionTracker(promise: PromiseObject, operation: 'reject' | 'handle') {
  if (surroundingAgent.debugger_isPreviewing) return;
  surroundingAgent.hostDefinedOptions.hostHooks?.HostPromiseRejectionTrackers?.forEach((tracker) => tracker(promise, operation));
}

const HasSourceTextAvailable = new WeakMap<FunctionObject, boolean>();
export function HostHasSourceTextAvailable(func: FunctionObject) {
  // It must be deterministic with respect to its parameters. Each time it is called with a specific func as its argument, it must return the same result.
  if (HasSourceTextAvailable.has(func)) {
    return HasSourceTextAvailable.get(func)!;
  }
  if (surroundingAgent.hostDefinedOptions.hostHooks?.HostHasSourceTextAvailable) {
    return surroundingAgent.hostDefinedOptions.hostHooks.HostHasSourceTextAvailable(func);
  }
  return Value.true;
}


export function HostGetSupportedImportAttributes(): readonly string[] {
  // proposal-runtime-types `sec-preprocessor-modules`: *"preprocessor"* and
  // *"mode"* are supported keys, or a conforming host rejects the attribute
  // before anything else in this feature can run. They are added to whatever the
  // host supports rather than replacing it.
  //
  // `"mode"` was missing here while the specification listed it, which nothing
  // caught: AllImportAttributesSupported runs when a module is LOADED, and
  // parsing a module never reaches it. Every test that compiled a moded region
  // passed, and the first attempt to actually load one failed with
  // "Unsupported import attribute mode".
  const preprocessor = surroundingAgent.feature('runtime-types') ? ['preprocessor', 'mode'] : [];
  if (surroundingAgent.hostDefinedOptions.supportedImportAttributes) {
    return [...surroundingAgent.hostDefinedOptions.supportedImportAttributes, ...preprocessor];
  }
  return preprocessor;
}

/** https://tc39.es/ecma262/#sec-hostgetmodulesourcemodulerecord */
export function HostGetModuleSourceModuleRecord(specifier: ObjectValue): AbstractModuleRecord | 'not-a-source' {
  const HostHook = surroundingAgent.hostDefinedOptions.hostHooks?.HostGetModuleSourceModuleRecord;
  if (HostHook) {
    return HostHook(specifier);
  }
  return 'not-a-source';
}

// #sec-HostLoadImportedModule
export function HostLoadImportedModule(referrer: CyclicModuleRecord | ScriptRecord | Realm, moduleRequest: ModuleRequestRecord, hostDefined: ModuleRecordHostDefined | undefined, payload: HostLoadImportedModulePayloadOpaque) {
  // proposal-runtime-types `annex-standard-kit`: `std:types` is resolved by the
  // ENGINE, ahead of the host hook, so
  // that a standard module is not something an embedder can fail to configure.
  // The kit declines when `runtime-types` is off, so this is inert for every
  // other agent, and any other specifier falls through untouched.
  if (LoadReactivityModule(referrer, moduleRequest, payload) || LoadStandardKitModule(referrer, moduleRequest, payload)) {
    return;
  }
  const HostHook = surroundingAgent.hostDefinedOptions.hostHooks?.HostLoadImportedModule;
  if (HostHook) {
    HostHook(referrer, moduleRequest, hostDefined, payload);
  } else {
    FinishLoadingImportedModule(referrer, moduleRequest, payload, Throw.Error('Host does not set a module loader'));
  }
}

// The operation must treat payload as an opaque value to be passed through to FinishLoadingImportedModule.
export type HostLoadImportedModulePayloadOpaque = {
  /** @internal */
  data: GraphLoadingState | PromiseCapabilityRecord;
  HostLoadImportedModulePayloadOpaque?: never
};

/** https://tc39.es/ecma262/#sec-hostgetimportmetaproperties */
export function HostGetImportMetaProperties(moduleRecord: AbstractModuleRecord) {
  const realm = surroundingAgent.currentRealmRecord;
  if (realm.HostDefined.getImportMetaProperties) {
    return X(realm.HostDefined.getImportMetaProperties(moduleRecord.HostDefined?.public));
  }
  return [];
}

/** https://tc39.es/ecma262/#sec-hostfinalizeimportmeta */
export function HostFinalizeImportMeta(importMeta: ObjectValue, moduleRecord: AbstractModuleRecord) {
  const realm = surroundingAgent.currentRealmRecord;
  if (realm.HostDefined.finalizeImportMeta) {
    return X(realm.HostDefined.finalizeImportMeta(importMeta, moduleRecord.HostDefined?.public));
  }
  return Value.undefined;
}

export type GCMarker = (value: unknown) => void;
export interface Markable {
  mark(marker: GCMarker): void;
}

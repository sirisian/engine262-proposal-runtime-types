import { allocated, changed, external, read, refused } from '../reactivity/collector.mts';
import type { ConstructionFields } from '../abstract-ops/function-operations.mts';
import type { ConstructionSelections } from '../type-system/result-dependencies.mts';
import { InvalidateParameterConstruction } from '../type-system/result-dependencies.mts';
import { AbstractModuleRecord } from '../modules.mts';
import {
  Descriptor,
  ReferenceRecord,
  UndefinedValue,
  ObjectValue,
  Value,
  wellKnownSymbols,
  BooleanValue,
  JSStringValue,
  type PropertyKeyValue,
} from '../value.mts';
import { type GCMarker } from '../host-defined/engine.mts';
import type { DisposableResourceRecord } from '../abstract-ops/disposable-operations.mts';
import {
  NormalCompletion, Q, X,
  type ValueEvaluator,
} from '../completion.mts';
import { JSStringMap } from '../utils/container.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { SoAScatter, SoAElementBackingOf } from '../intrinsics/SoA.mts';
import { RequireArrayBorrowLive, PutValue } from '../abstract-ops/reference-operations.mts';
import { RequireType } from '../abstract-ops/runtime-types.mts';
import { TypeParametersOfEnvironment, TypeParameterArgumentAt, TypeParameterValue } from '../type-system/runtime.mts';
import { RecordUnavailableModuleInput } from '../type-system/required-module-inputs.mts';
import { TypeNameEnvironmentFor, RunningSourceTextAdmitsTypeNames } from './TypeNames.mts';
import {
  Assert,
  DefinePropertyOrThrow,
  Get,
  HasOwnProperty,
  HasProperty,
  IsDataDescriptor,
  IsExtensible,
  IsPropertyKey,
  Set,
  ToBoolean,
  isECMAScriptFunctionObject,
  type ECMAScriptFunctionObject,
  Throw,
  type FunctionObject,
  TransferResultDependency,
  surroundingAgent as agentForTypeNames,
} from '#self';

/** https://tc39.es/ecma262/#sec-environment-records */
export abstract class EnvironmentRecord {
  /**
   * proposal-runtime-types #sec-generic-parameters-as-values: the type
   * parameters a generic CLASS declares, on its class scope. A function's are
   * read from its [[FunctionObject]] instead. See TypeParameterInScopeAt.
   */
  TypeParameterList?: readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[];

  readonly OuterEnv: EnvironmentRecord | null;

  constructor(outerEnv: EnvironmentRecord | null) {
    allocated(this);
    this.OuterEnv = outerEnv;
  }

  abstract HasBinding(N: JSStringValue): ValueEvaluator<BooleanValue>;

  abstract CreateMutableBinding(N: JSStringValue, D: BooleanValue): PlainEvaluator;

  abstract CreateImmutableBinding(N: JSStringValue, S: BooleanValue): void;

  abstract InitializeBinding(N: JSStringValue, V: Value): PlainEvaluator;

  abstract SetMutableBinding(N: JSStringValue, V: Value, S: BooleanValue, choices?: ConstructionSelections): PlainEvaluator;

  abstract GetBindingValue(N: JSStringValue, S: BooleanValue): ValueEvaluator;

  abstract DeleteBinding(N: JSStringValue): ValueEvaluator<BooleanValue>;

  abstract HasThisBinding(): BooleanValue;

  abstract HasSuperBinding(): BooleanValue;

  abstract WithBaseObject(): ObjectValue | UndefinedValue;

  // NON-SPEC
  mark(m: GCMarker) {
    m(this.OuterEnv);
  }
}

interface DeclarativeEnvironmentBinding {
  memo?: import('../reactivity/memo.mts').Memo;
  /**
   * proposal-runtime-types #sec-typed-bindings: a binding's annotation is
   * "checked against its initializer and against every later assignment", so
   * the declared type has to outlive the declaration. A field, an object member
   * and an array element each carry their declared type on the object and check
   * a store against it; an environment binding had nowhere to put one, which is
   * why an assignment neither converted a propagated literal nor refused a
   * value the annotation forbids.
   */
  declaredType?: unknown;
  readonly indirect: boolean;
  initialized: boolean;
  readonly mutable?: boolean;
  readonly strict?: boolean;
  readonly deletable?: boolean;
  value?: Value | undefined;
  // A source class's type denotation remains reachable after its value slot
  // changes. This is an internal binding root, not a user-visible property.
  declaredClass?: Value;

  // proposal-runtime-types (references extension): a ref binding is an alias to a
  // storage location. When present, a read of the binding dereferences to the
  // location and, when refMutable, a write writes through to it. Rebinding a
  // `let ref` replaces the location.
  refLocation?: ReferenceRecord;
  refMutable?: boolean;

  mark(m: GCMarker): void;
}

/**
 * proposal-runtime-types (references extension): read the current value of the
 * storage location a ref binding aliases. The location's base is an Environment
 * Record for a variable, or an Object for a property or an array element.
 */
function* ReadThroughRefLocation(location: ReferenceRecord): ValueEvaluator {
  // proposal-runtime-types #sec-soa-references: an SoA element has no property
  // slot to read - `s[i]` GATHERS a copy - so a borrow of one dereferences to
  // the element view it carries. Reading the base's property here instead would
  // hand back a detached copy and silently drop every write through the
  // binding, which is the one thing the borrow exists to prevent.
  const stale = RequireArrayBorrowLive(location);
  if (stale !== undefined) {
    return stale;
  }
  if (location.SoAElement !== undefined) {
    return location.SoAElement;
  }
  if (location.Base instanceof ObjectValue) {
    return Q(yield* location.Base.Get(location.ReferencedName as PropertyKeyValue, location.Base));
  }
  Assert(location.Base instanceof EnvironmentRecord);
  return Q(yield* location.Base.GetBindingValue(location.ReferencedName as JSStringValue, location.Strict));
}

/**
 * proposal-runtime-types (references extension): write a value through to the
 * storage location a ref binding aliases.
 */
function* WriteThroughRefLocation(location: ReferenceRecord, V: Value, choices?: ConstructionSelections): PlainEvaluator {
  const staleWrite = RequireArrayBorrowLive(location);
  if (staleWrite !== undefined) {
    return staleWrite;
  }
  if (location.ArrayBorrow) {
    return yield* PutValue(location, V, choices);
  }
  // A whole-element store through the borrow writes every column at the index.
  if (location.SoAElement !== undefined) {
    const backing = SoAElementBackingOf(location.SoAElement as unknown as object)!;
    Q(yield* SoAScatter(backing.Storage, backing.Index, V, backing));
    return undefined;
  }
  if (location.Base instanceof ObjectValue) {
    const succeeded = Q(yield* location.Base.Set(location.ReferencedName as PropertyKeyValue, V, location.Base, choices));
    if (succeeded === Value.false && location.Strict === Value.true) {
      return Throw.TypeError('Cannot assign to $1', location.ReferencedName as Value);
    }
    return NormalCompletion(undefined);
  }
  Assert(location.Base instanceof EnvironmentRecord);
  return Q(yield* location.Base.SetMutableBinding(location.ReferencedName as JSStringValue, V, location.Strict, choices));
}

/**
 * proposal-runtime-types (references extension): create a ref binding for _N_ in
 * _envRec_ aliasing _location_. The binding is initialized, not deletable, and,
 * when _mutable_ is false (a `const ref`), immutable so a write to it is the
 * ordinary assignment-to-constant error rather than a write-through.
 */
export function CreateRefBinding(envRec: DeclarativeEnvironmentRecord, N: JSStringValue, location: ReferenceRecord, mutable: boolean): void {
  envRec.bindings.set(N, {
    indirect: false,
    initialized: true,
    mutable,
    strict: true,
    deletable: false,
    value: undefined,
    refLocation: location,
    refMutable: mutable,
    mark(m: GCMarker) {
      m(this.value);
      this.refLocation?.mark(m);
    },
  });
  changed(envRec, N);
}

/**
 * proposal-runtime-types (references extension): rebind an existing mutable ref
 * binding to a different storage location, the `ref b = a[1]` form. Returns false
 * when _N_ is not a rebindable ref binding in _envRec_.
 */
export function RebindRefBinding(envRec: DeclarativeEnvironmentRecord, N: JSStringValue, location: ReferenceRecord): boolean {
  const binding = envRec.bindings.get(N);
  if (binding === undefined || binding.refLocation === undefined || binding.refMutable !== true) {
    return false;
  }
  if (external(envRec)) return false;
  binding.refLocation = location;
  changed(envRec, N);
  return true;
}

/**
 * proposal-runtime-types (references extension): the Declarative Environment
 * Record that directly holds the lexical binding _N_ reachable through _base_, or
 * undefined when there is none. A `let`/`const` binding is held by a Declarative
 * Environment Record directly, or, at the top level of a script, by the
 * Declarative Record of the Global Environment Record; a ref binding must be
 * created on that holder so a later read or write of the name reaches it.
 */
export function RefBindingHolder(base: EnvironmentRecord, N: JSStringValue): DeclarativeEnvironmentRecord | undefined {
  if (base instanceof DeclarativeEnvironmentRecord) {
    return base.bindings.has(N) ? base : undefined;
  }
  if (base instanceof GlobalEnvironmentRecord) {
    return base.DeclarativeRecord.bindings.has(N) ? base.DeclarativeRecord : undefined;
  }
  return undefined;
}

/** Read publication metadata by the nearest initialized declarative binding.
 * Follow imports to their producer; ordinary, pending and reference bindings
 * block fallback. This invokes no environment methods or user code.
 */
export function ResolveInitializedBinding(environment: EnvironmentRecord | null | undefined, name: string):
  DeclarativeEnvironmentBinding | undefined {
  return resolveDeclarativeBinding(environment, name, true);
}

// An admission proof may identify an uninitialized cell without reading it.
// Follow an imported live binding all the way to its producer in either case.
function resolveDeclarativeBinding(environment: EnvironmentRecord | null | undefined, name: string, initializedOnly: boolean):
  DeclarativeEnvironmentBinding | undefined {
  let at = environment;
  let key = Value(name);
  let imported = false;
  const seen = new globalThis.Set<object>();
  while (at) {
    if (!(at instanceof DeclarativeEnvironmentRecord) && !(at instanceof GlobalEnvironmentRecord)) return undefined;
    const binding = RefBindingHolder(at, key)?.bindings.get(key);
    if (binding) {
      if (seen.has(binding) || (initializedOnly && (!binding.initialized || binding.refLocation))) return undefined;
      seen.add(binding);
      if (binding.indirect) {
        const [module, target] = (binding as ModuleEnvironmentBinding).target;
        at = module.Environment;
        key = target;
        imported = true;
        continue;
      }
      return binding;
    }
    if (imported) return undefined;
    at = at.OuterEnv;
  }
  return undefined;
}

// Opaque tokens identify bindings without retaining their environments or values.
// Error objects acquire no observable properties or additional GC roots.
const bindingIdentities = new WeakMap<DeclarativeEnvironmentBinding, object>();
const uninitializedBindingReads = new WeakMap<ObjectValue, object>();

function bindingIdentity(binding: DeclarativeEnvironmentBinding): object {
  let identity = bindingIdentities.get(binding);
  if (!identity) {
    identity = {};
    bindingIdentities.set(binding, identity);
  }
  return identity;
}

export function CapturedBindingEvidence(environment: EnvironmentRecord | null | undefined, name: string): { identity: object, value?: Value, declaredType?: unknown } | undefined {
  const binding = resolveDeclarativeBinding(environment, name, false);
  return binding && { identity: bindingIdentity(binding), declaredType: binding.declaredType,
    value: binding.initialized && !binding.mutable && !binding.refLocation ? binding.value : undefined };
}

/** Identity of the direct declarative binding, not a same-named outer binding. */
export function DeclarativeBindingIdentity(base: EnvironmentRecord, N: JSStringValue): object | undefined {
  const binding = RefBindingHolder(base, N)?.bindings.get(N);
  return binding && bindingIdentity(binding);
}

/** Internal evidence of an actual uninitialized binding read; messages are irrelevant. */
export function UninitializedBindingIdentity(error: unknown): object | undefined {
  return error instanceof ObjectValue ? uninitializedBindingReads.get(error) : undefined;
}

function uninitializedBindingRead(binding: DeclarativeEnvironmentBinding, N: JSStringValue) {
  const completion = Throw.ReferenceError('$1 cannot be used before initialization', N);
  Assert(completion.Value instanceof ObjectValue);
  uninitializedBindingReads.set(completion.Value, bindingIdentity(binding));
  return completion;
}

interface ModuleEnvironmentBinding extends DeclarativeEnvironmentBinding {
  readonly target: [AbstractModuleRecord, JSStringValue];
}

/** https://tc39.es/ecma262/#sec-declarative-environment-records */
export class DeclarativeEnvironmentRecord extends EnvironmentRecord {
  readonly bindings = new JSStringMap<DeclarativeEnvironmentBinding>();

  /** https://tc39.es/ecma262/#table-additional-fields-of-declarative-environment-records */
  readonly DisposableResourceStack: DisposableResourceRecord[] = [];

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-hasbinding-n */
  * HasBinding(N: JSStringValue) {
    read(this, N);
    // 1. Let envRec be the declarative Environment Record for which the method was invoked.
    const envRec = this;
    // 2. If envRec has a binding for the name that is the value of N, return true.
    if (envRec.bindings.has(N)) {
      return Value.true;
    }
    // 3. Return false.
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-createmutablebinding-n-d */
  * CreateMutableBinding(N: JSStringValue, D: BooleanValue) {
    // 1. Let envRec be the declarative Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec does not already have a binding for N.
    Assert(!envRec.bindings.has(N));
    // 3. Create a mutable binding in envRec for N and record that it is uninitialized. If D
    //    is true, record that the newly created binding may be deleted by a subsequent
    //    DeleteBinding call.
    this.bindings.set(N, {
      indirect: false,
      initialized: false,
      mutable: true,
      strict: undefined,
      deletable: D === Value.true,
      value: undefined,
      mark(m: GCMarker) {
        m(this.value);
        m(this.declaredClass);
        this.memo?.mark(m);
      },
    });
    changed(this, N);
    //  4. Return NormalCompletion(empty).
    return NormalCompletion(undefined);
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-createimmutablebinding-n-s */
  CreateImmutableBinding(N: JSStringValue, S: BooleanValue) {
    // 1. Let envRec be the declarative Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec does not already have a binding for N.
    Assert(!envRec.bindings.has(N));
    // 3. Create an immutable binding in envRec for N and record that it is uninitialized. If
    //    S is true, record that the newly created binding is a strict binding.
    this.bindings.set(N, {
      indirect: false,
      initialized: false,
      mutable: false,
      strict: S === Value.true,
      deletable: false,
      value: undefined,
      mark(m) {
        m(this.value);
        m(this.declaredClass);
        this.memo?.mark(m);
      },
    });
    changed(this, N);
    // 4. Return NormalCompletion(empty).
    return NormalCompletion(undefined);
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-initializebinding-n-v */
  * InitializeBinding(N: JSStringValue, V: Value) {
    // 1. Let envRec be the declarative Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec must have an uninitialized binding for N.
    const binding = envRec.bindings.get(N);
    Assert(binding !== undefined && binding.initialized === false);
    // 3. Set the bound value for N in envRec to V.
    binding.value = V;
    // 4. Record that the binding for N in envRec has been initialized.
    binding.initialized = true;
    changed(this, N);
    // 5. Return NormalCompletion(empty).
    return NormalCompletion(undefined);
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-setmutablebinding-n-v-s */
  * SetMutableBinding(N: JSStringValue, V: Value, S: BooleanValue, choices?: ConstructionSelections): PlainEvaluator {
    Assert(IsPropertyKey(N));
    // 1. Let envRec be the declarative Environment Record for which the method was invoked.
    const envRec = this;
    // 2. If envRec does not have a binding for N, then
    if (external(envRec)) return refused();
    if (!envRec.bindings.has(N)) {
      // a. If S is true, throw a ReferenceError exception.
      if (S === Value.true) {
        return Throw.ReferenceError('$1 is not defined', N);
      }
      // b. Perform envRec.CreateMutableBinding(N, true).
      yield* envRec.CreateMutableBinding(N, Value.true);
      // c. Perform envRec.InitializeBinding(N, V).
      yield* envRec.InitializeBinding(N, V);
      // d. Return NormalCompletion(empty).
      return NormalCompletion(undefined);
    }
    const binding = this.bindings.get(N)!;
    // 3. If the binding for N in envRec is a strict binding, set S to true.
    if (binding.strict === true) {
      S = Value.true;
    }
    // 4. If the binding for N in envRec has not yet been initialized, throw a ReferenceError exception.
    if (binding.initialized === false) {
      return Throw.ReferenceError('$1 cannot be used before initialization', N);
    }
    // #sec-typed-bindings: the annotation is checked "against every later
    // assignment", and #sec-literal-propagation makes the literal in `v = 2`
    // take the binding's type, so the write crosses the same boundary the
    // initializer crossed. Without this an assignment stored the raw value: a
    // propagated literal lost its type, and an `any` could put a value the
    // annotation forbids into the binding, which no other storage kind permits.
    if (binding.declaredType !== undefined) {
      V = Q(yield* RequireType(V, binding.declaredType as never, undefined, choices));
    }
    // proposal-runtime-types (references extension): a write to a mutable ref
    // binding writes through to the storage location it aliases. The binding
    // itself is not rebound; a `const ref` binding is not writable through and
    // falls to the immutable-binding error below.
    if (binding.refLocation !== undefined && binding.refMutable === true) {
      return yield* WriteThroughRefLocation(binding.refLocation, V, choices);
    }
    // 5. Else if the binding for N in envRec is a mutable binding, change its bound value to V.
    if (binding.mutable === true) {
      InvalidateParameterConstruction(binding);
      const previous = binding.value;
      binding.value = V;
      changed(this, N, previous, V);
    } else {
      // a. Assert: This is an attempt to change the value of an immutable binding.
      // b. If S is true, throw a TypeError exception.
      if (S === Value.true) {
        return Throw.TypeError('Assignment to constant variable $1', N);
      }
    }
    // 7. Return NormalCompletion(empty).
    return NormalCompletion(undefined);
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-getbindingvalue-n-s */
  * GetBindingValue(N: JSStringValue, _S: BooleanValue): ValueEvaluator {
    // 1. Let envRec be the declarative Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec has a binding for N.
    const binding = envRec.bindings.get(N);
    Assert(binding !== undefined);
    // proposal-runtime-types (references extension): a read of a ref binding
    // dereferences to the storage location it aliases, so the referent's current
    // value is returned and the reference itself is never observable.
    read(this, N);
    if (binding.memo && binding.initialized) return yield* binding.memo.pull();
    if (binding.refLocation !== undefined) {
      return yield* ReadThroughRefLocation(binding.refLocation);
    }
    // 3. If the binding for N in envRec is an uninitialized binding, throw a ReferenceError exception.
    if (binding.initialized === false) {
      return uninitializedBindingRead(binding, N);
    }
    // 4. Return the value currently bound to N in envRec.
    return TransferResultDependency(binding, NormalCompletion(binding.value!));
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-deletebinding-n */
  * DeleteBinding(N: JSStringValue) {
    // 1. Let envRec be the declarative Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec has a binding for the name that is the value of N.
    const binding = envRec.bindings.get(N);
    Assert(binding !== undefined);
    // 3. If the binding for N in envRec cannot be deleted, return false.
    if (binding.deletable === false) {
      return Value.false;
    }
    // 4. Remove the binding for N from envRec.
    if (external(envRec)) return refused();
    envRec.bindings.delete(N);
    changed(this, N);
    // 5. Return true.
    return Value.true;
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-hasthisbinding */
  HasThisBinding(): BooleanValue {
    // 1. Return false.
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-hassuperbinding */
  HasSuperBinding(): BooleanValue {
    // 1. Return false.
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-declarative-environment-records-withbaseobject */
  WithBaseObject() {
    // 1. Return undefined.
    return Value.undefined;
  }

  // NON-SPEC
  override mark(m: GCMarker) {
    super.mark(m);
    m(this.bindings);
    for (const resource of this.DisposableResourceStack) {
      m(resource.ResourceValue);
      m(resource.DisposeMethod);
    }
  }
}

/** https://tc39.es/ecma262/#sec-function-environment-records */
export class FunctionEnvironmentRecord extends DeclarativeEnvironmentRecord {
  /** https://tc39.es/ecma262/#sec-newfunctionenvironment */
  constructor(F: ECMAScriptFunctionObject, newTarget: UndefinedValue | ObjectValue, outer = F.Environment) {
    // 1. Assert: F is an ECMAScript function.
    Assert(isECMAScriptFunctionObject(F));
    // 2. Assert: Type(newTarget) is Undefined or Object.
    Assert(newTarget instanceof UndefinedValue || newTarget instanceof ObjectValue);
    // 3. Let env be a new function Environment Record containing no bindings.
    super(outer);
    // 4. Set env.[[FunctionObject]] to F.
    this.FunctionObject = F;
    // 5. If F.[[ThisMode]] is lexical, set env.[[ThisBindingStatus]] to lexical.

    if (F.ThisMode === 'lexical') {
      this.ThisBindingStatus = 'lexical';
    } else { // 6. Else, set env.[[ThisBindingStatus]] to uninitialized.
      this.ThisBindingStatus = 'uninitialized';
    }
    // 7. Set env.[[NewTarget]] to newTarget.
    this.NewTarget = newTarget;
    // 8. Set env.[[OuterEnv]] to F.[[Environment]].
    // 9. Return env.
  }

  protected ThisValue!: Value;

  ThisBindingStatus: 'lexical' | 'uninitialized' | 'initialized';

  readonly FunctionObject: ECMAScriptFunctionObject;

  readonly NewTarget: UndefinedValue | ObjectValue;

  // super() can run in an arrow closing over this constructor's environment.
  ConstructionFields?: ConstructionFields;

  /** https://tc39.es/ecma262/#sec-bindthisvalue */
  BindThisValue(V: Value) {
    // 1. Let envRec be the function Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec.[[ThisBindingStatus]] is not lexical.
    Assert(envRec.ThisBindingStatus !== 'lexical');
    // 3. If envRec.[[ThisBindingStatus]] is initialized, throw a ReferenceError exception.
    if (envRec.ThisBindingStatus === 'initialized') {
      return Throw.ReferenceError('this has already been initialized');
    }
    // 4. Set envRec.[[ThisValue]] to V.
    envRec.ThisValue = V;
    // 5. Set envRec.[[ThisBindingStatus]] to initialized.
    envRec.ThisBindingStatus = 'initialized';
    // 6. Return V.
    return V;
  }

  /** https://tc39.es/ecma262/#sec-function-environment-records-hasthisbinding */
  override HasThisBinding() {
    // 1. Let envRec be the function Environment Record for which the method was invoked.
    const envRec = this;
    // 2. If envRec.[[ThisBindingStatus]] is lexical, return false; otherwise, return true.
    if (envRec.ThisBindingStatus === 'lexical') {
      return Value.false;
    } else {
      return Value.true;
    }
  }

  /** https://tc39.es/ecma262/#sec-function-environment-records-hassuperbinding */
  override HasSuperBinding() {
    const envRec = this;
    // 1. If envRec.[[ThisBindingStatus]] is lexical, return false.
    if (envRec.ThisBindingStatus === 'lexical') {
      return Value.false;
    }
    // 2. If envRec.[[FunctionObject]].[[HomeObject]] has the value undefined, return false; otherwise, return true.
    if (envRec.FunctionObject.HomeObject === Value.undefined) {
      return Value.false;
    } else {
      return Value.true;
    }
  }

  /** https://tc39.es/ecma262/#sec-function-environment-records-getthisbinding */
  GetThisBinding() {
    // 1. Let envRec be the function Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec.[[ThisBindingStatus]] is not lexical.
    Assert(envRec.ThisBindingStatus !== 'lexical');
    // 3. If envRec.[[ThisBindingStatus]] is uninitialized, throw a ReferenceError exception.
    if (envRec.ThisBindingStatus === 'uninitialized') {
      return Throw.ReferenceError('this has not been initialized');
    }
    // 4. Return envRec.[[ThisValue]].
    return envRec.ThisValue;
  }

  /** https://tc39.es/ecma262/#sec-getsuperbase */
  GetSuperBase() {
    const envRec = this;
    // 1. Let home be envRec.[[FunctionObject]].[[HomeObject]].
    const home = envRec.FunctionObject.HomeObject;
    // 2. If home has the value undefined, return undefined.
    if (home === Value.undefined) {
      return Value.undefined;
    }
    // 3. Assert: Type(home) is Object.
    Assert(home instanceof ObjectValue);
    // 4. Return ! home.[[GetPrototypeOf]]().
    return X(home.GetPrototypeOf());
  }

  override mark(m: GCMarker) {
    super.mark(m);
    m(this.ThisValue);
    m(this.FunctionObject);
    m(this.NewTarget);
  }
}

/** A retained method contract uses its declaring lexical scope and the current
 * receiver. A concrete source's super lookup starts at its own home object. */
export class InheritedContractEnvironment extends FunctionEnvironmentRecord {
  override TypeParameterList = [];
  // A displaced, omitted formal is initialized only if its contract reads it.
  readOmitted?: (name: JSStringValue) => ValueEvaluator | undefined;

  override* GetBindingValue(name: JSStringValue, strict: BooleanValue): ValueEvaluator {
    const read = this.readOmitted?.(name);
    return yield* (read ?? super.GetBindingValue(name, strict));
  }

  constructor(call: FunctionEnvironmentRecord, outer: EnvironmentRecord, private readonly home?: ObjectValue) {
    super(call.FunctionObject, call.NewTarget, outer);
    this.BindThisValue(X(call.GetThisBinding()));
  }

  override GetSuperBase() {
    if (this.home) return X(this.home.GetPrototypeOf());
    return super.GetSuperBase();
  }

  override mark(m: GCMarker) {
    super.mark(m);
    if (this.home) m(this.home);
  }
}

/** https://tc39.es/ecma262/#sec-module-environment-records */
export class ModuleEnvironmentRecord extends DeclarativeEnvironmentRecord {
  declare readonly bindings: JSStringMap<ModuleEnvironmentBinding>;

  /** https://tc39.es/ecma262/#sec-module-environment-records-getbindingvalue-n-s */
  override* GetBindingValue(N: JSStringValue, S: BooleanValue): ValueEvaluator {
    // 1. Assert: S is true.
    Assert(S === Value.true);
    // 2. Let envRec be the module Environment Record for which the method was invoked.
    const envRec = this;
    // 3. Assert: envRec has a binding for N.
    const binding = envRec.bindings.get(N);
    Assert(binding !== undefined);
    // 4. If the binding for N is an indirect binding, then
    read(this, N);
    if (binding.indirect === true) {
      // a. Let M and N2 be the indirection values provided when this binding for N was created.
      const [M, N2] = binding.target;
      // b.Let targetEnv be M.[[Environment]].
      const targetEnv = M.Environment;
      // c. If targetEnv is undefined, throw a ReferenceError exception.
      if (!targetEnv) {
        return Throw.ReferenceError('$1 is not defined', N);
      }
      // d. Return ? targetEnv.GetBindingValue(N2, true).
      return yield* targetEnv.GetBindingValue(N2, Value.true);
    }
    // 5. If the binding for N in envRec is an uninitialized binding, throw a ReferenceError exception.
    if (binding.initialized === false) {
      const failure = uninitializedBindingRead(binding, N);
      RecordUnavailableModuleInput(envRec, failure);
      return failure;
    }
    // 6. Return the value currently bound to N in envRec.
    // #sec-reference-bindings: a direct module binding can alias a location,
    // just like any other lexical binding. Reuse its read-through operation,
    // including liveness and referent effects, after the module-specific import
    // and uninitialized-binding checks. A ref binding has no snapshot value.
    return yield* super.GetBindingValue(N, S);
  }

  /** https://tc39.es/ecma262/#sec-module-environment-records-deletebinding-n */
  override DeleteBinding(): never {
    Assert(false, 'This method is never invoked. See #sec-delete-operator-static-semantics-early-errors');
  }

  /** https://tc39.es/ecma262/#sec-module-environment-records-hasthisbinding */
  override HasThisBinding() {
    // Return true.
    return Value.true;
  }

  /** https://tc39.es/ecma262/#sec-module-environment-records-getthisbinding */
  GetThisBinding() {
    // Return undefined.
    return Value.undefined;
  }

  /** https://tc39.es/ecma262/#sec-createimportbinding */
  CreateImportBinding(N: JSStringValue, M: AbstractModuleRecord, N2: JSStringValue) {
    // 1. Let envRec be the module Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec does not already have a binding for N.
    Assert(X(envRec.HasBinding(N)) === Value.false);
    // 3. Assert: M is a Module Record.
    Assert(M instanceof AbstractModuleRecord);
    // 4. Assert: When M.[[Environment]] is instantiated it will have a direct binding for N2.
    // 5. Create an immutable indirect binding in envRec for N that references M and N2 as its target binding and record that the binding is initialized.
    envRec.bindings.set(N, {
      indirect: true,
      target: [M, N2],
      initialized: true,
      mark(m: GCMarker) {
        m(this.target[0]);
        m(this.target[1]);
      },
    });
    // 6. Return NormalCompletion(empty).
    return NormalCompletion(undefined);
  }
}

/** https://tc39.es/ecma262/#sec-object-environment-records */
export class ObjectEnvironmentRecord extends EnvironmentRecord {
  BindingObject: ObjectValue;

  IsWithEnvironment: BooleanValue;

  /** https://tc39.es/ecma262/#sec-newobjectenvironment */
  constructor(O: ObjectValue, W: BooleanValue, E: EnvironmentRecord | null) {
    super(E);
    this.BindingObject = O;
    this.IsWithEnvironment = W;
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-hasbinding-n */
  * HasBinding(N: JSStringValue): ValueEvaluator<BooleanValue> {
    // 1. Let envRec be the object Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let bindings be the binding object for envRec.
    const bindings = envRec.BindingObject;
    // 3. Let foundBinding be ? HasProperty(bindings, N).
    const foundBinding = Q(yield* HasProperty(bindings, N));
    // 4. If foundBinding is false, return false.
    if (foundBinding === Value.false) {
      return Value.false;
    }
    // 5. If the IsWithEnvironment flag of envRec i s false, return true.
    if (envRec.IsWithEnvironment === Value.false) {
      return Value.true;
    }
    // 6. Let unscopables be ? Get(bindings, @@unscopables).
    const unscopables = Q(yield* Get(bindings, wellKnownSymbols.unscopables));
    // 7. If Type(unscopables) is Object, then
    if (unscopables instanceof ObjectValue) {
      // a. Let blocked be ! ToBoolean(? Get(unscopables, N)).
      const blocked = X(ToBoolean(Q(yield* Get(unscopables, N))));
      // b. If blocked is true, return false.
      if (blocked === Value.true) {
        return Value.false;
      }
    }
    // 8. Return true.
    return Value.true;
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-createmutablebinding-n-d */
  * CreateMutableBinding(N: JSStringValue, D: BooleanValue): PlainEvaluator {
    // 1. Let envRec be the object Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let envRec be the object Environment Record for which the method was invoked.
    const bindings = envRec.BindingObject;
    // 3. Return ? DefinePropertyOrThrow(bindings, N, PropertyDescriptor { [[Value]]: undefined, [[Writable]]: true, [[Enumerable]]: true, [[Configurable]]: D }).
    Q(yield* DefinePropertyOrThrow(bindings, N, Descriptor({
      Value: Value.undefined,
      Writable: Value.true,
      Enumerable: Value.true,
      Configurable: D,
    })));
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-createimmutablebinding-n-s */
  CreateImmutableBinding(_N: JSStringValue, _S: BooleanValue) {
    Assert(false, 'CreateImmutableBinding called on an Object Environment Record');
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-initializebinding-n-v */
  * InitializeBinding(N: JSStringValue, V: Value): PlainEvaluator {
    // 1. Let envRec be the object Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Assert: envRec must have an uninitialized binding for N.
    // 3. Record that the binding for N in envRec has been initialized.
    // 4. Return ? envRec.SetMutableBinding(N, V, false).
    Q(yield* envRec.SetMutableBinding(N, V, Value.false));
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-setmutablebinding-n-v-s */
  * SetMutableBinding(N: JSStringValue, V: Value, S: BooleanValue, choices?: ConstructionSelections): PlainEvaluator {
    // 1. Let envRec be the object Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let bindings be the binding object for envRec.
    const bindings = envRec.BindingObject;
    // 3. Let stillExists be ? HasProperty(bindings, N).
    const stillExists = Q(yield* HasProperty(bindings, N));
    // 4. If stillExists is false and S is true, throw a ReferenceError exception.
    if (stillExists === Value.false && S === Value.true) {
      return Throw.ReferenceError('$1 is not defined', N);
    }
    // 5. Return ? Set(bindings, N, V, S, choices).
    Q(yield* Set(bindings, N, V, S, choices));
    return undefined;
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-getbindingvalue-n-s */
  * GetBindingValue(N: JSStringValue, S: BooleanValue): ValueEvaluator {
    // 1. Let envRec be the object Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let bindings be the binding object for envRec.
    const bindings = envRec.BindingObject;
    // 3. Let value be ? HasProperty(bindings, N).
    const value = Q(yield* HasProperty(bindings, N));
    // 4. If value is false, then
    if (value === Value.false) {
      // a. If S is false, return the value undefined; otherwise throw a ReferenceError exception.
      if (S === Value.false) {
        return NormalCompletion(Value.undefined);
      } else {
        return Throw.ReferenceError('$1 is not defined', N);
      }
    }
    // 5. Return Get(bindings, N).
    return yield* Get(bindings, N);
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-deletebinding-n */
  * DeleteBinding(N: JSStringValue): ValueEvaluator<BooleanValue> {
    // 1. Let envRec be the object Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let bindings be the binding object for envRec.
    const bindings = envRec.BindingObject;
    // 3. Return ? bindings.[[Delete]](N).
    return Q(yield* bindings.Delete(N));
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-hasthisbinding */
  HasThisBinding() {
    // 1. Return false.
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-hassuperbinding */
  HasSuperBinding() {
    // 1. Return falase.
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-object-environment-records-withbaseobject */
  WithBaseObject() {
    // 1. Let envRec be the object Environment Record for which the method was invoked.
    const envRec = this;
    // 2. If the IsWithEnvironment flag of envRec is true, return the binding object for envRec.
    if (envRec.IsWithEnvironment === Value.true) {
      return envRec.BindingObject;
    }
    // 3. Otherwise, return undefined.
    return Value.undefined;
  }

  // NON-SPEC
  override mark(m: GCMarker) {
    // TODO(ts): this function does not call super.mark(). is it a mistake?
    m(this.BindingObject);
  }
}

/** https://tc39.es/ecma262/#sec-global-environment-records */
export class GlobalEnvironmentRecord extends EnvironmentRecord {
  readonly ObjectRecord: ObjectEnvironmentRecord;

  readonly GlobalThisValue: ObjectValue;

  readonly DeclarativeRecord: DeclarativeEnvironmentRecord;

  /** https://tc39.es/ecma262/#sec-newglobalenvironment */
  constructor(G: ObjectValue, thisValue: ObjectValue) {
    // 1. Let objRec be NewObjectEnvironment(G, false, null).
    const objRec = new ObjectEnvironmentRecord(G, Value.false, null);
    // 2. Let dclRec be a new declarative Environment Record containing no bindings.
    const dclRec = new DeclarativeEnvironmentRecord(null);
    // 3. Let env be a new global Environment Record.
    super(null);
    // 4. Set env.[[ObjectRecord]] to objRec.
    this.ObjectRecord = objRec;
    // 5. Set env.[[GlobalThisValue]] to thisValue.
    this.GlobalThisValue = thisValue;
    // 6. Set env.[[DeclarativeRecord]] to dclRec.
    this.DeclarativeRecord = dclRec;
    // 8. Set env.[[OuterEnv]] to null.
    // 9. Return env.
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-hasbinding-n */
  * HasBinding(N: JSStringValue) {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let DclRec be envRec.[[DeclarativeRecord]].
    const DclRec = envRec.DeclarativeRecord;
    // 3. If DclRec.HasBinding(N) is true, return true.
    if ((yield* DclRec.HasBinding(N)) === Value.true) {
      return Value.true;
    }
    // 4. If DclRec.HasBinding(N) is true, return true.
    const ObjRec = envRec.ObjectRecord;
    // 5. Let ObjRec be envRec.[[ObjectRecord]].
    return yield* ObjRec.HasBinding(N);
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-createmutablebinding-n-d */
  * CreateMutableBinding(N: JSStringValue, D: BooleanValue) {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let DclRec be envRec.[[DeclarativeRecord]].
    const DclRec = envRec.DeclarativeRecord;
    // 3. If DclRec.HasBinding(N) is true, throw a TypeError exception.
    if ((yield* DclRec.HasBinding(N)) === Value.true) {
      return Throw.TypeError('$1 is already declared', N);
    }
    // 4. Return DclRec.CreateMutableBinding(N, D).
    return yield* DclRec.CreateMutableBinding(N, D);
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-createimmutablebinding-n-s */
  CreateImmutableBinding(N: JSStringValue, S: BooleanValue) {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let DclRec be envRec.[[DeclarativeRecord]].
    const DclRec = envRec.DeclarativeRecord;
    // 3. If DclRec.HasBinding(N) is true, throw a TypeError exception.
    if (X(DclRec.HasBinding(N)) === Value.true) {
      return Throw.TypeError('$1 is already declared', N);
    }
    // Return DclRec.CreateImmutableBinding(N, S).
    return DclRec.CreateImmutableBinding(N, S);
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-initializebinding-n-v */
  * InitializeBinding(N: JSStringValue, V: Value) {
    const envRec = this;
    const DclRec = envRec.DeclarativeRecord;
    if (X(DclRec.HasBinding(N)) === Value.true) {
      return X(DclRec.InitializeBinding(N, V));
    }
    // 4. Assert: If the binding exists, it must be in the object Environment Record.
    // 5. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 6. Return ? ObjRec.InitializeBinding(N, V).
    return yield* ObjRec.InitializeBinding(N, V);
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-setmutablebinding-n-v-s */
  * SetMutableBinding(N: JSStringValue, V: Value, S: BooleanValue, choices?: ConstructionSelections): PlainEvaluator {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let DclRec be envRec.[[DeclarativeRecord]].
    const DclRec = envRec.DeclarativeRecord;
    // 3. If DclRec.HasBinding(N) is true, then
    if ((yield* DclRec.HasBinding(N)) === Value.true) {
      // a. Return DclRec.SetMutableBinding(N, V, S, choices).
      return yield* DclRec.SetMutableBinding(N, V, S, choices);
    }
    // 4. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 5. Return ? ObjRec.SetMutableBinding(N, V, S, choices).
    Q(yield* ObjRec.SetMutableBinding(N, V, S, choices));
    return undefined;
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-getbindingvalue-n-s */
  * GetBindingValue(N: JSStringValue, S: BooleanValue): ValueEvaluator {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let DclRec be envRec.[[DeclarativeRecord]].
    const DclRec = envRec.DeclarativeRecord;
    // 3. If DclRec.HasBinding(N) is true, then
    if ((yield* DclRec.HasBinding(N)) === Value.true) {
      // a. Return DclRec.GetBindingValue(N, S).
      return yield* DclRec.GetBindingValue(N, S);
    }
    // 4. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 5. Return ObjRec.GetBindingValue(N, S).
    return yield* ObjRec.GetBindingValue(N, S);
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-deletebinding-n */
  * DeleteBinding(N: JSStringValue): PlainEvaluator<BooleanValue> {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let DclRec be envRec.[[DeclarativeRecord]].
    const DclRec = this.DeclarativeRecord;
    // 3. Let DclRec be envRec.[[DeclarativeRecord]].
    if ((yield* DclRec.HasBinding(N)) === Value.true) {
      // a. Return DclRec.DeleteBinding(N).
      return Q(yield* DclRec.DeleteBinding(N));
    }
    // 4. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 5. Let globalObject be the binding object for ObjRec.
    const globalObject = ObjRec.BindingObject;
    // 6. Let existingProp be ? HasOwnProperty(globalObject, N).
    const existingProp = Q(yield* HasOwnProperty(globalObject, N));
    // 7. If existingProp is true, then
    if (existingProp === Value.true) {
      // a. Return ? ObjRec.DeleteBinding(N).
      return Q(yield* ObjRec.DeleteBinding(N));
    }
    // 8. Return true.
    return Value.true;
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-hasthisbinding */
  HasThisBinding() {
    // Return true.
    return Value.true;
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-hassuperbinding */
  HasSuperBinding() {
    // 1. Return false.
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-withbaseobject */
  WithBaseObject() {
    // 1. Return undefined.
    return Value.undefined;
  }

  /** https://tc39.es/ecma262/#sec-global-environment-records-getthisbinding */
  GetThisBinding() {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Return envRec.[[GlobalThisValue]].
    return envRec.GlobalThisValue;
  }

  /** https://tc39.es/ecma262/#sec-haslexicaldeclaration */
  * HasLexicalDeclaration(N: JSStringValue) {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let envRec be the global Environment Record for which the method was invoked.
    const DclRec = envRec.DeclarativeRecord;
    // 3. Let DclRec be envRec.[[DeclarativeRecord]].
    return yield* DclRec.HasBinding(N);
  }

  /** https://tc39.es/ecma262/#sec-hasrestrictedglobalproperty */
  * HasRestrictedGlobalProperty(N: JSStringValue): ValueEvaluator<BooleanValue> {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 3. Let globalObject be the binding object for ObjRec.
    const globalObject = ObjRec.BindingObject;
    // 4. Let existingProp be ? globalObject.[[GetOwnProperty]](N).
    const existingProp = Q(yield* globalObject.GetOwnProperty(N));
    // 5. If existingProp is undefined, return false.
    if (existingProp instanceof UndefinedValue) {
      return Value.false;
    }
    // 6. If existingProp.[[Configurable]] is true, return false.
    if (existingProp.Configurable === Value.true) {
      return Value.false;
    }
    // Return true.
    return Value.true;
  }

  /** https://tc39.es/ecma262/#sec-candeclareglobalvar */
  * CanDeclareGlobalVar(N: JSStringValue): ValueEvaluator<BooleanValue> {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 3. Let globalObject be the binding object for ObjRec.
    const globalObject = ObjRec.BindingObject;
    // 4. Let hasProperty be ? HasOwnProperty(globalObject, N).
    const hasProperty = Q(yield* HasOwnProperty(globalObject, N));
    // 5. If hasProperty is true, return true.
    if (hasProperty === Value.true) {
      return Value.true;
    }
    // 6. Return ? IsExtensible(globalObject).
    return Q(yield* IsExtensible(globalObject));
  }

  /** https://tc39.es/ecma262/#sec-candeclareglobalfunction */
  * CanDeclareGlobalFunction(N: JSStringValue): ValueEvaluator<BooleanValue> {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 3. Let globalObject be the binding object for ObjRec.
    const globalObject = ObjRec.BindingObject;
    // 4. Let existingProp be ? globalObject.[[GetOwnProperty]](N).
    const existingProp = Q(yield* globalObject.GetOwnProperty(N));
    // 5. If existingProp is undefined, return ? IsExtensible(globalObject).
    if (existingProp instanceof UndefinedValue) {
      return Q(yield* IsExtensible(globalObject));
    }
    // 6. If existingProp.[[Configurable]] is true, return true.
    if (existingProp.Configurable === Value.true) {
      return Value.true;
    }
    // 7. If IsDataDescriptor(existingProp) is true and existingProp has attribute values
    //    { [[Writable]]: true, [[Enumerable]]: true }, return true.
    if (IsDataDescriptor(existingProp) === true
      && existingProp.Writable === Value.true
      && existingProp.Enumerable === Value.true) {
      return Value.true;
    }
    // 8. Return false.
    return Value.false;
  }

  /** https://tc39.es/ecma262/#sec-createglobalvarbinding */
  * CreateGlobalVarBinding(N: JSStringValue, D: BooleanValue): PlainEvaluator {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 3. Let globalObject be the binding object for ObjRec.
    const globalObject = ObjRec.BindingObject;
    // 4. Let hasProperty be ? HasOwnProperty(globalObject, N).
    const hasProperty = Q(yield* HasOwnProperty(globalObject, N));
    // 5. Let extensible be ? IsExtensible(globalObject).
    const extensible = Q(yield* IsExtensible(globalObject));
    // 6. If hasProperty is false and extensible is true, then
    if (hasProperty === Value.false && extensible === Value.true) {
      // proposal-runtime-types: remember that THIS declaration created the
      // property, so an annotation on it may be recorded against the property
      // later (there being no binding record for a top-level `var` to carry
      // one). A `var` that merely assigns to a property the realm already has -
      // `var Object: uint8 = 1` - must NOT be recorded, or the realm's own
      // `Object` would be typed `uint8` and every later write to it converted
      // or refused. This is the one place that can tell the two apart.
      // A plain array rather than a Set: `Set` names the abstract operation in
      // this file.
      ((globalObject as { VarCreatedProperties?: string[] }).VarCreatedProperties
        ??= []).push(N.stringValue());
      // a. Perform ? ObjRec.CreateMutableBinding(N, D).
      Q(yield* ObjRec.CreateMutableBinding(N, D));
      // b. Perform ? ObjRec.InitializeBinding(N, undefined).
      Q(yield* ObjRec.InitializeBinding(N, Value.undefined));
    }
    // return NormalCompletion(empty).
    return NormalCompletion(undefined);
  }

  /** https://tc39.es/ecma262/#sec-createglobalfunctionbinding */
  * CreateGlobalFunctionBinding(N: JSStringValue, V: FunctionObject, D: BooleanValue): PlainEvaluator {
    // 1. Let envRec be the global Environment Record for which the method was invoked.
    const envRec = this;
    // 2. Let ObjRec be envRec.[[ObjectRecord]].
    const ObjRec = envRec.ObjectRecord;
    // 3. Let globalObject be the binding object for ObjRec.
    const globalObject = ObjRec.BindingObject;
    // 4. Let existingProp be ? globalObject.[[GetOwnProperty]](N).
    const existingProp = Q(yield* globalObject.GetOwnProperty(N));
    // 5. If existingProp is undefined or existingProp.[[Configurable]] is true, then
    let desc;
    if (existingProp instanceof UndefinedValue || existingProp.Configurable === Value.true) {
      // a. Let desc be the PropertyDescriptor { [[Value]]: V, [[Writable]]: true, [[Enumerable]]: true, [[Configurable]]: D }.
      desc = Descriptor({
        Value: V,
        Writable: Value.true,
        Enumerable: Value.true,
        Configurable: D,
      });
    } else {
      // a. Let desc be the PropertyDescriptor { [[Value]]: V }.
      desc = Descriptor({
        Value: V,
      });
    }
    // 7. Perform ? DefinePropertyOrThrow(globalObject, N, desc).
    Q(yield* DefinePropertyOrThrow(globalObject, N, desc));
    // 8. Record that the binding for N in ObjRec has been initialized.
    // 9. Perform ? Set(globalObject, N, V, false).
    Q(yield* Set(globalObject, N, V, Value.false));
    // 1. Return NormalCompletion(empty).
    return NormalCompletion(undefined);
  }

  override mark(m: GCMarker) {
    // TODO(ts): this function does not call super.mark(). is it a mistake?
    m(this.ObjectRecord);
    m(this.GlobalThisValue);
    m(this.DeclarativeRecord);
  }
}

export type EnvironmentRecordWithThisBinding = FunctionEnvironmentRecord | GlobalEnvironmentRecord | ModuleEnvironmentRecord;

/** https://tc39.es/ecma262/#sec-getidentifierreference */

export function* GetIdentifierReference(env: EnvironmentRecord | null, name: JSStringValue, strict: BooleanValue, exceptedFromTypeNames?: boolean): PlainEvaluator<ReferenceRecord> {
  // 1. If lex is the value null, then
  if (env === null) {
    // proposal-runtime-types #sec-type-names: the scope chain is exhausted, which
    // is the clause's "no user binding of the name exists". A type name resolves
    // HERE and only here, so a program's own binding always wins, and only in a
    // source text that ADMITS TYPE NAMES - the property the clause makes a
    // property of the source text rather than of the realm.
    //
    // Consulting a separate environment at the terminal step, rather than
    // defining global properties, is what makes it per-source-text: a global
    // property is one object shared by every Script and Module in the realm, so
    // a single typed module would change `typeof string` for every untyped
    // script beside it - the outcome the clause exists to prevent.
    // #sec-type-names: the two excepted positions are excepted from RESOLUTION as
    // well as from admitting. Without that, a script that creates an implicit
    // global - `string = 5;` with no declaration - and then reads it would admit
    // by the read, and its assignment would reach the immutable type name instead
    // of the global it creates today.
    const typeNames = exceptedFromTypeNames === true
      ? undefined
      : TypeNameEnvironmentFor(agentForTypeNames.currentRealmRecord);
    if (typeNames && RunningSourceTextAdmitsTypeNames()) {
      const found = Q(yield* typeNames.HasBinding(name));
      if (found === Value.true) {
        return NormalCompletion(new ReferenceRecord({
          Base: typeNames,
          ReferencedName: name,
          Strict: strict,
          ThisValue: undefined,
        }));
      }
    }
    // a. Return the Reference Record { [[Base]]: unresolvable, [[ReferencedName]]: name, [[Strict]]: strict, [[ThisValue]]: empty }.
    return NormalCompletion(new ReferenceRecord({
      Base: 'unresolvable',
      ReferencedName: name,
      Strict: strict,
      ThisValue: undefined,
    }));
  }
  // 2. Let exists be ? envRec.HasBinding(name).
  const exists = Q(yield* env.HasBinding(name));
  // 3. If exists is true, then
  if (exists === Value.true) {
    // a. Return the Reference Record { [[Base]]: env, [[ReferencedName]]: name, [[Strict]]: strict, [[ThisValue]]: empty }.
    return NormalCompletion(new ReferenceRecord({
      Base: env,
      ReferencedName: name,
      Strict: strict,
      ThisValue: undefined,
    }));
  } else {
    // A resolved generic name retains its lexical owner. It is not an
    // unresolved reference that a caller-wide frame search can later satisfy.
    if (agentForTypeNames.feature('runtime-types') && TypeParametersOfEnvironment(env).some((parameter) => parameter.BindingIdentifier.name === name.stringValue())) {
      let parameters = parameterEnvironmentViews.get(env);
      if (!parameters) parameterEnvironmentViews.set(env, parameters = new TypeParameterEnvironmentRecord(env));
      return NormalCompletion(new ReferenceRecord({
        Base: parameters, ReferencedName: name, Strict: strict, ThisValue: undefined,
      }));
    }
    // a. Let outer be env.[[OuterEnv]].
    const outer = env.OuterEnv;
    // b. Return ? GetIdentifierReference(outer, name, strict).
    return yield* GetIdentifierReference(outer, name, strict, exceptedFromTypeNames);
  }
}

/** Private read-only view of one lexical parameter environment. No ordinary
 * storage binding is created, and resolving a name does not read its value. */
const parameterEnvironmentViews = new WeakMap<EnvironmentRecord, TypeParameterEnvironmentRecord>();

export class TypeParameterEnvironmentRecord extends DeclarativeEnvironmentRecord {
  constructor(readonly Owner: EnvironmentRecord) {
    super(null);
  }

  override * HasBinding(N: JSStringValue) {
    return Value(TypeParametersOfEnvironment(this.Owner).some((parameter) => parameter.BindingIdentifier.name === N.stringValue()));
  }

  override * GetBindingValue(N: JSStringValue, _S: BooleanValue): ValueEvaluator {
    const bound = TypeParameterArgumentAt(this.Owner, N.stringValue());
    if (!bound) return Throw.ReferenceError('$1 cannot be used before initialization', N);
    return yield* TypeParameterValue(bound);
  }

  override * SetMutableBinding(N: JSStringValue, _V: Value, _S: BooleanValue): PlainEvaluator {
    return Throw.TypeError('$1 is an immutable generic parameter', N);
  }

  override * DeleteBinding(_N: JSStringValue) {
    return Value.false;
  }

  override mark(m: GCMarker) {
    super.mark(m);
    m(this.Owner);
  }
}

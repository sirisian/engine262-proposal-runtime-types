import { DeclarativeEnvironmentRecord, GlobalEnvironmentRecord, RefBindingHolder, EnvironmentRecord } from '../execution-context/Environment.mts';
import type { AbstractModuleRecord } from '../modules.mts';
import { JSStringValue, ObjectValue, ReferenceRecord, Value, SymbolValue } from '../value.mts';
import type { TypeRecord } from './records.mts';
import { currentTypeParameterFrame, instantiateTypeInFrame } from './runtime.mts';
import { IsLayoutProperty } from './layout-properties.mts';
import { InstantiateCheckedBindings } from './checked-bindings.mts';

// #sec-vector-widths. Only the actual read of an installed constant or
// an immutable alias carries this evidence, including in a generic body.
const fixedIntegers = new WeakSet<object>();

export function RetainFixedInteger(target: ReferenceRecord, source: ReferenceRecord): void {
  if (!(target.Base instanceof EnvironmentRecord) || !(target.ReferencedName instanceof JSStringValue)
      || !(source.ReferencedName instanceof JSStringValue)) return;
  if (source.Base instanceof ObjectValue) {
    if (!IsLayoutProperty(source.Base, source.ReferencedName.stringValue())) return;
  } else if (source.Base instanceof EnvironmentRecord) {
    const from = RefBindingHolder(source.Base, source.ReferencedName)?.bindings.get(source.ReferencedName);
    if (!from || !fixedIntegers.has(from)) return;
  } else return;
  const binding = RefBindingHolder(target.Base, target.ReferencedName)?.bindings.get(target.ReferencedName);
  if (binding?.initialized && !binding.mutable && !binding.refLocation && !binding.indirect) fixedIntegers.add(binding);
}

export function HasFixedInteger(binding: object): boolean {
  return fixedIntegers.has(binding);
}

// Literal-name evidence and a binding's enforced contract are distinct. Neither
// is obtained by inspecting the runtime value or invoking environment methods.
export interface StringConstantEvidence { type: TypeRecord; namesLiteral: boolean; }
const literals = new WeakMap<object, StringConstantEvidence>();

const callableTypes = new WeakMap<object, TypeRecord>();

export function IsCallableStorage(type: TypeRecord | null | undefined): type is Extract<TypeRecord, { Kind: 'function' | 'union' }> {
  return type?.Kind === 'function' || (type?.Kind === 'union' && type.Members.length > 0 && type.Members.every((member) => member.Kind === 'function'));
}

export function PublishConstantEvidence(environment: EnvironmentRecord, name: JSStringValue, literal?: StringConstantEvidence, callable?: TypeRecord): void {
  const binding = RefBindingHolder(environment, name)?.bindings.get(name);
  if (binding?.initialized && binding.mutable === false && !binding.indirect && !binding.refLocation) {
    if (literal) literals.set(binding, literal);
    if (IsCallableStorage(callable)) {
      // A later Script or eval can run outside this generic/class activation.
      // Close published results against the producer when a result exists.
      if (callable.Kind === 'union' || callable.Signatures.some((signature) => signature.Return || signature.InferredReturn)) {
        const parameters = currentTypeParameterFrame();
        const closed = parameters ? instantiateTypeInFrame(callable, parameters) : callable;
        callable = InstantiateCheckedBindings(new Map([['callable', closed]]), environment).get('callable')!;
      }
      callableTypes.set(binding, callable);
    }
  }
}

interface ConstantEvidence {
  uninitialized?: boolean;
  callable?: TypeRecord;
  contract?: TypeRecord;
  literal?: TypeRecord;
  stringValue?: TypeRecord;
  symbolKey?: SymbolValue;
}

function evidence(environment: EnvironmentRecord, name: JSStringValue): ConstantEvidence {
  let at: EnvironmentRecord | undefined = environment;
  let key = name;
  const seen = new Set<object>();
  while (at) {
    const binding: ReturnType<DeclarativeEnvironmentRecord['bindings']['get']> = RefBindingHolder(at, key)?.bindings.get(key);
    if (!binding || binding.memo || binding.refLocation || seen.has(binding)) return {};
    if (!binding.initialized) return { uninitialized: true };
    seen.add(binding);
    if (binding.indirect) {
      const [module, target]: [AbstractModuleRecord, JSStringValue] = (binding as unknown as { target: [AbstractModuleRecord, JSStringValue] }).target;
      at = module.Environment;
      key = target;
      continue;
    }
    if (binding.mutable !== false) return {};
    const value = literals.get(binding);
    // Key identity is available from an initialized immutable binding slot.
    // Do not infer an object shape, invoke a getter, or read through a ref.
    return { callable: callableTypes.get(binding), contract: binding.declaredType as TypeRecord | undefined,
      literal: value?.namesLiteral ? value.type : undefined, stringValue: value?.type,
      symbolKey: binding.value instanceof SymbolValue ? binding.value : undefined };
  }
  return {};
}

/** A computed interface name needs an immutable identity, even for an
 * otherwise gradual import. Inspect only binding metadata and a data slot.
 */
export function ImportedSymbolKey(environment: EnvironmentRecord, name: string): SymbolValue | 'uninitialized' | undefined {
  const target = evidence(environment, Value(name));
  return target.uninitialized ? 'uninitialized' : target.symbolKey;
}

/** Nearest bindings block fallback, including unknown and uninitialized ones. */
export function PublishedConstantBindings(environment: EnvironmentRecord | null | undefined): ReadonlyMap<string, ConstantEvidence> {
  const found = new Map<string, ConstantEvidence>();
  let at = environment;
  while (at) {
    if (!(at instanceof DeclarativeEnvironmentRecord) && !(at instanceof GlobalEnvironmentRecord)) break;
    const holder = at instanceof GlobalEnvironmentRecord ? at.DeclarativeRecord : at;
    for (const [name] of holder.bindings) {
      const text = name.stringValue();
      if (!found.has(text)) found.set(text, evidence(at, Value(text)));
    }
    at = at.OuterEnv;
  }
  return found;
}

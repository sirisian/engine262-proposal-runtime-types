import { ObjectValue, type Value } from '../value.mts';
import type { TypeRecord } from './records.mts';
import { SameType } from './relations.mts';
import { nominalClass } from './direct-overload-inference.mts';
import { OrdinaryNominalPrototype, LookupClassType, isTypeObject, ClassFamilyConstructorOf, ClassFamilyIdentityOf, ClassFamilyOf, GenericClassDeclarationOf, SpecializedClassConstructor, OrdinaryClassPrototype } from '#self';

export type OrdinaryConversionDeclaration = {
  Target: TypeRecord, Function: Value, Signature?: TypeRecord, Source: boolean,
};
const declarations = new WeakMap<Value, readonly OrdinaryConversionDeclaration[]>();
export type OrdinaryConstructorDeclaration = { Function: Value, Signature?: TypeRecord };
const constructors = new WeakMap<Value, readonly OrdinaryConstructorDeclaration[]>();
const classOwners = new WeakMap<Value, Value>();

/** Constructor bodies retain their own declaration-context signatures. The
 * reflection record for the first constructor is not an overload table. */
export function RegisterOrdinaryConstructors(owner: Value, prototype: ObjectValue, entries: readonly OrdinaryConstructorDeclaration[]): void {
  constructors.set(owner, entries);
  classOwners.set(prototype, owner);
}

export function OrdinaryConstructors(owner: Value): readonly OrdinaryConstructorDeclaration[] | undefined {
  return constructors.get(owner);
}

/** Keep declaration identity and all same-form alternatives. A display-keyed
 * dispatch table cannot distinguish shadowed class names or retain overloads. */
export function RegisterOrdinaryConversion(owner: Value, entry: OrdinaryConversionDeclaration): void {
  declarations.set(owner, [...(declarations.get(owner) ?? []), entry]);
}

/** Read registered groups on exactly this prototype, without an inherited lookup. */
export function OwnOrdinaryConversions(owner: Value): readonly OrdinaryConversionDeclaration[] {
  return declarations.get(owner) ?? [];
}

/** The nearest registered class on the current ordinary path. The public
 * prototype.constructor property can be replaced or shadowed at any time. */
export function OrdinaryConversionSource(value: Value): TypeRecord | undefined {
  if (!(value instanceof ObjectValue)) return undefined;
  const seen = new Set<Value>();
  let object: Value = value;
  while (object instanceof ObjectValue && !seen.has(object)) {
    seen.add(object);
    if (object.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf || !('Prototype' in object)) return undefined;
    object = object.Prototype as Value;
    const owner = classOwners.get(object);
    if (owner) {
      const type = LookupClassType(owner);
      return type && isTypeObject(type) ? type.TypeRecord : undefined;
    }
  }
  return undefined;
}

/** Only completed applications participate in effect-free selection. An
 * overload probe must never evaluate a class body to obtain its table. */
export function OrdinaryConversionClass(type: TypeRecord): { constructor: Value, prototype: ObjectValue } | undefined {
  if (!nominalClass(type)) return undefined;
  const owner = type.Constructor ?? (type.DeclarationIdentity && ClassFamilyConstructorOf(type.DeclarationIdentity));
  if (!owner || (type.DeclarationIdentity && ClassFamilyIdentityOf(owner) !== type.DeclarationIdentity)) return undefined;
  if (!type.Arguments.length && GenericClassDeclarationOf(ClassFamilyOf(owner))) return undefined;
  const constructor = type.Arguments.length ? SpecializedClassConstructor(type.Declaration, type.Arguments, owner) : owner;
  const prototype = OrdinaryClassPrototype(constructor);
  return constructor && prototype ? { constructor, prototype } : undefined;
}

export function OrdinaryInboundConversions(target: TypeRecord, prototype = OrdinaryNominalPrototype(target)): readonly OrdinaryConversionDeclaration[] {
  return prototype ? (declarations.get(prototype) ?? []).filter((entry) => !entry.Source && SameType(entry.Target, target)) : [];
}

/** Ordinary internal lookup only. The nearest declaration set for this exact
 * target shadows an inherited set. Selection retains the resulting callable;
 * execution must not repeat this lookup after another conversion's effects. */
export function OrdinarySourceConversions(value: Value, target: TypeRecord): readonly OrdinaryConversionDeclaration[] {
  let object = value;
  const seen = new Set<Value>();
  while (object instanceof ObjectValue && !seen.has(object)) {
    seen.add(object);
    if (object.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf || !('Prototype' in object)) return [];
    object = object.Prototype as Value;
    const found = (declarations.get(object) ?? []).filter((entry) => entry.Source && SameType(entry.Target, target));
    if (found.length) return found;
  }
  return [];
}

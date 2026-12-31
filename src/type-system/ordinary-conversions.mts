import { ObjectValue, type Value } from '../value.mts';
import type { TypeRecord } from './records.mts';
import { resolveOverloadByTypes, type OverloadSignature } from './overloads.mts';
import { anyType, mentionsTypeParameter } from './records.mts';
import { ClassImplements, IsSubtype, SameType } from './relations.mts';
import { nominalClass } from './direct-overload-inference.mts';
import { OrdinaryNominalPrototype, LookupClassType, isTypeObject, ClassFamilyConstructorOf, ClassFamilyIdentityOf, ClassFamilyOf, GenericClassDeclarationOf, SpecializedClassConstructor, OrdinaryClassPrototype, OrdinaryNominalPath, IsValueTypeClass } from '#self';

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

/** The class that a prototype object was made for. */
export function ClassOfPrototype(prototype: ObjectValue): Value | undefined {
  return classOwners.get(prototype);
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
  if (!(value instanceof ObjectValue) || value.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf || !('Prototype' in value)) return [];
  return sourceConversionsFrom(value.Prototype as Value, target);
}

function sourceConversionsFrom(start: Value, target: TypeRecord): readonly OrdinaryConversionDeclaration[] {
  let object = start;
  const seen = new Set<Value>();
  while (object instanceof ObjectValue && !seen.has(object)) {
    seen.add(object);
    const found = (declarations.get(object) ?? []).filter((entry) => entry.Source && SameType(entry.Target, target));
    if (found.length) return found;
    if (object.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf || !('Prototype' in object)) return [];
    object = object.Prototype as Value;
  }
  return [];
}

/** Parameter shape shared by a concrete conversion plan and a type-only
 * witness. An unsupported declaration can prevent a lower form from winning. */
export function OrdinaryConversionParameter(fn: Value, declared: TypeRecord | undefined, allowOptional: boolean):
{ type: TypeRecord, optional: boolean } | { unsupported: true } | undefined {
  const formals = (fn as { FormalParameters?: readonly {
    type: string, Initializer?: unknown, TypeAnnotation?: unknown, Ref?: boolean, Optional?: boolean,
  }[] }).FormalParameters;
  if (formals?.length !== 1) return undefined;
  if (formals[0]!.Ref || formals[0]!.type === 'BindingRestElement') return undefined;
  if (formals[0]!.type !== 'SingleNameBinding'
      || (!allowOptional && (formals[0]!.Initializer || formals[0]!.Optional))) return { unsupported: true };
  const parameter = declared?.Kind === 'function' && declared.Signatures.length === 1
    ? declared.Signatures[0]!.Parameters[0] : undefined;
  if (parameter?.Ref || parameter?.Rest) return undefined;
  if ((!allowOptional && parameter?.Optional) || (formals[0]!.TypeAnnotation && !parameter)) return { unsupported: true };
  return { type: parameter?.Type ?? anyType, optional: !!(parameter?.Optional || formals[0].Initializer || formals[0].Optional) };
}

/** A closed nominal witness supplies no value to probe. Use the completed
 * classes' declaration tables; a parameter that needs an observation cannot
 * prove a conversion or justify trying a lower-precedence form. */
export function RegisteredNominalConversion(source: TypeRecord, target: TypeRecord): 'found' | 'ambiguous' | 'none' {
  if (!nominalClass(source) || !nominalClass(target) || mentionsTypeParameter(source) || mentionsTypeParameter(target)) return 'none';
  const from = OrdinaryConversionClass(source), to = OrdinaryConversionClass(target);
  if (!from || !to) return 'none';
  const classify = (entries: readonly OrdinaryConstructorDeclaration[], constructor: boolean) => {
    const applicable: OverloadSignature[] = [];
    for (const entry of entries) {
      const input = OrdinaryConversionParameter(entry.Function, entry.Signature, constructor);
      if (!input) continue;
      if ('unsupported' in input) return 'unknown';
      const type = input.type;
      const parameters = entry.Signature?.Kind === 'function' ? entry.Signature.Signatures[0]?.Parameters : undefined;
      if (type.Kind !== 'any') {
        if (nominalClass(type) && !IsValueTypeClass(type) && !mentionsTypeParameter(type)) {
          const receiving = OrdinaryConversionClass(type);
          if (!receiving) return 'unknown';
          if (from.prototype !== receiving.prototype) {
            const path = OrdinaryNominalPath(from.prototype, receiving.prototype);
            if (path === undefined) return 'unknown';
            if (!path && !(type.Arguments.length && IsSubtype(source, type, []))) continue;
          }
        } else if (type.Kind === 'nominal' && type.Declaration.type === 'InterfaceDeclaration') {
          if (!ClassImplements(source, type.Declaration, type)) return 'unknown';
        } else return 'unknown';
      }
      applicable.push({ Function: entry.Function, Parameters: parameters ?? [{ Name: '', Type: type, Optional: false, Rest: false }],
        Untyped: !parameters });
    }
    if (!applicable.length) return 'none';
    if (!constructor) {
      const best = applicable.filter((a) => !applicable.some((b) => IsSubtype(b.Parameters[0].Type, a.Parameters[0].Type, [])
        && !IsSubtype(a.Parameters[0].Type, b.Parameters[0].Type, [])));
      return best.length === 1 ? 'found' : 'ambiguous';
    }
    const chosen = resolveOverloadByTypes(applicable, [source]);
    return chosen.Kind === 'resolved' ? 'found' : chosen.Kind;
  };
  const constructors = OrdinaryConstructors(to.constructor);
  if (!constructors) return 'none';
  const first = classify(constructors, true);
  if (first !== 'none') return first === 'unknown' ? 'none' : first;
  const outbound = sourceConversionsFrom(from.prototype, target);
  if (outbound.length) return outbound.length === 1 ? 'found' : 'ambiguous';
  const inbound = classify(OrdinaryInboundConversions(target, to.prototype), false);
  return inbound === 'unknown' ? 'none' : inbound;
}

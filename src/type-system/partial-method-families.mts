import type { ParseNode } from '../parser/ParseNode.mts';
import { ObjectValue, Value, type SymbolValue } from '../value.mts';
import { EnableInheritedMethod } from '../abstract-ops/runtime-types.mts';
import { ordinaryTypedMethod, type MemberContract } from './member-contracts.mts';
import type { SignatureRecord, TypeRecord } from './records.mts';
import { RegisteredNominalConversion } from './ordinary-conversions.mts';
import { resolveOverloadByTypes } from './overloads.mts';
import { currentTypeParameterFrame } from './runtime.mts';
import { InstantiateCheckedBindings } from './checked-bindings.mts';
import { changesReferenceContract, inheritedArmConflict, losesArgumentLists, overrideReturnConflict, sameParameterTypes } from './inherited-method-contracts.mts';
import { ClassFamilyIdentityOf, ClassFamilyOf, ClassTypeEnvironmentOf, GenericClassDeclarationOf, isTypeObject, LookupClassType, Throw } from '#self';

type Key = string | SymbolValue;
type Side = 'instance' | 'static';
type Arms = readonly SignatureRecord[];
// null is a declaration that ends ordinary overload inheritance for this key.
interface FamilyMethod { key: Key; static: boolean; arms: Arms | null }
interface Slot {
  own?: Arms | null;
  partial?: boolean;
  method?: WeakRef<ObjectValue>;
  children?: Set<Slot>;
}
interface Family {
  parent?: Family;
  instance: Map<Key, Slot>;
  static: Map<Key, Slot>;
  published: boolean;
  checkedEpoch?: object;
}
const families = new WeakMap<object, Family>();
let partialEpoch: object | undefined;

function ordinaryMethodArms(member: MemberContract, evaluatedPartial = false): Arms | null {
  return member.kind === 'method' && !member.abstract && member.type?.Kind === 'function' && !member.mixedMethodGroup && ordinaryTypedMethod(member.Declaration, evaluatedPartial)
    ? member.type.Signatures : null;
}

function conflict(own: Arms, inherited: Arms): 'contract' | 'ambiguous' | undefined {
  for (const mine of own) for (const parent of inherited) {
    if (mine.Untyped || parent.Untyped) continue;
    if (sameParameterTypes(mine, parent)) {
      if (changesReferenceContract(mine, parent) || losesArgumentLists(mine, parent) || overrideReturnConflict(mine, parent)) return 'contract';
    } else {
      const result = inheritedArmConflict(mine, parent, (choices, types, usableOnly) =>
        resolveOverloadByTypes(choices, types, undefined, types, undefined, undefined, undefined, (index, target) => {
          const conversion = RegisteredNominalConversion(types[index], target);
          return usableOnly ? conversion === 'found' : conversion !== 'none';
        }));
      if (result) return result.kind === 'ambiguous' ? 'ambiguous' : 'contract';
    }
  }
  return undefined;
}

function remaining(inherited: Arms, own: Arms): Arms {
  return inherited.filter((parent) => !own.some((mine) => sameParameterTypes(mine, parent)));
}

function error(key: Key, reason: 'contract' | 'ambiguous') {
  return Throw.TypeError(reason === 'ambiguous' ? 'method $1 would make an inherited overload ambiguous'
    : 'method $1 would invalidate an inherited callable contract', typeof key === 'string' ? Value(key) : key);
}

// Only the ordinary declarations that reach the same key and side can meet.
// Successive nearer overrides can remove a candidate on either lookup path.
function above(family: Family, side: Side, key: Key, own: Arms, partial: boolean) {
  let nearer: SignatureRecord[] = [];
  for (let at = family.parent; at; at = at.parent) {
    const slot = at[side].get(key);
    if (slot?.own === null) break;
    if (!slot?.own) continue;
    const inherited = remaining(slot.own, nearer);
    if (partial || slot.partial) {
      const why = conflict(own, inherited);
      if (why) return error(key, why);
    }
    nearer = nearer.concat(inherited);
  }
  return undefined;
}

function below(first: Slot | undefined, key: Key, added: Arms) {
  const pending = [...first?.children ?? []].map((slot) => ({ slot, incoming: added }));
  while (pending.length) {
    const { slot, incoming } = pending.pop()!;
    if (slot.own === null) continue;
    let kept = incoming;
    if (slot.own) {
      const why = conflict(slot.own, incoming);
      if (why) return error(key, why);
      kept = remaining(incoming, slot.own);
    }
    if (kept.length) for (const child of slot.children ?? []) pending.push({ slot: child, incoming: kept });
  }
  return undefined;
}

// Reverse links keep signature obligations on the family. They never point
// to the child constructor or class environment just to remember a subclass.
// Reclaiming an unreferenced constructor cannot make a bad partial succeed.
function connect(family: Family, side: Side, key: Key, slot: Slot): void {
  for (let parent = family.parent; parent; parent = parent.parent) {
    let previous = parent[side].get(key);
    const known = previous !== undefined;
    if (!previous) {
      previous = {};
      parent[side].set(key, previous);
    }
    (previous.children ??= new Set()).add(slot);
    if (known || !parent.published) break;
    slot = previous;
  }
}

// The proof outlives the constructor. A method that is still callable also
// retains its home; publishing a partial never needs to retain the function.
function declaredMethod(ctor: object, key: Key, isStatic: boolean): WeakRef<ObjectValue> | undefined {
  if (!(ctor instanceof ObjectValue)) return undefined;
  const home = isStatic ? ctor : ctor.properties.get(Value('prototype'))?.Value;
  if (!(home instanceof ObjectValue)) return undefined;
  const value = home.properties.get(typeof key === 'string' ? Value(key) : key)?.Value;
  if (!(value instanceof ObjectValue)) return undefined;
  const first = (value as { OverloadFunctions?: readonly Value[] }).OverloadFunctions?.[0] ?? value;
  return (first as { HomeObject?: Value }).HomeObject === home ? new WeakRef(value) : undefined;
}

function enable(slot: Slot, key: Key): void {
  const method = slot.method?.deref();
  if (method) EnableInheritedMethod(method, typeof key === 'string' ? Value(key) : key);
}

function enableDescendants(slot: Slot, key: Key): void {
  const pending = [...slot.children ?? []];
  while (pending.length) {
    const child = pending.pop()!;
    if (child.own === null) continue;
    enable(child, key);
    for (const descendant of child.children ?? []) pending.push(descendant);
  }
}

export function PrepareClassMethodFamily(ctor: Value, parent: Value, declaration: ParseNode.ClassDeclaration | ParseNode.ClassExpression,
  members: readonly MemberContract[]) {
  const family: Family = { parent: families.get(parent), instance: new Map(), static: new Map(), published: false };
  const environment = ClassTypeEnvironmentOf(ctor);
  const base = LookupClassType(parent);
  let self: TypeRecord | undefined;
  for (const member of members) {
    const side = member.static ? 'static' : 'instance';
    const slots = family[side];
    // A field or an accessor with this key masks a prototype declaration.
    if (slots.get(member.key)?.own === null) continue;
    let arms = ordinaryMethodArms(member);
    if (arms && environment && isTypeObject(base)) {
      // A return naming this class can already have its lexical identity and
      // still lack heritage while the constructor is under construction.
      if (!self) {
        const primary = GenericClassDeclarationOf(ClassFamilyOf(ctor)) ?? declaration;
        const frame = currentTypeParameterFrame();
        self = { Kind: 'nominal', Declaration: primary, DeclarationIdentity: ClassFamilyIdentityOf(ctor), Constructor: ctor,
          Base: base.TypeRecord, Arguments: (primary.TypeParameters?.TypeParameterList ?? [])
            .map((p) => frame?.get(p.BindingIdentifier.name) ?? { Kind: 'parameter', Name: p.BindingIdentifier.name }) };
      }
      const actual = InstantiateCheckedBindings(new Map<string, TypeRecord>([['method', { Kind: 'function', Signatures: arms }]]), environment, self).get('method');
      if (actual?.Kind === 'function') arms = actual.Signatures;
    }
    slots.set(member.key, { own: arms, method: arms && family.parent ? declaredMethod(ctor, member.key, member.static) : undefined });
  }
  families.set(ctor, family);
  return checkFormation(family);
}

function checkFormation(family: Family) {
  if (family.checkedEpoch === partialEpoch) return undefined;
  if (family.parent) for (const side of ['instance', 'static'] as const) for (const [key, slot] of family[side]) {
    if (!slot.own) continue;
    const failed = above(family, side, key, slot.own, !!slot.partial);
    if (failed) return failed;
  }
  family.checkedEpoch = partialEpoch;
  return undefined;
}

/** Validation can run before static code; publication follows successful class admission. */
export function PublishClassMethodFamily(ctor: object) {
  const family = families.get(ctor);
  if (!family || family.published) return undefined;
  const interveningPartial = family.checkedEpoch !== partialEpoch;
  const failed = checkFormation(family);
  if (failed) return failed;
  family.published = true;
  for (const side of ['instance', 'static'] as const) for (const [key, slot] of family[side]) {
    if (interveningPartial && slot.own && slot.method) {
      // A partial may have completed while a static initializer was running.
      for (let parent = family.parent; parent; parent = parent.parent) {
        const inherited = parent[side].get(key);
        if (inherited?.own === null) break;
        if (inherited?.partial) {
          enable(slot, key);
          break;
        }
      }
    }
    if (slot.own || slot.children?.size) connect(family, side, key, slot);
  }
  return undefined;
}

export function HasPartialFamilyComparison(ctor: object, key: Key, isStatic: boolean): boolean {
  const family = families.get(ctor);
  if (!family) return false;
  const side = isStatic ? 'static' : 'instance';
  if (family[side].get(key)?.children?.size) return true;
  for (let parent = family.parent; parent; parent = parent.parent) {
    const own = parent[side].get(key)?.own;
    if (own !== undefined) return own !== null;
  }
  return false;
}

export function CheckPartialFamilyMethod(ctor: object, method: FamilyMethod) {
  const family = families.get(ctor);
  if (!family || !method.arms) return undefined;
  const side = method.static ? 'static' : 'instance';
  return above(family, side, method.key, method.arms, true) ?? below(family[side].get(method.key), method.key, method.arms);
}

/** The evaluated key and signature also cover a decorated partial method. Its
 * declaration decorator has already run and cannot replace the method body. */
export function CheckEvaluatedPartialMethods(ctor: Value, members: readonly MemberContract[]) {
  for (const member of members) {
    const arms = ordinaryMethodArms(member, true);
    if (!arms || !HasPartialFamilyComparison(ctor, member.key, member.static)) continue;
    const failed = CheckPartialFamilyMethod(ctor, { key: member.key, static: member.static, arms });
    if (failed) return failed;
  }
  return undefined;
}

export function PublishPartialFamilyMethods(ctor: object, node: ParseNode.ClassDeclaration, members: readonly MemberContract[]): void {
  const family = families.get(ctor);
  if (!family) return;
  const elements: readonly ParseNode[] = node.ClassTail.ClassBody ?? [];
  for (const member of members) {
    if (!member.Declaration || !elements.includes(member.Declaration)) continue;
    const side = member.static ? 'static' : 'instance';
    const slots = family[side];
    let slot = slots.get(member.key);
    const existed = !!slot;
    if (!slot) {
      slot = {};
      slots.set(member.key, slot);
    }
    slot.own = ordinaryMethodArms(member, true);
    slot.partial = true;
    if (slot.own) {
      slot.method = declaredMethod(ctor, member.key, member.static);
      enable(slot, member.key);
      enableDescendants(slot, member.key);
    }
    partialEpoch = {};
    if (!existed && slot.own && family.published) connect(family, side, member.key, slot);
  }
}

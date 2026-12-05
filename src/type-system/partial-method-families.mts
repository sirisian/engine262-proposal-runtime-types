import type { ParseNode } from '../parser/ParseNode.mts';
import { ObjectValue, Value, type SymbolValue } from '../value.mts';
import { EnableInheritedMethod, InheritMethodContracts } from '../abstract-ops/runtime-types.mts';
import { ordinaryTypedMethod, type MemberContract } from './member-contracts.mts';
import { MethodContractDeclaration, type SignatureRecord, type TypeRecord } from './records.mts';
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
  // Forward ownership keeps declaring methods available after a descriptor changes.
  // The reverse slot graph never keeps a descendant family alive.
  methods: Set<ObjectValue>;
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

// A forward family link owns its declaring group. The reverse slot can reach
// the method only while the subclass or one of its callables keeps it alive.
function declaredMethod(family: Family, ctor: object, key: Key, isStatic: boolean): WeakRef<ObjectValue> | undefined {
  if (!(ctor instanceof ObjectValue)) return undefined;
  const home = isStatic ? ctor : ctor.properties.get(Value('prototype'))?.Value;
  if (!(home instanceof ObjectValue)) return undefined;
  const value = home.properties.get(typeof key === 'string' ? Value(key) : key)?.Value;
  if (!(value instanceof ObjectValue)) return undefined;
  const first = (value as { OverloadFunctions?: readonly Value[] }).OverloadFunctions?.[0] ?? value;
  if ((first as { HomeObject?: Value }).HomeObject !== home) return undefined;
  family.methods.add(value);
  return new WeakRef(value);
}

function enable(slot: Slot, key: Key): void {
  const method = slot.method?.deref();
  if (method) EnableInheritedMethod(method, typeof key === 'string' ? Value(key) : key);
}

type MethodArm = { signature: SignatureRecord, method?: Value };

function methodArms(slot: Slot): MethodArm[] {
  const group = slot.method?.deref();
  const functions = (group as { OverloadFunctions?: readonly Value[] } | undefined)?.OverloadFunctions ?? (group ? [group] : []);
  return (slot.own ?? []).map((signature) => {
    const source = signature[MethodContractDeclaration];
    const method = source && functions.find((fn) => (fn as { ECMAScriptCode?: { parent?: ParseNode } }).ECMAScriptCode?.parent === source);
    return { signature, method };
  });
}

function* ancestorSlots(family: Family, side: Side, key: Key): Generator<Slot> {
  for (let parent = family.parent; parent; parent = parent.parent) {
    const slot = parent[side].get(key);
    if (slot?.own === null) break;
    if (slot?.own) yield slot;
  }
}

function inheritFromAbove(family: Family, side: Side, key: Key, slot: Slot): void {
  let pending = methodArms(slot);
  for (const above of ancestorSlots(family, side, key)) {
    const candidates = methodArms(above);
    pending = pending.filter((own) => {
      const base = candidates.find((candidate) => sameParameterTypes(own.signature, candidate.signature));
      if (base?.method && own.method) InheritMethodContracts(own.method, base.method);
      return !base;
    });
    if (!pending.length) break;
  }
}

// Each nearer equal arm becomes the contract source for the next descendant.
function forwardContracts(slot: Slot, incoming: readonly MethodArm[]): MethodArm[] {
  const arms = methodArms(slot);
  return incoming.map((base) => {
    const own = arms.find((arm) => sameParameterTypes(arm.signature, base.signature));
    if (!own) return base;
    if (own.method && base.method) InheritMethodContracts(own.method, base.method);
    return own;
  });
}

function enableDescendants(slot: Slot, key: Key, added = methodArms(slot)): void {
  const pending = [...slot.children ?? []].map((child) => ({ child, incoming: added }));
  while (pending.length) {
    const { child, incoming } = pending.pop()!;
    if (child.own === null) continue;
    enable(child, key);
    const next = forwardContracts(child, incoming);
    for (const descendant of child.children ?? []) pending.push({ child: descendant, incoming: next });
  }
}

export function PrepareClassMethodFamily(ctor: Value, parent: Value, declaration: ParseNode.ClassDeclaration | ParseNode.ClassExpression,
  members: readonly MemberContract[]) {
  const family: Family = { parent: families.get(parent), methods: new Set(), instance: new Map(), static: new Map(), published: false };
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
    const slot: Slot = { own: arms, method: arms ? declaredMethod(family, ctor, member.key, member.static) : undefined };
    slots.set(member.key, slot);
    if (family.parent && arms) inheritFromAbove(family, side, member.key, slot);
  }
  families.set(ctor, family);
  const failed = checkFormation(family);
  if (!failed) family.checkedEpoch = partialEpoch;
  return failed;
}

function checkFormation(family: Family) {
  if (family.checkedEpoch === partialEpoch) return undefined;
  if (family.parent) for (const side of ['instance', 'static'] as const) for (const [key, slot] of family[side]) {
    if (!slot.own) continue;
    const failed = above(family, side, key, slot.own, !!slot.partial);
    if (failed) return failed;
  }
  return undefined;
}

/** Validation can run before static code; publication follows successful class admission. */
export function PublishClassMethodFamily(ctor: object) {
  const family = families.get(ctor);
  if (!family || family.published) return undefined;
  const interveningPartial = family.checkedEpoch !== partialEpoch;
  const failed = checkFormation(family);
  if (failed) return failed;
  // A static initializer can form a descendant before registering a partial
  // above this class. Its branch only becomes reachable when this class commits.
  const updates: { key: Key, slot: Slot, inherited: MethodArm[] }[] = [];
  if (interveningPartial) for (const side of ['instance', 'static'] as const) for (const [key, slot] of family[side]) {
    if (slot.own === null) continue;
    const parents = [...ancestorSlots(family, side, key)];
    if (!parents.some((parent) => parent.partial)) continue;
    const inherited: MethodArm[] = [];
    const added: SignatureRecord[] = [];
    for (const parent of parents) {
      for (const arm of methodArms(parent)) {
        if (inherited.some((nearer) => sameParameterTypes(nearer.signature, arm.signature))) continue;
        inherited.push(arm);
        if (parent.partial) added.push(arm.signature);
      }
    }
    if (slot.children?.size && added.length) {
      const rejected = below(slot, key, remaining(added, slot.own ?? []));
      if (rejected) return rejected;
    }
    updates.push({ key, slot, inherited });
  }
  family.checkedEpoch = partialEpoch;
  family.published = true;
  for (const { key, slot, inherited } of updates) {
    const next = forwardContracts(slot, inherited);
    enable(slot, key);
    enableDescendants(slot, key, next);
  }
  for (const side of ['instance', 'static'] as const) for (const [key, slot] of family[side]) {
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
      slot.method = declaredMethod(family, ctor, member.key, member.static);
      inheritFromAbove(family, side, member.key, slot);
      enable(slot, member.key);
      enableDescendants(slot, member.key);
    }
    partialEpoch = {};
    if (!existed && slot.own && family.published) connect(family, side, member.key, slot);
  }
}

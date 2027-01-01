import type { EnvironmentRecord } from '../execution-context/Environment.mts';
import type { Realm } from '../execution-context/Realm.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { ObjectValue, Value, type SymbolValue } from '../value.mts';
import { ContractApplications, EnableInheritedMethod, InheritMethodContracts, HasInheritedCaseGroup, SetInheritedCaseGroup } from '../abstract-ops/runtime-types.mts';
import { HasIntrinsicAssignability } from './where-predicates.mts';
import { DirectWhereDeclarationsOf, InheritedWhereDeclarationsOf } from './check.mts';
import { ContractClauses, ContractTypeParameters } from './predicate-implication.mts';
import { DescribeEntryContract, EntryContractImplied, UnrestrictedMethodEntry, type EntryPredicate, type PredicateContext } from './entry-predicate-contracts.mts';
import { DisjointMethodSelectors, HasMethodTypeInputs, MethodSelector, MethodSelectorCovers } from './method-selectors.mts';
import { ContractReadsCall } from './contract-parameters.mts';
import { AreDisjoint } from './relations.mts';
import { declaredFamilyMethod, replacementMethodMismatch, instanceMemberParts, replacementRead, callableOnReceiver, type MemberContract } from './member-contracts.mts';
import { MethodContractDeclaration, type SignatureRecord, type TypeRecord } from './records.mts';
import { RegisteredNominalConversion } from './ordinary-conversions.mts';
import { resolveOverloadByTypes } from './overloads.mts';
import { currentTypeParameterFrame } from './runtime.mts';
import { InstantiateCheckedBindings } from './checked-bindings.mts';
import { preservesClassEntries, changesReferenceContract, coversPublishedSelector, inheritedArmConflict, losesArgumentLists, overrideReturnConflict, sameParameterTypes } from './inherited-method-contracts.mts';
import { ClassFamilyIdentityOf, ClassFamilyOf, ClassTypeEnvironmentOf, GenericClassDeclarationOf, isTypeObject, LookupClassType, Throw } from '#self';

type Key = string | SymbolValue;
const methodScopes = new WeakMap<SignatureRecord, { realm: WeakRef<Realm>, environment: WeakRef<EnvironmentRecord> }>();
type Side = 'instance' | 'static';
type Arms = readonly SignatureRecord[];
// null is a declaration that ends ordinary overload inheritance for this key.
interface FamilyMethod { key: Key; static: boolean; arms: Arms | null; context?: PredicateContext; group?: Value; provisional?: boolean }
interface EntryArm {
  signature: SignatureRecord;
  stated?: EntryPredicate;
  initial: readonly EntryPredicate[];
  independent: readonly EntryPredicate[];
  effective: readonly EntryPredicate[];
  coverage?: readonly ParseNode.TypeParameters[];
}
interface Slot {
  replacementRead?: TypeRecord;
  own?: Arms | null;
  partial?: boolean;
  method?: WeakRef<ObjectValue>;
  entries?: EntryArm[];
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

function familyMethodArms(member: MemberContract, evaluatedPartial = false): Arms | null {
  return member.kind === 'method' && !member.abstract && member.type?.Kind === 'function' && (!member.mixedMethodGroup
    || member.type.Signatures.every((arm) => declaredFamilyMethod(arm[MethodContractDeclaration], evaluatedPartial)))
    && declaredFamilyMethod(member.Declaration, evaluatedPartial)
    ? member.type.Signatures : null;
}

function selector(arm: SignatureRecord) {
  return MethodSelector(arm[MethodContractDeclaration]);
}

function disjoint(a: SignatureRecord, b: SignatureRecord): boolean {
  const x = selector(a), y = selector(b);
  if (x && y) return DisjointMethodSelectors(x, y);
  return !!x && !HasMethodTypeInputs(b[MethodContractDeclaration]) || !!y && !HasMethodTypeInputs(a[MethodContractDeclaration]);
}

function replacesGroup(own: Arms, inherited: Arms): boolean {
  return own.length > 0 && inherited.length > 0 && (own.some(selector) || inherited.some(selector));
}

function conflict(own: Arms, inherited: Arms): 'contract' | 'ambiguous' | undefined {
  for (const mine of own) for (const parent of inherited) {
    if (mine.Untyped || parent.Untyped || disjoint(mine, parent)) continue;
    if (sameParameterTypes(mine, parent)) {
      if (changesReferenceContract(mine, parent) || losesArgumentLists(mine, parent) || overrideReturnConflict(mine, parent)) return 'contract';
    } else if (!selector(mine) && !selector(parent)) {
      const result = inheritedArmConflict(mine, parent, (choices, types, usableOnly) =>
        resolveOverloadByTypes(choices, types, undefined, types, undefined, undefined, undefined, (index, target) => {
          const conversion = RegisteredNominalConversion(types[index], target);
          return usableOnly ? conversion === 'found' : conversion !== 'none';
        }), (arm) => {
          const scope = methodScopes.get(arm);
          const realm = scope?.realm.deref(), environment = scope?.environment.deref();
          return !!realm && !!environment && HasIntrinsicAssignability(realm, environment);
        });
      if (result) return result.kind === 'ambiguous' ? 'ambiguous' : 'contract';
    }
  }
  return undefined;
}

function remaining(inherited: Arms, own: Arms): Arms {
  if (replacesGroup(own, inherited)) return [];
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
    if (slot.own === null) {
      if (replacementMethodMismatch(slot.replacementRead, { Kind: 'function', Signatures: incoming })) return error(key, 'contract');
      continue;
    }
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

function methodArmsFrom(signatures: Arms, group?: Value): MethodArm[] {
  const functions = (group as { OverloadFunctions?: readonly Value[] } | undefined)?.OverloadFunctions ?? (group ? [group] : []);
  return signatures.map((signature) => {
    const source = signature[MethodContractDeclaration];
    const method = source && functions.find((fn) => (fn as { ECMAScriptCode?: { parent?: ParseNode } }).ECMAScriptCode?.parent === source);
    const context = method as { Realm?: Realm, Environment?: EnvironmentRecord } | undefined;
    if (context?.Realm && context.Environment) methodScopes.set(signature, { realm: new WeakRef(context.Realm), environment: new WeakRef(context.Environment) });
    return { signature, method };
  });
}

function methodArms(slot: Slot): MethodArm[] {
  return methodArmsFrom(slot.own ?? [], slot.method?.deref());
}

function entryArms(signatures: Arms, group?: Value, context?: PredicateContext, provisional = false): EntryArm[] {
  const result: EntryArm[] = [];
  for (const { signature, method } of methodArmsFrom(signatures, group)) {
    const source = signature[MethodContractDeclaration];
    if (!source) continue;
    const own = DescribeEntryContract(source, signature, (method as PredicateContext | undefined) ?? context ?? {}, provisional);
    const stated = own.conditions.length ? own : undefined;
    const describe = (parent: ParseNode) => {
      if (!method) return [DescribeEntryContract(parent, signature, context ?? {}, provisional)];
      return ContractApplications(method, parent, false).map((reading) => {
        const frame = new Map(reading.captured?.TypeParameterFrame);
        if (reading.application) ContractTypeParameters(reading.application.Declaration as ParseNode).forEach((p, i) => {
          const arg = reading.application!.Arguments[i];
          if (arg && typeof arg !== 'number') frame.set(p.BindingIdentifier.name, arg);
        });
        return DescribeEntryContract(parent, signature, { ...reading.captured, TypeParameterFrame: frame, HomeObject: reading.home }, provisional);
      });
    };
    const fallback = stated ? [] : InheritedWhereDeclarationsOf(source).flatMap(describe);
    const independent = stated ? [] : DirectWhereDeclarationsOf(source).filter((p) => p.type === 'MethodSignature').flatMap((p) => {
      const parents = InheritedWhereDeclarationsOf(p);
      return (parents.length ? parents : [p]).flatMap(describe);
    });
    const initial = fallback.length ? fallback : [own];
    result.push({ signature, stated, initial, independent, effective: initial });
  }
  return result;
}

interface EntryView { signature: SignatureRecord; effective: readonly EntryPredicate[]; coverage?: readonly ParseNode.TypeParameters[] }

// At publication a conditional filter cannot establish that another arm is
// shadowed. A strictly narrower, unconditional selector with the same value
// parameters can cover all the applications made by a restricted child.
function possibleCaseEntries(child: EntryArm, prior: readonly EntryView[]): EntryView[] {
  const next = selector(child.signature);
  const candidates = prior.filter(({ signature }) => !disjoint(child.signature, signature)
    && !(child.signature.Parameters.length === 1 && signature.Parameters.length === 1
      && !child.signature.Parameters[0].Optional && !signature.Parameters[0].Optional
      && AreDisjoint(child.signature.Parameters[0].Type, signature.Parameters[0].Type)));
  return candidates.filter((base) => !candidates.some((other) => {
    if (base === other || !next || !sameParameterTypes(other.signature, base.signature)) return false;
    const domain = selector(other.signature), broad = selector(base.signature);
    return !!domain && MethodSelectorCovers(domain, next) && (!broad || MethodSelectorCovers(broad, domain) && !MethodSelectorCovers(domain, broad))
      && ContractClauses(other.signature[MethodContractDeclaration]!).every(ContractReadsCall);
  }));
}

// Project a publication through this key without changing the installed family.
// Reverse slots retain the proof even when the descendant function is collected.
function checkEntryChange(family: Family, side: Side, key: Key, own: EntryArm[], branch: Slot | undefined,
  joiningBranch = false, install = false): boolean {
  const inherited: EntryView[] = [];
  for (const slot of ancestorSlots(family, side, key)) for (const arm of slot.entries ?? []) {
    if (selector(arm.signature) || !inherited.some((near) => sameParameterTypes(near.signature, arm.signature))) inherited.push(arm);
  }
  const project = (arm: EntryArm, parent?: EntryView): EntryView | undefined => {
    if (parent && disjoint(arm.signature, parent.signature)) parent = undefined;
    if (arm.stated?.conditions.length && parent) {
      if (parent.effective.some((base) => !EntryContractImplied(base, arm.stated!))) return undefined;
      // A forwarding intermediate admits its own inputs outside an earlier
      // selector. A grandchild cannot narrow those by citing that selector.
      const gap = parent.coverage?.some((domain) => !MethodSelectorCovers(domain, selector(arm.signature))
        && !MethodSelectorCovers(domain, selector(parent.signature)));
      if (gap && !EntryContractImplied(UnrestrictedMethodEntry, arm.stated)) return undefined;
    }
    const effective = arm.stated || !parent ? arm.initial
      : arm.independent.length ? [...new Set([...parent.effective, ...arm.independent])] : parent.effective;
    let coverage = arm.stated ? undefined : parent?.coverage;
    const domain = parent && !arm.stated && selector(parent.signature);
    if (domain && !MethodSelectorCovers(domain, selector(arm.signature))) coverage = [domain, ...coverage ?? []];
    if (install) {
      arm.effective = effective;
      arm.coverage = coverage;
    }
    return { signature: arm.signature, effective, coverage };
  };
  if (!preservesClassEntries(own, inherited)) return false;
  const next: EntryView[] = [];
  for (const arm of own) {
    const group = inherited.length > 1 && inherited.some((base) => selector(base.signature));
    const candidates = group ? possibleCaseEntries(arm, inherited) : undefined;
    if (arm.stated && candidates?.some((base) => base.effective.some((entry) => !EntryContractImplied(entry, arm.stated!)))) return false;
    const view = project(arm, candidates ? candidates[0] : inherited.find((base) => sameParameterTypes(arm.signature, base.signature)));
    if (!view) return false;
    next.push(view);
  }
  if (joiningBranch) next.push(...inherited.filter((base) => !own.some((arm) => sameParameterTypes(arm.signature, base.signature))));
  const pending = [...branch?.children ?? []].map((slot) => ({ slot, incoming: next }));
  while (pending.length) {
    const { slot, incoming } = pending.pop()!;
    if (slot.own === null) continue;
    if (slot.entries && !preservesClassEntries(slot.entries, incoming)) return false;
    if (incoming.length > 1 && incoming.some((view) => selector(view.signature))) {
      for (const arm of slot.entries ?? []) {
        if (arm.stated && possibleCaseEntries(arm, incoming).some((base) =>
          base.effective.some((entry) => !EntryContractImplied(entry, arm.stated!)))) return false;
      }
    }
    const passing: EntryView[] = [];
    for (const parent of incoming) {
      const arm = slot.entries?.find((a) => sameParameterTypes(a.signature, parent.signature));
      if (!arm) {
        passing.push(parent);
        continue;
      }
      const view = project(arm, parent);
      if (!view) return false;
      // A stated contract is already the one this arm's descendants saw.
      if (!arm.stated) passing.push(view);
    }
    if (passing.length) for (const child of slot.children ?? []) pending.push({ slot: child, incoming: passing });
  }
  return true;
}

function* ancestorSlots(family: Family, side: Side, key: Key): Generator<Slot> {
  for (let parent = family.parent; parent; parent = parent.parent) {
    const slot = parent[side].get(key);
    if (slot?.own === null) break;
    if (slot?.own) {
      yield slot;
      if (slot.own.some(selector)) break;
    }
  }
}

/** A competing selector publishes the winner for the same application and
 * ordinary call. Keep the group available through the nearest forwarding arm. */
function linkCaseGroup(own: readonly MethodArm[], inherited: readonly MethodArm[]): boolean {
  if (!own.some((arm) => HasMethodTypeInputs(arm.signature[MethodContractDeclaration]))) return false;
  if (!inherited.some((arm) => selector(arm.signature) || arm.method && HasInheritedCaseGroup(arm.method))) return false;
  const members = inherited.flatMap((arm) => arm.method ? [arm.method] : []);
  if (members.length !== inherited.length || members.length === 1 && !HasInheritedCaseGroup(members[0])
      && own.every((arm) => sameParameterTypes(arm.signature, inherited[0].signature))) return false;
  for (const arm of own) if (arm.method) SetInheritedCaseGroup(arm.method, members);
  return true;
}

function inheritFromAbove(family: Family, side: Side, key: Key, slot: Slot): void {
  let pending = methodArms(slot);
  for (const above of ancestorSlots(family, side, key)) {
    const candidates = methodArms(above);
    if (linkCaseGroup(pending, candidates)) break;
    pending = pending.filter((own) => {
      const base = candidates.find((candidate) => sameParameterTypes(own.signature, candidate.signature));
      if (base?.method && own.method) InheritMethodContracts(own.method, base.method, !disjoint(own.signature, base.signature));
      return !base;
    });
    if (!pending.length || replacesGroup(slot.own ?? [], above.own!)) break;
  }
}

// Each nearer equal arm becomes the contract source for the next descendant.
function forwardContracts(slot: Slot, incoming: readonly MethodArm[]): MethodArm[] {
  const arms = methodArms(slot);
  if (linkCaseGroup(arms, incoming)) return arms;
  return incoming.flatMap((base): MethodArm[] => {
    const own = arms.find((arm) => sameParameterTypes(arm.signature, base.signature));
    if (!own) return replacesGroup(slot.own ?? [], [base.signature]) ? [] : [base];
    if (own.method && base.method) InheritMethodContracts(own.method, base.method, !disjoint(own.signature, base.signature));
    return [own];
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
    let arms = familyMethodArms(member);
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
    if (arms) {
      slot.entries = entryArms(arms, slot.method?.deref());
      if (!checkEntryChange(family, side, member.key, slot.entries, undefined, false, true)) return error(member.key, 'contract');
      if (family.parent) inheritFromAbove(family, side, member.key, slot);
    }
  }
  families.set(ctor, family);
  const failed = checkFormation(family);
  if (!failed) family.checkedEpoch = partialEpoch;
  return failed;
}

/** Remember the read type, with explicit receiver requirements already
 * checked. The descendant constructor is not needed by later publication. */
export function RecordMethodReplacement(ctor: Value, key: Key, supplied: TypeRecord): void {
  const family = families.get(ctor);
  if (!family) return;
  const slot = family.instance.get(key) ?? {};
  slot.own = null;
  slot.replacementRead = supplied;
  family.instance.set(key, slot);
}

function conflictsWithReplacement(family: Family, key: Key, read: TypeRecord, partialOnly = false): boolean {
  let nearer: Arms = [];
  for (const prior of ancestorSlots(family, 'instance', key)) {
    const inherited = remaining(prior.own!, nearer);
    if ((!partialOnly || prior.partial) && replacementMethodMismatch(read, { Kind: 'function', Signatures: inherited })) return true;
    nearer = nearer.concat(inherited);
  }
  return false;
}

function partialRead(ctor: object, member: MemberContract, members: readonly MemberContract[]) {
  if (member.static || (member.kind !== 'get' && member.kind !== 'set')) return undefined;
  const read = replacementRead(instanceMemberParts(members.filter((m) => !m.static && m.key === member.key)));
  if (!read || read.Kind === 'any') return undefined;
  const receiver = ctor instanceof ObjectValue && LookupClassType(ctor);
  return callableOnReceiver(read, receiver && isTypeObject(receiver) ? receiver.TypeRecord : null);
}

function checkFormation(family: Family) {
  if (family.checkedEpoch === partialEpoch) return undefined;
  if (family.parent) for (const side of ['instance', 'static'] as const) for (const [key, slot] of family[side]) {
    if (slot.replacementRead && conflictsWithReplacement(family, key, slot.replacementRead, true)) return error(key, 'contract');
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
  const updates: { key: Key, side: Side, slot: Slot, inherited: MethodArm[] }[] = [];
  if (interveningPartial) for (const side of ['instance', 'static'] as const) for (const [key, slot] of family[side]) {
    if (slot.own === null) continue;
    const parents = [...ancestorSlots(family, side, key)];
    if (!parents.some((parent) => parent.partial)) continue;
    const inherited: MethodArm[] = [];
    const added: SignatureRecord[] = [];
    for (const parent of parents) {
      for (const arm of methodArms(parent)) {
        if (!selector(arm.signature) && inherited.some((nearer) => sameParameterTypes(nearer.signature, arm.signature))) continue;
        inherited.push(arm);
        if (parent.partial) added.push(arm.signature);
      }
    }
    if (slot.children?.size && added.length) {
      const rejected = below(slot, key, remaining(added, slot.own ?? []));
      if (rejected) return rejected;
    }
    if (!checkEntryChange(family, side, key, slot.entries ?? [], slot, true)) return error(key, 'contract');
    updates.push({ key, side, slot, inherited });
  }
  family.checkedEpoch = partialEpoch;
  family.published = true;
  for (const { key, side, slot, inherited } of updates) {
    checkEntryChange(family, side, key, slot.entries ?? [], slot, true, true);
    const next = forwardContracts(slot, inherited);
    enable(slot, key);
    enableDescendants(slot, key, next);
  }
  for (const side of ['instance', 'static'] as const) for (const [key, slot] of family[side]) {
    if (slot.own || slot.replacementRead || slot.children?.size) connect(family, side, key, slot);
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
  if (!family) return undefined;
  const side = method.static ? 'static' : 'instance';
  // An already published target can expose a selector inherited from above.
  // A new own descriptor replaces that group. It cannot remove an application
  // that was callable on this target before the partial was evaluated.
  const visible = ancestorSlots(family, side, method.key).next().value?.own;
  for (const previous of visible ?? []) {
    if (selector(previous) && !method.arms?.some((arm) => coversPublishedSelector(arm, previous))) return error(method.key, 'contract');
  }
  if (!method.arms) return undefined;
  const slot = family[side].get(method.key);
  const entries = entryArms(method.arms, method.group, method.context, method.provisional);
  const conflict = above(family, side, method.key, method.arms, true) ?? below(slot, method.key, method.arms);
  if (conflict) return conflict;
  return checkEntryChange(family, side, method.key, entries, slot) ? undefined : error(method.key, 'contract');
}

/** The evaluated key and signature also cover a decorated partial method. Its
 * declaration decorator has already run and cannot replace the method body. */
export function CheckEvaluatedPartialMethods(ctor: Value, members: readonly MemberContract[], homes: readonly { home: ObjectValue, holder: ObjectValue }[]) {
  for (const member of members) {
    const read = partialRead(ctor, member, members);
    const family = families.get(ctor);
    if (family && read && conflictsWithReplacement(family, member.key, read)) return error(member.key, 'contract');
    const arms = familyMethodArms(member, true);
    if (!HasPartialFamilyComparison(ctor, member.key, member.static)) continue;
    const holder = homes.find((side) => (side.home === ctor) === !!member.static)?.holder;
    const key = typeof member.key === 'string' ? Value(member.key) : member.key;
    const failed = CheckPartialFamilyMethod(ctor, { key: member.key, static: member.static, arms, group: holder?.properties.get(key)?.Value });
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
    slot.own = familyMethodArms(member, true);
    slot.replacementRead = partialRead(ctor, member, members);
    slot.partial = true;
    if (slot.own) {
      slot.method = declaredMethod(family, ctor, member.key, member.static);
      slot.entries = entryArms(slot.own, slot.method?.deref());
      checkEntryChange(family, side, member.key, slot.entries, slot, false, true);
      inheritFromAbove(family, side, member.key, slot);
      enable(slot, member.key);
      enableDescendants(slot, member.key);
    }
    partialEpoch = {};
    if (!existed && (slot.own || slot.replacementRead) && family.published) connect(family, side, member.key, slot);
  }
}

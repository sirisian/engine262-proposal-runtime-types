import { ObjectValue, NullValue, Value } from '../value.mts';
import type { ThrowCompletion } from '../completion.mts';
import type { TypeRecord } from './records.mts';
import { IsSubtype } from './relations.mts';
import { ClassTypeOfPrototype } from './repeated-classes.mts';
import { Throw } from '#self';

type Inspect = (owner: ObjectValue, changed: ObjectValue, replacement: ObjectValue | NullValue) => ObjectValue[] | false;
type Obligation = { owner: WeakRef<ObjectValue>, links: WeakRef<ObjectValue>[] }
  & ({ target: WeakRef<ObjectValue> } | { inspect: Inspect });
type Change = { obligation: Obligation, links: ObjectValue[] };
const acquired = new WeakMap<ObjectValue, Map<ObjectValue, Obligation>>();
const dependents = new WeakMap<ObjectValue, Set<Obligation>>();
const observed = new WeakMap<ObjectValue, Obligation>();

function detach(obligation: Obligation): void {
  for (const link of obligation.links) {
    const object = link.deref();
    if (object) dependents.get(object)?.delete(obligation);
  }
  obligation.links = [];
}

// Neither a live prototype nor this finalizer may retain an admitted instance,
// including through a target prototype property that points back to it.
const finalized = new FinalizationRegistry<Obligation>(detach);

function attach(obligation: Obligation, links: readonly ObjectValue[]): void {
  detach(obligation);
  for (const object of links) {
    let entries = dependents.get(object);
    if (!entries) dependents.set(object, entries = new Set());
    entries.add(obligation);
    obligation.links.push(new WeakRef(object));
  }
}

/** A path contains exactly the objects whose outgoing prototype links are
 * consulted before reaching target. The target's own prototype is irrelevant.
 * undefined means observable/exotic evidence, null an ordinary nonmember. */
export function OrdinaryNominalPath(owner: ObjectValue, target: ObjectValue, changed?: ObjectValue,
  replacement?: ObjectValue | NullValue): ObjectValue[] | null | undefined {
  const path: ObjectValue[] = [];
  const seen = new Set<ObjectValue>();
  let object: ObjectValue | NullValue = owner;
  while (object instanceof ObjectValue) {
    if (seen.has(object)) return null;
    seen.add(object);
    if (object.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf || !('Prototype' in object)) return undefined;
    path.push(object);
    const next: ObjectValue | NullValue = object === changed ? replacement! : object.Prototype as ObjectValue | NullValue;
    if (next === target) return path;
    object = next;
  }
  return null;
}

/** Only resolved, non-generic source classes with a permanent own prototype
 * identity enter this specialization. This is not a new nominal brand. A type
 * that names a class by its declaration alone has no prototype of its own. */
export function OrdinaryNominalPrototype(type: TypeRecord): ObjectValue | undefined {
  if (type.Kind !== 'nominal' || type.Arguments.length || type.ByDeclaration) return undefined;
  const declaration = (type.Declaration as { type?: string } | undefined)?.type;
  if (declaration !== 'ClassDeclaration' && declaration !== 'ClassExpression') return undefined;
  return OrdinaryClassPrototype(type.Constructor);
}

/** Read the permanent prototype descriptor of an already evaluated class. */
export function OrdinaryClassPrototype(constructor: Value | undefined): ObjectValue | undefined {
  if (!(constructor instanceof ObjectValue) || constructor.GetOwnProperty !== ObjectValue.prototype.GetOwnProperty) return undefined;
  const prototype = constructor.properties.get(Value('prototype'));
  if (!(prototype?.Value instanceof ObjectValue) || prototype.Writable !== Value.false || prototype.Configurable !== Value.false) return undefined;
  return prototype.Value;
}

/** The prototype by which a value is an instance of a type that names its class by the declaration. */
function prototypeByDeclaration(value: Value, type: TypeRecord): ObjectValue | undefined {
  for (let at = (value as { Prototype?: Value }).Prototype; at instanceof ObjectValue; at = (at as { Prototype?: Value }).Prototype) {
    const own = ClassTypeOfPrototype(at);
    if (own && IsSubtype(own, type, [])) return at;
  }
  return undefined;
}

export function AcquireNominalPrototype(value: Value, type: TypeRecord): ThrowCompletion | undefined {
  const target = type.Kind === 'nominal' && type.ByDeclaration ? prototypeByDeclaration(value, type) : OrdinaryNominalPrototype(type);
  if (!target) return undefined;
  if (!(value instanceof ObjectValue)) return Throw.TypeError('a class boundary returned a non-Object value');
  const links = OrdinaryNominalPath(value, target);
  if (links === undefined) return undefined;
  if (links === null) return Throw.TypeError('a class boundary returned a value outside its nominal prototype contract');
  let contracts = acquired.get(value);
  if (!contracts) acquired.set(value, contracts = new Map());
  let obligation = contracts.get(target);
  if (!obligation) {
    obligation = { owner: new WeakRef(value), target: new WeakRef(target), links: [] };
    contracts.set(target, obligation);
    finalized.register(value, obligation);
  }
  attach(obligation, links);
  return undefined;
}

/** Plan without invoking GetPrototypeOf, publishing a link, or changing any
 * live dependency. All acquired exact class obligations remain conjunctive. */
export function PlanNominalPrototypeChange(object: ObjectValue, replacement: ObjectValue | NullValue): Change[] | false {
  const changes: Change[] = [];
  for (const obligation of dependents.get(object) ?? []) {
    const owner = obligation.owner.deref();
    if (!owner) {
      detach(obligation);
      continue;
    }
    let links: ObjectValue[] | null | undefined | false;
    if ('target' in obligation) {
      const target = obligation.target.deref();
      if (!target) return false;
      links = OrdinaryNominalPath(owner, target, object, replacement);
    } else links = obligation.inspect(owner, object, replacement);
    if (!links) return false;
    changes.push({ obligation, links });
  }
  return changes;
}

/** Called immediately after the ordinary link publication, with no user code
 * between planning and commit. Old links cease to constrain later mutations. */
export function CommitNominalPrototypeChange(changes: readonly Change[]): void {
  for (const { obligation, links } of changes) attach(obligation, links);
}

/** The inspector is an engine operation, never a user callback. It must not
 * capture the owner or its type/prototype graph: finalizer records outlive it. */
export function ObserveNominalPrototypeDependencies(owner: ObjectValue, links: readonly ObjectValue[], inspect: Inspect): void {
  let obligation = observed.get(owner);
  if (!obligation) {
    obligation = { owner: new WeakRef(owner), links: [], inspect };
    observed.set(owner, obligation);
    finalized.register(owner, obligation);
  }
  attach(obligation, links);
}

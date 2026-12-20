import { JSStringValue, type ObjectValue, type PropertyKeyValue, type SymbolValue } from '../value.mts';
import { CanonicalizeType } from './intern.mts';
import { keyAdmittedBy } from './literal-fit.mts';
import { SameTypeStructural } from './relations.mts';
import type { ObjectRecord, TypeRecord } from './records.mts';

type Key = string | SymbolValue;
type Domain = { keyType: TypeRecord, valueType: TypeRecord, except: ReadonlySet<Key> };

// #sec-typed-storage. An absent property has no location to stamp. Keep
// only the rules for future definitions, privately on the receiving identity.
// Exceptions belong to each admitted shape, never to the object as a whole.
const acquired = new WeakMap<ObjectValue, Domain[]>();

export function AcquireIndexDomains(object: ObjectValue, shape: ObjectRecord): void {
  const except = new Set(shape.Properties.map((property) => property.key));
  let domains = acquired.get(object);
  if (!domains) acquired.set(object, domains = []);
  for (const { Key: keyType, Value: valueType } of shape.IndexSignatures) {
    if (!domains.some((prior) => prior.except.size === except.size
        && shape.Properties.every((property) => prior.except.has(property.key))
        && SameTypeStructural(prior.keyType, keyType) && SameTypeStructural(prior.valueType, valueType))) {
      domains.push({ keyType, valueType, except });
    }
  }
}

export function HasIndexDomains(object: ObjectValue): boolean {
  return acquired.has(object);
}

// A lookup never evaluates a property, supplies presence, or grants a borrow.
// One new data location has one backing type even across separate admissions.
export function IndexDefinitionType(object: ObjectValue, property: PropertyKeyValue): TypeRecord | undefined {
  const domains = acquired.get(object);
  if (!domains) return undefined;
  const key = property instanceof JSStringValue ? property.stringValue() : property;
  const members: TypeRecord[] = [];
  for (const domain of domains) {
    if (!domain.except.has(key) && keyAdmittedBy(key, domain.keyType)) members.push(domain.valueType);
  }
  if (!members.length) return undefined;
  return members.length === 1 ? members[0] : CanonicalizeType({ Kind: 'intersection', Members: members });
}

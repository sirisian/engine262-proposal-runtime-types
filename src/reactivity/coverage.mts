// #sec-reactive-coverage. The public data profile inspects storage only.
// In particular no [[GetPrototypeOf]], iterator, getter or user conversion
// may be run by validation, publication or a coverage check.
import type { TypeRecord } from '../type-system/records.mts';
import { viewIndices } from './collector.mts';
import {
  canonicalTypeText, IsValueTypeClass, unsupportedHistoryBacking,
  isArrayExoticObject, isOrdinaryObject, isTypeObject, LookupClassType, ObjectValue, ValueAggregateOf, Value, type Descriptor,
} from '#self';

export const unsupported = Symbol('uncovered graph');

export function publicStore(object: ObjectValue) {
  const array = isArrayExoticObject(object);
  if ((!array && !isOrdinaryObject(object)) || object.internalSlotsList.some((s) => s !== 'Prototype' && s !== 'Extensible')
      || object.Get !== ObjectValue.prototype.Get || unsupportedHistoryBacking(object) || viewIndices.has(object) || 'Call' in object
      || (object as { UninitializedFields?: Map<unknown, unknown> }).UninitializedFields?.size) throw unsupported;
  let inline = !!ValueAggregateOf(object);
  const storage = object as { TypedElement?: TypeRecord, TypedExtent?: number, TypedTuple?: object };
  let type = array ? 'Array' : 'Object';
  if (storage.TypedElement) type = '[' + (storage.TypedExtent ?? '') + '].<' + canonicalTypeText(storage.TypedElement) + '>';
  if (storage.TypedTuple) type = 'Tuple';
  for (const ctor of object.ConstructedBy) {
    const t = LookupClassType(ctor);
    if (!isTypeObject(t) || t.TypeRecord.Kind !== 'nominal') throw unsupported;
    const decl = t.TypeRecord.Declaration;
    if ('ClassTail' in decl && decl.ClassTail.ClassBody?.some((item) => item.type === 'FieldDefinition' && item.protected)) throw unsupported;
    inline = IsValueTypeClass(t.TypeRecord);
    type = canonicalTypeText(t.TypeRecord);
  }
  // An aggregate image has to describe the entire value. Reference nodes
  // expose only public own storage. Never copy a private slot into an image.
  if (inline && object.PrivateElements.length) throw unsupported;
  return { array, inline, type, extensible: (object as { Extensible?: Value }).Extensible === Value.true };
}

export function attributes(desc: Descriptor, simple: boolean) {
  if (desc.Value === undefined) throw unsupported;
  const writable = desc.Writable === Value.true;
  const enumerable = desc.Enumerable === Value.true;
  const configurable = desc.Configurable === Value.true;
  if (simple && (!writable || !enumerable || !configurable || desc.Type)) throw unsupported;
  const declared = isTypeObject(desc.Type) ? canonicalTypeText(desc.Type.TypeRecord) : undefined;
  return { writable, enumerable, configurable, declared };
}

// Used by protocol transitions even when no scalar fact is installed.
export interface Coverage {
  gap(reason: string): void;
}
const observers = new WeakMap<object, Set<Coverage>>();
export function cover(object: object, observer: Coverage) {
  let set = observers.get(object);
  if (!set) {
    set = new Set();
    observers.set(object, set);
  }
  set.add(observer);
}
export function uncover(object: object, observer: Coverage) {
  const set = observers.get(object);
  set?.delete(observer);
  if (!set?.size) observers.delete(object);
}
export function loseCoverage(object: object) {
  observers.get(object)?.forEach((observer) => observer.gap('coverage'));
}

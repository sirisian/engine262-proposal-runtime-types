import { Descriptor, ObjectValue, Value } from '../value.mts';
import { Q } from '../completion.mts';
import type { ValueEvaluator } from '../evaluator.mts';
import { preferredLanes, type TypeRecord } from './records.mts';
import { ReportedLayoutOf } from './layout.mts';
import { Throw } from '#self';

const installed = new WeakMap<ObjectValue, { layout: boolean, lane: boolean }>();
const layoutKeys = ['bitLength', 'byteLength', 'alignment'] as const;
/** The members that a value typed `type` answers for its type, whatever static members a class has. */
export const TypeSurfaceNames: ReadonlySet<string> = new Set([...layoutKeys, 'hasLayout', 'isPlainData', 'family']);
/** Whether an own property of a class is the fixed layout member that its type gives it. */
export function IsLayoutProperty(target: ObjectValue, key: string): boolean {
  const facts = installed.get(target);
  return !!facts && (key === 'preferredLanes' ? facts.lane : facts.layout && (layoutKeys as readonly string[]).includes(key));
}

/** #sec-layout-properties: observable own constants, installed once layout is final. _statics_ names the fields that a class has yet to define. */
export function* InstallTypeLayoutProperties(target: ObjectValue, record: TypeRecord, statics?: ReadonlySet<string>): ValueEvaluator {
  if (installed.has(target)) return Value.undefined;
  const complete = (type: TypeRecord, seen = new Set<TypeRecord>()): boolean => {
    if (seen.has(type) || seen.size >= 256 || type.Kind === 'parameter' || type.Kind === 'deferred') return false;
    seen.add(type);
    if (type.Kind === 'array') return complete(type.Element, seen);
    if (type.Kind === 'parameterized') return complete(type.Base, seen);
    if (type.Kind === 'nominal' && type.EnumMembers === undefined && !type.LibraryName && !type.Constructor) return false;
    return true;
  };
  if (!complete(record)) return Value.undefined;
  const layout = ReportedLayoutOf(record);
  const lanes = preferredLanes(record);
  if (!layout && lanes === undefined) return Value.undefined;
  const entries: [string, number][] = [];
  if (layout) {
    for (const key of layoutKeys) entries.push([key, layout[key]]);
  }
  if (lanes !== undefined) entries.push(['preferredLanes', lanes]);
  for (const [key] of entries) {
    // Class statics cannot silently replace (or be replaced by) layout facts.
    if (target.properties.has(Value(key)) || statics?.has(key)) return Throw.TypeError('a declared property conflicts with the fixed type layout member $1', Value(key));
  }
  for (const [key, value] of entries) {
    const ok = Q(yield* target.DefineOwnProperty(Value(key), Descriptor({
      Value: Value(value),
      Writable: Value.false, Enumerable: Value.false, Configurable: Value.false,
    })));
    if (ok === Value.false) return Throw.TypeError('cannot install the fixed type layout member $1', Value(key));
  }
  installed.set(target, { layout: !!layout, lane: lanes !== undefined });
  return Value.undefined;
}

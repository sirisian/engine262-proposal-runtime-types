import type { ParameterRecord, TypeRecord } from './records.mts';
import { makePrimitive, restElementType } from './records.mts';
import { IsAssignable, SameType } from './relations.mts';
import { SequenceAssignment, type Slot } from './sequence-assignment.mts';

/** The leaf contracts of a collected reference sequence, without expanding extents. */
export function referenceRestTypes(type: TypeRecord): TypeRecord[] {
  if (type.Kind === 'array') return [type.Element];
  if (type.Kind === 'tuple') return type.Elements.flatMap((e) => e.Rest ? referenceRestTypes(e.Type) : [e.Type]);
  return [type];
}

/** Check the actual run, retaining positional correlation and nested rests. */
function matchRestRun(type: TypeRecord, start: number, count: number, admits: (index: number, type: TypeRecord) => boolean, memo: Map<TypeRecord, Map<string, readonly TypeRecord[] | null>>, shortestFirst = false): readonly TypeRecord[] | null {
  const spans = memo.get(type) ?? new Map<string, readonly TypeRecord[] | null>();
  memo.set(type, spans);
  const key = `${start}:${count}`;
  if (spans.has(key)) return spans.get(key)!;
  const result = checkRestRun(type, start, count, admits, memo, shortestFirst);
  spans.set(key, result);
  return result;
}

function checkRestRun(type: TypeRecord, start: number, count: number, admits: (index: number, type: TypeRecord) => boolean, memo: Map<TypeRecord, Map<string, readonly TypeRecord[] | null>>, shortestFirst = false): readonly TypeRecord[] | null {
  if (type.Kind === 'array' && typeof type.Extent === 'number' && type.Extent !== count) return null;
  if (type.Kind === 'tuple') {
    const slots = type.Elements.map((e) => ({ Rest: e.Rest, Optional: e.Initial !== 'none' || e.DeclaredDefault === true }));
    const counts = SequenceAssignment(slots, count,
      (i, k) => type.Elements[k].Rest || admits(start + i, type.Elements[k].Type),
      (i, n, k) => !type.Elements[k].Rest || matchRestRun(type.Elements[k].Type, start + i, n, admits, memo, shortestFirst) !== null, undefined, shortestFirst);
    if (counts === 'unmatched') return null;
    const positions: TypeRecord[] = [];
    let at = start;
    type.Elements.forEach((element, k) => {
      const taken = counts[k];
      if (element.Rest) positions.push(...matchRestRun(element.Type, at, taken, admits, memo, shortestFirst)!);
      else if (taken) positions.push(element.Type);
      at += taken;
    });
    return positions;
  }
  const element = type.Kind === 'array' ? type.Element : type;
  for (let i = start; i < start + count; i += 1) {
    if (!admits(i, element)) return null;
  }
  return Array.from({ length: count }, () => element);
}

export interface ReferenceForwarding {
  readonly entries: ReadonlySet<number>;
  readonly empty: readonly number[];
}

export type ArgumentPlacement = 'positional' | 'named';

const undefinedType = makePrimitive('undefined');

export function admitsMissingValue(p: ParameterRecord): boolean {
  return !p.Rest && !p.Optional && !p.Ref && p.Type.Kind !== 'reference'
    && IsAssignable(undefinedType, p.Type);
}

/** Keep leaf contracts for reference rests and for selected construct arguments. */
export function PlanReferenceArguments(parameters: readonly ParameterRecord[], placement: ArgumentPlacement = 'named',
  options?: { valueRestContracts?: boolean, shortestFirst?: boolean, excludeLeaf?: { index: number, type: TypeRecord } }) {
  const types = parameters.map((p) => p.Rest ? restElementType(p.Type) : p.Type);
  const contracts = parameters.flatMap((p, k) => (p.Rest && p.Ref ? referenceRestTypes(p.Type) : [types[k]])
    .map((type) => ({ type, byReference: p.Ref === true || type.Kind === 'reference' })));
  const match = (length: number, admits: (index: number, type: TypeRecord, byReference: boolean, optional?: boolean) => boolean, forwarding?: ReferenceForwarding) => {
    // Each cache belongs to one immutable admission matrix and argument list.
    const refMemo = new Map<TypeRecord, Map<string, readonly TypeRecord[] | null>>();
    const valueMemo = options?.valueRestContracts ? new Map<TypeRecord, Map<string, readonly TypeRecord[] | null>>() : refMemo;
    const memoFor = (p: ParameterRecord) => p.Ref ? refMemo : valueMemo;
    const exclude = options?.excludeLeaf;
    const admitLeaf = exclude ? (index: number, type: TypeRecord, ref: boolean, optional?: boolean) =>
      !(index === exclude.index && SameType(type, exclude.type)) && admits(index, type, ref, optional) : admits;
    const matchCollected = (p: ParameterRecord) => p.Rest && (p.Ref || options?.valueRestContracts);
    const distribute = (slots: readonly Slot[]) => SequenceAssignment(slots, length, (i, k) => {
      const p = parameters[k];
      if (forwarding?.entries.has(i) && !(p.Rest && p.Ref)) return false;
      if (matchCollected(p)) return true;
      return admitLeaf(i, types[k], p.Ref === true, !p.Rest && p.Optional);
    }, (start, count, k) => {
      const p = parameters[k];
      return !matchCollected(p) || matchRestRun(p.Type, start, count, (i, type) => admitLeaf(i, type, p.Ref === true), memoFor(p), options?.shortestFirst) !== null;
    }, forwarding ? { boundaries: forwarding.empty, admits: (k) => parameters[k].Rest && parameters[k].Ref === true } : undefined, options?.shortestFirst);
    // An ordinary positional call binds each fixed prefix slot from the next
    // actual argument. Optionality permits exhaustion, not skipping a value.
    // Named or forwarded runs and non-final rests have an explicit distribution.
    const streaming = placement === 'positional' && !forwarding?.entries.size && !forwarding?.empty.length
      && !parameters.slice(0, -1).some((p) => p.Rest);
    const ordinary = streaming && parameters.some((p) => p.Optional) ? parameters.map((p) => !p.Rest && p.Optional
      ? { ...p, Optional: false, OmitAtEnd: true } : p) : parameters;
    let counts = distribute(ordinary);
    let omittedPlain = false;
    if (counts === 'unmatched' && placement === 'positional'
        && (length < parameters.length || parameters.some((p) => p.Rest)) && parameters.some(admitsMissingValue)) {
      // Retain any ordinary distribution, including the giveback of a rest.
      // Only the retry admits a zero count for a plain trailing value slot.
      const slots = ordinary.map((p) => admitsMissingValue(p) ? { ...p, OmitAtEnd: true } : p);
      counts = distribute(slots);
      omittedPlain = true;
    }
    if (counts === 'unmatched') return null;
    const receivers: { type: TypeRecord, byReference: boolean, parameter: ParameterRecord }[] = [];
    let at = 0;
    parameters.forEach((parameter, k) => {
      const taken = counts[k];
      const positions = matchCollected(parameter)
        ? matchRestRun(parameter.Type, at, taken, (i, type) => admitLeaf(i, type, parameter.Ref === true), memoFor(parameter), options?.shortestFirst)!
        : Array.from({ length: taken }, () => types[k]);
      positions.forEach((type) => receivers.push({ type, byReference: parameter.Ref === true || type.Kind === 'reference', parameter }));
      at += taken;
    });
    return { counts, receivers, omittedPlain };
  };
  const assign = (length: number, admits: Parameters<typeof match>[1], forwarding?: ReferenceForwarding): number[] | null => match(length, admits, forwarding)?.counts ?? null;
  return { contracts, assign, match };
}

import type { ParameterRecord, TypeRecord } from './records.mts';
import { mentionsTypeParameter } from './records.mts';
import { admitsMissingValue } from './reference-rest.mts';

type Run = {
  parameter: ParameterRecord;
  argument: TypeRecord;
  min: number;
  max: number;
};

export interface RankedRun {
  narrow: Run;
  wide: Run;
  count: number;
}

interface Layout {
  runs: Run[];
  min: number;
  max: number;
  prefix: number;
  counted: boolean;
}

/** Each bound counts supplied arguments. A fixed reference array, even inside
 * a tuple, takes one run regardless of its extent. */
function describe(parameters: readonly ParameterRecord[]): Layout | undefined {
  const runs: Run[] = [];
  let counted = false;
  const add = (p: ParameterRecord, target: TypeRecord, min: number, max: number): boolean => {
    const argument = p.Ref && target.Kind !== 'reference' ? { Kind: 'reference', Target: target } as TypeRecord : target;
    if (argument.Kind === 'any' || (argument.Kind === 'reference' && argument.Target.Kind === 'any')
        || mentionsTypeParameter(argument)) return false;
    runs.push({ parameter: p, argument, min, max });
    return true;
  };
  function collect(p: ParameterRecord, type: TypeRecord): boolean {
    if (p.Ref && type.Kind === 'tuple') {
      return type.Elements.every((e) => e.Rest ? collect(p, e.Type)
        : add(p, e.Type, e.Initial !== 'none' || e.DeclaredDefault ? 0 : 1, 1));
    }
    if (type.Kind !== 'array') return false;
    if (type.Extent === 'dynamic') return add(p, type.Element, 0, Infinity);
    if (!p.Ref || typeof type.Extent !== 'number') return false;
    counted = true;
    return add(p, type.Element, type.Extent, type.Extent);
  }

  for (const p of parameters) {
    const valid = p.Rest ? collect(p, p.Type)
      : add(p, p.Type, p.Optional || p.Initial !== undefined || admitsMissingValue(p) ? 0 : 1, 1);
    if (!valid) return undefined;
  }
  const firstRest = parameters.findIndex((p) => p.Rest);
  // For an ordinary trailing rest the preceding fixed slots bind in order.
  const prefix = firstRest < 0 ? parameters.length : firstRest === parameters.length - 1 ? firstRest : 0;
  return { runs, prefix, counted, min: runs.reduce((n, r) => n + r.min, 0), max: runs.reduce((n, r) => n + r.max, 0) };
}

/** Return only placements forced by this argument count. An early/late default
 * cannot supply a second possible placement through the omission fallback. */
function forced(layout: Layout, length: number): { run: Run, count: number }[] | undefined {
  const counts: number[] = [];
  let available = length;
  for (let i = 0; i < layout.prefix; i += 1) {
    const count = Math.min(available, 1);
    if (count < layout.runs[i].min) return undefined;
    counts.push(count);
    available -= count;
  }
  const tail = layout.runs.slice(layout.prefix);
  const min = tail.reduce((n, r) => n + r.min, 0), max = tail.reduce((n, r) => n + r.max, 0);
  if (available < min || available > max) return undefined;
  if (available !== min && available !== max && tail.filter((r) => r.min !== r.max).length !== 1) return undefined;
  for (const r of tail) {
    let count = r.min;
    if (available === max) count = r.max;
    else if (r.min !== r.max) count += available - min;
    counts.push(count);
  }
  const result: { run: Run, count: number }[] = [];
  for (let i = 0; i < counts.length; i += 1) {
    const run = layout.runs[i], count = counts[i];
    if (count) result.push({ run, count });
    // A zero-width plain slot could depend on the separate exhaustion retry.
    else if (!run.parameter.Rest && !run.parameter.Optional && run.parameter.Initial === undefined) return undefined;
  }
  return result;
}

/** Compare the minimum, finite maximum and one additional supplied argument
 * for an unbounded layout. Intersect the two partitions at their boundaries.
 * The callback receives the exact multiplicity and both original receivers. */
export function hasCountedRefinement(narrow: readonly ParameterRecord[], wide: readonly ParameterRecord[],
  compare: (n: TypeRecord, w: TypeRecord) => 'equal' | 'refines' | undefined, selects: (positions: RankedRun[]) => boolean): boolean {
  const n = describe(narrow), w = describe(wide);
  if (!n || !w || !(n.counted || w.counted)) return false;
  const lengths = new Set([n.min, w.min, Number.isFinite(n.max) ? n.max : n.min + 1, Number.isFinite(w.max) ? w.max : w.min + 1]);
  for (const length of lengths) {
    const ns = forced(n, length), ws = forced(w, length);
    if (!ns || !ws) continue;
    const positions: RankedRun[] = [];
    let ni = 0, wi = 0, usedN = 0, usedW = 0, refines = false;
    while (ni < ns.length && wi < ws.length) {
      const nr = ns[ni], wr = ws[wi];
      const relation = compare(nr.run.argument, wr.run.argument);
      if (!relation) break;
      if (relation === 'refines') refines = true;
      const count = Math.min(nr.count - usedN, wr.count - usedW);
      positions.push({ narrow: nr.run, wide: wr.run, count });
      usedN += count;
      usedW += count;
      if (usedN === nr.count) {
        ni += 1;
        usedN = 0;
      }
      if (usedW === wr.count) {
        wi += 1;
        usedW = 0;
      }
    }
    if (refines && ni === ns.length && wi === ws.length && selects(positions)) return true;
  }
  return false;
}

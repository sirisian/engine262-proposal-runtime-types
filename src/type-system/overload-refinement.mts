import type { TypeRecord } from './records.mts';

export interface PositionalSlot {
  type: TypeRecord;
  omittable: boolean;
  rest: boolean;
}

type Relation = 'equal' | 'refines' | undefined;
type Link = { narrow: number, wide: number, previous?: Link };
type Context = { length: number, last?: Link, unique: boolean };

/** Keep one shortest alignment if the paired positions are determined.
 * Omitting two independent slots in either order carries the same last link. */
function shortest(a: Context | undefined, b: Context | undefined): Context | undefined {
  if (!a || (b && b.length < a.length)) return b;
  if (!b || a.length < b.length) return a;
  return a.unique && b.unique && a.last === b.last ? a : { ...a, unique: false };
}

/** Each grid position names the next formal in both signatures. Skipping an
 * omittable formal costs no argument. A matched argument advances each fixed
 * formal and leaves a rest available. Repeating two rests never shortens a
 * context, so its positive-cost self edge is needed only at the marked pair. */
function contexts(narrow: readonly PositionalSlot[], wide: readonly PositionalSlot[], relations: readonly Relation[][], reverse: boolean) {
  const paths = Array.from({ length: narrow.length + 1 }, () => Array<Context | undefined>(wide.length + 1));
  paths[reverse ? narrow.length : 0][reverse ? wide.length : 0] = { length: 0, unique: true };
  for (let row = 0; row <= narrow.length; row += 1) {
    const n = reverse ? narrow.length - row : row;
    for (let col = 0; col <= wide.length; col += 1) {
      const w = reverse ? wide.length - col : col;
      const connect = (nextN: number, nextW: number, consumes: boolean): void => {
        const source = reverse ? paths[nextN][nextW] : paths[n][w];
        if (!source) return;
        const target = reverse ? paths[n] : paths[nextN];
        const at = reverse ? w : nextW;
        const best = target[at];
        if (consumes && best && source.length + 1 > best.length) return;
        const candidate = consumes ? { length: source.length + 1, unique: source.unique,
          last: { narrow: n, wide: w, previous: source.last } } : source;
        target[at] = shortest(best, candidate);
      };
      if (narrow[n]?.omittable) connect(n + 1, w, false);
      if (wide[w]?.omittable) connect(n, w + 1, false);
      if (relations[n]?.[w] && !(narrow[n].rest && wide[w].rest)) {
        connect(narrow[n].rest ? n : n + 1, wide[w].rest ? w : w + 1, true);
      }
    }
  }
  return paths;
}

/** A strictly refining position can decide a real call with only some of
 * several rest runs occupied. Find its shortest unambiguous common contexts
 * without enumerating all subsets of optional parameters or all rest lengths. */
export function hasRefiningPositionalCall(narrow: readonly PositionalSlot[], wide: readonly PositionalSlot[],
  compare: (n: TypeRecord, w: TypeRecord) => Relation,
  selects: (n: readonly TypeRecord[], w: readonly TypeRecord[]) => boolean): boolean {
  if (!narrow.some((slot) => slot.omittable) && !wide.some((slot) => slot.omittable)) return false;
  if (!narrow.some((slot) => slot.type.Kind === 'nominal') || !wide.some((slot) => slot.type.Kind === 'nominal')) return false;
  const relations = narrow.map((n) => wide.map((w) => compare(n.type, w.type)));
  if (!relations.some((row) => row.includes('refines'))) return false;
  const prefixes = contexts(narrow, wide, relations, false);
  const suffixes = contexts(narrow, wide, relations, true);
  for (let n = 0; n < narrow.length; n += 1) {
    for (let w = 0; w < wide.length; w += 1) {
      if (relations[n][w] !== 'refines') continue;
      const prefix = prefixes[n][w], suffix = suffixes[narrow[n].rest ? n : n + 1][wide[w].rest ? w : w + 1];
      if (!prefix?.unique || !suffix?.unique) continue;
      const positions: Link[] = [];
      for (let at = prefix.last; at; at = at.previous) positions.push(at);
      positions.reverse();
      positions.push({ narrow: n, wide: w });
      for (let at = suffix.last; at; at = at.previous) positions.push(at);
      if (selects(positions.map((p) => narrow[p.narrow].type), positions.map((p) => wide[p.wide].type))) return true;
    }
  }
  return false;
}

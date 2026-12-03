import type { TypeRecord } from './records.mts';

export interface PositionalSlot {
  type: TypeRecord;
  omittable: boolean;
  rest: boolean;
}

type Relation = 'equal' | 'refines' | undefined;
type Pair = { narrow: TypeRecord, wide: TypeRecord };
type Context =
  | { kind: 'empty', length: 0 }
  | { kind: 'step', length: number, pair: Pair, previous: Context }
  | { kind: 'choice', length: number, left: Context, right: Context };
type Spend = (work: number) => boolean;

/** Formal positions with equal types can supply the same argument, including
 * an invariant reference to the same storage type. */
function typeLabels(slots: readonly PositionalSlot[], compare: (n: TypeRecord, w: TypeRecord) => Relation, spend: Spend): number[] | undefined {
  const labels = new Map<TypeRecord, number>();
  const representatives: TypeRecord[] = [];
  const result: number[] = [];
  for (const { type } of slots) {
    let label = labels.get(type);
    if (label === undefined) {
      if (!spend(representatives.length + 1)) return undefined;
      label = representatives.findIndex((other) => other.Kind === type.Kind && compare(type, other) === 'equal');
      if (label < 0) {
        label = representatives.length;
        representatives.push(type);
      }
      labels.set(type, label);
    }
    result.push(label);
  }
  return result;
}

function shortest(a: Context | undefined, b: Context): Context {
  if (!a || b.length < a.length) return b;
  if (a === b || a.length < b.length) return a;
  return { kind: 'choice', length: a.length, left: a, right: b };
}

/** Each cell retains all its shortest contexts as a shared graph. Skipping
 * an omittable position reuses its context. Consuming an argument extends
 * it by a pair of types. Repeating two rests cannot shorten a context. */
function contexts(narrow: readonly PositionalSlot[], wide: readonly PositionalSlot[], pairs: readonly (Pair | undefined)[][], reverse: boolean) {
  const extensions = new Map<Context, Map<Pair, Context>>();
  const paths = Array.from({ length: narrow.length + 1 }, () => Array<Context | undefined>(wide.length + 1));
  paths[reverse ? narrow.length : 0][reverse ? wide.length : 0] = { kind: 'empty', length: 0 };
  for (let row = 0; row <= narrow.length; row++) {
    const n = reverse ? narrow.length - row : row;
    for (let col = 0; col <= wide.length; col++) {
      const w = reverse ? wide.length - col : col;
      const connect = (nextN: number, nextW: number, pair?: Pair): void => {
        const source = reverse ? paths[nextN][nextW] : paths[n][w];
        if (!source) return;
        const target = reverse ? paths[n] : paths[nextN];
        const at = reverse ? w : nextW;
        const best = target[at];
        if (best && source.length + (pair ? 1 : 0) > best.length) return;
        let candidate = source;
        if (pair) {
          let next = extensions.get(source);
          if (!next) extensions.set(source, next = new Map());
          let step = next.get(pair);
          if (!step) {
            step = { kind: 'step', length: source.length + 1, pair, previous: source };
            next.set(pair, step);
          }
          candidate = step;
        }
        target[at] = shortest(best, candidate);
      };
      if (narrow[n]?.omittable) connect(n + 1, w);
      if (wide[w]?.omittable) connect(n, w + 1);
      const pair = pairs[n]?.[w];
      if (pair && !(narrow[n].rest && wide[w].rest)) {
        connect(narrow[n].rest ? n : n + 1, wide[w].rest ? w : w + 1, pair);
      }
    }
  }
  return paths;
}

/** Walk distinct typed lists lazily. Before consuming the next symbol, merge
 * every route offering that pair. Equal words from different formal paths
 * reach the ranker once per marked position, even across independent choices. */
function* argumentLists(start: Context, reverse: boolean, spend: Spend): Generator<Pair[] | 'limit'> {
  type Trail = { pair: Pair, previous?: Trail };
  const pending: { states: Set<Context>, trail?: Trail, remaining: number }[] = [{ states: new Set([start]), remaining: start.length }];
  while (pending.length) {
    const { states, trail, remaining } = pending.pop()!;
    if (!remaining) {
      const pairs: Pair[] = [];
      for (let at = trail; at; at = at.previous) pairs.push(at.pair);
      yield reverse ? pairs.reverse() : pairs;
      continue;
    }
    const continuations = new Map<Pair, Set<Context>>();
    for (const state of states) {
      if (!spend(1)) {
        yield 'limit';
        return;
      }
      if (state.kind === 'choice') {
        states.add(state.left);
        states.add(state.right);
      } else if (state.kind === 'step') {
        let next = continuations.get(state.pair);
        if (!next) continuations.set(state.pair, next = new Set());
        next.add(state.previous);
      }
    }
    for (const [pair, next] of continuations) {
      pending.push({ states: next, trail: { pair, previous: trail }, remaining: remaining - 1 });
    }
  }
}

/** A single pair of real, uniquely winning calls is sufficient evidence of
 * displacement. Omission choices propose arguments; only ordinary ranking
 * against the complete original signatures can establish the winners. */
export function hasRefiningPositionalCall(narrow: readonly PositionalSlot[], wide: readonly PositionalSlot[],
  compare: (n: TypeRecord, w: TypeRecord) => Relation, selects: (n: readonly TypeRecord[], w: readonly TypeRecord[]) => boolean,
  spend: Spend): boolean | 'limit' {
  if (!narrow.some((slot) => slot.omittable) && !wide.some((slot) => slot.omittable)) return false;
  if (!narrow.some((slot) => slot.type.Kind === 'nominal') || !wide.some((slot) => slot.type.Kind === 'nominal')) return false;
  const cells = (narrow.length + 1) * (wide.length + 1);
  if (!spend(cells)) return 'limit';
  const relations = narrow.map((n) => wide.map((w) => compare(n.type, w.type)));
  if (!relations.some((row) => row.includes('refines'))) return false;
  if (!spend(2 * cells)) return 'limit';
  const narrowLabels = typeLabels(narrow, compare, spend);
  if (!narrowLabels) return 'limit';
  const wideLabels = typeLabels(wide, compare, spend);
  if (!wideLabels) return 'limit';
  const symbols = new Map<number, Pair>();
  const pairs = relations.map((row, n) => row.map((relation, w) => {
    if (!relation) return undefined;
    const key = narrowLabels[n] * wide.length + wideLabels[w];
    let pair = symbols.get(key);
    if (!pair) symbols.set(key, pair = { narrow: narrow[n].type, wide: wide[w].type });
    return pair;
  }));
  const prefixes = contexts(narrow, wide, pairs, false);
  const suffixes = contexts(narrow, wide, pairs, true);
  for (let n = 0; n < narrow.length; n++) {
    for (let w = 0; w < wide.length; w++) {
      if (relations[n][w] !== 'refines') continue;
      const prefix = prefixes[n][w], suffix = suffixes[narrow[n].rest ? n : n + 1][wide[w].rest ? w : w + 1];
      if (!prefix || !suffix) continue;
      for (const before of argumentLists(prefix, false, spend)) {
        if (before === 'limit') return 'limit';
        for (const after of argumentLists(suffix, true, spend)) {
          if (after === 'limit') return 'limit';
          const length = before.length + 1 + after.length;
          if (!spend(length * (narrow.length + wide.length))) return 'limit';
          const argumentsInOrder = [...before, pairs[n][w]!, ...after];
          if (selects(argumentsInOrder.map((p) => p.narrow), argumentsInOrder.map((p) => p.wide))) return true;
        }
      }
    }
  }
  return false;
}

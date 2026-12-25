import type { ExactNumeric } from '../abstract-ops/testing-comparison.mts';
import { DecimalExponentRange, DecimalPrecision } from '../intrinsics/Decimal.mts';

/**
 * #sec-narrowing-flow: the values that the ordered tests of a clause sequence
 * leave a place, in one form for every ordered type.
 *
 * A cut lies between the values of an order, so that each value is on one side
 * of it. A constant has two, one below the values equal to it and one above
 * them, and they are the same cut where the type holds no value equal to it.
 * An interval is what lies between two cuts. `x < c`, `x <= c` and `x === c`
 * are therefore intervals in any order, whether or not a value has a next one,
 * and -0 and +0, or the members of a decimal's cohort, are one position.
 */

/** A cut of an order without next values, just below or just above a fraction. */
interface FractionCut {
  readonly num: bigint;
  readonly den: bigint;
  readonly above: boolean;
}
/**
 * A cut, written as the position or the String that it lies just below. The
 * positions of a type with next values are consecutive integers, and the next
 * String after one is itself with U+0000 appended.
 */
export type Cut = bigint | string | FractionCut;
/** What lies between two cuts, `null` being an end that the order lacks. */
export type Interval = readonly [Cut | null, Cut | null];

/** The values of a floating type: significands of _digits_ digits, over exponents from _least_ to _greatest_. */
interface FloatingFormat {
  readonly radix: 2 | 10;
  readonly digits: number;
  readonly least: number;
  readonly greatest: number;
}
const decimalFormat = (width: 32 | 64 | 128): FloatingFormat => {
  const digits = DecimalPrecision(width);
  const { min, max } = DecimalExponentRange(width);
  return { radix: 10, digits, least: min - digits + 1, greatest: max - digits + 1 };
};
const formats: Readonly<Record<string, FloatingFormat>> = {
  float16: { radix: 2, digits: 11, least: -24, greatest: 5 },
  float32: { radix: 2, digits: 24, least: -149, greatest: 104 },
  float64: { radix: 2, digits: 53, least: -1074, greatest: 971 },
  number: { radix: 2, digits: 53, least: -1074, greatest: 971 },
  float128: { radix: 2, digits: 113, least: -16494, greatest: 16271 },
  decimal32: decimalFormat(32),
  decimal64: decimalFormat(64),
  decimal128: decimalFormat(128),
};

/** The order of the values of one type (#sec-ordered-element-types). */
export interface Order {
  /** Two places have one order where these agree. */
  readonly name: string;
  readonly keys: FloatingFormat | 'integer' | 'fraction' | 'text';
  /** Every value of the order. */
  readonly whole: readonly Interval[];
  readonly nan: boolean;
  /**
   * What an ordered comparison of a value with `null` does: it reads `null`
   * as 0, it throws since the two are different numeric types, or it reads
   * the String as a Number, which its place in the order does not tell.
   */
  readonly besideNull: 'zero' | 'throws' | 'text';
}

const magnitude = (value: bigint): bigint => (value < 0n ? -value : value);
/** The number of positions that one exponent of a format has. */
const stepOf = ({ radix, digits }: FloatingFormat): bigint => BigInt(radix) ** BigInt(digits) - BigInt(radix) ** BigInt(digits - 1);
/** The position of a format's infinity. Its zero is at 0, and each value is at one more than the value before it. */
const infinityOf = (format: FloatingFormat): bigint => BigInt(format.greatest - format.least) * stepOf(format) + BigInt(format.radix) ** BigInt(format.digits);
/** The position of the greatest value of a format that is no greater than a positive fraction, and whether it is the fraction. */
const positionOf = (format: FloatingFormat, num: bigint, den: bigint): { at: bigint, exact: boolean } => {
  const radix = BigInt(format.radix);
  const full = radix ** BigInt(format.digits);
  const divided = (exponent: number): [bigint, boolean] => {
    const [n, d] = exponent < 0 ? [num * radix ** BigInt(-exponent), den] : [num, den * radix ** BigInt(exponent)];
    return [n / d, n % d === 0n];
  };
  let exponent = Math.max(format.least, num.toString(format.radix).length - den.toString(format.radix).length - format.digits);
  if (exponent > format.greatest) return { at: infinityOf(format) - 1n, exact: false };
  let [significand, exact] = divided(exponent);
  if (significand >= full) {
    exponent += 1;
    if (exponent > format.greatest) return { at: infinityOf(format) - 1n, exact: false };
    [significand, exact] = divided(exponent);
  }
  return { at: BigInt(exponent - format.least) * stepOf(format) + significand, exact };
};

/** The two cuts of a number in an order, or `null` where the order gives it none. */
export const cutsOf = (order: Order, value: ExactNumeric): readonly [Cut, Cut] | null => {
  if (value.kind !== 'finite' && value.kind !== 'infinity') return null;
  const { keys } = order;
  if (keys === 'text') return null;
  if (typeof keys === 'object') {
    const negative = value.kind === 'infinity' ? value.sign < 0 : value.n < 0n;
    const { at, exact } = value.kind === 'infinity' ? { at: infinityOf(keys), exact: true }
      : value.n === 0n ? { at: 0n, exact: true } : positionOf(keys, magnitude(value.n), value.d);
    if (negative) return [-at, exact ? -at + 1n : -at];
    return [exact ? at : at + 1n, at + 1n];
  }
  if (value.kind === 'infinity') return null;
  if (keys === 'fraction') return [{ num: value.n, den: value.d, above: false }, { num: value.n, den: value.d, above: true }];
  const quotient = value.n / value.d;
  const floor = quotient * value.d > value.n ? quotient - 1n : quotient;
  return [floor * value.d === value.n ? floor : floor + 1n, floor + 1n];
};
/** The two cuts of a String in code-unit order. */
export const cutsOfText = (text: string): readonly [Cut, Cut] => [text, `${text}\u0000`];

const orderFor = (name: string, keys: Order['keys'], besideNull: Order['besideNull'], whole: readonly Interval[], nan = false): Order => ({ name, keys, whole, nan, besideNull });
/** The order of integers between two limits, `null` being a limit that the type lacks. */
export const integerOrder = (name: string, limits: { readonly lo: bigint, readonly hi: bigint } | null, besideNull: Order['besideNull']): Order => orderFor(name, 'integer', besideNull, [limits ? [limits.lo, limits.hi + 1n] : [null, null]]);
/** The order of a floating type of this name, or `null` where there is none. */
export const floatingOrder = (type: string): Order | null => {
  const format = formats[type];
  if (!format) return null;
  const end = infinityOf(format);
  return orderFor(type, format, type === 'number' ? 'zero' : 'throws', [[-end, end + 1n]], true);
};
/** Rational numbers by value. A rational has no next one, so a gap that a type of limited width leaves between two is not seen. */
export const fractionOrder = (name: string): Order => orderFor(name, 'fraction', 'throws', [[null, null]]);
/** Strings in code-unit order. */
export const textOrder: Order = orderFor('string', 'text', 'text', [['', null]]);

const compareCuts = (a: Cut, b: Cut): number => {
  if (typeof a === 'object' && typeof b === 'object') {
    const left = a.num * b.den;
    const right = b.num * a.den;
    return left < right ? -1 : left > right ? 1 : Number(a.above) - Number(b.above);
  }
  return a < b ? -1 : a > b ? 1 : 0;
};
const compareStarts = (a: Cut | null, b: Cut | null): number => (a === null || b === null ? Number(b === null) - Number(a === null) : compareCuts(a, b));
const compareEnds = (a: Cut | null, b: Cut | null): number => (a === null || b === null ? Number(a === null) - Number(b === null) : compareCuts(a, b));

/** What several intervals hold, in order and apart from one another. */
export const uniteIntervals = (intervals: readonly Interval[]): Interval[] => {
  const united: [Cut | null, Cut | null][] = [];
  const holding = intervals.filter(([from, to]) => from === null || to === null || compareCuts(from, to) < 0);
  for (const [from, to] of holding.sort((a, b) => compareStarts(a[0], b[0]))) {
    const last = united[united.length - 1];
    if (last && (last[1] === null || from === null || compareCuts(from, last[1]) <= 0)) {
      if (compareEnds(to, last[1]) > 0) last[1] = to;
    } else {
      united.push([from, to]);
    }
  }
  return united;
};
export const intersectIntervals = (a: readonly Interval[], b: readonly Interval[]): Interval[] => uniteIntervals(a.flatMap(
  ([from, to]) => b.map(([start, end]): Interval => [compareStarts(from, start) >= 0 ? from : start, compareEnds(to, end) <= 0 ? to : end]),
));
/**
 * The integers that intervals of an integer order hold, as values of another
 * order: each of them where they are few, and otherwise what lies between the
 * first and the last. An end that the other order does not hold is left open.
 */
export const integersIn = (intervals: readonly Interval[], order: Order): Interval[] => {
  if (order.keys === 'integer') return intersectIntervals(intervals, order.whole);
  const at = (n: bigint): readonly [Cut, Cut] | null => {
    const cuts = cutsOf(order, { kind: 'finite', n, d: 1n });
    return cuts && compareCuts(cuts[0], cuts[1]) < 0 ? cuts : null;
  };
  return uniteIntervals(intervals.flatMap(([from, to]): readonly Interval[] => {
    const bounded = typeof from === 'bigint' && typeof to === 'bigint';
    const each = bounded && to - from <= 256n ? Array.from({ length: Number(to - from) }, (_, index) => at(from + BigInt(index))) : [null];
    if (each.every((cuts) => cuts !== null)) return each;
    return [[typeof from === 'bigint' ? at(from)?.[0] ?? null : null, typeof to === 'bigint' ? at(to - 1n)?.[1] ?? null : null]];
  }));
};
/** Whether an order holds every integer that intervals of an integer order do. */
export const holdsIntegers = (intervals: readonly Interval[], { keys }: Order): boolean => {
  if (typeof keys !== 'object') return keys !== 'text';
  const exact = BigInt(keys.radix) ** BigInt(keys.digits);
  return intervals.every(([from, to]) => typeof from === 'bigint' && typeof to === 'bigint' && from >= -exact && to <= exact + 1n);
};
/** The values of an order outside some intervals. */
export const outsideIntervals = (intervals: readonly Interval[]): Interval[] => {
  const outside: Interval[] = [];
  let from: Cut | null = null;
  for (const [start, end] of uniteIntervals(intervals)) {
    if (start !== null) outside.push([from, start]);
    if (end === null) return outside;
    from = end;
  }
  return [...outside, [from, null]];
};

/** What a place may hold: values of its order, and those that an order gives no position. */
export interface ValueSet {
  readonly intervals: readonly Interval[];
  readonly nan: boolean;
  readonly null: boolean;
  readonly undefined: boolean;
}
export const nothing: ValueSet = { intervals: [], nan: false, null: false, undefined: false };
export const everything: ValueSet = { intervals: [[null, null]], nan: true, null: true, undefined: true };
export const intersectSets = (a: ValueSet, b: ValueSet): ValueSet => ({
  intervals: intersectIntervals(a.intervals, b.intervals), nan: a.nan && b.nan, null: a.null && b.null, undefined: a.undefined && b.undefined,
});
export const uniteSets = (a: ValueSet, b: ValueSet): ValueSet => ({
  intervals: uniteIntervals([...a.intervals, ...b.intervals]), nan: a.nan || b.nan, null: a.null || b.null, undefined: a.undefined || b.undefined,
});
export const outsideSet = (set: ValueSet): ValueSet => ({
  intervals: outsideIntervals(set.intervals), nan: !set.nan, null: !set.null, undefined: !set.undefined,
});
export const isNothing = (set: ValueSet): boolean => set.intervals.length === 0 && !set.nan && !set.null && !set.undefined;
export const sameSets = (a: ValueSet, b: ValueSet): boolean => a.nan === b.nan && a.null === b.null && a.undefined === b.undefined
  && a.intervals.length === b.intervals.length
  && a.intervals.every(([from, to], i) => compareStarts(from, b.intervals[i][0]) === 0 && compareEnds(to, b.intervals[i][1]) === 0);

/**
 * What a test of a place leaves it: the values with which the test can succeed,
 * and those with which it can fail. A test that is read in part leaves a value
 * on both sides, so a combination of tests never drops one that it may leave.
 */
export interface TestSets {
  readonly passes: ValueSet;
  readonly fails: ValueSet;
}
/** A test that says nothing of the place. */
export const unread: TestSets = { passes: everything, fails: everything };
export const negated = ({ passes, fails }: TestSets): TestSets => ({ passes: fails, fails: passes });
export const both = (a: TestSets, b: TestSets): TestSets => ({ passes: intersectSets(a.passes, b.passes), fails: uniteSets(a.fails, b.fails) });
export const either = (a: TestSets, b: TestSets): TestSets => negated(both(negated(a), negated(b)));
/** One test where another succeeds, and a third where it fails. */
export const chosenBy = (test: TestSets, succeeding: TestSets, failing: TestSets): TestSets => ({
  passes: uniteSets(intersectSets(test.passes, succeeding.passes), intersectSets(test.fails, failing.passes)),
  fails: uniteSets(intersectSets(test.passes, succeeding.fails), intersectSets(test.fails, failing.fails)),
});
/** A test that always succeeds. */
export const satisfied: TestSets = { passes: everything, fails: nothing };

/** The values that a comparison with a constant holds for, by the two cuts of the constant. */
export const comparedIntervals = (operator: string, [below, above]: readonly [Cut, Cut]): readonly Interval[] => {
  switch (operator) {
    case '<': return [[null, below]];
    case '<=': return [[null, above]];
    case '>': return [[above, null]];
    case '>=': return [[below, null]];
    default: return uniteIntervals([[below, above]]);
  }
};

/** The cut above the least value that lies above a cut, or the cut itself where there is no least one. */
const pastLeast = (cut: Cut): Cut => (typeof cut === 'bigint' ? cut + 1n : typeof cut === 'string' ? `${cut}\u0000` : { ...cut, above: true });
/** The cut below the greatest value that lies below a cut, or the cut itself where there is no greatest one. */
const beforeGreatest = (cut: Cut): Cut => (typeof cut === 'bigint' ? cut - 1n
  : typeof cut === 'string' ? (cut.endsWith('\u0000') ? cut.slice(0, -1) : cut) : { ...cut, above: false });
/** What the values greater than some value of a set lie in. */
const aboveSome = (intervals: readonly Interval[]): Interval[] => (intervals.length === 0 ? []
  : [[intervals[0][0] === null ? null : pastLeast(intervals[0][0]), null]]);
/** What the values less than some value of a set lie in. */
const belowSome = (intervals: readonly Interval[]): Interval[] => {
  const end = intervals[intervals.length - 1]?.[1];
  return end === undefined ? [] : [[null, end === null ? null : beforeGreatest(end)]];
};

/**
 * How what one place holds stands to what another does: less, equal or greater,
 * two `null` or two `undefined` being equal, or apart, where one of the two has
 * no position to compare.
 */
export type Standing = '<' | '=' | '>' | 'apart';
export const everyStanding: readonly Standing[] = ['<', '=', '>', 'apart'];
export const mirrorStanding = (standing: Standing): Standing => (standing === '<' ? '>' : standing === '>' ? '<' : standing);
/** The standings of a first place to a third that its standings to a second and those of the second to the third allow. */
export const composeStandings = (first: readonly Standing[], second: readonly Standing[]): readonly Standing[] => (first.includes('apart') || second.includes('apart') ? everyStanding
  : everyStanding.filter((standing) => standing !== 'apart' && first.some(
    (p) => second.some((q) => (p === '=' ? standing === q : q === '=' || p === q ? standing === p : true)),
  )));

/** One of two places that are compared: its order, what it may hold, and the zero that an order may read `null` as. */
export interface Compared {
  readonly order: Order;
  readonly set: ValueSet;
  readonly zero: readonly Interval[];
}
type Held = 'value' | 'null' | 'undefined' | 'nan';
const heldBy = ({ set }: Compared): Held[] => (['value', 'null', 'undefined', 'nan'] as const).filter((held) => (held === 'value' ? set.intervals.length > 0 : set[held]));
/** The positions at which a place is compared where it holds such a value, or `null` where that has none. */
const positionsOf = ({ order, set, zero }: Compared, held: Held): readonly Interval[] | null => (held === 'value' ? set.intervals
  : held === 'null' && order.besideNull === 'zero' ? zero : null);
const standingsOf = (a: Compared, p: Held, b: Compared, q: Held): readonly Standing[] => {
  const x = positionsOf(a, p);
  const y = positionsOf(b, q);
  if (!x || !y) return [p === q && p !== 'nan' ? '=' : 'apart'];
  // Values of two orders, a Number and a BigInt, are compared and have no common positions.
  if (a.order.name !== b.order.name) return ['<', '=', '>'];
  return everyStanding.filter((standing) => intersectIntervals(x, standing === '<' ? belowSome(y) : standing === '=' ? y : standing === '>' ? aboveSome(y) : []).length > 0);
};
/** The standings that what two places may hold leaves them. */
export const standingsBetween = (a: Compared, b: Compared): Standing[] => {
  const left = new Set(heldBy(a).flatMap((p) => heldBy(b).flatMap((q) => standingsOf(a, p, b, q))));
  return everyStanding.filter((standing) => left.has(standing));
};
/** What a place may still hold beside another to which it stands in one of the standings given. */
export const keptBeside = (a: Compared, b: Compared, standings: readonly Standing[]): ValueSet => {
  const others = heldBy(b);
  const kept = (p: Held): boolean => others.some((q) => standingsOf(a, p, b, q).some((standing) => standings.includes(standing)));
  const positions = uniteIntervals(others.flatMap((q) => positionsOf(b, q) ?? []));
  const free = a.order.name !== b.order.name || (standings.includes('apart') && others.some((q) => !positionsOf(b, q)));
  const limits = uniteIntervals([...(standings.includes('<') ? belowSome(positions) : []), ...(standings.includes('=') ? positions : []),
    ...(standings.includes('>') ? aboveSome(positions) : [])]);
  return { intervals: free ? a.set.intervals : intersectIntervals(a.set.intervals, limits),
    nan: a.set.nan && kept('nan'), null: a.set.null && kept('null'), undefined: a.set.undefined && kept('undefined') };
};

/** What a comparison of two places leaves on an edge: the standings with which it is taken, and what each place may hold there. */
export interface PairEdge {
  readonly standings: readonly Standing[];
  readonly a: ValueSet;
  readonly b: ValueSet;
}
/**
 * The two edges of a comparison of two places, or of a place with itself,
 * whose standing is among those given, and whether it may throw instead. Every
 * kind of value that the one may hold is taken with every kind that the other
 * may.
 */
export const comparePlaces = (operator: string, a: Compared, b: Compared, among: readonly Standing[], itself: boolean): { passes: PairEdge, fails: PairEdge, throws: boolean } => {
  const nullish = (held: Held): boolean => held === 'null' || held === 'undefined';
  const orders = { '<': ['<'], '<=': ['<', '='], '>': ['>'], '>=': ['>', '='] }[operator];
  /** The answers of the comparison, none where it throws and both where the order does not tell. */
  const answersOf = (p: Held, q: Held, standing: Standing): readonly boolean[] => {
    if (!orders) {
      const same = p === q ? standing === '=' : operator.length === 2 && nullish(p) && nullish(q);
      return [same !== operator.startsWith('!')];
    }
    if (nullish(p) !== nullish(q) && [a, b].some(({ order }) => order.besideNull === 'throws')) return [];
    if ([p, q].some((held) => held === 'undefined' || held === 'nan')) return [false];
    return standing === 'apart' ? [true, false] : [orders.includes(standing)];
  };
  const taken: { answer: boolean, p: Held, q: Held, standing: Standing }[] = [];
  let throws = false;
  for (const p of heldBy(a)) {
    for (const q of heldBy(b)) {
      if (itself && p !== q) continue;
      for (const standing of itself ? [p === 'nan' ? 'apart' as const : '=' as const] : standingsOf(a, p, b, q)) {
        if (!among.includes(standing)) continue;
        const answers = answersOf(p, q, standing);
        throws ||= answers.length === 0;
        taken.push(...answers.map((answer) => ({ answer, p, q, standing })));
      }
    }
  }
  const edge = (answer: boolean): PairEdge => {
    const pairs = taken.filter((pair) => pair.answer === answer);
    const left = ({ set }: Compared, held: readonly Held[]): ValueSet => ({ intervals: held.includes('value') ? set.intervals : [],
      nan: held.includes('nan'), null: held.includes('null'), undefined: held.includes('undefined') });
    return { standings: everyStanding.filter((standing) => pairs.some((pair) => pair.standing === standing)),
      a: left(a, pairs.map((pair) => pair.p)), b: left(b, pairs.map((pair) => pair.q)) };
  };
  return { passes: edge(true), fails: edge(false), throws };
};

const writeCut = (cut: Cut | null): string | null => (cut === null || typeof cut === 'string' ? cut : typeof cut === 'bigint' ? String(cut) : `${cut.num}/${cut.den}${cut.above ? '+' : ''}`);
const readCut = (keys: Order['keys'], cut: string | null): Cut | null => {
  if (cut === null || keys === 'text') return cut;
  if (keys !== 'fraction') return BigInt(cut);
  const [num, den] = cut.replace('+', '').split('/');
  return { num: BigInt(num), den: BigInt(den), above: cut.endsWith('+') };
};
/** A set as the texts of its parts, so that a join of two sets is the union of their texts. */
export const writeSet = (order: Order, set: ValueSet): string[] => [
  ...set.intervals.map(([from, to]) => JSON.stringify([order.name, writeCut(from), writeCut(to)])),
  ...(['nan', 'null', 'undefined'] as const).filter((value) => set[value]).map((value) => JSON.stringify([order.name, value])),
];
/** The set that the texts of its parts write in an order, or `null` for parts of another order. */
export const readSet = (order: Order, parts: readonly string[]): ValueSet | null => {
  const intervals: Interval[] = [];
  const values = new Set<string>();
  for (const part of parts) {
    const [name, from, to] = JSON.parse(part) as [string, string | null, string | null | undefined];
    if (name !== order.name) return null;
    if (to === undefined) values.add(from!);
    else intervals.push([readCut(order.keys, from), readCut(order.keys, to)]);
  }
  return { intervals: uniteIntervals(intervals), nan: values.has('nan'), null: values.has('null'), undefined: values.has('undefined') };
};
/** The name of the order that a set was written in. */
export const orderNameOf = (part: string): string => (JSON.parse(part) as [string])[0];

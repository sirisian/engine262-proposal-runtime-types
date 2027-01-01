import type { ParseNode } from '../parser/ParseNode.mts';
import { Value, NumberValue, SymbolValue, wellKnownSymbols } from '../value.mts';
import {
  type ParameterRecord, type TypeRecord, type Known,
  anyType, neverType, substituteTypeParameters, builtinTypeRecord, libraryTypeRecord, rangeEnumRecord, makePrimitive, voidType, parameter,
} from './records.mts';
import { CanonicalizeType } from './intern.mts';
import { isFloatTypeName, isIntegerTypeName } from './numeric-signatures.mts';
import { indexTypeRecord } from './index-type.mts';
import { joinTypes } from './logical-types.mts';
import { SameType } from './relations.mts';
import { iterationInterfaceRecord } from './iteration-types.mts';
import { R } from '#self';

/**
 * `T | undefined`, the form of a lookup that may miss - with `any` absorbing.
 *
 * Built raw, the union kept its `undefined` arm whatever `T` was, and for
 * `T = any` that is the wrong type: #sec-canonicalizetype absorbs a member into
 * one it is a subtype of, every type is a subtype of `any`, and the run time
 * therefore interns `any | undefined` as `any`. Only that absorption is applied
 * here, so the written order of every other union survives into diagnostics. The checker's raw record reached
 * IsSubtype's union rule instead, where `undefined` is not a subtype of
 * `string`, so `let s: string = m.get(k)` on a `Map.<K, any>` was refused - and
 * NarrowFrom saw a type whose only non-`any` arm is `undefined`, so `m.get(k)
 * ?? []` was reported as a nullish test that "can never fail". One helper so
 * the two lookups that may miss cannot drift apart again.
 */
const orUndefined = (t: TypeRecord): TypeRecord => (t.Kind === 'any'
  ? t
  : { Kind: 'union', Members: [t, makePrimitive('undefined')] } as TypeRecord);

/**
 * The signatures of the standard library's METHODS, built for the receiver a
 * call was made on: an iterator's, a keyed collection's, a promise's.
 *
 * A method's type depends on what the receiver carries - `map` over a
 * `[].<uint8>` takes a callback of `uint8` - so it is derived from the
 * receiver's type arguments rather than written once per name, which is also
 * what keeps the checker and #table-promise-prototype-signatures, the iterator
 * tables and the collection tables from drifting apart. A method left to the
 * run time answers *null* here.
 */

/**
 * What a value contributes once AWAITED: a `Promise.<R, E>` contributes _R_,
 * and anything else contributes itself.
 *
 * `Array.fromAsync` awaits each element, so an array of promises yields an
 * array of what they resolve with. The union case matters because the design
 * writes the parameter as `Iterable.<T | Promise.<T, any>>` - a source may mix
 * bare values and promises, and both arms contribute _T_.
 */
export const awaitedElementType = (t: Known): Known => {
  if (!t) {
    return null;
  }
  if (t.Kind === 'nominal' && t.LibraryName === 'Promise') {
    const [resolved] = t.Arguments;
    return typeof resolved === 'number' || resolved === undefined ? null : resolved as Known;
  }
  if (t.Kind === 'union') {
    const members = (t as { Members?: readonly TypeRecord[] }).Members ?? [];
    const awaited = members.map((member) => awaitedElementType(member as Known));
    if (awaited.some((x) => !x)) {
      return null;
    }
    return CanonicalizeType({ Kind: 'union', Members: awaited as TypeRecord[] } as TypeRecord) as Known;
  }
  return t;
};

export type PromiseAggregateName = 'all' | 'allSettled' | 'any' | 'race';
export const isPromiseAggregate = (name: string): name is PromiseAggregateName =>
  name === 'all' || name === 'allSettled' || name === 'any' || name === 'race';

export interface PromiseContribution {
  resolved: TypeRecord;
  rejected: TypeRecord;
}

const joined = (members: readonly TypeRecord[]): TypeRecord => !members.length ? neverType
  : members.every((m) => SameType(m, members[0]!)) ? members[0]! : CanonicalizeType({ Kind: 'union', Members: members });

/** #sec-typed-standard-library-statics. The fulfillment and rejection joins
 * are independent. A bare value contributes no rejection. Only follow known
 * Promise applications. A structural thenable can settle either way. */
export function promiseContribution(type: TypeRecord, mayAssimilate: (t: TypeRecord) => boolean): PromiseContribution {
  const resolved: TypeRecord[] = [];
  const rejected: TypeRecord[] = [];
  const seen = new Set<TypeRecord>();
  const collect = (item: TypeRecord, adopted = false): void => {
    if (seen.has(item)) {
      resolved.push(anyType);
      rejected.push(anyType);
    } else if (item.Kind === 'union') {
      seen.add(item);
      for (const member of item.Members) collect(member, adopted);
      seen.delete(item);
    } else if (item.Kind === 'nominal' && item.LibraryName === 'Promise') {
      const [value, error] = item.Arguments;
      rejected.push(typeof error === 'object' ? error : anyType);
      seen.add(item);
      collect(typeof value === 'object' ? value : anyType, true);
      seen.delete(item);
    } else if (item.Kind === 'any' || mayAssimilate(item)) {
      resolved.push(anyType);
      // An unknown fulfillment of a known promise does not erase its E.
      if (!adopted) rejected.push(anyType);
    } else {
      resolved.push(item);
    }
  };
  collect(type);
  return { resolved: joined(resolved), rejected: joined(rejected) };
}

/** A tuple keeps each settled record's own pair. A single winner always
 * joins the possible values, even when the source has known positions. */
export function promiseAggregateResult(name: PromiseAggregateName, parts: readonly PromiseContribution[], positional: boolean): TypeRecord {
  const settled = name === 'allSettled';
  const slot = ({ resolved, rejected }: PromiseContribution): TypeRecord => settled
    ? iterationInterfaceRecord('PromiseSettledResult', [resolved, rejected])! : resolved;
  const errors = joined(parts.map((p) => p.rejected));
  let result: TypeRecord;
  if (name === 'race' || name === 'any') {
    result = joined(parts.map((p) => p.resolved));
  } else if (positional) {
    result = { Kind: 'tuple', Elements: parts.map((part) => ({ Type: slot(part), Rest: false, Initial: 'none' })) };
  } else {
    const element = slot({ resolved: joined(parts.map((p) => p.resolved)), rejected: errors });
    result = { Kind: 'array', Element: element, Extent: 'dynamic' };
  }
  const error = settled ? makePrimitive('undefined')
    : name === 'any' ? libraryTypeRecord('AggregateError')! : errors;
  return libraryTypeRecord('Promise', [result, error])!;
}

// #sec-overload-resolution over the numeric library's listing
// (table-numeric-library-signatures), driven statically. The listing's
// structure collapses the general algorithm: every signature takes its
// numeric parameters at ONE type and no numeric value type is assignable to
// another, so a typed argument names the only viable family, two different
// typed arguments are viable at no signature, and with no typed argument the
// contextual type (#sec-contextual-types) selects the family through the
// return filter (#sec-overloading-on-return-type). The Number signature is
// every listed function's default: resolution to it types nothing and
// records nothing, so an untyped program stays exactly as silent as before.
export const numericFamilyOf = (t: Known): (TypeRecord & { Kind: 'primitive' }) | 'bigint' | null => {
  if (!t || t.Kind !== 'primitive') {
    return null;
  }
  if (isIntegerTypeName(t.Name) || isFloatTypeName(t.Name) || t.Name === 'number') {
    return t;
  }
  return t.Name === 'bigint' ? 'bigint' : null;
};

/** The names #sec-ranges gives a range value; each carries its element first. */
export const isRangeFamilyName = (name: string | undefined): boolean => name === 'Range'
  || name === 'RangeFrom' || name === 'RangeTo' || name === 'RangeFull' || name === 'RangeBounds';

/**
 * A bound argument's ordinal - `Bound.Closed` is 0 and `Bound.Open` is 1 -
 * whether it reached the record as the ordinal itself or as a literal record
 * carrying it, or null where the argument names no bound at all.
 */
export const boundOrdinalOf = (arg: TypeRecord | number | undefined): number | null => {
  if (typeof arg === 'number') {
    return arg;
  }
  const t = arg as { Kind?: string, Value?: unknown } | undefined;
  if (t?.Kind === 'literal' && t.Value instanceof NumberValue) {
    return R(t.Value);
  }
  return null;
};

/** The declared endpoint domain, without inspecting or evaluating endpoints. */
const rangeElementType = (receiver: Known): Known => {
  if (receiver?.Kind !== 'nominal' || !isRangeFamilyName(receiver.LibraryName)) return null;
  const element = receiver.Arguments[0];
  return element !== undefined && typeof element !== 'number' ? element : anyType;
};

/** A static upper bound on NumericRangeItemDomain, without reading endpoints.
 * Literal endpoint sets are not item sets: 1..=3 also yields 2. An unknown
 * alternative cannot be discarded merely because another arm is numeric.
 */
export const rangeIteratorItemType = (domain: TypeRecord, endpointView = false): TypeRecord => {
  const memo = new Map<TypeRecord, Map<boolean, TypeRecord>>();
  const contribute = (type: TypeRecord, fallback: boolean): TypeRecord => {
    const entries = memo.get(type) ?? new Map<boolean, TypeRecord>();
    if (entries.has(fallback)) return entries.get(fallback)!;
    memo.set(type, entries);
    entries.set(fallback, anyType);
    let base = type;
    const seen = new Set<TypeRecord>();
    while (base.Kind === 'parameterized' && !seen.has(base)) {
      seen.add(base);
      base = base.Base;
    }
    let result = anyType;
    if (base.Kind === 'primitive' && ['number', 'bigint', 'int', 'uint', 'float16', 'float32', 'float64'].includes(base.Name)) {
      // A Number endpoint is not a typed-number carrier. An endpoint-only
      // view may hide a union/erased stored domain, whose fallback yields
      // ordinary Number even when the endpoints carry Number metadata.
      result = fallback && base.Name === 'number' ? makePrimitive('number') : type;
    } else if (type.Kind === 'literal') {
      result = contribute(type.Base, true);
    } else if (type.Kind === 'union' && type.Members.length) {
      result = type.Members.map((arm) => contribute(arm, true)).reduce(joinTypes);
    }
    entries.set(fallback, result);
    return result;
  };
  return contribute(domain, endpointView);
};

/** The internal helper carrier needs a real structural receiving contract;
 * IteratorHelper is not a global constructor. Keep exhaustion undefined on
 * both next and the self-iteration protocol, independently of public defaults.
 */
export const iteratorHelperType = (element: TypeRecord): TypeRecord => {
  const args = [element, makePrimitive('undefined'), anyType];
  const iterator = iterationInterfaceRecord('Iterator', args)! as Extract<TypeRecord, { Kind: 'object' }>;
  return {
    ...libraryTypeRecord('IteratorHelper', args)! as Extract<TypeRecord, { Kind: 'nominal' }>,
    Structure: { ...iterator, Properties: [...iterator.Properties, {
      key: wellKnownSymbols.iterator, optional: false, readonly: true,
      type: { Kind: 'function', Signatures: [{ Parameters: [], Return: iterator }] },
    }] },
  };
};

/** Normal built-in interval results. Runtime domain validation is independent
 * of this judgment; neither shape nor a common numeric carrier is guessed.
 * Unknown alternatives poison a union contribution, as at other consumers.
 */
export const rangeArithmeticResultType = (operator: string, left: Known, right?: Known): Known => {
  if (right === undefined ? operator !== '-' : !['+', '-', '*', '/'].includes(operator)) return null;
  const memo = new Map<Known, Map<Known | undefined, Known>>();
  const contribute = (a: Known, b?: Known): Known => {
    const prior = memo.get(a);
    if (prior?.has(b)) return prior.get(b)!;
    const entries = prior ?? new Map<Known | undefined, Known>();
    memo.set(a, entries);
    // A cyclic/open alternative supplies no independent normal-result proof.
    entries.set(b, null);
    let result: Known = null;
    if (a?.Kind === 'union' || b?.Kind === 'union') {
      const results = a?.Kind === 'union' ? a.Members.map((arm) => contribute(arm, b))
        : (b as Extract<TypeRecord, { Kind: 'union' }>).Members.map((arm) => contribute(a, arm));
      if (results.length && results.every((type) => type !== null)) {
        result = CanonicalizeType({ Kind: 'union', Members: results as TypeRecord[] });
      }
    } else {
      const leftElement = rangeElementType(a);
      const rightElement = b === undefined ? leftElement : rangeElementType(b);
      if (leftElement && rightElement) {
        // An erased range contributes no competing domain. A normal binary
        // result must inhabit the other's domain; NumericRangeDomain still
        // checks every contribution before any empty/full shortcut.
        const element = leftElement.Kind === 'any' ? rightElement
          : rightElement.Kind === 'any' || SameType(leftElement, rightElement) ? leftElement : null;
        if (element) result = libraryTypeRecord('RangeBounds', [element]);
      }
    }
    entries.set(b, result);
    return result;
  };
  return contribute(left, right);
};

/** Intersection selects existing endpoints from either operand. An erased
 * full shape has no endpoints and is neutral; another erased view is not.
 * An unknown argument keeps the known range-result shape with an any domain.
 * This query is independent of contextual generic argument inference.
 */
export const rangeIntersectionResultType = (receiver: TypeRecord, other: Known): TypeRecord => {
  const memo = new Map<TypeRecord, TypeRecord>();
  const domain = (type: Known): TypeRecord => {
    if (!type) return anyType;
    if (memo.has(type)) return memo.get(type)!;
    memo.set(type, anyType);
    let result: TypeRecord;
    if (type.Kind === 'union') {
      result = type.Members.length ? type.Members.map(domain).reduce(joinTypes) : anyType;
    } else {
      const left = rangeElementType(receiver)!;
      const right = rangeElementType(type) ?? anyType;
      result = receiver.Kind === 'nominal' && receiver.LibraryName === 'RangeFull' && left.Kind === 'any' ? right
        : type.Kind === 'nominal' && type.LibraryName === 'RangeFull' && right.Kind === 'any' ? left
          : joinTypes(left, right);
    }
    memo.set(type, result);
    return result;
  };
  return libraryTypeRecord('RangeBounds', [domain(other)])!;
};

/** The property and range-returning method surface of built-in ranges. This describes normal getter results,
 * not a new structural conversion or authority to bypass runtime boundaries.
 * It is shared by dot/computed reads and object-pattern contributions.
 */
export const rangePropertyType = (receiver: Known, key: string | SymbolValue): Known => {
  if (receiver?.Kind !== 'nominal' || !isRangeFamilyName(receiver.LibraryName)) return null;
  const name = receiver.LibraryName;
  const args = receiver.Arguments;
  const element = args[0] !== undefined && typeof args[0] !== 'number' ? args[0] : anyType;
  const absent = makePrimitive('undefined');
  const start = name === 'Range' || name === 'RangeFrom';
  const end = name === 'Range' || name === 'RangeTo';
  const view = name === 'RangeBounds';
  const bound = rangeEnumRecord('Bound')!;
  const interval = rangeEnumRecord('Interval')!;
  const literal = (ordinal: number, base: TypeRecord): TypeRecord => ({ Kind: 'literal', Value: Value(ordinal), Base: base });
  switch (key) {
    case 'start': return view ? orUndefined(element) : start ? element : absent;
    case 'end': return view ? orUndefined(element) : end ? element : absent;
    case 'startBound':
    case 'endBound': {
      if (view) return orUndefined(bound);
      if (key === 'startBound' ? !start : !end) return absent;
      const ordinal = boundOrdinalOf(args[name === 'Range' && key === 'endBound' ? 2 : 1]);
      return ordinal === 0 || ordinal === 1 ? literal(ordinal, bound) : bound;
    }
    case 'interval': {
      if (view) return orUndefined(interval);
      if (name !== 'Range') return absent;
      const low = boundOrdinalOf(args[1]);
      const high = boundOrdinalOf(args[2]);
      return (low === 0 || low === 1) && (high === 0 || high === 1) ? literal(low * 2 + high, interval) : interval;
    }
    case 'contains': return {
      Kind: 'function',
      Signatures: [{ Parameters: [parameter(anyType, { Name: 'value', Optional: true })],
        Return: makePrimitive('boolean'), Untyped: false }],
    } as unknown as Known;
    case 'intersect': {
      // A synthetic binder must not capture a free receiver parameter with
      // the same spelling when this method view crosses a generic return.
      let otherName = 'U';
      while (!SameType(element, substituteTypeParameters(element, new Map([[otherName, neverType]]))!)) otherName += '_';
      const declaration = { type: 'TypeParameter', BindingIdentifier: { name: otherName } } as ParseNode.TypeParameter;
      const other: TypeRecord = { Kind: 'parameter', Name: otherName };
      return {
        Kind: 'function', Signatures: [{
          RangeIntersectionReceiver: receiver,
          TypeParameters: [{ Name: otherName, Kind: 'type', Variadic: false, Variance: 'invariant', Arity: 0,
            ConstraintNode: null, DefaultNode: null, Declaration: declaration, Parameter: other }],
          Parameters: [parameter(libraryTypeRecord('RangeBounds', [other])!, { Name: 'other' })],
          Return: libraryTypeRecord('RangeBounds', [name === 'RangeFull' && element.Kind === 'any' ? other : joinTypes(element, other)]), Untyped: false,
        }],
      } as unknown as Known;
    }
    case 'isEmpty':
    case 'isFull': return makePrimitive('boolean');
    case 'length': return makePrimitive('bigint');
    case 'map':
    case 'filter':
    case 'flatMap':
    case 'reduce':
    case 'toArray':
    case 'forEach':
    case 'some':
    case 'every':
    case 'find': {
      // Forwarded helpers consume the cursor's item domain, which
      // need not be the range's endpoint domain. Reuse the iterator contract
      // without making a claim about either replaceable method's identity.
      const signature = iteratorMethodSignature(key, rangeIteratorItemType(element, view));
      if (signature?.Kind !== 'function') return null;
      return { ...signature, Signatures: signature.Signatures.map((s) => ({ ...s,
        Parameters: s.Parameters.map((p, i) => ({ ...p, Name: i === 0 ? 'callback' : p.Name })),
      })) };
    }
    case wellKnownSymbols.iterator:
    case 'step':
    case 'reverse': return {
      Kind: 'function',
      Signatures: [{ Parameters: key === 'step' ? [parameter(anyType, { Name: 'by', Optional: true })] : [],
        Return: iteratorHelperType(rangeIteratorItemType(element, view)), Untyped: false }],
    } as unknown as Known;
    // Parameters retain their runtime numeric validation. This return view
    // neither coerces counts/factors nor claims every domain can complete.
    case 'scale':
    case 'take':
    case 'drop': return {
      Kind: 'function',
      Signatures: [{ Parameters: [parameter(anyType, { Name: key === 'scale' ? 'factor' : 'count' })],
        Return: libraryTypeRecord('RangeBounds', [element])!, Untyped: false }],
    } as unknown as Known;
    default: return null;
  }
};

/**
 * #sec-span-type: `Span.<T>` is a library nominal, so a receiver is
 * recognised by its LibraryName. A window has the READ surface of an array
 * and none of the operations that change a length or describe an allocation,
 * because it owns no allocation and its length is fixed.
 */
/** `Span` and `ReadonlySpan`: the two window types (#sec-span-type, #sec-readonly-span-type). */
export const WINDOW_LIBRARY_NAMES: ReadonlySet<string> = new Set(['Span', 'ReadonlySpan']);

/** Whether a receiver is the read-only window. */
export const isReadonlySpanReceiver = (r: TypeRecord | null): boolean => !!r && r.Kind === 'nominal'
  && (r as { LibraryName?: string }).LibraryName === 'ReadonlySpan';

export const spanElementOfReceiver = (r: TypeRecord | null): TypeRecord | null => {
  if (!r || r.Kind !== 'nominal' || !WINDOW_LIBRARY_NAMES.has((r as { LibraryName?: string }).LibraryName ?? '')) {
    return null;
  }
  const args = (r as { Arguments?: readonly TypeRecord[] }).Arguments;
  return args && args.length > 0 ? args[0] : { Kind: 'any' as const };
};

/** The stated length of a `Span.<T, N>` receiver, or ~undefined~ if unstated. */
export const spanExtentOfReceiver = (r: TypeRecord | null): number | undefined => {
  if (!r || r.Kind !== 'nominal' || !WINDOW_LIBRARY_NAMES.has((r as { LibraryName?: string }).LibraryName ?? '')) {
    return undefined;
  }
  const args = (r as { Arguments?: readonly (TypeRecord | number)[] }).Arguments;
  const second = args && args.length > 1 ? args[1] : undefined;
  return typeof second === 'number' ? second : undefined;
};

/**
 * The iterator helper methods, on a receiver that iterates.
 *
 * #sec-iteration-types. These live on the `Iterator` class at run time, and
 * are reached here from whatever the receiver's type is - a `Generator`, an
 * `Iterator`, or anything else the declared-implements table says iterates -
 * because the receiver's static type is the protocol rather than the class
 * (a hand-written iterator has to satisfy the annotation too).
 *
 * `map` is the method that CHANGES the element type, so its callback's return
 * is what every downstream step infers from; `toArray` is the one that leaves
 * the family. The rest keep the element and follow those two.
 */
export const iteratorMethodSignature = (name: string, element: TypeRecord, synchronous = true): Known => {
  const boolType = makePrimitive('boolean');
  const index = indexTypeRecord();
  const anyT = { Kind: 'any' as const } as TypeRecord;
  const fn = (params: TypeRecord[], Return: TypeRecord, names?: readonly string[]) => ({
    Kind: 'function',
    Signatures: [{ Parameters: params.map((t, i) => parameter(t, { Name: names?.[i] ?? `a${i}` })), Return, Untyped: false }],
  } as unknown as Known);
  // (value, index) => U, the shape every helper callback takes.
  const cb = (ret: TypeRecord) => fn([element, index], ret);
  // The carrier, not the interface: a chain's next step needs a receiver
  // carrying its element type, and an interface record carries members rather
  // than arguments. `IteratorHelper` is a library name users do not write, so
  // `Iterator.<T>` stays the interface a hand-written iterator satisfies.
  const iteratorOf = (t: TypeRecord) => libraryTypeRecord('IteratorHelper', [t, voidType, voidType])!;
  switch (name) {
    case 'map': {
      // A fresh mapper first adopts the established input positions; ordinary
      // callback-result inference then binds U. Avoid capturing a free U in I.
      let resultName = 'U';
      while (!SameType(element, substituteTypeParameters(element, new Map([[resultName, neverType]]))!)) resultName += '_';
      // The internal name avoids capture; the public type-argument label is U.
      const declaration = { type: 'TypeParameter', BindingIdentifier: { name: 'U' } } as ParseNode.TypeParameter;
      const result: TypeRecord = { Kind: 'parameter', Name: resultName };
      return { Kind: 'function', Signatures: [{
        TypeParameters: [{ Name: resultName, Kind: 'type', Variadic: false, Variance: 'invariant', Arity: 0,
          ConstraintNode: null, DefaultNode: null, Declaration: declaration, Parameter: result }],
        Parameters: [parameter(cb(result) as TypeRecord, { Name: 'callback' })], Return: iteratorHelperType(result),
      }] };
    }
    case 'flatMap': return { Kind: 'function', Signatures: [{
      Parameters: [parameter(cb(anyT) as TypeRecord, { Name: 'callback' })],
      Return: iteratorHelperType(anyT), IteratorFlattening: true,
    }] };
    case 'filter': return fn([cb(boolType) as TypeRecord], iteratorHelperType(element), ['callback']);
    case 'take':
    case 'drop': return fn([index], iteratorOf(element), ['count']);
    case 'toArray': return fn([], { Kind: 'array', Element: element, Extent: 'dynamic' } as unknown as TypeRecord);
    case 'forEach': return fn([cb(voidType) as TypeRecord], voidType, ['callback']);
    case 'some':
    case 'every': return fn([cb(boolType) as TypeRecord], boolType, ['callback']);
    // `undefined`, NOT ~void~. `Iterator.prototype.find` answers *undefined*
    // where nothing matches, so the type that names that answer is the
    // `undefined` type - "the type of its one value" - while ~void~ is "the
    // type with no values" (#sec-void-type) and names no answer at all.
    // `collectionMethodSignature`'s `get` below already spells it this way, and
    // the file's own note calls that `undefined` load-bearing; a `T | void` here
    // let `let x: uint8 = it.find(p)` through, where the same mistake through
    // `Map.prototype.get` is refused.
    case 'find': return fn([cb(boolType) as TypeRecord], orUndefined(element), ['callback']);
    case 'reduce': return { Kind: 'function', Signatures: [{
      Parameters: [parameter(fn([anyT, element, index], anyT) as TypeRecord, { Name: 'callback' }),
        parameter(anyT, { Name: 'initial', Optional: true })],
      Return: anyT, ...(synchronous ? { IteratorReduction: true as const } : {}),
    }] };
    default: return null;
  }
};

/**
 * A method of a typed COLLECTION takes its key and value positions at the
 * declared types, which sec-array-defaults-and-stores states beside the
 * array's element positions and which the run time enforces. The checker
 * knowing them is what turns `s.add(300)` on a `Set.<uint8>` from a run-time
 * RangeError into the Early Error a statically determinable mistake
 * deserves - the same step the array methods took, and the reason a
 * collection's methods were the array methods' one remaining asymmetry.
 *
 * The signatures are the DESIGN's own, written out in the weak-reference
 * section of the README rather than invented here: `add(value: T): Set.<T>`,
 * `has(value: T): boolean`, `delete(value: T): boolean`, and for the keyed
 * form `get(key: K): V | undefined`, `set(key: K, value: V): Map.<K, V>`.
 * The `undefined` in `get`'s return is the design's and is load-bearing: a
 * lookup that finds nothing answers *undefined*, so `let x: uint8 = m.get(k)`
 * is a mistake the types can see.
 */
export const collectionMethodSignature = (library: string, name: string, args: readonly (TypeRecord | number)[], receiver: TypeRecord): Known => {
  const boolType = makePrimitive('boolean');
  const anyType = { Kind: 'any' as const };
  const shapes = (types: readonly TypeRecord[], optionalFrom: number): ParameterRecord[] => types.map((t, i) => parameter(t, { Optional: i >= optionalFrom }));
  const arg = (i: number): TypeRecord => {
    const a = args[i];
    return a === undefined || typeof a === 'number' ? anyType as TypeRecord : a;
  };
  const sig = (Parameters: TypeRecord[], Return: TypeRecord, optionalFrom = Parameters.length) => ({
    Kind: 'function',
    Signatures: [{ Parameters: shapes(Parameters, optionalFrom), Return, Untyped: false }],
  } as unknown as Known);
  /**
   * A pair as a TUPLE record, which is what `entries` yields and what a
   * `for`-`of` over a `Map` destructures.
   *
   * Built the same way `BUILTIN_IMPLEMENTS` builds `Map`'s `Iterable`
   * argument, and for the reason recorded there: a tuple's Elements are
   * TupleElementRecords rather than bare types, and writing them as bare types
   * produces a record nothing matches - which is how `Map` was once silently
   * not iterable while `Set` was. Two copies of one shape is how that recurs,
   * so if a third site needs it, hoist it.
   */
  const pairOf = (a: TypeRecord, b: TypeRecord) => ({
    Kind: 'tuple',
    Elements: [a, b].map((t) => ({ Type: t, Rest: false, Initial: 'none' })),
  } as unknown as TypeRecord);
  /**
   * What `keys`, `values` and `entries` return.
   *
   * `IteratorHelper` is the CARRIER, not the interface, and the choice is
   * forced rather than preferred. The design and the specification say these
   * return `Iterator.<T>`, and they should: `sec-iteration-types` rules out
   * per-collection iterator types by name, so there is no `MapIterator` to
   * name. But in this checker `Iterator.<T>` is a structural OBJECT record
   * carrying members, with no [[Arguments]] to read - so a chain starting from
   * one loses its element type at the first step, and `m.values().map(f)`
   * would be untyped. The carrier is a nominal that keeps the element, and it
   * is DECLARED to implement `Iterator.<T>`, `IterableIterator.<T>` and
   * `Iterable.<T>` through `BUILTIN_IMPLEMENTS`, so a value of it goes
   * everywhere the interface goes.
   *
   * The two statements agree rather than conflict: the specification names the
   * interface a caller may rely on, and the checker returns a record that
   * satisfies it and can also carry a chain. It is the same choice
   * `iteratorMethodSignature` already makes for the helpers themselves.
   */
  const iteratorOf = (t: TypeRecord) => libraryTypeRecord('IteratorHelper', [t, voidType, voidType])!;
  /**
   * `Set.<any>`, the top of the set family: the bound the set operations take
   * their `other` operand at. Built from the receiver's own Declaration so it
   * is the same nominal, not a look-alike.
   */
  const setOfAny = { ...(receiver as object), Arguments: [{ Kind: 'any' }] } as unknown as TypeRecord;
  /** #sec-keyed-collections: forEach supplies all three callback arguments. */
  const forEachCallback = (first: TypeRecord, second: TypeRecord) => ({
    Kind: 'function',
    Signatures: [{
      Parameters: [first, second, receiver].map((t, i) => parameter(t, { Name: `a${i}` })),
      Return: voidType,
      Untyped: false,
    }],
  } as unknown as TypeRecord);
  if (library === 'Set' || library === 'WeakSet') {
    const element = arg(0);
    switch (name) {
      case 'add': return sig([element], receiver);
      case 'has':
      case 'delete': return sig([element], boolType);
      // The design's set operations. `intersection` and `difference` draw
      // ONLY from `this`, so the result keeps the receiver's element type
      // whatever the other side holds - which is why they can be written
      // here while `union` and `symmetricDifference` cannot.
      //
      // The `other` parameter is bound at `Set.<any>`, the COLLECTION FAMILY
      // TOP. The design writes `union<U: type>(other: Set.<U>)`, and this is the
      // spelling of "a Set of some element type" - the thing the checker
      // previously had no way to say, so the parameter was left ~any~ and
      // `a.union(1)` type-checked.
      //
      // `Set.<any>` is admissible as the top for the reason `[].<any>` is:
      // a store is checked against the receiver's own declared types at run
      // time, so writing through the wider view is refused whatever the
      // static type permitted. Invariance is untouched for every other
      // argument.
      //
      // The RESULT type of `union` and `symmetricDifference` is not decided
      // here - it depends on the ARGUMENT's type, which a signature written
      // at the member access cannot express, so it is computed at the call
      // site. That handler predates this work; only the bound is new.
      case 'intersection':
      case 'difference': return sig([setOfAny], receiver);
      case 'isSubsetOf':
      case 'isSupersetOf':
      case 'isDisjointFrom': return sig([setOfAny], boolType);
      case 'union':
      case 'symmetricDifference': return sig([setOfAny], receiver);
      default: break;
    }
    // The members a Set has and a WeakSet does not. Guarded rather than
    // written into the switch above so that a WeakSet reaches the
    // not-declared-by refusal instead of quietly acquiring an iteration
    // surface it has no way to implement - a weak collection cannot be
    // enumerated, which is the point of it.
    if (library === 'WeakSet') {
      return null;
    }
    switch (name) {
      case 'clear': return sig([], voidType);
      // On a Set `keys` IS `values` - the same function object, not merely
      // the same behaviour - so the two share a signature.
      case 'keys':
      case 'values': return sig([], iteratorOf(element));
      // A Set's `entries` yields [v, v], which is odd and is what the
      // language does; typing it as the pair it actually yields is what lets
      // a destructuring `for (const [a, b] of s)` check.
      case 'entries': return sig([], iteratorOf(pairOf(element, element)));
      case 'forEach': return sig([forEachCallback(element, element), anyType as TypeRecord], voidType, 1);
      default: return null;
    }
  }
  const key = arg(0);
  const value = arg(1);
  switch (name) {
    // The design writes the lookup as `V | undefined`, and a union is how the
    // checker says it: a `Map.<K, V>` that does not hold the key answers
    // *undefined*, so a binding of type V is not what a lookup produces.
    case 'get': return sig([key], orUndefined(value));
    case 'set': return sig([key, value], receiver);
    case 'has':
    case 'delete': return sig([key], boolType);
    // `getOrInsert` postdates the design's listing, so its return is read off
    // its own semantics rather than quoted: it answers the value it found or
    // the one it inserted, and never *undefined*.
    case 'getOrInsert': return sig([key, value], value);
    // #sec-keyed-collections: the computed value has the insertion type V.
    case 'getOrInsertComputed': return sig([key, ({
      Kind: 'function',
      Signatures: [{ Parameters: [parameter(key, { Name: 'key' })], Return: value, Untyped: false }],
    } as unknown as TypeRecord)], value);
    default: break;
  }
  if (library === 'WeakMap') {
    return null;
  }
  // README, "Weak References": `register(target: object | symbol, heldValue:
  // T, unregisterToken?: object | symbol): void` and `unregister(token:
  // object | symbol): boolean`. The HELD value is the type argument and is
  // unconstrained; the TARGET and the token must be weakly referenceable, and
  // a literal or value-typed argument is refused here rather than at run
  // time, so `register("s", 1)` is an Early Error and not the run time's
  // TypeError.
  if (library === 'FinalizationRegistry') {
    const weaklyHeld = joinTypes(makePrimitive('object') as TypeRecord, makePrimitive('symbol') as TypeRecord) as TypeRecord;
    const held = arg(0);
    switch (name) {
      case 'register': return sig([weaklyHeld, held, weaklyHeld], voidType, 2);
      case 'unregister': return sig([weaklyHeld], boolType);
      default: return null;
    }
  }
  switch (name) {
    case 'clear': return sig([], voidType);
    case 'keys': return sig([], iteratorOf(key));
    case 'values': return sig([], iteratorOf(value));
    case 'entries': return sig([], iteratorOf(pairOf(key, value)));
    // (value, key, map) - the value FIRST, which is the order the language
    // chose and the order a reader gets wrong. Typing it is most of the value
    // of typing `forEach` at all.
    case 'forEach': return sig([forEachCallback(value, key), anyType as TypeRecord], voidType, 1);
    default: return null;
  }
};

/**
 * `then`, `catch` and `finally` on a `Promise.<R, E>`.
 *
 * #table-promise-prototype-signatures. A handler's parameter is the type the
 * receiver carries, and those positions are the only ones either type is
 * read from, so `p.then((v) => { let s: string = v; })` on a `Promise.<uint8,
 * Error>` is refused as the same shape on an array is.
 *
 * Every result rejects with `any`: a handler is a function, anything may
 * throw, and "the reject type is never inferred". So a handled rejection does
 * NOT narrow - a `never` there would claim a promise cannot reject when a
 * throwing handler makes it reject - and `finally` widens for the same reason.
 * `then` and `catch` answer alike because `p.then(f, g)` and
 * `p.then(f).catch(g)` differ only in spelling.
 */
export const promiseMethodSignature = (name: string, resolution: TypeRecord, rejection: TypeRecord): Known => {
  const anyType = { Kind: 'any' as const } as TypeRecord;
  const shapes = (types: readonly TypeRecord[], optionalFrom: number): ParameterRecord[] => types.map((t, i) => parameter(t, { Optional: i >= optionalFrom }));
  const handler = (takes: TypeRecord): TypeRecord => ({
    Kind: 'function',
    Signatures: [{ Parameters: [parameter(takes)], Return: anyType, Untyped: false }],
  } as unknown as TypeRecord);
  const promiseOf = (r: TypeRecord): TypeRecord => (libraryTypeRecord('Promise', [r, anyType]) ?? anyType) as TypeRecord;
  // The handlers' RETURN types are independent, and neither is known from the
  // receiver, so the result resolves with `any` rather than with a union this
  // arm cannot compute. Naming a narrower type here would be a claim the
  // signature cannot support - the same error `Promise.resolve`'s pinned `any`
  // rejection was, one position over.
  switch (name) {
    case 'then':
      return { Kind: 'function', Signatures: [{ Parameters: shapes([handler(resolution), handler(rejection)], 0), Return: promiseOf(anyType), Untyped: false }] } as unknown as Known;
    case 'catch':
      return { Kind: 'function', Signatures: [{ Parameters: shapes([handler(rejection)], 0), Return: promiseOf(anyType), Untyped: false }] } as unknown as Known;
    case 'finally':
      return { Kind: 'function', Signatures: [{ Parameters: shapes([{ Kind: 'function', Signatures: [{ Parameters: [], Return: anyType, Untyped: false }] } as unknown as TypeRecord], 0), Return: promiseOf(resolution), Untyped: false }] } as unknown as Known;
    default:
      return null;
  }
};

/**
 * A LIBRARY constructor's declared parameters, at the type arguments a
 * construction wrote - or null where the constructor declares none.
 *
 * Library constructor arguments were not typed at all: a user class's
 * construction is checked against its `constructor` signatures, and a library
 * construction against nothing, so `new Proxy.<P>(target, 5)` reached the run
 * time before anything asked what a handler is. TypeScript reaches the same
 * check through an ordinary declared signature - `new <T: type extends object>(target:
 * T, handler: ProxyHandler.<T>): T` - with no special case anywhere, and that is
 * the shape here: one table, read by the construction check, that any library
 * constructor may join.
 *
 * `Proxy` is the first entry. #sec-reflection-and-declared-types gives a typed
 * proxy the type _T_ it was constructed with, so its target is a _T_ and its
 * handler is a `ProxyHandler.<T>`; without a type argument both are `any`, since
 * an untyped proxy IS `any`.
 */
export const libraryConstructParameters = (
  name: string,
  typeArgs: readonly (TypeRecord | number)[],
): readonly { Name: string, Type: TypeRecord, Optional: boolean, Rest: boolean }[] | null => {
  switch (name) {
    case 'Promise': {
      if (typeArgs.length === 0) return null;
      const resolution = typeof typeArgs[0] === 'object' ? typeArgs[0] : anyType;
      const rejection = typeof typeArgs[1] === 'object' ? typeArgs[1] : anyType;
      const callable = (types: TypeRecord[], Return: TypeRecord): TypeRecord => ({
        Kind: 'function', Signatures: [{ Parameters: types.map((type) => parameter(type)), Return }],
      });
      // #sec-typed-promise-executors: assimilation precedes the result boundary.
      // A thenable's eventual value can remain unknown without erasing known
      // incompatible direct scalar values from the resolver's contract.
      const thenable: TypeRecord = { Kind: 'object', Properties: [{
        key: 'then', type: callable([anyType, anyType], anyType), optional: false, readonly: true,
      }], IndexSignatures: [] };
      const input = resolution.Kind === 'any' ? resolution : CanonicalizeType({ Kind: 'union', Members: [
        resolution.Kind === 'void' ? makePrimitive('undefined') : resolution,
        libraryTypeRecord('Promise', [anyType, anyType])!, thenable,
      ] });
      const executor = callable([callable([input], voidType), callable([rejection], voidType)], voidType);
      return [{ Name: 'executor', Type: executor, Optional: false, Rest: false }];
    }
    case 'WeakRef':
      return [{ Name: 'target', Type: typeof typeArgs[0] === 'object' ? typeArgs[0] : anyType,
        Optional: false, Rest: false }];
    case 'FinalizationRegistry': {
      if (typeArgs.length === 0) return null;
      const held = typeof typeArgs[0] === 'object' ? typeArgs[0] : anyType;
      const callback: TypeRecord = { Kind: 'function', Signatures: [{
        Parameters: [parameter(held, { Name: 'heldValue' })], Return: voidType,
      }] };
      return [{ Name: 'callback', Type: callback, Optional: false, Rest: false }];
    }
    case 'Proxy': {
      // Only a construction that WROTE a type argument. An untyped proxy is `any`
      // (#sec-reflection-and-declared-types), and the base language admits any
      // handler object - unknown trap names are ignored - so constraining a bare
      // `new Proxy(t, h)` to `ProxyHandler.<any>` would refuse every existing
      // handler carrying a property that is not a trap.
      if (typeArgs.length === 0) {
        return null;
      }
      const t = typeArgs[0] !== undefined && typeof typeArgs[0] !== 'number' ? typeArgs[0] : anyType;
      // `builtinTypeRecord`, not `libraryTypeRecord`: the latter answers a NOMINAL
      // for every registered library name before any structural case is reached,
      // and `ProxyHandler.<T>` is the structural interface the annotation path
      // resolves through `builtinTypeRecord`.
      const handler = builtinTypeRecord('ProxyHandler', [t]) ?? anyType;
      return [
        { Name: 'target', Type: t, Optional: false, Rest: false },
        { Name: 'handler', Type: handler, Optional: false, Rest: false },
      ];
    }
    default:
      return null;
  }
};

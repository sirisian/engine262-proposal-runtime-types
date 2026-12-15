import {
  Value, ObjectValue, JSStringValue, SymbolValue, NumberValue, BooleanValue, BigIntValue,
  TypedStringValue, TypedBigIntValue, TypedBooleanValue, TypedString,
  Descriptor, TypedNumberValue, unwrapToNumber, wellKnownSymbols,
  type PropertyKeyValue, type Arguments,
} from '../value.mts';
import { Q, X, type ValueCompletion } from '../completion.mts';
import type { Realm } from '../execution-context/Realm.mts';
import { anyType, orderKey, makePrimitive, validateCompositeShape, type TypeRecord } from '../type-system/records.mts';
import { SameTypeStructural } from '../type-system/relations.mts';
import { IsOfType, RuntimeTypeOf } from '../type-system/runtime.mts';
import { TupleLengthRange, TuplePrefixElement, TuplePrefixLength, TupleStorageShapeOf, TupleStorageTypeAt } from '../type-system/tuple-storage.mts';
import { ConvertValue, RequireType } from '../abstract-ops/runtime-types.mts';
import { ScalarRestsOf, ScalarRestShape } from '../type-system/scalar-rests.mts';
import { ConvertScalarRestItems } from '../abstract-ops/scalar-rest-storage.mts';
import type { ValueEvaluator } from '../evaluator.mts';
import { isTypeObject } from '../type-system/intern.mts';
import { R } from "../abstract-ops/all.mjs";
import { isRationalObject } from './Rational.mts';
import { isComplexObject } from './Complex.mts';
import { isFloat128Object } from './Float128.mts';
import { isDecimalObject, ReduceDecimal, CreateDecimalValue } from './Decimal.mts';
import {
  OrdinaryObjectCreate, DefinePropertyOrThrow, Get,
  IsArray, Throw, surroundingAgent, CreateBuiltinFunction, ArrayCreate,
  LengthOfArrayLike, skipDebugger,
} from '#self';


/**
 * proposal-runtime-types, `sec-composites`.
 *
 * A composite is a frozen, null-prototyped object that is INTERNED: two
 * creations from the same contents are the same object. Equality of contents is
 * therefore identity, so `===`, `Map`, `Set` and `Array.prototype.includes`
 * compare composites structurally with no change to any of them - the
 * comparison each already performs finds one object where the contents are one.
 *
 * This is the DESIGN's typed composites. The upstream Composites proposal is the
 * base it layers on, and this file follows the specification clause; where the
 * two differ, `sec-composite-deviations` records it.
 */

/**
 * `sec-composite-registry`: the registry belongs to the HEAP.
 *
 * Under the worker model a heap is an agent and the two spellings coincide, so
 * hanging it on the Agent is correct today - but the threading extension shares
 * one heap across threads, and a registry scoped more finely than objects are
 * reachable would put two composites of equal contents, both reachable from
 * both threads, in one heap. Named for the heap so that work does not have to
 * find it.
 */
const heapCompositeRegistry = new WeakMap<object, Map<string, ObjectValue>>();

function registryOfHeap(): Map<string, ObjectValue> {
  const heap = surroundingAgent as unknown as object;
  let registry = heapCompositeRegistry.get(heap);
  if (!registry) {
    registry = new Map();
    heapCompositeRegistry.set(heap, registry);
  }
  return registry;
}

/** Every composite created in this heap, for `IsComposite`. */
const composites = new WeakSet<ObjectValue>();

/** `sec-iscomposite`. A Proxy over a composite is not a composite. */
export function IsComposite(value: Value): boolean {
  return value instanceof ObjectValue && composites.has(value);
}

/**
 * `sec-canonicalizecompositevalue`.
 *
 * The canonical representative of _value_'s SameValueZero equivalence class
 * within its stored domain, after removing incidental literal evidence.
 * A refinement can distinguish payloads that compare equal as primitives.
 *
 * The classes with more than one member are the signed zeros - for Number and
 * for each binary float width - and the decimal cohorts. Every other value is
 * alone in its class and canonicalizes to itself, which is why most of the type
 * universe needs no step: integers, Strings, BigInts, Booleans, Symbols,
 * Objects, and rationals, the last because the type keeps every value in lowest
 * terms.
 *
 * THE DECIMAL STEP. composites.md: "Where the type
 * declares no scale, the REDUCED member is stored: trailing zeros are stripped,
 * THE ONE MEMBER COMPUTABLE FROM THE NUMERICAL VALUE ALONE, independent of the
 * width, and the value the hash had to be taken over in any case."
 *
 * That last clause is the argument. A composite is interned by structure, so its
 * stored contents are OBSERVABLE - and any rule other than "reduce" makes them
 * depend on which member reached the creation first. Python's `Decimal` hashes a
 * dict key by value and keeps whichever representation was inserted first, which
 * is fine for a dict and wrong here: `Composite({v: 1.0})` and
 * `Composite({v: 1.00})` are ONE composite, and what it holds must not depend on
 * creation order.
 */
export function CanonicalizeCompositeValue(value: Value): Value {
  // Discard transient literal evidence before interning and storage. An
  // enum's underlying value argument can also carry the primitive type
  // itself. Its wrapper must give the same key as the plain primitive.
  if (value instanceof TypedStringValue) {
    const type = value.TypeRecord as TypeRecord;
    const base = type.Kind === 'literal' ? type.Base : type;
    if (base.Kind === 'primitive' && base.Name === 'string') return Value(value.stringValue());
    if (base !== type) return TypedString(value.stringValue(), base);
  }
  if (value instanceof TypedBigIntValue || value instanceof TypedBooleanValue) {
    const type = value.TypeRecord as TypeRecord;
    if (type.Kind === 'primitive' && type.Name === 'bigint' && value instanceof TypedBigIntValue) return Value(R(value));
    if (type.Kind === 'primitive' && type.Name === 'boolean' && value instanceof TypedBooleanValue) return Value(value.booleanValue());
  }
  // Detected with SameValue against `-0`, NOT by reading a mathematical value:
  // a mathematical value has no signed zero, so `R(v)` erases the very thing
  // this step exists to find. The lint rule that asks for `R` is about
  // MATHEMATICAL comparisons, and this is a REPRESENTATION one.
  if (value instanceof NumberValue && NumberValue.sameValue(value, Value(-0)) === Value.true) {
    return Value(+0);
  }
  if (value instanceof TypedNumberValue && typeof value.value === 'number') {
    const asNumber = unwrapToNumber(value);
    if (NumberValue.sameValue(asNumber, Value(-0)) === Value.true) {
      // The positive zero OF THAT TYPE, not a plain +0: a composite stores the
      // value at its own type, and the two are not interchangeable here.
      return new TypedNumberValue(+0, value.TypeRecord);
    }
  }
  // A decimal reduces to the member with no trailing zeros - `1.00` stores as
  // `1` - which is the representative computable from the numerical value
  // alone. Where the field's type declares a SCALE, quantization has already
  // happened at the assignment boundary and the cohort collapsed before
  // interning saw it, so this step finds nothing left to do.
  if (isDecimalObject(value) && value.DecimalSpecial === undefined) {
    const reduced = ReduceDecimal(value.DecimalSignificand, value.DecimalExponent);
    if (reduced.significand !== value.DecimalSignificand || reduced.exponent !== value.DecimalExponent) {
      return CreateDecimalValue(reduced.significand, reduced.exponent, value.DecimalWidth, surroundingAgent.currentRealmRecord);
    }
  }
  return value;
}

/** `sec-composite-entry-records`. */
interface CompositeEntryRecord {
  readonly Key: JSStringValue;
  readonly Value: Value;
}

/**
 * `sec-compositecanonicalorder`: integer-indexed keys first in ascending
 * numeric order, then the remaining String keys lexicographically. A composite
 * is therefore a canonical form independent of the source's enumeration order,
 * which is what makes `Composite({x:1,y:4})` and `Composite({y:4,x:1})` one
 * object.
 */
function CompositeCanonicalOrder(entries: readonly CompositeEntryRecord[]): CompositeEntryRecord[] {
  const isIndex = (k: string): boolean => String(Number(k) >>> 0) === k;
  const indexed = entries.filter((e) => isIndex(e.Key.stringValue()));
  const named = entries.filter((e) => !isIndex(e.Key.stringValue()));
  indexed.sort((a, b) => Number(a.Key.stringValue()) - Number(b.Key.stringValue()));
  named.sort((a, b) => (a.Key.stringValue() < b.Key.stringValue() ? -1 : 1));
  return [...indexed, ...named];
}

/**
 * The registry key for a set of sorted entries.
 *
 * The clause describes a search over the registry comparing with CompositeMatch
 * and says so explicitly: it "describes the required observable result and is
 * not an implementation model", requiring interning whose cost per creation is
 * on average sublinear in the population. A keyed map is that, and the key has
 * to distinguish exactly what CompositeMatch distinguishes - the KIND, the key
 * names, and each value under SameValueZero, which for a typed value means its
 * type as well as its payload.
 */
function registryKeyFor(kind: 'record' | 'tuple', entries: readonly CompositeEntryRecord[]): string {
  // A field name or a string payload can contain any delimiter, including
  // the old separator U+0001. Encode the boundaries of both strings.
  const parts = entries.map((entry) => {
    const name = entry.Key.stringValue();
    const key = valueKeyFor(entry.Value);
    return `${name.length}:${name}${key.length}:${key}`;
  });
  return `${kind}:${parts.join('')}`;
}

// A nontrivial carrier can distinguish equal payloads. An ordering key
// alone need not distinguish nominal activations. Compare the records
// themselves, without materializing a public Type Object during interning.
const carriedDomains = new WeakMap<object, { buckets: Map<string, TypeRecord[]>, ids: WeakMap<TypeRecord, number> }>();
function domainKey(type: TypeRecord): string {
  if (type.Kind === 'primitive') return orderKey(type);
  let domains = carriedDomains.get(surroundingAgent);
  if (!domains) {
    domains = { buckets: new Map(), ids: new WeakMap() };
    carriedDomains.set(surroundingAgent, domains);
  }
  let id = domains.ids.get(type);
  if (id === undefined) {
    const key = orderKey(type);
    let records = domains.buckets.get(key);
    if (!records) {
      records = [];
      domains.buckets.set(key, records);
    }
    const prior = records.find((other) => SameTypeStructural(other, type));
    if (!prior) records.push(type);
    id = objectIdentity(prior ?? type);
    domains.ids.set(type, id);
  }
  return `@${id}`;
}

function valueKeyFor(value: Value): string {
  if (value instanceof TypedNumberValue) {
    // Interpolate the stored payload directly to keep adjacent wide integers distinct.
    return `t:${domainKey(value.TypeRecord as TypeRecord)}:${value.value}`;
  }
  if (value instanceof TypedStringValue || value instanceof TypedBooleanValue || value instanceof TypedBigIntValue) {
    return `carried:${domainKey(value.TypeRecord as TypeRecord)}:${value.value}`;
  }
  // The wrapper's host toString is shared by unrelated primitives.
  if (value === Value.null) return 'null';
  if (value === Value.undefined) return 'undefined';
  if (value instanceof BooleanValue) return value.booleanValue() ? 'true' : 'false';
  if (value instanceof BigIntValue) return `bigint:${R(value)}`;
  // A FLOAT128 keys on its value as SameValueZero sees it: both zeroes one key,
  // NaN one key, and a finite value its stored pair, which is already canonical.
  if (isFloat128Object(value)) {
    if (value.Float128Class === 'nan') return 'q:NaN';
    if (value.Float128Class === 'infinity') return `q:${value.Float128Sign === -1 ? '-' : ''}Infinity`;
    return value.Float128Significand === 0n ? 'q:0' : `q:${value.Float128Significand}e${value.Float128Exponent}`;
  }
  // A DECIMAL keys on its REDUCED member and its WIDTH. The value reaching here
  // has already been canonicalized, so the reduction is a second application of
  // an idempotent step rather than a second RULE - but keying on the object
  // would intern by identity, and two decimals of one value are two objects.
  // This is the same agreement the typed-number case above records: SameValueZero
  // tells values apart and the registry must not disagree.
  if (isDecimalObject(value)) {
    // A NaN or an infinity is keyed by its kind - one key for the NaN, as SameValueZero has it.
    if (value.DecimalSpecial !== undefined) {
      return `d:${value.DecimalWidth}:${value.DecimalSpecial}`;
    }
    const reduced = ReduceDecimal(value.DecimalSignificand, value.DecimalExponent);
    return `d:${value.DecimalWidth}:${reduced.significand}e${reduced.exponent}`;
  }
  if (isRationalObject(value)) {
    // The pair is already reduced. Distinct widths are distinct keys.
    return `r:${orderKey(RuntimeTypeOf(value))}:${value.RationalNumerator}/${value.RationalDenominator}`;
  }
  if (isComplexObject(value)) {
    // Match the componentwise comparison in SameValueZero, including
    // NaNs and the sign of each zero.
    const component = (n: number) => Object.is(n, -0) ? '-0' : String(n);
    return `z:${orderKey(RuntimeTypeOf(value))}:${component(value.ComplexReal)},${component(value.ComplexImaginary)}`;
  }
  if (value instanceof NumberValue) {
    return `n:${R(value as NumberValue)}`;
  }
  if (value instanceof JSStringValue) {
    return `s:${value.stringValue()}`;
  }
  // Symbols and ordinary Objects compare by identity. A nested composite
  // already has the unique identity for its own contents.
  return `o:${objectIdentity(value)}`;
}

let nextIdentity = 0;
const identities = new WeakMap<object, number>();
function objectIdentity(value: object): number {
  let id = identities.get(value);
  if (id === undefined) {
    nextIdentity += 1;
    id = nextIdentity;
    identities.set(value, id);
  }
  return id;
}

/**
 * `sec-compositeshape`: the shape a composite's contents determine.
 *
 * The type of each field is the runtime type of its value, WITH THREE
 * EXCEPTIONS the clause states and which are easy to miss: a field whose value
 * is an Object records `any`, a field whose value is a composite records that
 * composite's OWN type, and a field whose value is a Type Object records
 * `type`. Without the first, two composites holding different objects would
 * claim different shapes, and shapes are what type identity is computed from.
 */
export function CompositeShape(entries: readonly CompositeEntryRecord[]): TypeRecord {
  const Properties = entries.map((entry) => ({
    key: entry.Key.stringValue(),
    type: compositeFieldType(entry.Value),
    optional: false,
    readonly: true,
  }));
  return { Kind: 'object', Properties, IndexSignatures: [] } as TypeRecord;
}

/** `sec-compositefieldtype`. */
function compositeFieldType(value: Value): TypeRecord {
  const stamped = compositeTypes.get(value as ObjectValue);
  if (stamped) {
    return stamped;
  }
  if (isTypeObject(value)) {
    return makePrimitive('type');
  }
  // These numeric primitives use ObjectValue as an implementation detail.
  // An ordinary object contributes identity alone, never a mutable shape.
  if (value instanceof ObjectValue && !isDecimalObject(value) && !isFloat128Object(value)
      && !isRationalObject(value) && !isComplexObject(value)) {
    return anyType;
  }
  return RuntimeTypeOf(value);
}

/**
 * `sec-composite-types`: "A Type Record is a composite type when its [[Kind]] is
 * ~primitive~ and its [[Name]] is *\"Composite\"*", with [[Arguments]] the
 * shape. NOT a Type Record kind of its own - which is why no `switch` over
 * kinds needed touching, and why these canonicalize through the ordinary type
 * interning by canonicalizing the shape in [[Arguments]].
 */
export function CompositeTypeOver(shape: TypeRecord): TypeRecord {
  return makePrimitive('Composite', [shape]);
}

/** The top composite type, `Composite` with no arguments. */
export function TopCompositeType(): TypeRecord {
  return makePrimitive('Composite', []);
}

/** Every composite's own type, so `Reflect.typeOf` and a nested field find it. */
const compositeTypes = new WeakMap<ObjectValue, TypeRecord>();

export function CompositeTypeRecordOf(value: Value): TypeRecord | undefined {
  return value instanceof ObjectValue ? compositeTypes.get(value) : undefined;
}

/** `sec-findorcreatecomposite`. */
export function FindOrCreateComposite(entries: readonly CompositeEntryRecord[]): ValueCompletion {
  const sorted = CompositeCanonicalOrder(entries);
  const registry = registryOfHeap();
  const key = registryKeyFor('record', sorted);
  const found = registry.get(key);
  if (found) {
    return found;
  }
  const c = OrdinaryObjectCreate(Value.null);
  for (const entry of sorted) {
    X(DefinePropertyOrThrow(c, entry.Key, Descriptor({
      Value: entry.Value,
      Writable: Value.false,
      Enumerable: Value.true,
      Configurable: Value.false,
    })));
  }
  c.Extensible = Value.false;
  compositeTypes.set(c, CompositeTypeOver(CompositeShape(sorted)));
  composites.add(c);
  registry.set(key, c);
  return c;
}

/**
 * `sec-findorcreatetuplecomposite`.
 *
 * A tuple composite is an EXOTIC ARRAY: frozen, null-prototyped,
 * `Array.isArray` true, integer-indexed, with an own NON-ENUMERABLE `length`.
 *
 * **The intern key includes the KIND.** `length` is non-enumerable and so does
 * not participate in enumerable-key equality, which would let `Composite([1])`
 * and `Composite({0: 1})` collide while disagreeing about shape - so a tuple
 * composite and a record composite are NEVER equal. That is also what keeps the
 * reflection split crisp: `Reflect.Tuple` reflects the array-backed kind and
 * `Reflect.Record` the object-backed one.
 */
export function FindOrCreateTupleComposite(elements: readonly Value[]): ValueCompletion {
  const registry = registryOfHeap();
  const entries = elements.map((value, index) => ({ Key: Value(String(index)), Value: value }));
  const key = registryKeyFor('tuple', entries);
  const found = registry.get(key);
  if (found) {
    return found;
  }
  const c = X(ArrayCreate(elements.length));
  c.Prototype = Value.null;
  elements.forEach((value, index) => {
    X(DefinePropertyOrThrow(c, Value(String(index)), Descriptor({
      Value: value,
      Writable: Value.false,
      Enumerable: Value.true,
      Configurable: Value.false,
    })));
  });
  X(skipDebugger(c.DefineOwnProperty(Value('length'), Descriptor({ Writable: Value.false }))));
  c.Extensible = Value.false;
  compositeTypes.set(c, CompositeTypeOver(TupleShape(elements)));
  composites.add(c);
  registry.set(key, c);
  return c;
}

/** The ~tuple~ shape: element types in position order. */
function TupleShape(elements: readonly Value[]): TypeRecord {
  return {
    Kind: 'tuple',
    Elements: elements.map((value) => ({ Type: compositeFieldType(value), Rest: false, Initial: 'none' })),
  } as TypeRecord;
}

/**
 * `sec-compositefromshape`: the TYPED creation.
 *
 * "each supplied value is CONVERTED to its member's type, a required absence
 * throws, an undeclared property throws, and an optional member's declared
 * default is FILLED, before canonicalization and interning."
 *
 * The default matters most and is the rule composites make unarguable: a
 * default belongs to CONSTRUCTION and is written before freezing, so it is part
 * of the contents that intern - `Composite.<CacheKey>({id: 7})` and
 * `Composite.<CacheKey>({id: 7, page: 0})` are one object. A CHECK of a
 * composite that already exists writes nothing, because a frozen shared object
 * is where filling at a check is not merely undesirable but impossible.
 */
/**
 * The shape reaches here already read as a composite tree (see the composite
 * arm of the type resolver in `runtime.mts`): a structural member type is the
 * composite type over it. So a nested object or array in `source` is converted
 * at a COMPOSITE type, and that conversion is the typed creation - which is
 * what makes "nested composites are trees" (composites.md) and "interns the
 * result" (serialization.md) hold with no second mechanism. A member's value is
 * converted at its declared type, whatever that type is.
 */
export function* CompositeFromShape(shape: TypeRecord, source: Value): ValueEvaluator {
  if (!(source instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', source);
  }
  const problem = validateCompositeShape(shape);
  if (problem) return Throw.TypeError('$1', Value(problem));
  // An existing value must keep its extra fields, omissions and widths.
  // A new value must also support the promised view. In particular, an
  // ordinary object contributes only 'any', even after a successful
  // member conversion. Check the frozen result without another source walk.
  const result = IsComposite(source) ? source : Q(yield* BuildCompositeFromShape(shape, source));
  return Q(yield* RequireType(result, CompositeTypeOver(shape)));
}

// A successful conversion to a String literal can replace the carrier
// with its singleton proof. Preserve the domain that supplied that String.
// Run the declared conversion exactly once, including for defaults.
function* ConvertCompositeField(value: Value, target: TypeRecord): ValueEvaluator {
  const result = Q(yield* ConvertValue(value, target));
  if (value instanceof TypedStringValue && result instanceof TypedStringValue
      && (result.TypeRecord as TypeRecord).Kind === 'literal' && value.stringValue() === result.stringValue()) {
    return CanonicalizeCompositeValue(value);
  }
  return CanonicalizeCompositeValue(result);
}

function* BuildCompositeFromShape(shape: TypeRecord, source: ObjectValue): ValueEvaluator {
  // composites.md, "Tuple Composites": "a homogeneous `Composite.<[].<T>>` covers
  // the variable-length case". A dynamic array shape is a tuple composite of
  // however many elements the source has, each at the element type. It was
  // refused as "not an object or tuple type".
  if (shape.Kind === 'array') {
    const len = Q(yield* LengthOfArrayLike(source));
    if (typeof shape.Extent === 'number' && len !== shape.Extent) return Throw.TypeError('invalid length for a fixed composite');
    const elements: Value[] = [];
    for (let i = 0; i < len; i += 1) {
      const v = Q(yield* Get(source, Value(String(i))));
      elements.push(Q(yield* ConvertCompositeField(v, shape.Element)));
    }
    return Q(FindOrCreateTupleComposite(elements));
  }
  if (shape.Kind === 'tuple') {
    const len = Q(yield* LengthOfArrayLike(source));
    const positions = TupleStorageShapeOf(shape);
    const runs = !positions && ScalarRestsOf(shape, true);
    const domain = positions ?? (runs ? ScalarRestShape(runs) : undefined);
    if (!domain) return Throw.TypeError('cannot determine the positions of this tuple composite');
    const range = TupleLengthRange(domain);
    if (len < range.min || len > range.max) return Throw.TypeError('invalid length for a tuple composite');
    // Several dynamic runs can require selecting a partition from the
    // actual values. Use the ordinary tuple planner, observing each once.
    if (runs) {
      const items = [];
      for (let i = 0; i < len; i += 1) {
        items.push({ value: Q(yield* Get(source, Value(String(i)))), convert: true });
      }
      const values = Q(yield* ConvertScalarRestItems([runs], items, (v, t) => ConvertValue(v, t), undefined, true));
      return Q(FindOrCreateTupleComposite(values.map(CanonicalizeCompositeValue)));
    }
    const elements: Value[] = [];
    const filled = Math.max(len, TuplePrefixLength(domain));
    for (let i = 0; i < filled; i += 1) {
      const v = i < len ? Q(yield* Get(source, Value(String(i)))) : TuplePrefixElement(shape, i)?.Initial;
      if (v === undefined || v === 'none') return Throw.TypeError('missing element of a tuple composite');
      const target = TupleStorageTypeAt(domain, i, filled)!;
      elements.push(Q(yield* ConvertCompositeField(v, target)));
    }
    return Q(FindOrCreateTupleComposite(elements));
  }
  if (shape.Kind !== 'object') {
    return Throw.TypeError('a composite shape must be an object, array or tuple type');
  }
  const properties = shape.Properties;
  const entries: CompositeEntryRecord[] = [];
  const keys = Q(yield* source.OwnPropertyKeys());
  for (const key of keys) {
    const desc = Q(yield* source.GetOwnProperty(key as PropertyKeyValue));
    if (desc !== Value.undefined && (desc as Descriptor).Enumerable === Value.true) {
      if (!(key instanceof JSStringValue)) {
        return Throw.TypeError('$1 is not a valid composite key', key as Value);
      }
      let target = properties.find((prop) => prop.key === key.stringValue())?.type;
      if (!target) {
        for (const signature of shape.IndexSignatures) {
          if (Q(yield* IsOfType(key, signature.Key))) {
            target = signature.Value;
            break;
          }
        }
      }
      if (!target) {
        // "an undeclared property throws" - the shape states the members, and a
        // composite created at a shape has exactly them.
        return Throw.TypeError('$1 is not a member of this type', key);
      }
      const v = Q(yield* Get(source, key));
      entries.push({ Key: key, Value: Q(yield* ConvertCompositeField(v, target)) });
    }
  }
  for (const declared of properties) {
    if (entries.some((entry) => entry.Key.stringValue() === declared.key)) {
      continue;
    }
    const { initial } = declared;
    if (initial !== undefined) {
      // CONVERTED to the member's type, exactly as a supplied value is. Filling
      // the raw default made `Composite.<K>({id: 7})` store a Number `page`
      // where `Composite.<K>({id: 7, page: 0})` stored a `uint8` - so the two
      // spellings of one key did NOT intern, which is the property the clause's
      // own example asserts.
      entries.push({ Key: Value(declared.key as string), Value: Q(yield* ConvertCompositeField(initial, declared.type)) });
      continue;
    }
    if (!declared.optional) {
      // "a required absence throws".
      return Throw.TypeError('$1 is missing from this composite', Value(declared.key as string));
    }
  }
  return Q(FindOrCreateComposite(entries));
}

/** `sec-composite-arg`: `Composite ( source )`. */
function* CompositeFunction([source = Value.undefined]: Arguments, { NewTarget }: { NewTarget: Value }) {
  // "is not a constructor; `new Composite(...)` throws".
  if (NewTarget !== Value.undefined) {
    return Throw.TypeError('$1 is not a constructor', Value('Composite'));
  }
  if (!(source instanceof ObjectValue)) {
    return Throw.TypeError('$1 is not an object', source);
  }
  const isArray = Q(IsArray(source));
  if (isArray === Value.true) {
    // "`Array.isArray` on the argument decides the kind": an array source makes
    // a TUPLE composite from its elements 0 through length - 1.
    const len = Q(yield* LengthOfArrayLike(source));
    const elements: Value[] = [];
    for (let i = 0; i < len; i += 1) {
      const v = Q(yield* Get(source, Value(String(i))));
      elements.push(CanonicalizeCompositeValue(v));
    }
    return Q(FindOrCreateTupleComposite(elements));
  }
  const entries: CompositeEntryRecord[] = [];
  const keys = Q(yield* source.OwnPropertyKeys());
  for (const key of keys) {
    const desc = Q(yield* source.GetOwnProperty(key as PropertyKeyValue));
    if (desc !== Value.undefined && (desc as Descriptor).Enumerable === Value.true) {
      if (key instanceof SymbolValue) {
        return Throw.TypeError('$1 is not a valid composite key', key);
      }
      // Getters run EAGERLY and exactly once each, in the order the keys are
      // reported - which is why the source is read here rather than lazily.
      const v = Q(yield* Get(source, key as PropertyKeyValue));
      entries.push({ Key: key as JSStringValue, Value: CanonicalizeCompositeValue(v) });
    }
  }
  return Q(FindOrCreateComposite(entries));
}

/** `sec-composite-custommatcher`: `Composite [ %Symbol.customMatcher% ] ( subject, hint )`. */
function Composite_customMatcher([subject = Value.undefined]: Arguments) {
  return IsComposite(subject) ? Value.true : Value.false;
}

/**
 * `sec-composite-hasinstance`: `Composite [ %Symbol.hasInstance% ] ( value )`.
 *
 * "The Composite function has no *\"prototype\"* property, so without this
 * method `value instanceof Composite` would THROW through OrdinaryHasInstance."
 * With it, `instanceof` against the bare function answers membership in the top
 * composite type.
 */
function Composite_hasInstance([value = Value.undefined]: Arguments) {
  return IsComposite(value) ? Value.true : Value.false;
}

/** `Composite.isComposite ( value )`. */
function Composite_isComposite([value = Value.undefined]: Arguments) {
  return IsComposite(value) ? Value.true : Value.false;
}

export function bootstrapComposite(realmRec: Realm) {
  // NOT bootstrapConstructor: `Composite` "is not a constructor; `new
  // Composite(...)` throws", and a constructor bootstrap would give it a
  // `prototype` property and mark it constructible. A plain builtin function
  // with `isComposite` hung off it is what the clause describes.
  const composite = CreateBuiltinFunction(CompositeFunction as never, 1, Value('Composite'), [], realmRec);
  const isComposite = CreateBuiltinFunction(Composite_isComposite as never, 1, Value('isComposite'), [], realmRec);
  X(DefinePropertyOrThrow(composite, Value('isComposite'), Descriptor({
    Value: isComposite,
    Writable: Value.true,
    Enumerable: Value.false,
    Configurable: Value.true,
  })));
  // `sec-composite-custommatcher`: "Return IsComposite(subject)." A membership
  // test with no side effect - which is the point, since `Composite` is a
  // FUNCTION rather than a Type Object, and a name pattern holding a function is
  // otherwise a constant compared by SameValue. In an ecosystem whose default
  // matcher invokes a callable as a predicate, its absence would be worse than
  // useless: `when Composite:` would CALL `Composite(subject)`, match every
  // object, run the subject's getters, and intern a composite as the side effect
  // of a test.
  const hasInstance = CreateBuiltinFunction(Composite_hasInstance as never, 1, Value('[Symbol.hasInstance]'), [], realmRec);
  X(DefinePropertyOrThrow(composite, wellKnownSymbols.hasInstance, Descriptor({
    Value: hasInstance,
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  const matcher = CreateBuiltinFunction(Composite_customMatcher as never, 2, Value('[Symbol.customMatcher]'), [], realmRec);
  X(DefinePropertyOrThrow(composite, wellKnownSymbols.customMatcher, Descriptor({
    Value: matcher,
    Writable: Value.false,
    Enumerable: Value.false,
    Configurable: Value.true,
  })));
  // The global binding is added by the global-object pass from
  // %Composite%; the global object does not exist yet at intrinsic time.
  realmRec.Intrinsics['%Composite%'] = composite;
}

import { roundRationalToBinaryFloat } from '../intrinsics/BinaryFloatRounding.mts';
import { finite as float128Finite } from '../intrinsics/Float128Arithmetic.mts';
import { SameValue } from '../abstract-ops/testing-comparison.mts';
import { BigIntValue, NumberValue, SymbolValue, TypedNumberValue } from '../value.mts';
import type { ObjectRecord, PropertyTypeRecord, TypeRecord } from './records.mts';
import { CanonicalizeType } from './intern.mts';
import { wrapToType } from './arithmetic.mts';
import { fitsNumericType } from './runtime.mts';
import { R } from '#self';

/**
 * Whether an untyped literal BELONGS at a type, and the reading of a type that
 * question needs.
 *
 * #sec-literal-types: a literal has an exact type of its own, and adapts to the
 * value type a position declares where its value is in range - which is why
 * `let n: uint8 = 5` is admitted where `IsAssignable` alone answers false. The
 * predicate is consulted before assignability wherever a literal meets a target:
 * a binding, an element, a parameter, an object member, a union arm.
 */

// Metadata erased: a ~parameterized~ record replaced by its base, through
// unions and intersections. This is exactly the view resolveType gave before
// it learnt to build ~parameterized~ records, and judging non-deferred shapes
// on it keeps this pass's diagnostics byte-identical to what they were: the
// one new judgment added here, the metadata subtype judgment, is the
// checking pass's, not this one's.
export const eraseMetadata = (t: TypeRecord, seen: Set<TypeRecord> = new Set()): TypeRecord => {
  // A member that is the union ITSELF terminates the walk.
  //
  // `type R = { a: int32 } | R` has no finite layout, and the declaration says
  // so - "R contains itself through field, so it has no finite layout", from
  // `FirstInvalidAliasCycle`. The LITERAL path never reached that message: it went
  // through `requireAssignable`, which erases both sides first, and this walk
  // recursed through [[Members]] with no guard until the HOST stack gave out.
  //
  // A RangeError is not a throw completion, so nothing downstream could catch
  // or report it - and it fired at CHECK time, so `if (false) { ... }` around
  // the literal did not avoid it either.
  //
  // Returning `t` on a revisit leaves the cycle in place for the comparison
  // that follows rather than pretending the type is finite. The comparison is
  // reached, answers, and the declaration's own diagnostic is what the program
  // sees.
  //
  // An ~object~ is returned untouched here as before, so the four shapes of
  // LEGITIMATE recursion - a nullable member, an array element, two aliases of
  // one shape, an interface - do not pass through this arm at all.
  if (t.Kind === 'parameterized') {
    return eraseMetadata(t.Base, seen);
  }
  if (t.Kind === 'union' || t.Kind === 'intersection') {
    if (seen.has(t)) {
      return t;
    }
    seen.add(t);
    return { Kind: t.Kind, Members: t.Members.map((m) => eraseMetadata(m, seen)) };
  }
  return t;
};

// Scalar destinations for an untyped Number. Identifying the family
// leaves the actual range and representation check to the receiving slot.
export function isNumericValueType(t: TypeRecord): boolean {
  if (t.Kind !== 'primitive') {
    return false;
  }
  const n = t.Name;
  return n === 'number' || n === 'bigint' || n === 'int' || n === 'uint' || n === 'rational' || n === 'complex'
    || n === 'float16' || n === 'float32' || n === 'float64' || n === 'float128'
    || n === 'decimal32' || n === 'decimal64' || n === 'decimal128';
}

// #sec-requiretype. Both source trials and evaluated overloads ask this
// question. A finite BigInt can round, but cannot become an infinity.
// Keep the integer exact up to the destination's own rounding step.
export function bigIntNumericFit(value: bigint, target: TypeRecord): boolean | undefined {
  if (target.Kind !== 'primitive') return undefined;
  switch (target.Name) {
    case 'uint': case 'int': return fitsNumericType(value, target.Name, target.Arguments);
    case 'number': case 'float64': return Number.isFinite(Number(value));
    case 'float16': case 'float32':
      return Number.isFinite(roundRationalToBinaryFloat(value, 1n, target.Name === 'float16' ? 16 : 32));
    case 'float128': return float128Finite(value, 0).cls === 'finite';
    default: return undefined;
  }
}

// #sec-contextual-types: a numeric literal whose value fits a numeric value
// type is assignable to it; the boundary constructs the typed value. This is
// the permanent contextual-typing rule (not a stopgap): typed numbers are value types
// (#sec-value-types), so the value space is genuinely distinct, and this is how a plain literal enters it.
export const literalFitsNumericType = (sourceRaw: TypeRecord, targetRaw: TypeRecord, seen: Set<TypeRecord> = new Set()): boolean => {
  // `shared uint8` is `uint8` for the purpose of this rule. `IsSubtype` looks
  // through the marker (relations.mts), but a numeric literal reaches a
  // numeric type by CONVERSION rather than by subtyping, so this path has to
  // look through it as well, or `let s: shared uint8 = 1;` is refused the
  // moment the annotation resolves while the runtime converts and admits it.
  // Looking through here is what lets a `shared` annotation be resolved at
  // all rather than left unchecked to keep the peace.
  const source = sourceRaw.Kind === 'shared' ? sourceRaw.Target as TypeRecord : sourceRaw;
  const target = targetRaw.Kind === 'shared' ? targetRaw.Target as TypeRecord : targetRaw;
  if (source.Kind === 'literal' && !source.FixedNumericDomain && target.Kind === 'primitive'
      && ['uint', 'int', 'float16', 'float32', 'float64', 'float128', 'bigint', 'rational'].includes(target.Name)
      && source.Value instanceof NumberValue
      && fitsNumericType(R(source.Value) as number, target.Name, target.Arguments)) {
    return true;
  }
  // A BigInt literal at `bigint` is the same rule with the other literal
  // kind: the value is already of the target type.
  if (source.Kind === 'literal' && target.Kind === 'primitive' && target.Name === 'bigint'
      && source.Value instanceof BigIntValue) {
    return true;
  }
  if (target.Kind === 'union') {
    // A union that contains ITSELF terminates here too. This is the
    // SECOND unguarded recursion over [[Members]] on this path: guarding
    // `eraseMetadata` alone moved the overflow rather than removing it, and
    // the frame count named this one next.
    //
    // `false` on a revisit is the honest answer - an arm already being asked
    // about supplies no new way for the literal to fit.
    if (seen.has(target)) {
      return false;
    }
    seen.add(target);
    return target.Members.some((m) => literalFitsNumericType(source, m, seen));
  }
  return false;
};

/** #sec-indexsignatureacceptskey. Use the already converted property key.
 * The largest uint32 is outside the Array index range. A decimal string
 * outside that range, with leading zeroes, or with a sign is still a
 * perfectly ordinary String key. Never coerce the original operand here. */
export const keyAdmittedBy = (key: string | SymbolValue, keyType: TypeRecord, seen?: Set<TypeRecord>): boolean => {
  if (keyType.Kind === 'primitive') {
    if (typeof key !== 'string') return keyType.Name === 'symbol';
    if (keyType.Name === 'string') return true;
    return keyType.Name === 'uint' && keyType.Arguments[0] === 32
      && key.length <= 10 && /^(?:0|[1-9][0-9]*)$/.test(key) && (key.length < 10 || key <= '4294967295');
  }
  if (keyType.Kind === 'literal') {
    if (typeof key !== 'string') return keyType.Value === key;
    const v = keyType.Value as { stringValue?(): string };
    return typeof v?.stringValue === 'function' && v.stringValue() === key;
  }
  if (seen?.has(keyType)) return false;
  if (keyType.Kind === 'parameterized') return keyAdmittedBy(key, keyType.Base, (seen ?? new Set()).add(keyType));
  if (keyType.Kind !== 'union') return false;
  const visited = seen ?? new Set<TypeRecord>();
  visited.add(keyType);
  return keyType.Members.some((member) => keyAdmittedBy(key, member, visited));
};

/** Domain formation is separate from matching. Only the source checker
 * may defer an obligation on an unresolved generic parameter. */
export function validIndexDomain(type: TypeRecord, open = false, seen = new Set<TypeRecord>()): boolean {
  if (type.Kind === 'primitive') {
    return type.Name === 'string' || type.Name === 'symbol' || (type.Name === 'uint' && type.Arguments[0] === 32);
  }
  if (type.Kind === 'parameter') return open;
  if (seen.has(type)) return false;
  if (type.Kind === 'parameterized') return validIndexDomain(type.Base, open, seen.add(type));
  if (type.Kind !== 'union') return false;
  const path = seen.add(type);
  return type.Members.every((member) => validIndexDomain(member, open, new Set(path)));
}

/** #sec-object-types: a named member takes precedence. A residual key
 * receives one context satisfying every matching index signature. */
export function propertyContract(shape: ObjectRecord, key: string | SymbolValue): PropertyTypeRecord | undefined {
  const named = shape.Properties.find((property) => property.key === key);
  if (named || !shape.IndexSignatures.length) return named;
  const members = shape.IndexSignatures.filter((signature) => keyAdmittedBy(key, signature.Key)).map((signature) => signature.Value);
  if (!members.length) return undefined;
  const type = members.length === 1 ? members[0] : CanonicalizeType({ Kind: 'intersection', Members: members });
  return { key, type, optional: false, readonly: false };
}

/** The width of a decimal type, or *undefined* where the type is not one. */
export function decimalWidthOf(t: TypeRecord): 32 | 64 | 128 | undefined {
  // A PARAMETERIZATION is unwrapped as a literal type is: `decimal128.<{ scale:
  // 2 }>` is a decimal of width 128, and metadata does not change the width.
  //
  // Without this a literal at a parameterized decimal position was never
  // recorded from its digits - the recording is gated on this width - so it
  // stayed a Number, and `19.9 := Cents` then asked whether a Number is a
  // member of `decimal128` and refused it. `19.9 := decimal128` worked for the
  // same reason in reverse: there the width is found, the digits are read, and
  // a decimal reaches the conversion.
  const unwrapped = t.Kind === 'parameterized' ? t.Base : t;
  const base = unwrapped.Kind === 'literal' ? unwrapped.Base : unwrapped;
  if (base.Kind !== 'primitive') {
    return undefined;
  }
  switch (base.Name) {
    case 'decimal32': return 32;
    case 'decimal64': return 64;
    case 'decimal128': return 128;
    default: return undefined;
  }
}

// Preserve ordinary Number and BigInt membership through a checked call,
// including an exact singleton or a member selected after name placement.
export function hasPlainNumericMember(type: TypeRecord, value?: NumberValue | BigIntValue): boolean {
  const accepts = (member: TypeRecord) => {
    if (member.Kind === 'literal') {
      return (member.Value instanceof NumberValue || member.Value instanceof BigIntValue) && (!value || SameValue(member.Value, value));
    }
    return member.Kind === 'primitive' && ((member.Name === 'number' && !(value instanceof BigIntValue))
      || (member.Name === 'bigint' && !(value instanceof NumberValue)));
  };
  return type.Kind === 'union' ? type.Members.some(accepts) : accepts(type);
}

/** A fixed numeric pattern and its application argument use the same admitted value. */
export function admitNumericPattern(argument: TypeRecord, domain?: TypeRecord | null): TypeRecord {
  if (argument.Kind !== 'literal' || !(argument.Value instanceof NumberValue)) return argument;
  if (domain?.Kind !== 'primitive' || !['int', 'uint', 'float16', 'float32', 'float64'].includes(domain.Name)
    || (domain.Name === 'int' || domain.Name === 'uint') && typeof domain.Arguments[0] !== 'number') return argument;
  const value = argument.Value.value;
  if (!fitsNumericType(value, domain.Name, domain.Arguments)) return argument;
  const converted = wrapToType(value, domain);
  if (typeof converted === 'number' && Number.isFinite(value) && !Number.isFinite(converted)) return argument;
  return { ...argument, Value: new TypedNumberValue(converted, domain), Base: domain };
}

/** A domain where direct literal inference needs no application of a
 * builder, user code, or inspection of an object's current contents. */
export function scalarDomain(t: TypeRecord): boolean {
  if (t.Kind !== 'primitive') return false;
  const name = t.Name;
  return name === 'string' || name === 'boolean' || name === 'bigint' || name === 'number'
    || name === 'float16' || name === 'float32' || name === 'float64'
    || ((name === 'int' || name === 'uint') && typeof t.Arguments[0] === 'number');
}

// Only an adaptable Number literal can take a new domain. In particular,
// uint16(2) supplies a different singleton from uint8(2).
export function scalarContribution(actual: TypeRecord, constraint: TypeRecord): TypeRecord {
  return actual.Kind === 'literal' && !actual.FixedNumericDomain ? admitNumericPattern(actual, constraint) : actual;
}

import { AssignScalarRests, ScalarRestsAccept, ScalarRestMember, ScalarRestOwner, ScalarRestValues, ScalarRestGuardsAccept, ScalarRestLengthAllowed, type ScalarRestPattern } from '../type-system/scalar-rests.mts';
import { CarriedTypeRecordOf, DefaultValueOf, RuntimeTypeOf } from '../type-system/runtime.mts';
import { TupleBackingLength, TupleStorageTypeAt, TupleResizePreserves, type TupleStorageShape } from '../type-system/tuple-storage.mts';
import { ClassImplements, IsSubtype } from '../type-system/relations.mts';
import { resolveOverload, resolveOverloadByTypes, type OverloadSignature } from '../type-system/overloads.mts';
import { displayType, anyType, type TypeRecord } from '../type-system/records.mts';
import { ObjectValue, ReferenceValue, Value, type Descriptor } from '../value.mts';
import { Q, EnsureCompletion, type ThrowCompletion } from '../completion.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import { RequireType, ConvertValue, ScalarRestConversionApplicable, LookupClassOperator } from './runtime-types.mts';
import { SameValue, Throw, isDecimalObject, isRationalObject, isFloat128Object, OrdinaryConversionClass, OrdinaryConversionSource, OrdinaryNominalPath, IsValueTypeClass, ConstructSelectedOrdinaryConstructor, Call, IsCallable, IsConstructor, AcquireNominalPrototype, OrdinarySourceConversions, OrdinaryInboundConversions, OrdinaryConstructors } from '#self';

type Convert = (value: Value, type: TypeRecord) => ValueEvaluator;
export type ScalarRestItem = { value?: Value, convert?: boolean };
type Candidate = { value?: Value, execute?: () => ValueEvaluator, error?: ThrowCompletion };
type Admission = { parameter: TypeRecord } | { failure: ThrowCompletion } | { structural: true } | { unsupported: true } | undefined;
type Planned = { candidate: Candidate } | { failure: ThrowCompletion } | { unsupported: true } | undefined;

function classParameterMember(value: ObjectValue, type: TypeRecord & { Kind: 'nominal' }, prototype: ObjectValue, source?: TypeRecord): boolean | undefined {
  const path = OrdinaryNominalPath(value, prototype);
  if (path === undefined) return undefined;
  // Distinct applied prototypes can be related by declared variance or by
  // an instantiated base. Only a class found on this ordinary path is evidence.
  return path !== null || (!!type.Arguments.length && !!source && IsSubtype(source, type, []));
}

/** Pure declaration-context parameter admission. Unknown effectful checks are
 * distinguished from a proved inapplicable parameter: they cannot justify
 * falling through to a lower-precedence conversion form. */
function* ordinaryParameterAdmission(value: Value, source: TypeRecord | undefined, fn: Value, declared?: TypeRecord, allowOptional = false): PlainEvaluator<Admission> {
  const formals = (fn as { FormalParameters?: readonly {
    type: string, Initializer?: unknown, TypeAnnotation?: unknown, Ref?: boolean, Optional?: boolean,
  }[] }).FormalParameters;
  if (formals?.length !== 1) return undefined;
  if (formals[0]!.Ref || formals[0]!.type === 'BindingRestElement') return undefined;
  if (formals[0]!.type !== 'SingleNameBinding'
      || (!allowOptional && (formals[0]!.Initializer || formals[0]!.Optional))) return { unsupported: true };
  const parameter = declared?.Kind === 'function' && declared.Signatures.length === 1
    ? declared.Signatures[0]!.Parameters[0] : undefined;
  if (parameter?.Ref || parameter?.Rest) return undefined;
  if ((!allowOptional && parameter?.Optional) || (formals[0]!.TypeAnnotation && !parameter)) return { unsupported: true };
  const target = parameter?.Type ?? anyType;
  if (target.Kind !== 'any') {
    if (target.Kind !== 'primitive' && target.Kind !== 'nominal') return { unsupported: true };
    if (target.Kind === 'nominal' && IsValueTypeClass(target)) return { unsupported: true };
    // A supplied undefined selects ordinary optional/default binding. This
    // proof does not evaluate a default; its declaration-time validation and
    // selected parameter binding retain their ordinary rules.
    if (allowOptional && value === Value.undefined && (parameter?.Optional || formals[0]!.Initializer || formals[0]!.Optional)) {
      return { parameter: target };
    }
    if (target.Kind === 'nominal' && value instanceof ObjectValue) {
      if (target.Declaration.type === 'InterfaceDeclaration') {
        if (!source) return { unsupported: true };
        // Only a declared relation contributes to ordinary class ranking.
        // A sole structural boundary retains its general receiving operation.
        return ClassImplements(source, target.Declaration, target) ? { parameter: target } : { structural: true };
      }
      const prototype = OrdinaryConversionClass(target)?.prototype;
      if (prototype) {
        const admitted = classParameterMember(value, target, prototype, source);
        // An ordinary nonmember rules out this direct parameter. Trying to
        // manufacture its type would require a second user conversion.
        if (admitted === undefined) return { unsupported: true };
        return admitted ? { parameter: target } : undefined;
      }
    }
    if (!ScalarRestMember(value, target)) {
      if (!pureScalarConversion(value, target, RequireType)) {
        return target.Kind === 'primitive' && !ScalarRestConversionApplicable(value, target, RequireType)
          ? undefined : { unsupported: true };
      }
      const admitted = EnsureCompletion(yield* RequireType(value, target));
      if (admitted.Type === 'throw') return { failure: admitted };
      if (admitted.Type !== 'normal' || !ScalarRestMember(admitted.Value, target)) return undefined;
    }
  }
  return { parameter: target };
}

/** Preserve one selected callable and its receiver/argument. A completed
 * selected conversion establishes its own exact obligation. */
function nominalOperation(type: TypeRecord & { Kind: 'nominal' }, prototype: ObjectValue, execute: () => ValueEvaluator): Candidate {
  return { execute: function* () {
    const result = Q(yield* execute());
    if (!(result instanceof ObjectValue) || !classParameterMember(result, type, prototype, type.Arguments.length ? OrdinaryConversionSource(result) : undefined)) return Throw.TypeError('$1', Value('a conversion returned a value outside its selected target'));
    Q(AcquireNominalPrototype(result, type));
    return result;
  } };
}

export function* PlanOrdinaryNominalConversion(value: Value, type: TypeRecord, sourceType?: TypeRecord): PlainEvaluator<Planned> {
  // Non-rest value-class targets use the same selection proof. Their selected
  // operators already enforce return copying; scalar-rest domains still exclude
  // these targets, and value-class parameters retain their separate proof gate.
  if (type.Kind !== 'nominal' || value instanceof ReferenceValue) return { unsupported: true };
  const targetClass = OrdinaryConversionClass(type);
  if (!targetClass) return { unsupported: true };
  const from = sourceType ?? OrdinaryConversionSource(value);
  if (type.Arguments.length && !from) return { unsupported: true };
  let structural = false;
  let failure: ThrowCompletion | undefined;
  const { constructor: ctor, prototype } = targetClass;
  if (ctor && IsConstructor(ctor)) {
    const constructors = OrdinaryConstructors(ctor);
    if (!constructors) return { unsupported: true };
    const applicable: OverloadSignature[] = [];
    for (const entry of constructors) {
      const admission = Q(yield* ordinaryParameterAdmission(value, from, entry.Function, entry.Signature, true));
      if (admission && 'unsupported' in admission) return admission;
      if (admission && 'structural' in admission) structural = true;
      if (admission && 'failure' in admission) failure ??= admission.failure;
      if (admission && 'parameter' in admission) {
        const parameters = entry.Signature?.Kind === 'function' ? entry.Signature.Signatures[0]?.Parameters : undefined;
        applicable.push({ Function: entry.Function, Untyped: parameters === undefined,
          Parameters: parameters ?? [{ Name: '', Type: admission.parameter, Optional: false, Rest: false }] });
      }
    }
    // Use the ordinary call ranking after pure admission has removed failed
    // candidates. Arity-only selection, first-declaration selection and a
    // separate subtype-only constructor ranking would disagree with new C(v).
    const selected = from ? resolveOverloadByTypes(applicable, [from]) : resolveOverload(applicable, [value]);
    if (selected.Kind === 'ambiguous') return { candidate: { error: Throw.TypeError('$1', Value('ambiguous converting constructor for the selected target')) } };
    if (selected.Kind === 'resolved') {
      const body = selected.Signature.Function;
      return { candidate: nominalOperation(type, prototype, function* (): ValueEvaluator {
        return Q(yield* ConstructSelectedOrdinaryConstructor(ctor, [value], body));
      }) };
    }
  }
  const source = OrdinarySourceConversions(value, type).filter((entry) => IsCallable(entry.Function));
  if (source.length > 1) return { candidate: { error: Throw.TypeError('$1', Value('ambiguous source conversion for the selected target')) } };
  if (source.length === 1) {
    const fn = source[0]!.Function;
    return { candidate: nominalOperation(type, prototype, function* (): ValueEvaluator {
      return Q(yield* Call(fn, value, []));
    }) };
  }
  const inbound: { fn: Value, parameter: TypeRecord }[] = [];
  for (const entry of OrdinaryInboundConversions(type, prototype)) {
    if (!IsCallable(entry.Function)) continue;
    const admission = Q(yield* ordinaryParameterAdmission(value, from, entry.Function, entry.Signature));
    if (admission && 'unsupported' in admission) return admission;
    if (admission && 'parameter' in admission) inbound.push({ fn: entry.Function, parameter: admission.parameter });
    if (admission && 'structural' in admission) structural = true;
    if (admission && 'failure' in admission) failure ??= admission.failure;
  }
  const best = inbound.filter((a) => !inbound.some((b) => IsSubtype(b.parameter, a.parameter, []) && !IsSubtype(a.parameter, b.parameter, [])));
  if (best.length > 1) return { candidate: { error: Throw.TypeError('$1', Value('ambiguous inbound conversion for the selected target')) } };
  if (best.length === 1) {
    const fn = best[0]!.fn;
    return { candidate: nominalOperation(type, prototype, function* (): ValueEvaluator {
      return Q(yield* Call(fn, Value.undefined, [value]));
    }) };
  }
  return failure ? { failure } : structural ? { unsupported: true } : undefined;
}

/** These real numeric values use ObjectValue only as an interpreter
 * representation. Their intrinsic payload conversions are pure; ordinary
 * objects, metadata and a potentially selected class operator are not. */
function pureScalarConversion(value: Value, type: TypeRecord, convert: Convert, explicit = convert === ConvertValue): boolean {
  if (type.Kind !== 'primitive') return false;
  const carried = CarriedTypeRecordOf(value);
  if (value instanceof ReferenceValue || (carried !== undefined && carried.Kind !== 'primitive')) return false;
  if (!(value instanceof ObjectValue)) return true;
  if (!isDecimalObject(value) && !isRationalObject(value) && !isFloat128Object(value)) return false;
  // These explicit cases return through the intrinsic payload path before
  // CheckedConvertValue's class-operator fallback. An unrelated operator must
  // not turn a pure, failed candidate into a selected effectful conversion.
  if (explicit && type.Kind === 'primitive'
      && ['string', 'boolean', 'number', 'bigint', 'int', 'uint', 'float16', 'float32', 'float64'].includes(type.Name)) return true;
  return LookupClassOperator(value, `convert ${displayType(type)}`) === null;
}

/** Pure intrinsic scalar computations may be retained. User conversion code is
 * only classified here and runs once, after assignment has been selected. */
export function* ConvertScalarRestItems(patterns: readonly ScalarRestPattern[], items: readonly ScalarRestItem[],
  convert: Convert, accepts: (index: number, type: TypeRecord, value?: Value) => boolean = () => true,
  explicit = convert === ConvertValue): PlainEvaluator<Value[]> {
  const unchanged = AssignScalarRests(patterns, items.length, (i, type) => items[i]!.value !== undefined
    && ScalarRestMember(items[i]!.value!, type) && accepts(i, type, items[i]!.value),
  (i, _chosen, required) => ScalarRestMember(items[i]!.value!, required));
  if (unchanged) return items.map((item) => item.value!);
  const types = [...new Set(patterns[0]!.map((run) => run.Type))];
  const candidates: Map<TypeRecord, Candidate>[] = [];
  let failure: ThrowCompletion | undefined;
  for (const item of items) {
    const row = new Map<TypeRecord, Candidate>();
    const retain = (type: TypeRecord, value?: Value) => {
      if (accepts(candidates.length, type, value)) row.set(type, { value });
    };
    for (const type of types) {
      if (item.value === undefined) {
        // Nominal defaults require selected effectful planning, outside this
        // already-admitted identity-class specialization.
        if (type.Kind === 'nominal') continue;
        const value = Q(yield* DefaultValueOf(type));
        if (value !== undefined) retain(type, value);
      } else if (ScalarRestMember(item.value, type)) retain(type, item.value);
      else if (item.convert) {
        if (type.Kind === 'nominal') {
          const candidate = Q(yield* PlanOrdinaryNominalConversion(item.value, type));
          if (candidate && 'failure' in candidate) failure ??= candidate.failure;
          else if (candidate && 'candidate' in candidate && accepts(candidates.length, type)) row.set(type, candidate.candidate);
        } else if (pureScalarConversion(item.value, type, convert, explicit)) {
          const result = EnsureCompletion(yield* convert(item.value, type));
          if (result.Type === 'normal' && ScalarRestMember(result.Value, type)) retain(type, result.Value);
          else if (result.Type === 'throw') failure ??= result;
        } else if (ScalarRestConversionApplicable(item.value, type, convert, explicit)) retain(type);
      }
    }
    candidates.push(row);
  }
  const selected = AssignScalarRests(patterns, items.length, (i, type) => candidates[i]!.has(type), (i, chosen, required) => {
    const value = candidates[i]!.get(chosen)?.value;
    return value === undefined ? IsSubtype(chosen, required, []) : ScalarRestMember(value, required);
  });
  if (!selected) return failure ?? Throw.TypeError('no ordered scalar rest assignment admits the sequence');
  // Ambiguity is a selected applicability error, diagnosed before any user
  // conversion runs; it is not permission to retry a less-greedy assignment.
  for (let i = 0; i < selected.length; i += 1) {
    const error = candidates[i]!.get(selected[i]!)!.error;
    if (error) return error;
  }
  const values: Value[] = [];
  for (let i = 0; i < selected.length; i += 1) {
    const type = selected[i]!;
    const candidate = candidates[i]!.get(type)!;
    let value = candidate.value;
    if (value === undefined) {
      if (candidate.execute) {
        value = Q(yield* candidate.execute());
      } else {
        value = Q(yield* convert(items[i]!.value!, type));
      }
    }
    if (!ScalarRestMember(value, type)) return Throw.TypeError('a scalar conversion returned a value outside its selected rest');
    values.push(value);
  }
  if (!patterns.every((pattern) => ScalarRestsAccept(pattern, values))) {
    return Throw.TypeError('conversion effects invalidated the completed rest sequence');
  }
  return values;
}

/** Retain data rather than replaying property Gets. Reentrant changes to any
 * consulted element or acquired guard invalidate this receiving operation. */
export function* PrepareScalarRestValues(object: ObjectValue, length: number,
  supplied: ReadonlyMap<number, Descriptor>, converting: boolean | ReadonlySet<number>): PlainEvaluator<Value[] | undefined> {
  const owner = ScalarRestOwner(object);
  const guards = owner.ScalarRestGuards;
  if (!guards?.length) return undefined;
  const oldLength = TupleBackingLength(owner);
  const old = ScalarRestValues(owner, oldLength);
  if (!old) return Throw.TypeError('a scalar rest guard requires initialized own data elements');
  const items = Array.from({ length }, (_, index): ScalarRestItem => supplied.has(index)
    ? { value: supplied.get(index)!.Value, convert: converting === true || (converting !== false && converting.has(index)) }
    : { value: old[index] });
  const backing = owner as typeof owner & { TypedTuple?: TupleStorageShape, TypedElement?: TypeRecord,
    TypedProperties?: Map<string, { TypeRecord: TypeRecord }> };
  const tuple = backing.TypedTuple;
  const element = backing.TypedElement;
  if (!ScalarRestLengthAllowed(owner, length) || (tuple && !TupleResizePreserves(tuple, oldLength, length))) {
    return Throw.TypeError('scalar rest resize would change a surviving position contract or required count');
  }
  const values = Q(yield* ConvertScalarRestItems(guards, items, RequireType, (index, type, value) => {
    const targets = [tuple ? TupleStorageTypeAt(tuple, index, length) : undefined, element,
      backing.TypedProperties?.get(String(index))?.TypeRecord].filter((target): target is TypeRecord => target !== undefined);
    return targets.every((target) => IsSubtype(type, target, []) || (value !== undefined && IsSubtype(RuntimeTypeOf(value), target, [])));
  }));
  const now = ScalarRestValues(owner, oldLength);
  if (owner.ScalarRestGuards !== guards || backing.TypedTuple !== tuple || backing.TypedElement !== element || TupleBackingLength(owner) !== oldLength
      || !now || old.some((value, i) => !SameValue(value, now[i]!))) {
    return Throw.TypeError('scalar rest backing changed during conversion');
  }
  if (!ScalarRestGuardsAccept(owner, values)) return Throw.TypeError('the converted sequence violates its scalar rest guards');
  return values;
}

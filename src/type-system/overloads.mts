// Function overload resolution.
//
// A name declared by more than one function signature resolves, at each call, to
// the one signature whose parameter list best fits the argument values. This file
// holds the resolution itself: a description of one signature's parameters and
// arity, the viability filter that discards signatures an argument list cannot
// satisfy, and the ranking that chooses among the viable ones. See the spec's
// overload-resolution and literal-overload-ranking clauses.

import type { ParseNode } from '../parser/ParseNode.mts';
import { BigIntValue, JSStringValue, NumberValue, ObjectValue, ReferenceValue, Value } from '../value.mts';
import { IsCallable, IsConstructor, SameValue } from '../abstract-ops/testing-comparison.mts';
import { GetValue } from '../abstract-ops/reference-operations.mts';
import { PlanOrdinaryNominalConversion } from '../abstract-ops/scalar-rest-storage.mts';
import { DecimalFromDouble, DecimalPartsInRange } from '../intrinsics/Decimal.mts';
import { rationalAdmitsNumber } from '../intrinsics/Rational.mts';
import { DeclaredReferenceLocationType } from '../abstract-ops/argument-distribution.mts';
import { Q } from '../completion.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { OrdinaryConversionSource } from './ordinary-conversions.mts';
import { joinTypes } from './logical-types.mts';
import { isFloatTypeName } from './numeric-signatures.mts';
import { isTemplateArgumentType, templateArgumentTypeOf, templateMembersType } from './template-argument.mts';
import type { ParameterRecord, SignatureRecord, TypeParameterRecord, TypeRecord, NarrowingRecord } from './records.mts';
import { CompositeMembership, HasCompositeSingleton, MayMatchComposite, PossibleCompositeMembership, type CompositeInput } from './composite-membership.mts';
import { compositeShapeOf, AbstractMethodDeclaration, ImplementedAbstractMethods, MethodContractDeclaration, anyType, declaredConstraintOf, mentionsTypeParameter, parameterArgumentType, propertyKeyValue, substituteFreeTypeParameters } from './records.mts';
import { bindTypeParametersFromArguments } from './type-parameters.mts';
import type { ArgumentValues } from './unify.mts';
import { IsWrittenNumberArgument, FreshArgumentOf } from './result-dependencies.mts';
import { admitNumericPattern, bigIntNumericFit, scalarContribution, decimalWidthOf, hasPlainNumericMember, isNumericValueType } from './literal-fit.mts';
import { fixedResultBindings, directOverloadBindings, directResultBindings, excludedBySpecialization, nominalClass, scalarConstraint } from './direct-overload-inference.mts';
import { TupleStorageShapeOf, TupleStorageSatisfies, type TupleStorageShape } from './tuple-storage.mts';
import { slotReceiving } from './sequence-assignment.mts';
import type { RankedRun } from './counted-refinement.mts';
import { PlanReferenceArguments, admitsMissingValue, type ArgumentPlacement } from './reference-rest.mts';
import { BindNamedArguments, SameArgumentPlacement, EmptyReferenceRunsOf, PositionalReferenceRuns, ReferenceRunsAdmitted, type ArgumentItem } from './named-arguments.mts';
import { AreDisjoint, ArrayWithMembers, ClassImplements, ClassValueFitsInterface, InterfaceExtends, IsAssignable, IsSubtype, SameType, SameTypeStructural } from './relations.mts';
import { RuntimeTypeOf, OrdinaryLibraryEvidence, ConstraintAdmits, IsConversionTargetContext, fitsNumericType, IsOfType, OrdinaryMemberEvidence, OrdinaryDataReadSupported } from './runtime.mts';

/**
 * One parameter of a signature, as overload resolution reads it.
 *
 * This was a second parameter model, carrying
 * Type/Optional/Rest/HasDefault where the type system's SignatureRecord carried
 * bare types. It is now the one model. HasDefault is gone: a defaulted parameter
 * IS an optional one by #sec-signature-records, and keeping the two apart is
 * what let a signature be optional in one file and defaulted in another.
 */
export type OverloadParameter = ParameterRecord;

/**
 * A signature as a candidate for resolution: its parameters and the concrete
 * function that implements it. The function is what a winning signature calls.
 */
export interface OverloadSignature {
  readonly View?: SignatureRecord;
  readonly TypeParameters?: readonly TypeParameterRecord[];
  readonly Parameters: readonly OverloadParameter[];
  readonly Function: Value;
  /**
   * proposal-runtime-types #sec-overloading-on-return-type: "a signature is
   * identified by its return type as well as its parameter types". The return
   * type filters candidates by context before their arguments are ranked.
   */
  readonly ReturnType?: TypeRecord;
  readonly Narrows?: readonly NarrowingRecord[];
  /**
   * #sec-overload-resolution: a signature with no annotation anywhere is a
   * CATCH-ALL. It ranks last and, being untyped, is viable for any argument
   * list - the clause's own example is that with `function f() {}` beside
   * `function f(a: uint8) {}`, `f(1)` takes the typed row on rank while
   * `f(1, 2)` takes the untyped one, "since the typed signature's arity does
   * not accept two arguments and it is not viable". Neither the run time nor
   * the checker implemented that: both answered "no overload matches" for the
   * two-argument call. Declaring a return type is what makes a
   * zero-parameter function typed.
   */
  readonly Untyped?: boolean;
}

/**
 * The parameters of a concrete function declaration, described for resolution.
 * Reads the same FormalParameters the parameter-enforcement pass reads: a
 * SingleNameBinding contributes its annotation (or `any`), its `Optional` flag,
 * and whether it has an Initializer (a default); a BindingRestElement contributes
 * a rest parameter. The type of a rest parameter is the array element type it
 * declares, but resolution only needs its position and that it absorbs the tail,
 * so the element type is not required here.
 */
/** A parameter's declared name, for the records the type system now carries. */
function parameterName(p: ParseNode): string {
  const seek = (n: unknown): string => {
    const node = n as { type?: string, name?: string, BindingIdentifier?: unknown, BindingElement?: unknown };
    if (!node || typeof node !== 'object') {
      return '';
    }
    if (node.type === 'BindingIdentifier' && typeof node.name === 'string') {
      return node.name;
    }
    return seek(node.BindingIdentifier) || seek(node.BindingElement) || '';
  };
  return seek(p);
}

export function describeParameters(
  formals: readonly ParseNode[],
  typeOf: (annotation: ParseNode.TypeAnnotation) => TypeRecord,
): OverloadParameter[] {
  const params: OverloadParameter[] = [];
  for (const p of formals) {
    const node = p as {
      type?: string,
      TypeAnnotation?: ParseNode.TypeAnnotation | null,
      Optional?: boolean,
      Ref?: boolean,
      Initializer?: unknown,
      BindingElement?: { Initializer?: unknown },
    };
    const name = parameterName(p);
    if (node.type === 'BindingRestElement') {
      // The rest's own annotation is read elsewhere; resolution needs its
      // position and that it absorbs a run, which is what Rest says.
      params.push({
        Name: name, Type: node.TypeAnnotation ? typeOf(node.TypeAnnotation) : anyType, Optional: false, Rest: true, Ref: node.Ref === true,
      });
      continue;
    }
    const annotation = node.TypeAnnotation;
    const type = annotation ? typeOf(annotation) : anyType;
    const hasDefault = node.Initializer !== undefined && node.Initializer !== null;
    params.push({
      Name: name, Type: type, Optional: node.Optional === true || hasDefault, DeclaredDefault: hasDefault, Rest: false, Ref: node.Ref === true,
    });
  }
  return params;
}

/**
 * The reflected arity counts the parameters up to the
 * first that is optional, defaulted, or rest. It is the signature's contribution
 * to the overloaded function's `length`.
 */
export function minimumArity(params: readonly OverloadParameter[]): number {
  let n = 0;
  for (const p of params) {
    if (p.Optional || p.Rest) {
      break;
    }
    n += 1;
  }
  return n;
}

/**
 * Assign a call's argument types to a signature's parameters, or null where no
 * assignment admits them all.
 *
 * Per #sec-bindarguments. Viability WAS an
 * arity count: at least the minimum, and no more than the parameter count
 * unless the last parameter was a rest. Ordinary fixed lists with at most a
 * trailing value rest bind supplied arguments in order. A non-final or
 * reference rest needs the type-directed distribution.
 */
/**
 * Exported for the CALL CHECK, which asks the same question this file's
 * overload ranking does: which parameter receives each argument, for a signature
 * whose rests may be non-final or several.
 *
 * One assignment operation, not two. A checker that mapped arguments its own way
 * would be a second thing to disagree with the run time - and the run time's own
 * path calls `SequenceAssignment`, which this wraps.
 */
export function assignArguments(params: readonly OverloadParameter[], argTypes: readonly TypeRecord[], placement: ArgumentPlacement = 'named'): number[] | null {
  const restCount = params.filter((p) => p.Rest).length;
  if (placement === 'positional' && !params.slice(0, -1).some((p) => p.Rest) && !params.some((p) => p.Rest && p.Ref)) {
    if ((argTypes.length > params.length && !params.at(-1)?.Rest)
        || params.slice(argTypes.length).some((p) => !p.Optional && !p.Rest && !admitsMissingValue(p))) return null;
    return params.map((p, i) => p.Rest ? Math.max(0, argTypes.length - i) : Number(i < argTypes.length));
  }
  if (placement === 'named' && restCount <= 1 && !params.some((p) => p.Rest && p.Ref)) {
    // The familiar rule, stated as an assignment so that both callers read the
    // same shape: fixed parameters take one each, the rest takes what is left
    // after the parameters that follow it are satisfied.
    if (argTypes.length < minimumArity(params)) {
      return null;
    }
    const restIndex = params.findIndex((p) => p.Rest);
    if (restIndex === -1) {
      if (argTypes.length > params.length) {
        return null;
      }
      return params.map((_p, i) => (i < argTypes.length ? 1 : 0));
    }
    const after = params.length - restIndex - 1;
    const taken = argTypes.length - restIndex - after;
    if (taken < 0) {
      return null;
    }
    return params.map((_p, i) => {
      if (i < restIndex) {
        return 1;
      }
      if (i === restIndex) {
        return taken;
      }
      return 1;
    });
  }
  return PlanReferenceArguments(params, placement).assign(argTypes.length, (i, target, byReference, optional) => {
    const source = argTypes[i];
    if (optional && !byReference && target.Kind !== 'reference' && source.Kind === 'primitive' && source.Name === 'undefined') return true;
    if (byReference || target.Kind === 'reference') {
      if (source.Kind === 'any') return true;
      if (source.Kind !== 'reference') return false;
      const wanted = target.Kind === 'reference' ? target.Target : target;
      if (source.Target.Kind === 'any' || wanted.Kind === 'any') return true;
      // Closed borrowed storage is invariant. Open generic contributions still
      // participate in inference; this partition is not a liveness proof.
      if (!mentionsTypeParameter(wanted) && !mentionsTypeParameter(source.Target)) return SameType(source.Target, wanted);
      return argumentTier(source.Target, wanted) !== null;
    }
    return argumentTier(source.Kind === 'reference' ? source.Target : source, target) !== null;
  });
}

/** The match tier of one argument against one parameter, or null if it does not fit. */
const enum Tier {
  // Lower is better. The argument's type is exactly the parameter's type.
  Exact = 0,
  // The argument's type is not the parameter's and refines it by declaration
  // while having its shape exactly: `interface B extends A {}` against `A`.
  // #sec-resolveoverload: a type that refines the parameter's type matches
  // above one that only satisfies it structurally.
  Refines = 0.5,
  // #table-argument-match-ranks rank 2: the argument satisfies a ~nominal~
  // parameter type STRUCTURALLY, being neither that type nor a refinement of
  // it. An interface and a structurally identical alias are mutually assignable,
  // so both scored Exact and every call between them was ambiguous; this is the
  // rank that separates "has the shape exactly" from "has the members an
  // interface asks for".
  StructuralNominal = 1,
  // An untyped literal argument taking the parameter's type (literal-overload-ranking).
  Literal = 2,
  // The argument is assignable to the parameter by an ordinary widening.
  Assignable = 3,
  // The argument is a ~nominal~ type that reaches a ~nominal~ interface
  // parameter only through its structure, having declared no relation to it.
  // #sec-resolveoverload: a class or interface that declares the relation "is
  // not made to lose to an unrelated structural signature".
  // #sec-readonly-span-type: an array or a `Span` LENT to a read-only window.
  // The coercion to `Span` is the nearer match, since it gives up nothing, so
  // between a `Span.<T>` and a `ReadonlySpan.<T>` parameter those arguments
  // select `Span`. A `ReadonlySpan` argument can only select the second.
  Lent = 3.25,
  StructuralWidening = 3.5,
  // A provisional rank for placement and for inference that needs evidence
  // outside the directly bound, fixed by-value fragment.
  Generic = 4,
  // A declared conversion at a by-value parameter (argument match rank 4).
  DeclaredConversion = 4.5,
  // The parameter is the `any` type: an untyped catch-all that accepts anything.
  CatchAll = 5,
  // Used only to place a potential construct receiver, never compared as a rank.
  DeferredStructure = 6,
}

/** Check an intrinsic scalar boundary against the Number already evaluated.
 * No candidate is called or converted to discover its viability. */
export function evaluatedNumberFits(value: NumberValue, target: TypeRecord & { Kind: 'primitive' }): boolean {
  if (target.Name === 'number') return true;
  // RequireType receives the evaluated Number here, even above 2**53.
  if (target.Name === 'bigint') return Number.isInteger(value.value);
  if (target.Name === 'rational') return rationalAdmitsNumber(value, target);
  if (target.Name === 'complex') {
    const component = target.Arguments[0];
    return component === undefined || (typeof component !== 'number' && component.Kind === 'primitive'
      && (component.Name === 'number' || fitsNumericType(value.value, component.Name, component.Arguments)));
  }
  const width = decimalWidthOf(target);
  if (width !== undefined) {
    if (!Number.isFinite(value.value)) return true;
    const parts = DecimalFromDouble(value.value, width);
    return parts !== undefined && DecimalPartsInRange(parts, width);
  }
  return fitsNumericType(value.value, target.Name, target.Arguments);
}

/** #sec-user-defined-operators: every numeric type can select an index accessor. */
export function IsNumericIndexType(type: TypeRecord): boolean {
  if (type.Kind === 'literal' || type.Kind === 'parameterized') return IsNumericIndexType(type.Base);
  if (type.Kind === 'union') return type.Members.length > 0 && type.Members.every(IsNumericIndexType);
  if (type.Kind === 'nominal' && type.EnumMembers && type.Base) return IsNumericIndexType(type.Base);
  return isNumericValueType(type) || (type.Kind === 'primitive' && type.Name === 'vector');
}

/**
 * Whether a literal argument's VALUE fits a numeric value type: the integer
 * families check their range, and every other numeric family is representable
 * enough for a DISTRIBUTION - the binding's conversion is the exact judgment,
 * and it runs after. A non-numeric literal value answers false.
 */
function literalValueFitsNumeric(argType: TypeRecord, paramType: TypeRecord): boolean {
  if (paramType.Kind !== 'primitive') {
    return false;
  }
  const v = (argType as { Value?: unknown }).Value as { numberValue?(): number, bigintValue?(): bigint } | undefined;
  let n: number | bigint | null = null;
  if (v && typeof v.numberValue === 'function') {
    n = v.numberValue(); // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
  } else if (v && typeof v.bigintValue === 'function') {
    n = v.bigintValue(); // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
  }
  if (n === null) {
    return false;
  }
  const bits = (paramType as { Bits?: number }).Bits;
  if ((paramType.Name === 'uint' || paramType.Name === 'int') && typeof bits === 'number') {
    const asInt = typeof n === 'bigint' ? n : (Number.isInteger(n) ? BigInt(n) : null);
    if (asInt === null) {
      return false;
    }
    if (paramType.Name === 'uint') {
      return asInt >= 0n && asInt < (1n << BigInt(bits));
    }
    const half = 1n << BigInt(bits - 1);
    return asInt >= -half && asInt < half;
  }
  return true;
}

/** A retained numeric payload is available for singleton admission. Direct
 * inference and ordinary matches use its established domain. */
function establishedNumericDomain(type: TypeRecord): TypeRecord {
  // A choice of plain literals has one domain for generic ranking. Keep
  // the original union for matching narrower written alternatives.
  if (type.Kind === 'union') {
    const first = type.Members[0];
    if (first?.Kind === 'literal' && first.Base.Kind === 'primitive'
        && (first.Base.Name === 'number' || first.Base.Name === 'bigint')
        && type.Members.every((arm) => arm.Kind === 'literal' && SameType(arm.Base, first.Base))) return first.Base;
  }
  return type.Kind === 'literal' && type.FixedNumericDomain && type.Base.Kind === 'primitive'
    && (type.Base.Name === 'number' || type.Base.Name === 'bigint')
    ? type.Base : type;
}

// An evaluated Object can report `any` (an untyped Proxy). Keep that answer
// for generic inference and reflection. During dispatch the object category
// alone cannot establish that it supplies a particular member or class.
const opaqueObjectArgument: TypeRecord = { Kind: 'any' };
const objectCategory: TypeRecord = { Kind: 'object', Properties: [], IndexSignatures: [] };
export const uncontextualizedArgument: TypeRecord = { Kind: 'object', Properties: [], IndexSignatures: [] };

function runtimeArgumentType(value: Value): TypeRecord {
  const type = templateArgumentTypeOf(value) ?? RuntimeTypeOf(value);
  return value instanceof ObjectValue && type.Kind === 'any' ? opaqueObjectArgument : type;
}

function acceptsOpaqueObject(target: TypeRecord): boolean {
  switch (target.Kind) {
    case 'any': return true;
    case 'parameter': return !target.Constraint || acceptsOpaqueObject(target.Constraint);
    case 'object': return !target.Properties.length && !target.IndexSignatures.length;
    case 'nominal': {
      const shape = target.Structure;
      return target.LibraryName === undefined && target.Declaration.type === 'InterfaceDeclaration'
        && shape?.Kind === 'object' && acceptsOpaqueObject(shape);
    }
    case 'union': return target.Members.some(acceptsOpaqueObject);
    case 'intersection': return target.Members.every(acceptsOpaqueObject);
    default: return false;
  }
}

/**
 * The tier at which `argType` (the runtime type of an argument value) matches
 * `paramType`, or null if it is not assignable at all. A parameter typed `any` is
 * the catch-all tier; an exact type identity is the best tier; a literal argument
 * whose base is the parameter type ranks above an ordinary assignable widening,
 * which is the distinction literal-overload-ranking draws.
 */
function argumentTier(argType: TypeRecord, paramType: TypeRecord, describe?: DescribeStructure): Tier | null {
  if (argType === uncontextualizedArgument && paramType.Kind !== 'any' && paramType.Kind !== 'parameter') {
    return acceptsOpaqueObject(paramType) ? Tier.Assignable : null;
  }
  if (argType === opaqueObjectArgument) return acceptsOpaqueObject(paramType) ? argumentTier(objectCategory, paramType) : null;
  const domain = establishedNumericDomain(argType);
  if (domain !== argType && (argType.Kind !== 'union' || paramType.Kind === 'primitive')
      && IsAssignable(domain, paramType)) return argumentTier(domain, paramType);
  // #sec-readonly-span-type: see `Tier.Lent`.
  if (paramType.Kind === 'nominal' && (paramType as { LibraryName?: string }).LibraryName === 'ReadonlySpan'
      && !(argType.Kind === 'nominal' && (argType as { LibraryName?: string }).LibraryName === 'ReadonlySpan')
      && IsAssignable(argType, paramType)) {
    return Tier.Lent;
  }

  if (paramType.Kind === 'any') {
    return Tier.CatchAll;
  }
  // A TYPE PARAMETER of a generic member binds from the argument at the call,
  // so it can participate in placement before its binding is available.
  if (paramType.Kind === 'parameter') {
    if (paramType.Constraint?.Kind === 'family-pattern' && !IsAssignable(argType, paramType.Constraint)) return null;
    return Tier.Generic;
  }
  // Template objects are immutable language-created sequences with exact
  // cooked positions. They may meet an array boundary by checking each value;
  // this is call provenance, not tuple/array storage covariance.
  // A parameter that is an array type with members - `TemplateStringsArray`,
  // an array that also has `raw` - is met by the template object, which has
  // them. It asks for more than a plain array does, so it is the closer match.
  const withMembers = isTemplateArgumentType(argType) && argType.Kind === 'tuple' ? ArrayWithMembers(paramType) : null;
  if (withMembers && argType.Kind === 'tuple') {
    return (withMembers.array.Extent === 'dynamic' || withMembers.array.Extent === argType.Elements.length)
      && argType.Elements.every((element) => IsAssignable(element.Type, withMembers.array.Element))
      && withMembers.members.every((member) => IsAssignable(templateMembersType(), member)) ? Tier.StructuralNominal : null;
  }
  if (isTemplateArgumentType(argType) && argType.Kind === 'tuple' && paramType.Kind === 'array') {
    return (paramType.Extent === 'dynamic' || paramType.Extent === argType.Elements.length)
      && argType.Elements.every((element) => IsAssignable(element.Type, paramType.Element)) ? Tier.Literal : null;
  }
  if (IsAssignable(argType, paramType)) {
    // Exact identity is mutual subtyping: a `Box.<uint8>` is assignable to a
    // `Box.<any>` and back, and is not that type. This is the best tier - EXCEPT
    // where the parameter is a ~nominal~ type the argument is not and does not
    // refine, which is rank 2 rather than rank 1: `{ a: uint8 }` has the shape
    // of `interface I { a: uint8 }` exactly, and mutual subtyping cannot
    // tell that from being the interface, so an interface competing with a
    // structurally identical alias tied and the call was ambiguous.
    if (argType.Kind === 'any' || SameType(argType, paramType)) {
      // Where a ~nominal~ type is on EITHER side, an exact match means identity
      // or refinement, and anything else is the structural rank. SameType is not
      // the test: it compares an interface to its structural form as equal,
      // which is the very equality that made the two signatures tie.
      //
      // Both directions matter, and the asymmetric form of this rule left the
      // mirror case ambiguous - an argument of the interface's own type, or of a
      // class that implements it, tied against a structurally identical alias.
      // The rule is about the RELATION: a match that holds only because the
      // shapes agree ranks below one that holds because a declaration says so.
      const argNominal = argType.Kind === 'nominal';
      const paramNominal = paramType.Kind === 'nominal';
      if (argNominal || paramNominal) {
        const sameDeclaration = argNominal && paramNominal
          && (argType as { Declaration?: unknown }).Declaration === (paramType as { Declaration?: unknown }).Declaration;
        const refines = argNominal && paramNominal
          && ClassImplements(argType, (paramType as { Declaration: ParseNode }).Declaration, paramType);
        const extended = argNominal && paramNominal
          && InterfaceExtends(argType, (paramType as { Declaration: ParseNode }).Declaration, paramType);
        if (sameDeclaration || refines) return Tier.Exact;
        return extended ? Tier.Refines : Tier.StructuralNominal;
      }
      return Tier.Exact;
    }
    // A literal argument assignable to the parameter, where the parameter is the
    // literal's base (or the literal is taking a non-literal type), ranks above a
    // plain widening between two non-literal types.
    if (argType.Kind === 'literal' && paramType.Kind !== 'literal') {
      return Tier.Literal;
    }
    if (argType.Kind === 'nominal' && paramType.Kind === 'nominal'
      && (paramType as { Declaration?: { type?: string } }).Declaration?.type === 'InterfaceDeclaration'
      && (paramType as { LibraryName?: string }).LibraryName === undefined
      && (argType as { LibraryName?: string }).LibraryName === undefined
      && /^(?:Class|Interface)/.test((argType as { Declaration?: { type?: string } }).Declaration?.type ?? '')
      && !ClassImplements(argType, (paramType as { Declaration: ParseNode }).Declaration, paramType)
      && !InterfaceExtends(argType, (paramType as { Declaration: ParseNode }).Declaration, paramType)) {
      return Tier.StructuralWidening;
    }
    return Tier.Assignable;
  }
  // An untyped number argument reports the general `number` type, which is not a
  // structural subtype of a sized numeric parameter, but a typed parameter coerces
  // it just as a single function would. It is viable, at the literal tier: an
  // untyped numeric literal taking the parameter's numeric type. A value
  // already in a sized domain can use only its ordinary type matches above.
  if (argType.Kind === 'primitive' && argType.Name === 'number' && isNumericValueType(paramType)) {
    return Tier.Literal;
  }
  // The checker half: a LITERAL argument - `{Kind: 'literal'}` over a numeric
  // base, which is what
  // `staticType(0)` reports - fell through both arms above against a sized
  // numeric parameter, so `assignArguments` answered 'unmatched' for the
  // README's own multi-rest example and the per-argument check fell back to
  // positions. The literal rule of #sec-literal-propagation admits it WHERE THE
  // VALUE FITS; the range check is what keeps this distribution agreeing with
  // the run time's, whose probe is the conversion itself and refuses 300
  // against a `uint.<8>` element.
  if (argType.Kind === 'literal' && !argType.FixedNumericDomain && argType.Base.Kind === 'primitive'
      && (argType.Base.Name === 'number' || argType.Base.Name === 'bigint') && isNumericValueType(paramType)) {
    return literalValueFitsNumeric(argType, paramType) ? Tier.Literal : null;
  }
  // proposal-runtime-types #sec-interfaces-semantics: an interface is NOMINAL
  // where a class declares it implements one and STRUCTURAL where a value is
  // checked against it - "an object that has the members satisfies an
  // interface-typed position whether or not any class declared it". IsAssignable
  // identifies a nominal target by its declaration, which is the right reading
  // for a class and for a dependent record type, whose `where` predicates a
  // structural comparison cannot judge. For an interface it left an
  // interface-typed parameter viable for NO argument at all, while the same
  // shape written as a structural alias resolved.
  //
  // Judged here rather than in the subtype relation: resolution is the caller
  // that needs the structural reading, and widening the relation would change
  // narrowing and dead-branch analysis with it. This is the same shape as the
  // numeric arm above - a single declaration accepts the argument, so a
  // signature must not be discarded for a reason the single form does not
  // apply. It ranks as an ordinary widening, below an exact match.
  const interfaceShape = paramType.Kind === 'nominal' && paramType.Declaration.type === 'InterfaceDeclaration'
    ? paramType.Structure : undefined;
  if (nominalClass(argType) && argType.LibraryName === undefined && (!interfaceShape || interfaceShape.Kind === 'object')) {
    if (ClassValueFitsInterface(argType, paramType, describe)) return Tier.StructuralWidening;
  } else if (interfaceShape && IsAssignable(argType, interfaceShape)) {
    // A class or interface that declared no relation to the parameter's
    // interface reaches it by structure alone, below one that declared it.
    // A built-in class is the same: a `Set` reaches an interface of the
    // protocol's shape by structure, and `Iterable` because it declares it.
    return argType.Kind === 'nominal' ? Tier.StructuralWidening : Tier.Assignable;
  }
  if (argType.Kind === 'primitive' && argType.Name === 'bigint'
      && paramType.Kind === 'primitive' && (paramType.Name === 'int' || paramType.Name === 'uint')) {
    return Tier.Literal;
  }
  return null;
}

/**
 * The per-argument tiers of a signature against a list of argument types, or null
 * if the signature is not viable for them: its arity must admit the count, and
 * every argument must satisfy its actual receiving contract. Retain that
 * contract for ranking and specificity, including a reference tuple's leaf
 * positions and the owning declared parameter.
 */
type Receiver = NonNullable<ReturnType<ReturnType<typeof PlanReferenceArguments>['match']>>['receivers'];
type RankedSignature = { contributions?: ReadonlyMap<number, TypeRecord>, bindings?: ReadonlyMap<string, TypeRecord>, inferred?: boolean, result?: TypeRecord, omittedPlain?: boolean, sig: OverloadSignature, tiers: Tier[], receivers: Receiver, indices: readonly number[], groups?: readonly number[][] };
type ArgumentNames = readonly Pick<ArgumentItem<unknown>, 'name' | 'referenceRun'>[];
type DescribeStructure = (type: TypeRecord) => TypeRecord | null;
type DeclaredConversionAdmission = (index: number, target: TypeRecord) => boolean;
type NumericArgumentAdmission = (index: number, target: TypeRecord) => boolean | undefined;
/** Per-call evidence for overload resolution. Actual values are supplied
 * only for evaluated arguments. Static payloads cannot confer literal syntax. */
interface ArgumentEvidence {
  admits?: NumericArgumentAdmission;
  contextual?: (index: number, target: TypeRecord) => boolean | undefined;
  established?: (index: number, target: TypeRecord) => boolean;
  literalAt?: (index: number) => boolean;
  /** An evaluated number that the call writes. It ranks as the Number that it is. */
  writtenAt?: (index: number) => boolean;
  values?: readonly Value[];
  singletonAt?: (index: number, constraint: TypeRecord) => TypeRecord | null;
  compositeAt?: (index: number) => CompositeInput | undefined;
  /** Only checked source calls may defer a supplied any. */
  erased?: boolean;
}

/** What an argument's type leaves at an optional parameter, which reads *undefined* as an argument that was left out. */
export function SuppliedTypeOf(type: TypeRecord): TypeRecord {
  if (type.Kind !== 'union') return type;
  const members = type.Members.filter((member) => member.Kind !== 'primitive' || member.Name !== 'undefined');
  if (members.length === type.Members.length) return type;
  return members.length === 1 ? members[0]! : { ...type, Members: members };
}

/** A borrow is invariant at a ref position and decays only at a value position. */
function receivingTier(source: TypeRecord, valueType: TypeRecord, target: TypeRecord, ref: boolean, optional = false, describe?: DescribeStructure): Tier | null {
  const wanted = target.Kind === 'reference' ? target.Target : target;
  if (ref || target.Kind === 'reference') {
    if (source.Kind !== 'reference') return null;
    const location = source.Target;
    if (location.Kind !== 'any' && wanted.Kind !== 'any'
        && !mentionsTypeParameter(location) && !mentionsTypeParameter(wanted) && !SameType(location, wanted)) return null;
    const referent = valueType === opaqueObjectArgument ? anyType : valueType;
    return argumentTier(location.Kind === 'any' ? referent : location, wanted);
  }
  if (optional && valueType.Kind === 'primitive' && valueType.Name === 'undefined') return Tier.Exact;
  return argumentTier(optional ? SuppliedTypeOf(valueType) : valueType, target, describe);
}

type ConstructMemberEvidence = 'known' | 'pending' | 'refuted';
type ConstructEvidenceLookup = (index: number, target: TypeRecord) => ConstructMemberEvidence;

/** Inspect member evidence without invoking ECMAScript code. Only ordinary
 * ranking awards a match rank. A pending check can discharge a bound input. */
function constructMemberEvidence(value: Value, source: TypeRecord, target: TypeRecord,
  visiting = new Map<ObjectValue, Set<TypeRecord>>()): ConstructMemberEvidence {
  const ordinary = () => argumentTier(source, target) !== null ? 'known' : 'refuted';
  if (!(value instanceof ObjectValue)) {
    if (target.Kind === 'literal') return SameValue(value, target.Value) ? 'known' : 'refuted';
    if (target.Kind === 'union') return target.Members.some((m) => constructMemberEvidence(value, source, m, visiting) === 'known') ? 'known' : 'refuted';
    return ordinary();
  }
  if (target.Kind === 'union' || target.Kind === 'intersection') {
    const union = target.Kind === 'union';
    let pending = false;
    for (const member of target.Members) {
      const evidence = constructMemberEvidence(value, source, member, visiting);
      if (union && evidence === 'known') return 'known';
      if (!union && evidence === 'refuted') return 'refuted';
      if (evidence === 'pending') pending = true;
    }
    return pending ? 'pending' : union ? 'refuted' : 'known';
  }
  if (target.Kind === 'nominal' && !target.LibraryName && target.Declaration.type === 'InterfaceDeclaration' && target.Structure) {
    return constructMemberEvidence(value, source, target.Structure, visiting);
  }
  if (target.Kind !== 'object' || (!target.Properties.length && !target.IndexSignatures.length)) return ordinary();
  if ((target.Call && !IsCallable(value)) || (target.Construct && !IsConstructor(value))) return 'refuted';
  // A declared class member or an explicitly carried contract can support
  // comparison even where the eventual read has an observable Get.
  if (source.Kind === 'nominal' || (value as { RuntimeType?: TypeRecord }).RuntimeType) {
    if (ordinary() === 'known') return 'known';
  }
  const active = visiting.get(value) ?? new Set<TypeRecord>();
  if (active.has(target)) return 'known';
  visiting.set(value, active);
  active.add(target);
  try {
    let pending = false;
    for (const member of target.Properties) {
      const key = propertyKeyValue(member.key);
      const input = OrdinaryMemberEvidence(value, key);
      if (input === 'unknown') {
        pending = true;
        continue;
      }
      if (input === 'missing') {
        if (!member.optional) return 'refuted';
        continue;
      }
      const actual = runtimeArgumentType(input);
      const child = constructMemberEvidence(input, actual, member.type, visiting);
      if (child === 'refuted') return 'refuted';
      if (child === 'pending' || value.properties.get(key)?.Enumerable !== Value.true
          || (member.type.Kind === 'literal' && argumentTier(actual, member.type) === null)) pending = true;
    }
    if (target.IndexSignatures.length) {
      if (!OrdinaryDataReadSupported(value)) return 'pending';
      for (const [key, descriptor] of value.properties) {
        const name = key instanceof JSStringValue ? key.stringValue() : key;
        if (descriptor.Enumerable !== Value.true || target.Properties.some((m) => m.key === name)) continue;
        for (const index of target.IndexSignatures) {
          if (constructMemberEvidence(key, runtimeArgumentType(key), index.Key, visiting) === 'refuted') continue;
          const input = OrdinaryMemberEvidence(value, key);
          if (input === 'unknown') {
            pending = true;
            continue;
          }
          if (input === 'missing') continue;
          const child = constructMemberEvidence(input, runtimeArgumentType(input), index.Value, visiting);
          if (child === 'refuted') return 'refuted';
          if (child === 'pending') pending = true;
        }
      }
    }
    return pending ? 'pending' : ordinary();
  } finally {
    active.delete(target);
  }
}

interface ConstructPlacement {
  evidence: ConstructEvidenceLookup;
  allowPending?: boolean;
  shortestFirst?: boolean;
  excludeLeaf?: { index: number, type: TypeRecord };
}

/**
 * #sec-overload-resolution: "A generic signature is viable when its type
 * parameters bind." Where the direct judgment leaves one open, a candidate
 * binds it as a sole signature does (#sec-computed-constraints): from the
 * application of a generic class, the extent of an array, or a signature.
 * *null* where a binding breaks its constraint, and *undefined* where the
 * arguments don't tell.
 */
function ordinaryOverloadBindings(binders: readonly TypeParameterRecord[], written: readonly TypeRecord[],
  supplied: readonly (TypeRecord | null)[], fixed?: ReadonlyMap<string, TypeRecord>, values?: ArgumentValues): ReadonlyMap<string, TypeRecord> | null | undefined {
  const open = binders.filter((binder) => !fixed?.has(binder.Name));
  if (open.some((binder) => binder.Arity || binder.Variadic)) return undefined;
  const bindings = new Map(fixed);
  bindTypeParametersFromArguments(written.map((Type, i) => ({ Type: supplied[i]?.Kind === 'any' ? null : Type })), supplied,
    new Set(open.map((binder) => binder.Name)), bindings, values);
  const declarations = binders.map((binder) => binder.Declaration);
  for (const binder of open) {
    const found = bindings.get(binder.Name) ?? binder.Default;
    if (!found || found.Kind === 'any' || mentionsTypeParameter(found)) return undefined;
    const declared = binder.Constraint ?? (binder.ConstraintNode ? declaredConstraintOf(binder.ConstraintNode) : undefined);
    if (binder.ConstraintNode && !declared) return undefined;
    const constraint = declared && substituteFreeTypeParameters(declared, bindings, declarations);
    if (constraint && mentionsTypeParameter(constraint)) return undefined;
    const bound = binder.Kind === 'value' ? admitNumericPattern(found, constraint) : found;
    if (binder.Kind === 'value' && bound.Kind !== 'literal' || constraint && constraint.Kind !== 'any' && !IsAssignable(bound, constraint)) return null;
    bindings.set(binder.Name, bound);
  }
  return bindings;
}

/** #sec-resolveoverload. A nested input may need a different argument's
 * binding even to test admission. Use only forced source positions. Never
 * inspect a proposed creation, project a member or read a reference here. */
export function dependentCallSignature(sig: OverloadSignature, values: readonly (TypeRecord | null)[], items?: ArgumentNames,
  sources: readonly (TypeRecord | null)[] = values, singletonAt?: ArgumentEvidence['singletonAt'],
  context?: TypeRecord, evidence?: Pick<ArgumentEvidence, 'admits' | 'literalAt' | 'writtenAt'>) {
  const binders = sig.TypeParameters ?? sig.View?.TypeParameters;
  if (!binders?.length) return undefined;
  const scalar = singletonAt && binders.some(scalarConstraint);
  const borrowed = sig.Parameters.some((p) => p.Ref && !p.Rest && p.Type.Kind === 'parameter');
  const confirmed = fixedResultBindings(binders, sig.ReturnType, context);
  if (!scalar && !borrowed && !confirmed && !sig.Parameters.some((p) => p.Type.Kind !== 'parameter' && mentionsTypeParameter(p.Type))) return undefined;
  // What a final rest collects in an array is received at the element type, whatever the count is.
  const collects = (p: ParameterRecord): boolean => p.Type.Kind === 'array' && p.Type.Extent === 'dynamic';
  if (sig.Parameters.some((p, i) => (p.Rest && (i !== sig.Parameters.length - 1 || (mentionsTypeParameter(p.Type) && !collects(p))))
      || ((p.Ref || p.Type.Kind === 'reference') && p.Type.Kind !== 'parameter' && mentionsTypeParameter(p.Type)))) return undefined;
  const placed = placeSignature(sig, values.length, items, () => true);
  if (!placed || placed.omittedPlain) return undefined;
  // Optional slots in the unpinned named subsequence can shift when
  // admission is tested. Such a position cannot establish a binding.
  if (items?.some((item) => item.name !== undefined) && items.some((item) => item.name === undefined)
      && sig.Parameters.some((p) => (p.Optional || p.Initial !== undefined) && !items.some((item) => item.name === p.Name))) return undefined;
  const written = placed.receivers.map((r) => r.type);
  const supplied = placed.indices.map((index, i) => {
    const source = sources[index];
    if (placed.receivers[i].byReference && source?.Kind === 'reference' && source.Target.Kind !== 'any') return source.Target;
    const value = values[index];
    return value?.Kind === 'reference' ? value.Target : value && establishedNumericDomain(value);
  });
  // #sec-computed-constraints. Keep the singleton evidence separate from
  // the domain used to rank every other candidate. Missing evidence cannot
  // select a default, an unrelated overload, or a construction context.
  let contributions: Map<number, TypeRecord> | undefined;
  let excluded = false;
  let pending = false;
  // Fix the expected domain before inspecting nested inputs or comparing
  // invariant locations. Direct contributions still have to fit below.
  const seeds = confirmed ?? directResultBindings(binders, sig.ReturnType, context, written);
  let fixed = seeds && new Map(seeds);
  // Equality with a known location admits exactly one binding. Substitute
  // that contract into every occurrence, including ordinary value positions,
  // so a conflicting argument can eliminate the candidate before dispatch.
  let invariant: Set<string> | undefined;
  if (borrowed) {
    for (const [i, formal] of written.entries()) {
      if (formal.Kind !== 'parameter' || !placed.receivers[i].byReference) continue;
      const source = sources[placed.indices[i]];
      if (source?.Kind !== 'reference' || source.Target.Kind === 'any' || mentionsTypeParameter(source.Target)) continue;
      const binder = binders.find((b) => b.Name === formal.Name && (!formal.CapturedDeclaration || b.Declaration === formal.CapturedDeclaration));
      if (!binder || binder.Kind !== 'type' || binder.Arity || binder.Variadic) continue;
      const constraint = scalarConstraint(binder);
      if (!constraint && (binder.ConstraintNode || (binder.Constraint && binder.Constraint.Kind !== 'any'))) continue;
      if (constraint && !IsAssignable(source.Target, constraint)) excluded = true;
      const prior = fixed?.get(binder.Name);
      if (prior && !SameType(prior, source.Target)) excluded = true;
      (fixed ??= new Map()).set(binder.Name, source.Target);
      (invariant ??= new Set()).add(binder.Name);
    }
  }
  if (scalar) {
    fixed ??= new Map();
    for (const [i, formal] of written.entries()) {
      if (formal.Kind !== 'parameter') continue;
      const binder = binders.find((b) => b.Name === formal.Name && (!formal.CapturedDeclaration || b.Declaration === formal.CapturedDeclaration));
      const constraint = binder && scalarConstraint(binder);
      if (!constraint || !binder || invariant?.has(binder.Name)) continue;
      const source = supplied[i];
      if (!source) return undefined;
      const index = placed.indices[i];
      const ref = placed.receivers[i].byReference;
      const seeded = seeds?.has(binder.Name);
      const singleton = ref ? source : singletonAt(index, constraint);
      if (!singleton && !seeded && IsAssignable(source, constraint)) {
        pending = true;
        continue;
      }
      const contribution = singleton ? scalarContribution(singleton, constraint) : source;
      if (!IsAssignable(contribution, constraint)) excluded = true;
      const prior = fixed.get(binder.Name);
      fixed.set(binder.Name, seeded ? constraint : prior ? joinTypes(prior, contribution) : contribution);
      if (!ref) (contributions ??= new Map()).set(index, contribution);
    }
  }
  // The other direct arguments may independently refute this candidate.
  // Keep the open formals until placement has checked every closed sibling.
  if (pending) return { Parameters: sig.Parameters, pending, excluded, original: new Map<ParameterRecord, ParameterRecord>() };
  const numbers = numbersAt(placed.indices, evidence);
  const bindings = directOverloadBindings(binders, written, supplied, true, fixed, numbers) ?? ordinaryOverloadBindings(binders, written, supplied, fixed, numbers);
  if (bindings === undefined) return undefined;
  if (bindings === null) return { Parameters: sig.Parameters, pending, excluded: true, original: new Map<ParameterRecord, ParameterRecord>() };
  const declarations = binders.map((b) => b.Declaration);
  const original = new Map<ParameterRecord, ParameterRecord>();
  const Parameters = sig.Parameters.map((p) => {
    // An unfixed direct slot keeps its written type until rankDirectBinding,
    // which also handles the ordinary Number default for a source literal.
    if (!mentionsTypeParameter(p.Type)) return p;
    if (!p.Ref && p.Type.Kind === 'parameter' && !invariant?.has(p.Type.Name)
        && !confirmed?.has(p.Type.Name)) return p;
    const applied = { ...p, Type: substituteFreeTypeParameters(p.Type, bindings, declarations)! };
    original.set(applied, p);
    return applied;
  });
  if (Parameters.some((p) => original.has(p) && mentionsTypeParameter(p.Type))) return undefined;
  return { Parameters, bindings, original, contributions, pending, excluded: excluded || excludedBySpecialization(binders, bindings) };
}

function numericTier(tier: Tier | null, i: number, target: TypeRecord, numericArgumentAdmits?: NumericArgumentAdmission): Tier | null {
  if (tier === null && target.Kind === 'union' && numericArgumentAdmits?.(i, target)) return Tier.Assignable;
  // A join can lose the individual literals. A source trial or an
  // evaluated BigInt can establish adaptation even without a type match.
  if ((tier === Tier.Literal || tier === null) && isNumericValueType(target)) {
    const fits = numericArgumentAdmits?.(i, target);
    if (fits !== undefined) return fits ? Tier.Literal : null;
  }
  return tier;
}

function signatureTiers(sig: OverloadSignature, argTypes: readonly TypeRecord[], valueTypes: readonly TypeRecord[],
  referenceAdmits?: (index: number, target: TypeRecord) => boolean, items?: ArgumentNames, numericArgumentAdmits?: NumericArgumentAdmission,
  establishedMember?: (i: number, target: TypeRecord) => boolean, conversionAdmits?: DeclaredConversionAdmission,
  describe?: DescribeStructure, construct?: ConstructPlacement, dependent?: ReturnType<typeof dependentCallSignature>,
  frozenMember?: (index: number, target: TypeRecord) => boolean,
  possibleValue?: (index: number, target: TypeRecord, optional?: boolean) => boolean,
  contextual?: ArgumentEvidence['contextual']): RankedSignature | null {
  if (dependent?.excluded) return null;
  const tierAt = (i: number, target: TypeRecord, ref: boolean, optional?: boolean) => {
    if (!ref && argTypes[i].Kind !== 'reference' && establishedMember?.(i, target)) return Tier.Exact;
    const tier = receivingTier(argTypes[i], valueTypes[i], target, ref, optional, describe);
    if (ref || target.Kind === 'reference') return tier;
    if (contextual && argTypes[i].Kind !== 'reference' && tier !== Tier.Exact) {
      const fits = contextual(i, target);
      if (fits !== undefined) return fits ? Tier.Literal : null;
    }
    if (tier === null && compositeShapeOf(valueTypes[i]) && frozenMember?.(i, target)) {
      return compositeShapeOf(target) ? Tier.Exact : Tier.StructuralNominal;
    }
    if (tier === null && conversionAdmits?.(i, target)) return Tier.DeclaredConversion;
    if (tier === null && possibleValue?.(i, target, optional)) return Tier.DeferredStructure;
    if (construct && (valueTypes[i].Kind === 'object' || valueTypes[i] === opaqueObjectArgument || tier === null)
        && (target.Kind === 'object' || target.Kind === 'nominal' || target.Kind === 'union' || target.Kind === 'intersection')) {
      const state = construct.evidence(i, target);
      if (state === 'pending') return construct.allowPending ? Tier.DeferredStructure : null;
      if (state === 'refuted' && tier !== null) return null;
    }
    if (argTypes[i].Kind === 'reference') return tier;
    return numericTier(tier, i, target, numericArgumentAdmits);
  };
  const admits = (i: number, target: TypeRecord, ref: boolean, optional?: boolean) => {
    if ((ref || target.Kind === 'reference') && referenceAdmits && !referenceAdmits(i, target)) return false;
    return tierAt(i, target, ref, optional) !== null;
  };
  const placement = placeSignature(dependent ? { ...sig, Parameters: dependent.Parameters } : sig, argTypes.length, items, admits, construct);
  if (!placement) return null;
  const tiers = placement.indices.map((index, i) => {
    if (sig.Untyped) return Tier.CatchAll;
    const { type, byReference, parameter } = placement.receivers[i];
    return tierAt(index, type, byReference, !parameter.Rest && parameter.Optional)!;
  });
  // Keep the written form for specificity, including direct ref parameters.
  if (dependent) {
    for (const receiver of placement.receivers) {
      receiver.parameter = dependent.original.get(receiver.parameter) ?? receiver.parameter;
    }
  }
  return { ...placement, sig, tiers, bindings: dependent?.bindings, contributions: dependent?.contributions };
}

type Admission = (index: number, target: TypeRecord, ref: boolean, optional?: boolean) => boolean;

// Keep name pinning, omitted slots, reference runs and rest distribution
// identical for the independent possibility test and actual ranking.
function placeSignature(sig: OverloadSignature, count: number, items: ArgumentNames | undefined,
  admits: Admission, construct?: ConstructPlacement): Omit<RankedSignature, 'tiers'> | null {
  const placementFor = (indices?: readonly number[]) => {
    if (!construct) return undefined;
    const exclude = construct.excludeLeaf;
    return { valueRestContracts: true, shortestFirst: construct.shortestFirst,
      excludeLeaf: exclude && indices ? { ...exclude, index: indices.indexOf(exclude.index) } : exclude };
  };
  if (items?.some((item) => item.name !== undefined)) {
    const parameters = sig.Parameters.map((p) => ({ ...p, Optional: p.Optional || p.Initial !== undefined }));
    const placed = BindNamedArguments(parameters, items.map((item, i) => ({ ...item, value: i })),
      (remaining, indices) => PlanReferenceArguments(remaining, 'named', placementFor(indices)).assign(indices.length,
        (i, target, ref, optional) => admits(indices[i], target, ref, optional), PositionalReferenceRuns(items)));
    if (placed.error || !ReferenceRunsAdmitted(parameters, items, placed.groups)) return null;
    const positions: { index: number, receiver: Receiver[number] }[] = [];
    for (let k = 0; k < parameters.length; k += 1) {
      const indices = placed.groups[k];
      const matched = PlanReferenceArguments([parameters[k]], 'named', placementFor(indices)).match(indices.length,
        (i, target, ref, optional) => admits(indices[i], target, ref, optional));
      if (!matched) return null;
      for (let i = 0; i < indices.length; i += 1) {
        const index = indices[i], receiver = matched.receivers[i];
        positions.push({ index, receiver: { ...receiver, parameter: sig.Parameters[k] } });
      }
    }
    // Compare the same source contribution across candidates even when names
    // route it to different parameter positions. Overwritten names do not rank.
    positions.sort((a, b) => a.index - b.index);
    return { sig, receivers: positions.map((p) => p.receiver),
      indices: positions.map((p) => p.index), groups: placed.groups };
  }
  if (sig.Untyped && (!items || (!items.some((item) => item.referenceRun) && !EmptyReferenceRunsOf(items).length))) {
    return { sig, receivers: [], indices: Array.from({ length: count }, (_, i) => i) };
  }
  const matched = PlanReferenceArguments(sig.Parameters, 'positional', placementFor()).match(count, admits,
    items ? PositionalReferenceRuns(items) : undefined);
  if (matched === null) return null;
  let offset = 0;
  const groups = items ? matched.counts.map((count) => Array.from({ length: count }, () => offset++)) : undefined;
  return { sig, receivers: matched.receivers, indices: Array.from({ length: count }, (_, i) => i), groups, omittedPlain: matched.omittedPlain };
}

/** Explain a completed ~none~ without selecting a preferred declaration.
 * A fixed by-value list has only one routing once names are bound. Every
 * declaration must reject just the same surviving source, with a compatible
 * result. Never infer a failing slot from a failed search through placements. */
export function sharedArgumentConflict(signatures: readonly OverloadSignature[], types: readonly TypeRecord[],
  items: ArgumentNames | undefined, context: TypeRecord | undefined, cachedAdmission: NumericArgumentAdmission): number | undefined {
  if (!types.length || types.some((type) => type.Kind !== 'primitive')) return undefined;
  let shared: number | undefined;
  for (const sig of signatures) {
    if (sig.Untyped || sig.TypeParameters?.length || !sig.Parameters.every((p) => requiredValueParameter(p) && p.Type.Kind === 'primitive')) return undefined;
    if (context && (!sig.ReturnType || !IsAssignable(sig.ReturnType, context))) return undefined;
    const placed = placeSignature(sig, types.length, items, () => true);
    if (!placed) return undefined;
    let failed: number | undefined;
    for (const [slot, index] of placed.indices.entries()) {
      const target = placed.receivers[slot].type;
      const tier = argumentTier(types[index], target);
      if (numericTier(tier, index, target, cachedAdmission) !== null) continue;
      if (failed !== undefined) return undefined;
      failed = index;
    }
    if (failed === undefined || (shared !== undefined && failed !== shared)) return undefined;
    shared = failed;
  }
  return shared;
}

/** #sec-contextual-types. A possible placement supplies no match rank.
 * Even a worse conversion, a generic or a catch-all can prevent a unique
 * construction context. An unresolved return cannot eliminate a candidate. */
export function independentCallSignature(signatures: readonly OverloadSignature[], count: number, items: ArgumentNames | undefined,
  context: TypeRecord | undefined, possible: Admission): OverloadSignature | undefined {
  let selected: OverloadSignature | undefined;
  for (const sig of signatures) {
    if (context && sig.ReturnType && !mentionsTypeParameter(context) && !mentionsTypeParameter(sig.ReturnType)
        && !IsAssignable(sig.ReturnType, context)) continue;
    if (!placeSignature(sig, count, items, possible)) continue;
    if (selected) return undefined;
    selected = sig;
  }
  return selected;
}

/**
 * Compares two viable signatures by their argument tiers, worst tier first: the
 * signature whose worst match is better wins, and ties break on the next-worst,
 * and so on. Returns a negative number if `a` is better, positive if `b` is, and
 * zero if they are indistinguishable by tier.
 */
/** #table-literal-ranking and #table-literal-ranking-completion. A rank
 * orders written numeric targets when both receive the same literal. */
function literalRank(t: TypeRecord): number | undefined {
  if (t.Kind !== 'primitive') {
    return undefined;
  }
  // The families spell their width differently, which is easy to get wrong:
  // `float32` and `decimal64` carry it in the NAME with no arguments, while
  // `uint32` is Name `uint` with Arguments [32] and `int32` is Name `int` with
  // Arguments [32]. A table switching on the name alone silently ranks the
  // floats and leaves every integer unranked.
  // The rank AND the position within it. A row of #table-literal-ranking is a
  // SEQUENCE, not a set: its column is headed "Types, in order", the preamble
  // ranks "in the order of" that table and takes "the FIRST that can represent
  // the literal", and #table-literal-ranking-completion says so outright for the
  // widths - `int.<N>` and `uint.<N>` rank "among the widths of their family, in
  // the same order: a narrower width after a wider one. `uint.<24>` ranks after
  // `uint32` and before `uint16`". Placing `uint.<24>` BETWEEN two named widths
  // is meaningless unless those two are themselves ordered.
  //
  // Returning the rank alone made every same-rank pair tie, so `f(5)` against
  // `uint8` and `uint128` overloads was reported ambiguous rather than taking
  // `uint128`.
  //
  // Encoded as rank * 10 + position so the existing worse-is-larger comparison
  // needs no change; no rank lists more than five types.
  switch (t.Name) {
    case 'number': return 0;
    case 'float64': return 10;
    case 'float128': return 20;
    case 'float32': return 21;
    case 'float16': return 22;
    case 'decimal128': return 30;
    case 'decimal64': return 31;
    case 'decimal32': return 32;
    default: break;
  }
  // A RATIONAL ranks after every integer type, "a wider _N_ before a narrower
  // one" (#table-literal-ranking-completion). Unranked before this, so `f(5)`
  // against `uint8` and `rational` overloads was ambiguous where the table gives
  // the integer.
  if (t.Name === 'rational') {
    const n = (t as { Arguments?: readonly unknown[] }).Arguments?.[0];
    const width = typeof n === 'number' && n > 0 && n <= 128 ? n : 128;
    return 60 + (128 - width) / 128;
  }
  if (t.Name !== 'uint' && t.Name !== 'int') {
    return undefined;
  }
  const width = (t as { Arguments?: readonly unknown[] }).Arguments?.[0];
  // Every width, named or not. #table-literal-ranking omits the widths that are
  // not named shorthands, and #table-literal-ranking-completion supplies them:
  // they rank "among the widths of their family, IN THE SAME ORDER: a narrower
  // width after a wider one. `uint.<24>` ranks after `uint32` and before
  // `uint16`." Bailing out on them left `f(5)` against `uint.<24>` and `uint16`
  // ambiguous, where the completion table gives the answer directly.
  //
  // A width is placed by its VALUE rather than by a table of the five names, so
  // an unnamed width falls where its size puts it. 128 is the widest the family
  // admits, so `(128 - width) / 8` counts down from 0 and stays inside the
  // rank's decade for every width from 8 up.
  if (typeof width !== 'number' || width <= 0 || width > 128) {
    return undefined;
  }
  const position = (128 - width) / 128;
  return (t.Name === 'uint' ? 40 : 50) + position;
}

/** A plain integer can also initialize bigint. Keep existing numeric
 * destinations ahead of this fallback, even when they have no relative
 * order among themselves. An actual BigInt has its own exact match. */
function compareLiteralTargets(a: TypeRecord, b: TypeRecord): number | undefined {
  if (a.Kind === 'primitive' && a.Name === 'bigint' && isNumericValueType(b)) {
    return b.Kind === 'primitive' && b.Name === 'bigint' ? 0 : 1;
  }
  if (b.Kind === 'primitive' && b.Name === 'bigint' && isNumericValueType(a)) return -1;
  const left = literalRank(a), right = literalRank(b);
  return left === undefined || right === undefined ? undefined : Math.sign(left - right);
}

/**
 * Orders two signatures by the literal ranking, at the positions where an untyped
 * literal is what made them tie.
 *
 * DOMINANCE, not a positional first-difference: a signature wins only where its
 * rank is at least as good at EVERY such position and strictly better at one.
 * Where neither dominates, the tie stands.
 *
 * This is the shape `compareTiers` forces. That operation sorts both tier lists
 * and compares worst-first, discarding position deliberately, so a tie-break that
 * decided by "the first argument where they differ" would contradict the
 * comparison it is refining. Dominance needs no order over positions and invents
 * no ordering where the clause gives none - which is also what keeps an unranked
 * type from silently losing.
 */
function compareByLiteralRank(
  a: RankedSignature,
  b: RankedSignature,
): number {
  let sign = 0;
  const positions = Math.min(a.tiers.length, b.tiers.length);
  for (let i = 0; i < positions; i += 1) {
    if (a.tiers[i] !== Tier.Literal || b.tiers[i] !== Tier.Literal) {
      continue;
    }
    // An inferred direct binder supplies no written construction target,
    // including when its type was fixed by the expected result.
    if ((a.inferred && a.receivers[i]?.parameter.Type.Kind === 'parameter')
        || (b.inferred && b.receivers[i]?.parameter.Type.Kind === 'parameter')) continue;
    const aType = a.receivers[i]?.type;
    const bType = b.receivers[i]?.type;
    if (!aType || !bType) {
      continue;
    }
    const here = compareLiteralTargets(aType, bType);
    if (here === undefined) return 0;
    if (here === 0) continue;
    if (sign !== 0 && sign !== here) {
      // Each is better at a different argument: nothing dominates.
      return 0;
    }
    sign = here;
  }
  return sign;
}

function compareTiers(a: readonly Tier[], b: readonly Tier[], counts?: readonly number[]): number {
  if (counts) {
    // The lists represent the same actual positions. Compare their sorted
    // ranks worst first, retaining multiplicity without expanding a fixed array.
    const difference = new Map<Tier, number>();
    for (let i = 0; i < counts.length; i += 1) {
      if (a[i] === b[i]) continue;
      difference.set(a[i], (difference.get(a[i]) ?? 0) + counts[i]);
      difference.set(b[i], (difference.get(b[i]) ?? 0) - counts[i]);
    }
    for (const tier of [...difference.keys()].sort((x, y) => y - x)) {
      if (difference.get(tier)) return difference.get(tier)!;
    }
    return 0;
  }
  const aSorted = [...a].sort((x, y) => y - x);
  const bSorted = [...b].sort((x, y) => y - x);
  for (let i = 0; i < Math.min(aSorted.length, bSorted.length); i += 1) {
    if (aSorted[i] !== bSorted[i]) {
      return aSorted[i] - bSorted[i];
    }
  }
  return 0;
}

/** The parameter receiving an argument under SequenceAssignment. */
export function parameterReceiving(params: readonly ParameterRecord[], args: readonly TypeRecord[], index: number): ParameterRecord | undefined {
  const assigned = assignArguments(params, args);
  if (!assigned) return undefined;
  const slot = slotReceiving(assigned, index);
  return slot === -1 ? undefined : params[slot];
}

/** #sec-overload-resolution: fixed-position specificity is pointwise. */
function compareFamilyConstraints(a: RankedSignature, b: RankedSignature): number {
  let sign = 0;
  for (let i = 0; i < a.receivers.length; i += 1) {
    const ap = a.receivers[i]?.type;
    const bp = b.receivers[i]?.type;
    if (ap?.Kind !== 'parameter' || bp?.Kind !== 'parameter') continue;
    const ac = ap.Constraint ?? anyType;
    const bc = bp.Constraint ?? anyType;
    if (ac.Kind !== 'family-pattern' && bc.Kind !== 'family-pattern') continue;
    const ab = IsSubtype(ac, bc, []), ba = IsSubtype(bc, ac, []);
    if (!ab && !ba) return 0;
    if (ab === ba) continue;
    const here = ab ? -1 : 1;
    if (sign && sign !== here) return 0;
    sign = here;
  }
  return sign;
}

// Among equally ranked composite parameters, prefer a strictly narrower
// contract only if it is at least as specific at every supplied position.
function compareCompositePositions(a: RankedSignature, b: RankedSignature): number {
  if (!a.receivers.some((r) => compositeShapeOf(r.type))) return 0;
  let sign = 0;
  for (let i = 0; i < a.receivers.length; i += 1) {
    const left = a.receivers[i]?.type;
    const right = b.receivers[i]?.type;
    if (!left || !right || a.indices[i] !== b.indices[i]) return 0;
    if (left === right) continue;
    if (!compositeShapeOf(left) || !compositeShapeOf(right) || a.receivers[i].byReference || b.receivers[i].byReference
        || (!HasCompositeSingleton(left) && !HasCompositeSingleton(right))) {
      if (SameTypeStructural(left, right)) continue;
      return 0;
    }
    const ab = IsSubtype(left, right, []), ba = IsSubtype(right, left, []);
    if (!ab && !ba) return 0;
    if (ab === ba) continue;
    const here = ab ? -1 : 1;
    if (sign && sign !== here) return 0;
    sign = here;
  }
  return sign;
}

/**
 * #sec-overload-resolution: where the types of two parameters are written with
 * the same parts, which of them writes a type or a value where the other writes
 * a type parameter. A type parameter binds to whatever stands there, so what is
 * written says more, however deep in the type it is.
 */
function moreConcrete(left: TypeRecord, right: TypeRecord): { left: boolean, right: boolean } {
  const found = { left: false, right: false };
  const seen = new Set<TypeRecord>();
  const open = (part: unknown) => typeof part === 'object' && part !== null && (part as TypeRecord).Kind === 'parameter';
  const compare = (x: unknown, y: unknown): void => {
    if (x === y || x === undefined || y === undefined || x === null || y === null) return;
    if (open(x) || open(y)) {
      if (!open(x)) found.left = true;
      if (!open(y)) found.right = true;
      return;
    }
    if (typeof x !== 'object' || typeof y !== 'object') return;
    const [s, t] = [x as TypeRecord, y as TypeRecord];
    if (seen.has(s)) return;
    seen.add(s);
    if (s.Kind === 'array' && t.Kind === 'array') {
      compare(s.Extent, t.Extent);
      compare(s.Element, t.Element);
    } else if (s.Kind === 'tuple' && t.Kind === 'tuple') {
      if (s.Elements.length === t.Elements.length) s.Elements.forEach((element, i) => compare(element.Type, t.Elements[i]!.Type));
    } else if (s.Kind === 'object' && t.Kind === 'object') {
      for (const property of s.Properties) compare(property.type, t.Properties.find(({ key }) => key === property.key)?.type);
    } else if (s.Kind === 'nominal' && t.Kind === 'nominal') {
      if (s.Declaration === t.Declaration && s.LibraryName === t.LibraryName) s.Arguments.forEach((argument, i) => compare(argument, t.Arguments[i]));
    } else if (s.Kind === 'primitive' && t.Kind === 'primitive') {
      if (s.Name === t.Name) s.Arguments.forEach((argument, i) => compare(argument, t.Arguments[i]));
    } else if (s.Kind === 'function' && t.Kind === 'function' && s.Signatures.length === 1 && t.Signatures.length === 1) {
      s.Signatures[0]!.Parameters.forEach((parameter, i) => compare(parameter.Type, t.Signatures[0]!.Parameters[i]?.Type));
      compare(s.Signatures[0]!.Return, t.Signatures[0]!.Return);
    }
  };
  compare(left, right);
  return found;
}

function compareWrittenPositions(a: RankedSignature, b: RankedSignature): number {
  let aBetter = false, bBetter = false;
  for (let i = 0; i < a.receivers.length; i += 1) {
    const ap = a.receivers[i]?.parameter, bp = b.receivers[i]?.parameter;
    if (!ap || !bp) continue;
    // #sec-resolveoverload. Widening a scalar retains its value evidence.
    // When both matches are exact, prefer the written singleton to its base.
    if (a.tiers[i] === Tier.Exact && b.tiers[i] === Tier.Exact && a.indices[i] === b.indices[i]
        && !a.receivers[i].byReference && !b.receivers[i].byReference) {
      if (ap.Type.Kind === 'literal' && bp.Type.Kind !== 'literal' && SameType(ap.Type.Base, bp.Type)) aBetter = true;
      if (bp.Type.Kind === 'literal' && ap.Type.Kind !== 'literal' && SameType(bp.Type.Base, ap.Type)) bBetter = true;
    }
    if (ap.Rest !== bp.Rest) {
      if (ap.Rest) bBetter = true;
      else aBetter = true;
    }
    if (a.inferred || b.inferred) {
      const written = moreConcrete(ap.Type, bp.Type);
      aBetter ||= written.left;
      bBetter ||= written.right;
    }
  }
  return Number(bBetter) - Number(aBetter);
}

export interface ConstructInput {
  type: TypeRecord;
  byReference: boolean;
}

/** Groups index each formal's supplied occurrences before any binding or conversion. */
export interface PlacedOverload {
  readonly Signature: OverloadSignature;
  readonly Bindings?: ReadonlyMap<string, TypeRecord>;
  readonly Groups?: readonly number[][];
  /** Selected construction receives these leaf contracts at the original argument occurrences. */
  readonly Inputs?: ReadonlyMap<number, ConstructInput>;
  readonly Deferred?: boolean;
}

/** The outcome of resolving a call against a set of signatures. */
export type OverloadResolution =
  | ({ readonly Kind: 'resolved', readonly Displaced?: readonly PlacedOverload[] } & PlacedOverload)
  | { readonly Kind: 'none' }
  | { readonly Kind: 'ambiguous', readonly Deferred?: boolean };

/**
 * Resolves a call of `argValues` against `signatures`. Collects the viable
 * signatures, ranks them by worst-argument tier, and returns the single best. No
 * viable signature is `none` (an argument list no overload accepts); more than one
 * equally-best is `ambiguous`; exactly one best is `resolved`.
 */
export function resolveOverload(signatures: readonly OverloadSignature[], argValues: readonly Value[], contextualType?: TypeRecord): OverloadResolution {
  return resolveOverloadByTypes(signatures, argValues.map(runtimeArgumentType), contextualType,
    undefined, undefined, undefined, { values: argValues });
}

function hasComposite(type: TypeRecord): boolean {
  return type.Kind === 'union' ? type.Members.some(hasComposite) : type.Kind === 'primitive' && type.Name === 'Composite';
}

/**
 * #sec-overload-resolution over argument TYPES rather than argument values, so
 * the checker can resolve a call the same way the run time does instead of
 * carrying a second copy of #table-argument-match-ranks. The run-time entry
 * above is this one with RuntimeTypeOf applied first; they share rather than
 * mirror because a rule this subtle drifts within a cycle or two of being
 * written twice.
 */
export function resolveOverloadByTypes(
  signatures: readonly OverloadSignature[], argTypes: readonly TypeRecord[], contextualType?: TypeRecord,
  valueTypes: readonly TypeRecord[] = argTypes.map((type) => type.Kind === 'reference' ? type.Target : type),
  referenceAdmits?: (index: number, target: TypeRecord) => boolean,
  items?: ArgumentNames,
  source?: ArgumentEvidence,
  conversionAdmits?: DeclaredConversionAdmission, describe?: DescribeStructure,
): OverloadResolution & {
  /** Checking can defer selection even when all successful results have a known type. */
  readonly Pending?: boolean;
  readonly PossibleResults?: readonly OverloadSignature[];
  /** Only admissible placements can establish a literal context. */
  readonly DeferredPlacements?: readonly OverloadSignature[];
} {
  // #sec-composite-overload-results. Keep possible placements out of
  // ordinary admission, binding and ranking. A later value check can
  // select a declaration that could not admit this call on its own.
  const compositeAt = source?.compositeAt;
  const erased = source?.erased;
  const checkResults = compositeAt && (erased || valueTypes.some(hasComposite));
  let possible: RankedSignature[] | undefined;
  let pending = false;
  let unresolved = false;
  const ranked = signatures.map((sig) => {
    const dependent = dependentCallSignature(sig, valueTypes, items, argTypes, source?.singletonAt, contextualType, source);
    let pendingComposite = false;
    const member = (i: number, target: TypeRecord) => {
      if (source?.values) return CompositeMembership(source.values[i], target);
      return !!source?.compositeAt && PossibleCompositeMembership(valueTypes[i], target, source.compositeAt(i),
        () => {
          pendingComposite = true;
        });
    };
    const row = signatureTiers(sig, argTypes, valueTypes, referenceAdmits, items, source?.admits, source?.established,
      conversionAdmits, describe, undefined, dependent, member,
      erased ? (i, target) => mentionsTypeParameter(target) && !AreDisjoint(valueTypes[i], target) : undefined, source?.contextual);
    if (!row && checkResults && !dependent?.excluded) {
      // Retry the same placement, including names, rest distribution and
      // invariant positions. A union can also dispatch on a non-Composite
      // arm, here or at a sibling position. Never enumerate their product.
      const alternative = signatureTiers(sig, argTypes, valueTypes, referenceAdmits, items, source?.admits, source?.established,
        conversionAdmits, describe, undefined, dependent, member, (i, target, optional) => {
          const from = valueTypes[i];
          if (from.Kind === 'union') return from.Members.some((arm) =>
            receivingTier(arm, arm, target, false, optional, describe) !== null || MayMatchComposite(arm, target));
          // A stored base-class value can have a more specific runtime
          // type. Like a union arm, this only contributes a possible result.
          if (erased && nominalClass(from) && IsAssignable(target, from)) return true;
          // Membership already failed. If removing explicit data would
          // restore it, that payload independently refutes this candidate.
          return MayMatchComposite(from, target) && !(compositeAt(i) && PossibleCompositeMembership(from, target));
        }, source?.contextual);
      if (alternative) (possible ??= []).push(rankDirectBinding(alternative, valueTypes, source) ?? alternative);
    }
    if (compositeAt && row && (pendingComposite || dependent?.pending)
        && (!sig.ReturnType || mentionsTypeParameter(sig.ReturnType) || contextAdmits(row, contextualType))) {
      pending = true;
      if (dependent?.pending) unresolved = true;
    }
    return row;
  }).filter((candidate): candidate is RankedSignature => candidate !== null);
  // #sec-erased-overload-arguments. Never compare a provisional match
  // against a concrete rank. Only a surviving occurrence can defer a
  // choice. A fixed name overwritten by a later argument contributes no
  // uncertainty, while repeated contributions to a named rest all count.
  const eligible = (row: RankedSignature) => contextAdmits(row, contextualType)
    || mentionsTypeParameter(row.result ?? row.sig.ReturnType ?? null);
  const resultOf = (row: RankedSignature) => row.result ? { ...row.sig, ReturnType: row.result } : row.sig;
  if (erased) {
    const live = (row: RankedSignature) => row.indices.some((i) => valueTypes[i].Kind === 'any');
    const viable = ranked.map((row) => rankDirectBinding(row, valueTypes, source) ?? row).filter(eligible);
    if (viable.some(live)) {
      const placements = viable.map(resultOf);
      const results = possible ? placements.concat(possible.filter(eligible).map(resultOf)) : placements;
      return { Kind: 'none', Pending: true, DeferredPlacements: placements, PossibleResults: results };
    }
  }
  const admitted = rankDirectBindings(ranked, valueTypes, contextualType, source);
  const selection = selectRankedOverloads(admitted, contextualType);
  if (unresolved) return { ...selection, Pending: true };
  if (!pending && (!possible || selection.Kind !== 'resolved')) return selection;

  // A result context filters declared returns only. Include the ordinary
  // contenders too, since a pending payload can displace the current winner.
  const rivals = possible?.filter(eligible) ?? [];
  if (!pending && !rivals.length) return selection;
  const results = admitted.filter(eligible).concat(rivals).map(resultOf);
  return { ...selection, Pending: pending, PossibleResults: results };
}

/** A forced placement already identifies each receiver. Use the usual match
 * tiers and specificity at the original fixed or rest parameter. */
export function countedRefinementWins(narrow: OverloadSignature, wide: OverloadSignature, positions: readonly RankedRun[]): boolean {
  const counts = positions.map((p) => p.count);
  const wins = (source: 'narrow' | 'wide', expected: OverloadSignature): boolean => {
    const candidates: RankedSignature[] = [];
    for (const side of ['narrow', 'wide'] as const) {
      const receivers: Receiver = [], tiers: Tier[] = [];
      for (const position of positions) {
        const arg = position[source].argument, target = position[side].argument, p = position[side].parameter;
        const byReference = target.Kind === 'reference';
        const type = byReference ? target.Target : target;
        const tier = receivingTier(arg, arg.Kind === 'reference' ? arg.Target : arg, type, byReference, !p.Rest && p.Optional);
        if (tier === null) break;
        tiers.push(tier);
        receivers.push({ type, byReference, parameter: p });
      }
      if (tiers.length === positions.length) candidates.push({ sig: side === 'narrow' ? narrow : wide, tiers, receivers, indices: [] });
    }
    const result = selectRankedOverloads(candidates, undefined, counts);
    return result.Kind === 'resolved' && result.Signature === expected;
  };
  return wins('wide', wide) && wins('narrow', narrow);
}

function requiredValueParameter(p: ParameterRecord): boolean {
  return !p.Rest && !p.Optional && !p.Ref && p.Initial === undefined && p.Type.Kind !== 'reference';
}

function fixedValuePlacement({ sig, receivers }: RankedSignature): boolean {
  return receivers.length === sig.Parameters.length && sig.Parameters.every(requiredValueParameter);
}

function contextAdmits(row: RankedSignature, context?: TypeRecord): boolean {
  const result = row.result ?? row.sig.ReturnType;
  return !context || !result || IsAssignable(result, context);
}

/** What is known of the written numbers among the arguments, by the positions that a candidate receives them at. */
const numbersAt = (indices: readonly number[], evidence: Pick<ArgumentEvidence, 'admits' | 'literalAt' | 'writtenAt'> | undefined): ArgumentValues => ({
  fits: (i, type) => evidence?.admits?.(indices[i], type) === true,
  literal: (i) => evidence?.literalAt?.(indices[i]) === true || evidence?.writtenAt?.(indices[i]) === true,
});

/** Keep the declared callable, the written positions for specificity and the
 * original groups for invocation. Only the receiving ranks and result change. */
function rankDirectBinding(row: RankedSignature, valueTypes: readonly TypeRecord[], source?: ArgumentEvidence): RankedSignature | undefined {
  const { sig, receivers, indices } = row;
  const binders = sig.TypeParameters ?? sig.View?.TypeParameters;
  if (!binders?.length) return row.tiers.includes(Tier.Generic) ? undefined : row;
  if (!row.bindings && !fixedValuePlacement(row)) return undefined;
  const bindings = row.bindings ?? directOverloadBindings(binders, receivers.map((r) => r.type), indices.map((i) => establishedNumericDomain(valueTypes[i])),
    false, undefined, numbersAt(indices, source));
  if (!bindings) return undefined;
  const result = sig.ReturnType && mentionsTypeParameter(sig.ReturnType)
    ? substituteFreeTypeParameters(sig.ReturnType, bindings, binders.map((p) => p.Declaration)) : sig.ReturnType;
  const tiers = [...row.tiers], instantiated = [...receivers];
  for (let i = 0; i < receivers.length; i += 1) {
    const r = receivers[i];
    if (r.parameter.Type.Kind !== 'parameter') continue;
    const type = r.type.Kind === 'parameter' ? bindings.get(r.type.Name)! : r.type;
    const contribution = row.contributions?.get(indices[i]);
    // Placement already tested a fixed destination, including its fit.
    const tier = r.type.Kind === 'parameter' ? numericTier(argumentTier(contribution ?? valueTypes[indices[i]], type), indices[i], type, source?.admits) : tiers[i];
    if (tier === null) return undefined;
    // A Number fixed by a result has the same literal rank as a Number
    // inferred by default. Neither was written on the parameter.
    tiers[i] = tier === Tier.Exact && ((type.Kind === 'primitive' && type.Name === 'number' && source?.literalAt?.(indices[i]))
      || (contribution?.Kind === 'literal' && !SameType(contribution.Base, valueTypes[indices[i]]))) ? Tier.Literal : tier;
    if (r.type.Kind === 'parameter') instantiated[i] = { ...r, type };
  }
  return { ...row, tiers, receivers: instantiated, inferred: true, result: result ?? undefined };
}

function rankDirectBindings(candidates: RankedSignature[], valueTypes: readonly TypeRecord[], context?: TypeRecord, source?: ArgumentEvidence): RankedSignature[] {
  if (!candidates.some(({ sig }) => (sig.TypeParameters ?? sig.View?.TypeParameters)?.length)) return candidates;
  const computed = candidates.map((row) => rankDirectBinding(row, valueTypes, source));
  const pending = candidates.filter((_, i) => !computed[i]);
  if (pending.length) {
    // An unresolved contender cannot change the ranking of the other rows
    // when even a fixed closed position is strictly worse than a viable
    // candidate's worst match. Ties still need the missing inference.
    let bestWorst = Infinity;
    for (const row of computed) {
      if (!row || row.sig.View?.[AbstractMethodDeclaration] || !contextAdmits(row, context)
          || (context && mentionsTypeParameter(row.result ?? row.sig.ReturnType ?? null))) continue;
      bestWorst = Math.min(bestWorst, row.tiers.reduce((worst, tier) => Math.max(worst, tier), 0));
    }
    if (!pending.every((row) => fixedValuePlacement(row)
        && row.receivers.some((r, i) => row.tiers[i] > bestWorst && !mentionsTypeParameter(r.type)))) return candidates;
  }
  return candidates.map((row, i) => computed[i] ?? row);
}

function selectRankedOverloads(candidates: readonly RankedSignature[], contextualType?: TypeRecord, counts?: readonly number[]): OverloadResolution {
  let discharged: Set<ParseNode.AbstractMethodDefinition> | undefined;
  const viable: RankedSignature[] = [];
  for (const ranked of candidates) {
    const { sig } = ranked;
    // #sec-overloading-on-return-type: "The return type does not participate in
    // ranking; it PARTICIPATES IN VIABILITY, through the contextual type of the
    // call", and #sec-overload-resolution places the test inside the viability
    // loop: "If _contextualType_ is not ~none~ and IsAssignable(_sig_.[[Return]],
    // _contextualType_) is *false*, then Continue."
    //
    // It ran only as a tie-break below, on the strength of an earlier draft that
    // read "it participates in filtering" - so a signature whose return the
    // context cannot accept still won on a better parameter match, and the call
    // failed at the assignment instead of selecting the signature that fits.
    // Given `f(a: uint8): string` and `f(a: any): uint8`, `let x: uint8 = f(u)`
    // chose the `string` one and then refused its own result.
    //
    // The DECLARED return is what is read: the clause says "a published inferred
    // return type does not make a signature viable or non-viable, so which
    // signature a call selects never depends on a function body", which is why a
    // signature carrying no declared return is left alone here rather than
    // filtered out.
    if (!contextAdmits(ranked, contextualType)) {
      continue;
    }
    const implemented = sig.View?.[ImplementedAbstractMethods];
    if (implemented) {
      discharged ??= new Set();
      for (const origin of implemented) discharged.add(origin);
    }
    viable.push(ranked);
  }
  if (viable.length === 0) {
    return { Kind: 'none' };
  }
  // Where the concrete view accepts these contributions, it represents its
  // own discharged promises. Other concrete bodies still compete normally.
  const distinct = discharged ? viable.filter(({ sig }) => {
    const origin = sig.View?.[AbstractMethodDeclaration];
    return !origin || !discharged.has(origin);
  }) : viable;
  const compare = (a: typeof viable[number], b: typeof viable[number]) =>
    compareTiers(a.tiers, b.tiers, counts)
      || compareByLiteralRank(a, b)
      || compareWrittenPositions(a, b)
      || compareFamilyConstraints(a, b)
      || compareCompositePositions(a, b);
  // Specificity is a partial order: retain every undominated candidate so an
  // incomparable signature cannot disappear merely because it was declared first.
  let best = distinct.filter((candidate) => !distinct.some((other) => compare(other, candidate) < 0));
  // Only supplied arguments have ranks. Among the survivors a syntactic
  // catch-all is last, and an already fitting arity keeps its existing call.
  if (best.length > 1 && best.some(({ sig }) => !sig.Untyped)) best = best.filter(({ sig }) => !sig.Untyped);
  if (best.length > 1 && best.some((candidate) => !candidate.omittedPlain)) best = best.filter((candidate) => !candidate.omittedPlain);
  if (best.length !== 1) {
    // Every candidate here already passed the contextual test above, so this
    // separates only what that test could not: signatures carrying NO declared
    // return, which viability leaves alone. Where one of those ties with a
    // signature whose declared return the context accepts, the declared one is
    // taken; where two remain, the call is ~ambiguous~, which is what
    // #sec-overloading-on-return-type says of a tie the context cannot break.
    if (contextualType) {
      const surviving = best.filter(
        (candidate) => candidate.sig.ReturnType !== undefined && candidate.sig.ReturnType !== null
          && IsAssignable(candidate.result ?? candidate.sig.ReturnType, contextualType),
      );
      if (surviving.length === 1) {
        return { Kind: 'resolved', Signature: surviving[0]!.sig, Groups: surviving[0]!.groups, Bindings: surviving[0]!.bindings };
      }
    }
    return { Kind: 'ambiguous' };
  }
  return { Kind: 'resolved', Signature: best[0]!.sig, Groups: best[0]!.groups, Bindings: best[0]!.bindings };
}

export function operatorTableKey(e: ParseNode.OperatorDefinition): string {
  const name = e.OperatorName ?? '';
  // proposal-runtime-types #sec-user-defined-operators: an index accessor is keyed by
  // its INDEX COUNT as well as its name. A class may declare more than one -
  // the design's grid declares `[i]` and `[x, y]` together - and a table keyed
  // by name alone let the second overwrite the first, so only one of them was
  // ever reachable. The write direction takes the indices and then the value,
  // so its index count is one less than its parameter count.
  const params = e.FormalParameters?.length ?? 0;
  if (name === '[]' && e.AccessorKind === 'set') {
    return `[]=#${Math.max(0, params - 1)}`;
  }
  if (name === '[]') {
    return `[]#${params}`;
  }
  return params === 0 ? `unary ${name}` : name;
}


// #sec-erased-overload-arguments. One evaluated argument can have either
// an established domain or only a few disproved destinations. Do not pin
// the domain while other numeric adaptations are still possible.
export type NumericEvidence = 'fixed' | { readonly excluded: readonly TypeRecord[] };
export type NumericInputs = ReadonlyMap<number, NumericEvidence>;
export type CheckedNumberView = (SignatureRecord & { readonly numericEvidence?: NumericInputs })
  | { readonly Parameters?: undefined, readonly numericEvidence: NumericInputs };

/** Runtime viability evaluates defaults before ranking, preserving abrupt failures. */
export function* resolveOverloadChecked(signatures: readonly OverloadSignature[], values: readonly Value[], contextualType?: TypeRecord, items?: ArgumentNames, source?: ArgumentEvidence,
  options?: { checkedView?: CheckedNumberView, inheritedViews?: readonly (readonly OverloadSignature[])[], construct?: boolean }): PlainEvaluator<OverloadResolution> {
  const { checkedView, inheritedViews, construct } = options ?? {};
  // #sec-contextual-types: the operand of a conversion is typed on its own.
  // The type converted to selects where a result for each of several types is left.
  const converted = IsConversionTargetContext(contextualType);
  const context = converted ? undefined : contextualType;
  const args: TypeRecord[] = [];
  const valueTypes: TypeRecord[] = [];
  const referents: Value[] = [];
  for (const value of values) {
    const borrowed = value instanceof ReferenceValue;
    const referent = borrowed ? Q(yield* GetValue(value.Location)) : value;
    // #sec-literal-overload-ranking. The source owns this receiving view.
    // An untyped callback would otherwise look exact at every signature.
    // The ordinary binder still checks the actual value at the selected type.
    const fresh = FreshArgumentOf(values, args.length);
    const actual = runtimeArgumentType(referent);
    const type = fresh && (fresh.Kind !== 'nominal' || (actual.Kind === 'nominal' && actual.LibraryName === fresh.LibraryName))
      ? fresh : actual;
    referents.push(referent);
    valueTypes.push(type);
    args.push(borrowed ? { Kind: 'reference', Target: DeclaredReferenceLocationType(value.Location) ?? type } : type);
  }
  for (const [i, input] of checkedView?.numericEvidence ?? []) {
    if (input !== 'fixed') continue;
    const value = referents[i];
    const domain = valueTypes[i];
    if (!(value instanceof NumberValue || (value instanceof BigIntValue && domain.Kind === 'primitive' && domain.Name === 'bigint'))) continue;
    const fixed: TypeRecord = { Kind: 'literal', Base: valueTypes[i], Value: value, FixedNumericDomain: true };
    valueTypes[i] = fixed;
    if (args[i].Kind !== 'reference') args[i] = fixed;
  }
  // Retained and hidden arms share the evaluated inputs and the admission
  // caches. A hidden equal-signature arm participates only in its former view.
  const views = inheritedViews ?? [];
  const current = views.length ? new Set(signatures) : undefined;
  const candidates = current ? new Set([...current, ...views.flat()]) : signatures;
  // Current referent membership is distinct from invariant location metadata.
  // Compute it once per leaf contract, without converting borrowed storage.
  const admitted = args.map(() => new Map<TypeRecord, boolean>());
  let applied: Map<OverloadSignature, NonNullable<ReturnType<typeof dependentCallSignature>>> | undefined;
  const singletonAt = (i: number): TypeRecord | null => referents[i] instanceof ObjectValue ? null
    : valueTypes[i].Kind === 'literal' ? valueTypes[i] : { Kind: 'literal', Value: referents[i], Base: valueTypes[i] };
  const memberAt = (i: number, target: TypeRecord): boolean => {
    const value = referents[i];
    if (!(value instanceof NumberValue || value instanceof BigIntValue)) return false;
    const same = (arm: TypeRecord) => arm.Kind === 'literal' && SameValue(value, arm.Value);
    return target.Kind === 'union' ? target.Members.some(same) : same(target);
  };
  const scalarFits = new Map<number, Map<TypeRecord, boolean>>();
  const numericArgumentAdmits: NumericArgumentAdmission = (i, target) => {
    const value = referents[i];
    const type = valueTypes[i];
    if (type.Kind === 'literal' && type.FixedNumericDomain) return memberAt(i, target);
    const input = checkedView?.numericEvidence?.get(i);
    if (input && input !== 'fixed' && input.excluded.some((t) => SameType(t, target))) return memberAt(i, target);
    if (!(value instanceof NumberValue || (value instanceof BigIntValue && type.Kind === 'primitive' && type.Name === 'bigint'))) return undefined;
    if (target.Kind === 'primitive' && isNumericValueType(target)) {
      let fits = scalarFits.get(i);
      if (!fits) {
        fits = new Map();
        scalarFits.set(i, fits);
      }
      const cached = fits.get(target);
      if (cached !== undefined) return cached;
      const answer = value instanceof BigIntValue ? bigIntNumericFit(value.value, target) : evaluatedNumberFits(value, target);
      if (answer === undefined) return undefined;
      fits.set(target, answer);
      return answer;
    }
    if (target.Kind !== 'union') return undefined;
    if (memberAt(i, target)) return true;
    if (value instanceof BigIntValue) return target.Members.some((arm) => bigIntNumericFit(value.value, arm));
    // A union boundary can receive an evaluated Number through an intrinsic
    // numeric conversion. Test its actual magnitude; source digits and calls
    // to user conversion functions are unavailable during candidate ranking.
    return target.Members.some((arm) => arm.Kind === 'primitive'
      && (arm.Name === 'bigint' ? Number.isInteger(value.value)
        : (arm.Name === 'int' || arm.Name === 'uint' || isFloatTypeName(arm.Name))
          && fitsNumericType(value.value, arm.Name, arm.Arguments)));
  };
  const numericAdmission: NumericArgumentAdmission = source
    ? (i, target) => source.admits?.(i, target) ?? numericArgumentAdmits(i, target) : numericArgumentAdmits;
  const numericSource: ArgumentEvidence = { ...source, admits: numericAdmission, writtenAt: (i) => IsWrittenNumberArgument(values, i) };
  for (const signature of candidates) {
    const dependent = dependentCallSignature(signature, valueTypes, items, args, singletonAt, context, numericSource);
    if (dependent) (applied ??= new Map()).set(signature, dependent);
    for (const { type, byReference } of PlanReferenceArguments(dependent?.Parameters ?? signature.Parameters).contracts) {
      if (!byReference) continue;
      const wanted = type.Kind === 'reference' ? type.Target : type;
      for (let i = 0; i < args.length; i += 1) {
        if (admitted[i].has(type)) continue;
        let yes = false;
        if (args[i].Kind === 'reference') {
          // For construction, location evidence can establish the route. Its
          // Object member check belongs to the selected reference boundary.
          if (mentionsTypeParameter(wanted) || (construct && referents[i] instanceof ObjectValue)) yes = true;
          else yes = Q(yield* IsOfType(referents[i], wanted));
        }
        admitted[i].set(type, yes);
      }
    }
  }
  const viable: RankedSignature[] = [];
  let newNumberEvidence = false;
  if (checkedView?.Parameters) {
    // Recover the actual receiving positions after name placement and spread
    // iteration, using only values already read during this resolution.
    const remember = (i: number, type: TypeRecord) => {
      const value = referents[i];
      if (args[i].Kind === 'reference' || valueTypes[i].Kind === 'literal'
          || !(value instanceof NumberValue || value instanceof BigIntValue) || !hasPlainNumericMember(type, value)) return;
      const fixed: TypeRecord = { Kind: 'literal', Base: valueTypes[i], Value: value, FixedNumericDomain: true };
      args[i] = fixed;
      valueTypes[i] = fixed;
      newNumberEvidence = true;
    };
    const parameters = checkedView.Parameters.map((p) => p.Initial === undefined ? p : { ...p, Optional: true });
    const placement = items?.some((item) => item.name !== undefined) ? 'named' : 'positional';
    const byValue = parameters.every((p) => !p.Ref && p.Type.Kind !== 'reference') && !args.some((a) => a.Kind === 'reference');
    // When arity and names place every by-value argument, reuse the checked
    // binder directly. An unrelated class needs no second membership test.
    const byShape = byValue && (placement === 'named' ? parameters.filter((p) => p.Rest).length <= 1
      : !parameters.slice(0, -1).some((p) => p.Rest));
    const placed = byShape ? BindNamedArguments(parameters, args.map((_, i) => ({ name: items?.[i].name, value: i })),
      (remaining, indices) => assignArguments(remaining, indices.map((i) => valueTypes[i]), placement)) : undefined;
    if (placed && !placed.error) {
      placed.groups.forEach((indices, k) => {
        const type = parameterArgumentType(parameters[k]);
        indices.forEach((i) => remember(i, type));
      });
    } else {
      // Type-dependent placement needs the class identity from this method's
      // evaluation. Keep the checked contract and its applied type arguments.
      const declaration = checkedView[MethodContractDeclaration];
      const owner = declaration && signatures.find((s) => (s.Function as { ECMAScriptCode?: ParseNode }).ECMAScriptCode?.parent === declaration);
      const receiving = parameters.map((p, k) => {
        const runtime = owner?.Parameters[k]?.Type;
        if (p.Type.Kind === 'nominal' && runtime?.Kind === 'nominal' && p.Type.Declaration === runtime.Declaration
            && p.Type.DeclarationIdentity === undefined && runtime.DeclarationIdentity !== undefined) {
          return { ...p, Type: { ...p.Type, DeclarationIdentity: runtime.DeclarationIdentity } };
        }
        return p;
      });
      const view = { Parameters: receiving, Function: Value.undefined };
      const ranked = signatureTiers(view, args, valueTypes, (i, target) => admitted[i].get(target) === true, items, undefined, memberAt);
      ranked?.receivers.forEach((receiver, position) => {
        if (!receiver.byReference) remember(ranked.indices[position], receiver.type);
      });
    }
  }
  // The checked receiving view may have established a numeric domain after
  // reference admission. Its payload then has no adaptation privilege.
  if (newNumberEvidence && applied) {
    for (const signature of applied.keys()) {
      if (!applied.get(signature)?.contributions) continue;
      const fixed = dependentCallSignature(signature, valueTypes, items, args, singletonAt, context, numericSource);
      if (fixed) applied.set(signature, fixed);
      else applied.delete(signature);
    }
  }
  // Cache only the pairs actually queried by placement. A provisional yes
  // lets a whole fixed list be planned at once. A failed proof may expose a
  // different rest placement; each new pair is settled at most once.
  const sources = new Map<number, TypeRecord | undefined>();
  const conversions = new Map<TypeRecord, Map<number, boolean>>();
  const pending: { index: number, target: TypeRecord }[] = [];
  const conversionAdmits: DeclaredConversionAdmission = (index, target) => {
    if (!nominalClass(target)) return false;
    if (!sources.has(index)) sources.set(index, OrdinaryConversionSource(referents[index]));
    if (!sources.get(index)) return false;
    let row = conversions.get(target);
    if (!row) {
      row = new Map();
      conversions.set(target, row);
    }
    const prior = row.get(index);
    if (prior !== undefined) return prior;
    row.set(index, true);
    pending.push({ index, target });
    return true;
  };
  // Value evidence supplements the type reported by RuntimeTypeOf. In
  // particular a tuple stamp survives erasure to any. An arbitrary array
  // or Proxy supplies no such proof. Binding still validates the winner.
  const established = (i: number, target: TypeRecord): boolean => {
    const value = referents[i];
    if (value instanceof ObjectValue) {
      if (target.Kind === 'nominal' && target.LibraryName) return OrdinaryLibraryEvidence(value, target.LibraryName);
      if (target.Kind !== 'tuple') return false;
      const actual = (value as { TypedTuple?: TupleStorageShape }).TypedTuple;
      const wanted = TupleStorageShapeOf(target);
      return !!actual && !!wanted && TupleStorageSatisfies(actual, wanted, (a, b) => SameType(a, b));
    }
    if (target.Kind !== 'literal' || !SameValue(value, target.Value)) return false;
    // Equal payloads from another enum or numeric domain are not a tag.
    const type = valueTypes[i];
    return SameType(type.Kind === 'literal' ? type.Base : type, target.Base);
  };
  function* place(signature: OverloadSignature, placement?: ConstructPlacement): PlainEvaluator<RankedSignature | null> {
    const dependent = applied?.get(signature);
    let ranked: RankedSignature | null;
    for (;;) {
      ranked = signatureTiers(signature, args, valueTypes, (i, type) => admitted[i].get(type) === true, items, numericAdmission, established, conversionAdmits, undefined, placement, dependent,
        (i, target) => CompositeMembership(referents[i], target));
      if (!pending.length) break;
      for (const { index, target } of pending) {
        const plan = Q(yield* PlanOrdinaryNominalConversion(referents[index], target, sources.get(index)));
        conversions.get(target)!.set(index, !!plan && 'candidate' in plan);
      }
      pending.length = 0;
    }
    if (!ranked) return null;
    for (let at = 0; at < ranked.receivers.length; at += 1) {
      const i = ranked.indices[at];
      const parameter = ranked.receivers[at].type;
      if (parameter?.Kind === 'parameter' && parameter.Constraint?.Kind === 'family-pattern') {
        const yes = Q(yield* ConstraintAdmits(args[i].Kind === 'reference' ? args[i].Target : args[i], parameter.Constraint));
        if (!yes) return null;
      }
    }
    return ranked;
  }
  const memberEvidence = construct ? values.map(() => new Map<TypeRecord, ConstructMemberEvidence>()) : undefined;
  const evidence: ConstructEvidenceLookup = (i, type) => {
    const row = memberEvidence![i];
    const cached = row.get(type);
    if (cached) return cached;
    const state = constructMemberEvidence(referents[i], valueTypes[i], type);
    row.set(type, state);
    return state;
  };
  for (const signature of candidates) {
    const ranked = Q(yield* place(signature, construct ? { evidence } : undefined));
    if (ranked) viable.push(ranked);
  }
  const selectAt = (rows: RankedSignature[], at?: TypeRecord) => selectRankedOverloads(rankDirectBindings(rows, valueTypes, at, numericSource), at);
  const select = (rows: RankedSignature[]) => {
    const chosen = selectAt(rows, context);
    return converted && chosen.Kind === 'ambiguous' ? selectAt(rows, contextualType) : chosen;
  };
  if (construct) {
    // A proved winner (including a fallback) always wins on ordinary evidence.
    // With no such winner, membership may be owed at a uniquely placed arm.
    let selected: RankedSignature | undefined;
    if (viable.length) {
      const winner = select(viable);
      if (winner.Kind !== 'resolved') return winner;
      selected = viable.find((row) => row.sig === winner.Signature)!;
    } else {
      for (const signature of candidates) {
        const row = Q(yield* place(signature, { evidence, allowPending: true }));
        if (!row) continue;
        if (selected) return { Kind: 'ambiguous', Deferred: true };
        if (signature.Parameters.some((p, i) => p.Rest || (i + 1 < signature.Parameters.length && (p.Optional || p.Initial !== undefined)))) {
          const other = Q(yield* place(signature, { evidence, allowPending: true, shortestFirst: true }));
          if (!other || !SameArgumentPlacement(row.groups!, other.groups!)
              || row.receivers.some((r, i) => !SameType(r.type, other.receivers[i].type))) return { Kind: 'ambiguous', Deferred: true };
          // Equal outer counts do not prove unique nested tuple leaves. For
          // competing runs, rule out each chosen destination and ask the same
          // binder whether an intermediate partition can receive that occurrence.
          for (const [i, receiver] of row.receivers.entries()) {
            const collected = receiver.parameter.Type;
            if (!receiver.parameter.Rest || collected.Kind !== 'tuple' || TupleStorageShapeOf(collected)) continue;
            const alternate = Q(yield* place(signature, { evidence, allowPending: true, excludeLeaf: { index: row.indices[i], type: receiver.type } }));
            if (alternate) return { Kind: 'ambiguous', Deferred: true };
          }
        }
        selected = row;
      }
      if (!selected) return { Kind: 'none' };
    }
    const inputs = new Map(selected.receivers.map((r, i) => [selected.indices[i],
      { type: r.type, byReference: r.byReference }]));
    return { Kind: 'resolved', Signature: selected.sig, Groups: selected.groups, Inputs: inputs, Deferred: !viable.length };
  }
  if (!current) return select(viable);
  const winner = select(viable.filter(({ sig }) => current.has(sig)));
  if (winner.Kind !== 'resolved') return winner;
  const displaced: PlacedOverload[] = [];
  for (const view of views) {
    const members = new Set(view);
    const previous = select(viable.filter(({ sig }) => members.has(sig)));
    if (previous.Kind === 'resolved' && previous.Signature.Function !== winner.Signature.Function
        && !displaced.some((prior) => prior.Signature.Function === previous.Signature.Function)) displaced.push(previous);
  }
  return displaced.length ? { ...winner, Displaced: displaced } : winner;
}

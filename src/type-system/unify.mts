import type { ParseNode } from '../parser/ParseNode.mts';
import { Value } from '../value.mts';
import { joinTypes } from './logical-types.mts';
import { CanonicalizeType } from './intern.mts';
import { iterationInterfaceRecord, protocolNameOf } from './iteration-types.mts';
import { makePrimitive, substituteTypeParameters, type TypeRecord } from './records.mts';
import { InterfaceApplicationsOf, IsAssignable, SameType } from './relations.mts';
import { WithoutFound } from './narrowing.mts';
import type { OpenApplication, OpenApplicationOperator } from './open-applications.mts';

/**
 * proposal-runtime-types #sec-computed-constraints, #sec-variadic-parameters:
 * the STRUCTURAL rung of inference, shared.
 *
 * A parameter binds from the argument a formal annotated with exactly it
 * receives; that is the positional rule and it is the first rung. A formal
 * annotated `items: [].<T>`, `m: Map.<K, V>`, `cb: (x: T) => void`, or `i:
 * Iterable.<T>` reaches the parameter THROUGH a shape, and binding through the
 * shape is this walk: the formal's type, with the parameters still unbound
 * left as ~parameter~ records, is matched against the argument's type, and
 * each ~parameter~ record met binds to what stands opposite it.
 *
 * The checker ran this over Static Types and the run time did not run it at
 * all, binding `any` where the positional rule saw nothing - so the two sides
 * disagreed about every such call, silently, until the `any` fallback was
 * removed and the disagreement became a refusal. One walk, over Type Records,
 * which both sides have: the checker passes Static Types and the run time
 * passes RuntimeTypeOf of the values. The two helpers a caller supplies are
 * the ones whose implementation each side already owns.
 */
export interface UnifyHelpers {
  /** Whether _t_ mentions any ~parameter~ record, however deeply. */
  mentionsTypeParameter(t: TypeRecord | null): boolean;
  /** _t_ with each ~parameter~ record named in _bindings_ replaced by its binding. */
  substituteTypeParameters(t: TypeRecord | null, bindings: ReadonlyMap<string, TypeRecord>): TypeRecord | null;
}

export const ITERATION_INTERFACES_FOR_INFERENCE = ['Iterable', 'Iterator', 'IterableIterator'] as const;

/** A literal widened to its base, as a binding from an argument reads it, and an object at the type it is declared with. */
export function widenForBinding(t: TypeRecord): TypeRecord {
  if (t.Kind === 'literal') {
    return ((t as { Base?: TypeRecord }).Base ?? t) as TypeRecord;
  }
  return WithoutFound(t);
}

/**
 * The element type an iterable-typed value yields, or *null* where it yields
 * none: an array's [[Element]], the join of a tuple's positions, a `string`'s
 * characters, or a nominal's first type argument. Shared by the inference here
 * and by the checker; the `for`-`of` walk derives a Map's pair separately,
 * that being a binding question rather than an element one.
 */
export function elementTypeOfIterable(t: TypeRecord | null): TypeRecord | null {
  if (!t) {
    return null;
  }
  if (t.Kind === 'array') {
    return (t as { Element?: TypeRecord }).Element ?? null;
  }
  if (t.Kind === 'tuple') {
    const elements = (t as { Elements?: readonly { Type: TypeRecord }[] }).Elements ?? [];
    if (elements.length === 0) {
      return null;
    }
    return elements.length === 1
      ? elements[0]!.Type
      : CanonicalizeType({ Kind: 'union', Members: elements.map((e) => e.Type) } as TypeRecord);
  }
  const base = t.Kind === 'literal' ? (t as { Base?: TypeRecord }).Base : t;
  if (base && base.Kind === 'primitive' && (base as { Name?: string }).Name === 'string') {
    return makePrimitive('string') as TypeRecord;
  }
  if (t.Kind === 'nominal' && t.Arguments.length > 0) {
    const first = t.Arguments[0];
    return typeof first === 'number' ? null : first as TypeRecord;
  }
  return null;
}

const openApplicationOf = (t: TypeRecord): OpenApplicationOperator | undefined => (
  t.Kind === 'deferred' && (t.Operator as { type?: string }).type === 'OpenApplication' ? t.Operator as OpenApplicationOperator : undefined);

/**
 * #sec-computed-constraints: the applications of the declaration that _param_
 * applies which _arg_ is, or reaches through `extends` and `implements`. So an
 * instance of `class C extends A.<3>` supplies 3 to the `N` of an `A.<N>`.
 */
function applicationsFor(param: TypeRecord, arg: TypeRecord): readonly TypeRecord[] {
  const applied = openApplicationOf(param)?.Callee ?? param;
  if (applied.Kind !== 'nominal' || arg.Kind !== 'nominal' || !applied.Declaration) return [];
  return arg.Declaration === applied.Declaration ? [arg] : InterfaceApplicationsOf(arg, applied.Declaration);
}

/**
 * What an application that waits for some of its arguments
 * (#sec-bindtypearguments) gives each parameter of its declaration.
 */
function waitingArguments(param: TypeRecord): (TypeRecord | undefined)[] | undefined {
  const operator = openApplicationOf(param);
  if (!operator || operator.Callee.Kind !== 'nominal') return undefined;
  const parameters = (operator.Callee.Declaration as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters?.TypeParameterList ?? [];
  const pack = parameters.findIndex((parameter) => parameter.IsVariadic);
  const received: (TypeRecord | undefined)[] = [];
  for (const [i, operand] of ((param as OpenApplication).Operands as readonly TypeRecord[]).entries()) {
    const name = operator.Names[i];
    const at = name === undefined ? i : parameters.findIndex((parameter) => parameter.BindingIdentifier.name === name);
    if (operator.Spreads[i]) {
      // A pack that is passed on whole is the pack that receives it.
      if (at === pack && i === operator.Spreads.length - 1 && operand.Kind === 'tuple') received[at] = operand.Elements[0]?.Type;
    } else if (pack < 0 || at < pack) received[at] = operand;
  }
  return received;
}

/** The generic `mentions` a caller without its own can use. */
export function mentionsParameterNamed(t: TypeRecord | null, names: ReadonlySet<string>, seen: Set<object> = new Set()): boolean {
  if (!t || seen.has(t)) {
    return false;
  }
  seen.add(t);
  if (t.Kind === 'parameter') {
    return names.has((t as { Name: string }).Name);
  }
  if (openApplicationOf(t)) {
    return (t as OpenApplication).Operands.some((operand) => mentionsParameterNamed(operand as TypeRecord, names, seen));
  }
  const r = t as {
    Members?: readonly TypeRecord[],
    Arguments?: readonly (TypeRecord | number)[],
    Element?: TypeRecord,
    Elements?: readonly { Type?: TypeRecord }[],
    Signatures?: readonly { Parameters?: readonly { Type?: TypeRecord }[], Return?: TypeRecord | null }[],
    Properties?: readonly { type?: TypeRecord }[],
  };
  if (r.Members?.some((m) => mentionsParameterNamed(m, names, seen))) {
    return true;
  }
  if (r.Arguments?.some((a) => typeof a !== 'number' && mentionsParameterNamed(a, names, seen))) {
    return true;
  }
  // The extent of `[N].<T>` is a parameter position too (round 5, Q8): a
  // shape that mentions `N` only there was read as mentioning no parameter,
  // and structural inference returned before binding it.
  const extent = (r as { Extent?: number | 'dynamic' | TypeRecord }).Extent;
  if (extent && typeof extent === 'object' && mentionsParameterNamed(extent, names, seen)) {
    return true;
  }
  if (r.Element && mentionsParameterNamed(r.Element, names, seen)) {
    return true;
  }
  if (r.Elements?.some((e) => mentionsParameterNamed(e.Type ?? null, names, seen))) {
    return true;
  }
  if (r.Signatures?.some((s) => (s.Parameters ?? []).some((p) => mentionsParameterNamed(p.Type ?? null, names, seen)) || mentionsParameterNamed(s.Return ?? null, names, seen))) {
    return true;
  }
  if (r.Properties?.some((p) => mentionsParameterNamed(p.type ?? null, names, seen))) {
    return true;
  }
  return false;
}

/** The generic `substitute` a caller without its own can use: by parameter name. */
export function substituteParametersNamed(t: TypeRecord | null, bindings: ReadonlyMap<string, TypeRecord>): TypeRecord | null {
  if (!t) {
    return t;
  }
  if (t.Kind === 'parameter') {
    return bindings.get((t as { Name: string }).Name) ?? t;
  }
  if (t.Kind === 'deferred' && t.Operator === 'iterator-completion') return substituteTypeParameters(t, bindings);
  const r = t as {
    Members?: readonly TypeRecord[],
    Arguments?: readonly (TypeRecord | number)[],
    Element?: TypeRecord,
    Elements?: readonly { Type?: TypeRecord }[],
    Signatures?: readonly { Parameters?: readonly { Type?: TypeRecord }[], Return?: TypeRecord | null }[],
    Properties?: readonly { type?: TypeRecord }[],
  };
  const sub = (x: TypeRecord | null | undefined): TypeRecord | null => substituteParametersNamed(x ?? null, bindings);
  if (r.Members) {
    return { ...t, Members: r.Members.map((m) => sub(m) as TypeRecord) } as TypeRecord;
  }
  if (r.Arguments && r.Arguments.length > 0) {
    return { ...t, Arguments: r.Arguments.map((a) => (typeof a === 'number' ? a : sub(a) as TypeRecord)) } as TypeRecord;
  }
  if (r.Elements) {
    return { ...t, Elements: r.Elements.map((e) => (e.Type ? { ...e, Type: sub(e.Type) as TypeRecord } : e)) } as unknown as TypeRecord;
  }
  if (r.Element) {
    return { ...t, Element: sub(r.Element) as TypeRecord } as TypeRecord;
  }
  if (r.Signatures) {
    return {
      ...t,
      Signatures: r.Signatures.map((s) => ({
        ...s,
        Parameters: (s.Parameters ?? []).map((p) => ({ ...p, Type: sub(p.Type) ?? p.Type })),
        Return: sub(s.Return ?? null) ?? s.Return,
      })),
    } as unknown as TypeRecord;
  }
  if (r.Properties) {
    return { ...t, Properties: r.Properties.map((p) => ({ ...p, type: sub(p.type) ?? p.type })) } as unknown as TypeRecord;
  }
  return t;
}

/**
 * Bind the type parameters in _names_ from _argumentTypes_ through _parameters_
 * into _into_. A binding already in _into_ keeps; the walk never overrules one.
 * A null argument type binds nothing (it is unknown, not absent).
 */
export function unifyTypeParameters(
  parameters: readonly { Type?: TypeRecord | null, Rest?: boolean }[],
  suppliedTypes: readonly (TypeRecord | null)[],
  names: ReadonlySet<string>,
  into: Map<string, TypeRecord>,
  helpers: UnifyHelpers,
): void {
  // #sec-narrowing-flow: a test leaves an object the type it is declared with,
  // and that is the type a parameter binds to.
  const argumentTypes = suppliedTypes.map((type) => type && WithoutFound(type));
  // The names THIS call has bound, as distinct from the ones already in `into`
  // when it started. A context seed is placed in the map before unification and
  // wins by being there - "a call binds from its context BEFORE its arguments,
  // and a seed the argument contradicts is dropped" - so a seed and an argument
  // are different rungs of the ladder and must not be merged. Only same-rung
  // contributions join, which is what this set decides.
  const writtenHere = new Set<string>();
  const match = (param: TypeRecord | null, arg: TypeRecord | null): void => {
    if (!param || !arg) {
      return;
    }
    if (param.Kind === 'parameter') {
      const name = (param as { Name: string }).Name;
      if (names.has(name) && (writtenHere.has(name) || !into.has(name))) {
        // A LITERAL-TYPED CONSTRAINT keeps the literal. #sec-type-parameters:
        // "Where a parameter's evaluated constraint is a literal type or a union
        // of literal types, the binding inferred for that parameter from a call
        // argument is the literal type of the argument's value, NOT the widened
        // base. The binding is then checked against the constraint as any
        // binding is."
        //
        // Widening unconditionally made the rule unreachable: a
        // `<T: "a" | "b">` bound `T` to `string`, so `let r: "a" = pick("a")`
        // was refused although the argument is exactly what the constraint
        // admits, and no argument could ever satisfy the constraint by
        // inference. An unconstrained parameter still widens, which is what
        // makes `id("a")` a `string` rather than a one-value type.
        const constraint = (param as { Constraint?: TypeRecord }).Constraint;
        // A DEFERRED `keyof` counts as literal-constrained too. `keyof T` is
        // always a union of literal key types once `T` is known, so the rule
        // that a literal-typed constraint keeps the literal applies to it -
        // but the constraint is not yet a union of literals, it is a deferred
        // record waiting on `T`. Reading only the record's kind widened `'a'`
        // to `string`, and `T[K]` then evaluated to `P[string]`, which is not a
        // member access at all.
        const deferredKeyof = !!constraint && constraint.Kind === 'deferred'
          && (constraint as { Operator?: unknown }).Operator === 'keyof';
        // A CONSTRAINT KEEPS THE LITERAL. Widening a literal argument to its base
        // made the binding assignable to no sized type - `f(200)` for
        // `f<T: uint8>` bound `number` - which is why the constraint check had
        // to skip such bindings to avoid refusing every fitting literal. The
        // literal is what the program wrote, `sec-literal-propagation` admits it
        // in any typed position, and a constrained parameter is one; the
        // unconstrained case still widens, which is what the ladder's own
        // example (`new Box(1)` is `Box.<number>`) describes.
        // A COMPUTED constraint counts as a constraint. It resolves to no
        // record at the declaration - a builder call over a parameter not yet
        // bound - so reading only `Constraint` made `K: keysOf(T)` look
        // unconstrained and widened `"name"` to `string`, where `K: "a" | "b"`
        // kept it for the same argument in the same position. The constraint
        // check evaluates the builder once the bindings exist and refuses a
        // literal that does not fit, so keeping it here is safe.
        const computedConstraint = (param as { ComputedConstraint?: boolean }).ComputedConstraint === true;
        //
        // ANY constraint, which is what #sec-computed-constraints says: "Where a
        // parameter has an evaluated constraint AT ALL, the binding inferred for
        // it from a call argument is the LITERAL type of the argument's value,
        // not the widened base. This was stated for a constraint that is a
        // literal type or a union of literal types and HOLDS FOR ANY
        // CONSTRAINT: the constraint is a contextual type, and
        // [#sec-literal-propagation] gives a literal in a position with one the
        // type of that position."
        //
        // The list this replaced admitted a literal constraint, a primitive, a
        // computed one, a deferred `keyof`, and a union whose members are ALL
        // literals - and widened for a union with one non-literal member, for a
        // tuple constraint and for an object constraint. So `f({ a: 1 })` at
        // `T: { a: uint8 }` was refused with a message naming `number` and
        // `uint.<8>`, and `f(1)` at `T: uint8 | string` likewise, while `f(1)`
        // at `T: uint8` was accepted - one rule, five shapes it did not reach.
        //
        // Nothing is admitted that the constraint would not: the clause
        // continues "The binding is then checked against the constraint as any
        // binding is, admitting a literal - or a union or tuple of them, which
        // is what several arguments contribute - that fits it." An
        // UNCONSTRAINED parameter still widens, which is the case the ladder's
        // own example describes.
        // A VALUE parameter binds a value: the 3 of an `A.<3>` matched with
        // `A.<N>` (#sec-parameter-kinds).
        const { Declaration, CapturedDeclaration } = param as { Declaration?: ParseNode.TypeParameter, CapturedDeclaration?: ParseNode.TypeParameter };
        const literalConstrained = computedConstraint || deferredKeyof || !!constraint || !!(Declaration ?? CapturedDeclaration)?.IsValueParameter;
        // THE JOIN OF EVERY ARGUMENT CONTRIBUTION, not the first. A parameter
        // in two positions was fixed by whichever argument came first and every
        // later one checked against it, so `add(200, 100)` for
        // `add<T: uint8>(a: T, b: T)` was refused - `100` against `200` - and
        // `both(u, s)` for `both<T>(a: T, b: T)` refused a `string` against a
        // `uint8` rather than binding their join. A type inferred from several
        // sources must not depend on the order they were written in.
        const contributed = literalConstrained ? arg : widenForBinding(arg);
        // An `any` contributes NOTHING to a join. A callback's unannotated
        // parameter reaches unification as `any` - `g(a, (v) => ...)` for
        // `g<T>(a: [].<T>, cb: (v: T) => void)` - and joining it with the
        // array's `uint8` gave `any`, so the callback body stopped being
        // checked. The array is what carries the information; the callback is
        // the position the binding flows INTO.
        const already = writtenHere.has(name) ? into.get(name) : undefined;
        if (already !== undefined && contributed.Kind === 'any') {
          return;
        }
        writtenHere.add(name);
        into.set(name, already === undefined ? contributed : joinTypes(already, contributed));
      }
      return;
    }
    // An INTERFACE-typed parameter. `Iterable.<T>` resolves to a STRUCTURAL
    // record with T buried inside `[Symbol.iterator]`'s return's `next`'s
    // return, so neither the [[Arguments]] walk below nor the [[Element]] one
    // can see it. Recovered by RECONSTRUCTION: for each variable still unbound,
    // rebuild the interface at that variable and ask whether it is the
    // parameter's own type - one `SameType` per candidate, and exact.
    // #sec-iteration-types: a protocol is an interface type that carries its
    // arguments, so a variable written as its element binds from the element
    // the argument iterates, or from the argument's own first argument where
    // it is a protocol too.
    if (protocolNameOf(param) !== undefined) {
      const first = (param as unknown as { Arguments: readonly (TypeRecord | number)[] }).Arguments[0];
      const sameDeclaration = arg.Kind === 'nominal' && (arg as { Declaration?: unknown }).Declaration === (param as { Declaration?: unknown }).Declaration;
      if (!sameDeclaration && first && typeof first !== 'number' && first.Kind === 'parameter'
        && [...names].includes((first as { Name: string }).Name) && !into.has((first as { Name: string }).Name)) {
        const own = protocolNameOf(arg) !== undefined ? (arg as unknown as { Arguments: readonly (TypeRecord | number)[] }).Arguments[0] : undefined;
        const element = own !== undefined && typeof own !== 'number' ? own : elementTypeOfIterable(arg);
        if (element) into.set((first as { Name: string }).Name, widenForBinding(element));
        return;
      }
    }
    if (param.Kind === 'object') {
      for (const candidate of names) {
        if (into.has(candidate)) {
          continue;
        }
        const variable = { Kind: 'parameter', Name: candidate } as unknown as TypeRecord;
        for (const interfaceName of ITERATION_INTERFACES_FOR_INFERENCE) {
          const rebuilt = iterationInterfaceRecord(interfaceName, [variable]);
          if (rebuilt && SameType(rebuilt, param)) {
            const element = elementTypeOfIterable(arg);
            if (element) {
              into.set(candidate, widenForBinding(element));
            }
            return;
          }
        }
      }
    }
    // An OBJECT parameter against an object argument, or a nominal whose
    // structure is one: each declared property binds against the argument's
    // property of that key, so `f<T>(o: { a: T })` binds T from `{ a: (1 :=
    // uint8) }`. (An iteration interface was tried first, above.)
    if (param.Kind === 'object') {
      const pProps = (param as { Properties?: readonly { key: string, type?: TypeRecord }[] }).Properties ?? [];
      const aShape = arg.Kind === 'object' ? arg : (arg.Kind === 'nominal' ? (arg as { Structure?: TypeRecord }).Structure : undefined);
      const aProps = aShape && aShape.Kind === 'object'
        ? (aShape as { Properties?: readonly { key: string, type?: TypeRecord }[] }).Properties
        : undefined;
      if (aProps) {
        for (const pp of pProps) {
          const ap = aProps.find((q) => q.key === pp.key);
          if (pp.type && ap?.type) {
            match(pp.type, ap.type);
          }
        }
        return;
      }
    }
    // A UNION parameter: the arm whose KIND the argument has binds, tried
    // before assignability (an arm still mentioning an unbound variable admits
    // almost anything); then the arm the argument is assignable to; then, as
    // the ordinary first-binding case, an arm that mentions a variable at all.
    // Where two arms admit the argument the FIRST is taken.
    if (param.Kind === 'union') {
      const members = (param as { Members?: readonly TypeRecord[] }).Members ?? [];
      const argLibrary = (arg as { LibraryName?: string }).LibraryName;
      const declared = members.find((arm) => helpers.mentionsTypeParameter(arm) && applicationsFor(arm, arg).length > 0);
      if (declared) {
        match(declared, arg);
        return;
      }
      for (const arm of members) {
        if (helpers.mentionsTypeParameter(arm) && arm.Kind === arg.Kind
            && (arm.Kind !== 'nominal' || (arm as { LibraryName?: string }).LibraryName === argLibrary)) {
          match(arm, arg);
          return;
        }
      }
      for (const arm of members) {
        const substituted = helpers.substituteTypeParameters(arm, into);
        if (helpers.mentionsTypeParameter(arm) && substituted && IsAssignable(arg, substituted)) {
          match(arm, arg);
          return;
        }
      }
      for (const arm of members) {
        if (helpers.mentionsTypeParameter(arm)) {
          match(arm, arg);
          return;
        }
      }
      return;
    }
    const pArgs = waitingArguments(param) ?? (param as { Arguments?: readonly (TypeRecord | number)[] }).Arguments;
    if (pArgs && (arg as { Arguments?: readonly (TypeRecord | number)[] }).Arguments) {
      const reached = applicationsFor(param, arg);
      for (const application of reached.length > 0 ? reached : [arg]) {
        const aArgs = (application as { Arguments?: readonly (TypeRecord | number)[] }).Arguments ?? [];
        pArgs.forEach((pa, i) => {
          const aa = aArgs[i];
          if (pa !== undefined && typeof pa !== 'number' && aa !== undefined && typeof aa !== 'number') {
            match(pa, aa);
          }
        });
      }
      return;
    }
    const pEl = (param as { Element?: TypeRecord }).Element;
    const aEl = (arg as { Element?: TypeRecord }).Element;
    if (pEl && aEl) {
      // A value parameter in the extent position, `[N].<T>`, binds to the
      // argument's stated extent as a literal (#sec-constraint-and-argument-
      // environments: an extent is a value argument), as Rust infers a const
      // generic from `[u8; N]`. Only the element was matched, so `N` stayed
      // unbound and a later read of it failed as "[Function] is not a type"
      // (round 5, Q8).
      const pExtent = (param as { Extent?: number | 'dynamic' | TypeRecord }).Extent;
      const aExtent = (arg as { Extent?: number | 'dynamic' | TypeRecord }).Extent;
      if (pExtent && typeof pExtent === 'object' && pExtent.Kind === 'parameter' && typeof aExtent === 'number') {
        // Bound directly, not through `match`, which widens a literal to its
        // base: an extent is a value, and `N` must stay the literal 2, not
        // `uint32`, for the body to read it as a number.
        const name = (pExtent as { Name: string }).Name;
        if (names.has(name) && !into.has(name)) {
          into.set(name, { Kind: 'literal', Value: Value(aExtent), Base: makePrimitive('uint', [32]) } as unknown as TypeRecord);
          writtenHere.add(name);
        }
      } else if (pExtent && typeof pExtent === 'object' && aExtent && typeof aExtent === 'object') {
        match(pExtent, aExtent);
      }
      match(pEl, aEl);
      return;
    }
    // A TUPLE pattern, `p: [T, ...Rest]`, against a tuple argument: fixed
    // positions pairwise, and a rest element to the tuple of what remains.
    const pEls = (param as { Elements?: readonly { Type: TypeRecord, Rest?: boolean }[] }).Elements;
    const aEls = (arg as { Elements?: readonly { Type: TypeRecord, Rest?: boolean }[] }).Elements;
    if (pEls && aEls) {
      pEls.forEach((pe, i) => {
        if (pe.Rest) {
          match(pe.Type, { Kind: 'tuple', Elements: aEls.slice(i).map((e) => ({ Type: e.Type, Rest: false, Initial: 'none' })) } as unknown as TypeRecord);
        } else if (aEls[i]) {
          match(pe.Type, aEls[i]!.Type);
        }
      });
      return;
    }
    if (pEls && aEl) {
      // A tuple pattern against an array binds each fixed position to the
      // element type and a rest to the array itself.
      pEls.forEach((pe) => {
        match(pe.Type, pe.Rest ? arg : aEl);
      });
      return;
    }
    // A FUNCTION parameter: a callback's shape says what a variable is as
    // plainly as a direct position does; `K` in `f<K>(cb: () => K)` is known
    // from nowhere else. Compare single signatures positionally, collecting a
    // rest parameter's whole run into its inferred tuple.
    type SigShape = {
      Parameters?: readonly { Type?: TypeRecord, Rest?: boolean }[],
      Return?: TypeRecord | null,
      InferredReturn?: TypeRecord | null,
      ReturnType?: TypeRecord | null,
    };
    const pSigs = (param as { Signatures?: readonly SigShape[] }).Signatures;
    const aSigs = (arg as { Signatures?: readonly SigShape[] }).Signatures;
    if (pSigs?.length === 1 && aSigs?.length === 1) {
      const pSig = pSigs[0]!;
      const aSig = aSigs[0]!;
      for (const [i, pp] of (pSig.Parameters ?? []).entries()) {
        // #sec-variadic-parameters: a callback rest binds the parameter run,
        // just as a value rest binds its arguments, rather than its first slot.
        if (pp.Rest && pp.Type?.Kind === 'parameter') {
          const tail = (aSig.Parameters ?? []).slice(i);
          if (tail.every((entry) => entry.Type)) {
            match(pp.Type, { Kind: 'tuple', Elements: tail.map((entry) => ({
              Type: entry.Type!, Rest: entry.Rest === true, Initial: 'none',
            })) });
          }
          break;
        }
        const ap = (aSig.Parameters ?? [])[i];
        if (pp?.Type && ap?.Type) {
          match(pp.Type, ap.Type);
        }
      }
      const pReturn = pSig.Return ?? pSig.InferredReturn ?? pSig.ReturnType;
      const aReturn = aSig.Return ?? aSig.InferredReturn ?? aSig.ReturnType;
      if (pReturn && aReturn) {
        match(pReturn, aReturn);
      }
    }
  };
  // #sec-computed-constraints. Direct occurrences share one join. Freeze
  // that evidence before walking nested types, independently of source order.
  // A structural match can still supply a different, unbound parameter.
  for (let i = 0; i < parameters.length; i += 1) {
    const p = parameters[i];
    if (p.Rest) break;
    if (p.Type?.Kind === 'parameter') match(p.Type, argumentTypes[i] ?? null);
  }
  writtenHere.clear();
  for (let i = 0; i < parameters.length; i += 1) {
    const p = parameters[i]!;
    const pt = p.Type ?? null;
    if (p.Rest === true && pt) {
      // #sec-variadic-parameters rung one: a REST parameter annotated with a
      // type parameter, `...xs: Ts`, binds it to the TUPLE of the trailing
      // arguments' types; one annotated with an array binds through its
      // element against each trailing argument.
      const trailing = argumentTypes.slice(i);
      if (pt.Kind === 'parameter') {
        const name = (pt as { Name: string }).Name;
        if (names.has(name) && !into.has(name) && trailing.every((a) => a !== null)) {
          into.set(name, {
            Kind: 'tuple',
            Elements: trailing.map((a) => ({ Type: widenForBinding(a!), Rest: false, Initial: 'none' })),
          } as unknown as TypeRecord);
        }
      } else if (pt.Kind === 'array') {
        for (const a of trailing) {
          match((pt as { Element: TypeRecord }).Element, a);
        }
      } else {
        match(pt, argumentTypes[i] ?? null);
      }
      break;
    }
    if (pt?.Kind !== 'parameter') match(pt, argumentTypes[i] ?? null);
  }
}

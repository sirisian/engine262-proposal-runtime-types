import type { ParseNode } from '../parser/ParseNode.mts';
import { Value } from '../value.mts';
import { joinTypes } from './logical-types.mts';
import { CanonicalizeType } from './intern.mts';
import { builtinDeclaredProtocols, iterationInterfaceRecord, protocolNameOf } from './iteration-types.mts';
import { StaticIterationContribution } from './iteration-contribution.mts';
import { keyAdmittedBy, literalFitsNumericType } from './literal-fit.mts';
import { makePrimitive, SignatureDeclaration, substituteTypeParameters, type SignatureRecord, type TypeRecord } from './records.mts';
import { InterfaceApplicationsOf, IsAssignable, SameType } from './relations.mts';
import { SubstituteTypeArguments } from './runtime.mts';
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
 * passes RuntimeTypeOf of the values.
 */

export const ITERATION_INTERFACES_FOR_INFERENCE = ['Iterable', 'Iterator', 'IterableIterator'] as const;

/** The type of a part of a literal argument that isn't known. It supplies nothing to a type parameter. */
export const unsupplied: TypeRecord = { Kind: 'any' };

/** A literal widened to its base, as a binding from an argument reads it, and an object at the type it is declared with. */
export function widenForBinding(t: TypeRecord): TypeRecord {
  if (t.Kind === 'literal') {
    return ((t as { Base?: TypeRecord }).Base ?? t) as TypeRecord;
  }
  return WithoutFound(t);
}

/**
 * Whether what a literal supplies to a parameter keeps its literal type: the
 * parameter is a value, or its constraint names values.
 */
export function KeepsLiteral(parameter: Extract<TypeRecord, { Kind: 'parameter' }>): boolean {
  const namesValues = (type: TypeRecord): boolean => type.Kind === 'literal'
    || (type.Kind === 'union' && type.Members.every(namesValues))
    || (type.Kind === 'deferred' && type.Operator === 'keyof');
  const declaration = parameter.CapturedDeclaration ?? (parameter as { Declaration?: ParseNode.TypeParameter }).Declaration;
  return !!declaration?.IsValueParameter || (!!parameter.Constraint && namesValues(parameter.Constraint));
}

/** The members of a type, with its arguments in the place of its declaration's parameters. */
export const ShapeOf = (t: TypeRecord | null): TypeRecord | null => (
  t?.Kind === 'nominal' ? (t.Structure ? SubstituteTypeArguments(t.Structure, t.Declaration, t.Arguments) : null) : t);

/** What the elements of an array are written for where a formal takes one: those of an array, a window or an iteration interface. */
export function ElementFormalOf(formal: TypeRecord): TypeRecord | null {
  if (formal.Kind === 'array') return formal.Element;
  const [element] = formal.Kind === 'nominal' && (protocolNameOf(formal) !== undefined || formal.LibraryName === 'Span' || formal.LibraryName === 'ReadonlySpan')
    ? formal.Arguments : [];
  return typeof element === 'object' ? element : null;
}

/** The class that one extends, at the arguments that it is given there. */
const baseOf = (t: Extract<TypeRecord, { Kind: 'nominal' }>): TypeRecord | null => (
  t.Base ? SubstituteTypeArguments(t.Base, t.Declaration, t.Arguments) : null);

/**
 * The element type an iterable-typed value yields, or *null* where it yields
 * none: an array's [[Element]], the join of a tuple's positions, a `string`'s
 * characters, what an iterator method gives, or what a built-in class declares
 * to iterate, the pairs of a `Map` for one. Shared by the inference here and by
 * the checker.
 */
export function elementTypeOfIterable(t: TypeRecord | null): TypeRecord | null {
  if (!t) return null;
  if (t.Kind === 'array') return t.Element;
  if (t.Kind === 'tuple' || t.Kind === 'union') {
    const types = t.Kind === 'tuple' ? t.Elements.map((e) => e.Type) : t.Members.map(elementTypeOfIterable);
    if (types.length === 0 || types.includes(null)) return null;
    return types.length === 1 ? types[0] : CanonicalizeType({ Kind: 'union', Members: types as TypeRecord[] });
  }
  const base = t.Kind === 'literal' ? t.Base : t;
  if (base?.Kind === 'primitive') return base.Name === 'string' ? makePrimitive('string') : null;
  const yielded = StaticIterationContribution(t, ShapeOf).element;
  if (yielded || t.Kind !== 'nominal') return yielded;
  if (!t.LibraryName && protocolNameOf(t) === undefined) return elementTypeOfIterable(baseOf(t));
  const iterable = builtinDeclaredProtocols(t.LibraryName, t.Arguments).find((p) => protocolNameOf(p)!.endsWith('Iterable')) as typeof t | undefined;
  const [element] = (iterable ?? t).Arguments;
  return typeof element === 'object' ? element : null;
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

/** Whether both apply one declaration or one primitive, as `Map.<K, V>` and `Map.<string, uint8>` do. */
const appliesTheSame = (param: TypeRecord, arg: TypeRecord): boolean => applicationsFor(param, arg).length > 0
  || (param.Kind === 'primitive' && arg.Kind === 'primitive' && param.Name === arg.Name)
  || (param.Kind === 'nominal' && arg.Kind === 'nominal' && param.LibraryName !== undefined && param.LibraryName === arg.LibraryName);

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
    IndexSignatures?: readonly { Value: TypeRecord }[],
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
  return !!r.IndexSignatures?.some((signature) => mentionsParameterNamed(signature.Value, names, seen));
}

/**
 * The generic `substitute` a caller without its own can use: by parameter name.
 * A type that refers to itself does so in the result too.
 */
export function substituteParametersNamed(t: TypeRecord | null, bindings: ReadonlyMap<string, TypeRecord>, seen: Map<TypeRecord, TypeRecord> = new Map()): TypeRecord | null {
  if (!t) {
    return t;
  }
  if (t.Kind === 'parameter') {
    return bindings.get((t as { Name: string }).Name) ?? t;
  }
  if (t.Kind === 'deferred' && t.Operator === 'iterator-completion') return substituteTypeParameters(t, bindings);
  const already = seen.get(t);
  if (already) return already;
  const r = t as {
    Members?: readonly TypeRecord[],
    Arguments?: readonly (TypeRecord | number)[],
    Element?: TypeRecord,
    Extent?: number | 'dynamic' | TypeRecord,
    Elements?: readonly { Type?: TypeRecord }[],
    Signatures?: readonly { Parameters?: readonly { Type?: TypeRecord }[], Return?: TypeRecord | null }[],
    Properties?: readonly { type?: TypeRecord }[],
    IndexSignatures?: readonly { Value: TypeRecord }[],
  };
  const result = { ...t };
  seen.set(t, result);
  const withParts = (parts: object): TypeRecord => Object.assign(result, parts);
  const sub = (x: TypeRecord | null | undefined): TypeRecord | null => substituteParametersNamed(x ?? null, bindings, seen);
  if (r.Members) {
    return withParts({ Members: r.Members.map((m) => sub(m)) });
  }
  if (r.Arguments && r.Arguments.length > 0) {
    return withParts({ Arguments: r.Arguments.map((a) => (typeof a === 'number' ? a : sub(a))) });
  }
  if (r.Elements) {
    return withParts({ Elements: r.Elements.map((e) => (e.Type ? { ...e, Type: sub(e.Type) } : e)) });
  }
  if (r.Element) {
    const extent = typeof r.Extent === 'object' ? sub(r.Extent) : r.Extent;
    return withParts({ Element: sub(r.Element), Extent: typeof extent === 'object' && extent?.Kind === 'any' ? 'dynamic' : extent });
  }
  if (r.Signatures) {
    return withParts({
      Signatures: r.Signatures.map((s) => ({
        ...s,
        Parameters: (s.Parameters ?? []).map((p) => ({ ...p, Type: sub(p.Type) ?? p.Type })),
        Return: sub(s.Return ?? null) ?? s.Return,
      })),
    });
  }
  if (r.Properties) {
    return withParts({
      Properties: r.Properties.map((p) => ({ ...p, type: sub(p.type) ?? p.type })),
      IndexSignatures: r.IndexSignatures?.map((signature) => ({ ...signature, Value: sub(signature.Value) })),
    });
  }
  seen.set(t, t);
  return t;
}

/** What the arguments of a call say beside their types. */
export interface ArgumentValues {
  /** Whether a value may be of a type that its own type doesn't fit, as the 1 that a `uint8` takes. */
  readonly fits: (i: number, type: TypeRecord) => boolean;
  /** Whether the type of an argument stays as it is, as that of a variable does and that of a literal doesn't. */
  readonly typed?: (i: number) => boolean;
  /** Whether an argument is a literal, or a number made of them. It takes the type of its position where that can hold it. */
  readonly literal?: (i: number) => boolean;
  /** Whether the call writes a value here, whose type may not be known. A function that it writes is read for its types. */
  readonly passes?: (i: number) => boolean;
  /** Whether a declaration gives an argument its type, and not only the literal that it was made from. */
  readonly declared?: (i: number) => boolean;
  /** Whether the types are those of values. A Map or a function that has no type doesn't say then what it gives. */
  readonly evaluated?: boolean;
}

/**
 * The types that the arguments of a call are received at. What a rest parameter collects in an array or a tuple is
 * received at the type of an element, and what it collects in a pack is one tuple.
 */
export function receivedAt<P extends { Type?: TypeRecord | null, Rest?: boolean }>(parameters: readonly P[], count: number): readonly P[] {
  const at = parameters.findIndex((parameter) => parameter.Rest);
  if (at < 0 || count <= at || !elementReceivedAt(parameters[at].Type, 0)) return parameters;
  return [...parameters.slice(0, at), ...Array.from({ length: count - at }, (_, k) => ({ ...parameters[at], Type: elementReceivedAt(parameters[at].Type, k), Rest: false }))];
}

/** The type of the element of a collection at a position, and *null* where the type doesn't say one. */
export function elementReceivedAt(collected: TypeRecord | null | undefined, position: number): TypeRecord | null {
  if (collected?.Kind === 'array') return collected.Element;
  if (collected?.Kind !== 'tuple') return null;
  const rest = collected.Elements.findIndex((element) => element.Rest);
  if (rest < 0 || position < rest) return collected.Elements[position]?.Type ?? null;
  return rest === collected.Elements.length - 1 ? elementReceivedAt(collected.Elements[rest].Type, position - rest) : null;
}

/** Whether a type has no value but *null* and *undefined*. Such a value says nothing of the type of the ones that aren't missing. */
export const IsMissing = (type: TypeRecord): boolean => (type.Kind === 'union' ? type.Members : [type])
  .every((member) => member.Kind === 'primitive' && (member.Name === 'null' || member.Name === 'undefined'));

/** A missing alternative cannot supply arguments to a nominal result. Keep
 * the entire destination for a direct T and for a result that can be absent. */
export function resultInferenceTarget(result: TypeRecord, wanted: TypeRecord): TypeRecord {
  if (result.Kind !== 'nominal' || wanted.Kind !== 'union') return wanted;
  const present = wanted.Members.filter((part) => !IsMissing(part));
  return present.length === 1 && present[0].Kind === 'nominal' && appliesTheSame(result, present[0]) ? present[0] : wanted;
}

/** Whether a type has a Composite in it. A direct argument gives the key its type (#sec-contextual-composite-creation). */
const hasComposite = (t: TypeRecord): boolean => (t.Kind === 'primitive' ? t.Name === 'Composite'
  : t.Kind === 'array' ? hasComposite(t.Element) : t.Kind === 'union' && t.Members.some(hasComposite));

/** Whether what a function returns is worked out from its body. The body is checked against the result that a call gives it. */
const infersResult = (signature: SignatureRecord): boolean => !signature.Return
  || (!!signature[SignatureDeclaration] && !(signature[SignatureDeclaration] as { TypeAnnotation?: unknown }).TypeAnnotation);
const withResultOf = (t: TypeRecord, wanted: TypeRecord): TypeRecord => (t.Kind !== 'function' || wanted.Kind !== 'function' || wanted.Signatures.length !== 1 ? t : {
  ...t, Signatures: t.Signatures.map((signature) => (infersResult(signature) ? { ...signature, Return: wanted.Signatures[0].Return, InferredReturn: wanted.Signatures[0].InferredReturn } : signature)) });

/**
 * A value passed for a parameter itself binds it, and what has the parameter
 * within its type is checked against that (#sec-type-parameters). Where such an
 * argument does not fit, and the type that they supply fits every argument, it
 * is this type that binds the parameter: the elements of a `[].<string | null>`
 * and an `'a'` are both of `string | null`. Where the types of the arguments
 * stay as they are, a value that doesn't fit is what is wrong. A *null* or an
 * *undefined* leaves the parameter to a type that has it among others, and to
 * ~any~ where such an argument says no type. Returns the parameters that it binds.
 */
export function bindFromWithin(
  formals: readonly (TypeRecord | null | undefined)[],
  argumentTypes: readonly (TypeRecord | null)[],
  names: ReadonlySet<string>,
  direct: Iterable<string>,
  into: Map<string, TypeRecord>,
  values?: ArgumentValues,
): Set<string> {
  const rebound = new Set<string>();
  for (const name of direct) {
    const own = new Set([name]);
    const within = formals.map((formal, i) => (formal && formal.Kind !== 'parameter' && argumentTypes[i] && !hasComposite(formal) && mentionsParameterNamed(formal, own) ? formal : null));
    if (!within.some((formal) => formal !== null)) continue;
    const found = new Map<string, TypeRecord>();
    unifyTypeParameters(within.map((Type) => ({ Type })), argumentTypes, own, found);
    const supplied = found.get(name);
    const bound = into.get(name)!;
    if (bound.Kind === 'any') {
      // A value whose type isn't known is checked against the type that a declared one gives.
      const known = new Map<string, TypeRecord>();
      if (values?.declared) unifyTypeParameters(within.map((formal, i) => ({ Type: values.declared!(i) ? formal : null })), argumentTypes, own, known);
      const type = known.get(name);
      if (type && type.Kind !== 'any') {
        into.set(name, type);
        rebound.add(name);
      }
      continue;
    }
    const missing = IsMissing(bound);
    if (missing && (supplied ? supplied.Kind === 'any' : values?.evaluated)) {
      into.set(name, { Kind: 'any' });
      rebound.add(name);
      continue;
    }
    if (!supplied || supplied.Kind === 'any' || supplied === bound) continue;
    // Each argument is judged with what it supplies for the other parameters itself, and with the result of
    // a function whose body says it left out where that is read again with what the call binds.
    const others = within.map((formal, i) => {
      const given = new Map<string, TypeRecord>();
      if (formal) unifyTypeParameters([{ Type: formal }], [argumentTypes[i]], names, given);
      return [...names].map((other) => [other, given.get(other) ?? unsupplied] as const);
    });
    const allFit = (type: TypeRecord, results: boolean): boolean => within.every((formal, i) => {
      const wanted = formal && substituteParametersNamed(formal, new Map([...others[i], [name, type]]))!;
      return !wanted || IsAssignable(results ? argumentTypes[i]! : withResultOf(argumentTypes[i]!, wanted), wanted);
    });
    const valuesFit = formals.every((formal, i) => {
      const type = argumentTypes[i];
      return formal?.Kind !== 'parameter' || formal.Name !== name || !type
        || IsAssignable(type, supplied) || literalFitsNumericType(type, supplied) || !!values?.fits(i, supplied);
    });
    const typed = !!values?.typed && within.every((formal, i) => !formal || values.typed!(i));
    if (!(missing && valuesFit && allFit(supplied, false))) {
      if (allFit(bound, true)) continue;
      if (!(valuesFit && allFit(supplied, true)) && (allFit(bound, false) || !(valuesFit || typed) || !allFit(supplied, false))) continue;
    }
    into.set(name, supplied);
    rebound.add(name);
  }
  return rebound;
}

/**
 * Bind the type parameters in _names_ from _argumentTypes_ through _parameters_
 * into _into_. A binding already in _into_ keeps; the walk never overrules one.
 * A null argument type binds nothing (it is unknown, not absent). Returns the
 * parameters that bindFromWithin binds.
 */
export function unifyTypeParameters(
  formals: readonly { Type?: TypeRecord | null, Rest?: boolean }[],
  suppliedTypes: readonly (TypeRecord | null)[],
  names: ReadonlySet<string>,
  into: Map<string, TypeRecord>,
  // The types whose members are being matched. A recursive one says nothing new the second time.
  met: [unknown, TypeRecord][] = [],
  values?: ArgumentValues,
): Set<string> {
  // #sec-narrowing-flow: a test leaves an object the type it is declared with,
  // and that is the type a parameter binds to.
  const argumentTypes = suppliedTypes.map((type) => type && WithoutFound(type));
  const parameters = receivedAt(formals, argumentTypes.length);
  // The names THIS call has bound, as distinct from the ones already in `into`
  // when it started. A context seed is placed in the map before unification and
  // wins by being there - "a call binds from its context BEFORE its arguments,
  // and a seed the argument contradicts is dropped" - so a seed and an argument
  // are different rungs of the ladder and must not be merged. Only same-rung
  // contributions join, which is what this set decides.
  const writtenHere = new Set<string>();
  // An argument that shares every alternative with its parameter, as `null` does
  // with `x: T | null`, binds what nothing else has bound.
  const setAside: [TypeRecord, TypeRecord][] = [];
  let settingAside = true;
  // So does what the body of a function says of its result.
  const inferredResults: [TypeRecord, TypeRecord][] = [];
  // A generic function that is an argument is one of the types that it gets there.
  const genericFunctions: [SignatureRecord, SignatureRecord][] = [];
  const anyOfEach = new Map([...names].map((name) => [name, { Kind: 'any' } as TypeRecord]));
  const byMembers = (formal: unknown, supplied: TypeRecord, matchMembers: () => void): void => {
    const again = met.some(([other, type]) => other === formal
      && (type === supplied || (type.Kind === 'nominal' && supplied.Kind === 'nominal' && type.Declaration === supplied.Declaration)));
    if (again || met.length > 32) return;
    met.push([formal, supplied]);
    matchMembers();
    met.pop();
  };
  const contribute = (name: string, contributed: TypeRecord): void => {
    if (into.has(name) && !writtenHere.has(name)) return;
    // An `any` contributes NOTHING to a join. A callback's unannotated
    // parameter reaches unification as `any` - `g(a, (v) => ...)` for
    // `g<T>(a: [].<T>, cb: (v: T) => void)` - and joining it with the
    // array's `uint8` gave `any`, so the callback body stopped being
    // checked. The array is what carries the information; the callback is
    // the position the binding flows INTO.
    const already = into.get(name);
    if (already !== undefined && contributed.Kind === 'any') {
      return;
    }
    writtenHere.add(name);
    into.set(name, already === undefined || already.Kind === 'any' ? contributed : joinTypes(already, contributed));
  };
  const match = (param: TypeRecord | null, arg: TypeRecord | null): void => {
    if (!param || !arg || arg === unsupplied) {
      return;
    }
    if (param.Kind === 'parameter') {
      const name = (param as { Name: string }).Name;
      if (names.has(name)) {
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
        contribute(name, literalConstrained ? arg : widenForBinding(arg));
      }
      return;
    }
    // A UNION parameter. What the argument shares with an arm that no variable
    // is in, as the `null` of `x: T | null`, says nothing of a variable. Each
    // other alternative of the argument binds through one arm, and those left
    // for a variable itself bind it together.
    if (param.Kind === 'union') {
      const open = param.Members.filter((arm) => mentionsParameterNamed(arm, names));
      if (open.length === 0) return;
      const shared = settingAside ? param.Members.filter((arm) => !open.includes(arm)) : [];
      const alternatives = (arg.Kind === 'union' ? arg.Members : [arg])
        .filter((part) => !shared.some((arm) => SameType(part, arm) || (part.Kind === 'literal' && SameType(part.Base, arm))));
      if (alternatives.length === 0) {
        setAside.push([param, arg]);
        return;
      }
      const variable = open.find((arm) => arm.Kind === 'parameter');
      const together: TypeRecord[] = [];
      for (const part of alternatives) {
        const arm = open.find((other) => appliesTheSame(other, part))
          ?? open.find((other) => other !== variable && IsAssignable(part, substituteParametersNamed(other, anyOfEach)!))
          ?? variable ?? open.find((other) => other.Kind === part.Kind) ?? open[0];
        if (arm === variable) together.push(part);
        else match(arm, part);
      }
      if (variable && together.length > 0) {
        match(variable, together.length === 1 ? together[0] : CanonicalizeType({ Kind: 'union', Members: together }));
      }
      return;
    }
    // A value of an INTERSECTION is of each of its parts, on either side.
    if (param.Kind === 'intersection' || arg.Kind === 'intersection') {
      const parts = param.Kind === 'intersection' ? param.Members.map((part) => [part, arg] as const)
        : (arg as { Members: readonly TypeRecord[] }).Members.map((part) => [param, part] as const);
      const same = param.Kind !== 'intersection' && parts.filter(([, part]) => appliesTheSame(param, part));
      for (const [formal, supplied] of same && same.length > 0 ? same : parts) match(formal, supplied);
      return;
    }
    // An application of a protocol. #sec-iteration-types: a protocol is an
    // interface type that carries its arguments, so a variable written as its
    // element binds from the element the argument iterates, or from the
    // argument's own first argument where it is a protocol too.
    if (param.Kind === 'nominal' && protocolNameOf(param) !== undefined && applicationsFor(param, arg).length === 0) {
      const [element] = param.Arguments;
      const own = arg.Kind === 'nominal' && protocolNameOf(arg) !== undefined ? arg.Arguments[0] : elementTypeOfIterable(arg);
      if (typeof element === 'object' && typeof own === 'object') match(element, own);
      return;
    }
    // An array is taken for a window of its elements.
    if (param.Kind === 'nominal' && arg.Kind === 'array' && ElementFormalOf(param)) {
      match(ElementFormalOf(param), arg.Element);
      return;
    }
    // Where each alternative of the argument has to be of the type, only what
    // they all supply alike can be bound.
    if (arg.Kind === 'union') {
      const supplied = arg.Members.map((part) => {
        const own = new Map<string, TypeRecord>();
        unifyTypeParameters([{ Type: param }], [part], names, own, met);
        return own;
      });
      for (const [name, type] of supplied[0] ?? []) {
        if (supplied.every((own) => own.has(name) && SameType(own.get(name)!, type))) contribute(name, type);
      }
      return;
    }
    // Any other interface that the argument does not declare is met by the
    // members that it has.
    if (param.Kind === 'nominal' && param.Declaration.type === 'InterfaceDeclaration' && param.LibraryName === undefined && applicationsFor(param, arg).length === 0) {
      byMembers(param.Declaration, arg, () => match(ShapeOf(param), arg));
      return;
    }
    // An iteration interface in its STRUCTURAL form has T buried inside
    // `[Symbol.iterator]`'s return's `next`'s return. Recovered by
    // RECONSTRUCTION: for each variable still unbound, rebuild the interface at
    // that variable and ask whether it is the parameter's own type - one
    // `SameType` per candidate, and exact.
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
    // An OBJECT parameter against a type with members: each declared property
    // binds against the argument's property of that key, so `f<T>(o: { a: T })`
    // binds T from `{ a: (1 := uint8) }`, and an index signature against those
    // of the argument's properties that it covers. A built-in class has the
    // members of the protocols that it declares.
    if (param.Kind === 'object') {
      const shapes = [ShapeOf(arg), ...(arg.Kind === 'nominal' ? builtinDeclaredProtocols(arg.LibraryName, arg.Arguments).map(ShapeOf) : [])];
      const named = new Set(param.Properties.map(({ key }) => key));
      byMembers(param, arg, () => shapes.forEach((shape) => {
        const callable = shape?.Kind === 'object' ? shape.Call : shape;
        if (param.Call && callable) match(param.Call, callable);
        if (shape?.Kind === 'array' || shape?.Kind === 'tuple') {
          for (const { Key, Value: type } of param.IndexSignatures) if (keyAdmittedBy('0', Key)) match(type, elementTypeOfIterable(shape));
        }
        if (shape?.Kind !== 'object') return;
        for (const { key, type } of param.Properties) match(type, shape.Properties.find((own) => own.key === key)?.type ?? null);
        for (const { Key, Value: type } of param.IndexSignatures) {
          for (const own of shape.IndexSignatures) if (SameType(own.Key, Key)) match(type, own.Value);
          for (const own of shape.Properties) if (!named.has(own.key) && keyAdmittedBy(own.key, Key)) match(type, own.type);
        }
      }));
      return;
    }
    const pArgs = waitingArguments(param) ?? (param as { Arguments?: readonly (TypeRecord | number)[] }).Arguments;
    if (pArgs && (arg as { Arguments?: readonly (TypeRecord | number)[] }).Arguments) {
      const reached = applicationsFor(param, arg);
      // The width of `uint.<16>` and the lanes of `vector.<T, 4>` are values too.
      const samePrimitive = param.Kind === 'primitive' && arg.Kind === 'primitive' && param.Name === arg.Name;
      for (const application of reached.length > 0 ? reached : [arg]) {
        const aArgs = (application as { Arguments?: readonly (TypeRecord | number)[] }).Arguments ?? [];
        pArgs.forEach((pa, i) => {
          const aa = aArgs[i];
          if (pa === undefined || typeof pa === 'number' || aa === undefined) return;
          if (typeof aa !== 'number') match(pa, aa);
          else if (samePrimitive) match(pa, { Kind: 'literal', Value: Value(aa), Base: makePrimitive('number') });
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
        // base: an extent is a value, and `N` must stay the literal 2 for the
        // body to read it as a number. It is a Number, as a written 2 is, and
        // takes the type of the parameter's domain where that is another.
        const name = (pExtent as { Name: string }).Name;
        if (names.has(name) && !into.has(name)) {
          into.set(name, { Kind: 'literal', Value: Value(aExtent), Base: makePrimitive('number') });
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
    const callable = ShapeOf(arg);
    const pSigs = (param as { Signatures?: readonly SigShape[] }).Signatures;
    const aSigs = ((callable?.Kind === 'object' ? callable.Call : callable) as { Signatures?: readonly SigShape[] } | null | undefined)?.Signatures;
    if (pSigs?.length === 1 && aSigs?.length === 1) {
      const pSig = pSigs[0]!;
      const aSig = aSigs[0]!;
      if ((aSig as SignatureRecord).TypeParameters?.length) {
        genericFunctions.push([pSig as SignatureRecord, aSig as SignatureRecord]);
        return;
      }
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
        if (infersResult(aSig as SignatureRecord)) inferredResults.push([pReturn, aReturn]);
        else match(pReturn, aReturn);
      }
    }
  };
  // #sec-computed-constraints. Direct occurrences share one join. Freeze
  // that evidence before walking nested types, independently of source order.
  // A structural match can still supply a different, unbound parameter.
  const literals: number[] = [];
  for (let i = 0; i < parameters.length; i += 1) {
    const p = parameters[i];
    if (p.Rest) break;
    if (p.Type?.Kind !== 'parameter') continue;
    if (values?.literal?.(i)) literals.push(i);
    else match(p.Type, argumentTypes[i] ?? null);
  }
  // A literal is of the type that the values beside it have, where that type can hold it (#sec-numbers-beside-values).
  // Beside a value whose type isn't known, it leaves the parameter to the run time.
  const typed = new Map([...writtenHere].map((name) => [name, into.get(name)!]));
  const unknownBeside = (name: string): boolean => parameters.some(({ Type }, i) => !!Type && Type.Kind !== 'function' && !literals.includes(i)
    && !!values!.passes?.(i) && (argumentTypes[i] ?? unsupplied).Kind === 'any' && mentionsParameterNamed(Type, new Set([name])));
  for (const i of literals) {
    const formal = parameters[i].Type as Extract<TypeRecord, { Kind: 'parameter' }>;
    const beside = typed.get(formal.Name);
    if (beside && beside.Kind !== 'any' ? values!.fits(i, beside) : !names.has(formal.Name)) continue;
    if ((!beside || beside.Kind === 'any') && unknownBeside(formal.Name)) contribute(formal.Name, { Kind: 'any' });
    else match(formal, argumentTypes[i] ?? null);
  }
  const direct = [...writtenHere];
  writtenHere.clear();
  for (let i = 0; i < parameters.length; i += 1) {
    const p = parameters[i]!;
    const pt = p.Type ?? null;
    if (p.Rest === true && pt) {
      // #sec-variadic-parameters rung one: a REST parameter annotated with a
      // type parameter, `...xs: Ts`, binds it to the TUPLE of the trailing
      // arguments' types.
      const trailing = argumentTypes.slice(i);
      if (pt.Kind === 'parameter') {
        const name = (pt as { Name: string }).Name;
        if (names.has(name) && !into.has(name) && trailing.every((a) => a !== null)) {
          into.set(name, {
            Kind: 'tuple',
            Elements: trailing.map((a) => ({ Type: widenForBinding(a!), Rest: false, Initial: 'none' })),
          } as unknown as TypeRecord);
        }
      } else if (trailing.length > 0) {
        match(pt, argumentTypes[i] ?? null);
      }
      break;
    }
    if (pt?.Kind !== 'parameter') match(pt, argumentTypes[i] ?? null);
  }
  writtenHere.clear();
  for (const [formal, supplied] of genericFunctions) {
    const taken = supplied.Parameters.some(({ Rest }) => Rest) ? formal.Parameters.length : supplied.Parameters.length;
    const places = receivedAt(formal.Parameters, taken).slice(0, taken);
    const unbound = new Set([...names].filter((name) => !into.has(name)));
    const given = places.map(({ Type, Rest }) => (Rest || mentionsParameterNamed(Type, unbound) ? null : substituteTypeParameters(Type, into)));
    const own = supplied.TypeParameters!.map(({ Name }) => Name);
    const found = new Map<string, TypeRecord>();
    unifyTypeParameters(supplied.Parameters, given, new Set(own), found);
    const open = new Set(own.filter((name) => !found.has(name)));
    const contributes = (at: TypeRecord | null | undefined, type: TypeRecord | null | undefined): void => {
      if (at && type && !mentionsParameterNamed(type, open)) match(at, substituteTypeParameters(type, found));
    };
    places.forEach(({ Type, Rest }, i) => Rest || supplied.Parameters[i]?.Rest || contributes(Type, supplied.Parameters[i]?.Type));
    contributes(formal.Return ?? formal.InferredReturn, supplied.Return ?? supplied.InferredReturn);
  }
  writtenHere.clear();
  for (const [formal, supplied] of inferredResults) match(formal, supplied);
  writtenHere.clear();
  settingAside = false;
  for (const [formal, supplied] of setAside) match(formal, supplied);
  return bindFromWithin(parameters.map(({ Type, Rest }) => (Rest ? null : Type)), argumentTypes, names, direct, into, values);
}

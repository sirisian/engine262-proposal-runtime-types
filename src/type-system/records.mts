import { JSStringValue, NumberValue, BigIntValue, TypedNumberValue, Value, type SymbolValue } from '../value.mts';
// `R` reads a Number's mathematical value, for the one place the substitution
// below turns a ~literal~ argument into a value-parameter binding. Imported
// from the module that defines it rather than from the package root: this file
// is the low-level one that the rest of the type system imports, and pulling in
// the root here would make it wait on everything the root re-exports.
import { R } from '../abstract-ops/spec-types.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { FamilyPatternRecord } from './family-patterns.mts';
import { intrinsicParameters } from './intrinsic-generics.mts';
import type { CapturedTypeContext } from './runtime.mts';
import { MetadataEntries, MetadataKey, MetadataKeys, SymbolInternIndex } from './metadata-keys.mts';

/**
 * proposal-runtime-types #sec-types-and-type-objects
 * A Type Record describes an ECMAScript type. Each record has a [[Kind]] and
 * the fields listed for that kind. The ~never~ type is the union of no
 * members. Kinds not yet produced by the evaluator (~nominal~, ~object~,
 * ~function~, ~application~) are declared for the later milestones.
 */
export interface PropertyTypeRecord {
  /**
   * proposal-runtime-types: a Property Type Record's [[Key]] is "a property
   * key", which is a String OR a Symbol. It was a `string` here, so a computed
   * member name that produced a symbol had nowhere to go and the whole form was
   * refused - which is what blocked symbol metadata keys, the collision escape
   * hatch primitivemetadata.md promises third-party libraries.
   */
  readonly key: string | SymbolValue;
  /** Private origin of a completed computed Symbol key; not a new type identity. */
  readonly keyDependency?: SymbolValue;
  readonly type: TypeRecord;
  /** A ranked method with an unresolved superclass. Its declared arms still constrain overrides. */
  readonly openMethod?: 'instance' | 'static';
  /** A required interface or abstract item survives a change of descriptor. */
  readonly requiredByContract?: true;
  /** An instance field may win lookup ahead of this prototype declaration. */
  readonly mayBeMasked?: true;
  /** A real class method's placement within this effective class shape. */
  readonly classMethod?: 'own' | 'inherited';
  /** An implements clause supplied this lookup without a declaration. Keep
   * that fact with the property when its computed key resolves. */
  readonly lookupOnly?: true;
  /** Effective setter contract, when distinct from the readable type. */
  readonly writeType?: TypeRecord;
  /** A field without an annotation has the type of its initializer. A store can put any value there, so that type proves nothing. */
  readonly fromInitializer?: true;
  /**
   * #sec-narrowing-flow: the member as the type of the object declares it,
   * where a test has found more of its value, or null where that type declares
   * none. A store takes the declared type, the object is still of the type it
   * is declared with, and an effect ends what was found.
   */
  readonly declared?: PropertyTypeRecord | null;
  readonly optional: boolean;
  readonly readonly: boolean;
  /**
   * proposal-runtime-types (README): "A member marked `protected` is accessible
   * within its declaring class AND ITS SUBCLASSES, and nowhere else."
   *
   * Carried on the type because the rule is "an access rule CHECKED WHERE THE
   * STATIC TYPE IS KNOWN" - and deliberately NOT a runtime wall, so nothing
   * outside the checker consults it.
   */
  readonly protected?: boolean;
  /** Declaring class for the checker's erased access permission. */
  readonly protectedOwner?: ParseNode;
  /**
   * proposal-runtime-types: an optional member's DECLARED DEFAULT, `c?: T = v`.
   *
   * A default is a CONSTRUCTION feature - it is written where a value of the
   * type is being built, and never by a check of a value that exists - so it
   * has to reach the construction sites, of which a typed composite creation is
   * one. It was dropped at the interface walk, so `Composite.<K>({id: 7})` left
   * an optional member absent where the clause fills it, and the two spellings
   * of one key did not intern together.
   */
  readonly initial?: Value;
  /** Source retained by the checker and by open interface defaults until specialization. */
  readonly InitializerNode?: ParseNode;
}

/**
 * One parameter of a signature (spec: #sec-signature-records, "A Parameter
 * Record has a [[Name]], a [[Type]], an [[Optional]] field, a [[Rest]] field,
 * an [[Initial]] field, and a [[Reference]] field").
 *
 * A signature's parameters were a bare
 * `TypeRecord[]`, so the type system - the half that interns, relates, and
 * reflects - could not say that a parameter was a rest, was optional, or had a
 * name. The information existed twice elsewhere and in neither of those places:
 * `OverloadParameter` carried Type/Optional/Rest/HasDefault for resolution, and
 * the checker carried a parallel `Shapes` array beside each signature's types.
 * Three representations of one thing is how they drifted; this is the one.
 *
 * [[Optional]] is *true* when the parameter is marked `?` OR carries a default,
 * which is what the specification says and what collapses the separate
 * HasDefault flag. [[Reference]] is deliberately not a field: the specification
 * notes that it "restates the type for convenience, and reflection reads the
 * fact from the type", and a field that must equal `Type.Kind === 'reference'`
 * is a field that can disagree with it. Read it with `IsReferenceParameter`.
 */
export interface ParameterRecord {
  readonly Name: string;
  readonly Type: TypeRecord;
  readonly Optional: boolean;
  readonly Rest: boolean;
  /**
   * proposal-runtime-types #sec-reference-parameters-and-arguments: the parameter is declared
   * `ref`, so the call must supply a reference and the callee writes through to
   * the caller's location. A call's `ref` and a declaration's must agree, and
   * both are written down, so the record has to carry it for the checker to
   * compare them.
   */
  readonly Ref?: boolean;
  /** The declared default's value, where it is known at check time. */
  readonly Initial?: Value;
  /** Default presence is known even before its compile-time value is evaluated. */
  readonly DeclaredDefault?: boolean;
}

/**
 * The ELEMENT type of a rest parameter: what ONE argument reaching it must be.
 *
 * A rest's own [[Type]] is what it COLLECTS -
 * `...args: [].<uint32>` has the array type - so every operation that compares
 * a single argument against a rest must compare against this instead. The
 * specification says so where it defines the annotation ("an operation
 * comparing a single argument against a rest compares against its element
 * type"), and IsFunctionSubtype was comparing against the array, which is why
 * no signature carrying a rest related to one taking that element.
 *
 * An ~array~ contributes its [[Element]]; a ~tuple~ the union of its elements'
 * types, since any of its positions may be the one an argument lands in; and
 * anything else contributes itself, which keeps an untyped or malformed rest
 * behaving as it did.
 */
export function restElementType(t: TypeRecord): TypeRecord {
  if (t.Kind === 'array') {
    return t.Element;
  }
  if (t.Kind === 'tuple') {
    const members = t.Elements.map((e) => e.Type);
    if (members.length === 0) {
      return { Kind: 'union', Members: [] };
    }
    return members.length === 1 ? members[0] : { Kind: 'union', Members: members };
  }
  return t;
}

/** The type ONE argument must satisfy to be taken by this parameter. */
export function parameterArgumentType(p: ParameterRecord): TypeRecord {
  return p.Rest ? restElementType(p.Type) : p.Type;
}

/**
 * The parameter that receives the argument at index `j`, or undefined where the
 * list cannot take one there.
 *
 * Exact while at most one parameter is a rest: a rest receives its own position
 * and every later one. A list with SEVERAL rests has no such mapping and this
 * returns undefined for it rather than guessing; the callers that need one ask
 * SequenceAssignment, which computes the whole assignment at once.
 */
export function parameterReceiving(params: readonly ParameterRecord[], j: number): ParameterRecord | undefined {
  if (params.filter((p) => p.Rest).length > 1) {
    return undefined;
  }
  const restIndex = params.findIndex((p) => p.Rest);
  if (restIndex >= 0 && j >= restIndex) {
    return params[restIndex];
  }
  return params[j];
}

/** The greatest number of arguments a parameter list may be supplied. */
export function maximumSupply(params: readonly ParameterRecord[]): number {
  return params.some((p) => p.Rest) ? Infinity : params.length;
}

/** The least number of arguments a parameter list requires. */
export function requiredArity(params: readonly ParameterRecord[]): number {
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
 * The declared type of a generator from its return annotation.
 *
 * #sec-generator-types: an annotation that is already a `Generator`
 * instantiation - `AsyncGenerator` for an async generator - is the declared type
 * as written; any other type `T` is the SHORTHAND and means
 * `Generator.<T, void, void>`, so `function* f(): int32` declares a generator of
 * `int32`. Reading a bare annotation as the YIELD type rather than as the whole
 * generator type is the design's choice and the useful one: a generator's return
 * and next types are `void` in almost every generator anyone writes.
 *
 * Returns null where the annotation is the wrong form for the generator - an
 * `AsyncGenerator` on a synchronous one or the reverse - which the caller
 * reports as a type error.
 */
export function generatorDeclaredType(annotation: TypeRecord, isAsync: boolean): TypeRecord | null {
  const want = isAsync ? 'AsyncGenerator' : 'Generator';
  const other = isAsync ? 'Generator' : 'AsyncGenerator';
  if (annotation.Kind === 'nominal' && annotation.LibraryName === other) {
    return null;
  }
  if (annotation.Kind === 'nominal' && annotation.LibraryName === want) {
    return annotation;
  }
  return libraryTypeRecord(want, iterationArguments([annotation]));
}

/**
 * #sec-inference-and-function-forms: the type of a generator without an annotation.
 * A part that is not known is `any`, and what a caller sends in never is.
 */
export function inferredGeneratorType(isAsync: boolean, yields: TypeRecord | null, returns: TypeRecord | null, next: TypeRecord | null = null): TypeRecord | null {
  return libraryTypeRecord(isAsync ? 'AsyncGenerator' : 'Generator', [yields, returns, next].map((part) => part ?? anyType));
}

/**
 * The three arguments of an iteration or generator type, defaulted.
 *
 * #sec-iteration-types states the shorthand once for both families: a bare
 * argument is the element type and the rest are ~void~. It lives here, in one
 * function used by both, because the agreement between them is load-bearing -
 * it is what makes a `Generator.<Y, R, N>` satisfy `IterableIterator.<Y, R, N>`
 * - and two copies of a defaulting rule is how that agreement would be lost.
 */
export function iterationArguments(args: readonly (TypeRecord | number)[]): [TypeRecord, TypeRecord, TypeRecord] {
  const at = (i: number): TypeRecord => {
    const a = args[i];
    if (typeof a === 'number' || a === undefined) {
      return i === 0 ? anyType : voidType;
    }
    return a;
  };
  return [at(0), at(1), at(2)];
}

/** #sec-iterator-completion-value: a discarded terminal contract is not a value type. */
export function iteratorCompletionValue(type: TypeRecord): TypeRecord {
  if (type.Kind === 'void') return anyType;
  if (type.Kind === 'deferred' && type.Operator === 'iterator-completion') return type;
  if (type.Kind === 'parameter' || type.Kind === 'deferred') {
    return { Kind: 'deferred', Operator: 'iterator-completion', Operands: [type] };
  }
  return type;
}

/** The Y, R, and N of a generator type, or null where the type is not one. */
export function generatorParameters(t: TypeRecord | null | undefined): { Yield: TypeRecord, Return: TypeRecord, Next: TypeRecord } | null {
  if (!t || t.Kind !== 'nominal' || (t.LibraryName !== 'Generator' && t.LibraryName !== 'AsyncGenerator')) {
    return null;
  }
  const args = t.Arguments ?? [];
  const at = (i: number): TypeRecord => {
    const a = args[i];
    return typeof a === 'number' || a === undefined ? voidType : a;
  };
  return { Yield: at(0), Return: at(1), Next: at(2) };
}

/** #sec-signature-records: [[Reference]] restates the parameter's type. */
export function IsReferenceParameter(p: ParameterRecord): boolean {
  return p.Type.Kind === 'reference';
}

/** A parameter record, for the many sites that build a plain positional one. */
export function parameter(Type: TypeRecord, extra?: Partial<Omit<ParameterRecord, 'Type'>>): ParameterRecord {
  return {
    Name: extra?.Name ?? '', Type, Optional: extra?.Optional ?? false, Rest: extra?.Rest ?? false, Ref: extra?.Ref ?? false, ...(extra?.Initial !== undefined ? { Initial: extra.Initial } : {}),
    ...(extra?.DeclaredDefault ? { DeclaredDefault: true } : {}),
  };
}

/** Preserve the same parameter contract in declarations and function literals. */
export function parameterFromDeclaration(node: ParseNode, Type: TypeRecord): ParameterRecord {
  const declaration = node as {
    BindingIdentifier?: { name: string }, Optional?: boolean,
    Initializer?: ParseNode | null, Ref?: boolean,
  };
  return parameter(Type, {
    Name: declaration.BindingIdentifier?.name ?? '',
    Optional: declaration.Optional === true || !!declaration.Initializer,
    DeclaredDefault: !!declaration.Initializer,
    Rest: node.type === 'BindingRestElement',
    Ref: declaration.Ref === true,
  });
}

/**
 * proposal-runtime-types #sec-signature-records: one declared type parameter of
 * a generic signature or declaration. [[Kind]] distinguishes a VALUE parameter
 * (`V: uint32`, the node's IsValueParameter) from a type parameter.
 * [[Variadic]] is the pack marker, the node's IsVariadic (declared with `...`),
 * so identity, subtyping, and reflection read one shape. The constraint and the
 * default stay as Parse Nodes
 * rather than Type Records because both evaluate PER APPLICATION, under the
 * frame of the bindings before them (#sec-computed-constraints); a record that
 * evaluated them once would freeze `V: T = 0` at whatever `T` meant first.
 * [[Declaration]] is the node itself - the identity a ~parameter~ Type Record
 * substitutes by, and what makes two references to one parameter one thing.
 */
export interface GenericTypeCapture {
  readonly Declaration: ParseNode.TypeParameter;
  readonly Type: TypeRecord;
}

export interface TypeParameterRecord {
  readonly Name: string;
  readonly Kind: 'type' | 'value';
  readonly Variadic: boolean;
  readonly Variance: 'invariant' | 'covariant' | 'contravariant';
  readonly Arity: number;
  readonly ConstraintNode: ParseNode.Type | null;
  readonly Constraint?: TypeRecord;
  readonly DefaultNode: ParseNode.Type | null;
  readonly Default?: TypeRecord;
  readonly Captures?: readonly GenericTypeCapture[];
  /** Private context of evaluated signature syntax; never a public type identity. */
  readonly SourceContext?: CapturedTypeContext;
  readonly Declaration: ParseNode.TypeParameter;
  /**
   * Engine-side: the ~parameter~ Type Record this parameter denotes within its
   * own signature, where the signature was built under a frame (the parameter
   * and return types reference this very record). Identity up to renaming
   * (#sec-samefunctiontype) identifies two signatures' parameters by pairing
   * these records in the assumptions list; absent where the signature was not
   * built under a frame.
   */
  readonly Parameter?: TypeRecord;
}

// A resolved description accompanies the source constraint. Evaluation still
// uses ConstraintNode under each application's bindings.
const declaredConstraints = new WeakMap<ParseNode.Type, TypeRecord>();
export function rememberDeclaredConstraint(node: ParseNode.Type, record: TypeRecord): void {
  declaredConstraints.set(node, record);
}
export function declaredConstraintOf(node: ParseNode.Type): TypeRecord | undefined {
  return declaredConstraints.get(node);
}

const declaredDefaults = new WeakMap<ParseNode.Type, TypeRecord>();
export function declaredDefaultOf(node: ParseNode.Type): TypeRecord | undefined {
  return declaredDefaults.get(node);
}
export function rememberDeclaredDefault(node: ParseNode.Type, record: TypeRecord): void {
  declaredDefaults.set(node, record);
}

const genericTypeCaptures = new WeakMap<ParseNode.TypeParameter, readonly GenericTypeCapture[]>();
export function rememberGenericTypeCaptures(parameter: ParseNode.TypeParameter, captures: readonly GenericTypeCapture[]): void {
  genericTypeCaptures.set(parameter, captures);
}

/** The Type Parameter Records of a declared TypeParameterList, in declaration order. */
export function typeParameterRecordsOf(list: readonly ParseNode.TypeParameter[] | undefined | null): readonly TypeParameterRecord[] {
  if (!list || list.length === 0) {
    return [];
  }
  return list.map((tp) => ({
    Name: tp.BindingIdentifier?.name ?? '',
    Kind: tp.IsValueParameter ? 'value' as const : 'type' as const,
    Variadic: (tp as unknown as { IsVariadic?: boolean }).IsVariadic === true,
    Variance: tp.Variance ?? 'invariant' as const,
    Arity: tp.Arity ?? 0,
    ConstraintNode: tp.TypeParameterConstraint ?? null,
    Constraint: tp.TypeParameterConstraint ? declaredConstraintOf(tp.TypeParameterConstraint) : undefined,
    DefaultNode: (tp as unknown as { TypeParameterDefault?: ParseNode.Type | null }).TypeParameterDefault ?? null,
    Default: tp.TypeParameterDefault ? declaredDefaultOf(tp.TypeParameterDefault) : undefined,
    Declaration: tp,
    Captures: genericTypeCaptures.get(tp),
  }));
}

// Source identity for a checked abstract-method call. Type identity and
// subtyping read the signature's contracts, independently of this origin.
export const AbstractMethodDeclaration = Symbol('AbstractMethodDeclaration');
export const MethodContractDeclaration = Symbol('MethodContractDeclaration');
// The function, constructor or operator a signature is of, for a call that
// selects the signature to read its clauses. Substitution keeps it.
export const SignatureDeclaration = Symbol('SignatureDeclaration');
// Private provenance of a replaceable binding's view. This is neither a
// result type nor a part of signature identity, subtyping or reflection.
export const FunctionStorageDeclaration = Symbol('FunctionStorageDeclaration');
export const ImplementedAbstractMethods = Symbol('ImplementedAbstractMethods');
export function fixedAbstractMethod(signature: SignatureRecord): ParseNode.AbstractMethodDefinition | undefined {
  const declaration = signature[AbstractMethodDeclaration];
  return declaration && !signature.Parameters.some((p) => p.Ref || p.Rest) ? declaration : undefined;
}
export interface ConstructContract {
  readonly Declaration: ParseNode.MethodSignature;
  /** Applied alias arguments retained by checking, including predicate-only uses. */
  readonly Inputs?: readonly GenericTypeCapture[];
  /** A static view retains its source until its declaration is evaluated. */
  readonly Context?: CapturedTypeContext;
}
export interface SignatureRecord {
  readonly ConstructContract?: ConstructContract;
  /** An ordinary JavaScript invocation admits extra or omitted positional arguments. */
  readonly Untyped?: boolean;
  readonly [MethodContractDeclaration]?: ParseNode;
  readonly [SignatureDeclaration]?: ParseNode;
  readonly [FunctionStorageDeclaration]?: ParseNode.FunctionDeclaration;
  readonly [ImplementedAbstractMethods]?: readonly ParseNode.AbstractMethodDefinition[];
  readonly [AbstractMethodDeclaration]?: ParseNode.AbstractMethodDefinition;
  /** Engine-side normal-result contribution for the built-in intersection
   * view. It does not assert that the replaceable method is the intrinsic.
   */
  readonly RangeIntersectionReceiver?: TypeRecord;
  /** Derive normal items from the callback's established result, without
   * imposing that inferred result as a new callback return obligation.
   * This is an operation contribution, not proof of intrinsic identity.
   */
  readonly IteratorFlattening?: true;
  /** Select one recurrence contract at the call, also after method extraction.
   * The item contribution is the callback's second parameter.
   */
  readonly IteratorReduction?: true;
  readonly Parameters: readonly ParameterRecord[];
  readonly Return: TypeRecord | null;
  /** #sec-inferred-return-types: the published return when none was declared. */
  readonly InferredReturn?: TypeRecord | null;
  // proposal-runtime-types: the declared `this` type, or null where none is
  // declared (the spec's [[ThisType]], a Type Record or ~none~). Part of the
  // signature's identity, compared as a type.
  readonly ThisType?: TypeRecord | null;
  /**
   * proposal-runtime-types #sec-declared-narrowing: what a call of this
   * signature establishes about its arguments. A List of Narrowing Records, or
   * absent where the signature declares none.
   *
   * Part of the signature's identity, as [[ThisType]] is: two signatures that
   * establish different things are different types, and a program selects the
   * behaviour by annotating with the one it wants.
   */
  readonly Narrows?: readonly NarrowingRecord[];
  /**
   * proposal-runtime-types #sec-generics: the signature's declared
   * type parameters, absent where it declares none (the spec's
   * [[TypeParameters]], as Records rather than Parse Nodes). Identity is up to
   * renaming - [[Name]] is carried for named arguments and tooling, never
   * compared - which is what SameFunctionType reads when generic signatures
   * compare.
   */
  readonly TypeParameters?: readonly TypeParameterRecord[];
}

/**
 * #sec-declared-narrowing: "A Narrowing Record has a [[Target]], a String naming
 * a parameter of the signature or *"this"*, and a [[Type]], a Type Record ... it
 * says what a call establishes: that the argument passed at [[Target]] is of
 * [[Type]]."
 */
export interface NarrowingRecord {
  readonly Target: string;
  readonly Type: TypeRecord;
}

export interface IndexSignatureRecord {
  readonly Key: TypeRecord;
  readonly Value: TypeRecord;
}

export interface TupleElementRecord {
  readonly Type: TypeRecord;
  readonly Rest: boolean;
  /**
   * proposal-runtime-types #sec-array-and-tuple-types: the declared default's
   * VALUE, or ~none~ where the position has none. A tuple type is interned, so
   * the value is shared by every use of the type - which is why a default must
   * be compile-time evaluable, and so a value type or a string, copied rather
   * than aliased. It was typed `'none'` alone, so a parsed default had nowhere
   * to go and the membership rule that reads it could never fire.
   */
  readonly Initial: Value | 'none';
  /**
   * Whether the position DECLARES a default, independent of whether its value
   * has been evaluated.
   *
   * The run time evaluates the initializer — `sec-array-and-tuple-types`' "a
   * tuple's trailing position may carry a default" needs the VALUE, to fill the
   * position — and that evaluation is a generator step. `resolveType` in the
   * checker is synchronous and cannot take it, so [[Initial]] can remain
   * ~none~ for a default whose expression has not been evaluated.
   *
   * The ARITY rule does not need the value, only the fact: a tuple's minimum
   * length is its positions less its trailing defaults. This field carries that
   * fact to the one consumer that needs it, rather than making the checker
   * evaluate or the record carry a half-built value.
   */
  readonly DeclaredDefault?: boolean;
  /** Source of the default until the pre-evaluation check can evaluate it. */
  readonly InitializerNode?: ParseNode;
  /**
   * Source generic environment; ordinary type substitution must not rebind
   * these names. Closed obligations are recorded when the declaring context
   * is specialized, independently of the consumer's element-type substitution.
   */
  readonly InitializerBindings?: ReadonlyMap<string, TypeRecord>;
}

/**
 * A `[[Metadata]]` record: what a ~parameterized~ Type Record carries alongside
 * its [[Base]].
 *
 * The slot was typed `Value` and did
 * not hold one - `MetadataObjectFromType` builds a frozen plain record and
 * casts it, `Object.freeze(fields) as unknown as Value` - and that cast is
 * where the contract went missing. **A cast asserts a contract instead of
 * checking it**, so the two consumers diverged without anything complaining,
 * and the same representation mismatch then appeared at three depths in turn,
 * each hidden by the one above it. Naming the shape is the
 * cheapest thing that makes the class of defect visible rather than the
 * instance.
 *
 * THE CANONICAL FORM. A frozen plain record, prototype-less, whose keys are the
 * meta keys a meta type has claimed - `pattern`, `brand` - and whose values are
 * either:
 *
 *   - a LEAF: an engine `Value`. A literal's value, a brand's tag. It stays a
 *     `Value` because a Symbol tag has no plain equivalent whose identity
 *     survives, and `SameValue` on two SymbolValues is what makes a
 *     symbol-tagged brand unforgeable.
 *   - a CONTAINER: another frozen plain record. A structural marker built by
 *     `metadataValueFromType` - a pattern's `{ __pattern, source, flags }`, a
 *     range's `{ __range, ... }` - or a nested record of further metadata.
 *
 * The mixture is deliberate and it is the part that was never written down;
 * a reader who assumed uniformity wrote a one-level conversion that looked
 * complete and was not.
 *
 * THE TWO BOUNDARIES that convert, and they are the only two:
 *
 *   - OUT, `recordToNode` in Reflect.mts: `metadataToValue` builds an
 *     ECMAScript object a program can read. Reading this field used to abort
 *     the engine, because the plain record was handed to `CreateDataProperty`.
 *   - IN, `nodeToTypeRecord` in Reflect.mts: `metadataFromValue` reads one back,
 *     recursively over containers, leaves untouched.
 *
 * IDENTITY. Two metadata records are the same when their keys and their leaves
 * are the same, however either was constructed. `SameMetadata` decides it and
 * is reached from `SameTypeStructural`, and therefore from every interning
 * lookup - which is why this stays plain JS: putting the ECMAScript object
 * protocol on that path would put generator calls in the decision of whether
 * two types are the same.
 *
 * That identity is what `sec-reflect-maketype` requires when it says
 * `Reflect.makeType(Reflect.getReflection(`_T_`))` is _T_, "which is what makes
 * the round trip the identity function rather than an equivalence". Every
 * weaker check - the `kind`, the base, the field values, even stability under
 * repeated round trips - passed while that identity was broken.
 */
export type MetadataRecord = { readonly [key: string | symbol]: Value | MetadataRecord };

/*
 * HOW THIS SLOT CAME TO BE TYPED, because the history is the argument for
 * keeping it that way.
 *
 * It was declared `Value` and did not hold one: `MetadataObjectFromType` built
 * a frozen plain record and cast it, `as unknown as Value`. That cast asserted
 * a contract instead of checking it, and the two consumers - `SameMetadata`,
 * which walks a plain record, and the reflection emitter, which wants a Value -
 * then diverged without anything complaining.
 *
 * The same divergence produced three separate defects at three depths, each
 * found on its own, each with an identical symptom from outside
 * (`makeType(getReflection(T)) === T` answering false), and each fix exposing
 * the next:
 *
 *   the RECORD:       plain vs ObjectValue - reading `.metadata` crashed
 *   the CONTAINER:    a marker, plain vs ObjectValue
 *   the DISCRIMINANT: `__pattern`, `true` vs BooleanValue
 *
 * Typing the slot is what makes that class of defect impossible rather than
 * fixable one layer at a time - and the evidence is not the argument, it is
 * that compiling the honest type located every one of the 49 sites relying on
 * the cast in a second.
 *
 * A cast remains inside `MetadataObjectFromType`, because a frozen
 * null-prototype object is not a nominal type. What changed is that it now
 * asserts the shape the slot declares, at one site, rather than asserting a
 * different shape everywhere.
 */
/**
 * A fact a checked contract states about a deferred application.
 *
 * #sec-checked-contracts: "the checker takes each clause as a known fact about
 * the ~application~ Type Record". A fact is a SUBTYPE EDGE, and the clause says
 * which way it points, and it is easy to get backwards.
 *
 * `LowerBound` is what `Reflect.isAssignable(X, return)` states: every X value
 * is a value of this application, so `X <: thisApplication`. It is the bound a
 * generic body PRODUCING the result needs.
 *
 * A clause carrying no edge - a kind assertion, say - yields no fact: it is
 * verified at every evaluation instead, which is the half that already runs.
 */
export interface ContractFact {
  readonly LowerBound?: TypeRecord;
}

/**
 * A Type Record, or *null* where the checker knows none. The gradual rule makes
 * the two different: a judgment is made only where both sides are known, so an
 * absent type is a reason to stay silent rather than a type to compare.
 */
export type Known = TypeRecord | null;

export type TypeRecord =
  | FamilyPatternRecord
  /** _StandsFor_: the type parameter of a call that nothing supplies, which a message names. */
  | { readonly Kind: 'any', readonly StandsFor?: string }
  /**
   * A DEFERRED COMPUTATION over a generic parameter - the one kind for every
   * type-level operation that cannot be performed until a specialization binds
   * what it is written over.
   *
   * [[Operator]] is what will be applied once the operands close: a core
   * operator of the language (`keyof`; `indexed` for `T[K]`), or a
   * compile-time-evaluable function - the builder of a |ComputedType| such as
   * `omit(T, 'a')`. [[Operands]] holds a Type Record or an ECMAScript language
   * value per operand, at least one of which involves an unbound parameter.
   *
   * Two deferred records are the same when their operators are the same and
   * their operands are pairwise the same; a deferred record is a subtype of
   * itself, of `any`, and of its operator's BOUND where the operator has one -
   * the key universe for `keyof`, `T[keyof T]` for an index, the declared
   * return of a builder. Nothing finer is known before specialization, so
   * nothing finer is assumed.
   *
   * One kind rather than two - a `~parameter~` carrying a [[Deferred]] field
   * for the operators beside an `~application~` for the calls - because the
   * two had one identity rule, one evaluation rule ("once every operand is
   * closed, apply the operator and replace the record") and one opacity rule,
   * stated twice and free to drift. And a deferred operator is not a
   * parameter: a parameter is identified by its [[Declaration]], a derived one
   * has none, and every reader of that field would have had to know. rustc
   * reached the same shape - one `Alias` kind with a tag for projections,
   * opaque types and weak aliases - after living with four bespoke ones.
   */
  | {
    readonly Kind: 'deferred',
    readonly Operator: DeferredOperator,
    readonly DefaultNode?: ParseNode.Type,
    readonly DefaultEnvironment?: object,
    readonly OperandNames?: readonly string[],
    readonly Operands: readonly (TypeRecord | Value)[],
    /**
     * The builder's `where` clauses, as FACTS about this deferred call.
     *
     * #sec-checked-contracts: a contract "is ASSUMED: before specialization,
     * where the application is deferred and no result exists, the checker takes
     * each clause as a known fact about the ~application~ Type Record".
     *
     * The record is where they attach, so the field is here rather than looked
     * up from [[Builder]] at each comparison: two mentions of one call intern to
     * one record, and the facts intern with it.
     *
     * Absent where the builder declares none, which is every deferred call that
     * is not a contract - and the general rule then applies unchanged: "a
     * deferred ~application~ is a subtype only of itself and of the `any` type".
     */
    readonly Facts?: readonly ContractFact[],
  }
  | { readonly Kind: 'void' }
  /**
   * proposal-runtime-types table-type-record-kinds: a generic parameter,
   * standing for the type an application will bind, within the body and
   * signatures of its declaration.
   *
   * Without this a declaration's own annotations had nothing to resolve `T` to,
   * so a field naming it failed outright and a method signature naming it
   * failed when the method was CALLED - which is why generic classes declared
   * without complaint and did not work.
   */
  | {
    readonly Kind: 'parameter', readonly Name: string, readonly Constraint?: TypeRecord,
    /** A free parameter retained by a producer-owned constructor selection. */
    readonly CapturedDeclaration?: ParseNode.TypeParameter,
    /**
     * proposal-runtime-types #sec-higher-kinded-parameters: the count of `_`
     * holes the parameter declared. 0 stands for a type; n > 0 stands for a
     * generic declaration of n parameters and is NOT itself a type.
     */
    readonly Arity?: number,
  }
  | { readonly Kind: 'primitive', readonly Name: string, readonly Arguments: readonly (TypeRecord | number)[] }
  | { readonly Kind: 'literal', readonly Value: Value, readonly Base: TypeRecord, readonly SourceText?: string,
      /** Expression provenance only: a known stored Number is not an adaptable literal. */
      readonly FixedNumericDomain?: true }
  // proposal-runtime-types (table-metadata-values): a pattern, carried as its
  // source and flags so that one pattern written in two modules is one type. A
  // RegExp object is materialized only where a hook receives the metadata.
  | { readonly Kind: 'pattern', readonly Source: string, readonly Flags: string }
  // proposal-runtime-types (table-metadata-values): a range, carried as its
  // endpoints and their bounds so that one range written in two modules is one
  // type. A Range object is materialized only where a hook receives the
  // metadata. An absent endpoint is the shape saying it has none.
  | {
    readonly Kind: 'range',
    readonly Start: Value | undefined,
    readonly End: Value | undefined,
    readonly StartSource?: string,
    readonly EndSource?: string,
    readonly StartBound: 'closed' | 'open' | undefined,
    readonly EndBound: 'closed' | 'open' | undefined,
  }
  | { readonly Kind: 'parameterized', readonly Base: TypeRecord, readonly Metadata: MetadataRecord }
  | {
    readonly Kind: 'nominal',
    readonly Declaration: ParseNode,
    // An evaluated source class, interface binding, or generic-alias context.
    // Opaque identity; expanded transparent aliases do not carry this field.
    readonly DeclarationIdentity?: object,
    readonly Arguments: readonly (TypeRecord | number)[],
    /** Free inputs of a local class's member template, owned by outer declarations. */
    readonly CapturedBindings?: readonly GenericTypeCapture[],
    /** The type was worked out, and means every class that its declaration makes with these arguments (`repeated-classes.mts`). */
    readonly ByDeclaration?: true,
    // proposal-runtime-types: evaluated enum member values, and the
    // resolved structural shape of an interface, attached at declaration
    // evaluation. Interface identity also includes [[DeclarationIdentity]].
    readonly EnumMembers?: readonly Value[],
    // proposal-runtime-types (#sec-enums): "An enum type is a subtype of its
    // underlying type, so a value of an enum type is usable wherever the
    // underlying type is required and no conversion is written." The record
    // carried its members and NOT its underlying type, so that subtype
    // relation could not be answered and Reflect.isAssignable said *false*.
    readonly Underlying?: TypeRecord,
    readonly Structure?: TypeRecord,
    // The class this one EXTENDS, so the
    // subtype relation has a chain to walk. It was written and read through
    // `as unknown as` casts on both sides - the checker attaching it, IsSubtype
    // reading it - which is how the two came to disagree without either being
    // wrong about the field it thought it had: a runtime class record carries
    // no [[Base]] at all, and nothing typed said it should.
    //
    // Nominal, not structural: two unrelated empty classes stay unrelated,
    // which is the point of classes being nominal. #sec-issubtype's "a nominal
    // type whose declaration extends ... that type's declaration" is the
    // relation this field holds.
    readonly Base?: TypeRecord,
    // Checker evidence only, not part of nominal identity or assignability.
    // With this marker, a missing Base means an unresolved heritage
    // expression rather than an established end to the ancestry chain.
    readonly UnresolvedHeritage?: true,
    // An established base whose written arguments await pre-evaluation.
    readonly PendingHeritageArguments?: true,
    /** Per-result expressions and their bound operands that produced this specialization. */
    readonly ConstructionArguments?: readonly (TypeRecord | number)[],
    // Resolved interface identities and arguments; aliases do not create a
    // second nominal declaration. Own field keys distinguish storage from the
    // prototype when checking index signatures and effective member lookup.
    readonly Implements?: readonly TypeRecord[],
    readonly SpecializationBindings?: ReadonlyMap<string, TypeRecord>,
    readonly InstanceFieldKeys?: readonly (string | SymbolValue)[],
    // Additional instance storage possible through an unevaluated field key,
    // an open ancestor selector or unresolved heritage. Never a required key.
    readonly PossibleInstanceFieldKeys?: readonly (string | SymbolValue)[] | 'any',
    // When an ancestor selector closes, recompute inherited storage while
    // preserving this class's own unresolved field names.
    readonly OpenAncestorFields?: { localKeys?: readonly (string | SymbolValue)[] },
    // A class case or partial's self template is closed by its receiving application before
    // a member's own generic binders are applied. This is not type identity.
    readonly ClassBodySelf?: ParseNode.ClassDeclaration,
    // proposal-runtime-types: the class constructor whose instances the
    // class type contains. Identity is still by [[Declaration]]; this is the
    // resolved constructor so membership needs no name lookup.
    readonly Constructor?: Value,
    // proposal-runtime-types: a library generic type (Promise, Record) has no
    // source declaration. LibraryName gives it a stable identity: orderKey uses
    // it and SameType compares it, so `Promise.<uint32>` interns to one type
    // across a program. When present, [[Declaration]] is a shared sentinel node.
    readonly LibraryName?: string,
  }
  | { readonly Kind: 'union', readonly Members: readonly TypeRecord[] }
  | { readonly Kind: 'intersection', readonly Members: readonly TypeRecord[] }
  | {
    readonly Kind: 'tuple', readonly Elements: readonly TupleElementRecord[],
    /**
     * #sec-narrowing-flow: the type the value is declared with, where a test
     * has found more of its elements, as [[declared]] of a member is, or null
     * where another member of an intersection declares it.
     */
    readonly declared?: TypeRecord | null,
  }
  /**
   * [[Extent]] is a NUMBER, ~dynamic~, or a Type Record for a VALUE PARAMETER
   * that fixes it - `[`_N_`].<uint8>` for an `<`_N_`: uint32>`.
   */
  | {
    readonly Kind: 'array', readonly Element: TypeRecord, readonly Extent: number | 'dynamic' | TypeRecord,
    /** #sec-narrowing-flow: the type the value is declared with, where more is known of its elements, as for a tuple. */
    readonly declared?: TypeRecord,
  }
  | { readonly Kind: 'reference', readonly Target: TypeRecord }
  // proposal-runtime-types #sec-threading-shared-modifier: `shared T` is a value
  // type whose storage is shared between the threads of one heap. A VALUE of it
  // is a value of Target - the modifier decides placement and what the checker
  // may assume of the slot between two reads, not the representation.
  | { readonly Kind: 'shared', readonly Target: TypeRecord }
  | ({ readonly Kind: 'object', readonly Properties: readonly PropertyTypeRecord[], readonly IndexSignatures: readonly IndexSignatureRecord[] } & OperationSlots)
  | {
    readonly Kind: 'function';
    readonly Signatures: readonly SignatureRecord[];
    /** Checker evidence of a method that requires a receiver but has an incomplete overload set. */
    readonly OpenMethod?: true;
  };

export type FunctionRecord = Extract<TypeRecord, { Kind: 'function' }>;
export type ObjectRecord = Extract<TypeRecord, { Kind: 'object' }>;
export interface OperationSlots {
  Call?: FunctionRecord;
  Construct?: FunctionRecord;
  /** Separately inherited operation families each retain their applicable result. */
  ConstructFamilies?: readonly FunctionRecord[];
}

/** Call-only bodies retain the same type as an arrow. Named and construct members stay independent. */
export function operationBody(shape: ObjectRecord): TypeRecord {
  return shape.Call && !shape.Construct && !shape.Properties.length && !shape.IndexSignatures.length ? shape.Call : shape;
}

export function appendOperations(slots: OperationSlots, source: TypeRecord, independent = false): void {
  const add = (kind: 'Call' | 'Construct', fn: FunctionRecord | undefined): void => {
    if (fn) slots[kind] = slots[kind] ? { Kind: 'function', Signatures: [...slots[kind]!.Signatures, ...fn.Signatures] } : fn;
  };
  if (source.Kind === 'function') add('Call', source);
  if (source.Kind === 'object') {
    add('Call', source.Call);
    if (source.Construct) {
      if (independent && slots.Construct) {
        slots.ConstructFamilies = [...(slots.ConstructFamilies ?? [slots.Construct]), ...(source.ConstructFamilies ?? [source.Construct])];
      } else if (source.ConstructFamilies) slots.ConstructFamilies = source.ConstructFamilies;
      add('Construct', source.Construct);
    }
  }
}

/** An impossible success is represented by never. Unknown success still yields an Object. */
export function constructResult(type: TypeRecord): TypeRecord | undefined {
  if (type.Kind === 'any') return makePrimitive('object');
  if (type.Kind === 'void' || type.Kind === 'reference' || type.Kind === 'literal' || (type.Kind === 'primitive' && !['object', 'type'].includes(type.Name))) return undefined;
  if (type.Kind === 'parameterized' && !constructResult(type.Base)) return undefined;
  if (type.Kind === 'intersection' && type.Members.some((member) => !constructResult(member))) return undefined;
  if (type.Kind === 'union' && type.Members.length) {
    const members = type.Members.flatMap((member) => constructResult(member) ?? []);
    if (!members.length) return undefined;
    return members.length === 1 ? members[0] : { Kind: 'union', Members: members };
  }
  return type;
}

/** The outer alternatives are possible targets. Inside one alternative each
 * independently inherited operation contributes if its inputs apply. */
export function constructAlternatives(type: TypeRecord | null | undefined, seen?: Set<TypeRecord>): readonly (readonly FunctionRecord[])[] | undefined {
  if (!type || seen?.has(type)) return undefined;
  if (type.Kind === 'object') return type.Construct ? [type.ConstructFamilies ?? [type.Construct]] : undefined;
  if (!['nominal', 'union', 'intersection', 'parameter'].includes(type.Kind)) return undefined;
  seen ??= new Set();
  seen.add(type);
  try {
    if (type.Kind === 'nominal') return constructAlternatives(type.Structure, seen);
    if (type.Kind === 'parameter') return constructAlternatives(type.Constraint, seen);
    if (type.Kind === 'union') {
      const arms = type.Members.map((member) => constructAlternatives(member, seen));
      return arms.length && arms.every((arm) => arm !== undefined) ? arms.flat() : undefined;
    }
    if (type.Kind === 'intersection') {
      let arms: readonly (readonly FunctionRecord[])[] = [[]];
      for (const member of type.Members) {
        const groups = constructAlternatives(member, seen);
        if (groups) arms = arms.flatMap((left) => groups.map((right) => [...left, ...right]));
      }
      return arms[0]?.length ? arms : undefined;
    }
    return undefined;
  } finally {
    seen.delete(type);
  }
}

export function constructGroups(type: TypeRecord | null | undefined): readonly FunctionRecord[] | undefined {
  return constructAlternatives(type)?.flat();
}

export const anyType: TypeRecord = { Kind: 'any' };
/** A type that isn't known yet, as one is that a module imports before the modules are linked. It relates to every type as that type does to itself. */
export const unknownType: TypeRecord = { Kind: 'any' };
export const voidType: TypeRecord = { Kind: 'void' };
export const neverType: TypeRecord = { Kind: 'union', Members: [] };

/** Numeric payload of an argument, preserving signed zero and wide integers. */
export function numericArgumentValue(argument: TypeRecord | number | undefined): number | bigint | undefined {
  if (typeof argument === 'number' || argument === undefined) return argument;
  if (argument.Kind !== 'literal') return undefined;
  const value = argument.Value;
  return value instanceof NumberValue || value instanceof TypedNumberValue || value instanceof BigIntValue
    ? value.value : undefined;
}

/**
 * A primitive's width or count in canonical form: a plain number. A numeric
 * literal record - a value parameter's binding, typed (`N: uint32`) or not -
 * is that number; anything else is unchanged.
 */
export function CanonicalWidthArgument(a: TypeRecord | number): TypeRecord | number {
  if (typeof a !== 'object' || a === null || (a as { Kind?: string }).Kind !== 'literal') return a;
  const value = (a as { Value?: unknown }).Value;
  // A plain number is read through R; a TYPED number carries its value.
  const n = value instanceof NumberValue ? R(value)
    : typeof (value as { value?: unknown } | undefined)?.value === 'number' ? (value as { value: number }).value : undefined;
  return typeof n === 'number' && Number.isInteger(n) ? n : a;
}

export function makePrimitive(Name: string, Arguments: readonly (TypeRecord | number)[] = []): TypeRecord {
  // Complete arguments are the identity. Public defaults and preferred aliases
  // never erase an argument from an already applied type.
  Arguments = Arguments.map(CanonicalWidthArgument);
  return { Kind: 'primitive', Name, Arguments };
}

/**
 * proposal-runtime-types (spec sec-vector-types): `vector.<T, N>` is well-formed
 * when T is a lane type (an integer, binary floating-point, or vector type) and N
 * is a positive integer. Returns null when the record is a well-formed vector or is
 * not a vector at all, and a diagnostic string naming the problem otherwise. A
 * nested vector lane type is validated recursively.
 */
export function validateVectorType(t: TypeRecord): string | null {
  if (t.Kind !== 'primitive' || t.Name !== 'vector') {
    return null;
  }
  const laneType = t.Arguments[0];
  const laneCount = t.Arguments[1];
  if (typeof laneType === 'number' || laneType === undefined) {
    return 'the lane type of a vector must be a type';
  }
  if (!isLaneType(laneType)) {
    return `${displayType(laneType)} is not a valid vector lane type`;
  }
  if (typeof laneCount !== 'number' || !Number.isInteger(laneCount) || laneCount <= 0) {
    return 'the lane count of a vector must be a positive integer';
  }
  return validateVectorType(laneType);
}

/** #sec-vector-widths. The scalar interpreter executes a single lane. */
export function preferredLanes(type: TypeRecord): number | undefined {
  return isLaneType(type) ? 1 : undefined;
}

/**
 * A lane type is an integer type, a binary floating-point type, or a vector type
 * (spec sec-vector-types).
 */
export function isLaneType(t: TypeRecord): boolean {
  // A parameterization of a lane type is a lane type: `vector.<float32.<{ m: 1 }>, 3>`
  // is a vector of meters, with the representation of `vector.<float32, 3>`,
  // since a parameterization has exactly the representation of its base.
  if (t.Kind === 'parameterized') {
    return isLaneType(t.Base);
  }
  if (t.Kind !== 'primitive') {
    return false;
  }
  switch (t.Name) {
    case 'int':
    case 'uint':
    case 'float16':
    case 'float32':
    case 'float64':
    case 'float128':
    case 'vector':
      return true;
    default:
      return false;
  }
}

/**
 * #sec-type-names: the shorthands each denote the same Type Record as their
 * expansion. Returns null when the name is not a built-in type name.
 */
/**
 * proposal-runtime-types: the shared sentinel Parse Node that stands in as the
 * [[Declaration]] of every library generic type. Library types are told apart by
 * [[LibraryName]], never by this node, so one sentinel for all of them is enough
 * and keeps the nominal shape (which requires a [[Declaration]]) well-formed.
 */
const libraryDeclarationSentinel = { type: 'LibraryType', location: { startIndex: -1 } } as unknown as ParseNode;

/**
 * The set of library generic type names this implementation resolves in type
 * position. Each is a nominal type distinguished by name and parameterized by its
 * type arguments; none has structural content of its own here (Promise.<R, E> is
 * an identity the reflection API and the awaited operation read).
 */
const libraryTypeNames = new Set([
  'Promise',
  // proposal-runtime-types (soa.md): `SoA.<T, Length>` is a BUILT-IN EXOTIC in
  // the same way `[].<T>` is - "something no user-defined class could express,
  // specified by the language and provided by the engine". It is a library type
  // name so that `SoA.<T, N>` resolves in type position, but unlike the names
  // below it is NOT a global constructor whose prototype chain decides
  // membership: its values are its own instances and its layout is the
  // structure-of-arrays rule, so both are answered here rather than by a
  // lookup.
  'SoA',
  // proposal-runtime-types #sec-span-type: `Span.<T>` is a fixed-length WINDOW
  // over a run of elements of T that it does not own. It is a library type name
  // for the same reason `SoA` is - so that `Span.<T>` resolves in type position
  // - and like `SoA` it is not a global constructor whose prototype chain
  // decides membership. The brackets of the array types carry the EXTENT;
  // ownership is a separate question and this is the type that answers it,
  // which is why it lives in a name rather than inside `[` `]`.
  'Span',
  // #sec-readonly-span-type: `ReadonlySpan.<T>` is the READ-ONLY window, a
  // second name beside `Span` and not a modifier on it. A window is a value of
  // its own, so this one carries the element type it was taken at, which is
  // what lets it be covariant where `Span` cannot be.
  'ReadonlySpan',
  // proposal-runtime-types (README Global Objects): global constructors usable as
  // type names. Each is a nominal type whose values are its instances, tested by
  // the prototype chain of the global (see IsOfType). This is what lets
  // `let e: Error`, `catch (e: TypeError)`, `let m: Map`, and the rest work.
  'AggregateError', 'ArrayBuffer', 'AsyncDisposableStack', 'DataView', 'Date', 'DisposableStack', 'Error', 'EvalError',
  'FinalizationRegistry', 'Map', 'Proxy', 'RangeError', 'ReferenceError',
  'ProxyHandler',
  'RegExp', 'Set', 'SharedArrayBuffer', 'StaticTypeError', 'SuppressedError', 'Symbol', 'SyntaxError', 'TypeError',
  'URIError', 'WeakMap', 'WeakRef', 'WeakSet',
  // proposal-runtime-types (decoratorreplacement.md): the stream a replacement
  // decorator receives and returns. It belongs in this list for the same reason
  // `Map` does - a global whose values are its instances - and its absence is
  // why `function jsx(tokens: TokenStream)` could not be written, which is the
  // signature both reference macros are documented with.
  'TokenStream',
  // proposal-runtime-types (ranges.md, #sec-ranges): the range value types and
  // the two enums the clause names. "There are four shapes ... Each implements
  // `RangeBounds.<T>`, which is the interface a consumer of an arbitrary range
  // is written against", and "_S_ and _E_ are values of `Bound`".
  'Range', 'RangeFrom', 'RangeTo', 'RangeFull', 'RangeBounds',
  // ranges.md's aliases, "so no annotation is forced through the
  // three-argument spelling". Each is `Range` with its two bounds fixed, and
  // they share the `Interval` enum's names so the language has one vocabulary
  // for the four intervals rather than two.
  'ClosedRange', 'ClosedOpenRange', 'OpenClosedRange', 'OpenRange',
  // proposal-runtime-types (rational.md): the rational value type is a usable type name.
  // proposal-runtime-types #sec-generator-types: the generic whose instances are
  // the objects a generator function returns, and the async one. The design
  // writes `Generator.<Y, R, N>` throughout and the core already parses a return
  // annotation on a generator; neither this engine nor the specification had the
  // TYPE at first, so nothing said what a call of a generator returns or what a
  // yield expression evaluates to.
  'Generator', 'AsyncGenerator',
  // proposal-runtime-types #sec-iteration-types.
  // proposal-runtime-types #sec-iteration-types: the carrier the helper methods
  // return. NOT the name a user writes - `Iterator.<T>` stays the interface, so
  // a hand-written iterator still satisfies it - and it exists so a chain's
  // next step has a receiver carrying its element type, which an interface
  // record cannot do. Declared to implement the same interfaces.
  'IteratorHelper', 'AsyncIteratorHelper',
  // `IteratorResult`, `Iterable`, `IterableIterator`, `AsyncIterable`, and
  // `AsyncIterableIterator` are NOT here, for the reason stated just above for
  // `Iterator`: they are the interfaces a user writes, and a hand-written value
  // must satisfy them structurally. Listing them here made them ~nominal~ at
  // RUN TIME while the checker resolved them structurally - its resolution
  // chain reaches iterationInterfaceRecord before libraryTypeRecord, and the
  // runtime's reaches it after - so `const i: Iterable.<uint8> = g()` was
  // accepted by the checker and refused by the boundary, for a generator
  // object, a hand-written iterable, and an Array alike. #sec-iteration-types
  // says these are satisfied structurally, and both paths now agree with it.
]);

/**
 * The record for `Bound` or `Interval`. Held as a setter rather than an import
 * so that records.mts, which every type-system file reaches, does not depend on
 * an intrinsic that depends back on it.
 */
/**
 * What a deferred record will apply once its operands close: a core operator
 * tag, a built-in iteration-result projection, or a builder - the function value of a |ComputedType|. Two operators are
 * the same by `===`: tags by their spelling, builders by identity, which is
 * what "the same function" means for a builder.
 */
export type DeferredOperator = 'keyof' | 'indexed' | 'iterator-completion' | object;

/** Whether a deferred record's operator is a core one rather than a builder. */
export function isCoreOperator(operator: DeferredOperator): operator is 'keyof' | 'indexed' {
  return operator === 'keyof' || operator === 'indexed';
}

/**
 * The evaluator for a deferred CORE operator whose operands have all closed.
 * Held as a setter for the reason `rangeEnumRecordImpl` below is: the
 * evaluators - `KeyTypesOf` and `IndexedAccessTypeRecord` - live in
 * `runtime.mts`, which imports this file, so this file cannot import them
 * back. `runtime.mts` registers them at load. A BUILDER is applied by the call
 * it defers, at specialization, and is not evaluated here.
 */
let deferredOperatorImpl: ((operator: 'keyof' | 'indexed', operands: readonly TypeRecord[]) => TypeRecord | null) | null = null;
/** Resolves a closed alias application: set by the checker, which owns alias resolution. */
let aliasApplicationImpl: ((alias: object, operands: readonly (TypeRecord | number)[]) => TypeRecord | null) | null = null;
export function setAliasApplicationImpl(f: typeof aliasApplicationImpl): void {
  aliasApplicationImpl = f;
}
/** Applies a declaration whose open arguments have all closed: `open-applications.mts` owns the binding. */
let openApplicationImpl: ((application: Extract<TypeRecord, { Kind: 'deferred' }>) => TypeRecord | null) | null = null;
export function setOpenApplicationImpl(f: typeof openApplicationImpl): void {
  openApplicationImpl = f;
}
export function setDeferredOperatorImpl(f: (operator: 'keyof' | 'indexed', operands: readonly TypeRecord[]) => TypeRecord | null): void {
  deferredOperatorImpl = f;
}

let rangeEnumRecordImpl: ((name: 'Bound' | 'Interval') => TypeRecord) | null = null;

export function setRangeEnumRecordImpl(f: (name: 'Bound' | 'Interval') => TypeRecord): void {
  rangeEnumRecordImpl = f;
}

// ranges.md: the four aliases, each `Range` with both bounds fixed. `Bound.Closed`
// is 0 and `Bound.Open` is 1, the ordinals the enum members carry.
/** The alias a bound pair names, for the printer policy below. */
const RANGE_ALIAS_BY_BOUNDS: Record<string, string | undefined> = {
  '0,0': 'ClosedRange',
  '0,1': 'ClosedOpenRange',
  '1,0': 'OpenClosedRange',
  '1,1': 'OpenRange',
};

const RANGE_ALIAS_BOUNDS: Record<string, readonly [number, number] | undefined> = {
  ClosedRange: [0, 0],
  ClosedOpenRange: [0, 1],
  OpenClosedRange: [1, 0],
  OpenRange: [1, 1],
};

export function rangeEnumRecord(name: 'Bound' | 'Interval'): TypeRecord | null {
  return rangeEnumRecordImpl ? rangeEnumRecordImpl(name) : null;
}

/**
 * The records of the types bound BY NAME in a realm, keyed by the name a
 * program writes: `Token`, `ClassMetadata`, `Reflect.Block`.
 *
 * The checker resolves an annotation
 * with `resolveType`, a second resolver that mirrors `TypeNodeToTypeRecord`; a
 * name the runtime resolves and the checker does not resolves to NOTHING there,
 * and a null type is then treated as no constraint, so the annotation is never
 * compared. `Token`, the 27 metadata interfaces and all 47 `Reflect.*` names
 * were unresolvable to the checker for that reason.
 *
 * Filled by READING BACK the records the intrinsics already build, for the
 * reason `RegisterReflectionContexts` gives for doing the same: a list here
 * would be a second copy of the table, and a name added to the intrinsics
 * without a matching line would go on resolving to nothing - the drift this
 * registry exists to end, reappearing in the place it is least visible.
 *
 * Keyed by the written name rather than by namespace so that nothing here needs
 * to know that `Reflect` is the only namespace a type name may be qualified by.
 */
const boundTypeRecords = new Map<string, TypeRecord>();

/** Register a type under the name a program writes to reach it. */
export function RegisterBoundTypeRecord(name: string, record: TypeRecord): void {
  boundTypeRecords.set(name, record);
}

/**
 * The record for a written type name, or undefined where no realm has bound
 * one. Realm-independent in practice: these records are built from
 * module-level sentinel declarations, and library types compare by
 * [[LibraryName]] rather than by declaration identity.
 */
export function BoundTypeRecordForName(name: string): TypeRecord | undefined {
  return boundTypeRecords.get(name);
}

/**
 * Build the library generic type of the given name applied to the given
 * arguments, or null when the name is not a library type. Identity is by name and
 * arguments, so two writings of `Promise.<uint32>` are one interned type.
 */
export function libraryTypeRecord(name: string, args: readonly (TypeRecord | number)[] = []): TypeRecord | null {
  if (!libraryTypeNames.has(name)) {
    return null;
  }
  // proposal-runtime-types soa.md: `class SoA<T, Length: uint32 = 0>` declares a
  // DEFAULT, and a default means two spellings of one type - `SoA.<T>` and
  // `SoA.<T, 0>` name the same thing, as `S<T>` and `S<T, 0>` do in C++ and
  // TypeScript for the same reason. The default is filled in HERE, before
  // interning, because identity is decided by the record: leaving it out gave
  // two interned Type Objects, a `===` that answered *false* for one type, and
  // - under monomorphization - room for two specializations of every generic
  // instantiated at both spellings.
  //
  // #sec-inference-and-function-forms: Promise defaults both arguments to any.
  // Complete intrinsic defaults here, before identity and method judgments;
  // a source declaration applies its defaults where that declaration is read.
  // proposal-runtime-types (#sec-ranges): `Bound` and `Interval` are ENUMS, not
  // nominal library types tested by a prototype chain. Their records carry their
  // members, so membership is SameValue against the list and `Bound.Open is
  // Bound` holds - which a bare library nominal cannot answer, since an enum
  // member is a number and has no prototype to test.
  if (name === 'Bound' || name === 'Interval') {
    return rangeEnumRecord(name);
  }
  // An alias IS its expansion, so `ClosedRange.<uint8>` and
  // `Range.<uint8, Bound.Closed, Bound.Closed>` are one interned type rather
  // than two that happen to admit the same values.
  const aliasBounds = RANGE_ALIAS_BOUNDS[name];
  if (aliasBounds !== undefined) {
    return {
      Kind: 'nominal',
      Declaration: libraryDeclarationSentinel,
      Arguments: [...args, ...aliasBounds],
      LibraryName: 'Range',
    };
  }
  const filled = name === 'Promise' && args.length <= 2 ? [args[0] ?? anyType, args[1] ?? anyType]
    : name === 'SoA' && args.length === 1 ? [...args, 0]
    : name === 'Range' && args.length > 0 ? [args[0], args[1] ?? 0, args[2] ?? 1]
    : name === 'RangeFrom' && args.length > 0 ? [args[0], args[1] ?? 0]
    : name === 'RangeTo' && args.length > 0 ? [args[0], args[1] ?? 1] : args;
  return {
    Kind: 'nominal',
    Declaration: libraryDeclarationSentinel,
    Arguments: filled,
    LibraryName: name,
  };
}

/**
 * #table-metadata-values admits "a Number" as a metadata value, and says in as
 * many words that "a NaN is equivalent to a NaN" - so the two Numbers that have
 * NAMES rather than numeric literals are metadata values like any other, and
 * `float64.<{ max: Infinity }>` should be writable. It was not: `Infinity` and
 * `NaN` resolved as type NAMES, found nothing, and failed with "Infinity is not
 * a type", which left a bounds-shaped meta type unable to state its own default
 * and the suite writing `1e400` instead - a workaround that produces the very
 * same value, as its own error messages showed by printing it back as Infinity
 * They resolve as LITERAL types, which the language already has and
 * already writes: `let x: 1` is a literal type today.
 */
export function namedNumericLiteralRecord(name: string): TypeRecord | null {
  if (name === 'Infinity') {
    return { Kind: 'literal', Value: Value(Infinity), Base: makePrimitive('number') };
  }
  if (name === 'NaN') {
    return { Kind: 'literal', Value: Value(NaN), Base: makePrimitive('number') };
  }
  return null;
}

/** The shape of an applied composite. The unapplied family supplies none. */
export function compositeShapeOf(type: TypeRecord | null | undefined): TypeRecord | undefined {
  return type?.Kind === 'primitive' && type.Name === 'Composite' && typeof type.Arguments[0] === 'object'
    ? type.Arguments[0] : undefined;
}

/** Whether a Type Record is a shape a composite type may be over: an ~object~, ~tuple~ or ~array~ record. */
export function isCompositeShapeKind(r: TypeRecord): boolean {
  return r.Kind === 'object' || r.Kind === 'tuple' || r.Kind === 'array';
}

// #sec-composite-function. The same shape can arrive from a checked
// application, the evaluator, a saved constructor or the typed parser.
export function validateCompositeShape(shape: TypeRecord): string | null {
  if (!isCompositeShapeKind(shape)) {
    return `the argument of Composite must be an object, tuple, array or interface type, and ${displayType(shape)} is not`;
  }
  const seen = new Set<TypeRecord>();
  const visit = (part: TypeRecord): string | null => {
    if (seen.has(part)) return null;
    seen.add(part);
    if (part.Kind === 'primitive' && part.Name === 'Composite' && typeof part.Arguments[0] === 'object') {
      return visit(part.Arguments[0]);
    }
    if (part.Kind === 'tuple') {
      for (const element of part.Elements) {
        const problem = visit(element.Type);
        if (problem) return problem;
      }
    } else if (part.Kind === 'array') {
      return visit(part.Element);
    } else if (part.Kind === 'object') {
      if (part.Call || part.Construct || part.ConstructFamilies?.length) {
        return 'a composite cannot supply a call or construct operation';
      }
      for (const signature of part.IndexSignatures) {
        const problem = visit(signature.Value);
        if (problem) return problem;
      }
      for (const property of part.Properties) {
        if (typeof property.key !== 'string') {
          const description = property.key.Description;
          const shown = description instanceof JSStringValue ? description.stringValue() : 'a symbol';
          return `the argument of Composite has the Symbol-keyed member [${shown}], and a composite's keys are Strings`;
        }
        if (property.type.Kind === 'function' && property.type.Signatures.some((sig) => sig[MethodContractDeclaration]?.type === 'MethodSignature')) {
          return `a composite stores data and cannot supply the method ${property.key}`;
        }
        const problem = visit(property.type);
        if (problem) return problem;
      }
    }
    return null;
  };
  return visit(shape);
}

// The interface instantiator also closes declaration-owned defaults.
// Registered with the other deferred operations to avoid importing the
// evaluator from this low-level module.
let compositeInterfaceForm: (t: Extract<TypeRecord, { Kind: 'nominal' }>) => TypeRecord | undefined;
export function setCompositeInterfaceForm(instantiate: typeof compositeInterfaceForm): void {
  compositeInterfaceForm = instantiate;
}

/** #sec-composite-types. Read an interface as a shape at the family
 * argument, never by recursively stripping the brands of member types.
 * Nested structural positions hold composites. A rest describes a run
 * of positions, so its container is part of the tuple grammar. */
export function compositeTreeShape(shape: TypeRecord): TypeRecord {
  const seen = new Map<TypeRecord, TypeRecord>();
  const position = (type: TypeRecord): TypeRecord => {
    if (isCompositeShapeKind(type)) return makePrimitive('Composite', [visit(type)]);
    // A forward reference could not project a still unfinished interface.
    if (type.Kind === 'primitive' && type.Name === 'Composite'
        && typeof type.Arguments[0] === 'object' && type.Arguments[0].Kind === 'nominal') {
      return compositeType(type.Arguments);
    }
    return type;
  };
  const visit = (type: TypeRecord): TypeRecord => {
    const prior = seen.get(type);
    if (prior) return prior;
    const result = { ...type };
    seen.set(type, result);
    if (type.Kind === 'object') {
      Object.assign(result, {
        Properties: type.Properties.map((p) => ({ ...p, readonly: true, type: position(p.type) })),
        IndexSignatures: type.IndexSignatures.map((sig) => ({ ...sig, Value: position(sig.Value) })),
      });
    } else if (type.Kind === 'array') {
      Object.assign(result, { Element: position(type.Element) });
    } else if (type.Kind === 'tuple') {
      Object.assign(result, { Elements: type.Elements.map((e) => ({ ...e, Type: e.Rest ? visit(e.Type) : position(e.Type) })) });
    }
    return result;
  };
  return visit(shape);
}

function compositeType(args: readonly (TypeRecord | number)[]): TypeRecord {
  const argument = args[0];
  if (args.length !== 1 || !argument || typeof argument === 'number') return makePrimitive('Composite', args);
  const shape = isCompositeShapeKind(argument) ? compositeTreeShape(argument)
    : argument.Kind === 'nominal' && !argument.LibraryName && argument.Declaration?.type === 'InterfaceDeclaration'
      ? compositeInterfaceForm(argument) : undefined;
  return makePrimitive('Composite', shape ? [shape] : args);
}

export function builtinTypeRecord(name: string, args: readonly (TypeRecord | number)[] = []): TypeRecord | null {
  const m = /^(u?int|rational)(8|16|32|64|128)$/.exec(name);
  if (m) {
    return makePrimitive(m[1], [Number(m[2])]);
  }
  switch (name) {
    // proposal-runtime-types `sec-composite-types`: "A Type Record is a
    // composite type when its [[Kind]] is ~primitive~ and its [[Name]] is
    // *"Composite"*", with [[Arguments]] the shape - so `Composite` resolves
    // here among the primitive names rather than as a library nominal, and
    // `Composite.<T>` is an ordinary parameterized spelling of the same family.
    // The top composite type states no shape and is the type of every
    // composite.
    // #sec-composite-types: the composite type over a shape S. The shape is
    // read as a COMPOSITE TREE, here and nowhere else, so that every spelling of
    // `Composite.<S>` - an annotation, the typed creation `Composite.<S>(source)`,
    // the parse target, the record `Reflect.typeOf` reports - is the same type:
    // "nested composites are trees terminating in non-composite leaves", so the
    // value at a structural position of the shape is a composite and the type at
    // that position is the composite type over it; and "a composite object is
    // frozen from its creation", so the top's own members are readonly. A
    // structural member left plain described a mutable array or object at a
    // position where the value is a frozen composite - a type no composite could
    // satisfy, which is a trap and not a distinction.
    case 'Composite': return compositeType(args);
    case 'any': return anyType;
    case 'never': return neverType;
    // #sec-value-types and #sec-layout-properties: the two BOUND types. `value`
    // is the type every value type is assignable to, and `plain` every type
    // that is plain data (#sec-optional-values reads the same predicate for a
    // niche). They exist because a generic CLASS can only constrain through
    // `extends`: a class-level `where` is refused on purpose, so the question a
    // pool needs to ask - "is T laid out and free of references" - has no other
    // place to be asked. `generationalstore.md` asks for exactly this and names
    // both halves while asking for one, "implicit `Sized` plus explicit `Copy`".
    //
    // There is deliberately no `layout` beside them. Having a layout is a
    // property of a TYPE rather than of its values - a `string` value is a
    // perfectly good value, it is the type that has no size - so there is no set
    // of values for it to name, and nothing wants it as a bound.
    case 'value': return makePrimitive('value', []);
    case 'plain': return makePrimitive('plain', []);
    // proposal-runtime-types #sec-null-and-undefined-types: `undefined` is the
    // type whose ONE VALUE is *undefined*, described by
    // { [[Kind]]: ~primitive~, [[Name]]: *"undefined"* }, and it "is distinct
    // from the `void` type: `void` is the type with no values ... whereas
    // `undefined` has the one value *undefined* and a binding may hold it."
    // Resolving the name to ~void~ instead made `undefined` unassignable to
    // `undefined`, which took the whole `T | undefined` optional idiom with it -
    // the very union that clause names as the position an erased system reaches
    // with an optional.
    case 'undefined': return makePrimitive('undefined');
    // #sec-null-and-undefined-types: `null` is "the type whose one value is
    // *null*", described by { [[Kind]]: ~primitive~, [[Name]]: *"null"* }.
    // Representing it as a literal over `object` instead worked, and reported
    // itself as "a literal type of object" in every diagnostic that named it -
    // so `let x: null = 5` complained about a type the program never wrote.
    case 'null': return makePrimitive('null');
    case 'boolean1': return makePrimitive('uint', [1]);
    // proposal-runtime-types: `object` names the object type with no required
    // properties, to which every Object is assignable (spec: the primitive names
    // resolve as primitives "except `object`", which is an ~object~ Type Record
    // with empty Properties). It is not a ~primitive~ record.
    case 'object': return { Kind: 'object', Properties: [], IndexSignatures: [] };
    // proposal-runtime-types #sec-the-type-type: `type` is the type whose
    // values are the Type Objects, described by the Type Record { [[Kind]]:
    // ~primitive~, [[Name]]: "type", [[Arguments]]: << >> }. It resolves here
    // with the other named types of the language, so the one lookup serves both
    // the type position (`new Map.<type, any>()`) and the expression position.
    //
    // It is not a value type - its values are Objects and have identity, which
    // interning fixes - but it is a ~primitive~ record in the sense of the kinds,
    // being a named type rather than a structural description.
    case 'type': return makePrimitive('type');
    // proposal-runtime-types #sec-reflection-and-declared-types: the handler a
    // typed Proxy takes, as an INTERFACE over the type the proxy declares.
    //
    // The run-time trap checks bound what a proxy may DO; this tells an author
    // what they have WRITTEN, and the two are complements rather than
    // substitutes. A run-time check fires when a trap runs, on the path taken,
    // with the value that happens to flow - a `get` trap for a rarely-read
    // property can ship wrong and stay wrong - where an annotation catches every
    // trap at the declaration. Every other declaration in this proposal is
    // checked where it is written; a handler should not be the one object
    // literal exempt.
    //
    // Every trap is OPTIONAL: a handler declares the ones it means to intercept
    // and the rest fall through to the target.
    case 'ProxyHandler': {
      const t = (args[0] !== undefined && typeof args[0] !== 'number')
        ? args[0] as TypeRecord
        : anyType;
      const key = makePrimitive('string');
      const bool = makePrimitive('boolean');
      const memberTypes = t.Kind === 'object'
        ? (t as { Properties: readonly { type: TypeRecord }[] }).Properties.map((p) => p.type)
        : [];
      const memberUnion: TypeRecord = memberTypes.length === 0
        ? anyType
        : memberTypes.length === 1
          ? memberTypes[0]!
          : { Kind: 'union', Members: memberTypes } as unknown as TypeRecord;
      const trap = (Parameters: readonly TypeRecord[], Return: TypeRecord) => ({
        Kind: 'function' as const,
        Signatures: [{
          Parameters: Parameters.map((Type, i) => ({ Name: `a${i}`, Type, Optional: false, Rest: false })),
          Return,
          Untyped: false,
        }],
      } as unknown as TypeRecord);
      const member = (k: string, type: TypeRecord) => ({ key: k, type, optional: true, readonly: false });
      return {
        Kind: 'object',
        Properties: [
          // The value traps, over T and the property's own declared type - which
          // the interface cannot name per-key, so `any` stands where the runtime
          // check is exact.
          // `T[keyof T]` - the union of T's member types - for the value a
          // `get` hands back and a `set` is handed. Coarser than the exact
          // per-key `T[K]`, which needs a generic member and so a
          // source-declared library interface, but strictly better than `any`:
          // a trap returning a type no member of T holds is caught where it is
          // written. With T concrete here, the union is computed directly.
          member('get', trap([t, key, anyType], memberUnion)),
          member('set', trap([t, key, memberUnion, anyType], bool)),
          member('getOwnPropertyDescriptor', trap([t, key], anyType)),
          member('defineProperty', trap([t, key, anyType], bool)),
          // The shape traps.
          member('has', trap([t, key], bool)),
          member('deleteProperty', trap([t, key], bool)),
          member('ownKeys', trap([t], anyType)),
          // The callable traps.
          member('apply', trap([t, anyType, anyType], anyType)),
          member('construct', trap([t, anyType, anyType], anyType)),
          // The prototype and extensibility traps, at their base-language types.
          member('getPrototypeOf', trap([t], anyType)),
          member('setPrototypeOf', trap([t, anyType], bool)),
          member('isExtensible', trap([t], bool)),
          member('preventExtensions', trap([t], bool)),
        ],
        IndexSignatures: [],
      } as unknown as TypeRecord;
    }
    case 'float16': case 'float32': case 'float64': case 'float128':
    case 'decimal32': case 'decimal64': case 'decimal128':
    case 'number': case 'string': case 'boolean': case 'bigint': case 'symbol':
      return makePrimitive(name);
    // proposal-runtime-types #sec-complex-numbers: "the bare name `complex` is
    // `complex.<number>`", so unlike its neighbours here the bare name IS an
    // application and denotes a type. That default is also what makes `complex`
    // and `complex128` DISTINCT types - "`complex` expands through `number`
    // rather than `float64`, as `number` and `float64` are" - and what lets an
    // imaginary literal have the type `complex` at all.
    case 'complex':
      return makePrimitive('complex', args.length > 0 ? args : [makePrimitive('number')]);
    // #sec-intrinsic-type-parameters names `rational` a parameterized PRIMITIVE beside `uint`,
    // `int` and `vector`. Without a case here it fell through to a NOMINAL
    // record, and every numeric-literal path is keyed on `Kind === 'primitive'`,
    // so no literal reached any rational form.
    case 'rational':
      return args.length > 0 ? makePrimitive('rational', args) : null;
    // The width-named shorthands "count total bits rather than component bits,
    // following the convention of NumPy and Go, so `complex64` is a pair of
    // `float32` and not a pair of `float64`".
    case 'complex32': return makePrimitive('complex', [makePrimitive('float16')]);
    case 'complex64': return makePrimitive('complex', [makePrimitive('float32')]);
    case 'complex128': return makePrimitive('complex', [makePrimitive('float64')]);
    case 'complex256': return makePrimitive('complex', [makePrimitive('float128')]);
    case 'int': case 'uint': case 'vector':
      return args.length > 0 ? makePrimitive(name, args) : null;
    default:
      break;
  }
  // proposal-runtime-types (simd.md, and the shorthand table in the README): the
  // named SIMD lane types. `boolean8` and its siblings are bit vectors of
  // `boolean1`; the `NxM` names are the register-width vectors, and a name exists
  // exactly where the lanes fill a register, so `float32x4` has one and a
  // three-lane float vector does not.
  //
  // `boolean2` and `boolean4` name the compact masks of the two- and four-lane
  // comparisons, one bit per lane (#sec-vector-comparisons), which
  // #sec-vector-masks already calls `boolean4`; with `boolean8` and the wider
  // names they give every shorthand vector's compact mask a name.
  const bitVector = /^boolean(2|4|8|16|32|64)$/.exec(name);
  if (bitVector) {
    return makePrimitive('vector', [makePrimitive('uint', [1]), Number(bitVector[1])]);
  }
  const shorthand = /^(boolean|int|uint|float)(\d+)x(\d+)$/.exec(name);
  if (shorthand) {
    const [, base, widthText, lanesText] = shorthand;
    const laneBits = Number(widthText);
    const lanes = Number(lanesText);
    if (laneBits * lanes !== 128 && laneBits * lanes !== 256) {
      return null;
    }
    const lane = builtinTypeRecord(`${base}${laneBits}`);
    if (lane === null) {
      return null;
    }
    return makePrimitive('vector', [lane, lanes]);
  }
  switch (name) {
    default:
      return null;
  }
}

/**
 * A stable structural key giving the total order that CanonicalizeType sorts
 * union and intersection members by. Any deterministic order serves.
 */
/**
 * proposal-runtime-types #sec-sameobjecttype: "Members are matched by key rather
 * than by position, so the order in which an object type lists them is not part
 * of its identity ... Canonicalization orders the [[Properties]] of an ~object~
 * Type Record by key."
 *
 * The order is the one #sec-canonical-total-order fixes: a String "by code
 * units", a Symbol "by the order in which each is first interned into a Type
 * Record within the surrounding Agent", and where a field holds two language
 * types they order String before Symbol.
 *
 * Symbol order is per-Agent first-intern order, recorded here as each symbol key
 * is first compared, which is the first point at which one enters a canonical
 * form. Two symbols are otherwise incomparable, and leaving them in source order
 * would make a type's identity depend on the order its members were written -
 * exactly what this rule removes for string keys.
 */
/** Compares two property keys by the canonical total order. */
export function comparePropertyKeys(a: string | SymbolValue, b: string | SymbolValue): number {
  const aIsString = typeof a === 'string';
  const bIsString = typeof b === 'string';
  if (aIsString !== bIsString) {
    // "they order by type, in the order String, Number, BigInt, Boolean, Symbol".
    return aIsString ? -1 : 1;
  }
  if (aIsString && bIsString) {
    // "a String by code units".
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return SymbolInternIndex(a as SymbolValue) - SymbolInternIndex(b as SymbolValue);
}

/** The properties of an ~object~ Type Record in canonical key order. */
export function propertiesInKeyOrder<T extends { key: string | SymbolValue }>(properties: readonly T[]): T[] {
  return [...properties].sort((x, y) => comparePropertyKeys(x.key, y.key));
}

/**
 * A canonical key for a `[[Metadata]]` record.
 *
 * Deterministic over the shape `MetadataRecord`
 * describes: engine `Value` leaves, and nested plain records - including the
 * structural markers a pattern and a range take. Record keys are SORTED, so two
 * records holding the same metadata key alike however they were built.
 */
/**
 * A member's or element's DEFAULT, rendered for an order key.
 *
 * #sec-object-types: "this one evaluates it once, which is what makes 'the
 * default is part of the contents that intern' a coherent statement". So a
 * default belongs in identity - two types alike but for a default are two types,
 * and two alike including it are one.
 *
 * Neither order key carried it, and the two comparisons then disagreed in
 * opposite directions: an object ignored the default entirely, so
 * `{ p?: uint8 = 7 }` and `{ p?: uint8 = 8 }` interned as ONE type and whichever
 * was seen first supplied the default to both - the load-order crowning this
 * design treats as a defect everywhere else. A tuple compared its default by
 * object IDENTITY, so `[uint8 = 7]` written twice produced two types, because two
 * declarations evaluate to two Value objects with the same number in them.
 *
 * By value, through the same leaf rendering metadata uses, so the two spellings
 * of one default agree.
 */
function defaultOrderKey(initial: unknown): string {
  if (initial === undefined || initial === 'none') {
    return '';
  }
  return `=${metadataOrderKey(initial)}`;
}

/** Numeric objects are semantic atoms; never walk their realm or prototype. */
function numericMetadataText(value: unknown, forDisplay = false): string | undefined {
  if (value instanceof BigIntValue) return `${R(value)}n`;
  if (value instanceof TypedNumberValue && typeof (value as TypedNumberValue).value === 'bigint') return String((value as TypedNumberValue).value);
  if (!value || typeof value !== 'object') return undefined;
  if ('RationalNumerator' in value) {
    const r = value as { RationalNumerator: bigint, RationalDenominator: bigint };
    return forDisplay && r.RationalDenominator === 1n ? String(r.RationalNumerator) : `${r.RationalNumerator}/${r.RationalDenominator}`;
  }
  if ('DecimalSignificand' in value) {
    const d = value as { DecimalSignificand: bigint, DecimalExponent: number, DecimalSpecial?: string };
    return d.DecimalSpecial ?? `${d.DecimalSignificand}e${d.DecimalExponent}`;
  }
  if ('Float128Significand' in value) {
    const f = value as { Float128Significand: bigint, Float128Exponent: number, Float128Class: string, Float128Sign: number };
    return `${f.Float128Class}:${f.Float128Sign}:${f.Float128Significand}p${f.Float128Exponent}`;
  }
  if ('ComplexReal' in value) {
    const c = value as { ComplexReal: number, ComplexImaginary: number };
    return `${c.ComplexReal}+${c.ComplexImaginary}i`;
  }
  return undefined;
}

const metadataFunctionIdentities = new WeakMap<object, number>();
let nextMetadataFunctionIdentity = 0;
function metadataFunctionIdentity(value: object): number {
  let identity = metadataFunctionIdentities.get(value);
  if (identity === undefined) {
    identity = nextMetadataFunctionIdentity++; metadataFunctionIdentities.set(value, identity);
  }
  return identity;
}

function metadataOrderKey(m: unknown): string {
  if (m instanceof Value && 'Call' in m) return `function:${metadataFunctionIdentity(m)}`;
  const numeric = numericMetadataText(m);
  if (numeric !== undefined) return `numeric:${numeric}`;
  if (m === null || m === undefined) {
    return String(m);
  }
  const leaf = m as {
    numberValue?(): number, stringValue?(): string, booleanValue?(): boolean,
    Description?: { stringValue?(): string },
  };
  /* eslint-disable @engine262/mathematical-value -- a metadata leaf may be any literal Value */
  if (typeof leaf.numberValue === 'function') {
    return `n:${String(leaf.numberValue())}`;
  }
  /* eslint-enable @engine262/mathematical-value */
  if (typeof leaf.stringValue === 'function') {
    return `s:${JSON.stringify(leaf.stringValue())}`;
  }
  if (typeof leaf.booleanValue === 'function') {
    return `b:${String(leaf.booleanValue())}`;
  }
  if (Array.isArray(m)) {
    return `[${m.map(metadataOrderKey).join(',')}]`;
  }
  if (typeof m === 'object') {
    if (m instanceof Value && m.type === 'Symbol') return `y:${SymbolInternIndex(m)}`;
    return `{${MetadataKeys(m).sort((a, b) => comparePropertyKeys(MetadataKey(a), MetadataKey(b)))
      .map((k) => {
        const key = MetadataKey(k);
        const identity = typeof key === 'string' ? JSON.stringify(key) : `@symbol:${SymbolInternIndex(key)}`;
        return `${identity}:${metadataOrderKey((m as Record<string | symbol, unknown>)[k])}`;
      }).join(',')}}`;
  }
  return `p:${String(m)}`;
}

/**
 * A canonical ordering key for a Type Record, used to sort union and
 * intersection members (#sec-canonicalizetype) and to key the composite
 * registry.
 *
 * #sec-type-alias-declarations admits a self-referential alias, so a record
 * reached from here may be part of a cycle. Re-entering a record already on
 * the walk emits a back reference to it instead of descending forever. The
 * token counts BACK from the current position rather than naming the record,
 * so that two separately declared but structurally identical recursive types -
 * `type L1 = { next: L1 | null }` and `type L2 = { next: L2 | null }` - produce
 * the same key and therefore intern as one type, which is what
 * #sec-structural-identity requires of them.
 */
export function orderKey(t: TypeRecord): string {
  return orderKeyWithin(t, []);
}

// #sec-canonical-total-order: different kinds follow the Type Record Kinds
// table, not the spelling of their names. All ordering consumers share this
// prefix, including recursive fields. Internal matcher forms retain their
// existing relative keys after the specification's kinds.
const canonicalKindRanks: Partial<Record<TypeRecord['Kind'], string>> = {
  any: '00', void: '01', primitive: '02', literal: '03', parameterized: '04',
  nominal: '05', union: '06', intersection: '07', tuple: '08', array: '09',
  object: '10', function: '11', reference: '12', shared: '13', parameter: '14', deferred: '15',
};

function orderKeyWithin(t: TypeRecord, seen: readonly TypeRecord[]): string {
  return `${canonicalKindRanks[t.Kind] ?? '99'}:${orderKeyFields(t, seen)}`;
}

function orderKeyFields(t: TypeRecord, seen: readonly TypeRecord[]): string {
  const revisited = seen.indexOf(t);
  if (revisited !== -1) {
    return `#${seen.length - revisited}`;
  }
  const within = [...seen, t];
  const orderKey = (x: TypeRecord): string => orderKeyWithin(x, within);
  switch (t.Kind) {
    case 'family-pattern': return `family-pattern:${orderKey(t.Template)}`;
    case 'any': return 'any';
    case 'void': return 'void';
    case 'primitive': return `primitive:${t.Name}:${t.Arguments.map((a) => (typeof a === 'number' ? String(a) : orderKey(a))).join(',')}`;
    case 'literal': return `literal:${orderKey(t.Base)}:${String((t.Value as { value?: unknown }).value ?? t.Value)}`;
    // The METADATA is part of the identity and
    // so belongs in the key. Without it two parameterizations of one base -
    // `string.<{ brand: 'E' }>` and `string.<{ brand: 'V' }>` - produce the
    // IDENTICAL key, the sort at #sec-canonicalizetype cannot separate them,
    // and the order they were written in survives: `E & V` and `V & E` interned
    // as two Type Objects while being mutually assignable. Two brands on
    // DIFFERENT bases were fine, which is what made this look brand-specific
    // rather than what it is - any two parameterizations of one base, a
    // `pattern` and a `brand` included.
    //
    // The walk sorts its keys for the reason the ~object~ case below sorts its
    // properties: a record built by Reflect.makeType and one written as a type
    // literal may hold the same metadata in different property order, and a key
    // that read them in record order would give one type two Type Objects.
    //
    // `displayMetadataValue` walks the same shape and is NOT reused: its record
    // branch is `Object.entries` unsorted, so it is not canonical, and giving it
    // a sort would change every diagnostic that prints a metadata type. A
    // display string reads as written; an identity key must be canonical.
    case 'parameterized': return `parameterized:${orderKey(t.Base)}:${metadataOrderKey(t.Metadata)}`;
    case 'nominal': return `nominal:${t.LibraryName ? `lib:${t.LibraryName}` : (t.Declaration as { location?: { startIndex?: number } }).location?.startIndex ?? 0}${t.Arguments.length > 0 ? `<${t.Arguments.map((a) => (typeof a === 'number' ? String(a) : orderKey(a))).join(',')}>` : ''}`;
    case 'union': return `union:${t.Members.map(orderKey).join('|')}`;
    case 'intersection': return `intersection:${t.Members.map(orderKey).join('&')}`;
    case 'tuple': return `tuple:${t.Elements.map((e) => `${e.Rest ? '...' : ''}${orderKey(e.Type)}${defaultOrderKey(e.Initial)}`).join(',')}`;
    case 'array': return `array:${orderKey(t.Element)}:${t.Extent}`;
    case 'reference': return `reference:${orderKey(t.Target)}`;
    case 'shared': return `shared:${orderKey(t.Target)}`;
    case 'object':
      // The key sorts the properties rather than reading them in record order,
      // because a union keys its members by the record as it ARRIVED rather than
      // by its canonical copy - a member in a cycle has a copy still being
      // filled when the union sorts. Once canonicalization reorders properties,
      // an arm built by Reflect.makeType (already canonical) and one written as
      // a type literal (in source order) would otherwise key differently and
      // sort the same union two ways, giving it two Type Objects. Sorting here
      // makes the key what #sec-sameobjecttype says identity is: independent of
      // the order the members were written in.
      return `object:${t.Call ? `call:${orderKey(t.Call)};` : ''}${t.Construct ? `construct:${(t.ConstructFamilies ?? [t.Construct]).map((family) => orderKey(family)).join("&")};` : ''}${propertiesInKeyOrder(t.Properties).map((p) => `${p.readonly ? 'readonly ' : ''}${String(p.key)}${p.optional ? '?' : ''}:${orderKey(p.type)}${defaultOrderKey(p.initial)}`).join(',')};${t.IndexSignatures.map((ix) => `[${orderKey(ix.Key)}]:${orderKey(ix.Value)}`).join(',')}`;
    // A parameter's Rest and Optional flags are
    // part of a signature's identity, so they belong in the canonical order key.
    // Without them `(...a: [].<uint8>) => void` and `(a: [].<uint8>) => void`
    // produce the same key and intern as ONE Type Object.
    case 'function': return `function:${t.Signatures.map((g) => `${g.ConstructContract ? `where:${metadataFunctionIdentity(g.ConstructContract)};` : ''}${g.ThisType ? `this:${orderKey(g.ThisType)};` : ''}${g.Narrows?.length ? `narrows:${g.Narrows.map((nw) => `${nw.Target}=${orderKey(nw.Type)}`).join('+')};` : ''}(${g.Parameters.map((p) => `${p.Ref ? 'ref ' : ''}${p.Rest ? '...' : ''}${p.Optional ? '?' : ''}${orderKey(p.Type)}`).join(',')})=>${g.Return ? orderKey(g.Return) : ''}`).join('|')}`;
    default: return 'unknown';
  }
}

/**
 * proposal-runtime-types #sec-enums: "An enum type is a subtype of its
 * underlying type, so a value of an enum type is usable wherever the underlying
 * type is required and no conversion is written", and "this does not make the
 * enumerator anything other than a value the underlying type also accepts ...
 * no conversion is performed". The rule has no algorithmic home in the clause,
 * so it is one here: every position that requires a value of a numeric type
 * reads the enum's UNDERLYING record rather than the enum's own.
 *
 * Returns _t_ unchanged for everything that is not an enum, so a caller can
 * apply it unconditionally.
 */
export function UnderlyingOf(t: TypeRecord): TypeRecord {
  if (t.Kind === 'nominal' && t.EnumMembers !== undefined && t.Underlying !== undefined) {
    return t.Underlying;
  }
  return t;
}

/**
 * The CANONICAL SOURCE FORM of a type: the text a developer could paste back.
 *
 * #sec-type-names: `Type.prototype.toString` gives `String(type 'a' | 'b')` as
 * `"'a' | 'b'"`, rather than `[object Type]`.
 *
 * Distinct from `displayType`, which is a DIAGNOSTIC formatter and rightly names
 * the KIND of thing that was wrong: it prints a literal as "a literal type of
 * string", which is the correct text in an error message and does not round-trip
 * as source. Checked kind by kind, that is the only case where the two differ -
 * `uint.<32>` for a `uint32` looks unusual but IS valid source and interns to the
 * same type - so this delegates to `displayType` everywhere else rather than
 * duplicating a walk that would drift.
 */
export function canonicalTypeText(t: TypeRecord, seen: readonly TypeRecord[] = []): string {
  if (seen.includes(t)) {
    // A recursive type: the back-edge prints as the type it closes on rather
    // than expanding forever. Named types reach here through their alias.
    return displayType(t, seen);
  }
  const within = [...seen, t];
  switch (t.Kind) {
    case 'literal': {
      const v = t.Value as { stringValue?(): string, numberValue?(): number, booleanValue?(): boolean };
      if (typeof v?.stringValue === 'function') {
        return JSON.stringify(v.stringValue()).replace(/^"|"$/g, "'");
      }
      // The literal Type Object of a wide integer must print the same
      // digits as its value. numberValue() would round it through Number.
      if (t.Value instanceof TypedNumberValue && typeof t.Value.value === 'bigint') return String(t.Value.value);
      if (typeof v?.numberValue === 'function') {
        // eslint-disable-next-line @engine262/mathematical-value -- a literal's value is any literal Value, not only a NumberValue
        return String(v.numberValue());
      }
      if (typeof v?.booleanValue === 'function') {
        return String(v.booleanValue());
      }
      if (typeof (v as { value?: unknown } | undefined)?.value === 'bigint') {
        return `${(v as unknown as { value: bigint }).value}n`;
      }
      return displayType(t, seen);
    }
    case 'union':
      return t.Members.length === 0
        ? 'never'
        : t.Members.map((m) => canonicalTypeText(m, within)).join(' | ');
    case 'intersection':
      return t.Members.map((m) => canonicalTypeText(m, within)).join(' & ');
    case 'array':
      return `[${t.Extent === 'dynamic' ? '' : (typeof t.Extent === 'object' ? canonicalTypeText(t.Extent as TypeRecord, within) : t.Extent)}].<${canonicalTypeText(t.Element, within)}>`;
    case 'tuple':
      return `[${t.Elements.map((e) => canonicalTypeText(e.Type, within)).join(', ')}]`;
    case 'parameterized':
      return `${canonicalTypeText(t.Base, within)}.<${displayMetadataValue(t.Metadata)}>`;
    default:
      return displayType(t, seen);
  }
}

/** A readable rendering of a Type Record for error messages. */
/**
 * A type ARGUMENT as written, so `G.<4>` reads as `G.<4>`.
 *
 * A value argument arrives as the argument's ~literal~ Type Record rather than as
 * a number - `G.<4>` binds its parameter to the literal type of 4 - and rendering
 * that record generically gave `G.<a literal type of number>`, which a reader has
 * to decode before they can read the complaint attached to it. The record itself
 * is right: `(type G.<4>) === (type G.<4>)` and `!== (type G.<8>)`, and the layout
 * is correct. Only the rendering was wrong.
 */
function displayTypeArgument(a: TypeRecord | number, seen: readonly TypeRecord[]): string {
  const value = numericArgumentValue(a);
  if (value !== undefined) return Object.is(value, -0) ? '-0' : String(value);
  return displayType(a as TypeRecord, seen);
}

/** The name that evaluation gives a class expression without one of its own: that of the binding it initializes. */
function givenName(declaration: ParseNode | undefined): string | undefined {
  const holder = declaration?.type === 'ClassExpression' ? declaration.parent : undefined;
  return holder && (holder.type === 'LexicalBinding' || holder.type === 'VariableDeclaration') && holder.Initializer === declaration
    ? holder.BindingIdentifier?.name : undefined;
}

export function displayType(t: TypeRecord, seen: readonly TypeRecord[] = []): string {
  // An ABSENT record renders rather than crashing. A diagnostic is built on the
  // failure path, so it is the last place that should raise: a type that could
  // not be resolved is exactly the sort of thing a message is being written
  // about, and turning the message into a crash loses the diagnosis with it.
  if (t === null || t === undefined) {
    return '(unresolved)';
  }
  // #sec-type-alias-declarations admits a self-referential alias, so a record
  // rendered into a diagnostic may be cyclic. A name in an error message does
  // not have to be reconstructible, only recognisable, so a record already on
  // the walk renders as an ellipsis rather than descending forever.
  if (seen.includes(t)) {
    return '...';
  }
  const within = [...seen, t];
  const displayType = (x: TypeRecord): string => displayTypeWithin(x, within);
  switch (t.Kind) {
    case 'any': return t.StandsFor ?? 'any';
    case 'void': return 'void';
    case 'family-pattern': return t.Wildcards.reduce((text, name) => text.split(name).join('_'), displayType(t.Template));
    case 'primitive': {
      if (t.Name === 'rational' && t.Arguments.length === 1 && [8, 16, 32, 64, 128].includes(t.Arguments[0] as number)) return `rational${t.Arguments[0]}`;
      if (t.Name === 'complex' && t.Arguments.length === 1) {
        const component = t.Arguments[0];
        if (typeof component !== 'number' && component.Kind === 'primitive') {
          if (component.Name === 'number') return 'complex';
          const width = { float16: 32, float32: 64, float64: 128, float128: 256 }[component.Name];
          if (width) return `complex${width}`;
        }
      }
      return t.Arguments.length > 0 ? `${t.Name}.<${t.Arguments.map((a) => displayTypeArgument(a, seen)).join(', ')}>` : t.Name;
    }
    case 'literal': {
      // The VALUE, because a literal type IS one value and a diagnostic that
      // names only the base says nothing a reader can act on: a wrong literal
      // against a literal union read "a literal type of string is not assignable
      // to a literal type of string | a literal type of string", where all three
      // print alike and none is named.
      //
      // A String literal takes SINGLE quotes, which is what a Type Object's own
      // display already uses (`keyof { a: uint8 }` reads `'a'`) and what keeps
      // the message readable: the formatter wraps each argument in double
      // quotes, so `JSON.stringify` here would nest one pair inside the other.
      // Where the value is not a printable leaf the base is still the best
      // available description.
      const v = (t as { Value?: { stringValue?(): string } }).Value;
      // A literal over an enum is an enumerator, and reads as the program
      // names it: `E.A` rather than its value, which printed
      // `"1" is not assignable to "boolean"` for `const b: boolean = E.A`
      // where `e: E` printed `"E"`. TypeScript prints `E.A` for the same type.
      const enumBase = t.Base as { Kind?: string, EnumMembers?: readonly unknown[], Declaration?: { type?: string, EnumMemberList?: readonly { IdentifierName: { name: string } }[] } } | undefined;
      if (enumBase?.Kind === 'nominal' && enumBase.EnumMembers && enumBase.Declaration?.type === 'EnumDeclaration') {
        const index = enumBase.EnumMembers.findIndex((member) => member === v);
        const name = index >= 0 ? enumBase.Declaration.EnumMemberList?.[index]?.IdentifierName.name : undefined;
        if (name !== undefined) return `${displayType(t.Base)}.${name}`;
      }
      if (v && typeof v.stringValue === 'function') {
        return `'${v.stringValue()}'`;
      }
      if (t.Value instanceof TypedNumberValue && typeof t.Value.value === 'bigint') return String(t.Value.value);
      // A BigInt literal reads as written, `5n`: the generic value display
      // printed the engine's own object for it, `{ value: 5 }`.
      if (v && typeof (v as { value?: unknown }).value === 'bigint') {
        return `${(v as unknown as { value: bigint }).value}n`;
      }
      const shown = displayMetadataValue(v);
      return shown === 'undefined' || shown === '[object Object]'
        ? `a literal type of ${displayType(t.Base)}`
        : shown;
    }
    case 'union': return t.Members.length === 0 ? 'never' : t.Members.map(displayType).join(' | ');
    case 'intersection': return t.Members.map(displayType).join(' & ');
    // TWO array arms live in this file; fixing one leaves `[[object Object]]`
    // coming from the other.
    case 'array': return `[${t.Extent === 'dynamic' ? '' : (typeof t.Extent === 'object' ? displayType(t.Extent as TypeRecord) : t.Extent)}].<${displayType(t.Element)}>`;
    case 'tuple': return `[${t.Elements.map((e) => displayType(e.Type)).join(', ')}]`;
    case 'shared': return `shared ${displayType(t.Target)}`;
    // #sec-parameterized-types: printed as written, base and metadata, so the
    // checking pass's diagnostic ("$1 is not assignable to $2") names the two
    // parameterizations rather than the word "parameterized".
    case 'parameterized': return `${displayType(t.Base)}.<${displayMetadataValue(t.Metadata)}>`;
    case 'nominal': {
      // The SELF MARKER of #sec-this-adoption is a synthetic nominal standing
      // for "the receiver this method expects", and it has no declaration to
      // name - so it printed as `nominal`, the same uselessness a bare class
      // printed with, one level in. It prints as `this` because that is what a
      // reader wrote.
      if ((t.Declaration as { type?: string } | undefined)?.type === 'SelfThisMarker') {
        return 'this';
      }
      // A class or interface prints by its declared NAME. It fell through to
      // the default before, so a rejected assignment between two classes read
      // "nominal is not assignable to nominal", which names neither party and
      // is useless to whoever has to fix the program.
      const declared = (t.Declaration as { BindingIdentifier?: { name?: string } | null, TypeName?: { IdentifierReference?: { name?: string } } | null } | undefined);
      // ranges.md's printer policy: "A diagnostic should prefer them:
      // `ClosedRange.<uint8>` ... reads where `Range.<uint8, Bound.Closed,
      // Bound.Closed>` does not". The bounds reach a record as their ordinals,
      // so without this a rejected assignment named the type
      // `Range.<uint.<8>, 0, 0>`, which is the parameterization AND the
      // ordinals, the two least readable halves at once.
      if (t.LibraryName === 'Range' && t.Arguments.length === 3
          && typeof t.Arguments[1] === 'number' && typeof t.Arguments[2] === 'number') {
        const alias = RANGE_ALIAS_BY_BOUNDS[`${t.Arguments[1]},${t.Arguments[2]}`];
        if (alias) {
          const element = t.Arguments[0];
          return `${alias}.<${typeof element === 'number' ? String(element) : displayType(element)}>`;
        }
      }
      const name = intrinsicDeclarationName(t) ?? t.LibraryName ?? declared?.BindingIdentifier?.name ?? declared?.TypeName?.IdentifierReference?.name
        ?? givenName(t.Declaration as ParseNode | undefined);
      const args = t.Arguments.length > 0 ? `.<${t.Arguments.map((a) => displayTypeArgument(a, seen)).join(', ')}>` : '';
      return name ? `${name}${args}` : `nominal${args}`;
    }
    // These four rendered as their KIND NAME, because the default below returns
    // it and they had no case. `let a: { x: int32 } = { y: 1 }` reported "is not
    // assignable to \"object\"", naming neither the type nor what was wrong with
    // the value - and every other case here renders SOURCE SYNTAX, so the
    // convention was already set.
    case 'object': {
      const parts = t.Properties.map((p) => {
        // A symbol key must render its DESCRIPTION. Interpolating the value
        // gives "[object Symbol]", which is the same class of bug one layer
        // down from the one being fixed.
        const key = typeof p.key === 'string'
          ? p.key
          : `[${(p.key.Description as JSStringValue | undefined)?.stringValue?.() ?? 'symbol'}]`;
        return `${key}${p.optional ? '?' : ''}: ${displayType(p.type)}`;
      });
      // An index signature is held apart from the properties, so a type with one
      // and no properties would otherwise render as `{ }`.
      for (const s of t.IndexSignatures) {
        parts.push(`[${displayType(s.Key)}]: ${displayType(s.Value)}`);
      }
      const format = (s: SignatureRecord): string => displayType({ Kind: 'function', Signatures: [s] });
      if (t.Construct?.Signatures.length === 1 && !t.Construct.Signatures[0].ConstructContract && !parts.length && !t.Call) return `new ${format(t.Construct.Signatures[0])}`;
      for (const sig of t.Call?.Signatures ?? []) parts.push(format(sig).replace(') => ', '): '));
      for (const sig of t.Construct?.Signatures ?? []) {
        const clauses = sig.ConstructContract?.Declaration.WhereClauses?.map((clause) => clause.sourceText) ?? [];
        parts.push([`new ${format(sig).replace(') => ', '): ')}`, ...clauses].join(' '));
      }
      return parts.length === 0 ? '{}' : `{ ${parts.join(', ')} }`;
    }
    case 'function': {
      const signature = (s: SignatureRecord): string => {
        // `ref` on a parameter, distributed over a rest (#sec-function-types),
        // prints where it was written.
        // An UNNAMED parameter - `(uint32) => uint32`, or a call signature's
        // bare type - has no name to print, and printing `: T` with nothing
        // before the colon showed `(: uint.<32>) => uint.<32>`. The type alone is
        // the spelling the grammar admits for it.
        const params = s.Parameters.map((p) => {
          const prefix = `${p.Ref ? 'ref ' : ''}${p.Rest ? '...' : ''}`;
          return p.Name
            ? `${prefix}${p.Name}${p.Optional ? '?' : ''}: ${displayType(p.Type)}`
            : `${prefix}${displayType(p.Type)}`;
        });
        // A GENERIC signature prints its type parameter list as it is written:
        // the pack marker, the name, any higher-kinded holes, and the domain
        // (#sec-type-parameters), so the display is itself a valid declaration.
        // A bound is a Parse Node here, evaluated per application, and does
        // not print.
        const domainOf = (tp: TypeParameterRecord): string => {
          const written = (tp.Declaration as { TypeParameterDomain?: { sourceText?: string } } | undefined)?.TypeParameterDomain?.sourceText;
          if (written) {
            return written.replace(/\s+/g, ' ').trim();
          }
          return tp.Kind === 'value' ? '' : tp.Variadic ? '[].<type>' : 'type';
        };
        const generic = s.TypeParameters && s.TypeParameters.length > 0
          ? `<${s.TypeParameters.map((tp) => {
            const domain = domainOf(tp);
            const holes = tp.Arity > 0 ? `<${Array.from({ length: tp.Arity }, () => '_').join(', ')}>` : '';
            return `${tp.Variadic ? '...' : ''}${tp.Name}${holes}${domain ? `: ${domain}` : ''}`;
          }).join(', ')}>`
          : '';
        // #sec-this-adoption: a [[ThisType]] is part of the signature, so it
        // prints, as a leading `this:` entry. Without it a method and a free
        // function of one shape printed identically, and the refusal read as
        // "() => uint.<8> is not assignable to () => uint.<8>". A METHOD's is the
        // self marker of check.mts - its receiver, whatever that is - which has
        // no type name to print.
        const thisType = (s as { ThisType?: TypeRecord | null }).ThisType;
        const thisEntry = thisType
          ? [`this: ${(thisType as { Declaration?: { type?: string } }).Declaration?.type === 'SelfThisMarker' ? 'its receiver' : displayType(thisType)}`]
          : [];
        // Diagnostics describe the effective result without changing identity.
        const result = s.Return ?? s.InferredReturn;
        return `${generic}(${[...thisEntry, ...params].join(', ')}) => ${result ? displayType(result) : 'void'}`;
      };
      // Overloads join with `&`, which is how an overloaded function type is
      // written, and matches the intersection case above.
      return t.Signatures.length === 0 ? 'function' : t.Signatures.map(signature).join(' & ');
    }
    case 'reference': return `ref ${displayType(t.Target)}`;
    case 'parameter': return t.Constraint ? `${t.Name}: ${displayType(t.Constraint)}` : t.Name;
    // `pattern` and `range` had no case either - found by the exhaustiveness
    // check below rather than by inspection, which is the argument for it.
    case 'pattern': return `/${t.Source}/${t.Flags}`;
    case 'range': {
      const endpoint = (v: Value | undefined): string => (v === undefined ? '' : String((v as { numberValue?: () => unknown }).numberValue?.() ?? (v as { stringValue?: () => string }).stringValue?.() ?? '')); // eslint-disable-line @engine262/mathematical-value -- the value may be a typed number, which R does not accept
      // The spelling of #sec-ranges: `..` closed-open, `..=` closed-closed,
      // and a leading `<` where the start is open.
      const open = t.StartBound === 'open' ? '<' : '';
      const close = t.EndBound === 'closed' ? '=' : '';
      return `${endpoint(t.Start)}.${open}.${close}${endpoint(t.End)}`;
    }
    case 'deferred': {
      // Named by operator and operands, because "two mentions of one deferred
      // call are one type by interning, and two different calls are unrelated
      // until they evaluate" - so the display has to distinguish two
      // applications of one operator. A core operator prints as the language
      // spells it, `keyof T` and `T[K]`; a builder as `name.<args>`.
      // A parameter operand shows by its bare name: `T[K]`, not
      // `T[K: keyof T]`, which is how a reader wrote it and what a diagnostic
      // should say back.
      const show = (a: TypeRecord | Value): string => {
        if (!a || typeof a !== 'object' || !('Kind' in a)) {
          return String(a);
        }
        const r = a as TypeRecord;
        return r.Kind === 'parameter' ? (r as { Name: string }).Name : displayType(r);
      };
      const applied = t.Operator as { type?: string, Name?: string, Callee?: TypeRecord, BindingIdentifier?: { name?: string } } | undefined;
      // A builder call reads as it was written, over whatever its parameters stand for.
      const node = (applied?.Callee?.Kind === 'deferred' ? applied.Callee.Operator : t.Operator) as Partial<ParseNode.ComputedType>;
      if (node.type === 'ComputedType' && node.sourceText) return node.sourceText;
      if (t.Operator === 'iterator-completion') return `IteratorCompletionValue<${show(t.Operands[0]!)}>`;
      if (t.Operator === 'keyof') {
        return `keyof ${show(t.Operands[0]!)}`;
      }
      if (t.Operator === 'indexed') {
        return `${show(t.Operands[0]!)}[${show(t.Operands[1]!)}]`;
      }
      // An alias application is named by its alias declaration, and any
      // application over open arguments by the declaration it applies.
      const aliasName = applied?.type === 'TypeAliasDeclaration' ? applied.BindingIdentifier?.name
        : applied?.type === 'OpenApplication' ? applied.Name : undefined;
      const builderName = aliasName ?? (t.Operator as { name?: { stringValue?: () => string } } | undefined)
        ?.name?.stringValue?.() ?? 'a builder';
      return `${builderName}.<${t.Operands.map(show).join(', ')}>`;
    }
    // A kind with no case above renders as its KIND NAME, which is what
    // produced `is not assignable to "object"` for four kinds at once. The
    // exhaustiveness check makes a NEW kind a compile error here rather than a
    // diagnostic that silently degrades, which is how those four survived.
    default: {
      const unhandled: never = t;
      return (unhandled as { Kind: string }).Kind;
    }
  }
}

/** displayType, continuing an in-progress walk. */
function displayTypeWithin(t: TypeRecord, seen: readonly TypeRecord[]): string {
  return displayType(t, seen);
}

function displayMetadataValue(m: unknown): string {
  if (m instanceof Value && 'Call' in m) return '[where predicate]';
  const numeric = numericMetadataText(m, true);
  if (numeric !== undefined) return numeric;
  if (m === null || m === undefined) {
    return String(m);
  }
  const leaf = m as { numberValue?(): number, stringValue?(): string, booleanValue?(): boolean };
  /* eslint-disable @engine262/mathematical-value -- R asserts a NumberValue, and a metadata field may be a String or any other literal Value; this prints, it does not compute */
  if (typeof leaf.numberValue === 'function') {
    return String(leaf.numberValue());
  }
  /* eslint-enable @engine262/mathematical-value */
  if (typeof leaf.stringValue === 'function') {
    return JSON.stringify(leaf.stringValue());
  }
  if (typeof leaf.booleanValue === 'function') {
    return String(leaf.booleanValue());
  }
  if (Array.isArray(m)) {
    return `[${m.map(displayMetadataValue).join(', ')}]`;
  }
  // table-metadata-values: a pattern and a range are carried structurally, so
  // without these they print as their carrier's fields -- `{ __range: true,
  // start: 0, ... }` -- inside every diagnostic that names the type. They print
  // as what was written instead.
  const pattern = m as { __pattern?: boolean, source?: string, flags?: string };
  if (pattern.__pattern === true) {
    return `/${pattern.source ?? ''}/${pattern.flags ?? ''}`;
  }
  const range = m as {
    __range?: boolean, start?: unknown, end?: unknown,
    startBound?: 'closed' | 'open', endBound?: 'closed' | 'open',
  };
  if (range.__range === true) {
    const start = range.start === undefined ? '' : displayMetadataValue(range.start);
    const end = range.end === undefined ? '' : displayMetadataValue(range.end);
    const open = range.startBound === 'open' ? '<..' : '..';
    const close = range.endBound === undefined ? '' : (range.endBound === 'open' ? '<' : '=');
    return `${start}${open}${close}${end}`;
  }
  if (typeof m === 'object') {
    return `{ ${MetadataEntries(m).map(([k, v]) => `${displayPropertyKey(MetadataKey(k))}: ${displayMetadataValue(v)}`).join(', ')} }`;
  }
  return String(m);
}

/**
 * A Property Type Record's [[Key]] as a property key VALUE. The key is a String
 * or a Symbol, and every site that reaches into an object with one needs the
 * Value rather than the raw key, so the conversion lives here rather than at
 * each of them.
 */
export function propertyKeyValue(key: string | SymbolValue): JSStringValue | SymbolValue {
  return typeof key === 'string' ? Value(key) : key;
}

/** A Property Type Record's [[Key]] as display text. */
export function displayPropertyKey(key: string | SymbolValue): string {
  return typeof key === 'string' ? key : `[${key.Description instanceof JSStringValue ? key.Description.stringValue() : ''}]`;
}

/** A generic parameter standing for what an application will bind. */
export function parameterTypeRecord(Name: string, Constraint?: TypeRecord, Arity: number = 0): TypeRecord {
  const base = Arity > 0 ? { Kind: 'parameter' as const, Name, Arity } : { Kind: 'parameter' as const, Name };
  return Constraint ? { ...base, Constraint } : base;
}

/**
 * The parameter count of a generic declaration a Type Record denotes, or null
 * where it denotes no declaration.
 *
 * #sec-higher-kinded-parameters: an argument bound to a higher-kinded parameter
 * must be "a generic class, interface, or type alias whose parameter count
 * equals the parameter's [[Arity]]", and the two ways that fails are told apart
 * by whether this returns null or a number.
 */
const LIBRARY_ARITY: Record<string, number> = {
  Promise: 2, Map: 2, WeakMap: 2, Set: 1, WeakSet: 1,
  Generator: 3, AsyncGenerator: 3, Iterator: 3, AsyncIterator: 3,
  IteratorHelper: 3, AsyncIteratorHelper: 3, RegExp: 2,
};

/** An internal declaration descriptor; never the concrete default application. */
export function intrinsicDeclarationRecord(name: string): TypeRecord | undefined {
  if (!intrinsicParameters(name)) return undefined;
  return { Kind: 'nominal', Declaration: libraryDeclarationSentinel, LibraryName: `@intrinsic:${name}`, Arguments: [] };
}

export function intrinsicDeclarationName(t: TypeRecord): string | undefined {
  return t.Kind === 'nominal' && t.LibraryName?.startsWith('@intrinsic:') ? t.LibraryName.slice(11) : undefined;
}

export function declarationParameterCount(t: TypeRecord | null | undefined): number | null {
  const intrinsic = t && intrinsicDeclarationName(t);
  if (intrinsic) return intrinsicParameters(intrinsic)!.length;
  if (!t || t.Kind !== 'nominal' || t.Arguments.length > 0) {
    return null;
  }
  const decl = (t as { Declaration?: { TypeParameters?: { TypeParameterList?: readonly unknown[] } } }).Declaration;
  const list = decl?.TypeParameters?.TypeParameterList;
  if (list) {
    return list.length;
  }
  // A LIBRARY generic has no declaration node to count, so its parameter count
  // lives here. Without this, `Box.<Map>` reported that Map "is not a generic
  // declaration" - true of its record and false of Map, and the wrong one of
  // the two diagnostics the clause distinguishes.
  const libraryName = (t as { LibraryName?: string }).LibraryName;
  return libraryName !== undefined ? LIBRARY_ARITY[libraryName] ?? null : null;
}

/**
 * The first argument that does not satisfy the higher-kinded parameter it
 * binds, described, or null where every argument is acceptable.
 *
 * #sec-higher-kinded-parameters names two failures and they are different
 * mistakes: an argument that is not a generic declaration at all, and one whose
 * parameter count differs from the arity. This returns which, so the two
 * resolvers that attach arguments - the checker's and the runtime's - can raise
 * the same pair of diagnostics from one implementation rather than two.
 */
export function badKindedArgument(
  base: TypeRecord,
  args: readonly (TypeRecord | number)[],
): { kind: 'not-generic' | 'wrong-arity', argument: TypeRecord, parameter: string, wanted: number, supplied: number } | null {
  const params = (base as { Declaration?: {
    TypeParameters?: { TypeParameterList?: readonly { BindingIdentifier?: { name: string }, Arity?: number }[] },
  } }).Declaration?.TypeParameters?.TypeParameterList;
  if (!params) {
    return null;
  }
  for (let i = 0; i < params.length && i < args.length; i += 1) {
    const wanted = params[i].Arity ?? 0;
    if (wanted === 0) {
      continue;
    }
    const argument = args[i];
    if (typeof argument === 'number') {
      continue;
    }
    const supplied = declarationParameterCount(argument);
    const parameter = params[i].BindingIdentifier?.name ?? '?';
    if (supplied === null) {
      return {
        kind: 'not-generic', argument, parameter, wanted, supplied: 0,
      };
    }
    if (supplied !== wanted) {
      return {
        kind: 'wrong-arity', argument, parameter, wanted, supplied,
      };
    }
  }
  return null;
}

/** Whether a Type Record is a higher-kinded parameter (#sec-higher-kinded-parameters). */
export function isHigherKinded(t: TypeRecord | null | undefined): boolean {
  return !!t && t.Kind === 'parameter' && (t.Arity ?? 0) > 0;
}

/**
 * How many applications of one generic declaration a walk opens inside one
 * another where the inner ones are no smaller than the outer.
 *
 * `interface Query<T> { chunk(): Query.<[].<T>> }` names a new application at
 * every step, so a walk that follows a member's type from one application to
 * the next - forming it, comparing it - does not come back to where it began,
 * and identity never closes it. Applications that do come back, as
 * `swap(): Pair.<B, A>` does after two, close well inside this limit, and an
 * application inside a LARGER one - the fifth `Box` of `Box.<Box.<Box.<Box.<Box.<T>>>>>` -
 * is an argument being walked rather than a member growing, and is not
 * counted.
 */
export const GROWING_APPLICATION_LIMIT = 4;

/**
 * The size of an application's arguments: the type records they are made of,
 * counted through arguments, elements, members and signatures and no further
 * than _cap_. A number is a value and counts nothing, so two applications
 * that differ only in a value are the same size.
 */
export function ArgumentWeight(args: readonly (TypeRecord | number)[] | undefined, cap = 256): number {
  let weight = 0;
  const seen = new Set<object>();
  const visit = (t: unknown): void => {
    if (weight >= cap || !t || typeof t !== 'object' || !('Kind' in t) || seen.has(t)) return;
    seen.add(t);
    weight += 1;
    const r = t as {
      Arguments?: readonly unknown[], Element?: unknown, Extent?: unknown, Members?: readonly unknown[], Target?: unknown, Base?: unknown,
      Elements?: readonly { Type?: unknown }[], Properties?: readonly { type?: unknown }[],
      Signatures?: readonly { Parameters?: readonly { Type?: unknown }[], Return?: unknown }[],
    };
    r.Arguments?.forEach(visit);
    visit(r.Element);
    visit(r.Extent);
    r.Members?.forEach(visit);
    visit(r.Target);
    if ((t as { Kind: string }).Kind === 'parameterized' || (t as { Kind: string }).Kind === 'literal') visit(r.Base);
    r.Elements?.forEach((element) => visit(element.Type));
    r.Properties?.forEach((property) => visit(property.type));
    r.Signatures?.forEach((signature) => {
      signature.Parameters?.forEach((formal) => visit(formal.Type));
      visit(signature.Return);
    });
  };
  args?.forEach(visit);
  return weight;
}

/**
 * Whether _t_ still mentions a type parameter.
 *
 * A call that supplies no type arguments binds nothing, and this proposal
 * does not yet infer a binding from the arguments, so a parameter or return
 * that names one is UNCONSTRAINED at such a call: comparing an argument
 * against a bare `T` would refuse `id(5)` for `function id<T>(v: T): T`,
 * which is the ordinary way a generic is called. Given _which_, only a
 * parameter that it accepts counts.
 */
export const mentionsTypeParameter = (t: Known, seen: Set<Known> = new Set(), which?: (parameter: TypeRecord) => boolean): boolean => {
  if (t?.Kind === 'family-pattern') return mentionsTypeParameter(substituteTypeParameters(t.Template, new Map(t.Wildcards.map((name) => [name, anyType]))), seen, which);
  if (!t) {
    return false;
  }
  // A record already being asked about contributes no NEW parameter mention
  //, so `false` is the honest answer on a revisit rather than a guess.
  //
  // This is the THIRD walk of this shape: the recursion guard reached `eraseMetadata` and
  // `literalFitsNumericType` after a self-referential union overflowed the
  // host stack. Here the cyclic record is a recursive ALIAS reached through a
  // function PARAMETER inside a BLOCK - at top level the same program is
  // merely unchecked, and the block takes a path that walks the type
  // instead of decaying it to `any`.
  if (seen.has(t)) {
    return false;
  }
  seen.add(t);
  if (t.Kind === 'parameter') {
    return which ? which(t) : true;
  }
  if (t.Kind === 'object' && ((t.Call && mentionsTypeParameter(t.Call, seen, which)) || (t.Construct && mentionsTypeParameter(t.Construct, seen, which)))) return true;
  if (t.Kind === 'nominal' && t.CapturedBindings?.some((capture) => mentionsTypeParameter(capture.Type, seen, which))) return true;
  if ((t.Kind === 'reference' || t.Kind === 'shared') && mentionsTypeParameter(t.Target, seen, which)) return true;
  const withMembers = t as { Members?: readonly TypeRecord[] };
  if (withMembers.Members?.some((m) => mentionsTypeParameter(m, seen, which))) {
    return true;
  }
  const withArgs = t as { Arguments?: readonly (TypeRecord | number)[] };
  if (withArgs.Arguments?.some((a) => typeof a !== 'number' && mentionsTypeParameter(a, seen, which))) {
    return true;
  }
  // A ~deferred~ record mentions a parameter exactly when an operand does; by
  // construction one always does, since a closed computation is evaluated
  // rather than carried.
  const withOperands = t as { Operands?: readonly (TypeRecord | Value)[] };
  if (withOperands.Operands?.some((a) => a && typeof a === 'object' && 'Kind' in a && mentionsTypeParameter(a as TypeRecord, seen, which))) {
    return true;
  }
  const withElement = t as { Element?: TypeRecord, Extent?: number | 'dynamic' | TypeRecord };
  if (withElement.Element && mentionsTypeParameter(withElement.Element, seen, which)) {
    return true;
  }
  // The extent of `[N].<T>` is a parameter position too (round 5, Q8).
  if (withElement.Extent && typeof withElement.Extent === 'object' && mentionsTypeParameter(withElement.Extent, seen, which)) {
    return true;
  }
  // A TUPLE's elements, beside the array's singular [[Element]] one line above.
  // The plural was missing where the singular was handled - one letter
  // apart - so `type P<T> = [T, string]` read as mentioning no parameter, and
  // the substitution arm keyed on this predicate never ran for it.
  const withElements = t as { Elements?: readonly { Type?: TypeRecord }[], declared?: TypeRecord | null };
  if (withElements.Elements?.some((el) => !!el?.Type && mentionsTypeParameter(el.Type, seen, which))
    || (withElements.declared && mentionsTypeParameter(withElements.declared, seen, which))) {
    return true;
  }
  // An array's EXTENT may be a VALUE PARAMETER - the same omission the
  // next comment records for a function type's signature.
  const withExtentM = t as { Extent?: number | 'dynamic' | TypeRecord };
  if (withExtentM.Extent && typeof withExtentM.Extent === 'object'
      && mentionsTypeParameter(withExtentM.Extent as TypeRecord, seen, which)) {
    return true;
  }
  // A FUNCTION type mentions a parameter through its signature. Without this
  // `() => K` did not count as mentioning `K`, so the guard at the argument
  // check did not fire and the argument was compared against the UNBOUND
  // parameter - `"() => uint8" is not assignable to "() => K"`, which reads
  // like a type error and is really the absence of one.
  //
  // The same omission sat in the binding walk beside this, which likewise had
  // no [[Signatures]] case and so bound nothing from a callback. The two are
  // one gap seen from both ends: a callback's shape neither constrained a
  // variable nor was recognised as mentioning one.
  const withSignatures = t as {
    Signatures?: readonly SignatureRecord[],
  };
  if (withSignatures.Signatures?.some((sig) => (sig.Parameters ?? []).some((prm) => !!prm?.Type && mentionsTypeParameter(prm.Type, seen, which))
    || sig.ConstructContract?.Inputs?.some((input) => mentionsTypeParameter(input.Type, seen, which))
    || (!!sig.Return && mentionsTypeParameter(sig.Return, seen, which))
    || (!!sig.InferredReturn && mentionsTypeParameter(sig.InferredReturn, seen, which))
    || (!!sig.RangeIntersectionReceiver && mentionsTypeParameter(sig.RangeIntersectionReceiver, seen, which))
    || (!!sig.ThisType && mentionsTypeParameter(sig.ThisType, seen, which))
    || sig.Narrows?.some((rule) => mentionsTypeParameter(rule.Type, seen, which))
    || sig.TypeParameters?.some((parameter) => mentionsTypeParameter(parameter.Constraint ?? null, seen, which)
      || mentionsTypeParameter(parameter.Default ?? null, seen, which)
      || parameter.Captures?.some((capture) => mentionsTypeParameter(capture.Type, seen, which))))) {
    return true;
  }
  // An OBJECT type mentions a parameter through its members. An interface
  // parameterized on a variable - `Iterable.<T>` - is a structural record with
  // T inside `[Symbol.iterator]`'s return, so without this it did not count as
  // mentioning T: the guard at the argument check did not fire, and the
  // argument was compared against the interface with T still unbound.
  //
  // Every field a record can carry a parameter in is walked - Members,
  // Arguments, Element, Extent, Signatures, Properties and IndexSignatures -
  // because this predicate GATES the substitution arms: a field the
  // predicate skips is a field the substitution never reaches, and neither
  // half fails visibly on its own. An INDEX SIGNATURE mentions a parameter
  // through either half, since `{ [k: K]: V }` may parameterise either.
  const withIndexSignatures = t as {
    IndexSignatures?: readonly { Key?: TypeRecord, Value?: TypeRecord }[],
  };
  if (withIndexSignatures.IndexSignatures?.some((ix) => (!!ix?.Key && mentionsTypeParameter(ix.Key, seen, which))
    || (!!ix?.Value && mentionsTypeParameter(ix.Value, seen, which)))) {
    return true;
  }
  const withProperties = t as { Properties?: readonly { type?: TypeRecord, writeType?: TypeRecord, declared?: { type: TypeRecord } | null }[] };
  return !!withProperties.Properties?.some((prop) => (!!prop?.type && mentionsTypeParameter(prop.type, seen, which))
    || (!!prop?.writeType && mentionsTypeParameter(prop.writeType, seen, which))
    || (!!prop?.declared && mentionsTypeParameter(prop.declared.type, seen, which)));
};

/**
 * Whether a type waits for an argument: it names a parameter that nothing has
 * bound. The parameters of a generic signature are its own, so
 * `<T: type>(x: T) => T` waits for nothing.
 */
export function isOpenType(t: Known): boolean {
  if (!mentionsTypeParameter(t)) return false;
  const seen = new Map<object, string[]>();
  const visit = (part: unknown, own: readonly string[]): boolean => {
    if (!part || typeof part !== 'object' || part instanceof Value) return false;
    if (Array.isArray(part)) return part.some((item) => visit(item, own));
    const scopes = seen.get(part);
    const scope = own.join();
    if (scopes?.includes(scope)) return false;
    if (scopes) scopes.push(scope); else seen.set(part, [scope]);
    const record = part as { Kind?: string, Name?: string, TypeParameters?: readonly { Name: string }[] };
    if (record.Kind === 'parameter') return !own.includes(record.Name!);
    const inner = record.TypeParameters?.length ? [...own, ...record.TypeParameters.map((p) => p.Name)] : own;
    return Object.entries(record).some(([key, value]) => !syntaxFields.has(key) && visit(value, inner));
  };
  return visit(t, []);
}
/** What a record keeps of its declaration: syntax and identities, not parts of the type. */
const syntaxFields: ReadonlySet<string> = new Set(['Declaration', 'DeclarationIdentity', 'Constructor', 'Structure', 'Operator',
  'ConstraintNode', 'DefaultNode', 'InitializerNode', 'DefaultEnvironment', 'SourceContext', 'Parameter', 'Metadata', 'Facts']);

/**
 * #sec-generics: _t_ with each type parameter replaced by what the
 * call bound it to.
 *
 * This is what gives a generic call its Static Type on the DECLARED path:
 * `function first<T>(a: [].<T>): T {}` called as `first.<uint32>([1])` is a
 * `uint32`, and an assignment of it is checked.
 *
 * TWO OBLIGATIONS ARE THE CALLER'S, and #sec-generic-specialization gives both to the
 * operation itself:
 *
 *   1. CANONICALIZE the result. The clause's last step is
 *      `CanonicalizeType(_u_)`.
 *   2. EVALUATE a deferred ~application~ that substitution has CLOSED. The
 *      clause evaluates the builder call once no argument mentions a parameter.
 *
 * Neither can live here, and the reason is the module layering rather than an
 * oversight: `intern.mts` imports this file, so this file cannot import
 * `CanonicalizeType` back without closing a cycle - and this function lives here
 * precisely so that `relations.mts` can reach it without one (it is imported by
 * `unify.mts`, which `type-parameters.mts` imports).
 *
 * Every caller today discharges both, and the suite covers it: a substituted
 * union interns with the written one, and a deferred application closed by
 * substitution evaluates to the same record a direct call produces. A caller
 * that only COMPARES the result may skip canonicalization, because union and
 * intersection identity here is set-wise rather than positional - which is why
 * the [[Base]] walk in `relations.mts` is correct without it.
 */

/** Instantiate a signature's own parameters as well as its free parameters. */
export const substituteTypeParameters = (t: Known, bindings: ReadonlyMap<string, TypeRecord>): Known => makeSubstitution(bindings, t)(t);

/** Close self independently of same-spelled generic binders in a member. */
export const instantiateClassBodySelf = (t: Known, declaration: ParseNode.ClassDeclaration | ParseNode.InterfaceDeclaration,
  target: Extract<TypeRecord, { Kind: 'nominal' }>): Known => {
  if (declaration.type !== 'ClassDeclaration') return t;
  const bindings = new Map<string, TypeRecord>();
  return makeSubstitution(bindings, null, { bindings, classBodySelf: { declaration, target } })(t);
};

/** Substitute an enclosing environment without applying a returned generic signature. */
export const substituteFreeTypeParameters = (t: Known, bindings: ReadonlyMap<string, TypeRecord>,
  declarations?: readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[],
  byDeclaration?: ReadonlyMap<ParseNode.TypeParameter | ParseNode.CaptureBinding, TypeRecord>): Known => makeSubstitution(bindings, null, { bindings, declarations, byDeclaration })(t);

interface CaptureSubstitution {
  readonly classBodySelf?: { declaration: ParseNode.ClassDeclaration | ParseNode.InterfaceDeclaration, target: Extract<TypeRecord, { Kind: 'nominal' }> };
  readonly byDeclaration?: ReadonlyMap<ParseNode.TypeParameter | ParseNode.CaptureBinding, TypeRecord>;
  readonly bindings: ReadonlyMap<string, TypeRecord>;
  readonly declarations?: readonly (ParseNode.TypeParameter | ParseNode.CaptureBinding)[];
}
const makeSubstitution = (bindings: ReadonlyMap<string, TypeRecord>, root: Known,
  captures: CaptureSubstitution = { bindings, declarations: root?.Kind === 'function' ? root.Signatures.flatMap((signature) => (signature.TypeParameters ?? []).map((parameter) => parameter.Declaration)) : undefined }): ((type: Known) => Known) => {
  // Reference targets can close a recursive record. Install a shell before
  // descending, and keep unchanged records (notably storage views) identical.
  const seen = new Map<TypeRecord, Known>();
  const walk = (type: Known): Known => {
    if (!type) return type;
    if (seen.has(type)) return seen.get(type)!;
    if (type.Kind === 'nominal' && type.ClassBodySelf && type.ClassBodySelf === captures.classBodySelf?.declaration) {
      const target = captures.classBodySelf.target;
      const closed = { ...type, Arguments: target.Arguments, DeclarationIdentity: target.DeclarationIdentity,
        Constructor: target.Constructor, ClassBodySelf: undefined };
      seen.set(type, closed);
      return closed;
    }
    const shell = { ...type } as TypeRecord;
    seen.set(type, shell);
    const result = substituteTypeParametersUncached(type, bindings, walk, root, captures);
    if (result !== type && result?.Kind === type.Kind && type.Kind !== 'deferred'
      && (type.Kind !== 'parameter' || !(type.CapturedDeclaration
        ? captures.byDeclaration?.has(type.CapturedDeclaration)
          || captures.declarations?.includes(type.CapturedDeclaration) && captures.bindings.has(type.Name)
        : bindings.has(type.Name)))) {
      Object.assign(shell, result);
      return shell;
    }
    seen.set(type, result);
    return result;
  };
  return walk;
};

const substituteTypeParametersUncached = (t: Known, bindings: ReadonlyMap<string, TypeRecord>,
  walk: (type: Known) => Known, root: Known, captures: CaptureSubstitution): Known => {
  if (!t) {
    return t;
  }
  if (t.Kind === 'family-pattern') return { ...t, Template: walk(t.Template) as TypeRecord };
  if (t.Kind === 'parameter') {
    const bound = t.CapturedDeclaration
      ? captures.byDeclaration?.get(t.CapturedDeclaration)
        ?? (captures.declarations?.includes(t.CapturedDeclaration) ? captures.bindings.get(t.Name) : undefined)
      : bindings.get(t.Name);
    if (bound) return bound;
    const Constraint = t.Constraint ? walk(t.Constraint)! : t.Constraint;
    return Constraint === t.Constraint ? t : { ...t, Constraint };
  }
  if (t.Kind === 'reference' || t.Kind === 'shared') {
    if (!captures.classBodySelf && !mentionsTypeParameter(t)) return t;
    const Target = walk(t.Target) as TypeRecord;
    return Target === t.Target ? t : { ...t, Target };
  }
  if (t.Kind === 'deferred') {
    // Substitute into the operands; where one still mentions a parameter the
    // record stays deferred over the substituted operands, and where none does
    // the operator is applied and the result replaces the record. A core
    // operator is applied here; a BUILDER is applied by the call it defers, at
    // specialization, so a closed builder record is left for that step.
    const Operands = t.Operands.map((a) => (
      a && typeof a === 'object' && 'Kind' in a
        ? walk(a as TypeRecord) as TypeRecord
        : a));
    if ((t.Operator as { type?: string } | null)?.type === 'OpenApplication') {
      const application = { ...t, Operands };
      return Operands.some((a) => isOpenType(a as TypeRecord)) ? application : openApplicationImpl?.(application) ?? application;
    }
    const still = Operands.some((a) => a && typeof a === 'object' && 'Kind' in a && mentionsTypeParameter(a as TypeRecord));
    if (t.Operator === 'iterator-completion') return iteratorCompletionValue(Operands[0] as TypeRecord);
    // An ALIAS application (#sec-specialization-lists) - its operator the alias
    // declaration - selects its right-hand side once its arguments close;
    // until then it stays deferred, and relates only to itself.
    if (!still && (t.Operator as { type?: string } | null)?.type === 'TypeAliasDeclaration' && aliasApplicationImpl) {
      const selected = aliasApplicationImpl(t.Operator as object, Operands as readonly (TypeRecord | number)[]);
      if (selected) {
        return selected;
      }
    }
    if (!still && isCoreOperator(t.Operator) && deferredOperatorImpl) {
      const evaluated = deferredOperatorImpl(t.Operator, Operands as readonly TypeRecord[]);
      if (evaluated) {
        return evaluated;
      }
    }
    return { ...t, Operands } as Known;
  }
  const withMembers = t as { Members?: readonly TypeRecord[] };
  if (withMembers.Members) {
    return {
      ...t,
      Members: withMembers.Members.map((m) => walk(m) as TypeRecord),
    } as Known;
  }
  const withArgs = t as { Arguments?: readonly (TypeRecord | number)[] };
  if (withArgs.Arguments && withArgs.Arguments.length > 0) {
    // A refinement whose arguments are closed is itself in its own members.
    if (t.Kind === 'nominal' && t.Declaration.type === 'TypeAliasDeclaration' && !captures.classBodySelf
      && !withArgs.Arguments.some((a) => typeof a !== 'number' && mentionsTypeParameter(a))) return t;
    if (t.Kind === 'primitive' && t.Name === 'Composite' && mentionsTypeParameter(t)) {
      // An application can first acquire an interface or a structural
      // member when the enclosing alias or generic function closes.
      return compositeType(withArgs.Arguments.map((a) => typeof a === 'number' ? a : walk(a)!));
    }
    return {
      ...t,
      ...(t.Kind === 'nominal' && t.CapturedBindings?.length
        ? { CapturedBindings: t.CapturedBindings.map((capture) => ({ ...capture, Type: walk(capture.Type)! })) } : {}),
      // Library carriers attach an expanded receiving shape. Its free
      // arguments must close with the carrier (including a helper's
      // self-iteration result). User declarations instead retain a member
      // template whose own binders are applied by InterfaceStructureOf.
      ...(t.Kind === 'nominal' && t.LibraryName && t.Structure
        ? { Structure: walk(t.Structure) as TypeRecord } : {}),
      Arguments: withArgs.Arguments.map((a) => {
        if (typeof a === 'number') return a;
        const substituted = walk(a) as TypeRecord;
        // A primitive's width or count is a plain number in canonical form:
        // a value parameter bound to a numeric literal lands there as that
        // number (`uint.<N>` at `N = 8` is `uint.<8>`, never `uint.<literal 8>`).
        return t.Kind === 'primitive' ? CanonicalWidthArgument(substituted) : substituted;
      }),
    } as Known;
  }
  if (t.Kind === 'nominal' && t.CapturedBindings?.length) {
    return { ...t, CapturedBindings: t.CapturedBindings.map((capture) => ({ ...capture, Type: walk(capture.Type)! })) };
  }
  // A TUPLE's elements, beside the array's singular [[Element]] arm below.
  // `substituteTypeParameters` handled `Element` and not `Elements`,
  // exactly as `mentionsTypeParameter` did, so `type P<T> = [T, string]` kept
  // its `T` and `P.<uint8>` was satisfied by nothing - an exact
  // `[uint8, string]` source included.
  //
  // Each element is spread, so a REST or an initial marker rides along
  // untouched and only [[Type]] is replaced.
  const withElements = t as { Elements?: readonly { Type?: TypeRecord }[], declared?: TypeRecord | null };
  if (withElements.Elements) {
    return {
      ...t,
      ...(withElements.declared ? { declared: walk(withElements.declared) } : {}),
      Elements: withElements.Elements.map((el) => (el?.Type
        ? { ...el, Type: walk(el.Type) }
        : el)),
    } as unknown as Known;
  }
  const withElement = t as { Element?: TypeRecord };
  if (withElement.Element) {
    {
      // A parameterized EXTENT is substituted alongside the element.
      // A literal record's [[Value]] is an ENGINE Value, not a JS number, and
      // a value generic binds the value its constraint admits - `f.<4>` binds
      // a TYPED uint32 4 - so it is unwrapped rather than read with `typeof`.
      const withExtentS = t as { Extent?: number | 'dynamic' | TypeRecord };
      let nextExtent = withExtentS.Extent;
      if (nextExtent && typeof nextExtent === 'object') {
        const bound = walk(nextExtent);
        if (bound) {
          const value = numericArgumentValue(bound);
          nextExtent = typeof value === 'number' ? value
            : typeof value === 'bigint' && value >= 0n && value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : bound;
        }
      }
      return {
        ...t,
        Element: walk(withElement.Element) as TypeRecord,
        ...(withExtentS.Extent !== undefined ? { Extent: nextExtent } : {}),
        ...(withElements.declared ? { declared: walk(withElements.declared) } : {}),
      } as Known;
    }
  }
  // A FUNCTION and an OBJECT type carry variables in their signatures and
  // members, and neither was substituted. So a bound `T` reached a callback
  // parameter still spelled `T`: the contextual type recorded for the literal
  // was the UNBOUND one, and a body reading its parameter saw `"T" is not
  // assignable to "uint8"`.
  //
  // The fourth place the same two shapes were missing. `mentionsTypeParameter`
  // lacked both, the binding walk lacked both, and so did this - one omission
  // repeated across every operation that walks a type, which is why each half
  // looked like a separate defect until the pattern was named.
  const withSignatures = t as {
    // The local shape names only what this function READS. It must keep the
    // record's own field types for the rest: the spreads below preserve every
    // other field at run time, and a looser annotation makes the `as Known` a
    // widening TypeScript rejects - `Parameters` would lose `Name`,
    // `Optional` and `Rest`.
    Signatures?: readonly SignatureRecord[],
  };
  // Guarded on the type actually MENTIONING a variable, so a record with
  // nothing to substitute is returned as it came: an object type is reached
  // here constantly, and a fresh record is not always interchangeable with
  // the one it copies (SoA and window programs depend on the identity).
  if (withSignatures.Signatures && (captures.classBodySelf || mentionsTypeParameter(t))) {
    return {
      ...t,
      Signatures: withSignatures.Signatures.map((sig) => {
        // An application substitutes the root signature's own parameters.
        // A nested generic signature introduces new lexical bindings.
        const scoped = t !== root && sig.TypeParameters?.some((p) => bindings.has(p.Name))
          ? new Map([...bindings].filter(([name]) => !sig.TypeParameters!.some((p) => p.Name === name))) : null;
        const apply = scoped ? makeSubstitution(scoped, null, captures) : walk;
        return {
          ...sig,
          ...(sig.ConstructContract?.Inputs ? { ConstructContract: { ...sig.ConstructContract,
            Inputs: sig.ConstructContract.Inputs.map((input) => ({ ...input, Type: apply(input.Type)! })) } } : {}),
          ...(sig.TypeParameters ? { TypeParameters: sig.TypeParameters.map((parameter) => ({
            ...parameter,
            ...(parameter.Constraint ? { Constraint: apply(parameter.Constraint)! } : {}),
            ...(parameter.Default ? { Default: apply(parameter.Default)! } : {}),
            ...(parameter.Captures ? { Captures: parameter.Captures.map((capture) => {
              // Captures identify free declarations even when an inner binder
              // has the same spelling. Applying a root signature supplies only
              // that root's declarations; free substitution supplies captures.
              const bound = captures.byDeclaration?.get(capture.Declaration);
              const relevant = captures.declarations && !captures.declarations.includes(capture.Declaration)
                ? new Map<string, TypeRecord>()
                : captures.byDeclaration
                  ? new Map(bound ? [[capture.Declaration.BindingIdentifier.name, bound]] : []) : captures.bindings;
              const type = makeSubstitution(relevant, null)(capture.Type)!;
              // An alias can replace its C with a captured outer T. Later
              // instantiation follows T's identity inside that contribution,
              // while C still identifies the original source dependency.
              return { ...capture, Type: makeSubstitution(new Map(), null, captures)(type)! };
            }) } : {}),
            ...(parameter.Parameter ? { Parameter: apply(parameter.Parameter)! } : {}),
          })) } : {}),
          Parameters: (sig.Parameters ?? []).map((prm) => (prm?.Type
            ? { ...prm, Type: apply(prm.Type) }
            : prm)),
          Return: sig.Return ? apply(sig.Return) : sig.Return,
          ...(sig.RangeIntersectionReceiver ? { RangeIntersectionReceiver: apply(sig.RangeIntersectionReceiver)! } : {}),
          ...(sig.InferredReturn ? { InferredReturn: apply(sig.InferredReturn) } : {}),
          ...(sig.ThisType ? { ThisType: apply(sig.ThisType) } : {}),
          ...(sig.Narrows ? { Narrows: sig.Narrows.map((rule) => ({ ...rule, Type: apply(rule.Type)! })) } : {}),
        };
      }),
    } as Known;
  }
  // An INDEX SIGNATURE's halves are substituted beside the properties.
  // This walk had a `Properties` arm and NO `IndexSignatures` arm at all, so
  // `interface Box<T> { [k: string]: T }` kept its `T` and `Box.<uint8>` was
  // satisfied by nothing - not even by a source declaring the very signature
  // it wanted.
  //
  // `SubstituteTypeArguments` in `runtime.mts` copies [[IndexSignatures]]
  // verbatim and has the same gap, but is NOT the site this reaches: traced,
  // it is not called for these programs at all.
  const withProperties = t as {
    Properties?: readonly PropertyTypeRecord[],
    IndexSignatures?: readonly { Key?: TypeRecord, Value?: TypeRecord }[],
  };
  if ((withProperties.Properties || withProperties.IndexSignatures) && (captures.classBodySelf || mentionsTypeParameter(t))) {
    return {
      ...t,
      ...(t.Kind === 'object' && t.Call ? { Call: walk(t.Call) } : {}),
      ...(t.Kind === 'object' && t.Construct ? { Construct: walk(t.Construct), ...(t.ConstructFamilies ? { ConstructFamilies: t.ConstructFamilies.map(walk) } : {}) } : {}),
      ...(withProperties.Properties ? {
        Properties: withProperties.Properties.map((prop) => (prop?.type
          ? { ...prop, type: walk(prop.type),
            ...(prop.writeType ? { writeType: walk(prop.writeType) } : {}),
            ...(prop.declared ? { declared: { ...prop.declared, type: walk(prop.declared.type) } } : {}) }
          : prop)),
      } : {}),
      ...(withProperties.IndexSignatures ? {
        IndexSignatures: withProperties.IndexSignatures.map((ix) => ({
          ...ix,
          ...(ix?.Key ? { Key: walk(ix.Key) } : {}),
          ...(ix?.Value ? { Value: walk(ix.Value) } : {}),
        })),
      } : {}),
    } as Known;
  }
  return t;
};

/** Internal primitive-family proof used by specialization selection, never a source storage type. */
export function IsFamilyRecord(t: unknown): boolean {
  return !!t && (t as { Family?: boolean }).Family === true;
}

/**
 * #sec-generics: within a generic class's BODY -
 * its instance and static members, not its heritage or its own parameter list
 * - the class's bare name in a TYPE position denotes the class over its own
 * parameters, as C++'s injected-class-name and Swift's bare name inside a
 * generic type do: `begin(): PacketWriter { return this; }`. Value positions
 * keep their JavaScript meaning. A nearer declaration's type parameter of the
 * same name shadows it. *undefined* for any other node.
 */
export function InjectedClassOf(node: unknown): { classNode: object, name: string, params: readonly string[] } | undefined {
  const n = node as { type?: string, TypeArguments?: unknown, TypeName?: { MemberNames?: readonly unknown[], IdentifierReference?: { name?: string } }, parent?: object } | null;
  if (n?.type !== 'TypeReference' || n.TypeArguments || (n.TypeName?.MemberNames?.length ?? 0) > 0) return undefined;
  const name = n.TypeName?.IdentifierReference?.name;
  if (!name) return undefined;
  const visited = new Set<unknown>([node]);
  for (let p = n.parent as { type?: string, parent?: object, TypeParameters?: { ListKind?: string, TypeParameterList?: readonly { BindingIdentifier: { name: string } }[] } | null, BindingIdentifier?: { name?: string }, ClassTail?: { ClassHeritage?: unknown, ClassBody?: unknown } } | undefined;
    p; p = p.parent as typeof p) {
    const own = p.TypeParameters?.TypeParameterList?.map((tp) => tp.BindingIdentifier.name) ?? [];
    if ((p.type === 'ClassDeclaration' || p.type === 'ClassExpression') && p.BindingIdentifier?.name === name) {
      const fromOutside = visited.has(p.TypeParameters) || visited.has(p.ClassTail?.ClassHeritage);
      if (fromOutside || own.length === 0 || p.TypeParameters?.ListKind !== 'parameters') return undefined;
      return { classNode: p, name, params: own };
    }
    if (own.includes(name)) return undefined;
    visited.add(p);
  }
  return undefined;
}

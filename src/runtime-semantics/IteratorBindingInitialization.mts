import { BindingStepValue, SkipBindingElement, FinishContractPosition, FinishContractIterator, type ContractIteratorPosition, type ContractIteratorPrefix } from '../abstract-ops/contract-iterator.mts';
import { ObjectValue } from '../value.mts';
import { RetainArgumentResult, CopyArgumentResults, RetainParameterConstruction,
  BeginConstructionSelections, EndConstructionSelections, CompleteConstructionSelections,
  ConstructionSelectionsOf, RetainPropertyResult } from '../type-system/result-dependencies.mts';
import { EnforceInferredBinding } from '../type-system/inferred-binding.mts';
import { Value, ReferenceValue, ReferenceRunValue } from '../value.mts';
import type { ReferenceRecord } from '../value.mts';
import { DecayReferenceValue, withReferenceRunInitializationEvaluator } from '../abstract-ops/reference-operations.mts';
import {
  EnsureCompletion,
  NormalCompletion,
  Q, X,
} from '../completion.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import {
  StringValue,
  IsAnonymousFunctionDefinition,
  HasInitializer,
} from '../static-semantics/all.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { __ts_cast__ } from '../utils/language.mts';
import { CreateRefBinding, DeclarativeEnvironmentRecord } from '../execution-context/Environment.mts';
import { EnforceAnnotation, IsOfTypeNode, CheckedConvertValue, RetainContractPattern, RetainContractRest } from '../abstract-ops/runtime-types.mts';
import { CreateListIteratorRecord } from '../abstract-ops/iterator-operations.mts';
import { TypeNodeToTypeRecord, RuntimeTypeOf, pushContextualType, popContextualType } from '../type-system/runtime.mts';
import { SameType } from '../type-system/relations.mts';
import { displayType } from '../type-system/records.mts';
import { AssignRuntimeArguments, DeclaredReferenceLocationType } from '../abstract-ops/argument-distribution.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { recordDeclaredType } from './LexicalDeclaration.mts';
import { NamedEvaluation, BindingInitialization } from './all.mts';
import { EvaluateResultValue, RetainBindingResult, ValueAggregateOf,
} from '#self';
import {
  Assert,
  GetValue,
  InitializeReferencedBinding,
  CopyValueClassInstance,
  PutValue,
  ResolveBinding,
  ArrayCreate,
  CreateDataPropertyOrThrow,
  ToString,
  F,
  type IteratorRecord,

  IteratorStepValue,
  UndefinedValue, EnvironmentRecord, type FunctionDeclaration,
  Throw,
} from '#self';

/** https://tc39.es/ecma262/#sec-function-definitions-runtime-semantics-iteratorbindinginitialization */
// FormalParameters :
//   [empty]
//   FormalParameterList `,` FunctionRestParameter
export function* IteratorBindingInitialization_FormalParameters(FormalParameters: ParseNode.FormalParameters, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue, namedCounts?: readonly number[]) {
  if (FormalParameters.length === 0) {
    // 1. Return NormalCompletion(empty).
    return NormalCompletion(undefined);
  }

  // proposal-runtime-types: a rest away from
  // the end, or more than one, has no meaning to the streaming walk below: it
  // binds each parameter in turn from the argument iterator, and a rest that is
  // not last would take one argument like any other parameter. Which run each
  // rest receives is SequenceAssignment's answer, and reaching it needs the
  // arguments in hand rather than an iterator, so that path materializes them.
  //
  // The base language's shape - at most one rest, and last - takes the walk
  // unchanged and never reaches the assignment. That is deliberate: this is the
  // hottest path in the engine, and it is the one place in this feature where a
  // mistake MISBINDS a program rather than rejecting it.
  const restCount = FormalParameters.filter((p) => p.type === 'BindingRestElement').length;
  const restIsLast = FormalParameters[FormalParameters.length - 1].type === 'BindingRestElement';
  if (namedCounts || restCount > 1 || (restCount === 1 && !restIsLast)) {
    return yield* IteratorBindingInitialization_AssignedParameters(FormalParameters, iteratorRecord, environment, namedCounts);
  }

  for (const FormalParameter of FormalParameters.slice(0, -1)) {
    Q(yield* IteratorBindingInitialization_FormalParameter(FormalParameter, iteratorRecord, environment));
  }

  const last = FormalParameters[FormalParameters.length - 1];
  if (last.type === 'BindingRestElement') {
    return yield* IteratorBindingInitialization_FunctionRestParameter(last, iteratorRecord, environment);
  }
  return yield* IteratorBindingInitialization_FormalParameter(last, iteratorRecord, environment);
}

/**
 * Bind a parameter list whose rests are not simply trailing.
 *
 * The arguments are drained from the iterator, assigned to the parameters by
 * SequenceAssignment over their RUN-TIME types, and each parameter is then bound
 * from a fresh iterator over the run it received. Binding through the ordinary
 * per-parameter operations is what keeps defaults, destructuring patterns, `ref`
 * borrowing, and the annotation checks working exactly as they do elsewhere.
 *
 * The predicate is the run-time type test rather than the checker's static one,
 * which is what a call arriving through `any`, `apply`, or a spread of unknown
 * length needs; for a call the checker has already accepted, the two agree.
 */
function* IteratorBindingInitialization_AssignedParameters(FormalParameters: ParseNode.FormalParameters, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue, namedCounts?: readonly number[]) {
  const args: Value[] = [];
  while (iteratorRecord.Done === Value.false) {
    const result = EnsureCompletion(yield* IteratorStepValue(iteratorRecord));
    if (result.Type !== 'normal') return result;
    const next = result.Value;
    if (next === 'done') {
      break;
    }
    args.push(next);
    RetainArgumentResult(args, args.length - 1, result);
  }
  // Resolve parameter contracts once, then distribute without replacing a
  // borrow by its value. Binding below still enforces the selected contract.
  const parameters = [];
  for (const p of namedCounts ? [] : FormalParameters) {
    const declaration = p as { TypeAnnotation?: ParseNode.TypeAnnotation | null, Ref?: boolean, Optional?: boolean };
    let type: TypeRecord = { Kind: 'any' };
    if (declaration.TypeAnnotation) {
      const resolved = EnsureCompletion(yield* TypeNodeToTypeRecord(declaration.TypeAnnotation.Type));
      // Preserve the existing unresolved-annotation fallback; binding performs
      // the required annotation check under the callee's actual environment.
      if (resolved.Type === 'normal') type = resolved.Value;
    }
    parameters.push({ Name: '', Type: type, Ref: declaration.Ref === true,
      Rest: p.type === 'BindingRestElement',
      Optional: declaration.Optional === true || HasInitializer(p as ParseNode.FormalParameter) });
  }
  // A named selection already fixed the groups. Repartitioning would unpin
  // its names; ordinary per-parameter binding below still checks live storage.
  const counts = namedCounts ? namedCounts : Q(yield* AssignRuntimeArguments(parameters, args));
  if (counts === null) {
    return Throw.TypeError('no assignment of the arguments satisfies the parameter list');
  }
  let at = 0;
  for (let k = 0; k < FormalParameters.length; k += 1) {
    const run = CopyArgumentResults(args, args.slice(at, at + counts[k]),
      Array.from({ length: counts[k] }, (_, index) => at + index));
    at += counts[k];
    const runIterator = CreateListIteratorRecord(run);
    const p = FormalParameters[k];
    if (p.type === 'BindingRestElement') {
      Q(yield* IteratorBindingInitialization_FunctionRestParameter(p, runIterator, environment));
    } else {
      Q(yield* IteratorBindingInitialization_FormalParameter(p, runIterator, environment));
    }
  }
  return NormalCompletion(undefined);
}

// FormalParameter : BindingElement
function IteratorBindingInitialization_FormalParameter(BindingElement: ParseNode.FormalParametersElement, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue) {
  // TODO
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return IteratorBindingInitialization_BindingElement(BindingElement as any, iteratorRecord, environment);
}

// FunctionRestParameter : BindingRestElement
function IteratorBindingInitialization_FunctionRestParameter(FunctionRestParameter: ParseNode.FunctionRestParameter, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue) {
  return IteratorBindingInitialization_BindingRestElement(FunctionRestParameter, iteratorRecord, environment);
}

// BindingElement :
//   SingleNameBinding
//   BindingPattern
function IteratorBindingInitialization_BindingElement(BindingElement: ParseNode.BindingElement, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue, position?: ContractIteratorPosition) {
  if ('BindingPattern' in BindingElement) {
    return IteratorBindingInitialization_BindingPattern(BindingElement, iteratorRecord, environment, position);
  }
  return IteratorBindingInitialization_SingleNameBinding(BindingElement, iteratorRecord, environment, position);
}

/**
 * Whether _node_ is an element of a destructuring PATTERN rather than a plain
 * formal parameter or a plain declaration, both of which have their own
 * boundary elsewhere.
 */
function isPatternElement(node: ParseNode): boolean {
  let up = (node as { parent?: ParseNode }).parent;
  for (let i = 0; up && i < 4; i += 1) {
    if (up.type === 'ArrayBindingPattern' || up.type === 'ObjectBindingPattern') {
      return true;
    }
    // A formal parameter list is not a ParseNode of its own - the parameters
    // hang off the function node - so the boundary is the function itself.
    const stopAt: readonly string[] = ['LexicalBinding', 'VariableDeclaration', 'FunctionDeclaration',
      'FunctionExpression', 'ArrowFunction', 'MethodDefinition', 'AsyncArrowFunction'];
    if (stopAt.includes(up.type)) {
      return false;
    }
    up = (up as { parent?: ParseNode }).parent;
  }
  return false;
}

// SingleNameBinding : BindingIdentifier Initializer?

/** Whether an annotation names a window type, `Span` or `ReadonlySpan`. An annotation that does not resolve here is not one. */
function* annotationIsWindow(annotation: ParseNode.TypeAnnotation): PlainEvaluator<boolean> {
  const resolved = EnsureCompletion(yield* TypeNodeToTypeRecord(annotation.Type));
  if (resolved.Type !== 'normal') {
    return false;
  }
  const record = resolved.Value as { Kind?: string, LibraryName?: string };
  return record.Kind === 'nominal' && (record.LibraryName === 'Span' || record.LibraryName === 'ReadonlySpan');
}

function* IteratorBindingInitialization_SingleNameBinding(node: ParseNode.SingleNameBinding, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue, position?: ContractIteratorPosition): PlainEvaluator {
  const { BindingIdentifier, Initializer } = node;
  // 1. Let bindingId be StringValue of BindingIdentifier.
  const bindingId = StringValue(BindingIdentifier);
  // 2. Let lhs be ? ResolveBinding(bindingId, environment).
  const lhs = Q(yield* ResolveBinding(bindingId, environment, BindingIdentifier.strict));
  let v: Value = Value.undefined;
  let valueResult: object = NormalCompletion(v);
  // 3. If iteratorRecord.[[Done]] is false, then
  if (iteratorRecord.Done === Value.false) {
    // a. Let next be ? IteratorStepValue(iteratorRecord).
    const nextResult = EnsureCompletion(yield* BindingStepValue(iteratorRecord, position));
    if (nextResult.Type !== 'normal') return nextResult;
    const next = nextResult.Value;
    // d. If next is not DONE,
    if (next !== 'done') {
      v = next;
      valueResult = nextResult;
    }
  }
  const usedDefault = !!Initializer && v === Value.undefined;
  // 5. If Initializer is present and v is undefined, then
  if (Initializer && v === Value.undefined) {
    let context: TypeRecord | null = null;
    if (node.TypeAnnotation) {
      const resolved = EnsureCompletion(yield* TypeNodeToTypeRecord(node.TypeAnnotation.Type));
      if (resolved.Type === 'normal') context = resolved.Value;
    }
    pushContextualType(context, Initializer);
    try {
      if (IsAnonymousFunctionDefinition(Initializer)) {
        const named = EnsureCompletion(yield* NamedEvaluation(Initializer as FunctionDeclaration, bindingId));
        if (named.Type !== 'normal') return named;
        v = named.Value;
        valueResult = named;
      } else {
        const defaultResult = EnsureCompletion(yield* EvaluateResultValue(Initializer));
        if (defaultResult.Type !== 'normal') return defaultResult;
        v = defaultResult.Value;
        valueResult = defaultResult;
      }
    } finally {
      popContextualType();
    }
  }
  // proposal-runtime-types (references extension): a `ref` parameter binds an
  // alias to the caller's storage location, so a read in the callee reads the
  // referent and a write writes through. It requires a `ref` argument, since a
  // plain value has no location to borrow. An annotation on a ref parameter is
  // checked against the referent without conversion; a borrow never rewrites
  // the storage it aliases.
  if (node.Ref === true) {
    if (!(v instanceof ReferenceValue)) {
      return Throw.TypeError('parameter $1 requires a ref argument', bindingId);
    }
    if (node.TypeAnnotation) {
      const referent = Q(yield* GetValue(v.Location));
      const expected = Q(yield* TypeNodeToTypeRecord(node.TypeAnnotation.Type));
      // The formal borrows the declared location, not the narrower value
      // currently stored there. Share the alias/property/tuple lookup used by
      // reference distribution; it performs no additional observable read.
      const declared = DeclaredReferenceLocationType(v.Location);
      if (declared && declared.Kind !== 'any' && expected.Kind !== 'any'
          && !SameType(declared, expected)) {
        return Throw.TypeError('the location bound by ref to $1 must have the same storage type', bindingId);
      }
      // Preserve the existing metadata-specific dynamic-boundary rule. An
      // unknown location's current value is not a general invariant contract.
      const locationType = declared ?? RuntimeTypeOf(referent);
      if ((expected.Kind === 'parameterized' || locationType.Kind === 'parameterized')
          && !SameType(locationType, expected)) {
        return Throw.TypeError('the location bound by ref to $1 must have the same metadata type', bindingId);
      }
      const ok = Q(yield* IsOfTypeNode(referent, node.TypeAnnotation.Type));
      if (!ok) {
        return Throw.TypeError('the argument bound by ref to $1 does not satisfy its type annotation', bindingId);
      }
    }
    if (!(lhs.Base instanceof DeclarativeEnvironmentRecord)) {
      return Throw.TypeError('parameter $1 cannot be bound by ref here', bindingId);
    }
    CreateRefBinding(lhs.Base, bindingId, v.Location, true);
    return NormalCompletion(undefined);
  }
  // proposal-runtime-types (references extension): a reference value reaching a
  // parameter that is not declared `ref` decays to the referent's value.
  //
  // A parameter ANNOTATED with a reference type, `function move(p: ref
  // Particle)`, is not such a parameter: its declared type says it takes a
  // borrow, so the borrow is what it receives. This is the form soa.md relies
  // on for storage independence - "a system written against one storage works
  // against the other" - where the same `ref Particle` parameter is passed a
  // borrow of an `SoA` element by one caller and of a `[].<T>` element by
  // another, and neither call site says which layout produced it.
  const annotatedRef = node.TypeAnnotation?.Type?.type === 'ReferenceType';
  if (v instanceof ReferenceRunValue) {
    // The second-class rule: a ref rest passed WHOLE to a parameter that is
    // not a ref rest is the escape a reference never survives.
    return Throw.TypeError('$1', Value('a ref rest binds no array: forward it with `...`, or index it with a constant'));
  }
  if (v instanceof ReferenceValue && !annotatedRef) {
    if (!usedDefault && position?.input !== undefined) {
      v = position.input;
    } else {
      v = Q(yield* DecayReferenceValue(v));
    }
  }
  // proposal-runtime-types #table-check-sites: a binding with a |TypeAnnotation|
  // is a boundary, and an element of a PATTERN is no exception. The design
  // writes `let [a: uint8, b: uint8] = [1, 2]` and
  // `function f([a: uint8])`, and the annotation was read here only to decide
  // whether a reference decays - so the element bound unchecked and
  // unconverted: `let [a: uint8] = [300]` bound 300 and `["s"]` bound a string,
  // where the same annotation on a plain binding refuses both.
  //
  // Only an element INSIDE a pattern. A plain formal parameter reaches this
  // operation too, and its type is enforced by EnforceParameterTypes with the
  // call's type-parameter bindings in hand; enforcing it here as well refused
  // `function g<T extends []>(v: T)` for every argument, because `T` is unbound
  // at this point. The pattern element is the case with no other boundary.
  if (node.TypeAnnotation && !annotatedRef && isPatternElement(node)) {
    v = Q(yield* EnforceAnnotation(node.TypeAnnotation, v, valueResult));
  }
  const inferred = Q(yield* EnforceInferredBinding(node, X(v), usedDefault ? Initializer : undefined, valueResult));
  v = inferred.value;
  // 6. If environment is undefined, return ? PutValue(lhs, v).
  if (environment === Value.undefined) {
    return Q(yield* PutValue(lhs, v));
  }
  // #sec-value-type-copying, as at a keyed binding: an array pattern and a
  // PARAMETER LIST both bind a name to a value taken from an iterator or from a
  // default, and a read into a binding is a copy position. `const [_q_] = _arr_`
  // and `function f(p: P = _a_)` copy for the reason `const _b_ = _a_` does.
  // 7. Return InitializeReferencedBinding(lhs, v).
  // A parameter that is a WINDOW is the exception, and the reason a window
  // exists: `Span.<T>` and `ReadonlySpan.<T>` name a run of elements in storage
  // the callee does not own (#sec-span-type), so the coercion that follows is
  // over the caller's array. Copying first would hand the callee a window onto
  // a copy, and every store through it would be lost.
  let bound = X(v);
  if (!(node.TypeAnnotation && ValueAggregateOf(bound) !== undefined && (yield* annotationIsWindow(node.TypeAnnotation)))) {
    bound = Q(yield* CopyValueClassInstance(bound));
  }
  const initialized = Q(yield* InitializeReferencedBinding(lhs, bound));
  if (inferred.type) recordDeclaredType(lhs, inferred.type);
  if (node.TypeAnnotation || inferred.type) RetainBindingResult(lhs, valueResult);
  if (!isPatternElement(node)) RetainParameterConstruction(lhs, valueResult);
  return initialized;
}

// BindingRestElement :
//   `...` BindingIdentifier
//   `...` BindingPattern
function* IteratorBindingInitialization_BindingRestElement(restNode: ParseNode.BindingRestElement, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue, prefix?: ContractIteratorPrefix) {
  const { BindingIdentifier, BindingPattern, TypeAnnotation } = restNode;
  // 1. Let lhs be ? ResolveBinding(StringValue of BindingIdentifier, environment).
  const lhs = BindingIdentifier ? Q(yield* ResolveBinding(StringValue(BindingIdentifier), environment, BindingIdentifier.strict)) : undefined;
  // proposal-runtime-types #sec-function-types: `ref ...refs` - the
  // modifier distributes over the run, so each argument the rest collects
  // must be a ref argument, and the rest binds NO ARRAY: it binds the run of
  // their locations, which the reference operations read and write through.
  if (BindingIdentifier && lhs && (restNode as { Ref?: boolean }).Ref === true) {
    const locations: ReferenceRecord[] = [];
    const borrowed: ReferenceValue[] = [];
    while (true) {
      const position = prefix?.currentPosition();
      const next = Q(yield* BindingStepValue(iteratorRecord, position));
      if (next === 'done') {
        break;
      }
      if (!(next instanceof ReferenceValue)) {
        return Throw.TypeError('parameter $1 requires a ref argument', StringValue(BindingIdentifier));
      }
      locations.push(next.Location);
      borrowed.push(next);
      if (prefix) prefix.next++;
      if (position) Q(yield* FinishContractPosition(position));
    }
    // A trailing ref rest reaches this boundary without prior distribution.
    // Check its complete sequence before publishing the run, and read again
    // here even if an earlier partition succeeded: defaults can invalidate it.
    const type = TypeAnnotation ? Q(yield* TypeNodeToTypeRecord(TypeAnnotation.Type)) : { Kind: 'any' } as const;
    const counts = Q(yield* AssignRuntimeArguments([{ Name: '', Type: type, Ref: true, Rest: true, Optional: false }], borrowed));
    if (counts === null) return Throw.TypeError('the arguments bound by ref to $1 do not satisfy its collected type annotation', StringValue(BindingIdentifier));
    RetainContractRest(environment, restNode, borrowed, borrowed.length);
    const run = new ReferenceRunValue(locations);
    // The rest's OWN binding is the one place the run is stored.
    const initialized = yield* withReferenceRunInitializationEvaluator(function* () {
      return yield* InitializeReferencedBinding(lhs, run);
    });
    return initialized;
  }
  // #sec-type-annotations: "A rest element's annotation is the type of what it
  // COLLECTS", so each argument the rest takes is checked against that type's
  // ELEMENT type, the run-time half. This function did not read its
  // annotation at all - the parameter was not even destructured - so a rest was
  // the ONE position in the language whose declared type the run time ignored.
  let restDeclared: TypeRecord | undefined;
  if (TypeAnnotation) {
    const resolvedRest = EnsureCompletion(yield* TypeNodeToTypeRecord(TypeAnnotation.Type));
    if (resolvedRest.Type !== 'throw' && resolvedRest.Value) {
      restDeclared = resolvedRest.Value as TypeRecord;
    }
  }
  // 2. Let A be ! ArrayCreate(0).
  const array = X(ArrayCreate(0));
  BeginConstructionSelections(array);
  try {
    // 3. Let n be 0.
    let n = 0;
    // 4. Repeat,
    while (true) {
      const position = prefix?.currentPosition();
      let next: 'done' | Value = 'done';
      let nextResult;
      // a. If iteratorRecord.[[Done]] is false, then
      if (iteratorRecord.Done === Value.false) {
        // i. Let next be ? IteratorStepValue(iteratorRecord).
        nextResult = EnsureCompletion(yield* BindingStepValue(iteratorRecord, position));
        if (nextResult.Type !== 'normal') return nextResult;
        next = nextResult.Value;
      }
      if (next === 'done') {
        // #sec-type-annotations: "Where the annotation states an EXTENT -
        // `[2].<uint8>`, or `[N].<uint8>` for a value parameter N - the extent is
        // part of the type and the call must supply that many arguments".
        //
        // Checked once the rest has collected everything, since `n` is the count
        // it received. A DYNAMIC extent admits any number and is the common case;
        // a fixed extent, or a tuple with no rest of its own, fixes it - less any
        // TRAILING DEFAULTS, which is the length range and is why the minimum
        // and the maximum are computed apart.
        //
        // This is the half that makes the static
        // check compatible: that check refuses these calls, and until now the run
        // time accepted them, so the checker was refusing programs that worked.
        if (restDeclared !== undefined) {
          let least: number | null = null;
          let most: number | null = null;
          if (restDeclared.Kind === 'array' && typeof restDeclared.Extent === 'number') {
            least = restDeclared.Extent;
            most = restDeclared.Extent;
          } else if (restDeclared.Kind === 'tuple' && !restDeclared.Elements.some((e) => e.Rest)) {
            most = restDeclared.Elements.length;
            least = most;
            // `Initial`, not `DeclaredDefault`. This resolution EVALUATES the
            // initializer, so a defaulted position carries its VALUE here;
            // `DeclaredDefault` is the checker's flag, set where the resolution
            // is synchronous and the value cannot be evaluated. Reading
            // the checker's field on this path found nothing and refused
            // `...a: [uint8, string = "d"]` given one argument - a program the
            // clause's own length range admits.
            while (least > 0
              && (restDeclared.Elements[least - 1]!.Initial !== 'none'
                || restDeclared.Elements[least - 1]!.DeclaredDefault === true)) {
              least -= 1;
            }
          }
          if (least !== null && most !== null && (n < least || n > most)) {
            return Throw.TypeError(
              '$1 is not assignable to $2',
              array,
              Value(displayType(restDeclared)),
            );
          }
        }
        // i. If environment is undefined, return ? PutValue(lhs, A).
        // Convert the collected type once, preserving tuple positions and
        // installing the array's storage contract as well as its element type.
        let collected: Value = array;
        const result = CompleteConstructionSelections(array, NormalCompletion(array));
        if (restDeclared) {
          collected = Q(yield* CheckedConvertValue(array, restDeclared, undefined, ConstructionSelectionsOf(result)));
        }
        RetainContractRest(environment, restNode, collected instanceof ObjectValue ? collected : array, n);
        if (BindingPattern) {
          RetainContractPattern(environment, restNode, collected);
          return yield* BindingInitialization(BindingPattern, collected, environment);
        }
        Assert(lhs !== undefined);
        const inferred = Q(yield* EnforceInferredBinding(restNode, collected, undefined, restDeclared ? undefined : result));
        collected = inferred.value;
        if (environment === Value.undefined) {
          return Q(yield* PutValue(lhs, collected));
        }
        const initialized = Q(yield* InitializeReferencedBinding(lhs, collected));
        if (inferred.type) {
          recordDeclaredType(lhs, inferred.type);
          if (!restDeclared) RetainBindingResult(lhs, result);
        }
        return initialized;
      }
      // f. Perform ! CreateDataPropertyOrThrow(A, ! ToString(𝔽(n)), next).
      // proposal-runtime-types (references extension): a rest parameter is an
      // array, a store a reference cannot survive, so a ref argument gathered
      // by a rest decays to its referent's value as it is collected.
      let value = position?.input;
      if (value === undefined) value = Q(yield* DecayReferenceValue(next));
      const key = X(ToString(F(n)));
      X(CreateDataPropertyOrThrow(array, key, value));
      // Only this invocation's unchanged argument occurrence can contribute a
      // choice. Decaying a reference does not turn a stored value into a creation.
      if (nextResult && value === next) RetainPropertyResult(array, key, nextResult);
      // g. Set n to n + 1.
      n += 1;
      if (prefix) prefix.next++;
      if (position) Q(yield* FinishContractPosition(position));
    }
  } finally {
    EndConstructionSelections(array);
  }
}

function* IteratorBindingInitialization_BindingPattern(node: ParseNode.BindingElement, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue, position?: ContractIteratorPosition) {
  const { BindingPattern, Initializer, TypeAnnotation } = node;
  let v: Value = Value.undefined;
  let source: object | undefined;
  // 1. If iteratorRecord.[[Done]] is false, then
  if (iteratorRecord.Done === Value.false) {
    // a. Let next be ? IteratorStepValue(iteratorRecord).
    const step = EnsureCompletion(yield* BindingStepValue(iteratorRecord, position));
    if (step.Type !== 'normal') return step;
    const next = step.Value;
    if (next !== 'done') {
      // proposal-runtime-types (references extension): a parameter that is a
      // destructuring pattern consumes its argument as a value, so a ref
      // argument decays to the referent before the pattern takes it apart.
      if (position?.input !== undefined) {
        v = position.input;
      } else {
        v = Q(yield* DecayReferenceValue(next));
      }
      if (v === next) source = step;
    }
  }
  // 3. If Initializer is present and v is undefined, then
  if (Initializer && v instanceof UndefinedValue) {
    const selected = EnsureCompletion(yield* EvaluateResultValue(Initializer));
    if (selected.Type !== 'normal') return selected;
    v = selected.Value;
    source = selected;
  }
  // 4. Return the result of performing BindingInitialization of BindingPattern with v and environment as the arguments.
  // OUTSTANDING item H. The annotation on a DESTRUCTURED binding types the value
  // BEING destructured, so it is enforced here - before the pattern takes names
  // out of it - rather than on the names, which have their own types from the
  // annotated type's members.
  //
  // Parsing it without enforcing would be the failure the `where` work already
  // met: "parsing the clause without checking it would let it be written and
  // silently ignored, which is worse than the Syntax Error it replaced."
  if (TypeAnnotation) {
    v = Q(yield* EnforceAnnotation(TypeAnnotation, X(v), source));
  }
  RetainContractPattern(environment, node, X(v));
  return yield* BindingInitialization(BindingPattern, X(v), environment, source, position);
}

function* IteratorDestructuringAssignmentEvaluation(node: ParseNode.Elision, iteratorRecord: IteratorRecord, position?: ContractIteratorPosition): PlainEvaluator {
  Assert(node.type === 'Elision');
  // 1. If iteratorRecord.[[Done]] is false, then
  if (iteratorRecord.Done === Value.false) {
    // a. Perform ? IteratorStep(iteratorRecord).
    Q(yield* SkipBindingElement(iteratorRecord, position));
  }
  // 2. Return NormalCompletion(empty).
  return NormalCompletion(undefined);
}

export function* IteratorBindingInitialization_ArrayBindingPattern({ BindingElementList, BindingRestElement }: ParseNode.ArrayBindingPattern, iteratorRecord: IteratorRecord, environment: EnvironmentRecord | UndefinedValue, prefix?: ContractIteratorPrefix): PlainEvaluator {
  for (const BindingElement of BindingElementList) {
    const position = prefix?.takePosition();
    if (BindingElement.type === 'Elision') {
      Q(yield* IteratorDestructuringAssignmentEvaluation(BindingElement, iteratorRecord, position));
    } else {
      // TODO
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Q(yield* IteratorBindingInitialization_BindingElement(BindingElement as any, iteratorRecord, environment, position));
    }
    if (position) Q(yield* FinishContractPosition(position));
  }

  const result = BindingRestElement
    ? EnsureCompletion(yield* IteratorBindingInitialization_BindingRestElement(BindingRestElement, iteratorRecord, environment, prefix))
    : NormalCompletion(undefined);
  if (result.Type === 'normal' && prefix) Q(yield* FinishContractIterator(iteratorRecord, prefix));
  return result;
}

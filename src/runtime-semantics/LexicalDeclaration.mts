import { memoDecorator } from '../reactivity/module.mts';
import { Memo } from '../reactivity/memo.mts';
import { EnforceAnnotation } from '../abstract-ops/all.mts';
import { StampReflectionContext } from '../type-system/reflection-contexts.mts';
import { EnsureCompletion } from '../completion.mts';
import type { ValueEvaluator } from '../evaluator.mts';
import { Evaluate, type PlainEvaluator } from '../evaluator.mts';
import {
  NormalCompletion, Q, X,
} from '../completion.mts';
import { Value } from '../value.mts';
import { IsAnonymousFunctionDefinition, StringValue, type FunctionDeclaration } from '../static-semantics/all.mts';
import { OutOfRange } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { GetTypeObject, NoDefaultValueError } from '../type-system/intern.mts';
import { TypeNodeToTypeRecord, DefaultValueOf } from '../type-system/runtime.mts';
import {
  CreateRefBinding, RefBindingHolder, EnvironmentRecord, DeclarativeEnvironmentRecord,
} from '../execution-context/Environment.mts';
import { IsOfTypeNode } from '../abstract-ops/runtime-types.mts';
import { CounterTypeOf, EnforceInferredBinding } from '../type-system/inferred-binding.mts';
import { InferredConstTypeOf, ImmutableCallableTypeOf, StringConstantEvidenceOf } from '../type-system/check.mts';
import { IsCallableStorage, PublishConstantEvidence, RetainFixedInteger } from '../type-system/published-constants.mts';
import { AddDisposableResource, type DisposableResourceKind } from '../abstract-ops/disposable-operations.mts';
import { pushContextualType, popContextualType } from '../type-system/runtime.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { ApplyDecorators } from './ClassDefinitionEvaluation.mts';
import { NamedEvaluation, BindingInitialization } from './all.mts';
import { RequireBorrowableReference, SoAElementLocationFor } from './RefExpression.mts';
import { InitializerTokensOf } from './ClassDefinitionEvaluation.mts';
import {
  surroundingAgent,
  Assert,
  GetValue,
  InitializeReferencedBinding, PutValue,
  CopyValueClassInstance,
  ResolveBinding,
  LookupTypeDefault,
  ReferenceRecord,
  Throw,
  OrdinaryObjectCreate,
  CreateDataProperty,
  GetResultValue, EvaluateResultValue, RetainBindingResult, RetainSymbolBinding, RetainClassExpressionBinding,
} from '#self';

/**
 * #sec-typed-resource-management: the value of a `using` or `await using` binding is acquired after it has crossed
 * the boundary of the binding's type, and before the binding holds it.
 */
function* AcquireResource(lhs: ReferenceRecord, value: Value, kind: 'normal' | DisposableResourceKind): PlainEvaluator {
  if (kind === 'normal') return undefined;
  Assert(lhs.Base instanceof DeclarativeEnvironmentRecord);
  Q(yield* AddDisposableResource(lhs.Base.DisposableResourceStack, value, kind));
  return undefined;
}

/** Initialize an explicitly inferred binding and retain its type for later stores. */
export function* EvaluateTypedInitializer(node: ParseNode.LexicalBinding | ParseNode.VariableDeclaration,
  identifier: ParseNode.BindingIdentifier, initializer: ParseNode.TypedInitializer, kind: 'normal' | DisposableResourceKind = 'normal'): PlainEvaluator {
  const lhs = Q(yield* ResolveBinding(StringValue(identifier), undefined, identifier.strict));
  const expression = initializer.AssignmentExpression;
  const rhs = EnsureCompletion(yield* EvaluateResultValue(expression));
  if (rhs.Type !== 'normal') return rhs;
  const { value, type } = Q(yield* EnforceInferredBinding(node, rhs.Value, expression, rhs));
  if (node.type === 'VariableDeclaration') {
    Q(yield* PutValue(lhs, value));
  } else {
    Q(yield* AcquireResource(lhs, value, kind));
    Q(yield* InitializeReferencedBinding(lhs, value));
  }
  if (type) {
    recordDeclaredType(lhs, type);
    RetainBindingResult(lhs, rhs);
    if (IsCallableStorage(type) && node.parent?.type === 'LexicalDeclaration' && node.parent.LetOrConst === 'const'
      && lhs.Base instanceof EnvironmentRecord) {
      PublishConstantEvidence(lhs.Base, StringValue(identifier), undefined, type);
    }
  }
  return NormalCompletion(undefined);
}

// Keep contextual evaluation and ordinary annotation/inference admission
// identical at eager initialization and at every demand.
function* evaluateInitialValue(node: ParseNode.LexicalBinding) {
  const { BindingIdentifier, TypeAnnotation } = node;
  const Initializer = node.Initializer!;
  const bindingId = StringValue(BindingIdentifier!);
  let value: Value;
  let valueResult;
  let source: ReferenceRecord | undefined;
  // 3. If IsAnonymousFunctionDefinition(Initializer) is true, then
  if (IsAnonymousFunctionDefinition(Initializer)) {
    // a. Let value be NamedEvaluation of Initializer with argument bindingId.
    // Naming a literal does not remove its position's contextual signature.
    // In particular, its created value must adopt the generic list before
    // the binding boundary tests that signature.
    let contextual: TypeRecord | null = null;
    if (TypeAnnotation) {
      contextual = Q(yield* TypeNodeToTypeRecord(TypeAnnotation.Type));
    }
    pushContextualType(contextual, Initializer);
    try {
      valueResult = EnsureCompletion(yield* NamedEvaluation(Initializer as FunctionDeclaration, bindingId));
      if (valueResult.Type !== 'normal') return valueResult;
      value = valueResult.Value;
    } finally {
      popContextualType();
    }
  } else { // 4. Else,
    // proposal-runtime-types #sec-overloading-on-return-type: "the contextual
    // type of a call is the type its position requires". An annotated binding
    // is such a position, and the type has to be in scope WHILE the
    // initializer runs - the conversion that follows sees only the result, by
    // which point an overload has been chosen and possibly the wrong one has
    // run. Popped in a finally, so an abrupt initializer does not leave the
    // stack standing for the next evaluation.
    let contextual: TypeRecord | null = null;
    if (TypeAnnotation) {
      // An annotation that does not resolve is reported HERE, with its own
      // error.
      //
      // `TypeNodeToTypeRecord` returns a COMPLETION, and this took `.Value`
      // from it unconditionally - which on a throw completion is the ERROR
      // OBJECT. The comment that stood here said "a failure here simply leaves
      // the call uncontextualized"; it did not. It pushed a `ReferenceError` as
      // the contextual type, and `let a: `Nope` = new.()` then reported
      // "undefined is not assignable to undefined", a message naming neither
      // the annotation nor the construct.
      //
      // Propagating rather than nulling, because the annotation naming nothing
      // is the error the programmer has to fix, and it is what every other
      // spelling of this mistake already reports: `let a: `Nope` = 5` and
      // `let a: `Nope` = float32x4(1, 2, 3, 4)` both say `"Nope" is not
      // defined`. The binding boundary below would reach the same error a few
      // steps later; reporting it here only means the readers of the
      // contextual type are never handed a value that is not a type.
      const resolvedContext = EnsureCompletion(yield* TypeNodeToTypeRecord(TypeAnnotation.Type));
      if (resolvedContext.Type !== 'normal') {
        return resolvedContext as never;
      }
      const resolved = (resolvedContext as { Value?: TypeRecord }).Value ?? null;
      // Defence in depth: only a Type Record reaches the stack. A reader that
      // merely CONSULTS the contextual type survives a wrong value by ignoring
      // it, so the two readers that behave today do so by luck rather than by
      // being defended.
      contextual = (resolved && typeof resolved === 'object' && 'Kind' in resolved) ? resolved : null;
    }
    // #sec-static-type-of-an-expression: a literal-initialized counter whose
    // type the checker inferred from its tests builds its literal at that
    // type, as an annotation would, rather than converting a Number.
    if (!TypeAnnotation && !contextual && surroundingAgent.feature('runtime-types')) {
      const counter = CounterTypeOf(node);
      let literal = Initializer as ParseNode | null;
      while (literal?.type === 'ParenthesizedExpression') literal = (literal as unknown as { Expression: ParseNode }).Expression;
      if (counter && (literal?.type === 'NumericLiteral' || literal?.type === 'UnaryExpression')) contextual = counter;
    }
    // Tagged with the initializer: the position is the initializer's, and
    // nothing nested under it inherits it (contextualTypeFor).
    pushContextualType(contextual, Initializer as object);
    let rhs;
    try {
      // a. Let rhs be the result of evaluating Initializer.
      rhs = EnsureCompletion(yield* Evaluate(Initializer));
    } finally {
      popContextualType();
    }
    if (rhs.Type !== 'normal') return rhs;
    if (rhs.Value instanceof ReferenceRecord) source = rhs.Value;
    valueResult = EnsureCompletion(yield* GetResultValue(rhs));
    if (valueResult.Type !== 'normal') return valueResult;
    value = valueResult.Value;
  }
  // proposal-runtime-types: the annotation check at the binding boundary.
  value = Q(yield* EnforceAnnotation(TypeAnnotation, value, valueResult));
  let inferred = InferredConstTypeOf(node);
  if (!TypeAnnotation && inferred) {
    const checked = Q(yield* EnforceInferredBinding(node, value, Initializer, valueResult));
    value = checked.value;
    inferred = checked.type;
  }
  // #sec-value-type-copying: initializing a binding from a value of a value
  // type class COPIES it - and CONSTRUCTION does not, the clause requiring
  // elision for a newly constructed value rather than permitting it.
  //
  // Told apart by the INITIALIZER'S FORM, which is the only thing that
  // distinguishes them here: this branch runs for both `const _a_ = new P()`
  // and `const _b_ = _a_`. A NAME, a field read and an element read each
  // denote an existing value; a `new`, a call and a literal each produce one.
  // The clause names the reads: "a read of a field or an element into any of
  // those positions is one of them".
  if (copiesOnBinding(Initializer)) {
    value = Q(yield* CopyValueClassInstance(value));
  }
  return { value, inferred, valueResult, source };
}

function* demand(node: ParseNode.LexicalBinding): ValueEvaluator {
  const expression = node.TypedInitializer?.AssignmentExpression;
  if (expression) {
    const rhs = EnsureCompletion(yield* EvaluateResultValue(expression));
    if (rhs.Type !== 'normal') return rhs;
    return Q(yield* EnforceInferredBinding(node, rhs.Value, expression, rhs)).value;
  }
  return Q(yield* evaluateInitialValue(node)).value;
}

/** https://tc39.es/ecma262/#sec-let-and-const-declarations-runtime-semantics-evaluation */
//   LexicalBinding :
//     BindingIdentifier
//     BindingIdentifier Initializer
function* Evaluate_LexicalBinding_BindingIdentifier(node: ParseNode.LexicalBinding, kind: 'normal' | DisposableResourceKind): PlainEvaluator {
  const {
    BindingIdentifier, Initializer, TypedInitializer, strict, TypeAnnotation,
  } = node;
  // proposal-runtime-types (references extension): a `ref` lexical binding, the
  // `let ref b = a[0]` / `const ref b = a[0]` form. The initializer denotes a
  // storage location rather than a value, and the binding aliases it: a read
  // dereferences and, for a `let ref`, a write writes through. A `const ref`
  // aliases the same location but is not writable through (a reassignment is the
  // ordinary assignment-to-constant error, while a member write through the
  // referent is allowed). The initializer must denote a location; a plain value
  // has nothing to borrow. An annotation is checked against the referent without
  // conversion, since a borrow never rewrites the storage it aliases.
  if (node.Ref === true) {
    const bindingId = StringValue(BindingIdentifier!);
    const lhs = X(ResolveBinding(bindingId, undefined, strict));
    const location = Q(yield* SoAElementLocationFor(Q(yield* RequireBorrowableReference(Initializer as ParseNode.LeftHandSideExpression))));
    // proposal-runtime-types soa.md: a `const ref p = s[i]` borrows the column
    // set and the index, not the gathered copy. The borrow is a LOCATION like
    // any other (#sec-soa-references), so it goes through the ref binding below
    // rather than binding a handle as an ordinary value - which is what makes
    // `f(ref s[i])` and `const ref p = s[i]` the same borrow.
    if (TypeAnnotation) {
      const referent = Q(yield* GetValue(location));
      const ok = Q(yield* IsOfTypeNode(referent, TypeAnnotation.Type));
      if (!ok) {
        return Throw.TypeError('the value bound by ref to $1 does not satisfy its type annotation', bindingId);
      }
    }
    const holder = lhs.Base instanceof EnvironmentRecord ? RefBindingHolder(lhs.Base, bindingId) : undefined;
    if (holder === undefined) {
      return Throw.TypeError('$1 cannot be bound by ref here', bindingId);
    }
    // The binding was created by BlockDeclarationInstantiation as mutable for a
    // `let` and immutable for a `const`; a `let ref` writes through and rebinds,
    // a `const ref` does neither. CreateRefBinding replaces the placeholder entry
    // in place, so the temporal dead zone up to this declaration is preserved.
    const mutable = holder.bindings.get(bindingId)?.mutable === true;
    CreateRefBinding(holder, bindingId, location, mutable);
    return NormalCompletion(undefined);
  }
  if (TypedInitializer) {
    return yield* EvaluateTypedInitializer(node, BindingIdentifier!, TypedInitializer, kind);
  }
  if (Initializer) {
    // 1. Let bindingId be StringValue of BindingIdentifier.
    const bindingId = StringValue(BindingIdentifier!);
    // 2. Let lhs be ResolveBinding(bindingId).
    const lhs = X(ResolveBinding(bindingId, undefined, strict));
    const { value, inferred, valueResult, source } = Q(yield* evaluateInitialValue(node));
    Q(yield* AcquireResource(lhs, value, kind));
    // 5. Return InitializeReferencedBinding(lhs, value).
    const initialized = Q(yield* InitializeReferencedBinding(lhs, value));
    if (source && node.parent?.type === 'LexicalDeclaration' && node.parent.LetOrConst === 'const') RetainFixedInteger(lhs, source);
    RetainSymbolBinding(lhs, node, value);
    RetainClassExpressionBinding(lhs, Initializer);
    if (TypeAnnotation) {
      recordDeclaredType(lhs, Q(yield* TypeNodeToTypeRecord(TypeAnnotation.Type)));
    } else if (inferred) {
      recordDeclaredType(lhs, inferred);
    }
    if (valueResult && (TypeAnnotation || inferred)) RetainBindingResult(lhs, valueResult);
    if (lhs.Base instanceof EnvironmentRecord) {
      PublishConstantEvidence(lhs.Base, bindingId, StringConstantEvidenceOf(node), ImmutableCallableTypeOf(node));
    }
    return initialized;
  } else {
    // 1. Let lhs be ResolveBinding(StringValue of BindingIdentifier).
    const lhs = yield* ResolveBinding(StringValue(BindingIdentifier!), undefined, strict);
    // proposal-runtime-types #sec-meta-declarations: an annotated binding without an
    // initializer takes the type's registered default.
    let initial: Value = Value.undefined;
    if (TypeAnnotation) {
      const record = Q(yield* TypeNodeToTypeRecord(TypeAnnotation.Type));
      // A registered meta-type default takes precedence (a user type may define
      // its own default); otherwise the type's structural default per
      // #sec-default-values (numeric 0, '', false, and so on).
      let dflt = LookupTypeDefault(GetTypeObject(record));
      if (dflt === undefined) {
        dflt = Q(yield* DefaultValueOf(record));
      }
      if (dflt !== undefined) {
        // The default crosses the same conversion boundary as an initializer.
        initial = Q(yield* EnforceAnnotation(TypeAnnotation, dflt));
      } else if (record.Kind !== 'parameter') {
      // #sec-default-values: "It is a type error to declare a binding or a field
      // with a type _t_ and no initializer when DefaultValueOf(_t_) is ~none~."
      // The engine held *undefined* instead, which is not a value of the type,
      // so the binding's own invariant was broken from the start.
      //
      // Checked HERE rather than in the checking pass, though the clause calls
      // it a type error. A registered meta `default` supplies a default for a
      // type that has no structural one, and those register when a
      // MetaDeclaration EVALUATES - check.mts says so where it defers the
      // unclaimed-key adjudication for the same reason, since a parameterization
      // written above its meta type is legal. A checking-pass test would
      // therefore refuse `type T = uint8 | string; meta T { default = "d"; }
      // let s: T;`, a program that works. Testing after both lookups have failed
      // makes the condition exactly the clause's, at the cost of not reaching a
      // declaration that never executes.
      //
      // A ~parameter~ is exempt: nothing is known about what an application will
      // bind, so a generic's field is checked at its specialization - which this
      // engine does not reach, since a specialized field's type is not
      // substituted at all (a known divergence).
        return NoDefaultValueError(record);
      }
    }
    // 2. Return InitializeReferencedBinding(lhs, undefined).
    const initialized = Q(yield* InitializeReferencedBinding(lhs, initial));
    if (TypeAnnotation) {
      recordDeclaredType(lhs, Q(yield* TypeNodeToTypeRecord(TypeAnnotation.Type)));
    }
    return initialized;
  }
}

/**
 * proposal-runtime-types #sec-typed-bindings: the annotation is "checked
 * against its initializer and against every later assignment", so the declared
 * type is recorded on the binding rather than discarded once the initializer
 * has crossed it. The store consults it, which is what a field, an object
 * member and an array element already do through the type recorded on the
 * object.
 *
 * A `const` records it too. Nothing can assign to one, so it changes no
 * behaviour there - but a binding's type is a property of the binding, and
 * making the record conditional on mutability would be a second rule to keep in
 * step with the first.
 */
export function recordDeclaredType(lhs: unknown, record: unknown): void {
  // ResolveBinding hands back a Reference Record, sometimes still inside a
  // normal completion, so both shapes are unwrapped here rather than at the two
  // call sites.
  const wrapped = lhs as { Value?: unknown, Base?: unknown, ReferencedName?: unknown };
  const reference = (wrapped.Base !== undefined ? wrapped : wrapped.Value) as {
    Base?: unknown, ReferencedName?: unknown,
  } | undefined;
  type BindingHolder = { bindings?: { get(n: unknown): { declaredType?: unknown } | undefined } };
  const resolved = reference?.Base as (BindingHolder & { DeclarativeRecord?: BindingHolder }) | undefined;
  // A `let` at the top level of a script resolves against the GLOBAL record,
  // which is a pair: the lexical declarations live in its inner declarative
  // record, and only the var-scoped names reach its object record. So the
  // binding is looked for there as well as directly - a function-scoped `let`
  // finds it on the first try.
  const binding = resolved?.bindings?.get(reference?.ReferencedName)
    ?? resolved?.DeclarativeRecord?.bindings?.get(reference?.ReferencedName);
  if (binding) {
    binding.declaredType = record;
    return;
  }
  // A TOP-LEVEL `var` has no binding record to carry a type: it is an own
  // PROPERTY of the global object, which is why the lookup above finds nothing.
  // The type has a home all the same - this engine already enforces types on
  // object properties through [[TypedProperties]], which the ordinary `Set` and
  // `DefineOwnProperty` consult - so the property is marked rather than a
  // second mechanism invented. That also closes the same hole by its other
  // spelling, `globalThis.v = 300`, which a binding-side fix would have missed.
  //
  // ONLY WHERE THE PROPERTY IS NEW. `var Object: uint8 = 1` overwrites the
  // realm's own `Object` today, and marking there would record `uint8` against
  // it and convert or refuse every later write - a realm broken by one line.
  // That is the condition CreateGlobalVarBinding itself tests, so this is not a
  // new rule, and the cost is that a `var` shadowing a host global stays
  // unenforced.
  const globalRecord = reference?.Base as { ObjectRecord?: { BindingObject?: object } } | undefined;
  const globalObject = globalRecord?.ObjectRecord?.BindingObject as
    { TypedProperties?: Map<unknown, { TypeRecord: unknown }>, VarCreatedProperties?: string[] } | undefined;
  const name = reference?.ReferencedName as { stringValue?(): string } | undefined;
  const key = name?.stringValue?.();
  if (globalObject !== undefined && key !== undefined && record !== undefined
    && globalObject.VarCreatedProperties?.includes(key) === true) {
    const typed = globalObject.TypedProperties ?? new Map<unknown, { TypeRecord: unknown }>();
    if (!typed.has(key)) {
      typed.set(key, { TypeRecord: record });
      globalObject.TypedProperties = typed;
    }
  }
}

/** https://tc39.es/ecma262/#sec-let-and-const-declarations-runtime-semantics-evaluation */
//   LexicalBinding : BindingPattern Initializer
function* Evaluate_LexicalBinding_BindingPattern(LexicalBinding: ParseNode.LexicalBinding) {
  const { BindingPattern, Initializer } = LexicalBinding;
  const valueResult = EnsureCompletion(yield* EvaluateResultValue(Initializer!));
  if (valueResult.Type !== 'normal') return valueResult;
  const value = valueResult.Value;
  const env = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  // OUTSTANDING item H: the annotation types the value BEING destructured, so it
  // is enforced before the pattern takes names out of it - the same rule as the
  // parameter path, at the declaration's own site.
  const annotated = (LexicalBinding as { TypeAnnotation?: ParseNode.TypeAnnotation | null }).TypeAnnotation;
  const bound = annotated ? Q(yield* EnforceAnnotation(annotated, value, valueResult)) : value;
  return yield* BindingInitialization(BindingPattern!, bound, env, valueResult);
}

/**
 * Whether binding the value of this expression copies it.
 *
 * #sec-value-type-copying: "initializing a binding from a value of such a
 * type" copies, and a construction "builds its result directly in the
 * destination". So every expression copies but the two that construct: a
 * `new` and a literal.
 *
 * This is the earlier rule turned round. It copied only for a name, a field
 * read and an element read, and treated every other form as a construction.
 * So `const q = c ? p : r` and `const q = p ?? r` bound the value `p` names
 * itself, and so did a call that returned what it was given: `a.reverse()`,
 * `a.sort()`, `a.fill(0)`, `Object.seal(p)`, `Object.assign(p, o)`,
 * `p.valueOf()`, `Reflect.get(o, k)`. Each made a second name for a value.
 *
 * A call is copied here and not where a built-in returns, so that a chain is
 * in place: `a.sort().reverse()` acts on `a`, there being no binding in it.
 * For a function that copied what it returned this copy is of a value nothing
 * else names, and cannot be told from none.
 */
export function copiesOnBinding(node: ParseNode | null | undefined): boolean {
  if (!node) {
    return false;
  }
  return node.type !== 'NewExpression' && node.type !== 'ObjectLiteral' && node.type !== 'ArrayLiteral';
}

/** https://tc39.es/ecma262/#sec-bindingevaluation */
function* BindingEvaluation_LexicalBinding(
  LexicalBinding: ParseNode.LexicalBinding,
  kind: 'normal' | DisposableResourceKind,
) {
  switch (true) {
    case !!LexicalBinding.BindingIdentifier:
      return yield* Evaluate_LexicalBinding_BindingIdentifier(LexicalBinding, kind);
    case !!LexicalBinding.BindingPattern:
      Assert(kind === 'normal');
      return yield* Evaluate_LexicalBinding_BindingPattern(LexicalBinding);
    default:
      throw OutOfRange.nonExhaustive(LexicalBinding);
  }
}

/** https://tc39.es/ecma262/#sec-bindingevaluation */
//   BindingList : BindingList `,` LexicalBinding
//
// (implicit)
//   BindingList : LexicalBinding
export function* BindingEvaluation(
  BindingList: ParseNode.BindingList,
  kind: 'normal' | DisposableResourceKind,
) {
  // 1. Let next be the result of evaluating BindingList.
  // 3. Return the result of evaluating LexicalBinding.
  let next;
  for (const LexicalBinding of BindingList) {
    next = yield* BindingEvaluation_LexicalBinding(LexicalBinding, kind);
    Q(next);
  }
  return next;
}

/** https://tc39.es/ecma262/#sec-let-and-const-declarations-runtime-semantics-evaluation */
//   LexicalDeclaration : LetOrConst BindingList `;`
export function* Evaluate_LexicalDeclaration(
  declaration: ParseNode.LexicalDeclaration | ParseNode.UsingDeclaration | ParseNode.AwaitUsingDeclaration,
): PlainEvaluator {
  // A `using` declaration takes no decorators: `Let` and `Const` are the only contexts of a binding.
  if (declaration.type !== 'LexicalDeclaration') {
    Q(yield* BindingEvaluation(declaration.BindingList, declaration.type === 'UsingDeclaration' ? 'sync-dispose' : 'async-dispose'));
    return undefined;
  }
  const { BindingList, LetOrConst, Decorators } = declaration;
  if (Decorators?.some(memoDecorator)) {
    const [node] = BindingList;
    if (Decorators.length !== 1 || Decorators[0].CallExpression || LetOrConst !== 'const'
        || BindingList.length !== 1 || !node.BindingIdentifier || node.Ref || !(node.Initializer || node.TypedInitializer)) {
      return Throw.TypeError('$1', Value('Expected @memo const with one simple initializer'));
    }
    const name = StringValue(node.BindingIdentifier);
    const ref = Q(yield* ResolveBinding(name, undefined, node.strict));
    const holder = ref.Base instanceof EnvironmentRecord && RefBindingHolder(ref.Base, name);
    if (!holder) return Throw.TypeError('$1', Value('Expected a lexical memo'));
    const cell = holder.bindings.get(name)!;
    cell.memo = new Memo(() => demand(node));
    Q(yield* holder.InitializeBinding(name, Value.undefined));
    return NormalCompletion(undefined);
  }
  // proposal-runtime-types decorators.md: `Let` and `Const` are the first
  // decorators on a STATEMENT rather than a member, and they fire when the
  // statement executes - "a decorator runs when its declaration is evaluated".
  // A binding's decorators therefore run AFTER its initializer, since that is
  // when the binding exists to be described.
  const applyBindingDecorators = function* applyBindingDecorators(): PlainEvaluator {
    if (!surroundingAgent.feature('runtime-types') || !Decorators?.length) {
      return NormalCompletion(undefined);
    }
    for (const binding of BindingList) {
      const id = (binding as { BindingIdentifier?: { name?: string } }).BindingIdentifier;
      if (typeof id?.name !== 'string') {
        continue;
      }
      const value = Q(yield* GetValue(Q(yield* ResolveBinding(Value(id.name), undefined, (id as { strict?: boolean }).strict))));
      Q(yield* ApplyDecorators(Decorators, Q(yield* BindingDecoratorContext(
        LetOrConst === 'const' ? 'Const' : 'Let', Value(id.name), value, binding as ParseNode,
      ))));
    }
    return NormalCompletion(undefined);
  };
  // 1. Let next be the result of evaluating BindingList.
  Q(yield* BindingEvaluation(BindingList, 'normal'));
  Q(yield* applyBindingDecorators());
  // 3. Return NormalCompletion(empty).
  return undefined;
}

/** decorators.md's `LetReflection` / `ConstReflection`: `name`, `type`, `value`. */
export function* BindingDecoratorContext(kind: string, name: Value, value: Value, node?: ParseNode): ValueEvaluator {
  const realm = surroundingAgent.currentRealmRecord;
  const context = OrdinaryObjectCreate(realm.Intrinsics['%Object.prototype%']);
  X(CreateDataProperty(context, Value('kind'), Value(kind)));
  StampReflectionContext(context, kind);
  X(CreateDataProperty(context, Value('name'), name));
  // proposal-runtime-types #sec-reflection-shape-binding: a Let or Const
  // reflection reports its `type` and its `initializer` beside its `initial`.
  // It had neither, so a binding's decorator could see what the binding started
  // with and not what it was declared AS - which of the four fields is the one a
  // typed proposal exists to answer.
  const annotation = (node as { TypeAnnotation?: { Type?: ParseNode } } | undefined)?.TypeAnnotation;
  if (annotation?.Type) {
    const declared = EnsureCompletion(yield* TypeNodeToTypeRecord(annotation.Type as never));
    if (declared.Type === 'normal') {
      X(CreateDataProperty(context, Value('type'), GetTypeObject(declared.Value as unknown as TypeRecord, realm) as Value));
    }
  }
  X(CreateDataProperty(context, Value('initializer'), InitializerTokensOf(node)));
  // decorators.md's LetReflection and ConstReflection name this `initial`, and
  // the name is the accurate one: a decorator sees the value the binding was
  // DECLARED with, not a live view - a `let` reassigned later still reports what
  // it started with, which `value` implied it would not.
  X(CreateDataProperty(context, Value('initial'), value));
  return context;
}

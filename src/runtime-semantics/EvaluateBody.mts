import { EvaluateBuilderBody, IsBuilderReentry } from '../type-system/recursive-builders.mts';
import { Value, type Arguments } from '../value.mts';
import {
  Completion,
  Q, X,
  EnsureCompletion,
  ReturnCompletion,
} from '../completion.mts';
import { Evaluate, type StatementEvaluator, type ValueEvaluator } from '../evaluator.mts';
import { IsAnonymousFunctionDefinition, type FunctionDeclaration } from '../static-semantics/all.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { Mutable } from '../utils/language.mts';
import { pushTypeParameterFrame, popTypeParameterFrame, currentTypeParameterFrame, TakeBodyContext } from '../type-system/runtime.mts';
import { pushContextualType, popContextualType } from '../type-system/runtime.mts';
import { returnTypeRecordOf, SetGeneratorProtocolType } from '../abstract-ops/runtime-types.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { CopyReturnedValue } from './ReturnStatement.mts';
import {
  Evaluate_FunctionStatementList,
  FunctionDeclarationInstantiation,
  NamedEvaluation,
} from './all.mts';
import { surroundingAgent, ForwardResultDependency, TransferResultDependency } from '#self';
import {
  Assert,
  AsyncFunctionStart,
  Call,
  GeneratorStart,
  NewPromiseCapability,
  OrdinaryCreateFromConstructor,
  AsyncGeneratorStart,
  GetResultValue,
  type ECMAScriptFunctionObject,
  type GeneratorObject,
  type AsyncGeneratorObject,
  type Body,
  functionHasAnnotations,
  EnforceParameterTypes,
  EnforceReturnType, ConversionResultTypeNode,
  VerifyContracts,
  InferGenericCallBindings,
  functionTypeParameters,
} from '#self';

export function Evaluate_AnyFunctionBody({ FunctionStatementList }: ParseNode.FunctionBody | ParseNode.AsyncBody | ParseNode.GeneratorBody | ParseNode.AsyncGeneratorBody) {
  return Evaluate_FunctionStatementList(FunctionStatementList);
}

/** https://tc39.es/ecma262/#sec-function-definitions-runtime-semantics-evaluatebody */
// FunctionBody : FunctionStatementList
export function* EvaluateBody_FunctionBody({ FunctionStatementList }: ParseNode.FunctionBody, functionObject: ECMAScriptFunctionObject, argumentsList: Arguments) {
  // 1. Perform ? FunctionDeclarationInstantiation(functionObject, argumentsList).
  // proposal-runtime-types #sec-contextual-types: the call's context, read FIRST -
  // before FunctionDeclarationInstantiation, whose parameter binding calls a
  // list iterator's `next`, a built-in, and any built-in entry resets the slot.
  const callContext = surroundingAgent.feature('runtime-types') ? TakeBodyContext() : undefined;
  Q(yield* FunctionDeclarationInstantiation(functionObject, argumentsList));
  // proposal-runtime-types #sec-generics: a body declared inside a
  // specialization sees that specialization's bindings, whether or not
  // anything in it is annotated. The boundary below is skipped for an
  // unannotated function, so a method reading `W` got no frame at all and
  // reported "W is not defined"; the captured frame is pushed here instead,
  // around the body proper.
  // proposal-runtime-types: the parameter boundary, skipped entirely when the
  // function has neither annotations nor type parameters.
  //
  // #sec-generics: a type parameter with a DEFAULT binds that default when no
  // argument is supplied, and the binding happens below - so gating on
  // annotations alone left `function f<T = uint8>() { ... T ... }` with no
  // frame at all, reporting that T was not defined. A function with type
  // parameters needs the boundary whether or not anything in it is annotated;
  // one with neither is unaffected, since the operations below then find
  // nothing to do.
  if (surroundingAgent.feature('runtime-types') && functionObject.ECMAScriptCode
      && (functionHasAnnotations(functionObject) || functionTypeParameters(functionObject as never) !== null)) {
    // Capability B: a generic function infers its type parameters from the call
    // arguments and evaluates its parameter and return types over those bindings.
    const bindings = Q(yield* InferGenericCallBindings(functionObject, argumentsList, currentTypeParameterFrame(), callContext));
    // proposal-runtime-types #sec-generics: a parameter already bound by a
    // frame in scope - a specialization's, or the explicit arguments of
    // `f.<4>()` - keeps that binding. The inference above falls back to `any` for a
    // method of a generic class, which is right when nothing better is known
    // and wrong here - pushed over the captured frame it shadowed `W` with
    // `any`, so a body reading it got a Type Object and its arithmetic gave
    // NaN. The fallback is kept for the names the specialization does not bind.
    const alreadyBound = currentTypeParameterFrame();
    if (bindings && alreadyBound !== undefined) {
      for (const name of alreadyBound.keys()) {
        bindings.delete(name);
      }
    }
    if (bindings) {
      pushTypeParameterFrame(bindings);
    }
    try {
      Q(yield* EnforceParameterTypes(functionObject, surroundingAgent.runningExecutionContext.VariableEnvironment as never, argumentsList));
      // #sec-generic-where: a clause over the call's own values is checked
      // before the body, while each parameter still holds what was passed.
      Q(yield* VerifyContracts(functionObject as unknown as object, Value.undefined, argumentsList as readonly Value[], 'entry'));
      // proposal-runtime-types #sec-overloading-on-return-type: "the contextual
      // type of a call is the type its position requires". A `return` in an
      // annotated function is such a position - EnforceReturnType below
      // enforces exactly that requirement - so the annotation is pushed around
      // the BODY rather than applied to its result. Applied to a result it
      // cannot select an overload, because the overload has already run, which
      // is what the binding boundary looked like before it was fixed.
      const declaredReturn = EnsureCompletion(yield* returnTypeRecordOf(functionObject));
      // Tagged with the BODY, which no expression is, so only a `return`
      // (Evaluate_ReturnStatement re-pushes it for its operand) and the
      // concise body's expression read it as their own position.
      pushContextualType(declaredReturn.Type === 'normal' ? (declaredReturn.Value as TypeRecord | null) : null, functionObject.ECMAScriptCode as object);
      let result;
      try {
        result = EnsureCompletion(yield* EvaluateBuilderBody(functionObject, argumentsList,
          declaredReturn.Type === 'normal' ? declaredReturn.Value : null, Evaluate_FunctionStatementList(FunctionStatementList)));
      } finally {
        popContextualType();
      }
      if (result.Type === 'return') {
        if (IsBuilderReentry(result)) return result;
        const enforced = Q(yield* EnforceReturnType(functionObject, result.Value as Value, result));
        // The VERIFIED half. #sec-checked-contracts:
        // "at every concrete evaluation of the builder, once [it] has a result,
        // each clause is evaluated with `return` bound to it, and a clause that
        // is falsy is a type error". Checked HERE because this is the first
        // moment a result exists - the clause's other reading, the ASSUMED one,
        // is the checker's and runs where no result does.
        const contract = EnsureCompletion(yield* VerifyContracts(functionObject as unknown as object, enforced as Value, argumentsList as readonly Value[], 'result'));
        if (contract.Type === 'throw') {
          return contract;
        }
        return TransferResultDependency(result, new Completion({ Type: 'return', Value: enforced, Target: undefined }));
      }
      // #sec-checked-contracts: a body that ends without a `return` has the
      // result `undefined`, and a result contract is judged of it as of any other.
      if (result.Type === 'normal') {
        const contract = EnsureCompletion(yield* VerifyContracts(functionObject as unknown as object, Value.undefined, argumentsList as readonly Value[], 'result'));
        if (contract.Type === 'throw') {
          return contract;
        }
      }
      if (result.Type === 'normal' && ConversionResultTypeNode(functionObject)) {
        const value = Q(yield* EnforceReturnType(functionObject, Value.undefined));
        return new Completion({ Type: 'return', Value: value, Target: undefined });
      }
      return result;
    } finally {
      if (bindings) {
        popTypeParameterFrame();
      }
    }
  }
  // 2. Return the result of evaluating FunctionStatementList.
  return yield* EvaluateBuilderBody(functionObject, argumentsList, null, Evaluate_FunctionStatementList(FunctionStatementList));
}

/** https://tc39.es/ecma262/#sec-arrow-function-definitions-runtime-semantics-evaluation */
// ExpressionBody : AssignmentExpression
export function* Evaluate_ExpressionBody({ AssignmentExpression }: ParseNode.ExpressionBody): StatementEvaluator {
  // 1. Let exprRef be the result of evaluating AssignmentExpression.
  const expressionResult = EnsureCompletion(yield* Evaluate(AssignmentExpression));
  if (expressionResult.Type !== 'normal') return expressionResult;
  const valueResult = EnsureCompletion(yield* GetResultValue(expressionResult));
  if (valueResult.Type !== 'normal') return valueResult;
  // A concise body returns its expression, and copies it as a `return` does.
  const exprValue = Q(yield* CopyReturnedValue(AssignmentExpression, valueResult.Value));
  // 3. Return Completion { [[Type]]: return, [[Value]]: exprValue, [[Target]]: empty }.
  return ForwardResultDependency(valueResult, new Completion({ Type: 'return', Value: exprValue, Target: undefined }), AssignmentExpression);
}

/** https://tc39.es/ecma262/#sec-arrow-function-definitions-runtime-semantics-evaluatebody */
// ConciseBody : ExpressionBody
export function* EvaluateBody_ConciseBody({ ExpressionBody }: ParseNode.ConciseBody, functionObject: ECMAScriptFunctionObject, argumentsList: Arguments) {
  // Read FIRST: a parameter default below may call something that sets another.
  const callContext = surroundingAgent.feature('runtime-types') ? TakeBodyContext() : undefined;
  // 1. Perform ? FunctionDeclarationInstantiation(functionObject, argumentsList).
  Q(yield* FunctionDeclarationInstantiation(functionObject, argumentsList));
  if (surroundingAgent.feature('runtime-types') && functionObject.ECMAScriptCode
      && (functionHasAnnotations(functionObject) || functionTypeParameters(functionObject as never) !== null)) {
    // Capability B: infer generic type parameters from the call arguments.
    const bindings = Q(yield* InferGenericCallBindings(functionObject, argumentsList, currentTypeParameterFrame(), callContext));
    // proposal-runtime-types #sec-generics: a parameter already bound by a
    // frame in scope - a specialization's, or the explicit arguments of
    // `f.<4>()` - keeps that binding. The inference above falls back to `any` for a
    // method of a generic class, which is right when nothing better is known
    // and wrong here - pushed over the captured frame it shadowed `W` with
    // `any`, so a body reading it got a Type Object and its arithmetic gave
    // NaN. The fallback is kept for the names the specialization does not bind.
    const alreadyBound = currentTypeParameterFrame();
    if (bindings && alreadyBound !== undefined) {
      for (const name of alreadyBound.keys()) {
        bindings.delete(name);
      }
    }
    if (bindings) {
      pushTypeParameterFrame(bindings);
    }
    try {
      Q(yield* EnforceParameterTypes(functionObject, surroundingAgent.runningExecutionContext.VariableEnvironment as never, argumentsList));
      // #sec-generic-where: a clause over the call's own values is checked
      // before the body, while each parameter still holds what was passed.
      Q(yield* VerifyContracts(functionObject as unknown as object, Value.undefined, argumentsList as readonly Value[], 'entry'));
      // proposal-runtime-types #sec-overloading-on-return-type: "the contextual
      // type of a call is the type its position requires". A `return` in an
      // annotated function is such a position - EnforceReturnType below
      // enforces exactly that requirement - so the annotation is pushed around
      // the BODY rather than applied to its result. Applied to a result it
      // cannot select an overload, because the overload has already run, which
      // is what the binding boundary looked like before it was fixed.
      const declaredReturn = EnsureCompletion(yield* returnTypeRecordOf(functionObject));
      // A concise body's expression supplies its result, so tag its context
      // with that expression rather than the enclosing body.
      pushContextualType(declaredReturn.Type === 'normal' ? (declaredReturn.Value as TypeRecord | null) : null, ((ExpressionBody as { AssignmentExpression?: object }).AssignmentExpression ?? ExpressionBody) as object);
      let result;
      try {
        result = EnsureCompletion(yield* EvaluateBuilderBody(functionObject, argumentsList,
          declaredReturn.Type === 'normal' ? declaredReturn.Value : null, Evaluate(ExpressionBody)));
      } finally {
        popContextualType();
      }
      if (result.Type === 'return') {
        if (IsBuilderReentry(result)) return result;
        const enforced = Q(yield* EnforceReturnType(functionObject, result.Value, result));
        return TransferResultDependency(result, new Completion({ Type: 'return', Value: enforced, Target: undefined }));
      }
      return result;
    } finally {
      if (bindings) {
        popTypeParameterFrame();
      }
    }
  }
  // 2. Return the result of evaluating ExpressionBody.
  return yield* EvaluateBuilderBody(functionObject, argumentsList, null, Evaluate(ExpressionBody));
}

// An async function has allocated its promise before preparing the call.
// The first failure in binding, type admission, or entry checking rejects it.
function* InitializeAsyncParameters(functionObject: ECMAScriptFunctionObject, argumentsList: Arguments): ValueEvaluator {
  Q(yield* FunctionDeclarationInstantiation(functionObject, argumentsList));
  Q(yield* EnforceParameterTypes(functionObject, surroundingAgent.runningExecutionContext.VariableEnvironment));
  return yield* VerifyContracts(functionObject, Value.undefined, argumentsList as readonly Value[], 'entry');
}

/** https://tc39.es/ecma262/#sec-async-arrow-function-definitions-EvaluateBody */
// AsyncConciseBody : ExpressionBody
function* EvaluateBody_AsyncConciseBody({ ExpressionBody }: ParseNode.AsyncConciseBody, functionObject: ECMAScriptFunctionObject, argumentsList: Arguments): StatementEvaluator {
  // 1. Let promiseCapability be ! NewPromiseCapability(%Promise%).
  const promiseCapability = X(NewPromiseCapability(surroundingAgent.intrinsic('%Promise%')));
  const declResult = EnsureCompletion(yield* InitializeAsyncParameters(functionObject, argumentsList));
  if (declResult.Type === 'normal') {
    // a. Perform ! AsyncFunctionStart(promiseCapability, ExpressionBody).
    X(yield* AsyncFunctionStart(promiseCapability, ExpressionBody));
  } else { // 4. Else
    // a. Perform ! Call(promiseCapability.[[Reject]], undefined, « declResult.[[Value]] »).
    X(yield* Call(promiseCapability.Reject, Value.undefined, [declResult.Value!]));
  }
  // 5. Return Completion { [[Type]]: return, [[Value]]: promiseCapability.[[Promise]], [[Target]]: empty }.
  return new Completion({ Type: 'return', Value: promiseCapability.Promise, Target: undefined });
}

/** https://tc39.es/ecma262/#sec-generator-function-definitions-runtime-semantics-evaluatebody */
// GeneratorBody : FunctionBody
export function* EvaluateBody_GeneratorBody(GeneratorBody: ParseNode.GeneratorBody, functionObject: ECMAScriptFunctionObject, argumentsList: Arguments): StatementEvaluator {
  // 1. Perform ? FunctionDeclarationInstantiation(functionObject, argumentsList).
  Q(yield* FunctionDeclarationInstantiation(functionObject, argumentsList));
  // A parameter's declared type is
  // enforced HERE, in the body evaluator, and only `EvaluateBody_FunctionBody`
  // and `EvaluateBody_ConciseBody` called it - so a generator, an async
  // generator and an async function accepted any argument for a typed
  // parameter.
  //
  // A DESTRUCTURED parameter was already enforced on a generator, by
  // `IteratorBindingInitialization`'s own path, which is why the gap looked
  // narrower than it was: `function* g({a}: {a: uint8})` refused where
  // `function* g(a: uint8)` did not.
  Q(yield* EnforceParameterTypes(functionObject, surroundingAgent.runningExecutionContext.VariableEnvironment));
  // #sec-generic-where: a clause over the call's own values is checked
  // before the body, while each parameter still holds what was passed.
  Q(yield* VerifyContracts(functionObject as unknown as object, Value.undefined, argumentsList as readonly Value[], 'entry'));
  // 2. Let G be ? OrdinaryCreateFromConstructor(functionObject, "%GeneratorPrototype%", « [[GeneratorState]], [[GeneratorContext]], [[GeneratorBrand]] »).
  const G = Q(yield* OrdinaryCreateFromConstructor(functionObject, '%GeneratorFunction.prototype.prototype%', ['GeneratorState', 'GeneratorContext', 'GeneratorBrand'])) as Mutable<GeneratorObject>;
  // 3. Set G.[[GeneratorBrand]] to empty.
  G.GeneratorBrand = undefined;
  // 4. Set G.[[GeneratorState]] to suspended-start.
  G.GeneratorState = 'suspendedStart';
  // 5. Perform GeneratorStart(G, FunctionBody).
  if (surroundingAgent.feature('runtime-types')) {
    const declared = Q(yield* returnTypeRecordOf(functionObject));
    SetGeneratorProtocolType(G, declared, false);
  }
  GeneratorStart(G, GeneratorBody);
  // 6. Return ReturnCompletion(G).
  return ReturnCompletion(G);
}

/** https://tc39.es/ecma262/#sec-asyncgenerator-definitions-evaluatebody */
// AsyncGeneratorBody : FunctionBody
export function* EvaluateBody_AsyncGeneratorBody(FunctionBody: ParseNode.AsyncGeneratorBody, functionObject: ECMAScriptFunctionObject, argumentsList: Arguments): StatementEvaluator {
  // 1. Perform ? FunctionDeclarationInstantiation(functionObject, argumentsList).
  Q(yield* FunctionDeclarationInstantiation(functionObject, argumentsList));
  Q(yield* EnforceParameterTypes(functionObject, surroundingAgent.runningExecutionContext.VariableEnvironment));
  // #sec-generic-where: a clause over the call's own values is checked
  // before the body, while each parameter still holds what was passed.
  Q(yield* VerifyContracts(functionObject as unknown as object, Value.undefined, argumentsList as readonly Value[], 'entry'));
  // 2. Let generator be ? OrdinaryCreateFromConstructor(functionObject, "%AsyncGeneratorFunction.prototype.prototype%", « [[AsyncGeneratorState]], [[AsyncGeneratorContext]], [[AsyncGeneratorQueue]], [[GeneratorBrand]] »).
  const generator = Q(yield* OrdinaryCreateFromConstructor(functionObject, '%AsyncGeneratorFunction.prototype.prototype%', [
    'AsyncGeneratorState',
    'AsyncGeneratorContext',
    'AsyncGeneratorQueue',
    'GeneratorBrand',
  ])) as Mutable<AsyncGeneratorObject>;
  // 3. Set generator.[[GeneratorBrand]] to empty.
  generator.GeneratorBrand = undefined;
  generator.AsyncGeneratorState = 'suspendedStart';
  // 4. Perform ! AsyncGeneratorStart(generator, FunctionBody).
  if (surroundingAgent.feature('runtime-types')) {
    const declared = Q(yield* returnTypeRecordOf(functionObject));
    SetGeneratorProtocolType(generator, declared, true);
  }
  X(AsyncGeneratorStart(generator, FunctionBody));
  // 5. Return Completion { [[Type]]: return, [[Value]]: generator, [[Target]]: empty }.
  return new Completion({ Type: 'return', Value: generator, Target: undefined });
}

/** https://tc39.es/ecma262/#sec-async-function-definitions-EvaluateBody */
// AsyncBody : FunctionBody
export function* EvaluateBody_AsyncFunctionBody(FunctionBody: ParseNode.AsyncBody, functionObject: ECMAScriptFunctionObject, argumentsList: Arguments): StatementEvaluator {
  // 1. Let promiseCapability be ! NewPromiseCapability(%Promise%).
  const promiseCapability = X(NewPromiseCapability(surroundingAgent.intrinsic('%Promise%')));
  const declResult = EnsureCompletion(yield* InitializeAsyncParameters(functionObject, argumentsList));
  if (declResult.Type === 'normal') {
    // a. Perform ! AsyncFunctionStart(promiseCapability, FunctionBody).
    X(yield* AsyncFunctionStart(promiseCapability, FunctionBody));
  } else { // 4. Else,
    // a. Perform ! Call(promiseCapability.[[Reject]], undefined, « declResult.[[Value]] »).
    X(yield* Call(promiseCapability.Reject, Value.undefined, [declResult.Value!]));
  }
  // 5. Return Completion { [[Type]]: return, [[Value]]: promiseCapability.[[Promise]], [[Target]]: empty }.
  return new Completion({ Type: 'return', Value: promiseCapability.Promise, Target: undefined });
}

// Initializer :
//   `=` AssignmentExpression
export function* EvaluateBody_AssignmentExpression(AssignmentExpression: ParseNode.Initializer, functionObject: ECMAScriptFunctionObject, argumentsList: Arguments): StatementEvaluator {
  // 1. Assert: argumentsList is empty.
  if (surroundingAgent.feature('decorators') && surroundingAgent.feature('decorators.no-bugfix.1')) {
    // TODO(decorator): spec bug
    // @ts-expect-error
    // eslint-disable-next-line no-console
    console.assert(argumentsList.length === 0, 'Assert: argumentsList is empty.');
  } else {
    Assert(argumentsList.length === 0);
  }
  // 2. Assert: functionObject.[[ClassFieldInitializerName]] is not empty.
  Assert(functionObject.ClassFieldInitializerName !== undefined);
  let valueResult;
  // 3. If IsAnonymousFunctionDefinition(AssignmentExpression) is true, then
  if (IsAnonymousFunctionDefinition(AssignmentExpression)) {
    // a. Let value be NamedEvaluation of Initializer with argument functionObject.[[ClassFieldInitializerName]].
    valueResult = EnsureCompletion(yield* NamedEvaluation(AssignmentExpression as FunctionDeclaration, functionObject.ClassFieldInitializerName));
  } else { // 4. Else,
    // a. Let rhs be the result of evaluating AssignmentExpression.
    const rhs = EnsureCompletion(yield* Evaluate(AssignmentExpression));
    if (rhs.Type !== 'normal') return rhs;
    // b. Let value be ? GetValue(rhs).
    valueResult = EnsureCompletion(yield* GetResultValue(rhs));
  }
  if (valueResult.Type !== 'normal') return valueResult;
  // The synthetic return is part of field initialization. Keep the producing
  // occurrence's pending choice until DefineField performs the field check;
  // no check or publication takes place at this internal return.
  // 5. Return Completion { [[Type]]: return, [[Value]]: value, [[Target]]: empty }.
  return ForwardResultDependency(valueResult, new Completion({ Type: 'return', Value: valueResult.Value, Target: undefined }));
}

/** https://tc39.es/ecma262/#sec-runtime-semantics-evaluateclassstaticblockbody */
//    ClassStaticBlockBody : ClassStaticBlockStatementList
function* EvaluateClassStaticBlockBody({ ClassStaticBlockStatementList }: ParseNode.ClassStaticBlockBody, functionObject: ECMAScriptFunctionObject) {
  // 1. Perform ? FunctionDeclarationInstantiation(functionObject, « »).
  Q(yield* FunctionDeclarationInstantiation(functionObject, []));
  // 2. Return the result of evaluating ClassStaticBlockStatementList.
  return yield* Evaluate_FunctionStatementList(ClassStaticBlockStatementList);
}

// FunctionBody : FunctionStatementList
// ConciseBody : ExpressionBody
// GeneratorBody : FunctionBody
// AsyncGeneratorBody : FunctionBody
// AsyncBody : FunctionBody
// AsyncConciseBody : ExpressionBody
// ClassStaticBlockBody : ClassStaticBlockStatementList
export function EvaluateBody(Body: Body, functionObject: ECMAScriptFunctionObject, argumentsList: Arguments) {
  switch (Body.type) {
    case 'FunctionBody':
      return EvaluateBody_FunctionBody(Body, functionObject, argumentsList);
    case 'ConciseBody':
      return EvaluateBody_ConciseBody(Body, functionObject, argumentsList);
    case 'GeneratorBody':
      return EvaluateBody_GeneratorBody(Body, functionObject, argumentsList);
    case 'AsyncGeneratorBody':
      return EvaluateBody_AsyncGeneratorBody(Body, functionObject, argumentsList);
    case 'AsyncBody':
      return EvaluateBody_AsyncFunctionBody(Body, functionObject, argumentsList);
    case 'AsyncConciseBody':
      return EvaluateBody_AsyncConciseBody(Body, functionObject, argumentsList);
    case 'ClassStaticBlockBody':
      return EvaluateClassStaticBlockBody(Body, functionObject);
    default:
      return EvaluateBody_AssignmentExpression(Body, functionObject, argumentsList);
  }
}

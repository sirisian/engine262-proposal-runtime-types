import { InFragmentEvaluation } from './type-system/fragment-library.mts';
import { ResumeEvaluator, type EvaluationCall } from './evaluator-trampoline.mts';
import { Throw } from './host-defined/error-messages.mts';
import { PatternEnvironmentFor } from './runtime-semantics/PatternEnvironment.mts';
import { InTypeComputation, CurrentTypeComputationSubject, ConsumeEvaluationSteps, IsBudgetExhausted } from './type-system/budget.mts';
import { CurrentContractReturn, RequireType } from './abstract-ops/runtime-types.mts';
import {
  FoldedConstantOf, FoldedDecimalOf, FoldedRationalOf, FoldedFloat128Of, FoldedReadsOf,
  NamedConstantUseCopy, StoreConstantCopy, ContextualNumericConstantMember, NumericConstantReads,
} from './type-system/check.mts';
import { currentStoreType } from './type-system/runtime.mts';
import { HasOpenWidth, IntegerConstantValue, WithWidthInForce } from './type-system/open-widths.mts';
import { wrapToType } from './type-system/arithmetic.mts';
import { TransferResultDependency } from './type-system/result-dependencies.mts';
import { BigIntValue, NumberValue, TypedNumberValue } from './value.mts';
import { CreateDecimalValue } from './intrinsics/Decimal.mts';
import { CreateRationalValue } from './intrinsics/Rational.mts';
import { CreateFloat128Value } from './intrinsics/Float128.mts';
import {
  NormalCompletion, Q, type PlainCompletion, type ThrowCompletion, type YieldCompletion,
} from './completion.mts';
import { OutOfRange } from './utils/language.mts';
import type { ParseNode } from './parser/ParseNode.mts';
import {
  Evaluate_Script,
  Evaluate_ScriptBody,
  Evaluate_Module,
  Evaluate_ModuleBody,
  Evaluate_ImportDeclaration,
  Evaluate_ExportDeclaration,
  Evaluate_ClassDeclaration,
  Evaluate_RuntimeTypesBindingDeclaration,
  Evaluate_IsExpression,
  Evaluate_MatchExpression,
  Evaluate_DecoratedExpression,
  Evaluate_TypedConversionExpression,
  Evaluate_TypeOperatorExpression,
  Evaluate_MetaDeclaration,
  Evaluate_TypeArgumentsExpression,
  Evaluate_LexicalDeclaration,
  Evaluate_FunctionDeclaration,
  Evaluate_HoistableDeclaration,
  Evaluate_Block,
  Evaluate_VariableStatement,
  Evaluate_ExpressionStatement,
  Evaluate_EmptyStatement,
  Evaluate_IfStatement,
  Evaluate_ReturnStatement,
  Evaluate_TryStatement,
  Evaluate_ThrowStatement,
  Evaluate_DebuggerStatement,
  Evaluate_BreakableStatement,
  Evaluate_LabelledStatement,
  Evaluate_ForBinding,
  Evaluate_CaseClause,
  Evaluate_BreakStatement,
  Evaluate_ContinueStatement,
  Evaluate_WithStatement,
  Evaluate_IdentifierReference,
  Evaluate_CommaOperator,
  Evaluate_This,
  Evaluate_Literal,
  Evaluate_ArrayLiteral,
  Evaluate_ObjectLiteral,
  Evaluate_TemplateLiteral,
  Evaluate_ClassExpression,
  Evaluate_FunctionExpression,
  Evaluate_GeneratorExpression,
  Evaluate_AsyncFunctionExpression,
  Evaluate_AsyncGeneratorExpression,
  Evaluate_AdditiveExpression,
  Evaluate_MultiplicativeExpression,
  Evaluate_ExponentiationExpression,
  Evaluate_UpdateExpression,
  Evaluate_ShiftExpression,
  Evaluate_LogicalORExpression,
  Evaluate_LogicalANDExpression,
  Evaluate_BinaryBitwiseExpression,
  Evaluate_RelationalExpression,
  Evaluate_CoalesceExpression,
  Evaluate_EqualityExpression,
  Evaluate_CallExpression,
  Evaluate_NewExpression,
  Evaluate_TargetTypedNew,
  Evaluate_MemberExpression,
  Evaluate_OptionalExpression,
  Evaluate_TaggedTemplateExpression,
  Evaluate_SuperCall,
  Evaluate_SuperProperty,
  Evaluate_NewTarget,
  Evaluate_ImportMeta,
  Evaluate_ImportCall,
  Evaluate_AwaitExpression,
  Evaluate_YieldExpression,
  Evaluate_ConstantExpression,
  Evaluate_DoExpression,
  Evaluate_PipelineExpression,
  Evaluate_TopicReference,
  Evaluate_ParenthesizedExpression,
  Evaluate_AssignmentExpression,
  Evaluate_UnaryExpression,
  Evaluate_RefExpression,
  Evaluate_RefRebindingStatement,
  Evaluate_ArrowFunction,
  Evaluate_AsyncArrowFunction,
  Evaluate_ConditionalExpression,
  Evaluate_RangeExpression,
  Evaluate_RegularExpressionLiteral,
  Evaluate_AnyFunctionBody,
  Evaluate_ExpressionBody,
} from './runtime-semantics/all.mts';
import { Evaluate_PrimitiveOperatorDeclaration } from './runtime-semantics/PrimitiveOperatorDeclaration.mts';
import { avoid_using_children } from './parser/utils.mts';
import { GetValue, ObjectValue, surroundingAgent } from '#self';
import {
  type AbruptCompletion, Assert, type ReferenceRecord, type ReturnCompletion, Value,
  type ValueCompletion,
} from '#self';

export type Evaluator<Result> = Generator<EvaluatorYieldType, Result, EvaluatorNextType>;
export type PlainEvaluator<V = void> = Evaluator<PlainCompletion<V>>;
export type ValueEvaluator<V extends Value = Value> = Evaluator<ValueCompletion<V>>;
export type ExpressionEvaluator = Evaluator<PlainCompletion<ReferenceRecord | Value>>;
export type StatementEvaluator = Evaluator<PlainCompletion<void | Value> | AbruptCompletion>;
export type ReferenceEvaluator = Evaluator<PlainCompletion<ReferenceRecord>>;
export type YieldEvaluator = Evaluator<YieldCompletion>;
export type AwaitEvaluator = Evaluator<void>;
export type YieldOrAwaitEvaluator = Evaluator<YieldCompletion | void>;
export type AsyncBuiltinSteps = () => Evaluator<Value | NormalCompletion<Value> | ThrowCompletion | ReturnCompletion>;
export type ExpressionThatEvaluatedToReferenceRecord = ParseNode.IdentifierReference;

// The checker supplies a representation, never proof that a binding is
// initialized. Resolve and read the source once, before using that value.
function* ReadNumericBinding(node: ParseNode.IdentifierReference | ParseNode.MemberExpression): PlainEvaluator<void> {
  const reference = Q(yield* (node.type === 'IdentifierReference' ? Evaluate_IdentifierReference(node) : Evaluate_MemberExpression(node)));
  Q(yield* GetValue(reference));
  return NormalCompletion(undefined);
}

export function Evaluate(node: ExpressionThatEvaluatedToReferenceRecord): ReferenceEvaluator
export function Evaluate(node: ParseNode.Module | ParseNode.ScriptBody): ValueEvaluator
// proposal-runtime-types (references extension): a `ref` argument or `ref`
// return operand evaluates like an expression, to a reference value.
export function Evaluate(node: ParseNode.Expression | ParseNode.RefExpression): ExpressionEvaluator
export function Evaluate(node: ParseNode): StatementEvaluator
export function* Evaluate(source: ParseNode): Evaluator<unknown> {
  const context = surroundingAgent.runningExecutionContext;
  const checked = surroundingAgent.feature('runtime-types');
  const storeType = checked && currentStoreType();
  const node = storeType ? StoreConstantCopy(source, storeType) ?? source : source;
  if (node !== source) {
    for (const read of NumericConstantReads(source)) {
      Q(yield* ReadNumericBinding(read));
    }
  }
  const environment = checked ? PatternEnvironmentFor(node, context) : undefined;
  let result: unknown;
  if (environment) {
    const outer = context.LexicalEnvironment;
    context.LexicalEnvironment = environment;
    try {
      result = yield* EvaluateNode(node);
    } finally {
      context.LexicalEnvironment = outer;
    }
  } else {
    result = yield* EvaluateNode(node);
  }
  if (!checked) return result;
  const value = result instanceof NormalCompletion ? result.Value : result;
  if (!(value instanceof NumberValue || value instanceof BigIntValue)) return result;
  const member = ContextualNumericConstantMember(node);
  if (!member) return result;
  if (value instanceof NumberValue && member.Kind === 'primitive' && member.Name === 'number') return result;
  // Use the checked boundary for a BigInt or a binary128 result. The
  // existing Number path preserves the sign of zero before wrapping.
  // At an open width the constant is judged here.
  const typed = value instanceof BigIntValue || HasOpenWidth(member) || (member.Kind === 'primitive' && member.Name === 'float128')
    ? Q(yield* RequireType(value, WithWidthInForce(member)))
    : new TypedNumberValue(wrapToType(value.value, member), member);
  return result instanceof NormalCompletion ? TransferResultDependency(result, NormalCompletion(typed)) : typed;
}

function* EvaluateNode(node: ParseNode): Evaluator<unknown> {
  surroundingAgent.runningExecutionContext.callSite.setLocation(node);

  // #sec-evaluation-budget: every evaluated node in a type computation is
  // charged, including a loop inside a builder, inverse, default or predicate.
  if (InTypeComputation() || InFragmentEvaluation()) {
    ConsumeEvaluationSteps(1);
    if (IsBudgetExhausted()) {
      return Throw.TypeError('the type evaluation budget was exhausted at $1', Value(CurrentTypeComputationSubject()));
    }
  }

  if (surroundingAgent.hostDefinedOptions.onNodeEvaluation) {
    surroundingAgent.hostDefinedOptions.onNodeEvaluation(node, surroundingAgent.currentRealmRecord);
  }
  if (surroundingAgent.hostDefinedOptions.onDebugger) {
    if (surroundingAgent.testBreakpoint(node)) {
      const resumption = yield { suspend: 'debugger' };
      Assert(resumption.resume === 'debugger');
    } else {
      const resumption = yield { suspend: 'potential-debugger' };
      Assert(resumption.resume === 'debugger');
    }
  }

  const reads = FoldedReadsOf(node);
  if (reads) {
    for (const read of reads) {
      Q(yield* ReadNumericBinding(read));
    }
  }

  switch (node.type) {
    // Language
    case 'Script':
      return yield* Evaluate_Script(node);
    case 'ScriptBody':
      return yield* Evaluate_ScriptBody(node);
    case 'Module':
      return yield* Evaluate_Module(node);
    case 'ModuleBody':
      return yield* Evaluate_ModuleBody(node);
    // Statements
    case 'Block':
      return yield* Evaluate_Block(node);
    case 'VariableStatement':
      return yield* Evaluate_VariableStatement(node);
    case 'EmptyStatement':
      return Evaluate_EmptyStatement(node);
    case 'IfStatement':
      return yield* Evaluate_IfStatement(node);
    case 'ExpressionStatement':
      return yield* Evaluate_ExpressionStatement(node);
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'SwitchStatement':
    case 'ForStatement':
    case 'ForInStatement':
    case 'ForOfStatement':
    case 'ForAwaitStatement':
      return yield* Evaluate_BreakableStatement(node);
    case 'ForBinding':
      return yield* Evaluate_ForBinding(node);
    case 'CaseClause':
    case 'DefaultClause':
      return yield* Evaluate_CaseClause(node);
    case 'BreakStatement':
      return Evaluate_BreakStatement(node);
    case 'ContinueStatement':
      return Evaluate_ContinueStatement(node);
    case 'LabelledStatement':
      return yield* Evaluate_LabelledStatement(node);
    case 'ReturnStatement':
      return yield* Evaluate_ReturnStatement(node);
    case 'ThrowStatement':
      return yield* Evaluate_ThrowStatement(node);
    case 'TryStatement':
      return yield* Evaluate_TryStatement(node);
    case 'DebuggerStatement':
      return yield* Evaluate_DebuggerStatement(node);
    case 'WithStatement':
      return yield* Evaluate_WithStatement(node);
    // Declarations
    case 'ImportDeclaration':
      return Evaluate_ImportDeclaration(node);
    case 'ExportDeclaration':
      return yield* Evaluate_ExportDeclaration(node);
    case 'ClassDeclaration':
      return yield* Evaluate_ClassDeclaration(node);
    // proposal-runtime-types
    case 'TypeAliasDeclaration':
    case 'InterfaceDeclaration':
    case 'EnumDeclaration':
      return yield* Evaluate_RuntimeTypesBindingDeclaration(node);
    case 'MetaDeclaration':
      return yield* Evaluate_MetaDeclaration(node);
    case 'PrimitiveOperatorDeclaration':
      return yield* Evaluate_PrimitiveOperatorDeclaration(node);
    case 'LexicalDeclaration':
    case 'UsingDeclaration':
    case 'AwaitUsingDeclaration':
      return yield* Evaluate_LexicalDeclaration(node);
    case 'FunctionDeclaration':
      return yield* Evaluate_FunctionDeclaration(node);
    case 'GeneratorDeclaration':
    case 'AsyncFunctionDeclaration':
    case 'AsyncGeneratorDeclaration':
      return yield* Evaluate_HoistableDeclaration(node);
    // Expressions
    case 'CommaOperator':
      return yield* Evaluate_CommaOperator(node);
    case 'ContractReturn':
      // #sec-checked-contracts: within a
      // |WhereClause| of a function declaration, `return` denotes the value the
      // function returns. It is only ever evaluated while a contract is being
      // checked, which is the only time the stack is non-empty.
      return CurrentContractReturn() ?? Value.undefined;
    case 'ThisExpression':
      return Evaluate_This(node);
    case 'IdentifierReference':
    case 'MemberExpression': {
      const useCopy = NamedConstantUseCopy(node);
      if (useCopy !== undefined) {
        Q(yield* ReadNumericBinding(node));
        return yield* Evaluate(useCopy);
      }
      if (node.type === 'MemberExpression') return yield* Evaluate_MemberExpression(node);
      return yield* Evaluate_IdentifierReference(node);
    }
    case 'NullLiteral':
    case 'BooleanLiteral':
    case 'NumericLiteral':
    case 'StringLiteral':
      return Evaluate_Literal(node);
    case 'ArrayLiteral':
      return yield* Evaluate_ArrayLiteral(node);
    case 'ObjectLiteral':
      return yield* Evaluate_ObjectLiteral(node);
    case 'FunctionExpression':
      return Evaluate_FunctionExpression(node);
    case 'ClassExpression':
      return yield* Evaluate_ClassExpression(node);
    case 'GeneratorExpression':
      return Evaluate_GeneratorExpression(node);
    case 'AsyncFunctionExpression':
      return Evaluate_AsyncFunctionExpression(node);
    case 'AsyncGeneratorExpression':
      return Evaluate_AsyncGeneratorExpression(node);
    case 'TemplateLiteral':
      return yield* Evaluate_TemplateLiteral(node);
    case 'ParenthesizedExpression':
      return yield* Evaluate_ParenthesizedExpression(node);
    case 'ConstantExpression':
      return yield* Evaluate_ConstantExpression(node);
    case 'DoExpression':
      return yield* Evaluate_DoExpression(node);
    case 'PipelineExpression':
      return yield* Evaluate_PipelineExpression(node);
    case 'TopicReference':
      return yield* Evaluate_TopicReference(node);
    case 'AdditiveExpression':
    case 'MultiplicativeExpression':
    case 'ExponentiationExpression': {
      // proposal-runtime-types: a constant arithmetic expression the checker
      // folded at an integer contextual type evaluates to the recorded value,
      // after the source reads, without repeating the arithmetic. The README's
      // "the initializer may compute": `9007199254740992 + 9007199254740993` at
      // a `uint64` is `18014398509481985`, exactly, where Number arithmetic over
      // the rounded literals gave `...984`. See `FoldedConstantOf`.
      const folded = FoldedConstantOf(node);
      if (folded !== undefined) {
        if (folded.type.Kind === 'primitive' && folded.type.Name === 'bigint') return Value(folded.value);
        return IntegerConstantValue(folded);
      }
      // A CONSTANT EXPRESSION AT A RATIONAL CONTEXT is folded exactly, as a
      // fraction, and returned here rather than evaluated. Without this the
      // checker's fold was recorded and ignored: the operands degraded to
      // Numbers, so `1 / 3` was `0.333...` converted to its exact DYADIC
      // rational - `6004799503160661/18014398509481984` - and the three thirds
      // that rational.md says "sum to 1 on the nose" summed to
      // `18014398509481983/18014398509481984`.
      //
      // A BARE literal already propagated correctly (`0.1` is `1/10`), which is
      // what made this hard to see: only an expression degraded, and only a
      // NON-DYADIC one showed it, since `6 / 12` round-trips through `0.5`.
      const foldedRat = FoldedRationalOf(node);
      if (foldedRat !== undefined) {
        return CreateRationalValue(foldedRat.num, foldedRat.den, surroundingAgent.currentRealmRecord, foldedRat.type);
      }
      const foldedDec = FoldedDecimalOf(node);
      if (foldedDec !== undefined) {
        return CreateDecimalValue(foldedDec.sig, foldedDec.exp, foldedDec.width, surroundingAgent.currentRealmRecord, foldedDec.type);
      }
      const foldedF128 = FoldedFloat128Of(node);
      if (foldedF128 !== undefined) {
        return CreateFloat128Value(foldedF128.value, 0, surroundingAgent.currentRealmRecord);
      }
      if (node.type === 'AdditiveExpression') {
        return yield* Evaluate_AdditiveExpression(node);
      }
      if (node.type === 'MultiplicativeExpression') {
        return yield* Evaluate_MultiplicativeExpression(node);
      }
      return yield* Evaluate_ExponentiationExpression(node);
    }
    case 'UpdateExpression':
      return yield* Evaluate_UpdateExpression(node);
    case 'ShiftExpression': {
      // A constant shift the checker computed in its context's type
      // (`FoldedConstantOf`): `1 << 40` at a `uint64` is 2**40.
      const foldedShift = FoldedConstantOf(node);
      if (foldedShift !== undefined) {
        if (foldedShift.type.Kind === 'primitive' && foldedShift.type.Name === 'bigint') return Value(foldedShift.value);
        return IntegerConstantValue(foldedShift);
      }
      // At a decimal, a rational or a `float128`, the integer the checker
      // computed (Question AO, AO1).
      const foldedDecShift = FoldedDecimalOf(node);
      if (foldedDecShift !== undefined) {
        return CreateDecimalValue(foldedDecShift.sig, foldedDecShift.exp, foldedDecShift.width, surroundingAgent.currentRealmRecord, foldedDecShift.type);
      }
      const foldedRatShift = FoldedRationalOf(node);
      if (foldedRatShift !== undefined) {
        return CreateRationalValue(foldedRatShift.num, foldedRatShift.den, surroundingAgent.currentRealmRecord, foldedRatShift.type);
      }
      const foldedF128Shift = FoldedFloat128Of(node);
      if (foldedF128Shift !== undefined) {
        return CreateFloat128Value(foldedF128Shift.value, 0, surroundingAgent.currentRealmRecord);
      }
      return yield* Evaluate_ShiftExpression(node);
    }
    case 'LogicalORExpression':
      return yield* Evaluate_LogicalORExpression(node);
    case 'LogicalANDExpression':
      return yield* Evaluate_LogicalANDExpression(node);
    case 'BitwiseANDExpression':
    case 'BitwiseXORExpression':
    case 'BitwiseORExpression': {
      const foldedBits = FoldedConstantOf(node);
      if (foldedBits !== undefined) {
        if (foldedBits.type.Kind === 'primitive' && foldedBits.type.Name === 'bigint') return Value(foldedBits.value);
        return IntegerConstantValue(foldedBits);
      }
      const foldedDecBits = FoldedDecimalOf(node);
      if (foldedDecBits !== undefined) {
        return CreateDecimalValue(foldedDecBits.sig, foldedDecBits.exp, foldedDecBits.width, surroundingAgent.currentRealmRecord, foldedDecBits.type);
      }
      const foldedRatBits = FoldedRationalOf(node);
      if (foldedRatBits !== undefined) {
        return CreateRationalValue(foldedRatBits.num, foldedRatBits.den, surroundingAgent.currentRealmRecord, foldedRatBits.type);
      }
      const foldedF128Bits = FoldedFloat128Of(node);
      if (foldedF128Bits !== undefined) {
        return CreateFloat128Value(foldedF128Bits.value, 0, surroundingAgent.currentRealmRecord);
      }
      return yield* Evaluate_BinaryBitwiseExpression(node);
    }
    // proposal-runtime-types
    case 'IsExpression':
      return yield* Evaluate_IsExpression(node);
    case 'DecoratedExpression':
      return yield* Evaluate_DecoratedExpression(node);
    case 'MatchExpression':
      return yield* Evaluate_MatchExpression(node);
    case 'TypedConversionExpression':
      return yield* Evaluate_TypedConversionExpression(node);
    case 'TypeOperatorExpression':
      return yield* Evaluate_TypeOperatorExpression(node);
    case 'TypeArgumentsExpression':
      // proposal-runtime-types: generic Type Objects specialize; other bases
      // pass their Reference through.
      return (yield* Evaluate_TypeArgumentsExpression(node)) as never;
    case 'RelationalExpression':
      return yield* Evaluate_RelationalExpression(node);
    case 'CoalesceExpression':
      return yield* Evaluate_CoalesceExpression(node);
    case 'EqualityExpression':
      return yield* Evaluate_EqualityExpression(node);
    case 'CallExpression': {
      surroundingAgent.runningExecutionContext.callSite.setCallLocation(node);
      const r = yield* Evaluate_CallExpression(node);
      const resumption = yield { suspend: 'potential-debugger' };
      Assert(resumption.resume === 'debugger');
      surroundingAgent.runningExecutionContext.callSite.setCallLocation(null);
      return r;
    }
    case 'NewExpression':
      return yield* Evaluate_NewExpression(node);
    case 'TargetTypedNew':
      return yield* Evaluate_TargetTypedNew(node);
    case 'OptionalExpression':
      return yield* Evaluate_OptionalExpression(node);
    case 'TaggedTemplateExpression':
      return yield* Evaluate_TaggedTemplateExpression(node);
    case 'SuperProperty':
      return yield* Evaluate_SuperProperty(node);
    case 'SuperCall':
      return yield* Evaluate_SuperCall(node);
    case 'NewTarget':
      return Evaluate_NewTarget();
    case 'ImportMeta':
      return Evaluate_ImportMeta(node);
    case 'ImportCall':
      return yield* Evaluate_ImportCall(node);
    case 'AssignmentExpression':
      return yield* Evaluate_AssignmentExpression(node);
    case 'YieldExpression':
      return yield* Evaluate_YieldExpression(node);
    case 'AwaitExpression':
      return yield* Evaluate_AwaitExpression(node);
    case 'UnaryExpression': {
      // A signed constant expression folded by the checker - `-(0.1 + 0.2)` at
      // a decimal, `-(100 + 28)` at an `int8` - is recorded on THIS node, the
      // sign being part of the constant. Without the consult here the fold was
      // recorded and then ignored, and the integer case only appeared to work
      // because a double happens to hold -128 exactly.
      const foldedUnary = FoldedConstantOf(node);
      if (foldedUnary !== undefined) {
        if (foldedUnary.type.Kind === 'primitive' && foldedUnary.type.Name === 'bigint') return Value(foldedUnary.value);
        return IntegerConstantValue(foldedUnary);
      }
      const foldedDecUnary = FoldedDecimalOf(node);
      if (foldedDecUnary !== undefined) {
        return CreateDecimalValue(foldedDecUnary.sig, foldedDecUnary.exp, foldedDecUnary.width, surroundingAgent.currentRealmRecord, foldedDecUnary.type);
      }
      // `-0.1` is the negation of the `1/10` a bare `0.1` gives, not the
      // negation of the float.
      const foldedRatUnary = FoldedRationalOf(node);
      if (foldedRatUnary !== undefined) {
        return CreateRationalValue(foldedRatUnary.num, foldedRatUnary.den, surroundingAgent.currentRealmRecord, (foldedRatUnary as { type?: unknown }).type);
      }
      const foldedF128Unary = FoldedFloat128Of(node);
      if (foldedF128Unary !== undefined) {
        return CreateFloat128Value(foldedF128Unary.value, 0, surroundingAgent.currentRealmRecord);
      }
      return yield* Evaluate_UnaryExpression(node);
    }
    case 'RefExpression':
      return yield* Evaluate_RefExpression(node);
    case 'RefRebindingStatement':
      return yield* Evaluate_RefRebindingStatement(node);
    case 'ArrowFunction':
      return Evaluate_ArrowFunction(node);
    case 'AsyncArrowFunction':
      return Evaluate_AsyncArrowFunction(node);
    case 'ConditionalExpression':
      return yield* Evaluate_ConditionalExpression(node);
    case 'RangeExpression':
      return yield* Evaluate_RangeExpression(node);
    case 'RegularExpressionLiteral':
      return yield* Evaluate_RegularExpressionLiteral(node);
    case 'AsyncBody':
    case 'GeneratorBody':
    case 'AsyncGeneratorBody':
      return yield* Evaluate_AnyFunctionBody(node);
    case 'ExpressionBody':
      return yield* Evaluate_ExpressionBody(node);
    default:
      throw OutOfRange.nonExhaustive(node);
  }
}

/* node:coverage enable */
export function skipDebugger<T>(iterator: Evaluator<T>, maxSteps = Infinity): T {
  let steps = 0;
  while (true) {
    const { done, value } = ResumeEvaluator(iterator, { resume: 'debugger', value: undefined });
    if (done) {
      return value;
    }
    /* node:coverage ignore next 4 */
    steps += 1;
    if (steps > maxSteps) {
      throw new RangeError('Max steps exceeded');
    }
  }
}

export type EvaluatorYieldType_Debugger = { suspend: 'debugger' } | { suspend: 'potential-debugger' }
export type EvaluatorYieldType_Await = { suspend: 'await' }
export type EvaluatorYieldType_Yield = { suspend: 'yield', value: ObjectValue }
export type EvaluatorYieldType_AsyncYield = { suspend: 'async-yield' }
export type EvaluatorYieldType =
  | EvaluationCall
  | EvaluatorYieldType_Debugger
  | EvaluatorYieldType_Await
  | EvaluatorYieldType_Yield
  | EvaluatorYieldType_AsyncYield

export type EvaluatorNextType_Debugger = { resume: 'debugger', value: ValueCompletion | void }
export type EvaluatorNextType_Await = { resume: 'await', value: ValueCompletion }
export type EvaluatorNextType_Yield = { resume: 'yield', value: NormalCompletion<Value> | Value | void | ReturnCompletion | ThrowCompletion }
export type EvaluatorNextType_AsyncYield = { resume: 'async-yield', value: void | YieldCompletion }
export type EvaluatorNextType =
  | { resume: 'evaluation-call', value: unknown }
  | EvaluatorNextType_Debugger
  | EvaluatorNextType_Await
  | EvaluatorNextType_Yield
  | EvaluatorNextType_AsyncYield

export interface BreakpointLocation {
  scriptId: string;
  lineNumber: number;
  columnNumber?: number;
}

export function* getBreakpointCandidateNodes(from: BreakpointLocation, to?: BreakpointLocation, _restrictToFunction = false): Generator<ParseNode> {
  const scriptId = from.scriptId;
  const script = surroundingAgent.parsedSources.get(scriptId);
  if (!script || (to && scriptId !== to.scriptId)) {
    return;
  }
  const node = script.ECMAScriptCode;
  if (!('type' in node)) {
    return;
  }
  yield* yieldAllNodesIntersectWithRange(node, from, to);
}

export function parseNodeToBreakpointLocation(scriptId: string, node: ParseNode): BreakpointLocation {
  return {
    scriptId,
    lineNumber: node.location.start.line - 1,
    columnNumber: node.location.start.column - 1,
  };
}

function* yieldAllNodesIntersectWithRange(node: ParseNode, from: BreakpointLocation, to: BreakpointLocation | undefined): Generator<ParseNode> {
  const fromLine = from.lineNumber + 1;
  const fromColumn = from.columnNumber !== undefined ? from.columnNumber + 1 : undefined;
  const toLine = to ? to.lineNumber + 1 : fromLine;
  const toColumn = to?.columnNumber !== undefined ? to.columnNumber + 1 : undefined;
  if (node.location.end.line < fromLine) {
    return;
  }
  if (fromColumn && node.location.end.line === fromLine && node.location.end.column < fromColumn) {
    return;
  }
  if (toLine) {
    if (node.location.start.line > toLine) {
      return;
    }
    if (toColumn && node.location.start.line === toLine && node.location.start.column > toColumn) {
      return;
    }
  }
  // only yield the current node iff strictly in the range
  if (
    node.location.start.line >= fromLine
    && (fromColumn ? node.location.start.column >= fromColumn : true)
    && (toLine ? node.location.end.line <= toLine && (toColumn ? node.location.end.column <= toColumn : true) : true)
  ) {
    yield node;
  }
  for (const child of avoid_using_children(node)) {
    yield* yieldAllNodesIntersectWithRange(child, from, to);
  }
}

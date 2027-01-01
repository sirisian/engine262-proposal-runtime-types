import { Q, X } from '../completion.mts';
import { AdoptLiteralOperand, DecayEnumOperands, UnheldLiteralOperand } from '../type-system/arithmetic.mts';
import { IsMaskReductionReceiver, vectorComparison } from '../type-system/vector-ops.mts';
import { contextualTypeFor } from '../type-system/runtime.mts';
import { Evaluate, type ValueEvaluator } from '../evaluator.mts';
import { Value, ObjectValue } from '../value.mts';
import { OutOfRange } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { ReadLiteralOperand } from './EvaluateStringOrNumericBinaryExpression.mts';
import { DispatchPrimitiveBlockOperator, isBodylessContributions } from './ApplyStringOrNumericBinaryOperator.mts';
import {
  IsLooselyEqual,
  GetValue,
  IsStrictlyEqual,
  BooleanValue,
  Call,
  ToBoolean,
  surroundingAgent,
  LookupClassOperator,
  RightOperandDeclaresOperator,
  Throw,
} from '#self';

/** https://tc39.es/ecma262/#sec-equality-operators-runtime-semantics-evaluation */
//   EqualityExpression :
//     EqualityExpression `==` RelationalExpression
//     EqualityExpression `!=` RelationalExpression
//     EqualityExpression `===` RelationalExpression
//     EqualityExpression `!==` RelationalExpression
export function* Evaluate_EqualityExpression(node: ParseNode.EqualityExpression): ValueEvaluator<BooleanValue> {
  const { EqualityExpression, operator, RelationalExpression } = node;
  // 1. Let lref be the result of evaluating EqualityExpression.
  const lref = Q(yield* Evaluate(EqualityExpression));
  // 2. Let lval be ? GetValue(lref).
  let lval = Q(yield* GetValue(lref));
  const leftRead = ReadLiteralOperand(EqualityExpression as ParseNode);
  // 3. Let rref be the result of evaluating RelationalExpression.
  const rref = Q(yield* Evaluate(RelationalExpression));
  // 4. Let rval be ? GetValue(rref).
  let rval = Q(yield* GetValue(rref));
  const rightRead = ReadLiteralOperand(RelationalExpression as ParseNode);
  // #sec-equality-and-comparison. Absence is a scalar test even if the
  // present operand has a class operator or would produce a vector mask.
  if (surroundingAgent.feature('runtime-types') && (operator === '==' || operator === '!=')
      && (lval === Value.null || lval === Value.undefined || rval === Value.null || rval === Value.undefined)) {
    const equal = Q(yield* IsLooselyEqual(rval, lval));
    return Value((operator === '==') === equal);
  }
  if (surroundingAgent.feature('runtime-types')) {
    const adopted = AdoptLiteralOperand(lval, rval, {
      left: leftRead.literal,
      right: rightRead.literal,
      leftNode: leftRead.node,
      rightNode: rightRead.node,
    });
    if (adopted) {
      lval = adopted.left; rval = adopted.right;
    }
  }
  // proposal-runtime-types (spec sec-equality-and-comparison): the equality operators are
  // overloadable. When the left operand is an Object whose class declares
  // `operator==`, `==` dispatches to it (receiver is the left operand, parameter
  // the right) and `!=` returns its negation. Strict equality `===`/`!==` keeps
  // its own semantics and does not consult the operator. The untyped path is
  // unaffected.
  // proposal-runtime-types #sec-vector-comparisons: a comparison between vectors
  // of one shape yields one lane per input lane, and equality is a comparison
  // like any other - Intel's `_mm_cmpeq_epi32` beside its `_mm_cmpgt_epi32`.
  // Only the ORDERING operators reached the vector path, so `a == b` fell
  // through to the scalar abstract comparison and answered a single boolean:
  // `const m: boolean32x4 = a == b` reported that *false* was not assignable to
  // `uint.<1>`.
  if (surroundingAgent.feature('runtime-types')
      && (lval.type === 'Vector' || rval.type === 'Vector')
      && (operator === '==' || operator === '!=')) {
    return Q(yield* vectorComparison(lval, operator, rval, contextualTypeFor(node as object), IsMaskReductionReceiver(node))) as never;
  }
  if (surroundingAgent.feature('runtime-types')
      && lval instanceof ObjectValue
      && (operator === '==' || operator === '!=')) {
    const opFn = LookupClassOperator(lval, '==');
    if (opFn) {
      const result = Q(yield* Call(opFn as Value, lval, [rval]));
      const truthy = ToBoolean(result) === Value.true;
      if (operator === '==') {
        return truthy ? Value.true : Value.false;
      }
      return truthy ? Value.false : Value.true;
    }
  }
  // proposal-runtime-types (operatoroverloading.md): an equality operator declared
  // by the RIGHT operand is not reached, since dispatch keys on the left. Report it
  // rather than falling through to the abstract equality comparison.
  // #sec-primitive-operator-blocks: a primitive block's `==` for the pair,
  // with `!=` its negation as for a class.
  if (operator === '==' || operator === '!=') {
    const dispatched = Q(yield* DispatchPrimitiveBlockOperator(lval, '==', rval));
    // A Boolean carries no metadata, so bodyless contributions have nothing to do.
    if (dispatched !== undefined && !isBodylessContributions(dispatched)) {
      const truthy = ToBoolean(dispatched) === Value.true;
      return (operator === '==') === truthy ? Value.true : Value.false;
    }
  }
  if ((operator === '==' || operator === '!=')
      && RightOperandDeclaresOperator(lval, rval, '==')) {
    return Throw.TypeError('operator $1 is declared by the right operand, but operator dispatch keys on the left operand', '==');
  }
  // proposal-runtime-types (#sec-arithmetic-never-promotes, the literal rule):
  // "where one operand is a literal it takes the type of the other, so a
  // literal never forces a conversion". The clause names arithmetic, bitwise,
  // shift, and relational operators, and EQUALITY was left out - so
  // `(65 := uint16) < 66` compared but `(65 := uint16) === 65` was *false*, the
  // same literal adopting in one operator and not the next. The BigInt
  // precedent does not govern: a BigInt has its own literal syntax, `1n`, so it
  // never needed adoption, while these types have none and `65` is the only way
  // to write sixty-five. Adopting here is what Rust, Go, Swift, and Haskell do
  // with an untyped numeric literal.
  if (surroundingAgent.feature('runtime-types')) {
    // proposal-runtime-types #sec-enums: an enum operand is read at its
    // underlying type where the other operand is not of an enum type. Before
    // the literal rule, so a literal adopts the UNDERLYING type rather than the
    // enum, which no literal can represent.
    const decayed = DecayEnumOperands(lval, rval);
    if (decayed) {
      lval = decayed.left;
      rval = decayed.right;
    }
    // A literal the operand beside it cannot hold is equal to
    // none of its values (#sec-arithmetic-never-promotes), loosely as
    // strictly. Its Number is another value, and `d == 1e400` for a decimal
    // infinity compared the Number's infinity with it and was *true*.
    if (UnheldLiteralOperand(lval, rval, {
      left: leftRead.literal, right: rightRead.literal, leftNode: leftRead.node, rightNode: rightRead.node,
    })) {
      return operator === '==' || operator === '===' ? Value.false : Value.true;
    }
    const adopted = AdoptLiteralOperand(lval, rval, {
      left: leftRead.literal,
      right: rightRead.literal,
      leftNode: leftRead.node,
      rightNode: rightRead.node,
    });
    if (adopted) {
      lval = adopted.left;
      rval = adopted.right;
    }
  }
  switch (operator) {
    case '==':
      // 5. Return the result of performing Abstract Equality Comparison rval == lval.
      return Value(Q(yield* IsLooselyEqual(rval, lval)));
    case '!=': {
      // 5. Let r be the result of performing Abstract Equality Comparison rval == lval.
      const r = Q(yield* IsLooselyEqual(rval, lval));
      // 7. If r is true, return false. Otherwise, return true.
      if (r) {
        return Value.false;
      } else {
        return Value.true;
      }
    }
    case '===':
      // 5. Return the result of performing Strict Equality Comparison rval === lval.
      return Value(IsStrictlyEqual(rval, lval));
    case '!==': {
      // 5. Let r be the result of performing Strict Equality Comparison rval === lval.
      // 6. Assert: r is a normal completion.
      const r = X(IsStrictlyEqual(rval, lval));
      // 7. If r.[[Value]] is true, return false. Otherwise, return true.
      if (r) {
        return Value.false;
      } else {
        return Value.true;
      }
    }

    default:
      throw OutOfRange.exhaustive(operator);
  }
}

import { isWellKnownNumericConstant, ProducingOperand } from '../type-system/numeric-constants.mts';
import { contextualTypeFor, typeParameterBindingScopes, currentTypeParameterFrame, isValueParameterBinding } from '../type-system/runtime.mts';
import { Evaluate, type ValueEvaluator } from '../evaluator.mts';
import { Q } from '../completion.mts';
import { IsConstLiteralUse, IsLetConstantUse } from '../type-system/check.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { IsIntegerCount, AdoptIntegerContextOperand, AdoptLiteralOperand, UnheldLiteralOperand, type ComputedConstant } from '../type-system/arithmetic.mts';
import { displayType } from '../type-system/records.mts';
import { isDecimalObject } from '../intrinsics/Decimal.mts';
import { isRationalObject } from '../intrinsics/Rational.mts';
import { isFloat128Object } from '../intrinsics/Float128.mts';
import { ApplyStringOrNumericBinaryOperator, type BinaryOperator } from './all.mts';
import { GetValue, surroundingAgent, DeclarativeEnvironmentRecord, Throw, Value } from '#self';

/**
 * #sec-arithmetic-never-promotes: "Where one operand is a literal it takes the
 * type of the other, so a literal never forces a conversion." Literalness is a
 * property of the SOURCE TEXT, not of the value - by the time a NumericLiteral
 * has been evaluated it is an ordinary Number, indistinguishable from one that
 * arrived through a variable of the `any` type, and those two must behave
 * differently: the literal adopts the type, the `any` value is a mix and
 * throws. So the operand nodes answer the question and the answer travels with
 * the values. A parenthesized literal and a negated one are literals.
 */
/** Whether _name_ resolves to a value generic parameter in the running context. */
function isValueGenericReference(name: string): boolean {
  type Scope = { TypeParameterList?: readonly { BindingIdentifier?: { name?: string } | null, IsValueParameter?: boolean }[], OuterEnv?: unknown };
  for (let env = surroundingAgent.runningExecutionContext?.LexicalEnvironment as unknown as Scope | null; env; env = env.OuterEnv as Scope | null) {
    const parameter = env.TypeParameterList?.find((p) => p.BindingIdentifier?.name === name);
    if (parameter) return !!parameter.IsValueParameter;
    if (env instanceof DeclarativeEnvironmentRecord && (env as unknown as { bindings: { has(key: Value): boolean } }).bindings.has(Value(name))) return typeParameterBindingScopes.has(env);
  }
  // A name no environment binds may still be a type parameter, resolved
  // through the type-parameter frame of the evaluation in progress.
  const bound = currentTypeParameterFrame()?.get(name);
  return !!bound && isValueParameterBinding(bound);
}

/**
 * Whether _node_ is arithmetic over numeric constants and nothing else: a
 * numeric literal, a use of a `const` bound to a numeric constant, a constant
 * of the Math object, a sign or parentheses around one of these, or `+`, `-`,
 * `*`, `/`, `%` or `**` over two of them. These are the shapes the initializer
 * of a numeric constant may have (#sec-static-type-of-an-expression), so that
 * the expression written at a position and a `const` bound to it are one thing.
 *
 * The right operand is asked first: arithmetic nests to the left, so an
 * operand that is not a constant is usually found there at once.
 */
function isNumericConstantOperand(node: ParseNode): boolean {
  let n = node;
  for (;;) {
    switch (n.type) {
      case 'ParenthesizedExpression':
        n = n.Expression;
        continue;
      case 'UnaryExpression':
        if (n.operator !== '-' && n.operator !== '+' && n.operator !== '~') return false;
        n = n.UnaryExpression;
        continue;
      case 'NumericLiteral':
        return typeof n.value === 'number';
      case 'IdentifierReference':
        return IsConstLiteralUse(n);
      case 'MemberExpression':
        return IsConstLiteralUse(n) || isWellKnownNumericConstant(n);
      case 'ShiftExpression':
        return isNumericConstantOperand(n.AdditiveExpression) && isNumericConstantOperand(n.ShiftExpression);
      case 'BitwiseANDExpression':
      case 'BitwiseXORExpression':
      case 'BitwiseORExpression':
        return isNumericConstantOperand(n.B) && isNumericConstantOperand(n.A);
      case 'AdditiveExpression':
        return isNumericConstantOperand(n.MultiplicativeExpression) && isNumericConstantOperand(n.AdditiveExpression);
      case 'MultiplicativeExpression':
        return isNumericConstantOperand(n.ExponentiationExpression) && isNumericConstantOperand(n.MultiplicativeExpression);
      case 'ExponentiationExpression':
        return isNumericConstantOperand(n.ExponentiationExpression) && isNumericConstantOperand(n.UpdateExpression);
      default:
        return false;
    }
  }
}

export function isNumericLiteralOperand(node: ParseNode): boolean {
  let n = node;
  for (;;) {
    // A conditional and the short-circuit operators produce one of their
    // operands, and it is that operand which is or is not a literal. Read
    // from the evaluation that has just returned (`ProducingOperand`).
    if (n.type === 'ConditionalExpression' || n.type === 'LogicalORExpression'
        || n.type === 'LogicalANDExpression' || n.type === 'CoalesceExpression') {
      const produced = ProducingOperand(n);
      if (produced === n) return false;
      n = produced;
      continue;
    }
    if (n.type === 'ParenthesizedExpression') {
      n = (n as { Expression: ParseNode }).Expression;
      continue;
    }
    if (n.type === 'CommaOperator') {
      // Only the result producer adopts. Evaluation has already performed all
      // earlier operands, including their effects and abrupt completions.
      n = n.ExpressionList.at(-1)!;
      continue;
    }
    if (n.type === 'UnaryExpression' && ((n as { operator?: string }).operator === '-' || (n as { operator?: string }).operator === '+')) {
      n = (n as { UnaryExpression: ParseNode }).UnaryExpression;
      continue;
    }
    // A well-known numeric constant answers yes. `Math.PI * r` must mean what
    // `3.14159... * r` means, and the constant cannot be WRITTEN as a literal
    // that denotes it, which is the only reason a list is needed at all.
    //
    // Narrowing its `float64` value to the position's type is CORRECTLY
    // ROUNDED, not double rounding: an intermediate of 2p + 2 bits rounds
    // equivalently to rounding once, and `float64`'s 53 covers `float32`'s 50
    // and `float16`'s 24. Verified for all eight constants at both widths.
    if (n.type === 'MemberExpression' && isWellKnownNumericConstant(n)) {
      return true;
    }
    // A value generic parameter answers yes: the spec binds it to the literal
    // type of its value, so `this > N` means what `this > 1` means.
    if (n.type === 'IdentifierReference' && isValueGenericReference((n as { name: string }).name)) {
      return true;
    }
    // A `const` bound to a compile-time numeric constant answers yes: its use
    // behaves as if the initializer were written here, which is what makes
    // `const K = 3.14; K * r` mean what `3.14 * r` means.
    if ((n.type === 'IdentifierReference' || n.type === 'MemberExpression') && IsConstLiteralUse(n)) {
      return true;
    }
    // A constant expression over literals is judged as its value
    // (#sec-contextual-types, "An arithmetic expression every operand of which
    // is compile-time evaluable"), and a `const` bound to one "behaves as if
    // inlined" - so the expression written here answers as that `const` does.
    // `z * K` with `const K = 4 ** 2` took `z`'s type and `z * 4 ** 2` did not:
    // it was a Number beside a `uint32`, a TypeError where it computed, and a
    // silent *false* where it compared, `z === 2 + 1` for a `z` that is 3.
    // The bitwise operators and the shifts over constants as well: `1 << 4`,
    // `0xF0 | 0x0F`, `~0xFF`.
    if (n.type === 'AdditiveExpression' || n.type === 'MultiplicativeExpression' || n.type === 'ExponentiationExpression'
        || n.type === 'ShiftExpression' || n.type === 'BitwiseANDExpression' || n.type === 'BitwiseXORExpression' || n.type === 'BitwiseORExpression'
        || (n.type === 'UnaryExpression' && n.operator === '~')) {
      return isNumericConstantOperand(n);
    }
    return n.type === 'NumericLiteral';
  }
}

/**
 * What an operand was, asked as its evaluation returns: whether the expression
 * that produced its value is a numeric literal, and that expression, which is
 * where a literal's exact text is read. Asked of each operand before the next
 * is evaluated, since evaluating the next may evaluate this one's selecting
 * expression again.
 */
export function ReadLiteralOperand(node: ParseNode): { literal: boolean, node: ParseNode } {
  return { literal: isNumericLiteralOperand(node), node: ProducingOperand(node) };
}

/**
 * For a diagnostic: whether a literal operand's value was computed from
 * constants - a named constant, or arithmetic over constants - rather than
 * written as a numeric literal, and whether a bitwise operator or a shift
 * computed it (`ComputedConstant`). _node_ is the operand that produced the
 * value (`ReadLiteralOperand`).
 */
export function IsComputedConstantOperand(node: ParseNode): ComputedConstant | undefined {
  let n = node;
  while (n.type === 'ParenthesizedExpression' || (n.type === 'UnaryExpression' && (n.operator === '-' || n.operator === '+'))) {
    n = n.type === 'ParenthesizedExpression' ? n.Expression : n.UnaryExpression;
  }
  if (n.type === 'NumericLiteral') return undefined;
  const bitwise = (m: ParseNode | undefined, depth: number): boolean => {
    if (!m || depth > 256) return false;
    switch (m.type) {
      case 'ShiftExpression': case 'BitwiseANDExpression': case 'BitwiseXORExpression': case 'BitwiseORExpression':
        return true;
      case 'UnaryExpression':
        return m.operator === '~' || bitwise(m.UnaryExpression, depth + 1);
      case 'ParenthesizedExpression':
        return bitwise(m.Expression, depth + 1);
      case 'AdditiveExpression':
        return bitwise(m.AdditiveExpression, depth + 1) || bitwise(m.MultiplicativeExpression, depth + 1);
      case 'MultiplicativeExpression':
        return bitwise(m.MultiplicativeExpression, depth + 1) || bitwise(m.ExponentiationExpression, depth + 1);
      case 'ExponentiationExpression':
        return bitwise(m.UpdateExpression, depth + 1) || bitwise(m.ExponentiationExpression, depth + 1);
      default:
        return false;
    }
  };
  return bitwise(n, 0) ? 'bitwise' : 'arithmetic';
}

/** Whether an operand is, under its parentheses and sign and at the end of a comma, an expression that selects one of its operands. */
export function isSelectingOperand(node: ParseNode): boolean {
  let n = node;
  for (;;) {
    if (n.type === 'ParenthesizedExpression') n = n.Expression;
    else if (n.type === 'CommaOperator') n = n.ExpressionList.at(-1)!;
    else if (n.type === 'UnaryExpression' && (n.operator === '-' || n.operator === '+')) n = n.UnaryExpression;
    else break;
  }
  return n.type === 'ConditionalExpression' || n.type === 'LogicalORExpression'
    || n.type === 'LogicalANDExpression' || n.type === 'CoalesceExpression';
}

/** https://tc39.es/ecma262/#sec-evaluatestringornumericbinaryexpression */
export function* EvaluateStringOrNumericBinaryExpression(leftOperand: ParseNode.Expression, opText: BinaryOperator, rightOperand: ParseNode.Expression): ValueEvaluator {
  // 1. Let lref be the result of evaluating leftOperand.
  const lref = Q(yield* Evaluate(leftOperand));
  // 2. Let lval be ? GetValue(lref).
  let lval = Q(yield* GetValue(lref));
  const leftRead = ReadLiteralOperand(leftOperand as ParseNode);
  // 3. Let rref be the result of evaluating rightOperand.
  const rref = Q(yield* Evaluate(rightOperand));
  // 4. Let rval be ? GetValue(rref).
  let rval = Q(yield* GetValue(rref));
  const rightRead = ReadLiteralOperand(rightOperand as ParseNode);
  // Question BJ: a literal the operand beside it cannot hold is a RangeError
  // when the expression runs, where the checker did not know that operand's
  // type (#sec-arithmetic-never-promotes), as it is beside a `uint8` or a
  // `float32`. Beside a decimal, a rational, a `float128` or a complex it fell
  // to the error for operands that do not mix, and beside a `float64` to an
  // infinity. A shift distance is a count, and so is a decimal's or a
  // rational's exponent; no such type has a bitwise operator.
  const count = IsIntegerCount(opText, lval);
  if (surroundingAgent.feature('runtime-types') && !count && (leftRead.literal || rightRead.literal)
      && ['+', '-', '*', '/', '%', '**', '&', '|', '^'].includes(opText)) {
    const unheld = UnheldLiteralOperand(lval, rval, {
      left: leftRead.literal,
      right: rightRead.literal && !(opText === '**' && (isDecimalObject(lval) || isRationalObject(lval))),
      leftNode: leftRead.node,
      rightNode: rightRead.node,
    });
    if (unheld) return Throw.RangeError('$1 is not in the range of $2', Value(unheld.text), Value(displayType(unheld.type)));
  }
  // A literal or a constant operand beside an integer whose type the checker
  // did not know is the integer it writes, which past 2**53 its Number is not.
  if (surroundingAgent.feature('runtime-types') && !count && (leftRead.literal || rightRead.literal)) {
    const adopted = AdoptIntegerContextOperand(lval, rval, {
      left: leftRead.literal, right: rightRead.literal, leftNode: leftRead.node, rightNode: rightRead.node,
    });
    if (adopted) {
      lval = adopted.left;
      rval = adopted.right;
    }
  }
  // Question BA: beside a decimal, a rational or a `float128` the checker did
  // not know, a literal operand is that type's value of its digits when the
  // expression runs, as it is beside a typed integer and a complex, and as the
  // checker reads it where the type is known (#sec-arithmetic-never-promotes).
  // An exponent of a decimal or a rational is a count and is taken as written
  // (#sec-integer-operations), as the checker takes it; a `float128` has a
  // real power, and the base of a power takes its exponent's type.
  const objectNumeric = (v: Value) => isDecimalObject(v) || isRationalObject(v) || isFloat128Object(v);
  const adoptsAtRunTime = opText === '**'
    ? (rightRead.literal && isFloat128Object(lval)) || (leftRead.literal && objectNumeric(rval))
    : !['<<', '>>', '>>>'].includes(opText) && (objectNumeric(lval) || objectNumeric(rval));
  if (surroundingAgent.feature('runtime-types') && (leftRead.literal || rightRead.literal) && adoptsAtRunTime) {
    const adopted = AdoptLiteralOperand(lval, rval, {
      left: leftRead.literal, right: rightRead.literal, leftNode: leftRead.node, rightNode: rightRead.node,
    });
    if (adopted) {
      lval = adopted.left;
      rval = adopted.right;
    }
  }
  // 5. Return ? ApplyStringOrNumericBinaryOperator(lval, opText, rval).
  return Q(yield* ApplyStringOrNumericBinaryOperator(lval, opText, rval, {
    left: leftRead.literal,
    right: rightRead.literal,
    // For the diagnostic only: a `let` bound to a numeric constant does not
    // adopt, deliberately, but it is the one failure with a one-word fix.
    leftLetConst: IsLetConstantUse(leftOperand as object),
    rightLetConst: IsLetConstantUse(rightOperand as object),
    leftComputed: leftRead.literal ? IsComputedConstantOperand(leftRead.node) : undefined,
    rightComputed: rightRead.literal ? IsComputedConstantOperand(rightRead.node) : undefined,
    leftNode: leftRead.literal ? leftRead.node : undefined,
    rightNode: rightRead.literal ? rightRead.node : undefined,
  }, contextualTypeFor(leftOperand.parent)));
}

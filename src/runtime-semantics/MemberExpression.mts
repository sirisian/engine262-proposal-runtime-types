import { Evaluate } from '../evaluator.mts';
import { Q, X } from '../completion.mts';
import { OutOfRange } from '../utils/language.mts';
import { StringValue } from '../static-semantics/all.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { ReadsTypeMember } from '../type-system/check.mts';
import { TypeObjectOfDenotation } from '../type-system/intern.mts';
import { DereferenceReferenceValue } from '../abstract-ops/reference-operations.mts';
import {
  EvaluatePropertyAccessWithExpressionKey,
  EvaluatePropertyAccessWithIdentifierKey,
} from './all.mts';
import {
  EnsureCompletion, EvaluateResultValue, RetainPropertyReceiver, GetValue, MakePrivateReference, ReferenceRecord, surroundingAgent,
} from '#self';
import type { PlainEvaluator } from '#self';

/** https://tc39.es/ecma262/#sec-property-accessors-runtime-semantics-evaluation */
//   MemberExpression : MemberExpression `[` Expression `]`
//   CallExpression : CallExpression `[` Expression `]`
function* Evaluate_MemberExpression_Expression(node: ParseNode.MemberExpression): PlainEvaluator<ReferenceRecord> {
  const { strict, MemberExpression, Expression } = node;
  // 1. Let baseReference be the result of evaluating |MemberExpression|.
  const baseResult = EnsureCompletion(yield* EvaluateResultValue(MemberExpression, node.LocationPath));
  if (baseResult.Type !== 'normal') return baseResult;
  // 2. Let baseValue be ? GetValue(baseReference).
  // proposal-runtime-types (references extension): the base of a property
  // access is a position that consumes a value, so a reference value that
  // reaches it decays to its referent before the access is built.
  const baseValue = Q(yield* DereferenceReferenceValue(baseResult.Value));
  // 3. If the code matched by this |MemberExpression| is strict mode code, let strict be true; else let strict be false.
  // 4. Return ? EvaluatePropertyAccessWithExpressionKey(baseValue, |Expression|, strict).
  const reference = Q(yield* EvaluatePropertyAccessWithExpressionKey(baseValue, Expression!, strict));
  return RetainPropertyReceiver(baseResult, reference);
}

/** https://tc39.es/ecma262/#sec-property-accessors-runtime-semantics-evaluation */
//   MemberExpression : MemberExpression `.` IdentifierName
//   CallExpression : CallExpression `.` IdentifierName
function* Evaluate_MemberExpression_IdentifierName(node: ParseNode.MemberExpression): PlainEvaluator<ReferenceRecord> {
  const { strict, MemberExpression, IdentifierName } = node;
  // 1. Let baseReference be the result of evaluating |MemberExpression|.
  const baseResult = EnsureCompletion(yield* EvaluateResultValue(MemberExpression, node.LocationPath));
  if (baseResult.Type !== 'normal') return baseResult;
  // 2. Let baseValue be ? GetValue(baseReference).
  // proposal-runtime-types (references extension): see the expression-key
  // form above; the base of the access decays.
  const baseValue = Q(yield* DereferenceReferenceValue(baseResult.Value));
  // 3. If the code matched by this |MemberExpression| is strict mode code, let strict be true; else let strict be false.
  // 4. Return ! EvaluatePropertyAccessWithIdentifierKey(baseValue, |IdentifierName|, strict).
  const reference = X(EvaluatePropertyAccessWithIdentifierKey(baseValue, IdentifierName!, strict));
  // proposal-runtime-types #sec-layout-properties: a value typed `type` answers
  // for its type, where a class can have a static member of the same name.
  if (ReadsTypeMember(node) && TypeObjectOfDenotation(baseValue)) {
    return new ReferenceRecord({ ...reference, Base: surroundingAgent.intrinsic('%Type.prototype%'), ThisValue: baseValue });
  }
  return RetainPropertyReceiver(baseResult, reference);
}

/** https://tc39.es/ecma262/#sec-property-accessors-runtime-semantics-evaluation */
//   MemberExpression : MemberExpression `.` PrivateIdentifier
//   CallExpression : CallExpression `.` PrivateIdentifier
function* Evaluate_MemberExpression_PrivateIdentifier({ MemberExpression, PrivateIdentifier }: ParseNode.MemberExpression): PlainEvaluator<ReferenceRecord> {
  // 1. Let baseReference be the result of evaluating MemberExpression.
  const baseReference = Q(yield* Evaluate(MemberExpression));
  // 2. Let baseValue be ? GetValue(baseReference).
  const baseValue = Q(yield* GetValue(baseReference));
  // 3. Let fieldNameString be the StringValue of PrivateIdentifier.
  const fieldNameString = StringValue(PrivateIdentifier!);
  // 4. Return ! MakePrivateReference(bv, fieldNameString).
  return X(MakePrivateReference(baseValue, fieldNameString));
}

/** https://tc39.es/ecma262/#sec-property-accessors-runtime-semantics-evaluation */
//   MemberExpression :
//     MemberExpression `[` Expression `]`
//     MemberExpression `.` IdentifierName
//   CallExpression :
//     CallExpression `[` Expression `]`
//     CallExpression `.` IdentifierName
export function Evaluate_MemberExpression(MemberExpression: ParseNode.MemberExpression) {
  switch (true) {
    case !!MemberExpression.Expression:
      return Evaluate_MemberExpression_Expression(MemberExpression);
    case !!MemberExpression.IdentifierName:
      return Evaluate_MemberExpression_IdentifierName(MemberExpression);
    case !!MemberExpression.PrivateIdentifier:
      return Evaluate_MemberExpression_PrivateIdentifier(MemberExpression);
    default:
      throw OutOfRange.nonExhaustive(MemberExpression);
  }
}

import { JSStringValue, NumberValue, ObjectValue, ReferenceRecord, TypedNumberValue, Value } from '../value.mts';
import { CheckedConvertValue } from '../abstract-ops/runtime-types.mts';
import { pushContextualType, popContextualType, contextualTypeFor, SetPendingCalleeContext } from '../type-system/runtime.mts';
import { HasStoreConstants } from '../type-system/check.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { displayType, UnderlyingOf } from '../type-system/records.mts';
import { DeclarativeEnvironmentRecord, GlobalEnvironmentRecord, ObjectEnvironmentRecord } from '../execution-context/Environment.mts';
import { Q, X, EnsureCompletion, NormalCompletion } from '../completion.mts';
import {
  IsAnonymousFunctionDefinition,
  IsIdentifierRef,
  type DestructuringParseNode,
  type FunctionDeclaration,
} from '../static-semantics/all.mts';
import { Evaluate, type ValueEvaluator } from '../evaluator.mts';
import { OutOfRange } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { ConstructionSelectionsOf, EvaluateResultValue, ForwardConstructView, GetResultValue } from '../type-system/result-dependencies.mts';
import { TransferTypeResultContext } from '../type-system/type-result-context.mts';
import { TupleBackingLength, TupleStorageTypeAt, type TupleStorageShape } from '../type-system/tuple-storage.mts';
import { isArrayIndex } from '../abstract-ops/all.mts';
import { DeclaredProxyMemberType } from '../abstract-ops/proxy-objects.mts';
import { ArraySpanBackingOf } from '../abstract-ops/array-view.mts';
import { AdoptIntegerContextOperand, AdoptLiteralOperand, RangeOperandText, UnheldLiteralOperand } from '../type-system/arithmetic.mts';
import { isDecimalObject } from '../intrinsics/Decimal.mts';
import { isRationalObject } from '../intrinsics/Rational.mts';
import { isFloat128Object } from '../intrinsics/Float128.mts';
import { isComplexObject } from '../intrinsics/Complex.mts';
import {
  NamedEvaluation,
  ApplyStringOrNumericBinaryOperator,
  DestructuringAssignmentEvaluation,
} from './all.mts';
import { copiesOnBinding } from './LexicalDeclaration.mts';
import { IsComputedConstantOperand, isNumericLiteralOperand } from './EvaluateStringOrNumericBinaryExpression.mts';
import {
  Call,
  GetValue,
  LookupClassOperator,
  PutValue,
  CopyValueClassInstance,
  LocationOfAssignmentTarget,
  ToBoolean,
  surroundingAgent,
  Throw,
} from '#self';


/** https://tc39.es/ecma262/#sec-destructuring-assignment */
export function refineLeftHandSideExpression(node: ParseNode.ArrayLiteral | ParseNode.ObjectLiteral | ParseNode.PropertyDefinition | ParseNode.MemberExpression | ParseNode.CoverInitializedName | ParseNode.AssignmentExpression | ParseNode.Elision | ParseNode.IdentifierReference | ParseNode.ElementListElement | DestructuringParseNode | ParseNode.Expression, type?: 'array' | 'object'): ParseNode.AssignmentPattern {
  switch (node.type) {
    case 'ArrayLiteral': {
      const refinement: ParseNode.ArrayAssignmentPattern = {
        type: 'ArrayAssignmentPattern',
        AssignmentElementList: [],
        AssignmentRestElement: undefined,
      };
      node.ElementList.forEach((n) => {
        switch (n.type) {
          case 'SpreadElement':
            refinement.AssignmentRestElement = {
              ...n,
              type: 'AssignmentRestElement',
              AssignmentExpression: n.AssignmentExpression,
            };
            break;
          case 'ArrayLiteral':
          case 'ObjectLiteral':
            refinement.AssignmentElementList.push({
              type: 'AssignmentElement',
              DestructuringAssignmentTarget: n,
              Initializer: null,
            });
            break;
          default:
            refinement.AssignmentElementList.push(refineLeftHandSideExpression(n, 'array'));
            break;
        }
      });
      return refinement;
    }
    case 'ObjectLiteral': {
      const refined: ParseNode.ObjectAssignmentPattern = {
        type: 'ObjectAssignmentPattern',
        AssignmentPropertyList: [],
        AssignmentRestProperty: undefined,
      };
      node.PropertyDefinitionList.forEach((p) => {
        if ((p as ParseNode.PropertyDefinition).PropertyName === null && (p as ParseNode.PropertyDefinition).AssignmentExpression) {
          refined.AssignmentRestProperty = {
            type: 'AssignmentRestProperty',
            DestructuringAssignmentTarget: (p as ParseNode.PropertyDefinition).AssignmentExpression,
          };
        } else {
          refined.AssignmentPropertyList.push(refineLeftHandSideExpression(p as ParseNode.PropertyDefinition, 'object'));
        }
      });
      return refined;
    }
    case 'PropertyDefinition':
      // proposal-runtime-types: a `ref` member carries its target through to the
      // pattern, where the evaluation borrows the property's LOCATION rather
      // than reading its value.
      if ((node as unknown as { RefTarget?: unknown }).RefTarget) {
        return {
          type: 'AssignmentProperty',
          PropertyName: node.PropertyName,
          RefTarget: (node as unknown as { RefTarget?: unknown }).RefTarget,
          AssignmentElement: {
            type: 'AssignmentElement',
            DestructuringAssignmentTarget: (node as unknown as { RefTarget: ParseNode.AssignmentExpressionOrHigher }).RefTarget,
            Initializer: undefined,
          },
        } as never;
      }
      return {
        type: 'AssignmentProperty',
        PropertyName: node.PropertyName,
        AssignmentElement: node.AssignmentExpression.type === 'AssignmentExpression'
          ? {
            type: 'AssignmentElement',
            DestructuringAssignmentTarget: node.AssignmentExpression.LeftHandSideExpression,
            Initializer: node.AssignmentExpression.AssignmentExpression,
          }
          : {
            type: 'AssignmentElement',
            DestructuringAssignmentTarget: node.AssignmentExpression,
            Initializer: undefined,
          },
      };
    case 'IdentifierReference':
      if (type === 'array') {
        return {
          type: 'AssignmentElement',
          DestructuringAssignmentTarget: node,
          Initializer: undefined,
        };
      } else {
        return {
          type: 'AssignmentProperty',
          IdentifierReference: node,
          Initializer: undefined,
        };
      }
    case 'MemberExpression':
    case 'SuperProperty':
    // proposal-runtime-types #sec-location-consuming-contexts: a call that
    // returns a borrow is a valid target, so an array pattern refines one the
    // way it refines a member access - as an element whose target is the call.
    // Without this the pattern kept a raw CallExpression in its element list
    // and the evaluation had no case for it.
    case 'CallExpression':
      return {
        type: 'AssignmentElement',
        DestructuringAssignmentTarget: node,
        Initializer: undefined,
      };
    case 'CoverInitializedName':
      return {
        type: 'AssignmentProperty',
        IdentifierReference: node.IdentifierReference,
        Initializer: node.Initializer,
      };
    case 'AssignmentExpression':
      return {
        type: 'AssignmentElement',
        DestructuringAssignmentTarget: node.LeftHandSideExpression,
        Initializer: node.AssignmentExpression,
      };
    case 'Elision':
      return node;
    case 'ParenthesizedExpression':
      return refineLeftHandSideExpression(node.Expression, type);
    default:
      throw OutOfRange.nonExhaustive(node.type);
  }
}

/** https://tc39.es/ecma262/#sec-assignment-operators-runtime-semantics-evaluation */
//   AssignmentExpression :
//     LeftHandSideExpression `=` AssignmentExpression
//     LeftHandSideExpression AssignmentOperator AssignmentExpression
//     LeftHandSideExpression `&&=` AssignmentExpression
//     LeftHandSideExpression `||=` AssignmentExpression
//     LeftHandSideExpression `??=` AssignmentExpression
/**
 * Whether an assignment target names TYPED STORAGE, which holds a value type
 * class instance inline and therefore copies into it.
 *
 * #sec-value-type-copying: "storing into a field or an array element". A typed
 * class field carries its declared type in [[TypedProperties]] and a typed
 * array its element type in [[TypedElement]]; a plain object's property and a
 * plain array's element carry neither and hold a reference.
 *
 * A binding target - one whose base is an Environment Record rather than a
 * value - is not a store into an object at all. It is the assignment half of
 * "assigning to one" and always copies.
 */
function isTypedStorageTarget(reference: unknown): boolean {
  const ref = reference as {
    ReferencedName?: unknown,
    Base?: unknown,
  } | undefined;
  const base = ref?.Base;
  if (!(base instanceof ObjectValue)) {
    // A binding, not a property store.
    return true;
  }
  if ((base as { TypedElement?: unknown }).TypedElement !== undefined) {
    return true;
  }
  const name = ref?.ReferencedName;
  const key = name instanceof JSStringValue ? name.stringValue() : name;
  return (base as { TypedProperties?: Map<unknown, unknown> })
    .TypedProperties?.has(key) === true;
}

/**
 * proposal-runtime-types #sec-contextual-types: "the right operand of an
 * assignment whose target has a declared type" takes that type as its
 * contextual type. The declared type is wherever the boundary that will check
 * the store reads it from: a binding's [[declaredType]] (Environment.mts
 * SetMutableBinding), a typed field's [[TypedProperties]] entry
 * (objects.mts, the typed-store branch), a private field's Private Name, or the
 * global object's [[TypedProperties]] for a global `let`. Null where the target
 * declares none, so a position requiring nothing pushes nothing.
 *
 * Read BEFORE the right operand runs, which is the whole point: a bare
 * construction on the right - `this.b = new Box(1)` at `b: Box.<uint8>` -
 * binds its parameters from the context first (#sec-constructing-a-generic-class), and the checker
 * already reads the same row for the same node.
 */
function declaredTypeOfTarget(lref: unknown, seen = new Set<unknown>()): TypeRecord | null {
  if (seen.has(lref)) return null;
  seen.add(lref);
  const ref = lref as { Base?: unknown, ReferencedName?: unknown, ThisValue?: unknown } | undefined;
  const base = ref?.ThisValue ?? ref?.Base;
  const name = ref?.ReferencedName;
  // Numeric primitive keys have a side-effect-free spelling. Do not invoke
  // ToPropertyKey on an object here: the existing store owns that conversion.
  const key = name instanceof JSStringValue ? name.stringValue()
    : name instanceof NumberValue || name instanceof TypedNumberValue ? String((name as NumberValue | TypedNumberValue).value) : name;
  if (base instanceof ObjectValue) {
    const typed = (base as { TypedProperties?: Map<unknown, { TypeRecord?: TypeRecord }> }).TypedProperties?.get(key);
    if (typed?.TypeRecord) {
      return typed.TypeRecord;
    }
    if (typeof key === 'string' && isArrayIndex(Value(key))) {
      const span = ArraySpanBackingOf(base);
      if (span) return declaredTypeOfTarget({ Base: span.Source,
        ReferencedName: Value(String(span.Offset + Number(key))) }, seen);
      const storage = base as { TypedTuple?: TupleStorageShape, TypedElement?: TypeRecord };
      if (storage.TypedTuple) {
        const index = Number(key);
        return TupleStorageTypeAt(storage.TypedTuple, index, Math.max(TupleBackingLength(base), index + 1)) ?? null;
      }
      if (storage.TypedElement) return storage.TypedElement;
    }
    const proxyTarget = (base as { ProxyTarget?: ObjectValue }).ProxyTarget;
    if (proxyTarget && (typeof key === 'string' || name instanceof Value)) {
      const declared = DeclaredProxyMemberType(base as { RuntimeType?: TypeRecord }, proxyTarget,
        typeof key === 'string' ? Value(key) : name as Value);
      if (declared) return declared;
    }
    const privateType = (name as { TypeObject?: { TypeRecord?: TypeRecord } } | undefined)?.TypeObject?.TypeRecord;
    return privateType ?? null;
  }
  if (typeof key !== 'string') {
    return null;
  }
  const fromDeclarative = (env: DeclarativeEnvironmentRecord): TypeRecord | null => {
    const binding = env.bindings.get(Value(key) as JSStringValue) as { declaredType?: unknown, refLocation?: ReferenceRecord } | undefined;
    return (binding?.declaredType as TypeRecord | undefined)
      ?? (binding?.refLocation ? declaredTypeOfTarget(binding.refLocation, seen) : null);
  };
  const fromObjectRecord = (env: ObjectEnvironmentRecord): TypeRecord | null => {
    const typed = (env.BindingObject as { TypedProperties?: Map<unknown, { TypeRecord?: TypeRecord }> }).TypedProperties?.get(key);
    return typed?.TypeRecord ?? null;
  };
  if (base instanceof DeclarativeEnvironmentRecord) {
    return fromDeclarative(base);
  }
  if (base instanceof GlobalEnvironmentRecord) {
    return fromDeclarative(base.DeclarativeRecord) ?? fromObjectRecord(base.ObjectRecord);
  }
  if (base instanceof ObjectEnvironmentRecord) {
    return fromObjectRecord(base);
  }
  return null;
}

/** Capture the producing completion without admitting before PutValue. */
function* assignmentResult(target: unknown, left: ParseNode, right: ParseNode.AssignmentExpressionOrHigher): ValueEvaluator {
  if (surroundingAgent.feature('runtime-types')) {
    const storeType = HasStoreConstants(right) ? () => declaredTypeOfTarget(target) : undefined;
    pushContextualType(declaredTypeOfTarget(target), right, storeType);
  }
  try {
    if (IsAnonymousFunctionDefinition(right) && IsIdentifierRef(left)) {
      return yield* NamedEvaluation(right as FunctionDeclaration, (target as ReferenceRecord).ReferencedName as JSStringValue);
    }
    return yield* EvaluateResultValue(right);
  } finally {
    if (surroundingAgent.feature('runtime-types')) popContextualType();
  }
}

// The expression yields the selected value. Its constructor view belongs
// to that result alone, never to a subsequent read of the destination.
function selectedAssignmentResult(from: NormalCompletion<Value>, value: Value) {
  const result = TransferTypeResultContext(from, NormalCompletion(value));
  if (from.Value === value) ForwardConstructView(from, result);
  return result;
}

export function* Evaluate_AssignmentExpression({
  LeftHandSideExpression, AssignmentOperator, AssignmentExpression,
}: ParseNode.AssignmentExpression): ValueEvaluator {
  if (AssignmentOperator === '=') {
    // 1. If LeftHandSideExpression is neither an ObjectLiteral nor an ArrayLiteral, then
    if (LeftHandSideExpression.type !== 'ObjectLiteral' && LeftHandSideExpression.type !== 'ArrayLiteral') {
      // a. Let lref be the result of evaluating LeftHandSideExpression.
      const lref = Q(LocationOfAssignmentTarget(LeftHandSideExpression, Q(yield* Evaluate(LeftHandSideExpression))));
      Q(lref);
      const result = EnsureCompletion(yield* assignmentResult(lref, LeftHandSideExpression, AssignmentExpression));
      if (result.Type !== 'normal') return result;
      let rval = result.Value;
      // #sec-value-type-copying: "assigning to one" is a COPY site, by the same
      // rule as at a binding - a NAME or a READ on the right denotes an existing
      // value and copies; a construction or a call produces one and does not.
      //
      // Measured before this: `_b_ = _a_` copied where `_b_` was ANNOTATED and
      // aliased where it was not, the annotation's boundary having been doing
      // the work. That is the elision hazard this turns on: a
      // boundary may be skipped, so a copy resting on one is a copy that
      // sometimes does not happen.
      //
      // Placed at the SIMPLE-assignment `PutValue`. A first attempt put it at
      // the one below, which serves DESTRUCTURING - the two look alike and only
      // one of them runs for `_b_ = _a_`.
      // Copy only into TYPED STORAGE. #sec-value-type-copying's position
      // list names "storing into a FIELD or an array element", and a plain
      // object's property is neither - it holds a reference, as it does for
      // every other object.
      //
      // This narrows an earlier version that copied on any assignment whose
      // right-hand side named a value type class instance. That read the
      // clause's opening sentence, "ASSIGNING a value of a value type ... copies
      // it", which conditions on the VALUE; the position list conditions on the
      // DESTINATION, and the two disagree. The measured consequence was that
      // `_o_.p = _a_` copied while `const _o_ = { p: _a_ }`, `_m_.set(_k_, _a_)`
      // and `_arr_.push(_a_)` all aliased - one spelling of "put this value in
      // that object" behaving differently from the rest, which is where the
      // rule had been implemented rather than what it says.
      if (copiesOnBinding(AssignmentExpression) && isTypedStorageTarget(lref)) {
        rval = Q(yield* CopyValueClassInstance(rval));
      }
      // e. Perform ? PutValue(lref, rval).
      Q(yield* PutValue(lref, rval, ConstructionSelectionsOf(result)));
      // f. Return rval.
      // The expression produces the selected RHS; the stored slot itself
      // acquires no alias provenance or additional admitted-value contract.
      return selectedAssignmentResult(result, rval);
    }
    // 2. Let assignmentPattern be the AssignmentPattern that is covered by LeftHandSideExpression.
    const assignmentPattern = refineLeftHandSideExpression(LeftHandSideExpression);
    // 3. Evaluate AssignmentExpression and get its value.
    const result = EnsureCompletion(yield* EvaluateResultValue(AssignmentExpression));
    if (result.Type !== 'normal') return result;
    const rval = result.Value;
    // 4. Perform ? DestructuringAssignmentEvaluation of assignmentPattern using rval as the argument.
    Q(yield* DestructuringAssignmentEvaluation(assignmentPattern as ParseNode.ObjectAssignmentPattern | ParseNode.ArrayAssignmentPattern, rval));
    // 5. Return rval.
    return selectedAssignmentResult(result, rval);
  } else if (AssignmentOperator === '&&=') {
    // 1. Let lref be the result of evaluating LeftHandSideExpression.
    const lref = Q(LocationOfAssignmentTarget(LeftHandSideExpression, Q(yield* Evaluate(LeftHandSideExpression))));
    // 2. Let lval be ? GetValue(lref).
    const left = EnsureCompletion(yield* GetResultValue(NormalCompletion(lref)));
    if (left.Type !== 'normal') return left;
    const lval = left.Value;
    // 3. Let lbool be ! ToBoolean(lval).
    const lbool = X(ToBoolean(lval));
    // 4. If lbool is false, return lval.
    if (lbool === Value.false) {
      return selectedAssignmentResult(left, lval);
    }
    const result = EnsureCompletion(yield* assignmentResult(lref, LeftHandSideExpression, AssignmentExpression));
    if (result.Type !== 'normal') return result;
    const rval = result.Value;
    // Admission remains at the ordinary store, after the selected RHS.
    Q(yield* PutValue(lref, rval, ConstructionSelectionsOf(result)));
    // 8. Return rval.
    return selectedAssignmentResult(result, rval);
  } else if (AssignmentOperator === '||=') {
    // 1. Let lref be the result of evaluating LeftHandSideExpression.
    const lref = Q(LocationOfAssignmentTarget(LeftHandSideExpression, Q(yield* Evaluate(LeftHandSideExpression))));
    // 2. Let lval be ? GetValue(lref).
    const left = EnsureCompletion(yield* GetResultValue(NormalCompletion(lref)));
    if (left.Type !== 'normal') return left;
    const lval = left.Value;
    // 3. Let lbool be ! ToBoolean(lval).
    const lbool = X(ToBoolean(lval));
    // 4. If lbool is true, return lval.
    if (lbool === Value.true) {
      return selectedAssignmentResult(left, lval);
    }
    const result = EnsureCompletion(yield* assignmentResult(lref, LeftHandSideExpression, AssignmentExpression));
    if (result.Type !== 'normal') return result;
    const rval = result.Value;
    // Admission remains at the ordinary store, after the selected RHS.
    Q(yield* PutValue(lref, rval, ConstructionSelectionsOf(result)));
    // 8. Return rval.
    return selectedAssignmentResult(result, rval);
  } else if (AssignmentOperator === '??=') {
    // 1.Let lref be the result of evaluating LeftHandSideExpression.
    const lref = Q(LocationOfAssignmentTarget(LeftHandSideExpression, Q(yield* Evaluate(LeftHandSideExpression))));
    // 2. Let lval be ? GetValue(lref).
    const left = EnsureCompletion(yield* GetResultValue(NormalCompletion(lref)));
    if (left.Type !== 'normal') return left;
    const lval = left.Value;
    // 3. If lval is not undefined nor null, return lval.
    if (lval !== Value.undefined && lval !== Value.null) {
      return selectedAssignmentResult(left, lval);
    }
    const result = EnsureCompletion(yield* assignmentResult(lref, LeftHandSideExpression, AssignmentExpression));
    if (result.Type !== 'normal') return result;
    const rval = result.Value;
    // Admission remains at the ordinary store, after the selected RHS.
    Q(yield* PutValue(lref, rval, ConstructionSelectionsOf(result)));
    // 7. Return rval.
    return selectedAssignmentResult(result, rval);
  } else {
    // 1. Let lref be the result of evaluating LeftHandSideExpression.
    const lref = Q(LocationOfAssignmentTarget(LeftHandSideExpression, Q(yield* Evaluate(LeftHandSideExpression))));
    // 2. Let lval be ? GetValue(lref).
    const lval = Q(yield* GetValue(lref));
    // 3. Let rref be the result of evaluating AssignmentExpression.
    const rref = Q(yield* Evaluate(AssignmentExpression));
    // 4. Let rval be ? GetValue(rref).
    const rval = Q(yield* GetValue(rref));
    // 5. Let assignmentOpText be the source text matched by AssignmentOperator.
    const assignmentOpText = AssignmentOperator;
    // proposal-runtime-types (operatoroverloading.md): an explicit compound
    // assignment operator declared on the left operand's class updates the
    // receiver and returns the result, taking precedence over the desugaring to
    // the binary operator below. A value type uses this to update in place.
    if (surroundingAgent.feature('runtime-types') && lval instanceof ObjectValue) {
      const compoundOp = LookupClassOperator(lval, assignmentOpText);
      if (compoundOp) {
        // THE BINDING IS NOT REASSIGNED. operatoroverloading.md: compound
        // assignments "are invoked as method calls on the left-hand side. The
        // binding itself is never reassigned, so THEY WORK ON `const` BINDINGS,
        // and the value of the expression `a += b` is whatever the operator
        // returns, allowing operators to return `this` for chaining."
        //
        // Writing the result back made `a += b` a reassignment, so a `const`
        // binding threw "Assignment to constant variable" - the one thing the
        // design calls out as working. A value type uses this form precisely to
        // update in place, and the bindings holding such a value are usually
        // `const`, so the form was unavailable exactly where it was meant to be
        // used.
        //
        // Only the EXPLICIT operator takes this path. The desugaring below,
        // where a class declares `operator+` and not `operator+=`, is a genuine
        // reassignment - `a = a + b` - and keeps its PutValue, because
        // `operator+` returns a new value rather than updating the receiver.
        // That is why one form works on a `const` binding and the other does
        // not, and it is a difference the author of the class chooses.
        SetPendingCalleeContext(contextualTypeFor(LeftHandSideExpression.parent));
        try {
          return Q(yield* Call(compoundOp, lval, [rval]));
        } finally {
          SetPendingCalleeContext(undefined);
        }
      }
    }
    // 6. Let opText be the sequence of Unicode code points associated with assignmentOpText in the following table:
    const opText = ({
      '**=': '**',
      '*=': '*',
      '/=': '/',
      '%=': '%',
      '+=': '+',
      '-=': '-',
      '<<=': '<<',
      '>>=': '>>',
      '>>>=': '>>>',
      '&=': '&',
      '^=': '^',
      '|=': '|',
    } as const)[assignmentOpText];
    // #sec-vector-comparisons' sibling rule for scalars: "an operand of a binary
    // operator whose other operand has a known value type" takes that type. The
    // DESUGARED spelling gets this - `a = a + 1` at a `uint8` propagates the
    // literal and yields 1 - and the compound spelling did not, so `a += 1` was
    // a TypeError, "a value of the number type and a uint.<8> are different
    // numeric types". Not a missing error: a CORRECT PROGRAM REFUSED, and the
    // form is the one a typed counter is written with.
    //
    // The conversion is the ordinary one, so it range-checks: `a += 300` at a
    // `uint8` is still refused, and now for the reason the desugaring gives
    // rather than for the operands failing to mix.
    //
    // Question BJ: a literal the target cannot hold is the RangeError it is in
    // `a = a + 1e309`. A shift distance is a count, and so is a decimal's or a
    // rational's exponent.
    if (surroundingAgent.feature('runtime-types') && ['+', '-', '*', '/', '%', '**'].includes(opText)
        && isNumericLiteralOperand(AssignmentExpression) && !(opText === '**' && (isDecimalObject(lval) || isRationalObject(lval)))) {
      const unheld = UnheldLiteralOperand(lval, rval, { left: false, right: true, rightNode: AssignmentExpression });
      if (unheld) return Throw.RangeError('$1 is not in the range of $2', Value(unheld.text), Value(displayType(unheld.type)));
    }
    let operand = rval;
    // An exponent and a shift distance beside an integer target are counts,
    // which a Number holding an integer gives as written (Question AQ), so
    // `a **= 300` at a `uint8` is `a = a ** 300` and `a <<= 9` is `a << 9`.
    // Converting the count into the target's type refused the first and
    // could change the second.
    const countBesideInteger = lval instanceof TypedNumberValue && rval instanceof NumberValue && !(rval instanceof TypedNumberValue)
      && (opText === '**' || opText === '<<' || opText === '>>' || opText === '>>>')
      && ((record: TypeRecord) => record.Kind === 'primitive' && (record.Name === 'int' || record.Name === 'uint'))(UnderlyingOf(lval.TypeRecord as TypeRecord));
    // A constant operand is the integer it writes, as it is beside the integer
    // in `x + c` (`AdoptIntegerContextOperand`): past 2**53 the Number it
    // evaluated to is another value, and `x += 2 ** 53 + 1` for a `uint64` held
    // by an untyped `x` added ...992 where `x + (2 ** 53 + 1)` adds ...993.
    const exact = !countBesideInteger && lval instanceof TypedNumberValue && rval instanceof NumberValue && !(rval instanceof TypedNumberValue)
      && isNumericLiteralOperand(AssignmentExpression)
      ? AdoptIntegerContextOperand(lval, rval, { left: false, right: true, rightNode: AssignmentExpression }) : undefined;
    if (countBesideInteger) {
      operand = rval;
    } else if (exact) {
      operand = exact.right;
    } else if (lval instanceof TypedNumberValue && rval instanceof NumberValue && !(rval instanceof TypedNumberValue)) {
      // CHECKED, so a value the type cannot hold is a RangeError rather than a
      // silent wrap: the plain conversion took `a += 300` at a `uint8` to 44,
      // which is the truncation the design refuses everywhere else.
      const converted = EnsureCompletion(yield* CheckedConvertValue(rval, (lval as { TypeRecord: unknown }).TypeRecord as never));
      // A constant computed where no type is declared, as `x += 7 / 2` in
      // untyped code is, says so, as the binary operator's refusal does
      // (TypedOperandType): a declared type would have read it differently.
      if (converted.Type === 'throw' && isNumericLiteralOperand(AssignmentExpression)) {
        const computed = IsComputedConstantOperand(AssignmentExpression);
        const held = Number((rval as unknown as { value: number }).value);
        if (computed === 'bitwise' || (computed === 'arithmetic' && !Number.isInteger(held))) {
          return Throw.RangeError('$1 is not in the range of $2; no type is declared where this constant is written, so it was computed as a number',
            rval, Value(displayType((lval as { TypeRecord: TypeRecord }).TypeRecord)));
        }
        // Named as it is written, as the binary operator's refusal names it.
        const refusal = converted.Value;
        if (refusal instanceof ObjectValue && (refusal as unknown as { Prototype?: unknown }).Prototype === surroundingAgent.intrinsic('%RangeError.prototype%')) {
          return Throw.RangeError('$1 is not in the range of $2', Value(RangeOperandText(AssignmentExpression, held)), Value(displayType((lval as { TypeRecord: TypeRecord }).TypeRecord)));
        }
      }
      operand = Q(converted);
    } else if (lval.type === 'Vector' && rval instanceof NumberValue && !(rval instanceof TypedNumberValue)) {
      // #sec-operator-results, #sec-vector-lanes: beside a vector, the literal
      // the desugaring propagates takes the LANE type, and the lane-typed
      // scalar then broadcasts - so `v *= 2` means what `v = v * 2` does.
      const lane = ((lval as unknown as { TypeRecord?: { Arguments?: readonly unknown[] } }).TypeRecord?.Arguments ?? [])[0];
      if (lane && typeof lane === 'object') operand = Q(yield* CheckedConvertValue(rval, lane as never));
    } else if (rval instanceof TypedNumberValue && lval instanceof NumberValue && !(lval instanceof TypedNumberValue)) {
      // The mirror, for an operator whose left operand is the untyped one. A
      // compound assignment's target is the left operand, so this arises only
      // where the target itself is untyped and holds a Number.
      operand = rval;
    } else if ((isDecimalObject(lval) || isRationalObject(lval) || isFloat128Object(lval) || isComplexObject(lval))
        && rval instanceof NumberValue && isNumericLiteralOperand(AssignmentExpression)
        && !['<<', '>>', '>>>'].includes(opText) && !(opText === '**' && (isDecimalObject(lval) || isRationalObject(lval)))) {
      // Question BA: a literal beside a decimal, a rational, a `float128` or a
      // complex target takes the target's type from its digits, as it does in
      // `a = a + 1`, which already ran; `a += 1` refused the Number. A
      // decimal's or a rational's exponent is a count, taken as written.
      const adopted = AdoptLiteralOperand(lval, rval, { left: false, right: true, rightNode: AssignmentExpression });
      if (adopted) operand = adopted.right;
    }
    // 7. Let r be ApplyStringOrNumericBinaryOperator(lval, opText, rval).
    const r = Q(yield* ApplyStringOrNumericBinaryOperator(lval, opText, operand));
    // 8. Perform ? PutValue(lref, r).
    Q(yield* PutValue(lref, r));
    // 9. Return r.
    return r;
  }
}

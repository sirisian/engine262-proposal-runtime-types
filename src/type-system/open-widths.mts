import { Throw } from '../host-defined/error-messages.mts';
import type { ThrowCompletion } from '../completion.mts';
import { TypedNumberValue, Value } from '../value.mts';
import { wrapToType } from './arithmetic.mts';
import { displayType, type TypeRecord } from './records.mts';
import { currentTypeParameterFrame, fitsNumericType, instantiateTypeInFrame } from './runtime.mts';

/** Whether an integer type has a value parameter as its width, as the `uint.<N>` of a generic body has. */
export function HasOpenWidth(type: TypeRecord): boolean {
  return type.Kind === 'primitive' && (type.Name === 'int' || type.Name === 'uint') && typeof type.Arguments[0] !== 'number';
}

/** A type with the width that its value parameter has for the code that is running. */
export function WithWidthInForce(type: TypeRecord): TypeRecord {
  return HasOpenWidth(type) ? instantiateTypeInFrame(type, currentTypeParameterFrame() ?? new Map()) : type;
}

/** An integer constant that the checker read at an integer type. As the operand of a conversion it wraps. */
export interface IntegerConstant {
  readonly value: bigint;
  readonly type: TypeRecord;
  readonly wraps?: boolean;
}

/** #sec-literal-propagation: the value of an integer constant. At an open width it is judged where it is evaluated. */
export function IntegerConstantValue({ value, type, wraps }: IntegerConstant): TypedNumberValue | ThrowCompletion {
  if (!HasOpenWidth(type)) return new TypedNumberValue(value, type as never);
  const closed = WithWidthInForce(type) as Extract<TypeRecord, { Kind: 'primitive' }>;
  if (!wraps && !fitsNumericType(value, closed.Name, closed.Arguments)) {
    return Throw.RangeError('$1 is not in the range of $2', Value(String(value)), Value(displayType(closed))) as ThrowCompletion;
  }
  return new TypedNumberValue(wrapToType(value, closed), closed as never);
}

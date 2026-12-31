import { isArray, OutOfRange } from '../utils/language.mts';
import { R } from '../abstract-ops/all.mjs';
import { isBooleanObject } from '../intrinsics/Boolean.mts';
import { isRangeObject } from '../intrinsics/Range.mts';
import { isComplexObject, complexToString } from '../intrinsics/Complex.mts';
import { isDecimalObject, DecimalToString } from '../intrinsics/Decimal.mts';
import { isFloat128Object, Float128ToString } from '../intrinsics/Float128.mts';
import { isRationalObject } from '../intrinsics/Rational.mts';
import { isNumberObject } from '../intrinsics/Number.mts';
import { isBigIntObject } from '../intrinsics/BigInt.mts';
import { isStringObject } from '../intrinsics/String.mts';
import { isSymbolObject } from '../intrinsics/Symbol.mts';
import {
  BigIntValue,
  BooleanValue,
  Construct, CreateArrayFromList, EscapeRegExpPattern, isArrayBufferObject, isArrayExoticObject, isDateObject, isErrorObject, isFunctionObject, isModuleNamespaceObject, isPromiseObject, isRegExpObject, isTypedArrayObject, JSStringValue, NullValue, NumberValue, ObjectValue, PrivateName, surroundingAgent, SymbolValue, ThrowCompletion, UndefinedValue, Value, X,
  type Intrinsics, type ErrorObject,
  TypedNumberValue,
  VectorValue,
  ReferenceValue,
  ReferenceRunValue,
} from '#self';

/** https://tc39.es/ecma262/#sec-throw-an-exception */
export function Throw(_: never): never
/** @internal */
export function Throw(_: Value): never
export function Throw(_: Value): never {
  throw new Error('Throw requires build.');
}

function ThrowFactory(intrinsicName: keyof Intrinsics & `%${string}Error%`): Throw {
  return (message: string, ...args: readonly Formattable[]) => {
    message.matchAll(/(\$(\d+))/g);
    let lastIndex = 0;
    let formattedMessage = '';
    const unformattedMessage: (string | Value)[] = [];
    for (const match of message.matchAll(/(\$(\d+))/g)) {
      const index = Number(match[2]) - 1;
      if (index < 0) {
        throw new RangeError('We count from $1 ha ha');
      }
      if (index < 0 || index >= args.length) {
        throw new RangeError('Insufficient arguments for format string');
      }
      const arg = args[index];
      if (arg === undefined) {
        throw new RangeError(`Argument for ${match[0]} is undefined in message '${message}'`);
      }
      formattedMessage += message.slice(lastIndex, match.index) + format(arg);
      unformattedMessage.push(message.slice(lastIndex, match.index), toDisplayableValue(arg));
      lastIndex = match.index + match[0].length;
    }
    formattedMessage += message.slice(lastIndex);
    unformattedMessage.push(message.slice(lastIndex));
    if (unformattedMessage[0] === '') unformattedMessage.shift();
    if (unformattedMessage.at(-1) === '') unformattedMessage.pop();

    let E: ErrorObject;
    if (intrinsicName === '%AggregateError%') {
      E = X(Construct(surroundingAgent.intrinsic(intrinsicName), [X(CreateArrayFromList([])), Value(formattedMessage)])) as ErrorObject;
    } else {
      E = X(Construct(surroundingAgent.intrinsic(intrinsicName), [Value(formattedMessage)])) as ErrorObject;
    }
    if (unformattedMessage.some((part) => typeof part !== 'string')) {
      E.HostDefinedMessage = unformattedMessage;
    }
    return ThrowCompletion(E);
  };
}
Throw.EvalError = ThrowFactory('%EvalError%');
Throw.RangeError = ThrowFactory('%RangeError%');
Throw.ReferenceError = ThrowFactory('%ReferenceError%');
Throw.SyntaxError = ThrowFactory('%SyntaxError%');
Throw.TypeError = ThrowFactory('%TypeError%');
/**
 * proposal-runtime-types #sec-type-errors: a DECIDABLE type violation,
 * which is an Early Error rather than a thrown *TypeError*. The clause reserves
 * the latter "for the ~any~ boundary and other genuinely dynamic checks", and
 * one constructor could not mean both.
 */
Throw.StaticTypeError = ThrowFactory('%StaticTypeError%');
Throw.URIError = ThrowFactory('%URIError%');
Throw.Error = ThrowFactory('%Error%');
Throw.AggregateError = ThrowFactory('%AggregateError%');

export type Formattable = string | number | bigint | Value | PrivateName | readonly Formattable[];

export function format(arg: Formattable): string {
  switch (true) {
    case typeof arg !== 'object':
      return String(arg);
    case arg instanceof PrivateName:
      return `#${arg.Description instanceof UndefinedValue ? '' : arg.Description.stringValue()}`;
    case arg instanceof JSStringValue:
      return JSON.stringify(arg.stringValue());
    case arg instanceof NumberValue: {
      const n = R(arg);
      if (n === 0 && Object.is(n, -0)) {
        return '-0';
      }
      return n.toString();
    }
    // proposal-runtime-types: a typed number displays its value with a typed
    // marker in error messages, matching the inspector.
    // proposal-runtime-types #sec-vector-types: a vector in a diagnostic prints
    // as its lanes. Without this the formatter fell through to its exhaustive
    // throw, so a REFUSAL involving a vector - which is a message the design
    // needs often - crashed the host instead of reporting.
    case arg instanceof VectorValue:
      return `(${(arg as VectorValue).lanes.map((lane: unknown) => format(lane as never)).join(', ')})`;
    case arg instanceof TypedNumberValue:
      // Read as carried, so a diagnostic about a wide value names the value the
      // program wrote rather than the nearest double to it.
      // A negative zero keeps its sign, as the Number branch above does.
      return `${Object.is((arg as TypedNumberValue).value, -0) ? '-0' : (arg as TypedNumberValue).value} (typed)`;
    case arg instanceof BigIntValue:
      return `${String(R(arg))}n`;
    case arg instanceof SymbolValue:
      return `Symbol(${arg.Description instanceof UndefinedValue ? '' : arg.Description.stringValue()})`;
    case arg instanceof NullValue:
      return 'null';
    case arg instanceof UndefinedValue:
      return 'undefined';
    case arg instanceof BooleanValue:
      return String(arg.booleanValue());
    case arg instanceof ObjectValue: {
      if (isPromiseObject(arg)) {
        return '[object Promise]';
      }
      if (isModuleNamespaceObject(arg)) {
        return '[object Module]';
      }
      if (isFunctionObject(arg)) {
        const name = arg.properties.get('name');
        if (name && name.Value instanceof JSStringValue && name.Value.stringValue() !== '') {
          return `[Function ${name.Value.stringValue()}]`;
        }
        return '[Function]';
      }
      if (isErrorObject(arg)) {
        return '[object Error]';
      }
      if (isRegExpObject(arg)) {
        const P = EscapeRegExpPattern(arg.OriginalSource, arg.OriginalFlags).stringValue();
        const F = arg.OriginalFlags.stringValue();
        return `/${P}/${F}`;
      }
      // proposal-runtime-types: a complex, decimal or rational value is an
      // object, so it fell to the generic branch and printed as
      // [object Object] - `float64(c)` reported "[object Object] is not
      // assignable to float64". Each prints as its own value, as a vector
      // prints as its lanes. A rational is always numerator/denominator, so `5/1`
      // cannot be read as the Number 5; a decimal's digits read like a Number, so
      // it carries a marker, as a typed number's does.
      if (isComplexObject(arg)) {
        return complexToString(arg);
      }
      if (isRationalObject(arg)) {
        return `${arg.RationalNumerator}/${arg.RationalDenominator}`;
      }
      if (isFloat128Object(arg)) {
        return Float128ToString(arg);
      }
      if (isDecimalObject(arg)) {
        return `${DecimalToString(arg)} (decimal)`;
      }
      if (isDateObject(arg)) {
        const d = new Date(arg.DateValue);
        if (Number.isNaN(d.getTime())) {
          return '[Date Invalid]';
        }
        return `[Date ${d.toISOString()}]`;
      }
      if (isBooleanObject(arg)) {
        return `[Boolean ${format(arg.BooleanData)}]`;
      }
      if (isNumberObject(arg)) {
        return `[Number ${format(arg.NumberData)}]`;
      }
      if (isBigIntObject(arg)) {
        return `[BigInt ${format(arg.BigIntData)}]`;
      }
      if (isStringObject(arg)) {
        return `[String ${format(arg.StringData)}]`;
      }
      if (isSymbolObject(arg)) {
        return `[Symbol ${format(arg.SymbolData)}]`;
      }
      if (isArrayExoticObject(arg)) {
        return '[object Array]';
      }
      if (isTypedArrayObject(arg)) {
        return `[object ${arg.TypedArrayName}]`;
      }
      if (isArrayBufferObject(arg)) {
        return '[object ArrayBuffer]';
      }
      // proposal-runtime-types (ranges.md): a range prints as it was WRITTEN.
      // Every diagnostic that names a range value named it "[object Object]",
      // which tells a reader nothing about the one thing that went wrong - the
      // endpoints and their bounds are the whole content of the value.
      if (isRangeObject(arg)) {
        const start = arg.RangeStart === undefined ? '' : format(arg.RangeStart);
        const end = arg.RangeEnd === undefined ? '' : format(arg.RangeEnd);
        const open = arg.RangeStartBound === 'open' ? '<..' : '..';
        const close = arg.RangeEndBound === undefined ? '' : (arg.RangeEndBound === 'open' ? '<' : '=');
        return `${start}${open}${close}${end}`;
      }
      return '[object Object]';
    }
    case isArray(arg):
      return `[${arg.map(format).join(', ')}]`;
    case arg instanceof ReferenceValue:
      return '[reference]';
    case arg instanceof ReferenceRunValue:
      // The run a `ref` rest collects (#sec-function-types). A message that
      // names one reached the exhaustive check below, which is a host error.
      return '[ref rest]';
    default:
      throw OutOfRange.exhaustive(arg);
  }
}

function toDisplayableValue(arg: Formattable): Value | string {
  switch (true) {
    case typeof arg === 'string':
      return arg;
    case typeof arg === 'string' || typeof arg === 'number' || typeof arg === 'bigint':
      return Value(arg);
    case arg instanceof Value:
      return arg;
    case arg instanceof PrivateName:
      return Value(`#${arg.Description.stringValue()}`);
    case isArray(arg):
      return CreateArrayFromList(arg.map((value) => {
        const v = toDisplayableValue(value);
        return v instanceof Value ? v : Value(v);
      }));
    default:
      throw OutOfRange.exhaustive(arg);
  }
}

export interface Throw {
  // auto-generate start
  (m:
'"arguments" cannot be used as an identifier in class static block'
  | '"day" is required'
  | '"month-code" or "month" is required'
  | '"year" is required'
  | "'getPrototypeOf' on proxy: proxy target is non-extensible but the trap did not return its actual prototype"
  | "'getPrototypeOf' on proxy: trap returned neither object nor null"
  | "'ownKeys' on proxy: trap result returned extra keys but proxy target is non-extensible"
  | "'ownKeys' on proxy: trap returned duplicate entries"
  | "'preventExtensions' on proxy: trap returned truthy but the proxy target is extensible"
  | "'setPrototypeOf' on proxy: trap returned truthy for setting a new prototype on the non-extensible proxy target"
  | 'A `default` clause must be last'
  | 'A class cannot be both sealed and dynamic'
  | 'A class cannot have static and instance private methods with the same name'
  | 'A class element cannot be named as "constructor"'
  | 'A class element cannot be named as "prototype" or "constructor"'
  | 'A class static block takes no decorator'
  | 'A class static field cannot be named as "constructor"'
  | 'A constructor declares no return type; the class is the type a construction yields'
  | 'A constructor yields its class and may return only `this`; write the expression as a statement followed by `return;`, or use a static method to return something else'
  | 'A parenthesized type carries no default; write a function type, or drop the initializer'
  | 'A partial class requires a name'
  | 'A ref binding is not allowed in a for await loop'
  | 'A ref binding may not appear in a for statement initializer'
  | 'A ref binding requires a for-of loop'
  | 'A ref binding takes a type annotation, not a typed initializer'
  | 'A ref member may not be optional'
  | 'A ref member may not have a default value'
  | 'A ref parameter may not be optional'
  | 'A ref parameter may not have a default value'
  | 'A ref parameter must be a single name'
  | 'A typed destructuring member must bind a single name'
  | 'AbstractModuleSource cannot be constructed'
  | 'An abstract method requires an abstract class'
  | 'Array length must be uint32.'
  | 'Array length too big.'
  | 'ArrayBuffer cannot be invoked without new'
  | 'AsyncDisposableStack cannot be invoked without new'
  | 'Attempt to access detached ArrayBuffer'
  | 'Attempt to access shared ArrayBuffer'
  | 'BigInt has no unsigned right shift, use >> instead'
  | 'BigInt is not a constructor'
  | 'BigInt literal cannot have leading zero'
  | 'Calendar annotation is not allowed when day is absent'
  | 'Calendar annotation is not allowed when year is absent'
  | 'Calendars are not equal'
  | 'Cannot JSON stringify a circular structure'
  | 'Cannot add a date to an instant'
  | 'Cannot allocate memory'
  | 'Cannot call addInitializer after decoration is finished'
  | 'Cannot convert object to primitive value'
  | 'Cannot define private element to a non-extensible object'
  | 'Cannot delete a super property'
  | 'Cannot delete an identifier in strict mode'
  | 'Cannot delete private names'
  | 'Cannot divide by zero'
  | 'Cannot make length of array-like object surpass the bounds of an integer index'
  | 'Cannot mix BigInt and other types, use explicit conversions'
  | 'Cannot mix logical operator with ?? operator. Add parentheses to determine precedence.'
  | 'Cannot reduce an empty array with no initial value'
  | 'Cannot resize ArrayBuffer to bigger than maxByteLength'
  | 'Cannot serialize a BigInt to JSON'
  | 'Cannot transfer ArrayBuffer with custom detach key'
  | 'Class missing binding identifier'
  | 'Class modifier already seen'
  | 'Could not set prototype of object'
  | 'Critical calendar annotation failed.'
  | 'DataView cannot be invoked without new'
  | 'DateTime outside of range'
  | 'Decorators cannot appear on both sides of the export keyword'
  | 'Default export already declared'
  | 'Derived TypedArray constructor created an array which was too small'
  | 'Duplicate __proto__ property'
  | 'Duplicate constructor'
  | 'Duplicate meta declaration'
  | 'Exponent of bigint must be positive'
  | 'FinalizationRegistry cannot be invoked without new'
  | 'For-await syntax is only valid with for-of loops'
  | 'For-in/of loop declarations cannot bind "let"'
  | 'Host does not set a module loader'
  | 'ISODate is out of range'
  | 'Identifier has already been declared'
  | 'Illegal octal escape'
  | 'Import name cannot be "eval" or "arguments"'
  | 'Import name cannot be a keyword'
  | 'Import name cannot be a string'
  | 'Initializers are not allowed in for-in/of loop declarations'
  | 'Invalid ForDeclaration binding initialization'
  | 'Invalid Unicode escape'
  | 'Invalid alphabet'
  | 'Invalid assignment in rest element'
  | 'Invalid assignment target'
  | 'Invalid base64 string'
  | 'Invalid call to ArrayBuffer.prototype.detached on shared ArrayBuffer'
  | 'Invalid call to ArrayBuffer.prototype.maxByteLength on shared ArrayBuffer'
  | 'Invalid call to ArrayBuffer.prototype.resizable on shared ArrayBuffer'
  | 'Invalid call to ArrayBuffer.prototype.resize on detached ArrayBuffer'
  | 'Invalid call to ArrayBuffer.prototype.resize on shared ArrayBuffer'
  | 'Invalid class range'
  | 'Invalid code point'
  | 'Invalid date'
  | 'Invalid decimal digits'
  | 'Invalid duration'
  | 'Invalid empty identifier'
  | 'Invalid hex digit'
  | 'Invalid hex string'
  | 'Invalid identifier escape'
  | 'Invalid identity escape'
  | 'Invalid lastChunkHandling'
  | 'Invalid leap month'
  | 'Invalid left-hand side in for-in/of statement'
  | 'Invalid length'
  | 'Invalid meta hook name'
  | 'Invalid month'
  | 'Invalid normalization form'
  | 'Invalid receiver'
  | 'Invalid surrogate pair'
  | 'Invalid template escape'
  | 'Invalid time'
  | 'Invalid trailing surrogate'
  | 'Invalid unicode escape'
  | 'Invalid unicode property'
  | 'Invalid unicode property name'
  | 'Invalid unicode property name or value'
  | 'Invalid unicode property value'
  | 'Invalid use of arguments'
  | 'Invalid use of super'
  | 'Iterator cannot be invoked without new'
  | 'Iterator is an abstract class'
  | 'Iterator length is bigger than MAX_SAFE_INTEGER'
  | 'Iterator.zip mode must be one of "shortest", "longest", or "strict"'
  | 'Iterator.zip strict mode requires all iterators to end together'
  | 'Iterator.zipKeyed mode must be one of "shortest", "longest", or "strict"'
  | 'Legacy octal literal in strict mode'
  | 'Let in lexical binding'
  | 'Map cannot be invoked without new'
  | 'Meta hook signature does not match the table'
  | 'Mismatching month and month code'
  | 'Missing catch or finally clause in try statement'
  | 'Missing initializer in await using declaration'
  | 'Missing initializer in const declaration'
  | 'Missing initializer in ref declaration'
  | 'Missing initializer in using declaration'
  | 'Module export name contains invalid Unicode'
  | 'Module source is not available'
  | 'Multiple possible epoch nanoseconds'
  | 'Newline after throw statement'
  | "Newly created TypedArray did not match exemplar's content type"
  | 'No matching offset found for the given date and time'
  | 'No possible epoch nanoseconds'
  | 'No promises passed to Promise.any were fulfilled'
  | 'Non-simple parameter cannot be used with "use strict" directive'
  | 'Not a Uint8Array'
  | 'Not a hex digit'
  | 'Numbers out of order in quantifier'
  | 'Object is disposed'
  | 'Object prototype must be an Object or null'
  | 'Object prototype must be an object or null'
  | 'Offset is out of bound'
  | 'Offset is outside the bounds of the DataView'
  | 'Options parameter is required'
  | 'PlainDateTime outside of range'
  | 'PlainMonthDay out of range'
  | 'PlainYearMonth calendars do not match'
  | 'PlainYearMonth out of range'
  | 'PlusModifiers and MinusModifiers cannot be both empty.'
  | 'Promise cannot be invoked without new'
  | 'Promise reject function already set'
  | 'Promise resolve function already set'
  | 'Proxy cannot be invoked without new'
  | 'Radix must be between 2 and 36, inclusive'
  | 'RegExp flags "v" and "u" cannot be used together'
  | 'Repeated modifiers in modifier group'
  | 'Rest element must be last element'
  | 'Resulting ISODate is out of range'
  | 'Resulting date-time is out of range'
  | 'Separator is not allowed after leading zero'
  | 'Set cannot be invoked without new'
  | 'ShadowRealm cannot be invoked without new'
  | 'SoA.from needs an array with a declared element type'
  | 'Spread element must be last element'
  | 'String is too long'
  | 'Sum of start offset and byte length should be less than the size of the TypedArray'
  | 'Sum of start offset and byte length should be less than the size of underlying buffer'
  | "Super class's prototype must be an object or null"
  | 'Symbol is not a constructor'
  | 'Template in optional chain'
  | 'Temporal.Duration cannot be converted to primitive value. If you are comparing two Temporal.Duration objects with > or <, use Temporal.Duration.compare() instead.'
  | 'Temporal.Duration constructor cannot be called without new'
  | 'Temporal.Instant cannot be called without new'
  | 'Temporal.Instant cannot be converted to primitive value If you are comparing two Temporal.Duration objects with > or <, use Temporal.Instant.compare() instead.'
  | 'Temporal.PlainDate cannot be converted to primitive value. If you are comparing two Temporal.PlainDate objects with > or <, use Temporal.PlainDate.compare() instead.'
  | 'Temporal.PlainDate constructor cannot be called without new'
  | 'Temporal.PlainDateTime cannot be called without new'
  | 'Temporal.PlainDateTime cannot be converted to primitive value. If you are comparing two Temporal.PlainDateTime objects with > or <, use Temporal.PlainDateTime.compare() instead.'
  | 'Temporal.PlainMonthDay cannot be called without new'
  | 'Temporal.PlainMonthDay cannot be converted to primitive value. If you are comparing two Temporal.PlainMonthDay objects with > or <, use Temporal.PlainMonthDay.compare() instead.'
  | 'Temporal.PlainTime cannot be called without new'
  | 'Temporal.PlainTime cannot be converted to primitive value. If you are comparing two Temporal.PlainTime objects with > or <, use Temporal.PlainTime.compare() instead.'
  | 'Temporal.PlainYearMonth cannot be called without new'
  | 'Temporal.PlainYearMonth cannot be converted to primitive value. If you are comparing two Temporal.PlainYearMonth objects with > or <, use Temporal.PlainYearMonth.compare() instead.'
  | 'Temporal.ZonedDateTime cannot be called without new'
  | 'Temporal.ZonedDateTime cannot be converted to primitive value. If you are comparing two Temporal.ZonedDateTime objects with > or <, use Temporal.ZonedDateTime.compare() instead.'
  | 'The caller, callee, and arguments properties may not be accessed on functions or the arguments objects for calls to them'
  | 'The iterator is already complete.'
  | 'This class cannot be inverted'
  | 'Time zones are not equal'
  | 'Too many capturing groups'
  | 'TypedArray index out of bounds'
  | 'TypedArray out of bounds'
  | 'URI malformed'
  | 'Unexpected - in modifiers'
  | 'Unexpected end of CharacterClass'
  | 'Unexpected end of input'
  | 'Unexpected escape'
  | 'Unexpected token'
  | 'Unexpected token in JSON'
  | 'Unterminated comment'
  | 'Unterminated range'
  | 'Unterminated regular expression'
  | 'Unterminated string literal'
  | 'Unterminated template literal'
  | 'Using declarations are not allowed at the top level of a Script'
  | 'Using declarations are not allowed directly in switch clauses'
  | 'Using declarations are only allowed in for-of loop heads'
  | 'WeakMap cannot be invoked without new'
  | 'WeakRef cannot be invoked without new'
  | 'WeakSet cannot be invoked without new'
  | 'a ReadonlySpan is read-only, so an element of it cannot be stored to'
  | 'a `match all` has no `default`: a clause that always contributes is `when _`'
  | 'a base-form meta type has no type parameters to bind'
  | 'a class boundary returned a non-Object value'
  | 'a class boundary returned a value outside its nominal prototype contract'
  | 'a column of this type cannot be read'
  | 'a column of this type cannot be written'
  | 'a complex has no Number value; this operation is not defined for complex numbers'
  | 'a complex operand requires a complex on both sides'
  | 'a composite shape must be an object, array or tuple type'
  | 'a computed range endpoint is outside its decimal type'
  | 'a computed range endpoint is outside its floating type'
  | 'a computed range endpoint is outside its numeric type'
  | 'a construct signature requires an object result'
  | 'a constructed tuple property does not satisfy its acquired contract'
  | 'a count above the maximum array length is specified but not implemented in this engine'
  | 'a cyclic value is not in the metadata value language'
  | 'a decimal exponent must be an integer'
  | 'a decimal has no Number value; this operation is not defined for decimals'
  | 'a decimal operand requires a decimal on both sides'
  | 'a decorator in a match arm must be followed by a block'
  | 'a default requires a completed type'
  | 'a definition cannot replace an existing property backing type'
  | 'a definition would invalidate an acquired index signature'
  | 'a definition would invalidate an inherited storage contract'
  | 'a deletion would invalidate an inherited storage contract'
  | 'a do expression in a computed class name may not return'
  | 'a field may not be declared `ref`: a reference borrows a storage location and a field outlives the borrow'
  | 'a field of this type cannot be placed in a buffer'
  | 'a fixed-extent SoA cannot be grown'
  | 'a fixed-extent SoA cannot be shortened'
  | 'a fixed-extent array cannot be grown'
  | 'a fixed-extent array cannot change length'
  | 'a float128 has no Number value; this operation is not defined for float128'
  | 'a float128 operand requires a float128 on both sides'
  | 'a fractional range progression requires exactly representable operands'
  | 'a function decorator replacement must preserve the function contract'
  | 'a generic argument requires a completed type'
  | 'a juxtaposed head must denote a type'
  | 'a literal pattern cannot contain this expression; use an interpolation'
  | 'a literal requires a completed value'
  | 'a meta declaration may declare at most one type parameter, which names its base'
  | 'a meta type whose constraint shape is an object type requires an object default'
  | 'a metadata capture must satisfy its declared shape'
  | 'a metadata hook argument must satisfy its declared shape'
  | 'a metadata range endpoint must be an admitted metadata atom'
  | 'a new array position has no default value'
  | 'a nonextensible array cannot initialize missing own elements'
  | 'a partial class cannot add a private member'
  | 'a partial class cannot add an indexed member to typed array storage'
  | 'a pipeline step must use the topic'
  | 'a placement allocation needs a type with a layout'
  | 'a placement allocation of a value class over an array is specified but not implemented in this engine'
  | 'a placement allocation of an array needs a fixed extent'
  | 'a placement element cannot have a zero byte length'
  | 'a property definition violates an ordered scalar rest guard'
  | 'a property with a declared type cannot be redefined as an accessor'
  | 'a range endpoint must be ordered, and NaN or complex values are not'
  | 'a range endpoint must be ordered: a number, a bigint, a string, or a type declaring operator<'
  | 'a range endpoint must be ordered: a number, a bigint, or a type declaring operator<'
  | 'a range index needs the view substrate, which is not implemented'
  | 'a range is not an ordered value and cannot be compared'
  | 'a range item is not exactly representable in its numeric type'
  | 'a range item is outside its numeric type'
  | 'a range iterator is already executing'
  | 'a range over an integer type needs integer endpoints'
  | 'a range pattern endpoint must be a literal or a name'
  | 'a range progression must advance'
  | 'a range scale factor must be a finite real numeric value'
  | 'a range step must be a positive finite numeric value'
  | 'a range with a non-integer endpoint has no implicit step; use step(by)'
  | 'a range with no end cannot be consumed entirely; bound it with take(n)'
  | 'a range without a traversal origin cannot be iterated'
  | 'a rational cannot have a zero denominator'
  | 'a rational denominator must be an integer'
  | 'a rational exponent must be an integer'
  | 'a rational has no Number value; this operation is not defined for rationals'
  | 'a rational numerator must be an integer'
  | 'a recursive result check cannot retain a borrowed argument'
  | 'a recursive type builder formed an unproductive cycle'
  | 'a recursive type builder requires a type result'
  | 'a recursive type builder returned its own unfinished result'
  | 'a recursive type operand has expired'
  | 'a ref for-of loop requires an array or an SoA whose elements can be referenced'
  | 'a reference cannot be a type default'
  | 'a replacement decorator is not compile-time evaluable: it invoked an excluded built-in'
  | 'a required rescale hook produced no result'
  | 'a rest or required property cannot declare a default'
  | 'a scalar conversion returned a value outside its selected rest'
  | 'a scalar rest guard requires initialized own data elements'
  | 'a specialization of a non-generic value: type arguments require a generic function, class, or parameterized type'
  | 'a spread type argument must have a stated extent'
  | 'a token stream is produced by the engine, not constructed'
  | 'a tuple default does not satisfy all acquired position contracts'
  | 'a tuple definition cannot change a surviving position contract'
  | 'a tuple length change cannot change a surviving position contract'
  | 'a tuple mutation cannot move between differently typed positions'
  | 'a tuple rest operand must be an array or tuple type'
  | 'a tuple store cannot change a surviving position contract'
  | 'a type default must be a copying value'
  | 'a type parameter without a default cannot follow one with a default'
  | 'a typed own property cannot be added to an instance of a non-dynamic typed class'
  | 'a var declaration may not appear in an expression in a parameter'
  | 'a view element cannot have a zero byte length'
  | 'a view is constructed as `Span.<T>(buffer, byteOffset, count, byteElementLength)`'
  | 'a view needs an ArrayBuffer, a SharedArrayBuffer, or a typed array'
  | 'a view needs an element type with a layout'
  | 'a where predicate dependency changed after admission'
  | 'a where predicate was not admitted'
  | 'a window is a view of existing storage; use `Span.<T>(buffer, ...)`'
  | 'a zero rational to a negative power'
  | 'an SoA may not be resized during reference iteration'
  | 'an SoA view needs a byte offset that is a multiple of its alignment'
  | 'an SoA view needs an ArrayBuffer, a SharedArrayBuffer, or a typed array'
  | 'an accessor may not declare type parameters; use a method'
  | 'an admitted own element was removed before publication'
  | 'an array may not be resized during reference iteration'
  | 'an array type takes a single type argument'
  | 'an async arrow parameter must be a binding, optionally with a type annotation'
  | 'an element of this type cannot be viewed in a buffer'
  | 'an implicit cast cannot re-enter an operator body'
  | 'an independent definition conflicts with element admission'
  | 'an independent definition conflicts with element initialization'
  | 'an index accessor that returns a ref needs no set operator[], and declaring both gives the write two meanings'
  | 'an index signature key must be string, symbol, uint32 or a union of these'
  | 'an indexed accessor changed during structural admission'
  | 'an indexed definition cannot introduce an unchecked accessor'
  | 'an indexed property was introduced during structural admission'
  | 'an integer range requires an integral origin and step'
  | 'an invalid operation on a decimal'
  | 'an observed data property or lookup path changed during structural admission'
  | 'an owned typed array position requires a data property'
  | 'an unlabelled break or continue may not appear in a do expression in a loop head'
  | 'argument[0] must be a string'
  | 'argument[0] must be an ArrayBuffer'
  | 'arguments cannot be referenced in a class field initializer'
  | 'array backing changed during element initialization'
  | 'array backing changed during insertion'
  | 'array backing changed during length initialization'
  | 'array backing changed during removal'
  | 'array backing would invalidate an inherited data representation'
  | 'array data changed during admission write'
  | 'array growth violates its ordered scalar rest guards'
  | 'array insertion cannot publish its initialized tail'
  | 'array length changed between admission observations'
  | 'array length changed during storage admission'
  | 'array own presence changed during admission write'
  | 'array own presence changed during storage admission'
  | 'array removal cannot delete a nonconfigurable element'
  | 'await cannot be used as an identifier inside async functions'
  | 'await cannot be used as an identifier inside async functions or modules'
  | 'await cannot be used as an identifier inside parameters of async functions'
  | 'await cannot be used in class static block'
  | 'await cannot be used in formal parameters'
  | 'await cannot be used inside parameters of arrow functions'
  | 'calendar is not a string'
  | 'cannot determine the positions of this tuple composite'
  | 'cannot extend a sealed class of a Script outside that Script'
  | 'cannot extend a sealed class outside its declaring module'
  | 'cannot extend an array with a non-writable length'
  | 'cannot take a ref of a generic parameter; it has no storage location'
  | 'cannot take a ref of a private member or a super property'
  | 'cannot take a ref of a property of a primitive'
  | 'cannot take a ref of a value; a ref needs a variable, a property, or an array element'
  | 'capacity is available on an array with an element type'
  | 'construct signatures disagree on argument placement'
  | 'conversion effects invalidated the completed rest sequence'
  | 'cyclic structural conversion'
  | 'direction option is required'
  | 'directionParam is required'
  | 'division of a decimal by zero'
  | 'division of a rational by zero'
  | 'expansion exceeded the limit'
  | 'inconsistent construct families'
  | 'indeterminate infinite interval endpoint'
  | 'indexed data changed during member conversion'
  | 'indexed storage changed during a property definition'
  | 'inherited data changed during structural conversion'
  | 'interval addition requires ordered numeric endpoints'
  | 'interval arithmetic needs two ranges'
  | 'interval arithmetic requires matching numeric endpoint types'
  | 'interval arithmetic requires one concrete numeric endpoint domain'
  | 'interval arithmetic requires ordered numeric endpoints'
  | 'invalid construct families'
  | 'invalid construct family'
  | 'invalid construct signature'
  | 'invalid construct signature contract'
  | 'invalid length for a fixed composite'
  | 'invalid length for a tuple composite'
  | 'largestUnit must be larger than smallestUnit'
  | 'metadata scaling requires a numeric base'
  | 'metadata scaling requires a numeric value'
  | 'metadata scaling requires a real factor'
  | 'metadata where requires a unary ordinary synchronous predicate'
  | 'missing element of a tuple composite'
  | 'no assignment of the arguments satisfies the parameter list'
  | 'no construct signature accepts these arguments'
  | 'no ordered scalar rest assignment admits the sequence'
  | 'object.constructor[Symbol.species] is not a constructor'
  | 'only a fixed-extent SoA can view a buffer'
  | 'or pattern alternatives must bind the same names'
  | 'owned array admission requires own data elements'
  | 'range adapter boundary is not exactly representable'
  | 'range adapter boundary is outside its numeric type'
  | 'range adapter count must be a nonnegative finite integer'
  | 'range adapter count must be numeric'
  | 'range adapters require a finite integral numeric start and an integral or infinite numeric end'
  | 'range arithmetic requires an integral integer endpoint'
  | 'range endpoint admission must preserve its computed representation'
  | 'range endpoints must be ordered with one another'
  | 'range item admission must preserve its numeric value'
  | 'range iteration requires a finite origin'
  | 'range iteration requires a numeric item type'
  | 'range iteration requires numeric endpoints'
  | 'range iteration requires ordered endpoints'
  | 'range length requires finite integral numeric endpoints'
  | 'range scaling requires a numeric endpoint domain'
  | 'range scaling requires ordered numeric endpoints'
  | 'relativeTo is required for calendar units'
  | 'relativeTo option is required when comparing durations with calendar units'
  | 'remainder of a decimal by zero'
  | 'reserve is available on an array with an element type'
  | 'roundTo is required'
  | 'roundingIncrement must be 1 when rounding a date unit to a larger unit'
  | 'scalar rest backing changed during conversion'
  | 'scalar rest data changed during admission'
  | 'scalar rest length changed during admission'
  | 'scalar rest resize would change a surviving position contract or required count'
  | 'shrinkToFit is available on an array with an element type'
  | 'size property must be a positive integer'
  | 'size property must not be undefined, as it will be NaN'
  | 'smallestUnit and largestUnit cannot both be omitted'
  | 'smallestUnit cannot be auto'
  | 'smallestUnit cannot be hour'
  | 'smallestUnit cannot be hour or minute'
  | 'structural conversion did not publish its expected data value'
  | 'structural data changed after its receiving observation'
  | 'structural data changed during member conversion'
  | 'subarray is available on an array with an element type'
  | 'the admitted sequence contracts have incompatible length domains'
  | 'the buffer does not hold this SoA view'
  | 'the bytes beneath this array are specified but not implemented in this engine'
  | 'the call is ambiguous between two declared signatures'
  | 'the complex numbers are not ordered, so this operator is not defined for a complex'
  | 'the constructor requires a reference argument'
  | 'the converted sequence violates its scalar rest guards'
  | 'the declared property storage is incompatible with the admitting index signatures'
  | 'the default of a meta type must be a value of its constraint shape'
  | 'the divisor is zero'
  | 'the first placement argument must be an ArrayBuffer'
  | 'the first placement argument must be an ArrayBuffer; `new (a)[i].<T>()` places an array of type `[i].<T>`, and `new (a[i]).<T>()` constructs what `a[i]` holds'
  | 'the length would violate a required scalar run count'
  | 'the mutation requires the same type at each participating tuple position'
  | 'the mutation would change a surviving tuple position contract'
  | 'the mutation would violate a required scalar run count'
  | 'the named arguments do not satisfy the signature in view'
  | 'the object is not in the metadata value language'
  | 'the placement extent exceeds the buffer'
  | 'the range is empty'
  | 'the receiver does not satisfy the declared this type'
  | 'the reciprocal of zero is undefined'
  | 'the recursive type is not complete'
  | 'the retained tuple constructions have conflicting defaults'
  | 'the retained tuple constructions have incompatible lengths'
  | 'the selected operator no longer admits its converted operand'
  | 'the shift distance is negative'
  | 'the topic is a value, not a reference'
  | 'the topic is not bound here'
  | 'the type evaluation budget was exhausted while declaring a meta type'
  | 'the type evaluation budget was exhausted while snapshotting metadata'
  | 'the type in a property descriptor must be a type'
  | 'the value is not in the metadata value language'
  | 'the view extent exceeds the buffer'
  | 'this SoA view is over a buffer that no longer covers it'
  | 'this call did not return a ref, so there is no location to assign to'
  | 'this call did not return a ref, so there is no location to borrow'
  | 'this call did not return a ref, so there is no location to update'
  | 'this call requires positional arguments'
  | 'this column projection is into an SoA that has since grown'
  | 'this element type has no constructor'
  | 'this has already been initialized'
  | 'this has not been initialized'
  | 'this index accessor has no set operator[], so the write would not be read back'
  | 'this instance is placed on a buffer that no longer covers it'
  | 'this instance is placed on a detached buffer'
  | 'this operator is not defined for a binary floating-point type'
  | 'this operator is not defined for a complex'
  | 'this operator is not defined for a decimal'
  | 'this operator is not defined for a float128'
  | 'this operator is not defined for a rational'
  | 'this position requires a completed type'
  | 'this reference is into an SoA element that has since been removed'
  | 'this reference is into an SoA that has since grown'
  | 'this reference is into an array that has since grown'
  | 'this reference names an array element that has been removed'
  | 'this string has an unpaired surrogate, which has no UTF-8 encoding'
  | 'this view is over a buffer that no longer covers it'
  | 'this view is over a detached buffer'
  | 'this window is into an array that has since grown'
  | 'timeZone is not a string'
  | 'totalOf is required'
  | 'truncation would leave an invalid scalar rest sequence'
  | 'tuple construction cannot retain a required property'
  | 'tuple construction does not satisfy a retained property contract'
  | 'tuple default construction violates an acquired extent'
  | 'tuple default construction violates an acquired length domain'
  | 'type arguments require a generic function'
  | 'u and v cannot be used together'
  | 'unit cannot be auto'
  | 'with statement cannot be used in strict mode'
  | 'yield cannot be used as an identifier inside generator functions'
  | 'yield cannot be used as an identifier inside generator functions or modules'
  | 'yield cannot be used in formal parameters'
  | 'yield cannot be used inside parameters of arrow functions'
  | 'zero scaling requires a determined numeric endpoint type'
  ): ThrowCompletion;
  (m:
'$1'
  | '$1 by zero is not defined'
  | '$1 can only be used with v flag'
  | '$1 cannot be abstract, so it requires a body'
  | '$1 cannot be bound by ref here'
  | '$1 cannot be extended by a partial class'
  | '$1 cannot be inverted'
  | '$1 cannot be invoked without new'
  | '$1 cannot be stored as columns: a private field has no name for a column to be read by'
  | '$1 cannot be stored as columns: it has no layout, and a field of no layout has nothing to split'
  | '$1 cannot be stored as columns: it is not a value class, and a structure of arrays holds a value class or a primitive'
  | '$1 cannot be used as a WeakMap key'
  | '$1 cannot be used as an identifier'
  | '$1 cannot be used as an identifier in strict mode'
  | '$1 cannot be used as an index'
  | '$1 cannot be used before initialization'
  | '$1 cannot be weakly referenced'
  | '$1 could not be appended'
  | '$1 does not accept explicit type arguments'
  | '$1 does not expose nominal type arguments'
  | '$1 does not look like a TemporalTimeLike object'
  | "$1 does not match the pattern's length"
  | '$1 does not name a goal symbol'
  | '$1 does not name a replacement decorator, and a statement declares nothing for a decorator to run at'
  | '$1 gives undefined when it finds nothing, so a test for -1 never finds a miss; test for undefined'
  | '$1 has no custom matcher'
  | '$1 has no decimal value'
  | '$1 has no default value, so a declaration of it needs an initializer'
  | '$1 has no default value, so its construction needs the source of its elements'
  | '$1 has no signature taking values of two numeric types'
  | '$1 has no values, so no declaration of it can be initialized'
  | '$1 is a generic class; it is constructed through a specialization, not through its declaration'
  | '$1 is a method, not an assignment'
  | '$1 is a position of a tuple and cannot be deleted'
  | '$1 is a readonly field and can only be assigned in the declaring class constructor'
  | '$1 is a replacement decorator and cannot be shadowed'
  | '$1 is a replacement decorator and must be written outermost'
  | '$1 is a static readonly field and can only be assigned by its initializer'
  | '$1 is a typed array and cannot be proxied'
  | '$1 is a typed class and cannot be proxied'
  | '$1 is a typed element and cannot be deleted'
  | '$1 is a typed property and cannot be deleted'
  | '$1 is a value class over a fixed-length array, whose elements are the whole of its value, so it declares no instance field'
  | '$1 is a value class, and one of its fields has no type'
  | '$1 is already an enumerator of this enum'
  | '$1 is already claimed by another meta type'
  | '$1 is already declared'
  | '$1 is already declared on this class'
  | '$1 is already declared on this interface'
  | '$1 is an abstract class and cannot be instantiated'
  | '$1 is an assignment, not a method'
  | '$1 is an immutable generic parameter'
  | '$1 is declared a value class and its base is not one; a value class extends nothing, a value class, or a fixed-length array of a value type'
  | "$1 is declared by this proxy's type and a trap may not delete it"
  | "$1 is declared by this proxy's type and a trap may not deny it"
  | "$1 is declared by this proxy's type and a trap may not omit it"
  | '$1 is defined as itself, so it denotes no type'
  | '$1 is missing from this composite'
  | '$1 is not a Promise constructor'
  | '$1 is not a RegExp object'
  | '$1 is not a TemporalTimeLike object'
  | '$1 is not a byte'
  | '$1 is not a class and cannot be extended by a partial class'
  | '$1 is not a constructor'
  | '$1 is not a decimal'
  | '$1 is not a field of this type'
  | '$1 is not a finite number'
  | '$1 is not a function'
  | '$1 is not a generic type'
  | '$1 is not a list'
  | '$1 is not a member of this type'
  | '$1 is not a member of this vector'
  | '$1 is not a number'
  | '$1 is not a parameter'
  | '$1 is not a partial Temporal object'
  | '$1 is not a property'
  | '$1 is not a range'
  | '$1 is not a range iterator'
  | '$1 is not a range of this stream'
  | '$1 is not a rational'
  | '$1 is not a rebindable ref binding'
  | '$1 is not a ref binding'
  | '$1 is not a signature'
  | '$1 is not a string'
  | '$1 is not a supported calendar'
  | '$1 is not a token stream'
  | '$1 is not a tuple'
  | '$1 is not a tuple element'
  | '$1 is not a type'
  | '$1 is not a type node'
  | '$1 is not a valid array length'
  | '$1 is not a valid composite key'
  | '$1 is not a valid epoch nanoseconds'
  | '$1 is not a valid literal'
  | '$1 is not a valid member key'
  | '$1 is not a valid modifier'
  | '$1 is not a valid month code'
  | '$1 is not a valid property name'
  | '$1 is not a valid radix'
  | '$1 is not a valid type'
  | '$1 is not a valid type node'
  | '$1 is not a value of the declared parameter domain'
  | '$1 is not a value of this enum'
  | '$1 is not an SoA'
  | '$1 is not an array'
  | '$1 is not an element of this SoA'
  | '$1 is not an element of this type'
  | '$1 is not an index'
  | '$1 is not an index signature'
  | '$1 is not an integer'
  | '$1 is not an interface'
  | '$1 is not an object'
  | '$1 is not an object or a symbol'
  | '$1 is not claimed by any meta type'
  | '$1 is not constructible'
  | '$1 is not defined'
  | '$1 is not generic and takes no type arguments'
  | '$1 is not iterable'
  | '$1 is not object or null'
  | '$1 is not supported yet'
  | '$1 is not the [[ArrayBufferDetachKey]] of the given ArrayBuffer'
  | '$1 is out of range'
  | '$1 is out of range for the type'
  | '$1 is out of range for this vector'
  | '$1 is outside the compile-time-evaluable fragment, so a type cannot be computed from it'
  | '$1 is read before its constructor has assigned it, and its type has no default'
  | '$1 is read before its initializer has run, and its type has no default'
  | '$1 is too large'
  | '$1 is too small'
  | '$1 matched no clause of this match'
  | '$1 must be a record'
  | '$1 must be supplied by explicit application and is never inferred'
  | '$1 must describe signatures'
  | '$1 names a lane twice and cannot be assigned to'
  | '$1 needs an element type, as in `new SoA.<T, N>()`'
  | '$1 of a negative value is not defined'
  | '$1 requires a contextual type'
  | '$1 requires a fixed tuple of value arguments'
  | '$1 requires a reflection context as a type argument'
  | '$1 requires a value argument'
  | '$1 requires an argument'
  | '$1 requires an argument of a sized integer type'
  | '$1 requires new'
  | '$1 returned a tuple where a Boolean was required'
  | '$1 takes a literal argument'
  | '$1 takes a metadata record'
  | '$1 with a negative exponent is not defined for an integer type'
  | "'defineProperty' on proxy: trap returned truthy for adding property $1 that is incompatible with the existing property in the proxy target"
  | "'defineProperty' on proxy: trap returned truthy for adding property $1 to the non-extensible proxy target"
  | "'defineProperty' on proxy: trap returned truthy for defining non-configurable property $1 which cannot be non-writable, unless there exists a corresponding non-configurable, non-writable own property of the target object"
  | "'defineProperty' on proxy: trap returned truthy for defining non-configurable property $1 which is either non-existent or configurable in the proxy target"
  | "'deleteProperty' on proxy: trap returned truthy for property $1 but the proxy target is non-extensible"
  | "'deleteProperty' on proxy: trap returned truthy for property $1 which is non-configurable in the proxy target"
  | "'get' on proxy: property $1 is a non-configurable accessor property on the proxy target and does not have a getter function, but the trap did not return 'undefined'"
  | "'get' on proxy: property $1 is a read-only and non-configurable data property on the proxy target but the proxy did not return its actual value"
  | "'getOwnPropertyDescriptor' on proxy: trap reported non-configurability for property $1 which is either non-existent or configurable in the proxy target"
  | "'getOwnPropertyDescriptor' on proxy: trap reported non-configurability for property $1 which is writable or configurable in the proxy target"
  | "'getOwnPropertyDescriptor' on proxy: trap returned descriptor for property $1 that is incompatible with the existing property in the proxy target"
  | "'getOwnPropertyDescriptor' on proxy: trap returned neither object nor undefined for property $1"
  | "'getOwnPropertyDescriptor' on proxy: trap returned undefined for property $1 which exists in the non-extensible target"
  | "'getOwnPropertyDescriptor' on proxy: trap returned undefined for property $1 which is non-configurable in the proxy target"
  | "'has' on proxy: trap returned falsy for property $1 but the proxy target is not extensible"
  | "'has' on proxy: trap returned falsy for property $1 which exists in the proxy target as non-configurable"
  | "'isExtensible' on proxy: trap result does not reflect extensibility of proxy target (which is $1)"
  | "'ownKeys' on proxy: trap result did not include $1"
  | "'set' on proxy: trap returned truthy for property $1 which exists in the proxy target as a non-configurable and non-writable accessor property without a setter"
  | "'set' on proxy: trap returned truthy for property $1 which exists in the proxy target as a non-configurable and non-writable data property with a different value"
  | 'A class cannot be both value and $1'
  | 'Accessor decorator must return an object or undefined, but $1 was returned'
  | 'Assignment to constant variable $1'
  | 'Cannot assign to $1'
  | 'Cannot convert $1 to Temporal.Duration'
  | 'Cannot convert $1 to TemporalPartialDurationRecord'
  | 'Cannot convert $1 to a BigInt'
  | 'Cannot convert $1 to object'
  | 'Cannot convert a Symbol value to a $1'
  | 'Cannot convert a symbol value $1 to a number'
  | 'Cannot create a ShadowRealm wrapped function on $1'
  | 'Cannot define property $1'
  | 'Cannot delete property $1'
  | 'Cannot load module $1'
  | 'Cannot manipulate a running generator $1'
  | 'Cannot mix BigInt and other types in $1 operation'
  | "Cannot perform '$1' on a proxy that has been revoked"
  | 'Cannot resolve a promise $1 with itself'
  | 'Class decorator must return a function or undefined, but $1 was returned'
  | 'Count $1 is invalid'
  | 'Critical annotation "$1" failed.'
  | 'Duplicate import attribute $1'
  | 'Duplicate regular expression flag "$1"'
  | 'Duplicated capture group $1'
  | 'Expect a CharacterClassEscape but $1 found'
  | "Expected 'this' value to be a function but got $1"
  | 'Expected a character but got $1'
  | 'Export identifier $1 already declared'
  | 'Field decorator must return a function or undefined, but $1 was returned'
  | 'First argument to $1 must not be a regular expression'
  | 'Function $1 already declared'
  | 'Identifier $1 already declared'
  | 'Identifier $1 already declared: the code after this test sees the name that the test binds, because the other outcome of the test leaves'
  | 'Identifier $1 is bound by two patterns of this test'
  | 'Import attribute value must be a string, but $1'
  | 'Index $1 is too big'
  | 'Invalid TemporalUnit value $1'
  | 'Invalid code point $1'
  | 'Invalid format range for $1'
  | 'Invalid hint: $1'
  | 'Invalid time string $1'
  | 'Invalid time zone identifier: $1'
  | 'Label $1 not found'
  | 'Math.$1 is not defined for a float128'
  | 'Math.$1 is not yet supported for float128'
  | 'Math.$1 requires every argument to be a float128'
  | 'Method decorator must return a function or undefined, but $1 was returned'
  | 'Module "$1" is not ready for synchronous execution'
  | 'Module undefined export $1'
  | 'No module loader can load this module request.$1'
  | 'Only primitive values and functions can be passed across the ShadowRealm boundary, but $1 is an object'
  | 'Private field $1 is not a getter'
  | 'Private field $1 is not a setter'
  | 'Private identifier $1 already declared'
  | 'Private identifier $1 not defined'
  | 'Private method $1 cannot be set'
  | 'Promise reject function $1 is not callable'
  | 'Promise resolve function $1 is not callable'
  | 'Property descriptors must not specify both accessors and a value or writable attribute, but $1 does'
  | 'RegExp flags must not have duplicates ($1)'
  | 'RegExp has invalid flags ($1)'
  | 'Return value $1 of a derived constructor is not an object or undefined'
  | 'Right-hand side of "in" ($1) is not an object'
  | 'Right-hand side of "instanceof" ($1) is not a function'
  | 'Right-hand side of "instanceof" ($1) is not an object'
  | 'Subclass constructor returned a smaller-than-requested object $1'
  | 'Subclass constructor returned the same object $1'
  | 'Super class $1 is not a constructor'
  | 'The "with" option in import() must be an object, but $1'
  | 'The RegExp passed to String.prototype.$1 must have the global flag'
  | 'The get property of the return value of an accessor decorator must be a function or undefined, but $1 was returned'
  | 'The init property of the return value of an accessor decorator must be a function or undefined, but $1 was returned'
  | 'The iterator $1 does not provide a throw method'
  | 'The second argument to import() must be an object, but $1'
  | 'The set property of the return value of an accessor decorator must be a function or undefined, but $1 was returned'
  | 'There is no $1 capture groups'
  | 'There is no capture group called $1'
  | 'Unable to freeze object $1'
  | 'Unable to prevent extensions on object $1'
  | 'Unable to seal object $1'
  | 'Unexpected $1'
  | 'Unexpected character $1 in JSON'
  | 'Unsupported import attribute "$1"'
  | 'Unsupported import attribute $1'
  | 'Variable $1 already declared'
  | 'a $1 cannot be cloned'
  | 'a $1 clause is not satisfied by this application'
  | 'a builder is not compile-time evaluable: $1'
  | 'a constant expression may not read $1 from outside itself'
  | 'a decimal is constructed from a string of digits; the conversion from $1 is not yet defined'
  | 'a decimal result is outside the range of $1'
  | 'a declared property conflicts with the fixed type layout member $1'
  | 'a declared zero is not compile-time evaluable: it names $1'
  | 'a declared zero may not $1'
  | 'a default is not convertible to $1'
  | 'a do expression may not end in $1'
  | 'a frozen composite is not assignable to $1'
  | 'a function declared to return $1 can complete without a return, and that type does not admit undefined'
  | 'a match arm may not end in $1'
  | 'a member default must be compile-time evaluable, and $1 is not'
  | 'a meta declaration requires a $1 hook'
  | 'a partial class adds methods and operators only; it cannot declare $1'
  | 'a positional type argument cannot follow a named one in $1'
  | 'a preprocessor module cannot import itself, directly or otherwise: $1'
  | 'a preprocessor module is not compile-time evaluable: $1'
  | 'a preprocessor module must evaluate synchronously: $1'
  | 'a preprocessor module must load synchronously: $1'
  | 'a recursive type builder requires infinite inline storage through $1'
  | 'a second meta declaration for one type: $1'
  | 'a string is not a conversion source for $1; use its parse or tryParse'
  | 'a tuple element default must be compile-time evaluable, and $1 is not'
  | 'a where predicate is not compile-time evaluable: $1'
  | 'addInitializer must be called with a function, but $1 was passed'
  | 'an SoA is not assignable to $1; convert with toArray()'
  | "an async function's return annotation types the promise it returns; write $1"
  | 'approximate is not defined for $1'
  | 'arguments[0] ($1) is not a symbol'
  | 'arguments[1] ($1) is not a function'
  | 'bodyless operator $1 has incompatible operand conversion requirements'
  | 'calendar must be a string, but $1'
  | 'calendarName option is invalid ($1), only "auto", "always", "never" and "critical" are accepted'
  | 'callbackfn ($1) is not a function'
  | 'cannot add $1 to a non-extensible class'
  | 'cannot install the fixed type layout member $1'
  | 'cannot take a ref of $1, which is a bit-field and has no byte address'
  | 'comparator ($1) is not a function'
  | 'decorators on $1 cannot return a replacement'
  | 'direction option is not valid ($1), only "next" and "previous" are accepted'
  | 'disambiguation option is invalid ($1), only "compatible", "earlier", "later" and "reject" are accepted'
  | 'duplicate pattern binding $1'
  | 'expansion of $1 exceeded the limit'
  | 'heldValue $1 matches target'
  | 'incompatible binding for inherited result parameter $1'
  | 'invalid time zone identifier: $1'
  | 'mapper ($1) is not a function'
  | 'member $1 does not preserve its inherited member contract'
  | 'metadata scaling is unavailable for $1'
  | 'monthCode ($1) is not a string'
  | 'more than one implicit cast supplies $1'
  | 'no argument for the required parameter $1'
  | 'no case of this switch is for the value $1, whose class extends the sealed class where the source text does not show it'
  | 'no implicit cast supplies every constrained meta type of $1'
  | 'no overload of $1 accepts these type arguments'
  | 'no overload of $1 matches these arguments'
  | 'no parameter named $1 for this call'
  | 'offset option is invalid ($1), only "auto" and "never" are accepted'
  | 'offset option is invalid ($1), only "prefer", "use", "ignore" and "reject" are accepted'
  | 'operator $1 is ambiguous for this operand'
  | 'operator $1 is declared by the right operand, but operator dispatch keys on the left operand'
  | 'option $1 is required'
  | 'option.padding $1 is not an object'
  | 'options.padding $1 is not an object'
  | 'overflow option is invalid ($1), only "constrain" and "reject" are accepted'
  | 'parameter $1 cannot be bound by ref here'
  | 'parameter $1 requires a ref argument'
  | 'parse is not defined for $1'
  | 'partial method $1 would invalidate an inherited callable contract'
  | 'partial method $1 would make an inherited overload ambiguous'
  | 'repeated field $1 has incompatible storage contracts'
  | 'stack property must be set to a string value, but got $1'
  | 'super ($1) is not a constructor'
  | 'targetOffset ($1) cannot be negative'
  | 'temporalCalendarLike must be a string or a Temporal object, but got $1'
  | 'the argument bound by ref to $1 does not satisfy its type annotation'
  | 'the arguments bound by ref to $1 do not satisfy its collected type annotation'
  | 'the bytes are not well-formed UTF-8 ($1)'
  | 'the call to $1 is ambiguous between overloads'
  | 'the construct signature does not satisfy $1'
  | 'the constructed result does not satisfy $1'
  | 'the constructor argument does not satisfy $1'
  | 'the constructor returned without assigning $1, whose type has no default'
  | 'the declared zero of $1 is not a value of it'
  | 'the exponent $1 is not an integer'
  | 'the fragment reaches $1, a built-in the program replaced'
  | 'the location bound by ref to $1 must have the same metadata type'
  | 'the location bound by ref to $1 must have the same storage type'
  | 'the replacement decorator $1 did not return tokens'
  | 'the specialization of $1 is ambiguous'
  | 'the type evaluation budget was exhausted at $1'
  | 'the value bound by ref to $1 does not satisfy its type annotation'
  | 'this array is frozen, so $1 cannot be stored to'
  | 'this element was reached through a ReadonlySpan and is read-only, so $1 cannot be deleted'
  | 'this element was reached through a ReadonlySpan and is read-only, so $1 cannot be stored to'
  | 'this type has no layout, so it has no $1'
  | 'this type has no layout, so its field $1 has no placement'
  | 'this value $1 is not an object'
  | 'this value is stored in a frozen object and is read-only, so $1 cannot be deleted'
  | 'this value is stored in a frozen object and is read-only, so $1 cannot be stored to'
  | 'this value is stored in a readonly field and is read-only, so $1 cannot be deleted'
  | 'this value is stored in a readonly field and is read-only, so $1 cannot be stored to'
  | 'this.add ($1) is not a function'
  | 'timeZoneName option is invalid ($1), only "auto", "never" and "critical" are accepted'
  | 'tryParse is not defined for $1'
  , $1: Formattable): ThrowCompletion;
  (m:
'"add" property ($1) of object $2 is not a function'
  | '"set" property ($1) of object $2 is not a function'
  | '$1 and $2 are different numeric types and do not mix; convert one of them'
  | '$1 both apply to this application of $2, and neither is more specific; declare a case for it'
  | '$1 bytes of UTF-8 do not fit in $2'
  | '$1 called on incompatible receiver $2'
  | '$1 called on invalid receiver: $2'
  | '$1 cannot be converted to $2 in place, because it is not writable'
  | '$1 cannot be stored as columns: its field $2 is a bit-field, which no column can hold'
  | '$1 cannot extend $2: it is not an interface or a type with a structural form'
  | '$1 contains itself through field $2, so it has no finite layout'
  | '$1 does not admit $2'
  | '$1 does not exist on $2'
  | '$1 does not match any of productions ($2)'
  | '$1 does not name a type parameter of $2'
  | '$1 has no field named $2'
  | '$1 has no layout, since a field of it has a type with none, so $2 places nothing'
  | '$1 has no signature taking a value of type $2'
  | '$1 is a required on object $2'
  | '$1 is a value class, and its field $2 has a type that is not a value type'
  | '$1 is already an enumerator of $2, and a value may be an enumerator of at most one enum'
  | '$1 is filled from an object literal that does not name $2, whose type has no default'
  | '$1 is filled from an object literal that names its fields, and this one has $2'
  | '$1 is not a $2'
  | '$1 is not a $2 object'
  | '$1 is not a count, which is an integer from 0 to $2'
  | '$1 is not a private member of $2'
  | '$1 is not a valid type: $2 has no layout, and shared storage holds a value of a fixed size'
  | '$1 is not a valid type: $2 is not a value type, and an object is reached from every thread already'
  | '$1 is not a value class and has no layout, so $2 places nothing; declare it `value class`'
  | '$1 is not a value class and has no layout, so $2 places nothing; declare it `value class`, or hold the field in a value class that places it'
  | '$1 is not assignable to $2'
  | '$1 is not assignable to $2; use a spread to copy it'
  | '$1 is not claimed by any meta type, in $2'
  | '$1 is not defined for $2'
  | '$1 is not in the range of $2'
  | '$1 is not in the range of $2; no type is declared where this constant is written, so it was computed as a number'
  | '$1 is out of range for $2'
  | '$1 lanes were supplied where $2 are wanted'
  | '$1 requires a $2 argument'
  | '$1 takes $2 type arguments and cannot be used unapplied'
  | 'Cannot create a proxy with a $1 as $2'
  | 'Cannot not delete property $1 on $2'
  | 'Cannot set property $1 on $2'
  | 'Expected $1 but got $2'
  | 'Expected character $1 but got $2 in JSON'
  | 'Export $1 from module "$2" is ambiguous'
  | 'Invalid range: $1 is bigger than $2'
  | 'Module "$1" does not have an export named $2'
  | 'Module $1 does not have an export named $2'
  | 'Object $1 does not have internal slot [[$2]]'
  | 'Private element $1 is already defined on $2'
  | 'Size of $1 should be a multiple of $2'
  | 'Start offset of $1 should be a multiple of $2'
  | 'The return value ($1) of the next() on an iterator ($2) must be an object'
  | 'The return value ($1) of the return() on an iterator ($2) must be an object'
  | 'The return value ($1) of the throw() on an iterator ($2) must be an object'
  | 'a builder is not compile-time evaluable: it names $1 ($2)'
  | 'a meta type takes $1 type parameter(s) and its constraint shape takes $2'
  | 'a partial class names the private member $1 of $2, which it may do only in the source text that declares the class'
  | 'a value of the $1 type and a $2 are different numeric types and do not mix; convert one of them'
  | 'an object literal converts to $1 only by a conversion it declares, since $2 declares a constructor; construct it with new'
  | 'an object literal converts to $1 only by a conversion it declares, since $2 in its chain is not a class definition'
  | 'an object literal converts to $1 only by a conversion it declares, since its field $2 is an accessor, whose storage a literal cannot name'
  | 'an object literal converts to $1 only by a conversion it declares, since its field $2 is private and a literal cannot name it'
  | 'an object literal converts to $1 only by a conversion it declares, since its field $2 is protected and a literal cannot name it'
  | 'getter ($1) in a property descriptor $2 must be a function'
  | 'member $1 does not preserve the specialized inherited contract $2'
  | 'setter ($1) in a property descriptor $2 must be a function'
  | 'the argument to the constructor of $1 is the source of its elements, and $2 is not iterable'
  | 'the replacement decorator $1 is not compile-time evaluable: it names $2'
  | 'the selected body of $1 does not keep its public contract: $2'
  | 'the type parameter $1 occurs in $2, incompatible with its declared variance'
  | 'the type parameter $1 of $2 has no argument and no default'
  | 'the type parameter $1 of $2 is not determined by the arguments and has no default; supply it explicitly with $2.<...>'
  | 'the type parameter $1 of $2 is supplied twice'
  , $1: Formattable, $2: Formattable): ThrowCompletion;
  (m:
'"roundingMode" on object $1 is not valid ($2), only $3 are accepted'
  | '$1 declares size $2 but its fields need $3 bytes'
  | '$1 does not admit converting $2 to $3'
  | '$1 does not implement $2: $3'
  | '$1 has $2 elements, and its source supplied $3'
  | '$1 is filled from an object literal without running the constructor $2 declares, and that constructor is what writes its readonly field $3; construct it with new'
  | '$1 is not a function. (In "$2", it is $3)'
  | '$1 is not a generic declaration; $2 expects one taking $3 type arguments'
  | '$1 is not assignable to $2: $3'
  | '$1 is not assignable to $2: it does not satisfy $3'
  | '$1 is not assignable to $2: its elements are $3, which adds fields to $4'
  | '$1 takes $2 type arguments; $3 expects one taking $4'
  | '$1-$2-$3 is not a valid date'
  | 'Duration($1, $2, $3, $4) is not a valid duration'
  | "a $1 holds a $2 rather than taking this position's $3; declare it $4 if it is never reassigned, or annotate it"
  | 'option $1 does not accept value $2 (only $3 accepted)'
  | 'the comparison is ambiguous among its result forms; write the result type: $1 (the wide mask), $2 (the compact mask), or $3 (the compared type)'
  | 'the contract of $1 is not satisfied by $2: $3'
  , $1: Formattable, $2: Formattable, $3: Formattable): ThrowCompletion;
  // auto-generate end
  <const S extends string>(m: S, ...args: ParsePrintFormat<S>): ThrowCompletion;
}

// thanks https://github.com/type-challenges/type-challenges/blob/main/questions/00147-hard-c-printf-parser/README.md
type ParametersMap = {
  '1': Formattable;
  '2': Formattable;
  '3': Formattable;
  '4': Formattable;
  '5': Formattable;
}
type ParsePrintFormat<S extends string> = S extends `${string}$${infer T}${infer End}` ? T extends keyof ParametersMap ? [ParametersMap[T], ...ParsePrintFormat<End>] : ParsePrintFormat<End> : []

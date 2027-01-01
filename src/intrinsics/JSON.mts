import { AcquireIndexDomains } from '../type-system/indexed-storage.mts';
import { propertyContract } from '../type-system/literal-fit.mts';
import { CanonicalWidthArgument, propertyKeyValue } from '../type-system/records.mts';
import {
  BooleanValue,
  NullValue,
  NumberValue,
  ObjectValue,
  JSStringValue,
  UndefinedValue,
  TypedNumberValue,
  Value, isTypedNumber, unwrapToNumber } from '../value.mts';
import {
  IsOfType,
  SubstituteTypeArguments,
} from '../type-system/runtime.mts';
import { ConvertValue, ExactIntegerMember, type ConversionSource } from '../abstract-ops/runtime-types.mts';
import { CaptureLiteralPropertySource, IsLiteralPropertySource } from '../type-system/result-dependencies.mts';
import { TupleStorageShapeOf, TupleStorageTypeAt, TupleLengthRange, TuplePrefixLength, TuplePrefixElement } from '../type-system/tuple-storage.mts';
import { ScalarRestsOf, ScalarRestLengthRange } from '../type-system/scalar-rests.mts';
import { ConvertScalarRestItems } from '../abstract-ops/scalar-rest-storage.mts';
import { FillClassFromParsedObject } from '../abstract-ops/literal-fill.mts';
import { wrapToType } from '../type-system/arithmetic.mts';
import type { TypeRecord } from '../type-system/records.mts';
import {
  CodePointsToString,
  PropName,
  UTF16EncodeCodePoint,
} from '../static-semantics/all.mts';
import {
  NormalCompletion,
  EnsureCompletion,
  Q, X,
} from '../completion.mts';
import { kInternal } from '../utils/internal.mts';
import { isArray } from '../utils/language.mts';
import { JSStringSet } from '../utils/container.mts';
import {
  BigIntValue, F, ParseScript, Realm, ScriptEvaluation, ThrowCompletion, type Arguments,
  type CodePoint,
  type BuiltinFunctionObject,
  type FunctionObject,
  type PlainCompletion,
  isLeadingSurrogate,
  isTrailingSurrogate,
  type ParseNode,
  SetIntegrityLevel,
  SameValue,
  type PropertyKeyValue,
} from '../index.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import {
  ArrayLiteralContentNodes, avoid_using_children, PropertyDefinitionNodes,
} from '../parser/utils.mts';
import { bootstrapPrototype } from './bootstrap.mts';
import { isBooleanObject } from './Boolean.mts';
import { isBigIntObject } from './BigInt.mts';
import { CompositeFromShape } from './Composite.mts';
import { isComplexObject } from './Complex.mts';
import { DecimalToString, isDecimalObject } from './Decimal.mts';
import { isRationalObject } from './Rational.mts';
import {
  surroundingAgent,
  Assert,
  Call,
  CreateArrayFromList,
  CreateDataProperty,
  CreateDataPropertyOrThrow,
  EnumerableOwnProperties,
  Get,
  GetV,
  HasProperty,
  IsArray,
  IsCallable,
  OrdinaryObjectCreate,
  LengthOfArrayLike,
  R,
  ToIntegerOrInfinity,
  ToNumber,
  ToString,
  Throw,
} from '#self';

const WHITESPACE = [' ', '\t', '\r', '\n'];
const NUMERIC = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const VALID_HEX = [...NUMERIC, 'A', 'B', 'C', 'D', 'E', 'F', 'a', 'b', 'c', 'd', 'e', 'f'];
const ESCAPABLE = ['"', '\\', '/', 'b', 'f', 'n', 'r', 't'];

class JSONValidator {
  input;

  pos = 0;

  char: string | null;

  constructor(input: string) {
    this.input = input;
    this.char = input.charAt(0);
  }

  validate() {
    X(this.eatWhitespace());
    Q(this.parseValue());
    if (this.pos < this.input.length) {
      return Throw.SyntaxError('Unexpected token in JSON');
    }
    return NormalCompletion(undefined);
  }

  advance() {
    this.pos += 1;
    if (this.pos === this.input.length) {
      this.char = null;
    } else if (this.pos > this.input.length) {
      return Throw.SyntaxError('Unexpected token in JSON');
    } else {
      this.char = this.input.charAt(this.pos);
    }
    return this.char;
  }

  eatWhitespace() {
    while (this.eat(WHITESPACE)) {
      // nothing
    }
  }

  eat(c: string | readonly string[]) {
    if (Array.isArray(c) && c.includes(this.char)) {
      X(this.advance());
      return true;
    } else if (this.char === c) {
      X(this.advance());
      return true;
    }
    return false;
  }

  expect(c: string | readonly string[]) {
    const { char } = this;
    if (!this.eat(c)) {
      return Throw.SyntaxError('Expected character $1 but got $2 in JSON', JSON.stringify(c), JSON.stringify(this.char || ''));
    }
    return char;
  }

  parseValue() {
    switch (this.char) {
      case '"':
        return Q(this.parseString());
      case '{':
        return Q(this.parseObject());
      case '[':
        return Q(this.parseArray());
      case '0':
      case '1':
      case '2':
      case '3':
      case '4':
      case '5':
      case '6':
      case '7':
      case '8':
      case '9':
      case '-':
        return Q(this.parseNumber());
      case 'f':
        X(this.expect('f'));
        Q(this.expect('a'));
        Q(this.expect('l'));
        Q(this.expect('s'));
        Q(this.expect('e'));
        return X(this.eatWhitespace());
      case 't':
        X(this.expect('t'));
        Q(this.expect('r'));
        Q(this.expect('u'));
        Q(this.expect('e'));
        return X(this.eatWhitespace());
      case 'n':
        X(this.expect('n'));
        Q(this.expect('u'));
        Q(this.expect('l'));
        Q(this.expect('l'));
        return X(this.eatWhitespace());
      default:
        return Throw.SyntaxError('Unexpected character $1 in JSON', JSON.stringify(this.char));
    }
  }

  parseString() {
    Q(this.expect('"'));
    while (!this.eat('"')) {
      if (this.eat('\\')) {
        if (!this.eat(ESCAPABLE)) {
          Q(this.expect('u'));
          Q(this.expect(VALID_HEX));
          Q(this.expect(VALID_HEX));
          Q(this.expect(VALID_HEX));
          Q(this.expect(VALID_HEX));
        }
      } else {
        if (this.char! < ' ') {
          return Throw.SyntaxError('Unexpected character $1 in JSON', JSON.stringify(this.char));
        }
        Q(this.advance());
      }
    }
    return X(this.eatWhitespace());
  }

  parseNumber(): PlainCompletion<void> {
    this.eat('-');
    if (!this.eat('0')) {
      Q(this.expect(NUMERIC));
      while (this.eat(NUMERIC)) {
        // nothing
      }
    }
    if (this.eat('.')) {
      Q(this.expect(NUMERIC));
      while (this.eat(NUMERIC)) {
        // nothing
      }
    }
    if (this.eat(['e', 'E'])) {
      this.eat(['-', '+']);
      Q(this.expect(NUMERIC));
      while (this.eat(NUMERIC)) {
        // nothing
      }
    }
    X(this.eatWhitespace());
  }

  parseObject(): PlainCompletion<void> {
    Q(this.expect('{'));
    X(this.eatWhitespace());
    let first = true;
    while (!this.eat('}')) {
      if (first) {
        first = false;
      } else {
        Q(this.expect(','));
        X(this.eatWhitespace());
      }
      Q(this.parseString());
      X(this.eatWhitespace());
      Q(this.expect(':'));
      X(this.eatWhitespace());
      Q(this.parseValue());
      X(this.eatWhitespace());
    }
    X(this.eatWhitespace());
  }

  parseArray(): PlainCompletion<void> {
    Q(this.expect('['));
    X(this.eatWhitespace());
    let first = true;
    while (!this.eat(']')) {
      if (first) {
        first = false;
      } else {
        Q(this.expect(','));
        X(this.eatWhitespace());
      }
      Q(this.parseValue());
      X(this.eatWhitespace());
    }
    X(this.eatWhitespace());
  }

  static validate(input: string) {
    const v = new JSONValidator(input);
    return v.validate();
  }
}

/** https://tc39.es/ecma262/#sec-json-parse-record */
interface JSONParseRecord {
  readonly ParseNode: ParseNode;
  readonly Key: PropertyKeyValue;
  readonly Contribution?: object;
  readonly Value: Value;
  readonly Elements: readonly JSONParseRecord[];
  readonly Entries?: ReadonlyMap<string, JSONParseRecord>;
}

/** https://tc39.es/ecma262/#sec-internalizejsonproperty */
function* InternalizeJSONProperty(holder: ObjectValue, name: JSStringValue, reviver: Value, parseRecord: JSONParseRecord | undefined): ValueEvaluator {
  const val = Q(yield* Get(holder, name));
  const context = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
  let elementRecords: readonly JSONParseRecord[];
  let entryRecords: ReadonlyMap<string, JSONParseRecord> | undefined;
  if (parseRecord && SameValue(parseRecord.Value, val)) {
    if (!(val instanceof ObjectValue)) {
      const parseNode = parseRecord.ParseNode;
      Assert(parseNode.type !== 'ArrayLiteral' && parseNode.type !== 'ObjectLiteral');
      const sourceText = parseNode.sourceText;
      X(CreateDataPropertyOrThrow(context, Value('source'), Value(CodePointsToString(sourceText))));
    }
    elementRecords = parseRecord.Elements;
    entryRecords = parseRecord.Entries;
  } else {
    elementRecords = [];
  }
  if (val instanceof ObjectValue) {
    const isArray = Q(IsArray(val));
    if (isArray === Value.true) {
      // Let _elementRecordsLen_ be the number of elements in _elementRecords_.
      const elementRecordsLen = elementRecords.length;
      const len = Q(yield* LengthOfArrayLike(val));
      let index = 0;
      while (index < len) {
        const prop = X(ToString(F(index)));
        const elementRecord = index < elementRecordsLen ? elementRecords[index] : undefined;
        const newElement = Q(yield* InternalizeJSONProperty(val, prop, reviver, elementRecord));
        if (newElement instanceof UndefinedValue) {
          Q(yield* val.Delete(prop));
        } else {
          Q(yield* CreateDataProperty(val, prop, newElement));
        }
        index += 1;
      }
    } else {
      const keys = Q(yield* EnumerableOwnProperties(val, 'key'));
      for (const P of keys) {
        const entryRecord = entryRecords?.get(P.stringValue());
        const newElement = Q(yield* InternalizeJSONProperty(val, P, reviver, entryRecord));
        if (newElement instanceof UndefinedValue) {
          Q(yield* val.Delete(P));
        } else {
          Q(yield* CreateDataProperty(val, P, newElement));
        }
      }
    }
  }
  return Q(yield* Call(reviver, holder, [name, val, context]));
}

/** https://tc39.es/ecma262/#sec-createjsonparserecord */
function CreateJSONParseRecord(parseNode: ParseNode, key: PropertyKeyValue, val: Value, typed = false, holder?: ObjectValue): JSONParseRecord {
  const typedValNode = ShallowestContainedJSONValue(parseNode);
  Assert(!!typedValNode);
  const elements = [];
  let entries: Map<string, JSONParseRecord> | undefined;
  if (val instanceof ObjectValue) {
    const isArray = X(IsArray(val));
    if (isArray === Value.true) {
      Assert(typedValNode.type === 'ArrayLiteral');
      const contentNodes = ArrayLiteralContentNodes(typedValNode);
      const len = contentNodes.length;
      const valLen = X(LengthOfArrayLike(val));
      Assert(valLen === len);
      let index = 0;
      while (index < len) {
        const propName = X(ToString(F(index)));
        const elementParseRecord = CreateJSONParseRecord(contentNodes[index], propName, X(Get(val, propName)), typed, val);
        elements.push(elementParseRecord);
        index += 1;
      }
    } else {
      Assert(typedValNode.type === 'ObjectLiteral');
      // Index decoded names once. The last definition supplies the value
      // and its source, even for duplicate keys with different escapes.
      entries = new Map();
      const definitions = new Map<string, ParseNode>();
      for (const property of PropertyDefinitionNodes(typedValNode)) {
        Assert(property.type === 'PropertyDefinition' && !!property.PropertyName && !!property.AssignmentExpression);
        definitions.set(PropName(property)!, property.AssignmentExpression);
      }
      for (const key of X(EnumerableOwnProperties(val, 'key'))) {
        const name = key.stringValue();
        entries.set(name, CreateJSONParseRecord(definitions.get(name)!, key, X(Get(val, key)), typed, val));
      }
    }
  } else {
    Assert(typedValNode.type !== 'ArrayLiteral' && typedValNode.type !== 'ObjectLiteral');
  }
  return {
    ParseNode: typedValNode, Key: key, Value: val, Elements: elements, Entries: entries,
    Contribution: typed && holder ? CaptureLiteralPropertySource(holder.properties.get(key)!) : undefined,
  };
}

export function ParseJSON(text: string): PlainCompletion<{ ParseNode: ParseNode, Value: Value }> {
  // 1. If StringToCodePoints(text) is not a valid JSON text as specified in ECMA-404, throw a SyntaxError exception.
  Q(JSONValidator.validate(text));
  const scriptString = `(${text});`;
  const script = ParseScript(scriptString, surroundingAgent.currentRealmRecord, { [kInternal]: { json: true } });
  Assert(!isArray(script)); // array means parse error
  const result = X(ScriptEvaluation(script));
  Assert(result instanceof JSStringValue || result instanceof NumberValue || result instanceof BooleanValue || result instanceof ObjectValue || result === Value.null);
  return { ParseNode: script.ECMAScriptCode, Value: result };
}

/** https://tc39.es/ecma262/#sec-json.parse */
function* JSON_parse([text = Value.undefined, reviver = Value.undefined]: Arguments): ValueEvaluator {
  const jsonString = Q(yield* ToString(text));
  const parseResult = Q(ParseJSON(jsonString.stringValue()));
  const unfiltered = parseResult.Value;
  Assert(unfiltered instanceof JSStringValue
    || unfiltered instanceof NumberValue
    || unfiltered instanceof BooleanValue
    || unfiltered instanceof NullValue
    || unfiltered instanceof ObjectValue);
  if (IsCallable(reviver)) {
    const F = surroundingAgent.activeFunctionObject;
    Assert((F as BuiltinFunctionObject).nativeFunction === JSON_parse);
    const root = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
    const rootName = Value('');
    X(CreateDataPropertyOrThrow(root, rootName, unfiltered));
    const snapshot = CreateJSONParseRecord(parseResult.ParseNode, rootName, unfiltered);
    return Q(yield* InternalizeJSONProperty(root, rootName, reviver, snapshot));
  } else {
    return unfiltered;
  }
}

// Validate all syntax before conversion can run user code. Keep the same
// source association as a reviver, private to this parse and keyed by position.
export function* TypedJSONParse(text: Value, typeRecord: TypeRecord): ValueEvaluator {
  const jsonString = Q(yield* ToString(text));
  const parsed = Q(ParseJSON(jsonString.stringValue()));
  if (typeRecord.Kind === 'any') return parsed.Value;
  const source = CreateJSONParseRecord(parsed.ParseNode, Value(''), parsed.Value, true);
  return Q(yield* CoerceJSON(parsed.Value, typeRecord, '', source));
}

function describeType(t: TypeRecord): string {
  switch (t.Kind) {
    case 'primitive':
      if (t.Name === 'uint' || t.Name === 'int') {
        const width = CanonicalWidthArgument(t.Arguments[0]!);
        const bits = typeof width === 'number' ? String(width) : '';
        return `${t.Name}${bits}`;
      }
      return t.Name;
    case 'literal':
      return 'a literal value';
    case 'array':
      return t.Extent === 'dynamic' ? 'an array' : `an array of length ${t.Extent}`;
    case 'object':
      return 'an object';
    case 'union':
      return t.Members.length === 0 ? 'never' : t.Members.map(describeType).join(' or ');
    case 'reference':
    case 'shared':
      return describeType(t.Target);
    case 'parameterized':
      return describeType(t.Base);
    case 'nominal': {
      const bi = (t.Declaration as { BindingIdentifier?: { name?: string } }).BindingIdentifier;
      return bi && bi.name ? bi.name : 'a type';
    }
    case 'any':
      return 'any';
    default:
      return t.Kind;
  }
}

function describeValue(v: Value): string {
  if (v instanceof NumberValue) {
    return String(R(v));
  }
  if (v instanceof JSStringValue) {
    return `"${v.stringValue()}"`;
  }
  if (v instanceof BooleanValue) {
    return v === Value.true ? 'true' : 'false';
  }
  if (v instanceof NullValue) {
    return 'null';
  }
  if (v instanceof ObjectValue) {
    return 'an object or array';
  }
  return 'a value';
}

function jsonTypeError(path: string, t: TypeRecord, value: Value, token?: string): ThrowCompletion {
  const where = path === '' ? '' : `at ${path}: `;
  return Throw.TypeError('$1', Value(`${where}expected ${describeType(t)}, got ${token ?? describeValue(value)}`));
}

// #sec-coercejsonvalue. JSON syntax has already been validated. Shift the
// decimal point in the digit string before checking integrality. Only the
// exponent is read as a Number. An exponent beyond the safe range necessarily
// shifts every nonzero digit outside any supported width or input length.
function JSONInteger(token: string, bits: number): bigint | undefined {
  const [, sign, whole, fraction = '', exponent = '0'] = /^(-?)([0-9]+)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/.exec(token)!;
  const digits = whole + fraction;
  const first = digits.search(/[1-9]/);
  if (first < 0) return 0n;
  const point = whole.length + Number(exponent);
  // A b-bit integer has at most b decimal digits. Bound the allocation
  // before padding, including when the exponent overflows to infinity.
  if (point <= first || point - first > bits || /[1-9]/.test(digits.slice(point))) return undefined;
  const magnitude = BigInt(digits.slice(first, point).padEnd(point - first, '0'));
  return sign === '-' ? -magnitude : magnitude;
}

// Match the numeric boundary's preference for the narrowest exact integer,
// unsigned before signed at equal width. Read the digits once, bounded by
// the widest integer alternative. A float must not win on a rounded Number.
function JSONIntegerMember(value: NumberValue, members: readonly TypeRecord[], source?: JSONParseRecord): TypedNumberValue | undefined {
  let width = 0;
  for (const m of members) {
    if (m.Kind !== 'primitive' || (m.Name !== 'int' && m.Name !== 'uint')) continue;
    const bits = CanonicalWidthArgument(m.Arguments[0]!);
    if (typeof bits === 'number') width = Math.max(width, bits);
  }
  if (!width) return undefined;
  const integer = source ? JSONInteger(source.ParseNode.sourceText, width) : R(value);
  if (integer === undefined) return undefined;
  return ExactIntegerMember(integer, members);
}

// A failed union member can replace a parsed property with another Number
// having the same bits. Only the original contribution supplies digits.
// Check the ordinary slot without invoking a getter or consulting a prototype.
function JSONMemberSource(parent: JSONParseRecord | undefined, key: string | number): JSONParseRecord | undefined {
  if (!parent || !(parent.Value instanceof ObjectValue)) return undefined;
  const child = typeof key === 'number' ? parent.Elements[key] : parent.Entries?.get(key);
  return child?.Contribution && IsLiteralPropertySource(parent.Value.properties.get(child.Key), child.Contribution)
    ? child : undefined;
}

// A declared class conversion binds its own input, including any extra
// properties. Give the ordinary binding operation the corresponding source
// only as it descends into a supplied member. No extra reads or writes.
function JSONConversionSource(record: JSONParseRecord, path: string): ConversionSource {
  return {
    value: record.Value,
    member(key) {
      const child = JSONMemberSource(record, key);
      if (!child) return undefined;
      return JSONConversionSource(child, typeof key === 'number' ? `${path}[${key}]` : `${path}.${key}`);
    },
    integer: (type) => CoerceJSON(record.Value, type, path, record),
    integerMember: (members) => record.Value instanceof NumberValue ? JSONIntegerMember(record.Value, members, record) : undefined,
  };
}

// The recursive converter. A read can supply a different value after user
// code has run. Only the corresponding parse record can supply source digits.
function* CoerceJSON(value: Value, t: TypeRecord, path: string, source: JSONParseRecord | undefined): ValueEvaluator {
  if (source && !SameValue(source.Value, value)) source = undefined;
  switch (t.Kind) {
    case 'any':
      return value;
    case 'reference':
    // #sec-threading-shared-modifier: the modifier is not observable in the value,
    // so a typed parse against `shared T` coerces against T.
    case 'shared':
      return Q(yield* CoerceJSON(value, t.Target, path, source));
    case 'primitive': {
      // proposal-runtime-types `sec-composite-json`: the typed parse
      // RE-INTERNS. "Interning is deliberately not on the wire; it is an
      // identity within one heap, not a serialization format" - so the READ
      // side is where a composite comes back, by coercing against the shape and
      // going through the ordinary creation. Placed FIRST in this arm because a
      // composite type IS of ~primitive~ kind, so the numeric tests below would
      // otherwise see it.
      if (t.Name === 'Composite') {
        if (t.Arguments.length === 0) {
          // "The top composite type is rejected there, because it states no
          // shape to validate against."
          return jsonTypeError(path, t, value);
        }
        // The clause's two steps, in order: "coerces the parsed value against the
        // shape" - which is where the range check lives, so `"retries":300` at a
        // `uint8` is refused here as `JSON.parse.<T>` refuses it, where going
        // straight to CompositeFromShape had let ConvertValue WRAP it to 44 -
        // and then interns. The shape is the composite tree (its structural
        // members are composite types), so this coercion already interns every
        // nested object and array through its own composite case; the final
        // step interns the top over values that are already composites.
        const shape = t.Arguments[0] as TypeRecord;
        const validated = Q(yield* CoerceJSON(value, shape, path, source));
        return Q(yield* CompositeFromShape(shape, validated));
      }
      const name = t.Name;
      if (name === 'uint' || name === 'int') {
        if (!(value instanceof NumberValue)) return jsonTypeError(path, t, value);
        return JSONIntegerMember(value, [t], source) ?? jsonTypeError(path, t, value, source?.ParseNode.sourceText);
      }
      const convertsByTable = name === 'float128' || name === 'decimal32' || name === 'decimal64' || name === 'rational';
      if (name === 'float16' || name === 'float32' || name === 'float64' || name === 'number' || convertsByTable) {
        if (!(value instanceof NumberValue)) {
          return jsonTypeError(path, t, value);
        }
        const v = R(value);
        // A FLOAT token is rounded to the width before it is tagged.
        //
        // The integer case above validates rather than converts, and
        // #sec-composite-json gives the reason: "Converting first and
        // validating never would let a `uint8` member wrap `300` to `44` and
        // intern the wrong document silently." Rounding a float is not that
        // kind of change - it is what storing a decimal in a float means, and
        // it is what every other boundary here already does: `let f: float16 =
        // n` for an `any` n holding 0.1 is 0.0999755859375.
        //
        // Tagging the raw double instead produced a value that is not of its
        // own type: `JSON.parse.<float16>('0.1')` was `0.1` answering `float16`
        // to `Reflect.typeOf`, and `JSON.parse.<float16>('1e300')` was
        // `1e+300`. The range test above cannot catch either, `fitsNumericType`
        // answering *true* for every float name.
        if (name === 'float16' || name === 'float32' || name === 'float64') {
          // OUT OF RANGE SATURATES; it is not refused.
          //
          // #sec-coercejsonvalue step 4 converts by
          // #table-numeric-conversions, whose binary float row reads: "The
          // source rounded to the nearest value of the target, with ties to
          // even. A FINITE SOURCE OUTSIDE THE TARGET'S RANGE BECOMES AN
          // INFINITY OF THE SAME SIGN."
          //
          // This refused instead, reasoning that a document follows the
          // annotation boundary rather than the conversion. That reading does
          // not survive the operation: the boundary's *RangeError* exists
          // because a numeric value "the target cannot represent" has nowhere
          // to go, and a float HAS somewhere - the infinity is a value of the
          // type. The integer case is the one with nothing to return, which is
          // why the operation checks the range there and only there.
          //
          // `float64` never reached the refusal - nothing is outside its range
          // that a double can hold - so it has behaved this way all along and
          // the narrow widths were the ones out of step.
          return new TypedNumberValue(wrapToType(v, t), t);
        }
        // The families the table converts and this arm has no arithmetic of its
        // own for. `ConvertValue` IS the table, so delegating keeps one
        // implementation of each row rather than a second copy here; its
        // failure is remapped, since "every failure here is a *TypeError*: in a
        // parsed document the type is the schema".
        if (convertsByTable) {
          const converted = EnsureCompletion(yield* ConvertValue(value, t));
          if (converted.Type !== 'normal') {
            // DECIMAL TARGETS STILL LAND HERE, and the blocker is not JSON's.
            // A Number reaching a decimal converts as a LITERAL or an explicit
            // call - `decimal64(1.5)` and `let d: decimal64 = 1.5` both answer
            // 1.5 - and as a VALUE it converts nowhere: `let n: any = 1.5; let
            // d: decimal64 = n` is a *TypeError* at the ordinary annotation
            // boundary too, as is `n := decimal64`.
            //
            // #table-numeric-conversions gives the row as "any numeric type" to
            // decimal, so that is a gap in `ConvertValue` that this arm merely
            // reveals. Routed here anyway rather than excluded: the routing is
            // what the operation says, and a decimal field starts working the
            // moment the conversion does, with nothing to change here.
            return jsonTypeError(path, t, value);
          }
          return converted.Value;
        }
        // A plain `number` field stays an ordinary Number.
        return value;
      }
      if (name === 'string') {
        return value instanceof JSStringValue ? value : jsonTypeError(path, t, value);
      }
      if (name === 'boolean') {
        return value instanceof BooleanValue ? value : jsonTypeError(path, t, value);
      }
      // THE `null` TYPE, which is a primitive like the two above and was the
      // one of the four this case did not list.
      //
      // #sec-null-and-undefined-types: "`null` is the type whose one value is
      // *null*. It is described by the Type Record { [[Kind]]: ~primitive~,
      // [[Name]]: *"null"*, [[Arguments]]: « » }". A JSON `null` and that type
      // mean the same thing, so nothing has to be decided here - the case was
      // simply missing, and its absence reached much further than the bare
      // target suggests.
      //
      // No spelling of a NULLABLE FIELD worked. The union case below tries each
      // member and returns the first that converts, so a `null` member could
      // never convert and `uint8 | null` admitted no document containing one:
      // `JSON.parse.<{ a: uint8 | null }>('{"a":null}')` failed with "at .a:
      // expected null or uint8, got null", a diagnostic that refutes itself.
      // Arrays of nullables and the bare union failed the same way, so a
      // document with a `null` anywhere could only be typed by giving that
      // position `any` - abandoning the schema exactly where one is wanted.
      //
      // That union comment's "it naturally routes null to a null member" was
      // the intent all along; this is the case it needed.
      if (name === 'null') {
        return value === Value.null ? value : jsonTypeError(path, t, value);
      }
      // `undefined` is deliberately NOT here: JSON has no `undefined` token, so
      // no document produces one and there is nothing to accept. Its absence is
      // correct where `null`'s was an omission.
      //
      // Exact bigint and decimal128 parsing remain deferred.
      return jsonTypeError(path, t, value);
    }
    case 'literal':
      return SameValue(value, t.Value as Value) ? value : jsonTypeError(path, t, value);
    case 'union': {
      if (value instanceof NumberValue) {
        // An actual Number member already admits the ordinary JSON value.
        if (t.Members.some((m) => m.Kind === 'any' || (m.Kind === 'primitive' && m.Name === 'number'))) return value;
        const exact = JSONIntegerMember(value, t.Members, source);
        if (exact) return exact;
      }
      // Each alternative sees the same parse record. A later member
      // observes any changes to the input made by an earlier conversion.
      for (const m of t.Members) {
        if (value instanceof NumberValue && m.Kind === 'primitive' && (m.Name === 'int' || m.Name === 'uint')) continue;
        const attempt = EnsureCompletion(yield* CoerceJSON(value, m, path, source));
        if (attempt.Type === 'normal') {
          return attempt.Value;
        }
      }
      return jsonTypeError(path, t, value, value instanceof NumberValue ? source?.ParseNode.sourceText : undefined);
    }
    case 'array': {
      if (!(value instanceof ObjectValue)) {
        return jsonTypeError(path, t, value);
      }
      const valueIsArray = X(IsArray(value));
      if (valueIsArray !== Value.true) {
        return jsonTypeError(path, t, value);
      }
      const len = Q(yield* LengthOfArrayLike(value));
      // A `[N].<T>` field requires the length to equal N.
      if (t.Extent !== 'dynamic' && t.Extent !== len) {
        return Throw.TypeError('$1', Value(`${path === '' ? '' : `at ${path}: `}expected ${describeType(t)}, got an array of length ${len}`));
      }
      const elements: Value[] = [];
      for (let i = 0; i < len; i += 1) {
        const el = Q(yield* Get(value, Value(String(i))));
        elements.push(Q(yield* CoerceJSON(el, t.Element, `${path}[${i}]`, JSONMemberSource(source, i))));
      }
      return X(CreateArrayFromList(elements));
    }
    case 'tuple': {
      if (!(value instanceof ObjectValue) || X(IsArray(value)) !== Value.true) {
        return jsonTypeError(path, t, value);
      }
      const len = Q(yield* LengthOfArrayLike(value));
      // Use the same position and length rules as a tuple binding. A rest
      // declares a sequence, so each supplied token targets one element.
      const shape = TupleStorageShapeOf(t);
      const runs = !shape && ScalarRestsOf(t);
      const range = shape ? TupleLengthRange(shape) : runs && ScalarRestLengthRange(runs);
      if (!range || len < range.min || len > range.max) {
        return Throw.TypeError('$1', Value(`${path === '' ? '' : `at ${path}: `}expected ${describeType(t)}, got an array of length ${len}`));
      }
      if (runs) {
        // Different scalar rests require an ordered assignment. The planner
        // may try multiple widths for the same token, without rereading it.
        const items: { value: Value, convert: boolean, source?: JSONParseRecord }[] = [];
        for (let i = 0; i < len; i += 1) {
          const element = Q(yield* Get(value, Value(String(i))));
          items.push({ value: element, convert: true, source: JSONMemberSource(source, i) });
        }
        const converted = Q(yield* ConvertScalarRestItems([runs], items, (element, type, i) =>
          CoerceJSON(element, type, `${path}[${i}]`, items[i]!.source)));
        return X(CreateArrayFromList(converted));
      }
      Assert(!!shape);
      const elements = [];
      for (let i = 0; i < len; i += 1) {
        const el = Q(yield* Get(value, Value(String(i))));
        const type = TupleStorageTypeAt(shape, i, len)!;
        elements.push(Q(yield* CoerceJSON(el, type, `${path}[${i}]`, JSONMemberSource(source, i))));
      }
      for (let i = len; i < TuplePrefixLength(shape); i += 1) {
        const position = TuplePrefixElement(t, i);
        if (!position || position.Initial === 'none' || position.Initial === undefined) return jsonTypeError(path, t, value);
        elements.push(Q(yield* ConvertValue(position.Initial, position.Type)));
      }
      return X(CreateArrayFromList(elements));
    }
    case 'object': {
      if (!(value instanceof ObjectValue)) {
        return jsonTypeError(path, t, value);
      }
      const valueIsArray = X(IsArray(value));
      if (valueIsArray === Value.true) {
        return jsonTypeError(path, t, value);
      }
      const result = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
      const named = new Set(t.Properties.map((p) => p.key));
      // #sec-coercejsonvalue. Retain the types while constructing this
      // fresh object. Re-admitting the result could rerun a validation hook.
      const backing = new Map<unknown, { TypeRecord: TypeRecord }>();
      const keys = Q(yield* value.OwnPropertyKeys());
      for (const k of keys) {
        if (!(k instanceof JSStringValue) || named.has(k.stringValue())) {
          continue;
        }
        const target = propertyContract(t, k.stringValue());
        if (!target) {
          return Throw.TypeError('$1', Value(`${path === '' ? '' : `at ${path}: `}unknown key "${k.stringValue()}"`));
        }
        const kv = Q(yield* Get(value, k));
        const coerced = Q(yield* CoerceJSON(kv, target.type, `${path}.${k.stringValue()}`, JSONMemberSource(source, k.stringValue())));
        X(CreateDataPropertyOrThrow(result, k, coerced));
        backing.set(k.stringValue(), { TypeRecord: target.type });
      }
      // Each declared field is filled from its JSON value, or takes its default
      // when it is an absent optional; an absent required field is a TypeError.
      for (const p of t.Properties) {
        const key = propertyKeyValue(p.key);
        const present = Q(yield* HasProperty(value, key));
        if (present === Value.true) {
          const pv = Q(yield* Get(value, key));
          const coerced = Q(yield* CoerceJSON(pv, p.type, `${path}.${p.key}`, typeof p.key === 'string' ? JSONMemberSource(source, p.key) : undefined));
          X(CreateDataPropertyOrThrow(result, key, coerced));
          backing.set(p.key, { TypeRecord: p.type });
        } else if (p.optional) {
          // #sec-coercejsonvalue: "If _p_'s [[Initial]] is not ~none~, perform !
          // CreateDataPropertyOrThrow(_result_, _p_'s key, _p_'s [[Initial]])."
          // The member's DECLARED DEFAULT, and nothing where it declares none.
          //
          // This wrote DefaultValueOf(p.type) - the member TYPE's zero - which
          // was wrong twice. A member declaring `= 9` parsed as 0, a plausible
          // number nobody wrote, which is worse than an absent one; and a member
          // declaring no default was filled with a zero where the clause leaves
          // it absent, so a parsed object and the same object built any other
          // way disagreed about which keys it had.
          //
          // CONVERTED to the member's type, as #sec-composite-typeobject-call
          // requires of the same default on the same record, so a parsed default
          // and a supplied value are the same type rather than a Number beside a
          // `uint8`.
          const initial = (p as { initial?: Value }).initial;
          if (initial !== undefined) {
            const converted = Q(yield* ConvertValue(initial, p.type));
            X(CreateDataPropertyOrThrow(result, key, converted));
            backing.set(p.key, { TypeRecord: p.type });
          }
        } else {
          return Throw.TypeError('$1', Value(`${path === '' ? '' : `at ${path}: `}missing required key "${p.key}"`));
        }
      }
      if (backing.size) (result as { TypedProperties?: typeof backing }).TypedProperties = backing;
      if (t.IndexSignatures.length) AcquireIndexDomains(result, t);
      return result;
    }
    case 'parameterized': {
      // Convert against the base type, then run the refinement as a boundary
      // check (its metadata `validate` hook), the same layering as any other
      // typed boundary in the proposal.
      const coerced = Q(yield* CoerceJSON(value, t.Base, path, source));
      const ok = Q(yield* IsOfType(coerced, t));
      return ok ? coerced : jsonTypeError(path, t, value);
    }
    case 'nominal': {
      if (t.EnumMembers) {
        // Compare in the declared integer domain. Projecting either operand
        // to Number could pick a different enumerator or admit a fraction.
        const base = t.Underlying;
        if (base?.Kind === 'primitive' && (base.Name === 'int' || base.Name === 'uint')) {
          const integer = Q(yield* CoerceJSON(value, base, path, source));
          Assert(integer instanceof TypedNumberValue);
          return t.EnumMembers.find((m) => m instanceof TypedNumberValue && m.value === integer.value)
            ?? jsonTypeError(path, t, value, source?.ParseNode.sourceText);
        }
        // #sec-coercejsonvalue: "If value equals the value of an enumerator of
        // type, return that enumerator." An enumerator carries its ENUM as its
        // Type Record while a value read from JSON carries none, and SameValue
        // tells those apart - so every enum-typed member was refused, and the
        // one place an enum's values most often come from could not be read at
        // all. Compare what the two HOLD, which is the reading the reverse
        // conversion `C(n)` already takes.
        // R asserts `instanceof NumberValue`, and an enumerator is a
        // TypedNumberValue - a SIBLING of NumberValue rather than a subclass -
        // so the payload is read directly, as the enum call's own comparison
        // reads it.
        const held = (v: Value) => {
          const read = (v as unknown as { numberValue?: () => number }).numberValue;
          // eslint-disable-next-line @engine262/mathematical-value
          return typeof read === 'function' ? read.call(v) : undefined;
        };
        const wanted = held(value);
        for (const m of t.EnumMembers) {
          const sameContent = wanted !== undefined && held(m) === wanted;
          if (sameContent || SameValue(value, m)) {
            return m;
          }
        }
        return jsonTypeError(path, t, value);
      }
      // A class is built from the parsed object by the
      // literal's rule (`FillClassFromParsedObject`), each member coerced at
      // its field's type as any member of a parsed object is. Read against
      // the class's structure, a parse made a plain object the class's
      // instances are not, and an omitted field with an initializer was a
      // missing key.
      const declaration = (t as { Declaration?: { type?: string } }).Declaration;
      if (declaration?.type === 'ClassDeclaration' || declaration?.type === 'ClassExpression') {
        if (value instanceof ObjectValue && X(IsArray(value)) !== Value.true) {
          const built = Q(yield* FillClassFromParsedObject(value, t, path, (member, key) => {
            const child = JSONMemberSource(source, key);
            return function* coerceMember(fieldType): ValueEvaluator {
              if (fieldType === undefined) return member;
              return Q(yield* CoerceJSON(member, fieldType, `${path}.${key}`, child));
            };
          }, source && JSONConversionSource(source, path)));
          if (built !== undefined) return built;
        }
        return jsonTypeError(path, t, value);
      }
      if (t.Structure) {
        // A type alias for a structural type (the common `type X = { ... }`
        // form) converts against that structure.
        return Q(yield* CoerceJSON(value, SubstituteTypeArguments(t.Structure, t.Declaration, t.Arguments), path, source));
      }
      return jsonTypeError(path, t, value);
    }
    default:
      return jsonTypeError(path, t, value);
  }
}

const codeUnitTable = new Map([
  [0x0008, '\\b'],
  [0x0009, '\\t'],
  [0x000A, '\\n'],
  [0x000C, '\\f'],
  [0x000D, '\\r'],
  [0x0022, '\\"'],
  [0x005C, '\\\\'],
]);

interface State {
  ReplacerFunction: ObjectValue | UndefinedValue;
  Stack: ObjectValue[];
  Indent: string;
  Gap: string;
  PropertyList: JSStringSet | UndefinedValue;
}
/** https://tc39.es/ecma262/#sec-serializejsonproperty */
function* SerializeJSONProperty(state: State, key: JSStringValue, holder: ObjectValue): ValueEvaluator<JSStringValue | UndefinedValue> {
  let value = Q(yield* Get(holder, key)); // eslint-disable-line no-shadow
  if (value instanceof ObjectValue || value instanceof BigIntValue) {
    const toJSON = Q(yield* GetV(value, Value('toJSON')));
    if (IsCallable(toJSON)) {
      value = Q(yield* Call(toJSON, value, [key]));
    }
  }
  if (state.ReplacerFunction !== Value.undefined) {
    value = Q(yield* Call(state.ReplacerFunction, holder, [key, value]));
  }
  if (value instanceof ObjectValue) {
    if ('IsRawJSON' in value) {
      return X(Get(value, Value('rawJSON'))) as JSStringValue;
    }
    if ('NumberData' in value) {
      value = Q(yield* ToNumber(value));
    } else if ('StringData' in value) {
      value = Q(yield* ToString(value));
    } else if (isBooleanObject(value)) {
      value = value.BooleanData;
    } else if (isBigIntObject(value)) {
      value = value.BigIntData;
    }
  }
  if (value === Value.null) {
    return Value('null');
  }
  if (value === Value.true) {
    return Value('true');
  }
  if (value === Value.false) {
    return Value('false');
  }
  if (value instanceof JSStringValue) {
    return QuoteJSONString(value);
  }
  if (value instanceof NumberValue) {
    if (value.isFinite()) {
      return X(ToString(value));
    }
    return Value('null');
  }
  // #sec-typed-json-numbers. Serialize the result of the hooks directly.
  // A sized integer can have more significant bits than a Number.
  if (isTypedNumber(value)) {
    if (typeof value.value === 'bigint') return Value(value.value.toString());
    const n = unwrapToNumber(value);
    if (n.isFinite()) {
      return X(ToString(n));
    }
    return Value('null');
  }
  if (isDecimalObject(value)) {
    if (value.DecimalSpecial !== undefined) return Value('null');
    // Expanding 0e+2 to 000 would not produce a JSON number.
    if (value.DecimalSignificand === 0n && value.DecimalExponent > 0) return Value('0');
    return Value(DecimalToString(value));
  }
  if (value.type === 'Vector' || isComplexObject(value) || isRationalObject(value)) {
    return Throw.TypeError('this numeric type needs an explicit JSON representation');
  }
  if (value instanceof BigIntValue) {
    return Throw.TypeError('Cannot serialize a BigInt to JSON');
  }
  if (value instanceof ObjectValue && !IsCallable(value)) {
    const isArray = Q(IsArray(value));
    if (isArray === Value.true) {
      return Q(yield* SerializeJSONArray(state, value));
    }
    return Q(yield* SerializeJSONObject(state, value));
  }
  return Value.undefined;
}

export function UnicodeEscape(codeUnit: string) {
  const n = codeUnit.charCodeAt(0);
  Assert(n < 0xFFFF);
  return `\u005Cu${n.toString(16).padStart(4, '0')}`;
}

/** https://tc39.es/ecma262/#sec-quotejsonstring */
function QuoteJSONString(value: JSStringValue) { // eslint-disable-line no-shadow
  let product = '\u0022';
  const cpList = [...value.stringValue()].map((c) => c.codePointAt(0)!);
  for (const C of cpList) {
    if (codeUnitTable.has(C)) {
      product = `${product}${codeUnitTable.get(C)}`;
    } else if (C < 0x0020 || isLeadingSurrogate(C) || isTrailingSurrogate(C)) {
      const unit = String.fromCodePoint(C);
      product += UnicodeEscape(unit);
    } else {
      product += UTF16EncodeCodePoint(C as CodePoint);
    }
  }
  product = `${product}\u0022`;
  return Value(product);
}

/** https://tc39.es/ecma262/#sec-serializejsonobject */
function* SerializeJSONObject(state: State, value: ObjectValue): ValueEvaluator<JSStringValue> {
  if (state.Stack.includes(value)) {
    return Throw.TypeError('Cannot JSON stringify a circular structure');
  }
  state.Stack.push(value);
  const stepback = state.Indent;
  state.Indent = `${state.Indent}${state.Gap}`;
  let K: IterableIterator<JSStringValue>;
  if (!(state.PropertyList instanceof UndefinedValue)) {
    K = state.PropertyList.keys();
  } else {
    K = Q(yield* EnumerableOwnProperties(value, 'key')).values();
  }
  const partial = [];
  for (const P of K) {
    const strP = Q(yield* SerializeJSONProperty(state, P, value));
    if (!(strP instanceof UndefinedValue)) {
      let member = QuoteJSONString(P).stringValue();
      member = `${member}:`;
      if (state.Gap !== '') {
        member = `${member} `;
      }
      member = `${member}${strP.stringValue()}`;
      partial.push(member);
    }
  }
  let final;
  if (partial.length === 0) {
    final = Value('{}');
  } else {
    if (state.Gap === '') {
      const properties = partial.join(',');
      final = Value(`{${properties}}`);
    } else {
      const separator = `,\u000A${state.Indent}`;
      const properties = partial.join(separator);
      final = Value(`{\u000A${state.Indent}${properties}\u000A${stepback}}`);
    }
  }
  state.Stack.pop();
  state.Indent = stepback;
  return final;
}

/** https://tc39.es/ecma262/#sec-serializejsonarray */
function* SerializeJSONArray(state: State, value: ObjectValue): PlainEvaluator<JSStringValue | ThrowCompletion> {
  if (state.Stack.includes(value)) {
    return Throw.TypeError('Cannot JSON stringify a circular structure');
  }
  state.Stack.push(value);
  const stepback = state.Indent;
  state.Indent = `${state.Indent}${state.Gap}`;
  const partial = [];
  const len = Q(yield* LengthOfArrayLike(value));
  let index = 0;
  while (index < len) {
    const indexStr = X(ToString(F(index)));
    const strP = Q(yield* SerializeJSONProperty(state, indexStr, value));
    if (strP instanceof UndefinedValue) {
      partial.push('null');
    } else {
      partial.push(strP.stringValue());
    }
    index += 1;
  }
  let final;
  if (partial.length === 0) {
    final = Value('[]');
  } else {
    if (state.Gap === '') {
      const properties = partial.join(',');
      final = Value(`[${properties}]`);
    } else {
      const separator = `,\u000A${state.Indent}`;
      const properties = partial.join(separator);
      final = Value(`[\u000A${state.Indent}${properties}\u000A${stepback}]`);
    }
  }
  state.Stack.pop();
  state.Indent = stepback;
  return final;
}

/** https://tc39.es/ecma262/#sec-json.stringify */
function* JSON_stringify([value = Value.undefined, replacer = Value.undefined, _space = Value.undefined]: Arguments): ValueEvaluator {
  const stack: ObjectValue[] = [];
  const indent = '';
  let PropertyList: JSStringSet | UndefinedValue = Value.undefined;
  let ReplacerFunction: ObjectValue | UndefinedValue = Value.undefined;
  if (replacer instanceof ObjectValue) {
    if (IsCallable(replacer)) {
      ReplacerFunction = replacer;
    } else {
      const isArray = Q(IsArray(replacer));
      if (isArray === Value.true) {
        PropertyList = new JSStringSet();
        const len = Q(yield* LengthOfArrayLike(replacer));
        let k = 0;
        while (k < len) {
          const vStr = X(ToString(F(k)));
          const v = Q(yield* Get(replacer, vStr));
          let item: JSStringValue | UndefinedValue = Value.undefined;
          if (v instanceof JSStringValue) {
            item = v;
          } else if (v instanceof NumberValue) {
            item = X(ToString(v));
          } else if (v instanceof ObjectValue) {
            if ('StringData' in v || 'NumberData' in v) {
              item = Q(yield* ToString(v));
            }
          }
          if (!(item instanceof UndefinedValue) && !PropertyList.has(item)) {
            PropertyList.add(item);
          }
          k += 1;
        }
      }
    }
  }
  let space: Value | number = _space;
  if (space instanceof ObjectValue) {
    if ('NumberData' in space) {
      space = Q(yield* ToNumber(space));
    } else if ('StringData' in space) {
      space = Q(yield* ToString(space));
    }
  }
  let gap: string;
  // The same shape as the Array constructor's length: the indentation argument
  // is a numeric position, and a typed one was silently ignored - `stringify(v,
  // null, 3)` indented and `stringify(v, null, (3 := uint32))` did not. Every
  // other numeric-reading site in this file already routes through
  // unwrapToNumber; this one was missed.
  if (isTypedNumber(space)) {
    space = unwrapToNumber(space);
  }
  if (space instanceof NumberValue) {
    space = Math.min(10, X(ToIntegerOrInfinity(space)));
    if (space < 1) {
      gap = '';
    } else {
      gap = ' '.repeat(space);
    }
  } else if (space instanceof JSStringValue) {
    if (space.stringValue().length <= 10) {
      gap = space.stringValue();
    } else {
      gap = space.stringValue().slice(0, 10);
    }
  } else {
    gap = '';
  }
  const wrapper = OrdinaryObjectCreate(surroundingAgent.intrinsic('%Object.prototype%'));
  X(CreateDataPropertyOrThrow(wrapper, Value(''), value));
  const state: State = {
    ReplacerFunction, Stack: stack, Indent: indent, Gap: gap, PropertyList,
  };
  return Q(yield* SerializeJSONProperty(state, Value(''), wrapper));
}

/** https://tc39.es/ecma262/#sec-json.rawjson */
function* JSON_rawJSON([text = Value.undefined]: Arguments): ValueEvaluator {
  const jsonString = Q(yield* ToString(text));
  const str = jsonString.stringValue();
  if (str === '') {
    return Throw.SyntaxError('Unexpected token in JSON');
  }
  const forbiddenChar = ['\u0009', '\u000A', '\u000D', '\u0020', '\u005B', '\u007B'];
  if (forbiddenChar.includes(str[0]) || forbiddenChar.includes(str[str.length - 1])) {
    return Throw.SyntaxError('Unexpected token in JSON');
  }
  const parseResult = Q(ParseJSON(jsonString.stringValue()));
  const value = parseResult.Value;
  Assert(value instanceof JSStringValue || value instanceof NumberValue || value instanceof BooleanValue || value === Value.null);
  {
    const firstCodeUnit = str[0].charCodeAt(0);
    Assert(
      (firstCodeUnit >= 0x0061 && firstCodeUnit <= 0x007A)
      || (firstCodeUnit >= 0x0030 && firstCodeUnit <= 0x0039)
      || firstCodeUnit === 0x0022
      || firstCodeUnit === 0x002D,
    );
  }
  {
    const lastCodeUnit = str[str.length - 1].charCodeAt(0);
    Assert(
      (lastCodeUnit >= 0x0061 && lastCodeUnit <= 0x007A)
      || (lastCodeUnit >= 0x0030 && lastCodeUnit <= 0x0039)
      || lastCodeUnit === 0x0022,
    );
  }
  const obj = OrdinaryObjectCreate(Value.null, ['IsRawJSON']);
  X(CreateDataPropertyOrThrow(obj, Value('rawJSON'), jsonString));
  X(SetIntegrityLevel(obj, 'frozen'));
  return obj;
}

/** https://tc39.es/ecma262/#sec-json.israwjson */
function JSON_isRawJSON([value = Value.undefined]: Arguments) {
  if (value instanceof ObjectValue && 'IsRawJSON' in value) {
    return Value.true;
  }
  return Value.false;
}

/** https://tc39.es/ecma262/#sec-static-semantics-shallowestcontainedjsonvalue */
function ShallowestContainedJSONValue(root: ParseNode): ParseNode | undefined {
  // Both ordinary reviver calls and the typed overload use this operation.
  // In a validated JSON tree the only UnaryExpression is a negative number.
  const queue = [root];
  for (const candidate of queue) {
    switch (candidate.type) {
      case 'NullLiteral':
      case 'BooleanLiteral':
      case 'NumericLiteral':
      case 'StringLiteral':
      case 'ArrayLiteral':
      case 'ObjectLiteral':
      case 'UnaryExpression':
        return candidate;
      default:
        queue.push(...avoid_using_children(candidate));
    }
  }
  return undefined;
}

export function bootstrapJSON(realmRec: Realm) {
  const json = bootstrapPrototype(realmRec, [
    ['parse', JSON_parse, 2],
    ['stringify', JSON_stringify, 3],
    ['rawJSON', JSON_rawJSON, 1],
    ['isRawJSON', JSON_isRawJSON, 1],
  ], realmRec.Intrinsics['%Object.prototype%'], 'JSON');

  realmRec.Intrinsics['%JSON%'] = json;
  realmRec.Intrinsics['%JSON.parse%'] = X(Get(json, Value('parse'))) as FunctionObject;
  realmRec.Intrinsics['%JSON.stringify%'] = X(Get(json, Value('stringify'))) as FunctionObject;
}

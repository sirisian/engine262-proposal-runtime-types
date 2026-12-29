import { gap } from '../reactivity/cursor.mts';
import { borrowed, storageChanged, external, refused } from '../reactivity/collector.mts';
import type { NumericStoreInput } from '../type-system/store-admission.mts';
import type { ConstructionSelections } from '../type-system/result-dependencies.mts';
import { Q, X, type ThrowCompletion } from '../completion.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import {
  BigIntValue, NumberValue, ObjectValue, TypedNumberValue, Value,
  type PrivateName,
} from '../value.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { IsPlainData, IsValueType, IsValueTypeClass, LayoutOf } from '../type-system/layout.mts';
import { RuntimeTypeOf } from '../type-system/runtime.mts';
import type { TypedArrayObject } from '../intrinsics/TypedArray.mts';
import { ToIndexType } from './runtime-types.mts';
import { OrdinaryGetPrototypeOf } from './objects.mts';
import { isArrayExoticObject } from './array-objects.mts';
import { BufferElementType, PlacedInstance } from './placement.mts';
import { InstallValueClassPrivateMethods, RecordClassConstructors } from './function-operations.mts';
import type { ArrayBufferObject } from './arraybuffer-objects.mts';
import { MakeTypedArrayWithBufferWitnessRecord, IsTypedArrayOutOfBounds } from './typedarray-objects.mts';
import type { FunctionObject } from '#self';
import {
  GetValueFromBuffer, SetValueInBuffer, IsDetachedBuffer, OrdinaryObjectCreate, R, RequireType,
  ToLength, AllocateArrayBuffer, ArrayCreate, ScalarRestOwner,
  Throw, ToIndex, surroundingAgent, Get, WithArrayDefinitionCheck, Set as SetValueOnObject,
} from '#self';

/**
 * proposal-runtime-types (README, "Views"): `[].<T>(buffer, byteOffset,
 * byteElementLength)` is a VIEW over bytes that already exist, as distinct from
 * an allocation. It is a call on the type rather than a `new`, because nothing
 * is constructed.
 *
 * "The `buffer` argument accepts any typed array as well as existing
 * `TypedArray`, `ArrayBuffer`, and `SharedArrayBuffer` instances, so a
 * `[].<uint8>` and a `Uint8Array` viewing the same buffer alias the same
 * memory."
 *
 * `byteElementLength` defaults to the element type's size and MAY DIFFER FROM
 * IT - the design's own example reads `uint16`s at a 3-byte stride out of an
 * array of a 3-byte class. So the stride is carried rather than derived, and a
 * view's element addressing is offset plus index times stride.
 *
 * Derived views retain the original owned-allocation obligation unchanged.
 */
export interface ArrayViewSource {
  /**
   * For a projection of an SoA column: the container and the generation its
   * allocation had when the projection was taken. A growth that reallocates
   * bumps the generation, and the projection then describes memory the
   * container no longer uses - so it is refused rather than read.
   */
  readonly SourceGeneration?: { readonly Generation: number };
  readonly TakenAtGeneration?: number;
}

export interface ArrayViewBacking extends ArrayViewSource {
  readonly Element: TypeRecord;
  readonly Buffer: ArrayBufferObject;
  readonly ByteOffset: number;
  readonly Stride: number;
  /** The declared extent, or ~dynamic~ for a length-tracking view. */
  readonly Extent: number | 'dynamic';
  /** For a fixed view, the byte extent recorded at construction. */
  readonly ByteExtent: number;
  /**
   * For an array placed inside something else on the buffer - a fixed-array
   * field of a placed instance - the enclosing allocation's own liveness rule,
   * which it keeps as a nested placed instance does.
   */
  readonly CheckLive?: () => ThrowCompletion | undefined;
  /**
   * The byte order of a scalar element, where a field's `@endian` fixes it:
   * *true* for little, *false* for big. Absent, the platform's, as a
   * `TypedArray`'s.
   */
  readonly LittleEndian?: boolean;
}

const views = new WeakMap<object, ArrayViewBacking>();

export function ArrayViewBackingOf(instance: object): ArrayViewBacking | undefined {
  return views.get(instance);
}

/** Where a placed array's elements are, and what it is an instance of. */
export interface PlacedArrayOptions extends ArrayViewSource {
  /** For a class over an array: its prototype, and the class it was constructed as. */
  readonly prototype?: ObjectValue;
  readonly classConstructor?: ObjectValue;
  readonly checkLive?: () => ThrowCompletion | undefined;
  readonly littleEndian?: boolean;
}

/** The bytes _extent_ elements of _elementByteLength_ bytes occupy at _stride_: the last one ends the run. */
function placedByteExtent(extent: number, stride: number, elementByteLength: number): number {
  return extent === 0 ? 0 : Math.max(extent * stride, (extent - 1) * stride + elementByteLength);
}

/**
 * #sec-array-and-tuple-types, the placement forms: an ARRAY of a fixed extent
 * whose elements are a buffer's bytes. It is what `new(buffer, byteOffset,
 * byteElementLength) [N].<T>()` makes, what a fixed-array field of a placed
 * instance reads as, and what an element of a window over fixed arrays is.
 *
 * It is an Array of the array type, as any `[N].<T>` is - `Array.isArray`
 * holds of it and `Reflect.typeOf` answers the array type, or the class for a
 * class over an array - whose element reads and writes go through the same
 * decode and encode a window's do, at its offset plus index times stride. A
 * placed class instance is the same thing for a class: an instance of its
 * class whose fields are the bytes.
 */
export function PlacedArray(arrayType: TypeRecord, buffer: ArrayBufferObject, byteOffset: number, stride: number, options: PlacedArrayOptions = {}): ObjectValue | null {
  const extent = (arrayType as { Extent?: unknown }).Extent;
  const element = (arrayType as { Element?: TypeRecord }).Element;
  if (arrayType.Kind !== 'array' || typeof extent !== 'number' || !element) {
    return null;
  }
  const elementLayout = LayoutOf(element);
  if (!elementLayout) {
    return null;
  }
  const array = X(ArrayCreate(extent)) as ObjectValue;
  // The class's prototype before the stamp, which swaps only an ordinary one.
  if (options.prototype !== undefined) {
    X(array.SetPrototypeOf(options.prototype));
  }
  if (options.classConstructor !== undefined) {
    RecordClassConstructors(array, options.classConstructor);
    InstallValueClassPrivateMethods(array);
  }
  StampTypedArray(array, element);
  (array as { TypedExtent?: number }).TypedExtent = extent;
  views.set(array as unknown as object, {
    Element: element,
    Buffer: buffer,
    ByteOffset: byteOffset,
    Stride: stride,
    Extent: extent,
    ByteExtent: placedByteExtent(extent, stride, elementLayout.byteLength),
    SourceGeneration: options.SourceGeneration,
    TakenAtGeneration: options.TakenAtGeneration,
    CheckLive: options.checkLive,
    LittleEndian: options.littleEndian,
  });
  // As extensible as the array or instance a construction makes: a fixed
  // array is, and an instance of a class that seals its instances is not.
  if ((options.classConstructor as { SealInstances?: boolean } | undefined)?.SealInstances) {
    X(array.PreventExtensions());
  }
  return array;
}

/**
 * Store each element of _source_ into the placed array _target_, through the
 * element store's own checks: a whole-array store to a fixed-array field or
 * element of a buffer, and the elements a placement construction made.
 */
export function* CopyIntoPlacedArray(target: ObjectValue, source: Value): PlainEvaluator<boolean> {
  const backing = views.get(target as unknown as object);
  if (backing === undefined || !(source instanceof ObjectValue) || typeof backing.Extent !== 'number') {
    return Throw.TypeError('an element of this type cannot be viewed in a buffer');
  }
  for (let index = 0; index < backing.Extent; index += 1) {
    const element = Q(yield* Get(source, Value(String(index))));
    Q(yield* WriteArrayViewElement(backing, index, element));
  }
  return true;
}

/** Where a placement `new` of an array type puts its elements, validated before anything is constructed. */
export interface ArrayPlacement {
  readonly ArrayType: TypeRecord;
  readonly Buffer: ArrayBufferObject;
  readonly ByteOffset: number;
  readonly Stride: number;
  /** For a class over an array: the class, whose instance the placed array is. */
  readonly Class?: ObjectValue;
}

/**
 * The placement of `new(buffer, byteOffset, byteElementLength) [N].<T>()`, or
 * of a value class over a fixed-length array, or undefined where the
 * constructor is neither. The third argument is the byte length reserved for
 * each element and defaults to the element type's `byteLength`
 * (#sec-type-arguments-and-placement-new-in-expression-position).
 */
export function* ValidateArrayPlacement(constructor: Value, args: readonly Value[]): PlainEvaluator<ArrayPlacement | undefined> {
  const own = (constructor as { TypeRecord?: TypeRecord }).TypeRecord;
  const classBase = (constructor as { ValueArrayBase?: TypeRecord | null }).ValueArrayBase ?? undefined;
  const arrayType = own?.Kind === 'array' ? own : classBase;
  if (arrayType === undefined || arrayType.Kind !== 'array') {
    return undefined;
  }
  const buffer = args[0];
  if (!buffer || typeof buffer !== 'object' || !('ArrayBufferData' in buffer)) {
    // `new (a)[0].<T>()` was JavaScript's construction of what `a[0]` holds,
    // specialized; it is the array form now, and an array where the buffer
    // goes is that reading. Say how to write the construction.
    if (buffer instanceof ObjectValue && isArrayExoticObject(buffer)) {
      return Throw.TypeError('the first placement argument must be an ArrayBuffer; `new (a)[i].<T>()` places an array of type `[i].<T>`, and `new (a[i]).<T>()` constructs what `a[i]` holds');
    }
    return Throw.TypeError('the first placement argument must be an ArrayBuffer');
  }
  const extent = (arrayType as { Extent?: unknown }).Extent;
  const element = (arrayType as { Element?: TypeRecord }).Element;
  if (typeof extent !== 'number' || element === undefined) {
    return Throw.TypeError('a placement allocation of an array needs a fixed extent');
  }
  const elementLayout = LayoutOf(element);
  // The bytes are the elements, so an element holding a reference at any
  // depth is refused as a window over it is: read back, the bytes would be a
  // forged reference.
  if (!elementLayout || !IsPlainData(element)) {
    return Throw.TypeError('a placement allocation needs a type with a layout');
  }
  const byteOffset = args.length > 1 ? Number(Q(yield* ToIndex(args[1]!))) : 0;
  const stride = args.length > 2 ? Number(Q(yield* ToIndex(args[2]!))) : elementLayout.byteLength;
  if (stride === 0 && extent > 0) {
    return Throw.TypeError('a placement element cannot have a zero byte length');
  }
  if (IsDetachedBuffer(buffer as ArrayBufferObject)) {
    return Throw.TypeError('this instance is placed on a detached buffer');
  }
  if (byteOffset + placedByteExtent(extent, stride, elementLayout.byteLength) > bufferByteLength(buffer as ArrayBufferObject)) {
    return Throw.RangeError('the placement extent exceeds the buffer');
  }
  return {
    ArrayType: arrayType,
    Buffer: buffer as ArrayBufferObject,
    ByteOffset: byteOffset,
    Stride: stride,
    Class: classBase !== undefined && constructor instanceof ObjectValue ? constructor : undefined,
  };
}

/**
 * The array a placement construction made, on its buffer: the elements the
 * construction gave _constructed_ are stored at their positions, and the
 * array returned is the one over those bytes. Bytes between elements keep
 * the buffer's contents.
 */
export function* PlaceConstructedArray(placement: ArrayPlacement, constructed: Value): PlainEvaluator<ObjectValue> {
  let prototype: ObjectValue | undefined;
  if (placement.Class !== undefined && constructed instanceof ObjectValue) {
    const own = Q(yield* constructed.GetPrototypeOf());
    prototype = own instanceof ObjectValue ? own : undefined;
  }
  const placed = PlacedArray(placement.ArrayType, placement.Buffer, placement.ByteOffset, placement.Stride, {
    prototype,
    classConstructor: placement.Class,
  });
  if (placed === null) {
    return Throw.TypeError('a placement allocation needs a type with a layout');
  }
  Q(yield* CopyIntoPlacedArray(placed, constructed));
  return placed;
}

function bufferByteLength(buffer: ArrayBufferObject): number {
  return (buffer as unknown as { ArrayBufferData?: { byteLength: number } }).ArrayBufferData?.byteLength ?? 0;
}

/**
 * "A `[].<T>` view is LENGTH-TRACKING: its `length` derives from the buffer's
 * current byte length, growing and shrinking as the buffer is resized. A fixed
 * `[N].<T>` view has a fixed byte extent recorded at construction; if the buffer
 * shrinks below that extent the view is out of bounds and access throws a
 * TypeError until regrowth covers it. Buffer detachment is permanent."
 */
export function ArrayViewLength(backing: ArrayViewBacking): number {
  if (IsDetachedBuffer(backing.Buffer)) {
    return 0;
  }
  if (backing.Extent !== 'dynamic') {
    // #sec-array-views: a FIXED view whose bytes have ceased to exist reports a
    // length of +0F, as a `%TypedArray%` in the same position does. It reported
    // its ORIGINAL extent, so a view over a buffer that had shrunk beneath it
    // described a run of elements none of which could be read - every access
    // already refused, and only the count disagreed.
    if (backing.ByteOffset + backing.ByteExtent > bufferByteLength(backing.Buffer)) {
      return 0;
    }
    return backing.Extent;
  }
  const available = bufferByteLength(backing.Buffer) - backing.ByteOffset;
  return available <= 0 ? 0 : Math.floor(available / backing.Stride);
}

export function RequireArrayViewLive(backing: ArrayViewBacking) {
  const enclosing = backing.CheckLive?.();
  if (enclosing !== undefined) {
    return enclosing;
  }
  if (IsDetachedBuffer(backing.Buffer)) {
    return Throw.TypeError('this view is over a detached buffer');
  }
  const sourceFailure = RequireArrayViewSourceLive(backing);
  if (sourceFailure !== undefined) {
    return sourceFailure;
  }
  if (backing.Extent !== 'dynamic'
      && backing.ByteOffset + backing.ByteExtent > bufferByteLength(backing.Buffer)) {
    // A fixed view is temporarily out of bounds when its extent is missing.
    // Regrowth restores it; actual detachment is checked separately above.
    return Throw.TypeError('this view is over a buffer that no longer covers it');
  }
  return undefined;
}

/** Compare the captured generation, never refresh it from the owner. */
export function RequireArrayViewSourceLive(source: ArrayViewSource) {
  if (source.SourceGeneration !== undefined
      && source.SourceGeneration.Generation !== source.TakenAtGeneration) {
    return Throw.TypeError('this column projection is into an SoA that has since grown');
  }
  return undefined;
}

/** Source validity at a byte-view derivation boundary, after argument effects. */
export function RequireBufferViewSourceLive(source: Value | undefined) {
  if (!(source instanceof ObjectValue)) {
    return undefined;
  }
  const view = ArrayViewBackingOf(source);
  if (view !== undefined) {
    return RequireArrayViewLive(view);
  }
  if ('TypedArrayName' in source
      && IsTypedArrayOutOfBounds(MakeTypedArrayWithBufferWitnessRecord(source as TypedArrayObject, 'seq-cst'))) {
    return Throw.TypeError('this view is over a buffer that no longer covers it');
  }
  return undefined;
}

/** An element read: decode at the view's offset plus index times stride. */
export function* ReadArrayViewElement(backing: ArrayViewBacking, index: number): ValueEvaluator {
  const live = RequireArrayViewLive(backing);
  if (live) {
    return live;
  }
  // #sec-span-type: an out-of-range read RAISES rather than answering
  // *undefined*. A window over a buffer is bounds-checked exactly as one over
  // an owned array is, and as an owned array is - only a PLAIN array keeps
  // JavaScript's `undefined`, which #sec-array-and-tuple-types pins.
  //
  // This answered *undefined* while the array-backed window raised, so the one
  // type stood for two different behaviours at the same operation, which is the
  // divergence the window was introduced to end.
  if (index < 0 || index >= ArrayViewLength(backing) || !Number.isInteger(index)) {
    return Throw.RangeError('$1 is out of range', Value(String(index)));
  }
  const type = BufferElementType(backing.Element);
  if (type === null) {
    // A CLASS ELEMENT reads through a placement-backed instance, the same object
    // a placement `new` produces and an SoA column already built for a nested
    // field. Without this every element access on a class-typed window answered
    // "an element of this type cannot be viewed in a buffer" while the
    // array-backed window read the same element correctly - one type standing
    // for two behaviours at the same operation.
    //
    // The instance ALIASES the buffer, which is what `const ref e = view[i]`
    // wants. A plain `const e = view[i]` still copies, because the copy happens
    // where the binding is made (#sec-value-type-copying) and not here.
    const placed = Q(yield* PlacedInstance(
      backing.Element,
      backing.Buffer,
      backing.ByteOffset + index * backing.Stride,
      backing.Stride,
      () => RequireArrayViewLive(backing),
    ));
    if (placed) {
      return placed;
    }
    // A FIXED-ARRAY ELEMENT is an array over the element's bytes, as a class
    // element is an instance over them.
    const inner = PlacedArrayOverElement(backing, index);
    if (inner) {
      return inner;
    }
    return Throw.TypeError('an element of this type cannot be viewed in a buffer');
  }
  const raw = GetValueFromBuffer(backing.Buffer, backing.ByteOffset + index * backing.Stride, type, true, 'unordered', backing.LittleEndian);
  // A 64-bit element kind reads back as a BigInt (ECMA-262's representation);
  // the element's own type carries a wide value exactly, as a bigint, so it is
  // wrapped as the typed value it was written as, not returned raw.
  if (raw instanceof BigIntValue) {
    return new TypedNumberValue(R(raw) as unknown as number, backing.Element);
  }
  return raw instanceof NumberValue ? new TypedNumberValue(R(raw) as number, backing.Element) : raw;
}

/** The element at _index_ of a window whose element type is a fixed-length array, as a placed array; or null. */
function PlacedArrayOverElement(backing: ArrayViewBacking, index: number): ObjectValue | null {
  const inner = (backing.Element as { Element?: TypeRecord }).Element;
  const innerLayout = inner ? LayoutOf(inner) : null;
  if (backing.Element.Kind !== 'array' || !innerLayout) return null;
  // The element keeps the window's liveness: a window over an SoA column that
  // has since grown, or over a buffer that no longer covers it, refuses its
  // elements' elements as it refuses its own.
  return PlacedArray(backing.Element, backing.Buffer, backing.ByteOffset + index * backing.Stride, innerLayout.byteLength, {
    checkLive: () => RequireArrayViewLive(backing),
  });
}

/** An element write: the store check first, then encode at the same position. */
export function* WriteArrayViewElement(backing: ArrayViewBacking, index: number, value: Value, input?: NumericStoreInput): PlainEvaluator<boolean> {
  const live = RequireArrayViewLive(backing);
  if (live) {
    return live;
  }
  // As with the read: an out-of-range write raises rather than silently doing
  // nothing. Answering *false* here made a store vanish without a word.
  if (index < 0 || index >= ArrayViewLength(backing) || !Number.isInteger(index)) {
    return Throw.RangeError('$1 is out of range', Value(String(index)));
  }
  const type = BufferElementType(backing.Element);
  if (type === null) {
    // A WHOLE-ELEMENT write over a class element copies the source's fields into
    // the slot, which is what the array-backed window already does for
    // `s[0] = v`. Assigning field by field through the placed instance rather
    // than blitting bytes, so a bit-field, an explicit offset and a nested class
    // each go through the rule that placed them.
    const source = Q(yield* RequireType(value, backing.Element));
    const innerArray = PlacedArrayOverElement(backing, index);
    if (innerArray) {
      return Q(yield* CopyIntoPlacedArray(innerArray, source));
    }
    const placed = Q(yield* PlacedInstance(
      backing.Element,
      backing.Buffer,
      backing.ByteOffset + index * backing.Stride,
      backing.Stride,
      () => RequireArrayViewLive(backing),
    ));
    if (!placed || !(source instanceof ObjectValue)) {
      return Throw.TypeError('an element of this type cannot be viewed in a buffer');
    }
    const layout = LayoutOf(backing.Element) as { fields?: readonly { key: string | PrivateName }[] } | null;
    for (const field of layout?.fields ?? []) {
      if (typeof field.key !== 'string') {
        continue;
      }
      const fieldValue = Q(yield* Get(source, Value(field.key)));
      Q(yield* SetValueOnObject(placed, Value(field.key), fieldValue, Value.true));
    }
    return true;
  }
  if (input) value = Q(yield* input(backing.Element));
  const converted = Q(yield* RequireType(value, backing.Element));
  // Admission can execute user conversions. Recheck the view and index before
  // touching bytes; a tracking view may have lost this element in the meantime.
  Q(RequireArrayViewLive(backing));
  if (index >= ArrayViewLength(backing)) {
    return Throw.RangeError('$1 is out of range', Value(String(index)));
  }
  // A 64-bit element kind is written as a BigInt, as ECMA-262's BigInt64 and
  // BigUint64 typed arrays are (SetValueInBuffer asserts it): a `uint64` held
  // as a typed number reached it as a Number (the binary packet
  // writer's `Span.<uint8>` over its `uint.<64>` words).
  const wide = type === 'BigInt64' || type === 'BigUint64';
  const raw = converted instanceof TypedNumberValue ? (converted as unknown as { value: number | bigint }).value : undefined;
  const numeric = raw !== undefined
    ? (wide ? Value(typeof raw === 'bigint' ? raw : BigInt(Math.trunc(raw))) : Value(Number(raw)))
    : converted;
  Q(yield* SetValueInBuffer(backing.Buffer, backing.ByteOffset + index * backing.Stride, type, numeric as NumberValue, true, 'unordered', backing.LittleEndian));
  return true;
}

/**
 * Construct `[].<T>(buffer, byteOffset, byteElementLength)`.
 *
 * The buffer argument accepts an ArrayBuffer, a SharedArrayBuffer, or any typed
 * array - including one of this proposal's own views - so that two views over
 * the same bytes alias, which the design says is the point of reinterpreting a
 * buffer.
 */
export function* CreateArrayView(element: TypeRecord, extent: number | 'dynamic', args: readonly Value[]): ValueEvaluator {
  const layout = LayoutOf(element);
  if (!layout) {
    return Throw.TypeError('a view needs an element type with a layout');
  }
  const source = args[0];
  let buffer: ArrayBufferObject | undefined;
  let baseOffset = 0;
  let sourceView: ArrayViewBacking | undefined;
  if (source instanceof ObjectValue && 'ArrayBufferData' in source) {
    buffer = source as unknown as ArrayBufferObject;
  } else if (source instanceof ObjectValue) {
    // A typed array, or one of this proposal's views, viewed at its own base.
    const inner = ArrayViewBackingOf(source as unknown as object);
    if (inner) {
      sourceView = inner;
      buffer = inner.Buffer;
      baseOffset = inner.ByteOffset;
    } else {
      const viewed = (source as unknown as { ViewedArrayBuffer?: ArrayBufferObject, ByteOffset?: number });
      if (viewed.ViewedArrayBuffer) {
        buffer = viewed.ViewedArrayBuffer;
        baseOffset = viewed.ByteOffset ?? 0;
      } else {
        // A FIXED OWNED ARRAY is a source too. Its bytes exist on request
        // (`MaterializeArrayBytes`), so `Span.<V>(buf)` is the same operation as
        // `Span.<V>(buf.buffer)` and was refused only because the source was
        // named rather than its storage. The message listed three sources and an
        // owned array had become a fourth in every respect except being
        // accepted.
        //
        // A DYNAMIC array is not one: materialisation is restricted to a fixed
        // extent, since a growable array cannot hand out a window without
        // freezing or desynchronising, so this returns *undefined* for one and
        // the refusal below still stands.
        const owned = Q(yield* MaterializeArrayBytes(source));
        if (owned !== undefined) {
          buffer = owned;
          baseOffset = 0;
        }
      }
    }
  }
  if (!buffer) {
    return Throw.TypeError('a view needs an ArrayBuffer, a SharedArrayBuffer, or a typed array');
  }
  const byteOffset = args.length > 1 ? Number(Q(yield* ToIndex(args[1]!))) : 0;
  // proposal-runtime-types #sec-array-views: the third argument is the COUNT
  // and the fourth is the stride.
  //
  // Every other view constructor in the language takes `(buffer, byteOffset,
  // count)` and makes the fixed/length-tracking distinction by whether that
  // third argument is there - `new Uint8Array(b, 0)` tracks and
  // `new Uint8Array(b, 0, 8)` does not. Taking a STRIDE in that position made a
  // familiar-looking call mean something else: `Span.<uint8>(b, 0, 4)` was a
  // view of 2 elements where `new Uint8Array(b, 0, 4)` is a view of 4, and
  // neither reported anything. The stride is last because nothing else in the
  // language has one - `%TypedArray%` cannot address interleaved data at all -
  // so the rare capability takes the rare position.
  // #sec-toindextype: both of these are COUNTS, so they are CHECKED
  // rather than coerced. `ToIndex` accepted anything convertible, so
  // `Span.<uint8>(b, 0, "4", 1)` was admitted through an `any`-typed value while
  // the checker refused the same call - the disagreement the clause names for
  // `reserve` and which reached here through the same door.
  const stride = args.length > 3 ? Q(yield* ToIndexType(args[3]!)) : layout.byteLength;
  const givenCount = args.length > 2 && args[2] !== Value.undefined
    ? Q(yield* ToIndexType(args[2]!))
    : undefined;
  // A count given fixes the extent; a count omitted leaves it tracking. An
  // extent from the type still wins, since `[N].<T>(buffer)` states it there.
  const resolvedExtent = extent !== 'dynamic' ? extent : (givenCount ?? 'dynamic');
  if (stride === 0) {
    return Throw.TypeError('a view element cannot have a zero byte length');
  }
  // A view reinterprets a buffer's bytes as its element type, so the element
  // must be PLAIN DATA. A type holding a reference at any depth must not be laid
  // over bytes a program controls: the bytes would be read back as a reference,
  // which hands out a forged one, and read the other way they disclose a real
  // one. `hasLayout` cannot make this distinction - a class holding a nullable
  // `dynamic` field has a layout, a pointer's, and is exactly the case to refuse.
  //
  // Refused HERE rather than at the first element access, so a view that could
  // never be read does not construct and report a length first.
  if (!IsPlainData(element)) {
    return Throw.TypeError('an element of this type cannot be viewed in a buffer');
  }
  Q(RequireBufferViewSourceLive(source));
  if (IsDetachedBuffer(buffer)) {
    return Throw.TypeError('this view is over a detached buffer');
  }
  const offset = baseOffset + byteOffset;
  const byteExtent = resolvedExtent === 'dynamic' ? 0 : resolvedExtent * stride;
  if (resolvedExtent !== 'dynamic' && offset + byteExtent > bufferByteLength(buffer)) {
    return Throw.RangeError('the view extent exceeds the buffer');
  }
  const view = OrdinaryObjectCreate(surroundingAgent.currentRealmRecord.Intrinsics['%Span.prototype%']);
  views.set(view as unknown as object, {
    Element: element, Buffer: buffer, ByteOffset: offset, Stride: stride, Extent: resolvedExtent, ByteExtent: byteExtent,
    SourceGeneration: sourceView?.SourceGeneration, TakenAtGeneration: sourceView?.TakenAtGeneration,
  });
  X(view.PreventExtensions());
  return view;
}

/**
 * A view built directly over a known extent of a buffer, rather than from user
 * arguments. This is what an SoA's `fields` projection returns: the column is
 * already a contiguous run at a known offset and stride, so there is nothing to
 * parse and nothing to check.
 */
export function MakeArrayView(element: TypeRecord, buffer: ArrayBufferObject, byteOffset: number, stride: number, extent: number | 'dynamic', source?: ArrayViewSource): ObjectValue {
  const view = OrdinaryObjectCreate(surroundingAgent.currentRealmRecord.Intrinsics['%Span.prototype%']);
  views.set(view as unknown as object, {
    Element: element,
    Buffer: buffer,
    ByteOffset: byteOffset,
    Stride: stride,
    Extent: extent,
    ByteExtent: extent === 'dynamic' ? 0 : extent * stride,
    SourceGeneration: source?.SourceGeneration,
    TakenAtGeneration: source?.TakenAtGeneration,
  });
  X(view.PreventExtensions());
  return view;
}

/**
 * proposal-runtime-types #sec-span-type: a window over an OWNED array, as
 * distinct from one over a buffer's bytes.
 *
 * A view knows a buffer, an offset, and a stride; there is nothing to decode
 * here, because the storage is the array's own indexed elements. What the two
 * share is the thing that matters — the liveness rule — so the generation is
 * recorded the same way an `SoA` column projection records it, and the check
 * below is the same comparison `requireLive` makes.
 */
export interface ArraySpanBacking {
  readonly Element: TypeRecord;
  /** The array being windowed. Its elements ARE the window's storage. */
  readonly Source: ObjectValue;
  /** Fixed at coercion: a window's length does not change (#sec-span-type). */
  /**
   * Where the window starts in the source, in ELEMENTS. Zero for a window over
   * a whole array; non-zero only for one `subarray` carved out of another, which
   * is what makes a subarray alias rather than copy.
   */
  readonly Offset: number;
  readonly Length: number;
  /**
   * [[TypedGeneration]] when the window was taken. A growth that reallocates
   * bumps it, and the window then describes storage the array no longer uses,
   * so it is refused rather than read — the rule a `ref` into the same array
   * already obeys.
   */
  readonly TakenAtGeneration: number;
  /**
   * #sec-readonly-span-type: nothing is stored through this window. Its
   * [[Element]] is the type it was TAKEN AT, which may be wider than the
   * source's own: a search through it compares at that type and a copy from it
   * is stored at that type.
   */
  readonly ReadOnly?: boolean;
}

const arraySpans = new WeakMap<object, ArraySpanBacking>();

export function ArraySpanBackingOf(instance: object): ArraySpanBacking | undefined {
  return arraySpans.get(instance);
}

/** The generation an array is at, which is 0 until something has relocated it. */
function generationOf(source: ObjectValue): number {
  return (source as unknown as { TypedGeneration?: number }).TypedGeneration ?? 0;
}

/**
 * #sec-span-coercion: a coercion MATERIALIZES. The window is a value distinct
 * from the array coerced, and two coercions of one array need not be the same
 * value — which is why this constructs rather than tagging the array.
 */
export function MakeArraySpan(element: TypeRecord, source: ObjectValue, length: number, offset = 0, takenAtGeneration?: number, readOnly = false): ObjectValue {
  // Constructing a fresh window captures a generation even before its first load.
  if (takenAtGeneration === undefined) borrowed(source);
  const span = OrdinaryObjectCreate(surroundingAgent.currentRealmRecord.Intrinsics[readOnly ? '%ReadonlySpan.prototype%' : '%Span.prototype%']);
  arraySpans.set(span as unknown as object, {
    Element: element,
    Source: source,
    Offset: offset,
    Length: length,
    TakenAtGeneration: takenAtGeneration ?? generationOf(source),
    ...(readOnly ? { ReadOnly: true } : {}),
  });
  X(span.PreventExtensions());
  return span;
}

/**
 * #sec-span-liveness. A window over a growable array is invalidated when that
 * array's allocation relocates. An operation that does NOT relocate does not
 * invalidate: a `reserve` for room the array already has, and a `shrinkToFit`
 * on an array already at fit, leave every window over it valid — which is why
 * this compares generations rather than asking whether anything was called.
 */
export function RequireArraySpanLive(backing: ArraySpanBacking) {
  if (generationOf(backing.Source) !== backing.TakenAtGeneration) {
    return Throw.TypeError('this window is into an array that has since grown');
  }
  borrowed(backing.Source);
  return undefined;
}

/**
 * #sec-readonly-span-type: an element stored inline is the array's storage,
 * and reached through a read-only window it is read-only wherever it goes
 * until it is copied - as the `this` of a method called on it, through a
 * `ref`, and held in a plain object or array, which by #sec-value-type-copying
 * hold a REFERENCE to it and not a copy.
 *
 * The element is one object, writable through the array that owns it. So the
 * window hands out a HANDLE: a second object that reads the element's fields
 * and refuses every store. It is the element, read-only - it has the element's
 * prototype, brand and private fields, it is live, and there is one per
 * element. A copy of it (#sec-value-type-copying) is a copy of the element and
 * is the reader's own.
 */
const readonlyElementTargets = new WeakMap<object, ObjectValue>();
const readonlyElementHandles = new WeakMap<object, ObjectValue>();

/**
 * Why a handle is read-only, for the message a refused store gives: it was
 * reached through a read-only window, it is the value of a `readonly` field
 * (#sec-readonly-inline-values), or it is the value of a field of a frozen
 * instance. An element has one handle, and keeps the reason it was first
 * handed out for.
 */
export type ReadonlyReason = 'window' | 'field' | 'frozen';
const readonlyElementReasons = new WeakMap<object, ReadonlyReason>();

/** The reason a read-only handle refuses a store, or ~undefined~ for any other object. */
export function ReadonlyReasonOf(instance: object): ReadonlyReason | undefined {
  return readonlyElementTargets.has(instance) ? readonlyElementReasons.get(instance) ?? 'window' : undefined;
}

/** The inline element a read-only handle is onto, or ~undefined~ for any other object. */
export function ReadonlyElementTargetOf(instance: object): ObjectValue | undefined {
  return readonlyElementTargets.get(instance);
}

/** #sec-reference-iteration. Follow internal storage aliases without invoking
 * a trap. Reads and stores still go through the original receiver. */
export function ReferenceArrayOwner(receiver: ObjectValue): ObjectValue {
  const target = ScalarRestOwner(receiver);
  return ReadonlyElementTargetOf(target) ?? target;
}

function readonlyElementHandle(element: ObjectValue, reason: ReadonlyReason = 'window'): ObjectValue {
  const existing = readonlyElementHandles.get(element as unknown as object);
  if (existing !== undefined) {
    return existing;
  }
  const handle = OrdinaryObjectCreate(OrdinaryGetPrototypeOf(element as never) as ObjectValue, []);
  // What a class instance carries beside its properties is the element's own:
  // its brand, the types of its fields, and its private fields, shared so that
  // a method reads them through the handle. A store to any of them is refused
  // where it is made.
  const source = element as unknown as Record<string, unknown>;
  const target = handle as unknown as Record<string, unknown>;
  for (const slot of ['ConstructedBy', 'TypedProperties', 'ReadonlyFields', 'BrandTypeRecord', 'PrivateElements',
    'TypedTuple', 'TypedElement', 'TypedExtent', 'TypedCapacity', 'TypedGeneration']) {
    if (source[slot] !== undefined) {
      target[slot] = source[slot];
    }
  }
  readonlyElementTargets.set(handle as unknown as object, element);
  readonlyElementHandles.set(element as unknown as object, handle);
  readonlyElementReasons.set(handle as unknown as object, reason);
  return handle;
}

/**
 * What a read-only window hands out for a value read from it: a read-only
 * handle where the value is a value type class instance, which is stored
 * inline, and the value itself otherwise - a primitive is a copy already, and
 * a reference type's object is not the window's.
 */
export function ReadonlyElementView(value: Value, reason: ReadonlyReason = 'window'): Value {
  if (!(value instanceof ObjectValue) || readonlyElementTargets.has(value as unknown as object)) {
    return value;
  }
  // A tuple, and an array of fixed length, are stored inline too: their
  // positions are the storage of the array that holds them.
  const sequence = value as unknown as { TypedTuple?: unknown, TypedElement?: unknown, TypedExtent?: unknown };
  if (sequence.TypedTuple !== undefined || (sequence.TypedElement !== undefined && typeof sequence.TypedExtent === 'number')) {
    return readonlyElementHandle(value, reason);
  }
  const t = RuntimeTypeOf(value);
  return t.Kind === 'nominal' && t.EnumMembers === undefined && IsValueTypeClass(t) ? readonlyElementHandle(value, reason) : value;
}

/**
 * #sec-readonly-inline-values: what a `readonly` field, or a field of a frozen
 * instance, hands out for the value it holds. A value of a value type - a
 * value type class instance, an array of fixed length of a value type, a
 * tuple of value types - is stored IN the instance, so its fields and
 * positions are the instance's storage and the field's `readonly` covers
 * them: it is handed out through a read-only handle, as a read-only window
 * hands out an inline element. Anything else is handed out as it is. A
 * primitive is a copy already, and an object of a reference type is not the
 * instance's: the field fixes which object it refers to, and no more.
 */
export function ReadonlyMemberView(value: Value, reason: 'field' | 'frozen'): Value {
  if (!(value instanceof ObjectValue) || readonlyElementTargets.has(value as unknown as object)) {
    return value;
  }
  const sequence = value as unknown as {
    TypedTuple?: { Positions: readonly TypeRecord[], Rest?: unknown, Suffix?: readonly unknown[], Conjuncts?: unknown },
    TypedElement?: TypeRecord,
    TypedExtent?: unknown,
  };
  const shape = sequence.TypedTuple;
  if (shape !== undefined) {
    const value_ = shape.Rest === undefined && shape.Conjuncts === undefined && (shape.Suffix?.length ?? 0) === 0
      && shape.Positions.length > 0 && shape.Positions.every((position) => IsValueType(position));
    return value_ ? readonlyElementHandle(value, reason) : value;
  }
  if (sequence.TypedElement !== undefined) {
    return typeof sequence.TypedExtent === 'number' && IsValueType(sequence.TypedElement) ? readonlyElementHandle(value, reason) : value;
  }
  const t = RuntimeTypeOf(value);
  return t.Kind === 'nominal' && t.EnumMembers === undefined && IsValueTypeClass(t) ? readonlyElementHandle(value, reason) : value;
}

/** An element read through a window: the array's own element, liveness first. */
export function* ReadArraySpanElement(backing: ArraySpanBacking, index: number): ValueEvaluator {
  const live = RequireArraySpanLive(backing);
  if (live) {
    return live;
  }
  if (!Number.isInteger(index) || index < 0 || index >= backing.Length) {
    return Throw.RangeError('$1 is out of range', Value(String(index)));
  }
  const element = Q(yield* Get(backing.Source, Value(String(backing.Offset + index))));
  return backing.ReadOnly ? ReadonlyElementView(element) : element;
}

/**
 * An element write through a window. The store is checked against the ARRAY's
 * element type by the array's own store path, so nothing is re-checked here:
 * a window does not get to choose the type of storage it does not own.
 */
export function* WriteArraySpanElement(backing: ArraySpanBacking, index: number, value: Value, choices?: ConstructionSelections, input?: NumericStoreInput): PlainEvaluator<boolean> {
  // #sec-readonly-span-type: the one place a store through a window lands, so
  // the one place a read-only window refuses it - whoever asks, typed or not.
  if (backing.ReadOnly) {
    return Throw.TypeError('a ReadonlySpan is read-only, so an element of it cannot be stored to');
  }
  const live = RequireArraySpanLive(backing);
  if (live) {
    return live;
  }
  if (!Number.isInteger(index) || index < 0 || index >= backing.Length) {
    return Throw.RangeError('$1 is out of range', Value(String(index)));
  }
  if (external(backing.Source)) return refused();
  const key = Value(String(backing.Offset + index));
  Q(yield* WithArrayDefinitionCheck(backing.Source, key, () => RequireArraySpanLive(backing),
    () => SetValueOnObject(backing.Source, key, value, Value.true, choices, input)));
  Q(RequireArraySpanLive(backing));
  return true;
}

/** A window's length is fixed at coercion and does not follow the array. */
export function ArraySpanLength(backing: ArraySpanBacking): number {
  return backing.Length;
}

/**
 * The length of a value that presents a run of elements without owning
 * properties for them — a `Span.<T>` over an array, or a view over a buffer —
 * or ~undefined~ for anything else.
 *
 * Both kinds answer their elements from a backing rather than from stored
 * properties, so the object model cannot see those elements unless it is told.
 * This is what tells it, and it exists once rather than twice because the two
 * differ in where the bytes are and in nothing else that the object model
 * cares about.
 */
export function SpanLikeLengthOf(instance: object): number | undefined {
  const span = arraySpans.get(instance);
  if (span !== undefined) {
    return span.Length;
  }
  const view = views.get(instance);
  if (view !== undefined) {
    return ArrayViewLength(view);
  }
  return undefined;
}

/**
 * proposal-runtime-types #sec-array-and-tuple-types: give an array its element
 * type AND the prototype that carries the capacity operations.
 *
 * The two go together. Seven places stamp `[[TypedElement]]`, and a place that
 * set the slot without setting the prototype would produce an array that is
 * typed for every purpose except the three members that describe its
 * allocation — a difference invisible until someone called `capacity` on it.
 * Routing them through one helper is what stops that drifting apart again.
 */
/**
 * Give an OWNED array bytes, once, because something asked for them.
 *
 * `#sec-array-views` says an owned array has byte storage; this engine kept
 * one in its own representation, so `.buffer`, `.byteOffset` and `.byteLength`
 * answered "specified but not implemented". The consequence reached further
 * than the accessors: `const s: Span.<V> = buf` worked for a typed array and
 * was refused for an owned one, so a window could not be taken over the
 * storage a program had already allocated.
 *
 * Materialised on FIRST REQUEST rather than at construction, so an array that
 * is never viewed pays nothing - which matters most for the `[N].<T>` pools
 * whose point is that they are cheap.
 *
 * ONE-WAY. Once the bytes exist, the array is backed by them and every read
 * and write goes through the view. Re-representing it afterwards would leave
 * any window over the buffer looking at bytes nothing writes.
 */
export function* MaterializeArrayBytes(array: ObjectValue): PlainEvaluator<ArrayBufferObject | undefined> {
  const existing = views.get(array as unknown as object);
  if (existing !== undefined) {
    return existing.Buffer;
  }
  const element = (array as unknown as { TypedElement?: TypeRecord }).TypedElement;
  if (element === undefined) {
    return undefined;
  }
  // A FIXED extent only. A dynamic `[].<T>` can grow, and a buffer sized to its
  // current length would either freeze it or drift out of step with it - the
  // window over those bytes would then describe storage the array no longer
  // uses. `TypedExtent` is recorded only for a fixed array, so its absence is
  // the question being asked.
  const extent = (array as unknown as { TypedExtent?: number }).TypedExtent;
  if (extent === undefined) {
    return undefined;
  }
  const layout = LayoutOf(element) as { byteLength?: number } | null;
  const stride = layout?.byteLength;
  if (stride === undefined || stride <= 0) {
    return undefined;
  }
  const lengthValue = Q(yield* Get(array, Value('length')));
  const length = R(Q(yield* ToLength(lengthValue)));
  const buffer = Q(yield* AllocateArrayBuffer(
    // The intrinsic IS the %ArrayBuffer% constructor; the realm record types it
    // as an ObjectValue, and `AllocateArrayBuffer` wants the narrower
    // FunctionObject it actually is.
    surroundingAgent.currentRealmRecord.Intrinsics['%ArrayBuffer%'] as FunctionObject,
    length * stride,
  )) as ArrayBufferObject;
  // The elements are read BEFORE the backing is installed, since installing it
  // routes every read through storage that has not been filled yet.
  const held: Value[] = [];
  for (let i = 0; i < length; i += 1) {
    held.push(Q(yield* Get(array, Value(String(i)))));
  }
  const backing: ArrayViewBacking = {
    Element: element,
    Buffer: buffer,
    ByteOffset: 0,
    Stride: stride,
    Extent: length,
    ByteExtent: length * stride,
  };
  views.set(array as unknown as object, backing);
  gap(array);
  storageChanged(array);
  for (let i = 0; i < length; i += 1) {
    Q(yield* WriteArrayViewElement(backing, i, held[i]!));
  }
  return buffer;
}

export function StampTypedArray(array: ObjectValue, element: TypeRecord): void {
  if ((array as { TypedElement?: TypeRecord }).TypedElement === undefined) storageChanged(array);
  (array as unknown as { TypedElement?: TypeRecord }).TypedElement = element;
  const intrinsics = surroundingAgent.currentRealmRecord.Intrinsics;
  const proto = intrinsics['%TypedArrayLike.prototype%'];
  const shaped = array as unknown as { Prototype?: ObjectValue };
  // Only where the array still has the ORDINARY array prototype. A class
  // deriving from an array type has its own, and replacing that would break
  // the derivation the clause allows.
  if (proto !== undefined && shaped.Prototype === intrinsics['%Array.prototype%']) {
    shaped.Prototype = proto;
  }
}

/**
 * proposal-runtime-types #sec-array-views: the buffer a window is over, its
 * byte offset into it, and its byte length.
 *
 * These are what make the `%TypedArray%` bridge two-directional. Without them
 * `Span.<T>(u.buffer)` went in and nothing came back, because a window could
 * not say what buffer it was over - and it failed silently rather than loudly:
 * `new Uint8Array(v.buffer)` CONSTRUCTED, because `undefined` reads as a length,
 * so a program got an empty array instead of an error.
 *
 * The values are derived rather than stored: an ArrayViewBacking already holds
 * Buffer, ByteOffset, Stride, and Extent.
 *
 * A window over an OWNED array has no buffer. #sec-array-and-tuple-types says a
 * typed array IS a contiguous buffer, so this is an implementation limit rather
 * than a rule of the language, and it is reported as one - the same distinction
 * the index-type range draws between what the language forbids and what this
 * engine cannot reach.
 */
export function ArrayViewBufferOf(instance: object): ArrayBufferObject | undefined {
  return views.get(instance)?.Buffer;
}

export function ArrayViewByteOffsetOf(instance: object): number | undefined {
  return views.get(instance)?.ByteOffset;
}

export function ArrayViewByteLengthOf(instance: object): number | undefined {
  const backing = views.get(instance);
  return backing === undefined ? undefined : ArrayViewLength(backing) * backing.Stride;
}

/** Whether this value is a window with no buffer beneath it in this engine. */
export function IsBufferlessWindow(instance: object): boolean {
  return arraySpans.get(instance) !== undefined;
}

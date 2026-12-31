/**
 * What a plain built-in returns by its own specification, where no signature of
 * the proposal types its call (`standardlibrary.md`). A store of such a result
 * types the place it is stored in (#sec-narrowing-flow). The built-in can have
 * been replaced, so the list proves nothing about the value.
 */
export type BuiltinResult = 'string' | 'number' | 'bigint' | 'boolean' | 'symbol' | 'undefined' | 'null' | 'array';

const table = (rows: Record<string, readonly BuiltinResult[]>): ReadonlyMap<string, readonly BuiltinResult[]> => new Map(Object.entries(rows)
  .flatMap(([names, results]) => names.split(' ').map((name) => [name, results] as const)));

const functions = table({
  'String Date escape unescape': ['string'],
  "Number": ['number'],
  "BigInt": ['bigint'],
  "Symbol": ['symbol'],
  'Boolean isNaN isFinite': ['boolean'],
});

const statics: Record<string, ReadonlyMap<string, readonly BuiltinResult[]>> = {
  Math: table({
    'abs acos acosh asin asinh atan atan2 atanh cbrt ceil clz32 cos cosh exp expm1 f16round floor fround hypot imul': ['number'],
    'log log10 log1p log2 max min pow random round sign sin sinh sqrt sumPrecise tan tanh trunc': ['number'],
  }),
  Number: table({ 'isFinite isInteger isNaN isSafeInteger': ['boolean'], 'parseFloat parseInt': ['number'] }),
  BigInt: table({ 'asIntN asUintN': ['bigint'] }),
  Date: table({ 'UTC parse': ['number'] }),
  JSON: table({ stringify: ['string', 'undefined'] }),
  Object: table({ 'hasOwn isExtensible isFrozen isSealed': ['boolean'], 'getOwnPropertyNames getOwnPropertySymbols keys': ['array'] }),
  Reflect: table({
    'defineProperty deleteProperty has isExtensible preventExtensions set setPrototypeOf': ['boolean'], "ownKeys": ['array'],
  }),
};

const methods: Record<string, ReadonlyMap<string, readonly BuiltinResult[]>> = {
  string: table({
    'charAt concat normalize padEnd padStart repeat replace replaceAll slice substr substring': ['string'],
    'toLocaleLowerCase toLocaleUpperCase toLowerCase toString toUpperCase toWellFormed trim trimEnd trimStart valueOf': ['string'],
    "at": ['string', 'undefined'],
    'charCodeAt localeCompare': ['number'],
    "codePointAt": ['number', 'undefined'],
    'endsWith includes isWellFormed startsWith': ['boolean'],
    "split": ['array'],
    "match": ['array', 'null'],
  }),
  number: table({ 'toExponential toFixed toLocaleString toPrecision toString': ['string'] }),
  bigint: table({ 'toLocaleString toString': ['string'] }),
  boolean: table({ toString: ['string'] as const }),
  symbol: table({ toString: ['string'] as const }),
  array: table({
    'concat filter slice splice toReversed toSorted toSpliced with': ['array'],
    'join toLocaleString toString': ['string'],
    'every includes some': ['boolean'],
  }),
  RegExp: table({ test: ['boolean'], exec: ['array', 'null'], toString: ['string'] as const }),
  Date: table({
    'getDate getDay getFullYear getHours getMilliseconds getMinutes getMonth getSeconds getTime getTimezoneOffset': ['number'],
    'getUTCDate getUTCDay getUTCFullYear getUTCHours getUTCMilliseconds getUTCMinutes getUTCMonth getUTCSeconds valueOf': ['number'],
    'toDateString toISOString toLocaleDateString toLocaleString toLocaleTimeString toString toTimeString toUTCString': ['string'],
    "toJSON": ['string', 'null'],
  }),
};

export const FunctionResult = (name: string): readonly BuiltinResult[] | undefined => functions.get(name);
export const StaticResult = (global: string, name: string): readonly BuiltinResult[] | undefined => (Object.hasOwn(statics, global) ? statics[global]!.get(name) : undefined);
/** _receiver_ is `string`, `number` and so on for a primitive, `array`, or the name of a built-in class. */
export const MethodResult = (receiver: string, name: string): readonly BuiltinResult[] | undefined => (Object.hasOwn(methods, receiver) ? methods[receiver]!.get(name) : undefined);

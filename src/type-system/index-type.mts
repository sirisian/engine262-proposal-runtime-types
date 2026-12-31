import { type TypeRecord, makePrimitive } from './records.mts';

/**
 * #index-type: the type of every count a container reports or accepts - an
 * array's `length` and `capacity`, an element index, a view's length, a keyed
 * collection's `size` - and of every other quantity that the proposal reports.
 * It is `number`, as it is of a String's length, a `Uint8Array`'s and a Map's.
 */
export const indexTypeRecord = (): TypeRecord => makePrimitive('number');

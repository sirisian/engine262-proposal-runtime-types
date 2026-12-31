import type { ParseNode } from '../parser/ParseNode.mts';
import { type ObjectValue, Value } from '../value.mts';
import { IsCheckedCode, IsInTypedSource } from './checked-code.mts';

// #sec-searches: a search that finds nothing gives -1, and *undefined* where
// checked code calls it, as `find` and `at` do everywhere. The methods are one
// for both, so that a miss asks who made the call.

const arraySearches: ReadonlySet<string> = new Set(['indexOf', 'lastIndexOf', 'findIndex', 'findLastIndex']);
const stringSearches: ReadonlySet<string> = new Set(['indexOf', 'lastIndexOf', 'search']);
/** Whether an Array, a window or a TypedArray has a search of this name. */
export const IsArraySearch = (name: unknown): name is string => arraySearches.has(name as string);
/** Whether a String has a search of this name. */
export const IsStringSearch = (name: unknown): name is string => stringSearches.has(name as string);

const searches = new WeakSet<ObjectValue>();
export const RegisterSearch = (method: ObjectValue): void => {
  searches.add(method);
};
export const IsSearch = (method: object): boolean => searches.has(method as ObjectValue);

let caller: ParseNode | undefined;
/** Whether the call that runs was made in checked code. A built-in function that calls another passes on who called it. */
export const CalledFromCheckedCode = (): boolean => !!caller && IsCheckedCode(caller);
/** Whether the call or the construction that runs is in a source text without types, which can't write a type argument. */
export const CalledFromPlainSource = (): boolean => !!caller && !IsInTypedSource(caller);
/** What a search gives when it finds nothing. */
export const SearchMiss = (): Value => (CalledFromCheckedCode() ? Value.undefined : Value(-1));
/** Note who makes a call. What it returns is to be given to LeaveCall when the call is over. */
export function EnterCall(call: ParseNode): ParseNode | undefined {
  const before = caller;
  caller = call;
  return before;
}
export function LeaveCall(before: ParseNode | undefined): void {
  caller = before;
}

const testedForMinusOne = new WeakSet<ParseNode>();
/** The checker does not know what a call reaches, and the program tests its result for -1. */
export const TestForMinusOne = (call: ParseNode): void => {
  testedForMinusOne.add(call);
};
export const IsTestedForMinusOne = (call: ParseNode | undefined): boolean => !!call && testedForMinusOne.has(call);

import { surroundingAgent } from '../execution-context/Agent.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { type ObjectValue, Value } from '../value.mts';
import { IsCheckedCode } from './checked-code.mts';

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

// The checked-code flag flows through built-ins. Only result-preserving
// forwarding also passes on a test for -1. A callback invoked by map, for
// example, contributes an element, not the result of map itself.
export type SearchCaller = 'plain' | 'checked' | 'tested';

const testedForMinusOne = new WeakSet<ParseNode | ParseNode.Arguments>();
export const TestForMinusOne = (call: ParseNode | ParseNode.Arguments): void => {
  testedForMinusOne.add(call);
};

export function SearchCallerOf(node: ParseNode, args: ParseNode.Arguments | ParseNode.TemplateLiteral): SearchCaller {
  if (!IsCheckedCode(node)) return 'plain';
  return testedForMinusOne.has(node) || testedForMinusOne.has(args) ? 'tested' : 'checked';
}

export const SearchMiss = (): Value => (surroundingAgent.runningExecutionContext?.CalledFromCheckedCode ? Value.undefined : Value(-1));

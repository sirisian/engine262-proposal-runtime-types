import type { PlainEvaluator } from '../evaluator.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { Evaluate_FunctionDeclaration } from './FunctionDeclaration.mts';

/** https://tc39.es/ecma262/#sec-statement-semantics-runtime-semantics-evaluation */
//   HoistableDeclaration :
//     GeneratorDeclaration
//     AsyncFunctionDeclaration
//     AsyncGeneratorDeclaration
export function Evaluate_HoistableDeclaration(HoistableDeclaration: ParseNode.HoistableDeclaration): PlainEvaluator {
  // proposal-runtime-types: a decorated one applies its decorators here, as a
  // function declaration does. Any other returns NormalCompletion(empty).
  return Evaluate_FunctionDeclaration(HoistableDeclaration);
}

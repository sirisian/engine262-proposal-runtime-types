import type { ParseNode } from '../parser/ParseNode.mts';

export function IsConstantDeclaration(node: ParseNode | ParseNode.LetOrConst) {
  // Round 5 follow-up, Q20 (A+): a type alias binding is immutable, so its value
  // can never disagree with what its name means as a type (type positions are
  // bound to the declaration; a reassigned binding left `T === uint8` true while
  // `let t: T = "x"` still meant string).
  if (typeof node === 'object' && node.type === 'TypeAliasDeclaration') return true;
  // #sec-is-pattern: every name that the pattern of an `is` binds is immutable.
  if (typeof node === 'object' && (node.type === 'MatchBindingPattern' || node.type === 'CaptureBinding')) return true;
  return node === 'const'
    || (typeof node === 'object' && (
      ('LetOrConst' in node && node.LetOrConst === 'const')
      || node.type === 'UsingDeclaration'
      || node.type === 'AwaitUsingDeclaration'
      || (node.type === 'ForDeclaration' && node.production !== 'LetOrConst')
    ));
}

import type { ParseNode } from '../parser/ParseNode.mts';
import { ContractFormalName, ContractFormals, PredicateNamesReturn, SameContractPredicate, type ContractCaptureComparison } from './contract-parameters.mts';
import { BinaryFloatWidthOf } from './arithmetic.mts';
import { decimalWidthOf } from './literal-fit.mts';
import { binaryFloatHoldsExactly } from './check.mts';
import { DecimalValueRepresentable } from '../intrinsics/Decimal.mts';
import type { TypeRecord } from './records.mts';

export function ContractClauses(source: ParseNode): readonly ParseNode.WhereClause[] {
  return (source as { WhereClauses?: readonly ParseNode.WhereClause[] | null }).WhereClauses ?? [];
}

type ContractParts = { entries: readonly ParseNode.WhereClause[], results: readonly ParseNode.WhereClause[] };
const emptyParts: ContractParts = { entries: [], results: [] };
const partsByDeclaration = new WeakMap<ParseNode, ContractParts>();
export function ContractPartsOf(source: ParseNode): ContractParts {
  const known = partsByDeclaration.get(source);
  if (known) return known;
  const clauses = ContractClauses(source);
  if (!clauses.length) return emptyParts;
  const entries: ParseNode.WhereClause[] = [], results: ParseNode.WhereClause[] = [];
  for (const clause of clauses) {
    (PredicateNamesReturn(clause.RefinementPredicate) ? results : entries).push(clause);
  }
  const parts = { entries, results };
  partsByDeclaration.set(source, parts);
  return parts;
}

export function ContractTypeParameters(source: ParseNode): readonly ParseNode.TypeParameter[] {
  return (source as { TypeParameters?: ParseNode.TypeParameters }).TypeParameters?.TypeParameterList ?? [];
}

function IntegralContractInput(type: TypeRecord | null | undefined): boolean {
  if (type?.Kind === 'union') return type.Members.every(IntegralContractInput);
  if (type?.Kind === 'literal') return IntegralContractInput(type.Base);
  return type?.Kind === 'primitive' && ['bigint', 'int', 'uint'].includes(type.Name);
}

function numberInput(type: TypeRecord | null | undefined): boolean {
  if (type?.Kind === 'literal') return numberInput(type.Base);
  return type?.Kind === 'primitive' && type.Name === 'number';
}

type Operator = '<' | '<=' | '>' | '>=';
interface Bound {
  position: number;
  operator: Operator;
  value: number | bigint | null;
  symbol?: ParseNode.IdentifierReference;
  discrete: boolean;
}

export interface PredicateView {
  names: readonly string[];
  conditions: readonly { predicate: ParseNode, bound?: Bound }[];
}

/** Resolve bounds in each declaration's own context, independently. Keep only
 * the resulting facts so a family can retain an obligation without a closure. */
export function DescribePredicates(source: ParseNode, clauses: readonly ParseNode.WhereClause[],
  constant: (expression: ParseNode, position: number) => bigint | number | null, domainOf: (position: number) => TypeRecord | null | undefined,
  numericCapture: (reference: ParseNode.IdentifierReference, position: number) => boolean): PredicateView {
  const names = [...ContractTypeParameters(source).map((p) => p.BindingIdentifier.name), ...ContractFormals(source).map((p) => ContractFormalName(p) ?? '')];
  const conditions = clauses.map(({ RefinementPredicate: predicate }) => {
    let node = predicate as ParseNode;
    while (node.type === 'ParenthesizedExpression') node = node.Expression;
    if (node.type !== 'RelationalExpression' || !['<', '<=', '>', '>='].includes(node.operator)) return { predicate };
    const left = node.RelationalExpression;
    if (left?.type !== 'IdentifierReference') return { predicate };
    const position = names.indexOf(left.name);
    if (position < 0) return { predicate };
    const right = node.ShiftExpression;
    const domain = domainOf(position);
    const discrete = IntegralContractInput(domain);
    const binary64 = numberInput(domain);
    const binaryWidth = BinaryFloatWidthOf(domain ?? undefined);
    const decimalWidth = domain && decimalWidthOf(domain);
    if (!discrete && !binary64 && !binaryWidth && !decimalWidth) return { predicate };
    const symbol = right.type === 'IdentifierReference' && !names.includes(right.name) && numericCapture(right, position) ? right : undefined;
    const folded = right.type === 'IdentifierReference' && names.includes(right.name) ? null : constant(right, position);
    let value: bigint | number | null = folded;
    if (binary64) {
      // Read a Number literal in its own representation, including a fractional
      // or rounded literal. Exact integer arithmetic cannot model a rounded
      // intermediate result of a general Number expression.
      let operand = right as ParseNode;
      let sign = 1;
      while (operand.type === 'ParenthesizedExpression' || (operand.type === 'UnaryExpression' && (operand.operator === '-' || operand.operator === '+'))) {
        if (operand.type === 'ParenthesizedExpression') operand = operand.Expression;
        else { if (operand.operator === '-') sign = -sign; operand = operand.UnaryExpression; }
      }
      value = operand.type === 'NumericLiteral' && typeof operand.value === 'number' && Number.isFinite(operand.value) ? sign * operand.value
        : right.type === 'IdentifierReference' && typeof folded === 'number' && Number.isFinite(folded) ? folded
          : right.type === 'IdentifierReference' && typeof folded === 'bigint' && Number.isSafeInteger(Number(folded)) ? Number(folded) : null;
    }
    if (discrete && typeof value === 'number') value = Number.isSafeInteger(value) ? BigInt(value) : null;
    // Preserve exact endpoints in the comparison's own representation.
    if (!binary64 && binaryWidth && !(typeof value === 'bigint' && binaryFloatHoldsExactly(value, 1n, binaryWidth))) value = null;
    if (decimalWidth && !(typeof value === 'bigint' && DecimalValueRepresentable({ significand: value, exponent: 0 }, decimalWidth))) value = null;
    return { predicate, bound: { position, operator: node.operator as Operator, value, symbol, discrete } };
  });
  return { names, conditions };
}

// Move by one binary64 value. Signed zero has the same comparison value
// under both spellings, and the successor of MAX_VALUE is Infinity.
function nextNumber(value: number): number {
  if (value === 0) return Number.MIN_VALUE;
  const bits = new DataView(new ArrayBuffer(8));
  bits.setFloat64(0, value);
  bits.setBigUint64(0, bits.getBigUint64(0) + (value > 0 ? 1n : -1n));
  return bits.getFloat64(0);
}

function contains(derived: Bound, base: Bound, sameCapture: ContractCaptureComparison): boolean {
  if (derived.position !== base.position) return false;
  const lower = base.operator[0] === '>';
  if (lower !== (derived.operator[0] === '>')) return false;
  const baseOpen = base.operator.length === 1, derivedOpen = derived.operator.length === 1;
  if (base.value !== null && derived.value !== null) {
    // Negating upper endpoints lets both sides use the lower-bound test.
    let from = lower ? base.value : -base.value, to = lower ? derived.value : -derived.value;
    if (base.discrete && typeof from === 'bigint' && typeof to === 'bigint') {
      if (baseOpen) from += 1n;
      if (derivedOpen) to += 1n;
      return from >= to;
    }
    if (typeof from === 'number' && typeof to === 'number') {
      return (baseOpen ? nextNumber(from) : from) >= (derivedOpen ? nextNumber(to) : to);
    }
    return from > to || (from >= to && (baseOpen || !derivedOpen));
  }
  return !!base.symbol && !!derived.symbol && sameCapture(base.symbol, derived.symbol) && (baseOpen || !derivedOpen);
}

/** Each obligation must follow from a condition on the same positional input
 * or repeat a predicate with the same bindings and receiver/home semantics. */
export function PredicatesImplied(base: PredicateView, derived: PredicateView, sameCapture: ContractCaptureComparison,
  sameContext?: (left: ParseNode, right: ParseNode) => boolean): boolean {
  return derived.conditions.every((own) => {
    let test = own.predicate;
    while (test.type === 'ParenthesizedExpression') test = test.Expression;
    if (test.type === 'BooleanLiteral' && test.value === true) return true;
    return base.conditions.some((parent) =>
      SameContractPredicate(parent.predicate, own.predicate, base.names, derived.names, sameCapture, sameContext)
      || (!!own.bound && !!parent.bound && contains(own.bound, parent.bound, sameCapture)));
  });
}

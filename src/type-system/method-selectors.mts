import type { ParseNode } from '../parser/ParseNode.mts';
import { Value } from '../value.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { literalFitsNumericType } from './literal-fit.mts';
import { builtinTypeRecord, makePrimitive, type TypeRecord } from './records.mts';
import { IsAssignable, SameType } from './relations.mts';
import { SpecializationPatternsOf } from './specialization-patterns.mts';

export function MethodSelector(declaration: ParseNode | undefined): ParseNode.TypeParameters | undefined {
  const list = (declaration as ParseNode.MethodDefinition | undefined)?.TypeParameters;
  return list?.ListKind === 'specialization' ? list : undefined;
}

export function HasMethodTypeInputs(declaration: ParseNode | undefined): boolean {
  return !!(declaration as ParseNode.MethodDefinition | undefined)?.TypeParameters;
}

// Read only intrinsic records, primitive literals and transparent lexical aliases.
// A computed argument or unresolved import supplies no evidence of disjointness.
function intrinsicName(node: ParseNode.TypeReference): string | undefined {
  const ref = node.TypeName.IdentifierReference;
  return !node.TypeName.MemberNames.length && !ResolveBindingDeclaration(ref, ref.name) ? ref.name : undefined;
}

function unwrap(node: ParseNode): ParseNode {
  const seen = new Set<ParseNode>();
  while (!seen.has(node)) {
    seen.add(node);
    if (node.type === 'ParenthesizedType') {
      node = node.Type;
      continue;
    }
    if (node.type !== 'TypeReference' || node.TypeArguments || node.TypeName.MemberNames.length) break;
    const ref = node.TypeName.IdentifierReference;
    const alias = ResolveBindingDeclaration(ref, ref.name)?.node;
    if (alias?.type !== 'TypeAliasDeclaration' || alias.TypeParameters || alias.WhereClauses?.length) break;
    node = alias.Type;
  }
  return node;
}

function fixed(node: ParseNode): TypeRecord | null {
  if (node.type === 'PredefinedType') return builtinTypeRecord(node.keyword);
  if (node.type === 'TypeReference' && !node.TypeArguments) {
    const name = intrinsicName(node);
    const t = name && builtinTypeRecord(name);
    return t && (t.Kind === 'any' || t.Kind === 'primitive') ? t : null;
  }
  if (node.type === 'LiteralType' && node.kind !== 'imaginary') {
    const raw = node.negated && typeof node.value === 'number' ? -node.value : node.value;
    return { Kind: 'literal', Value: Value(raw as never), Base: makePrimitive(node.kind) };
  }
  return null;
}

function excludedByCapture(capture: ParseNode.CaptureBinding, input: TypeRecord): boolean {
  const domain = capture.TypeParameterDomain && fixed(unwrap(capture.TypeParameterDomain));
  if (domain?.Kind !== 'primitive' || domain.Name === 'type') return false;
  return input.Kind !== 'literal' || (!IsAssignable(input, domain) && !literalFitsNumericType(input, domain));
}

function differentComponents(a: ParseNode, b: ParseNode, seen = new Map<ParseNode, Set<ParseNode>>()): boolean {
  const x = unwrap(a), y = unwrap(b);
  let rightNodes = seen.get(x);
  if (rightNodes?.has(y)) return false;
  if (!rightNodes) seen.set(x, rightNodes = new Set());
  rightNodes.add(y);
  const left = fixed(x), right = fixed(y);
  if (left && right) return !SameType(left, right);
  if (right && x.type === 'CaptureBinding') return excludedByCapture(x, right);
  if (left && y.type === 'CaptureBinding') return excludedByCapture(y, left);
  if (x.type === 'TypeReference' && x.TypeArguments && y.type === 'TypeReference' && y.TypeArguments) {
    const name = intrinsicName(x);
    if (!name || name !== intrinsicName(y) || !['Map', 'Set', 'vector', 'complex', 'uint', 'int'].includes(name)) return false;
    const one = x.TypeArguments.TypeArgumentList, two = y.TypeArguments.TypeArgumentList;
    if ([...one, ...two].some((p) => (p as { ArgumentName?: string, IsSpread?: boolean }).ArgumentName || (p as { IsSpread?: boolean }).IsSpread)) return false;
    return one.some((p, i) => two[i] && differentComponents(p, two[i], seen));
  }
  if (x.type === 'ArrayType' && y.type === 'ArrayType') {
    if (!!x.ArrayExtent !== !!y.ArrayExtent) return true;
    const ex = x.ArrayExtent, ey = y.ArrayExtent;
    if (ex?.type === 'NumericLiteral' && ey?.type === 'NumericLiteral' && ex.value !== ey.value) return true;
    const el = x.TypeArguments?.TypeArgumentList[0], er = y.TypeArguments?.TypeArgumentList[0];
    return !!el && !!er && differentComponents(el, er, seen);
  }
  if (x.type === 'TupleType' && y.type === 'TupleType' && ![...x.TupleElementList, ...y.TupleElementList].some((e) => e.Rest)) {
    return x.TupleElementList.length !== y.TupleElementList.length
      || x.TupleElementList.some((e, i) => differentComponents(e.Type, y.TupleElementList[i].Type, seen));
  }
  return false;
}

type SelectorShape = { entries: ParseNode[], run: number, min: number };
const shapes = new WeakMap<ParseNode.TypeParameters, SelectorShape>();
function shape(list: ParseNode.TypeParameters): SelectorShape {
  const known = shapes.get(list);
  if (known) return known;
  const entries = SpecializationPatternsOf(list);
  const run = entries.findIndex((p) => (p as { IsSpread?: boolean }).IsSpread || (p.type === 'CaptureBinding' && p.IsVariadic));
  const result = { entries, run, min: entries.length - (run >= 0 ? 1 : 0) };
  shapes.set(list, result);
  return result;
}

/** Prove a structural miss without evaluating a user expression. A prefix and
 * suffix can meet when the other list has a fixed length; two unbounded lists
 * guarantee only their aligned prefixes and their aligned suffixes. */
export function DisjointMethodSelectors(a: ParseNode.TypeParameters, b: ParseNode.TypeParameters): boolean {
  const left = shape(a), right = shape(b);
  if (left.run < 0 && left.min < right.min || right.run < 0 && right.min < left.min) return true;
  const length = left.run < 0 ? left.min : right.run < 0 ? right.min : undefined;
  if (length !== undefined) {
    const at = (s: typeof left, i: number) => {
      if (s.run < 0 || i < s.run) return s.entries[i];
      const j = i - length + s.entries.length;
      return j > s.run ? s.entries[j] : undefined;
    };
    for (let i = 0; i < length; i++) {
      const x = at(left, i), y = at(right, i);
      if (x && y && differentComponents(x, y)) return true;
    }
    return false;
  }
  for (let i = 0; i < Math.min(left.run, right.run); i++) {
    if (differentComponents(left.entries[i], right.entries[i])) return true;
  }
  const tail = Math.min(left.entries.length - left.run - 1, right.entries.length - right.run - 1);
  for (let i = 1; i <= tail; i++) {
    if (differentComponents(left.entries.at(-i)!, right.entries.at(-i)!)) return true;
  }
  return false;
}

// Inclusion is used to justify an inherited entry over the entire domain of
// a later override. An unproved inclusion cannot erase an unrestricted input.
function includesComponent(general: ParseNode, specific: ParseNode): boolean {
  const g = unwrap(general), s = unwrap(specific);
  if (g === s || g.type === 'TypeReference' && !g.TypeArguments && !g.TypeName.MemberNames.length && g.TypeName.IdentifierReference.name === '_') return true;
  const actual = fixed(s);
  if (g.type !== 'CaptureBinding') {
    const wanted = fixed(g);
    return !!wanted && !!actual && SameType(wanted, actual);
  }
  if (g.Arity || g.TypeParameterConstraint) return false;
  if (!g.TypeParameterDomain) return true;
  const domain = fixed(unwrap(g.TypeParameterDomain));
  if (domain?.Kind !== 'primitive') return false;
  if (domain.Name === 'type') return true;
  if (actual) return !excludedByCapture(g, actual);
  const other = s.type === 'CaptureBinding' && s.TypeParameterDomain && fixed(unwrap(s.TypeParameterDomain));
  return !!other && SameType(domain, other);
}

export function MethodSelectorCovers(general: ParseNode.TypeParameters, specific: ParseNode.TypeParameters | undefined): boolean {
  if (!specific) return false;
  if (general === specific) return true;
  const g = shape(general), s = shape(specific);
  if (s.min < g.min || g.run < 0 && (s.run >= 0 || g.min !== s.min)) return false;
  if (s.run >= 0) {
    // Both lists can grow. Only compare their runs once the boundaries agree.
    if (g.run !== s.run || g.min !== s.min) return false;
    return g.entries.every((p, i) => includesComponent(p, s.entries[i]));
  }
  return s.entries.every((p, i) => {
    const suffix = i - s.entries.length + g.entries.length;
    const at = g.run < 0 || i < g.run ? i : Math.max(g.run, suffix);
    return includesComponent(g.entries[at], p);
  });
}

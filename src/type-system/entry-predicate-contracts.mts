import { SameContractSubject } from './contract-patterns.mts';
import { StringValue } from '../static-semantics/StringValue.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { CapturedBindingEvidence, DeclarativeEnvironmentRecord, GlobalEnvironmentRecord, type EnvironmentRecord } from '../execution-context/Environment.mts';
import type { PrivateEnvironmentRecord } from '../execution-context/PrivateEnvironment.mts';
import { LexicalTypeParameterArgument, RuntimeTypeOf, TypeParameterBindingsFor } from './runtime.mts';
import { SameType } from './relations.mts';
import { BigIntValue, NumberValue, TypedNumberValue, Value } from '../value.mts';
import { LexicalFreeReferences, ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { ContractPartsOf, ContractTypeParameters, DescribePredicates, PredicatesImplied, type PredicateView } from './predicate-implication.mts';
import { foldIntegerConstant } from './check.mts';
import { mentionsTypeParameter, numericArgumentValue, type SignatureRecord, type TypeRecord } from './records.mts';
import { ContractFormalName, ContractFormals, SameContractPredicate } from './contract-parameters.mts';

export interface PredicateContext {
  Environment?: EnvironmentRecord;
  PrivateEnvironment?: PrivateEnvironmentRecord | null;
  HomeObject?: Value;
  TypeParameterFrame?: ReadonlyMap<string, TypeRecord>;
}

interface Capture { identity?: object; name?: string; primitiveType?: string; value?: bigint | number; domain?: TypeRecord }
interface PredicateBindings {
  positions?: readonly number[];
  names: readonly string[];
  captures: ReadonlyMap<string, Capture>;
  contexts: ReadonlyMap<ParseNode, object>;
}
export interface EntryPredicate extends PredicateView, PredicateBindings { provisional: boolean }

// A published base retains its descendants' admission obligations even if a
// constructor is collected. Neither a binding token nor a home token retains
// the corresponding environment, closure or user value.
const identities = new WeakMap<object, object>();
function token(owner: object): object {
  let value = identities.get(owner);
  if (!value) identities.set(owner, value = {});
  return value;
}

function integer(value: unknown): bigint | undefined {
  return typeof value === 'bigint' ? value : typeof value === 'number' && Number.isSafeInteger(value) ? BigInt(value) : undefined;
}

function capture(reference: ParseNode.IdentifierReference, context: PredicateContext): Capture {
  const name = reference.name;
  const lexical = ResolveBindingDeclaration(reference, name);
  const parameter = lexical?.kind === 'type-parameter';
  const declared = parameter && ContractTypeParameters(lexical.node).find((p) => p.BindingIdentifier.name === name);
  const applied = parameter ? (declared ? TypeParameterBindingsFor([declared], context.TypeParameterFrame).get(name) : undefined)
    ?? context.TypeParameterFrame?.get(name) ?? LexicalTypeParameterArgument(context.Environment, name) : undefined;
  const value = integer(numericArgumentValue(applied));
  const domain = value !== undefined && applied?.Kind === 'literal' && applied.Base?.Kind === 'primitive' ? applied.Base : undefined;
  if (applied && !mentionsTypeParameter(applied)) {
    return { identity: token(applied), value, domain,
      primitiveType: applied.Kind === 'primitive' && !applied.Arguments.length ? applied.Name : undefined };
  }
  const binding = CapturedBindingEvidence(context.Environment, name);
  if (binding) {
    const v = binding.value;
    if (v instanceof TypedNumberValue || v instanceof BigIntValue || v instanceof NumberValue) {
      const type = RuntimeTypeOf(v);
      return { identity: binding.identity, value: v instanceof NumberValue && Number.isFinite(v.value) ? v.value : integer(v.value), domain: type.Kind === 'primitive' ? type : undefined };
    }
    const declared = binding.declaredType as TypeRecord | undefined;
    return { identity: binding.identity, value, domain: declared?.Kind === 'primitive' ? declared : domain };
  }
  // A class parameter is never a same-spelled global property. A with-scope
  // or the global object can supply other names without any property read here.
  if (!parameter) for (let scope = context.Environment; scope; scope = scope.OuterEnv ?? undefined) {
    if (scope instanceof GlobalEnvironmentRecord && lexical && !['var', 'function'].includes(lexical.kind)) break;
    if (scope instanceof GlobalEnvironmentRecord || !(scope instanceof DeclarativeEnvironmentRecord)) return { identity: token(scope), name };
  }
  return { value, domain };
}

export const UnrestrictedMethodEntry: EntryPredicate = { names: [], conditions: [], captures: new Map(), contexts: new Map(), provisional: false };

function predicateBindings(source: ParseNode, clauses: readonly ParseNode.WhereClause[], context: PredicateContext): PredicateBindings {
  const names = [...ContractTypeParameters(source).map((p) => p.BindingIdentifier.name), ...ContractFormals(source).map((p) => ContractFormalName(p) ?? '')];
  const locals = new Set(names);
  const captures = new Map<string, Capture>();
  const contexts = new Map<ParseNode, object>();
  const contextual = (node: ParseNode): void => {
    if (node.type === 'PrivateIdentifier') {
      for (let env = context.PrivateEnvironment; env; env = env.OuterPrivateEnvironment) {
        const name = env.Names.find((item) => item.Description.stringValue() === StringValue(node).stringValue());
        if (name) { contexts.set(node, token(name)); break; }
      }
    } else if ((node.type === 'SuperProperty' || node.type === 'SuperCall') && context.HomeObject) {
      contexts.set(node, token(context.HomeObject));
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent' || key === 'location') continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child === 'object' && 'type' in child) contextual(child as ParseNode);
      }
    }
  };
  for (const clause of clauses) {
    for (const ref of LexicalFreeReferences(clause.RefinementPredicate)) {
      if (ref.type !== 'IdentifierReference' || locals.has(ref.name) || captures.has(ref.name)) continue;
      // A binding introduced inside a formal pattern cannot be proved equal
      // using a same-named cell in the closure surrounding the method.
      const binding = ResolveBindingDeclaration(ref, ref.name);
      if (binding?.kind !== 'parameter' || binding.node !== source) captures.set(ref.name, capture(ref, context));
    }
    contextual(clause.RefinementPredicate);
  }
  return { names, captures, contexts };
}

/** Repetition compares syntax and the actual subjects. An interval implication
 * cannot remove an observable result check. Unresolved captures stay distinct. */
export function ResultPredicateBindings(source: ParseNode, context: PredicateContext): PredicateBindings {
  return predicateBindings(source, ContractPartsOf(source).results, context);
}

export function SameResultPredicate(left: ParseNode.WhereClause, a: PredicateBindings, right: ParseNode.WhereClause, b: PredicateBindings): boolean {
  return SameContractPredicate(left.RefinementPredicate, right.RefinementPredicate, a.names, b.names, (x, y) => {
    const property = SameContractSubject(x, y, a.positions, b.positions);
    if (property !== undefined) return property;
    if (x.name === 'arguments' && y.name === 'arguments') return true;
    const from = a.captures.get(x.name), to = b.captures.get(y.name);
    return !!from?.identity && from.identity === to?.identity && from.name === to.name;
  }, (x, y) => a.contexts.has(x) && a.contexts.get(x) === b.contexts.get(y));
}

export function DescribeEntryContract(source: ParseNode, signature: SignatureRecord, context: PredicateContext, provisional = false): EntryPredicate {
  const clauses = ContractPartsOf(source).entries;
  if (!clauses.length) return UnrestrictedMethodEntry;
  const { captures, contexts } = predicateBindings(source, clauses, context);
  const typeCount = ContractTypeParameters(source).length;
  const domainOf = (i: number) => i < typeCount ? signature.TypeParameters?.[i]?.Constraint : signature.Parameters[i - typeCount]?.Type;
  const view = DescribePredicates(source, clauses, (expression, position) => {
    if (expression.type !== 'IdentifierReference') return foldIntegerConstant(expression);
    const bound = captures.get(expression.name), subject = domainOf(position);
    return bound?.domain && subject && SameType(bound.domain, subject) ? bound.value ?? null : null;
  }, domainOf, (ref, i) => {
    const bound = captures.get(ref.name)?.domain, subject = domainOf(i);
    return !!bound && !!subject && SameType(bound, subject);
  });
  return { ...view, captures, contexts, provisional };
}

export function EntryContractImplied(base: EntryPredicate, derived: EntryPredicate): boolean {
  const provisional = base.provisional || derived.provisional;
  return PredicatesImplied(base, derived, (left, right) => {
    const property = SameContractSubject(left, right);
    if (property !== undefined) return property;
    if (left.name === 'arguments' && right.name === 'arguments') return true;
    const a = base.captures.get(left.name), b = derived.captures.get(right.name);
    if (a?.primitiveType !== undefined && a.primitiveType === b?.primitiveType) return true;
    if (a?.value !== undefined && a.value === b?.value && a.domain && b?.domain && SameType(a.domain, b.domain)) return true;
    return a?.identity && b?.identity ? a.identity === b.identity && a.name === b.name : provisional;
  }, (left, right) => {
    const a = base.contexts.get(left), b = derived.contexts.get(right);
    return a && b ? a === b : provisional;
  });
}

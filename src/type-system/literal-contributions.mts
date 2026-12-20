import type { ParseNode } from '../parser/ParseNode.mts';
import type { SymbolValue } from '../value.mts';
import type { PropertyTypeRecord } from './records.mts';
import { TypedInvocationSignature } from './class-participation.mts';

type Member = ParseNode.PropertyDefinitionLike;
type Key = string | SymbolValue;
export interface LiteralEntry {
  member: Member;
  key?: Key;
  prototypeSetter?: boolean;
  spread?: readonly PropertyTypeRecord[];
  exactSpread?: boolean;
}
type Writer = {
  last: Member;
  methods?: ParseNode.MethodDefinitionLike[];
  typed?: boolean;
  get?: ParseNode.MethodDefinition;
  set?: ParseNode.MethodDefinition;
  possibleGet?: boolean;
  possibleSet?: boolean;
};

export function DeclaresLiteralOverload(method: ParseNode.MethodDefinitionLike): boolean {
  return TypedInvocationSignature(method) || !!('WhereClauses' in method && method.WhereClauses?.length);
}

/** #sec-object-callable-contributions. This query belongs to one checking
 * environment. Known descriptors after an unknown contribution are still
 * usable, but the result is never published as a complete object type. */
export function LiteralContributions(entries: readonly LiteralEntry[]) {
  const writers = new Map<Key, Writer>();
  const displaced = new Set<Member>();
  const continuesGroup = new Set<Member>();
  // A spread supplies data. It can interrupt an existing accessor pair,
  // but cannot create a new getter or setter. An unknown accessor key can.
  const uncertainGet = new Set<Key>();
  const uncertainSet = new Set<Key>();
  let unknownGet = false;
  let unknownSet = false;
  const forget = (key: Key, writer: Writer | undefined) => {
    if (writer?.get || writer?.possibleGet) uncertainGet.add(key);
    if (writer?.set || writer?.possibleSet) uncertainSet.add(key);
    writers.delete(key);
  };
  const displace = (prior: Writer | undefined) => {
    if (!prior) return;
    if (prior.get) displaced.add(prior.get);
    if (prior.set) displaced.add(prior.set);
    if (prior.methods) for (const arm of prior.methods) displaced.add(arm);
    // A spread contributes separately to each key.
    if (prior.last.type !== 'PropertyDefinition' || prior.last.PropertyName) displaced.add(prior.last);
  };
  for (const { member, key, spread, exactSpread, prototypeSetter } of entries) {
    if (prototypeSetter) continue;
    if (spread) {
      // A structural view can hide other enumerable keys. A fresh literal
      // with a complete shape and a known primitive have exact contributions.
      if (!exactSpread) for (const [name, writer] of writers) forget(name, writer);
      for (const property of spread) {
        if (property.optional) {
          forget(property.key, writers.get(property.key));
          continue;
        }
        displace(writers.get(property.key));
        uncertainGet.delete(property.key);
        uncertainSet.delete(property.key);
        writers.set(property.key, { last: member });
      }
      continue;
    }
    if (key === undefined) {
      for (const [name, writer] of writers) forget(name, writer);
      if (member.type === 'MethodDefinition' && !member.UniqueFormalParameters) {
        if (member.PropertySetParameterList) unknownSet = true;
        else unknownGet = true;
      }
      continue;
    }
    const prior = writers.get(key);
    if (member.type === 'MethodDefinition' && !member.UniqueFormalParameters) {
      const accessor = prior?.get || prior?.set ? prior : undefined;
      if (!accessor) displace(prior);
      const part = member.PropertySetParameterList ? 'set' : 'get';
      if (accessor?.[part]) displaced.add(accessor[part]);
      writers.set(key, {
        possibleGet: !prior && (unknownGet || uncertainGet.has(key)),
        possibleSet: !prior && (unknownSet || uncertainSet.has(key)),
        ...accessor, last: member, [part]: member,
      });
    } else if ('ClassElementName' in member) {
      const typed = DeclaresLiteralOverload(member);
      if (prior?.methods && (prior.typed || typed)) {
        prior.methods.push(member);
        prior.last = member;
        prior.typed = true;
        continuesGroup.add(member);
      } else {
        displace(prior);
        writers.set(key, { last: member, typed, methods: [member] });
      }
    } else {
      displace(prior);
      writers.set(key, { last: member });
    }
    uncertainGet.delete(key);
    uncertainSet.delete(key);
  }
  const active = new Set<Member>();
  for (const writer of writers.values()) {
    active.add(writer.last);
    if (writer.methods) for (const method of writer.methods) active.add(method);
    if (writer.get) active.add(writer.get);
    if (writer.set) active.add(writer.set);
  }
  return { entries, writers, active, displaced, continuesGroup };
}

export type LiteralContributions = ReturnType<typeof LiteralContributions>;

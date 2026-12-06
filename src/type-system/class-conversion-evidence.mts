import { SourceTextModuleRecord, type AbstractModuleRecord } from '../modules.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { ModuleRequestsKeyEqual } from '../static-semantics/ModuleRequests.mts';
import { IsPartialDeclaration } from './partial-types.mts';

export function InboundConversionDeclaration(member: ParseNode): boolean {
  return member.type === 'OperatorDefinition' && !!member.Type && member.FormalParameters?.length === 1;
}

export function ConversionSourceOf(node: ParseNode): ParseNode {
  while (node.parent) node = node.parent;
  return node;
}

type Providers = { partials: ParseNode.ClassDeclaration[], dynamic: boolean };
const providersBySource = new WeakMap<ParseNode, Providers>();

/** Inventory possible registrations without evaluating declarations or their targets. */
export function ConversionProvidersIn(source: ParseNode): Providers {
  const cached = providersBySource.get(source);
  if (cached) return cached;
  const result: Providers = { partials: [], dynamic: false };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== 'object' || !('type' in value)) return;
    const node = value as ParseNode;
    if (node.type === 'ClassDeclaration' && IsPartialDeclaration(node)
      && node.ClassTail.ClassBody?.some(InboundConversionDeclaration)) result.partials.push(node);
    if (node.type === 'ImportCall' || node.type === 'IdentifierReference'
      && (node.name === 'eval' || node.name === 'Function')) result.dynamic = true;
    for (const [key, child] of Object.entries(node)) {
      if (!['parent', 'location', 'sourceText', 'strict'].includes(key)) visit(child);
    }
  };
  visit(source);
  providersBySource.set(source, result);
  return result;
}

/** A whole linked graph, in evaluation order. An unresolved dependency or
 * cycle leaves the registration and native-heritage ordering unproved. */
export function ConversionSourceGraph(root: ParseNode, owner?: AbstractModuleRecord):
  Map<ParseNode, SourceTextModuleRecord | undefined> | null {
  const sources = new Map<ParseNode, SourceTextModuleRecord | undefined>();
  if (!owner) {
    if (root.type === 'Module' && root.ModuleBody?.ModuleItemList.some((item) =>
      item.type === 'ImportDeclaration' || item.type === 'ExportDeclaration' && item.FromClause)) return null;
    sources.set(root, undefined);
    return sources;
  }
  const visiting = new Set<AbstractModuleRecord>();
  const add = (module: AbstractModuleRecord): boolean => {
    if (!(module instanceof SourceTextModuleRecord)) return false;
    if (sources.has(module.ECMAScriptCode)) return true;
    if (visiting.has(module) || visiting.size >= 256) return false;
    visiting.add(module);
    for (const request of module.RequestedModules) {
      if (request.Phase !== 'evaluation') continue;
      const child = module.LoadedModules.find((entry) => ModuleRequestsKeyEqual(entry, request))?.Module;
      if (!child || !add(child)) return false;
    }
    visiting.delete(module);
    sources.set(module.ECMAScriptCode, module);
    return true;
  };
  return add(owner) ? sources : null;
}

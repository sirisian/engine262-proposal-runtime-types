import { DescribeEntryContract } from './entry-predicate-contracts.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { Value, type SymbolValue } from '../value.mts';
import { surroundingAgent } from '../execution-context/Agent.mts';
import { CallableGroupHostFor, SelectorDefaultOf } from './component-patterns.mts';
import { assignTypeArguments } from './type-argument-order.mts';
import { MatchSpecializationList, SpecializationPatternError, SpecializationPatternsOf } from './specialization-patterns.mts';
import { IsSubtype, SameType } from './relations.mts';
import { operatorTableKey } from './overloads.mts';
import { appendOperations, type OperationSlots, instantiateClassBodySelf, makePrimitive, mentionsTypeParameter, MethodContractDeclaration, substituteTypeParameters, type PropertyTypeRecord, type SignatureRecord, type TypeRecord } from './records.mts';
import { replacementMethodMismatch, declaredFamilyMethod } from './member-contracts.mts';
import { InheritedResultDeclarationsOf, InheritedWhereDeclarationOf } from './check.mts';
import { ContractClauses, ContractPartsOf } from './predicate-implication.mts';
import { FixedResultBindingsCompatible } from './named-arguments.mts';
import { classResultPrefix, preservesClassEntries, resultParameterSubtype, sameParameterTypes } from './inherited-method-contracts.mts';
import { HasMethodTypeInputs, MethodSelector } from './method-selectors.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';

export function IsPartialDeclaration(node: unknown): boolean {
  const declaration = node as { Partial?: boolean, ClassModifiers?: readonly string[] } | undefined;
  return !!declaration?.Partial || !!declaration?.ClassModifiers?.includes('partial');
}

/** A case or partial body can name its own application. A nearer binding
 * shadows it. The class header and heritage are outside the body. */
export function ClassBodySelfOwner(node: ParseNode, name: string): ParseNode.ClassDeclaration | undefined {
  let child = node;
  let element: ParseNode | undefined;
  for (let owner = node.parent; owner; element = child, child = owner, owner = owner.parent) {
    if ((owner.type === 'ClassDeclaration' || owner.type === 'ClassExpression') && owner.BindingIdentifier?.name === name) {
      if (owner.type !== 'ClassDeclaration' || child !== owner.ClassTail
        || (!IsPartialDeclaration(owner) && (owner.TypeParameters?.ListKind ?? 'parameters') === 'parameters')
        || !owner.ClassTail.ClassBody?.some((member) => member === element)) return undefined;
      for (let scope = ResolveBindingDeclaration(node, name)?.node; scope; scope = scope.parent) {
        if (scope === owner) return undefined;
      }
      return owner;
    }
  }
  return undefined;
}

export function BareClassBodySelf(node: ParseNode): ParseNode.ClassDeclaration | undefined {
  return node.type === 'TypeReference' && !node.TypeArguments && !node.TypeName.MemberNames.length
    ? ClassBodySelfOwner(node, node.TypeName.IdentifierReference.name) : undefined;
}

export interface PartialStructureContribution {
  readonly Declaration: ParseNode.ClassDeclaration | ParseNode.InterfaceDeclaration;
  readonly Structure: () => TypeRecord | null;
  readonly Resolve: (node: ParseNode) => TypeRecord | null;
  readonly AdmitValuePattern?: (parameter: ParseNode.TypeParameter, pattern: TypeRecord) => TypeRecord;
  readonly ConversionType?: (node: ParseNode.Type) => TypeRecord | null;
  readonly Operator?: (key: string) => TypeRecord | null;
}

export interface ModulePartialContribution {
  readonly Primary: object;
  readonly Static: boolean;
  readonly Contribution: PartialStructureContribution;
}

export function PartialBindings(type: TypeRecord, part: PartialStructureContribution): Map<string, TypeRecord> | null {
  if (type.Kind !== 'nominal') return null;
  const parameters = (type.Declaration as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters?.TypeParameterList ?? [];
  if (parameters.length !== type.Arguments.length) return null;
  const bindings = new Map<string, TypeRecord>();
  const record = (argument: TypeRecord | number): TypeRecord => typeof argument === 'number'
    ? { Kind: 'literal', Value: Value(argument), Base: makePrimitive('number') } : argument;
  parameters.forEach((p, i) => bindings.set(p.BindingIdentifier.name, record(type.Arguments[i])));
  if (part.Declaration.TypeParameters) {
    let matched;
    try {
      const slots = parameters.map((p) => ({ Name: p.BindingIdentifier.name, Variadic: !!p.IsVariadic, HasDefault: !!p.TypeParameterDefault }));
      const fixed = new Map<ParseNode, ParseNode.TypeParameter>();
      if (part.AdmitValuePattern && parameters.some((p) => p.IsValueParameter && !p.IsVariadic)) {
        const patterns = SpecializationPatternsOf(part.Declaration.TypeParameters);
        const assigned = assignTypeArguments(slots, patterns, patterns.map(() => undefined), () => true);
        if (assigned.ok) parameters.forEach((p, i) => {
          if (p.IsValueParameter && !p.IsVariadic) for (const pattern of assigned.runs[i]) {
            if (pattern.type === 'LiteralType') fixed.set(pattern, p);
          }
        });
      }
      const resolve = (node: ParseNode): TypeRecord | null => {
        const written = part.Resolve(node);
        const parameter = fixed.get(node);
        return written && parameter ? part.AdmitValuePattern!(parameter, written) : written;
      };
      matched = MatchSpecializationList(part.Declaration.TypeParameters, slots, type.Arguments, CallableGroupHostFor(resolve, (a, b) => IsSubtype(a, b, [])),
      (q, args) => SelectorDefaultOf(parameters, q, args, part.Resolve));
    } catch (error) {
      // Declaration validation reports an invalid selector even on an unused part.
      if (error instanceof SpecializationPatternError) return null;
      throw error;
    }
    if (matched === 'no-match') return null;
    for (const capture of matched) bindings.set(capture.Capture.Name, record(capture.Value));
  }
  return bindings;
}

/** Resolve a matching part's self type and captured parameters for this application. */
export function BoundPartialStructure(
  type: Extract<TypeRecord, { Kind: 'nominal' }>, part: PartialStructureContribution, bindings: ReadonlyMap<string, TypeRecord>,
): TypeRecord | null {
  const template = part.Structure();
  return template && substituteTypeParameters(instantiateClassBodySelf(template, part.Declaration, type), bindings);
}

/** A partial's operator types use its own source context and the particular
 * application receiving its contribution, including captured parameters. */
export function BoundPartialConversionType(
  type: Extract<TypeRecord, { Kind: 'nominal' }>, part: PartialStructureContribution,
  bindings: ReadonlyMap<string, TypeRecord>, node: ParseNode.Type,
): TypeRecord | null {
  if (BareClassBodySelf(node) === part.Declaration) return type;
  const written = part.ConversionType?.(node);
  return written ? substituteTypeParameters(instantiateClassBodySelf(written, part.Declaration, type), bindings) : null;
}

export function IsInstanceConversion(member: ParseNode): member is ParseNode.OperatorDefinition & { Type: ParseNode.Type } {
  return member.type === 'OperatorDefinition' && !member.OperatorName && !!member.Type && !member.static
    && (member.FormalParameters?.length ?? 0) <= 1;
}

/** Inheriting a class method preserves its lookup surface but does not install
 * a declaration on the new home. The marker follows substitutions of its key. */
export function InheritedClassProperties(base: readonly PropertyTypeRecord[], own: readonly Pick<PropertyTypeRecord, 'key'>[]): PropertyTypeRecord[] {
  const ownKeys = new Set(own.map((property) => property.key));
  const inherited: PropertyTypeRecord[] = [];
  for (const property of base) {
    if (!ownKeys.has(property.key)) inherited.push(property.classMethod === 'own' ? { ...property, classMethod: 'inherited' } : property);
  }
  return inherited;
}

function concreteMethodArms(property: PropertyTypeRecord, partial = false): readonly SignatureRecord[] | undefined {
  if (!property.classMethod || property.type?.Kind !== 'function') return undefined;
  const arms = property.type.Signatures;
  if (!arms.length || !arms.every((arm) => declaredFamilyMethod(arm[MethodContractDeclaration], partial))) return undefined;
  return arms;
}

const ordinaryArms = (arms: readonly SignatureRecord[]): boolean =>
  arms.every((arm) => !HasMethodTypeInputs(arm[MethodContractDeclaration]));

// Comparing different ordinary arms by their parameter and result types does
// not project predicates, reference rights or inferred narrowings onto the
// winning call. Leave such pairs on the existing conservative path.
function hasPlainOverloadContract(arm: SignatureRecord): boolean {
  const source = arm[MethodContractDeclaration];
  const result = arm.Return ?? arm.InferredReturn;
  return !!source && !!result && result.Kind !== 'any' && !mentionsTypeParameter(result)
    && !arm.Narrows?.length && !ContractClauses(source).length
    && !InheritedWhereDeclarationOf(source) && !InheritedResultDeclarationsOf(source).length
    && arm.Parameters.every((p) => !p.Ref && !p.Rest && p.Type && p.Type.Kind !== 'any' && !mentionsTypeParameter(p.Type));
}

// A result-only overlap has a second proof: the selected body supplies a
// binding that every potentially displaced result declaration can read.
function projectsClassResults(own: readonly SignatureRecord[], inherited: readonly SignatureRecord[]): boolean {
  let entries = false;
  const widths = new Map<SignatureRecord, number>();
  for (const arm of [...own, ...inherited]) {
    const declaration = arm[MethodContractDeclaration];
    const result = arm.Return ?? arm.InferredReturn;
    if (!declaration || !result || result.Kind === 'any' || mentionsTypeParameter(result)
        || arm.Narrows?.length || InheritedWhereDeclarationOf(declaration)) return false;
    if (ContractPartsOf(declaration).entries.length) entries = true;
    const width = classResultPrefix(arm.Parameters, declaration);
    if (!width) return false;
    widths.set(arm, width);
  }
  if (entries) {
    if ([...own, ...inherited].some((arm) => {
      const type = arm.Parameters[0]?.Type;
      return arm.Parameters.length !== 1 || widths.get(arm) !== 1 || type?.Kind !== 'nominal'
        || (type.Declaration as ParseNode.ClassDeclaration).ClassModifiers?.includes('abstract');
    })) return false;
    const describe = (signature: SignatureRecord) => {
      const entry = DescribeEntryContract(signature[MethodContractDeclaration]!, signature, {}, true);
      return { signature, stated: entry.conditions.length ? entry : undefined, effective: [entry] };
    };
    if (!preservesClassEntries(own.map(describe), inherited.map(describe))) return false;
  }
  const promisesResult = (arm: SignatureRecord) => {
    const source = arm[MethodContractDeclaration]!;
    return ContractPartsOf(source).results.length > 0 || InheritedResultDeclarationsOf(source).length > 0;
  };
  return own.every((arm) => inherited.every((parent) => {
    if (!promisesResult(parent) && !promisesResult(arm)) return true;
    const required = Math.min(widths.get(parent)!, widths.get(arm)!);
    return FixedResultBindingsCompatible(parent.Parameters, arm.Parameters, required,
      (a, b) => SameType(a.Type, b.Type), resultParameterSubtype);
  }));
}

/** #sec-partial-classes: all matching extensions contribute, with no winner. */
export function MergePartialStructures(
  type: TypeRecord,
  contributions: readonly PartialStructureContribution[],
  collision: (key: string, unproved?: PartialStructureContribution) => void,
  staticMembers = false,
  checkInheritedMethod?: (key: PropertyTypeRecord['key'], inherited: SignatureRecord, replacement: SignatureRecord | undefined, part: PartialStructureContribution) => void,
): TypeRecord {
  if (type.Kind !== 'nominal' || contributions.length === 0) return type;
  const parameters = (type.Declaration as { TypeParameters?: ParseNode.TypeParameters | null }).TypeParameters?.TypeParameterList ?? [];
  if (parameters.length !== type.Arguments.length) return type;
  const base = 'PartialBaseStructure' in type ? (type as typeof type & { PartialBaseStructure?: TypeRecord }).PartialBaseStructure : type.Structure;
  const frame = new Map<string, TypeRecord>();
  parameters.forEach((p, i) => {
    const argument = type.Arguments[i];
    frame.set(p.BindingIdentifier.name, typeof argument === 'number'
      ? { Kind: 'literal', Value: Value(argument), Base: makePrimitive('number') } : argument);
  });
  let structure = base ? substituteTypeParameters(base, frame) : null;
  // Interface-only entries describe the promised lookup surface, not an
  // existing declaration. A real partial can supply them without colliding.
  const baseLookupOnly = 'PartialBaseLookupOnlyMemberKeys' in type
    ? (type as typeof type & { PartialBaseLookupOnlyMemberKeys?: readonly (string | SymbolValue)[] }).PartialBaseLookupOnlyMemberKeys
    : type.LookupOnlyMemberKeys;
  const lookupOnly = new Set(staticMembers ? [] : baseLookupOnly ?? []);
  const keys = new Set<PropertyTypeRecord['key']>();
  const inheritedMethods = new Map<PropertyTypeRecord['key'], readonly SignatureRecord[]>();
  const isClass = type.Declaration.type === 'ClassDeclaration' || type.Declaration.type === 'ClassExpression';
  if (structure?.Kind === 'object') for (const property of structure.Properties) {
    const inherited = isClass && property.classMethod === 'inherited' && concreteMethodArms(property);
    if (inherited) inheritedMethods.set(property.key, inherited);
    else if (!lookupOnly.has(property.key)) keys.add(property.key);
  }
  const operatorKeys = (declaration: object): Set<string> => new Set(
    ((declaration as ParseNode.ClassDeclaration).ClassTail?.ClassBody ?? [])
      .filter((member): member is ParseNode.OperatorDefinition => member.type === 'OperatorDefinition' && !IsInstanceConversion(member))
      .map((member) => `${member.static ? 'static ' : ''}operator ${operatorTableKey(member)}`),
  );
  const operators = operatorKeys(type.Declaration);
  for (const part of contributions) {
    const bindings = PartialBindings(type, part);
    if (!bindings) continue;
    for (const key of operatorKeys(part.Declaration)) {
      if (operators.has(key)) collision(key);
      operators.add(key);
    }
    let added = BoundPartialStructure(type, part, bindings);
    if (!added) continue;
    if (added.Kind === 'object') for (const property of added.Properties) lookupOnly.delete(property.key);
    if (!structure) {
      structure = added;
      if (added.Kind === 'object') for (const property of added.Properties) keys.add(property.key);
      continue;
    }
    if (structure.Kind === 'function' && added.Kind === 'object') {
      structure = { Kind: 'object', Properties: [], IndexSignatures: [], Call: structure };
    } else if (structure.Kind === 'object' && added.Kind === 'function') {
      added = { Kind: 'object', Properties: [], IndexSignatures: [], Call: added };
    }
    if (structure.Kind === 'function' && added.Kind === 'function') {
      structure = { Kind: 'function', Signatures: [...structure.Signatures, ...added.Signatures] };
    } else if (structure.Kind === 'object' && added.Kind === 'object') {
      const properties = added.Properties.map((property) => {
        if (keys.has(property.key)) {
          collision(String(property.key));
          return property;
        }
        keys.add(property.key);
        const inherited = inheritedMethods.get(property.key);
        if (!inherited) return property;
        const own = concreteMethodArms(property, true);
        if (own && ordinaryArms(inherited) && ordinaryArms(own)) {
          // Only equal parameter types replace a base arm. Each retained arm
          // keeps its own declaration, including its parameter names and result.
          const singleOverride = own.length === 1 && inherited.length === 1 && sameParameterTypes(own[0], inherited[0]);
          if (!singleOverride && !(own.every(hasPlainOverloadContract) && inherited.every(hasPlainOverloadContract))
              && !projectsClassResults(own, inherited)) {
            collision(String(property.key), part);
            return property;
          }
          if (checkInheritedMethod) for (const mine of own) for (const parent of inherited) {
            checkInheritedMethod(property.key, parent, mine, part);
          }
          const kept = inherited.filter((parent) => !own.some((mine) => sameParameterTypes(mine, parent)));
          if (kept.length && property.type.Kind === 'function') {
            return { ...property, type: { ...property.type, Signatures: [...own, ...kept] } };
          }
        } else if (inherited.length === 1 && MethodSelector(inherited[0][MethodContractDeclaration])) {
          checkInheritedMethod?.(property.key, inherited[0], own?.length === 1 ? own[0] : undefined, part);
        } else if (!staticMembers && !property.classMethod && !own) {
          // A partial getter supplies its returned callable; a setter-only
          // descriptor supplies undefined. Neither installs a method arm.
          if (replacementMethodMismatch(property.type, { Kind: 'function', Signatures: inherited }, type)) collision(String(property.key), part);
        } else collision(String(property.key));
        return property;
      });
      const addedKeys = new Set(properties.map((property) => property.key));
      const slots: OperationSlots = {};
      appendOperations(slots, structure);
      appendOperations(slots, added, true);
      structure = { Kind: 'object', ...slots, Properties: [...structure.Properties.filter((property) => !addedKeys.has(property.key)), ...properties],
        IndexSignatures: [...structure.IndexSignatures, ...added.IndexSignatures] };
    } else collision('call signatures and named members');
  }
  return { ...type, PartialBaseStructure: base, PartialBaseLookupOnlyMemberKeys: baseLookupOnly,
    Structure: structure ?? undefined, LookupOnlyMemberKeys: [...lookupOnly] } as TypeRecord;
}

const runtimeContributions = new WeakMap<object, Map<object, PartialStructureContribution[]>>();
export function RuntimePartialContributions(declaration: object): PartialStructureContribution[] {
  let registry = runtimeContributions.get(surroundingAgent);
  if (!registry) {
    registry = new Map();
    runtimeContributions.set(surroundingAgent, registry);
  }
  let parts = registry.get(declaration);
  if (!parts) {
    parts = [];
    registry.set(declaration, parts);
  }
  return parts;
}

// Only top-level class parts can supply source contracts to another module.
// A module may throw after a successful registration or before reaching it.
const executedModuleParts = new WeakMap<object, WeakSet<ParseNode>>();

export function RememberExecutedModulePart(module: object | null, declaration: ParseNode.ClassDeclaration): void {
  const container = declaration.parent?.type === 'ExportDeclaration' ? declaration.parent.parent : declaration.parent;
  if (!module || container?.type !== 'ModuleBody') return;
  let parts = executedModuleParts.get(module);
  if (!parts) executedModuleParts.set(module, parts = new WeakSet());
  parts.add(declaration);
}

export function DidExecuteModulePart(module: object, declaration: ParseNode): boolean {
  return executedModuleParts.get(module)?.has(declaration) ?? false;
}

const publishedContributions = new WeakMap<object, Map<object, { instance: PartialStructureContribution[], static: PartialStructureContribution[] }>>();
const modulePublications = new WeakMap<object, WeakMap<object, readonly ModulePartialContribution[]>>();

/** Restore both source ownership and the relative order of earlier contributions on a failed link. */
export function SnapshotModulePartialPublications(modules: Iterable<object>): () => void {
  const previous = new Map(Array.from(modules, (module) => [module, modulePublications.get(surroundingAgent)?.get(module)] as const));
  const order = new Map<PartialStructureContribution[], PartialStructureContribution[]>();
  for (const entries of previous.values()) {
    for (const entry of entries ?? []) {
      const parts = PublishedPartialContributions(entry.Primary, entry.Static);
      if (!order.has(parts)) order.set(parts, [...parts]);
    }
  }
  return () => {
    for (const [module, entries] of previous) {
      if (modulePublications.get(surroundingAgent)?.get(module) === entries) continue;
      PublishModulePartialContributions(module, entries ?? []);
      if (!entries) modulePublications.get(surroundingAgent)?.delete(module);
    }
    for (const [parts, saved] of order) parts.splice(0, parts.length, ...saved);
  };
}

/** Publish only the completed module check, replacing this source's prior pass. */
export function PublishModulePartialContributions(module: object, entries: readonly ModulePartialContribution[]): void {
  let publications = modulePublications.get(surroundingAgent);
  if (!publications) {
    publications = new WeakMap();
    modulePublications.set(surroundingAgent, publications);
  }
  for (const prior of publications.get(module) ?? []) {
    const parts = PublishedPartialContributions(prior.Primary, prior.Static);
    const index = parts.findIndex((part) => part.Declaration === prior.Contribution.Declaration);
    if (index >= 0) parts.splice(index, 1);
  }
  for (const entry of entries) PublishedPartialContributions(entry.Primary, entry.Static, true).push(entry.Contribution);
  publications.set(module, [...entries]);
}

export function PublishedPartialContributions(declaration: object, staticMembers = false, create = false): PartialStructureContribution[] {
  let registry = publishedContributions.get(surroundingAgent);
  if (!registry) {
    if (!create) return [];
    registry = new Map();
    publishedContributions.set(surroundingAgent, registry);
  }
  let parts = registry.get(declaration);
  if (!parts) {
    if (!create) return [];
    parts = { instance: [], static: [] };
    registry.set(declaration, parts);
  }
  return staticMembers ? parts.static : parts.instance;
}

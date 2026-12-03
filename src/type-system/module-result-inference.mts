import type { ParseNode } from '../parser/ParseNode.mts';
import { DependencyComponents, FindConstructorGrowth, type ConstructorDependency } from './constructor-growth.mts';
import type { Known, SignatureRecord } from './records.mts';

type ResultSignature = SignatureRecord & { ProvisionalReturn?: Known };
type ResultOwner = ParseNode.FunctionDeclarationLike | ParseNode.FunctionExpressionLike | ParseNode.ArrowFunction | ParseNode.AsyncArrowFunction;
type Owner = { declaration: ResultOwner, module: ParseNode.Module, name?: string };

// Only a direct module declaration or its immutable literal initializer has a
// single creation environment in this module. Nested tasks keep their own frames.
const owners = new WeakMap<object, Owner>();

export function RecordModuleResultOwner(signature: SignatureRecord, declaration: ResultOwner, binding?: ParseNode.LexicalBinding): void {
  const source = binding?.parent ?? declaration;
  const item = source.parent?.type === 'ExportDeclaration' ? source.parent : source;
  const module = item.parent?.parent;
  if (item.parent?.type === 'ModuleBody' && module?.type === 'Module') {
    const name = binding?.BindingIdentifier?.name ?? ('BindingIdentifier' in declaration ? declaration.BindingIdentifier?.name : undefined);
    owners.set(signature, { declaration, module, name });
  }
}

export function ModuleResultDeclaration(signature: object): ResultOwner | undefined {
  return owners.get(signature)?.declaration;
}

export function ModuleResultBindingName(signature: object): string | undefined {
  return owners.get(signature)?.name;
}

interface SourceResults {
  signatures: Map<ParseNode, ResultSignature>;
  reads: Map<ParseNode, Set<ParseNode>>;
  equations: Map<ParseNode, readonly ConstructorDependency<ParseNode>[] | undefined>;
}

/** Private to a single link. Only reads in an observed recursive contribution
 * component use its working answers. Ordinary calls consume published contracts.
 */
export class ModuleResultInference {
  private sources = new Map<ParseNode.Module, SourceResults>();
  private recursive = new Set<ParseNode>();
  private recursiveReads = new Map<ParseNode, Set<ParseNode>>();
  private answers = new Map<ParseNode, { signature: ResultSignature, snapshot: unknown }>();
  private readers = new Map<ParseNode, Set<ParseNode.Module>>();

  private settled = new Set<ParseNode>();
  private incomplete = new WeakSet<object>();
  private waiting = new Map<ParseNode, Set<ParseNode.Module>>();
  // A query can nest other queries and can reuse a local task which observed an
  // unresolved import. Its result allowance starts only once its inputs exist.
  unansweredReads = 0;

  constructor(modules: Iterable<ParseNode.Module>) {
    for (const module of modules) this.sources.set(module, { signatures: new Map(), reads: new Map(), equations: new Map() });
  }

  beginPass(module: ParseNode.Module): void {
    const source = this.sources.get(module);
    source?.signatures.clear();
    source?.reads.clear();
    source?.equations.clear();
  }

  declare(signature: ResultSignature): void {
    const owner = owners.get(signature);
    if (owner) this.sources.get(owner.module)?.signatures.set(owner.declaration, signature);
  }

  signature(module: ParseNode.Module, declaration: ParseNode): ResultSignature | undefined {
    return this.sources.get(module)?.signatures.get(declaration);
  }

  equation(module: ParseNode.Module, declaration: ParseNode, edges: readonly ConstructorDependency<ParseNode>[] | undefined): void {
    this.sources.get(module)?.equations.set(declaration, edges);
  }

  // Only an unseeded recursive edge has no signature to return. A computed
  // unknown has a signature whose ProvisionalReturn is null.
  read(module: ParseNode.Module, caller: ParseNode, signature: ResultSignature): ResultSignature | undefined {
    const source = this.sources.get(module), target = owners.get(signature);
    if (!target || !source?.signatures.has(caller) || !this.sources.has(target.module)) return signature;
    let edges = source.reads.get(caller);
    if (!edges) source.reads.set(caller, edges = new Set());
    edges.add(target.declaration);
    if (target.module === module) return signature;
    if (!this.recursiveReads.get(caller)?.has(target.declaration)) {
      if (!this.settled.has(target.declaration)) {
        let waiting = this.waiting.get(target.declaration);
        if (!waiting) this.waiting.set(target.declaration, waiting = new Set());
        waiting.add(module);
        this.unansweredReads += 1;
      }
      return signature;
    }
    let consumers = this.readers.get(target.declaration);
    if (!consumers) this.readers.set(target.declaration, consumers = new Set());
    consumers.add(module);
    return this.answers.get(target.declaration)?.signature;
  }

  recordQuery(signature: object, incomplete: boolean): void {
    if (incomplete) this.incomplete.add(signature);
    else this.incomplete.delete(signature);
  }

  observeQuery(signature: object): void {
    if (this.incomplete.has(signature)) this.unansweredReads += 1;
  }

  finishSource(module: ParseNode.Module, snapshotOf: (signature: ResultSignature) => unknown,
    same: (left: unknown, right: unknown) => boolean, invalidate: (module: ParseNode.Module) => void): void {
    for (const [declaration, signature] of this.sources.get(module)!.signatures) {
      if (this.incomplete.has(signature) || signature.ProvisionalReturn === undefined) {
        this.settled.delete(declaration);
      } else {
        this.settled.add(declaration);
        for (const consumer of this.waiting.get(declaration) ?? []) invalidate(consumer);
        this.waiting.delete(declaration);
      }
      if (!this.recursive.has(declaration)) continue;
      const snapshot = snapshotOf(signature);
      const prior = this.answers.get(declaration);
      this.answers.set(declaration, { signature, snapshot });
      if (!prior || !same(snapshot, prior.snapshot)) {
        for (const consumer of this.readers.get(declaration) ?? []) invalidate(consumer);
      }
    }
  }

  /** Discover cycles in the actual selected results, separately from cycles in
   * module requests. Reclassify selected edges when checking changes an input.
   */
  prepare(invalidate: (module: ParseNode.Module) => void): ParseNode | undefined {
    const graph = new Map<ParseNode, ParseNode[]>();
    const modules = new Map<ParseNode, ParseNode.Module>();
    const equations = new Map<ParseNode, readonly ConstructorDependency<ParseNode>[] | undefined>();
    for (const [module, source] of this.sources) {
      for (const declaration of source.signatures.keys()) modules.set(declaration, module);
      for (const [declaration, edges] of source.equations) equations.set(declaration, edges);
    }
    for (const [node, module] of modules) graph.set(node, [...this.sources.get(module)!.reads.get(node) ?? []].filter((target) => modules.has(target)));
    const components = DependencyComponents(graph);
    const recursiveIds = new Set<number>();
    const nextReads = new Map<ParseNode, Set<ParseNode>>();
    for (const [caller, edges] of graph) {
      const id = components.get(caller)!;
      const peers = edges.filter((target) => modules.get(caller) !== modules.get(target) && components.get(target) === id);
      if (peers.length) {
        recursiveIds.add(id);
        nextReads.set(caller, new Set(peers));
      }
    }
    const restart = new Set<number>();
    for (const caller of new Set([...this.recursiveReads.keys(), ...nextReads.keys()])) {
      const old = this.recursiveReads.get(caller), next = nextReads.get(caller);
      if (!old || !next || old.size !== next.size || [...old].some((peer) => !next.has(peer))) {
        const id = components.get(caller);
        if (id !== undefined) restart.add(id);
      }
    }
    this.recursiveReads = nextReads;
    const previous = this.recursive;
    this.recursive = new Set([...components].filter(([, id]) => recursiveIds.has(id)).map(([node]) => node));
    const growing = FindConstructorGrowth([...this.recursive], (node) => equations.get(node));
    for (const node of growing) if (this.recursive.has(node)) return node;
    for (const node of new Set([...previous, ...this.recursive])) {
      if (!this.recursive.has(node) || restart.has(components.get(node)!)) {
        this.answers.delete(node);
        this.readers.delete(node);
        const module = modules.get(node);
        if (module) invalidate(module);
      }
    }
    return undefined;
  }
}

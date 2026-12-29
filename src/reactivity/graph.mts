// #sec-reactive-collection. A weak reverse edge cannot keep an abandoned
// formula or its closed-over environment alive. The owner holds its inputs.
export class Fact {
  readonly readers = new Set<WeakRef<Reader>>();

  constructor(private readonly idle?: () => void) {}

  release(edge: WeakRef<Reader>) {
    this.readers.delete(edge);
    if (!this.readers.size) this.idle?.();
  }
}

export class Reader extends Fact {
  readonly inputs = new Map<Fact, WeakRef<Reader>>();
  stale = true;
  index = -1;
  low = -1;
  self = false;

  detach() {
    for (const [fact, edge] of this.inputs) fact.release(edge);
    this.inputs.clear();
  }

  // A second input can change while an owner is already queued.
  notified(_fact: Fact) {}

  invalidate() {
    this.stale = true;
  }
}

export function publish(fact: Fact) {
  const work = [fact];
  while (work.length) {
    const current = work.pop()!;
    for (const edge of current.readers) {
      const reader = edge.deref();
      if (!reader) current.release(edge);
      else {
        reader.notified(current);
        if (!reader.stale) {
          reader.invalidate();
          work.push(reader);
        }
      }
    }
  }
}

// The call stack and the unresolved component stack have different lifetimes.
// In particular an already returned child can join another back edge.
export class Graph {
  private next = 0;
  private readonly stack: Reader[] = [];
  // Transfer subscriptions across a refresh. Dropping the last edge at
  // entry would close a shared cursor before the same reader reopens it.
  private readonly previous = new Map<Reader, Reader['inputs']>();
  current?: Reader;

  get unresolved() {
    return this.stack.length;
  }

  read(fact: Fact) {
    const parent = this.current;
    if (!parent) return;
    if (!parent.inputs.has(fact)) {
      const edge = new WeakRef(parent);
      fact.readers.add(edge);
      parent.inputs.set(fact, edge);
    }
    if (fact instanceof Reader && fact.index >= 0) {
      parent.low = Math.min(parent.low, fact.index);
      if (parent === fact) parent.self = true;
    }
  }

  enter(node: Reader) {
    const parent = this.current;
    if (node.inputs.size) {
      this.previous.set(node, new Map(node.inputs));
      node.inputs.clear();
    }
    node.stale = false;
    node.index = this.next++;
    node.low = node.index;
    node.self = false;
    this.stack.push(node);
    this.current = node;
    return parent;
  }

  leave(node: Reader, parent: Reader | undefined): boolean {
    this.current = parent;
    const old = this.previous.get(node);
    if (old) {
      this.previous.delete(node);
      for (const [fact, edge] of old) fact.release(edge);
    }
    if (node.low < node.index) {
      if (parent) parent.low = Math.min(parent.low, node.low);
      return true;
    }
    const cyclic = node.self || this.stack.at(-1) !== node;
    let member;
    do {
      member = this.stack.pop()!;
      member.index = -1;
    } while (member !== node);
    if (!this.stack.length) this.next = 0;
    return cyclic;
  }
}

import { deepStrictEqual, strictEqual } from 'node:assert';
import { expect, test } from 'vitest';
import { Fact, Graph, publish, Reader } from '../../../../src/reactivity/graph.mts';
import { mount } from './driver.mts';

// Independent transitive closure. A nonempty path back to the vertex is
// essential. Seeding the diagonal would turn isolated nodes into cycles.
function oracle(edges: boolean[][]) {
  const path = edges.map((row) => row.slice());
  for (let k = 0; k < path.length; k += 1) {
    for (const row of path) if (row[k]) path[k].forEach((edge, j) => {
      row[j] ||= edge;
    });
  }
  return path.map((row, i) => row[i]);
}

function exercise(order: number[], states: boolean[][][]) {
  const graph = new Graph();
  const nodes = order.map(() => new Reader());
  const switches = order.map(() => new Fact());
  const cyclic: boolean[] = [];
  const read = (i: number, edges: boolean[][]) => {
    const node = nodes[i];
    graph.read(node);
    if (!node.stale) return;
    const parent = graph.enter(node);
    graph.read(switches[i]);
    edges[i].forEach((edge, j) => {
      if (edge) read(j, edges);
    });
    cyclic[i] = graph.leave(node, parent);
  };
  states.forEach((edges, pass) => {
    if (pass) edges.forEach((row, i) => {
      if (row.some((edge, j) => edge !== states[pass - 1][i][j])) publish(switches[i]);
    });
    for (const i of order) read(i, edges);
    deepStrictEqual(cyclic, oracle(edges), JSON.stringify({ edges, order, pass }));
    strictEqual(graph.unresolved, 0);
    strictEqual(graph.current, undefined);
    nodes.forEach((node, i) => {
      deepStrictEqual(nodes.map((other) => node.inputs.has(other)), edges[i]);
      strictEqual(node.inputs.size, edges[i].filter(Boolean).length + 1);
      strictEqual(node.index, -1);
    });
    order.reverse();
  });
  nodes.forEach((node) => node.detach());
  for (const fact of [...nodes, ...switches]) strictEqual(fact.readers.size, 0);
}

test('all 512 graphs, all six orders, toggle one edge, repair to a DAG', () => {
  const ids = [0, 1, 2];
  const edges = (mask: number) => ids.map((i) => ids.map((j) => Boolean(mask & (1 << (3 * i + j)))));
  for (let mask = 0; mask < 512; mask += 1) {
    for (const a of ids) for (const b of ids) if (a !== b) {
      const changed = mask ^ (1 << (mask % 9));
      exercise([a, b, 3 - a - b], [edges(mask), edges(changed), edges(changed & 38)]);
    }
  }
});

test('439 ring entries and breaks, including a returned unresolved child', () => {
  let count = 0;
  for (const size of [1, 2, 3, 8, 19]) {
    const ids = Array.from({ length: size }, (_, i) => i);
    const ring = (cut: number) => ids.map((i) => ids.map((j) => i !== cut && (i + 1) % size === j));
    for (const start of ids) for (const cut of ids) {
      exercise([...ids.slice(start), ...ids.slice(0, start)], [ring(-1), ring(cut)]);
      count += 1;
    }
  }
  expect(count).toBe(439);
});

test('actual memo reads propagate the repaired tail to every member', () => {
  const h = mount(`let start = true;
    @memo const a = start ? b : 0;
    @memo const b = c + 1;
    @memo const c = a + 1;
    for (const get of [() => c, () => a, () => b]) {
      try { get(); } catch (e) { out.push(isCycle(e)); }
    }
    start = false; out.push(b, c, a);`);
  expect(h.sample()).toEqual([true, true, true, 2, 1, 0]);
});

test('invalidation is iterative for deep chains and stops at stale readers', () => {
  const graph = new Graph();
  const source = new Fact();
  let previous = source;
  for (let i = 0; i < 25000; i += 1) {
    const node = new Reader();
    const parent = graph.enter(node);
    graph.read(previous);
    graph.leave(node, parent);
    previous = node;
  }
  publish(source);
  publish(source);
  expect((previous as Reader).stale).toBe(true);
});

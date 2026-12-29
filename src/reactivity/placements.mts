// #sec-reactive-cursors. Numbers name physical backing positions, never
// application IDs. A placement is (source, epoch, exact ordinal).
interface Run {
  first: bigint;
  step: bigint;
  size: number;
}

function slice(run: Run, offset: number, size: number): Run {
  return { first: run.first + run.step * BigInt(offset), step: run.step, size };
}

function compact(runs: Run[]) {
  const result: Run[] = [];
  for (const run of runs) {
    if (!run.size) continue;
    const last = result.at(-1);
    if (last && last.step === run.step && last.first + BigInt(last.size) * last.step === run.first) {
      last.size += run.size;
    } else result.push({ ...run });
  }
  return result;
}

export class Placements {
  private runs: Run[] = [];
  private next = 0n;
  size = 0;

  constructor(count: number) {
    this.splice(0, 0, count);
  }

  get fragments() {
    return this.runs.length;
  }

  private range(at: number, count: number) {
    const result: Run[] = [];
    for (const run of this.runs) {
      if (!count) break;
      if (at >= run.size) {
        at -= run.size;
        continue;
      }
      const size = Math.min(count, run.size - at);
      result.push(slice(run, at, size));
      count -= size;
      at = 0;
    }
    return result;
  }

  extract(at: number, count: number) {
    const ids: bigint[] = [];
    for (const run of this.range(at, count)) {
      let id = run.first;
      for (let i = 0; i < run.size; i += 1) {
        ids.push(id);
        id += run.step;
      }
    }
    return ids;
  }

  splice(at: number, removed: number, inserted: number) {
    const prefix = this.range(0, at);
    const suffix = this.range(at + removed, this.size - at - removed);
    if (inserted) prefix.push({ first: this.next, step: 1n, size: inserted });
    this.next += BigInt(inserted);
    this.size += inserted - removed;
    this.runs = compact(prefix.concat(suffix));
  }

  reverse(at: number, count: number) {
    const middle = this.range(at, count).reverse().map((run) => ({
      first: run.first + BigInt(run.size - 1) * run.step, step: -run.step, size: run.size,
    }));
    this.runs = compact(this.range(0, at).concat(middle, this.range(at + count, this.size - at - count)));
  }

  // Only materialize the positions that participated in this sort.
  // Origin indices are relative to the window, including for duplicates.
  reorder(at: number, order: readonly number[]) {
    const ids = this.extract(at, order.length);
    const middle = order.map((i) => ({ first: ids[i], size: 1, step: 1n }));
    const end = at + order.length;
    this.runs = compact(this.range(0, at).concat(middle, this.range(end, this.size - end)));
  }
}

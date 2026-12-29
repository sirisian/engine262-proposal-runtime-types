// Deterministic host half of #sec-reactive-requests. A pending request
// owns the exact input receipts and disposal work for one region.
export interface Receipt {
  current(): boolean;
  release(): void;
}

interface Input<T> {
  start: number;
  width: number;
  cursor: {
    version(): Version;
    read(start: number, width: number): Version & { rows: T[], placements: bigint[] };
    current(version: Version): boolean;
  };
}
interface Version {
  source: object;
  epoch: object;
  revision: bigint;
  count: number;
}
interface Owner {
  generation: object;
  intent: object;
  allowed: boolean;
  selection?: bigint;
  pending?: Ticket;
  installed?: Ticket;
}
interface Ticket {
  generation: object;
  intent: object;
  selection?: bigint;
  valid: boolean;
  receipts: Receipt[];
}
interface Placement {
  source: object;
  epoch: object;
  ordinal: bigint;
}
interface Frame<T> {
  readonly rows: readonly T[];
  readonly selected?: bigint;
  readonly placements: readonly Placement[];
  act(callback: () => void): boolean;
}

function retire(ticket?: Ticket) {
  if (!ticket?.valid) return;
  ticket.valid = false;
  for (const receipt of ticket.receipts.splice(0)) receipt.release();
}

export class Regions<T> {
  private readonly owners = new Map<string, Owner>();
  private readonly frames = new Map<string, Frame<T>>();

  mount(region: string, selection?: bigint) {
    this.dispose(region);
    this.owners.set(region, { generation: {}, intent: {}, allowed: true, selection });
  }

  intent(region: string, selection?: bigint, allowed = true) {
    const owner = this.owners.get(region);
    if (!owner) return;
    const old = owner.pending;
    owner.intent = {};
    owner.allowed = allowed;
    owner.selection = selection;
    owner.pending = undefined;
    retire(old);
  }

  dispose(region: string) {
    const owner = this.owners.get(region);
    this.owners.delete(region);
    this.frames.delete(region);
    retire(owner?.pending);
    retire(owner?.installed);
  }

  frame(region: string) {
    return this.frames.get(region);
  }

  prepare<S>(region: string, inputs: Input<S>[],
    project: (row: S, keep: (receipt: Receipt) => void) => T) {
    const owner = this.owners.get(region);
    if (!owner?.allowed) throw new TypeError('Unavailable region');
    const ticket: Ticket = { generation: owner.generation, intent: owner.intent, selection: owner.selection,
      valid: true, receipts: [] };
    const old = owner.pending;
    owner.pending = ticket;
    retire(old);
    const keep = (receipt: Receipt) => {
      if (ticket.valid) ticket.receipts.push(receipt);
      else receipt.release();
    };
    const current = () => ticket.valid && owner.allowed && this.owners.get(region) === owner
      && owner.generation === ticket.generation && owner.intent === ticket.intent
      && owner.selection === ticket.selection && ticket.receipts.every((r) => r.current());
    const drop = () => {
      if (owner.pending === ticket) owner.pending = undefined;
      retire(ticket);
      return false;
    };
    const rows: T[] = [];
    const placements: Placement[] = [];
    const frame: Frame<T> = {
      rows, placements, selected: ticket.selection,
      act(callback) {
        if (owner.installed !== ticket || !current()) return false;
        callback();
        return true;
      },
    };
    try {
      // Capture all sources before the first extraction. No page or
      // projection can update the data accessible to the installed UI.
      const ranges = inputs.map(({ cursor, start, width }) => ({ cursor, start, width }));
      const baseline = ranges.map(({ cursor }) => cursor.version());
      for (const [i, input] of ranges.entries()) {
        const { cursor, start, width } = input;
        keep({ current: () => cursor.current(baseline[i]) && inputs.length === ranges.length && inputs[i]?.cursor === cursor
          && inputs[i].start === start && inputs[i].width === width, release() {} });
        if (!ticket.valid) break;
        const page = cursor.read(start, width);
        for (const [j, row] of page.rows.entries()) {
          if (!ticket.valid) break;
          rows.push(project(row, keep));
          placements.push({ source: page.source, epoch: page.epoch, ordinal: page.placements[j] });
        }
      }
      if (!current()) drop();
    } catch (error) {
      drop();
      throw error;
    }
    return (commit: (next: Frame<T>) => void) => {
      if (owner.pending !== ticket) return false;
      if (!current()) return drop();
      owner.pending = undefined;
      const previous = owner.installed;
      owner.installed = ticket;
      this.frames.set(region, frame);
      retire(previous);
      if (owner.installed !== ticket || !current()) return false;
      commit(frame);
      return true;
    };
  }
}

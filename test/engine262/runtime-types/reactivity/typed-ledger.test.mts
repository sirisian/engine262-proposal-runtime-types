import { expect, test } from 'vitest';
import { fixture, mount } from './driver.mts';
import { Regions } from './host.mts';
import { cursorStats, openArrayCursor, prepareDisplay, type ObjectValue, type Value } from '#self';

const ledger = `class Entry {
    readonly id:uint64;
    readonly amount:int32;
    constructor(id:uint64,amount:int32){this.id=id;this.amount=amount;}
  }
  const entries:[].<Entry>=[new Entry(9007199254740992,10),new Entry(9007199254740993,11),
    new Entry(9007199254740994,12),new Entry(9007199254740995,13),new Entry(9007199254740996,14)];
  const importer=entries;
  let start:uint64=0;let selected:uint64=9007199254740993;
  const page=view(entries).window(()=>start,4);
  globalThis.bank=entries;
  const second:[].<Entry>=[new Entry(9007199254741992,10),new Entry(9007199254741993,11),
    new Entry(9007199254741994,12),new Entry(9007199254741995,13)];
  globalThis.other=second;globalThis.tail=()=>{importer[4]=new Entry(9007199254740996,99);};
  globalThis.display=row=>String(row.id)+"/"+String(row.amount);
  globalThis.edit=()=>{importer[1]=new Entry(9007199254740993,91);};
  globalThis.prepend=()=>importer.unshift(new Entry(9007199254740991,7));
  globalThis.append=()=>importer.push(new Entry(9007199254740997,15));
  globalThis.scroll=()=>{start=2;};
  @memo const membership=page.snapshot();
  @memo const labels=[...page].map(row=>String(row.id)+(row.id===selected?"*":""));
  globalThis.pageState=()=>labels;
  globalThis.first=()=>membership[0]===entries[start];`;

test('a real row array keeps exact IDs, independent selection, snapshots and a pre-existing importer', () => {
  const h = mount(ledger + `const old=membership;
    const id=page[1].id;
    @memo const visible=view(entries).length;
    out.push(visible);append();out.push(old===membership,visible,old[1]===entries[1],id===page[0].id);
    globalThis.checkOld=()=>[old[1].amount,page[1].amount];`);
  expect(h.sample()).toEqual([5, true, 6, true, false]);
  expect(h.sample('pageState()')).toEqual(['9007199254740992', '9007199254740993*', '9007199254740994', '9007199254740995']);
  h.command('edit()');
  expect(h.sample('checkOld()')).toEqual([11, 91]);
  h.command('prepend()');
  expect(h.sample('pageState()')).toEqual(['9007199254740991', '9007199254740992', '9007199254740993*', '9007199254740994']);
  h.command('scroll()');
  expect(h.sample('pageState()')).toEqual(['9007199254740993*', '9007199254740994', '9007199254740995', '9007199254740996']);
  expect(h.sample('first()')).toBe(true);
});

for (const mutable of [false, true]) {
  test('all eight ledger checkpoints and field versions with ' + (mutable ? 'mutable fields' : 'immutable rows'), () => {
    const h = mount(mutable ? ledger.replace('readonly amount', 'accessor amount') : ledger);
    const steps = JSON.parse(fixture('cases.json')).cases.find((c: { id: string }) => c.id === 'ledger').steps;
    const bank = h.evaluate('bank').Value as ObjectValue;
    const other = h.evaluate('other').Value as ObjectValue;
    const display = h.evaluate('display').Value as Value;
    const frames = new Regions<string>();
    frames.mount('ledger', 9007199254740993n);
    const cursor = openArrayCursor(bank);
    const second = openArrayCursor(other);
    const book = { cursor, start: 0, width: 4 };
    const next = { cursor: second, start: 0, width: 4 };
    let reads = 0;
    function check(n: number, account: 'A' | 'B') {
      const base = account === 'A' ? 9007199254740992n : 9007199254741992n;
      const frame = frames.frame('ledger');
      const offsets = frame?.rows.map((label) => Number(BigInt(label.split('/')[0]) - base)) ?? [];
      const total = cursorStats(bank).reads + cursorStats(other).reads;
      expect([account, offsets, total - reads]).toEqual(steps[n].expected.slice(0, 3));
      expect(frame?.selected).toBe(account === 'A' ? base + 1n : undefined);
      reads = total;
    }
    const project = (row: Value) => {
      const pop = h.realm.pushTopContext();
      try {
        return prepareDisplay(display, row);
      } finally {
        pop?.();
      }
    };
    const stage = (input = book) => frames.prepare('ledger', [input], (row, keep) => {
      const result = project(row);
      keep(result);
      return (result.value as { stringValue(): string }).stringValue();
    });
    try {
      const amounts: string[] = [];
      const accept = (f: { rows: readonly string[] }) => amounts.push(f.rows[1]);
      stage()(accept);
      check(0, 'A');
      h.command('tail()');
      expect(cursor.advance()).toEqual([{ kind: 'replace', at: 4, count: 1 }]);
      check(1, 'A');
      const old = stage();
      check(2, 'A');
      const baseline = cursor.version();
      h.command(mutable ? 'bank[1].amount=91' : 'edit()');
      expect(cursor.current(baseline)).toBe(mutable);
      expect(old(accept)).toBe(false);
      expect(frames.frame('ledger')!.act(() => {})).toBe(false);
      stage()(accept);
      expect(amounts).toEqual(['9007199254740993/11', '9007199254740993/91']);
      check(3, 'A');
      h.command('prepend()');
      expect(stage()(accept)).toBe(true);
      check(4, 'A');
      book.start = 2;
      frames.intent('ledger', 9007199254740993n);
      expect(stage()(accept)).toBe(true);
      check(5, 'A');
      const stale = stage();
      frames.mount('ledger');
      expect(stage(next)(accept)).toBe(true);
      expect(stale(accept)).toBe(false);
      check(6, 'B');
      const closing = stage(next);
      frames.dispose('ledger');
      expect(closing(accept)).toBe(false);
      check(7, 'B');
      expect(amounts).toHaveLength(5);
      if (mutable) {
        frames.mount('ledger');
        const pending = stage();
        h.command('bank[2].amount=11;bank[2].amount=91;');
        expect(pending(accept)).toBe(false);
      }
    } finally {
      frames.dispose('ledger');
      cursor.close();
      second.close();
    }
  });
}

test('a snapshot fixes membership without freezing a returned reference or transferring write rights to the view', () => {
  const h = mount(`class Row {accessor qty:uint8=1;}
    const row=new Row(); const a:[].<Row>=[row];const old=a;
    const page=view(a);const saved=page.snapshot();
    @memo const data=page.snapshot();@memo const qty=page[0].qty;
    const before=data;out.push(qty);page[0].qty=9;
    out.push(data===before,qty,saved[0].qty);
    old[0]=new Row();out.push(qty,data===before,saved[0]===row);
    const now=data;saved[0].qty=7;out.push(data===now,qty);
    old.push(row);out.push(data.length,saved.length);`);
  expect(h.sample()).toEqual([1, true, 9, 9, 1, false, true, true, 1, 2, 1]);
});

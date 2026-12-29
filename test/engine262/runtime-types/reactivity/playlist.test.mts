import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import { fixture } from './driver.mts';
import { panel, steps } from './panels.mts';

type Clip = { token: string, song: string };
type Message = Clip & { id: string, doc: string, era: string, revision: number, gap: number, anchor: string, remove: string | null };
type Adapter = {
  receive(edit: Message): boolean;
  undoAlice(epoch: string, token: string): void;
  resynchronize(epoch: string, base: number): void;
  lose(): void;
  status(): { failed: boolean, incomplete: string | null };
};
const adapter: (rows: Clip[], group: (f: () => void) => void, make: (token: string, song: string) => Clip,
  doc: string, epoch: string, revision: number, authorize: () => boolean) => Adapter =
    runInNewContext(fixture('playlist-adapter.js.txt') + '\nplaylistAdapter');
const make = (token: string, song = 'Echo') => Object.freeze({ token, song });
function commands(anchor: string, gap: number, first: boolean) {
  const shared = { doc: 'mix', era: 'E', revision: 0, gap, anchor };
  return [
    Object.freeze({ ...shared, id: first ? '01' : '02', remove: anchor, ...make('x', 'Solo') }),
    Object.freeze({ ...shared, id: first ? '02' : '01', remove: null, ...make('y', 'Drums') }),
  ] as const;
}

test('156 independent token-order oracles with both arrivals, exact retries, conflict and undo', () => {
  let runs = 0;
  for (let n = 1; n <= 12; n += 1) {
    const ids = Array.from({ length: n }, (_, i) => String(i));
    for (const [i, id] of ids.entries()) {
      for (const first of [true, false]) {
        const [a, b] = commands(id, i, first);
        for (const pair of [[a, b], [b, a]]) {
          const rows = ids.map((token) => make(token));
          const log = adapter(rows, (fn) => fn(), make, 'mix', 'E', 0, () => true);
          for (const item of pair) {
            expect(log.receive(item)).toBe(true);
            expect(log.receive({ ...item })).toBe(false);
          }
          const prefix = ids.slice(0, i);
          const suffix = ids.slice(i + 1);
          const order = first ? ['x', 'y'] : ['y', 'x'];
          expect(rows.map((c) => c.token)).toEqual([...prefix, ...order, ...suffix]);
          expect(() => log.receive({ ...a, song: 'conflict' })).toThrow();
          log.undoAlice('E', 'b2');
          expect(rows.map((c) => c.token)).toEqual([...prefix, 'y', 'b2', ...suffix]);
          expect(rows[i + 1].song).toBe('Echo');
          runs += 1;
        }
      }
    }
  }
  expect(runs).toBe(312);
});

test('missing history and partial undo require an authoritative reset, which retains deduplication', () => {
  for (const partial of [true, false]) {
    const rows = [...'abcd'].map((token) => make(token));
    const log = adapter(rows, (fn) => fn(), make, 'mix', 'E', 0, () => true);
    const [a, b] = commands('b', 1, true);
    for (const wrong of [{ doc: 'other' }, { revision: 2 }, { anchor: 'd' }, { era: 'F' }, { remove: 'd' }]) {
      expect(() => log.receive({ ...a, ...wrong })).toThrow();
    }
    log.receive(a);
    log.receive(b);
    if (partial) Object.preventExtensions(rows);
    else log.lose();
    expect(() => log.undoAlice('E', 'b2')).toThrow();
    expect(log.status()).toMatchObject({ failed: true, incomplete: partial ? 'undo' : null });
    expect(rows.map((c) => c.token).join('')).toBe(partial ? 'aycd' : 'axycd');
    expect(() => log.receive(a)).toThrow();
    expect(() => log.undoAlice('E', 'b3')).toThrow();
    log.resynchronize('F', 7);
    expect(log.receive(a)).toBe(false);
    expect(() => log.undoAlice('F', 'b4')).toThrow();
    expect(log.receive({ ...a, id: '03', revision: 7, era: 'F', gap: 0, anchor: 'a', remove: 'a', token: 'z' })).toBe(true);
    expect(rows[0].token).toBe('z');
  }
});

function mix(enabled: boolean) {
  return panel('playlist', `
    globalThis.live=track;globalThis.reopen=startHistory;
    globalThis.twiceNow=()=>twice.snapshot().map(c=>c.token).join("");
    globalThis.log=${enabled ? 'startHistory()' : 'null'};
    globalThis.watch=()=>{globalThis.ui=mountUI(Show);globalThis.more=mountUI(Show)};
    watch();globalThis.act=[()=>{},()=>receive(a),()=>receive(b),()=>undoAlice("E"),()=>editor.lose()];
    globalThis.stopped=()=>editor.status().failed;
    globalThis.attempt=fn=>{try{fn();return false}catch{return true}};
    globalThis.further=()=>track.push(new Clip("z","End"));
    globalThis.closeViews=()=>{ui.close();more.close()};`,
  fixture('playlist-adapter.js.txt') + '\nhost.authorized=()=>true;host.focusClip=()=>{};');
}

for (const enabled of [true, false]) {
  test('the two captured passes agree across exchange and display disposal, recording ' + enabled, () => {
    const trace = steps('playlist');
    for (const alice of [true, false]) {
      const h = mix(enabled);
      const source = alice ? 0 : 1;
      let length = 4;
      function check(index: number, starts: number[][]) {
        h.drain();
        const order = (trace[index].expected[source] as string).replaceAll(' ', '');
        expect(h.sample('twiceNow()')).toBe(order + order);
        const keys = h.sample('live.map(c=>c.token)') as string[];
        const repeated = [...keys, ...keys];
        expect(h.sample('[ui,more].map(p=>p.nodes("#group").filter(n=>n.site==="row"&&n.key!=="Live"&&n.key!=="Encore").map(n=>n.key))'))
          .toEqual([repeated, repeated]);
        const songs = h.sample('live.map(c=>c.song)') as string[];
        const pass = [...songs, ...songs];
        expect(h.sample('[ui,more].map(x=>x.nodes("song").map(s=>s.props.text))')).toEqual([pass, pass]);
        if (enabled) {
          h.command('globalThis.buffer=[];for(let g;(g=log.next())!==undefined;){if(g.kind!=="group")throw g.kind;buffer.push(...g.edits)}');
          const edits = h.sample('buffer.map(e=>[e.start,e.removed.length,e.inserted.length])') as number[][];
          expect(edits.map(([at, removed, inserted]) => {
            length += inserted - removed;
            return [at, at + length];
          })).toEqual(starts);
          expect(length).toBe(keys.length);
          expect(h.sample('buffer.every(e=>e.kind==="SpliceOperation")')).toBe(true);
        }
      }
      check(0, []);
      h.command(alice ? 'act[1]()' : 'act[2]()');
      check(1, alice ? [[1, 5]] : [[1, 6]]);
      h.command(alice ? 'act[2]()' : 'act[1]()');
      check(2, alice ? [[2, 7]] : [[2, 6], [1, 6]]);
      h.command('act[1]();act[2]()');
      check(3, []);
      h.command('closeViews();act[3]();watch()');
      check(4, [[1, 5], [2, 7]]);
      h.command('act[4]();out.push(attempt(act[3]),stopped())');
      check(5, []);
      expect(h.sample()).toEqual([true, true]);
      h.command('if(log)log.close();further()');
      h.drain();
      expect(h.sample('[ui,more].map(p=>p.nodes("song").length)')).toEqual([12, 12]);
      h.command('closeViews()');
      expect(h.errors).toEqual([]);
    }
  }, 180000);
}

test('a refused second typed write preserves the actual removal and no successful receipt', () => {
  const h = mix(true);
  h.command('act[1]();act[2]();log.next();log.next();Object.preventExtensions(live);out.push(log.next().kind);log=reopen();out.push(attempt(act[3]),stopped())');
  expect(h.sample('[out,twiceNow(),log.next().edits.map(e=>[e.start,e.removed.length,e.inserted.length]),log.next()===undefined]'))
    .toEqual([['gap', true, true], 'aycdaycd', [[1, 1, 0]], true]);
});

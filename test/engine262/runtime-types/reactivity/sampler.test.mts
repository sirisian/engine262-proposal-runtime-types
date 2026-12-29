import { expect, test } from 'vitest';
import { fixture, TestHost } from './driver.mts';
import { observeArrayPublications, type ObjectValue } from '#self';

test.each([false, true])('the sample editor agrees with all nine checkpoints with recording %s', (recording) => {
  const steps = (JSON.parse(fixture('cases.json')).cases as Array<{
    id: string, steps: Array<{ expected: [number[], number, string] }>,
  }>).find((c) => c.id === 'sampler')!.steps;
  const h = new TestHost();
  h.command('globalThis.out=[];');
  h.load(fixture('sampler-core.rt.js.txt') + `
    globalThis.app=editor;
    globalThis.log=${recording ? 'Changes.open(editor.bank)' : 'null'};globalThis.count=0;
    globalThis.stop=editor.meter(n=>out.push(n));
    globalThis.attempt=fn=>{try{fn();return "miss";}catch(e){return [e.name,...editor.read()];}};`);
  const stream = observeArrayPublications(h.evaluate('app.bank').Value as ObjectValue);
  let edits = 0;
  function check(index: number, expected: string[], pair: number[]) {
    const [bank, total, detail] = steps[index]!.expected;
    const entries = stream.take();
    expect(entries.map((e) => [e.kind, e.key].filter(Boolean).join(' ')), detail).toEqual(expected);
    edits += entries.filter((e) => e.kind !== 'length' && e.kind !== 'relocate').length;
    expect(h.sample('app.bank'), detail).toEqual(bank);
    expect(edits, detail).toBe(total);
    if (recording) {
      h.command('for(let g;(g=log.next())!==undefined;){if(g.kind!=="group")throw g.kind;count+=g.edits.length}');
      expect(h.sample('count'), detail).toBe(total);
    }
    expect(h.sample('app.read()')).toEqual(pair);
    if (index < 8) expect(h.sample('[app.readFirst(),app.readPair()]')).toEqual([pair[0], pair[0]]);
    h.drain();
    return entries;
  }
  try {
    check(0, [], [8, 24]);
    expect(h.sample('app.bank.capacity>=12 && !Object.getOwnPropertyDescriptor(app.bank,"2").writable')).toBe(true);
    h.command('app.edit()');
    check(1, ['set 0', 'set 1'], [12, 28]);
    expect(h.sample('attempt(app.paste)')).toEqual(['TypeError', 16, 28]);
    expect(check(2, ['set 0'], [16, 28])[0]!.origin).toBeUndefined();
    expect(h.sample('attempt(app.replace)')).toEqual(['TypeError', 16, 36]);
    expect(check(3, ['set 1'], [16, 36])[0]!.origin).toEqual({
      method: 'splice', start: 1, removed: 2, inserted: 2, outcome: 'abrupt',
    });
    expect(h.sample('app.repeat()')).toEqual([36]);
    expect(check(4, ['place 1'], [16, 36])[0]!.origin?.outcome).toBe('normal');
    expect(h.sample('app.pause().value')).toBe(16);
    expect(h.sample('attempt(()=>app.append(999))')).toEqual(['TypeError', 16, 36]);
    check(5, [], [16, 36]);
    h.command('app.nudge()');
    check(6, ['set 1'], [16, 20]);
    h.command('app.close()');
    expect(h.sample('attempt(()=>app.append(999))')).toEqual(['RangeError', 16, 20]);
    h.command('app.append(48)');
    check(7, ['set 4', 'length length'], [16, 20]);
    h.command('app.grow()');
    expect(h.sample('[attempt(app.readFirst),attempt(app.readPair)]')).toEqual([['TypeError', 16, 20], ['TypeError', 16, 20]]);
    check(8, ['relocate'], [16, 20]);
    expect(h.sample()).toEqual([24, 28, 36, 20]);
    expect(h.errors).toEqual([]);
  } finally {
    stream.close();
    h.command('stop();if(log)log.close()');
  }
});

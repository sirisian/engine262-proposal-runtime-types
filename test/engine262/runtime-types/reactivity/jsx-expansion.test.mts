import { expect, test } from 'vitest';
import { fixture, TestHost } from './driver.mts';
import { panel, steps } from './panels.mts';

test('the generic library contracts are actual type declarations', () => {
  const h = new TestHost();
  h.load(fixture('view-types.rt.js.txt'));
});

test.each([false, true])('todo loop follows task fields and switches source arrays, recording %s', (recording) => {
  const trace = steps('todo');
  const h = panel('todo', `
    globalThis.log=${recording ? 'renderChanges.open(tasks)' : 'null'};
    globalThis.ui=mountUI(Todos);
    let old;
    globalThis.commands=[
      ()=>{},()=>{tasks[0].title="Review"},()=>{tasks[0].done=true},
      ()=>{old=tasks;tasks=[new Task("b","Ship")]},()=>{old[0].title="Later";old[0].done=false}
    ];`);
  for (const [i, { expected }] of trace.entries()) {
    h.command(`commands[${i}]()`);
    h.drain();
    expect(h.sample('String(ui.error)')).toBe('undefined');
    expect(h.sample('[ui.nodes("label").slice(1).map(n=>n.props.text),Number(ui.nodes("label")[0].props.text)]')).toEqual(expected);
  }
  expect(h.errors).toEqual([]);
  if (recording) {
    h.command('for(let g;(g=log.next())!==undefined;)if(g.kind!=="group")throw g.kind;log.close()');
    expect(h.sample('log.next().kind')).toBe('closed');
  }
  h.command('ui.close()');
});

for (const [name, component, callback, read, actions] of [
  ['addresses', 'AddressForm', 'enableContinue', '[ui.nodes("button")[0].props.enabled,out.length]',
    ['', 'useShipping=false', 'shipping.zip=""', 'billing.zip="02"', 'billing.zip="90210"', 'useShipping=true',
      'updateZip("02139")', 'useShipping=false', 'updateZip("")']],
  ['editor', 'Quantity', 'preview', '[ui.nodes("input")[0].props.value,out.at(-1),units,ui.nodes("button")[0].props.enabled]',
    ['', 'text="01"', 'text="02"', 'text="";apply()', 'text="0030"', 'apply()', 'text="30x"', 'text="0000";apply()']],
] as const) {
  test(name + ' runs the captured component and compares every field after each event', () => {
    const h = panel(name, `globalThis.ui=mountUI(${component});
      globalThis.sample=()=>${read};
      globalThis.commands=[${actions.map((s) => '()=>{' + s + '}').join(',')}];`,
    `host.${callback}=v=>out.push(v);`);
    for (const [i, step] of steps(name).entries()) {
      h.command(`commands[${i}]()`);
      h.drain();
      expect(h.sample('String(ui.error)')).toBe('undefined');
      expect(h.sample('sample()'), step.commands.join()).toEqual(step.expected);
    }
    expect(h.errors).toEqual([]);
  });
}

test.each([false, true])('the ledger consumes a bounded page with adjacent wide identifiers, recording %s', (recording) => {
  const h = panel('ledger', `
    globalThis.log=${recording ? 'renderChanges.open(entries)' : 'null'};
    globalThis.ui=mountUI(Statement);
    globalThis.edit=()=>{importer[1]=new Entry(uint64(9007199254740993),91)};
    globalThis.prepend=()=>importer.unshift(new Entry(uint64(9007199254740991),7));`,
  `host.account=()=>"A";host.currentLedger=Entry=>[
    new Entry(uint64(9007199254740992),10),new Entry(uint64(9007199254740993),11),
    new Entry(uint64(9007199254740994),12),new Entry(uint64(9007199254740995),13),new Entry(uint64(9007199254740996),14)];`);
  expect(h.sample('String(ui.error)')).toBe('undefined');
  h.command('globalThis.line=ui.nodes("line")[1];edit();prepend()');
  h.drain();
  expect(h.sample('[line===ui.nodes("line")[2],line.props.active,line.props.amount]')).toEqual([true, true, 91]);
  h.command('ui.nodes("pager")[0].events.change(2)');
  h.drain();
  expect(h.sample('[line===ui.nodes("line")[0],line.props.code]')).toEqual([true, '9007199254740993']);
  if (recording) {
    h.command('for(let g;(g=log.next())!==undefined;)if(g.kind!=="group")throw g.kind;log.close()');
    expect(h.sample('log.next().kind')).toBe('closed');
  }
  h.command('ui.close()');
});

test.each([false, true])('sampler uses time-slot keys and takes no reference-loop pin, recording %s', (recording) => {
  const h = panel('sampler', `
    globalThis.log=${recording ? 'renderChanges.open(bank)' : 'null'};
    globalThis.ui=mountUI(Sampler);
    globalThis.edit=()=>{legacy[1]=13;legacy.push(7)};`);
  expect(h.sample('String(ui.error)')).toBe('undefined');
  h.command('globalThis.pad=ui.nodes("bar")[1];ui.select(pad,0,1);edit()');
  h.drain();
  expect(h.sample('[ui.focus.node===ui.nodes("bar")[1],pad.props.value,ui.nodes("bar").length]')).toEqual([true, 13, 5]);
  if (recording) {
    h.command('for(let g;(g=log.next())!==undefined;)if(g.kind!=="group")throw g.kind;log.close()');
    expect(h.sample('log.next().kind')).toBe('closed');
  }
  h.command('ui.close()');
});

test('two independently keyed playlist sections share one edited source', () => {
  const h = panel('playlist', `globalThis.ui=mountUI(Show);
    globalThis.edit=()=>track.unshift(new Clip("f","Opening"));globalThis.count=()=>total;`,
  fixture('playlist-adapter.js.txt') + '\nhost.authorized=()=>true;host.focusClip=id=>out.push(id);');
  expect(h.sample('String(ui.error)')).toBe('undefined');
  h.command('globalThis.song=ui.nodes("song")[5];edit()');
  h.drain();
  expect(h.sample('[song===ui.nodes("song")[7],count(),ui.listeners]')).toEqual([true, 10, 10]);
  h.command('song.events.click();ui.close()');
  expect(h.sample()).toEqual(['b']);
});

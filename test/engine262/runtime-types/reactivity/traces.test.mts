import { expect, test } from 'vitest';
import { fixture, TestHost } from './driver.mts';

const cases = JSON.parse(fixture('cases.json')).cases as {
  id: string; steps: { expected: unknown[] }[]; variants: { expected: unknown[] }[];
}[];

// Use the pinned modules verbatim. The manifest is data, never source code.
function trace(id: string, setup: string, expose: string, actions: (string | string[])[], expression: string, before = '') {
  const scenario = cases.find((c) => c.id === id)!;
  const h = new TestHost();
  h.command('globalThis.out = []; globalThis.host = {};' + setup);
  h.load(fixture(id + '.rt.js.txt') + '\n' + expose, { './jsx.js': fixture('macro.js.txt') });
  expect(h.sample()).toEqual([]);
  expect(actions).toHaveLength(scenario.steps.length);
  for (const [i, action] of actions.entries()) {
    const commands = Array.isArray(action) ? action : [action];
    for (const [step, command] of commands.entries()) {
      if (step) h.drain();
      if (command) h.command(command);
    }
    if (before) h.command(before);
    h.drain();
    expect(h.sample(expression), commands.join(' / ')).toEqual(scenario.steps[i].expected);
    expect(h.errors).toEqual([]);
  }
  return h;
}

test('open, switch equal edges, edit, close twice, pull a retained memo', () => {
  trace('bindings', 'host.record = n => out.push(n);',
    'globalThis.ui = { pull, switchToRight, editLeft, editRight, closeAndEdit };',
    ['', 'ui.switchToRight()', 'ui.editLeft()', 'ui.editRight()', 'ui.closeAndEdit()'],
    '[preview, out]', 'globalThis.preview = ui.pull()');
  const h = new TestHost();
  h.command('globalThis.out = []; globalThis.host = {record: n => out.push(n)}');
  h.load(fixture('bindings.rt.js.txt') + '\nclose(); globalThis.getValue = pull;');
  h.drain();
  expect(h.sample('[getValue(), out]')).toEqual(cases.find((c) => c.id === 'bindings')!.variants[0].expected);
});

test('nested cart preview, same receipt and net-zero reversal', () => {
  trace('cart', 'host.showTotal = n => out.push(n); host.preview = n => host.last = n; host.last = "—";',
    `globalThis.ui = {bundle, set: () => { unit = 500; },
       reverse: () => Changes.group(() => { unit = 900; host.preview(due); unit = 450; })};`,
    ['', 'ui.bundle(3, 400)', 'ui.bundle(4, 300)', 'ui.set()', 'ui.bundle(1, 450)', 'ui.reverse()'],
    '[host.last, out.join(" → ")]');
});

test('cyclic components recover even with catches inside the graph', () => {
  trace('cycle', '', `import { isCycle } from "./reactivity.js";
    host.isCycle = isCycle;
    globalThis.ui = { read: () => [left, right, extra], link: b => linked = b,
      base: n => base = n, expand: () => expanded = true };`,
  ['', '', 'ui.link(false)', 'ui.base(30)', 'ui.link(true)', 'ui.base(9)', 'ui.link(false)',
    'ui.expand()', 'ui.link(true)', 'ui.link(false)', 'ui.base(20)'], 'ui.read()');
});

test('the host samples its clock only at wake and ignores a queued wake after close', () => {
  const h = trace('clock', `host.time = 0; host.clock = () => host.time; host.countdown = n => out.push(n);
    host.onWake = f => { host.wake = host.lateWake = f; return () => { host.wake = null; }; };
    host.tick = n => host.time += n;`, 'globalThis.ui = { extend, close, time: () => now };',
  ['', 'host.tick(1000);host.wake()', 'host.tick(3200)', 'host.wake()', 'host.wake()',
    'host.tick(1300);ui.extend(2000)', 'host.tick(2000);host.wake()', 'ui.close();host.tick(1000);host.lateWake()'],
  '[host.time, out[out.length-1], out.length, ui.time()]');
  expect(h.sample('host.wake')).toBeNull();
});

test('private row toggles, captured aliases and coalesced header paints', () => {
  trace('bulk', 'host.header = s => out.push(s);',
    `globalThis.ui={a,c,saved,toggleAll,empty(){rows=[];},restore(){rows=[b];},
      read:()=>[header,rows.map(r=>r.checked?"1":"0").join(""),out.length]};`,
    ['', 'ui.a.toggle()', 'ui.saved.toggle()', 'ui.c.toggle()', 'ui.toggleAll()', 'ui.toggleAll()',
      'ui.empty()', 'ui.saved.toggle()', 'ui.restore()', 'ui.toggleAll()', 'ui.toggleAll()'], 'ui.read()');
});

test('scope closes a stale feed and releases a handle returned after stop', () => {
  trace('feed', `globalThis.count=0;globalThis.pending=[];globalThis.released=0;
    host.listen=(name,f)=>{count++;pending.push(f);if(name==="closing")ui.stop();
      return ()=>{count--;released++;};};`,
    'globalThis.ui={choose,stop,read:()=>[headline,count,released]};',
    ['', 'pending[0]("First")', 'ui.choose("sports")', 'pending[0]("Late")', 'pending[1]("Score")',
      'ui.choose("closing")', 'pending[2]("Late");ui.stop()'], 'ui.read()');
});

test('autosave handles ABA drafts, retry and both synchronous and asynchronous failure', () => {
  trace('autosave', `globalThis.server="A";globalThis.current="—";globalThis.fail=false;
    host.save=(text,cb)=>{if(fail){fail=false;throw new Error();}current=text;globalThis.pending=cb;};
    host.report=()=>out.push("error");
    globalThis.reply=ok=>{if(ok)server=current;current="—";pending(ok);};`,
    'globalThis.ui={edit(v){draft=v;},retry,read:()=>[draft,saved,server,current,paused]};',
    ['', 'ui.edit("B")', 'ui.edit("A")', 'reply(true)', 'reply(false)', 'ui.retry()', 'reply(true)',
      'ui.edit("")', 'reply(true)', 'fail=true;ui.edit("C")', 'ui.retry()', 'reply(true)'], 'ui.read()');
});

test('search rejects the old reply to a repeated term and late delivery after disposal', () => {
  trace('search', `globalThis.pending=[];globalThis.timer=null;
    host.after=(ms,f)=>{if(ms!==200)throw new Error();timer=f;return ()=>{if(timer===f)timer=null;};};
    host.search=(term,cb)=>{out.push(term);pending.push(cb);};
    globalThis.tick=()=>{const f=timer;timer=null;f();};`,
    'globalThis.ui={edit,stop,read:()=>[result,out.join(" · "),timer?1:0]};',
    ['', 'ui.edit("ca")', 'ui.edit("cat")', 'tick()', 'ui.edit("dog");ui.edit("cat");pending[0]("old cat")',
      'tick()', 'pending[1]("new cat")', ['ui.edit("dog")', 'tick()'], 'ui.stop();pending[2]("late dog")'], 'ui.read()');
}, 75000);

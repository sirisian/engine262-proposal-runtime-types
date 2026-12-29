import { expect, test } from 'vitest';
import { panel, steps } from './panels.mts';

test.each([false, true])('dispatch retains focus, refreshes inputs and permissions and releases just the selected owner, recording %s', (recording) => {
  const trace = steps('dispatch');
  const h = panel('dispatch', `
    globalThis.log=${recording ? 'renderChanges.open({jobs,watches})' : 'null'};
    const show = () => { globalThis.ui=mountUI(Dispatch) };
    globalThis.show = show; show();
    globalThis.status = ()=>[queue.snapshot().map(j=>j.id).join(" "),jobs[0].done,jobs[1].done,retired.done];
    globalThis.commands=[
      ()=>{},()=>intake.push(new Job("D","Test valve",3)),()=>{intake[1]=new Job("B","Certify lift",4)},
      ()=>{retired.title="Obsolete"},()=>savedB(),()=>{jobs[0].permitted=false;savedA()},
      ()=>{query="patch"},()=>{query="";watches.splice(0,watches.length)}
    ];
    globalThis.inspect=()=>queue.snapshot().map(j=>j.title);
    globalThis.extra=()=>jobs.push(new Job("E","Extra",7));
    globalThis.retireTitle=stopTitle;`, 'host.setTitle=s=>out.push(s);');
  expect(h.sample('String(ui.error)')).toBe('undefined');
  h.command(`globalThis.b=ui.nodes("button")[0];globalThis.savedB=b.events.click;
    globalThis.savedA=ui.nodes("button")[1].events.click;ui.select(b,1,4)`);
  for (const [i, step] of trace.entries()) {
    const before = h.sample('ui.frames');
    h.command(`commands[${i}]()`);
    h.drain();
    expect(h.sample('status()'), step.commands.join()).toEqual([step.expected[0], false, i >= 4, false]);
    expect(h.sample('ui.nodes("button").map(n=>n.props.text)')).toEqual(h.sample('inspect()'));
    if (i === 2) expect(h.sample('[ui.focus.node===b,b.props.text,b.events.click===savedB]')).toEqual([true, 'Certify lift', true]);
    if (i === 3) expect(h.sample('ui.frames')).toBe(before);
    if (i === 4) expect(h.sample('[ui.focus,savedB()]')).toEqual([null, false]);
  }
  for (let i = 0; i < 2; ++i) {
    h.command('ui.close();ui.close()');
    expect(h.sample('ui.listeners')).toBe(0);
    if (!i) {
      h.command('extra()');
      h.drain();
      expect(h.sample('out.at(-1)')).toBe('3 in dispatch');
    }
    h.command('show()');
    h.drain();
    expect(h.sample('ui.listeners')).toBe(4);
  }
  h.command('retireTitle();ui.close()');
  expect(h.errors).toEqual([]);
  if (recording) {
    h.command('globalThis.edits=[];for(let g;(g=log.next())!==undefined;){if(g.kind!=="group")throw g.kind;edits.push(...g.edits)}log.close()');
    expect(h.sample('edits.some(e=>e.kind==="SpliceOperation")')).toBe(true);
    expect(h.sample('log.next().kind')).toBe('closed');
  }
}, 120000);

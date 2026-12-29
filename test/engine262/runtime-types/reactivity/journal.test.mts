import { expect, test } from 'vitest';
import { fixture, mount, TestHost } from './driver.mts';

test('push and pull cover the same groups, with independent start, stop and delivery', () => {
  const h = mount(`const row={v:0};globalThis.row=row;
    globalThis.log=Changes.open(row);
    globalThis.close=Changes.observe(row,g=>out.push(g));

    globalThis.act=()=>Changes.group(()=>{
      row.v=1;Changes.group(()=>{row.v=2});
      if(log.next()!==undefined)throw "early";
    });`);
  h.command('act();row.v=3;globalThis.g=log.next();globalThis.g2=log.next()');
  h.drain();
  expect(h.sample('[g.base,g.revision,g.edits.map(x=>x.after.value),g2.base,g2.revision,out.length]')).toEqual([0, 1, [1, 2], 1, 2, 2]);
  expect(h.sample('[out[0].group===g.group,out[0].edits[0].physical===g.edits[0].physical,out[0].epoch!==g.epoch,Object.isFrozen(g.edits[0].after)]')).toEqual([true, true, true, true]);
  h.command('row.v=4;close();close()');
  h.drain();
  expect(h.sample('[out.length,log.next().revision]')).toEqual([2, 3]);
  h.command('log.close();log.close();row.v=5');
  expect(h.sample('[log.next().kind,log.baseline,row.v]')).toEqual(['closed', null, 5]);
});

test('coercion and group attachment start at the visible cut even on throw', () => {
  const h = mount(`const a=[1];let n=0;
    a.splice({valueOf(){a[0]=4;n++;globalThis.j=Changes.open(a);return 0}},1,5);
    out.push(n,j.baseline.definitions[0].fields[0].value,j.next().edits[0].removed[0].value,a[0]);
    try {Changes.group(()=>{a[0]=6;globalThis.k=Changes.open(a);j.close();a[0]=7;throw 9})}catch(e){out.push(e)}
    out.push(j.next().kind,k.baseline.definitions[0].fields[0].value,k.next().edits.map(e=>e.after.value));`);
  expect(h.sample()).toEqual([1, 4, 4, 5, 9, 'closed', 6, [7]]);
});

test('tag editor preserves the reversed preview and keeps recording after stop', () => {
  const h = new TestHost();
  h.command('globalThis.out=[];globalThis.tagsLog=[];globalThis.host={tags:v=>out.push(v),record:g=>tagsLog.push(g)}');
  h.load(fixture('history.rt.js.txt') + `
    globalThis.actions=[()=>{},()=>replaceFirst("teal"),()=>previewAndRevert("gold"),
      ()=>{stop();replaceFirst("mint")},()=>{history();replaceFirst("ivy")},()=>replaceFirst("tan")];
    globalThis.status=()=>[tags[0],out.at(-1),out.length,tagsLog.length,
      tagsLog.flatMap(g=>g.edits.map(e=>e.removed[0].value+"\u2192"+e.inserted[0].value)).join(" \u00b7 ")];`);
  const trace = JSON.parse(fixture('cases.json')).cases.find((c: { id: string }) => c.id === 'history');
  for (const [i, step] of trace.steps.entries()) {
    h.command('actions[' + i + ']()');
    h.drain();
    expect(h.sample('status()')).toEqual(step.expected);
  }
  expect(h.errors).toEqual([]);
});

test('stopping the middle sink before delivery and closing a peer inside a sink discard only their queued work', () => {
  const h = mount(`globalThis.row={n:0};const one=Changes.observe(row,g=>{
    out.push(["one",g.revision]);if(g.revision===1){three();row.n=3}
  });
  const two=Changes.observe(row,g=>out.push(["two",g.revision]));
  const three=Changes.observe(row,g=>out.push(["three",g.revision]));
  row.n=1;row.n=2;two();globalThis.finish=one;`);
  h.drain();
  expect(h.sample()).toEqual([['one', 1], ['one', 2], ['one', 3]]);
  h.command('finish();finish();row.n=4');
  h.drain();
  expect(h.sample('out.length')).toBe(3);
  expect(h.errors).toEqual([]);
});

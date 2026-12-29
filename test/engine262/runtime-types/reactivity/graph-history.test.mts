import { expect, test } from 'vitest';
import { panel, steps } from './panels.mts';
import { mount } from './driver.mts';

type Slot = { key: string, present: boolean, ref?: number, version?: number, value?: string };
type Image = { id: number, version: number, fields: Slot[] };
type Edit = { owner: number, version: number, nextVersion: number, before: Slot, after: Slot,
  key: string, position: number, definitions: Image[], paths: string[][] };
type Group = { base: number, revision: number, edits: Edit[] };

// No live objects or journal implementation helpers. Use the operation's
// expected side as a guard, including for absence and a present undefined.
function replica(definitions: Image[]) {
  const nodes = new Map(definitions.map((node) => [node.id, node]));
  let revision = 0;
  function load(id: number) {
    return nodes.get(id)!;
  }
  function apply(group: Group, reverse = false) {
    expect(revision).toBe(reverse ? group.revision : group.base);
    for (const edit of reverse ? group.edits.toReversed() : group.edits) {
      const node = load(edit.owner);
      expect(node.version).toBe(reverse ? edit.nextVersion : edit.version);
      if (!reverse) for (const def of edit.definitions) nodes.set(def.id, structuredClone(def));
      const from = reverse ? edit.after : edit.before;
      const to = reverse ? edit.before : edit.after;
      const old = node.fields.find((s) => s.key === edit.key);
      if (old?.ref !== undefined) old.version = load(old.ref).version;
      expect(old ?? { present: false }).toEqual(from);
      if (to.ref !== undefined) expect(load(to.ref).version).toBe(to.version);
      node.fields.splice(edit.position, Number(from.present), ...(to.present ? [{ ...to }] : []));
      node.version = reverse ? edit.version : edit.nextVersion;
      if (reverse) for (const def of edit.definitions) nodes.delete(def.id);
    }
    revision = reverse ? group.base : group.revision;
  }
  function child(name: string) {
    return load(load(1).fields.find((s) => s.key === name)!.ref!);
  }
  function ink(name: string) {
    const accent = child(name).fields.find((s) => s.key === 'accent');
    return accent ? accent.value ?? 'Off' : load(1).fields[0].value;
  }
  return { apply, child, display: () => [ink('phone'), ink('print')] };
}

test('studio replays nine immutable edits in both directions with ten independent paints', () => {
  const trace = steps('studio');
  const h = panel('studio', `
    globalThis.baseline=historySession.baseline;
    globalThis.actions=[()=>{},()=>{shared.accent=undefined},()=>{project.brand="Ochre"},()=>{delete shared.accent},
      ()=>{project.print=paper},()=>{shared.accent="Sea"},
      ()=>Changes.group(()=>{shared.accent="Plum";host.check(phoneInk==="Plum");Changes.group(()=>{shared.accent="Sea"})}),
      ()=>{delete shared.accent},()=>{delete paper.accent}];
    globalThis.display=()=>[phoneInk,printInk];
    globalThis.ui=mountUI(Studio);globalThis.stop=()=>{ui.close();stopPhone();stopPrint()};
    globalThis.finish=historySession;globalThis.printPage=paper;`,
  `globalThis.groups=[];host.keepGroup=g=>groups.push(g);
    host.paintPhone=v=>out.push(v);host.paintPrint=v=>out.push(v);host.check=b=>{if(!b)throw "preview"};`);
  const copy = replica(h.sample('baseline.definitions') as Image[]);
  const log: Group[] = [];
  let count = 0;
  for (const [i, step] of trace.entries()) {
    h.command('actions[' + i + ']()');
    h.drain();
    if (i) {
      const group = h.sample('groups.at(-1)') as Group;
      log.push(group);
      copy.apply(group);
      count += group.edits.length;
    }
    expect([...(h.sample('display()') as string[]), count]).toEqual(step.expected.slice(0, 3));
    expect(copy.display()).toEqual(step.expected.slice(0, 2));
    expect(h.sample('ui.nodes("preview").map(n=>n.props.ink)')).toEqual(copy.display());
  }
  expect(h.sample('[out.length,groups.length]')).toEqual([10, 8]);
  expect(log[3].edits[0].definitions[0].fields[0].value).toBe('Plum');
  for (const [i, group] of [...log.entries()].reverse()) {
    copy.apply(group, true);
    expect(copy.display()).toEqual(trace[i].expected.slice(0, 2));
    if (i === 2) expect(copy.child('phone').fields[0]).toMatchObject({ key: 'accent', present: true });
  }
  expect(copy.child('phone')).toBe(copy.child('print'));
  expect(copy.child('phone').fields).toEqual([]);
  h.command('stop();printPage.accent="Green"');
  h.drain();
  expect(h.sample('[groups.length,out.length,groups[3].edits[0].definitions[0].fields[0].value]')).toEqual([9, 10, 'Plum']);
  h.command('finish()');
  expect(h.errors).toEqual([]);
});

test('cycles, old aliases and pre-edit paths stay scoped to each root even on abrupt exit', () => {
  const h = mount(`const s={ink:"Blue"};s.self=s;
    const a={phone:s,print:s};a.self=a;const b={other:s};
    const x=Changes.open(a,{paths:true}),y=Changes.open(b,{paths:true});
    try {Changes.group(()=>{s.ink="Plum";delete a.print;s.ink="Gold";delete a.phone;s.ink="Rose";throw 3})}catch{}
    const left=x.next().edits,right=y.next().edits;
    out.push(left.length,right.length,left[0].physical===right[0].physical,left[0].paths,left[2].paths,right[0].paths);
    s.ink="Lime";out.push(x.next()===undefined);
    a.phone=s;const def=x.next().edits[0].definitions[0];
    s.ink="Sea";out.push(def.fields[0].value,def.id,def.fields[1].ref,x.next().edits[0].before.value);`);
  expect(h.sample()).toEqual([4, 3, true, [['phone'], ['print']], [['phone']], [['other']], true, 'Lime', 2, 2, 'Lime']);
});

test('a child attached and removed during one group has an immutable introduction and a real edit', () => {
  const h = mount(`const project={},child={ink:"Plum"};
    const j=Changes.open(project);
    try{Changes.group(()=>{project.x=child;child.ink="Gold";delete project.x;throw 1})}catch{}
    child.ink="Sea";
    const e=j.next().edits;
    out.push(e.map(x=>x.kind),e[0].definitions[0].fields[0].value,e[1].before.value,e[1].after.value,
      e[2].before.version,j.next()===undefined);`);
  expect(h.sample()).toEqual([['SetOperation', 'SetOperation', 'UnsetOperation'], 'Plum', 'Plum', 'Gold', 1, true]);
});

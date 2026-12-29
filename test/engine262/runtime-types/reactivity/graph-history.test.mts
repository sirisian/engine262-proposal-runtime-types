import { expect, test } from 'vitest';
import { panel, steps } from './panels.mts';
import { mount } from './driver.mts';
import { CreateDataPropertyOrThrow, OrdinaryObjectCreate, Value, X, type ObjectValue } from '#self';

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

test('the path index agrees with simple traversal for each owner before and after a graph change', () => {
  // A tiny exhaustive oracle. Visit long paths before later, shorter ones,
  // and enter a shared node again after returning from the first branch.
  const links = [[1, 2, 4, 1], [2, 3], [3, 1, 0], [4, 5, 1], [2, 5], [4, 0, 5]];
  const h = mount(`const links=${JSON.stringify(links)},nodes=links.map(()=>({v:0}));
    links.forEach((list,i)=>list.forEach((id,k)=>nodes[i]["field"+k]=nodes[id]));
    const j=Changes.open(nodes[0],{paths:true});
    globalThis.walk=()=>{
      for(const n of nodes){n.v++;out.push(j.next().edits[0].paths)}
    };
    globalThis.replace=()=>{nodes[1].field0=nodes[5];out.push(j.next().edits[0].paths)};
    globalThis.done=()=>j.close();`);
  function paths(to: number) {
    const expected: string[][] = [];
    function visit(at: number, seen: number[], path: string[]) {
      if (at === to) expected.push(path);
      else if (!seen.includes(at)) {
        links[at]!.forEach((id, index) => visit(id, [...seen, at], [...path, 'field' + index]));
      }
    }
    visit(0, [], []);
    return expected;
  }
  const before = links.map((_, i) => paths(i));
  h.command('walk();replace();walk();done()');
  links[1]![0] = 5;
  expect(h.sample()).toEqual([...before, before[1], ...links.map((_, i) => paths(i))]);
});

test('a nested edited array resolves the old and new cuts of self edges and reintroduced children', () => {
  const h = mount(`const row={v:1},a=[0,row];a.push(a);const root={a};
    const j=Changes.open(root,{paths:true});
    Changes.group(()=>{
      row.v=2;a[0]=3;a.reverse();a.splice(1,1);row.v=4;a.push(row);row.v=5;
    });
    const e=j.next().edits,b=j.baseline.definitions;
    out.push(b[1].fields.map(s=>[s.value,s.version]),b[2].fields[0].value);
    out.push(e.map(x=>[x.owner,x.version,x.nextVersion,x.paths]));
    const rev=e[2],drop=e[3],add=e[4],def=add.definitions[0];
    out.push(rev.removed.map(x=>x.version),rev.inserted.map(x=>x.version),drop.removed[0].version,
      def.id,def.version,def.fields[0].value,add.inserted[0].version,e[5].after.value,j.next()===undefined);
    j.close();`);
  expect(h.sample()).toEqual([
    [[0, null], [null, 0], [null, 0]], 1,
    [[3, 0, 1, [['a', '1']]], [2, 0, 1, [['a']]], [2, 1, 2, [['a']]], [2, 2, 3, [['a']]],
      [2, 3, 4, [['a']]], [3, 2, 3, [['a', '2']]]],
    [null, 1, 1], [2, 1, null], 1, 3, 2, 4, 2, 5, true,
  ]);
});

test('copyWithin switches between scalar destinations and reference edges at each committed prefix', () => {
  const h = mount(`const item={x:1},rows=[1,2,item,3,4],root={rows};
    const j=Changes.open(root,{paths:true});item.x=2;
    rows.copyWithin(1,0,4);item.x=3;
    const first=j.next().edits[0],copy=j.next().edits,last=j.next().edits[0];
    out.push(first.paths,copy.map(e=>[e.key,e.before.value,e.before.version,e.after.value,e.after.version,
      e.before.placement!==e.after.placement,e.definitions.length]),last.paths,last.version);
    rows[3]=6;item.x=8;
    out.push(j.next().edits[0].before.version,j.next()===undefined);j.close();`);
  expect(h.sample()).toEqual([[['rows', '2']], [
    ['4', 4, null, 3, null, true, 0], ['3', 3, null, null, 1, true, 0],
    ['2', null, 1, 2, null, true, 0], ['1', 2, null, 1, null, true, 0],
  ], [['rows', '3']], 1, 2, true]);
});

test('a long single path fits its encoded budget regardless of the host call stack', () => {
  const depth = 12_000;
  const h = mount(`globalThis.leaf={v:0};
    globalThis.edit=root=>{
      const j=Changes.open(root,{paths:true,maxBytes:16*1024*1024});
      leaf.v=1;
      const g=j.next();
      out.push(g.kind,g.edits?.[0].paths[0].length,leaf.v);
      j.close();
    };`);
  let root = h.evaluate('leaf').Value as ObjectValue;
  const pop = h.realm.pushTopContext();
  try {
    for (let n = 0; n < depth; n += 1) {
      const next = OrdinaryObjectCreate(Value.null);
      X(CreateDataPropertyOrThrow(next, Value('child'), root));
      root = next;
    }
    X(CreateDataPropertyOrThrow(h.realm.GlobalObject, Value('chain'), root));
  } finally {
    pop?.();
  }
  h.command('edit(chain)');
  expect(h.sample()).toEqual(['group', depth, 1]);
});

test('a seeded independent walk agrees with both readers across changing roots, shared cycles and duplicate keys', () => {
  const links = [[1, 2], [0], [3], [2], [1, 4], [4, 0]];
  const rows = [0, 3, 0];
  const h = mount(`const links=${JSON.stringify(links)},nodes=links.map((_,v)=>({v}));
    links.forEach((list,i)=>list.forEach((id,k)=>nodes[i]["f"+k]=nodes[id]));
    const rows=${JSON.stringify(rows)}.map(i=>nodes[i]),model={rows};
    const j=Changes.open(model,{paths:true}),k=Changes.open(model);
    function take(){
      const a=j.next(),b=k.next();
      if(a?.kind!==b?.kind)throw "different intervals";
      if(!a)return null;
      if(a.kind!=="group")throw "unexpected gap";
      const x=a.edits[0],y=b.edits[0];
      if(a.edits.length!==b.edits.length||x.physical!==y.physical||Object.hasOwn(y,"paths")||
        x.owner!==y.owner||x.version!==y.version||x.definitions.length!==y.definitions.length)throw "readers";
      return x.paths;
    }
    globalThis.edit=fn=>{
      fn(rows,nodes);take();out.length=0;
      for(const n of nodes){n.v++;out.push(take())}
    };
    globalThis.done=()=>{j.close();k.close()};`);
  const oracle = () => {
    const paths = links.map(() => [] as string[][]);
    function visit(node: number, path: string[], seen: number[]) {
      if (seen.includes(node)) return;
      paths[node].push(path);
      links[node].forEach((child, i) => visit(child, [...path, 'f' + i], [...seen, node]));
    }
    rows.forEach((row, i) => visit(row, ['rows', String(i)], []));
    return paths.map((p) => p.length ? p : null);
  };
  let seed = 971;
  const draw = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 12) % n;
  };
  for (let step = 0; step < 36; step += 1) {
    const i = draw(links.length);
    const row = draw(rows.length || 1);
    const choice = draw(6);
    let command;
    if (step % 9 === 0) {
      rows.length = 0;
      command = 'a.length=0';
    } else if (choice === 0 || !rows.length) {
      rows.push(i, i);
      command = 'a.push(n[' + i + '],n[' + i + '])';
    } else if (choice === 1) {
      rows.reverse();
      command = 'a.reverse()';
    } else if (choice === 2) {
      rows.copyWithin(1, 0);
      command = 'a.copyWithin(1,0)';
    } else if (choice === 3) {
      const target = draw(links.length);
      links[i][0] = target;
      command = 'n[' + i + '].f0=n[' + target + ']';
    } else {
      rows.splice(row, choice === 4 ? 2 : 1, i);
      command = 'a.splice(' + row + ',' + (choice === 4 ? 2 : 1) + ',n[' + i + '])';
    }
    h.command('edit((a,n)=>{' + command + '})');
    expect(h.sample(), 'seed 971 step ' + step + ' ' + command).toEqual(oracle());
  }
  h.command('done()');
});

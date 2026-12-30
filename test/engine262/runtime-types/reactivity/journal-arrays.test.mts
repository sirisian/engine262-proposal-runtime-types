import { expect, test } from 'vitest';
import { mount } from './driver.mts';

const format = `
function drain(j){
  const rows=[];
  for(let g;(g=j.next())!==undefined;){
    if(g.kind!=="group"){rows.push(g.kind);break}
    rows.push(g.edits.map(e=>e.kind==="SpliceOperation" ?
      ["splice",e.start,e.removed.map(x=>x.value),e.inserted.map(x=>x.value)] :
      ["set",e.key,e.before.value,e.after.value]));
  }
  return rows;
}
function attempt(fn){try{fn();return "ok"}catch(e){return e.name}}
`;

test('the partial splice keeps the published prefix, equal reinsertion replaces one placement', () => {
  const h = mount(format + `
    const a:[].<uint8>=[16,28,40,32];a.reserve(12);
    Object.defineProperty(a,2,{writable:false});
    const j=Changes.open(a);
    out.push(attempt(()=>Changes.open(a,{profile:"data"})),attempt(()=>a.splice(1,2,36,44)),drain(j));
    a.splice(1,1,36);const e=j.next().edits[0];
    out.push(e.kind,e.start,e.removed[0].value,e.inserted[0].value,e.removed[0].placement!==e.inserted[0].placement);
    a[1]=36;a.reserve(32);const bad:any="bad";out.push(attempt(()=>a.push(5,bad)),drain(j));`);
  expect(h.sample()).toEqual(['TypeError', 'TypeError', [[['set', '1', 28, 36]]], 'SpliceOperation', 1, 36, 36, true, 'TypeError', []]);
});

test('partial length, implicit typed defaults and coherent clean ranges', () => {
  const h = mount(format + `
    const a=[1,2,3];Object.defineProperty(a,1,{configurable:false});
    const log=Changes.open(a);
    out.push(Reflect.defineProperty(a,"length",{value:0}),a,drain(log));
    const b:[].<uint8>=[3];const j=Changes.open(b);
    b.length=3;b[4]=4;b.pop();b.push(5,6);b.shift();b.unshift(8,9);b.splice(-3,2,7);
    out.push(drain(j),b);`);
  expect(h.sample()).toEqual([false, [1, 2], [[['splice', 2, [3], []]]], [
    [['splice', 1, [], [0, 0]]], [['splice', 3, [], [0, 4]]], [['splice', 4, [4], []]],
    [['splice', 4, [], [5, 6]]], [['splice', 0, [3], []]], [['splice', 0, [], [8, 9]]],
    [['splice', 4, [0, 5], [7]]],
  ], [8, 9, 0, 0, 7, 6]]);
});

test('stable permutations carry duplicate provenance and an identity order is silent', () => {
  const h = mount(`const a=[2,1,2,3];const j=Changes.open(a);
    function tokens(rows){return rows.map(x=>x.placement)}
    out.push(tokens(j.baseline.definitions[0].fields));a.sort((a,b)=>a-b);
    out.push(tokens(j.next().edits[0].inserted));a.sort((a,b)=>a-b);out.push(j.next()===undefined);
    a.reverse();out.push(tokens(j.next().edits[0].inserted));`);
  expect(h.sample()).toEqual([[1, 2, 3, 4], [2, 1, 3, 4], true, [4, 3, 1, 2]]);
});

test('fallback writes occur in copy direction, source reads can reenter and a failed comparison keeps its edits', () => {
  const h = mount(format + `
    const a=[1,2,3,4];const j=Changes.open(a);a.copyWithin(1,0,3);a.fill(5,1,3);
    out.push(drain(j));a.fill(5,1,2);a.splice(1,0);
    out.push(attempt(()=>a.sort(()=>{a[1]=9;throw new Error()})),drain(j));
    const b:[].<uint8>=[1,2,3];const k=Changes.open(b);
    const input:any={length:3,get 0(){return 7},get 1(){b[2]=6;return 8},get 2(){throw new RangeError()}};
    out.push(attempt(()=>b.set(input,0)),drain(k),b);`);
  expect(h.sample()).toEqual([[
    [['set', '3', 4, 3], ['set', '2', 3, 2], ['set', '1', 2, 1]], [['set', '1', 1, 5], ['set', '2', 2, 5]],
  ], 'Error', [[['set', '1', 5, 9]]], 'RangeError', [[['set', '0', 1, 7]], [['set', '2', 3, 6]], [['set', '1', 2, 8]]], [7, 8, 6]]);
});

test('moving a self edge preserves identity across an insertion and an identity sort', () => {
  const h = mount(`const a:any=[1];a.push(a);const j=Changes.open(a);
    a.unshift(0);const e=j.next().edits[0];out.push(e.start,e.inserted[0].value);
    a.sort(()=>0);out.push(j.next()===undefined);
    a[2]=2;const r=j.next().edits[0];out.push(r.version,r.before.ref,r.before.version,r.after.value);`);
  expect(h.sample()).toEqual([0, 0, true, 1, 1, 1, 2]);
});

test('seeded edits replay with placement and before-image checks, then invert to the original array', () => {
  const h = mount(`const a=[0,1,2,1];const j=Changes.open(a);globalThis.reader=j;globalThis.list=a;`);
  type Item = { value: number, placement: number };
  type Edit = { kind: string, key: string, start: number, removed: Item[], inserted: Item[], before: Item, after: Item };
  const base = h.sample('reader.baseline.definitions[0].fields') as Item[];
  const state = [...base];
  const log: Edit[] = [];
  const pairs = (entries: Item[]) => entries.map((entry) => [entry.value, entry.placement]);
  const apply = (edit: Edit, reverse: boolean) => {
    const range = edit.kind === 'SpliceOperation';
    const index = range ? edit.start : Number(edit.key);
    const before = range ? edit.removed : [edit.before];
    const after = range ? edit.inserted : [edit.after];
    const removed = reverse ? after : before;
    const added = reverse ? before : after;
    expect(pairs(state.splice(index, removed.length, ...added))).toEqual(pairs(removed));
    expect(new Set(state.map((item) => item.placement)).size).toBe(state.length);
  };
  let seed = 731;
  const draw = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 12) % n;
  };
  for (let step = 0; step < 48; step += 1) {
    const i = draw(state.length);
    const x = draw(4);
    const choices = [`list[${i}]=${x}`, `list.splice(${i},1,${x})`, 'list.reverse()', 'list.sort((a,b)=>a-b)',
      `list.splice(${i},0,${x})`, 'list.copyWithin(1,0,3)', 'list.fill(2,1,3)', state.length > 4 ? 'list.shift()' : 'list.push(1)'];
    const command = choices[draw(choices.length)];
    h.command(command);
    const group = h.sample('reader.next()??null') as { edits: Edit[] } | null;
    if (group) {
      for (const edit of group.edits) {
        apply(edit, false);
        log.push(edit);
      }
    }
    expect(state.map((slot) => slot.value), 'seed 731 step ' + step + ' ' + command).toEqual(h.sample('list'));
  }
  for (const edit of log.reverse()) apply(edit, true);
  expect(pairs(state)).toEqual(pairs(base));
  h.command('reader.close()');
});

test('index order determines discovery and placements even after out-of-order definitions', () => {
  const h = mount(`const a=[];a[1]={v:1};a[0]={v:0};
    const j=Changes.open(a,{paths:true});
    function fields(d){return d.fields.map(s=>[s.key,s.ref,s.placement])}
    out.push(fields(j.baseline.definitions[0]));
    const b=[];b[1]={v:3};b[0]={v:2};a.push(b);
    const e=j.next().edits[0];
    out.push(e.definitions.map(d=>d.id),fields(e.definitions[0]).map(s=>s.slice(0,2)));
    b[1].v=4;out.push(j.next().edits[0].paths);j.close();`);
  expect(h.sample()).toEqual([[['0', 2, 1], ['1', 3, 2]], [4, 5, 6], [['0', 5], ['1', 6]], [['2', '1']]]);
});

test('descriptor boundaries extend a splice just far enough for forward and inverse replay', () => {
  const h = mount(`const a=[10,20,30,40,50];
    Object.defineProperty(a,"1",{enumerable:false});
    const j=Changes.open(a);
    function take(){
      const e=j.next().edits[0];
      function project(s){return [s.key,s.value,s.placement,s.enumerable]}
      out.push([e.start,e.removed.map(project),e.inserted.map(project)]);
    }
    a.shift();take();a.unshift(60);take();a.reverse();take();
    globalThis.reader=j;`);
  type Item = [string, number, number, boolean];
  type Splice = [number, Item[], Item[]];
  const rows = h.sample() as Splice[];
  const base = [10, 20, 30, 40, 50].map<Item>((v, i) => [String(i), v, i + 1, i !== 1]);
  const copy = structuredClone(base);
  const apply = ([index, from, to]: Splice) => {
    expect(copy.splice(index, from.length, ...to)).toEqual(from);
    copy.forEach((item, i) => {
      item[0] = String(i);
    });
  };
  const [shift, unshift, reverse] = rows;
  expect(rows).toHaveLength(3);
  expect(h.sample('[reader.next()===undefined,reader.baseline.definitions[0].fields[1].value]')).toEqual([true, 20]);
  h.command('reader.close()');
  expect([shift[1].length, shift[2].length, unshift[1].length, unshift[2].length]).toEqual([3, 2, 2, 3]);
  for (const edit of [shift, unshift, reverse]) {
    apply(edit);
    expect(copy.map((s) => s[3])).toEqual(copy.map((_, i) => i !== 1));
  }
  expect(copy.map((s) => s[1])).toEqual([50, 40, 30, 20, 60]);
  expect(copy.map((s) => s[2])).toEqual([5, 4, 3, 2, 6]);
  for (const [start, removed, inserted] of [reverse, unshift, shift]) apply([start, inserted, removed]);
  expect(copy).toEqual(base);
});

test('a silent comparison-time store keeps the exact permutation for an existing journal', () => {
  const h = mount(`const a=[3,1,3,2];const j=Changes.open(a);let once=true;
    a.sort((x,y)=>{if(once){once=false;a[1]=1;}return x-y;});
    const edits=j.next().edits;
    out.push(edits.length,edits[0].kind,edits[0].inserted.map(s=>s.placement),j.next()===undefined);
    j.close();`);
  expect(h.sample()).toEqual([1, 'SpliceOperation', [2, 4, 1, 3], true]);
});

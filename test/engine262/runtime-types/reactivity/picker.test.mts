import { expect, test } from 'vitest';
import { panel, steps } from './panels.mts';

test.each([false, true])('promotion and repeated sections, shared validation, current placement authority and hidden selection, recording %s', (recording) => {
  const trace = steps('picker');
  const h = panel('picker', `
    globalThis.log=${recording ? 'renderChanges.open({catalog,history,pins})' : 'null'};
    let saved;
    const code = {opener:'O',reviewer:'R',editor:'E',owner:'W',author:'A',auditor:'Au',manager:'M'};
    const codes = rows => rows.map(id=>code[id]).join(" ");
    host.pullPins=()=>[...pinnedIds];
    host.mountEach=()=>{globalThis.once=mountUI(Picker);globalThis.multi=mountUI(RepeatedPicker)};
    host.closeLists=()=>{once.close();multi.close()};
    globalThis.commands=[
      ()=>{saved=pins;host.pullPins()},()=>host.mountEach(),()=>choose("author"),()=>pins.push("author"),
      ()=>{catalog[3].label="Admin"},()=>history.splice(0,history.length),()=>{catalog[1].allowed=false},
      ()=>{host.closeLists();saved.push("editor")}
    ];
    globalThis.summary=()=>{
      const pinsNow=host.pullPins();
      if(!globalThis.once||!once.root)return [[],[],pinsNow];
      const a=once.nodes("option").slice(1).map(n=>n.props.value);
      const b=multi.nodes("option").slice(1).map(n=>n.props.value);
      const k=Number(defaults.length), m=Number(recent.length);
      return [[codes(a.slice(0,k)),codes(a.slice(k,k+m)),codes(a.slice(k+m))],
        sections.map(s=>codes(b.filter(v=>v.startsWith(s.name+"/")).map(v=>v.split("/")[1]))),pinsNow];
    };
    globalThis.search=s=>{query=s};globalThis.selection=()=>selected;
    globalThis.collide=()=>{const role=new Role("owner","Other");role.allowed=false;catalog.push(role)};
    globalThis.repair=()=>catalog.pop();
    globalThis.bad=()=>{const missing:any=null;history.splice(0,0,missing)};
    globalThis.miss=()=>history.unshift("other");
    globalThis.restore=()=>catalog.push(new Role("other","Other"));
    globalThis.recentIds=()=>recent.snapshot().map(r=>r.id);
    globalThis.ban=()=>{catalog[4].allowed=false};
  `);
  for (const [i, step] of trace.entries()) {
    h.command(`commands[${i}]()`);
    h.drain();
    if (i > 0) expect(h.sample('[String(once.error),String(multi.error)]')).toEqual(['undefined', 'undefined']);
    expect(h.sample('summary()'), step.commands.join()).toEqual(step.expected);
    if (i === 2) {
      expect(() => h.command('bad()')).toThrow();
      expect(h.sample('selection()')).toBe('author');
      h.command('miss()');
      h.drain();
      expect(h.sample('recentIds()')).toEqual(['author', 'reviewer']);
      h.command('restore()');
      h.drain();
      expect(h.sample('recentIds()')).toEqual(['other', 'author']);
      h.command('repair();globalThis.savedChange=multi.root.events.change;collide()');
      h.drain();
      expect(h.sample('[once.root,multi.root,once.error.name,savedChange("catalog/owner")]')).toEqual([null, null, 'TypeError', false]);
      h.command('repair()');
      h.drain();
      expect(h.sample('summary()')).toEqual(step.expected);
    }
    if (i === 6) {
      h.command('globalThis.chooseNow=multi.root.events.change;search("manager")');
      h.drain();
      expect(h.sample('[multi.root.props.value,selection()]')).toEqual(['', 'author']);
      h.command('search("")');
      h.drain();
      expect(h.sample('multi.root.props.value')).toBe('pinned/author');
      h.command('ban();chooseNow("catalog/author")');
      h.drain();
      expect(h.sample('[multi.root.props.value,recentIds()]')).toEqual(['', []]);
    }
  }
  expect(h.sample('chooseNow("catalog/manager")')).toBe(false);
  expect(h.errors).toEqual([]);
  if (recording) {
    h.command('globalThis.edits=[];for(let g;(g=log.next())!==undefined;){if(g.kind!=="group")throw g.kind;edits.push(...g.edits)}log.close()');
    expect(h.sample('edits.some(e=>e.kind==="SpliceOperation")')).toBe(true);
    expect(h.sample('log.next().kind')).toBe('closed');
  }
}, 120000);

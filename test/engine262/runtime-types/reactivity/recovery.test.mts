import { expect, test } from 'vitest';
import { mount } from './driver.mts';

test('a caught failure is an input and a new failure replaces its old reasons', () => {
  const h = mount(`let owner = false, data = false, why = "owner";
    function lookup() {
      if (!owner) throw new Error("Waiting for " + why);
      if (!data) throw new Error("Waiting for data");
      return "Ready";
    }
    @memo const result = lookup();
    function present() { try { return {text: result}; } catch (e) { return {text: e.message, error: e}; } }
    @memo const message = present();
    out.push(message.text);
    try { result; } catch (e) { out.push(message.error === e); }
    owner = true; const pending = message; out.push(pending.text);
    why = "obsolete"; out.push(message === pending);
    data = true; out.push(message.text);
    @memo const a = message;
    @memo const b = message;
    out.push(a === b);`);
  expect(h.sample()).toEqual(['Waiting for owner', true, 'Waiting for data', true, 'Ready', true]);
});

test('self catches, finally returns and overlapping cycles cannot hide recursion', () => {
  const h = mount(`let linked = true;
    function safe(f) { try { return f(); } catch { return 0; } }
    function caught() { try { return self; } catch { return 2; } }
    function returns() { try { return second; } finally { return 3; } }
    function distinct() { try { return third; } finally { throw "other"; } }
    @memo const self = caught();
    @memo const second = returns();
    @memo const third = distinct();
    @memo const a = linked ? safe(() => b) + safe(() => c) : 10;
    @memo const b = safe(() => a);
    @memo const c = safe(() => b);
    const errors = [];
    for (const read of [() => self, () => second, () => third, () => a, () => b, () => c]) {
      try { out.push(read()); } catch (e) { errors.push(e); out.push(isCycle(e) || e); }
    }
    try { b; } catch (e) { out.push(e === errors[4]); }
    linked = false; out.push(a, b, c, isCycle({name: "ReactiveCycleError"}));`);
  expect(h.sample()).toEqual([true, true, 'other', true, true, true, true, 10, 10, 10, false]);
});

test('repairing a cycle cannot restore a stale borrow and a new location recovers', () => {
  const h = mount(`const bank: [].<uint8> = [16];
    let ref first = bank[0];
    let loop = false;
    @memo const current = loop ? next : first;
    @memo const next = current;
    function read() {
      try { return Number(current); } catch (e) { return isCycle(e) ? "cycle" : e.name; }
    }
    out.push(read()); loop = true; out.push(read());
    bank.reserve(bank.capacity + 1); loop = false; out.push(read());
    ref first = bank[0]; out.push(read());`);
  expect(h.sample()).toEqual([16, 'cycle', 'TypeError', 16]);
});

test('a cold reachable memo validates a generation after the last owner stops', () => {
  const h = mount(`const bank: [].<uint8> = [8];
    let ref first = bank[0];
    @memo const current = first;
    const stop = effect(() => current, v => out.push(v));
    globalThis.retire = () => {
      stop(); bank.reserve(bank.capacity + 1);
      try { out.push(current); } catch (e) { out.push(e.name); }
      ref first = bank[0]; out.push(current);
    };`);
  h.drain();
  h.command('retire()');
  h.drain();
  expect(h.sample()).toEqual([8, 'TypeError', 8]);
});

test('per-reader failed demand survives an equal repair through a memo chain', () => {
  const h = mount(`
    let bad=false;
    const q=view([1,2]).filter(x=>{if(bad)throw "hidden";return true});
    @memo const first=q.snapshot();
    @memo const second={first};
    const original=second;
    effect(()=>q.snapshot(),()=>out.push("direct"));
    effect(()=>second,()=>out.push("chain"));
    effect(()=>q.snapshot().length,()=>out.push("scalar"));
    globalThis.edit=pull=>Changes.group(()=>{
      bad=true;
      if(pull)try{q.snapshot()}catch(e){out.push(e)}
      bad=false;
      out.push(original===second);
    });`);
  h.drain();
  h.command('edit(false)');
  h.drain();
  expect(h.sample()).toEqual(['direct', 'chain', 'scalar', true]);
  h.command('edit(true)');
  h.drain();
  expect(h.sample('out.slice(4)')).toEqual(['hidden', false, 'direct', 'chain']);
  expect(h.errors).toEqual([]);
});

test('a failed borrowed read interrupts an ordered proof even with a rebind before delivery', () => {
  const h = mount(`
    const xs:[].<uint8>=[1,2];let ref p=xs[0];
    const visible=view(["ok"]).filter(()=>Number(p)===1);
    effect.scoped(()=>visible.snapshot(),(v,r)=>{
      out.push(v[0]);r.defer(()=>out.push("close"));
    });
    globalThis.move=()=>xs.reserve(xs.capacity+1);
    globalThis.pull=()=>{try{out.push(visible.snapshot())}catch(e){out.push(e.name)}};
    globalThis.restore=()=>{ref p=xs[0]};`);
  h.drain();
  h.command('move();pull();restore()');
  h.drain();
  expect(h.sample()).toEqual(['ok', 'TypeError', 'close', 'ok']);
  expect(h.errors).toEqual([]);
  h.command('move()');
  h.drain();
  expect(h.errors).toHaveLength(1);
  h.command('restore()');
  h.drain();
  expect(h.sample('out.slice(4)')).toEqual(['close', 'ok']);
});

test('revalidation preserves the cached array and still responds to independent control and field reads', () => {
  const h = mount(`
    let min=0,active=true;
    const a=[{id:1,label:"A"},{id:2,label:"B"}];
    const q=view(a).filter(x=>{if(min<0)throw "inactive";return x.id>=min});
    @memo const selected=active?q.snapshot():[];
    @memo const labels=selected.map(x=>x.label);
    const first=labels;
    effect.scoped(()=>labels,(v,r)=>{out.push(v.join(""));r.defer(()=>out.push("close"))});
    globalThis.same=()=>{min=1;out.push(first===labels,q.snapshot()!==q.snapshot())};
    globalThis.field=()=>{min=0;a[0].label="C"};
    globalThis.leave=()=>{min=-1;active=false};`);
  h.drain();
  h.command('same()');
  h.drain();
  expect(h.sample()).toEqual(['AB', true, true]);
  h.command('field()');
  h.drain();
  h.command('leave()');
  h.drain();
  expect(h.sample('out.slice(3)')).toEqual(['close', 'CB', 'close', '']);
  expect(h.errors).toEqual([]);
});

test('a failed position breaks proofs for that occurrence across points and pages only', () => {
  const h = mount(`
    let bad=false;
    const q=view([1,2]).map(x=>{if(bad&&x===1)throw "broken";return x});
    @memo const head=[q[0]];
    @memo const tail=[q[1]];
    @memo const all=q.snapshot();
    const a=head,b=tail,c=all;
    bad=true;
    try{q.take(1).at(-1)}catch(e){out.push(e)}
    bad=false;
    out.push(a===head,b===tail,c===all);
    const d=head,e=all;
    bad=true;bad=false;out.push(d===head,e===all);
  `);
  expect(h.sample()).toEqual(['broken', false, true, false, true, true]);
});

test('a cycle introduced during validation cannot be hidden by a callback catch', () => {
  const h = mount(`
    let linked=false;
    function predicate(){if(linked)try{return !!rows}catch(e){return true}return true}
    function project(x){if(linked)try{return items.length}catch(e){return x}return x}
    const q=view([1,2]).filter(predicate),m=view([1,2]).map(project);
    @memo const rows=q.snapshot();
    @memo const items=m.snapshot();
    function read(){
      for(const f of [()=>rows,()=>items]){
        try{out.push(f())}catch(e){out.push(isCycle(e))}
      }
    }
    read();linked=true;read();linked=false;read();
  `);
  expect(h.sample()).toEqual([[1, 2], [1, 2], true, true, [1, 2], [1, 2]]);
});

import { expect, test } from 'vitest';
import { mount } from './driver.mts';
import { CreateDataPropertyOrThrow, EnsureCompletion, ManagedRealm, prepareDisplay, setSurroundingAgent, ThreadCluster, Value, X } from '#self';

test('foreign exposure revokes the owner cache, staged result and queued history before a worker can write', () => {
  const h = mount(`const row={amount:1};globalThis.row=row;@memo const value=row.amount;
    globalThis.project=r=>r.amount;globalThis.get=()=>value;
    globalThis.log=Changes.open(row);
    Changes.observe(row,g=>out.push([g.kind,g.reason,Object.hasOwn(g,"edits")]));
    globalThis.start=()=>{function work(){row.amount=9;try{log.next()}catch(e){row.denied=e.name}}
      work.callThread()};
    globalThis.again=()=>Changes.open(row);`);
  const cluster = new ThreadCluster(h.agent);
  h.agent.hostDefinedOptions.threadCluster = cluster;
  expect(h.sample('get()')).toBe(1);
  const pop = h.realm.pushTopContext();
  const stage = prepareDisplay(h.evaluate('project').Value as Value, h.evaluate('row').Value as Value);
  pop?.();
  expect(stage.current()).toBe(true);
  h.command('row.other=3;start();try{get()}catch(e){out.push(e.name)}');
  expect(stage.current()).toBe(false);
  expect(h.sample('[log.next(),log.next().kind,row.amount]')).toEqual([{ kind: 'gap', reason: 'authority' }, 'closed', 1]);
  cluster.runUntilIdle();
  setSurroundingAgent(h.agent);
  h.command('try{again()}catch(e){out.push(e.name)}');
  expect(h.sample('[out,row.amount,row.denied]')).toEqual([['TypeError', ['gap', 'authority', false], 'TypeError'], 9, 'TypeError']);
  stage.release();
  expect(h.errors).toEqual([]);
});

test('a cancelled owner holds its pin and lock across suspended cleanup, then repairs before granting the waiter', () => {
  const h = mount(`const rows:[].<uint8>=[1,2];const lock=new Lock(),c=new AbortController();
    const gate=new Promise(()=>{}),cleanup=new Promise(r=>{globalThis.done=r});
    globalThis.rows=rows;globalThis.c=c;
    async function worker(){
      const release=await lock.asyncHold();
      try {for(let ref p of rows){p=3;try{await gate}finally{out.push("repair");await cleanup;p=7}}}
      finally {out.push("release");release()}
    }
    globalThis.start=()=>worker.callThread({signal:c.signal}).catch(()=>out.push("abort"));
    globalThis.waiter=async()=>{const release=await lock.asyncHold();out.push("seen "+rows[0]);release()};
    globalThis.j=Changes.open(rows);`);
  const cluster = new ThreadCluster(h.agent);
  h.agent.hostDefinedOptions.threadCluster = cluster;
  h.command('start()');
  for (let i = 0; i < 3; ++i) expect(cluster.runOneThreadJob()).toBe(true);
  h.command('waiter();c.abort()');
  cluster.runUntilIdle();
  h.command('try{rows.pop()}catch(e){out.push(e.name)}');
  expect(h.sample('[out,j.next().kind,rows[0]]')).toEqual([['repair', 'TypeError'], 'gap', 3]);
  h.command('done()');
  cluster.runUntilIdle();
  expect(h.sample('out.slice(0,3)')).toEqual(['repair', 'TypeError', 'release']);
  expect(h.sample('out.slice(3).sort()')).toEqual(['abort', 'seen 7']);
  expect(h.sample('rows.push(9)')).toBe(3);
});

test('a foreign caller on the same agent cannot inspect a baseline, consume, close or attach via borrowed methods', () => {
  const h = mount(`const row={n:1};globalThis.reader=Changes.open(row);
    globalThis.stop=Changes.observe(row,g=>out.push(g.revision));globalThis.open=Changes.open;
    globalThis.indirect=Reflect.apply;row.n=2;`);
  const other = new ManagedRealm();
  for (const name of ['reader', 'stop', 'open', 'indirect']) {
    X(CreateDataPropertyOrThrow(other.GlobalObject, Value(name), h.evaluate(name).Value as Value));
  }
  const result = EnsureCompletion(other.evaluateScriptSkipDebugger(`
    function check(f){try{f();return "allowed"}catch(e){return e.name}}
    [()=>reader.baseline,()=>stop.baseline,()=>reader.next(),()=>indirect(reader.next,null,[]),
      ()=>reader.close(),()=>stop(),()=>open({})].map(check).join(",");`));
  expect(result.Type).toBe('normal');
  expect((result.Value as { stringValue(): string }).stringValue()).toBe(Array(7).fill('TypeError').join(','));
  h.drain();
  expect(h.sample('[reader.baseline.revision,reader.next().revision,out]')).toEqual([0, 1, [1]]);
  h.command('reader.close();stop()');
});

test('one agent stages all realms before delivery, in request order, and reports errors last', () => {
  const h = mount(`
    globalThis.addA=label=>effect(()=>0,()=>{
      out.push(label);
      if(label==="A1")throw "first";
    });`);
  h.drain();
  const other = new ManagedRealm();
  X(CreateDataPropertyOrThrow(other.GlobalObject, Value('out'), h.evaluate('out').Value as Value));
  h.load(`import {effect,view} from "std:reactivity";
    const q=view([1]).map(x=>({x}));
    globalThis.addB=()=>effect.scoped(()=>q[0],(v,r)=>{
      out.push(Object.getPrototypeOf(r)===Object.prototype&&v.x===1?"B":"wrong");
      throw "second";
    });`, {}, 'other', other);
  h.drain();
  h.command('addA("A1")');
  expect(EnsureCompletion(other.evaluateScriptSkipDebugger('addB()')).Type).toBe('normal');
  h.command('addA("A2")');
  expect(h.step()).toBe(true);
  expect(h.sample()).toEqual(['A1', 'B', 'A2']);
  expect(h.errors.map((e) => (e as { stringValue(): string }).stringValue())).toEqual(['first', 'second']);
  expect(h.step()).toBe(false);
});

import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';
import { mount, TestHost } from './driver.mts';

test('a participating helper follows closure state, an opaque owner publishes just a Boolean', () => {
  const h = new TestHost().load(`import { memo } from "std:reactivity";
    import { read, step } from "helper";
    import { decrement, ready } from "status";
    globalThis.out=[];
    @memo const direct={v:read()};
    @memo const light={on:ready};
    const initial=light;const first=direct;
    step();decrement();out.push(initial===light,light.on,direct===first,direct.v);
    step();decrement();out.push(initial===light,light.on,direct.v);`, {
    helper: `let n=2;export function read(){return n;}export function step(){n--;}`,
    status: `let count=2;export let ready=true;
      export function decrement(){count--;if(count===0)ready=false;}`,
  });
  expect(h.sample()).toEqual([true, true, false, 1, false, false, 0]);
});

test('private access grants no capability to reflection, eval, an illegal receiver or byte aliases', () => {
  const h = mount(`class Vault {
      #secret=41;
      read(){return this.#secret;}
      edit(){this.#secret++;}
    }
    const real=new Vault();const old=real.read;const fake=Object.create(Vault.prototype);
    const keys=Reflect.ownKeys(real);
    @memo const publicRead=old.call(real);
    @memo const forged=old.call(fake);
    out.push(eval("real.read()"));
    @memo const pass=eval(17);out.push(pass);
    @memo const viaEval=eval("real.read()");
    @memo const badName=eval("real.#secret");
    @memo const badReceiver=eval("old.call(fake)");
    @memo const badWrite=eval("real.edit()");
    out.push(viaEval);
    const data:[2].<uint8>=[3,5];const a:any=data;
    @memo const raw=a.buffer;
    out.push(publicRead,keys.length,Reflect.has(real,"#secret"));
    function inspect(){try{return forged;}catch(e){return e;}}
    const fail=inspect();real.edit();
    out.push(fail.name,fail===inspect(),publicRead,Reflect.ownKeys(real).length);
    out.push(viaEval);
    for(const f of [()=>badName,()=>badReceiver,()=>badWrite,()=>raw]){try{f();out.push("escaped");}catch(e){out.push(e.name);}}
    function withCallback(fn){return fn(fake);}
    @memo const cb=withCallback(v=>old.call(v));
    try{cb;}catch(e){out.push(e.name);}out.push(real.read());`);
  expect(h.sample()).toEqual([41, 17, 41, 41, 0, false, 'TypeError', true, 42, 0, 42,
    'SyntaxError', 'TypeError', 'TypeError', 'TypeError', 'TypeError', 42]);
});

test('a memo cannot obtain a private name from an imported class', async () => {
  const result = await observeModuleGraph({
    main: 'import { memo } from "std:reactivity"; import { vault } from "v"; @memo const n=vault.#hidden; n;',
    v: 'class Vault { #hidden=41; } export const vault=new Vault();',
  });
  expect(result.status).toBe('rejected');
  expect(result.bodyEntries).not.toContain('main');
});

test('a private brand can be added by its class outside collection, never by a selector', () => {
  const h = mount(`class ReturnObject {constructor(o){return o;}}
    class Tag extends ReturnObject {
      #v=17;
      static has(o){return #v in o;}
      static value(o){return o.#v;}
    }
    const o={};
    @memo const branded=Tag.has(o);
    @memo const read=Tag.value(o);
    @memo const attempted=new Tag(o);
    function sample(f){try{return f();}catch(e){return e.name;}}
    out.push(branded,sample(()=>read),sample(()=>attempted),Tag.has(o));
    new Tag(o);out.push(branded,sample(()=>read));`);
  expect(h.sample()).toEqual([false, 'TypeError', 'TypeError', false, true, 17]);
});

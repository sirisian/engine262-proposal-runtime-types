import { expect, test } from 'vitest';
import { evaluated } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

// #sec-typed-classes, #sec-resolveoverload. Symbolic class annotations
// cannot be compared to an argument by source node or by its spelling.
for (const tail of ['uint64', 'uint64|string', 'uint64|Item']) {
  test(`deferred nominal admission and exact ${tail} input use this activation`, () => {
    expect(evaluated(`
      function make(){
        class Item{}
        abstract class Api{m(item:Item,n:${tail}):string;}
        class Impl extends Api{m(value:Item):string{return String(arguments[1]);}}
        function run(a:Api,x:any){return a.m(n:9007199254740993,item:x);}
        const obj=new Impl();return {item:new Item(),call:x=>run(obj,x)};
      }
      const a=make(),b=make();let out=a.call(a.item)+"/"+b.call(b.item);
      try{out+="/"+a.call(b.item);}catch(e){out+="/"+e.name;}
      out+"/"+a.call(a.item);`)).toBe('9007199254740993/9007199254740993/TypeError/9007199254740993');
  });
}

test('a runtime class in a union uses the declaring module, including through a re-export', async () => {
  expect(await observeModuleGraph({
    api: 'export class Item{} export abstract class Api{m(item:Item|uint64,n:uint8):string;}',
    bridge: 'export {Api,Item} from "api";',
    main: `import {Api,Item as Token} from "bridge";
      class Item{} class Impl extends Api{m(value:Token|uint64):string{return "ok";}}
      function run(a:Api,x:any){return a.m(x,2);}
      const obj=new Impl();if(run(obj,new Token())!=="ok")throw Error("incorrect identity");
      let caught=false;try{run(obj,new Item());}catch(e){caught=e instanceof TypeError;}
      if(!caught)throw Error("shadow admitted");`,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['api', 'bridge', 'main'] });
});

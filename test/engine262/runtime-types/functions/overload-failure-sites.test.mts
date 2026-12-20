import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const byte = 'function f(tag:string,v:uint8):string{return "byte";}';
const word = 'function f(tag:string,v:uint16):string{return "word";}';
const other = 'function f(tag:boolean,v:uint16):string{return "word";}';
const same = byte + word;
const reverse = (s: string) => s.replace(/(tag:\w+),(v:\w+)/g, '$2,$1');

function refusal(source: string, site: string, args: string[], checked = false) {
  const start = source.lastIndexOf(site);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(observeScript(source)).toMatchObject({
    bodyEntered: false, errorClass: 'StaticTypeError',
    diagnostic: {
      rule: 'rt-call-argument', code: 'RT_CALL_ARGUMENT', phase: 'static', checked, applicability: 'always',
      unit: { nodeType: 'Script' }, related: [{ role: 'declaration', nodeType: 'FunctionDeclaration', start: 0 }],
      location: { start, end: start + site.length }, arguments: args,
    },
  });
}

test.each([
  [same, 'f("ok",70000)'],
  [word + byte, 'f("ok",70000)'],
  [reverse(same), 'f(70000,"ok")'],
  [same, 'f(v:70000,tag:"ok")'],
  [byte + reverse(word), 'f(tag:"ok",v:70000)'],
  [same, 'f(v:70000,tag:"ok",v:70000)'],
  [same, 'f(v:1,tag:"ok",v:70000)'],
])('locate only the surviving shared conflict in %s %s', (group, call) => {
  refusal(group + call + ';', '70000', ['"70000"'], call.includes(':'));
});

test('a typed conversion keeps its own source type and the declaration of the callee', () => {
  refusal(same + 'f("ok",uint32(1));', 'uint32(1)', ['"uint.<32>"']);
  refusal('function f(v:uint8){}function f(v:string){}f(uint32(2));', 'uint32(2)', ['"uint.<32>"']);
});

test('the primary site stays inside the Module that owns the call', async () => {
  const main = same + 'f("ok",70000);';
  const start = main.lastIndexOf('70000');
  expect(await observeModuleGraph({ main })).toMatchObject({
    bodyEntries: [], status: 'rejected', diagnostic: {
      code: 'RT_CALL_ARGUMENT', phase: 'static', unit: { nodeType: 'Module' }, checked: false,
      location: { start, end: start + 5 }, related: [{ role: 'declaration', nodeType: 'FunctionDeclaration' }],
    },
  });
});

test.each([
  [byte + other, 'f("ok",300)'],
  [other + byte, 'f("ok",300)'],
  [reverse(byte + other), 'f(300,"ok")'],
  [byte + other, 'f("ok",70000)'],
  [same, 'f(false,70000)'],
  [same, 'f()'],
  [same, 'f("ok")'],
  [same, 'f("ok",1,2)'],
  [same, 'f(w:70000,tag:"ok")'],
  [same.replaceAll('v:', 'ref v:'), 'f("ok",70000)'],
  [same.replaceAll('):string', '=0):string'), 'f("ok",70000)'],
  [byte.replace('f(tag:string', 'f<T:type>(tag:T') + word, 'f("ok",70000)'],
  [same + 'let x:any="s";', 'f(x,70000)'],
  [same + 'let result:boolean=', 'f("ok",300)'],
  [same + 'let result:boolean=', 'f("ok",70000)'],
])('report the whole rejected call without inventing an argument in %s %s', (group, call) => {
  refusal(group + call + ';', call, [], call.includes(':') || group.includes('let '));
});

test('a successful call or dynamic spread retains its original behavior', () => {
  expect(evaluated(same + 'f("ok",300);')).toBe('word');
  expect(evaluated(byte + other + 'f(true,300);')).toBe('word');
  expect(evaluated(same + 'f(v:70000,tag:"ok",v:1);')).toBe('word');
  expect(observeScript(same + 'f(...["ok",70000]);')).toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
});

import { expect, test } from 'vitest';
import { fixture, mount, TestHost } from './driver.mts';

test('all nine studio displays follow both aliases, detach print and avoid painting a reversed preview', () => {
  const h = new TestHost();
  h.command(`globalThis.out=[];globalThis.host={paintPhone:v=>out.push("phone "+v),paintPrint:v=>out.push("print "+v)};`);
  h.load(fixture('studio-core.rt.js.txt') + `
    globalThis.ui={shared,project,paper,inks:()=>[phoneInk,printInk],
      preview(){Changes.group(()=>{shared.accent="Plum";if(phoneInk!=="Plum")throw 1;
        Changes.group(()=>{shared.accent="Sea";});});},
      close(){stopPhone();stopPrint();}};`);
  const cases = JSON.parse(fixture('cases.json')).cases;
  const steps = cases.find((c: { id: string }) => c.id === 'studio').steps;
  const actions = ['', 'ui.shared.accent=undefined', 'ui.project.brand="Ochre"', 'delete ui.shared.accent',
    'ui.project.print=ui.paper', 'ui.shared.accent="Sea"', 'ui.preview()', 'delete ui.shared.accent', 'delete ui.paper.accent'];
  for (const [n, action] of actions.entries()) {
    if (action) h.command(action);
    h.drain();
    expect(h.sample('ui.inks()'), action).toEqual(steps[n].expected.slice(0, 2));
    expect(h.sample('out.length')).toBe([2, 4, 4, 6, 7, 8, 8, 9, 10][n]);
  }
  h.command('ui.close();ui.project.brand="Rose"');
  h.drain();
  expect(h.sample('out.length')).toBe(10);
  expect(h.sample('ui.inks()')).toEqual(['Rose', 'Rose']);
  expect(h.errors).toEqual([]);
});

test('save the attach, change and remove trace, including the invisible intermediate branch', () => {
  const h = mount(`const p={};const child={color:"red"};
    @memo const ink=p.child?.color??"Sea";
    effect(()=>ink,v=>out.push(v));globalThis.events=[];
    globalThis.edit=()=>Changes.group(()=>{
      p.child=child;events.push(["set","child",ink]);
      p.child.color="blue";events.push(["set","color",ink]);
      delete p.child;events.push(["unset","child",ink]);});
    globalThis.old=child;`);
  h.drain();
  h.command('edit()');
  h.drain();
  h.command('old.color="green"');
  h.drain();
  expect(h.sample('events')).toEqual([['set', 'child', 'red'], ['set', 'color', 'blue'], ['unset', 'child', 'Sea']]);
  expect(h.sample()).toEqual(['Sea']);
});

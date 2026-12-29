import { fixture, TestHost } from './driver.mts';

export function panel(source: string, body: string, setup = '', jsx = true) {
  const h = new TestHost();
  h.command(fixture('layout.js.txt'));
  h.command('globalThis.out=[]; globalThis.host={};' + setup);
  const src = source ? fixture(source + '.rt.js.txt') : '';
  // Keep the app's actual imports in the unit containing the decorator.
  const imports = 'import { effect as renderEffect, view as renderView, Changes as renderChanges } from "std:reactivity";\n';
  const preprocessor = !source && jsx ? 'import jsx from "./jsx.js" with { preprocessor: "true" };\n' : '';
  h.load(imports + preprocessor + src + '\nconst mountUI=(factory,paint,report)=>mountPanel(factory,renderEffect,renderView,paint,report);\n' + body,
    { './jsx.js': fixture('macro.js.txt') });
  h.drain();
  return h;
}

export function steps(id: string) {
  type Case = { id: string; steps: { commands: string[]; expected: unknown[] }[] };
  const { cases } = JSON.parse(fixture('cases.json')) as { cases: Case[] };
  return cases.find((c) => c.id === id)!.steps;
}

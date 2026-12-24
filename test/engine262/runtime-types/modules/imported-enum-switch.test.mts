import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * Spec: #sec-enums, #sec-divergence. A `case` label names an enumerator by the enum's declaration, so an enum imported
 * by name, under another name, or through a namespace is switched over as one declared in the same source is. The type
 * of an imported enum is not known until its module is evaluated, so nothing is reported about such a `switch` before.
 */

const producer = 'enum Color { Red, Green } export { Color }; export function pick(): Color { return Color.Green; }';
const relay = 'export { Color as Hue } from "producer";';
const check = (call: string, wanted: string) => `if (String(${call}) !== "${wanted}") throw Error("value");`;
const graph = (main: string) => observeModuleGraph({ producer, relay, main });

const forms = [
  ['by name', 'import { Color } from "producer";', 'Color'],
  ['under another name', 'import { Color as Hue } from "producer";', 'Hue'],
  ['through a namespace', 'import * as ns from "producer";', 'ns.Color'],
  ['re-exported', 'import { Hue } from "relay";', 'Hue'],
] as const;

for (const [label, imports, E] of forms) {
  test(`an enum imported ${label} is covered by its labels`, async () => {
    expect(await graph(`${imports} function f(c: ${E}): uint8 { switch (c) { case ${E}.Red: return 1; case ${E}.Green: return 2; } } ${check(`f(${E}.Green)`, '2')}`))
      .toMatchObject({ status: 'fulfilled' });
  });

  test(`an enum imported ${label} refuses a missing or a foreign label`, async () => {
    for (const [clauses, rule] of [
      [`case ${E}.Red: break;`, 'rt-enum-case'],
      [`case ${E}.Red: break; case 1: break; default:`, 'rt-enum-case'],
      [`case ${E}.Red: break; case ${E}.Gren: break; default:`, 'rt-undeclared-member'],
    ]) {
      const result = await graph(`${imports} function f(c: ${E}): void { switch (c) { ${clauses} } }`);
      expect(result).toMatchObject({ status: 'rejected', diagnostic: { rule } });
      expect(result.bodyEntries).not.toContain('main');
    }
  });
}

for (const [label, source] of [
  ['an inferred result', `function f(c: Color) { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } } const n: number = f(Color.Red); ${check('n', '1')}`],
  ['a result inferred for a local caller', `function f(c: Color) { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } } function g(c: Color): number { return f(c); } ${check('g(Color.Green)', '2')}`],
  ['a do expression', `function f(c: Color): uint8 { return do { switch (c) { case Color.Red: 1; break; case Color.Green: 2; break; } }; } ${check('f(Color.Green)', '2')}`],
  ['the result of an imported function', `import { pick } from "producer"; function f(): uint8 { switch (pick()) { case Color.Red: return 1; case Color.Green: return 2; } } ${check('f()', '2')}`],
  ['a contextually typed parameter', `const f: (c: Color) => uint8 = (c) => { switch (c) { case Color.Red: return 1; case Color.Green: return 2; } }; ${check('f(Color.Red)', '1')}`],
  ['a local enum of the same name', `function f(): uint8 { enum Color { Up, Down } const c: Color = Color.Down; switch (c) { case Color.Up: return 1; case Color.Down: return 2; } } ${check('f()', '2')}`],
] as const) {
  test(`an exhaustive switch over an imported enum ends its body: ${label}`, async () => {
    expect(await graph(`import { Color } from "producer"; ${source}`)).toMatchObject({ status: 'fulfilled' });
  });
}

test('a switch over an imported enum that can be left still needs a return after it', async () => {
  for (const [parameter, clauses] of [
    ['c: Color', 'case Color.Red: break; case Color.Green: return 2;'],
    ['c', 'case Color.Red: return 1; case Color.Green: return 2;'],
  ]) {
    const result = await graph(`import { Color } from "producer"; function f(${parameter}): uint8 { switch (c) { ${clauses} } }`);
    expect(result).toMatchObject({ status: 'rejected', errorClass: 'SyntaxError' });
    expect(result.bodyEntries).not.toContain('main');
  }
});

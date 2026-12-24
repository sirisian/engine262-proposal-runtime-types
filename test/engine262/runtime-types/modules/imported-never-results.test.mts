import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * Spec: #sec-divergence. A call whose established result is `never` has no path after it. Where the callee is imported
 * its type is known once the module is linked, or once the module it comes from is evaluated, so a body that ends with
 * such a call is not judged before then.
 */

const producer = `export function stop(): never { throw 0; } export const fail = (): never => { throw 0; }; export function plain(): uint8 { return 1; }
  export class Log { a: uint8 = 1; fatal(): never { throw 0; } note(): void {} static die(): never { throw 0; } } export let unknown: any = 1;`;
const graph = (main: string) => observeModuleGraph({ producer, main });
const called = 'if (f(true) !== 1) throw Error("value");';

test.each([
  ['a function', 'import { stop } from "producer"; function f(c: boolean): uint8 { if (c) return 1; stop(); }'],
  ['an arrow function in a const', 'import { fail } from "producer"; function f(c: boolean): uint8 { if (c) return 1; fail(); }'],
  ['a member of a namespace', 'import * as ns from "producer"; function f(c: boolean): uint8 { if (c) return 1; ns.stop(); }'],
  ['an operand of a larger expression', 'import { fail } from "producer"; function f(c: boolean): uint8 { if (c) return 1; const pair = [1, fail()]; }'],
  ['a static method', 'import { Log } from "producer"; function f(c: boolean): uint8 { if (c) return 1; Log.die(); }'],
  ['a method of a local', 'import { Log } from "producer"; function f(c: boolean): uint8 { const log = new Log(); if (c) return 1; log.fatal(); }'],
  ['a method of an annotated local', 'import { Log } from "producer"; function f(c: boolean): uint8 { const log: Log = new Log(); if (c) return 1; log.fatal(); }'],
])('a call that never returns ends a body: %s', async (_, source) => {
  expect(await graph(`${source} ${called}`), source).toMatchObject({ status: 'fulfilled' });
});

test.each([
  ['a method of a parameter', 'import { Log } from "producer"; function f(log: Log, c: boolean): uint8 { if (c) return 1; log.fatal(); } if (f(new Log(), true) !== 1) throw 1;'],
  ['an inherited method', 'import { Log } from "producer"; class Own extends Log { f(c: boolean): uint8 { if (c) return 1; this.fatal(); } } if (new Own().f(true) !== 1) throw 1;'],
  ['an inherited method, through super', 'import { Log } from "producer"; class Own extends Log { f(c: boolean): uint8 { if (c) return 1; super.fatal(); } } if (new Own().f(true) !== 1) throw 1;'],
])('a call that never returns ends a body: %s', async (_, source) => {
  expect(await graph(source), source).toMatchObject({ status: 'fulfilled' });
});

test.each([
  ['a function that returns', 'import { plain } from "producer"; function f(c: boolean): uint8 { if (c) return 1; plain(); }'],
  ['a value without a type', 'import { unknown } from "producer"; function f(c: boolean): uint8 { if (c) return 1; unknown(); }'],
  ['a method that returns', 'import { Log } from "producer"; function f(log: Log, c: boolean): uint8 { if (c) return 1; log.note(); }'],
  ['an inherited method that returns', 'import { Log } from "producer"; class Own extends Log { f(c: boolean): uint8 { if (c) return 1; this.note(); } }'],
])('a body that ends with another call still needs a return: %s', async (_, source) => {
  const result = await graph(source);
  expect(result, source).toMatchObject({ status: 'rejected', errorClass: 'SyntaxError' });
  expect(result.bodyEntries, source).not.toContain('main');
});

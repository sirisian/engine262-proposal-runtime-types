import { expect, test } from 'vitest';
import { observeModuleSequence } from '../module-observer.mts';

const base = 'export sealed class Base {} export class Open extends Base {} export sealed class Closed extends Base {}';
const early = { status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-sealed-heritage' } };
const fulfilled = { status: 'fulfilled' };

test('known foreign sealed heritage rejects the importer before its body', async () => {
  const mid = 'export {Base as Root} from "base";';
  for (const main of [
    'import {Root as Parent} from "mid"; class D extends Parent {}',
    'import * as ns from "mid"; const D = class extends ns.Root {};',
    'import {Base} from "base"; const Alias = Base; function unused() { return class extends Alias {}; }',
    'import {Closed} from "base"; class D extends Closed {}',
  ]) {
    expect(await observeModuleSequence({ base, mid, main }, ['base', 'main'])).toMatchObject([fulfilled, early]);
  }
});

test('an open child can be extended abroad and subclass factories retain their lexical module', async () => {
  const source = base + ' export function inside() { return class extends Base {}; }';
  const main = 'import {Open, inside} from "base"; class Local extends Open {} class AlsoLocal extends inside() {} new Local(); new AlsoLocal();';
  expect(await observeModuleSequence({ base: source, main }, ['base', 'main'])).toMatchObject([fulfilled, fulfilled]);
});

test('a computed foreign superclass fails at class definition after evaluating the operand once', async () => {
  const select = 'import {Base, Open} from "base"; let calls=0; let bodies=0; function pick(x:any):any {calls++;return x;}';
  const main = select + 'try {class D extends pick(Base) {static {bodies++;}}} catch (e) {if (!(e instanceof TypeError)) throw e;}'
    + 'class E extends pick(Open) {static {bodies++;}} if (calls !== 2 || bodies !== 1) throw new Error("wrong effects");';
  expect(await observeModuleSequence({ base, main }, ['base', 'main'])).toMatchObject([fulfilled, fulfilled]);
  const foreign = select + 'class D extends pick(Base) {}';
  expect(await observeModuleSequence({ base, foreign }, ['base', 'foreign']))
    .toMatchObject([fulfilled, { status: 'rejected', bodyEntries: ['foreign'], errorClass: 'TypeError' }]);
});

test('a sealed generic and its specializations keep their defining module', async () => {
  const source = 'export sealed class Base<T:type=string> {} export class Child<T:type> extends Base.<T> {}';
  const foreign = 'import {Base} from "base"; class D extends Base.<uint8> {}';
  const erased = 'import {Base} from "base"; function pick(x:any):any{return x;} class D extends pick(Base.<uint8>) {}';
  const local = 'import {Child} from "base"; const C=Child.<uint8>; new C();';
  expect(await observeModuleSequence({ base: source, foreign, erased, local }, ['base', 'foreign', 'erased', 'local']))
    .toMatchObject([fulfilled, early, { status: 'rejected', bodyEntries: ['erased'], errorClass: 'TypeError' }, fulfilled]);
});

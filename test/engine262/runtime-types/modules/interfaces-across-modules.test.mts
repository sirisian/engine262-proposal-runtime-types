import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * #sec-interface-declaration-identity: what a module that has run exports holds the
 * evaluated interface, and a module that imports it is judged by its declaration.
 * They are one interface, in a bound, in an argument and in a member.
 */
const model = `export interface Entity { id: uint32; } export interface Named { name: string; }
  export interface Deep extends Entity { d: uint8; } export interface Box<T: type> { v: T; }
  export class User implements Entity, Named { id: uint32 = 1; name: string = ''; } export class Admin extends User { a: uint8 = 1; }
  export class D implements Deep { id: uint32 = 1; d: uint8 = 2; } export class IntBox implements Box.<uint8> { v: uint8 = 1; }
  export const users: [].<Entity> = [new User()]; export const byName: Map.<string, Entity> = new Map(); export function make(): Entity { return new User(); }
  export class Repo<T: type extends Entity> { items: [].<T> = []; } export const repo: Repo.<User> = new Repo.<User>(); export const all: Repo.<Entity> = new Repo.<Entity>();
  export type Pack = { e: Entity, n: uint8 }; export const pack: Pack = { e: new User(), n: 1 }; export function packed(): Pack { return { e: new User(), n: 2 }; }
  export type Show = (e: Entity) => string; export const pair: [Entity, uint8] = [new User(), 1];`;
const S = 'class S<T: type extends Entity> { } ';
const uses: [string, string][] = [
  ['a bound', `${S}function f(s: S.<User>, a: S.<Admin>, d: S.<D>, e: S.<Entity>, i: S.<Deep>): void { }`],
  ['a generic bound', 'class S<T: type extends Box.<uint8>> { } function f(s: S.<IntBox>): void { }'],
  ['an inferred argument', 'function g<T: type extends Entity>(x: T): T { return x; } const u: User = g(new User()); g(new Admin()); g(new D()); g(make());'],
  ['a class of its own', `class Own implements Entity { id: uint32 = 3; } const e: Entity = new Own(); ${S}function f(s: S.<Own>): void { }`],
  ['an interface of its own', `interface Own extends Entity { o: uint8; } class C implements Own { id: uint32 = 1; o: uint8 = 1; } const e: Entity = new C(); ${S}function f(s: S.<C>): void { }`],
  ['a generic class', 'const r: Repo.<User> = repo; function f(r: Repo.<User>, s: Repo.<Entity>): number { return r.items.length; } f(repo, all); const n: Repo.<Entity> = new Repo.<Entity>(); n.items = users;'],
  ['a container', 'const xs: [].<Entity> = users; function f(xs: [].<Entity>, m: Map.<string, Entity>): number { return xs.length; } f(users, byName); byName.set("b", new Admin());'],
  ['an object type', 'const p: Pack = pack; function f(p: Pack): uint32 { return p.e.id; } f(pack); f(packed()); const q: { e: Entity, n: uint8 } = pack;'],
  ['a member of a class', 'class H { e: Entity = make(); all: [].<Entity> = users; } const h = new H(); h.e = new User(); h.all = [make()]; const s: { e: Entity } = h;'],
  ['a tuple and a function', 'const t: [Entity, uint8] = pair; const show: Show = (e) => String(e.id); function f(t: [Entity, uint8], h: Show): string { return h(t[0]); } f(pair, show);'],
];
const names = 'Entity, Named, Deep, Box, User, Admin, D, IntBox, users, byName, make, Repo, repo, all, Pack, pack, packed, Show, pair';
test.each(uses)('an imported interface in %s', async (_, use) => {
  for (const beside of ['', ' type X = Entity | Named;', ' type X = Entity & Named;', ' function none(e: Entity | null): boolean { return e === null; }']) {
    const main = `import { ${names} } from "model"; ${use}${beside}`;
    expect(await observeModuleGraph({ model, main }), main).toMatchObject({ status: 'fulfilled', bodyEntries: ['model', 'main'] });
  }
});

test('and a type that does not fit it is refused', async () => {
  for (const use of [`${S}function f(s: S.<Named>): void { }`, 'function g<T: type extends Entity>(x: T): T { return x; } g("s");', 'const e: Entity = "s";',
    'class Own implements Entity { id: string = ""; }', 'const q: { e: Named, n: uint8 } = pack;']) {
    const main = `import { ${names} } from "model"; ${use} type X = Entity | Named;`;
    expect((await observeModuleGraph({ model, main })).errorClass, main).toBe('StaticTypeError');
  }
});

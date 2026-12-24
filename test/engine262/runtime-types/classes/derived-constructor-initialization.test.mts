import { describe, expect, test } from 'vitest';
import { evaluated, expectThrown, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

/**
 * Spec: #sec-derived-constructor-initialization. `this` of a derived constructor is uninitialized until `super()` is
 * called, which can happen once. The judgment follows the paths of #sec-divergence and asks at each point whether the
 * call has happened: on none of them, on some, or on all.
 */

const A = 'class A { x: uint8; constructor(x: uint8 = 1) { this.x = x; } m(): void {} } ';
const derived = (constructor: string) => `${A} class K extends A { y: any = 2; ${constructor} }`;
const refused = (source: string) => expect(observeScript(source), source)
  .toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-derived-constructor' } });

describe('a constructor with a path that fails', () => {
  test.each([
    // The end of the constructor.
    ['no call', 'constructor() {}'],
    ['a call on one branch', 'constructor(c: boolean) { if (c) super(); }'],
    ['a call on one of three branches', 'constructor(a: boolean, b: boolean) { if (a) { super(); } else if (b) { super(); } }'],
    ['a call behind &&', 'constructor(c: boolean) { c && super(); }'],
    ['a call behind ||', 'constructor(c: boolean) { c || super(); }'],
    ['a call behind ??', 'constructor(c: uint8 | null) { c ?? super(); }'],
    ['a call on one side of ?:', 'constructor(c: boolean) { c ? super() : 0; }'],
    ['a call in an optional call', 'constructor(f: any) { f?.(super()); }'],
    ['a call in a parameter default', 'constructor(n: any = super()) {}'],
    ['a call in a while loop', 'constructor(c: any) { while (c()) { super(); break; } }'],
    ['a call in a for-of loop', 'constructor(xs: [].<uint8>) { for (const x of xs) { super(); break; } }'],
    ['a call in a for loop with a test', 'constructor() { for (let i: uint8 = 0; i < 1; i++) { super(); } }'],
    ['a call in a for loop with a test and no update', 'constructor() { for (let i: uint8 = 0; i < 1; ) { super(); i++; } }'],
    ['a call a continue skips', 'constructor(c: any) { do { if (c()) continue; super(); } while (c()); }'],
    ['a call a labelled break skips', 'constructor(c: boolean) { out: { if (c) break out; super(); } }'],
    ['a switch without a default', 'constructor(n: uint8) { switch (n) { case 1: super(); break; case 2: super(); break; } }'],
    ['a switch clause that breaks', 'constructor(n: uint8) { switch (n) { case 1: break; default: super(); } }'],
    ['a catch that swallows', 'constructor() { try { super(); } catch {} }'],
    ['a match arm without it', 'constructor(n: uint8) { match (n) { when 1: super(); default: 0; }; }'],
    ['match all', 'constructor(n: uint8) { match all (n) { when 1: super(); }; }'],
    ['a do expression', 'constructor(c: boolean) { const v = do { if (c) { super(); 1; } else { 2; } }; }'],
    ['a return before it', 'constructor(c: boolean) { if (c) return; super(); }'],
    ['two conditions that exclude each other', 'constructor(c: boolean) { if (c) super(1); if (!c) super(2); }'],
    // A use of `this`.
    ['a store first', 'constructor() { this.y = 3; super(); }'],
    ['a read in the arguments', 'constructor() { super(this.y); }'],
    ['a read in a parameter default', 'constructor(n = this.y) { super(); }'],
    ['a read in the default of a parameter pattern', 'constructor({ n = this.y }: any) { super(); }'],
    ['a read after a call on one branch', 'constructor(c: boolean) { if (c) super(); this.y = 3; }'],
    ['a read in a catch', 'constructor() { try { super(); } catch (e) { this.y = 2; throw e; } }'],
    ['a read in a finally', 'constructor() { try { super(); } finally { this.y = 2; } }'],
    ['return this first', 'constructor(c: boolean) { if (c) return this; super(); }'],
    ['typeof this', 'constructor() { typeof this; super(); }'],
    ['a super member', 'constructor() { super.m(); super(); }'],
    ['a super member whose key calls it', 'constructor() { super[(super(), "m")](); }'],
    ['the head of a loop', 'constructor(xs: any) { for (this.y of xs) {} super(); }'],
    ['a computed name of an object literal', 'constructor() { const o = { [this.y]() {} }; super(); }'],
    ['a computed name of a nested class', 'constructor() { class N { [this.y]() {} } super(); }'],
    ['the heritage of a nested class', 'constructor() { class N extends this.y {} super(); }'],
    // A second call.
    ['a second call', 'constructor() { super(); super(); }'],
    ['a call in the arguments of a call', 'constructor() { super((super(1), 2)); }'],
    ['a call in a loop after a call', 'constructor(c: any) { super(); while (c()) { super(); } }'],
    ['a call after both branches made one', 'constructor(c: boolean) { if (c) { super(1); } else { super(2); } super(); }'],
    // Each constructor of an overload set.
    ['the second of two constructors', 'constructor() { super(); } constructor(y: uint8) {}'],
    ['a constructor named by a string', "'constructor'() {}"],
  ])('is refused: %s', (_, constructor) => refused(derived(constructor)));

  test.each([
    ['a class expression', `${A} const K = class extends A { y: uint8 = 1; constructor() {} };`],
    ['a value class', 'value class V { x: uint8 = 1; } value class K extends V { constructor() {} }'],
    ['an abstract class', `${A} abstract class K extends A { abstract n(): void; constructor() {} }`],
    ['a generic class', 'class G<T: type> { x: T | null = null; } class K<T: type> extends G.<T> { constructor() {} }'],
    ['an untyped class in checked code', 'class U {} class K extends U { constructor(c: boolean) {} }'],
    ['an untyped class that returns an object on one path', 'class U {} class K extends U { constructor(c: boolean) { if (c) return {}; } }'],
    ['a clause of an enum without it', `${A} enum E { P, Q } class K extends A { constructor(e: E) { switch (e) { case E.P: super(); break; case E.Q: break; } } }`],
    ['a sealed hierarchy with a clause without it', `${A} sealed abstract class S {} class P extends S {} class Q extends S {} class K extends A { constructor(s: S) { switch (s) { case P: super(); break; case Q: break; } } }`],
  ])('is refused: %s', (_, source) => refused(source));

  test('says what is wrong and where', () => {
    expectThrown(derived('constructor() {}'), 'the constructor of "K" ends without calling `super()`, so `this` is never initialized');
    expectThrown(derived('constructor(c: boolean) { if (c) super(); }'), 'the constructor of "K" can end without calling `super()`; call it on every path');
    expectThrown(derived('constructor(c: boolean) { if (c) return; super(); }'), 'the constructor of "K" returns here without having called `super()`');
    expectThrown(derived('constructor() { this.y = 3; super(); }'), 'the constructor of "K" uses `this` here before it calls `super()`, which initializes it');
    expectThrown(derived('constructor(c: boolean) { if (c) super(); this.y = 3; }'), 'the constructor of "K" can use `this` here before it calls `super()`, which initializes it');
    expectThrown(derived('constructor() { super(); super(); }'), 'the constructor of "K" has already called `super()` here, and `this` can be initialized only once');
    const use = 'constructor() { this.y = 3; super(); }';
    const source = derived(use);
    expect(observeScript(source).diagnostic?.location?.start).toBe(source.indexOf('this.y = 3'));
  });
});

describe('a constructor that works on every path it takes', () => {
  const E = 'enum E { P, Q } ';
  test.each([
    ['the call first', derived('constructor() { super(); this.y = 3; }'), 'new K().y', '3'],
    ['if and else', derived('constructor(c: boolean) { if (c) { super(1); } else { super(2); } }'), 'new K(false).x', '2'],
    ['both sides of ?:', derived('constructor(c: boolean) { c ? super(1) : super(2); }'), 'new K(false).x', '2'],
    ['a switch with a default', derived('constructor(n: uint8) { switch (n) { case 1: super(1); break; case 2: case 3: super(3); break; default: super(9); } }'), 'new K(2).x', '3'],
    ['a switch over every enumerator', `${E} ${derived('constructor(e: E) { switch (e) { case E.P: super(1); break; case E.Q: super(2); break; } }')}`, 'new K(E.Q).x', '2'],
    ['a match', derived('constructor(n: uint8) { match (n) { when 1: super(1); default: { super(2); this.y = 5; } }; }'), 'new K(4).y', '5'],
    ['a match arm that throws', derived('constructor(n: uint8) { match (n) { when 1: super(7); default: throw 0; }; }'), 'new K(1).x', '7'],
    ['a do expression', derived('constructor(c: boolean) { const v = do { if (c) { super(1); 5; } else { super(2); 6; } }; this.y = v; }'), 'new K(false).y', '6'],
    ['a second try in a catch', 'class A { x: uint8; constructor(x: uint8) { if (x == 1) throw 0; this.x = x; } } class K extends A { constructor() { try { super(1); } catch { super(2); } } }', 'new K().x', '2'],
    ['a catch that throws', derived('constructor() { try { super(); } catch (e) { throw new Error("no"); } this.y = 4; }'), 'new K().y', '4'],
    ['a finally', derived('constructor() { let n: uint8 = 0; try { super(); } finally { n = 5; } this.y = n; }'), 'new K().y', '5'],
    ['a finally that makes the call on every way out', derived('constructor(c: boolean) { try { if (c) return; } finally { super(8); } }'), 'new K(true).x', '8'],
    ['a break through a finally that makes the call', derived('constructor() { for (;;) { try { break; } finally { super(8); } } }'), 'new K().x', '8'],
    ['a throw on the other branch', derived('constructor(c: boolean) { if (!c) throw new Error("no"); super(6); }'), 'new K(true).x', '6'],
    ['a call that never returns on the other branch', `const fail = (): never => { throw 0; }; ${derived('constructor(c: boolean) { if (c) { super(6); } else { fail(); } }')}`, 'new K(true).x', '6'],
    ['an endless loop it leaves after the call', derived('constructor() { for (let i: uint8 = 0; ; i++) { if (i > 2) { super(i); break; } } }'), 'new K().x', '3'],
    ['a do loop', derived('constructor() { do { super(6); } while (false); }'), 'new K().x', '6'],
    ['a comma', derived('constructor() { super(), this.y = 8; }'), 'new K().y', '8'],
    ['a destructuring assignment, whose value comes first', derived('constructor() { ({ a: this.y } = { a: (super(), 4) }); }'), 'new K().y', '4'],
    ['a pattern default, after the value', derived('constructor() { const [a = this.y]: any = [(super(), undefined)]; this.y = a; }'), 'new K().y', '2'],
    ['an arrow function that reads this, called after', derived('constructor() { const f = () => this.y; super(); this.y = f() + 1; }'), 'new K().y', '3'],
    ['an arrow function that makes the call', derived('constructor() { const init = () => super(6); init(); }'), 'new K().x', '6'],
    ['a direct eval', derived('constructor() { eval("super(6)"); }'), 'new K().x', '6'],
    ['a method and a nested class with their own this', derived('constructor() { const o = { m(): any { return this; } }; class N { z: uint8 = 1; w: uint8 = this.z; } super(6); }'), 'new K().x', '6'],
    ['a nested derived class', derived('constructor() { class N extends A { constructor() { super(5); } } super(new N().x); }'), 'new K().x', '5'],
    ['overloads', derived('constructor() { super(); } constructor(s: string) { if (s === "a") { super(3); } else { super(4); } }'), 'new K("b").x', '4'],
    ['a constructor that always throws', derived('constructor() { throw "abstract"; }'), '(() => { try { new K(); } catch (e) { return e; } })()', 'abstract'],
    ['an untyped class that returns an object', 'class U {} class K extends U { constructor(c: boolean) { if (c) return { z: 5 }; super(); } }', 'new K(true).z', '5'],
    ['an untyped class that returns a proxy', 'class U {} class K extends U { constructor(c: boolean) { return new Proxy(super(), {}); } }', 'typeof new K(true)', 'object'],
    ['a method named constructor by a computed key', derived("['constructor'](): void {}"), 'new K().x', '1'],
    ['a static method named constructor', derived('static constructor(): void {}'), 'new K().x', '1'],
    ['a class without a base', 'class K { x: uint8 = 6; constructor(c: boolean) {} }', 'new K(true).x', '6'],
  ])('is accepted: %s', (_, source, value, expected) => expect(evaluated(`${source} String(${value});`)).toBe(expected));

  test('is not judged in code without types', () => {
    expect(evaluated('class U {} class K extends U { constructor() {} } let r = ""; try { new K(); } catch (e) { r = e.name; } r;')).toBe('ReferenceError');
    expect(evaluated(`${A} class K extends A { constructor() {} } let r = ""; try { new K(); } catch (e) { r = e.name; } r;`)).toBe('ReferenceError');
  });

  test('is followed through nested loops and finally blocks once for each state', () => {
    const nested = (depth: number, inner: string): string => (depth ? `for (let i: uint8 = 0; i < 2; i++) { try { ${nested(depth - 1, inner)} } finally { n++; } }` : inner);
    expect(evaluated(`${derived(`constructor(c: boolean) { let n: uint32 = 0; ${nested(12, 'if (c) return this;')} super(); }`).replace('return this', 'break')} String(new K(true).x);`)).toBe('1');
    refused(derived(`constructor(c: boolean) { let n: uint32 = 0; ${nested(12, 'if (c) super();')} }`));
  });
});

test('imports are waited for', async () => {
  const producer = 'export class A { x: uint8 = 1; } enum E { P, Q } export { E }; export function fail(): never { throw 0; } export const stop = (): never => { throw 0; }; export function log(): void {}';
  const graph = (body: string, use = '') => observeModuleGraph({ producer, main: `import { A, E, fail, stop, log } from "producer"; class K extends A { y: uint8 = 1; ${body} } ${use}` });
  for (const body of [
    'constructor() {}',
    'constructor(c: boolean) { if (c) { super(); } else { log(); } }',
    'constructor(e: E) { switch (e) { case E.P: super(); break; case E.Q: break; } }',
  ]) {
    const result = await graph(body);
    expect(result, body).toMatchObject({ status: 'rejected', errorClass: 'StaticTypeError', diagnostic: { rule: 'rt-derived-constructor' } });
    expect(result.bodyEntries, body).not.toContain('main');
  }
  for (const [body, use] of [
    ['constructor(c: boolean) { if (c) { super(); } else { fail(); } }', 'if (new K(true).x !== 1) throw 1;'],
    ['constructor(c: boolean) { if (c) { super(); } else { stop(); } this.y = 2; }', 'if (new K(true).y !== 2) throw 1;'],
    ['constructor(e: E) { switch (e) { case E.P: super(); break; case E.Q: super(); this.y = 4; break; } }', 'if (new K(E.Q).y !== 4) throw 1;'],
  ]) {
    expect(await graph(body, use), body).toMatchObject({ status: 'fulfilled' });
  }
});

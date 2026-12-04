import { expect, test } from 'vitest';
import { evaluated, observeScript } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

const classes = (modifier = '') => `class A { ${modifier}n(s: string): string { return "old"; } }
  class D extends A { ${modifier}n(i: uint8): number { return 7; } }
  class Other { ${modifier}n(flag: boolean): boolean { return flag; } }`;

test.each([['', 'A.prototype', 'Other.prototype', 'new D()'], ['static ', 'A', 'Other', 'D']])(
  'reflection and callable admission read the active %s method arms', (modifier, base, other, receiver) => {
    const program = classes(modifier) + `const d = ${receiver}, f = d.n, before = Reflect.typeOf(f);
      const original = ${base}.n;
      Object.defineProperty(${base}, "n", { value: ${other}.n });
      const after = Reflect.typeOf(f); const value: any = f;`;
    expect(evaluated(program + `const check: (this: any, flag: boolean) => boolean = value;
      ${base}.n = original;
      [f === d.n, before === after, String(before).includes("s: string"),
       String(after).includes("flag: boolean"), before === Reflect.typeOf(f)].join("/");`))
      .toBe('true/false/true/true/true');
    expect(evaluated(program + 'const check: (this: any, flag: boolean) => boolean = value; String(check.call(d, true));')).toBe('true');
    expect(observeScript(program + 'const removed: (this: any, s: string) => string = value;'))
      .toMatchObject({ bodyEntered: true, errorClass: 'TypeError' });
  },
);

test('a masked inherited method disappears through nested dispatchers without running a getter', () => {
  expect(evaluated(classes() + `class L extends D { n(v: bigint): number { return 3; } }
    const d = new L(), f = d.n, before = Reflect.typeOf(f); let gets = 0;
    Object.defineProperty(A.prototype, "n", { get() { gets++; return Other.prototype.n; } });
    [String(before).includes("s: string"), String(Reflect.typeOf(f)).includes("s: string"),
     String(Reflect.typeOf(f)).includes("v: bigint"), f.call(d, 9n), gets].join("/");`)).toBe('true/false/true/3/0');
});

test('replacing a body with the same signature preserves its canonical Type Object', () => {
  expect(evaluated(classes() + `class Same { n(s: string): string { return "new"; } }
    const d = new D(), f = d.n, before = Reflect.typeOf(f); A.prototype.n = Same.prototype.n;
    [before === Reflect.typeOf(f), f.call(d, "word")].join("/");`)).toBe('true/new');
});

test('a consumer sees a dependency\'s current method through a re-export', async () => {
  expect(await observeModuleGraph({
    lib: classes() + 'export const d = new D(), f = d.n, before = Reflect.typeOf(f); export function change() { A.prototype.n = Other.prototype.n; }',
    bridge: 'export * from "lib";',
    main: `import {d, f, before, change} from "bridge"; change();
      const erased: any = f; const checked: (this: any, flag: boolean) => boolean = erased;
      if (!checked.call(d, true) || before === Reflect.typeOf(f) || f !== d.n) throw Error("stale group");`,
  })).toMatchObject({ status: 'fulfilled', bodyEntries: ['lib', 'bridge', 'main'] });
});

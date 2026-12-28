import { expect, test } from 'vitest';
import { observeModuleGraph } from '../module-observer.mts';
import { mount } from './driver.mts';

const prefix = 'import { memo as lazy } from "std:reactivity";\n';

test('delayed reads cache successes, enforce each new result and cache a failure by identity', () => {
  const h = mount(`let input: uint8 = 7; let chosen = true;
    function dynamic() { return chosen ? input : host.invalid; }
    @memo const result: uint8 = dynamic();
    @memo const box = { result };
    @memo const dormant = (() => { throw 1; })();
    const old = box;
    out.push(old === box, result);
    chosen = false;
    let failure;
    try { out.push(box); } catch (e) { failure = e; out.push(e instanceof TypeError); }
    try { out.push(result); } catch (e) { out.push(e === failure); }
    input = 9; chosen = true; out.push(box === old, box.result);`, 'host.invalid = "bad";');
  expect(h.sample()).toEqual([true, 7, true, true, false, 9]);
});

test('a failed typed store preserves the prior cache', () => {
  const h = mount(`let x: uint8 = 7;
    @memo const box = { x };
    const held = box;
    try { x = host.bad(); } catch (e) { out.push(e instanceof TypeError); }
    out.push(box === held, box.x);`, 'host.bad = () => "bad";');
  expect(h.sample()).toEqual([true, true, 7]);
});

test('renamed, namespace and const aliases are lazy while a shadow decorator remains ordinary', () => {
  const h = mount(`import { memo as lazy } from "std:reactivity";
    import * as standard from "std:reactivity";
    const alias = lazy;
    @alias const first = unknown();
    @standard.memo const second = unknown();
    @lazy const third = unknown();
    { function memo(ctx) { out.push("decorator"); }
      @memo const normal = out.push("body"); }
    out.push(memo === lazy, memo === standard.memo);`);
  expect(h.sample()).toEqual(['body', 'decorator', true, true]);
});

test.each(['@lazy let x = 1;', '@lazy const a = 1, b = 2;', '@lazy const [x] = [1];',
  '@lazy @lazy const x = 1;', '@lazy const x: number;'])('reject invalid standard shape %s', async (declaration) => {
  const result = await observeModuleGraph({ main: prefix + declaration });
  expect(result).toMatchObject({ status: 'rejected', errorClass: 'TypeError', bodyEntries: ['main'] });
});

test.each([
  ['@lazy const x;', 'SyntaxError', undefined],
  ['@lazy const x: uint8 = "wrong";', 'StaticTypeError', 'RT_ASSIGNABILITY'],
  ['@lazy const x: uint8 = 1; x = 2;', 'StaticTypeError', 'RT_IMMUTABLE_BINDING'],
])(
  'parse or established type rejection precedes the body %s', async (declaration, errorClass, code) => {
    const result = await observeModuleGraph({ main: prefix + declaration });
    expect(result).toMatchObject({ status: 'rejected', bodyEntries: [] });
    expect(result.errorClass).toBe(errorClass);
    expect(result.diagnostic?.code).toBe(code);
  },
);

test('no writable reference to a memo', async () => {
  const result = await observeModuleGraph({ main: prefix + '@lazy const x = 1; let ref alias = x; alias = 2;' });
  expect(result.status).toBe('rejected');
});

test('an explicitly inferred memo in a generic activation retains its specialization', () => {
  const h = mount(`function make<T: type>(value: T) {
      @memo const selected: T = value;
      @memo const inferred := selected;
      return () => inferred;
    }
    const text = make.<string>("hello"), byte = make.<uint8>(5);
    out.push(text(), byte(), text());`);
  expect(h.sample()).toEqual(['hello', 5, 'hello']);
});

test('a typed group returns its body contract and an unrelated namesake is ordinary', async () => {
  const result = await observeModuleGraph({
    main: `import { Changes as events } from "std:reactivity";
      function body(): string { return "x"; }
      const n: uint8 = events.group(body);`,
  });
  expect(result).toMatchObject({ status: 'rejected', errorClass: 'StaticTypeError', bodyEntries: [] });
  const h = mount(`{ const Changes = { group(f) { return 7; } };
    const n: uint8 = Changes.group(() => "x"); out.push(n); }`);
  expect(h.sample()).toEqual([7]);
});

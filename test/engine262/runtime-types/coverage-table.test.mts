import { test, expect } from 'vitest';
import { ok, evaluated } from './harness.mts';

/**
 * A spot check of the specification's coverage table (#sec-coverage-of-the-design-documents) against the engine.
 *
 * The table claims a state per design document. A row claiming "Specified" for a document whose sections are only
 * partly covered is found by checking the claim against the clauses, not by any test failing, so this file checks
 * the rows the same way: one representative construction per extension, chosen from the spelling the
 * specification and its examples use rather than a plausible one.
 *
 * These are not thorough tests of each extension - each has its own file. They exist so that a row silently
 * ceasing to be true is a failure rather than a discovery.
 */

test('the parameterized numeric extensions resolve in an annotation', () => {
  // Complex component aliases and explicit rational widths are concrete types.
  expect(ok('function f(x: complex64) {}')).toBe(true);
  expect(ok('function f(x: complex128) {}')).toBe(true);
  expect(ok('function f(x: rational.<64>) {}')).toBe(true);
  expect(ok('const d: decimal64 = decimal64.parse("1.5");')).toBe(true);
});

test('a bare parameterized primitive is not a value, and an applied one is', () => {
  // Every probe sits in a text that ADMITS TYPE NAMES: `#sec-type-names` excepts `typeof`
  // from admitting, so without the annotation each line answers 'undefined' and the test
  // would pass while measuring nothing.
  //
  // A bare parameterized primitive is not a value, which is the convention that makes
  // `vector.preferredLanes` unreachable and that #sec-vector-widths records as an unsettled
  // spelling. It is asserted across the family so that a change to it is deliberate.
  expect(evaluated('type _ = uint8; String(typeof uint);')).toBe('undefined');
  expect(evaluated('type _ = uint8; String(typeof int);')).toBe('undefined');
  expect(evaluated('type _ = uint8; String(typeof vector);')).toBe('undefined');
  // An APPLIED name is a value, and a width shorthand is an application: `uint8` is
  // `uint.<8>` and `complex64` is `complex.<float32>`, so it belongs in this group rather
  // than beside the bare names above.
  expect(evaluated('type _ = uint8; String(typeof uint8);')).toBe('object');
  expect(evaluated('type _ = uint8; String(typeof float32x4);')).toBe('object');
  expect(evaluated('type _ = uint8; String(typeof complex64);')).toBe('object');
  // Bare `complex` is the exception among the parameterized primitives, and
  // #sec-complex-numbers is why: it has a DEFAULT argument - "the bare name
  // `complex` is `complex.<number>`" - so the bare name is already an
  // application, and #sec-type-names' shorthand table lists it, beside
  // `rational` for `rational.<64>`. So each is a value as `uint8` is: its Type
  // Object, whose call still constructs from two parts, `complex(0, 4)`.
  expect(evaluated('type _ = uint8; String(typeof complex);')).toBe('object');
  expect(evaluated('type _ = uint8; String(typeof rational64);')).toBe('object');
  expect(evaluated('String((type rational64) === (type rational.<64>));')).toBe('true');
  expect(evaluated('String((type complex) === (type complex.<number>));')).toBe('true');
});

test('a representative construction of each remaining extension resolves', () => {
  expect(ok('value class P { @offset(0) x: uint8; }')).toBe(true);
  expect(ok('class V { operator+(o: V): V { return this; } }')).toBe(true);
  expect(ok('function d(t) { return t; } class C { @d m() {} }')).toBe(true);
  expect(ok('const r = match (1) { when 1: "one"; };')).toBe(true);
  expect(evaluated('String(5 |> % + 1);')).toBe('6');
  expect(evaluated('String(typeof uint8.tryParse);')).toBe('function');
});

test('primitive metadata refuses an unclaimed key', () => {
  // A correct refusal rather than a gap: the key has to be claimed by a meta
  // type. Asserted so the refusal is not later read as an unimplemented
  // extension.
  expect(ok('function f(x: float32.<{ unit: "m" }>) {}')).toBe(false);
});

test('higher-kinded parameters, the iteration types, SIMD lanes and return-type overloading hold end to end', () => {
  // Higher-kinded parameters, the unified iteration types, the SIMD lane operations and
  // overloading on return type - one construction each, as a guard against a later change
  // quietly undoing one.
  expect(ok('type Identity<T: type> = T; class B<W<_>: type> { v: W.<uint8>; } const b: B.<Identity> = new B.<Identity>();')).toBe(true);
  expect(ok('class B<W<_>: type> {} const b: B.<uint8> = null;')).toBe(false);
  expect(ok('function* g(): uint8 { yield 1; } const i: Iterator.<uint8> = g();')).toBe(true);
  expect(ok('async function* a(): uint8 { yield 1; } const i: AsyncIterator.<uint8> = a();')).toBe(true);
  expect(evaluated('const v = float32x4(1, 2, 3, 4); String(v.wzyx);')).toBe('(4, 3, 2, 1)');
  expect(evaluated('function f(): uint32 { return 1; } function f(): string { return "two"; } const a: string = f(); String(a);')).toBe('two');
});

test('reactivity.md baseline preserves the original alias and committed prefix without consumers', () => {
  expect(evaluated(`const a: [].<uint8> = [12, 28, 40, 32];
    const old = a;
    Object.defineProperty(a, "2", { writable: false });
    let failure = "";
    try { old.splice(1, 2, 36, 44); } catch (e) { failure = e.name; }
    String([old === a, failure, a]);`)).toBe('true,TypeError,12,36,40,32');
});

test('reactivity.md lazy binding, group and scoped teardown (#sec-reactive-delivery)', async () => {
  const { mount } = await import('./reactivity/driver.mts');
  const h = mount(`let count = 1;
    @memo const twice = count * 2;
    const stop = effect.scoped(() => twice, (n, run) => {
      out.push(n);
      run.defer(() => out.push(run.closed));
    });
    globalThis.advance = () => Changes.group(() => { count++; count++; });
    globalThis.close = stop;`);
  expect(h.sample()).toEqual([]);
  h.drain();
  h.command('advance()');
  h.drain();
  h.command('close()');
  expect(h.sample()).toEqual([2, true, 6, true]);
  expect(h.errors).toEqual([]);
});

test('reactivity.md distinguishes the position and borrowed allocation (#sec-reactive-array-publication)', async () => {
  const { mount } = await import('./reactivity/driver.mts');
  const h = mount(`const bank:[].<uint8>=[8,24]; bank.reserve(12);
    const old=bank.window.<2>(0);let ref first=bank[0];
    @memo const logical=bank[0];@memo const borrowed=old[0];
    out.push(logical,borrowed);first=16;out.push(logical,borrowed);
    bank.reserve(32);
    try{out.push(borrowed);}catch(e){out.push(e.name);}
    out.push(logical);`);
  expect(h.sample()).toEqual([8, 8, 16, 16, 'TypeError', 16]);
});

test('reactivity.md combines bounded membership and receiver reads (#sec-reactive-cursors, #sec-reactive-records)', async () => {
  const { mount } = await import('./reactivity/driver.mts');
  const h = mount(`class Row {accessor done:boolean=false;}
    const row=new Row();const rows:[].<Row>=[row];const old=rows;
    const page=view(rows).take(1);
    @memo const members=page.snapshot();@memo const checked=page[0].done;
    const start=members;out.push(checked);old.push(new Row());row.done=true;
    out.push(members===start,checked);old.shift();out.push(members===start,checked);`);
  expect(h.sample()).toEqual([false, true, true, false, false]);
});

test('reactivity.md and examples/jsx.md preserve current row and lazy handler (#sec-reactive-queries, #sec-reactive-captured-views)', async () => {
  const { mount } = await import('./reactivity/driver.mts');
  const h = mount(`const a=[{id:"x",label:"a"},{id:"x",label:"b"}];let calls=0;
    const rows=view(a).distinctBy(x=>x.id);
    @memo const control={text:rows[0].label,click:()=>{calls++;return rows[0].id}};
    const saved=control.click;out.push(control.text);a.shift();
    out.push(control.text,calls,saved(),calls);`);
  expect(h.sample()).toEqual(['a', 'b', 0, 'x', 1]);
});

test('reactivity.md preserves a committed range and ends history before byte access (#sec-reactive-history, #sec-reactive-coverage)', async () => {
  const { mount } = await import('./reactivity/driver.mts');
  const h = mount(`const a:[].<uint8>=[1,2];const prior=a;const j=Changes.open(a);
    Changes.group(()=>{prior.splice(1,1,3);prior[0]=5});
    const g=j.next();out.push(g.revision,g.edits.map(e=>e.kind),g.edits[0].removed[0].value);
    const b:[2].<uint8>=[3,4];const k=Changes.open(b);const v=new Uint8Array(b.buffer);v[0]=7;
    out.push(k.next().kind,k.next().kind,b[0]);j.close();`);
  expect(h.sample()).toEqual([1, ['SpliceOperation', 'SetOperation'], 2, 'gap', 'closed', 7]);
});

test('reactivity.md pinned and repeated results share one versioned row (#sec-reactive-history-publication)', async () => {
  const { mount } = await import('./reactivity/driver.mts');
  const h = mount(`const row = { title: "Draft" };
    const model = { pinned: [row], results: [row, row] };
    const log = Changes.open(model, { paths: true });
    Changes.group(() => {
      row.title = "Ready";
      model.results.shift();
      row.title = "Sent";
    });
    const [first, removal, last] = log.next().edits;
    log.close();
    out.push(first.paths, removal.paths, last.paths, first.owner === last.owner,
      first.owner === removal.removed[0].ref, first.version, removal.removed[0].version, last.nextVersion);`);
  expect(h.sample()).toEqual([[['pinned', '0'], ['results', '0'], ['results', '1']],
    [['results']], [['pinned', '0'], ['results', '0']], true, true, 0, 1, 2]);
});

test('reactivity.md keeps property attributes at the shifted destination (#sec-reactive-history-publication)', async () => {
  const { mount } = await import('./reactivity/driver.mts');
  const h = mount(`const rows = [10, 20, 30, 40, 50];
    Object.defineProperty(rows, "1", { enumerable: false });
    const log = Changes.open(rows);
    rows.shift();
    const change = log.next().edits[0];
    log.close();
    function image(s){return [s.key,s.value,s.enumerable]}
    out.push(rows,change.start,change.removed.map(image),change.inserted.map(image),
      change.inserted.every((s,i)=>s.placement===change.removed[i+1].placement));`);
  expect(h.sample()).toEqual([[20, 30, 40, 50], 0, [['0', 10, true], ['1', 20, false], ['2', 30, true]],
    [['0', 20, true], ['1', 30, false]], true]);
});

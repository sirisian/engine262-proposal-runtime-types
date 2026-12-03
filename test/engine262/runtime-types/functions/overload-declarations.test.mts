import { expect, test } from 'vitest';
import { evaluated, expectStaticTypeError, observeScript, ok } from '../harness.mts';
import { observeModuleGraph } from '../module-observer.mts';

test.each([
  'function f(x: uint8) { return x; } function f(x: uint8) { return "s"; }',
  'function f(x: uint8): void {} function f(x: uint8, y: string = "s"): void {}',
  'function f(x: uint8): void {} function f(x: uint8, y?: string): void {}',
  'class C { m(x: uint8): void {} m(x: uint8): void {} }',
  'class C { static m(x: uint8): void {} static m(x: uint8): void {} }',
  'class C { m<T: type>(x: T): T { return x; } m<U: type>(x: U): U { return x; } }',
  'class C { m(x: uint8): void {} m(x: uint8, y: string = "s"): void {} }',
  'const c = { m(x: uint8): void {}, m(x: uint8): void {} };',
  'const c = { m<T: type>(x: T): T { return x; }, m<U: type>(x: U): U { return x; } };',
  'const c = { *m(x: uint8): uint8 { yield x; }, *m(x: uint8): uint8 { yield x; } };',
  'const c = { async m(x: uint8): Promise.<uint8> { return x; }, async m(x: uint8): Promise.<uint8> { return x; } };',
])('overlapping declared signatures reject without a call: %s', (source) => {
  expectStaticTypeError(source);
  expectStaticTypeError(`function unused() { ${source} }`);
});

test('declared returns, constraints, and legacy overrides remain distinct', () => {
  expect(evaluated('class C { m(x: uint8): uint8 { return x; } m(x: uint8): string { return "s"; } } const n: uint8 = new C().m(1); String(n);')).toBe('1');
  expect(ok('class C { m<T: type extends string>(x: T): T { return x; } m<U: type extends uint8>(x: U): U { return x; } }')).toBe(true);
  expect(evaluated('class C { m() { return 1; } m() { return 2; } } String(new C().m());')).toBe('2');
  expect(evaluated('const c = { m() { return 1; }, m() { return 2; } }; String(c.m());')).toBe('2');
  expect(ok('class B { m(x: uint8): uint8 { return x; } } class C extends B { m(x: uint8): uint8 { return x; } }')).toBe(true);
});

test.each([false, true])('fixed positions break a rest tie independently of declaration order: %s', (reverse) => {
  const fixed = 'function f(x: float32, ...tail: [].<float32>): string { return "fixed"; }';
  const rest = 'function f(...xs: [].<float32>): string { return "rest"; }';
  const declarations = reverse ? rest + fixed : fixed + rest;
  expect(evaluated(`${declarations} let x: float32 = 1; f(x, x);`)).toBe('fixed');
});

test('literal ranking precedes fixed-position specificity', () => {
  expect(evaluated('function f(x: uint8): string { return "fixed"; } function f(...xs: [].<float32>): string { return "rest"; } f(1);')).toBe('rest');
});

const hierarchy = 'class Animal {} class Dog extends Animal {} class Cat extends Animal {} ';
const broad = 'function pick(x: Animal): string { return "animal"; } ';
const narrow = 'function pick(x: Dog): number { return 7; } ';

test.each([broad + narrow, narrow + broad,
  'class C { pick(x: Animal): string { return "a"; } pick(x: Dog): number { return 7; } }',
  'const c = { pick(x: Animal): string { return "a"; }, pick(x: Dog): number { return 7; } };',
])('incompatible declared results reject a nominal refinement before the call: %s', (group) => {
  expectStaticTypeError(hierarchy + group);
});

test('nominal refinement preserves covariant, return-only and disjoint signatures', () => {
  expect(evaluated(hierarchy + 'function pick(x: Animal): Animal { return x; } function pick(x: Dog): Dog { return x; } '
    + 'String(pick(new Dog()) instanceof Dog);')).toBe('true');
  expect(evaluated(hierarchy + narrow + 'function pick(x: Dog): string { return "dog"; } const s: string = pick(new Dog()); s;')).toBe('dog');
  expect(evaluated(hierarchy + narrow + 'function pick(x: Cat): string { return "cat"; } String(pick(new Dog()));')).toBe('7');
});

test('a nominal argument can select a narrower result through optional and rest positions', () => {
  for (const [wide, narrow] of [
    ['x: Animal, y?: string', 'x: Dog, y: string'],
    ['...a: [].<string>, x: Animal, ...b: [].<boolean>', '...a: [].<string>, x: Dog, ...b: [].<boolean>'],
    ['...a: [].<Animal>', '...a: [].<Dog>'],
    ['x: Animal, ...a: [].<string>', 'x: Dog, ...a: [].<boolean>'],
  ]) {
    const a = 'function pick(' + wide + '): string {return "a";} ';
    const b = 'function pick(' + narrow + '): number {return 7;} ';
    expectStaticTypeError(hierarchy + a + b);
    expectStaticTypeError(hierarchy + b + a);
  }
  expect(evaluated(hierarchy + 'function pick(x: Animal, ...t: [].<string>): Animal {return x;} '
    + 'function pick(x: Dog, ...t: [].<string>): Dog {return x;} const x: Animal = new Dog(); String(pick(x, "s") instanceof Dog);')).toBe('true');
});

test('a partly occupied rest list can displace a broader return contract', () => {
  const args = 'const a: Animal = new Dog(); ';
  for (const [wide, narrow, call] of [
    ['...a: [].<Animal>, ...s: [].<string>', '...d: [].<Dog>, ...b: [].<boolean>', 'a'],
    ['...s: [].<string>, ...a: [].<Animal>', '...b: [].<boolean>, ...d: [].<Dog>', 'a'],
    ['start: string, ...a: [].<Animal>, ...s: [].<string>, end: boolean',
      'start: string, ...d: [].<Dog>, ...n: [].<number>, end: boolean', '"s", a, true'],
    ['...a: [].<Animal>, ...s: [].<string>', 'x: Dog, y: Dog, ...b: [].<boolean>', 'a, a'],
  ]) {
    const broad = 'function p(' + wide + '): string {return "A";} ';
    const refined = 'function p(' + narrow + '): number {return 7;} ';
    expectStaticTypeError(hierarchy + broad + refined);
    expectStaticTypeError(hierarchy + refined + broad);
    expect(evaluated(hierarchy + 'function p(' + wide + '): Animal {return new Animal();} '
      + 'function p(' + narrow + '): Dog {return new Dog();} ' + args + 'String(p(' + call + ') instanceof Dog);')).toBe('true');
  }
});

test('a selected ordinary overload contract cannot waive its written result', () => {
  const broad = 'function pick(x: Animal, k: uint8): string {return "A";} ';
  for (const clause of ['k > 0', 'return > 0', 'false']) {
    const refined = 'function pick(x: Dog, k: uint8): number where ' + clause + ' {return 7;} ';
    expectStaticTypeError(hierarchy + broad + refined);
    expectStaticTypeError(hierarchy + refined + broad);
  }
  expect(evaluated(hierarchy + 'let calls = 0; function pick(x: Animal, k: uint8): Animal {calls++; return x;} '
    + 'function pick(x: Dog, k: uint8): Dog where k > 0 {calls++; return x;} const a: Animal = new Dog(); '
    + 'let error = ""; try {pick(a, 0);} catch (e) {error = e.name;} String(calls) + "/" + error;')).toBe('0/TypeError');
});

test('an invariant borrow can accompany a by-value nominal refinement', () => {
  for (const [wide, narrow] of [
    ['ref n: uint8, a: Animal', 'ref n: uint8, d: Dog'],
    ['a: Animal, ref ...r: [].<uint8>', 'd: Dog, ref x: uint8, ref y: uint8'],
    ['a: Animal, ref ...r: [].<uint8>', 'd: Dog, ref ...r: [].<boolean>'],
    ['a: Animal, ref ...r: [uint8, string]', 'd: Dog, ref ...r: [uint8, string]'],
  ]) {
    const broad = 'function p(' + wide + '): string {return "A";} ';
    const refined = 'function p(' + narrow + '): number {return 7;} ';
    expect(observeScript(hierarchy + broad + refined)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
    expectStaticTypeError(hierarchy + refined + broad);
  }
  expect(evaluated(hierarchy + 'function p(ref n: Animal): string {return "wide";} function p(ref n: Dog): number {return 7;} '
    + 'let n: Animal = new Dog(); p(ref n);')).toBe('wide');
  expect(evaluated(hierarchy + 'function p(a: Animal, ref ...r: [].<uint8>): Animal {r[0] = 3; return a;} '
    + 'function p(d: Dog, ref ...r: [].<uint8>): Dog {r[0] = 7; return d;} '
    + 'let v: uint8 = 1; const a: Animal = new Dog(); String(p(a, ref v) instanceof Dog) + "/" + v;')).toBe('true/7');
});

test('different optional positions can establish the same positional argument types', () => {
  const broad = 'function p(...a: [].<Animal>, word: string): string {return "A";} ';
  const refined = 'function p(...d: [].<Dog>, first?: Word, last?: string): number {return 7;} ';
  for (const source of [broad + refined, refined + broad]) {
    expect(observeScript(hierarchy + 'type Word = string; ' + source)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
  }
  expect(evaluated(hierarchy + 'function p(...a: [].<Animal>, word: string): Animal {return new Animal();} '
    + 'function p(...d: [].<Dog>, first?: string, last?: string): Dog {return new Dog();} '
    + 'const a: Animal = new Dog(); String(p(a, "s") instanceof Dog);')).toBe('true');
});

const crossedWide = 'value: Animal, ...first: [].<string>, middle: boolean, ...last: [].<string>';
const crossedNarrow = 'value: Dog, first?: boolean, middle: string, ...last: [].<boolean>';
const optionalWide = crossedWide.replace('...first: [].<string>', 'first?: string');

test.each([false, true])('one winning shortest argument order rejects incompatible results before entry: %s', (reverse) => {
  const arms = [
    `function pick(${crossedWide}): string { return "wide"; }`,
    `function pick(${crossedNarrow}): number { return 7; }`,
  ];
  if (reverse) arms.reverse();
  const group = arms.join(' ');
  for (const source of [group, `function unused() { ${group} }`]) {
    expect(observeScript(hierarchy + source)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
  }
});

test('two shortest argument orders alone do not establish a change of winner', () => {
  const source = `function pick(${optionalWide}): string { return "wide"; }
    function pick(${crossedNarrow}): number { return 7; }
    const p: any = pick;
    function call(x: any, y: any, z: any) {
      try { return typeof p(x, y, z); } catch (e) { return e.name; }
    }
    [call(new Animal(), false, "s"), call(new Dog(), false, "s"),
     call(new Animal(), "s", false), call(new Dog(), "s", false)].join("/");`;
  expect(evaluated(hierarchy + source)).toBe('TypeError/number/string/string');
});

test('covariant results preserve dispatch and single evaluation of supplied arguments', () => {
  const source = `let log = "";
    function mark(label: string, value: any) { log += label; return value; }
    function pick(${crossedWide}): Animal { log += "W"; return value; }
    function pick(${crossedNarrow}): Dog { log += "N"; return value; }
    const x: Animal = new Dog(); const p: any = pick;
    const result = p(mark("1", x), mark("2", false), mark("3", "s"));
    String(result === x) + "/" + log;`;
  expect(evaluated(hierarchy + source)).toBe('true/123N');
});

test('an unfinished positional overload check reports the host limit before module entry', async () => {
  const main = hierarchy + `function pick(${optionalWide}): string { return "wide"; }
    function pick(${crossedNarrow}): number { return 7; }`;
  expect(await observeModuleGraph({ main }, 'main', { typeEvaluationBudget: { steps: 45 } }))
    .toMatchObject({ status: 'rejected', bodyEntries: [], diagnostic: { rule: 'rt-type-evaluation-limit', arguments: ['"pick"'] } });
  expect(await observeModuleGraph({ main }, 'main', { typeEvaluationBudget: { steps: 10000 } }))
    .toMatchObject({ status: 'fulfilled', bodyEntries: ['main'] });
});

test('fixed-count borrowed runs preserve a broader result at the actual supplied length', () => {
  const family = 'class Animal {} class Dog extends Animal {} ';
  for (const [wide, narrow] of [
    ['ref ...r: [2].<uint8>', 'ref ...r: [2].<uint8>'],
    ['ref ...r: [2].<uint8>', 'ref x: uint8, ref y: uint8'],
    ['ref ...r: [2].<uint8>', 'ref ...r: [].<uint8>'],
    ['ref ...r: [0].<string>', 'ref ...r: [0].<uint8>'],
    ['ref ...r: [...[2].<uint8>, string]', 'ref ...r: [uint8, uint8, string]'],
    ['ref ...x: [3].<uint8>, ref ...y: [2].<uint8>', 'ref ...x: [1].<uint8>, ref ...y: [4].<uint8>'],
    ['ref ...r: [1000000000].<uint8>', 'ref ...r: [1000000000].<uint8>'],
  ]) {
    const arms = [`function p(a: Animal, ${wide}): string { return "wide"; }`,
      `function p(d: Dog, ${narrow}): number { return 7; }`];
    for (const order of [arms.join(' '), arms.reverse().join(' ')]) {
      expect(observeScript(family + order)).toMatchObject({ bodyEntered: false, diagnostic: { rule: 'rt-overload-declaration' } });
    }
  }
  const broad = 'function p(a: Animal, ref ...r: [2].<uint8>): string { return "wide"; }';
  for (const narrow of ['[3].<uint8>', '[2].<string>', '[uint8, string]']) {
    expect(evaluated(family + broad + `function p(d: Dog, ref ...r: ${narrow}): number { return 7; }`
      + 'let n: uint8 = 1; const a: Animal = new Dog(); p(a, ref n, ref n);')).toBe('wide');
  }
  expect(evaluated(family + 'function p(a: Animal, ref ...r: [2].<uint8>): Animal { return a; }'
    + 'function p(d: Dog, ref ...r: [2].<uint8>): Dog { r[0] = 7; r[1] += 1; return d; }'
    + 'let n: uint8 = 1; const a: Animal = new Dog(); String(p(a, ref n, ref n) === a) + "/" + n;')).toBe('true/8');
});

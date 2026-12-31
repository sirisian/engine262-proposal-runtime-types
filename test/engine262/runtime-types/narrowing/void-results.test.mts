import { test, expect } from 'vitest';
import { expectStaticTypeError, ok } from '../harness.mts';

// #sec-void-type: a program must not depend on a `void` result, so one that is
// tested or computed with is refused, while discarding it, returning it from a
// `void` function or binding it untyped stays legal.

const uses = [
  'if (g()) {}',
  'while (g()) {}',
  'return g() ? 1 : 2;',
  'if (!g()) {}',
  'return g() || 1;',
  'return g() ?? 1;',
  'return g() + 1;',
  'return `${g()}`;',
];
test.each(uses)('a void result tested or computed with is refused: %s', (use) => {
  expectStaticTypeError(`function g(): void {} function f(): any { ${use} }`);
});
test('...also one that a function type declares', () => {
  expectStaticTypeError("const h: () => void = () => 'str'; function f() { return h() + 'x'; }");
});
// #sec-checked-code: the operators and statements are those of plain code, where the result is the value that the function returned.
test.each(uses)('...and is read as any other value outside checked code: %s', (use) => {
  expect(ok(`function g(): void {} function f() { ${use} } f(); 'ok';`)).toBe(true);
});

test.each([
  "function g(): void {} function f(): void { g(); void g(); let x = g(); (g(), 1); return g(); } let c = true; c && g(); 'ok';",
])("a void result discarded or passed on is accepted: %s", (source) => expect(ok(source)).toBe(true));

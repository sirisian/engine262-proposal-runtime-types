import { expect, test } from 'vitest';
import { Agent, ManagedRealm, setSurroundingAgent } from '#self';

/**
 * Spec: #sec-check-elision, #sec-elision-stability.
 *
 * A check is elided where "the value is ALREADY of the target type". That
 * premise is read off a Static Type, and a Static Type can be a lie about the
 * value that arrives when it was derived through a binding the program later
 * replaces:
 *
 *   function f(): uint32 { return 5; }
 *   function g(): uint32 { return f(); }
 *   f = function () { return 'now-a-string'; };
 *   const n: uint32 = g();
 *
 * Both checks were elided - `g`'s return, because `f()` is a `uint32`, and the
 * binding, because `g()` is - and the string reached `n` with nothing reported.
 * This is the runtime guarantee failing in FULLY ANNOTATED code, with no
 * inference involved. The assignment to `f` is admitted by the shallow function
 * check, which the specification says is the one place a violation is knowingly
 * permitted to go unreported; what the stability rule prevents is that
 * admission being compounded by an elision that assumes it never happened.
 *
 * A lexical inventory can prove an isolated local declaration unchanged, but
 * cannot prove a global object binding unchanged. Immutable storage also does
 * not prove the implementation of a shallowly admitted callable. These wider
 * cases and single-evaluation controls are in call-result-stability.test.mts.
 */

function run(source: string) {
  setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
  const realm = new ManagedRealm();
  return realm.evaluateScriptSkipDebugger(source);
}

function expectThrows(source: string) {
  expect(run(source)).toMatchObject({ Type: 'throw' });
}

/** The completion value of _source_, as a string. */
function value(source: string): string {
  const completion = run(source) as unknown as { Type: string, Value: { stringValue(): string } };
  if (completion.Type !== 'normal') {
    throw new Error(`expected a normal completion, got ${completion.Type}`);
  }
  return completion.Value.stringValue();
}

test('a replaced callee cannot deliver a value the annotation refuses', () => {
  expectThrows(`function f(): uint32 { return 5; }
    function g(): uint32 { return f(); }
    f = function () { return 'now-a-string'; };
    const n: uint32 = g();`);
  // The same lie with no annotated consumer at all: the return boundary is
  // where it must be caught, since nothing downstream is obliged to look.
  expectThrows(`function f(): uint32 { return 5; }
    function g(): uint32 { return f(); }
    f = function () { return 'now-a-string'; };
    let sink = g();`);
});

test('an unchanged global callee retains its ordinary result', () => {
  // This observes the value, not an unconditional proof of global identity.
  expect(value(`function f(): uint32 { return 5; }
    function g(): uint32 { return f(); }
    const n: uint32 = g();
    \`\${n}\`;`)).toBe('5');
});

test('a const-bound callee is stable whatever the source does elsewhere', () => {
  expect(value(`const f = (): uint32 => 5;
    function g(): uint32 { return f(); }
    let other = 1; other = 2;
    const n: uint32 = g();
    \`\${n}\`;`)).toBe('5');
});

test('the boundaries the elision rule already governed are unchanged', () => {
  // A parameter-derived return still elides: a parameter is checked on entry,
  // so its type is not a claim about a replaceable binding.
  expect(value(`let reads = 0; const o = { get a() { reads += 1; return (5 := uint8); } };
    function f(s: { readonly a: uint8 }): { readonly a: uint8 } { reads = 0; return s; }
    f(o); \`\${reads}\`;`)).toBe('0');
  // A literal is assignable and still must be converted.
  expect(value('function f(): uint8 { return 5; } `${f() is uint8}`;')).toBe('true');
  // An ~any~ return is still checked, and still reports out of range.
  expectThrows('function anyv() { return 300; } function f(): uint8 { return anyv(); } f();');
});

test('the rule reads the whole source text, not the text before the call', () => {
  // The assignment appears AFTER the call it invalidates, which is why the
  // judgment is collected over the whole text before the walk begins.
  expectThrows(`function f(): uint32 { return 5; }
    function g(): uint32 { return f(); }
    const n: uint32 = g();
    f = function () { return 'late'; };
    g();`);
});

test('a check that evaluates a clause of a value that can change is run', () => {
  // The static type says what the clause found when the value was checked last.
  const adult = 'type Adult = { age: uint8 } where this.age >= 18; type Old = Adult where this.age > 60; ';
  expectThrows(`${adult}function f(a: Adult): Adult { a.age = 5; return a; } const v: any = { age: 20 }; f(v);`);
  expectThrows(`${adult}function f(a: Old): Adult { a.age = 5; return a; } const v: any = { age: 70 }; f(v);`);
  expectThrows(`${adult}function f(o: { a: Adult }): { a: Adult } { o.a.age = 5; return o; } const v: any = { a: { age: 20 } }; f(v);`);
  expectThrows(`${adult}function f(o: [].<Adult>): [].<Adult> { o[0].age = 5; return o; } const v: any = [{ age: 20 }]; f(v);`);
  expectThrows(`${adult}function f(o: { a: Adult }) { o.a.age = 5; const p: { a: Adult } = o; } const v: any = { a: { age: 20 } }; f(v);`);
  expectThrows(`${adult}function f(a: Adult & { age: uint8 }): Adult & { age: uint8 } { a.age = 5; return a; } const v: any = { age: 20 }; f(v);`);
  expect(value(`${adult}function f(a: Adult): { age: uint8 } { a.age = 5; return a; } const v: any = { age: 20 }; \`\${f(v).age}\`;`)).toBe('5');
  expect(value(`${adult}function f(o: { a: Adult }): { a: Adult } { o.a.age = 50; return o; } const v: any = { a: { age: 20 } }; \`\${f(v).a.age}\`;`)).toBe('50');
});

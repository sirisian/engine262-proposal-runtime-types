import { expect, test } from 'vitest';
import { Agent, ManagedRealm, setSurroundingAgent } from '#self';

/**
 * Spec: #sec-anchored-contributions, #sec-static-type-of-an-expression.
 *
 * An unannotated local binding stops an inference. `function f(x: number) {
 * const v = "s"; return v; }` publishes nothing, so
 * `const a: (x: number) => number = f` is accepted - while the same function
 * written `return "s"` is refused. Extracting a subexpression into a local is
 * the most ordinary refactor there is, and it silently drops the function's
 * type.
 *
 * The rule behind it is stated: an unannotated binding has the ~any~ Static
 * Type whatever its initializer, so the contribution is unknown and one unknown
 * contribution makes the join unknown. The fix is to read THROUGH a binding that
 * cannot change - which the specification already does for numeric constants,
 * in the sentence that says it "decides which VALUE a use produces" rather than
 * giving the binding a type.
 *
 * The guard that matters most is `a reassigned let must not publish`: reading an
 * initializer without establishing that the binding cannot change would turn a
 * working program into one that throws at its own return.
 */

function run(source: string) {
  setSurroundingAgent(new Agent({ features: ['runtime-types'] }));
  const realm = new ManagedRealm();
  return realm.evaluateScriptSkipDebugger(source);
}

/** The message of the error _source_ produces. */
function thrownMessage(source: string): string {
  const completion = run(source) as unknown as {
    Type: string, Value: { properties?: Map<{ stringValue?(): string }, { Value?: { stringValue?(): string } }> },
  };
  if (completion.Type !== 'throw') {
    throw new Error(`expected a throw completion for: ${source}`);
  }
  for (const [k, v] of completion.Value.properties ?? []) {
    if (k.stringValue?.() === 'message') {
      return v.Value?.stringValue?.() ?? '';
    }
  }
  return '';
}

function expectOk(source: string) {
  expect(run(source)).toMatchObject({ Type: 'normal' });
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

const SETUP = 'class C { m(): string { return "s"; } } function g(): string { return "s"; } '
  + 'let outerArr: [].<uint8> = [1]; ';

// Keep the inference dependencies local: deferred calls cannot assume an
// ordinary mutable Script-global callee still holds its declaration.
/** Assert that a body returning a string is REFUSED at a number-returning position. */
function expectInferred(body: string) {
  expectThrows(`{ ${SETUP}function f(x: number) { ${body} } const a: (x: number) => number = f; }`);
}

/** Assert that a body's type does NOT reach the position - the gap, or by design. */
function expectNotInferred(body: string) {
  expectOk(`{ ${SETUP}function f(x: number) { ${body} } const a: (x: number) => number = f; }`);
}

test('a returned expression carries its type', () => {
  // The rows that work, and the comparison that makes the gap visible: the same
  // value returned directly is refused.
  expectInferred('return "s";');
  expectInferred('return new C().m();');
  expectInferred('return g();');
});

test('an ANNOTATED local carries its type', () => {
  // #sec-anchored-contributions names "a binding's annotation" among the things
  // that anchor, and these have worked since that was implemented.
  expectInferred('const v: string = "s"; return v;');
  expectInferred('const c: C = new C(); return c.m();');
  expectInferred('let v: string = "s"; return v;');
});

test('an unannotated const carries its initializer type', () => {
  expectInferred('const v = "s"; return v;');
  expectInferred('const c = new C(); return c.m();');
  expectInferred('const v = g(); return v;');
});

test('an unannotated let that is never assigned carries it too', () => {
  expectInferred('let v = "s"; return v;');
  expectInferred('let v = g(); return v;');
});

test('transparency reaches the shapes an ordinary body uses', () => {
  // A cast, a second hop, a nested block, and a closure capture. Each is an
  // unannotated local holding a value whose type is known.
  //
  // A local holding the PARAMETER is checked separately below, because
  // `const v = x; return v` returns a `number` at a `=> number` position and
  // being accepted there is correct - the first draft of this file asserted a
  // refusal for it and was simply wrong.
  expectInferred('const v = (1 := uint8); return v;');
  expectInferred('const a1 = g(); const b1 = a1; return b1;');
  expectInferred('{ const v = g(); return v; }');
  expectInferred('const v = g(); const h = () => v; return h();');
});

test('a local holding a typed parameter carries the PARAMETER\'s type', () => {
  // Not `number`: a `uint8` parameter read through an unannotated local
  // publishes `uint8`, which a `=> number` position refuses because numeric
  // types are invariant. The matching position is accepted.
  expectThrows('function f(x: uint8) { const v = x; return v; } const a: (x: uint8) => number = f;');
  expectOk('function f(x: uint8) { const v = x; return v; } const a: (x: uint8) => uint8 = f;');
});

test('a REASSIGNED let must not publish, and its program must still run', () => {
  // The guard. Reading an initializer without establishing that the binding
  // cannot change publishes `string` for a function that returns a number, and
  // a published type is enforced at the return - so this program, which runs
  // today, would throw. Whatever the fix reads, it must read nothing here.
  expectNotInferred('let v = g(); v = 5; return v;');
  expect(value(`${SETUP}function f(x: number) { let v = g(); v = 5; return v; } \`\${f(1)}\`;`)).toBe('5');
  // Assigned in a nested function, which is the case the elision rule's
  // mutation walk exists to catch.
  expectNotInferred('let v = g(); const set = () => { v = 5; }; set(); return v;');
});

test('the binding rule itself is unchanged', () => {
  // What transparency must NOT do. An unannotated binding keeps the ~any~ Static
  // Type: a wrong annotation over it is the boundary's business and names the
  // VALUE, not a type, and reflection reads the value.
  const wrong = run('const v = "s"; const n: number = v;') as unknown as {
    Type: string, Value: { properties?: Map<{ stringValue?(): string }, { Value?: { stringValue?(): string } }> },
  };
  expect(wrong.Type).toBe('throw');
  let message = '';
  for (const [k, d] of wrong.Value.properties ?? []) {
    if (k.stringValue?.() === 'message') {
      message = d.Value?.stringValue?.() ?? '';
    }
  }
  expect(message).toContain('"s"');
  expect(value('const v = "s"; `${Reflect.typeOf(v) === string}`;')).toBe('true');
  expect(value('let v = "s"; v = 5; `${Reflect.typeOf(v) === number}`;')).toBe('true');
  // And literal propagation through an unannotated const still reaches a typed
  // position, which is the rule transparency generalizes rather than replaces.
  expect(value('function h(a: uint8) { return a; } const k = 1; `${h(k)}`;')).toBe('1');
});

test('a local whose initializer has no type stays unknown', () => {
  // Transparency yields nothing where there is nothing to read, so a legacy
  // helper still stops the inference - which is the participation rule working.
  expectNotInferred('const v = legacy(); return v;');
  expectNotInferred('return legacy();');
});

test('a const numeric constant is judged where the literal would be', () => {
  // #sec-static-type-of-an-expression: a use of an unannotated `const` whose
  // initializer is a compile-time numeric constant "produces the value the
  // initializer would have produced had it been written at that position". The
  // rule was not implemented as a static one - the value reached the boundary
  // as ~any~ and was converted there, so an out-of-range constant reported at
  // RUN TIME where the written literal reports before the program runs. Now the
  // two agree.
  expect(value('function h(a: uint8) { return a; } const k = 3; `${h(k)}`;')).toBe('3');
  expect(value('const k = 3; let a: uint8 = k; `${a is uint8}`;')).toBe('true');
  expect(value('const K = 3.14; let a: float32 = K; `${a is float32}`;')).toBe('true');
  // Out of range, at a binding and at an argument, refused EARLY: the
  // assignability judgment says "is not assignable to", where the boundary below
  // says "is not in the range of". The marker used to be the words "literal
  // type", which stopped separating the two once a literal type began rendering
  // as its value - both messages name 300 now - so this asserts the judgment
  // that produced the message instead of an artefact of how it prints a type.
  expect(thrownMessage('const k = 300; let a: uint8 = k;')).toContain('is not assignable to');
  expect(thrownMessage('function h(a: uint8) { return a; } const k = 300; h(k);')).toContain('is not assignable to');
  expect(thrownMessage('const k = 1.5; let a: uint8 = k;')).toContain('is not assignable to');
  // A `let` is excluded by the clause - "a binding that may be reassigned must
  // have a type its assignments are checked against" - and its value still
  // reaches the boundary, which reports it there.
  expect(thrownMessage('let k = 300; let a: uint8 = k;')).toContain('is not in the range of');
  // #sec-static-type-of-an-expression: const preserves a typed call's result.
  expect(thrownMessage('function g(): number { return 300; } const k = g(); let a: uint8 = k;')).toContain('is not assignable');
});
test('a const initialized with a literal publishes the widened type', () => {
  // `const K = 1; return K;` must publish `number`, exactly as `return 1` does.
  // The constant-propagation rule could be misread as giving `K` the literal
  // type, which would publish something no annotation can write.
  expectThrows(`${SETUP}function f(x: number) { const k = 1; return k; } const a: (x: number) => string = f;`);
  expectOk(`${SETUP}function f(x: number) { const k = 1; return k; } const a: (x: number) => number = f;`);
});

test('an annotation inside a binding pattern applies', () => {
  // The design writes `let [a: uint8, b: uint8] = [1, 2]`, and the
  // annotation did NOTHING: no type, and no check either - a value out of range
  // bound, and a value of another type bound, where the same annotation on a
  // plain binding refuses both.
  expect(value('let [a: uint8] = [1]; `${a is uint8}`;')).toBe('true');
  expectThrows('let [a: uint8] = [300];');
  expectThrows('let [a: uint8] = ["s"];');
  expect(value('let [a: uint8, b: uint8] = [1, 2]; `${a is uint8}`;')).toBe('true');
  expect(value('let [a: uint8, ...[b: uint8]] = [1, 2]; `${a is uint8}`;')).toBe('true');
  // A default is converted at the position it fills, and a rest element still
  // collects the surplus.
  expect(value('let [a: uint8 = 5] = []; `${a is uint8}:${a}`;')).toBe('true:5');
  expect(value('let [a: uint8, ...rest] = [1, 2, 3]; `${a is uint8}:${rest.length}`;')).toBe('true:2');
  // A parameter's pattern element too, which had no boundary of its own: the
  // parameter check enforces the PARAMETER's type, and a pattern element is a
  // binding inside it.
  expect(value('function f([a: uint8]) { return a is uint8; } `${f([1])}`;')).toBe('true');
  expectThrows('function f([a: uint8]) { return a; } f([300]);');
});

test('a plain parameter keeps its own boundary, unchanged', () => {
  // The scope of the rule above. A plain formal parameter reaches the same
  // operation and is enforced by EnforceParameterTypes with the call's
  // type-parameter bindings in hand; enforcing it a second time refused
  // `function g<T extends [].<any>>(v: T)` for every argument, because `T` is unbound
  // at that point. Pattern elements are the case with no other boundary.
  expectThrows('function f(a: uint8) { return a; } f(300);');
  expectOk('function g<T: type extends [].<any>>(v: T): string { return "ok"; } const a: [].<number> = [1]; g(a);');
  expectOk('function g<T: type>(v: [].<T>) { return v[0]; } g(["a"]);');
});

test('a destructured binding carries the type of its position', () => {
  // A pattern binds names, and each takes the type of the position it
  // destructures: a property's type for an object pattern, the iteration
  // contribution for an array pattern. Same condition as a plain
  // local - a `const`, or a `let` this function never assigns - and the same
  // limit: the bindings get no type of their own, this answers what a
  // contribution reads.
  const obj = 'const o: { p: string } = { p: "s" }; ';
  expectInferred(`${obj}const { p } = o; return p;`);
  expectInferred(`${obj}const { p: q } = o; return q;`);
  // An array and a tuple are taken to give what they hold.
  expectInferred('let arr: [].<uint8> = [1]; const [e] = arr; return e;');
  expectInferred('let t: [uint8, string] = [1, "s"]; const [e0] = t; return e0;');
  expectInferred('let t2: [uint8, string] = [1, "s"]; const [e0, e1] = t2; return e1;');
  // Mutable indexed storage does not constrain an iterator that is replaced here.
  expectNotInferred('let arr: [].<uint8> = [1]; arr[Symbol.iterator] = function* () { yield 1; }; const [e] = arr; return e;');
  // Fresh literal positions retain their ordinary contribution judgment.
  expectInferred('const [e] = [1 := uint8]; return e;');
  expectInferred('const [e0, e1] = [1, "s"]; return e1;');
});

test('destructuring transparency keeps the same guards', () => {
  // A destructured `let` that the function assigns publishes nothing, for the
  // reason a plain one does: the published type is enforced at the return.
  expectNotInferred('const o: { p: string } = { p: "s" }; let { p } = o; p = 5; return p;');
  // A local legacy helper contributes its provisional result inside a
  // participating function. Destructuring preserves that contribution.
  expectInferred('function legacy() { return { p: "s" }; } const { p } = legacy(); return p;');
  // A source whose type is genuinely unknown still yields nothing to read.
  expectNotInferred('function legacy(v) { return v; } const { p } = legacy({ p: "s" }); return p;');
  // A default joins what the tuple gives.
  expectInferred('let t3: [uint8, string] = [1, "s"]; const [e0 = 5] = t3; return e0;');
});

test('an OUTER binding is visible to the inference', () => {
  // Signatures are collected before publication so a function may call one
  // declared later; BINDINGS had no such pass, so a body reading a module-scope
  // `let outerArr: [].<uint8>` saw an undeclared name and contributed nothing.
  // The list is now checked TWICE - once to declare, once to report - so
  // publication sees every type in its final form.
  expectInferred('return outerArr[0];');
  expectInferred('const v = outerArr[0]; return v;');
  expectInferred('const [e] = outerArr; return e;');
  expectInferred('return g();');
  expectThrows('function f(x: number) { return later[0]; } let later: [].<uint8> = [1];'
    + ' const a: (x: number) => number = f;');
});

test('the two passes leave the completed types alone', () => {
  // What ruled out every cheaper fix: a type is not complete until the walk has
  // seen every declaration that adds to it, and resolution MEMOIZES. Declaring
  // bindings before publication cached an interface record whose computed symbol
  // key was still unresolved, and the member stopped being checked at all -
  // silently, with no error to roll back. Restricting that to builtin names made
  // it worse, since `partial interface` extends exactly those.
  //
  // A whole first pass avoids it: it resolves in the same order the single pass
  // did, and publication happens in the second.
  const decl = 'const k = Symbol("k"); interface I { [k]: string; } ';
  expectThrows(`${decl}let m: I = { [k]: 5 };`);
  expectOk(`${decl}let m: I = { [k]: "ok" };`);
  expectThrows(`${decl}let m: I = { [k]: "ok" }; m[k] = 5;`);
  // And a partial declaration still completes a builtin name.
  expectThrows('const k2 = Symbol("k2"); partial interface ClassFieldMetadata { [k2]: string; }'
    + ' let m2: ClassFieldMetadata = { [k2]: 5 };');
});
test('an object literal initializer is read for the transparency', () => {
  // `const o = { p: g() }; return o.p;` published nothing: an object
  // literal has no Static Type, so a local initialized with one had nothing to
  // read. With the object ANNOTATED the member read already carried its type,
  // so the gap was the literal.
  //
  // The shape is computed for the CONTRIBUTION only and is not given to the
  // literal as its Static Type - the array-literal cycle measured what typing
  // an expression form for every consumer costs, and this has one consumer.
  expectInferred('const o = { p: g() }; return o.p;');
  expectInferred('const o = { p: g(), q: 1 }; return o.p;');
  expectInferred('const o = { inner: { p: g() } }; return o.inner.p;');
  expectInferred('const o = { p: g() }; const { p } = o; return p;');
  // The typed own-property form states the member's type directly.
  expectInferred('const o = { (p: string): "s" }; return o.p;');
});

test('the object shape is conservative where it cannot read a member', () => {
  // A spread and a computed key each yield NOTHING rather than an
  // object type that omits what could not be read - such a type would describe
  // a value with fewer members than it has, and the contribution would state
  // it.
  expectNotInferred('const base = { p: g() }; const o = { ...base }; return o.p;');
  expectNotInferred('const k = "p"; const o = { [k]: g() }; return o.p;');
  // #sec-inference-and-function-forms: a method publishes an anchored result.
  expectInferred('const o = { m() { return g(); } }; return o.m();');
  // A `let` holding a literal that the function reassigns publishes nothing,
  // for the reason every other reassigned binding does.
  expectNotInferred('let o = { p: g() }; o = { p: 5 }; return o.p;');
});

test('a parameter shadows an outer binding of the same name', () => {
  // Found by the two-pass experiment and PRE-EXISTING. With the binding declared
  // BEFORE the function, the parameter `a` did not shadow the module-scope `a`,
  // and the body read the OUTER one. The suite did not see it because its own
  // program declares the binding after the function.
  //
  // The cause: a parameter is bound by resolving its annotation, and an
  // annotation naming an unbound type parameter - `[N].<uint8>` - does not
  // resolve, so the name was never bound at all. The type is unknown; the
  // BINDING is not optional.
  //
  // The program below is now REFUSED, and correctly: `a.length` is a `number`
  // for every array (#index-type), and the function declares `uint32`. Reading the outer `[4].<uint8>` was what made it pass.
  expectThrows('let a: [4].<uint8> = [7, 8, 9, 10];'
    + ' function f<N: uint32>(a: [N].<uint8>): uint32 { return a.length; } f.<4>(a);');
  // Declaring the length's actual type is what the program should say.
  expectOk('let a2: [4].<uint8> = [7, 8, 9, 10];'
    + ' function f2<N: uint32>(a2: [N].<uint8>): number { return a2.length; } f2.<4>(a2);');
  // An ordinary parameter shadows too, which always worked.
  expect(value('let v: string = "s"; function f3(v: uint8): uint8 { return v; } `${f3(3)}`;')).toBe('3');
});

// ---------------------------------------------------------------------------
// AN UNTYPED DECLARATION STILL SHADOWS.
//
// `declare` records every name in [[declaredNames]] and records a TYPE only
// where there is one, and `lookup` read [[bindings]] alone - so an UNTYPED
// parameter left no binding, the walk carried on to an outer frame, and the
// parameter resolved to whatever the name meant OUTSIDE.
//
//     let x: uint8 = 1;
//     function f(x) { let s: string = x; }   // refused, and f("hi") is fine
//
// Shadowing is a scoping fact and does not depend on the shadowing declaration
// having a type: a name declared here is ~any~ here, not what it meant outside.
//
// Found from the far end. A field annotation resolving under the class's type
// parameters made `class A<T> { a: T; constructor(a: T) { this.a = a; } }` with
// an outer `const a` fail, because the field's existence finally gave the bad
// lookup a rule to reach. Five other causes were eliminated first; the trace
// that settled it printed `DECLARE a depth=2 type=null`.
// ---------------------------------------------------------------------------

test('an untyped parameter shadows an outer typed binding', () => {
  expectOk('let x: uint8 = 1; function f(x) { let s: string = x; return s; } f("hi");');
  expectOk('let y: string = "a"; function g(y) { let u: uint8 = y; return u; } String(g(5));');
});

test('what shadowing must not change', () => {
  // A TYPED parameter shadows as it always did.
  expectOk('let z: uint8 = 1; function h(z: string) { let s: string = z; return s; } h("hi");');
  // With no outer binding there is nothing to shadow.
  expectOk('function k(w) { let s: string = w; return s; } k("hi");');
  // An outer binding is still SEEN where the inner scope does not declare it -
  // the walk must stop at a declaration, not at every frame.
  expectThrows('let q: uint8 = 1; function m() { let s: string = q; return s; }');
  expectOk('let r: uint8 = 1; function m2() { let u: uint8 = r; return u; } String(m2());');
});

import { test, expect } from 'vitest';
import { evaluated, expectThrown, expectThrownKind, observeScript } from '../harness.mts';

/**
 * Spec: #sec-user-defined-operators. The operator rules are worked through a math library. On a class the
 * receiver is the left operand. The binary arithmetic, bitwise, shift, relational, and equality operators
 * dispatch, and so do the unary operators (`operator-()`, `operator!()`, `operator~()`, `operator+()`), the
 * increment and decrement operators (`++`/`--`, prefix and postfix), and compound assignment (both the
 * desugaring through the binary operator and an explicit `operator+=`). `===`/`!==` keep strict-equality
 * semantics. The scalar-on-the-left case is deferred to the `primitive` blocks of
 * #sec-operator-declarations, so a number on the left does not find the object operator.
 */

// -- Binary arithmetic with typed parameters ----------------------------------
test('operators: a binary operator with a typed parameter dispatches', () => {
  expect(evaluated('class V { constructor(x) { this.x = (x := uint32); } operator*(rhs: uint32) { return new V(this.x * rhs); } } let v = new V(3); String((v * (2 := uint32)).x);')).toBe('6');
});

test('operators: overload resolution selects among operators of one symbol', () => {
  // two operator* declarations, V*uint32 and V*V; V*V is selected here
  expect(evaluated('class V { constructor(x) { this.x = (x := uint32); } operator*(rhs: uint32) { return new V(this.x * rhs); } operator*(rhs: V) { return new V(this.x * rhs.x); } } let a = new V(3); let b = new V(4); String((a * b).x);')).toBe('12');
});

// -- Bitwise and shift --------------------------------------------------------
test('operators: bitwise and shift operators dispatch', () => {
  expect(evaluated('class V { constructor(x) { this.x = x; } operator&(rhs) { return this.x & rhs.x; } } let a = new V(6); let b = new V(3); String(a & b);')).toBe('2');
  expect(evaluated('class V { constructor(x) { this.x = x; } operator<<(rhs) { return this.x << rhs; } } let a = new V(1); String(a << 3);')).toBe('8');
});

// -- Relational ---------------------------------------------------------------
test('operators: relational operators dispatch (receiver is the left operand)', () => {
  expect(evaluated('class V { constructor(x) { this.x = x; } operator<(rhs) { return this.x < rhs.x; } } let a = new V(3); let b = new V(4); (a < b) ? "lt" : "ge";')).toBe('lt');
  expect(evaluated('class V { constructor(x) { this.x = x; } operator>(rhs) { return this.x > rhs.x; } } let a = new V(5); let b = new V(4); (a > b) ? "gt" : "le";')).toBe('gt');
  expect(evaluated('class V { constructor(x) { this.x = x; } operator<=(rhs) { return this.x <= rhs.x; } } let a = new V(3); let b = new V(3); (a <= b) ? "le" : "gt";')).toBe('le');
});

// -- Equality -----------------------------------------------------------------
test('operators: == and != dispatch to operator==', () => {
  expect(evaluated('class V { constructor(x) { this.x = x; } operator==(rhs) { return this.x === rhs.x; } } let a = new V(3); let b = new V(3); (a == b) ? "eq" : "ne";')).toBe('eq');
  expect(evaluated('class V { constructor(x) { this.x = x; } operator==(rhs) { return this.x === rhs.x; } } let a = new V(3); let b = new V(4); (a != b) ? "ne" : "eq";')).toBe('ne');
});

test('operators: an equality is checked by the operator of its left operand', () => {
  const V = 'class V { operator==(rhs: uint8): boolean { return true; } } const v = new V(); ';
  expect(observeScript(`${V}v == 'a';`)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(observeScript(`${V}v != 300;`)).toMatchObject({ bodyEntered: false, errorClass: 'StaticTypeError' });
  expect(evaluated(`${V}String(v == 5);`)).toBe('true');
  expect(evaluated(`${V}String('a' == v);`)).toBe('false');
});

test('operators: strict equality does not dispatch to operator==', () => {
  // === keeps reference semantics even when operator== is declared
  expect(evaluated('class V { constructor(x) { this.x = x; } operator==(rhs) { return true; } } let a = new V(3); let b = new V(3); (a === b) ? "same" : "diff";')).toBe('diff');
});

// -- Unary operators ----------------------------------------------------------
test('operators: operator-() makes unary minus negate', () => {
  // `operator-(): Vector4`, so `-v` negates.
  expect(evaluated('class V { constructor(x) { this.x = x; } operator-() { return new V(0 - this.x); } } let v = new V(3); let r = -v; String(r.x);')).toBe('-3');
});

test('operators: a unary operator does not collide with the binary of the same symbol', () => {
  // operator-() (0 params) and operator-(rhs) (1 param) are distinct: unary minus
  // negates while binary minus subtracts.
  const klass = 'class V { constructor(x) { this.x = x; } operator-() { return new V(0 - this.x); } operator-(rhs) { return new V(this.x - rhs.x); } } ';
  expect(evaluated(`${klass}let a = new V(3); String((-a).x);`)).toBe('-3');
  expect(evaluated(`${klass}let a = new V(7); let b = new V(2); String((a - b).x);`)).toBe('5');
});

test('operators: operator!() makes logical not dispatch', () => {
  expect(evaluated('class B { constructor(b) { this.b = b; } operator!() { return !this.b; } } let t = new B(true); (!t) ? "yes" : "no";')).toBe('no');
  expect(evaluated('class B { constructor(b) { this.b = b; } operator!() { return !this.b; } } let f = new B(false); (!f) ? "yes" : "no";')).toBe('yes');
});

test('operators: operator~() and operator+() dispatch', () => {
  expect(evaluated('class N { constructor(x) { this.x = x; } operator~() { return new N(~this.x); } } let n = new N(5); String((~n).x);')).toBe('-6');
  expect(evaluated('class P { constructor(x) { this.x = x; } operator+() { return this.x; } } let p = new P(42); String(+p);')).toBe('42');
});

test('operators: a unary operator on a plain value keeps the built-in meaning', () => {
  // no operator declared, so the numeric fallback applies
  expect(evaluated('let x = 5; String(-x);')).toBe('-5');
  expect(evaluated('class V { constructor(x) { this.x = x; } operator-() { return new V(0 - this.x); } } let a = new V(4); String((-(-a)).x);')).toBe('4');
});

// -- Increment and decrement --------------------------------------------------
test('operators: prefix ++ dispatches and yields the updated value', () => {
  const klass = 'class C { constructor(n) { this.n = n; } operator++() { return new C(this.n + 1); } } ';
  expect(evaluated(`${klass}let a = new C(5); let b = ++a; String(b.n);`)).toBe('6');
  expect(evaluated(`${klass}let a = new C(5); ++a; String(a.n);`)).toBe('6');
});

test('operators: postfix ++ dispatches and yields the original value', () => {
  const klass = 'class C { constructor(n) { this.n = n; } operator++() { return new C(this.n + 1); } } ';
  expect(evaluated(`${klass}let a = new C(5); let b = a++; String(b.n);`)).toBe('5');
  expect(evaluated(`${klass}let a = new C(5); a++; String(a.n);`)).toBe('6');
});

test('operators: prefix and postfix -- dispatch', () => {
  const klass = 'class C { constructor(n) { this.n = n; } operator--() { return new C(this.n - 1); } } ';
  expect(evaluated(`${klass}let a = new C(5); String((--a).n);`)).toBe('4');
  expect(evaluated(`${klass}let a = new C(5); let b = a--; String(b.n);`)).toBe('5');
});

test('operators: ++ on a plain number keeps the built-in meaning', () => {
  expect(evaluated('let x = 5; x++; String(x);')).toBe('6');
});

// -- Compound assignment ------------------------------------------------------
test('operators: compound assignment desugars through the binary operator', () => {
  // With only operator+ declared, `a += b` evaluates `a + b` and stores it.
  const klass = 'class V { constructor(n) { this.n = n; } operator+(rhs) { return new V(this.n + rhs.n); } } ';
  expect(evaluated(`${klass}let a = new V(5); let b = new V(3); a += b; String(a.n);`)).toBe('8');
  expect(evaluated(`${klass}let a = new V(1); let b = new V(2); a += b; a += b; String(a.n);`)).toBe('5');
});

test('operators: compound *= and -= desugar through their binary operators', () => {
  expect(evaluated('class V { constructor(n) { this.n = n; } operator*(rhs) { return new V(this.n * rhs.n); } } let a = new V(5); let b = new V(3); a *= b; String(a.n);')).toBe('15');
  expect(evaluated('class V { constructor(n) { this.n = n; } operator-(rhs) { return new V(this.n - rhs.n); } } let a = new V(9); let b = new V(4); a -= b; String(a.n);')).toBe('5');
});

test('operators: an explicit operator+= updates in place and returns the result', () => {
  // The design mutates `this` and returns it, so an alias sees the update.
  const klass = 'class V { constructor(n) { this.n = n; } operator+=(rhs) { this.n += rhs.n; return this; } } ';
  expect(evaluated(`${klass}let a = new V(5); let b = new V(3); a += b; String(a.n);`)).toBe('8');
  expect(evaluated(`${klass}let a = new V(5); let alias = a; let b = new V(3); a += b; String(alias.n);`)).toBe('8');
});

test('operators: an explicit compound assignment works on a `const` binding', () => {
  // #sec-user-defined-operators: a compound assignment a class declares is invoked as a method call on the
  // left operand, and the assignment target is not written. The binding itself is never reassigned, so it
  // works on `const` bindings, and the value of `a += b` is whatever the operator returns, allowing operators
  // to return `this` for chaining. Writing the operator's result back to the reference would make `a += b` a
  // reassignment, so a `const` binding would throw "Assignment to constant variable" - the one case this form
  // exists for. It matters most for a value type, which uses this form precisely to update in place and whose
  // bindings are usually `const`.
  const klass = 'class V { constructor(n) { this.n = n; } operator+=(rhs) { this.n += rhs.n; return this; } } ';
  expect(evaluated(`${klass}const a = new V(5); const b = new V(3); a += b; String(a.n);`)).toBe('8');
  // It chains, and the value of the expression is whatever the operator returns.
  expect(evaluated(`${klass}const a = new V(1); const b = new V(2); a += b; a += b; String(a.n);`)).toBe('5');
  expect(evaluated(`${klass}const a = new V(1); const b = new V(4); String((a += b).n);`)).toBe('5');
  // A field or an element is a target as much as a binding is.
  expect(evaluated(`${klass}const holder = { v: new V(1) }; const b = new V(6); holder.v += b; String(holder.v.n);`)).toBe('7');
});

test('operators: the DESUGARED form still reassigns, so it still needs a `let`', () => {
  // The difference is the author's, not the caller's. `operator+` returns a NEW
  // value, so `a += b` is genuinely `a = a + b` and the binding is written; an
  // explicit `operator+=` updates the receiver and the binding is left alone.
  // Both halves are asserted here so the distinction cannot quietly collapse.
  const klass = 'class W { constructor(n) { this.n = n; } operator+(rhs) { return new W(this.n + rhs.n); } } ';
  expect(evaluated(`${klass}let a = new W(5); let b = new W(3); a += b; String(a.n);`)).toBe('8');
  expectThrownKind(`${klass}const a = new W(5); const b = new W(3); a += b;`, 'TypeError');
});

test('operators: an explicit operator+= takes precedence over the operator+ desugar', () => {
  // operator+ would add 100; the explicit operator+= is chosen instead.
  const klass = 'class W { constructor(n) { this.n = n; } operator+(rhs) { return new W(this.n + rhs.n + 100); } operator+=(rhs) { this.n += rhs.n; return this; } } ';
  expect(evaluated(`${klass}let a = new W(5); let b = new W(3); a += b; String(a.n);`)).toBe('8');
});

// -- The untyped path is unaffected -------------------------------------------
test('operators: objects without an operator keep default behaviour', () => {
  expect(evaluated('let a = {}; let b = {}; (a == b) ? "eq" : "ne";')).toBe('ne');
  expect(evaluated('const r = {} + 1; typeof r;')).toBe('string');
});

// -- An operator declared only by the right operand is reported ----------------
const V_MUL = 'class V { constructor(x) { this.x = x; } operator*(rhs) { return new V(this.x * 2); } operator+(rhs) { return new V(99); } } ';
const C_CMP = 'class C { constructor(x) { this.x = x; } operator<(rhs) { return true; } operator==(rhs) { return true; } } ';

test('operators: a value on the left that is not an object does not reach the right operand operator, and says so', () => {
  // Target: `2 * v` dispatches to the object's operator through a `primitive`
  // block on the number type. That block belongs to the primitive metadata
  // extension and is not implemented, so dispatch still keys on the left operand.
  // What the expression must not do is quietly coerce and answer anyway, which is
  // what it did before: a NaN here, and for `+` a concatenated string.
  expectThrown(V_MUL + 'let v = new V(3); 2 * v;');
  expectThrown(V_MUL + 'let v = new V(3); (2 := uint32) * v;');
  expectThrown(V_MUL + 'let v = new V(3); 2 + v;');
  // a compound assignment desugars to the binary operator and is reported too
  expectThrown(V_MUL + 'let v = new V(3); let x = 2; x *= v;');
  // the relational and equality operators key on the left operand in the same way
  expectThrown(C_CMP + 'let c = new C(1); 2 < c;');
  expectThrown(C_CMP + 'let c = new C(1); 2 == c;');
  expectThrown(C_CMP + 'let c = new C(1); 2 != c;');
  // the report names the operator and why it was not reached
  expect(evaluated(V_MUL + 'let v = new V(3); let m = ""; try { 2 * v; } catch (e) { m = String(e.message.includes("dispatch keys on the left operand")); } m;')).toBe('true');
});

test('operators: reporting the right operand case leaves every neighbouring case alone', () => {
  // the ordinary direction still dispatches
  expect(evaluated(V_MUL + 'let v = new V(3); String((v * 2).x);')).toBe('6');
  expect(evaluated(C_CMP + 'let c = new C(1); String(c < 2);')).toBe('true');
  // an object that declares no operator for this operation keeps its ordinary
  // JavaScript meaning, coercion and all
  expect(evaluated(V_MUL + 'let v = new V(3); String(2 - v);')).toBe('NaN');
  expect(evaluated('String(2 * {});')).toBe('NaN');
  expect(evaluated('let o = { valueOf() { return 5; } }; String(2 * o);')).toBe('10');
  // a String on the left keeps concatenation and string comparison, which are the
  // defined meanings there and may well be what the program wants
  expect(evaluated(V_MUL + 'let v = new V(3); ("a" + v).slice(0, 1);')).toBe('a');
  expect(evaluated(C_CMP + 'let c = new C(1); String("a" < c);')).toBe('false');
});

test('a `primitive` block declares operators on a primitive, and closes scalar-on-the-left', () => {
  // #sec-primitive-operator-blocks. The declaration PARSED and evaluated to
  // nothing before this, so a program could declare an operator, get no error,
  // and get no behaviour - which reads as support and is the worst of the
  // three outcomes.
  const decl = 'class V { constructor(x) { this.x = x; } operator *(rhs: number): V { return new V(this.x * rhs); } } '
    + 'primitive number { operator *(rhs: V): V { return new V(this * rhs.x); } } const v = new V(3); ';
  // The design closes scalar-on-the-left with a block on the number type: the
  // block REPLACES the diagnostic below with dispatch rather than deleting
  // it.
  expect(evaluated(`${decl} String((2 * v).x);`)).toBe('6');
  expect(evaluated(`${decl} String((v * 2).x);`)).toBe('6');
  // "where no definition with a body matches, the primitive operation runs" -
  // and MATCHING is on the right operand against the parameter type. Without
  // that test a block on `number` would capture every multiplication in the
  // program and fail on its own parameter.
  expect(evaluated(`${decl} String(3 * 2);`)).toBe('6');
  expect(evaluated(`${decl} String(3 + 2);`)).toBe('5');
  // "An operator body evaluates on raw values: no operator declared by any
  // block is re-entered within one." The class operator's body multiplies two
  // plain numbers, which without the rule dispatches back into the block.
  expect(evaluated(`${decl} String((v * 2).x + (2 * v).x);`)).toBe('12');
  // The diagnostic still fires where nothing declares the left operand's side.
  expectThrownKind('class W { operator *(rhs: number): W { return this; } } const w = new W(); 2 * w;', 'TypeError');
});

test('a primitive block may declare an implicit cast into a parameterization', () => {
  // #sec-primitive-operator-blocks: "Such a declaration may also define an
  // IMPLICIT CAST operator, written as an operator whose name is a
  // parameterization of the primitive, which supplies the conversion ... from
  // the bare primitive into a parameterization. At a boundary, one is invoked
  // for each meta type the required metadata constrains and the supplied
  // value's does not, AND ITS ABSENCE IS WHY SUCH A BOUNDARY IS OTHERWISE A
  // TYPE ERROR: `const v: Velocity = 10;` compiles exactly where `number`
  // declares a cast into the dimensions meta type."
  //
  // That sentence is asserted in both directions, because half of it is the
  // feature and the other half is what must not change.
  const dim = 'type Dim = { m: number, s: number }; '
    + 'meta Dim { default = { m: 0, s: 0 }; subtype(a, b) { return a.m === b.m && a.s === b.s; } validate(v, c) { return true; } } '
    + 'type Velocity = float64.<{ m: 1, s: -1 }>; ';
  const cast = 'primitive float64 { operator float64.<{ m: 1, s: -1 }>(): float64.<{ m: 1, s: -1 }> { return this; } } ';
  expect(evaluated(`${dim}${cast} let v: Velocity = 10; String(Number(v));`)).toBe('10');
  // WITHOUT the cast the same boundary is a type error, which is what makes a
  // brand a brand.
  expectThrown(`${dim} let v: Velocity = 10;`);
  // The value crosses AS the parameterization, not as a bare number beside it.
  expect(evaluated(`${dim}${cast} let v: Velocity = 10; String(v is Velocity);`)).toBe('true');

  // A cast is a way IN, not a way PAST: its result crosses the boundary as any
  // other value does, so a `validate` hook still judges it.
  const bounded = 'type B = { m: number }; '
    + 'meta B { default = { m: 0 }; subtype(a, b) { return a.m === b.m; } validate(v, c) { return Number(v) >= 0; } } '
    + 'primitive float64 { operator float64.<{ m: 1 }>(): float64.<{ m: 1 }> { return this; } } ';
  expect(evaluated(`${bounded} let a: float64.<{ m: 1 }> = 5; String(Number(a));`)).toBe('5');
  // Refused either statically or at the boundary - what matters is that the
  // cast did not admit it, so the kind is not pinned here.
  expectThrown(`${bounded} let b: float64.<{ m: 1 }> = -5;`);

  // "An operator body evaluates on RAW VALUES: no operator declared by any
  // block is re-entered within one." A cast body returning `this` returns the
  // bare value, and checking that return against the cast's own target would
  // re-enter the crossing it defines - which is what happened before the rule
  // was applied here, and it failed inside the body rather than at the
  // boundary. The declared type names what the result BECOMES; the body
  // computes, the target converts.
  expect(evaluated(`${dim}${cast} let v: Velocity = 10; String(Reflect.typeOf(v) === Velocity);`)).toBe('true');
  // The BOUNDS spelling, `uint8.<{ bounds: 1..=6 }>` (#sec-primitive-metadata), which reaches a boundary the
  // dimensions case above cannot: a singleton range is a type with one value, so it is where "a cast is a way
  // in, not a way past" a constraint is sharpest.
  const nb = 'type NB = { bounds?: RangeBounds.<any> }; '
    + 'meta NB { default = {}; '
    + 'subtype(a, b) { if (b.bounds === undefined) return true; if (a.bounds === undefined) return false; return b.bounds.contains(a.bounds); } '
    + 'validate(v, c) { return c.bounds === undefined || c.bounds.contains(Number(v)); } } ';
  const dieCast = 'primitive uint32 { operator uint32.<{ bounds: 1..=6 }>(): uint32.<{ bounds: 1..=6 }> { return this; } } ';
  expect(evaluated(`${nb}${dieCast} type Die = uint32.<{ bounds: 1..=6 }>; let v: Die = 3; String(Number(v));`)).toBe('3');
  expectThrown(`${nb}${dieCast} type Die = uint32.<{ bounds: 1..=6 }>; let v: Die = 9;`);
  // A singleton range narrows a member of the base - the spelling that works for `{ a: uint32 } & { a: 5 }`,
  // since a written numeric literal keeps base `number` (#sec-literal-types).
  const fiveCast = 'primitive uint32 { operator uint32.<{ bounds: 5..=5 }>(): uint32.<{ bounds: 5..=5 }> { return this; } } ';
  expect(evaluated(`${nb}${fiveCast} type Five = uint32.<{ bounds: 5..=5 }>;`
    + ' type T = { a: uint32 } & { a: Five }; let v: T = { a: 5 }; String(Number(v.a));')).toBe('5');

  // A body that COMPUTES rather than returning `this` is unaffected by the
  // unwrapping the plain form needs.
  const computing = 'type D2 = { m: number }; '
    + 'meta D2 { default = { m: 0 }; subtype(a, b) { return a.m === b.m; } validate(v, c) { return true; } } '
    + 'primitive float64 { operator float64.<{ m: 2 }>(): float64.<{ m: 2 }> { return Number(this) * 2; } } ';
  expect(evaluated(`${computing} let d: float64.<{ m: 2 }> = 4; String(Number(d));`)).toBe('8');
});

test('a cast into a meta type that defines no validate admits the crossing', () => {
  // The case every fixture above is blind to: each of them gives its meta type a `validate` returning true,
  // and a dimensions meta type defines none - dimensions constrain type compatibility, not value ranges. So
  // the sentence those fixtures assert, "`const v: Velocity = 10;` compiles exactly where `number` declares a
  // cast into the dimensions meta type", was passing only in the variant where `validate` exists.
  // #sec-primitive-metadata, ConvertParameterization's second way through: "Set _v_ to the result of applying
  // that operator to _v_. IF _M_ DEFINES `validate` and it does not hold of _v_ and _tp_, throw" - the hook is
  // conditioned on definedness. Asking membership instead would re-apply the brand rule, which is a rule about
  // BARE values, to a value that had just crossed.
  const dim = 'type Dim = { m: number, s: number }; '
    + 'meta Dim { default = { m: 0, s: 0 }; subtype(a, b) { return a.m === b.m && a.s === b.s; } } ';
  const cast = 'primitive float64 { operator float64.<{ m: 1, s: -1 }>(): float64.<{ m: 1, s: -1 }> { return this; } } ';
  const velocity = 'type Velocity = float64.<{ m: 1, s: -1 }>; ';
  expect(evaluated(`${dim}${velocity}${cast} let v: Velocity = 10; String(Number(v));`)).toBe('10');
  // Without the cast the same boundary is still a type error: the crossing is
  // what a brand requires, and nothing here weakens that.
  expectThrown(`${dim}${velocity} let v: Velocity = 10;`);
  // The crossing also holds at RUN TIME, where the value arrives untyped.
  expect(evaluated(`${dim}${velocity}${cast} let a: any = 10; let v: Velocity = a; String(Number(v));`)).toBe('10');

  // A value that crossed IS of the type afterwards - #sec-isoftype's first
  // step, "If IsSubtype(RuntimeTypeOf(value), _t_, «») is *true*, return
  // *true*", which was absent. Without it the binding held a Velocity that
  // `is Velocity` denied and no Velocity parameter would take, since the
  // judgment answers *false* for a meta type defining no `validate`.
  expect(evaluated(`${dim}${velocity}${cast} let v: Velocity = 10; String(v is Velocity);`)).toBe('true');
  expect(evaluated(`${dim}${velocity}${cast} let v: Velocity = 10; `
    + 'function f(p: Velocity) { return Number(p); } String(f(v));')).toBe('10');
  // A BARE value is still not a member: the crossing is what makes one, and
  // membership must not start admitting what only a cast may admit.
  expect(evaluated(`${dim}${velocity}${cast} String(10 is Velocity);`)).toBe('false');

  // A cast is a way IN, not a way past. Where the meta type DOES define
  // `validate`, the cast's result still faces it.
  const bounded = 'type Bnd = { lo: number }; '
    + 'meta Bnd { default = { lo: -Infinity }; subtype(a, b) { return a.lo >= b.lo; } validate(v, c) { return Number(v) >= c.lo; } } '
    + 'type NonNeg = float64.<{ lo: 0 }>; '
    + 'primitive float64 { operator float64.<{ lo: 0 }>(): float64.<{ lo: 0 }> { return this; } } ';
  expect(evaluated(`${bounded} let a: NonNeg = 5; String(Number(a));`)).toBe('5');
  expectThrown(`${bounded} let b: NonNeg = -5;`);
  expectThrown(`${bounded} let a: any = -5; let b: NonNeg = a;`);
});

test('a parameterized primitive block declares operators per parameterization', () => {
  // #sec-primitive-operator-blocks: "A declaration of the form `primitive` _T_
  // _P_ `{` ... `}`, where ... _P_ is an optional TypeParameters constrained by
  // a meta type, declares operators on _T_ FOR EACH PARAMETERIZATION ITS
  // PARAMETERS ADMIT."
  //
  // Dimensional analysis at its smallest: the block's parameter binds from the
  // RECEIVER, so `operator +(rhs: float64.<D>): float64.<D>` admits an operand
  // of the receiver's own parameterization and nothing else, and the result
  // carries the same metadata.
  const dim = 'type Dim = { m: number }; '
    + 'meta Dim { default = { m: 0 }; subtype(a, b) { return a.m === b.m; } validate(v, c) { return true; } } '
    + 'primitive float64 <const D: Dim> { operator +(rhs: float64.<D>): float64.<D> { return this + rhs; } } '
    + 'const a = (3 := float64.<{ m: 1 }>); ';
  expect(evaluated(`${dim} const b = (4 := float64.<{ m: 1 }>); const c = a + b; String(Number(c));`)).toBe('7');
  expect(evaluated(`${dim} const b = (4 := float64.<{ m: 1 }>); const c = a + b; String(c is float64.<{ m: 1 }>);`)).toBe('true');
  // THE ASSERTION THAT MATTERS. The sum of two same-dimension values is the
  // same NUMBER as the sum of two mismatched ones, so a test that only adds
  // matching values proves nothing about whether the parameterization does any
  // work - plain arithmetic gives 7 either way.
  expect(evaluated(`${dim} const d: any = (5 := float64.<{ m: 2 }>); try { const e = a + d; "no"; } catch (x) { "caught"; }`)).toBe('caught');
  expect(evaluated(`${dim} try { const f = a + 2; "no"; } catch (x) { "caught"; }`)).toBe('caught');
  // The result must be USABLE as its parameterization, not merely computed:
  // without the return-annotation exemption for a primitive-block operator the
  // body's own return re-resolves `float64.<D>` outside the frame that binds D,
  // and the whole expression throws.
  expect(evaluated(`${dim} const b = (4 := float64.<{ m: 1 }>); const c = a + b; const g = c + b; String(Number(g));`)).toBe('11');
});

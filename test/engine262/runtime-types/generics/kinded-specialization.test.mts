import { test, expect } from 'vitest';
import { evaluated, evaluatedSequence, expectThrown, observeScript } from '../harness.mts';

/**
 * A class applied to a HIGHER-KINDED argument specializes, and two such
 * applications are distinct types.
 *
 * #sec-higher-kinded-parameters: "Specialization substitutes a bound declaration
 * for the parameter and then applies it, so a specialized type contains no
 * higher-kinded parameter and the resulting application is an ordinary one. Two
 * applications binding different declarations are distinct types on the same
 * terms as any other pair of applications, and interning follows from that with
 * no rule of its own."
 *
 * The engine did neither. A class with a kinded parameter was EXCLUDED from
 * specialization, on a comment reasoning that a kinded argument "is not
 * resolvable as a type... the nominal instantiation below carries such arguments as
 * it always has". The second half was false: `Reflect.typeOf(new B.<Identity>())`
 * reported bare `B`, so every kinded application of one class was the same type
 * at run time - which the clause forbids in as many words.
 *
 * Check both phases. An annotation can hide missing declaration identity in
 * an inferred const, and a late admission failure can hide a missed mismatch.
 */

const ID = 'type Id<T: type> = T; type Wrap<T: type> = [1].<T>; ';
const B = 'class B<W<_>: type> {} ';

test('a kinded application specializes', () => {
  // The instance is not the base class's: it has the specialization's prototype,
  // which is what carries the methods bound to this application.
  expect(evaluated(`${B} String(Object.getPrototypeOf(new B.<Identity>()) === B.prototype);`)).toBe('false');
  expect(evaluated(`${B} String(Reflect.typeOf(new B.<Identity>()));`)).toBe('B.<Identity>');
});

test('a value\'s type is the annotation\'s type', () => {
  expect(evaluated(`${B} String(type B.<Identity>);`)).toBe('B.<Identity>');
  // The annotation side was always right; this is the side that was not.
  expect(evaluated(`${B} String(Reflect.typeOf(new B.<Identity>()) === (type B.<Identity>));`)).toBe('true');
});

test('two applications binding different declarations are distinct', () => {
  // The clause's own sentence, as a test. This answered *true* before the fix -
  // both collapsed to the unspecialized base.
  expect(evaluated(`${ID}${B} String(Reflect.typeOf(new B.<Id>()) === Reflect.typeOf(new B.<Wrap>()));`)).toBe('false');
  expect(evaluated(`${ID}${B} String((type B.<Id>) === (type B.<Wrap>));`)).toBe('false');
});

test('the receiving annotation and the constructed specialization agree', () => {
  expect(evaluated(`${ID}${B} const b: B.<Id> = new B.<Id>(); "ok";`)).toBe('ok');
  expectThrown(`${ID}${B} const b: B.<Wrap> = new B.<Id>();`, '"B.<Id>" is not assignable to "B.<Wrap>"');
  // A bare construction at an annotated position constructs the annotation's
  // specialization (#sec-constructing-a-generic-class): `new B()` at `B.<Id>` is `new B.<Id>()`.
  expect(evaluated(`${ID}${B} const b: B.<Id> = new B(); String(Reflect.typeOf(b));`)).toBe('B.<Id>');
});

test('value and type arguments are unchanged', () => {
  // The controls. A fix that reached these would be changing what was already
  // correct: only the kinded case was ever wrong.
  expect(evaluated('class G<N: uint32> { b: [N].<uint8>; } String(Reflect.typeOf(new G.<4>()));')).toBe('G.<4>');
  expect(evaluated('value class P<T: type extends value> { v: T; } String(Reflect.typeOf(new P.<uint8>()));')).toBe('P.<uint.<8>>');
});

test('kinded argument validation is unchanged', () => {
  // Specializing over a kinded argument must not weaken what may BE one. Both
  // messages come from `badKindedArgument`, which the annotation path has always
  // called and which the specializer now reaches the same arguments through.
  expectThrown(`type Two<A: type, C: type> = A; ${B} let b: B.<Two>;`,
    '"Two" takes "2" type arguments; "W" expects one taking "1"');
  expectThrown(`${B} let b: B.<uint8>;`,
    '"uint.<8>" is not a generic declaration; "W" expects one taking "1"');
  expect(evaluated(`type One<A: type> = A; ${B} let b: B.<One>; "ok";`)).toBe('ok');
});

test.each(['B', 'X', '(X)', 'Y'])('a kinded argument belongs to the proved target %s', (target) => {
  const source = `${ID}${B} const X = B; const Y = X; const b: B.<Wrap> = new ${target}.<Id>();`;
  expect(observeScript(source)).toMatchObject({
    bodyEntered: false, errorClass: 'StaticTypeError',
    diagnostic: { code: 'RT_ASSIGNABILITY', arguments: ['"B.<Id>"', '"B.<Wrap>"'] },
  });
});

test('kinded argument positions follow the parameter names', () => {
  expect(observeScript(`${ID} class Pair<W<_>: type, T: type> {}
    const X = Pair; const b: Pair.<T: string, W: Wrap> = new X.<T: string, W: Id>();`)).toMatchObject({
    bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY', arguments: ['"Pair.<Id, string>"', '"Pair.<Wrap, string>"'] },
  });
  expect(evaluated(`${ID}${B} const X = B; const b: B.<Id> = new X.<W: Id>(); String(Reflect.typeOf(b));`)).toBe('B.<Id>');
});

test('a kinded argument does not hide writes from specialization', () => {
  expect(evaluated(`${ID}
    let count = 0;
    class A {}
    class B<W<_>: type> { static { count++; A = class { constructor(x) {} }; } }
    const b: B.<Id> = new B.<Id>();
    new A(1);
    String(count);
  `)).toBe('1');
});

test('an inferred application closes the declaration argument through its own binding', () => {
  expect(evaluated(`${ID}${B}
    const X = B;
    B = class<U: type> {};
    const x = new X.<Id>();
    String(Reflect.typeOf(x) === (type B.<Id>));
  `)).toBe('true');
  expect(evaluated(`${B} const a = new B.<Identity>(); String(Reflect.typeOf(a) === (type B.<Identity>));`)).toBe('true');
  expect(evaluatedSequence([ID, `${B} const a = new B.<Id>(); String(Reflect.typeOf(a));`])).toBe('B.<Id>');
  expect(evaluated(`${B}${ID} const X = B; const a = new X.<Id>(); String(Reflect.typeOf(a));`)).toBe('B.<Id>');
  expect(observeScript(`${ID}${B} const X = B; const a = new X.<Id>(); const b: B.<Wrap> = a;`))
    .toMatchObject({ bodyEntered: false, diagnostic: { code: 'RT_ASSIGNABILITY', arguments: ['"B.<Id>"', '"B.<Wrap>"'] } });
});

test('two evaluations of a local alias keep distinct captures and share within the activation', () => {
  expect(evaluated(`${B}
    function make<T: type>() {
      type Local<X: type> = [T, X];
      const x = new B.<Local>();
      const y = new B.<Local>();
      if (Reflect.typeOf(x) !== Reflect.typeOf(y)) throw 1;
      return Reflect.typeOf(x);
    }
    String(make.<string>() === make.<uint8>());
  `)).toBe('false');
});

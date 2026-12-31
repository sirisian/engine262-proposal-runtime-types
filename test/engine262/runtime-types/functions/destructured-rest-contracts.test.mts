import { expect, test } from 'vitest';
import { expectStaticTypeError, ok, evaluated } from '../harness.mts';

// #sec-type-annotations

test("destructured rest contract", () => {
  expectStaticTypeError("function unused(...{ 0: x }: [uint8]) {\n  let text: string = x;\n}");
});

test("rest object direct control", () => {
  expectStaticTypeError("function unused({0:x}:[uint8]){let s:string=x;}");
});

test("rest object named control", () => {
  expectStaticTypeError("function unused(...xs:[uint8]){let s:string=xs[0];}");
});

test("rest object missing argument", () => {
  expectStaticTypeError("function unused(...{0:x}:[uint8]){}unused();");
});

test("rest object explicit member", () => {
  expectStaticTypeError("function unused(...{0:x:uint8}:[uint8]){let s:string=x;}");
});

test("rest object tuple good", () => {
  expect(ok("function unused(...{0:x}:[uint8]){let s:uint8=x;}")).toBe(true);
});

test("rest object tuple any", () => {
  expect(ok("function unused(...{0:x}:[any]){let s:string=x;}")).toBe(true);
});

test("converts collected tuple elements before an object pattern", () => {
  expect(evaluated("function f(...{0:x}:[uint8]){return String(Reflect.typeOf(x));}f(1);")).toBe("uint.<8>");
});

test("enforces erased calls to a patterned rest", () => {
  expect(evaluated("function f(...{0:x}:[uint8]){}const erased:any=f;try{erased(\"bad\");}catch(e){e.constructor.name;}")).toBe("TypeError");
});

test("checks rest pattern names in arrows", () => {
  expectStaticTypeError("const f=(...{0:x}:[uint8])=>{let s:string=x;};");
});

// #sec-type-annotations: an annotation on the pattern types each name taken
// out of it, an array's names by its element type, checked where each is
// bound. Without one a name has the type that the array gives, unless this
// source replaces its iterator (#sec-static-iteration-contribution).
test("a pattern types its names, with an annotation and without", () => {
  expectStaticTypeError("function f(...[x]:[].<uint8>){let s:string=x;}");
  expectStaticTypeError("function f(...r:[].<uint8>){const [x] = r; let s:string=x;}");
  expect(ok("function f(...r:[].<uint8>){r[Symbol.iterator] = function* () { yield 's'; }; const [x] = r; let s:string=x;}")).toBe(true);
});

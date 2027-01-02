import {
  Value, wellKnownSymbols, Descriptor, PrivateName, UndefinedValue, JSStringValue, type PropertyKeyValue, ObjectValue, BooleanValue,
} from '../value.mts';
import {
  Q, X,
} from '../completion.mts';
import { currentTypeParameterFrame } from '../type-system/runtime.mts';
import { RegisterIterationMethod } from '../type-system/iteration-construction.mts';
import { OutOfRange } from '../utils/language.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { PlainEvaluator } from '../evaluator.mts';
import { ClassElementDefinitionRecord, DefineMethod, Evaluate_PropertyName } from './all.mts';
import { surroundingAgent, Throw, ForgetObjectPropertyContribution } from '#self';
import {
  OrdinaryObjectCreate,
  OrdinaryFunctionCreate,
  DefinePropertyOrThrow,
  MakeOverloadedFunction,
  functionHasAnnotations,
  SetFunctionName,
  MakeMethod,
  sourceTextMatchedBy,
  type FunctionObject,
  type GCMarker,
} from '#self';

const evaluatedMethodKeys = new WeakMap<ParseNode, Value | PrivateName>();

export function TakeEvaluatedMethodKey(node: ParseNode): Value | PrivateName | undefined {
  const key = evaluatedMethodKeys.get(node);
  evaluatedMethodKeys.delete(node);
  return key;
}

/** https://tc39.es/ecma262/#sec-privateelement-specification-type */
export interface PrivateElementRecord_Value {
  readonly Key: PrivateName;
  readonly Kind: 'method' | 'field';
  Value?: Value;
  readonly Getter?: undefined;
  readonly Setter?: undefined;
}
export interface PrivateElementRecord_Accessor {
  readonly Key: PrivateName;
  readonly Kind: 'accessor';
  Value?: Value;
  readonly Getter?: FunctionObject | UndefinedValue;
  readonly Setter?: FunctionObject | UndefinedValue;
}
export type PrivateElementRecord = PrivateElementRecord_Value | PrivateElementRecord_Accessor;
export const PrivateElementRecord = function PrivateElementRecord(value: PrivateElementRecord) {
  Object.setPrototypeOf(value, PrivateElementRecord.prototype);
  return value;
} as {
  (value: PrivateElementRecord): PrivateElementRecord;
  [Symbol.hasInstance](instance: unknown): instance is PrivateElementRecord;
};

// NON-SPEC
PrivateElementRecord.prototype.mark = function mark(m: GCMarker): void {
  m(this.Value);
  m(this.Get);
  m(this.Set);
};

// -decorator
// +decorator: remove this function
/** https://tc39.es/ecma262/#sec-definemethodproperty */
function* DefineMethodProperty(key: PropertyKeyValue | PrivateName, homeObject: ObjectValue, closure: FunctionObject, enumerable: BooleanValue): PlainEvaluator<PrivateElementRecord | undefined> {
  // 1. If key is a Private Name, then
  if (key instanceof PrivateName) {
    // a. Return PrivateElement { [[Key]]: key, [[Kind]]: method, [[Value]]: closure }.
    return PrivateElementRecord({
      Key: key,
      Kind: 'method',
      Value: closure,
    });
  } else { // 2. Else,
    // proposal-runtime-types: a class body that declares a name TWICE declares
    // its overloads, as a function scope does - FunctionDeclarationInstantiation
    // groups repeated function declarations and binds one overloaded function.
    // Here the second declaration simply redefined the property, so the first
    // arm was gone before resolution could see it: `m(a: uint8)` beside
    // `m(a: string)` answered the second for every argument, where the same two
    // functions dispatched correctly.
    //
    // The arms are merged as they are found, so a third declaration joins the
    // two already there rather than replacing them.
    let value: FunctionObject = closure;
    if (surroundingAgent.feature('runtime-types')) {
      // The OWN property only. A method a base class declared is not an overload
      // of one a subclass declares - an override replaces, which is what the
      // prototype chain means - so an inherited method must not be merged in.
      // Reading through the chain did exactly that, and `class D extends B`
      // redeclaring `m` reported the call as ambiguous between the two.
      const own = homeObject.properties?.get(key as PropertyKeyValue);
      const existing = own?.Value ?? Value.undefined;
      // Two members of one name with NO annotation between them are not an
      // overload set: they are one member declared twice, and the base language
      // says the later wins.
      //
      // `class C { m() { return 1; } m() { return 2; } }` and
      // `const o = { m() { return 1; }, m() { return 2; } }` are ordinary
      // JavaScript that evaluate to 2. Building an overloaded function from the
      // two made every call ambiguous - two arms with identical (absent)
      // parameter types and nothing to choose between them - so a program with no
      // types in it stopped running.
      //
      // The gate is the one `#sec-constructor-overloading` states for a
      // constructor: "The annotation is what admits the set." One annotation
      // across the pair is enough, so `m(a: uint8)` beside `m(a)` is still an
      // overload set.
      //
      // The class that `constructor` names on its prototype is no declaration of
      // a method, so a method with the computed name `['constructor']` replaces
      // it, and so does a method after a property that holds a built-in.
      const { ECMAScriptCode, IsClassConstructor, OverloadFunctions: members } = existing as {
        ECMAScriptCode?: unknown, IsClassConstructor?: Value, OverloadFunctions?: readonly Value[],
      };
      const declared = IsClassConstructor !== Value.true && (!!members || !!ECMAScriptCode);
      if (declared && existing !== closure
          && (members || functionHasAnnotations(existing as never) || functionHasAnnotations(closure as never))) {
        // A third same-named method joins the set FLAT - its members and the
        // new one - rather than nesting the set as a member, so the group is
        // one list of declarations, as a statement list's functions are
        // (`collectOverloadGroups`); a group holding a specialized case is
        // analyzed from that list.
        value = Q(yield* MakeOverloadedFunction(
          key instanceof JSStringValue ? key : Value(String(key)),
          members ? [...members, closure as Value] : [existing as Value, closure as Value],
        )) as FunctionObject;
      }
    }
    // a. Let desc be the PropertyDescriptor { [[Value]]: closure, [[Writable]]: true, [[Enumerable]]: enumerable, [[Configurable]]: true }.
    const desc = Descriptor({
      Value: value,
      Writable: Value.true,
      Enumerable: enumerable,
      Configurable: Value.true,
    });
    // b. Perform ? DefinePropertyOrThrow(homeObject, key, desc).
    Q(yield* DefinePropertyOrThrow(homeObject, key, desc));
    ForgetObjectPropertyContribution(homeObject, key);
    // c. Return empty.
    return undefined;
  }
}

/** Build descriptors on an unpublished holder. The closures already have the
 * real class home object, including for super and generator methods. */
export function* StagePartialMethod(holder: ObjectValue, member: ClassElementDefinitionRecord): PlainEvaluator<void> {
  const key = member.Key;
  if (key instanceof PrivateName) return Throw.TypeError('a partial class cannot add a private member');
  if (member.Kind === 'method') {
    Q(yield* DefineMethodProperty(key, holder, member.Value, Value.false));
  } else if (member.Kind === 'getter' || member.Kind === 'setter') {
    Q(yield* DefinePropertyOrThrow(holder, key, Descriptor({ Enumerable: Value.false, Configurable: Value.true,
      ...(member.Kind === 'getter' ? { Getter: member.Get } : { Setter: member.Set }) })));
  }
  return undefined;
}

// MethodDefinition :
//   ClassElementName `(` UniqueFormalParameters `)` `{` FunctionBody `}`
//   `get` ClassElementName `(` `)` `{` FunctionBody `}`
//   `set` ClassElementName `(` PropertySetParameterList `)` `{` FunctionBody `}`
// -decorator signature
function MethodDefinitionEvaluation_MethodDefinition(MethodDefinition: ParseNode.MethodDefinition, object: ObjectValue, enumerable: BooleanValue): PlainEvaluator<ClassElementDefinitionRecord>
// +decorator signature
function MethodDefinitionEvaluation_MethodDefinition(MethodDefinition: ParseNode.MethodDefinition, object: ObjectValue): PlainEvaluator<ClassElementDefinitionRecord>
function* MethodDefinitionEvaluation_MethodDefinition(MethodDefinition: ParseNode.MethodDefinition, object: ObjectValue, enumerable?: BooleanValue): PlainEvaluator<ClassElementDefinitionRecord | PrivateElementRecord | void> {
  switch (true) {
    case !!MethodDefinition.UniqueFormalParameters: {
      // 1. Let methodDef be ? DefineMethod of MethodDefinition with argument object.
      const methodDef = Q(yield* DefineMethod(MethodDefinition, object));
      evaluatedMethodKeys.set(MethodDefinition, methodDef.Key);
      // 2. Perform ! SetFunctionName(methodDef.[[Closure]], methodDef.[[Key]]).
      X(SetFunctionName(methodDef.Closure, methodDef.Key));
      // 3. Return ? DefineMethodProperty(methodDef.[[Key]], object, methodDef.[[Closure]], enumerable).
      if (enumerable) {
        return Q(yield* DefineMethodProperty(methodDef.Key, object, methodDef.Closure, enumerable));
      } else {
        return ClassElementDefinitionRecord({
          Key: methodDef.Key,
          Kind: 'method',
          Value: methodDef.Closure,
          Decorators: undefined,
        });
      }
    }
    case !!MethodDefinition.PropertySetParameterList: {
      const { ClassElementName, PropertySetParameterList, FunctionBody } = MethodDefinition;
      // 1. Let propKey be the result of evaluating ClassElementName.
      const propKey = Q(yield* Evaluate_PropertyName(ClassElementName));
      evaluatedMethodKeys.set(MethodDefinition, propKey);
      // 3. Let scope be the running execution context's LexicalEnvironment.
      const scope = surroundingAgent.runningExecutionContext.LexicalEnvironment;
      // 4. Let privateScope be the running execution context's PrivateEnvironment.
      const privateScope = surroundingAgent.runningExecutionContext.PrivateEnvironment;
      // 5. Let sourceText be the source text matched by MethodDefinition.
      const sourceText = sourceTextMatchedBy(MethodDefinition);
      // 6. Let closure be OrdinaryFunctionCreate(%Function.prototype%, sourceText, PropertySetParameterList, FunctionBody, non-lexical-this, scope, privateScope).
      const closure = OrdinaryFunctionCreate(surroundingAgent.intrinsic('%Function.prototype%'), sourceText, PropertySetParameterList, FunctionBody, 'non-lexical-this', scope, privateScope);
      // 7. Perform MakeMethod(closure, object).
      MakeMethod(closure, object);
      // 8. Perform SetFunctionName(closure, propKey, "get").
      SetFunctionName(closure, propKey, Value('set'));
      if (enumerable) {
        // 9. If propKey is a Private Name, then
        if (propKey instanceof PrivateName) {
        // a. Return PrivateElement { [[Key]]: propKey, [[Kind]]: accessor, [[Get]]: undefined, [[Set]]: closure }.
          return PrivateElementRecord({
            Key: propKey,
            Kind: 'accessor',
            Getter: Value.undefined,
            Setter: closure,
          });
        } else { // 10. Else,
        // a. Let desc be the PropertyDescriptor { [[Get]]: closure, [[Enumerable]]: enumerable, [[Configurable]]: true }.
          const desc = Descriptor({
            Setter: closure,
            Enumerable: enumerable,
            Configurable: Value.true,
          });
          // b. Perform ? DefinePropertyOrThrow(object, propKey, desc).
          Q(yield* DefinePropertyOrThrow(object, propKey, desc));
          ForgetObjectPropertyContribution(object, propKey);
          // c. Return empty.
          return undefined;
        }
      } else {
        return ClassElementDefinitionRecord({
          Key: propKey,
          Kind: 'setter',
          Set: closure,
          Decorators: undefined,
        });
      }
    }
    case !MethodDefinition.UniqueFormalParameters && !MethodDefinition.PropertySetParameterList: {
      const { ClassElementName, FunctionBody } = MethodDefinition;
      // 1. Let propKey be the result of evaluating ClassElementName.
      const propKey = Q(yield* Evaluate_PropertyName(ClassElementName));
      evaluatedMethodKeys.set(MethodDefinition, propKey);
      // 3. Let scope be the running execution context's LexicalEnvironment.
      const scope = surroundingAgent.runningExecutionContext.LexicalEnvironment;
      // 4. Let privateScope be the running execution context's PrivateEnvironment.
      const privateScope = surroundingAgent.runningExecutionContext.PrivateEnvironment;
      // 5. Let formalParameterList be an instance of the production FormalParameters : [empty].
      const formalParameterList: ParseNode.FormalParameters = [];
      // 6. Let sourceText be the source text matched by MethodDefinition.
      const sourceText = sourceTextMatchedBy(MethodDefinition);
      // 7. Let closure be OrdinaryFunctionCreate(%Function.prototype%, sourceText, formalParameterList, FunctionBody, non-lexical-this, scope, privateScope).
      const closure = OrdinaryFunctionCreate(surroundingAgent.intrinsic('%Function.prototype%'), sourceText, formalParameterList, FunctionBody, 'non-lexical-this', scope, privateScope);
      // 8. Perform MakeMethod(closure, object).
      MakeMethod(closure, object);
      // 9. Perform SetFunctionName(closure, propKey, "get").
      SetFunctionName(closure, propKey, Value('get'));
      if (enumerable) {
        // 10. If propKey is a Private Name, then
        if (propKey instanceof PrivateName) {
          return PrivateElementRecord({
            Key: propKey,
            Kind: 'accessor',
            Getter: closure,
            Setter: Value.undefined,
          });
        } else { // 11. Else,
          // a. Let desc be the PropertyDescriptor { [[Get]]: closure, [[Enumerable]]: enumerable, [[Configurable]]: true }.
          const desc = Descriptor({
            Getter: closure,
            Enumerable: enumerable,
            Configurable: Value.true,
          });
          // b. Perform ? DefinePropertyOrThrow(object, propKey, desc).
          Q(yield* DefinePropertyOrThrow(object, propKey, desc));
          ForgetObjectPropertyContribution(object, propKey);
          // c. Return empty.
          return undefined;
        }
      } else {
        return ClassElementDefinitionRecord({
          Key: propKey,
          Kind: 'getter',
          Get: closure,
          Decorators: undefined,
        });
      }
    }
    default:
      throw OutOfRange.nonExhaustive(MethodDefinition);
  }
}

/** https://tc39.es/ecma262/#sec-async-function-definitions-MethodDefinitionEvaluation */
//   AsyncMethod :
//     `async` ClassElementName `(` UniqueFormalParameters `)` `{` AsyncBody `}`
// -decorator signature
function MethodDefinitionEvaluation_AsyncMethod(AsyncMethod: ParseNode.AsyncMethod, object: ObjectValue, enumerable: BooleanValue): PlainEvaluator<PrivateElementRecord | void>
// +decorator signature
function MethodDefinitionEvaluation_AsyncMethod(AsyncMethod: ParseNode.AsyncMethod, object: ObjectValue): PlainEvaluator<ClassElementDefinitionRecord>
function* MethodDefinitionEvaluation_AsyncMethod(AsyncMethod: ParseNode.AsyncMethod, object: ObjectValue, enumerable?: BooleanValue): PlainEvaluator<ClassElementDefinitionRecord | PrivateElementRecord | void> {
  const { ClassElementName, UniqueFormalParameters, AsyncBody } = AsyncMethod;
  // 1. Let propKey be the result of evaluating ClassElementName.
  const propKey = Q(yield* Evaluate_PropertyName(ClassElementName));
  evaluatedMethodKeys.set(AsyncMethod, propKey);
  // 3. Let scope be the LexicalEnvironment of the running execution context.
  const scope = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  // 4. Let privateScope be the running execution context's PrivateEnvironment.
  const privateScope = surroundingAgent.runningExecutionContext.PrivateEnvironment;
  // 5. Let sourceText be the source text matched by AsyncMethod.
  const sourceText = sourceTextMatchedBy(AsyncMethod);
  // 6. Let closure be ! OrdinaryFunctionCreate(%AsyncFunction.prototype%, sourceText, UniqueFormalParameters, AsyncBody, non-lexical-this, scope, privateScope).
  const closure = X(OrdinaryFunctionCreate(surroundingAgent.intrinsic('%AsyncFunction.prototype%'), sourceText, UniqueFormalParameters, AsyncBody, 'non-lexical-this', scope, privateScope));
  // 7. Perform ! MakeMethod(closure, object).
  X(MakeMethod(closure, object));
  // 8. Perform ! SetFunctionName(closure, propKey).
  X(SetFunctionName(closure, propKey));
  if (enumerable) {
    // 9. Return ? DefineMethodProperty(propKey, object, closure, enumerable).
    return Q(yield* DefineMethodProperty(propKey, object, closure, enumerable));
  } else {
    return ClassElementDefinitionRecord({
      Key: propKey,
      Kind: 'method',
      Value: closure,
      Decorators: undefined,
    });
  }
}

function createGeneratorMethod(method: ParseNode.GeneratorMethod | ParseNode.OperatorDefinition, object: ObjectValue,
  propKey: PropertyKeyValue | PrivateName, UniqueFormalParameters: ParseNode.UniqueFormalParameters, GeneratorBody: ParseNode.GeneratorBody) {
  // 3. Let scope be the LexicalEnvironment of the running execution context.
  const scope = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  // 4. Let privateScope be the running execution context's PrivateEnvironment.
  const privateScope = surroundingAgent.runningExecutionContext.PrivateEnvironment;
  // 5. Let sourceText be the source text matched by GeneratorMethod.
  const sourceText = sourceTextMatchedBy(method);
  // 6. Let closure be ! OrdinaryFunctionCreate(%GeneratorFunction.prototype%, sourceText, UniqueFormalParameters, AsyncBody, non-lexical-this, scope, privateScope).
  const closure = X(OrdinaryFunctionCreate(surroundingAgent.intrinsic('%GeneratorFunction.prototype%'), sourceText, UniqueFormalParameters, GeneratorBody, 'non-lexical-this', scope, privateScope));
  // 7. Perform ! MakeMethod(closure, object).
  X(MakeMethod(closure, object));
  // 8. Perform ! SetFunctionName(closure, propKey).
  X(SetFunctionName(closure, propKey));
  // 9. Let prototype be OrdinaryObjectCreate(%GeneratorFunction.prototype.prototype%).
  const prototype = OrdinaryObjectCreate(surroundingAgent.intrinsic('%GeneratorFunction.prototype.prototype%'));
  // 10. Perform DefinePropertyOrThrow(closure, "prototype", PropertyDescriptor { [[Value]]: prototype, [[Writable]]: true, [[Enumerable]]: false, [[Configurable]]: false }).
  X(DefinePropertyOrThrow(closure, Value('prototype'), Descriptor({
    Value: prototype,
    Writable: Value.true,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  return closure;
}

/**
 * Keep the original body and its parent so that yields cross the
 * operator's declared element boundary.
 * https://sirisian.github.io/proposal-runtime-types/#sec-operator-declarations
 */
export function* DefineIterationOperator(method: ParseNode.OperatorDefinition, object: ObjectValue,
  first?: FunctionObject): PlainEvaluator<FunctionObject> {
  const key = wellKnownSymbols.iterator;
  const closure = createGeneratorMethod(method, object, key, [], method.GeneratorBody!);
  if (!first) Q(yield* DefineMethodProperty(key, object, closure, Value.false));
  const context = surroundingAgent.runningExecutionContext;
  RegisterIterationMethod(first ?? closure, closure, method.TypeAnnotation, {
    Environment: context.LexicalEnvironment, PrivateEnvironment: context.PrivateEnvironment,
    TypeParameterFrame: currentTypeParameterFrame(), Realm: context.Realm, ScriptOrModule: context.ScriptOrModule,
  });
  return first ?? closure;
}

/** https://tc39.es/ecma262/#sec-generator-function-definitions-runtime-semantics-propertydefinitionevaluation */
//   GeneratorMethod :
//     `*` ClassElementName `(` UniqueFormalParameters `)` `{` GeneratorBody `}`
function MethodDefinitionEvaluation_GeneratorMethod(GeneratorMethod: ParseNode.GeneratorMethod, object: ObjectValue, enumerable: BooleanValue): PlainEvaluator<PrivateElementRecord | void>
function MethodDefinitionEvaluation_GeneratorMethod(GeneratorMethod: ParseNode.GeneratorMethod, object: ObjectValue): PlainEvaluator<ClassElementDefinitionRecord>
function* MethodDefinitionEvaluation_GeneratorMethod(GeneratorMethod: ParseNode.GeneratorMethod, object: ObjectValue, enumerable?: BooleanValue): PlainEvaluator<ClassElementDefinitionRecord | PrivateElementRecord | void> {
  const { ClassElementName, UniqueFormalParameters, GeneratorBody } = GeneratorMethod;
  // 1. Let propKey be the result of evaluating ClassElementName.
  let propKey = yield* Evaluate_PropertyName(ClassElementName);
  propKey = Q(propKey);
  evaluatedMethodKeys.set(GeneratorMethod, propKey);
  const closure = createGeneratorMethod(GeneratorMethod, object, propKey, UniqueFormalParameters, GeneratorBody);
  if (enumerable) {
    // 11. Return ? DefineMethodProperty(propKey, object, closure, enumerable).
    return Q(yield* DefineMethodProperty(propKey, object, closure, enumerable));
  } else {
    return ClassElementDefinitionRecord({
      Key: propKey,
      Kind: 'method',
      Value: closure,
      Decorators: undefined,
    });
  }
}

/** https://tc39.es/ecma262/#sec-asyncgenerator-definitions-propertydefinitionevaluation */
//   AsyncGeneratorMethod :
//     `async` `*` PropertyName `(` UniqueFormalParameters `)` `{` AsyncGeneratorBody `}`
function MethodDefinitionEvaluation_AsyncGeneratorMethod(AsyncGeneratorMethod: ParseNode.AsyncGeneratorMethod, object: ObjectValue, enumerable: BooleanValue): PlainEvaluator<PrivateElementRecord | void>
function MethodDefinitionEvaluation_AsyncGeneratorMethod(AsyncGeneratorMethod: ParseNode.AsyncGeneratorMethod, object: ObjectValue): PlainEvaluator<ClassElementDefinitionRecord>
function* MethodDefinitionEvaluation_AsyncGeneratorMethod(AsyncGeneratorMethod: ParseNode.AsyncGeneratorMethod, object: ObjectValue, enumerable?: BooleanValue): PlainEvaluator<ClassElementDefinitionRecord | PrivateElementRecord | void> {
  const { ClassElementName, UniqueFormalParameters, AsyncGeneratorBody } = AsyncGeneratorMethod;
  // 1. Let propKey be the result of evaluating ClassElementName.
  let propKey = yield* Evaluate_PropertyName(ClassElementName);
  propKey = Q(propKey);
  evaluatedMethodKeys.set(AsyncGeneratorMethod, propKey);
  // 3. Let scope be the LexicalEnvironment of the running execution context.
  const scope = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  // 4. Let privateScope be the running execution context's PrivateEnvironment.
  const privateEnv = surroundingAgent.runningExecutionContext.PrivateEnvironment;
  // 5. Let sourceText be the source text matched by AsyncGeneratorMethod.
  const sourceText = sourceTextMatchedBy(AsyncGeneratorMethod);
  // 6. Let closure be ! OrdinaryFunctionCreate(%AsyncGeneratorFunction.prototype%, sourceText, UniqueFormalParameters, AsyncGeneratorBody, non-lexical-this, scope, privateScope).
  const closure = X(OrdinaryFunctionCreate(surroundingAgent.intrinsic('%AsyncGeneratorFunction.prototype%'), sourceText, UniqueFormalParameters, AsyncGeneratorBody, 'non-lexical-this', scope, privateEnv));
  // 7. Perform ! MakeMethod(closure, object).
  X(MakeMethod(closure, object));
  // 9. Perform ! SetFunctionName(closure, propKey).
  X(SetFunctionName(closure, propKey));
  // 9. Let prototype be OrdinaryObjectCreate(%AsyncGeneratorFunction.prototype.prototype%).
  const prototype = OrdinaryObjectCreate(surroundingAgent.intrinsic('%AsyncGeneratorFunction.prototype.prototype%'));
  // 10. Perform DefinePropertyOrThrow(closure, "prototype", PropertyDescriptor { [[Value]]: prototype, [[Writable]]: true, [[Enumerable]]: false, [[Configurable]]: false }).
  X(DefinePropertyOrThrow(closure, Value('prototype'), Descriptor({
    Value: prototype,
    Writable: Value.true,
    Enumerable: Value.false,
    Configurable: Value.false,
  })));
  if (enumerable) {
    // 11. Return ? DefineMethodProperty(propKey, object, closure, enumerable).
    return Q(yield* DefineMethodProperty(propKey, object, closure, enumerable));
  } else {
    return ClassElementDefinitionRecord({
      Key: propKey,
      Kind: 'method',
      Value: closure,
      Decorators: undefined,
    });
  }
}

// -decorator
export function MethodDefinitionEvaluation(node: ParseNode.MethodDefinitionLike, object: ObjectValue, enumerable: BooleanValue): PlainEvaluator<PrivateElementRecord | void>
// +decorator
export function MethodDefinitionEvaluation(node: ParseNode.MethodDefinitionLike, object: ObjectValue): PlainEvaluator<ClassElementDefinitionRecord>
export function MethodDefinitionEvaluation(node: ParseNode.MethodDefinitionLike, object: ObjectValue, enumerable?: BooleanValue): PlainEvaluator<ClassElementDefinitionRecord | PrivateElementRecord | void> {
  if (enumerable) {
    switch (node.type) {
      case 'MethodDefinition':
        return MethodDefinitionEvaluation_MethodDefinition(node, object, enumerable);
      case 'AsyncMethod':
        return MethodDefinitionEvaluation_AsyncMethod(node, object, enumerable);
      case 'GeneratorMethod':
        return MethodDefinitionEvaluation_GeneratorMethod(node, object, enumerable);
      case 'AsyncGeneratorMethod':
        return MethodDefinitionEvaluation_AsyncGeneratorMethod(node, object, enumerable);
      default:
        throw OutOfRange.exhaustive(node);
    }
  } else {
    switch (node.type) {
      case 'MethodDefinition':
        return MethodDefinitionEvaluation_MethodDefinition(node, object);
      case 'AsyncMethod':
        return MethodDefinitionEvaluation_AsyncMethod(node, object);
      case 'GeneratorMethod':
        return MethodDefinitionEvaluation_GeneratorMethod(node, object);
      case 'AsyncGeneratorMethod':
        return MethodDefinitionEvaluation_AsyncGeneratorMethod(node, object);
      default:
        throw OutOfRange.exhaustive(node);
    }
  }
}

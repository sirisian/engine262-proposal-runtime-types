import { isBoundFunctionObject } from '../intrinsics/FunctionPrototype.mts';
import { isProxyExoticObject } from '../intrinsics/Proxy.mts';
import type { TypeRecord } from '../type-system/records.mts';
import { IsPartialDeclaration, RememberExecutedModulePart } from '../type-system/partial-types.mts';
import { Value, ObjectValue } from '../value.mts';
import { StringValue } from '../static-semantics/all.mts';
import { Q, NormalCompletion, EnsureCompletion } from '../completion.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import type { PlainEvaluator, ValueEvaluator } from '../evaluator.mts';
import { GetTypeObject } from '../type-system/intern.mts';
import { AssociateClassType } from '../abstract-ops/runtime-types.mts';
import { RecordTypeOrigin, OriginOfNode } from '../type-system/provenance.mts';
import { PublishedClassTypeOf } from '../type-system/check.mts';
import { InstallTypeObjectSurface } from '../intrinsics/TypePrototype.mts';
import { RegisterStampedClass } from '../type-system/intern.mts';
import { RegisterPartialClass, ResolveImplementedInterfaces, RuntimeClassBaseOf, RetainClassDeclarationBinding, DiscardFailedClassDeclaration } from './RuntimeTypesDeclarations.mts';
import {
  InitializeBoundName, ClassDefinitionEvaluation, type DecoratorDefinitionRecord, DecoratorListEvaluation,
  ApplyDecorators, ClassDecoratorContext,
} from './all.mts';
import {
  ClassFamilyIdentityOf, surroundingAgent, ResolveBinding, GetValue, PutValue, IsConstructor, Throw,
} from '#self';

/** https://tc39.es/ecma262/#sec-runtime-semantics-bindingclassdeclarationevaluation */
//   ClassDeclaration :
//     `class` BindingIdentifier ClassTail
//     `class` ClassTail
export function* BindingClassDeclarationEvaluation(ClassDeclaration: ParseNode.ClassDeclaration, decorators: readonly DecoratorDefinitionRecord[], initialize = true): ValueEvaluator {
  const environment = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  const result = EnsureCompletion(yield* BindingClassDeclarationEvaluationImpl(ClassDeclaration, decorators, initialize));
  if (result.Type === 'throw' && surroundingAgent.feature('runtime-types')) DiscardFailedClassDeclaration(environment, ClassDeclaration);
  return result;
}

function* BindingClassDeclarationEvaluationImpl(ClassDeclaration: ParseNode.ClassDeclaration, decorators: readonly DecoratorDefinitionRecord[], initialize: boolean): ValueEvaluator {
  const { BindingIdentifier, ClassTail } = ClassDeclaration;
  const sourceText = ClassDeclaration.sourceText;
  // proposal-runtime-types (README "Class Extension"): a `partial class` re-opens
  // the class its name already binds and merges the new members into it, rather
  // than creating a new class. The name must already be bound to a constructor;
  // the new methods and operators are added to that constructor and its prototype.
  if ((ClassDeclaration as { ClassModifiers?: readonly string[] | null }).ClassModifiers?.includes('partial')) {
    if (!BindingIdentifier) {
      return Throw.SyntaxError('A partial class requires a name');
    }
    const partialName = StringValue(BindingIdentifier);
    const ref = Q(yield* ResolveBinding(partialName, undefined, true));
    const existing = Q(yield* GetValue(ref));
    // A CLASS, not any constructor: an ordinary function is constructible, and
    // `partial class f` over `function f() {}` used to pass this test and add
    // methods to `f.prototype`. #sec-partial-classes: "a value that is not a
    // class". An ECMAScript function that is not a class constructor is
    // refused; a built-in constructor - `Array`, which has no
    // [[IsClassConstructor]] but is a class in every sense the clause means -
    // is admitted, as `partial class Array` always was.
    const ordinaryNonClass = existing instanceof ObjectValue
      && 'ECMAScriptCode' in existing
      && (existing as { IsClassConstructor?: Value }).IsClassConstructor !== Value.true;
    // A forwarding constructor is a different object from the class. Its
    // traps or an assigned prototype do not establish a class family.
    if (!(existing instanceof ObjectValue) || !IsConstructor(existing) || ordinaryNonClass
        || isProxyExoticObject(existing) || isBoundFunctionObject(existing)) {
      return Throw.TypeError('$1 is not a class and cannot be extended by a partial class', partialName);
    }
    Q(yield* RegisterPartialClass(existing, ClassDeclaration));
    RememberExecutedModulePart(surroundingAgent.runningExecutionContext.ScriptOrModule, ClassDeclaration);
    return existing;
  }
  if (!BindingIdentifier) {
    const anon = Q(yield* ClassDefinitionEvaluation(ClassTail, Value.undefined, Value('default'), sourceText, decorators));
    if (surroundingAgent.feature('runtime-types')) {
      const published = PublishedClassTypeOf(ClassDeclaration);
      const record: TypeRecord = {
        ...(published?.Kind === 'nominal' ? published : {}),
        Kind: 'nominal', Declaration: ClassDeclaration, Arguments: [], Constructor: anon,
        DeclarationIdentity: ClassFamilyIdentityOf(anon),
        Implements: Q(yield* ResolveImplementedInterfaces(ClassDeclaration, anon)),
        Base: RuntimeClassBaseOf(anon) ?? (published?.Kind === 'nominal' ? published.Base : undefined),
      };
      const typeObject = GetTypeObject(record);
      if (!ClassDeclaration.TypeParameters?.TypeParameterList.length) {
        (anon as unknown as { TypeRecord?: TypeRecord }).TypeRecord = record;
        Q(yield* InstallTypeObjectSurface(surroundingAgent.currentRealmRecord, anon));
        Q(AssociateClassType(anon, anon));
        RegisterStampedClass(ClassDeclaration, anon);
      } else {
        Q(AssociateClassType(anon, typeObject));
      }
    }
    return anon;
  }
  // 1. Let className be StringValue of BindingIdentifier.
  const className = StringValue(BindingIdentifier);
  // Defaults belong to an application, after explicit arguments and inference.
  // Construction already specializes through SpecializationForConstruction;
  // publishing the generic declaration must not evaluate omitted arguments.
  // 2. Let value be ? ClassDefinitionEvaluation of ClassTail with arguments className, className, decorators.
  const value = Q(yield* ClassDefinitionEvaluation(ClassTail, className, className, sourceText, decorators));
  // proposal-runtime-types: associate the class type with its constructor.
  if (surroundingAgent.feature('runtime-types')) {
    const published = PublishedClassTypeOf(ClassDeclaration as unknown as object);
    const runtimeRecord: TypeRecord = {
      Kind: 'nominal',
      Declaration: ClassDeclaration,
      Arguments: [],
      Constructor: value,
      DeclarationIdentity: ClassFamilyIdentityOf(value),
      // The relation walks [[Base]] for the
      // inheritance chain and compares [[Structure]] to satisfy an interface,
      // and this record carried neither - so reflection answered *false* for
      // relations the checker decides correctly. Taken from the checker's own
      // record for this declaration rather than rebuilt, since the structure
      // must include inherited members and there must be exactly one builder.
      Implements: Q(yield* ResolveImplementedInterfaces(ClassDeclaration, value)),
      InstanceFieldKeys: published?.Kind === 'nominal' ? published.InstanceFieldKeys : undefined,
      LookupOnlyMemberKeys: published?.Kind === 'nominal' ? published.LookupOnlyMemberKeys : undefined,
      Base: RuntimeClassBaseOf(value) ?? (published?.Kind === 'nominal' ? published.Base : undefined),
      Structure: published?.Kind === 'nominal' ? published.Structure : undefined,
    };
    const typeObject = GetTypeObject(runtimeRecord);
    // "A class's type object IS its constructor" (README, and the specification
    // twice). The record is stamped onto the constructor and the type-object
    // surface installed on it, so `V === type V` and a class name is the type
    // wherever a type is a value.
    //
    // Stamped on EVERY class, generic or not: the stamp is what makes the
    // accessors answer, while whether the bare NAME resolves to the constructor
    // is GetTypeObject's decision and excludes a generic one.
    // Only a NON-GENERIC class is stamped. An unapplied generic class is a type
    // CONSTRUCTOR rather than a type, and it is what a higher-kinded position
    // binds; giving its constructor a [[TypeRecord]] makes `isTypeObject` answer
    // *true* for it, and the kinded machinery tells a type object from a bare
    // generic declaration by exactly that test.
    const genericParameters = (typeObject as unknown as {
      TypeRecord?: { Declaration?: { TypeParameters?: { TypeParameterList?: readonly unknown[] } | null } },
    }).TypeRecord?.Declaration?.TypeParameters?.TypeParameterList?.length ?? 0;
    if (genericParameters === 0) {
      // Keep this constructor's resolved interfaces when an older activation
      // of the same source has already populated the nominal intern table.
      (value as unknown as { TypeRecord?: unknown }).TypeRecord = runtimeRecord;
      Q(yield* InstallTypeObjectSurface(surroundingAgent.currentRealmRecord, value as unknown as ObjectValue));
      Q(AssociateClassType(value, value));
      // #sec-provenance: a class type carried NO origin, while an alias, an
      // interface and an enum all do - so a tool could say where every other
      // declaration form was written and nothing about a class, which is the
      // form most often asked about. Recorded here because this is where a class
      // becomes its own Type Object.
      RecordTypeOrigin(value as unknown as object,
        OriginOfNode(ClassDeclaration as never, 'ClassDeclaration', className.stringValue()));
      RegisterStampedClass((typeObject as unknown as { TypeRecord: { Declaration: object } }).TypeRecord.Declaration, value as unknown as ObjectValue);
    } else {
      Q(AssociateClassType(value, typeObject));
      // A GENERIC class: recorded on BOTH the generic Type Object and the
      // constructor, because a tool may hold either. `G` in a type position is
      // the generic; `G` in expression position is the constructor, and asking
      // where it was declared is the same question.
      const origin = OriginOfNode(ClassDeclaration as never, 'ClassDeclaration', className.stringValue());
      RecordTypeOrigin(typeObject as unknown as object, origin);
      RecordTypeOrigin(value as unknown as object, origin);
    }
  }
  // 4. Let env be the running execution context's LexicalEnvironment.
  const env = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  // 5. Perform ? InitializeBoundName(className, value, env).
  if (initialize) {
    Q(yield* InitializeBoundName(className, value, env));
    if (surroundingAgent.feature('runtime-types')) RetainClassDeclarationBinding(env, className, ClassDeclaration, value);
  }
  // 6. Return value.
  return value;
}

/** https://tc39.es/ecma262/#sec-class-definitions-runtime-semantics-evaluation */
//   ClassDeclaration : `class` BindingIdentifier ClassTAil
export function* Evaluate_ClassDeclaration(ClassDeclaration: ParseNode.ClassDeclaration,
  runtimeDecorators = ClassDeclaration.Decorators, defaultExport = false): PlainEvaluator {
  const environment = surroundingAgent.runningExecutionContext.LexicalEnvironment;
  const result = EnsureCompletion(yield* EvaluateClassDeclarationImpl(ClassDeclaration, runtimeDecorators, defaultExport));
  if (result.Type === 'throw' && surroundingAgent.feature('runtime-types')) {
    DiscardFailedClassDeclaration(environment, ClassDeclaration, ClassDeclaration.BindingIdentifier?.name ?? (defaultExport ? '*default*' : undefined));
  }
  return result;
}

function* EvaluateClassDeclarationImpl(ClassDeclaration: ParseNode.ClassDeclaration,
  runtimeDecorators: typeof ClassDeclaration.Decorators, defaultExport: boolean): PlainEvaluator {
  // #sec-specialization-lists: a CASE is inert at its own position. It binds no name,
  // runs no constructor and no static initialization; its body is evaluated
  // only when an application of the family selects it (SpecializeFromFrame).
  {
    const list = (ClassDeclaration as { TypeParameters?: { ListKind?: string } | null }).TypeParameters;
    if (surroundingAgent.feature('runtime-types') && list && list.ListKind !== 'parameters' && !IsPartialDeclaration(ClassDeclaration)) {
      return undefined;
    }
  }
  // Runtime-types decorators apply to the completed class below. The separate
  // TC39 decorators feature evaluates its list before class formation.
  let decorators: DecoratorDefinitionRecord[] = [];
  if (surroundingAgent.feature('runtime-types')) {
    // decorators.md "Order": "Members apply before their container, in document
    // order, and the container's own decorators apply last. A class decorator
    // sees a FINISHED CLASS, including whatever its fields' and methods'
    // decorators did." So the class's own decorators run after the class is
    // built, not before - which is why this sits below the evaluation rather
    // than above it, where the refusal it replaces sat.
    const ctor = Q(yield* BindingClassDeclarationEvaluation(ClassDeclaration, decorators, false));
    const name = ClassDeclaration.BindingIdentifier
      ? Value((ClassDeclaration.BindingIdentifier as { name: string }).name)
      : defaultExport ? Value('default') : Value.undefined;
    let binding;
    if (ClassDeclaration.BindingIdentifier && IsPartialDeclaration(ClassDeclaration)) {
      // STRICT, which every class body is: #sec-strict-mode-code makes all
      // class code strict, and a module's is strict besides. `ResolveBinding`
      // defaults its third argument to *false*, and a module Environment
      // Record's GetBindingValue asserts the read is strict - so resolving the
      // class's own name here without saying so killed the HOST rather than
      // raising any guest error, for a program as small as `class C {}` alone
      // in a module.
      binding = Q(yield* ResolveBinding(name as never, undefined, true));
    }
    // decorators.md: a class decorator's return "replaces the class itself".
    // The outer binding initializes only after decorators succeed. Its value
    // can be a replacement subclass; its type still names the declared class.
    // A partial declaration reopens an existing binding instead.
    const replacement = Q(yield* ApplyDecorators(runtimeDecorators, Q(yield* ClassDecoratorContext(name, ctor)), true));
    if (replacement !== undefined && binding !== undefined) {
      Q(yield* PutValue(binding, replacement));
    }
    if ((ClassDeclaration.BindingIdentifier || defaultExport) && !IsPartialDeclaration(ClassDeclaration)) {
      const environment = surroundingAgent.runningExecutionContext.LexicalEnvironment;
      const bindingName = ClassDeclaration.BindingIdentifier ? name : Value('*default*');
      Q(yield* InitializeBoundName(bindingName as never, replacement ?? ctor, environment));
      RetainClassDeclarationBinding(environment, bindingName as never, ClassDeclaration, ctor);
    }
    return NormalCompletion(undefined);
  } else if (ClassDeclaration.Decorators) {
    decorators = Q(yield* DecoratorListEvaluation(ClassDeclaration.Decorators));
  }
  // 1. Perform ? BindingClassDeclarationEvaluation of this ClassDeclaration.
  Q(yield* BindingClassDeclarationEvaluation(ClassDeclaration, decorators));
  // 2. Return NormalCompletion(empty).
  return NormalCompletion(undefined);
}

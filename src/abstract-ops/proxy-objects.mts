import { collecting, refused } from '../reactivity/collector.mts';
import { ConstructViewOfResult, RetainReadConstructView } from '../type-system/result-dependencies.mts';
import type { TypeRecord } from '../type-system/records.mts';
import {
  UndefinedValue, NullValue, ObjectValue, Value,
  type ObjectInternalMethods,
  type PropertyKeyValue,
  JSStringValue,
} from '../value.mts';
import {
  Q, X, NormalCompletion, EnsureCompletion,
  type ValueCompletion,
} from '../completion.mts';
import { __ts_cast__ } from '../utils/language.mts';
import { PropertyKeyMap } from '../utils/container.mts';
import type { ProxyObject } from '../intrinsics/Proxy.mts';
import { ArraySpanBackingOf, ArrayViewBackingOf } from './array-view.mts';
import {
  Assert,
  MakeBasicObject,
  IsConstructor,
  IsCallable,
  Call,
  Construct,
  GetMethod,
  CreateArrayFromList,
  CreateListFromArrayLike,
  IsExtensible,
  IsPropertyKey,
  SameValue,
  ToBoolean,
  ToPropertyDescriptor,
  FromPropertyDescriptor,
  CompletePropertyDescriptor,
  IsCompatiblePropertyDescriptor,
  IsDataDescriptor,
  IsAccessorDescriptor,
} from './all.mts';
import { surroundingAgent, RequireType } from '#self';
import { Throw } from '#self';

/**
 * proposal-runtime-types (spec, object types): the declared type of a typed own
 * property carried by an object, or undefined where the property is not one. A
 * Proxy consults its TARGET's declared types, since the type belongs to the object
 * the property is on, not to the Proxy in front of it.
 */
function typedOwnPropertyType(target: ObjectValue, P: PropertyKeyValue): { TypeRecord: unknown } | undefined {
  const typedProperties = (target as { TypedProperties?: Map<unknown, { TypeRecord: unknown }> }).TypedProperties;
  if (typedProperties === undefined) {
    return undefined;
  }
  return typedProperties.get(P instanceof JSStringValue ? P.stringValue() : P);
}


/**
 * The type a proxy's member is declared to have, from EITHER source the clause
 * names: "whether the type is declared by _T_ or carried by the target as a
 * typed own property" (#sec-reflection-and-declared-types).
 *
 * The type argument is consulted first. It is the contract the proxy was given,
 * and the target is only where the value happens to live - a proxy may report a
 * type its target does not have, which is the whole point of giving it one.
 */
export function DeclaredProxyMemberType(O: { RuntimeType?: TypeRecord }, target: ObjectValue, P: Value): TypeRecord | undefined {
  const carried = O.RuntimeType;
  // A JSStringValue holds its characters in `value`. Reading `.string` - a field
  // it does not have - found no member and silently checked nothing.
  const key = P instanceof JSStringValue ? P.value : undefined;
  if (carried && carried.Kind === 'object' && typeof key === 'string') {
    const member = (carried as unknown as { Properties?: readonly { key: string, type: TypeRecord }[] })
      .Properties?.find((q) => q.key === key);
    if (member) {
      return member.type;
    }
  }
  const own = typedOwnPropertyType(target, P as never);
  return own === undefined ? undefined : (own.TypeRecord as TypeRecord);
}

/**
 * Whether the proxy's declared type REQUIRES the member, which is what a shape
 * trap may not contradict. An optional member may be absent; a member the type
 * does not name is free.
 */
/**
 * The return type every signature of a callable declared type agrees on, or
 * *undefined* where the type is not callable or its signatures disagree.
 */
function soleCallableReturn(O: { RuntimeType?: TypeRecord }): TypeRecord | undefined {
  const carried = O.RuntimeType;
  if (!carried || carried.Kind !== 'function') {
    return undefined;
  }
  const sigs = (carried as unknown as { Signatures?: readonly { Return?: TypeRecord }[] }).Signatures ?? [];
  const first = sigs[0]?.Return;
  if (first === undefined || sigs.length === 0) {
    return undefined;
  }
  return sigs.every((sig) => sig.Return === first) ? first : undefined;
}

function requiredMemberNames(O: { RuntimeType?: TypeRecord }): string[] {
  const carried = O.RuntimeType;
  if (!carried || carried.Kind !== 'object') {
    return [];
  }
  return (carried as unknown as { Properties?: readonly { key: string, optional?: boolean }[] })
    .Properties?.filter((q) => q.optional !== true).map((q) => q.key) ?? [];
}

function requiredMemberOf(O: { RuntimeType?: TypeRecord }, P: Value): boolean {
  const carried = O.RuntimeType;
  const key = P instanceof JSStringValue ? P.value : undefined;
  if (!carried || carried.Kind !== 'object' || key === undefined) {
    return false;
  }
  const member = (carried as unknown as { Properties?: readonly { key: string, optional?: boolean }[] })
    .Properties?.find((q) => q.key === key);
  return member !== undefined && member.optional !== true;
}

const InternalMethods = {
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-getprototypeof */
  * GetPrototypeOf() {
    if (collecting()) return refused();
    const O = this;

    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'getPrototypeOf');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget as ObjectValue;
    const trap = Q(yield* GetMethod(handler, Value('getPrototypeOf')));
    if (trap === Value.undefined) {
      return Q(yield* target.GetPrototypeOf());
    }
    const handlerProto = Q(yield* Call(trap, handler, [target]));
    if (!(handlerProto instanceof ObjectValue) && !(handlerProto instanceof NullValue)) {
      return Throw.TypeError("'getPrototypeOf' on proxy: trap returned neither object nor null");
    }
    const extensibleTarget = Q(yield* IsExtensible(target));
    if (extensibleTarget === Value.true) {
      return handlerProto;
    }
    const targetProto = Q(yield* target.GetPrototypeOf());
    if (!SameValue(handlerProto, targetProto)) {
      return Throw.TypeError("'getPrototypeOf' on proxy: proxy target is non-extensible but the trap did not return its actual prototype");
    }
    return handlerProto;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-setprototypeof-v */
  * SetPrototypeOf(V) {
    if (collecting()) return refused();
    const O = this;

    Assert(V instanceof ObjectValue || V instanceof NullValue);
    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'setPrototypeOf');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget as ObjectValue;
    const trap = Q(yield* GetMethod(handler, Value('setPrototypeOf')));
    if (trap === Value.undefined) {
      return Q(yield* target.SetPrototypeOf(V));
    }
    const booleanTrapResult = ToBoolean(Q(yield* Call(trap, handler, [target, V])));
    if (booleanTrapResult === Value.false) {
      return Value.false;
    }
    const extensibleTarget = Q(yield* IsExtensible(target));
    if (extensibleTarget === Value.true) {
      return Value.true;
    }
    const targetProto = Q(yield* target.GetPrototypeOf());
    if (!SameValue(V, targetProto)) {
      return Throw.TypeError("'setPrototypeOf' on proxy: trap returned truthy for setting a new prototype on the non-extensible proxy target");
    }
    return Value.true;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-isextensible */
  * IsExtensible() {
    if (collecting()) return refused();
    const O = this;

    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'isExtensible');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget;
    const trap = Q(yield* GetMethod(handler, Value('isExtensible')));
    if (trap === Value.undefined) {
      return Q(yield* IsExtensible(target as ObjectValue));
    }
    const booleanTrapResult = ToBoolean(Q(yield* Call(trap, handler, [target])));
    const targetResult = Q(yield* IsExtensible(target as ObjectValue));
    if (!SameValue(booleanTrapResult, targetResult)) {
      return Throw.TypeError("'isExtensible' on proxy: trap result does not reflect extensibility of proxy target (which is $1)", targetResult);
    }
    return booleanTrapResult;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-preventextensions */
  * PreventExtensions() {
    if (collecting()) return refused();
    const O = this;

    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'preventExtensions');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget as ObjectValue;
    const trap = Q(yield* GetMethod(handler, Value('preventExtensions')));
    if (trap === Value.undefined) {
      return Q(yield* target.PreventExtensions());
    }
    const booleanTrapResult = ToBoolean(Q(yield* Call(trap, handler, [target])));
    if (booleanTrapResult === Value.true) {
      const extensibleTarget = Q(yield* IsExtensible(target));
      if (extensibleTarget === Value.true) {
        return Throw.TypeError("'preventExtensions' on proxy: trap returned truthy but the proxy target is extensible");
      }
    }
    return booleanTrapResult;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-getownproperty-p */
  * GetOwnProperty(P) {
    if (collecting()) return refused();
    const O = this;

    // 1. Assert: IsPropertyKey(P) is true.
    Assert(IsPropertyKey(P));
    // 2. Let handler be O.[[ProxyHandler]].
    const handler = O.ProxyHandler;
    // 3. If handler is null, throw a TypeError exception.
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'getOwnPropertyDescriptor');
    }
    // 4. Assert: Type(Handler) is Object.
    Assert(handler instanceof ObjectValue);
    // 5. Let target be O.[[ProxyTarget]].
    const target = O.ProxyTarget as ObjectValue;
    // 6. Let trap be ? Getmethod(handler, "getOwnPropertyDescriptor").
    const trap = Q(yield* GetMethod(handler, Value('getOwnPropertyDescriptor')));
    // 7. If trap is undefined, then
    if (trap === Value.undefined) {
      // a. Return ? target.[[GetOwnProperty]](P).
      return Q(yield* target.GetOwnProperty(P));
    }
    // 8. Let trapResultObj be ? Call(trap, handler, « target, P »).
    const trapResultObj = Q(yield* Call(trap, handler, [target, P]));
    // 9. If Type(trapResultObj) is neither Object nor Undefined, throw a TypeError exception.
    if (!(trapResultObj instanceof ObjectValue) && !(trapResultObj instanceof UndefinedValue)) {
      return Throw.TypeError("'getOwnPropertyDescriptor' on proxy: trap returned neither object nor undefined for property $1", P);
    }
    // 10. Let targetDesc be ? target.[[GetOwnProperty]](P).
    const targetDesc = Q(yield* target.GetOwnProperty(P));
    // 11. If trapResultObj is undefined, then
    if (trapResultObj === Value.undefined) {
    // a. If targetDesc is undefined, return undefined.
      if (targetDesc instanceof UndefinedValue) {
        return Value.undefined;
      }
      // b. If targetDesc.[[Configurable]] is false, throw a TypeError exception.
      if (targetDesc.Configurable === Value.false) {
        return Throw.TypeError("'getOwnPropertyDescriptor' on proxy: trap returned undefined for property $1 which is non-configurable in the proxy target", P);
      }
      // c. Let extensibleTarget be ? IsExtensible(target).
      const extensibleTarget = Q(yield* IsExtensible(target));
      // d. If extensibleTarget is false, throw a TypeError exception.
      if (extensibleTarget === Value.false) {
        return Throw.TypeError("'getOwnPropertyDescriptor' on proxy: trap returned undefined for property $1 which exists in the non-extensible target", P);
      }
      // e. Return undefined.
      return Value.undefined;
    }
    // 12. Let extensibleTarget be ? IsExtensible(target).
    const extensibleTarget = Q(yield* IsExtensible(target));
    // 13. Let resultDesc be ? ToPropertyDescriptor(trapResultObj).
    const resultDesc = Q(yield* ToPropertyDescriptor(trapResultObj));
    // 14. Call CompletePropertyDescriptor(resultDesc).
    CompletePropertyDescriptor(resultDesc);
    // 15. Let valid be IsCompatiblePropertyDescriptor(extensibleTarget, resultDesc, targetDesc).
    const valid = IsCompatiblePropertyDescriptor(extensibleTarget, resultDesc, targetDesc);
    // 16. If valid is false, throw a TypeError exception.
    if (valid === Value.false) {
      return Throw.TypeError("'getOwnPropertyDescriptor' on proxy: trap returned descriptor for property $1 that is incompatible with the existing property in the proxy target", P);
    }
    // 17. If resultDesc.[[Configurable]] is false, then
    if (resultDesc.Configurable === Value.false) {
    // a. If targetDesc is undefined or targetDesc.[[Configurable]] is true, then
      if (targetDesc instanceof UndefinedValue || targetDesc.Configurable === Value.true) {
        // i. Throw a TypeError exception.
        return Throw.TypeError("'getOwnPropertyDescriptor' on proxy: trap reported non-configurability for property $1 which is either non-existent or configurable in the proxy target", P);
      }
      // b. If resultDesc has a [[Writable]] field and resultDesc.[[Writable]] is false, then
      if ('Writable' in resultDesc && resultDesc.Writable === Value.false) {
        // i. If targetDesc.[[Writable]] is true, throw a TypeError exception.
        if (targetDesc.Writable === Value.true) {
          return Throw.TypeError("'getOwnPropertyDescriptor' on proxy: trap reported non-configurability for property $1 which is writable or configurable in the proxy target", P);
        }
      }
    }
    // The descriptor's VALUE reaches a caller by another route than `get`, so
    // leaving it unchecked would be a hole `p.a` does not have:
    // `Object.getOwnPropertyDescriptor(p, 'a').value` is a value of the member's
    // declared type however it was obtained.
    if (surroundingAgent.feature('runtime-types') && IsDataDescriptor(resultDesc) === true) {
      const declared = DeclaredProxyMemberType(O as never, target, P);
      if (declared !== undefined && resultDesc.Value !== undefined) {
        Q(yield* RequireType(resultDesc.Value, declared as never));
      }
    }
    // 18. Return resultDesc.
    return resultDesc;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-defineownproperty-p-desc */
  * DefineOwnProperty(P, Desc, choices) {
    if (collecting()) return refused();
    const O = this;

    // 1. Assert: IsPropertyKey(P) is true.
    Assert(IsPropertyKey(P));
    // 2. Let handler be O.[[ProxyHandler]].
    const handler = O.ProxyHandler;
    // 3. If handler is null, throw a TypeError exception.
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'defineProperty');
    }
    // 4. Assert: Type(handler) is Object.
    Assert(handler instanceof ObjectValue);
    // 5. Let target be O.[[ProxyTarget]].
    const target = O.ProxyTarget as ObjectValue;
    // 6. Let trap be ? GetMethod(handler, "defineProperty").
    const trap = Q(yield* GetMethod(handler, Value('defineProperty')));
    // 7. If trap is undefined, then
    if (trap === Value.undefined) {
      // a. Return ? target.[[DefineOwnProperty]](P, Desc).
      return Q(yield* target.DefineOwnProperty(P, Desc, choices));
    }
    // The INCOMING descriptor, as for `set` and for the same reason: a define
    // carries a value of the member's declared type toward the proxy, and a trap
    // that accepts whatever it is handed would leave the proxy reporting a type
    // its own storage contradicts.
    if (surroundingAgent.feature('runtime-types') && IsDataDescriptor(Desc) === true) {
      const declared = DeclaredProxyMemberType(O as never, target, P);
      if (declared !== undefined && Desc.Value !== undefined) {
        Q(yield* RequireType(Desc.Value, declared as never, undefined, choices));
      }
    }
    // 8. Let descObj be FromPropertyDescriptor(Desc).
    const descObj = FromPropertyDescriptor(Desc);
    // 9. Let booleanTrapResult be ! ToBoolean(? Call(trap, handler, « target, P, descObj »)).
    const booleanTrapResult = ToBoolean(Q(yield* Call(trap, handler, [target, P, descObj])));
    // 10. If booleanTrapResult is false, return false.
    if (booleanTrapResult === Value.false) {
      return Value.false;
    }
    // 11. Let targetDesc be ? target.[[GetOwnProperty]](P).
    const targetDesc = Q(yield* target.GetOwnProperty(P));
    // 12. Let extensibleTarget be ? IsExtensible(target).
    const extensibleTarget = Q(yield* IsExtensible(target));
    let settingConfigFalse;
    // 13. If Desc has a [[Configurable]] field and if Desc.[[Configurable]] is false, then
    if (Desc.Configurable !== undefined && Desc.Configurable === Value.false) {
      // a. Let settingConfigFalse be true.
      settingConfigFalse = true;
    } else {
      // Else, let settingConfigFalse be false.
      settingConfigFalse = false;
    }
    // 15. If targetDesc is undefined, then
    if (targetDesc instanceof UndefinedValue) {
      // a. If extensibleTarget is false, throw a TypeError exception.
      if (extensibleTarget === Value.false) {
        return Throw.TypeError("'defineProperty' on proxy: trap returned truthy for adding property $1 to the non-extensible proxy target", P);
      }
      // b. If settingConfigFalse is true, throw a TypeError exception.
      if (settingConfigFalse === true) {
        return Throw.TypeError("'defineProperty' on proxy: trap returned truthy for defining non-configurable property $1 which is either non-existent or configurable in the proxy target", P);
      }
    } else {
      // a. If IsCompatiblePropertyDescriptor(extensibleTarget, Desc, targetDesc) is false, throw a TypeError exception.
      if (IsCompatiblePropertyDescriptor(extensibleTarget, Desc, targetDesc) === Value.false) {
        return Throw.TypeError("'defineProperty' on proxy: trap returned truthy for adding property $1 that is incompatible with the existing property in the proxy target", P);
      }
      // b. If settingConfigFalse is true and targetDesc.[[Configurable]] is true, throw a TypeError exception.
      if (settingConfigFalse === true && targetDesc.Configurable === Value.true) {
        return Throw.TypeError("'defineProperty' on proxy: trap returned truthy for defining non-configurable property $1 which is either non-existent or configurable in the proxy target", P);
      }
      // c. If IsDataDescriptor(targetDesc) is true, targetDesc.[[Configurable]] is false, and targetDesc.[[Writable]] is true, then
      if (IsDataDescriptor(targetDesc)
        && targetDesc.Configurable === Value.false
        && targetDesc.Writable === Value.true) {
        // i. If Desc has a [[Writable]] field and Desc.[[Writable]] is false, throw a TypeError exception.
        if ('Writable' in Desc && Desc.Writable === Value.false) {
          return Throw.TypeError("'defineProperty' on proxy: trap returned truthy for defining non-configurable property $1 which cannot be non-writable, unless there exists a corresponding non-configurable, non-writable own property of the target object", P);
        }
      }
    }
    return Value.true;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-hasproperty-p */
  * HasProperty(P) {
    if (collecting()) return refused();
    const O = this;

    Assert(IsPropertyKey(P));
    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'has');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget as ObjectValue;
    const trap = Q(yield* GetMethod(handler, Value('has')));
    if (trap === Value.undefined) {
      return Q(yield* target.HasProperty(P));
    }
    const booleanTrapResult = ToBoolean(Q(yield* Call(trap, handler, [target, P])));
    // A REQUIRED member may not be denied. `Reflect.typeOf` reports _T_, so a
    // `has` answering *false* for a member _T_ requires makes that report false
    // and a program can observe the contradiction directly. This is the base
    // language's own shape invariant - a trap may not deny a non-configurable
    // property - extended to the members a declared type requires.
    if (surroundingAgent.feature('runtime-types') && booleanTrapResult === Value.false) {
      const required = requiredMemberOf(O as never, P);
      if (required) {
        return Throw.TypeError('$1 is declared by this proxy\'s type and a trap may not deny it', P);
      }
    }
    if (booleanTrapResult === Value.false) {
      const targetDesc = Q(yield* target.GetOwnProperty(P));
      if (!(targetDesc instanceof UndefinedValue)) {
        if (targetDesc.Configurable === Value.false) {
          return Throw.TypeError("'has' on proxy: trap returned falsy for property $1 which exists in the proxy target as non-configurable", P);
        }
        const extensibleTarget = Q(yield* IsExtensible(target));
        if (extensibleTarget === Value.false) {
          return Throw.TypeError("'has' on proxy: trap returned falsy for property $1 but the proxy target is not extensible", P);
        }
      }
    }
    return booleanTrapResult;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-get-p-receiver */
  * Get(P, Receiver) {
    if (collecting()) return refused();
    const O = this;

    Assert(IsPropertyKey(P));
    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'get');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget as ObjectValue;
    const trap = Q(yield* GetMethod(handler, Value('get')));
    if (trap === Value.undefined) {
      return yield* target.Get(P, Receiver);
    }
    const read = EnsureCompletion(yield* Call(trap, handler, [target, P, Receiver]));
    if (read.Type !== 'normal') return read;
    const trapResult = read.Value;
    const targetDesc = Q(yield* target.GetOwnProperty(P));
    if (!(targetDesc instanceof UndefinedValue) && targetDesc.Configurable === Value.false) {
      if (IsDataDescriptor(targetDesc) === true && targetDesc.Writable === Value.false) {
        if (!SameValue(trapResult, targetDesc.Value)) {
          return Throw.TypeError("'get' on proxy: property $1 is a read-only and non-configurable data property on the proxy target but the proxy did not return its actual value", P);
        }
      }
      if (IsAccessorDescriptor(targetDesc) === true && targetDesc.Getter === Value.undefined) {
        if (trapResult !== Value.undefined) {
          return Throw.TypeError("'get' on proxy: property $1 is a non-configurable accessor property on the proxy target and does not have a getter function, but the trap did not return 'undefined'", P);
        }
      }
    }
    // proposal-runtime-types (spec, object types): a trap result standing in for a
    // typed own property of the target must satisfy that property's declared type.
    // Without this a Proxy is a hole in the guarantee, handing back a value the
    // property itself would have refused.
    if (surroundingAgent.feature('runtime-types')) {
      const declared = DeclaredProxyMemberType(O as never, target, P);
      if (declared !== undefined) {
        Q(yield* RequireType(trapResult, declared as never));
      }
      const result = NormalCompletion(trapResult);
      RetainReadConstructView(result, declared ?? ConstructViewOfResult(read));
      return result;
    }
    return trapResult;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-set-p-v-receiver */
  * Set(P, V, Receiver, choices) {
    if (collecting()) return refused();
    const O = this;

    Assert(IsPropertyKey(P));
    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'set');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget as ObjectValue;
    const trap = Q(yield* GetMethod(handler, Value('set')));
    if (trap === Value.undefined) {
      return Q(yield* target.Set(P, V, Receiver, choices));
    }
    // The INCOMING value, before the trap sees it. A `set` carries a value of
    // the member's declared type in the other direction, so the check belongs
    // on the way in: a trap that stores whatever it is handed would otherwise
    // leave the proxy reporting a type its own storage contradicts, and a later
    // `get` would be refused for a value the `set` accepted.
    if (surroundingAgent.feature('runtime-types')) {
      const declared = DeclaredProxyMemberType(O as never, target, P);
      if (declared !== undefined) {
        Q(yield* RequireType(V, declared as never, undefined, choices));
      }
    }
    const booleanTrapResult = ToBoolean(Q(yield* Call(trap, handler, [target, P, V, Receiver])));
    if (booleanTrapResult === Value.false) {
      return Value.false;
    }
    const targetDesc = Q(yield* target.GetOwnProperty(P));
    if (!(targetDesc instanceof UndefinedValue) && targetDesc.Configurable === Value.false) {
      if (IsDataDescriptor(targetDesc) === true && targetDesc.Writable === Value.false) {
        if (!SameValue(V, targetDesc.Value)) {
          return Throw.TypeError("'set' on proxy: trap returned truthy for property $1 which exists in the proxy target as a non-configurable and non-writable data property with a different value", P);
        }
      }
      if (IsAccessorDescriptor(targetDesc) === true) {
        if (targetDesc.Setter === Value.undefined) {
          return Throw.TypeError("'set' on proxy: trap returned truthy for property $1 which exists in the proxy target as a non-configurable and non-writable accessor property without a setter", P);
        }
      }
    }
    // The same guarantee on the way in: a write the trap reports as having
    // succeeded must be a value the target's declared type admits.
    if (surroundingAgent.feature('runtime-types')) {
      const declared = typedOwnPropertyType(target, P);
      if (declared !== undefined) {
        Q(yield* RequireType(V, declared.TypeRecord as never, undefined, choices));
      }
    }
    return Value.true;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-delete-p */
  * Delete(P) {
    if (collecting()) return refused();
    const O = this;

    // 1. Assert: IsPropertyKey(P) is true.
    Assert(IsPropertyKey(P));
    // 2. Let handler be O.[[ProxyHandler]].
    const handler = O.ProxyHandler;
    // 3. If handler is null, throw a TypeError exception.
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'deleteProperty');
    }
    // 4. Assert: Type(handler) is Object.
    Assert(handler instanceof ObjectValue);
    // 5. Let target be O.[[ProxyTarget]].
    const target = O.ProxyTarget as ObjectValue;
    // 6. Let trap be ? GetMethod(handler, "deleteProperty").
    const trap = Q(yield* GetMethod(handler, Value('deleteProperty')));
    // A REQUIRED member may not be removed, for the reason `has` may not deny
    // one: the proxy would go on reporting a type whose members it no longer
    // has.
    if (surroundingAgent.feature('runtime-types') && requiredMemberOf(O as never, P)) {
      return Throw.TypeError('$1 is declared by this proxy\'s type and a trap may not delete it', P);
    }
    // 7. If trap is undefined, then
    if (trap === Value.undefined) {
      // a. Return ? target.[[Delete]](P).
      return Q(yield* target.Delete(P));
    }
    // 8. Let booleanTrapResult be ! ToBoolean(? Call(trap, handler, « target, P »)).
    const booleanTrapResult = ToBoolean(Q(yield* Call(trap, handler, [target, P])));
    // 9. If booleanTrapResult is false, return false.
    if (booleanTrapResult === Value.false) {
      return Value.false;
    }
    // 10. Let targetDesc be ? target.[[GetOwnProperty]](P).
    const targetDesc = Q(yield* target.GetOwnProperty(P));
    // 11. If targetDesc is undefined, return true.
    if (targetDesc instanceof UndefinedValue) {
      return Value.true;
    }
    // 12. If targetDesc.[[Configurable]] is false, throw a TypeError exception.
    if (targetDesc.Configurable === Value.false) {
      return Throw.TypeError("'deleteProperty' on proxy: trap returned truthy for property $1 which is non-configurable in the proxy target", P);
    }
    // 13. Let extensibleTarget be ? IsExtensible(target).
    const extensibleTarget = Q(yield* IsExtensible(target));
    // 14. If extensibleTarget is false, throw a TypeError exception.
    if (extensibleTarget === Value.false) {
      return Throw.TypeError("'deleteProperty' on proxy: trap returned truthy for property $1 but the proxy target is non-extensible", P);
    }
    // 15. Return true.
    return Value.true;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-ownpropertykeys */
  * OwnPropertyKeys() {
    if (collecting()) return refused();
    const O = this;

    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'ownKeys');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget as ObjectValue;
    const trap = Q(yield* GetMethod(handler, Value('ownKeys')));
    if (trap === Value.undefined) {
      return Q(yield* target.OwnPropertyKeys());
    }
    const trapResultArray = Q(yield* Call(trap, handler, [target]));
    const trapResult = Q(yield* CreateListFromArrayLike(trapResultArray, 'property-key'));
    // EVERY REQUIRED MEMBER must appear, for the reason `has` may not deny one:
    // a proxy that reports `{ a: uint8 }` while omitting `a` from its keys makes
    // that report false, and `Object.keys` is where a program sees it.
    if (surroundingAgent.feature('runtime-types')) {
      const listed = new Set(trapResult
        .filter((k) => k instanceof JSStringValue)
        .map((k) => (k as JSStringValue).value));
      const missing = requiredMemberNames(O as never).find((name) => !listed.has(name));
      if (missing !== undefined) {
        return Throw.TypeError('$1 is declared by this proxy\'s type and a trap may not omit it', Value(missing));
      }
    }
    const noDuplicate = new PropertyKeyMap();
    trapResult.forEach((key) => {
      noDuplicate.set(key, true);
    });
    if (noDuplicate.size !== trapResult.length) {
      return Throw.TypeError("'ownKeys' on proxy: trap returned duplicate entries");
    }
    const extensibleTarget = Q(yield* IsExtensible(target));
    const targetKeys = Q(yield* target.OwnPropertyKeys());
    // Assert: targetKeys is a List containing only String and Symbol values.
    // Assert: targetKeys contains no duplicate entries.
    const targetConfigurableKeys = [];
    const targetNonconfigurableKeys = [];
    for (const key of targetKeys) {
      const desc = Q(yield* target.GetOwnProperty(key));
      if (!(desc instanceof UndefinedValue) && desc.Configurable === Value.false) {
        targetNonconfigurableKeys.push(key);
      } else {
        targetConfigurableKeys.push(key);
      }
    }
    if (extensibleTarget === Value.true && targetNonconfigurableKeys.length === 0) {
      return trapResult;
    }
    const uncheckedResultKeys = new PropertyKeyMap();
    trapResult.forEach((key) => {
      uncheckedResultKeys.set(key, true);
    });
    for (const key of targetNonconfigurableKeys) {
      if (!uncheckedResultKeys.has(key)) {
        return Throw.TypeError("'ownKeys' on proxy: trap result did not include $1", 'non-configurable key');
      }
      uncheckedResultKeys.delete(key);
    }
    if (extensibleTarget === Value.true) {
      return trapResult;
    }
    for (const key of targetConfigurableKeys) {
      if (!uncheckedResultKeys.has(key)) {
        return Throw.TypeError("'ownKeys' on proxy: trap result did not include $1", 'configurable key');
      }
      uncheckedResultKeys.delete(key);
    }
    if (uncheckedResultKeys.size > 0) {
      return Throw.TypeError("'ownKeys' on proxy: trap result returned extra keys but proxy target is non-extensible");
    }
    return trapResult;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-call-thisargument-argumentslist */
  * Call(thisArgument, argumentsList, caller) {
    if (collecting()) return refused();
    const O = this;

    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'apply');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget;
    const trap = Q(yield* GetMethod(handler, Value('apply')));
    if (trap === Value.undefined) {
      return Q(yield* Call(target, thisArgument, argumentsList, caller));
    }
    const argArray = X(CreateArrayFromList(argumentsList));
    const applied = Q(yield* Call(trap, handler, [target, thisArgument, argArray]));
    // A CALLABLE type's RETURN. Where _T_ is a ~function~ type, a call through
    // the proxy yields a value of its declared return, and an `apply` trap
    // answering otherwise makes `Reflect.typeOf` reporting _T_ false in the one
    // way a caller can see. Only where every signature agrees on the return -
    // an overloaded _T_ says which return belongs to which argument list, and
    // choosing among them here would be resolving an overload the call has
    // already resolved.
    if (surroundingAgent.feature('runtime-types')) {
      const declaredReturn = soleCallableReturn(O as never);
      if (declaredReturn !== undefined) {
        Q(yield* RequireType(applied, declaredReturn as never));
      }
    }
    return applied;
  },
  /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-construct-argumentslist-newtarget */
  * Construct(argumentsList, newTarget, fields) {
    if (collecting()) return refused();
    const O = this;

    const handler = O.ProxyHandler;
    if (handler === Value.null) {
      return Throw.TypeError("Cannot perform '$1' on a proxy that has been revoked", 'construct');
    }
    Assert(handler instanceof ObjectValue);
    const target = O.ProxyTarget;
    Assert(IsConstructor(target));
    const trap = Q(yield* GetMethod(handler, Value('construct')));
    if (trap === Value.undefined) {
      return Q(yield* Construct(target, argumentsList, newTarget, fields));
    }
    const argArray = X(CreateArrayFromList(argumentsList));
    const newObj = Q(yield* Call(trap, handler, [target, argArray, newTarget]));
    if (!(newObj instanceof ObjectValue)) {
      return Throw.TypeError('$1 is not an object', newObj);
    }
    // A CONSTRUCTED value, as for `apply` and on the same terms: where _T_ is
    // callable with a single agreed return, the thing a `new` through the proxy
    // hands back is of that type. An overloaded _T_ is left alone, since
    // choosing among its returns here would re-resolve an overload the
    // construction has already resolved.
    if (surroundingAgent.feature('runtime-types')) {
      const declaredReturn = soleCallableReturn(O as never);
      if (declaredReturn !== undefined) {
        Q(yield* RequireType(newObj, declaredReturn as never));
      }
    }
    return newObj;
  },
} satisfies ObjectInternalMethods<ProxyObject>;

/** https://tc39.es/ecma262/#sec-proxycreate */
export function ProxyCreate(target: Value, handler: Value): ValueCompletion<ProxyObject> {
  // 1. If Type(target) is not Object, throw a TypeError exception.
  if (!(target instanceof ObjectValue)) {
    return Throw.TypeError('Cannot create a proxy with a $1 as $2', 'non-object', 'target');
  }
  // 2. If Type(handler) is not Object, throw a TypeError exception.
  if (!(handler instanceof ObjectValue)) {
    return Throw.TypeError('Cannot create a proxy with a $1 as $2', 'non-object', 'handler');
  }
  // proposal-runtime-types (spec sec-reflection-and-declared-types): constructing a
  // Proxy whose target is an instance of a typed class throws a TypeError - such a
  // value is backed by a layout rather than a property table, a field access does
  // not consult a handler, and there is no point at which a trap could correctly
  // run. A typed-class instance is one built by a constructor that seals its
  // instances (a typed field, not `dynamic`); the same SealInstances flag that
  // drives auto-sealing identifies it.
  if (surroundingAgent.feature('runtime-types')) {
    const builtBy = (target as { ConstructedBy?: readonly { SealInstances?: boolean }[] }).ConstructedBy;
    if (builtBy && builtBy.some((ctor) => ctor.SealInstances)) {
      return Throw.TypeError('$1 is a typed class and cannot be proxied', target);
    }
    // A TYPED ARRAY for the same reason, which the clause names in the same
    // breath - "an instance of a typed class OR A TYPED ARRAY" - and which the
    // design spells out: `new Proxy(Span.<uint8>(new ArrayBuffer(1)), {});
    // // TypeError: a typed array is layout-backed`. An element read is an
    // offset load, so there is no point at which a trap could run, exactly as
    // for a field of a typed class.
    //
    // [[TypedElement]] is the stamp a typed array carries, the same one
    // `RuntimeTypeOf` reads to report `[N].<T>`.
    if (ArraySpanBackingOf(target) || ArrayViewBackingOf(target)) {
      return Throw.TypeError('$1 is a layout-backed view and cannot be proxied', target);
    }
    if ((target as { TypedElement?: unknown }).TypedElement !== undefined) {
      return Throw.TypeError('$1 is a typed array and cannot be proxied', target);
    }
  }
  // 3. Let P be ! MakeBasicObject(« [[ProxyHandler]], [[ProxyTarget]] »).
  const P = X(MakeBasicObject(['ProxyHandler', 'ProxyTarget'])) as ProxyObject;
  // 4. Set P's essential internal methods, except for [[Call]] and [[Construct]], to the definitions specified in 9.5.
  P.GetPrototypeOf = InternalMethods.GetPrototypeOf;
  P.SetPrototypeOf = InternalMethods.SetPrototypeOf;
  P.IsExtensible = InternalMethods.IsExtensible;
  P.PreventExtensions = InternalMethods.PreventExtensions;
  P.GetOwnProperty = InternalMethods.GetOwnProperty;
  P.DefineOwnProperty = InternalMethods.DefineOwnProperty;
  P.HasProperty = InternalMethods.HasProperty;
  P.Get = InternalMethods.Get;
  P.Set = InternalMethods.Set;
  P.Delete = InternalMethods.Delete;
  P.OwnPropertyKeys = InternalMethods.OwnPropertyKeys;
  // 5. If IsCallable(target) is true, then
  if (IsCallable(target)) {
    /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-call-thisargument-argumentslist. */
    P.Call = InternalMethods.Call;
    // b. If IsConstructor(target) is true, then
    if (IsConstructor(target)) {
      /** https://tc39.es/ecma262/#sec-proxy-object-internal-methods-and-internal-slots-construct-argumentslist-newtarget. */
      P.Construct = InternalMethods.Construct;
    }
  }
  // 6. Set P.[[ProxyTarget]] to target.
  P.ProxyTarget = target;
  // 7. Set P.[[ProxyHandler]] to handler.
  P.ProxyHandler = handler;
  // 8. Return P.
  return P;
}

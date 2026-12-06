import { Q } from '../completion.mts';
import type { CallNumericInputs } from '../type-system/check.mts';
import { type PlainEvaluator } from '../evaluator.mts';
import { type Arguments, ObjectValue, Value } from '../value.mts';
import { Throw } from '#self';
import { constructAlternatives, constructResult, displayType, makePrimitive, substituteTypeParameters, type FunctionRecord, type SignatureRecord, type TypeRecord } from '../type-system/records.mts';
import { IsOfType, RuntimeTypeOf, currentTypeParameterFrame, instantiateTypeInFrame } from '../type-system/runtime.mts';
import { type ArgumentItem } from '../type-system/named-arguments.mts';
import { LookupClassType } from '../abstract-ops/runtime-types.mts';
import { SameType } from '../type-system/relations.mts';
import { BindCallArgumentItems, TrySelectCallView } from './ArgumentListEvaluation.mts';

/** The expression that supplied the operand owns its contract. Never attach a
 * view to the constructor, which may have other, independent consumers. */
export function ConstructGroupsInFrame(type: TypeRecord | undefined) {
  const frame = currentTypeParameterFrame();
  return constructAlternatives(type && frame ? instantiateTypeInFrame(type, frame) : type);
}

function closeSignature(signature: SignatureRecord, target: Value, items: readonly ArgumentItem<Value>[]): SignatureRecord {
  if (!signature.TypeParameters?.length) return signature;
  const application = target instanceof ObjectValue ? LookupClassType(target) as { TypeRecord?: TypeRecord } | undefined : undefined;
  const applied = application?.TypeRecord;
  const bindings = new Map<string, TypeRecord>();
  signature.TypeParameters.forEach((p, i) => {
    const argument = applied?.Kind === 'nominal' && applied.Arguments[i];
    if (argument && typeof argument === 'object') bindings.set(p.Name, argument);
  });
  for (const [i, item] of items.entries()) {
    const slot = item.name === undefined ? signature.Parameters[i] : signature.Parameters.find((p) => p.Name === item.name);
    if (slot?.Type.Kind === 'parameter' && !bindings.has(slot.Type.Name)) bindings.set(slot.Type.Name, RuntimeTypeOf(item.value));
  }
  const closed = substituteTypeParameters({ Kind: 'function', Signatures: [signature] }, bindings) as FunctionRecord;
  return closed.Signatures[0];
}

export function* BindConstructView(alternatives: readonly (readonly FunctionRecord[])[], target: Value, items: readonly ArgumentItem<Value>[], numericInputs?: CallNumericInputs): PlainEvaluator<{ args: Arguments, result: TypeRecord }> {
  let args: Arguments | undefined;
  const results: TypeRecord[] = [];
  let routing: readonly number[][] | undefined;
  const observations = new Map();
  for (const families of alternatives) {
    const promises: TypeRecord[] = [];
    for (const family of families) {
      const signatures = family.Signatures.map((s) => closeSignature(s, target, items));
      const selected = Q(yield* TrySelectCallView(signatures, items, target, undefined, numericInputs));
      if (!selected) continue;
      if (routing && (routing.length !== selected.groups?.length
          || routing.some((row, i) => row.length !== selected.groups![i].length || row.some((index, j) => index !== selected.groups![i][j])))) {
        return Throw.TypeError('construct signatures disagree on argument placement');
      }
      routing = selected.groups;
      if (!args) {
        // Omission reaches the real constructor, whose default may have effects.
        const parameters = selected.signature.Parameters.map((p) => p.Initial === undefined ? p
          : { ...p, Optional: true, Initial: undefined });
        args = Q(yield* BindCallArgumentItems(items, target, { Parameters: parameters }, undefined, routing, numericInputs));
      }
      for (const [i, group] of (routing ?? []).entries()) {
        const parameter = selected.signature.Parameters[i];
        for (const [offset, index] of group.entries()) {
          const value = items[index].value;
          const expected = !parameter.Rest ? parameter.Type : parameter.Type.Kind === 'array'
            ? parameter.Type.Element : parameter.Type.Kind === 'tuple' ? parameter.Type.Elements[offset]?.Type : undefined;
          if (expected && value instanceof ObjectValue && !parameter.Ref) {
            if (!Q(yield* IsOfType(value, expected, undefined, undefined, undefined, undefined, observations))) {
              return Throw.TypeError('the constructor argument does not satisfy $1', Value(displayType(expected)));
            }
          }
        }
      }
      const result = constructResult(selected.signature.Return ?? makePrimitive('object'));
      if (!result) return Throw.TypeError('a construct signature requires an object result');
      if (!promises.some((other) => SameType(other, result))) promises.push(result);
    }
    if (!promises.length) return Throw.TypeError('no construct signature accepts these arguments');
    results.push(promises.length === 1 ? promises[0] : { Kind: 'intersection', Members: promises });
  }
  return { args: args!, result: results.length === 1 ? results[0] : { Kind: 'union', Members: results } };
}

export function* CheckConstructResult(value: Value, result: TypeRecord): PlainEvaluator<Value> {
  if (!Q(yield* IsOfType(value, result, undefined, undefined, undefined, undefined, new Map()))) {
    return Throw.TypeError('the constructed result does not satisfy $1', Value(displayType(result)));
  }
  return value;
}

import { Q, X } from '../completion.mts';
import type { CallNumericInputs } from '../type-system/check.mts';
import { type PlainEvaluator } from '../evaluator.mts';
import { type Arguments, ObjectValue, ReferenceRunValue, ReferenceValue, Value } from '../value.mts';
import { CreateArrayFromList, CreateUnmappedArgumentsObject, surroundingAgent, Throw, ToBoolean } from '#self';
import { CreateRefBinding, DeclarativeEnvironmentRecord } from '../execution-context/Environment.mts';
import { DecayReferenceValue } from '../abstract-ops/reference-operations.mts';
import { LexicalFreeReferences } from '../type-system/compile-time-evaluability.mts';
import { ClassTypeContextOf, GenericClassDeclarationOf } from './RuntimeTypesDeclarations.mts';
import { ContractPartsOf } from '../type-system/predicate-implication.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { constructAlternatives, constructResult, displayType, makePrimitive, substituteTypeParameters, type ConstructContract, type FunctionRecord, type SignatureRecord, type TypeRecord } from '../type-system/records.mts';
import { IsOfType, RuntimeTypeOf, currentTypeParameterFrame, instantiateTypeInFrame, bindTypeParameter, copyTypeParameterFrame, InCapturedTypeContext, NewTypeParameterEnvironment, PublishedConstructContract, type CapturedTypeContext } from '../type-system/runtime.mts';
import { type ArgumentItem } from '../type-system/named-arguments.mts';
import { EvaluateContractPredicate, LookupClassType, PopContractReturn, PushContractReturn } from '../abstract-ops/runtime-types.mts';
import { SameType } from '../type-system/relations.mts';
import { BindCallArgumentItems, TrySelectCallView } from './ArgumentListEvaluation.mts';

/** The expression that supplied the operand owns its contract. Never attach a
 * view to the constructor, which may have other, independent consumers. */
export function ConstructGroupsInFrame(type: TypeRecord | undefined) {
  const frame = currentTypeParameterFrame();
  return constructAlternatives(type && frame ? instantiateTypeInFrame(type, frame) : type);
}

function closeSignature(signature: SignatureRecord, target: Value, items: readonly ArgumentItem<Value>[]) {
  if (!signature.TypeParameters?.length) return { signature, bindings: undefined };
  const application = target instanceof ObjectValue ? LookupClassType(target) as { TypeRecord?: TypeRecord } | undefined : undefined;
  const applied = application?.TypeRecord;
  const family = GenericClassDeclarationOf(target);
  const classFrame = ClassTypeContextOf(target)?.TypeParameterFrame;
  const bindings = new Map<string, TypeRecord>();
  signature.TypeParameters.forEach((p, i) => {
    const formal = family?.TypeParameters?.TypeParameterList[i];
    const captured = formal && classFrame?.get(formal.BindingIdentifier.name);
    const argument = captured ?? (applied?.Kind === 'nominal' ? applied.Arguments[i] : undefined);
    if (argument !== undefined && typeof argument !== 'number') bindTypeParameter(bindings, p.Name, argument, p.Declaration);
  });
  for (const [i, item] of items.entries()) {
    const slot = item.name === undefined ? signature.Parameters[i] : signature.Parameters.find((p) => p.Name === item.name);
    if (slot?.Type.Kind === 'parameter' && !bindings.has(slot.Type.Name)) {
      const name = slot.Type.Name;
      const parameter = signature.TypeParameters.find((p) => p.Name === name);
      bindTypeParameter(bindings, name, RuntimeTypeOf(item.value), parameter?.Declaration);
    }
  }
  const closed = substituteTypeParameters({ Kind: 'function', Signatures: [signature] }, bindings) as FunctionRecord;
  return { signature: closed.Signatures[0], bindings };
}

interface BoundPredicate {
  contract: ConstructContract;
  context: CapturedTypeContext;
}
type ResultAlternative = { type: TypeRecord, predicates: BoundPredicate[] };
export type ConstructResultContract = readonly ResultAlternative[];

/** Checked fallback views can originate in a published alias or interface.
 * A typed binding or completion normally already carries the closed contract. */
function declarationContext(contract: ConstructContract): CapturedTypeContext {
  if (contract.Context) return contract.Context;
  const running = surroundingAgent.runningExecutionContext;
  const published = PublishedConstructContract(contract, running.LexicalEnvironment);
  if (published?.Context) return published.Context;
  return { Environment: running.LexicalEnvironment, PrivateEnvironment: running.PrivateEnvironment,
    Realm: running.Realm, ScriptOrModule: running.ScriptOrModule, TypeParameterFrame: currentTypeParameterFrame() };
}

function* bindPredicate(contract: ConstructContract, args: Arguments, groups: readonly number[][],
  bindings?: ReadonlyMap<string, TypeRecord>): PlainEvaluator<BoundPredicate> {
  const captured = declarationContext(contract);
  const formals = contract.Declaration.FunctionTypeParameterList.filter((p) => !p.IsThis);
  const outer = bindings && contract.Declaration.TypeParameters
    ? NewTypeParameterEnvironment(captured.Environment, contract.Declaration.TypeParameters.TypeParameterList, bindings) : captured.Environment;
  const scope = new DeclarativeEnvironmentRecord(outer);
  const bind = (name: string, value: Value) => {
    const key = Value(name);
    scope.CreateImmutableBinding(key, Value.true);
    X(scope.InitializeBinding(key, value));
  };
  let offset = 0;
  for (const [i, formal] of formals.entries()) {
    const size = formal.Rest ? groups[i].length : 1;
    const name = formal.BindingIdentifier?.name;
    if (name) {
      const value = args[offset] ?? Value.undefined;
      if (formal.Rest) {
        const values = args.slice(offset, offset + size) as Value[];
        if (formal.Ref) {
          const locations = [];
          for (const ref of values) {
            if (!(ref instanceof ReferenceValue)) return Throw.TypeError('parameter $1 requires a ref argument', Value(name));
            locations.push(ref.Location);
          }
          bind(name, new ReferenceRunValue(locations));
        } else bind(name, CreateArrayFromList(values));
      } else if (formal.Ref && value instanceof ReferenceValue) CreateRefBinding(scope, Value(name), value.Location, false);
      else bind(name, value);
    }
    offset += size;
  }
  if (!scope.bindings.has(Value('arguments')) && contract.Declaration.WhereClauses!.some((clause) =>
    LexicalFreeReferences(clause.RefinementPredicate).some((ref) => ref.name === 'arguments'))) {
    const values: Value[] = [];
    for (const value of args) {
      const argument = Q(yield* DecayReferenceValue(value ?? Value.undefined));
      values.push(argument);
    }
    bind('arguments', CreateUnmappedArgumentsObject(values));
  }
  const frame = captured.TypeParameterFrame ? copyTypeParameterFrame(captured.TypeParameterFrame) : new Map<string, TypeRecord>();
  for (const parameter of contract.Declaration.TypeParameters?.TypeParameterList ?? []) {
    const name = parameter.BindingIdentifier.name;
    const type = bindings?.get(name);
    if (type) bindTypeParameter(frame, name, type, parameter);
  }
  return { contract, context: { ...captured, Environment: scope, TypeParameterFrame: frame } };
}

/** A false predicate may permit another union result. An abrupt evaluation
 * always propagates, including a TypeError thrown by user code. */
function* failedClause(bound: BoundPredicate, phase: 'entries' | 'results', result: Value): PlainEvaluator<ParseNode.WhereClause | undefined> {
  return yield* InCapturedTypeContext(bound.context, function* () {
    PushContractReturn(result);
    try {
      for (const clause of ContractPartsOf(bound.contract.Declaration)[phase]) {
        if (ToBoolean(Q(yield* EvaluateContractPredicate(clause.RefinementPredicate))) === Value.false) return clause;
      }
    } finally { PopContractReturn(); }
    return undefined;
  });
}

function refusedClause(clause: ParseNode.WhereClause) {
  return Throw.TypeError('the construct signature does not satisfy $1', Value(clause.sourceText));
}

export function* BindConstructView(alternatives: readonly (readonly FunctionRecord[])[], target: Value, items: readonly ArgumentItem<Value>[], numericInputs?: CallNumericInputs): PlainEvaluator<{ args: Arguments, result: ConstructResultContract }> {
  let args: Arguments | undefined;
  const results: ResultAlternative[] = [];
  const bound = new Map<ConstructContract, BoundPredicate>();
  const checkedEntries = new Map<BoundPredicate, ParseNode.WhereClause | undefined>();
  let routing: readonly number[][] | undefined;
  const observations = new Map();
  for (const families of alternatives) {
    const promises: TypeRecord[] = [];
    const predicates: BoundPredicate[] = [];
    const entries: BoundPredicate[] = [];
    let unrestricted = false;
    for (const family of families) {
      const closed = family.Signatures.map((s) => closeSignature(s, target, items));
      const signatures = closed.map((arm) => arm.signature);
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
      const contract = selected.signature.ConstructContract;
      let predicate = contract && bound.get(contract);
      if (contract && !predicate) {
        const arm = closed[signatures.indexOf(selected.signature)];
        predicate = Q(yield* bindPredicate(contract, args, routing!, arm.bindings));
        bound.set(contract, predicate);
      }
      if (predicate && ContractPartsOf(predicate.contract.Declaration).entries.length) entries.push(predicate);
      else unrestricted = true;
      if (predicate && ContractPartsOf(predicate.contract.Declaration).results.length && !predicates.includes(predicate)) predicates.push(predicate);
      const result = constructResult(selected.signature.Return ?? makePrimitive('object'));
      if (!result) return Throw.TypeError('a construct signature requires an object result');
      if (!promises.some((other) => SameType(other, result))) promises.push(result);
    }
    if (!promises.length) return Throw.TypeError('no construct signature accepts these arguments');
    // Independently applicable families offer alternative entry domains on
    // one target. Every possible union target must admit this invocation.
    if (!unrestricted) {
      let failure: ParseNode.WhereClause | undefined;
      for (const predicate of entries) {
        if (!checkedEntries.has(predicate)) {
          const clause = Q(yield* failedClause(predicate, 'entries', Value.undefined));
          checkedEntries.set(predicate, clause);
        }
        failure = checkedEntries.get(predicate);
        if (!failure) break;
      }
      if (failure) return refusedClause(failure);
    }
    results.push({ type: promises.length === 1 ? promises[0] : { Kind: 'intersection', Members: promises }, predicates });
  }
  return { args: args!, result: results };
}

export function* CheckConstructResult(value: Value, results: ConstructResultContract): PlainEvaluator<Value> {
  const observations = new Map();
  const checked = new Map<BoundPredicate, ParseNode.WhereClause | undefined>();
  let refusal: ParseNode.WhereClause | undefined;
  for (const { type, predicates } of results) {
    if (!Q(yield* IsOfType(value, type, undefined, undefined, undefined, undefined, observations))) continue;
    let failure: ParseNode.WhereClause | undefined;
    for (const predicate of predicates) {
      if (!checked.has(predicate)) {
        const clause = Q(yield* failedClause(predicate, 'results', value));
        checked.set(predicate, clause);
      }
      failure = checked.get(predicate);
      if (failure) break;
    }
    if (!failure) return value;
    refusal ??= failure;
  }
  if (refusal) return refusedClause(refusal);
  const type: TypeRecord = results.length === 1 ? results[0].type : { Kind: 'union', Members: results.map((r) => r.type) };
  return Throw.TypeError('the constructed result does not satisfy $1', Value(displayType(type)));
}

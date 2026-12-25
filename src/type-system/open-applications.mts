import { EnsureCompletion, Q } from '../completion.mts';
import { skipDebugger, type PlainEvaluator } from '../evaluator.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { isOpenType, setOpenApplicationImpl, type TypeRecord } from './records.mts';
import { SameArgumentList, SameType } from './relations.mts';
import {
  currentTypeParameterFrame, spreadElementsOf, TypeNodeToTypeRecordInContext, type CapturedTypeContext,
} from './runtime.mts';
import { surroundingAgent } from '#self';

/**
 * #sec-bindtypearguments: "an unresolved application retains its obligation
 * until specialization supplies the missing information."
 *
 * A generic class and a generic interface are evaluated once at their
 * declaration, each parameter standing for itself. An application written there
 * over such a parameter, `a: A.<M>`, has an argument that is not known yet, so
 * nothing that depends on the argument can be judged: whether it fits the
 * domain, the bound, or a `where` clause that reads it. Where the type itself
 * depends on the argument - a refinement, a case of a family, the converted
 * constant that identifies a specialization - the application is carried as a
 * ~deferred~ record and applied once substitution closes it.
 */

/** What binding an argument list leaves to be judged once the open arguments are known. */
export interface OpenBinding {
  /** A domain, a bound or a clause depends on an argument that is not known. */
  Unjudged: boolean;
  /** The type the application denotes depends on it as well. */
  Undetermined: boolean;
}

type ArgumentNames = readonly (string | undefined)[];
type ApplyArguments = (args: readonly TypeRecord[], names: ArgumentNames) => PlainEvaluator<TypeRecord>;

/** The operator of a ~deferred~ record that stands for an application over open arguments. */
export interface OpenApplicationOperator {
  readonly type: 'OpenApplication';
  readonly Name: string;
  readonly Callee: TypeRecord;
  readonly Names: ArgumentNames;
  /** The operands a spread contributes, each a tuple of the elements it spreads. */
  readonly Spreads: readonly boolean[];
  readonly Apply: ApplyArguments;
  readonly Completed: { readonly Operands: readonly TypeRecord[], Type?: TypeRecord }[];
}

/** The declaration an application names, and how an argument list is bound to it. */
export interface OpenCallee {
  /** One per evaluated declaration, so that two mentions of one application are one type. */
  readonly Identity: object;
  readonly Name: string;
  readonly Record: TypeRecord;
  readonly Apply: ApplyArguments;
}

export type OpenApplication = Extract<TypeRecord, { Kind: 'deferred' }>;

const operators = new WeakMap<object, Map<string, OpenApplicationOperator>>();

export function OpenApplicationRecord(callee: OpenCallee, args: readonly TypeRecord[],
  names: ArgumentNames = [], spreads: readonly boolean[] = []): OpenApplication {
  let shapes = operators.get(callee.Identity);
  if (!shapes) operators.set(callee.Identity, shapes = new Map());
  const shape = args.map((_, i) => `${spreads[i] ? '...' : ''}${names[i] ?? ''}`).join(',');
  let Operator = shapes.get(shape);
  if (!Operator) {
    Operator = { type: 'OpenApplication', Name: callee.Name, Callee: callee.Record, Names: names, Spreads: spreads, Apply: callee.Apply, Completed: [] };
    shapes.set(shape, Operator);
  }
  return { Kind: 'deferred', Operator, Operands: args };
}

/** Apply the callee to arguments that are all known now. Answers *undefined* while the same application is under way. */
export function* CompleteOpenApplication(application: OpenApplication): PlainEvaluator<TypeRecord | undefined> {
  const operator = application.Operator as OpenApplicationOperator;
  const Operands = application.Operands as readonly TypeRecord[];
  const known = operator.Completed.find((entry) => SameArgumentList(entry.Operands, Operands, []));
  if (known) return known.Type;
  const args: TypeRecord[] = [];
  const names: (string | undefined)[] = [];
  for (const [i, operand] of Operands.entries()) {
    const elements = operator.Spreads[i] ? spreadElementsOf(operand) : null;
    if (elements) {
      args.push(...elements);
      names.push(...elements.map(() => undefined));
    } else {
      args.push(operand);
      names.push(operator.Names[i]);
    }
  }
  const entry: { Operands: readonly TypeRecord[], Type?: TypeRecord } = { Operands };
  operator.Completed.push(entry);
  try {
    entry.Type = Q(yield* operator.Apply(args, names));
    return entry.Type;
  } finally {
    // A failed application has no type to keep, and a binding it read can
    // still be initialized.
    if (!entry.Type) operator.Completed.splice(operator.Completed.indexOf(entry), 1);
  }
}

setOpenApplicationImpl((application) => {
  const completion = EnsureCompletion(skipDebugger(CompleteOpenApplication(application)));
  return completion.Type === 'normal' ? completion.Value ?? null : null;
});

/** A clause of a member that decides whether the member's signature is owed, and what binds the parameters that it reads. */
export interface OpenGuard {
  readonly Clause: ParseNode.WhereClause;
  readonly Parameters: readonly ParseNode.TypeParameter[];
  readonly Bindings: ReadonlyMap<string, TypeRecord>;
  readonly Context: CapturedTypeContext;
}

/** An application that a declaration is made of and could not judge, with the clauses of the member around it. */
export interface RetainedApplication {
  readonly Application: OpenApplication;
  readonly Guards: readonly OpenGuard[];
}

// The applications a declaration under evaluation is made of and could not
// judge. An application of that declaration judges them with its arguments.
let collecting: RetainedApplication[] | undefined;
let guarding: readonly OpenGuard[] = [];

export function CollectOpenApplications(into: RetainedApplication[] | undefined): () => void {
  const outer = { collecting, guarding };
  collecting = into;
  guarding = [];
  return () => {
    ({ collecting, guarding } = outer);
  };
}

/** Leave what is retained from here on to the clauses of the member that is being evaluated. */
export function GuardOpenApplications(clauses: readonly ParseNode.WhereClause[], parameters: readonly ParseNode.TypeParameter[],
  bindings: ReadonlyMap<string, TypeRecord>): () => void {
  const outer = guarding;
  if (collecting && clauses.length > 0) {
    const Context = runningTypeContext();
    guarding = [...outer, ...clauses.map((Clause) => ({ Clause, Parameters: parameters, Bindings: bindings, Context }))];
  }
  return () => {
    guarding = outer;
  };
}

export function RetainOpenApplication(application: OpenApplication, guards: readonly OpenGuard[] = []): void {
  collecting?.push({ Application: application, Guards: [...guarding, ...guards] });
}

function runningTypeContext(): CapturedTypeContext {
  const context = surroundingAgent.runningExecutionContext;
  return { Environment: context.LexicalEnvironment, PrivateEnvironment: context.PrivateEnvironment,
    TypeParameterFrame: currentTypeParameterFrame(), Realm: context.Realm, ScriptOrModule: context.ScriptOrModule };
}

const parameterContexts = new WeakMap<TypeRecord, {
  readonly Domain: ParseNode.Type, readonly Context: CapturedTypeContext, readonly Bindings: ReadonlyMap<string, TypeRecord>,
}>();

/** Remember the domain a value parameter declares, for a record that stands for the parameter itself. */
export function RetainParameterDomain(record: TypeRecord, parameter: ParseNode.TypeParameter, bindings: ReadonlyMap<string, TypeRecord>): void {
  const Domain = parameter.IsValueParameter ? parameter.TypeParameterConstraint : null;
  if (Domain) parameterContexts.set(record, { Domain, Bindings: bindings, Context: runningTypeContext() });
}

/** Whether an open value argument is a value of _domain_ whatever it turns out to be, unconverted. */
export function* OpenArgumentHasDomain(record: TypeRecord, domain: TypeRecord): PlainEvaluator<boolean> {
  if (record.Kind !== 'parameter' || isOpenType(domain)) return false;
  if (record.Constraint) return SameType(record.Constraint, domain);
  const declared = parameterContexts.get(record);
  if (!declared) return false;
  const own = EnsureCompletion(yield* TypeNodeToTypeRecordInContext(declared.Domain, declared.Context, declared.Bindings));
  return own.Type === 'normal' && SameType(own.Value, domain);
}

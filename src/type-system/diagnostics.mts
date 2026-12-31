import type { ParseNode } from '../parser/ParseNode.mts';
import type { ObjectValue } from '../value.mts';
import type { ThrowCompletion } from '../completion.mts';
import { Throw, format, type Formattable } from '../host-defined/error-messages.mts';
import { IsCheckedCode, CheckedCodeOwner } from './checked-code.mts';
import { BreaksDeclaredContract } from './checked-dependencies.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { TypeDiagnosticCatalog, type TypeDiagnosticCode, type TypeDiagnosticRule } from './diagnostic-catalog.mts';

export type TypeDiagnosticPhase = 'static' | 'pre-evaluation';
export interface TypeDiagnosticLocation {
  readonly start: number;
  readonly end: number;
  readonly nodeType: string;
}
export interface TypeDiagnosticRecord {
  readonly code: TypeDiagnosticCode;
  readonly rule: TypeDiagnosticRule;
  readonly phase: TypeDiagnosticPhase;
  readonly errorClass: 'StaticTypeError';
  readonly checked: boolean;
  readonly applicability: 'always' | 'checked';
  readonly unit?: TypeDiagnosticLocation;
  readonly location?: TypeDiagnosticLocation;
  readonly arguments: readonly string[];
  readonly related: readonly (TypeDiagnosticLocation & { readonly role: 'declaration' | 'origin' })[];
}

/** The rules about a value itself: a hook that the language calls on it, and storage that no Proxy can stand for. */
const valueRules = new Set<TypeDiagnosticRule>(['rt-disposal-contract', 'rt-iterator-close', 'rt-promise-protocol', 'rt-conversion-protocol', 'rt-proxy-storage']);
const byRule = new Map<TypeDiagnosticRule, typeof TypeDiagnosticCatalog[number]>(TypeDiagnosticCatalog.map((entry) => [entry.rule, entry]));
const records = new WeakMap<object, TypeDiagnosticRecord>();
const obligations = new WeakMap<object, { rule: TypeDiagnosticRule, node: ParseNode }>();

/** Host diagnostics never add a property to an ECMAScript Error or program object. */
export function TypeDiagnosticOf(error: unknown): TypeDiagnosticRecord | undefined {
  return error !== null && typeof error === 'object' ? records.get(error) : undefined;
}

/** The node that a type error was reported for. */
export function TypeDiagnosticNodeOf(error: object): ParseNode | undefined {
  return obligations.get(error)?.node;
}

/** Source ownership is supplied by the obligation, including deferred obligations. */
export function TypeDiagnosticApplies(rule: TypeDiagnosticRule, node: ParseNode): boolean {
  const entry = byRule.get(rule);
  if (!entry) throw new Error(`Unregistered type diagnostic rule: ${rule}`);
  return IsCheckedCode(node) || (entry.applicability === 'always' && BreaksDeclaredContract(node, valueRules.has(rule)));
}

/** The type errors of a check. One whose rule doesn't apply where it is reported never enters the list, whoever reports it. */
export class TypeDiagnosticList extends Array<ObjectValue> {
  static override get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  readonly #placeOf: (node: ParseNode) => ParseNode;

  /** _placeOf_ answers the position of the check for a report that names no node of its own. */
  constructor(placeOf: (node: ParseNode) => ParseNode) {
    super();
    this.#placeOf = placeOf;
  }

  takes(rule: TypeDiagnosticRule, node: ParseNode): boolean {
    return TypeDiagnosticApplies(rule, this.#placeOf(node));
  }

  override push(...errors: ObjectValue[]): number {
    return super.push(...errors.filter((error) => {
      const obligation = obligations.get(error);
      return !obligation || this.takes(obligation.rule, obligation.node);
    }));
  }
}

/** A more precise source span retains the owner's checked unit and declaration. An origin is another part of the source the diagnostic depends on. */
export type TypeDiagnosticSource = ParseNode | { readonly owner: ParseNode, readonly site: ParseNode, readonly origin?: ParseNode };
export function CreateTypeDiagnostic(rule: TypeDiagnosticRule, source: TypeDiagnosticSource, phase: TypeDiagnosticPhase,
  message: string, ...args: readonly Formattable[]): ThrowCompletion {
  const entry = byRule.get(rule);
  if (!entry) throw new Error(`Unregistered type diagnostic rule: ${rule}`);
  if (!(entry.phases as readonly string[]).includes(phase)) throw new Error(`Invalid diagnostic phase for ${rule}: ${phase}`);
  const completion = (Throw.StaticTypeError as (message: string, ...args: readonly Formattable[]) => ThrowCompletion)(message, ...args);
  const locate = (part: ParseNode | undefined): TypeDiagnosticLocation | undefined => part?.location
    ? Object.freeze({ start: part.location.startIndex, end: part.location.endIndex, nodeType: part.type }) : undefined;
  const node = 'type' in source ? source : source.owner;
  const site = 'type' in source ? source : source.site;
  const subject = node.type === 'CallExpression' ? node.CallExpression
    : node.type === 'NewExpression' ? node.MemberExpression : node;
  const declaration = subject?.type === 'IdentifierReference'
    ? locate(ResolveBindingDeclaration(subject, subject.name)?.node) : undefined;
  const origin = 'type' in source ? undefined : locate(source.origin);
  obligations.set(completion.Value, { rule, node });
  records.set(completion.Value, Object.freeze({
    code: entry.code, rule, phase, errorClass: 'StaticTypeError', checked: IsCheckedCode(node),
    applicability: entry.applicability, unit: locate(CheckedCodeOwner(node)), location: locate(site) ?? locate(node),
    arguments: Object.freeze(args.map((arg) => format(arg))),
    related: Object.freeze([
      ...(declaration ? [Object.freeze({ ...declaration, role: 'declaration' as const })] : []),
      ...(origin ? [Object.freeze({ ...origin, role: 'origin' as const })] : []),
    ]),
  }));
  return completion;
}

/** Applicability is decided before allocating or formatting an error. Facts are not changed here. */
export function ReportTypeDiagnostic(errors: TypeDiagnosticList, rule: TypeDiagnosticRule, source: TypeDiagnosticSource,
  phase: TypeDiagnosticPhase, message: string, ...args: readonly Formattable[]): void {
  if (!errors.takes(rule, 'type' in source ? source : source.owner)) return;
  errors.push(CreateTypeDiagnostic(rule, source, phase, message, ...args).Value as ObjectValue);
}

import type { ParseNode } from '../parser/ParseNode.mts';
import type { ObjectValue } from '../value.mts';
import type { ThrowCompletion } from '../completion.mts';
import { Throw, format, type Formattable } from '../host-defined/error-messages.mts';
import { IsCheckedCode, CheckedCodeOwner } from './checked-code.mts';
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

const byRule = new Map<TypeDiagnosticRule, typeof TypeDiagnosticCatalog[number]>(TypeDiagnosticCatalog.map((entry) => [entry.rule, entry]));
const records = new WeakMap<object, TypeDiagnosticRecord>();

/** Host diagnostics never add a property to an ECMAScript Error or program object. */
export function TypeDiagnosticOf(error: unknown): TypeDiagnosticRecord | undefined {
  return error !== null && typeof error === 'object' ? records.get(error) : undefined;
}

/** Source ownership is supplied by the obligation, including deferred obligations. */
export function TypeDiagnosticApplies(rule: TypeDiagnosticRule, node: ParseNode): boolean {
  const entry = byRule.get(rule);
  if (!entry) throw new Error(`Unregistered type diagnostic rule: ${rule}`);
  return entry.applicability === 'always' || IsCheckedCode(node);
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
export function ReportTypeDiagnostic(errors: ObjectValue[], rule: TypeDiagnosticRule, source: TypeDiagnosticSource,
  phase: TypeDiagnosticPhase, message: string, ...args: readonly Formattable[]): void {
  if (!TypeDiagnosticApplies(rule, 'type' in source ? source : source.owner)) return;
  errors.push(CreateTypeDiagnostic(rule, source, phase, message, ...args).Value as ObjectValue);
}

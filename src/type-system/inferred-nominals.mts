import type { ParseNode } from '../parser/ParseNode.mts';
import { DeclarativeEnvironmentRecord, GlobalEnvironmentRecord, type EnvironmentRecord } from '../execution-context/Environment.mts';
import { ObjectValue, Value } from '../value.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import type { TypeRecord } from './records.mts';
import { SameArgumentList } from './relations.mts';
import { InferredConstTypeOf } from './check.mts';
import { InstantiateCheckedBindings, InstantiateLexicalSymbolKeys } from './checked-bindings.mts';

// Find the lexical owner without evaluating a binding read. A direct literal's
// written signature can be available before its immutable binding is initialized.
function immutableBinding(environment: EnvironmentRecord, name: string) {
  for (let env: EnvironmentRecord | null = environment; env; env = env.OuterEnv) {
    const holder = env instanceof GlobalEnvironmentRecord ? env.DeclarativeRecord : env;
    if (!(holder instanceof DeclarativeEnvironmentRecord)) return undefined;
    const binding = holder.bindings.get(Value(name));
    if (!binding) continue;
    if (binding.indirect || binding.refLocation || binding.mutable !== false) return undefined;
    return { environment: holder, value: binding.initialized ? binding.value : undefined };
  }
  return undefined;
}

type ForwardingSource = { reference: ParseNode.IdentifierReference, binding: ParseNode };
const forwardingSources = new WeakMap<object, readonly ForwardingSource[] | null>();

function insideBody(node: ParseNode, body: ParseNode): boolean {
  for (let at: ParseNode | undefined = node; at; at = at.parent) {
    if (at === body) return true;
  }
  return false;
}

function unparenthesized(node: ParseNode | null | undefined): ParseNode | undefined {
  while (node?.type === 'ParenthesizedExpression') node = node.Expression;
  return node ?? undefined;
}

/** Follow ordinary local const aliases by declaration, without reading them. */
function capturedSource(node: ParseNode | undefined, body: ParseNode): ForwardingSource | undefined {
  const seen = new Set<ParseNode>();
  let reference = unparenthesized(node);
  while (reference?.type === 'IdentifierReference') {
    const binding = ResolveBindingDeclaration(reference, reference.name);
    if (binding?.kind !== 'const' || seen.has(binding.node)) return undefined;
    seen.add(binding.node);
    if (!insideBody(binding.node, body)) return { reference, binding: binding.node };
    // A written conversion, reference or destructuring is not a value alias.
    const declaration = binding.node;
    if (declaration.type !== 'LexicalBinding' || !declaration.BindingIdentifier
      || declaration.Ref || declaration.TypeAnnotation || declaration.TypedInitializer) return undefined;
    reference = unparenthesized(binding.initializer);
  }
  return undefined;
}

/** Every written return must forward a proven captured immutable source. */
function sourcesOf(body: ParseNode): readonly ForwardingSource[] | undefined {
  if (forwardingSources.has(body)) return forwardingSources.get(body) ?? undefined;
  const expressions: (ParseNode | null)[] = [];
  const pending: ParseNode[] = [body];
  while (pending.length) {
    const node = pending.pop()!;
    if (node !== body && /(?:Function|Generator|Method|Class)/.test(node.type)) continue;
    if (node.type === 'ReturnStatement') {
      expressions.push(node.Expression);
      continue;
    }
    if (node.type === 'ExpressionBody') {
      expressions.push(node.AssignmentExpression);
      continue;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent') continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child === 'object' && typeof child.type === 'string') pending.push(child);
      }
    }
  }
  const sources: ForwardingSource[] = [];
  for (const expression of expressions) {
    const call = unparenthesized(expression);
    const source = call?.type === 'CallExpression' ? capturedSource(call.CallExpression, body) : undefined;
    if (!source) {
      forwardingSources.set(body, null);
      return undefined;
    }
    if (!sources.some((other) => other.binding === source.binding)) sources.push(source);
  }
  forwardingSources.set(body, sources.length ? sources : null);
  return sources.length ? sources : undefined;
}

type Nominal = Extract<TypeRecord, { Kind: 'nominal' }>;

// Select one independently identified member. Two activations of the same
// source class can have identical written arguments and different identities.
function nominalMember(result: TypeRecord | undefined, expected: Nominal): Nominal | undefined {
  const members = result?.Kind === 'union' || result?.Kind === 'intersection' ? result.Members : [result];
  const matches = members.filter((member): member is Nominal => member?.Kind === 'nominal'
    && member.Declaration === expected.Declaration && SameArgumentList(member.Arguments, expected.Arguments, []));
  return matches.length === 1 ? matches[0] : undefined;
}

function storedLiteral(binding: ParseNode) {
  if (binding.type !== 'LexicalBinding' || binding.Ref || binding.TypeAnnotation) return undefined;
  const fn = unparenthesized(binding.TypedInitializer?.AssignmentExpression ?? binding.Initializer);
  if (fn?.type !== 'ArrowFunction' && fn?.type !== 'FunctionExpression') return undefined;
  const type = InferredConstTypeOf(binding);
  return type?.Kind === 'function' && type.Signatures.length === 1 ? { fn, signature: type.Signatures[0] } : undefined;
}

/** Close a source class from its declaring context, never a returned value. */
export function CloseInferredNominal(type: TypeRecord, value: unknown,
  publication: (fn: unknown) => TypeRecord | undefined, visiting?: Set<TypeRecord>): TypeRecord {
  // A protocol result can retain source classes below its root.
  // Close those from the declaring callable's environment too; inspecting a
  // function or generator must not execute it to discover their identities.
  if (type.Kind === 'union' || type.Kind === 'intersection') {
    visiting ??= new Set();
    if (visiting.has(type)) return type;
    visiting.add(type);
    const Members = type.Members.map((member) => CloseInferredNominal(member, value, publication, visiting));
    visiting.delete(type);
    return Members.every((member, i) => member === type.Members[i]) ? type : { ...type, Members };
  }
  // A top-level class is fixed by the resolved source environment. A class
  // inside a factory must instead retain its particular creation environment.
  let owner = type.Kind === 'nominal' ? type.Declaration.parent : undefined;
  if (owner?.type === 'ExportDeclaration') owner = owner.parent;
  if (type.Kind === 'nominal' && (type.LibraryName
    || !type.Arguments.length && (owner?.type === 'ModuleBody' || owner?.type === 'ScriptBody'))) {
    const environment = (value as { Environment?: EnvironmentRecord }).Environment;
    return environment ? InstantiateCheckedBindings(new Map([['result', type]]), environment).get('result')! : type;
  }
  if (type.Kind !== 'nominal') {
    const environment = (value as { Environment?: EnvironmentRecord }).Environment;
    return environment ? InstantiateLexicalSymbolKeys(type, environment) : type;
  }
  if (type.Constructor || type.DeclarationIdentity
    || (type.Declaration.type !== 'ClassDeclaration' && type.Declaration.type !== 'ClassExpression')) return type;
  type Source = { Environment?: EnvironmentRecord, ECMAScriptCode?: ParseNode | null };
  const seen = new Map<EnvironmentRecord, Set<ParseNode | null>>();
  const pending: Source[] = [value as Source];
  let constructor: ObjectValue | undefined;
  let declarationIdentity: object | undefined;
  let arguments_: readonly (TypeRecord | number)[] | undefined;
  const admitConstructor = (candidate: ObjectValue): boolean => {
    if (constructor && constructor !== candidate) return false;
    constructor = candidate;
    return true;
  };
  while (pending.length) {
    const fn = pending.pop()!;
    if (!fn.Environment) return type;
    const body = fn.ECMAScriptCode ?? null;
    let visited = seen.get(fn.Environment);
    if (!visited) seen.set(fn.Environment, visited = new Set());
    if (visited.has(body)) continue;
    visited.add(body);
    const sources = body && sourcesOf(body);
    if (sources) {
      for (const source of sources) {
        const binding = immutableBinding(fn.Environment, source.reference.name);
        if (!binding) return type;
        const dependency = binding.value;
        let result = nominalMember(dependency instanceof ObjectValue ? publication(dependency) : undefined, type);
        let producer: Source | undefined = dependency as Source | undefined;
        if (!result) {
          const literal = storedLiteral(source.binding);
          if (!literal || dependency && (dependency as Source).ECMAScriptCode?.parent !== literal.fn) return type;
          const written = literal.signature.Return;
          result = nominalMember(written ?? literal.signature.InferredReturn ?? undefined, type);
          if (!result) return type;
          // A written result belongs to this declaration, even when the named
          // peer has not run its initializer. An inferred peer can forward
          // another capture, so continue following its own body and scope.
          producer = { Environment: binding.environment, ECMAScriptCode: written ? null
            : literal.fn.type === 'ArrowFunction' ? literal.fn.ConciseBody : literal.fn.FunctionBody };
        }
        if (result.Constructor instanceof ObjectValue) {
          if (!admitConstructor(result.Constructor)) return type;
          if (declarationIdentity && declarationIdentity !== result.DeclarationIdentity) return type;
          declarationIdentity = result.DeclarationIdentity;
          if (arguments_ && !SameArgumentList(arguments_, result.Arguments, [])) return type;
          arguments_ = result.Arguments;
        } else if (producer) pending.push(producer);
        else return type;
      }
      continue;
    }
    // Complete every source class from its lexical activation, including
    // nongeneric arguments. The mutable class value cannot choose its type.
    const closed = InstantiateCheckedBindings(new Map([['result', type]]), fn.Environment).get('result')!;
    if (closed.Kind !== 'nominal' || !(closed.Constructor instanceof ObjectValue)
      || !admitConstructor(closed.Constructor)) return type;
    if (declarationIdentity && declarationIdentity !== closed.DeclarationIdentity) return type;
    declarationIdentity = closed.DeclarationIdentity;
    if (arguments_ && !SameArgumentList(arguments_, closed.Arguments, [])) return type;
    arguments_ = closed.Arguments;
  }
  return constructor ? { ...type, Constructor: constructor, DeclarationIdentity: declarationIdentity, Arguments: arguments_ ?? type.Arguments } : type;
}

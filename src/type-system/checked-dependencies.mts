import type { ParseNode } from '../parser/ParseNode.mts';
import { isBuiltinTypeNameString } from '../parser/IdentifierParser.mts';
import { FunctionLikeUnits } from '../parser/TypedStrictness.mts';
import { IsCheckedCode } from './checked-code.mts';
import {
  ModuleBindingDeclaration, ResolveBindingDeclaration, ScriptBindingDeclaration, type BindingDeclaration,
} from './compile-time-evaluability.mts';

// #sec-type-rule-applicability: outside checked code a construct is refused for a
// declared type alone, and a type that is found out from such code is not one.
// The two questions below follow a value through plain code to where it comes
// from. What it finds is declared where that is checked code, in this source text
// or in one that it takes a name from, or a name that this proposal adds.

type AnyNode = ParseNode & Record<string, unknown>;
type Class = ParseNode.ClassDeclaration | ParseNode.ClassExpression;
/** What is taken of a value, in order: a member by its name, any element, the result of a call, an instance or the constructor of a class. */
type Path = readonly string[];
const CALL = '()';
const ELEMENT = '[]';
const INSTANCE = 'new ';
const CONSTRUCTOR = 'constructor ';
type Source = readonly [node: ParseNode, path: Path];

/** A binding of a module, by its local name. */
export interface ModuleBinding { readonly module: ParseNode.Module, readonly name: string }
/** What an import stands for: a binding, or the exports of a module where it is a namespace. */
export type OuterName = ModuleBinding | ((name: string) => OuterName | undefined);
/** The names of another source text that a source text uses. */
export interface OuterNames {
  readonly imported?: (name: string) => OuterName | undefined;
  /** The Script before this one that declares a global. */
  readonly script?: (name: string) => ParseNode.Script | undefined;
}
const outerNames = new WeakMap<ParseNode, OuterNames>();
type Answers = WeakMap<ParseNode, Map<string, boolean>>;
let answers: readonly [declared: Answers, ofProgram: Answers] = [new WeakMap(), new WeakMap()];
export const OuterNamesOf = (root: ParseNode): OuterNames | undefined => outerNames.get(root);
export function SetOuterNames(root: ParseNode, names: OuterNames): void {
  outerNames.set(root, names);
  answers = [new WeakMap(), new WeakMap()];
}

const skipped = new Set(['parent', 'location', 'strict', 'sourceText', 'tokenLog', 'TypeAnnotation', 'TypeParameters']);
const isNode = (value: unknown): value is AnyNode => !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';
const isClass = (node: ParseNode | undefined): node is Class => node?.type === 'ClassDeclaration' || node?.type === 'ClassExpression';
const isArrow = (node: ParseNode): boolean => node.type === 'ArrowFunction' || node.type === 'AsyncArrowFunction';
const rootOf = (node: ParseNode): ParseNode => {
  while (node.parent) node = node.parent;
  return node;
};
const childrenOf = (node: AnyNode): AnyNode[] => Object.entries(node).flatMap(([key, value]) => (skipped.has(key) ? []
  : Array.isArray(value) ? value.filter(isNode) : isNode(value) ? [value] : []));
/** The nodes below one, without those of the functions and classes that it contains. */
function* within(node: AnyNode): Generator<AnyNode> {
  for (const child of childrenOf(node)) {
    yield child;
    if (!FunctionLikeUnits.has(child.type) && !isClass(child)) yield* within(child);
  }
}

/** The name of a member, by the syntax that names it. */
const keyOf = (name: unknown): string => {
  if (!isNode(name)) return ELEMENT;
  switch (name.type) {
    case 'IdentifierName': case 'IdentifierReference': case 'BindingIdentifier': return name.name as string;
    case 'PrivateIdentifier': return `#${name.name}`;
    case 'StringLiteral': case 'NumericLiteral': return String(name.value);
    case 'ParenthesizedExpression': return keyOf(name.Expression);
    case 'PropertyName': return keyOf(name.ComputedPropertyName);
    default: return ELEMENT;
  }
};
const memberKey = (node: AnyNode): string => (node.PrivateIdentifier ? `#${(node.PrivateIdentifier as { name: string }).name}`
  : keyOf(node.IdentifierName ?? node.Expression));

/** The places in a pattern that take a value, each with what it takes of the whole. */
export function PlacesIn(pattern: ParseNode): Iterable<{ readonly place: ParseNode, readonly path: Path } | { readonly value: ParseNode, readonly place: ParseNode }> {
  return placesIn(pattern as AnyNode);
}
function* placesIn(pattern: AnyNode, path: Path = []): Generator<{ place: AnyNode, path: Path } | { value: AnyNode, place: AnyNode }> {
  const element = function* (item: AnyNode | null | undefined, at: Path): Generator<{ place: AnyNode, path: Path } | { value: AnyNode, place: AnyNode }> {
    if (!item || item.type === 'Elision') return;
    const target = (item.BindingIdentifier ?? item.BindingPattern ?? item.DestructuringAssignmentTarget ?? item.IdentifierReference
      ?? (item.type === 'AssignmentExpression' ? item.LeftHandSideExpression : undefined)) as AnyNode | undefined ?? item;
    const places = [...target === item && !/Pattern$|Literal$/.test(item.type) ? [{ place: item, path: at }] : placesIn(target, at)];
    yield* places;
    const fallback = item.Initializer ?? (item.type === 'AssignmentExpression' ? item.AssignmentExpression : undefined);
    if (isNode(fallback)) for (const { place } of places) yield { value: fallback, place };
  };
  switch (pattern.type as string) {
    case 'ObjectBindingPattern': case 'ObjectAssignmentPattern': case 'ObjectLiteral': {
      const properties = (pattern.BindingPropertyList ?? pattern.AssignmentPropertyList ?? pattern.PropertyDefinitionList) as readonly AnyNode[];
      for (const property of properties) {
        const inner = (property.BindingElement ?? property.AssignmentElement ?? property.AssignmentExpression) as AnyNode | undefined;
        if (property.type === 'PropertyDefinition' && !property.PropertyName) yield* element(inner, path);
        else yield* element(inner ?? property, [...path, keyOf(property.PropertyName ?? property.BindingIdentifier ?? property.IdentifierReference ?? property)]);
      }
      yield* element((pattern.BindingRestProperty ?? pattern.AssignmentRestProperty) as AnyNode | undefined, path);
      return;
    }
    case 'ArrayBindingPattern': case 'ArrayAssignmentPattern': case 'ArrayLiteral':
      for (const item of (pattern.BindingElementList ?? pattern.AssignmentElementList ?? pattern.ElementList) as readonly AnyNode[]) {
        if (item.type === 'SpreadElement') yield* element(item.AssignmentExpression as AnyNode, path);
        else yield* element(item, [...path, ELEMENT]);
      }
      yield* element((pattern.BindingRestElement ?? pattern.AssignmentRestElement) as AnyNode | undefined, path);
      return;
    case 'ParenthesizedExpression':
      yield* placesIn(pattern.Expression as unknown as AnyNode, path);
      return;
    default:
      yield { place: pattern, path };
  }
}

/** Every value that a source text gives to a name: by its initializer, a store, a loop or a default. */
const valuesByRoot = new WeakMap<ParseNode, Map<string, { place: AnyNode, source: Source }[]>>();
function valuesIn(root: ParseNode): Map<string, { place: AnyNode, source: Source }[]> {
  let values = valuesByRoot.get(root);
  if (values) return values;
  valuesByRoot.set(root, values = new Map());
  const add = (pattern: unknown, value: unknown, path: Path = []): void => {
    if (!isNode(pattern)) return;
    for (const entry of placesIn(pattern, path)) {
      const { name } = entry.place;
      const given = 'value' in entry ? entry.value : value;
      if (typeof name !== 'string' || !isNode(given)) continue;
      const known = values.get(name);
      const item = { place: entry.place, source: [given, 'value' in entry ? [] : entry.path] as const };
      if (known) known.push(item);
      else values.set(name, [item]);
    }
  };
  const visit = (node: AnyNode): void => {
    switch (node.type) {
      case 'LexicalBinding': case 'VariableDeclaration':
        add(node.BindingIdentifier ?? node.BindingPattern, node.Initializer);
        break;
      case 'AssignmentExpression':
        add(node.LeftHandSideExpression, node.AssignmentExpression);
        break;
      case 'ForOfStatement': case 'ForAwaitStatement': {
        const binding = (node.ForDeclaration?.ForBinding ?? node.ForBinding) as AnyNode | undefined;
        add(binding ? binding.BindingIdentifier ?? binding.BindingPattern : node.LeftHandSideExpression, node.AssignmentExpression, [ELEMENT]);
        break;
      }
      default:
    }
    childrenOf(node).forEach(visit);
  };
  visit(root as AnyNode);
  return values;
}

/** What the program gives to the variable that a name stands for, apart from what a pattern takes out of a value. */
export function ValuesGivenTo(reference: ParseNode.IdentifierReference): readonly ParseNode[] {
  const { name } = reference;
  const declaration = ResolveBindingDeclaration(reference, name);
  if (!declaration || !['const', 'let', 'var'].includes(declaration.kind)) return [];
  return (valuesIn(rootOf(reference)).get(name) ?? [])
    .filter(({ place, source: [, path] }) => !path.length && ResolveBindingDeclaration(place, name)?.node === declaration.node).map(({ source: [value] }) => value);
}

const membersOf = (cls: Class): readonly AnyNode[] => (cls.ClassTail.ClassBody ?? []) as unknown as readonly AnyNode[];
const nameOfMember = (element: AnyNode): string => keyOf(element.ClassElementName);
const isGetter = (element: AnyNode): boolean => element.type === 'MethodDefinition' && !element.UniqueFormalParameters && !element.PropertySetParameterList;
/** The expressions that a function returns or yields. */
function* resultsOf(fn: AnyNode): Generator<ParseNode> {
  const concise = (fn.ConciseBody ?? fn.AsyncConciseBody) as AnyNode | undefined;
  if (isNode(concise?.ExpressionBody)) {
    yield (concise.ExpressionBody as unknown as { AssignmentExpression: ParseNode }).AssignmentExpression;
    return;
  }
  const body = (concise ?? fn.FunctionBody ?? fn.GeneratorBody ?? fn.AsyncBody ?? fn.AsyncGeneratorBody) as AnyNode | undefined;
  if (!body) return;
  for (const node of within(body)) {
    if (node.type === 'ReturnStatement' && node.Expression) yield node.Expression;
    else if (node.type === 'YieldExpression' && node.AssignmentExpression) yield node.AssignmentExpression;
  }
}

/** The function, or the element of a class, that gives `this` its meaning at a position. */
const receiverHome = (node: ParseNode): ParseNode | undefined => {
  let at = node.parent;
  while (at && (isArrow(at) || !(FunctionLikeUnits.has(at.type) || at.type === 'FieldDefinition' || at.type === 'ClassStaticBlock'))) at = at.parent;
  return at;
};
const classAround = (node: ParseNode): Class | undefined => {
  let at = node.parent;
  while (at && !isClass(at)) at = at.parent;
  return at;
};
const receiverOf = (node: ParseNode, path: Path): Source[] => {
  const home = receiverHome(node);
  const holder = home?.parent?.type === 'ClassTail' ? home.parent.parent : home?.parent;
  if (isClass(holder)) return [[holder, (home as { static?: boolean }).static || home!.type === 'ClassStaticBlock' ? path : [INSTANCE, ...path]]];
  return holder?.type === 'ObjectLiteral' ? [[holder, path]] : [];
};

/** The names that this proposal adds to the global scope, beside those of its types. */
const addedNames = new Set(['Range', 'Bound', 'Interval', 'Identity', 'TokenStream', 'IteratorResult', 'PromiseSettledResult', 'Iterable', 'IterableIterator', 'AsyncIterator', 'AsyncIterable',
  'AsyncIterableIterator', 'Composite', 'SoA', 'Span', 'TypeName', 'value', 'plain', 'int', 'uint', 'vector']);

export const NamesAddition = (name: string): boolean => isBuiltinTypeNameString(name) || addedNames.has(name);

const calleeOf = (call: AnyNode): ParseNode => (call.CallExpression ?? call.MemberExpression) as ParseNode;
/** The unresolved name at the start of an expression, as `Object` is of `Object.freeze`. */
const startsAtGlobal = (expression: ParseNode): boolean => {
  let at = expression as AnyNode;
  while (at.type === 'MemberExpression' || at.type === 'ParenthesizedExpression') at = (at.type === 'MemberExpression' ? at.MemberExpression : at.Expression) as AnyNode;
  return at.type === 'IdentifierReference' ? !ResolveBindingDeclaration(at, at.name) : /Literal$/.test(at.type);
};
const argumentsOf = (call: AnyNode): Source[] => ((call.Arguments ?? []) as readonly AnyNode[])
  .map((argument) => [argument.type === 'SpreadElement' ? argument.AssignmentExpression : argument, []] as const);
/** The steps of an optional chain after its first value. */
const chainSteps = (chain: AnyNode | null | undefined): Path => (chain
  ? [...chainSteps(chain.OptionalChain as AnyNode | null), chain.Arguments ? CALL : memberKey(chain)] : []);

const fromDeclaration = (declaration: BindingDeclaration, name: string, path: Path): readonly Source[] | 'declared' => {
  const { kind, node } = declaration;
  switch (kind) {
    case 'function': case 'class': return [[node, path]];
    case 'const': case 'let': case 'var': return (valuesIn(rootOf(node)).get(name) ?? [])
      .filter(({ place }) => ResolveBindingDeclaration(place, name)?.node === node).map(({ source: [value, taken] }) => [value, [...taken, ...path]]);
    case 'parameter': {
      const parameters = ((node as AnyNode).FormalParameters ?? (node as AnyNode).ArrowParameters ?? (node as AnyNode).UniqueFormalParameters
        ?? (node as AnyNode).PropertySetParameterList ?? []) as readonly AnyNode[];
      const defaults = parameters.flatMap((parameter) => [
        ...isNode(parameter.Initializer) ? [[parameter.Initializer, path] as const] : [],
        ...isNode(parameter.BindingPattern) ? [...placesIn(parameter.BindingPattern)].flatMap((entry): Source[] => ('value' in entry && entry.place.name === name ? [[entry.value, path]] : [])) : [],
      ]);
      const stores = (valuesIn(rootOf(node)).get(name) ?? []).filter(({ place }) => ResolveBindingDeclaration(place, name)?.node === node);
      // A function that is handed over has the types that its receiver declares for it.
      return [...defaults, ...stores.map(({ source: [value, taken] }): Source => [value, [...taken, ...path]]), ...contractsFor(node)];
    }
    case 'catch': return [];
    case 'import': {
      let target = outerNames.get(rootOf(node))?.imported?.(name);
      let rest = path;
      for (; typeof target === 'function' && rest.length; rest = rest.slice(1)) target = target(rest[0]!);
      return target && typeof target !== 'function' ? fromModule(target, rest) : [];
    }
    // A type is declared by syntax that this proposal adds.
    default: return 'declared';
  }
};
/** What the `export default` of a module exports. */
export function DefaultExportOf(module: ParseNode.Module): ParseNode | undefined {
  const items = (module.ModuleBody?.ModuleItemList ?? []) as unknown as readonly AnyNode[];
  const exported = items.find((item) => item.type === 'ExportDeclaration' && item.default) as AnyNode | undefined;
  const value = exported && (exported.HoistableDeclaration ?? exported.ClassDeclaration ?? exported.AssignmentExpression);
  return isNode(value) ? value : undefined;
}
const fromModule = ({ module, name }: ModuleBinding, path: Path): readonly Source[] | 'declared' => {
  const declaration = ModuleBindingDeclaration(module, name);
  if (declaration) return fromDeclaration(declaration, name, path);
  const value = name === '*default*' ? DefaultExportOf(module) : undefined;
  return value ? [[value, path]] : [];
};

/** What a value of a class or its constructor takes a step from. */
const stepInClass = (cls: Class, path: Path): readonly Source[] => {
  const heritage = (cls.ClassTail as unknown as { ClassHeritage?: ParseNode | null }).ClassHeritage;
  const inherited = (rest: Path): Source[] => (heritage ? [[heritage, rest]] : []);
  const [first, ...rest] = path;
  const elements = membersOf(cls);
  if (first === undefined || (first === INSTANCE && !rest.length)) return [...elements.map((element): Source => [element, []]), ...inherited(path)];
  if (first === CONSTRUCTOR) {
    const constructors = elements.filter((element) => !element.static && FunctionLikeUnits.has(element.type) && nameOfMember(element) === 'constructor');
    return constructors.length ? constructors.map((element) => [element, []]) : inherited(path);
  }
  const instance = first === INSTANCE;
  const [name, ...after] = instance ? rest : path;
  const found = elements.filter((element) => !!element.static !== instance && element.ClassElementName && [name, ELEMENT].includes(nameOfMember(element)));
  return found.length ? found.map((element) => [element, isGetter(element) ? [CALL, ...after] : after]) : inherited(path);
};

/** Where what is taken of a value comes from: the nodes to ask next, or that a name says it. */
function step(node: AnyNode, path: Path): readonly Source[] | 'declared' {
  if (FunctionLikeUnits.has(node.type)) {
    const [first, ...rest] = path;
    if (first === CALL) return [...resultsOf(node)].map((result) => [result, /Generator/.test(node.type) ? [] : rest]);
    return first === 'call' || first === 'apply' || first === 'bind' ? [[node, rest]] : [];
  }
  switch (node.type) {
    case 'ParenthesizedExpression': return [[node.Expression, path]];
    case 'CommaOperator': return [[node.ExpressionList.at(-1)!, path]];
    case 'ConditionalExpression': return [[node.AssignmentExpression_a, path], [node.AssignmentExpression_b, path]];
    case 'LogicalANDExpression': return [[node.LogicalANDExpression, path], [node.BitwiseORExpression, path]];
    case 'LogicalORExpression': return [[node.LogicalORExpression, path], [node.LogicalANDExpression, path]];
    case 'CoalesceExpression': return [[node.CoalesceExpressionHead, path], [node.BitwiseORExpression, path]];
    case 'AssignmentExpression': return [[node.AssignmentExpression, path], ...node.AssignmentOperator === '=' ? [] : [[node.LeftHandSideExpression, path] as const]];
    case 'AwaitExpression': return [[node.UnaryExpression as unknown as ParseNode, path]];
    case 'LexicalBinding': case 'VariableDeclaration': case 'SingleNameBinding': case 'BindingRestElement': case 'BindingRestProperty': case 'ForBinding':
      return isNode(node.BindingIdentifier) ? [[node.BindingIdentifier, path]] : [];
    case 'IdentifierReference': case 'BindingIdentifier': {
      const { name } = node;
      const declaration = ResolveBindingDeclaration(node, name);
      if (declaration) return fromDeclaration(declaration, name, path);
      const script = outerNames.get(rootOf(node))?.script?.(name);
      const earlier = script && ScriptBindingDeclaration(script, name);
      if (earlier) return fromDeclaration(earlier, name, path);
      return NamesAddition(name) ? 'declared' : [];
    }
    case 'MemberExpression': return [[node.MemberExpression, [memberKey(node), ...path]]];
    case 'OptionalExpression': return [[node.MemberExpression as unknown as ParseNode, [...chainSteps(node.OptionalChain as unknown as AnyNode), ...path]]];
    case 'ThisExpression': case 'SuperCall': return receiverOf(node, path);
    case 'SuperProperty': {
      const heritage = (classAround(node)?.ClassTail as unknown as { ClassHeritage?: ParseNode | null } | undefined)?.ClassHeritage;
      const home = receiverHome(node) as { static?: boolean } | undefined;
      return heritage ? [[heritage, [...home?.static ? [] : [INSTANCE], memberKey(node), ...path]]] : [];
    }
    case 'CallExpression': case 'TaggedTemplateExpression': case 'NewExpression': {
      const callee = calleeOf(node);
      return [[callee, [node.type === 'NewExpression' ? INSTANCE : CALL, ...path]], ...startsAtGlobal(callee) ? argumentsOf(node) : []];
    }
    case 'ClassDeclaration': case 'ClassExpression': return stepInClass(node, path);
    case 'FieldDefinition': return node.Initializer ? [[node.Initializer, path]] : [];
    case 'ObjectLiteral': {
      const [name, ...rest] = path;
      return (node.PropertyDefinitionList as unknown as readonly AnyNode[]).flatMap((property): Source[] => {
        if (property.type === 'PropertyDefinition' && !property.PropertyName) return [[property.AssignmentExpression, path]];
        const key = keyOf(property.PropertyName ?? property.ClassElementName ?? property);
        if (name !== undefined && name !== ELEMENT && key !== name && key !== ELEMENT) return [];
        return [[property.type === 'PropertyDefinition' ? property.AssignmentExpression : property, isGetter(property) ? [CALL, ...rest] : rest]];
      });
    }
    case 'ArrayLiteral': {
      const [name, ...rest] = path;
      return (node.ElementList as unknown as readonly AnyNode[]).filter((element) => element.type !== 'Elision').map((element) => (element.type === 'SpreadElement'
        ? [element.AssignmentExpression, path] : [element, name === ELEMENT ? rest : []]));
    }
    case 'UnaryExpression': case 'UpdateExpression': case 'AdditiveExpression': case 'MultiplicativeExpression': case 'ExponentiationExpression': case 'ShiftExpression':
    case 'BitwiseANDExpression': case 'BitwiseORExpression': case 'BitwiseXORExpression':
      return childrenOf(node).map((operand) => [operand, []]);
    default: return [];
  }
}

const LONGEST_PATH = 12;
/**
 * Whether some of the values comes from what is declared. _ofProgram_: a class of
 * the program and its instances count too, in code without types as well.
 */
function comesFromDeclaration(sources: readonly Source[], ofProgram = false): boolean {
  const found = answers[ofProgram ? 1 : 0];
  const seen: [Map<string, boolean>, string][] = [];
  const work = [...sources];
  while (work.length) {
    const [node, path] = work.pop()!;
    const key = path.join('\u0000');
    let known = found.get(node);
    if (!known) found.set(node, known = new Map());
    const answer = known.get(key);
    if (answer === true) {
      for (const [entries, entry] of seen) entries.delete(entry);
      return true;
    }
    if (answer === false || path.length > LONGEST_PATH) continue;
    // Taken for no while the search lasts, and for good if it finds nothing.
    known.set(key, false);
    seen.push([known, key]);
    const next = IsCheckedCode(node) || (ofProgram && isClass(node) && (!key || key === INSTANCE)) ? 'declared' : step(node as AnyNode, path);
    if (next === 'declared') {
      for (const [entries, entry] of seen) entries.delete(entry);
      known.set(key, true);
      return true;
    }
    work.push(...next);
  }
  return false;
}

/** The contract of the place that takes a value: a parameter by its callee, the target of a store. */
function contractsFor(value: ParseNode): Source[] {
  let node = value as AnyNode;
  // A `yield` has the contract of what it yields.
  for (let at = (node.type === 'YieldExpression' ? node : node.parent) as AnyNode | undefined; at; node = at, at = at.parent as AnyNode | undefined) {
    switch (at.type) {
      case 'CallExpression': case 'NewExpression': case 'SuperCall': case 'OptionalChain':
        // What is no callee is an argument, or a value that the checker takes out of one. What a
        // built-in function or constructor makes of it takes the type of the place that it goes to.
        if ([at.CallExpression, at.MemberExpression, at.OptionalChain].includes(node as never)) return [];
        return [...contractOf(at), ...at.type !== 'SuperCall' && at.type !== 'OptionalChain' && startsAtGlobal(calleeOf(at)) ? contractsFor(at) : []];
      case 'TaggedTemplateExpression': return node === at.TemplateLiteral ? contractOf(at) : [];
      case 'AssignmentExpression': return node === at.AssignmentExpression as unknown ? contractOf(at) : [];
      case 'ConditionalExpression':
        if (node === at.ShortCircuitExpression as unknown) return [];
        break;
      case 'CommaOperator':
        if (node !== at.ExpressionList.at(-1) as unknown) return [];
        break;
      case 'ReturnStatement': case 'YieldExpression': case 'ConciseBody': case 'AsyncConciseBody': {
        let fn: AnyNode | undefined = at;
        while (fn && !FunctionLikeUnits.has(fn.type)) fn = fn.parent as AnyNode | undefined;
        if (!fn) return [];
        at = fn;
        break;
      }
      case 'ParenthesizedExpression': case 'LogicalANDExpression': case 'LogicalORExpression': case 'CoalesceExpression': case 'SpreadElement': case 'ExpressionBody':
      case 'ObjectLiteral': case 'ArrayLiteral': case 'PropertyDefinition': case 'TemplateLiteral': break;
      default: return [];
    }
  }
  return [];
}
const placeContract = (target: AnyNode): Source[] => (target.type === 'ParenthesizedExpression' ? placeContract(target.Expression as unknown as AnyNode)
  : /Pattern$|Literal$/.test(target.type) ? [...placesIn(target)].flatMap(({ place }) => (place === target ? [] : placeContract(place)))
    : target.type === 'MemberExpression' ? [[target, []], [target.MemberExpression, []]] : [[target, []]]);
/** Whether an expression can stand for a function, a method or a class that the program or this proposal has. */
function standsForCallable(expression: ParseNode): boolean {
  const seen = new Map<ParseNode, Set<string>>();
  const work: Source[] = [[expression, []]];
  while (work.length) {
    const [node, path] = work.pop()!;
    if (!path.length && (FunctionLikeUnits.has(node.type) || isClass(node))) return true;
    const paths = seen.get(node) ?? seen.set(node, new Set()).get(node)!;
    const key = path.join('\u0000');
    if (paths.has(key) || path.length > LONGEST_PATH) continue;
    paths.add(key);
    const next = step(node as AnyNode, path);
    if (next === 'declared') return true;
    work.push(...next);
  }
  return false;
}
/** The functions and classes that a call hands to a built-in function, which calls them for the program. */
const callablesIn = (call: AnyNode): Source[] => (startsAtGlobal(calleeOf(call)) || (calleeOf(call) as AnyNode).type === 'MemberExpression'
  ? argumentsOf(call).filter(([argument]) => standsForCallable(argument)) : []);
/** What a construct has to satisfy by its own form. */
function contractOf(node: AnyNode): Source[] {
  if (FunctionLikeUnits.has(node.type)) return [[node, []]];
  const heritage = (cls: Class | undefined): ParseNode | null | undefined => (cls?.ClassTail as unknown as { ClassHeritage?: ParseNode | null } | undefined)?.ClassHeritage;
  switch (node.type) {
    case 'CallExpression': return [[node.CallExpression, []], ...callablesIn(node)];
    case 'TaggedTemplateExpression': return [[node.MemberExpression, []]];
    case 'NewExpression': return [[node.MemberExpression, [CONSTRUCTOR]], ...callablesIn(node)];
    case 'SuperCall': {
      const base = heritage(classAround(node));
      return base ? [[base, [CONSTRUCTOR]]] : [];
    }
    case 'OptionalChain': {
      let whole: AnyNode | undefined = node;
      while (whole && whole.type !== 'OptionalExpression') whole = whole.parent as AnyNode | undefined;
      return whole ? [[whole.MemberExpression as unknown as ParseNode, chainSteps(node.OptionalChain as unknown as AnyNode | null)]] : [];
    }
    case 'MemberExpression': return [[node.MemberExpression, []], [node, []]];
    case 'OptionalExpression': return [[node.MemberExpression as unknown as ParseNode, []], [node, []]];
    case 'AssignmentExpression': return placeContract(node.LeftHandSideExpression as unknown as AnyNode);
    case 'UpdateExpression': return placeContract((node.LeftHandSideExpression ?? node.UnaryExpression) as unknown as AnyNode);
    case 'ClassDeclaration': case 'ClassExpression': case 'ObjectLiteral': case 'IdentifierReference':
    case 'ConditionalExpression': case 'LogicalANDExpression': case 'LogicalORExpression': case 'CoalesceExpression': case 'CommaOperator': case 'ParenthesizedExpression':
      return [[node, []]];
    // What an operator or a hook of an operand declares.
    case 'RelationalExpression': case 'EqualityExpression': case 'AdditiveExpression': case 'MultiplicativeExpression': case 'ExponentiationExpression':
    case 'ShiftExpression': case 'BitwiseANDExpression': case 'BitwiseORExpression': case 'BitwiseXORExpression': case 'UnaryExpression':
      return childrenOf(node).map((operand) => [operand, []]);
    default: return [];
  }
}

const statement = /Statement$|Declaration$|^(?:LexicalBinding|Block|ScriptBody|ModuleBody|FunctionBody|Script|Module)$/;
/**
 * Whether what a construct outside checked code breaks is declared: the contract of
 * the construct, or that of the place its value goes to. _ofValue_: it is the value
 * itself that has the contract, as one with a hook that the language calls does.
 */
export function BreaksDeclaredContract(site: ParseNode, ofValue = false): boolean {
  const node = site as AnyNode;
  if (ofValue && DependsOnDeclaration(isNode(node.Initializer) ? node.Initializer : node)) return true;
  if (statement.test(node.type) && !isClass(node)) return comesFromDeclaration([...within(node)].flatMap(contractOf));
  // What a store or a pattern has around it: the place, and the value that a pattern takes apart.
  const stored = (): Source[] => {
    let place = node;
    let path: Path = [];
    while (place.parent && /^(?:ParenthesizedExpression|ObjectLiteral|ArrayLiteral|PropertyDefinition|SpreadElement|SingleNameBinding)$|Pattern$|^(?:Assignment|Binding)(?:Property|Element|Rest)/.test(place.parent.type)) {
      place = place.parent as AnyNode;
      if (place.type === 'BindingProperty' && place.PropertyName) path = [keyOf(place.PropertyName), ...path];
      else if (place.type === 'ArrayBindingPattern') path = [ELEMENT, ...path];
    }
    const at = place.parent as AnyNode | undefined;
    if ((at?.type === 'LexicalBinding' || at?.type === 'VariableDeclaration') && at.BindingPattern as unknown === place && at.Initializer) return [[at.Initializer, []], [at.Initializer, path]];
    return at?.type === 'AssignmentExpression' && at.LeftHandSideExpression as unknown === place || at?.type === 'UpdateExpression' ? placeContract(node) : [];
  };
  return comesFromDeclaration([...contractOf(node), ...contractsFor(node), ...stored(), ...isClass(node.parent) || node.parent?.type === 'ClassTail' ? contractOf(classAround(node) as AnyNode) : []]);
}
/** Whether the value of an expression, or of a name that a declaration binds, depends on what is declared. */
export function DependsOnDeclaration(value: ParseNode): boolean {
  return IsCheckedCode(value) || comesFromDeclaration([[value, []]]);
}
/**
 * #sec-anchored-contributions: whether the type of an expression comes from what the
 * program writes, which is what is declared and the construction of its classes.
 */
export function DerivesFromProgram(value: ParseNode): boolean {
  return IsCheckedCode(value) || comesFromDeclaration([[value, []]], true);
}
/** Whether what a function returns does, or what it is handed to declares its result. */
export function ResultDependsOnDeclaration(fn: ParseNode): boolean {
  return IsCheckedCode(fn) || comesFromDeclaration([[fn, [CALL]], ...contractsFor(fn)]);
}

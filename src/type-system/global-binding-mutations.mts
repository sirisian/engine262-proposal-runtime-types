import type { ParseNode } from '../parser/ParseNode.mts';
import { DeclarativeEnvironmentRecord, ResolveInitializedBinding, type EnvironmentRecord } from '../execution-context/Environment.mts';
import type { Realm } from '../execution-context/Realm.mts';
import { ObjectValue, Value, wellKnownSymbols } from '../value.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { AddWrittenNames, intrinsicData, intrinsicSourceIsStable } from './intrinsic-origin.mts';
import { intrinsicEffectOrigin } from './intrinsic-effect-origin.mts';
import { GlobalEffectValues, type MethodLookup, type PropertyLookup, TransparentInstanceElements, TransparentlyConstructedClass } from './global-effect-values.mts';
import { OrdinaryPrototypeLacks } from './literal-prototype.mts';
import { ProvenResumedDelegations } from './generator-intrinsics.mts';
import { ForPatternPositions } from './pattern-scopes.mts';
import { IsLexicalDeclaration } from './resource-declarations.mts';

/** Classify a direct child by whether loop control can revisit it. */
function loopPosition(loop: ParseNode, child: ParseNode): 'entry' | 'repeat' | undefined {
  switch (loop.type) {
    case 'ForStatement': {
      const { test, update } = ForPatternPositions(loop);
      return child === test || child === update || child === loop.Statement ? 'repeat' : 'entry';
    }
    case 'ForInStatement': return child === loop.Expression ? 'entry' : 'repeat';
    case 'ForOfStatement':
    case 'ForAwaitStatement': return child === loop.AssignmentExpression ? 'entry' : 'repeat';
    case 'WhileStatement':
    case 'DoWhileStatement': return 'repeat';
    default: return undefined;
  }
}

type Node = ParseNode & Record<string, unknown>;
type Origin = 'global' | 'eval' | 'Function' | 'dynamic-function' | 'Object' | 'Reflect'
  | 'String' | 'Symbol' | 'getOwnPropertyDescriptor' | 'reflect-getOwnPropertyDescriptor' | 'getOwnPropertyDescriptors' | 'prototype-setter' | 'create' | 'setPrototypeOf' | 'reflect-setPrototypeOf' | 'function-call' | 'function-apply' | 'function-bind' | 'set' | 'reflect-defineProperty' | 'defineProperty' | 'deleteProperty' | 'defineProperties' | 'assign' | 'opaque-value' | 'opaque-callable';
export const simpleErrorConstructorNames: ReadonlySet<string> = new Set(['Error', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'StaticTypeError']);
const allOrigins: readonly Origin[] = ['global', 'eval', 'Function', 'dynamic-function', 'Object', 'Reflect',
  'String', 'Symbol', 'getOwnPropertyDescriptor', 'reflect-getOwnPropertyDescriptor', 'getOwnPropertyDescriptors', 'prototype-setter', 'create', 'setPrototypeOf', 'reflect-setPrototypeOf', 'function-call', 'function-apply', 'function-bind', 'set', 'reflect-defineProperty', 'defineProperty', 'deleteProperty', 'defineProperties', 'assign', 'opaque-value', 'opaque-callable'];
type Binding = { node: ParseNode, name: string };
type Effect = { node: ParseNode, names?: ReadonlySet<string>, lexical?: boolean, deferredOnly?: boolean, source?: ParseNode };
const ignored = new Set(['parent', 'location', 'sourceText', 'strict']);
const functionKeys = ['FormalParameters', 'ArrowParameters', 'UniqueFormalParameters', 'PropertySetParameterList'];
const isNode = (value: unknown): value is Node => !!value && typeof value === 'object'
  && typeof (value as { type?: unknown }).type === 'string';
const unwrap = (value: unknown): Node | undefined => {
  let node = isNode(value) ? value : undefined;
  while (node?.type === 'ParenthesizedExpression') node = node.Expression as Node;
  return node;
};
const children = (node: Node): Node[] => Object.entries(node).flatMap(([key, value]) =>
  ignored.has(key) ? [] : (Array.isArray(value) ? value : [value]).filter(isNode));
const stringKey = (value: unknown, seen = new Set<ParseNode>()): string | undefined => {
  const node = unwrap(value);
  if (!node || seen.has(node) || seen.size >= 256) return undefined;
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'NumericLiteral') return String(node.value);
  seen.add(node);
  // The suffix supplies the key; preceding comma operands still retain their
  // separately collected effects and cannot retarget an already captured base.
  if (node.type === 'CommaOperator') return stringKey(node.ExpressionList.at(-1), seen);
  if (node.type === 'IdentifierReference') {
    const binding = ResolveBindingDeclaration(node, node.name);
    if (binding?.kind === 'const' && binding.initializer && !(binding.node as Node).TypeAnnotation && !(binding.node as Node).Ref) {
      return stringKey(binding.initializer, seen);
    }
  }
  return undefined;
};
const keyOf = (node: Node): string | undefined => (node.IdentifierName as { name?: string } | undefined)?.name ?? stringKey(node.Expression);
const propertyKey = (node: Node): string | undefined => node.type === 'IdentifierName' ? node.name : node.type === 'NumericLiteral' ? String(node.value)
  : stringKey(node.type === 'PropertyName' ? node.ComputedPropertyName : node);

/**
 * A footprint of writes through global-object and dynamic-source aliases.
 * This withdraws declaration-result assumptions; it never proves a runtime
 * callee identity or removes a receiving check. Binding identities keep local
 * and module names distinct from properties of the global object.
 */
export function GlobalBindingMutations(root: ParseNode, environment: EnvironmentRecord, realm: Realm): {
  affects: (expression: ParseNode) => boolean,
  affectsTypeArgument: (id: ParseNode.IdentifierReference, deferred?: ParseNode.ClassTail) => boolean,
  dynamicSourceCalls: readonly ParseNode[],
  mayReplaceInitializedLet: (node: ParseNode.IdentifierReference, binding: ParseNode.LexicalBinding) => boolean,
  mayReplaceFunction: (node: ParseNode.IdentifierReference) => boolean,
  globalDataIs: (id: ParseNode.IdentifierReference, name: string, value: Value | undefined) => boolean,
  capturedErrorName: (node: ParseNode) => string | undefined,
  mayRelinkConstructor: (declaration: ParseNode, site?: ParseNode) => boolean,
  inertIntrinsicOperation: (site: ParseNode.MemberExpression | ParseNode.NewExpression | ParseNode.TypeArgumentsExpression) => boolean,
  emptyCollectionType: (annotation: ParseNode.TypeAnnotation) => boolean,
  inertErrorConstruction: (site: ParseNode.NewExpression, selected: ParseNode,
    sourceOf: (node: ParseNode) => ParseNode | undefined) => boolean,
  intrinsicAdmission: (type: ParseNode.Type) => string | undefined,
  primitiveConversion: (node: ParseNode.TypedConversionExpression) => boolean,
  bindingIsStableAtKnownInvocations: (read: ParseNode.IdentifierReference) => boolean,
  mayReplaceMethod: (lookup: MethodLookup, read: ParseNode | undefined, inertNew: (site: ParseNode.NewExpression) => boolean) => boolean,
  mayReplaceProperty: (lookup: PropertyLookup, read: ParseNode | undefined, inertNew: (site: ParseNode.NewExpression) => boolean) => boolean,
  mayPrecede: (operation: ParseNode, observation?: ParseNode) => boolean,
  mayInvokeExternalCode: (observation: ParseNode | undefined, transparent: (operation: ParseNode) => boolean) => boolean,
  admissionsAreTransparent: (observation: ParseNode | undefined, proof: (source: ParseNode | undefined, type: ParseNode.Type, admitted?: ParseNode.Type) => boolean) => boolean,
  transparentlyConstructed: (node: ParseNode.ClassDeclaration | ParseNode.ClassExpression) => boolean,
} {
  const nodes: Node[] = [];
  const bindings = new Map<ParseNode, Map<string, Binding>>();
  const inputs = new Map<Binding, Node[]>();
  const effects: Effect[] = [];
  const dynamicSourceCalls: ParseNode[] = [];
  const replacements: Effect[] = [];
  const bindingAt = (node: ParseNode, name: string): Binding => {
    const declaration = ResolveBindingDeclaration(node, name);
    const owner = declaration?.node ?? root;
    let names = bindings.get(owner);
    if (!names) {
      names = new Map();
      bindings.set(owner, names);
    }
    let binding = names.get(name);
    if (!binding) {
      binding = { node: owner, name };
      names.set(name, binding);
    }
    return binding;
  };
  const input = (target: unknown, value: unknown): void => {
    const at = unwrap(target), source = unwrap(value);
    if (!at || !source) return;
    // Patterns are modeled by the value-flow pass at their actual enclosing
    // operation site; synthetic textual projections misorder default reads.
    if (!['BindingIdentifier', 'IdentifierReference'].includes(at.type)) return;
    const binding = bindingAt(at, at.name as string);
    const known = inputs.get(binding);
    if (known) known.push(source);
    else inputs.set(binding, [source]);
  };
  const collect = (node: Node): void => {
    // A call runs the clauses of the function that it calls. That of a type
    // runs where a value is checked, and can store to nothing that outlives it
    // (#sec-iscompiletimeevaluable).
    if (node.type === 'WhereClause' && !functionKeys.some((key) => key in node.parent!)) return;
    nodes.push(node);
    if (node.type === 'LexicalBinding' || node.type === 'VariableDeclaration') input(node.BindingIdentifier ?? node.BindingPattern, node.Initializer);
    if (node.type === 'AssignmentExpression' && node.AssignmentOperator === '=') input(node.LeftHandSideExpression, node.AssignmentExpression);
    children(node).forEach(collect);
  };
  collect(root as Node);

  const optionalViews = new WeakMap<ParseNode, Node>();
  const optionalView = (node: Node): Node => {
    if (node.type !== 'OptionalExpression') return node;
    const previous = optionalViews.get(node);
    if (previous) return previous;
    const chain = (part: ParseNode.OptionalChain): Node => {
      const base = part.OptionalChain ? chain(part.OptionalChain) : optionalView(node.MemberExpression as Node);
      const view = { ...(part.Arguments ? { type: 'CallExpression', CallExpression: base, Arguments: part.Arguments }
        : { type: 'MemberExpression', MemberExpression: base, IdentifierName: part.IdentifierName, Expression: part.Expression }),
      parent: node.parent, location: node.location } as unknown as Node;
      if (part.Arguments) nodes.push(view);
      return view;
    };
    const view = chain(node.OptionalChain);
    optionalViews.set(node, view);
    return view;
  };
  for (const node of [...nodes]) if (node.type === 'OptionalExpression') optionalView(node);

  // Direct eval and console entries can add purely declarative scopes.
  // Passing through empty scopes to an ordinary data descriptor executes
  // no code. Stop at shadows, uninitialized cells, refs and object scopes.
  const reachesGlobalObject = (name: string): boolean => {
    if (realm.GlobalEnv.DeclarativeRecord.bindings.has(Value(name))) return false;
    for (let env: EnvironmentRecord | null = environment; env !== realm.GlobalEnv; env = env.OuterEnv) {
      if (!(env instanceof DeclarativeEnvironmentRecord) || env.bindings.has(Value(name))) return false;
    }
    return true;
  };
  const externalValue = (name: string): Value | undefined => {
    const binding = ResolveInitializedBinding(environment, name);
    return binding?.value ?? (reachesGlobalObject(name) ? intrinsicData(realm.GlobalObject, Value(name)) : undefined);
  };
  const nativeOrigins = (value: Value | undefined): Origin[] => {
    if (value === realm.GlobalObject) return ['global'];
    const effect = intrinsicEffectOrigin(value);
    if (effect) return [effect];
    for (const candidate of ['eval', 'Function', 'Object', 'Reflect', 'String', 'Symbol'] as const) {
      if (value !== undefined && value === realm.Intrinsics[`%${candidate}%`]) return [candidate];
    }
    return [];
  };

  // Aliases are may-origins: a later rebinding cannot make a possibly global
  // write disappear. This finite source inventory is not a value interpreter.
  const seeds = new Map<Binding, readonly Origin[]>();
  const seedOf = (node: ParseNode.IdentifierReference, binding: Binding): readonly Origin[] => {
    const known = seeds.get(binding);
    if (known) return known;
    const declaration = ResolveBindingDeclaration(node, node.name);
    const external = !declaration || declaration.kind === 'import' ? nativeOrigins(externalValue(node.name)) : [];
    const seed: readonly Origin[] = external.length ? external : declaration?.kind === 'import'
      ? [...allOrigins]
      : !declaration && !ResolveInitializedBinding(environment, node.name) ? node.name === 'globalThis' ? ['global']
        : ['eval', 'Function', 'Object', 'Reflect'].includes(node.name) ? [node.name as Origin] : [] : [];
    seeds.set(binding, seed);
    return seed;
  };
  const storedOrigins = new Map<Binding, Set<Origin>>();
  const from = (value: unknown): Set<Origin> => {
    const node = unwrap(value);
    if (!node) return new Set();
    if (node.type === 'OptionalExpression') return from(optionalView(node));
    if (node.type === 'IdentifierReference') {
      const binding = bindingAt(node, node.name);
      return new Set([...seedOf(node, binding), ...storedOrigins.get(binding) ?? []]);
    }
    if (node.type === 'ThisExpression') {
      for (let at = node.parent; at; at = at.parent) {
        if (['ClassDeclaration', 'ClassExpression', 'ClassStaticBlock', 'FieldDefinition'].includes(at.type)) return new Set();
        if (functionKeys.some((key) => key in at) && !['ArrowFunction', 'AsyncArrowFunction'].includes(at.type)) {
          return new Set(at.strict ? [] : ['global']);
        }
      }
      return new Set(root.type === 'Script' ? ['global'] : []);
    }
    if (node.type === 'CommaOperator') return from(node.ExpressionList.at(-1));
    if (node.type === 'AssignmentExpression' && node.AssignmentOperator === '=') return from(node.AssignmentExpression);
    if (node.type === 'ConditionalExpression') {
      return new Set([...from(node.AssignmentExpression_a), ...from(node.AssignmentExpression_b)]);
    }
    if (node.type === 'MemberExpression') {
      const base = from(node.MemberExpression), key = keyOf(node);
      if (base.has('global') && key === 'globalThis') return new Set(['global']);
      if (base.has('global') && key && ['eval', 'Function'].includes(key)) return new Set([key as Origin]);
      return new Set();
    }
    if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const callee = unwrap(node.type === 'CallExpression' ? node.CallExpression : node.MemberExpression);
      const target = callee;
      return from(target).has('Function')
        ? new Set(['dynamic-function']) : new Set();
    }
    return new Set();
  };
  let settled = false;
  const scalarOrigins = (value: unknown): Set<Origin> => {
    // First give each variable what its stores hold, until no store adds an origin.
    for (let grew = !settled; grew;) {
      grew = false;
      for (const [binding, sources] of inputs) {
        const known = storedOrigins.get(binding) ?? new Set<Origin>();
        storedOrigins.set(binding, known);
        const before = known.size;
        for (const source of sources) for (const origin of from(source)) known.add(origin);
        if (known.size > before) grew = true;
      }
    }
    settled = true;
    return from(value);
  };
  const globalName = (node: ParseNode.IdentifierReference, objectOnly: boolean, binding = ResolveBindingDeclaration(node, node.name)): boolean => {
    if (!binding) {
      const external = ResolveInitializedBinding(environment, node.name);
      return !external || !objectOnly && external.mutable !== false
        && external === realm.GlobalEnv.DeclarativeRecord.bindings.get(Value(node.name));
    }
    if (root.type !== 'Script' || !(objectOnly ? ['function', 'var'] : ['function', 'var', 'let', 'class']).includes(binding.kind)) return false;
    for (let at = binding.node.parent; at && at !== root; at = at.parent) {
      if (functionKeys.some((key) => key in at) || ['ClassDeclaration', 'ClassExpression', 'ClassStaticBlock'].includes(at.type)) return false;
      // All clauses share a lexical scope. Only var escapes it to the Script.
      if (binding.kind !== 'var' && (at.type === 'Block' || at.type === 'CaseBlock'
        || ['ForStatement', 'ForInStatement', 'ForOfStatement', 'ForAwaitStatement'].includes(at.type))) return false;
    }
    return true;
  };
  const arrayIterationProofs = new Map<ParseNode, boolean>();
  const arrayIterationIsStable = (site: ParseNode): boolean => {
    // Awaiting values and delegation can re-enter user code between steps.
    if (site.type === 'ForAwaitStatement' || site.type === 'YieldExpression') return false;
    const cached = arrayIterationProofs.get(site);
    if (cached !== undefined) return cached;
    const arrayPrototype = realm.Intrinsics['%Array.prototype%'];
    const iteratorPrototype = realm.Intrinsics['%ArrayIteratorPrototype%'];
    let stable = intrinsicData(arrayPrototype, wellKnownSymbols.iterator) === realm.Intrinsics['%Array.prototype.values%']
      && intrinsicData(iteratorPrototype, Value('next')) === realm.Intrinsics['%ArrayIteratorPrototype.next%'];
    // Even an intrinsic iterator can acquire a user-defined close hook.
    let prototype: Value = iteratorPrototype;
    const seen = new Set<Value>();
    while (stable && prototype !== Value.null) {
      if (!(prototype instanceof ObjectValue) || prototype.Get !== ObjectValue.prototype.Get || seen.has(prototype)
        || prototype.properties.has(Value('return')) || !('Prototype' in prototype)) {
        stable = false;
        break;
      }
      seen.add(prototype);
      prototype = prototype.Prototype as Value;
    }
    stable &&= intrinsicSourceIsStable(root, realm, (node) => node === site, site);
    arrayIterationProofs.set(site, stable);
    return stable;
  };
  const statements = root.type === 'Script' ? root.ScriptBody?.StatementList ?? []
    : root.type === 'Module' ? root.ModuleBody?.ModuleItemList ?? [] : [];
  const provenDelegations = ProvenResumedDelegations(root, statements, realm);
  const primitiveKeyProofs = new Map<ParseNode, boolean>();
  const intrinsicPrimitiveCall = (node: ParseNode): boolean => {
    if (node.type !== 'CallExpression') return false;
    const callee = unwrap(node.CallExpression);
    return callee?.type === 'IdentifierReference' && ['String', 'Symbol'].includes(callee.name)
      && !ResolveBindingDeclaration(callee, callee.name) && !inputs.get(bindingAt(callee, callee.name))?.length
      && externalValue(callee.name) === realm.Intrinsics[callee.name === 'String' ? '%String%' : '%Symbol%']
      && node.Arguments.every((argument) => ['NullLiteral', 'BooleanLiteral', 'NumericLiteral', 'StringLiteral'].includes(argument.type));
  };
  const localSymbolDeclaration = (value: unknown): ParseNode | undefined => {
    let node = unwrap(value);
    if (node?.type === 'CommaOperator') node = unwrap(node.ExpressionList.at(-1));
    if (node?.type !== 'IdentifierReference') return undefined;
    const declaration = ResolveBindingDeclaration(node, node.name);
    const initializer = declaration?.kind === 'const' ? unwrap(declaration.initializer) : undefined;
    return declaration?.kind === 'const' && !(declaration.node as Node).TypeAnnotation && !(declaration.node as Node).Ref && initializer?.type === 'CallExpression'
      && unwrap(initializer.CallExpression)?.name === 'Symbol' && intrinsicPrimitiveCall(initializer) ? declaration.node : undefined;
  };
  const localSymbolDataAccess = (node: ParseNode): boolean => {
    if (node.type !== 'MemberExpression' || !node.Expression) return false;
    const base = unwrap(node.MemberExpression), key = localSymbolDeclaration(node.Expression);
    if (base?.type !== 'IdentifierReference' || !key) return false;
    const declaration = ResolveBindingDeclaration(base, base.name);
    const object = declaration?.kind === 'const' ? unwrap(declaration.initializer) : undefined;
    if (declaration?.kind !== 'const' || (declaration.node as Node).TypeAnnotation || (declaration.node as Node).Ref || object?.type !== 'ObjectLiteral') return false;
    return object.PropertyDefinitionList.every((property) => property.type === 'PropertyDefinition' && property.PropertyName)
      && object.PropertyDefinitionList.some((property) => property.type === 'PropertyDefinition'
        && property.PropertyName?.type === 'PropertyName' && localSymbolDeclaration(property.PropertyName.ComputedPropertyName) === key);
  };
  const keyIsPrimitive = (value: ParseNode): boolean => {
    const node = unwrap(value);
    if (!node || node.type !== 'CallExpression' && node.type !== 'MemberExpression') return false;
    const cached = primitiveKeyProofs.get(node);
    if (cached !== undefined) return cached;
    const callee = unwrap(node.type === 'CallExpression' ? node.CallExpression : node.MemberExpression);
    if (callee?.type !== 'IdentifierReference' || !['String', 'Symbol'].includes(callee.name)
      || ResolveBindingDeclaration(callee, callee.name) || inputs.get(bindingAt(callee, callee.name))?.length
      || externalValue(callee.name) !== realm.Intrinsics[callee.name === 'String' ? '%String%' : '%Symbol%']) return false;
    if (node.type === 'CallExpression') {
      if (!node.Arguments.every((argument) => ['NullLiteral', 'BooleanLiteral', 'NumericLiteral', 'StringLiteral'].includes(argument.type))) return false;
    } else {
      const key = keyOf(node);
      const data = key === undefined ? undefined : intrinsicData(externalValue(callee.name)!, Value(key));
      if (!data || data instanceof ObjectValue) return false;
    }
    // Ancestors enclose the selected operation; their own operation follows
    // its capture. Other children still participate in the effect screen.
    const enclosing = new Set<ParseNode>();
    for (let at: ParseNode | undefined = node; at; at = at.parent) enclosing.add(at);
    // The source screen may admit local data accesses under the same intrinsic
    // hypothesis. Only immutable Symbol keys naming an own literal data entry
    // qualify; deletion, reflection, escape calls and other effects still fail
    // the screen. This preserves local Symbol evidence without trusting an
    // arbitrary computed read or the spelling of a replaced intrinsic.
    const stable = intrinsicSourceIsStable(root, realm, (at) => enclosing.has(at) || intrinsicPrimitiveCall(at)
      || at.type === 'PropertyName' && !!localSymbolDeclaration(at.ComputedPropertyName) || localSymbolDataAccess(at), node, undefined, callee.name);
    primitiveKeyProofs.set(node, stable);
    return stable;
  };
  const intrinsicTypeNames = new Map<ParseNode.Type, string>();
  const unavailableIntrinsicTypes = new Set<ParseNode.Type>();
  const intrinsicType = (type: ParseNode.Type, allowObject = false): string | undefined => {
    if (unavailableIntrinsicTypes.has(type)) return undefined;
    if (type.type === 'PredefinedType') return type.keyword;
    if (type.type === 'LiteralType') return type.kind === 'imaginary' ? undefined : type.kind;
    if (type.type !== 'TypeReference' || type.TypeArguments) return undefined;
    const name = type.TypeName;
    if (name.MemberNames.length || ResolveBindingDeclaration(name.IdentifierReference, name.IdentifierReference.name)) return undefined;
    const spelling = name.IdentifierReference.name;
    if (spelling === 'undefined' && externalValue(spelling) === Value.undefined) return spelling;
    // The global effect flow uses a successful admission as evidence of
    // a primitive. Only the separate type argument check accepts object.
    if (!(allowObject && spelling === 'object') && !/^(?:any|void|string|boolean|number|bigint|uint(?:8|16|32|64)?|int(?:8|16|32|64)?|float(?:16|32|64))$/.test(spelling)
        || realm.GlobalEnv.DeclarativeRecord.bindings.has(Value(spelling))) return undefined;
    // A console entry or an eval is checked in declarative environments nested
    // in the global one; none of them may hold a binding of this spelling, and
    // an object environment (`with`) may hold any.
    for (let at: EnvironmentRecord | null = environment; at !== realm.GlobalEnv; at = at.OuterEnv) {
      if (!(at instanceof DeclarativeEnvironmentRecord) || at.bindings.has(Value(spelling))) return undefined;
    }
    // These spellings fall back to intrinsic types only when no value binding
    // exists. Prove absence from raw ordinary descriptors; never run a getter.
    const seen = new Set<ObjectValue>();
    for (let at: Value = realm.GlobalObject; at !== Value.null;) {
      if (!(at instanceof ObjectValue) || seen.has(at) || seen.size >= 256
          || at.Get !== ObjectValue.prototype.Get || !('Prototype' in at) || at.properties.has(Value(spelling))) return undefined;
      seen.add(at); at = at.Prototype as Value;
    }
    if (inputs.get(bindingAt(name.IdentifierReference, spelling))?.length) return undefined;
    intrinsicTypeNames.set(type, spelling);
    return spelling;
  };
  const intrinsicAdmission = (type: ParseNode.Type): string | undefined => intrinsicType(type);
  // The class declaration a heritage expression names through a binding no
  // assignment in the source writes; a direct eval may write any.
  const writtenNames = new Set<string>();
  for (const node of nodes) AddWrittenNames(node, writtenNames);
  const directEval = nodes.some((node) => node.type === 'CallExpression' && node.CallExpression.type === 'IdentifierReference'
    && node.CallExpression.name === 'eval');
  const parentClass = (heritage: ParseNode): ParseNode.ClassDeclaration | undefined => {
    let reference = heritage;
    while (reference.type === 'ParenthesizedExpression') reference = reference.Expression;
    if (directEval || reference.type !== 'IdentifierReference' || writtenNames.has(reference.name)) return undefined;
    const declaration = ResolveBindingDeclaration(reference, reference.name);
    return declaration?.kind === 'class' && declaration.node.type === 'ClassDeclaration' ? declaration.node : undefined;
  };
  // Share this proof with the Array origin screen. A type name alone
  // cannot exclude a shadowing binding or an effectful conversion.
  const primitiveConversion = (node: ParseNode.TypedConversionExpression): boolean =>
    unwrap(node.Expression)?.type === 'NumericLiteral'
      && /^(?:number|bigint|uint|int|float)/.test(intrinsicAdmission(node.Type) ?? '');
  const collectValues = () => GlobalEffectValues(nodes, {
    objectPrototype: realm.Intrinsics['%Object.prototype%'],
    arrayPrototype: realm.Intrinsics['%Array.prototype%'],
    functionPrototype: (node) => realm.Intrinsics[node?.type.startsWith('AsyncGenerator') ? '%AsyncGeneratorFunction.prototype%'
      : node?.type.startsWith('Generator') ? '%GeneratorFunction.prototype%' : node?.type.startsWith('Async') ? '%AsyncFunction.prototype%' : '%Function.prototype%'],
    binding: bindingAt, inputs, arrayIterationIsStable, provenDelegations, keyIsPrimitive, scalar: scalarOrigins, key: (node) => keyOf(node as Node), propertyKey: (node) => propertyKey(node as Node),
    external: (node) => {
      const declaration = ResolveBindingDeclaration(node, node.name);
      return !declaration || declaration.kind === 'import' ? externalValue(node.name) : undefined;
    },
    globalBinding: (node) => globalName(node, true),
    intrinsicAdmission, primitiveConversion,
    admissionType: (node) => {
      if (node.type !== 'BindingIdentifier' && node.type !== 'IdentifierReference') return undefined;
      if (node.type === 'BindingIdentifier') return (node.parent as { TypeAnnotation?: ParseNode.TypeAnnotation } | undefined)?.TypeAnnotation?.Type;
      const declaration = ResolveBindingDeclaration(node, node.name);
      if (declaration?.kind === 'parameter') {
        const pending = functionKeys.flatMap((key) => {
          const part = (declaration.node as Node)[key];
          return (Array.isArray(part) ? part : [part]).filter(isNode);
        });
        while (pending.length) {
          const part = pending.pop()!;
          if (part.type === 'BindingIdentifier' && part.name === node.name) {
            for (let at = part.parent; at && at !== declaration.node; at = at.parent) {
              const annotation = (at as { TypeAnnotation?: ParseNode.TypeAnnotation }).TypeAnnotation?.Type;
              if (annotation) return annotation;
            }
            return undefined;
          }
          for (const [key, value] of Object.entries(part)) if (!ignored.has(key) && key !== 'Initializer' && key !== 'TypeAnnotation') {
            pending.push(...(Array.isArray(value) ? value : [value]).filter(isNode));
          }
        }
        return undefined;
      }
      return (declaration?.node as { TypeAnnotation?: ParseNode.TypeAnnotation } | undefined)?.TypeAnnotation?.Type;
    },
    opaqueGlobalRead: (node) => node.parent?.type !== 'TypeName' && !ResolveBindingDeclaration(node, node.name) && globalName(node, true) && externalValue(node.name) === undefined,
    proxyConstructor: realm.Intrinsics['%Proxy%'],
    globalGetter: (key) => realm.GlobalObject.properties.get(Value(key))?.Getter,
    opaqueGlobalStore: (key) => {
      const seen = new Set<ObjectValue>();
      for (let at: Value = realm.GlobalObject; at !== Value.null;) {
        if (!(at instanceof ObjectValue) || seen.has(at) || seen.size >= 256
          || at.Set !== ObjectValue.prototype.Set || at.GetOwnProperty !== ObjectValue.prototype.GetOwnProperty
          || at.GetPrototypeOf !== ObjectValue.prototype.GetPrototypeOf || !('Prototype' in at)) return true;
        seen.add(at);
        const typed = (realm.GlobalObject as ObjectValue & { TypedProperties?: ReadonlyMap<string, unknown> }).TypedProperties;
        if (key === undefined ? typed?.size : typed?.has(key)) return true;
        const descriptor = key === undefined ? undefined : at.properties.get(Value(key));
        const descriptors = key === undefined ? at.properties.values() : descriptor ? [descriptor] : [];
        for (const entry of descriptors) {
          if (entry.Setter !== undefined && entry.Setter !== Value.undefined
            && intrinsicEffectOrigin(entry.Setter) !== 'prototype-setter') return true;
        }
        if (descriptor) return false;
        at = at.Prototype as Value;
      }
      return false;
    },
    nativeOrigins, globalData: (key) => intrinsicData(realm.GlobalObject, Value(key)), unknown: allOrigins, optional: (node) => optionalView(node as Node),
    parentClass: (heritage) => parentClass(heritage),
  });
  let values = collectValues();
  // Builtin type spellings are value bindings too. A property/reflection alias
  // can replace one without a direct assignment to its identifier. Remove
  // unsupported intrinsic hypotheses and rebuild their dependent may-flows.
  // Hypotheses only disappear; cap rebuilding and conservatively stand every
  // remaining hypothesis down if the small fixed-point budget is exhausted.
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const [type, name] of intrinsicTypeNames) {
      if (unavailableIntrinsicTypes.has(type)) continue;
      let laterActivation = false;
      for (let at = type.parent; at; at = at.parent) if (functionKeys.some((key) => key in at)
        || at.type === 'FieldDefinition' && !at.static || /^(For|While|DoWhile)/.test(at.type)) laterActivation = true;
      const affected = values.globalWrites().some((write) => {
        if (write.key !== undefined && write.key !== name) return false;
        if (laterActivation) return true;
        return (values.executionSites(write.site) ?? [write.site]).some((site) => !site.location || !type.location
          || site.location.endIndex <= type.location.startIndex);
      });
      if (affected) {
        unavailableIntrinsicTypes.add(type); changed = true;
      }
    }
    if (!changed) break;
    if (pass === 3) for (const type of intrinsicTypeNames.keys()) unavailableIntrinsicTypes.add(type);
    values = collectValues();
  }
  const origins = (value: unknown): Set<string> => values.origins(isNode(value) ? value : undefined);
  const record = (node: ParseNode, key?: string | ReadonlySet<string>, kind: 'exposure' | 'ambient' | 'store' | 'external' = 'exposure'): void => {
    const lexical = kind === 'ambient' || kind === 'external';
    const names = typeof key === 'string' ? new Set([key]) : key;
    const executions = values.executionSites(node);
    const add = (effect: Effect): void => {
      effects.push(effect);
      if (kind === 'store' || kind === 'external') replacements.push(effect);
    };
    add({ node, names, lexical, deferredOnly: executions !== undefined });
    for (const execution of executions ?? []) add({ node: execution, names, lexical, source: node });
  };
  const write = (value: unknown, at: Node): void => {
    const node = unwrap(value);
    if (!node) return;
    // A bare write to the object environment can replace a global
    // constructor just as globalThis[name] can. Lexical shadows have their own cell.
    if (node.type === 'IdentifierReference' && !ResolveBindingDeclaration(node, node.name)) {
      if (globalName(node, true)) record(at, node.name);
      return;
    }
    if (node.type === 'MemberExpression') {
      if (origins(node.MemberExpression).has('global')) {
        // A widened inventory contains every capability. Keep the full
        // result barrier but require a store route for signature withdrawal.
        const key = keyOf(node);
        const store = key !== undefined || !values.exhausted() || scalarOrigins(node.MemberExpression).has('global');
        record(at, key, store ? 'store' : 'exposure');
      }
      return;
    }
    // Only target positions, never a pattern's key or default expression.
    const keys: Record<string, string[]> = {
      ArrayLiteral: ['ElementList'], ObjectLiteral: ['PropertyDefinitionList'],
      PropertyDefinition: ['AssignmentExpression'], CoverInitializedName: ['IdentifierReference'],
      SpreadElement: ['AssignmentExpression'], AssignmentRestElement: ['AssignmentExpression'],
      AssignmentExpression: ['LeftHandSideExpression'],
    };
    for (const key of keys[node.type] ?? []) {
      const child = node[key];
      (Array.isArray(child) ? child : [child]).forEach((part) => write(part, at));
    }
  };
  const objectKeys = (value: unknown): Set<string> | undefined => {
    const node = unwrap(value);
    if (node?.type !== 'ObjectLiteral') return undefined;
    const keys = new Set<string>();
    for (const property of node.PropertyDefinitionList ?? []) {
      if (property.type === 'IdentifierReference') {
        keys.add(property.name);
        continue;
      }
      const name = (property as Node).PropertyName as Node | undefined;
      const text = name?.type === 'IdentifierName' ? name.name : name?.type === 'StringLiteral' ? name.value
        : stringKey(name?.ComputedPropertyName);
      if (typeof text !== 'string') return undefined;
      keys.add(text);
    }
    return keys;
  };
  for (const node of nodes) {
    if (node.type === 'AssignmentExpression') write(node.LeftHandSideExpression, node);
    if (node.type === 'UpdateExpression') write(node.LeftHandSideExpression ?? node.UnaryExpression, node);
    if (node.type === 'UnaryExpression' && node.operator === 'delete') write(node.UnaryExpression, node);
    if (['ForInStatement', 'ForOfStatement', 'ForAwaitStatement'].includes(node.type)) write(node.LeftHandSideExpression, node);
    if (node.type !== 'CallExpression' && node.type !== 'NewExpression') continue;
    const callee = unwrap(node.type === 'CallExpression' ? node.CallExpression : node.MemberExpression);
    const kinds = origins(callee);
    if (['function-call', 'function-apply', 'function-bind'].some((kind) => kinds.has(kind))) continue;
    const args: readonly ParseNode[] = node.Arguments ?? [];
    const summarizedBound = !kinds.size && values.boundInvocation(callee);
    if (!kinds.size && !summarizedBound && callee?.type === 'MemberExpression' && values.contained(callee.MemberExpression).has('global')) record(node);
    if (kinds.has('eval') || kinds.has('dynamic-function')) {
      dynamicSourceCalls.push(node);
      record(node, undefined, 'ambient');
      continue;
    }
    if (!kinds.size && !summarizedBound) {
      const exposed = new Set(args.flatMap((arg) => [...values.contained(arg)]));
      if (exposed.has('global')) record(node);
      if (['eval', 'Function', 'dynamic-function', 'opaque-callable', 'opaque-value'].some((kind) => exposed.has(kind))) record(node, undefined, 'ambient');
    }
    if (!origins(args[0]).has('global')) continue;
    if (['set', 'defineProperty', 'reflect-defineProperty', 'deleteProperty'].some((kind) => kinds.has(kind as Origin))) {
      record(node, stringKey(args[1]), 'store');
    } else if (kinds.has('assign') || kinds.has('defineProperties')) {
      for (const source of kinds.has('assign') ? args.slice(1) : args.slice(1, 2)) {
        record(node, objectKeys(source), 'store');
      }
    } else if (!kinds.has('Function') && !kinds.has('create')) {
      // Giving an opaque operation the global object exposes every property.
      record(node);
    }
  }
  // Opaque lookup and prior-source invocation may run code with ambient
  // global access. Record the original operation site, not a speculative
  // getter execution or a source-wide spelling match.
  for (const site of values.opaqueEffects()) record(site, undefined, values.externalCalls().has(site) ? 'external' : 'ambient');
  for (const effect of values.globalWrites()) record(effect.site, effect.key, 'store');
  const deferred = (node: ParseNode): boolean => {
    let child = node;
    for (let at = node.parent; at; child = at, at = at.parent) {
      if ((at.type === 'MethodDefinition' || at.type === 'FieldDefinition')
        && (at.ClassElementName === child || at.Decorators?.some((decorator) => decorator === child))) continue;
      if (functionKeys.some((key) => key in at) || at.type === 'FieldDefinition' && !at.static) return true;
    }
    return false;
  };
  const inPattern = (read: ParseNode, operation: ParseNode): boolean => {
    // A destructuring operation can run user code before a read in its
    // pattern. An ordinary store first evaluates its reference, including
    // the constructor in `new H().k.n = v`, before invoking any setter.
    const target = operation.type === 'AssignmentExpression' ? unwrap(operation.LeftHandSideExpression) : undefined;
    const pattern = operation.type === 'LexicalBinding' || operation.type === 'VariableDeclaration' ? operation.BindingPattern
      : target?.type === 'ArrayLiteral' || target?.type === 'ObjectLiteral' ? target : undefined;
    if (!pattern) return false;
    for (let at: ParseNode | undefined = read; at && at !== operation; at = at.parent) if (at === pattern) return true;
    return false;
  };
  const contains = (ancestor: ParseNode, node: ParseNode): boolean => {
    for (let at: ParseNode | undefined = node; at; at = at.parent) if (at === ancestor) return true;
    return false;
  };
  const precedes = (effect: ParseNode, read: ParseNode): boolean => {
    // Pattern operations and a simple store's final key conversion follow its
    // RHS. Evaluating the reference's base/key, and reading a compound target,
    // precede the RHS. Rest copies follow the preceding defaults.
    for (let at: ParseNode | undefined = effect; at; at = at.parent) {
      if ((at.type === 'LexicalBinding' || at.type === 'VariableDeclaration') && at.BindingPattern && contains(at.BindingPattern, effect)) {
        if (at.Initializer && contains(at.Initializer, read)) return false;
        break;
      }
      if (at.type === 'AssignmentExpression' && contains(at.LeftHandSideExpression, effect)) {
        const target = unwrap(at.LeftHandSideExpression);
        if ((target?.type === 'ArrayLiteral' || target?.type === 'ObjectLiteral'
          || at.AssignmentOperator === '=' && target === effect) && contains(at.AssignmentExpression, read)) return false;
        break;
      }
    }
    if (effect.type === 'ArrayBindingPattern' || effect.type === 'ArrayLiteral') {
      if (contains(effect, read)) return true;
    }
    return inPattern(read, effect) || !effect.location || !read.location || effect.location.endIndex <= read.location.startIndex;
  };
  const provenDelegationCallees = new Set<ParseNode.IdentifierReference>([...provenDelegations].flatMap((yielded) => {
    const call = unwrap(yielded.AssignmentExpression);
    const callee = call?.type === 'CallExpression' ? unwrap(call.CallExpression) : undefined;
    return callee?.type === 'IdentifierReference' ? [callee] : [];
  }));
  // This independent protocol proof already establishes the local callee at
  // the first resumption. A later opaque resume cannot erase that boundary.
  const activationOwner = (node: ParseNode): ParseNode | undefined => {
    let child = node;
    for (let at = node.parent; at; child = at, at = at.parent) {
      if ((at.type === 'MethodDefinition' || at.type === 'FieldDefinition')
        && (at.ClassElementName === child || at.Decorators?.some((decorator) => decorator === child))) continue;
      if (functionKeys.some((key) => key in at)) return at;
    }
    return undefined;
  };
  // Compare the actual observations within one Script or one invocation.
  // Only a shared back edge can put a later loop effect before a read. A
  // repeated outer loop can revisit even the entry of an inner loop.
  const beforeInActivation = (effect: ParseNode, read: ParseNode, owner?: ParseNode): boolean => {
    let afterSource = false;
    let child = read;
    for (let at = read.parent; at && at !== owner; child = at, at = at.parent) {
      const position = loopPosition(at, child);
      if (!position || !contains(at, effect)) continue;
      if (position === 'repeat') return true;
      // In for-in/of/await, the RHS runs before protocol work and assignment
      // to the target, even though the target is written first in the text.
      if (at.type !== 'ForStatement' && !contains(child, effect)) afterSource = true;
    }
    return !afterSource && precedes(effect, read);
  };
  const effectMayPrecede = (effect: Effect, read: ParseNode): boolean => {
    const owner = activationOwner(read);
    if (!owner) return !effect.deferredOnly && (deferred(read) || deferred(effect.node) || beforeInActivation(effect.node, read));
    if (effect.deferredOnly) {
      // A helper and a write in its caller can project to the same top-level
      // call. Compare them in each common activation, before losing that order.
      return values.executionSites(read, undefined, (point, callable) => {
        const sites = values.executionSites(effect.node, callable);
        return sites !== undefined && sites.every((site) => {
          // Preparing this call precedes entry. Effects projected from inside
          // it are ordered in the callee, or by a previous invocation.
          if (point !== read && contains(point, site) && (point !== site || site === effect.node)) return false;
          return !beforeInActivation(site, point, callable);
        });
      }) === undefined;
    }
    // A generator call evaluates parameters but does not run the body.
    // Iterator creation cannot order a suspended read against other effects.
    const reads = values.executionSites(read, undefined, (point, callable) =>
      !('GeneratorBody' in callable && callable.GeneratorBody && contains(callable.GeneratorBody, point))
      && !('AsyncGeneratorBody' in callable && contains(callable.AsyncGeneratorBody, point)));
    // An uncalled body's declaration still sees effects that actually execute
    // in the surrounding source before a possible later activation.
    if (!reads?.length) return true;
    return reads.some((site) => {
      // Only repetition of this outer call can put its projected body
      // effect before itself. Inner calls were compared in their own callers.
      // Opaque call preparation (e.g. apply's argument access) precedes entry.
      if (effect.node === site) return !effect.source || beforeInActivation(site, site);
      if (contains(site, effect.node)) return true;
      return deferred(site) || deferred(effect.node) || beforeInActivation(effect.node, site);
    });
  };
  // The effects are all known here, so the answer for a read stands.
  const affectedReads = new WeakMap<ParseNode.IdentifierReference, boolean>();
  const affected = (node: ParseNode.IdentifierReference, observation: ParseNode = node, deferred?: ParseNode.ClassTail): boolean => {
    const atItself = observation === node && !deferred;
    const known = atItself ? affectedReads.get(node) : undefined;
    if (known !== undefined) return known;
    const global = globalName(node, false);
    const property = globalName(node, true);
    const answer = !provenDelegationCallees.has(node) && (values.exhausted() && global || (global || property) && effects.some((effect) =>
      effect.node !== deferred && (effect.lexical ? global : property) && (!effect.names || effect.names.has(node.name))
      && effectMayPrecede(effect, observation)));
    if (atItself) affectedReads.set(node, answer);
    return answer;
  };
  // Only the fresh-family analysis can discharge the deferred heritage
  // lookup at an argument read. Other effects keep their normal ordering.
  const affectsTypeArgument = (id: ParseNode.IdentifierReference, deferred?: ParseNode.ClassTail) => affected(id, id, deferred);
  // The checker has proved an unassigned lexical let and a read in the
  // same activation. Its own admission runs before InitializeBinding, so
  // even an opaque conversion there cannot replace the initialized value.
  // Keep intervening effects, including later visits on a shared back edge.
  const mayReplaceInitializedLet = (node: ParseNode.IdentifierReference, binding: ParseNode.LexicalBinding): boolean =>
    globalName(node, false) && (values.exhausted() || effects.some((effect) => effect.lexical
      && (!effect.names || effect.names.has(node.name)) && effect.node !== binding
      && effectMayPrecede(effect, node)));
  // #sec-overload-resolution. A possible global property store or entry
  // into external source can replace the entire group. A barrier to proving
  // a result (e.g. a coercion or a named argument) alone supplies no such
  // store. Compare at the actual read, before following any copies.
  const mayReplaceFunction = (node: ParseNode.IdentifierReference): boolean => {
    if (root.type !== 'Script' || !replacements.length || provenDelegationCallees.has(node)) return false;
    const binding = ResolveBindingDeclaration(node, node.name);
    return binding?.kind === 'function' && globalName(node, true, binding)
      && replacements.some((effect) => (!effect.names || effect.names.has(node.name)) && effectMayPrecede(effect, node));
  };
  const affects = (expression: ParseNode, seen = new Set<ParseNode>()): boolean => {
    const node = unwrap(expression);
    if (!node) return false;
    if (seen.has(node) || seen.size >= 256) return true;
    seen.add(node);
    if (node.type === 'IdentifierReference') {
      const binding = ResolveBindingDeclaration(node, node.name);
      if (binding?.kind === 'const') {
        // A counted loop resolves to the whole declaration. Follow only
        // this name's own plain declarator, never an iteration binding.
        const head = IsLexicalDeclaration(binding.node)
          ? binding.node.BindingList.find((part) => part.BindingIdentifier?.name === node.name) : undefined;
        const declaration = (head ?? binding.node) as Node;
        const initializer = head?.Initializer ?? binding.initializer;
        if (initializer && !declaration.TypeAnnotation && !declaration.Ref) return affects(initializer, seen);
      }
      return affected(node);
    }
    if (node.type === 'TypeArgumentsExpression') return affects(node.Expression, seen);
    if (node.type === 'CommaOperator') return !!node.ExpressionList.length && affects(node.ExpressionList.at(-1)!, seen);
    if (node.type === 'ConditionalExpression') return affects(node.AssignmentExpression_a, new Set(seen)) || affects(node.AssignmentExpression_b, seen);
    return false;
  };
  // Other origin proofs share the same operation scheduling. This supplies
  // order only; the caller must still establish what each operation can do.
  const mayPrecede = (operation: ParseNode, observation?: ParseNode): boolean => {
    if (values.exhausted()) return true;
    const executions = values.executionSites(operation);
    if (!observation) return executions === undefined || executions.length > 0;
    return effectMayPrecede({ node: operation, deferredOnly: executions !== undefined }, observation)
      || (executions ?? []).some((site) => effectMayPrecede({ node: site, source: operation }, observation));
  };
  // During a deferred conversion, code outside the linked sources may
  // publish a partial. The call performing that conversion is not an
  // earlier installer. Operations evaluating its arguments still count.
  const mayInvokeExternalCode = (observation: ParseNode | undefined, transparent: (operation: ParseNode) => boolean): boolean => {
    if (values.exhausted()) return true;
    for (const operation of values.opaqueEffects()) {
      if ((!observation || !contains(operation, observation)) && mayPrecede(operation, observation) && !transparent(operation)) return true;
    }
    return false;
  };
  const admissionsAreTransparent = (observation: ParseNode | undefined, proof: (source: ParseNode | undefined, type: ParseNode.Type, admitted?: ParseNode.Type) => boolean): boolean =>
    !values.exhausted() && values.admissionEffects().every((effect) => !mayPrecede(effect.site, observation) || effect.transparent(proof));
  const bindingIsStableAtKnownInvocations = (read: ParseNode.IdentifierReference): boolean => {
    const sites = values.executionSites(read, undefined, (site, callable) =>
      // Iterator creation is not body entry. For ordinary calls, validate
      // every enclosing activation too: an await or effect before a helper
      // call cannot disappear when both project to the same initial call.
      !callable.type.includes('Generator') && !affected(read, site));
    // An uncalled/escaped body may first run in a later Script. Absence of a
    // preceding effect in this source does not close that invocation context.
    return !!sites?.length && !values.exhausted();
  };
  // One judgment of transparent construction, with this source's intrinsic
  // type spellings, for every analysis that relies on it.
  const transparentlyConstructed = (node: ParseNode.ClassDeclaration | ParseNode.ClassExpression): boolean =>
    TransparentlyConstructedClass(node, intrinsicAdmission, (key) => propertyKey(key as Node), parentClass);
  // A required class-origin judgment for a particular invocation. The
  // class-wide transparency predicate above also serves check elision and
  // cannot express Error's argument-dependent message and cause operations.
  const inertNews = new WeakSet<ParseNode>();
  // Construction of these without an iterable, or with a plain callback, runs no code of the program.
  type CollectionFamily = 'Map' | 'Set' | 'WeakMap' | 'WeakSet' | 'FinalizationRegistry';
  const collectionFamily = (name: string): name is CollectionFamily => ['Map', 'Set', 'WeakMap', 'WeakSet', 'FinalizationRegistry'].includes(name);
  const collectionApplications = new WeakMap<ParseNode, CollectionFamily>();
  const collectionInstances = new WeakMap<ParseNode, CollectionFamily>();
  const ordinaryHeritage = new WeakSet<ParseNode>();
  const capturedErrors = new WeakMap<ParseNode, string | undefined>();
  const globalDataIs = (id: ParseNode.IdentifierReference, name: string, value: Value | undefined): boolean => {
    return !!value && !ResolveBindingDeclaration(id, id.name) && reachesGlobalObject(id.name)
      && intrinsicData(realm.GlobalObject, Value(name)) === value;
  };
  // An intrinsic type, or an ordinary class by its name: reading it runs no code.
  const inertTypeArgument = (arg: ParseNode.Type): boolean => {
    if ('IsSpread' in arg && arg.IsSpread) return false;
    if (intrinsicType(arg, true)) return arg.type !== 'TypeReference' || !affects(arg.TypeName.IdentifierReference);
    if (arg.type !== 'TypeReference' || arg.TypeArguments || arg.TypeName.MemberNames.length) return false;
    const id = arg.TypeName.IdentifierReference;
    const binding = ResolveBindingDeclaration(id, id.name);
    return binding?.kind === 'class' && binding.node.type === 'ClassDeclaration' && !binding.node.TypeParameters && !writtenNames.has(id.name) && !directEval;
  };
  // The type of a binding that starts with a fresh, empty collection of this
  // type. Forming it names classes and intrinsic types, and there is no entry
  // to convert.
  const emptyCollectionType = (annotation: ParseNode.TypeAnnotation): boolean => {
    const type = annotation.Type;
    if (type.type !== 'TypeReference' || type.TypeName.MemberNames.length || !type.TypeArguments) return false;
    const id = type.TypeName.IdentifierReference;
    if (!collectionFamily(id.name) || !globalDataIs(id, id.name, realm.Intrinsics[`%${id.name}%`]) || affects(id)) return false;
    const initial = unwrap((annotation.parent as Node | undefined)?.Initializer);
    if (initial?.type !== 'NewExpression' || initial.Arguments?.length || initial.PlacementArguments) return false;
    const callee = unwrap(initial.MemberExpression);
    const constructor = callee?.type === 'TypeArgumentsExpression' ? unwrap(callee.Expression) : callee;
    if (constructor?.type !== 'IdentifierReference' || constructor.name !== id.name
      || ResolveBindingDeclaration(constructor, constructor.name)) return false;
    return type.TypeArguments.TypeArgumentList.every(inertTypeArgument);
  };
  const literal = (node: ParseNode | undefined): boolean => !!node
    && ['NumericLiteral', 'BigIntLiteral', 'StringLiteral', 'BooleanLiteral', 'NullLiteral'].includes(node.type);
  const stablePrefix = (site: ParseNode, name?: string): boolean => {
    // An imported module can run before its importer's first statement.
    // Deferred and repeated activations can follow a different global state.
    for (let at = site.parent; at && at !== root; at = at.parent) {
      if (functionKeys.some((key) => key in at) || at.type === 'FieldDefinition' || at.type === 'ClassStaticBlock'
        || at.type === 'WithStatement' || /^(For|While|DoWhile)/.test(at.type)) return false;
    }
    if (root.type !== 'Script' && (root.type !== 'Module' || root.ModuleBody?.ModuleItemList.some((item) =>
      item.type === 'ImportDeclaration' || item.type === 'ExportDeclaration' && item.FromClause))) return false;
    const inert = (op: ParseNode): boolean => op === site || inertNews.has(op) || collectionApplications.has(op) || ordinaryHeritage.has(op)
      || op.type === 'LexicalBinding' && !!op.TypeAnnotation && emptyCollectionType(op.TypeAnnotation);
    if (mayInvokeExternalCode(site, inert) || !admissionsAreTransparent(site, (_source, type) => type.parent?.type === 'TypeAnnotation'
      && emptyCollectionType(type.parent))) return false;
    // The new operand is captured before evaluating arguments. Its default
    // constructor obtains its super constructor afterwards. A child operation
    // can therefore relink a class before invocation even though its source
    // position follows the 'new' keyword.
    if (site.type === 'NewExpression' && (site.Arguments?.length || site.PlacementArguments)) {
      for (const op of values.opaqueEffects()) if (contains(site, op) && !inert(op)) return false;
      for (const op of nodes) if (contains(site, op) && !inert(op)
        && (op.type === 'CallExpression' || op.type === 'NewExpression' || op.type === 'TypeArgumentsExpression')) return false;
    }
    return intrinsicSourceIsStable(root, realm, (op) => inert(op) || !contains(site, op) && !mayPrecede(op, site), site,
      (annotation) => {
        if (emptyCollectionType(annotation)) return true;
        const target = intrinsicAdmission(annotation.Type);
        const initial = unwrap((annotation.parent as Node | undefined)?.Initializer);
        return !!target && (target === 'any' || !initial || literal(initial));
      }, name);
  };
  // Resolve the intrinsic at the read that captured it. Changing its global
  // binding later does not change an existing constructor's super link.
  const capturedErrorName = (source: ParseNode, depth = 0): string | undefined => {
    const node = unwrap(source);
    if (!node || depth >= 256) return undefined;
    if (capturedErrors.has(node)) return capturedErrors.get(node);
    capturedErrors.set(node, undefined);
    const base = node.type === 'MemberExpression' ? unwrap(node.MemberExpression) : node;
    if (base?.type !== 'IdentifierReference') return undefined;
    const binding = ResolveBindingDeclaration(base, base.name);
    if (node === base && binding?.kind === 'const' && binding.initializer && !(binding.node as Node).TypeAnnotation && !(binding.node as Node).Ref) {
      const result = capturedErrorName(binding.initializer, depth + 1);
      capturedErrors.set(node, result);
      return result;
    }
    const name = node.type === 'MemberExpression' ? keyOf(node) : base.name;
    if (!name || !simpleErrorConstructorNames.has(name) || node !== base && (base.name !== 'globalThis'
      || !globalDataIs(base, 'globalThis', realm.GlobalObject) || affects(base))) return undefined;
    const original = (realm.Intrinsics as unknown as Record<string, Value>)[`%${name}%`];
    if (!globalDataIs(base, name, original) || affects(base) || !stablePrefix(node, name)) return undefined;
    capturedErrors.set(node, name);
    ordinaryHeritage.add(node);
    return name;
  };
  const primitiveArgument = (arg: ParseNode, depth = 0): boolean => {
    const node = unwrap(arg);
    if (!node || depth >= 256) return false;
    if (literal(node) || node.type === 'UnaryExpression' && (node.operator === 'void'
      || node.operator === '-' && unwrap(node.UnaryExpression)?.type === 'NumericLiteral')) return true;
    if (node.type !== 'IdentifierReference') return false;
    if (node.name === 'undefined' && globalDataIs(node, 'undefined', Value.undefined)) return true;
    const binding = ResolveBindingDeclaration(node, node.name);
    if (!binding || !['const', 'let', 'var'].includes(binding.kind) || (binding.node as Node).Ref
      || ((binding.node as Node).BindingIdentifier as { name?: string } | undefined)?.name !== node.name) return false;
    const annotation = (binding.node as Node).TypeAnnotation as ParseNode.TypeAnnotation | undefined;
    const kind = annotation && intrinsicAdmission(annotation.Type);
    if (kind && /^(?:null|undefined|boolean|string|number|bigint|u?int(?:8|16|32|64)?|float(?:16|32|64))$/.test(kind)) return true;
    return binding.kind === 'const' && !!binding.initializer && (!annotation || kind === 'any') && primitiveArgument(binding.initializer, depth + 1);
  };
  const inertOptions = (argument: ParseNode): boolean => {
    if (primitiveArgument(argument)) return true;
    const options = unwrap(argument);
    if (options?.type !== 'ObjectLiteral') return false;
    let ownCause = false;
    for (const entry of options.PropertyDefinitionList ?? []) {
      const key = entry.type === 'IdentifierReference' ? entry.name
        : entry.type === 'PropertyDefinition' && entry.PropertyName && !entry.TypeAnnotation
          && entry.PropertyName.type !== 'PropertyName' ? propertyKey(entry.PropertyName as Node) : undefined;
      if (key === undefined || key === '__proto__') return false;
      if (key === 'cause') ownCause = true;
    }
    // The prefix screen also excludes changes to Object.prototype before use.
    return ownCause || OrdinaryPrototypeLacks(realm.Intrinsics['%Object.prototype%'], Value('cause'));
  };
  // A data read is separate from the subsequent call. Prove both the
  // receiver and the descriptor at this site without invoking a getter.
  const inertIntrinsicOperation = (site: ParseNode.MemberExpression | ParseNode.NewExpression | ParseNode.TypeArgumentsExpression): boolean => {
    const id = unwrap(site.type === 'TypeArgumentsExpression' ? site.Expression : site.MemberExpression);
    if (site.type === 'TypeArgumentsExpression') {
      if (id?.type !== 'IdentifierReference') return false;
      const name = id.name;
      if (!collectionFamily(name)) return false;
      if (!globalDataIs(id, name, realm.Intrinsics[`%${name}%`]) || !stablePrefix(site, name)
          || !site.TypeArguments.TypeArgumentList.every(inertTypeArgument)) return false;
      collectionApplications.set(site, name);
      return true;
    }
    if (site.type === 'MemberExpression') {
      const key = site.IdentifierName?.name;
      if (id?.type !== 'IdentifierReference' || !key) return false;
      if (id.name === 'Proxy' && key === 'revocable') {
        const proxy = realm.Intrinsics['%Proxy%'];
        return globalDataIs(id, 'Proxy', proxy) && intrinsicData(proxy, Value(key)) === realm.Intrinsics['%Proxy.revocable%']
          && stablePrefix(site, 'Proxy');
      }
      const binding = ResolveBindingDeclaration(id, id.name);
      const typed = (binding?.node as Node | undefined)?.TypeAnnotation as ParseNode.TypeAnnotation | undefined;
      if (!binding || !(binding.kind === 'const' || binding.kind === 'let' && !writtenNames.has(id.name) && !directEval)
        || (binding.node as Node).Ref || typed && !emptyCollectionType(typed)) return false;
      const initial = unwrap(binding.kind === 'const' ? binding.initializer : (binding.node as Node).Initializer);
      const family = initial && collectionInstances.get(initial);
      return !!family && intrinsicData(realm.Intrinsics[`%${family}.prototype%`], Value(key)) !== undefined
        && stablePrefix(site, family);
    }
    if (!id || site.PlacementArguments) return false;
    const args = site.Arguments ?? [];
    const family = collectionApplications.get(id) ?? (id.type === 'IdentifierReference' && collectionFamily(id.name)
      && globalDataIs(id, id.name, realm.Intrinsics[`%${id.name}%`]) && stablePrefix(site, id.name) ? id.name : undefined);
    if (family) {
      // No iterable, named binding or spread. Registration stores a simple
      // callback without invoking it. Seeded construction can run user code.
      if (family === 'FinalizationRegistry'
        ? args.length !== 1 || args[0].type !== 'ArrowFunction' || !!args[0].TypeAnnotation
          || !args[0].ArrowParameters.every((p) => p.type === 'SingleNameBinding' && !p.TypeAnnotation && !p.Initializer
            && !(p as { Decorators?: readonly ParseNode[] }).Decorators?.length)
        : args.length !== 0) return false;
      collectionInstances.set(site, family);
    } else if (id.type !== 'IdentifierReference' || id.name !== 'ArrayBuffer'
        || !globalDataIs(id, 'ArrayBuffer', realm.Intrinsics['%ArrayBuffer%'])
        || args.some((arg) => !primitiveArgument(arg)) || !stablePrefix(site, 'ArrayBuffer')) return false;
    inertNews.add(site);
    return true;
  };
  const inertErrorConstruction = (site: ParseNode.NewExpression, selected: ParseNode, sourceOf: (node: ParseNode) => ParseNode | undefined): boolean => {
    if (selected.type !== 'ClassDeclaration' && selected.type !== 'ClassExpression' || site.PlacementArguments
      || site.Arguments?.some((arg) => arg.type === 'AssignmentRestElement' || arg.type === 'NamedArgument')) return false;
    const [message, options] = site.Arguments ?? [];
    if (message && !primitiveArgument(message) || options && !inertOptions(options)) return false;
    const chain: ParseNode.ClassTail[] = [];
    const seen = new Set<ParseNode>();
    for (let cls: ParseNode | undefined = selected; cls?.type === 'ClassDeclaration' || cls?.type === 'ClassExpression';) {
      const tail: ParseNode.ClassTail = cls.ClassTail;
      if (!tail.ClassHeritage || seen.has(cls) || cls.Decorators?.length || cls.TypeParameters || tail.WhereClauses?.length
        || cls.ClassModifiers?.some((modifier) => modifier !== 'sealed') || !TransparentInstanceElements(cls, intrinsicAdmission, (key) => propertyKey(key as Node))) return false;
      seen.add(cls);
      chain.push(tail);
      const parent = sourceOf(tail.ClassHeritage);
      if (parent?.type === 'ClassDeclaration' || parent?.type === 'ClassExpression') {
        cls = parent;
        continue;
      }
      if (!capturedErrorName(tail.ClassHeritage)) return false;
      // Reading .prototype on these established class constructor values is
      // ordinary. This licenses only that read, never class initialization.
      for (const part of chain) ordinaryHeritage.add(part);
      if (!stablePrefix(site)) return false;
      inertNews.add(site);
      return true;
    }
    return false;
  };
  const mayRelinkConstructor = (declaration: ParseNode, site?: ParseNode): boolean => {
    // A helper reached from an argument runs before construction. A change
    // projected onto the construction itself belongs to the constructor,
    // where its order relative to super() matters.
    const beforeConstruction = (change: ParseNode) => mayPrecede(change, site) || !!site && (contains(site, change)
      || (values.executionSites(change, activationOwner(site)) ?? []).some((point) => point !== site && contains(site, point)));
    // Dynamic source can reach a saved selection even when the binding in
    // its heritage is immutable. Never inspect the source string.
    return values.exhausted() || values.constructorRelinks(declaration).some(beforeConstruction)
      || site?.type === 'NewExpression' && dynamicSourceCalls.some(beforeConstruction);
  };
  // Lookup follows the evaluation of the base and key and precedes
  // argument evaluation. A source helper can run inside either expression.
  const beforeLookup = (read: ParseNode | undefined, inertNew: (site: ParseNode.NewExpression) => boolean) => (site: ParseNode): boolean => {
    if (site.type === 'NewExpression' && inertNew(site)) return false;
    if (mayPrecede(site, read)) return true;
    if (!read) return false;
    const owner = activationOwner(read);
    if (contains(read, site) && owner === activationOwner(site)) return true;
    return (values.executionSites(site, owner) ?? []).some((point) => contains(read, point));
  };
  const mayReplaceMethod = (lookup: MethodLookup, read: ParseNode | undefined, inertNew: (site: ParseNode.NewExpression) => boolean): boolean =>
    values.mayReplaceMethod(lookup, beforeLookup(read, inertNew));
  const mayReplaceProperty = (lookup: PropertyLookup, read: ParseNode | undefined, inertNew: (site: ParseNode.NewExpression) => boolean): boolean =>
    values.mayReplaceProperty(lookup, beforeLookup(read, inertNew));
  return { dynamicSourceCalls, mayReplaceMethod, mayReplaceProperty, mayRelinkConstructor, capturedErrorName, inertIntrinsicOperation, emptyCollectionType, inertErrorConstruction, intrinsicAdmission, primitiveConversion, affects, affectsTypeArgument, mayReplaceInitializedLet, mayReplaceFunction, globalDataIs, mayPrecede, mayInvokeExternalCode, admissionsAreTransparent, bindingIsStableAtKnownInvocations, transparentlyConstructed };
}

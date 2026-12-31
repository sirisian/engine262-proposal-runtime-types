import type { ParseNode } from '../parser/ParseNode.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { EVERY_ELEMENT } from './narrowing.mts';

// #sec-narrowing-flow. A call of a function that is seen to store to a place
// ends what a test found of the place. This reads the stores from the source:
// a function that a call names, and each function that it calls by name in turn.
// An object that the call passes is one that a parameter names in the function.

type AnyNode = ParseNode & Record<string, unknown>;
/** The declaration that a place starts from, the function whose `this` it is a member of, or `null` for a name that nothing here declares. */
interface Place { readonly root: ParseNode | null, readonly path: string }
interface Called { readonly target: ParseNode, readonly receiver: Place | null, readonly passed?: readonly ParseNode[] | null }
interface Effects { readonly stores: readonly Place[], readonly calls: readonly ParseNode[] }

const skipped = new Set(['parent', 'location', 'strict', 'sourceText', 'TypeAnnotation', 'TypeParameters', 'TypeArguments']);
const isNode = (value: unknown): value is AnyNode => !!value && typeof value === 'object' && typeof (value as { type?: unknown }).type === 'string';
const unwrap = (node: ParseNode): ParseNode => {
  while (node.type === 'ParenthesizedExpression' || node.type === 'TypeArgumentsExpression') node = node.Expression;
  return node;
};
const isFunction = (node: ParseNode): boolean => /FunctionDeclaration|FunctionExpression|ArrowFunction|Method|GeneratorDeclaration|GeneratorExpression/.test(node.type);
const isArrow = (node: ParseNode): boolean => node.type === 'ArrowFunction' || node.type === 'AsyncArrowFunction';
const isClass = (node: ParseNode | undefined): node is ParseNode.ClassDeclaration | ParseNode.ClassExpression => node?.type === 'ClassDeclaration' || node?.type === 'ClassExpression';
const elementsOf = (cls: ParseNode): readonly AnyNode[] => ((cls as { ClassTail?: { ClassBody?: readonly AnyNode[] | null } }).ClassTail?.ClassBody ?? []);

/** The spelling of a member's key within a path, or *null* for a key that is only known when it is evaluated. */
function keyText(member: ParseNode): string | null {
  const { IdentifierName: name, PrivateIdentifier: hidden, Expression: computed } = member as { IdentifierName?: { name: string } | null, PrivateIdentifier?: { name: string } | null, Expression?: ParseNode | null };
  if (name) return name.name;
  if (hidden) return `#${hidden.name}`;
  const key = computed && unwrap(computed);
  if (key?.type === 'NumericLiteral' && Number.isInteger(Number(key.value))) return `[${String(key.value)}]`;
  return key?.type === 'StringLiteral' && /^[$\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u.test(key.value) ? key.value : null;
}

/** The function whose `this` a position reads, or the class whose initializers and blocks bind it. */
function thisOwner(at: ParseNode): ParseNode | null {
  for (let node: ParseNode | undefined = at; node; node = node.parent) {
    if (isFunction(node) && !isArrow(node)) return node;
    if (node.type === 'FieldDefinition' || node.type === 'ClassStaticBlock') return node;
  }
  return null;
}

function placeOf(expression: ParseNode | null | undefined): Place | null {
  const node = expression ? unwrap(expression) : undefined;
  if (node?.type === 'IdentifierReference') return { root: ResolveBindingDeclaration(node, node.name)?.node ?? null, path: node.name };
  if (node?.type === 'ThisExpression') return { root: thisOwner(node), path: 'this' };
  if (node?.type !== 'MemberExpression') return null;
  const object = placeOf(node.MemberExpression);
  const key = keyText(node);
  return object && key !== null ? { root: object.root, path: `${object.path}.${key}` } : null;
}

/** The class that an element, or code within one, belongs to. */
function classAround(node: ParseNode | null): ParseNode | undefined {
  let at = node?.parent;
  while (at && !isClass(at)) {
    if (isFunction(at) || at.type === 'ObjectLiteral') return undefined;
    at = at.parent;
  }
  return at;
}

const elementKey = (element: AnyNode): string | null => {
  const key = element.ClassElementName as { type: string, name?: string, value?: unknown } | null | undefined;
  if (key?.type === 'PrivateIdentifier') return `#${key.name}`;
  return key?.type === 'IdentifierName' ? key.name! : key?.type === 'StringLiteral' ? String(key.value) : null;
};

/** How code reaches a member: it calls the member, reads it or stores to it. */
type Use = 'call' | 'read' | 'store';
/** Whether a method definition is the one that such a use runs: a method, a getter or a setter. */
const runsFor = (method: AnyNode, use: Use): boolean => {
  const { UniqueFormalParameters: formals, PropertySetParameterList: setter } = method as { UniqueFormalParameters?: unknown, PropertySetParameterList?: unknown };
  return use === 'call' ? !!formals : use === 'store' ? !!setter : !formals && !setter;
};

/** The body that a use of a class's member runs: the class's own, or that of the nearest class it extends by name. */
function methodOf(cls: ParseNode, key: string, isStatic: boolean, use: Use = 'call', seen = new Set<ParseNode>()): ParseNode | undefined {
  if (seen.has(cls)) return undefined;
  seen.add(cls);
  const own = elementsOf(cls).find((element) => elementKey(element) === key && !!element.static === isStatic
    && (element.type === 'FieldDefinition' || isFunction(element) && runsFor(element, use)));
  if (own?.type === 'FieldDefinition') {
    if (use !== 'call') return undefined;
    const value = (own as unknown as ParseNode.FieldDefinition).Initializer;
    return value && isFunction(unwrap(value)) ? unwrap(value) : undefined;
  }
  if (own) return own;
  const heritage = (cls as { ClassTail?: { ClassHeritage?: ParseNode | null } }).ClassTail?.ClassHeritage;
  const base = heritage ? unwrap(heritage) : undefined;
  const declaration = base?.type === 'IdentifierReference' ? ResolveBindingDeclaration(base, base.name) : undefined;
  return declaration?.kind === 'class' && isClass(declaration.node) ? methodOf(declaration.node, key, isStatic, use, seen) : undefined;
}

/** What a call runs, where the source says so. */
function calledFunction(call: ParseNode): Called | null {
  const { CallExpression, MemberExpression } = call as { CallExpression?: ParseNode, MemberExpression?: ParseNode };
  const callee = unwrap((CallExpression ?? MemberExpression)!);
  if (isFunction(callee)) return { target: callee, receiver: null };
  if (callee.type === 'IdentifierReference') {
    const binding = ResolveBindingDeclaration(callee, callee.name);
    if (binding?.kind === 'function') return { target: binding.node, receiver: null };
    if (binding?.kind === 'class' && call.type === 'NewExpression') {
      const target = elementsOf(binding.node).find((element) => elementKey(element) === 'constructor' && !element.static);
      return target ? { target, receiver: null } : null;
    }
    const value = binding?.kind === 'const' && binding.initializer ? unwrap(binding.initializer) : undefined;
    return value && isFunction(value) ? { target: value, receiver: null } : null;
  }
  if (callee.type === 'SuperProperty') {
    const owner = thisOwner(callee);
    const cls = classAround(owner);
    const key = callee.IdentifierName?.name;
    const heritage = isClass(cls) && key !== undefined ? cls.ClassTail.ClassHeritage : undefined;
    const base = heritage ? unwrap(heritage) : undefined;
    const declaration = base?.type === 'IdentifierReference' ? ResolveBindingDeclaration(base, base.name) : undefined;
    const target = declaration?.kind === 'class' ? methodOf(declaration.node, key!, !!(owner as { static?: boolean }).static) : undefined;
    return target ? { target, receiver: { root: owner!, path: 'this' } } : null;
  }
  return callee.type === 'MemberExpression' ? memberFunction(callee, 'call') : null;
}

/** What a use of a member runs, where the source says which class or object literal its receiver is. */
function memberFunction(member: ParseNode.MemberExpression, use: Use): Called | null {
  const receiver = placeOf(member.MemberExpression);
  const key = keyText(member);
  if (!receiver || key === null) return null;
  const object = unwrap(member.MemberExpression);
  if (object.type === 'ThisExpression') {
    const cls = classAround(receiver.root);
    const target = cls ? methodOf(cls, key, !!(receiver.root as { static?: boolean }).static || receiver.root!.type === 'ClassStaticBlock', use) : undefined;
    return target ? { target, receiver } : null;
  }
  if (object.type !== 'IdentifierReference') return null;
  const binding = ResolveBindingDeclaration(object, object.name);
  if (binding?.kind === 'class') {
    const target = methodOf(binding.node, key, true, use);
    return target ? { target, receiver } : null;
  }
  const value = binding?.kind === 'const' && binding.initializer ? unwrap(binding.initializer) : undefined;
  if (value?.type !== 'ObjectLiteral') return null;
  for (const property of value.PropertyDefinitionList as unknown as readonly AnyNode[]) {
    if (isFunction(property) && elementKey(property) === key && runsFor(property, use)) return { target: property, receiver };
    if (use !== 'call') continue;
    const name = property.PropertyName as { type: string, name?: string } | null | undefined;
    if (property.type !== 'PropertyDefinition' || name?.type !== 'IdentifierName' || name.name !== key) continue;
    const member = unwrap(property.AssignmentExpression as ParseNode);
    return isFunction(member) ? { target: member, receiver } : null;
  }
  return null;
}

/** The elements of an array, as one place: a store by an index is to them, and so is one that a method makes. */
const elementsStored = (node: ParseNode): Place | null => {
  const callee = node.type === 'CallExpression' ? unwrap(node.CallExpression) : undefined;
  const fills = callee?.type === 'MemberExpression' && ['fill', 'push', 'splice', 'unshift'].includes(callee.IdentifierName?.name ?? '');
  const array = fills ? callee.MemberExpression : node.type === 'MemberExpression' && node.Expression ? node.MemberExpression : null;
  const place = placeOf(array);
  return place && { root: place.root, path: `${place.path}.[${EVERY_ELEMENT}]` };
};

const effects = new WeakMap<ParseNode, Effects>();
/** The stores in a function's own code and the calls it makes. The code of a function made inside it runs only where that one is called. */
function effectsOf(target: ParseNode): Effects {
  const known = effects.get(target);
  if (known) return known;
  const stores: Place[] = [];
  const calls: ParseNode[] = [];
  const store = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(store);
      return;
    }
    if (!isNode(value)) return;
    const node = unwrap(value);
    if (node.type === 'IdentifierReference' || node.type === 'MemberExpression') {
      for (const place of [placeOf(node), elementsStored(node)]) if (place) stores.push(place);
      return;
    }
    if (node.type === 'AssignmentExpression') {
      store(node.LeftHandSideExpression);
      return;
    }
    if (!['ArrayLiteral', 'ObjectLiteral', 'SpreadElement', 'PropertyDefinition', 'AssignmentRestElement', 'CoverInitializedName'].includes(node.type)
      && !/Pattern|AssignmentElement|AssignmentProperty|AssignmentRest/.test(node.type)) return;
    for (const [key, child] of Object.entries(node)) if (!skipped.has(key) && key !== 'PropertyName' && key !== 'Initializer') store(child);
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!isNode(value)) return;
    if (value !== target && isFunction(value)) return;
    if (value.type === 'AssignmentExpression') store(value.LeftHandSideExpression);
    else if (value.type === 'UpdateExpression') store((value as { LeftHandSideExpression?: unknown }).LeftHandSideExpression ?? value.UnaryExpression);
    else if (value.type === 'UnaryExpression' && value.operator === 'delete') store(value.UnaryExpression);
    else if (value.type === 'ForInStatement' || value.type === 'ForOfStatement' || value.type === 'ForAwaitStatement') store(value.LeftHandSideExpression);
    else if (value.type === 'CallExpression' || value.type === 'NewExpression') {
      calls.push(value);
      const elements = elementsStored(value);
      if (elements) stores.push(elements);
    }
    for (const [key, child] of Object.entries(value)) if (!skipped.has(key)) visit(child);
  };
  for (const [key, child] of Object.entries(target)) if (!skipped.has(key)) visit(child);
  const result = { stores, calls };
  effects.set(target, result);
  return result;
}

/** Whether running a function reaches a store to one of the places, or to an object on the path of one. */
function reaches(target: ParseNode, places: readonly Place[], visited: Map<ParseNode, Place[]>): boolean {
  // Calling a generator only makes it.
  if (/Generator/.test(target.type)) return false;
  const seen = visited.get(target) ?? [];
  visited.set(target, seen);
  const fresh = places.filter((place) => !seen.some(({ root, path }) => root === place.root && path === place.path));
  if (!fresh.length) return false;
  seen.push(...fresh);
  const { stores, calls } = effectsOf(target);
  // A parameter that is given another value no longer names the object.
  const rebinds = (store: Place): boolean => store.root === target && !store.path.includes('.');
  if (stores.some((store) => !rebinds(store) && fresh.some((place) => store.root === place.root && `${place.path}.`.startsWith(`${store.path}.`)))) return true;
  return calls.some((call) => callReaches(call, fresh, visited));
}

/** The objects that a call passes, each by the name of the parameter that takes it. */
function passedObjects(target: ParseNode, passed: readonly ParseNode[]): { name: string, object: Place }[] {
  const { FormalParameters, ArrowParameters, UniqueFormalParameters, PropertySetParameterList } = target as unknown as Partial<Record<string, readonly AnyNode[]>>;
  const parameters = FormalParameters ?? ArrowParameters ?? UniqueFormalParameters ?? PropertySetParameterList ?? [];
  const result: { name: string, object: Place }[] = [];
  const nameOf = (parameter: AnyNode | undefined): string | undefined => (parameter?.type === 'SingleNameBinding' ? (parameter as unknown as ParseNode.SingleNameBinding).BindingIdentifier.name : undefined);
  for (const [index, argument] of passed.entries()) {
    // The arguments after a spread are not known by position.
    if (argument.type === 'SpreadElement' || argument.type === 'AssignmentRestElement') break;
    const named = argument.type === 'NamedArgument' ? argument : undefined;
    const name = named ? parameters.map(nameOf).find((parameter) => parameter === named.Name) : nameOf(parameters[index]);
    const object = placeOf(named ? named.AssignmentExpression : argument);
    if (name !== undefined && object) result.push({ name, object });
  }
  return result;
}

/** The places of the caller as the called function names them. */
function placesWithin({ target, receiver, passed }: Called, places: readonly Place[]): Place[] {
  // An arrow function has the `this` of the code around it: for one that a
  // field holds, that is the object with the field.
  const self = isArrow(target) ? thisOwner(target) : target;
  const bound = receiver && (!isArrow(target) || self?.type === 'FieldDefinition');
  const objects = passed?.length ? passedObjects(target, passed) : [];
  const below = (object: Place, place: Place): boolean => object.root === place.root && place.path.startsWith(`${object.path}.`);
  return places.flatMap((place) => [
    // The parameters and the `this` of another call of the function are not those of this one.
    ...(place.root === target ? [] : [place]),
    ...(bound && below(receiver, place) ? [{ root: self, path: `this${place.path.slice(receiver.path.length)}` }] : []),
    ...objects.filter(({ object }) => below(object, place)).map(({ name, object }) => ({ root: target, path: `${name}${place.path.slice(object.path.length)}` })),
  ]);
}

function callReaches(call: ParseNode, places: readonly Place[], visited: Map<ParseNode, Place[]>): boolean {
  const called = calledFunction(call);
  return !!called && reaches(called.target, placesWithin({ ...called, passed: (call as { Arguments?: readonly ParseNode[] | null }).Arguments }, places), visited);
}

/** The place that a path names at a position of the source. */
function placeAt(position: ParseNode, path: string): Place {
  const [name] = path.split('.');
  return { root: name === 'this' ? thisOwner(position) : ResolveBindingDeclaration(position, name!)?.node ?? null, path };
}

/** Whether a call is seen to run a store to the place that _path_ names where the call stands. */
export function CallStoresTo(call: ParseNode, path: string): boolean {
  return callReaches(call, [placeAt(call, path)], new Map());
}

/** The same for a function that the call runs otherwise: a method that its receiver's type declares, or without a receiver a callback. */
export function FunctionStoresTo(target: ParseNode, call: ParseNode, path: string, receiver?: ParseNode): boolean {
  const called = receiver ? { target, receiver: placeOf(receiver), passed: (call as { Arguments?: readonly ParseNode[] | null }).Arguments } : { target, receiver: null };
  return reaches(target, placesWithin(called, [placeAt(call, path)]), new Map());
}

/** Whether reading a member, or storing to it, is seen to run an accessor that stores to the place that _path_ names there. */
export function AccessorStoresTo(member: ParseNode.MemberExpression, use: 'read' | 'store', path: string): boolean {
  const called = memberFunction(member, use);
  return !!called && reaches(called.target, placesWithin(called, [placeAt(member, path)]), new Map());
}

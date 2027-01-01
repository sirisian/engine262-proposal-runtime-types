import type { ParseNode } from '../parser/ParseNode.mts';
import { anyType, type ParameterRecord, type TypeRecord } from './records.mts';
import { PrepareNamedArguments, type ArgumentItem } from './named-arguments.mts';
import { TupleStorageShapeOf, TupleStorageTypeAt } from './tuple-storage.mts';

const collectionPositions = new WeakSet<TypeRecord>();
export function IsCollectionPosition(type?: TypeRecord | null): boolean {
  return !!type && collectionPositions.has(type);
}

// #sec-collection-construction. This describes positions during evaluation,
// never a required length, a storage type or permission to skip admission.
export function CollectionSeedContext(source: ParseNode, types: readonly (TypeRecord | number)[], map: boolean): TypeRecord | undefined {
  while (source.type === 'ParenthesizedExpression' || source.type === 'CommaOperator') {
    source = source.type === 'ParenthesizedExpression' ? source.Expression : source.ExpressionList.at(-1)!;
  }
  if (source.type !== 'ArrayLiteral' || !types.length || types.some((t) => typeof t === 'number')) return undefined;
  const args = (types as readonly TypeRecord[]).map((type) => {
    const position = { ...type };
    if (position.Kind !== 'any') collectionPositions.add(position);
    return position;
  });
  const element: TypeRecord = map ? { Kind: 'tuple', Elements: args.map((Type) => ({ Type, Rest: false, Initial: 'none' })) } : args[0];
  return { Kind: 'array', Element: element, Extent: 'dynamic' };
}

/** A finite fresh source supplies potential indices without running iteration. */
export function FreshArraySpreadSource(argument: ParseNode): ParseNode.ArrayLiteral | undefined {
  if (argument.type !== 'AssignmentRestElement') return undefined;
  let source: ParseNode = argument.AssignmentExpression;
  while (source.type === 'ParenthesizedExpression') source = source.Expression;
  return source.type === 'ArrayLiteral' && !source.ElementList.some((element) => element.type === 'SpreadElement') ? source : undefined;
}

// #sec-composite-typeobject-call. Only the first position contributes.
// A finite fresh spread can supply that context at the ordinary index.
// Evaluation still runs the actual iterator and uses the value it yields.
export function CompositeSourceArgument(args: ParseNode.Arguments): {
  node: ParseNode, spread?: ParseNode.AssignmentRestElement, array?: ParseNode.ArrayLiteral,
} | undefined {
  for (const arg of args) {
    if (arg.type !== 'AssignmentRestElement') return arg.type === 'NamedArgument' ? undefined : { node: arg };
    const array = FreshArraySpreadSource(arg);
    if (!array) break;
    if (array.ElementList.length) return { node: array.ElementList[0], spread: arg, array };
  }
  return undefined;
}

export function CompositeArgumentContexts(args: ParseNode.Arguments, type: TypeRecord): ReadonlyMap<object, TypeRecord> {
  const source = CompositeSourceArgument(args);
  if (!source) return new Map();
  if (!source.spread || !source.array) return new Map([[source.node, type]]);
  const tuple: TypeRecord = { Kind: 'tuple', Elements: source.array.ElementList.map((_, i) => ({
    Type: i === 0 ? type : anyType, Rest: false, Initial: 'none',
  })) };
  return new Map([[source.spread.AssignmentExpression, tuple]]);
}

/** Offer only destinations known before evaluating values. Name pinning and a
 * sole trailing positional rest need no value inspection. Other distributions
 * do not borrow a neighbouring parameter's context. */
export function ArgumentContexts(args: readonly ParseNode[], parameters: readonly {
  Name: string, Rest: boolean, Ref?: boolean, Optional?: boolean, Type?: TypeRecord | null,
}[], contributions?: readonly ArgumentItem<ParseNode>[]): ReadonlyMap<object, TypeRecord> {
  const contexts = new Map<object, TypeRecord>();
  let namedSpreadContext: TypeRecord | undefined;
  // Even an overwritten named expression is evaluated in its fixed contract.
  for (const arg of args) {
    if (arg.type === 'AssignmentRestElement') {
      let source: ParseNode = arg.AssignmentExpression;
      while (source.type === 'ParenthesizedExpression') source = source.Expression;
      if (source.type === 'ObjectLiteral') {
        // This is a construction context for named contributions, not proof
        // that the value will choose named spreading. Protocol dispatch below
        // remains observable and only the actual data-property read transports
        // a child choice. Stored values are never contextualized by this map.
        namedSpreadContext ??= { Kind: 'object', IndexSignatures: [],
          Properties: parameters.flatMap((p) => {
            const type = !p.Rest ? p.Type : p.Type?.Kind === 'array' ? p.Type.Element : undefined;
            return p.Name && type && !p.Ref ? [{ key: p.Name, type, optional: true, readonly: false }] : [];
          }) };
        contexts.set(arg.AssignmentExpression, namedSpreadContext);
      }
      continue;
    }
    if (arg.type !== 'NamedArgument') continue;
    const parameter = parameters.find((p) => p.Name === arg.Name && !p.Rest && !p.Ref);
    if (parameter?.Type) contexts.set(arg.AssignmentExpression, parameter.Type);
  }
  // Positional source indices are construction sites under the potential
  // ordinary array traversal, not a proof of the actual iterator's output.
  const arrays = new Map<ParseNode, ParseNode.ArrayLiteral>();
  // The overload checker may already have established the individual
  // contributions of a plain object spread. Use those exact source nodes
  // for both pinning and contextualization, including a positional prefix.
  let items = contributions;
  if (!items) {
    const expanded = args.flatMap((arg): ParseNode[] => {
      if (arg.type !== 'AssignmentRestElement') return [arg];
      const source = FreshArraySpreadSource(arg);
      if (!source) return [arg];
      arrays.set(arg.AssignmentExpression, source);
      return [...source.ElementList];
    });
    if (expanded.some((arg) => arg.type === 'AssignmentRestElement')) return contexts;
    items = expanded.map((arg) => arg.type === 'NamedArgument'
      ? { name: arg.Name, value: arg.AssignmentExpression } : { value: arg });
  }
  const plan = PrepareNamedArguments(parameters.map((p) => ({ ...p, Optional: p.Optional ?? false })), items);
  if (plan.error) return contexts;
  const restIndex = plan.remaining.findIndex(({ p }) => p.Rest);
  const named = items.some((item) => item.name !== undefined);
  const determined = (restIndex < 0 || restIndex === plan.remaining.length - 1)
    && (!named || restIndex < 0 || !plan.remaining.slice(0, restIndex).some(({ p }) => p.Optional));
  if (determined) {
    let cursor = 0;
    for (const { p, i } of plan.remaining) {
      const count = p.Rest ? plan.positional.length - cursor : Math.min(1, plan.positional.length - cursor);
      plan.groups[i].push(...plan.positional.slice(cursor, cursor + count));
      cursor += count;
    }
  }
  for (let i = 0; i < parameters.length; i += 1) {
    const parameter = parameters[i];
    if (!parameter.Type || parameter.Ref) continue;
    const group = plan.groups[i];
    const shape = parameter.Rest ? TupleStorageShapeOf(parameter.Type) : undefined;
    group.forEach((arg, offset) => {
      const type = !parameter.Rest ? parameter.Type : parameter.Type?.Kind === 'array' ? parameter.Type.Element
        : shape ? TupleStorageTypeAt(shape, offset, group.length) : undefined;
      if (type) contexts.set(arg, type);
    });
  }
  for (const [operand, source] of arrays) {
    contexts.set(operand, { Kind: 'tuple', Elements: source.ElementList.map((element) => ({
      Type: contexts.get(element) ?? anyType, Rest: false, Initial: 'none',
    })) });
  }
  return contexts;
}

// #sec-spread-argument-contexts. A written argument can have a receiving
// contract before the spread's length, keys or values are known. Keep a
// superset of possible placements. BindArguments still checks the actual run.
export function SpreadArgumentReceivers(
  args: readonly ParseNode[], parameters: readonly ParameterRecord[],
  positionalOnly: (arg: ParseNode.AssignmentRestElement) => boolean,
  possible: (arg: ParseNode, parameter: ParameterRecord) => boolean, untyped?: boolean,
): Map<ParseNode, ParameterRecord[]> | undefined {
  const receivers = new Map<ParseNode, ParameterRecord[]>();
  const pins = new Set<ParameterRecord>();
  const last = new Map<ParameterRecord, { index: number, source: ParseNode }>();
  const restSources = new Map<ParseNode, ParameterRecord>();
  const positions: { source: ParseNode, gap: boolean }[] = [];
  const rests = parameters.filter((p) => p.Rest);
  let lastPin = -1;
  let gap = false;
  let named = false;
  let open: ParameterRecord | undefined;
  for (const [i, arg] of args.entries()) {
    if (arg.type === 'AssignmentRestElement') {
      gap = true;
      if (!positionalOnly(arg)) {
        lastPin = i;
        open = undefined;
      }
    } else if (arg.type === 'NamedArgument') {
      const slot = parameters.find((p) => p.Name === arg.Name);
      if (!slot) return undefined;
      pins.add(slot);
      last.set(slot, { index: i, source: arg.AssignmentExpression });
      named = true;
      open = slot.Rest ? slot : undefined;
      // A named rest can give back a required suffix.
      if (slot.Rest) restSources.set(arg.AssignmentExpression, slot);
      else receivers.set(arg.AssignmentExpression, [slot]);
    } else if (named) {
      if (open) restSources.set(arg, open);
    } else {
      positions.push({ source: arg, gap });
      gap = false;
    }
  }
  if (untyped) return receivers;
  for (const [source, [slot]] of receivers) {
    // Trial even a replaceable name. Its failed adaptation applies if and
    // only if it survives. It cannot exclude a declaration on its own.
    const final = last.get(slot);
    if (!possible(source, slot) && final && final.index > lastPin && final.source === source) return undefined;
  }
  for (const [source, rest] of restSources) {
    const targets = [rest];
    for (const slot of parameters.slice(parameters.indexOf(rest) + 1)) {
      if (pins.has(slot) && slot.Rest) break;
      if (!pins.has(slot) && !slot.Rest && !slot.Optional) targets.push(slot);
    }
    const admitted = targets.filter((slot) => possible(source, slot));
    if (!admitted.length) return undefined;
    receivers.set(source, admitted);
  }
  if (!positions.length) return receivers;

  // A spread can itself open a named rest. Its continuation can even
  // reach a suffix given back by that rest. Keep uncertain routes open.
  const slots = parameters.filter((p) => !pins.has(p));
  const skip = (p: ParameterRecord, spread: boolean) => spread || lastPin >= 0 || p.Rest || (p.Optional && rests.length > 1);
  const width = slots.length + 1;
  const edges: number[][] = [];
  let reachable = new Uint8Array(width);
  reachable[0] = 1;
  let afterSpread = false;
  for (const { source, gap: spread } of positions) {
    if (spread) afterSpread = true;
    if (afterSpread && lastPin >= 0 && rests.length) {
      const targets = parameters.filter((p) => possible(source, p));
      if (!targets.length) return undefined;
      receivers.set(source, targets);
      continue;
    }
    // Forward reachability in the product of written positions and slots.
    const next = new Uint8Array(width);
    const row: number[] = [];
    for (const [j, slot] of slots.entries()) {
      if (!reachable[j]) continue;
      if (skip(slot, spread)) reachable[j + 1] = 1;
      if (possible(source, slot)) {
        row.push(j);
        next[slot.Rest ? j : j + 1] = 1;
      }
    }
    if (!row.length) return undefined;
    edges.push(row);
    reachable = next;
  }
  // Discard edges that would strand a later written input. The unknown
  // run and trailing obligations cannot establish success or a result.
  let suffix = new Uint8Array(width).fill(1);
  for (let i = edges.length - 1; i >= 0; i -= 1) {
    const { source, gap: spread } = positions[i];
    const before = new Uint8Array(width);
    const targets: ParameterRecord[] = [];
    for (const j of edges[i]) {
      if (!suffix[slots[j].Rest ? j : j + 1]) continue;
      before[j] = 1;
      targets.push(slots[j]);
    }
    if (!targets.length) return undefined;
    receivers.set(source, targets);
    for (let j = slots.length - 1; j >= 0; j -= 1) {
      if (skip(slots[j], spread)) before[j] |= before[j + 1];
    }
    suffix = before;
  }
  return receivers;
}

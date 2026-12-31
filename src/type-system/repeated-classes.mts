import { LookupClassType } from '../abstract-ops/runtime-types.mts';
import type { ParseNode } from '../parser/ParseNode.mts';
import { ClassFamilyOf, ClassTypeContextOf } from '../runtime-semantics/RuntimeTypesDeclarations.mts';
import { Value, ObjectValue } from '../value.mts';
import { isTypeObject } from './intern.mts';
import { ClassOfPrototype } from './ordinary-conversions.mts';
import { mentionsTypeParameter, substituteTypeParameters, type GenericTypeCapture, type TypeRecord } from './records.mts';
import { RuntimeTypeOf, TypeParameterBindingsFor } from './runtime.mts';
import { unifyTypeParameters } from './unify.mts';

/**
 * proposal-runtime-types #sec-dependent-result-instantiation.
 *
 * A class that lies in a function or in a loop is made anew each time that code
 * runs. A name means the class that is in scope. A type that was worked out can't
 * tell which one it is: it says the declaration and the type arguments. So it is
 * compared by those, and carries [[ByDeclaration]]. Its [[Constructor]], where it
 * has one, is the class of the value that the type was worked out from. That is
 * the one to convert with and to construct, where one is needed.
 */
type NominalType = Extract<TypeRecord, { Kind: 'nominal' }>;

const isClass = (type: TypeRecord): type is NominalType => type.Kind === 'nominal' && !type.LibraryName
  && (type.Declaration?.type === 'ClassDeclaration' || type.Declaration?.type === 'ClassExpression');

const repeatedClasses = new WeakMap<ParseNode, boolean>();
const loops: ReadonlySet<string> = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'ForAwaitStatement', 'WhileStatement', 'DoWhileStatement']);
// A static field and a static block run once for each specialization of their class.
const functions: ReadonlySet<string> = new Set([
  'ArrowFunction', 'AsyncArrowFunction', 'FunctionDeclaration', 'FunctionExpression', 'GeneratorDeclaration', 'GeneratorExpression',
  'AsyncFunctionDeclaration', 'AsyncFunctionExpression', 'AsyncGeneratorDeclaration', 'AsyncGeneratorExpression',
  'MethodDefinition', 'GeneratorMethod', 'AsyncMethod', 'AsyncGeneratorMethod', 'OperatorDefinition', 'PrimitiveOperatorDeclaration',
  'FieldDefinition', 'ClassStaticBlock',
]);

/** Whether a class can be made more than once. */
export function IsRepeatedClass(declaration: ParseNode): boolean {
  let repeated = repeatedClasses.get(declaration);
  if (repeated === undefined) {
    repeated = false;
    for (let node = declaration.parent; node && !repeated; node = node.parent) repeated = functions.has(node.type) || loops.has(node.type);
    repeatedClasses.set(declaration, repeated);
  }
  return repeated;
}

/** Whether a part of a type satisfies a test. */
function somePart(type: TypeRecord | number | null | undefined, test: (part: TypeRecord) => boolean, seen = new Set<TypeRecord>()): boolean {
  if (!type || typeof type === 'number' || seen.has(type)) return false;
  seen.add(type);
  if (test(type)) return true;
  const some = (part: TypeRecord | number | null | undefined): boolean => somePart(part, test, seen);
  switch (type.Kind) {
    case 'nominal': return type.Arguments.some(some) || !!type.CapturedBindings?.some((capture) => some(capture.Type));
    case 'primitive': return type.Arguments.some((argument) => some(argument as TypeRecord | number));
    case 'union': case 'intersection': return type.Members.some(some);
    case 'array': return some(type.Element);
    case 'tuple': return type.Elements.some((element) => some(element.Type));
    case 'reference': case 'shared': return some(type.Target);
    case 'parameterized': return some(type.Base);
    case 'object': return some(type.Call) || some(type.Construct) || type.Properties.some((property) => some(property.type) || some(property.writeType))
      || type.IndexSignatures.some((index) => some(index.Value));
    case 'function': return type.Signatures.some((signature) => some(signature.Return) || some(signature.ThisType)
      || signature.Parameters.some((parameter) => some(parameter.Type)));
    default: return false;
  }
}

/** A type with each class in it replaced, and each ~any~ where _unknown_ is given. _seen_ closes a recursive type. */
function mapClasses(type: TypeRecord, map: (type: NominalType) => TypeRecord, seen = new Map<TypeRecord, TypeRecord>(), unknown?: () => TypeRecord): TypeRecord {
  if (type.Kind === 'any' && unknown) return unknown();
  const known = seen.get(type);
  if (known) return known;
  const walk = <T extends TypeRecord | null | undefined>(part: T): T => (part ? mapClasses(part, map, seen, unknown) as T : part);
  const copy = { ...type } as TypeRecord;
  seen.set(type, copy);
  switch (type.Kind) {
    case 'nominal': {
      const captures = type.CapturedBindings?.map((capture) => ({ ...capture, Type: walk(capture.Type) }));
      Object.assign(copy, { Arguments: type.Arguments.map((argument) => (typeof argument === 'number' ? argument : walk(argument))), ...(captures && { CapturedBindings: captures }) });
      if (isClass(copy)) Object.assign(copy, map(copy));
      break;
    }
    case 'primitive': Object.assign(copy, { Arguments: type.Arguments.map((argument) => (typeof argument === 'number' ? argument : walk(argument))) }); break;
    case 'union': case 'intersection': Object.assign(copy, { Members: type.Members.map(walk) }); break;
    case 'array': Object.assign(copy, { Element: walk(type.Element) }); break;
    case 'tuple': Object.assign(copy, { Elements: type.Elements.map((element) => ({ ...element, Type: walk(element.Type) })) }); break;
    case 'reference': case 'shared': Object.assign(copy, { Target: walk(type.Target) }); break;
    case 'parameterized': Object.assign(copy, { Base: walk(type.Base) }); break;
    case 'object':
      Object.assign(copy, {
        ...(type.Call && { Call: walk(type.Call) }),
        ...(type.Construct && { Construct: walk(type.Construct) }),
        Properties: type.Properties.map((property) => ({ ...property, type: walk(property.type), ...(property.writeType && { writeType: walk(property.writeType) }) })),
        IndexSignatures: type.IndexSignatures.map((index) => ({ ...index, Value: walk(index.Value) })),
      });
      break;
    case 'function':
      Object.assign(copy, {
        Signatures: type.Signatures.map((signature) => ({
          ...signature,
          Parameters: signature.Parameters.map((parameter) => ({ ...parameter, Type: walk(parameter.Type) })),
          Return: walk(signature.Return),
          ...(signature.ThisType && { ThisType: walk(signature.ThisType) }),
        })),
      });
      break;
    default:
      seen.set(type, type);
      return type;
  }
  return copy;
}

/** Whether a type argument is, or holds, a computation that only its evaluation completes. */
export const HasOpenComputation = (type: TypeRecord | number): boolean => somePart(type, (part) => part.Kind === 'deferred');

/** Whether a type, or a part of it, says a class by its declaration. */
export const MentionsClassByDeclaration = (type: TypeRecord | number): boolean => somePart(type, (part) => part.Kind === 'nominal' && part.ByDeclaration === true);

/** The type with every class that can be made more than once named by its declaration, and so each application that has one for an argument. */
export function WithClassesByDeclaration(type: TypeRecord): TypeRecord {
  if (!somePart(type, (part) => isClass(part) && !part.ByDeclaration && IsRepeatedClass(part.Declaration))) return type;
  return mapClasses(type, (part) => (part.ByDeclaration || !(IsRepeatedClass(part.Declaration) || part.Arguments.some(MentionsClassByDeclaration)) ? part : { ...part, ByDeclaration: true }));
}

/** The type with the classes themselves, where it has them, as a Type Object denotes it. */
export function WithExactClasses(type: TypeRecord): TypeRecord {
  if (!somePart(type, (part) => part.Kind === 'nominal' && part.ByDeclaration === true && !!part.Constructor)) return type;
  return mapClasses(type, (part) => (part.ByDeclaration && part.Constructor && !part.Arguments.some(MentionsClassByDeclaration) ? { ...part, ByDeclaration: undefined } : part));
}

/** The type of the class whose prototype an object is. Its `constructor` doesn't tell, since a program can change that. */
export function ClassTypeOfPrototype(prototype: ObjectValue): NominalType | undefined {
  const constructor = ClassOfPrototype(prototype);
  const object = constructor && LookupClassType(constructor);
  return isTypeObject(object) && object.TypeRecord.Kind === 'nominal' ? object.TypeRecord : undefined;
}

/** The class that a declaration made of a value, or of one that it holds, such as an element. It is looked for without running code. */
function classWithin(value: Value | undefined, declaration: ParseNode, seen = new Set<Value>()): NominalType | undefined {
  if (!(value instanceof ObjectValue) || seen.has(value)) return undefined;
  seen.add(value);
  for (let at = (value as { Prototype?: Value }).Prototype; at instanceof ObjectValue; at = (at as { Prototype?: Value }).Prototype) {
    const own = ClassTypeOfPrototype(at);
    if (own?.Declaration === declaration) return own;
  }
  for (const descriptor of (value as { properties?: ReadonlyMap<unknown, { Value?: Value }> }).properties?.values() ?? []) {
    const found = classWithin(descriptor.Value, declaration, seen);
    if (found) return found;
  }
  return undefined;
}

/** Name, in a type that was worked out from a value, the class of that value. */
export function WithClassesOf(type: TypeRecord, value: Value | undefined): TypeRecord {
  if (!(value instanceof ObjectValue) || !somePart(type, (part) => part.Kind === 'nominal' && part.ByDeclaration === true && !part.Constructor)) return type;
  return mapClasses(type, (part) => {
    const own = part.ByDeclaration && !part.Constructor ? classWithin(value, part.Declaration) : undefined;
    return own ? { ...part, Constructor: own.Constructor, DeclarationIdentity: own.DeclarationIdentity, Base: own.Base, Implements: own.Implements } : part;
  });
}

/**
 * What inference says of a value, with what the value says itself in the place of each ~any~. Inference writes one where
 * it knows nothing, and an application with one within an argument would be compared exactly (#sec-issubtype).
 */
export function WithFoundParts(inferred: TypeRecord, value: Value): TypeRecord {
  const unknownWithin = (part: TypeRecord): boolean => part.Kind === 'nominal' && part.Arguments.some((argument) => typeof argument !== 'number'
    && argument.Kind !== 'any' && somePart(argument, ({ Kind }) => Kind === 'any'));
  if (!(value instanceof ObjectValue) || !somePart(inferred, unknownWithin)) return inferred;
  const names = new Set<string>();
  const open = mapClasses(inferred, (part) => part, undefined, () => {
    const Name = `${names.size}`;
    names.add(Name);
    return { Kind: 'parameter', Name } as TypeRecord;
  });
  const found = new Map<string, TypeRecord>();
  unifyTypeParameters([{ Type: open }], [RuntimeTypeOf(value)], names, found);
  return substituteTypeParameters(open, new Map([...names].map((name) => [name, found.get(name) ?? { Kind: 'any' }])))!;
}

/** What the type parameters around a class are bound to, for those that _wanted_ names. */
export function CapturedTypesOf(type: NominalType, wanted: readonly GenericTypeCapture[]): readonly (TypeRecord | undefined)[] {
  if (type.CapturedBindings?.length) return wanted.map((capture) => type.CapturedBindings!.find((own) => own.Declaration === capture.Declaration)?.Type);
  const frame = type.Constructor instanceof Value ? ClassTypeContextOf(ClassFamilyOf(type.Constructor))?.TypeParameterFrame : undefined;
  return wanted.map((capture) => frame && TypeParameterBindingsFor([capture.Declaration], frame).get(capture.Declaration.BindingIdentifier.name));
}

/** Whether what a type says about the class around it leaves something open. */
export const IsOpenCapture = (type: TypeRecord | undefined): boolean => !type || mentionsTypeParameter(type);

/** The type with the superclass of a class in each part that names it. The members of a class are judged before its type is published. */
export const WithSuperclassOf = (type: TypeRecord, declaration: ParseNode, superclass: TypeRecord): TypeRecord => (
  mapClasses(type, (part) => (part.Declaration === declaration ? { ...part, Base: superclass } : part)));

/** Whether a type names a class that is not made yet, so that only the checker knows what it extends and implements. */
export const NamesClassNotMade = (type: TypeRecord): boolean => somePart(type, (part) => isClass(part) && !part.Constructor);

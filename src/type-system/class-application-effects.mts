import type { ParseNode } from '../parser/ParseNode.mts';
import { ContractReadsCall } from './contract-parameters.mts';
import { ResolveBindingDeclaration } from './compile-time-evaluability.mts';
import { assignTypeArguments, typeArgumentNameOf } from './type-argument-order.mts';

type Class = ParseNode.ClassDeclaration | ParseNode.ClassExpression;
type Origin = { source: ParseNode, arguments?: ParseNode.TypeArguments, deeper?: boolean };
type Read = (name: ParseNode.IdentifierReference | ParseNode.BindingIdentifier) => Origin | undefined;

interface Write {
  target: ParseNode.IdentifierReference;
  source: ParseNode.IdentifierReference;
}
interface Application {
  primary: Class;
  base?: Class;
  writes: readonly Write[];
  cold: boolean;
}

interface Family {
  cold: boolean;
  writes?: Write[];
  // An entry with no base is a known hit with unresolved heritage.
  completed?: Map<string, Class | undefined>;
  commonBase?: Class;
}

const unwrapped = (node: ParseNode): ParseNode => node.type === 'ParenthesizedExpression' ? unwrapped(node.Expression) : node;
const primitiveKey = (node: ParseNode) => ['NumericLiteral', 'StringLiteral', 'BooleanLiteral', 'NullLiteral'].includes(node.type);

export function isClassCase(node: Class): boolean {
  return !!node.TypeParameters && node.TypeParameters.ListKind !== 'parameters' && !node.ClassModifiers?.includes('partial');
}

/** #sec-class-value-origin-order. Follow fresh families through the declarative
 * statements of this Script or Module. An unaccounted operation can populate a
 * cache or register a partial through an alias, including from another Script. */
export function ClassApplicationEffects(casesOf: (node: Class) => readonly ParseNode[],
  intrinsic: (type: ParseNode.Type) => string | undefined, affects: (id: ParseNode.IdentifierReference, deferred?: ParseNode.ClassTail) => boolean) {
  const families = new Map<Class, Family>();
  const constructionBases = new WeakMap<ParseNode.NewExpression, { primary: Class, base: Class }>();
  const applications = new WeakMap<ParseNode.TypeArguments, Application>();
  const coldPartials = new WeakSet<ParseNode.ClassDeclaration>();
  const inertPartials = new WeakSet<ParseNode.ClassDeclaration>();
  const simpleType = (type: ParseNode.Type | undefined | null) => !type || type.type === 'LiteralType' || !!intrinsic(type);
  // A getter installed on the global object can change a later constructor
  // read even if it returns the expected intrinsic Type Object.
  const inertArgument = (arg: ParseNode.Type, deferred?: ParseNode.ClassTail) => !('IsSpread' in arg && arg.IsSpread) && simpleType(arg)
    && (arg.type !== 'TypeReference' || !affects(arg.TypeName.IdentifierReference, deferred));
  const inertArguments = (args: ParseNode.TypeArguments, deferred?: ParseNode.ClassTail) =>
    args.TypeArgumentList.every((arg) => inertArgument(arg, deferred));
  const simpleSelector = (cls: Class) => !cls.ClassTail.WhereClauses?.length
    && (cls.TypeParameters?.SpecializationEntryList ?? []).every(({ Pattern: p }) =>
      p.type === 'LiteralType' || p.type === 'TypeReference' && !p.TypeArguments
        && !p.TypeName.MemberNames.length && (p.TypeName.IdentifierReference.name === '_' || !!intrinsic(p)));
  // A declaration can mention its primary's parameters and ordinary class
  // denotations without applying a type builder or calling user code.
  const declarationType = (type: ParseNode.Type | null | undefined, primary: Class, local?: readonly ParseNode.TypeParameter[]): boolean => {
    if (simpleType(type)) return true;
    if (type?.type === 'FunctionType') return !type.TypeParameters && declarationType(type.ReturnType, primary, local)
      && type.FunctionTypeParameterList.every((p) => !p.Initializer && declarationType(p.TypeAnnotation?.Type ?? p.Type, primary, local));
    if (type?.type !== 'TypeReference' || type.TypeArguments || type.TypeName.MemberNames.length) return false;
    const id = type.TypeName.IdentifierReference;
    if (local?.some((p) => p.BindingIdentifier.name === id.name)) return true;
    if (primary.TypeParameters?.TypeParameterList.some((p) => !p.IsValueParameter && p.BindingIdentifier.name === id.name)) return true;
    const binding = ResolveBindingDeclaration(id, id.name);
    return binding?.kind === 'class' && binding.node.type === 'ClassDeclaration' && !binding.node.TypeParameters;
  };
  const inertKey = (key: ParseNode.ClassElementName) => key.type !== 'PropertyName'
    || primitiveKey(unwrapped(key.ComputedPropertyName));
  // The name and signature belong to definition. A method body, parameter
  // default or instance initializer only runs when invoked or constructed.
  const simpleMembers = (cls: Class, phase: 'publish' | 'apply' | 'register', primary?: Class) => {
    if (cls.Decorators?.length || cls.ClassTail.ImplementsClause?.length || cls.ClassTail.WhereClauses?.length) return false;
    return (cls.ClassTail.ClassBody ?? []).every((m) => {
      if (m.type === 'ClassStaticBlock') return phase === 'publish';
      if (m.type !== 'MethodDefinition' && m.type !== 'FieldDefinition') return false;
      const method = m.type === 'MethodDefinition' ? m : undefined;
      const local = method?.TypeParameters?.TypeParameterList;
      if (local && (phase !== 'register' || method?.TypeParameters?.ListKind !== 'parameters'
          || local.some((p) => p.IsValueParameter || p.Arity || p.IsVariadic || p.TypeParameterConstraint || p.TypeParameterDefault))) return false;
      const safeType = (type?: ParseNode.Type) => primary ? declarationType(type, primary, local) : simpleType(type);
      if (m.Decorators?.length || !safeType(m.TypeAnnotation?.Type)
        || phase !== 'register' && !inertKey(m.ClassElementName)) return false;
      if (m.type === 'FieldDefinition') return phase !== 'register' && !m.accessor && (!m.static || phase === 'publish');
      // Only call contracts and direct method binders are inert here. A type
      // builder in an annotation or a partial-class selector has its own phase.
      return (!m.WhereClauses?.length || phase === 'register' && m.WhereClauses.every(ContractReadsCall))
        && (m.UniqueFormalParameters ?? m.PropertySetParameterList ?? []).every((p) =>
          p.type === 'SingleNameBinding' && safeType(p.TypeAnnotation?.Type));
    });
  };
  // Only plain lexical references can be replayed symbolically. An assignment
  // to the class self binding, a property, a typed cell or a ref has different
  // semantics. A default, callback or key coercion can execute arbitrary code.
  const lexical = (id: ParseNode.IdentifierReference, cls: Class | undefined, writable: boolean) => {
    if (cls?.BindingIdentifier?.name === id.name) return false;
    const binding = ResolveBindingDeclaration(id, id.name);
    if (!binding || binding.kind !== 'class' && binding.kind !== 'let' && (writable || binding.kind !== 'const')) return false;
    const declaration = binding.node as ParseNode.LexicalBinding;
    return !declaration.Ref && !declaration.TypeAnnotation && !declaration.TypedInitializer;
  };
  const lexicalAssignment = (node: ParseNode, cls?: Class): Write | undefined => {
    if (node.type !== 'AssignmentExpression' || node.AssignmentOperator !== '=') return undefined;
    const target = unwrapped(node.LeftHandSideExpression), source = unwrapped(node.AssignmentExpression);
    if (target.type !== 'IdentifierReference' || source.type !== 'IdentifierReference'
      || !lexical(target, cls, true) || !lexical(source, cls, false)) return undefined;
    return { target, source };
  };
  const initializationWrites = (cls: Class, partial: boolean): Write[] | undefined => {
    if (!partial && !simpleMembers(cls, 'publish', cls)) return undefined;
    const keys: Write[] = [], statics: Write[] = [];
    const account = (expr: ParseNode, into: Write[]): boolean => {
      const node = unwrapped(expr);
      if (primitiveKey(node)) return true;
      const write = lexicalAssignment(node, cls);
      if (!write) return false;
      into.push(write);
      return true;
    };
    for (const member of cls.ClassTail.ClassBody ?? []) {
      if (member.type === 'ClassStaticBlock') {
        if (!member.ClassStaticBlockBody.ClassStaticBlockStatementList.every((s) =>
          s.type === 'EmptyStatement' || s.type === 'ExpressionStatement' && account(s.Expression, statics))) return undefined;
        continue;
      }
      if (member.type !== 'MethodDefinition' && member.type !== 'FieldDefinition') return undefined;
      const key = member.ClassElementName;
      if (!inertKey(key) && key.type === 'PropertyName') {
        const expr = unwrapped(key.ComputedPropertyName);
        if (expr.type !== 'CommaOperator' || !primitiveKey(unwrapped(expr.ExpressionList.at(-1)!))
          || !expr.ExpressionList.every((part) => account(part, keys))) return undefined;
      }
      if (member.type === 'FieldDefinition' && member.static && (member.TypeAnnotation
        || member.Initializer && !account(member.Initializer, statics))) return undefined;
    }
    return keys.concat(statics);
  };
  const freshFamily = (cls: Class) => {
    const parameters = cls.TypeParameters?.TypeParameterList;
    if (!parameters?.length || cls.TypeParameters?.ListKind !== 'parameters' || cls.ClassModifiers?.length
      || !simpleMembers(cls, 'publish', cls)) return false;
    return parameters.every((p) => !p.IsVariadic && !p.TypeParameterDefault
      && (p.IsValueParameter ? !!p.TypeParameterConstraint && !!intrinsic(p.TypeParameterConstraint) : !p.TypeParameterConstraint));
  };
  const reference = (operand: ParseNode | null | undefined, read: Read) => {
    while (operand?.type === 'ParenthesizedExpression') operand = operand.Expression;
    if (operand?.type !== 'IdentifierReference' && operand?.type !== 'BindingIdentifier') return undefined;
    const origin = read(operand);
    return origin && !origin.deeper ? origin : undefined;
  };
  const ordinaryBase = (base: ParseNode, read: Read): Class | undefined => {
    const origin = reference(base, read);
    const source = origin?.source;
    // A generic used as bare heritage can implicitly apply its defaults.
    if (!source || (source.type !== 'ClassDeclaration' && source.type !== 'ClassExpression')) return undefined;
    return !source.Decorators?.length && !(source.parent?.type === 'ExportDeclaration' && source.parent.Decorators?.length)
      && (!source.TypeParameters || !!origin?.arguments) ? source : undefined;
  };
  // An argument at a higher-kinded slot names a declaration. It does
  // not apply the alias, reach its defaults or evaluate its right hand side.
  const declarationArgument = (arg: ParseNode.Type, arity: number): boolean => {
    if (arg.type !== 'TypeReference' || arg.TypeArguments || arg.TypeName.MemberNames.length) return false;
    const id = arg.TypeName.IdentifierReference;
    const declaration = ResolveBindingDeclaration(id, id.name)?.node;
    if (declaration?.type !== 'TypeAliasDeclaration' && declaration?.type !== 'InterfaceDeclaration'
      && declaration?.type !== 'ClassDeclaration') return false;
    return declaration.TypeParameters?.ListKind === 'parameters' && declaration.TypeParameters.TypeParameterList.length === arity;
  };
  const recordApplication = (primary: Class, argsNode: ParseNode.TypeArguments, read: Read): boolean => {
    const family = families.get(primary);
    if (!family?.writes) return false;
    // A generic class evaluates its heritage at specialization. Even a
    // plain identifier can have acquired a different base since publication.
    const heritage = primary.ClassTail.ClassHeritage;
    let base = heritage ? ordinaryBase(heritage, read) : undefined;
    if (heritage && !base) return false;
    // This ordinary parent has a data property for prototype. Its lookup
    // follows the arguments on a miss and is skipped on a hit. Every prior
    // application in this prefix has already passed the same check.
    const deferred = base ? primary.ClassTail : undefined;
    const params = primary.TypeParameters!.TypeParameterList;
    const args = argsNode.TypeArgumentList;
    const kinded = params.some((p) => p.Arity);
    if (kinded) {
      // The scalar cache keys below cannot represent declaration identity.
      if (family.writes.length || args.some((arg) => 'IsSpread' in arg && arg.IsSpread)) return false;
    } else if (!inertArguments(argsNode, deferred)) return false;
    const ordered = assignTypeArguments(params.map((p) => ({
      Name: p.BindingIdentifier.name, Variadic: false, HasDefault: false,
    })), args, args.map(typeArgumentNameOf), () => true);
    if (!ordered.ok || !params.every((p, i) => {
      const arg = ordered.runs[i][0];
      if (!arg) return false;
      if (p.Arity) return declarationArgument(arg, p.Arity);
      if (kinded && !inertArgument(arg, deferred)) return false;
      if (!p.IsValueParameter) return true;
      const domain = intrinsic(p.TypeParameterConstraint!);
      return arg.type === 'LiteralType' && !!domain && (domain === 'any' || domain === arg.kind
        || arg.kind === 'number' && /^(?:u?int|float)\d*$/.test(domain));
    })) return false;
    let writes: readonly Write[] = family.writes;
    if (!kinded && (writes.length || heritage)) {
      // An identical tuple reuses both the constructor and its captured
      // parent. Only distinct intrinsic type arguments prove distinct keys
      // here. Literal inputs can normalize to the same value (float32, -0).
      const key = JSON.stringify(ordered.runs.map(([arg]) => arg.type === 'LiteralType'
        ? [arg.kind, arg.negated, String(arg.value)] : ['intrinsic', intrinsic(arg)]));
      family.completed ??= new Map();
      if (family.completed.has(key)) {
        writes = [];
        base = family.completed.get(key);
      } else {
        if (family.cold) family.commonBase = base;
        else if (base !== family.commonBase) {
          family.commonBase = undefined;
          if (ordered.runs.some(([arg]) => arg.type === 'LiteralType')) base = undefined;
        }
        family.completed.set(key, base);
      }
    } else if (kinded) base = undefined;
    // A lexical write requires both cells to have finished initialization at
    // the application site. A TDZ throw can precede the following writes.
    const initialized = (id: ParseNode.IdentifierReference) => {
      const declaration = ResolveBindingDeclaration(id, id.name)?.node;
      return !!argsNode.location && !!declaration?.location && declaration.location.endIndex <= argsNode.location.startIndex;
    };
    if (writes.some(({ target, source }) => !initialized(target) || !initialized(source))) return false;
    applications.set(argsNode, { primary, base, cold: family.cold, writes });
    family.cold = false;
    return true;
  };
  const application = (node: ParseNode.TypeArgumentsExpression, read: Read): boolean => {
    const origin = reference(node.Expression, read);
    const source = origin?.source;
    return !origin?.arguments && (source?.type === 'ClassDeclaration' || source?.type === 'ClassExpression')
      && recordApplication(source, node.TypeArguments, read);
  };
  const annotation = (type: ParseNode.Type, read: Read): boolean => {
    if (simpleType(type)) return true;
    if (type.type !== 'TypeReference' || type.TypeName.MemberNames.length || !type.TypeArguments) return false;
    // In a type position the lexical declaration denotes its family, even if
    // its mutable constructor binding now holds a different value.
    const id = type.TypeName.IdentifierReference;
    const declaration = ResolveBindingDeclaration(id, id.name);
    const primary = declaration?.node;
    return declaration?.kind === 'class' && primary?.type === 'ClassDeclaration'
      && recordApplication(primary, type.TypeArguments, read);
  };
  const registrationPrimary = (cls: ParseNode.ClassDeclaration, read: Read): Class | undefined => {
    const origin = cls.BindingIdentifier && reference(cls.BindingIdentifier, read);
    const primary = origin?.source;
    if (origin?.arguments || (primary?.type !== 'ClassDeclaration' && primary?.type !== 'ClassExpression')
      || primary.Decorators?.length || cls.ClassTail.ClassHeritage || !simpleSelector(cls)
      || !simpleMembers(cls, 'register', primary)) return undefined;
    return primary;
  };
  // An ordinary partial can run inside a nested block or callable body,
  // outside the statement list tracked for fresh specialization caches.
  const inertRegistration = (cls: ParseNode.ClassDeclaration, read: Read): boolean => {
    if (inertPartials.has(cls)) return true;
    const primary = registrationPrimary(cls, read);
    return !!primary && !primary.TypeParameters && !primary.ClassTail.ClassHeritage && initializationWrites(cls, true)?.length === 0;
  };
  const definition = (cls: Class, read: Read): boolean => {
    if (isClassCase(cls)) return true;
    if (cls.type === 'ClassDeclaration' && cls.ClassModifiers?.includes('partial')) {
      const primary = registrationPrimary(cls, read);
      if (!primary) return false;
      const writes = initializationWrites(cls, true);
      const inert = writes?.length === 0;
      const family = families.get(primary);
      if (!family) {
        if (!inert || primary.TypeParameters || primary.ClassTail.ClassHeritage) return false;
        inertPartials.add(cls);
        return true;
      }
      if (family.cold) coldPartials.add(cls);
      if (inert) inertPartials.add(cls);
      if (!family.cold && !inert) return false;
      if (!writes || writes.length && cls.TypeParameters) family.writes = undefined;
      else if (writes.length && family.writes) family.writes = family.writes.concat(writes);
      return true;
    }
    if (freshFamily(cls)) {
      const writes = initializationWrites(cls, false);
      const cases = casesOf(cls);
      const agreed = !cases.length || writes?.length === 0 && cases.every((c) => c.type === 'ClassDeclaration'
        && !c.ClassTail.ClassHeritage && simpleSelector(c) && initializationWrites(c, false)?.length === 0);
      families.set(cls, { cold: true, writes: agreed ? writes : undefined });
      return true;
    }
    if (cls.TypeParameters || cls.ClassModifiers?.length || !simpleMembers(cls, 'apply')) return false;
    let base: ParseNode | null = cls.ClassTail.ClassHeritage;
    while (base?.type === 'ParenthesizedExpression') base = base.Expression;
    if (!base) return true;
    if (base.type === 'TypeArgumentsExpression') return application(base, read);
    return !!ordinaryBase(base, read);
  };
  // The application precedes the constructor call. Retain its parent for
  // this construction only, including when the operand is a saved selection.
  // The call itself can re-enter or populate a cache, so it ends the prefix.
  const construction = (node: ParseNode.NewExpression, read: Read): void => {
    if (node.PlacementArguments) return;
    const target = unwrapped(node.MemberExpression);
    const args = target.type === 'TypeArgumentsExpression'
      ? application(target, read) && target.TypeArguments : reference(target, read)?.arguments;
    const plan = args && applications.get(args);
    if (!plan || !plan.base || !families.has(plan.primary)) return;
    // A plain lexical assignment can rebind the name but cannot relink
    // this constructor. Spreads and calls can invoke arbitrary user code.
    if (node.Arguments?.some((arg) => {
      const value = unwrapped(arg.type === 'NamedArgument' ? arg.AssignmentExpression : arg);
      return !primitiveKey(value) && !lexicalAssignment(value)
        && !(value.type === 'UnaryExpression' && value.operator === '-' && value.UnaryExpression?.type === 'NumericLiteral');
    })) return;
    constructionBases.set(node, { primary: plan.primary, base: plan.base });
  };
  const expression = (node: ParseNode | null, read: Read): boolean => {
    if (!node) return true;
    if (node.type === 'ParenthesizedExpression') return expression(node.Expression, read);
    if (node.type === 'AssignmentExpression') return !!lexicalAssignment(node);
    if (node.type === 'NewExpression') {
      construction(node, read);
      return false;
    }
    if (node.type === 'ClassExpression') return definition(node, read);
    if (node.type === 'TypeArgumentsExpression') return application(node, read);
    const source = reference(node, read)?.source;
    return primitiveKey(node) || source?.type === 'ClassDeclaration' || source?.type === 'ClassExpression';
  };
  const accounted = (node: ParseNode, read: Read): boolean => {
    if (node.type === 'ExportDeclaration' && !node.Decorators?.length) {
      const declaration = node.Declaration ?? node.ClassDeclaration;
      return !!declaration && accounted(declaration, read);
    }
    if (node.type === 'ClassDeclaration') return definition(node, read);
    if (node.type === 'TypeAliasDeclaration' && node.TypeParameters) return true;
    if (node.type === 'EmptyStatement' || node.type === 'FunctionDeclaration' && !node.Decorators?.length) return true;
    if (node.type === 'ExpressionStatement') return expression(node.Expression, read);
    if (node.type !== 'LexicalDeclaration' || node.Decorators?.length || node.LetOrConst === 'using' || node.BindingList.length !== 1) return false;
    const [binding] = node.BindingList;
    if (!binding.BindingIdentifier || binding.Ref || binding.TypedInitializer) return false;
    const type = binding.TypeAnnotation?.Type;
    if (type && !annotation(type, read)) return false;
    // Both plans would read the pre-statement state. A specialization in
    // the annotation could replace a constructor or base in the initializer.
    if (binding.Initializer && type?.type === 'TypeReference' && type.TypeArguments && applications.get(type.TypeArguments)?.writes.length) return false;
    return expression(binding.Initializer, read);
  };
  const beforeStatement = (node: ParseNode, read: Read): void => {
    if (!accounted(node, read)) families.clear();
  };
  return { applications, constructionBases, coldPartials, inertRegistration, inertArguments, beforeStatement };
}
